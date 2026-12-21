// GENERATED from v2/src/domain/rewards.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/domain/rewards.ts and regenerate (a v2 test fails while this copy is stale).
// What achievements unlock (rw-1, owner 2026-12-21): looks of Today's cards, the
// animation of a success, themes of one's own and the arrangement of Today. Choices are
// kept in users.rewards (new field; v1 ignores it). A choice whose achievement is not
// there falls back to the default, so a stored value alone unlocks nothing.
import type { CustomTheme } from '../lib/custom-theme';
import type { AchievementId } from './achievements';

export interface Style<Id extends string> {
  id: Id;
  /** null = everyone's. */
  by: AchievementId | null;
}

export const HERO_STYLES = [
  { id: 'night', by: null },
  { id: 'dawn', by: 'first_activity' },
  { id: 'aurora', by: 'pts_1000' },
  { id: 'sunset', by: 'pts_1000' },
  { id: 'galaxy', by: 'pts_5000' },
  { id: 'carbon', by: 'pts_5000' },
] as const satisfies readonly Style<string>[];
export type HeroStyle = (typeof HERO_STYLES)[number]['id'];

export const WALLET_STYLES = [
  { id: 'classic', by: null },
  { id: 'leather', by: 'money_100' },
  { id: 'denim', by: 'money_500' },
  { id: 'steel', by: 'money_1000' },
  { id: 'emerald', by: 'money_2500' },
  { id: 'gold', by: 'money_5000' },
  { id: 'obsidian', by: 'money_10000' },
] as const satisfies readonly Style<string>[];
export type WalletStyle = (typeof WALLET_STYLES)[number]['id'];

export const CELEBRATIONS = [
  { id: 'sparks', by: null },
  { id: 'confetti', by: 'first_purchase' },
  { id: 'coins', by: 'first_purchase' },
  { id: 'stars', by: 'first_purchase' },
  { id: 'none', by: null },
] as const satisfies readonly Style<string>[];
export type Celebration = (typeof CELEBRATIONS)[number]['id'];

/** The cards of Today, in their usual order: what to do, then where things stand. */
export const TODAY_CARDS = ['points', 'exus', 'plan', 'day', 'chores', 'goals', 'wallet', 'shortcuts', 'recent'] as const;
export type TodayCard = (typeof TODAY_CARDS)[number];

export interface TodayLayout {
  order: readonly TodayCard[];
  hidden: readonly TodayCard[];
}

export interface Rewards {
  hero: HeroStyle;
  wallet: WalletStyle;
  celebration: Celebration;
  /** null = the usual layout. */
  today: TodayLayout | null;
  themes: readonly CustomTheme[];
}

export const REWARDS_DEFAULT: Rewards = { hero: 'night', wallet: 'classic', celebration: 'sparks', today: null, themes: [] };

/** One theme after a week's streak, five (with a second colour and codes) after a month's. */
export const THEMES_FIRST = 1;
export const THEMES_ALL = 5;
export function themeSlots(held: readonly string[]): number {
  return held.includes('streak_30') ? THEMES_ALL : held.includes('streak_7') ? THEMES_FIRST : 0;
}
export const themeExtras = (held: readonly string[]): boolean => held.includes('streak_30');
export const canArrangeToday = (held: readonly string[]): boolean => held.includes('daily_limit');

export const isUnlocked = (style: Style<string>, held: readonly string[]): boolean => style.by === null || held.includes(style.by);

function allowed<Id extends string>(styles: readonly Style<Id>[], id: Id, held: readonly string[], fallback: Id): Id {
  const style = styles.find((s) => s.id === id);
  return style && isUnlocked(style, held) ? id : fallback;
}

/** The choices in force: those the achievements held allow. */
export function rewardsInForce(rewards: Rewards, held: readonly string[]): Rewards {
  return {
    hero: allowed<HeroStyle>(HERO_STYLES, rewards.hero, held, REWARDS_DEFAULT.hero),
    wallet: allowed<WalletStyle>(WALLET_STYLES, rewards.wallet, held, REWARDS_DEFAULT.wallet),
    celebration: allowed<Celebration>(CELEBRATIONS, rewards.celebration, held, REWARDS_DEFAULT.celebration),
    today: canArrangeToday(held) ? rewards.today : null,
    themes: rewards.themes.slice(0, themeSlots(held)),
  };
}

/** The order to edit: the stored one, with cards it does not know at the end. */
export function fullOrder(layout: TodayLayout | null): TodayCard[] {
  const order = layout?.order ?? [];
  return [...order, ...TODAY_CARDS.filter((card) => !order.includes(card))];
}

/** `card` one place up or down. */
export function moveCard(layout: TodayLayout | null, card: TodayCard, step: -1 | 1): TodayLayout {
  const order = fullOrder(layout);
  const at = order.indexOf(card);
  const to = at + step;
  if (to >= 0 && to < order.length) [order[at], order[to]] = [order[to]!, order[at]!];
  return { order, hidden: layout?.hidden ?? [] };
}

export function showCard(layout: TodayLayout | null, card: TodayCard, shown: boolean): TodayLayout {
  const hidden = (layout?.hidden ?? []).filter((c) => c !== card);
  return { order: fullOrder(layout), hidden: shown ? hidden : [...hidden, card] };
}

/**
 * Today's cards in columns (one after the other on a phone). The usual layout keeps
 * "what to do" and "where things stand" apart; an arranged one is the person's list,
 * cut in half.
 */
export function todayColumns(layout: TodayLayout | null, present: (card: TodayCard) => boolean): [TodayCard[], TodayCard[]] {
  if (!layout) {
    const split = TODAY_CARDS.indexOf('goals');
    return [TODAY_CARDS.slice(0, split).filter(present), TODAY_CARDS.slice(split).filter(present)];
  }
  const cards = fullOrder(layout).filter((card) => !layout.hidden.includes(card) && present(card));
  const half = Math.ceil(cards.length / 2);
  return [cards.slice(0, half), cards.slice(half)];
}

const oneOf = <Id extends string>(styles: readonly Style<Id>[], value: unknown, fallback: Id): Id =>
  styles.find((s) => s.id === value)?.id ?? fallback;

export const heroStyleOf = (value: unknown): HeroStyle => oneOf<HeroStyle>(HERO_STYLES, value, REWARDS_DEFAULT.hero);
export const walletStyleOf = (value: unknown): WalletStyle => oneOf<WalletStyle>(WALLET_STYLES, value, REWARDS_DEFAULT.wallet);
export const celebrationOf = (value: unknown): Celebration => oneOf<Celebration>(CELEBRATIONS, value, REWARDS_DEFAULT.celebration);
export function todayCardsOf(value: unknown): TodayCard[] {
  return Array.isArray(value) ? [...new Set(value)].filter((c): c is TodayCard => (TODAY_CARDS as readonly unknown[]).includes(c)) : [];
}
