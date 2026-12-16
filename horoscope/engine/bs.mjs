// bs.mjs — Bikram Sambat dates from a published month-length table.
//
// BS month lengths are decided year by year and cannot be derived from a
// formula, so this is a lookup. data/bs-months.json records where the table
// came from and the range it covers. The conversion itself lives in
// bs-core.mjs, which has no file access and also runs in the browser.

import { readFileSync } from "node:fs";
import { bsCalendar } from "./bs-core.mjs";

export { devanagari } from "./bs-core.mjs";

const calendar = bsCalendar(JSON.parse(readFileSync(new URL("./data/bs-months.json", import.meta.url), "utf8")));

export const BS_RANGE = calendar.range;
export const bsDate = calendar.bsDate;
export const adDate = calendar.adDate;
