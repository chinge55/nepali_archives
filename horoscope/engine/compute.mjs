#!/usr/bin/env node
// compute.mjs — fill the calendar past the committed data, at build time.
//
// horoscope/content/panchanga-*.json is committed, reviewed source and stays
// authoritative for the dates it holds. This script computes every later date
// up to a horizon, always to the end of a Bikram Sambat year because /patro/
// shows the whole year and its buttons turn on into the next, and writes it to horoscope/content/computed/, which is
// git-ignored build output that the site renderer reads alongside the
// committed files. The calendar therefore never runs out.
//
//   node horoscope/engine/compute.mjs                 # day after committed data .. end of the next BS year
//   node horoscope/engine/compute.mjs --ahead 90
//   node horoscope/engine/compute.mjs --from 2028-01-01 --through 2028-03-31
//   node horoscope/engine/compute.mjs --print 2026-12-14   # one day to stdout, writes nothing

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { adDate, bsDate } from "./bs.mjs";
import { exportDay } from "./rashifal.mjs";
import { addDays, nptToday } from "./sky.mjs";

const CONTENT = fileURLToPath(new URL("../content/", import.meta.url));
const MONTH_FILE = /^panchanga-\d{4}-\d{2}\.json$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Longer than any Bikram Sambat year, so that today + AHEAD always lies in the next one. */
export const AHEAD = 366;

/** Last date present in the committed month files, or null when there are none. */
export function lastCommittedDate(content = CONTENT) {
  let last = null;
  for (const name of readdirSync(content).filter((n) => MONTH_FILE.test(n))) {
    for (const iso of Object.keys(JSON.parse(readFileSync(join(content, name), "utf8")).days)) {
      if (last === null || iso > last) last = iso;
    }
  }
  return last;
}

/** The inclusive range to compute, or null when the committed data already covers the horizon. */
export function planRange({ committedLast, today, ahead = AHEAD, from, through }) {
  const start = from ?? (committedLast ? addDays(committedLast, 1) : today);
  const end = through ?? addDays(adDate(bsDate(addDays(today, ahead)).year + 1, 1, 1), -1);
  return start > end ? null : { start, end };
}

/**
 * Remove earlier computed month files from `out`, and nothing else. The
 * committed content folder is refused outright: its month files are reviewed
 * source, and this tool must never replace or delete them.
 */
export function clearComputed(out, content = CONTENT) {
  if (resolve(out) === resolve(content)) {
    throw new Error(`--out must not be the committed content folder (${content}); computed days go in their own folder`);
  }
  if (!existsSync(out)) return;
  for (const name of readdirSync(out)) {
    if (MONTH_FILE.test(name) || /^panchanga-\d{4}-\d{2}\.json\.tmp$/.test(name)) rmSync(join(out, name), { force: true });
  }
}

/** Compute a range and write one file per AD month. Returns the number of days written. */
export function writeRange({ start, end }, out, content = CONTENT) {
  clearComputed(out, content);
  mkdirSync(out, { recursive: true });
  const months = new Map();
  for (let iso = start; iso <= end; iso = addDays(iso, 1)) {
    const month = iso.slice(0, 7);
    if (!months.has(month)) months.set(month, {});
    months.get(month)[iso] = exportDay(iso);
  }
  let count = 0;
  for (const [month, days] of months) {
    const path = join(out, `panchanga-${month}.json`);
    writeFileSync(`${path}.tmp`, `${JSON.stringify({ days }, null, 1)}\n`, "utf8");
    renameSync(`${path}.tmp`, path);
    count += Object.keys(days).length;
  }
  return count;
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    if (!["from", "through", "ahead", "out", "print"].includes(key) || argv[i + 1] === undefined) {
      throw new Error(`unknown or incomplete option: ${argv[i]}`);
    }
    options[key] = argv[++i];
  }
  for (const key of ["from", "through", "print"]) {
    if (options[key] !== undefined && !ISO.test(options[key])) throw new Error(`--${key} must be YYYY-MM-DD`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.print) {
    process.stdout.write(`${JSON.stringify(exportDay(options.print), null, 1)}\n`);
    return;
  }
  const out = options.out ?? join(CONTENT, "computed");
  const range = planRange({
    committedLast: lastCommittedDate(),
    today: nptToday(),
    ahead: options.ahead === undefined ? AHEAD : Number(options.ahead),
    from: options.from,
    through: options.through,
  });
  if (!range) {
    clearComputed(out);
    if (options.from || options.through) console.log("calendar: nothing to compute; --from is after the end of the range");
    else console.log("calendar: committed data already covers the horizon; nothing to compute");
    return;
  }
  const started = Date.now();
  const count = writeRange(range, out);
  console.log(`calendar: computed ${count} days, ${range.start} through ${range.end}, in ${Date.now() - started} ms`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`::error::calendar computation failed: ${error.message}`);
    process.exit(1);
  }
}
