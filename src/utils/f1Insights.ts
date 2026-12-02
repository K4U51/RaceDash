import type {
  F1DriverLapTrace,
  F1DriverOption,
  F1HeadToHeadComparison,
  F1PitStopRecord,
  F1RaceControlItem,
  F1TyreStint,
  F1WeatherSummary,
  F1WeekendContext,
  TelemetrySample,
} from '../types/motorsport';
import type { OpenF1DriverRaw, OpenF1LapRaw } from './sectorTiming';

export interface OpenF1StintRaw {
  driver_number?: number;
  stint_number?: number;
  compound?: string | null;
  lap_start?: number | null;
  lap_end?: number | null;
  tyre_age_at_start?: number | null;
}

export interface OpenF1PitRaw {
  driver_number?: number;
  lap_number?: number | null;
  stop_duration?: number | null;
  pit_duration?: number | null;
  lane_duration?: number | null;
  date?: string | null;
}

export interface OpenF1RaceControlRaw {
  date?: string | null;
  lap_number?: number | null;
  category?: string | null;
  flag?: string | null;
  scope?: string | null;
  message?: string | null;
}

export interface OpenF1WeatherRaw {
  date?: string | null;
  air_temperature?: number | null;
  track_temperature?: number | null;
  humidity?: number | null;
  wind_speed?: number | null;
  wind_direction?: number | null;
  rainfall?: number | null;
  pressure?: number | null;
}

function makeDriverLookup(drivers: OpenF1DriverRaw[]): Map<number, OpenF1DriverRaw> {
  const map = new Map<number, OpenF1DriverRaw>();
  for (const d of Array.isArray(drivers) ? drivers : []) {
    const num = Number(d?.driver_number);
    if (Number.isFinite(num)) map.set(num, d);
  }
  return map;
}

function driverMeta(map: Map<number, OpenF1DriverRaw>, driverNumber: number) {
  const d = map.get(driverNumber);
  return {
    acronym: d?.name_acronym || `#${driverNumber}`,
    name: d?.broadcast_name || d?.full_name || `Car #${driverNumber}`,
    team: d?.team_name || 'Formula 1',
    color: d?.team_colour ? `#${String(d.team_colour).replace('#', '')}` : '#9ca3af',
  };
}

export function normalizeTyreCompound(raw?: string | null): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (!upper) return 'UNKNOWN';
  if (upper.includes('SOFT')) return 'SOFT';
  if (upper.includes('MEDIUM')) return 'MEDIUM';
  if (upper.includes('HARD')) return 'HARD';
  if (upper.includes('INTER')) return 'INTERMEDIATE';
  if (upper.includes('WET')) return 'WET';
  return upper;
}

export function parseOpenF1Stints(
  rawStints: OpenF1StintRaw[] | null | undefined,
  drivers: OpenF1DriverRaw[]
): F1TyreStint[] {
  if (!Array.isArray(rawStints) || rawStints.length === 0) return [];
  const dMap = makeDriverLookup(drivers);
  const out: F1TyreStint[] = [];

  for (const s of rawStints) {
    const drvNum = Number(s?.driver_number);
    const lapStart = Number(s?.lap_start);
    const lapEnd = Number(s?.lap_end);
    const stintNum = Number(s?.stint_number);
    if (
      !Number.isFinite(drvNum) ||
      !Number.isFinite(lapStart) ||
      !Number.isFinite(lapEnd) ||
      lapEnd < lapStart
    ) {
      continue;
    }
    const meta = driverMeta(dMap, drvNum);
    out.push({
      driverNumber: drvNum,
      driverAcronym: meta.acronym,
      driverName: meta.name,
      teamColor: meta.color,
      stintNumber: Number.isFinite(stintNum) ? stintNum : 1,
      compound: normalizeTyreCompound(s.compound),
      lapStart,
      lapEnd,
      tyreAgeAtStart: Number.isFinite(Number(s.tyre_age_at_start)) ? Number(s.tyre_age_at_start) : 0,
    });
  }

  return out.sort((a, b) => a.driverNumber - b.driverNumber || a.stintNumber - b.stintNumber);
}

