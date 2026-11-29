/**
 * Minimal public-leaderboard filter for a family booth. Substring match on the sanitized callsign.
 * Staff can also delete any entry from the staff panel, so this list only needs the obvious words.
 */
const BLOCKED = [
  'FUCK', 'SHIT', 'CUNT', 'BITCH', 'DICK', 'COCK', 'PUSSY', 'ASSHOLE', 'WHORE', 'SLUT',
  'NIGG', 'FAG', 'RAPE', 'NAZI', 'HITLER', 'KKK', 'PENIS', 'VAGINA', 'PORN', 'SEX',
];

export function isBlocked(callsign: string): boolean {
  const s = callsign.toUpperCase();
  return BLOCKED.some((w) => s.includes(w));
}
