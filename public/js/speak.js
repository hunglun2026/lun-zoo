/* 朗讀：包瀏覽器內建的 speechSynthesis（不用下載音檔、不用註冊服務）。只管「念出來」，念什麼由各頁決定。
   Speak.say(items)：items 是字串，或 [[文字, 要亮起的元素], ...]，一段一段念，念到哪段那段加 .reading 黃底
   Speak.btn(getItems, label)：做一顆 🔈 按鈕，按了念、再按停；這台裝置沒有中文聲音時按鈕會說明，不會像壞掉
   Speak.auto(on)：這個遊戲要不要自動念題（學生按過一次喇叭才打開，全班平板才不會一進來就一起出聲）
   語速跟著年級（Zoo.grade）：低年級慢一點、高年級快一點。 */
window.Speak = (function () {
  "use strict";
  const has = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const RATE = { low: 0.85, mid: 1, high: 1.1 };
  let zh = null, en = null, noZh = false, token = 0, autoOn = false;

  // ---- 預先產好的自然語音（Gemini TTS 離線產成 m4a 靜態檔，網站裡不放任何密碼）----
  // 檔名由「要念的文字」算出，文字一改就對不上，會自動退回瀏覽器朗讀，不會念錯。沒有音檔的文字照舊用瀏覽器念
  const VQ = (document.currentScript && document.currentScript.src.split("?")[1]) || "";
  let clips = null, clipsP = null, clipStop = null;
  function hashText(s) { // 兩組 FNV-1a 32 位元湊成 16 碼十六進位（scripts/build-narration.py 用同一套）
    let a = 0x811c9dc5, b = 0x9dc5811c;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x01000193) >>> 0; }
    return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
  }
  function loadClips() {
    if (!clipsP) {
      clipsP = typeof Audio === "undefined" || typeof fetch === "undefined" ? Promise.resolve(null)
        : fetch("/audio/manifest.json?" + VQ).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
          clips = new Set((j && j.keys) || []);
          document.querySelectorAll(".spk").forEach(drawBtn);
        });
    }
    return clipsP;
  }
  // 全頁共用「一個」Audio 元件：iOS 只讓「被手指點過開通的元件」之後再出聲，每段都 new Audio() 會被靜音
  // （連續播下一段、自動念題都沒有手指在點，所以一定要重複用同一個）
  let player = null;
  const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function playClip(key) { // 回 true＝念完了（或被停掉）；false＝沒播起來，改用瀏覽器朗讀
    return new Promise((done) => {
      const a = player || (player = new Audio());
      let started = false, fin = false;
      const end = (ok) => { if (fin) return; fin = true; clearTimeout(wd); a.onplaying = a.onended = a.onerror = null; clipStop = null; done(ok); };
      // 保險：音檔載入卡住就放棄，改用瀏覽器朗讀，不讓整串朗讀停在這
      const wd = setTimeout(() => { if (!started) { a.pause(); end(false); } }, 6000);
      clipStop = () => { a.pause(); end(true); };
      a.onplaying = () => { started = true; clearTimeout(wd); };
      a.onended = () => end(true);
      a.onerror = () => end(started);
      a.src = "/audio/v1/" + key + ".m4a";
      const p = a.play();
      if (p && p.catch) p.catch(() => end(false));
    });
  }

  // 第一次碰畫面就「開通」：播一小段無聲音檔、念一個無聲的空字。之後這個頁面才可以在沒有手指的時候出聲
  let unlocked = false;
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    try {
      const a = player || (player = new Audio());
      a.src = SILENT;
      const p = a.play();
      if (p && p.then) p.then(() => a.pause()).catch(() => { unlocked = false; });
    } catch (e) { unlocked = false; }
    if (has) try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    } catch (e) { /* 開通失敗不影響，按喇叭時還是會念 */ }
  }
  ["pointerdown", "touchend", "click", "keydown"].forEach((ev) => addEventListener(ev, unlock, { capture: true, passive: true }));

  // 挑聲音：台灣中文優先，其次其他中文（排除粵語）；名字有 Natural／Online／Google 的通常比較自然
  // Android 有的把中文標成 cmn-TW、cmn-Hant-TW，語言碼可能用底線，所以都要認
  const vlang = (v) => String(v.lang || "").replace("_", "-");
  const isZh = (v) => (/^(zh|cmn)(-|$)/i.test(vlang(v)) || /chinese|mandarin|中文|國語|普通話/i.test(v.name)) && !/HK|yue|cantonese|粵|廣東/i.test(vlang(v) + v.name);
  const score = (v) => (/TW|Hant|taiwan|台灣|臺灣/i.test(vlang(v) + v.name) ? 4 : 0) + (/natural|online|google/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
  const best = (list) => list.sort((a, b) => score(b) - score(a))[0] || null;
  function pickVoices() {
    const vs = speechSynthesis.getVoices();
    if (!vs.length) return;
    zh = best(vs.filter(isZh));
    en = best(vs.filter((v) => /^en[-_]US/i.test(v.lang))) || best(vs.filter((v) => /^en/i.test(v.lang)));
    noZh = !zh;
    document.querySelectorAll(".spk").forEach(drawBtn);
  }
  if (has) {
    pickVoices();
    speechSynthesis.addEventListener("voiceschanged", pickVoices);
    // Android Chrome 的聲音清單常常一開始是空的，voiceschanged 也不一定會來；每 0.25 秒看一次，最多 5 秒
    let tries = 0;
    const poll = setInterval(() => {
      if (speechSynthesis.getVoices().length || ++tries > 20) { clearInterval(poll); pickVoices(); }
    }, 250);
  }

  // 念之前整理文字：emoji 不念、遮住的名字念「牠」；多音字換成同音字，確保念台灣的讀音
  const PRON = [
    [/長頸鹿/g, "常頸鹿"], [/棲/g, "妻"], [/鴞/g, "梟"], [/○○/g, "牠"], [/（名稱待確認）/g, ""],
  ];
  function clean(t) {
    // 低年級畫面有注音，從畫面抓的文字會夾著注音符號，要先拿掉
    let s = String(t || "").replace(/<rt>.*?<\/rt>/g, "").replace(/<[^>]+>/g, "")
      .replace(/[\p{Extended_Pictographic}️‍ㄅ-ㄯˇˊˋ˙]/gu, "");
    PRON.forEach(([re, to]) => { s = s.replace(re, to); });
    return s.replace(/\s+/g, " ").trim();
  }
  // 長段落切成句子再念：Chrome 一次念太長會念到一半自己停掉
  const sentences = (s) => s.split(/(?<=[。！？!?；;])/).map((x) => x.trim()).filter(Boolean);

  function stop() {
    token++;
    if (clipStop) clipStop();
    if (has) speechSynthesis.cancel();
    document.querySelectorAll(".reading").forEach((e) => e.classList.remove("reading"));
    document.querySelectorAll(".spk.on").forEach((b) => b.classList.remove("on"));
  }

  // 回 true＝有念出來；false＝這句念不出來（沒聲音、被系統丟掉）
  // 三道保險：① 指定的聲音失敗就改只給語言碼讓系統自己挑重試一次 ② 太久沒結束（有的手機 onend 不會來）強制往下
  // ③ 沒念出任何聲音（沒有 onstart）就算失敗，讓畫面能提醒，不是靜悄悄什麼都沒發生
  function utter(text, lang, noVoice) {
    return new Promise((done) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = noVoice ? null : lang === "en" ? en : zh;
      if (v) u.voice = v;
      u.lang = v ? v.lang : lang === "en" ? "en-US" : "zh-TW";
      u.rate = RATE[Zoo.grade()] || 1;
      let started = false, fin = false;
      const end = (ok) => { if (fin) return; fin = true; clearTimeout(wd); done(ok); };
      const wd = setTimeout(() => { speechSynthesis.cancel(); end(started); }, Math.max(5000, text.length * 600) / u.rate);
      u.onstart = () => { started = true; };
      u.onend = () => end(true);
      u.onerror = (e) => {
        if (fin) return;
        if (e && (e.error === "interrupted" || e.error === "canceled")) return end(true); // 被我們自己停掉，不是失敗
        if (v && !started) { fin = true; clearTimeout(wd); utter(text, lang, true).then(done); return; }
        end(false);
      };
      speechSynthesis.resume(); // 有的 Android 取消後會卡在「暫停」，不叫醒就永遠不出聲
      speechSynthesis.speak(u);
    });
  }

  // 依序念每一段；中途被 stop() 或念別的就不再往下
  async function say(items, lang) {
    if (!has && !(typeof Audio !== "undefined")) return;
    stop();
    const my = token;
    if (has) await sleep(60); // Android／iOS：cancel() 後立刻 speak() 新的會被一起吃掉，隔一下才穩
    const list = typeof items === "string" ? [[items, null]] : items;
    for (const [text, elx] of list) {
      const s = lang === "en" ? String(text || "").trim() : clean(text);
      if (!s) continue;
      if (elx) elx.classList.add("reading");
      let played = false;
      if (lang !== "en") {
        await loadClips();
        if (my !== token) return;
        const key = clips && hashText(s);
        if (key && clips.has(key)) played = await playClip(key);
      }
      if (!played && has) for (const part of lang === "en" ? [s] : sentences(s)) {
        if (my !== token) return;
        if (!(await utter(part, lang))) { failed(); if (elx) elx.classList.remove("reading"); return; }
      }
      if (elx) elx.classList.remove("reading");
      if (my !== token) return;
    }
    if (my === token) document.querySelectorAll(".spk.on").forEach((b) => b.classList.remove("on"));
  }

  // 念不出來時讓喇叭鈕變成 🔇 兩秒並說明原因（手機看不到 title，改用 aria-label 與短暫換字）
  function failed() {
    document.querySelectorAll(".spk.on").forEach((b) => {
      b.classList.remove("on");
      const old = b.textContent;
      b.textContent = "🔇";
      b.setAttribute("aria-label", "這台裝置念不出來，請檢查是否靜音或有安裝中文語音");
      setTimeout(() => { b.textContent = old; b.setAttribute("aria-label", b.dataset.label); }, 2500);
    });
  }
  // 不再因為「清單裡找不到中文聲音」就把喇叭鈕停用：有些手機清單不完整但其實能念，按了才知道
  function drawBtn(b) {
    if (b.dataset.lang === "en") b.hidden = !has || !en;
    b.disabled = !has && !(clips && clips.size) && b.dataset.lang !== "en";
    b.title = b.disabled ? "這台瀏覽器不支援朗讀" : b.dataset.label;
  }
  function btn(getItems, label, lang) {
    loadClips();
    const b = document.createElement("button");
    b.type = "button";
    b.className = "spk";
    b.textContent = lang === "en" ? "🔈 英文" : "🔈";
    b.dataset.label = label || "念給我聽";
    if (lang) b.dataset.lang = lang;
    b.setAttribute("aria-label", b.dataset.label);
    b.onclick = (e) => {
      e.stopPropagation();
      if (b.classList.contains("on")) { stop(); return; }
      say(getItems(), lang);
      b.classList.add("on");
      autoOn = true; // 學生自己按過喇叭，之後的題目就自動念
    };
    drawBtn(b);
    return b;
  }

  addEventListener("pagehide", stop);
  return {
    say, stop, btn, clean, hashText,
    ok: () => has && !noZh,
    auto: (on) => { if (on !== undefined) autoOn = on; return autoOn; },
  };
})();
