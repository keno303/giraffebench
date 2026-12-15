// Ripple events and drips, derived analytically from the (periodic) animation
(function () {
  const G = window.G;
  const V = THREE.Vector3;
  const OFF = [0, 0.25, 0.5, 0.75];

  G.buildEffects = function (scene) {
    const m = G.mother, c = G.calf, rnd = G.rng(99);
    const dt = 1 / 120, n = Math.round(G.T / dt);
    const ev = [];                 // ripple events {x,z,t,amp,life}
    const mz = [];                 // muzzle samples
    const prevK = [[], []];
    let touching = false, lastLap = -9, liftT = -9;
    const drops = [];
    const lipPos = new V();
    for (let i = 0; i <= n + 1; i++) {
      const t = i * dt;
      m.pose(t); c.pose(t);
      mz.push({ x: m.muzzle.x, y: m.muzzle.y, z: m.muzzle.z, D: m.c.D });
    }
    // second pass with velocities
    for (let i = 1; i <= n; i++) {
      const t = i * dt;
      m.pose(t); c.pose(t);
      // hooves in the water
      [m, c].forEach((g, gi) => {
        for (let l = 0; l < 4; l++) {
          const k = Math.floor(g.tl.nuOf(t) - OFF[l]);
          const prev = prevK[gi][l];
          if (prev !== undefined && k !== prev) {
            const F = g.feet[l].pos;
            const inWater = G.terrainH(F.x, F.z) < G.waterY + 0.015;
            if (inWater) ev.push({ x: F.x, z: F.z, t, amp: gi ? 0.5 : 0.85, life: 3.5 });
          }
          // lift-off (stance -> swing)
          const ph = g.tl.nuOf(t) - OFF[l] - k;
          const phPrev = g.tl.nuOf(t - dt) - OFF[l] - Math.floor(g.tl.nuOf(t - dt) - OFF[l]);
          if (phPrev < g.spec.duty && ph >= g.spec.duty && k === Math.floor(g.tl.nuOf(t - dt) - OFF[l])) {
            const F = g.feet[l].pos;
            if (G.terrainH(F.x, F.z) < G.waterY + 0.015) ev.push({ x: F.x, z: F.z, t, amp: gi ? 0.3 : 0.5, life: 3.0 });
          }
          prevK[gi][l] = k;
        }
      });
      // muzzle on the water
      const p = mz[i], pp = mz[i - 1];
      const contact = p.y < G.waterY + 0.035 && p.D > 0.9;
      if (contact && !touching) { ev.push({ x: p.x, z: p.z, t, amp: 1.0, life: 4.0 }); lastLap = t; }
      if (contact && t - lastLap > 0.42) { ev.push({ x: p.x + (rnd() - 0.5) * 0.08, z: p.z + (rnd() - 0.5) * 0.08, t, amp: 0.42, life: 3.2 }); lastLap = t; }
      if (!contact && touching) { ev.push({ x: pp.x, z: pp.z, t, amp: 0.9, life: 4.0 }); liftT = t; }
      touching = contact;
      // drips after lifting the head
      if (liftT > -1 && t - liftT < 3.4 && !contact) {
        const age = t - liftT;
        const rate = 90 * Math.exp(-age / 0.55) + 7 * Math.exp(-age / 1.8);      // drops / s
        const cnt = rate * dt + rnd();
        const nn = Math.floor(rate * dt + rnd());
        for (let q = 0; q < nn; q++) {
          const nx = mz[Math.min(i + 3, n)], pv = mz[Math.max(i - 3, 0)];
          const cl = (v) => Math.max(-1.6, Math.min(1.6, v));
          const vx = cl((nx.x - pv.x) / (6 * dt)), vy = (nx.y - pv.y) / (6 * dt), vz = cl((nx.z - pv.z) / (6 * dt));
          const p0 = new V(p.x + (rnd() - 0.5) * 0.07, p.y - 0.03 - rnd() * 0.02, p.z + (rnd() - 0.5) * 0.07);
          const v0 = new V(vx * 0.3 + (rnd() - 0.5) * 0.35, Math.min(vy, 2) * 0.35 + rnd() * 0.2 - 0.1, vz * 0.3 + (rnd() - 0.5) * 0.35);
          // landing time on water level (y = waterY)
          const gY = 4.905;
          const disc = v0.y * v0.y + 4 * gY * (p0.y - G.waterY);
          const tl = (v0.y + Math.sqrt(Math.max(disc, 0))) / (2 * gY);
          const lx = p0.x + v0.x * tl, lz = p0.z + v0.z * tl;
          const inW = G.terrainH(lx, lz) < G.waterY;
          drops.push({ t0: t, p0, v0, tl, r: 0.016 + rnd() * 0.012 });
          if (inW) ev.push({ x: lx, z: lz, t: t + tl, amp: 0.2 + rnd() * 0.14, life: 1.9 });
        }
      }
    }
    G.events = ev;
    G.drops = drops;
    // drops mesh
    const geo = new THREE.SphereGeometry(1, 8, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.8, emissive: 0x20303a });
    const im = new THREE.InstancedMesh(geo, mat, Math.max(drops.length, 1));
    im.frustumCulled = false; im.castShadow = false;
    scene.add(im);
    G.dropMesh = im;
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V(), pos = new V(), vel = new V(), up = new V(0, 1, 0);
    G.updateDrops = function (t) {
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        let tau = G.mod(t - d.t0, G.T);
        if (tau < d.tl) {
          pos.copy(d.p0).addScaledVector(d.v0, tau); pos.y -= 4.905 * tau * tau;
          vel.copy(d.v0); vel.y -= 9.81 * tau;
          const sp = vel.length();
          q.setFromUnitVectors(up, vel.multiplyScalar(1 / (sp || 1)));
          s.set(d.r, d.r * (1 + Math.min(sp, 6) * 0.22), d.r);
          mtx.compose(pos, q, s);
        } else {
          mtx.makeScale(0, 0, 0);
        }
        im.setMatrixAt(i, mtx);
      }
      im.instanceMatrix.needsUpdate = true;
    };
    const out = [];
    G.activeRipples = function (t) {
      out.length = 0;
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        const age = G.mod(t - e.t, G.T);
        if (age < e.life) out.push({ x: e.x, z: e.z, age, amp: e.amp * 0.011 });
      }
      out.sort((a, b) => a.age - b.age);
      return out;
    };
  };
})();
