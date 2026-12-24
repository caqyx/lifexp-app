// Settings → Dane i prywatność → Raporty o błędach (rel-1): on unless turned off.
import type { Profile } from '@/domain/profile';
import { t } from '@/i18n';
import { saveCrashReports } from '@/services/settings';
import { Switch } from '@/ui/components/Fields';
import { Card, Section } from '@/ui/components/Layout';
import { useSettingsToast } from './toast';

export function CrashReportsSection({ uid, profile }: { uid: string; profile: Profile }) {
  const { saved, failed } = useSettingsToast();
  return (
    <Section title={t('crash.settingsTitle')}>
      <Card>
        <Switch
          label={t('crash.settingsLabel')}
          description={t('crash.settingsNote')}
          checked={profile.crashReports}
          onChange={(on) => {
            saveCrashReports(uid, on).catch(failed);
            saved();
          }}
        />
      </Card>
    </Section>
  );
}
