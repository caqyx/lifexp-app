import { expect, test } from 'vitest';
import { removeSiriOus, SIRI_OUS_KEYS } from './legacy';

test("removes Siri-ous's chats and nothing else of v1's", () => {
  const data = new Map<string, string>([
    ['lifexp-aichat-chats', '{"chats":[]}'],
    ['lifexp-aichat-history', '[]'],
    ['lifexp-aichat-active', 'siri'],
    ['lifexp-offline-queue', '[{"type":"activity"}]'],
    ['lifexp-theme', 'gold'],
    ['lifexp-lang', 'en'],
  ]);
  removeSiriOus({ removeItem: (key) => void data.delete(key) });
  for (const key of SIRI_OUS_KEYS) expect(data.has(key)).toBe(false);
  expect([...data.keys()]).toEqual(['lifexp-offline-queue', 'lifexp-theme', 'lifexp-lang']);
});

test('a blocked or missing storage is left alone', () => {
  expect(() => removeSiriOus(null)).not.toThrow();
  expect(() =>
    removeSiriOus({
      removeItem: () => {
        throw new Error('SecurityError');
      },
    }),
  ).not.toThrow();
});
