import { describe, expect, it } from 'vitest';
import { dayKeyOf, Leaderboard, type Entry, type KVStorage } from '../src/core/leaderboard';
import { startingFive } from '../src/core/roster';

class MemStorage implements KVStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

let n = 0;
function entry(overall: number, day = '2026-11-30', extra: Partial<Entry> = {}): Entry {
  n++;
  return {
    id: `e${n}`,
    callsign: `P${n}`,
    overall,
    attrs: { reaction: overall, flick: overall, tracking: overall, decision: overall, awareness: overall },
    archetype: 'sniper',
    at: 1_000_000 + n,
    day,
    ...extra,
  };
}

describe('Leaderboard', () => {
  it('ranks today by overall, best first, and reports the new rank', () => {
    const lb = new Leaderboard(new MemStorage());
    lb.add(entry(50));
    lb.add(entry(80));
    const res = lb.add(entry(65));
    expect(res.rankToday).toBe(2);
    expect(lb.today('2026-11-30').map((e) => e.overall)).toEqual([80, 65, 50]);
  });

  it('breaks ties by attribute total, then by who got there first', () => {
    const lb = new Leaderboard(new MemStorage());
    const a = entry(70, '2026-11-30', { attrs: { reaction: 70, flick: 70, tracking: 70, decision: 70, awareness: 72 } });
    const b = entry(70);
    const c = entry(70);
    lb.add(c);
    lb.add(b);
    lb.add(a);
    expect(lb.today('2026-11-30').map((e) => e.id)).toEqual([a.id, b.id, c.id]);
  });

  it('keeps days apart', () => {
    const lb = new Leaderboard(new MemStorage());
    lb.add(entry(90, '2026-11-29'));
    lb.add(entry(40, '2026-11-30'));
    expect(lb.today('2026-11-30').map((e) => e.overall)).toEqual([40]);
    expect(lb.allTime().map((e) => e.overall)).toEqual([90, 40]);
  });

  it('survives a reload from storage', () => {
    const s = new MemStorage();
    const lb = new Leaderboard(s);
    lb.add(entry(77));
    const again = new Leaderboard(s);
    expect(again.today('2026-11-30')[0]!.overall).toBe(77);
    expect(again.stats('2026-11-30').plays).toBe(1);
  });

  it('caps each day and the all-time list, but still counts every play', () => {
    const lb = new Leaderboard(new MemStorage(), { maxPerDay: 10, allTimeMax: 5, keepDays: 14 });
    for (let i = 0; i < 40; i++) lb.add(entry(i));
    expect(lb.today('2026-11-30')).toHaveLength(10);
    expect(lb.today('2026-11-30')[9]!.overall).toBe(30);
    expect(lb.allTime()).toHaveLength(5);
    expect(lb.stats('2026-11-30').plays).toBe(40);
  });

  it('retains role winners even when their overall score is outside the daily cap', () => {
    const storage = new MemStorage();
    const lb = new Leaderboard(storage, { maxPerDay: 10 });
    for (let i = 0; i < 10; i++) lb.add(entry(80 + i));
    const sniper = entry(30, '2026-11-30', {
      attrs: { reaction: 10, flick: 100, tracking: 10, decision: 10, awareness: 10 },
    });
    lb.add(sniper);
    for (let i = 0; i < 10; i++) lb.add(entry(90 + Math.min(i, 9)));
    const today = new Leaderboard(storage, { maxPerDay: 10 }).today('2026-11-30');
    expect(today).toHaveLength(10);
    expect(startingFive(today).sniper?.id).toBe(sniper.id);
  });

  it('ranks a fan by the entries they beat even when the cap trims them for a slot holder', () => {
    const lb = new Leaderboard(new MemStorage(), { maxPerDay: 10 });
    for (let i = 0; i < 9; i++) lb.add(entry(80 + i));
    lb.add(entry(30, '2026-11-30', { attrs: { reaction: 10, flick: 100, tracking: 10, decision: 10, awareness: 10 } }));
    expect(lb.add(entry(35)).rankToday).toBe(10);
  });

  it('drops days older than keepDays but keeps the all-time hall of fame', () => {
    const lb = new Leaderboard(new MemStorage(), { maxPerDay: 200, allTimeMax: 50, keepDays: 2 });
    lb.add(entry(99, '2026-11-01'));
    lb.add(entry(10, '2026-11-29'));
    lb.add(entry(20, '2026-11-30'));
    expect(lb.today('2026-11-01')).toEqual([]);
    expect(lb.allTime()[0]!.overall).toBe(99);
  });

  it('recovers from corrupted storage without throwing, and keeps the bad copy', () => {
    const s = new MemStorage();
    s.setItem('scouted.board.v1', '{not json');
    const lb = new Leaderboard(s);
    expect(lb.today('2026-11-30')).toEqual([]);
    expect(s.getItem('scouted.board.v1.corrupt')).toBe('{not json');
    lb.add(entry(50));
    expect(lb.today('2026-11-30')).toHaveLength(1);
  });

  it('keeps working in memory when storage throws (private mode, quota)', () => {
    const broken: KVStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    const lb = new Leaderboard(broken);
    expect(() => lb.add(entry(60))).not.toThrow();
    expect(lb.today('2026-11-30')).toHaveLength(1);
  });

  it('staff can remove one entry or clear a day', () => {
    const lb = new Leaderboard(new MemStorage());
    const a = entry(60);
    lb.add(a);
    lb.add(entry(70));
    lb.remove(a.id);
    expect(lb.today('2026-11-30').map((e) => e.id)).not.toContain(a.id);
    expect(lb.allTime().map((e) => e.id)).not.toContain(a.id);
    lb.clearDay('2026-11-30');
    expect(lb.today('2026-11-30')).toEqual([]);
  });

  it('exports CSV with a header and escaped fields', () => {
    const lb = new Leaderboard(new MemStorage());
    lb.add(entry(88, '2026-11-30', { callsign: 'ACE' }));
    const csv = lb.exportCsv();
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('day,rank,callsign,overall,archetype,reaction,flick,tracking,decision,awareness,time');
    expect(lines[1]).toMatch(/^2026-11-30,1,ACE,88,sniper,88,88,88,88,88,/);
  });

  it('latest() returns the most recent run of the day, not the best', () => {
    const lb = new Leaderboard(new MemStorage());
    lb.add(entry(90, '2026-11-30', { at: 1 }));
    const last = entry(20, '2026-11-30', { at: 5 });
    lb.add(last);
    expect(lb.latest('2026-11-30')!.id).toBe(last.id);
    expect(lb.latest('2026-01-01')).toBeNull();
  });

  it('reports today stats: plays, best and average', () => {
    const lb = new Leaderboard(new MemStorage());
    lb.add(entry(40));
    lb.add(entry(60));
    expect(lb.stats('2026-11-30')).toEqual({ plays: 2, best: 60, average: 50 });
    expect(lb.stats('2026-01-01')).toEqual({ plays: 0, best: 0, average: 0 });
  });
});

