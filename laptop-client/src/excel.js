import ExcelJS from 'exceljs';
import { MAX_CAMPAIGN_MESSAGES, MAX_XLSX_BYTES } from './config.js';

function cellValue(cell) {
  const value = cell.value;
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') {
    if ('result' in value) {
      if (value.result === null || value.result === undefined || value.result === '') {
        throw new Error(`Formula pada ${cell.address} tidak memiliki cached value.`);
      }
      return value.result;
    }
    if ('formula' in value || 'sharedFormula' in value) {
      throw new Error(`Formula pada ${cell.address} tidak memiliki cached value.`);
    }
    if ('richText' in value) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return value.text;
    if (value instanceof Date) return value.toISOString();
  }
  return value;
}

export async function inspectWorkbook(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('File XLSX kosong.');
  }
  if (buffer.length > MAX_XLSX_BYTES) {
    throw new Error('Ukuran file XLSX melebihi 5 MB.');
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  if (workbook.worksheets.length === 0) {
    throw new Error('Workbook tidak memiliki sheet.');
  }

  return {
    sheets: workbook.worksheets.map((sheet) => {
      let firstNonEmpty = null;
      sheet.eachRow({ includeEmpty: false }, (row) => {
        if (!firstNonEmpty && row.cellCount > 0) firstNonEmpty = row;
      });
      if (!firstNonEmpty) {
        return { name: sheet.name, headers: [], rows: [], rawRows: [], warning: 'Sheet kosong.' };
      }
      const rawRows = [];
      for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
        const row = sheet.getRow(rowNumber);
        const values = [];
        let hasValue = false;
        for (let column = 1; column <= sheet.columnCount; column += 1) {
          const value = cellValue(row.getCell(column));
          values.push(value);
          if (value !== null && value !== undefined && String(value).trim() !== '') hasValue = true;
        }
        if (hasValue) rawRows.push({ rowNumber, values });
      }
      const headerRowNumber = firstNonEmpty.number;
      const headers = [];
      for (let column = 1; column <= firstNonEmpty.cellCount; column += 1) {
        headers.push(String(cellValue(firstNonEmpty.getCell(column)) ?? '').trim());
      }
      const rows = [];
      for (let rowNumber = headerRowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
        const row = sheet.getRow(rowNumber);
        const record = { __rowNumber: rowNumber };
        let hasValue = false;
        headers.forEach((header, index) => {
          const value = cellValue(row.getCell(index + 1));
          record[header] = value;
          if (value !== null && value !== undefined && String(value).trim() !== '') hasValue = true;
        });
        if (hasValue) rows.push(record);
        if (rows.length > MAX_CAMPAIGN_MESSAGES) break;
      }
      return { name: sheet.name, headerRowNumber, headers, rows, rawRows, truncated: rows.length > MAX_CAMPAIGN_MESSAGES };
    })
  };
}
