import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adDate, bsDate } from "../bs.mjs";
import {
  birthInstant, dayMoonRange, dignity, gunMilan, gunMilanRange, kundali, manglikStatus, nepalOffsetMinutes, runningDasha, shakaYear,
  dayCharts, dayReadings, untimedDasha,
} from "../kundali.mjs";

const ref = JSON.parse(readFileSync(new URL("./fixtures/kundali-reference.json", import.meta.url), "utf8"));
const { namakshar } = JSON.parse(readFileSync(new URL("../../rashifal_templates.json", import.meta.url), "utf8"));
const charts = Object.fromEntries(Object.entries(ref.charts).map(([k, c]) => [k, kundali(c.input, { bsDate, namakshar })]));
const close = (a, b, tol) => Math.abs(((a - b + 540) % 360) - 180) <= tol;

for (const [key, expected] of Object.entries(ref.charts)) {
  const chart = charts[key];

  test(`chart ${key}: lagna and every graha land where the reference puts them`, () => {
    assert.ok(close(chart.lagna.lon, expected.lagna.lon, 0.05), `lagna ${chart.lagna.lon}`);
    assert.equal(chart.lagna.sign, expected.lagna.sign);
    assert.equal(chart.lagna.navamsha, expected.lagna.navamsha);
    for (const [graha, want] of Object.entries(expected.planets)) {
      const got = chart.planets[graha];
      assert.ok(close(got.lon, want.lon, 0.05), `${graha} longitude ${got.lon} vs ${want.lon}`);
      for (const field of ["sign", "nakshatra", "pada", "house", "navamsha", "retrograde", "combust", "dignity"]) {
        assert.equal(got[field], want[field], `${graha} ${field}`);
      }
    }
  });

  test(`chart ${key}: ashtakavarga is identical`, () => {
    assert.deepEqual(chart.ashtakavarga, expected.ashtakavarga);
    assert.equal(chart.ashtakavarga.sav.reduce((a, b) => a + b), 337);
  });

  test(`chart ${key}: mahadashas follow the reference within a week`, () => {
    chart.dasha.mahadashas.forEach((m, i) => {
      assert.equal(m.lord, expected.dasha[i].lord);
      assert.ok(Math.abs(Date.parse(m.start) - Date.parse(expected.dasha[i].start)) <= 7 * 86400000, `${m.lord} ${m.start}`);
    });
  });

  test(`chart ${key}: birth panchanga names`, () => {
    const p = chart.panchanga;
    const want = expected.panchanga;
    assert.equal(p.bs.numeric, want.bs);
    assert.equal(p.vara, want.vara);
    assert.equal(`${p.paksha} ${p.tithi}`, want.tithi);
    assert.equal(p.nakshatra, want.nakshatra);
    assert.equal(p.yoga, want.yoga);
    assert.equal(p.karana, want.karana);
    assert.equal(chart.moonRashi, want.moon);
    assert.equal(p.ghati, want.ghati);
    assert.equal(p.pala, want.pala);
  });
}

test("घडी/पला count from the birthplace's own sunrise (Pokhara's is later than Kathmandu's)", () => {
  const local = (chart) => new Date(chart.panchanga.sunrise.getTime() + 345 * 60000).toISOString().slice(11, 16);
  assert.equal(local(charts.b), "05:13");
  const kathmandu = kundali({ ...ref.charts.b.input, place: { latitude: 27.7172, longitude: 85.324 } }, { bsDate });
  assert.ok(charts.b.panchanga.sunrise > kathmandu.panchanga.sunrise);
});

test("गुण मिलन reproduces all eight koota scores", () => {
  const result = gunMilan(charts[ref.gunMilan.groom], charts[ref.gunMilan.bride]);
  assert.deepEqual(result.kootas.map((k) => k.score), ref.gunMilan.scores);
  assert.equal(result.total, ref.gunMilan.total);
});

test("an unknown birth time turns the गुण into a range when the Moon moved that day", () => {
  const timed = gunMilanRange(charts.b, charts.a);
  const exact = gunMilan(charts.b, charts.a).total;
  assert.deepEqual(timed, { min: exact, max: exact });
  // The Moon went from मिथुन into कर्कट on 1990-04-03.
  const untimed = kundali({ date: "1990-04-03", time: null, place: { latitude: 27.7172, longitude: 85.324 } });
  const range = gunMilanRange(charts.b, untimed);
  const noon = gunMilan(charts.b, untimed).total;
  assert.ok(range.min < range.max, JSON.stringify(range));
  assert.ok(range.min <= noon && noon <= range.max);
});

