// The clock a place kept on a day of the past, from the browser's own copy of the time zone database.
// The page needs it for the form, before the engine is there: nothing here may import the astronomy.

/**
 * Minutes east of UTC for a Nepal wall clock. Asia/Kathmandu: local mean time
 * (+5:41:16) until 1920, +5:30 until the end of 1985, +5:45 from 1986-01-01.
 */
export function nepalOffsetMinutes(iso) {
  if (iso < "1920-01-01") return 341 + 16 / 60;
  return iso < "1986-01-01" ? 330 : 345;
}

const formats = new Map();

/** Minutes east of UTC that `zone` kept at the instant `t` (milliseconds). */
function offsetAt(zone, t) {
  if (!formats.has(zone)) {
    formats.set(zone, new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    }));
  }
  const p = Object.fromEntries(formats.get(zone).formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t) / 60000;
}

/**
 * Minutes east of UTC for a wall clock "HH:MM" on `iso` in `zone`. An hour that came twice, when summer time
 * ended, is read as the first of the two; an hour that was skipped is read by the clock before the change.
 * Throws a RangeError for a zone the browser does not know.
 */
export function zoneOffsetMinutes(zone, iso, time = "12:00") {
  const [y, mo, d] = iso.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const before = offsetAt(zone, wall - 864e5), after = offsetAt(zone, wall + 864e5);
  return [before, after].find((off) => offsetAt(zone, wall - off * 60000) === off) ?? before;
}

/** True when that clock had been put forward for the summer. */
export function summerTime(zone, iso, time) {
  const year = iso.slice(0, 4);
  return zoneOffsetMinutes(zone, iso, time) > Math.min(zoneOffsetMinutes(zone, `${year}-01-01`), zoneOffsetMinutes(zone, `${year}-07-01`));
}
