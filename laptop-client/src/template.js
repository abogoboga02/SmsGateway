import { MAX_CAMPAIGN_MESSAGES } from './config.js';
import { normalizeIndonesianPhone } from './phone.js';

const GSM_BASIC = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'
);
const GSM_EXTENDED = new Set('^{}\\[~]|€');

export function validateHeaders(headers) {
  if (!Array.isArray(headers) || headers.length === 0) {
    throw new Error('Baris header tidak ditemukan.');
  }
  const normalized = headers.map((header) => String(header ?? '').trim());
  const seen = new Set();
  for (const header of normalized) {
    if (!header) {
      throw new Error('Semua kolom harus memiliki nama header.');
    }
    const key = header.toLocaleLowerCase('id-ID');
    if (seen.has(key)) {
      throw new Error(`Header duplikat: ${header}.`);
    }
    seen.add(key);
  }
  return normalized;
}

export function extractTokens(template) {
  const tokens = [];
  const matcher = /\{([^{}]+)\}/g;
  let match;
  while ((match = matcher.exec(template)) !== null) {
    tokens.push(match[1].trim());
  }
  return [...new Set(tokens)];
}

export function renderTemplate(template, row, headers) {
  const trimmed = String(template ?? '').trim();
  if (!trimmed) {
    throw new Error('Pesan tidak boleh kosong.');
  }
  const headerMap = new Map(headers.map((header) => [header.toLocaleLowerCase('id-ID'), header]));
  const tokens = extractTokens(trimmed);
  let rendered = trimmed;

  for (const token of tokens) {
    const sourceHeader = headerMap.get(token.toLocaleLowerCase('id-ID'));
    if (!sourceHeader) {
      throw new Error(`Kolom untuk token {${token}} tidak ditemukan.`);
    }
    const value = row[sourceHeader];
    if (value === null || value === undefined || String(value).trim() === '') {
      throw new Error(`Nilai ${sourceHeader} kosong.`);
    }
    rendered = rendered.replaceAll(`{${token}}`, String(value).trim());
  }

  if (/\{[^{}]+\}/.test(rendered)) {
    throw new Error('Masih ada token yang belum terisi.');
  }
  return rendered;
}

export function estimateSmsSegments(message) {
  let septets = 0;
  let gsm = true;
  for (const character of message) {
    if (GSM_BASIC.has(character)) {
      septets += 1;
    } else if (GSM_EXTENDED.has(character)) {
      septets += 2;
    } else {
      gsm = false;
      break;
    }
  }
  if (gsm) {
    return {
      encoding: 'GSM-7',
      units: septets,
      segments: septets <= 160 ? 1 : Math.ceil(septets / 153)
    };
  }
  const units = [...message].length;
  return {
    encoding: 'Unicode',
    units,
    segments: units <= 70 ? 1 : Math.ceil(units / 67)
  };
}

export function prepareCampaign({ headers, rows, phoneColumn, template }) {
  const validHeaders = validateHeaders(headers);
  if (!validHeaders.includes(phoneColumn)) {
    throw new Error('Kolom nomor telepon tidak ditemukan.');
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Tabel tidak memiliki penerima.');
  }

  const messages = [];
  const duplicates = [];
  const errors = [];
  const seenPhones = new Set();

  rows.forEach((row, index) => {
    const sourceRow = Number(row.__rowNumber || index + 2);
    try {
      const phone = normalizeIndonesianPhone(row[phoneColumn]);
      if (seenPhones.has(phone)) {
        duplicates.push({ sourceRow, phone });
        return;
      }
      const renderedMessage = renderTemplate(template, row, validHeaders);
      const estimate = estimateSmsSegments(renderedMessage);
      seenPhones.add(phone);
      messages.push({
        sourceRow,
        phone,
        renderedMessage,
        segmentEstimate: estimate.segments,
        encoding: estimate.encoding,
        variables: Object.fromEntries(validHeaders.map((header) => [header, row[header] ?? null]))
      });
    } catch (error) {
      errors.push({ sourceRow, message: error.message });
    }
  });

  if (messages.length > MAX_CAMPAIGN_MESSAGES) {
    errors.push({ sourceRow: null, message: `Campaign melebihi batas ${MAX_CAMPAIGN_MESSAGES} penerima.` });
  }
  return {
    messages,
    duplicates,
    errors,
    totalSegments: messages.reduce((total, message) => total + message.segmentEstimate, 0)
  };
}

