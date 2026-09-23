import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSmsSegments, prepareCampaign, renderTemplate, validateHeaders } from '../src/template.js';

test('renders tokens case-insensitively from exact headers', () => {
  assert.equal(
    renderTemplate('Halo {nama}, kontrak {Nomor Kontrak}.', { Nama: 'Ridwan', 'Nomor Kontrak': 'A-17' }, ['Nama', 'Nomor Kontrak']),
    'Halo Ridwan, kontrak A-17.'
  );
});

test('rejects blank token values and duplicate headers', () => {
  assert.throws(() => renderTemplate('Halo {Nama}', { Nama: '' }, ['Nama']), /kosong/);
  assert.throws(() => validateHeaders(['Nama', 'nama']), /duplikat/);
});

test('deduplicates phone numbers and reports invalid rows', () => {
  const result = prepareCampaign({
    headers: ['Nama', 'Nomor'],
    phoneColumn: 'Nomor',
    template: 'Halo {Nama}',
    rows: [
      { __rowNumber: 2, Nama: 'Ridwan', Nomor: '081234567890' },
      { __rowNumber: 3, Nama: 'Duplikat', Nomor: '+6281234567890' },
      { __rowNumber: 4, Nama: '', Nomor: '081355555555' }
    ]
  });
  assert.equal(result.messages.length, 1);
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.errors.length, 1);
});

test('estimates GSM and Unicode multipart segments', () => {
  assert.deepEqual(estimateSmsSegments('A'.repeat(160)), { encoding: 'GSM-7', units: 160, segments: 1 });
  assert.equal(estimateSmsSegments('A'.repeat(161)).segments, 2);
  assert.equal(estimateSmsSegments('界'.repeat(71)).segments, 2);
});

