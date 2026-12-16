// kundali.mjs — a birth chart (चिना) for a place and moment, in plain JavaScript.
//
// No file access: it runs in Node (tests) and in the browser (/kundali/). The
// conventions are the patro's (sky.mjs): apparent geocentric longitudes on the
// true ecliptic of date and the True Chitra Paksha ayanamsa, so a birth day's
// नक्षत्र agrees with the patro. The rules (whole-sign houses, mean Rahu,
// Vimshottari dasha, Parashari ashtakavarga, ashtakoota) are set out in
// horoscope/kundali.md; change a rule there and here together.

import * as Astronomy from "./vendor/astronomy.mjs";
import { karana, NAKSHATRA, nakshatra, RASHI, tithi, VARA, yoga } from "./angas.mjs";
import { ayanamsa, mod360, sunTimesAt, tropicalLongitude } from "./sky.mjs";

const DAY_MS = 86400000;
const YEAR_DAYS = 365.25;
const STAR = 360 / 27;
const PADA = STAR / 4;
const RAD = Math.PI / 180;

export const GRAHAS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"];
const SEVEN = GRAHAS.slice(0, 7);
export const GRAHA_NAME = {
  Sun: "सूर्य", Moon: "चन्द्र", Mars: "मङ्गल", Mercury: "बुध", Jupiter: "बृहस्पति",
  Venus: "शुक्र", Saturn: "शनि", Rahu: "राहु", Ketu: "केतु",
};
export const GRAHA_SHORT = { Sun: "सू", Moon: "चं", Mars: "मं", Mercury: "बु", Jupiter: "गु", Venus: "शु", Saturn: "श", Rahu: "रा", Ketu: "के" };
export { NAKSHATRA, RASHI };

/** Lord of each sign, Aries first. */
export const SIGN_LORD = ["Mars", "Venus", "Mercury", "Moon", "Sun", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Saturn", "Jupiter"];
const EXALTATION = { Sun: 0, Moon: 1, Mars: 9, Mercury: 5, Jupiter: 3, Venus: 11, Saturn: 6 };
// Where the exaltation sign is also the मूलत्रिकोण or own sign, exaltation ends
// at this degree (बृहत्पराशर होराशास्त्र): चन्द्र 0–3° वृष, then मूलत्रिकोण;
// बुध 0–15° कन्या, then मूलत्रिकोण to 20°, then its own sign.
const EXALTATION_UNTIL = { Moon: 3, Mercury: 15 };
const OWN = { Sun: [4], Moon: [3], Mars: [0, 7], Mercury: [2, 5], Jupiter: [8, 11], Venus: [1, 6], Saturn: [9, 10] };
// Moolatrikona: sign and the degree range within it.
const MOOLATRIKONA = { Sun: [4, 0, 20], Moon: [1, 3, 30], Mars: [0, 0, 12], Mercury: [5, 15, 20], Jupiter: [8, 0, 10], Venus: [6, 0, 15], Saturn: [10, 0, 20] };

// Natural (नैसर्गिक) relationships, बृहत्पराशर होराशास्त्र.
const FRIENDS = {
  Sun: ["Moon", "Mars", "Jupiter"], Moon: ["Sun", "Mercury"], Mars: ["Sun", "Moon", "Jupiter"],
  Mercury: ["Sun", "Venus"], Jupiter: ["Sun", "Moon", "Mars"], Venus: ["Mercury", "Saturn"], Saturn: ["Mercury", "Venus"],
};
const ENEMIES = {
  Sun: ["Venus", "Saturn"], Moon: [], Mars: ["Mercury"], Mercury: ["Moon"],
  Jupiter: ["Mercury", "Venus"], Venus: ["Sun", "Moon"], Saturn: ["Sun", "Moon", "Mars"],
};
/** +1 friend, 0 neutral, -1 enemy: how `a` regards `b`. */
export const naturalRelation = (a, b) => (FRIENDS[a].includes(b) ? 1 : ENEMIES[a].includes(b) ? -1 : 0);

// Combustion orbs in degrees from the Sun; the second value applies when retrograde.
const COMBUST = { Moon: [12, 12], Mars: [17, 17], Mercury: [14, 12], Jupiter: [11, 11], Venus: [10, 8], Saturn: [15, 15] };

// Vimshottari order from Ketu, with years.
export const DASHA_ORDER = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
export const DASHA_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

// ---------------------------------------------------------------- time

/**
 * Minutes east of UTC for a Nepal wall clock. Asia/Kathmandu: local mean time
 * (+5:41:16) until 1920, +5:30 until the end of 1985, +5:45 from 1986-01-01.
 */
export function nepalOffsetMinutes(iso) {
  if (iso < "1920-01-01") return 341 + 16 / 60;
  return iso < "1986-01-01" ? 330 : 345;
}

/** The UTC instant of a wall-clock time "HH:MM" on `iso` at a place. */
export function birthInstant(iso, time, place) {
  const [year, month, day] = iso.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const offset = place.offsetMinutes ?? nepalOffsetMinutes(iso);
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - offset * 60000);
}

