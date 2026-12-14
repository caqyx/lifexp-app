import { describe, expect, it } from 'vitest';
import { addNotifHour, NOTIF_HOUR_CHOICES, notifHoursFromData, removeNotifHour, sortedHours } from './push';

describe('notification hours (v1 notifHours)', () => {
  it("offers v1's hours, 6:00 to 23:00", () => {
    expect(NOTIF_HOUR_CHOICES[0]).toBe(6);
    expect(NOTIF_HOUR_CHOICES.at(-1)).toBe(23);
    expect(NOTIF_HOUR_CHOICES).toHaveLength(18);
  });

  it('adds up to three different hours, in the order added', () => {
    expect(addNotifHour([], 18)).toEqual({ hours: [18] });
    expect(addNotifHour([18], 9)).toEqual({ hours: [18, 9] });
    expect(addNotifHour([18], 18)).toEqual({ problem: 'already' });
    expect(addNotifHour([18, 9, 12], 20)).toEqual({ problem: 'max' });
    expect(addNotifHour([], 3)).toEqual({ problem: 'invalid' });
    expect(addNotifHour([], 7.5)).toEqual({ problem: 'invalid' });
  });

  it('removes one and shows them earliest first', () => {
    expect(removeNotifHour([18, 9, 12], 9)).toEqual([18, 12]);
    expect(sortedHours([18, 9, 12])).toEqual([9, 12, 18]);
  });

  it('reads what v1 stored and ignores anything else', () => {
    expect(notifHoursFromData([18, 9])).toEqual([18, 9]);
    expect(notifHoursFromData(undefined)).toEqual([]);
    expect(notifHoursFromData(['18', 24, -1, 9.5, 7])).toEqual([7]);
  });
});
