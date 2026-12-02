import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateTeamResultsFromRows,
  buildVenueOptionsFromBundle,
  downsampleTelemetrySamples,
  extractEspnEventId,
  findDefaultVenueSelection,
  isAllowedEspnRef,
  isUpcomingRaceDate,
  isVenueSelectionSame,
  matchOpenF1HistoricalSession,
  parseJolpicaRaceResults,
  selectFastestCleanLapWindow,
} from './venueResults';
import type { SeriesBundle } from '../types/motorsport';

test('isAllowedEspnRef accepts only HTTPS or upgraded HTTP sports.core.api.espn.com racing refs', () => {
  assert.equal(
    isAllowedEspnRef('http://sports.core.api.espn.com/v2/sports/racing/leagues/irl/events/401850123'),
    'https://sports.core.api.espn.com/v2/sports/racing/leagues/irl/events/401850123'
  );
  assert.equal(
    isAllowedEspnRef('https://sports.core.api.espn.com/v2/sports/racing/leagues/nascar-premier/events/555'),
    'https://sports.core.api.espn.com/v2/sports/racing/leagues/nascar-premier/events/555'
  );
  assert.equal(isAllowedEspnRef('https://evil.example.com/v2/sports/racing/events/1'), null);
  assert.equal(isAllowedEspnRef('http://169.254.169.254/latest/meta-data/'), null);
  assert.equal(isAllowedEspnRef('https://sports.core.api.espn.com/v2/other/123'), null);
});

test('extractEspnEventId parses event numeric ID cleanly', () => {
  assert.equal(
    extractEspnEventId('https://sports.core.api.espn.com/v2/sports/racing/leagues/irl/events/401850201?lang=en'),
    '401850201'
  );
  assert.equal(extractEspnEventId('https://sports.core.api.espn.com/v2/sports/racing/leagues/irl'), null);
});

test('parseJolpicaRaceResults extracts circuit venue, points, grid, laps, fastest lap, and teamRows', () => {
  const sample = {
    MRData: {
      RaceTable: {
        Races: [
          {
            round: '22',
            raceName: 'Las Vegas Grand Prix',
            date: '2026-11-22',
            Circuit: {
              circuitName: 'Las Vegas Strip Street Circuit',
              Location: { locality: 'Las Vegas', country: 'USA' },
            },
            Results: [
              {
                number: '1',
                position: '1',
                points: '25',
                grid: '2',
                laps: '50',
                status: 'Finished',
                Time: { time: '1:22:05.969' },
                Driver: { givenName: 'Max', familyName: 'Verstappen' },
                Constructor: { name: 'Red Bull' },
                FastestLap: { Time: { time: '1:33.882' } },
              },
              {
                number: '4',
                position: '2',
                points: '18',
                grid: '1',
                laps: '50',
                status: 'Finished',
                Time: { time: '+4.120' },
                Driver: { givenName: 'Lando', familyName: 'Norris' },
                Constructor: { name: 'McLaren' },
              },
              {
                number: '81',
                position: '3',
                points: '15',
                grid: '3',
                laps: '50',
                status: 'Finished',
                Time: { time: '+9.500' },
                Driver: { givenName: 'Oscar', familyName: 'Piastri' },
                Constructor: { name: 'McLaren' },
              },
            ],
          },
        ],
      },
    },
  };

  const parsed = parseJolpicaRaceResults(sample, '4370', 'LIVE_FRESH');
  assert.ok(parsed);
  assert.equal(parsed.title, 'Las Vegas Grand Prix');
  assert.equal(parsed.circuitName, 'Las Vegas Strip Street Circuit');
  assert.equal(parsed.countryCode, 'us');
  assert.equal(parsed.status, 'COMPLETED');
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.rows[0].name, 'M. Verstappen');
  assert.equal(parsed.rows[0].driverNumber, '1');
  assert.equal(parsed.rows[0].points, 25);
  assert.ok(parsed.teamRows);
  assert.equal(parsed.teamRows[0].team, 'McLaren');
  assert.equal(parsed.teamRows[0].pts, 33);
  assert.equal(parsed.teamRows[1].team, 'Red Bull');
  assert.equal(parsed.teamRows[1].pts, 25);
});

test('aggregateTeamResultsFromRows groups multi-car WEC entries cleanly and strips generic names', () => {
  const teamRows = aggregateTeamResultsFromRows(
    [
      { pos: 1, name: '#8 S. Buemi', team: 'Toyota Racing • Toyota TR010 Hybrid', color: '#e10600', badge: 'HYPER', time: '6:00:10.939' },
      { pos: 2, name: '#7 M. Conway', team: 'Toyota Racing • Toyota TR010 Hybrid', color: '#e10600', badge: 'HYPER', time: '+4.100s' },
      { pos: 3, name: '#51 A. Pier Guidi', team: 'Ferrari AF Corse • Ferrari 499P', color: '#E8002D', badge: 'HYPER', time: '+12.200s' },
    ],
    { leagueId: '4413' }
  );
  assert.equal(teamRows.length, 2);
  assert.equal(teamRows[0].team, 'Toyota Racing');
  assert.equal(teamRows[0].pts, 43);
  assert.equal(teamRows[1].team, 'Ferrari AF Corse');
  assert.equal(teamRows[1].pts, 15);
});

