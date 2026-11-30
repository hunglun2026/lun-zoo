/* 滑順碰撞：讓走路、跑步、滑板不那麼容易卡住。野生探險版（/gtazoo）與亮色版（/zoo3d）共用，經典版 /walk 不載入。
   為什麼會「卡點」：原本的碰撞是 2 公尺一格的方塊，只檢查角色上下左右四個點。
   ① 貼著斜牆（建築、水邊的格子是階梯狀）走，會一階一階撞到停頓
   ② 一棵樹（樹幹只有 0.3 公尺粗）會擋住整個 2x2 公尺的格子，樹林裡到處是看不見的牆
   做法：把「圓形角色被方塊推開」換進去（遊戲常見的 circle vs AABB）：
   ① 移動時先不檢查（世界的 blocked 暫時回 false，只在 P.update 執行期間），移動完再用圓形把角色從牆裡推出來；
      推出的方向是沿著牆面的法線，所以貼牆會順著滑、階梯邊緣是圓角、不會一階一階停
   ② 樹格子改成真正的樹幹圓（從場景裡樹幹那組 InstancedMesh 讀出位置與粗細）
   ③ 速度快（滑板）一幀會跨過一整格牆，所以每幀最多切 5 段，每段不超過 0.8 公尺
   被擋住時照舊設 P.hitX／P.hitZ，滑板才知道撞牆（gta-ride.js 用）。要等 gta-ride.js 把步道通道（carve）裝好才接手。
   world.blocked 的其他使用者（擺放位置、遊客、路線）不受影響：只有 P.update 執行期間才暫時放行。 */
(function () {
  "use strict";
  const T = THREE, GRASS = 1, R = 0.5, INSET = 0.1, TRUNK_R = 0.42;
  const wait = setInterval(() => { const W = window.__walk; if (document.documentElement.dataset.walk === "ready" && W && W.ride) { clearInterval(wait); start(W); } }, 200);

  function trunks(scene, G) { // 樹幹：圓柱 radiusTop 0.22、5 邊、高 2.2 的那組實例化網格
    const map = new Map();
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.geometry || o.geometry.type !== "CylinderGeometry") return;
      const p = o.geometry.parameters; if (!(Math.abs(p.radiusTop - 0.22) < 1e-3 && p.radialSegments === 5 && Math.abs(p.height - 2.2) < 1e-3)) return;
      const m = new T.Matrix4(), v = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m); m.decompose(v, q, s);
        map.set(Math.floor((v.z - G.z0) / G.cell) * G.w + Math.floor((v.x - G.x0) / G.cell), [v.x, v.z, TRUNK_R * s.x]);
      }
    });
    return map;
  }

  function start(W) {
    const world = W.world, P = W.player, G = W.map.grid, scene = world.terrain.parent;
    const tr = trunks(scene, G), solidAt = world.blocked; // 此時的 blocked 已含步道通道（carve）
    let ghost = false;
    world.blocked = (x, z) => (ghost ? false : solidAt(x, z));

    // 格子 (i,j) 是不是牆：園區外、建築、水都是；草地格子被擋＝樹，另外用圓處理
    const wallCell = (i, j) => {
      if (i < 0 || j < 0 || i >= G.w || j >= G.h) return true;
      const cx = G.x0 + (i + 0.5) * G.cell, cz = G.z0 + (j + 0.5) * G.cell;
      return solidAt(cx, cz) && world.typeAt(cx, cz) !== GRASS;
    };
    // 把角色從牆與樹幹裡推出來；回傳累積的推出方向（用來消掉撞進去的速度、告訴滑板撞牆）
    function resolve() {
      let nx = 0, nz = 0;
      for (let it = 0; it < 4; it++) {
        const ci = Math.floor((P.x - G.x0) / G.cell), cj = Math.floor((P.z - G.z0) / G.cell);
        let moved = false;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const i = ci + di, j = cj + dj;
          if (wallCell(i, j)) { // 圓 vs 方塊：找方塊上離圓心最近的點
            const x0 = G.x0 + i * G.cell + INSET, x1 = G.x0 + (i + 1) * G.cell - INSET, z0 = G.z0 + j * G.cell + INSET, z1 = G.z0 + (j + 1) * G.cell - INSET;
            const qx = Math.max(x0, Math.min(P.x, x1)), qz = Math.max(z0, Math.min(P.z, z1)), dx = P.x - qx, dz = P.z - qz, d = Math.hypot(dx, dz);
            if (d >= R) continue;
            let ux, uz, push;
            if (d > 1e-4) { ux = dx / d; uz = dz / d; push = R - d; }
            else { // 圓心在方塊裡面：往離邊最近的方向出去
              const l = P.x - x0, r = x1 - P.x, t = P.z - z0, b = z1 - P.z, m = Math.min(l, r, t, b);
              if (m === l) { ux = -1; uz = 0; } else if (m === r) { ux = 1; uz = 0; } else if (m === t) { ux = 0; uz = -1; } else { ux = 0; uz = 1; }
              push = m + R;
            }
            P.x += ux * push; P.z += uz * push; nx += ux; nz += uz; moved = true;
          } else { // 樹幹：小圓
            const t = tr.get(j * G.w + i); if (!t || !solidAt(G.x0 + (i + 0.5) * G.cell, G.z0 + (j + 0.5) * G.cell)) continue;
            const dx = P.x - t[0], dz = P.z - t[1], d = Math.hypot(dx, dz), rr = R + t[2];
            if (d >= rr) continue;
            const ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0;
            P.x += ux * (rr - d); P.z += uz * (rr - d); nx += ux; nz += uz; moved = true;
          }
        }
        if (!moved) break;
      }
      return [nx, nz];
    }

    const update = P.update.bind(P);
    P.update = function (dt) {
      const sp = Math.hypot(P.vx || 0, P.vz || 0), n = Math.max(1, Math.min(5, Math.ceil(sp * Math.min(dt, 0.05) / 0.8)));
      let hx = false, hz = false;
      for (let s = 0; s < n; s++) {
        ghost = true; try { update(dt / n); } finally { ghost = false; }
        const [nx, nz] = resolve(), len = Math.hypot(nx, nz);
        if (len > 1e-3) {
          const ux = nx / len, uz = nz / len, vn = P.vx * ux + P.vz * uz;
          if (vn < 0) { P.vx -= vn * ux; P.vz -= vn * uz; } // 只消掉撞進牆的那一份速度，沿牆的照走
          if (Math.abs(ux) > 0.35) hx = true; if (Math.abs(uz) > 0.35) hz = true;
        }
      }
      P.hitX = hx; P.hitZ = hz;
      if (solidAt(P.x, P.z) && world.typeAt(P.x, P.z) !== GRASS) P.teleport(P.x, P.z); // 萬一還嵌在牆裡（例如剛傳送），找最近的空位
    };
    world.glide = { trees: tr.size, R, update: true }; // 除錯與測試用
  }
})();
