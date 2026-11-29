# RaceDash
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

## Getting Started

1. **Clone or download** the repository containing `index_2.html` (and any supporting files).
2. **Run locally** using any static HTTP server (recommended over opening via `file://` to avoid browser CORS restrictions):
   ```bash
   npx serve .
   # or with Python
   python3 -m http.server 8080
