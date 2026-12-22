// Settings → Nagrody i styl (rw-1): what achievements unlocked, to choose from — themes
// of one's own, the looks of the points card and the wallet, the burst of a success and
// the arrangement of Today. A locked one says which achievement opens it.
import { ArrowDown, ArrowUp, Lock, Pencil, Plus } from 'lucide-preact';
import { useId, useRef, useState } from 'preact/hooks';
import type { AchievementId } from '@/domain/achievements';
import type { Profile } from '@/domain/profile';
import {
  canArrangeToday,
  CELEBRATIONS,
  fullOrder,
  HERO_STYLES,
  isUnlocked,
  moveCard,
  rewardsInForce,
  showCard,
  themeExtras,
  themeSlots,
  WALLET_STYLES,
  type Celebration,
  type HeroStyle,
  type Style,
  type TodayLayout,
  type WalletStyle,
} from '@/domain/rewards';
import { achievementName } from '@/features/shared/achievements';
import { WalletArt } from '@/features/shared/WalletArt';
import { t } from '@/i18n';
import { appliedTheme, themeCode, themeFromCode, type CustomTheme } from '@/lib/custom-theme';
import { deleteTheme, saveRewards, saveTheme } from '@/services/rewards';
import { heldAchievements } from '@/stores/achievements';
import { applyCustomTheme, customTheme } from '@/stores/theme';
import { showToast } from '@/ui/toast';
import { celebrate } from '@/ui/celebrate';
import { Button } from '@/ui/components/Button';
import { Switch, TextField } from '@/ui/components/Fields';
import { Card, Section, Stack } from '@/ui/components/Layout';
import type { ComponentChildren } from 'preact';
import '@/features/shared/hero.css';
import { ThemePreview, ThemeSheet } from './ThemeSheet';
import './style.css';

const saveFailed = () => showToast({ message: t('settings.saveFailed'), tone: 'negative' });

function LockedNote({ by }: { by: AchievementId }) {
  return (
    <span class="style-locked">
      <Lock aria-hidden="true" />
      {t('style.lockedBy', { name: achievementName(by) })}
    </span>
  );
}

interface PickerProps<Id extends string> {
  title: string;
  styles: readonly Style<Id>[];
  value: Id;
  held: readonly string[];
  name: (id: Id) => string;
  picture?: (id: Id) => ComponentChildren;
  onChange: (id: Id) => void;
}

function Picker<Id extends string>({ title, styles, value, held, name, picture, onChange }: PickerProps<Id>) {
  const group = useId();
  return (
    <Section title={title}>
      <div class="style-options" role="radiogroup" aria-label={title}>
        {styles.map((style) => {
          const open = isUnlocked(style, held);
          return (
            <label key={style.id} class={`style-option${open ? '' : ' style-option--locked'}`}>
              <input
                class="style-option__input"
                type="radio"
                name={group}
                value={style.id}
                checked={style.id === value}
                disabled={!open}
                onChange={() => onChange(style.id)}
                onClick={() => style.id === value && onChange(style.id)}
              />
              <span class="style-option__tile">
                {picture && <span class="style-option__picture">{picture(style.id)}</span>}
                <span class="style-option__name">{name(style.id)}</span>
                {!open && style.by && <LockedNote by={style.by} />}
              </span>
            </label>
          );
        })}
      </div>
    </Section>
  );
}

