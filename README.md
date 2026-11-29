# RaceDash
<img src="1C842839-FDF0-432C-B82A-2082F9FF34E2.png" alt="RaceDash screenshot" width="1000" />

# Motorsport Dashboard

A standalone, zero-dependency dark-mode motorsport telemetry and race-schedule dashboard powered by **TheSportsDB v1 API**. Built in a single `index.html` file with a carbon-fiber obsidian aesthetic, interactive series switching, real-time SVG telemetry gauges, an HTML5 Canvas speed/throttle plotter, and custom SVG circuit outlines.

---

## Features

- **Multi-Series Switcher**: Switch between **Formula 1**, **Formula E**, **FIA WEC**, **MotoGP**, **NASCAR**, **INDYCAR**, and additional leagues under **More**.
- **TheSportsDB v1 API Integration (`SportsDBService`)**: Automatically fetches live schedules, past race results, championship standings, and league metadata upon load and series change.
- **Resilient Fallback Engine**: Seamlessly falls back to structured motorsport datasets if an API request fails, hits rate limits, or returns incomplete fields for a given series.
- **Live Telemetry & Canvas Plotter**: Real-time animated SVG gauges for **Speed (`km/h`)**, **Throttle (`%`)**, and **Brake (`%`)**, paired with a scrolling HTML5 Canvas dual-line telemetry chart.
- **Grand Prix Hero & Calendar**: Displays the active/next Grand Prix with a live countdown timer, lap counter, custom SVG circuit track maps, and key circuit metadata.
- **Raw API Payload Inspector**: Built-in **Settings** view to inspect the live JSON responses returned by TheSportsDB for the selected league.

---

## TheSportsDB API Hooks

The dashboard queries the public `v1` JSON endpoints on `https://www.thesportsdb.com/api/v1/json/{API_KEY}/`:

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

## Getting Started

1. **Clone or download** the repository containing `index.html`.
2. **Run locally** using any static HTTP server (recommended over opening via `file://` to avoid browser CORS restrictions):
   ```bash
   npx serve .
   # or with Python
   python3 -m http.server 8080
   ```
3. Open `http://localhost:8080` in your browser.

---

## Configuration & API Keys

By default, `index.html` uses TheSportsDB's free public test key (`3`). To use a Patreon/Supporter API key for higher rate limits and expanded endpoints, update the `API_KEY` constant inside the `SportsDBService` object in `index.html`:

```javascript
const SportsDBService = {
  API_KEY: '3', // Replace with your supporter API key
  BASE_URL: '[https://www.thesportsdb.com/api/v1/json](https://www.thesportsdb.com/api/v1/json)'
};
```

---

## Data Transparency

- **Schedules, Results & League Info**: Fetched live from TheSportsDB v1 API, with automatic fallback to local mock data when endpoints return empty or rate-limited responses.
- **Live Car Telemetry**: Speed, throttle, brake percentages, and the scrolling telemetry graph are simulated client-side for visual demonstration, as TheSportsDB free tier does not provide live car telemetry streams.
