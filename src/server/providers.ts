import path from 'node:path';
import { getSeedConfigForLeague } from '../data/seedSeries';
import type {
  ApiEventRecord,
  CalendarTrackItem,
  F1HeadToHeadComparison,
  F1WeekendContext,
  FeaturedEvent,
  HookTraceRecord,
  PastVenueTelemetry,
  ProviderId,
  RaceResultEntry,
  SectorTimingSnapshot,
  SeriesBundle,
  StandingEntry,
  TeamResultEntry,
  TelemetryHighlight,
  TelemetrySample,
  UpcomingRace,
  VenueRaceResultSnapshot,
  VenueSelection,
} from '../types/motorsport';
import { formatMonthDay, getTeamStyle, guessCountryCode } from '../utils/formatters';
import {
  buildDriverLapCompareMetrics,
  buildF1WeekendContext,
  type OpenF1PitRaw,
  type OpenF1RaceControlRaw,
  type OpenF1StintRaw,
  type OpenF1WeatherRaw,
} from '../utils/f1Insights';
import {
  buildSectorTimingSnapshot,
  formatLapDuration,
  formatLastSessionHint,
  isOpenF1SessionLive,
  type OpenF1DriverRaw,
  type OpenF1LapRaw,
  type OpenF1SessionRaw,
} from '../utils/sectorTiming';
import {
  extractImsaConstructorsStandings,
  extractImsaDriversStandings,
  extractImsaVenueClassification,
  extractWecMultiClassStandings,
  extractWikiCalendarEvents,
  extractWikiRoundReport,
  extractWikiStandings,
  extractWikiVenueResults,
  filterRaceEventsOnly,
  formatSecondsClock,
  isValidNumericId,
  isValidUuid,
  parseFormulaEIcs,
  parseMotoGpPulseliveClassification,
  parseMotoGpPulseliveStandings,
  parseOpenWecResults,
  parseWikipediaTables,
} from '../utils/multiSeriesParsers';
import {
  aggregateTeamResultsFromRows,
  downsampleTelemetrySamples,
  extractEspnEventId,
  isAllowedEspnRef,
  isUpcomingRaceDate,
  matchOpenF1HistoricalSession,
  parseJolpicaRaceResults,
  selectFastestCleanLapWindow,
} from '../utils/venueResults';
import { RateLimitShield, type FetchResult } from './rateLimitShield';

const SPORTSDB_KEY = (process.env.SPORTSDB_API_KEY || '123').trim() || '123';
const SPORTSDB_BASE = `https://www.thesportsdb.com/api/v1/json/${SPORTSDB_KEY}`;
const JOLPICA_BASE = 'https://api.jolpi.ca/ergast/f1';
const OPENF1_BASE = 'https://api.openf1.org/v1';
const ESPN_SITE_BASE = 'https://site.api.espn.com/apis/site/v2/sports/racing';
const ESPN_V2_BASE = 'https://site.api.espn.com/apis/v2/sports/racing';

const TTL = {
  SCHEDULE_FRESH: 6 * 60 * 60 * 1000, // 6 hours
  SCHEDULE_STALE: 7 * 24 * 60 * 60 * 1000, // 7 days
  STANDINGS_FRESH: 15 * 60 * 1000, // 15 minutes
  STANDINGS_STALE: 3 * 24 * 60 * 60 * 1000, // 3 days
  TELEMETRY_FRESH: 60 * 1000, // 60 seconds
  TELEMETRY_STALE: 24 * 60 * 60 * 1000, // 24 hours
  LEAGUES_FRESH: 24 * 60 * 60 * 1000, // 24 hours
  LEAGUES_STALE: 7 * 24 * 60 * 60 * 1000, // 7 days
};

export const shield = new RateLimitShield({
  persistPath: path.resolve(process.cwd(), '.cache/racedash-store.json'),
  sportsDbKeyMode: SPORTSDB_KEY === '123' ? 'public-test-123' : 'custom-supporter',
});

const ESPN_SLUG_BY_LEAGUE: Record<string, string> = {
  '4370': 'f1',
  '4373': 'irl',
  '4393': 'nascar-premier',
};

const SVG_ROTATION: CalendarTrackItem['svg'][] = [
  'jeddah',
  'miami',
  'imola',
  'monaco',
  'montreal',
  'suzuka',
];

function toHook(
  hookName: string,
  provider: ProviderId,
  res: FetchResult<unknown>
): HookTraceRecord {
  return {
    hookName,
    provider,
    provenance: res.provenance,
    status: res.status,
    ageMs: res.ageMs,
    ttlMs: res.ttlMs,
    httpStatus: res.httpStatus,
    error: res.error,
  };
}

function parseEspnStandings(raw: any): { drivers: StandingEntry[]; constructors: StandingEntry[] } {
  const children: any[] = Array.isArray(raw?.children) ? raw.children : [];
  const drivers: StandingEntry[] = [];
  const constructors: StandingEntry[] = [];

  for (const child of children) {
    const name = String(child?.name || '').toLowerCase();
    const entries: any[] = Array.isArray(child?.standings?.entries) ? child.standings.entries : [];
    const isConstructor = name.includes('constructor') || name.includes('manufacturer');

    const mapped: StandingEntry[] = entries.slice(0, 15).map((entry, idx) => {
      const stats: any[] = Array.isArray(entry?.stats) ? entry.stats : [];
      const rankStat = stats.find((s) => s.name === 'rank' || s.type === 'rank');
      const ptsStat = stats.find(
        (s) => s.name === 'championshipPts' || s.name === 'points' || s.type === 'points'
      );

      if (isConstructor || entry?.team) {
        const teamName = entry?.team?.displayName || entry?.team?.name || 'Constructor';
        const style = getTeamStyle(teamName);
        return {
          pos: Number(rankStat?.value) || idx + 1,
          name: teamName,
          team: entry?.team?.abbreviation || 'Constructor',
          color: entry?.team?.color ? `#${entry.team.color.replace('#', '')}` : style.color,
          badge: style.badge,
          pts: Number(ptsStat?.value) || 0,
        };
      }

      const athlete = entry?.athlete || {};
      const fullName = athlete.shortName || athlete.displayName || athlete.name || `Driver ${idx + 1}`;
      const teamLabel = athlete.team?.displayName || athlete.flag?.alt || 'Series Entry';
      const style = getTeamStyle(teamLabel);
      const fallbackPalette = ['#e10600', '#FF8000', '#38bdf8', '#22c55e', '#facc15', '#a855f7'];
      const accentColor =
        style.color !== '#9ca3af' ? style.color : fallbackPalette[idx % fallbackPalette.length];

      return {
        pos: Number(rankStat?.value) || idx + 1,
        name: fullName,
        team: teamLabel,
        color: accentColor,
        badge: athlete.abbreviation || style.badge,
        pts: Number(ptsStat?.value) || 0,
      };
    });

    if (isConstructor) {
      constructors.push(...mapped);
    } else if (drivers.length === 0) {
      drivers.push(...mapped);
    }
  }

  return { drivers, constructors };
}

function parseEspnScoreboard(raw: any): {
  events: any[];
  calendar: any[];
  leagueName?: string;
} {
  return {
    events: Array.isArray(raw?.events) ? raw.events : [],
    calendar: Array.isArray(raw?.leagues?.[0]?.calendar) ? raw.leagues[0].calendar : [],
    leagueName: raw?.leagues?.[0]?.name,
  };
}

export async function getF1Telemetry(force = false): Promise<{
  samples: TelemetrySample[];
  sessionLabel: string;
  emptyReason: string;
  hook: HookTraceRecord;
}> {
  const sessionsRes = await shield.fetchJson<OpenF1SessionRaw[]>({
    key: 'openf1:sessions:latest',
    url: `${OPENF1_BASE}/sessions?session_key=latest`,
    provider: 'openf1',
    freshMs: TTL.STANDINGS_FRESH,
    staleMs: TTL.STANDINGS_STALE,
    timeoutMs: 7000,
    force,
  });

  const latestSession = Array.isArray(sessionsRes.data) ? sessionsRes.data[0] : null;
  if (!isOpenF1SessionLive(latestSession, Date.now())) {
    return {
      samples: [],
      sessionLabel: 'Off-Session',
      emptyReason:
        formatLastSessionHint(latestSession) ?? 'No live F1 session right now',
      hook: toHook('OpenF1:car_data(gated)', 'openf1', sessionsRes),
    };
  }

  const carRes = await shield.fetchJson<TelemetrySample[]>({
    key: 'openf1:car_data:latest:d1',
    url: `${OPENF1_BASE}/car_data?session_key=latest&driver_number=1&speed>=110`,
    provider: 'openf1',
    freshMs: TTL.TELEMETRY_FRESH,
    staleMs: TTL.TELEMETRY_STALE,
    timeoutMs: 6500,
    force,
    transform: (raw) => {
      if (!Array.isArray(raw)) return [];
      const activeRacing = raw.filter(
        (pt: any) => Number(pt?.speed) >= 150 && Number(pt?.throttle) > 15
      );
      const chosen = activeRacing.length >= 10 ? activeRacing.slice(-40) : raw.slice(-40);
      return chosen.map((pt: any) => ({
        speed: Math.round(Number(pt?.speed) || 0),
        throttle: Math.round(Number(pt?.throttle) ?? 0),
        brake: Math.round(Number(pt?.brake) ?? 0),
        rpm: Number(pt?.rpm) || undefined,
        n_gear: Number(pt?.n_gear) || undefined,
        date: pt?.date,
      }));
    },
  });

  const samples = Array.isArray(carRes.data) ? carRes.data : [];
  return {
    samples,
    sessionLabel: samples.length > 0 ? 'OpenF1 #1 Live' : 'OpenF1 Offline',
    emptyReason: 'Waiting for live OpenF1 telemetry packets...',
    hook: toHook('OpenF1:car_data', 'openf1', carRes),
  };
}

async function getF1SessionContextBundle(params: {
  sessionKey: number;
  sessionLabel: string;
  drivers: OpenF1DriverRaw[];
  laps: OpenF1LapRaw[];
  isLive: boolean;
  force?: boolean;
}): Promise<{ context: F1WeekendContext; hooks: HookTraceRecord[] }> {
  const { sessionKey, sessionLabel, drivers, laps, isLive, force = false } = params;
  const freshMs = isLive ? TTL.TELEMETRY_FRESH : TTL.SCHEDULE_FRESH;
  const staleMs = isLive ? TTL.TELEMETRY_STALE : TTL.SCHEDULE_STALE;

  const [stintsRes, pitRes, rcRes, weatherRes] = await Promise.all([
    shield.fetchJson<OpenF1StintRaw[]>({
      key: `openf1:stints:s${sessionKey}`,
      url: `${OPENF1_BASE}/stints?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs,
      staleMs,
      timeoutMs: 8000,
      force,
    }),
    shield.fetchJson<OpenF1PitRaw[]>({
      key: `openf1:pit:s${sessionKey}`,
      url: `${OPENF1_BASE}/pit?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs,
      staleMs,
      timeoutMs: 8000,
      force,
    }),
    shield.fetchJson<OpenF1RaceControlRaw[]>({
      key: `openf1:race_control:s${sessionKey}`,
      url: `${OPENF1_BASE}/race_control?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs,
      staleMs,
      timeoutMs: 8000,
      force,
    }),
    shield.fetchJson<OpenF1WeatherRaw[]>({
      key: `openf1:weather:s${sessionKey}`,
      url: `${OPENF1_BASE}/weather?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs,
      staleMs,
      timeoutMs: 8000,
      force,
    }),
  ]);

  const context = buildF1WeekendContext({
    sessionKey,
    sessionLabel,
    drivers,
    laps,
    rawStints: stintsRes.data,
    rawPitStops: pitRes.data,
    rawRaceControl: rcRes.data,
    rawWeather: weatherRes.data,
  });

  return {
    context,
    hooks: [
      toHook('OpenF1:stints', 'openf1', stintsRes),
      toHook('OpenF1:pit', 'openf1', pitRes),
      toHook('OpenF1:race_control', 'openf1', rcRes),
      toHook('OpenF1:weather', 'openf1', weatherRes),
    ],
  };
}

export async function getF1SectorTiming(force = false): Promise<{
  snapshot: SectorTimingSnapshot | null;
  weekendContext: F1WeekendContext | null;
  hooks: HookTraceRecord[];
}> {
  const [sessionsRes, driversRes, lapsRes] = await Promise.all([
    shield.fetchJson<OpenF1SessionRaw[]>({
      key: 'openf1:sessions:latest',
      url: `${OPENF1_BASE}/sessions?session_key=latest`,
      provider: 'openf1',
      freshMs: TTL.STANDINGS_FRESH,
      staleMs: TTL.STANDINGS_STALE,
      timeoutMs: 7000,
      force,
    }),
    shield.fetchJson<OpenF1DriverRaw[]>({
      key: 'openf1:drivers:latest',
      url: `${OPENF1_BASE}/drivers?session_key=latest`,
      provider: 'openf1',
      freshMs: TTL.STANDINGS_FRESH,
      staleMs: TTL.STANDINGS_STALE,
      timeoutMs: 7000,
      force,
      transform: (raw) =>
        Array.isArray(raw)
          ? raw.map((d: any) => ({
              driver_number: Number(d.driver_number),
              name_acronym: d.name_acronym,
              full_name: d.full_name,
              broadcast_name: d.broadcast_name,
              team_name: d.team_name,
              team_colour: d.team_colour,
            }))
          : [],
    }),
    shield.fetchJson<OpenF1LapRaw[]>({
      key: 'openf1:laps:latest:compact',
      url: `${OPENF1_BASE}/laps?session_key=latest`,
      provider: 'openf1',
      freshMs: TTL.STANDINGS_FRESH,
      staleMs: TTL.STANDINGS_STALE,
      timeoutMs: 9000,
      force,
      transform: (raw) =>
        Array.isArray(raw)
          ? raw.map((l: any) => ({
              driver_number: Number(l.driver_number),
              lap_number: Number(l.lap_number),
              date_start: l.date_start ?? null,
              duration_sector_1: l.duration_sector_1 ?? null,
              duration_sector_2: l.duration_sector_2 ?? null,
              duration_sector_3: l.duration_sector_3 ?? null,
              lap_duration: l.lap_duration ?? null,
              i1_speed: l.i1_speed ?? null,
              i2_speed: l.i2_speed ?? null,
              st_speed: l.st_speed ?? null,
              is_pit_out_lap: Boolean(l.is_pit_out_lap),
            }))
          : [],
    }),
  ]);

  const sessions = sessionsRes.data ?? [];
  const drivers = driversRes.data ?? [];
  const laps = lapsRes.data ?? [];
  const snapshot = buildSectorTimingSnapshot(sessions, drivers, laps);

  const hooks: HookTraceRecord[] = [
    toHook('OpenF1:sessions', 'openf1', sessionsRes),
    toHook('OpenF1:drivers', 'openf1', driversRes),
    toHook('OpenF1:laps', 'openf1', lapsRes),
  ];

  let weekendContext: F1WeekendContext | null = null;
  const latestSession = sessions[0];
  if (latestSession?.session_key) {
    const label = `${latestSession.circuit_short_name || latestSession.location || 'Latest'} ${
      latestSession.session_name || latestSession.session_type || 'Session'
    }`.trim();
    const ctxRes = await getF1SessionContextBundle({
      sessionKey: latestSession.session_key,
      sessionLabel: label,
      drivers,
      laps,
      isLive: isOpenF1SessionLive(latestSession, Date.now()),
      force,
    });
    weekendContext = ctxRes.context;
    hooks.push(...ctxRes.hooks);
  }

  return {
    snapshot,
    weekendContext,
    hooks,
  };
}

