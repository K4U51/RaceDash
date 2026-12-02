import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  Flag,
  Gauge,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ApiEventRecord,
  DiagnosticsSnapshot,
  PastVenueTelemetry,
  SeriesBundle,
  TelemetrySample,
  VenueRaceResultSnapshot,
  VenueSelection,
  ViewName,
} from '../types/motorsport';
import { formatLapDuration, formatSectorSeconds } from '../utils/sectorTiming';
import {
  aggregateTeamResultsFromRows,
  buildVenueOptionsFromBundle,
  isUpcomingRaceDate,
  isVenueSelectionSame,
} from '../utils/venueResults';
import { F1HeadToHeadCompare, F1WeekendContextPanel } from './F1WeekendInsights';
import { sortClassLabels } from './StandingsCard';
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

function classifyEventStatus(dateEvent?: string, rawStatus?: string): 'COMPLETED' | 'LIVE' | 'UPCOMING' {
  if (rawStatus && /\blive\b/i.test(rawStatus)) return 'LIVE';
  if (dateEvent && /^\d{4}-\d{2}-\d{2}/.test(dateEvent)) {
    return isUpcomingRaceDate(dateEvent) ? 'UPCOMING' : 'COMPLETED';
  }
  if (rawStatus && /\b(completed|finished|final|result|done)\b/i.test(rawStatus)) return 'COMPLETED';
  return 'UPCOMING';
}

function mergeScheduleEvents(bundle: SeriesBundle): Array<ApiEventRecord & { computedStatus: 'COMPLETED' | 'LIVE' | 'UPCOMING' }> {
  const seen = new Set<string>();
  const out: Array<ApiEventRecord & { computedStatus: 'COMPLETED' | 'LIVE' | 'UPCOMING' }> = [];

  const pushEv = (ev: ApiEventRecord, fallbackStatus?: string) => {
    if (!ev.strEvent || /^P\d+\s+/i.test(ev.strEvent)) return;
    const key = [
      ev.idEvent ?? '',
      ev.eventRef ?? '',
      ev.dateEvent?.slice(0, 10) ?? '',
      ev.strEvent.toLowerCase(),
    ].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      ...ev,
      computedStatus: classifyEventStatus(ev.dateEvent, ev.strStatus || fallbackStatus),
    });
  };

  for (const ev of bundle.apiNextEvents || []) {
    pushEv(ev);
  }
  for (const ev of bundle.apiPastEvents || []) {
    pushEv(ev, 'COMPLETED');
  }
  if (out.length === 0) {
    for (const u of bundle.upcomingList || []) {
      pushEv({
        strEvent: u.name,
        strVenue: u.circuitName || u.city,
        strCity: u.city,
        dateEvent: u.dateIso || `${u.month} ${u.day}`,
        strStatus: u.status,
        intRound: u.round,
        eventRef: u.eventRef,
        idEvent: u.idEvent,
        countryCode: u.cc,
      });
    }
  }
  return out;
}

