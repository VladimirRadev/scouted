import { describe, expect, it } from 'vitest';
import { Bot } from '../src/core/bot';
import { mulberry32 } from '../src/core/rng';
import { BoothSession, SESSION_DEFAULTS, type SessionEvent } from '../src/core/session';
import type { DrillKind } from '../src/core/types';
import { ARENA } from './helpers';

const FRAME = 1000 / 60;

/** Play one full run with a bot (no input during `silent` drills); returns the events and the end time. */
function playRun(
  s: BoothSession,
  start: number,
  seed: number,
  skill: number,
  name = 'ACE',
  silent: readonly DrillKind[] = [],
) {
  const events: SessionEvent[] = [];
  let now = start;
  events.push(...s.begin(now));
  events.push(...s.submitCallsign(name, now, seed, ARENA));
  const bot = new Bot(mulberry32(seed + 1), skill);
  for (let i = 0; i < 60 * 120 && s.phase !== 'results'; i++) {
    now += FRAME;
    events.push(...s.tick(now));
    const d = s.activeDrill();
    if (d && !silent.includes(d.kind)) for (const a of bot.step(d, now)) {
      if (a.type === 'move') s.pointerMove(a.p, now);
      else s.pointerDown(a.p, now);
    }
  }
  return { events, now };
}

describe('BoothSession', () => {
  it('runs attract -> callsign -> five drills -> results, in about a minute', () => {
    const s = new BoothSession();
    expect(s.phase).toBe('attract');
    const { events, now } = playRun(s, 0, 1, 0.8);
    expect(s.phase).toBe('results');
    const finished = events.filter((e) => e.type === 'finished');
    expect(finished).toHaveLength(1);
    const report = s.report!;
    expect(report.callsign).toBe('ACE');
    expect(report.results.map((r) => r.kind)).toEqual(['reaction', 'flick', 'tracking', 'decision', 'awareness']);
    expect(now).toBeGreaterThan(45_000);
    expect(now).toBeLessThan(75_000);
  });

  it('shows a short intro card before each drill', () => {
    const s = new BoothSession();
    s.begin(0);
    s.submitCallsign('ACE', 0, 1, ARENA);
    expect(s.phase).toBe('intro');
    expect(s.drillIndex).toBe(0);
    s.tick(SESSION_DEFAULTS.introMs - 1);
    expect(s.phase).toBe('intro');
    s.tick(SESSION_DEFAULTS.introMs);
    expect(s.phase).toBe('drill');
    expect(s.activeDrill()?.kind).toBe('reaction');
  });

  it('a better bot gets a better overall rating', () => {
    const good = new BoothSession();
    playRun(good, 0, 7, 0.95);
    const bad = new BoothSession();
    playRun(bad, 0, 7, 0.1);
    expect(good.report!.overall).toBeGreaterThan(bad.report!.overall + 25);
  });

  it('a player who walks away mid-run is reset to attract with no score', () => {
    const s = new BoothSession();
    s.begin(0);
    s.submitCallsign('AFK', 0, 3, ARENA);
    let events: SessionEvent[] = [];
    for (let now = 0; now < 60_000 && s.phase !== 'attract'; now += FRAME) events = events.concat(s.tick(now));
    expect(s.phase).toBe('attract');
    expect(events.some((e) => e.type === 'aborted')).toBe(true);
    expect(events.some((e) => e.type === 'finished')).toBe(false);
    expect(s.report).toBeNull();
  });

  it('one silent drill is forgiven, two silent drills in a row abort the run', () => {
    const one = new BoothSession();
    const a = playRun(one, 0, 21, 0.7, 'ACE', ['flick']).events;
    expect(one.phase).toBe('results');
    expect(a.some((e) => e.type === 'aborted')).toBe(false);
    expect(a.filter((e) => e.type === 'finished')).toHaveLength(1);
    expect(one.report!.results).toHaveLength(5);

    // the played tracking drill between them resets the counter; without the reset it would reach 2 at decision
    const apart = new BoothSession();
    const b = playRun(apart, 0, 21, 0.7, 'ACE', ['flick', 'decision']).events;
    expect(apart.phase).toBe('results');
    expect(b.some((e) => e.type === 'aborted')).toBe(false);
    expect(apart.report!.results).toHaveLength(5);

    const row = new BoothSession();
    const c = playRun(row, 0, 21, 0.7, 'ACE', ['flick', 'tracking']).events;
    expect(row.phase).toBe('attract');
    expect(c.filter((e) => e.type === 'aborted')).toHaveLength(1);
    expect(c.some((e) => e.type === 'finished')).toBe(false);
    expect(row.report).toBeNull();
    // 3 drill ends (reaction, flick, tracking): the quiet-drills rule fired at the end of tracking, not the 20 s idle rule mid-drill
    expect(c.filter((e) => e.type === 'drillEnd')).toHaveLength(3);
    expect(c.map((e) => e.type).filter((t) => t === 'drillEnd' || t === 'aborted').at(-1)).toBe('aborted');
  });

  it('the results screen returns to attract on its own', () => {
    const s = new BoothSession();
    const { now } = playRun(s, 0, 2, 0.6);
    s.tick(now + SESSION_DEFAULTS.resultsIdleMs - 10);
    expect(s.phase).toBe('results');
    s.tick(now + SESSION_DEFAULTS.resultsIdleMs + 10);
    expect(s.phase).toBe('attract');
    expect(s.report).toBeNull();
    expect(s.activeDrill()).toBeNull();
  });

  it('the callsign screen times out back to attract', () => {
    const s = new BoothSession();
    s.begin(0);
    expect(s.phase).toBe('callsign');
    s.tick(SESSION_DEFAULTS.callsignIdleMs + 1);
    expect(s.phase).toBe('attract');
  });

  it('touching the callsign screen keeps it alive', () => {
    const s = new BoothSession();
    s.begin(0);
    s.touch(SESSION_DEFAULTS.callsignIdleMs - 100);
    s.tick(SESSION_DEFAULTS.callsignIdleMs + 1);
    expect(s.phase).toBe('callsign');
  });

  it('an empty callsign gets a guest name', () => {
    const s = new BoothSession();
    s.begin(0);
    s.submitCallsign('!!!', 0, 5, ARENA);
    expect(s.callsign).toMatch(/^SKY\d{3}$/);
  });

  it('500 back-to-back runs: every run finishes once and nothing leaks between players', () => {
    const s = new BoothSession();
    let t = 0;
    let finished = 0;
    for (let i = 0; i < 500; i++) {
      const { events, now } = playRun(s, t, 1000 + i, (i % 10) / 10);
      finished += events.filter((e) => e.type === 'finished').length;
      expect(s.report!.results).toHaveLength(5);
      s.nextPlayer(now);
      expect(s.phase).toBe('attract');
      expect(s.report).toBeNull();
      expect(s.activeDrill()).toBeNull();
      expect(s.drillIndex).toBe(0);
      t = now + 1;
    }
    expect(finished).toBe(500);
  }, 60_000);

  it('play again keeps the callsign and starts a fresh run', () => {
    const s = new BoothSession();
    const { now } = playRun(s, 0, 4, 0.5, 'REMATCH');
    s.playAgain(now, 99, ARENA);
    expect(s.phase).toBe('intro');
    expect(s.callsign).toBe('REMATCH');
    expect(s.drillIndex).toBe(0);
    expect(s.report).toBeNull();
  });
});

