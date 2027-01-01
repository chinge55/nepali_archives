"""The calendar: today, this month, and the whole Bikram Sambat year.

/patro/             today, its month, राशिफल and the twelve months of this year
/patro/2083/        the twelve months of a year, for every year the data covers
/patro/2026-12-24/  one day, in its month

The days of a year come from the national patro where horoscope/content/national/ holds it
(sitegen/national.py), else from our own calculation; each page says which.
"""

import json
from datetime import date, timedelta
from math import cos, radians

from ..config import SITE_NAME
from ..listing import page_head, trail
from ..national import load_national, monthly, national_days
from ..text import devnum, esc
from .kundali import kundali_available

# How many days of /patro/today/<date>.txt to write ahead of the build date.
TODAY_AHEAD = 60
WEEK = ("आइत", "सोम", "मङ्गल", "बुध", "बिही", "शुक्र", "शनि")
AD_MONTHS = ("जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर",
             "अक्टोबर", "नोभेम्बर", "डिसेम्बर")
TITHI = ("प्रतिपदा", "द्वितीया", "तृतीया", "चतुर्थी", "पञ्चमी", "षष्ठी", "सप्तमी", "अष्टमी", "नवमी",
         "दशमी", "एकादशी", "द्वादशी", "त्रयोदशी", "चतुर्दशी")
FULL, NEW = 14, 29
ORDINAL = ("पहिलो", "दोस्रो", "तेस्रो", "चौथो", "पाँचौँ", "छैटौँ", "सातौँ", "आठौँ", "नवौँ", "दसौँ",
           "एघारौँ", "बाह्रौँ")


class Calendar:
    """Bikram Sambat dates from the month-length table the browser tools also read."""

    def __init__(self, table):
        self.names = table["month_names"]
        self.first = {}      # (year, month) -> the AD date it begins on
        self.length = {}
        day = date.fromisoformat(table["first_day_ad"])
        for year in sorted(table["years"], key=int):
            for month, length in enumerate(table["years"][year], 1):
                self.first[int(year), month] = day
                self.length[int(year), month] = length
                day += timedelta(days=length)

    def of(self, day):
        """(year, month, day) of an AD date."""
        year = day.year + 57
        for key in ((year, month) for year in (year, year - 1) for month in range(12, 0, -1)):
            if self.first[key] <= day:
                return (*key, (day - self.first[key]).days + 1)
        raise ValueError(day)

    def year_days(self, year):
        day = self.first[year, 1]
        return [day + timedelta(days=n) for n in range(sum(self.length[year, m] for m in range(1, 13)))]


def ad_words(day):
    return f"{devnum(day.day)} {AD_MONTHS[day.month - 1]} {devnum(day.year)}"


def clock_words(time):
    """"17:14" as people say it: बेलुका ५:१४. The चिना page reads a time the same way."""
    hour, minute = map(int, time.split(":"))
    part = ("राति" if hour < 4 else "बिहान" if hour < 12 else "दिउँसो" if hour < 16
            else "बेलुका" if hour < 20 else "राति")
    return f"{part} {devnum(hour % 12 or 12)}:{devnum(f'{minute:02d}')}"


def tithi_index(name):
    """0–14 for शुक्ल प्रतिपदा to पूर्णिमा, 15–29 for कृष्ण प्रतिपदा to औंसी."""
    side, _, tithi = name.partition(" ")
    if not tithi:
        return None
    return (15 if side == "कृष्ण" else 0) + (TITHI.index(tithi) if tithi in TITHI else 14)


def moon(index):
    """The Moon as it stands in a tithi: each is twelve degrees of its way from the Sun and back.

    The lit side is on the right while it grows, as seen from Nepal."""
    if index is None:
        return ""
    lit = ""
    if index == FULL:
        lit = '<circle class="lit" cx="32" cy="32" r="30"/>'
    elif index != NEW:
        angle = (index + .5) * 12
        growing = angle < 180
        edge = cos(radians(angle))
        bulge = int(edge < 0) if growing else int(edge > 0)
        lit = (f'<path class="lit" d="M32 2A30 30 0 0 {int(growing)} 32 62'
               f'A{abs(edge) * 30:.1f} 30 0 0 {bulge} 32 2Z"/>')
    return f'<svg class="pt-moon" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30"/>{lit}</svg>'


