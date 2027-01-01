// /kundali/ — चिना लेख्ने साधन. Everything is computed in the browser by
// horoscope/engine/kundali.mjs; nothing leaves the device unless the reader
// presses an explanation button (explain.js), which says what it sends.

import { bsCalendar, devanagari as dv } from "./engine/bs-core.mjs";
import { nepalOffsetMinutes, summerTime, zoneOffsetMinutes } from "./engine/clock.mjs";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const latin = (s) => String(s).replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).trim();
const STORE = "kundali-form-v1";
const ORDINAL = ["पहिलो", "दोस्रो", "तेस्रो", "चौथो"];
const HOUSE_ORDINAL = ["पहिलो", "दोस्रो", "तेस्रो", "चौथो", "पाँचौँ", "छैटौँ", "सातौँ", "आठौँ", "नवौँ", "दसौँ", "एघारौँ", "बाह्रौँ"];
const AD_MONTHS = ["जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर"];
const VARA = ["आइतबार", "सोमबार", "मङ्गलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार"];
const BHAVA = ["तनु", "धन", "सहज", "सुख", "सुत", "रिपु", "जाया", "आयु", "भाग्य", "कर्म", "लाभ", "व्यय"];
const BHAVA_GLOSS = ["शरीर", "सम्पत्ति", "पराक्रम", "घर", "सन्तान", "रोग-शत्रु", "जीवनसाथी", "आयु", "धर्म", "पेसा", "आम्दानी", "खर्च"];
const KOOTA_GLOSS = ["स्वभाव", "आकर्षण", "भाग्य", "शारीरिक मेल", "मनको मेल", "प्रकृति", "घर-परिवार", "स्वास्थ्य र सन्तान"];
const DIGNITY = {
  exalted: "उच्च", debilitated: "नीच", moolatrikona: "मूलत्रिकोण", own: "स्वराशि", "great friend": "अधिमित्र",
  friend: "मित्र", neutral: "सम", enemy: "शत्रु", "great enemy": "अधिशत्रु",
};

const root = $("#kundali");
const base = new URL(".", import.meta.url);

// The engine, with the astronomy in it, is half of what this page weighs. The form opens without it, and it
// comes as soon as somebody touches the form. All that draws a chart below runs after engine().
let dayCharts, dayMoonRange, DASHA_YEARS, GRAHA_NAME, GRAHA_SHORT, GRAHAS, gunMilan, gunMilanRange, kundali, manglikStatus, NAKSHATRA, RASHI,
  runningDasha, shakaYear, untimedDasha, BAND_NAME, lifeAreasOfDay, yogasOfDay;
const ENGINE = ["vendor/astronomy.mjs", "sky.mjs", "angas.mjs", "kundali.mjs", "areas.mjs"];
let engineComing = null;
const engine = () => engineComing ??= (async () => {
  // Fetched side by side before they are imported: a browser finds modules one after another, and it keeps
  // the failure of a module for as long as the page is open, but not that of a fetch.
  await Promise.all(ENGINE.map(async (name) => {
    const r = await fetch(new URL(`engine/${name}`, base));
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    await r.arrayBuffer();
  }));
  const [chart, areas] = await Promise.all([import("./engine/kundali.mjs"), import("./engine/areas.mjs")]);
  ({ dayCharts, dayMoonRange, DASHA_YEARS, GRAHA_NAME, GRAHA_SHORT, GRAHAS, gunMilan, gunMilanRange, manglikStatus, NAKSHATRA, RASHI,
    runningDasha, shakaYear, untimedDasha } = chart);
  ({ BAND_NAME, lifeAreasOfDay, yogasOfDay } = areas);
  kundali = chart.kundali;
})().catch((error) => { engineComing = null; throw error; });

// Without these the page cannot work: say so and leave the form disabled.
const [table, namakshar, placeData] = await Promise.all(
  ["engine/data/bs-months.json", "namakshar.json", "places.json"].map((p) => fetch(new URL(p, base)).then((r) => {
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    return r.json();
  })),
).catch((err) => {
  $("#k-fail").hidden = false;
  throw err;
});
const cal = bsCalendar(table);
const places = placeData.places;
const todayIso = new Date(Date.now() + 345 * 60000).toISOString().slice(0, 10);
const AD_NOW = Number(todayIso.slice(0, 4));
/** A year that is a valid birth year in both calendars: before this AD year, and in the BS table. */
const bothCalendars = (y) => y >= cal.range.firstYear && y <= AD_NOW;
// The AD dates the BS table covers.
const AD_FIRST = cal.adDate(cal.range.firstYear, 1, 1);
const AD_LAST = cal.adDate(cal.range.lastYear, 12, cal.monthLength(cal.range.lastYear, 12));
/**
 * The calendar a typed year most likely belongs to, or null to leave it as is.
 * A year after this AD year can only be BS. An earlier year is taken as AD
 * when, read as BS, the person would be 85 or older (BS = AD + 57). The hint
 * still offers to switch whenever the year is valid in both.
 */
function guessCalendar(y) {
  if (!(y >= 1900)) return null;
  if (y > AD_NOW) return "bs";
  if (y <= AD_NOW - 28) return "ad";
  return null;
}

// ------------------------------------------------------------------ form

const forms = $$(".kp", root);
const datalist = $("#k-places");
datalist.innerHTML = places.map((p) => `<option value="${esc(p.ne)}">${esc(p.district)} · ${esc(p.en)}</option>`).join("");
const WEEK = ["आ", "सो", "मं", "बु", "बि", "शु", "श"];
const pad2 = (n) => String(n).padStart(2, "0");
const isBsOn = (fs) => $("[data-cal=bs]", fs).getAttribute("aria-pressed") === "true";
const press = (group, on) => $$("button", group).forEach((b) => b.setAttribute("aria-pressed", String(b === on)));

/**
 * The places a typed name can mean. A full Nepali or English name is exact;
 * a single word of an English name ("Khalanga") may match several places,
 * and the caller must then ask which.
 */
function placeMatches(text) {
  const raw = text.trim(), t = raw.toLowerCase();
  if (!t) return [];
  const exact = places.filter((p) => p.ne === raw || p.en.toLowerCase() === t);
  if (exact.length) return exact;
  return places.filter((p) => p.en.toLowerCase().split(" ").includes(t));
}
const findPlace = (text) => { const m = placeMatches(text); return m.length === 1 ? m[0] : null; };
const ambiguousPlace = (text) => {
  const m = placeMatches(text);
  return m.length > 1 ? `‘${text.trim()}’ नामका ${dv(m.length)} ठाउँ छन्: ${m.map((p) => p.ne).join(", ")}। पूरा नाम छान्नुहोस्।` : null;
};

/**
 * The three numbers of a typed date, in any common form: २०५५/४/१५,
 * 2055-04-15, 2055.4.15, 1998 7 31, 31/7/1998, and without separators
 * 20550415 or 31071998 (a phone's number pad may have none). Year first
 * unless only the last part has four digits.
 */
function dateParts(text) {
  let parts = latin(text).match(/\d+/g);
  if (parts?.length === 1 && parts[0].length === 8) {
    const d = parts[0];
    const year = (y) => Number(y) >= 1900 && Number(y) <= 2199;
    parts = year(d.slice(0, 4)) ? [d.slice(0, 4), d.slice(4, 6), d.slice(6)] : year(d.slice(4)) ? [d.slice(0, 2), d.slice(2, 4), d.slice(4)] : null;
  }
  if (!parts || parts.length !== 3) return null;
  const [a, b, c] = parts;
  const [y, m, d] = c.length === 4 && a.length <= 2 ? [c, b, a] : [a, b, c];
  return y.length === 4 ? { y: Number(y), m: Number(m), d: Number(d) } : null;
}

/** The AD civil date of a fieldset's date: { date, isBs, y } or { error }. */
function readDate(fs) {
  const raw = $("[name=date]", fs).value;
  if (!raw.trim()) return { error: "जन्म मिति लेख्नुहोस्।", field: "date" };
  const p = dateParts(raw);
  if (!p) return { error: "साल/महिना/गते क्रममा लेख्नुहोस्, जस्तै २०५५/४/१५ वा २०५५.४.१५।", field: "date" };
  const { y, m, d } = p;
  const isBs = isBsOn(fs);
  if (isBs) {
    const date = cal.adDate(y, m, d);
    if (date) return { date, isBs, y };
    const len = m >= 1 && m <= 12 ? cal.monthLength(y, m) : 0;
    if (m < 1 || m > 12) return { error: "महिना १ देखि १२ सम्म हुन्छ।", field: "date" };
    return { error: len ? `वि.सं. ${dv(y)} को ${cal.monthNames[m - 1]}मा ${dv(len)} दिन मात्र छन्।` : `वि.सं. ${dv(cal.range.firstYear)} देखि ${dv(cal.range.lastYear)} सम्मको मिति लेख्नुहोस्।`, field: "date" };
  }
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return { error: "यो ई.सं. मिति मिलेन।", field: "date" };
  const date = t.toISOString().slice(0, 10);
  if (date < AD_FIRST || date > AD_LAST) return { error: `ई.सं. ${AD_FIRST} देखि ${AD_LAST} सम्मको मिति लेख्नुहोस्।`, field: "date" };
  return { date, isBs, y };
}

