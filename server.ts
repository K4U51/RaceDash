import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  getAllMotorsportLeagues,
  getF1Telemetry,
  getSeriesBundle,
  getVenueRaceResults,
  shield,
  warmPrimarySeries,
} from './src/server/providers';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json());

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, uptime: process.uptime() });
  });

  // Aggregated series endpoint: replaces 4-6 client-side calls with 1 shielded call
  app.get('/api/series/:leagueId', async (req, res) => {
    const leagueId = String(req.params.leagueId || '4370').replace(/[^0-9]/g, '') || '4370';
    const force = req.query.force === '1' || req.query.force === 'true';
    shield.recordClientRequest();

    try {
      const bundle = await getSeriesBundle(leagueId, force);
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
      res.json(bundle);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Series aggregation error';
      res.status(500).json({ error: msg });
    }
  });

  // Per-venue / per-round race classification endpoint
  app.get('/api/race-results/:leagueId', async (req, res) => {
    const leagueId = String(req.params.leagueId || '4370').replace(/[^0-9]/g, '') || '4370';
    const force = req.query.force === '1' || req.query.force === 'true';
    shield.recordClientRequest();

    try {
      const snapshot = await getVenueRaceResults(
        leagueId,
        {
          round: typeof req.query.round === 'string' ? req.query.round : undefined,
          eventRef: typeof req.query.eventRef === 'string' ? req.query.eventRef : undefined,
          idEvent: typeof req.query.idEvent === 'string' ? req.query.idEvent : undefined,
          venue: typeof req.query.venue === 'string' ? req.query.venue : undefined,
          title: typeof req.query.title === 'string' ? req.query.title : undefined,
          date: typeof req.query.date === 'string' ? req.query.date : undefined,
        },
        force
      );
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
      res.json(snapshot);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Venue results fetch error';
      res.status(500).json({ error: msg });
    }
  });

  // Cached & sliced OpenF1 telemetry endpoint
  app.get('/api/telemetry/f1', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    shield.recordClientRequest();

    try {
      const telemetry = await getF1Telemetry(force);
      res.json(telemetry);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Telemetry fetch error';
      res.status(500).json({ error: msg });
    }
  });

  // Cached motorsport leagues discovery endpoint
  app.get('/api/leagues', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    shield.recordClientRequest();

    try {
      const leagues = await getAllMotorsportLeagues(force);
      res.json(leagues);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'League directory error';
      res.status(500).json({ error: msg });
    }
  });

  // Rate-limit shield & cache diagnostics endpoint
  app.get('/api/diagnostics', (_req, res) => {
    res.json(shield.getDiagnostics());
  });

  // Cache reset endpoint for diagnostics testing
  app.post('/api/cache/reset', (_req, res) => {
    const cleared = shield.clearCache();
    res.json({ cleared });
  });

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !hmrDisabled,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[RaceDash] Server listening on http://0.0.0.0:${PORT}`);
    // Gently pre-warm keyless primary series after startup without blocking bind
    setTimeout(() => {
      void warmPrimarySeries();
    }, 800);
  });
}

startServer().catch((err) => {
  console.error('[RaceDash] Fatal server startup error:', err);
  process.exit(1);
});
