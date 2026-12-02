import type {
  CacheProvenance,
  RaceResultEntry,
  SeriesBundle,
  TeamResultEntry,
  TelemetrySample,
  VenueRaceResultSnapshot,
  VenueSelection,
} from '../types/motorsport';
import { getTeamStyle, guessCountryCode } from './formatters';

export function isAllowedEspnRef(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const normalized = rawUrl.trim().replace(/^http:\/\//i, 'https://');
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== 'sports.core.api.espn.com') return null;
    if (!parsed.pathname.startsWith('/v2/sports/racing/')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractEspnEventId(refUrl?: string | null): string | null {
  if (!refUrl) return null;
  const m = refUrl.match(/\/events\/(\d+)/);
  return m ? m[1] : null;
}

export function isUpcomingRaceDate(dateIso?: string, nowMs = Date.now()): boolean {
  if (!dateIso) return false;
  const normalized = dateIso.includes('T') ? dateIso : `${dateIso}T23:59:59Z`;
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return false;
  return parsed > nowMs;
}

const F1_FE_WEC_PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const MOTOGP_PTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

export function aggregateTeamResultsFromRows(
  rows: RaceResultEntry[],
  options?: {
    leagueId?: string;
    ignoreGenericTeamNames?: string[];
  }
): TeamResultEntry[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const ignoreSet = new Set(
    (options?.ignoreGenericTeamNames || []).map((s) => s.trim().toLowerCase()).filter(Boolean)
  );
  const useOfficialPts = rows.some(
    (r) => typeof r.points === 'number' && Number.isFinite(r.points)
  );
  const ptsTable = options?.leagueId === '4407' ? MOTOGP_PTS : F1_FE_WEC_PTS;

  const grouped = new Map<
    string,
    {
      team: string;
      color: string;
      badge: string;
      pts: number;
      bestFinish: number;
      drivers: string[];
      bestTime?: string;
      carClass?: string;
    }
  >();

  rows.forEach((row, idx) => {
    const rawTeam = (row.team || '').trim();
    const baseTeam = rawTeam.includes(' • ') ? rawTeam.split(' • ')[0].trim() : rawTeam;
    if (!baseTeam || ignoreSet.has(baseTeam.toLowerCase())) return;

    const pos = Number(row.pos) || idx + 1;
    const score = useOfficialPts
      ? Number(row.points) || 0
      : pos >= 1 && pos <= ptsTable.length
        ? ptsTable[pos - 1]
        : 0;

    const existing = grouped.get(baseTeam.toLowerCase());
    const drvLabel = `P${pos} ${row.name}`;
    if (!existing) {
      const st = getTeamStyle(baseTeam);
      grouped.set(baseTeam.toLowerCase(), {
        team: baseTeam,
        color: row.color || st.color,
        badge: st.badge !== 'DRV' ? st.badge : row.badge,
        pts: score,
        bestFinish: pos,
        drivers: [drvLabel],
        bestTime: row.time,
        carClass: row.carClass || (rawTeam.includes(' • ') ? rawTeam.split(' • ')[1]?.trim() : undefined),
      });
    } else {
      existing.pts = Number((existing.pts + score).toFixed(1));
      if (pos < existing.bestFinish) {
        existing.bestFinish = pos;
        existing.bestTime = row.time;
      }
      if (existing.drivers.length < 4) {
        existing.drivers.push(drvLabel);
      }
    }
  });

  if (grouped.size === 0) return [];

  return [...grouped.values()]
    .sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      return a.bestFinish - b.bestFinish;
    })
    .map((entry, idx) => ({
      pos: idx + 1,
      team: entry.team,
      color: entry.color,
      badge: entry.badge,
      pts: entry.pts,
      bestFinish: entry.bestFinish,
      driversSummary: entry.drivers.join(' • '),
      bestTime: entry.bestTime,
      carClass: entry.carClass,
    }));
}

export function parseJolpicaRaceResults(
  raw: any,
  leagueId: string,
  provenance: CacheProvenance
): VenueRaceResultSnapshot | null {
  const race = raw?.MRData?.RaceTable?.Races?.[0];
  if (!race) return null;

  const circuitName = race.Circuit?.circuitName || race.raceName || 'Official Circuit';
  const locality = race.Circuit?.Location?.locality || '';
  const country = race.Circuit?.Location?.country || '';
  const cc = guessCountryCode(`${race.raceName || ''} ${country} ${locality}`);

  const resultsList: any[] = Array.isArray(race.Results) ? race.Results : [];
  const rows: RaceResultEntry[] = resultsList.map((r: any, idx: number) => {
    const teamName = r.Constructor?.name || 'Constructor';
    const st = getTeamStyle(teamName);
    const given = r.Driver?.givenName ? `${r.Driver.givenName[0]}. ` : '';
    const family = r.Driver?.familyName || r.Driver?.driverId || `Driver ${idx + 1}`;
    return {
      pos: Number(r.position) || idx + 1,
      name: `${given}${family}`.trim(),
      team: teamName,
      color: st.color,
      badge: st.badge,
      time: r.Time?.time || r.status || 'Finished',
      grid: r.grid ? String(r.grid) : undefined,
      laps: r.laps ? String(r.laps) : undefined,
      fastestLap: r.FastestLap?.Time?.time || undefined,
      points:
        r.points !== undefined && r.points !== null && Number.isFinite(Number(r.points))
          ? Number(r.points)
          : undefined,
      driverNumber: r.number ? String(r.number) : undefined,
    };
  });

  const teamRows = aggregateTeamResultsFromRows(rows, { leagueId });

  return {
    leagueId,
    title: race.raceName || 'Grand Prix',
    circuitName,
    locality,
    countryCode: cc !== 'un' ? cc : 'un',
    dateIso: race.date,
    roundLabel: race.round ? `Round ${race.round}` : undefined,
    round: race.round,
    status: rows.length > 0 ? 'COMPLETED' : 'UPCOMING',
    sourceLabel: `Jolpica-F1 • ${circuitName}`,
    provenance,
    notice:
      rows.length === 0
        ? `Race at ${circuitName} has not been classified yet.`
        : undefined,
    rows,
    teamRows,
  };
}

