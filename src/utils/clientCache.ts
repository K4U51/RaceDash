import type { SeriesBundle } from '../types/motorsport';

const STORAGE_PREFIX = 'racedash:l1:v7:series:';
const memoryCache = new Map<string, SeriesBundle>();

export interface ClientCacheLookup {
  bundle: SeriesBundle;
  isFresh: boolean;
}

export function getClientCachedSeries(leagueId: string): ClientCacheLookup | null {
  const now = Date.now();
  const mem = memoryCache.get(leagueId);
  if (mem) {
    return {
      bundle: mem,
      isFresh: now < mem.freshUntil,
    };
  }

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${leagueId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SeriesBundle;
    if (!parsed || !parsed.leagueId) return null;
    memoryCache.set(leagueId, parsed);
    return {
      bundle: parsed,
      isFresh: now < parsed.freshUntil,
    };
  } catch {
    return null;
  }
}

export function setClientCachedSeries(bundle: SeriesBundle): void {
  memoryCache.set(bundle.leagueId, bundle);
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${bundle.leagueId}`, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearClientCachedSeries(): void {
  memoryCache.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keys.push(k);
      }
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}
