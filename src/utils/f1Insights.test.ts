import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDriverLapCompareMetrics,
  buildF1DriverOptions,
  buildF1WeekendContext,
  normalizeTyreCompound,
  parseOpenF1PitStops,
  parseOpenF1RaceControl,
  parseOpenF1Stints,
  resampleTelemetrySeries,
  summarizeOpenF1Weather,
} from './f1Insights';

const SAMPLE_DRIVERS = [
  {
    driver_number: 1,
    name_acronym: 'VER',
    broadcast_name: 'M VERSTAPPEN',
    team_name: 'Red Bull Racing',
    team_colour: '3671C6',
  },
  {
    driver_number: 4,
    name_acronym: 'NOR',
    broadcast_name: 'L NORRIS',
    team_name: 'McLaren',
    team_colour: 'FF8000',
  },
];

const SAMPLE_LAPS = [
  {
    driver_number: 1,
    lap_number: 40,
    date_start: '2025-12-07T14:00:00Z',
    duration_sector_1: 17.5,
    duration_sector_2: 36.2,
    duration_sector_3: 31.1,
    lap_duration: 84.8,
    st_speed: 325,
    is_pit_out_lap: false,
  },
  {
    driver_number: 4,
    lap_number: 42,
    date_start: '2025-12-07T14:03:00Z',
    duration_sector_1: 17.65,
    duration_sector_2: 36.05,
    duration_sector_3: 31.25,
    lap_duration: 84.95,
    st_speed: 322,
    is_pit_out_lap: false,
  },
];

test('normalizeTyreCompound and parseOpenF1Stints normalize stint timelines', () => {
  assert.equal(normalizeTyreCompound('soft'), 'SOFT');
  assert.equal(normalizeTyreCompound('INTER'), 'INTERMEDIATE');

  const stints = parseOpenF1Stints(
    [
      { driver_number: 4, stint_number: 2, compound: 'HARD', lap_start: 19, lap_end: 58, tyre_age_at_start: 0 },
      { driver_number: 1, stint_number: 1, compound: 'medium', lap_start: 1, lap_end: 20, tyre_age_at_start: 2 },
      { driver_number: 1, stint_number: 2, compound: 'invalid', lap_start: 25, lap_end: 10 },
    ],
    SAMPLE_DRIVERS
  );

  assert.equal(stints.length, 2);
  assert.equal(stints[0].driverAcronym, 'VER');
  assert.equal(stints[0].compound, 'MEDIUM');
  assert.equal(stints[0].tyreAgeAtStart, 2);
  assert.equal(stints[1].driverAcronym, 'NOR');
  assert.equal(stints[1].lapStart, 19);
  assert.equal(stints[1].lapEnd, 58);
});

test('parseOpenF1PitStops, parseOpenF1RaceControl, and summarizeOpenF1Weather parse feeds cleanly', () => {
  const pits = parseOpenF1PitStops(
    [
      { driver_number: 4, lap_number: 18, stop_duration: 2.31, lane_duration: 21.45, date: '2025-12-07T13:30:00Z' },
      { driver_number: 1, lap_number: 16, stop_duration: 2.15, pit_duration: 20.98, date: '2025-12-07T13:26:00Z' },
    ],
    SAMPLE_DRIVERS
  );
  assert.equal(pits.length, 2);
  assert.equal(pits[0].driverAcronym, 'VER');
  assert.equal(pits[0].stopDurationSec, 2.15);
  assert.equal(pits[1].lapNumber, 18);

  const rc = parseOpenF1RaceControl([
    { date: '2025-12-07T13:01:00Z', lap_number: 1, category: 'Flag', flag: 'GREEN', scope: 'Track', message: 'GREEN LIGHT' },
    { date: '2025-12-07T13:45:00Z', lap_number: 29, category: 'SafetyCar', flag: null, scope: 'Track', message: 'VIRTUAL SAFETY CAR DEPLOYED' },
  ]);
  assert.equal(rc.length, 2);
  assert.equal(rc[0].lapNumber, 29);
  assert.equal(rc[0].category, 'SafetyCar');

  const weather = summarizeOpenF1Weather([
    { date: '2025-12-07T12:00:00Z', air_temperature: 27.4, track_temperature: 34.6, humidity: 55, wind_speed: 3.1, wind_direction: 70, rainfall: 0, pressure: 1016.4 },
    { date: '2025-12-07T14:00:00Z', air_temperature: 25.9, track_temperature: 29.2, humidity: 64, wind_speed: 1.8, wind_direction: 85, rainfall: 1, pressure: 1017.1 },
  ]);
  assert.equal(weather?.airTempC, 25.9);
  assert.equal(weather?.trackTempC, 29.2);
  assert.equal(weather?.rainfall, true);
});

