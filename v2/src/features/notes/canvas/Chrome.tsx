// What surrounds a mind map or a whiteboard (nb-1): the bar on top, undo and zoom in the
// corner, tools at the side on a computer and at the bottom on a phone. Every button says
// what it does in words (D9); its key is in the tooltip.
import { ImageDown, type LucideIcon, Maximize, Minus, Plus, Redo2, Settings2, Undo2 } from 'lucide-preact';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { CANVAS_COLORS, zoomAt, type CanvasColor } from '@/domain/canvas';
import type { CanvasKind, Note } from '@/domain/notes';
import { t } from '@/i18n';
import { ButtonLink } from '@/ui/components/ButtonLink';
import { NoteBadge } from '../NoteBadge';
import type { StageHandle } from './useStage';

interface ToolButtonProps {
  icon: LucideIcon;
  label: string;
  /** Shown with the label in the tooltip. */
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

export function ToolButton({ icon: Icon, label, shortcut, pressed, disabled, danger, onClick }: ToolButtonProps) {
  return (
    <button
      type="button"
      class={`canvas-tool${danger ? ' canvas-tool--danger' : ''}`}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      // The canvas keeps its keys: a pressed button must not take the focus.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      <span class="canvas-tool__label">{label}</span>
    </button>
  );
}

export function Colours({ value, onChange }: { value: CanvasColor | null; onChange: (color: CanvasColor) => void }) {
  return (
    <div class="canvas-colours" role="group" aria-label={t('canvas.colour')}>
      {CANVAS_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          class="canvas-colours__one"
          data-colour={color}
          aria-pressed={color === value}
          aria-label={t(`canvas.colours.${color}`)}
          title={t(`canvas.colours.${color}`)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(color)}
        >
          <span class="canvas-colours__dot" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

interface ChromeProps {
  note: Note;
  kind: CanvasKind;
  stage: StageHandle;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  onDetails: () => void;
  onPicture: () => void;
  onFit: () => void;
  tools: ComponentChildren;
  /** About what is selected, or the chosen tool. */
  options?: ComponentChildren;
  children: ComponentChildren;
}

export function Chrome({ note, kind, stage, history, onDetails, onPicture, onFit, tools, options, children }: ChromeProps) {
  const view = stage.stage?.view.value;
  const zoom = (factor: number) => {
    const now = stage.stage;
    if (!now) return;
    const { w, h } = now.size();
    stage.glide(zoomAt(now.view.peek(), { x: w / 2, y: h / 2 }, factor));
  };
  // As high as what the keyboard leaves.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      page.current?.style.setProperty('--canvas-height', `${viewport.height * viewport.scale}px`);
      page.current?.style.setProperty('--canvas-top', `${viewport.offsetTop}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return (
    <div ref={page} class="canvas-page" data-kind={kind}>
      <header class="canvas-top">
        <ButtonLink variant="quiet" href="#/notes">
          ‹ {t('nav.notes')}
        </ButtonLink>
        <NoteBadge icon={note.icon} color={note.color} kind={kind} />
        <h1 class="canvas-top__title user-text">{note.title}</h1>
        <div class="canvas-top__actions">
          <ToolButton icon={ImageDown} label={t('canvas.picture')} onClick={onPicture} />
          <ToolButton icon={Settings2} label={t('canvas.details')} onClick={onDetails} />
        </div>
      </header>
      <main
        class="canvas-stage"
        // Browsers without `overflow: clip`: only the view moves the plane.
        onScroll={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.scrollTo(0, 0);
        }}
      >
        <canvas ref={stage.ref} class="canvas-stage__plane" role="img" aria-label={t(`canvas.about.${kind}`, { title: note.title })} />
        {children}
        {options && <div class="canvas-options">{options}</div>}
        <div class="canvas-tools" role="toolbar" aria-label={t('canvas.tools')}>
          {tools}
        </div>
        <div class="canvas-corner" role="group" aria-label={t('canvas.view')}>
          <ToolButton icon={Undo2} label={t('canvas.undo')} shortcut="Ctrl+Z" disabled={!history.canUndo} onClick={history.undo} />
          <ToolButton icon={Redo2} label={t('canvas.redo')} shortcut="Ctrl+Y" disabled={!history.canRedo} onClick={history.redo} />
          <ToolButton icon={Minus} label={t('canvas.zoomOut')} shortcut="-" onClick={() => zoom(1 / 1.3)} />
          <span class="canvas-corner__scale numeric" data-testid="canvas-scale">
            {Math.round((view?.scale ?? 1) * 100)}%
          </span>
          <ToolButton icon={Plus} label={t('canvas.zoomIn')} shortcut="+" onClick={() => zoom(1.3)} />
          <ToolButton icon={Maximize} label={t('canvas.fit')} shortcut="0" onClick={onFit} />
        </div>
      </main>
    </div>
  );
}
