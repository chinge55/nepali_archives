# चिना (kundali) — rules

The `/kundali/` page computes a birth chart in the browser with
`horoscope/engine/kundali.mjs`. These are the conventions it follows. Change a
rule here and in the code together; `horoscope/engine/tests/kundali.mjs` checks
them against an independent reference (`tests/fixtures/kundali-reference.json`).

## Astronomy

- Positions as in the patro (`sky.mjs`): apparent geocentric longitudes on the
  true ecliptic of date, **True Chitra Paksha** ayanamsa (Spica at 180°). The
  reference uses Lahiri; the two differ by about 0.01–0.03° for recent births.
- Rahu is the **mean** node (Meeus 47.7); Ketu is opposite. Their motion is
  always retrograde and is not reported as वक्री.
- Lagna from apparent sidereal time and the true obliquity at the birthplace.
- **Clock:** Nepal used local mean time (+5:41:16) until 1920, **+5:30 until the
  end of 1985**, and +5:45 from 1986-01-01. Births outside Nepal give their own
  offset.

## Chart

- Whole-sign houses from the lagna. Without a birth time there is no lagna:
  houses count from the Moon's sign (चन्द्र कुण्डली) and the navamsha,
  ashtakavarga and घडी/पला are omitted. The planet table then lists every
  sign, नक्षत्र, house and condition each planet had during the day, without
  degrees or चरण.
- Navamsha: the sign of `floor(longitude / 3°20′) mod 12`.
- Dignity: exaltation/debilitation, moolatrikona, own sign, then the compound
  relationship below. Exaltation covers the whole sign except where it shares
  the sign with moolatrikona or own sign: चन्द्र is उच्च only at 0–3° वृष
  (मूलत्रिकोण after), बुध only at 0–15° कन्या (मूलत्रिकोण to 20°, then
  स्वराशि). Debilitation always covers the whole sign. The compound
  (पञ्चधा) relationship with the sign lord: natural (BPHS) plus temporal
  (2, 3, 4, 10, 11, 12 from the planet are friends).
- Combust within 12° (Moon), 17° (Mars), 14°/12° retrograde (Mercury),
  11° (Jupiter), 10°/8° retrograde (Venus), 15° (Saturn) of the Sun.
- Ashtakavarga: Parashari benefic places; sarvashtakavarga totals 337.
- Vimshottari dasha from the Moon's nakshatra, years of 365.25 days.
- मङ्गल दोष: Mars in houses 1, 2, 4, 7, 8 or 12 counted from the lagna, the
  Moon and Venus. Only the count from the lagna (from the Moon when the time is
  unknown) is called a दोष; the others are shown as milder.