export function parseOpenF1PitStops(
  rawPits: OpenF1PitRaw[] | null | undefined,
  drivers: OpenF1DriverRaw[]
): F1PitStopRecord[] {
  if (!Array.isArray(rawPits) || rawPits.length === 0) return [];
  const dMap = makeDriverLookup(drivers);
  const out: F1PitStopRecord[] = [];

  for (const p of rawPits) {
    const drvNum = Number(p?.driver_number);
    const lapNum = Number(p?.lap_number);
    if (!Number.isFinite(drvNum) || !Number.isFinite(lapNum) || lapNum <= 0) continue;
    const meta = driverMeta(dMap, drvNum);
    const stopDur = Number(p?.stop_duration);
    const laneDur = Number(p?.lane_duration ?? p?.pit_duration);
    out.push({
      driverNumber: drvNum,
      driverAcronym: meta.acronym,
      driverName: meta.name,
      teamColor: meta.color,
      lapNumber: lapNum,
      stopDurationSec: Number.isFinite(stopDur) && stopDur > 0 ? Number(stopDur.toFixed(2)) : null,
      pitDurationSec: Number.isFinite(laneDur) && laneDur > 0 ? Number(laneDur.toFixed(2)) : null,
      dateIso: String(p?.date || ''),
    });
  }

  return out.sort((a, b) => a.lapNumber - b.lapNumber || a.dateIso.localeCompare(b.dateIso));
}

export function parseOpenF1RaceControl(
  rawRc: OpenF1RaceControlRaw[] | null | undefined
): F1RaceControlItem[] {
  if (!Array.isArray(rawRc) || rawRc.length === 0) return [];
  const out: F1RaceControlItem[] = [];

  for (const rc of rawRc) {
    const msg = String(rc?.message || '').replace(/\s+/g, ' ').trim();
    if (!msg) continue;
    const lapVal = Number(rc?.lap_number);
    out.push({
      dateIso: String(rc?.date || ''),
      lapNumber: Number.isFinite(lapVal) && lapVal > 0 ? lapVal : null,
      category: String(rc?.category || 'RaceControl').trim(),
      flag: rc?.flag ? String(rc.flag).trim() : null,
      scope: rc?.scope ? String(rc.scope).trim() : null,
      message: msg,
    });
  }

  // Chronological newest-first for rapid scanning
  return out
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .slice(0, 60);
}

export function summarizeOpenF1Weather(
  rawWeather: OpenF1WeatherRaw[] | null | undefined
): F1WeatherSummary | null {
  if (!Array.isArray(rawWeather) || rawWeather.length === 0) return null;
  const sorted = [...rawWeather].sort((a, b) =>
    String(a?.date || '').localeCompare(String(b?.date || ''))
  );
  const latest = sorted[sorted.length - 1];
  if (!latest) return null;

  const numOrNull = (v: unknown, decimals = 1): number | null => {
    const n = Number(v);
    return Number.isFinite(n) ? Number(n.toFixed(decimals)) : null;
  };

  return {
    airTempC: numOrNull(latest.air_temperature, 1),
    trackTempC: numOrNull(latest.track_temperature, 1),
    humidityPct: numOrNull(latest.humidity, 0),
    windSpeedMs: numOrNull(latest.wind_speed, 1),
    windDirectionDeg: numOrNull(latest.wind_direction, 0),
    rainfall: Number(latest.rainfall) > 0,
    pressureHpa: numOrNull(latest.pressure, 1),
    updatedAtIso: latest.date || undefined,
  };
}

