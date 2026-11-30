import test from 'node:test';
import assert from 'node:assert/strict';
import { RateLimitShield, type HttpResponseLike } from './rateLimitShield';

function mockJsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
  };
}

test('singleflight coalesces concurrent identical requests into 1 upstream call', async () => {
  let upstreamCount = 0;
  const shield = new RateLimitShield({
    fetcher: async () => {
      upstreamCount++;
      await new Promise((r) => setTimeout(r, 20));
      return mockJsonResponse({ ok: true, value: 42 });
    },
  });

  const results = await Promise.all([
    shield.fetchJson({ key: 'test:key', url: 'https://example.com/1', provider: 'espn', freshMs: 10_000, staleMs: 60_000 }),
    shield.fetchJson({ key: 'test:key', url: 'https://example.com/1', provider: 'espn', freshMs: 10_000, staleMs: 60_000 }),
    shield.fetchJson({ key: 'test:key', url: 'https://example.com/1', provider: 'espn', freshMs: 10_000, staleMs: 60_000 }),
  ]);

  assert.equal(upstreamCount, 1);
  assert.deepEqual(results[0].data, { ok: true, value: 42 });
  assert.deepEqual(results[2].data, { ok: true, value: 42 });
  const diag = shield.getDiagnostics();
  const espn = diag.providers.find((p) => p.provider === 'espn')!;
  assert.equal(espn.coalescedHits, 2);
});

test('serves fresh memory cache without hitting upstream again', async () => {
  let now = 1_000_000;
  let upstreamCount = 0;
  const shield = new RateLimitShield({
    nowFn: () => now,
    fetcher: async () => {
      upstreamCount++;
      return mockJsonResponse({ round: upstreamCount });
    },
  });

  const first = await shield.fetchJson({
    key: 'f1:standings',
    url: 'https://example.com/standings',
    provider: 'jolpica',
    freshMs: 60_000,
    staleMs: 300_000,
  });
  assert.equal(first.provenance, 'LIVE_FRESH');
  assert.equal(upstreamCount, 1);

  now += 15_000; // still within freshMs
  const second = await shield.fetchJson({
    key: 'f1:standings',
    url: 'https://example.com/standings',
    provider: 'jolpica',
    freshMs: 60_000,
    staleMs: 300_000,
  });
  assert.equal(second.provenance, 'MEMORY_HIT');
  assert.equal(upstreamCount, 1);
});

test('serves stale data immediately via SWR and triggers background refresh', async () => {
  let now = 1_000_000;
  let upstreamCount = 0;
  const shield = new RateLimitShield({
    nowFn: () => now,
    fetcher: async () => {
      upstreamCount++;
      return mockJsonResponse({ version: upstreamCount });
    },
  });

  await shield.fetchJson({
    key: 'swr:item',
    url: 'https://example.com/swr',
    provider: 'espn',
    freshMs: 10_000,
    staleMs: 60_000,
  });
  assert.equal(upstreamCount, 1);

  now += 20_000; // past freshMs, inside staleMs
  const staleHit = await shield.fetchJson({
    key: 'swr:item',
    url: 'https://example.com/swr',
    provider: 'espn',
    freshMs: 10_000,
    staleMs: 60_000,
  });
  assert.equal(staleHit.provenance, 'SWR_REVALIDATING');
  assert.deepEqual(staleHit.data, { version: 1 });

  // Wait for background revalidation to complete
  await new Promise((r) => setTimeout(r, 30));
  const refreshed = await shield.fetchJson({
    key: 'swr:item',
    url: 'https://example.com/swr',
    provider: 'espn',
    freshMs: 10_000,
    staleMs: 60_000,
  });
  assert.equal(refreshed.provenance, 'MEMORY_HIT');
  assert.deepEqual(refreshed.data, { version: 2 });
  assert.equal(upstreamCount, 2);
});

test('opens circuit breaker on Cloudflare 1015 / HTTP 429 and preserves stale fallback', async () => {
  let now = 1_000_000;
  let mode: 'ok' | '1015' = 'ok';
  let upstreamCount = 0;

  const shield = new RateLimitShield({
    nowFn: () => now,
    forceCooldownMs: 0,
    fetcher: async () => {
      upstreamCount++;
      if (mode === '1015') {
        return mockJsonResponse('error code: 1015', 429, { 'retry-after': '60' });
      }
      return mockJsonResponse({ events: [{ id: '1' }] });
    },
  });

  const okRes = await shield.fetchJson({
    key: 'sdb:4407',
    url: 'https://example.com/sdb',
    provider: 'thesportsdb',
    freshMs: 1_000,
    staleMs: 5_000,
  });
  assert.equal(okRes.provenance, 'LIVE_FRESH');

  // Advance past stale window so it tries upstream and hits 1015
  now += 10_000;
  mode = '1015';

  const fallbackRes = await shield.fetchJson({
    key: 'sdb:4407',
    url: 'https://example.com/sdb',
    provider: 'thesportsdb',
    freshMs: 1_000,
    staleMs: 5_000,
  });
  assert.equal(fallbackRes.provenance, 'STALE_FALLBACK');
  assert.equal(fallbackRes.status, 'RATE_LIMITED');
  assert.deepEqual(fallbackRes.data, { events: [{ id: '1' }] });

  // Subsequent call while circuit is open MUST NOT hit upstream
  const callsBefore = upstreamCount;
  const blockedRes = await shield.fetchJson({
    key: 'sdb:4407',
    url: 'https://example.com/sdb',
    provider: 'thesportsdb',
    freshMs: 1_000,
    staleMs: 5_000,
  });
  assert.equal(upstreamCount, callsBefore);
  assert.equal(blockedRes.status, 'RATE_LIMITED');

  const diag = shield.getDiagnostics();
  const sdb = diag.providers.find((p) => p.provider === 'thesportsdb')!;
  assert.equal(sdb.rateLimitEvents, 1);
  assert.ok(sdb.circuitOpenUntil !== null && sdb.circuitOpenUntil > now);
});
