// The story: paths, timelines, behaviours of mother and calf (all functions of loop time)
(function () {
  const G = window.G;
  const V = THREE.Vector3;
  const { clamp, lerp, sstep5, mod } = G;
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const TAU = Math.PI * 2;

  // smooth keyframe interpolation (ease between keys)
  function key(t, k) {
    if (t <= k[0][0]) return k[0][1];
    for (let i = 0; i < k.length - 1; i++) {
      if (t < k[i + 1][0]) return lerp(k[i][1], k[i + 1][1], sstep5(k[i][0], k[i + 1][0], t));
    }
    return k[k.length - 1][1];
  }
  G.key = key;

  G.setupStory = function () {
    // ---------- mother path: a clockwise oval around the waterhole's west bank ----------
    const pts = [], cx = -3.3, cz = 0.1, a = 3.45, b = 2.4;
    for (let i = 0; i < 20; i++) { const th = i / 20 * TAU; pts.push([cx + a * Math.cos(th), cz + b * Math.sin(th)]); }
    const mp = G.Path.fromControl(pts);
    const th0 = 300 * Math.PI / 180;
    const stopX = cx + a * Math.cos(th0), stopZ = cz + b * Math.sin(th0);
    const sStop = mp.closest(stopX, stopZ);

    const TS = 9.0;     // reference time inside the standing plateau
    const Wm = t => 1 - (sstep5(3.7, 5.5, t) - sstep5(12.6, 14.3, t));
    const tlM = new G.Timeline({ L: mp.L, N: 10, W: Wm, gamma: 0.5, tRef: TS, sRef: sStop, nuRef: 0 });

    // ---------- calf path: same oval, bulging toward the camera where it waits ----------
    const calfGap = 4.3;
    const M = 3000, xs = [], zs = [], o = {};
    for (let i = 0; i < M; i++) {
      const u = i / M * mp.L;
      let du = angDiff((u - (sStop - calfGap)) / mp.L * TAU, 0) / TAU * mp.L;
      const off = 1.15 * Math.exp(-Math.pow(du / 2.2, 2));
      mp.at(u, o);
      xs.push(o.x - Math.sin(o.psi) * off); zs.push(o.z + Math.cos(o.psi) * off);
    }
    const cp = new G.Path(xs, zs);
    const mpAt = mp.at(sStop - calfGap, {});
    const cStopOff = 1.15;
    const sStopC = cp.closest(mpAt.x - Math.sin(mpAt.psi) * cStopOff, mpAt.z + Math.cos(mpAt.psi) * cStopOff);
    const TST = 14.9;
    const Wc = t => (1 - (sstep5(4.6, 6.5, t) - sstep5(13.0, 14.6, t)))
      * (1 - 0.55 * sstep5(TST - 0.6, TST - 0.1, t) * (1 - sstep5(TST + 0.3, TST + 1.0, t)));
    const tlC = new G.Timeline({ L: cp.L, N: 13, W: Wc, gamma: 0.5, tRef: TS, sRef: sStopC, nuRef: 0 });

    G.story = { mp, cp, tlM, tlC, sStop, sStopC, Wm, Wc };

    // ---------- muzzle target in the water ahead of the drinking mother ----------
    const st = mp.at(sStop, {});
    let tx = st.x, tz = st.z;
    for (let d = 1.5; d < 5; d += 0.02) {
      tx = st.x + Math.cos(st.psi) * d; tz = st.z + Math.sin(st.psi) * d;
      if (G.terrainH(tx, tz) < G.waterY - 0.11) break;
    }
    G.story.target = new V(tx, G.waterY, tz);

    G.story.tStumble = TST;
  };

  // the calf's left forefoot trips on a hummock: find that step and put the hummock under it
  G.placeStumble = function () {
    const S = G.story, calf = G.calf, tl = S.tlC;
    let best = null;
    for (let k = Math.floor(tl.nuOf(S.tStumble - 3)); k < Math.floor(tl.nuOf(S.tStumble + 3)); k++) {
      const tLand = tl.tOfNu(k + 0.25 + 0.0);     // landing of LF step k  (offset .25)
      const d = Math.abs(tLand - (S.tStumble - 0.05));
      if (!best || d < best.d) best = { k, d, tLand };
    }
    S.tripK = best.k;
    S.tripT = best.tLand;
    const p = calf.plant(1, S.tripK);                 // (xz is terrain independent)
    G.mounds.push({ x: p.x + 0.05, z: p.z, r: 0.30, h: 0.15 });
    S.mound = { x: p.x, z: p.z };
    calf.cache.clear(); G.mother.cache.clear();
  };

  G.createAnimals = function () {
    const S = G.story;
    // --------- mother ---------
    const spM = Object.assign({}, G.SPEC_ADULT);
    // front feet are placed progressively wider as the mother settles to drink
    const kStop = i => Math.floor(0 - [0, 0.25, 0.5, 0.75][i] + 1e-6);
    const spreadTab = { '-3': 0.0, '-2': 0.08, '-1': 0.38, '0': 1.0, '1': 0.38, '2': 0.08, '3': 0.0 };
    spM.stepMod = function (i, k) {
      if ((i & 1) === 0) return null;
      const r = clamp(k - kStop(i), -3, 3);
      const sp = spreadTab[String(r)] || 0;
      return { fwd: 0.12 * sp, lat: 0.80 * sp };
    };
    const target = S.target;
    const lookAt = new V();
    const ctlM = function (t, c) {
      const tl = S.tlM;
      const wk = S.Wm(t);
      c.D = key(t, [[0, 0], [4.9, 0], [6.9, 1], [8.1, 1], [9.2, 0.14], [9.7, 0.14], [10.6, 1], [11.0, 1], [12.4, 0], [20, 0]]);
      c.target.copy(target);
      // lapping: small head motion while the lips are in the water
      const lap = Math.sin(TAU * 10 * t / G.T * 1.0) * 0.5 + 0.5;
      c.target.y = G.waterY - 0.02;
      c.target.x += Math.cos(TAU * 2 * t / G.T * 3) * 0.04 * c.D;
      c.dip = 0.66 * key(t, [[0, 0], [5.6, 0], [7.0, 1], [11.4, 1], [12.7, 0], [20, 0]]);
      const nuv = tl.nuOf(t);
      c.neckA = 0.05 * Math.sin(TAU * (nuv - 0.1)) * wk + 0.03 * Math.sin(TAU * 2 * t / G.T);
      c.neckB = -0.03 * Math.sin(TAU * (nuv - 0.1)) * wk;
      c.headPitch = 0.07 * Math.sin(TAU * (nuv + 0.15)) * wk;
      // glance back at the calf after the first drink
      const cpos = S.cp.at(S.tlC.sOf(t), {});
      const mpos = S.mp.at(tl.sOf(t) + 0.8, {});
      const bearing = Math.atan2(cpos.z - mpos.z, cpos.x - mpos.x);
      const lw = key(t, [[0, 0], [8.5, 0], [9.2, 1], [9.7, 1], [10.3, 0], [20, 0]]);
      c.look = clamp(angDiff(bearing, mpos.psi), -1.5, 1.5) * lw;
      c.tail = 1;
    };
    this.mother = new G.Giraffe(spM, S.mp, S.tlM, ctlM);
    this.mother.walkAmt = 1;

    // --------- calf ---------
    const spC = Object.assign({}, G.SPEC_CALF);
    spC.stepMod = function (i, k) {
      const kt = S.tripK;
      if (kt === undefined) return null;
      if (i === 1 && k === kt) return { fwd: -0.26, lift: 0.25 };          // toe catches: short, low step
      if (i === 3 && k === kt) return { fwd: 0.22, lat: 0.04 };           // quick catch-up step with the other leg
      if (i === 0 && k === kt) return { fwd: 0.10 };
      return null;
    };
    const ctlC = function (t, c) {
      const wk = S.Wc(t);
      const nuv = S.tlC.nuOf(t);
      c.neckA = 0.06 * Math.sin(TAU * (nuv - 0.1)) * wk + 0.05 * Math.sin(TAU * 3 * t / G.T);
      c.neckB = -0.04 * Math.sin(TAU * (nuv - 0.1)) * wk;
      c.headPitch = 0.09 * Math.sin(TAU * (nuv + 0.15)) * wk;
      c.tail = 1.3;
      // watch the mother while waiting
      const mp = S.mp.at(S.tlM.sOf(t), {}), cs = S.cp.at(S.tlC.sOf(t), {});
      const bearing = Math.atan2(mp.z - cs.z, mp.x - cs.x);
      const lw = key(t, [[0, 0], [6.5, 0], [8, 1], [12, 1], [13.5, 0], [20, 0]]);
      c.look = clamp(angDiff(bearing, cs.psi), -0.9, 0.9) * lw;
      c.neckA += 0.10 * lw * Math.sin(TAU * 4 * t / G.T);
      // ---- stumble: forelimbs buckle, chest drops, head swings down then is thrown up ----
      const T0 = S.tripT !== undefined ? S.tripT : 14.9;
      const st = key(t, [[T0 - 0.35, 0], [T0 + 0.12, 1], [T0 + 0.42, 0.92], [T0 + 1.25, 0], [30, 0]]);
      const rec = key(t, [[T0 + 0.3, 0], [T0 + 0.75, 1], [T0 + 1.35, 0], [30, 0]]);
      c.dip = 0.40 * st;
      c.dipL = 0.22 * st;
      c.neckA += -0.62 * st + 0.30 * rec;
      c.neckB += -0.2 * st;
      c.headPitch += -0.35 * st + 0.2 * rec;
      c.look *= 1 - st;
      c.tail = 1.3 + 1.6 * rec;
    };
    this.calf = new G.Giraffe(spC, S.cp, S.tlC, ctlC);
    this.calf.walkAmt = 1;
  };
})();