const localMidnight = (iso, place) => birthInstant(iso, "00:00", place);
const addDaysIso = (iso, days) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

// ---------------------------------------------------------------- positions

/** Mean lunar node (Rahu), tropical, Meeus (47.7). */
function meanNode(date) {
  const t = (Astronomy.MakeTime(date).tt) / 36525;
  return mod360(125.0445479 - 1934.1362891 * t + 0.0020754 * t * t + (t * t * t) / 467441 - (t * t * t * t) / 60616000);
}

function tropical(graha, date) {
  if (graha === "Rahu") return meanNode(date);
  if (graha === "Ketu") return mod360(meanNode(date) + 180);
  return tropicalLongitude(graha, date);
}

/** Tropical ascendant at a place, from apparent sidereal time and the true obliquity. */
function tropicalAscendant(date, place) {
  const time = Astronomy.MakeTime(date);
  const ramc = mod360(Astronomy.SiderealTime(time) * 15 + place.longitude) * RAD;
  const eps = Astronomy.e_tilt(time).tobl * RAD;
  const phi = place.latitude * RAD;
  const asc = Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) / RAD;
  return mod360(asc);
}

/** Sign (0..11), degree within it, nakshatra (0..26), pada (1..4) and navamsha sign for a sidereal longitude. */
export function placeOf(lon) {
  return {
    lon,
    sign: Math.floor(lon / 30),
    deg: lon % 30,
    nakshatra: Math.floor(lon / STAR),
    pada: Math.floor((lon % STAR) / PADA) + 1,
    navamsha: Math.floor(lon / (30 / 9)) % 12,
  };
}

const houseFrom = (sign, fromSign) => ((sign - fromSign + 12) % 12) + 1;

export function dignity(graha, sign, deg, signs) {
  if (graha === "Rahu" || graha === "Ketu") return null;
  if (EXALTATION[graha] === sign && deg < (EXALTATION_UNTIL[graha] ?? 30)) return "exalted";
  if ((EXALTATION[graha] + 6) % 12 === sign) return "debilitated";
  const [mtSign, from, to] = MOOLATRIKONA[graha];
  if (mtSign === sign && deg >= from && deg < to) return "moolatrikona";
  if (OWN[graha].includes(sign)) return "own";
  // Compound (पञ्चधा) relationship with the sign lord: natural + temporal.
  const lord = SIGN_LORD[sign];
  const natural = naturalRelation(graha, lord);
  const away = houseFrom(signs[lord], sign);
  const temporal = [2, 3, 4, 10, 11, 12].includes(away) ? 1 : -1;
  return ["great enemy", "enemy", "neutral", "friend", "great friend"][natural + temporal + 2];
}

// ---------------------------------------------------------------- ashtakavarga

