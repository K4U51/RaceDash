# RaceDash
https://k4u51.github.io/RaceDash/
<img src="1C842839-FDF0-432C-B82A-2082F9FF34E2.png" alt="RaceDash screenshot" width="1000" />

# Motorsport Dashboard

A standalone, zero-dependency dark-mode motorsport telemetry and race-schedule dashboard powered by **MultiMotorsportService** (`index_2.html`), integrating **Jolpica-F1**, **OpenF1**, and **TheSportsDB v1 API**. Built with a carbon-fiber obsidian aesthetic, interactive series switching, a **Drivers / Constructors** standings toggle, real-time SVG telemetry gauges, an HTML5 Canvas speed/throttle plotter, custom SVG circuit outlines, and a **Multi-API Hook Inspector**.

---

## Features

- **Multi-Series Switcher**: Switch between **Formula 1**, **Formula E**, **FIA WEC**, **MotoGP**, **NASCAR**, **INDYCAR**, and additional leagues under **More**.
- **Multi-Source Telemetry & Race Engine (`MultiMotorsportService`)**: Combines **Jolpica-F1**, **OpenF1**, and **TheSportsDB** endpoints to fetch live schedules, past race results, championship standings, telemetry streams, and league metadata upon load and series change.
- **Drivers / Constructors Standings Toggle**: Switch championship tables between Drivers and Constructors views where supported.
- **Resilient Fallback Engine**: Seamlessly falls back to structured motorsport datasets if an API request fails, hits rate limits, or returns incomplete fields for a given series.
- **Live Telemetry & Canvas Plotter**: Real-time animated SVG gauges for **Speed (`km/h`)**, **Throttle (`%`)**, and **Brake (`%`)**, paired with a scrolling HTML5 Canvas dual-line telemetry chart.
- **Grand Prix Hero & Calendar**: Displays the active/next Grand Prix with a live countdown timer, lap counter, custom SVG circuit track maps, and key circuit metadata.
- **Multi-API Hook Inspector**: Built-in **Settings** view to inspect live responses and hook statuses across integrated APIs (`Jolpica-F1`, `OpenF1`, and `TheSportsDB`) for the selected league.

---

## API Hooks

### Jolpica-F1 & OpenF1
Used alongside series data for Formula 1 schedules, session/telemetry data, results, and driver/constructor championship standings.

### TheSportsDB v1 API
Queries public `v1` JSON endpoints on `https://www.thesportsdb.com/api/v1/json/{API_KEY}/`:

| Endpoint | Purpose |
| :--- | :--- |
| `eventsnextleague.php?id={leagueId}` | Fetches upcoming race weekends and session dates |
| `eventspastleague.php?id={leagueId}` | Fetches completed race results and finishing orders |
| `lookuptable.php?l={leagueId}` | Retrieves driver/team championship standings |
| `lookupleague.php?id={leagueId}` | Loads league branding, description, and metadata |
| `search_all_leagues.php?s=Motorsport` | Populates additional motorsport series in the **More** menu |

### Supported League IDs

| Series | League ID |
| :--- | :--- |
| Formula 1 | `4370` |
| Formula E | `4371` |
| FIA WEC | `4413` |
| MotoGP | `4407` |
| NASCAR Cup Series | `4393` |
| INDYCAR Series | `4373` |

---

## Data Availability by Series

Live data availability varies across series and upstream endpoints (`Jolpica-F1`, `OpenF1`, and `TheSportsDB` free tier). Where live upstream fields are missing, delayed, or unsupported, the dashboard falls back to local structured/mock data or client-side simulation.

- **Formula 1 (`4370`)**:
  - *Not Available Live*: High-frequency live on-board telemetry streams outside active sessions/replay windows, real-time pit-wall radio/strategy feeds, live track-limit/steward telemetry flags, and full historical data when upstream endpoints are rate-limited or empty.
- **Formula E (`4371`)**:
  - *Not Available Live*: Live car telemetry (`speed`, `throttle`, `brake`), real-time Attack Mode / energy deployment feeds, live lap-by-lap timing streams, and consistent official standings/results via free public endpoints.
- **FIA WEC (`4413`)**:
  - *Not Available Live*: Live multi-class car telemetry (`speed`, `throttle`, `brake`), real-time stint/energy/pit-stop telemetry streams, live timing loops, and complete multi-class standings or full endurance results on free tier endpoints.
- **MotoGP (`4407`)**:
  - *Not Available Live*: Live rider/bike telemetry (`speed`, `throttle`, `brake`, lean/tire data), real-time sector timing streams, and reliable live standings/results when TheSportsDB returns incomplete or empty motorsport payloads.
- **NASCAR Cup Series (`4393`)**:
  - *Not Available Live*: Live car telemetry (`speed`, `throttle`, `brake`), real-time stage/pit/caution telemetry feeds, and complete live standings/results when public endpoints are sparse or rate-limited.
- **INDYCAR Series (`4373`)**:
  - *Not Available Live*: Live car telemetry (`speed`, `throttle`, `brake`), real-time push-to-pass/fuel/pit telemetry feeds, and consistent live standings/results when public endpoints lack current data.
- **Additional Series (`More` menu / `search_all_leagues.php?s=Motorsport`)**:
  - *Not Available Live*: Live car/bike telemetry streams, real-time timing feeds, and standardized standings/results/circuit outlines for leagues whose upstream API records are incomplete or unmapped.

---

## Getting Started

1. **Clone or download** the repository containing `index_2.html` (and any supporting files).
2. **Run locally** using any static HTTP server (recommended over opening via `file://` to avoid browser CORS restrictions):
   ```bash
   npx serve .
   # or with Python
   python3 -m http.server 8080

## Configuration & API Keys
By default, TheSportsDB queries in the app use the public test key (3). To use a Patreon/Supporter API key for higher rate limits and expanded endpoints, update the SportsDB API key configuration inside MultiMotorsportService in index_2.html:

```
const MultiMotorsportService = {
  SPORTSDB_API_KEY: '3', // Replace with your supporter API key
  SPORTSDB_BASE_URL: '[https://www.thesportsdb.com/api/v1/json](https://www.thesportsdb.com/api/v1/json)'
};
```

## Data Transparency
1. Schedules, Results & Standings: Fetched live from integrated motorsport APIs (Jolpica-F1, OpenF1, and TheSportsDB), with automatic fallback to local mock data when endpoints return empty, rate-limited, or error responses.
2. Live Car Telemetry: Speed, throttle, brake percentages, and the scrolling telemetry graph draw from available telemetry feeds or simulate client-side for visual demonstration when live stream data is unavailable.
