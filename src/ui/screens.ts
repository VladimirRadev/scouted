import { ARCHETYPES, ATTR_LABELS, tierFor, type ArchetypeId, type Attributes } from '../core/report';
import { ROLE_DRILL, type DraftStatus } from '../core/roster';
import type { Strokes } from '../core/signature';
import { DRILL_ORDER, type DrillKind } from '../core/types';
import { posterElement } from './announce';
import { SignaturePad } from './pad';
import { dayText, type PosterData } from './poster';
import { radarSvg } from './radar';
import { DRILL_INFO } from './text';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export interface CardData {
  callsign: string;
  overall: number;
  attrs: Attributes;
  archetype: ArchetypeId;
  notes?: string[];
  rank?: number;
  plays?: number;
  newBest?: boolean;
  draft?: DraftStatus | null;
  qrSvg?: string;
  day?: string;
}

/** Signed, or what is still missing for the place. */
export function draftLine(d: DraftStatus): string {
  const role = ARCHETYPES[d.role].title;
  if (d.drafted) return `SIGNED AS TODAY'S ${role}`;
  const attr = ATTR_LABELS[ROLE_DRILL[d.role]];
  const best = d.holder.attrs[ROLE_DRILL[d.role]];
  if (best >= 100) return `${esc(d.holder.callsign)} holds the ${role} place with a perfect ${attr} score. Only another 100 with a better total beats it.`;
  return `${d.gap} more ${attr} ${d.gap === 1 ? 'point' : 'points'} and ${esc(d.holder.callsign)} is released. Then the ${role} place is yours.`;
}

/** The report next to the poster, shared by the results screen and the take-home link page. */
export function cardHtml(c: CardData, opts: { actions?: boolean; countdown?: boolean; radar?: boolean } = {}): string {
  const arch = ARCHETYPES[c.archetype];
  const bars = DRILL_ORDER.map(
    (k: DrillKind) =>
      `<div class="bar-row"><span>${ATTR_LABELS[k]}</span><div class="track"><div class="fill" style="width:${c.attrs[k]}%"></div></div><span class="val">${c.attrs[k]}</span></div>`,
  ).join('');
  const notes = (c.notes ?? []).map((n) => `<li>${esc(n)}</li>`).join('');
  const rank =
    c.rank !== undefined
      ? `<div class="rank-line">Number <b>${c.rank}</b>${c.plays ? ` of ${c.plays}` : ''} today${c.newBest ? '<span class="new-best">BEST SO FAR</span>' : ''}</div>`
      : '';
  return `
  <article class="paper card" aria-label="Report for ${esc(c.callsign)}">
    <div class="paper-head"><span>REPORT</span><span>${c.day ? dayText(c.day) : tierFor(c.overall).label}</span></div>
    ${c.draft ? `<p class="draft-line${c.draft.drafted ? ' in' : ''}">${draftLine(c.draft)}</p>` : `<p class="draft-line">${esc(arch.title)}: ${esc(arch.tagline)}</p>`}
    ${rank}
    ${opts.radar ? `<div class="radar">${radarSvg(c.attrs, { size: 300 })}</div>` : ''}
    <div class="bars">${bars}</div>
    ${notes ? `<ul class="notes">${notes}</ul>` : ''}
    ${c.qrSvg ? `<div class="qr"><div class="code">${c.qrSvg}</div><div><b>TAKE YOUR POSTER HOME</b>Scan it with your phone.</div></div>` : ''}
    ${opts.actions ? `<div class="actions"><button class="btn primary" data-act="next">Next player</button><button class="btn" data-act="again">Play again</button></div>` : ''}
    ${opts.countdown ? `<div class="hint" data-countdown></div>` : ''}
  </article>`;
}

/** On-screen keypad rows (10 columns); '' leaves a gap, DEL is the backspace key. */
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

const NOT_REAL = 'This is a booth game, not a real player contract.';

/** The invisible staff button: the top-left corner of the screen. */
const inCorner = (e: MouseEvent) => e.clientX <= 72 && e.clientY <= 72;

export interface UiHandlers {
  start(): void;
  watch(): void;
  /** false: the name is not allowed on the big screen */
  submit(name: string): boolean;
  signed(strokes: Strokes): void;
  scratch(): void;
  playAgain(): void;
  nextPlayer(): void;
  openStaff(): void;
  key(): void;
}

/** DOM overlays for every non-gameplay screen. Rebuilt per phase, so nothing lingers between players. */
export class Ui {
  private name = '';
  private cornerTaps: number[] = [];
  private pad: SignaturePad | null = null;
  private poster: { data: PosterData; falls: boolean } | null = null;
  private mode: 'attract' | 'callsign' | 'intro' | 'none' | 'offer' | 'results' | 'staff' = 'none';

