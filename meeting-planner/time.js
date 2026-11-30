export const MINUTE = 60_000;
export const STEP = 15;
const DAY = 24 * 60 * MINUTE;
const formatters = new Map();

function formatter(zone) {
  if (!formatters.has(zone)) {
    formatters.set(zone, new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'longOffset',
    }));
  }
  return formatters.get(zone);
}

export function cityTime(timestamp, zone) {
  const parts = {};
  for (const { type, value } of formatter(zone).formatToParts(timestamp)) {
    if (type !== 'literal') parts[type] = value;
  }
  return {
    date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`,
    clock: `${parts.hour}:${parts.minute}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekend: parts.weekday === 'Sat' || parts.weekday === 'Sun',
    offset: parts.timeZoneName.replace('GMT', 'UTC'),
  };
}

const SHOULDER = 3 * 60;

// Selected local day, plus three hours on either side so a meeting can cross midnight.
export function dayWindow(date) {
  const tomorrow = new Date(Date.parse(date) + DAY).toISOString().split('T')[0];
  const midnight = new Date(`${date}T00:00:00`).getTime();
  const nextMidnight = new Date(`${tomorrow}T00:00:00`).getTime();
  const start = midnight - SHOULDER * MINUTE;
  const end = nextMidnight + SHOULDER * MINUTE;
  return {
    start,
    minutes: (end - start) / MINUTE,
    dayStart: SHOULDER,
    dayEnd: SHOULDER + (nextMidnight - midnight) / MINUTE,
  };
}

export function dayDifference(date, reference) {
  return (Date.parse(date) - Date.parse(reference)) / DAY;
}

export function shiftDate(date, days) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

export function localOffset(date, clock, start) {
  return (new Date(`${date}T${clock}:00`).getTime() - start) / MINUTE;
}

export function snap(offset, limit, round = Math.round) {
  return Math.min(limit, Math.max(0, round(offset / STEP) * STEP));
}

function periodFor({ hour, weekend }) {
  if (hour < 7 || hour >= 23) return 'sleep';
  if (!weekend && hour >= 9 && hour < 17) return 'work';
  return 'off';
}

export function cityPeriods(zone, { start, minutes }) {
  const periods = [];
  for (let offset = 0; offset < minutes; offset += STEP) {
    const kind = periodFor(cityTime(start + offset * MINUTE, zone));
    if (periods.at(-1)?.kind !== kind) {
      if (periods.length) periods.at(-1).end = offset;
      periods.push({ kind, start: offset, end: minutes });
    }
  }
  return periods;
}
