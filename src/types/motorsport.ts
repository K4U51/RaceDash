export type ProviderId =
  | 'espn'
  | 'jolpica'
  | 'openf1'
  | 'thesportsdb'
  | 'openwec'
  | 'motogp'
  | 'formulae'
  | 'wikipedia'
  | 'none';

export type CacheProvenance =
  | 'LIVE_FRESH'
  | 'MEMORY_HIT'
  | 'SWR_REVALIDATING'
  | 'STALE_FALLBACK'
  | 'UNAVAILABLE';

export type ViewName =
  | 'overview'
  | 'events'
  | 'standings'
  | 'timing'
  | 'telemetry'
  | 'calendar'
  | 'results'
  | 'api-inspector';

export interface VenueSelection {
  leagueId: string;
  title: string;
  circuitName: string;
  countryCode?: string;
  dateIso?: string;
  round?: string | number;
  eventRef?: string;
  idEvent?: string;
  status?: string;
}

export interface FeaturedEvent {
  title: string;
  circuit: string;
  countryCode: string;
  laps: number | null;
  currentLap: number | null;
  session: string;
  roundLabel: string;
  targetDateIso?: string;
  record: string;
  recordHolder: string;
  round?: string | number;
  eventRef?: string;
  idEvent?: string;
}

export interface StandingEntry {
  pos: number;
  name: string;
  team: string;
  color: string;
  badge: string;
  pts: number;
  carClass?: string;
  mecPts?: number;
}

export interface UpcomingRace {
  name: string;
  city: string;
  circuitName?: string;
  month: string;
  day: string;
  status: 'LIVE' | 'COMPLETED' | 'UPCOMING' | string;
  cc: string;
  dateIso?: string;
  round?: string | number;
  eventRef?: string;
  idEvent?: string;
}

export interface RaceResultEntry {
  pos: number;
  name: string;
  team: string;
  color: string;
  badge: string;
  time: string;
  grid?: string;
  laps?: string;
  fastestLap?: string;
  points?: number;
  driverNumber?: string;
  carClass?: string;
}

export interface TeamResultEntry {
  pos: number;
  team: string;
  color: string;
  badge: string;
  pts: number;
  bestFinish: number;
  driversSummary: string;
  bestTime?: string;
  carClass?: string;
}

export interface TelemetryHighlight {
  label: string;
  value: string;
  detail?: string;
}

export interface F1TyreStint {
  driverNumber: number;
  driverAcronym: string;
  driverName: string;
  teamColor: string;
  stintNumber: number;
  compound: string;
  lapStart: number;
  lapEnd: number;
  tyreAgeAtStart: number;
}

export interface F1PitStopRecord {
  driverNumber: number;
  driverAcronym: string;
  driverName: string;
  teamColor: string;
  lapNumber: number;
  stopDurationSec: number | null;
  pitDurationSec: number | null;
  dateIso: string;
}

export interface F1RaceControlItem {
  dateIso: string;
  lapNumber: number | null;
  category: string;
  flag: string | null;
  scope: string | null;
  message: string;
}

export interface F1WeatherSummary {
  airTempC: number | null;
  trackTempC: number | null;
  humidityPct: number | null;
  windSpeedMs: number | null;
  windDirectionDeg: number | null;
  rainfall: boolean;
  pressureHpa: number | null;
  updatedAtIso?: string;
}

export interface F1DriverOption {
  driverNumber: number;
  acronym: string;
  name: string;
  team: string;
  color: string;
  bestLapTime: number | null;
}

export interface F1WeekendContext {
  sessionKey: number;
  sessionLabel: string;
  weather: F1WeatherSummary | null;
  stints: F1TyreStint[];
  pitStops: F1PitStopRecord[];
  raceControl: F1RaceControlItem[];
  drivers: F1DriverOption[];
}

export interface F1DriverLapTrace {
  driverNumber: number;
  acronym: string;
  name: string;
  team: string;
  color: string;
  lapNumber: number | null;
  lapDuration: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  stSpeed: number | null;
  peakSpeed: number;
  fullThrottlePct: number;
  brakingPct: number;
  samples: TelemetrySample[];
}

export interface F1HeadToHeadComparison {
  sessionKey: number;
  sessionLabel: string;
  driverA: F1DriverLapTrace;
  driverB: F1DriverLapTrace;
  deltas: {
    lapSec: number | null;
    s1Sec: number | null;
    s2Sec: number | null;
    s3Sec: number | null;
    peakSpeedKmh: number;
    fullThrottlePct: number;
  };
  note?: string;
}

export interface PastVenueTelemetry {
  available: boolean;
  sessionKey?: number;
  sourceLabel: string;
  driverLabel?: string;
  teamColor?: string;
  samples: TelemetrySample[];
  sectorTiming?: SectorTimingSnapshot | null;
  highlights: TelemetryHighlight[];
  weekendContext?: F1WeekendContext | null;
  note?: string;
}

