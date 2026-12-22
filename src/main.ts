import qrcode from 'qrcode-generator';
import { Bot } from './core/bot';
import { dayKeyOf, Leaderboard, type Entry } from './core/leaderboard';
import type { Report } from './core/report';
import { mulberry32 } from './core/rng';
import { draftStatus, staffList } from './core/roster';
import { BoothSession, makeDrill, SESSION_DEFAULTS, type SessionEvent } from './core/session';
import { decodeCard, shareUrl } from './core/share';
import { DRILL_ORDER, type Arena, type Drill, type FeedbackEvent, type Vec } from './core/types';
import { Sfx } from './ui/audio';
import { Renderer } from './ui/render';
import { cardHtml, esc, Ui } from './ui/screens';
import { loadSettings, publicBaseUrl, safeStorage, saveSettings } from './ui/settings';
import './ui/style.css';

const params = new URLSearchParams(location.search);
const stage = document.getElementById('stage') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

// ---------- take-home card page: index.html#card=... ----------
const cardCode = location.hash.startsWith('#card=') ? location.hash.slice(6) : null;
if (cardCode !== null) {
  renderSharePage(cardCode);
} else {
  boot();
}

function renderSharePage(code: string): void {
  document.body.classList.add('share-page');
  stage.remove();
  const card = decodeCard(code);
  uiRoot.style.position = 'static';
  uiRoot.innerHTML = card
    ? `<section class="screen">${cardHtml({ ...card, day: card.day })}<div class="share-foot">Rank #${card.rank} on ${esc(card.day)} · SCOUTED, the 60-second esports combine</div></section>`
    : `<section class="screen"><div class="panel">This card link is broken. Play again at the booth!</div></section>`;
}

