// The files the app does not need to open (docs/v2/PERF.md, "Słaby internet"): fetched
// ahead on a good connection, so every screen works offline; on a weak one, or with the
// browser's data saver, each waits until its screen is opened. Pure of the worker's
// globals, so it is tested without one (src/sw.ts wires it).

/** navigator.connection, where the browser has it (not Safari or Firefox). */
export interface Connection {
  saveData?: boolean;
  effectiveType?: string;
}

export function isWeak(connection: Connection | undefined): boolean {
  if (!connection) return false;
  return connection.saveData === true || ['slow-2g', '2g', '3g'].includes(connection.effectiveType ?? '');
}

/** Unpacked bytes per second below which the line is weak: about 1 Mb/s, as code travels compressed. */
export const SLOW_BYTES_PER_SECOND = 400 * 1024;
/** Measured once this much has arrived, so one late answer does not decide. */
export const MEASURE_AFTER_BYTES = 100 * 1024;
/** Or once this long has passed without that much arriving. */
export const MEASURE_AFTER_MS = 1500;
const PARALLEL = 6;

export function isSlow(bytes: number, ms: number): boolean {
  if (bytes < MEASURE_AFTER_BYTES && ms < MEASURE_AFTER_MS) return false;
  return bytes / (ms / 1000) < SLOW_BYTES_PER_SECOND;
}

export interface FillDeps {
  /** Not in the cache yet. */
  missing: () => Promise<string[]>;
  /** Fetches and stores one file; resolves to its size. */
  download: (url: string) => Promise<number>;
  connection: () => Connection | undefined;
  now: () => number;
}

/** Downloads what is missing until done, the line proves slow, or a file fails; resolves to whether all is there. */
export async function fill({ missing, download, connection, now }: FillDeps): Promise<boolean> {
  const queue = await missing();
  if (queue.length === 0) return true;
  if (isWeak(connection())) return false;
  const start = now();
  let bytes = 0;
  let stopped = false;
  const work = async () => {
    for (let url = queue.shift(); url !== undefined && !stopped; url = queue.shift()) {
      try {
        // Not `bytes += await …`: that reads the sum before the wait and loses the others' share.
        const size = await download(url);
        bytes += size;
      } catch {
        stopped = true;
        return;
      }
      if (queue.length > 0 && (isWeak(connection()) || isSlow(bytes, now() - start))) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  return !stopped;
}
