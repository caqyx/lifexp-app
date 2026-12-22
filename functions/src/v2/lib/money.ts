// GENERATED from v2/src/lib/money.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/lib/money.ts and regenerate (a v2 test fails while this copy is stale).
// Money as integer grosze (docs/v2/PLAN.md 4.6): 12,50 zł = 1250. Floats never
// hold amounts, so 0.1 + 0.2 problems cannot creep into balances. Converting to
// v1's złoty numbers happens at the Firestore boundary, not here.
import { numberFormat } from './intl';

const GROSZE_PER_ZLOTY = 100;

/**
 * What a person typed into an amount field → grosze, or null if it is not a
 * valid non-negative amount with at most two decimals.
 * Accepts "12", "12,5", "12.50", "1 234,56" (spaces and NBSP as thousands separators).
 */
export function parseMoneyInput(text: string): number | null {
  const compact = text.replace(/[\s\u00a0\u202f]/g, '').replace(/zł$/i, '');
  const match = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(compact);
  if (!match) return null;
  const zloty = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const grosze = zloty * GROSZE_PER_ZLOTY + Number(fraction);
  return Number.isSafeInteger(grosze) ? grosze : null;
}

/** 1250 → "12,50" — the editable form of an amount (no currency, no grouping). */
export function formatMoneyInput(grosze: number): string {
  const sign = grosze < 0 ? '-' : '';
  const abs = Math.abs(grosze);
  const zloty = Math.floor(abs / GROSZE_PER_ZLOTY);
  const rest = String(abs % GROSZE_PER_ZLOTY).padStart(2, '0');
  return `${sign}${zloty},${rest}`;
}

/** 123456 → "1234,56 zł" in Polish, "PLN 1,234.56" in English. */
export function formatMoney(grosze: number, locale = 'pl-PL', currency = 'PLN'): string {
  return numberFormat(locale, { style: 'currency', currency }).format(grosze / GROSZE_PER_ZLOTY);
}

const HUNDREDTHS = 100;

/** An amount in thousands or millions with at most two decimals; `exact` = nothing was rounded away. */
function shortened(grosze: number): { value: number; unit: 'thousand' | 'million'; exact: boolean } | null {
  const abs = Math.abs(grosze);
  const thousand = 1000 * GROSZE_PER_ZLOTY;
  if (abs < thousand) return null;
  const inThousands = Math.round((abs * HUNDREDTHS) / thousand);
  const million = inThousands >= 1000 * HUNDREDTHS;
  const size = million ? thousand * 1000 : thousand;
  const hundredths = Math.round((abs * HUNDREDTHS) / size);
  return {
    value: (Math.sign(grosze) * hundredths) / HUNDREDTHS,
    unit: million ? 'million' : 'thousand',
    exact: hundredths * size === abs * HUNDREDTHS,
  };
}

/**
 * For narrow places, from a thousand up: 1 200 000 → "12 tys. zł" in Polish, "PLN 12K" in
 * English; smaller amounts as formatMoney. Rounded to two decimals, so show the full
 * amount next to it for those who need it (features/shared/Amount).
 */
export function formatMoneyShort(grosze: number, locale = 'pl-PL', currency = 'PLN'): string {
  const short = shortened(grosze);
  if (!short) return formatMoney(grosze, locale, currency);
  const polish = locale.startsWith('pl');
  const suffix = polish ? (short.unit === 'million' ? '\u00a0mln' : '\u00a0tys.') : short.unit === 'million' ? 'M' : 'K';
  const parts = numberFormat(locale, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).formatToParts(short.value);
  const last = Math.max(...parts.map((p, i) => (p.type === 'integer' || p.type === 'fraction' ? i : -1)));
  return parts.map((p, i) => (i === last ? p.value + suffix : p.value)).join('');
}

/** formatMoneyShort where that loses nothing ("12 tys. zł"), otherwise the full amount: for a ledger. */
export function formatMoneyShortExact(grosze: number, locale = 'pl-PL', currency = 'PLN'): string {
  return shortened(grosze)?.exact ? formatMoneyShort(grosze, locale, currency) : formatMoney(grosze, locale, currency);
}

/** v1 stores złoty as numbers (e.g. 12.5); this is the only way in. */
export function groszeFromZloty(zloty: number): number {
  return Math.round(zloty * GROSZE_PER_ZLOTY);
}

/** …and the only way back out, for writes v1 must read. */
export function zlotyFromGrosze(grosze: number): number {
  return grosze / GROSZE_PER_ZLOTY;
}
