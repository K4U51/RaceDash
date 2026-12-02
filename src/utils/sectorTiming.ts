import type { DriverSectorTiming, SectorTimingSnapshot } from '../types/motorsport';

export interface OpenF1SessionRaw {
  session_key?: number;
  session_name?: string;
  session_type?: string;
  circuit_short_name?: string;
  country_name?: string;
  location?: string;
  year?: number;
  date_start?: string;
  date_end?: string;
  is_cancelled?: boolean;
}

export interface OpenF1DriverRaw {
  driver_number: number;
  name_acronym?: string;
  full_name?: string;
  broadcast_name?: string;
  team_name?: string;
  team_colour?: string;
}

export interface OpenF1LapRaw {
  driver_number: number;
  lap_number: number;
  duration_sector_1?: number | null;
  duration_sector_2?: number | null;
  duration_sector_3?: number | null;
  lap_duration?: number | null;
  i1_speed?: number | null;
  i2_speed?: number | null;
  st_speed?: number | null;
  is_pit_out_lap?: boolean;
}

function validPositive(val: unknown): number | null {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function formatSectorSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  return seconds.toFixed(3);
}

export function formatLapDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  if (mins <= 0) {
    return rem.toFixed(3);
  }
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(3)}`;
}

export function buildSectorTimingSnapshot(
  sessions: OpenF1SessionRaw[],
  drivers: OpenF1DriverRaw[],
  laps: OpenF1LapRaw[]
): SectorTimingSnapshot | null {
  if (!Array.isArray(laps) || laps.length === 0) {
    return null;
  }

  const session = Array.isArray(sessions) && sessions.length > 0 ? sessions[0] : {};
  const driverMap = new Map<number, OpenF1DriverRaw>();
  for (const d of Array.isArray(drivers) ? drivers : []) {
    if (d && Number.isFinite(Number(d.driver_number))) {
      driverMap.set(Number(d.driver_number), d);
    }
  }

  const lapsByDriver = new Map<number, OpenF1LapRaw[]>();
  for (const lap of laps) {
    const drvNum = Number(lap?.driver_number);
    if (!Number.isFinite(drvNum)) continue;
    const list = lapsByDriver.get(drvNum) || [];
    list.push(lap);
    lapsByDriver.set(drvNum, list);
  }

  let sessionBestS1: number | null = null;
  let sessionBestS2: number | null = null;
  let sessionBestS3: number | null = null;
  let sessionBestLap: number | null = null;

  const provisionalRows: DriverSectorTiming[] = [];

  for (const [driverNumber, drvLaps] of lapsByDriver.entries()) {
    drvLaps.sort((a, b) => Number(a.lap_number) - Number(b.lap_number));

    let bestS1: number | null = null;
    let bestS2: number | null = null;
    let bestS3: number | null = null;
    let bestLapTime: number | null = null;
    let maxLapNumber = 0;

    for (const lap of drvLaps) {
      if (Number(lap.lap_number) > maxLapNumber) {
        maxLapNumber = Number(lap.lap_number);
      }
      const s1 = validPositive(lap.duration_sector_1);
      const s2 = validPositive(lap.duration_sector_2);
      const s3 = validPositive(lap.duration_sector_3);
      const lt = validPositive(lap.lap_duration);

      if (s1 !== null && (bestS1 === null || s1 < bestS1)) bestS1 = s1;
      if (s2 !== null && (bestS2 === null || s2 < bestS2)) bestS2 = s2;
      if (s3 !== null && (bestS3 === null || s3 < bestS3)) bestS3 = s3;
      if (lt !== null && (bestLapTime === null || lt < bestLapTime)) bestLapTime = lt;
    }

    if (bestS1 !== null && (sessionBestS1 === null || bestS1 < sessionBestS1)) {
      sessionBestS1 = bestS1;
    }
    if (bestS2 !== null && (sessionBestS2 === null || bestS2 < sessionBestS2)) {
      sessionBestS2 = bestS2;
    }
    if (bestS3 !== null && (sessionBestS3 === null || bestS3 < sessionBestS3)) {
      sessionBestS3 = bestS3;
    }
    if (bestLapTime !== null && (sessionBestLap === null || bestLapTime < sessionBestLap)) {
      sessionBestLap = bestLapTime;
    }

    // Prefer the most recent lap that has complete sector timings; fall back to the very latest lap
    const completeLaps = drvLaps.filter(
      (l) =>
        validPositive(l.duration_sector_1) !== null &&
        validPositive(l.duration_sector_2) !== null &&
        validPositive(l.duration_sector_3) !== null
    );
    const latestLap = completeLaps.length > 0 ? completeLaps[completeLaps.length - 1] : drvLaps[drvLaps.length - 1];

    const drvMeta = driverMap.get(driverNumber);
    const rawColor = drvMeta?.team_colour ? `#${drvMeta.team_colour.replace('#', '')}` : '#9ca3af';

    provisionalRows.push({
      driverNumber,
      acronym: drvMeta?.name_acronym || `#${driverNumber}`,
      name: drvMeta?.broadcast_name || drvMeta?.full_name || `Car #${driverNumber}`,
      team: drvMeta?.team_name || 'Formula 1 Entry',
      color: rawColor,
      lapsCompleted: maxLapNumber,
      latestLapNumber: latestLap ? Number(latestLap.lap_number) : null,
      latestS1: validPositive(latestLap?.duration_sector_1),
      latestS2: validPositive(latestLap?.duration_sector_2),
      latestS3: validPositive(latestLap?.duration_sector_3),
      latestLapTime: validPositive(latestLap?.lap_duration),
      bestS1,
      bestS2,
      bestS3,
      bestLapTime,
      stSpeed: validPositive(latestLap?.st_speed),
      i1Speed: validPositive(latestLap?.i1_speed),
      i2Speed: validPositive(latestLap?.i2_speed),
      gapToBestSec: null,
      isPitOutLap: Boolean(latestLap?.is_pit_out_lap),
    });
  }

  provisionalRows.sort((a, b) => {
    if (a.bestLapTime !== null && b.bestLapTime !== null) {
      return a.bestLapTime - b.bestLapTime;
    }
    if (a.bestLapTime !== null) return -1;
    if (b.bestLapTime !== null) return 1;
    return b.lapsCompleted - a.lapsCompleted;
  });

  const rows = provisionalRows.map((row) => ({
    ...row,
    gapToBestSec:
      row.bestLapTime !== null && sessionBestLap !== null
        ? Number((row.bestLapTime - sessionBestLap).toFixed(3))
        : null,
  }));

  if (rows.length === 0) return null;

  return {
    sessionKey: typeof session.session_key === 'number' ? session.session_key : null,
    sessionName: session.session_name || session.session_type || 'Latest Session',
    circuitName: session.circuit_short_name || session.location || 'Circuit',
    countryName: session.country_name || '',
    year: session.year ?? null,
    sessionBestS1,
    sessionBestS2,
    sessionBestS3,
    sessionBestLap,
    rows,
    sourceLabel: `OpenF1 • ${session.circuit_short_name || 'Latest'} ${session.session_name || 'Session'}`,
  };
}

export function isOpenF1SessionLive(
  session: OpenF1SessionRaw | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!session || session.is_cancelled) return false;
  const startMs = Date.parse(session.date_start ?? '');
  if (Number.isNaN(startMs)) return false;

  const parsedEnd = session.date_end ? Date.parse(session.date_end) : Number.NaN;
  const endMs = Number.isNaN(parsedEnd) ? startMs + 4 * 60 * 60 * 1000 : parsedEnd;

  return nowMs >= startMs - 5 * 60 * 1000 && nowMs <= endMs + 10 * 60 * 1000;
}

export function formatLastSessionHint(
  session: OpenF1SessionRaw | null | undefined
): string | null {
  if (!session) return null;
  const label = [
    session.circuit_short_name || session.location || '',
    session.session_name || session.session_type || '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();
  const rawDate = session.date_end || session.date_start || '';
  const datePart = rawDate ? rawDate.slice(0, 10) : '';

  if (!label && !datePart) return 'No live F1 session right now';
  if (label && datePart) return `No live F1 session right now (Last: ${label} • ${datePart})`;
  return `No live F1 session right now (Last: ${label || datePart})`;
}

