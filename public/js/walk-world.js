/* 3D 散步的世界：用 walk-map.json（OpenStreetMap 真實園區）蓋出地形、步道、建築、水、樹、招牌和天空。
   只管「場景長什麼樣」與「某個位置是什麼地面、多高」，不碰動物、玩家和介面。
   WalkWorld.create(map, scene, opts) 回 world：heightAt、typeAt、zoneIdxAt、blocked、plantTrees、tick、groundCanvas */
window.WalkWorld = (function () {
  "use strict";
  const T = THREE;
  const GRASS = 1, BLD = 2, PATH = 3, WATER = 4;

  // ---- 小工具 ----
  const hash = (n) => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
  function noise(x, z) { // 平滑的值雜訊，種樹分區塊、地面斑駁用
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const s = (t) => t * t * (3 - 2 * t);
    const h = (i, j) => hash(i * 57.3 + j * 131.7);
    const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
    return a + (b - a) * s(xf) + (c - a) * s(zf) + (a - b - c + d) * s(xf) * s(zf);
  }
  function pip(poly, x, z) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const shade = (hex, k) => new T.Color(hex).multiplyScalar(k);

  // 把多個「不用索引」的幾何接成一個，一個物件只要一次繪製
  function merge(geos) {
    let n = 0;
    geos.forEach((g) => { n += g.attributes.position.count; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    geos.forEach((g) => {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
    });
    const m = new T.BufferGeometry();
    if (geos.every((g) => g.attributes.uv)) { // 有貼圖座標的才保留（建築窗面用）
      const uv = new Float32Array(n * 2); let k = 0;
      geos.forEach((g) => { uv.set(g.attributes.uv.array, k * 2); k += g.attributes.position.count; });
      m.setAttribute("uv", new T.BufferAttribute(uv, 2));
    }
    m.setAttribute("position", new T.BufferAttribute(pos, 3));
    m.setAttribute("normal", new T.BufferAttribute(nor, 3));
    m.setAttribute("color", new T.BufferAttribute(col, 3));
    return m;
  }
  function paint(g, color) { // 整個幾何塗同一個頂點色
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) { c[i] = color.r; c[i + 1] = color.g; c[i + 2] = color.b; }
    g.setAttribute("color", new T.BufferAttribute(c, 3));
    return g;
  }

  function create(map, scene, opts) {
    opts = opts || {};
    const lite = !!opts.lite;
    const zoneColors = opts.zoneColors || {};
    const [bx0, bz0, bx1, bz1] = map.bounds;
    const MARGIN = 90;
    const X0 = bx0 - MARGIN, Z0 = bz0 - MARGIN, X1 = bx1 + MARGIN, Z1 = bz1 + MARGIN;
    const W = X1 - X0, H = Z1 - Z0;

    // ---- 2 公尺格：地面類型（低 3 位）＋館區編號（高位）----
    const G = map.grid;
    const cells = new Uint8Array(G.w * G.h);
    { let o = 0; for (const [v, n] of G.rle) { cells.fill(v, o, o + n); o += n; } }
    const blockedGrid = new Uint8Array(G.w * G.h); // 樹幹占的格子
    const gi = (x) => Math.floor((x - G.x0) / G.cell), gj = (z) => Math.floor((z - G.z0) / G.cell);
    const cellAt = (x, z) => { const i = gi(x), j = gj(z); return i < 0 || j < 0 || i >= G.w || j >= G.h ? 0 : cells[j * G.w + i]; };
    const typeAt = (x, z) => cellAt(x, z) & 7;
    const zoneIdxAt = (x, z) => cellAt(x, z) >> 3; // 0 沒有，1 起對應 map.zoneOrder

    // ---- 高程：園區外圍 90 公尺格的資料，模糊兩次再用三次內插，山坡才不會一格一格的 ----
    const E = map.elev;
    let hv = Float32Array.from(E.v);
    for (let pass = 0; pass < 2; pass++) {
      const nv = new Float32Array(hv.length);
      for (let j = 0; j < E.ny; j++) for (let i = 0; i < E.nx; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= E.nx || jj >= E.ny) continue;
          const w = di === 0 && dj === 0 ? 4 : di === 0 || dj === 0 ? 2 : 1;
          s += hv[jj * E.nx + ii] * w; c += w;
        }
        nv[j * E.nx + i] = s / c;
      }
      hv = nv;
    }
    const HSCALE = 0.55; // 高度縮一點，山坡好走又看得出起伏
    const at = (i, j) => hv[Math.max(0, Math.min(E.ny - 1, j)) * E.nx + Math.max(0, Math.min(E.nx - 1, i))];
    function baseH(x, z) {
      const u = ((x - E.x0) / (E.x1 - E.x0)) * (E.nx - 1), v = ((z - E.z0) / (E.z1 - E.z0)) * (E.ny - 1);
      const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      const row = (jj) => cr(at(i - 1, jj), at(i, jj), at(i + 1, jj), at(i + 2, jj), fu);
      return cr(row(j - 1), row(j), row(j + 1), row(j + 2), fv) * HSCALE;
    }
    // 建築底下整平：山坡上的大建築不然會一邊懸空、一邊埋進土裡，牆被拉得很高
    const pads = [], padGrid = new Int16Array(G.w * G.h).fill(-1);
    map.buildings.forEach((b, bi) => {
      let s = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      b.p.forEach(([x, z]) => { s += baseH(x, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
      pads[bi] = s / b.p.length;
      for (let j = gj(z0) - 1; j <= gj(z1) + 1; j++) for (let i = gi(x0) - 1; i <= gi(x1) + 1; i++) {
        if (i < 0 || j < 0 || i >= G.w || j >= G.h) continue;
        if (pip(b.p, G.x0 + (i + 0.5) * G.cell, G.z0 + (j + 0.5) * G.cell)) padGrid[j * G.w + i] = bi;
      }
    });
    function rawH(x, z) {
      const i = gi(x), j = gj(z);
      if (i >= 0 && j >= 0 && i < G.w && j < G.h) { const p = padGrid[j * G.w + i]; if (p >= 0) return pads[p]; }
      return baseH(x, z);
    }
    // 對外的高度：直接讀「畫出來的那張地形網格」（照三角形算），角色、步道、樹、建築才不會跟地面對不上而陷進去
    let GH = null, GX = 0, GZ = 0, GSX = 1, GSZ = 1;
    function heightAt(x, z) {
      if (!GH) return rawH(x, z);
      const u = Math.max(0, Math.min(GSX - 1e-6, ((x - X0) / W) * GSX)), v = Math.max(0, Math.min(GSZ - 1e-6, ((z - Z0) / H) * GSZ));
      const i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, w = GSX + 1;
      const ha = GH[j * w + i], hd = GH[j * w + i + 1], hb = GH[(j + 1) * w + i], hc = GH[(j + 1) * w + i + 1];
      return fx + fy <= 1 ? ha + (hd - ha) * fx + (hb - ha) * fy : hc + (hb - hc) * (1 - fx) + (hd - hc) * (1 - fy);
    }

    // ---- 水位：每個水池取邊界最低高度 ----
    const lakes = map.water.map((w) => {
      let lv = Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      w.p.forEach(([x, z]) => { lv = Math.min(lv, rawH(x, z)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
      return { p: w.p, level: lv - 0.15, x0, x1, z0, z1 };
    });
    const lakeAt = (x, z) => lakes.find((l) => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1 && pip(l.p, x, z));

    // ---- 地面貼圖：草地、館區色、水、步道、建築底座都畫在一張圖上，步道邊緣才清楚 ----
    const PX = Math.min(opts.big ? 3072 : 2048, (opts.big ? 2.1 : 1.55) * W) / W;
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * PX); cv.height = Math.round(H * PX);
    const g = cv.getContext("2d");
    const P = (x, z) => [(x - X0) * PX, (z - Z0) * PX];
    const poly = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => { const [a, b] = P(x, z); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
    g.fillStyle = "#86bd74"; g.fillRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < (lite ? 1500 : 5000); i++) { // 草地斑駁
      const x = X0 + hash(i * 3.1) * W, z = Z0 + hash(i * 7.7) * H, n = noise(x / 40, z / 40);
      g.fillStyle = n > 0.5 ? "rgba(150,200,110,.18)" : "rgba(60,120,70,.16)";
      g.beginPath(); g.arc(...P(x, z), (6 + hash(i) * 26) * PX, 0, 6.283); g.fill();
    }
    map.zoneOrder.forEach((k) => { // 館區範圍：淡淡的館區色，走進去看得出換了地方
      poly(map.zones[k].poly); g.fillStyle = (zoneColors[k] || "#888") + "30"; g.fill();
      g.lineWidth = 2.4 * PX; g.strokeStyle = (zoneColors[k] || "#888") + "88"; g.stroke();
    });
    lakes.forEach((l) => { poly(l.p); g.fillStyle = "#4aa8d8"; g.fill(); g.lineWidth = 2 * PX; g.strokeStyle = "#8fd0ea"; g.stroke(); });
    map.buildings.forEach((b) => { poly(b.p); g.fillStyle = "#c9c2b2"; g.fill(); });
    const groundTex = new T.CanvasTexture(cv);
    groundTex.colorSpace = T.SRGBColorSpace;
    groundTex.anisotropy = lite ? 2 : 8;
    if (opts.big) groundTex.generateMipmaps = true;

    // ---- 地形網格 ----
    const STEP = lite ? 6 : 4;
    const SX = Math.ceil(W / STEP), SZ = Math.ceil(H / STEP);
    const tg = new T.PlaneGeometry(W, H, SX, SZ);
    tg.rotateX(-Math.PI / 2);
    const tp = tg.attributes.position;
    const gh = new Float32Array((SX + 1) * (SZ + 1));
    for (let j = 0; j <= SZ; j++) for (let i = 0; i <= SX; i++) {
      const x = X0 + (i * W) / SX, z = Z0 + (j * H) / SZ;
      let y = rawH(x, z);
      const lk = lakeAt(x, z);
      if (lk) y = Math.min(y, lk.level - 0.8);
      gh[j * (SX + 1) + i] = y;
    }
    GH = gh; GSX = SX; GSZ = SZ;
    for (let i = 0; i < tp.count; i++) tp.setY(i, gh[i]); // PlaneGeometry 的頂點順序就是一列一列由西到東
    tg.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
    tg.computeVertexNormals();
    const terrain = new T.Mesh(tg, new T.MeshLambertMaterial({ map: groundTex }));
    scene.add(terrain);
    lakes.forEach((l) => {
      const sh = new T.Shape(l.p.map(([x, z]) => new T.Vector2(x, -z)));
      const wg = new T.ShapeGeometry(sh); wg.rotateX(-Math.PI / 2);
      const wm = new T.Mesh(wg, new T.MeshLambertMaterial({ color: 0x4fb4e6, transparent: true, opacity: 0.72 }));
      wm.position.y = l.level; scene.add(wm);
    });

    // ---- 步道：用幾何帶鋪在地形上（邊緣在任何距離都清楚），先鋪一層深色邊，再鋪淺色路面 ----
    {
      const pos = [], col = [], idx = [];
      const C_EDGE = new T.Color("#c7b78c"), C_FACE = new T.Color("#eee3c8"), C_STEP = new T.Color("#d6c6a2");
      map.paths.forEach((pa) => {
        const pts = [];
        for (let i = 0; i < pa.p.length - 1; i++) {
          const [ax, az] = pa.p[i], [bx, bz] = pa.p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2));
          for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
        }
        pts.push(pa.p[pa.p.length - 1]);
        if (pts.length < 2) return;
        [[1.1, 0.06, C_EDGE], [0, 0.1, pa.k === "steps" ? C_STEP : C_FACE]].forEach(([grow, dy, c]) => {
          const w = (pa.w + grow) / 2, base = pos.length / 3;
          for (let i = 0; i < pts.length; i++) {
            const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
            const tx = p1[0] - p0[0], tz = p1[1] - p0[1], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
            for (const sd of [-1, 1]) { const x = pts[i][0] + nx * w * sd, z = pts[i][1] + nz * w * sd; pos.push(x, heightAt(x, z) + dy, z); col.push(c.r, c.g, c.b); }
          }
          for (let i = 0; i < pts.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        });
      });
      const pg = new T.BufferGeometry();
      pg.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      pg.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      pg.setIndex(idx); pg.computeVertexNormals();
      scene.add(new T.Mesh(pg, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    }

    // ---- 建築：真實輪廓往上拉，屋頂與牆面用不同顏色，全部接成一個物件 ----
    const WALLS = ["#ece3d0", "#e4d8c0", "#f0e8d8", "#d9d2c4", "#e8d5c0"], ROOFS = ["#b8654a", "#8f6f5a", "#6f8296", "#a9574a"];
    const geos = [];
    map.buildings.forEach((b, idx) => {
      const pts = b.p.map(([x, z]) => new T.Vector2(x, -z));
      if (pts.length < 3) return;
      const lo = pads[idx];
      const zi = zoneIdxAt(b.p[0][0], b.p[0][1]);
      const zk = b.n && zi ? map.zoneOrder[zi - 1] : null;
      const wall = zk ? new T.Color(zoneColors[zk] || "#cccccc").lerp(new T.Color("#ffffff"), 0.72) : new T.Color(WALLS[idx % WALLS.length]);
      const roof = zk ? shade(zoneColors[zk] || "#888888", 0.85) : new T.Color(ROOFS[idx % ROOFS.length]);
      let geo;
      try { geo = new T.ExtrudeGeometry(new T.Shape(pts), { depth: b.h + 1.6, bevelEnabled: false }); } catch (e) { return; }
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, lo - 1.6, 0);
      const nor = geo.attributes.normal, uv = geo.attributes.uv, col = new Float32Array(nor.count * 3);
      for (let i = 0; i < nor.count; i++) {
        const top = nor.getY(i) > 0.5, c = top ? roof : wall;
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        if (top || nor.getY(i) < -0.5) uv.setXY(i, 0.02, 0.02); // 屋頂與底面貼到貼圖上沒有窗的角落
      }
      geo.setAttribute("color", new T.BufferAttribute(col, 3));
      geos.push(geo);
    });
    // 牆面貼圖：每 4 公尺寬、3.4 公尺高重複一格窗（擠出幾何的牆面貼圖座標單位就是公尺）
    const wc = document.createElement("canvas"); wc.width = wc.height = 128;
    const wx = wc.getContext("2d"); wx.fillStyle = "#fff"; wx.fillRect(0, 0, 128, 128);
    wx.fillStyle = "#e3e0da"; wx.fillRect(0, 0, 128, 12);                       // 橫向分隔帶
    wx.fillStyle = "#c9c4ba"; wx.fillRect(34, 36, 60, 56);                      // 窗框
    wx.fillStyle = "#5f7d94"; wx.fillRect(38, 40, 52, 48);                      // 玻璃
    wx.fillStyle = "#9fbdd0"; wx.fillRect(38, 40, 52, 14);                      // 玻璃上緣反光
    wx.fillStyle = "#c9c4ba"; wx.fillRect(62, 40, 4, 48);                       // 窗中柱
    const winTex = new T.CanvasTexture(wc); winTex.wrapS = winTex.wrapT = T.RepeatWrapping;
    winTex.repeat.set(1 / 4, 1 / 3.4); winTex.colorSpace = T.SRGBColorSpace; winTex.anisotropy = 4;
    const bm = new T.Mesh(merge(geos), new T.MeshLambertMaterial({ vertexColors: true, map: winTex }));
    scene.add(bm);

    // ---- 園區圍牆 ----
    const wallGeos = [];
    for (let i = 0; i < map.wall.length; i++) {
      const [ax, az] = map.wall[i], [cx, cz] = map.wall[(i + 1) % map.wall.length];
      const len = Math.hypot(cx - ax, cz - az);
      if (len < 0.5) continue;
      const bg = new T.BoxGeometry(len, 2.2, 0.6);
      bg.rotateY(-Math.atan2(cz - az, cx - ax));
      bg.translate((ax + cx) / 2, heightAt((ax + cx) / 2, (az + cz) / 2) + 0.9, (az + cz) / 2);
      wallGeos.push(paint(bg, new T.Color("#b9ad98")));
    }
    scene.add(new T.Mesh(merge(wallGeos), new T.MeshLambertMaterial({ vertexColors: true })));

    // ---- 招牌：館區和地標的名字飄在空中，遠遠就看得到要往哪走 ----
    const fontFam = getComputedStyle(document.body).fontFamily || "sans-serif";
    function label(text, sub, color, scale) {
      const c = document.createElement("canvas"); c.width = 512; c.height = 160;
      const x = c.getContext("2d");
      x.font = "700 56px " + fontFam; x.textAlign = "center"; x.textBaseline = "middle";
      const w = Math.min(500, x.measureText(text).width + 56);
      x.fillStyle = color; x.beginPath(); x.roundRect((512 - w) / 2, 22, w, 92, 46); x.fill();
      x.lineWidth = 6; x.strokeStyle = "rgba(255,255,255,.9)"; x.stroke();
      x.fillStyle = "#fff"; x.fillText(text, 256, 70);
      if (sub) { x.font = "600 30px " + fontFam; x.fillStyle = "#34402e"; x.fillText(sub, 256, 136); }
      const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthWrite: false, fog: false }));
      s.scale.set(scale * 3.2, scale, 1);
      return s;
    }
    const labels = [];
    map.zoneOrder.forEach((k) => {
      const z = map.zones[k], zc = opts.zoneInfo && opts.zoneInfo[k];
      const s = label((zc ? zc.ico + " " : "") + (zc ? zc.name : k), "", zoneColors[k] || "#556", 10);
      s.scale.set(32, 10, 1);
      s.position.set(z.c[0], heightAt(z.c[0], z.c[1]) + 20, z.c[1]);
      s.userData.zone = k; scene.add(s); labels.push(s);
    });
    map.landmarks.forEach((l) => {
      const s = label(l.n, "", "#6a7a8a", 6); s.scale.set(18, 5.6, 1);
      s.position.set(l.x, heightAt(l.x, l.z) + 11, l.z); scene.add(s); labels.push(s);
    });

    // ---- 天空與雲 ----
    const dome = new T.Mesh(new T.SphereGeometry(1200, 24, 12), new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
    { const p = dome.geometry.attributes.position, c = new Float32Array(p.count * 3), top = new T.Color("#6fb5f0"), mid = new T.Color("#cfe9f7"), bot = new T.Color("#e6f1d9");
      for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 1200, col = t > 0 ? mid.clone().lerp(top, Math.min(1, t * 1.6)) : mid.clone().lerp(bot, Math.min(1, -t * 4)); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      dome.geometry.setAttribute("color", new T.BufferAttribute(c, 3)); }
    scene.add(dome);
    const clouds = new T.Group();
    const cm = new T.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false });
    for (let i = 0; i < (lite ? 8 : 16); i++) {
      const c = new T.Group();
      for (let k = 0; k < 4; k++) { const m = new T.Mesh(new T.SphereGeometry(1, 8, 6), cm); m.scale.set(20 + hash(i * 9 + k) * 20, 8 + hash(i + k) * 6, 14 + hash(i * 5 + k) * 10); m.position.set((k - 1.5) * 22, hash(k * 2 + i) * 4, hash(k + i * 3) * 10); c.add(m); }
      c.position.set(X0 + hash(i * 4.2) * W, 170 + hash(i * 6.6) * 80, Z0 + hash(i * 8.3) * H);
      clouds.add(c);
    }
    scene.add(clouds);

    // ---- 樹：先收集「不能種」的位置（動物立牌旁），再一次種好 ----
    const avoid = new Uint8Array(G.w * G.h);
    function markAvoid(x, z, r) {
      const i0 = gi(x - r), i1 = gi(x + r), j0 = gj(z - r), j1 = gj(z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (i >= 0 && j >= 0 && i < G.w && j < G.h) avoid[j * G.w + i] = 1;
    }
    const ZDENSE = { rainforest: 2.2, taiwan: 1.7, insect: 1.5, temperate: 1.4, kids: 1.0, bird: 1.2, panda: 0.9, koala: 1.0, pangolin: 1.2, africa: 0.45, desert: 0.12, australia: 0.35, reptile: 0.8, penguin: 0.7 };
    function plantTrees() {
      const crowns = [], trunks = [];
      const want = opts.trees != null ? opts.trees : lite ? 0.45 : 1;
      for (let j = 1; j < G.h - 1; j++) for (let i = 1; i < G.w - 1; i++) {
        const idx = j * G.w + i;
        if ((cells[idx] & 7) !== GRASS || avoid[idx]) continue;
        // 離步道、建築、水太近的格子留空
        let near = false;
        for (let dj = -2; dj <= 2 && !near; dj++) for (let di = -2; di <= 2; di++) { const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= G.h || ii >= G.w) continue; const t = cells[jj * G.w + ii] & 7; if (t !== GRASS) { near = true; break; } }
        if (near) continue;
        const x = G.x0 + (i + 0.2 + hash(idx * 1.3) * 0.6) * G.cell, z = G.z0 + (j + 0.2 + hash(idx * 2.9) * 0.6) * G.cell;
        const zi = cells[idx] >> 3, dens = zi ? ZDENSE[map.zoneOrder[zi - 1]] ?? 1 : 0.9;
        const forest = noise(x / 55, z / 55) * 0.8 + noise(x / 13, z / 13) * 0.4;
        const p = 0.055 * dens * want * (forest > 0.62 ? 2.4 : forest > 0.45 ? 1 : 0.25);
        if (hash(idx * 5.1) > p) continue;
        crowns.push([x, z, 0.7 + hash(idx * 7.3) * 0.6, hash(idx * 3.3), zi]);
        blockedGrid[idx] = 1;
      }
      const trunkG = new T.CylinderGeometry(0.22, 0.34, 2.2, 5); trunkG.translate(0, 1.1, 0);
      const coneG = new T.ConeGeometry(1.9, 4.2, 7); coneG.translate(0, 4.0, 0);
      const ballG = new T.IcosahedronGeometry(2.1, 0); ballG.translate(0, 3.9, 0);
      const trunkM = new T.InstancedMesh(trunkG, new T.MeshLambertMaterial({ color: 0x7a5a3c }), crowns.length);
      const cones = crowns.filter((c) => c[3] < 0.45), balls = crowns.filter((c) => c[3] >= 0.45);
      const coneM = new T.InstancedMesh(coneG, new T.MeshLambertMaterial({ vertexColors: false }), cones.length);
      const ballM = new T.InstancedMesh(ballG, new T.MeshLambertMaterial({ vertexColors: false }), balls.length);
      const d = new T.Object3D(), col = new T.Color();
      crowns.forEach((c, i) => { d.position.set(c[0], heightAt(c[0], c[1]) - 0.1, c[1]); d.scale.setScalar(c[2]); d.rotation.y = c[3] * 20; d.updateMatrix(); trunkM.setMatrixAt(i, d.matrix); });
      const green = (c) => col.setHSL(0.27 + c[3] * 0.1 - (c[4] === 5 ? 0.02 : 0), 0.45 + c[3] * 0.2, 0.3 + c[3] * 0.14);
      cones.forEach((c, i) => { d.position.set(c[0], heightAt(c[0], c[1]) - 0.1, c[1]); d.scale.setScalar(c[2]); d.updateMatrix(); coneM.setMatrixAt(i, d.matrix); coneM.setColorAt(i, green(c)); });
      balls.forEach((c, i) => { d.position.set(c[0], heightAt(c[0], c[1]) - 0.1, c[1]); d.scale.setScalar(c[2]); d.updateMatrix(); ballM.setMatrixAt(i, d.matrix); ballM.setColorAt(i, green(c)); });
      [trunkM, coneM, ballM].forEach((m) => { m.frustumCulled = false; scene.add(m); });
      return crowns.length;
    }

    // ---- 能不能走：圍牆外、建築、水、樹幹擋住 ----
    function blocked(x, z) {
      const i = gi(x), j = gj(z);
      if (i < 0 || j < 0 || i >= G.w || j >= G.h) return true;
      const t = cells[j * G.w + i] & 7;
      return t === 0 || t === BLD || t === WATER || blockedGrid[j * G.w + i] === 1;
    }

    // 離某點最近的步道在哪個方向（動物和立牌要面向步道，遊客才看得到正面）
    function dirToPath(x, z) {
      for (let r = 2; r <= 44; r += 2) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * 6.2832;
        if (typeAt(x + Math.sin(a) * r, z + Math.cos(a) * r) === PATH) return a;
      }
      return 0;
    }

    const tick = (dt, camPos) => { // 雲慢慢飄、天空跟著鏡頭
      clouds.children.forEach((c, i) => { c.position.x += (1.2 + (i % 3) * 0.5) * dt; if (c.position.x > X1 + 100) c.position.x = X0 - 100; });
      dome.position.copy(camPos);
    };

    return { heightAt, typeAt, zoneIdxAt, dirToPath, blocked, markAvoid, plantTrees, tick, labels, dome, clouds, groundCanvas: cv, extent: { X0, Z0, X1, Z1 }, terrain, PATH, WATER };
  }
  return { create };
})();
