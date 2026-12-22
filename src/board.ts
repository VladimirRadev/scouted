import qrcode from 'qrcode-generator';
import { dayKeyOf, Leaderboard, BOARD_STORAGE_KEY, type Entry } from './core/leaderboard';
import { ARCHETYPES, ATTR_LABELS } from './core/report';
import { ROLE_DRILL, startingFive, type RoleId } from './core/roster';
import { look, newsBetween, visibleEntries, type Seen } from './core/signings';
import { Announcer, posterElement, posterOf } from './ui/announce';
import { drawDesk, fontsReady, makeCanvas } from './ui/poster';
import { esc } from './ui/screens';
import { loadSettings, publicBaseUrl, reducedMotion, safeStorage } from './ui/settings';
import './ui/style.css';

/**
 * The big screen at the booth: today's five as five signed contracts, and a full-screen announcement for every signing.
 * It reads the same localStorage as the game, so it needs no server and no Wi-Fi: updates arrive by BroadcastChannel,
 * the storage event, or a 3 s poll. Sound comes from the booth screen, which runs on the same machine.
 */
const root = document.getElementById('board') as HTMLElement;
const board = new Leaderboard(safeStorage());
const roles = Object.keys(ROLE_DRILL) as RoleId[];
const SIGNED_MS = 9000;
const TEAM_MS = 14_000;
let seen: Seen | null = null;
let painted = '';

const show = new Announcer(document.body, () => ({ calm: reducedMotion(loadSettings()), onEnd: () => {} }));

function render(): void {
  board.reload();
  const settings = loadSettings();
  document.body.classList.toggle('calm', reducedMotion(settings));
  const day = dayKeyOf(new Date());
  const all = board.today(day);
  const today = visibleEntries(all, Date.now());
  const five = startingFive(today);
  const waiting = startingFive(all);

  // Staff removed somebody: a poster with that name comes down at once.
  const ids = new Set(all.map((e) => e.id));
  const gone = new Set(show.ids.filter((id) => !ids.has(id)));
  if (gone.size) show.stop(gone);
  if (seen)
    show.play(
      ...newsBetween(seen, today).map((n) =>
        n.type === 'team' ? { type: n.type, five: n.five, call: false, ms: TEAM_MS } : { type: n.type, entry: n.entry, released: n.released, ms: SIGNED_MS },
      ),
    );
  seen = look(today);

  const st = board.stats(day);
  const signing = roles.filter((r) => waiting[r] && waiting[r]!.id !== five[r]?.id);
  const state = JSON.stringify([day, settings.eventName, roles.map((r) => [five[r]?.id, five[r]?.sig]), signing, st, today.slice(0, 5).map((e) => e.id), innerWidth, innerHeight]);
  if (state === painted) return;
  painted = state;
  paint(settings.eventName, five, signing, today, st);
}

function paint(eventName: string, five: Record<RoleId, Entry | null>, signing: RoleId[], today: Entry[], st: ReturnType<Leaderboard['stats']>): void {
  const qr = qrcode(0, 'M');
  qr.addData(publicBaseUrl());
  qr.make();
  const open = roles.filter((r) => !five[r]).length;
  root.innerHTML = `
    <header class="board-head">
      <h1>TODAY'S FIVE</h1>
      <div><b>GET SIGNED IN SIXTY SECONDS</b>${esc(eventName)} · ${open ? `${open} of 5 places ${open === 1 ? 'is' : 'are'} open` : 'All five places are taken. Beat one.'}</div>
    </header>
    <main class="places">${roles
      .map((r) => {
        const e = five[r];
        const attr = ATTR_LABELS[ROLE_DRILL[r]];
        const line = signing.includes(r) ? '<b class="now">SIGNING NOW</b>' : e ? `${attr}: <b>${e.attrs[ROLE_DRILL[r]]}</b> to beat` : `Is ${attr} your best drill?`;
        return `<section class="place"><div class="poster-slot${e ? '' : ' open'}" data-role="${r}">${e ? '' : `<b>${ARCHETYPES[r].title}</b><i>OPEN</i>`}</div><p>${line}</p></section>`;
      })
      .join('')}</main>
    <footer class="paper board-foot">
      <div class="count"><b>${st.plays}</b>tried out today</div>
      <ol>${today
        .slice(0, 5)
        .map((e) => `<li><b>${esc(e.callsign)}</b>${e.overall}</li>`)
        .join('')}</ol>
      <div class="qr"><div>Practice on your phone,<br/>then sign here.</div><div class="code">${qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div></div>
    </footer>`;
  for (const r of roles) {
    const slot = root.querySelector<HTMLElement>(`[data-role="${r}"]`)!;
    if (five[r]) slot.appendChild(posterElement(slot.clientWidth, slot.clientHeight, posterOf(five[r], 'SIGNED')));
  }
  const [desk, g] = makeCanvas(innerWidth, innerHeight);
  desk.className = 'desk';
  drawDesk(g, desk.width, desk.height);
  root.prepend(desk);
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

/** Staff calls the five to the booth: the team photo, with that line on top. */
function callTheFive(): void {
  const five = startingFive(visibleEntries(board.today(dayKeyOf(new Date())), Date.now()));
  if (roles.every((r) => five[r])) show.play({ type: 'team', five: five as Record<RoleId, Entry>, call: true, ms: TEAM_MS });
}

void fontsReady.then(() => {
  if ('BroadcastChannel' in window)
    new BroadcastChannel('scouted').addEventListener('message', (m) => {
      if ((m.data as { type?: string })?.type === 'call') callTheFive();
      else schedule();
    });
  window.addEventListener('storage', (e) => {
    if (e.key === BOARD_STORAGE_KEY) schedule();
  });
  window.addEventListener('resize', () => {
    schedule();
    show.refit();
  });
  setInterval(schedule, 3000); // also rolls the board over at midnight
  render();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
