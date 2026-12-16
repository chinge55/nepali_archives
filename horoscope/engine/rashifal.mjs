// rashifal.mjs — the per-राशि daily state and template text.
//
// Counterpart of horoscope/pipeline/rashifal.py. The rules are unchanged:
//   1. चन्द्र गोचर house: the Moon counted from each राशि. Favourable in
//      1, 3, 6, 7, 10, 11; the 8th is चन्द्राष्टम (फलदीपिका अ.२६).
//   2. तिथि class: नन्दा/भद्रा/जया/रिक्ता/पूर्णा pentads; रिक्ता is cautioned.
//   3. योग class: the nine classically inauspicious yogas.
// Template text and the नामाक्षर table are read from the file the Python
// module also reads, so the two cannot drift.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { compute, nptStamp, RASHI } from "./panchanga.mjs";

const shared = JSON.parse(readFileSync(new URL("../rashifal_templates.json", import.meta.url), "utf8"));
const TEMPLATES = shared.templates;
const NAMAKSHAR = shared.namakshar;

const FAVORABLE_HOUSES = new Set([1, 3, 6, 7, 10, 11]);
const CHANDRASHTAMA_HOUSE = 8;
const TITHI_CLASS = ["नन्दा", "भद्रा", "जया", "रिक्ता", "पूर्णा"];
const INAUSPICIOUS_YOGAS = new Set(["विष्कम्भ", "अतिगण्ड", "शूल", "गण्ड", "व्याघात", "वज्र", "व्यतीपात", "परिघ", "वैधृति"]);

/** Deterministic choice from a pool, keyed by date, राशि and slot. */
function pick(pool, seed, salt) {
  const digest = createHash("sha256").update(`${seed}:${salt}`, "utf8").digest();
  return pool[digest[0] % pool.length];
}

function rating(house, tithiClass, yogaBad) {
  const score =
    (FAVORABLE_HOUSES.has(house) ? 2 : -1) +
    (house === CHANDRASHTAMA_HOUSE ? -3 : 0) +
    (tithiClass === "रिक्ता" ? -1 : 0) +
    (yogaBad ? -1 : 0);
  return score >= 2 ? "शुभ" : score <= -2 ? "सावधान" : "मध्यम";
}

/** The computed day plus the twelve readings. */
export function dayState(iso) {
  const panchanga = compute(iso);
  const tithiClass = TITHI_CLASS[(panchanga.tithi.index % 15) % 5];
  const yogaBad = INAUSPICIOUS_YOGAS.has(panchanga.yoga.name);
  const moon = panchanga.moon_rashi.index;

  const rashis = RASHI.map((name, i) => {
    const house = ((moon - i + 12) % 12) + 1; // the Moon counted from this राशि
    const chandrashtama = house === CHANDRASHTAMA_HOUSE;
    const valence = rating(house, tithiClass, yogaBad);
    const seed = `${iso}:${name}`;
    const pools = TEMPLATES[valence];
    const categories = Object.keys(pools.domains).sort();
    const first = pick(categories, seed, "c1");
    const second = pick(categories.filter((c) => c !== first), seed, "c2");
    const text = [
      pick(pools.opening, seed, "o"),
      pick(pools.domains[first], seed, "d1"),
      pick(pools.domains[second], seed, "d2"),
      pick(pools.caveat, seed, "cv"),
      pick(pools.advice, seed, "a"),
    ].join(" ");
    const place = chandrashtama ? "चन्द्राष्टम" : FAVORABLE_HOUSES.has(house) ? "शुभ स्थान" : "सामान्य स्थान";
    const rule = `चन्द्रमा ${name}बाट ${house}औँ स्थानमा — ${place} (फलदीपिका, अध्याय २६)`;
    return { rashi: name, namakshar: NAMAKSHAR[name], house, valence, chandrashtama, rule, text };
  });

  return {
    panchanga,
    tithiClass,
    yogaBad,
    chandrashtamaRashi: RASHI[(moon - 7 + 12) % 12],
    rashis,
  };
}

const exported = (a) => ({ name: a.name, ends: nptStamp(a.ends) });

/** One day in the shape the site renderer reads (same as export_month.py). */
export function exportDay(iso) {
  const state = dayState(iso);
  const p = state.panchanga;
  return {
    bs: p.bs,
    bs_str: p.bs_str,
    vara: p.vara,
    ad: p.ad,
    sunrise: p.sunrise,
    sunset: p.sunset,
    tithi: exported(p.tithi),
    nakshatra: exported(p.nakshatra),
    yoga: exported(p.yoga),
    karana: exported(p.karana),
    moon_rashi: exported(p.moon_rashi),
    tithi_class: state.tithiClass,
    chandrashtama_rashi: state.chandrashtamaRashi,
    rashis: state.rashis,
  };
}
