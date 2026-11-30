import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSectorTimingSnapshot,
  formatLapDuration,
  formatLastSessionHint,
  formatSectorSeconds,
  isOpenF1SessionLive,
} from './sectorTiming';

test('formatSectorSeconds and formatLapDuration handle valid and missing values', () => {
  assert.equal(formatSectorSeconds(31.4259), '31.426');
  assert.equal(formatSectorSeconds(null), '—');
  assert.equal(formatLapDuration(96.644), '1:36.644');
  assert.equal(formatLapDuration(63.04), '1:03.040');
  assert.equal(formatLapDuration(54.12), '54.120');
  assert.equal(formatLapDuration(undefined), '—');
});

test('buildSectorTimingSnapshot computes best/latest sectors, gaps, and session bests per driver', () => {
  const snapshot = buildSectorTimingSnapshot(
    [{ session_name: 'Race', circuit_short_name: 'Lusail', country_name: 'Qatar', year: 2026 }],
    [
      {
        driver_number: 1,
        name_acronym: 'NOR',
        broadcast_name: 'L NORRIS',
        team_name: 'McLaren',
        team_colour: 'F47600',
      },
      {
        driver_number: 12,
        name_acronym: 'ANT',
        broadcast_name: 'K ANTONELLI',
        team_name: 'Mercedes',
        team_colour: '27F4D2',
      },
    ],
    [
      {
        driver_number: 1,
        lap_number: 10,
        duration_sector_1: 30.1,
        duration_sector_2: 28.5,
        duration_sector_3: 26.4,
        lap_duration: 85.0,
        st_speed: 318,
      },
      {
        driver_number: 1,
        lap_number: 11,
        duration_sector_1: 30.4,
        duration_sector_2: 28.3,
        duration_sector_3: 26.6,
        lap_duration: 85.3,
        st_speed: 320,
      },
      {
        driver_number: 12,
        lap_number: 11,
        duration_sector_1: 29.9,
        duration_sector_2: 28.4,
        duration_sector_3: 26.3,
        lap_duration: 84.6,
        st_speed: 322,
      },
    ]
  );

  assert.ok(snapshot);
  assert.equal(snapshot.sessionBestS1, 29.9);
  assert.equal(snapshot.sessionBestS2, 28.3);
  assert.equal(snapshot.sessionBestS3, 26.3);
  assert.equal(snapshot.sessionBestLap, 84.6);

  assert.equal(snapshot.rows.length, 2);
  // Sorted by fastest best lap: #12 (84.6) then #1 (85.0)
  assert.equal(snapshot.rows[0].acronym, 'ANT');
  assert.equal(snapshot.rows[0].gapToBestSec, 0);
  assert.equal(snapshot.rows[1].acronym, 'NOR');
  assert.equal(snapshot.rows[1].bestS1, 30.1);
  assert.equal(snapshot.rows[1].bestS2, 28.3);
  assert.equal(snapshot.rows[1].latestLapNumber, 11);
  assert.equal(snapshot.rows[1].latestS1, 30.4);
  assert.equal(snapshot.rows[1].gapToBestSec, 0.4);
});

test('isOpenF1SessionLive returns true only during active window and false for completed races', () => {
  const raceSession = {
    session_name: 'Race',
    circuit_short_name: 'Lusail',
    date_start: '2026-11-29T16:00:00+00:00',
    date_end: '2026-11-29T18:00:00+00:00',
    is_cancelled: false,
  };

  assert.equal(
    isOpenF1SessionLive(raceSession, Date.parse('2026-11-29T16:45:00Z')),
    true
  );
  assert.equal(
    isOpenF1SessionLive(raceSession, Date.parse('2026-11-30T09:44:00Z')),
    false
  );
  assert.equal(
    isOpenF1SessionLive({ ...raceSession, is_cancelled: true }, Date.parse('2026-11-29T16:45:00Z')),
    false
  );
  assert.equal(
    formatLastSessionHint(raceSession),
    'No live F1 session right now (Last: Lusail Race • 2026-11-29)'
  );
});

