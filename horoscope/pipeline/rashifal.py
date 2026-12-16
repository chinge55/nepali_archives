#!/usr/bin/env python3
"""rashifal.py — the per-राशि daily state machine (Stage 2).

Everything here is computed from classical, public-domain rules
(horoscope/rules.md). The per-राशि day quality derives from:

  1. चन्द्र गोचर house — today's Moon counted from each राशि.
     Favorable in 1,3,6,7,10,11; the 8th is चन्द्राष्टम (फलदीपिका अ.२६).
  2. तिथि class — नन्दा/भद्रा/जया/रिक्ता/पूर्णा pentads; रिक्ता cautioned.
  3. योग class — the nine classically inauspicious yogas.

The prose is a TEMPLATE POOL in the measured register (reviews/04 §4),
selected deterministically by (date, राशि) so builds are reproducible.
Templates are house prose, clearly labelled मनोरञ्जन on the page — the
computed facts above are the citable part. [Nepali template text pending
native-speaker review — flagged in plan.md Stage 2.]
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

from panchanga import RASHI, compute

# फलदीपिका अ.२६: favorable houses for the transiting Moon from the राशि
FAVORABLE_HOUSES = {1, 3, 6, 7, 10, 11}
CHANDRASHTAMA_HOUSE = 8

# tithi pentads (1-based index within the 15-tithi paksha cycle)
TITHI_CLASS = ["नन्दा", "भद्रा", "जया", "रिक्ता", "पूर्णा"]  # idx % 5
INAUSPICIOUS_YOGAS = {"विष्कम्भ", "अतिगण्ड", "शूल", "गण्ड", "व्याघात",
                      "वज्र", "व्यतीपात", "परिघ", "वैधृति"}

# नामाक्षर table (reviews/01 §2) and the template pools live in one shared
# file so this module and the build-time engine (horoscope/engine/) cannot
# drift apart. Pools are {valence: {slot: [variants]}} — soft potential mood,
# one hedged caution (register per reviews/04 §4).
_SHARED = json.loads(
    (Path(__file__).resolve().parent.parent / "rashifal_templates.json")
    .read_text(encoding="utf-8"))
NAMAKSHAR = _SHARED["namakshar"]
T = _SHARED["templates"]


def _pick(pool: list[str], seed: str, salt: str) -> str:
    digest = hashlib.sha256(f"{seed}:{salt}".encode()).digest()
    return pool[digest[0] % len(pool)]


def day_state(date: dt.date) -> dict:
    """The computed layer for one date + the 12 per-राशि readings."""
    p = compute(date)
    tithi_idx = p["tithi"].index % 15          # position within the paksha
    tithi_class = TITHI_CLASS[tithi_idx % 5]
    yoga_bad = p["yoga"].name in INAUSPICIOUS_YOGAS
    moon_idx = p["moon_rashi"].index

    rashis = []
    for i, name in enumerate(RASHI):
        house = ((moon_idx - i) % 12) + 1      # Moon counted from this राशि
        chandrashtama = house == CHANDRASHTAMA_HOUSE
        score = (2 if house in FAVORABLE_HOUSES else -1) \
            + (-3 if chandrashtama else 0) \
            + (-1 if tithi_class == "रिक्ता" else 0) \
            + (-1 if yoga_bad else 0)
        valence = "शुभ" if score >= 2 else ("सावधान" if score <= -2 else "मध्यम")

        seed = f"{date.isoformat()}:{name}"
        pools = T[valence]
        cats = sorted(pools["domains"])
        d1 = _pick(cats, seed, "c1")
        d2 = _pick([c for c in cats if c != d1], seed, "c2")
        text = " ".join((
            _pick(pools["opening"], seed, "o"),
            _pick(pools["domains"][d1], seed, "d1"),
            _pick(pools["domains"][d2], seed, "d2"),
            _pick(pools["caveat"], seed, "cv"),
            _pick(pools["advice"], seed, "a"),
        ))
        rule = (f"चन्द्रमा {name}बाट {house}औँ स्थानमा — "
                + ("चन्द्राष्टम" if chandrashtama else
                   ("शुभ स्थान" if house in FAVORABLE_HOUSES else "सामान्य स्थान"))
                + " (फलदीपिका, अध्याय २६)")
        rashis.append(dict(rashi=name, namakshar=NAMAKSHAR[name], house=house,
                           chandrashtama=chandrashtama, valence=valence,
                           text=text, rule=rule))

    return dict(panchanga=p, tithi_class=tithi_class, yoga_bad=yoga_bad,
                chandrashtama_rashi=RASHI[(moon_idx - 7) % 12], rashis=rashis)


if __name__ == "__main__":
    import sys
    date = (dt.date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1
            else dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=45))).date())
    s = day_state(date)
    p = s["panchanga"]
    print(f"{p['bs_str']} · तिथि {p['tithi'].name} ({s['tithi_class']}) · "
          f"योग {p['yoga'].name}{' (अशुभ)' if s['yoga_bad'] else ''} · "
          f"चन्द्राष्टम: {s['chandrashtama_rashi']}")
    for r in s["rashis"]:
        flag = " ⚠चन्द्राष्टम" if r["chandrashtama"] else ""
        print(f"\n{r['rashi']} ({r['valence']}{flag}) — {r['rule']}")
        print(f"  {r['text']}")
