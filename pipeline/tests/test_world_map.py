"""The birthplace map: what is kept in assets/kundali/map/, and how it is cut for the page."""

import json
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))

from sitegen.world_map import FIRST, SQUARE_BYTES, write_world_map  # noqa: E402

MAP = ROOT / "assets" / "kundali" / "map"


def rings_of(shape):
    def points(nums):
        x = y = 0
        out = []
        for i in range(0, len(nums), 2):
            x, y = x + nums[i], y + nums[i + 1]
            out.append((x / shape["k"], y / shape["k"]))
        return out
    arcs = [points(a) for a in shape["a"]]
    out = {}
    for name, rings in shape["u"]:  # two provinces may share a name
        out.setdefault(name, []).extend([p for i in ring for p in (arcs[i] if i >= 0 else arcs[~i][::-1])[:-1]] for ring in rings)
    return out


def inside(lon, lat, rings):
    odd = False
    for ring in rings:
        x1, y1 = ring[-1]
        for x2, y2 in ring:
            if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
                odd = not odd
            x1, y1 = x2, y2
    return odd


class WorldMapTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.world = json.loads((MAP / "countries.json").read_text(encoding="utf-8"))
        cls.shapes = {s["cc"]: s for s in map(json.loads, (MAP / "shapes.jsonl").read_text(encoding="utf-8").splitlines())}
        cls.towns = [line.split("\t") for line in (MAP / "towns.tsv").read_text(encoding="utf-8").splitlines()]

    def test_every_country_has_a_name_a_clock_a_shape_and_a_town(self):
        codes = [c[0] for c in self.world["countries"]]
        self.assertGreater(len(codes), 230)
        self.assertEqual(sorted(codes), sorted(self.shapes))
        self.assertEqual(set(codes), {t[0] for t in self.towns})
        for cc, english, nepali, zones, box, *_ in self.world["countries"]:
            self.assertRegex(nepali, "^[\u0900-\u097f]", cc)
            self.assertTrue(english and zones and box[0] < box[2] and box[1] < box[3], cc)
            self.assertTrue(self.shapes[cc]["u"], cc)
        self.assertEqual(len({c[2] for c in self.world["countries"]}), len(codes))
        clocks = {c[0]: len(c[3]) for c in self.world["countries"]}
        self.assertTrue(all(int(t[4]) < clocks[t[0]] for t in self.towns))
        self.assertTrue(set(self.world["often"]) <= set(codes))

    def test_nepal_is_drawn_as_its_official_map_draws_it(self):
        rings = rings_of(self.shapes["NP"])
        self.assertEqual(len(rings), 77)
        for name, lon, lat in (("Kalapani", 80.985, 30.213), ("Lipulekh", 81.02, 30.225), ("Limpiyadhura", 80.62, 30.452)):
            self.assertTrue(inside(lon, lat, rings["दार्चुला"]), name)
            for neighbour in ("IN", "CN"):
                shape = [ring for unit in rings_of(self.shapes[neighbour]).values() for ring in unit]
                self.assertFalse(inside(lon, lat, shape) and neighbour == "IN", f"{name} in {neighbour}")
        for district, lon, lat in (("काठमाडौं", 85.32, 27.71), ("कास्की", 83.98, 28.25), ("झापा", 87.95, 26.55), ("हुम्ला", 81.82, 29.97)):
            self.assertEqual([n for n, r in rings.items() if inside(lon, lat, r)], [district])

    def test_towns_lie_in_their_own_country(self):
        for cc, least in (("KR", .97), ("IN", .98), ("JP", .97), ("US", .97), ("AU", .97), ("GB", .97), ("QA", .9), ("MY", .95), ("AE", .9), ("BT", .95)):
            shape = [ring for unit in rings_of(self.shapes[cc]).values() for ring in unit]
            towns = [(int(t[2]) / 1000, int(t[3]) / 1000) for t in self.towns if t[0] == cc][:120]
            r = max(.009, 8 / self.shapes[cc]["k"])  # as thau.js allows
            near = lambda lat, lon: any(inside(lon + a, lat + b, shape) for a, b in ((0, 0), (r, 0), (-r, 0), (0, r), (0, -r)))
            self.assertGreaterEqual(sum(near(*t) for t in towns) / len(towns), least, cc)

    def test_the_page_gets_small_files_that_hold_every_place(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / write_world_map(ROOT, Path(folder))
            found = Counter()
            for path in target.glob("*.json"):
                if path.name == "desh.json":
                    continue
                data = json.loads(path.read_text(encoding="utf-8"))
                self.assertLess(path.stat().st_size, 90_000, path.name)
                self.assertLessEqual(len(data["t"]), FIRST)
                found[path.stem] += len(data["t"])
                names = set(data.get("q", "").split())
                self.assertEqual(names, {p.stem for p in (target / path.stem).glob("*.txt")}, path.name)
            for path in target.glob("*/*.txt"):
                self.assertLessEqual(path.stat().st_size, SQUARE_BYTES)
                found[path.parent.name] += len(path.read_text(encoding="utf-8").splitlines())
            self.assertEqual(found, Counter(t[0] for t in self.towns))


if __name__ == "__main__":
    unittest.main()
