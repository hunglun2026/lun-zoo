/* 3D 散步的介面：館區名稱、動物卡、小地圖與全園地圖（點一下就傳送）、每日任務。
   只管畫面與規則，不碰 3D 場景細節。WalkUI.create(ctx) 回 ui：
   setZone(idx)、prompt(entry)、openCard(entry)、drawMini()、openMap()、placed（放進世界的動物編號）。
   ctx = { map, zones（Zones.assign 的有動物館區）, world, player, actors, animals } */
window.WalkUI = (function () {
  "use strict";
  const { esc, el, photo } = Zoo;
  const $ = (id) => document.getElementById(id);
  const QKEY = "zoo-walk-v1";
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });

  function create(ctx) {
    const { map, zones, world, player, actors, animals } = ctx, M = ctx.mastery;
    const zoneBy = Object.fromEntries(zones.map((z) => [z.key, z]));
    const ext = world.extent, EW = ext.X1 - ext.X0, EH = ext.Z1 - ext.Z0;
    const placed = new Set(actors.entries.map((e) => e.a.id));
    const seenOf = () => Progress.get().seen;
    let getMarker; // 保育員餵食的位置（由 setMarker 提供）

    // ---- 今天的探險紀錄與任務（存在這台裝置，隔天重來）----
    let st = { day: today(), found: {}, zones: {}, fed: {} };
    try { const s = JSON.parse(localStorage.getItem(QKEY) || "null"); if (s && s.day === st.day) st = Object.assign(st, s); } catch (e) { /* 無痕模式 */ }
    const save = () => { try { localStorage.setItem(QKEY, JSON.stringify(st)); } catch (e) { /* 忽略 */ } };
    const byId = Object.fromEntries(animals.map((a) => [a.id, a]));
    const pool = actors.entries.map((e) => e.a);
    const TPL = [
      { id: "bird", text: "找 3 種鳥類", need: 3, test: (a) => a.group === "bird" },
      { id: "mammal", text: "找 4 種哺乳類", need: 4, test: (a) => a.group === "mammal" },
      { id: "reptile", text: "找 2 種爬蟲類", need: 2, test: (a) => a.group === "reptile" },
      { id: "wet", text: "找 2 種魚類或兩棲類", need: 2, test: (a) => a.group === "fish" || a.group === "amphibian" },
      { id: "danger", text: "找 3 種有危險的動物（極危、瀕危、易危）", need: 3, test: (a) => ["CR", "EN", "VU"].includes(a.cons_code) },
      { id: "meat", text: "找 3 種吃肉的動物", need: 3, test: (a) => a.dietKey === "meat" },
      { id: "plant", text: "找 3 種吃植物的動物", need: 3, test: (a) => a.dietKey === "plant" },
      { id: "zones", text: "逛 3 個不同的館區", need: 3, zone: true },
    ].filter((q) => q.zone || pool.filter(q.test).length >= q.need + 2);
    const seed = +today().replace(/-/g, "");
    const FEED = { id: "feed", text: "點動物，看 1 次保育員餵食", need: 1, feed: true };
    const others = TPL.map((q, i) => [q, (Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1]).sort((a, b) => a[1] - b[1]).slice(0, 2).map((x) => x[0]);
    const quests = [FEED].concat(others); // 每天一定有「看餵食」，另外兩個隨機
    const progress = (q) => q.feed ? Math.min(q.need, Object.keys(st.fed).length) : q.zone ? Math.min(q.need, Object.keys(st.zones).length) : Math.min(q.need, Object.keys(st.found).filter((id) => byId[id] && q.test(byId[id])).length);
    const doneCount = () => quests.filter((q) => progress(q) >= q.need).length;
    function drawQuestChip() { $("w-qtxt").textContent = "任務 " + doneCount() + "/" + quests.length; }

    // ---- 目前所在館區 ----
    let curZone = -1;
    function setZone(idx) {
      if (idx === curZone) return;
      curZone = idx;
      const key = idx ? map.zoneOrder[idx - 1] : null, z = key && zoneBy[key];
      if (z) {
        $("w-zone").textContent = z.ico + " " + z.name;
        if (!st.zones[key]) { st.zones[key] = 1; save(); drawQuestChip(); checkDone(); }
      } else $("w-zone").textContent = "🚶 園區步道";
      drawCount();
    }
    function drawCount() {
      const key = curZone ? map.zoneOrder[curZone - 1] : null, z = key && zoneBy[key];
      const s = seenOf();
      if (z) {
        const n = z.list.filter((a) => s[a.id]).length;
        $("w-count").textContent = "這區看過 " + n + " / " + z.list.length + " 種";
      } else $("w-count").textContent = "全園看過 " + animals.filter((a) => s[a.id]).length + " / " + animals.length + " 種";
    }

    // ---- 走近立牌的提示鈕 ----
    let promptE = null;
    function prompt(e) {
      if (e === promptE) return;
      promptE = e;
      const b = $("w-act");
      if (!e) { b.hidden = true; return; }
      b.hidden = false;
      b.innerHTML = '<span class="zy">看看「' + esc(e.a.nameClean) + "」</span><kbd>" + (matchMedia("(pointer: coarse)").matches ? "點" : "T") + "</kbd>";
    }

    // ---- 動物卡 ----
    const dlg = $("w-card"), body = $("w-card-body");
    function openCard(e) {
      if (!e || dlg.open) return;
      const a = e.a, low = Zoo.grade() === "low", first = !seenOf()[a.id];
      Progress.seen(a.id);
      st.found[a.id] = Date.now(); save();
      actors.refresh(a.id);
      const cons = a.cons && a.cons_code ? '<span class="chip" style="--c:' + a.cons.color + '">' + esc(a.cons.name) + "</span>" : "";
      body.innerHTML =
        '<div class="dlg-bar"><button class="btn" id="wc-x">繼續散步 ✕</button></div>' +
        '<div class="w-card-grid"><div class="w-card-ph" id="wc-ph"></div><div>' +
        '<h2 id="wc-name" style="margin:0 0 6px"><span class="zy">' + esc(a.nameClean) + "</span></h2>" +
        '<p class="chips"><span class="chip" style="--c:' + a.groupInfo.color + '">' + a.groupInfo.emoji + " " + esc(a.groupInfo.name) + "</span>" +
        (a.habitatInfo ? '<span class="chip">' + a.habitatInfo.emoji + " " + esc(a.habitatInfo.name) + "</span>" : "") +
        (a.dietInfo ? '<span class="chip">' + a.dietInfo.emoji + " " + esc(a.dietInfo.name) + "</span>" : "") + cons + "</p>" +
        '<p class="zy" id="wc-say">' + esc(low ? a.simple : (a.feature1 || a.simple)) + esc(Zoo.confuseNote(a)) + "</p>" +
        '<p class="w-card-stamp">' + (first ? "🎉 新發現！已蓋進你的探險護照" : "✅ 護照上已經有牠了") + "</p>" +
        '<p class="w-tier zy">' + esc(M.line(a.id)) + (M.hasGuard(a.id) ? "　🚦 已守護" : "") + "</p>" +
        '<p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="wc-more">看完整介紹</button><button class="btn" id="wc-feed">🧑‍🌾 看保育員餵食</button></p></div></div>';
      $("wc-ph").append(photo(a, 0));
      $("wc-name").append(Speak.btn(() => [[a.nameClean + "。" + (low ? a.simple : (a.feature1 || a.simple)), $("wc-say")]], "念給我聽"));
      $("wc-x").onclick = () => dlg.close();
      $("wc-more").onclick = () => detail(e);
      $("wc-feed").onclick = () => { dlg.close(); setTimeout(() => { if (api.requestFeed && !api.requestFeed(e)) say("保育員正在忙，等一下再來看。"); }, 0); };
      player.paused = true;
      dlg.showModal();
      if (first && Fx.isOn()) Fx.right();
      drawCount(); drawQuestChip(); checkDone();
    }
    // 完整介紹直接在卡片裡看，不跳到別的網頁；每一段有喇叭，照片可以看多張
    const fact = (title, text) => (text && text.trim() ? '<div class="fact"><h4>' + title + "</h4><p>" + esc(text.trim()) + "</p></div>" : "");
    function detail(e) {
      const a = e.a, vid = Zoo.youtubeEmbed(a.videos);
      M.gold(a.id, a.nameClean); // 讀完整介紹：金星
      body.innerHTML =
        '<div class="dlg-bar"><button class="btn" id="wd-back">← 回簡短介紹</button><button class="btn" id="wd-x">繼續散步 ✕</button></div>' +
        '<h2 id="wd-name" style="margin:0 0 6px"><span class="zy">' + esc(a.nameClean) + "</span></h2>" +
        "<p>" + esc(a.name_en || "") + (a.name_latin ? "（<i>" + esc(a.name_latin) + "</i>）" : "") + "</p>" +
        '<div class="gallery" id="wd-gal"></div>' +
        '<div class="fact" style="background:var(--orange-l)"><h4>一句話認識牠</h4><p class="zy">' + esc(a.simple) + "</p></div>" +
        '<div class="facts">' + fact("長什麼樣子", a.feature) + fact("吃什麼", a.diet) + fact("住在哪裡", a.habitat) + fact("從哪裡來", a.distribution) +
        fact("行為", a.behavior) + fact("面臨的危機", a.crisis) + fact("在動物園哪裡看到", a.location) + "</div>" +
        (vid ? '<h3>🎬 影片</h3><p><button class="btn" id="wd-vid">▶ 看影片（會連到 YouTube）</button></p>' : "") +
        (a.voices.length ? "<h3>🔊 聲音</h3>" + a.voices.map((v) => "<p>" + esc(v.alt) + '<br><audio controls preload="none" src="' + esc(v.url) + '"></audio></p>').join("") : "") +
        '<p style="font-size:.8rem;color:var(--ink2)">資料與照片來源：<a href="https://www.zoo.gov.tw/" target="_blank" rel="noopener">臺北市立動物園</a>。' + Zoo.creditLine(a) + "</p>";
      const gal = $("wd-gal");
      a.pics.slice(0, a.fallback ? 1 : 4).forEach((_, i) => gal.appendChild(photo(a, i)));
      if (!a.pics.length) gal.appendChild(Zoo.placeholder(a, "xl"));
      $("wd-name").append(Speak.btn(() => [[a.nameClean, $("wd-name")]], "念名字"));
      body.querySelectorAll(".fact").forEach((f) => f.querySelector("h4").append(Speak.btn(() => [[f.querySelector("p").textContent, f]], "念這一段")));
      if (vid) $("wd-vid").onclick = (ev) => { ev.target.closest("p").innerHTML = '<iframe src="' + vid + '" title="' + esc(a.nameClean) + ' 影片" style="width:100%;aspect-ratio:16/9;border:0;border-radius:14px" allowfullscreen></iframe>'; };
      $("wd-x").onclick = () => dlg.close();
      $("wd-back").onclick = () => { dlg.close(); setTimeout(() => openCard(e), 0); };
      dlg.scrollTop = 0; body.parentElement.scrollTop = 0;
    }
    dlg.addEventListener("close", () => { Speak.stop(); player.paused = false; promptE = null; });
    dlg.addEventListener("click", (ev) => { if (ev.target === dlg) dlg.close(); });

    // ---- 任務面板 ----
    let allDoneShown = false;
    function openQuests() {
      body2().innerHTML = '<div class="dlg-bar"><button class="btn" id="wq-x">關閉 ✕</button></div><h2 style="margin-top:0">⭐ 今天的探險任務</h2>' +
        '<p class="zy">邊逛邊找，完成三個任務就拿到今天的探險章。每天會換新任務。</p><ul class="w-quests">' +
        quests.map((q) => { const n = progress(q), ok = n >= q.need; return '<li class="' + (ok ? "ok" : "") + '"><span class="zy">' + (ok ? "✅ " : "⬜ ") + esc(q.text) + "</span><b>" + n + " / " + q.need + "</b></li>"; }).join("") + "</ul>" +
        '<h3 style="margin:16px 0 4px">🏅 館區徽章</h3><p class="zy" style="margin:0 0 6px">在每個館區多認識動物：3 種得銅章，一半得銀章，全部看完得金章。</p><div class="w-badges">' + badgeHtml() + "</div>" + starsHtml() + (api.extra ? api.extra() : "");
      if (api.afterExtra) api.afterExtra(body2());
      $("wq-x").onclick = () => $("w-qdlg").close();
      player.paused = true; $("w-qdlg").showModal();
    }
    const body2 = () => $("w-qbody");
    function starsHtml() {
      const c = M.counts(animals);
      return '<h3 style="margin:16px 0 4px">📖 我的圖鑑星等</h3><p class="zy" style="margin:0 0 6px">🥉 看過牠　🥈 答對問答或看保育員餵食　🥇 讀完整介紹。</p><p class="zy w-stars">🥇 ' + c.gold + "　🥈 " + c.silver + "　🥉 " + c.bronze + "　🚦 守護瀕危動物 " + c.guard + " 種</p>";
    }
    function badgeHtml() {
      const s = seenOf();
      return zones.map((z) => {
        const all = z.list.filter((a) => placed.has(a.id)), n = all.filter((a) => s[a.id]).length, t = all.length;
        const lv = !t ? 0 : n >= t ? 3 : n >= Math.ceil(t / 2) ? 2 : n >= Math.min(3, t) ? 1 : 0;
        return '<div class="w-badge lv' + lv + '" style="--c:' + z.color + '"><i>' + (["", "🥉", "🥈", "🥇"][lv] || z.ico) + '</i><span class="zy">' + esc(z.name) + "</span><small>" + n + "/" + t + "</small></div>";
      }).join("");
    }
    $("w-qdlg").addEventListener("close", () => { player.paused = false; });
    function checkDone() {
      if (!allDoneShown && quests.length && doneCount() === quests.length) {
        allDoneShown = true;
        if (!dlg.open) setTimeout(() => { if (Fx.isOn()) Fx.confetti(); openQuests(); }, 600); else dlg.addEventListener("close", () => { Fx.confetti(); openQuests(); }, { once: true });
      }
    }
    $("w-quest").onclick = openQuests;

    // ---- 小地圖與全園地圖 ----
    const mini = $("w-mini"), mg = mini.getContext("2d");
    mini.height = Math.round(mini.width * EH / EW);
    // 地圖底圖：不直接縮 3D 的地面貼圖（縮小後看不出路），改畫館區色塊、粗一點的步道、建築和水
    function drawBase(w, h) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"), k = w / EW, P = ([x, z]) => [(x - ext.X0) * k, (z - ext.Z0) * k];
      const path = (pts) => { g.beginPath(); pts.forEach((q, i) => { const [a, b] = P(q); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
      g.fillStyle = "#cfe5c0"; g.fillRect(0, 0, w, h);
      path(map.wall); g.closePath(); g.fillStyle = "#e6f0d4"; g.fill(); g.lineWidth = 2; g.strokeStyle = "#8a9a78"; g.stroke();
      map.zoneOrder.forEach((key) => { const z = zoneBy[key]; if (!z) return; path(map.zones[key].poly); g.closePath(); g.fillStyle = z.color + "55"; g.fill(); g.lineWidth = 1.2; g.strokeStyle = z.color; g.stroke(); });
      map.water.forEach((q) => { path(q.p); g.closePath(); g.fillStyle = "#7cc2ea"; g.fill(); });
      g.lineCap = "round"; g.lineJoin = "round";
      map.paths.forEach((q) => { path(q.p); g.lineWidth = Math.max(1.6, q.w * k * 1.7); g.strokeStyle = "#fffdf4"; g.stroke(); });
      map.buildings.forEach((q) => { path(q.p); g.closePath(); g.fillStyle = "#a9a393"; g.fill(); });
      return c;
    }
    const base = drawBase(mini.width, mini.height);
    const toXY = (x, z, w, h) => [((x - ext.X0) / EW) * w, ((z - ext.Z0) / EH) * h];
    function paintMap(c, g, src, big) {
      g.drawImage(src, 0, 0, c.width, c.height);
      if (big) {
        map.zoneOrder.forEach((k) => {
          const z = zoneBy[k]; if (!z) return;
          const [px, py] = toXY(map.zones[k].c[0], map.zones[k].c[1], c.width, c.height);
          g.font = "700 15px ZooSans, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
          const t = z.ico + " " + z.name, w = g.measureText(t).width + 16;
          g.fillStyle = z.color; g.beginPath(); if (g.roundRect) g.roundRect(px - w / 2, py - 12, w, 24, 12); else g.rect(px - w / 2, py - 12, w, 24); g.fill();
          g.fillStyle = "#fff"; g.fillText(t, px, py + 1);
        });
      }
      const mk = getMarker();
      if (mk) { // 保育員餵食的位置：橘色圓點一閃一閃
        const [mx, my] = toXY(mk.x, mk.z, c.width, c.height), rr = (big ? 9 : 6) * (1 + 0.25 * Math.sin(performance.now() / 180));
        g.fillStyle = "#ff9d2e"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, rr, 0, 6.283); g.fill(); g.stroke();
      }
      const [qx, qy] = toXY(player.x, player.z, c.width, c.height), r = big ? 9 : 5;
      g.save(); g.translate(qx, qy); g.rotate(player.heading);
      g.fillStyle = "#e0342a"; g.strokeStyle = "#fff"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -r * 1.5); g.lineTo(r, r); g.lineTo(0, r * 0.4); g.lineTo(-r, r); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    let miniT = 0;
    function drawMini(dt) { miniT += dt; if (miniT < 0.12) return; miniT = 0; paintMap(mini, mg, base, false); }

    const bdlg = $("w-bigmap");
    function openMap() {
      const bb = $("w-bigmap-body");
      const w = Math.min(980, Math.floor(innerWidth * 0.9));
      bb.innerHTML = '<div class="dlg-bar"><button class="btn" id="wm-x">關閉 ✕</button></div><h2 style="margin:0 0 4px">🗺️ 全園地圖</h2>' +
        '<p class="zy" style="margin:0 0 8px">點地圖上的任何地方，就會走到那裡。園區很大，也可以直接選館區。</p>' +
        '<canvas id="wm-c" style="width:100%;border-radius:14px;cursor:pointer;touch-action:manipulation"></canvas><div class="w-zonechips" id="wm-z"></div>';
      const c = $("wm-c"); c.width = w; c.height = Math.round(w * EH / EW);
      paintMap(c, c.getContext("2d"), drawBase(c.width, c.height), true);
      c.onclick = (ev) => {
        const r = c.getBoundingClientRect();
        go(ext.X0 + ((ev.clientX - r.left) / r.width) * EW, ext.Z0 + ((ev.clientY - r.top) / r.height) * EH);
      };
      const s = seenOf();
      $("wm-z").append(...zones.map((z) => {
        const n = z.list.filter((a) => s[a.id]).length;
        const b = el('<button class="btn" style="--c:' + z.color + '"><span class="zy">' + z.ico + " " + esc(z.name) + "</span> <small>" + n + "/" + z.list.length + "</small></button>");
        b.onclick = () => { const zm = map.zones[z.key], sl = zm.slots[0]; go(sl ? sl[0] : zm.c[0], sl ? sl[1] : zm.c[1]); };
        return b;
      }));
      $("wm-x").onclick = () => bdlg.close();
      player.paused = true; bdlg.showModal();
    }
    function go(x, z) { bdlg.close(); player.teleport(x, z); }
    bdlg.addEventListener("close", () => { player.paused = false; });
    bdlg.addEventListener("click", (ev) => { if (ev.target === bdlg) bdlg.close(); });
    $("w-qdlg").addEventListener("click", (ev) => { if (ev.target === $("w-qdlg")) $("w-qdlg").close(); });
    $("w-map").onclick = openMap;
    mini.onclick = openMap;
    // ---- 保育員餵食：只能看，不能自己餵 ----
    getMarker = () => null; let hintT = 0;
    function say(text) { const h = $("w-hint"); h.textContent = text; h.classList.remove("fade"); clearTimeout(hintT); hintT = setTimeout(() => h.classList.add("fade"), 8000); }
    function feedDone(e) {
      if (dlg.open) { dlg.addEventListener("close", () => feedDone(e), { once: true }); return; }
      const a = e.a; st.fed[a.id] = Date.now(); save(); drawQuestChip(); M.silver(a.id, a.nameClean); // 看餵食：銀星

      const diet = (a.diet || "").trim(), food = diet.slice(0, 110);
      body.innerHTML = '<div class="dlg-bar"><button class="btn" id="wf-x">繼續散步 ✕</button></div>' +
        '<h2 style="margin:0 0 6px">🧑‍🌾 看完餵食了！</h2>' +
        '<p class="zy" id="wf-say"><b>' + esc(a.nameClean) + "</b>" + (a.dietInfo ? "是" + esc(a.dietInfo.name) + "的動物。" : "。") + (food ? "牠平常吃：" + esc(food) + (diet.length > 110 ? "…" : "") : "") + "</p>" +
        '<div class="fact" style="background:var(--orange-l)"><h4>為什麼不能自己餵？</h4><p class="zy">動物園的動物吃什麼、吃多少，都是保育員照計畫準備的。遊客亂餵，動物可能會生病，所以我們只在旁邊看。</p></div>' +
        '<p style="font-size:.8rem;color:var(--ink2)">遊戲裡的餵食時間是示意，不是動物園真實的時刻表。</p>' +
        '<p><button class="btn primary" id="wf-more">看看牠的介紹</button></p>';
      $("wf-x").onclick = () => dlg.close();
      $("wf-more").onclick = () => { dlg.close(); setTimeout(() => openCard(e), 0); };
      body.querySelector("h2").append(Speak.btn(() => [[$("wf-say").textContent, $("wf-say")]], "念給我聽"));
      player.paused = true; dlg.showModal();
      if (Fx.isOn()) Fx.right();
      checkDone();
    }
    drawQuestChip(); drawCount();
    const api = { setZone, prompt, openCard, drawMini, openMap, drawCount, placed, say, feedDone, setMarker: (f) => { getMarker = f; }, fedIds: () => st.fed, requestFeed: null, extra: null, afterExtra: null, get open() { return dlg.open || bdlg.open || $("w-qdlg").open; } };
    return api;
  }
  return { create };
})();
