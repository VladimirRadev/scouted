import { Bot } from './bot';
import { mulberry32 } from './rng';
import type { Strokes } from './signature';
import type { Arena } from './types';

/**
 * The run behind "Watch one signing". The game rules, the bot and the clock are exact, so a seed is the whole
 * recording: the same clicks, the same scores, every time (tests/recorded.test.ts checks it).
 */
export const RECORDED = { callsign: 'NOVA', seed: 20261222, botSeed: 81, skill: 0.8 };
/** Whole milliseconds, so the replay does not depend on when it starts. */
export const REPLAY_STEP_MS = 16;
export const REPLAY_SPEED = 7;

export const recordedBot = () => new Bot(mulberry32(RECORDED.botSeed), RECORDED.skill);
export const arenaFor = (portrait: boolean): Arena => (portrait ? { w: 900, h: 1600 } : { w: 1600, h: 900 });

const path = (points: [number, number][]) =>
  points.flatMap(([x, y], i) => {
    const next = points[i + 1];
    return next ? Array.from({ length: 8 }, (_, t) => ({ x: x + ((next[0] - x) * t) / 8, y: y + ((next[1] - y) * t) / 8 })) : [{ x, y }];
  });

/** How the bot signs: one line of peaks and an underline. */
export const BOT_SIGNATURE: Strokes = [
  path([
    [0.03, 0.75], [0.1, 0.12], [0.12, 0.1], [0.2, 0.8], [0.21, 0.78], [0.27, 0.06], [0.29, 0.08], [0.27, 0.45], [0.31, 0.72], [0.36, 0.42], [0.39, 0.46], [0.38, 0.66],
    [0.42, 0.6], [0.46, 0.42], [0.49, 0.7], [0.53, 0.4], [0.56, 0.44], [0.57, 0.66], [0.62, 0.5], [0.65, 0.44], [0.66, 0.66], [0.72, 0.62], [0.82, 0.55], [0.97, 0.48],
  ]),
  path([[0.12, 0.92], [0.4, 0.86], [0.7, 0.86], [0.9, 0.82]]),
];
