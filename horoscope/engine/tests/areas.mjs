import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AREAS, lifeAreas, lifeAreasOfDay, neechaBhanga, yogas, yogasOfDay } from "../areas.mjs";
import { kundali } from "../kundali.mjs";

const ref = JSON.parse(readFileSync(new URL("./fixtures/kundali-reference.json", import.meta.url), "utf8"));
const a = kundali(ref.charts.a.input);
const b = kundali(ref.charts.b.input);

test("every area is read, with a band that follows its score and reasons that add up to it", () => {
  for (const chart of [a, b, kundali({ ...ref.charts.a.input, time: null })]) {
    const areas = lifeAreas(chart);
    assert.equal(areas.length, AREAS.length);
    for (const area of areas) {
      assert.equal(area.score, area.reasons.reduce((s, r) => s + r.effect, 0), area.id);
      assert.equal(area.band, area.score >= 3 ? "strong" : area.score <= -2 ? "attention" : "mixed");
      assert.ok(area.reasons.length > 0, area.id);
      for (const r of area.reasons) assert.match(r.text, /^[^\d]*$/u, `no Latin digits: ${r.text}`);
    }
  }
});

test("no area reads lifespan or health", () => {
  assert.ok(AREAS.every((area) => area.house !== 8));
  assert.ok(AREAS.every((area) => !/स्वास्थ्य|रोग|आयु/u.test(area.name)));
});

test("the house lord's placement drives the reading", () => {
  const byId = (chart) => Object.fromEntries(lifeAreas(chart).map((x) => [x.id, x]));
  const A = byId(a);
  // कन्या लग्न: the 7th lord मङ्गल sits in the 6th, a दुःस्थान.
  assert.equal(A.marriage.band, "attention");
  assert.ok(A.marriage.reasons.some((r) => r.effect === -2 && r.text.includes("छैटौँ भावमा (दुःस्थान)")));
  // The 11th lord सूर्य is in its own house.
  assert.ok(A.gains.reasons.some((r) => r.effect === 2 && r.text.includes("आफ्नै भावमा")));
  // मकर लग्न: the 3rd lord बृहस्पति is exalted in the 7th, a केन्द्र.
  const B = byId(b);
  assert.equal(B.courage.band, "strong");
  assert.ok(B.home.reasons.some((r) => r.text.includes("४१ बिन्दु")));
});

test("a cancelled debilitation is named and scores nothing", () => {
  // चन्द्र नीच in वृश्चिक: its lord मङ्गल is in the 7th, a केन्द्र.
  assert.equal(neechaBhanga(b, "Moon"), "Mars");
  // मङ्गल नीच in कर्कट: its lord चन्द्र is in the 11th, so that does not count;
  // शनि, lord of मकर where मङ्गल is exalted, is in the lagna.
  assert.equal(neechaBhanga(b, "Mars"), "Saturn");
  assert.equal(neechaBhanga(a, "Moon"), null);
  const home = lifeAreas(b).find((x) => x.id === "home");
  const line = home.reasons.find((r) => r.text.includes("नीचभङ्ग"));
  assert.equal(line.effect, 0);
});

test("the Moon as helper counts only from the lagna, never from itself", () => {
  // मङ्गल नीच in कर्कट, its lord चन्द्र in the 11th, शनि (lord of मकर) in the 3rd,
  // the 5th from the Moon.
  const planet = (sign, house, dignity = "neutral") => ({ sign, house, dignity });
  const chart = {
    lagna: { sign: 0 },
    planets: { Mars: planet(3, 4, "debilitated"), Moon: planet(10, 11), Saturn: planet(2, 3) },
  };
  assert.equal(neechaBhanga(chart, "Mars"), null);
  chart.planets.Moon = planet(9, 10); // चन्द्र in the 10th from the lagna: a केन्द्र
  assert.equal(neechaBhanga(chart, "Mars"), "Moon");
});

test("a planet never cancels its own debilitation (बुध in मीन)", () => {
  const planet = (sign, house, dignity = "neutral") => ({ sign, house, dignity });
  // बुध नीच in मीन in the 1st (a केन्द्र); बृहस्पति, lord of मीन, in the 3rd,
  // the 11th from the Moon in मिथुन.
  const chart = {
    lagna: { sign: 11 },
    planets: { Mercury: planet(11, 1, "debilitated"), Jupiter: planet(1, 3), Moon: planet(2, 4) },
  };
  assert.equal(neechaBhanga(chart, "Mercury"), null);
  chart.planets.Jupiter = planet(2, 4); // बृहस्पति in the 4th: a केन्द्र, so it does cancel
  assert.equal(neechaBhanga(chart, "Mercury"), "Jupiter");
});

test("योग found in the reference charts", () => {
  assert.deepEqual(yogas(a).map((y) => y.name), ["हर्ष (विपरीत राज) योग", "विमल (विपरीत राज) योग"]);
  assert.deepEqual(yogas(b).map((y) => y.name), [
    "हंस योग", "शश योग", "हर्ष (विपरीत राज) योग", "सरल (विपरीत राज) योग", "चन्द्रको नीचभङ्ग", "मङ्गलको नीचभङ्ग",
  ]);
});

test("without a birth time, areas and योग follow the Moon through the day", () => {
  const ktm = { latitude: 27.7172, longitude: 85.324 };
  // 1990-04-03: the Moon moves from मिथुन to कर्कट at 12:14.
  const k = kundali({ date: "1990-04-03", time: null, place: ktm });
  const areas = lifeAreasOfDay(k);
  assert.deepEqual(areas.map((x) => x.id), AREAS.map((x) => x.id));
  for (const area of areas) {
    // Every house moves by one at 12:14, so each area has two readings, split there.
    assert.deepEqual(area.readings.map((r) => [r.from, r.until]), [[null, "12:14"], ["12:14", null]], area.id);
    const bands = new Set(area.readings.map((r) => r.band));
    assert.equal(area.band, bands.size === 1 ? area.readings[0].band : null, area.id);
  }
  // The band is withheld where the two halves disagree, e.g. स्वभाव (strong, then mixed).
  assert.equal(areas[0].band, null);
  assert.deepEqual(areas[0].readings.map((r) => r.band), ["strong", "mixed"]);
  // The morning reading is the chart of a morning untimed reading, not of the noon Moon.
  const morning = lifeAreas(kundali({ date: "1990-04-03", time: null, place: ktm }, { readAt: "06:00" }));
  assert.deepEqual(areas.map((x) => x.readings[0].reasons), morning.map((x) => x.reasons));
  // गजकेसरी (बृहस्पति in a केन्द्र from the Moon) holds only while the Moon is in मिथुन.
  const gaja = yogasOfDay(k).find((y) => y.name === "गजकेसरी योग");
  assert.deepEqual(gaja.when, [{ from: null, until: "12:14" }]);
  // A known time: one reading per area, the chart's own, and योग without a when.
  const timed = kundali({ date: "1990-04-03", time: "10:00", place: ktm });
  assert.deepEqual(lifeAreasOfDay(timed).map((x) => [x.band, x.readings.length]), lifeAreas(timed).map((x) => [x.band, 1]));
  assert.deepEqual(yogasOfDay(timed), yogas(timed).map((y) => ({ ...y, when: null })));
});
