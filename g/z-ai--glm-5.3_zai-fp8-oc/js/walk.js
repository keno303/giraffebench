/* walk.js — gait & behaviour. Lateral-sequence walk (hooffall order
   LH, LF, RH, RF, each 25% of the cycle apart), joint flexion curves,
   body bob, neck pendulum, idle browsing, ear flicks, blinks, tail swish. */
'use strict';

const Walker = (() => {
  const frac = x => x - Math.floor(x);
  const lerp = (a, b, u) => a + (b - a) * u;
  const smooth = u => u * u * (3 - 2 * u);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function create(giraffe) {
    const st = {
      cyc: 0,                 // position in the gait cycle [0..1)
      sSm: 0,                 // smoothed speed 0..1
      walkBlend: 0,           // 1 = walking, 0 = standing idle
      prevP: new Map(),       // per-leg previous phase (strike detection)
      earState: [], tailT: 0,
      blinkNext: 2 + Math.random() * 3, blinkT: -1,
      idleYaw: 0, freq: 0,
    };
    giraffe.ears.forEach((e, i) => st.earState.push({
      next: 1 + i * 2 + Math.random() * 5, at: -1, side: i === 0 ? 1 : -1,
    }));
    const legsById = {};
    for (const L of giraffe.legs) {
      const name = (L.side > 0 ? 'L' : 'R') + (L.kind === 'front' ? 'F' : 'H');
      legsById[name] = L;
    }
    const OFF = { LH: 0.00, LF: 0.25, RH: 0.50, RF: 0.75 };  // footfall order
    let onStrike = null;

    function legPose(L, name, s, cyc, out) {
      const p = frac(cyc + OFF[name]);
      const A = (L.kind === 'front' ? 0.30 + 0.15 * s : 0.32 + 0.17 * s);
      const D = 0.66 - 0.10 * s;                    // duty factor
      let swing, flex;
      if (p < D) {                                  // stance: planted, retracts
        const u = p / D;
        swing = A * (1 - 2 * u);
        flex = 0.16 * Math.pow(Math.max(0, (u - 0.78) / 0.22), 2) * (1 + s);
      } else {                                      // swing: folds & protracts
        const u = (p - D) / (1 - D);
        swing = lerp(-A, A, smooth(u));
        flex = (0.62 + 0.35 * s) * Math.sin(Math.PI * u);
      }
      out.swing = swing; out.flex = flex; out.p = p;
      return out;
    }

    const tmp = { swing: 0, flex: 0, p: 0 };

    function update(dt, t, speedTarget, camPos) {
      const G = giraffe;
      // smooth speed & walk/idle blend
      st.sSm += (speedTarget - st.sSm) * Math.min(1, dt * 2.2);
      st.walkBlend += ((speedTarget > 0.06 ? 1 : 0) - st.walkBlend) * Math.min(1, dt * 1.4);
      const s = st.sSm, wb = st.walkBlend;
      st.freq = 0.5 + 0.55 * s;
      st.cyc = frac(st.cyc + st.freq * dt);

      /* ---- legs ---- */
      for (const L of G.legs) {
        const name = (L.side > 0 ? 'L' : 'R') + (L.kind === 'front' ? 'F' : 'H');
        legPose(L, name, s, st.cyc, tmp);
        const prev = st.prevP.get(L);
        if (prev !== undefined && prev > tmp.p && onStrike && wb > 0.3 && s > 0.05) {
          onStrike(L, s);                            // hoof just touched down
        }
        st.prevP.set(L, tmp.p);
        const w = wb;
        if (L.kind === 'front') {
          L.pivot.rotation.x = L.pivot.userData.base + tmp.swing * w;
          L.mid.rotation.x = L.mid.userData.base - tmp.flex * w;
        } else {
          L.pivot.rotation.x = L.pivot.userData.base + tmp.swing * w;
          L.stifle.rotation.x = L.stifle.userData.base + tmp.flex * 0.45 * w;
          L.hock.rotation.x = L.hock.userData.base - tmp.flex * 1.25 * w;
        }
      }

      /* ---- body: 2 small bobs per cycle, slight pitch/roll ---- */
      const ph = 2 * Math.PI * st.cyc;
      G.body.position.y = (0.030 * Math.sin(2 * ph - 0.6) - 0.012) * s * wb;
      G.body.rotation.x = 0.020 * Math.sin(2 * ph + 0.4) * wb;
      G.body.rotation.z = 0.014 * Math.sin(ph + 1.0) * wb;

      /* ---- neck pendulum + sway; head gaze-stabilised ---- */
      const pend = 0.05 * Math.sin(2 * ph + 2.1) * wb;
      const sway = 0.055 * Math.sin(ph + Math.PI) * wb;
      const idlePitch = (1 - wb) * (0.10 * Math.sin(t * 0.30) + 0.05 * Math.sin(t * 0.13 + 2));
      G.neckRoot.rotation.x = G.neckRoot.userData.base + pend + idlePitch;
      G.neckRoot.rotation.z = sway;
      for (let i = 0; i < 7; i++) {
        const v = G.verts[i];
        const micro = 0.006 * Math.sin(2 * ph + 0.4 * i) * wb;
        const idleC = (1 - wb) * 0.025 * Math.sin(t * 0.25 - i * 0.25);
        v.rotation.x = v.userData.base + micro + idleC;
        v.rotation.z = -sway * (i / 7) * 0.6;
      }
      // head: counter the neck so the muzzle stays level, plus idle looking
      let yaw = 0.10 * Math.sin(t * 0.31 + 0.7) * wb;
      if (camPos && wb < 0.5) {
        const inv = new THREE.Matrix4().copy(G.group.matrixWorld).invert();
        const lp = camPos.clone().applyMatrix4(inv);
        const ang = Math.atan2(lp.x, lp.z);
        if (Math.abs(ang) < 0.55) {
          st.idleYaw += (ang - st.idleYaw) * Math.min(1, dt * 1.5);
          yaw += st.idleYaw * (1 - wb) * 0.85;
        } else st.idleYaw *= Math.max(0, 1 - dt * 2);
      }
      G.head.rotation.x = G.head.userData.base - pend * 0.85
        + (1 - wb) * (0.05 * Math.sin(t * 0.4 + 1)) + 0.015 * Math.sin(2 * ph + 3.5) * wb;
      G.head.rotation.y = yaw;
      G.head.rotation.z = -sway * 0.5;

      /* ---- ears: random flicks ---- */
      for (let i = 0; i < 2; i++) {
        const E = st.earState[i], piv = G.ears[i];
        if (t > E.next) { E.at = t; E.next = t + 2.5 + Math.random() * 6; }
        let f = 0;
        if (E.at > 0) {
          const u = (t - E.at) / 0.4;
          if (u < 1) f = Math.sin(Math.PI * u) * E.side;
        }
        const idleCk = 0.08 * Math.sin(t * 0.5 + i * 2.1) * (1 - wb);
        piv.rotation.z = (i === 0 ? 0.55 : -0.55) + f * 0.55 + idleCk * E.side;
      }

      /* ---- blink ---- */
      if (t > st.blinkNext) { st.blinkT = t; st.blinkNext = t + 2 + Math.random() * 5; }
      let bs = 1;
      if (st.blinkT > 0) {
        const u = (t - st.blinkT) / 0.16;
        if (u < 1) bs = 1 - Math.sin(Math.PI * u) * 0.9;
      }
      for (const e of G.eyes) e.scale.y = bs;

      /* ---- tail: travelling-wave swish ---- */
      st.tailT = t;
      const swish = (0.22 + 0.35 * wb) * Math.sin(2 * Math.PI * (1.1 + 0.5 * wb) * t);
      G.tailRoot.rotation.z = swish;
      for (let i = 0; i < G.tailSegs.length; i++) {
        const seg = G.tailSegs[i];
        seg.rotation.z = 0.34 * Math.sin(2 * Math.PI * 1.1 * t - (i + 1) * 0.55)
          * (0.6 + 0.4 * wb);
        seg.rotation.x = seg.userData.base;
      }
    }

    return {
      update,
      get cycle() { return st.cyc; },
      get speed() { return st.sSm; },
      get strideLen() { return 1.5 + 1.1 * st.sSm; },   // meters per cycle
      get freq() { return st.freq; },
      get walkBlend() { return st.walkBlend; },
      set onStrike(fn) { onStrike = fn; },
    };
  }

  return { create };
})();
