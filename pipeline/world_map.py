#!/usr/bin/env python3
"""Make the birthplace map of /kundali/ from open data (run by hand; its result is committed).

    python3 pipeline/world_map.py <folder with the downloads>

The folder holds
  ne_10m_admin_1_states_provinces.geojson, ne_10m_admin_0_countries.geojson,
  ne_10m_rivers_lake_centerlines.geojson      Natural Earth (public domain)
  npl_admin2.geojson                          districts of Nepal, Survey Department through HDX (CC BY-IGO)
  NP.zip, cities1000.zip                      GeoNames (CC BY 4.0)
  zone.tab                                    the time zone database (public domain)

and the result goes to assets/kundali/map/:
  countries.json   every country or territory: name, clocks, first view; and well-known cities in Nepali
  shapes.jsonl     one line a country: borders of its provinces and its rivers, as differences of whole numbers
  towns.tsv        country, name, latitude, longitude, clock; the largest first
pipeline/sitegen/world_map.py cuts these into the small files the page fetches.
"""

import io
import json
import math
import re
import sys
import unicodedata
import zipfile
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "kundali" / "map"
NAMES = json.loads((ROOT / "pipeline" / "world_names.json").read_text(encoding="utf-8"))
K = 1000                  # coordinates of towns are kept in thousandths of a degree
BUDGET = 8000             # numbers a country's borders may take; the detail is lowered until they fit
DETAIL = (.003, .005, .008, .012, .018, .027, .04, .06, .09)

# The north-west of Darchula as the official map of 2020 (2077 BS) draws it: from the ridge at Lipulekh to
# Limpiyadhura, and back down the Kali to Gunji. The open district file still has the older line there.
CORNER = [(81.046, 30.205), (81.046, 30.211), (81.028, 30.227), (81.036, 30.234), (81.0, 30.263), (80.985, 30.269),
          (80.957, 30.267), (80.938, 30.259), (80.928, 30.266), (80.934, 30.275), (80.917, 30.285), (80.91, 30.3),
          (80.887, 30.296), (80.876, 30.299), (80.866, 30.31), (80.849, 30.314), (80.836, 30.31), (80.806, 30.32),
          (80.804, 30.33), (80.788, 30.342), (80.789, 30.35), (80.72, 30.409), (80.71, 30.413), (80.692, 30.41),
          (80.661, 30.439), (80.627, 30.458), (80.615, 30.455), (80.609, 30.467), (80.602, 30.467), (80.567, 30.459),
          (80.55, 30.443), (80.551, 30.43), (80.554, 30.427), (80.57, 30.441), (80.595, 30.448), (80.613, 30.444),
          (80.64, 30.389), (80.656, 30.379), (80.669, 30.343), (80.687, 30.333), (80.717, 30.329), (80.738, 30.308),
          (80.758, 30.306), (80.763, 30.279), (80.783, 30.262), (80.797, 30.239), (80.821, 30.224), (80.855, 30.179)]
RIVER_SIDE = CORNER.index((80.567, 30.459))   # from here on the corner is the bank facing India

# Natural Earth files these under France, the Netherlands and Norway; GeoNames and the clocks count them apart.
APART = {"FR-GF": "GF", "FR-GP": "GP", "FR-MQ": "MQ", "FR-RE": "RE", "FR-YT": "YT", "NL-BQ1": "BQ", "NL-BQ2": "BQ", "NL-BQ3": "BQ",
         "NO-21": "SJ", "NO-22": "SJ"}
ADMIN = {"Somaliland": "SO", "Northern Cyprus": "CY", "Kosovo": "XK", "Baykonur Cosmodrome": "KZ", "Dhekelia Sovereign Base Area": "CY",
         "Akrotiri Sovereign Base Area": "CY", "Siachen Glacier": "IN"}
OLD_ZONE = {"Europe/Kyiv": "Europe/Kiev"}   # the name older browsers know as well


def plain(text):
    """Without accents, as people type it."""
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))


