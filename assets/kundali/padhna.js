// Help for reading a finished चिना. Nothing of it stands on the page before somebody asks: by pressing a house of the
// chart, a word with dots below it, or "कसरी पढ्ने?". Those who can read a चिना see the चिना and one short line.
//
// Everything said here is either a definition or read from this very chart; no prediction is added.

import { devanagari as dv } from "./engine/bs-core.mjs";
import { dayCharts, GRAHA_NAME, GRAHA_SHORT, GRAHAS, RASHI, runningDasha, SIGN_LORD } from "./engine/kundali.mjs";
import { AREAS, BAND_NAME, BHAVA_NAME, lifeAreasOfDay, neechaBhanga, ORDINAL } from "./engine/areas.mjs";

// What each planet stands for (कारकत्व), as in the कारक of the twelve areas.
const GRAHA_ABOUT = {
  Sun: "आत्मबल, मान र बुबा", Moon: "मन र आमा", Mars: "साहस, शक्ति र भाइबहिनी", Mercury: "बुद्धि, बोली र पढाइ",
  Jupiter: "ज्ञान, धर्म र सन्तान", Venus: "प्रेम, कला र जीवनसाथी", Saturn: "मेहनत, धैर्य र कर्म", Rahu: "तीव्र चाहना र नौलो बाटो",
  Ketu: "वैराग्य र अध्यात्म",
};
// The eighth house has no reading of its own (areas.mjs); only what it is about is said.
const EIGHTH = "आयु, गोप्य कुरा र अचानक आउने फेरबदल";
const SPECIAL = {
  exalted: "यस राशिमा ऊ उच्च, अर्थात् सबैभन्दा बलियो मानिन्छ", debilitated: "यस राशिमा ऊ नीच, अर्थात् कमजोर मानिन्छ",
  own: "यो उसको आफ्नै राशि हो", moolatrikona: "यो उसको आफ्नै राशि हो",
};

