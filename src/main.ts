import qrcode from 'qrcode-generator';
import { isBlocked } from './core/blocklist';
import { Bot } from './core/bot';
import { dayKeyOf, Leaderboard, type Entry } from './core/leaderboard';
import type { Report } from './core/report';
import { mulberry32 } from './core/rng';
import { arenaFor, BOT_SIGNATURE, RECORDED, recordedBot, REPLAY_SPEED, REPLAY_STEP_MS } from './core/recorded';
import { draftStatus, roleOf, staffList, startingFive, type DraftStatus, type RoleId } from './core/roster';
import { BoothSession, SESSION_DEFAULTS, type SessionEvent } from './core/session';
import { decodeCard, shareUrl, type Card } from './core/share';
import { encodeSignature, type Strokes } from './core/signature';
import { type Arena, type FeedbackEvent, type Vec } from './core/types';
import { Announcer, posterElement, posterOf } from './ui/announce';
import { Sfx } from './ui/audio';
import { dayText, drawPoster, fontsReady, makeCanvas, PRINT, type PosterData } from './ui/poster';
import { Renderer } from './ui/render';
import { cardHtml, esc, Ui, type CardData } from './ui/screens';
import { loadSettings, publicBaseUrl, reducedMotion, safeStorage, saveSettings } from './ui/settings';
import './ui/style.css';

const params = new URLSearchParams(location.search);
const stage = document.getElementById('stage') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

// ---------- take-home card page: index.html#card=... ----------
const cardCode = location.hash.startsWith('#card=') ? location.hash.slice(6) : null;
void fontsReady.then(() => (cardCode !== null ? renderSharePage(cardCode) : boot()));

