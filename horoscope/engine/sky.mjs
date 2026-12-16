// sky.mjs — positional facts for the panchanga, in plain JavaScript.
//
// The only astronomy dependency is the vendored MIT library in ./vendor/.
// Everything here mirrors the conventions of horoscope/pipeline/panchanga.py:
// apparent geocentric longitudes on the true ecliptic of date, the True Chitra
// Paksha ayanamsa (Spica at sidereal 180°), and Kathmandu sunrise.

import * as Astronomy from "./vendor/astronomy.mjs";

export const KATHMANDU = { latitude: 27.7172, longitude: 85.324, elevation: 1400 };
/** Nepal Time is UTC+5:45. */
export const NPT_OFFSET_MS = 20700000;
const DAY_MS = 86400000;
const J2000_MS = Date.UTC(2000, 0, 1, 12);

// Spica / चित्रा (HIP 65474): position, proper motion in milliarcseconds per
// year, and distance. Same catalogue values as the Python reference.
const SPICA = {
  raHours: 13 + 25 / 60 + 11.579 / 3600,
  decDegrees: -(11 + 9 / 60 + 40.75 / 3600),
  raMasPerYear: -42.35,
  decMasPerYear: -30.67,
  lightYears: 250,
};

// Earth's rotation: the library's default model keeps extrapolating its
// polynomial and is already about six seconds ahead of the measured value,
// which moves the Moon by three arcseconds. This variant holds the last
// measured trend instead and agrees with the reference to within a second.
Astronomy.SetDeltaTFunction(Astronomy.DeltaT_JplHorizons);

// Rise and set use standard sea-level refraction, as the reference does, so
// the observer is placed at height zero: the library thins the atmosphere
// with height, which would shift both events by about half a minute.
const horizonObserver = new Astronomy.Observer(KATHMANDU.latitude, KATHMANDU.longitude, 0);

export const mod360 = (degrees) => ((degrees % 360) + 360) % 360;

function eclipticLongitude(body, date) {
  const time = Astronomy.MakeTime(date);
  const vector = Astronomy.GeoVector(body, time, true);
  return Astronomy.SphereFromVector(Astronomy.RotateVector(Astronomy.Rotation_EQJ_ECT(time), vector)).lon;
}

/** Apparent geocentric tropical longitude of a body named as the library names it ("Mars"). */
export const tropicalLongitude = (bodyName, date) => eclipticLongitude(Astronomy.Body[bodyName], date);

export const sunLongitude = (date) => eclipticLongitude(Astronomy.Body.Sun, date);
export const moonLongitude = (date) => eclipticLongitude(Astronomy.Body.Moon, date);

function spicaLongitude(date) {
  const years = (date.getTime() - J2000_MS) / (365.25 * DAY_MS);
  const decRadians = (SPICA.decDegrees * Math.PI) / 180;
  const raHours = SPICA.raHours + ((SPICA.raMasPerYear / 3.6e6 / 15) * years) / Math.cos(decRadians);
  const decDegrees = SPICA.decDegrees + (SPICA.decMasPerYear / 3.6e6) * years;
  Astronomy.DefineStar(Astronomy.Body.Star1, raHours, decDegrees, SPICA.lightYears);
  return eclipticLongitude(Astronomy.Body.Star1, date);
}

/** Degrees to subtract from a tropical longitude to get the sidereal one. */
export const ayanamsa = (date) => mod360(spicaLongitude(date) - 180);

/** The instant of 00:00 Nepal Time on a civil date given as "YYYY-MM-DD". */
export function nptMidnight(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - NPT_OFFSET_MS);
}

/** Kathmandu sunrise and sunset on a civil date: upper limb, standard refraction. */
export const sunTimes = (iso) => riseSet(horizonObserver, nptMidnight(iso), iso);

/**
 * Sunrise and sunset at any place on the civil date that starts at `localMidnight`
 * (a Date), with the same conventions as sunTimes.
 */
export function sunTimesAt(place, localMidnight) {
  const observer = new Astronomy.Observer(place.latitude, place.longitude, 0);
  return riseSet(observer, localMidnight, localMidnight.toISOString());
}

function riseSet(observer, start, label) {
  const rise = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, start, 1);
  if (!rise) throw new Error(`no sunrise found for ${label}`);
  const set = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, start, 1);
  return { sunrise: rise.date, sunset: set ? set.date : null };
}

const pad = (n) => String(n).padStart(2, "0");

/** Nepal Time wall clock, truncated to the minute: { date: "YYYY-MM-DD", time: "HH:MM" }. */
export function nptClock(date) {
  const shifted = new Date(date.getTime() + NPT_OFFSET_MS);
  return {
    date: `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`,
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
  };
}

/** Today's civil date in Nepal, optionally shifted by whole days. */
export function nptToday(offsetDays = 0, now = Date.now()) {
  return nptClock(new Date(now + offsetDays * DAY_MS)).date;
}

/** The civil date `days` after `iso`. */
export function addDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
