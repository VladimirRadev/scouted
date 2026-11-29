import type { Attributes, ArchetypeId } from './report';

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
    try {
      const parsed = JSON.parse(raw) as Stored;
      if (parsed?.v !== 1 || typeof parsed.days !== 'object' || !Array.isArray(parsed.allTime)) throw new Error('shape');
      parsed.plays ??= {};
      return parsed;
    } catch {
      try {
        this.storage.setItem(`${this.opts.key}.corrupt`, raw);
      } catch {
        /* nothing more we can do */
      }
      return empty();
    }
  }

  /** Re-read storage (the leaderboard monitor calls this when another window saved). */
  reload(): void {
    this.data = this.load();
  }

  private save(): void {
    try {
      this.storage.setItem(this.opts.key, JSON.stringify(this.data));
    } catch {
      /* storage full or blocked: keep playing from memory */
    }
  }

  add(e: Entry): { rankToday: number; rankAllTime: number | null } {
    const day = (this.data.days[e.day] ??= []);
    day.push(e);
    day.sort(compareEntries);
    if (day.length > this.opts.maxPerDay) day.length = this.opts.maxPerDay;
    this.data.plays[e.day] = (this.data.plays[e.day] ?? 0) + 1;

    this.data.allTime.push(e);
    this.data.allTime.sort(compareEntries);
    if (this.data.allTime.length > this.opts.allTimeMax) this.data.allTime.length = this.opts.allTimeMax;

    this.prune();
    this.save();
    const rankToday = day.findIndex((x) => x.id === e.id) + 1;
    const at = this.data.allTime.findIndex((x) => x.id === e.id);
    return { rankToday: rankToday || day.length + 1, rankAllTime: at >= 0 ? at + 1 : null };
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

  remove(id: string): void {
    for (const d of Object.keys(this.data.days)) this.data.days[d] = this.data.days[d]!.filter((e) => e.id !== id);
    this.data.allTime = this.data.allTime.filter((e) => e.id !== id);
    this.save();
  }

  clearDay(day: string): void {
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