describe('dayKeyOf', () => {
  it('uses the local calendar date', () => {
    expect(dayKeyOf(new Date(2026, 10, 30, 23, 59))).toBe('2026-11-30');
    expect(dayKeyOf(new Date(2027, 0, 2, 0, 1))).toBe('2027-01-02');
  });
});

describe('Leaderboard storage validation (tampered or future-format data)', () => {
  const bad = [
    '{"v":1,"days":null,"plays":{},"allTime":[]}',
    '{"v":1,"days":{"2026-11-30":"x"},"plays":{},"allTime":[]}',
    '{"v":1,"days":{"2026-11-30":[{"id":"a","callsign":"ACE","overall":50}]},"plays":{},"allTime":[]}',
    '{"v":1,"days":{"2026-11-30":[{"id":"a","callsign":"<img src=x>","overall":50,"attrs":{"reaction":1,"flick":1,"tracking":1,"decision":1,"awareness":1},"archetype":"sniper","at":1,"day":"2026-11-30"}]},"plays":{},"allTime":[]}',
    '{"v":1,"days":{"2026-11-30":[{"id":"a","callsign":"ACE","overall":"<b>","attrs":{"reaction":1,"flick":1,"tracking":1,"decision":1,"awareness":1},"archetype":"sniper","at":1,"day":"2026-11-30"}]},"plays":{},"allTime":[]}',
    '{"v":1,"days":{"2026-11-30":[{"id":"a","callsign":"ACE","overall":50,"attrs":{"reaction":1,"flick":1,"tracking":1,"decision":1,"awareness":1},"archetype":"constructor","at":1,"day":"2026-11-30"}]},"plays":{},"allTime":[]}',
    '{"v":1,"days":{},"plays":{"2026-11-30":"7"},"allTime":[]}',
  ];
  for (const raw of bad) {
    it(`rejects ${raw.slice(0, 70)}...`, () => {
      const s = new MemStorage();
      s.setItem('scouted.board.v1', raw);
      const lb = new Leaderboard(s);
      expect(lb.today('2026-11-30')).toEqual([]);
      expect(s.getItem('scouted.board.v1.corrupt')).toBe(raw);
      expect(() => lb.add(entry(40))).not.toThrow();
      expect(lb.stats('2026-11-30').plays).toBe(1);
    });
  }

  it('picks up entries written by another tab before adding its own', () => {
    const s = new MemStorage();
    const tabA = new Leaderboard(s);
    const tabB = new Leaderboard(s);
    tabA.add(entry(70));
    tabB.add(entry(60));
    expect(new Leaderboard(s).today('2026-11-30').map((e) => e.overall)).toEqual([70, 60]);
  });
});

