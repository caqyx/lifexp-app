import { expect, it } from 'vitest';
import { legacyItem } from '@/domain/updates';
import changelog from './changelog-v1.json';

it("every entry of v1's changelog gets an icon instead of its emoji and keeps its words", () => {
  for (const item of changelog.flatMap((g) => g.items)) {
    const { icon, pl, en } = legacyItem(item);
    expect(icon, item.pl).not.toBe('new');
    expect(pl + en).not.toMatch(/^\p{Extended_Pictographic}/u);
    expect(pl.length).toBeGreaterThan(5);
    expect(item.pl.endsWith(pl) && item.en.endsWith(en)).toBe(true);
  }
});
