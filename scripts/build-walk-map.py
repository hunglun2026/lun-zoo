"""產生 3D 散步用的園區地圖資料 public/js/walk-map.json。

來源：data/osm/zoo-osm.json（OpenStreetMap，ODbL，頁面要標示「地圖資料 © OpenStreetMap 貢獻者」）
      data/osm/zoo-elev.json（Copernicus DEM GLO-90，約 90 公尺格，由 scripts/build-elev.py 直接從 AWS 公開資料集取出；網頁要附 Copernicus 指定的來源聲明）
用法：python scripts/build-walk-map.py
座標：以園區中心為原點，x 向東、z 向南（北邊在畫面上方），單位公尺。
輸出重點：館區範圍、建築、步道、水域、高程網格、2 公尺格的地面類型（碰撞與種樹用）、
         每區可放動物立牌的位置（沿步道），以及 OSM 上有標名字的展示位置（真實的動物位置）。
"""
import json
import math
import random
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parent.parent
OSM = json.loads((ROOT / "data/osm/zoo-osm.json").read_text(encoding="utf8"))
ELEV = json.loads((ROOT / "data/osm/zoo-elev.json").read_text(encoding="utf8"))
OUT = ROOT / "public/js/walk-map.json"

ways = {e["id"]: e for e in OSM["elements"] if e["type"] == "way"}
nodes = {e["id"]: e for e in OSM["elements"] if e["type"] == "node"}

WALL = ways[135913533]["geometry"]
LAT0 = sum(p["lat"] for p in WALL) / len(WALL)
LON0 = sum(p["lon"] for p in WALL) / len(WALL)
KX = 111320 * math.cos(math.radians(LAT0))
KZ = 110574


def proj(lat, lon):
    return ((lon - LON0) * KX, -(lat - LAT0) * KZ)


def pts(way):
    return [proj(p["lat"], p["lon"]) for p in way["geometry"]]


def poly_of(way):
    p = Polygon(pts(way))
    return p if p.is_valid else p.buffer(0)


wall = poly_of(ways[135913533])
wall_in = wall.buffer(-1)
wall_out = wall.buffer(6)  # 大門外一小段路也留著

# ---- 館區對應（key 要跟 public/js/zones.js 一樣）----
# areas：OSM 的範圍（面）；bldgs：建築；pins：沒有範圍時用的點
ZONE_SRC = {
    "panda": {"bldgs": [202941526], "grow": 14},
    "kids": {"areas": [652127817], "grow": 2},
    "taiwan": {"areas": [651908264], "grow": 2},
    "pangolin": {"pins": [11832296565], "grow": 16},
    "rainforest": {"areas": [478380212], "bldgs": [478380211], "grow": 2},
    "bird": {"areas": [439627283], "bldgs": [439499684], "grow": 2},
    "reptile": {"bldgs": [439499688], "grow": 14},
    "insect": {"bldgs": [478380210], "areas": [1274353714], "grow": 14},
    "africa": {"areas": [438736937], "bldgs": [1275271251, 1275271272], "grow": 2},
    "desert": {"areas": [652127598], "grow": 3},
    "australia": {"areas": [652127597], "grow": 3},
    "temperate": {"areas": [439499693], "grow": 2},
    "penguin": {"bldgs": [439499689], "grow": 14},
    "koala": {"bldgs": [202941528], "grow": 14},
}
ZONE_ORDER = list(ZONE_SRC)
BIG_BUILDING_H = {  # 有名字的大建築，給高一點才看得出是館
    "新光特展館 (熊貓館)": 10, "熱帶雨林室內館": 9, "昆蟲館": 8, "兩棲爬蟲動物館": 7,
    "企鵝館": 8, "無尾熊館": 6, "馬達加斯加雨林": 8, "教育中心": 8,
}