export function buildF1DriverOptions(
  drivers: OpenF1DriverRaw[],
  laps: OpenF1LapRaw[]
): F1DriverOption[] {
  const bestByDriver = new Map<number, number>();
  for (const lap of Array.isArray(laps) ? laps : []) {
    const num = Number(lap?.driver_number);
    const dur = Number(lap?.lap_duration);
    if (!Number.isFinite(num) || !Number.isFinite(dur) || dur < 45 || dur > 200) continue;
    const prev = bestByDriver.get(num);
    if (prev === undefined || dur < prev) {
      bestByDriver.set(num, dur);
    }
  }

  const out: F1DriverOption[] = [];
  const seen = new Set<number>();
  for (const d of Array.isArray(drivers) ? drivers : []) {
    const num = Number(d?.driver_number);
    if (!Number.isFinite(num) || seen.has(num)) continue;
    seen.add(num);
    out.push({
      driverNumber: num,
      acronym: d?.name_acronym || `#${num}`,
      name: d?.broadcast_name || d?.full_name || `Car #${num}`,
      team: d?.team_name || 'Formula 1',
      color: d?.team_colour ? `#${String(d.team_colour).replace('#', '')}` : '#9ca3af',
      bestLapTime: bestByDriver.get(num) ?? null,
    });
  }

  return out.sort((a, b) => {
    if (a.bestLapTime !== null && b.bestLapTime !== null) return a.bestLapTime - b.bestLapTime;
    if (a.bestLapTime !== null) return -1;
    if (b.bestLapTime !== null) return 1;
    return a.driverNumber - b.driverNumber;
  });
}

export function buildF1WeekendContext(params: {
  sessionKey: number;
  sessionLabel: string;
  drivers: OpenF1DriverRaw[];
  laps: OpenF1LapRaw[];
  rawStints?: OpenF1StintRaw[] | null;
  rawPitStops?: OpenF1PitRaw[] | null;
  rawRaceControl?: OpenF1RaceControlRaw[] | null;
  rawWeather?: OpenF1WeatherRaw[] | null;
}): F1WeekendContext {
  return {
    sessionKey: params.sessionKey,
    sessionLabel: params.sessionLabel,
    weather: summarizeOpenF1Weather(params.rawWeather),
    stints: parseOpenF1Stints(params.rawStints, params.drivers),
    pitStops: parseOpenF1PitStops(params.rawPitStops, params.drivers),
    raceControl: parseOpenF1RaceControl(params.rawRaceControl),
    drivers: buildF1DriverOptions(params.drivers, params.laps),
  };
}

