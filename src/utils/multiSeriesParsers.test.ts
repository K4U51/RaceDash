import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doesWikiRoundsCover,
  extractImsaConstructorsStandings,
  extractImsaDriversStandings,
  extractImsaRoundWinners,
  extractImsaVenueClassification,
  extractWecMultiClassStandings,
  extractWikiCalendarEvents,
  extractWikiRoundReport,
  extractWikiStandings,
  extractWikiTeamDriverMap,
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
  assert.equal(parseWikiDayMonthDate('January 30/31', 2027), '2027-01-30');
});

test('extractWikiStandings, extractWikiTeamDriverMap, extractWikiRoundReport, and extractWikiVenueResults parse drivers, teams, and reports', () => {
  const html = `
    <table class="wikitable">
      <tr><th>Team</th><th>Powertrain</th><th>No.</th><th>Drivers</th><th>Rounds</th></tr>
      <tr><td rowspan="2">Porsche Formula E Team</td><td rowspan="2">Porsche 99X</td><td>94</td><td>Pascal Wehrlein</td><td>All</td></tr>
      <tr><td>51</td><td>Nico Müller</td><td>All</td></tr>
      <tr><td>Andretti Formula E</td><td>Porsche 99X</td><td>27</td><td>Jake Dennis</td><td>All</td></tr>
      <tr><td>Citroën Racing</td><td>Stellantis</td><td>37</td><td>Nick Cassidy</td><td>All</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Round</th><th>E-Prix</th><th>Pole position</th><th>Fastest lap</th><th>Winning driver</th><th>Winning team</th></tr>
      <tr><td>2</td><td>Mexico City</td><td>Sébastien Buemi</td><td>Jake Dennis</td><td>Nick Cassidy</td><td>Citroën Racing</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Driver</th><th>SAO</th><th>MEX</th><th>Pts</th></tr>
      <tr><td>1</td><td>Pascal Wehrlein</td><td>4</td><td>1</td><td>43</td></tr>
      <tr><td>2</td><td>Jake Dennis</td><td>1</td><td>Ret</td><td>25</td></tr>
      <tr><td>3</td><td>Nick Cassidy</td><td>2</td><td>2</td><td>36</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Constructor</th><th>SAO</th><th>MEX</th><th>Pts</th></tr>
      <tr><td>1</td><td>Porsche</td><td>1</td><td>5</td><td>100</td></tr>
      <tr><td>2</td><td>Jaguar</td><td>2</td><td>1</td><td>80</td></tr>
      <tr><td>3</td><td>Nissan</td><td>3</td><td>3</td><td>60</td></tr>
    </table>
  `;
  const tables = parseWikipediaTables(html);
  const teamMap = extractWikiTeamDriverMap(tables);
  assert.equal(teamMap.get('pascal wehrlein'), 'Porsche Formula E Team');
  assert.equal(teamMap.get('nick cassidy'), 'Citroën Racing');

  const report = extractWikiRoundReport(tables, 2);
  assert.equal(report?.polePosition, 'Sébastien Buemi');
  assert.equal(report?.fastestLap, 'Jake Dennis');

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
  assert.equal(mexResults[0].team, 'Porsche Formula E Team');
  assert.equal(mexResults[0].time, 'Winner');
  assert.equal(mexResults[1].name, 'Nick Cassidy');
  assert.equal(mexResults[1].team, 'Citroën Racing');
  assert.equal(mexResults[1].time, 'P2');
  assert.equal(mexResults[2].name, 'Jake Dennis');
  assert.equal(mexResults[2].time, 'Ret');
});

