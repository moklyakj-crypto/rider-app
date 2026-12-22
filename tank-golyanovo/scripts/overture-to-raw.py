"""Запасной путь, если Overpass недоступен: данные OpenStreetMap из открытого набора Overture Maps.

Читает parquet-файлы участка (building, segment, land_use, land, water, infrastructure),
оставляет только объекты с источником OpenStreetMap и пишет data/osm-raw.json в формате Overpass.
Запуск: python scripts/overture-to-raw.py <папка с parquet> <выпуск>
"""
import json, sys
import pyarrow.parquet as pq
from shapely import from_wkb

src, release = sys.argv[1], sys.argv[2]
S, W, N, E = 55.8115, 37.8188, 55.8250, 37.8328
M = 0.001
out = []


def rows(name):
    for r in pq.read_table(f"{src}/{name}.parquet").to_pylist():
        if not any(s["dataset"] == "OpenStreetMap" for s in r["sources"]):
            continue
        b = r["bbox"]
        if b["xmin"] > E + M or b["xmax"] < W - M or b["ymin"] > N + M or b["ymax"] < S - M:
            continue
        yield r, from_wkb(r["geometry"]), (r.get("names") or {}).get("primary")


def pts(line):
    return [{"lat": y, "lon": x} for x, y, *_ in line.coords]


def add(geom, tags):
    tags = {k: v for k, v in tags.items() if v is not None}
    t = geom.geom_type
    if t == "Point":
        out.append({"type": "node", "id": len(out), "lat": geom.y, "lon": geom.x, "tags": tags})
    elif t == "LineString":
        out.append({"type": "way", "id": len(out), "geometry": pts(geom), "tags": tags})
    elif t == "Polygon":
        mem = [{"type": "way", "role": "outer", "geometry": pts(geom.exterior)}]
        mem += [{"type": "way", "role": "inner", "geometry": pts(h)} for h in geom.interiors]
        out.append({"type": "relation", "id": len(out), "members": mem, "tags": tags})
    else:
        for g in geom.geoms:
            add(g, tags)


for r, g, n in rows("building"):
    if not r["is_underground"]:
        add(g, {"building": r["class"] or "yes", "building:levels": r["num_floors"] and str(r["num_floors"]), "name": n})
for r, g, n in rows("segment"):
    if r["subtype"] != "road":
        continue
    flags = [f for x in (r["road_flags"] or []) for f in (x["values"] or [])]
    cls = r["class"] + ("_link" if r["subclass"] == "link" else "")
    foot = {"sidewalk": "sidewalk", "crosswalk": "crossing"}.get(r["subclass"])
    add(g, {"highway": cls, "name": n, "footway": foot, "tunnel": "yes" if "is_tunnel" in flags or "is_indoor" in flags else None})
LAND = {"grass": ("landuse", "grass"), "recreation_ground": ("landuse", "recreation_ground"), "park": ("leisure", "park"),
        "garden": ("leisure", "garden"), "playground": ("leisure", "playground"), "pitch": ("leisure", "pitch"), "track": ("leisure", "track"),
        "wood": ("natural", "wood"), "forest": ("landuse", "forest"), "scrub": ("natural", "scrub"), "grassland": ("natural", "grassland"), "tree": ("natural", "tree")}
for name in ("land_use", "land"):
    for r, g, n in rows(name):
        if r["class"] in LAND and not (r["class"] == "track" and g.geom_type == "LineString"):
            k, v = LAND[r["class"]]
            add(g, {k: v, "name": n})
for r, g, n in rows("water"):
    if g.geom_type == "LineString":
        add(g, {"waterway": r["class"], "tunnel": "culvert" if (r["level"] or 0) < 0 else None, "name": n})
    else:
        add(g, {"natural": "water", "name": n})
for r, g, n in rows("infrastructure"):
    c = r["class"]
    if c in ("fence", "wall", "hedge"):
        for ring in ([g.exterior] if g.geom_type == "Polygon" else [g]):
            out.append({"type": "way", "id": len(out), "geometry": pts(ring), "tags": {"barrier": c}})
    elif c in ("gate", "lift_gate"):
        add(g, {"barrier": c})
    elif c == "bench" and g.geom_type == "Point":
        add(g, {"amenity": "bench"})
    elif c == "parking" and g.geom_type != "Point":
        add(g, {"amenity": "parking"})

json.dump({"source": f"OpenStreetMap через Overture Maps {release}", "date": release[:10], "elements": out}, open("data/osm-raw.json", "w"), ensure_ascii=False)
print("объектов", len(out))