def label(row):
    """A place's name in plain letters: GeoNames' own plain form writes UEruemqi for Ürümqi."""
    name = plain(row[1]).strip()
    return name if name.isascii() else (row[2] or row[1]).strip()


def rings(geometry):
    polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
    out = [[(round(p[0], 6), round(p[1], 6)) for p in ring] for polygon in polygons for ring in polygon]
    return [[p for i, p in enumerate(ring) if i == 0 or p != ring[i - 1]] for ring in out]


def lines(geometry):
    parts = [geometry["coordinates"]] if geometry["type"] == "LineString" else geometry["coordinates"]
    return [[(p[0], p[1]) for p in part] for part in parts]


def box(points):
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return min(xs), min(ys), max(xs), max(ys)


def inside(x, y, shape):
    odd = False
    for ring in shape:
        x1, y1 = ring[-1]
        for x2, y2 in ring:
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                odd = not odd
            x1, y1 = x2, y2
    return odd


def simplify(points, eps):
    if len(points) < 3:
        return points
    keep, stack = {0, len(points) - 1}, [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        far, at = eps, None
        for i in range(a + 1, b):
            x, y = points[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / length if length > 1e-9 else math.hypot(x - x1, y - y1)
            if d > far:
                far, at = d, i
        if at is not None:
            keep.add(at)
            stack += [(a, at), (at, b)]
    return [points[i] for i in sorted(keep)]


def splice(ring, path):
    """Put `path` in place of the stretch of `ring` between the points nearest its two ends."""
    ring = ring[:-1] if ring[0] == ring[-1] else ring
    near = lambda p: min(range(len(ring)), key=lambda i: math.hypot((ring[i][0] - p[0]) * .866, ring[i][1] - p[1]))
    a, b = near(path[0]), near(path[-1])
    # The stretch to give up is the shorter way round.
    if (b - a) % len(ring) > len(ring) / 2:
        a, b, path = b, a, path[::-1]
    out = path + [ring[(b + i) % len(ring)] for i in range(1, (a - b) % len(ring))]
    return out + [out[0]]


def arcs_of(units):
    """Cut the rings of all units at the points where borders meet, so that a shared border is kept once."""
    around = defaultdict(set)
    ends = set()
    for _, shape in units:
        for ring in shape:
            ring = ring[:-1] if ring[0] == ring[-1] else ring
            for i, p in enumerate(ring):
                pair = frozenset((ring[i - 1], ring[(i + 1) % len(ring)]))
                if around[p] and pair not in around[p]:
                    ends.add(p)
                around[p].add(pair)
    arcs, index, out = [], {}, []
    for name, shape in units:
        unit = []
        for ring in shape:
            ring = ring[:-1] if ring[0] == ring[-1] else ring
            if len(ring) < 3:
                continue
            cuts = [i for i, p in enumerate(ring) if p in ends]
            if not cuts:  # an island, or a border met by nobody: two far points keep its shape
                start = min(range(len(ring)), key=lambda i: ring[i])
                ring = ring[start:] + ring[:start]
                far = max(range(len(ring)), key=lambda i: math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]))
                cuts = [0, far]
            ids = []
            for a, b in zip(cuts, cuts[1:] + [cuts[0] + len(ring)]):
                arc = tuple(ring[i % len(ring)] for i in range(a, b + 1))
                back = arc[::-1]
                if arc in index:
                    ids.append(index[arc])
                elif back in index:
                    ids.append(~index[back])
                else:
                    index[arc] = len(arcs)
                    arcs.append(arc)
                    ids.append(index[arc])
            unit.append((ids, box(ring)))
        out.append((name, unit))
    return arcs, out


def differences(points, k):
    out, px, py = [], 0, 0
    for i, (x, y) in enumerate(points):
        a, b = round(x * k), round(y * k)
        if i and (a, b) == (px, py) and i < len(points) - 1:
            continue
        out += [a - px, b - py]
        px, py = a, b
    return out