def load_days(content):
    days = {}
    # content/computed/ is build output from horoscope/engine/compute.mjs for
    # dates past the committed data. It is read first so that committed,
    # reviewed days win wherever the two overlap.
    for folder in (content / "computed", content):
        for f in sorted(folder.glob("panchanga-*.json")):
            days.update(json.loads(f.read_text(encoding="utf-8"))["days"])
    return days


class Patro:
    def __init__(self, days, calendar):
        self.days, self.calendar = days, calendar
        self.years = [year for year in sorted({calendar.of(date.fromisoformat(d))[0] for d in days})
                      if all(d.isoformat() in days for d in calendar.year_days(year))]

    def tithis(self, iso):
        """The tithi at sunrise, and a second one that begins and ends before the next sunrise."""
        if "tithis" in self.days[iso]:
            return self.days[iso]["tithis"]
        first = tithi_index(self.days[iso]["tithi"]["name"])
        after = self.days.get((date.fromisoformat(iso) + timedelta(days=1)).isoformat())
        following = tithi_index(after["tithi"]["name"]) if after else None
        if first is not None and following is not None and (following - first) % 30 == 2:
            return [first, (first + 1) % 30]
        return [first]

    def tithi_name(self, index, *, side=False):
        name = "पूर्णिमा" if index == FULL else "औंसी" if index == NEW else TITHI[index % 15]
        return f"{'शुक्ल' if index < 15 else 'कृष्ण'} {name}" if side else name

    def main_parva(self, iso):
        """The fasts and festivals to name below a month (national.py says which)."""
        return [text for text, main in self.days.get(iso, {}).get("parva", ()) if main]

    def turn(self, year, month, up):
        """The buttons that turn the month of a day: plain links to the year's page, which patro.js opens in place."""
        links = []
        for kind, label, step in (("pv", "अघिल्लो", -1), ("nx", "अर्को", 1)):
            other, m = year + (month - 1 + step) // 12, (month - 1 + step) % 12 + 1
            shown = other in self.years
            name = self.calendar.names[m - 1]
            links.append(f'<a class="{kind}" href="{up}{other if shown else self.years[0]}/#m{m}" aria-label="{label} महिना, {name}"'
                         f'{"" if shown else " hidden"}><span>{name}</span></a>')
        today = f'<a class="now" href="{up or "./"}"{"" if up else " hidden"}>आज</a>'
        return (f'<nav class="pt-turn" aria-label="महिना बदल्नुहोस्" data-at="{year}-{month}" data-up="{up}" '
                f'data-years="{" ".join(map(str, self.years))}" data-pagefind-ignore>{today}{"".join(links)}'
                '<span class="pt-said" role="status"></span></nav>')

    def month(self, year, month, up, *, mark="", current="date", sheet=False):
        """One month as a leaf of a wall calendar: गते large, the AD day small, the tithi below."""
        first, length = self.calendar.first[year, month], self.calendar.length[year, month]
        last = first + timedelta(days=length - 1)
        if sheet and first.year != last.year:
            span = f"{AD_MONTHS[first.month - 1]} {devnum(first.year)} – {AD_MONTHS[last.month - 1]} {devnum(last.year)}"
        else:
            span = f"{AD_MONTHS[first.month - 1]}–{AD_MONTHS[last.month - 1]}" + (f" {devnum(last.year)}" if sheet else "")
        cells = ["<td></td>"] * (first.isoweekday() % 7)
        feasts, fasts = [], []
        for n in range(length):
            day = first + timedelta(days=n)
            iso = day.isoformat()
            if iso not in self.days:
                cells.append(f"<td><b>{devnum(n + 1)}</b><i>{day.day}</i></td>")
                continue
            tithis = [t for t in self.tithis(iso) if t is not None]
            shape = ' class="full"' if FULL in tithis else ' class="new"' if NEW in tithis else ""
            here = f' aria-current="{current}"' if iso == mark else ""
            parva = self.main_parva(iso)
            festivals = [text for text in parva if not monthly(text)]
            quiet = [esc(text) for text in parva if monthly(text)]
            if quiet:
                fasts.append(f"<b>{devnum(n + 1)}</b>&nbsp;{' र '.join(quiet)}")
            if festivals:
                feasts.append(f'<li><a href="{up}{iso}/"><b>{devnum(n + 1)}</b> {esc(", ".join(festivals))}</a></li>')
            cells.append(f'<td{" class=f" if festivals else ""}><a href="{up}{iso}/"{here}><b{shape}>{devnum(n + 1)}</b>'
                         f'{"<br>".join(self.tithi_name(t) for t in tithis)}<i>{day.day}</i></a></td>')
        cells += ["<td></td>"] * (-len(cells) % 7)
        rows = "".join(f'<tr>{"".join(cells[i:i + 7])}</tr>\n' for i in range(0, len(cells), 7))
        name = self.calendar.names[month - 1]
        kind = 'class="pt-leaflet pt-sheet"' if sheet else f'class="pt-leaflet" id="m{month}"'
        turn = self.turn(year, month, up) if sheet and self.years else ""
        return (f'<div {kind}>{turn}<table class="pt-month">'
                f'<caption>{name}{f" {devnum(year)}" if sheet else ""} <span>{span}</span></caption>\n'
                f'<thead><tr>{"".join(f"<th scope=col>{w}</th>" for w in WEEK)}</tr></thead>\n<tbody>{rows}</tbody></table>'
                + (f'\n<ul class="pt-feasts">{"".join(feasts)}</ul>' if feasts else "")
                + (f'\n<p class="pt-fasts">{", ".join(fasts)}</p>' if fasts else "") + '</div>\n')

    def year(self, year, up, *, mark=""):
        """The index of the months and all twelve of them."""
        marked = any(self.main_parva(d.isoformat()) for d in self.calendar.year_days(year))
        names = "".join(f'<a href="#m{m}">{name}</a>' for m, name in enumerate(self.calendar.names, 1))
        months = "".join(self.month(year, m, up, mark=mark) for m in range(1, 13))
        return (f'<nav class="pt-months" aria-label="महिना">{names}</nav>\n<div class="pt-year">\n{months}</div>\n'
                '<p class="pt-key">ठूलो अङ्क गते हो, सानो अङ्क अङ्ग्रेजी तारिख। मुनि काठमाडौंको सूर्योदयको तिथि छ; '
                'दुई तिथि लेखिएको दिन दोस्रो तिथि भोलिपल्टको सूर्योदय नहुँदै सकिन्छ। '
                f'{"थोप्लो भएको दिनको पर्व महिनाको तल लेखिएको छ। " if marked else ""}'
                '<b class="full">१५</b> पूर्णिमा, <b class="new">३०</b> औंसी।</p>\n')

    def day(self, iso, tag):
        """The leaf of one day: the date, the Moon and the five limbs with their end times."""
        p, day = self.days[iso], date.fromisoformat(iso)
        year, month, gate = self.calendar.of(day)

        def until(ends):
            if not ends:       # it runs past the last day of the printed year
                return ""
            end_day, time = ends.split("T")
            offset = (date.fromisoformat(end_day) - day).days
            before = {0: "", 1: "भोलिपल्ट "}.get(offset, f"{devnum(offset)} दिनपछि " if offset > 0 else f"{esc(end_day)} ")
            return f"{before}{clock_words(time)} सम्म"

        tithis = self.tithis(iso)
        extra = f'<br>त्यसपछि {self.tithi_name(tithis[1], side=True)}' if len(tithis) > 1 else ""
        if p.get("tithi_after"):
            extra += f', {until(p["tithi_after"])}'
        parva = ", ".join(f"<b>{esc(text)}</b>" if main and not monthly(text) else esc(text) for text, main in p.get("parva", ()))
        limbs = "".join(
            f'<div><dt>{label}</dt><dd><b>{esc(p[key]["name"])}</b> <span>{until(p[key]["ends"])}{extra if key == "tithi" else ""}</span></dd></div>'
            for label, key in (("तिथि", "tithi"), ("नक्षत्र", "nakshatra"), ("योग", "yoga"), ("करण", "karana"),
                               ("चन्द्र राशि", "moon_rashi")))
        saturday = " sat" if day.isoweekday() == 6 else ""
        return f"""<section class="pt-day">
<div class="pt-leaf{saturday}"><span class="pt-gate" aria-hidden="true">{devnum(gate)}</span>
<{tag} class="pt-bs">{self.calendar.names[month - 1]} {devnum(gate)}, {devnum(year)} <span>{esc(p['vara'])}</span></{tag}>
<p class="pt-date"><time datetime="{iso}">{ad_words(day)}</time></p>{moon(tithis[0])}</div>
{f'<p class="pt-parva">{parva}</p>' if parva else ""}<dl class="pt-panch">{limbs}
<div><dt>सूर्योदय</dt><dd><b>{clock_words(p['sunrise'])}</b> <span>सूर्यास्त {clock_words(p['sunset'])}</span></dd></div></dl>
<p class="pt-ashtam">चन्द्राष्टम: <b>{esc(p['chandrashtama_rashi'])}</b> राशि। तिथि वर्ग: {esc(p['tithi_class'])}।</p>
</section>
"""