function Themes({ uid, profile }: { uid: string; profile: Profile }) {
  const held = heldAchievements(profile);
  const slots = themeSlots(held);
  const extras = themeExtras(held);
  const themes = rewardsInForce(profile.rewards, held).themes;
  const stored = profile.rewards.themes;
  const [sheet, setSheet] = useState<{ open: boolean; key: number; theme: CustomTheme | null }>({ open: false, key: 0, theme: null });
  const [code, setCode] = useState('');
  const [codeWrong, setCodeWrong] = useState(false);
  const keys = useRef(0);
  const active = customTheme.value?.id;

  const openSheet = (theme: CustomTheme | null) => {
    keys.current += 1;
    setSheet({ open: true, key: keys.current, theme });
  };
  const close = () => setSheet((s) => ({ ...s, open: false }));
  /** Saved for the account and put on at once here. */
  const save = (theme: CustomTheme): boolean => {
    const saved = saveTheme(uid, stored, theme, held);
    if (!saved) {
      showToast({ message: t('style.noSlot', { count: slots }), tone: 'negative' });
      return false;
    }
    saved.catch(saveFailed);
    applyCustomTheme(appliedTheme(theme));
    showToast({ message: t('style.themeSaved', { name: theme.name }), tone: 'positive' });
    return true;
  };
  const remove = (theme: CustomTheme) => {
    close();
    if (active === theme.id) applyCustomTheme(null);
    deleteTheme(uid, stored, theme.id).catch(saveFailed);
    showToast({
      message: t('style.themeDeleted', { name: theme.name }),
      action: { label: t('ui.undo'), onAction: () => void saveTheme(uid, stored.filter((x) => x.id !== theme.id), theme, held)?.catch(saveFailed) },
    });
  };
  const share = (theme: CustomTheme) => {
    const text = themeCode(theme);
    navigator.clipboard
      .writeText(text)
      .then(() => showToast({ message: t('style.codeCopied'), tone: 'positive' }))
      .catch(() => setCode(text));
  };

  return (
    <Section title={t('style.themes')} action={slots > 0 ? <span class="settings-note numeric">{t('style.slots', { count: themes.length, max: slots })}</span> : undefined}>
      <Card>
        <Stack gap="sm">
          {slots === 0 ? (
            <>
              <p>{t('style.themesLocked')}</p>
              <LockedNote by="streak_7" />
            </>
          ) : (
            <>
              {themes.length > 0 && (
                <ul class="style-themes" aria-label={t('style.themes')}>
                  {themes.map((theme) => (
                    <li key={theme.id} class="style-theme">
                      <ThemePreview theme={theme} />
                      <div class="style-theme__body">
                        <p class="style-theme__name user-text clamp-1">{theme.name}</p>
                        <div class="style-theme__actions">
                          <Button
                            variant={active === theme.id ? 'secondary' : 'primary'}
                            aria-pressed={active === theme.id}
                            onClick={() => applyCustomTheme(active === theme.id ? null : appliedTheme(theme))}
                          >
                            {t(active === theme.id ? 'style.themeOff' : 'style.themeOn')}
                          </Button>
                          <Button variant="quiet" onClick={() => openSheet(theme)} aria-label={t('style.editNamed', { name: theme.name })}>
                            <Pencil aria-hidden="true" />
                            {t('style.edit')}
                          </Button>
                          {extras && (
                            <Button variant="quiet" onClick={() => share(theme)} aria-label={t('style.shareNamed', { name: theme.name })}>
                              {t('style.share')}
                            </Button>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {themes.length < slots && (
                <Button variant={themes.length === 0 ? 'primary' : 'secondary'} block onClick={() => openSheet(null)}>
                  <Plus aria-hidden="true" />
                  {t('style.newTheme')}
                </Button>
              )}
              {extras ? (
                <form
                  class="style-code"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    const theme = themeFromCode(code, crypto.randomUUID());
                    if (!theme) setCodeWrong(true);
                    else if (save(theme)) setCode('');
                  }}
                >
                  <TextField
                    label={t('style.code')}
                    value={code}
                    onInput={(value) => {
                      setCode(value);
                      setCodeWrong(false);
                    }}
                    error={codeWrong ? t('style.codeWrong') : null}
                  />
                  <Button type="submit" variant="secondary" disabled={!code.trim()}>
                    {t('style.addCode')}
                  </Button>
                </form>
              ) : (
                <p class="settings-note">{t('style.moreThemes', { name: achievementName('streak_30') })}</p>
              )}
              <p class="settings-note">{t('style.themesWhere')}</p>
            </>
          )}
        </Stack>
      </Card>
      {sheet.key > 0 && (
        <ThemeSheet
          key={sheet.key}
          open={sheet.open}
          theme={sheet.theme}
          extras={extras}
          onClose={close}
          onDelete={remove}
          onSave={(theme) => {
            if (save(theme)) close();
          }}
        />
      )}
    </Section>
  );
}

function TodayCards({ uid, layout, unlocked }: { uid: string; layout: TodayLayout | null; unlocked: boolean }) {
  const order = fullOrder(layout);
  const save = (today: TodayLayout | null) => saveRewards(uid, { today }).catch(saveFailed);
  return (
    <Section
      title={t('style.today')}
      action={
        layout ? (
          <Button variant="quiet" onClick={() => save(null)}>
            {t('style.todayReset')}
          </Button>
        ) : undefined
      }
    >
      <Card padding={unlocked ? 'none' : 'md'}>
        {!unlocked ? (
          <Stack gap="sm">
            <p>{t('style.todayLocked')}</p>
            <LockedNote by="daily_limit" />
          </Stack>
        ) : (
          <ol class="style-cards" aria-label={t('style.today')}>
            {order.map((card, i) => {
              const name = t(`style.cards.${card}`);
              return (
                <li key={card} class="style-card">
                  <div class="style-card__switch">
                    <Switch label={name} checked={!layout?.hidden.includes(card)} onChange={(on) => save(showCard(layout, card, on))} />
                  </div>
                  <Button variant="quiet" disabled={i === 0} aria-label={t('style.moveUp', { name })} onClick={() => save(moveCard(layout, card, -1))}>
                    <ArrowUp aria-hidden="true" />
                    <span aria-hidden="true">{t('style.up')}</span>
                  </Button>
                  <Button
                    variant="quiet"
                    disabled={i === order.length - 1}
                    aria-label={t('style.moveDown', { name })}
                    onClick={() => save(moveCard(layout, card, 1))}
                  >
                    <ArrowDown aria-hidden="true" />
                    <span aria-hidden="true">{t('style.down')}</span>
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </Section>
  );
}

export function StyleSection({ uid, profile }: { uid: string; profile: Profile }) {
  const held = heldAchievements(profile);
  const rewards = rewardsInForce(profile.rewards, held);
  const save = (patch: Parameters<typeof saveRewards>[1]) => void saveRewards(uid, patch).catch(saveFailed);
  return (
    <>
      <Section title={t('settings.style')}>
        <p class="settings-note">
          {t('style.lead')} <a href="#/stats/achievements">{t('style.seeAchievements')}</a>
        </p>
      </Section>
      <Themes uid={uid} profile={profile} />
      <Picker<HeroStyle>
        title={t('style.hero')}
        styles={HERO_STYLES}
        value={rewards.hero}
        held={held}
        name={(id) => t(`style.heroNames.${id}`)}
        picture={(id) => <span class={`style-hero today-hero--${id}`}>1 240</span>}
        onChange={(hero) => save({ hero })}
      />
      <Picker<WalletStyle>
        title={t('style.wallet')}
        styles={WALLET_STYLES}
        value={rewards.wallet}
        held={held}
        name={(id) => t(`style.walletNames.${id}`)}
        picture={(id) => <WalletArt look={id} />}
        onChange={(wallet) => save({ wallet })}
      />
      <Picker<Celebration>
        title={t('style.celebration')}
        styles={CELEBRATIONS}
        value={rewards.celebration}
        held={held}
        name={(id) => t(`style.celebrationNames.${id}`)}
        onChange={(celebration) => {
          celebrate(celebration);
          if (celebration !== rewards.celebration) save({ celebration });
        }}
      />
      <TodayCards uid={uid} layout={rewards.today} unlocked={canArrangeToday(held)} />
    </>
  );
}
