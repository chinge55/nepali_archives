"""The committed years of the national patro: whole, in order, and in our own spelling."""

from datetime import date, timedelta
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))

from sitegen.national import ALSO_MAIN, HOURS, load_national  # noqa: E402
from sitegen.pages.patro import FULL, NEW, Calendar, load_days, tithi_index  # noqa: E402
from rashifal_rules import RASHI, readings  # noqa: E402

CONTENT = ROOT / "horoscope" / "content"
NAKSHATRA = """अश्विनी भरणी कृत्तिका रोहिणी मृगशिरा आर्द्रा पुनर्वसु पुष्य आश्लेषा मघा पूर्वाफाल्गुनी उत्तराफाल्गुनी
हस्त चित्रा स्वाती विशाखा अनुराधा ज्येष्ठा मूल पूर्वाषाढा उत्तराषाढा श्रवण धनिष्ठा शतभिषा पूर्वभाद्रपदा उत्तरभाद्रपदा
रेवती""".split()


def minutes(clock):
    hour, minute = map(int, clock.split(":"))
    return hour * 60 + minute


class NationalPatroTests(unittest.TestCase):
    def setUp(self):
        self.years = load_national(CONTENT)
        self.calendar = Calendar(json.loads((ROOT / "horoscope/engine/data/bs-months.json").read_text(encoding="utf-8")))

    def test_each_year_is_whole_and_names_its_source(self):
        self.assertIn(2083, self.years)
        for year, data in self.years.items():
            self.assertEqual(sorted(data["days"]), [d.isoformat() for d in self.calendar.year_days(year)])
            self.assertTrue(data["publisher"] and data["url"].startswith("https://"))

    def test_the_limbs_follow_each_other_without_a_gap(self):
        """What ends before the next sunrise is followed by the next in line: a wrong figure breaks the chain."""
        for data in self.years.values():
            days = data["days"]
            for iso in sorted(days)[:-1]:
                row = days[iso]
                after = days[(date.fromisoformat(iso) + timedelta(days=1)).isoformat()]
                for limb, place, size in (("tithi", tithi_index, 30), ("nakshatra", NAKSHATRA.index, 27),
                                          ("moon_rashi", RASHI.index, 12)):
                    name, *ends = row[limb]
                    self.assertEqual((place(name) + len(ends)) % size, place(after[limb][0]), (iso, limb))
                    times = [minutes(e) for e in ends]
                    self.assertEqual(times, sorted(times), (iso, limb))
                    for time in times:
                        self.assertGreaterEqual(time, minutes(row["sunrise"]), (iso, limb))
                        self.assertLessEqual(time, minutes(after["sunrise"]) + 1440, (iso, limb))

    def test_the_figures_stay_near_our_own_calculation(self):
        """The two methods differ by hours at most, never by a day: a shifted row would show here."""
        computed = load_days(CONTENT)
        for data in self.years.values():
            for iso, row in data["days"].items():
                ours = computed[iso]
                apart = (tithi_index(row["tithi"][0]) - tithi_index(ours["tithi"]["name"]) + 15) % 30 - 15
                self.assertLessEqual(abs(apart), 1, iso)
                self.assertLessEqual(abs(minutes(row["sunrise"]) - minutes(ours["sunrise"])), 4, iso)
                self.assertLessEqual(abs(minutes(row["sunset"]) - minutes(ours["sunset"])), 4, iso)

    def test_the_great_days_stand_on_their_tithi(self):
        """Festivals tied to a tithi, read from the words column, against the figures column."""
        days = self.years[2083]["days"]
        found = {text: iso for iso, row in days.items() for text, _ in row["parva"]}
        for name, wanted in (("घटस्थापना", 0), ("विजयादशमी", 9), ("लक्ष्मीपूजा", 28), ("जनैपूर्णिमा", FULL),
                             ("महाशिवरात्रिव्रत", 27), ("वसन्तपञ्चमी", 4), ("गुरुपूर्णिमा", FULL)):
            index = tithi_index(days[found[name]]["tithi"][0])
            self.assertIn((wanted - index) % 30, (0, 1), (name, found[name]))
        for iso, row in days.items():
            if any(text == "पूर्णिमाव्रत" for text, _ in row["parva"]):
                self.assertIn(tithi_index(row["tithi"][0]), (FULL - 1, FULL), iso)
            if any(text == "दर्शश्राद्ध" for text, _ in row["parva"]):
                self.assertIn(tithi_index(row["tithi"][0]), (NEW - 1, NEW), iso)

    def test_the_words_are_clean_and_the_hours_are_told_apart(self):
        texts = {text for data in self.years.values() for row in data["days"].values() for text, _ in row["parva"]}
        for text in texts:
            self.assertEqual(text, " ".join(text.split()))
            self.assertNotIn("?", text)
        self.assertTrue(ALSO_MAIN <= texts)
        for text in texts:
            self.assertEqual(bool(HOURS.search(text)), "बजे" in text or "बजपछि" in text or text == "चन्द्रोदय", text)


class ReadingRuleTests(unittest.TestCase):
    def test_the_shared_rules_give_the_committed_readings(self):
        for path in CONTENT.glob("panchanga-*.json"):
            for iso, day in json.loads(path.read_text(encoding="utf-8"))["days"].items():
                state = readings(iso, tithi_index(day["tithi"]["name"]), day["yoga"]["name"], day["moon_rashi"]["name"])
                self.assertEqual((state["tithi_class"], state["chandrashtama_rashi"], state["rashis"]),
                                 (day["tithi_class"], day["chandrashtama_rashi"], day["rashis"]), iso)


if __name__ == "__main__":
    unittest.main()
