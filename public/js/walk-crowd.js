/* 3D 散步的遊客：沿著真實步道走來走去的大人和小孩，讓園區有人氣。
   全部用 InstancedMesh（腿、身體、頭各一個），一百多個人也只有三次繪製；偶爾停下來看一下動物，小孩會跟在大人旁邊。
   WalkCrowd.create(scene, map, world, opts{count, shadow}) 回 { update(dt) } */
window.WalkCrowd = (function () {
  "use strict";
  const T = THREE;
  const SHIRTS = ["#e8873a", "#4aa3df", "#e0568a", "#6cc26a", "#f2c94c", "#8e6fd0", "#e25c4b", "#3fb8a8", "#f5f0e6", "#5b7bd1"];
  const PANTS = ["#3f4b66", "#58503f", "#2f3a4a", "#6a5a4a", "#3d5a4a"];
  const SKINS = ["#f2c9a0", "#e0a97c", "#c68a5c", "#8d5a3b"];
  const rnd = (a, b) => a + Math.random() * (b - a);

  function create(scene, map, world, opts) {
    // 挑夠長的步道，每條記下各段累積長度，走在上面時才知道現在在哪
    const trails = [];
    map.paths.forEach((q) => {
      const cum = [0];
      for (let i = 1; i < q.p.length; i++) cum.push(cum[i - 1] + Math.hypot(q.p[i][0] - q.p[i - 1][0], q.p[i][1] - q.p[i - 1][1]));
      if (cum[cum.length - 1] > 40) trails.push({ p: q.p, cum, len: cum[cum.length - 1], w: q.w || 3 });
    });
    if (!trails.length) return { update() {} };
    // 正門到遊客中心一帶人最多（權重 4 倍），其他地方比較少
    const hub = map.start || [0, 0];
    trails.forEach((t) => { const m = t.p[t.p.length >> 1]; t.wt = t.len * (Math.hypot(m[0] - hub[0], m[1] - hub[1]) < 320 ? 4 : 1); });
    const total = trails.reduce((s, t) => s + t.wt, 0);
    const pickTrail = () => { let r = Math.random() * total; for (const t of trails) { r -= t.wt; if (r <= 0) return t; } return trails[0]; };

    const people = [];
    const N = opts.count || 100;
    while (people.length < N) {
      const tr = pickTrail(), s = rnd(0, tr.len), dir = Math.random() < 0.5 ? 1 : -1, off = rnd(-0.45, 0.45) * tr.w * 0.6, sp = rnd(1.0, 1.7);
      const mk = (kid, ds, o2) => ({
        tr, s: Math.min(tr.len, Math.max(0, s + ds)), dir, off: off + o2, sp: kid ? sp * 0.9 : sp, kid, stop: 0, nextStop: rnd(6, 20), ph: rnd(0, 6),
        shirt: SHIRTS[Math.floor(Math.random() * SHIRTS.length)], pants: PANTS[Math.floor(Math.random() * PANTS.length)], skin: SKINS[Math.floor(Math.random() * SKINS.length)],
      });
      people.push(mk(false, 0, 0));
      if (Math.random() < 0.3 && people.length < N) people.push(mk(true, -dir * 1.1, 0.7)); // 小孩跟在大人旁邊
    }

    const M = new T.MeshLambertMaterial({ flatShading: true });
    const legs = new T.InstancedMesh(new T.BoxGeometry(0.36, 0.62, 0.22), M, people.length);
    const body = new T.InstancedMesh(new T.CapsuleGeometry(0.27, 0.45, 3, 8), M, people.length);
    const head = new T.InstancedMesh(new T.SphereGeometry(0.23, 9, 7), M, people.length);
    const col = new T.Color();
    people.forEach((q, i) => { legs.setColorAt(i, col.set(q.pants)); body.setColorAt(i, col.set(q.shirt)); head.setColorAt(i, col.set(q.skin)); });
    [legs, body, head].forEach((m) => { m.frustumCulled = false; m.castShadow = !!opts.shadow; scene.add(m); });

    const d = new T.Object3D();
    function place(q) { // 依走了多遠，算出在步道上的位置與面向
      const { p, cum } = q.tr;
      let i = 1; while (i < cum.length - 1 && cum[i] < q.s) i++;
      const seg = cum[i] - cum[i - 1] || 1, u = (q.s - cum[i - 1]) / seg;
      const ax = p[i - 1][0], az = p[i - 1][1], bx = p[i][0], bz = p[i][1];
      const tx = (bx - ax) / seg, tz = (bz - az) / seg;
      q.x = ax + (bx - ax) * u - tz * q.off; q.z = az + (bz - az) * u + tx * q.off;
      q.yaw = Math.atan2(tx * q.dir, tz * q.dir);
    }
    function update(dt) {
      people.forEach((q, i) => {
        if (q.stop > 0) q.stop -= dt;
        else {
          q.s += q.dir * q.sp * dt; q.ph += dt * q.sp * 5.5; q.nextStop -= dt;
          if (q.nextStop <= 0) { q.stop = rnd(2, 6); q.nextStop = rnd(10, 25); }
          if (q.s <= 0 || q.s >= q.tr.len) { q.dir = -q.dir; q.s = Math.min(q.tr.len, Math.max(0, q.s)); }
        }
        place(q);
        const sc = q.kid ? 0.72 : 1, y = world.heightAt(q.x, q.z), bob = q.stop > 0 ? 0 : Math.abs(Math.sin(q.ph)) * 0.05 * sc;
        d.position.set(q.x, y + 0.31 * sc, q.z); d.rotation.set(0, q.yaw, 0); d.scale.setScalar(sc); d.updateMatrix(); legs.setMatrixAt(i, d.matrix);
        d.position.y = y + 0.95 * sc + bob; d.updateMatrix(); body.setMatrixAt(i, d.matrix);
        d.position.y = y + 1.62 * sc + bob; d.updateMatrix(); head.setMatrixAt(i, d.matrix);
      });
      legs.instanceMatrix.needsUpdate = body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
    }
    update(0);
    return { update, count: people.length };
  }
  return { create };
})();
