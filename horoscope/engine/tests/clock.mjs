import assert from "node:assert/strict";
import { test } from "node:test";
import { summerTime, zoneOffsetMinutes as at } from "../clock.mjs";

test("the clock of a place is the one it kept on that day", () => {
  assert.equal(at("Asia/Seoul", "1988-07-10", "10:00"), 600); // summer time of the Olympic year
  assert.equal(at("Asia/Seoul", "1990-07-10", "10:00"), 540);
  assert.equal(at("Asia/Seoul", "1955-01-10", "10:00"), 510);
  assert.equal(at("Asia/Kolkata", "1980-05-01"), 330);
  assert.equal(at("Asia/Kuala_Lumpur", "1981-06-01"), 450);
  assert.equal(at("Asia/Kuala_Lumpur", "1982-06-01"), 480);
  assert.equal(at("Australia/Sydney", "2001-01-10"), 660);
  assert.equal(at("America/New_York", "2001-01-10"), -300);
  assert.equal(at("Asia/Qatar", "2010-01-10"), 180);
});
test("the hour of a change is read by the clock before it", () => {
  assert.equal(at("America/New_York", "2020-11-01", "01:30"), -240); // came twice: the first
  assert.equal(at("America/New_York", "2020-11-01", "02:30"), -300);
  assert.equal(at("America/New_York", "2020-03-08", "02:30"), -300); // never was
  assert.equal(at("America/New_York", "2020-03-08", "03:30"), -240);
});
test("summer time is told from the year's other half, on both sides of the equator", () => {
  assert.equal(summerTime("Asia/Seoul", "1988-07-10"), true);
  assert.equal(summerTime("Asia/Seoul", "1990-07-10"), false);
  assert.equal(summerTime("Australia/Sydney", "2001-01-10"), true);
  assert.equal(summerTime("Australia/Sydney", "2001-07-10"), false);
});
test("a clock the browser does not know is an error, never a guess", () => {
  assert.throws(() => at("Asia/Nowhere", "2000-01-01"), RangeError);
});
test("the form of /kundali/ opens without the astronomy, and the page knows all that the engine needs", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const needs = (name, seen = new Set()) => {
    if (seen.has(name)) return seen;
    seen.add(name);
    for (const [, path] of read(`../${name}`).matchAll(/^(?:import|export) .*?from "\.\/(.+?)";/gms)) needs(path, seen);
    return seen;
  };
  const app = read("../../../assets/kundali/app.js");
  const form = [...app.matchAll(/^import .*?from "\.\/engine\/(.+?)";/gms)].flatMap(([, name]) => [...needs(name)]);
  assert.deepEqual([...new Set(form)].sort(), ["bs-core.mjs", "clock.mjs"]);
  const later = [...app.match(/const ENGINE = \[(.*?)\]/s)[1].matchAll(/"(.+?)"/g)].map(([, name]) => name);
  assert.deepEqual([...later].sort(), [...needs("kundali.mjs", needs("areas.mjs"))].filter((name) => !form.includes(name)).sort());
});
