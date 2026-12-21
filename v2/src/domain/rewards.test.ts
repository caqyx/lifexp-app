import { describe, expect, test } from 'vitest';
import { ACHIEVEMENTS } from './achievements';
import {
  CELEBRATIONS,
  fullOrder,
  HERO_STYLES,
  moveCard,
  REWARDS_DEFAULT,
  rewardsInForce,
  showCard,
  themeSlots,
  TODAY_CARDS,
  todayCardsOf,
  todayColumns,
  WALLET_STYLES,
  type Rewards,
} from './rewards';

test('every reward belongs to an achievement there is, and every achievement unlocks something', () => {
  const ids = ACHIEVEMENTS.map((a) => a.id as string);
  const by = [...HERO_STYLES, ...WALLET_STYLES, ...CELEBRATIONS].flatMap((s) => (s.by === null ? [] : [s.by as string]));
  for (const id of by) expect(ids).toContain(id);
  expect(ids.filter((id) => !by.includes(id)).sort()).toEqual(['daily_limit', 'streak_30', 'streak_7']);
  expect([themeSlots([]), themeSlots(['streak_7']), themeSlots(['streak_7', 'streak_30'])]).toEqual([0, 1, 5]);
});

test('a stored choice without its achievement is not in force', () => {
  const theme = { id: 'a', name: 'A', mode: 'dark', accent: '#111111', background: '#111111', gradient: null, corners: 'soft' } as const;
  const chosen: Rewards = { hero: 'galaxy', wallet: 'gold', celebration: 'coins', today: { order: ['wallet'], hidden: ['points'] }, themes: [theme, { ...theme, id: 'b' }] };
  expect(rewardsInForce(chosen, [])).toEqual(REWARDS_DEFAULT);
  expect(rewardsInForce(chosen, ['pts_5000', 'streak_7'])).toEqual({ ...REWARDS_DEFAULT, hero: 'galaxy', themes: [theme] });
  expect(rewardsInForce(chosen, ['pts_5000', 'money_5000', 'first_purchase', 'daily_limit', 'streak_30'])).toEqual(chosen);
});

describe("Today's layout", () => {
  const all = () => true;

  test('the usual one keeps what to do and the overview apart', () => {
    expect(todayColumns(null, all)).toEqual([
      ['points', 'exus', 'plan', 'day', 'chores'],
      ['goals', 'wallet', 'shortcuts', 'recent'],
    ]);
  });

  test('moving and hiding; the ends stay ends; every card is always in the order', () => {
    const up = moveCard(null, 'exus', -1);
    expect(up.order.slice(0, 2)).toEqual(['exus', 'points']);
    expect(moveCard(up, 'exus', -1)).toEqual(up);
    const hidden = showCard(up, 'recent', false);
    expect(todayColumns(hidden, all).flat()).not.toContain('recent');
    expect(todayColumns(showCard(hidden, 'recent', true), all).flat()).toContain('recent');
    expect([...fullOrder({ order: ['wallet'], hidden: [] })].sort()).toEqual([...TODAY_CARDS].sort());
  });

  test('stored cards: known ones, once each', () => {
    expect(todayCardsOf(['wallet', 'x', 'wallet', 3, 'points'])).toEqual(['wallet', 'points']);
    expect(todayCardsOf('wallet')).toEqual([]);
  });
});
