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
