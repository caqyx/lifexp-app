// Text on a canvas (nb-1): wrapped to a width, long words broken, measured once.

export interface TextBlock {
  lines: string[];
  w: number;
  h: number;
}

export const LINE_HEIGHT = 1.35;

let measurer: CanvasRenderingContext2D | null = null;
const context = (): CanvasRenderingContext2D => (measurer ??= document.createElement('canvas').getContext('2d')!);

const cache = new Map<string, TextBlock>();
/** The font has just arrived: everything measured with its stand-in is wrong. */
export const forgetText = (): void => cache.clear();

export const fontOf = (size: number, weight: number, family: string): string => `${weight} ${size}px ${family}`;

export function textBlock(text: string, font: string, size: number, maxWidth: number): TextBlock {
  const key = `${font}|${Math.round(maxWidth)}|${text}`;
  const known = cache.get(key);
  if (known) return known;
  const ctx = context();
  ctx.font = font;
  const width = (s: string) => ctx.measureText(s).width;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (width(longer) <= maxWidth) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      while (width(line) > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && width(line.slice(0, cut)) > maxWidth) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  const block = { lines, w: Math.max(0, ...lines.map(width)), h: lines.length * size * LINE_HEIGHT };
  if (cache.size > 3000) cache.clear();
  cache.set(key, block);
  return block;
}

/** The largest size, from `most` down, at which the text fits the box. */
export function fittedText(text: string, weight: number, family: string, most: number, box: { w: number; h: number }): { block: TextBlock; size: number } {
  for (let size = most; ; size -= 2) {
    const block = textBlock(text, fontOf(size, weight, family), size, box.w);
    if (block.h <= box.h || size <= 10) return { block, size };
  }
}

export function drawLines(ctx: CanvasRenderingContext2D, block: TextBlock, x: number, y: number, size: number, align: 'left' | 'center' = 'left'): void {
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  block.lines.forEach((line, i) => ctx.fillText(line, x, y + (i + 0.5) * size * LINE_HEIGHT));
}