def rashifal(p, prose, china_link):
    tiles, cards = [], []
    for r in p["rashis"]:
        name, valence = esc(r["rashi"]), esc(r["valence"])
        flag = ('<p class="flag">चन्द्राष्टम: सोच-विचार गरेर मात्र नयाँ काम थाल्नुहोस्।</p>'
                if r["chandrashtama"] else "")
        rule = r["rule"].replace(f"{r['house']}औँ", ORDINAL[r["house"] - 1], 1).replace(str(r["house"]), devnum(r["house"]), 1)
        cards.append(f"""<div class="pt-card" data-rashi="{name}">
<h3>{name} <span class="val v-{valence}">{valence}</span></h3>
<p class="nam">नामाक्षर: {esc(r['namakshar'])}</p>
{flag}<p>{esc(prose.get(r['rashi'], r['text']))}</p>
<p class="rule">{esc(rule)}</p>
</div>""")
        tiles.append(f'<button class="zt" type="button" data-rashi="{name}" aria-pressed="false">{name}'
                     f'<span class="v-{valence}">{valence}</span><span class="ltr">{esc(" ".join(r["namakshar"].split()[:3]))}</span></button>')
    return f"""<section class="pt-rashi">
<h2 id="rashifal">राशिफल</h2>
<p class="pt-hint">आफ्नो राशि छान्नुहोस्। राशि थाहा नभए नामको पहिलो अक्षरबाट हेर्नुहोस्।{china_link}</p>
<div class="zg" id="zg">
{chr(10).join(tiles)}
</div>
<div class="pt-detail">
{''.join(cards)}
</div>
</section>
"""


