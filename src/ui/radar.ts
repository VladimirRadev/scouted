import type { Attributes } from '../core/report';
import { ATTR_LABELS } from '../core/report';
import type { DrillKind, Vec } from '../core/types';

const AXES: DrillKind[] = ['reaction', 'flick', 'tracking', 'decision', 'awareness'];

/** Vertex positions: axis 0 points up, then clockwise, value 100 on radius r. */
export function radarPoints(a: Attributes, cx: number, cy: number, r: number): Vec[] {
  return AXES.map((k, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / AXES.length;
    const v = Math.max(0, Math.min(100, a[k])) / 100;
    return { x: cx + Math.cos(ang) * r * v, y: cy + Math.sin(ang) * r * v };
  });
}

const f = (n: number) => n.toFixed(1);

/** Five-axis attribute chart as an SVG string (used on the report card, the board and the shared card). */
export function radarSvg(a: Attributes, opts: { size?: number; labels?: boolean } = {}): string {
  const size = opts.size ?? 260;
  const labels = opts.labels ?? true;
  const pad = labels ? size * 0.2 : size * 0.06;
  // Extra width on both sides so long labels (AWARENESS) never leave the viewBox.
  const width = labels ? size * 1.4 : size;
  const cx = width / 2;
  const cy = size / 2 + (labels ? size * 0.02 : 0);
  const r = size / 2 - pad;
  const ring = (t: number) =>
    radarPoints({ reaction: t, flick: t, tracking: t, decision: t, awareness: t }, cx, cy, r)
      .map((p) => `${f(p.x)},${f(p.y)}`)
      .join(' ');
  const pts = radarPoints(a, cx, cy, r);
  const outer = radarPoints({ reaction: 100, flick: 100, tracking: 100, decision: 100, awareness: 100 }, cx, cy, r);
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(width)} ${size}" width="${f(width)}" height="${size}" role="img" aria-label="Attribute chart: ${AXES.map((k) => `${ATTR_LABELS[k]} ${a[k]}`).join(', ')}">`,
  );
  for (const t of [25, 50, 75, 100])
    parts.push(`<polygon points="${ring(t)}" fill="none" stroke="rgba(186,230,253,${t === 100 ? 0.45 : 0.15})" stroke-width="1"/>`);
  for (const p of outer)
    parts.push(`<line x1="${f(cx)}" y1="${f(cy)}" x2="${f(p.x)}" y2="${f(p.y)}" stroke="rgba(186,230,253,0.15)"/>`);
  parts.push(
    `<polygon points="${pts.map((p) => `${f(p.x)},${f(p.y)}`).join(' ')}" fill="rgba(56,189,248,0.35)" stroke="#7dd3fc" stroke-width="2" stroke-linejoin="round"/>`,
  );
  for (const p of pts) parts.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="3" fill="#e0f2fe"/>`);
  if (labels) {
    AXES.forEach((k, i) => {
      const o = outer[i]!;
      const dx = o.x - cx;
      const anchor = Math.abs(dx) < 1 ? 'middle' : dx > 0 ? 'start' : 'end';
      const lx = o.x + Math.sign(Math.round(dx)) * 6;
      const above = o.y < cy - 1;
      // Label and value stack away from the chart so they never cover the outer ring.
      const labelY = above ? o.y - 10 - size * 0.065 : o.y + 18;
      const valueY = labelY + size * 0.065;
      parts.push(
        `<text x="${f(lx)}" y="${f(labelY)}" text-anchor="${anchor}" font-size="${f(size * 0.045)}" font-weight="700" letter-spacing="1" fill="#bae6fd">${ATTR_LABELS[k]}</text>`,
        `<text x="${f(lx)}" y="${f(valueY)}" text-anchor="${anchor}" font-size="${f(size * 0.06)}" font-weight="800" fill="#ffffff">${a[k]}</text>`,
      );
    });
  }
  parts.push('</svg>');
  return parts.join('');
}
