const featured = [
  ['America/New_York', 'New York'],
  ['Europe/London', 'London'],
  ['America/Los_Angeles', 'Los Angeles'],
  ['Europe/Paris', 'Paris'],
  ['Asia/Tokyo', 'Tokyo'],
  ['Asia/Shanghai', 'Shanghai'],
  ['Asia/Hong_Kong', 'Hong Kong'],
  ['Asia/Singapore', 'Singapore'],
  ['Australia/Sydney', 'Sydney'],
  ['Asia/Kolkata', 'Kolkata'],
  ['Asia/Dubai', 'Dubai'],
];

const additional = [
  ['Asia/Shanghai', 'Beijing'],
  ['Asia/Kolkata', 'Bengaluru'],
  ['Asia/Kolkata', 'New Delhi'],
  ['Asia/Kolkata', 'Mumbai'],
  ['America/Los_Angeles', 'San Francisco'],
  ['America/Los_Angeles', 'Seattle'],
  ['America/New_York', 'Atlanta'],
  ['America/New_York', 'Boston'],
  ['America/New_York', 'Miami'],
  ['America/New_York', 'Washington, DC'],
  ['America/Toronto', 'Montréal'],
  ['America/Chicago', 'Austin'],
  ['America/Chicago', 'Dallas'],
  ['America/Chicago', 'Houston'],
  ['America/Denver', 'Salt Lake City'],
  ['Europe/Berlin', 'Munich'],
  ['Europe/Rome', 'Milan'],
  ['Europe/Madrid', 'Barcelona'],
  ['Europe/Zurich', 'Geneva'],
  ['Pacific/Auckland', 'Wellington'],
];

const aliases = new Map([
  ['Asia/Calcutta', 'Asia/Kolkata'],
  ['Asia/Katmandu', 'Asia/Kathmandu'],
  ['Asia/Rangoon', 'Asia/Yangon'],
  ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
  ['Europe/Kiev', 'Europe/Kyiv'],
  ['America/Godthab', 'America/Nuuk'],
]);

export function canonicalZone(zone) {
  return aliases.get(zone) ?? zone;
}

export function cityName(zone) {
  return zone.includes('/') && !zone.startsWith('Etc/')
    ? zone.split('/').at(-1).replaceAll('_', ' ')
    : 'Local time';
}

const supported = (Intl.supportedValuesOf?.('timeZone') ?? []).map(canonicalZone);
const namesByZone = new Map(featured);
const remaining = [
  ...additional,
  ...new Set(supported.filter(zone => !namesByZone.has(zone))),
].map(entry => typeof entry === 'string' ? [entry, cityName(entry)] : entry);

export const cities = [
  ...featured,
  ...remaining.sort((a, b) => a[1].localeCompare(b[1])),
].map(([zone, name]) => ({ id: `${zone}:${name}`, zone, name }));
