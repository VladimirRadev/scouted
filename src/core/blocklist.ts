/**
 * Name filter for a public screen: a call sign that passes is printed half a metre high.
 * It catches digits used as letters (SH1T), stretched letters (FUUUCK) and the common insults of several languages.
 * It cannot catch everything, so staff can remove an entry, and a removed name is blocked for the rest of the day.
 */
const ANYWHERE = [
  'FUCK', 'FVCK', 'FCUK', 'PHUCK', 'FUK', 'SHIT', 'CUNT', 'BITCH', 'BIATCH', 'DICK', 'COCK', 'PUSSY', 'ASSHOLE', 'ARSEHOL', 'WHORE', 'SLUT',
  'NIGG', 'NIGA', 'NEGRO', 'FAG', 'KIKE', 'CHINK', 'RETARD', 'TRANNY', 'WANK', 'TWAT', 'BOLLOCK', 'JIZZ', 'DILDO', 'BOOBS', 'TITS',
  'NAZI', 'HITLER', 'HEIL', 'KKK', 'PENIS', 'VAGINA', 'PORN', 'SEX', 'RAPIST', 'MOLEST', 'SUICID', 'KYS',
  'FOTZE', 'HURENS', 'WICHS', 'SCHEIS', 'SCHLAMP', 'PUTA', 'PUTO', 'MIERDA', 'PENDEJ', 'CABRON', 'MARICON', 'MERDE', 'SALOPE', 'ENCUL', 'CONNARD',
  'CARALH', 'BUCETA', 'CAZZO', 'STRONZ', 'VAFFAN', 'KURWA', 'KURVA', 'BLYAT', 'BLYAD', 'SUKA', 'PIZDA', 'PIZDE', 'PUTKA', 'PEDERAS', 'PEDAL',
];
/** Too common inside harmless words (CLASSIC, SPICE, CANAL), so only the whole call sign counts. */
const WHOLE = ['ASS', 'ARSE', 'ARSCH', 'ANAL', 'ANUS', 'CUM', 'HOE', 'TIT', 'COON', 'SPIC', 'PAKI', 'DYKE', 'PEDO', 'PAEDO', 'GOOK', 'HURE', 'ISIS', 'SS', 'HUI', 'HUY', 'EBI'];
const RAW = ['1488'];
/** A poster with one of these would read like real team or company news. */
const BRANDS = ['CLOUD9', 'CLOUDNIN', 'JETBRAIN', 'VALORANT', 'RIOTGAME'];
const WHOLE_RAW = ['C9', 'RIOT', '88', '69'];

/** NIGG -> N+I+G{2,}: every letter may be stretched, a doubled one must stay doubled (so NIGHT passes). */
const stretched = (word: string) => word.replace(/(.)\1*/g, (run) => `${run[0]}{${run.length},}`);
const anywhere = new RegExp([...ANYWHERE.map(stretched), `(?<![GDCT])${stretched('RAPE')}`].join('|'));
const whole = new RegExp(`^(?:${WHOLE.map(stretched).join('|')})$`);

const LETTERS: Record<string, string> = { 0: 'O', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B', 9: 'G' };

export function isBlocked(callsign: string, removedByStaff: readonly string[] = []): boolean {
  const s = callsign.toUpperCase();
  if (removedByStaff.includes(s) || WHOLE_RAW.includes(s) || [...RAW, ...BRANDS].some((w) => s.includes(w))) return true;
  // 1 stands for I or L.
  return ['I', 'L'].some((one) => {
    const read = s.replace(/\d/g, (d) => LETTERS[d] ?? one);
    return anywhere.test(read) || whole.test(read);
  });
}
