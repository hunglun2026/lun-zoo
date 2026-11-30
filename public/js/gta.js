/* 野生探險版（/gtazoo）：同一個園區與玩法，換成電影感寫實風。
   不改原版 /walk 的任何檔案；等 3D 場景就緒後才疊上去：
   ① 細節材質：把 Gemini 生成的寫實草地、牆面照片，用「只取亮度」的方式疊在地形與建築上，讓平塗的色塊有質感
   ② 電影調色：renderer 換 ACES 色調映射、曝光與對比，配 css/gta.css 的暗角與片頭字幕
   ③ 任務橫幅：撿到明信片、完成任務時跳出大字橫幅（標題風格的提示，不是遊戲名稱）
   材質檔放 /img/gta/tex-*.webp，缺檔就略過那一項。 */
(function () {
  "use strict";
  const T = THREE;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); start(window.__walk); } }, 200);
  function load(url) {
    return new Promise((ok) => { const t = new T.TextureLoader().load(url, (tx) => { tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; ok(tx); }, undefined, () => ok(null)); });
  }
  function avgLum(tx) {
    try { const c = document.createElement("canvas"); c.width = c.height = 8; const g = c.getContext("2d"); g.drawImage(tx.image, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; return Math.max(0.15, s / 64); } catch (e) { return 0.5; }
  }
  // 把「亮度細節」乘進材質：細節 = 圖片亮度 / 平均亮度，強度 amt，每 scale 公尺重複一次
  function addDetail(mat, tx, scale, amt, lo, hi, macro) {
    const avg = avgLum(tx);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.dTex = { value: tx }; sh.uniforms.dScale = { value: 1 / scale }; sh.uniforms.dAvg = { value: avg }; sh.uniforms.dAmt = { value: amt }; sh.uniforms.dLo = { value: lo ?? 0.45 }; sh.uniforms.dHi = { value: hi ?? 1.9 };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;uniform sampler2D dTex;uniform float dScale,dAvg,dAmt,dLo,dHi;")
        .replace("#include <map_fragment>", "#include <map_fragment>\n{vec2 uv=abs(vWp.y)>0.0?vec2(vWp.x,vWp.z)*dScale:vec2(0.);vec3 dc=texture2D(dTex,uv).rgb;vec3 dc2=texture2D(dTex,uv*0.23+0.37).rgb;float l=dot(dc,vec3(.3,.59,.11))*0.6+dot(dc2,vec3(.3,.59,.11))*0.4;diffuseColor.rgb*=mix(1.,clamp(l/dAvg,dLo,dHi),dAmt);"+(macro?"float m=sin(vWp.x*0.035)*cos(vWp.z*0.035)*.5+.5;diffuseColor.rgb*=mix(vec3(.88,1.02,1.06),vec3(1.08,1.04,.88),m);":"")+"}");
    };
    mat.needsUpdate = true;
  }
  function banner(txt, sub) {
    const b = document.createElement("div"); b.className = "gz-banner"; b.innerHTML = "<b>" + txt + "</b>" + (sub ? "<span>" + sub + "</span>" : ""); document.body.appendChild(b);
    setTimeout(() => b.classList.add("out"), 2600); setTimeout(() => b.remove(), 3300);
  }
  // ---- 角色輪廓光：背光時邊緣勾一圈亮邊，黃昏也找得到自己（只改材質，沒有額外繪製）----
  function rim(mat, hex, k) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uRimC = { value: new T.Color(hex) }; sh.uniforms.uRimK = { value: k };
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uRimC;uniform float uRimK;")
        .replace("#include <dithering_fragment>", "{float rm=1.-max(dot(normalize(vViewPosition),normal),0.);gl_FragColor.rgb+=uRimC*pow(rm,3.2)*uRimK;}\n#include <dithering_fragment>");
    };
    mat.needsUpdate = true;
  }
  function glowTex() {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  // 玩家腳下的光圈：走路是淡淡的暖白、上滑板是青藍螢光、下坡衝很快轉金橘
  function rimAndGlow(W, scene) {
    const P = W.player;
    P.avatar.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshLambertMaterial) rim(o.material, 0x7dd3fc, 0.5); });
    const gm = new T.MeshBasicMaterial({ map: glowTex(), color: 0xfff1d6, transparent: true, opacity: 0.28, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const gl = new T.Mesh(new T.PlaneGeometry(3.2, 4), gm); gl.rotation.x = -Math.PI / 2; gl.renderOrder = 4; scene.add(gl);
    (function loop() {
      gl.visible = !P.fpv; gl.position.set(P.x, P.y + 0.12, P.z); gl.rotation.z = -P.heading;
      const r = W.ride, on = !!(r && r.board.on), sp = Math.hypot(P.vx, P.vz);
      gm.color.set(on ? (sp > 45 ? 0xff8800 : 0x00f0ff) : 0xfff1d6); gm.opacity = on ? 0.55 : 0.28;
      requestAnimationFrame(loop);
    })();
  }
  // 太陽光圈：朝太陽的方向 380 公尺處放兩張加亮混合的貼圖（內層小亮金、外層大暖橘），轉向太陽時像有光芒，不用後處理
  function sunGlow(W, scene) {
    let sun = null; scene.traverse((o) => { if (o.isDirectionalLight) sun = o; });
    if (!sun) return;
    const tx = glowTex(), mk = (c, sc, op) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: tx, color: c, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, fog: false })); sp.scale.set(sc, sc, 1); scene.add(sp); return sp; };
    const a = mk(0xfff2cc, 70, 0.95), b = mk(0xff6a2b, 340, 0.45), d = new T.Vector3();
    (function loop() { d.copy(sun.position).sub(sun.target.position).normalize(); a.position.copy(W.camera.position).addScaledVector(d, 380); b.position.copy(a.position); requestAnimationFrame(loop); })();
  }
  // 步道路燈：沿全部步道約每 55 公尺一座。桿子、燈頭、地上的光斑各用一次繪製（實例化），不用真的點光源
  function lamps(W, scene) {
    const pts = [], GAP = 55;
    W.map.paths.forEach((pa) => {
      const q = pa.p; if (!q || q.length < 2) return; let acc = GAP * 0.5;
      for (let i = 1; i < q.length; i++) {
        const [x0, z0] = q[i - 1], [x1, z1] = q[i], L = Math.hypot(x1 - x0, z1 - z0); if (!L) continue;
        for (; acc < L; acc += GAP) {
          const nx = -(z1 - z0) / L * 2.6, nz = (x1 - x0) / L * 2.6, k = acc / L, x = x0 + (x1 - x0) * k + nx, z = z0 + (z1 - z0) * k + nz;
          if (!W.world.blocked(x, z) && W.world.typeAt(x, z) !== W.world.WATER && pts.every((p) => Math.hypot(p[0] - x, p[1] - z) > 30)) pts.push([x, z]);
        }
        acc -= L;
      }
    });
    if (!pts.length) return;
    const n = pts.length, m4 = new T.Matrix4();
    const pole = new T.InstancedMesh(new T.CylinderGeometry(0.07, 0.1, 4.4, 6), new T.MeshLambertMaterial({ color: "#2a2a33" }), n);
    const head = new T.InstancedMesh(new T.SphereGeometry(0.3, 8, 6), new T.MeshBasicMaterial({ color: "#ffd27a", fog: false }), n);
    const pool = new T.InstancedMesh(new T.CircleGeometry(5.5, 20), new T.MeshBasicMaterial({ map: glowTex(), color: 0xffa640, transparent: true, opacity: 0.4, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n);
    pts.forEach(([x, z], i) => {
      const y = W.world.heightAt(x, z);
      m4.makeTranslation(x, y + 2.2, z); pole.setMatrixAt(i, m4);
      m4.makeTranslation(x, y + 4.5, z); head.setMatrixAt(i, m4);
      m4.makeRotationX(-Math.PI / 2).setPosition(x, y + 0.3, z); pool.setMatrixAt(i, m4);
    });
    [pole, head, pool].forEach((o) => { o.frustumCulled = false; scene.add(o); });
  }
  // 場景雜物：沿全部步道擺長座位、垃圾桶、灌木、花叢，讓園區看起來有人在用、不再空空的。
  // 全部是實例化繪製（長座位 2、垃圾桶 1、灌木 1、花 1），只放在草地上、不放在步道與水邊，不影響走路（沒有碰撞）
  function props(W, scene) {
    let seed = 20261201; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; // 固定亂數，每次進來擺的位置一樣
    const world = W.world, grass = (x, z) => world.typeAt(x, z) === 1 && !world.blocked(x, z);
    const bench = [], bin = [], bush = [], flower = [];
    W.map.paths.forEach((pa) => {
      const q = pa.p; if (!q || q.length < 2) return;
      let aB = rnd() * 30, aT = rnd() * 40, aH = rnd() * 12, side = rnd() < 0.5 ? 1 : -1;
      for (let i = 1; i < q.length; i++) {
        const [x0, z0] = q[i - 1], [x1, z1] = q[i], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.5) continue;
        const tx = (x1 - x0) / L, tz = (z1 - z0) / L, nx = -tz, nz = tx;
        const at = (a, off) => { const k = a / L; return [x0 + (x1 - x0) * k + nx * off * side, z0 + (z1 - z0) * k + nz * off * side, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k]; };
        for (; aB < L; aB += 70) { const [x, z, px, pz] = at(aB, 3.2); if (grass(x, z)) bench.push([x, z, Math.atan2(px - x, pz - z)]); side = -side; }
        for (; aT < L; aT += 58) { const [x, z] = at(aT, 2.9); if (grass(x, z)) bin.push([x, z]); side = -side; }
        for (; aH < L; aH += 14 + rnd() * 10) {
          const off = 3.6 + rnd() * 2.4, [x, z] = at(aH, off); side = -side;
          if (!grass(x, z)) continue;
          bush.push([x, z, 0.9 + rnd() * 0.9, 0.7 + rnd() * 0.5, rnd()]);
          if (rnd() < 0.35) for (let f = 0; f < 4; f++) flower.push([x + (rnd() - 0.5) * 2.4, z + (rnd() - 0.5) * 2.4, rnd()]);
        }
        aB -= L; aT -= L; aH -= L;
      }
    });
    const T2 = THREE, m4 = new T2.Matrix4(), q4 = new T2.Quaternion(), e4 = new T2.Euler(), v3 = new T2.Vector3(), s3 = new T2.Vector3(), col = new T2.Color();
    const make = (geo, color, list, place, tint) => {
      if (!list.length) return null;
      const mesh = new T2.InstancedMesh(geo, new T2.MeshLambertMaterial({ color: color, flatShading: true }), list.length);
      list.forEach((it, i) => { place(it, i); mesh.setMatrixAt(i, m4); if (tint) { tint(it, col); mesh.setColorAt(i, col); } });
      mesh.frustumCulled = false; mesh.castShadow = false; scene.add(mesh); return mesh;
    };
    const put = (x, y, z, ry, sx, sy, sz) => { e4.set(0, ry, 0); q4.setFromEuler(e4); m4.compose(v3.set(x, y, z), q4, s3.set(sx, sy, sz)); };
    // 長座位：座面加靠背，面向步道
    make(new T2.BoxGeometry(1.9, 0.14, 0.62), "#8a5a34", bench, (b) => put(b[0], world.heightAt(b[0], b[1]) + 0.5, b[1], b[2], 1, 1, 1));
    make(new T2.BoxGeometry(1.9, 0.5, 0.08), "#6e4627", bench, (b) => { put(b[0] - Math.sin(b[2]) * 0.28, world.heightAt(b[0], b[1]) + 0.8, b[1] - Math.cos(b[2]) * 0.28, b[2], 1, 1, 1); });
    make(new T2.BoxGeometry(0.9, 0.5, 0.3), "#3b3b46", bench, (b) => { put(b[0], world.heightAt(b[0], b[1]) + 0.25, b[1], b[2], 1, 1, 1); }); // 深色底座
    // 垃圾桶
    make(new T2.CylinderGeometry(0.3, 0.26, 0.85, 8), "#2f5d4a", bin, (b) => put(b[0], world.heightAt(b[0], b[1]) + 0.42, b[1], 0, 1, 1, 1));
    // 灌木：大小與綠色深淺都不一樣
    make(new T2.IcosahedronGeometry(1, 0), "#ffffff", bush, (b) => put(b[0], world.heightAt(b[0], b[1]) + 0.5 * b[3], b[1], b[4] * 6.28, b[2], b[3], b[2]), (b, c) => c.setHSL(0.27 + b[4] * 0.06, 0.45, 0.22 + b[4] * 0.12));
    // 花：粉、黃、白、橘小圓球，散在灌木旁
    const FL = ["#ff7aa8", "#ffd84a", "#ffffff", "#ff9a4a"];
    make(new T2.IcosahedronGeometry(0.22, 0), "#ffffff", flower, (f) => put(f[0], world.heightAt(f[0], f[1]) + 0.3, f[1], 0, 1, 1, 1), (f, c) => c.set(FL[Math.floor(f[2] * 4) % 4]));
    W.props = { bench: bench.length, bin: bin.length, bush: bush.length, flower: flower.length };
  }
  async function start(W) {
    const r = W.renderer;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    const [grass, wall] = await Promise.all([load("/img/gta/tex-grass.webp?v=1"), load("/img/gta/tex-wall.webp?v=1")]);
    const scene = W.world.terrain.parent;
    if (grass) addDetail(W.world.terrain.material, grass, 7, 1, 0.8, 1.14, true); // 草地亮度夾在 0.8～1.14：保留質感但不再有大片死黑
    if (wall) scene.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshLambertMaterial && o.material.vertexColors && o !== W.world.terrain) addDetail(o.material, wall, 4, 1.2); });
    // 黃昏補光：冷紫天光加暖綠地光（冷暖互補），陰影不死黑
    if (W.sky && W.sky.kind === "dusk") scene.traverse((o) => { if (o.isHemisphereLight) { o.color.set(0xd5c8ea); o.groundColor.set(0x7f8f5c); o.intensity = 1.12; } });
    { // 外圍地面：地圖範圍外鋪一片低處的草地色，空照或站在邊緣時外面不會是空白；跟著鏡頭走，受霧影響
      const e = W.world.extent; let lo = 1e9;
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) lo = Math.min(lo, W.world.heightAt(e.X0 + (e.X1 - e.X0) * i / 12, e.Z0 + (e.Z1 - e.Z0) * j / 12));
      const g = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.MeshBasicMaterial({ color: "#5b7a45" }));
      g.rotation.x = -Math.PI / 2; g.position.y = lo - 2; g.renderOrder = -2; scene.add(g);
      (function follow() { g.position.x = W.camera.position.x; g.position.z = W.camera.position.z; requestAnimationFrame(follow); })();
    }
    rimAndGlow(W, scene);
    props(W, scene);
    if (W.sky && W.sky.kind === "dusk") { lamps(W, scene); sunGlow(W, scene); }
    // 片頭字幕
    const ti = document.createElement("div"); ti.className = "gz-title"; ti.innerHTML = "<small>臺北市立動物園</small><b>野生探險</b>"; document.body.appendChild(ti);
    setTimeout(() => ti.classList.add("out"), 3200); setTimeout(() => ti.remove(), 4200);
    // 撿到明信片或任務完成：橫幅
    let last = W.hunt.foundCount(); const t0 = W.hunt.foundCount();
    setInterval(() => {
      const n = W.hunt.foundCount();
      if (n > last) { banner(n >= W.hunt.total ? "全部收集完成" : "收集完成", "明信片 " + n + " / " + W.hunt.total); last = n; }
    }, 400);
    document.body.classList.add("gz-ready");
  }
})();
