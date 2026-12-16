// bs-core.mjs — Bikram Sambat conversion from a month-length table, with no
// file access, so the same code runs in Node and in the browser. bs.mjs loads
// data/bs-months.json for Node; the kundali page fetches the same file.

const DAY_MS = 86400000;
const DEVANAGARI_DIGITS = "०१२३४५६७८९";

export const devanagari = (value) => String(value).replace(/\d/g, (digit) => DEVANAGARI_DIGITS[digit]);

const dayNumber = (iso) => {
  const [year, month, day] = iso.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
};

/** Converters bound to one month-length table (the shape of data/bs-months.json). */
export function bsCalendar(table) {
  const firstDay = dayNumber(table.first_day_ad);
  const years = Object.keys(table.years).map(Number).sort((a, b) => a - b);
  const range = { firstYear: years[0], lastYear: years[years.length - 1] };
  const two = (n) => devanagari(String(n).padStart(2, "0"));

  /** The BS date of an AD civil date "YYYY-MM-DD". */
  function bsDate(iso) {
    let remaining = dayNumber(iso) - firstDay;
    if (remaining < 0) throw new RangeError(`${iso} is before BS ${range.firstYear}, the start of the table`);
    for (const year of years) {
      const months = table.years[year];
      for (let month = 0; month < 12; month++) {
        if (remaining < months[month]) {
          const day = remaining + 1;
          return {
            year,
            month: month + 1,
            day,
            numeric: `${devanagari(year)}-${two(month + 1)}-${two(day)}`,
            label: `${table.month_names[month]} ${two(day)} गते`,
          };
        }
        remaining -= months[month];
      }
    }
    throw new RangeError(`${iso} is after BS ${range.lastYear}, the end of the table`);
  }

  /** Days in a BS month, or 0 when the year is outside the table. */
  const monthLength = (year, month) => table.years[year]?.[month - 1] ?? 0;

  /** The AD civil date "YYYY-MM-DD" of a BS date, or null when it does not exist. */
  function adDate(year, month, day) {
    if (!table.years[year] || month < 1 || month > 12 || day < 1 || day > monthLength(year, month)) return null;
    let days = day - 1;
    for (const y of years) {
      if (y === year) break;
      days += table.years[y].reduce((sum, n) => sum + n, 0);
    }
    for (let m = 1; m < month; m++) days += monthLength(year, m);
    return new Date((firstDay + days) * DAY_MS).toISOString().slice(0, 10);
  }

  return { bsDate, adDate, monthLength, range, monthNames: table.month_names };
}
