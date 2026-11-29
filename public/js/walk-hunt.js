/* 3D 散步的兩個小遊戲，讓「逛」變成「找」：
   ⭐ 星星尋寶：沿著步道飄著金色星星，走過去就撿到，連續撿到音調會越來越高（每天重新撒一次）。
   🔎 捉迷藏明信片：每個館區躲著一張寫實風動物明信片（Gemini 生成的示意圖），走到旁邊就找到，收進明信片簿，永久記住。
   WalkHunt.create(scene, world, player, map, entries, zoneInfo, opts{lite, calm, say}) 回
   { update(dt, t), starsToday(), foundCount(), foundToday(), total, albumHtml(), fixImgs(el), onChange(cb) }
   紀錄：localStorage zoo-walk-hunt（貼紙，永久）、zoo-walk-stars（星星，隔天重來）。 */
window.WalkHunt = (function () {
  "use strict";
  const T = THREE;
  const KEY = "zoo-walk-hunt", SKEY = "zoo-walk-stars";
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const IMG = (k) => "/img/walk/card-" + k + ".webp?v=1";

  function create(scene, world, player, map, entries, zoneInfo, opts) {
    opts = opts || {};
    const say = opts.say || (() => {}), calm = !!opts.calm;
    const cbs = []; const changed = () => cbs.forEach((f) => f());
    let found = {}, sd = { day: today(), got: [] };
    try { found = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { /* 無痕模式 */ }
    try { const s = JSON.parse(localStorage.getItem(SKEY) || "null"); if (s && s.day === sd.day) sd = s; } catch (e) { /* 忽略 */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(found)); localStorage.setItem(SKEY, JSON.stringify(sd)); } catch (e) { /* 忽略 */ } };
    const keys = map.zoneOrder.filter((k) => zoneInfo[k]);

    // ---- 小聲音：撿星星的叮、找到明信片的小旋律；跟著頁首音效開關 ----
    let ac = null;
    const wake = () => { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } } else if (ac.state === "suspended") ac.resume(); };
    ["pointerdown", "keydown", "touchstart"].forEach((n) => addEventListener(n, wake, { passive: true }));
    const tone = (f, d, at, vol) => {
      if (!ac || ac.state !== "running" || !(window.Fx && Fx.isOn && Fx.isOn())) return;
      const t0 = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.07, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + d + 0.02);
    };

    // ---- 捉迷藏貼紙 ----
    const crit = [];
    const loader = new T.TextureLoader();
    keys.forEach((k) => {
      const zm = map.zones[k], slots = (zm.slots || []).filter((s) => entries.every((e) => Math.hypot(e.x - s[0], e.z - s[1]) > 7));
      const s = slots.length ? slots[hash(k) % slots.length] : zm.c, x = s[0], z = s[1], y = world.heightAt(x, z);
      const tex = loader.load(IMG(k), undefined, undefined, () => { /* 圖還沒放上去就用 emoji 代替 */
        const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); g.font = "96px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(zoneInfo[k].ico, 64, 70);
        const t2 = new T.CanvasTexture(c); t2.colorSpace = T.SRGBColorSpace; sp.material.map = t2; sp.material.needsUpdate = true;
      });
      tex.colorSpace = T.SRGBColorSpace;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
      sp.scale.set(3.2, 3.2, 1); const fr = new T.Sprite(new T.SpriteMaterial({ color: 0xffffff, depthWrite: false, fog: false })); fr.scale.set(1.12, 1.12, 1); fr.renderOrder = -1; sp.add(fr); fr.position.set(0, 0, 0); sp.position.set(x, y + 2.7, z);
      const ring = new T.Mesh(new T.RingGeometry(1.5, 2.1, 28), new T.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.12, z);
      const glow = new T.Mesh(new T.CylinderGeometry(0.7, 0.7, 9, 12, 1, true), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false, fog: false }));
      glow.position.set(x, y + 4.5, z);
      const on = !found[k]; sp.visible = ring.visible = glow.visible = on;
      scene.add(sp, ring, glow);
      crit.push({ k, x, z, y, sp, ring, glow, told: false });
    });

    // ---- 找到明信片的小卡 ----
    const card = document.createElement("div"); card.className = "w-found"; card.hidden = true; card.setAttribute("role", "status"); document.body.appendChild(card);
    let cardT = 0;
    function showCard(c) {
      const zi = zoneInfo[c.k], n = Object.keys(found).length;
      card.innerHTML = '<img class="stk" alt="" src="' + IMG(c.k) + '"><div><b class="zy">找到明信片了！</b><span class="zy">躲在「' + zi.name + "」的小動物，已收進明信片簿 " + n + " / " + keys.length + (n >= keys.length ? "，全部找到了！" : "") + "</span></div>";
      fixImgs(card); card.hidden = false; card.classList.remove("out"); cardT = n >= keys.length ? 6.5 : 4.4;
    }
    function collect(c) {
      found[c.k] = Date.now(); sd.won = (sd.won || 0) + 1; sd.stk = (sd.stk || 0) + 1; save();
      c.sp.visible = c.ring.visible = c.glow.visible = false;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, i * 0.09, 0.08));
      if (window.Fx && Fx.isOn && Fx.isOn()) Fx.confetti();
      showCard(c); changed();
    }

    // ---- 星星：沿步道每隔一段距離飄一顆 ----
    const star = new T.Shape(), PTS = 10;
    for (let i = 0; i < PTS; i++) { const a = (i / PTS) * 6.283 - 1.5708, r = i % 2 ? 0.26 : 0.6; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const sg = new T.ExtrudeGeometry(star, { depth: 0.16, bevelEnabled: false }); sg.translate(0, 0, -0.08);
    const spots = [], r2 = rng(20261129 + hash("stars") % 1000);
    const want = opts.lite ? 70 : 130;
    const cand = [];
    map.paths.forEach((p) => {
      if (p.k === "steps") return;
      let acc = r2() * 14;
      for (let i = 1; i < p.p.length; i++) {
        const [ax, az] = p.p[i - 1], [bx, bz] = p.p[i], len = Math.hypot(bx - ax, bz - az);
        for (let d = 14 - acc; d < len; d += 24) { const t = d / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (world.typeAt(x, z) === world.PATH && !world.blocked(x, z)) cand.push([x, z]); acc = 0; }
        acc = (acc + len) % 24;
      }
    });
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(r2() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    cand.slice(0, want).forEach((c) => { if (spots.every((s) => Math.hypot(s[0] - c[0], s[1] - c[1]) > 12)) spots.push(c); });
    const N = spots.length, gotSet = new Set(sd.got);
    const im = new T.InstancedMesh(sg, new T.MeshBasicMaterial({ color: 0xffd23f }), Math.max(1, N));
    im.frustumCulled = false; scene.add(im);
    const d = new T.Object3D(), ZERO = new T.Matrix4().makeScale(0, 0, 0);
    spots.forEach((s) => { s[2] = world.heightAt(s[0], s[1]) + 1.5; });
    let combo = 0, comboT = 0;

    // ---- 每一格 ----
    let lastZone = 0, tick = 0; const zoneTold = {};
    function update(dt, t) {
      if (cardT > 0) { cardT -= dt; if (cardT < 0.6) card.classList.add("out"); if (cardT <= 0) card.hidden = true; }
      comboT -= dt; if (comboT <= 0) combo = 0;
      if (!player.paused && !calm) { /* 星星轉啊轉 */ }
      for (let i = 0; i < N; i++) {
        if (gotSet.has(i)) { im.setMatrixAt(i, ZERO); continue; }
        const s = spots[i], dx = s[0] - player.x, dz = s[1] - player.z, d2 = dx * dx + dz * dz;
        if (d2 > 4900) { im.setMatrixAt(i, ZERO); continue; }
        if (d2 < 7.5 && !player.paused) { // 撿到了
          gotSet.add(i); sd.got = Array.from(gotSet); combo++; comboT = 2.5; save();
          tone(660 * Math.pow(1.0595, Math.min(combo, 12) * 2), 0.16, 0, 0.06);
          if (combo === 6) say("⭐ 連續撿到 " + combo + " 顆！");
          changed(); im.setMatrixAt(i, ZERO); continue;
        }
        d.position.set(s[0], s[2] + (calm ? 0 : Math.sin(t * 2 + i) * 0.22), s[1]);
        d.rotation.set(0, calm ? 0 : t * 1.8 + i, 0); d.scale.setScalar(1 + (d2 < 400 ? 0.2 : 0)); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;

      // 明信片：靠近找到；進館區提醒一次；快到了再提醒一次
      tick -= dt;
      crit.forEach((c, i) => {
        if (found[c.k]) return;
        const dd = Math.hypot(c.x - player.x, c.z - player.z);
        c.sp.position.y = c.y + 2.7 + (calm ? 0 : Math.sin(t * 2.2 + i) * 0.28);
        c.ring.scale.setScalar(1 + (calm ? 0 : Math.sin(t * 3 + i) * 0.08));
        if (dd < 3.8 && !player.paused) collect(c);
        else if (dd < 32 && !c.told && !player.paused) { c.told = true; say("✨ 好像有東西在閃，明信片就在附近！"); }
      });
      if (tick <= 0 && !player.paused) {
        tick = 0.5;
        const zi = world.zoneIdxAt(player.x, player.z);
        if (zi && zi !== lastZone) { lastZone = zi; const k = map.zoneOrder[zi - 1]; if (k && !found[k] && !zoneTold[k] && crit.some((c) => c.k === k)) { zoneTold[k] = 1; say("🔎 這個館區躲著一張動物明信片，找找看！"); } }
      }
    }

    function fixImgs(el) { // 圖還沒放上去或載入失敗：換成 emoji
      el.querySelectorAll("img.stk").forEach((im) => { im.onerror = () => { const b = document.createElement("b"); b.className = "stk-emo"; b.textContent = im.dataset.ico || "🐾"; im.replaceWith(b); }; });
    }
    function albumHtml() {
      const n = Object.keys(found).length;
      return '<h3 style="margin:16px 0 4px">🔎 動物明信片簿 <small class="zy">' + n + " / " + keys.length + '</small></h3><p class="zy" style="margin:0 0 6px">每個館區都躲著一張明信片，走到旁邊就找到了。</p><div class="w-album">' +
        keys.map((k) => found[k]
          ? '<div class="w-stk"><img class="stk" data-ico="' + zoneInfo[k].ico + '" alt="" src="' + IMG(k) + '"><span class="zy">' + zoneInfo[k].name + "</span></div>"
          : '<div class="w-stk off"><img class="stk" data-ico="？" alt="" src="' + IMG(k) + '"><span class="zy">還沒找到</span></div>').join("") + "</div>";
    }
    return {
      update, albumHtml, fixImgs, onChange: (f) => cbs.push(f), total: keys.length,
      starsToday: () => sd.got.length, foundCount: () => Object.keys(found).length, foundToday: () => sd.stk || 0,
      get starTotal() { return N; },
      debug: { crit, spots },
    };
  }
  return { create };
})();
