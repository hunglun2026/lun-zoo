/* 野生探險版（/gtazoo）的突發任務與「動物安心度」：讓世界會主動丟挑戰給玩家，又有園區規矩的提醒。只有 gtazoo.html 載入。
   設計來自 2026-11-30 跟 Gemini 帳號 A 的第 4、5 輪討論（紀錄 2026-11-30/lunzoo-gta/gemini-log.md）：
   ① 冰涼急速快遞：到藍色光柱領冰塊，限時送到怕熱動物的館區（滑板最快）
   ② 特約生態小記者：限時去拍指定動物 2 星以上的照片（接生態相機）
   ③ 動物安心度：亂走草地、離動物太近會累積，3 顆時保育員出來說明原因、請回步道。不是責備，不減分，用好聲好氣的口氣
   頻率：入園 90 秒後才出第一個；同時只有一個；每個結束後冷卻 150～210 秒；相機、對話框、自動走路中都不出；沒接的 60 秒後安靜消失。
   存檔 localStorage gz-quest：完成數、星星數、飛躍次數。失敗一律給 1 顆保底星，不讓孩子難過。 */
(function () {
  "use strict";
  const T = THREE;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk && __walk.ride && __walk.photo) { clearInterval(wait); try { start(window.__walk); } catch (e) { console.error("gta-quest", e); } } }, 200);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function start(W) {
    const P = W.player, ride = W.ride, photo = W.photo, world = W.world, map = W.map, scene = world.terrain.parent, stage = document.getElementById("stage");
    const say = (t) => { try { W.ui.say(t); } catch (e) { /* 提示失敗不影響遊戲 */ } };
    const speakLow = (t) => { try { if (Zoo.grade() === "low" && Speak.ok()) Speak.say(t); } catch (e) { /* 沒朗讀就算了 */ } };
    const ZI = {}; Zones.ZONES.forEach((z) => { ZI[z.key] = z; });

    const KEY = "gz-quest"; let st = { done: 0, fail: 0, stars: 0, tricks: 0 };
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* 無痕模式 */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 存不了就算了 */ } };
    ride.onTrick = () => { st.tricks++; save(); };

    // ---------- 光柱：藍色是領冰塊、綠色是送達、橘色是要拍的動物 ----------
    const beam = new T.Group();
    { const bm = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
      const col = new T.Mesh(new T.CylinderGeometry(2.4, 2.4, 34, 18, 1, true), bm); col.position.y = 17;
      const rg = new T.Mesh(new T.RingGeometry(2.8, 3.8, 36), bm); rg.rotation.x = -Math.PI / 2; rg.position.y = 0.4;
      beam.add(col, rg); beam.visible = false; beam.userData.m = bm; scene.add(beam); }
    const putBeam = (x, z, color) => { beam.position.set(x, world.heightAt(x, z), z); beam.userData.m.color.set(color); beam.visible = true; };

    // ---------- 任務條 ----------
    const hud = document.createElement("div"); hud.id = "gz-qhud"; hud.hidden = true;
    hud.innerHTML = "<b></b><span></span><i><u></u></i>"; stage.appendChild(hud);
    const hudSet = (title, text, frac) => { hud.hidden = false; hud.children[0].textContent = title; hud.children[1].textContent = text; hud.lastChild.firstChild.style.width = clamp(frac, 0, 1) * 100 + "%"; };

    const secs = () => performance.now() / 1000;
    const busy = () => P.paused || photo.cam.on || ride.top.on || (ride.auto.path && !ride.auto.manual) || !!document.querySelector("dialog[open]");
    const q = { state: "idle", cool: 90, cur: null };
    const t0 = secs();

    function finish(ok, text, edu) {
      const n = ok ? 3 : 1; st.stars += n; ok ? st.done++ : st.fail++; save();
      ride.banner(ok ? "任務完成 ⭐ +" + n : "下次再來 ⭐ +" + n, text);
      say(edu); speakLow(edu);
      beam.visible = false; hud.hidden = true; ride.cancelAuto();
      q.state = "idle"; q.cur = null; q.cool = 150 + Math.random() * 60;
    }
    const EDU = {
      penguin: "企鵝住在很冷的地方，臺灣的夏天太熱，保育員要用冰塊和冷氣幫牠們降溫喔！",
      temperate: "溫帶的動物怕熱，夏天保育員會用冰塊和噴霧幫牠們降溫喔！",
      taiwan: "臺灣黑熊有厚厚的毛，夏天很怕熱，保育員會準備冰塊和水池幫牠降溫喔！",
    };

    // ---------- 事件 1：冰涼急速快遞 ----------
    function offerIce() {
      const nodes = ride.graph.nodes, fx = Math.sin(P.heading), fz = -Math.cos(P.heading);
      const cands = [];
      for (let i = 0; i < nodes.length; i++) { const dx = nodes[i][0] - P.x, dz = nodes[i][1] - P.z, d = Math.hypot(dx, dz); if (d > 35 && d < 80 && (dx * fx + dz * fz) / d > 0.3) cands.push(nodes[i]); }
      if (!cands.length) return false;
      const c = cands[Math.floor(Math.random() * cands.length)];
      q.cur = { type: "ice", x: c[0], z: c[1], born: secs(), phase: "pick" };
      putBeam(c[0], c[1], 0x38bdf8);
      say("突發任務：前方有藍色光柱，去領冰塊送給怕熱的動物吧！"); speakLow("突發任務：前方有藍色光柱，去領冰塊送給怕熱的動物吧！");
      q.state = "offer"; return true;
    }
    function startIce() {
      const keys = ["penguin", "temperate", "taiwan"].filter((k) => map.zones[k]);
      const options = keys.map((k) => { const zm = map.zones[k], sl = zm.slots[0] || zm.c; return { k, x: sl[0], z: sl[1], d: Math.hypot(sl[0] - P.x, sl[1] - P.z) }; }).filter((o) => o.d > 120);
      if (!options.length) { q.state = "idle"; q.cur = null; beam.visible = false; q.cool = 30; return; }
      const o = options[Math.floor(Math.random() * options.length)], plan = ride.planRoute(o.x, o.z);
      Object.assign(q.cur, { phase: "ship", zone: o.k, x: o.x, z: o.z, total: Math.max(40, plan.len / 26 + 12), left: Math.max(40, plan.len / 26 + 12), len: plan.len });
      ride.startGuide(plan.path); putBeam(o.x, o.z, 0x5ee59a); q.state = "active";
      const msg = "領到冰塊了！沿著發光的路線送去" + (ZI[o.k] ? ZI[o.k].name : "") + "，冰塊會慢慢融化，滑板最快！";
      say(msg); speakLow(msg); ride.banner("🧊 冰涼急速快遞", "限時 " + Math.round(q.cur.total) + " 秒");
    }

    // ---------- 事件 2：特約生態小記者 ----------
    function offerPress() {
      const list = W.entries.filter((e) => e.obj && e.fig && Math.hypot(e.x - P.x, e.z - P.z) > 25 && Math.hypot(e.x - P.x, e.z - P.z) < 95);
      if (!list.length) return false;
      const e = list[Math.floor(Math.random() * list.length)], name = e.a.nameClean || e.a.name;
      q.cur = { type: "press", e, x: e.x, z: e.z, total: 70, left: 70 };
      putBeam(e.x, e.z, 0xffb347); q.state = "active";
      const msg = "園區小報缺一張照片！去拍「" + name + "」一張 2 星以上的照片，登上今日頭條！按 C 舉起相機。";
      say(msg); speakLow(msg); ride.banner("📰 特約生態小記者", "限時 70 秒，拍「" + name + "」");
      return true;
    }
    photo.onShot = (r) => {
      if (q.state === "active" && q.cur && q.cur.type === "press" && r.entry === q.cur.e && r.stars >= 2)
        finish(true, "照片登上今日園區頭條！", "拍得真好！仔細觀察動物的動作和表情，是生態小記者最重要的本領。");
    };

    // ---------- 每 250 毫秒：事件進行 ----------
    let lastT = secs();
    setInterval(() => {
      const now = secs(), dt = Math.min(1, now - lastT); lastT = now;
      if (document.hidden) return;
      if (q.state === "idle") {
        if (busy() || now - t0 < 90) return;
        q.cool -= dt; if (q.cool > 0) return;
        const usedCam = photo.st.album.length > 0;
        const first = usedCam && Math.random() < 0.5 ? offerPress : offerIce;
        if (!first() && !(first === offerIce ? offerPress : offerIce)()) q.cool = 15; // 附近沒合適的點，15 秒後再試
        return;
      }
      const c = q.cur; if (!c) { q.state = "idle"; return; }
      if (q.state === "offer") { // 冰塊還在原地等：走進光圈才開始，60 秒沒去或走太遠就安靜消失
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        hudSet("🧊 冰涼急速快遞", "走進藍色光柱領冰塊（" + Math.round(d) + " 公尺）", 1 - (now - c.born) / 60);
        if (d < 7) startIce();
        else if (now - c.born > 60 || d > 200) { beam.visible = false; hud.hidden = true; q.state = "idle"; q.cur = null; q.cool = 90; }
        return;
      }
      if (busy() && (P.paused || photo.cam.on) && c.type !== "press") return; // 看對話框時不倒數
      c.left -= dt;
      if (c.type === "ice") {
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        hudSet("🧊 冰塊融化中", "送去" + (ZI[c.zone] ? ZI[c.zone].name : "") + "，還有 " + Math.round(d) + " 公尺，剩 " + Math.max(0, Math.round(c.left)) + " 秒", c.left / c.total);
        if (d < 9) finish(true, "冰塊送到了！動物好開心", EDU[c.zone] || EDU.temperate);
        else if (c.left <= 0) finish(false, "冰塊融成涼水了", "沒關係，下次滑快一點！記得走發光的路線最近喔。");
      } else {
        const name = c.e.a.nameClean || c.e.a.name;
        hudSet("📰 特約生態小記者", "拍「" + name + "」2 星以上，離你 " + Math.round(Math.hypot(c.x - P.x, c.z - P.z)) + " 公尺，剩 " + Math.max(0, Math.round(c.left)) + " 秒", c.left / c.total);
        if (c.left <= 0) finish(false, "動物休息去了", "沒關係，下次再拍！等牠轉頭看你或跳起來的時候按快門。");
      }
    }, 250);
    setInterval(() => { if (beam.visible) beam.rotation.y += 0.04; }, 50);

    // ---------- 動物安心度 ----------
    const wh = { pts: 0, off: 0, close: false, prot: 0, reason: "", card: null };
    const heart = document.createElement("div"); heart.id = "gz-calm"; heart.hidden = true; stage.appendChild(heart);
    const REASON = {
      grass: { hint: "小草也會痛喔，我們回到步道上走吧！", vol: "園區的坡有點陡，走步道比較安全，也不會傷到小昆蟲的家喔！" },
      close: { hint: "靠太近會嚇到動物，退後一點慢慢看吧！", vol: "動物被靠得太近會緊張、吃不下飯，我們退到安全的地方，慢慢看牠吧！" },
    };
    function volunteer() {
      if (wh.card) return;
      const r = REASON[wh.reason] || REASON.grass;
      P.paused = true; ride.cancelAuto();
      const d = document.createElement("div"); d.className = "gz-vol"; d.setAttribute("role", "dialog");
      d.innerHTML = "<div class='who'>🧑‍🌾 保育員</div><p></p><button type='button' class='btn primary'>我知道了 👍</button>"; d.children[1].textContent = "哈囉小幫手！" + r.vol;
      stage.appendChild(d); wh.card = d; speakLow("哈囉小幫手！" + r.vol);
      let closed = false;
      const close = () => {
        if (closed) return; closed = true; d.remove(); wh.card = null;
        const n = ride.nearest(P.x, P.z), nd = ride.graph.nodes[n.id]; // 請回最近的步道，不是送回大門口
        if (nd) P.teleport(nd[0], nd[1]);
        wh.pts = 0; wh.prot = 8; P.paused = false; heart.hidden = true;
        say("謝謝你愛護動物和花草，繼續探險吧！");
      };
      d.querySelector("button").onclick = close; setTimeout(close, 6000);
    }
    setInterval(() => {
      if (document.hidden || P.paused || photo.cam.on || ride.top.on || wh.card) return;
      const dt = 0.2; if (wh.prot > 0) { wh.prot -= dt; return; }
      const spd = Math.hypot(P.vx, P.vz), off = ride.nearest(P.x, P.z).d;
      let added = false;
      if (off > 14 && spd > 3) { wh.off += dt; if (wh.off >= 1.5) { wh.off = 0; wh.pts += 18; wh.reason = "grass"; added = true; if (wh.pts < 100) say(REASON.grass.hint); } } else wh.off = 0;
      const near = W.actors.nearest(P.x, P.z, 2.2);
      if (near && off > 5) { wh.pts += 20 * dt; wh.reason = "close"; added = true; if (!wh.close) { wh.close = true; wh.pts += 40; say(REASON.close.hint); } } else wh.close = false;
      if (!added) wh.pts = Math.max(0, wh.pts - 6 * dt); // 好好走路就慢慢回復
      const n = Math.min(3, Math.floor(wh.pts / 33.4));
      heart.hidden = wh.pts < 1; heart.textContent = "🌱 動物安心度 " + "🔔".repeat(n) + "▫️".repeat(3 - n);
      if (wh.pts >= 100) volunteer();
    }, 200);
    W.quest = { q, st, wh, offerIce, offerPress, startIce, volunteer }; // 自動測試與除錯用
  }
})();
