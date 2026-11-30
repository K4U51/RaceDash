import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVenueOptionsFromBundle,
  extractEspnEventId,
  findDefaultVenueSelection,
  isAllowedEspnRef,
  isUpcomingRaceDate,
  isVenueSelectionSame,
  parseJolpicaRaceResults,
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

test('parseJolpicaRaceResults extracts circuit venue, grid, laps, and fastest lap', () => {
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
                position: '1',
                grid: '2',
                laps: '50',
                status: 'Finished',
                Time: { time: '1:22:05.969' },
                Driver: { givenName: 'Max', familyName: 'Verstappen' },
                Constructor: { name: 'Red Bull' },
                FastestLap: { Time: { time: '1:33.882' } },
              },
              {
                position: '2',
                grid: '1',
                laps: '50',
                status: 'Finished',
                Time: { time: '+4.120' },
                Driver: { givenName: 'Lando', familyName: 'Norris' },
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
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].name, 'M. Verstappen');
  assert.equal(parsed.rows[0].grid, '2');
  assert.equal(parsed.rows[0].fastestLap, '1:33.882');
});

test('isUpcomingRaceDate distinguishes past and future ISO dates', () => {
  const refNow = Date.parse('2026-11-30T12:00:00Z');
  assert.equal(isUpcomingRaceDate('2026-11-29', refNow), false);
  assert.equal(isUpcomingRaceDate('2026-12-06', refNow), true);
});

test('buildVenueOptionsFromBundle and findDefaultVenueSelection deduplicate and prefer latest completed', () => {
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
    upcomingList: [],
  } as unknown as SeriesBundle;

  const opts = buildVenueOptionsFromBundle(bundle);
  assert.equal(opts.length, 2);
  assert.equal(opts[0].circuitName, 'Lusail International Circuit');
  assert.equal(opts[1].circuitName, 'Yas Marina Circuit');

  const def = findDefaultVenueSelection(bundle);
  assert.ok(def);
  assert.equal(def.round, '23');
  assert.equal(isVenueSelectionSame(def, opts[0]), true);
});
