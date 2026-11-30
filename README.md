# RaceDash

A standalone, zero-dependency dark-mode motorsport telemetry and race-schedule dashboard ready for **GitHub Pages**, engineered with a **Client-Side Rate-Limit Shield** (`ShieldedMotorsportService`) integrating **Jolpica-F1**, **OpenF1**, **ESPN Public Racing CDN**, **OpenWEC**, **Wikipedia Motorsport CORS Feeds**, and **TheSportsDB v1**.

---

## What Changed for Rate Limits & Free Tiers

1. **Keyless ESPN Primary Routing (F1, INDYCAR, NASCAR)**:
   - Routes INDYCAR (`4373`) and NASCAR Cup (`4393`) schedules, classifications, and standings through keyless CORS-enabled ESPN Core endpoints (`sports.core.api.espn.com`), eliminating TheSportsDB free-tier truncation and Cloudflare `1015` blocks.
   - Uses ESPN Core F1 standings as an automatic fallback for Formula 1 (`4370`).
2. **Full Multi-Round Schedules & Standings for FIA WEC, MotoGP™, and Formula E**:
   - **FIA WEC (`4413`)**: Routes through the keyless CORS-enabled **OpenWEC API** (`api.openwec.com`) + Wikipedia FIA WEC championship tables for all 8 rounds, Drivers' & Manufacturers' points, and per-venue race classifications.
   - **MotoGP™ (`4407`)**: Loads full multi-season Grand Prix schedules (2026 & 2027), Riders' & Constructors' standings, and per-round classifications via Wikipedia CORS feeds (and MotoGP Pulselive in the full-stack server build).
   - **Formula E (`4371`)**: Loads full Season 12 & Season 13 E-Prix schedules, Drivers' & Teams' standings, and per-round classifications (plus official FIA Formula E `.ics` calendar feeds in the full-stack server build).
3. **Replaced Permanently Disabled TheSportsDB Key (`3` -> `123`)**:
   - TheSportsDB permanently disabled its old `'3'` test key; RaceDash now uses `'123'` by default and supplements remaining SportsDB leagues with race-filtered season schedules (`eventsseason.php`), plus an optional Supporter Key field right inside **Settings -> API Rate-Limit Shield** (saved in `localStorage`).
4. **Persistent `localStorage` SWR Cache + Singleflight Coalescing**:
   - Schedules & league metadata stay fresh for **6–24 hours** (stale fallback up to **7 days**).
   - Standings & race results stay fresh for **15 minutes** (stale fallback up to **3 days**).
   - OpenF1 telemetry stays fresh for **60 seconds** and filters to active racing samples.
   - Switching tabs or reloading serves cached data immediately without re-firing upstream bursts.
5. **Per-Driver Sector Timing (OpenF1)**:
   - Displays per-driver Sector 1, Sector 2, Sector 3 splits, lap durations, gap to session best, speed trap (`km/h`), and laps completed in the **Timing** view with a **Best Sectors / Latest Lap** toggle and purple/green sector highlights.
6. **Real-Only Upstream Data (No Demo Placeholders)**:
   - Eliminates hardcoded demo standings, schedules, and synthetic random telemetry. Countdowns, race laps, fastest laps, and empty-state notices reflect only live or cached upstream API responses.
7. **Per-Venue Race Results & Linked Overview Drill-Downs**:
   - Every race entry across the Hero card, **Upcoming Races**, **Race Calendar**, **Events**, and **Calendar** views links directly to **Results** scoped to that specific venue/round via live shielded lookups (Jolpica, ESPN Core, OpenWEC, MotoGP/Formula E classifications, and TheSportsDB).
   - Every front-page Overview card links directly to its dedicated detail view (**Standings** preserving Drivers/Constructors mode, **Timing**, **Telemetry**, **Calendar**, **Events**, **Results**, and **API Inspector**).
8. **Per-Provider Paced Queues & `1015` / `429` Circuit Breakers**:
   - Serializes requests per provider (`1.5s` spacing for TheSportsDB, `600ms` for OpenF1, `500ms` for Wikipedia, `400ms` for Jolpica, `200ms` for OpenWEC, `120ms` for ESPN) and automatically pauses calls on `429` / `1015` while preserving last-known-good cached data.

---

## Files to Upload to Your GitHub Repository (`K4U51/RaceDash`)

Upload the contents of this `github-pages/` folder to the root of your repository:

- `index.html` — Standalone single-file dashboard
- `README.md` — Updated documentation
- `assets/hero-f1.jpg` — Formula 1 night circuit hero backdrop
- `assets/hero-track.jpg` — Multi-series night circuit hero backdrop

Then in **GitHub Repository Settings -> Pages**, set **Deploy from a branch** -> `main` / `/ (root)`.
