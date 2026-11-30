import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractWikiCalendarEvents,
  extractWikiStandings,
  extractWikiVenueResults,
  filterRaceEventsOnly,
  isValidNumericId,
  isValidUuid,
  parseFormulaEIcs,
  parseMotoGpPulseliveClassification,
  parseOpenWecResults,
  parseWikiDayMonthDate,
  parseWikipediaTables,
} from './multiSeriesParsers';

test('parseWikipediaTables handles rowspan/colspan across doubleheaders', () => {
  const html = `
    <table class="wikitable">
      <tr><th>Round</th><th>E-Prix</th><th>Country</th><th>Circuit</th><th>Date</th></tr>
      <tr><td>4</td><td rowspan="2">Jeddah ePrix</td><td rowspan="2">Saudi Arabia</td><td rowspan="2">Jeddah Corniche Circuit</td><td>13 February 2026</td></tr>
      <tr><td>5</td><td>14 February 2026</td></tr>
      <tr><td>6</td><td>Madrid ePrix</td><td>Spain</td><td>Circuito del Jarama</td><td>21 March 2026</td></tr>
    </table>
  `;
  const tables = parseWikipediaTables(html);
  const events = extractWikiCalendarEvents(tables, 2026);
  assert.equal(events.length, 3);
  assert.equal(events[0].round, '4');
  assert.equal(events[0].name, 'Jeddah ePrix');
  assert.equal(events[0].dateIso, '2026-02-13');
  assert.equal(events[1].round, '5');
  assert.equal(events[1].name, 'Jeddah ePrix');
  assert.equal(events[1].circuit, 'Jeddah Corniche Circuit');
  assert.equal(events[1].dateIso, '2026-02-14');
  assert.equal(events[2].dateIso, '2026-03-21');
});

test('parseWikiDayMonthDate resolves full dates and month-day with fallback year', () => {
  assert.equal(parseWikiDayMonthDate('6 December 2025', 2026), '2025-12-06');
  assert.equal(parseWikiDayMonthDate('1 March', 2026), '2026-03-01');
  assert.equal(parseWikiDayMonthDate('13–14 February 2026', 2026), '2026-02-13');
});

test('extractWikiStandings and extractWikiVenueResults parse drivers, constructors, and round results', () => {
  const html = `
    <table class="wikitable">
      <tr><th>Pos.</th><th>Driver</th><th>Team</th><th>SAO</th><th>MEX</th><th>Pts</th></tr>
      <tr><td>1</td><td>Pascal Wehrlein</td><td>Porsche Formula E Team</td><td>4</td><td>1</td><td>43</td></tr>
      <tr><td>2</td><td>Jake Dennis</td><td>Andretti Formula E</td><td>1</td><td>Ret</td><td>25</td></tr>
      <tr><td>3</td><td>Nick Cassidy</td><td>Citroen Racing</td><td>2</td><td>2</td><td>36</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Constructor</th><th>SAO</th><th>MEX</th><th>Pts</th></tr>
      <tr><td>1</td><td>Porsche</td><td>1</td><td>5</td><td>100</td></tr>
      <tr><td>2</td><td>Jaguar</td><td>2</td><td>1</td><td>80</td></tr>
      <tr><td>3</td><td>Nissan</td><td>3</td><td>3</td><td>60</td></tr>
    </table>
  `;
  const tables = parseWikipediaTables(html);
  const drivers = extractWikiStandings(tables, 'drivers', 'Formula E');
  assert.equal(drivers.length, 3);
  assert.equal(drivers[0].name, 'Pascal Wehrlein');
  assert.equal(drivers[0].pts, 43);

  const constructors = extractWikiStandings(tables, 'constructors', 'Formula E');
  assert.equal(constructors.length, 3);
  assert.equal(constructors[0].name, 'Porsche');

  const mexResults = extractWikiVenueResults(tables, {
    roundNumber: 2,
    circuitName: 'Autódromo Hermanos Rodríguez',
    defaultTeamLabel: 'Formula E',
  });
  assert.equal(mexResults[0].name, 'Pascal Wehrlein');
  assert.equal(mexResults[0].time, 'Winner');
  assert.equal(mexResults[1].name, 'Nick Cassidy');
  assert.equal(mexResults[1].time, 'P2');
  assert.equal(mexResults[2].name, 'Jake Dennis');
  assert.equal(mexResults[2].time, 'Ret');
});

test('parseFormulaEIcs extracts rounds, titles, locations, and ISO dates', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:formula-e-s12-r1',
    'DTSTART;VALUE=DATE:20251206',
    'SUMMARY:R01 Sao Paulo E-Prix',
    'LOCATION:São Paulo\\, Brazil',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:formula-e-s12-r2',
    'DTSTART;VALUE=DATE:20260110',
    'SUMMARY:R02 Mexico City E-Prix',
    'LOCATION:Mexico City\\, Mexico',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const parsed = parseFormulaEIcs(ics);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].round, '1');
  assert.equal(parsed[0].name, 'Sao Paulo E-Prix');
  assert.equal(parsed[0].dateIso, '2025-12-06');
  assert.equal(parsed[1].countryCode, 'mx');
});

test('parseOpenWecResults and parseMotoGpPulseliveClassification normalize race classifications', () => {
  const wecRows = parseOpenWecResults(
    [
      {
        position: 1,
        car_number: '8',
        car_class: 'HYPERCAR',
        vehicle: 'Toyota TR010 Hybrid',
        team: 'Toyota Racing',
        laps_completed: 213,
        total_time_s: 21610.939,
        fl_time_s: 92.49,
        drivers: [
          { first_name: 'Sebastien', last_name: 'Buemi' },
          { first_name: 'Brendon', last_name: 'Hartley' },
        ],
      },
      {
        position: 2,
        car_number: '51',
        car_class: 'HYPERCAR',
        vehicle: 'Ferrari 499P',
        team: 'Ferrari AF Corse',
        laps_completed: 213,
        gap_to_first_s: 12.345,
        drivers: [{ first_name: 'Alessandro', last_name: 'Pier Guidi' }],
      },
    ],
    'FIA WEC'
  );
  assert.equal(wecRows[0].name, '#8 S. Buemi / B. Hartley');
  assert.equal(wecRows[0].time, '6:00:10.939');
  assert.equal(wecRows[0].fastestLap, '1:32.490');
  assert.equal(wecRows[1].time, '+12.345s');

  const mgpRows = parseMotoGpPulseliveClassification({
    classification: [
      {
        position: 1,
        rider: { full_name: 'Marco Bezzecchi' },
        team: { name: 'Aprilia Racing' },
        time: '40:12.100',
        total_laps: 26,
      },
    ],
  });
  assert.equal(mgpRows[0].name, 'Marco Bezzecchi');
  assert.equal(mgpRows[0].team, 'Aprilia Racing');
});

test('filterRaceEventsOnly and ID validators filter noise cleanly', () => {
  const events = [
    { strEvent: 'Jeddah ePrix Free Practice 1' },
    { strEvent: 'Jeddah ePrix' },
    { strEvent: 'Mexico City ePrix' },
  ];
  const filtered = filterRaceEventsOnly(events);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].strEvent, 'Jeddah ePrix');

  assert.equal(
    isValidUuid('364a0bd9-d3c2-4ab3-a4cd-211ff469953e'),
    '364a0bd9-d3c2-4ab3-a4cd-211ff469953e'
  );
  assert.equal(isValidUuid('https://evil.com/uuid'), null);
  assert.equal(isValidNumericId('845'), '845');
  assert.equal(isValidNumericId('845/../../etc'), null);
});
