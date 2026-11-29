/* 3D 散步的入園儀式：收票口的積木大門、三道驗票閘、「嗶」一聲、今日入園章，
   以及列車總站旁「往哪裡走」的路標。位置全部用 OSM 的真實收票口與列車總站。
   WalkGate.create(scene, world, player, map, zoneInfo) 回 { update(dt), stampedToday }。
   入園章存在 localStorage zoo-walk-gate（{days:[日期…]}），同一天只蓋一次、隔天重蓋。 */
window.WalkGate = (function () {
  "use strict";
  const KEY = "zoo-walk-gate";
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const WALK = 12.4; // 公尺／秒，跟玩家走路速度一致，路標上的「約幾秒」才準

  function loadDays() { try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); return s && Array.isArray(s.days) ? s.days : []; } catch (e) { return []; } }
  function saveDays(d) { try { localStorage.setItem(KEY, JSON.stringify({ days: d.slice(-400) })); } catch (e) { /* 無痕模式：這次還是只蓋一次 */ } }

  function textTex(T, w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }

  // 大門放的位置：以真實收票口為準，若那裡有建築就往西挪到整排都是空地的地方（讓三道閘都走得過）
  function place(world, ticket) {
    for (let off = 0; off <= 24; off += 2) {
      const x = ticket.x - off; let ok = true;
      for (let z = -9; z <= 9 && ok; z += 1.5) for (let dx = -2.5; dx <= 2.5; dx += 2.5) if (world.blocked(x + dx, ticket.z + z)) { ok = false; break; }
      if (ok) return [x, ticket.z];
    }
    return [ticket.x, ticket.z];
  }

  function create(scene, world, player, map, zoneInfo) {
    const T = THREE;
    const ticket = map.landmarks.find((l) => l.k === "ticket"), train = map.landmarks.find((l) => l.k === "train");
    if (!ticket) return { update() {}, stampedToday: () => false };
    const [tx, tz] = place(world, ticket);
    const mat = (c) => new T.MeshLambertMaterial({ color: c });
    const WOOD = mat("#b9793c"), DARK = mat("#7a4a22"), GREEN = mat("#4f9a54"), CREAM = mat("#f6edd2"), GLASS = mat("#7fd0c7");
    const root = new T.Group(); scene.add(root);
    const box = (w, h, d, m, x, y, z, parent) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); (parent || root).add(o); o.castShadow = true; return o; };
    const gy = (z) => world.heightAt(tx, tz + z);
    const baseY = Math.max(gy(-7), gy(0), gy(7));

    // ---- 大門：兩根柱子、橫樑、招牌（朝西，玩家從西邊走來）----
    [-7, 7].forEach((z) => {
      box(1.8, baseY - gy(z) + 8, 1.8, WOOD, tx, (gy(z) + baseY + 8) / 2 - 0.0, tz + z);
      box(2.2, 0.7, 2.2, DARK, tx, baseY + 8.2, tz + z);
    });
    const fade = []; // 鏡頭穿過門樓時，橫樑與招牌變半透明，不會整個畫面被招牌蓋住
    const fm = (m) => { const c = m.clone(); c.transparent = true; fade.push(c); return c; };
    box(2, 1.8, 16.4, fm(WOOD), tx, baseY + 7.3, tz);
    box(2.2, 0.35, 16.8, fm(GREEN), tx, baseY + 8.4, tz);
    const sign = (face, big, small) => {
      const tex = textTex(T, 1024, 256, (g, w, h) => {
        g.fillStyle = "#f6edd2"; g.fillRect(0, 0, w, h);
        g.strokeStyle = "#4f9a54"; g.lineWidth = 14; g.strokeRect(10, 10, w - 20, h - 20);
        g.fillStyle = "#2f5e3a"; g.textAlign = "center"; g.textBaseline = "middle";
        g.font = "900 104px 'Noto Sans TC', sans-serif"; g.fillText(big, w / 2, h * 0.42);
        g.fillStyle = "#b9793c"; g.font = "700 50px 'Noto Sans TC', sans-serif"; g.fillText(small, w / 2, h * 0.8);
      });
      const p = new T.Mesh(new T.PlaneGeometry(15.2, 3.8), fm(new T.MeshBasicMaterial({ map: tex })));
      p.position.set(tx + face * 1.03, baseY + 7.3, tz); p.rotation.y = face < 0 ? -Math.PI / 2 : Math.PI / 2; root.add(p);
    };
    sign(-1, "臺北市立動物園", "歡迎來到動物園，刷卡進場囉");
    sign(1, "謝謝你來玩", "慢慢逛，累了可以坐下來休息");
    [[-4.6, "#e8a13a"], [0, "#e07a3f"], [4.6, "#4f9a54"]].forEach(([z, c]) => { // 門樓上的三隻小積木動物
      const a = new T.Group(); a.position.set(tx, baseY + 8.6, tz + z); root.add(a);
      box(1.3, 0.9, 1.8, mat(c), 0, 0.45, 0, a); box(0.8, 0.8, 0.8, mat(c), 0, 1.1, 0.9, a);
      box(0.18, 0.18, 0.18, mat("#222"), 0.2, 1.25, 1.32, a); box(0.18, 0.18, 0.18, mat("#222"), -0.2, 1.25, 1.32, a);
    });

    // ---- 三道驗票閘：隔板＋會轉開的擋桿＋讀卡機 ----
    const lanes = [];
    [-4.5, -1.5, 1.5, 4.5].forEach((z) => {
      const y = world.heightAt(tx, tz + z);
      box(2.6, 1.3, 0.5, CREAM, tx, y + 0.65, tz + z); box(0.9, 0.18, 0.5, GLASS, tx - 0.5, y + 1.39, tz + z);
    });
    [-3, 0, 3].forEach((z) => {
      const y = world.heightAt(tx, tz + z), pivot = new T.Group();
      pivot.position.set(tx, y + 1.0, tz + z - 1.25); root.add(pivot); // 以左邊隔板為轉軸
      box(0.14, 0.14, 2.5, mat("#ef6a5b"), 0, 0, 1.25, pivot);
      lanes.push({ z: tz + z, pivot, open: 0 });
    });
    // 門兩側的矮木柵欄（只是裝飾，不擋路）
    const fence = [];
    [-1, 1].forEach((s) => { for (let k = 0; k < 4; k++) {
      const z = tz + s * (9.5 + k * 3), x = tx;
      if (world.blocked(x, z)) continue;
      const y = world.heightAt(x, z);
      box(0.25, 1.3, 0.25, DARK, x, y + 0.65, z); box(0.15, 0.15, 3.1, WOOD, x, y + 1.0, z + s * 1.5);
      fence.push(z);
    } });

    // ---- 列車總站旁的路標：幾個館區往哪個方向、走路約幾秒 ----
    const sp = train || ticket;
    const cands = [[8, -7], [8, 7], [6, 10], [6, -10], [11, 0], [3, 12]].map(([dx, dz]) => [tx + dx, tz + dz]);
    let sx = cands[0][0], sz = cands[0][1];
    for (const c of cands) { if (!world.blocked(c[0], c[1]) && world.typeAt(c[0], c[1]) !== world.WATER) { sx = c[0]; sz = c[1]; break; } }
    const rows = Object.keys(map.zones).map((k) => {
      const c = map.zones[k].c, dx = c[0] - sx, dz = c[1] - sz;
      return { name: (zoneInfo[k] || {}).name || k, ico: (zoneInfo[k] || {}).ico || "", d: Math.hypot(dx, dz), a: Math.atan2(dz, dx) * 180 / Math.PI };
    }).filter((r) => r.d > 25).sort((p, q) => p.d - q.d).slice(0, 5);
    const arrow = (a) => { const v = Math.abs(a), s = a >= 0 ? 1 : -1; return v < 22.5 ? "↑" : v < 67.5 ? (s > 0 ? "↗" : "↖") : v < 112.5 ? (s > 0 ? "→" : "←") : v < 157.5 ? (s > 0 ? "↘" : "↙") : "↓"; };
    const stex = textTex(T, 640, 480, (g, w, h) => {
      g.fillStyle = "#f6edd2"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#4f9a54"; g.fillRect(0, 0, w, 84);
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "900 54px 'Noto Sans TC', sans-serif"; g.fillText("往哪裡走？", w / 2, 44);
      g.textAlign = "left"; g.fillStyle = "#2f5e3a";
      rows.forEach((r, i) => {
        const y = 128 + i * 68;
        g.font = "900 46px 'Noto Sans TC', sans-serif"; g.fillText(arrow(r.a) + " " + r.name, 30, y);
        g.textAlign = "right"; g.fillStyle = "#b9793c"; g.font = "700 36px 'Noto Sans TC', sans-serif";
        g.fillText("走路約 " + Math.max(10, Math.round(r.d / WALK / 5) * 5) + " 秒", w - 30, y); g.textAlign = "left"; g.fillStyle = "#2f5e3a";
      });
    });
    const sy = world.heightAt(sx, sz);
    box(0.3, 3.4, 0.3, DARK, sx, sy + 1.7, sz); box(0.3, 3.4, 0.3, DARK, sx, sy + 1.7, sz + 4.2);
    const board = new T.Mesh(new T.PlaneGeometry(4.6, 3.45), new T.MeshBasicMaterial({ map: stex, side: T.DoubleSide }));
    board.position.set(sx - 0.2, sy + 3.1, sz + 2.1); board.rotation.y = -Math.PI / 2; root.add(board);
    box(0.12, 3.6, 4.7, WOOD, sx + 0.05, sy + 3.1, sz + 2.1);

    // ---- 嗶聲與入園章 ----
    let ac = null;
    const beep = () => {
      if (!Fx.isOn()) return;
      try {
        ac = ac || new (window.AudioContext || window.webkitAudioContext)();
        const t0 = ac.currentTime;
        [[880, 0], [1320, 0.12]].forEach(([f, d]) => {
          const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.18, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.16);
          o.connect(g); g.connect(ac.destination); o.start(t0 + d); o.stop(t0 + d + 0.18);
        });
      } catch (e) { /* 沒有音效也沒關係 */ }
    };
    const card = document.createElement("div"); card.className = "w-stamp"; card.hidden = true; card.setAttribute("role", "status");
    document.body.appendChild(card);
    let cardT = 0;
    const days = loadDays();
    const stampedToday = () => days.includes(today());
    function ceremony() {
      beep();
      if (stampedToday()) return;
      days.push(today()); saveDays(days);
      card.innerHTML = '<div class="w-stamp-ico">🎫</div><div><b class="zy">嗶！歡迎入園</b><span class="zy">今天的入園章蓋好了，這是你第 ' + days.length + " 天來玩</span></div>";
      card.hidden = false; card.classList.remove("out"); cardT = 4.2;
      if (Fx.isOn()) Fx.confetti();
    }

    let inside = false, cool = 0;
    function update(dt, cam) {
      if (cam) {
        const near = Math.abs(cam.position.x - tx) < 5 && Math.abs(cam.position.z - tz) < 9.5 && cam.position.y < baseY + 10.5;
        const want = near ? 0.1 : 1;
        fade.forEach((m) => { m.opacity += (want - m.opacity) * Math.min(1, dt * 10); });
      }
      cool = Math.max(0, cool - dt);
      const dx = player.x - tx, dz = player.z - tz;
      const now = Math.abs(dx) < 3.6 && Math.abs(dz) < 7.5;
      if (now && !inside && cool === 0) { inside = true; cool = 3; ceremony(); }
      else if (!now) inside = false;
      lanes.forEach((l) => { // 人靠近就把擋桿轉開，走遠了再關上
        const want = Math.abs(player.x - tx) < 7 && Math.abs(player.z - l.z) < 3 ? 1 : 0;
        l.open += (want - l.open) * Math.min(1, dt * 8); l.pivot.rotation.y = -l.open * Math.PI / 2 * 0.98;
      });
      if (cardT > 0) { cardT -= dt; if (cardT < 0.6) card.classList.add("out"); if (cardT <= 0) card.hidden = true; }
    }
    return { update, stampedToday, pos: [tx, tz], sign: [sx, sz] };
  }
  return { create, place };
})();