// Words that say which part of the day an hour from 1 to 12 is in, and the
// 24-hour hour each gives. दिउँसो ११ is late morning; राति ९ is evening, राति
// १२ midnight and राति २ the small hours.
const toAm = (h) => h % 12, toPm = (h) => (h % 12) + 12;
const toDay = (h) => (h === 10 || h === 11 ? h : toPm(h));
const toNight = (h) => (h >= 6 && h <= 11 ? h + 12 : toAm(h));
const DAY_PART = {
  am: toAm, pm: toPm, पूर्वाह्न: toAm, अपराह्न: toPm, बिहान: toAm, बिहानै: toAm, सबेरै: toAm,
  दिउँसो: toDay, दिउसो: toDay, मध्याह्न: toDay, मध्यान्ह: toDay,
  बेलुका: toPm, बेलुकी: toPm, साँझ: toPm, सांझ: toPm,
  राति: toNight, राती: toNight, रात: toNight, मध्यरात: toNight, मध्यरात्रि: toNight,
};
// Words that only say "o'clock" or "minutes".
const TIME_FILLER = new Set(["बजे", "बजेर", "बजेतिर", "मिनेट", "मिनट", "hrs", "hr", "h"]);
const TIME_BAD = "समय घण्टा:मिनेटमा लेख्नुहोस्, जस्तै ७:३० वा बेलुका ७:३०। थाहा नभए ‘समय थाहा छैन’ छान्नुहोस्।";

/**
 * Read the time box: { h, mi, h24 } with h24 null when only the पूर्वाह्न/अपराह्न
 * choice can tell (an hour from 1 to 12 and no word for the part of the day),
 * or { error }. A word the reader typed, like pm or बेलुका, is never ignored:
 * an unknown word is an error, not something to skip.
 */
function parseTime(text) {
  const bad = { error: TIME_BAD, field: "tm" };
  const s = latin(text).toLowerCase();
  const parts = s.match(/\d+/g);
  if (!parts) return bad;
  let [h, mi = "0"] = parts.length === 1 && parts[0].length >= 3 ? [parts[0].slice(0, -2), parts[0].slice(-2)] : parts;
  h = Number(h); mi = Number(mi);
  if (parts.length > 2 || !(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return bad;
  const words = s.replace(/(?<![a-z])([ap])\.?\s*m\b\.?/g, " $1m ")
    .split(/[^\p{L}\p{M}]+/u).filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/(को|मा)$/, "") : w))
    .filter((w) => !TIME_FILLER.has(w));
  if (words.some((w) => !DAY_PART[w])) return bad;
  const reads = new Set(words.map((w) => DAY_PART[w]));
  if (reads.size > 1) return { error: "समयसँग लेखिएका शब्द आपसमा मिलेनन्। जस्तै बेलुका ७:३० वा १९:३० लेख्नुहोस्।", field: "tm" };
  const [read] = reads;
  if (h === 0 || h > 12) {
    // A 24-hour time decides by itself; a word with it must agree.
    if (read && read((h % 12) || 12) !== h) return { error: "लेखिएको समय र दिनको भाग मिलेनन्। जस्तै बेलुका ७:३० वा १९:३० लेख्नुहोस्।", field: "tm" };
    return { h, mi, h24: h };
  }
  return { h, mi, h24: read ? read(h) : null };
}

/**
 * The 24-hour hour of a parsed time. When the text does not decide, the
 * पूर्वाह्न/अपराह्न choice does once the reader has made it; before that a
 * bare 12 is noon, as most people mean it, and 1 to 11 are morning.
 */
function hour24(fs, t) {
  if (t.h24 !== null) return t.h24;
  if (!fs.dataset.ampmTouched) return t.h === 12 ? 12 : t.h;
  return $("[data-ampm=pm]", fs).getAttribute("aria-pressed") === "true" ? toPm(t.h) : toAm(t.h);
}

/** "HH:MM" (24-hour) from the time box: ७:३०, 7.30, 730, 19:30, बेलुका ७:३०. { time, h24, mi } or { error }. */
function readTime(fs) {
  const t = parseTime($("[name=tm]", fs).value);
  if (t.error) return t;
  const h24 = hour24(fs, t);
  return { time: `${pad2(h24)}:${pad2(t.mi)}`, h24, mi: t.mi };
}

/** Read one person's fieldset. Returns { value } or { error, field }. */
function readPerson(fs) {
  const v = (name) => $(`[name=${name}]`, fs).value;
  const when = readDate(fs);
  if (when.error) return when;
  let time = null;
  if (!$("[name=notime]", fs).checked) {
    const t = readTime(fs);
    if (t.error) return t;
    time = t.time;
  }
  let place;
  const pin = pins.get(fs);
  if (pin) {
    if (!(Math.abs(pin.lat) <= 66)) return { error: "यति उत्तर वा दक्षिणमा सूर्य सधैँ नउदाउने हुनाले चिना निकाल्न मिल्दैन।", field: "place" };
    const offset = pinOffset(fs, pin, when.date, time ?? "12:00");
    if (offset === null) return { error: "त्यस ठाउँको घडी UTC भन्दा कति घण्टा अगाडि थियो, अङ्कमा लेख्नुहोस् (जस्तै भारत ५.५)।", field: "off" };
    place = { name: pin.name || null, latitude: pin.lat, longitude: pin.lon, ...(offset === undefined ? {} : { offsetMinutes: offset }) };
  } else {
    const p = findPlace(v("place"));
    const many = ambiguousPlace(v("place"));
    if (many) return { error: many, field: "place" };
    if (!p) return { error: v("place").trim() ? "यो ठाउँ सूचीमा भेटिएन। ‘नक्सा’ थिचेर जन्मेको ठाउँमा पिन राख्नुहोस्।" : "जन्मस्थान लेख्नुहोस्, वा नक्सामा छान्नुहोस्।", field: "place" };
    place = { name: p.ne, latitude: p.lat, longitude: p.lon };
  }
  return { value: { name: v("name").trim(), date: when.date, time, place } };
}

function dateHint(fs) {
  const out = $(".k-datehint", fs);
  out.textContent = "";
  out.classList.remove("bad");
  const raw = $("[name=date]", fs).value;
  if (!dateParts(raw)) return; // still typing
  const r = readDate(fs);
  if (r.error) { out.textContent = r.error; out.classList.add("bad"); return; }
  const bs = cal.bsDate(r.date);
  const [ay, am, ad] = r.date.split("-").map(Number);
  const vara = VARA[new Date(Date.UTC(ay, am - 1, ad)).getUTCDay()];
  out.textContent = r.isBs
    ? `${cal.monthNames[bs.month - 1]} ${dv(bs.day)}, ${vara} · ई.सं. ${r.date}`
    : `${AD_MONTHS[am - 1]} ${dv(ad)}, ${vara} · वि.सं. ${dv(bs.year)} ${cal.monthNames[bs.month - 1]} ${dv(bs.day)}`;
  if (bothCalendars(r.y)) out.textContent += ` · ${r.isBs ? "ई.सं." : "वि.सं."} हो भने माथि बदल्नुहोस्।`;
}

function timeHint(fs) {
  const out = $(".k-timehint", fs);
  const t = $("[name=tm]", fs).value.trim() ? readTime(fs) : null;
  if (!t || t.error) { out.textContent = ""; return; }
  // The choice always shows how the time is read.
  press($(".k-ampm", fs), $(`[data-ampm=${t.h24 >= 12 ? "pm" : "am"}]`, fs));
  out.textContent = clockWords(t.h24, t.mi);
}

/** A 24-hour time as people say it: बिहान ८:४०, राति १२:१५. */
function clockWords(h24, mi) {
  const part = h24 < 4 ? "राति" : h24 < 12 ? "बिहान" : h24 < 16 ? "दिउँसो" : h24 < 20 ? "बेलुका" : "राति";
  return `${part} ${dv((h24 % 12) || 12)}:${dv(pad2(mi))}`;
}
const clockOf = (hm) => clockWords(...hm.split(":").map(Number));
/** The part of a birth day a reading holds for: "बिहान ८:४० अघि", "… पछि", "… देखि … सम्म". */
function whenText({ from, until }) {
  if (from === null) return `${clockOf(until)} अघि`;
  if (until === null) return `${clockOf(from)} पछि`;
  return `${clockOf(from)} देखि ${clockOf(until)} सम्म`;
}

// ---- places beyond the list: a pin from the map, a city abroad or typed coordinates.
// thau.js and naksa.js with the map's own files are fetched only when one of these is asked for.

