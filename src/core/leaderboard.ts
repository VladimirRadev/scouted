import { ARCHETYPES, type Attributes, type ArchetypeId } from './report';
import { startingFive } from './roster';
import { isSignature } from './signature';

/** The subset of the Web Storage API we need (localStorage fits). */
export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Entry {
  id: string;
  callsign: string;
  overall: number;
  attrs: Attributes;
  archetype: ArchetypeId;
  /** epoch ms */
  at: number;
  /** local calendar day, YYYY-MM-DD */
  day: string;
  /** The fan's signature. Missing: still holding the pen. '': no place to sign for, or signed without drawing. */
  sig?: string;
}

export interface BoardOptions {
  maxPerDay: number;
  allTimeMax: number;
  keepDays: number;
  /** Storage key; the soak test uses its own key so it never touches the real board. */
  key: string;
}

const KEY = 'scouted.board.v1';
const DEFAULTS: BoardOptions = { maxPerDay: 200, allTimeMax: 50, keepDays: 14, key: KEY };

interface Stored {
  v: 1;
  days: Record<string, Entry[]>;
  plays: Record<string, number>;
  allTime: Entry[];
}

const empty = (): Stored => ({ v: 1, days: {}, plays: {}, allTime: [] });

export function dayKeyOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const ATTR_KEYS = ['reaction', 'flick', 'tracking', 'decision', 'awareness'] as const;
const score = (v: unknown, max = 100) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** Strict shape check: everything read back from storage is untrusted (other tabs, other apps on the origin). */
export function isValidEntry(e: unknown): e is Entry {
  if (!e || typeof e !== 'object') return false;
  const x = e as Record<string, unknown>;
  const attrs = x.attrs as Record<string, unknown> | null;
  return (
    typeof x.id === 'string' &&
    x.id.length <= 64 &&
    typeof x.callsign === 'string' &&
    /^[A-Z0-9]{1,8}$/.test(x.callsign) &&
    score(x.overall, 99) &&
    !!attrs &&
    typeof attrs === 'object' &&
    ATTR_KEYS.every((k) => score(attrs[k])) &&
    typeof x.archetype === 'string' &&
    Object.hasOwn(ARCHETYPES, x.archetype) &&
    typeof x.at === 'number' &&
    Number.isFinite(x.at) &&
    typeof x.day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x.day) &&
    (x.sig === undefined || isSignature(x.sig))
  );
}

function isValidStored(d: unknown): d is Stored {
  if (!d || typeof d !== 'object') return false;
  const x = d as Record<string, unknown>;
  if (x.v !== 1 || !x.days || typeof x.days !== 'object' || Array.isArray(x.days) || !Array.isArray(x.allTime)) return false;
  if (!x.plays || typeof x.plays !== 'object') return false;
  const days = x.days as Record<string, unknown>;
  return (
    Object.values(days).every((list) => Array.isArray(list) && list.every(isValidEntry)) &&
    x.allTime.every(isValidEntry) &&
    Object.values(x.plays as Record<string, unknown>).every((n) => Number.isInteger(n) && (n as number) >= 0)
  );
}

function total(e: Entry): number {
  return Object.values(e.attrs).reduce((a, b) => a + b, 0);
}

/** Best first: overall, then attribute total, then whoever set it earlier. */
export function compareEntries(a: Entry, b: Entry): number {
  return b.overall - a.overall || total(b) - total(a) || a.at - b.at;
}

/**
 * Local, offline leaderboard. Everything lives in one storage key, so the booth needs no network;
 * the leaderboard monitor reads the same key. Bounded in size so a full event day cannot fill storage.
 */
export class Leaderboard {
  private data: Stored;
  /** The last write failed (storage full or blocked): memory is ahead of the storage, so it must not be re-read. */
  private unsaved = false;
  private readonly opts: BoardOptions;

  constructor(
    private readonly storage: KVStorage,
    opts: Partial<BoardOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
    this.data = this.load();
  }

