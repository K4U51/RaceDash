import type {
  RaceResultEntry,
  StandingEntry,
  TeamResultEntry,
  TelemetryHighlight,
} from '../types/motorsport';
import { getTeamStyle, guessCountryCode } from './formatters';
import { formatLapDuration } from './sectorTiming';
import { aggregateTeamResultsFromRows } from './venueResults';

export interface ParsedWikiCalendarEvent {
  round: string;
  name: string;
  circuit: string;
  country: string;
  dateIso: string;
  countryCode: string;
  length?: string;
  classes?: string;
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

  // Handle "6 December 2025", "13–14 February 2026", "30/31 January", "1 March"
  const m1 = cleaned.match(
    /(\d{1,2})(?:\s*[–/-]\s*\d{1,2})?\s+([A-Za-z]+)(?:\s+(\d{4}))?/i
  );
  if (m1) {
    const day = m1[1].padStart(2, '0');
    const mon = MONTH_INDEX[m1[2].toLowerCase()];
    const yr = m1[3] || String(fallbackYear);
    if (mon) return `${yr}-${mon}-${day}`;
  }

  // Handle "December 6, 2025", "January 30/31", "March 1"
  const m2 = cleaned.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:\s*[–/-]\s*\d{1,2})?(?:,?\s+(\d{4}))?/i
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
    const idxRound = headers.findIndex((h) => /^(rnd\.?|round|no\.?)$/i.test(h.trim()));
    const idxDate = headers.findIndex((h) => h.includes('date'));
    const idxRace = headers.findIndex(
      (h) => h.includes('prix') || h.includes('race') || h.includes('event')
    );
    const idxCircuit = headers.findIndex((h) => h.includes('circuit') || h.includes('track'));
    const idxCountry = headers.findIndex(
      (h) => h.includes('country') || h.includes('location')
    );
    const idxLength = headers.findIndex((h) => h.includes('length') || h.includes('distance'));
    const idxClasses = headers.findIndex((h) => h.includes('class'));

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
      const lengthVal = idxLength >= 0 ? (row[idxLength] || '').trim() || undefined : undefined;
      const classesVal = idxClasses >= 0 ? (row[idxClasses] || '').trim() || undefined : undefined;

      events.push({
        round: roundNum,
        name: nameRaw.trim(),
        circuit,
        country,
        dateIso,
        countryCode: cc,
        ...(lengthVal ? { length: lengthVal } : {}),
        ...(classesVal ? { classes: classesVal } : {}),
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

function normalizeWecClassLabel(raw?: string | null): 'Hypercar' | 'LMGT3' | string {
  const s = String(raw || '').trim();
  if (/hypercar|lmh|lmdh/i.test(s)) return 'Hypercar';
  if (/lmgt3|gt3/i.test(s)) return 'LMGT3';
  return s;
}

export function extractWecMultiClassStandings(
  tables: string[][][],
  mode: 'drivers' | 'constructors',
  fallbackTeamLabel = 'FIA WEC'
): StandingEntry[] {
  const driverClassMap = new Map<string, 'Hypercar' | 'LMGT3'>();
  let rosterIdx = 0;
  for (const tbl of tables) {
    const low = (tbl[0] || []).map((h) => h.trim().toLowerCase());
    const idxEntrant = low.findIndex((h) => h === 'entrant' || h === 'team');
    const idxDrivers = low.findIndex((h) => h === 'drivers' || h === 'driver');
    const idxCar = low.findIndex((h) => h === 'car');
    if (idxEntrant < 0 || idxDrivers < 0 || idxCar < 0) continue;

    const inferredRosterClass: 'Hypercar' | 'LMGT3' = rosterIdx === 0 ? 'Hypercar' : 'LMGT3';
    rosterIdx++;
    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row) continue;
      const car = String(row[idxCar] || '').toLowerCase();
      const drv = String(row[idxDrivers] || '').trim();
      if (!drv) continue;
      const cls: 'Hypercar' | 'LMGT3' = /gt3/i.test(car)
        ? 'LMGT3'
        : /valkyrie|963|499p|tr010|gr010|v-series|a424|9x8|sc63|m hybrid/i.test(car)
          ? 'Hypercar'
          : inferredRosterClass;
      driverClassMap.set(cleanWikiDriverKey(drv), cls);
    }
  }

  if (mode === 'drivers') {
    const allDrivers: StandingEntry[] = [];
    let drvTableIdx = 0;
    for (const tbl of tables) {
      const headers = (tbl[0] || []).map((h) => h.trim());
      const low = headers.map((h) => h.toLowerCase());
      const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
      const idxDriver = low.findIndex((h) => h === 'driver' || h === 'drivers');
      const idxPts = low.findIndex((h) => h === 'pts' || h === 'pts.' || h === 'points');
      if (idxPos < 0 || idxDriver < 0 || idxPts < 0) continue;

      const idxTeamCol = low.findIndex((h) => h === 'team' || h === 'entrant');
      const tableFallbackClass: 'Hypercar' | 'LMGT3' = drvTableIdx === 0 ? 'Hypercar' : 'LMGT3';

      const rowsOut: StandingEntry[] = [];
      const seen = new Set<string>();
      for (let r = 1; r < tbl.length; r++) {
        const row = tbl[r];
        if (!row || row.length <= idxPts) continue;
        const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
        const entityName = (row[idxDriver] || '').replace(/\s+/g, ' ').trim();
        const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
        if (!posVal || !entityName || Number.isNaN(ptsVal)) continue;

        const key = `${posVal}|${entityName.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const mappedClass = driverClassMap.get(cleanWikiDriverKey(entityName)) || tableFallbackClass;
        const teamName = (idxTeamCol >= 0 && row[idxTeamCol]) || fallbackTeamLabel;
        const st = getTeamStyle(teamName || entityName);
        rowsOut.push({
          pos: posVal,
          name: entityName,
          team: teamName,
          color: st.color,
          badge: mappedClass === 'LMGT3' ? 'GT3' : 'HYP',
          pts: ptsVal,
          carClass: mappedClass,
        });
      }

      if (rowsOut.length >= 3) {
        drvTableIdx++;
        allDrivers.push(...rowsOut.slice(0, 20));
      }
    }
    return allDrivers;
  }

  // Constructors / Teams mode: Hypercar Manufacturers + LMGT3 Teams
  const allConstructors: StandingEntry[] = [];
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxPts = low.findIndex((h) => h === 'pts' || h === 'pts.' || h === 'points');
    const idxMfg = low.findIndex((h) => h === 'manufacturer' || h === 'constructor');
    const idxCar = low.findIndex((h) => h === 'car' || h === 'no.' || h === 'no');
    const idxTeam = low.findIndex((h) => h === 'team' || h === 'entrant');
    const idxDriver = low.findIndex((h) => h === 'driver' || h === 'drivers');
    if (idxPos < 0 || idxPts < 0 || idxDriver >= 0) continue;

    if (idxMfg >= 0) {
      const seen = new Set<string>();
      const mfgRows: StandingEntry[] = [];
      for (let r = 1; r < tbl.length; r++) {
        const row = tbl[r];
        if (!row || row.length <= idxPts) continue;
        const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
        const mfgName = (row[idxMfg] || '').replace(/\s+/g, ' ').trim();
        const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
        if (!posVal || !mfgName || Number.isNaN(ptsVal)) continue;
        const key = `${posVal}|${mfgName.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const st = getTeamStyle(mfgName);
        mfgRows.push({
          pos: posVal,
          name: mfgName,
          team: 'Hypercar Manufacturers Championship',
          color: st.color,
          badge: st.badge !== 'DRV' ? st.badge : 'HYP',
          pts: ptsVal,
          carClass: 'Hypercar',
        });
      }
      if (mfgRows.length >= 2) {
        allConstructors.push(...mfgRows.slice(0, 15));
      }
    } else if (idxTeam >= 0) {
      const seen = new Set<string>();
      const teamRows: StandingEntry[] = [];
      for (let r = 1; r < tbl.length; r++) {
        const row = tbl[r];
        if (!row || row.length <= idxPts) continue;
        const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
        const carNum = idxCar >= 0 ? (row[idxCar] || '').replace(/[^0-9A-Za-z]/g, '').trim() : '';
        const teamName = (row[idxTeam] || '').replace(/\s+/g, ' ').trim();
        const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
        if (!posVal || !teamName || Number.isNaN(ptsVal)) continue;
        const label = carNum ? `#${carNum} ${teamName}` : teamName;
        const key = `${posVal}|${label.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const st = getTeamStyle(teamName);
        teamRows.push({
          pos: posVal,
          name: label,
          team: 'LMGT3 Endurance Trophy Teams',
          color: st.color,
          badge: 'GT3',
          pts: ptsVal,
          carClass: 'LMGT3',
        });
      }
      if (teamRows.length >= 2) {
        allConstructors.push(...teamRows.slice(0, 15));
      }
    }
  }

  return allConstructors;
}

export interface WikiRoundReport {
  polePosition?: string;
  fastestLap?: string;
  winningDriver?: string;
  winningTeam?: string;
  winningManufacturer?: string;
}

function cleanWikiDriverKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractWikiTeamDriverMap(tables: string[][][]): Map<string, string> {
  const map = new Map<string, string>();
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim().toLowerCase());
    const idxTeam = headers.findIndex((h) => h === 'team' || h === 'entrant');
    const idxDriver = headers.findIndex(
      (h) => h === 'drivers' || h === 'driver' || h === 'rider' || h === 'riders'
    );
    if (idxTeam < 0 || idxDriver < 0) continue;

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row) continue;
      const team = (row[idxTeam] || '').trim();
      const drv = (row[idxDriver] || '').trim();
      if (!team || !drv || /^(team|entrant|driver|rider)/i.test(team)) continue;
      const key = cleanWikiDriverKey(drv);
      if (key && !map.has(key)) {
        map.set(key, team);
      }
    }
  }
  return map;
}

export function extractWikiRoundReport(
  tables: string[][][],
  roundNumber?: number
): WikiRoundReport | null {
  if (!roundNumber || roundNumber < 1) return null;
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim().toLowerCase());
    const idxRound = headers.findIndex((h) => /^(rnd|round|no\.?)$/i.test(h));
    const idxPole = headers.findIndex((h) => h.includes('pole position'));
    const idxFl = headers.findIndex((h) => h.includes('fastest lap'));
    const idxWinTeam = headers.findIndex((h) => h.includes('winning team'));
    const idxWinMfg = headers.findIndex(
      (h) => h.includes('winning manufacturer') || h.includes('winning constructor')
    );
    const idxWinDrv = headers.findIndex(
      (h) => h.includes('winning driver') || h.includes('winning rider')
    );

    if (idxRound < 0 || (idxPole < 0 && idxFl < 0)) continue;

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row) continue;
      const rndNum = Number((row[idxRound] || '').replace(/[^0-9]/g, ''));
      if (rndNum !== roundNumber) continue;
      const cleanVal = (idx: number) =>
        idx >= 0 ? (row[idx] || '').replace(/\s+/g, ' ').trim() || undefined : undefined;
      return {
        polePosition: cleanVal(idxPole),
        fastestLap: cleanVal(idxFl),
        winningDriver: cleanVal(idxWinDrv),
        winningTeam: cleanVal(idxWinTeam),
        winningManufacturer: cleanVal(idxWinMfg),
      };
    }
  }
  return null;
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
    driverTeamMap?: Map<string, string>;
  }
): RaceResultEntry[] {
  const { roundNumber, circuitName, defaultTeamLabel } = params;
  if (!roundNumber || roundNumber < 1) return [];
  const driverTeamMap = params.driverTeamMap ?? extractWikiTeamDriverMap(tables);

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

      const mappedTeam = driverTeamMap.get(cleanWikiDriverKey(driver));
      const team =
        (idxTeam >= 0 && row[idxTeam]) ||
        mappedTeam ||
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

    const normalizedClass = row?.car_class ? normalizeWecClassLabel(row.car_class) : undefined;
    const badgeVal =
      normalizedClass === 'Hypercar'
        ? 'HYP'
        : normalizedClass === 'LMGT3'
          ? 'GT3'
          : row?.car_class
            ? String(row.car_class).slice(0, 5)
            : st.badge;

    return {
      pos: Number(row?.position) || idx + 1,
      name: displayName,
      team: row?.vehicle ? `${teamName} • ${row.vehicle}` : teamName,
      color: st.color,
      badge: badgeVal,
      time: timeLabel,
      laps: row?.laps_completed ? String(row.laps_completed) : undefined,
      fastestLap: row?.fl_time_s ? formatSecondsClock(Number(row.fl_time_s)) : undefined,
      carClass: normalizedClass || undefined,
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
      points:
        item?.points !== undefined && item?.points !== null && Number.isFinite(Number(item.points))
          ? Number(item.points)
          : undefined,
      driverNumber: item?.rider?.number ? String(item.rider.number) : undefined,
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

const IMSA_RACE_POINTS = [
  350, 320, 300, 280, 260, 250, 240, 230, 220, 210, 200, 190, 180, 170, 160, 150, 140, 130, 120,
  110, 100, 90, 80, 70, 60,
];

const IMSA_ROUND_CODES_BY_NUMBER: Record<number, string> = {
  1: 'DAY',
  2: 'SEB',
  3: 'LBH',
  4: 'LGA',
  5: 'DET',
  6: 'WGL',
  7: 'MOS',
  8: 'ELK',
  9: 'VIR',
  10: 'IMS',
  11: 'ATL',
};

export interface ImsaRosterCarEntry {
  carNo: string;
  team: string;
  chassis: string;
  drivers: Array<{ name: string; rounds: string }>;
}

export interface ImsaRoundWinnersSummary {
  round: number;
  circuit: string;
  gtpTeam?: string;
  gtpDrivers?: string;
  lmp2Team?: string;
  lmp2Drivers?: string;
  gtdProTeam?: string;
  gtdProDrivers?: string;
  gtdTeam?: string;
  gtdDrivers?: string;
}

export function doesWikiRoundsCover(roundsText: string, roundNumber: number): boolean {
  if (!roundNumber || roundNumber < 1) return true;
  const cleaned = (roundsText || '').trim();
  if (!cleaned || /^all$/i.test(cleaned) || /^tbc$/i.test(cleaned)) return true;

  const parts = cleaned.split(',');
  for (const part of parts) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d{1,2})\s*[–-]\s*(\d{1,2})$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (roundNumber >= start && roundNumber <= end) return true;
      continue;
    }
    const num = Number(token.replace(/[^0-9]/g, ''));
    if (num && num === roundNumber) return true;
  }
  return false;
}

function normalizeImsaTeamKey(teamRaw: string): { carNo?: string; teamName: string; key: string } {
  const trimmed = teamRaw.replace(/\s+/g, ' ').trim();
  const m = trimmed.match(/^#(\d+[A-Za-z]?)\s+(.+)$/);
  const carNo = m ? m[1] : undefined;
  const teamName = (m ? m[2] : trimmed).trim();
  const cleanTeam = teamName
    .toLowerCase()
    .replace(/[\u2013\u2014-]/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    carNo,
    teamName,
    key: carNo ? `${carNo}|${cleanTeam}` : cleanTeam,
  };
}

export function extractImsaRoster(tables: string[][][]): {
  carMap: Map<string, ImsaRosterCarEntry>;
  carNoTeamMap: Map<string, ImsaRosterCarEntry>;
  driverToTeam: Map<string, { team: string; chassis: string; carClass?: 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' }>;
} {
  const carMap = new Map<string, ImsaRosterCarEntry>();
  const carNoTeamMap = new Map<string, ImsaRosterCarEntry>();
  const driverToTeam = new Map<
    string,
    { team: string; chassis: string; carClass?: 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' }
  >();

  let rosterTableIdx = 0;
  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim().toLowerCase());
    const idxTeam = headers.findIndex((h) => h === 'team' || h === 'entrant');
    const idxChassis = headers.findIndex((h) => h === 'chassis' || h === 'car');
    const idxNo = headers.findIndex((h) => h === 'no.' || h === 'no');
    const idxDrivers = headers.findIndex((h) => h === 'drivers' || h === 'driver');
    const idxRounds = headers.findIndex((h) => h === 'rounds' || h === 'round');
    if (idxTeam < 0 || idxNo < 0 || idxDrivers < 0) continue;

    let currentSectionClass: 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' =
      rosterTableIdx === 0 ? 'GTP' : rosterTableIdx === 1 ? 'LMP2' : 'GTD Pro';
    rosterTableIdx++;

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row) continue;
      const team = (row[idxTeam] || '').replace(/\s+/g, ' ').trim();
      if (/^gtd\s*pro$/i.test(team)) {
        currentSectionClass = 'GTD Pro';
        continue;
      }
      if (/^gtd$/i.test(team)) {
        currentSectionClass = 'GTD';
        continue;
      }
      if (/^lmp2$/i.test(team)) {
        currentSectionClass = 'LMP2';
        continue;
      }
      if (/^gtp$/i.test(team)) {
        currentSectionClass = 'GTP';
        continue;
      }

      const carNo = (row[idxNo] || '').replace(/[^0-9A-Za-z]/g, '').trim();
      const driver = (row[idxDrivers] || '').replace(/\s+/g, ' ').trim();
      const chassis = idxChassis >= 0 ? (row[idxChassis] || '').trim() : '';
      const rounds = idxRounds >= 0 ? (row[idxRounds] || '').trim() : 'All';

      if (
        !team ||
        !driver ||
        !carNo ||
        /^(team|drivers|no\.)$/i.test(team) ||
        /^(tba|tbd)$/i.test(driver)
      ) {
        continue;
      }

      const inferredClass: 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' = /oreca/i.test(chassis)
        ? 'LMP2'
        : /(963|v-series\.r|arx-06|hybrid v8|valkyrie)/i.test(chassis)
          ? 'GTP'
          : currentSectionClass;

      const norm = normalizeImsaTeamKey(`#${carNo} ${team}`);
      let carEntry = carMap.get(norm.key);
      if (!carEntry) {
        carEntry = {
          carNo,
          team: norm.teamName,
          chassis,
          drivers: [],
        };
        carMap.set(norm.key, carEntry);
        if (!carNoTeamMap.has(carNo)) {
          carNoTeamMap.set(carNo, carEntry);
        }
      }
      if (!carEntry.drivers.some((d) => d.name.toLowerCase() === driver.toLowerCase())) {
        carEntry.drivers.push({ name: driver, rounds });
      }

      const drvKey = cleanWikiDriverKey(driver);
      if (drvKey && !driverToTeam.has(drvKey)) {
        driverToTeam.set(drvKey, { team: norm.teamName, chassis, carClass: inferredClass });
      }
    }
  }

  return { carMap, carNoTeamMap, driverToTeam };
}

function inferImsaStandingsClassFromHeaders(
  headersUpper: string[],
  fallbackIdx: number,
  isManufacturerOnly = false
): 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' {
  const has = (code: string) => headersUpper.includes(code);
  if (has('DET') && !has('VIR') && !has('MOS')) return 'GTP';
  if (has('MOS') && !has('DET') && !has('LBH') && !has('VIR')) return 'LMP2';
  if (has('DET') && has('VIR') && !has('LBH')) return 'GTD Pro';
  if (has('LBH') && has('MOS') && has('VIR') && !has('DET')) return 'GTD';
  if (isManufacturerOnly) {
    return (['GTP', 'GTD Pro', 'GTD'] as const)[fallbackIdx] || 'GTD';
  }
  return (['GTP', 'LMP2', 'GTD Pro', 'GTD'] as const)[fallbackIdx] || 'GTD';
}

export function extractImsaDriversStandings(tables: string[][][]): StandingEntry[] {
  const { driverToTeam } = extractImsaRoster(tables);
  const allEntries: StandingEntry[] = [];
  let classTableIdx = 0;

  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxDrivers = low.findIndex((h) => h === 'drivers' || h === 'driver');
    const idxPts = low.findIndex((h) => h === 'points' || h === 'pts' || h === 'pts.');
    if (idxPos < 0 || idxDrivers < 0 || idxPts < 0) continue;

    const idxMec = low.findIndex((h) => h === 'mec');
    const tableClass = inferImsaStandingsClassFromHeaders(
      headers.map((h) => h.toUpperCase()),
      classTableIdx,
      false
    );

    const classOut: StandingEntry[] = [];
    const seen = new Set<string>();
    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row || row.length <= idxPts) continue;
      const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
      const entityName = (row[idxDrivers] || '').replace(/\s+/g, ' ').trim();
      const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
      if (!posVal || !entityName || Number.isNaN(ptsVal)) continue;

      const mecRaw = idxMec >= 0 && row.length > idxMec ? (row[idxMec] || '').replace(/[^0-9.-]/g, '') : '';
      const mecVal = mecRaw ? Number(mecRaw) : Number.NaN;

      const dedupeKey = `${tableClass}|${posVal}|${entityName.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const drvKey = cleanWikiDriverKey(entityName);
      let rosterInfo = driverToTeam.get(drvKey);
      if (!rosterInfo) {
        for (const [k, info] of driverToTeam.entries()) {
          if (drvKey.includes(k)) {
            rosterInfo = info;
            break;
          }
        }
      }
      const resolvedClass = tableClass;
      const teamLabel = rosterInfo
        ? rosterInfo.chassis
          ? `${rosterInfo.team} • ${rosterInfo.chassis}`
          : rosterInfo.team
        : `IMSA ${resolvedClass}`;
      const st = getTeamStyle(teamLabel || entityName);
      classOut.push({
        pos: posVal,
        name: entityName,
        team: teamLabel,
        color: st.color,
        badge: resolvedClass === 'GTD Pro' ? 'GTDP' : resolvedClass,
        pts: ptsVal,
        carClass: resolvedClass,
        ...(Number.isFinite(mecVal) ? { mecPts: mecVal } : {}),
      });
    }

    if (classOut.length >= 2) {
      classTableIdx++;
      allEntries.push(...classOut.slice(0, 20));
    }
  }

  return allEntries;
}

export function extractImsaConstructorsStandings(tables: string[][][]): StandingEntry[] {
  const allEntries: StandingEntry[] = [];
  let mfgTableIdx = 0;

  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxMfg = low.findIndex((h) => h === 'manufacturer' || h === 'constructor');
    const idxTeam = low.findIndex((h) => h === 'team');
    const idxCar = low.findIndex((h) => h === 'car');
    const idxPts = low.findIndex((h) => h === 'points' || h === 'pts' || h === 'pts.');
    if (idxPos < 0 || idxPts < 0) continue;

    const idxMec = low.findIndex((h) => h === 'mec');
    const upperHdrs = headers.map((h) => h.toUpperCase());

    if (idxMfg >= 0) {
      const carClass = inferImsaStandingsClassFromHeaders(upperHdrs, mfgTableIdx, true);
      const classOut: StandingEntry[] = [];
      const seen = new Set<string>();
      for (let r = 1; r < tbl.length; r++) {
        const row = tbl[r];
        if (!row || row.length <= idxPts) continue;
        const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
        const mfgName = (row[idxMfg] || '').replace(/\s+/g, ' ').trim();
        const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
        if (!posVal || !mfgName || Number.isNaN(ptsVal)) continue;

        const mecRaw = idxMec >= 0 && row.length > idxMec ? (row[idxMec] || '').replace(/[^0-9.-]/g, '') : '';
        const mecVal = mecRaw ? Number(mecRaw) : Number.NaN;

        const key = `${carClass}|${posVal}|${mfgName.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const st = getTeamStyle(mfgName);
        classOut.push({
          pos: posVal,
          name: mfgName,
          team: `${carClass} Manufacturers Championship`,
          color: st.color,
          badge: st.badge !== 'DRV' ? st.badge : carClass === 'GTD Pro' ? 'GTDP' : carClass,
          pts: ptsVal,
          carClass,
          ...(Number.isFinite(mecVal) ? { mecPts: mecVal } : {}),
        });
      }
      if (classOut.length >= 2) {
        mfgTableIdx++;
        allEntries.push(...classOut.slice(0, 15));
      }
    } else if (idxTeam >= 0 && idxCar >= 0) {
      // Include LMP2 Teams Championship so filtering Constructors/Teams to LMP2 isn't empty (Oreca 07 spec class)
      const firstCar = String(tbl[1]?.[idxCar] || '').toLowerCase();
      if (firstCar.includes('oreca') || inferImsaStandingsClassFromHeaders(upperHdrs, 99, false) === 'LMP2') {
        const lmp2Out: StandingEntry[] = [];
        const seen = new Set<string>();
        for (let r = 1; r < tbl.length; r++) {
          const row = tbl[r];
          if (!row || row.length <= idxPts) continue;
          const posVal = Number((row[idxPos] || '').replace(/[^0-9]/g, ''));
          const teamName = (row[idxTeam] || '').replace(/\s+/g, ' ').trim();
          const ptsVal = Number((row[idxPts] || '').replace(/[^0-9.-]/g, ''));
          if (!posVal || !teamName || Number.isNaN(ptsVal)) continue;
          const mecRaw = idxMec >= 0 && row.length > idxMec ? (row[idxMec] || '').replace(/[^0-9.-]/g, '') : '';
          const mecVal = mecRaw ? Number(mecRaw) : Number.NaN;
          const key = `LMP2|${posVal}|${teamName.toLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const st = getTeamStyle(teamName);
          lmp2Out.push({
            pos: posVal,
            name: teamName,
            team: 'LMP2 Teams Championship • Oreca 07',
            color: st.color,
            badge: 'LMP2',
            pts: ptsVal,
            carClass: 'LMP2',
            ...(Number.isFinite(mecVal) ? { mecPts: mecVal } : {}),
          });
        }
        if (lmp2Out.length >= 2) {
          allEntries.push(...lmp2Out.slice(0, 15));
        }
      }
    }
  }

  return allEntries;
}

export function extractImsaRoundWinners(
  tables: string[][][],
  roundNumber?: number
): ImsaRoundWinnersSummary | null {
  if (!roundNumber || roundNumber < 1) return null;

  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim().toLowerCase());
    const idxRnd = headers.findIndex((h) => /^(rnd\.?|round)$/.test(h));
    const idxCircuit = headers.findIndex((h) => h === 'circuit');
    const idxGtp = headers.findIndex((h) => h.includes('gtp winning'));
    const idxLmp2 = headers.findIndex((h) => h.includes('lmp2 winning'));
    const idxGtdPro = headers.findIndex((h) => h.includes('gtd pro winning'));
    const idxGtd = headers.findIndex((h) => h === 'gtd winning team' || h === 'gtd winning drivers');
    if (idxRnd < 0 || idxCircuit < 0 || idxGtp < 0) continue;

    let teamRow: string[] | null = null;
    let drvRow: string[] | null = null;
    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row) continue;
      const rndNum = Number((row[idxRnd] || '').replace(/[^0-9]/g, ''));
      if (rndNum !== roundNumber) continue;
      if (!teamRow) {
        teamRow = row;
      } else {
        drvRow = row;
        break;
      }
    }

    if (teamRow) {
      const cleanWinner = (row: string[] | null, idx: number) => {
        if (!row || idx < 0) return undefined;
        const val = (row[idx] || '').replace(/\s+/g, ' ').trim();
        if (!val || /did not participate/i.test(val)) return undefined;
        return val;
      };
      return {
        round: roundNumber,
        circuit: (teamRow[idxCircuit] || '').trim(),
        gtpTeam: cleanWinner(teamRow, idxGtp),
        gtpDrivers: cleanWinner(drvRow, idxGtp),
        lmp2Team: cleanWinner(teamRow, idxLmp2),
        lmp2Drivers: cleanWinner(drvRow, idxLmp2),
        gtdProTeam: cleanWinner(teamRow, idxGtdPro),
        gtdProDrivers: cleanWinner(drvRow, idxGtdPro),
        gtdTeam: cleanWinner(teamRow, idxGtd),
        gtdDrivers: cleanWinner(drvRow, idxGtd),
      };
    }
  }

  return null;
}

export function resolveImsaTrackCode(params: {
  roundNumber?: number;
  title?: string;
  circuitName?: string;
}): string | null {
  const hint = `${params.title || ''} ${params.circuitName || ''}`.toLowerCase();
  if (hint.includes('daytona') || hint.includes('rolex 24')) return 'DAY';
  if (hint.includes('sebring')) return 'SEB';
  if (hint.includes('long beach')) return 'LBH';
  if (hint.includes('laguna seca') || hint.includes('monterey')) return 'LGA';
  if (hint.includes('detroit')) return 'DET';
  if (hint.includes('watkins glen') || hint.includes('the glen')) return 'WGL';
  if (hint.includes('canadian tire') || hint.includes('mosport') || hint.includes('bowmanville') || hint.includes('chevrolet grand prix')) return 'MOS';
  if (hint.includes('road america') || hint.includes('elkhart')) return 'ELK';
  if (hint.includes('virginia') || /\bvir\b/.test(hint)) return 'VIR';
  if (hint.includes('indianapolis') || hint.includes('bricks')) return 'IMS';
  if (hint.includes('road atlanta') || hint.includes('petit le mans')) return 'ATL';

  if (params.roundNumber && IMSA_ROUND_CODES_BY_NUMBER[params.roundNumber]) {
    return IMSA_ROUND_CODES_BY_NUMBER[params.roundNumber];
  }
  return null;
}

function inferImsaClassFromTable(teamTablesCount: number, carCell: string): 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD' {
  const car = carCell.toLowerCase();
  if (car.includes('oreca')) return 'LMP2';
  if (
    car.includes('963') ||
    car.includes('v-series.r') ||
    car.includes('arx-06') ||
    car.includes('hybrid v8') ||
    car.includes('valkyrie')
  ) {
    return 'GTP';
  }
  if (teamTablesCount === 0) return 'GTP';
  if (teamTablesCount === 1) return 'LMP2';
  if (teamTablesCount === 2) return 'GTD Pro';
  return 'GTD';
}

export function extractImsaVenueClassification(
  tables: string[][][],
  params: {
    roundNumber?: number;
    title?: string;
    circuitName?: string;
    length?: string;
    classes?: string;
  }
): {
  rows: RaceResultEntry[];
  teamRows: TeamResultEntry[];
  highlights: TelemetryHighlight[];
} {
  const trackCode = resolveImsaTrackCode(params);
  if (!trackCode) {
    return { rows: [], teamRows: [], highlights: [] };
  }

  const { carMap, carNoTeamMap } = extractImsaRoster(tables);
  const winners = extractImsaRoundWinners(tables, params.roundNumber);
  const rows: RaceResultEntry[] = [];
  let teamTablesIdx = 0;

  for (const tbl of tables) {
    const headers = (tbl[0] || []).map((h) => h.trim());
    const low = headers.map((h) => h.toLowerCase());
    const idxPos = low.findIndex((h) => h === 'pos.' || h === 'pos');
    const idxTeam = low.findIndex((h) => h === 'team');
    const idxCar = low.findIndex((h) => h === 'car');
    const idxPts = low.findIndex((h) => h === 'points' || h === 'pts' || h === 'pts.');
    if (idxPos < 0 || idxTeam < 0 || idxCar < 0 || idxPts < 0) continue;

    const currentClassIndex = teamTablesIdx;
    teamTablesIdx++;

    const idxTrack = headers.findIndex((h) => h.toUpperCase() === trackCode);
    if (idxTrack < 0) continue;

    const classEntries: Array<{
      sortKey: number;
      carClass: 'GTP' | 'LMP2' | 'GTD Pro' | 'GTD';
      carNo?: string;
      teamName: string;
      carModel: string;
      driversLabel: string;
      finishLabel: string;
      points?: number;
    }> = [];

    for (let r = 1; r < tbl.length; r++) {
      const row = tbl[r];
      if (!row || row.length <= idxTrack) continue;
      const rawPos = (row[idxPos] || '').trim();
      const teamRaw = (row[idxTeam] || '').replace(/\s+/g, ' ').trim();
      const carModel = (row[idxCar] || '').replace(/\s+/g, ' ').trim();
      const raceCell = (row[idxTrack] || '').trim();
      if (!rawPos || !/^\d+$/.test(rawPos) || !teamRaw || !raceCell) continue;
      if (/^(–|-|wd|dns|dnp|ex)$/i.test(raceCell)) continue;

      const parsed = parseFinishOrderToken(raceCell);
      if (parsed.sortKey === 999) continue;

      const carClass = inferImsaClassFromTable(currentClassIndex, carModel);
      const norm = normalizeImsaTeamKey(teamRaw);
      const rosterEntry =
        carMap.get(norm.key) || (norm.carNo ? carNoTeamMap.get(norm.carNo) : undefined);

      let driverNamesList: string[] = [];
      if (rosterEntry) {
        const roundFiltered = params.roundNumber
          ? rosterEntry.drivers.filter((d) => doesWikiRoundsCover(d.rounds, params.roundNumber!))
          : rosterEntry.drivers;
        driverNamesList = (roundFiltered.length > 0 ? roundFiltered : rosterEntry.drivers)
          .slice(0, 4)
          .map((d) => d.name);
      }

      const driversLabel =
        driverNamesList.length > 0
          ? `${norm.carNo ? `#${norm.carNo} ` : ''}${driverNamesList.join(' / ')}`
          : teamRaw;

      const pts =
        parsed.isClassified && parsed.sortKey >= 1 && parsed.sortKey <= IMSA_RACE_POINTS.length
          ? IMSA_RACE_POINTS[parsed.sortKey - 1]
          : undefined;

      const finishLabel = parsed.isClassified
        ? parsed.sortKey === 1
          ? `P1 (${carClass} Winner)`
          : `P${parsed.sortKey} (${carClass})`
        : `${parsed.label} (${carClass})`;

      classEntries.push({
        sortKey: parsed.sortKey,
        carClass,
        carNo: norm.carNo,
        teamName: norm.teamName,
        carModel,
        driversLabel,
        finishLabel,
        points: pts,
      });
    }

    classEntries.sort((a, b) => a.sortKey - b.sortKey);
    for (const entry of classEntries) {
      const st = getTeamStyle(`${entry.teamName} ${entry.carModel}`);
      rows.push({
        pos: rows.length + 1,
        name: entry.driversLabel,
        team: entry.carModel
          ? `${entry.teamName} • ${entry.carModel} (${entry.carClass})`
          : `${entry.teamName} (${entry.carClass})`,
        color: st.color,
        badge: entry.carClass === 'GTD Pro' ? 'GTDP' : entry.carClass,
        time: entry.finishLabel,
        points: entry.points,
        driverNumber: entry.carNo,
        carClass: entry.carClass,
      });
    }
  }

  const teamRows = aggregateTeamResultsFromRows(rows, {
    leagueId: 'imsa',
    ignoreGenericTeamNames: ['IMSA', 'IMSA SportsCar'],
  });

  const highlights: TelemetryHighlight[] = [];
  if (params.length) {
    highlights.push({
      label: 'Race Duration / Format',
      value: params.length,
      detail: params.classes ? `Classes: ${params.classes}` : 'IMSA WeatherTech SportsCar Championship',
    });
  }
  if (winners?.gtpTeam) {
    highlights.push({
      label: 'GTP Class Winner',
      value: winners.gtpTeam,
      detail: winners.gtpDrivers,
    });
  }
  if (winners?.lmp2Team) {
    highlights.push({
      label: 'LMP2 Class Winner',
      value: winners.lmp2Team,
      detail: winners.lmp2Drivers,
    });
  }
  if (winners?.gtdProTeam) {
    highlights.push({
      label: 'GTD Pro Class Winner',
      value: winners.gtdProTeam,
      detail: winners.gtdProDrivers,
    });
  }
  if (winners?.gtdTeam) {
    highlights.push({
      label: 'GTD Class Winner',
      value: winners.gtdTeam,
      detail: winners.gtdDrivers,
    });
  }

  return { rows, teamRows, highlights };
}
