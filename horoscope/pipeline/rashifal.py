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
import sys
from pathlib import Path

from panchanga import compute

# The rules themselves need no astronomy and live with the site builder, which applies them to
# the facts of the national patro as well.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
from rashifal_rules import readings  # noqa: E402


def day_state(date: dt.date) -> dict:
    """The computed layer for one date + the 12 per-राशि readings."""
    p = compute(date)
    return dict(panchanga=p, **readings(date.isoformat(), p["tithi"].index, p["yoga"].name,
                                        p["moon_rashi"].name))


if __name__ == "__main__":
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
