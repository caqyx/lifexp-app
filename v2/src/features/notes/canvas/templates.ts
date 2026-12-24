// Ready beginnings of a whiteboard (nb-1): ordinary items, free to move and change.
import type { BoardItem, Shape, Sticky, TextItem } from '@/domain/board';
import type { CanvasColor } from '@/domain/canvas';
import { t } from '@/i18n';
import { newItemId } from './useCanvasDoc';

export const TEMPLATES = ['prosCons', 'week', 'brainstorm', 'stages'] as const;
export type Template = (typeof TEMPLATES)[number];

export function templateItems(template: Template): Map<string, BoardItem> {
  const out = new Map<string, BoardItem>();
  let z = 1;
  const add = (item: BoardItem): string => {
    const id = newItemId();
    out.set(id, item);
    return id;
  };
  const heading = (x: number, y: number, w: number, text: string, color: CanvasColor): TextItem => ({ type: 'text', x, y, w, h: 32, text, size: 24, color, z: z++ });
  const area = (x: number, y: number, w: number, h: number, color: CanvasColor): Shape => ({ type: 'shape', shape: 'rect', x, y, w, h, text: '', color, z: z++ });
  const sticky = (x: number, y: number, color: CanvasColor, text = ''): Sticky => ({ type: 'sticky', x, y, w: 160, h: 120, text, color, z: z++ });
  /** Areas side by side, each with a heading and a sticky to start from. */
  const columns = (names: readonly string[], colors: readonly CanvasColor[], w: number, h: number) =>
    names.forEach((name, i) => {
      const x = i * (w + 24);
      add(area(x, 0, w, h, colors[i % colors.length]!));
      add(heading(x + 20, 20, w - 40, name, colors[i % colors.length]!));
      add(sticky(x + 20, 72, colors[i % colors.length]!));
    });

  switch (template) {
    case 'prosCons':
      columns([t('canvas.template.pros'), t('canvas.template.cons')], ['green', 'red'], 380, 520);
      break;
    case 'week':
      columns(t('canvas.template.days', { returnObjects: true }), ['violet', 'teal'], 200, 440);
      break;
    case 'stages':
      columns([t('canvas.template.todo'), t('canvas.template.doing'), t('canvas.template.done')], ['yellow', 'violet', 'green'], 300, 520);
      break;
    case 'brainstorm': {
      const middle = add({ type: 'shape', shape: 'ellipse', x: -130, y: -70, w: 260, h: 140, text: t('canvas.template.topic'), color: 'violet', z: z++ });
      const colors: readonly CanvasColor[] = ['yellow', 'teal', 'pink', 'green', 'orange', 'violet'];
      colors.forEach((color, i) => {
        const angle = (i / colors.length) * Math.PI * 2 - Math.PI / 2;
        const at = { x: Math.round(Math.cos(angle) * 360), y: Math.round(Math.sin(angle) * 260) };
        const idea = add(sticky(at.x - 80, at.y - 60, color));
        add({ type: 'arrow', from: { x: 0, y: 0, on: middle }, to: { ...at, on: idea }, color: 'ink', z: z++ });
      });
    }
  }
  return out;
}
