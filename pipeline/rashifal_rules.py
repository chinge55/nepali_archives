"""The readings of a day (राशिफल) from three facts: its tithi, its yoga and the Moon's sign.

Pure rules, no astronomy (horoscope/rules.md). horoscope/pipeline/rashifal.py feeds them with
computed facts, national_patro.py with those of the national patro. The build-time engine
horoscope/engine/rashifal.mjs holds the same rules: change both.
"""

import hashlib
import json
from pathlib import Path

RASHI = ("मेष", "वृष", "मिथुन", "कर्कट", "सिंह", "कन्या", "तुला", "वृश्चिक", "धनु", "मकर", "कुम्भ", "मीन")
# फलदीपिका अ.२६: favorable houses for the transiting Moon from the राशि
FAVORABLE_HOUSES = {1, 3, 6, 7, 10, 11}
CHANDRASHTAMA_HOUSE = 8
# tithi pentads (1-based index within the 15-tithi paksha cycle)
TITHI_CLASS = ("नन्दा", "भद्रा", "जया", "रिक्ता", "पूर्णा")  # idx % 5
INAUSPICIOUS_YOGAS = {"विष्कम्भ", "अतिगण्ड", "शूल", "गण्ड", "व्याघात", "वज्र", "व्यतीपात", "परिघ", "वैधृति"}

# नामाक्षर table (reviews/01 §2) and the template pools live in one shared
# file so this module and the build-time engine (horoscope/engine/) cannot
# drift apart. Pools are {valence: {slot: [variants]}} — soft potential mood,
# one hedged caution (register per reviews/04 §4).
_SHARED = json.loads((Path(__file__).resolve().parent.parent / "horoscope" / "rashifal_templates.json")
                     .read_text(encoding="utf-8"))
NAMAKSHAR = _SHARED["namakshar"]
TEMPLATES = _SHARED["templates"]


def _pick(pool, seed, salt):
    digest = hashlib.sha256(f"{seed}:{salt}".encode()).digest()
    return pool[digest[0] % len(pool)]


def readings(iso, tithi_index, yoga, moon_rashi):
    """tithi_index counts from शुक्ल प्रतिपदा = 0; yoga and moon_rashi are names."""
    tithi_class = TITHI_CLASS[tithi_index % 15 % 5]
    yoga_bad = yoga in INAUSPICIOUS_YOGAS
    moon_index = RASHI.index(moon_rashi)
    rashis = []
    for i, name in enumerate(RASHI):
        house = ((moon_index - i) % 12) + 1      # Moon counted from this राशि
        chandrashtama = house == CHANDRASHTAMA_HOUSE
        score = ((2 if house in FAVORABLE_HOUSES else -1) + (-3 if chandrashtama else 0)
                 + (-1 if tithi_class == "रिक्ता" else 0) + (-1 if yoga_bad else 0))
        valence = "शुभ" if score >= 2 else ("सावधान" if score <= -2 else "मध्यम")
        seed = f"{iso}:{name}"
        pools = TEMPLATES[valence]
        categories = sorted(pools["domains"])
        first = _pick(categories, seed, "c1")
        second = _pick([c for c in categories if c != first], seed, "c2")
        text = " ".join((
            _pick(pools["opening"], seed, "o"),
            _pick(pools["domains"][first], seed, "d1"),
            _pick(pools["domains"][second], seed, "d2"),
            _pick(pools["caveat"], seed, "cv"),
            _pick(pools["advice"], seed, "a"),
        ))
        place = ("चन्द्राष्टम" if chandrashtama else
                 "शुभ स्थान" if house in FAVORABLE_HOUSES else "सामान्य स्थान")
        rashis.append({"rashi": name, "namakshar": NAMAKSHAR[name], "house": house, "valence": valence,
                       "chandrashtama": chandrashtama,
                       "rule": f"चन्द्रमा {name}बाट {house}औँ स्थानमा — {place} (फलदीपिका, अध्याय २६)",
                       "text": text})
    return {"tithi_class": tithi_class, "yoga_bad": yoga_bad,
            "chandrashtama_rashi": RASHI[(moon_index - 7) % 12], "rashis": rashis}
