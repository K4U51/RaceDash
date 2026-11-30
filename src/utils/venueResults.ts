import type {
  CacheProvenance,
  RaceResultEntry,
  SeriesBundle,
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
    };
  });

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
  };
}

export function buildVenueOptionsFromBundle(bundle: SeriesBundle): VenueSelection[] {
  const seen = new Set<string>();
  const out: VenueSelection[] = [];

  const pushUnique = (item: VenueSelection) => {
    if (!item.title) return;
    const key = [
      item.round ?? '',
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
