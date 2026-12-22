import type { Entry } from '../core/leaderboard';
import { ARCHETYPES } from '../core/report';
import { roleOf, type RoleId } from '../core/roster';
import { throwConfetti } from './confetti';
import { drawPoster, makeCanvas, stampCanvas, stampPlace, type PosterData, type Stamp } from './poster';
import { drawTeamPhoto } from './teamphoto';

export const posterOf = (e: Entry, stamp: Stamp | null, replaces?: string): PosterData => ({
  callsign: e.callsign,
  role: roleOf(e),
  rating: e.overall,
  day: e.day,
  sig: e.sig ?? '',
  stamp,
  replaces,
});

const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

export function posterLabel(p: PosterData): string {
  if (p.rating === null) return "Today's five: this could be your name";
  const role = p.role ? ARCHETYPES[p.role].title : 'undiscovered';
  return `${p.stamp ?? ''}: ${p.callsign}, ${role}, ${p.rating} of 100 points${p.replaces ? `, takes the place of ${p.replaces}` : ''}`;
}

/** A poster as DOM: the print, and the stamp on top as its own layer, so CSS can let it fall. */
export function posterElement(w: number, h: number, p: PosterData, stampFalls = false): HTMLElement {
  const el = document.createElement('div');
  el.className = `sheet${stampFalls ? ' stamping' : ''}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', posterLabel(p));
  const k = dpr();
  const [print, g] = makeCanvas(w * k, h * k);
  drawPoster(g, print.width, print.height, p, false);
  el.appendChild(print);
  if (p.stamp) {
    const at = stampPlace(w, h);
    const stamp = stampCanvas(p.stamp, at.w * w * k, p.day);
    stamp.className = 'stamp';
    stamp.style.cssText = `left:${at.cx * 100}%;top:${at.cy * 100}%;width:${at.w * 100}%;--turn:${at.deg}deg`;
    el.appendChild(stamp);
  }
  return el;
}

export type Scene =
  | { type: 'signed'; entry: Entry; released: Entry | null; ms: number }
  | { type: 'team'; five: Record<RoleId, Entry>; call: boolean; ms: number };

/**
 * What is left to show after staff removed some entries. A signing survives when only the released fan was removed:
 * the new player is still announced, without the other name. A team photo with a removed face is dropped.
 */
export function withoutGone(scenes: readonly Scene[], gone: ReadonlySet<string>): Scene[] {
  return scenes.flatMap((s): Scene[] => {
    if (s.type === 'team') return Object.values(s.five).some((e) => gone.has(e.id)) ? [] : [s];
    if (gone.has(s.entry.id)) return [];
    return [s.released && gone.has(s.released.id) ? { ...s, released: null } : s];
  });
}

/** Time from the poster's arrival to the thump of the stamp; matches the `stamp-fall` animation in style.css. */
export const STAMP_AT_MS = 900;
export const RELEASED_MS = 3000;

export interface AnnounceHooks {
  calm: boolean;
  /** The stamp hits the paper. */
  onStamp?: (word: Stamp) => void;
  onEnd: () => void;
}

/**
 * Full-screen announcements, one after another. The big screen and the booth screen both use it.
 * `ids` are the entries on show: when staff removes one of them, the caller stops the show at once.
 */
export class Announcer {
  private queue: Scene[] = [];
  private el: HTMLElement | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private stopConfetti: (() => void) | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly hooks: () => AnnounceHooks,
  ) {}

  get busy(): boolean {
    return this.el !== null;
  }

  /** Every entry now showing or waiting to be shown. */
  get ids(): string[] {
    return this.queue.flatMap((s) => (s.type === 'team' ? Object.values(s.five).map((e) => e.id) : [s.entry.id, ...(s.released ? [s.released.id] : [])]));
  }

  play(...scenes: Scene[]): void {
    // Staff may press "call the five" again and again: one call at a time is enough.
    const calling = this.queue.some((s) => s.type === 'team' && s.call);
    this.queue.push(...scenes.filter((s) => !(calling && s.type === 'team' && s.call)));
    if (!this.busy && this.queue.length) this.next();
  }

  /** Takes everything down at once; with `gone`, only what shows one of these entries. */
  stop(gone?: ReadonlySet<string>): void {
    const current = this.queue[0];
    if (!current) return;
    this.queue = gone ? withoutGone(this.queue, gone) : [];
    if (this.queue[0] === current) return;
    this.clear();
    if (this.queue.length) this.next();
    else this.hooks().onEnd();
  }

  /** After a rotation or a resize: the scene starts again in the new size. */
  refit(): void {
    if (this.busy) this.next();
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.stopConfetti?.();
    this.stopConfetti = null;
    this.el?.remove();
    this.el = null;
  }

  private after(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private next(): void {
    this.clear();
    const s = this.queue[0]!;
    const { calm, onStamp } = this.hooks();
    const el = document.createElement('div');
    el.className = 'announce';
    el.setAttribute('role', 'alert');
    this.host.appendChild(el);
    this.el = el;
    const [w, h] = [el.clientWidth, el.clientHeight];
    const party = () => {
      if (!calm) this.stopConfetti = throwConfetti(el);
    };
    let ms = s.ms;
    if (s.type === 'team') {
      const [c, g] = makeCanvas(w * dpr(), h * dpr());
      drawTeamPhoto(g, c.width, c.height, s.five, s.call);
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.setAttribute('role', 'img');
      sheet.setAttribute('aria-label', `Today's five: ${Object.values(s.five).map((e) => e.callsign).join(', ')}`);
      sheet.appendChild(c);
      el.appendChild(sheet);
      party();
    } else {
      const again = s.released?.callsign === s.entry.callsign; // the same fan beat the own score: nobody is released
      const show = (p: PosterData) => {
        el.replaceChildren(posterElement(w, h, p, true));
        this.after(calm ? 0 : STAMP_AT_MS, () => {
          onStamp?.(p.stamp!);
          if (p.stamp === 'SIGNED') party();
        });
      };
      const sign = () => show(posterOf(s.entry, 'SIGNED', again ? undefined : s.released?.callsign));
      if (s.released && !again) {
        ms += RELEASED_MS;
        show(posterOf(s.released, 'RELEASED'));
        this.after(RELEASED_MS - 500, () => el.firstElementChild?.classList.add('leaving'));
        this.after(RELEASED_MS, sign);
      } else sign();
    }
    this.after(ms, () => {
      this.queue.shift();
      if (this.queue.length) this.next();
      else {
        this.clear();
        this.hooks().onEnd();
      }
    });
  }
}
