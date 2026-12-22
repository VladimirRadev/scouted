import type { Entry } from '../core/leaderboard';
import { ARCHETYPES } from '../core/report';
import type { RoleId } from '../core/roster';
import { dayText, drawBackdrop, drawPaper, drawPlayer, line, makeCanvas, PRINT, setBig, SMALL_PRINT, TEXT, TYPE, wear, WIDE } from './poster';

const ORDER: RoleId[] = ['anchor', 'sniper', 'shotcaller', 'entry', 'clutch'];

/** "Today's five" as one printed team photo. `call` adds the line that brings the five back to the booth. */
export function drawTeamPhoto(g: CanvasRenderingContext2D, w: number, h: number, five: Record<RoleId, Entry>, call: boolean): void {
  drawPaper(g, w, h, 9);
  const [c, k] = makeCanvas(w, h);
  const u = Math.min(h / 100, w / 150);
  const m = u * 6;
  k.fillStyle = PRINT.ink;
  setBig(k, call ? 'COME TO THE BOOTH' : "TODAY'S FIVE", m, m, w - 2 * m, h * 0.17);
  const top = m + h * 0.2;
  const ground = h - m - u * 17;
  drawBackdrop(k, m, top, w - 2 * m, ground - top, u * 2.3);
  const col = (w - 2 * m) / 5;
  const s = Math.min(col * 0.62, (ground - top) / 2.55);
  k.save();
  k.beginPath();
  k.rect(m, top - u * 3, w - 2 * m, ground - top + u * 3);
  k.clip();
  // the two at the edges and the middle one stand in front
  for (const i of [1, 3, 0, 4, 2]) drawPlayer(k, m + col * (i + 0.5), ground, s * (i % 2 ? 0.98 : 1.04), ORDER[i]!, five[ORDER[i]!].overall);
  k.restore();
  k.fillStyle = PRINT.ink;
  ORDER.forEach((role, i) => {
    const x = m + col * i;
    setBig(k, five[role].callsign, x + u * 1.5, ground + u * 2, col - u * 3, u * 8);
    line(k, ARCHETYPES[role].title, x + u * 1.5, ground + u * 13.4, u * 2.6, TEXT, col - u * 2);
  });
  line(k, SMALL_PRINT, m, h - m + u * 2.4, u * 2, TYPE, w * 0.6);
  line(k, dayText(five.entry.day), w - m, h - m + u * 2.4, u * 2.4, WIDE, w * 0.3, 'right');
  wear(k, 0.7, 31);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.drawImage(c, 0, 0);
  g.restore();
}