# The national patro follows the traditional सौरोक्त method, our calculation the true places of the
# Sun and the Moon: in 2083 the tithi at sunrise differs on 34 days (horoscope/engine/README.md).
NATIONAL = """यस सालका तिथि, नक्षत्र, तिनका समय र चाडपर्व <a href="{url}" rel="noopener">{publisher}को राष्ट्रिय पञ्चाङ्ग {year}</a>
बाट लिइएका हुन्।"""
COMPUTED = """{year} सालको राष्ट्रिय पञ्चाङ्ग यहाँ राखिएको छैन। यहाँका तिथि सूर्य र चन्द्रमाको वास्तविक स्थितिबाट हामीले
गनेका हुन्, त्यसैले केही दिन राष्ट्रिय पञ्चाङ्गमा अर्कै तिथि हुन सक्छ। व्रत र चाडपर्व राष्ट्रिय पञ्चाङ्गअनुसार मान्नुहोस्।"""
RASHIFAL_NOTE = """राशिफलका नियम फलदीपिका अध्याय २६ र बृहत्संहिता अध्याय १०४ का हुन्; त्यो खण्ड सांस्कृतिक जानकारी र
मनोरञ्जनका लागि मात्र हो। स्वास्थ्य, आर्थिक वा कानुनी निर्णयका लागि प्रयोग नगर्नुहोस्।"""
# The date in Nepal, whatever the clock of the reader's own country says. 20700000 ms = UTC+5:45.
NEPAL_TODAY = "var t=new Date(Date.now()+20700000).toISOString().slice(0,10);"


