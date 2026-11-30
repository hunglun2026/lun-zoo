/* 亮色 3D 版（/zoo3d）：天空跟著「臺北現在的真實時間」走。只有 zoo3d/index.html 載入，放在 gta-post.js 後面。
   做法：用真實的太陽公式（動物園的緯度經度＋今天是一年的第幾天＋現在幾點）算出太陽的高度與方位，
   再依太陽高度在幾組「亮色系」配色之間漸變（天空、霧、雲、光的顏色與強弱、曝光）。晚上也不黑：月光加藍紫色天光，路看得清楚。
   網址 #t=1430 可指定時間（測試與展示用），沒指定就是現在。天氣不模擬（不做假下雨）。
   不改 p-walk.js 與 walk-sky.js：太陽位置在每次 renderer.render 前改，那時 p-walk 已經設完光源位置。 */
(function () {
  "use strict";
  const T = THREE, RAD = Math.PI / 180;
  const LAT = 24.998, LON = 121.581; // 臺北市立動物園
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); start(window.__walk); } }, 200);

  // 指定時間：#t=1430 或 #t=14:30，沒有就用現在
  function fixedTime() {
    const m = /[#&]t=(\d{1,2}):?(\d{2})/.exec(location.hash);
    return m ? (+m[1] % 24) * 60 + Math.min(59, +m[2]) : null;
  }
  // 臺北現在是幾點幾分（分鐘數），不管這台電腦在哪個時區
  function nowTaipei() {
    const f = fixedTime(); if (f !== null) return { min: f, date: new Date() };
    const p = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Taipei", hour12: false }).split(" ")[1].split(":");
    return { min: +p[0] * 60 + +p[1] + +p[2] / 60, date: new Date() };
  }
  // 太陽高度（度）與方位（從北順時針，度）。臺北時間 = UTC+8
  function sunAt(minTW, date) {
    const doy = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5);
    const B = 2 * Math.PI * (doy - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // 時差（分鐘）
    const decl = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + doy) / 365);
    const solar = (minTW - 8 * 60) / 60 + LON / 15 + eot / 60; // 太陽時（小時）
    const H = (solar - 12) * 15 * RAD, phi = LAT * RAD;
    const alt = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
    return { alt: alt / RAD, az };
  }

  // 亮色系配色：依太陽高度（度）漸變。col = 霧與地平線、dome = 天頂、cloud = 雲、hemi = [天光, 地光, 強度]、sun = [顏色, 強度]、exp = 曝光
  const KEYS = [
    { alt: -12, col: "#8aa0dc", dome: "#7a92d2", cloud: "#b4c4ee", hemi: [0xc4d2ff, 0x8aa4c4, 1.35], sun: [0xcfdcff, 1.2], exp: 1.4 },  // 夜：月光藍紫，不全黑
    { alt: -3, col: "#f0c4e6", dome: "#dcb2e6", cloud: "#fbdcf0", hemi: [0xfae0f2, 0xa6b4bc, 1.4], sun: [0xffc8b4, 1.1], exp: 1.4 }, // 天剛亮／剛暗：粉紫
    { alt: 5, col: "#ffe6c8", dome: "#fff0da", cloud: "#fff2e0", hemi: [0xfff6e8, 0xb6cc90, 1.5], sun: [0xffd2a4, 2.3], exp: 1.45 },   // 日出日落：金橘
    { alt: 18, col: "#d8f0fc", dome: "#ecf8ff", cloud: "#ffffff", hemi: [0xf2f9ff, 0xb2d98c, 1.62], sun: [0xfff6e4, 2.9], exp: 1.5 }, // 上午下午
    { alt: 50, col: "#c8eaff", dome: "#f6fcff", cloud: "#ffffff", hemi: [0xf8fcff, 0xb8e294, 1.7], sun: [0xfffcf4, 3.1], exp: 1.45 }, // 中午
  ];
  const tmpA = new T.Color(), tmpB = new T.Color();
  const lerpHex = (out, a, b, k) => out.set(a).lerp(tmpB.set(b), k);
  function palette(alt) {
    let i = 0; while (i < KEYS.length - 2 && alt > KEYS[i + 1].alt) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = Math.max(0, Math.min(1, (alt - a.alt) / (b.alt - a.alt)));
    const n = (x, y) => x + (y - x) * k;
    return { a, b, k, n };
  }
  const phaseName = (alt, min) => alt < -6 ? "夜晚" : alt < 8 ? (min < 12 * 60 ? "清晨" : "黃昏") : alt < 30 ? (min < 12 * 60 ? "上午" : "下午") : "中午前後";

  function start(W) {
    const r = W.renderer, scene = W.world.terrain.parent, camera = W.camera;
    let hemi = null, sun = null; scene.traverse((o) => { if (o.isHemisphereLight) hemi = o; if (o.isDirectionalLight) sun = o; });
    if (!sun || !hemi) return;
    const clock = document.getElementById("z3-clock");
    let sunDir = new T.Vector3(0, 1, 0), lastPal = -1e9, lastClock = -1, sunAlt = 0;
    // 太陽光芒：朝太陽方向 380 公尺處放兩張加亮混合的光暈貼圖（內層亮白、外層暖金），白天抬頭或轉向太陽時像有陽光灑下來，不用額外後處理
    const gc = document.createElement("canvas"); gc.width = gc.height = 128; { const g = gc.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,.4)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    const gtex = new T.CanvasTexture(gc); gtex.colorSpace = T.SRGBColorSpace;
    const glow = (c, sc) => { const m = new T.SpriteMaterial({ map: gtex, color: c, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }); const sp = new T.Sprite(m); sp.scale.set(sc, sc, 1); sp.renderOrder = 3; scene.add(sp); return sp; };
    const glowA = glow(0xfffbe8, 90), glowB = glow(0xffd98a, 420);

    function apply(tw) {
      const s = sunAt(tw.min, tw.date), p = palette(s.alt), A = p.a, B = p.b, k = p.k;
      lerpHex(tmpA, A.col, B.col, k); const fogC = tmpA.clone();
      scene.background = fogC; if (scene.fog) scene.fog.color.copy(fogC);
      if (W.world.dome) lerpHex(W.world.dome.material.color, A.dome, B.dome, k);
      if (W.world.clouds) { lerpHex(tmpA, A.cloud, B.cloud, k); W.world.clouds.traverse((o) => { if (o.material) o.material.color.copy(tmpA); }); }
      hemi.color.set(A.hemi[0]).lerp(tmpB.set(B.hemi[0]), k); hemi.groundColor.set(A.hemi[1]).lerp(tmpB.set(B.hemi[1]), k); hemi.intensity = p.n(A.hemi[2], B.hemi[2]);
      sun.color.set(A.sun[0]).lerp(tmpB.set(B.sun[0]), k); sun.intensity = p.n(A.sun[1], B.sun[1]);
      r.toneMappingExposure = p.n(A.exp, B.exp);
      // 光的方向：白天跟著真實太陽（高度最低壓到 14 度，影子不要長到離譜）；太陽下山後換成固定的月光方向
      const up = s.alt > 0, alt = Math.max(14, s.alt) * RAD, az = up ? s.az : 2.2;
      sunAlt = s.alt;
      sunDir.set(Math.cos(alt) * Math.sin(az), Math.sin(alt), -Math.cos(alt) * Math.cos(az)); // 東 +x、北 -z
      const f = (min) => { const h = Math.floor(min / 60) % 24, m = Math.floor(min % 60); return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m; };
      if (clock && Math.floor(tw.min) !== lastClock) { lastClock = Math.floor(tw.min); clock.textContent = "🕒 臺北 " + f(tw.min) + "　" + phaseName(s.alt, tw.min); }
      // 後處理調成亮色系：暗角、顆粒幾乎拿掉，柔光門檻拉高，只有真正亮的地方才發光
      const P = W.post; if (P) { const u = P.grade.uniforms; u.uVig.value = 0.07; u.uGrain.value = 0.006; u.uCon.value = 0.97; u.uSat.value = 1.16; P.bloom.threshold = 0.9; P.bloom.strength = 0.36; }
    }

    // 每秒重算一次配色（顏色變化很慢）；太陽方向每次畫面都套，因為 p-walk 每格都會把光源位置重設
    const prev = r.render.bind(r);
    r.render = function (s, c) {
      if (s === scene) {
        const now = performance.now();
        if (now - lastPal > 1000) { lastPal = now; apply(nowTaipei()); }
        sun.position.copy(sun.target.position).addScaledVector(sunDir, 150);
        const vis = Math.max(0, Math.min(1, (sunAlt + 2) / 10)); // 太陽在地平線以上才有光芒
        glowA.position.copy(camera.position).addScaledVector(sunDir, 380); glowB.position.copy(glowA.position);
        glowA.material.opacity = 0.9 * vis; glowB.material.opacity = 0.32 * vis;
      }
      return prev(s, c);
    };
    apply(nowTaipei());
    window.__walk.z3 = { sunAt, nowTaipei, apply: () => apply(nowTaipei()) }; // 除錯用
    document.body.classList.add("z3-ready");
  }
})();
