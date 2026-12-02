import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getSeedConfigForLeague } from './data/seedSeries';
import type {
  DiagnosticsSnapshot,
  SeriesBundle,
  VenueRaceResultSnapshot,
  VenueSelection,
  ViewName,
} from './types/motorsport';
import {
  clearClientCachedSeries,
  getClientCachedSeries,
  setClientCachedSeries,
} from './utils/clientCache';
import { findDefaultVenueSelection } from './utils/venueResults';
import { CalendarStrip } from './components/CalendarStrip';
import { HeroCard } from './components/HeroCard';
import { KeyInfoCard } from './components/KeyInfoCard';
import { LatestResultsCard } from './components/LatestResultsCard';
import { SecondaryViews } from './components/SecondaryViews';
import { SeriesHeader } from './components/SeriesHeader';
import { Sidebar } from './components/Sidebar';
import { StandingsCard } from './components/StandingsCard';
import { TelemetryCard } from './components/TelemetryCard';
import { UpcomingRacesCard } from './components/UpcomingRacesCard';

function buildInitialBundle(leagueId: string): SeriesBundle {
  const cached = getClientCachedSeries(leagueId);
  if (cached) return cached.bundle;

  const cfg = getSeedConfigForLeague(leagueId);
  return {
    leagueId,
    config: cfg,
    heroEvent: {
      title: cfg.displayTitle,
      circuit: 'Syncing Live Feed...',
      countryCode: cfg.defaultCountryCode,
      laps: null,
      currentLap: null,
      session: 'Championship',
      roundLabel: 'Season',
      record: '—',
      recordHolder: '',
    },
    heroSource: 'Shield Cache • Syncing',
    provenance: 'UNAVAILABLE',
    primaryProvider: 'none',
    fetchedAt: 0,
    freshUntil: 0,
    driversList: [],
    constructorsList: [],
    upcomingList: [],
    latestResults: [],
    latestSubtitle: `${cfg.displayTitle} Classification`,
    latestVenue: null,
    calendarItems: [],
    apiNextEvents: [],
    apiPastEvents: [],
    telemetrySamples: [],
    telemetryLabel: leagueId === '4370' ? 'Checking Session' : 'No Stream',
    telemetryNotice:
      leagueId === '4370'
        ? 'Checking whether an F1 session is currently live...'
        : 'Car telemetry stream available for Formula 1 via OpenF1',
    sectorTiming: null,
    f1WeekendContext: null,
    hooks: [],
    liveConnected: false,
  };
}

function getVenueCacheKey(sel: VenueSelection): string {
  return [
    sel.leagueId,
    sel.round ?? '',
    sel.eventRef ?? '',
    sel.idEvent ?? '',
    sel.title.toLowerCase(),
  ].join('|');
}