export function resampleTelemetrySeries(
  samples: TelemetrySample[],
  targetCount = 48
): TelemetrySample[] {
  if (!Array.isArray(samples) || samples.length === 0) return [];
  if (samples.length === 1 || targetCount <= 1) {
    return [
      {
        speed: Math.round(samples[0].speed),
        throttle: Math.round(samples[0].throttle),
        brake: Math.round(samples[0].brake),
        rpm: samples[0].rpm,
        n_gear: samples[0].n_gear,
      },
    ];
  }

  const out: TelemetrySample[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pos = (i / (targetCount - 1)) * (samples.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(samples.length - 1, Math.ceil(pos));
    const t = pos - lo;
    const a = samples[lo];
    const b = samples[hi];
    out.push({
      speed: Math.round(a.speed + (b.speed - a.speed) * t),
      throttle: Math.round(a.throttle + (b.throttle - a.throttle) * t),
      brake: Math.round(a.brake + (b.brake - a.brake) * t),
      rpm: a.rpm !== undefined ? Math.round(a.rpm + ((b.rpm ?? a.rpm) - a.rpm) * t) : undefined,
      n_gear: samples[Math.round(pos)]?.n_gear,
    });
  }
  return out;
}

function summarizeDriverLap(
  driverNumber: number,
  driverMetaRaw: OpenF1DriverRaw | undefined,
  laps: Array<OpenF1LapRaw & { date_start?: string | null }>,
  samples: TelemetrySample[],
  tracedLapNumber: number | null,
  fallbackColor: string
): F1DriverLapTrace {
  const validPos = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Number(n.toFixed(3)) : null;
  };

  const drvLaps = (Array.isArray(laps) ? laps : []).filter(
    (l) => Number(l?.driver_number) === driverNumber
  );
  const tracedLap =
    (tracedLapNumber !== null
      ? drvLaps.find((l) => Number(l.lap_number) === tracedLapNumber)
      : undefined) ||
    [...drvLaps]
      .filter((l) => validPos(l.lap_duration) !== null && !l.is_pit_out_lap)
      .sort((a, b) => Number(a.lap_duration) - Number(b.lap_duration))[0];

  const normalizedSamples = resampleTelemetrySeries(samples, 48);
  const peakSpeed = normalizedSamples.reduce((m, s) => (s.speed > m ? s.speed : m), 0);
  const fullThrottlePct =
    normalizedSamples.length > 0
      ? Math.round(
          (normalizedSamples.filter((s) => s.throttle >= 95).length / normalizedSamples.length) *
            100
        )
      : 0;
  const brakingPct =
    normalizedSamples.length > 0
      ? Math.round(
          (normalizedSamples.filter((s) => s.brake > 10).length / normalizedSamples.length) * 100
        )
      : 0;

  return {
    driverNumber,
    acronym: driverMetaRaw?.name_acronym || `#${driverNumber}`,
    name: driverMetaRaw?.broadcast_name || driverMetaRaw?.full_name || `Car #${driverNumber}`,
    team: driverMetaRaw?.team_name || 'Formula 1',
    color: driverMetaRaw?.team_colour
      ? `#${String(driverMetaRaw.team_colour).replace('#', '')}`
      : fallbackColor,
    lapNumber: tracedLap ? Number(tracedLap.lap_number) : tracedLapNumber,
    lapDuration: validPos(tracedLap?.lap_duration),
    s1: validPos(tracedLap?.duration_sector_1),
    s2: validPos(tracedLap?.duration_sector_2),
    s3: validPos(tracedLap?.duration_sector_3),
    stSpeed: validPos(tracedLap?.st_speed),
    peakSpeed,
    fullThrottlePct,
    brakingPct,
    samples: normalizedSamples,
  };
}

function signedDelta(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Number((a - b).toFixed(3));
}

export function buildDriverLapCompareMetrics(params: {
  sessionKey: number;
  sessionLabel: string;
  drivers: OpenF1DriverRaw[];
  laps: Array<OpenF1LapRaw & { date_start?: string | null }>;
  driverANumber: number;
  lapANumber: number | null;
  samplesA: TelemetrySample[];
  driverBNumber: number;
  lapBNumber: number | null;
  samplesB: TelemetrySample[];
}): F1HeadToHeadComparison {
  const dMap = makeDriverLookup(params.drivers);
  const traceA = summarizeDriverLap(
    params.driverANumber,
    dMap.get(params.driverANumber),
    params.laps,
    params.samplesA,
    params.lapANumber,
    '#e10600'
  );
  const traceB = summarizeDriverLap(
    params.driverBNumber,
    dMap.get(params.driverBNumber),
    params.laps,
    params.samplesB,
    params.lapBNumber,
    '#38bdf8'
  );

  // Ensure contrast between overlapping traces if teammates have identical team colour
  if (traceA.color.toLowerCase() === traceB.color.toLowerCase()) {
    traceB.color = '#38bdf8';
  }

  let note: string | undefined;
  if (traceA.samples.length === 0 || traceB.samples.length === 0) {
    note =
      'High-frequency car_data waveform unavailable for one or both drivers in this OpenF1 session; showing official sector splits instead.';
  }

  return {
    sessionKey: params.sessionKey,
    sessionLabel: params.sessionLabel,
    driverA: traceA,
    driverB: traceB,
    deltas: {
      lapSec: signedDelta(traceA.lapDuration, traceB.lapDuration),
      s1Sec: signedDelta(traceA.s1, traceB.s1),
      s2Sec: signedDelta(traceA.s2, traceB.s2),
      s3Sec: signedDelta(traceA.s3, traceB.s3),
      peakSpeedKmh: traceA.peakSpeed - traceB.peakSpeed,
      fullThrottlePct: traceA.fullThrottlePct - traceB.fullThrottlePct,
    },
    ...(note ? { note } : {}),
  };
}
