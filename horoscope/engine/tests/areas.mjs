import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AREAS, lifeAreas, neechaBhanga, yogas } from "../areas.mjs";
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
  // चन्द्र नीच in वृश्चिक and मङ्गल नीच in कर्कट: each sits in the other's sign,
  // and each lord is in a केन्द्र, so both debilitations are cancelled.
  assert.equal(neechaBhanga(b, "Moon"), "Mars");
  assert.equal(neechaBhanga(b, "Mars"), "Moon");
  assert.equal(neechaBhanga(a, "Moon"), null);
  const home = lifeAreas(b).find((x) => x.id === "home");
  const line = home.reasons.find((r) => r.text.includes("नीचभङ्ग"));
  assert.equal(line.effect, 0);
});

test("योग found in the reference charts", () => {
  assert.deepEqual(yogas(a).map((y) => y.name), ["हर्ष (विपरीत राज) योग", "विमल (विपरीत राज) योग"]);
  assert.deepEqual(yogas(b).map((y) => y.name), [
    "हंस योग", "शश योग", "हर्ष (विपरीत राज) योग", "सरल (विपरीत राज) योग", "चन्द्रको नीचभङ्ग", "मङ्गलको नीचभङ्ग",
  ]);
});
