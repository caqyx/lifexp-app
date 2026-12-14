// "Co nowego w LifeXP" (PLAN.md 9.1, C3): a few short cards the first time the new
// version opens for an account on a device — the new look, the new modules, Ex-us and
// notifications, where things are. "Pomiń" on every card, "Zaczynamy" on the last;
// both open Today. Each card slides in (transform and opacity, timed by the tokens).
import { Bell, LayoutGrid, Palette, Smartphone, type LucideIcon } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { IconTile } from '@/ui/components/Display';
import './welcome.css';

const SLIDES = ['look', 'modules', 'assistant', 'layout'] as const;
type Slide = (typeof SLIDES)[number];

const ICONS: Record<Slide, LucideIcon> = {
  look: Palette,
  modules: LayoutGrid,
  assistant: Bell,
  layout: Smartphone,
};

interface WelcomePageProps {
  /** Skipped or finished: either way it is not shown again. */
  onDone: () => void;
}

export default function WelcomePage({ onDone }: WelcomePageProps) {
  const [index, setIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const slide = SLIDES[index]!;
  const last = index === SLIDES.length - 1;
  const Icon = ICONS[slide];

  // Each card's title takes the focus, so a screen reader reads the new card.
  useEffect(() => {
    if (index > 0) heading.current?.focus();
  }, [index]);

  return (
    <main class="welcome" aria-labelledby="welcome-title">
      <div class="welcome__panel">
        <div class="welcome__top">
          <p class="welcome__overline">{t('welcome.overline')}</p>
          {!last && (
            <Button variant="quiet" onClick={onDone}>
              {t('welcome.skip')}
            </Button>
          )}
        </div>
        <section key={slide} class="welcome__card" aria-live="polite">
          <IconTile>
            <Icon />
          </IconTile>
          <h1 id="welcome-title" class="welcome__title" tabIndex={-1} ref={heading}>
            {t(`welcome.slides.${slide}.title`)}
          </h1>
          <p class="welcome__body">{t(`welcome.slides.${slide}.body`)}</p>
        </section>
        <p class="visually-hidden">{t('welcome.step', { n: index + 1, total: SLIDES.length })}</p>
        <div class="welcome__dots" aria-hidden="true">
          {SLIDES.map((id, i) => (
            <span key={id} class={`welcome__dot${i === index ? ' welcome__dot--on' : ''}`} />
          ))}
        </div>
        <div class="welcome__actions">
          {index > 0 && (
            <Button size="lg" onClick={() => setIndex(index - 1)}>
              {t('welcome.back')}
            </Button>
          )}
          <Button variant="primary" size="lg" block onClick={last ? onDone : () => setIndex(index + 1)}>
            {t(last ? 'welcome.start' : 'welcome.next')}
          </Button>
        </div>
      </div>
    </main>
  );
}
