// The committed calendar is the regression fixture: 549 reviewed days exported
// by the Python reference (horoscope/pipeline/). The engine must reproduce
// every name and every rashifal field exactly, and every clock time to the minute
// or its neighbour (the two astronomy libraries differ by about a second).

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { compute } from "../panchanga.mjs";
import { exportDay } from "../rashifal.mjs";

const CONTENT = new URL("../../content/", import.meta.url);
const committed = {};
for (const name of readdirSync(CONTENT).filter((n) => /^panchanga-\d{4}-\d{2}\.json$/.test(n))) {
  Object.assign(committed, JSON.parse(readFileSync(new URL(name, CONTENT), "utf8")).days);
}
const dates = Object.keys(committed).sort();
const ANGAS = ["tithi", "nakshatra", "yoga", "karana", "moon_rashi"];

/** Minutes between two "HH:MM" or "YYYY-MM-DDTHH:MM" stamps on the same day or adjacent days. */
function minutesApart(a, b) {
  const at = (s) => (s.includes("T") ? Date.parse(`${s}:00Z`) : Date.parse(`2000-01-01T${s}:00Z`)) / 60000;
  return Math.abs(at(a) - at(b));
}

test("committed data is present", () => {
  assert.ok(dates.length >= 500, `only ${dates.length} committed days found`);
});

test("every committed day: names, BS date and rashifal identical; times within one minute", () => {
  let identical = 0;
  for (const iso of dates) {
    const want = committed[iso];
    const got = exportDay(iso);
    if (JSON.stringify(got) === JSON.stringify(want)) {
      identical++;
      continue;
    }
    for (const key of ["bs", "bs_str", "vara", "ad", "tithi_class", "chandrashtama_rashi"]) {
      assert.equal(got[key], want[key], `${iso} ${key}`);
    }
    assert.deepEqual(got.rashis, want.rashis, `${iso} rashis`);
    for (const key of ANGAS) {
      assert.equal(got[key].name, want[key].name, `${iso} ${key} name`);
      assert.ok(minutesApart(got[key].ends, want[key].ends) <= 1, `${iso} ${key} ends ${got[key].ends} vs ${want[key].ends}`);
    }
    for (const key of ["sunrise", "sunset"]) {
      assert.ok(minutesApart(got[key], want[key]) <= 1, `${iso} ${key} ${got[key]} vs ${want[key]}`);
    }
  }
  // Guards against a silent convention change: most days should match byte for byte.
  assert.ok(identical / dates.length > 0.8, `only ${identical} of ${dates.length} days are byte-identical`);
});

test("reference values recorded from a published Kathmandu panchanga, outside the committed range", () => {
  // Same fixture as horoscope/pipeline/validate_panchanga.py (tolerances from there too).
  const day = compute("2026-01-01");
  assert.equal(day.bs, "२०८२-०९-१७");
  assert.equal(day.vara, "बिहीबार");
  assert.ok(minutesApart(day.sunrise, "06:55") <= 2, `sunrise ${day.sunrise}`);
  assert.equal(day.tithi.name, "शुक्ल त्रयोदशी");
  assert.equal(day.nakshatra.name, "रोहिणी");
  assert.equal(day.yoga.name, "शुभ");
  assert.equal(day.karana.name, "कौलव");
  assert.equal(day.moon_rashi.name, "वृष");
});

test("a slow Moon-sign transit longer than 2.5 days is found", () => {
  const day = compute("2027-05-25");
  const days = (day.moon_rashi.ends - day.sunriseAt) / 86400000;
  assert.ok(days > 2.5 && days <= 4, `transit lasts ${days.toFixed(2)} days`);
});