// Benefic places counted from each contributor, in the order
// Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Lagna (बृहत्पराशर होराशास्त्र).
const AV = {
  Sun: [[1, 2, 4, 7, 8, 9, 10, 11], [3, 6, 10, 11], [1, 2, 4, 7, 8, 9, 10, 11], [3, 5, 6, 9, 10, 11, 12], [5, 6, 9, 11], [6, 7, 12], [1, 2, 4, 7, 8, 9, 10, 11], [3, 4, 6, 10, 11, 12]],
  Moon: [[3, 6, 7, 8, 10, 11], [1, 3, 6, 7, 10, 11], [2, 3, 5, 6, 9, 10, 11], [1, 3, 4, 5, 7, 8, 10, 11], [1, 4, 7, 8, 10, 11, 12], [3, 4, 5, 7, 9, 10, 11], [3, 5, 6, 11], [3, 6, 10, 11]],
  Mars: [[3, 5, 6, 10, 11], [3, 6, 11], [1, 2, 4, 7, 8, 10, 11], [3, 5, 6, 11], [6, 10, 11, 12], [6, 8, 11, 12], [1, 4, 7, 8, 9, 10, 11], [1, 3, 6, 10, 11]],
  Mercury: [[5, 6, 9, 11, 12], [2, 4, 6, 8, 10, 11], [1, 2, 4, 7, 8, 9, 10, 11], [1, 3, 5, 6, 9, 10, 11, 12], [6, 8, 11, 12], [1, 2, 3, 4, 5, 8, 9, 11], [1, 2, 4, 7, 8, 9, 10, 11], [1, 2, 4, 6, 8, 10, 11]],
  Jupiter: [[1, 2, 3, 4, 7, 8, 9, 10, 11], [2, 5, 7, 9, 11], [1, 2, 4, 7, 8, 10, 11], [1, 2, 4, 5, 6, 9, 10, 11], [1, 2, 3, 4, 7, 8, 10, 11], [2, 5, 6, 9, 10, 11], [3, 5, 6, 12], [1, 2, 4, 5, 6, 7, 9, 10, 11]],
  Venus: [[8, 11, 12], [1, 2, 3, 4, 5, 8, 9, 11, 12], [3, 5, 6, 9, 11, 12], [3, 5, 6, 9, 11], [5, 8, 9, 10, 11], [1, 2, 3, 4, 5, 8, 9, 10, 11], [3, 4, 5, 8, 9, 10, 11], [1, 2, 3, 4, 5, 8, 9, 11]],
  Saturn: [[1, 2, 4, 7, 8, 10, 11], [3, 6, 11], [3, 5, 6, 10, 11, 12], [6, 8, 9, 10, 11, 12], [5, 6, 11, 12], [6, 11, 12], [3, 5, 6, 11], [1, 3, 4, 6, 10, 11]],
};

/** Bhinnashtakavarga per planet and the sarvashtakavarga, indexed by sign (Aries = 0). */
export function ashtakavarga(signs, lagnaSign) {
  const refs = [...SEVEN.map((g) => signs[g]), lagnaSign];
  const bav = {};
  for (const g of SEVEN) {
    const row = new Array(12).fill(0);
    AV[g].forEach((places, i) => places.forEach((h) => { row[(refs[i] + h - 1) % 12] += 1; }));
    bav[g] = row;
  }
  const sav = Array.from({ length: 12 }, (_, s) => SEVEN.reduce((sum, g) => sum + bav[g][s], 0));
  return { bav, sav };
}

// ---------------------------------------------------------------- dasha

const addYears = (date, years) => new Date(date.getTime() + years * YEAR_DAYS * DAY_MS);
const isoOf = (date) => date.toISOString().slice(0, 10);

/** Vimshottari mahadashas (with antardashas) from the Moon's sidereal longitude, for 120 years. */
export function vimshottari(moonLon, birth) {
  const star = Math.floor(moonLon / STAR);
  const first = star % 9;
  const elapsed = (moonLon % STAR) / STAR;
  const lord = DASHA_ORDER[first];
  let start = addYears(birth, -elapsed * DASHA_YEARS[lord]);
  const mahadashas = [];
  for (let i = 0; i < 9; i++) {
    const maha = DASHA_ORDER[(first + i) % 9];
    const end = addYears(start, DASHA_YEARS[maha]);
    const antardashas = [];
    let a = start;
    for (let j = 0; j < 9; j++) {
      const antar = DASHA_ORDER[(first + i + j) % 9];
      const aEnd = addYears(a, (DASHA_YEARS[maha] * DASHA_YEARS[antar]) / 120);
      antardashas.push({ lord: antar, start: isoOf(a), end: isoOf(aEnd) });
      a = aEnd;
    }
    mahadashas.push({ lord: maha, start: isoOf(start), end: isoOf(end), antardashas });
    start = end;
  }
  return { balance: { lord, years: (1 - elapsed) * DASHA_YEARS[lord] }, mahadashas };
}

