import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AHEAD, clearComputed, lastCommittedDate, planRange, writeRange } from "../compute.mjs";

test("the range starts the day after the committed data and ends with the Bikram Sambat year of the horizon", () => {
  assert.deepEqual(planRange({ committedLast: "2027-12-31", today: "2028-01-10", ahead: 60 }), {
    start: "2028-01-01",
    end: "2028-04-12",
  });
  assert.deepEqual(planRange({ committedLast: "2027-12-31", today: "2027-12-01", ahead: 60 }), {
    start: "2028-01-01",
    end: "2028-04-12",
  });
});

test("nothing is computed while committed data covers the horizon", () => {
  assert.equal(planRange({ committedLast: "2027-12-31", today: "2026-12-15", ahead: 60 }), null);
});

test("when the horizon reaches the new year, the whole new year is computed", () => {
  // 13 April 2027 is the last day of BS 2083: 60 days before it the year 2084 begins to show.
  assert.equal(planRange({ committedLast: "2027-12-31", today: "2027-02-12", ahead: 60 }), null);
  assert.deepEqual(planRange({ committedLast: "2027-12-31", today: "2027-02-13", ahead: 60 }), {
    start: "2028-01-01",
    end: "2028-04-12",
  });
});

test("the calendar always holds the year after the running one, from its first day to its last", () => {
  for (const [today, end] of [["2027-04-14", "2029-04-13"], ["2028-04-12", "2029-04-13"], ["2028-04-13", "2030-04-13"]]) {
    const range = planRange({ committedLast: "2027-12-31", today });
    assert.equal(range.end, end, today);
  }
  assert.ok(AHEAD >= 366);
});

test("without committed data the range starts today", () => {
  assert.deepEqual(planRange({ committedLast: null, today: "2030-05-05", ahead: 1 }), {
    start: "2030-05-05",
    end: "2031-04-14",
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

test("only earlier computed month files are cleared, never other files", () => {
  const out = mkdtempSync(join(tmpdir(), "calendar-"));
  try {
    writeFileSync(join(out, "panchanga-2028-01.json"), "{}");
    writeFileSync(join(out, "2028-01.json"), "{}"); // a prose file
    writeFileSync(join(out, "notes.md"), "keep");
    mkdirSync(join(out, "sub"));
    assert.equal(writeRange({ start: "2028-03-01", end: "2028-03-01" }, out), 1);
    assert.deepEqual(readdirSync(out).sort(), ["2028-01.json", "notes.md", "panchanga-2028-03.json", "sub"]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the committed content folder is refused as output", () => {
  const content = mkdtempSync(join(tmpdir(), "content-"));
  try {
    writeFileSync(join(content, "panchanga-2027-12.json"), "{}");
    assert.throws(() => writeRange({ start: "2028-01-01", end: "2028-01-01" }, content, content), /committed content folder/);
    assert.throws(() => clearComputed(`${content}/`, content), /committed content folder/);
    assert.deepEqual(readdirSync(content), ["panchanga-2027-12.json"]);
  } finally {
    rmSync(content, { recursive: true, force: true });
  }
});
