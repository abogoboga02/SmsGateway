import test from 'node:test';
import assert from 'node:assert/strict';
import { zonedDateTimeToUtc } from '../src/time.js';

test('converts Jakarta local time to UTC', () => {
  assert.equal(zonedDateTimeToUtc('2026-09-22T14:30', 'Asia/Jakarta'), '2026-09-22T07:30:00.000Z');
});

test('keeps the selected Indonesian timezone when converting', () => {
  assert.equal(zonedDateTimeToUtc('2026-09-22T14:30', 'Asia/Makassar'), '2026-09-22T06:30:00.000Z');
  assert.equal(zonedDateTimeToUtc('2026-09-22T14:30', 'Asia/Jayapura'), '2026-09-22T05:30:00.000Z');
});

test('rejects invalid local date formats', () => {
  assert.throws(() => zonedDateTimeToUtc('22-09-2026 14:30', 'Asia/Jakarta'), /Format jadwal/);
});
