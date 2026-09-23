import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIndonesianPhone } from '../src/phone.js';

test('normalizes supported Indonesian phone formats', () => {
  assert.equal(normalizeIndonesianPhone('0812-3456-7890'), '+6281234567890');
  assert.equal(normalizeIndonesianPhone('6281234567890'), '+6281234567890');
  assert.equal(normalizeIndonesianPhone('+62 812 3456 7890'), '+6281234567890');
  assert.equal(normalizeIndonesianPhone(81234567890), '+6281234567890');
});

test('rejects unsupported or malformed numbers', () => {
  assert.throws(() => normalizeIndonesianPhone(''), /kosong/);
  assert.throws(() => normalizeIndonesianPhone('+60123456789'), /Indonesia/);
  assert.throws(() => normalizeIndonesianPhone('123'), /Indonesia/);
});

