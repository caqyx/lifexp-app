// The wallet on Today (rw-1, owner's request 2026-12-21): the drawn wallet in the chosen
// look, the balance, what came in and went out this month and the latest transaction.
// The whole card opens Money.
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from 'lucide-preact';
import { monthFlow, sortTxs, type MoneyTx } from '@/domain/money';
import type { WalletStyle } from '@/domain/rewards';
import { WalletArt } from '@/features/shared/WalletArt';
import { locale, t } from '@/i18n';
import { formatDayMonth } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { RollingValue } from '@/ui/components/Display';

interface WalletCardProps {
  grosze: number;
  /** This month's transactions; undefined = still loading. */
  txs: readonly MoneyTx[] | undefined;
  /** Local "YYYY-MM-DD". */
  today: string;
  look: WalletStyle;
}

export function WalletCard({ grosze, txs, today, look }: WalletCardProps) {
  const lang = locale();
  const flow = txs ? monthFlow(txs, today.slice(0, 7)) : null;
  const last = txs ? sortTxs(txs)[0] : undefined;
  const amount = (value: number | undefined) => (value === undefined ? '…' : formatMoney(value, lang));
  return (
    <a class="today-wallet" href="#/money">
      <span class="today-wallet__top">
        <span class="today-wallet__art">
          <WalletArt look={look} />
        </span>
        <span class="today-wallet__main">
          <span class="today-wallet__label">
            {t('today.balance')}
            <ChevronRight aria-hidden="true" />
          </span>
          <span class="today-wallet__value numeric" data-testid="balance">
            <RollingValue value={formatMoney(grosze, lang)} n={grosze} />
          </span>
        </span>
      </span>
      <span class="today-wallet__flows">
        <span class="today-wallet__flow today-wallet__flow--in">
          <ArrowDownLeft aria-hidden="true" />
          <span>
            <span class="today-wallet__note">{t('today.walletIn')}</span>
            <span class="today-wallet__amount numeric">{amount(flow?.income)}</span>
          </span>
        </span>
        <span class="today-wallet__flow today-wallet__flow--out">
          <ArrowUpRight aria-hidden="true" />
          <span>
            <span class="today-wallet__note">{t('today.walletOut')}</span>
            <span class="today-wallet__amount numeric">{amount(flow?.expense)}</span>
          </span>
        </span>
      </span>
      <span class="today-wallet__last">
        {last ? (
          <>
            <span class="user-text clamp-1">
              {t('today.walletLast', { name: last.note || last.category, date: formatDayMonth(last.date, lang) })}
            </span>
            <span class="numeric">{`${last.type === 'income' ? '+' : '−'}${formatMoney(last.grosze, lang)}`}</span>
          </>
        ) : (
          <span>{txs ? t('today.walletNone') : '…'}</span>
        )}
      </span>
    </a>
  );
}
