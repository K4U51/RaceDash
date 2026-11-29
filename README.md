# RaceDash
<img src="1C842839-FDF0-432C-B82A-2082F9FF34E2.png" alt="RaceDash screenshot" width="1000" />

# Motorsport Dashboard — Live Telemetry & TheSportsDB Hub
A high-contrast, dark-mode motorsport command center and live telemetry dashboard built as a single-file web application (⁠index.html⁠). It integrates TheSportsDB v1 API hooks for real-time schedule, results, standings, and league metadata across major racing series, paired with a real-time HTML5 Canvas & SVG telemetry engine.

Key Features
￼ Multi-Series Switcher: Instant switching between Formula 1, Formula E, FIA WEC, MotoGP, NASCAR, INDYCAR, plus additional series (WRC, World Superbikes, DTM) via the top navigation bar.
￼ TheSportsDB v1 API Integration (⁠SportsDBService⁠):
￼ Automatically queries live schedule, past results, championship tables, and league metadata upon series selection.
￼ Includes a resilient Hybrid Fallback Architecture so widgets remain populated with structured motorsport data even if an API endpoint is rate-limited or returns incomplete fields on the free tier.
￼ Built-in API & Payload Inspector: Accessible via Settings & API in the sidebar to inspect live endpoint statuses, active league IDs, and raw JSON payloads returned by TheSportsDB.
￼ Real-Time Telemetry Engine:
￼ Animated SVG circular gauges for Speed (⁠km/h⁠), Throttle (⁠%⁠), and Brake (⁠%⁠).
￼ High-DPI HTML5 ⁠<canvas>⁠ dual-line telemetry plotter tracking speed and throttle traces in real time.
￼ Bento Grid Layout:
￼ Grand Prix Hero Banner: Live race badge, country flag, circuit subtitle, live countdown timer, and lap counter.
￼ Championship Standings: Interactive toggle between Drivers and Constructors / Power Units.
￼ Upcoming Races & Latest Results: Schedule cards with status pills and podium/top-5 classification times.
￼ Season Race Calendar: Horizontal scrollable strip featuring custom SVG circuit track outlines.

TheSportsDB API Hooks Used
The application wraps TheSportsDB v1 JSON endpoints (⁠https://www.thesportsdb.com/api/v1/json/3/...⁠) inside the ⁠SportsDBService⁠ class:
Hook Method
Endpoint
Purpose
fetchUpcomingEvents(leagueId)
eventsnextleague.php?id={leagueId}
Populates the Hero Banner event and Upcoming Races widget.
fetchPastEvents(leagueId)
eventspastleague.php?id={leagueId}
Populates the Latest Results subtitle and completed event history.
fetchStandings(leagueId, season)
lookuptable.php?l={leagueId}&s={season}
Fetches championship standings rows for the active series.
fetchLeagueDetails(leagueId)
lookupleague.php?id={leagueId}
Retrieves official league naming and metadata.
fetchAllMotorsportLeagues()
search_all_leagues.php?s=Motorsport
Discovers all motorsport leagues indexed on TheSportsDB.

Supported Default League IDs
￼ ⁠4370⁠ — Formula 1
￼ ⁠4371⁠ — Formula E
￼ ⁠4413⁠ — FIA World Endurance Championship (WEC)
￼ ⁠4407⁠ — MotoGP
￼ ⁠4393⁠ — NASCAR Cup Series
￼ ⁠4373⁠ — INDYCAR Series
￼ ⁠4372⁠ — World Rally Championship (WRC)
￼ ⁠4409⁠ — World Superbikes
￼ ⁠4484⁠ — DTM

Tech Stack
￼ HTML5 & Vanilla JavaScript (ES6+): Zero build steps, zero bundlers—runs directly in any modern browser.
￼ Tailwind CSS (CDN): Custom obsidian/carbon-fiber color palette, responsive Bento Grid layout, and utility styling.
￼ SVG & HTML5 Canvas: Hardware-accelerated telemetry line charts, radial gauges, and custom track layouts.
￼ Google Fonts & FontAwesome: ⁠Rajdhani⁠ display typography paired with ⁠Inter⁠ UI typography.

Getting Started
Option 1: Open Directly
1. Clone or download the repository containing ⁠index.html⁠.
2. Double-click ⁠index.html⁠ to open it in Chrome, Firefox, Edge, or Safari.
Option 2: Run via Local Development Server (Recommended)
Running a local HTTP server prevents any browser ⁠file://⁠ origin restrictions when fetching external APIs:
Then visit ⁠http://localhost:8080⁠ in your browser.

Using a Custom TheSportsDB API Key
By default, ⁠index.html⁠ uses TheSportsDB's public free tier key (⁠'3'⁠). To use your own Patreon/Supporter API key for higher rate limits and deeper standings/event data, update the instantiation in ⁠index.html⁠:

Data Transparency Note
￼ Live API Data: Schedule events, past event metadata, and league details are fetched live from TheSportsDB v1 endpoints on load and series switch.
￼ Hybrid Fallback Data: Because TheSportsDB's free tier (⁠key: 3⁠) caps table results and does not provide granular motorsport lap-by-lap classification times, structured fallback datasets are merged automatically when fields are unavailable.
￼ Telemetry Stream: The live ⁠Speed⁠, ⁠Throttle⁠, and ⁠Brake⁠ gauges and canvas chart run a local 60Hz-style simulation loop in the browser for visual telemetry demonstration.
