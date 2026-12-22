import type { Entry } from './leaderboard';
import { ROLE_DRILL, startingFive, type RoleId } from './roster';

export const SIGN_WAIT_MS = 30_000;

export function visibleEntries(today: readonly Entry[], now: number): Entry[] {
  return today.filter((entry) => entry.sig !== undefined || now - entry.at >= SIGN_WAIT_MS);
}

export interface Seen {
  ids: ReadonlySet<string>;
  five: Record<RoleId, Entry | null>;
}

export function look(entries: readonly Entry[]): Seen {
  return { ids: new Set(entries.map((entry) => entry.id)), five: startingFive(entries) };
}

export type News =
  | { type: 'signed'; role: RoleId; entry: Entry; released: Entry | null }
  | { type: 'team'; five: Record<RoleId, Entry> };

export function newsBetween(before: Seen, entries: readonly Entry[]): News[] {
  const { ids, five } = look(entries);
  const roles = Object.keys(ROLE_DRILL) as RoleId[];
  const signed: Extract<News, { type: 'signed' }>[] = [];
  for (const role of roles) {
    const entry = five[role];
    const previous = before.five[role];
    if (entry && !before.ids.has(entry.id)) {
      signed.push({ type: 'signed', role, entry, released: previous && ids.has(previous.id) ? previous : null });
    }
  }
  signed.sort((a, b) => a.entry.at - b.entry.at);
  const news: News[] = [...signed];
  if (signed.length && roles.some((role) => !before.five[role]) && roles.every((role) => five[role])) {
    news.push({ type: 'team', five: five as Record<RoleId, Entry> });
  }
  return news;
}
