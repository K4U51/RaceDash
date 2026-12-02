import { useEffect, useMemo, useState } from 'react';
import {
  CloudRain,
  Flag,
  Gauge,
  GitCompare,
  Loader2,
  Sun,
  Timer,
  Wind,
  Wrench,
} from 'lucide-react';
import type {
  F1DriverOption,
  F1HeadToHeadComparison,
  F1WeekendContext,
} from '../types/motorsport';
import { formatLapDuration, formatSectorSeconds } from '../utils/sectorTiming';

function compoundBadgeStyle(compound: string): {
  bg: string;
  text: string;
  border: string;
  short: string;
} {
  switch (compound.toUpperCase()) {
    case 'SOFT':
      return {
        bg: 'bg-red-500/20',
        text: 'text-red-300',
        border: 'border-red-500/40',
        short: 'S',
      };
    case 'MEDIUM':
      return {
        bg: 'bg-amber-400/20',
        text: 'text-amber-300',
        border: 'border-amber-400/40',
        short: 'M',
      };
    case 'HARD':
      return {
        bg: 'bg-gray-200/15',
        text: 'text-gray-100',
        border: 'border-gray-200/40',
        short: 'H',
      };
    case 'INTERMEDIATE':
      return {
        bg: 'bg-emerald-500/20',
        text: 'text-emerald-300',
        border: 'border-emerald-500/40',
        short: 'I',
      };
    case 'WET':
      return {
        bg: 'bg-sky-500/20',
        text: 'text-sky-300',
        border: 'border-sky-500/40',
        short: 'W',
      };
    default:
      return {
        bg: 'bg-white/10',
        text: 'text-gray-300',
        border: 'border-white/20',
        short: '?',
      };
  }
}

function formatDeltaBadge(deltaSec: number | null): {
  label: string;
  cls: string;
} {
  if (deltaSec === null || !Number.isFinite(deltaSec)) {
    return { label: '—', cls: 'text-gray-400 bg-white/5 border-white/10' };
  }
  const sign = deltaSec > 0 ? '+' : '';
  if (deltaSec < -0.0005) {
    return {
      label: `${deltaSec.toFixed(3)}s`,
      cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
    };
  }
  if (deltaSec > 0.0005) {
    return {
      label: `${sign}${deltaSec.toFixed(3)}s`,
      cls: 'text-rose-300 bg-rose-500/15 border-rose-500/35',
    };
  }
  return {
    label: '0.000s',
    cls: 'text-gray-200 bg-white/10 border-white/20',
  };
}

function formatUtcClock(dateIso?: string): string {
  if (!dateIso) return '—';
  const m = dateIso.match(/T(\d{2}:\d{2}:\d{2})/);
  return m ? `${m[1]} UTC` : dateIso.slice(0, 10);
}