function boot(): void {
  const settings = loadSettings();
  const soakRuns = Number(params.get('soak') ?? 0);
  const autoplay = params.has('autoplay') ? Number(params.get('autoplay')) || 0.8 : null;
  const storage = safeStorage();
  const board = new Leaderboard(storage, soakRuns ? { key: 'scouted.soak.v1' } : {});
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('scouted') : null;
  const session = new BoothSession();
  const renderer = new Renderer(stage);
  const sfx = new Sfx();
  sfx.enabled = settings.sound && !soakRuns;

  let arena: Arena = pickArena();
  let pointer: Vec | null = null;
  let pointerIsMouse = true;

  // Virtual clock: real time normally; the soak test runs many 1/60 s steps per animation frame.
  let virtualNow = performance.now();
  const now = () => (soakRuns ? virtualNow : performance.now());

  const ui = new Ui(uiRoot, {
    start: () => {
      sfx.unlock();
      if (params.has('kiosk') && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
      handle(session.begin(now()));
    },
    submit: (name) => {
      sfx.unlock();
      arena = pickArena();
      renderer.setArena(arena);
      handle(session.submitCallsign(name, now(), newSeed(), arena));
    },
    playAgain: () => {
      arena = pickArena();
      renderer.setArena(arena);
      handle(session.playAgain(now(), newSeed(), arena));
    },
    nextPlayer: () => handle(session.nextPlayer(now())),
    openStaff: () => {
      // Never interrupt a fan mid-run.
      if (session.phase === 'attract' || session.phase === 'results' || ui.current === 'staff') openStaff();
    },
    key: () => sfx.key(),
  });

  // ---------- attract-screen demo: a bot plays the drills behind the title ----------
  let demo: { drill: Drill; bot: Bot; i: number } | null = null;
  function demoStep(t: number): void {
    if (!demo || demo.drill.done()) {
      // Skip the text-heavy reaction drill behind the title; cycle the four visual drills.
      const i = demo ? (demo.i % (DRILL_ORDER.length - 1)) + 1 : 1;
      const seed = newSeed();
      const drill = makeDrill(DRILL_ORDER[i]!, mulberry32(seed), arena);
      drill.start(t);
      demo = { drill, bot: new Bot(mulberry32(seed + 1), 0.85), i };
      renderer.clearEffects();
    }
    demo.drill.update(t);
    for (const a of demo.bot.step(demo.drill, t)) {
      if (a.type === 'move') demo.drill.pointerMove(a.p, t);
      else demo.drill.pointerDown(a.p, t);
    }
    effects(demo.drill.drainEvents(), t, true);
  }

  // ---------- autoplay (video capture) and soak (booth endurance test) ----------
  const auto = autoplay !== null || soakRuns > 0 ? createAutoPilot() : null;

  function createAutoPilot() {
    let bot: Bot | null = null;
    let typed = '';
    let nextAt = 0;
    const callsign = (params.get('name') ?? 'NOVA').toUpperCase().slice(0, 8);
    let runs = 0;
    return {
      get runs() {
        return runs;
      },
      step(t: number) {
        switch (session.phase) {
          case 'attract':
            if (nextAt === 0 && !soakRuns) nextAt = t + Number(params.get('wait') ?? 900);
            if (t >= nextAt) {
              nextAt = t + (soakRuns ? 50 : 900);
              ui.clear();
              handle(session.begin(t));
              typed = '';
            }
            break;
          case 'callsign':
            if (t >= nextAt) {
              if (typed.length < callsign.length) {
                typed += callsign[typed.length];
                document.dispatchEvent(new KeyboardEvent('keydown', { key: typed.at(-1)! }));
                nextAt = t + (soakRuns ? 10 : 180);
              } else {
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
                bot = new Bot(mulberry32(newSeed()), soakRuns ? Math.random() : autoplay!);
                nextAt = t + 400;
              }
            }
            break;
          case 'intro':
            break;
          case 'drill': {
            const d = session.activeDrill();
            if (d && bot) {
              for (const a of bot.step(d, t)) {
                if (a.type === 'move') session.pointerMove(a.p, t);
                else session.pointerDown(a.p, t);
              }
              pointer = { ...bot.cursor };
            }
            break;
          }
          case 'results':
            // Count each finished run once; the last one stays on its report screen.
            if (soakRuns && t >= nextAt && runs < soakRuns) {
              runs++;
              soakSample();
              if (runs < soakRuns) handle(session.nextPlayer(t));
              nextAt = t + 30;
            }
            break;
        }
      },
      onResults(t: number) {
        nextAt = t + (soakRuns ? 200 : 1e12);
      },
    };
  }

  // Soak metrics: heap after each run, and the real cost of each rendered frame.
  const soak = {
    runs: 0,
    heapMB: [] as number[],
    frameMs: [] as number[],
    errors: 0,
    done: false,
    startedAt: performance.now(),
  };
  (window as unknown as { __soak: typeof soak }).__soak = soak;
  window.addEventListener('error', () => soak.errors++);
  let soakEl: HTMLElement | null = null;
  if (soakRuns) {
    soakEl = document.createElement('div');
    soakEl.className = 'soak';
    document.body.appendChild(soakEl);
  }
  function soakSample(): void {
    soak.runs = auto!.runs;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    if (mem) soak.heapMB.push(Math.round((mem.usedJSHeapSize / 1048576) * 10) / 10);
    if (soak.runs >= soakRuns) soak.done = true;
  }

  // ---------- session events ----------
  function handle(events: SessionEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'phase') {
        document.body.classList.toggle('in-drill', ev.phase === 'drill');
        // Exposed for tests and the video recorder (markers per drill).
        document.body.dataset.phase = ev.phase;
        document.body.dataset.drill = String(session.drillIndex);
        if (ev.phase === 'attract') {
          demo = null;
          renderer.clearEffects();
          showAttract();
        } else if (ev.phase === 'callsign') {
          ui.showCallsign();
        } else if (ev.phase === 'intro') {
          renderer.clearEffects();
          ui.showIntro(session.currentKind()!, session.drillIndex);
        } else if (ev.phase === 'drill') {
          ui.clear();
        }
      } else if (ev.type === 'drillEnd') {
        sfx.drillDone();
      } else if (ev.type === 'finished') {
        finish(ev.report);
      }
    }
  }

  function showAttract(): void {
    const day = dayKeyOf(new Date());
    ui.showAttract(board.today(day, 5), board.stats(day).plays, settings.eventName);
  }

  function finish(report: Report): void {
    const t = now();
    const day = dayKeyOf(new Date());
    const before = board.today(day, 1)[0];
    const entry: Entry = {
      id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      callsign: report.callsign,
      overall: report.overall,
      attrs: report.attributes,
      archetype: report.archetype.id,
      at: Date.now(),
      day,
    };
    const { rankToday } = board.add(entry);
    channel?.postMessage({ type: 'entry', id: entry.id });
    const newBest = rankToday === 1 && (!before || report.overall > before.overall);
    const url = shareUrl(publicBaseUrl(), {
      callsign: report.callsign,
      overall: report.overall,
      attrs: report.attributes,
      archetype: report.archetype.id,
      day,
      rank: rankToday,
    });
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    ui.showResults({
      callsign: report.callsign,
      overall: report.overall,
      attrs: report.attributes,
      archetype: report.archetype.id,
      notes: report.notes,
      rank: rankToday,
      plays: board.stats(day).plays,
      newBest,
      draft: draftStatus(board.today(day), entry),
      qrSvg: qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }),
    });
    sfx.fanfare();
    if (report.overall >= 75 || newBest) {
      for (let i = 0; i < 6; i++)
        renderer.burst({ x: Math.random() * arena.w, y: Math.random() * arena.h * 0.6 }, i % 2 ? '#fbbf24' : '#7dd3fc', 26, 1.4);
    }
    auto?.onResults(t);
  }

  // ---------- feedback: sound and particles from drill events ----------
  function effects(events: FeedbackEvent[], t: number, quiet = false): void {
    for (const e of events) {
      const p = e.x !== undefined && e.y !== undefined ? { x: e.x, y: e.y } : null;
      switch (e.type) {
        case 'go':
          if (!quiet) sfx.go();
          break;
        case 'hit':
          if (p) renderer.burst(p, '#7dd3fc', 16);
          if (p && e.value !== undefined) renderer.float(p, `${e.value} ms`, '#e0f2fe', t);
          if (!quiet) sfx.hit();
          break;
        case 'miss':
          if (p) renderer.burst(p, '#64748b', 5, 0.4);
          if (!quiet) sfx.miss();
          break;
        case 'early':
          if (!quiet) {
            sfx.early();
            renderer.shake(t);
          }
          break;
        case 'friendly':
          if (p) {
            renderer.burst(p, '#22d3ee', 22);
            renderer.float(p, 'FRIENDLY FIRE', '#ff5a4e', t);
          }
          if (!quiet) {
            sfx.friendly();
            renderer.flash('#ff2d2d', t, 260);
            renderer.shake(t, 240);
          }
          break;
        case 'expire':
          if (p) renderer.float(p, 'MISSED', '#fb923c', t);
          break;
        case 'hold':
          if (p) renderer.float(p, 'GOOD HOLD', '#4ade80', t);
          break;
        case 'spawn':
          if (!quiet && session.currentKind() === 'awareness') sfx.spawn();
          break;
        case 'place':
          if (!quiet) sfx.place();
          break;
        case 'reveal':
          if (!quiet) sfx.drillDone();
          break;
        case 'timeout':
          break;
      }
    }
  }

  // ---------- input ----------
  const toArena = (e: PointerEvent) => renderer.toArena(e.clientX, e.clientY);
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sfx.unlock();
    pointerIsMouse = e.pointerType !== 'touch';
    const p = toArena(e);
    pointer = p;
    session.pointerDown(p, now());
  });
  stage.addEventListener('pointermove', (e) => {
    pointerIsMouse = e.pointerType !== 'touch';
    const p = toArena(e);
    pointer = p;
    session.pointerMove(p, now());
  });
  uiRoot.addEventListener('pointerdown', () => session.touch(now()));
  document.addEventListener('keydown', () => session.touch(now()));
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', () => renderer.resize());
  document.addEventListener('visibilitychange', () => {
    // A hidden tab freezes animation frames; when it comes back the idle timers decide what happens.
    if (!document.hidden) renderer.resize();
  });

  // Leaderboard changes from the staff panel in another tab.
  channel?.addEventListener('message', (m) => {
    if ((m.data as { type?: string })?.type === 'cleared') {
      board.reload();
      if (session.phase === 'attract') showAttract();
    }
  });

  // ---------- staff panel ----------
  // Closes itself after 30 s without input, so a panel left open never blocks the next fan.
  let staffTouched = 0;
  const STAFF_IDLE_MS = 30_000;
  uiRoot.addEventListener('pointerdown', () => (staffTouched = now()));
  document.addEventListener('keydown', () => (staffTouched = now()));
  function openStaff(): void {
    staffTouched = now();
    const day = dayKeyOf(new Date());
    const list = staffList(board.today(day), 30)
      .map(
        ({ entry: e, rank }) =>
          `<div class="entry"><span>${rank}</span><span>${esc(e.callsign)}</span><b>${e.overall}</b><button class="x" data-rm="${esc(e.id)}">REMOVE</button></div>`,
      )
      .join('');
    const st = board.stats(day);
    ui.showStaff(
      `<div class="panel">
        <h3>STAFF PANEL</h3>
        <label>EVENT NAME (shown on the attract screen)<input type="text" data-ev value="${esc(settings.eventName)}" maxlength="40"/></label>
        <div class="grid">
          <button class="btn" data-act="sound">SOUND: ${settings.sound ? 'ON' : 'OFF'}</button>
          <button class="btn" data-act="board">OPEN LEADERBOARD MONITOR</button>
          <button class="btn" data-act="full">FULLSCREEN</button>
          <button class="btn" data-act="csv">EXPORT CSV</button>
          <button class="btn" data-act="clear">CLEAR TODAY</button>
          <button class="btn primary" data-act="close">CLOSE</button>
        </div>
        <div class="meta">Today: ${st.plays} plays · best ${st.best} · average ${st.average}. Data stays on this device (localStorage), no network needed.</div>
        <h3>TODAY'S BOARD (remove anything inappropriate)</h3>
        ${list || '<div class="meta">No entries yet.</div>'}
      </div>`,
      (el) => {
        el.addEventListener('click', (e) => {
          const b = (e.target as HTMLElement).closest('button');
          if (!b) return;
          const rm = b.getAttribute('data-rm');
          const act = b.getAttribute('data-act');
          staffTouched = now();
          if (rm) {
            if (!confirm('Remove this entry from the leaderboard?')) return;
            board.remove(rm);
            channel?.postMessage({ type: 'entry', id: rm });
            openStaff();
          } else if (act === 'sound') {
            settings.sound = !settings.sound;
            sfx.enabled = settings.sound;
            saveSettings(settings);
            openStaff();
          } else if (act === 'board') {
            window.open('./board.html', 'scouted-board', 'popup,width=1280,height=720');
          } else if (act === 'full') {
            void document.documentElement.requestFullscreen?.().catch(() => {});
          } else if (act === 'csv') {
            const blob = new Blob([board.exportCsv()], { type: 'text/csv' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `scouted-${day}.csv`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          } else if (act === 'clear') {
            if (confirm(`Clear today's leaderboard (${st.plays} plays)? Export CSV first if you need it.`)) {
              board.clearDay(day);
              channel?.postMessage({ type: 'cleared' });
              openStaff();
            }
          } else if (act === 'close') {
            handle(session.nextPlayer(now()));
          }
        });
        el.querySelector<HTMLInputElement>('[data-ev]')?.addEventListener('change', (e) => {
          settings.eventName = (e.target as HTMLInputElement).value.trim().slice(0, 40) || 'LIVE EVENT';
          saveSettings(settings);
        });
      },
    );
  }

  // ---------- main loop ----------
  let lastCountdown = -1;
  // The loop must survive any exception: schedule first, and on an error reset to a clean attract screen.
  let loopErrors = 0;
  function frame(): void {
    if (!(soakRuns && soak.done)) requestAnimationFrame(frame);
    try {
      step();
    } catch (err) {
      loopErrors++;
      soak.errors++;
      console.error('frame error', err);
      try {
        handle(session.nextPlayer(now()));
      } catch {
        /* keep the loop alive */
      }
    }
  }
  (window as unknown as { __loopErrors: () => number }).__loopErrors = () => loopErrors;

  function step(): void {
    const steps = soakRuns ? 24 : 1;
    const t0 = performance.now();
    for (let i = 0; i < steps; i++) {
      if (soakRuns) virtualNow += 1000 / 60;
      const t = now();
      const active = session.activeDrill();
      auto?.step(t);
      handle(session.tick(t));
      if (active) effects(active.drainEvents(), t);
      if (session.phase === 'attract' && ui.current === 'attract') demoStep(t);
    }
    const t = now();
    if (ui.current === 'staff' && t - staffTouched > STAFF_IDLE_MS) handle(session.nextPlayer(t));
    if (session.phase === 'intro') ui.updateIntro(session.introLeftMs(t), SESSION_DEFAULTS.introMs);
    if (session.phase === 'results') {
      const left = Math.ceil(session.resultsLeftMs(t) / 1000);
      if (left !== lastCountdown) {
        ui.updateCountdown(left);
        lastCountdown = left;
      }
    }
    const view = session.activeDrill()?.view(t) ?? (session.phase === 'attract' && demo ? demo.drill.view(t) : null);
    const inDemo = session.phase === 'attract';
    renderer.draw({
      now: t,
      view,
      kind: session.currentKind(),
      drillIndex: session.drillIndex,
      progress: session.activeDrill()?.progress(t) ?? 0,
      demo: inDemo,
      cursor: inDemo ? (demo?.bot.cursor ?? null) : session.phase === 'drill' && pointerIsMouse ? pointer : null,
      hud: session.phase === 'drill' || session.phase === 'intro',
    });
    if (soakRuns) {
      soak.frameMs.push(performance.now() - t0);
      if (soak.frameMs.length > 20000) soak.frameMs.splice(0, 10000);
      if (soakEl) {
        const heap = soak.heapMB;
        soakEl.textContent = `SOAK ${soak.runs}/${soakRuns} runs\nheap ${heap[0] ?? '-'} MB -> ${heap.at(-1) ?? '-'} MB\nerrors ${soak.errors}${soak.done ? '\nDONE' : ''}`;
      }
    }
  }

  // ?debug: read-only hooks for the end-to-end input test (tools/input-check.mjs).
  if (params.has('debug')) {
    (window as unknown as { __scouted: unknown }).__scouted = {
      phase: () => session.phase,
      view: () => session.activeDrill()?.view(now()) ?? null,
      toClient: (p: Vec) => renderer.toClient(p),
    };
  }

  showAttract();
  requestAnimationFrame(frame);

  if (import.meta.env.PROD && 'serviceWorker' in navigator && !soakRuns) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function pickArena(): Arena {
  return window.innerHeight > window.innerWidth * 1.1 ? { w: 900, h: 1600 } : { w: 1600, h: 900 };
}

function newSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}
