/**
 * Score curves for the five drills. Every drill score is an integer 0..100.
 * The anchor values come from typical mouse/touch numbers: a 170 ms average reaction is
 * elite, 470 ms is a first-timer; 17 clean flicks in 10 s is pro level, 3 is a miss-fest.
 */
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linear map: `best` -> 100, `worst` -> 0, clamped. Works for "lower is better" and "higher is better". */
export function lerpScore(best: number, worst: number, value: number): number {
  if (best === worst) return value === best ? 100 : 0;
  // `+ 0` turns -0 (from 0 / negative span) into 0.
  // noinspection PointlessArithmeticExpressionJS
  return Math.round(100 * clamp01((value - worst) / (best - worst))) + 0;
}

export const REACTION_BEST_MS = 170;
export const REACTION_WORST_MS = 470;

export function reactionScore(avgMs: number): number {
  return lerpScore(REACTION_BEST_MS, REACTION_WORST_MS, avgMs);
}

/** A miss costs half a hit, so spamming clicks never pays. */
export function flickScore(hits: number, misses: number): number {
  return lerpScore(17, 3, hits - 0.5 * misses);
}

export function trackingScore(onTargetRatio: number): number {
  return lerpScore(0.85, 0.15, onTargetRatio);
}

export interface DecisionTally {
  hostileHits: number;
  missedHostiles: number;
  friendlyFire: number;
  correctHolds: number;
  /** Average reaction time on hostile hits; ignored when there are none. */
  avgRtMs: number;
}

/**
 * Shoot / hold discipline. Correct holds count half (doing nothing is easy),
 * friendly fire counts 1.5x as a mistake. Speed scales the result from 60% to 100%.
 */
export function decisionScore(t: DecisionTally): number {
  const good = t.hostileHits + 0.5 * t.correctHolds;
  const bad = t.missedHostiles + 1.5 * t.friendlyFire;
  if (good + bad === 0) return 0;
  const accuracy = good / (good + bad);
  const speed = t.hostileHits > 0 ? clamp01((700 - t.avgRtMs) / 400) : 0;
  return Math.round(100 * accuracy * (0.6 + 0.4 * speed));
}

/** Average recall error as a fraction of the minimap size. */
export function awarenessScore(avgError: number): number {
  return lerpScore(0.04, 0.3, avgError);
}
