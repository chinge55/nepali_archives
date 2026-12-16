// areas.mjs — जीवनका पक्ष (life areas) and notable योग, read from a kundali() chart.
//
// Each area is a house (भाव) with its natural significator (कारक). Its reading
// adds up a few classical, checkable factors, each kept as a reason the page
// shows (rules: horoscope/kundali.md):
//   - where the house lord sits (केन्द्र/त्रिकोण good, दुःस्थान 6/8/12 weak)
//     and its condition (उच्च/स्वराशि … नीच, अस्त)
//   - planets in the house: benefics help; malefics hinder except in the
//     उपचय houses 3, 6, 10, 11, where they are counted as help
//   - बृहस्पति's aspect helps; शनि's aspect hinders (not in उपचय houses)
//   - the house's sarvashtakavarga points against the average of 28
//   - the significator's condition and house
// No area for आयु (8th house) or health: the page is cultural information.

import { devanagari as dv } from "./bs-core.mjs";
import { dayReadings, GRAHA_NAME, RASHI, SIGN_LORD } from "./kundali.mjs";

export const AREAS = [
  { id: "self", name: "स्वभाव र व्यक्तित्व", house: 1, karaka: ["Sun"], about: "आफ्नो स्वभाव, आत्मविश्वास र जीवनप्रतिको दृष्टि" },
  { id: "wealth", name: "धन र परिवार", house: 2, karaka: ["Jupiter"], about: "बचत, बोली र कुटुम्ब" },
  { id: "courage", name: "साहस र भाइबहिनी", house: 3, karaka: ["Mars"], about: "मेहनत, आँट, सञ्चार र भाइबहिनी" },
  { id: "home", name: "घर, आमा र मनको शान्ति", house: 4, karaka: ["Moon"], about: "घरजग्गा, आमा, सवारी र मनको सुख" },
  { id: "learning", name: "विद्या र बुद्धि", house: 5, karaka: ["Mercury"], about: "पढाइ, सिर्जना र निर्णय गर्ने बुद्धि" },
  { id: "children", name: "सन्तान", house: 5, karaka: ["Jupiter"], about: "सन्तान र तिनीसँगको सम्बन्ध" },
  { id: "service", name: "जागिर, प्रतिस्पर्धा र ऋण", house: 6, karaka: ["Saturn"], about: "दैनिक काम, प्रतिस्पर्धा जित्ने क्षमता र ऋण" },
  { id: "marriage", name: "विवाह र साझेदारी", house: 7, karaka: ["Venus"], about: "जीवनसाथी, व्यापारिक साझेदारी र सम्बन्ध" },
  { id: "fortune", name: "भाग्य, धर्म र बुबा", house: 9, karaka: ["Jupiter", "Sun"], about: "भाग्य, गुरु, धर्म, लामो यात्रा र बुबा" },
  { id: "career", name: "पेसा र प्रतिष्ठा", house: 10, karaka: ["Sun", "Saturn"], about: "कर्म, पद, नाम र समाजमा स्थान" },
  { id: "gains", name: "आम्दानी र मित्र", house: 11, karaka: ["Jupiter"], about: "लाभ, इच्छापूर्ति, मित्र र दाजुदिदी" },
  { id: "abroad", name: "खर्च, विदेश र अध्यात्म", house: 12, karaka: ["Saturn", "Ketu"], about: "खर्च, बसाइँ, विदेश, एकान्त र मोक्ष" },
];

export const BHAVA_NAME = ["तनु", "धन", "सहज", "सुख", "सुत", "रिपु", "जाया", "आयु", "भाग्य", "कर्म", "लाभ", "व्यय"];
export const ORDINAL = ["पहिलो", "दोस्रो", "तेस्रो", "चौथो", "पाँचौँ", "छैटौँ", "सातौँ", "आठौँ", "नवौँ", "दसौँ", "एघारौँ", "बाह्रौँ"];
const IN_SIGN = {
  exalted: "उच्च राशिमा", debilitated: "नीच राशिमा", moolatrikona: "मूलत्रिकोणमा", own: "आफ्नै राशिमा",
  "great friend": "अधिमित्रको राशिमा", friend: "मित्रको राशिमा", neutral: "समको राशिमा",
  enemy: "शत्रुको राशिमा", "great enemy": "अधिशत्रुको राशिमा",
};
const DIGNITY_EFFECT = { cancelled: 0, exalted: 2, moolatrikona: 2, own: 2, "great friend": 1, friend: 1, neutral: 0, enemy: -1, "great enemy": -1, debilitated: -2 };
const KENDRA = [1, 4, 7, 10];
const TRIKONA = [1, 5, 9];
const DUSTHANA = [6, 8, 12];
const UPACHAYA = [3, 6, 10, 11];
// Houses counted from a planet's own house that it aspects (1 = its own house).
const ASPECTS = { Mars: [4, 7, 8], Jupiter: [5, 7, 9], Saturn: [3, 7, 10], Sun: [7], Moon: [7], Mercury: [7], Venus: [7] };
const SEVEN = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