export interface VenueRaceResultSnapshot {
  leagueId: string;
  title: string;
  circuitName: string;
  locality?: string;
  countryCode: string;
  dateIso?: string;
  roundLabel?: string;
  round?: string | number;
  status: 'COMPLETED' | 'LIVE' | 'UPCOMING' | 'UNAVAILABLE';
  sourceLabel: string;
  provenance: CacheProvenance;
  notice?: string;
  rows: RaceResultEntry[];
  teamRows?: TeamResultEntry[];
  telemetry?: PastVenueTelemetry;
}

export interface CalendarTrackItem {
  dateRange: string;
  country: string;
  cc: string;
  svg: 'jeddah' | 'miami' | 'imola' | 'monaco' | 'montreal' | 'suzuka';
  live: boolean;
  raceName?: string;
  circuitName?: string;
  dateIso?: string;
  round?: string | number;
  eventRef?: string;
  idEvent?: string;
  status?: string;
}

export interface DriverSectorTiming {
  driverNumber: number;
  acronym: string;
  name: string;
  team: string;
  color: string;
  lapsCompleted: number;
  latestLapNumber: number | null;
  latestS1: number | null;
  latestS2: number | null;
  latestS3: number | null;
  latestLapTime: number | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  bestLapTime: number | null;
  stSpeed: number | null;
  i1Speed: number | null;
  i2Speed: number | null;
  gapToBestSec: number | null;
  isPitOutLap: boolean;
}

export interface SectorTimingSnapshot {
  sessionKey?: number | null;
  sessionName: string;
  circuitName: string;
  countryName: string;
  year: number | null;
  sessionBestS1: number | null;
  sessionBestS2: number | null;
  sessionBestS3: number | null;
  sessionBestLap: number | null;
  rows: DriverSectorTiming[];
  sourceLabel: string;
}

export interface SeriesConfig {
  leagueId: string;
  key: string;
  name: string;
  displayTitle: string;
  tagline: string;
  logoColor: string;
  heroBg: string;
  defaultCountryCode: string;
}

export interface ApiEventRecord {
  strEvent: string;
  strVenue?: string;
  strCity?: string;
  strCountry?: string;
  dateEvent?: string;
  strStatus?: string;
  idEvent?: string;
  intRound?: string | number;
  eventRef?: string;
  countryCode?: string;
}

export interface TelemetrySample {
  speed: number;
  throttle: number;
  brake: number;
  rpm?: number;
  n_gear?: number;
  date?: string;
}

export interface HookTraceRecord {
  hookName: string;
  provider: ProviderId;
  provenance: CacheProvenance;
  status: 'OK' | 'DEGRADED' | 'RATE_LIMITED' | 'FALLBACK';
  ageMs: number;
  ttlMs: number;
  httpStatus?: number;
  error?: string;
}

export interface SeriesBundle {
  leagueId: string;
  config: SeriesConfig;
  heroEvent: FeaturedEvent;
  heroSource: string;
  provenance: CacheProvenance;
  primaryProvider: ProviderId;
  fetchedAt: number;
  freshUntil: number;
  driversList: StandingEntry[];
  constructorsList: StandingEntry[];
  upcomingList: UpcomingRace[];
  latestResults: RaceResultEntry[];
  latestSubtitle: string;
  latestVenue?: VenueSelection | null;
  calendarItems: CalendarTrackItem[];
  apiNextEvents: ApiEventRecord[];
  apiPastEvents: ApiEventRecord[];
  telemetrySamples: TelemetrySample[];
  telemetryLabel: string;
  telemetryNotice?: string;
  sectorTiming: SectorTimingSnapshot | null;
  f1WeekendContext?: F1WeekendContext | null;
  hooks: HookTraceRecord[];
  liveConnected: boolean;
}

export interface ProviderHealthMetrics {
  provider: ProviderId;
  label: string;
  tierDescription: string;
  minSpacingMs: number;
  upstreamCalls: number;
  cacheHits: number;
  swrHits: number;
  coalescedHits: number;
  rateLimitEvents: number;
  errors: number;
  circuitOpenUntil: number | null;
  lastSuccessAt: number | null;
  lastError: string | null;
}

export interface DiagnosticsSnapshot {
  serverTime: number;
  uptimeSeconds: number;
  totalClientRequests: number;
  totalUpstreamCalls: number;
  totalUpstreamSaved: number;
  savingsPercent: number;
  cacheEntriesCount: number;
  diskCacheActive: boolean;
  sportsDbKeyMode: 'public-test-123' | 'custom-supporter';
  providers: ProviderHealthMetrics[];
  recentEntries: Array<{
    key: string;
    provider: ProviderId;
    ageSeconds: number;
    freshRemainingSeconds: number;
    staleRemainingSeconds: number;
    hits: number;
    status: 'FRESH' | 'STALE_SWR' | 'EXPIRED';
  }>;
}
