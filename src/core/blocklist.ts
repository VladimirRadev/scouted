/**
 * Name filter for a public screen: a call sign that passes is printed half a metre high.
 * It catches digits used as letters (SH1T), stretched letters (FUUUCK) and the common insults of several languages.
 * It cannot catch everything, so staff can remove an entry, and a removed name is blocked for the rest of the day.
 */
const ANYWHERE = [
  'FUCK', 'FVCK', 'FCUK', 'PHUCK', 'FUK', 'SHIT', 'CUNT', 'BITCH', 'BIATCH', 'DICK', 'COCK', 'PUSSY', 'PUSY', 'ASSHOLE', 'ARSEHOL', 'WHORE', 'SLUT',
  'NIGG', 'NIGA', 'NIBBA', 'NIGLET', 'NIGNOG', 'NEGRO', 'FAG', 'KIKE', 'CHINK', 'RETARD', 'TRANNY', 'WANK', 'TWAT', 'BOLLOCK', 'BASTARD', 'JIZZ', 'DILDO', 'BOOB',
  'TITS', 'TITTY', 'TITTI', 'CUMSHOT', 'CUMSLUT', 'PEDOPH', 'PAEDOPH', 'NAZI', 'HITLER', 'ADOLF', 'HEIL', 'KKK', 'GASJEW', 'KILLJEW', 'PENIS', 'VAGINA', 'PORN',
  'SEX', 'RAPIST', 'MOLEST', 'SUICID',
  'FOTZE', 'HURENS', 'WICHS', 'SCHEIS', 'SCHLAMP', 'PUTA', 'PUTO', 'MIERDA', 'PENDEJ', 'CABRON', 'MARICON', 'MERDE', 'SALOPE', 'ENCUL', 'CONNARD',
  'CARALH', 'BUCETA', 'CAZZO', 'STRONZ', 'VAFFAN', 'KURWA', 'KURVA', 'BLYAT', 'BLYAD', 'SUKA', 'PIZDA', 'PIZDE', 'PUTKA', 'PEDERAS', 'PEDAL',
];
/** Harmless words that contain one of the above. */
const HARMLESS = /COCKPIT|COCKTAIL|COCKATOO|(?:PEA|HAN|WOOD|SHUTTLE)COCK|DICKENS|(?:E|SU)SSEX|YOSHITO|FUKU|[AT]SUKA|SCUNTH/g;
/** Too common inside harmless words (CLASSIC, SPICE, CANAL, SKYSTAR), so only the whole call sign counts, with a plural. */
const WHOLE = ['ASS', 'ARSE', 'ARSCH', 'ANAL', 'ANUS', 'CUM', 'HOE', 'TIT', 'COON', 'SPIC', 'PAKI', 'DYKE', 'PEDO', 'PAEDO', 'GOOK', 'HURE', 'ISIS', 'SS', 'KYS', 'EBI'];
/** A poster with one of these would read like real team or company news. */
const BRANDS = ['CLOUD9', 'CLOUDNIN', 'JETBRAIN', 'VALORANT', 'RIOTGAME'];
const NUMBERS = /1488|8814|HH88|^(?:88|69)$|^C9|C9$/;

/** NIGG -> N+I+G{2,}: every letter may be stretched, a doubled one must stay doubled (so NIGHT passes). */
const stretched = (word: string) => word.replace(/(.)\1*/g, (run) => `${run[0]}{${run.length},}`);
const LETTERS: Record<string, string> = { 0: 'O', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B', 9: 'G' };
/** 1 stands for I or L. */
const read = (s: string, one: string) => s.replace(/\d/g, (d) => LETTERS[d] ?? one);

const anywhere = new RegExp([...ANYWHERE, ...BRANDS.map((b) => read(b, 'I'))].map(stretched).concat(`(?<![GDCT])${stretched('RAPE')}`).join('|'));
const whole = new RegExp(`^(?:(?:${WHOLE.map(stretched).join('|')})(?:S|ES|Z)?|RIOT)$`);

export function isBlocked(callsign: string, removedByStaff: readonly string[] = []): boolean {
  const s = callsign.toUpperCase();
  if (removedByStaff.includes(s) || NUMBERS.test(s)) return true;
  if (/^\d+$/.test(s)) return false; // a plain number is a number, not a word
  return ['I', 'L'].some((one) => {
    const word = read(s, one).replace(HARMLESS, '#');
    return anywhere.test(word) || whole.test(word);
  });
}
