import { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Flag,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trash2,
} from 'lucide-react';
import type {
  DiagnosticsSnapshot,
  SeriesBundle,
  VenueRaceResultSnapshot,
  VenueSelection,
  ViewName,
} from '../types/motorsport';
import { formatLapDuration, formatSectorSeconds } from '../utils/sectorTiming';
import { buildVenueOptionsFromBundle, isVenueSelectionSame } from '../utils/venueResults';
import { TelemetryCard } from './TelemetryCard';

interface SecondaryViewsProps {
  viewName: Exclude<ViewName, 'overview'>;
  bundle: SeriesBundle;
  diagnostics: DiagnosticsSnapshot | null;
  discoveredLeagues: any[];
  isRefreshing: boolean;
  standingsMode: 'drivers' | 'constructors';
  onChangeStandingsMode: (mode: 'drivers' | 'constructors') => void;
  selectedVenue: VenueSelection | null;
  venueResults: VenueRaceResultSnapshot | null;
  isLoadingVenueResults: boolean;
  onSelectVenue: (selection: VenueSelection) => void;
  onRefreshSeries: () => void;
  onResetCache: () => void;
  onSelectLeague: (leagueId: string) => void;
  onBackToOverview: () => void;
}

const TITLE_MAP: Record<Exclude<ViewName, 'overview'>, string> = {
  events: 'Full Season Events',
  standings: 'Championship Standings',
  timing: 'Driver Sector Timing & Splits',
  telemetry: 'Car Telemetry & OpenF1 Sensor Stream',
  calendar: '2026 Circuit Calendar',
  results: 'Race Results by Venue',
  'api-inspector': 'API Rate-Limit Shield & Cache Inspector',
};

function sectorCellClass(
  value: number | null,
  sessionBest: number | null,
  personalBest: number | null,
  mode: 'best' | 'latest'
): string {
  if (value === null || !Number.isFinite(value)) {
    return 'text-gray-500';
  }
  if (sessionBest !== null && Math.abs(value - sessionBest) < 0.0005) {
    return 'text-purple-300 bg-purple-500/20 border border-purple-500/40 font-bold';
  }
  if (mode === 'latest' && personalBest !== null && Math.abs(value - personalBest) < 0.0005) {
    return 'text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 font-semibold';
  }
  return 'text-gray-200';
}

