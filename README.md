RaceDash
<img src="1C842839-FDF0-432C-B82A-2082F9FF34E2.png" alt="RaceDash screenshot" width="1000" />
Motorsport Dashboard
A standalone, zero-dependency dark-mode motorsport telemetry and race-schedule dashboard powered by Jolpica-F1, OpenF1, and TheSportsDB v1. Built in a single ⁠index.html⁠ file with a carbon-fiber obsidian aesthetic, interactive series switching, real-time SVG telemetry gauges, an HTML5 Canvas speed/throttle plotter, custom SVG circuit outlines, and a live UTC clock.
Features
￼ Multi-Series Switcher: Switch between Formula 1, Formula E, FIA WEC, MotoGP, NASCAR, INDYCAR, and additional leagues under More (including WRC, World Superbikes, and DTM, plus a one-click Sync All Motorsport Leagues action).
￼ Multi-API Data Pipeline (⁠MultiMotorsportService⁠): Combines Jolpica-F1 for current F1 standings, schedule, and latest results; OpenF1 for F1 ⁠car_data⁠ telemetry samples; and TheSportsDB v1 for multi-series schedules, results, standings, and league metadata.
￼ Drivers & Constructors Standings Toggle: Switch the championship standings card directly between Drivers and Constructors views.
￼ Resilient Fallback Engine: Automatically falls back to structured series datasets and client-side pit-wall telemetry simulation if an endpoint times out, hits rate limits, or returns empty data.
￼ Live Telemetry & Canvas Plotter: Real-time animated SVG gauges for Speed (⁠km/h⁠), Throttle (⁠%⁠), and Brake (⁠%⁠), paired with a scrolling HTML5 Canvas dual-line chart plotting speed and throttle.
￼ Grand Prix Hero, Calendar & Key Info: Displays the featured event with a live countdown timer, lap counter, horizontal scrollable circuit calendar strip with custom SVG track maps, and circuit/session metadata.
￼ Multi-API Hook Inspector: Built-in Settings view (⁠api-inspector⁠) showing active pipeline status and live JSON responses/fallback states captured during the session.
API Hooks
Jolpica-F1 (⁠https://api.jolpi.ca/ergast/f1⁠)
Used for Formula 1 (⁠4370⁠):
￼ ⁠/current/driverStandings.json⁠ — Current F1 driver standings
￼ ⁠/current/constructorStandings.json⁠ — Current F1 constructor standings
￼ ⁠/current.json⁠ — Current season race schedule
￼ ⁠/current/last/results.json⁠ — Most recent completed race classification
OpenF1 (⁠https://api.openf1.org/v1⁠)
Used for Formula 1 (⁠4370⁠) telemetry:
￼ ⁠/car_data?session_key=latest&driver_number=1&speed>=110⁠ — Car telemetry samples (⁠speed⁠, ⁠throttle⁠, ⁠brake⁠) queued into the gauges and canvas plotter
TheSportsDB v1 (⁠https://www.thesportsdb.com/api/v1/json/{API_KEY}/⁠)
Used across series tabs, the More menu, and F1 league metadata:
￼ ⁠eventsnextleague.php?id={leagueId}⁠ — Upcoming events for the selected league
￼ ⁠eventspastleague.php?id={leagueId}⁠ — Past events and results for the selected league
￼ ⁠lookuptable.php?l={leagueId}⁠ — League standings table
￼ ⁠lookupleague.php?id={leagueId}⁠ — League metadata and branding
￼ ⁠search_all_leagues.php?s=Motorsport⁠ — Discovers additional motorsport leagues
Supported League IDs
Series
League ID
Primary Data Sources
Formula 1
4370
Jolpica-F1, OpenF1, TheSportsDB
Formula E
4371
TheSportsDB + Series Fallback
FIA WEC
4413
TheSportsDB + Series Fallback
MotoGP
4407
TheSportsDB + Series Fallback
NASCAR Cup Series
4393
TheSportsDB + Series Fallback
INDYCAR Series
4373
TheSportsDB + Series Fallback

Getting Started
Configuration & API Keys
By default, ⁠index.html⁠ instantiates ⁠MultiMotorsportService('3')⁠ using TheSportsDB's free public test key (⁠3⁠). To use a supporter API key, update the constructor argument where ⁠apiHub⁠ is initialized:
Data Transparency
￼ Formula 1 Data: Standings, schedules, and recent race results are pulled from Jolpica-F1 and TheSportsDB, with OpenF1 ⁠car_data⁠ telemetry streamed when available.
￼ Multi-Series Data: Schedules, standings, and past events are queried from TheSportsDB v1, falling back to built-in series data when responses are empty or unavailable.
￼ Simulated Telemetry & Counters: When OpenF1 samples are unavailable or when viewing non-F1 series, speed, throttle, brake values, and the scrolling graph use client-side simulation, and race countdown/lap counters run client-side for display.
