// Keys of a canvas (nb-1): heard while nothing is being typed and no layer is open.
import { useEffect, useRef } from 'preact/hooks';
import type { StageHandle } from './useStage';
import { zoomAt } from '@/domain/canvas';

interface Common {
  stage: StageHandle;
  undo: () => void;
  redo: () => void;
  fit: () => void;
}

/** `handler` returns true when it took the key. */
export function useKeys({ stage, undo, redo, fit }: Common, handler: (e: KeyboardEvent, combo: string) => boolean): void {
  const latest = useRef({ stage, undo, redo, fit, handler });
  latest.current = { stage, undo, redo, fit, handler };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target instanceof HTMLElement ? e.target : null;
      if (at?.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
      const now = latest.current;
      const mod = e.ctrlKey || e.metaKey;
      const combo = `${mod ? 'mod+' : ''}${e.altKey ? 'alt+' : ''}${e.shiftKey ? 'shift+' : ''}${e.key.toLowerCase()}`;
      const zoom = (factor: number) => {
        const s = now.stage.stage;
        if (s) now.stage.glide(zoomAt(s.view.peek(), { x: s.size().w / 2, y: s.size().h / 2 }, factor));
      };
      const common: Record<string, () => void> = {
        'mod+z': now.undo,
        'mod+shift+z': now.redo,
        'mod+y': now.redo,
        '+': () => zoom(1.3),
        'shift++': () => zoom(1.3),
        '=': () => zoom(1.3),
        '-': () => zoom(1 / 1.3),
        '0': now.fit,
      };
      // Enter and Tab on a focused button are the button's.
      const onButton = at?.closest('button, a') && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab');
      if (onButton) return;
      if (now.handler(e, combo)) e.preventDefault();
      else if (common[combo]) {
        e.preventDefault();
        common[combo]();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}