describe('results countdown', () => {
  it('counts down and restarts when the player touches the screen', () => {
    const s = new BoothSession();
    s.begin(0);
    s.submitCallsign('ACE', 0, 1, ARENA);
    // fast-forward through the run with a bot
    const bot = new Bot(mulberry32(2), 0.7);
    let now = 0;
    while (s.phase !== 'results' && now < 120_000) {
      now += FRAME;
      s.tick(now);
      const d = s.activeDrill();
      if (d) for (const a of bot.step(d, now)) a.type === 'move' ? s.pointerMove(a.p, now) : s.pointerDown(a.p, now);
    }
    expect(s.resultsLeftMs(now)).toBe(SESSION_DEFAULTS.resultsIdleMs);
    expect(s.resultsLeftMs(now + 5000)).toBe(SESSION_DEFAULTS.resultsIdleMs - 5000);
    s.touch(now + 5000);
    expect(s.resultsLeftMs(now + 6000)).toBe(SESSION_DEFAULTS.resultsIdleMs - 1000);
  });
});

describe('idle limits fit every drill', () => {
  it('a player who skips the minimap recall windows is not aborted mid-drill', () => {
    const s = new BoothSession();
    s.begin(0);
    s.submitCallsign('SLOW', 0, 11, ARENA);
    const bot = new Bot(mulberry32(12), 0.6);
    let now = 0;
    let aborted = false;
    while (s.phase !== 'results' && now < 150_000) {
      now += FRAME;
      for (const e of s.tick(now)) if (e.type === 'aborted') aborted = true;
      if (s.phase === 'attract') break;
      const d = s.activeDrill();
      // plays drills 1-4 normally, then touches nothing during map awareness
      if (d && d.kind !== 'awareness') for (const a of bot.step(d, now)) a.type === 'move' ? s.pointerMove(a.p, now) : s.pointerDown(a.p, now);
    }
    expect(aborted).toBe(false);
    expect(s.phase).toBe('results');
  });
});