export function F1HeadToHeadCompare({
  sessionKey,
  drivers,
  fetcher,
}: {
  sessionKey: number;
  drivers: F1DriverOption[];
  fetcher?: (sessionKey: number, driverA: number, driverB: number) => Promise<F1HeadToHeadComparison>;
}) {
  const defaultA = drivers[0]?.driverNumber ?? 1;
  const defaultB = drivers[1]?.driverNumber ?? drivers[0]?.driverNumber ?? 4;

  const [driverA, setDriverA] = useState<number>(defaultA);
  const [driverB, setDriverB] = useState<number>(defaultB);
  const [comparison, setComparison] = useState<F1HeadToHeadComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [cache, setCache] = useState<Record<string, F1HeadToHeadComparison>>({});

  useEffect(() => {
    const nextA = drivers[0]?.driverNumber ?? 1;
    const nextB = drivers[1]?.driverNumber ?? nextA;
    setDriverA(nextA);
    setDriverB(nextB);
    setComparison(null);
    setErrorMsg(null);
  }, [sessionKey, drivers]);

  const handleCompare = async (targetA = driverA, targetB = driverB) => {
    const key = `${sessionKey}|${targetA}|${targetB}`;
    if (cache[key]) {
      setComparison(cache[key]);
      setErrorMsg(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      let data: F1HeadToHeadComparison;
      if (fetcher) {
        data = await fetcher(sessionKey, targetA, targetB);
      } else {
        const res = await fetch(
          `/api/telemetry/f1/compare?sessionKey=${sessionKey}&driverA=${targetA}&driverB=${targetB}`
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        data = (await res.json()) as F1HeadToHeadComparison;
      }
      setCache((prev) => ({ ...prev, [key]: data }));
      setComparison(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load head-to-head telemetry');
    } finally {
      setLoading(false);
    }
  };

  if (drivers.length < 2) return null;

  const width = 760;
  const height = 220;
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxSpeed = 360;

  const samplesA = comparison?.driverA.samples || [];
  const samplesB = comparison?.driverB.samples || [];
  const ptsCount = Math.max(samplesA.length, samplesB.length);
  const xAt = (i: number) =>
    ptsCount > 1 ? padL + (i / (ptsCount - 1)) * plotW : padL;
  const ySpeed = (v: number) =>
    padT + plotH - (Math.min(Math.max(v, 0), maxSpeed) / maxSpeed) * plotH;
  const yPct = (v: number) =>
    padT + plotH - (Math.min(Math.max(v, 0), 100) / 100) * plotH;

  const buildPath = (arr: typeof samplesA, getter: (s: (typeof samplesA)[number]) => number, yFn: (v: number) => number) =>
    arr.map((s, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yFn(getter(s)).toFixed(1)}`).join(' ');

  const colorA = comparison?.driverA.color || '#e10600';
  const colorB = comparison?.driverB.color || '#38bdf8';

  const activeIdx =
    hoverIdx !== null && hoverIdx < ptsCount
      ? hoverIdx
      : ptsCount > 0
        ? Math.floor(ptsCount / 2)
        : 0;
  const ptA = samplesA[activeIdx];
  const ptB = samplesB[activeIdx];

  return (
    <div className="rounded-xl bg-black/45 border border-white/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400">
            <GitCompare className="w-4 h-4" />
          </div>
          <div>
            <h5 className="font-display font-bold text-sm uppercase tracking-wider text-white">
              Head-to-Head Driver Telemetry Overlay
            </h5>
            <div className="text-[11px] text-gray-400">
              Overlay fastest clean lap speed, throttle, brake traces &amp; S1/S2/S3 deltas
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor={`h2h-driver-a-${sessionKey}`} className="text-[10px] font-bold uppercase text-gray-400">
              Driver A
            </label>
            <select
              id={`h2h-driver-a-${sessionKey}`}
              value={driverA}
              onChange={(e) => setDriverA(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-[#0d0f14] border border-white/15 text-xs text-white focus:outline-none focus:border-[#e10600]"
            >
              {drivers.map((d) => (
                <option key={d.driverNumber} value={d.driverNumber}>
                  #{d.driverNumber} {d.acronym} ({d.team})
                  {d.bestLapTime ? ` • ${formatLapDuration(d.bestLapTime)}` : ''}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs font-bold text-gray-500">VS</span>

          <div className="flex items-center gap-1.5">
            <label htmlFor={`h2h-driver-b-${sessionKey}`} className="text-[10px] font-bold uppercase text-gray-400">
              Driver B
            </label>
            <select
              id={`h2h-driver-b-${sessionKey}`}
              value={driverB}
              onChange={(e) => setDriverB(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg bg-[#0d0f14] border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
            >
              {drivers.map((d) => (
                <option key={d.driverNumber} value={d.driverNumber}>
                  #{d.driverNumber} {d.acronym} ({d.team})
                  {d.bestLapTime ? ` • ${formatLapDuration(d.bestLapTime)}` : ''}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={loading || driverA === driverB}
            onClick={() => {
              void handleCompare();
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[#e10600] hover:bg-[#c20500] disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Comparing...</span>
              </>
            ) : (
              <>
                <Gauge className="w-3.5 h-3.5" />
                <span>Compare Drivers</span>
              </>
            )}
          </button>
        </div>
      </div>

      {driverA === driverB && (
        <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
          Select two different drivers above to compare telemetry traces.
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          {errorMsg}
        </div>
      )}

      {comparison && (
        <div className="space-y-4">
          {/* Sector & Lap Deltas Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Lap Delta (A-B)', val: comparison.deltas.lapSec, a: formatLapDuration(comparison.driverA.lapDuration), b: formatLapDuration(comparison.driverB.lapDuration) },
              { label: 'Sector 1 Delta', val: comparison.deltas.s1Sec, a: formatSectorSeconds(comparison.driverA.s1), b: formatSectorSeconds(comparison.driverB.s1) },
              { label: 'Sector 2 Delta', val: comparison.deltas.s2Sec, a: formatSectorSeconds(comparison.driverA.s2), b: formatSectorSeconds(comparison.driverB.s2) },
              { label: 'Sector 3 Delta', val: comparison.deltas.s3Sec, a: formatSectorSeconds(comparison.driverA.s3), b: formatSectorSeconds(comparison.driverB.s3) },
            ].map((item) => {
              const badge = formatDeltaBadge(item.val);
              return (
                <div
                  key={item.label}
                  className="p-2.5 rounded-lg bg-black/50 border border-white/10 space-y-1"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {item.label}
                  </div>
                  <div className={`inline-block px-2 py-0.5 rounded border text-xs font-mono font-bold ${badge.cls}`}>
                    {badge.label}
                  </div>
                  <div className="text-[10px] font-mono text-gray-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span className="whitespace-nowrap">{comparison.driverA.acronym}: {item.a}</span>
                    <span className="whitespace-nowrap">{comparison.driverB.acronym}: {item.b}</span>
                  </div>
                </div>
              );
            })}

            <div className="p-2.5 rounded-lg bg-black/50 border border-white/10 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Peak Speed
              </div>
              <div className="text-xs font-mono font-bold text-white">
                {comparison.driverA.peakSpeed} vs {comparison.driverB.peakSpeed} km/h
              </div>
              <div className="text-[10px] font-mono text-sky-300">
                Diff: {comparison.deltas.peakSpeedKmh >= 0 ? '+' : ''}
                {comparison.deltas.peakSpeedKmh} km/h
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-black/50 border border-white/10 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Full Throttle
              </div>
              <div className="text-xs font-mono font-bold text-white">
                {comparison.driverA.fullThrottlePct}% vs {comparison.driverB.fullThrottlePct}%
              </div>
              <div className="text-[10px] font-mono text-emerald-300">
                Braking: {comparison.driverA.brakingPct}% / {comparison.driverB.brakingPct}%
              </div>
            </div>
          </div>

          {/* Synchronized Multi-Trace Chart */}
          {ptsCount >= 2 ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 border border-white/10 text-white">
                    <span className="w-3 h-0.5" style={{ backgroundColor: colorA }} />
                    {comparison.driverA.acronym} (L{comparison.driverA.lapNumber ?? '—'})
                    {ptA ? ` • ${ptA.speed} km/h • T${ptA.throttle}% • B${ptA.brake}%` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 border border-white/10 text-gray-200">
                    <span className="w-3 h-0.5 border-t-2 border-dashed" style={{ borderColor: colorB }} />
                    {comparison.driverB.acronym} (L{comparison.driverB.lapNumber ?? '—'})
                    {ptB ? ` • ${ptB.speed} km/h • T${ptB.throttle}% • B${ptB.brake}%` : ''}
                  </span>
                </div>
                <span className="text-[10px] text-gray-400">Hover chart to inspect delta along lap</span>
              </div>

              <div className="w-full overflow-hidden rounded-lg bg-black/40 border border-white/5 p-2">
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  className="w-full h-52 block select-none"
                  role="img"
                  aria-label="Head-to-head F1 speed, throttle, and brake telemetry comparison"
                  data-testid="h2h-telemetry-svg"
                  onMouseLeave={() => setHoverIdx(null)}
                >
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

                  {/* Throttle & Brake Subtle Background Traces */}
                  {samplesA.length > 1 && (
                    <path
                      d={buildPath(samplesA, (s) => s.throttle, yPct)}
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth="1.3"
                      strokeOpacity="0.55"
                    />
                  )}
                  {samplesB.length > 1 && (
                    <path
                      d={buildPath(samplesB, (s) => s.throttle, yPct)}
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth="1.2"
                      strokeDasharray="3 3"
                      strokeOpacity="0.45"
                    />
                  )}
                  {samplesA.length > 1 && (
                    <path
                      d={buildPath(samplesA, (s) => s.brake, yPct)}
                      fill="none"
                      stroke="#0ea5e9"
                      strokeWidth="1.2"
                      strokeOpacity="0.55"
                    />
                  )}

                  {/* Primary Speed Overlay Lines */}
                  {samplesB.length > 1 && (
                    <path
                      d={buildPath(samplesB, (s) => s.speed, ySpeed)}
                      fill="none"
                      stroke={colorB}
                      strokeWidth="2.1"
                      strokeDasharray="5 3"
                    />
                  )}
                  {samplesA.length > 1 && (
                    <path
                      d={buildPath(samplesA, (s) => s.speed, ySpeed)}
                      fill="none"
                      stroke={colorA}
                      strokeWidth="2.5"
                    />
                  )}

                  {hoverIdx !== null && hoverIdx < ptsCount && (
                    <g>
                      <line
                        x1={xAt(hoverIdx)}
                        y1={padT}
                        x2={xAt(hoverIdx)}
                        y2={padT + plotH}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth="1"
                      />
                      {ptA && (
                        <circle
                          cx={xAt(hoverIdx)}
                          cy={ySpeed(ptA.speed)}
                          r="4"
                          fill={colorA}
                          stroke="#fff"
                          strokeWidth="1.3"
                        />
                      )}
                      {ptB && (
                        <circle
                          cx={xAt(hoverIdx)}
                          cy={ySpeed(ptB.speed)}
                          r="4"
                          fill={colorB}
                          stroke="#fff"
                          strokeWidth="1.3"
                        />
                      )}
                    </g>
                  )}

                  {Array.from({ length: ptsCount }).map((_, idx) => {
                    const sliceW = plotW / ptsCount;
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

                  <text x={padL} y={height - 5} fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
                    0% Lap Distance
                  </text>
                  <text x={padL + plotW / 2} y={height - 5} textAnchor="middle" fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
                    50%
                  </text>
                  <text x={width - padR} y={height - 5} textAnchor="end" fill="rgba(156,163,175,0.7)" fontSize="9" fontFamily="monospace">
                    100% Lap
                  </text>
                </svg>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-400 px-1">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-white inline-block" /> Solid: {comparison.driverA.acronym} Speed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 border-t border-dashed border-gray-300 inline-block" /> Dashed: {comparison.driverB.acronym} Speed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Throttle (%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" /> Brake (%)
                  </span>
                </div>
                <span className="font-mono text-gray-500">0–360 km/h • 0–100% Pedal</span>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-white/[0.03] border border-white/10 text-xs text-gray-400">
              {comparison.note || 'Car speed traces unavailable for one or both drivers in this OpenF1 session.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function F1WeekendContextPanel({
  context,
}: {
  context: F1WeekendContext;
}) {
  const [activeTab, setActiveTab] = useState<'stints' | 'pit' | 'rc'>(() =>
    context.stints.length > 0 ? 'stints' : context.pitStops.length > 0 ? 'pit' : 'rc'
  );

  const groupedStints = useMemo(() => {
    const map = new Map<
      number,
      {
        driverNumber: number;
        acronym: string;
        name: string;
        teamColor: string;
        stints: F1WeekendContext['stints'];
      }
    >();
    let maxLap = 1;
    for (const st of context.stints) {
      if (st.lapEnd > maxLap) maxLap = st.lapEnd;
      const existing = map.get(st.driverNumber);
      if (!existing) {
        map.set(st.driverNumber, {
          driverNumber: st.driverNumber,
          acronym: st.driverAcronym,
          name: st.driverName,
          teamColor: st.teamColor,
          stints: [st],
        });
      } else {
        existing.stints.push(st);
      }
    }
    // Order drivers matching session driver ordering if available
    const orderIdx = new Map<number, number>();
    context.drivers.forEach((d, idx) => orderIdx.set(d.driverNumber, idx));
    const list = [...map.values()].sort((a, b) => {
      const ia = orderIdx.get(a.driverNumber) ?? 999;
      const ib = orderIdx.get(b.driverNumber) ?? 999;
      return ia - ib || a.driverNumber - b.driverNumber;
    });
    return { rows: list.slice(0, 20), maxLap };
  }, [context.stints, context.drivers]);

  const hasAnyData =
    Boolean(context.weather) ||
    context.stints.length > 0 ||
    context.pitStops.length > 0 ||
    context.raceControl.length > 0;

  if (!hasAnyData) return null;

  return (
    <div className="rounded-xl bg-black/45 border border-white/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="font-display font-bold text-sm uppercase tracking-wider text-white">
            Tyre Stints, Pit Windows, Race Control &amp; Weather
          </h5>
          <div className="text-[11px] text-gray-400 font-mono">{context.sessionLabel}</div>
        </div>

        <div className="inline-flex rounded-lg bg-black/60 p-0.5 border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('stints')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all inline-flex items-center gap-1 ${
              activeTab === 'stints'
                ? 'bg-[#e10600] text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Timer className="w-3 h-3" />
            <span>Tyre Stints ({groupedStints.rows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pit')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all inline-flex items-center gap-1 ${
              activeTab === 'pit'
                ? 'bg-[#e10600] text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Wrench className="w-3 h-3" />
            <span>Pit Stops ({context.pitStops.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rc')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all inline-flex items-center gap-1 ${
              activeTab === 'rc'
                ? 'bg-[#e10600] text-white'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Flag className="w-3 h-3" />
            <span>Race Control ({context.raceControl.length})</span>
          </button>
        </div>
      </div>

      {context.weather && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-lg bg-black/40 border border-white/10 text-xs">
          <div className="flex items-center gap-2">
            {context.weather.rainfall ? (
              <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div>
              <div className="text-[10px] uppercase text-gray-400 font-bold">Track State</div>
              <div className="font-mono font-bold text-white">
                {context.weather.rainfall ? 'Wet / Rain' : 'Dry Conditions'}
              </div>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-gray-400 font-bold">Track Temp</div>
            <div className="font-mono font-bold text-amber-300">
              {context.weather.trackTempC !== null ? `${context.weather.trackTempC}°C` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-gray-400 font-bold">Air Temp</div>
            <div className="font-mono font-bold text-white">
              {context.weather.airTempC !== null ? `${context.weather.airTempC}°C` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-gray-400 font-bold">Humidity</div>
            <div className="font-mono font-bold text-sky-300">
              {context.weather.humidityPct !== null ? `${context.weather.humidityPct}%` : '—'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Wind className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <div>
              <div className="text-[10px] uppercase text-gray-400 font-bold">Wind</div>
              <div className="font-mono font-bold text-white">
                {context.weather.windSpeedMs !== null ? `${context.weather.windSpeedMs} m/s` : '—'}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'stints' && (
        groupedStints.rows.length > 0 ? (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {groupedStints.rows.map((drv) => (
              <div
                key={drv.driverNumber}
                className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg bg-black/35 border border-white/5"
              >
                <div className="w-36 shrink-0 flex items-center gap-2 text-xs">
                  <span
                    className="w-1.5 h-4 rounded-xs shrink-0"
                    style={{ backgroundColor: drv.teamColor }}
                  />
                  <span className="font-mono font-bold text-white">{drv.acronym}</span>
                  <span className="text-gray-400 truncate text-[11px]">{drv.name}</span>
                </div>
                <div className="flex-1 flex items-center gap-1 min-w-0">
                  {drv.stints.map((st) => {
                    const style = compoundBadgeStyle(st.compound);
                    const lapsCount = Math.max(1, st.lapEnd - st.lapStart + 1);
                    const widthPct = Math.max(12, Math.round((lapsCount / groupedStints.maxLap) * 100));
                    return (
                      <div
                        key={st.stintNumber}
                        style={{ width: `${widthPct}%` }}
                        title={`${st.compound}: Laps ${st.lapStart}–${st.lapEnd} (${lapsCount}L, start age ${st.tyreAgeAtStart}L)`}
                        className={`px-2 py-1 rounded border text-[10px] font-mono font-bold flex items-center justify-between gap-1 truncate ${style.bg} ${style.text} ${style.border}`}
                      >
                        <span>{style.short}</span>
                        <span className="opacity-90">
                          L{st.lapStart}-{st.lapEnd}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-gray-400">
            No tyre stint records available for this OpenF1 session.
          </div>
        )
      )}

      {activeTab === 'pit' && (
        context.pitStops.length > 0 ? (
          <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-lg border border-white/10 bg-black/30">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 px-3">Lap</th>
                  <th className="py-2.5 px-3">Driver</th>
                  <th className="py-2.5 px-3 text-right">Stationary Stop</th>
                  <th className="py-2.5 px-3 text-right">Pit Lane</th>
                  <th className="py-2.5 px-3 text-right">UTC Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {context.pitStops.map((p, idx) => (
                  <tr key={`${p.driverNumber}-${p.lapNumber}-${idx}`} className="hover:bg-white/[0.04]">
                    <td className="py-2 px-3 font-bold text-white">L{p.lapNumber}</td>
                    <td className="py-2 px-3 font-sans">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-1.5 h-4 rounded-xs shrink-0"
                          style={{ backgroundColor: p.teamColor }}
                        />
                        <span className="font-semibold text-white">{p.driverAcronym}</span>
                        <span className="text-gray-400 hidden sm:inline">{p.driverName}</span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-emerald-400 font-bold">
                      {p.stopDurationSec !== null ? `${p.stopDurationSec.toFixed(2)}s` : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-sky-300">
                      {p.pitDurationSec !== null ? `${p.pitDurationSec.toFixed(2)}s` : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-gray-400">{formatUtcClock(p.dateIso)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-gray-400">
            No pit stop logs recorded for this OpenF1 session.
          </div>
        )
      )}

      {activeTab === 'rc' && (
        context.raceControl.length > 0 ? (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {context.raceControl.map((rc, idx) => {
              const flagUpper = (rc.flag || rc.category || '').toUpperCase();
              const badgeCls =
                flagUpper.includes('RED')
                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                  : flagUpper.includes('YELLOW') || flagUpper.includes('SAFETY')
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : flagUpper.includes('GREEN')
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : flagUpper.includes('BLUE')
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-white/10 text-gray-200 border-white/20';

              return (
                <div
                  key={`${rc.dateIso}-${idx}`}
                  className="p-2.5 rounded-lg bg-black/35 border border-white/5 flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${badgeCls}`}>
                        {rc.flag || rc.category}
                      </span>
                      {rc.lapNumber !== null && (
                        <span className="font-mono text-[11px] font-bold text-gray-300">
                          Lap {rc.lapNumber}
                        </span>
                      )}
                      {rc.scope && (
                        <span className="text-[10px] uppercase text-gray-400">{rc.scope}</span>
                      )}
                    </div>
                    <div className="text-gray-100 leading-snug">{rc.message}</div>
                  </div>
                  <span className="font-mono text-[10px] text-gray-400 shrink-0">
                    {formatUtcClock(rc.dateIso)}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-gray-400">
            No FIA race control messages recorded for this session.
          </div>
        )
      )}
    </div>
  );
}
