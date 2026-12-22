import { describe, expect, it } from 'vitest';
import { decodeCard, encodeCard, shareUrl, type Card } from '../src/core/share';
import { hashString } from '../src/core/rng';
import { encodeSignature } from '../src/core/signature';

const card: Card = {
  callsign: 'ACE',
  overall: 87,
  attrs: { reaction: 91, flick: 80, tracking: 75, decision: 100, awareness: 0 },
  archetype: 'clutch',
  day: '2026-11-30',
  rank: 3,
  signed: true,
  sig: encodeSignature([[{ x: 0.1, y: 0.5 }, { x: 0.5, y: 0.1 }, { x: 0.9, y: 0.6 }]]),
};

describe('share card', () => {
  it('round-trips through a URL-safe string', () => {
    const s = encodeCard(card);
    expect(s).toMatch(/^[\w.~-]+$/);
    expect(decodeCard(s)).toEqual(card);
  });

  it('builds a link with the card in the hash, so no server is needed', () => {
    const url = shareUrl('https://example.org/scouted/', card);
    expect(url.startsWith('https://example.org/scouted/#card=')).toBe(true);
    expect(decodeCard(url.split('#card=')[1]!)).toEqual(card);
  });

  it('rejects a tampered or broken card', () => {
    const s = encodeCard(card);
    expect(decodeCard(s.replace('.87.', '.99.'))).toBeNull();
    expect(decodeCard('garbage')).toBeNull();
    expect(decodeCard('')).toBeNull();
  });

  it('rejects out-of-range values even with a valid checksum', () => {
    expect(decodeCard(encodeCard({ ...card, overall: 150 }))).toBeNull();
    expect(decodeCard(encodeCard({ ...card, archetype: 'hacker' as Card['archetype'] }))).toBeNull();
    expect(decodeCard(encodeCard({ ...card, callsign: 'a b' }))).toBeNull();
  });
});

describe('share card hardening', () => {
  it('rejects inherited object keys as archetypes', async () => {
    const { hashString } = await import('../src/core/rng');
    for (const arch of ['constructor', '__proto__', 'toString']) {
      const body = `1.ACE.50.50.50.50.50.50.${arch}.20261130.1`;
      const sum = (hashString(`scouted:${body}`) % 46656).toString(36).padStart(3, '0');
      expect(decodeCard(`${body}.${sum}`)).toBeNull();
    }
  });
});

describe('signed cards', () => {
  const link = (body: string) => decodeCard(`${body}.${(hashString(`scouted:${body}`) % 46656).toString(36).padStart(3, '0')}`);

  it('still opens the cards of the first version, as a try without a signature', () => {
    expect(link('1.ACE.50.50.50.50.50.50.sniper.20261130.1')).toMatchObject({ callsign: 'ACE', signed: false, sig: '' });
  });

  it('carries a try without a signature', () => {
    const c = { ...card, signed: false, sig: '' };
    expect(decodeCard(encodeCard(c))).toEqual(c);
  });

  it('refuses an insult or a broken signature in a hand-made link', () => {
    expect(link('2.SH1T.50.50.50.50.50.50.sniper.20261130.1.s.')).toBeNull();
    expect(link('2.ACE.50.50.50.50.50.50.sniper.20261130.1.s.<b>')).toBeNull();
    expect(link('2.ACE.50.50.50.50.50.50.sniper.20261130.1.x.')).toBeNull();
    expect(link('2.ACE.50.50.50.50.50.50.sniper.20269999.1.s.')).toBeNull();
  });
});
