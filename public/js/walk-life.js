/* 3D 散步的「活的氣氛」：天上飛的鳥、地上飛舞的蝴蝶、黃昏的螢火蟲、入口廣場的氣球，
   還有輕輕的環境鳥鳴與雨聲（跟著頁首音效開關，預設很小聲）。
   全部用 InstancedMesh 或 Points，幾十隻也只有幾次繪製；偏好「減少動態」的人不放會飛的東西。
   晴天白天有鳥與蝴蝶，黃昏有螢火蟲和蟲鳴，下雨天鳥和蝴蝶躲起來、改放雨聲。
   WalkLife.create(scene, world, player, opts{lite, coarse, calm, kind, anchor:[x,z]}) 回 { update(dt, t) } */
window.WalkLife = (function () {
  "use strict";
  const T = THREE;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrap = (a) => { while (a > Math.PI) a -= 6.283; while (a < -Math.PI) a += 6.283; return a; };

  function create(scene, world, player, opts) {
    const kind = opts.kind || "day", calm = !!opts.calm;
    const day = kind === "morning" || kind === "day" || kind === "after";
    const dusk = kind === "dusk", rain = kind === "rain";
    const nBird = opts.lite ? 4 : opts.coarse ? 8 : 14;
    const nButter = opts.lite ? 8 : opts.coarse ? 14 : 24;
    const nFly = opts.lite ? 24 : opts.coarse ? 40 : 70;
    const parts = []; // 每一格要更新的函式

    // ---- 小工具：一隻有兩片翅膀的東西（InstancedMesh 兩個，左右翅各一）----
    function winged(n, wingGeoR, wingGeoL, colors, body) {
      const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, flatShading: true });
      const R = new T.InstancedMesh(wingGeoR, mat, n), L = new T.InstancedMesh(wingGeoL, mat, n);
      const col = new T.Color();
      for (let i = 0; i < n; i++) { col.set(colors[i % colors.length]); R.setColorAt(i, col); L.setColorAt(i, col); }
      [R, L].forEach((m) => { m.frustumCulled = false; scene.add(m); });
      let B = null;
      if (body) { B = new T.InstancedMesh(body, new T.MeshLambertMaterial({ color: 0x4a3b30 }), n); B.frustumCulled = false; scene.add(B); }
      const root = new T.Object3D(), wr = new T.Object3D(), wl = new T.Object3D(); root.add(wr, wl);
      return {
        R, L, B, visible(v) { R.visible = L.visible = v; if (B) B.visible = v; },
        set(i, x, y, z, yaw, flap, scale) {
          root.position.set(x, y, z); root.rotation.set(0, yaw, 0); root.scale.setScalar(scale || 1);
          wr.rotation.z = -flap; wl.rotation.z = flap; root.updateMatrixWorld(true);
          R.setMatrixAt(i, wr.matrixWorld); L.setMatrixAt(i, wl.matrixWorld); if (B) B.setMatrixAt(i, root.matrixWorld);
        },
        done() { R.instanceMatrix.needsUpdate = L.instanceMatrix.needsUpdate = true; if (B) B.instanceMatrix.needsUpdate = true; },
      };
    }

    // ---- 天上的鳥：繞著玩家附近的大圈子慢慢盤旋 ----
    if (!calm && day) {
      const wg = new T.BoxGeometry(0.62, 0.04, 0.26); wg.translate(0.31, 0, 0);
      const wgL = new T.BoxGeometry(0.62, 0.04, 0.26); wgL.translate(-0.31, 0, 0);
      const bg = new T.BoxGeometry(0.2, 0.18, 0.5);
      const w = winged(nBird, wg, wgL, ["#f4f1ea", "#9fb4c8", "#e6d9c2", "#5c6f86", "#f4f1ea"], bg);
      const birds = Array.from({ length: nBird }, () => ({ a: rnd(0, 6.28), r: rnd(18, 48), w: rnd(0.18, 0.42) * (Math.random() < 0.5 ? 1 : -1), h: rnd(15, 30), ph: rnd(0, 6), ox: rnd(-40, 40), oz: rnd(-40, 40), s: rnd(0.9, 1.5) }));
      let cx = player.x, cz = player.z;
      parts.push((dt, t) => {
        cx += (player.x - cx) * Math.min(1, dt * 0.35); cz += (player.z - cz) * Math.min(1, dt * 0.35); // 圈子慢慢跟著玩家
        birds.forEach((b, i) => {
          b.a += b.w * dt;
          const x = cx + b.ox + Math.cos(b.a) * b.r, z = cz + b.oz + Math.sin(b.a) * b.r;
          const y = world.heightAt(x, z) + b.h + Math.sin(t * 0.7 + b.ph) * 1.6;
          const yaw = Math.atan2(-Math.sin(b.a) * b.w, Math.cos(b.a) * b.w) * 1 + (b.w > 0 ? 0 : 0);
          w.set(i, x, y, z, Math.atan2(Math.cos(b.a + (b.w > 0 ? 1.5708 : -1.5708)), -Math.sin(b.a + (b.w > 0 ? 1.5708 : -1.5708))) + Math.PI, Math.sin(t * 7 + b.ph) * 0.65 + (Math.sin(t * 0.4 + b.ph) > 0.6 ? 0.3 : 0), b.s);
        });
        w.done();
      });
    }

    // ---- 地上的蝴蝶：在玩家附近飄來飄去，離太遠就重新出現在附近 ----
    if (!calm && day) {
      const wg = new T.PlaneGeometry(0.3, 0.22); wg.rotateX(-Math.PI / 2); wg.translate(0.16, 0, 0);
      const wgL = new T.PlaneGeometry(0.3, 0.22); wgL.rotateX(-Math.PI / 2); wgL.translate(-0.16, 0, 0);
      const w = winged(nButter, wg, wgL, ["#f6c344", "#f58fb0", "#ffffff", "#7fc8f0", "#ff9a3d", "#b79cf0"], null);
      const seat = (b) => { const a = rnd(0, 6.28), r = rnd(5, 22); b.x = player.x + Math.cos(a) * r; b.z = player.z + Math.sin(a) * r; b.h = rnd(0.7, 2.3); };
      const bf = Array.from({ length: nButter }, () => { const b = { yaw: rnd(0, 6.28), turn: 0, tt: 0, ph: rnd(0, 6), sp: rnd(0.8, 1.6) }; seat(b); return b; });
      parts.push((dt, t) => {
        bf.forEach((b, i) => {
          b.tt -= dt; if (b.tt <= 0) { b.turn = rnd(-2.2, 2.2); b.tt = rnd(0.4, 1.4); }
          b.yaw += b.turn * dt; b.x += Math.sin(b.yaw) * b.sp * dt; b.z += Math.cos(b.yaw) * b.sp * dt;
          if (Math.hypot(b.x - player.x, b.z - player.z) > 30) seat(b);
          w.set(i, b.x, world.heightAt(b.x, b.z) + b.h + Math.sin(t * 2 + b.ph) * 0.25, b.z, b.yaw, 0.15 + Math.abs(Math.sin(t * 14 + b.ph)) * 1.05, 1);
        });
        w.done();
      });
    }

    // ---- 黃昏的螢火蟲：慢慢飄、會一閃一閃 ----
    if (!calm && dusk) {
      const N = nFly, pos = new Float32Array(N * 3), ph = [];
      const seat = (i) => { const a = rnd(0, 6.28), r = rnd(3, 30); pos[i * 3] = player.x + Math.cos(a) * r; pos[i * 3 + 2] = player.z + Math.sin(a) * r; pos[i * 3 + 1] = world.heightAt(pos[i * 3], pos[i * 3 + 2]) + rnd(0.5, 3); };
      for (let i = 0; i < N; i++) { seat(i); ph.push(rnd(0, 6)); }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3));
      const dot = document.createElement("canvas"); dot.width = dot.height = 32; { const g2 = dot.getContext("2d"), gr = g2.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,230,1)"); gr.addColorStop(0.35, "rgba(255,235,120,.55)"); gr.addColorStop(1, "rgba(255,220,80,0)"); g2.fillStyle = gr; g2.fillRect(0, 0, 32, 32); }
      const m = new T.PointsMaterial({ map: new T.CanvasTexture(dot), alphaTest: 0.01, color: 0xfff08a, size: 0.9, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false, fog: false });
      const pts = new T.Points(g, m); pts.frustumCulled = false; scene.add(pts);
      parts.push((dt, t) => {
        for (let i = 0; i < N; i++) {
          pos[i * 3] += Math.sin(t * 0.6 + ph[i]) * 0.5 * dt; pos[i * 3 + 2] += Math.cos(t * 0.5 + ph[i] * 1.3) * 0.5 * dt; pos[i * 3 + 1] += Math.sin(t * 0.9 + ph[i]) * 0.25 * dt;
          if (Math.hypot(pos[i * 3] - player.x, pos[i * 3 + 2] - player.z) > 34) seat(i);
        }
        g.attributes.position.needsUpdate = true;
        m.opacity = 0.55 + Math.abs(Math.sin(t * 1.7)) * 0.45; m.size = 0.34 + Math.abs(Math.sin(t * 2.3)) * 0.18; // 整群一起慢慢明暗
      });
    }

    // ---- 入口氣球：兩簇飄在大門前面，輕輕搖 ----
    if (!calm && opts.anchor) {
      const [ax, az] = opts.anchor, cols = ["#e8573a", "#f2c94c", "#4aa3df", "#6cc26a", "#e0568a", "#8e6fd0"];
      const geo = new T.IcosahedronGeometry(0.62, 1); geo.scale(1, 1.25, 1);
      const clusters = [[ax - 7, az - 11.5], [ax - 7, az + 11.5]].map(([x, z], c) => {
        const n = 6, base = world.heightAt(x, z), meshes = [];
        for (let i = 0; i < n; i++) { const m = new T.Mesh(geo, new T.MeshLambertMaterial({ color: cols[(i + c * 2) % cols.length], flatShading: true })); m.castShadow = false; scene.add(m); meshes.push(m); }
        const lg = new T.BufferGeometry(); lg.setAttribute("position", new T.BufferAttribute(new Float32Array(n * 6), 3));
        const lines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0xfaf6ee })); lines.frustumCulled = false; scene.add(lines);
        return { x, z, base, n, meshes, lines, lp: lg.attributes.position };
      });
      parts.push((dt, t) => {
        clusters.forEach((c, ci) => {
          for (let i = 0; i < c.n; i++) {
            const a = i * 1.05 + ci, r = 0.5 + (i % 3) * 0.35, bx = c.x + Math.cos(a) * r + Math.sin(t * 0.8 + i) * 0.25, bz = c.z + Math.sin(a) * r + Math.cos(t * 0.7 + i) * 0.25;
            const by = c.base + 4.3 + (i % 3) * 0.9 + Math.sin(t * 1.3 + i * 1.7) * 0.18;
            c.meshes[i].position.set(bx, by, bz);
            c.lp.setXYZ(i * 2, c.x, c.base + 0.4, c.z); c.lp.setXYZ(i * 2 + 1, bx, by - 0.78, bz);
          }
          c.lp.needsUpdate = true;
        });
      });
    }

    // ---- 環境聲：輕輕的鳥鳴、蟲鳴與雨聲（用 Web Audio 現場合成，不用音檔；跟著頁首音效開關）----
    let ac = null, noise = null, next = 3;
    const fxOn = () => !!(window.Fx && Fx.isOn && Fx.isOn());
    const wake = () => {
      if (ac) { if (ac.state === "suspended") ac.resume(); return; }
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; }
    };
    ["pointerdown", "keydown", "touchstart"].forEach((n) => addEventListener(n, wake, { once: false, passive: true }));
    function chirp() {
      const t0 = ac.currentTime, base = rnd(2300, 3900), n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const o = ac.createOscillator(), g = ac.createGain(), s = t0 + i * 0.13; o.type = "sine";
        o.frequency.setValueAtTime(base * (1 + i * 0.04), s); o.frequency.exponentialRampToValueAtTime(base * 1.28, s + 0.09);
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.028, s + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.1);
        o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + 0.12);
      }
    }
    function cricket() {
      const t0 = ac.currentTime;
      for (let i = 0; i < 5; i++) {
        const o = ac.createOscillator(), g = ac.createGain(), s = t0 + i * 0.07; o.type = "sine"; o.frequency.value = 4300;
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.012, s + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.055);
        o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + 0.06);
      }
    }
    function startRain() {
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 3200; f.Q.value = 0.4;
      const g = ac.createGain(); g.gain.value = 0.035;
      src.connect(f); f.connect(g); g.connect(ac.destination); src.start(); noise = { src, g };
    }
    parts.push((dt) => {
      if (!ac || ac.state !== "running") return;
      const on = fxOn();
      if (rain) { if (!noise) startRain(); noise.g.gain.value = on ? 0.035 : 0; return; }
      if (!on) return;
      next -= dt;
      if (next <= 0) { next = rnd(2.5, 8); if (dusk) cricket(); else if (day) chirp(); }
    });

    return { update(dt, t) { for (const p of parts) p(dt, t); } };
  }
  return { create };
})();
