// Pictures (nb-1): shrinking one to fit a Firestore document, keeping the decoded ones of
// this board, and saving the whole canvas as a PNG.
import type { Rect } from '@/domain/canvas';
import { saveFile } from '@/lib/save-file';
import { loadImage } from '@/services/canvas';
import type { Palette } from './palette';

const SIDE_MAX = 1600;
/** One document holds 1 MiB, field names and the rest included. */
const BYTES_MAX = 850_000;

export interface Shrunk {
  bytes: Uint8Array;
  type: string;
  bitmap: ImageBitmap;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  // A browser that cannot write this type gives a PNG instead: not what was asked for.
  new Promise((resolve) => canvas.toBlob((blob) => resolve(blob?.type === type ? blob : null), type, quality));

/** Rejects when the file is not a picture this browser can read. */
export async function shrink(file: Blob): Promise<Shrunk> {
  const source = await createImageBitmap(file);
  for (let side = SIDE_MAX; side >= 400; side *= 0.75) {
    const scale = Math.min(1, side / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext('2d')!;
    for (const type of ['image/webp', 'image/jpeg']) {
      // JPEG has no see-through: white under it, not black.
      if (type === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.58]) {
        const blob = await encode(canvas, type, quality);
        if (!blob) break;
        if (blob.size <= BYTES_MAX) return { bytes: new Uint8Array(await blob.arrayBuffer()), type, bitmap: await createImageBitmap(blob) };
      }
    }
  }
  throw new Error('image too large');
}

export class PictureShelf {
  private readonly pictures = new Map<string, ImageBitmap | null>();
  private readonly loading = new Map<string, Promise<void>>();

  constructor(
    private readonly uid: string,
    private readonly arrived: () => void,
  ) {}

  put(id: string, bitmap: ImageBitmap): void {
    this.pictures.set(id, bitmap);
  }

  /** undefined = on its way (asked for now, if nobody has). */
  image(id: string): ImageBitmap | null | undefined {
    if (!this.pictures.has(id)) void this.load(id);
    return this.pictures.get(id);
  }

  load(id: string): Promise<void> {
    if (this.pictures.has(id)) return Promise.resolve();
    const known = this.loading.get(id);
    if (known) return known;
    const done = () => {
      this.loading.delete(id);
      this.arrived();
    };
    const job = loadImage(this.uid, id)
      .then((blob) => (blob ? createImageBitmap(blob) : null))
      .then(
        (bitmap) => {
          this.pictures.set(id, bitmap);
          done();
        },
        // No connection: asked for again in a while, by the next frame that needs it.
        () => void setTimeout(done, 5000),
      );
    this.loading.set(id, job);
    return job;
  }

  close(): void {
    for (const bitmap of this.pictures.values()) bitmap?.close();
    this.pictures.clear();
  }
}

const PADDING = 40;
/** Phones refuse a larger canvas. */
const PIXELS_MAX = 16_000_000;

/** The whole canvas as a PNG, twice the size while that is allowed. Resolves to whether it was saved. */
export async function savePicture(name: string, bounds: Rect, palette: Palette, draw: (ctx: CanvasRenderingContext2D) => void): Promise<boolean> {
  const w = bounds.w + 2 * PADDING;
  const h = bounds.h + 2 * PADDING;
  const scale = Math.min(2, Math.sqrt(PIXELS_MAX / (w * h)), 8000 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(PADDING - bounds.x, PADDING - bounds.y);
  draw(ctx);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('png');
  const safe = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'lifexp';
  return saveFile(new File([blob], `${safe}.png`, { type: 'image/png' }));
}