export function matchOpenF1HistoricalSession<
  T extends {
    session_key?: number;
    date_start?: string;
    circuit_short_name?: string;
    country_name?: string;
    location?: string;
  },
>(
  sessions: T[],
  target: { dateIso?: string; title?: string; circuitName?: string; locality?: string }
): T | null {
  if (!Array.isArray(sessions) || sessions.length === 0) return null;
  const targetMs = target.dateIso ? Date.parse(target.dateIso.slice(0, 10) + 'T12:00:00Z') : Number.NaN;
  const hint = `${target.title || ''} ${target.circuitName || ''} ${target.locality || ''}`.toLowerCase();

  let best: T | null = null;
  let bestScore = -1;

  for (const s of sessions) {
    let score = 0;
    const sDate = s.date_start ? Date.parse(s.date_start.slice(0, 10) + 'T12:00:00Z') : Number.NaN;
    if (!Number.isNaN(targetMs) && !Number.isNaN(sDate)) {
      const diffDays = Math.abs(targetMs - sDate) / 86_400_000;
      if (diffDays <= 1.5) score += 100;
      else if (diffDays <= 4) score += 60;
      else if (diffDays > 14) score -= 50;
    }

    const circuitTok = (s.circuit_short_name || '').toLowerCase();
    const locTok = (s.location || '').toLowerCase();
    const countryTok = (s.country_name || '').toLowerCase();
    if (circuitTok && hint.includes(circuitTok)) score += 45;
    if (locTok && hint.includes(locTok)) score += 40;
    if (countryTok && hint.includes(countryTok)) score += 30;

    if (score > bestScore && score >= 40) {
      bestScore = score;
      best = s;
    }
  }

  return best;
}

export function selectFastestCleanLapWindow(
  laps: Array<{
    driver_number?: number;
    lap_number?: number;
    date_start?: string | null;
    lap_duration?: number | null;
    is_pit_out_lap?: boolean;
  }>,
  preferredDriverNumber?: number
): {
  driverNumber: number;
  lapNumber: number;
  lapDuration: number;
  dateStartIso: string;
  dateEndIso: string;
} | null {
  if (!Array.isArray(laps) || laps.length === 0) return null;
  const valid = laps.filter((l) => {
    const dur = Number(l?.lap_duration);
    return (
      Number.isFinite(Number(l?.driver_number)) &&
      !l?.is_pit_out_lap &&
      Boolean(l?.date_start) &&
      Number.isFinite(dur) &&
      dur >= 45 &&
      dur <= 180
    );
  });
  if (valid.length === 0) return null;

  const pref = preferredDriverNumber
    ? valid.filter((l) => Number(l.driver_number) === preferredDriverNumber)
    : [];
  const pool = pref.length > 0 ? pref : valid;
  pool.sort((a, b) => Number(a.lap_duration) - Number(b.lap_duration));

  const best = pool[0];
  const startMs = Date.parse(String(best.date_start));
  if (Number.isNaN(startMs)) return null;
  const durSec = Number(best.lap_duration);
  const endMs = startMs + Math.ceil(durSec * 1000) + 1500;

  return {
    driverNumber: Number(best.driver_number),
    lapNumber: Number(best.lap_number) || 1,
    lapDuration: durSec,
    dateStartIso: new Date(startMs).toISOString(),
    dateEndIso: new Date(endMs).toISOString(),
  };
}

