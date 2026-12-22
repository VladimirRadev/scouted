import { describe, expect, it } from 'vitest';
import { arenaFor, BOT_SIGNATURE, RECORDED, recordedBot, REPLAY_STEP_MS } from '../src/core/recorded';
import { roleOf } from '../src/core/roster';
import { BoothSession } from '../src/core/session';
import { encodeSignature, isSignature } from '../src/core/signature';
import type { Report } from '../src/core/report';

function replay(from: number, portrait: boolean): { report: Report; ms: number } {
  const session = new BoothSession();
  const bot = recordedBot();
  let t = from;
  session.begin(t);
  session.submitCallsign(RECORDED.callsign, t, RECORDED.seed, arenaFor(portrait));
  for (let i = 0; i < 20_000; i++) {
    t += REPLAY_STEP_MS;
    const d = session.activeDrill();
    if (d)
      for (const a of bot.step(d, t)) {
        if (a.type === 'move') session.pointerMove(a.p, t);
        else session.pointerDown(a.p, t);
      }
    for (const ev of session.tick(t)) if (ev.type === 'finished') return { report: ev.report, ms: t - from };
  }
  throw new Error('the recorded run did not finish');
}

describe('the recorded run behind "Watch one signing"', () => {
  it.each([false, true])('is the same run every time, whenever it starts (portrait: %s)', (portrait) => {
    const first = replay(0, portrait);
    console.info(portrait, first.ms, first.report.overall, first.report.archetype.id, first.report.attributes);
    for (const from of [16, 12_345, 987_654_321]) expect(replay(from, portrait)).toEqual(first);
    // It must end in a signing: the replay shows a signature and the stamp.
    expect(roleOf({ archetype: first.report.archetype.id, attrs: first.report.attributes })).not.toBeNull();
    expect(first.ms).toBeLessThan(75_000);
  });

  it('has a signature that fits on a card', () => {
    expect(isSignature(encodeSignature(BOT_SIGNATURE))).toBe(true);
  });
});
