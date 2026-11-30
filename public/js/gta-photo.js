/* 野生探險版（/gtazoo）的生態相機：舉起相機、拉近、抓拍動物，依構圖與動物的瞬間給 1～3 星，拍到的記進護照與圖鑑星等。
   只有 gtazoo.html 載入。設計與公式來自 2026-11-30 跟 Gemini 帳號 A 的第 4 輪討論（紀錄 2026-11-30/lunzoo-gta/gemini-log.md）。
   操作：C 鍵或頂端「相機」鈕進出；滾輪或「拉近／拉遠」調焦距；F 鍵或圓形快門鈕拍照；手機照常用搖桿走動。
   存檔：localStorage zoo-walk-photos，只存每種動物的最高星等與分數，加上最多 12 張 240 像素的縮圖（約 120 KB），不會把儲存空間用完。
   動物的「瞬間」：走近會轉頭看人（看鏡頭）、走近會跳（開心跳），再加相機模式裡偶爾伸懶腰（只改縮放與仰頭，沒有骨架動畫）。 */
(function () {
  "use strict";
  const T = THREE;
  const KEY = "zoo-walk-photos", MAX_ALBUM = 12;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); try { start(window.__walk); } catch (e) { console.error("gta-photo", e); } } }, 200);

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && typeof s === "object") return { best: s.best || {}, album: Array.isArray(s.album) ? s.album : [] }; } catch (e) { /* 無痕模式 */ }
    return { best: {}, album: [] };
  }
  function save(st) {
    try { localStorage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { // 滿了就把相簿砍到一半再試一次，最高星等紀錄一定要留下
      try { st.album = st.album.slice(0, Math.floor(st.album.length / 2)); localStorage.setItem(KEY, JSON.stringify(st)); } catch (e2) { /* 真的存不了就算了，不影響玩 */ }
      return false;
    }
  }

  function start(W) {
    const P = W.player, world = W.world, camera = W.camera, renderer = W.renderer, scene = world.terrain.parent, stage = document.getElementById("stage");
    const say = (t) => { try { W.ui.say(t); } catch (e) { /* 提示失敗不影響遊戲 */ } };
    const grade = () => { try { return Zoo.grade(); } catch (e) { return "mid"; } };
    const st = load();
    const cam = { on: false, wasFpv: false, zoom: 0, cool: 0 };
    const rc = new T.Raycaster(), tmp = new T.Vector3(), tmp2 = new T.Vector3();

    // ---------- 畫面：取景框、快門、拉近拉遠 ----------
    const vf = document.createElement("div"); vf.id = "gz-vf"; vf.hidden = true;
    vf.innerHTML = '<i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i><b class="cross"></b>' +
      '<div class="gz-vf-tools"><button type="button" id="gz-zo">拉遠</button><span id="gz-zl">1×</span><button type="button" id="gz-zi">拉近</button><button type="button" id="gz-album">相簿</button><button type="button" id="gz-vx">收起相機</button></div>' +
      '<button type="button" id="gz-shutter" aria-label="拍照"></button><p class="gz-vf-tip">把動物放在中間，等牠看你或跳起來的瞬間按快門</p>';
    stage.appendChild(vf);
    const flash = document.createElement("div"); flash.id = "gz-flash"; stage.appendChild(flash);
    const bubble = document.createElement("div"); bubble.id = "gz-yawn"; bubble.hidden = true; bubble.textContent = "💤"; stage.appendChild(bubble);

    function setZoom(z) { cam.zoom = clamp(z, 0, 1); P.zoomFov = -cam.zoom * 30; document.getElementById("gz-zl").textContent = (1 + cam.zoom * 2).toFixed(1) + "×"; }
    function setCam(on) {
      if (on === cam.on || P.paused) return;
      cam.on = on; vf.hidden = !on; document.body.classList.toggle("gz-cam", on);
      const b = document.getElementById("w-cam"); if (b) b.classList.toggle("on", on);
      if (on) { cam.wasFpv = P.fpv; if (!P.fpv) P.toggleView(); setZoom(0.25); say("相機模式：C 或「收起相機」結束，滾輪調焦距，F 或圓形快門鈕拍照"); }
      else { setZoom(0); if (!cam.wasFpv && P.fpv) P.toggleView(); stopYawn(); }
    }

    // ---------- 動物的瞬間 ----------
    let yawn = null, yawnT = 6;
    const stopYawn = () => { if (yawn) { yawn.e.fig.g.scale.copy(yawn.bs); yawn.e.fig.g.rotation.x = 0; yawn = null; } bubble.hidden = true; };
    const center = (e) => tmp2.set(e.x, world.heightAt(e.x, e.z) + 1.1 * (e.scale || 1), e.z);
    function inView(e, maxD) { // 在畫面裡、在距離內、沒被背後擋住的動物；回傳螢幕距中心的遠近
      if (!e.obj) return null;
      const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < 3 || d > maxD) return null;
      const n = center(e).clone().project(camera);
      if (n.z > 1 || Math.abs(n.x) > 0.85 || Math.abs(n.y) > 0.85) return null;
      return { e, d, n, off: Math.hypot(n.x, n.y) };
    }
    function pickTarget(maxD) {
      let best = null;
      for (const e of W.entries) { const c = inView(e, maxD); if (c && (!best || c.off < best.off)) best = c; }
      return best;
    }
    function tickYawn(dt) {
      if (yawn) {
        yawn.t += dt; const k = yawn.t / 1.8, g = yawn.e.fig.g;
        if (k >= 1 || !yawn.e.obj) { stopYawn(); return; }
        const s = k < 0.4 ? 1 - 0.15 * (k / 0.4) : k < 0.7 ? 0.85 + 0.3 * ((k - 0.4) / 0.3) : 1.15 - 0.15 * ((k - 0.7) / 0.3); // 先壓扁再拉長再回來
        g.scale.set(yawn.bs.x, yawn.bs.y * s, yawn.bs.z); g.rotation.x = -0.35 * Math.sin(k * Math.PI);
        const n = center(yawn.e).clone().project(camera); n.y += 0.1;
        bubble.hidden = n.z > 1; bubble.style.left = (n.x * 0.5 + 0.5) * 100 + "%"; bubble.style.top = (-n.y * 0.5 + 0.5) * 100 + "%";
        return;
      }
      if (!cam.on) return;
      yawnT -= dt; if (yawnT > 0) return; yawnT = 7 + Math.random() * 7;
      const c = pickTarget(30); if (c && c.e.near && c.e.fig) yawn = { e: c.e, t: 0, bs: c.e.fig.g.scale.clone() };
    }

    // ---------- 評分 ----------
    function evaluate(c) {
      const e = c.e, low = grade() === "low";
      const dist = camera.position.distanceTo(center(e));
      // 1. 置中（35）：低年級框大一點，拍歪一點也算準
      const tol = low ? 0.75 : 0.55, sCenter = 35 * clamp(1 - c.off / tol, 0, 1);
      // 2. 大小（35）：動物佔畫面高度 16%～60% 滿分，太遠太小、太近塞滿畫面都減分；焦距（FOV）已經算進去
      const ratio = ((e.scale || 1) * 1.4 * 2.2) / (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5));
      const sSize = ratio >= 0.16 && ratio <= 0.6 ? 35 : ratio < 0.16 ? 35 * clamp(ratio / 0.16, 0, 1) : 35 * clamp(1 - (ratio - 0.6) / 0.4, 0.4, 1);
      // 3. 正面（15）：積木動物看牠臉朝哪；立牌雙面都能看，用保底
      const ry = e.fig.g.rotation.y, face = tmp.set(Math.sin(ry), 0, Math.cos(ry)), toCam = camera.position.clone().sub(center(e)).setY(0).normalize();
      const dot = face.dot(toCam), sFace = 15 * clamp((dot + 0.2) / 1.0, 0, 1);
      // 4. 瞬間（25）：伸懶腰或開心跳 25、轉過來看你 15
      const hopping = e.fig.g.position.y > 0.08, looking = dot > 0.6 && c.d < 13, yawning = !!(yawn && yawn.e === e);
      const sPose = hopping || yawning ? 25 : looking ? 15 : 0;
      const score = Math.min(100, Math.round(sCenter + sSize + sFace + sPose + (low ? 12 : 0)));
      const stars = score >= 80 ? 3 : score >= 50 ? 2 : 1;
      let tip = "構圖超棒！動物的表情也很棒！";
      if (stars < 3) tip = ratio < 0.14 ? "再走近一點，或按「拉近」會更清楚喔！" : c.off > 0.4 ? "試著把動物放在畫面正中間！" : sPose === 0 ? "等動物轉頭看你或跳起來的瞬間再按，就能拿三星喔！" : "再調整一下位置，就是三星了！";
      return { score, stars, tip };
    }

    // ---------- 拍照 ----------
    function shutterSound() {
      try {
        if (typeof Fx !== "undefined" && Fx.isOn && !Fx.isOn()) return;
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        const ctx = shutterSound.ctx || (shutterSound.ctx = new AC()), n = Math.floor(ctx.sampleRate * 0.09), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
        const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; g.gain.value = 0.35; src.connect(g); g.connect(ctx.destination); src.start();
      } catch (e) { /* 沒聲音就算了 */ }
    }
    function thumb() { // 同一個瞬間畫一次再讀，不用一直保留畫面緩衝
      renderer.render(scene, camera);
      const gl = renderer.domElement, s = Math.min(gl.width, gl.height), c = document.createElement("canvas"); c.width = c.height = 240;
      c.getContext("2d").drawImage(gl, (gl.width - s) / 2, (gl.height - s) / 2, s, s, 0, 0, 240, 240);
      return c;
    }
    function shoot() {
      if (!cam.on || P.paused || cam.cool > 0) return;
      cam.cool = 0.9; shutterSound();
      flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go");
      const c = pickTarget(48);
      if (!c) { say("畫面裡沒有動物，走近一點再拍"); return; }
      // 山坡或牆壁擋住就拍不到（只算地形，樹和欄柵不算，隔著柵欄拍不會失敗）
      rc.set(camera.position, center(c.e).clone().sub(camera.position).normalize());
      const hit = rc.intersectObject(world.terrain, false)[0];
      if (hit && hit.distance < c.d - 1.2) { say("被山坡擋住了，換個位置再拍"); return; }
      const r = evaluate(c), a = c.e.a, name = a.nameClean || a.name;
      const canvas = thumb(), img = canvas.toDataURL("image/webp", 0.55);
      const old = st.best[a.id], better = !old || r.score > old.score;
      if (better) st.best[a.id] = { score: r.score, stars: r.stars, t: Date.now() };
      st.album.unshift({ id: a.id, name, stars: r.stars, score: r.score, t: Date.now(), img });
      if (st.album.length > MAX_ALBUM) { // 相簿滿了：丟掉星等最低、最舊的一張
        let k = st.album.length - 1, lo = 9; st.album.forEach((p, i) => { if (p.stars <= lo) { lo = p.stars; k = i; } }); st.album.splice(k, 1);
      }
      save(st);
      // 接圖鑑：拍到就蓋護照章；三星升到至少銀星
      try { Progress.seen(a.id); W.actors.refresh(a.id); W.ui.drawCount && W.ui.drawCount(); if (r.stars === 3) W.mastery.silver(a.id, name); } catch (e) { /* 圖鑑接不上也要讓照片出來 */ }
      polaroid(canvas, name, r, better && old);
      if (W.photo && W.photo.onShot) try { W.photo.onShot({ entry: c.e, stars: r.stars, score: r.score }); } catch (e) { /* 任務判定出錯不影響拍照 */ }
      say(r.tip); try { if (grade() === "low" && Speak.ok()) Speak.say(r.tip); } catch (e) { /* 沒朗讀就算了 */ }
      if (r.stars === 3) try { Fx.right && Fx.right(); } catch (e) { /* 沒音效就算了 */ }
    }
    function polaroid(canvas, name, r, improved) {
      const p = document.createElement("div"); p.className = "gz-polaroid";
      const im = document.createElement("img"); im.src = canvas.toDataURL("image/jpeg", 0.8); im.alt = "拍到的" + name;
      const cap = document.createElement("div"); cap.className = "cap";
      cap.innerHTML = "<b></b><span>" + "⭐".repeat(r.stars) + "☆".repeat(3 - r.stars) + "　" + r.score + " 分" + (improved ? "　新紀錄" : "") + "</span>";
      cap.firstChild.textContent = name;
      p.append(im, cap); stage.appendChild(p);
      p.onclick = () => p.remove(); setTimeout(() => p.classList.add("out"), 3800); setTimeout(() => p.remove(), 4500);
    }

    // ---------- 相簿 ----------
    function openAlbum() {
      if (P.paused) return;
      let d = document.getElementById("gz-albumdlg");
      if (!d) { d = document.createElement("dialog"); d.id = "gz-albumdlg"; d.setAttribute("aria-label", "拍照相簿"); d.innerHTML = '<div class="dlg-in" id="gz-albumbody"></div>'; stage.appendChild(d); d.addEventListener("close", () => { P.paused = false; }); d.addEventListener("click", (ev) => { if (ev.target === d) d.close(); }); }
      const best = Object.values(st.best), s3 = best.filter((b) => b.stars === 3).length;
      const body = document.getElementById("gz-albumbody");
      body.innerHTML = '<div class="dlg-bar"><button class="btn" id="gz-alx">關閉 ✕</button></div><h2 style="margin:0 0 4px">📷 我的相簿</h2><p style="margin:0 0 10px">拍過 ' + best.length + " 種動物，其中 " + s3 + " 種拿到三星。這裡留著最近的 " + MAX_ALBUM + " 張。</p><div class=\"gz-grid\"></div>";
      const grid = body.querySelector(".gz-grid");
      if (!st.album.length) grid.textContent = "還沒有照片，按 C 舉起相機，走近動物拍一張吧！";
      st.album.forEach((p) => {
        const f = document.createElement("figure"), im = document.createElement("img"), cp = document.createElement("figcaption");
        im.src = p.img; im.alt = "拍到的" + p.name; cp.textContent = p.name + "　" + "⭐".repeat(p.stars);
        f.append(im, cp); grid.appendChild(f);
      });
      document.getElementById("gz-alx").onclick = () => d.close();
      P.paused = true; d.showModal();
    }

    // ---------- 按鈕、鍵盤、每格更新 ----------
    document.getElementById("gz-shutter").onclick = shoot;
    document.getElementById("gz-zi").onclick = () => setZoom(cam.zoom + 0.2);
    document.getElementById("gz-zo").onclick = () => setZoom(cam.zoom - 0.2);
    document.getElementById("gz-vx").onclick = () => setCam(false);
    document.getElementById("gz-album").onclick = openAlbum;
    const cb = document.getElementById("w-cam"); if (cb) cb.onclick = () => setCam(!cam.on);
    addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest("input,textarea,select")) return;
      if (W.ui.open) return;
      if (e.code === "KeyC") setCam(!cam.on); else if (e.code === "KeyF" && cam.on) shoot();
    });
    renderer.domElement.addEventListener("wheel", (e) => { if (cam.on) setZoom(cam.zoom - e.deltaY * 0.0012); }, { passive: true });
    let last = performance.now();
    (function loop(now) { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (cam.cool > 0) cam.cool -= dt; tickYawn(dt); requestAnimationFrame(loop); })(last);
    W.photo = { st, setCam, shoot, evaluate, pickTarget, cam }; // 自動測試與除錯用
  }
})();
