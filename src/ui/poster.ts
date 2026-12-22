import { decodeSignature, type Strokes } from '../core/signature';
import { mulberry32 } from '../core/rng';
import { ARCHETYPES } from '../core/report';
import type { RoleId } from '../core/roster';

/** Print colours: black ink, stamp red, ballpoint blue, on paper. */
export const PRINT = { ink: '#17161a', paper: '#f5eddb', red: '#c4231d', pen: '#1e3f9e', faded: '#8b8069' };

export type Stamp = 'SIGNED' | 'RELEASED' | 'TRIED OUT';
const STAMP_COLOR: Record<Stamp, string> = { SIGNED: PRINT.red, RELEASED: '#d4700f', 'TRIED OUT': '#2c5bd0' };

export interface PosterData {
  callsign: string;
  /** null: no role yet (a low first try, or the empty poster). */
  role: RoleId | null;
  rating: number | null;
  /** YYYY-MM-DD */
  day: string;
  sig: string;
  stamp: Stamp | null;
  /** The fan who loses the place. */
  replaces?: string | undefined;
}

export const WIDE = '"Signed Wide"';
const NARROW = '"Signed Narrow"';
export const TEXT = '"Signed Text"';
export const TYPE = '"Signed Type"';

/** Canvas text needs the faces loaded first; a failure only costs the look, never the game. */
export const fontsReady: Promise<unknown> = typeof document === 'undefined' ? Promise.resolve() : Promise.allSettled(
  [`900 20px ${WIDE}`, `900 20px ${NARROW}`, `800 20px ${TEXT}`, `700 20px ${TYPE}`].map((f) => document.fonts.load(f)),
);

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

/** Specks that eat into printed areas, as worn wood type and a dry stamp pad do. */
export function wear(g: CanvasRenderingContext2D, amount: number, seed: number): void {
  const { width: w, height: h } = g.canvas;
  const rnd = mulberry32(seed);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  const unit = Math.sqrt(w * h) / 700;
  for (let i = 0; i < 3000 * amount; i++) {
    g.globalAlpha = 0.15 + rnd() * 0.55;
    const r = unit * (0.25 + rnd() ** 4 * 1.7);
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, r * (1 + rnd() * 2), r, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/** A sheet of paper: warm stock, fibres, a light fold. */
export function drawPaper(g: CanvasRenderingContext2D, w: number, h: number, seed = 7): void {
  g.fillStyle = PRINT.paper;
  g.fillRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  const unit = Math.sqrt(w * h) / 1000;
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = rnd() < 0.5 ? 'rgba(120, 92, 48, 0.09)' : 'rgba(255, 255, 255, 0.5)';
    g.lineWidth = unit * (0.5 + rnd());
    const x = rnd() * w;
    const y = rnd() * h;
    const a = rnd() * Math.PI;
    const l = unit * (6 + rnd() * 26);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.5) * l * 1.6, y + Math.sin(a + 0.5) * l * 1.6);
    g.stroke();
  }
  const edge = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.58);
  edge.addColorStop(0, 'rgba(150, 112, 52, 0)');
  edge.addColorStop(1, 'rgba(150, 112, 52, 0.22)');
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
}

/** The desk under the paper: light wood boards. */
export function drawDesk(g: CanvasRenderingContext2D, w: number, h: number): void {
  const rnd = mulberry32(3);
  const board = Math.max(60, h / 5);
  for (let y = 0, i = 0; y < h; y += board, i++) {
    g.fillStyle = ['#d8bc8c', '#d2b482', '#dcc194', '#d5b888'][i % 4]!;
    g.fillRect(0, y, w, board + 1);
    for (let n = 0; n < 26; n++) {
      const gy = y + rnd() * board;
      g.strokeStyle = `rgba(110, 72, 24, ${0.04 + rnd() * 0.09})`;
      g.lineWidth = 0.6 + rnd() * 1.6;
      g.beginPath();
      g.moveTo(0, gy);
      g.bezierCurveTo(w * 0.3, gy + (rnd() - 0.5) * board * 0.16, w * 0.7, gy + (rnd() - 0.5) * board * 0.16, w, gy + (rnd() - 0.5) * board * 0.1);
      g.stroke();
    }
    g.fillStyle = 'rgba(80, 50, 14, 0.35)';
    g.fillRect(0, y, w, Math.max(1, h / 700));
  }
}

