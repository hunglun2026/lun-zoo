/* 3D 散步的「保育員餵食」：小朋友不能自己餵動物，只能在旁邊看保育員餵、看動物吃東西，再學到牠吃什麼。
   在動物卡按「看保育員餵食」，保育員就走到那隻動物旁邊餵，餵完跳出介紹。餵食是遊戲裡的示意，不是動物園真實的時刻表。
   WalkKeeper.create(scene, world, actors, player, hooks) 回 { feed(entry), update(dt, t), marker(), get active() }
   hooks = { say(文字), watched(entry) } */
window.WalkKeeper = (function () {
  "use strict";
  const T = THREE;
  const SHOW = 8.5;
  const FOOD = { plant: "#62b04a", meat: "#b5483a", omni: "#e0a84a" };
  const foodGeo = new T.BoxGeometry(0.2, 0.2, 0.2);
  const M = (c) => new T.MeshLambertMaterial({ color: c, flatShading: true });

  function buildKeeper() { // 穿綠色制服、戴帽子、提著桶子的保育員
    const g = new T.Group();
    const add = (geo, c, x, y, z, p) => { const o = new T.Mesh(geo, M(c)); o.position.set(x, y, z); (p || g).add(o); o.castShadow = true; return o; };
    add(new T.CapsuleGeometry(0.34, 0.5, 4, 10), "#2f7d5b", 0, 1.05, 0);
    add(new T.SphereGeometry(0.3, 12, 10), "#e9bf98", 0, 1.78, 0);
    add(new T.CylinderGeometry(0.3, 0.32, 0.18, 14), "#245f46", 0, 2.02, 0);
    add(new T.BoxGeometry(0.5, 0.05, 0.3), "#245f46", 0, 1.95, 0.3);
    add(new T.SphereGeometry(0.045, 6, 6), "#222", 0.11, 1.8, 0.27); add(new T.SphereGeometry(0.045, 6, 6), "#222", -0.11, 1.8, 0.27);
    const mk = (x, y) => { const p = new T.Group(); p.position.set(x, y, 0); g.add(p); return p; };
    const legL = mk(0.14, 0.62), legR = mk(-0.14, 0.62), armL = mk(0.42, 1.35), armR = mk(-0.42, 1.35);
    [legL, legR].forEach((p) => add(new T.BoxGeometry(0.2, 0.62, 0.22), "#5a5a4a", 0, -0.3, 0, p));
    [armL, armR].forEach((p) => add(new T.BoxGeometry(0.15, 0.55, 0.15), "#e9bf98", 0, -0.25, 0, p));
    add(new T.CylinderGeometry(0.22, 0.18, 0.3, 10), "#d9d9d9", 0, -0.55, 0.12, armL); // 左手提的桶子
    g.userData = { armL, armR };
    return g;
  }

  function create(scene, world, actors, player, hooks) {
    let ev = null, bits = [];

    function feed(e) { // 保育員從動物旁邊的一側走出來，直接開始餵
      if (ev || !e.obj) return false;
      const kx = e.x + Math.cos(e.ang) * 2.4, kz = e.z - Math.sin(e.ang) * 2.4;
      const k = buildKeeper(); k.position.set(kx, world.heightAt(kx, kz), kz);
      k.rotation.y = Math.atan2(e.x - kx, e.z - kz);
      scene.add(k);
      ev = { e, k, kx, kz, t: 0, shown: 0 };
      hooks.say("🍽️ 保育員正在餵「" + e.a.nameClean + "」，我們在旁邊安靜看就好。");
      return true;
    }
    function finish() {
      scene.remove(ev.k);
      bits.forEach((b) => scene.remove(b.m)); bits = [];
      if (ev.e.fig && ev.e.fig.g) ev.e.fig.g.rotation.x = 0;
      const done = ev; ev = null;
      hooks.watched(done.e);
    }
    function spawnBit(e) { // 一塊食物從保育員手上飛到動物嘴邊
      const m = new T.Mesh(foodGeo, M(FOOD[e.a.dietKey] || FOOD.omni));
      m.castShadow = true; scene.add(m);
      const y0 = world.heightAt(ev.kx, ev.kz) + 1.2, y1 = world.heightAt(e.x, e.z) + 0.8;
      bits.push({ m, t: 0, x0: ev.kx, z0: ev.kz, y0, x1: e.x + (Math.random() - 0.5) * 0.8, z1: e.z + (Math.random() - 0.5) * 0.8, y1 });
    }

    function update(dt) {
      if (!ev) return;
      if (!ev.e.obj) { scene.remove(ev.k); bits.forEach((b) => scene.remove(b.m)); bits = []; ev = null; return; } // 動物被收掉了
      ev.t += dt;
      const { k, e } = ev;
      k.userData.armR.rotation.x = -1.3 + Math.sin(ev.t * 6) * 0.5; // 揮手丟食物
      if (ev.t > ev.shown * 0.9 && ev.shown < 7) { spawnBit(e); ev.shown++; }
      e.fig.g.rotation.x = ev.t > 1.2 ? Math.sin(ev.t * 7) * 0.09 + 0.08 : 0; // 低頭吃
      bits = bits.filter((b) => {
        b.t += dt / 0.9;
        const u = Math.min(1, b.t);
        b.m.position.set(b.x0 + (b.x1 - b.x0) * u, b.y0 + (b.y1 - b.y0) * u + Math.sin(u * Math.PI) * 1.6, b.z0 + (b.z1 - b.z0) * u);
        b.m.rotation.x += dt * 8;
        if (u >= 1) { scene.remove(b.m); return false; }
        return true;
      });
      if (ev.t > SHOW) finish();
    }
    return { feed, update, marker: () => null, get active() { return !!ev; } };
  }
  return { create };
})();
