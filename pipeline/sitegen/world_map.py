"""The birthplace map of /kundali/, cut into small files that the page fetches one at a time.

The data (assets/kundali/map/, made by pipeline/world_map.py) is written to a folder named by its content:

  desh.json           every country: names, clocks, first view; well-known cities in Nepali
  <CC>.json           the borders of one country with its largest towns
  <CC>/<x>_<y>.txt    the other places of one square of the country, fetched when the map is near

Nothing of it is loaded before the reader asks for the map or types a place we do not know.
"""

import json
import math
from collections import defaultdict

from .assets import asset_version

FILES = ("countries.json", "shapes.jsonl", "towns.tsv")
FIRST = 300                      # the towns that come with the borders
SQUARES = (400, 32, 16, 8, 4, 2, 1, .5, .25)
SQUARE_BYTES = 20_000            # about 8 KB once compressed


def world_map_available(root) -> bool:
    return all((root / "assets" / "kundali" / "map" / name).exists() for name in FILES)


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _squares(rows, size):
    out = defaultdict(list)
    for row in rows:
        out[f"{math.floor(row[2] / 1000 / size)}_{math.floor(row[1] / 1000 / size)}"].append(
            f"{row[0]}\t{row[1]}\t{row[2]}" + (f"\t{row[3]}" if row[3] else ""))
    return {key: "\n".join(lines) for key, lines in out.items()}


def write_world_map(root, out) -> str:
    """Write the map's files below `out`; return the name of their folder."""
    source = root / "assets" / "kundali" / "map"
    countries, shapes, towns = ((source / name).read_text(encoding="utf-8") for name in FILES)
    folder = f"naksa-{asset_version(countries + shapes + towns)}"
    target = out / folder
    _write(target / "desh.json", json.dumps(json.loads(countries), ensure_ascii=False, separators=(",", ":")))
    places = defaultdict(list)
    for line in towns.splitlines():
        cc, name, lat, lon, clock = line.split("\t")
        places[cc].append((name, int(lat), int(lon), int(clock)))
    for line in shapes.splitlines():
        shape = json.loads(line)
        cc = shape.pop("cc")
        rows = places[cc]
        shape["t"] = [list(row if row[3] else row[:3]) for row in rows[:FIRST]]
        if len(rows) > FIRST:
            for size in SQUARES:
                squares = _squares(rows[FIRST:], size)
                if max(len(text.encode("utf-8")) for text in squares.values()) <= SQUARE_BYTES:
                    break
            shape["g"], shape["q"] = size, " ".join(sorted(squares))
            for key, text in squares.items():
                _write(target / cc / f"{key}.txt", text)
        _write(target / f"{cc}.json", json.dumps(shape, ensure_ascii=False, separators=(",", ":")))
    return folder
