/* 3D 散步（/walk）主程式：載入真實地圖與動物資料，把動物放進各館區，啟動畫面與操作。
   場景在 walk-world.js、動物在 walk-actors.js、玩家在 walk-player.js、介面在 walk-ui.js。
   網址：#z=館區代號 直接走到某個館區；#lite=1 強制省電畫質。 */
Zoo.boot(async function (animals, meta) {
  const $ = (id) => document.getElementById(id);
  const fail = (msg) => { $("w-load").innerHTML = msg + '<p><a class="btn primary" href="/map">改用平面版逛動物園</a></p>'; $("w-load").classList.add("err"); };

  // ---- 能不能跑 3D：沒有 WebGL 就退回平面版 ----
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) { fail("這台裝置沒有開啟 3D 繪圖功能，沒辦法走 3D 版。"); return; }
  let lite = false;
  try { lite = localStorage.getItem("zoo-walk-lite") === "1" || (navigator.deviceMemory && navigator.deviceMemory <= 2); } catch (e) { /* 忽略 */ }
  if (Zoo.hashParams().lite === "1") lite = true;

  let map;
  for (let k = 0; k < 2 && !map; k++) {
    try { map = await fetch("/js/walk-map.json?v=59").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }); }
    catch (e) { await new Promise((r) => setTimeout(r, 1200)); }
  }
  if (!map) { fail("園區地圖載入失敗了，請檢查網路後重新整理。"); return; }

  const { zones } = Zones.assign(animals);
  const zoneColors = {}, zoneInfo = {};
  Zones.ZONES.forEach((z) => { zoneColors[z.key] = z.color; zoneInfo[z.key] = { name: z.name, ico: z.ico }; });

  // ---- 3D 畫面引擎與場景 ----
  const canvas = $("gl");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
  const coarse = matchMedia("(any-pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1 : coarse ? 1.5 : 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; // 電影感色調，亮部不死白
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    $("w-load").hidden = false; $("w-load").classList.add("err");
    $("w-load").innerHTML = '3D 畫面暫時中斷了。<p><button class="btn primary" onclick="location.reload()">重新載入</button> <a class="btn" href="/map">改用平面版</a></p>';
  });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#cfe6f2");
  scene.fog = new THREE.FogExp2(new THREE.Color("#d6ecde"), lite ? 0.0065 : 0.0042);
  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8fa56c, 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.3); scene.add(sun, sun.target);
  const SUN_OFF = new THREE.Vector3(-70, 120, 50); let shadowOn = !lite;
  if (shadowOn) { // 影子只畫玩家附近 60 公尺，光源跟著玩家走
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = sun.shadow.camera, R = coarse ? 42 : 60;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 320;
    sun.castShadow = true; sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.5;
  }
  const camera = new THREE.PerspectiveCamera(58, 1, 0.3, lite ? 450 : 700);

  const calmPref = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const world = WalkWorld.create(map, scene, { lite, big: !lite && !coarse, trees: lite ? 0.45 : coarse ? 0.65 : 1, zoneColors, zoneInfo });

  const sky = WalkSky.create(scene, camera, world, { hemi, sun, sunOff: SUN_OFF, fog: scene.fog }, { param: Zoo.hashParams().w, lite, coarse, calm: calmPref });

  // ---- 把動物放進館區：OSM 標了位置的放真實位置，其餘沿步道排 ----
  const placedAt = []; // 已放的位置（避免兩隻太近）
  const entries = [];
  const used = new Set();
  const norm = (s) => String(s || "").replace(/[（(].*?[）)]/g, "").trim();
  map.zoneOrder.forEach((key) => {
    const zone = zones.find((z) => z.key === key); if (!zone) return;
    const zm = map.zones[key];
    const list = zone.list.filter((a) => !used.has(a.id)).sort((x, y) => (y.thumb ? 1 : 0) - (x.thumb ? 1 : 0));
    const slots = zm.slots.slice();
    // 1) 真實展示點：名字對得上的動物放到原本的位置
    zm.pins.forEach((pin) => {
      const a = list.find((q) => !used.has(q.id) && (norm(q.nameClean).includes(pin.n) || (pin.n.length >= 2 && pin.n.includes(norm(q.nameClean)))));
      if (!a) return;
      used.add(a.id);
      entries.push({ a, x: pin.x, z: pin.z, ang: world.dirToPath(pin.x, pin.z), zone: key });
      placedAt.push([pin.x, pin.z]);
    });
    // 2) 其他動物排進沿步道的位置，離真實展示點太近的位置不用
    const free = slots.filter((s) => placedAt.every((p) => Math.hypot(p[0] - s[0], p[1] - s[1]) > 7));
    list.filter((a) => !used.has(a.id)).slice(0, free.length).forEach((a, i) => {
      used.add(a.id);
      entries.push({ a, x: free[i][0], z: free[i][1], ang: free[i][2], zone: key });
    });
  });
  { // 迎賓動物：入口廣場兩側各放兩隻（有縮圖、各來自不同館區），一進園就看得到動物，不用先走一分鐘
    const tk = map.landmarks.find((l) => l.k === "ticket");
    if (tk) {
      const g = WalkGate.place(world, tk), seenZ = new Set();
      const pool = [];
      map.zoneOrder.forEach((key) => { const zone = zones.find((z) => z.key === key); if (!zone) return; const a = zone.list.find((q) => !used.has(q.id) && q.thumb); if (a) pool.push([a, key]); });
      [[-14, -6, 0], [-14, 6, Math.PI], [-25, -6, 0], [-25, 6, Math.PI]].forEach(([dx, dz, ang]) => {
        const x = g[0] + dx, z = g[1] + dz, p = pool.find(([a, k]) => !seenZ.has(k) && !used.has(a.id));
        if (!p || world.blocked(x, z) || world.blocked(x, z + (dz < 0 ? 2.6 : -2.6)) || world.typeAt(x, z) === world.WATER) return;
        used.add(p[0].id); seenZ.add(p[1]);
        entries.push({ a: p[0], x, z, ang, zone: p[1] });
      });
    }
  }
  entries.forEach((e) => { world.markAvoid(e.x, e.z, 3.6); world.markAvoid(e.x + Math.sin(e.ang) * 2.6, e.z + Math.cos(e.ang) * 2.6, 2.4); });
  { // 入口廣場與兩個車站不種樹，鏡頭才不會被樹冠擋住
    const tk = map.landmarks.find((l) => l.k === "ticket");
    if (tk) { const g = WalkGate.place(world, tk); for (let x = g[0] - 38; x <= g[0] + 8; x += 4) for (const dz of [-8, 0, 8]) world.markAvoid(x, g[1] + dz, 5); }
    map.landmarks.filter((l) => l.k === "train" || l.k === "birdstop").forEach((l) => { for (const [dx, dz] of [[0, 0], [-8, 0], [8, 0], [0, 8], [0, -8]]) world.markAvoid(l.x + dx, l.z + dz, 7); });
  }
  world.plantTrees();

  scene.traverse((q) => { // 建築、牆、樹會投影，地面與步道只接收
    if (!shadowOn || !q.isMesh || !q.material.isMeshLambertMaterial || q.material.transparent) return;
    q.receiveShadow = true;
    if (q !== world.terrain && !q.material.polygonOffset) q.castShadow = true;
  });
  const actors = WalkActors.create(scene, world, (id) => !!Progress.get().seen[id], { herd: lite ? 0 : coarse ? 0.5 : 1, calm: calmPref });
  actors.setRain(sky.kind === "rain");
  entries.forEach((e) => actors.add(e));

  const player = WalkPlayer.create(scene, camera, canvas, world);
  const wantZone = Zoo.hashParams().z;
  const zm = wantZone && Object.prototype.hasOwnProperty.call(map.zones, wantZone) ? map.zones[wantZone] : null;
  const face = (x0, z0, x1, z1) => Math.atan2(x1 - x0, -(z1 - z0));
  if (zm) { const s = zm.slots[0] || zm.c; player.teleport(s[0], s[1], face(s[0], s[1], zm.c[0], zm.c[1])); }
  else { // 從收票口前的入口廣場開始（真實的收票口，不是捷運出口），面向收票口
    const tk = map.landmarks.find((l) => l.k === "ticket");
    if (tk) { const g = WalkGate.place(world, tk); player.teleport(g[0] - 24, g[1], face(g[0] - 24, g[1], g[0], g[1])); }
    else player.teleport(map.start[0], map.start[1], 0);
  }

  const mastery = WalkMastery.get();
  const ui = WalkUI.create({ map, zones, world, player, actors, animals, mastery });
  mastery.onUp((m) => ui.say(m));
  const keeper = WalkKeeper.create(scene, world, actors, player, { say: ui.say, watched: ui.feedDone });
  ui.requestFeed = (e) => keeper.feed(e);
  ui.setMarker(keeper.marker);
  const gate = WalkGate.create(scene, world, player, map, zoneInfo);
  const train = WalkTrain.create(scene, world, player, map, ui);
  const quiz = WalkQuiz.create(ui, actors, player, { world, map, mastery, busy: () => train.open });
  const hunt = WalkHunt.create(scene, world, player, map, entries, zoneInfo, { lite, calm: calmPref, say: ui.say });
  ui.extra = () => '<h3 style="margin:16px 0 4px">⭐ 星星尋寶</h3><p class="zy w-stars" style="margin:0">今天撿到 ' + hunt.starsToday() + " / " + hunt.starTotal + " 顆星星，沿著步道走就會撿到。</p>" + hunt.albumHtml();
  ui.afterExtra = (el) => hunt.fixImgs(el);
  const life = WalkLife.create(scene, world, player, { lite, coarse, calm: calmPref, kind: sky.kind, anchor: gate.pos });
  const crowd = WalkCrowd.create(scene, map, world, { count: lite ? 50 : coarse ? 100 : 170, shadow: shadowOn });

  // ---- 按鈕與鍵盤 ----
  if (meta && meta.version) { const v = document.createElement("span"); v.textContent = " v" + meta.version; $("w-srcbtn").after(v); } // 版本號固定顯示
  $("w-srcbtn").onclick = () => { // 資料來源與授權的完整聲明（Copernicus 要求照原文附上）
    const d = $("w-src"); player.paused = true;
    $("w-srcbody").innerHTML = '<div class="dlg-bar"><button class="btn" id="ws-x">關閉 ✕</button></div><h2 style="margin-top:0">資料來源</h2>' +
      '<p><b>地圖</b>：© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> 貢獻者，依 ODbL 授權使用。園區的建築、步道、館區範圍來自這份資料，整理後的檔案也以 ODbL 授權提供（<a href="/js/walk-map.json">walk-map.json</a>）。</p>' +
      '<p><b>地形高度</b>：produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved。Copernicus 計畫與相關單位，對這份地形資料的任何用途與結果，都不負任何責任。</p>' +
      '<p><b>動物位置</b>：除了地圖上有標出名字的展示點，其他動物是沿步道排列的示意位置，不是動物園真實的展區位置。</p>' +
      '<p><a href="/open-data">更多資料來源說明</a></p>';
    $("ws-x").onclick = () => d.close(); d.addEventListener("close", () => { player.paused = false; }, { once: true }); d.showModal();
  };
  $("w-view").onclick = () => player.toggleView();
  $("w-grade").onclick = () => $("gradebtn").click();
  const drawGrade = () => { $("w-grade").textContent = { low: "🌱", mid: "🌿", high: "🌳" }[Zoo.grade()] + " " + Zoo.GRADES[Zoo.grade()]; };
  document.addEventListener("zoo-grade", drawGrade); drawGrade();
  addEventListener("keydown", (e) => {
    if (ui.open) return;
    if (e.code === "KeyV") player.toggleView();
    else if (e.code === "KeyM") ui.openMap();
    else if ((e.code === "KeyT" || e.code === "Enter") && cur) { e.preventDefault(); ui.openCard(cur); }
  });
  $("w-act").onclick = () => { if (cur) ui.openCard(cur); };
  document.addEventListener("keydown", (e) => { if (e.code === "Space" && e.target.tagName === "BUTTON") e.preventDefault(); }, true);

  // ---- 手機搖桿與跑步鈕 ----
  const stick = $("w-stick"), knob = stick.firstElementChild;
  let sid = null;
  const moveStick = (e) => {
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2 - 14;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = "translate(" + dx + "px," + dy + "px)";
    player.input.x = dx / R; player.input.y = -dy / R;
  };
  stick.addEventListener("pointerdown", (e) => { sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (_) { /* 手指已抬起 */ } moveStick(e); });
  stick.addEventListener("pointermove", (e) => { if (e.pointerId === sid) moveStick(e); });
  const stickEnd = (e) => { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ""; player.input.x = player.input.y = 0; };
  stick.addEventListener("pointerup", stickEnd); stick.addEventListener("pointercancel", stickEnd);
  const run = $("w-run");
  run.addEventListener("pointerdown", () => { player.input.run = !player.input.run; run.classList.toggle("on", player.input.run); });
  const jb = $("w-jump");
  jb.addEventListener("pointerdown", (e) => { e.preventDefault(); player.input.jump = true; });
  ["pointerup", "pointercancel", "pointerleave"].forEach((n) => jb.addEventListener(n, () => { player.input.jump = false; }));
  $("w-hint").textContent = coarse ? "左下搖桿走路，「跑」鈕加速，「跳」鈕跳起來，手指在畫面空白處拖曳轉視角。走近動物會跳出黃色橫條，點一下就看動物" : "WASD 走路、Shift 跑、空白鍵跳、滑鼠拖曳看四周、T 看動物、V 換視角、M 地圖";
  setTimeout(() => $("w-hint").classList.add("fade"), 9000);
  setTimeout(() => ui.say(sky.text), 9600); // 控制說明收起後，再說今天的天氣

  // ---- 每一格的更新 ----
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize); resize();
  let cur = null, last = performance.now(), t = 0, shown = false, introT = 0;
  let qLevel = 0, fpsT = 0, fpsN = 0, warm = 0;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  player.calm = calm; // 偏好減少動態的人：衝刺時不拉視野
  function degrade() { // 0 完整 → 1 降解析度與同伴 → 2 關影子 → 3 縮短視距
    qLevel++;
    if (qLevel === 1) { renderer.setPixelRatio(1); actors.setHerd(0); resize(); }
    else if (qLevel === 2) { sun.castShadow = false; shadowOn = false; }
    else if (qLevel === 3) { camera.far = 320; camera.updateProjectionMatrix(); scene.fog.density *= 1.5; }
    window.__walk.quality = qLevel;
  }
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
    if (shown && !document.hidden && !player.paused) { // 量畫面更新速度：前 4 秒（剛載入）不算，連續過低才降一階
      warm += dt;
      if (warm > 4) { fpsT += dt; fpsN++; if (fpsT >= 2.5) { if (fpsN / fpsT < 26 && qLevel < 3) degrade(); fpsT = fpsN = 0; } }
    } else { fpsT = fpsN = 0; }
    player.update(dt);
    actors.update(player.x, player.z, dt, t);
    world.tick(dt, camera.position);
    keeper.update(dt, t);
    crowd.update(dt);
    life.update(dt, t);
    hunt.update(dt, t);
    gate.update(dt, camera);
    train.update(dt);
    sky.update(dt);
    quiz.update(dt);
    if (introT > 0) { introT -= dt; const k = Math.max(0, introT / 2.4); player.intro = k * k * (3 - 2 * k); if (introT <= 0) { player.intro = 0; player.paused = false; } }
    if (shadowOn) { // 光源位置對齊 4 公尺格，影子邊緣才不會閃動
      const gx = Math.round(player.x / 4) * 4, gz = Math.round(player.z / 4) * 4;
      sun.target.position.set(gx, player.y, gz); sun.position.set(gx + SUN_OFF.x, player.y + SUN_OFF.y, gz + SUN_OFF.z);
    }
    cur = player.paused ? null : actors.nearest(player.x, player.z, 5.5);
    ui.prompt(cur);
    ui.setZone(world.zoneIdxAt(player.x, player.z));
    ui.drawMini(dt);
    renderer.render(scene, camera);
    if (!shown) {
      shown = true; $("w-load").hidden = true; document.documentElement.dataset.walk = "ready";
      if (!zm && !calm && !gate.stampedToday()) { introT = 2.4; player.intro = 1; player.paused = true; } // 今天第一次來：鏡頭從高處降到你背後
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__walk = { map, camera, player, world, actors, ui, hunt, life, gate, quiz, train, sky, mastery, entries, renderer, keeper, degrade, quality: 0 }; // 自動測試與除錯用
});