# ---- 建築 ----
buildings = []
bld_geoms = []
for w in ways.values():
    t = w.get("tags", {})
    if "building" not in t or "geometry" not in w:
        continue
    g = poly_of(w)
    if g.is_empty or not g.intersects(wall):
        continue
    g = g.intersection(wall_out)
    if g.is_empty or g.area < 14 or g.geom_type != "Polygon":
        continue
    name = t.get("name")
    h = BIG_BUILDING_H.get(name)
    if h is None:
        try:
            h = float(str(t.get("height", "")).replace("m", ""))
        except ValueError:
            lv = t.get("building:levels")
            h = float(lv) * 3.2 if lv and lv.replace(".", "").isdigit() else 4.5
    g2 = g.simplify(0.4)
    buildings.append({"id": w["id"], "n": name, "h": round(min(h, 14), 1),
                      "p": [[round(x, 1), round(z, 1)] for x, z in list(g2.exterior.coords)[:-1]]})
    bld_geoms.append(g)

# ---- 步道 ----
PATH_W = {"footway": 2.6, "path": 2.0, "pedestrian": 4.5, "steps": 2.4, "service": 4.2, "track": 3.0, "cycleway": 2.4}
paths, path_lines = [], []
for w in ways.values():
    t = w.get("tags", {})
    hw = t.get("highway")
    if hw not in PATH_W or "geometry" not in w:
        continue
    if t.get("tunnel") in ("yes", "building_passage") and hw != "service":
        pass
    ln = LineString(pts(w))
    if not ln.intersects(wall_out):
        continue
    ln = ln.intersection(wall_out)
    parts = [ln] if ln.geom_type == "LineString" else [g for g in getattr(ln, "geoms", []) if g.geom_type == "LineString"]
    for part in parts:
        if part.length < 3:
            continue
        s = part.simplify(0.6)
        paths.append({"k": hw, "w": PATH_W[hw], "p": [[round(x, 1), round(z, 1)] for x, z in s.coords]})
        path_lines.append((s, PATH_W[hw]))

# ---- 水域 ----
water = []
water_geoms = []
for w in ways.values():
    t = w.get("tags", {})
    if t.get("natural") == "water" and "geometry" in w:
        g = poly_of(w).intersection(wall_out.buffer(30))
        if g.is_empty or g.geom_type != "Polygon" or g.area < 20:
            continue
        water.append({"p": [[round(x, 1), round(z, 1)] for x, z in list(g.simplify(0.5).exterior.coords)[:-1]]})
        water_geoms.append(g)

# ---- 館區範圍 ----
zones = {}
zone_geoms = {}
for key, src in ZONE_SRC.items():
    parts = []
    for i in src.get("areas", []):
        parts.append(poly_of(ways[i]))
    for i in src.get("bldgs", []):
        parts.append(poly_of(ways[i]))
    for i in src.get("pins", []):
        n = nodes[i]
        parts.append(Point(*proj(n["lat"], n["lon"])).buffer(6))
    g = unary_union(parts).buffer(src["grow"])
    g = g.intersection(wall_out)
    zone_geoms[key] = g
    c = g.representative_point()
    cen = g.centroid
    zones[key] = {
        "c": [round(cen.x, 1), round(cen.y, 1)],
        "poly": [[round(x, 1), round(z, 1)] for x, z in (list(max(g.geoms, key=lambda q: q.area).exterior.coords) if g.geom_type == "MultiPolygon" else list(g.exterior.coords))][:-1],
        "slots": [],
        "pins": [],
    }
    zones[key]["poly"] = [[round(x, 1), round(z, 1)] for x, z in zones[key]["poly"]]

# ---- 入口與地標 ----
def node_xz(i):
    n = nodes[i]
    return proj(n["lat"], n["lon"])

gate = ((node_xz(3125988496)[0] + node_xz(3125988497)[0]) / 2, (node_xz(3125988496)[1] + node_xz(3125988497)[1]) / 2)
LAND = {
    "visitor": ("遊客中心", node_xz(2128934125)),
    "ticket": ("收票口", node_xz(4371183219)),
    "train": ("列車總站", node_xz(4362323695)),
    "cafe": ("大貓熊咖啡輕食館", node_xz(4364193646)),
    "birdstop": ("鳥園車站", node_xz(4342007423)),
    "hippo": ("河馬教室", (poly_of(ways[1275271272]).centroid.x, poly_of(ways[1275271272]).centroid.y)),
    "edu": ("教育中心", (poly_of(ways[310011146]).centroid.x, poly_of(ways[310011146]).centroid.y)),
}
landmarks = [{"k": k, "n": n, "x": round(p[0], 1), "z": round(p[1], 1)} for k, (n, p) in LAND.items()]

