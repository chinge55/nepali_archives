import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { lastCommittedDate, planRange, writeRange } from "../compute.mjs";

test("the range starts the day after the committed data and ends at the horizon", () => {
  assert.deepEqual(planRange({ committedLast: "2027-12-31", today: "2028-01-10", ahead: 60 }), {
    start: "2028-01-01",
    end: "2028-03-10",
  });
  assert.deepEqual(planRange({ committedLast: "2027-12-31", today: "2027-12-01", ahead: 60 }), {
    start: "2028-01-01",
    end: "2028-01-30",
  });
});

test("nothing is computed while committed data covers the horizon", () => {
  assert.equal(planRange({ committedLast: "2027-12-31", today: "2026-12-15", ahead: 60 }), null);
});

test("without committed data the range starts today", () => {
  assert.deepEqual(planRange({ committedLast: null, today: "2030-05-05", ahead: 1 }), {
    start: "2030-05-05",
    end: "2030-05-06",
  });
});

test("committed data is found", () => {
  assert.match(lastCommittedDate(), /^\d{4}-\d{2}-\d{2}$/);
});

test("a range across a month boundary is written as one file per month, in the renderer's shape", () => {
  const out = mkdtempSync(join(tmpdir(), "calendar-"));
  try {
    assert.equal(writeRange({ start: "2028-01-30", end: "2028-02-02" }, out), 4);
    assert.deepEqual(readdirSync(out).sort(), ["panchanga-2028-01.json", "panchanga-2028-02.json"]);
    const february = JSON.parse(readFileSync(join(out, "panchanga-2028-02.json"), "utf8")).days;
    assert.deepEqual(Object.keys(february), ["2028-02-01", "2028-02-02"]);
    const day = february["2028-02-01"];
    assert.equal(day.ad, "2028-02-01");
    assert.equal(day.rashis.length, 12);
    assert.deepEqual(Object.keys(day), [
      "bs", "bs_str", "vara", "ad", "sunrise", "sunset", "tithi", "nakshatra", "yoga", "karana",
      "moon_rashi", "tithi_class", "chandrashtama_rashi", "rashis",
    ]);
    assert.match(day.tithi.ends, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
