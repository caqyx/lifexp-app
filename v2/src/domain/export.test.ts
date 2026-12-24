import { describe, expect, test } from 'vitest';
import type { MoneyTx } from './money';
import { activityRows, exportFileName, moneyRows, toCsv, withoutSecrets } from './export';

const tx = (patch: Partial<MoneyTx>): MoneyTx => ({
  id: 'x', type: 'income', grosze: 1250, category: 'inne', note: '', date: '2026-12-01', source: 'manual', pointsCost: 0, createdAt: null, ...patch,
});

describe('CSV', () => {
  test('each language opens in its own spreadsheet', () => {
    const rows = [['a', 12.5, null]] as const;
    expect(toCsv(['x', 'y', 'z'], rows, 'pl')).toBe('\uFEFFx;y;z\r\na;12,5;\r\n');
    expect(toCsv(['x', 'y', 'z'], rows, 'en')).toBe('\uFEFFx,y,z\r\na,12.5,\r\n');
  });

  test('separators, quotes and new lines inside a text stay in its cell', () => {
    expect(toCsv(['t'], [['a;b'], ['say "hi"'], ['1\n2'], ['a,b']], 'pl')).toBe('\uFEFFt\r\n"a;b"\r\n"say ""hi"""\r\n"1\n2"\r\na,b\r\n');
  });

  test('a text never runs as a formula; a negative amount stays a number', () => {
    expect(toCsv(['t'], [['=1+1'], ['-2'], ['@x'], [-2]], 'en')).toBe("\uFEFFt\r\n'=1+1\r\n'-2\r\n'@x\r\n-2\r\n");
  });
});

test('transactions: oldest first, expenses negative', () => {
  expect(moneyRows([tx({ date: '2026-12-02', type: 'expense', grosze: 999, pointsCost: 10 }), tx({})])).toEqual([
    ['2026-12-01', 12.5, 'inne', '', 0],
    ['2026-12-02', -9.99, 'inne', '', 10],
  ]);
});

test('activities: named as the app names them', () => {
  const a = { id: '1', type: 'learning', typeName: null, desc: 'x', duration: 30, points: 20, at: new Date(2026, 11, 2) };
  expect(activityRows([a], new Map([['learning', 'Nauka']]), () => 'T')).toEqual([['T', 'Nauka', 30, 20, 'x']]);
});

test('no keys in the file; the name says what and when', () => {
  expect(withoutSecrets({ name: 'Ola', parentEmailCode: '123456', parentEmailCodeExpiry: 1 })).toEqual({ name: 'Ola' });
  expect(exportFileName('all', '2026-12-24')).toBe('lifexp-all-2026-12-24.json');
  expect(exportFileName('money', '2026-12-24')).toBe('lifexp-money-2026-12-24.csv');
});
