/* 3D 散步的遊園列車：真實地圖有「列車總站」與「鳥園車站」兩個站，各擺一列彩色積木小火車與月台。
   走到站旁會跳出「搭列車去另一站」，按下去畫面淡出、傳送過去、淡入。是遊戲示意的交通，不代表真實營運時間。
   WalkTrain.create(scene, world, player, map, ui) 回 { update(dt), open }。 */
window.WalkTrain = (function () {
  "use strict";
  const NEAR = 9, FAR = 14;

  function create(scene, world, player, map, ui) {
    const T = THREE, byK = (k) => map.landmarks.find((l) => l.k === k);
    const defs = [byK("train") && Object.assign({}, byK("train"), { n: "列車總站" }), byK("birdstop") && Object.assign({}, byK("birdstop"), { n: "鳥園車站" })].filter(Boolean);
    if (defs.length < 2) return { update() {}, open: false };
    const mat = (c) => new T.MeshLambertMaterial({ color: c });
    const free = (x, z) => { // 站名點本身可能在建築裡，往外找最近的空地
      for (let r = 0; r <= 16; r += 2) for (let a = 0; a < 6.28; a += 0.8) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!world.blocked(px, pz) && world.typeAt(px, pz) !== world.WATER) return [px, pz]; }
      return [x, z];
    };
    const stops = defs.map((d) => {
      const [x, z] = free(d.x, d.z), y = world.heightAt(x, z), g = new T.Group(); g.position.set(x, y, z); scene.add(g);
      const box = (w, h, dd, c, px, py, pz) => { const m = new T.Mesh(new T.BoxGeometry(w, h, dd), mat(c)); m.position.set(px, py, pz); m.castShadow = true; g.add(m); return m; };
      box(2.4, 1.1, 11, "#8d6a45", 0, 0.55, 0); // 月台
      [-5, 5].forEach((pz) => [-1, 1].forEach((px) => box(0.2, 3, 0.2, "#6b4a2b", px, 2.1, pz)));
      box(3, 0.25, 11.6, "#4f9a54", 0, 3.7, 0); // 月台頂棚
      const cars = [["#e07a3f", 3.4], ["#e8a13a", 3.0], ["#3a8fd9", 3.0], ["#4f9a54", 3.0]];
      let off = -4.6;
      cars.forEach(([c, len], i) => {
        const cz = off + len / 2 + (i === 0 ? 0 : 0.2); off = cz + len / 2;
        box(2.1, 1.7, len, c, 3.4, 1.2, cz); box(2.15, 0.25, len + 0.1, "#fff3d6", 3.4, 2.15, cz);
        if (i === 0) { box(0.7, 1.2, 0.7, "#444", 3.4, 2.9, cz - 0.9); box(1.6, 0.7, 0.9, "#ffd966", 3.4, 2.05, cz + len / 2 - 0.4); }
        else [-1, 1].forEach((s) => box(0.05, 0.7, len * 0.6, "#bfe4f2", 3.4 + s * 1.07, 1.5, cz));
      });
      return { name: d.n, x: x + 1.8, z, face: Math.atan2(d.x - x, -(d.z - z)), spot: [x - 4, z] };
    });

    const bar = document.createElement("div"); bar.className = "w-quiz w-train"; bar.hidden = true; document.body.appendChild(bar);
    const fade = document.createElement("div"); fade.className = "w-fade"; document.body.appendChild(fade);
    let at = -1, quiet = -1, riding = false;
    function show(i) {
      at = i; const to = stops[1 - i];
      bar.innerHTML = '<div class="zy w-quiz-q">🚂 遊園列車停在這裡</div><div class="w-quiz-b"><button class="btn primary zy" id="wt-go">搭到「' + to.name + '」</button></div>';
      bar.hidden = false; bar.querySelector("#wt-go").onclick = () => ride(1 - i);
    }
    function ride(to) {
      if (riding) return; riding = true; bar.hidden = true; player.paused = true; fade.classList.add("on");
      setTimeout(() => {
        const s = stops[to]; player.teleport(s.spot[0], s.spot[1], Math.PI / 2);
        quiet = to; // 剛到站不要又跳出「搭回去」
        setTimeout(() => { fade.classList.remove("on"); player.paused = false; riding = false; at = -1; ui.say("🚂 到「" + s.name + "」了"); }, 500);
      }, 650);
    }
    function update() {
      if (riding) return;
      if (ui.open || player.paused) { if (!bar.hidden) { bar.hidden = true; at = -1; } return; }
      let near = -1;
      stops.forEach((s, i) => { const d = Math.hypot(s.x - player.x, s.z - player.z); if (d < NEAR) near = i; else if (i === quiet && d > FAR) quiet = -1; });
      if (near === quiet) near = -1;
      if (near !== at) { if (near < 0) { bar.hidden = true; at = -1; } else show(near); }
    }
    return { update, get open() { return !bar.hidden || riding; } };
  }
  return { create };
})();
