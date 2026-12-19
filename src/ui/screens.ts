import type { Entry } from '../core/leaderboard';
import { ARCHETYPES, ATTR_LABELS, tierFor, type ArchetypeId, type Attributes } from '../core/report';
import { ROLE_DRILL, type DraftStatus } from '../core/roster';
import { DRILL_ORDER, type DrillKind } from '../core/types';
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

/** The scouting report card, shared by the results screen and the take-home link page. */
export function cardHtml(c: CardData, opts: { actions?: boolean; countdown?: boolean } = {}): string {
  const arch = ARCHETYPES[c.archetype];
  const tier = tierFor(c.overall);
  const bars = DRILL_ORDER.map(
    (k: DrillKind) =>
      `<div class="bar-row"><span>${ATTR_LABELS[k]}</span><div class="track"><div class="fill" style="width:${c.attrs[k]}%"></div></div><span class="val">${c.attrs[k]}</span></div>`,
  ).join('');
  const notes = (c.notes ?? [])
    .map((n, i) => `<li class="${i === 1 ? 'weak' : ''}">${esc(n)}</li>`)
    .join('');
  const rank =
    c.rank !== undefined
      ? `<div class="rank-line">#<b>${c.rank}</b> TODAY${c.plays ? ` OF ${c.plays} SCOUTED` : ''}${c.newBest ? '<span class="new-best">NEW #1</span>' : ''}</div>`
      : '';
  const draft = c.draft
    ? c.draft.drafted
      ? `<div class="rank-line"><span class="new-best">DRAFTED · TODAY'S STARTING ${ARCHETYPES[c.draft.role].title}</span></div>`
      : `<div class="rank-line">${ARCHETYPES[c.draft.role].title} SLOT: ${esc(c.draft.holder.callsign)} · ${ATTR_LABELS[ROLE_DRILL[c.draft.role]]} ${c.draft.holder.attrs[ROLE_DRILL[c.draft.role]]} · ${c.draft.holder.attrs[ROLE_DRILL[c.draft.role]] >= 100 ? 'SLOT MAXED OUT' : `+${c.draft.gap} TO TAKE IT`}</div>`
    : '';
  const qr = c.qrSvg
    ? `<div class="qr"><div class="code">${c.qrSvg}</div><div>SCAN TO TAKE<br/>YOUR CARD HOME</div></div>`
    : '';
  return `
  <article class="card" aria-label="Scouting report for ${esc(c.callsign)}">
    <div class="head">
      <div>
        <div class="label">SCOUTING REPORT${c.day ? ` · ${esc(c.day)}` : ''}</div>
        <div class="who">${esc(c.callsign)}</div>
      </div>
      <div class="ovr"><div class="num">${c.overall}</div><div><div class="label">OVERALL</div><div class="tier">${tier.label}</div></div></div>
    </div>
    <div class="left">
      <div class="arch"><div class="label">PLAYER TYPE</div><div class="title">${arch.title}</div><div class="tag">${esc(arch.tagline)}</div></div>
      <div class="bars">${bars}</div>
      ${notes ? `<ul class="notes">${notes}</ul>` : ''}
    </div>
    <div class="right">
      <div class="radar">${radarSvg(c.attrs, { size: 300 })}</div>
      ${rank}
      ${draft}
      ${qr}
    </div>
    ${
      opts.actions
        ? `<div class="actions"><button class="btn primary" data-act="next">NEXT PLAYER</button><button class="btn ghost" data-act="again">PLAY AGAIN</button></div>`
        : ''
    }
    ${opts.countdown ? `<div class="auto-reset" data-countdown></div>` : ''}
  </article>`;
}

/** On-screen keypad rows (10 columns); '' leaves a gap, DEL is the backspace key. */
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export interface UiHandlers {
  start(): void;
  submit(name: string): void;
  playAgain(): void;
  nextPlayer(): void;
  openStaff(): void;
  key(): void;
}

