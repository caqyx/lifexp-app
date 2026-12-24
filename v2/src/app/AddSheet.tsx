// What the tab bar's "+" opens (D10): one row per kind of item, each opening where it
// is added.
import { CalendarPlus, ClipboardCheck, ListTodo, type LucideIcon, NotebookPen, Wallet, Zap } from 'lucide-preact';
import { isModuleOn, type ModuleChoice, type OptionalModule } from '@/domain/modules';
import { t } from '@/i18n';
import { IconTile, List, ListRow } from '@/ui/components/Display';
import { Card } from '@/ui/components/Layout';
import { Sheet } from '@/ui/components/Sheet';

interface AddItem {
  icon: LucideIcon;
  labelKey: 'add.activity' | 'add.task' | 'add.event' | 'add.chore' | 'add.expense' | 'add.note';
  path: string;
  /** Gone while this module is off; activities belong to "Statystyki XP". */
  module?: OptionalModule;
}

const ITEMS: readonly AddItem[] = [
  { icon: Zap, labelKey: 'add.activity', path: '/today/activity', module: 'stats' },
  { icon: ListTodo, labelKey: 'add.task', path: '/tasks/new' },
  { icon: CalendarPlus, labelKey: 'add.event', path: '/calendar/new' },
  { icon: ClipboardCheck, labelKey: 'add.chore', path: '/chores/new', module: 'chores' },
  { icon: Wallet, labelKey: 'add.expense', path: '/money/new', module: 'money' },
  { icon: NotebookPen, labelKey: 'add.note', path: '/notes/new', module: 'notes' },
];

interface AddSheetProps {
  open: boolean;
  modules: ModuleChoice;
  onClose: () => void;
  /** Opens where an item is added; the sheet's history entry becomes that screen. */
  onPick: (path: string) => void;
}

export function AddSheet({ open, modules, onClose, onPick }: AddSheetProps) {
  const items = ITEMS.filter((item) => item.module === undefined || isModuleOn(item.module, modules));
  return (
    <Sheet open={open} onClose={onClose} title={t('add.title')}>
      <Card padding="none">
        <List>
          {items.map(({ icon: Icon, labelKey, path }) => (
            <ListRow
              key={labelKey}
              leading={
                <IconTile>
                  <Icon />
                </IconTile>
              }
              title={t(labelKey)}
              onClick={() => onPick(path)}
            />
          ))}
        </List>
      </Card>
    </Sheet>
  );
}