export default function App() {
  const [leagueId, setLeagueId] = useState<string>('4370');
  const [currentView, setCurrentView] = useState<ViewName>('overview');
  const [standingsMode, setStandingsMode] = useState<'drivers' | 'constructors'>('drivers');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [bundle, setBundle] = useState<SeriesBundle>(() => buildInitialBundle('4370'));
  const [isSyncing, setIsSyncing] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot | null>(null);
  const [discoveredLeagues, setDiscoveredLeagues] = useState<any[]>([]);

  const [selectedVenue, setSelectedVenue] = useState<VenueSelection | null>(null);
  const [venueResults, setVenueResults] = useState<VenueRaceResultSnapshot | null>(null);
  const [isLoadingVenueResults, setIsLoadingVenueResults] = useState(false);
  const venueResultsCacheRef = useRef<Map<string, VenueRaceResultSnapshot>>(new Map());

  const loadDiagnostics = useCallback(async () => {
    try {
      const res = await fetch('/api/diagnostics');
      if (res.ok) {
        const data = (await res.json()) as DiagnosticsSnapshot;
        setDiagnostics(data);
      }
    } catch {
      // Ignore transient diagnostic fetch errors
    }
  }, []);

  const activeSeriesReqRef = useRef(0);
  const activeVenueReqRef = useRef(0);

  const loadVenueResults = useCallback(
    async (selection: VenueSelection, force = false) => {
      const reqId = ++activeVenueReqRef.current;
      setSelectedVenue(selection);
      const cacheKey = getVenueCacheKey(selection);
      const cached = !force ? venueResultsCacheRef.current.get(cacheKey) : undefined;
      if (cached) {
        setVenueResults(cached);
        setIsLoadingVenueResults(false);
        return;
      }

      setIsLoadingVenueResults(true);
      try {
        const params = new URLSearchParams();
        if (selection.round !== undefined) params.set('round', String(selection.round));
        if (selection.eventRef) params.set('eventRef', selection.eventRef);
        if (selection.idEvent) params.set('idEvent', selection.idEvent);
        if (selection.circuitName) params.set('venue', selection.circuitName);
        if (selection.title) params.set('title', selection.title);
        if (selection.dateIso) params.set('date', selection.dateIso);
        if (force) params.set('force', '1');

        const res = await fetch(
          `/api/race-results/${selection.leagueId}?${params.toString()}`
        );
        if (res.ok) {
          const data = (await res.json()) as VenueRaceResultSnapshot;
          venueResultsCacheRef.current.set(cacheKey, data);
          if (reqId === activeVenueReqRef.current) {
            setVenueResults(data);
          }
        }
      } catch {
        // Keep previous state cleanly on transient error
      } finally {
        if (reqId === activeVenueReqRef.current) {
          setIsLoadingVenueResults(false);
          void loadDiagnostics();
        }
      }
    },
    [loadDiagnostics]
  );

  const handleOpenVenueResults = useCallback(
    (selection: VenueSelection) => {
      setCurrentView('results');
      void loadVenueResults(selection);
    },
    [loadVenueResults]
  );

  const loadSeries = useCallback(
    async (targetLeagueId: string, force = false) => {
      const reqId = ++activeSeriesReqRef.current;
      setLeagueId(targetLeagueId);
      setSelectedVenue(null);
      setVenueResults(null);

      // L1 Client Cache check: instant display + zero network call when fresh!
      const l1 = getClientCachedSeries(targetLeagueId);
      if (l1) {
        setBundle(l1.bundle);
        if (l1.isFresh && !force) {
          return;
        }
      } else {
        setBundle(buildInitialBundle(targetLeagueId));
      }

      setIsSyncing(true);
      try {
        const url = force
          ? `/api/series/${targetLeagueId}?force=1`
          : `/api/series/${targetLeagueId}`;
        const res = await fetch(url);
        if (res.ok) {
          const nextBundle = (await res.json()) as SeriesBundle;
          setClientCachedSeries(nextBundle);
          if (reqId === activeSeriesReqRef.current) {
            setBundle(nextBundle);
          }
        }
      } catch {
        // Keep L1 or seed data silently if network fails
      } finally {
        if (reqId === activeSeriesReqRef.current) {
          setIsSyncing(false);
          void loadDiagnostics();
        }
      }
    },
    [loadDiagnostics]
  );

  useEffect(() => {
    void loadSeries('4370');
  }, [loadSeries]);

  useEffect(() => {
    if (currentView === 'api-inspector') {
      void loadDiagnostics();
    }
    if (currentView === 'results' && !selectedVenue && bundle.liveConnected) {
      const def = findDefaultVenueSelection(bundle);
      if (def) {
        void loadVenueResults(def);
      }
    }
  }, [currentView, selectedVenue, bundle, loadDiagnostics, loadVenueResults]);

  const handleSyncAllLeagues = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/leagues');
      if (res.ok) {
        const data = await res.json();
        setDiscoveredLeagues(Array.isArray(data.leagues) ? data.leagues : []);
      }
    } catch {
      // Non-fatal
    } finally {
      setIsSyncing(false);
      setCurrentView('api-inspector');
      void loadDiagnostics();
    }
  };

  const handleResetCache = async () => {
    clearClientCachedSeries();
    venueResultsCacheRef.current.clear();
    try {
      await fetch('/api/cache/reset', { method: 'POST' });
    } catch {
      // Non-fatal
    }
    await loadSeries(leagueId, true);
    if (selectedVenue) {
      await loadVenueResults(selectedVenue, true);
    }
    await loadDiagnostics();
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <Sidebar
        currentView={currentView}
        onSelectView={setCurrentView}
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        liveConnected={bundle.liveConnected}
        provenance={bundle.provenance}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <SeriesHeader
          activeLeagueId={leagueId}
          onSelectLeague={(id) => {
            void loadSeries(id);
          }}
          onSyncAllLeagues={() => {
            void handleSyncAllLeagues();
          }}
        />

        {isSyncing && (
          <div className="mx-4 lg:mx-5 mt-2.5 px-4 py-1.5 rounded-xl bg-[#171b24] border border-[#e10600]/40 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5">
              <Loader2 className="w-3.5 h-3.5 text-[#e10600] animate-spin" />
              <span className="text-gray-200 font-medium">
                Syncing {bundle.config.displayTitle} via Rate-Limit Shield...
              </span>
            </div>
            <span className="font-mono text-[11px] text-gray-400">
              Singleflight + SWR Cache
            </span>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-5 space-y-4 max-w-[1640px] w-full mx-auto">
          {currentView === 'overview' ? (
            <div className="space-y-4">
              {/* Row 1: Hero Banner + Championship Standings */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <HeroCard
                  bundle={bundle}
                  onOpenVenueResults={handleOpenVenueResults}
                  onNavigate={setCurrentView}
                />
                <StandingsCard
                  drivers={bundle.driversList}
                  constructors={bundle.constructorsList}
                  mode={standingsMode}
                  onChangeMode={setStandingsMode}
                  onNavigate={setCurrentView}
                />
              </div>

              {/* Row 2: Upcoming Races + Live Telemetry + Latest Results */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <UpcomingRacesCard
                  upcoming={bundle.upcomingList}
                  leagueId={bundle.leagueId}
                  onNavigate={setCurrentView}
                  onOpenVenueResults={handleOpenVenueResults}
                />
                <TelemetryCard
                  samples={bundle.telemetrySamples}
                  sourceLabel={bundle.telemetryLabel}
                  emptyMessage={bundle.telemetryNotice}
                  weather={bundle.f1WeekendContext?.weather}
                  latestRaceControl={bundle.f1WeekendContext?.raceControl?.[0] || null}
                  onNavigate={setCurrentView}
                />
                <LatestResultsCard
                  subtitle={bundle.latestSubtitle}
                  results={bundle.latestResults}
                  latestVenue={bundle.latestVenue}
                  leagueId={bundle.leagueId}
                  fallbackTitle={bundle.heroEvent.title}
                  fallbackCircuit={bundle.heroEvent.circuit}
                  onOpenVenueResults={handleOpenVenueResults}
                />
              </div>

              {/* Row 3: Race Calendar + Key Information */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <CalendarStrip
                  items={bundle.calendarItems}
                  leagueId={bundle.leagueId}
                  onNavigate={setCurrentView}
                  onOpenVenueResults={handleOpenVenueResults}
                />
                <KeyInfoCard
                  heroEvent={bundle.heroEvent}
                  config={bundle.config}
                  leagueId={bundle.leagueId}
                  onNavigate={setCurrentView}
                  onOpenVenueResults={handleOpenVenueResults}
                />
              </div>
            </div>
          ) : (
            <SecondaryViews
              viewName={currentView}
              bundle={bundle}
              diagnostics={diagnostics}
              discoveredLeagues={discoveredLeagues}
              isRefreshing={isSyncing}
              standingsMode={standingsMode}
              onChangeStandingsMode={setStandingsMode}
              selectedVenue={selectedVenue}
              venueResults={venueResults}
              isLoadingVenueResults={isLoadingVenueResults}
              onSelectVenue={(sel) => {
                void handleOpenVenueResults(sel);
              }}
              onRefreshSeries={() => {
                void loadSeries(leagueId, true);
                if (selectedVenue) {
                  void loadVenueResults(selectedVenue, true);
                }
              }}
              onResetCache={() => {
                void handleResetCache();
              }}
              onSelectLeague={(id) => {
                setCurrentView('overview');
                void loadSeries(id);
              }}
              onBackToOverview={() => setCurrentView('overview')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