describe('signatures on the board', () => {
  it('adds the signature to the saved entry, for the day and for all time', () => {
    const s = new MemStorage();
    const lb = new Leaderboard(s);
    const e = entry(70);
    lb.add(e);
    lb.sign(e.id, 'AAABBB');
    const back = new Leaderboard(s);
    expect(back.today('2026-11-30')[0]!.sig).toBe('AAABBB');
    expect(back.allTime()[0]!.sig).toBe('AAABBB');
  });

  it('does not bring back an entry that staff removed while the fan was signing', () => {
    const s = new MemStorage();
    const lb = new Leaderboard(s);
    const e = entry(70);
    lb.add(e);
    new Leaderboard(s).remove(e.id);
    lb.sign(e.id, 'AAABBB');
    expect(new Leaderboard(s).today('2026-11-30')).toEqual([]);
  });

  it('reads a board saved before signatures existed and rejects a broken signature', () => {
    const s = new MemStorage();
    new Leaderboard(s).add(entry(70));
    expect(new Leaderboard(s).today('2026-11-30')).toHaveLength(1);
    s.setItem('scouted.board.v1', s.getItem('scouted.board.v1')!.replaceAll('"day":"2026-11-30"', '"day":"2026-11-30","sig":"<script>"'));
    expect(new Leaderboard(s).today('2026-11-30')).toEqual([]);
  });

  it('keeps the new holder and the signature in memory when the storage is full', () => {
    const s = new MemStorage();
    const lb = new Leaderboard(s);
    lb.add(entry(50));
    s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const e = entry(90);
    lb.add(e);
    lb.sign(e.id, 'AAABBB');
    lb.add(entry(60));
    expect(lb.today('2026-11-30').map((x) => x.overall)).toEqual([90, 60, 50]);
    expect(lb.today('2026-11-30')[0]!.sig).toBe('AAABBB');
  });
});