/** The mahadasha and antardasha running on a date "YYYY-MM-DD", or null. */
export function runningDasha(dasha, iso) {
  const maha = dasha.mahadashas.find((m) => m.start <= iso && iso < m.end);
  if (!maha) return null;
  return { maha, antar: maha.antardashas.find((a) => a.start <= iso && iso < a.end) };
}

// ---------------------------------------------------------------- birth panchanga

/**
 * The panchanga of a birth. The Hindu day runs from sunrise to sunrise, so a
 * birth before sunrise belongs to the previous day's वार and गते, and घडी/पला
 * are counted from that day's sunrise (1 घडी = 24 minutes, 1 पला = 24 seconds).
 */
function birthPanchanga(iso, at, place, bsDate) {
  let day = iso;
  let { sunrise } = sunTimesAt(place, localMidnight(day, place));
  if (at < sunrise) {
    day = addDaysIso(iso, -1);
    ({ sunrise } = sunTimesAt(place, localMidnight(day, place)));
  }
  const palas = Math.floor((at - sunrise) / 24000);
  const [y, m, d] = day.split("-").map(Number);
  const t = tithi(at);
  const bs = bsDate ? bsDate(day) : null;
  return {
    day,
    beforeSunrise: day !== iso,
    bs,
    vara: VARA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()],
    sunrise,
    ghati: Math.floor(palas / 60),
    pala: palas % 60,
    paksha: t.index < 15 ? "शुक्ल" : "कृष्ण",
    tithi: t.name.split(" ").slice(1).join(" "), // angas.tithi() prefixes the paksha
    tithiIndex: t.index,
    nakshatra: nakshatra(at).name,
    yoga: yoga(at).name,
    karana: karana(at).name,
  };
}

/**
 * शाके (Shalivahana) year. It is BS − 135 for most of the year, but the Shaka
 * year turns at चैत्र शुक्ल प्रतिपदा, the new moon that falls while the Sun is in
 * मीन (the BS month चैत्र), a few days or weeks before BS वैशाख १. A birth in
 * चैत्र after that new moon is already in the next Shaka year.
 */
export function shakaYear(bs, sunLon, moonLon) {
  if (bs.month !== 12) return bs.year - 135;
  const elongation = mod360(moonLon - sunLon);
  const daysSinceNewMoon = elongation / (360 / 29.530589);
  const sunAtNewMoon = mod360(sunLon - daysSinceNewMoon * 0.9856);
  return Math.floor(sunAtNewMoon / 30) === 11 ? bs.year - 134 : bs.year - 135;
}

// ---------------------------------------------------------------- the chart

/**
 * A birth chart.
 *   date   "YYYY-MM-DD" (AD civil date at the place)
 *   time   "HH:MM" wall clock, or null when unknown (then no lagna: houses are
 *          counted from the Moon's sign and the time-dependent parts are omitted)
 *   place  { name, latitude, longitude, offsetMinutes? } — offset defaults to Nepal's history
 *   options.bsDate  a converter from bs-core.mjs, for the BS date
 *   options.namakshar  the table from rashifal_templates.json
 *   options.readAt  for an unknown time, the "HH:MM" the planets are read at
 *          (default 12:00); dayCharts() uses it to read the rest of the day
 */