# ---- 真實的展示位置（OSM 標了動物名字的點）----
SKIP_NAMES = {"遊客中心", "7-Eleven", "麥當勞", "萊爾富", "摩斯漢堡", "青蛙廚坊", "老虎店", "駱駝店", "瓦非屋", "樟腦寮",
              "大貓熊咖啡輕食館", "Cinco De Mayo", "Bee Hotel", "水禽觀察區", "收票口", "出口 1", "出口 2", "愛護動物雕像"}
real_pins = []
for n in nodes.values():
    t = n.get("tags", {})
    name = t.get("name")
    if not name or name in SKIP_NAMES:
        continue
    x, z = proj(n["lat"], n["lon"])
    if not wall_in.contains(Point(x, z)):
        continue
    if t.get("highway") or t.get("natural") == "peak" or "ref" in t or t.get("man_made") == "survey_point":
        continue
    # 只留有「動物」特徵的（OSM 上這批節點沒有標籤，靠名字給前端比對動物資料）
    zkey = next((k for k in ZONE_ORDER if zone_geoms[k].contains(Point(x, z))), None)
    real_pins.append({"n": name, "x": round(x, 1), "z": round(z, 1), "z_": zkey})

# ---- 2 公尺格：地面類型 + 館區編號 ----
CELL = 2.0
minx, minz, maxx, maxz = wall_out.bounds
GX = int((maxx - minx) / CELL) + 2
GZ = int((maxz - minz) / CELL) + 2
T_OUT, T_GRASS, T_BLD, T_PATH, T_WATER = 0, 1, 2, 3, 4
grid = bytearray(GX * GZ)
wall_p = prep(wall)
bld_all = prep(unary_union([g.buffer(0.3) for g in bld_geoms])) if bld_geoms else None
water_all = prep(unary_union(water_geoms)) if water_geoms else None
path_all = prep(unary_union([ln.buffer(w / 2 + 0.3) for ln, w in path_lines]))
zone_prep = [(i + 1, prep(zone_geoms[k])) for i, k in enumerate(ZONE_ORDER)]
for j in range(GZ):
    for i in range(GX):
        p = Point(minx + (i + .5) * CELL, minz + (j + .5) * CELL)
        if not wall_p.contains(p):
            t = T_PATH if path_all.contains(p) else T_OUT
        elif bld_all and bld_all.contains(p):
            t = T_BLD
        elif water_all and water_all.contains(p):
            t = T_WATER
        elif path_all.contains(p):
            t = T_PATH
        else:
            t = T_GRASS
        zi = 0
        if t != T_OUT:
            for idx, zp in zone_prep:
                if zp.contains(p):
                    zi = idx
                    break
        grid[j * GX + i] = t | (zi << 3)

# 游程編碼（連續相同值壓成 [值, 長度]），JSON 才不會太大
rle, run, prev = [], 0, None
for v in grid:
    if v == prev:
        run += 1
    else:
        if prev is not None:
            rle.append([prev, run])
        prev, run = v, 1
rle.append([prev, run])