/** The pin of a person's fieldset: { lat, lon, cc, zone, name }. Typing another place takes it away. */
const pins = new Map();
const PLACE_HINT = $(".k-placehint", root).textContent;
const degrees = (lat, lon) => `${dv(Math.abs(lat).toFixed(2))}° ${lat < 0 ? "द." : "उ."}, ${dv(Math.abs(lon).toFixed(2))}° ${lon < 0 ? "प." : "पू."}`;

/** Minutes east of UTC for a pin; undefined leaves it to Nepal's own history; null when nobody can tell. */
function pinOffset(fs, pin, date, time) {
  const typed = $("[name=off]", fs).value.trim(), hours = Number(latin(typed));
  if (typed) return Math.abs(hours) <= 14 ? Math.round(hours * 60) : null;
  if (pin.zone === "Asia/Kathmandu") return undefined;
  if (!pin.zone) return null;
  try { return Math.round(zoneOffsetMinutes(pin.zone, date, time)); } catch { return null; } // no such clock in this browser
}
/** The clock of a place on the day of birth, set against Nepal's: "त्यस दिन त्यहाँको घडी नेपालभन्दा …". */
function clockSentence(fs, pin) {
  if (pin.zone === "Asia/Kathmandu") return "";
  const when = readDate(fs);
  if (when.error) return "जन्म मिति लेखेपछि त्यस दिनको घडी आफैँ मिलाइन्छ।";
  const t = $("[name=notime]", fs).checked ? {} : readTime(fs), time = t.time ?? "12:00";
  const offset = pinOffset(fs, pin, when.date, time);
  if (offset === null) return "त्यहाँको घडी आफैँ लेख्नुहोस्।";
  const gap = Math.round(offset - nepalOffsetMinutes(when.date)), h = Math.floor(Math.abs(gap) / 60), m = Math.abs(gap) % 60;
  const words = [h && `${dv(h)} घण्टा`, m && `${dv(m)} मिनेट`].filter(Boolean).join(" ");
  const summer = !$("[name=off]", fs).value.trim() && summerTime(pin.zone, when.date, time) ? " (गर्मीमा अघि सारिएको घडी)" : "";
  return gap ? `त्यस दिन त्यहाँको घडी नेपालभन्दा ${words} ${gap > 0 ? "अगाडि" : "पछाडि"} थियो${summer}।` : `त्यस दिन त्यहाँको घडी नेपालसँग मिल्थ्यो${summer}।`;
}

function placeHint(fs) {
  const out = $(".k-placehint", fs), text = $("[name=place]", fs).value, pin = pins.get(fs), p = findPlace(text);
  const clock = pin ? clockSentence(fs, pin) : "";
  if (!pin) $(".k-clock", fs).hidden = true;
  if (pin) {
    const field = $("[name=place]", fs); // a long name is told in full below its field
    out.textContent = `${field.scrollWidth > field.clientWidth ? `${pin.name}। ` : ""}${degrees(pin.lat, pin.lon)}। ${clock}`;
    if (clock && $(".k-clock", fs).hidden) {
      if (pin.zone) out.insertAdjacentHTML("beforeend", ` <button type="button" class="k-setclock">घडी फरक थियो?</button>`);
      else $(".k-clock", fs).hidden = false;
    }
  } else out.textContent = p ? `${p.district}, ${degrees(p.lat, p.lon)}` : ambiguousPlace(text) ?? (text.trim() ? "" : PLACE_HINT);
}
function setPin(fs, pin) {
  pins.set(fs, pin);
  $("[name=place]", fs).value = pin.name;
  $("[name=off]", fs).value = "";
  $(".k-clock", fs).hidden = true;
  $(".k-err", fs).textContent = "";
  placeHint(fs);
}

/** What is being looked up for a fieldset, so that the form can wait for it. */
const looking = new Map();
function lookUpLater(fs) {
  clearTimeout(looking.get(fs)?.timer);
  looking.delete(fs);
  const text = $("[name=place]", fs).value, t = text.trim().toLowerCase(), numbers = /\d\D+\d/.test(latin(text));
  if (!numbers && (t.length < 3 || placeMatches(text).length || places.some((p) => p.ne.startsWith(t) || p.en.toLowerCase().split(" ").some((w) => w.startsWith(t))))) return;
  const job = {};
  job.go = () => job.done ??= lookUp(fs, text).finally(() => { if (looking.get(fs) === job) looking.delete(fs); });
  job.timer = setTimeout(job.go, 500);
  looking.set(fs, job);
}
async function lookUp(fs, text) {
  const out = $(".k-placehint", fs), still = () => $("[name=place]", fs).value === text && !pins.has(fs);
  out.textContent = "ठाउँ खोजिँदै छ…";
  try {
    const thau = await import("./thau.js");
    const { pin, countries } = await thau.lookUp(text);
    if (!still()) return;
    if (pin) { setPin(fs, { ...pin, name: pin.name ?? degrees(pin.lat, pin.lon) }); return; }
    out.innerHTML = countries.length
      ? `नक्सामा ठाउँ छान्नुहोस्: ${countries.map((c) => `<button type="button" class="k-openmap" data-cc="${c.cc}">${esc(c.ne)}</button>`).join(" ")}`
      : `‘${esc(text.trim())}’ सूचीमा भेटिएन। <button type="button" class="k-openmap">नक्सामा छान्नुहोस्</button>`;
  } catch {
    if (still()) out.textContent = "ठाउँ खोज्न सकिएन। इन्टरनेट जडान जाँचेर फेरि लेख्नुहोस्।";
  }
}
async function openMapFor(fs, cc) {
  const out = $(".k-placehint", fs), pin = pins.get(fs), p = findPlace($("[name=place]", fs).value);
  const before = out.innerHTML;
  out.textContent = "नक्सा आउँदै छ…";
  try {
    const [{ openMap }] = await Promise.all([import("./naksa.js"), import("./thau.js")]);
    const start = cc ? { cc } : pin?.cc ? pin : p ? { cc: "NP", lat: p.lat, lon: p.lon } : { cc: forms.map((f) => pins.get(f)?.cc).find(Boolean) };
    await openMap(start, (at) => clockSentence(fs, at), (chosen) => setPin(fs, chosen));
    out.innerHTML = before;
  } catch {
    out.textContent = "नक्सा आउन सकेन। इन्टरनेट जडान जाँचेर फेरि थिच्नुहोस्।";
  }
}

// ---- calendar picker: one month at a time, in the chosen calendar.

function monthGrid(isBs, y, m) {
  const first = isBs ? cal.adDate(y, m, 1) : `${y}-${pad2(m)}-01`;
  if (!first) return null;
  const [fy, fm, fd] = first.split("-").map(Number);
  const startDay = new Date(Date.UTC(fy, fm - 1, fd)).getUTCDay();
  const days = isBs ? cal.monthLength(y, m) : new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { startDay, days };
}

function openPicker(fs) {
  closePickers();
  const isBs = isBsOn(fs);
  const typed = dateParts($("[name=date]", fs).value);
  const nowBs = cal.bsDate(todayIso);
  const range = isBs ? [cal.range.firstYear, Math.min(cal.range.lastYear, nowBs.year)] : [Number(AD_FIRST.slice(0, 4)), Number(todayIso.slice(0, 4))];
  let y = typed && typed.y >= range[0] && typed.y <= range[1] ? typed.y : range[1] - 25;
  let m = typed && typed.m >= 1 && typed.m <= 12 ? typed.m : 1;
  const pop = document.createElement("div");
  pop.className = "k-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "जन्म मिति छान्नुहोस्");
  const monthNames = isBs ? cal.monthNames : AD_MONTHS;
  const years = [];
  for (let yr = range[1]; yr >= range[0]; yr--) years.push(`<option value="${yr}">${isBs ? dv(yr) : yr}</option>`);
  pop.innerHTML = `<div class="k-pop-head">
<button type="button" class="k-pop-nav" data-step="-1" aria-label="अघिल्लो महिना">‹</button>
<select class="k-pop-m" aria-label="महिना">${monthNames.map((n, i) => `<option value="${i + 1}">${n}</option>`).join("")}</select>
<select class="k-pop-y" aria-label="साल">${years.join("")}</select>
<button type="button" class="k-pop-nav" data-step="1" aria-label="अर्को महिना">›</button></div>
<div class="k-pop-grid" role="grid"></div>
<p class="k-pop-cal">${isBs ? "वि.सं." : "ई.सं."} पात्रो</p>`;
  const grid = $(".k-pop-grid", pop);
  const draw = () => {
    $(".k-pop-m", pop).value = m;
    $(".k-pop-y", pop).value = y;
    const g = monthGrid(isBs, y, m);
    const cells = WEEK.map((w) => `<span class="k-pop-w">${w}</span>`);
    for (let i = 0; i < (g?.startDay ?? 0); i++) cells.push("<span></span>");
    for (let d = 1; d <= (g?.days ?? 0); d++) {
      const on = typed && typed.y === y && typed.m === m && typed.d === d;
      cells.push(`<button type="button" class="k-pop-d${on ? " on" : ""}" data-d="${d}">${isBs ? dv(d) : d}</button>`);
    }
    grid.innerHTML = cells.join("");
  };
  pop.addEventListener("change", (e) => {
    if (e.target.matches(".k-pop-m")) m = Number(e.target.value);
    if (e.target.matches(".k-pop-y")) y = Number(e.target.value);
    draw();
  });
  pop.addEventListener("click", (e) => {
    const nav = e.target.closest(".k-pop-nav");
    if (nav) {
      let ny = y, nm = m + Number(nav.dataset.step);
      if (nm < 1) { nm = 12; ny -= 1; }
      if (nm > 12) { nm = 1; ny += 1; }
      // At either end of the years on offer, stay put instead of wrapping within the year.
      if (ny >= range[0] && ny <= range[1]) { y = ny; m = nm; draw(); }
      return;
    }
    const day = e.target.closest(".k-pop-d");
    if (!day) return;
    const d = Number(day.dataset.d);
    const input = $("[name=date]", fs);
    input.value = isBs ? `${dv(y)}/${dv(pad2(m))}/${dv(pad2(d))}` : `${y}/${pad2(m)}/${pad2(d)}`;
    // The date was picked in a chosen calendar: don't let the year guess switch it.
    fs.dataset.calTouched = "1";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    closePickers();
    $("[name=tm]", fs).focus();
  });
  pop.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closePickers(); $(".k-pick", fs).focus(); }
  });
  $(".k-datebox", fs).append(pop);
  $(".k-pick", fs).setAttribute("aria-expanded", "true");
  draw();
  $(".k-pop-y", pop).focus();
}

