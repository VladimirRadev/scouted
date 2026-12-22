import { afterEach, expect, it, vi } from 'vitest';
import { Sfx } from '../src/ui/audio';

afterEach(() => vi.unstubAllGlobals());

it('sound off means that not one sound is made, also for the stamp and the crowd', () => {
  let made = 0;
  const param = { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
  const node = () => {
    made++;
    return { gain: param, frequency: param, Q: param, connect: (n: unknown) => n, start: () => {}, stop: () => {} };
  };
  class FakeContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 100;
    destination = {};
    createGain = node;
    createOscillator = node;
    createBufferSource = node;
    createBiquadFilter = node;
    createBuffer = () => ({ getChannelData: () => new Float32Array(200) });
  }
  vi.stubGlobal('window', { AudioContext: FakeContext });
  const sfx = new Sfx();
  sfx.unlock();
  const all = () => [sfx.stamp, sfx.crowd, sfx.pen, sfx.fanfare, sfx.hit, sfx.go, sfx.drillDone].forEach((f) => f.call(sfx));
  made = 0;
  sfx.enabled = false;
  all();
  expect(made).toBe(0);
  sfx.enabled = true;
  all();
  expect(made).toBeGreaterThan(100);
});
