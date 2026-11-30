/* 野生探險版（/gtazoo）的介面：選單、右下拇指區按鈕、隱藏介面、動物圖鑑側欄、情境式新手引導。
   只有 gtazoo.html 載入。排版規則在 css/gta.css（寬螢幕直接列出所有按鈕；窄螢幕與觸控只留「任務」「選單」，滑板與相機搬到右下拇指區）。
   2026-11-30 依 geminiA 第 5 輪的手機排版與新手引導建議，並補上參考站「木柵散步誌」有的圖鑑側欄與介面隱藏。 */
(function () {
  "use strict";
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk && __walk.ride && __walk.photo) { clearInterval(wait); try { start(window.__walk); } catch (e) { console.error("gta-ui", e); } } }, 200);
  const $ = (id) => document.getElementById(id);

  function start(W) {
    const P = W.player, ride = W.ride, photo = W.photo, say = (t) => { try { W.ui.say(t); } catch (e) { /* 提示失敗不影響遊戲 */ } };
    const ZI = {}; Zones.ZONES.forEach((z) => { ZI[z.key] = z; });

    // ---------- 選單（窄螢幕才看得到）----------
    const menu = $("gz-menu"), mb = $("w-menu");
    const items = [
      ["📖", "動物圖鑑", () => openDex()],
      ["🗺️", "全園地圖", () => $("w-map").click()],
      ["🧭", "空照地圖視角", () => ride.setTop(!ride.top.on)],
      ["👁", "換視角（第一人稱）", () => $("w-view").click()],
      ["🙈", "隱藏介面", () => setHide(true)],
      ["🆘", "卡住了？回到步道（R）", () => ride.unstuck(false)],
      ["📊", "顯示效能（FPS）", () => toggleFps()],
      ["🌱", "切換年級", () => $("w-grade").click()],
      ["🧱", "經典積木版", () => { location.href = "/walk"; }],
      ["🏠", "離開", () => { location.href = "/home"; }],
    ];
    items.forEach(([ico, label, fn]) => {
      const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.innerHTML = "<i>" + ico + "</i><span></span>"; b.lastChild.textContent = label;
      b.onclick = () => { closeMenu(); fn(); }; menu.appendChild(b);
    });
    function closeMenu() { menu.hidden = true; mb.setAttribute("aria-expanded", "false"); }
    mb.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; mb.setAttribute("aria-expanded", String(!menu.hidden)); };
    document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });

    // ---------- 右下拇指區：滑板、相機 ----------
    $("gz-fab-board").onclick = () => ride.setBoard(!ride.board.on);
    $("gz-fab-cam").onclick = () => photo.setCam(!photo.cam.on);
    $("w-top").onclick = () => ride.setTop(!ride.top.on);
    setInterval(() => { $("gz-fab-board").classList.toggle("on", ride.board.on); $("gz-fab-cam").classList.toggle("on", photo.cam.on); }, 300);

    // ---------- 效能顯示：網址加 #fps=1 或從選單開，看實際每秒幾張畫面（判斷卡不卡用）----------
    let fpsEl = null;
    function toggleFps() {
      if (fpsEl) { fpsEl.remove(); fpsEl = null; return; }
      fpsEl = document.createElement("div"); fpsEl.id = "gz-fps"; $("stage").appendChild(fpsEl);
      let n = 0, t = performance.now(); const tick = () => { if (!fpsEl) return; n++; requestAnimationFrame(tick); }; tick();
      const id = setInterval(() => {
        if (!fpsEl) { clearInterval(id); return; }
        const now = performance.now(), fps = Math.round(n / ((now - t) / 1000)); n = 0; t = now;
        const i = W.renderer.info; fpsEl.textContent = fps + " FPS　繪製 " + i.render.calls + "　三角形 " + Math.round(i.render.triangles / 1000) + "k　畫質等級 " + (W.quality || 0);
        fpsEl.style.color = fps >= 45 ? "#9dffb0" : fps >= 28 ? "#ffe066" : "#ff8a8a";
      }, 1000);
    }
    if (Zoo.hashParams().fps === "1") toggleFps();

    // ---------- 隱藏介面（拍照、截圖、投影用）----------
    function setHide(on) { document.body.classList.toggle("gz-hideui", on); $("gz-showui").hidden = !on; if (on) closeMenu(); }
    $("w-hide").onclick = () => setHide(true);
    $("gz-showui").onclick = () => setHide(false);

    // ---------- 動物圖鑑側欄：搜尋、依距離排序、點了自動走過去 ----------
    const dex = $("gz-dex"), list = $("gz-dex-l"), q = $("gz-dex-q"), cnt = $("gz-dex-n");
    const TIER = ["○", "🥉", "🥈", "🥇"];
    function renderDex() {
      const key = q.value.trim(), rows = [];
      for (const e of W.entries) {
        const name = e.a.nameClean || e.a.name || "", z = ZI[e.zone];
        if (key && !name.includes(key) && !(z && z.name.includes(key))) continue;
        rows.push({ e, name, z, d: Math.hypot(e.x - P.x, e.z - P.z) });
      }
      rows.sort((a, b) => a.d - b.d);
      list.textContent = "";
      const frag = document.createDocumentFragment();
      rows.forEach(({ e, name, z, d }) => {
        const li = document.createElement("li"), b = document.createElement("button"); b.type = "button";
        const t = W.mastery.tier(e.a.id);
        b.className = "t" + t; b.innerHTML = "<span class='t'></span><b></b><i></i><em></em>";
        b.children[0].textContent = TIER[t]; b.children[1].textContent = name; b.children[2].textContent = z ? z.ico : ""; b.children[3].textContent = Math.round(d) + "m";
        b.onclick = () => { // 走到動物前面一點（展示的正面方向），那裡被擋住就直接走到動物旁
          const fx = e.x + Math.sin(e.ang) * 6, fz = e.z + Math.cos(e.ang) * 6, ok = !W.world.blocked(fx, fz);
          closeDex(); ride.goTo(ok ? fx : e.x, ok ? fz : e.z); say("走去看「" + name + "」，推搖桿就會停下來");
        };
        li.appendChild(b); frag.appendChild(li);
      });
      list.appendChild(frag);
      const seen = W.entries.filter((e) => W.mastery.tier(e.a.id) > 0).length;
      cnt.textContent = key ? "找到 " + rows.length + " 種" : "全園 " + W.entries.length + " 種，看過 " + seen + " 種；由近到遠排列";
    }
    function openDex() { renderDex(); dex.hidden = false; dex.classList.add("open"); closeMenu(); setTimeout(() => q.focus({ preventScroll: true }), 50); }
    function closeDex() { dex.hidden = true; dex.classList.remove("open"); q.blur(); }
    $("w-dex").onclick = () => (dex.hidden ? openDex() : closeDex());
    $("gz-dex-x").onclick = closeDex;
    q.addEventListener("input", renderDex);

    addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest("input,textarea,select")) { if (e.code === "Escape") closeDex(); return; }
      if (W.ui.open) return;
      if (e.code === "KeyG") (dex.hidden ? openDex() : closeDex());
      else if (e.code === "KeyH") setHide(!document.body.classList.contains("gz-hideui"));
      else if (e.code === "Escape") { closeDex(); closeMenu(); if (document.body.classList.contains("gz-hideui")) setHide(false); }
    });

    // ---------- 情境式新手引導：每個新功能只教一次，在「用得到的那一刻」才說，兩則至少隔 20 秒 ----------
    const KEY = "gz-tut"; let tut = {};
    try { tut = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { /* 無痕模式：這次當新手 */ }
    const saveT = () => { try { localStorage.setItem(KEY, JSON.stringify(tut)); } catch (e) { /* 存不了就算了 */ } };
    const t0 = performance.now(); let lastTip = -99, photos0 = photo.st.album.length, photoAt = 0;
    const secs = () => (performance.now() - t0) / 1000;
    function tip(k, text, els) {
      if (tut[k] || tut[k + "_s"] || secs() - lastTip < 20 || P.paused || document.querySelector("dialog[open]")) return;
      tut[k + "_s"] = 1; saveT(); lastTip = secs(); say(text);
      try { if (Zoo.grade() === "low" && Speak.ok()) Speak.say(text); } catch (e) { /* 沒朗讀就算了 */ }
      (els || []).forEach((el) => { if (!el) return; el.classList.add("gz-pulse"); setTimeout(() => el.classList.remove("gz-pulse"), 10000); });
    }
    const done = (k) => { if (!tut[k]) { tut[k] = 1; saveT(); } };
    setInterval(() => {
      if (document.hidden) return;
      if (ride.board.on) done("board");
      if (photo.cam.on || photo.st.album.length) done("cam");
      if ((ride.auto.path && !ride.auto.manual) || ride.top.on) done("nav");
      if (photo.st.album.length > photos0 && !photoAt) photoAt = secs();
      if (P.walked >= 100) tip("board", "園區好大！點「滑板」（或按 B）溜出去吧！", [$("gz-fab-board"), $("w-board")]);
      else if (W.actors.nearest(P.x, P.z, 18)) tip("cam", "發現動物了！點「相機」（或按 C）拍一張三星照！", [$("gz-fab-cam"), $("w-cam")]);
      if (photoAt && secs() - photoAt > 3) tip("radar", "看左上角的雷達，跟著金色星星找沒看過的動物！", [$("gz-radar")]);
      if (secs() > 120 && P.walked > 300) tip("nav", "腳酸了嗎？連點兩下遠處的地面，就會自動走過去喔！", []);
    }, 500);
  }
})();
