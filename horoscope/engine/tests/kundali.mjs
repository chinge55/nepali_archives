import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adDate, bsDate } from "../bs.mjs";
import { birthInstant, dayMoonRange, gunMilan, kundali, nepalOffsetMinutes, runningDasha, shakaYear } from "../kundali.mjs";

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