test('matchOpenF1HistoricalSession, selectFastestCleanLapWindow, and downsampleTelemetrySamples work cleanly', () => {
  const matched = matchOpenF1HistoricalSession(
    [
      { session_key: 11234, date_start: '2026-03-08T04:00:00Z', circuit_short_name: 'Melbourne', country_name: 'Australia', location: 'Melbourne' },
      { session_key: 11245, date_start: '2026-03-15T07:00:00Z', circuit_short_name: 'Shanghai', country_name: 'China', location: 'Shanghai' },
    ],
    { dateIso: '2026-03-08', title: 'Australian Grand Prix', circuitName: 'Albert Park Grand Prix Circuit', locality: 'Melbourne' }
  );
  assert.equal(matched?.session_key, 11234);

  const lapWindow = selectFastestCleanLapWindow(
    [
      { driver_number: 16, lap_number: 1, lap_duration: 110.5, date_start: '2026-03-08T04:01:00Z', is_pit_out_lap: true },
      { driver_number: 16, lap_number: 12, lap_duration: 81.25, date_start: '2026-03-08T04:20:00Z', is_pit_out_lap: false },
      { driver_number: 1, lap_number: 14, lap_duration: 82.0, date_start: '2026-03-08T04:24:00Z', is_pit_out_lap: false },
    ],
    16
  );
  assert.equal(lapWindow?.lapNumber, 12);
  assert.equal(lapWindow?.driverNumber, 16);

  const rawPts = Array.from({ length: 120 }, (_, i) => ({ speed: 120 + i, throttle: i % 100, brake: i % 20 === 0 ? 100 : 0 }));
  const sampled = downsampleTelemetrySamples(rawPts, 40);
  assert.equal(sampled.length, 40);
  assert.equal(sampled[0].speed, 120);
  assert.equal(sampled[39].speed, 239);
});

test('isUpcomingRaceDate distinguishes past and future ISO dates', () => {
  const refNow = Date.parse('2026-11-30T12:00:00Z');
  assert.equal(isUpcomingRaceDate('2026-11-29', refNow), false);
  assert.equal(isUpcomingRaceDate('2026-12-06', refNow), true);
});

test('buildVenueOptionsFromBundle merges real past events while ignoring synthetic P1 classification lines', () => {
  const bundle = {
    leagueId: '4370',
    config: {
      leagueId: '4370',
      key: 'f1',
      name: 'FORMULA 1',
      displayTitle: 'Formula 1®',
      tagline: 'A global phenomenon',
      logoColor: '#e10600',
      heroBg: '/hero.jpg',
      defaultCountryCode: 'un',
    },
    latestVenue: {
      leagueId: '4370',
      title: 'Qatar Grand Prix',
      circuitName: 'Lusail International Circuit',
      countryCode: 'qa',
      dateIso: '2026-11-29',
      round: '23',
      status: 'COMPLETED',
    },
    apiNextEvents: [
      {
        strEvent: 'Qatar Grand Prix',
        strVenue: 'Lusail International Circuit',
        dateEvent: '2026-11-29',
        strStatus: 'Round 23',
        intRound: '23',
      },
      {
        strEvent: 'Abu Dhabi Grand Prix',
        strVenue: 'Yas Marina Circuit',
        dateEvent: '2099-12-06',
        strStatus: 'Round 24',
        intRound: '24',
      },
    ],
    apiPastEvents: [
      {
        strEvent: 'P1 Max Verstappen (Red Bull)',
        dateEvent: '1:25:10.000',
        strVenue: 'Lusail International Circuit',
      },
      {
        strEvent: 'Bahrain Grand Prix',
        strVenue: 'Bahrain International Circuit',
        dateEvent: '2026-03-02',
        strStatus: 'Round 1',
        intRound: '1',
      },
    ],
    upcomingList: [],
  } as unknown as SeriesBundle;

  const opts = buildVenueOptionsFromBundle(bundle);
  assert.equal(opts.length, 3);
  assert.equal(opts[0].circuitName, 'Lusail International Circuit');
  assert.equal(opts[1].circuitName, 'Yas Marina Circuit');
  assert.equal(opts[2].title, 'Bahrain Grand Prix');

  const def = findDefaultVenueSelection(bundle);
  assert.ok(def);
  assert.equal(def.round, '23');
  assert.equal(isVenueSelectionSame(def, opts[0]), true);
});
