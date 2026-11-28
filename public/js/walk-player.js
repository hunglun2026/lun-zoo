/* 3D 散步的玩家：探險家角色、鍵盤／搖桿移動、拖曳轉視角、第三人稱與第一人稱鏡頭、不能穿過建築和水。
   WalkPlayer.create(scene, camera, canvas, world) 回 player：
   x、z、heading、input（{x, y, run}，搖桿直接寫它）、update(dt)、teleport(x, z, heading)、toggleView()、paused */
window.WalkPlayer = (function () {
  "use strict";
  const T = THREE;
  const WALK = 6.2, RUN = 11, RADIUS = 0.55;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildAvatar() {
    const g = new T.Group();
    const M = (c) => new T.MeshLambertMaterial({ color: c, flatShading: true });
    const add = (geo, c, x, y, z, parent) => { const o = new T.Mesh(geo, M(c)); o.position.set(x, y, z); (parent || g).add(o); return o; };
    add(new T.CapsuleGeometry(0.34, 0.5, 4, 10), "#e8873a", 0, 1.05, 0);              // 身體
    add(new T.SphereGeometry(0.3, 12, 10), "#f2c9a0", 0, 1.78, 0);                      // 頭
    add(new T.CylinderGeometry(0.62, 0.62, 0.05, 16), "#c8b27a", 0, 1.98, 0);          // 帽緣
    add(new T.CylinderGeometry(0.3, 0.34, 0.26, 14), "#c8b27a", 0, 2.1, 0);            // 帽頂
    add(new T.BoxGeometry(0.44, 0.52, 0.2), "#3f7f5a", 0, 1.1, -0.36);                  // 背包
    add(new T.SphereGeometry(0.045, 6, 6), "#222", 0.11, 1.8, 0.27); add(new T.SphereGeometry(0.045, 6, 6), "#222", -0.11, 1.8, 0.27);
    const mk = (x, y) => { const p = new T.Group(); p.position.set(x, y, 0); g.add(p); return p; };
    const legL = mk(0.14, 0.62), legR = mk(-0.14, 0.62), armL = mk(0.42, 1.35), armR = mk(-0.42, 1.35);
    [legL, legR].forEach((p) => add(new T.BoxGeometry(0.2, 0.62, 0.22), "#4b5b7a", 0, -0.3, 0, p));
    [armL, armR].forEach((p) => add(new T.BoxGeometry(0.15, 0.55, 0.15), "#f2c9a0", 0, -0.25, 0, p));
    const sh = new T.Mesh(new T.CircleGeometry(0.6, 16), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.06; g.add(sh);
    g.userData.limbs = { legL, legR, armL, armR };
    return g;
  }

  function create(scene, camera, canvas, world) {
    const avatar = buildAvatar(); scene.add(avatar);
    avatar.traverse((q) => { if (q.isMesh && q.material.isMeshLambertMaterial) q.castShadow = true; });
    const P = {
      x: 0, z: 0, y: 0, heading: 0, pitch: 0.42, dist: 9.5, fpv: false, paused: false,
      input: { x: 0, y: 0, run: false }, moving: false, walked: 0, avatar,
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
    canvas.addEventListener("pointerdown", (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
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
      P.moving = len > 0.08;
      if (P.moving) {
        const sp = (run ? RUN : WALK) * Math.min(1, len) * dt;
        const fx = Math.sin(P.heading), fz = -Math.cos(P.heading), rx = Math.cos(P.heading), rz = Math.sin(P.heading);
        const dx = (fx * iy + rx * ix) * sp, dz = (fz * iy + rz * ix) * sp;
        if (freeAt(P.x + dx, P.z)) P.x += dx;
        if (freeAt(P.x, P.z + dz)) P.z += dz;
        P.walked += Math.hypot(dx, dz);
        const want = Math.atan2(dx, -dz) ;           // 角色面向移動方向（模型正面是 +z，所以角度換算）
        let d = want - turn; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283;
        turn += d * Math.min(1, dt * 12);
        phase += dt * (run ? 13 : 9);
      } else { phase += dt * 1.4; }
      const gy = world.heightAt(P.x, P.z);
      P.y += (gy - P.y) * Math.min(1, dt * 14);

      avatar.position.set(P.x, P.y, P.z);
      avatar.rotation.y = Math.PI - turn;
      const L = avatar.userData.limbs, sw = P.moving ? Math.sin(phase) * 0.7 : 0;
      L.legL.rotation.x = sw; L.legR.rotation.x = -sw; L.armL.rotation.x = -sw * 0.8; L.armR.rotation.x = sw * 0.8;
      avatar.children[0].position.y = 1.05 + (P.moving ? Math.abs(Math.sin(phase)) * 0.06 : Math.sin(phase) * 0.012);

      // ---- 鏡頭 ----
      const fwd = new T.Vector3(Math.sin(P.heading) * Math.cos(P.pitch), 0, -Math.cos(P.heading) * Math.cos(P.pitch));
      if (P.fpv) {
        camera.position.set(P.x, P.y + 1.75, P.z);
        camera.lookAt(P.x + fwd.x, P.y + 1.75 + Math.sin(P.pitch), P.z + fwd.z);
      } else {
        // 鏡頭不穿牆：從角色往鏡頭方向一步步看，碰到建築就停在牆前面
        let dist = P.dist;
        for (let k = 1; k <= 10; k++) { const d = (P.dist * k) / 10; if (world.typeAt(P.x - fwd.x * d, P.z - fwd.z * d) === 2) { dist = Math.max(1.6, d - 1.2); break; } }
        const tx = P.x - fwd.x * dist, tz = P.z - fwd.z * dist;
        let ty = P.y + 1.7 + Math.sin(P.pitch) * dist;
        ty = Math.max(ty, world.heightAt(tx, tz) + 1.0);
        const target = new T.Vector3(tx, ty, tz);
        if (camPos.y < -900) camPos.copy(target); else camPos.lerp(target, Math.min(1, dt * 9));
        camera.position.copy(camPos);
        camera.lookAt(P.x, P.y + 1.5, P.z);
      }
    };
    return P;
  }
  return { create };
})();