def pack(arcs, units, rivers, eps, small):
    """Borders at one level of detail: islets smaller than `small` go, but never a unit's largest piece."""
    used, kept = {}, []
    thin = [simplify(list(arc), eps) for arc in arcs]
    for name, unit in units:
        sized = [(max(b[2] - b[0], b[3] - b[1]), ids) for ids, b in unit]
        largest = max((s for s, _ in sized), default=0)
        parts = [ids for s, ids in sized if s >= small or s == largest]
        kept.append([name, [[used.setdefault(i, len(used)) if i >= 0 else ~used.setdefault(~i, len(used)) for i in ids] for ids in parts]])
    order = sorted(used, key=used.get)
    k = K if eps < .01 else 250 if eps < .03 else 100  # no finer than the detail that is left
    return {"k": k, "a": [differences(thin[i], k) for i in order], "u": kept, "r": [differences(simplify(r, eps), k) for r in rivers]}


def country(job):
    cc, units, rivers, span = job
    arcs, units = arcs_of(units)
    everything = [p for arc in arcs for p in arc]
    bx = box(everything)
    # Rivers, cut to the stretches that lie in the country.
    whole = [[p for i in ids for p in (arcs[i] if i >= 0 else arcs[~i][::-1])[:-1]] for _, unit in units for ids, _ in unit]
    whole = [ring for ring in whole if len(ring) > 2]
    boxes = [box(ring) for ring in whole]
    inner = []
    for river in rivers:
        run = []
        for x, y in simplify(river, .01) + [(999, 999)]:
            if bx[0] <= x <= bx[2] and bx[1] <= y <= bx[3] and inside(
                    x, y, [r for r, b in zip(whole, boxes) if b[0] <= x <= b[2] and b[1] <= y <= b[3]] or [[(0, 0)] * 3]):
                run.append((x, y))
            else:
                if len(run) > 1 and max(run[0][0] - run[-1][0], run[-1][0] - run[0][0], abs(run[0][1] - run[-1][1])) > span / 60:
                    inner.append(run)
                run = []
    # The finest detail that fits, with every islet if there is room for them.
    for eps, small in [(min(e, span / 250), islet) for e in DETAIL for islet in (0, min(span / 500, e * 4))]:
        shape = pack(arcs, units, inner, eps, small)
        if sum(map(len, shape["a"])) + sum(map(len, shape["r"])) <= BUDGET:
            break
    return cc, shape, eps, [math.floor(bx[0] * 10) / 10, math.floor(bx[1] * 10) / 10, math.ceil(bx[2] * 10) / 10, math.ceil(bx[3] * 10) / 10]


def read(folder, name):
    return json.loads((folder / name).read_text(encoding="utf-8"))["features"]


