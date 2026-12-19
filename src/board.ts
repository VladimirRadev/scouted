import qrcode from 'qrcode-generator';
import { dayKeyOf, Leaderboard, BOARD_STORAGE_KEY, type Entry } from './core/leaderboard';
import { ARCHETYPES, ATTR_LABELS } from './core/report';
import { ROLE_DRILL, startingFive, type RoleId } from './core/roster';
import { radarSvg } from './ui/radar';
import { esc } from './ui/screens';
import { loadSettings, publicBaseUrl, safeStorage } from './ui/settings';
import './ui/style.css';

/**
 * Leaderboard monitor for a second screen at the booth. It reads the same localStorage as the game,
 * so it needs no server and no Wi-Fi: updates arrive by BroadcastChannel, the storage event, or a 3 s poll.
 */
const root = document.getElementById('board') as HTMLElement;
const board = new Leaderboard(safeStorage());
const ROWS = 10;
const roles = Object.keys(ROLE_DRILL) as RoleId[];
let lastTopId: string | null = null;
let lastIds = new Set<string>();
let lastRoster = new Map<RoleId, string>();
let lastToday = new Set<string>();
let first = true;
let activeBanner: { element: HTMLElement; priority: boolean; timer: ReturnType<typeof setTimeout> } | null = null;

function roleTitle(role: RoleId): string {
  return ARCHETYPES[role].title;
}

function announce(message: string, priority: boolean): void {
  if (activeBanner?.priority && !priority) return;
  if (activeBanner) {
    clearTimeout(activeBanner.timer);
    activeBanner.element.remove();
  }
  const element = document.createElement('div');
  element.className = `banner${priority ? '' : ' drafted'}`;
  element.textContent = message;
  document.body.appendChild(element);
  const timer = setTimeout(() => {
    element.remove();
    activeBanner = null;
  }, 3200);
  activeBanner = { element, priority, timer };
}

function render(): void {
  board.reload();
  const settings = loadSettings();
  const day = dayKeyOf(new Date());
  const today = board.today(day);
  const top = today.slice(0, ROWS);
  const roster = startingFive(today);
  const latest = board.latest(day);
  const best = board.allTime(1)[0];
  const st = board.stats(day);

  const rows: string[] = [];
  for (let i = 0; i < ROWS; i++) {
    const e = top[i];
    if (!e) {
      rows.push(`<div class="brow empty"><span class="rk">${i + 1}</span><span class="cs">-</span><span></span><span class="ov"></span></div>`);
      continue;
    }
    const fresh = !first && !lastIds.has(e.id);
    rows.push(
      `<div class="brow ${i === 0 ? 'top1' : ''} ${fresh ? 'fresh' : ''}"><span class="rk">${i + 1}</span><span class="cs">${esc(e.callsign)}</span><span class="ar">${ARCHETYPES[e.archetype]?.title ?? ''}</span><span class="ov">${e.overall}</span></div>`,
    );
  }

  const qr = qrcode(0, 'M');
  qr.addData(publicBaseUrl());
  qr.make();

  root.innerHTML = `
    <header class="board-head">
      <div><div class="eyebrow">${esc(settings.eventName)} · LIVE LEADERBOARD</div><h1 class="logo">SCOUTED</h1></div>
      <div class="date">TODAY'S TOP SCOUTS<b>${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</b></div>
    </header>
    <main class="board-main">
      <div class="board-list">${rows.join('')}</div>
      <aside class="board-side">
        <section class="panel starting-five"><h3>TODAY'S STARTING FIVE</h3>${roles.map((role) => {
          const entry = roster[role];
          const drill = ROLE_DRILL[role];
          return `<div class="roster-row"><span class="role">${esc(roleTitle(role))}</span><span class="player${entry ? '' : ' open'}">${entry ? esc(entry.callsign) : 'OPEN SLOT'}</span><span class="attribute">${ATTR_LABELS[drill]} <b>${entry ? entry.attrs[drill] : '—'}</b></span></div>`;
        }).join('')}</section>
        ${latest ? latestPanel(latest) : `<div class="panel"><h3>LATEST SCOUT</h3><div class="meta">Waiting for the first player...</div></div>`}
        ${best ? `<div class="panel alltime"><h3>ALL-TIME BEST</h3><div class="row"><span class="rk">1</span><span class="cs">${esc(best.callsign)}</span><span class="ov">${best.overall}</span></div><div class="meta">${esc(best.day)}</div></div>` : ''}
        <div class="panel" style="display:flex;gap:14px;align-items:center"><div class="qr"><div class="code">${qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div></div><div class="meta">Practice on your phone,<br/>then beat the board here.</div></div>
      </aside>
    </main>
    <footer class="board-foot"><span>SCOUTED TODAY <b>${st.plays}</b></span><span>AVERAGE <b>${st.average}</b></span><span>BEST <b>${st.best}</b></span><span>5 DRILLS · 60 SECONDS</span></footer>`;

  const topId = top[0]?.id ?? null;
  if (!first && topId && topId !== lastTopId && !lastIds.has(topId)) {
    announce(`NEW #1: ${top[0]!.callsign}`, true);
  } else if (!first) {
    const drafted = roles.find((role) => roster[role] && roster[role]!.id !== lastRoster.get(role) && !lastToday.has(roster[role]!.id));
    if (drafted) announce(`${roster[drafted]!.callsign} DRAFTED AS ${roleTitle(drafted)}`, false);
  }
  lastTopId = topId;
  lastIds = new Set(top.map((e) => e.id));
  // Only a fan who just played is drafted; a staff removal promotes someone already on the board.
  lastToday = new Set(today.map((e) => e.id));
  lastRoster = new Map(roles.flatMap((role) => roster[role] ? [[role, roster[role]!.id] as const] : []));
  first = false;
}

function latestPanel(e: Entry): string {
  return `<div class="panel latest"><h3>LATEST SCOUT</h3><div class="who">${esc(e.callsign)} <span style="color:var(--gold)">${e.overall}</span></div><div class="meta">${ARCHETYPES[e.archetype]?.title ?? ''}</div><div class="radar">${radarSvg(e.attrs, { size: 260 })}</div></div>`;
}

let pending = false;
function schedule(): void {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    render();
  });
}

if ('BroadcastChannel' in window) new BroadcastChannel('scouted').addEventListener('message', schedule);
window.addEventListener('storage', (e) => {
  if (e.key === BOARD_STORAGE_KEY) schedule();
});
setInterval(schedule, 3000); // also rolls the board over at midnight
render();

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
