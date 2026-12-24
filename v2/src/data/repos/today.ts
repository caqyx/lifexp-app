// Live reads for the Today screen (docs/v2/PLAN.md 9, stage 2a). One listener per
// source; each returns its unsubscribe. Nothing here writes.
import { collection, doc, documentId, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import type { Activity, DayLog } from '@/domain/activity';
import type { ChoreDef, ChoreEntry } from '@/domain/chores';
import type { MoneyTx } from '@/domain/money';
import { groszeFromZloty } from '@/lib/money';
import { activityDefName, activityFromData, dayLogFromData } from '../converters/activity';
import { choreDefFromData, choreEntryFromData } from '../converters/chores';
import { moneyTxFromData } from '../converters/money';
import { numberOr } from '../converters/fields';
import { db } from '../firebase';

type OnError = (error: unknown) => void;

/** users/{uid}/dailyLog from the day `from` on; null = every day (one small document per day, its id is the day). */
export function watchDayLogs(uid: string, from: string | null, onChange: (days: Map<string, DayLog>) => void, onError: OnError) {
  return onSnapshot(
    from === null ? collection(db, 'users', uid, 'dailyLog') : query(collection(db, 'users', uid, 'dailyLog'), where(documentId(), '>=', from)),
    (snap) => onChange(new Map(snap.docs.map((d) => [d.id, dayLogFromData(d.data())]))),
    onError,
  );
}

/** The newest `count` activities, as on v1's dashboard (5). */
export function watchRecentActivities(
  uid: string,
  count: number,
  onChange: (activities: Activity[]) => void,
  onError: OnError,
) {
  return onSnapshot(
    query(collection(db, 'users', uid, 'activities'), orderBy('timestamp', 'desc'), limit(count)),
    (snap) => onChange(snap.docs.flatMap((d) => activityFromData(d.id, d.data()) ?? [])),
    onError,
  );
}

/** users/{uid}/activityDefs → id → name. v1 seeds them when empty; v2 does not. */
export function watchActivityDefNames(uid: string, onChange: (names: Map<string, string>) => void, onError: OnError) {
  return onSnapshot(
    collection(db, 'users', uid, 'activityDefs'),
    (snap) =>
      onChange(
        new Map(
          snap.docs.flatMap((d) => {
            const name = activityDefName(d.data());
            return name ? [[d.id, name] as const] : [];
          }),
        ),
      ),
    onError,
  );
}

/** users/{uid}/money/balance.current (złoty in v1) as grosze; null when there is no balance yet. */
export function watchMoneyBalance(uid: string, onChange: (grosze: number | null) => void, onError: OnError) {
  return onSnapshot(
    doc(db, 'users', uid, 'money', 'balance'),
    (snap) => onChange(snap.exists() ? groszeFromZloty(numberOr(snap.data().current)) : null),
    onError,
  );
}

/** The transactions dated `from` or later (the wallet on Today shows the month). */
export function watchMoneySince(uid: string, from: string, onChange: (txs: MoneyTx[]) => void, onError: OnError) {
  return onSnapshot(
    query(collection(db, 'users', uid, 'moneyTransactions'), where('date', '>=', from)),
    (snap) => onChange(snap.docs.map((d) => moneyTxFromData(d.id, d.data()))),
    onError,
  );
}

/** The activities since `from`, newest first (the statistics' longest period). */
export function watchActivitiesSince(uid: string, from: Date, onChange: (activities: Activity[]) => void, onError: OnError) {
  return onSnapshot(
    query(collection(db, 'users', uid, 'activities'), where('timestamp', '>=', from), orderBy('timestamp', 'desc')),
    (snap) => onChange(snap.docs.flatMap((d) => activityFromData(d.id, d.data()) ?? [])),
    onError,
  );
}

/** users/{uid}/choreDefs in v1's order. v1 seeds them when empty; v2 does not. */
export function watchChoreDefs(uid: string, onChange: (defs: ChoreDef[]) => void, onError: OnError) {
  return onSnapshot(
    query(collection(db, 'users', uid, 'choreDefs'), orderBy('order', 'asc')),
    (snap) => onChange(snap.docs.map((d) => choreDefFromData(d.id, d.data()))),
    onError,
  );
}

/** users/{uid}/chores: every unpaid entry (v1 deletes entries when it pays out). */
export function watchChoreEntries(uid: string, onChange: (entries: ChoreEntry[]) => void, onError: OnError) {
  return onSnapshot(
    collection(db, 'users', uid, 'chores'),
    (snap) => onChange(snap.docs.flatMap((d) => choreEntryFromData(d.id, d.data()) ?? [])),
    onError,
  );
}