const houseFrom = (sign, fromSign) => ((sign - fromSign + 12) % 12) + 1;
const at = (base, n) => ((base + n - 2) % 12) + 1; // the house n counted from `base`

/** Natural benefics: बृहस्पति, शुक्र, बुध, and a waxing चन्द्र. */
export function isBenefic(chart, graha) {
  if (graha === "Moon") return ((chart.planets.Moon.lon - chart.planets.Sun.lon + 360) % 360) < 180;
  return ["Jupiter", "Venus", "Mercury"].includes(graha);
}

function placeWord(h) {
  if (h === 1) return "लग्न";
  if (KENDRA.includes(h)) return "केन्द्र";
  if (TRIKONA.includes(h)) return "त्रिकोण";
  if (DUSTHANA.includes(h)) return "दुःस्थान";
  if (h === 2 || h === 11) return "धन वा लाभ भाव";
  return "उपचय भाव";
}

/**
 * नीचभङ्ग: a debilitated planet whose sign lord, or the lord of its exaltation
 * sign, stands in a केन्द्र from the lagna or the Moon. Returns that helper, or null.
 */
export function neechaBhanga(chart, g) {
  const P = chart.planets;
  if (P[g].dignity !== "debilitated") return null;
  // बुध is नीच in मीन and उच्च in कन्या, its own sign: it cannot cancel itself.
  const helpers = [SIGN_LORD[P[g].sign], SIGN_LORD[(P[g].sign + 6) % 12]].filter((x) => x !== g);
  // Counted from the Moon, the Moon itself is always in the first house, so
  // when the Moon is the helper only its place from the lagna counts.
  const fromMoon = (x) => x !== "Moon" && KENDRA.includes(houseFrom(P[x].sign, P.Moon.sign));
  const inKendra = (x) => fromMoon(x) || Boolean(chart.lagna && KENDRA.includes(P[x].house));
  return helpers.find(inKendra) ?? null;
}

const conditionOf = (chart, g) => (neechaBhanga(chart, g) ? "cancelled" : chart.planets[g].dignity);

