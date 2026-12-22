export interface Settings {
  eventName: string;
  sound: boolean;
  /** Staff switch for reduced motion: a booth machine rarely has the system setting on. */
  calm: boolean;
  /** Call signs staff removed on `day`; nobody can enter them again that day. */
  blocked: { day: string; names: string[] };
}

const KEY = 'scouted.settings.v1';
const DEFAULTS: Settings = { eventName: 'LIVE EVENT', sound: true, calm: false, blocked: { day: '', names: [] } };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    return {
      eventName: typeof v.eventName === 'string' ? v.eventName.slice(0, 40) : DEFAULTS.eventName,
      sound: typeof v.sound === 'boolean' ? v.sound : DEFAULTS.sound,
      calm: typeof v.calm === 'boolean' ? v.calm : DEFAULTS.calm,
      blocked:
        typeof v.blocked?.day === 'string' && Array.isArray(v.blocked.names)
          ? { day: v.blocked.day, names: v.blocked.names.filter((x) => typeof x === 'string').slice(-200) }
          : { day: '', names: [] },
    };
  } catch {
    return { ...DEFAULTS, blocked: { day: '', names: [] } };
  }
}

/** No shake, no flash, no confetti, no falling stamp: the finished picture appears at once. */
export function reducedMotion(s: Settings): boolean {
  return s.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: settings live for this page only */
  }
}

/** localStorage, or an in-memory stand-in when the browser blocks it. */
export function safeStorage(): Storage | { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
  try {
    const probe = '__scouted_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return {
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
      removeItem: (k) => void m.delete(k),
    };
  }
}

/** Where the QR code on the report card points. A booth on localhost points to the public site. */
export function publicBaseUrl(): string {
  const fromEnv = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const { protocol, hostname, href } = window.location;
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || protocol === 'file:';
  return local ? 'https://vladimirradev.github.io/scouted/' : href.split('#')[0]!.replace(/[^/]*$/, '');
}
