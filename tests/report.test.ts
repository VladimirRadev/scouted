import { describe, expect, it } from 'vitest';
import {
  archetypeFor,
  attributesFrom,
  buildReport,
  overallRating,
  sanitizeCallsign,
  scoutNotes,
  tierFor,
  type Attributes,
} from '../src/core/report';
import type { DrillResult } from '../src/core/types';

const attrs = (a: Partial<Attributes>): Attributes => ({
  reaction: 50,
  flick: 50,
  tracking: 50,
  decision: 50,
  awareness: 50,
  ...a,
});

const results = (a: Attributes): DrillResult[] => [
  { kind: 'reaction', score: a.reaction, stats: { avgMs: 260, bestMs: 221, early: 0 } },
  { kind: 'flick', score: a.flick, stats: { hits: 12, misses: 2, accuracy: 86, avgFlickMs: 610 } },
  { kind: 'tracking', score: a.tracking, stats: { onTargetPct: 64.2 } },
  {
    kind: 'decision',
    score: a.decision,
    stats: { hostileHits: 9, missedHostiles: 1, friendlyFire: 1, correctHolds: 4, avgRtMs: 430, strays: 0 },
  },
  { kind: 'awareness', score: a.awareness, stats: { avgErrorPct: 9.5, perfect: 3 } },
];

describe('report', () => {
  it('collects attributes from drill results', () => {
    const a = attrs({ reaction: 91, awareness: 12 });
    expect(attributesFrom(results(a))).toEqual(a);
  });

  it('a missing drill counts as 0', () => {
    expect(attributesFrom([]).flick).toBe(0);
  });

  it('overall is the rounded mean, capped at 99', () => {
    expect(overallRating(attrs({}))).toBe(50);
    expect(overallRating(attrs({ reaction: 100, flick: 100, tracking: 100, decision: 100, awareness: 100 }))).toBe(99);
    expect(overallRating(attrs({ reaction: 0, flick: 0, tracking: 0, decision: 0, awareness: 0 }))).toBe(0);
  });

  it('tiers rise with the overall rating', () => {
    expect(tierFor(95).label).toBe('PRO PROSPECT');
    expect(tierFor(80).label).toBe('SEMI-PRO');
    expect(tierFor(60).label).toBe('CONTENDER');
    expect(tierFor(40).label).toBe('RISING');
    expect(tierFor(10).label).toBe('ROOKIE');
  });

  it('archetype follows the best attribute', () => {
    expect(archetypeFor(attrs({ reaction: 90 })).id).toBe('entry');
    expect(archetypeFor(attrs({ flick: 90 })).id).toBe('sniper');
    expect(archetypeFor(attrs({ tracking: 90 })).id).toBe('anchor');
    expect(archetypeFor(attrs({ decision: 90 })).id).toBe('clutch');
    expect(archetypeFor(attrs({ awareness: 90 })).id).toBe('shotcaller');
  });

  it('balanced and strong is a franchise player; very low is undiscovered', () => {
    expect(archetypeFor(attrs({ reaction: 80, flick: 78, tracking: 75, decision: 82, awareness: 77 })).id).toBe(
      'franchise',
    );
    expect(archetypeFor(attrs({ reaction: 20, flick: 10, tracking: 30, decision: 15, awareness: 25 })).id).toBe(
      'undiscovered',
    );
  });

  it('scout notes name the strength and the weakness with real numbers', () => {
    const notes = scoutNotes(results(attrs({ reaction: 92, awareness: 11 })));
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/221 ms/);
    expect(notes[1]).toMatch(/9\.5%/);
  });

  it('buildReport puts it together', () => {
    const r = buildReport('ACE', results(attrs({ flick: 88 })));
    expect(r.callsign).toBe('ACE');
    expect(r.archetype.id).toBe('sniper');
    expect(r.overall).toBe(overallRating(r.attributes));
    expect(r.tier.label).toBeTruthy();
  });
});

describe('sanitizeCallsign', () => {
  it('uppercases and strips to A-Z, 0-9, max 8 chars', () => {
    expect(sanitizeCallsign('  ace!! ')).toBe('ACE');
    expect(sanitizeCallsign('averyverylongname')).toBe('AVERYVER');
    expect(sanitizeCallsign('x_y-z9')).toBe('XYZ9');
  });

  it('returns empty for nothing usable, so the UI can assign a guest callsign', () => {
    expect(sanitizeCallsign('!!!')).toBe('');
  });

  it('blocks obvious slurs and profanity', () => {
    expect(sanitizeCallsign('fuck')).toBe('');
    expect(sanitizeCallsign('xxSHITxx')).toBe('');
  });
});