# ---- 每區動物立牌位置：沿步道每 9 公尺一個，在步道旁 3.6 公尺 ----
rnd = random.Random(20261128)
solid = unary_union([g.buffer(2.2) for g in bld_geoms] + water_geoms)
solid_p = prep(solid)
for key in ZONE_ORDER:
    zg = zone_geoms[key]
    zp = prep(zg)
    cand = []
    for ln, w in path_lines:
        if not ln.intersects(zg):
            continue
        L = ln.length
        d = rnd.uniform(0, 6)
        side = 1
        while d < L:
            a = ln.interpolate(d)
            b = ln.interpolate(min(L, d + 1.0))
            dx, dz = b.x - a.x, b.y - a.y
            n = math.hypot(dx, dz) or 1
            nx, nz = -dz / n, dx / n
            off = w / 2 + 2.6
            for sd in (side, -side):
                px, pz = a.x + nx * off * sd, a.y + nz * off * sd
                pt = Point(px, pz)
                if zp.contains(pt) and not solid_p.contains(pt) and not path_all.contains(pt) and wall_p.contains(pt):
                    cand.append((px, pz, math.atan2(-nx * sd, -nz * sd)))
                    break
            side = -side
            d += 9.5
    # 彼此至少 7 公尺
    rnd.shuffle(cand)
    keep = []
    for c in cand:
        if all(math.hypot(c[0] - k[0], c[1] - k[1]) >= 7 for k in keep):
            keep.append(c)
    # 小館區沿步道排不出幾個位置時，沿範圍內緣補一圈
    if len(keep) < 18:
        inner = zg.buffer(-2.5)
        ring = inner.exterior if inner.geom_type == "Polygon" else (max(inner.geoms, key=lambda q: q.area).exterior if not inner.is_empty else None)
        if ring is not None:
            d = 0.0
            while d < ring.length and len(keep) < 24:
                a = ring.interpolate(d)
                pt = Point(a.x, a.y)
                if not solid_p.contains(pt) and not path_all.contains(pt) and all(math.hypot(a.x - k[0], a.y - k[1]) >= 7 for k in keep):
                    cx, cz = zg.centroid.x, zg.centroid.y
                    keep.append((a.x, a.y, math.atan2(cx - a.x, cz - a.y)))
                d += 8.0
    keep.sort(key=lambda c: (round(c[1] / 12), c[0]))
    zones[key]["slots"] = [[round(x, 1), round(z, 1), round(a, 2)] for x, z, a in keep[:90]]
    zones[key]["pins"] = [p for p in real_pins if p["z_"] == key]

# ---- 高程：格點轉成區域座標，輸出原始格與範圍，前端用雙線性內插 ----
la0, la1, lo0, lo1 = ELEV["bbox"]
nx_, ny_ = ELEV["nx"], ELEV["ny"]
elev = ELEV["elev"]
base = min(elev)
elev_out = {
    "x0": round((lo0 - LON0) * KX, 1), "x1": round((lo1 - LON0) * KX, 1),
    "z0": round(-(la1 - LAT0) * KZ, 1), "z1": round(-(la0 - LAT0) * KZ, 1),
    "nx": nx_, "ny": ny_, "base": base, "v": [round(v - base, 1) for v in elev],
}

# 起點：離入口最近、在圍牆裡的步道點，面向園區中心
best = None
for ln, w in path_lines:
    for x, z in ln.coords:
        if wall_in.contains(Point(x, z)):
            d = math.hypot(x - gate[0], z - gate[1])
            if best is None or d < best[0]:
                best = (d, x, z)
start = [round(best[1], 1), round(best[2], 1)]

out = {
    "start": start,
    "origin": {"lat": LAT0, "lon": LON0},
    "bounds": [round(minx, 1), round(minz, 1), round(maxx, 1), round(maxz, 1)],
    "wall": [[round(x, 1), round(z, 1)] for x, z in list(wall.simplify(0.8).exterior.coords)[:-1]],
    "gate": [round(gate[0], 1), round(gate[1], 1)],
    "zoneOrder": ZONE_ORDER,
    "zones": zones,
    "landmarks": landmarks,
    "buildings": buildings,
    "paths": paths,
    "water": water,
    "grid": {"cell": CELL, "x0": round(minx, 1), "z0": round(minz, 1), "w": GX, "h": GZ, "rle": rle},
    "elev": elev_out,
    "credit": "地圖 © OpenStreetMap 貢獻者（ODbL），地形 Copernicus DEM GLO-90",
}
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
print("輸出", OUT, round(OUT.stat().st_size / 1024), "KB")
print("建築", len(buildings), "步道", len(paths), "水域", len(water), "格子", GX, "x", GZ, "RLE段", len(rle))
for k in ZONE_ORDER:
    z = zones[k]
    print(f"{k:11s} 中心 {z['c']}  立牌位置 {len(z['slots']):3d}  真實展示點 {len(z['pins'])}")
print("入口", out["gate"], "未歸區的展示點", len([p for p in real_pins if not p["z_"]]))