function PastLapTraceChart({
  samples,
  driverLabel,
  teamColor,
}: {
  samples: TelemetrySample[];
  driverLabel?: string;
  teamColor?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (samples.length < 2) return null;

  const width = 760;
  const height = 190;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxSpeed = 360;

  const xAt = (idx: number) => padL + (idx / (samples.length - 1)) * plotW;
  const ySpeed = (v: number) => padT + plotH - (Math.min(Math.max(v, 0), maxSpeed) / maxSpeed) * plotH;
  const yPct = (v: number) => padT + plotH - (Math.min(Math.max(v, 0), 100) / 100) * plotH;

  const speedPath = samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${ySpeed(s.speed).toFixed(1)}`)
    .join(' ');
  const throttlePath = samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yPct(s.throttle).toFixed(1)}`)
    .join(' ');
  const brakePath = samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yPct(s.brake).toFixed(1)}`)
    .join(' ');

  const speedFill = `${speedPath} L${xAt(samples.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${padL},${(padT + plotH).toFixed(1)} Z`;

  const peakSample = samples.reduce((b, s) => (s.speed > b.speed ? s : b), samples[0]);
  const activePt = hoverIdx !== null && samples[hoverIdx] ? samples[hoverIdx] : peakSample;

  return (
    <div className="rounded-xl bg-black/45 border border-white/10 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-2 h-5 rounded-xs shrink-0"
            style={{ backgroundColor: teamColor || '#e10600' }}
          />
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <span>Archived Fastest Clean Lap Telemetry Trace</span>
              {driverLabel && (
                <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-gray-200">
                  {driverLabel}
                </span>
              )}
            </div>
            <div className="text-[11px] text-gray-400">
              {samples.length} synchronized OpenF1 car telemetry checkpoints (hover to inspect speed, throttle &amp; braking zones)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <div className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-white">
            <span className="text-[#e10600] mr-1.5">SPD</span>
            {Math.round(activePt.speed)} km/h
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-emerald-400">
            <span className="text-gray-400 mr-1.5">THR</span>
            {Math.round(activePt.throttle)}%
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-sky-400">
            <span className="text-gray-400 mr-1.5">BRK</span>
            {Math.round(activePt.brake)}%
          </div>
          {activePt.n_gear !== undefined && (
            <div className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-amber-300">
              G{activePt.n_gear}
            </div>
          )}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 sm:h-48 block select-none"
          role="img"
          aria-label="Historical race lap speed, throttle, and brake telemetry trace"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="hist-speed-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e10600" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#e10600" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0, 90, 180, 270, 360].map((spd) => {
            const y = ySpeed(spd);
            return (
              <g key={spd}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="rgba(156,163,175,0.7)"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {spd}
                </text>
              </g>
            );
          })}

          <path d={speedFill} fill="url(#hist-speed-grad)" />
          <path d={brakePath} fill="none" stroke="#0ea5e9" strokeWidth="1.6" strokeOpacity="0.85" />
          <path d={throttlePath} fill="none" stroke="#22c55e" strokeWidth="1.8" strokeOpacity="0.9" />
          <path d={speedPath} fill="none" stroke="#e10600" strokeWidth="2.4" />

          {hoverIdx !== null && samples[hoverIdx] && (
            <g>
              <line
                x1={xAt(hoverIdx)}
                y1={padT}
                x2={xAt(hoverIdx)}
                y2={padT + plotH}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
              />
              <circle cx={xAt(hoverIdx)} cy={ySpeed(samples[hoverIdx].speed)} r="4" fill="#e10600" stroke="#fff" strokeWidth="1.5" />
            </g>
          )}

          {samples.map((_, idx) => {
            const sliceW = plotW / samples.length;
            return (
              <rect
                key={idx}
                x={xAt(idx) - sliceW / 2}
                y={padT}
                width={sliceW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(idx)}
              />
            );
          })}

          <text x={padL} y={height - 4} fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
            0% Lap Distance
          </text>
          <text x={padL + plotW / 2} y={height - 4} textAnchor="middle" fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
            50% Lap
          </text>
          <text x={width - padR} y={height - 4} textAnchor="end" fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
            100% Lap
          </text>
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#e10600]" /> Speed (km/h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-emerald-500" /> Throttle (%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-sky-500" /> Brake (%)
          </span>
        </div>
        <span className="font-mono text-[10px] text-gray-500">
          Peak: {Math.round(peakSample.speed)} km/h
        </span>
      </div>
    </div>
  );
}

function PastTelemetrySection({ telemetry }: { telemetry: PastVenueTelemetry }) {
  const [histSectorMode, setHistSectorMode] = useState<'best' | 'latest'>('best');
  const st = telemetry.sectorTiming;

  if (!telemetry.available && !telemetry.note) return null;

  return (
    <div className="pt-2 space-y-4 border-t border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#e10600]/15 border border-[#e10600]/35 flex items-center justify-center text-[#e10600]">
            <Gauge className="w-4 h-4" />
          </div>
          <div>
            <h4 className="font-display font-bold text-base uppercase tracking-wider text-white">
              Past Race Telemetry &amp; Sector Data
            </h4>
            <div className="text-[11px] text-gray-400 font-mono">{telemetry.sourceLabel}</div>
          </div>
        </div>
      </div>

      {telemetry.highlights.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {telemetry.highlights.map((h) => (
            <div
              key={`${h.label}-${h.value}`}
              className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                {h.label}
              </div>
              <div className="font-mono font-bold text-base text-white tabular-nums truncate">
                {h.value}
              </div>
              {h.detail && (
                <div className="text-[11px] text-gray-400 truncate">{h.detail}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {telemetry.samples.length > 1 && (
        <PastLapTraceChart
          samples={telemetry.samples}
          driverLabel={telemetry.driverLabel}
          teamColor={telemetry.teamColor}
        />
      )}

      {st && st.rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-black/40 border border-white/10">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Timer className="w-4 h-4 text-[#e10600]" />
              <span>{st.sourceLabel} • Per-Driver Sector Splits</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                  S1: {formatSectorSeconds(st.sessionBestS1)}
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                  S2: {formatSectorSeconds(st.sessionBestS2)}
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300">
                  S3: {formatSectorSeconds(st.sessionBestS3)}
                </span>
              </div>

              <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setHistSectorMode('best')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    histSectorMode === 'best'
                      ? 'bg-[#e10600] text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Best Sectors
                </button>
                <button
                  type="button"
                  onClick={() => setHistSectorMode('latest')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    histSectorMode === 'latest'
                      ? 'bg-[#e10600] text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Final Lap
                </button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 px-3">Pos</th>
                  <th className="py-2.5 px-3">Driver</th>
                  <th className="py-2.5 px-3 text-right">Sector 1</th>
                  <th className="py-2.5 px-3 text-right">Sector 2</th>
                  <th className="py-2.5 px-3 text-right">Sector 3</th>
                  <th className="py-2.5 px-3 text-right">
                    {histSectorMode === 'best' ? 'Best Lap' : 'Final Lap'}
                  </th>
                  <th className="py-2.5 px-3 text-right">Trap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {st.rows.map((row, idx) => {
                  const s1 = histSectorMode === 'best' ? row.bestS1 : row.latestS1;
                  const s2 = histSectorMode === 'best' ? row.bestS2 : row.latestS2;
                  const s3 = histSectorMode === 'best' ? row.bestS3 : row.latestS3;
                  const lapTime = histSectorMode === 'best' ? row.bestLapTime : row.latestLapTime;
                  return (
                    <tr key={row.driverNumber} className="hover:bg-white/[0.04]">
                      <td className="py-2 px-3 font-display font-bold text-sm text-gray-300">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-1.5 h-4 rounded-xs shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="font-semibold text-white">{row.acronym}</span>
                          <span className="text-gray-300 hidden sm:inline">{row.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded ${sectorCellClass(
                            s1,
                            st.sessionBestS1,
                            row.bestS1,
                            histSectorMode
                          )}`}
                        >
                          {formatSectorSeconds(s1)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded ${sectorCellClass(
                            s2,
                            st.sessionBestS2,
                            row.bestS2,
                            histSectorMode
                          )}`}
                        >
                          {formatSectorSeconds(s2)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded ${sectorCellClass(
                            s3,
                            st.sessionBestS3,
                            row.bestS3,
                            histSectorMode
                          )}`}
                        >
                          {formatSectorSeconds(s3)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded ${sectorCellClass(
                            lapTime,
                            st.sessionBestLap,
                            row.bestLapTime,
                            histSectorMode
                          )}`}
                        >
                          {formatLapDuration(lapTime)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right text-sky-400">
                        {row.stSpeed !== null ? `${row.stSpeed} km/h` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {telemetry.sessionKey &&
        telemetry.weekendContext?.drivers &&
        telemetry.weekendContext.drivers.length >= 2 && (
          <F1HeadToHeadCompare
            sessionKey={telemetry.sessionKey}
            drivers={telemetry.weekendContext.drivers}
          />
        )}

      {telemetry.weekendContext && (
        <F1WeekendContextPanel context={telemetry.weekendContext} />
      )}

      {telemetry.note && (
        <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] text-gray-400 flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          <span>{telemetry.note}</span>
        </div>
      )}
    </div>
  );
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
  const [eventFilter, setEventFilter] = useState<'all' | 'completed' | 'upcoming'>('all');
  const [resultsTab, setResultsTab] = useState<'drivers' | 'teams'>('drivers');
  const [standingsClass, setStandingsClass] = useState<string>('All');
  const [standingsPointsKind, setStandingsPointsKind] = useState<'overall' | 'mec'>('overall');
  const [resultsClass, setResultsClass] = useState<string>('All');

  const venueOptions = useMemo(() => buildVenueOptionsFromBundle(bundle), [bundle]);
  const rawStandingsRows =
    standingsMode === 'drivers' ? bundle.driversList : bundle.constructorsList;

  const standingsClassOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of rawStandingsRows) {
      if (r.carClass) s.add(r.carClass);
    }
    return sortClassLabels([...s]);
  }, [rawStandingsRows]);

  const hasMecPoints = useMemo(
    () => rawStandingsRows.some((r) => typeof r.mecPts === 'number'),
    [rawStandingsRows]
  );

  useEffect(() => {
    if (standingsClass !== 'All' && !standingsClassOptions.includes(standingsClass)) {
      setStandingsClass('All');
    }
  }, [standingsClassOptions, standingsClass]);

  useEffect(() => {
    if (!hasMecPoints && standingsPointsKind === 'mec') {
      setStandingsPointsKind('overall');
    }
  }, [hasMecPoints, standingsPointsKind]);

  const standingsRows = useMemo(() => {
    const filtered =
      standingsClass === 'All' || standingsClassOptions.length === 0
        ? rawStandingsRows
        : rawStandingsRows.filter((r) => r.carClass === standingsClass);

    if (hasMecPoints && standingsPointsKind === 'mec') {
      return [...filtered].sort((a, b) => (b.mecPts ?? 0) - (a.mecPts ?? 0) || a.pos - b.pos);
    }
    return filtered;
  }, [rawStandingsRows, standingsClass, standingsClassOptions.length, hasMecPoints, standingsPointsKind]);

  const resultClassOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of venueResults?.rows || []) {
      if (r.carClass) s.add(r.carClass);
    }
    return sortClassLabels([...s]);
  }, [venueResults?.rows]);

  useEffect(() => {
    if (resultsClass !== 'All' && !resultClassOptions.includes(resultsClass)) {
      setResultsClass('All');
    }
  }, [resultClassOptions, resultsClass]);

  const filteredResultRows = useMemo(() => {
    const rows = venueResults?.rows || [];
    if (resultsClass === 'All' || resultClassOptions.length === 0) return rows;
    return rows.filter((r) => r.carClass === resultsClass);
  }, [venueResults?.rows, resultsClass, resultClassOptions.length]);

  const teamRows = useMemo(() => {
    if (resultsClass !== 'All' && resultClassOptions.length > 0) {
      return aggregateTeamResultsFromRows(filteredResultRows, {
        leagueId: bundle.leagueId,
        ignoreGenericTeamNames: ['IMSA', 'IMSA SportsCar'],
      });
    }
    return venueResults?.teamRows || [];
  }, [resultsClass, resultClassOptions.length, filteredResultRows, bundle.leagueId, venueResults?.teamRows]);

  const mergedSchedule = useMemo(() => mergeScheduleEvents(bundle), [bundle]);
  const completedCount = mergedSchedule.filter((e) => e.computedStatus === 'COMPLETED').length;
  const upcomingCount = mergedSchedule.filter((e) => e.computedStatus !== 'COMPLETED').length;

  const filteredSchedule = mergedSchedule.filter((e) => {
    if (eventFilter === 'completed') return e.computedStatus === 'COMPLETED';
    if (eventFilter === 'upcoming') return e.computedStatus !== 'COMPLETED';
    return true;
  });

  const filteredVenueOptions = venueOptions.filter((opt) => {
    const isUpc = opt.dateIso ? isUpcomingRaceDate(opt.dateIso) : false;
    if (eventFilter === 'completed') return !isUpc;
    if (eventFilter === 'upcoming') return isUpc;
    return true;
  });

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
                    Formula 1. Switch to Formula 1 or click any completed F1 round in Results to inspect archived sector timing.
                  </p>
                </div>
              )}
            </div>
          )}

          {(viewName === 'events' || viewName === 'calendar') && (
            <div className="space-y-4">
              {mergedSchedule.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-gray-400">
                    Click any completed or upcoming race to open venue classification, team results, and archived telemetry.
                  </div>
                  <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setEventFilter('all')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                        eventFilter === 'all'
                          ? 'bg-[#e10600] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      All ({mergedSchedule.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilter('completed')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                        eventFilter === 'completed'
                          ? 'bg-[#e10600] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      Completed ({completedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilter('upcoming')}
                      className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                        eventFilter === 'upcoming'
                          ? 'bg-[#e10600] text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      Upcoming ({upcomingCount})
                    </button>
                  </div>
                </div>
              )}

              {filteredSchedule.length === 0 ? (
                <div className="py-12 text-center text-xs text-gray-400">
                  No matching events returned by upstream provider for {bundle.config.displayTitle}.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredSchedule.map((ev, idx) => {
                    const isDone = ev.computedStatus === 'COMPLETED';
                    const isLive = ev.computedStatus === 'LIVE';
                    return (
                      <button
                        key={`${ev.strEvent}-${ev.dateEvent ?? idx}-${idx}`}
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
                            status: ev.computedStatus,
                          })
                        }
                        className="text-left p-4 rounded-xl bg-black/40 border border-white/10 hover:border-[#e10600]/60 hover:bg-black/55 transition-all flex flex-col justify-between gap-3 group focus:outline-none focus-visible:ring-1 focus-visible:ring-[#e10600]"
                      >
                        <div>
                          <div className="flex items-center justify-between text-xs text-gray-400 mb-2">
                            <span className="font-mono">{ev.dateEvent || 'Scheduled'}</span>
                            <div className="flex items-center gap-1.5">
                              {ev.strStatus && (
                                <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-gray-300 font-semibold text-[10px]">
                                  {ev.strStatus}
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                  isLive
                                    ? 'bg-[#e10600] text-white'
                                    : isDone
                                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                                      : 'bg-sky-500/15 border border-sky-500/30 text-sky-300'
                                }`}
                              >
                                {isLive ? 'LIVE' : isDone ? 'COMPLETED' : 'UPCOMING'}
                              </span>
                            </div>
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
                        <div
                          className={`text-[11px] font-semibold inline-flex items-center gap-1 pt-1.5 border-t border-white/5 ${
                            isDone
                              ? 'text-emerald-400 group-hover:text-emerald-300'
                              : 'text-sky-400 group-hover:text-sky-300'
                          }`}
                        >
                          <span>
                            {isDone
                              ? 'View Results, Teams & Telemetry'
                              : 'Preview Circuit & Classification'}
                          </span>
                          <ArrowRight className="w-3 h-3" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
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
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                        <button
                          type="button"
                          onClick={() => setEventFilter('all')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                            eventFilter === 'all'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          All ({venueOptions.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setEventFilter('completed')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                            eventFilter === 'completed'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          Past Events
                        </button>
                        <button
                          type="button"
                          onClick={() => setEventFilter('upcoming')}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                            eventFilter === 'upcoming'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          Upcoming
                        </button>
                      </div>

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
                        className="px-3 py-1.5 rounded-lg bg-[#0d0f14] border border-white/15 text-xs text-white focus:outline-none focus:border-[#e10600] max-w-xs"
                      >
                        {venueOptions.map((opt) => {
                          const isPast = opt.dateIso ? !isUpcomingRaceDate(opt.dateIso) : false;
                          return (
                            <option key={findOptionKey(opt)} value={findOptionKey(opt)}>
                              {isPast ? '[DONE] ' : ''}
                              {opt.round ? `R${opt.round} • ` : ''}
                              {opt.title} ({opt.circuitName})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {filteredVenueOptions.map((opt) => {
                      const isSelected = isVenueSelectionSame(opt, activeVenueOption);
                      const isPast = opt.dateIso ? !isUpcomingRaceDate(opt.dateIso) : false;
                      return (
                        <button
                          key={findOptionKey(opt)}
                          type="button"
                          onClick={() => onSelectVenue(opt)}
                          className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all inline-flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-[#e10600] border-[#e10600] text-white'
                              : isPast
                                ? 'bg-emerald-500/[0.06] border-emerald-500/25 text-gray-200 hover:border-emerald-400/50 hover:text-white'
                                : 'bg-white/[0.04] border-white/10 text-gray-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {isPast && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isSelected ? 'bg-white' : 'bg-emerald-400'
                              }`}
                            />
                          )}
                          <span>
                            {opt.round ? `R${opt.round}: ` : ''}
                            {opt.title}
                          </span>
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
                      {venueResults && (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            venueResults.status === 'COMPLETED'
                              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                              : venueResults.status === 'UPCOMING'
                                ? 'bg-sky-500/15 border border-sky-500/30 text-sky-300'
                                : 'bg-white/10 border border-white/15 text-gray-300'
                          }`}
                        >
                          {venueResults.status}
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

              {/* Classification Table + Team Results Tabs */}
              {isLoadingVenueResults ? (
                <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-gray-300 rounded-xl bg-black/30 border border-white/10">
                  <Loader2 className="w-5 h-5 text-[#e10600] animate-spin" />
                  <span>Loading official classification, teams, and archived telemetry...</span>
                </div>
              ) : venueResults && venueResults.rows.length > 0 ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                        <button
                          type="button"
                          onClick={() => setResultsTab('drivers')}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                            resultsTab === 'drivers'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          Driver Results ({filteredResultRows.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setResultsTab('teams')}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                            resultsTab === 'teams'
                              ? 'bg-[#e10600] text-white'
                              : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Team Results ({teamRows.length})</span>
                        </button>
                      </div>

                      {resultClassOptions.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {['All', ...resultClassOptions].map((cls) => (
                            <button
                              key={cls}
                              type="button"
                              onClick={() => setResultsClass(cls)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                resultsClass === cls
                                  ? 'bg-[#e10600] border-[#e10600] text-white'
                                  : 'bg-black/40 border-white/10 text-gray-300 hover:text-white'
                              }`}
                            >
                              {cls}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="text-[11px] text-gray-400">
                      {resultsTab === 'teams'
                        ? 'Constructor / team event points aggregated from classified finishers'
                        : `${filteredResultRows.length} classified finishers at ${venueResults.circuitName}`}
                    </div>
                  </div>

                  {resultsTab === 'drivers' ? (
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                            <th className="py-3 px-4">Pos</th>
                            <th className="py-3 px-4">Driver / Entry</th>
                            <th className="py-3 px-4">Team / Constructor</th>
                            <th className="py-3 px-4 hidden md:table-cell">Laps / Grid</th>
                            <th className="py-3 px-4 text-right">Pts</th>
                            <th className="py-3 px-4 text-right">Time / Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {filteredResultRows.map((row, idx) => (
                            <tr key={`${row.pos}-${row.name}-${idx}`} className="hover:bg-white/[0.04]">
                              <td className="py-3 px-4 font-display font-bold text-base text-gray-200">
                                {resultsClass === 'All' ? row.pos : idx + 1}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className="w-1.5 h-5 rounded-xs shrink-0"
                                    style={{ backgroundColor: row.color }}
                                  />
                                  <span className="font-semibold text-white">
                                    {row.driverNumber && !row.name.startsWith('#') ? `#${row.driverNumber} ` : ''}
                                    {row.name}
                                  </span>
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
                              <td className="py-3 px-4 text-gray-400 font-mono hidden md:table-cell">
                                {row.laps ? `${row.laps}L` : '—'}
                                {row.grid ? ` • G${row.grid}` : ''}
                                {row.fastestLap ? ` • FL ${row.fastestLap}` : ''}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-gray-300 tabular-nums">
                                {row.points !== undefined ? row.points : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                                {row.time}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : teamRows.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                            <th className="py-3 px-4">Pos</th>
                            <th className="py-3 px-4">Team / Constructor</th>
                            <th className="py-3 px-4">Classified Entries</th>
                            <th className="py-3 px-4 text-right">Best Finish</th>
                            <th className="py-3 px-4 text-right">Points Scored</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {teamRows.map((t) => (
                            <tr key={`${t.pos}-${t.team}`} className="hover:bg-white/[0.04]">
                              <td className="py-3 px-4 font-display font-bold text-base text-gray-200">
                                {t.pos}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className="w-1.5 h-5 rounded-xs shrink-0"
                                    style={{ backgroundColor: t.color }}
                                  />
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-white/10 text-gray-200">
                                    {t.badge}
                                  </span>
                                  <span className="font-semibold text-white">{t.team}</span>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-gray-300">{t.driversSummary}</td>
                              <td className="py-3 px-4 text-right font-mono text-gray-300">
                                P{t.bestFinish}
                                {t.bestTime ? ` (${t.bestTime})` : ''}
                              </td>
                              <td className="py-3 px-4 text-right font-display font-bold text-lg text-emerald-400 tabular-nums">
                                {t.pts}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-6 rounded-xl bg-black/40 border border-white/10 text-center text-xs text-gray-400">
                      Team/constructor attribution was not provided in this upstream race classification payload.
                    </div>
                  )}

                  {venueResults.telemetry && (
                    <PastTelemetrySection telemetry={venueResults.telemetry} />
                  )}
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
                  {venueOptions.filter((o) => o.dateIso && !isUpcomingRaceDate(o.dateIso)).length >
                    0 && (
                    <div className="pt-4 text-left space-y-2 max-w-2xl mx-auto">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        Jump to a Completed Round in {bundle.config.displayTitle}
                      </div>
                      {venueOptions
                        .filter((o) => o.dateIso && !isUpcomingRaceDate(o.dateIso))
                        .slice(-6)
                        .reverse()
                        .map((opt, idx) => (
                          <button
                            key={`${opt.title}-${idx}`}
                            type="button"
                            onClick={() => onSelectVenue(opt)}
                            className="w-full text-left p-3 rounded-lg bg-black/40 border border-white/10 hover:border-[#e10600]/50 flex items-center justify-between gap-3 transition-colors"
                          >
                            <div>
                              <div className="font-semibold text-xs text-white">{opt.title}</div>
                              <div className="text-[11px] text-gray-400">{opt.circuitName}</div>
                            </div>
                            <span className="font-mono text-[11px] text-emerald-400">
                              {opt.dateIso?.slice(0, 10) || 'Completed'}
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
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="text-xs text-gray-400">
                    Showing {standingsRows.length}{' '}
                    {standingsMode === 'drivers' ? 'driver' : 'constructor'} entries for{' '}
                    {bundle.config.displayTitle}
                  </div>
                  {standingsClassOptions.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {['All', ...standingsClassOptions].map((cls) => (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => setStandingsClass(cls)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                            standingsClass === cls
                              ? 'bg-[#e10600] border-[#e10600] text-white'
                              : 'bg-black/40 border-white/10 text-gray-300 hover:text-white'
                          }`}
                        >
                          {cls}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {hasMecPoints && (
                    <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setStandingsPointsKind('overall')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          standingsPointsKind === 'overall'
                            ? 'bg-white/15 text-white'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        Overall Pts
                      </button>
                      <button
                        type="button"
                        onClick={() => setStandingsPointsKind('mec')}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          standingsPointsKind === 'mec'
                            ? 'bg-amber-500/25 text-amber-300'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        Endurance Cup (MEC)
                      </button>
                    </div>
                  )}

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
                          {standingsMode === 'drivers' ? 'Driver / Entry' : 'Constructor / Team'}
                        </th>
                        <th className="py-3 px-4">
                          {standingsMode === 'drivers' ? 'Constructor / Team' : 'Championship / Class'}
                        </th>
                        <th className="py-3 px-4 text-right">
                          {hasMecPoints && standingsPointsKind === 'mec' ? 'Overall Pts' : 'Points'}
                        </th>
                        {hasMecPoints && (
                          <th className="py-3 px-4 text-right text-amber-300">MEC Pts</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-sm">
                      {standingsRows.map((r, idx) => (
                        <tr key={`${standingsMode}-${r.carClass || 'all'}-${r.pos}-${r.name}-${idx}`} className="hover:bg-white/5">
                          <td className="py-3.5 px-4 font-display font-bold text-base">
                            {standingsPointsKind === 'mec' ? idx + 1 : r.pos}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-white">
                            <div className="flex items-center gap-3">
                              <span
                                className="w-1.5 h-5 rounded-xs shrink-0"
                                style={{ backgroundColor: r.color }}
                              />
                              <span>{r.name}</span>
                              {r.carClass && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-white/10 text-gray-200">
                                  {r.carClass}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-gray-300">{r.team}</td>
                          <td className={`py-3.5 px-4 text-right font-display font-bold ${
                            hasMecPoints && standingsPointsKind === 'mec' ? 'text-sm text-gray-400' : 'text-lg text-white'
                          }`}>
                            {r.pts}
                          </td>
                          {hasMecPoints && (
                            <td className={`py-3.5 px-4 text-right font-display font-bold ${
                              standingsPointsKind === 'mec' ? 'text-lg text-amber-300' : 'text-sm text-amber-400/90'
                            }`}>
                              {r.mecPts !== undefined ? r.mecPts : '—'}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {viewName === 'telemetry' && (
            <div className="space-y-5">
              <div className="max-w-2xl">
                <TelemetryCard
                  samples={bundle.telemetrySamples}
                  sourceLabel={bundle.telemetryLabel}
                  emptyMessage={bundle.telemetryNotice}
                  weather={bundle.f1WeekendContext?.weather}
                  latestRaceControl={bundle.f1WeekendContext?.raceControl?.[0] || null}
                />
              </div>

              {bundle.leagueId === '4370' && bundle.f1WeekendContext && (
                <>
                  <F1HeadToHeadCompare
                    sessionKey={bundle.f1WeekendContext.sessionKey}
                    drivers={bundle.f1WeekendContext.drivers}
                  />
                  <F1WeekendContextPanel context={bundle.f1WeekendContext} />
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
