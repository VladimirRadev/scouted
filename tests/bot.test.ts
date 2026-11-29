import { describe, expect, it } from 'vitest';
import { Bot } from '../src/core/bot';
import { makeDrill } from '../src/core/session';
import { mulberry32 } from '../src/core/rng';
import { DRILL_ORDER } from '../src/core/types';
import { ARENA } from './helpers';

function score(kind: (typeof DRILL_ORDER)[number], skill: number, seed: number) {
  const d = makeDrill(kind, mulberry32(seed), ARENA);
  d.start(0);
  const bot = new Bot(mulberry32(seed + 100), skill);
  for (let now = 0; now < 60_000 && !d.done(); now += 1000 / 60) {
    d.update(now);
    for (const a of bot.step(d, now)) {
      if (a.type === 'move') d.pointerMove(a.p, now);
      else d.pointerDown(a.p, now);
    }
  }
  return d.result().score;
}

describe('Bot (used for the attract demo, the soak test and the video)', () => {
  for (const kind of DRILL_ORDER) {
    it(`a skilled bot beats a weak bot at ${kind}`, () => {
      let hi = 0;
      let lo = 0;
      for (let seed = 1; seed <= 6; seed++) {
        hi += score(kind, 0.95, seed);
        lo += score(kind, 0.1, seed);
      }
      expect(hi).toBeGreaterThan(lo);
    });
  }

  it('exposes a cursor that moves smoothly (no teleporting) during flicks', () => {
    const d = makeDrill('flick', mulberry32(1), ARENA);
    d.start(0);
    const bot = new Bot(mulberry32(2), 0.7);
    let prev = { ...bot.cursor };
    let maxJump = 0;
    for (let now = 0; now < 5000; now += 1000 / 60) {
      d.update(now);
      for (const a of bot.step(d, now)) if (a.type === 'down') d.pointerDown(a.p, now);
      maxJump = Math.max(maxJump, Math.hypot(bot.cursor.x - prev.x, bot.cursor.y - prev.y));
      prev = { ...bot.cursor };
    }
    expect(maxJump).toBeLessThan(200);
  });
});
