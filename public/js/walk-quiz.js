/* 3D 散步的「遠遠看到動物」小問答，走到離動物 7～15 公尺時，上方跳出二選一：
   ・一般題：牠吃植物還是吃肉（用食性欄位 dietKey）
   ・保育紅綠燈：需要保護的動物（極危、瀕危、易危）住在哪裡（用棲地欄位，只問原文只寫一種棲地的）
   答完給一句白話回饋；一般題同一隻一天問一次，守護題答對就永久記起來；全園至少隔 70 秒，不擋住操作。
   進到有瀕危動物的館區會提醒一次。答對會讓那隻動物升銀星（WalkMastery）。
   WalkQuiz.create(ui, actors, player, ctx) 回 { update(dt) }；ctx = { world, map, mastery, busy }；紀錄存 localStorage zoo-walk-quiz（隔天重來）。 */
window.WalkQuiz = (function () {
  "use strict";
  const KEY = "zoo-walk-quiz";
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const NEAR = 15, PROMPT = 7, GAP = 70, WAIT = 14; // 公尺、公尺、秒、秒（沒回答就自己收起來）
  const RISK = ["CR", "EN", "VU"];

  function create(ui, actors, player, ctx) {
    const { world, map, mastery } = ctx, busy = ctx.busy || (() => false);
    let st = { day: today(), done: {}, right: 0, tried: 0 };
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.day === st.day) st = Object.assign(st, s); } catch (e) { /* 無痕模式 */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 忽略 */ } };
    const bar = document.createElement("div"); bar.className = "w-quiz"; bar.hidden = true; bar.setAttribute("role", "group");
    document.body.appendChild(bar);
    let cd = 20, show = 0, cur = null, kind = "", answered = false, zoneSeen = {}, lastZone = 0; // 剛進園 20 秒內不問，先讓人看看周圍

    const risky = (a) => RISK.includes(a.cons_code);
    const canGuard = (a) => risky(a) && a.habitatClear && a.habitatInfo && !mastery.hasGuard(a.id) && !st.done[a.id];
    const canDiet = (a) => (a.dietKey === "plant" || a.dietKey === "meat") && !st.done[a.id];

    function hide(gap) { bar.hidden = true; cur = null; show = 0; cd = gap; }
    function other(a) { // 另一個一定不對的棲地：原文裡完全沒提到的
      const pool = Zoo.HABITATS.filter((h) => h.id !== a.habitatInfo.id && !h.re.test((a.habitat || "") + " " + (a.distribution || "")));
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    }
    function ask(e, k) {
      const a = e.a;
      let opts;
      if (k === "guard") {
        const wrong = other(a); if (!wrong) { st.done[a.id] = 1; cd = 2; return; }
        opts = [a.habitatInfo, wrong].sort(() => Math.random() - 0.5).map((h) => ({ key: h.id, label: h.emoji + " " + h.name }));
      } else opts = [{ key: "plant", label: "🌿 吃植物" }, { key: "meat", label: "🍖 吃肉" }];
      cur = e; kind = k; answered = false; show = WAIT;
      const head = k === "guard" ? "🚦 「" + Zoo.esc(a.nameClean) + "」是需要保護的動物（" + Zoo.esc(a.cons.name) + "）！牠住在哪裡？" : "👀 遠遠看到「" + Zoo.esc(a.nameClean) + "」！猜猜看，牠吃什麼？";
      bar.innerHTML = '<div class="zy w-quiz-q">' + head + '</div><div class="w-quiz-b">' + opts.map((o) => '<button class="btn zy" data-k="' + o.key + '">' + o.label + "</button>").join("") + "</div>";
      bar.hidden = false;
      bar.querySelectorAll("button").forEach((b) => { b.onclick = () => answer(b.dataset.k); });
    }
    function answer(key) {
      if (answered || !cur) return; answered = true;
      const a = cur.a; let ok, msg;
      if (kind === "guard") {
        ok = key === a.habitatInfo.id;
        msg = ok ? "答對了！守住" + a.habitatInfo.name + "，牠才有家。" : "差一點！牠住在" + a.habitatInfo.name + "。";
        if (ok) mastery.guard(a.id, a.nameClean);
      } else {
        ok = key === a.dietKey;
        msg = (ok ? "答對了！" : "差一點！") + "牠" + (a.dietKey === "plant" ? "吃植物，是草食動物。" : "吃肉，是肉食動物。");
        if (ok) mastery.silver(a.id, a.nameClean);
      }
      st.done[a.id] = 1; st.tried++; if (ok) st.right++; save();
      if (Fx.isOn()) (ok ? Fx.right : Fx.wrong)();
      bar.innerHTML = '<div class="zy w-quiz-q ' + (ok ? "ok" : "no") + '">' + msg + "</div>";
      show = 3.6;
    }
    function zoneHint() { // 走進有瀕危動物的館區，提醒一次
      const zi = world.zoneIdxAt(player.x, player.z);
      if (zi === lastZone) return; lastZone = zi;
      const key = map.zoneOrder[zi - 1]; if (!key || zoneSeen[key]) return;
      const n = actors.entries.filter((e) => e.zone === key && risky(e.a) && !mastery.hasGuard(e.a.id)).length;
      zoneSeen[key] = 1;
      if (n) ui.say("🚦 這個館區有 " + n + " 種需要保護的動物，走近看看，答對就能守護牠們");
    }
    function update(dt) {
      if (!bar.hidden) { // 問題出現中：時間到、被打開卡片或走太近（會跳出看動物的提示）就收起來
        show -= dt;
        const e = cur;
        if (ui.open || player.paused || (e && Math.hypot(e.x - player.x, e.z - player.z) < PROMPT - 1 && !answered)) hide(answered ? GAP : 25);
        else if (show <= 0) hide(answered ? GAP : 30);
        return;
      }
      if (!ui.open && !player.paused) zoneHint();
      cd -= dt;
      if (cd > 0 || ui.open || player.paused || busy()) return;
      const seen = Progress.get().seen;
      let g = null, gd = NEAR, d0 = null, dd = NEAR;
      for (const e of actors.entries) {
        const a = e.a; if (!e.obj) continue;
        const d = Math.hypot(e.x - player.x, e.z - player.z); if (d >= NEAR || d <= PROMPT) continue;
        if (canGuard(a) && d < gd) { gd = d; g = e; }
        if (!seen[a.id] && canDiet(a) && d < dd) { dd = d; d0 = e; }
      }
      if (g) ask(g, "guard"); else if (d0) ask(d0, "diet"); else cd = 1.5;
    }
    return { update, stats: () => st };
  }
  return { create };
})();
