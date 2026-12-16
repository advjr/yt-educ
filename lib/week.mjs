// Weeks run Monday to Sunday in the channel's time zone (US Eastern).
// Videos are stored under videos/<week Monday>/..., and a week's videos are
// deleted once that week is over.
export const TZ = 'America/New_York';
const DAY = 86400000;

const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const utcOf = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

// The Monday (YYYY-MM-DD) of the week that holds a calendar date.
export function weekOf(iso) {
  const ms = utcOf(iso);
  return isoOf(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY);
}

// Today's date in the channel's time zone.
export function todayIso(now = Date.now(), tz = TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// The instant a wall-clock time happens in a time zone.
export function zonedInstant(iso, time = '00:00', tz = TZ) {
  const [h, m] = time.split(':').map(Number);
  const guess = utcOf(iso) + (h * 60 + m) * 60000;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(guess).map(x => [x.type, x.value]));
  return 2 * guess - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
}

// When a week (given by its Monday) is over: the next Monday at midnight.
export function weekEnds(monday, tz = TZ) {
  return zonedInstant(isoOf(utcOf(monday) + 7 * DAY), '00:00', tz);
}

export const weekIsOver = (monday, now = Date.now()) => now >= weekEnds(monday);

// videos/2026-12-14/day-01/2026-12-16_what-if-....mp4 (or thumb.jpg) -> "2026-12-14"
export function weekOfPath(pathname) {
  const m = /^videos\/(\d{4}-\d{2}-\d{2})\/day-\d{2}\/([A-Za-z0-9_-][A-Za-z0-9._-]*\.(mp4|jpg))$/.exec(pathname || '');
  return m && weekOf(m[1]) === m[1] ? m[1] : null;
}