function renderSharePage(code: string): void {
  document.body.classList.add('share-page');
  document.body.classList.toggle('calm', reducedMotion(loadSettings()));
  stage.remove();
  const card = decodeCard(code);
  uiRoot.style.position = 'static';
  if (!card) {
    uiRoot.innerHTML = `<section class="screen"><div class="paper">This card link is broken. Play again at the booth!</div></section>`;
    return;
  }
  const poster = posterOfCard(card);
  const today = card.day === dayKeyOf(new Date());
  uiRoot.innerHTML = `<section class="screen">
    <div class="poster-slot"></div>
    <div class="actions"><button class="btn primary" data-act="share">Share</button><button class="btn" data-act="save">Save picture</button></div>
    <h1>${card.signed ? (today ? "YOU ARE IN TODAY'S FIVE" : `SIGNED ON ${dayText(card.day)}`) : 'YOU TRIED OUT'}</h1>
    <p>${card.signed ? (today ? 'Save the poster now. If somebody beats you, your place is gone.' : 'One of the five of that day.') : 'Come back to the booth and take a place in the five.'}</p>
    ${cardHtml(card, { radar: true })}
  </section>`;
  const slot = uiRoot.querySelector<HTMLElement>('.poster-slot')!;
  slot.appendChild(posterElement(slot.clientWidth, slot.clientHeight, poster, true));

  const picture = async (): Promise<File> => {
    const [c, g] = makeCanvas(1080, 1920); // the format of a phone story
    drawPoster(g, c.width, c.height, poster, true);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    return new File([blob!], `signed-${card.callsign}.png`, { type: 'image/png' });
  };
  const save = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await picture());
    a.download = `signed-${card.callsign}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  uiRoot.querySelector('[data-act="save"]')!.addEventListener('click', () => void save());
  uiRoot.querySelector('[data-act="share"]')!.addEventListener('click', async () => {
    const files = [await picture()];
    // Not every browser shares files; the picture is what the fan wants, so it is saved instead.
    if (!navigator.canShare?.({ files })) return void save();
    await navigator.share({ files, text: `${card.callsign}, ${card.signed ? 'signed' : 'tried out'} today.` }).catch(() => {});
  });
}

function posterOfCard(c: Card): PosterData {
  return { callsign: c.callsign, role: roleOf(c), rating: c.overall, day: c.day, sig: c.sig, stamp: c.signed ? 'SIGNED' : 'TRIED OUT' };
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

  let arena: Arena = arenaFor(portrait());
  let pointer: Vec | null = null;
  let pointerIsMouse = true;

  // The booth clock: real time normally. The soak test and the recorded run step it themselves, faster than real time;
  // afterwards it runs on from where they stopped, so it never jumps back.
  let ahead = 0;
  let virtualNow: number | null = soakRuns ? performance.now() : null;
  const now = () => virtualNow ?? performance.now() + ahead;

  const calm = () => reducedMotion(settings);
  const applyMotion = () => {
    document.body.classList.toggle('calm', calm());
    renderer.calm = calm();
  };
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', applyMotion);
  applyMotion();

  const show = new Announcer(document.body, () => ({
    calm: calm(),
    onStamp: (word) => {
      sfx.stamp();
      if (word === 'SIGNED') sfx.crowd();
    },
    onEnd: afterShow,
  }));

  const blockedToday = () => (settings.blocked.day === dayKeyOf(new Date()) ? settings.blocked.names : []);

  const ui = new Ui(uiRoot, {
    start: () => {
      sfx.unlock();
      if (params.has('kiosk') && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
      handle(session.begin(now()));
    },
    watch: () => {
      sfx.unlock();
      startReplay();
    },
    submit: (name) => {
      sfx.unlock();
      if (!replay && isBlocked(name, blockedToday())) return false;
      arena = arenaFor(portrait());
      renderer.setArena(arena);
      handle(session.submitCallsign(name, now(), replay ? RECORDED.seed : newSeed(), arena));
      return true;
    },
    signed: (strokes) => sign(strokes),
    scratch: () => sfx.pen(),
    playAgain: () => {
      arena = arenaFor(portrait());
      renderer.setArena(arena);
      handle(session.playAgain(now(), newSeed(), arena));
    },
    nextPlayer: () => handle(session.nextPlayer(now())),
    openStaff: () => {
      if (replay) stopReplay();
      // Never interrupt a fan mid-run.
      if (session.phase === 'attract' || session.phase === 'results' || ui.current === 'staff') openStaff();
    },
    key: () => sfx.key(),
  });

  // ---------- "Watch one signing": the recorded run, faster than real time, never saved to the board ----------
  let replay: { last: number; debt: number; auto: ReturnType<typeof createAutoPilot> } | null = null;

  function startReplay(): void {
    if (replay || soakRuns || session.phase !== 'attract') return;
    virtualNow = Math.ceil(now());
    replay = { last: performance.now(), debt: 0, auto: createAutoPilot(recordedBot, RECORDED.callsign, 0) };
    ribbon(`RECORDED RUN: a test bot plays, drills at ${REPLAY_SPEED}x speed. Tap to stop.`);
  }

  function stopReplay(): void {
    if (!replay) return;
    replay = null;
    ahead = virtualNow! - performance.now();
    virtualNow = null;
    offer = null;
    shown = null;
    ribbon(null);
    show.stop();
    handle(session.nextPlayer(now()));
  }

  function replaySteps(): number {
    const t = performance.now();
    const fast = session.phase === 'drill' || session.phase === 'intro';
    replay!.debt += Math.min(100, t - replay!.last) * (fast ? REPLAY_SPEED : 1);
    replay!.last = t;
    const n = Math.floor(replay!.debt / REPLAY_STEP_MS);
    replay!.debt -= n * REPLAY_STEP_MS;
    return n;
  }

  let ribbonEl: HTMLElement | null = null;
  function ribbon(text: string | null): void {
    ribbonEl?.remove();
    ribbonEl = null;
    if (!text) return;
    ribbonEl = document.createElement('div');
    ribbonEl.className = 'ribbon';
    ribbonEl.setAttribute('role', 'status');
    ribbonEl.textContent = text;
    document.body.appendChild(ribbonEl);
  }
  if (autoplay !== null) ribbon('A test bot plays this run.');

  // The whole tap (or key) stops the recorded run and does nothing else: the click must not land on the first screen.
  const swallow = (e: Event) => {
    if (!replay || !e.isTrusted) return;
    e.stopPropagation();
    if (e.type !== 'pointerdown') stopReplay();
  };
  for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, swallow, true);

  // ---------- autoplay (video capture) and soak (booth endurance test) ----------
  const pilot =
    autoplay !== null || soakRuns > 0
      ? createAutoPilot(
          () => new Bot(mulberry32(newSeed()), soakRuns ? Math.random() : autoplay!),
          (params.get('name') ?? 'NOVA').toUpperCase().slice(0, 8),
          soakRuns ? 0 : Number(params.get('wait') ?? 900),
        )
      : null;

  function createAutoPilot(makeBot: () => Bot, callsign: string, wait: number) {
    let bot: Bot | null = null;
    let typed = '';
    let nextAt = 0;
    let signing = false;
    let runs = 0;
    return {
      get runs() {
        return runs;
      },
      step(t: number) {
        switch (session.phase) {
          case 'attract':
            if (nextAt === 0 && wait) nextAt = t + wait;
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
                bot = makeBot();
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
            if (ui.current === 'offer') {
              if (soakRuns) sign([]);
              else if (!signing && t >= nextAt) {
                signing = true;
                ui.playSignature(BOT_SIGNATURE, 1300);
              }
              break;
            }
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
        signing = false;
        nextAt = t + (soakRuns ? 200 : 900);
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
    soak.runs = pilot!.runs;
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
        if (ev.phase !== 'results') leaveResults();
        if (ev.phase === 'attract') {
          renderer.clearEffects();
          showAttract();
        } else if (ev.phase === 'callsign') {
          ui.showCallsign(board.stats(dayKeyOf(new Date())).plays + 1);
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

  const emptyPoster = (day: string): PosterData => ({ callsign: 'YOU?', role: null, rating: null, day, sig: '', stamp: null });

  function showAttract(): void {
    const day = dayKeyOf(new Date());
    const holders = Object.values(startingFive(board.today(day))).filter((e) => e !== null);
    const last = holders.reduce<Entry | null>((a, b) => (!a || b.at > a.at ? b : a), null);
    ui.showAttract({
      poster: last ? posterOf(last, 'SIGNED') : emptyPoster(day),
      open: 5 - holders.length,
      plays: board.stats(day).plays,
      eventName: settings.eventName,
    });
  }

  // ---------- the end of a run: a place and a signature, or a report that says what is missing ----------
  /** A place is won and the contract waits for the signature. */
  let offer: { entry: Entry; released: Entry | null; since: number } | null = null;
  /** Shorter than the big screen waits (SIGN_WAIT_MS), however often the fan touches the pad: then it counts as drawn. */
  const PEN_MS = 27_000;
  /** What the results screen shows once the announcement is over. */
  let shown: { entry: Entry; card: CardData; draft: DraftStatus | null } | null = null;

  function finish(report: Report): void {
    const day = dayKeyOf(new Date());
    // The recorded run plays on an empty board and is not saved.
    const before = replay ? [] : board.today(day);
    const entry: Entry = {
      id: `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      callsign: report.callsign,
      overall: report.overall,
      attrs: report.attributes,
      archetype: report.archetype.id,
      at: Date.now(),
      day,
    };
    const draft = draftStatus(before, entry);
    const released = draft?.drafted ? startingFive(before)[draft.role as RoleId] : null;
    if (!draft?.drafted) entry.sig = '';
    let rank = 1;
    if (!replay) {
      rank = board.add(entry).rankToday;
      channel?.postMessage({ type: 'entry', id: entry.id });
    }
    shown = {
      entry,
      draft,
      card: {
        callsign: report.callsign,
        overall: report.overall,
        attrs: report.attributes,
        archetype: report.archetype.id,
        notes: report.notes,
        rank,
        plays: board.stats(day).plays,
        newBest: rank === 1 && (!before[0] || report.overall > before[0].overall),
        draft,
      },
    };
    if (draft?.drafted) {
      offer = { entry, released, since: now() };
      sfx.fanfare();
      ui.showOffer(entry.callsign, draft, released?.callsign ?? null, day);
    } else showResults();
    (replay?.auto ?? pilot)?.onResults(now());
  }

  /** Writes the signature to the board, exactly once per offer. */
  function settle(sig: string): void {
    const o = offer!;
    offer = null;
    o.entry.sig = sig;
    if (replay) return;
    board.sign(o.entry.id, sig);
    channel?.postMessage({ type: 'entry', id: o.entry.id });
  }

  function sign(strokes: Strokes): void {
    if (!offer) return;
    const { entry, released } = offer;
    settle(encodeSignature(strokes));
    session.touch(now());
    show.play({ type: 'signed', entry, released, ms: replay ? 3400 : 5200 });
    if (soakRuns) show.stop(); // the soak test builds every poster but does not wait for it
  }

  function afterShow(): void {
    if (replay) return stopReplay();
    session.touch(now());
    if (shown && ui.current === 'offer') showResults();
  }

  function showResults(): void {
    const { entry, card, draft } = shown!;
    const qr = qrcode(0, 'L');
    qr.addData(
      shareUrl(publicBaseUrl(), {
        callsign: entry.callsign,
        overall: entry.overall,
        attrs: entry.attrs,
        archetype: entry.archetype,
        day: entry.day,
        rank: card.rank!,
        signed: !!draft?.drafted,
        sig: entry.sig ?? '',
      }),
    );
    qr.make();
    ui.showResults({ ...card, qrSvg: qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }) }, posterOf(entry, draft?.drafted ? 'SIGNED' : 'TRIED OUT'));
    if (!draft?.drafted) sfx.fanfare();
  }

  /** Every way out of the results: a contract nobody signed counts with the typed name, and no poster stays up. */
  function leaveResults(): void {
    if (offer) settle('');
    shown = null;
    show.stop();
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
          if (p) renderer.burst(p, PRINT.red, 16);
          if (p && e.value !== undefined) renderer.float(p, `${e.value} ms`, PRINT.ink, t);
          if (!quiet) sfx.hit();
          break;
        case 'miss':
          if (p) renderer.burst(p, PRINT.faded, 5, 0.4);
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
            renderer.burst(p, PRINT.pen, 22);
            renderer.float(p, 'FRIENDLY FIRE', PRINT.red, t);
          }
          if (!quiet) {
            sfx.friendly();
            renderer.flash(PRINT.red, t, 260);
            renderer.shake(t, 240);
          }
          break;
        case 'expire':
          if (p) renderer.float(p, 'MISSED', PRINT.red, t);
          break;
        case 'hold':
          if (p) renderer.float(p, 'GOOD HOLD', PRINT.pen, t);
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
  window.addEventListener('resize', () => {
    renderer.resize();
    ui.refit();
    show.refit();
  });
  document.addEventListener('visibilitychange', () => {
    // A hidden tab freezes animation frames; when it comes back the idle timers decide what happens.
    if (!document.hidden) renderer.resize();
  });

  // Leaderboard changes from the staff panel in another tab.
  channel?.addEventListener('message', () => {
    board.reload();
    if (replay) return;
    if (ui.current === 'attract') showAttract();
    else if (shown && !board.today(shown.entry.day).some((e) => e.id === shown!.entry.id)) handle(session.nextPlayer(now()));
  });

  // ---------- staff panel ----------
  // Closes itself after 30 s without input, so a panel left open never blocks the next fan.
  let staffTouched = 0;
  const STAFF_IDLE_MS = 30_000;
  uiRoot.addEventListener('pointerdown', () => (staffTouched = now()));
  document.addEventListener('keydown', () => (staffTouched = now()));
  function openStaff(): void {
    leaveResults(); // a poster on this screen comes down first
    staffTouched = now();
    const day = dayKeyOf(new Date());
    const list = staffList(board.today(day), 30)
      .map(
        ({ entry: e, rank }) =>
          `<div class="entry"><span>${rank}</span><span>${esc(e.callsign)}</span><b>${e.overall}</b><button class="x" data-rm="${esc(e.id)}" data-name="${esc(e.callsign)}">Remove</button></div>`,
      )
      .join('');
    const st = board.stats(day);
    const taken = Object.values(startingFive(board.today(day))).filter(Boolean).length;
    ui.showStaff(
      `<div class="paper">
        <h3>STAFF PANEL</h3>
        <label>Event name (shown on both screens)<input type="text" data-ev value="${esc(settings.eventName)}" maxlength="40"/></label>
        <div class="grid">
          <button class="btn" data-act="sound">SOUND: ${settings.sound ? 'ON' : 'OFF'}</button>
          <button class="btn" data-act="motion">MOTION: ${calm() ? 'REDUCED' : 'FULL'}</button>
          <button class="btn" data-act="board">OPEN BIG SCREEN</button>
          <button class="btn" data-act="call" ${taken === 5 ? '' : 'disabled'}>CALL THE FIVE TO THE BOOTH${taken === 5 ? '' : ` (${taken} of 5)`}</button>
          <button class="btn" data-act="full">FULLSCREEN</button>
          <button class="btn" data-act="csv">EXPORT CSV</button>
          <button class="btn" data-act="clear">CLEAR TODAY</button>
          <button class="btn primary" data-act="close">CLOSE</button>
        </div>
        <div class="meta">Today: ${st.plays} plays · best ${st.best} · average ${st.average}. Data stays on this device (localStorage), no network needed.</div>
        <h3>TODAY'S NAMES</h3><div class="meta">Remove takes a name off both screens at once and blocks it for the rest of the day.</div>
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
            board.remove(rm);
            settings.blocked = { day, names: [...blockedToday(), b.getAttribute('data-name')!] };
            saveSettings(settings);
            channel?.postMessage({ type: 'entry', id: rm });
            openStaff();
          } else if (act === 'sound') {
            settings.sound = !settings.sound;
            sfx.enabled = settings.sound;
            saveSettings(settings);
            openStaff();
          } else if (act === 'motion') {
            settings.calm = !settings.calm;
            saveSettings(settings);
            applyMotion();
            openStaff();
          } else if (act === 'call') {
            channel?.postMessage({ type: 'call' });
            b.textContent = 'CALLED: LOOK AT THE BIG SCREEN';
            b.setAttribute('disabled', '');
          } else if (act === 'board') {
            window.open('./board.html', 'scouted-board', 'popup,width=1280,height=720');
          } else if (act === 'full') {
            void document.documentElement.requestFullscreen?.().catch(() => {});
          } else if (act === 'csv') {
            const blob = new Blob([board.exportCsv()], { type: 'text/csv' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `signed-${day}.csv`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          } else if (act === 'clear') {
            if (confirm(`Clear today's names and places (${st.plays} plays)? Export CSV first if you need it.`)) {
              board.clearDay(day);
              settings.blocked = { day, names: [] };
              saveSettings(settings);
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
    const steps = soakRuns ? 24 : replay ? replaySteps() : 1;
    const t0 = performance.now();
    for (let i = 0; i < steps; i++) {
      if (virtualNow !== null) virtualNow += soakRuns ? 1000 / 60 : REPLAY_STEP_MS;
      const t = now();
      const active = session.activeDrill();
      (replay?.auto ?? pilot)?.step(t);
      handle(session.tick(t));
      if (active) effects(active.drainEvents(), t, replay !== null);
    }
    const t = now();
    if (ui.current === 'staff' && t - staffTouched > STAFF_IDLE_MS) handle(session.nextPlayer(t));
    if (offer && t - offer.since > PEN_MS) ui.takePen();
    if (session.phase === 'intro') ui.updateIntro(session.introLeftMs(t), SESSION_DEFAULTS.introMs);
    if (session.phase === 'results') {
      const left = Math.ceil(session.resultsLeftMs(t) / 1000);
      if (left !== lastCountdown) {
        ui.updateCountdown(left);
        lastCountdown = left;
      }
    }
    renderer.draw({
      now: t,
      view: session.activeDrill()?.view(t) ?? null,
      kind: session.currentKind(),
      drillIndex: session.drillIndex,
      progress: session.activeDrill()?.progress(t) ?? 0,
      cursor: session.phase === 'drill' && (pointerIsMouse || replay || pilot) ? pointer : null,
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
  // A booth left on overnight: the first screen starts the new day by itself.
  let today = dayKeyOf(new Date());
  setInterval(() => {
    if (ui.current !== 'attract' || today === dayKeyOf(new Date())) return;
    today = dayKeyOf(new Date());
    showAttract();
  }, 20_000);
  requestAnimationFrame(frame);

  if (import.meta.env.PROD && 'serviceWorker' in navigator && !soakRuns) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

const portrait = () => window.innerHeight > window.innerWidth * 1.1;

function newSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}