  constructor(
    private readonly root: HTMLElement,
    private readonly h: UiHandlers,
  ) {
    document.addEventListener('keydown', (e) => this.onKey(e));
    // Staff: three quick taps in the top-left corner, also over a full-screen poster.
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!inCorner(e)) return;
        const now = performance.now();
        this.cornerTaps = this.cornerTaps.filter((x) => now - x < 1500).concat(now);
        if (this.cornerTaps.length < 3) return;
        this.cornerTaps = [];
        this.h.openStaff();
      },
      true,
    );
  }

  private set(html: string, mode: Ui['mode']): HTMLElement {
    this.pad?.destroy();
    this.pad = null;
    this.poster = null;
    this.mode = mode;
    this.root.innerHTML = html;
    return this.root.firstElementChild as HTMLElement;
  }

  clear(): void {
    this.set('', 'none');
  }

  /** Draws the poster at the size its place has on this screen. */
  private hang(data: PosterData, falls: boolean): void {
    this.poster = { data, falls };
    const slot = this.root.querySelector<HTMLElement>('.poster-slot');
    slot?.replaceChildren(); // the old poster would hold the place open while it is measured
    if (slot) slot.replaceChildren(posterElement(slot.clientWidth, slot.clientHeight, data, falls));
  }

  /** After a rotation or a resize. */
  refit(): void {
    if (this.poster) this.hang(this.poster.data, false);
  }

  showAttract(a: { poster: PosterData; open: number; plays: number; eventName: string }): void {
    const el = this.set(
      `<section class="screen attract">
        <div class="poster-slot"></div>
        <div class="pitch">
          <button class="btn primary cta" data-act="start">GET SIGNED</button>
          <div class="promise"><h1>IN SIXTY SECONDS</h1>
          <p>Five short drills. Be the best of the day in your role and you take one of five places. <b>${a.open ? `${a.open} of 5 ${a.open === 1 ? 'is' : 'are'} open.` : 'All five are taken: beat one.'}</b></p></div>
          <button class="btn watch" data-act="watch">Watch one signing<small>recorded, 15 seconds</small></button>
        </div>
        <div class="event-tag">SIGNED · ${esc(a.eventName)}${a.plays ? ` · ${a.plays} tried out today` : ''}</div>
      </section>`,
      'attract',
    );
    this.hang(a.poster, true);
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const act = t.closest('button')?.getAttribute('data-act');
      if (act === 'watch') this.h.watch();
      // On a booth touch screen a tap on the poster means the same as the button.
      else if (act === 'start' || (t.closest('.poster-slot') && !inCorner(e))) this.h.start();
    });
  }

  showCallsign(number: number): void {
    this.name = '';
    const keys = KEY_ROWS.map((row, r) => {
      const btns = row.split('').map((k) => `<button class="key" data-k="${k}">${k}</button>`);
      if (r === 2) btns.push('<button class="key" data-k="DEL" aria-label="Delete">⌫</button>');
      if (r === 3) btns.unshift('<span></span>');
      return btns.join('');
    }).join('');
    const el = this.set(
      `<section class="screen callsign"><div class="paper contract">
        <div class="paper-head"><span>TRIAL CONTRACT</span><span>NO. ${number}</span></div>
        <div class="clause">I, <span class="slots" aria-live="polite" aria-label="Your call sign"></span> want one of today's five places. I have sixty seconds to earn it.</div>
        <div class="keys">${keys}</div>
        <div class="actions">
          <button class="btn primary" data-act="go">Start the clock</button>
          <button class="btn" data-act="skip">Play as guest</button>
        </div>
        <div class="hint" role="status">If you make it, this name goes on the big screen. Letters and numbers, up to 8. ${NOT_REAL}</div>
      </div></section>`,
      'callsign',
    );
    this.renderSlots();
    const shownAt = performance.now();
    el.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      // The second tap of a double tap on GET SIGNED would land on "Start the clock".
      if (!b || performance.now() - shownAt < 400) return;
      e.preventDefault();
      const k = b.getAttribute('data-k');
      const act = b.getAttribute('data-act');
      if (k) this.typeKey(k);
      else if (act) this.submit(act === 'go' ? this.name : '');
    });
  }

  private submit(name: string): void {
    if (this.h.submit(name)) return;
    this.name = '';
    this.renderSlots();
    const hint = this.root.querySelector('.hint');
    if (hint) {
      hint.classList.add('refused');
      hint.textContent = 'That name cannot go on the big screen. Please pick another one.';
    }
  }

  private typeKey(k: string): void {
    this.h.key();
    if (k === 'DEL') this.name = this.name.slice(0, -1);
    else if (this.name.length < 8) this.name += k;
    this.renderSlots();
  }

  private renderSlots(): void {
    const slots = this.root.querySelector('.slots');
    if (!slots) return;
    slots.innerHTML = Array.from({ length: 8 }, (_, i) => {
      const ch = this.name[i];
      return `<span class="${ch ? 'slot filled' : i === this.name.length ? 'slot cursor' : 'slot'}">${ch ? esc(ch) : ''}</span>`;
    }).join('');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      this.h.openStaff();
      return;
    }
    const onButton = (e.target as HTMLElement | null)?.closest?.('button'); // Enter on a focused button is its click
    if (this.mode === 'callsign') {
      if (/^[a-zA-Z0-9]$/.test(e.key)) this.typeKey(e.key.toUpperCase());
      else if (e.key === 'Backspace') this.typeKey('DEL');
      else if (e.key === 'Enter') this.submit(this.name);
      else return;
      e.preventDefault();
    } else if (onButton) {
      return;
    } else if (this.mode === 'attract' && (e.key === 'Enter' || e.key === ' ')) {
      this.h.start();
    } else if (this.mode === 'offer' && e.key === 'Enter') {
      this.h.signed([]);
    } else if (this.mode === 'results' && e.key === 'Enter') {
      this.h.nextPlayer();
    }
  }

  showIntro(kind: DrillKind, index: number): void {
    const info = DRILL_INFO[kind];
    const legend =
      kind === 'decision' ? `<div class="legend"><span>${hostileIcon()} SHOOT</span><span>${allyIcon()} HOLD</span></div>` : '';
    this.set(
      `<section class="screen intro passthrough"><div class="paper">
        <div class="paper-head"><span>DRILL ${index + 1} OF 5</span></div>
        <h2>${info.title}</h2>
        <div class="how">${info.how}</div>
        ${legend}
        <div class="bar"><i></i></div>
      </div></section>`,
      'intro',
    );
  }

  updateIntro(left: number, total: number): void {
    const bar = this.root.querySelector<HTMLElement>('.intro .bar i');
    if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - left / total)})`;
  }

  /** The fan won a place: the contract waits for a signature. */
  showOffer(callsign: string, d: DraftStatus, released: string | null, day: string): void {
    const drill = ROLE_DRILL[d.role];
    const el = this.set(
      `<section class="screen offer"><div class="paper contract">
        <div class="paper-head"><span>CONTRACT</span><span>${dayText(day)}</span></div>
        <h2>${esc(callsign)}, YOU ARE TODAY'S ${ARCHETYPES[d.role].title}.</h2>
        <p class="clause">Best ${ARCHETYPES[d.role].title} of the day: ${d.holder.attrs[drill]} points in ${ATTR_LABELS[drill]}.${released && released !== callsign ? ` <b>${esc(released)} is released.</b>` : ''}</p>
        <div class="pad"><span class="pad-hint">Sign here with the mouse or your finger</span></div>
        <div class="actions"><button class="btn" data-act="auto">Sign it for me</button></div>
        <div class="hint">${NOT_REAL}</div>
      </div></section>`,
      'offer',
    );
    this.pad = new SignaturePad(el.querySelector('.pad')!, { signed: (s) => this.h.signed(s), scratch: () => this.h.scratch() });
    el.querySelector('[data-act="auto"]')!.addEventListener('click', () => this.h.signed([]));
  }

  /** Time is up: what is drawn so far is the signature. */
  takePen(): void {
    this.pad?.takePen();
  }

  /** The bot takes the pen (recorded run, video). */
  playSignature(strokes: Strokes, ms: number): void {
    this.pad?.play(strokes, ms);
  }

  showResults(c: CardData, poster: PosterData): void {
    const el = this.set(
      `<section class="screen results"><div class="poster-slot"></div>${cardHtml(c, { actions: true, countdown: true })}</section>`,
      'results',
    );
    this.hang(poster, poster.stamp !== 'SIGNED');
    el.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('button')?.getAttribute('data-act');
      if (act === 'next') this.h.nextPlayer();
      else if (act === 'again') this.h.playAgain();
    });
  }

  updateCountdown(seconds: number): void {
    const el = this.root.querySelector('[data-countdown]');
    if (el) el.textContent = `Next player in ${seconds} s. Tap anywhere to keep reading.`;
  }

  get current(): string {
    return this.mode;
  }

  /** Staff overlay: rendered by main.ts, which owns the leaderboard and settings. */
  showStaff(html: string, bind: (el: HTMLElement) => void): void {
    const el = this.set(`<section class="screen staff">${html}</section>`, 'staff');
    bind(el);
  }
}

function hostileIcon(): string {
  const pts: string[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const r = i % 2 === 0 ? 16 : 9;
    pts.push(`${(17 + Math.cos(a) * r).toFixed(1)},${(17 + Math.sin(a) * r).toFixed(1)}`);
  }
  return `<svg viewBox="0 0 34 34" aria-hidden="true"><polygon points="${pts.join(' ')}" fill="#c4231d"/><circle cx="17" cy="17" r="5" fill="#17161a"/></svg>`;
}

function allyIcon(): string {
  return `<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="#1e3f9e"/><path d="M10 17l5 5 9-10" fill="none" stroke="#f5eddb" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