function closePickers() {
  $$(".k-pop", root).forEach((p) => p.remove());
  $$(".k-pick", root).forEach((b) => b.setAttribute("aria-expanded", "false"));
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".k-datebox")) closePickers();
});

for (const fs of forms) {
  fs.addEventListener("click", (e) => {
    if (e.target.closest(".k-pick")) {
      if ($(".k-pop", fs)) closePickers(); else openPicker(fs);
      return;
    }
    const map = e.target.closest(".k-mapbtn, .k-openmap");
    if (map) { openMapFor(fs, map.dataset.cc); return; }
    if (e.target.closest(".k-setclock")) {
      $(".k-clock", fs).hidden = false;
      placeHint(fs);
      $("[name=off]", fs).focus();
      return;
    }
    const b = e.target.closest("button[data-cal], button[data-ampm]");
    if (!b) return;
    press(b.parentElement, b);
    if (b.dataset.cal) { fs.dataset.calTouched = "1"; dateHint(fs); if ($(".k-pop", fs)) openPicker(fs); }
    else { fs.dataset.ampmTouched = "1"; timeHint(fs); }
    if (pins.has(fs)) placeHint(fs);
  });
  fs.addEventListener("input", (e) => {
    const name = e.target.name;
    if (name === "date" && !fs.dataset.calTouched) {
      const y = dateParts(e.target.value)?.y ?? Number((latin(e.target.value).match(/^\d{4}/) || [])[0]);
      const guess = guessCalendar(y);
      if (guess) press($(".k-cal", fs), $(`[data-cal=${guess}]`, fs));
    }
    if (name === "date") dateHint(fs);
    if (name === "tm") timeHint(fs);
    if (name === "place") { pins.delete(fs); $("[name=off]", fs).value = ""; placeHint(fs); lookUpLater(fs); }
    else if (pins.has(fs)) placeHint(fs); // its clock depends on the day and the hour
    if (name === "notime") $$(".k-time", fs).forEach((el) => { el.hidden = e.target.checked; });
    $(".k-err", fs).textContent = "";
  });
}

// Person tabs: तपाईं | जोडी.
const tabs = $$(".k-ptab", root);
function showPerson(i) {
  closePickers();
  tabs.forEach((t, j) => t.setAttribute("aria-selected", String(i === j)));
  forms.forEach((f, j) => { f.hidden = i !== j; });
}
/** Has the reader typed anything for this person? (Defaults like the time offset don't count.) */
const filled = (fs) => $$("input", fs).some((i) => (i.type === "checkbox" ? i.checked !== i.defaultChecked : i.value.trim() !== i.defaultValue));
tabs.forEach((t, i) => t.addEventListener("click", () => {
  if (i === 1) root.dataset.pair = "1";
  // Only looking at the pair form does not make a pair.
  else if (!filled(forms[1])) delete root.dataset.pair;
  showPerson(i);
  if (i === 1) $("[name=name]", forms[1]).focus();
}));
/** Put one person's fields back as the page first shows them. (A fieldset has no reset().) */
function clearPerson(fs) {
  for (const inp of $$("input", fs)) {
    if (inp.type === "checkbox") inp.checked = inp.defaultChecked;
    else inp.value = inp.defaultValue;
  }
  press($(".k-cal", fs), $("[data-cal=bs]", fs));
  press($(".k-ampm", fs), $("[data-ampm=am]", fs));
  $$(".k-time", fs).forEach((el) => { el.hidden = false; });
  pins.delete(fs);
  $$(".k-datehint,.k-timehint", fs).forEach((h) => { h.textContent = ""; h.classList.remove("bad"); });
  placeHint(fs);
  $(".k-err", fs).textContent = "";
  delete fs.dataset.calTouched;
  delete fs.dataset.ampmTouched;
}
$(".k-unpair", root).addEventListener("click", () => {
  delete root.dataset.pair;
  clearPerson(forms[1]);
  showPerson(0);
  save();
});

// ------------------------------------------------------------------ storage (this browser only)

const STORE_KEY = "kundali-form-v2";
function save() {
  try {
    const state = forms.map((fs) => Object.fromEntries([
      ...$$("input", fs).map((i) => [i.name, i.type === "checkbox" ? i.checked : i.value]),
      ["cal", isBsOn(fs) ? "bs" : "ad"],
      ["ampm", $("[data-ampm=pm]", fs).getAttribute("aria-pressed") === "true" ? "pm" : "am"],
      ["pin", pins.get(fs)],
    ]));
    localStorage.setItem(STORE_KEY, JSON.stringify({ pair: Boolean(root.dataset.pair), state }));
  } catch { /* storage may be blocked */ }
}
function restore() {
  let saved;
  try {
    localStorage.removeItem(STORE); // the earlier form's shape
    saved = JSON.parse(localStorage.getItem(STORE_KEY));
  } catch { return false; }
  if (!saved?.state) return false;
  saved.state.forEach((s, i) => {
    const fs = forms[i];
    for (const inp of $$("input", fs)) if (inp.name in s) inp[inp.type === "checkbox" ? "checked" : "value"] = s[inp.name];
    press($(".k-cal", fs), $(`[data-cal=${s.cal}]`, fs));
    press($(".k-ampm", fs), $(`[data-ampm=${s.ampm}]`, fs));
    // A saved date was read in its saved calendar; an empty form still guesses from the year.
    if (s.date?.trim()) fs.dataset.calTouched = "1";
    else delete fs.dataset.calTouched;
    // Likewise the saved पूर्वाह्न/अपराह्न is how the saved time was read.
    if (s.tm?.trim()) fs.dataset.ampmTouched = "1";
    else delete fs.dataset.ampmTouched;
    $$(".k-time", fs).forEach((el) => { el.hidden = s.notime; });
    // The earlier form kept a place outside the list as four typed numbers and names.
    const lat = Number(latin(s.lat ?? "")), lon = Number(latin(s.lon ?? ""));
    const pin = s.pin ?? (s.custom && s.lat && s.lon && Number.isFinite(lat + lon)
      ? { lat, lon, name: s.placename || degrees(lat, lon), ...(s.off?.trim() ? {} : { zone: "Asia/Kathmandu" }) } : null);
    if (pin) {
      setPin(fs, pin);
      $("[name=off]", fs).value = s.off ?? "";
      if (s.off?.trim()) $(".k-clock", fs).hidden = false;
    } else { pins.delete(fs); $("[name=off]", fs).value = ""; }
    dateHint(fs); timeHint(fs); placeHint(fs);
  });
  if (saved.pair) root.dataset.pair = "1";
  return true;
}
$(".k-forget", root).addEventListener("click", () => {
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
  forms.forEach(clearPerson);
  delete root.dataset.pair;
  showPerson(0);
  $("#k-result").hidden = true;
  $(".k-forget", root).hidden = true;
});

// Once the chart stands, the form folds into one line of what was given, so
// that the chart appears where the reader already is.
function fold(people) {
  const given = $(".k-given", root);
  $("p", given).innerHTML = people.map(({ name, k }) => {
    const { input } = k, bs = cal.bsDate(input.date); // the date as given: before sunrise the चिना itself counts one day less
    const words = [`${cal.monthNames[bs.month - 1]} ${dv(bs.day)}, ${dv(bs.year)}`, input.time ? clockOf(input.time) : "समय थाहा छैन", placeName(k)];
    return `<span>${name ? `<b>${esc(name)}</b> ` : ""}${esc(words.join(", "))}</span>`;
  }).join("");
  given.hidden = false;
  $(".k-desk", root).hidden = true;
  if (root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: "start", behavior: "instant" });
  $("#k-result").focus({ preventScroll: true });
}
$(".k-edit", root).addEventListener("click", () => {
  $(".k-given", root).hidden = true;
  $("#k-result").hidden = true;
  $(".k-desk", root).hidden = false;
  $("[name=date]", forms.find((f) => !f.hidden)).focus({ preventScroll: true });
});