export function downsampleTelemetrySamples(
  rawCarData: Array<{
    speed?: number;
    throttle?: number;
    brake?: number;
    rpm?: number;
    n_gear?: number;
    date?: string;
  }>,
  maxPoints = 48
): TelemetrySample[] {
  if (!Array.isArray(rawCarData) || rawCarData.length === 0) return [];
  const filtered = rawCarData.filter(
    (pt) => Number.isFinite(Number(pt?.speed)) && Number(pt?.speed) >= 0
  );
  if (filtered.length === 0) return [];

  if (filtered.length <= maxPoints) {
    return filtered.map((pt) => ({
      speed: Math.round(Number(pt.speed) || 0),
      throttle: Math.round(Number(pt.throttle) ?? 0),
      brake: Math.round(Number(pt.brake) ?? 0),
      rpm: pt.rpm !== undefined ? Number(pt.rpm) : undefined,
      n_gear: pt.n_gear !== undefined ? Number(pt.n_gear) : undefined,
      date: pt.date,
    }));
  }

  const out: TelemetrySample[] = [];
  const step = (filtered.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const pt = filtered[Math.round(i * step)];
    out.push({
      speed: Math.round(Number(pt.speed) || 0),
      throttle: Math.round(Number(pt.throttle) ?? 0),
      brake: Math.round(Number(pt.brake) ?? 0),
      rpm: pt.rpm !== undefined ? Number(pt.rpm) : undefined,
      n_gear: pt.n_gear !== undefined ? Number(pt.n_gear) : undefined,
      date: pt.date,
    });
  }
  return out;
}

export function buildVenueOptionsFromBundle(bundle: SeriesBundle): VenueSelection[] {
  const seen = new Set<string>();
  const out: VenueSelection[] = [];

  const pushUnique = (item: VenueSelection) => {
    if (!item.title) return;
    const key = [
      item.idEvent ?? '',
      item.eventRef ?? '',
      item.dateIso?.slice(0, 10) ?? '',
      item.title.toLowerCase(),
    ].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  if (bundle.latestVenue) {
    pushUnique(bundle.latestVenue);
  }

  for (const ev of bundle.apiNextEvents || []) {
    const cc =
      ev.countryCode ||
      guessCountryCode(`${ev.strEvent} ${ev.strVenue || ''} ${ev.strCountry || ''} ${ev.strCity || ''}`);
    const roundNum =
      ev.intRound ??
      (ev.strStatus && /round\s+(\d+)/i.test(ev.strStatus)
        ? ev.strStatus.match(/round\s+(\d+)/i)?.[1]
        : undefined);
    pushUnique({
      leagueId: bundle.leagueId,
      title: ev.strEvent,
      circuitName: ev.strVenue || ev.strCity || ev.strCountry || bundle.config.displayTitle,
      countryCode: cc !== 'un' ? cc : bundle.config.defaultCountryCode,
      dateIso: ev.dateEvent,
      round: roundNum,
      eventRef: ev.eventRef,
      idEvent: ev.idEvent,
      status: ev.strStatus,
    });
  }

  // Merge true past race event objects (e.g. SportsDB eventspastleague) while ignoring synthetic "P1 Driver..." strings
  for (const ev of bundle.apiPastEvents || []) {
    if (!ev.strEvent || /^P\d+\s+/i.test(ev.strEvent)) continue;
    const cc =
      ev.countryCode ||
      guessCountryCode(`${ev.strEvent} ${ev.strVenue || ''} ${ev.strCountry || ''} ${ev.strCity || ''}`);
    pushUnique({
      leagueId: bundle.leagueId,
      title: ev.strEvent,
      circuitName: ev.strVenue || ev.strCity || ev.strCountry || bundle.config.displayTitle,
      countryCode: cc !== 'un' ? cc : bundle.config.defaultCountryCode,
      dateIso: ev.dateEvent,
      round: ev.intRound,
      eventRef: ev.eventRef,
      idEvent: ev.idEvent,
      status: ev.strStatus || 'COMPLETED',
    });
  }

  if (out.length === 0) {
    for (const u of bundle.upcomingList || []) {
      pushUnique({
        leagueId: bundle.leagueId,
        title: u.name,
        circuitName: u.circuitName || u.city,
        countryCode: u.cc,
        dateIso: u.dateIso,
        round: u.round,
        eventRef: u.eventRef,
        idEvent: u.idEvent,
        status: u.status,
      });
    }
  }

  return out;
}

export function findDefaultVenueSelection(bundle: SeriesBundle): VenueSelection | null {
  if (bundle.latestVenue) return bundle.latestVenue;
  const options = buildVenueOptionsFromBundle(bundle);
  if (options.length === 0) return null;

  const now = Date.now();
  const completed = options.filter((o) => o.dateIso && !isUpcomingRaceDate(o.dateIso, now));
  if (completed.length > 0) {
    return completed[completed.length - 1];
  }
  return options[0];
}

export function isVenueSelectionSame(
  a?: VenueSelection | null,
  b?: VenueSelection | null
): boolean {
  if (!a || !b) return false;
  if (a.leagueId !== b.leagueId) return false;
  if (a.eventRef && b.eventRef) return a.eventRef === b.eventRef;
  if (a.idEvent && b.idEvent) return a.idEvent === b.idEvent;
  if (a.dateIso && b.dateIso && a.dateIso.slice(0, 10) !== b.dateIso.slice(0, 10)) {
    return false;
  }
  if (a.round !== undefined && b.round !== undefined && String(a.round) === String(b.round)) {
    return true;
  }
  return a.title.toLowerCase() === b.title.toLowerCase();
}