test("exaltation ends where मूलत्रिकोण and own sign begin for the Moon and Mercury", () => {
  const signs = { Sun: 0, Moon: 1, Mars: 2, Mercury: 5, Jupiter: 4, Venus: 6, Saturn: 7 };
  assert.equal(dignity("Moon", 1, 2.9, signs), "exalted");
  assert.equal(dignity("Moon", 1, 20, signs), "moolatrikona");
  assert.equal(dignity("Mercury", 5, 10, signs), "exalted");
  assert.equal(dignity("Mercury", 5, 17, signs), "moolatrikona");
  assert.equal(dignity("Mercury", 5, 25, signs), "own");
  // Debilitation still covers the whole sign, and other planets are unchanged.
  assert.equal(dignity("Moon", 7, 25, signs), "debilitated");
  assert.equal(dignity("Sun", 0, 29, signs), "exalted");
});

test("नामाक्षर comes from the Moon's pada within its sign", () => {
  assert.equal(charts.a.namakshar, "पी"); // उत्तराफाल्गुनी, fourth pada, in कन्या
  assert.equal(charts.b.namakshar, "यी"); // ज्येष्ठा, third pada, in वृश्चिक
});

test("Nepal's clock was UTC+5:30 until the end of 1985", () => {
  assert.equal(nepalOffsetMinutes("1985-12-31"), 330);
  assert.equal(nepalOffsetMinutes("1986-01-01"), 345);
  assert.equal(birthInstant("1980-06-01", "05:30", {}).toISOString(), "1980-06-01T00:00:00.000Z");
});

test("a birth before sunrise belongs to the previous day's वार and गते", () => {
  const chart = kundali({ date: "1988-09-13", time: "04:00", place: { latitude: 27.7172, longitude: 85.324 } }, { bsDate });
  assert.equal(chart.panchanga.beforeSunrise, true);
  assert.equal(chart.panchanga.vara, "सोमबार");
  assert.equal(chart.panchanga.bs.numeric, "२०४५-०५-२७");
  assert.ok(chart.panchanga.ghati >= 50);
});

test("without a birth time there is no lagna and houses count from the Moon", () => {
  const chart = kundali({ date: "1990-04-03", time: null, place: { latitude: 27.7172, longitude: 85.324 } });
  assert.equal(chart.lagna, null);
  assert.equal(chart.ashtakavarga, null);
  assert.equal(chart.panchanga, null);
  assert.equal(chart.planets.Moon.house, 1);
  // The Moon was in मिथुन that morning and entered कर्कट later in the day.
  assert.deepEqual(dayMoonRange("1990-04-03", { latitude: 27.7172, longitude: 85.324 }).rashi, ["मिथुन", "कर्कट"]);
});

test("a नक्षत्र that begins and ends inside the day is not missed (नक्षत्र क्षय)", () => {
  // आर्द्रा ran from the small hours to late evening; 00:00 and 23:59 alone show only the other two.
  assert.deepEqual(dayMoonRange("1990-01-10", { latitude: 27.7172, longitude: 85.324 }).nakshatra, ["मृगशिरा", "आर्द्रा", "पुनर्वसु"]);
});

test("BS → AD conversion inverts AD → BS", () => {
  for (const iso of ["1918-04-13", "1988-09-12", "2026-12-16", "2043-04-13"]) {
    const bs = bsDate(iso);
    assert.equal(adDate(bs.year, bs.month, bs.day), iso);
  }
  assert.equal(adDate(2051, 12, 31), null); // चैत्र 2051 has 30 days
});

test("running dasha is found by date", () => {
  const now = runningDasha(charts.a.dasha, "2026-12-16");
  assert.equal(now.maha.lord, "Jupiter");
  assert.ok(now.antar);
});

test("शाके year turns at the चैत्र new moon, not at वैशाख १", () => {
  assert.equal(charts.a.shaka, 1910); // भदौ 2045
  assert.equal(charts.b.shaka, 1913); // असार 2048
  const bs = { year: 2060, month: 12, day: 20 };
  assert.equal(shakaYear(bs, 357, 357 + 30), 1926); // Sun in मीन at the new moon three days ago
  assert.equal(shakaYear(bs, 345, 345 + 300), 1925); // 24 days ago, with the Sun near 321° in कुम्भ
});

