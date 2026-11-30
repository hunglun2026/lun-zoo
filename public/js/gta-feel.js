/* 野生探險版（/gtazoo）的手感：聲音（滑板滾動聲隨速度變高、落地聲、腳步聲）、揚塵、落地鏡頭微動。只有 gtazoo.html 載入。
   聲音全部用 Web Audio 現場合成，不下載任何音檔，跟著頁首的音效開關（Fx.isOn）；第一次碰畫面才開始，符合 iOS 規定。
   揚塵是 48 顆加亮混合的小點（一次繪製），落地時鏡頭只微微動幾公分，偏好減少動態的人不微動。 */
(function () {
  "use strict";
  const T = THREE;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk && __walk.ride) { clearInterval(wait); try { start(window.__walk); } catch (e) { console.error("gta-feel", e); } } }, 200);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function start(W) {
    const P = W.player, ride = W.ride, world = W.world, camera = W.camera, scene = world.terrain.parent;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const soundOn = () => { try { return typeof Fx === "undefined" || !Fx.isOn || Fx.isOn(); } catch (e) { return true; } };

    // ---------- 聲音 ----------
    let ctx = null, noise = null, roll = null;
    function audio() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try {
        ctx = new AC(); const n = ctx.sampleRate * 2; noise = ctx.createBuffer(1, n, ctx.sampleRate); const d = noise.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 0.9; const g = ctx.createGain(); g.gain.value = 0;
        src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(); roll = { f, g };
      } catch (e) { ctx = null; }
      return ctx;
    }
    ["pointerdown", "keydown", "touchend"].forEach((ev) => addEventListener(ev, () => { const c = audio(); if (c && c.state === "suspended") c.resume(); }, { capture: true, passive: true }));
    function tick(freq, len, vol, type) { // 短促的一聲：腳步、落地
      const c = ctx; if (!c || !soundOn()) return;
      const o = c.createBufferSource(); o.buffer = noise; const f = c.createBiquadFilter(); f.type = type || "lowpass"; f.frequency.value = freq; const g = c.createGain(); const t = c.currentTime;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(f); f.connect(g); g.connect(c.destination); o.start(t, Math.random()); o.stop(t + len + 0.02);
    }
    function thud(power) {
      const c = ctx; if (!c || !soundOn()) return;
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = "sine"; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
      g.gain.setValueAtTime(0.28 * power, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.2);
      tick(1400, 0.09, 0.12 * power, "lowpass");
    }

    // ---------- 揚塵 ----------
    const N = 48, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N);
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(pos, 3)); geo.setAttribute("color", new T.BufferAttribute(col, 3));
    const dc = document.createElement("canvas"); dc.width = dc.height = 32; { const g = dc.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
    const pts = new T.Points(geo, new T.PointsMaterial({ size: 1.6, map: new T.CanvasTexture(dc), vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    pts.frustumCulled = false; scene.add(pts);
    let cur = 0;
    function puff(x, y, z, n, spread, up, boost) {
      for (let k = 0; k < n; k++) {
        const i = cur; cur = (cur + 1) % N;
        pos[i * 3] = x + (Math.random() - 0.5) * 0.6; pos[i * 3 + 1] = y + 0.15; pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.6;
        vel[i * 3] = (Math.random() - 0.5) * spread; vel[i * 3 + 1] = up * (0.5 + Math.random() * 0.5); vel[i * 3 + 2] = (Math.random() - 0.5) * spread; life[i] = 0.5 + Math.random() * 0.5 * boost;
      }
    }

    // ---------- 每一格 ----------
    let wasAir = false, airMax = 0, stepT = 0, shake = 0, t = 0;
    const orig = P.update;
    P.update = function (dt) {
      orig.call(P, dt);
      dt = Math.min(dt, 0.05); t += dt;
      const spd = Math.hypot(P.vx, P.vz), air = P.jy > 0.05, ground = !air, on = !!ride.board.on;
      // 滑板滾動聲：速度越快越高越大，跳起來就安靜
      if (roll && ctx) {
        const sp = Math.abs(ride.board.speed || 0), target = on && ground && sp > 2 && soundOn() ? Math.min(0.15, (sp / 36) * 0.15) : 0;
        roll.g.gain.setTargetAtTime(target, ctx.currentTime, 0.08); roll.f.frequency.setTargetAtTime(260 + sp * 48, ctx.currentTime, 0.08);
      }
      // 腳步聲：走路與跑步，不在滑板上
      if (!on && ground && P.moving && !P.paused) { stepT -= dt; if (stepT <= 0) { stepT = 0.46 - clamp(spd / 24, 0, 1) * 0.22; tick(spd > 16 ? 1100 : 800, 0.07, spd > 16 ? 0.09 : 0.06); if (spd > 16) puff(P.x, P.y, P.z, 1, 1.2, 0.8, 0.6); } }
      // 滑板揚塵：速度快時從腳下往後噴
      if (on && ground && spd > 14 && !calm && Math.random() < dt * 14) puff(P.x - Math.sin(P.heading) * 0.8, P.y, P.z + Math.cos(P.heading) * 0.8, 1, 1.6, 0.9, 0.8);
      // 落地：空中越久越重，有聲音、揚塵、鏡頭微動
      if (air) { airMax = Math.max(airMax, P.jy); wasAir = true; }
      else if (wasAir) { wasAir = false; const power = clamp(airMax / 1.6, 0.3, 1.2); airMax = 0; thud(power); puff(P.x, P.y, P.z, Math.round(10 * power), 3.2, 1.6, 1); if (!calm) shake = 0.12 * power; }
      // 揚塵粒子更新：往上飄、變慢、淡出（加亮混合，顏色乘生命值就是淡出）
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
        life[i] -= dt; const k = Math.max(0, life[i]);
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; vel[i * 3] *= 0.94; vel[i * 3 + 2] *= 0.94; vel[i * 3 + 1] *= 0.96;
        col[i * 3] = 0.62 * k; col[i * 3 + 1] = 0.52 * k; col[i * 3 + 2] = 0.38 * k;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      if (shake > 0.002) { camera.position.y += Math.sin(t * 70) * shake; shake *= 0.86; }
    };
    W.feel = { puff, thud, tick, audio: () => !!ctx }; // 自動測試與除錯用
  }
})();