/** Largest setting of one line in the box: wide or narrow wood type, stretched a little to fill the measure. */
export function setBig(g: CanvasRenderingContext2D, text: string, x: number, y: number, boxW: number, boxH: number, outline = false): void {
  let best = { face: WIDE, size: 0, sx: 1, w: 0, up: 0, left: 0 };
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  for (const face of [WIDE, NARROW]) {
    g.font = `900 100px ${face}`;
    const m = g.measureText(text);
    const tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const th = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
    const k = Math.min(boxH / th, boxW / (tw * 0.92));
    const sx = Math.min(1.2, boxW / (tw * k));
    if (k * k * th * tw * sx > best.size * best.size * best.up * best.w) best = { face, size: k, sx, w: tw * sx, up: th, left: m.actualBoundingBoxLeft };
  }
  const px = best.size * 100;
  g.save();
  g.translate(x, y + (boxH - best.up * best.size) / 2 + best.up * best.size);
  g.scale(best.sx, 1);
  g.font = `900 ${px}px ${best.face}`;
  if (outline) {
    g.lineWidth = px * 0.018;
    g.lineJoin = 'round';
    g.strokeText(text, best.left * best.size, 0);
  } else g.fillText(text, best.left * best.size, 0);
  g.restore();
}

/** One line at `px`, shrunk when it would run past `max`. */
export function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, font: string, max: number, align: CanvasTextAlign = 'left'): number {
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.font = `${font.includes('Wide') || font.includes('Narrow') ? 900 : font.includes('Type') ? 700 : 800} ${px}px ${font}`;
  const w = g.measureText(text).width;
  const k = Math.min(1, max / w);
  if (k < 1) g.font = g.font.replace(/[\d.]+px/, `${px * k}px`);
  g.fillText(text, x, y);
  return w * k;
}

export function drawInk(g: CanvasRenderingContext2D, strokes: Strokes, x: number, y: number, w: number, h: number, width = h * 0.045): void {
  g.save();
  g.strokeStyle = PRINT.pen;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = width;
  for (const s of strokes) {
    if (s.length < 2) continue;
    const p = s.map((v) => ({ x: x + v.x * w, y: y + v.y * h }));
    g.beginPath();
    g.moveTo(p[0]!.x, p[0]!.y);
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i]!.x, p[i]!.y, (p[i]!.x + p[i + 1]!.x) / 2, (p[i]!.y + p[i + 1]!.y) / 2);
    g.lineTo(p.at(-1)!.x, p.at(-1)!.y);
    g.stroke();
  }
  g.restore();
}

/** Cut-paper heads, one per place: tone, hair or headgear, shirt. No faces, so nobody is portrayed. */
const HEADS: Record<RoleId, { tone: string; top: 'cap' | 'headset' | 'long' | 'crop' | 'bun'; shirt: string }> = {
  anchor: { tone: '#e6b98f', top: 'cap', shirt: PRINT.ink },
  sniper: { tone: '#8d5a3b', top: 'headset', shirt: PRINT.red },
  shotcaller: { tone: '#f1cfa9', top: 'long', shirt: PRINT.ink },
  entry: { tone: '#b87c50', top: 'crop', shirt: PRINT.red },
  clutch: { tone: '#d9a274', top: 'bun', shirt: PRINT.ink },
};

