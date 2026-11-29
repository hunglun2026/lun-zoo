/* 野生探險版（/gtazoo）：同一個園區與玩法，換成電影感寫實風。
   不改原版 /walk 的任何檔案；等 3D 場景就緒後才疊上去：
   ① 細節材質：把 Gemini 生成的寫實草地、牆面照片，用「只取亮度」的方式疊在地形與建築上，讓平塗的色塊有質感
   ② 電影調色：renderer 換 ACES 色調映射、曝光與對比，配 css/gta.css 的暗角與片頭字幕
   ③ 任務橫幅：撿到明信片、完成任務時跳出大字橫幅（標題風格的提示，不是遊戲名稱）
   材質檔放 /img/gta/tex-*.webp，缺檔就略過那一項。 */
(function () {
  "use strict";
  const T = THREE;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); start(window.__walk); } }, 200);
  function load(url) {
    return new Promise((ok) => { const t = new T.TextureLoader().load(url, (tx) => { tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4; ok(tx); }, undefined, () => ok(null)); });
  }
  function avgLum(tx) {
    try { const c = document.createElement("canvas"); c.width = c.height = 8; const g = c.getContext("2d"); g.drawImage(tx.image, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; return Math.max(0.15, s / 64); } catch (e) { return 0.5; }
  }
  // 把「亮度細節」乘進材質：細節 = 圖片亮度 / 平均亮度，強度 amt，每 scale 公尺重複一次
  function addDetail(mat, tx, scale, amt) {
    const avg = avgLum(tx);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.dTex = { value: tx }; sh.uniforms.dScale = { value: 1 / scale }; sh.uniforms.dAvg = { value: avg }; sh.uniforms.dAmt = { value: amt };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;uniform sampler2D dTex;uniform float dScale,dAvg,dAmt;")
        .replace("#include <map_fragment>", "#include <map_fragment>\n{vec2 uv=abs(vWp.y)>0.0?vec2(vWp.x,vWp.z)*dScale:vec2(0.);vec3 dc=texture2D(dTex,uv).rgb;vec3 dc2=texture2D(dTex,uv*0.23+0.37).rgb;float l=dot(dc,vec3(.3,.59,.11))*0.6+dot(dc2,vec3(.3,.59,.11))*0.4;diffuseColor.rgb*=mix(1.,clamp(l/dAvg,0.45,1.9),dAmt);}");
    };
    mat.needsUpdate = true;
  }
  function banner(txt, sub) {
    const b = document.createElement("div"); b.className = "gz-banner"; b.innerHTML = "<b>" + txt + "</b>" + (sub ? "<span>" + sub + "</span>" : ""); document.body.appendChild(b);
    setTimeout(() => b.classList.add("out"), 2600); setTimeout(() => b.remove(), 3300);
  }
  async function start(W) {
    const r = W.renderer;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.12;
    const [grass, wall] = await Promise.all([load("/img/gta/tex-grass.webp?v=1"), load("/img/gta/tex-wall.webp?v=1")]);
    const scene = W.world.terrain.parent;
    if (grass) addDetail(W.world.terrain.material, grass, 7, 1.4);
    if (wall) scene.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshLambertMaterial && o.material.vertexColors && o !== W.world.terrain) addDetail(o.material, wall, 4, 1.2); });
    // 片頭字幕
    const ti = document.createElement("div"); ti.className = "gz-title"; ti.innerHTML = "<small>臺北市立動物園</small><b>野生探險</b>"; document.body.appendChild(ti);
    setTimeout(() => ti.classList.add("out"), 3200); setTimeout(() => ti.remove(), 4200);
    // 撿到明信片或任務完成：橫幅
    let last = W.hunt.foundCount(); const t0 = W.hunt.foundCount();
    setInterval(() => {
      const n = W.hunt.foundCount();
      if (n > last) { banner(n >= W.hunt.total ? "全部收集完成" : "收集完成", "明信片 " + n + " / " + W.hunt.total); last = n; }
    }, 400);
    document.body.classList.add("gz-ready");
  }
})();
