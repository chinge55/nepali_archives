// The birthplace map: a line drawing of one country that moves below a pin fixed in the middle. Loaded only when the
// reader opens it. Every line and name comes from our own files (thau.js); nothing is asked of a map company.

import { countryAt, describe, getCountry, getSquares, getWorld, near, pinAt, plainLon, unitOf, within } from "./thau.js";

const css = document.createElement("link");
css.rel = "stylesheet";
css.href = new URL("naksa.css", import.meta.url).href;
const styled = new Promise((done) => { css.onload = css.onerror = done; });
document.head.append(css);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const RAD = Math.PI / 180;
const toY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD; // Mercator, in degrees
const toLat = (y) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;
const NEAREST = 2600; // pixels to a degree: about 23 to a kilometre
const POLAR = 66;     // beyond it the sun does not rise every day, and the चिना cannot be worked out

let box, view, country, busy = 0;
let moved = false; // a place is taken only after the reader has moved the map to it
const $ = (sel) => box.querySelector(sel);

function build(world) {
  box = document.createElement("dialog");
  box.className = "k-map";
  box.setAttribute("aria-label", "जन्मस्थानको नक्सा");
  const option = (c) => `<option value="${c.cc}">${esc(c.ne)}</option>`;
  const sorted = [...world.list].sort((a, b) => a.ne.localeCompare(b.ne, "ne"));
  box.innerHTML = `<form method="dialog" class="k-map-top"><label><span>देश वा भूभाग</span><select>
<optgroup label="धेरै खोजिने">${world.often.map((cc) => option(world.by.get(cc))).join("")}</optgroup>
<optgroup label="सबै">${sorted.map(option).join("")}</optgroup></select></label>
<button class="k-map-close">बन्द गर्नुहोस्</button></form>
<div class="k-land"><canvas tabindex="0" role="application" aria-label="नक्सा। तीरका बटनले सार्नुहोस्, + र − ले नजिक र टाढा गर्नुहोस्।"></canvas>
<svg class="k-pin" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 36.5C14 36.5 26 22.6 26 13.6A12 12 0 0 0 2 13.6C2 22.6 14 36.5 14 36.5Z"/><circle cx="14" cy="13.6" r="4.2"/></svg>
<div class="k-zoom"><button type="button" data-z="2" aria-label="नजिक">+</button><button type="button" data-z=".5" aria-label="टाढा">−</button></div>
<p class="k-map-wait" role="status"></p></div>
<div class="k-spot"><p class="k-where" aria-live="polite"></p><p class="k-near"></p>
<div class="k-map-end"><label><span>ठाउँको नाम (ऐच्छिक)</span><input type="text" autocomplete="off" placeholder="ठाउँको नाम"></label>
<button type="button" class="k-submit">यही ठाउँ राख्नुहोस्</button></div>
<p class="k-credit">सिमाना ठाउँ चिन्न सजिलो होस् भनेर मात्र कोरिएको हो। रेखा: नापी विभाग (<a href="https://data.humdata.org/dataset/cod-ab-npl">HDX</a>, <a href="https://creativecommons.org/licenses/by/3.0/igo/">CC BY-IGO</a>) र <a href="https://www.naturalearthdata.com/">Natural Earth</a>। नाम: <a href="https://www.geonames.org/">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)।</p></div>`;
  document.querySelector("#kundali").append(box);
  $("select").addEventListener("change", (e) => show(e.target.value));
  $(".k-zoom").addEventListener("click", (e) => { const z = e.target.closest("button")?.dataset.z; if (z) zoom(Number(z)); });
  steer($("canvas"));
  new ResizeObserver(() => { if (box.open) draw(); }).observe($(".k-land"));
}

// ---- moving