export function SecondaryViews({
  viewName,
  bundle,
  diagnostics,
  discoveredLeagues,
  isRefreshing,
  standingsMode,
  onChangeStandingsMode,
  selectedVenue,
  venueResults,
  isLoadingVenueResults,
  onSelectVenue,
  onRefreshSeries,
  onResetCache,
  onSelectLeague,
  onBackToOverview,
}: SecondaryViewsProps) {
  const [sectorMode, setSectorMode] = useState<'best' | 'latest'>('best');

  const venueOptions = buildVenueOptionsFromBundle(bundle);
  const standingsRows =
    standingsMode === 'drivers' ? bundle.driversList : bundle.constructorsList;

  const scheduleEvents =
    bundle.apiNextEvents.length > 0
      ? bundle.apiNextEvents
      : bundle.upcomingList.map((u) => ({
          strEvent: u.name,
          strVenue: u.circuitName || u.city,
          strCity: u.city,
          dateEvent: u.dateIso || `${u.month} ${u.day}`,
          strStatus: u.status,
          intRound: u.round,
          eventRef: u.eventRef,
          idEvent: u.idEvent,
          countryCode: u.cc,
        }));

  const findOptionKey = (v: VenueSelection) =>
    `${v.round ?? ''}|${v.idEvent ?? ''}|${v.eventRef ?? ''}|${v.title}`;

  const activeVenueOption =
    venueOptions.find((opt) => isVenueSelectionSame(opt, selectedVenue)) || venueOptions[0] || null;

  return (
    <div className="space-y-5">
      <div className="bento-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#e10600]">
              SHIELDED MULTI-API PIPELINE • {bundle.config.displayTitle}
            </span>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-white uppercase mt-0.5">
              {TITLE_MAP[viewName]}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={onRefreshSeries}
              className="px-3.5 py-2 rounded-xl bg-[#e10600] hover:bg-[#9e0400] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Safe Refresh</span>
            </button>
            <button
              type="button"
              onClick={onBackToOverview}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold"
            >
              Back to Overview
            </button>
          </div>
        </div>

        <div className="mt-5">
          {viewName === 'api-inspector' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-black/40 border border-white/10">
                  <div className="text-xs text-gray-400">Upstream Calls Saved</div>
                  <div className="font-display font-bold text-2xl text-emerald-400 mt-1">
                    {diagnostics ? `${diagnostics.savingsPercent}%` : '—'}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5">
                    {diagnostics
                      ? `${diagnostics.totalUpstreamSaved} served from cache vs ${diagnostics.totalUpstreamCalls} upstream`
                      : 'Loading metrics...'}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-black/40 border border-white/10">
                  <div className="text-xs text-gray-400">Active Series Provenance</div>
                  <div className="font-mono text-sm font-bold text-white mt-1.5">
                    {bundle.provenance}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Primary: {bundle.primaryProvider.toUpperCase()}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-black/40 border border-white/10">
                  <div className="text-xs text-gray-400">TheSportsDB Key Mode</div>
                  <div className="font-mono text-sm font-bold text-sky-400 mt-1.5">
                    {diagnostics?.sportsDbKeyMode === 'custom-supporter'
                      ? 'Supporter Key'
                      : 'Public Key 123 (Replaced dead key 3)'}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5">
                    1.5s serialized queue + 1015 circuit breaker
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-gray-400">L2 Disk &amp; Memory Cache</div>
                    <div className="font-display font-bold text-2xl text-white mt-1">
                      {diagnostics?.cacheEntriesCount ?? 0} keys
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onResetCache}
                    className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear L1 + L2 Cache</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-400 mb-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Per-Provider Rate-Limit Shield &amp; Paced Queues</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                        <th className="py-3 px-4">Provider</th>
                        <th className="py-3 px-4">Free-Tier Strategy</th>
                        <th className="py-3 px-4">Spacing</th>
                        <th className="py-3 px-4">Upstream</th>
                        <th className="py-3 px-4">Cache / SWR / Coalesced</th>
                        <th className="py-3 px-4">Circuit Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(diagnostics?.providers ?? []).map((p) => {
                        const isOpen = Boolean(p.circuitOpenUntil);
                        return (
                          <tr key={p.provider} className="hover:bg-white/[0.03]">
                            <td className="py-3 px-4 font-semibold text-white">{p.label}</td>
                            <td className="py-3 px-4 text-gray-400">{p.tierDescription}</td>
                            <td className="py-3 px-4 font-mono text-gray-300">
                              {p.minSpacingMs}ms
                            </td>
                            <td className="py-3 px-4 font-mono text-white">{p.upstreamCalls}</td>
                            <td className="py-3 px-4 font-mono text-emerald-400">
                              {p.cacheHits} / {p.swrHits} / {p.coalescedHits}
                            </td>
                            <td className="py-3 px-4">
                              {isOpen ? (
                                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-[10px]">
                                  COOLDOWN ({p.rateLimitEvents}x 429)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-mono text-[10px]">
                                  HEALTHY
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                  Active Series Hook Provenance ({bundle.config.displayTitle})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {bundle.hooks.map((h) => (
                    <div
                      key={h.hookName}
                      className="p-3.5 rounded-xl bg-black/40 border border-white/10 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-white truncate">
                          {h.hookName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            h.status === 'OK'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : h.status === 'RATE_LIMITED'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-white/10 text-gray-300'
                          }`}
                        >
                          {h.provenance}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-400 flex items-center justify-between">
                        <span>Provider: {h.provider}</span>
                        <span>Age: {Math.round(h.ageMs / 1000)}s</span>
                      </div>
                      {h.error && (
                        <div className="text-[10px] text-amber-400 truncate">{h.error}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {discoveredLeagues.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2">
                    Synced Motorsport Directory ({discoveredLeagues.length} leagues cached 24h)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {discoveredLeagues.map((lg: any) => (
                      <button
                        key={lg.idLeague}
                        type="button"
                        onClick={() => onSelectLeague(String(lg.idLeague))}
                        className="text-left p-3 rounded-xl bg-black/40 border border-white/10 hover:border-[#e10600]/60 transition-colors"
                      >
                        <div className="font-semibold text-xs text-white truncate">
                          {lg.strLeague}
                        </div>
                        <div className="text-[10px] text-gray-400 mt-0.5">
                          ID: {lg.idLeague} • {lg.strCountry || 'International'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {viewName === 'timing' && (
            <div className="space-y-5">
              {bundle.sectorTiming ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-black/40 border border-white/10">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-[#e10600]/20 border border-[#e10600]/40 flex items-center justify-center text-[#e10600]">
                        <Timer className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-white">
                          {bundle.sectorTiming.sourceLabel}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          {bundle.sectorTiming.countryName} {bundle.sectorTiming.year ?? ''} •{' '}
                          {bundle.sectorTiming.rows.length} drivers classified
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="px-2 py-1 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                          Best S1: {formatSectorSeconds(bundle.sectorTiming.sessionBestS1)}
                        </span>
                        <span className="px-2 py-1 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                          Best S2: {formatSectorSeconds(bundle.sectorTiming.sessionBestS2)}
                        </span>
                        <span className="px-2 py-1 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                          Best S3: {formatSectorSeconds(bundle.sectorTiming.sessionBestS3)}
                        </span>
                      </div>

                      <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                        <button
                          type="button"
                          onClick={() => setSectorMode('best')}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                            sectorMode === 'best'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          Best Sectors
                        </button>
                        <button
                          type="button"
                          onClick={() => setSectorMode('latest')}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                            sectorMode === 'latest'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          Latest Lap
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                          <th className="py-3 px-3">Pos</th>
                          <th className="py-3 px-3">No.</th>
                          <th className="py-3 px-3">Driver</th>
                          <th className="py-3 px-3 text-right">Sector 1</th>
                          <th className="py-3 px-3 text-right">Sector 2</th>
                          <th className="py-3 px-3 text-right">Sector 3</th>
                          <th className="py-3 px-3 text-right">
                            {sectorMode === 'best' ? 'Best Lap' : 'Latest Lap'}
                          </th>
                          <th className="py-3 px-3 text-right">Gap</th>
                          <th className="py-3 px-3 text-right">Trap</th>
                          <th className="py-3 px-3 text-right">Laps</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 font-mono">
                        {bundle.sectorTiming.rows.map((row, idx) => {
                          const s1 = sectorMode === 'best' ? row.bestS1 : row.latestS1;
                          const s2 = sectorMode === 'best' ? row.bestS2 : row.latestS2;
                          const s3 = sectorMode === 'best' ? row.bestS3 : row.latestS3;
                          const lapTime =
                            sectorMode === 'best' ? row.bestLapTime : row.latestLapTime;
                          return (
                            <tr key={row.driverNumber} className="hover:bg-white/[0.04]">
                              <td className="py-2.5 px-3 font-display font-bold text-sm text-gray-300">
                                {idx + 1}
                              </td>
                              <td className="py-2.5 px-3 text-gray-400">#{row.driverNumber}</td>
                              <td className="py-2.5 px-3 font-sans">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className="w-1.5 h-5 rounded-xs shrink-0"
                                    style={{ backgroundColor: row.color }}
                                  />
                                  <div>
                                    <div className="font-semibold text-white flex items-center gap-1.5">
                                      <span className="font-mono text-[11px] text-gray-300">
                                        {row.acronym}
                                      </span>
                                      <span>{row.name}</span>
                                    </div>
                                    <div className="text-[10px] text-gray-400">{row.team}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded ${sectorCellClass(
                                    s1,
                                    bundle.sectorTiming!.sessionBestS1,
                                    row.bestS1,
                                    sectorMode
                                  )}`}
                                >
                                  {formatSectorSeconds(s1)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded ${sectorCellClass(
                                    s2,
                                    bundle.sectorTiming!.sessionBestS2,
                                    row.bestS2,
                                    sectorMode
                                  )}`}
                                >
                                  {formatSectorSeconds(s2)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded ${sectorCellClass(
                                    s3,
                                    bundle.sectorTiming!.sessionBestS3,
                                    row.bestS3,
                                    sectorMode
                                  )}`}
                                >
                                  {formatSectorSeconds(s3)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded ${sectorCellClass(
                                    lapTime,
                                    bundle.sectorTiming!.sessionBestLap,
                                    row.bestLapTime,
                                    sectorMode
                                  )}`}
                                >
                                  {formatLapDuration(lapTime)}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right text-gray-400">
                                {row.gapToBestSec === null
                                  ? '—'
                                  : row.gapToBestSec === 0
                                    ? 'LEADER'
                                    : `+${row.gapToBestSec.toFixed(3)}`}
                              </td>
                              <td className="py-2.5 px-3 text-right text-sky-400">
                                {row.stSpeed !== null ? `${row.stSpeed} km/h` : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right text-gray-300">
                                {sectorMode === 'latest' && row.latestLapNumber
                                  ? `L${row.latestLapNumber}`
                                  : row.lapsCompleted}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="p-6 rounded-xl bg-black/40 border border-white/10 text-center space-y-2">
                  <div className="text-sm font-semibold text-white">
                    Per-Driver Sector Splits Unavailable for {bundle.config.displayTitle}
                  </div>
                  <p className="text-xs text-gray-400 max-w-xl mx-auto">
                    Live micro-sector splits (S1, S2, S3) are published by the OpenF1 timing feed for
                    Formula 1. Switch to Formula 1 to inspect per-driver sector timing, or check
                    Results for event classification.
                  </p>
                </div>
              )}
            </div>
          )}

          {(viewName === 'events' || viewName === 'calendar') && (
            <>
              {scheduleEvents.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  No schedule events returned by upstream provider for {bundle.config.displayTitle}.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {scheduleEvents.map((ev, idx) => (
                    <button
                      key={`${ev.strEvent}-${idx}`}
                      type="button"
                      onClick={() =>
                        onSelectVenue({
                          leagueId: bundle.leagueId,
                          title: ev.strEvent,
                          circuitName: ev.strVenue || ev.strCity || bundle.config.displayTitle,
                          countryCode: ev.countryCode || bundle.config.defaultCountryCode,
                          dateIso: ev.dateEvent,
                          round: ev.intRound,
                          eventRef: ev.eventRef,
                          idEvent: ev.idEvent,
                          status: ev.strStatus,
                        })
                      }
                      className="text-left p-4 rounded-xl bg-black/40 border border-white/10 hover:border-[#e10600]/60 hover:bg-black/55 transition-all flex flex-col justify-between gap-3 group focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs text-gray-400 mb-2">
                          <span>{ev.dateEvent || 'Scheduled'}</span>
                          <span className="px-2 py-0.5 rounded bg-[#e10600]/20 text-[#e10600] font-bold text-[10px]">
                            {ev.strStatus || 'ROUND'}
                          </span>
                        </div>
                        <div className="font-display font-bold text-lg text-white group-hover:text-sky-200 transition-colors">
                          {ev.strEvent}
                        </div>
                        <div className="text-xs text-gray-400 mt-1 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-gray-500 shrink-0" />
                          <span className="truncate">
                            {ev.strVenue || ev.strCity || 'Official Circuit'}
                          </span>
                        </div>
                      </div>
                      <div className="text-[11px] font-semibold text-sky-400 group-hover:text-sky-300 inline-flex items-center gap-1 pt-1 border-t border-white/5">
                        <span>Open Venue Results</span>
                        <ArrowRight className="w-3 h-3" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {viewName === 'results' && (
            <div className="space-y-5">
              {/* Venue & Round Selector */}
              {venueOptions.length > 0 && (
                <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-300">
                      <MapPin className="w-4 h-4 text-[#e10600]" />
                      <span>Select Race Venue / Round</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="venue-select" className="sr-only">
                        Select Race Venue
                      </label>
                      <select
                        id="venue-select"
                        value={activeVenueOption ? findOptionKey(activeVenueOption) : ''}
                        onChange={(e) => {
                          const found = venueOptions.find(
                            (opt) => findOptionKey(opt) === e.target.value
                          );
                          if (found) onSelectVenue(found);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0d0f14] border border-white/15 text-xs text-white focus:outline-none focus:border-[#e10600]"
                      >
                        {venueOptions.map((opt) => (
                          <option key={findOptionKey(opt)} value={findOptionKey(opt)}>
                            {opt.round ? `R${opt.round} • ` : ''}
                            {opt.title} ({opt.circuitName})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {venueOptions.slice(0, 12).map((opt) => {
                      const isSelected = isVenueSelectionSame(opt, activeVenueOption);
                      return (
                        <button
                          key={findOptionKey(opt)}
                          type="button"
                          onClick={() => onSelectVenue(opt)}
                          className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                            isSelected
                              ? 'bg-[#e10600] border-[#e10600] text-white'
                              : 'bg-white/[0.04] border-white/10 text-gray-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {opt.round ? `R${opt.round}: ` : ''}
                          {opt.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected Venue Header Card */}
              <div className="p-4 rounded-xl bg-black/45 border border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-8 rounded overflow-hidden border border-white/15 bg-black/50 shrink-0 flex items-center justify-center">
                    <img
                      src={`https://flagcdn.com/w80/${
                        venueResults?.countryCode ||
                        selectedVenue?.countryCode ||
                        bundle.config.defaultCountryCode
                      }.png`}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      alt={venueResults?.title || selectedVenue?.title || 'Venue'}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display font-extrabold text-xl text-white truncate">
                        {venueResults?.title || selectedVenue?.title || bundle.config.displayTitle}
                      </h3>
                      {(venueResults?.roundLabel || selectedVenue?.round) && (
                        <span className="px-2 py-0.5 rounded bg-[#e10600]/20 border border-[#e10600]/40 text-[#e10600] text-[10px] font-bold uppercase">
                          {venueResults?.roundLabel || `Round ${selectedVenue?.round}`}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400 mt-0.5">
                      <span className="inline-flex items-center gap-1 text-gray-200 font-medium">
                        <Flag className="w-3.5 h-3.5 text-[#e10600]" />
                        {venueResults?.circuitName ||
                          selectedVenue?.circuitName ||
                          bundle.heroEvent.circuit}
                      </span>
                      {(venueResults?.dateIso || selectedVenue?.dateIso) && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-gray-500" />
                          {(venueResults?.dateIso || selectedVenue?.dateIso || '').slice(0, 10)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {venueResults && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-300">
                      {venueResults.sourceLabel} • {venueResults.provenance}
                    </span>
                  </div>
                )}
              </div>

              {/* Classification Table or Status Notice */}
              {isLoadingVenueResults ? (
                <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-gray-300 rounded-xl bg-black/30 border border-white/10">
                  <Loader2 className="w-5 h-5 text-[#e10600] animate-spin" />
                  <span>Loading official classification for venue...</span>
                </div>
              ) : venueResults && venueResults.rows.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                        <th className="py-3 px-4">Pos</th>
                        <th className="py-3 px-4">Driver</th>
                        <th className="py-3 px-4">Team / Constructor</th>
                        <th className="py-3 px-4">Venue</th>
                        <th className="py-3 px-4 text-right">Time / Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {venueResults.rows.map((row) => (
                        <tr key={`${row.pos}-${row.name}`} className="hover:bg-white/[0.04]">
                          <td className="py-3 px-4 font-display font-bold text-base text-gray-200">
                            {row.pos}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-1.5 h-5 rounded-xs shrink-0"
                                style={{ backgroundColor: row.color }}
                              />
                              <span className="font-semibold text-white">{row.name}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-white/10 text-gray-200">
                                {row.badge}
                              </span>
                              <span className="text-gray-300">{row.team}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-gray-400">{venueResults.circuitName}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                            {row.time}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : venueResults?.notice ? (
                <div className="p-6 rounded-xl bg-black/40 border border-white/10 text-center space-y-2">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      venueResults.status === 'UPCOMING'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        : 'bg-white/10 text-gray-300 border border-white/15'
                    }`}
                  >
                    {venueResults.status}
                  </span>
                  <div className="text-sm font-semibold text-white">{venueResults.notice}</div>
                  {bundle.apiPastEvents.length > 0 && !ESPN_OR_F1(bundle.leagueId) && (
                    <div className="pt-4 text-left space-y-2 max-w-2xl mx-auto">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        Completed Rounds in {bundle.config.displayTitle}
                      </div>
                      {bundle.apiPastEvents.slice(0, 8).map((ev, idx) => (
                        <button
                          key={`${ev.strEvent}-${idx}`}
                          type="button"
                          onClick={() =>
                            onSelectVenue({
                              leagueId: bundle.leagueId,
                              title: ev.strEvent,
                              circuitName: ev.strVenue || ev.strCity || bundle.config.displayTitle,
                              dateIso: ev.dateEvent,
                              round: ev.intRound,
                              idEvent: ev.idEvent,
                            })
                          }
                          className="w-full text-left p-3 rounded-lg bg-black/40 border border-white/10 hover:border-[#e10600]/50 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div>
                            <div className="font-semibold text-xs text-white">{ev.strEvent}</div>
                            <div className="text-[11px] text-gray-400">
                              {ev.strVenue || ev.strCountry || ''}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-emerald-400">
                            {ev.dateEvent || 'Finished'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : bundle.latestResults.length > 0 ? (
                <div className="space-y-2.5">
                  {bundle.latestResults.map((r) => (
                    <div
                      key={`${r.pos}-${r.name}`}
                      className="p-4 rounded-xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-white">
                          {r.pos}. {r.name} ({r.team})
                        </div>
                        <div className="text-xs text-gray-400">{bundle.heroEvent.circuit}</div>
                      </div>
                      <div className="font-mono text-xs text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-lg border border-emerald-500/20">
                        {r.time}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-gray-400">
                  No completed results returned by upstream provider for {bundle.config.displayTitle}.
                </div>
              )}
            </div>
          )}

          {viewName === 'standings' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-gray-400">
                  Showing {standingsRows.length}{' '}
                  {standingsMode === 'drivers' ? 'driver' : 'constructor'} entries for{' '}
                  {bundle.config.displayTitle}
                </div>
                <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                  <button
                    type="button"
                    onClick={() => onChangeStandingsMode('drivers')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                      standingsMode === 'drivers'
                        ? 'bg-[#e10600] text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Drivers
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeStandingsMode('constructors')}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                      standingsMode === 'constructors'
                        ? 'bg-[#e10600] text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    Constructors
                  </button>
                </div>
              </div>

              {standingsRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  No {standingsMode} standings returned by upstream provider for{' '}
                  {bundle.config.displayTitle}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-gray-400">
                        <th className="py-3 px-4">Pos</th>
                        <th className="py-3 px-4">
                          {standingsMode === 'drivers' ? 'Driver / Entry' : 'Constructor'}
                        </th>
                        <th className="py-3 px-4">
                          {standingsMode === 'drivers' ? 'Constructor / Team' : 'Nationality / Info'}
                        </th>
                        <th className="py-3 px-4 text-right">Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-sm">
                      {standingsRows.map((r) => (
                        <tr key={`${standingsMode}-${r.pos}-${r.name}`} className="hover:bg-white/5">
                          <td className="py-3.5 px-4 font-display font-bold text-base">{r.pos}</td>
                          <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-3">
                            <span
                              className="w-1.5 h-5 rounded-xs shrink-0"
                              style={{ backgroundColor: r.color }}
                            />
                            <span>{r.name}</span>
                          </td>
                          <td className="py-3.5 px-4 text-gray-300">{r.team}</td>
                          <td className="py-3.5 px-4 text-right font-display font-bold text-lg text-white">
                            {r.pts}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {viewName === 'telemetry' && (
            <div className="max-w-2xl">
              <TelemetryCard
                samples={bundle.telemetrySamples}
                sourceLabel={bundle.telemetryLabel}
                emptyMessage={bundle.telemetryNotice}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ESPN_OR_F1(leagueId: string): boolean {
  return leagueId === '4370' || leagueId === '4373' || leagueId === '4393';
}
