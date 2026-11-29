/* 3D 散步的時段與天氣：依臺灣現在的時間換光線（早晨、白天、午後、黃昏），同一天的天氣固定
   （晴天或微雨，同一個班級同一天看到一樣的），微雨時有雨絲、天色變灰、霧變濃。
   網址 #w=sun|rain|morning|dusk 可指定（測試與老師展示用）。
   WalkSky.create(scene, camera, world, lights, opts) 回 { update(dt)、text、kind }；lights = { hemi, sun, sunOff, fog }。 */
window.WalkSky = (function () {
  "use strict";
  const PRESETS = {
    morning: { name: "晴朗的早晨", ico: "🌤️", hemi: [0xe6f0ff, 0x9bb078, 1.0], sun: [0xffe0b0, 2.0], off: [-110, 70, 60], dome: "#fff0dc", fog: "#e4efe4", dens: 1.1, cloud: "#fff6e8" },
    day: { name: "晴朗的白天", ico: "☀️", hemi: [0xdfeeff, 0x8fa56c, 1.05], sun: [0xffe2b8, 2.3], off: [-70, 120, 50], dome: "#ffffff", fog: "#d6ecde", dens: 1, cloud: "#ffffff" },
    after: { name: "午後的陽光", ico: "🌤️", hemi: [0xf4ead8, 0x9aa569, 1.0], sun: [0xffcf94, 2.2], off: [90, 85, 40], dome: "#fff3df", fog: "#e8e6cf", dens: 1.05, cloud: "#fff3e0" },
    dusk: { name: "黃昏", ico: "🌇", hemi: [0xf1d3c0, 0x8c8a62, 0.85], sun: [0xff9e5e, 1.7], off: [140, 40, 30], dome: "#ffc9a0", fog: "#f0c8a8", dens: 1.15, cloud: "#ffd4b0" },
    rain: { name: "微雨的天氣", ico: "☔", hemi: [0xc9d3dc, 0x7f8f78, 0.95], sun: [0xcdd8e2, 0.9], off: [-60, 110, 40], dome: "#8e9aa6", fog: "#aab8c0", dens: 1.9, cloud: "#9aa5af" },
  };
  const hourTW = () => { const p = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Taipei", hour12: false }).split(" ")[1].split(":"); return +p[0] + +p[1] / 60; };
  const dayHash = () => { const s = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" }).replace(/-/g, ""); let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 997; return h; };

  function pick(param) {
    if (PRESETS[param]) return param;
    if (param === "sun") return "day";
    if (dayHash() % 4 === 0) return "rain"; // 約四天有一天微雨，同一天大家看到的一樣
    const h = hourTW();
    return h < 10 ? "morning" : h < 15 ? "day" : h < 17.5 ? "after" : "dusk";
  }

  function create(scene, camera, world, L, opts) {
    const T = THREE, kind = pick(opts.param), P = PRESETS[kind];
    L.hemi.color.set(P.hemi[0]); L.hemi.groundColor.set(P.hemi[1]); L.hemi.intensity = P.hemi[2];
    L.sun.color.set(P.sun[0]); L.sun.intensity = P.sun[1];
    L.sunOff.set(P.off[0], P.off[1], P.off[2]);
    if (world.dome) world.dome.material.color.set(P.dome);
    if (world.clouds) world.clouds.traverse((o) => { if (o.material) o.material.color.set(P.cloud); });
    scene.background = new T.Color(P.fog); L.fog.color.set(P.fog); L.fog.density *= P.dens;
    let rain = null, pos = null;
    if (kind === "rain" && !opts.calm) {
      const N = opts.lite ? 160 : opts.coarse ? 280 : 480;
      pos = new Float32Array(N * 6);
      for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 50, y = Math.random() * 28, z = (Math.random() - 0.5) * 50; pos.set([x, y, z, x - 0.12, y + 1.1, z], i * 6); }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3));
      rain = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xcfe3f2, transparent: true, opacity: 0.5, fog: false, depthWrite: false }));
      rain.frustumCulled = false; scene.add(rain);
    }
    function update(dt) {
      if (!rain) return;
      rain.position.set(camera.position.x, camera.position.y - 8, camera.position.z);
      for (let i = 0; i < pos.length; i += 6) {
        const d = 26 * dt; pos[i + 1] -= d; pos[i + 4] -= d;
        if (pos[i + 1] < -2) { const x = (Math.random() - 0.5) * 50, y = 26 + Math.random() * 4, z = (Math.random() - 0.5) * 50; pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; pos[i + 3] = x - 0.12; pos[i + 4] = y + 1.1; pos[i + 5] = z; }
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
    const text = P.ico + " 今天是" + P.name + (kind === "rain" ? "，兩棲類和爬蟲類最愛這種天氣" : "");
    return { update, text, kind };
  }
  return { create };
})();