/** DOM overlays for every non-gameplay screen. Rebuilt per phase, so nothing lingers between players. */
export class Ui {
  private name = '';
  private hotspotTaps: number[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly h: UiHandlers,
  ) {
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  private mode: 'attract' | 'callsign' | 'intro' | 'none' | 'results' | 'staff' = 'none';

  private set(html: string, mode: Ui['mode']): HTMLElement {
    this.mode = mode;
    this.root.innerHTML = html;
    return this.root.firstElementChild as HTMLElement;
  }

  clear(): void {
    this.set('', 'none');
  }

  showAttract(top: Entry[], plays: number, eventName: string): void {
    const rows = top
      .map(
        (e, i) =>
          `<div class="row"><span class="rk">${i + 1}</span><span class="cs">${esc(e.callsign)}</span><span class="ov">${e.overall}</span></div>`,
      )
      .join('');
    const el = this.set(
      `<section class="screen attract" role="button" aria-label="Start">
        <div class="eyebrow">THE 60-SECOND ESPORTS COMBINE</div>
        <h1 class="logo">SCOUTED</h1>
        <div class="tagline">5 DRILLS · 1 MINUTE · YOUR PRO SCOUTING REPORT</div>
        <div class="drill-strip">${DRILL_ORDER.map((k) => `<span class="chip">${DRILL_INFO[k].title}</span>`).join('')}</div>
        <div class="cta">TAP TO GET SCOUTED</div>
        <div class="event-tag">${esc(eventName)}${plays ? ` · ${plays} SCOUTED TODAY` : ''}</div>
        ${rows ? `<div class="mini-board panel"><h3>TODAY'S TOP SCOUTS</h3>${rows}</div>` : ''}
        <div class="staff-hotspot" data-staff></div>
      </section>`,
      'attract',
    );
    el.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-staff]')) {
        const now = performance.now();
        this.hotspotTaps = this.hotspotTaps.filter((x) => now - x < 1500).concat(now);
        if (this.hotspotTaps.length >= 3) {
          this.hotspotTaps = [];
          this.h.openStaff();
        }
        return;
      }
      this.h.start();
    });
  }

  showCallsign(): void {
    this.name = '';
    const keys = KEY_ROWS.map((row, r) => {
      const btns = row.split('').map((k) => `<button class="key" data-k="${k}">${k}</button>`);
      if (r === 2) btns.push('<button class="key" data-k="DEL" aria-label="Delete">⌫</button>');
      if (r === 3) btns.unshift('<span></span>');
      return btns.join('');
    }).join('');
    const el = this.set(
      `<section class="screen callsign">
        <h2>YOUR CALLSIGN</h2>
        <div class="slots" aria-live="polite"></div>
        <div class="keys">${keys}</div>
        <div class="actions">
          <button class="btn primary" data-act="go">START COMBINE</button>
          <button class="btn ghost" data-act="skip">PLAY AS GUEST</button>
        </div>
        <div class="hint">Shown on the public leaderboard. Letters and numbers, up to 8.</div>
      </section>`,
      'callsign',
    );
    this.renderSlots();
    el.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      e.preventDefault();
      const k = b.getAttribute('data-k');
      const act = b.getAttribute('data-act');
      if (k) this.typeKey(k);
      else if (act === 'go') this.h.submit(this.name);
      else if (act === 'skip') this.h.submit('');
    });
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
    let html = '';
    for (let i = 0; i < 8; i++) {
      const ch = this.name[i];
      const cls = ch ? 'slot filled' : i === this.name.length ? 'slot cursor' : 'slot';
      html += `<div class="${cls}">${ch ? esc(ch) : ''}</div>`;
    }
    slots.innerHTML = html;
  }

  private onKey(e: KeyboardEvent): void {
    if (this.mode === 'callsign') {
      if (/^[a-zA-Z0-9]$/.test(e.key)) this.typeKey(e.key.toUpperCase());
      else if (e.key === 'Backspace') this.typeKey('DEL');
      else if (e.key === 'Enter') this.h.submit(this.name);
      else return;
      e.preventDefault();
    } else if (this.mode === 'attract' && (e.key === 'Enter' || e.key === ' ')) {
      this.h.start();
    } else if (this.mode === 'results' && e.key === 'Enter') {
      this.h.nextPlayer();
    }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      this.h.openStaff();
    }
  }

  showIntro(kind: DrillKind, index: number): void {
    const info = DRILL_INFO[kind];
    const legend =
      kind === 'decision'
        ? `<div class="legend"><span>${hostileIcon()} SHOOT</span><span>${allyIcon()} HOLD</span></div>`
        : '';
    this.set(
      `<section class="screen intro passthrough">
        <div class="num">DRILL ${index + 1} / 5</div>
        <h2>${info.title}</h2>
        <div class="how">${info.how}</div>
        ${legend}
        <div class="bar"><i></i></div>
      </section>`,
      'intro',
    );
  }

  updateIntro(left: number, total: number): void {
    const bar = this.root.querySelector<HTMLElement>('.intro .bar i');
    if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - left / total)})`;
  }

  showResults(c: CardData): void {
    const el = this.set(`<section class="screen results">${cardHtml(c, { actions: true, countdown: true })}</section>`, 'results');
    el.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('button')?.getAttribute('data-act');
      if (act === 'next') this.h.nextPlayer();
      else if (act === 'again') this.h.playAgain();
    });
  }

  updateCountdown(seconds: number): void {
    const el = this.root.querySelector('[data-countdown]');
    if (el) el.textContent = `NEXT PLAYER IN ${seconds}s · TAP ANYWHERE TO KEEP READING`;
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
  return `<svg viewBox="0 0 34 34" aria-hidden="true"><polygon points="${pts.join(' ')}" fill="#ff5a4e" stroke="#ffd0cc" stroke-width="1.5"/><circle cx="17" cy="17" r="5" fill="#2a0606"/></svg>`;
}

function allyIcon(): string {
  return `<svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="14" fill="rgba(34,211,238,0.28)" stroke="#22d3ee" stroke-width="2.5"/><path d="M11 17l4 4 8-8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