- Without a birth time the chart uses the Moon at 12:00, so the page and the
  explanation facts check every hour of the day (and 23:59) before calling
  anything certain (`untimedDasha`, `manglikStatus`). The dasha is marked as an
  estimate: when the Moon changed nakshatra that day, the possible first
  dashas are named; otherwise the page says how many years the dates can move
  (half a day of the Moon: up to about 9 years for शुक्र's 20). The
  running महादशा or अन्तर्दशा is named only when every hour agrees, and no
  dates or years left are given. मङ्गल दोष from the Moon or Venus is "cannot
  be told" when the hours disagree; a sign change that keeps both houses in
  the दोष list stays a firm answer. Life areas and योग are read across the
  day too (`dayReadings`, `lifeAreasOfDay`, `yogasOfDay`): each change, such
  as the Moon entering a new sign, is found to the minute, an area shows each
  part of the day ("जन्म बिहान ८:४० अघि भए …") with its band only when all
  parts agree, and a योग present for part of the day says when. The शाके
  year, which can turn at a new moon, is given as both years on that day.
  The explanation facts carry the same alternatives but never the clock
  times, which with the planets' signs would pin down the birth date.

## The चिना sentence

- The Hindu day runs sunrise to sunrise **at the birthplace**: a birth before
  sunrise takes the previous day's बार and गते, and घडी/पला (24 min / 24 s)
  count from that sunrise.
- तिथि, नक्षत्र, योग, करण at the moment of birth. Charan is the Moon's pada.
- शाके = BS − 135, or BS − 134 in चैत्र after the new moon that falls with the
  Sun in मीन (चैत्र शुक्ल प्रतिपदा).
- नामाक्षर from `rashifal_templates.json`, the patro's own table: the Moon's
  pada within its sign.

## गुण मिलन (अष्टकूट)

Groom and bride are chosen by the reader (`साट्नुहोस्`). Varna, vashya, yoni,
gana and nadi tables are the common North Indian ones; tara counts both ways
(1½ each, remainders 3, 5, 7 inauspicious); bhakoot loses all seven for 2/12,
5/9 and 6/8. Gana: देव–राक्षस scores 0 for a देव groom and 1 for a राक्षस
groom. These tables differ between traditions; this one reproduces the
reference.

## Place and clock

- 10 km move the lagna by 0.15° at most, as much as 35 seconds of birth time, so a village or a mountainside is exact
  enough. An hour's error of the clock moves it by about 12°, so the clock of the day matters most.
- In Nepal the clock is Nepal's own history (`nepalOffsetMinutes`). Elsewhere it is the one the nearest town kept on
  that day (`clock.mjs`): Korea ran an hour ahead in the summer of 1988. The reader sees it in words and can correct it.
- China keeps one clock by law, Xinjiang included; its papers use it, and so does the page.
- Beyond 66° north or south the sun does not rise every day; the page says that no चिना can be worked out there.

## Explanations (optional)

With `--reader-endpoint …/api/explain`, the page also offers explanation
buttons that call the Worker's `/api/kundali`. The browser sends birth numbers
only (never the name). The Worker recomputes the chart with this same engine
and gives the model discrete facts (signs, houses, dignities, dasha lords,
koota scores), so neither the prompt nor its cache key holds a birth date,
time or place.

## जीवनका पक्ष (`areas.mjs`)

Twelve areas, each a house with its कारक: स्वभाव (1, सूर्य), धन (2, बृहस्पति),
साहस (3, मङ्गल), घर (4, चन्द्र), विद्या (5, बुध), सन्तान (5, बृहस्पति), जागिर (6, शनि),
विवाह (7, शुक्र), भाग्य (9, बृहस्पति+सूर्य), पेसा (10, सूर्य+शनि), आम्दानी (11, बृहस्पति),
खर्च/विदेश (12, शनि+केतु). There is deliberately no area for the 8th house (आयु) or
for health.

Each factor adds a signed point and is shown to the reader as a reason:

| factor | + | − |
|---|---|---|
| house lord's house | own house +2; केन्द्र/त्रिकोण +2; 2nd/11th +1 | दुःस्थान (6/8/12) −2, except when the area's own house is a दुःस्थान (विपरीत) |
| lord's sign (skipped if in own house) | उच्च/मूलत्रिकोण/स्व +2; (अधि)मित्र +1 | (अधि)शत्रु −1; नीच −2; अस्त −1 |
| planets in the house | शुभ (बृहस्पति, शुक्र, बुध, बढ्दो चन्द्र) +1, at most two; पाप in उपचय (3/6/10/11) +1 | पाप elsewhere −1 |
| aspect | बृहस्पति +1 | शनि −1 (not in उपचय) |
| sarvashtakavarga of the house | ≥32 +2; 29–31 +1 | 23–25 −1; ≤22 −2 |
| each कारक (if not the lord) | उच्च/स्व/मूलत्रिकोण +1 | नीच −1; in a दुःस्थान −1 (unless the area's house is one) |

A नीच planet whose sign lord or exaltation-sign lord is in a केन्द्र from the
lagna or the Moon has नीचभङ्ग: it scores 0 and the reason says so. When the
helper is the Moon, only its place from the lagna counts (from itself it is
always in the first house), and a planet never helps itself: बुध, नीच in मीन,
is the lord of its own exaltation sign कन्या, so only बृहस्पति can cancel it. Band:
total ≥3 बलियो, ≤−2 ध्यान दिनुपर्ने, else मिश्रित. Without a birth time,
houses count from the Moon's sign and ashtakavarga is left out; the page says so.

योग listed: गजकेसरी (बृहस्पति in a केन्द्र from the Moon), चन्द्र-मङ्गल (same
sign), the five महापुरुष (मङ्गल/बुध/बृहस्पति/शुक्र/शनि own or exalted in a केन्द्र
from the lagna), हर्ष/सरल/विमल विपरीत राजयोग (lord of 6/8/12 in 6/8/12), नीचभङ्ग.

## Help for reading (`assets/kundali/padhna.js`)

It speaks only when a house of the chart, a dotted word or "कसरी पढ्ने?" is pressed. It gives a definition or reads
off this chart: the sign of the house, its lord and where that lord stands, the planets in it and what each stands
for, and the page's own reading of the house (`lifeAreas`) with its reasons. The 8th house is only named. नीचभङ्ग is
said where it applies. Without a birth time the first house is the Moon's sign, and when a planet changed its sign
that day the help says that the chart is the one of noon.
