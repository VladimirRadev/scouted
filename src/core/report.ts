import type { DrillKind, DrillResult } from './types';
import { isBlocked } from './blocklist';

export type Attributes = Record<DrillKind, number>;

export const ATTR_LABELS: Record<DrillKind, string> = {
  reaction: 'REACTION',
  flick: 'FLICK',
  tracking: 'TRACKING',
  decision: 'DECISION',
  awareness: 'AWARENESS',
};

export function attributesFrom(results: readonly DrillResult[]): Attributes {
  const a: Attributes = { reaction: 0, flick: 0, tracking: 0, decision: 0, awareness: 0 };
  for (const r of results) a[r.kind] = r.score;
  return a;
}

export function overallRating(a: Attributes): number {
  const vals = Object.values(a);
  return Math.min(99, Math.round(vals.reduce((x, y) => x + y, 0) / vals.length));
}

export interface Tier {
  id: 'pro' | 'semipro' | 'contender' | 'rising' | 'rookie';
  label: string;
}

export function tierFor(overall: number): Tier {
  if (overall >= 90) return { id: 'pro', label: 'PRO PROSPECT' };
  if (overall >= 75) return { id: 'semipro', label: 'SEMI-PRO' };
  if (overall >= 55) return { id: 'contender', label: 'CONTENDER' };
  if (overall >= 35) return { id: 'rising', label: 'RISING' };
  return { id: 'rookie', label: 'ROOKIE' };
}

export type ArchetypeId = 'entry' | 'sniper' | 'anchor' | 'clutch' | 'shotcaller' | 'franchise' | 'undiscovered';

export interface Archetype {
  id: ArchetypeId;
  title: string;
  tagline: string;
}

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  entry: { id: 'entry', title: 'ENTRY FRAGGER', tagline: 'First through the door, first shot fired.' },
  sniper: { id: 'sniper', title: 'SNIPER', tagline: 'One flick, one pick. Owns the long angles.' },
  anchor: { id: 'anchor', title: 'ANCHOR', tagline: 'Locks onto a target and never lets go.' },
  clutch: { id: 'clutch', title: 'CLUTCH SPECIALIST', tagline: 'Cold under pressure. Never hits a teammate.' },
  shotcaller: { id: 'shotcaller', title: 'SHOTCALLER', tagline: 'Sees the whole map. Calls the play early.' },
  franchise: { id: 'franchise', title: 'FRANCHISE PLAYER', tagline: 'No weak spot. Build the roster around them.' },
  undiscovered: { id: 'undiscovered', title: 'UNDISCOVERED', tagline: 'Raw tools. Come back and climb the board.' },
};

const BY_BEST: Record<DrillKind, ArchetypeId> = {
  reaction: 'entry',
  flick: 'sniper',
  tracking: 'anchor',
  decision: 'clutch',
  awareness: 'shotcaller',
};

const ORDER: DrillKind[] = ['reaction', 'flick', 'tracking', 'decision', 'awareness'];

function bestKind(a: Attributes): DrillKind {
  return ORDER.reduce((best, k) => (a[k] > a[best] ? k : best), ORDER[0]!);
}

function worstKind(a: Attributes): DrillKind {
  return ORDER.reduce((worst, k) => (a[k] < a[worst] ? k : worst), ORDER[0]!);
}

export function archetypeFor(a: Attributes): Archetype {
  const ovr = overallRating(a);
  const vals = Object.values(a);
  if (ovr < 30) return ARCHETYPES.undiscovered;
  if (ovr >= 70 && Math.max(...vals) - Math.min(...vals) <= 12) return ARCHETYPES.franchise;
  return ARCHETYPES[BY_BEST[bestKind(a)]];
}

function stat(results: readonly DrillResult[], kind: DrillKind, key: string): number {
  return results.find((r) => r.kind === kind)?.stats[key] ?? 0;
}

/** Two short lines a scout would write: the standout tool and the thing to train. */
export function scoutNotes(results: readonly DrillResult[]): string[] {
  const a = attributesFrom(results);
  const s = (k: DrillKind, key: string) => stat(results, k, key);
  const strength: Record<DrillKind, () => string> = {
    reaction: () => `Standout trigger: ${s('reaction', 'bestMs')} ms best reaction.`,
    flick: () => `Standout aim: ${s('flick', 'hits')} flicks in 10 s at ${s('flick', 'accuracy')}% accuracy.`,
    tracking: () => `Standout tracking: on target ${s('tracking', 'onTargetPct')}% of the time.`,
    decision: () =>
      `Standout discipline: ${s('decision', 'hostileHits')} hostiles down, ${s('decision', 'friendlyFire')} friendly fire.`,
    awareness: () => `Standout map sense: recalls pings within ${s('awareness', 'avgErrorPct')}% of the map.`,
  };
  const weakness: Record<DrillKind, () => string> = {
    reaction: () => `Train reaction: ${s('reaction', 'avgMs')} ms average. Rest the finger, watch the centre.`,
    flick: () => `Train flicks: ${s('flick', 'misses')} misses. Snap to the target, then click.`,
    tracking: () => `Train tracking: ${s('tracking', 'onTargetPct')}% on target. Follow the curve, smooth wrist.`,
    decision: () =>
      `Train target ID: ${s('decision', 'friendlyFire')} friendly fire, ${s('decision', 'missedHostiles')} missed. Read the shape first.`,
    awareness: () => `Train map sense: ${s('awareness', 'avgErrorPct')}% recall error. Glance at the minimap more.`,
  };
  return [strength[bestKind(a)](), weakness[worstKind(a)]()];
}

export interface Report {
  callsign: string;
  overall: number;
  tier: Tier;
  archetype: Archetype;
  attributes: Attributes;
  notes: string[];
  results: DrillResult[];
}

export function buildReport(callsign: string, results: readonly DrillResult[]): Report {
  const attributes = attributesFrom(results);
  const overall = overallRating(attributes);
  return {
    callsign,
    overall,
    tier: tierFor(overall),
    archetype: archetypeFor(attributes),
    attributes,
    notes: scoutNotes(results),
    results: [...results],
  };
}

/** Booth callsigns: A-Z and 0-9, at most 8 characters; '' when nothing usable (or blocked) remains. */
export function sanitizeCallsign(raw: string): string {
  const s = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return isBlocked(s) ? '' : s;
}
