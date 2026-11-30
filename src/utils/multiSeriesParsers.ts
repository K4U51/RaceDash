import type { RaceResultEntry, StandingEntry } from '../types/motorsport';
import { getTeamStyle, guessCountryCode } from './formatters';
import { formatLapDuration } from './sectorTiming';

export interface ParsedWikiCalendarEvent {
  round: string;
  name: string;
  circuit: string;
  country: string;
  dateIso: string;
  countryCode: string;
}

export interface ParsedIcsEvent {
  uid: string;
  round: string;
  name: string;
  location: string;
  dateIso: string;
  countryCode: string;
}

const MONTH_INDEX: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#160;|&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&ndash;|&#8211;|&mdash;|&#8212;/gi, '–')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

export function parseWikipediaTables(html: string): string[][][] {
  if (!html) return [];
  const tableMatches = [
    ...html.matchAll(/<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/gi),
  ];

  return tableMatches.map((tblMatch) => {
    const rowMatches = [...tblMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const grid: string[][] = [];

    for (let r = 0; r < rowMatches.length; r++) {
      if (!grid[r]) grid[r] = [];
      const cells = [
        ...rowMatches[r][1].matchAll(/<(th|td)([^>]*)>([\s\S]*?)<\/\1>/gi),
      ];
      let col = 0;

      for (const cell of cells) {
        while (grid[r][col] !== undefined) col++;
        const attrs = cell[2] || '';
        const rowspan = Math.max(1, Number(attrs.match(/rowspan=["']?(\d+)/i)?.[1] || 1));
        const colspan = Math.max(1, Number(attrs.match(/colspan=["']?(\d+)/i)?.[1] || 1));
        const cleanText = decodeHtmlEntities(
          cell[3]
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<sup[\s\S]*?<\/sup>/gi, '')
            .replace(/<span[^>]*class="[^"]*flagicon[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '')
            .replace(/<[^>]+>/g, ' ')
        )
          .replace(/\s+/g, ' ')
          .trim();

        for (let rr = 0; rr < rowspan; rr++) {
          for (let cc = 0; cc < colspan; cc++) {
            if (!grid[r + rr]) grid[r + rr] = [];
            grid[r + rr][col + cc] = cleanText;
          }
        }
        col += colspan;
      }
    }

    return grid;
  });
}

export function parseWikiDayMonthDate(rawDate: string, fallbackYear: number): string | undefined {
  if (!rawDate) return undefined;
  const cleaned = rawDate
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Handle "6 December 2025", "13–14 February 2026", "1 March"
  const m1 = cleaned.match(
    /(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s+([A-Za-z]+)(?:\s+(\d{4}))?/i
  );
  if (m1) {
    const day = m1[1].padStart(2, '0');
    const mon = MONTH_INDEX[m1[2].toLowerCase()];
    const yr = m1[3] || String(fallbackYear);
    if (mon) return `${yr}-${mon}-${day}`;
  }

  // Handle "December 6, 2025" or "March 1"
  const m2 = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:\s*[–-]\s*\d{1,2})?(?:,?\s+(\d{4}))?/i
  );
  if (m2) {
    const mon = MONTH_INDEX[m2[1].toLowerCase()];
    const day = m2[2].padStart(2, '0');
    const yr = m2[3] || String(fallbackYear);
    if (mon) return `${yr}-${mon}-${day}`;
  }

  const iso = cleaned.match(/(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : undefined;
}

export function extractWikiCalendarEvents(
  tables: string[][][],
  defaultYear: number
): ParsedWikiCalendarEvent[] {
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.toLowerCase());
    const idxRound = headers.findIndex((h) => /^(rnd|round|no\.?)$/i.test(h.trim()));
    const idxDate = headers.findIndex((h) => h.includes('date'));
    const idxRace = headers.findIndex(
      (h) => h.includes('prix') || h.includes('race') || h.includes('event')
    );
    const idxCircuit = headers.findIndex((h) => h.includes('circuit') || h.includes('track'));
    const idxCountry = headers.findIndex(
      (h) => h.includes('country') || h.includes('location')
    );

    if (idxRound < 0 || idxDate < 0 || (idxRace < 0 && idxCircuit < 0)) {
      continue;
    }

    const events: ParsedWikiCalendarEvent[] = [];
    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row || row.length < 3) continue;
      const roundRaw = (row[idxRound] || '').trim();
      const nameRaw = (idxRace >= 0 ? row[idxRace] : row[idxCircuit]) || '';
      if (!nameRaw || /prologue|test|cancelled/i.test(nameRaw)) continue;
      const roundNum = roundRaw.replace(/[^0-9]/g, '') || String(events.length + 1);
      if (!roundRaw && !/^\d+$/.test(roundNum)) continue;

      const dateIso = parseWikiDayMonthDate(row[idxDate] || '', defaultYear);
      if (!dateIso) continue;

      const circuit =
        (idxCircuit >= 0 ? row[idxCircuit] : '')?.replace(/\s*,\s*/g, ', ').trim() || nameRaw;
      const country = (idxCountry >= 0 ? row[idxCountry] : '')?.trim() || '';
      const cc = guessCountryCode(`${nameRaw} ${country} ${circuit}`);

      events.push({
        round: roundNum,
        name: nameRaw.trim(),
        circuit,
        country,
        dateIso,
        countryCode: cc,
      });
    }

    if (events.length >= 3) {
      return events;
    }
  }

  return [];
}

export function extractWikiStandings(
  tables: string[][][],
  mode: 'drivers' | 'constructors',
  fallbackTeamLabel: string
): StandingEntry[] {
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxPts = low.findIndex((h) => h === 'pts' || h === 'pts.' || h === 'points');
    if (idxPos < 0 || idxPts < 0) continue;

    const idxDriver = low.findIndex((h) => h === 'driver' || h === 'rider');
    const idxTeamCol = low.findIndex((h) => h === 'team' || h === 'entrant');
    const idxBikeCol = low.findIndex((h) => h === 'bike' || h === 'manufacturer');
    const idxConstructorCol = low.findIndex(
      (h) => h === 'constructor' || h === 'manufacturer' || h === 'team'
    );

    if (mode === 'drivers' && idxDriver < 0) continue;
    if (mode === 'constructors' && (idxDriver >= 0 || idxConstructorCol < 0)) continue;

    const nameIdx = mode === 'drivers' ? idxDriver : idxConstructorCol;
    const out: StandingEntry[] = [];
    const seen = new Set<string>();

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row || row.length <= idxPts) continue;
      const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
      const entityName = (row[nameIdx] || '').trim();
      const ptsRaw = (row[idxPts] || '').replace(/[^0-9.-]/g, '');
      const ptsVal = Number(ptsRaw);
      if (!posVal || !entityName || Number.isNaN(ptsVal)) continue;

      const key = `${posVal}|${entityName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const teamName =
        mode === 'drivers'
          ? (idxTeamCol >= 0 && row[idxTeamCol]) ||
            (idxBikeCol >= 0 && row[idxBikeCol]) ||
            fallbackTeamLabel
          : entityName;
      const st = getTeamStyle(teamName || entityName);
      out.push({
        pos: posVal,
        name: entityName,
        team: teamName,
        color: st.color,
        badge: st.badge,
        pts: ptsVal,
      });
    }

    if (out.length >= 3) {
      return out.slice(0, 20);
    }
  }

  return [];
}

function parseFinishOrderToken(raw: string): { sortKey: number; label: string; isClassified: boolean } {
  const token = raw.trim();
  const numMatch = token.match(/^(\d{1,2})/);
  if (numMatch) {
    const pos = Number(numMatch[1]);
    return { sortKey: pos, label: pos === 1 ? 'Winner' : `P${pos}`, isClassified: true };
  }
  if (!token || token === '–' || token === '-' || /^(wd|dns|dnp|ex)$/i.test(token)) {
    return { sortKey: 999, label: token || '—', isClassified: false };
  }
  return { sortKey: 900, label: token, isClassified: false };
}

export function extractWikiVenueResults(
  tables: string[][][],
  params: {
    roundNumber?: number;
    circuitName: string;
    defaultTeamLabel: string;
  }
): RaceResultEntry[] {
  const { roundNumber, circuitName, defaultTeamLabel } = params;
  if (!roundNumber || roundNumber < 1) return [];

  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxDriver = low.findIndex((h) => h === 'driver' || h === 'rider');
    const idxPts = low.findIndex((h) => h === 'pts' || h === 'pts.' || h === 'points');
    if (idxPos < 0 || idxDriver < 0 || idxPts < 0) continue;

    const idxTeam = low.findIndex((h) => h === 'team' || h === 'entrant');
    const idxBike = low.findIndex((h) => h === 'bike' || h === 'manufacturer');
    const metaEndIdx = Math.max(idxDriver, idxTeam, idxBike);
    const roundColsCount = idxPts - (metaEndIdx + 1);
    if (roundNumber > roundColsCount) continue;

    const targetCol = metaEndIdx + roundNumber;
    const entries: Array<{
      sortKey: number;
      name: string;
      team: string;
      time: string;
      isClassified: boolean;
    }> = [];
    const seenDrivers = new Set<string>();

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row || row.length <= targetCol) continue;
      const driver = (row[idxDriver] || '').trim();
      const rawCell = (row[targetCol] || '').trim();
      if (!driver || !rawCell || /^(pos\.?|driver|rider|colour)$/i.test(driver)) continue;
      if (seenDrivers.has(driver.toLowerCase())) continue;

      const parsed = parseFinishOrderToken(rawCell);
      if (parsed.sortKey === 999) continue;
      seenDrivers.add(driver.toLowerCase());

      const team =
        (idxTeam >= 0 && row[idxTeam]) ||
        (idxBike >= 0 && row[idxBike]) ||
        defaultTeamLabel;
      entries.push({
        sortKey: parsed.sortKey,
        name: driver,
        team,
        time: parsed.label,
        isClassified: parsed.isClassified,
      });
    }

    if (entries.length >= 3) {
      entries.sort((a, b) => a.sortKey - b.sortKey);
      return entries.slice(0, 30).map((item, idx) => {
        const st = getTeamStyle(item.team || circuitName);
        return {
          pos: item.isClassified && item.sortKey < 100 ? item.sortKey : idx + 1,
          name: item.name,
          team: item.team,
          color: st.color,
          badge: st.badge,
          time: item.time,
        };
      });
    }
  }

  return [];
}

export function parseFormulaEIcs(icsText: string): ParsedIcsEvent[] {
  if (!icsText) return [];
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const blocks = [...unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)];
  const out: ParsedIcsEvent[] = [];

  for (const block of blocks) {
    const body = block[1];
    const getField = (key: string) => {
      const m = body.match(new RegExp(`^${key}(?:;[^:]*)?:(.*)$`, 'm'));
      return m ? m[1].replace(/\\,/g, ',').replace(/\\n/g, ' ').trim() : '';
    };

    const summary = getField('SUMMARY');
    const dtStart = getField('DTSTART');
    const location = getField('LOCATION');
    const uid = getField('UID');

    const dateMatch = dtStart.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!summary || !dateMatch) continue;
    const dateIso = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;

    const roundMatch = summary.match(/^R(\d+)\s+(.*)$/i) || uid.match(/-r(\d+)$/i);
    const round = roundMatch ? String(Number(roundMatch[1])) : String(out.length + 1);
    const cleanName = summary.replace(/^R\d+\s+/i, '').trim();
    const cc = guessCountryCode(`${cleanName} ${location}`);

    out.push({
      uid: uid || `${dateIso}-${round}`,
      round,
      name: cleanName,
      location: location || cleanName,
      dateIso,
      countryCode: cc,
    });
  }

  return out.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
}

export function formatSecondsClock(totalSeconds?: number | null): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '—';
  }
  if (totalSeconds >= 3600) {
    const hrs = Math.floor(totalSeconds / 3600);
    const rem = totalSeconds - hrs * 3600;
    const mins = Math.floor(rem / 60);
    const secs = (rem - mins * 60).toFixed(3).padStart(6, '0');
    return `${hrs}:${String(mins).padStart(2, '0')}:${secs}`;
  }
  return formatLapDuration(totalSeconds);
}

export function parseOpenWecResults(rawRows: unknown, fallbackSeriesLabel: string): RaceResultEntry[] {
  if (!Array.isArray(rawRows)) return [];
  const sorted = [...rawRows].sort(
    (a: any, b: any) => (Number(a?.position) || 999) - (Number(b?.position) || 999)
  );

  return sorted.slice(0, 30).map((row: any, idx: number) => {
    const teamName = row?.team || row?.vehicle || fallbackSeriesLabel;
    const st = getTeamStyle(teamName);
    const driversArr: any[] = Array.isArray(row?.drivers) ? row.drivers : [];
    const driverNames = driversArr
      .slice(0, 3)
      .map((d) => {
        const f = d?.first_name ? `${d.first_name[0]}. ` : '';
        const l = d?.last_name || '';
        return `${f}${l}`.trim();
      })
      .filter(Boolean)
      .join(' / ');

    const carNum = row?.car_number ? `#${row.car_number} ` : '';
    const displayName = driverNames ? `${carNum}${driverNames}` : `${carNum}${row?.vehicle || `Entry ${idx + 1}`}`;

    let timeLabel = row?.status || 'Classified';
    if (Number(row?.position) === 1 && row?.total_time_s) {
      timeLabel = formatSecondsClock(Number(row.total_time_s));
    } else if (row?.gap_to_first_s !== null && row?.gap_to_first_s !== undefined) {
      const gap = Number(row.gap_to_first_s);
      if (Number.isFinite(gap) && gap > 0) {
        timeLabel = `+${gap.toFixed(3)}s`;
      }
    }

    return {
      pos: Number(row?.position) || idx + 1,
      name: displayName,
      team: row?.vehicle ? `${teamName} • ${row.vehicle}` : teamName,
      color: st.color,
      badge: row?.car_class ? String(row.car_class).slice(0, 5) : st.badge,
      time: timeLabel,
      laps: row?.laps_completed ? String(row.laps_completed) : undefined,
      fastestLap: row?.fl_time_s ? formatSecondsClock(Number(row.fl_time_s)) : undefined,
    };
  });
}

export function parseMotoGpPulseliveStandings(raw: any): StandingEntry[] {
  const list: any[] = Array.isArray(raw?.classification) ? raw.classification : [];
  return list.slice(0, 25).map((item, idx) => {
    const riderName =
      item?.rider?.full_name ||
      [item?.rider?.name, item?.rider?.surname].filter(Boolean).join(' ') ||
      `Rider ${idx + 1}`;
    const teamName = item?.team?.name || item?.constructor?.name || 'MotoGP Team';
    const st = getTeamStyle(item?.constructor?.name || teamName);
    return {
      pos: Number(item?.position) || idx + 1,
      name: riderName,
      team: teamName,
      color: st.color,
      badge: st.badge,
      pts: Number(item?.points) || 0,
    };
  });
}

export function parseMotoGpPulseliveClassification(raw: any): RaceResultEntry[] {
  const list: any[] = Array.isArray(raw?.classification) ? raw.classification : [];
  return list.slice(0, 30).map((item, idx) => {
    const riderName =
      item?.rider?.full_name ||
      [item?.rider?.name, item?.rider?.surname].filter(Boolean).join(' ') ||
      `Rider ${idx + 1}`;
    const teamName = item?.team?.name || item?.constructor?.name || 'MotoGP Team';
    const st = getTeamStyle(item?.constructor?.name || teamName);
    const timeStr =
      item?.time ||
      item?.gap?.first ||
      (item?.status && item.status !== 'INST' ? item.status : undefined) ||
      (idx === 0 ? 'Winner' : `P${Number(item?.position) || idx + 1}`);

    return {
      pos: Number(item?.position) || idx + 1,
      name: riderName,
      team: teamName,
      color: st.color,
      badge: st.badge,
      time: String(timeStr),
      laps: item?.total_laps ? String(item.total_laps) : undefined,
      fastestLap: item?.best_lap?.time ? String(item.best_lap.time) : undefined,
    };
  });
}

export function filterRaceEventsOnly<T extends { strEvent?: string; dateEvent?: string }>(
  events: T[]
): T[] {
  const nonRacePattern =
    /\b(free practice|fp1|fp2|fp3|fp4|practice|warm[\s-]?up|shakedown|prologue|rookie test|morning session|afternoon session|qualifying(?:\s+[12])?|test(?:\s+\d+)?)\b/i;

  const filtered = events.filter((e) => e?.strEvent && !nonRacePattern.test(e.strEvent));
  return filtered.length >= 2 ? filtered : events;
}

export function isValidUuid(val?: string | null): string | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
    ? trimmed
    : null;
}

export function isValidNumericId(val?: string | number | null): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return /^\d{1,12}$/.test(s) ? s : null;
}