export async function getF1HeadToHeadTelemetry(
  sessionKey: number,
  driverANum: number,
  driverBNum: number,
  force = false
): Promise<F1HeadToHeadComparison> {
  const [sessionsRes, driversRes, lapsRes] = await Promise.all([
    shield.fetchJson<OpenF1SessionRaw[]>({
      key: `openf1:session:s${sessionKey}`,
      url: `${OPENF1_BASE}/sessions?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 7000,
      force,
    }),
    shield.fetchJson<OpenF1DriverRaw[]>({
      key: `openf1:drivers:s${sessionKey}`,
      url: `${OPENF1_BASE}/drivers?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 8000,
      force,
      transform: (raw) =>
        Array.isArray(raw)
          ? raw.map((d: any) => ({
              driver_number: Number(d.driver_number),
              name_acronym: d.name_acronym,
              full_name: d.full_name,
              broadcast_name: d.broadcast_name,
              team_name: d.team_name,
              team_colour: d.team_colour,
            }))
          : [],
    }),
    shield.fetchJson<Array<OpenF1LapRaw & { date_start?: string | null }>>({
      key: `openf1:laps:s${sessionKey}`,
      url: `${OPENF1_BASE}/laps?session_key=${sessionKey}`,
      provider: 'openf1',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 10000,
      force,
      transform: (raw) =>
        Array.isArray(raw)
          ? raw.map((l: any) => ({
              driver_number: Number(l.driver_number),
              lap_number: Number(l.lap_number),
              date_start: l.date_start ?? null,
              duration_sector_1: l.duration_sector_1 ?? null,
              duration_sector_2: l.duration_sector_2 ?? null,
              duration_sector_3: l.duration_sector_3 ?? null,
              lap_duration: l.lap_duration ?? null,
              i1_speed: l.i1_speed ?? null,
              i2_speed: l.i2_speed ?? null,
              st_speed: l.st_speed ?? null,
              is_pit_out_lap: Boolean(l.is_pit_out_lap),
            }))
          : [],
    }),
  ]);

  const session = Array.isArray(sessionsRes.data) ? sessionsRes.data[0] : undefined;
  const sessionLabel = session
    ? `${session.circuit_short_name || session.location || 'F1'} ${session.session_name || 'Session'}`
    : `OpenF1 Session #${sessionKey}`;
  const drivers = driversRes.data ?? [];
  const laps = lapsRes.data ?? [];

  const winA = selectFastestCleanLapWindow(laps, driverANum);
  const winB = selectFastestCleanLapWindow(laps, driverBNum);

  const fetchDriverSamples = async (
    drvNum: number,
    win: ReturnType<typeof selectFastestCleanLapWindow>
  ): Promise<TelemetrySample[]> => {
    if (!win || win.driverNumber !== drvNum) return [];
    const carRes = await shield.fetchJson<TelemetrySample[]>({
      key: `openf1:cardata:s${sessionKey}:d${drvNum}:l${win.lapNumber}`,
      url: `${OPENF1_BASE}/car_data?session_key=${sessionKey}&driver_number=${drvNum}&date>=${encodeURIComponent(
        win.dateStartIso
      )}&date<=${encodeURIComponent(win.dateEndIso)}`,
      provider: 'openf1',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 9000,
      force,
      transform: (raw) => downsampleTelemetrySamples(Array.isArray(raw) ? raw : [], 48),
    });
    return Array.isArray(carRes.data) ? carRes.data : [];
  };

  const [samplesA, samplesB] = await Promise.all([
    fetchDriverSamples(driverANum, winA),
    fetchDriverSamples(driverBNum, winB),
  ]);

  return buildDriverLapCompareMetrics({
    sessionKey,
    sessionLabel,
    drivers,
    laps,
    driverANumber: driverANum,
    lapANumber: winA && winA.driverNumber === driverANum ? winA.lapNumber : null,
    samplesA,
    driverBNumber: driverBNum,
    lapBNumber: winB && winB.driverNumber === driverBNum ? winB.lapNumber : null,
    samplesB,
  });
}

export async function getF1HistoricalTelemetry(
  params: {
    dateIso?: string;
    title: string;
    circuitName: string;
    locality?: string;
    winnerDriverNumber?: string;
    winnerName?: string;
    fastestLapStr?: string;
  },
  force = false
): Promise<PastVenueTelemetry | undefined> {
  try {
    const targetYear =
      Number(params.dateIso?.slice(0, 4)) || new Date().getUTCFullYear();
    const raceSessionsRes = await shield.fetchJson<OpenF1SessionRaw[]>({
      key: `openf1:sessions:race:${targetYear}`,
      url: `${OPENF1_BASE}/sessions?year=${targetYear}&session_name=Race`,
      provider: 'openf1',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 8000,
      force,
    });

    const raceSessions = Array.isArray(raceSessionsRes.data) ? raceSessionsRes.data : [];
    const matched = matchOpenF1HistoricalSession(raceSessions, {
      dateIso: params.dateIso,
      title: params.title,
      circuitName: params.circuitName,
      locality: params.locality,
    });

    if (!matched?.session_key) {
      if (params.fastestLapStr) {
        return {
          available: false,
          sourceLabel: 'Jolpica-F1 Timing Summary',
          samples: [],
          highlights: [{ label: 'Fastest Race Lap', value: params.fastestLapStr }],
          note: `OpenF1 historical telemetry packets are not archived for ${params.circuitName} (${targetYear}).`,
        };
      }
      return undefined;
    }

    const sk = matched.session_key;
    const [driversRes, lapsRes] = await Promise.all([
      shield.fetchJson<OpenF1DriverRaw[]>({
        key: `openf1:drivers:s${sk}`,
        url: `${OPENF1_BASE}/drivers?session_key=${sk}`,
        provider: 'openf1',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 8000,
        force,
        transform: (raw) =>
          Array.isArray(raw)
            ? raw.map((d: any) => ({
                driver_number: Number(d.driver_number),
                name_acronym: d.name_acronym,
                full_name: d.full_name,
                broadcast_name: d.broadcast_name,
                team_name: d.team_name,
                team_colour: d.team_colour,
              }))
            : [],
      }),
      shield.fetchJson<OpenF1LapRaw[]>({
        key: `openf1:laps:s${sk}`,
        url: `${OPENF1_BASE}/laps?session_key=${sk}`,
        provider: 'openf1',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 10000,
        force,
        transform: (raw) =>
          Array.isArray(raw)
            ? raw.map((l: any) => ({
                driver_number: Number(l.driver_number),
                lap_number: Number(l.lap_number),
                date_start: l.date_start ?? null,
                duration_sector_1: l.duration_sector_1 ?? null,
                duration_sector_2: l.duration_sector_2 ?? null,
                duration_sector_3: l.duration_sector_3 ?? null,
                lap_duration: l.lap_duration ?? null,
                i1_speed: l.i1_speed ?? null,
                i2_speed: l.i2_speed ?? null,
                st_speed: l.st_speed ?? null,
                is_pit_out_lap: Boolean(l.is_pit_out_lap),
              }))
            : [],
      }),
    ]);

    const drivers = driversRes.data ?? [];
    const laps = (lapsRes.data ?? []) as Array<OpenF1LapRaw & { date_start?: string | null }>;
    const sectorSnapshot = buildSectorTimingSnapshot([matched], drivers, laps);

    const preferredNum =
      params.winnerDriverNumber && Number.isFinite(Number(params.winnerDriverNumber))
        ? Number(params.winnerDriverNumber)
        : sectorSnapshot?.rows?.[0]?.driverNumber;

    const lapWin = selectFastestCleanLapWindow(laps, preferredNum);
    let samples: TelemetrySample[] = [];
    let tracedDriverName = params.winnerName || '';
    let tracedTeamColor: string | undefined;

    if (lapWin) {
      const drvMeta = drivers.find((d) => Number(d.driver_number) === lapWin.driverNumber);
      if (drvMeta) {
        tracedDriverName = drvMeta.broadcast_name || drvMeta.full_name || `#${lapWin.driverNumber}`;
        tracedTeamColor = drvMeta.team_colour ? `#${drvMeta.team_colour.replace('#', '')}` : undefined;
      }

      const carRes = await shield.fetchJson<TelemetrySample[]>({
        key: `openf1:cardata:s${sk}:d${lapWin.driverNumber}:l${lapWin.lapNumber}`,
        url: `${OPENF1_BASE}/car_data?session_key=${sk}&driver_number=${lapWin.driverNumber}&date>=${encodeURIComponent(
          lapWin.dateStartIso
        )}&date<=${encodeURIComponent(lapWin.dateEndIso)}`,
        provider: 'openf1',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw) => downsampleTelemetrySamples(Array.isArray(raw) ? raw : [], 48),
      });
      samples = Array.isArray(carRes.data) ? carRes.data : [];
    }

    const highlights: TelemetryHighlight[] = [];
    if (lapWin) {
      highlights.push({
        label: 'Telemetry Trace Lap',
        value: `Lap ${lapWin.lapNumber} • ${formatLapDuration(lapWin.lapDuration)}`,
        detail: tracedDriverName || undefined,
      });
    } else if (params.fastestLapStr) {
      highlights.push({ label: 'Fastest Race Lap', value: params.fastestLapStr });
    }

    if (samples.length > 0) {
      const maxSpd = Math.max(...samples.map((s) => s.speed));
      const fullThrPct = Math.round(
        (samples.filter((s) => s.throttle >= 95).length / samples.length) * 100
      );
      const peakRpm = samples.reduce((m, s) => (s.rpm && s.rpm > m ? s.rpm : m), 0);
      highlights.push({ label: 'Peak Speed', value: `${maxSpd} km/h` });
      highlights.push({ label: 'Full Throttle', value: `${fullThrPct}% of lap` });
      if (peakRpm > 0) {
        highlights.push({ label: 'Peak Engine RPM', value: `${peakRpm.toLocaleString()} rpm` });
      }
    }

    if (sectorSnapshot?.sessionBestLap) {
      const topTrap = sectorSnapshot.rows.reduce(
        (m, r) => (r.stSpeed !== null && r.stSpeed > m ? r.stSpeed : m),
        0
      );
      if (topTrap > 0) {
        highlights.push({ label: 'Top Speed Trap', value: `${topTrap} km/h` });
      }
    }

    const ctxRes = await getF1SessionContextBundle({
      sessionKey: sk,
      sessionLabel: `${matched.circuit_short_name || params.circuitName} (${targetYear})`,
      drivers,
      laps,
      isLive: false,
      force,
    });

    return {
      available: samples.length > 0 || Boolean(sectorSnapshot) || ctxRes.context.stints.length > 0,
      sessionKey: sk,
      sourceLabel: `OpenF1 Historical Archive • ${matched.circuit_short_name || params.circuitName} (${targetYear})`,
      driverLabel: lapWin ? `${tracedDriverName} (#${lapWin.driverNumber}) • Lap ${lapWin.lapNumber}` : undefined,
      teamColor: tracedTeamColor,
      samples,
      sectorTiming: sectorSnapshot,
      highlights,
      weekendContext: ctxRes.context,
      note:
        samples.length === 0 && sectorSnapshot
          ? 'Per-driver historical sector splits loaded; onboard car telemetry waveform unavailable for this session.'
          : undefined,
    };
  } catch {
    return undefined;
  }
}

export async function getAllMotorsportLeagues(force = false): Promise<{
  leagues: any[];
  hook: HookTraceRecord;
}> {
  const res = await shield.fetchJson<any[]>({
    key: 'sportsdb:all_motorsport_leagues',
    url: `${SPORTSDB_BASE}/search_all_leagues.php?s=Motorsport`,
    provider: 'thesportsdb',
    freshMs: TTL.LEAGUES_FRESH,
    staleMs: TTL.LEAGUES_STALE,
    timeoutMs: 7000,
    force,
    transform: (raw: any) => (Array.isArray(raw?.countries) ? raw.countries : []),
  });

  const upstream = Array.isArray(res.data) ? res.data : [];
  const merged = [...upstream];
  if (!merged.some((lg: any) => String(lg?.idLeague || '').toLowerCase() === 'imsa')) {
    merged.push({
      idLeague: 'imsa',
      strLeague: 'IMSA WeatherTech SportsCar Championship',
      strCountry: 'USA',
    });
  }

  return {
    leagues: merged,
    hook: toHook('SportsDB:search_all_leagues', 'thesportsdb', res),
  };
}