const WORDS = {
  shake: () => ["शाके", "शालिवाहनको नामबाट चलेको संवत्। यो विक्रम संवत्‌भन्दा प्रायः १३५ वर्ष कम हुन्छ र चैत शुक्ल प्रतिपदाबाट फेरिन्छ।"],
  paksha: () => ["पक्ष", "चन्द्रमा बढ्दै जाने पन्ध्र तिथि शुक्ल पक्ष, घट्दै जाने पन्ध्र तिथि कृष्ण पक्ष हो।"],
  tithi: () => ["तिथि", "चन्द्रमा सूर्यबाट १२ अंश टाढिँदा एक तिथि पूरा हुन्छ। एक चान्द्र महिनामा ३० तिथि हुन्छन्।"],
  nakshatra: () => ["नक्षत्र", "चन्द्रमाको बाटोलाई २७ बराबर भाग गरेर दिइएका नाम। जन्मँदा चन्द्रमा जुन भागमा थियो, त्यही जन्म नक्षत्र हो।"],
  charan: () => ["चरण", "एक नक्षत्रका चार भागमध्ये एक। नामको पहिलो अक्षर यसैबाट निस्किन्छ।"],
  yoga: () => ["योग", "सूर्य र चन्द्रमाको स्थान जोडेर निकालिने २७ योगमध्ये एक। ‘विशेष योग’ भनेको भने अर्कै कुरा हो।"],
  karana: () => ["करण", "तिथिको आधा भाग। करण जम्मा ११ किसिमका हुन्छन्।"],
  ghadi: (k) => {
    const minutes = Math.round(k.panchanga.ghati * 24 + k.panchanga.pala * 0.4), h = Math.floor(minutes / 60), m = minutes % 60;
    const clock = [h && `${dv(h)} घण्टा`, m && `${dv(m)} मिनेट`].filter(Boolean).join(" ");
    return ["घडी र पला", `सूर्योदयबाट गनिने पुरानो समय। ६० पलाको एक घडी हुन्छ, र एक घडी भनेको २४ मिनेट।${clock ? ` यहाँ त्यो सूर्योदयपछिको झन्डै ${clock} हो।` : ""}`];
  },
  lagna: () => ["लग्न", "जन्मेको क्षणमा पूर्वी क्षितिजमा उदाइरहेको राशि। चिनाको पहिलो घर यही हो। झन्डै दुई घण्टामा लग्न फेरिन्छ, त्यसैले जन्म समय चाहिन्छ।"],
  rashi: () => ["चन्द्र राशि", "जन्मँदा चन्द्रमा रहेको राशि। नेपालमा राशिफल प्रायः यही राशिबाट हेरिन्छ।"],
  akshar: () => ["नामको पहिलो अक्षर", "जन्म नक्षत्रको चरणअनुसार तोकिएको अक्षर। परम्परामा न्वारनको नाम यसैबाट राखिन्छ।"],
  antar: () => ["अन्तर्दशा", "महादशाको लामो समयभित्र नवै ग्रहको छोटो पालो पनि घुम्छ। त्यही भित्री पालो अन्तर्दशा हो।"],
  mangal: () => ["मङ्गल दोष", "मङ्गल पहिलो, दोस्रो, चौथो, सातौँ, आठौँ वा बाह्रौँ घरमा परे मङ्गल दोष मानिन्छ। परम्परामा यो विवाहको कुरामा हेरिन्छ।"],
  navamsha: () => ["नवांश", "हरेक राशिलाई नौ भाग गरेर बनाइएको अर्को कुण्डली। परम्परामा यसबाट ग्रहको भित्री बल र विवाहको पक्ष हेरिन्छ।"],
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const firstSign = (k) => (k.lagna ?? k.planets.Moon).sign;
const signOf = (k, h) => (firstSign(k) + h - 1) % 12;
const houseOf = (k, g) => ((k.planets[g].sign - firstSign(k) + 12) % 12) + 1;
const inHouse = (k, h) => GRAHAS.filter((g) => houseOf(k, g) === h);
const home = (h) => `${ORDINAL[h - 1]} घर`;

/** Without a birth time the chart is the noon chart: true only if no planet changed its sign that day. */
const noonOnly = (k) => !k.timeKnown && dayCharts(k).some(({ chart }) => GRAHAS.some((g) => chart.planets[g].sign !== k.planets[g].sign));

function lordText(k, h) {
  const sign = signOf(k, h), lord = SIGN_LORD[sign], at = houseOf(k, lord);
  return `कोठाको अङ्क ${dv(sign + 1)} ले <b>${RASHI[sign]}</b> राशि जनाउँछ। यसको स्वामी <b>${GRAHA_NAME[lord]}</b> ${at === h ? "यही घरमा छ" : `${home(at)}मा छ`}।`;
}

/** One house of this chart: what it is about, its sign and lord, who stands in it, and the page's own reading of it. */
function houseHtml(k, h, reasonsHtml) {
  const areas = AREAS.filter((a) => a.house === h), about = areas.length ? areas.map((a) => a.about).join("; ") : EIGHTH;
  const guests = inHouse(k, h).map((g) => {
    const special = neechaBhanga(k, g) ? "यो उसको नीच राशि हो, तर नीचभङ्ग भएकाले त्यो दोष हटेको मानिन्छ" : SPECIAL[k.planets[g].dignity];
    return `<li><b>${GRAHA_SHORT[g]}</b> ${GRAHA_NAME[g]}: ${GRAHA_ABOUT[g]}${special ? `। ${special}` : ""}।</li>`;
  });
  const first = h !== 1 ? "" : k.lagna ? " यो लग्न हो: जन्मँदा पूर्वमा उदाइरहेको राशि।" : " जन्म समय नभएकाले चन्द्र राशिलाई पहिलो घर मानिएको छ।";
  const readings = lifeAreasOfDay(k).filter((a) => a.house === h && a.readings.length === 1).map((a) =>
    `<details><summary>${esc(a.name)}: <b>${BAND_NAME[a.band]}</b></summary>${reasonsHtml(a.readings[0].reasons)}</details>`);
  return `<h3>${home(h)} <span>${BHAVA_NAME[h - 1]} भाव</span></h3><p>${about}।${first}</p><p>${lordText(k, h)}</p>
${guests.length ? `<ul>${guests.join("")}</ul>` : "<p>यहाँ कुनै ग्रह छैन। यो नराम्रो होइन; यस्तो घर यसको स्वामीबाट पढिन्छ।</p>"}
${noonOnly(k) ? "<p>यो दिउँसो १२ बजेको स्थिति हो; जन्म समयअनुसार फरक पर्न सक्छ।</p>" : ""}${readings.join("")}`;
}

/** Reading in a few steps, on the reader's own chart: { houses to light up, what is said }. */
function steps(k, today) {
  const count = (h) => inHouse(k, h).length;
  const busy = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((best, h) => (count(h) > count(best) ? h : best), houseOf(k, "Sun"));
  const empty = [7, 10, 4, 2, 5, 9, 11, 3, 6, 12].find((h) => !count(h));
  const sign = firstSign(k), moon = houseOf(k, "Moon"), names = inHouse(k, busy).map((g) => GRAHA_NAME[g]);
  const list = [
    { houses: [1], numbers: true, text: `चिनामा बाह्र घर (भाव) हुन्छन्। माथिको बीचको कोठा <b>पहिलो घर</b> हो; त्यहाँबाट देब्रेतिर घुम्दै गनिन्छ। अहिले कोठामा यही क्रम देखाइएको छ। यो सबैको चिनामा उही हुन्छ।` },
    { houses: [1], text: `कोठाको सानो अङ्क घरको होइन, <b>राशिको</b> हो: १ मेष, २ वृष, यसरी १२ मीनसम्म। पहिलो घरमा ${dv(sign + 1)} छ, त्यसैले ${k.lagna ? `यो <b>${RASHI[sign]} लग्न</b>को चिना हो` : `यहाँ <b>${RASHI[sign]}</b> राशि पहिलो घर हो`}।` },
    k.lagna && { houses: [moon], text: `<b>चं</b> चन्द्रमा हो। ऊ ${home(moon)}मा, ${dv(k.planets.Moon.sign + 1)} अर्थात् ${RASHI[k.planets.Moon.sign]} राशिमा छ। त्यसैले चन्द्र राशि <b>${RASHI[k.planets.Moon.sign]}</b> हो; राशिफल प्रायः यसैबाट हेरिन्छ।` },
    { houses: [busy], text: `अरू अक्षर पनि ग्रह हुन्। ग्रह जुन घरमा छ, त्यही घरको कुरामा उसको असर हेरिन्छ। यहाँ ${home(busy)}मा <b>${names.length > 1 ? `${names.slice(0, -1).join(", ")} र ${names.at(-1)}` : names[0]}</b> ${names.length > 1 ? "छन्" : "छ"}।` },
    empty && { houses: [empty, houseOf(k, SIGN_LORD[signOf(k, empty)])], text: `खाली घर पनि पढिन्छ। जस्तै ${home(empty)} (${AREAS.find((a) => a.house === empty).name}): ${lordText(k, empty)} त्यसैले यो घर बुझ्न ${GRAHA_NAME[SIGN_LORD[signOf(k, empty)]]} हेरिन्छ।` },
  ].filter(Boolean);
  const run = k.timeKnown && runningDasha(k.dasha, today);
  if (run) {
    const at = houseOf(k, run.maha.lord);
    list.push({ houses: [at], text: `समय <b>दशा</b>ले बताउँछ: ग्रहहरू पालैपालो आउँछन्। अहिले ${GRAHA_NAME[run.maha.lord]}को पालो छ, जो ${home(at)}मा छ। पूरा क्रम तल ‘जीवनको रेखा’मा छ।` });
  }
  list.at(-1).text += " अब कुनै पनि घर थिचेर हेर्नुहोस्।";
  return list;
}

const LOWEST = 150;   // px: a heading and two lines, with the next one showing that there is more
let shown = null;   // { panel, key, opener }
export function closeHelp() {
  if (!shown) return;
  const { panel } = shown;
  shown = null;
  panel.hidden = true; panel.replaceChildren(); panel.style.maxHeight = "";
  const section = panel.closest(".k-person");
  section.querySelectorAll(".k-h.on").forEach((h) => { h.classList.remove("on"); h.setAttribute("aria-pressed", "false"); });
  section.querySelectorAll(".k-word.on").forEach((w) => { w.classList.remove("on"); w.setAttribute("aria-expanded", "false"); });
  section.querySelector(".k-chart")?.classList.remove("numbered");
}
function open(panel, key, html) {
  closeHelp();
  shown = { panel, key };
  panel.innerHTML = `${html}<button type="button" class="k-help-close" aria-label="बन्द गर्नुहोस्">×</button>`;
  panel.hidden = false;
}
const light = (section, houses, pressed) => houses.forEach((h) => {
  const node = section.querySelector(`.k-h[data-h="${h}"]`);
  node.classList.add("on"); if (pressed) node.setAttribute("aria-pressed", "true");
});

/** On a phone the help lies over the foot of the chart: it becomes lower, and scrolls in itself, before it hides the house it speaks of. */
function clear(section, houses) {
  const { panel } = shown, box = panel.getBoundingClientRect();
  const foot = Math.max(...houses.map((h) => section.querySelector(`.k-h[data-h="${h}"]`).getBoundingClientRect().bottom));
  const beside = box.left >= section.querySelector(".k-chart").getBoundingClientRect().right;
  if (!beside && box.top < foot) panel.style.maxHeight = `${Math.max(LOWEST, box.bottom - foot - 4)}px`;
}

/** Answers a press. Pressing the same thing again closes it. */
export function help(target, k, { reasonsHtml, today }) {
  const section = target.closest(".k-person"), key = target.dataset.word ?? target.dataset.h ?? "guide";
  if (target.classList.contains("k-help-close")) { const back = shown?.opener; closeHelp(); back?.focus({ preventScroll: true }); return; }
  if (shown?.key === key && !target.dataset.step) { closeHelp(); return; }
  if (target.dataset.word) {
    const [name, text] = WORDS[key](k);
    open(target.closest(".k-scroll-text, .k-small, .k-say").querySelector(".k-help"), key, `<p><b>${name}:</b> ${text}</p>`);
    target.classList.add("on"); target.setAttribute("aria-expanded", "true");
  } else if (target.dataset.h) {
    open(section.querySelector(".k-pair>.k-help"), key, houseHtml(k, Number(key), reasonsHtml));
    light(section, [Number(key)], true);
    clear(section, [Number(key)]);
  } else {
    const list = steps(k, today), i = Number(target.dataset.step ?? 0), step = list[i];
    open(section.querySelector(".k-pair>.k-help"), "guide", `<p>${step.text}</p><p class="k-steps">${i ? `<button type="button" class="k-guide" data-step="${i - 1}">अघिल्लो</button>` : ""}
${i < list.length - 1 ? `<button type="button" class="k-guide next" data-step="${i + 1}">अर्को</button>` : ""}<span>${dv(i + 1)} / ${dv(list.length)}</span></p>`);
    section.querySelector(".k-chart").classList.toggle("numbered", Boolean(step.numbers));
    light(section, step.houses);
    clear(section, step.houses);
    if (target.dataset.step) (shown.panel.querySelector(".next") ?? shown.panel.querySelector(".k-guide")).focus({ preventScroll: true });
  }
  shown.opener = target.dataset.step ? section.querySelector(".k-howto .k-guide") : target;
}
