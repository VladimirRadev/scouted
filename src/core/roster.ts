import { compareEntries, type Entry } from './leaderboard';
import { BY_BEST } from './report';
import { DRILL_ORDER, type DrillKind } from './types';

export type RoleId = (typeof BY_BEST)[DrillKind];

export const ROLE_DRILL = Object.fromEntries(DRILL_ORDER.map((kind) => [BY_BEST[kind], kind])) as Record<RoleId, DrillKind>;

export function roleOf(e: Pick<Entry, 'archetype' | 'attrs'>): RoleId | null {
  if (e.archetype === 'undiscovered') return null;
  if (e.archetype !== 'franchise') return e.archetype;
  const best = DRILL_ORDER.reduce((a, b) => (e.attrs[b] > e.attrs[a] ? b : a), DRILL_ORDER[0]!);
  return BY_BEST[best];
}

export function startingFive(entries: readonly Entry[]): Record<RoleId, Entry | null> {
  const slots = Object.fromEntries(DRILL_ORDER.map((kind) => [BY_BEST[kind], null])) as Record<RoleId, Entry | null>;
  for (const e of entries) {
    const role = roleOf(e);
    if (!role) continue;
    const holder = slots[role];
    const drill = ROLE_DRILL[role];
    if (!holder || e.attrs[drill] > holder.attrs[drill] || (e.attrs[drill] === holder.attrs[drill] && compareEntries(e, holder) < 0)) {
      slots[role] = e;
    }
  }
  return slots;
}

export interface DraftStatus {
  role: RoleId;
  holder: Entry;
  drafted: boolean;
  gap: number;
}

export function draftStatus(entries: readonly Entry[], e: Entry): DraftStatus | null {
  const role = roleOf(e);
  if (!role) return null;
  const holder = startingFive(entries.some((entry) => entry.id === e.id) ? entries : [...entries, e])[role]!;
  const drafted = holder.id === e.id;
  return { role, holder, drafted, gap: drafted ? 0 : holder.attrs[ROLE_DRILL[role]] - e.attrs[ROLE_DRILL[role]] + 1 };
}
/** What the staff panel lists: the day's top `limit`, plus every slot holder the monitor shows, with its day rank. */
export function staffList(today: readonly Entry[], limit: number): { entry: Entry; rank: number }[] {
  const holders = new Set(Object.values(startingFive(today)));
  return today.flatMap((entry, i) => (i < limit || holders.has(entry) ? [{ entry, rank: i + 1 }] : []));
}
