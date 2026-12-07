// Settings → Powiadomienia (v1 Settings → Powiadomienia; PLAN.md 9.1 C3): push on this
// device (permission, then the token v1's functions send to) and the hours of the day,
// Warsaw clock, when a reminder may come (domain/reminders.ts decides whether it does).
import { useState } from 'preact/hooks';
import { NOTIF_HOUR_CHOICES, NOTIF_HOURS_MAX, sortedHours } from '@/domain/push';
import type { Profile } from '@/domain/profile';
import { locale, t } from '@/i18n';
import { formatClock } from '@/lib/dates';
import { addReminderHour, enablePush, pushState, removeReminderHour, type EnableResult } from '@/services/push';
import { Button } from '@/ui/components/Button';
import { Select } from '@/ui/components/Fields';
import { Card, Section } from '@/ui/components/Layout';
import { useSettingsToast } from './toast';

const FAILURE: Record<Exclude<EnableResult, { ok: true }>['reason'], string> = {
  unsupported: 'settings.push.unsupported',
  denied: 'settings.push.denied',
  noWorker: 'settings.push.noToken',
  noToken: 'settings.push.noToken',
  saveFailed: 'settings.saveFailed',
};

const PROBLEM = {
  already: 'settings.push.hourAlready',
  max: 'settings.push.hoursMax',
  invalid: 'settings.push.chooseHour',
} as const;

export function NotificationsSection({ uid, profile }: { uid: string; profile: Profile }) {
  const [state, setState] = useState(pushState);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [hour, setHour] = useState('');
  const [hourProblem, setHourProblem] = useState<string | null>(null);
  const { saved, failed, notify } = useSettingsToast();
  const lang = locale();
  const clock = (h: number) => formatClock(h * 60, lang);

  const enable = async () => {
    setBusy(true);
    setProblem(null);
    const result = await enablePush(uid);
    setBusy(false);
    setState(pushState());
    if (result.ok) notify({ message: t('settings.push.enabled'), tone: 'positive' });
    else setProblem(t(FAILURE[result.reason] as 'settings.push.denied'));
  };

  const add = () => {
    const value = Number(hour);
    const result = addReminderHour(uid, profile.notifHours, hour === '' ? NaN : value);
    if (!result.ok) {
      setHourProblem(t(PROBLEM[result.problem]));
      return;
    }
    setHourProblem(null);
    setHour('');
    result.saved.catch(failed);
    saved(t('settings.push.hourAdded', { hour: clock(value) }));
  };

  return (
    <>
      <Section title={t('settings.push.title')}>
        <Card>
          <div class="stack">
            <p class="settings-note" role="status">
              {t(`settings.push.states.${state}`)}
            </p>
            {problem && (
              <p class="settings-error" role="alert">
                {problem}
              </p>
            )}
            {state !== 'unsupported' && state !== 'blocked' && (
              <Button variant={state === 'allowed' ? 'secondary' : 'primary'} busy={busy} onClick={() => void enable()}>
                {t(state === 'allowed' ? 'settings.push.refresh' : 'settings.push.enable')}
              </Button>
            )}
          </div>
        </Card>
      </Section>
      <Section title={t('settings.push.hoursTitle')}>
        <Card>
          <div class="stack">
            <p class="settings-note">{t('settings.push.hoursHint', { max: NOTIF_HOURS_MAX })}</p>
            {profile.notifHours.length === 0 ? (
              <p class="settings-note">{t('settings.push.noHours')}</p>
            ) : (
              <ul class="settings-hours" aria-label={t('settings.push.hoursTitle')}>
                {sortedHours(profile.notifHours).map((h) => (
                  <li key={h} class="settings-hours__item">
                    <span class="numeric">{clock(h)}</span>
                    <Button
                      variant="quiet-danger"
                      onClick={() => {
                        removeReminderHour(uid, profile.notifHours, h).catch(failed);
                        saved(t('settings.push.hourRemoved', { hour: clock(h) }));
                      }}
                    >
                      {t('settings.push.remove', { hour: clock(h) })}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <form
              class="settings-hours__add"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <Select
                label={t('settings.push.hour')}
                value={hour}
                options={[
                  { value: '', label: t('settings.push.chooseHour') },
                  ...NOTIF_HOUR_CHOICES.map((h) => ({ value: String(h), label: clock(h) })),
                ]}
                onChange={(value) => {
                  setHour(value);
                  setHourProblem(null);
                }}
                error={hourProblem}
              />
              <Button type="submit">{t('settings.push.add')}</Button>
            </form>
          </div>
        </Card>
      </Section>
    </>
  );
}
