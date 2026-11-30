import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGaugeOffset,
  formatCountdown,
  formatMonthDay,
  getTeamStyle,
  guessCountryCode,
} from './formatters';

test('getTeamStyle matches known teams and builds clean fallback badges', () => {
  assert.deepEqual(getTeamStyle('McLaren Formula 1 Team'), { color: '#FF8000', badge: 'MCL' });
  assert.deepEqual(getTeamStyle('Ferrari AF Corse'), { color: '#E8002D', badge: 'FER' });
  assert.deepEqual(getTeamStyle('Apex Racing'), { color: '#9ca3af', badge: 'APE' });
});

test('guessCountryCode maps circuits and nations accurately', () => {
  assert.equal(guessCountryCode('Saudi Arabian Grand Prix Jeddah'), 'sa');
  assert.equal(guessCountryCode('Grand Prix of Monterey'), 'us');
  assert.equal(guessCountryCode('Grand Prix of Milwaukee'), 'us');
  assert.equal(guessCountryCode('Circuit de Monaco'), 'mc');
  assert.equal(guessCountryCode('Unknown Venue'), 'un');
});

test('formatCountdown formats HH:MM:SS reliably', () => {
  assert.equal(formatCountdown(1663), '00:27:43');
  assert.equal(formatCountdown(3661), '01:01:01');
  assert.equal(formatCountdown(-10), '00:00:00');
});

test('formatMonthDay formats ISO dates in UTC', () => {
  assert.deepEqual(formatMonthDay('2026-12-04'), { month: 'DEC', day: '04' });
  assert.deepEqual(formatMonthDay('invalid'), { month: 'TBD', day: '--' });
});

test('computeGaugeOffset clamps values cleanly between 0 and maxArc', () => {
  assert.equal(computeGaugeOffset(0, 350), 188.5);
  assert.equal(computeGaugeOffset(350, 350), 0);
  assert.equal(computeGaugeOffset(500, 350), 0);
});
