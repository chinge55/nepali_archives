// Places beyond the list on the page: any country, a few well-known cities, or coordinates. Loaded only when a
// reader types something the page does not know, or opens the map (naksa.js).

import { devanagari as dv } from "./engine/bs-core.mjs";

const root = document.querySelector("#kundali");
const base = new URL(`${root.dataset.map}/`, new URL("..", import.meta.url));
const once = new Map();
function get(path, kind) {
  if (!once.has(path)) {
    const answer = fetch(new URL(path, base)).then((r) => {
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r[kind]();
    });
    answer.catch(() => once.delete(path)); // a broken line may be tried again
    once.set(path, answer);
  }
  return once.get(path);
}

let world;
export async function getWorld() {
  if (!world) {
    const d = await get("desh.json", "json");
    const list = d.countries.map(([cc, en, ne, zones, box, view = box]) => ({ cc, en, ne, zones, box, view }));
    world = { list, by: new Map(list.map((c) => [c.cc, c])), often: d.often, cities: d.cities };
  }
  return world;
}

/** One country with its borders, unpacked: { ...country, units: [{ name, rings, box }], arcs, towns, … }. */
export async function getCountry(cc) {
  get(`${cc}.json`, "json").catch(() => {}); // both files at once: a slow line has long round trips
  const about = (await getWorld()).by.get(cc);
  if (about.units) return about;
  const d = await get(`${cc}.json`, "json");
  const open = (nums) => {
    const pts = [];
    for (let i = 0, x = 0, y = 0; i < nums.length; i += 2) pts.push([(x += nums[i]) / d.k, (y += nums[i + 1]) / d.k]);
    return pts;
  };
  const arcs = d.a.map(open), uses = arcs.map(() => 0);
  about.units = d.u.map(([name, rings]) => {
    const shapes = rings.map((ids) => ids.flatMap((i) => {
      uses[i < 0 ? ~i : i] += 1;
      return (i < 0 ? arcs[~i].slice().reverse() : arcs[i]).slice(0, -1);
    }));
    return { name, rings: shapes, box: boxOf(shapes.flat()) };
  });
  about.slack = Math.max(.009, 8 / d.k);
  about.coast = arcs.filter((_, i) => uses[i] === 1);
  about.inner = arcs.filter((_, i) => uses[i] > 1);
  about.rivers = d.r.map(open);
  about.towns = d.t.map(town);
  about.main = cc === "NP" ? about.towns.filter((t) => !t.peak && /[ऀ-ॿ]/.test(t.name)) : null; // the towns named in Nepali
  about.size = d.g;
  about.squares = new Map((d.q ? d.q.split(" ") : []).map((key) => [key, null]));
  return about;
}
const town = ([name, lat, lon, zone]) => ({ name: name.replace(/^\^/, ""), peak: name[0] === "^", lat: lat / 1000, lon: lon / 1000, zone: Number(zone) || 0 });

/** Fetch the places of the squares that touch `box` (west, south, east, north). True when any were new. */
export async function getSquares(country, [w, s, e, n], most = 20) {
  const wanted = [];
  if (country.size) {
    const at = (v) => Math.floor(v / country.size);
    for (let i = at(w); i <= at(e); i++) for (let j = at(s); j <= at(n); j++) if (country.squares.get(`${i}_${j}`) === null) wanted.push(`${i}_${j}`);
  }
  if (!wanted.length || wanted.length > most) return false;
  await Promise.all(wanted.map(async (key) => {
    const text = await get(`${country.cc}/${key}.txt`, "text");
    if (country.squares.get(key) === null) {
      country.squares.set(key, true);
      country.towns.push(...text.split("\n").map((line) => town(line.split("\t"))));
    }
  }));
  return true;
}

function boxOf(points) {
  let w = 999, s = 999, e = -999, n = -999;
  for (const [x, y] of points) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return [w, s, e, n];
}
export const within = ([w, s, e, n], lon, lat) => lon >= w && lon <= e && lat >= s && lat <= n;
/** A country that lies across the date line is drawn beyond 180°: bring a longitude to its side. */
export const near = (country, lon) => {
  const mid = (country.box[0] + country.box[2]) / 2;
  return lon + 360 * Math.round((mid - lon) / 360);
};
export const plainLon = (lon) => ((lon + 540) % 360) - 180;

function unitAt(country, lon, lat) {
  return country.units.find(({ box, rings }) => {
    if (!within(box, lon, lat)) return false;
    let odd = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j], [x2, y2] = ring[i];
        if ((y1 > lat) !== (y2 > lat) && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) odd = !odd;
      }
    }
    return odd;
  }) ?? null;
}

/**
 * The province or district a point lies in, or null outside the country. The lines are drawn a little plainer than
 * the land is, so a point beside the country (a kilometre, more where a large
 * country is drawn plainly) still counts: the top of सगरमाथा stands on the line.
 */
export function unitOf(country, lon, lat) {
  const r = country.slack;
  for (const [dx, dy] of [[0, 0], [0, -r], [0, r], [-r, 0], [r, 0]]) {
    const unit = unitAt(country, lon + dx, lat + dy);
    if (unit) return unit;
  }
  return null;
}