def write_patro_page(context, page, assets):
    """Write today's page, every day and every whole year. Returns True if written.

    /patro/ is static too. A script moves a reader to the right day if the page was built
    on another date; the daily build keeps it fresh for everyone else."""
    content = context.root / "horoscope" / "content"
    table = context.root / "horoscope" / "engine" / "data" / "bs-months.json"
    days = load_days(content)
    if not days or not table.is_file():
        print("patro: no committed panchanga data — page skipped")
        return False
    prose_all = {}
    for f in sorted(content.glob("20??-??.json")):
        prose_all.update(json.loads(f.read_text(encoding="utf-8"))["days"])
    national = load_national(content)
    for data in national.values():
        for iso, day in national_days(data, days, tithi_index).items():
            # A reading written for the computed day no longer fits where the official one changes its tone.
            tone = {r["rashi"]: r["valence"] for r in days[iso]["rashis"]}
            prose_all[iso] = {r["rashi"]: prose_all[iso][r["rashi"]] for r in day["rashis"]
                              if r["rashi"] in prose_all.get(iso, {}) and tone[r["rashi"]] == r["valence"]}
            days[iso] = day
    calendar = Calendar(json.loads(table.read_text(encoding="utf-8")))
    patro = Patro(days, calendar)
    npt_today = context.build_date.isoformat()
    china = kundali_available(context.root)
    today_iso = max((d for d in days if d <= npt_today), default=min(days))
    style = f"<style>{assets.patro_css}</style>\n"
    ready = "<script>document.documentElement.classList.add('js')</script>\n"

    def source(year):
        if year in national:
            return NATIONAL.format(year=devnum(year), url=esc(national[year]["url"]), publisher=esc(national[year]["publisher"]))
        return COMPUTED.format(year=devnum(year))

    def bs_words(iso):
        year, month, gate = calendar.of(date.fromisoformat(iso))
        return f"{calendar.names[month - 1]} {devnum(gate)}, {devnum(year)}"

    def parts(iso, up, tag, current):
        year, month, _ = calendar.of(date.fromisoformat(iso))
        china_link = f' <a href="{up}../kundali/">जन्म मितिबाट चिना हेर्नुहोस्</a>' if china else ""
        top = (f'<div class="pt-top">\n{patro.day(iso, tag)}'
               f'{patro.month(year, month, up, mark=iso, current=current, sheet=True)}</div>\n')
        return year, top, rashifal(days[iso], prose_all.get(iso, {}), china_link)

    def today_page(iso, today=npt_today):
        year, top, rashi = parts(iso, "", "h2", "date")
        # The unbroken run of days around this one: a reader's date inside it has a page.
        low = high = date.fromisoformat(iso)
        while (low - timedelta(days=1)).isoformat() in days:
            low -= timedelta(days=1)
        while (high + timedelta(days=1)).isoformat() in days:
            high += timedelta(days=1)
        fresh = (f'<script>(function(){{{NEPAL_TODAY}if(t==="{iso}")return;'
                 f'if(t>="{low}"&&t<="{high}")location.replace("/patro/"+t+"/");'
                 'else document.documentElement.setAttribute("data-patro-stale","true");})()</script>\n')
        head = page_head("पात्रो", facts=(f"वि.सं. {devnum(year)}", '<a href="#rashifal">राशिफल</a>',
                                          f'<a href="#sal">{devnum(year)} सालको पूरै पात्रो</a>'))
        body = f"""{trail(("../", "गृह"))}{head}<p id="patro-stale" class="pt-stale{" is-stale" if iso != today else ""}" role="status" data-pagefind-ignore>यो पात्रो पुरानो छ। यहाँ {bs_words(iso)} को पात्रो देखाइएको छ; आजको विवरण उपलब्ध छैन।</p>
{top}{rashi}<section class="pt-all">
<h2 id="sal">{devnum(year)} सालको पूरै पात्रो</h2>
<p class="pt-hint">{source(year)}</p>
{patro.year(year, "", mark=iso)}</section>
<p class="pt-note">{RASHIFAL_NOTE}</p>
<script>{assets.patro_js}</script>"""
        return page(f"नेपाली पात्रो {devnum(year)} — आज {bs_words(iso)} · {SITE_NAME}", body,
                    desc=f"आजको मिति, तिथि, नक्षत्र र राशिफल, र {devnum(year)} सालका बाह्रै महिनाको पात्रो (काठमाडौं)",
                    css_depth=1, extra_head=fresh + ready + style, active="patro", canon="patro/")

    def day_page(iso):
        year, top, rashi = parts(iso, "../", "h1", "page")
        whole = f"../{year}/" if year in patro.years else ""
        around = []
        for step, kind, label in ((-1, "pv", "अघिल्लो दिन"), (1, "nx", "अर्को दिन")):
            other = (date.fromisoformat(iso) + timedelta(days=step)).isoformat()
            if other in days:
                around.append(f'<a class="{kind}" href="../{other}/"><span class="lbl">{label}</span>{bs_words(other)}</a>')
        way = [("../../", "गृह"), ("../", "पात्रो")] + ([(whole, devnum(year))] if whole else [])
        body = f"""{trail(*way)}{top}{rashi}<nav class="seqnav" aria-label="अघिल्लो र अर्को दिन">{"".join(around)}</nav>
<p class="pt-note">{source(year)} {RASHIFAL_NOTE}</p>
<script>{assets.patro_js}</script>"""
        return page(f"{bs_words(iso)} को पात्रो · {SITE_NAME}", body,
                    desc=f"{bs_words(iso)} ({ad_words(date.fromisoformat(iso))}) को तिथि, नक्षत्र, योग, करण र राशिफल (काठमाडौं)",
                    css_depth=2, extra_head=ready + style, active="patro", canon=f"patro/{iso}/", noindex=True)

    def year_page(year):
        first, last = calendar.year_days(year)[0], calendar.year_days(year)[-1]
        around = "".join(
            f'<a class="{kind}" href="../{other}/"><span class="lbl">{label}</span>{devnum(other)}</a>'
            for other, kind, label in ((year - 1, "pv", "अघिल्लो साल"), (year + 1, "nx", "अर्को साल")) if other in patro.years)
        head = page_head(f"पात्रो {devnum(year)}", facts=(f"{ad_words(first)} देखि {ad_words(last)} सम्म",))
        mark = (f'<script>(function(){{{NEPAL_TODAY}var a=document.querySelector(\'a[href="../\'+t+\'/"]\');'
                'if(a)a.setAttribute("aria-current","date");})()</script>')
        body = f"""{trail(("../../", "गृह"), ("../", "पात्रो"))}{head}<section class="pt-all">
<p class="pt-hint">{source(year)}</p>
{patro.year(year, "../")}</section>
{f'<nav class="seqnav" aria-label="अघिल्लो र अर्को साल">{around}</nav>' if around else ""}
{mark}"""
        return page(f"नेपाली पात्रो {devnum(year)} — बाह्रै महिना, तिथिसहित · {SITE_NAME}", body,
                    desc=f"वि.सं. {devnum(year)} का बाह्रै महिनाको पात्रो: गते, तिथि, पूर्णिमा, औंसी र अङ्ग्रेजी तारिख (काठमाडौं)",
                    css_depth=2, extra_head=style, active="patro", canon=f"patro/{year}/")

    out = context.site / "patro"
    out.mkdir(exist_ok=True)

    def write(name, html):
        (out / name).mkdir(exist_ok=True)
        (out / name / "index.html").write_text(html, encoding="utf-8")

    write("", today_page(today_iso))
    for iso in days:
        write(iso, day_page(iso))
    for year in patro.years:
        write(str(year), year_page(year))
    # /patro/ as it should read on each coming day. A Worker in front of the
    # site, deployed separately, serves the file for the current Nepal date at
    # /patro/, so the page turns over at midnight without a rebuild. Not
    # .html: these are not pages of their own, and stay out of the sitemap,
    # the search index and the link check.
    ahead = (context.build_date + timedelta(days=TODAY_AHEAD)).isoformat()
    today_dir = out / "today"
    today_dir.mkdir(exist_ok=True)
    for iso in days:
        # One day back as well, for a build that runs just before midnight.
        if (context.build_date - timedelta(days=1)).isoformat() <= iso <= ahead:
            (today_dir / f"{iso}.txt").write_text(today_page(iso, today=iso), encoding="utf-8")
    return True