test('IMSA Wikipedia parsers extract calendar, standings, winners, and multi-class venue + team results', () => {
  const html = `
    <table class="wikitable">
      <tr><th>Rnd.</th><th>Race</th><th>Length</th><th>Classes</th><th>Circuit</th><th>Location</th><th>Date</th></tr>
      <tr><td>1</td><td>Rolex 24 at Daytona</td><td>24 hours</td><td>All</td><td>Daytona International Speedway</td><td>Daytona Beach, Florida</td><td>January 24–25</td></tr>
      <tr><td>2</td><td>Mobil 1 Twelve Hours of Sebring</td><td>12 hours</td><td>All</td><td>Sebring International Raceway</td><td>Sebring, Florida</td><td>March 21</td></tr>
      <tr><td>3</td><td>Chevrolet Grand Prix</td><td>2 hours, 40 minutes</td><td>LMP2, GTD Pro, GTD</td><td>Canadian Tire Motorsport Park</td><td>Bowmanville, Ontario</td><td>July 12</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Team</th><th>Chassis</th><th>Engine</th><th>No.</th><th>Drivers</th><th>Rounds</th></tr>
      <tr><td rowspan="3">Porsche Penske Motorsport</td><td rowspan="3">Porsche 963</td><td rowspan="3">Porsche 9RD</td><td>6</td><td>Kévin Estre</td><td>All</td></tr>
      <tr><td>6</td><td>Matt Campbell</td><td>1–2</td></tr>
      <tr><td>6</td><td>Laurin Heinrich</td><td>3</td></tr>
      <tr><td rowspan="2">Porsche Penske Motorsport</td><td rowspan="2">Porsche 963</td><td rowspan="2">Porsche 9RD</td><td>7</td><td>Felipe Nasr</td><td>All</td></tr>
      <tr><td>7</td><td>Julien Andlauer</td><td>All</td></tr>
      <tr><td rowspan="2">Cadillac Whelen</td><td rowspan="2">Cadillac V-Series.R</td><td rowspan="2">Cadillac V8</td><td>31</td><td>Jack Aitken</td><td>All</td></tr>
      <tr><td>31</td><td>Earl Bamber</td><td>1–2</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Rnd</th><th>Circuit</th><th>GTP Winning Team</th><th>LMP2 Winning Team</th><th>GTD Pro Winning Team</th><th>GTD Winning Team</th></tr>
      <tr><td>Rnd</td><th>Circuit</th><th>GTP Winning Drivers</th><th>LMP2 Winning Drivers</th><th>GTD Pro Winning Drivers</th><th>GTD Winning Drivers</th></tr>
      <tr><td rowspan="2">1</td><td rowspan="2">Daytona</td><td>#7 Porsche Penske Motorsport</td><td>#04 CrowdStrike Racing by APR</td><td>did not participate</td><td>#57 Winward Racing</td></tr>
      <tr><td>Felipe Nasr Julien Andlauer</td><td>George Kurtz Alex Quinn</td><td>did not participate</td><td>Philip Ellis Russell Ward</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Drivers</th><th>DAY</th><th>SEB</th><th>Points</th></tr>
      <tr><td>1</td><td>Jack Aitken</td><td>2</td><td>1</td><td>670</td></tr>
      <tr><td>2</td><td>Felipe Nasr</td><td>1</td><td>2</td><td>670</td></tr>
      <tr><td>3</td><td>Kévin Estre</td><td>3</td><td>3</td><td>600</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Team</th><th>Car</th><th>DAY</th><th>SEB</th><th>Points</th></tr>
      <tr><td>1</td><td>#7 Porsche Penske Motorsport</td><td>Porsche 963</td><td>1</td><td>2</td><td>670</td></tr>
      <tr><td>2</td><td>#31 Cadillac Whelen</td><td>Cadillac V-Series.R</td><td>2</td><td>1</td><td>670</td></tr>
      <tr><td>3</td><td>#6 Porsche Penske Motorsport</td><td>Porsche 963</td><td>3</td><td>3</td><td>600</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Manufacturer</th><th>DAY</th><th>SEB</th><th>Points</th></tr>
      <tr><td>1</td><td>Porsche</td><td>1</td><td>2</td><td>670</td></tr>
      <tr><td>2</td><td>Cadillac</td><td>2</td><td>1</td><td>670</td></tr>
      <tr><td>3</td><td>Acura</td><td>3</td><td>3</td><td>600</td></tr>
    </table>
  `;
  const tables = parseWikipediaTables(html);

  const cal = extractWikiCalendarEvents(tables, 2026);
  assert.equal(cal.length, 3);
  assert.equal(cal[0].dateIso, '2026-01-24');
  assert.equal(cal[0].length, '24 hours');
  assert.equal(cal[0].countryCode, 'us');
  assert.equal(cal[2].countryCode, 'ca');

  assert.equal(doesWikiRoundsCover('1–2, 6, 8, 11', 2), true);
  assert.equal(doesWikiRoundsCover('1–2, 6, 8, 11', 3), false);

  const drivers = extractImsaDriversStandings(tables);
  assert.equal(drivers.length, 3);
  assert.equal(drivers[0].name, 'Jack Aitken');
  assert.match(drivers[0].team, /Cadillac Whelen/);

  const manufacturers = extractImsaConstructorsStandings(tables);
  assert.equal(manufacturers.length, 3);
  assert.equal(manufacturers[0].name, 'Porsche');

  const winners = extractImsaRoundWinners(tables, 1);
  assert.equal(winners?.gtpTeam, '#7 Porsche Penske Motorsport');
  assert.equal(winners?.lmp2Drivers, 'George Kurtz Alex Quinn');
  assert.equal(winners?.gtdProTeam, undefined);

  const daytona = extractImsaVenueClassification(tables, {
    roundNumber: 1,
    title: 'Rolex 24 at Daytona',
    circuitName: 'Daytona International Speedway',
    length: '24 hours',
    classes: 'All',
  });
  assert.equal(daytona.rows.length, 3);
  assert.equal(daytona.rows[0].name, '#7 Felipe Nasr / Julien Andlauer');
  assert.equal(daytona.rows[0].time, 'P1 (GTP Winner)');
  assert.equal(daytona.rows[2].name, '#6 Kévin Estre / Matt Campbell');
  // Team aggregation sums #7 (350 pts) + #6 (300 pts) for Porsche Penske Motorsport = 650 pts
  assert.equal(daytona.teamRows[0].team, 'Porsche Penske Motorsport');
  assert.equal(daytona.teamRows[0].pts, 650);
  assert.equal(daytona.highlights[0].value, '24 hours');
  assert.equal(daytona.highlights[1].label, 'GTP Class Winner');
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
        points: 25,
        rider: { full_name: 'Marco Bezzecchi', number: 72 },
        team: { name: 'Aprilia Racing' },
        time: '40:12.100',
        total_laps: 26,
      },
    ],
  });
  assert.equal(mgpRows[0].name, 'Marco Bezzecchi');
  assert.equal(mgpRows[0].team, 'Aprilia Racing');
  assert.equal(mgpRows[0].points, 25);
  assert.equal(mgpRows[0].driverNumber, '72');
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

