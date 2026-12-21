// Which built files the app needs to open (docs/v2/PERF.md, "Słaby internet"): the
// start, the sign-in, English, and the screens of the tab bar with the data code they
// ask for. The service worker installs these first and marks the rest as "later"
// (src/sw.ts); the page also hints at the sign-in and profile code, which it otherwise
// discovers only after its own script has run.
import type { Plugin } from 'vite';

export interface StartChunk {
  fileName: string;
  isEntry: boolean;
  imports: readonly string[];
  dynamicImports: readonly string[];
  moduleIds: readonly string[];
  css: readonly string[];
}

/** Screens that open without the network from the first install on: Today, the tab bar, the login. */
const START_MODULES = /\/src\/(?:features\/(?:today\/TodayPage|chores\/ChoresModule|money\/MoneyModule|auth\/LoginPage)\.tsx|i18n\/en\.json)$/;
/** Loaded on demand by a screen that is itself needed: its data and what saves it. */
const DATA_MODULES = /\/src\/(?:data|services|stores|offline)\/[^?]+\.ts$/;
/** A chunk with a screen in it is that screen's, whatever data code it carries. */
const SCREEN_MODULES = /\/src\/features\/|\/node_modules\/(?:marked|dompurify|pdfjs-dist|jszip)\//;
/** What every start asks for right after the first paint. */
const SESSION_MODULES = /\/src\/data\/(?:auth|repos\/profile)\.ts$/;

const has = (chunk: StartChunk, pattern: RegExp) => chunk.moduleIds.some((id) => pattern.test(id.replaceAll('\\', '/')));

/** `roots` and everything they import statically. */
function closure(chunks: readonly StartChunk[], roots: readonly StartChunk[], follow?: (chunk: StartChunk) => boolean): Set<StartChunk> {
  const byName = new Map(chunks.map((c) => [c.fileName, c]));
  const seen = new Set<StartChunk>();
  const visit = (chunk: StartChunk | undefined) => {
    if (!chunk || seen.has(chunk)) return;
    seen.add(chunk);
    chunk.imports.forEach((name) => visit(byName.get(name)));
    if (!follow) return;
    for (const name of chunk.dynamicImports) {
      const next = byName.get(name);
      if (next && follow(next)) visit(next);
    }
  };
  roots.forEach(visit);
  return seen;
}

/** The chunks and styles the installed app needs to open (file names in the build). */
export function startFiles(chunks: readonly StartChunk[]): Set<string> {
  const roots = chunks.filter((c) => c.isEntry || has(c, START_MODULES));
  const needed = closure(chunks, roots, (chunk) => has(chunk, DATA_MODULES) && !has(chunk, SCREEN_MODULES));
  return new Set([...needed].flatMap((c) => [c.fileName, ...c.css]));
}

/** The sign-in and profile code, without what the entry already brings. */
export function sessionFiles(chunks: readonly StartChunk[]): string[] {
  const entry = closure(chunks, chunks.filter((c) => c.isEntry));
  const session = closure(chunks, chunks.filter((c) => has(c, SESSION_MODULES)));
  return [...session].filter((c) => !entry.has(c)).map((c) => c.fileName).sort();
}

/** Latin letters, Polish ones included; other scripts are fetched when a text needs them. */
const START_FONT = /^assets\/manrope-latin(?:-ext)?-/;

/** Not needed to open the app: a hashed file (its name changes with its content) outside `start`. */
export function isLater(url: string, start: ReadonlySet<string>): boolean {
  return url.startsWith('assets/') && !start.has(url) && !START_FONT.test(url);
}

type ManifestEntry = { url: string; revision: string | null; size: number; later?: true };

/** The Vite plugin (hints in index.html) and the Workbox transform that marks the later files. */
export function startFilesPlugin(): { plugin: Plugin; markLater: (entries: ManifestEntry[]) => { manifest: ManifestEntry[] } } {
  let start: Set<string> = new Set();
  const read = (bundle: Record<string, unknown>): StartChunk[] =>
    Object.values(bundle as Record<string, { type: string } & StartChunk & { viteMetadata?: { importedCss?: Set<string> } }>)
      .filter((file) => file.type === 'chunk')
      .map((file) => ({ ...pick(file), css: [...(file.viteMetadata?.importedCss ?? [])] }));
  return {
    plugin: {
      name: 'lifexp-start-files',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(_html, { bundle }) {
          if (!bundle) return;
          const chunks = read(bundle);
          start = startFiles(chunks);
          return sessionFiles(chunks).map((file) => ({
            tag: 'link',
            attrs: { rel: 'modulepreload', crossorigin: true, fetchpriority: 'low', href: `./${file}` },
            injectTo: 'head' as const,
          }));
        },
      },
    },
    markLater(entries) {
      if (start.size === 0) {
        // The page's build failed: its own error is the one to show, so this must not cover it.
        if (!entries.some((entry) => entry.url === 'index.html')) return { manifest: entries };
        throw new Error('start files unknown: index.html was not built before the service worker');
      }
      return { manifest: entries.map((entry) => (isLater(entry.url, start) ? { ...entry, later: true as const } : entry)) };
    },
  };
}

function pick({ fileName, isEntry, imports, dynamicImports, moduleIds }: StartChunk): Omit<StartChunk, 'css'> {
  return { fileName, isEntry, imports, dynamicImports, moduleIds };
}