  private load(): Stored {
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(this.opts.key);
    } catch {
      return empty();
    }
    if (!raw) return empty();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      /* not JSON: handled as corrupt below */
    }
    if (parsed && typeof parsed === 'object' && !(parsed as Stored).plays) (parsed as Stored).plays = {};
    if (isValidStored(parsed)) return parsed;
    try {
      this.storage.setItem(`${this.opts.key}.corrupt`, raw);
    } catch {
      /* nothing more we can do */
    }
    return empty();
  }

  /** Re-read storage (the leaderboard monitor calls this when another window saved). */
  reload(): void {
    if (!this.unsaved) this.data = this.load();
  }

  private save(): void {
    try {
      this.storage.setItem(this.opts.key, JSON.stringify(this.data));
      this.unsaved = false;
    } catch {
      this.unsaved = true;
      /* storage full or blocked: keep playing from memory */
    }
  }

  add(e: Entry): { rankToday: number; rankAllTime: number | null } {
    this.reload(); // another tab may have written since we last read
    const day = (this.data.days[e.day] ??= []);
    day.push(e);
    day.sort(compareEntries);
    // Rank before the trim: the cap may drop this fan to keep a lower-rated slot holder.
    const rankToday = day.findIndex((x) => x.id === e.id) + 1;
    if (day.length > this.opts.maxPerDay) {
      const holders = new Set(Object.values(startingFive(day)));
      while (day.length > this.opts.maxPerDay) {
        let i = day.length - 1;
        while (i >= 0 && holders.has(day[i]!)) i--;
        day.splice(i < 0 ? day.length - 1 : i, 1);
      }
    }
    this.data.plays[e.day] = (this.data.plays[e.day] ?? 0) + 1;

    this.data.allTime.push(e);
    this.data.allTime.sort(compareEntries);
    if (this.data.allTime.length > this.opts.allTimeMax) this.data.allTime.length = this.opts.allTimeMax;

    this.prune();
    this.save();
    const at = this.data.allTime.findIndex((x) => x.id === e.id);
    return { rankToday, rankAllTime: at >= 0 ? at + 1 : null };
  }

  private prune(): void {
    const days = Object.keys(this.data.days).sort();
    const drop = days.slice(0, Math.max(0, days.length - this.opts.keepDays));
    for (const d of drop) {
      delete this.data.days[d];
      delete this.data.plays[d];
    }
  }

  today(day: string, limit = Infinity): Entry[] {
    return (this.data.days[day] ?? []).slice(0, limit);
  }

  allTime(limit = Infinity): Entry[] {
    return this.data.allTime.slice(0, limit);
  }

  /** The most recent entry of a day (for the "latest scout" panel). */
  latest(day: string): Entry | null {
    const list = this.data.days[day] ?? [];
    return list.reduce<Entry | null>((a, b) => (!a || b.at > a.at ? b : a), null);
  }

  stats(day: string): { plays: number; best: number; average: number } {
    const list = this.data.days[day] ?? [];
    const plays = this.data.plays[day] ?? list.length;
    if (!list.length) return { plays, best: 0, average: 0 };
    return {
      plays,
      best: list[0]!.overall,
      average: Math.round(list.reduce((a, b) => a + b.overall, 0) / list.length),
    };
  }

  /** Adds the signature to a saved entry. Does nothing when staff removed the entry in the meantime. */
  sign(id: string, sig: string): void {
    this.reload();
    for (const e of [...Object.values(this.data.days).flat(), ...this.data.allTime]) if (e.id === id) e.sig = sig;
    this.save();
  }

  remove(id: string): void {
    this.reload();
    for (const d of Object.keys(this.data.days)) this.data.days[d] = this.data.days[d]!.filter((e) => e.id !== id);
    this.data.allTime = this.data.allTime.filter((e) => e.id !== id);
    this.save();
  }

  clearDay(day: string): void {
    this.reload();
    const ids = new Set((this.data.days[day] ?? []).map((e) => e.id));
    delete this.data.days[day];
    delete this.data.plays[day];
    this.data.allTime = this.data.allTime.filter((e) => !ids.has(e.id));
    this.save();
  }

  exportCsv(): string {
    const esc = (v: string | number) => {
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = ['day,rank,callsign,overall,archetype,reaction,flick,tracking,decision,awareness,time'];
    for (const day of Object.keys(this.data.days).sort()) {
      this.data.days[day]!.forEach((e, i) => {
        const a = e.attrs;
        rows.push(
          [day, i + 1, e.callsign, e.overall, e.archetype, a.reaction, a.flick, a.tracking, a.decision, a.awareness, new Date(e.at).toISOString()]
            .map(esc)
            .join(','),
        );
      });
    }
    return rows.join('\n') + '\n';
  }
}

export const BOARD_STORAGE_KEY = KEY;
