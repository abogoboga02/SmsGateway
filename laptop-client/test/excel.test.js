import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { inspectWorkbook } from '../src/excel.js';

test('reads multiple sheets and keeps numeric phone values', async () => {
  const workbook = new ExcelJS.Workbook();
  const first = workbook.addWorksheet('Nasabah');
  first.addRow(['Nama', 'Nomor']);
  first.addRow(['Ridwan', 81234567890]);
  const second = workbook.addWorksheet('Kosong');
  const result = await inspectWorkbook(Buffer.from(await workbook.xlsx.writeBuffer()));
  assert.equal(result.sheets.length, 2);
  assert.equal(result.sheets[0].rows[0].Nomor, 81234567890);
  assert.equal(result.sheets[0].rawRows[0].rowNumber, 1);
  assert.deepEqual(result.sheets[0].rawRows[0].values, ['Nama', 'Nomor']);
  assert.equal(result.sheets[1].warning, 'Sheet kosong.');
});

test('rejects a formula without a cached value', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Nasabah');
  sheet.addRow(['Nama', 'Nomor']);
  sheet.getCell('A2').value = { formula: '"Ridwan"' };
  sheet.getCell('B2').value = '081234567890';
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  await assert.rejects(() => inspectWorkbook(buffer), /cached value/);
});
