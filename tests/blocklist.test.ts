import { describe, expect, it } from 'vitest';
import { isBlocked } from '../src/core/blocklist';

describe('name filter for the big screen', () => {
  it.each(['FUCK', 'XFUCKX', 'FUUUCK', 'SH1T', '5HIT', 'B1TCH', 'N1GG3R', 'D1CK', 'A55', 'H1TLER', '1488', 'K1KE', 'FA9', 'KURWA', 'PUTA', 'SCHEISSE', 'P1ZDA', 'S3X', 'RAPE', 'S1UT', 'SLU7', 'COONS', 'ASSES', 'SPICS', 'KYS', 'PEDOPHIL', 'NIBBA', 'TITTY', 'BASTARD', 'ADOLF', 'HH88', '88'])(
    'blocks %s',
    (name) => expect(isBlocked(name)).toBe(true),
  );

  it.each(['NOVA', 'MIRA', 'NIGHT', 'KNIGHT', 'NIGHTOWL', 'GRAPE', 'SCRAPE', 'CLASSIC', 'ASSASSIN', 'SPICE', 'RACCOON', 'TITAN', 'CANAL', 'ANALYST', 'DEBATE', 'K1TE', 'ACE', 'SKY042', 'TORPEDO', 'BASS', 'BOSS', 'HELLO', 'CUPCAKE', 'PATRIOT', 'L33T', 'JUPITER', 'ARCLIGHT', 'VLAD', '007', 'SKYSTAR', 'SKYSTORM', 'COCKPIT', 'PEACOCK', 'HANCOCK', 'ASUKA', 'YOSHITO', 'FUKUDA', 'ESSEX', '55', '717', 'HUY', 'CLOUD'])(
    'lets %s through',
    (name) => expect(isBlocked(name)).toBe(false),
  );

  it('keeps team, company and game names off the poster', () => {
    for (const name of ['CLOUD9', 'C9', 'XCLOUD9X', 'VALORANT', 'RIOT', 'JETBRAIN', 'CL0UD9', 'R1OT', 'VAL0RANT', 'JETBRA1N', 'C9FAN']) expect(isBlocked(name)).toBe(true);
  });

  it('blocks a call sign that staff removed, and only that one', () => {
    expect(isBlocked('ACE', ['ACE'])).toBe(true);
    expect(isBlocked('ACES', ['ACE'])).toBe(false);
  });

  it('never blocks a guest name that the game hands out itself', () => {
    for (let n = 0; n < 1000; n++) expect(isBlocked(`SKY${String(n).padStart(3, '0')}`)).toBe(false);
  });
});