export async function getSeriesBundle(leagueId: string, force = false): Promise<SeriesBundle> {
  const baseConfig = getSeedConfigForLeague(leagueId);
  const hooks: HookTraceRecord[] = [];
  const now = Date.now();

  const heroEvent: FeaturedEvent = {
    title: baseConfig.displayTitle,
    circuit: 'Live Feed Pending',
    countryCode: baseConfig.defaultCountryCode,
    laps: null,
    currentLap: null,
    session: 'Championship',
    roundLabel: 'Season',
    record: '—',
    recordHolder: '',
  };

  let driversList: StandingEntry[] = [];
  let constructorsList: StandingEntry[] = [];
  let upcomingList: UpcomingRace[] = [];
  let latestResults: RaceResultEntry[] = [];
  let latestSubtitle = `${baseConfig.displayTitle} Classification`;
  let latestVenue: VenueSelection | null = null;
  let calendarItems: CalendarTrackItem[] = [];
  let apiNextEvents: ApiEventRecord[] = [];
  let apiPastEvents: ApiEventRecord[] = [];
  let telemetrySamples: TelemetrySample[] = [];
  let telemetryLabel = 'No Stream';
  let telemetryNotice: string | undefined =
    leagueId === '4370'
      ? undefined
      : 'Car telemetry stream available for Formula 1 via OpenF1';
  let sectorTiming: SectorTimingSnapshot | null = null;
  let f1WeekendContext: F1WeekendContext | null = null;
  let liveConnected = false;
  let primaryProvider: ProviderId = 'none';
  let provenance: SeriesBundle['provenance'] = 'UNAVAILABLE';
  let earliestFreshUntil = now + TTL.STANDINGS_FRESH;

  if (leagueId === '4370') {
    const [
      jDriversRes,
      jConstructorsRes,
      jScheduleRes,
      jLastRes,
      espnStandingsRes,
      telemetry,
      sectors,
    ] = await Promise.all([
      shield.fetchJson<any>({
        key: 'jolpica:driverStandings',
        url: `${JOLPICA_BASE}/current/driverStandings.json`,
        provider: 'jolpica',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'jolpica:constructorStandings',
        url: `${JOLPICA_BASE}/current/constructorStandings.json`,
        provider: 'jolpica',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'jolpica:currentSchedule',
        url: `${JOLPICA_BASE}/current.json`,
        provider: 'jolpica',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'jolpica:lastResults',
        url: `${JOLPICA_BASE}/current/last/results.json`,
        provider: 'jolpica',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'espn:f1:standings',
        url: `${ESPN_V2_BASE}/f1/standings`,
        provider: 'espn',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      getF1Telemetry(force),
      getF1SectorTiming(force),
    ]);

    hooks.push(
      toHook('Jolpica:driverStandings', 'jolpica', jDriversRes),
      toHook('Jolpica:constructorStandings', 'jolpica', jConstructorsRes),
      toHook('Jolpica:currentSchedule', 'jolpica', jScheduleRes),
      toHook('Jolpica:lastResults', 'jolpica', jLastRes),
      toHook('ESPN:f1:standings', 'espn', espnStandingsRes),
      telemetry.hook,
      ...sectors.hooks
    );

    telemetrySamples = telemetry.samples;
    telemetryLabel = telemetry.sessionLabel;
    telemetryNotice = telemetry.emptyReason;
    sectorTiming = sectors.snapshot;
    f1WeekendContext = sectors.weekendContext;

    const dStandings =
      jDriversRes.data?.MRData?.StandingsTable?.StandingsLists?.[0]?.DriverStandings;
    if (Array.isArray(dStandings) && dStandings.length > 0) {
      driversList = dStandings.slice(0, 20).map((d: any) => {
        const teamName = d.Constructors?.[0]?.name || 'F1 Team';
        const st = getTeamStyle(teamName);
        return {
          pos: Number(d.position),
          name: `${d.Driver.givenName[0]}. ${d.Driver.familyName}`,
          team: teamName,
          color: st.color,
          badge: st.badge,
          pts: Number(d.points),
        };
      });
      liveConnected = true;
      primaryProvider = 'jolpica';
      provenance = jDriversRes.provenance;
    } else if (espnStandingsRes.data) {
      const parsed = parseEspnStandings(espnStandingsRes.data);
      if (parsed.drivers.length > 0) {
        driversList = parsed.drivers;
        liveConnected = true;
        primaryProvider = 'espn';
        provenance = espnStandingsRes.provenance;
      }
    }

    const cStandings =
      jConstructorsRes.data?.MRData?.StandingsTable?.StandingsLists?.[0]?.ConstructorStandings;
    if (Array.isArray(cStandings) && cStandings.length > 0) {
      constructorsList = cStandings.slice(0, 12).map((c: any) => {
        const st = getTeamStyle(c.Constructor.name);
        return {
          pos: Number(c.position),
          name: c.Constructor.name,
          team: c.Constructor.nationality,
          color: st.color,
          badge: st.badge,
          pts: Number(c.points),
        };
      });
      liveConnected = true;
    } else if (espnStandingsRes.data) {
      const parsed = parseEspnStandings(espnStandingsRes.data);
      if (parsed.constructors.length > 0) {
        constructorsList = parsed.constructors;
        liveConnected = true;
      }
    }

    const lastRace = jLastRes.data?.MRData?.RaceTable?.Races?.[0];
    if (lastRace?.Results?.length) {
      const lastCc = guessCountryCode(
        `${lastRace.raceName} ${lastRace.Circuit.Location.country}`
      );
      latestSubtitle = `Last Event: ${lastRace.raceName} • ${lastRace.Circuit.Location.locality}`;
      latestVenue = {
        leagueId,
        title: lastRace.raceName,
        circuitName: lastRace.Circuit.circuitName,
        countryCode: lastCc !== 'un' ? lastCc : baseConfig.defaultCountryCode,
        dateIso: lastRace.date,
        round: lastRace.round,
        status: 'COMPLETED',
      };
      latestResults = lastRace.Results.slice(0, 5).map((r: any) => {
        const st = getTeamStyle(r.Constructor.name);
        return {
          pos: Number(r.position),
          name: `${r.Driver.givenName[0]}. ${r.Driver.familyName}`,
          team: r.Constructor.name,
          color: st.color,
          badge: st.badge,
          time: r.Time?.time || r.status,
          grid: r.grid ? String(r.grid) : undefined,
          laps: r.laps ? String(r.laps) : undefined,
          fastestLap: r.FastestLap?.Time?.time || undefined,
        };
      });
      apiPastEvents = lastRace.Results.map((r: any) => ({
        strEvent: `P${r.position} ${r.Driver.givenName} ${r.Driver.familyName} (${r.Constructor.name})`,
        dateEvent: r.Time?.time || r.status,
        strVenue: lastRace.Circuit.circuitName,
        intRound: lastRace.round,
        countryCode: lastCc !== 'un' ? lastCc : baseConfig.defaultCountryCode,
      }));

      const totalRaceLaps = Number(lastRace.Results[0]?.laps);
      if (Number.isFinite(totalRaceLaps) && totalRaceLaps > 0) {
        heroEvent.laps = totalRaceLaps;
      }

      const flDriver = lastRace.Results.find((r: any) => r.FastestLap?.rank === '1');
      if (flDriver?.FastestLap?.Time?.time) {
        heroEvent.record = flDriver.FastestLap.Time.time;
        heroEvent.recordHolder = `(${flDriver.Driver.familyName}, ${lastRace.raceName})`;
      }
      liveConnected = true;
    } else if (sectorTiming?.sessionBestLap) {
      const fastestRow = sectorTiming.rows[0];
      heroEvent.record = formatLapDuration(sectorTiming.sessionBestLap);
      heroEvent.recordHolder = fastestRow
        ? `(${fastestRow.acronym}, ${sectorTiming.circuitName})`
        : '';
      if (fastestRow?.lapsCompleted) {
        heroEvent.laps = fastestRow.lapsCompleted;
      }
    }

    if (sectorTiming) {
      heroEvent.session = sectorTiming.sessionName;
      liveConnected = true;
    }

    const races = jScheduleRes.data?.MRData?.RaceTable?.Races;
    if (Array.isArray(races) && races.length > 0) {
      let nextIdx = races.findIndex(
        (r: any) => new Date(`${r.date}T${r.time || '14:00:00Z'}`).getTime() >= now - 10_800_000
      );
      if (nextIdx < 0) nextIdx = races.length - 1;

      const activeRace = races[nextIdx];
      const activeCc = guessCountryCode(
        `${activeRace.raceName} ${activeRace.Circuit.Location.country}`
      );
      heroEvent.title = activeRace.raceName;
      heroEvent.circuit = activeRace.Circuit.circuitName;
      heroEvent.targetDateIso = `${activeRace.date}T${activeRace.time || '14:00:00Z'}`;
      heroEvent.roundLabel = `Round ${activeRace.round}/${races.length}`;
      heroEvent.round = activeRace.round;
      if (activeCc !== 'un') heroEvent.countryCode = activeCc;

      const calStart = Math.max(0, Math.min(nextIdx, races.length - 5));
      const calSlice = races.slice(calStart, calStart + 5);

      const upStart = Math.max(0, Math.min(nextIdx, races.length - 3));
      const upSlice = races.slice(upStart, upStart + 3);

      upcomingList = upSlice.map((r: any, i: number) => {
        const globalIdx = upStart + i;
        const { month, day } = formatMonthDay(r.date);
        const cc = guessCountryCode(`${r.raceName} ${r.Circuit.Location.country}`);
        const raceMs = new Date(`${r.date}T${r.time || '14:00:00Z'}`).getTime();
        const status =
          globalIdx === nextIdx && now >= raceMs - 1800_000 && now <= raceMs + 10_800_000
            ? 'LIVE'
            : raceMs < now - 10_800_000
              ? 'COMPLETED'
              : 'UPCOMING';
        return {
          name: r.raceName,
          city: r.Circuit.Location.locality,
          circuitName: r.Circuit.circuitName,
          month,
          day,
          status,
          cc: cc !== 'un' ? cc : 'un',
          dateIso: r.date,
          round: r.round,
        };
      });

      calendarItems = calSlice.map((r: any, i: number) => {
        const globalIdx = calStart + i;
        const { month, day } = formatMonthDay(r.date);
        const cc = guessCountryCode(`${r.raceName} ${r.Circuit.Location.country}`);
        const raceMs = new Date(`${r.date}T${r.time || '14:00:00Z'}`).getTime();
        const status =
          globalIdx === nextIdx && now >= raceMs - 1800_000 && now <= raceMs + 10_800_000
            ? 'LIVE'
            : raceMs < now - 10_800_000
              ? 'COMPLETED'
              : 'UPCOMING';
        return {
          dateRange: `${month} ${day}`,
          country: r.Circuit.Location.locality || r.Circuit.Location.country,
          cc: cc !== 'un' ? cc : 'un',
          svg: SVG_ROTATION[i % SVG_ROTATION.length],
          live: globalIdx === nextIdx,
          raceName: r.raceName,
          circuitName: r.Circuit.circuitName,
          dateIso: r.date,
          round: r.round,
          status,
        };
      });

      apiNextEvents = races.map((r: any) => {
        const cc = guessCountryCode(`${r.raceName} ${r.Circuit.Location.country}`);
        return {
          strEvent: r.raceName,
          strVenue: r.Circuit.circuitName,
          strCity: r.Circuit.Location.locality,
          strCountry: r.Circuit.Location.country,
          dateEvent: r.date,
          strStatus: `Round ${r.round}`,
          intRound: r.round,
          countryCode: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
        };
      });
      liveConnected = true;
    }

    earliestFreshUntil = now + Math.min(TTL.STANDINGS_FRESH, jDriversRes.ttlMs || TTL.STANDINGS_FRESH);
  } else if (ESPN_SLUG_BY_LEAGUE[leagueId]) {
    const slug = ESPN_SLUG_BY_LEAGUE[leagueId];
    const [scoreboardRes, standingsRes, coreCalRes] = await Promise.all([
      shield.fetchJson<any>({
        key: `espn:${slug}:scoreboard`,
        url: `${ESPN_SITE_BASE}/${slug}/scoreboard`,
        provider: 'espn',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `espn:${slug}:standings`,
        url: `${ESPN_V2_BASE}/${slug}/standings`,
        provider: 'espn',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `espn:core:${slug}:calendar`,
        url: `https://sports.core.api.espn.com/v2/sports/racing/leagues/${slug}/calendar/ondays`,
        provider: 'espn',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
    ]);

    hooks.push(
      toHook(`ESPN:${slug}:scoreboard`, 'espn', scoreboardRes),
      toHook(`ESPN:${slug}:standings`, 'espn', standingsRes),
      toHook(`ESPNCore:${slug}:calendar`, 'espn', coreCalRes)
    );

    if (standingsRes.data) {
      const parsed = parseEspnStandings(standingsRes.data);
      if (parsed.drivers.length > 0) {
        driversList = parsed.drivers;
        liveConnected = true;
        primaryProvider = 'espn';
        provenance = standingsRes.provenance;
      }
      if (parsed.constructors.length > 0) {
        constructorsList = parsed.constructors;
      }
    }

    const coreSections: any[] = Array.isArray(coreCalRes.data?.sections)
      ? coreCalRes.data.sections
      : [];

    if (scoreboardRes.data) {
      const sb = parseEspnScoreboard(scoreboardRes.data);
      const effectiveCal =
        coreSections.length >= sb.calendar.length && coreSections.length > 0
          ? coreSections
          : sb.calendar;

      if (sb.events.length > 0) {
        const ev = sb.events[0];
        const comp = ev.competitions?.[0];
        const circuitName = ev.circuit?.fullName || comp?.venue?.fullName || baseConfig.displayTitle;
        const cc = guessCountryCode(`${ev.name} ${circuitName}`);
        const evRef = ev.id
          ? `https://sports.core.api.espn.com/v2/sports/racing/leagues/${slug}/events/${ev.id}`
          : undefined;
        heroEvent.title = ev.name || heroEvent.title;
        heroEvent.circuit = circuitName;
        heroEvent.targetDateIso = ev.date || undefined;
        heroEvent.session = comp?.type?.text || 'Race';
        heroEvent.eventRef = evRef;
        if (cc !== 'un') heroEvent.countryCode = cc;
        liveConnected = true;
        primaryProvider = 'espn';
        if (provenance === 'UNAVAILABLE') provenance = scoreboardRes.provenance;

        const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
        if (competitors.length > 0) {
          latestSubtitle = `Event Classification: ${ev.name} • ${circuitName}`;
          latestVenue = {
            leagueId,
            title: ev.name || baseConfig.displayTitle,
            circuitName,
            countryCode: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
            dateIso: ev.date?.slice(0, 10),
            eventRef: evRef,
            status: 'COMPLETED',
          };
          latestResults = competitors.slice(0, 5).map((c: any, idx: number) => {
            const name = c.athlete?.shortName || c.athlete?.displayName || `Entry ${idx + 1}`;
            const mfg = c.vehicle?.manufacturer || baseConfig.displayTitle;
            const style = getTeamStyle(mfg);
            return {
              pos: Number(c.order) || idx + 1,
              name,
              team: mfg,
              color: style.color,
              badge: style.badge,
              time: idx === 0 && c.winner ? 'Winner' : `P${Number(c.order) || idx + 1}`,
            };
          });
          apiPastEvents = competitors.slice(0, 25).map((c: any, idx: number) => ({
            strEvent: `P${Number(c.order) || idx + 1} ${c.athlete?.displayName || 'Driver'}`,
            dateEvent: ev.date?.slice(0, 10) || 'Result',
            strVenue: circuitName,
            eventRef: evRef,
          }));
        }
      }

      if (effectiveCal.length > 0) {
        let nextIdx = effectiveCal.findIndex(
          (item: any) => new Date(item.startDate).getTime() >= now - 86_400_000
        );
        if (nextIdx < 0) nextIdx = effectiveCal.length - 1;

        const calStart = Math.max(0, Math.min(nextIdx, effectiveCal.length - 5));
        const calSlice = effectiveCal.slice(calStart, calStart + 5);
        const upStart = Math.max(0, Math.min(nextIdx, effectiveCal.length - 3));
        const upSlice = effectiveCal.slice(upStart, upStart + 3);

        if (!heroEvent.targetDateIso && effectiveCal[nextIdx]?.startDate) {
          heroEvent.targetDateIso = effectiveCal[nextIdx].startDate;
        }
        if (!heroEvent.eventRef && effectiveCal[nextIdx]?.event?.$ref) {
          heroEvent.eventRef = isAllowedEspnRef(effectiveCal[nextIdx].event.$ref) ?? undefined;
        }
        heroEvent.roundLabel = `${effectiveCal.length} Events`;

        upcomingList = upSlice.map((c: any, idx: number) => {
          const gIdx = upStart + idx;
          const { month, day } = formatMonthDay(c.startDate);
          const cc = guessCountryCode(c.label);
          const startMs = new Date(c.startDate).getTime();
          const status =
            gIdx === nextIdx && startMs >= now - 10_800_000 && startMs <= now + 86_400_000
              ? 'LIVE'
              : startMs < now - 10_800_000
                ? 'COMPLETED'
                : 'UPCOMING';
          const ref = isAllowedEspnRef(c.event?.$ref) ?? undefined;
          return {
            name: c.label,
            city: baseConfig.displayTitle,
            circuitName: c.label,
            month,
            day,
            status,
            cc: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
            dateIso: c.startDate,
            round: gIdx + 1,
            eventRef: ref,
          };
        });

        calendarItems = calSlice.map((c: any, idx: number) => {
          const gIdx = calStart + idx;
          const { month, day } = formatMonthDay(c.startDate);
          const cc = guessCountryCode(c.label);
          const startMs = new Date(c.startDate).getTime();
          const status =
            gIdx === nextIdx && startMs >= now - 10_800_000 && startMs <= now + 86_400_000
              ? 'LIVE'
              : startMs < now - 10_800_000
                ? 'COMPLETED'
                : 'UPCOMING';
          const ref = isAllowedEspnRef(c.event?.$ref) ?? undefined;
          return {
            dateRange: `${month} ${day}`,
            country: String(c.label || '').replace(/Grand Prix of /i, '').slice(0, 16),
            cc: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
            svg: SVG_ROTATION[idx % SVG_ROTATION.length],
            live: gIdx === nextIdx,
            raceName: c.label,
            circuitName: c.label,
            dateIso: c.startDate,
            round: gIdx + 1,
            eventRef: ref,
            status,
          };
        });

        apiNextEvents = effectiveCal.map((c: any, idx: number) => {
          const cc = guessCountryCode(c.label);
          const ref = isAllowedEspnRef(c.event?.$ref) ?? undefined;
          return {
            strEvent: c.label,
            strVenue: baseConfig.displayTitle,
            dateEvent: String(c.startDate || '').slice(0, 10),
            strStatus: `Round ${idx + 1}`,
            intRound: idx + 1,
            eventRef: ref,
            countryCode: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
          };
        });
      }
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  } else if (leagueId === '4413') {
    const OPENWEC_BASE = 'https://api.openwec.com/api/v1';
    const [wecSeasonsRes, wecEventsRes, wecStatsRes, wikiWecRes] = await Promise.all([
      shield.fetchJson<any[]>({
        key: 'openwec:wec:seasons',
        url: `${OPENWEC_BASE}/series/wec/seasons`,
        provider: 'openwec',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any[]>({
        key: 'openwec:wec:2026:events',
        url: `${OPENWEC_BASE}/series/wec/seasons/2026/events`,
        provider: 'openwec',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'openwec:wec:2026:stats',
        url: `${OPENWEC_BASE}/series/wec/seasons/2026/stats`,
        provider: 'openwec',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'wiki:wec:2026',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          '2026_FIA_World_Endurance_Championship'
        )}&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
    ]);

    hooks.push(
      toHook('OpenWEC:wec:seasons', 'openwec', wecSeasonsRes),
      toHook('OpenWEC:wec:2026:events', 'openwec', wecEventsRes),
      toHook('OpenWEC:wec:2026:stats', 'openwec', wecStatsRes),
      toHook('Wikipedia:wec:2026', 'wikipedia', wikiWecRes)
    );

    const seasonsList = Array.isArray(wecSeasonsRes.data) ? wecSeasonsRes.data : [];
    const targetYear =
      seasonsList.find((s: any) => Number(s?.year) === 2026)?.year ||
      seasonsList[seasonsList.length - 1]?.year ||
      2026;

    const rawEvents = Array.isArray(wecEventsRes.data) ? wecEventsRes.data : [];
    const detailsList = await Promise.all(
      rawEvents.map(async (ev: any) => {
        const evDetailRes = await shield.fetchJson<any>({
          key: `openwec:event:${ev.id}`,
          url: `${OPENWEC_BASE}/events/${ev.id}`,
          provider: 'openwec',
          freshMs: TTL.SCHEDULE_FRESH,
          staleMs: TTL.SCHEDULE_STALE,
          force,
        });
        const sessions: any[] = Array.isArray(evDetailRes.data?.sessions)
          ? evDetailRes.data.sessions
          : [];
        const raceSes =
          sessions.find(
            (s) =>
              /race/i.test(String(s?.session_type || '')) ||
              /^race$/i.test(String(s?.name || '').trim())
          ) || sessions[sessions.length - 1];
        const rawDate = String(raceSes?.session_at || sessions[0]?.session_at || '');
        const dateIso = rawDate ? rawDate.slice(0, 10) : '';
        const targetIso = rawDate ? rawDate.replace(' ', 'T').replace(/\+00$/, 'Z') : undefined;
        const cleanTitle = String(ev?.name || '')
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .replace(/\bOf\b/g, 'of')
          .replace(/\bDi\b/g, 'di');
        const raceName = `${cleanTitle} (${targetYear})`;
        const cc = guessCountryCode(cleanTitle);
        return {
          eventId: ev.id,
          sessionId: raceSes?.id,
          round: ev.round,
          name: cleanTitle,
          title: raceName,
          circuitName: cleanTitle,
          dateIso,
          targetIso,
          cc: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
        };
      })
    );

    if (detailsList.length > 0) {
      let nextIdx = detailsList.findIndex(
        (d) => d.dateIso && new Date(`${d.dateIso}T23:59:59Z`).getTime() >= now - 86_400_000
      );
      if (nextIdx < 0) nextIdx = detailsList.length - 1;

      const active = detailsList[nextIdx];
      heroEvent.title = active.name;
      heroEvent.circuit = `${active.circuitName} • ${targetYear} FIA WEC`;
      heroEvent.roundLabel = `Round ${active.round}/${detailsList.length}`;
      heroEvent.round = active.round;
      heroEvent.idEvent = active.sessionId ? `openwec-session:${active.sessionId}` : undefined;
      heroEvent.targetDateIso = active.targetIso || (active.dateIso ? `${active.dateIso}T12:00:00Z` : undefined);
      heroEvent.countryCode = active.cc;

      const calStart = Math.max(0, Math.min(nextIdx, detailsList.length - 5));
      const calSlice = detailsList.slice(calStart, calStart + 5);
      const upStart = Math.max(0, Math.min(nextIdx, detailsList.length - 3));
      const upSlice = detailsList.slice(upStart, upStart + 3);

      upcomingList = upSlice.map((d, i) => {
        const gIdx = upStart + i;
        const { month, day } = formatMonthDay(d.dateIso);
        const isPast = d.dateIso ? !isUpcomingRaceDate(d.dateIso, now) : true;
        return {
          name: d.name,
          city: `Round ${d.round}`,
          circuitName: d.circuitName,
          month,
          day,
          status: isPast ? 'COMPLETED' : gIdx === nextIdx ? 'UPCOMING' : 'UPCOMING',
          cc: d.cc,
          dateIso: d.dateIso,
          round: d.round,
          idEvent: d.sessionId ? `openwec-session:${d.sessionId}` : undefined,
        };
      });

      calendarItems = calSlice.map((d, i) => {
        const gIdx = calStart + i;
        const { month, day } = formatMonthDay(d.dateIso);
        const isPast = d.dateIso ? !isUpcomingRaceDate(d.dateIso, now) : true;
        return {
          dateRange: `${month} ${day}`,
          country: d.name.slice(0, 16),
          cc: d.cc,
          svg: SVG_ROTATION[i % SVG_ROTATION.length],
          live: gIdx === nextIdx,
          raceName: d.name,
          circuitName: d.circuitName,
          dateIso: d.dateIso,
          round: d.round,
          idEvent: d.sessionId ? `openwec-session:${d.sessionId}` : undefined,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
        };
      });

      apiNextEvents = detailsList.map((d) => ({
        strEvent: d.name,
        strVenue: d.circuitName,
        dateEvent: d.dateIso,
        strStatus: `Round ${d.round}`,
        intRound: d.round,
        idEvent: d.sessionId ? `openwec-session:${d.sessionId}` : undefined,
        countryCode: d.cc,
      }));

      // Latest completed race results via OpenWEC
      const latestCompleted =
        [...detailsList].reverse().find((d) => d.sessionId && d.dateIso && !isUpcomingRaceDate(d.dateIso, now)) ||
        detailsList[detailsList.length - 1];
      if (latestCompleted?.sessionId) {
        const latestRes = await shield.fetchJson<any[]>({
          key: `openwec:session:${latestCompleted.sessionId}:results`,
          url: `${OPENWEC_BASE}/sessions/${latestCompleted.sessionId}/results`,
          provider: 'openwec',
          freshMs: TTL.STANDINGS_FRESH,
          staleMs: TTL.STANDINGS_STALE,
          force,
        });
        hooks.push(toHook(`OpenWEC:session(${latestCompleted.sessionId})`, 'openwec', latestRes));
        const rawRows = Array.isArray(latestRes.data) ? latestRes.data : [];
        if (rawRows.length > 0) {
          const parsedRows = parseOpenWecResults(rawRows, baseConfig.displayTitle);
          latestResults = parsedRows.slice(0, 5);
          latestSubtitle = `Last Event: ${latestCompleted.name} (${targetYear})`;
          latestVenue = {
            leagueId,
            title: latestCompleted.name,
            circuitName: latestCompleted.circuitName,
            countryCode: latestCompleted.cc,
            dateIso: latestCompleted.dateIso,
            round: latestCompleted.round,
            idEvent: `openwec-session:${latestCompleted.sessionId}`,
            status: 'COMPLETED',
          };
          const laps = Number(rawRows[0]?.laps_completed);
          if (Number.isFinite(laps) && laps > 0) heroEvent.laps = laps;
          const bestFl = rawRows.reduce(
            (best: any, r: any) =>
              r?.fl_time_s && (!best || Number(r.fl_time_s) < Number(best.fl_time_s)) ? r : best,
            null
          );
          if (bestFl?.fl_time_s) {
            heroEvent.record = formatSecondsClock(Number(bestFl.fl_time_s));
            heroEvent.recordHolder = `(${bestFl.team || 'Hypercar'}, ${latestCompleted.name})`;
          }
          apiPastEvents = parsedRows.map((r) => ({
            strEvent: `P${r.pos} ${r.name} (${r.team})`,
            dateEvent: r.time,
            strVenue: latestCompleted.circuitName,
            intRound: latestCompleted.round,
          }));
        }
      }

      liveConnected = true;
      primaryProvider = 'openwec';
      provenance = wecEventsRes.provenance;
    }

    // Drivers & Constructors from Wikipedia official 2026 WEC tables (fallback to OpenWEC stats)
    const wikiHtml = typeof wikiWecRes.data === 'string' ? wikiWecRes.data : '';
    if (wikiHtml) {
      const wTables = parseWikipediaTables(wikiHtml);
      driversList = extractWecMultiClassStandings(wTables, 'drivers', 'FIA WEC');
      constructorsList = extractWecMultiClassStandings(wTables, 'constructors', 'FIA WEC');
    }
    if (driversList.length === 0 && wecStatsRes.data?.top_drivers?.length) {
      driversList = wecStatsRes.data.top_drivers.slice(0, 15).map((d: any, idx: number) => ({
        pos: idx + 1,
        name: `${d.first_name || ''} ${d.last_name || ''}`.trim(),
        team: 'Season Wins (OpenWEC)',
        color: '#22c55e',
        badge: 'WEC',
        pts: Number(d.wins) || 0,
      }));
    }
    if (constructorsList.length === 0 && wecStatsRes.data?.top_teams?.length) {
      constructorsList = wecStatsRes.data.top_teams.slice(0, 12).map((t: any, idx: number) => {
        const st = getTeamStyle(t.team || '');
        return {
          pos: idx + 1,
          name: t.team || `Team ${idx + 1}`,
          team: 'Season Wins (OpenWEC)',
          color: st.color,
          badge: st.badge,
          pts: Number(t.wins) || 0,
        };
      });
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  } else if (leagueId === '4407') {
    const MOTOGP_BASE = 'https://api.motogp.pulselive.com/motogp/v1';
    const [seasonsRes, cal2026Res, cal2027Res, wikiMgpRes] = await Promise.all([
      shield.fetchJson<any[]>({
        key: 'motogp:seasons',
        url: `${MOTOGP_BASE}/results/seasons`,
        provider: 'motogp',
        freshMs: TTL.LEAGUES_FRESH,
        staleMs: TTL.LEAGUES_STALE,
        force,
      }),
      shield.fetchJson<any[]>({
        key: 'motogp:calendar:2026',
        url: `${MOTOGP_BASE}/events?seasonYear=2026`,
        provider: 'motogp',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any[]>({
        key: 'motogp:calendar:2027',
        url: `${MOTOGP_BASE}/events?seasonYear=2027`,
        provider: 'motogp',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: 'wiki:motogp:2026',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=2026_MotoGP_World_Championship&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
    ]);

    hooks.push(
      toHook('MotoGP:seasons', 'motogp', seasonsRes),
      toHook('MotoGP:events(2026)', 'motogp', cal2026Res),
      toHook('MotoGP:events(2027)', 'motogp', cal2027Res),
      toHook('Wikipedia:motogp:2026', 'wikipedia', wikiMgpRes)
    );

    const seasonsList = Array.isArray(seasonsRes.data) ? seasonsRes.data : [];
    const s2026 = seasonsList.find((s: any) => Number(s?.year) === 2026) || seasonsList[1] || seasonsList[0];

    let catUuid = '';
    let resultEvents2026: any[] = [];
    if (s2026?.id) {
      const [catsRes, resEventsRes] = await Promise.all([
        shield.fetchJson<any[]>({
          key: `motogp:cats:${s2026.id}`,
          url: `${MOTOGP_BASE}/results/categories?seasonUuid=${s2026.id}`,
          provider: 'motogp',
          freshMs: TTL.LEAGUES_FRESH,
          staleMs: TTL.LEAGUES_STALE,
          force,
        }),
        shield.fetchJson<any[]>({
          key: `motogp:resEvents:${s2026.id}`,
          url: `${MOTOGP_BASE}/results/events?seasonUuid=${s2026.id}&isFinished=true`,
          provider: 'motogp',
          freshMs: TTL.SCHEDULE_FRESH,
          staleMs: TTL.SCHEDULE_STALE,
          force,
        }),
      ]);
      hooks.push(
        toHook('MotoGP:categories', 'motogp', catsRes),
        toHook('MotoGP:resultsEvents', 'motogp', resEventsRes)
      );

      const cats = Array.isArray(catsRes.data) ? catsRes.data : [];
      catUuid = (cats.find((c: any) => /^motogp/i.test(String(c?.name || '').trim())) || cats[0])?.id || '';
      resultEvents2026 = Array.isArray(resEventsRes.data)
        ? resEventsRes.data.filter((e: any) => !e?.test)
        : [];

      if (catUuid) {
        const standingsRes = await shield.fetchJson<any>({
          key: `motogp:standings:${s2026.id}:${catUuid}`,
          url: `${MOTOGP_BASE}/results/standings?seasonUuid=${s2026.id}&categoryUuid=${catUuid}`,
          provider: 'motogp',
          freshMs: TTL.STANDINGS_FRESH,
          staleMs: TTL.STANDINGS_STALE,
          force,
        });
        hooks.push(toHook('MotoGP:standings', 'motogp', standingsRes));
        if (standingsRes.data) {
          driversList = parseMotoGpPulseliveStandings(standingsRes.data);
          liveConnected = driversList.length > 0;
          primaryProvider = 'motogp';
          provenance = standingsRes.provenance;
        }
      }
    }

    // Constructors standings from Wikipedia 2026 MotoGP table
    const wikiHtml = typeof wikiMgpRes.data === 'string' ? wikiMgpRes.data : '';
    if (wikiHtml) {
      const wTables = parseWikipediaTables(wikiHtml);
      constructorsList = extractWikiStandings(wTables, 'constructors', 'MotoGP');
      if (driversList.length === 0) {
        driversList = extractWikiStandings(wTables, 'drivers', 'MotoGP');
      }
    }

    const cal26Gps = (Array.isArray(cal2026Res.data) ? cal2026Res.data : []).filter(
      (e: any) => e?.kind === 'GP'
    );
    const cal27Gps = (Array.isArray(cal2027Res.data) ? cal2027Res.data : []).filter(
      (e: any) => e?.kind === 'GP'
    );

    const buildMergedGps = () => {
      const list: Array<{
        round: number;
        name: string;
        circuit: string;
        country: string;
        cc: string;
        dateIso: string;
        targetDateIso?: string;
        idEvent?: string;
        status: 'COMPLETED' | 'LIVE' | 'UPCOMING';
      }> = [];

      const resByShort = new Map<string, any>();
      for (const re of resultEvents2026) {
        if (re?.short_name) resByShort.set(String(re.short_name).toUpperCase(), re);
      }

      const source26 = cal26Gps.length >= resultEvents2026.length ? cal26Gps : resultEvents2026;
      source26.forEach((ev: any, idx: number) => {
        const short = String(ev?.shortname || ev?.short_name || '').toUpperCase();
        const resEv = resByShort.get(short) || resultEvents2026[idx];
        const rawDate = String(ev?.date_end || ev?.date_start || '');
        const dateIso = rawDate.slice(0, 10);
        const countryIso = String(ev?.country?.iso || ev?.country || '').toLowerCase();
        const circuitName =
          typeof ev?.circuit === 'string'
            ? ev.circuit
            : ev?.circuit?.name || resEv?.circuit?.name || 'Official Circuit';
        const ccGuess = guessCountryCode(`${ev?.name || ''} ${circuitName}`);
        const cc = countryIso.length === 2 ? countryIso : ccGuess !== 'un' ? ccGuess : baseConfig.defaultCountryCode;
        const encodedId =
          resEv?.id && catUuid ? `motogp:${resEv.id}:${catUuid}` : undefined;
        const isPast = dateIso ? !isUpcomingRaceDate(dateIso, now) : true;
        list.push({
          round: idx + 1,
          name: String(ev?.name || '').trim(),
          circuit: circuitName,
          country: countryIso || circuitName,
          cc,
          dateIso,
          targetDateIso: rawDate || (dateIso ? `${dateIso}T14:00:00Z` : undefined),
          idEvent: encodedId,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
        });
      });

      cal27Gps.forEach((ev: any, idx: number) => {
        const rawDate = String(ev?.date_end || ev?.date_start || '');
        const dateIso = rawDate.slice(0, 10);
        if (!dateIso) return;
        const countryIso = String(ev?.country || '').toLowerCase();
        const circuitName = typeof ev?.circuit === 'string' ? ev.circuit : 'Official Circuit';
        const cc =
          countryIso.length === 2
            ? countryIso
            : guessCountryCode(`${ev?.name || ''} ${circuitName}`);
        list.push({
          round: idx + 1,
          name: `${String(ev?.name || '').trim()} (2027)`,
          circuit: circuitName,
          country: countryIso || circuitName,
          cc: cc !== 'un' ? cc : baseConfig.defaultCountryCode,
          dateIso,
          targetDateIso: rawDate || `${dateIso}T14:00:00Z`,
          status: 'UPCOMING',
        });
      });

      return list;
    };

    const allGps = buildMergedGps();
    if (allGps.length > 0) {
      let nextIdx = allGps.findIndex(
        (g) => g.dateIso && new Date(`${g.dateIso}T23:59:59Z`).getTime() >= now - 86_400_000
      );
      if (nextIdx < 0) nextIdx = allGps.length - 1;

      const active = allGps[nextIdx];
      heroEvent.title = active.name;
      heroEvent.circuit = active.circuit;
      heroEvent.targetDateIso = active.targetDateIso;
      heroEvent.roundLabel = `Round ${active.round} (${allGps.length} Events)`;
      heroEvent.round = active.round;
      heroEvent.idEvent = active.idEvent;
      heroEvent.countryCode = active.cc;

      const calStart = Math.max(0, Math.min(nextIdx, allGps.length - 5));
      const calSlice = allGps.slice(calStart, calStart + 5);
      const upStart = Math.max(0, Math.min(nextIdx, allGps.length - 3));
      const upSlice = allGps.slice(upStart, upStart + 3);

      upcomingList = upSlice.map((g) => {
        const { month, day } = formatMonthDay(g.dateIso);
        return {
          name: g.name,
          city: g.circuit,
          circuitName: g.circuit,
          month,
          day,
          status: g.status,
          cc: g.cc,
          dateIso: g.dateIso,
          round: g.round,
          idEvent: g.idEvent,
        };
      });

      calendarItems = calSlice.map((g, i) => {
        const gIdx = calStart + i;
        const { month, day } = formatMonthDay(g.dateIso);
        return {
          dateRange: `${month} ${day}`,
          country: g.name.replace(/GRAND PRIX OF /i, '').replace(/PT /i, '').slice(0, 16),
          cc: g.cc,
          svg: SVG_ROTATION[i % SVG_ROTATION.length],
          live: gIdx === nextIdx,
          raceName: g.name,
          circuitName: g.circuit,
          dateIso: g.dateIso,
          round: g.round,
          idEvent: g.idEvent,
          status: g.status,
        };
      });

      apiNextEvents = allGps.map((g) => ({
        strEvent: g.name,
        strVenue: g.circuit,
        dateEvent: g.dateIso,
        strStatus: `${g.dateIso.slice(0, 4)} • Round ${g.round}`,
        intRound: g.round,
        idEvent: g.idEvent,
        countryCode: g.cc,
      }));

      // Latest completed 2026 GP classification
      const lastCompleted =
        [...allGps].reverse().find((g) => g.status === 'COMPLETED' && g.idEvent) ||
        allGps.find((g) => g.idEvent);
      if (lastCompleted?.idEvent) {
        const [, evUuid, evCatUuid] = lastCompleted.idEvent.split(':');
        const sessionsRes = await shield.fetchJson<any[]>({
          key: `motogp:sessions:${evUuid}:${evCatUuid}`,
          url: `${MOTOGP_BASE}/results/sessions?eventUuid=${evUuid}&categoryUuid=${evCatUuid}`,
          provider: 'motogp',
          freshMs: TTL.STANDINGS_FRESH,
          staleMs: TTL.STANDINGS_STALE,
          force,
        });
        const sessions = Array.isArray(sessionsRes.data) ? sessionsRes.data : [];
        const rac = sessions.find((s: any) => s?.type === 'RAC') || sessions[sessions.length - 1];
        if (rac?.id) {
          const clsRes = await shield.fetchJson<any>({
            key: `motogp:cls:${rac.id}`,
            url: `${MOTOGP_BASE}/results/session/${rac.id}/classification?test=false`,
            provider: 'motogp',
            freshMs: TTL.STANDINGS_FRESH,
            staleMs: TTL.STANDINGS_STALE,
            force,
          });
          hooks.push(toHook(`MotoGP:classification`, 'motogp', clsRes));
          const parsedRows = parseMotoGpPulseliveClassification(clsRes.data);
          if (parsedRows.length > 0) {
            latestResults = parsedRows.slice(0, 5);
            latestSubtitle = `Last Event: ${lastCompleted.name} • ${lastCompleted.circuit}`;
            latestVenue = {
              leagueId,
              title: lastCompleted.name,
              circuitName: lastCompleted.circuit,
              countryCode: lastCompleted.cc,
              dateIso: lastCompleted.dateIso,
              round: lastCompleted.round,
              idEvent: lastCompleted.idEvent,
              status: 'COMPLETED',
            };
            const laps = Number(parsedRows[0]?.laps);
            if (Number.isFinite(laps) && laps > 0) heroEvent.laps = laps;
            const fastestRec = clsRes.data?.records?.find((r: any) => r?.type === 'fastestLap');
            if (fastestRec?.bestLap?.time) {
              heroEvent.record = fastestRec.bestLap.time;
              heroEvent.recordHolder = fastestRec.rider?.full_name
                ? `(${fastestRec.rider.full_name}, ${lastCompleted.name})`
                : '';
            }
            apiPastEvents = parsedRows.map((r) => ({
              strEvent: `P${r.pos} ${r.name} (${r.team})`,
              dateEvent: r.time,
              strVenue: lastCompleted.circuit,
              intRound: lastCompleted.round,
            }));
          }
        }
      }

      liveConnected = true;
      primaryProvider = 'motogp';
      if (provenance === 'UNAVAILABLE') provenance = cal2026Res.provenance;
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  } else if (leagueId === '4371') {
    const [ics12Res, ics13Res, wikiFe12Res, wikiFe13Res] = await Promise.all([
      shield.fetchJson<string>({
        key: 'formulae:ics:s12',
        url: 'https://www.fiaformulae.com/api/formula-e/seasons/12/calendar',
        provider: 'formulae',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        responseFormat: 'text',
        force,
      }),
      shield.fetchJson<string>({
        key: 'formulae:ics:s13',
        url: 'https://www.fiaformulae.com/api/formula-e/seasons/13/calendar',
        provider: 'formulae',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        responseFormat: 'text',
        force,
      }),
      shield.fetchJson<string>({
        key: 'wiki:fe:s12',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          '2025–26_Formula_E_World_Championship'
        )}&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
      shield.fetchJson<string>({
        key: 'wiki:fe:s13',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          '2026–27_Formula_E_World_Championship'
        )}&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
    ]);

    hooks.push(
      toHook('FormulaE:ICS:Season12', 'formulae', ics12Res),
      toHook('FormulaE:ICS:Season13', 'formulae', ics13Res),
      toHook('Wikipedia:fe:2025-26', 'wikipedia', wikiFe12Res),
      toHook('Wikipedia:fe:2026-27', 'wikipedia', wikiFe13Res)
    );

    const wiki12Tables = parseWikipediaTables(
      typeof wikiFe12Res.data === 'string' ? wikiFe12Res.data : ''
    );
    const wiki13Tables = parseWikipediaTables(
      typeof wikiFe13Res.data === 'string' ? wikiFe13Res.data : ''
    );

    const ics12 = parseFormulaEIcs(typeof ics12Res.data === 'string' ? ics12Res.data : '');
    const ics13 = parseFormulaEIcs(typeof ics13Res.data === 'string' ? ics13Res.data : '');
    const w12Cal = extractWikiCalendarEvents(wiki12Tables, 2026);
    const w13Cal = extractWikiCalendarEvents(wiki13Tables, 2027);

    const combinedFe: Array<{
      seasonTag: 's12' | 's13';
      round: string;
      name: string;
      circuit: string;
      dateIso: string;
      cc: string;
      idEvent: string;
    }> = [];

    const s12Source =
      ics12.length >= w12Cal.length
        ? ics12.map((e, i) => ({
            seasonTag: 's12' as const,
            round: e.round,
            name: e.name,
            circuit: w12Cal[i]?.circuit || e.location,
            dateIso: e.dateIso,
            cc: e.countryCode !== 'un' ? e.countryCode : w12Cal[i]?.countryCode || 'un',
            idEvent: `fe-wiki:s12:${e.round}`,
          }))
        : w12Cal.map((e) => ({
            seasonTag: 's12' as const,
            round: e.round,
            name: e.name,
            circuit: e.circuit,
            dateIso: e.dateIso,
            cc: e.countryCode,
            idEvent: `fe-wiki:s12:${e.round}`,
          }));

    const s13Source =
      ics13.length >= w13Cal.length
        ? ics13.map((e, i) => ({
            seasonTag: 's13' as const,
            round: e.round,
            name: e.name,
            circuit: w13Cal[i]?.circuit || e.location,
            dateIso: e.dateIso,
            cc: e.countryCode !== 'un' ? e.countryCode : w13Cal[i]?.countryCode || 'un',
            idEvent: `fe-wiki:s13:${e.round}`,
          }))
        : w13Cal.map((e) => ({
            seasonTag: 's13' as const,
            round: e.round,
            name: e.name,
            circuit: e.circuit,
            dateIso: e.dateIso,
            cc: e.countryCode,
            idEvent: `fe-wiki:s13:${e.round}`,
          }));

    combinedFe.push(...s12Source, ...s13Source);

    if (combinedFe.length > 0) {
      let nextIdx = combinedFe.findIndex(
        (ev) => new Date(`${ev.dateIso}T23:59:59Z`).getTime() >= now - 86_400_000
      );
      if (nextIdx < 0) nextIdx = combinedFe.length - 1;

      const active = combinedFe[nextIdx];
      heroEvent.title = active.name;
      heroEvent.circuit = active.circuit;
      heroEvent.targetDateIso = `${active.dateIso}T18:00:00Z`;
      heroEvent.roundLabel = `Round ${active.round} (${combinedFe.length} Events)`;
      heroEvent.round = active.round;
      heroEvent.idEvent = active.idEvent;
      heroEvent.countryCode = active.cc;

      const calStart = Math.max(0, Math.min(nextIdx, combinedFe.length - 5));
      const calSlice = combinedFe.slice(calStart, calStart + 5);
      const upStart = Math.max(0, Math.min(nextIdx, combinedFe.length - 3));
      const upSlice = combinedFe.slice(upStart, upStart + 3);

      upcomingList = upSlice.map((ev) => {
        const { month, day } = formatMonthDay(ev.dateIso);
        const isPast = !isUpcomingRaceDate(ev.dateIso, now);
        return {
          name: ev.name,
          city: ev.circuit,
          circuitName: ev.circuit,
          month,
          day,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
          cc: ev.cc,
          dateIso: ev.dateIso,
          round: ev.round,
          idEvent: ev.idEvent,
        };
      });

      calendarItems = calSlice.map((ev, i) => {
        const gIdx = calStart + i;
        const { month, day } = formatMonthDay(ev.dateIso);
        const isPast = !isUpcomingRaceDate(ev.dateIso, now);
        return {
          dateRange: `${month} ${day}`,
          country: ev.name.replace(/Hankook\s*/i, '').replace(/\s*E-?Prix/i, '').slice(0, 16),
          cc: ev.cc,
          svg: SVG_ROTATION[i % SVG_ROTATION.length],
          live: gIdx === nextIdx,
          raceName: ev.name,
          circuitName: ev.circuit,
          dateIso: ev.dateIso,
          round: ev.round,
          idEvent: ev.idEvent,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
        };
      });

      apiNextEvents = combinedFe.map((ev) => ({
        strEvent: ev.name,
        strVenue: ev.circuit,
        dateEvent: ev.dateIso,
        strStatus: `${ev.seasonTag.toUpperCase()} • Round ${ev.round}`,
        intRound: ev.round,
        idEvent: ev.idEvent,
        countryCode: ev.cc,
      }));

      // Latest completed E-Prix results (walk backward across completed rounds in case latest weekend isn't tabulated yet)
      const completedS12 = [...s12Source].reverse().filter((ev) => !isUpcomingRaceDate(ev.dateIso, now));
      const feCandidates = completedS12.length > 0 ? completedS12 : [...s12Source].reverse();
      for (const cand of feCandidates) {
        const rNum = Number(cand.round) || s12Source.length;
        const rows = extractWikiVenueResults(wiki12Tables, {
          roundNumber: rNum,
          circuitName: cand.circuit,
          defaultTeamLabel: 'Formula E',
        });
        if (rows.length > 0) {
          latestResults = rows.slice(0, 5);
          latestSubtitle = `Last Event: ${cand.name} • ${cand.circuit}`;
          latestVenue = {
            leagueId,
            title: cand.name,
            circuitName: cand.circuit,
            countryCode: cand.cc,
            dateIso: cand.dateIso,
            round: cand.round,
            idEvent: cand.idEvent,
            status: 'COMPLETED',
          };
          apiPastEvents = rows.map((r) => ({
            strEvent: `P${r.pos} ${r.name} (${r.team})`,
            dateEvent: r.time,
            strVenue: cand.circuit,
            intRound: cand.round,
          }));
          break;
        }
      }

      liveConnected = true;
      primaryProvider = ics12.length > 0 ? 'formulae' : 'wikipedia';
      provenance = ics12Res.data ? ics12Res.provenance : wikiFe12Res.provenance;
    }

    if (wiki12Tables.length > 0) {
      driversList = extractWikiStandings(wiki12Tables, 'drivers', 'Formula E');
      constructorsList = extractWikiStandings(wiki12Tables, 'constructors', 'Formula E');
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  } else if (leagueId === 'imsa') {
    const [wikiImsa26Res, wikiImsa27Res] = await Promise.all([
      shield.fetchJson<string>({
        key: 'wiki:imsa:2026',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          '2026_IMSA_SportsCar_Championship'
        )}&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
      shield.fetchJson<string>({
        key: 'wiki:imsa:2027',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
          '2027_IMSA_SportsCar_Championship'
        )}&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      }),
    ]);

    hooks.push(
      toHook('Wikipedia:imsa:2026', 'wikipedia', wikiImsa26Res),
      toHook('Wikipedia:imsa:2027', 'wikipedia', wikiImsa27Res)
    );

    const w26Tables = parseWikipediaTables(
      typeof wikiImsa26Res.data === 'string' ? wikiImsa26Res.data : ''
    );
    const w27Tables = parseWikipediaTables(
      typeof wikiImsa27Res.data === 'string' ? wikiImsa27Res.data : ''
    );

    const cal26 = extractWikiCalendarEvents(w26Tables, 2026).map((e) => ({
      ...e,
      year: 2026,
      idEvent: `imsa-wiki:2026:${e.round}`,
    }));
    const cal27 = extractWikiCalendarEvents(w27Tables, 2027).map((e) => ({
      ...e,
      year: 2027,
      idEvent: `imsa-wiki:2027:${e.round}`,
    }));

    const combinedImsa = [...cal26, ...cal27];
    if (combinedImsa.length > 0) {
      let nextIdx = combinedImsa.findIndex(
        (ev) => new Date(`${ev.dateIso}T23:59:59Z`).getTime() >= now - 86_400_000
      );
      if (nextIdx < 0) nextIdx = combinedImsa.length - 1;

      const active = combinedImsa[nextIdx];
      heroEvent.title = active.name;
      heroEvent.circuit = `${active.circuit}${active.country ? ` • ${active.country}` : ''}`;
      heroEvent.targetDateIso = `${active.dateIso}T18:40:00Z`;
      heroEvent.roundLabel = `Round ${active.round} (${active.year})`;
      heroEvent.round = active.round;
      heroEvent.idEvent = active.idEvent;
      heroEvent.countryCode = active.countryCode !== 'un' ? active.countryCode : baseConfig.defaultCountryCode;

      const calStart = Math.max(0, Math.min(nextIdx, combinedImsa.length - 5));
      const calSlice = combinedImsa.slice(calStart, calStart + 5);
      const upStart = Math.max(0, Math.min(nextIdx, combinedImsa.length - 3));
      const upSlice = combinedImsa.slice(upStart, upStart + 3);

      upcomingList = upSlice.map((ev) => {
        const { month, day } = formatMonthDay(ev.dateIso);
        const isPast = !isUpcomingRaceDate(ev.dateIso, now);
        return {
          name: ev.name,
          city: ev.country || ev.circuit,
          circuitName: ev.circuit,
          month,
          day,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
          cc: ev.countryCode !== 'un' ? ev.countryCode : baseConfig.defaultCountryCode,
          dateIso: ev.dateIso,
          round: ev.round,
          idEvent: ev.idEvent,
        };
      });

      calendarItems = calSlice.map((ev, i) => {
        const gIdx = calStart + i;
        const { month, day } = formatMonthDay(ev.dateIso);
        const isPast = !isUpcomingRaceDate(ev.dateIso, now);
        return {
          dateRange: `${month} ${day}`,
          country: ev.circuit.replace(/\s*(International\s+)?(Raceway|Speedway|Street\s+Circuit|Motorsport\s+Park)/gi, '').trim().slice(0, 16) || ev.name.slice(0, 16),
          cc: ev.countryCode !== 'un' ? ev.countryCode : baseConfig.defaultCountryCode,
          svg: SVG_ROTATION[i % SVG_ROTATION.length],
          live: gIdx === nextIdx,
          raceName: ev.name,
          circuitName: ev.circuit,
          dateIso: ev.dateIso,
          round: ev.round,
          idEvent: ev.idEvent,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
        };
      });

      apiNextEvents = combinedImsa.map((ev) => ({
        strEvent: ev.name,
        strVenue: ev.circuit,
        strCity: ev.country,
        dateEvent: ev.dateIso,
        strStatus: `${ev.year} • Round ${ev.round}${ev.length ? ` • ${ev.length}` : ''}`,
        intRound: ev.round,
        idEvent: ev.idEvent,
        countryCode: ev.countryCode !== 'un' ? ev.countryCode : baseConfig.defaultCountryCode,
      }));

      // Latest completed IMSA race classification (walk backward across 2026 rounds)
      const completed26 = [...cal26].reverse().filter((ev) => !isUpcomingRaceDate(ev.dateIso, now));
      const candidates = completed26.length > 0 ? completed26 : [...cal26].reverse();
      for (const cand of candidates) {
        const cls = extractImsaVenueClassification(w26Tables, {
          roundNumber: Number(cand.round),
          title: cand.name,
          circuitName: cand.circuit,
          length: cand.length,
          classes: cand.classes,
        });
        if (cls.rows.length > 0) {
          latestResults = cls.rows.slice(0, 5);
          latestSubtitle = `Last Event: ${cand.name} • ${cand.circuit}`;
          latestVenue = {
            leagueId,
            title: cand.name,
            circuitName: cand.circuit,
            countryCode: cand.countryCode !== 'un' ? cand.countryCode : baseConfig.defaultCountryCode,
            dateIso: cand.dateIso,
            round: cand.round,
            idEvent: cand.idEvent,
            status: 'COMPLETED',
          };
          apiPastEvents = cls.rows.slice(0, 15).map((r) => ({
            strEvent: `P${r.pos} ${r.name} (${r.team})`,
            dateEvent: r.time,
            strVenue: cand.circuit,
            intRound: cand.round,
          }));
          break;
        }
      }

      liveConnected = true;
      primaryProvider = 'wikipedia';
      provenance = wikiImsa26Res.provenance;
    }

    if (w26Tables.length > 0) {
      driversList = extractImsaDriversStandings(w26Tables);
      constructorsList = extractImsaConstructorsStandings(w26Tables);
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  } else {
    const yr = new Date().getUTCFullYear();
    const [nextRes, pastRes, tableRes, seasonRes] = await Promise.all([
      shield.fetchJson<any>({
        key: `sportsdb:next:${leagueId}`,
        url: `${SPORTSDB_BASE}/eventsnextleague.php?id=${leagueId}`,
        provider: 'thesportsdb',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `sportsdb:past:${leagueId}`,
        url: `${SPORTSDB_BASE}/eventspastleague.php?id=${leagueId}`,
        provider: 'thesportsdb',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `sportsdb:table:${leagueId}`,
        url: `${SPORTSDB_BASE}/lookuptable.php?l=${leagueId}`,
        provider: 'thesportsdb',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `sportsdb:season:${leagueId}:${yr}`,
        url: `${SPORTSDB_BASE}/eventsseason.php?id=${leagueId}&s=${yr}`,
        provider: 'thesportsdb',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force,
      }),
    ]);

    hooks.push(
      toHook(`SportsDB:eventsnextleague(${leagueId})`, 'thesportsdb', nextRes),
      toHook(`SportsDB:eventspastleague(${leagueId})`, 'thesportsdb', pastRes),
      toHook(`SportsDB:lookuptable(${leagueId})`, 'thesportsdb', tableRes),
      toHook(`SportsDB:eventsseason(${leagueId})`, 'thesportsdb', seasonRes)
    );

    const rawNext: any[] = Array.isArray(nextRes.data?.events) ? nextRes.data.events : [];
    const rawSeason: any[] = Array.isArray(seasonRes.data?.events) ? seasonRes.data.events : [];
    const pastEvents: any[] = Array.isArray(pastRes.data?.events) ? pastRes.data.events : [];
    const mergedRaw: any[] = [];
    const pushScheduleUnique = (ev: any) => {
      if (!ev?.strEvent) return;
      if (!mergedRaw.some((m) => m.idEvent === ev.idEvent || (m.strEvent === ev.strEvent && m.dateEvent === ev.dateEvent))) {
        mergedRaw.push(ev);
      }
    };
    pastEvents.forEach(pushScheduleUnique);
    rawNext.forEach(pushScheduleUnique);
    filterRaceEventsOnly(rawSeason).forEach(pushScheduleUnique);
    mergedRaw.sort((a, b) => String(a?.dateEvent || '').localeCompare(String(b?.dateEvent || '')));

    const nextEvents = mergedRaw.length > 0 ? mergedRaw : rawNext;
    const tableRows: any[] = Array.isArray(tableRes.data?.table) ? tableRes.data.table : [];

    apiNextEvents = nextEvents;
    apiPastEvents = pastEvents;

    if (nextEvents.length > 0 && nextEvents[0]?.strEvent) {
      const ev = nextEvents[0];
      heroEvent.title = ev.strEvent;
      heroEvent.circuit = ev.strVenue || ev.strCity || ev.strCountry || baseConfig.displayTitle;
      heroEvent.targetDateIso = ev.strTimestamp || (ev.dateEvent ? `${ev.dateEvent}T14:00:00Z` : undefined);
      heroEvent.roundLabel = ev.intRound ? `Round ${ev.intRound}` : 'Upcoming';
      heroEvent.round = ev.intRound;
      heroEvent.idEvent = ev.idEvent;
      const cc = guessCountryCode(`${ev.strEvent} ${ev.strCountry || ''} ${ev.strCity || ''}`);
      if (cc !== 'un') heroEvent.countryCode = cc;
      liveConnected = true;
      primaryProvider = 'thesportsdb';
      provenance = nextRes.provenance;

      upcomingList = nextEvents.slice(0, 3).map((e: any) => {
        const { month, day } = formatMonthDay(e.dateEvent);
        const cCode = guessCountryCode(`${e.strEvent} ${e.strCountry || ''} ${e.strCity || ''}`);
        const isPast = e.dateEvent ? !isUpcomingRaceDate(e.dateEvent, now) : false;
        return {
          name: e.strEvent,
          city: e.strCity || e.strVenue || e.strCountry || 'Circuit',
          circuitName: e.strVenue || e.strCity || e.strCountry || 'Official Circuit',
          month,
          day,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
          cc: cCode !== 'un' ? cCode : baseConfig.defaultCountryCode,
          dateIso: e.dateEvent,
          round: e.intRound,
          idEvent: e.idEvent,
        };
      });

      calendarItems = nextEvents.slice(0, 5).map((e: any, idx: number) => {
        const { month, day } = formatMonthDay(e.dateEvent);
        const cCode = guessCountryCode(`${e.strEvent} ${e.strCountry || ''} ${e.strCity || ''}`);
        const isPast = e.dateEvent ? !isUpcomingRaceDate(e.dateEvent, now) : false;
        return {
          dateRange: `${month} ${day}`,
          country: e.strCountry || e.strCity || e.strEvent.slice(0, 14),
          cc: cCode !== 'un' ? cCode : baseConfig.defaultCountryCode,
          svg: SVG_ROTATION[idx % SVG_ROTATION.length],
          live: idx === 0,
          raceName: e.strEvent,
          circuitName: e.strVenue || e.strCity || e.strCountry || 'Official Circuit',
          dateIso: e.dateEvent,
          round: e.intRound,
          idEvent: e.idEvent,
          status: isPast ? 'COMPLETED' : 'UPCOMING',
        };
      });
    } else if (pastEvents.length > 0 && pastEvents[0]?.strEvent) {
      const ev = pastEvents[0];
      heroEvent.title = ev.strEvent;
      heroEvent.circuit = ev.strVenue || ev.strCity || ev.strCountry || baseConfig.displayTitle;
      heroEvent.targetDateIso = ev.strTimestamp || (ev.dateEvent ? `${ev.dateEvent}T14:00:00Z` : undefined);
      heroEvent.roundLabel = 'Latest Round';
      heroEvent.round = ev.intRound;
      heroEvent.idEvent = ev.idEvent;
      const cc = guessCountryCode(`${ev.strEvent} ${ev.strCountry || ''} ${ev.strCity || ''}`);
      if (cc !== 'un') heroEvent.countryCode = cc;
    }

    if (tableRows.length > 0) {
      driversList = tableRows.slice(0, 15).map((row: any, idx: number) => {
        const st = getTeamStyle(row.strTeam || '');
        return {
          pos: Number(row.intRank) || idx + 1,
          name: row.strTeam || `Entry ${idx + 1}`,
          team: row.strDescription || baseConfig.displayTitle,
          color: st.color,
          badge: st.badge,
          pts: Number(row.intPoints) || 0,
        };
      });
      liveConnected = true;
      primaryProvider = 'thesportsdb';
      if (provenance === 'UNAVAILABLE') provenance = tableRes.provenance;
    }

    if (pastEvents.length > 0 && pastEvents[0]?.strEvent) {
      const past0 = pastEvents[0];
      const pastCc = guessCountryCode(`${past0.strEvent} ${past0.strCountry || ''} ${past0.strCity || ''}`);
      latestSubtitle = `Last Event: ${past0.strEvent} • ${past0.strVenue || past0.dateEvent || 'Completed'}`;
      latestVenue = {
        leagueId,
        title: past0.strEvent,
        circuitName: past0.strVenue || past0.strCity || past0.strCountry || baseConfig.displayTitle,
        countryCode: pastCc !== 'un' ? pastCc : baseConfig.defaultCountryCode,
        dateIso: past0.dateEvent,
        round: past0.intRound,
        idEvent: past0.idEvent,
        status: 'COMPLETED',
      };
      latestResults = pastEvents.slice(0, 5).map((e: any, idx: number) => {
        const st = getTeamStyle(e.strEvent || '');
        return {
          pos: idx + 1,
          name: e.strEvent,
          team: e.strVenue || e.strCountry || baseConfig.displayTitle,
          color: st.color,
          badge: e.intRound ? `R${e.intRound}` : 'RES',
          time: e.dateEvent || 'Done',
        };
      });
      liveConnected = true;
      if (provenance === 'UNAVAILABLE') provenance = pastRes.provenance;
    }

    earliestFreshUntil = now + TTL.STANDINGS_FRESH;
  }

  const providerLabelMap: Record<ProviderId, string> = {
    jolpica: 'Jolpica + OpenF1 + ESPN Shield',
    espn: 'ESPN Public CDN + Shield',
    openf1: 'OpenF1 + Shield',
    openwec: 'OpenWEC + Wikipedia Shield',
    motogp: 'MotoGP Pulselive + Shield',
    formulae: 'Formula E ICS + Wikipedia Shield',
    wikipedia: 'Wikipedia Motorsport + Shield',
    thesportsdb: `TheSportsDB (${SPORTSDB_KEY === '123' ? 'Key 123' : 'Supporter'}) + Shield`,
    none: 'No Live Feed Available',
  };

  return {
    leagueId,
    config: baseConfig,
    heroEvent,
    heroSource: `${providerLabelMap[primaryProvider]} • ${provenance}`,
    provenance,
    primaryProvider,
    fetchedAt: now,
    freshUntil: earliestFreshUntil,
    driversList,
    constructorsList,
    upcomingList,
    latestResults,
    latestSubtitle,
    latestVenue,
    calendarItems,
    apiNextEvents,
    apiPastEvents,
    telemetrySamples,
    telemetryLabel,
    telemetryNotice,
    sectorTiming,
    f1WeekendContext,
    hooks,
    liveConnected,
  };
}

export interface VenueResultsQuery {
  round?: string;
  eventRef?: string;
  idEvent?: string;
  venue?: string;
  title?: string;
  date?: string;
}

export async function getVenueRaceResults(
  leagueId: string,
  query: VenueResultsQuery,
  force = false
): Promise<VenueRaceResultSnapshot> {
  const baseConfig = getSeedConfigForLeague(leagueId);
  const safeTitle = (query.title || baseConfig.displayTitle).trim();
  const safeVenue = (query.venue || baseConfig.displayTitle).trim();
  const safeDate = (query.date || '').trim() || undefined;
  const ccGuess = guessCountryCode(`${safeTitle} ${safeVenue}`);
  const defaultCc = ccGuess !== 'un' ? ccGuess : baseConfig.defaultCountryCode;

  if (leagueId === '4370') {
    const cleanRound = (query.round || 'last').replace(/[^0-9]/g, '') || 'last';
    if (cleanRound !== 'last' && safeDate && isUpcomingRaceDate(safeDate)) {
      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: `Round ${cleanRound}`,
        round: cleanRound,
        status: 'UPCOMING',
        sourceLabel: `Jolpica-F1 • Scheduled`,
        provenance: 'LIVE_FRESH',
        notice: `Race not yet run (Scheduled ${safeDate.slice(0, 10)}) at ${safeVenue}.`,
        rows: [],
      };
    }

    const res = await shield.fetchJson<any>({
      key: `jolpica:roundResults:${cleanRound}`,
      url: `${JOLPICA_BASE}/current/${cleanRound}/results.json`,
      provider: 'jolpica',
      freshMs: cleanRound === 'last' ? TTL.STANDINGS_FRESH : TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      force,
    });

    const parsed = parseJolpicaRaceResults(res.data, leagueId, res.provenance);
    if (parsed) {
      if (parsed.status === 'COMPLETED') {
        const winner = parsed.rows[0];
        const flRow = parsed.rows.find((r) => Boolean(r.fastestLap));
        parsed.telemetry = await getF1HistoricalTelemetry(
          {
            dateIso: parsed.dateIso,
            title: parsed.title,
            circuitName: parsed.circuitName,
            locality: parsed.locality,
            winnerDriverNumber: winner?.driverNumber,
            winnerName: winner?.name,
            fastestLapStr: flRow?.fastestLap,
          },
          force
        );
      }
      return parsed;
    }

    return {
      leagueId,
      title: safeTitle,
      circuitName: safeVenue,
      countryCode: defaultCc,
      dateIso: safeDate,
      roundLabel: cleanRound !== 'last' ? `Round ${cleanRound}` : undefined,
      round: cleanRound !== 'last' ? cleanRound : undefined,
      status: safeDate && isUpcomingRaceDate(safeDate) ? 'UPCOMING' : 'UNAVAILABLE',
      sourceLabel: `Jolpica-F1 • ${safeVenue}`,
      provenance: res.provenance,
      notice:
        safeDate && isUpcomingRaceDate(safeDate)
          ? `Race not yet run (Scheduled ${safeDate.slice(0, 10)}) at ${safeVenue}.`
          : `No official classification published yet for ${safeVenue}.`,
      rows: [],
      teamRows: [],
    };
  }

  if (ESPN_SLUG_BY_LEAGUE[leagueId]) {
    const slug = ESPN_SLUG_BY_LEAGUE[leagueId];
    const safeRef = isAllowedEspnRef(query.eventRef);
    if (!safeRef) {
      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: query.round ? `Round ${query.round}` : undefined,
        status: safeDate && isUpcomingRaceDate(safeDate) ? 'UPCOMING' : 'UNAVAILABLE',
        sourceLabel: `ESPN Core • ${safeVenue}`,
        provenance: 'UNAVAILABLE',
        notice: `Select a scheduled event with an official ESPN race reference to inspect classification.`,
        rows: [],
        teamRows: [],
      };
    }

    const eventId = extractEspnEventId(safeRef) || 'event';
    const evRes = await shield.fetchJson<any>({
      key: `espn:core:${slug}:event:${eventId}`,
      url: safeRef,
      provider: 'espn',
      freshMs: TTL.STANDINGS_FRESH,
      staleMs: TTL.STANDINGS_STALE,
      force,
    });

    const evData = evRes.data;
    const competitionsList: any[] = Array.isArray(evData?.competitions) ? evData.competitions : [];
    const comp =
      competitionsList.find((c: any) => /race/i.test(String(c?.type?.text || ''))) ||
      competitionsList[competitionsList.length - 1] ||
      competitionsList[0];
    const circuitName =
      evData?.circuit?.fullName || comp?.venue?.fullName || safeVenue || safeTitle;
    const resolvedTitle = evData?.name || safeTitle;
    const resolvedDate = evData?.date?.slice(0, 10) || safeDate?.slice(0, 10);
    const resolvedCc = guessCountryCode(`${resolvedTitle} ${circuitName}`);

    const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
    const hasCompletedOrder =
      competitors.length > 0 &&
      (competitors.some((c: any) => Boolean(c.winner)) ||
        (resolvedDate ? !isUpcomingRaceDate(resolvedDate) : false));

    if (!hasCompletedOrder) {
      return {
        leagueId,
        title: resolvedTitle,
        circuitName,
        countryCode: resolvedCc !== 'un' ? resolvedCc : defaultCc,
        dateIso: resolvedDate,
        roundLabel: query.round ? `Round ${query.round}` : undefined,
        round: query.round,
        status: 'UPCOMING',
        sourceLabel: `ESPN Core • ${circuitName}`,
        provenance: evRes.provenance,
        notice: resolvedDate
          ? `Race not yet run (Scheduled ${resolvedDate}) at ${circuitName}.`
          : `Official classification not yet published for ${circuitName}.`,
        rows: [],
        teamRows: [],
      };
    }

    const sorted = [...competitors].sort(
      (a, b) => (Number(a.order) || 999) - (Number(b.order) || 999)
    );
    const rows: RaceResultEntry[] = await Promise.all(
      sorted.slice(0, 30).map(async (c: any, idx: number) => {
        const mfg = c.vehicle?.team || c.vehicle?.manufacturer || baseConfig.displayTitle;
        const style = getTeamStyle(mfg);
        let driverName = `Car #${c.vehicle?.number || idx + 1}`;
        const athleteUrl = isAllowedEspnRef(c.athlete?.$ref);
        if (athleteUrl) {
          const aid = athleteUrl.match(/athletes\/(\d+)/)?.[1] || `a${idx}`;
          const aRes = await shield.fetchJson<any>({
            key: `espn:core:athlete:${slug}:${aid}`,
            url: athleteUrl,
            provider: 'espn',
            freshMs: TTL.LEAGUES_FRESH,
            staleMs: TTL.LEAGUES_STALE,
            force: false,
          });
          if (aRes.data?.shortName || aRes.data?.displayName) {
            driverName = aRes.data.shortName || aRes.data.displayName;
          }
        }
        const pos = Number(c.order) || idx + 1;
        return {
          pos,
          name: driverName,
          team: mfg,
          color: style.color,
          badge: style.badge,
          time: pos === 1 && c.winner ? 'Winner' : `P${pos}`,
          driverNumber: c.vehicle?.number ? String(c.vehicle.number) : undefined,
        };
      })
    );

    const highlights: TelemetryHighlight[] = [];
    const winStatsUrl = isAllowedEspnRef(sorted[0]?.statistics?.$ref);
    if (winStatsUrl) {
      const wStatRes = await shield.fetchJson<any>({
        key: `espn:core:winStats:${slug}:${eventId}`,
        url: winStatsUrl,
        provider: 'espn',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        force: false,
      });
      const statsArr: any[] = wStatRes.data?.splits?.categories?.[1]?.stats ||
        wStatRes.data?.splits?.categories?.flatMap((cat: any) => cat?.stats || []) ||
        [];
      const findStat = (n: string) => statsArr.find((s: any) => s?.name === n)?.displayValue;
      const lapsComp = findStat('lapsCompleted');
      const lapsLed = findStat('lapsLead');
      const champPts = findStat('championshipPts');
      if (lapsComp) highlights.push({ label: 'Race Distance', value: `${lapsComp} Laps` });
      if (lapsLed) highlights.push({ label: 'Winner Laps Led', value: `${lapsLed} Laps`, detail: rows[0]?.name });
      if (champPts) highlights.push({ label: 'Winner Points', value: `${champPts} pts` });
      if (sorted[0]?.vehicle?.manufacturer) {
        highlights.push({ label: 'Winning Engine / Make', value: String(sorted[0].vehicle.manufacturer) });
      }
    }

    const teamRows = aggregateTeamResultsFromRows(rows, {
      leagueId,
      ignoreGenericTeamNames: [baseConfig.displayTitle],
    });

    return {
      leagueId,
      title: resolvedTitle,
      circuitName,
      countryCode: resolvedCc !== 'un' ? resolvedCc : defaultCc,
      dateIso: resolvedDate,
      roundLabel: query.round ? `Round ${query.round}` : undefined,
      round: query.round,
      status: 'COMPLETED',
      sourceLabel: `ESPN Core • ${circuitName}`,
      provenance: evRes.provenance,
      rows,
      teamRows,
      telemetry: {
        available: highlights.length > 0,
        sourceLabel: `ESPN Race Statistics • ${resolvedTitle}`,
        driverLabel: rows[0]?.name,
        teamColor: rows[0]?.color,
        samples: [],
        highlights,
        note: 'High-frequency car telemetry sensors are not published via public ESPN feeds; official race distance & lap statistics shown above.',
      },
    };
  }

  // OpenWEC (4413 - FIA WEC)
  if (leagueId === '4413' && query.idEvent?.startsWith('openwec-session:')) {
    const sesId = isValidNumericId(query.idEvent.replace('openwec-session:', ''));
    if (sesId) {
      if (safeDate && isUpcomingRaceDate(safeDate)) {
        return {
          leagueId,
          title: safeTitle,
          circuitName: safeVenue,
          countryCode: defaultCc,
          dateIso: safeDate,
          roundLabel: query.round ? `Round ${query.round}` : undefined,
          round: query.round,
          status: 'UPCOMING',
          sourceLabel: `OpenWEC • Scheduled`,
          provenance: 'LIVE_FRESH',
          notice: `Race not yet run (Scheduled ${safeDate}) at ${safeVenue}.`,
          rows: [],
          teamRows: [],
        };
      }
      const [res, stintsRes] = await Promise.all([
        shield.fetchJson<any[]>({
          key: `openwec:session:${sesId}:results`,
          url: `https://api.openwec.com/api/v1/sessions/${sesId}/results`,
          provider: 'openwec',
          freshMs: TTL.STANDINGS_FRESH,
          staleMs: TTL.STANDINGS_STALE,
          force,
        }),
        shield.fetchJson<any[]>({
          key: `openwec:session:${sesId}:stints`,
          url: `https://api.openwec.com/api/v1/sessions/${sesId}/stints`,
          provider: 'openwec',
          freshMs: TTL.SCHEDULE_FRESH,
          staleMs: TTL.SCHEDULE_STALE,
          force,
        }),
      ]);
      const rawResults = Array.isArray(res.data) ? res.data : [];
      const rawStints = Array.isArray(stintsRes.data) ? stintsRes.data : [];
      const rows = parseOpenWecResults(rawResults, baseConfig.displayTitle);
      const teamRows = aggregateTeamResultsFromRows(rows, {
        leagueId,
        ignoreGenericTeamNames: [baseConfig.displayTitle],
      });

      const highlights: TelemetryHighlight[] = [];
      const bestFlRow = rawResults.reduce(
        (b: any, r: any) =>
          r?.fl_time_s && (!b || Number(r.fl_time_s) < Number(b.fl_time_s)) ? r : b,
        null
      );
      if (bestFlRow?.fl_time_s) {
        highlights.push({
          label: 'Fastest Race Lap',
          value: formatSecondsClock(Number(bestFlRow.fl_time_s)),
          detail: `#${bestFlRow.car_number || ''} ${bestFlRow.team || ''}`.trim(),
        });
      }
      const topSpeedRow = rawResults.reduce(
        (b: any, r: any) =>
          r?.fl_kph && (!b || Number(r.fl_kph) > Number(b.fl_kph)) ? r : b,
        null
      );
      if (topSpeedRow?.fl_kph) {
        highlights.push({
          label: 'Fastest Lap Avg Speed',
          value: `${Number(topSpeedRow.fl_kph).toFixed(1)} km/h`,
          detail: topSpeedRow.team || undefined,
        });
      }
      if (rawResults[0]?.laps_completed) {
        highlights.push({
          label: 'Winning Distance',
          value: `${rawResults[0].laps_completed} Laps`,
          detail: rawResults[0].total_time_s
            ? formatSecondsClock(Number(rawResults[0].total_time_s))
            : undefined,
        });
      }
      const fastestStint = rawStints.reduce(
        (b: any, s: any) =>
          s?.baseline_pace_s && Number(s.baseline_pace_s) > 40 && (!b || Number(s.baseline_pace_s) < Number(b.baseline_pace_s))
            ? s
            : b,
        null
      );
      if (fastestStint?.baseline_pace_s) {
        highlights.push({
          label: 'Best Stint Baseline Pace',
          value: formatSecondsClock(Number(fastestStint.baseline_pace_s)),
          detail: `#${fastestStint.car_number || ''} ${fastestStint.team || ''} (${rawStints.length} stints)`.trim(),
        });
      }

      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: query.round ? `Round ${query.round}` : undefined,
        round: query.round,
        status: rows.length > 0 ? 'COMPLETED' : 'UNAVAILABLE',
        sourceLabel: `OpenWEC API • ${safeVenue}`,
        provenance: res.provenance,
        notice: rows.length === 0 ? `No classification published yet for ${safeVenue}.` : undefined,
        rows,
        teamRows,
        telemetry:
          rows.length > 0
            ? {
                available: highlights.length > 0,
                sourceLabel: `OpenWEC Endurance Timing & Stint Telemetry • ${safeVenue}`,
                driverLabel: rows[0]?.name,
                teamColor: rows[0]?.color,
                samples: [],
                highlights,
                note: 'Onboard pedal traces are not published in OpenWEC; official fastest-lap speeds and stint baseline pace telemetry shown above.',
              }
            : undefined,
      };
    }
  }

  // MotoGP Pulselive + Wikipedia fallback (4407)
  if (leagueId === '4407') {
    if (safeDate && isUpcomingRaceDate(safeDate)) {
      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: query.round ? `Round ${query.round}` : undefined,
        round: query.round,
        status: 'UPCOMING',
        sourceLabel: `MotoGP Pulselive • Scheduled`,
        provenance: 'LIVE_FRESH',
        notice: `Race not yet run (Scheduled ${safeDate}) at ${safeVenue}.`,
        rows: [],
        teamRows: [],
      };
    }
    if (query.idEvent?.startsWith('motogp:')) {
      const parts = query.idEvent.split(':');
      const evUuid = isValidUuid(parts[1]);
      const catUuid = isValidUuid(parts[2]);
      if (evUuid && catUuid) {
        const MOTOGP_BASE = 'https://api.motogp.pulselive.com/motogp/v1';
        const sesRes = await shield.fetchJson<any[]>({
          key: `motogp:sessions:${evUuid}:${catUuid}`,
          url: `${MOTOGP_BASE}/results/sessions?eventUuid=${evUuid}&categoryUuid=${catUuid}`,
          provider: 'motogp',
          freshMs: TTL.SCHEDULE_FRESH,
          staleMs: TTL.SCHEDULE_STALE,
          force,
        });
        const sessions = Array.isArray(sesRes.data) ? sesRes.data : [];
        const rac = sessions.find((s: any) => s?.type === 'RAC') || sessions[sessions.length - 1];
        const racUuid = isValidUuid(rac?.id);
        if (racUuid) {
          const clsRes = await shield.fetchJson<any>({
            key: `motogp:cls:${racUuid}`,
            url: `${MOTOGP_BASE}/results/session/${racUuid}/classification?test=false`,
            provider: 'motogp',
            freshMs: TTL.SCHEDULE_FRESH,
            staleMs: TTL.SCHEDULE_STALE,
            force,
          });
          const rows = parseMotoGpPulseliveClassification(clsRes.data);
          const teamRows = aggregateTeamResultsFromRows(rows, {
            leagueId,
            ignoreGenericTeamNames: ['MotoGP', 'MotoGP Team'],
          });

          const highlights: TelemetryHighlight[] = [];
          const records: any[] = Array.isArray(clsRes.data?.records) ? clsRes.data.records : [];
          const flRec = records.find((r) => r?.type === 'fastestLap');
          const poleRec = records.find((r) => r?.type === 'poleLap');
          if (flRec?.bestLap?.time) {
            highlights.push({
              label: 'Fastest Race Lap',
              value: `${flRec.bestLap.time}${flRec.speed ? ` (${flRec.speed} km/h)` : ''}`,
              detail: flRec.rider?.full_name || undefined,
            });
          }
          if (poleRec?.bestLap?.time) {
            highlights.push({
              label: 'Pole Position Lap',
              value: `${poleRec.bestLap.time}${poleRec.speed ? ` (${poleRec.speed} km/h)` : ''}`,
              detail: poleRec.rider?.full_name || undefined,
            });
          }
          const winAvg = clsRes.data?.classification?.[0]?.average_speed;
          if (winAvg) {
            highlights.push({
              label: 'Winner Average Speed',
              value: `${winAvg} km/h`,
              detail: rows[0]?.name,
            });
          }

          return {
            leagueId,
            title: safeTitle,
            circuitName: safeVenue,
            countryCode: defaultCc,
            dateIso: safeDate,
            roundLabel: query.round ? `Round ${query.round}` : undefined,
            round: query.round,
            status: rows.length > 0 ? 'COMPLETED' : 'UNAVAILABLE',
            sourceLabel: `MotoGP Pulselive • ${safeVenue}`,
            provenance: clsRes.provenance,
            notice: rows.length === 0 ? `Classification unavailable for ${safeVenue}.` : undefined,
            rows,
            teamRows,
            telemetry:
              rows.length > 0
                ? {
                    available: highlights.length > 0,
                    sourceLabel: `MotoGP Pulselive Race Timing & Speeds • ${safeVenue}`,
                    driverLabel: rows[0]?.name,
                    teamColor: rows[0]?.color,
                    samples: [],
                    highlights,
                    note: 'MotoGP ECU telemetry streams are restricted; official race fastest lap, pole lap, and average speeds shown above.',
                  }
                : undefined,
          };
        }
      }
    }

    // Fallback to Wikipedia MotoGP round matrix + report if Pulselive eventUuid wasn't mapped
    const roundNum = Number(isValidNumericId(query.round) || 0);
    if (roundNum > 0) {
      const wikiMgpRes = await shield.fetchJson<string>({
        key: 'wiki:motogp:2026',
        url: `https://en.wikipedia.org/w/api.php?action=parse&page=2026_MotoGP_World_Championship&prop=text&format=json&origin=*`,
        provider: 'wikipedia',
        freshMs: TTL.SCHEDULE_FRESH,
        staleMs: TTL.SCHEDULE_STALE,
        timeoutMs: 9000,
        force,
        transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
      });
      const wTables = parseWikipediaTables(
        typeof wikiMgpRes.data === 'string' ? wikiMgpRes.data : ''
      );
      const rows = extractWikiVenueResults(wTables, {
        roundNumber: roundNum,
        circuitName: safeVenue,
        defaultTeamLabel: 'MotoGP',
      });
      const teamRows = aggregateTeamResultsFromRows(rows, {
        leagueId,
        ignoreGenericTeamNames: ['MotoGP', 'MotoGP Team'],
      });
      const report = extractWikiRoundReport(wTables, roundNum);
      const highlights: TelemetryHighlight[] = [];
      if (report?.polePosition) highlights.push({ label: 'Pole Position', value: report.polePosition });
      if (report?.fastestLap) highlights.push({ label: 'Fastest Lap', value: report.fastestLap });
      if (report?.winningManufacturer) highlights.push({ label: 'Winning Bike', value: report.winningManufacturer });

      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: `Round ${roundNum}`,
        round: query.round,
        status: rows.length > 0 ? 'COMPLETED' : 'UNAVAILABLE',
        sourceLabel: `MotoGP Classification • ${safeVenue}`,
        provenance: wikiMgpRes.provenance,
        notice: rows.length === 0 ? `Classification unavailable for ${safeVenue}.` : undefined,
        rows,
        teamRows,
        telemetry: highlights.length > 0
          ? {
              available: true,
              sourceLabel: `MotoGP Race Report • ${safeVenue}`,
              samples: [],
              highlights,
            }
          : undefined,
      };
    }
  }

  // Formula E (4371) Wikipedia round matrix classification + team roster enrichment
  if (leagueId === '4371' && query.idEvent?.startsWith('fe-wiki:')) {
    const [, seasonTag, roundStr] = query.idEvent.split(':');
    const roundNum = Number(isValidNumericId(roundStr) || query.round || 0);
    if (seasonTag === 's13' || (safeDate && isUpcomingRaceDate(safeDate))) {
      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: roundNum ? `Round ${roundNum}` : undefined,
        round: query.round,
        status: 'UPCOMING',
        sourceLabel: `Formula E Official • Scheduled`,
        provenance: 'LIVE_FRESH',
        notice: `Race not yet run (Scheduled ${safeDate || 'TBD'}) at ${safeVenue}.`,
        rows: [],
        teamRows: [],
      };
    }
    const wikiFe12Res = await shield.fetchJson<string>({
      key: 'wiki:fe:s12',
      url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
        '2025–26_Formula_E_World_Championship'
      )}&prop=text&format=json&origin=*`,
      provider: 'wikipedia',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 9000,
      force,
      transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
    });
    const wTables = parseWikipediaTables(
      typeof wikiFe12Res.data === 'string' ? wikiFe12Res.data : ''
    );
    const rows = extractWikiVenueResults(wTables, {
      roundNumber: roundNum,
      circuitName: safeVenue,
      defaultTeamLabel: 'Formula E',
    });
    const teamRows = aggregateTeamResultsFromRows(rows, {
      leagueId,
      ignoreGenericTeamNames: ['Formula E'],
    });
    const report = extractWikiRoundReport(wTables, roundNum);
    const highlights: TelemetryHighlight[] = [];
    if (report?.polePosition) highlights.push({ label: 'Julius Baer Pole Position', value: report.polePosition });
    if (report?.fastestLap) highlights.push({ label: 'Fastest Lap', value: report.fastestLap });
    if (report?.winningTeam) highlights.push({ label: 'Winning Team', value: report.winningTeam });
    if (report?.winningManufacturer) highlights.push({ label: 'Winning Powertrain', value: report.winningManufacturer });

    return {
      leagueId,
      title: safeTitle,
      circuitName: safeVenue,
      countryCode: defaultCc,
      dateIso: safeDate,
      roundLabel: roundNum ? `Round ${roundNum}` : undefined,
      round: query.round,
      status: rows.length > 0 ? 'COMPLETED' : 'UNAVAILABLE',
      sourceLabel: `Formula E Classification • ${safeVenue}`,
      provenance: wikiFe12Res.provenance,
      notice:
        rows.length === 0
          ? `Per-driver finishing order not yet published for ${safeVenue}.`
          : undefined,
      rows,
      teamRows,
      telemetry: highlights.length > 0
        ? {
            available: true,
            sourceLabel: `Formula E E-Prix Session Highlights • ${safeVenue}`,
            samples: [],
            highlights,
            note: 'FIA Formula E GEN3 Evo onboard telemetry packets are private to teams; official Pole, Fastest Lap, and Powertrain winners shown above.',
          }
        : undefined,
    };
  }

  // IMSA WeatherTech SportsCar Championship (imsa) multi-class + team classification & winners
  if (leagueId === 'imsa') {
    const parts = (query.idEvent || '').split(':');
    const seasonYear = parts[1] === '2027' ? 2027 : 2026;
    const roundNum = Number(isValidNumericId(parts[2]) || isValidNumericId(query.round) || 0);
    if (seasonYear === 2027 || (safeDate && isUpcomingRaceDate(safeDate))) {
      return {
        leagueId,
        title: safeTitle,
        circuitName: safeVenue,
        countryCode: defaultCc,
        dateIso: safeDate,
        roundLabel: roundNum ? `Round ${roundNum}` : undefined,
        round: query.round || (roundNum ? String(roundNum) : undefined),
        status: 'UPCOMING',
        sourceLabel: `IMSA Official • Scheduled`,
        provenance: 'LIVE_FRESH',
        notice: `Race not yet run (Scheduled ${safeDate || 'TBD'}) at ${safeVenue}.`,
        rows: [],
        teamRows: [],
      };
    }

    const wikiImsa26Res = await shield.fetchJson<string>({
      key: 'wiki:imsa:2026',
      url: `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(
        '2026_IMSA_SportsCar_Championship'
      )}&prop=text&format=json&origin=*`,
      provider: 'wikipedia',
      freshMs: TTL.SCHEDULE_FRESH,
      staleMs: TTL.SCHEDULE_STALE,
      timeoutMs: 9000,
      force,
      transform: (raw: any) => String(raw?.parse?.text?.['*'] || ''),
    });

    const wTables = parseWikipediaTables(
      typeof wikiImsa26Res.data === 'string' ? wikiImsa26Res.data : ''
    );
    const calEvents = extractWikiCalendarEvents(wTables, 2026);
    const calMatch = calEvents.find(
      (ev) =>
        (roundNum > 0 && Number(ev.round) === roundNum) ||
        ev.name.toLowerCase() === safeTitle.toLowerCase()
    );
    const resolvedRound = roundNum || (calMatch ? Number(calMatch.round) : undefined);

    const parsed = extractImsaVenueClassification(wTables, {
      roundNumber: resolvedRound,
      title: calMatch?.name || safeTitle,
      circuitName: calMatch?.circuit || safeVenue,
      length: calMatch?.length,
      classes: calMatch?.classes,
    });

    return {
      leagueId,
      title: calMatch?.name || safeTitle,
      circuitName: calMatch?.circuit || safeVenue,
      countryCode: calMatch?.countryCode && calMatch.countryCode !== 'un' ? calMatch.countryCode : defaultCc,
      dateIso: calMatch?.dateIso || safeDate,
      roundLabel: resolvedRound ? `Round ${resolvedRound}` : undefined,
      round: resolvedRound ? String(resolvedRound) : query.round,
      status: parsed.rows.length > 0 ? 'COMPLETED' : 'UNAVAILABLE',
      sourceLabel: `IMSA WeatherTech Classification • ${calMatch?.circuit || safeVenue}`,
      provenance: wikiImsa26Res.provenance,
      notice:
        parsed.rows.length === 0
          ? `Multi-class classification not yet published for ${safeVenue}.`
          : undefined,
      rows: parsed.rows,
      teamRows: parsed.teamRows,
      telemetry:
        parsed.highlights.length > 0
          ? {
              available: true,
              sourceLabel: `IMSA Endurance Race Summary • ${calMatch?.circuit || safeVenue}`,
              driverLabel: parsed.rows[0]?.name,
              teamColor: parsed.rows[0]?.color,
              samples: [],
              highlights: parsed.highlights,
              note: 'Live IMSA Alkamel telemetry packets are active only during track sessions; official multi-class race winners and endurance duration shown above.',
            }
          : undefined,
    };
  }

  // TheSportsDB series: lookup event details + optional eventresults if idEvent provided
  const cleanEventId = (query.idEvent || '').replace(/[^0-9]/g, '');
  if (cleanEventId) {
    const [evRes, resultsRes] = await Promise.all([
      shield.fetchJson<any>({
        key: `sportsdb:event:${cleanEventId}`,
        url: `${SPORTSDB_BASE}/lookupevent.php?id=${cleanEventId}`,
        provider: 'thesportsdb',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
      shield.fetchJson<any>({
        key: `sportsdb:eventresults:${cleanEventId}`,
        url: `${SPORTSDB_BASE}/eventresults.php?id=${cleanEventId}`,
        provider: 'thesportsdb',
        freshMs: TTL.STANDINGS_FRESH,
        staleMs: TTL.STANDINGS_STALE,
        force,
      }),
    ]);

    const ev = evRes.data?.events?.[0];
    const resolvedTitle = ev?.strEvent || safeTitle;
    const circuitName = ev?.strVenue || ev?.strCity || ev?.strCountry || safeVenue;
    const resolvedDate = ev?.dateEvent || safeDate;
    const resolvedCc = guessCountryCode(
      `${resolvedTitle} ${ev?.strCountry || ''} ${ev?.strCity || ''}`
    );

    const apiResultRows: any[] = Array.isArray(resultsRes.data?.results)
      ? resultsRes.data.results
      : [];

    if (apiResultRows.length > 0) {
      const rows: RaceResultEntry[] = apiResultRows.slice(0, 30).map((r: any, idx: number) => {
        const team = r.strTeam || baseConfig.displayTitle;
        const st = getTeamStyle(team);
        return {
          pos: Number(r.intPosition) || idx + 1,
          name: r.strPlayer || r.strAthlete || `Entry ${idx + 1}`,
          team,
          color: st.color,
          badge: st.badge,
          time: r.strDetail || (idx === 0 ? 'Winner' : `P${Number(r.intPosition) || idx + 1}`),
          points:
            r.intPoints !== undefined && r.intPoints !== null && Number.isFinite(Number(r.intPoints))
              ? Number(r.intPoints)
              : undefined,
        };
      });
      const teamRows = aggregateTeamResultsFromRows(rows, {
        leagueId,
        ignoreGenericTeamNames: [baseConfig.displayTitle, circuitName],
      });
      return {
        leagueId,
        title: resolvedTitle,
        circuitName,
        countryCode: resolvedCc !== 'un' ? resolvedCc : defaultCc,
        dateIso: resolvedDate,
        roundLabel: ev?.intRound ? `Round ${ev.intRound}` : undefined,
        round: ev?.intRound,
        status: 'COMPLETED',
        sourceLabel: `TheSportsDB • ${circuitName}`,
        provenance: resultsRes.provenance,
        rows,
        teamRows,
      };
    }

    const strResult = typeof ev?.strResult === 'string' ? ev.strResult.trim() : '';
    if (strResult) {
      const lines = strResult
        .split(/\r?\n/)
        .map((l: string) => l.trim())
        .filter(Boolean);
      const rows = lines.slice(0, 25).map((line: string, idx: number) => {
        const st = getTeamStyle(line);
        return {
          pos: idx + 1,
          name: line.replace(/^\d+[.)]\s*/, ''),
          team: circuitName,
          color: st.color,
          badge: `P${idx + 1}`,
          time: 'Classified',
        };
      });
      return {
        leagueId,
        title: resolvedTitle,
        circuitName,
        countryCode: resolvedCc !== 'un' ? resolvedCc : defaultCc,
        dateIso: resolvedDate,
        roundLabel: ev?.intRound ? `Round ${ev.intRound}` : undefined,
        round: ev?.intRound,
        status: 'COMPLETED',
        sourceLabel: `TheSportsDB • ${circuitName}`,
        provenance: evRes.provenance,
        rows,
        teamRows: [],
      };
    }

    const isFuture = resolvedDate ? isUpcomingRaceDate(resolvedDate) : false;
    return {
      leagueId,
      title: resolvedTitle,
      circuitName,
      countryCode: resolvedCc !== 'un' ? resolvedCc : defaultCc,
      dateIso: resolvedDate,
      roundLabel: ev?.intRound ? `Round ${ev.intRound}` : undefined,
      round: ev?.intRound,
      status: isFuture ? 'UPCOMING' : 'UNAVAILABLE',
      sourceLabel: `TheSportsDB • ${circuitName}`,
      provenance: evRes.provenance,
      notice: isFuture
        ? `Race not yet run (Scheduled ${resolvedDate}) at ${circuitName}.`
        : `Per-driver finishing order is not published by TheSportsDB free tier for ${resolvedTitle} (${circuitName}).`,
      rows: [],
      teamRows: [],
    };
  }

  return {
    leagueId,
    title: safeTitle,
    circuitName: safeVenue,
    countryCode: defaultCc,
    dateIso: safeDate,
    status: safeDate && isUpcomingRaceDate(safeDate) ? 'UPCOMING' : 'UNAVAILABLE',
    sourceLabel: `${baseConfig.displayTitle} • ${safeVenue}`,
    provenance: 'UNAVAILABLE',
    notice:
      safeDate && isUpcomingRaceDate(safeDate)
        ? `Race not yet run (Scheduled ${safeDate}) at ${safeVenue}.`
        : `No detailed driver classification available for ${safeVenue}.`,
    rows: [],
    teamRows: [],
  };
}

export async function warmPrimarySeries(): Promise<void> {
  try {
    await getSeriesBundle('4370');
    await getSeriesBundle('4373');
    await getSeriesBundle('4393');
  } catch {
    // Warmup errors are non-fatal
  }
}