test('buildF1DriverOptions, resampleTelemetrySeries, and buildDriverLapCompareMetrics compute deltas accurately', () => {
  const options = buildF1DriverOptions(SAMPLE_DRIVERS, SAMPLE_LAPS);
  assert.equal(options[0].driverNumber, 1);
  assert.equal(options[0].bestLapTime, 84.8);

  const resampled = resampleTelemetrySeries(
    [
      { speed: 100, throttle: 20, brake: 80 },
      { speed: 300, throttle: 100, brake: 0 },
    ],
    5
  );
  assert.equal(resampled.length, 5);
  assert.equal(resampled[2].speed, 200);
  assert.equal(resampled[2].throttle, 60);

  const compare = buildDriverLapCompareMetrics({
    sessionKey: 9839,
    sessionLabel: 'Yas Marina Race',
    drivers: SAMPLE_DRIVERS,
    laps: SAMPLE_LAPS,
    driverANumber: 1,
    lapANumber: 40,
    samplesA: [
      { speed: 200, throttle: 100, brake: 0 },
      { speed: 325, throttle: 100, brake: 0 },
      { speed: 120, throttle: 10, brake: 100 },
    ],
    driverBNumber: 4,
    lapBNumber: 42,
    samplesB: [
      { speed: 195, throttle: 100, brake: 0 },
      { speed: 315, throttle: 80, brake: 0 },
      { speed: 125, throttle: 20, brake: 90 },
    ],
  });

  assert.equal(compare.deltas.lapSec, -0.15);
  assert.equal(compare.deltas.s1Sec, -0.15);
  assert.equal(compare.deltas.s2Sec, 0.15);
  assert.equal(compare.deltas.s3Sec, -0.15);
  assert.equal(compare.deltas.peakSpeedKmh, 10);
  assert.equal(compare.driverA.samples.length, 48);
  assert.equal(compare.driverB.samples.length, 48);

  const ctx = buildF1WeekendContext({
    sessionKey: 9839,
    sessionLabel: 'Yas Marina Race',
    drivers: SAMPLE_DRIVERS,
    laps: SAMPLE_LAPS,
    rawStints: [{ driver_number: 1, stint_number: 1, compound: 'MEDIUM', lap_start: 1, lap_end: 20 }],
    rawPitStops: [{ driver_number: 1, lap_number: 20, stop_duration: 2.2, pit_duration: 21.1 }],
    rawRaceControl: [{ date: '2025-12-07T14:00:00Z', lap_number: 1, category: 'Flag', flag: 'GREEN', message: 'GREEN LIGHT' }],
    rawWeather: [{ date: '2025-12-07T14:00:00Z', air_temperature: 26, track_temperature: 31, humidity: 58, wind_speed: 2.0, rainfall: 0 }],
  });
  assert.equal(ctx.stints.length, 1);
  assert.equal(ctx.pitStops.length, 1);
  assert.equal(ctx.raceControl.length, 1);
  assert.equal(ctx.weather?.trackTempC, 31);
});
