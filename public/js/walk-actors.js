/* 3D 散步的動物與立牌：每種動物一座「小展台」（積木風動物＋照片立牌＋腳下光圈）。
   只在玩家附近才蓋出來、走遠就拆掉，幾百種動物也不會卡。
   WalkActors.create(scene, world) 回 { add(entry), update(px, pz, dt, t), nearest(px, pz, r), refresh(id), count }
   entry = { a: 動物, x, z, ang（正面朝哪）, zone: 館區 key } */
window.WalkActors = (function () {
  "use strict";
  const T = THREE;
  const R_IN = 100, R_OUT = 130, ANIM_R = 38;

  const matCache = new Map();
  const mat = (hex) => { let m = matCache.get(hex); if (!m) { m = new T.MeshLambertMaterial({ color: hex, flatShading: true }); matCache.set(hex, m); } return m; };
  // 展區地面：依棲地鋪不同顏色（沙漠沙地、極地冰雪、草原、森林…），讓動物不是站在一整片草上
  const PATCH = { desert: "#e0c58a", polar: "#e6eff3", sea: "#9fd2e8", mountain: "#b3aa9a", water: "#8fc8d6", grass: "#bcd17c", forest: "#7ea463" };
  const patchCache = new Map();
  const patchMat = (hex) => { let m = patchCache.get(hex); if (!m) { m = new T.MeshLambertMaterial({ color: hex, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); patchCache.set(hex, m); } return m; };
  const G = {
    ball: new T.SphereGeometry(1, 10, 8), box: new T.BoxGeometry(1, 1, 1), cyl: new T.CylinderGeometry(1, 1, 1, 8),
    cone: new T.ConeGeometry(1, 1, 8), disc: new T.CircleGeometry(1, 20), ring: new T.RingGeometry(0.82, 1, 28),
  };
  const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  // m(幾何, 顏色, 位置, 縮放, 轉動)：一個零件
  function m(parent, geo, color, p, s, r) {
    const o = new T.Mesh(G[geo], mat(color));
    o.position.set(p[0], p[1], p[2]); o.scale.set(s[0], s[1], s[2]);
    if (r) o.rotation.set(r[0], r[1], r[2]);
    parent.add(o); return o;
  }
  const eyes = (p, y, z, x) => { m(p, "ball", "#222", [x, y, z], [0.05, 0.05, 0.05]); m(p, "ball", "#222", [-x, y, z], [0.05, 0.05, 0.05]); };

  // ---- 造型：每個回 { g: 群組, anim(t) } ----
  function legs4(g, c, x, z, h, r) { [[x, z], [-x, z], [x, -z], [-x, -z]].forEach((q) => m(g, "cyl", c, [q[0], h / 2, q[1]], [r, h, r])); }
  const BUILD = {
    mammal(c, o) {
      o = o || {};
      const g = new T.Group(), body = m(g, "ball", c, [0, 0.85, 0], [0.5, 0.45, 0.85]);
      if (o.stripes) for (let z = -0.6; z <= 0.61; z += 0.3) { const k = Math.sqrt(1 - (z / 0.85) ** 2) * 1.03; m(g, "ball", o.stripes, [0, 0.85, z], [0.5 * k, 0.45 * k, 0.045]); }
      if (o.hump) for (let i = 0; i < o.hump; i++) m(g, "ball", c, [0, 1.35, (i - (o.hump - 1) / 2) * 0.7], [0.3, 0.3, 0.3]);
      legs4(g, c, 0.28, 0.5, 0.6, 0.11);
      const head = new T.Group(); head.position.set(0, 1.15, 0.8); g.add(head);
      m(head, "ball", c, [0, 0, 0], [0.34, 0.32, 0.34]); m(head, "ball", "#e9d9c0", [0, -0.08, 0.3], [0.17, 0.13, 0.16]);
      m(head, "cone", c, [0.2, 0.3, -0.02], [0.1, 0.2, 0.1]); m(head, "cone", c, [-0.2, 0.3, -0.02], [0.1, 0.2, 0.1]); eyes(head, 0.08, 0.28, 0.14);
      if (o.mane) m(head, "ball", o.mane, [0, -0.02, -0.12], [0.56, 0.54, 0.4]);
      if (o.antlers) [1, -1].forEach((sd) => { m(head, "cyl", "#8a6a44", [0.14 * sd, 0.55, -0.05], [0.025, 0.55, 0.025], [0, 0, -0.35 * sd]); m(head, "cyl", "#8a6a44", [0.27 * sd, 0.72, -0.05], [0.02, 0.35, 0.02], [0.3, 0, -0.9 * sd]); });
      if (o.horn) m(head, "cone", "#d9d4c4", [0, 0.12, 0.42], [0.09, 0.4, 0.09], [Math.PI / 2.6, 0, 0]);
      const tail = m(g, "cyl", c, [0, 1.0, -0.85], [0.05, 0.4, 0.05], [0.9, 0, 0]);
      return { g, anim: (t) => { head.rotation.y = Math.sin(t * 0.8) * 0.4; tail.rotation.z = Math.sin(t * 3) * 0.4; body.scale.y = 0.45 + Math.sin(t * 1.4) * 0.012; } };
    },
    bird(c) {
      const g = new T.Group(); m(g, "ball", c, [0, 0.75, 0], [0.32, 0.38, 0.5]);
      const head = new T.Group(); head.position.set(0, 1.12, 0.28); g.add(head);
      m(head, "ball", c, [0, 0, 0], [0.19, 0.19, 0.19]); m(head, "cone", "#f2a33a", [0, -0.02, 0.26], [0.07, 0.24, 0.07], [Math.PI / 2, 0, 0]); eyes(head, 0.05, 0.15, 0.09);
      const w1 = m(g, "ball", "#ffffff", [0.34, 0.8, 0], [0.06, 0.28, 0.42]), w2 = m(g, "ball", "#ffffff", [-0.34, 0.8, 0], [0.06, 0.28, 0.42]);
      w1.material = w2.material = mat(c);
      m(g, "cyl", "#d8924a", [0.1, 0.22, 0], [0.025, 0.45, 0.025]); m(g, "cyl", "#d8924a", [-0.1, 0.22, 0], [0.025, 0.45, 0.025]);
      m(g, "cone", c, [0, 0.7, -0.55], [0.18, 0.5, 0.05], [-Math.PI / 2.4, 0, 0]);
      return { g, anim: (t) => { head.rotation.y = Math.sin(t * 1.3) * 0.7; w1.rotation.z = -0.15 + Math.max(0, Math.sin(t * 0.7)) * 0.15 * Math.sin(t * 14); w2.rotation.z = -w1.rotation.z; } };
    },
    reptile(c) {
      const g = new T.Group(); m(g, "ball", c, [0, 0.3, 0], [0.38, 0.2, 0.95]);
      const head = new T.Group(); head.position.set(0, 0.34, 0.95); g.add(head); m(head, "ball", c, [0, 0, 0], [0.22, 0.16, 0.3]); eyes(head, 0.1, 0.18, 0.1);
      m(g, "cone", c, [0, 0.26, -1.25], [0.2, 1.1, 0.1], [-Math.PI / 2, 0, 0]);
      legs4(g, c, 0.34, 0.5, 0.2, 0.08);
      return { g, anim: (t) => { head.rotation.y = Math.sin(t * 0.6) * 0.3; } };
    },
    turtle(c) {
      const g = new T.Group(); m(g, "ball", "#6b8a4e", [0, 0.28, 0], [0.62, 0.34, 0.74]); m(g, "ball", c, [0, 0.2, 0], [0.66, 0.16, 0.78]);
      const head = new T.Group(); head.position.set(0, 0.24, 0.78); g.add(head); m(head, "ball", c, [0, 0, 0], [0.16, 0.14, 0.2]); eyes(head, 0.06, 0.12, 0.07);
      legs4(g, c, 0.42, 0.4, 0.14, 0.1);
      return { g, anim: (t) => { head.position.z = 0.78 + Math.sin(t * 0.7) * 0.06; } };
    },
    amphibian(c) {
      const g = new T.Group(); m(g, "ball", c, [0, 0.25, 0], [0.42, 0.26, 0.5]);
      m(g, "ball", "#fff", [0.2, 0.5, 0.3], [0.1, 0.1, 0.1]); m(g, "ball", "#fff", [-0.2, 0.5, 0.3], [0.1, 0.1, 0.1]); eyes(g, 0.52, 0.38, 0.2);
      m(g, "ball", c, [0.36, 0.1, -0.3], [0.12, 0.08, 0.34]); m(g, "ball", c, [-0.36, 0.1, -0.3], [0.12, 0.08, 0.34]);
      return { g, anim: (t) => { g.scale.y = 1 + Math.sin(t * 2) * 0.03; } };
    },
    fish(c) {
      const g = new T.Group(); m(g, "cyl", "#5aa9d6", [0, 0.06, 0], [1.5, 0.12, 1.5]);
      const f = new T.Group(); g.add(f); m(f, "ball", c, [0.7, 0.35, 0], [0.5, 0.2, 0.18]);
      const tail = m(f, "cone", c, [1.25, 0.35, 0], [0.2, 0.3, 0.05], [0, 0, -Math.PI / 2]);
      return { g, anim: (t) => { f.rotation.y = t * 0.9; tail.rotation.y = Math.sin(t * 8) * 0.4; } };
    },
    insect(c) {
      const g = new T.Group(); m(g, "ball", "#3a2f2a", [0, 0.55, 0], [0.06, 0.06, 0.2]);
      const w1 = m(g, "ball", c, [0.2, 0.6, 0], [0.22, 0.02, 0.16]), w2 = m(g, "ball", c, [-0.2, 0.6, 0], [0.22, 0.02, 0.16]);
      m(g, "cyl", "#4c8a3f", [0, 0.2, 0], [0.03, 0.4, 0.03]); m(g, "ball", "#f4d03f", [0, 0.42, 0], [0.12, 0.05, 0.12]);
      return { g, anim: (t) => { w1.rotation.z = Math.sin(t * 16) * 0.6; w2.rotation.z = -w1.rotation.z; g.position.y = Math.sin(t * 2) * 0.08; } };
    },
    elephant() {
      const c = "#8d8b87", g = new T.Group(); m(g, "ball", c, [0, 1.5, 0], [0.9, 0.85, 1.3]); legs4(g, c, 0.5, 0.75, 1.1, 0.2);
      const head = new T.Group(); head.position.set(0, 1.8, 1.25); g.add(head);
      m(head, "ball", c, [0, 0, 0], [0.55, 0.55, 0.5]); const trunk = m(head, "cyl", c, [0, -0.7, 0.55], [0.13, 1.3, 0.13], [0.2, 0, 0]);
      m(head, "ball", c, [0.6, 0.05, -0.1], [0.08, 0.5, 0.42]); m(head, "ball", c, [-0.6, 0.05, -0.1], [0.08, 0.5, 0.42]); eyes(head, 0.1, 0.45, 0.25);
      return { g, anim: (t) => { trunk.rotation.x = 0.2 + Math.sin(t * 1.1) * 0.18; } };
    },
    giraffe() {
      const c = "#e2b25a", g = new T.Group(); m(g, "ball", c, [0, 1.7, 0], [0.55, 0.55, 1.0]); legs4(g, c, 0.28, 0.62, 1.4, 0.09);
      const neck = new T.Group(); neck.position.set(0, 2.0, 0.8); g.add(neck);
      m(neck, "cyl", c, [0, 1.05, 0.2], [0.14, 2.2, 0.14], [0.22, 0, 0]);
      const head = new T.Group(); head.position.set(0, 2.2, 0.5); neck.add(head); m(head, "ball", c, [0, 0, 0], [0.2, 0.2, 0.32]); eyes(head, 0.06, 0.26, 0.1);
      m(head, "cyl", "#6b4a2e", [0.08, 0.3, -0.05], [0.025, 0.22, 0.025]); m(head, "cyl", "#6b4a2e", [-0.08, 0.3, -0.05], [0.025, 0.22, 0.025]);
      for (let i = 0; i < 6; i++) m(g, "ball", "#a8743a", [Math.sin(i * 2.1) * 0.4, 1.75 + Math.cos(i * 1.7) * 0.2, (i - 3) * 0.25], [0.12, 0.12, 0.12]);
      return { g, anim: (t) => { neck.rotation.x = Math.sin(t * 0.6) * 0.08; } };
    },
    panda() {
      const g = new T.Group(); m(g, "ball", "#f6f6f2", [0, 0.8, 0], [0.55, 0.5, 0.75]); legs4(g, "#2b2b2b", 0.3, 0.4, 0.5, 0.14);
      m(g, "ball", "#2b2b2b", [0, 1.0, 0.5], [0.58, 0.18, 0.2]);
      const head = new T.Group(); head.position.set(0, 1.2, 0.72); g.add(head);
      m(head, "ball", "#f6f6f2", [0, 0, 0], [0.36, 0.33, 0.33]); m(head, "ball", "#2b2b2b", [0.2, 0.06, 0.22], [0.09, 0.12, 0.05]); m(head, "ball", "#2b2b2b", [-0.2, 0.06, 0.22], [0.09, 0.12, 0.05]);
      m(head, "ball", "#2b2b2b", [0.26, 0.28, 0], [0.1, 0.1, 0.07]); m(head, "ball", "#2b2b2b", [-0.26, 0.28, 0], [0.1, 0.1, 0.07]); m(head, "ball", "#2b2b2b", [0, -0.06, 0.32], [0.06, 0.05, 0.05]);
      m(g, "cyl", "#4f8a3c", [0.5, 0.9, 0.6], [0.04, 1.3, 0.04]);
      return { g, anim: (t) => { head.rotation.z = Math.sin(t * 1.2) * 0.1; head.rotation.x = Math.sin(t * 2.4) * 0.05; } };
    },
    penguin() {
      const g = new T.Group(); m(g, "ball", "#242a33", [0, 0.6, 0], [0.34, 0.55, 0.3]); m(g, "ball", "#f5f5f0", [0, 0.58, 0.1], [0.27, 0.45, 0.22]);
      const head = new T.Group(); head.position.set(0, 1.12, 0); g.add(head); m(head, "ball", "#242a33", [0, 0, 0], [0.22, 0.22, 0.22]); m(head, "cone", "#f2a33a", [0, -0.02, 0.22], [0.06, 0.2, 0.06], [Math.PI / 2, 0, 0]); eyes(head, 0.05, 0.17, 0.09);
      const w1 = m(g, "ball", "#242a33", [0.34, 0.65, 0], [0.06, 0.32, 0.14]), w2 = m(g, "ball", "#242a33", [-0.34, 0.65, 0], [0.06, 0.32, 0.14]);
      m(g, "ball", "#f2a33a", [0.12, 0.04, 0.12], [0.12, 0.04, 0.18]); m(g, "ball", "#f2a33a", [-0.12, 0.04, 0.12], [0.12, 0.04, 0.18]);
      return { g, anim: (t) => { w1.rotation.z = -0.2 + Math.sin(t * 2) * 0.15; w2.rotation.z = -w1.rotation.z; g.rotation.z = Math.sin(t * 1.5) * 0.05; } };
    },
    flamingo() {
      const c = "#f08aa0", g = new T.Group(); m(g, "ball", c, [0, 1.3, 0], [0.3, 0.32, 0.5]);
      m(g, "cyl", "#e8708c", [0.08, 0.6, 0], [0.025, 1.2, 0.025]); m(g, "cyl", "#e8708c", [-0.08, 0.6, 0], [0.025, 1.2, 0.025]);
      const neck = new T.Group(); neck.position.set(0, 1.45, 0.3); g.add(neck);
      m(neck, "cyl", c, [0, 0.4, 0.05], [0.05, 0.9, 0.05], [0.3, 0, 0]); m(neck, "ball", c, [0, 0.9, 0.2], [0.1, 0.1, 0.12]); m(neck, "cone", "#222", [0, 0.88, 0.35], [0.05, 0.2, 0.05], [Math.PI / 2.2, 0, 0]);
      return { g, anim: (t) => { neck.rotation.x = Math.sin(t * 0.9) * 0.15; } };
    },
  };

  const PALETTE = {
    mammal: ["#b98b5e", "#8a6a4a", "#cfc2a8", "#76706a", "#d9a066", "#a38b73"],
    bird: ["#4a90d9", "#e4572e", "#f2b632", "#3fa796", "#8e5ab8", "#d96a8a"],
    reptile: ["#5f9b4a", "#8aa04a", "#a88a4a", "#4a7f6a"],
    amphibian: ["#4fa84a", "#e2a42e", "#3f8fb0", "#c8553a"],
    fish: ["#f08a3a", "#e8c53a", "#4a90d9", "#d9534f"],
    insect: ["#e87a2a", "#4a90d9", "#c05ab0", "#e2c22e"],
  };
  const SIZE = [[/象/, 1.35], [/犀|河馬|長頸/, 1.2], [/熊|獅|虎|豹|牛|馬|駱駝|鹿|羚|斑馬|猩|狼/, 1.0], [/鼠|蛙|蛛|蜥|龜|蛇|魚|蝶|蟲|螢|蜂/, 0.8], [/貓|狸|猴|獴|獺|狐|兔|豚/, 0.7]];
  function pickBuild(a) {
    const n = a.nameClean || a.name || "";
    if (/象/.test(n) && a.group === "mammal") return ["elephant", 1];
    if (/長頸鹿/.test(n)) return ["giraffe", 1];
    if (/大貓熊/.test(n)) return ["panda", 1];
    if (/企鵝/.test(n)) return ["penguin", 1];
    if (/紅鶴|火鶴/.test(n)) return ["flamingo", 1];
    if (/龜/.test(n) && a.group === "reptile") return ["turtle", 1];
    const pal = PALETTE[a.group] || PALETTE.mammal;
    let c = pal[hash(a.id + n) % pal.length];
    const s = (SIZE.find(([re]) => re.test(n)) || [0, 1])[1];
    let o = null;
    if (a.group === "mammal") {
      if (/虎/.test(n)) { c = "#e08a2e"; o = { stripes: "#2a2118" }; }
      else if (/斑馬/.test(n)) { c = "#f4f4f0"; o = { stripes: "#222" }; }
      else if (/豹|貓科|獵豹|山貓/.test(n)) { c = "#d9a84a"; o = { stripes: "#5a3d1a" }; }
      else if (/獅/.test(n)) { c = "#d9a85a"; o = { mane: "#8a5a2a" }; }
      else if (/鹿|羚|羊/.test(n)) { c = "#b98b5e"; o = { antlers: true }; }
      else if (/駱駝/.test(n)) { c = "#c8a46a"; o = { hump: /雙峰/.test(n) ? 2 : 1 }; }
      else if (/犀/.test(n)) { c = "#8f8c86"; o = { horn: true }; }
      else if (/黑熊|熊/.test(n)) c = /黑/.test(n) ? "#2b2b2b" : "#6a4a32";
      else if (/狼/.test(n)) c = "#8a8a8c";
      else if (/狐/.test(n)) c = "#d9772a";
    }
    return [a.group === "insect" && /蝶|蛾/.test(n) ? "insect" : a.group, s, c, o];
  }

  function create(scene, world, onSeenCheck, opts) {
    const calm = !!(opts && opts.calm); let raining = false;
    let herdScale = opts && opts.herd != null ? opts.herd : 1; // 同伴數量倍率：省電模式 0、手機 0.5
    const entries = [];
    const root = new T.Group(); scene.add(root);
    let acc = 0, activeCount = 0;
    const ringGeo = G.ring;

    function plaqueTexture(e) {
      const c = document.createElement("canvas"); c.width = 320; c.height = 250;
      const x = c.getContext("2d"), tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      const font = getComputedStyle(document.body).fontFamily || "sans-serif";
      const draw = (img) => {
        const a = e.a, seen = onSeenCheck(a.id);
        x.fillStyle = "#fff8e8"; x.fillRect(0, 0, 320, 250);
        x.fillStyle = a.groupInfo.color; x.fillRect(0, 0, 320, 14);
        if (img) { // 照片完整顯示（contain），不裁切
          const r = Math.min(288 / img.width, 150 / img.height), w = img.width * r, h = img.height * r;
          x.fillStyle = "#efe6d0"; x.fillRect(16, 26, 288, 150); x.drawImage(img, 16 + (288 - w) / 2, 26 + (150 - h) / 2, w, h);
        } else { x.fillStyle = a.groupInfo.color + "22"; x.fillRect(16, 26, 288, 150); x.font = "72px sans-serif"; x.textAlign = "center"; x.fillStyle = "#000"; x.fillText(a.groupInfo.emoji, 160, 125); }
        x.textAlign = "center"; x.fillStyle = "#2c2a24"; x.font = "700 " + (a.nameClean.length > 6 ? 34 : 42) + "px " + font; x.fillText(a.nameClean, 160, 218, 292);
        x.font = "600 24px " + font; x.fillStyle = seen ? "#2f8f5b" : "#8a8372"; x.fillText(seen ? "✅ 看過了" : "走近按 T 看看", 160, 244);
        tex.needsUpdate = true;
      };
      draw(null);
      const src = e.a.thumb;
      if (src) { const im = new Image(); im.onload = () => { tex.userData.img = im; draw(im); }; im.src = src; }
      return { tex, draw };
    }

    function build(e) {
      const a = e.a, [kind, s, color, opt] = pickBuild(a), y = world.heightAt(e.x, e.z);
      e.bp = [kind, s, color, opt];
      const o = new T.Group(); o.position.set(e.x, y, e.z);
      const fig = BUILD[kind](color, opt); fig.g.scale.setScalar(s * (e.scale || 1)); fig.g.rotation.y = e.ang;
      o.add(fig.g);
      const seen = onSeenCheck(a.id);
      const hid = a.habitatInfo && a.habitatInfo.id;
      const patch = new T.Mesh(G.disc, patchMat(PATCH[hid] || "#a9c47a"));
      patch.rotation.x = -Math.PI / 2; patch.scale.set(4.6, 4.6, 1); patch.position.y = 0.05; patch.receiveShadow = true; o.add(patch);
      const ring = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: seen ? 0x4cc36f : 0xffc83d, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(2.1); ring.position.y = 0.08; o.add(ring);
      const shadow = new T.Mesh(G.disc, new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.scale.set(1.2 * s, 1.5 * s, 1); shadow.position.y = 0.05; shadow.rotation.z = e.ang; o.add(shadow);
      // 立牌：兩根柱子＋一塊牌，朝著步道
      const pl = plaqueTexture(e), board = new T.Group();
      board.position.set(Math.sin(e.ang) * 2.6, 0, Math.cos(e.ang) * 2.6); board.rotation.y = e.ang; o.add(board);
      m(board, "box", "#7a5a3c", [0, 0.55, 0], [0.09, 1.1, 0.09]);
      const face = new T.Mesh(new T.PlaneGeometry(1.5, 1.17), new T.MeshBasicMaterial({ map: pl.tex }));
      face.position.set(0, 1.4, 0.06); board.add(face);
      const face2 = new T.Mesh(face.geometry, face.material); face2.position.set(0, 1.4, -0.06); face2.rotation.y = Math.PI; board.add(face2); // 背面也看得到字
      const back = m(board, "box", "#8a6a48", [0, 1.4, 0], [1.56, 1.23, 0.08]);
      o.traverse((q) => { if (q.isMesh && q.material.isMeshLambertMaterial) q.castShadow = true; }); // 開影子時動物會投影
      root.add(o);
      e.obj = o; e.fig = fig; e.ring = ring; e.pl = pl; e.face = face;
    }
    function dispose(e) {
      root.remove(e.obj);
      e.obj.traverse((q) => { if (q.material && q.material.map) q.material.map.dispose(); if (q.geometry && q.geometry.type === "PlaneGeometry") q.geometry.dispose(); });
      e.obj = e.fig = e.ring = e.pl = e.face = e.extras = null;
    }

    // 同伴：走近（38 公尺內）才在動物旁邊多放幾隻同種的，看起來像一群；走遠就收掉，省繪製
    const HERD = { mammal: 2, bird: 3, penguin: 4, flamingo: 4, giraffe: 1, elephant: 1, panda: 1, turtle: 1 };
    function makeExtras(e) {
      e.extras = [];
      const [kind, s, color, opt] = e.bp, n = Math.round((HERD[kind] || 0) * herdScale);
      for (let i = 0; i < n; i++) {
        const f = BUILD[kind](color, opt), a = e.ang + Math.PI + (Math.random() - 0.5) * 2.6, r = 1.8 + Math.random() * 2.2;
        const dx = Math.sin(a) * r, dz = Math.cos(a) * r;
        f.g.scale.setScalar(s * (e.scale || 1) * (0.72 + Math.random() * 0.22));
        f.g.position.set(dx, world.heightAt(e.x + dx, e.z + dz) - world.heightAt(e.x, e.z), dz);
        f.g.rotation.y = Math.random() * 6.283;
        f.g.traverse((q) => { if (q.isMesh && q.material.isMeshLambertMaterial) q.castShadow = true; });
        e.obj.add(f.g); e.extras.push({ fig: f, ph: Math.random() * 20 });
      }
      // 展區邊緣的幾塊石頭（只在走近時才放）
      const rockC = e.a.habitatInfo && ["desert", "polar", "mountain"].includes(e.a.habitatInfo.id) ? "#9a9488" : "#8d8a80";
      for (let i = 0; i < 3; i++) {
        const g = new T.Group(), ang = e.ang + Math.PI + (i - 1) * 0.9 + (Math.random() - 0.5) * 0.3, r = 4.1;
        m(g, "ball", rockC, [0, 0.18, 0], [0.55 + Math.random() * 0.4, 0.34 + Math.random() * 0.2, 0.5 + Math.random() * 0.35]);
        const dx = Math.sin(ang) * r, dz = Math.cos(ang) * r;
        g.position.set(dx, world.heightAt(e.x + dx, e.z + dz) - world.heightAt(e.x, e.z), dz); g.rotation.y = Math.random() * 6.283;
        g.traverse((q) => { if (q.isMesh) q.castShadow = true; });
        e.obj.add(g); e.extras.push({ fig: { g, anim() {} }, ph: 0 });
      }
    }
    function dropExtras(e) { e.extras.forEach((x) => e.obj.remove(x.fig.g)); e.extras = null; }

    function update(px, pz, dt, t) {
      acc += dt;
      if (acc > 0.35) {
        acc = 0; activeCount = 0;
        for (const e of entries) {
          const d = Math.hypot(e.x - px, e.z - pz);
          if (d < R_IN && !e.obj) build(e);
          else if (d > R_OUT && e.obj) dispose(e);
          if (e.obj) { activeCount++; e.near = d < ANIM_R; }
        }
      }
      for (const e of entries) {
        if (!e.obj) continue;
        if (!e.near) { if (e.extras) dropExtras(e); continue; }
        if (!e.extras) makeExtras(e);
        e.fig.anim(t + e.phase);
        for (const x of e.extras) x.fig.anim(t + x.ph);
        const d = Math.hypot(e.x - px, e.z - pz), want = d < 6 ? 1.12 + Math.sin(t * 5) * 0.06 : 1;
        if (!calm) { // 活潑：玩家走近 13 公尺內，動物會慢慢轉過來看你；近到 9 公尺內開心地跳；下雨天兩棲與爬蟲自己愛跳
          const fg = e.fig.g, grp = e.a.group;
          let diff = (d < 13 ? Math.atan2(px - e.x, pz - e.z) : e.ang) - fg.rotation.y; while (diff > Math.PI) diff -= 6.283; while (diff < -Math.PI) diff += 6.283;
          fg.rotation.y += diff * Math.min(1, dt * 2.2);
          const rainy = raining && (grp === "amphibian" || grp === "reptile");
          const hop = Math.max(d < 9 ? (1 - d / 9) * 0.26 * Math.abs(Math.sin(t * 4.6 + e.phase)) : 0, rainy ? 0.2 * Math.abs(Math.sin(t * 3.2 + e.phase)) : 0);
          fg.position.y = (e.bp[0] === "bird" ? fg.position.y : 0) + hop;
        }
        e.ring.scale.setScalar(2.1 * want);
      }
    }
    const nearest = (px, pz, r) => {
      let best = null, bd = r;
      for (const e of entries) { const d = Math.hypot(e.x - px, e.z - pz); if (d < bd) { bd = d; best = e; } }
      return best;
    };
    function refresh(id) { // 看過了：光圈變綠、牌子換字
      const e = entries.find((q) => q.a.id === id);
      if (e && e.obj) { e.ring.material.color.set(0x4cc36f); e.pl.draw(e.pl.tex.userData.img || null); }
    }
    return {
      add(e) { e.phase = Math.random() * 20; e.near = false; entries.push(e); },
      update, nearest, refresh, entries,
      setRain(v) { raining = !!v; },
      setHerd(v) { herdScale = v; entries.forEach((e) => { if (e.extras) dropExtras(e); }); },
      get active() { return activeCount; },
    };
  }
  return { create };
})();
