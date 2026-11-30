import fs from 'node:fs';
import path from 'node:path';
import type {
  CacheProvenance,
  DiagnosticsSnapshot,
  ProviderHealthMetrics,
  ProviderId,
} from '../types/motorsport';

export interface FetchResult<T = unknown> {
  data: T | null;
  provenance: CacheProvenance;
  status: 'OK' | 'DEGRADED' | 'RATE_LIMITED' | 'FALLBACK';
  ageMs: number;
  ttlMs: number;
  httpStatus?: number;
  error?: string;
}

export interface CacheEntry<T = unknown> {
  key: string;
  provider: ProviderId;
  data: T;
  fetchedAt: number;
  freshUntil: number;
  staleUntil: number;
  hits: number;
}

export interface ProviderPolicy {
  label: string;
  tierDescription: string;
  minSpacingMs: number;
  baseCooldownMs: number;
  maxCooldownMs: number;
}

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  headers?: {
    get?: (name: string) => string | null;
  };
}

export type FetcherFn = (url: string, signal?: AbortSignal) => Promise<HttpResponseLike>;

export const DEFAULT_PROVIDER_POLICIES: Record<ProviderId, ProviderPolicy> = {
  espn: {
    label: 'ESPN Public Racing CDN',
    tierDescription: 'Keyless CDN-backed public endpoints (F1, INDYCAR, NASCAR)',
    minSpacingMs: 300,
    baseCooldownMs: 30_000,
    maxCooldownMs: 180_000,
  },
  jolpica: {
    label: 'Jolpica-F1 (Ergast)',
    tierDescription: 'Free community F1 API (4 req/s, 500 req/hr limit)',
    minSpacingMs: 400,
    baseCooldownMs: 60_000,
    maxCooldownMs: 300_000,
  },
  openf1: {
    label: 'OpenF1 Telemetry API',
    tierDescription: 'Free F1 telemetry tier (3 req/s limit; server-sliced)',
    minSpacingMs: 600,
    baseCooldownMs: 60_000,
    maxCooldownMs: 300_000,
  },
  thesportsdb: {
    label: 'TheSportsDB v1',
    tierDescription: 'Free tier / Supporter key (strictly paced 1.5s queue + 1015 shield)',
    minSpacingMs: 1500,
    baseCooldownMs: 120_000,
    maxCooldownMs: 600_000,
  },
  openwec: {
    label: 'OpenWEC Timing API',
    tierDescription: 'Keyless open endurance telemetry & results API (FIA WEC)',
    minSpacingMs: 200,
    baseCooldownMs: 30_000,
    maxCooldownMs: 180_000,
  },
  motogp: {
    label: 'MotoGP Pulselive API',
    tierDescription: 'Keyless MotoGP season calendar, standings & classification feed',
    minSpacingMs: 200,
    baseCooldownMs: 30_000,
    maxCooldownMs: 180_000,
  },
  formulae: {
    label: 'Formula E Official Feed',
    tierDescription: 'Official ABB FIA Formula E season calendar ICS feed',
    minSpacingMs: 250,
    baseCooldownMs: 30_000,
    maxCooldownMs: 180_000,
  },
  wikipedia: {
    label: 'Wikipedia / Wikimedia API',
    tierDescription: 'Paced public race & championship classification lookup (6h cache)',
    minSpacingMs: 500,
    baseCooldownMs: 60_000,
    maxCooldownMs: 300_000,
  },
  none: {
    label: 'Unconfigured / Fallback',
    tierDescription: 'No upstream provider active',
    minSpacingMs: 0,
    baseCooldownMs: 0,
    maxCooldownMs: 0,
  },
};

interface ProviderRuntimeState {
  metrics: ProviderHealthMetrics;
  queue: Promise<void>;
  lastRequestAt: number;
  consecutiveRateLimits: number;
}

export interface ShieldOptions {
  fetcher?: FetcherFn;
  nowFn?: () => number;
  persistPath?: string;
  policies?: Partial<Record<ProviderId, ProviderPolicy>>;
  sportsDbKeyMode?: 'public-test-123' | 'custom-supporter';
  forceCooldownMs?: number;
}

