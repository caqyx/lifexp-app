// Settings → Dane i prywatność → Pobierz moje dane (rel-1): the account as files.
import { FileJson, FileText, Timer, Wallet, type LucideIcon } from 'lucide-preact';
import { useState } from 'preact/hooks';
import type { ExportKind } from '@/domain/export';
import type { Profile } from '@/domain/profile';
import { language, t } from '@/i18n';
import { saveFile } from '@/lib/save-file';
import { exportFile } from '@/services/export';
import { Button } from '@/ui/components/Button';
import { IconTile } from '@/ui/components/Display';
import { Card, Section } from '@/ui/components/Layout';
import { useSettingsToast } from './toast';

const KINDS: readonly { kind: ExportKind; icon: LucideIcon }[] = [
  { kind: 'all', icon: FileJson },
  { kind: 'money', icon: Wallet },
  { kind: 'activities', icon: Timer },
  { kind: 'notes', icon: FileText },
];

export function ExportSection({ uid }: { uid: string; profile: Profile }) {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const { notify } = useSettingsToast();

  const save = async (kind: ExportKind) => {
    setBusy(kind);
    try {
      const columns = (table: 'money' | 'activities' | 'notes') => t(`dataExport.columns.${table}`, { returnObjects: true });
      const file = await exportFile(uid, kind, language.value, {
        money: columns('money'),
        activities: columns('activities'),
        notes: columns('notes'),
      });
      if (await saveFile(file)) notify({ message: t('dataExport.saved', { file: file.name }), tone: 'positive' });
    } catch {
      notify({ message: t('dataExport.failed'), tone: 'negative' });
    }
    setBusy(null);
  };

  return (
    <Section title={t('dataExport.title')}>
      <p class="settings-note">{t('dataExport.note')}</p>
      <Card padding="none">
        <ul class="settings-defs" aria-label={t('dataExport.title')}>
          {KINDS.map(({ kind, icon: Icon }) => (
            <li key={kind} class="settings-defs__row settings-export">
              <IconTile>
                <Icon />
              </IconTile>
              <span class="settings-defs__text">
                <span class="settings-defs__name">{t(`dataExport.kinds.${kind}`)}</span>
                <span class="settings-defs__meta">{t(`dataExport.about.${kind}`)}</span>
              </span>
              <Button
                busy={busy === kind}
                disabled={busy !== null}
                aria-label={t('dataExport.saveNamed', { name: t(`dataExport.kinds.${kind}`) })}
                onClick={() => void save(kind)}
              >
                {t('dataExport.save')}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}
