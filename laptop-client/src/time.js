function partsAt(instant, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  return Object.fromEntries(
    formatter.formatToParts(instant).filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)])
  );
}

export function zonedDateTimeToUtc(localDateTime, timeZone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localDateTime);
  if (!match) {
    throw new Error('Format jadwal tidak valid.');
  }
  const requested = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] || 0)
  };
  let candidate = Date.UTC(requested.year, requested.month - 1, requested.day, requested.hour, requested.minute, requested.second);
  for (let iteration = 0; iteration < 3; iteration += 1) {
    const actual = partsAt(new Date(candidate), timeZone);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const requestedAsUtc = Date.UTC(requested.year, requested.month - 1, requested.day, requested.hour, requested.minute, requested.second);
    candidate += requestedAsUtc - actualAsUtc;
  }
  const finalParts = partsAt(new Date(candidate), timeZone);
  const matches = Object.entries(requested).every(([key, value]) => finalParts[key] === value);
  if (!matches) {
    throw new Error('Waktu lokal tidak ada pada zona waktu yang dipilih.');
  }
  return new Date(candidate).toISOString();
}

