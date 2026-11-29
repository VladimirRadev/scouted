import { describe, expect, it } from 'vitest';
import { radarPoints, radarSvg } from '../src/ui/radar';

const attrs = { reaction: 100, flick: 50, tracking: 0, decision: 75, awareness: 25 };

describe('radar chart', () => {
  it('puts a 100 on the outer ring and a 0 at the centre', () => {
    const pts = radarPoints(attrs, 100, 100, 80);
    expect(pts[0]!.x).toBeCloseTo(100);
    expect(pts[0]!.y).toBeCloseTo(20); // reaction points straight up
    expect(pts[2]!.x).toBeCloseTo(100);
    expect(pts[2]!.y).toBeCloseTo(100); // tracking 0 collapses to the centre
  });

  it('renders an SVG with five labelled axes and the values', () => {
    const svg = radarSvg(attrs, { size: 240 });
    expect(svg.startsWith('<svg')).toBe(true);
    for (const label of ['REACTION', 'FLICK', 'TRACKING', 'DECISION', 'AWARENESS']) expect(svg).toContain(label);
    expect(svg).toContain('>75<');
    expect(svg).toContain('role="img"');
  });
});