// ------------------------------------------------------------------ drawing

const S = 320, q = S / 4, h2 = S / 2, t3 = 3 * S / 4;
const POS = { 1: [.5, .25], 2: [.25, .105], 3: [.105, .25], 4: [.25, .5], 5: [.105, .75], 6: [.25, .895], 7: [.5, .75], 8: [.75, .895], 9: [.895, .75], 10: [.75, .5], 11: [.895, .25], 12: [.75, .105] };
const HOUSE = {
  1: [[h2, 0], [t3, q], [h2, h2], [q, q]], 2: [[0, 0], [h2, 0], [q, q]], 3: [[0, 0], [q, q], [0, h2]], 4: [[0, h2], [q, q], [h2, h2], [q, t3]],
  5: [[0, h2], [q, t3], [0, S]], 6: [[0, S], [q, t3], [h2, S]], 7: [[h2, S], [q, t3], [h2, h2], [t3, t3]], 8: [[h2, S], [t3, t3], [S, S]],
  9: [[S, S], [t3, t3], [S, h2]], 10: [[S, h2], [t3, t3], [h2, h2], [t3, q]], 11: [[S, h2], [t3, q], [S, 0]], 12: [[S, 0], [t3, q], [h2, 0]],
};
const FRAME = `<rect class="o" x="1.5" y="1.5" width="${S - 3}" height="${S - 3}"/><rect x="6" y="6" width="${S - 12}" height="${S - 12}"/>`
  + `<path d="M6 6L${S - 6} ${S - 6}M${S - 6} 6L6 ${S - 6}M${h2} 6L${S - 6} ${h2}L${h2} ${S - 6}L6 ${h2}Z"/>`;

const corners = (poly) => poly.map(([x, y]) => `${6 + x * (S - 12) / S},${6 + y * (S - 12) / S}`).join(" ");
/** North Indian (Nepali) chart: houses fixed, sign numbers rotate. */
function chartSvg(firstSign, signOf, { label, lagnaMark = true, small = false }) {
  // The houses of the main chart can be pressed (padhna.js); it looks the same as one that cannot.
  const o = [`<svg class="k-chart${small ? " sm" : ""}" viewBox="0 0 ${S} ${S}" role="${small ? "img" : "group"}" aria-label="${esc(label)}">${FRAME}`], houses = [];
  for (const [h, [fx, fy]] of Object.entries(POS)) {
    const sign = (firstSign + Number(h) - 1) % 12;
    const x = fx * S, y = fy * S;
    const names = GRAHAS.filter((g) => signOf(g) === sign).map((g) => GRAHA_SHORT[g]);
    if (h === "1" && lagnaMark) names.unshift("ल");
    o.push(`<text class="n" x="${x}" y="${y - 14}">${dv(sign + 1)}</text>`);
    for (let i = 0; i < names.length; i += 3) o.push(`<text x="${x}" y="${y + 6 + (i / 3) * 19}">${names.slice(i, i + 3).join(" ")}</text>`);
    if (small) continue;
    const who = GRAHAS.filter((g) => signOf(g) === sign).map((g) => GRAHA_NAME[g]).join(", ");
    houses.push(`<text class="h" x="${x}" y="${y + 4}" aria-hidden="true">${dv(h)}</text><polygon class="k-h" data-h="${h}" points="${corners(HOUSE[h])}" role="button" tabindex="${h === "1" ? 0 : -1}" aria-pressed="false" aria-label="${HOUSE_ORDINAL[h - 1]} घर, ${RASHI[sign]} राशि${who ? `, ${who}` : ""}"/>`);
  }
  return o.join("") + houses.join("") + "</svg>";
}

