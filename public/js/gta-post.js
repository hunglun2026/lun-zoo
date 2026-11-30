/* 野生探險版：後處理（電影質感）。放在 gta.js 後面載入，3D 就緒才接手。
   做法：把 renderer.render 換成「先畫進離螢幕緩衝，再經過一串濾鏡才上螢幕」：
   ① 柔光（Bloom）：太陽、路燈、亮部有一圈光暈
   ② 電影調色：暗部偏青藍、亮部偏暖橘、對比與飽和度稍微拉開，加暗角、邊緣色差、細顆粒
   ③ 速度模糊：滑板衝很快時，畫面邊緣輕微放射模糊
   ④ 環境遮蔽（GTAO）：牆角、樹底下變暗，有立體感。吃效能，只有高畫質才開（網址加 #q=high）
   畫質等級：預設「中」＝柔光＋調色；手機平板同樣是中但柔光用一半解析度；#lite=1 或自動降到第 2 級以上就關掉全部。
   自動降級跟 p-walk.js 的 degrade() 同一套：W.quality ≥ 1 關 AO，≥ 2 關柔光，≥ 3 整個回到直接畫。 */
(function () {
  "use strict";
  const T = THREE;
  if (!T.EffectComposer || /[#&]lite=1/.test(location.hash)) return;
  const wait = setInterval(() => { if (document.documentElement.dataset.walk === "ready" && window.__walk) { clearInterval(wait); start(window.__walk); } }, 200);

  // 調色＋暗角＋色差＋顆粒＋速度模糊，一個濾鏡全包（只多一次全螢幕繪製）
  const GRADE = {
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSpeed: { value: 0 }, uVig: { value: 0.22 }, uChroma: { value: 0.0014 }, uGrain: { value: 0.011 }, uSat: { value: 1.03 }, uCon: { value: 1.0 } },
    vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: [
      "uniform sampler2D tDiffuse;uniform float uTime,uSpeed,uVig,uChroma,uGrain,uSat,uCon;varying vec2 vUv;",
      "float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}",
      "void main(){",
      " vec2 d=vUv-.5;float r=length(d);",
      " vec3 c;",
      " if(uSpeed>0.01){vec2 dir=d*uSpeed*(0.05+r*0.12);c=vec3(0.);for(int i=0;i<5;i++){c+=texture2D(tDiffuse,vUv-dir*float(i)).rgb;}c/=5.;}",
      " else{vec2 o=d*uChroma*(0.4+r*2.2);c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);}",
      " float l=dot(c,vec3(.2126,.7152,.0722));",
      " vec3 teal=vec3(.86,1.0,1.1),warm=vec3(1.1,1.02,.86);",
      " c*=mix(teal,warm,smoothstep(.08,.85,l));", // 暗部偏青、亮部偏暖
      " c=mix(vec3(l),c,uSat);",
      " c=(c-.18)*uCon+.18;c=max(c*1.1,0.);",
      " c*=1.-uVig*smoothstep(.28,.82,r*1.25);",
      " c+=(h(vUv*vec2(1920.,1080.)+uTime)-.5)*uGrain*(1.-l*.6);",
      " gl_FragColor=vec4(c,1.);}"
    ].join("\n")
  };

  function start(W) {
    const r = W.renderer, scene = W.world.terrain.parent, camera = W.camera;
    const gl = r.getContext(), isGL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    const coarse = matchMedia("(any-pointer: coarse)").matches, high = /[#&]q=high/.test(location.hash) && !coarse;
    const size = r.getSize(new T.Vector2()), pr = r.getPixelRatio();
    const target = new T.WebGLRenderTarget(size.x * pr, size.y * pr, { type: T.HalfFloatType, samples: isGL2 ? 4 : 0 }); // 離螢幕緩衝也要抗鋸齒，不然邊緣會有鋸齒
    const comp = new T.EffectComposer(r, target);
    comp.setPixelRatio(pr); comp.setSize(size.x, size.y);
    comp.addPass(new T.RenderPass(scene, camera));
    let ao = null;
    if (high) { ao = new T.GTAOPass(scene, camera, size.x, size.y); ao.output = T.GTAOPass.OUTPUT.Default; comp.addPass(ao); }
    const bloom = new T.UnrealBloomPass(new T.Vector2(size.x * (coarse ? 0.5 : 1), size.y * (coarse ? 0.5 : 1)), 0.42, 0.55, 0.82);
    comp.addPass(bloom);
    const grade = new T.ShaderPass(GRADE); comp.addPass(grade);
    comp.addPass(new T.OutputPass()); // 色調映射與色彩空間轉換放最後（用 renderer 現在的 ACES 設定）

    const orig = r.render.bind(r);
    let inside = false, on = true, lastW = size.x, lastH = size.y, lastPr = pr, t = 0;
    r.render = function (s, c) {
      if (inside || !on || s !== scene) return orig(s, c); // 組合器裡面那次真正的繪製、或已降級：直接畫
      const sz = r.getSize(new T.Vector2()), p = r.getPixelRatio();
      if (sz.x !== lastW || sz.y !== lastH || p !== lastPr) { lastW = sz.x; lastH = sz.y; lastPr = p; comp.setPixelRatio(p); comp.setSize(sz.x, sz.y); }
      const q = W.quality || 0;
      if (q >= 3) { on = false; return orig(s, c); }
      if (ao) ao.enabled = q < 1;
      bloom.enabled = q < 2;
      t += 0.016;
      const ride = W.ride, sp = ride && ride.board && ride.board.on ? Math.hypot(W.player.vx, W.player.vz) : 0;
      const u = grade.uniforms; u.uTime.value = t % 100; u.uSpeed.value = W.player.calm ? 0 : Math.max(0, Math.min(1, (sp - 18) / 40));
      inside = true; try { comp.render(); } finally { inside = false; }
    };
    window.__walk.post = { comp, bloom, grade, ao, off: () => { on = false; }, on: () => { on = true; } }; // 除錯與調參用
    document.documentElement.dataset.gtaPost = high ? "high" : "mid";
  }
})();
