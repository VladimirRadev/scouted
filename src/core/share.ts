import { hashString } from './rng';
import { isBlocked } from './blocklist';
import { ARCHETYPES, type ArchetypeId, type Attributes } from './report';
import { isSignature } from './signature';

/** What a fan takes home on their phone: rebuilt from the link alone, no server, no personal data. */
export interface Card {
  callsign: string;
  overall: number;
  attrs: Attributes;
  archetype: ArchetypeId;
  /** YYYY-MM-DD */
  day: string;
  /** rank on the day's board when the card was made */
  rank: number;
  /** true: this fan took one of the five places */
  signed: boolean;
  sig: string;
}

const KEYS = ['reaction', 'flick', 'tracking', 'decision', 'awareness'] as const;

function check(body: string): string {
  return (hashString(`scouted:${body}`) % 46656).toString(36).padStart(3, '0');
}

export function encodeCard(c: Card): string {
  const body = ['2', c.callsign, c.overall, ...KEYS.map((k) => c.attrs[k]), c.archetype, c.day.replace(/-/g, ''), c.rank, c.signed ? 's' : 't', c.sig].join('.');
  return `${body}.${check(body)}`;
}

export function decodeCard(s: string): Card | null {
  const parts = s.split('.');
  // Version 1 cards (before the signing) have no signature; their links keep working.
  if (parts.length !== (parts[0] === '1' ? 12 : 14)) return null;
  const sum = parts.pop()!;
  const body = parts.join('.');
  if (check(body) !== sum) return null;
  const [v, callsign, overall, r, f, t, d, a, archetype, day, rank, state = 't', sig = ''] = parts as [string, ...string[]];
  if (!['1', '2'].includes(v) || !/^[A-Z0-9]{1,8}$/.test(callsign!) || isBlocked(callsign!)) return null;
  if (!['s', 't'].includes(state) || !isSignature(sig)) return null;
  const nums = [overall, r, f, t, d, a].map(Number);
  if (nums.some((x) => !Number.isInteger(x) || x < 0 || x > 100) || nums[0]! > 99) return null;
  if (!archetype || !Object.hasOwn(ARCHETYPES, archetype)) return null;
  if (!/^\d{4}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(day!)) return null;
  const rk = Number(rank);
  if (!Number.isInteger(rk) || rk < 1 || rk > 100000) return null;
  return {
    callsign: callsign!,
    overall: nums[0]!,
    attrs: { reaction: nums[1]!, flick: nums[2]!, tracking: nums[3]!, decision: nums[4]!, awareness: nums[5]! },
    archetype: archetype as ArchetypeId,
    day: `${day!.slice(0, 4)}-${day!.slice(4, 6)}-${day!.slice(6, 8)}`,
    rank: rk,
    signed: state === 's',
    sig,
  };
}

export function shareUrl(base: string, c: Card): string {
  return `${base.split('#')[0]}#card=${encodeCard(c)}`;
}
