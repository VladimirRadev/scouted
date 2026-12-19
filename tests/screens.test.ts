import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/core/leaderboard';
import { draftStatus } from '../src/core/roster';
import { cardHtml, type CardData } from '../src/ui/screens';

const attrs = { reaction: 70, flick: 50, tracking: 50, decision: 50, awareness: 50 };
const holder: Entry = { id: 'h', callsign: '<ACE>', overall: 70, attrs, archetype: 'entry', at: 1, day: '2026-11-30' };
const challenger: Entry = { ...holder, id: 'c', callsign: 'CHALLENGER', attrs: { ...attrs, reaction: 65 } };
const card: CardData = { callsign: 'CHALLENGER', overall: 50, attrs: challenger.attrs, archetype: 'entry', rank: 2 };

describe('results card draft', () => {
  it('shows drafted status below the rank', () => {
    const html = cardHtml({ ...card, draft: draftStatus([], challenger) });
    expect(html).toContain("DRAFTED · TODAY'S STARTING ENTRY FRAGGER");
    expect(html.indexOf('rank-line')).toBeLessThan(html.indexOf('DRAFTED'));
  });

  it('shows an escaped holder, role score and gap', () => {
    const html = cardHtml({ ...card, draft: draftStatus([holder], challenger) });
    expect(html).toContain('ENTRY FRAGGER SLOT: &lt;ACE&gt; · REACTION 70 · +6 TO TAKE IT');
    expect(html).not.toContain('<ACE>');
  });

  it('never asks for a drill score above 100', () => {
    const maxed: Entry = { ...holder, attrs: { ...attrs, reaction: 100 } };
    const html = cardHtml({ ...card, draft: draftStatus([maxed], { ...challenger, attrs: { ...attrs, reaction: 100 } }) });
    expect(html).toContain('REACTION 100 · SLOT MAXED OUT');
    expect(html).not.toContain('TO TAKE IT');
  });

  it('omits draft information when no role is present', () => {
    expect(cardHtml({ ...card, draft: null })).not.toContain('TO TAKE IT');
    expect(cardHtml(card)).not.toContain('DRAFTED');
  });
});