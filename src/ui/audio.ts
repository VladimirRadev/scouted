/** All sound is synthesized with Web Audio at runtime: no audio files, no licensing questions. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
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
  fanfare(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.45, undefined, i * 0.11));
    this.tone(1568, 0.5, 'sine', 0.25, undefined, 0.45);
  }
}

type OracleType = OscillatorType;