function bhavaSvg(sav, firstSign) {
  const vals = BHAVA.map((_, i) => sav[(firstSign + i) % 12]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const o = [`<svg class="k-chart k-bhava" viewBox="0 0 ${S} ${S}" role="img" aria-label="बाह्र भावका अष्टकवर्ग बिन्दु">`];
  for (const [h, poly] of Object.entries(HOUSE)) {
    o.push(`<polygon points="${corners(poly)}" style="fill-opacity:${(0.05 + 0.5 * (vals[h - 1] - lo) / Math.max(1, hi - lo)).toFixed(2)}"/>`);
  }
  o.push(FRAME);
  for (const [h, [fx, fy]] of Object.entries(POS)) {
    o.push(`<text class="n" x="${fx * S}" y="${fy * S - 12}">${dv(vals[h - 1])}</text><text x="${fx * S}" y="${fy * S + 8}">${BHAVA[h - 1]}</text>`);
  }
  return o.join("") + "</svg>";
}

// ------------------------------------------------------------------ text

const B = (s) => `<b>${esc(s)}</b>`;
/** A word whose meaning comes when it is pressed (padhna.js). */
const W = (key, word) => `<button type="button" class="k-word" data-word="${key}" aria-expanded="false">${word}</button>`;
const HELP = '<div class="k-help" role="status" hidden></div>';
const placeName = (k) => k.input.place.name || "दिइएको ठाउँ";
/** "काठमाडौंमा", "Chuncheon मा". */
const bornIn = (k) => `${B(placeName(k))}${/[ऀ-ॿ]$/.test(placeName(k)) ? "" : " "}मा`;
const possessive = (name) => (name ? `${B(name)}को` : "");
const yearsOld = (fromIso, toIso) => (Date.parse(toIso) - Date.parse(fromIso)) / (365.25 * 86400000);

function chinaText(k, name) {
  const p = k.panchanga;
  const bs = k.bs;
  // The शाके year turns at a new moon: without a time, that day can hold both.
  const shakas = k.timeKnown ? [k.shaka]
    : [...new Set(dayCharts(k).map(({ chart: c }) => shakaYear(bs, c.planets.Sun.lon, c.planets.Moon.lon)))];
  const head = `विक्रम संवत् ${B(dv(bs.year))}, ${W("shake", "शाके")} ${shakas.map((y) => B(dv(y))).join(" वा ")} साल ${B(`${cal.monthNames[bs.month - 1]} ${dv(bs.day)}`)} गते`;
  const who = name ? `${bornIn(k)} ${possessive(name)} जन्म भयो।` : `${bornIn(k)} जन्म भयो।`;
  if (!p) {
    const [y, m, d] = k.input.date.split("-").map(Number);
    const range = dayMoonRange(k.input.date, k.input.place);
    const nak = range.nakshatra.map(B).join(" वा ");
    const rashi = range.rashi.map(B).join(" वा ");
    return `<p>${head} ${B(VARA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()])}का दिन ${who}
 त्यस दिन चन्द्रमा ${nak} ${W("nakshatra", "नक्षत्र")}${range.nakshatra.length > 1 ? "मध्ये एकमा" : "मा"} र ${rashi} ${W("rashi", "राशि")}मा थिए।</p>
<p class="k-note">जन्म समय नभएकाले लग्न र घडी-पला निकालिएका छैनन्; भाव चन्द्र राशिबाट गनिएका छन्।${range.rashi.length > 1 ? " त्यस दिन चन्द्रमाले राशि बदलेकाले चन्द्र राशि र नामाक्षर निश्चित भन्न सकिँदैन।" : ""}</p>`;
  }
  const charan = ORDINAL[k.planets.Moon.pada - 1];
  const tithi = `${B(p.paksha)} ${W("paksha", "पक्ष")}को ${B(p.tithi)} ${W("tithi", "तिथि")}`;
  return `<p>${head} ${B(p.vara)}, ${tithi}, ${B(p.nakshatra)} ${W("nakshatra", "नक्षत्र")}को ${B(charan)} ${W("charan", "चरण")}, ${B(p.yoga)} ${W("yoga", "योग")} र ${B(p.karana)} ${W("karana", "करण")}मा,
 सूर्योदयपछि ${B(dv(p.ghati))} ${W("ghadi", "घडी")} ${B(dv(p.pala))} पला बितेपछि ${B(RASHI[k.lagna.sign])} ${W("lagna", "लग्न")}मा ${who}
 ${W("rashi", "चन्द्र राशि")} ${B(k.moonRashi)}; नामको ${W("akshar", "पहिलो अक्षर")} ${B(`‘${k.namakshar}’`)}।</p>${p.beforeSunrise
    ? '<p class="k-note">सूर्योदयअघिको जन्म भएकाले परम्पराअनुसार अघिल्लो दिनको बार र गते लेखिएको छ।</p>' : ""}`;
}

function dashaHtml(k) {
  const birth = k.input.date;
  const span = 100;
  const age = yearsOld(birth, todayIso);
  const bars = [], ticks = [];
  for (const m of k.dasha.mahadashas) {
    const a = Math.max(0, yearsOld(birth, m.start)), b = Math.min(span, yearsOld(birth, m.end));
    if (b <= 0 || a >= span) continue;
    const now = age >= a && age < b;
    bars.push(`<div class="k-dseg${now ? " now" : ""}" style="left:${a}%;width:${b - a}%">${b - a < 4 ? "" : `<span>${GRAHA_NAME[m.lord]}</span>`}</div>`);
    if (b < span - 3) ticks.push(`<span style="left:${b}%">${dv(Math.round(b))}</span>`);
  }
  const marker = age >= 0 && age < span ? `<div class="k-dnow" style="left:${age}%"><span>अहिले, ${dv(Math.floor(age))} वर्ष</span></div>` : "";
  const run = runningDasha(k.dasha, todayIso);
  const bsOf = (iso) => { try { const b = cal.bsDate(iso); return `वि.सं. ${dv(b.year)} ${cal.monthNames[b.month - 1]}`; } catch { return `ई.सं. ${iso.slice(0, 4)}`; } };
  const names = (lords) => lords.map((g) => B(GRAHA_NAME[g])).join(" वा ");
  const bal = k.dasha.balance;
  let nowText = "", caveat = "";
  if (k.timeKnown) {
    nowText = run
      ? `<p>अहिले ${B(GRAHA_NAME[run.maha.lord])}को महादशा (${bsOf(run.maha.start)} – ${bsOf(run.maha.end)}) चलिरहेको छ। यसभित्र ${B(GRAHA_NAME[run.antar.lord])}को ${W("antar", "अन्तर्दशा")} ${bsOf(run.antar.end)} सम्म रहन्छ।</p>`
      : "";
  } else {
    // The noon Moon stands in for the unknown time: say how much that matters.
    const u = untimedDasha(k, todayIso);
    caveat = u.atBirth.length > 1
      ? `<p class="k-note">जन्म समय थाहा नभएकाले माथिको दशा दिउँसो १२ बजेको चन्द्रमाबाट गनिएको अनुमान हो। त्यस दिन चन्द्रमाले नक्षत्र बदलेकाले जन्मबेलाको दशा ${names(u.atBirth)}को हुन सक्छ, त्यसैले सबै मिति धेरै फरक पर्न सक्छन्।</p>`
      : `<p class="k-note">जन्म समय थाहा नभएकाले माथिको दशा दिउँसो १२ बजेको चन्द्रमाबाट गनिएको अनुमान हो। जन्म समयअनुसार दशाका मिति लगभग ${dv(u.shiftYears.toFixed(1))} वर्षसम्म अगाडि वा पछाडि हुन सक्छन्।</p>`;
    nowText = u.maha.length > 1
      ? `<p>जन्म समयअनुसार अहिले ${names(u.maha)}को महादशा चलिरहेको हुन सक्छ।</p>`
      : u.maha.length === 1
        ? `<p>अहिले ${names(u.maha)}को महादशा चलिरहेको छ। ${u.antar.length === 1 ? `यसभित्र ${names(u.antar)}को अन्तर्दशा चलिरहेको छ।`
          : u.antar.length <= 3 ? `यसभित्र ${names(u.antar)}को अन्तर्दशा चलिरहेको हुन सक्छ।` : "यसभित्रको अन्तर्दशा जन्म समयअनुसार फरक पर्छ।"}</p>`
        : "";
  }
  return `<p class="k-lead">विंशोत्तरी दशा: जन्मदेखि कुन ग्रहको पालो कहिले। तलका अङ्क उमेर हुन्।</p>
<div class="k-dasha${k.timeKnown ? "" : " approx"}" aria-hidden="true"><div class="k-dbar">${bars.join("")}${marker}</div><div class="k-dticks"><span style="left:0">जन्म</span>${ticks.join("")}</div></div>
${caveat}${nowText}<p class="k-note">जन्मबेला ${GRAHA_NAME[bal.lord]}को दशा बाँकी: ${dv(bal.years.toFixed(1))} वर्ष (पूरा ${dv(DASHA_YEARS[bal.lord])} वर्षमध्ये)${k.timeKnown ? "" : "; दिउँसो १२ बजेको अनुमान"}।</p>`;
}

function bhavaHtml(k) {
  const sav = k.ashtakavarga.sav;
  const houses = BHAVA.map((name, i) => ({ i, name, gloss: BHAVA_GLOSS[i], pts: sav[(k.lagna.sign + i) % 12] }));
  const sorted = [...houses].sort((a, b) => b.pts - a.pts);
  const list = (hs) => hs.map((h) => `${esc(h.name)} (${esc(h.gloss)}, ${dv(h.pts)})`).join(", ");
  return `<div class="k-pair">${bhavaSvg(sav, k.lagna.sign)}<div>
<p>गाढा रङ भएको भाव यस कुण्डलीमा बलियो छ, फिक्का भएको कमजोर। अङ्क सर्वाष्टकवर्गका बिन्दु हुन्; २८ भन्दा बढी भए राम्रो मानिन्छ।</p>
<p><b>बलियो:</b> ${list(sorted.slice(0, 3))}</p><p><b>कमजोर:</b> ${list(sorted.slice(-3).reverse())}</p></div></div>`;
}

// A browser keeps the failure of a module it could not fetch, so a second try needs a new address.
let helpTries = 0, helpModule = null;
const readingHelp = () => helpModule ??= engine().then(() => import(`./padhna.js${helpTries ? `?${helpTries}` : ""}`))
  .catch((error) => { helpTries++; helpModule = null; throw error; });

const STATES = `<p class="k-note">उच्च राशिमा ग्रह सबैभन्दा बलियो र नीच राशिमा कमजोर मानिन्छ। वक्री ग्रह आकाशमा उल्टो सरिरहेको देखिन्छ। अस्त ग्रह सूर्यको नजिक भएर देखिँदैन।</p>`;

function tableHtml(k) {
  if (!k.timeKnown) return dayTableHtml(k);
  const rows = GRAHAS.map((g) => {
    const p = k.planets[g];
    const state = [p.dignity && DIGNITY[p.dignity], p.retrograde && "वक्री", p.combust && "अस्त"].filter(Boolean).join(", ");
    const deg = Math.floor(p.deg), min = Math.floor((p.deg - deg) * 60);
    return `<tr><th scope="row">${GRAHA_NAME[g]}</th><td>${RASHI[p.sign]} ${dv(deg)}°${dv(String(min).padStart(2, "0"))}′</td>
<td>${NAKSHATRA[p.nakshatra]} ${dv(p.pada)}</td><td>${dv(p.house)}</td><td>${RASHI[p.navamsha]}</td><td>${state || "—"}</td></tr>`;
  });
  const lag = k.lagna ? `<tr><th scope="row">लग्न</th><td>${RASHI[k.lagna.sign]} ${dv(Math.floor(k.lagna.deg))}°</td><td>${NAKSHATRA[k.lagna.nakshatra]} ${dv(k.lagna.pada)}</td><td>१</td><td>${RASHI[k.lagna.navamsha]}</td><td>—</td></tr>` : "";
  return `<details class="k-table"><summary>ग्रहको पूरा तालिका</summary><div class="k-scroll"><table>
<thead><tr><th>ग्रह</th><th>राशि, अंश</th><th>नक्षत्र, चरण</th><th>भाव</th><th>नवांश</th><th>अवस्था</th></tr></thead>
<tbody>${lag}${rows.join("")}</tbody></table></div>
${STATES}<p class="k-note">भाव लग्नबाट गनिएको। अयनांश: चित्रपक्ष (${dv(k.ayanamsa.toFixed(2))}°)।</p></details>`;
}

/**
 * Without a birth time the table shows everything each planet was in during
 * the day, not the noon position: no degree, चरण or नवांश, which the Moon
 * alone changes several times a day.
 */
function dayTableHtml(k) {
  const charts = dayCharts(k).map((s) => s.chart);
  const all = (f) => [...new Set(charts.map(f))].join(" / ");
  const state = (p) => [p.dignity && DIGNITY[p.dignity], p.retrograde && "वक्री", p.combust && "अस्त"].filter(Boolean).join(", ") || "—";
  const rows = GRAHAS.map((g) => `<tr><th scope="row">${GRAHA_NAME[g]}</th><td>${all((c) => RASHI[c.planets[g].sign])}</td>
<td>${all((c) => NAKSHATRA[c.planets[g].nakshatra])}</td><td>${all((c) => dv(c.planets[g].house))}</td><td>${all((c) => state(c.planets[g]))}</td></tr>`);
  return `<details class="k-table"><summary>ग्रहको पूरा तालिका</summary><div class="k-scroll"><table>
<thead><tr><th>ग्रह</th><th>राशि</th><th>नक्षत्र</th><th>भाव</th><th>अवस्था</th></tr></thead>
<tbody>${rows.join("")}</tbody></table></div>
${STATES}<p class="k-note">जन्म समय नभएकाले त्यस दिनभरि ग्रह जहाँ जहाँ पुगे, ती सबै / ले छुट्याएर देखाइएका छन्; अंश, चरण र नवांश दिइएका छैनन्। भाव चन्द्र राशिबाट गनिएको। अयनांश: चित्रपक्ष (${dv(k.ayanamsa.toFixed(2))}°)।</p></details>`;
}

function manglikHtml(k, name) {
  const st = manglikStatus(k);
  const who = name ? `${esc(name)}को` : "यस";
  // Without a birth time there is no lagna, and the Moon may have changed sign that day.
  const noLagna = k.timeKnown ? "" : `<p class="k-note">जन्म समय नभएकाले लग्नबाट हेर्न सकिएन; चन्द्र र शुक्रबाट मात्र हेरिएको छ।</p>`;
  const houses = (m) => `${m.label}बाट ${m.houses.map((h) => HOUSE_ORDINAL[h - 1]).join(" वा ")}`;
  if (st.verdict === null) {
    return `<p>जन्म समय थाहा नभएकाले ${who} कुण्डलीमा मङ्गल दोष छ वा छैन भन्न सकिँदैन: त्यस दिन ग्रहले राशि बदलेकाले मङ्गल ${houses(st.from[0])} भावमा हुन सक्छ।</p>${noLagna}`;
  }
  const hits = st.from.filter((m) => m.dosha);
  const unsure = st.from.filter((m) => m.dosha === null);
  const unsureText = unsure.length ? ` ${unsure.map((m) => m.label).join(" र ")}बाट हेर्दा त्यस दिन ग्रहले राशि बदलेकाले निश्चित भन्न सकिँदैन।` : "";
  if (!hits.length) return `<p>${who} कुण्डलीमा मङ्गल दोष देखिँदैन।${unsureText}</p>${noLagna}`;
  const where = hits.map(houses).join(", ");
  const light = k.timeKnown ? "लग्नबाट नभएकाले यसलाई हल्का मानिन्छ" : "चन्द्रबाट नभएकाले यसलाई हल्का मानिन्छ";
  return `<p>${who} कुण्डलीमा मङ्गल ${where} भावमा छ${st.verdict ? "; त्यसैले मङ्गल दोष मानिन्छ" : `; ${light}`}।${unsureText}</p>${noLagna}`;
}

function reasonsHtml(reasons) {
  return `<ul class="k-why">${reasons.map((r) => `<li class="${r.effect > 0 ? "plus" : r.effect < 0 ? "minus" : "zero"}"><span aria-hidden="true">${r.effect > 0 ? "▲" : r.effect < 0 ? "▼" : "•"}</span> ${esc(r.text)}</li>`).join("")}</ul>`;
}

function areasHtml(k) {
  // Without a time an area can read differently in different parts of the
  // day: then each part is shown, and the band only when they all agree.
  const areas = lifeAreasOfDay(k);
  const cards = areas.map((a) => {
    const body = a.readings.length === 1 ? reasonsHtml(a.readings[0].reasons)
      : a.readings.map((r) => `<p class="k-when">जन्म ${whenText(r)} भए: <b>${BAND_NAME[r.band]}</b></p>${reasonsHtml(r.reasons)}`).join("");
    return `<details class="k-area ${a.band ?? "unsure"}"><summary><span class="k-an">${esc(a.name)}</span><span class="k-band">${a.band ? BAND_NAME[a.band] : "जन्म समयअनुसार फरक"}</span>
<span class="k-about">${esc(a.about)}</span></summary>${body}
${explainButton("area", "यो पक्ष बुझाइदिनुहोस्", a.id)}</details>`;
  }).join("");
  const split = areas.some((a) => a.readings.length > 1);
  const note = k.lagna
    ? "हरेक पक्ष त्यसको भाव, भावको स्वामी, त्यहाँ बसेका र दृष्टि दिने ग्रह, अष्टकवर्ग र कारक ग्रहबाट हेरिएको हो। कारण हेर्न पक्षमा थिच्नुहोस्।"
    : `जन्म समय नभएकाले भाव चन्द्र राशिबाट गनिएको छ र अष्टकवर्ग समावेश छैन; त्यसैले यो अनुमान कमजोर हुन्छ।${split ? " त्यस दिन ग्रहको स्थिति फेरिएकाले केही पक्ष जन्म समयअनुसार फरक पर्छन्; तिनमा दिनको कुन भागमा जन्म भए के देखिन्छ, छुट्टाछुट्टै दिइएको छ।" : ""} कारण हेर्न पक्षमा थिच्नुहोस्।`;
  const ys = yogasOfDay(k);
  const yogaHtml = ys.length
    ? `<h3 class="k-h3">विशेष योग</h3><ul class="k-yogas">${ys.map((y) => `<li><b>${esc(y.name)}</b> — ${esc(y.text)}${y.when ? ` <span class="k-onlyif">(जन्म ${y.when.map(whenText).join(" वा ")} भए मात्र)</span>` : ""}</li>`).join("")}</ul>`
    : "";
  return `<p class="k-lead">${note}</p><div class="k-areas">${cards}</div>${yogaHtml}`;
}

function explainButton(kind, label, area = "") {
  if (!root.dataset.endpoint) return "";
  return `<div class="k-ai" data-kind="${kind}"${area ? ` data-area="${area}"` : ""}><button type="button" class="k-aibtn">${label}</button>
<span class="k-aisend">थिच्दा जन्म मिति, समय र ठाउँ हाम्रो सर्भरमा पठाइन्छ; नाम पठाइँदैन।</span>
<div class="k-aiout" role="status" aria-live="polite"></div></div>`;
}

function personHtml(k, name) {
  const howto = `<p class="k-howto"><button type="button" class="k-guide">कसरी पढ्ने?</button> कुनै घर थिच्दा त्यसको अर्थ पनि देखिन्छ।</p>`;
  const charts = k.lagna
    ? `<div class="k-pair"><figure>${chartSvg(k.lagna.sign, (g) => k.planets[g].sign, { label: "लग्न कुण्डली" })}<figcaption>लग्न कुण्डली</figcaption>${howto}</figure>${HELP}
<figure class="k-small">${chartSvg(k.lagna.navamsha, (g) => k.planets[g].navamsha, { label: "नवांश कुण्डली", small: true })}<figcaption>${W("navamsha", "नवांश")}</figcaption>${HELP}
<p class="k-note">ल लग्न, सू सूर्य, चं चन्द्र, मं मङ्गल, बु बुध, गु बृहस्पति, शु शुक्र, श शनि, रा राहु, के केतु। सानो अङ्क राशि हो।</p></figure></div>`
    : `<div class="k-pair"><figure>${chartSvg(k.planets.Moon.sign, (g) => k.planets[g].sign, { label: "चन्द्र कुण्डली", lagnaMark: false })}<figcaption>चन्द्र कुण्डली (जन्म समय नभएकाले चन्द्र राशिलाई पहिलो घर मानिएको${dayMoonRange(k.input.date, k.input.place).rashi.length > 1 ? "; त्यस दिन चन्द्रमाले राशि बदलेकाले यो दिउँसो १२ बजेको हो, जन्म समयअनुसार घर एक कोठा सर्छन्" : ""})</figcaption>${howto}</figure>${HELP}
<p class="k-note">सू सूर्य, चं चन्द्र, मं मङ्गल, बु बुध, गु बृहस्पति, शु शुक्र, श शनि, रा राहु, के केतु। सानो अङ्क राशि हो।</p></div>`;
  return `<div class="k-scroll-text"><p class="k-om">॥ स्वस्ति श्री ॥</p>${chinaText(k, name)}${HELP}<p class="k-om">॥ शुभम् ॥</p></div>
${explainButton("overview", "यो चिना सरल भाषामा बुझाइदिनुहोस्")}
${charts}
<h2>जीवनका पक्ष</h2>${areasHtml(k)}
<h2>जीवनको रेखा</h2><div class="k-say">${dashaHtml(k)}${HELP}</div>
${explainButton("period", "अहिलेको दशाबारे बुझाइदिनुहोस्")}
${k.ashtakavarga ? `<h2>बाह्र भाव</h2>${bhavaHtml(k)}` : ""}
<div class="k-say"><h2>${W("mangal", "मङ्गल दोष")}</h2>${manglikHtml(k, name)}${HELP}</div>
${tableHtml(k)}`;
}

function milanHtml(people, groom) {
  const [g, b] = groom === 0 ? people : [people[1], people[0]];
  const res = gunMilan(g.k, b.k);
  const range = gunMilanRange(g.k, b.k);
  const nm = (p, fallback) => esc(p.name || fallback);
  // Without a name, call each person what their result tab calls them, so a
  // swap visibly moves the people between the roles.
  const who = (p) => nm(p, p === people[0] ? "तपाईं" : "जोडी");
  // An unknown birth time leaves the Moon's नक्षत्र open when it moved that day.
  const untimed = [g, b].filter((p) => !p.k.timeKnown).map(who);
  const rangeNote = range.min === range.max ? ""
    : `<p class="k-note">${untimed.join(" र ")}को जन्म समय थाहा नभएकाले चन्द्रमालाई दिउँसो १२ बजेको स्थानमा राखेर गणना गरिएको छ। त्यस दिन चन्द्रमाले नक्षत्र वा राशि बदलेकाले जन्म समय अनुसार गुण ${dv(range.min)} देखि ${dv(range.max)} सम्म हुन सक्छ।</p>`;
  const rows = res.kootas.map((k, i) => {
    const dots = Array.from({ length: k.max }, (_, j) => `<i class="${k.score >= j + 1 ? "on" : k.score > j ? "half" : ""}"></i>`).join("");
    return `<li><span class="k-kn">${k.koota} <small>${KOOTA_GLOSS[i]}</small></span><span class="k-dots" aria-hidden="true">${dots}</span>
<span class="k-ks">${dv(k.max)} मा ${dv(k.score)}</span><span class="k-kw">${esc(k.groom)} · ${esc(k.bride)}</span></li>`;
  });
  const dosha = people.map((p) => manglikStatus(p.k).verdict);
  const doshaText = dosha.includes(null)
    ? `${people.map((p, i) => `${who(p)}को कुण्डलीमा मङ्गल दोष ${dosha[i] === null ? "जन्म समय नभएकाले निश्चित भन्न सकिँदैन" : dosha[i] ? "छ" : "देखिँदैन"}`).join("; ")}।`
    : dosha[0] && dosha[1] ? "दुवैको कुण्डलीमा मङ्गल दोष भएकाले परम्परामा यसलाई मिलेको मानिन्छ।"
    : dosha[0] || dosha[1] ? `मङ्गल दोष ${who(people[dosha[0] ? 0 : 1])}को कुण्डलीमा मात्र छ।`
    : "कसैको कुण्डलीमा मङ्गल दोष देखिँदैन।";
  return `<h2>गुण मिलन</h2>
<p class="k-roles">वर: <b>${who(g)}</b> · कन्या: <b>${who(b)}</b> <button type="button" class="k-swap">साट्नुहोस्</button></p>
<p class="k-big">छत्तीस गुणमध्ये ${B(dv(res.total))} मिल्छन्।</p>${rangeNote}
<ul class="k-koota">${rows.join("")}</ul>
<p>परम्परामा अठार वा बढी गुण मिले विवाह हुन सक्ने मानिन्छ। ${doshaText}</p>
${explainButton("match", "यो मिलन सरल भाषामा बुझाइदिनुहोस्")}`;
}

// ------------------------------------------------------------------ run

let current = null;

function render() {
  const { people, groom } = current;
  const out = $("#k-result");
  const pair = people.length === 2;
  const label = (p, i) => (p.name ? `${esc(p.name)}को चिना` : i === 0 ? "तपाईंको चिना" : "जोडीको चिना");
  out.innerHTML = `${pair ? `<div class="k-tabs" role="tablist">${people.map((p, i) => `<button type="button" role="tab" class="k-rtab" aria-selected="${i === 0}" data-i="${i}">${label(p, i)}</button>`).join("")}<button type="button" role="tab" class="k-rtab" aria-selected="false" data-i="m">गुण मिलन</button></div>` : ""}
${people.map((p, i) => `<section class="k-person" data-i="${i}"${i ? " hidden" : ""}>${personHtml(p.k, p.name)}</section>`).join("")}
${pair ? `<section class="k-person" data-i="m" hidden>${milanHtml(people, groom)}</section>` : ""}`;
  out.hidden = false;
}

let writing = false;
$("#k-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (writing) return;
  writing = true;
  try { await write(); } finally { writing = false; }
});
async function write() {
  // A place still being looked up comes first; otherwise nothing waits.
  const jobs = [...looking.values()];
  if (jobs.length) await Promise.all(jobs.map((job) => job.go()));
  if (root.dataset.pair && !filled(forms[1])) delete root.dataset.pair;
  const active = root.dataset.pair ? forms : forms.slice(0, 1);
  const given = [], people = [];
  for (const [i, fs] of active.entries()) {
    const r = readPerson(fs);
    if (r.error) {
      showPerson(i);
      $(".k-err", fs).textContent = r.error;
      $(`[name=${r.field}]`, fs)?.focus();
      return;
    }
    given.push(r.value);
  }
  if (!kundali) {
    // On a slow line the reader may be done before the engine is there.
    const button = $(".k-submit", root), label = button.textContent;
    $$(".k-err", root).forEach((n) => { n.textContent = ""; });
    button.textContent = "चिना लेखिँदै छ…";
    try { await engine(); } catch {
      $(".k-err", forms.find((f) => !f.hidden)).textContent = "गणना गर्ने भाग ल्याउन सकिएन। इन्टरनेट जडान जाँचेर फेरि थिच्नुहोस्।";
      return;
    } finally { button.textContent = label; }
  }
  for (const [i, fs] of active.entries()) {
    let k;
    try {
      k = kundali(given[i], { bsDate: cal.bsDate, namakshar });
    } catch {
      // Dates at the very edge of the calendar table, or a place where the
      // sun does not rise that day, cannot be worked out.
      showPerson(i);
      $(".k-err", fs).textContent = "यो मिति, समय र ठाउँको चिना गणना गर्न सकिएन। मिति र ठाउँ जाँच्नुहोस्।";
      $("[name=date]", fs).focus();
      return;
    }
    people.push({ ...given[i], k });
  }
  const previous = current;
  current = { people, groom: current?.groom ?? 0 };
  try {
    render();
  } catch {
    // Never leave an earlier chart on screen as if it were this one.
    current = previous;
    $("#k-result").hidden = true;
    showPerson(0);
    $(".k-err", forms[0]).textContent = "यो चिना देखाउन सकिएन। मिति, समय र ठाउँ जाँचेर फेरि प्रयास गर्नुहोस्।";
    return;
  }
  save();
  $(".k-forget", root).hidden = false;
  fold(people);
  readingHelp().catch(() => {});
}