test('IMSA multi-class standings + MEC points and FIA WEC multi-class extractors handle all classes cleanly', () => {
  const imsaHtml = `
    <table class="wikitable">
      <tr><th>Pos.</th><th>Drivers</th><th>DAY</th><th>SEB</th><th>DET</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>Jack Aitken</td><td>2</td><td>3</td><td>1</td><td>3020</td><td>43</td></tr>
      <tr><td>2</td><td>Laurin Heinrich</td><td>1</td><td>1</td><td>6</td><td>2859</td><td>54</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Drivers</th><th>DAY</th><th>SEB</th><th>MOS</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>George Kurtz</td><td>1</td><td>5</td><td>2</td><td>2322</td><td>52</td></tr>
      <tr><td>2</td><td>Jeremy Clarke</td><td>2</td><td>11</td><td>4</td><td>2302</td><td>40</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Drivers</th><th>DAY</th><th>SEB</th><th>DET</th><th>VIR</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>Connor De Phillippi</td><td>1</td><td>5</td><td>2</td><td>3</td><td>3012</td><td>48</td></tr>
      <tr><td>2</td><td>Andrea Caldarelli</td><td>6</td><td>10</td><td>4</td><td>4</td><td>2979</td><td>31</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Drivers</th><th>DAY</th><th>SEB</th><th>LBH</th><th>MOS</th><th>VIR</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>Philip Ellis</td><td>1</td><td>18</td><td>9</td><td>2</td><td>1</td><td>3078</td><td>40</td></tr>
      <tr><td>2</td><td>Robby Foley</td><td>10</td><td>5</td><td>2</td><td>4</td><td>18</td><td>2843</td><td>32</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Team</th><th>Car</th><th>DAY</th><th>SEB</th><th>MOS</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>#04 CrowdStrike Racing by APR</td><td>Oreca 07</td><td>1</td><td>5</td><td>2</td><td>2322</td><td>52</td></tr>
      <tr><td>2</td><td>#43 Inter Europol Competition</td><td>Oreca 07</td><td>2</td><td>11</td><td>4</td><td>2302</td><td>40</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Manufacturer</th><th>DAY</th><th>SEB</th><th>DET</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>Cadillac</td><td>2</td><td>3</td><td>1</td><td>3244</td><td>52</td></tr>
      <tr><td>2</td><td>Porsche</td><td>1</td><td>1</td><td>3</td><td>3156</td><td>62</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Manufacturer</th><th>DAY</th><th>SEB</th><th>LBH</th><th>MOS</th><th>VIR</th><th>Points</th><th>MEC</th></tr>
      <tr><td>1</td><td>Mercedes-AMG</td><td>1</td><td>4</td><td>9</td><td>2</td><td>1</td><td>3339</td><td>43</td></tr>
      <tr><td>2</td><td>Aston Martin</td><td>2</td><td>2</td><td>8</td><td>4</td><td>5</td><td>3166</td><td>44</td></tr>
    </table>
  `;
  const imsaTables = parseWikipediaTables(imsaHtml);
  const imsaDrivers = extractImsaDriversStandings(imsaTables);
  assert.equal(imsaDrivers.length, 8);
  assert.equal(imsaDrivers[0].carClass, 'GTP');
  assert.equal(imsaDrivers[0].mecPts, 43);
  assert.equal(imsaDrivers[2].carClass, 'LMP2');
  assert.equal(imsaDrivers[2].mecPts, 52);
  assert.equal(imsaDrivers[4].carClass, 'GTD Pro');
  assert.equal(imsaDrivers[6].carClass, 'GTD');

  const imsaConstructors = extractImsaConstructorsStandings(imsaTables);
  assert.equal(imsaConstructors.some((c) => c.carClass === 'GTP' && c.mecPts === 62), true);
  assert.equal(imsaConstructors.some((c) => c.carClass === 'LMP2' && c.name.includes('CrowdStrike')), true);
  assert.equal(imsaConstructors.some((c) => c.carClass === 'GTD' && c.name === 'Mercedes-AMG'), true);

  const wecHtml = `
    <table class="wikitable">
      <tr><th>Entrant</th><th>Car</th><th>No.</th><th>Drivers</th></tr>
      <tr><td>Toyota Racing</td><td>Toyota TR010</td><td>8</td><td>Sébastien Buemi</td></tr>
      <tr><td>Ferrari AF Corse</td><td>Ferrari 499P</td><td>51</td><td>James Calado</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Entrant</th><th>Car</th><th>No.</th><th>Drivers</th></tr>
      <tr><td>TF Sport</td><td>Chevrolet Corvette Z06 GT3.R</td><td>33</td><td>Jonny Edgar</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Driver</th><th>Team</th><th>IMO</th><th>Points</th></tr>
      <tr><td>1</td><td>Sébastien Buemi</td><td>Toyota Racing</td><td>1</td><td>115</td></tr>
      <tr><td>2</td><td>James Calado</td><td>Ferrari AF Corse</td><td>2</td><td>90</td></tr>
      <tr><td>3</td><td>Antonio Giovinazzi</td><td>Ferrari AF Corse</td><td>3</td><td>75</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Driver</th><th>Team</th><th>IMO</th><th>Points</th></tr>
      <tr><td>1</td><td>Jonny Edgar</td><td>TF Sport</td><td>2</td><td>107</td></tr>
      <tr><td>2</td><td>Nicky Catsburg</td><td>TF Sport</td><td>2</td><td>103</td></tr>
      <tr><td>3</td><td>Dani Juncadella</td><td>TF Sport</td><td>4</td><td>88</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Manufacturer</th><th>IMO</th><th>Points</th></tr>
      <tr><td>1</td><td>Toyota</td><td>1</td><td>215</td></tr>
      <tr><td>2</td><td>Ferrari</td><td>2</td><td>180</td></tr>
    </table>
    <table class="wikitable">
      <tr><th>Pos.</th><th>Car</th><th>Team</th><th>IMO</th><th>Points</th></tr>
      <tr><td>1</td><td>33</td><td>TF Sport</td><td>2</td><td>107</td></tr>
      <tr><td>2</td><td>92</td><td>Manthey</td><td>3</td><td>99</td></tr>
    </table>
  `;
  const wecTables = parseWikipediaTables(wecHtml);
  const wecDrivers = extractWecMultiClassStandings(wecTables, 'drivers');
  assert.equal(wecDrivers.length, 6);
  assert.equal(wecDrivers[0].carClass, 'Hypercar');
  assert.equal(wecDrivers[3].carClass, 'LMGT3');
  assert.equal(wecDrivers[3].name, 'Jonny Edgar');

  const wecConstructors = extractWecMultiClassStandings(wecTables, 'constructors');
  assert.equal(wecConstructors.length, 4);
  assert.equal(wecConstructors[0].carClass, 'Hypercar');
  assert.equal(wecConstructors[2].carClass, 'LMGT3');
  assert.equal(wecConstructors[2].name, '#33 TF Sport');

  const wecClassRows = parseOpenWecResults(
    [
      { position: 1, car_number: '8', car_class: 'HYPERCAR', team: 'Toyota Racing', drivers: [{ last_name: 'Buemi' }] },
      { position: 12, car_number: '33', car_class: 'LMGT3', team: 'TF Sport', drivers: [{ last_name: 'Edgar' }] },
    ],
    'FIA WEC'
  );
  assert.equal(wecClassRows[0].carClass, 'Hypercar');
  assert.equal(wecClassRows[1].carClass, 'LMGT3');
});

