export function normalizeIndonesianPhone(value) {
  if (value === null || value === undefined) {
    throw new Error('Nomor telepon kosong.');
  }

  let input = String(value).trim().replace(/[\s()\-]/g, '');
  if (!input) {
    throw new Error('Nomor telepon kosong.');
  }

  if (/^08\d+$/.test(input)) {
    input = `+62${input.slice(1)}`;
  } else if (/^628\d+$/.test(input)) {
    input = `+${input}`;
  } else if (/^8\d+$/.test(input)) {
    input = `+62${input}`;
  }

  if (!/^\+628\d{7,11}$/.test(input)) {
    throw new Error('Nomor harus berupa nomor seluler Indonesia yang valid.');
  }
  return input;
}