/** The twelve readings: { id, name, about, house, score, band, reasons: [{ effect, text }] }. */
export function lifeAreas(chart) {
  const firstSign = chart.lagna ? chart.lagna.sign : chart.planets.Moon.sign;
  const sav = chart.ashtakavarga?.sav;
  return AREAS.map((area) => {
    const reasons = [];
    const add = (effect, text) => { if (effect) reasons.push({ effect, text }); };
    const h = area.house;
    const sign = (firstSign + h - 1) % 12;
    const bhava = `${BHAVA_NAME[h - 1]} (${ORDINAL[h - 1]}) भाव`;

    // 1. The house lord.
    const lord = SIGN_LORD[sign];
    const lp = chart.planets[lord];
    const lordName = GRAHA_NAME[lord];
    if (lp.house === h) add(2, `${bhava}को स्वामी ${lordName} आफ्नै भावमा छ।`);
    else if (DUSTHANA.includes(lp.house)) {
      // A दुःस्थान lord in a दुःस्थान is the classical विपरीत case: not a weakness.
      if (!DUSTHANA.includes(h)) add(-2, `${bhava}को स्वामी ${lordName} ${ORDINAL[lp.house - 1]} भावमा (दुःस्थान) छ।`);
    } else if (KENDRA.includes(lp.house) || TRIKONA.includes(lp.house)) add(2, `${bhava}को स्वामी ${lordName} ${ORDINAL[lp.house - 1]} भावमा (${placeWord(lp.house)}) छ।`);
    else if (lp.house === 2 || lp.house === 11) add(1, `${bhava}को स्वामी ${lordName} ${ORDINAL[lp.house - 1]} भावमा (${placeWord(lp.house)}) छ।`);
    // A lord in its own house is in its own sign: that is already counted above.
    const lordCondition = conditionOf(chart, lord);
    if (lp.house !== h) {
      const effect = DIGNITY_EFFECT[lordCondition] ?? 0;
      // Say so when the debilitation is cancelled, though it scores nothing.
      if (lordCondition === "cancelled") reasons.push({ effect, text: `स्वामी ${lordName} नीच राशि (${RASHI[lp.sign]}) मा छ, तर नीचभङ्ग भएकाले त्यो दोष हटेको मानिन्छ।` });
      else add(effect, `स्वामी ${lordName} ${IN_SIGN[lordCondition]} (${RASHI[lp.sign]}) छ।`);
    }
    if (lp.combust) add(-1, `स्वामी ${lordName} सूर्यको नजिक अस्त छ।`);

    // 2. Planets in the house.
    let helped = 0;
    for (const g of [...SEVEN, "Rahu", "Ketu"]) {
      if (g === lord || chart.planets[g].house !== h) continue;
      if (isBenefic(chart, g)) { if (helped++ < 2) add(1, `शुभ ग्रह ${GRAHA_NAME[g]} यही भावमा छ।`); }
      else if (UPACHAYA.includes(h)) add(1, `${GRAHA_NAME[g]} उपचय भावमा छ; यहाँ पाप ग्रहलाई बल मानिन्छ।`);
      else add(-1, `पाप ग्रह ${GRAHA_NAME[g]} यही भावमा छ।`);
    }

    // 3. Aspects of बृहस्पति and शनि.
    const aspects = (g) => chart.planets[g].house !== h && ASPECTS[g].some((n) => at(chart.planets[g].house, n) === h);
    if (aspects("Jupiter")) add(1, "बृहस्पतिको दृष्टि यस भावमा परेको छ।");
    if (aspects("Saturn") && !UPACHAYA.includes(h)) add(-1, "शनिको दृष्टि यस भावमा परेको छ।");

    // 4. Sarvashtakavarga points.
    if (sav) {
      const pts = sav[sign];
      const effect = pts >= 32 ? 2 : pts >= 29 ? 1 : pts <= 22 ? -2 : pts <= 25 ? -1 : 0;
      add(effect, `यस भावमा अष्टकवर्गका ${dv(pts)} बिन्दु छन् (औसत २८)।`);
    }

    // 5. The significator.
    for (const k of area.karaka) {
      const kp = chart.planets[k];
      if (k === lord) continue;
      const kName = GRAHA_NAME[k];
      if (kp.dignity === "exalted" || kp.dignity === "own" || kp.dignity === "moolatrikona") add(1, `कारक ग्रह ${kName} ${IN_SIGN[kp.dignity]} छ।`);
      else if (conditionOf(chart, k) === "debilitated") add(-1, `कारक ग्रह ${kName} नीच राशिमा छ।`);
      if (DUSTHANA.includes(kp.house) && !DUSTHANA.includes(h)) add(-1, `कारक ग्रह ${kName} ${ORDINAL[kp.house - 1]} भावमा (दुःस्थान) छ।`);
    }

    const score = reasons.reduce((sum, r) => sum + r.effect, 0);
    const band = score >= 3 ? "strong" : score <= -2 ? "attention" : "mixed";
    reasons.sort((a, b) => b.effect - a.effect);
    return { id: area.id, name: area.name, about: area.about, house: h, score, band, reasons };
  });
}

export const BAND_NAME = { strong: "बलियो", mixed: "मिश्रित", attention: "ध्यान दिनुपर्ने" };

/**
 * The life areas as the whole day of an untimed birth allows. Without a time
 * the houses count from the Moon's sign, which can change during the day, so
 * each area lists its readings in order: [{ from, until, band, reasons }]
 * (see dayReadings for from/until and `options`). `band` is the area's band
 * when every reading agrees, else null. With a known time each area has one
 * reading.
 */
