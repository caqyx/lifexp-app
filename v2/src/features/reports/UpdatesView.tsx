// Historia aktualizacji (v1 #page-update-history): what the admin added in the app,
// then every version of v1's changelog (data, PLAN.md 2.4), newest first, in the app's
// language. The admin adds, changes and removes entries here.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { groupUpdates, legacyItem, type AppUpdate, type UpdateGroup, type UpdateItem } from '@/domain/updates';
import { language, t } from '@/i18n';
import { deleteUpdate } from '@/services/updates';
import { watchAppUpdates } from '@/stores/updates';
import { showToast } from '@/ui/toast';
import { Button } from '@/ui/components/Button';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { IconTile } from '@/ui/components/Display';
import { Card } from '@/ui/components/Layout';
import changelog from './changelog-v1.json';
import { UpdateForm } from './UpdateForm';
import { UPDATE_ICON_IMAGES } from './updateIcons';

const LEGACY: readonly UpdateGroup[] = changelog.map((g) => ({ version: g.version, items: g.items.map(legacyItem) }));

export function UpdatesView({ isAdmin }: { isAdmin: boolean }) {
  const lang = language.value === 'en' ? 'en' : 'pl';
  const [added, setAdded] = useState<readonly AppUpdate[]>([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<UpdateItem | null>(null);
  const [removing, setRemoving] = useState<UpdateItem | null>(null);
  const form = useRef<HTMLDivElement>(null);
  // Not reachable (offline, first visit): v1's changelog is still there to read.
  useEffect(() => watchAppUpdates(setAdded), []);
  const groups = useMemo(() => [...groupUpdates(added), ...LEGACY], [added]);

  const edit = (item: UpdateItem) => {
    setEditing(item);
    form.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <div class="stack">
      <p class="reports-note">{t('reports.updatesIntro')}</p>
      {isAdmin && (
        <div ref={form}>
          {editing || adding ? (
            <UpdateForm
              key={editing?.id ?? 'new'}
              editing={editing}
              onClose={() => (editing ? setEditing(null) : setAdding(false))}
            />
          ) : (
            <Button variant="primary" onClick={() => setAdding(true)}>
              {t('updates.add')}
            </Button>
          )}
        </div>
      )}
      {groups.map((group) => (
        <Card key={group.version}>
          <h2 class="reports-version">{t('reports.version', { v: group.version })}</h2>
          <ul class="reports-changes">
            {group.items.map((item, i) => {
              const Icon = UPDATE_ICON_IMAGES[item.icon];
              return (
                <li key={item.id ?? i} class="reports-change">
                  <IconTile>
                    <Icon />
                  </IconTile>
                  <div class="reports-change__body">
                    <p class="user-text">{item[lang]}</p>
                    {isAdmin && item.id && (
                      <div class="updates-buttons">
                        <Button variant="quiet" onClick={() => edit(item)} aria-label={t('updates.editNamed', { text: item[lang] })}>
                          {t('updates.edit')}
                        </Button>
                        <Button variant="quiet-danger" onClick={() => setRemoving(item)} aria-label={t('broadcasts.deleteNamed', { text: item[lang] })}>
                          {t('settings.delete')}
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
      <ConfirmDialog
        open={removing !== null}
        title={t('updates.confirmDelete')}
        body={removing?.[lang] ?? ''}
        confirmLabel={t('settings.delete')}
        danger
        onConfirm={() => {
          const id = removing?.id;
          setRemoving(null);
          if (!id) return;
          if (editing?.id === id) setEditing(null);
          deleteUpdate(id).catch(() => showToast({ message: t('reports.saveFailed'), tone: 'negative' }));
          showToast({ message: t('updates.deleted') });
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