/** One player from the waist up; `s` is about the shoulder width. The number on the shirt is the rating. */
export function drawPlayer(g: CanvasRenderingContext2D, x: number, ground: number, s: number, role: RoleId, rating: number): void {
  const head = HEADS[role];
  const y = ground - s * 1.62; // chin
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round';
  // behind the head
  g.fillStyle = PRINT.ink;
  if (head.top === 'long') {
    g.beginPath();
    g.roundRect(-s * 0.36, -s * 0.72, s * 0.72, s * 0.98, s * 0.3);
    g.fill();
  }
  if (head.top === 'bun') {
    g.beginPath();
    g.arc(0, -s * 0.82, s * 0.17, 0, Math.PI * 2);
    g.fill();
  }
  // neck and jersey
  g.fillStyle = head.tone;
  g.fillRect(-s * 0.13, -s * 0.1, s * 0.26, s * 0.36);
  g.fillStyle = head.shirt;
  g.beginPath();
  g.moveTo(-s * 0.17, s * 0.1);
  g.quadraticCurveTo(0, s * 0.3, s * 0.17, s * 0.1);
  g.quadraticCurveTo(s * 0.62, s * 0.18, s * 0.72, s * 0.52);
  g.lineTo(s * 0.86, s * 1.62);
  g.lineTo(-s * 0.86, s * 1.62);
  g.lineTo(-s * 0.72, s * 0.52);
  g.quadraticCurveTo(-s * 0.62, s * 0.18, -s * 0.17, s * 0.1);
  g.fill();
  g.strokeStyle = PRINT.paper;
  g.lineWidth = s * 0.03;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(side * s * 0.5, s * 0.72);
    g.lineTo(side * s * 0.55, s * 1.62);
    g.stroke();
  }
  // head
  g.fillStyle = head.tone;
  g.beginPath();
  g.ellipse(0, -s * 0.34, s * 0.27, s * 0.34, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = PRINT.ink;
  g.strokeStyle = PRINT.ink;
  const cap = (from: number, to: number) => {
    g.beginPath();
    g.ellipse(0, -s * 0.36, s * 0.3, s * 0.36, 0, from, to);
    g.fill();
  };
  if (head.top === 'cap') {
    g.fillStyle = PRINT.red;
    cap(Math.PI, 0);
    g.beginPath();
    g.roundRect(-s * 0.1, -s * 0.42, s * 0.56, s * 0.09, s * 0.04);
    g.fill();
  } else cap(Math.PI * (head.top === 'crop' ? 1.06 : 1.02), -Math.PI * 0.04);
  if (head.top === 'headset') {
    g.lineWidth = s * 0.07;
    g.strokeStyle = PRINT.pen;
    g.beginPath();
    g.arc(0, -s * 0.36, s * 0.35, Math.PI, 0);
    g.stroke();
    g.fillStyle = PRINT.pen;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.roundRect(side * s * 0.33 - s * 0.08, -s * 0.46, s * 0.16, s * 0.28, s * 0.06);
      g.fill();
    }
  }
  g.fillStyle = PRINT.paper;
  g.font = `900 ${s * 0.72}px ${NARROW}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(String(rating), 0, s * 1.18);
  g.restore();
}

/** A printed panel with a dot screen that gets denser towards the ground. */
export function drawBackdrop(g: CanvasRenderingContext2D, x0: number, top: number, w: number, h: number, dot: number): void {
  g.save();
  g.beginPath();
  g.rect(x0, top, w, h);
  g.clip();
  g.fillStyle = '#e9b949';
  g.fillRect(x0, top, w, h);
  g.fillStyle = 'rgba(196, 35, 29, 0.35)';
  for (let y = top + dot / 2, r = 0; y < top + h; y += dot, r++)
    for (let x = x0 + (r % 2 ? dot : dot / 2); x < x0 + w; x += dot) {
      g.beginPath();
      g.arc(x, y, dot * 0.42 * ((y - top) / h), 0, Math.PI * 2);
      g.fill();
    }
  g.restore();
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const dayText = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
export const SMALL_PRINT = 'Souvenir of a booth game. Not a real player contract.';

/** Where the stamp lands, in fractions of the poster: shared by the still picture and the falling stamp. */
export function stampPlace(w: number, h: number): { cx: number; cy: number; w: number; deg: number } {
  if (w / h > 1.1) return { cx: 0.775, cy: 0.575, w: Math.min(0.4, (0.66 * h) / w), deg: -7 };
  const u = w / 80;
  return { cx: 0.65, cy: (h - u * 30.5) / h, w: 0.55, deg: -5 };
}

/** The signing poster, wide or tall. One drawing for the big screen, the booth, the phone and the saved picture. */
export function drawPoster(g: CanvasRenderingContext2D, w: number, h: number, p: PosterData, withStamp: boolean): void {
  drawPaper(g, w, h);
  const wide = w / h > 1.1;
  const u = wide ? h / 100 : w / 80;
  const m = wide ? u * 6 : u * 5;
  const iw = w - 2 * m;
  // Two print layers: the big type is worn, the fine print stays clean so it can be read.
  const [type, big] = makeCanvas(w, h);
  const [fine, k] = makeCanvas(w, h);
  for (const layer of [big, k]) layer.fillStyle = layer.strokeStyle = PRINT.ink;
  const rule = (y: number, t: number, x0 = m, x1 = w - m) => k.fillRect(x0, y, x1 - x0, t);
  const role = p.role ? ARCHETYPES[p.role].title : p.rating === null ? 'YOUR ROLE' : 'UNDISCOVERED';
  const strokes = decodeSignature(p.sig);
  const empty = p.rating === null;

  if (wide) {
    line(k, "TODAY'S FIVE", m, m + u * 5, u * 5.4, WIDE, iw * 0.5);
    line(k, p.day ? dayText(p.day) : '', w - m, m + u * 5, u * 5.4, TEXT, iw * 0.4, 'right');
    rule(m + u * 7.6, u * 1.1);
    const low = h - m - u * 24;
    setBig(big, p.callsign, m, m + u * 12, iw, low - (m + u * 12) - u * 4, empty);
    rule(low, u * 0.5);
    setBig(big, role, m, low + u * 4, iw * 0.42, u * 11.5);
    line(k, p.replaces ? `Takes the place of ${p.replaces}.` : SMALL_PRINT, m, low + u * 21.6, u * 3.1, TYPE, iw * 0.42);
    if (p.replaces) line(k, SMALL_PRINT, m, low + u * 25.2, u * 2.2, TYPE, iw * 0.42);
    if (!empty) {
      setBig(big, String(p.rating), m + iw * 0.455, low + u * 4, u * 15, u * 11.5);
      line(k, 'OF 100 POINTS', m + iw * 0.455, low + u * 21.6, u * 3.1, TEXT, iw * 0.21);
    }
    const sx = m + iw * 0.7;
    rule(low + u * 17.4, u * 0.35, sx, w - m);
    line(k, 'Signature', sx, low + u * 21.6, u * 3.1, TYPE, iw * 0.3);
    drawInk(k, strokes, sx + u, low + u * 4, iw * 0.3 - u * 2, u * 13.6, u * 0.8);
    if (!strokes.length && !empty) line(k, `x ${p.callsign}`, sx + u * 2, low + u * 15.4, u * 6, TYPE, iw * 0.26);
  } else {
    line(k, "TODAY'S FIVE", m, m + u * 4, u * 5, WIDE, iw * 0.62);
    line(k, p.day ? dayText(p.day) : '', w - m, m + u * 4, u * 4, TEXT, iw * 0.34, 'right');
    rule(m + u * 6.4, u);
    const sign = h - m - u * 6; // the signature line
    const row = sign - u * 31; // rating left, stamp right, the signature below both
    const roleH = u * 9;
    // A narrow, tall poster (the big screen's five) has room for the player above the name.
    let top = m + u * 10;
    const spare = row - roleH - u * 6 - top - u * 36;
    if (spare > u * 30 && p.role) {
      drawBackdrop(big, m, top, iw, spare, u * 4);
      big.save();
      big.beginPath();
      big.rect(m, top - u * 2, iw, spare + u * 2);
      big.clip();
      drawPlayer(big, w / 2, top + spare, Math.min(iw * 0.52, spare / 2.75), p.role, p.rating!);
      big.restore();
      big.fillStyle = PRINT.ink;
      top += spare + u * 4;
    }
    setBig(big, p.callsign, m, top, iw, row - roleH - u * 6 - top, empty);
    setBig(big, role, m, row - roleH - u * 3, iw, roleH);
    rule(row, u * 0.5);
    if (!empty) {
      setBig(big, String(p.rating), m, row + u * 3, u * 17, u * 11);
      line(k, 'OF 100 POINTS', m, row + u * 17.4, u * 2.6, TEXT, u * 21);
    }
    rule(sign, u * 0.35);
    line(k, p.replaces ? `Takes the place of ${p.replaces}.` : 'Signature', m, sign + u * 3.6, u * 2.7, TYPE, iw);
    drawInk(k, strokes, m + u * 2, sign - u * 10.6, u * 50, u * 11.4, u * 0.75);
    if (!strokes.length && !empty) line(k, `x ${p.callsign}`, m + u, sign - u * 1.6, u * 5, TYPE, iw * 0.6);
    line(k, SMALL_PRINT, m, sign + u * 7, u * 2.1, TYPE, iw);
  }
  wear(big, 1, 11);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.drawImage(type, 0, 0);
  g.drawImage(fine, 0, 0);
  g.restore();
  if (withStamp && p.stamp) {
    g.save();
    const at = stampPlace(w, h);
    const s = stampCanvas(p.stamp, at.w * w, p.day);
    g.translate(at.cx * w, at.cy * h);
    g.rotate((at.deg * Math.PI) / 180);
    g.drawImage(s, -s.width / 2, -s.height / 2);
    g.restore();
  }
}

/** The rubber stamp: double frame, one word, uneven ink. */
export function stampCanvas(word: Stamp, w: number, day = ''): HTMLCanvasElement {
  const h = w * 0.4;
  const [c, g] = makeCanvas(w, h);
  g.fillStyle = g.strokeStyle = STAMP_COLOR[word];
  const frame = (inset: number, t: number) => {
    g.lineWidth = t;
    g.beginPath();
    g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, w * 0.03);
    g.stroke();
  };
  frame(w * 0.016, w * 0.026);
  frame(w * 0.048, w * 0.008);
  setBig(g, word, w * 0.095, h * 0.17, w * 0.81, h * (day ? 0.47 : 0.64));
  if (day) line(g, `TODAY'S FIVE  ·  ${dayText(day)}`, w / 2, h * 0.815, w * 0.05, TEXT, w * 0.8, 'center');
  wear(g, 1.5, 23);
  return c;
}