$("#k-result").addEventListener("click", async (e) => {
  const tab = e.target.closest(".k-rtab");
  if (tab) {
    $$(".k-rtab").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
    $$(".k-person").forEach((s) => { s.hidden = s.dataset.i !== tab.dataset.i; });
    return;
  }
  if (e.target.closest(".k-swap")) {
    current.groom = 1 - current.groom;
    const sec = $('.k-person[data-i="m"]');
    sec.innerHTML = milanHtml(current.people, current.groom);
    return;
  }
  const asked = e.target.closest(".k-h, .k-word, .k-guide, .k-help-close");
  if (asked) {
    const { k } = current.people[Number(asked.closest(".k-person").dataset.i)];
    try { (await readingHelp()).help(asked, k, { reasonsHtml, today: todayIso }); }
    catch {
      const panel = $(".k-help", asked.closest(".k-scroll-text, .k-pair, .k-say"));
      panel.textContent = "अर्थ ल्याउन सकिएन। इन्टरनेट जाँचेर फेरि थिच्नुहोस्।";
      panel.hidden = false;
    }
    return;
  }
  const btn = e.target.closest(".k-aibtn");
  if (btn) {
    const box = btn.closest(".k-ai");
    const person = box.closest(".k-person");
    const who = person.dataset.i === "m" ? current.people : [current.people[Number(person.dataset.i)]];
    const { explainChart } = await import("./explain.js");
    explainChart(root.dataset.endpoint, box, box.dataset.kind, who, current.groom, box.dataset.area);
  }
});

// The engine and the reading help come while the form is being filled in, so that working out the chart asks for nothing.
for (const touch of ["focusin", "input"]) $("#k-form").addEventListener(touch, () => readingHelp().catch(() => {}), { once: true });

// The chart is one stop for the keyboard; the arrows walk through its houses.
$("#k-result").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { $(".k-help:not([hidden]) .k-help-close", root)?.click(); return; }
  const house = e.target.closest(".k-h");
  if (!house) return;
  const step = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key];
  if (step) {
    const next = $(`.k-h[data-h="${(Number(house.dataset.h) - 1 + step + 12) % 12 + 1}"]`, house.ownerSVGElement);
    house.setAttribute("tabindex", "-1"); next.setAttribute("tabindex", "0"); next.focus({ preventScroll: true });
  } else if (e.key === "Enter" || e.key === " ") house.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  else return;
  e.preventDefault();
});

if (restore()) {
  $(".k-forget", root).hidden = false;
  showPerson(0);
  readingHelp().catch(() => {}); // everything is filled in: the button may be pressed at once
}
// The page ships the form disabled; only now can it be used, and the submit
// handler above keeps it from ever being sent.
$(".k-all", root).disabled = false;
root.classList.add("ready");
