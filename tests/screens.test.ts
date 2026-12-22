import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/core/leaderboard';
import { draftStatus } from '../src/core/roster';
import { cardHtml, draftLine, type CardData } from '../src/ui/screens';

const attrs = { reaction: 70, flick: 50, tracking: 50, decision: 50, awareness: 50 };
const holder: Entry = { id: 'h', callsign: '<ACE>', overall: 70, attrs, archetype: 'entry', at: 1, day: '2026-11-30' };
const challenger: Entry = { ...holder, id: 'c', callsign: 'CHALLENGER', attrs: { ...attrs, reaction: 65 } };
const card: CardData = { callsign: 'CHALLENGER', overall: 50, attrs: challenger.attrs, archetype: 'entry', rank: 2 };

describe('results card draft', () => {
  it('says that the fan is signed, above the rank', () => {
    const html = cardHtml({ ...card, draft: draftStatus([], challenger) });
    expect(html).toContain("SIGNED AS TODAY'S ENTRY FRAGGER");
    expect(html.indexOf('SIGNED')).toBeLessThan(html.indexOf('rank-line'));
  });

  it('shows an escaped holder, role score and gap', () => {
    const html = cardHtml({ ...card, draft: draftStatus([holder], challenger) });
    expect(html).toContain('6 more REACTION points and &lt;ACE&gt; is released. Then the ENTRY FRAGGER place is yours.');
    expect(html).not.toContain('<ACE>');
  });

  it('never asks for a drill score above 100', () => {
    const maxed: Entry = { ...holder, attrs: { ...attrs, reaction: 100 } };
    const html = cardHtml({ ...card, draft: draftStatus([maxed], { ...challenger, attrs: { ...attrs, reaction: 100 } }) });
    expect(html).toContain('perfect REACTION score');
    expect(html).toContain('Only another 100 with a better total beats it');
    expect(html).not.toContain('is released');
  });

  it('omits draft information when no role is present', () => {
    expect(cardHtml({ ...card, draft: null })).not.toContain('is released');
    expect(cardHtml(card)).not.toContain('SIGNED');
  });

  it('counts a single missing point in the singular', () => {
    const close: Entry = { ...challenger, attrs: { ...attrs, reaction: 70 }, overall: 40 };
    expect(draftLine(draftStatus([holder], close)!)).toContain('1 more REACTION point and');
  });
});
