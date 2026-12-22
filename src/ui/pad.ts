import type { Strokes } from '../core/signature';
import type { Vec } from '../core/types';
import { drawInk, makeCanvas } from './poster';

/** This long after the pen leaves the paper, the signature counts as finished. */
const PEN_UP_MS = 1100;

/** The signature line: draws with mouse, finger or pen, and reports the strokes when the fan is done. */
export class SignaturePad {
  private strokes: Strokes = [];
  private readonly g: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private raf = 0;
  private active: number | null = null;
  private done = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly h: { signed(strokes: Strokes): void; scratch(): void },
  ) {
    const k = Math.min(window.devicePixelRatio || 1, 2);
    [this.canvas, this.g] = makeCanvas(host.clientWidth * k, host.clientHeight * k);
    host.appendChild(this.canvas);
    host.addEventListener('pointerdown', (e) => {
      if (this.active !== null || this.done || this.raf) return;
      e.preventDefault();
      clearTimeout(this.timer);
      this.active = e.pointerId;
      host.setPointerCapture(e.pointerId);
      this.strokes.push([this.at(e)]);
      this.h.scratch();
    });
    host.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.active) return;
      const stroke = this.strokes.at(-1)!;
      // A long scribble stays bounded; the encoder keeps 40 points anyway.
      if (stroke.length < 2000) stroke.push(this.at(e));
      if (stroke.length % 12 === 0) this.h.scratch();
      this.draw(this.strokes);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.active) return;
      this.active = null;
      if (this.length() > 0.12) this.timer = setTimeout(() => this.takePen(), PEN_UP_MS);
      else {
        const hint = host.querySelector('.pad-hint');
        if (hint) hint.textContent = 'A little longer, please';
        host.classList.remove('inked');
      }
    };
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
  }

  private at(e: PointerEvent): Vec {
    const b = this.host.getBoundingClientRect();
    return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
  }

  private length(): number {
    return this.strokes.reduce((sum, s) => sum + s.reduce((l, p, i) => (i ? l + Math.hypot(p.x - s[i - 1]!.x, p.y - s[i - 1]!.y) : 0), 0), 0);
  }

  private draw(strokes: Strokes): void {
    const { width, height } = this.canvas;
    this.host.classList.add('inked');
    this.g.clearRect(0, 0, width, height);
    drawInk(this.g, strokes, 0, 0, width, height, height * 0.05);
  }

  private finish(strokes: Strokes): void {
    if (this.done) return;
    this.done = true;
    this.h.signed(strokes);
  }

  /** What is on the paper now is the signature. */
  takePen(): void {
    clearTimeout(this.timer);
    this.finish(this.strokes);
  }

  /** The bot signs: the same strokes appear point by point. */
  play(strokes: Strokes, ms: number): void {
    const total = strokes.reduce((n, s) => n + s.length, 0);
    const t0 = performance.now();
    const frame = (now: number) => {
      let left = Math.ceil((total * (now - t0)) / ms);
      const part = strokes.map((s) => {
        const cut = s.slice(0, Math.max(0, left));
        left -= s.length;
        return cut;
      });
      this.draw(part);
      if (now - t0 < ms) this.raf = requestAnimationFrame(frame);
      else this.finish(strokes);
    };
    this.raf = requestAnimationFrame(frame);
  }

  destroy(): void {
    this.done = true;
    clearTimeout(this.timer);
    cancelAnimationFrame(this.raf);
  }
}
