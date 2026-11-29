/* 3D 散步的「遠遠看到動物」小問答：走到離動物 7～15 公尺時，上方跳出二選一「牠吃植物還是吃肉？」。
   只用動物資料原本的食性欄位（dietKey），答完給一句白話回饋；同一隻一天只問一次，全園至少隔 70 秒，不擋住操作。
   WalkQuiz.create(ui, actors, player) 回 { update(dt) }；紀錄存 localStorage zoo-walk-quiz（隔天重來）。 */
window.WalkQuiz = (function () {
  "use strict";
  const KEY = "zoo-walk-quiz";
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  const NEAR = 15, PROMPT = 7, GAP = 70, WAIT = 14; // 公尺、公尺、秒、秒（沒回答就自己收起來）

  function create(ui, actors, player) {
    let st = { day: today(), done: {}, right: 0, tried: 0 };
    try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.day === st.day) st = Object.assign(st, s); } catch (e) { /* 無痕模式 */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 忽略 */ } };
    const bar = document.createElement("div"); bar.className = "w-quiz"; bar.hidden = true; bar.setAttribute("role", "group");
    document.body.appendChild(bar);
    let cd = 20, show = 0, cur = null, answered = false; // 剛進園 20 秒內不問，先讓人看看周圍

    function hide(gap) { bar.hidden = true; cur = null; show = 0; cd = gap; }
    function ask(e) {
      cur = e; answered = false; show = WAIT;
      const a = e.a;
      bar.innerHTML = '<div class="zy w-quiz-q">👀 遠遠看到「' + Zoo.esc(a.nameClean) + '」！猜猜看，牠吃什麼？</div>' +
        '<div class="w-quiz-b"><button class="btn" data-k="plant">🌿 吃植物</button><button class="btn" data-k="meat">🍖 吃肉</button></div>';
      bar.hidden = false;
      bar.querySelectorAll("button").forEach((b) => { b.onclick = () => answer(b.dataset.k); });
    }
    function answer(k) {
      if (answered || !cur) return; answered = true;
      const a = cur.a, ok = k === a.dietKey, name = a.dietKey === "plant" ? "吃植物，是草食動物" : "吃肉，是肉食動物";
      st.done[a.id] = 1; st.tried++; if (ok) st.right++; save();
      if (Fx.isOn()) (ok ? Fx.right : Fx.wrong)();
      bar.innerHTML = '<div class="zy w-quiz-q ' + (ok ? "ok" : "no") + '">' + (ok ? "答對了！" : "差一點！") + "牠" + name + "。</div>";
      show = 3.6;
    }
    function update(dt) {
      if (!bar.hidden) { // 問題出現中：時間到、被打開卡片或走太近（會跳出看動物的提示）就收起來
        show -= dt;
        const e = cur;
        if (ui.open || player.paused || (e && Math.hypot(e.x - player.x, e.z - player.z) < PROMPT - 1 && !answered)) hide(answered ? GAP : 25);
        else if (show <= 0) hide(answered ? GAP : 30);
        return;
      }
      cd -= dt;
      if (cd > 0 || ui.open || player.paused) return;
      const seen = Progress.get().seen;
      let best = null, bd = NEAR;
      for (const e of actors.entries) {
        const a = e.a; if (!e.obj || st.done[a.id] || seen[a.id] || (a.dietKey !== "plant" && a.dietKey !== "meat")) continue;
        const d = Math.hypot(e.x - player.x, e.z - player.z);
        if (d < bd && d > PROMPT) { bd = d; best = e; }
      }
      if (best) ask(best); else cd = 1.5;
    }
    return { update, stats: () => st };
  }
  return { create };
})();