export function lifeAreasOfDay(chart, options) {
  const segments = dayReadings(chart, lifeAreas, options);
  return AREAS.map((area, i) => {
    const readings = [];
    for (const { from, until, value } of segments) {
      const { band, reasons } = value[i];
      const last = readings.at(-1);
      if (last && last.band === band && JSON.stringify(last.reasons) === JSON.stringify(reasons)) last.until = until;
      else readings.push({ from, until, band, reasons });
    }
    const bands = [...new Set(readings.map((r) => r.band))];
    return { id: area.id, name: area.name, about: area.about, house: area.house, band: bands.length === 1 ? bands[0] : null, readings };
  });
}

/**
 * The योग of a chart across the day of an untimed birth: [{ name, planets,
 * text, when }], where `when` is null for a योग present all day, else the
 * parts of the day it is present in: [{ from, until }].
 */
export function yogasOfDay(chart) {
  const segments = dayReadings(chart, yogas);
  const found = new Map();
  for (const { from, until, value } of segments) {
    for (const y of value) {
      if (!found.has(y.name)) found.set(y.name, { ...y, when: [] });
      const when = found.get(y.name).when;
      if (when.length && when.at(-1).until === from) when.at(-1).until = until;
      else when.push({ from, until });
    }
  }
  return [...found.values()].map((y) => (y.when.length === 1 && y.when[0].from === null && y.when[0].until === null ? { ...y, when: null } : y));
}

/** Notable योग present in the chart: [{ name, planets, text }]. */
export function yogas(chart) {
  const out = [];
  const P = chart.planets;
  const fromMoon = (g) => houseFrom(P[g].sign, P.Moon.sign);
  if (KENDRA.includes(fromMoon("Jupiter"))) {
    out.push({ name: "गजकेसरी योग", planets: ["Jupiter", "Moon"], text: "बृहस्पति चन्द्रमाबाट केन्द्रमा छ। परम्परामा यसलाई बुद्धि, मान र सहयोग पाउने योग मानिन्छ।" });
  }
  if (P.Moon.sign === P.Mars.sign) {
    out.push({ name: "चन्द्र-मङ्गल योग", planets: ["Moon", "Mars"], text: "चन्द्र र मङ्गल एउटै राशिमा छन्। परम्परामा यसलाई कमाउने जाँगर र व्यावहारिक बुद्धिसँग जोडिन्छ।" });
  }
  if (chart.lagna) {
    const MAHAPURUSHA = { Mars: "रुचक", Mercury: "भद्र", Jupiter: "हंस", Venus: "मालव्य", Saturn: "शश" };
    for (const [g, name] of Object.entries(MAHAPURUSHA)) {
      if (KENDRA.includes(P[g].house) && ["exalted", "own", "moolatrikona"].includes(P[g].dignity)) {
        out.push({ name: `${name} योग`, planets: [g], text: `${GRAHA_NAME[g]} आफ्नै वा उच्च राशिमा भएर केन्द्रमा छ। यो पञ्च महापुरुष योगमध्ये एक हो।` });
      }
    }
    // विपरीत राजयोग: the lord of 6, 8 or 12 placed in 6, 8 or 12.
    const VIPARITA = { 6: "हर्ष", 8: "सरल", 12: "विमल" };
    for (const h of DUSTHANA) {
      const lord = SIGN_LORD[(chart.lagna.sign + h - 1) % 12];
      if (DUSTHANA.includes(P[lord].house)) {
        out.push({ name: `${VIPARITA[h]} (विपरीत राज) योग`, planets: [lord], text: `${ORDINAL[h - 1]} भावको स्वामी ${GRAHA_NAME[lord]} ${ORDINAL[P[lord].house - 1]} भावमा छ। परम्परामा कठिनाइबाट उठ्ने शक्ति मानिन्छ।` });
      }
    }
  }
  for (const g of SEVEN) {
    const helper = neechaBhanga(chart, g);
    if (helper) {
      out.push({ name: `${GRAHA_NAME[g]}को नीचभङ्ग`, planets: [g], text: `${GRAHA_NAME[g]} नीच राशिमा छ, तर ${GRAHA_NAME[helper]} केन्द्रमा भएकाले त्यो दोष हट्छ भनिन्छ।` });
    }
  }
  return out;
}
