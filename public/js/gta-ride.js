/* 野生探險版（/gtazoo）的「自由移動」：滑板、館區大字橫幅、探索雷達、雙擊地面自動走過去。
   只有 gtazoo.html 載入，經典版 /walk 完全不受影響。
   靠 walk-player.js 的三個掛鉤接手：P.drive(dt, ix, iy) 決定速度、P.hitX／P.hitZ 告訴我撞到牆、P.fovAdd／P.distAdd 加視野與鏡頭距離。
   數字來自 2026-11-30 與 Gemini 帳號 A 的討論（紀錄 2026-11-30/lunzoo-gta/gemini-log.md），原本以真實公尺 4／8 m/s 算，
   這個遊戲走路是 12.4、跑步 24，所以速度類的數字都換算過。 */
(function () {
  "use strict";
  const T = THREE;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); try { start(window.__walk); } catch (e) { console.error("gta-ride", e); } } }, 200);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const wrap = (d) => { while (d > Math.PI) d -= 6.283185; while (d < -Math.PI) d += 6.283185; return d; };

  function start(W) {
    const P = W.player, world = W.world, map = W.map, camera = W.camera, canvas = W.renderer.domElement, scene = world.terrain.parent;
    const stage = document.getElementById("stage");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const say = (t) => { try { W.ui.say(t); } catch (e) { /* 提示失敗不影響遊戲 */ } };

    // ================= 滑板 =================
    const SK = { flat: 36, down: 56, upMin: 16, rev: -9, push: 28, brake: 56, fric: 6.8, slopeK: 90 };
    const board = { on: false, speed: 0, steer: 0, cool: 0 };

    function boardDrive(dt, ix, iy, len) {
      // 手機搖桿：往前方 75 度內推，油門至少 0.7，國小生轉彎時手指稍微往下滑也不會突然減速
      let thr = iy;
      if (len > 0.3 && iy / len > 0.26) thr = Math.max(iy, 0.7);
      if (thr < 0.12 && thr > -0.4) thr = 0; // 死區
      const fx = Math.sin(P.heading), fz = -Math.cos(P.heading);
      const slope = clamp((world.heightAt(P.x + fx * 1.5, P.z + fz * 1.5) - world.heightAt(P.x - fx * 1.5, P.z - fz * 1.5)) / 3, -0.25, 0.25);
      let vmax = SK.flat;
      if (slope < -0.02) vmax = lerp(SK.flat, SK.down, Math.min(1, -slope / 0.15));
      else if (slope > 0.02) vmax = lerp(SK.flat, SK.upMin, Math.min(1, slope / 0.15)); // 上坡不會慢到比走路還慢，爬得上企鵝館
      let acc = 0;
      if (thr > 0) acc = SK.push * thr;
      else if (thr < 0) acc = board.speed > 1.5 ? SK.brake * thr : 15 * thr;
      board.speed += (acc - slope * SK.slopeK) * dt;
      if (thr === 0 && slope >= -0.03) { // 放開就自然滑行變慢（大下坡除外）
        const drop = SK.fric * dt;
        board.speed = Math.abs(board.speed) > drop ? board.speed - Math.sign(board.speed) * drop : 0;
      }
      board.speed = board.speed > vmax ? Math.max(vmax, board.speed - 40 * dt) : Math.max(SK.rev, board.speed);
      // 轉向：低速靈活，高速轉彎半徑變大；幾乎沒動時轉得慢一點，不會原地打轉
      const ratio = clamp(Math.abs(board.speed) / SK.down, 0, 1);
      const steer = Math.sign(ix) * Math.pow(Math.abs(ix), 1.3);
      board.steer = lerp(board.steer, steer, Math.min(1, dt * 10));
      const rate = lerp(2.8, 1.05, ratio) * (Math.abs(board.speed) < 2 ? 0.45 : 1);
      P.heading += steer * rate * dt * (board.speed >= -0.1 ? 1 : -1);
      // 撞牆：兩個方向都擋住就停，只擦到一邊就沿牆滑（原本的碰撞已經會沿牆滑），速度稍微耗掉
      if (P.hitX && P.hitZ) board.speed = 0; else if (P.hitX || P.hitZ) board.speed *= 0.93;
      return { vx: Math.sin(P.heading) * board.speed, vz: -Math.cos(P.heading) * board.speed };
    }

    // 滑板與腳底的外觀（掛在探險家身上，轉身時跟著轉）
    const deck = new T.Group();
    { const M = (c, em) => new T.MeshLambertMaterial({ color: c, emissive: em || 0x000000, flatShading: true });
      const d = new T.Mesh(new T.BoxGeometry(0.4, 0.07, 1.4), M("#ff4f9a", "#6a1840")); deck.add(d);
      const tip = (z) => { const t = new T.Mesh(new T.BoxGeometry(0.4, 0.07, 0.26), M("#ff4f9a", "#6a1840")); t.position.set(0, 0.05, z); t.rotation.x = z > 0 ? -0.35 : 0.35; deck.add(t); };
      tip(0.74); tip(-0.74);
      const wm = new T.MeshBasicMaterial({ color: "#38e8ff" });
      [[-0.2, 0.45], [0.2, 0.45], [-0.2, -0.45], [0.2, -0.45]].forEach(([x, z]) => { const w = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.07, 10), wm); w.rotation.z = Math.PI / 2; w.position.set(x * 1.1, -0.07, z); deck.add(w); });
      deck.position.y = 0.16; deck.visible = false; P.avatar.add(deck); }

    function setBoard(on) {
      if (P.paused || board.cool > 0 || on === board.on) return;
      board.on = on; board.cool = 0.5; board.steer = 0;
      deck.visible = on;
      const b = document.getElementById("w-board"); if (b) b.classList.toggle("on", on);
      if (on) { board.speed = 15; if (P.jy <= 0.001) { P.vy = 5; P.jy = 0.002; } say("滑板上路！往前推搖桿或按 W 加速，下坡會越滑越快"); }
      else { board.speed = 0; }
    }

    // ================= 自動走過去（預先建好的步道節點圖 + A*）=================
    const SNAP = 5.5, STEP = 9;
    const nodes = [], adj = [], cellMap = new Map();
    function nodeAt(x, z) {
      const cx = Math.round(x / SNAP), cz = Math.round(z / SNAP);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const l = cellMap.get((cx + i) + "," + (cz + j)); if (!l) continue;
        for (const id of l) if (Math.hypot(nodes[id][0] - x, nodes[id][1] - z) < SNAP) return id;
      }
      const id = nodes.length; nodes.push([x, z, world.heightAt(x, z)]); adj.push([]);
      const k = cx + "," + cz; (cellMap.get(k) || cellMap.set(k, []).get(k)).push(id);
      return id;
    }
    const link = (a, b) => { if (a === b || adj[a].includes(b)) return; adj[a].push(b); adj[b].push(a); };
    map.paths.forEach((pa) => {
      const q = pa.p; if (!q || q.length < 2) return;
      let prev = nodeAt(q[0][0], q[0][1]);
      for (let i = 1; i < q.length; i++) {
        const [x0, z0] = q[i - 1], [x1, z1] = q[i], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / STEP));
        for (let j = 1; j <= n; j++) { const id = nodeAt(lerp(x0, x1, j / n), lerp(z0, z1, j / n)); link(prev, id); prev = id; }
      }
    });
    function nearest(x, z) {
      let best = -1, bd = 1e12;
      for (let i = 0; i < nodes.length; i++) { const d = (nodes[i][0] - x) ** 2 + (nodes[i][1] - z) ** 2; if (d < bd) { bd = d; best = i; } }
      return { id: best, d: Math.sqrt(bd) };
    }
    function astar(s, g) {
      const N = nodes.length, gs = new Float32Array(N).fill(1e9), came = new Int32Array(N).fill(-1), done = new Uint8Array(N);
      const heap = []; // [f, id] 最小堆
      const push = (f, id) => { heap.push([f, id]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      const h = (id) => Math.hypot(nodes[id][0] - nodes[g][0], nodes[id][1] - nodes[g][1]);
      gs[s] = 0; push(h(s), s);
      while (heap.length) {
        const [, u] = pop(); if (done[u]) continue; done[u] = 1;
        if (u === g) { const out = []; for (let c = g; c !== -1; c = came[c]) out.push(c); return out.reverse(); }
        for (const v of adj[u]) {
          if (done[v]) continue;
          const d = Math.hypot(nodes[u][0] - nodes[v][0], nodes[u][1] - nodes[v][1]), up = Math.max(0, nodes[v][2] - nodes[u][2]);
          const ng = gs[u] + d + up * 1.1; // 上坡多算一點，會繞比較平的路
          if (ng < gs[v]) { gs[v] = ng; came[v] = u; push(ng + h(v), v); }
        }
      }
      return null;
    }

    // 地面的發光路線帶：預先配好一條固定大小的帶狀網格，只改頂點，不重建（一個 draw call）
    const MAXP = 800;
    const rGeo = new T.BufferGeometry(), rPos = new Float32Array(MAXP * 6), rUv = new Float32Array(MAXP * 4), rIdx = new Uint16Array((MAXP - 1) * 6);
    for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; rIdx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
    rGeo.setAttribute("position", new T.BufferAttribute(rPos, 3)); rGeo.setAttribute("uv", new T.BufferAttribute(rUv, 2)); rGeo.setIndex(new T.BufferAttribute(rIdx, 1));
    rGeo.setDrawRange(0, 0);
    const arrow = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
      const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, "rgba(255,200,60,0)"); gr.addColorStop(0.5, "rgba(255,236,150,1)"); gr.addColorStop(1, "rgba(255,200,60,0)");
      g.fillStyle = "rgba(80,230,255,.28)"; g.fillRect(0, 0, 64, 64); g.strokeStyle = gr; g.lineWidth = 7; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); g.moveTo(14, 46); g.lineTo(32, 20); g.lineTo(50, 46); g.stroke();
      const tx = new T.CanvasTexture(c); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.colorSpace = T.SRGBColorSpace; return tx; })();
    const ribbon = new T.Mesh(rGeo, new T.MeshBasicMaterial({ map: arrow, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    ribbon.frustumCulled = false; ribbon.visible = false; ribbon.renderOrder = 5; scene.add(ribbon);
    const ring = new T.Mesh(new T.RingGeometry(1.5, 2.1, 36), new T.MeshBasicMaterial({ color: "#ffe28a", transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 6; scene.add(ring);

    const auto = { path: null, i: 0, v: 0, chkT: 0, chkX: 0, chkZ: 0 };
    function drawRibbon() { // 從玩家腳下到終點，每 3 公尺一點
      const pts = [[P.x, P.z]]; for (let k = auto.i; k < auto.path.length; k++) pts.push([auto.path[k].x, auto.path[k].z]);
      const s = []; let acc = 0;
      for (let k = 1; k < pts.length && s.length < MAXP - 2; k++) {
        const [x0, z0] = pts[k - 1], [x1, z1] = pts[k], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 3));
        if (k === 1) s.push([x0, z0, 0]);
        for (let j = 1; j <= n && s.length < MAXP; j++) { acc += L / n; s.push([lerp(x0, x1, j / n), lerp(z0, z1, j / n), acc]); }
      }
      if (s.length < 2) { rGeo.setDrawRange(0, 0); return; }
      for (let k = 0; k < s.length; k++) {
        const a = s[Math.max(0, k - 1)], b = s[Math.min(s.length - 1, k + 1)];
        let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const nx = -tz * 0.55, nz = tx * 0.55, y = world.heightAt(s[k][0], s[k][1]) + 0.3; // 浮高一點，不跟地面搶畫面
        rPos.set([s[k][0] + nx, y, s[k][1] + nz, s[k][0] - nx, y, s[k][1] - nz], k * 6);
        rUv.set([0, s[k][2] / 3, 1, s[k][2] / 3], k * 4);
      }
      rGeo.attributes.position.needsUpdate = true; rGeo.attributes.uv.needsUpdate = true; rGeo.setDrawRange(0, (s.length - 1) * 6);
    }
    function cancelAuto() { auto.path = null; auto.manual = false; ribbon.visible = false; ring.visible = false; }
    // 規劃路線：只算不走。回傳 { path, note, len }；地圖預覽路線與「出發」共用
    function planRoute(tx, tz) {
      const direct = Math.hypot(tx - P.x, tz - P.z) < 18;
      let path = null, note = "";
      if (!direct && nodes.length) {
        const s = nearest(P.x, P.z), g = nearest(tx, tz);
        const route = s.d < 70 && g.d < 70 ? astar(s.id, g.id) : null;
        if (route) {
          path = route.map((id) => ({ x: nodes[id][0], z: nodes[id][1] }));
          if (path.length > 1 && Math.hypot(P.x - path[1].x, P.z - path[1].z) < Math.hypot(path[0].x - path[1].x, path[0].z - path[1].z)) path.shift(); // 玩家已經比起點更靠近下一點，不用先走回頭路
          if (g.d > 6 && g.d < 28 && !world.blocked(tx, tz)) path.push({ x: tx, z: tz }); // 點的是步道旁邊的空地，最後走過去
          else if (g.d >= 28) note = "那裡不是步道，先帶你走到最近的步道";
        } else note = "找不到走過去的步道，改用直線走過去";
      }
      if (!path) path = [{ x: tx, z: tz }];
      let len = 0, px = P.x, pz = P.z; path.forEach((q) => { len += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; });
      return { path, note, len };
    }
    function startPath(path) {
      auto.manual = false; auto.path = path; auto.i = 0; auto.v = Math.hypot(P.vx, P.vz); auto.chkT = 0; auto.chkX = P.x; auto.chkZ = P.z;
      const e = path[path.length - 1]; ring.position.set(e.x, world.heightAt(e.x, e.z) + 0.4, e.z); ring.visible = true;
      drawRibbon(); ribbon.visible = true;
    }
    // 導引：畫出路線讓玩家自己滑或跑過去（突發任務用），經過的路點自動往後推
    function startGuide(path) { startPath(path); auto.manual = true; }
    function goTo(tx, tz) {
      if (P.paused) return;
      const r = planRoute(tx, tz);
      if (r.note) say(r.note);
      startPath(r.path);
      say("自動走過去，推搖桿或按方向鍵就會停下來");
    }
    function autoDrive(dt) {
      let wp = auto.path[auto.i], dx = wp.x - P.x, dz = wp.z - P.z, d = Math.hypot(dx, dz);
      const last = auto.i === auto.path.length - 1;
      if (d < (last ? 1.8 : 4.5)) {
        if (last) { // 到了：停下、轉向附近的動物、光圈消散
          const e = W.actors.nearest(P.x, P.z, 15);
          if (e) P.heading = Math.atan2(e.x - P.x, -(e.z - P.z));
          board.speed = 0; cancelAuto(); try { Fx.right && Fx.right(); } catch (_) { /* 沒音效就算了 */ } return { vx: 0, vz: 0 };
        }
        auto.i++; wp = auto.path[auto.i]; dx = wp.x - P.x; dz = wp.z - P.z; d = Math.hypot(dx, dz); drawRibbon();
      }
      const lastLeg = auto.i === auto.path.length - 1;
      const top = (board.on ? 34 : 22) * (lastLeg ? Math.min(1, d / 14 + 0.3) : 1);
      auto.v = lerp(auto.v, top, Math.min(1, dt * 3));
      P.heading += wrap(Math.atan2(dx, -dz) - P.heading) * Math.min(1, dt * 2.6); // 鏡頭慢慢轉到前進的方向
      if (board.on) board.speed = auto.v;
      auto.chkT += dt; // 卡住保護：1.5 秒幾乎沒移動就放棄，不要原地繞圈
      if (auto.chkT > 1.5) { if (Math.hypot(P.x - auto.chkX, P.z - auto.chkZ) < 4) { cancelAuto(); say("路被擋住了，自己走走看"); return { vx: 0, vz: 0 }; } auto.chkT = 0; auto.chkX = P.x; auto.chkZ = P.z; }
      return { vx: dx / (d || 1) * auto.v, vz: dz / (d || 1) * auto.v };
    }

    P.drive = function (dt, ix, iy) {
      const len = Math.hypot(ix, iy);
      if (auto.path && !auto.manual) { if (len > 0.3 || P.jy > 0.05) cancelAuto(); else return autoDrive(dt); }
      return board.on ? boardDrive(dt, ix, iy, len) : null;
    };

    // 雙擊（手機雙點）地面
    const rc = new T.Raycaster(), v2 = new T.Vector2();
    let tap = null, lastTap = null;
    canvas.addEventListener("pointerdown", (e) => { tap = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
    canvas.addEventListener("pointerup", (e) => {
      if (!tap || tap.id !== e.pointerId) return;
      const now = performance.now(), moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y), quick = now - tap.t < 350; tap = null;
      if (moved > 10 || !quick) { lastTap = null; return; }
      if (lastTap && now - lastTap.t < 420 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        lastTap = null;
        const r = canvas.getBoundingClientRect(); v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        rc.setFromCamera(v2, camera);
        const hit = rc.intersectObject(world.terrain, false)[0];
        if (hit && hit.distance < 400) goTo(hit.point.x, hit.point.z);
      } else lastTap = { x: e.clientX, y: e.clientY, t: now };
    });

    // ================= 館區橫幅與探索雷達 =================
    const ZINFO = {}; Zones.ZONES.forEach((z) => { ZINFO[z.key] = z; });
    const byZone = {}; W.entries.forEach((e) => { (byZone[e.zone] || (byZone[e.zone] = [])).push(e); });
    const seen = (id) => !!Progress.get().seen[id];
    const zoneKey = (idx) => (idx ? map.zoneOrder[idx - 1] : null);

    const radar = document.createElement("div"); radar.id = "gz-radar";
    radar.innerHTML = '<button type="button" class="gz-r-h" aria-expanded="true"><span id="gz-r-zone">📍 園區步道</span><i>雷達</i></button><ul id="gz-r-list">' + "<li><i class='gz-ar'>↑</i><b></b><em></em></li>".repeat(3) + "</ul>";
    stage.appendChild(radar);
    radar.querySelector(".gz-r-h").onclick = (e) => { const c = radar.classList.toggle("min"); e.currentTarget.setAttribute("aria-expanded", String(!c)); };
    const rZone = document.getElementById("gz-r-zone"), rows = [...radar.querySelectorAll("li")];
    const rowData = [null, null, null];

    const bn = document.createElement("div"); bn.className = "gz-zone"; bn.hidden = true; stage.appendChild(bn);
    let bnT = 0;
    function banner(key) {
      const z = ZINFO[key], list = byZone[key] || [], n = list.filter((e) => seen(e.a.id)).length;
      bn.style.setProperty("--zc", z.color || "#ffd45e");
      bn.innerHTML = "<b>" + z.ico + " " + z.name + "</b><span>已發現動物 " + n + " / " + list.length + "</span>";
      bn.hidden = false; bn.classList.remove("show"); void bn.offsetWidth; bn.classList.add("show");
      clearTimeout(bnT); bnT = setTimeout(() => { bn.hidden = true; }, 3100);
    }

    let curKey = null, candKey = null, candT = 0;
    const shownAt = {};
    setInterval(() => { // 4 Hz：館區判定、橫幅、雷達的最近三隻
      if (document.hidden) return;
      const key = zoneKey(world.zoneIdxAt(P.x, P.z)), dt = 0.25;
      if (key !== candKey) { candKey = key; candT = 0; } else candT += dt;
      if (candT >= 1.2 && candKey !== curKey) { // 在新館區站穩 1.2 秒才算進入，擦邊走過或在邊界來回走都不會閃
        curKey = candKey;
        if (curKey && !(shownAt[curKey] > Date.now() - 180000) && !P.paused) { shownAt[curKey] = Date.now(); banner(curKey); }
      }
      if (curKey) { const z = ZINFO[curKey], list = byZone[curKey] || []; rZone.textContent = "📍 " + z.name + " " + list.filter((e) => seen(e.a.id)).length + "/" + list.length; }
      else rZone.textContent = "📍 園區步道";
      // 最近三隻：沒看過的距離打七折，優先浮上來
      const cand = [];
      for (const e of W.entries) { const dx = e.x - P.x, dz = e.z - P.z, d2 = dx * dx + dz * dz; if (d2 < 22500) cand.push([d2 * (W.mastery.tier(e.a.id) === 0 ? 0.49 : 1), e, dx, dz, d2]); }
      cand.sort((a, b) => a[0] - b[0]);
      rows.forEach((li, i) => {
        const c = cand[i]; rowData[i] = c || null;
        if (!c) { li.style.visibility = "hidden"; return; }
        const t = W.mastery.tier(c[1].a.id);
        li.style.visibility = ""; li.className = t === 0 ? "n0" : t === 3 ? "n3" : "n1";
        li.children[1].textContent = (t === 0 ? "✨ " : "") + (c[1].a.nameClean || c[1].a.name);
        li.children[2].textContent = Math.round(Math.sqrt(c[4])) + "m";
      });
    }, 250);
    setInterval(() => { // 10 Hz：箭頭跟著鏡頭轉
      if (document.hidden || radar.classList.contains("min")) return;
      rows.forEach((li, i) => { const c = rowData[i]; if (c) li.firstChild.style.transform = "rotate(" + (Math.atan2(c[2], -c[3]) - P.heading) + "rad)"; });
    }, 100);

    // ================= 空照（2D 地圖視角）：鏡頭垂直往下看，畫面上方是面對的方向 =================
    // 參考「木柵散步誌」的 3D／2D 切換。照樣能走、能點地面自動走過去；滾輪調高度；霧變淡才看得清楚
    const top = { on: false, h: 210, fog: 0 };
    const mark = new T.Group();
    { const cone = new T.Mesh(new T.ConeGeometry(4.2, 13, 4), new T.MeshBasicMaterial({ color: "#ff3d3d", fog: false, depthTest: false })); cone.rotation.x = -Math.PI / 2; cone.renderOrder = 12; mark.add(cone); mark.visible = false; scene.add(mark); }
    function setTop(on) {
      if (on === top.on) return;
      top.on = on; mark.visible = on; document.body.classList.toggle("gz-top", on);
      const b = document.getElementById("w-top"); if (b) b.classList.toggle("on", on);
      if (on) { top.fog = scene.fog.density; scene.fog.density = top.fog * 0.25; say("空照地圖視角：滾輪調高度，雙擊地面自動走過去，按 N 回到 3D"); }
      else { scene.fog.density = top.fog || scene.fog.density; camera.up.set(0, 1, 0); }
    }
    canvas.addEventListener("wheel", (e) => { if (top.on) top.h = clamp(top.h + e.deltaY * 0.4, 90, 460); }, { passive: true });

    function bannerMsg(txt, sub) {
      const b = document.createElement("div"); b.className = "gz-banner"; b.innerHTML = "<b></b>" + (sub ? "<span></span>" : ""); b.firstChild.textContent = txt; if (sub) b.lastChild.textContent = sub; document.body.appendChild(b);
      setTimeout(() => b.classList.add("out"), 2200); setTimeout(() => b.remove(), 2900);
    }

    // ================= 每一格後處理：鏡頭、姿勢、速度線 =================
    const speedFx = document.createElement("div"); speedFx.id = "gz-speed"; stage.appendChild(speedFx);
    const orig = P.update;
    P.update = function (dt) {
      orig.call(P, dt);
      dt = Math.min(dt, 0.05);
      if (board.cool > 0) board.cool -= dt;
      if (P.paused) board.speed = 0;
      const sp = Math.hypot(P.vx, P.vz), k = Math.min(1, dt * 6), kc = calm ? 0.3 : 1;
      P.fovAdd = lerp(P.fovAdd || 0, (board.on ? (3 + clamp((sp - 24) / 32, 0, 1) * 14) * kc : 0) + (P.zoomFov || 0), k); // 相機拉近時 zoomFov 是負的，視野變窄
      P.distAdd = lerp(P.distAdd || 0, board.on ? 3.8 : 0, k);
      speedFx.style.opacity = board.on && !calm ? (clamp((sp - 34) / 20, 0, 1) * 0.85).toFixed(2) : "0";
      if (board.on) {
        const av = P.avatar, L = av.userData.limbs;
        av.position.y += 0.16 + 0.02; // 站在板子上
        av.rotation.z = -board.steer * clamp(Math.abs(board.speed) / SK.down, 0, 1) * 0.3; // 轉彎往內側傾
        if (P.jy < 0.03) { L.legL.rotation.x = 0.3; L.legR.rotation.x = -0.3; L.armL.rotation.x = -0.35; L.armR.rotation.x = 0.5; av.children[0].position.y = 1.05; }
      } else P.avatar.rotation.z = 0;
      if (auto.manual && auto.path) { // 導引中：靠近目前的路點就換下一個，路線帶跟著縮短
        let moved = false;
        while (auto.i < auto.path.length - 1 && Math.hypot(auto.path[auto.i].x - P.x, auto.path[auto.i].z - P.z) < 8) { auto.i++; moved = true; }
        if (moved) drawRibbon();
      }
      if (board.on) { // 飛躍特技：在滑板上跳起來，比平常跳得高一點；在空中超過 0.8 秒轉一圈並加分
        const air = P.jy > 0.05;
        if (air && !board.air) { board.air = true; board.airT = 0; if (P.vy > 7 && P.vy < 10) P.vy = 11; }
        if (air) { board.airT += dt; P.avatar.rotation.y += Math.min(1, board.airT / 0.92) * 6.283; }
        else if (board.air) {
          board.air = false;
          if (board.airT > 0.8) { board.tricks = (board.tricks || 0) + 1; bannerMsg("✨ 飛躍成功 +10m！", "空中 " + board.airT.toFixed(1) + " 秒"); try { Fx.right && Fx.right(); } catch (_) { /* 沒音效就算了 */ } if (W.ride.onTrick) W.ride.onTrick(board.airT); }
        }
      } else board.air = false;
      if (top.on) {
        camera.position.set(P.x, P.y + top.h, P.z); camera.up.set(Math.sin(P.heading), 0, -Math.cos(P.heading)); camera.lookAt(P.x, P.y, P.z);
        mark.position.set(P.x, P.y + 6, P.z); mark.rotation.y = -P.heading;
      }
      if (ring.visible) { const s = 1 + Math.sin(performance.now() / 260) * 0.12; ring.scale.set(s, s, s); }
      if (ribbon.visible) arrow.offset.y -= 1.8 * dt;
    };

    // 搖桿推到底（超過九成）就是跑；手指放開就不跑。p-walk.js 的搖桿處理先更新 P.input，這裡後讀
    const stick = document.getElementById("w-stick");
    if (stick) { const upd = () => { P.input.run = Math.hypot(P.input.x, P.input.y) > 0.92; }; stick.addEventListener("pointermove", upd); ["pointerup", "pointercancel"].forEach((n) => stick.addEventListener(n, () => { P.input.run = false; })); }

    // ================= 步道通道：被建築擋住的步道開出路 =================
    // 線上掃描（2026-12-01）：沿全部步道每 1 公尺檢查，128 處、109 個步道節點會被「建築」格子擋住。
    // 原因是 OpenStreetMap 的步道有些穿過建築（室內通道、有屋頂的通道、穿過館舍的路），但碰撞把建築整塊當牆。
    // 做法：沿步道把被擋住的點與四周一圈格子標成可通行，其餘建築照樣擋；地圖範圍外（typeAt 為 0）不開，不會走出園區
    const carve = new Set(), ck = (x, z) => Math.round(x / 2) + "," + Math.round(z / 2), RR = 0.55;
    const rawBlocked = world.blocked;
    const freeRaw = (x, z) => !rawBlocked(x + RR, z) && !rawBlocked(x - RR, z) && !rawBlocked(x, z + RR) && !rawBlocked(x, z - RR);
    for (let a0 = 0; a0 < nodes.length; a0++) for (const b0 of adj[a0]) {
      if (b0 < a0) continue;
      const dx = nodes[b0][0] - nodes[a0][0], dz = nodes[b0][1] - nodes[a0][1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz)));
      for (let k = 0; k <= n; k++) {
        const x = nodes[a0][0] + dx * k / n, z = nodes[a0][1] + dz * k / n;
        if (freeRaw(x, z) || world.typeAt(x, z) === 0) continue;
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) carve.add(ck(x + i * 2, z + j * 2));
      }
    }
    world.blocked = (x, z) => rawBlocked(x, z) && !carve.has(ck(x, z));

    // ================= 卡住處理 =================
    // 按著方向（鍵盤或搖桿）卻 3 秒幾乎沒動，就自動送回最近的步道；也可以按 R 鍵或選單的「回到步道」
    function unstuck(auto3) {
      const n = nearest(P.x, P.z), nd = nodes[n.id]; if (!nd) return;
      cancelAuto(); board.speed = 0; P.teleport(nd[0], nd[1]);
      say(auto3 ? "剛才好像卡住了，已經帶你回到最近的步道" : "回到最近的步道了");
    }
    const held = new Set();
    addEventListener("keydown", (e) => { if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) held.add(e.code); });
    addEventListener("keyup", (e) => held.delete(e.code));
    addEventListener("blur", () => held.clear());
    let sk = { x: P.x, z: P.z, t: 0 };
    setInterval(() => {
      if (document.hidden) return;
      const trying = held.size > 0 || Math.hypot(P.input.x, P.input.y) > 0.5;
      if (!trying || P.paused || auto.path || top.on || P.jy > 0.05) { sk = { x: P.x, z: P.z, t: 0 }; return; }
      if (Math.hypot(P.x - sk.x, P.z - sk.z) > 1.5) { sk = { x: P.x, z: P.z, t: 0 }; return; }
      sk.t += 0.5;
      if (sk.t === 1.5) say("好像卡住了？按 R 鍵，或選單的「回到步道」，就會回到最近的步道");
      if (sk.t >= 3) { unstuck(true); sk = { x: P.x, z: P.z, t: 0 }; }
    }, 500);

    // ================= 按鈕與鍵盤 =================
    const bb = document.getElementById("w-board");
    if (bb) bb.onclick = () => setBoard(!board.on);
    addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest("input,textarea,select")) return;
      if (W.ui.open) return;
      if (e.code === "KeyB") setBoard(!board.on); else if (e.code === "KeyN") setTop(!top.on); else if (e.code === "KeyR") unstuck(false);
    });
    // ================= 全園地圖：選擇步行目的地、放大縮小 =================
    // 參考「木柵散步誌」的地圖：右邊一排步行目的地，點了就自動走過去（在滑板上就自動溜過去）。
    // 地圖本身是 walk-ui.js 每次開啟時重畫的，所以用 MutationObserver 在它畫完後改裝，不動原檔
    const bigBody = document.getElementById("w-bigmap-body"), bigDlg = document.getElementById("w-bigmap");
    let tele = false; // 預設步行；按「直接傳送」才瞬間移動
    // 點目的地：先在地圖上畫出路線與距離，按「出發」才走（跟參考站一樣看得到路線）；傳送模式則直接過去
    let ov = null, bar = null, pending = null;
    const ex = W.world.extent, EW = ex.X1 - ex.X0, EH = ex.Z1 - ex.Z0;
    function strokeRoute(g, pts, k, dash) {
      g.lineJoin = g.lineCap = "round"; g.setLineDash([]);
      g.beginPath(); pts.forEach((q, n) => (n ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.strokeStyle = "#fff"; g.lineWidth = 9 * k; g.stroke();
      if (dash) g.setLineDash([12 * k, 8 * k]);
      g.beginPath(); pts.forEach((q, n) => (n ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.strokeStyle = "#ff8a00"; g.lineWidth = 5 * k; g.stroke(); g.setLineDash([]);
      const e = pts[pts.length - 1]; g.beginPath(); g.arc(e[0], e[1], 10 * k, 0, 6.283); g.fillStyle = "#e0342a"; g.fill(); g.lineWidth = 3 * k; g.strokeStyle = "#fff"; g.stroke();
    }
    const toPx = (x, z, cv) => [((x - ex.X0) / EW) * cv.width, ((z - ex.Z0) / EH) * cv.height];
    function showRoute(x, z, say2) {
      if (!ov || !bar) return;
      const r = planRoute(x, z); pending = { r, say2 };
      const g = ov.getContext("2d"); g.clearRect(0, 0, ov.width, ov.height);
      strokeRoute(g, [[P.x, P.z]].concat(r.path.map((q) => [q.x, q.z])).map((q) => toPx(q[0], q[1], ov)), ov.width / 700, true);
      const real = Math.max(1, Math.round(r.len / 80)), game = Math.max(5, Math.round(r.len / (board.on ? 34 : 22)));
      bar.firstChild.textContent = "約 " + Math.round(r.len) + " 公尺，真實走路約 " + real + " 分鐘，這裡約 " + game + " 秒就到" + (r.note ? "（" + r.note + "）" : "");
      bar.hidden = false;
    }
    function clearRoute() { pending = null; if (ov) ov.getContext("2d").clearRect(0, 0, ov.width, ov.height); if (bar) bar.hidden = true; }
    function dest(x, z, say2) {
      if (tele) { bigDlg.close(); setTimeout(() => { cancelAuto(); P.teleport(x, z); }, 80); return; } // close 事件是下一刻才處理，等玩家解除暫停
      showRoute(x, z, say2);
    }
    function upgradeMap() {
      const c = document.getElementById("wm-c"), chips = document.getElementById("wm-z");
      if (!c || !chips || bigBody.querySelector(".gz-mapwrap")) return; // 已改裝過；地圖每次開啟會整個重畫，重畫後這個外框就不見了
      const wrap = document.createElement("div"); wrap.className = "gz-mapwrap";
      const view = document.createElement("div"); view.className = "gz-mapview";
      const side = document.createElement("div"); side.className = "gz-mapside";
      const stack = document.createElement("div"); stack.className = "gz-stack"; // 地圖和路線層疊在一起，一起放大縮小
      ov = document.createElement("canvas"); ov.className = "gz-ov"; ov.width = c.width; ov.height = c.height;
      c.parentNode.insertBefore(wrap, c); stack.append(c, ov); view.appendChild(stack); wrap.append(view, side);
      // 放大縮小：改疊層的顯示寬度，外框可捲動；點擊座標用實際顯示大小換算，所以放大後仍然點得準
      let zoom = 1; const tools = document.createElement("div"); tools.className = "gz-zoom";
      const lab = document.createElement("button"); lab.type = "button"; lab.className = "btn"; lab.textContent = "100%";
      const mk = (t, f) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = t; b.onclick = f; return b; };
      const setZ = (z) => { zoom = clamp(z, 1, 3); stack.style.width = zoom * 100 + "%"; lab.textContent = Math.round(zoom * 100) + "%"; };
      lab.onclick = () => setZ(1);
      tools.append(mk("縮小", () => setZ(zoom - 0.5)), lab, mk("放大", () => setZ(zoom + 0.5)));
      wrap.parentNode.insertBefore(tools, wrap); // 放在整個橫排容器上面，不然會變成地圖左邊的一欄
      // 路線資訊列：距離、真實走路時間、出發與取消
      bar = document.createElement("div"); bar.className = "gz-route"; bar.hidden = true; bar.innerHTML = "<span></span>";
      const go = document.createElement("button"); go.type = "button"; go.className = "btn primary"; go.textContent = "🚶 出發";
      go.onclick = () => { const pd = pending; if (!pd) return; bigDlg.close(); setTimeout(() => { startPath(pd.r.path); say(pd.say2 || "自動走過去，推搖桿或按方向鍵就會停下來"); }, 80); };
      const no = document.createElement("button"); no.type = "button"; no.className = "btn"; no.textContent = "取消"; no.onclick = clearRoute;
      bar.append(go, no); wrap.parentNode.insertBefore(bar, wrap);
      // 點地圖：畫出路線（或傳送）
      const toXZ = (ev) => { const r = c.getBoundingClientRect(); return [ex.X0 + ((ev.clientX - r.left) / r.width) * EW, ex.Z0 + ((ev.clientY - r.top) / r.height) * EH]; };
      c.onclick = (ev) => { const [x, z] = toXZ(ev); dest(x, z); };
      // 右邊：步行目的地清單（館區沿用原本的按鈕，換成畫路線，再加入口廣場）
      side.innerHTML = "<h3>選擇步行目的地</h3>";
      const gp = W.gate && W.gate.pos;
      if (gp) { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = "🎫 入口廣場"; b.onclick = () => dest(gp[0] - 24, gp[1], "走去入口廣場，推搖桿就會停下來"); chips.prepend(b); }
      [...chips.querySelectorAll("button")].forEach((b) => {
        const key = map.zoneOrder.find((k) => ZINFO[k] && b.textContent.includes(ZINFO[k].name)); if (!key) return; // 用名字對館區，不靠順序
        const zm = map.zones[key], sl = zm.slots[0];
        b.onclick = () => dest(sl ? sl[0] : zm.c[0], sl ? sl[1] : zm.c[1], "走去" + (ZINFO[key] ? ZINFO[key].name : "") + "，推搖桿就會停下來");
      });
      side.appendChild(chips);
      const tb = document.createElement("button"); tb.type = "button"; tb.className = "btn gz-tele"; tb.textContent = "⚡ 直接傳送：關";
      tb.onclick = () => { tele = !tele; tb.textContent = "⚡ 直接傳送：" + (tele ? "開" : "關"); tb.classList.toggle("on", tele); };
      side.appendChild(tb);
      pending = null;
    }
    if (bigBody) new MutationObserver(upgradeMap).observe(bigBody, { childList: true });

    // 走路途中，小地圖上也畫出剩下的路線，看得出還有多遠
    const mm = document.getElementById("w-mini");
    if (mm) {
      const ro = document.createElement("canvas"); ro.id = "gz-route-mini"; ro.width = mm.width; ro.height = mm.height; mm.after(ro);
      let had = false;
      setInterval(() => {
        if (document.hidden) return;
        const has = !!auto.path; if (!has && !had) return;
        const g = ro.getContext("2d"); g.clearRect(0, 0, ro.width, ro.height); had = has; if (!has) return;
        strokeRoute(g, [[P.x, P.z]].concat(auto.path.slice(auto.i).map((q) => [q.x, q.z])).map((q) => toPx(q[0], q[1], ro)), ro.width / 240, false);
      }, 120);
    }

    W.ride = { board, auto, top, setTop, unstuck, carve, goTo, planRoute, startPath, startGuide, banner: bannerMsg, setBoard, cancelAuto, graph: { nodes, adj }, astar, nearest }; // 自動測試與除錯用
  }
})();
