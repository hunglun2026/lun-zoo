/* 3D 散步的圖鑑星等：每種動物三階。
   🥉 銅：走近看過牠（護照有章）；🥈 銀：答對牠的小問答，或看過保育員餵牠；🥇 金：打開「看完整介紹」讀過。
   另外記「守護」：答對瀕危動物住哪裡的題目（保育紅綠燈）。紀錄存 localStorage zoo-walk-mastery，不會隔天重來。
   WalkMastery.get() 回 { tier(id)、silver(id)、gold(id)、guard(id)、hasGuard(id)、line(id)、counts(animals)、onUp(fn) } */
window.WalkMastery = (function () {
  "use strict";
  const KEY = "zoo-walk-mastery";
  const NAMES = ["", "🥉 銅星", "🥈 銀星", "🥇 金星"];
  let st = { silver: {}, gold: {}, guard: {} }, notify = null;
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && typeof s === "object") st = Object.assign(st, s); } catch (e) { /* 無痕模式 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 忽略 */ } };
  const seen = (id) => !!Progress.get().seen[id];
  const tier = (id) => (st.gold[id] ? 3 : st.silver[id] ? 2 : seen(id) ? 1 : 0);
  function up(kind, id, name) {
    const before = tier(id);
    if (st[kind][id]) return;
    st[kind][id] = 1; save();
    const now = tier(id);
    if (now > before && notify) notify(NAMES[now] + "！「" + name + "」升級了");
  }
  return {
    get: () => ({
      tier, name: (t) => NAMES[t],
      silver: (id, name) => up("silver", id, name || ""), gold: (id, name) => up("gold", id, name || ""),
      guard: (id, name) => { st.guard[id] = 1; up("silver", id, name || ""); save(); },
      hasGuard: (id) => !!st.guard[id],
      line: (id) => { const t = tier(id); return (t ? NAMES[t] : "還沒看過") + (t < 3 ? "　🥈 答對問答或看餵食　🥇 讀完整介紹" : ""); },
      counts: (animals) => { const c = [0, 0, 0, 0]; animals.forEach((a) => { c[tier(a.id)]++; }); return { bronze: c[1], silver: c[2], gold: c[3], guard: Object.keys(st.guard).length }; },
      onUp: (fn) => { notify = fn; },
    }),
  };
})();
