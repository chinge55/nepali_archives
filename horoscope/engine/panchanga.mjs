// panchanga.mjs — the five limbs for a Kathmandu civil date.
//
// A line-for-line counterpart of horoscope/pipeline/panchanga.py. Angas (तिथि,
// नक्षत्र, योग, करण) and the Moon's sign are reported as prevailing at Kathmandu
// sunrise, each with the Nepal Time at which it ends.

import { bsDate } from "./bs.mjs";
import { karana, moonRashi, nakshatra, tithi, VARA, yoga } from "./angas.mjs";
import { nptClock, sunTimes } from "./sky.mjs";

export * from "./angas.mjs";

/** Everything computed for one civil date ("YYYY-MM-DD", AD). */
export function compute(iso) {
  const { sunrise, sunset } = sunTimes(iso);
  const bs = bsDate(iso);
  const [year, month, day] = iso.split("-").map(Number);
  return {
    ad: iso,
    bs: bs.numeric,
    bs_str: bs.label,
    vara: VARA[new Date(Date.UTC(year, month - 1, day)).getUTCDay()],
    sunrise: nptClock(sunrise).time,
    sunset: sunset ? nptClock(sunset).time : "",
    sunriseAt: sunrise,
    tithi: tithi(sunrise),
    nakshatra: nakshatra(sunrise),
    yoga: yoga(sunrise),
    karana: karana(sunrise),
    moon_rashi: moonRashi(sunrise),
  };
}