export class RateLimitShield {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<FetchResult<unknown>>>();
  private readonly revalidating = new Set<string>();
  private readonly lastForceAt = new Map<string, number>();
  private readonly providers = new Map<ProviderId, ProviderRuntimeState>();
  private readonly fetcher: FetcherFn;
  private readonly nowFn: () => number;
  private readonly persistPath?: string;
  private readonly startedAt: number;
  private readonly sportsDbKeyMode: 'public-test-123' | 'custom-supporter';
  private readonly forceCooldownMs: number;

  private totalClientRequests = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ShieldOptions = {}) {
    this.fetcher =
      options.fetcher ??
      (async (url, signal) => {
        const res = await fetch(url, {
          signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'RaceDash-Shield/2.0',
          },
        });
        return res;
      });
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.persistPath = options.persistPath;
    this.startedAt = this.nowFn();
    this.sportsDbKeyMode = options.sportsDbKeyMode ?? 'public-test-123';
    this.forceCooldownMs = options.forceCooldownMs ?? 12_000;

    const mergedPolicies = { ...DEFAULT_PROVIDER_POLICIES, ...options.policies };
    (Object.keys(mergedPolicies) as ProviderId[]).forEach((providerId) => {
      const policy = mergedPolicies[providerId];
      this.providers.set(providerId, {
        metrics: {
          provider: providerId,
          label: policy.label,
          tierDescription: policy.tierDescription,
          minSpacingMs: policy.minSpacingMs,
          upstreamCalls: 0,
          cacheHits: 0,
          swrHits: 0,
          coalescedHits: 0,
          rateLimitEvents: 0,
          errors: 0,
          circuitOpenUntil: null,
          lastSuccessAt: null,
          lastError: null,
        },
        queue: Promise.resolve(),
        lastRequestAt: 0,
        consecutiveRateLimits: 0,
      });
    });

    this.loadFromDisk();
  }

  recordClientRequest(): void {
    this.totalClientRequests++;
  }

  async fetchJson<T = unknown>(params: {
    key: string;
    url: string;
    provider: ProviderId;
    freshMs: number;
    staleMs: number;
    timeoutMs?: number;
    force?: boolean;
    responseFormat?: 'json' | 'text';
    transform?: (raw: unknown) => T;
  }): Promise<FetchResult<T>> {
    const {
      key,
      url,
      provider,
      freshMs,
      staleMs,
      timeoutMs = 7000,
      force = false,
      responseFormat = 'json',
      transform,
    } = params;

    const now = this.nowFn();
    const state = this.providers.get(provider);
    const existing = this.cache.get(key) as CacheEntry<T> | undefined;

    // Protect upstream rate limits even if user clicks "Force Refresh" repeatedly
    const lastForce = this.lastForceAt.get(key) ?? 0;
    const allowForce = force && now - lastForce >= this.forceCooldownMs;
    if (force && !allowForce && existing) {
      if (state) state.metrics.cacheHits++;
      existing.hits++;
      return {
        data: existing.data,
        provenance: 'MEMORY_HIT',
        status: 'OK',
        ageMs: Math.max(0, now - existing.fetchedAt),
        ttlMs: Math.max(0, existing.freshUntil - now),
      };
    }

    // 1. Fresh cache hit
    if (!allowForce && existing && now < existing.freshUntil) {
      existing.hits++;
      if (state) state.metrics.cacheHits++;
      return {
        data: existing.data,
        provenance: 'MEMORY_HIT',
        status: 'OK',
        ageMs: Math.max(0, now - existing.fetchedAt),
        ttlMs: Math.max(0, existing.freshUntil - now),
      };
    }

    // 2. Stale-While-Revalidate (serve stale immediately, refresh quietly in background)
    if (!allowForce && existing && now < existing.staleUntil) {
      existing.hits++;
      if (state) state.metrics.swrHits++;
      this.triggerBackgroundRevalidate({
        key,
        url,
        provider,
        freshMs,
        staleMs,
        timeoutMs,
        responseFormat,
        transform,
      });
      return {
        data: existing.data,
        provenance: 'SWR_REVALIDATING',
        status: 'OK',
        ageMs: Math.max(0, now - existing.fetchedAt),
        ttlMs: 0,
      };
    }

    if (allowForce) {
      this.lastForceAt.set(key, now);
    }

    // 3. Singleflight in-flight request coalescing
    const running = this.inflight.get(key) as Promise<FetchResult<T>> | undefined;
    if (running) {
      if (state) state.metrics.coalescedHits++;
      return running;
    }

    const promise = this.executeUpstreamWithFallback<T>({
      key,
      url,
      provider,
      freshMs,
      staleMs,
      timeoutMs,
      responseFormat,
      existing,
      transform,
    }).finally(() => {
      this.inflight.delete(key);
    });

    this.inflight.set(key, promise as Promise<FetchResult<unknown>>);
    return promise;
  }

  private triggerBackgroundRevalidate<T>(params: {
    key: string;
    url: string;
    provider: ProviderId;
    freshMs: number;
    staleMs: number;
    timeoutMs: number;
    responseFormat?: 'json' | 'text';
    transform?: (raw: unknown) => T;
  }): void {
    const { key } = params;
    if (this.revalidating.has(key) || this.inflight.has(key)) {
      return;
    }
    this.revalidating.add(key);
    const existing = this.cache.get(key) as CacheEntry<T> | undefined;
    void this.executeUpstreamWithFallback<T>({
      ...params,
      existing,
    }).finally(() => {
      this.revalidating.delete(key);
    });
  }

  private async executeUpstreamWithFallback<T>(params: {
    key: string;
    url: string;
    provider: ProviderId;
    freshMs: number;
    staleMs: number;
    timeoutMs: number;
    responseFormat?: 'json' | 'text';
    existing?: CacheEntry<T>;
    transform?: (raw: unknown) => T;
  }): Promise<FetchResult<T>> {
    const {
      key,
      url,
      provider,
      freshMs,
      staleMs,
      timeoutMs,
      responseFormat = 'json',
      existing,
      transform,
    } = params;
    const state = this.providers.get(provider)!;
    const now = this.nowFn();

    // Circuit breaker check: never hammer a rate-limited provider
    if (state.metrics.circuitOpenUntil && now < state.metrics.circuitOpenUntil) {
      if (existing) {
        return {
          data: existing.data,
          provenance: 'STALE_FALLBACK',
          status: 'RATE_LIMITED',
          ageMs: Math.max(0, now - existing.fetchedAt),
          ttlMs: 0,
          error: `Circuit open until ${new Date(state.metrics.circuitOpenUntil).toISOString()}`,
        };
      }
      return {
        data: null,
        provenance: 'UNAVAILABLE',
        status: 'RATE_LIMITED',
        ageMs: 0,
        ttlMs: 0,
        error: `Provider ${provider} cooling down after rate limit`,
      };
    }

    return this.enqueueProvider(provider, async () => {
      const attemptNow = this.nowFn();
      if (state.metrics.circuitOpenUntil && attemptNow < state.metrics.circuitOpenUntil) {
        if (existing) {
          return {
            data: existing.data,
            provenance: 'STALE_FALLBACK',
            status: 'RATE_LIMITED',
            ageMs: Math.max(0, attemptNow - existing.fetchedAt),
            ttlMs: 0,
            error: 'Circuit breaker open',
          };
        }
        return {
          data: null,
          provenance: 'UNAVAILABLE',
          status: 'RATE_LIMITED',
          ageMs: 0,
          ttlMs: 0,
          error: 'Circuit breaker open',
        };
      }

      // Enforce per-provider minimum spacing
      const elapsed = attemptNow - state.lastRequestAt;
      if (state.lastRequestAt > 0 && elapsed < state.metrics.minSpacingMs) {
        await sleep(state.metrics.minSpacingMs - elapsed);
      }

      state.lastRequestAt = this.nowFn();
      state.metrics.upstreamCalls++;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await this.fetcher(url, controller.signal);
        clearTimeout(timer);

        const rawText = await res.text();
        const isRateLimitBody =
          rawText.includes('error code: 1015') ||
          rawText.toLowerCase().includes('rate limit') ||
          rawText.toLowerCase().includes('too many requests') ||
          rawText.toLowerCase().includes('permanently disabled');

        if (res.status === 429 || res.status === 403 || isRateLimitBody) {
          const retryAfter = parseRetryAfterMs(res.headers?.get?.('retry-after'));
          this.openCircuit(provider, retryAfter, `HTTP ${res.status}${isRateLimitBody ? ' (Rate limit / 1015)' : ''}`);
          if (existing) {
            return {
              data: existing.data,
              provenance: 'STALE_FALLBACK',
              status: 'RATE_LIMITED',
              ageMs: Math.max(0, this.nowFn() - existing.fetchedAt),
              ttlMs: 0,
              httpStatus: res.status,
              error: state.metrics.lastError ?? 'Rate limited',
            };
          }
          return {
            data: null,
            provenance: 'UNAVAILABLE',
            status: 'RATE_LIMITED',
            ageMs: 0,
            ttlMs: 0,
            httpStatus: res.status,
            error: state.metrics.lastError ?? 'Rate limited',
          };
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        if (!rawText || !rawText.trim()) {
          const completedAt = this.nowFn();
          state.metrics.lastSuccessAt = completedAt;
          this.cache.set(key, {
            key,
            provider,
            data: existing?.data ?? null,
            fetchedAt: completedAt,
            freshUntil: completedAt + freshMs,
            staleUntil: completedAt + freshMs + staleMs,
            hits: existing?.hits ?? 0,
          });
          this.schedulePersist();
          return {
            data: existing?.data ?? null,
            provenance: existing ? 'STALE_FALLBACK' : 'UNAVAILABLE',
            status: 'OK',
            ageMs: 0,
            ttlMs: freshMs,
            httpStatus: res.status,
          };
        }

        const parsed =
          responseFormat === 'text' ? (rawText as unknown) : (JSON.parse(rawText) as unknown);
        const finalData = transform ? transform(parsed) : (parsed as T);
        const completedAt = this.nowFn();

        state.consecutiveRateLimits = 0;
        state.metrics.circuitOpenUntil = null;
        state.metrics.lastSuccessAt = completedAt;
        state.metrics.lastError = null;

        this.cache.set(key, {
          key,
          provider,
          data: finalData,
          fetchedAt: completedAt,
          freshUntil: completedAt + freshMs,
          staleUntil: completedAt + freshMs + staleMs,
          hits: existing?.hits ?? 0,
        });
        this.schedulePersist();

        return {
          data: finalData,
          provenance: 'LIVE_FRESH',
          status: 'OK',
          ageMs: 0,
          ttlMs: freshMs,
          httpStatus: res.status,
        };
      } catch (err) {
        clearTimeout(timer);
        const msg = err instanceof Error ? err.message : 'Upstream fetch failed';
        state.metrics.errors++;
        state.metrics.lastError = msg;

        if (existing) {
          return {
            data: existing.data,
            provenance: 'STALE_FALLBACK',
            status: 'DEGRADED',
            ageMs: Math.max(0, this.nowFn() - existing.fetchedAt),
            ttlMs: 0,
            error: msg,
          };
        }

        return {
          data: null,
          provenance: 'UNAVAILABLE',
          status: 'FALLBACK',
          ageMs: 0,
          ttlMs: 0,
          error: msg,
        };
      }
    });
  }

  private openCircuit(provider: ProviderId, retryAfterMs: number | null, reason: string): void {
    const state = this.providers.get(provider)!;
    const policy = DEFAULT_PROVIDER_POLICIES[provider];
    state.consecutiveRateLimits++;
    state.metrics.rateLimitEvents++;
    state.metrics.errors++;
    state.metrics.lastError = reason;

    const backoff = Math.min(
      policy.maxCooldownMs,
      policy.baseCooldownMs * Math.pow(2, Math.max(0, state.consecutiveRateLimits - 1))
    );
    const duration = retryAfterMs ? Math.max(retryAfterMs, policy.baseCooldownMs) : backoff;
    state.metrics.circuitOpenUntil = this.nowFn() + duration;
  }

  private enqueueProvider<R>(provider: ProviderId, task: () => Promise<R>): Promise<R> {
    const state = this.providers.get(provider)!;
    const run = state.queue.then(task, task);
    state.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  clearCache(): number {
    const count = this.cache.size;
    this.cache.clear();
    this.lastForceAt.clear();
    for (const state of this.providers.values()) {
      state.metrics.circuitOpenUntil = null;
      state.consecutiveRateLimits = 0;
    }
    this.schedulePersist();
    return count;
  }

  getDiagnostics(): DiagnosticsSnapshot {
    const now = this.nowFn();
    const providersList = Array.from(this.providers.values()).map((s) => ({
      ...s.metrics,
      circuitOpenUntil:
        s.metrics.circuitOpenUntil && s.metrics.circuitOpenUntil > now ? s.metrics.circuitOpenUntil : null,
    }));

    const totalUpstreamCalls = providersList.reduce((acc, p) => acc + p.upstreamCalls, 0);
    const totalUpstreamSaved = providersList.reduce(
      (acc, p) => acc + p.cacheHits + p.swrHits + p.coalescedHits,
      0
    );
    const totalServed = totalUpstreamCalls + totalUpstreamSaved;
    const savingsPercent = totalServed > 0 ? Math.round((totalUpstreamSaved / totalServed) * 100) : 100;

    const recentEntries = Array.from(this.cache.values())
      .sort((a, b) => b.fetchedAt - a.fetchedAt)
      .slice(0, 20)
      .map((entry) => {
        const status: 'FRESH' | 'STALE_SWR' | 'EXPIRED' =
          now < entry.freshUntil ? 'FRESH' : now < entry.staleUntil ? 'STALE_SWR' : 'EXPIRED';
        return {
          key: entry.key,
          provider: entry.provider,
          ageSeconds: Math.max(0, Math.round((now - entry.fetchedAt) / 1000)),
          freshRemainingSeconds: Math.max(0, Math.round((entry.freshUntil - now) / 1000)),
          staleRemainingSeconds: Math.max(0, Math.round((entry.staleUntil - now) / 1000)),
          hits: entry.hits,
          status,
        };
      });

    return {
      serverTime: now,
      uptimeSeconds: Math.max(0, Math.round((now - this.startedAt) / 1000)),
      totalClientRequests: this.totalClientRequests,
      totalUpstreamCalls,
      totalUpstreamSaved,
      savingsPercent,
      cacheEntriesCount: this.cache.size,
      diskCacheActive: Boolean(this.persistPath),
      sportsDbKeyMode: this.sportsDbKeyMode,
      providers: providersList,
      recentEntries,
    };
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = fs.readFileSync(this.persistPath, 'utf-8');
      const parsed = JSON.parse(raw) as CacheEntry[];
      if (!Array.isArray(parsed)) return;
      const now = this.nowFn();
      for (const entry of parsed) {
        if (entry && entry.key && entry.staleUntil > now) {
          this.cache.set(entry.key, entry);
        }
      }
    } catch {
      // Ignore corrupt disk snapshot
    }
  }

  private schedulePersist(): void {
    if (!this.persistPath) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      try {
        const dir = path.dirname(this.persistPath!);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        const entries = Array.from(this.cache.values());
        fs.writeFileSync(this.persistPath!, JSON.stringify(entries), 'utf-8');
      } catch {
        // Ephemeral disk write failure is non-fatal
      }
    }, 500);
  }
}

function parseRetryAfterMs(headerVal?: string | null): number | null {
  if (!headerVal) return null;
  const secs = Number(headerVal);
  if (!Number.isNaN(secs) && secs > 0) {
    return secs * 1000;
  }
  const dt = Date.parse(headerVal);
  if (!Number.isNaN(dt)) {
    return Math.max(0, dt - Date.now());
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