export function kundali({ date, time, place }, { bsDate, namakshar, readAt = "12:00" } = {}) {
  const timeKnown = Boolean(time);
  const at = birthInstant(date, timeKnown ? time : readAt, place);
  const ay = ayanamsa(at);
  const sidereal = (lon) => mod360(lon - ay);

  const planets = {};
  for (const g of GRAHAS) {
    const lon = sidereal(tropical(g, at));
    const ahead = tropical(g, new Date(at.getTime() + DAY_MS / 2));
    const behind = tropical(g, new Date(at.getTime() - DAY_MS / 2));
    const speed = ((ahead - behind + 540) % 360) - 180;
    planets[g] = { ...placeOf(lon), speed, retrograde: g !== "Rahu" && g !== "Ketu" && speed < 0 };
  }
  const signs = Object.fromEntries(GRAHAS.map((g) => [g, planets[g].sign]));

  const lagna = timeKnown ? placeOf(sidereal(tropicalAscendant(at, place))) : null;
  const fromSign = lagna ? lagna.sign : planets.Moon.sign;
  const sunLon = planets.Sun.lon;
  for (const g of GRAHAS) {
    const p = planets[g];
    p.house = houseFrom(p.sign, fromSign);
    p.dignity = dignity(g, p.sign, p.deg, signs);
    p.nakshatraLord = DASHA_ORDER[p.nakshatra % 9];
    const orb = COMBUST[g];
    const gap = Math.abs(((p.lon - sunLon + 540) % 360) - 180);
    p.combust = Boolean(orb) && gap < orb[p.retrograde ? 1 : 0];
  }

  const moon = planets.Moon;
  const syllables = namakshar ? namakshar[RASHI[moon.sign]].split(" ") : null;
  const manglikFrom = (label, sign) => ({ label, house: houseFrom(planets.Mars.sign, sign) });
  const manglik = [
    ...(lagna ? [manglikFrom("लग्न", lagna.sign)] : []),
    manglikFrom("चन्द्र", moon.sign),
    manglikFrom("शुक्र", planets.Venus.sign),
  ].map((m) => ({ ...m, dosha: MANGLIK_HOUSES.includes(m.house) }));

  const panchanga = timeKnown ? birthPanchanga(date, at, place, bsDate) : null;
  // With no birth time the civil date stands for the day.
  const bs = panchanga ? panchanga.bs : bsDate ? bsDate(date) : null;

  return {
    input: { date, time: timeKnown ? time : null, place },
    readAt: timeKnown ? time : readAt,
    utc: at.toISOString(),
    ayanamsa: ay,
    timeKnown,
    lagna,
    planets,
    signs,
    houseSigns: Array.from({ length: 12 }, (_, i) => (fromSign + i) % 12),
    panchanga,
    bs,
    shaka: bs ? shakaYear(bs, planets.Sun.lon, moon.lon) : null,
    moonRashi: RASHI[moon.sign],
    namakshar: syllables ? syllables[Math.floor(moon.deg / (30 / 9))] : null,
    ashtakavarga: lagna ? ashtakavarga(signs, lagna.sign) : null,
    dasha: vimshottari(moon.lon, at),
    manglik: { positions: manglik, fromLagna: lagna ? manglik[0].dosha : null },
  };
}

// Houses from the lagna, Moon or Venus in which मङ्गल gives मङ्गल दोष.
const MANGLIK_HOUSES = [1, 2, 4, 7, 8, 12];
const unique = (xs) => [...new Set(xs)];

