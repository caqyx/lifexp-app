// Awarie, the admin's view (rel-1): what broke for anyone, one row per bug and version,
// the one seen last first. Nothing says whose device it was.
import { useEffect, useState } from 'preact/hooks';
import { groupCrashes, type CrashGroup, type StoredCrash } from '@/domain/crash';
import { locale, t } from '@/i18n';
import { formatShortDate, formatTimeOfDay } from '@/lib/dates';
import { deleteCrashes } from '@/services/crashes';
import { watchLatestCrashes } from '@/stores/crashes';
import { showToast } from '@/ui/toast';
import { Button } from '@/ui/components/Button';
import { EmptyState, Skeleton } from '@/ui/components/Display';
import { Card, Stack } from '@/ui/components/Layout';

function Crash({ group }: { group: CrashGroup }) {
  const lang = locale();
  const last = group.crashes[0]!;
  const distinct = (pick: (c: StoredCrash) => string) => [...new Set(group.crashes.map(pick))].join(', ');
  const facts = [
    [t('crashes.times'), String(group.crashes.length)],
    [t('crashes.last'), last.at ? `${formatShortDate(last.at, lang)}, ${formatTimeOfDay(last.at, lang)}` : '…'],
    [t('crashes.screen'), distinct((c) => c.screen)],
    [t('crashes.device'), distinct((c) => c.device)],
    [t('crashes.version'), last.version],
  ] as const;
  return (
    <li class="crash-row">
      <p class="crash-row__kind">{t(`crashes.kinds.${last.kind}`)}</p>
      <p class="crash-row__message">{last.message}</p>
      <dl class="crash-row__facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {last.stack && (
        <details class="crash-row__stack">
          <summary>{t('crashes.stack')}</summary>
          <pre>{last.stack}</pre>
        </details>
      )}
      <div>
        <Button
          variant="quiet-danger"
          aria-label={t('crashes.deleteNamed', { message: last.message })}
          onClick={() => {
            deleteCrashes(group.crashes.map((c) => c.id)).catch(() => showToast({ message: t('crashes.deleteFailed'), tone: 'negative' }));
            showToast({ message: t('crashes.deleted') });
          }}
        >
          {t('crashes.delete')}
        </Button>
      </div>
    </li>
  );
}

export function CrashesView() {
  const [list, setList] = useState<readonly StoredCrash[] | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => watchLatestCrashes(setList, () => setFailed(true)), []);
  const groups = list && groupCrashes(list);
  return (
    <Stack>
      <p class="reports-note">{t('crashes.note')}</p>
      <Card padding={groups && groups.length > 0 ? 'none' : 'md'}>
        {failed ? (
          <p class="reports-problem" role="alert">
            {t('crashes.loadFailed')}
          </p>
        ) : !groups ? (
          <Skeleton lines={3} />
        ) : groups.length === 0 ? (
          <EmptyState title={t('crashes.none')} />
        ) : (
          <ul class="reports-list" aria-label={t('reports.viewCrashes')}>
            {groups.map((group) => (
              <Crash key={group.key} group={group} />
            ))}
          </ul>
        )}
      </Card>
    </Stack>
  );
}
