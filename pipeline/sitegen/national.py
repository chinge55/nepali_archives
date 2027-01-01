"""The national patro (राष्ट्रिय पञ्चाङ्ग) laid over our own calculation.

horoscope/content/national/<year>.json holds a year as printed by the Nepal Panchanga
committee: tithi, nakshatra, yoga, karana, the Moon's sign, sunrise and sunset, and the
fasts, festivals and days of each date. Where a year has such a file, the pages show it;
other years keep the computed days, and say so.
"""

from datetime import date, timedelta
import json
import re

from rashifal_rules import readings

LIMBS = ("tithi", "nakshatra", "yoga", "karana", "moon_rashi")
# Entries of the print that are hours for the astrologer, not days for everyone.
# They carry a clock time (भद्रा, धनिष्ठापञ्चक, त्रिपुष्कर …) or tell the first evening of the new Moon.
HOURS = re.compile(r"[०-९]\s*[:।]\s*[०-९]|^चन्द्रोदय$")

# The lists below the months name what the print itself sets in heavy type, and these days, which it
# prints light though every reader looks for them (or, for the two poets, though this is their archive).
ALSO_MAIN = {"नववर्षारम्भ", "आमाको मुख हेर्ने", "लोकतन्त्र दिवस", "गणतन्त्र दिवस", "भानुजयन्ती",
             "कवि शिरोमणि लेखनाथ जयन्ती", "बालदिवस", "माघीपर्व"}

# Fasts and rites that return with the Moon every month (or each day of सोह्रश्राद्ध): they are gathered in one
# line, so that the festivals of a month stand out. The two great एकादशी count as festivals.
MONTHLY = re.compile(r"^(सोम|शनि)?प्रदोषव्रत$|^(भौमा|बुधा|अ)ष्टमी(व्रत)?$|एकादशीव्रत$|^पूर्णिमाव्रत$"
                     r"|^म(ं|ङ्)गलच(ौथी|तुर्थी) ?व्रत$|^रविसप्तमीव्रत$|श्राद्ध$")
GREAT = {"हरिशयनी एकादशीव्रत", "हरिबोधिनीएकादशीव्रत"}


def monthly(text):
    return bool(MONTHLY.search(text)) and text not in GREAT


def load_national(content):
    years = {}
    for path in sorted((content / "national").glob("[0-9]*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        years[data["year"]] = data
    return years


def _ends(iso, clock):
    """"29:39" of a date as the moment it is: 05:39 of the next day."""
    hour, minute = map(int, clock.split(":"))
    day = date.fromisoformat(iso) + timedelta(days=hour // 24)
    return f"{day}T{hour % 24:02d}:{minute:02d}"


def national_days(data, computed, tithi_index):
    """{iso: day} in the shape of the computed days, for the dates both hold."""
    printed, days = data["days"], {}
    order = sorted(printed)
    for i, iso in enumerate(order):
        if iso not in computed:
            continue
        row, day = printed[iso], dict(computed[iso])
        day.update(sunrise=row["sunrise"], sunset=row["sunset"], national=True)
        for limb in LIMBS:
            name, *ends = row[limb]
            # No time today: the limb runs on, and a later day names its end.
            end = next((_ends(later, printed[later][limb][1]) for later in order[i:i + 4]
                        if len(printed[later][limb]) > 1), None)
            day[limb] = {"name": name, "ends": end}
        day["parva"] = [(text, bool(main) or text in ALSO_MAIN) for text, main in row["parva"] if not HOURS.search(text)]
        day["tithis"] = [tithi_index(row["tithi"][0])]
        if len(row["tithi"]) > 2:
            day["tithis"].append((day["tithis"][0] + 1) % 30)
            day["tithi_after"] = _ends(iso, row["tithi"][2])
        day.update(readings(iso, day["tithis"][0], day["yoga"]["name"], day["moon_rashi"]["name"]))
        days[iso] = day
    return days