// Every hour of a civil day, and 23:59. The fastest of these bodies, the Moon,
// needs about 20 hours to cross a नक्षत्र, so nothing is skipped.
const DAY_TIMES = [...Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`), "23:59"];

/** For each sample time of a civil day at a birthplace: the instant and the bodies' sidereal places. */
function daySamples(date, place, bodies) {
  return DAY_TIMES.map((hm) => {
    const t = birthInstant(date, hm, place);
    return { t, ...Object.fromEntries(bodies.map((b) => [b, placeOf(mod360(tropical(b, t) - ayanamsa(t)))])) };
  });
}

/** The Moon's place, with its instant, every hour of a civil day at a birthplace, and at 23:59. */
function dayMoonSamples(date, place) {
  return daySamples(date, place, ["Moon"]).map((s) => ({ t: s.t, ...s.Moon }));
}

/**
 * The दशा of a chart, and how far it can be trusted. With a known birth time it
 * is the chart's own. Without one the chart counts the दशा from the Moon at
 * 12:00, so this tries every hour of the day: which दशा could have been
 * running at birth and on `iso`, and how many years the noon dates can move
 * while the Moon stays in the same नक्षत्र.
 *   { atBirth: [lord…], maha: [lord…], antar: [lord…], shiftYears }
 */
export function untimedDasha(chart, iso) {
  const noon = chart.dasha;
  const runs = chart.timeKnown ? [noon]
    : dayMoonSamples(chart.input.date, chart.input.place).map((m) => vimshottari(m.lon, m.t));
  const now = runs.map((d) => runningDasha(d, iso));
  const first = noon.mahadashas[0];
  const shifts = runs.filter((d) => d.mahadashas[0].lord === first.lord)
    .map((d) => Math.abs(Date.parse(d.mahadashas[0].end) - Date.parse(first.end)));
  return {
    atBirth: unique(runs.map((d) => d.mahadashas[0].lord)),
    maha: unique(now.map((r) => r?.maha.lord).filter(Boolean)),
    antar: unique(now.map((r) => r?.antar?.lord).filter(Boolean)),
    shiftYears: Math.max(0, ...shifts) / (365.25 * DAY_MS),
  };
}

/**
 * मङ्गल दोष as the page reads it: from the lagna when the birth time is known,
 * otherwise from the Moon. Without a time, मङ्गल, the Moon and शुक्र are
 * checked every hour of the day. `from` lists each reference point with every
 * house मङ्गल could be in from it, and dosha: true, false, or null when the
 * houses disagree. The verdict is null when it cannot be told.
 *   { verdict, from: [{ label, houses: [n…], dosha }] }
 */
export function manglikStatus(chart) {
  if (chart.timeKnown) {
    return { verdict: chart.manglik.fromLagna, from: chart.manglik.positions.map(({ label, house, dosha }) => ({ label, houses: [house], dosha })) };
  }
  const samples = daySamples(chart.input.date, chart.input.place, ["Mars", "Moon", "Venus"]);
  const reading = (label, ref) => {
    const houses = unique(samples.map((s) => houseFrom(s.Mars.sign, s[ref].sign)));
    const doshas = unique(houses.map((h) => MANGLIK_HOUSES.includes(h)));
    return { label, houses, dosha: doshas.length === 1 ? doshas[0] : null };
  };
  const from = [reading("चन्द्र", "Moon"), reading("शुक्र", "Venus")];
  return { verdict: from[0].dosha, from };
}

// ---------------------------------------------------------------- the day, without a time

const hhmm = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const SAMPLE_MINUTES = [...Array.from({ length: 24 }, (_, h) => h * 60), 1439];
const dayCache = new WeakMap();

/** An untimed chart read at a minute of its day (0..1439), cached per chart. */
function chartAtMinute(chart, minute) {
  if (!dayCache.has(chart)) dayCache.set(chart, new Map());
  const charts = dayCache.get(chart);
  if (!charts.has(minute)) charts.set(minute, kundali({ ...chart.input, time: null }, { readAt: hhmm(minute) }));
  return charts.get(minute);
}

/**
 * The chart at every hour of its day and at 23:59, for reading what a birth
 * time would change: [{ time: "HH:MM", chart }]. A chart with a known time is
 * its own only reading. The fastest body, the Moon, needs about 20 hours to
 * cross a नक्षत्र and two days to cross a राशि, so the hours see every sign,
 * नक्षत्र and house a planet had that day.
 */
export function dayCharts(chart) {
  if (chart.timeKnown) return [{ time: chart.input.time, chart }];
  return SAMPLE_MINUTES.map((m) => ({ time: hhmm(m), chart: chartAtMinute(chart, m) }));
}

/**
 * What `read(chart)` gives across the day of an untimed chart, as segments:
 * [{ from, until, value }], where from/until are "HH:MM" (until exclusive) and
 * null at the start and end of the day. Each change is found to the minute,
 * or with `toMinute: false` placed at the first hour that shows it, which
 * reads far fewer charts for a caller that does not show the times. Values
 * are compared as JSON. A chart with a known time gives one segment with from
 * and until null. A change that comes and goes within one hour can be
 * missed; the readings that use this depend on signs and houses, which do not.
 */
export function dayReadings(chart, read, { toMinute = true } = {}) {
  if (chart.timeKnown) return [{ from: null, until: null, value: read(chart) }];
  const values = new Map();
  const valueAt = (m) => {
    if (!values.has(m)) {
      const value = read(chartAtMinute(chart, m));
      values.set(m, { value, key: JSON.stringify(value) });
    }
    return values.get(m);
  };
  const segments = [{ from: null, until: null, value: valueAt(0).value }];
  let cur = 0;
  for (const next of SAMPLE_MINUTES.slice(1)) {
    while (valueAt(cur).key !== valueAt(next).key) {
      // The first minute after `cur` that reads differently.
      let lo = cur, hi = next;
      while (toMinute && hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (valueAt(mid).key === valueAt(lo).key) lo = mid; else hi = mid;
      }
      segments.at(-1).until = hhmm(hi);
      segments.push({ from: hhmm(hi), until: null, value: valueAt(hi).value });
      cur = hi;
    }
    cur = next;
  }
  return segments;
}

/**
 * When the birth time is unknown: which नक्षत्र and राशि did the Moon pass
 * through during that civil day? A नक्षत्र lasts at least about 20 hours, so
 * hourly samples (and 23:59) see every one, including one that begins and
 * ends inside the day (नक्षत्र क्षय). Names are in the order they occur.
 */
export function dayMoonRange(date, place) {
  const seen = dayMoonSamples(date, place);
  return {
    nakshatra: [...new Set(seen.map((e) => NAKSHATRA[e.nakshatra]))],
    rashi: [...new Set(seen.map((e) => RASHI[e.sign]))],
  };
}

// ---------------------------------------------------------------- गुण मिलन (अष्टकूट)

// Varna by Moon sign: 3 ब्राह्मण, 2 क्षत्रिय, 1 वैश्य, 0 शूद्र.
const VARNA = [2, 1, 0, 3, 2, 1, 0, 3, 2, 1, 0, 3];
export const VARNA_NAME = ["शूद्र", "वैश्य", "क्षत्रिय", "ब्राह्मण"];
// Vashya groups: 0 चतुष्पद, 1 मानव, 2 जलचर, 3 वनचर, 4 कीट. Sagittarius and
// Capricorn are split at 15°.
export const VASHYA_NAME = ["चतुष्पद", "मानव", "जलचर", "वनचर", "कीट"];
function vashyaGroup(lon) {
  const sign = Math.floor(lon / 30);
  const firstHalf = lon % 30 < 15;
  if (sign === 8) return firstHalf ? 1 : 0;
  if (sign === 9) return firstHalf ? 0 : 2;
  return [0, 0, 1, 2, 3, 1, 1, 4, 1, 0, 1, 2][sign];
}
// Rows: the groom's group, columns: the bride's.
const VASHYA = [
  [2, 1, 1, 0.5, 1],
  [1, 2, 0.5, 0, 1],
  [1, 0.5, 2, 1, 1],
  [0, 0, 1, 2, 0],
  [1, 1, 1, 0, 2],
];
export const YONI_NAME = ["अश्व", "गज", "मेष", "सर्प", "श्वान", "मार्जार", "मूषक", "गौ", "महिष", "व्याघ्र", "मृग", "वानर", "नकुल", "सिंह"];
const YONI_OF = [0, 1, 2, 3, 3, 4, 5, 2, 5, 6, 6, 7, 8, 9, 8, 9, 10, 10, 4, 11, 12, 11, 13, 0, 13, 7, 1];
const YONI = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 3, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1],
  [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4],
];
export const GANA_NAME = ["देव", "मनुष्य", "राक्षस"];
const GANA_OF = [0, 1, 2, 1, 0, 1, 0, 0, 2, 2, 1, 1, 0, 2, 0, 2, 0, 2, 2, 1, 1, 0, 2, 2, 1, 1, 0];
// Rows: the groom's gana, columns: the bride's.
const GANA = [[6, 6, 0], [5, 6, 0], [1, 0, 6]];
export const NADI_NAME = ["आदि", "मध्य", "अन्त्य"];
const nadiOf = (star) => [0, 1, 2, 2, 1, 0][star % 6];

function maitriScore(a, b) {
  if (a === b) return 5;
  const pair = [naturalRelation(a, b), naturalRelation(b, a)].sort((x, y) => y - x).join(",");
  return { "1,1": 5, "1,0": 4, "0,0": 3, "1,-1": 1, "0,-1": 0.5, "-1,-1": 0 }[pair];
}

/** Ashtakoota between two charts; `groom` and `bride` are kundali() results. */
export function gunMilan(groom, bride) {
  const g = groom.planets.Moon;
  const b = bride.planets.Moon;
  const tara = (from, to) => (((to - from + 27) % 27) + 1) % 9;
  const taraGood = (r) => ![3, 5, 7].includes(r);
  const fromBride = tara(b.nakshatra, g.nakshatra);
  const fromGroom = tara(g.nakshatra, b.nakshatra);
  const gb = houseFrom(b.sign, g.sign);
  const bg = houseFrom(g.sign, b.sign);
  const badBhakoot = [[2, 12], [12, 2], [5, 9], [9, 5], [6, 8], [8, 6]].some(([x, y]) => x === gb && y === bg);
  const lordG = SIGN_LORD[g.sign];
  const lordB = SIGN_LORD[b.sign];
  const kootas = [
    { koota: "वर्ण", max: 1, score: VARNA[g.sign] >= VARNA[b.sign] ? 1 : 0, groom: VARNA_NAME[VARNA[g.sign]], bride: VARNA_NAME[VARNA[b.sign]] },
    { koota: "वश्य", max: 2, score: VASHYA[vashyaGroup(g.lon)][vashyaGroup(b.lon)], groom: VASHYA_NAME[vashyaGroup(g.lon)], bride: VASHYA_NAME[vashyaGroup(b.lon)] },
    { koota: "तारा", max: 3, score: (taraGood(fromBride) ? 1.5 : 0) + (taraGood(fromGroom) ? 1.5 : 0), groom: NAKSHATRA[g.nakshatra], bride: NAKSHATRA[b.nakshatra] },
    { koota: "योनि", max: 4, score: YONI[YONI_OF[g.nakshatra]][YONI_OF[b.nakshatra]], groom: YONI_NAME[YONI_OF[g.nakshatra]], bride: YONI_NAME[YONI_OF[b.nakshatra]] },
    { koota: "ग्रह मैत्री", max: 5, score: maitriScore(lordG, lordB), groom: GRAHA_NAME[lordG], bride: GRAHA_NAME[lordB] },
    { koota: "गण", max: 6, score: GANA[GANA_OF[g.nakshatra]][GANA_OF[b.nakshatra]], groom: GANA_NAME[GANA_OF[g.nakshatra]], bride: GANA_NAME[GANA_OF[b.nakshatra]] },
    { koota: "भकुट", max: 7, score: badBhakoot ? 0 : 7, groom: RASHI[g.sign], bride: RASHI[b.sign], apart: [gb, bg] },
    { koota: "नाडी", max: 8, score: nadiOf(g.nakshatra) === nadiOf(b.nakshatra) ? 0 : 8, groom: NADI_NAME[nadiOf(g.nakshatra)], bride: NADI_NAME[nadiOf(b.nakshatra)] },
  ];
  return { kootas, total: kootas.reduce((sum, k) => sum + k.score, 0), max: 36 };
}

/**
 * The lowest and highest गुण a pair can have when a birth time is unknown.
 * The scores depend only on each Moon's नक्षत्र, राशि and वश्य group, so every
 * distinct Moon of an untimed person's day is tried against the other's.
 * With both times known, min equals max.
 */
export function gunMilanRange(groom, bride) {
  const moons = (chart) => {
    if (chart.timeKnown) return [chart.planets.Moon];
    const distinct = new Map();
    for (const m of dayMoonSamples(chart.input.date, chart.input.place)) distinct.set(`${m.nakshatra}/${m.sign}/${vashyaGroup(m.lon)}`, m);
    return [...distinct.values()];
  };
  const totals = [];
  for (const g of moons(groom)) for (const b of moons(bride)) totals.push(gunMilan({ planets: { Moon: g } }, { planets: { Moon: b } }).total);
  return { min: Math.min(...totals), max: Math.max(...totals) };
}
