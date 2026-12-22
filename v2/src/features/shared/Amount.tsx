// An amount in a narrow place: thousands as "12 tys. zł" (lib/money formatMoneyShort).
// The full amount is there for a screen reader and as the tooltip.
import { locale } from '@/i18n';
import { formatMoney, formatMoneyShort, formatMoneyShortExact } from '@/lib/money';

interface AmountProps {
  grosze: number;
  /** "+" or "−" in front. */
  sign?: string;
  /** Shorten only what loses nothing (a list of transactions). */
  exact?: boolean;
}

export function Amount({ grosze, sign = '', exact = false }: AmountProps) {
  const lang = locale();
  const full = sign + formatMoney(grosze, lang);
  const short = sign + (exact ? formatMoneyShortExact : formatMoneyShort)(grosze, lang);
  if (short === full) return <>{full}</>;
  return (
    <span title={full}>
      <span aria-hidden="true">{short}</span>
      <span class="visually-hidden">{full}</span>
    </span>
  );
}
