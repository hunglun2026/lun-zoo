/* 3D 散步的玩家：探險家角色、鍵盤／搖桿移動、拖曳轉視角、第三人稱與第一人稱鏡頭、不能穿過建築和水。
   WalkPlayer.create(scene, camera, canvas, world) 回 player：
   x、z、heading、input（{x, y, run}，搖桿直接寫它）、update(dt)、teleport(x, z, heading)、toggleView()、paused */
window.WalkPlayer = (function () {
  "use strict";
  const T = THREE;
  const WALK = 12.4, RUN = 24, RADIUS = 0.55, JUMP_V = 8.6, GRAV = 24; // 公尺／秒
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildAvatar() {
    const g = new T.Group();
    const M = (c) => new T.MeshLambertMaterial({ color: c, flatShading: true });
    const add = (geo, c, x, y, z, parent, sc) => { const o = new T.Mesh(geo, M(c)); o.position.set(x, y, z); if (sc) o.scale.set(sc[0], sc[1], sc[2]); (parent || g).add(o); return o; };
    const SKIN = "#f2c9a0", SHIRT = "#e8873a", PANTS = "#3b4a6b", SHOE = "#4a3427", HAIR = "#3a2a1e", HAT = "#c8b27a";
    // 上半身整組（children[0]，走路時整組輕輕上下）；原點在腰上方 1.05 公尺，身高約 1.9 公尺
    const up = new T.Group(); up.position.y = 1.05; g.add(up);
    add(new T.CylinderGeometry(0.25, 0.21, 0.6, 14), SHIRT, 0, 0.1, 0, up, [1, 1, 0.62]);              // 上衣（肩寬腰窄、前後扁）
    add(new T.CylinderGeometry(0.215, 0.215, 0.05, 14), "#5a4030", 0, -0.18, 0, up, [1, 1, 0.64]);     // 腰帶
    add(new T.CylinderGeometry(0.075, 0.085, 0.1, 10), SKIN, 0, 0.44, 0, up);                          // 脖子
    add(new T.BoxGeometry(0.36, 0.42, 0.16), "#3f7f5a", 0, 0.06, -0.22, up);                           // 背包
    [-1, 1].forEach((sd) => add(new T.BoxGeometry(0.05, 0.5, 0.02), "#2d5a40", sd * 0.12, 0.1, 0.14, up)); // 背帶（從肩上繞到胸前）
    // 頭：臉朝 +z
    const head = new T.Group(); head.position.set(0, 0.64, 0); up.add(head);
    add(new T.SphereGeometry(1, 18, 14), SKIN, 0, 0, 0, head, [0.2, 0.235, 0.21]);                     // 頭
    [-1, 1].forEach((sd) => {
      add(new T.SphereGeometry(0.05, 8, 8), SKIN, sd * 0.2, -0.01, 0, head, [0.6, 1, 0.9]);            // 耳朵
      add(new T.SphereGeometry(0.036, 10, 8), "#ffffff", sd * 0.075, 0.02, 0.185, head, [1, 1.1, 0.5]);   // 眼白
      add(new T.SphereGeometry(0.022, 8, 8), "#1f1a17", sd * 0.075, 0.02, 0.2, head, [1, 1.1, 0.6]);     // 眼珠
      add(new T.BoxGeometry(0.07, 0.014, 0.02), HAIR, sd * 0.077, 0.075, 0.185, head);                   // 眉毛
      add(new T.SphereGeometry(0.03, 8, 8), "#f0a090", sd * 0.12, -0.05, 0.16, head, [1, 0.7, 0.4]);     // 臉頰紅
    });
    add(new T.SphereGeometry(0.026, 8, 8), "#e3b088", 0, -0.025, 0.205, head);                           // 鼻子
    add(new T.BoxGeometry(0.075, 0.014, 0.02), "#b5503f", 0, -0.085, 0.19, head);                        // 嘴巴
    add(new T.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.43), HAIR, 0, 0.005, -0.005, head, [0.215, 0.25, 0.225]); // 頭髮（頭頂到額頭）
    add(new T.SphereGeometry(1, 14, 10), HAIR, 0, -0.04, -0.075, head, [0.2, 0.2, 0.15]);               // 後腦的頭髮
    add(new T.CylinderGeometry(0.34, 0.34, 0.03, 20), HAT, 0, 0.19, 0, head);                           // 帽緣
    add(new T.CylinderGeometry(0.2, 0.225, 0.15, 16), HAT, 0, 0.27, 0, head);                           // 帽頂
    add(new T.CylinderGeometry(0.228, 0.228, 0.035, 16), "#8a6a3a", 0, 0.22, 0, head);                  // 帽帶
    // 手腳：每隻自己一組，從肩膀與大腿根部轉動
    const mk = (x, y) => { const p = new T.Group(); p.position.set(x, y, 0); g.add(p); return p; };
    const legL = mk(0.11, 0.85), legR = mk(-0.11, 0.85), armL = mk(0.32, 1.4), armR = mk(-0.32, 1.4);
    [legL, legR].forEach((p) => {
      add(new T.CylinderGeometry(0.105, 0.085, 0.72, 10), PANTS, 0, -0.36, 0, p);                       // 長下半身
      add(new T.BoxGeometry(0.17, 0.1, 0.28), SHOE, 0, -0.8, 0.04, p);                                   // 腳上的運動款
      add(new T.BoxGeometry(0.175, 0.03, 0.285), "#e8e2d6", 0, -0.845, 0.04, p);                         // 腳底白邊
    });
    [armL, armR].forEach((p) => {
      add(new T.CylinderGeometry(0.075, 0.07, 0.28, 8), SHIRT, 0, -0.14, 0, p);                          // 短袖
      add(new T.CylinderGeometry(0.058, 0.05, 0.28, 8), SKIN, 0, -0.4, 0, p);                            // 前臂
      add(new T.SphereGeometry(0.058, 8, 8), SKIN, 0, -0.56, 0, p);                                      // 手
    });
    const sh = new T.Mesh(new T.CircleGeometry(0.6, 16), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.06; g.add(sh);
    g.userData.limbs = { legL, legR, armL, armR }; g.userData.sh = sh;
    return g;
  }

  function create(scene, camera, canvas, world) {
    const avatar = buildAvatar(); scene.add(avatar);
    avatar.traverse((q) => { if (q.isMesh && q.material.isMeshLambertMaterial) q.castShadow = true; });
    const P = {
      x: 0, z: 0, y: 0, heading: 0, pitch: 0.42, dist: 9.5, intro: 0, fpv: false, paused: false,
      input: { x: 0, y: 0, run: false, jump: false }, moving: false, jy: 0, vy: 0, vx: 0, vz: 0, walked: 0, avatar,
    };
    const keys = {};
    const camPos = new T.Vector3();
    let phase = 0, turn = 0;

    // ---- 鍵盤 ----
    addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest("input,textarea,select")) return;
      keys[e.code] = true;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code) && !P.paused) e.preventDefault();
    });
    addEventListener("keyup", (e) => { keys[e.code] = false; });
    addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

    // ---- 拖曳轉視角（滑鼠或手指拖在畫面上）----
    let drag = null;
    canvas.addEventListener("pointerdown", (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 手指已抬起 */ } });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag || drag.id !== e.pointerId || P.paused) return;
      P.heading += (e.clientX - drag.x) * 0.0052;
      P.pitch = clamp(P.pitch + (e.clientY - drag.y) * (P.fpv ? -0.004 : 0.004), P.fpv ? -0.9 : 0.1, P.fpv ? 0.9 : 1.15);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); P.dist = clamp(P.dist + e.deltaY * 0.01, 3.5, 16); }, { passive: false });

    function freeAt(x, z) {
      return !world.blocked(x + RADIUS, z) && !world.blocked(x - RADIUS, z) && !world.blocked(x, z + RADIUS) && !world.blocked(x, z - RADIUS);
    }
    P.teleport = function (x, z, heading) { // 傳送：目標被擋住就往旁邊找最近的空位
      let bx = x, bz = z;
      if (!freeAt(x, z)) {
        outer: for (let r = 1; r < 40; r++) for (let a = 0; a < 16; a++) {
          const tx = x + Math.cos((a / 16) * 6.283) * r * 1.5, tz = z + Math.sin((a / 16) * 6.283) * r * 1.5;
          if (freeAt(tx, tz)) { bx = tx; bz = tz; break outer; }
        }
      }
      P.x = bx; P.z = bz; P.y = world.heightAt(bx, bz);
      if (heading != null) P.heading = heading;
      camPos.set(0, -999, 0);
    };
    P.toggleView = function () { P.fpv = !P.fpv; P.pitch = P.fpv ? 0 : 0.42; avatar.visible = !P.fpv; return P.fpv; };

    P.update = function (dt) {
      dt = Math.min(dt, 0.05);
      let ix = P.input.x, iy = P.input.y;
      if (!P.paused) {
        if (keys.KeyA) ix -= 1; if (keys.KeyD) ix += 1; if (keys.KeyW || keys.ArrowUp) iy += 1; if (keys.KeyS || keys.ArrowDown) iy -= 1;
        if (keys.ArrowLeft) P.heading -= 1.9 * dt; if (keys.ArrowRight) P.heading += 1.9 * dt;
      } else { ix = iy = 0; }
      const len = Math.hypot(ix, iy);
      if (len > 1) { ix /= len; iy /= len; }
      const run = keys.ShiftLeft || keys.ShiftRight || P.input.run;
      const air = P.jy > 0.02;
      // 速度有慣性：起步有加速、放開會滑一下；空中轉向比較慢
      const fx = Math.sin(P.heading), fz = -Math.cos(P.heading), rx = Math.cos(P.heading), rz = Math.sin(P.heading);
      const top = (run ? RUN : WALK) * Math.min(1, len);
      const tvx = (fx * iy + rx * ix) / (len || 1) * top, tvz = (fz * iy + rz * ix) / (len || 1) * top;
      const k = Math.min(1, dt * (air ? 2.2 : len > 0.08 ? 9 : 13));
      const drv = P.drive && !P.paused ? P.drive(dt, ix, iy) : null; // 掛鉤：野生探險版的滑板與自動走過去接手速度，原版沒設定就不動
      if (drv) { P.vx = drv.vx; P.vz = drv.vz; } else { P.vx += (tvx - P.vx) * k; P.vz += (tvz - P.vz) * k; }
      const spd = Math.hypot(P.vx, P.vz);
      P.moving = spd > 0.5;
      const dx = P.vx * dt, dz = P.vz * dt;
      P.hitX = !freeAt(P.x + dx, P.z); P.hitZ = !freeAt(P.x, P.z + dz); // 給滑板判斷撞牆
      if (!P.hitX) P.x += dx; else P.vx = 0;
      if (!P.hitZ) P.z += dz; else P.vz = 0;
      P.walked += Math.hypot(dx, dz);
      if (P.moving) {
        const want = Math.atan2(P.vx, -P.vz);        // 角色面向移動方向（模型正面是 +z，所以角度換算）
        let d = want - turn; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283;
        turn += d * Math.min(1, dt * 12);
        phase += dt * (spd > WALK * 1.15 ? 13 : 9) * Math.min(1, spd / WALK);
      } else { phase += dt * 1.4; }
      // 跳躍：在地上按空白鍵（或手機跳鈕）起跳，受重力落下
      if (!P.paused && P.jy <= 0.001 && P.vy <= 0 && (keys.Space || P.input.jump)) { P.vy = JUMP_V; P.jy = 0.002; P.jumps = (P.jumps || 0) + 1; }
      if (P.jy > 0.001 || P.vy > 0) { P.vy -= GRAV * dt; P.jy += P.vy * dt; if (P.jy <= 0) { P.jy = 0; P.vy = 0; } }
      const gy = world.heightAt(P.x, P.z);
      P.y += (gy - P.y) * Math.min(1, dt * (air ? 30 : 14));
      const fvTarget = (P.fpv ? 62 : 58 + (spd > WALK * 1.3 && !P.calm ? 9 : 0)) + (P.fovAdd || 0); // 衝刺時視野變寬，有速度感
      camera.fov += (fvTarget - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();

      avatar.position.set(P.x, P.y + P.jy, P.z);
      const sh = avatar.userData.sh; sh.position.y = 0.06 - P.jy; sh.scale.setScalar(Math.max(0.5, 1 - P.jy * 0.18));
      avatar.rotation.y = Math.PI - turn;
      const L = avatar.userData.limbs, lean = Math.min(1, spd / RUN), sw = P.moving ? Math.sin(phase) * (0.55 + 0.5 * lean) : 0;
      if (P.jy > 0.03) { // 空中：腿一前一後、手臂往上
        L.legL.rotation.x = -0.7; L.legR.rotation.x = 0.4; L.armL.rotation.x = -2.5; L.armR.rotation.x = -2.2;
      } else { L.legL.rotation.x = sw; L.legR.rotation.x = -sw; L.armL.rotation.x = -sw * 0.8; L.armR.rotation.x = sw * 0.8; }
      avatar.rotation.x = P.jy > 0.03 ? 0 : lean * 0.18;                             // 跑起來身體前傾
      avatar.children[0].position.y = 1.05 + (P.moving ? Math.abs(Math.sin(phase)) * 0.06 : Math.sin(phase) * 0.012);

      // ---- 鏡頭 ----
      const fwd = new T.Vector3(Math.sin(P.heading) * Math.cos(P.pitch), 0, -Math.cos(P.heading) * Math.cos(P.pitch));
      if (P.fpv) {
        camera.position.set(P.x, P.y + P.jy + 1.75, P.z);
        camera.lookAt(P.x + fwd.x, P.y + P.jy + 1.75 + Math.sin(P.pitch), P.z + fwd.z);
      } else {
        // 鏡頭不穿牆：從角色往鏡頭方向一步步看，碰到建築就停在牆前面
        const D0 = P.dist + (P.distAdd || 0);
        let dist = D0;
        for (let k = 1; k <= 10; k++) { const d = (D0 * k) / 10; if (world.typeAt(P.x - fwd.x * d, P.z - fwd.z * d) === 2) { dist = Math.max(1.6, d - 1.2); break; } }
        dist += P.intro * 11; // 入園運鏡：鏡頭從高處、遠處降下來（intro 由 1 降到 0）
        const tx = P.x - fwd.x * dist, tz = P.z - fwd.z * dist;
        let ty = P.y + P.jy * 0.6 + 1.7 + Math.sin(P.pitch) * dist + P.intro * 16;
        ty = Math.max(ty, world.heightAt(tx, tz) + 1.0);
        const target = new T.Vector3(tx, ty, tz);
        if (camPos.y < -900) camPos.copy(target); else camPos.lerp(target, Math.min(1, dt * 9));
        camera.position.copy(camPos);
        camera.lookAt(P.x, P.y + P.jy * 0.6 + 1.5, P.z);
      }
    };
    return P;
  }
  return { create };
})();
