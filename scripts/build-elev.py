"""從 Copernicus DEM GLO-90（AWS 公開資料集）直接取出動物園範圍的高程，寫成 data/osm/zoo-elev.json。
為什麼不用 Open-Meteo：它的免費 API 只限非商業；Copernicus DEM 本身全球免費提供，使用時附上指定的來源聲明即可。
用法：python -X utf8 -I scripts/build-elev.py
需要 tifffile 與 numpy。GeoTIFF 用「浮點差分」壓縮（TIFF predictor 3），沒有額外解碼套件時自己還原。
來源聲明（要出現在網頁上）：
  produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018
  provided under COPERNICUS by the European Union and ESA; all rights reserved"""
import json
import tempfile
import urllib.request
import zlib
from pathlib import Path

import numpy as np
import tifffile

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/osm/zoo-elev.json"
BBOX = [24.99, 25.001, 121.5785, 121.5935]  # 緯度下、緯度上、經度左、經度右（與地圖資料同一個範圍）
NX, NY = 36, 28
URL = "https://copernicus-dem-90m.s3.amazonaws.com/Copernicus_DSM_COG_30_{ns}_00_{ew}_00_DEM/Copernicus_DSM_COG_30_{ns}_00_{ew}_00_DEM.tif"


def fetch(ns, ew):
    p = Path(tempfile.gettempdir()) / f"cop90-{ns}-{ew}.tif"
    if not p.exists() or p.stat().st_size < 100000:
        req = urllib.request.Request(URL.format(ns=ns, ew=ew), headers={"User-Agent": "lun-zoo-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            p.write_bytes(r.read())
    return p


def read_tile(path):
    """回傳 (陣列 [列, 欄], 左上角經度, 左上角緯度, 經度格距, 緯度格距)"""
    tf = tifffile.TiffFile(str(path))
    pg = tf.pages[0]
    W, H, tw, th = pg.imagewidth, pg.imagelength, pg.tilewidth, pg.tilelength
    assert int(pg.predictor) == 3 and pg.dtype == np.float32, ("預期浮點差分壓縮", pg.predictor, pg.dtype)
    sx, sy, _ = pg.tags["ModelPixelScaleTag"].value
    _, _, _, lon0, lat0, _ = pg.tags["ModelTiepointTag"].value
    across = (W + tw - 1) // tw
    out = np.zeros((H, W), np.float32)
    fh = tf.filehandle
    for i, (o, c) in enumerate(zip(pg.dataoffsets, pg.databytecounts)):
        fh.seek(o)
        a = np.frombuffer(zlib.decompress(fh.read(c)), np.uint8).reshape(th, tw * 4)
        a = np.cumsum(a, axis=1, dtype=np.uint8)               # 還原列內差分（位元組相加會自動繞回 256）
        vals = np.ascontiguousarray(a.reshape(th, 4, tw).transpose(0, 2, 1)).view(">f4").reshape(th, tw)
        ty, tx = divmod(i, across)
        y0, x0 = ty * th, tx * tw
        out[y0:y0 + th, x0:x0 + tw] = vals[: H - y0, : W - x0]
    tf.close()
    return out, lon0, lat0, sx, sy


def main():
    _ns, ew = "N24", "E121"
    south, nth = read_tile(fetch("N24", ew)), read_tile(fetch("N25", ew))
    # 兩張圖上下接起來：北邊那張在上面
    (a_s, lon0, lat_s, sx, sy), (a_n, lon_n, lat_n, _, _) = south, nth
    assert abs(lon0 - lon_n) < 1e-6 and abs(lat_n - sy * 0 - (lat_s + a_s.shape[0] * sy)) < 0.01, "兩張圖接不起來"
    grid = np.vstack([a_n, a_s]); top = lat_n
    lat0, lat1, lon_l, lon_r = BBOX

    def sample(lat, lon):  # 雙線性內插；像素中心 = 左上角 + (索引 + 0.5) × 格距
        fx = (lon - lon0) / sx - 0.5
        fy = (top - lat) / sy - 0.5
        x0, y0 = int(np.floor(fx)), int(np.floor(fy))
        tx, ty = fx - x0, fy - y0
        v = lambda yy, xx: float(grid[yy, xx])
        return (v(y0, x0) * (1 - tx) * (1 - ty) + v(y0, x0 + 1) * tx * (1 - ty) + v(y0 + 1, x0) * (1 - tx) * ty + v(y0 + 1, x0 + 1) * tx * ty)

    # 排列順序要和舊檔一致：先試「緯度由小到大」，用舊檔比對選對的那種
    def make(lat_ascending):
        vals = []
        for j in range(NY):
            t = j / (NY - 1)
            lat = lat0 + (lat1 - lat0) * (t if lat_ascending else 1 - t)
            for i in range(NX):
                vals.append(sample(lat, lon_l + (lon_r - lon_l) * i / (NX - 1)))
        return vals
    old = json.loads(OUT.read_text(encoding="utf8"))["elev"] if OUT.exists() else None
    cands = {True: make(True), False: make(False)}
    if old:
        err = {k: float(np.mean(np.abs(np.array(v) - np.array(old)))) for k, v in cands.items()}
        print("與舊檔平均差（公尺）：緯度由小到大", round(err[True], 2), "／由大到小", round(err[False], 2))
        asc = err[True] <= err[False]
    else:
        asc = True
    vals = [round(v) for v in cands[asc]]
    OUT.write_text(json.dumps({"bbox": BBOX, "nx": NX, "ny": NY, "elev": vals,
                               "source": "Copernicus DEM GLO-90（AWS 公開資料集 copernicus-dem-90m）",
                               "notice": "produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"},
                              ensure_ascii=False), encoding="utf8")
    print("高程範圍", min(vals), "~", max(vals), "公尺；寫入", OUT)


if __name__ == "__main__":
    main()