test("without a birth time the दशा says which periods and dates the day allows", () => {
  const ktm = { latitude: 27.7172, longitude: 85.324 };
  const timed = kundali({ date: "1988-09-12", time: "10:20", place: ktm });
  const run = runningDasha(timed.dasha, "2026-12-16");
  assert.deepEqual(untimedDasha(timed, "2026-12-16"),
    { atBirth: [timed.dasha.mahadashas[0].lord], maha: [run.maha.lord], antar: [run.antar.lord], shiftYears: 0 });
  // The Moon left उत्तराफाल्गुनी (सूर्य) for हस्त (चन्द्र) that day: either दशा could start the life.
  const moved = untimedDasha(kundali({ date: "1988-09-12", time: null, place: ktm }), "2026-12-16");
  assert.deepEqual(moved.atBirth, ["Sun", "Moon"]);
  // One नक्षत्र all day: the same lord, with dates up to half a day's Moon apart
  // (about 0.46 of सूर्य's 6 years), which here straddles the change from राहु to बृहस्पति.
  const still = untimedDasha(kundali({ date: "1990-01-16", time: null, place: ktm }), "2026-12-16");
  assert.deepEqual(still.atBirth, ["Sun"]);
  assert.ok(still.shiftYears > 2.5 && still.shiftYears < 3, still.shiftYears);
  assert.deepEqual(still.maha, ["Rahu", "Jupiter"]);
});

test("without a birth time मङ्गल दोष is open when the day changes it", () => {
  const ktm = { latitude: 27.7172, longitude: 85.324 };
  const timed = kundali({ date: "1988-09-12", time: "10:20", place: ktm });
  const st = manglikStatus(timed);
  assert.equal(st.verdict, timed.manglik.fromLagna);
  assert.deepEqual(st.from.map((m) => m.label), ["लग्न", "चन्द्र", "शुक्र"]);
  // मङ्गल went from 9th to 8th from the Moon that day: from no दोष to दोष.
  const open = manglikStatus(kundali({ date: "1990-01-05", time: null, place: ktm }));
  assert.equal(open.verdict, null);
  assert.deepEqual(open.from[0].houses, [9, 8]);
  // The Moon changed sign, but the 8th and the 7th both give दोष: still a firm answer.
  const firm = manglikStatus(kundali({ date: "1990-04-03", time: null, place: ktm }));
  assert.equal(firm.verdict, true);
  assert.deepEqual(firm.from[0].houses, [8, 7]);
  // A quiet day agrees with the noon chart.
  const quiet = kundali({ date: "1991-06-25", time: null, place: ktm });
  assert.deepEqual(manglikStatus(quiet).from.map((m) => [m.label, m.houses, m.dosha]),
    quiet.manglik.positions.map((m) => [m.label, [m.house], m.dosha]));
});

test("dayReadings finds each change of an untimed day to the minute", () => {
  const ktm = { latitude: 27.7172, longitude: 85.324 };
  const moonSign = (c) => c.planets.Moon.sign;
  // 1990-04-03: the Moon leaves मिथुन (2) for कर्कट (3) at 12:14 Kathmandu time.
  const k = kundali({ date: "1990-04-03", time: null, place: ktm });
  assert.deepEqual(dayReadings(k, moonSign), [{ from: null, until: "12:14", value: 2 }, { from: "12:14", until: null, value: 3 }]);
  const before = kundali({ date: "1990-04-03", time: "12:13", place: ktm }), after = kundali({ date: "1990-04-03", time: "12:14", place: ktm });
  assert.deepEqual([before.planets.Moon.sign, after.planets.Moon.sign], [2, 3]);
  // Hourly only: the change is placed at the first hour that shows it.
  assert.deepEqual(dayReadings(k, moonSign, { toMinute: false }).map((s) => s.from), [null, "13:00"]);
  // A quiet day is one segment; a known time is its own only reading.
  assert.equal(dayReadings(kundali({ date: "1991-06-25", time: null, place: ktm }), moonSign).length, 1);
  const timed = kundali({ date: "1988-09-12", time: "10:20", place: ktm });
  assert.deepEqual(dayReadings(timed, moonSign), [{ from: null, until: null, value: timed.planets.Moon.sign }]);
  assert.deepEqual(dayCharts(timed), [{ time: "10:20", chart: timed }]);
  const day = dayCharts(k);
  assert.equal(day.length, 25);
  assert.deepEqual([day[0].time, day[12].time, day[24].time], ["00:00", "12:00", "23:59"]);
  assert.ok(day.every(({ chart }) => !chart.timeKnown && chart.lagna === null));
});