const KM = 111.2;
function nearest(towns, lon, lat, peaks = false) {
  let best = null, least = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  for (const t of towns) {
    if (t.peak && !peaks) continue;
    const d = Math.hypot((t.lon - lon) * k, t.lat - lat);
    if (d < least) { least = d; best = t; }
  }
  return best && { town: best, km: least * KM, dir: Math.atan2((lon - best.lon) * k, lat - best.lat) };
}
const SIDES = ["उत्तर", "उत्तरपूर्व", "पूर्व", "दक्षिणपूर्व", "दक्षिण", "दक्षिणपश्चिम", "पश्चिम", "उत्तरपश्चिम"];
const from = (name) => (/[ऀ-ॿ]$/.test(name) ? `${name}बाट` : `${name} बाट`);

/** Where a point is, in words, with the clock of the nearest town: { name, close, zone, unit }. */
export function describe(country, lon, lat) {
  const unit = unitOf(country, lon, lat), nepal = country.cc === "NP";
  const best = nearest(country.main ?? country.towns, lon, lat);
  const close = nepal ? nearest(country.towns, lon, lat, true) : null; // a village or a peak
  const parts = [!unit && !(best?.km < 5) ? `${country.ne}को सिमाना बाहिर` : nepal && unit ? `${unit.name} जिल्ला` : country.ne];
  if (!nepal && unit?.name && best?.town.name !== unit.name) parts.push(unit.name);
  if (best) {
    parts.push(best.km < 2.5 ? best.town.name : `${from(best.town.name)} ${dv(Math.round(best.km))} कि.मि. ${SIDES[(Math.round(best.dir / (Math.PI / 4)) + 8) % 8]}`);
  }
  const clock = country.zones.length > 1 ? nearest(country.towns, lon, lat)?.town.zone ?? 0 : 0;
  return { name: parts.join(", "), close: close && close.km < 6 && close.town !== best.town ? close.town.name : "", zone: country.zones[clock], unit };
}

/** The country a point lies in; at sea null, or with `guess` the one whose waters it may be. */
export async function countryAt(lon, lat, guess = false) {
  const area = ({ box: [w, s, e, n] }) => (e - w) * (n - s);
  const { list } = await getWorld();
  const maybe = list.filter((c) => within(c.box, near(c, lon), lat)).sort((a, b) => (b.cc === "NP") - (a.cc === "NP") || area(a) - area(b));
  for (const c of maybe.slice(0, 5)) if ((c.cc === "NP" ? unitOf : unitAt)(await getCountry(c.cc), near(c, lon), lat)) return c;
  return (guess && maybe[0]) || null;
}

/** Everything the chart needs to know of a point. The square below it is fetched first, for the nearest names and clock. */
export async function pinAt(country, lon, lat) {
  await getCountry(country.cc);
  if (!unitOf(country, near(country, lon), lat)) country = await countryAt(lon, lat).catch(() => null) ?? country;
  const x = near(country, lon), r = Math.min(.2, (country.size ?? 1) / 4);
  await getSquares(country, [x - r, lat - r, x + r, lat + r]).catch(() => {}); // the larger towns are enough to go on
  const { name, zone } = describe(country, x, lat);
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(plainLon(lon) * 1e4) / 1e4, cc: country.cc, zone, name };
}

const digits = (s) => s.replace(/[०-९]/g, (d) => "०१२३४५६७८९".indexOf(d)).trim();
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
/** Coordinates as people copy them: 28.49, 83.55 · 28.49° N 83.55° E · 28°29'32"N 83°33'11"E · a map link. */
function coordinates(text) {
  const s = digits(text), link = s.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/) || s.match(/[@=/](-?\d+\.\d+),\+?(-?\d+\.\d+)/);
  let pair = link ? [Number(link[1]), Number(link[2])] : null;
  if (!pair) {
    const part = String.raw`(-?\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*['′’]\s*)?(?:(\d+(?:\.\d+)?)\s*(?:"|″|”|'')\s*)?`;
    const m = s.match(new RegExp(`^\\s*${part}([NSns]?)[\\s,;]+${part}([EWew]?)\\s*$`));
    if (!m || !(m[4] || m[8] || (m[1] + m[5]).includes("."))) return null;
    const value = (d, mi, sec, side) => (Number(d) + Math.sign(Number(d) || 1) * ((Number(mi) || 0) / 60 + (Number(sec) || 0) / 3600)) * (/[SWsw]/.test(side) ? -1 : 1);
    pair = [value(m[1], m[2], m[3], m[4]), value(m[5], m[6], m[7], m[8])];
  }
  return Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180 ? pair : null;
}

/** What a typed text can mean beyond Nepal's list: { pin }, or { countries: […] } to choose from. */
export async function lookUp(text) {
  const pair = coordinates(text);
  if (pair) {
    const country = await countryAt(pair[1], pair[0], true);
    return { pin: country ? await pinAt(country, pair[1], pair[0]) : { lat: pair[0], lon: pair[1] } };
  }
  const w = await getWorld(), t = plain(text);
  const word = (s) => plain(s).split(/[\s()]+/);
  const city = w.cities.find(([ne, en]) => ne === text.trim() || plain(en) === t || word(en).includes(t) || plain(en).startsWith(`${t} `));
  if (city) {
    const [ne, , cc, lat, lon, zone] = city, c = w.by.get(cc);
    return { pin: { lat, lon, cc, zone: c.zones[zone], name: ne === c.ne ? ne : `${c.ne}, ${ne}` } };
  }
  const exact = w.list.filter((c) => c.ne === text.trim() || plain(c.en) === t);
  const some = w.list.filter((c) => c.ne.startsWith(text.trim()) || word(c.ne).includes(text.trim()) || plain(c.en).startsWith(t) || word(c.en).includes(t));
  return { countries: (exact.length ? exact : some).slice(0, 4) };
}
