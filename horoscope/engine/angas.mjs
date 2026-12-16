// angas.mjs — the five limbs at any instant, and their names.
//
// Split out of panchanga.mjs so that it has no file access and also runs in
// the browser (the kundali page). panchanga.mjs re-exports everything here.

import { ayanamsa, mod360, moonLongitude, nptClock, sunLongitude } from "./sky.mjs";

export const TITHI = ["प्रतिपदा", "द्वितीया", "तृतीया", "चतुर्थी", "पञ्चमी", "षष्ठी", "सप्तमी", "अष्टमी", "नवमी",
  "दशमी", "एकादशी", "द्वादशी", "त्रयोदशी", "चतुर्दशी"];
export const NAKSHATRA = ["अश्विनी", "भरणी", "कृत्तिका", "रोहिणी", "मृगशिरा", "आर्द्रा", "पुनर्वसु", "पुष्य", "आश्लेषा",
  "मघा", "पूर्वाफाल्गुनी", "उत्तराफाल्गुनी", "हस्त", "चित्रा", "स्वाती", "विशाखा", "अनुराधा", "ज्येष्ठा", "मूल",
  "पूर्वाषाढा", "उत्तराषाढा", "श्रवण", "धनिष्ठा", "शतभिषा", "पूर्वभाद्रपदा", "उत्तरभाद्रपदा", "रेवती"];
export const YOGA = ["विष्कम्भ", "प्रीति", "आयुष्मान्", "सौभाग्य", "शोभन", "अतिगण्ड", "सुकर्मा", "धृति", "शूल", "गण्ड",
  "वृद्धि", "ध्रुव", "व्याघात", "हर्षण", "वज्र", "सिद्धि", "व्यतीपात", "वरीयान्", "परिघ", "शिव", "सिद्ध", "साध्य",
  "शुभ", "शुक्ल", "ब्रह्म", "इन्द्र", "वैधृति"];
export const KARANA_MOVABLE = ["बव", "बालव", "कौलव", "तैतिल", "गर", "वणिज", "विष्टि"];
export const KARANA_FIXED_END = ["शकुनि", "चतुष्पाद", "नाग"];
export const RASHI = ["मेष", "वृष", "मिथुन", "कर्कट", "सिंह", "कन्या", "तुला", "वृश्चिक", "धनु", "मकर", "कुम्भ", "मीन"];
/** Index 0 is Sunday. */
export const VARA = ["आइतबार", "सोमबार", "मङ्गलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार"];

const DAY_MS = 86400000;
const STAR = 360 / 27;

/** The rotating angle whose sectors define each anga, in degrees. */
function angle(kind, date) {
  const moon = moonLongitude(date);
  if (kind === "moon") return mod360(moon - ayanamsa(date));
  const sun = sunLongitude(date);
  if (kind === "tithi") return mod360(moon - sun); // does not depend on the ayanamsa
  if (kind === "yoga") return mod360(moon + sun - 2 * ayanamsa(date));
  throw new Error(`unknown angle ${kind}`);
}

/** When the anga current at `start` (a sector `width` degrees wide) ends. */
function findEnd(kind, width, start) {
  const target = mod360((Math.floor(angle(kind, start) / width) + 1) * width);
  const past = (days) => mod360(angle(kind, new Date(start.getTime() + days * DAY_MS)) - target) < 180;
  // A 30-degree Moon sign can last longer than 2.5 days near lunar apogee.
  const horizon = width === 30 ? 4 : 2.5;
  let lo = 0;
  let hi = 0.05;
  while (!past(hi)) {
    if (hi >= horizon) throw new Error("anga end not found");
    lo = hi;
    hi = Math.min(hi * 2, horizon);
  }
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (past(mid)) hi = mid;
    else lo = mid;
  }
  return new Date(start.getTime() + hi * DAY_MS);
}

const anga = (name, index, ends) => ({ name, index, ends });

export function tithi(at) {
  const index = Math.floor(angle("tithi", at) / 12); // 0..29
  const name = index === 14 ? "पूर्णिमा" : index === 29 ? "औंसी" : TITHI[index % 15];
  return anga(`${index < 15 ? "शुक्ल" : "कृष्ण"} ${name}`, index, findEnd("tithi", 12, at));
}

export function nakshatra(at) {
  const index = Math.floor(angle("moon", at) / STAR);
  return anga(NAKSHATRA[index], index, findEnd("moon", STAR, at));
}

export function yoga(at) {
  const index = Math.floor(angle("yoga", at) / STAR);
  return anga(YOGA[index], index, findEnd("yoga", STAR, at));
}

export function karana(at) {
  const half = Math.floor(angle("tithi", at) / 6); // 0..59
  const name = half === 0 ? "किंस्तुघ्न" : half >= 57 ? KARANA_FIXED_END[half - 57] : KARANA_MOVABLE[(half - 1) % 7];
  return anga(name, half, findEnd("tithi", 6, at));
}

export function moonRashi(at) {
  const index = Math.floor(angle("moon", at) / 30);
  return anga(RASHI[index], index, findEnd("moon", 30, at));
}

/** "YYYY-MM-DDTHH:MM" in Nepal Time, truncated to the minute. */
export function nptStamp(date) {
  const clock = nptClock(date);
  return `${clock.date}T${clock.time}`;
}
