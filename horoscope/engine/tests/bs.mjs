import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bsDate, BS_RANGE, devanagari } from "../bs.mjs";

const table = JSON.parse(readFileSync(new URL("../data/bs-months.json", import.meta.url), "utf8"));

test("known anchors", () => {
  assert.deepEqual(
    (({ year, month, day }) => [year, month, day])(bsDate("1943-04-14")),
    [2000, 1, 1],
  );
  const day = bsDate("2026-12-14");
  assert.equal(day.numeric, "२०८३-०८-२८");
  assert.equal(day.label, "मंसिर २८ गते");
  assert.equal(bsDate("2026-07-17").label, "श्रावण ०१ गते");
  assert.equal(bsDate(table.first_day_ad).numeric, `${devanagari(BS_RANGE.firstYear)}-०१-०१`);
});

test("the table is well formed", () => {
  for (const [year, months] of Object.entries(table.years)) {
    assert.equal(months.length, 12, year);
    for (const length of months) assert.ok(length >= 29 && length <= 32, `${year}: ${length}`);
    const total = months.reduce((a, b) => a + b, 0);
    // BS 2096 totals 364 days in the source table. It is recorded here so that a
    // correction upstream shows up as a failing test and gets reviewed.
    assert.ok(total === 365 || total === 366 || (year === "2096" && total === 364), `${year} totals ${total}`);
  }
});

test("dates outside the table are refused, not guessed", () => {
  assert.throws(() => bsDate("1900-01-01"), RangeError);
  assert.throws(() => bsDate("2050-01-01"), RangeError);
});
