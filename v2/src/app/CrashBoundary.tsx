// The crash screen (rel-1): a screen that breaks shows what happened and a way out,
// instead of a blank page. Around a module's screen the menu keeps working and going
// elsewhere clears it; around the whole app only a reload helps.
import { Component, type ComponentChildren } from 'preact';
import { t } from '@/i18n';
import { account } from '@/stores/session';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/Display';
import { Page } from '@/ui/components/Layout';
import { report } from './crash';
import { DEFAULT_PATH } from './registry';
import { navigate } from './router';

interface CrashBoundaryProps {
  /** The current path, around one screen; none around the whole app. */
  path?: string;
  children: ComponentChildren;
}

export class CrashBoundary extends Component<CrashBoundaryProps, { crashedAt: string | null }> {
  override state = { crashedAt: null as string | null };

  override componentDidCatch(error: unknown): void {
    this.setState({ crashedAt: this.props.path ?? '' });
    report('screen', error);
  }

  override componentDidUpdate(): void {
    if (this.state.crashedAt !== null && this.state.crashedAt !== (this.props.path ?? '')) this.setState({ crashedAt: null });
  }

  override render({ path, children }: CrashBoundaryProps) {
    if (this.state.crashedAt === null) return children;
    const reported = account.peek()?.profile.crashReports ?? false;
    return (
      <Page>
        <div role="alert" data-testid="crash">
          <EmptyState
            title={t('crash.title')}
            body={[t('crash.body'), ...(reported ? [t('crash.reported')] : [])].join(' ')}
            action={
              <div class="crash__actions">
                <Button variant="primary" onClick={() => location.reload()}>
                  {t('crash.reload')}
                </Button>
                {path !== undefined && path !== DEFAULT_PATH && (
                  <Button onClick={() => navigate(DEFAULT_PATH)}>{t('crash.home')}</Button>
                )}
              </div>
            }
          />
        </div>
      </Page>
    );
  }
}