def main(folder):
    zones = defaultdict(list)
    for line in (folder / "zone.tab").read_text(encoding="utf-8").splitlines():
        if not line.startswith("#"):
            cc, _, zone = line.split("\t")[:3]
            zones[cc].append(OLD_ZONE.get(zone, zone))
    zones["XK"] = ["Europe/Belgrade"]
    zones["CN"] = ["Asia/Shanghai"]  # one clock by law for the whole of China, and the one on its papers

    # ---- provinces
    units = defaultdict(list)
    for f in read(folder, "ne_10m_admin_1_states_provinces.geojson"):
        p = f["properties"]
        cc = APART.get(p["iso_3166_2"]) or ADMIN.get(p["admin"]) or p["iso_a2"]
        if cc in NAMES["countries"] and cc != "NP":
            units[cc].append(((p["name"] or "").strip(), rings(f["geometry"])))
    for f in read(folder, "ne_10m_admin_0_countries.geojson"):
        cc = f["properties"]["ISO_A2_EH"]
        if cc in NAMES["countries"] and cc not in units and cc != "NP":
            units[cc].append(("", rings(f["geometry"])))
    for f in read(folder, "npl_admin2.geojson"):
        shape = rings(f["geometry"])
        if f["properties"]["adm2_name"] == "Darchula":
            shape = [splice(ring, CORNER) if len(ring) == max(map(len, shape)) else ring for ring in shape]
        units["NP"].append((NAMES["districts"][f["properties"]["adm2_name"]], shape))
    units["IN"] = [(name, [splice(r, CORNER[RIVER_SIDE:]) if len(r) == max(map(len, shape)) else r for r in shape]
                    if name == "Uttarakhand" else shape) for name, shape in units["IN"]]

    # ---- towns
    towns, seen = defaultdict(list), set()
    for row in io.TextIOWrapper(zipfile.ZipFile(folder / "cities1000.zip").open("cities1000.txt"), "utf-8"):
        f = row.rstrip("\n").split("\t")
        if f[8] in NAMES["countries"] and f[8] != "NP" and f[7] not in ("PPLX", "PPLH", "PPLQ", "PPLW"):
            towns[f[8]].append((int(f[14] or 0), label(f), float(f[4]), float(f[5]), OLD_ZONE.get(f[17], f[17])))
    for cc, rows in towns.items():
        rows.sort(key=lambda r: -r[0])
        allowed = zones[cc]
        good = [r for r in rows if r[4] in allowed]
        fixed = []
        for r in rows:  # near a border GeoNames sometimes gives the neighbour's clock
            if r[4] not in allowed and good and len(allowed) > 1:
                r = (*r[:4], min(good, key=lambda g: math.hypot((g[3] - r[3]) * math.cos(math.radians(r[2])), g[2] - r[2]))[4])
            fixed.append((*r[:4], allowed.index(r[4]) if r[4] in allowed and len(allowed) > 1 else 0))
        towns[cc] = fixed
    main_places = json.loads((ROOT / "assets" / "kundali" / "places.json").read_text(encoding="utf-8"))["places"]
    nepal = []
    rank = {"PPLC": 0, "PPLA": 1, "PPLA2": 2, "PPLA3": 3, "PPLA4": 4, "PPL": 6}
    for row in io.TextIOWrapper(zipfile.ZipFile(folder / "NP.zip").open("NP.txt"), "utf-8"):
        f = row.rstrip("\n").split("\t")
        peak = f[6] == "T" and f[7] in ("PK", "MT")
        if not peak and (f[6] != "P" or f[7] in ("PPLH", "PPLQ", "PPLW")):
            continue
        name, lat, lon = label(f), float(f[4]), float(f[5])
        if not re.search("[A-Za-z]", name):
            continue
        if any(math.hypot((p["lon"] - lon) * .88, p["lat"] - lat) < .15 and p["en"].split()[0][:5].lower() == name[:5].lower() for p in main_places):
            continue
        nepal.append((peak, rank.get(f[7], 8) - (int(f[14] or 0) > 0), name, lat, lon))
    known = {name: (0, "^" + NAMES["peaks"][name], lat, lon, 0) for peak, _, name, lat, lon in nepal if peak and name in NAMES["peaks"]}
    assert len(known) == len(NAMES["peaks"]), "a great peak is missing"
    nepal = sorted(row for row in nepal if not (row[0] and row[2] in known))
    rows = [(0, p["ne"], p["lat"], p["lon"], 0) for p in main_places] + list(known.values())
    for peak, _, name, lat, lon in nepal:  # one name for each square kilometre is as many as a screen can show
        cell = (round(lat * 90), round(lon * 80), peak)
        if cell not in seen:
            seen.add(cell)
            rows.append((0, ("^" if peak else "") + name, lat, lon, 0))
    towns["NP"] = rows

    # ---- countries on both sides of the date line are moved to one side of it
    jobs, views, shifts = [], {}, {}
    rivers = []
    for f in read(folder, "ne_10m_rivers_lake_centerlines.geojson"):
        if f["geometry"] and f["properties"]["scalerank"] <= 8:
            rivers += lines(f["geometry"])
    for cc, us in units.items():
        lons = [p[0] for _, shape in us for ring in shape for p in ring]
        if min(lons) < -160 and max(lons) > 160:
            east = sum(r[0] + 1 for r in towns[cc] if r[3] > 0) >= sum(r[0] + 1 for r in towns[cc] if r[3] <= 0)
            shifts[cc] = east
            move = (lambda x: x + 360 if x < 0 else x) if east else (lambda x: x - 360 if x > 0 else x)
            us = [(n, [[(round(move(x), 6), y) for x, y in ring] for ring in shape]) for n, shape in us]
            towns[cc] = [(p, n, lat, move(lon), z) for p, n, lat, lon, z in towns[cc]]
        bx = box([p for _, shape in us for ring in shape for p in ring])
        view = bx
        if max(bx[2] - bx[0], bx[3] - bx[1]) > 12 and len(towns[cc]) > 20:
            def spread(k):
                rows = sorted((r[k], r[0] + 1) for r in towns[cc])
                total, run, low, high = sum(w for _, w in rows), 0, None, None
                for v, w in rows:
                    run += w
                    if low is None and run > total * .012:
                        low = v
                    if high is None and run >= total * .988:
                        high = v
                return low - (high - low) * .06, high + (high - low) * .06
            (w, e), (s, n) = spread(3), spread(2)
            close = max(w, bx[0]), max(s, bx[1]), min(e, bx[2]), min(n, bx[3])
            if min(close[2] - close[0], (close[3] - close[1])) < .75 * min(bx[2] - bx[0], bx[3] - bx[1]) or bx[3] > 72:
                view = close  # far islands and empty land would make the rest too small
        views[cc] = [round(v, 3) for v in view]
        span = max(view[2] - view[0], view[3] - view[1])
        near = [r for r in rivers if any(bx[0] <= x <= bx[2] and bx[1] <= y <= bx[3] for x, y in r[::5])]
        jobs.append((cc, us, near, span))
    jobs.sort(key=lambda j: -sum(len(r) for _, s in j[1] for r in s))
    with Pool(12) as pool:
        done = {cc: (shape, eps, bx) for cc, shape, eps, bx in pool.imap_unordered(country, jobs)}

    # ---- write
    OUT.mkdir(parents=True, exist_ok=True)
    order = sorted(done)
    first = lambda cc: [views[cc]] if any(abs(a - b) > .04 * max(views[cc][2] - views[cc][0], .01) for a, b in zip(views[cc], done[cc][2])) else []
    cities = []
    for ne, en, cc in NAMES["cities"]:
        hit = next((r for r in towns[cc] if plain(r[1]).lower() == plain(en.split("|")[0]).lower()), None)
        assert hit, f"no such town: {en}, {cc}"
        cities.append([ne, plain(en.replace("|", " ")), cc, round(hit[2], 3), round((hit[3] + 540) % 360 - 180, 3), hit[4]])
    (OUT / "countries.json").write_text(json.dumps({
        "countries": [[cc, NAMES["english"][cc], NAMES["countries"][cc], zones[cc], done[cc][2], *first(cc)] for cc in order],
        "often": NAMES["often"], "cities": cities}, ensure_ascii=False, separators=(",", ":")).replace("],[", "],\n[") + "\n", encoding="utf-8")
    (OUT / "shapes.jsonl").write_text("".join(
        json.dumps({"cc": cc, **done[cc][0]}, ensure_ascii=False, separators=(",", ":")) + "\n" for cc in order), encoding="utf-8")
    (OUT / "towns.tsv").write_text("".join(
        f"{cc}\t{name}\t{round(lat * K)}\t{round(lon * K)}\t{z}\n" for cc in order for _, name, lat, lon, z in towns[cc]), encoding="utf-8")
    print(len(order), "countries;", sum(len(towns[cc]) for cc in order), "places")
    print("shifted:", shifts, "; without a clock:", [cc for cc in order if not zones[cc]], "; without towns:", [cc for cc in order if not towns[cc]])


if __name__ == "__main__":
    main(Path(sys.argv[1]))
