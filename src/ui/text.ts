import type { DrillKind } from '../core/types';

/** Title and one-line instruction per drill: readable in two seconds, no tutorial needed. */
export const DRILL_INFO: Record<DrillKind, { title: string; how: string; skill: string }> = {
  reaction: {
    title: 'REACTION',
    how: 'Wait for the screen to turn <b>blue</b>, then click as fast as you can. 3 tries.',
    skill: 'first-shot reaction',
  },
  flick: {
    title: 'FLICK',
    how: 'Click each target the moment it appears. Misses cost you. <b>10 seconds.</b>',
    skill: 'flick aim',
  },
  tracking: {
    title: 'TRACKING',
    how: 'Keep your cursor (or finger) <b>on the moving disc</b>. Solid blue means locked on.',
    skill: 'target tracking',
  },
  decision: {
    title: 'SHOOT / HOLD',
    how: 'Shoot the <b>red spikes</b>. Never the <b>blue shields</b> - those are your team.',
    skill: 'target discrimination',
  },
  awareness: {
    title: 'MAP AWARENESS',
    how: 'Enemy pings flash on the minimap. <b>Tap where they were.</b> 3 rounds.',
    skill: 'minimap awareness',
  },
};