function steer(canvas) {
  const fingers = new Map();
  let spread = 0;
  const middle = () => { const p = [...fingers.values()]; return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]; };
  const width = () => { const [a, b] = [...fingers.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    spread = width();
    box.classList.add("moving");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    const [x0, y0] = middle();
    moved = true;
    fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    const [x1, y1] = middle(), now = width();
    view.x -= (x1 - x0) / view.k;
    view.y += (y1 - y0) / view.k;
    if (spread && now) zoom(now / spread, x1, y1);
    spread = now;
    draw();
  });
  const lift = (e) => { fingers.delete(e.pointerId); spread = width(); if (!fingers.size) { box.classList.remove("moving"); draw(); } };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 160), e.offsetX, e.offsetY); }, { passive: false });
  canvas.addEventListener("dblclick", (e) => zoom(2, e.offsetX, e.offsetY));
  canvas.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (step) { moved = true; const far = e.shiftKey ? 120 : 24; view.x += (step[0] * far) / view.k; view.y += (step[1] * far) / view.k; draw(); }
    else if (e.key === "+" || e.key === "=") zoom(1.5);
    else if (e.key === "-") zoom(1 / 1.5);
    else return;
    e.preventDefault();
  });
}
/** Come nearer or go farther, holding the point (px, py) of the map where it is. */
function zoom(by, px, py) {
  const { clientWidth: w, clientHeight: h } = $("canvas");
  if (px !== undefined) moved = true;
  const k = Math.min(NEAREST, Math.max(fit(country.box) / 2, view.k * by));
  const dx = (px ?? w / 2) - w / 2, dy = (py ?? h / 2) - h / 2;
  view.x += dx / view.k - dx / k;
  view.y -= dy / view.k - dy / k;
  view.k = k;
  draw();
}
function fit([w, s, e, n]) {
  const { clientWidth, clientHeight } = $("canvas");
  return Math.min(NEAREST, clientWidth / (e - w), clientHeight / (toY(n) - toY(s))) * .92;
}
const at = () => [view.x, toLat(view.y)];

// ---- drawing

let waiting = false;
function draw() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => { waiting = false; if (box.open && country?.units) paint(); });
}
const trace = (path, points) => points.forEach(([x, y], i) => path[i ? "lineTo" : "moveTo"](x, -toY(y)));
function pathsOf(c) {
  if (!c.paths) {
    const make = (lists, close) => { const p = new Path2D(); for (const l of lists) { trace(p, l); if (close) p.closePath(); } return p; };
    c.paths = { land: make(c.units.flatMap((u) => u.rings), true), coast: make(c.coast), inner: make(c.inner), rivers: make(c.rivers) };
  }
  return c.paths;
}
function paint() {
  const canvas = $("canvas"), pen = canvas.getContext("2d"), style = getComputedStyle(box);
  const color = (name) => style.getPropertyValue(name).trim();
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const { x, y, k } = view, paths = pathsOf(country);
  pen.setTransform(dpr, 0, 0, dpr, 0, 0);
  pen.clearRect(0, 0, w, h);
  pen.setTransform(k * dpr, 0, 0, k * dpr, (w / 2 - x * k) * dpr, (h / 2 + y * k) * dpr);
  pen.lineJoin = "round";
  pen.fillStyle = color("--k-land");
  pen.fill(paths.land);
  for (const [path, ink, wide] of [[paths.rivers, "--k-river", 1], [paths.inner, "--k-border", .8], [paths.coast, "--k-coast", 1.5]]) {
    pen.strokeStyle = color(ink);
    pen.lineWidth = wide / k;
    pen.stroke(path);
  }
  pen.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Names: a district where it has the room, towns by their size, never one over another.
  const taken = [[w / 2 - 15, h / 2 - 38, w / 2 + 15, h / 2 + 4], [w - 64, h - 124, w, h]]; // the pin, the two buttons
  const free = (b) => b[0] > 2 && b[2] < w - 2 && b[1] > 2 && b[3] < h - 2 && taken.every((t) => b[2] < t[0] || b[0] > t[2] || b[3] < t[1] || b[1] > t[3]);
  const X = (lon) => w / 2 + (lon - x) * k, Y = (lat) => h / 2 - (toY(lat) - y) * k;
  const font = style.fontFamily, seen = [x - w / 2 / k, toLat(y - h / 2 / k), x + w / 2 / k, toLat(y + h / 2 / k)];
  const far = seen[2] - seen[0] > 2.4;
  let left = Math.round((w * h) / 8000);
  pen.textBaseline = "middle";
  const marks = [];
  for (const t of country.towns) {
    if (!left) break;
    if (!within(seen, t.lon, t.lat) || (far && country.main && !country.main.includes(t))) continue;
    pen.font = `${country.main?.includes(t) ? 600 : 400} 13px ${font}`;
    const px = X(t.lon), py = Y(t.lat), wide = pen.measureText(t.name).width;
    const put = [px + 6, px - 6 - wide].find((tx) => free([Math.min(tx, px) - 3, py - 10, Math.max(tx + wide, px) + 3, py + 10]));
    if (put === undefined) continue;
    taken.push([Math.min(put, px) - 3, py - 10, Math.max(put + wide, px) + 3, py + 10]);
    marks.push([t, px, py, put, pen.font]);
    left -= 1;
  }
  pen.fillStyle = color("--k-faint");
  pen.font = `400 13px ${font}`;
  for (const u of country.units) {
    const [uw, us, ue, un] = u.box, wide = pen.measureText(u.name).width, cx = X((uw + ue) / 2), cy = Y((us + un) / 2);
    if (!u.name || (ue - uw) * k < wide * 1.15) continue;
    const b = [cx - wide / 2, cy - 10, cx + wide / 2, cy + 10];
    if (free(b)) { taken.push(b); pen.fillText(u.name, b[0], cy + 1); }
  }
  pen.lineWidth = 3;
  pen.strokeStyle = color("--k-land");
  for (const [t, px, py, tx, face] of marks) {
    pen.font = face;
    pen.fillStyle = color("--k-ink");
    pen.beginPath();
    if (t.peak) { pen.moveTo(px - 4, py + 3); pen.lineTo(px, py - 4); pen.lineTo(px + 4, py + 3); pen.closePath(); } else pen.arc(px, py, 2.2, 0, 7);
    pen.fill();
    pen.strokeText(t.name, tx, py + 1);
    pen.fillText(t.name, tx, py + 1);
  }
  tell();
  clearTimeout(settled);
  settled = setTimeout(async () => {
    const c = country;
    // Beyond the border the words and the clock are those of the country that lies there.
    const [lon, lat] = at();
    if (moved && !unitOf(c, lon, lat)) {
      const there = await countryAt(plainLon(lon), lat).catch(() => null);
      if (c === country && lon === view.x && there !== c) { beyond = there && { x: view.x, y: view.y, country: there }; tell(); }
    }
    if (c.size && (seen[2] - seen[0]) < Math.min(6, c.size * (c.main ? 2.6 : 1.2)) && await getSquares(c, seen).catch(() => false) && c === country) draw();
  }, 180);
}
let settled = 0, beyond = null;

