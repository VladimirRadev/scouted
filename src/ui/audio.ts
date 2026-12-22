/** All sound is synthesized with Web Audio at runtime: no audio files, no licensing questions. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  enabled = true;

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
  }

  private tone(freq: number, dur: number, type: OracleType = 'sine', vol = 0.6, slideTo?: number, delay = 0): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  hit(): void {
    this.tone(880, 0.09, 'triangle', 0.5, 1320);
  }
  miss(): void {
    this.tone(180, 0.12, 'square', 0.18, 120);
  }
  go(): void {
    this.tone(1046, 0.12, 'sine', 0.6);
    this.tone(1568, 0.16, 'sine', 0.4, undefined, 0.05);
  }
  early(): void {
    this.tone(140, 0.28, 'sawtooth', 0.25, 90);
  }
  friendly(): void {
    this.tone(320, 0.18, 'square', 0.25, 160);
    this.tone(240, 0.22, 'square', 0.2, 120, 0.12);
  }
  spawn(): void {
    this.tone(660, 0.05, 'sine', 0.15);
  }
  place(): void {
    this.tone(520, 0.07, 'triangle', 0.35);
  }
  key(): void {
    this.tone(1200, 0.03, 'square', 0.08);
  }
  drillDone(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.4, undefined, i * 0.07));
  }
  private noise(dur: number, freq: number, q: number, vol: number, rise: number, delay = 0): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const { ctx } = this;
    const t0 = ctx.currentTime + delay;
    if (!this.hiss) {
      this.hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.hiss;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.02);
  }

  /** The rubber stamp hits the desk. */
  stamp(): void {
    this.tone(150, 0.22, 'sine', 1, 42);
    this.noise(0.09, 900, 0.7, 1, 0.004);
    this.noise(0.05, 3200, 1, 0.4, 0.003, 0.012);
  }

  /** A small crowd: a roar in three bands that swells and falls, and single claps on top. */
  crowd(): void {
    this.noise(3.4, 520, 0.8, 0.5, 0.45);
    this.noise(3.2, 1100, 1.2, 0.4, 0.6);
    this.noise(2.8, 1900, 1.6, 0.18, 0.5);
    for (let i = 0; i < 60; i++) this.noise(0.05, 1100 + Math.random() * 1200, 1.4, 0.25 + Math.random() * 0.3, 0.004, 0.25 + Math.random() ** 1.4 * 3);
  }

  /** A pen on paper, one short scratch. */
  pen(): void {
    this.noise(0.07, 4200, 2, 0.12, 0.02);
  }

  fanfare(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.45, undefined, i * 0.11));
    this.tone(1568, 0.5, 'sine', 0.25, undefined, 0.45);
  }
}

type OracleType = OscillatorType;
