import type { Drill, Vec } from '../src/core/types';

export const ARENA = { w: 1600, h: 900 };

/** Step a drill frame by frame (60 fps) until it is done or `maxMs` passes; `onFrame` may send input. */
export function runFrames(drill: Drill, start: number, maxMs: number, onFrame: (now: number) => void): number {
  let now = start;
  const end = start + maxMs;
  while (!drill.done() && now < end) {
    now += 1000 / 60;
    drill.update(now);
    onFrame(now);
  }
  return now;
}

export const far: Vec = { x: -500, y: -500 };