let sentence = () => "", put = () => {};
function tell() {
  if (!moved) {
    $(".k-where").textContent = "नक्सा सारेर पिनलाई जन्मेको ठाउँमा ल्याउनुहोस्।";
    $(".k-near").textContent = "+ थिचे वा दुई औँलाले फैलाए गाउँका नाम देखिन्छन्।";
    $(".k-submit").disabled = true;
    return;
  }
  const [lon, lat] = at(), c = beyond?.x === view.x && beyond.y === view.y ? beyond.country : country;
  const where = describe(c, near(c, lon), lat), polar = Math.abs(lat) > POLAR;
  $(".k-where").textContent = where.name;
  $(".k-near").textContent = polar ? "यति उत्तर वा दक्षिणमा सूर्य सधैँ नउदाउने हुनाले चिना निकाल्न मिल्दैन।"
    : [where.close && `नजिकको ठाउँ: ${where.close}।`, sentence({ cc: c.cc, zone: where.zone })].filter(Boolean).join(" ");
  $(".k-submit").disabled = polar;
}

/** Turn to a country, and to a point of it when one is given. */
async function show(cc, lon, lat) {
  const mine = ++busy, wait = $(".k-map-wait");
  wait.textContent = "नक्सा आउँदै छ…";
  $("select").value = cc;
  $(".k-submit").disabled = true;
  try {
    const c = await getCountry(cc);
    if (mine !== busy) return;
    country = c;
    moved = lon !== undefined;
    wait.textContent = "";
    const [w, s, e, n] = c.view, all = fit(c.view);
    view = lon === undefined ? { x: (w + e) / 2, y: (toY(s) + toY(n)) / 2, k: all }
      : { x: near(c, lon), y: toY(lat), k: Math.max(all, Math.min(700, $("canvas").clientWidth / .7)) };
    draw();
  } catch {
    if (mine === busy) wait.textContent = "नक्सा आउन सकेन। इन्टरनेट जडान जाँचेर देश फेरि छान्नुहोस्।";
  }
}

/**
 * Open the map. `start` is { cc, lon, lat } (all optional), `clock` puts the clock of a place in words, and `done`
 * gets the chosen place: { lat, lon, cc, zone, name }.
 */
export async function openMap(start, clock, done) {
  getCountry(start.cc ?? "NP").catch(() => {});
  const world = await getWorld();
  await styled;
  if (!box) build(world);
  sentence = clock;
  $("input").value = "";
  if (box.showModal) box.showModal(); else box.setAttribute("open", "");
  put = async () => {
    const button = $(".k-submit"), [lon, lat] = at(), given = $("input").value.trim();
    button.disabled = true;
    const pin = await pinAt(country, lon, lat);
    button.disabled = false;
    if (box.close) box.close(); else box.removeAttribute("open");
    done({ ...pin, ...(given ? { name: given } : {}) });
  };
  $(".k-submit").onclick = () => put();
  await show(start.cc ?? "NP", start.lon, start.lat);
  $("canvas").focus({ preventScroll: true });
}
