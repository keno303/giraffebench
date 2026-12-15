// Motion: closed walking path, 20 s timeline, footstep planner, IK pose solver.
// Hooves are planted in world space during stance and only move during a planned
// swing, so they cannot slide; the legs are solved with analytic IK every frame.
(function () {
  'use strict';
  const G = window.G;
  const { clamp, lerp, smooth, bump, mod, lerpAngle, rng } = G;
  const V3 = THREE.Vector3, Quat = THREE.Quaternion;
  const DEG = Math.PI / 180;
  const LOOP = G.LOOP;

  // ------------------------------------------------------------------ paths
  function makePath(pts) {
    const n = pts.length;
    const cum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const len = cum[n];
    const at = (s, out) => {
      s = mod(s, len);
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
      const a = pts[lo], b = pts[(lo + 1) % n];
      const f = (s - cum[lo]) / Math.max(cum[lo + 1] - cum[lo], 1e-9);
      out.x = lerp(a[0], b[0], f); out.z = lerp(a[1], b[1], f);
      return out;
    };
    return { len, at, pts, cum, n };
  }
  // Teardrop loop around the drinking spot. The mother walks along the southern straight
  // towards the water, stops at its end (s = approach, heading +X), then turns left around
  // the small tip circle (radius rt) and returns around the wide end (radius rw).
  function teardrop(T0x, T0z, rt, rw, D, approach) {
    const beta = Math.asin((rw - rt) / D);
    const Ls = D * Math.cos(beta);
    const delta = (approach - Ls) / rw;
    const Ct = [0, 0], Cw = [-D, 0];
    const pts = [];
    const P = (C, r, a) => [C[0] + r * Math.sin(a), C[1] - r * Math.cos(a)];
    const arc = (C, r, a0, a1) => {
      const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / 0.02));
      for (let i = 0; i < n; i++) { const a = lerp(a0, a1, i / n); pts.push(P(C, r, a)); }
    };
    const line = (p, q) => {
      const n = Math.max(2, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.02));
      for (let i = 0; i < n; i++) { const f = i / n; pts.push([lerp(p[0], q[0], f), lerp(p[1], q[1], f)]); }
    };
    const p0 = -Math.PI - beta + delta;
    arc(Cw, rw, p0, -Math.PI - beta);
    line(P(Cw, rw, -Math.PI - beta), P(Ct, rt, -Math.PI - beta));
    arc(Ct, rt, -Math.PI - beta, -2 * Math.PI + beta);
    line(P(Ct, rt, beta), P(Cw, rw, beta));
    arc(Cw, rw, beta, p0);
    // rotate by +beta so that the heading at the end of the southern straight is +X,
    // then move that point to (T0x, T0z)
    const cb = Math.cos(beta), sb = Math.sin(beta);
    const pt = P(Ct, rt, -Math.PI - beta);
    const px = pt[0] * cb - pt[1] * sb, pz = pt[0] * sb + pt[1] * cb;
    for (const q of pts) { const x = q[0] * cb - q[1] * sb, z = q[0] * sb + q[1] * cb; q[0] = x + T0x - px; q[1] = z + T0z - pz; }
    const path = makePath(pts);
    path.sStop = approach;
    return path;
  }
  // Offset copy of a path (to the left of travel), with a mapping from the base arclength.
  function offsetPath(base, off) {
    const n = base.n, pts = [];
    for (let i = 0; i < n; i++) {
      const a = base.pts[(i - 1 + n) % n], b = base.pts[(i + 1) % n];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      pts.push([base.pts[i][0] + tz * off, base.pts[i][1] - tx * off]);
    }
    const p = makePath(pts);
    const map = p.cum;
    p.ownAt = (u) => {
      u = mod(u, base.len);
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (base.cum[m] <= u) lo = m; else hi = m; }
      const f = (u - base.cum[lo]) / Math.max(base.cum[lo + 1] - base.cum[lo], 1e-9);
      return lerp(map[lo], map[lo + 1], f);
    };
    return p;
  }

  // curvature of a path (1 / turn radius) at arclength s
  const _K1 = { x: 0, z: 0 }, _K2 = { x: 0, z: 0 }, _K3 = { x: 0, z: 0 };
  function pathKappa(path, s) {
    path.at(s + 0.15, _K1); path.at(s - 0.15, _K2); path.at(s, _K3);
    const a1 = Math.atan2(_K1.x - _K3.x, _K1.z - _K3.z), a0 = Math.atan2(_K3.x - _K2.x, _K3.z - _K2.z);
    return Math.abs(mod(a1 - a0 + Math.PI, Math.PI * 2) - Math.PI) / 0.3;
  }

  // ------------------------------------------------------------------ timeline
  const NDT = 4800;
  function tabAt(arr, t) {
    const n = arr.length - 1;
    const x = clamp(t / LOOP, 0, 1) * n, i = Math.min(Math.floor(x), n - 1);
    return lerp(arr[i], arr[i + 1], x - i);
  }
  function buildTimeline(pathM, pathC) {
    const n = NDT, dt = LOOP / n;
    const sStop = pathM.sStop, P = pathM.len;
    const sM = new Float64Array(n + 1);
    let vc = 1.3, ts = 4.85, tg = ts + 6.1;
    const shape = (t, s) => (t < 0.5 * (ts + tg) ? 1 - smooth(ts - 1.2, ts, t) : smooth(tg, tg + 1.2, t)) * (1 - 0.16 * bump(sStop - 0.4, sStop + 1.0, sStop + 2.6, sStop + 4.2, s));
    const integrate = () => { sM[0] = 0; for (let k = 0; k < n; k++) sM[k + 1] = sM[k] + vc * shape(k * dt, sM[k]) * dt; };
    // two unknowns (cruise speed, stop time): for each stop time the speed follows from the
    // perimeter (bisection), and s(ts) decreases with ts (bisection)
    {
      // 1D search on ts: for each candidate, vc solves the perimeter equation; s(ts) increases with ts
      let lo = 3, hi = 7;
      for (let outer = 0; outer < 34; outer++) {
        ts = 0.5 * (lo + hi); tg = ts + 6.1;
        let a = 0.4, c = 4;
        for (let b = 0; b < 36; b++) { vc = 0.5 * (a + c); integrate(); if (sM[n] < P) a = vc; else c = vc; }
        vc = 0.5 * (a + c); integrate();
        if (tabAt(sM, ts) > sStop) hi = ts; else lo = ts;
      }
      ts = 0.5 * (lo + hi); tg = ts + 6.1;
      let a = 0.4, c = 4;
      for (let b = 0; b < 44; b++) { vc = 0.5 * (a + c); integrate(); if (sM[n] < P) a = vc; else c = vc; }
      vc = 0.5 * (a + c); integrate();
    }
    // Gait phase advances faster per metre where the path curves, so that the animals
    // take shorter, quicker steps in the tight turns (their legs would otherwise cross).
    const pdM = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) pdM[k + 1] = pdM[k] + (sM[k + 1] - sM[k]) * (1 + 1.0 * pathKappa(pathM, sM[k]));
    // calf: follows the mother with a gap, stalls once (the stumble) and catches up
    const uC = new Float64Array(n + 1), dC = new Float64Array(n + 1), oC = new Float64Array(n + 1), pdC = new Float64Array(n + 1);
    const vM = (t) => (tabAt(sM, t + dt) - tabAt(sM, t)) / dt;
    const tStopC = ts + 1.7;
    let tSt = 2.4, tSt2 = tg + 2.0;
    const gapBase = (t) => 3.7 - 0.7 * bump(ts + 0.1, ts + 1.7, tg + 0.7, tg + 3.6, t);
    const NC = 12;
    let Lc = 1, phi0c = 0;
    for (let it = 0; it < 8; it++) {
      const gap = (t) => gapBase(t) + 1.0 * smooth(tSt, tSt + 1.3, t) * (1 - smooth(tSt + 1.4, tSt + 3.6, t)) + 0.55 * smooth(tSt2, tSt2 + 1.0, t) * (1 - smooth(tSt2 + 1.1, tSt2 + 2.8, t));
      const u0 = -gap(0); // the calf starts `gap` metres behind the mother
      uC[0] = u0;
      for (let k = 0; k < n; k++) { const t = k * dt; uC[k + 1] = uC[k] + Math.max(0, vM(t) - (gap(t + dt) - gap(t)) / dt) * dt; }
      const sc = P / (uC[n] - u0);
      for (let k = 0; k <= n; k++) uC[k] = u0 + (uC[k] - u0) * sc;
      dC[0] = 0;
      oC[0] = pathC.ownAt(u0);
      pdC[0] = 0;
      let wrap = 0, prev = oC[0];
      for (let k = 0; k < n; k++) {
        const u = uC[k];
        let kk = (pathC.ownAt(u + 0.02) - pathC.ownAt(u - 0.02)) / 0.04;
        if (kk < 0) kk += pathC.len / 0.04;
        dC[k + 1] = dC[k] + (uC[k + 1] - u) * kk;
        const o = pathC.ownAt(uC[k + 1]);
        if (o < prev - 1e-9) wrap += pathC.len;
        prev = o;
        oC[k + 1] = o + wrap;
        pdC[k + 1] = pdC[k] + (oC[k + 1] - oC[k]) * (1 + 0.8 * pathKappa(pathC, oC[k]));
      }
      Lc = pdC[n] / NC;
      phi0c = 0.98 - mod(tabAt(pdC, tStopC) / Lc, 1);
      const target = 0.38; // left fore hoof lands
      let found = -1;
      // the stumble happens on the approach, when the left fore hoof lands
      for (let k = Math.round(1.2 / dt); k < Math.round(3.8 / dt); k++) {
        const a = mod(phi0c + pdC[k] / Lc, 1), b = mod(phi0c + pdC[k + 1] / Lc, 1);
        if (a <= target && b > target && b - a < 0.5) { found = (k + (target - a) / (b - a)) * dt; break; }
      }
      if (found > 0) tSt = found;
      // a second, lighter stumble while it follows the mother away from the water
      found = -1;
      for (let k = Math.round((tg + 1.3) / dt); k < Math.round((tg + 3.2) / dt); k++) {
        const a = mod(phi0c + pdC[k] / Lc, 1), b = mod(phi0c + pdC[k + 1] / Lc, 1);
        if (a <= target && b > target && b - a < 0.5) { found = (k + (target - a) / (b - a)) * dt; break; }
      }
      if (found > 0) tSt2 = found;
    }
    return { sM, uC, dC, oC, pdM, pdC, ts, tg, vc, tStopC, tSt, tSt2, Lc, phi0c, NC, P };
  }

  // ------------------------------------------------------------------ small math
  const _m = new THREE.Matrix4(), _x = new V3(), _y = new V3(), _z = new V3();
  const _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), _v4 = new V3();
  const _q1 = new Quat(), _q2 = new Quat(), _q3 = new Quat();
  const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
  const _PF = { x: 0, z: 0 }, _PH = { x: 0, z: 0 }, _T1 = { x: 0, z: 0 }, _T2 = { x: 0, z: 0 };

  function frameQuat(dir, side, out) {
    _z.copy(dir).normalize();
    _x.copy(side).addScaledVector(_z, -side.dot(_z));
    if (_x.lengthSq() < 1e-10) _x.set(1, 0, 0).addScaledVector(_z, -_z.x);
    _x.normalize();
    _y.crossVectors(_z, _x);
    _m.makeBasis(_x, _y, _z);
    return out.setFromRotationMatrix(_m);
  }
  function twoBone(A, T, l1, l2, pole, out) {
    _v1.subVectors(T, A);
    const d = _v1.length();
    const dc = clamp(d, Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9995);
    if (d < 1e-6) _v1.set(0, -1, 0); else _v1.multiplyScalar(1 / d);
    const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc);
    const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    _v2.copy(pole).addScaledVector(_v1, -pole.dot(_v1));
    if (_v2.lengthSq() < 1e-10) _v2.set(0, 0, 1).addScaledVector(_v1, -_v1.z);
    _v2.normalize();
    return out.copy(A).addScaledVector(_v1, a).addScaledVector(_v2, h);
  }
  function swingFrom(qRef, bindDir, newDir, out) {
    _q1.copy(qRef).invert();
    _v3.copy(newDir).normalize().applyQuaternion(_q1);
    _q2.setFromUnitVectors(bindDir, _v3);
    return out.copy(qRef).multiply(_q2);
  }
  function dilateCircular(a, half) {
    const n = a.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = -half; j <= half; j++) m = Math.max(m, a[mod(i + j, n)]); out[i] = m; }
    return out;
  }
  function smoothCircular(a, half) {
    const n = a.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -half; j <= half; j++) s += a[mod(i + j, n)]; out[i] = s / (2 * half + 1); }
    return out;
  }

  // ------------------------------------------------------------------ gait planner
  function planSteps(cfg) {
    const { sOf, phi, beta, offsets, lats, jointZ, lineOff, maxSwing, minStance, explicit, suppress, bodyAt, stepH, phaseRate, hoofLen } = cfg;
    const yawOf = (B, i) => B.yaw + (i & 1 ? B.bendC : B.bendP); // fore feet: chest frame, hind feet: pelvis frame
    const dt = 1 / 240, n = Math.round(LOOP / dt);
    const feet = [];
    for (let i = 0; i < 4; i++) feet.push({ i, pos: new V3(), yaw: 0, swing: null, steps: [], lastLand: -1e9, pending: false });
    const place = (t, i, lat, fwd, out, ds) => {
      const B = bodyAt(t, ds), y = yawOf(B, i), jz = jointZ[i];
      const w = 1 + 0.35 * Math.min(B.kappa, 1.5); // wider stance in turns keeps the legs apart
      lat *= w;
      out.set(B.x + Math.sin(B.yaw) * jz + Math.sin(y) * fwd + Math.cos(y) * lat, 0, B.z + Math.cos(B.yaw) * jz + Math.cos(y) * fwd - Math.sin(y) * lat);
      return out;
    };
    const nominal = (t, i, out) => place(t, i, lats[i], lineOff[i], out);
    // first time at which the gait phase has advanced by dPhi (null if it never does)
    const findTime = (t0, dPhi, maxT) => {
      const target = phi(t0) + dPhi;
      let t = t0;
      while (t < t0 + maxT) { if (phi(t) >= target) return t; t += dt; }
      return null;
    };
    const start = (f, t, t1, to, h, tag) => {
      const from = f.pos.clone();
      const st = { t0: t, t1, from, to: to.clone(), h, yaw0: f.yaw, yaw1: yawOf(bodyAt(t1), f.i), tag: tag || '', n0: new V3(), n1: new V3() };
      st.from.y = G.terrainHeight(from.x, from.z);
      st.to.y = G.terrainHeight(to.x, to.z);
      // rest the sole on the ground: it passes through the toe, the heel and one side
      const sole = (px, pz, yaw, out) => {
        const sy = Math.sin(yaw), cy = Math.cos(yaw), hl = 0.2 * hoofLen, hw = 0.08 * hoofLen;
        const hx = px - sy * hl, hz = pz - cy * hl; // heel
        const lx = 0.5 * (px + hx) + cy * hw, lz = 0.5 * (pz + hz) - sy * hw; // left edge
        _v1.set(px - hx, G.terrainHeight(px, pz) - G.terrainHeight(hx, hz), pz - hz);
        _v2.set(lx - hx, G.terrainHeight(lx, lz) - G.terrainHeight(hx, hz), lz - hz);
        out.crossVectors(_v1, _v2).normalize();
        if (out.y < 0) out.negate();
      };
      sole(st.to.x, st.to.z, st.yaw1, st.n1);
      sole(st.from.x, st.from.z, st.yaw0, st.n0);
      f.swing = st;
      if (t >= -LOOP) f.steps.push(st);
    };
    for (let i = 0; i < 4; i++) {
      nominal(-3 * LOOP, i, feet[i].pos);
      feet[i].pos.y = G.terrainHeight(feet[i].pos.x, feet[i].pos.z);
      feet[i].yaw = yawOf(bodyAt(-3 * LOOP), i);
    }
    const ex = explicit.map((e) => Object.assign({}, e, { done: false }));
    for (let k = -3 * n; k < n; k++) {
      if (k % n === 0) for (const e of ex) e.done = false; // the scripted steps belong to every lap
      const t = k * dt, ph = phi(t), ph0 = phi(t - dt);
      for (const f of feet) {
        // hind feet lift on their own phase; each fore foot lifts a moment after its
        // ipsilateral hind foot (a pace-like walk), so the two never cross in mid-air
        const isFront = (f.i & 1) === 1;
        const crossing = !isFront && Math.floor(ph - offsets[f.i]) > Math.floor(ph0 - offsets[f.i]);
        if (f.swing) {
          if (crossing) f.pending = true; // a lift was due while the hoof was still in the air
          if (t < f.swing.t1 - 1e-9) continue;
          f.pos.copy(f.swing.to); f.yaw = f.swing.yaw1; f.lastLand = f.swing.t1; f.swing = null;
        }
        let started = false;
        for (const e of ex) {
          if (!e.done && e.foot === f.i && t >= e.t0) {
            e.done = true;
            const t1 = t + e.dur, B = bodyAt(t1), y = yawOf(B, f.i);
            const to = e.rel
              ? new V3(f.pos.x + Math.sin(y) * e.fwd + Math.cos(y) * e.lat, 0, f.pos.z + Math.cos(y) * e.fwd - Math.sin(y) * e.lat)
              : place(t1, f.i, e.lat, e.fwd - jointZ[f.i], new V3());
            start(f, t, t1, to, e.h === undefined ? stepH : e.h, 'x');
            f.pending = false;
            started = true;
            break;
          }
        }
        if (started) continue;
        if (crossing) f.pending = true;
        if (isFront && f.follow !== undefined && t >= f.follow) f.pending = true;
        const since = t - f.lastLand;
        if (!f.pending || (since < minStance && since > -1)) continue;
        let sup = false;
        for (const s of suppress) if ((s.foot < 0 || s.foot === f.i) && t >= s.t0 && t <= s.t1) sup = true;
        if (sup) continue; // the step is deferred until the window ends
        f.pending = false;
        let liftPh = Math.floor(ph - offsets[f.i]) + offsets[f.i];
        if (isFront) { liftPh = f.followPh; f.follow = undefined; }
        let t1 = ph < liftPh + beta ? findTime(t, liftPh + beta - ph, maxSwing * 1.6) : t;
        if (t1 === null) t1 = t + maxSwing;
        t1 = clamp(t1, t + maxSwing * 0.4, t + maxSwing);
        if (phi(t + 0.1) - ph < 1e-6) t1 = Math.min(t1, t + maxSwing * 0.6); // the body is stopping: put the hoof down promptly
        const phM = liftPh + (1 + beta) / 2; // phase at mid-stance of this step
        let tMid = findTime(t1, (1 - beta) / 2, 8), ds = 0;
        if (tMid === null) tMid = t1 + 8;
        // does the animal come to rest before mid-stance of this step?
        let ts = t1;
        while (ts < tMid && phi(ts + dt) - phi(ts) > 1e-9) ts += dt;
        if (ts < tMid - 1e-9 && phi(ts) < phM - 1e-6) {
          // aim for where the body would be at mid-stance, so that the footfall schedule
          // stays consistent when the animal walks on
          ds = (phM - phi(ts)) / phaseRate(sOf(ts));
          tMid = ts;
        }
        start(f, t, t1, place(tMid, f.i, lats[f.i], lineOff[f.i], new V3(), ds), stepH, '');
        if (!isFront) { const g = feet[f.i + 1]; if (!g.swing) { g.follow = t + 0.03; g.followPh = liftPh + offsets[g.i] - offsets[f.i]; } }
      }
    }
    for (const f of feet) f.steps.sort((a, b) => a.t0 - b.t0);
    return feet;
  }

  function pitchCurve(u, bo, bmax) {
    if (u < 0.3) return lerp(bo, bmax, smooth(0, 0.3, u));
    if (u < 0.72) return lerp(bmax, 10 * DEG, smooth(0.3, 0.72, u));
    if (u < 0.9) return lerp(10 * DEG, -5 * DEG, smooth(0.72, 0.9, u));
    return lerp(-5 * DEG, 0, smooth(0.9, 1, u));
  }
  function footAt(f, t, out) {
    const steps = f.steps;
    let idx = -1;
    for (let i = steps.length - 1; i >= 0; i--) if (steps[i].t0 <= t) { idx = i; break; }
    let st, tt = t, tNext;
    if (idx < 0) { st = steps[steps.length - 1]; tt = t + LOOP; tNext = steps[0].t0 + LOOP; }
    else { st = steps[idx]; tNext = idx + 1 < steps.length ? steps[idx + 1].t0 : steps[0].t0 + Math.ceil((tt - steps[0].t0) / LOOP) * LOOP; }
    out.step = st;
    if (tt < st.t1) {
      const u = (tt - st.t0) / (st.t1 - st.t0);
      const e = u * u * (3 - 2 * u), ex = lerp(u, e, 0.7);
      out.x = lerp(st.from.x, st.to.x, ex); out.z = lerp(st.from.z, st.to.z, ex);
      const bell = Math.sin(Math.PI * Math.pow(u, 0.85));
      out.y = Math.max(lerp(st.from.y, st.to.y, ex) + st.h * bell, G.terrainHeight(out.x, out.z) + 0.01 * Math.sin(Math.PI * u));
      out.yaw = lerpAngle(st.yaw0, st.yaw1, e);
      out.n.copy(st.n0).lerp(st.n1, e).normalize();
      out.pitch = pitchCurve(u, f.bo, f.bmax);
      out.swing = true; out.u = u;
    } else {
      out.x = st.to.x; out.y = st.to.y; out.z = st.to.z; out.yaw = st.yaw1; out.n.copy(st.n1);
      out.pitch = f.bo * smooth(tNext - f.tb, tNext, tt);
      out.swing = false; out.u = 0;
    }
    return out;
  }

  // ------------------------------------------------------------------ rig binding
  function makeBind(A) {
    const S = A.S, sk = A.sk, bones = sk.bones, id = sk.idx;
    const b = { legs: [] };
    const B = (i) => bones[i].pos;
    b.neckOff = new V3().subVectors(B(id.neck[0]), B(id.chest));
    b.neckLen = []; b.neckQInv = [];
    for (let i = 0; i < S.neckN; i++) {
      const nxt = i + 1 < S.neckN ? B(id.neck[i + 1]) : B(id.head);
      const d = new V3().subVectors(nxt, B(id.neck[i]));
      b.neckLen.push(d.length());
      d.normalize();
      b.neckQInv.push(frameQuat(d, AX, new Quat()).invert());
    }
    b.headQInv = frameQuat(sk.headFrame.d, AX, new Quat()).invert();
    const d = sk.headFrame.d, u = sk.headFrame.u;
    b.muzzleOff = d.clone().multiplyScalar(S.headLen * 0.99).addScaledVector(u, -0.02 * S.headLen);
    b.mouthOff = d.clone().multiplyScalar(S.headLen * 0.9).addScaledVector(u, -0.075 * S.headLen);
    const tdir = new V3(S.tail.dir[0], S.tail.dir[1], S.tail.dir[2]).normalize();
    b.tailQInv = frameQuat(tdir, AX, new Quat()).invert();
    b.tailLen = S.tail.len / 5;
    b.tailPitch0 = Math.atan2(-tdir.z, -tdir.y);
    for (const side of [1, -1]) {
      for (const which of ['hind', 'front']) {
        const nm = side > 0 ? 'L' : 'R', J = S[which], L = id[which][nm];
        const parent = which === 'front' ? id.chest : id.pelvis;
        const P = (k) => new V3((which === 'front' ? S.frontX : S.hindX) * side, J[k][0], J[k][1]);
        const toe = P('toe');
        const dir = (a, c) => new V3().subVectors(c, a).normalize();
        const upper = P(which === 'front' ? 'shoulder' : 'hip'), mid = P(which === 'front' ? 'elbow' : 'stifle'), can = P(which === 'front' ? 'knee' : 'hock'), fet = P('fetlock'), cor = P('coronet');
        b.legs.push({
          which, side, i: b.legs.length, parent, bones: L,
          jOff: new V3().subVectors(upper, B(parent)),
          Lh: upper.distanceTo(mid), Lm: mid.distanceTo(can), Lc: can.distanceTo(fet),
          dirU: dir(upper, mid), dirM: dir(mid, can), dirC: dir(can, fet),
          fetOff: new V3().subVectors(fet, toe), corOff: new V3().subVectors(cor, toe),
          swingK: which === 'front' ? 0.5 : 0.45, front: which === 'front',
        });
      }
    }
    return b;
  }
  function newPose(A) {
    const n = A.bones.length;
    const wp = [], wq = [];
    for (let i = 0; i < n; i++) { wp.push(new V3()); wq.push(new Quat()); }
    return { wp, wq, muzzle: new V3(), mouth: new V3(), feet: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, swing: false, u: 0, n: new V3(0, 1, 0), step: null })) };
  }

  // ------------------------------------------------------------------ pose solver
  const _fwd = new V3(), _left = new V3(), _J = new V3(), _E = new V3(), _K = new V3(), _F = new V3(), _C = new V3();
  const _Qf = new Quat(), _qT = new Quat(), _qY = new Quat(), _qX = new Quat(), _qP = new Quat(), _pole = new V3(), _dir = new V3();

  function solveTrunk(A, t, pose, M) {
    const S = A.S, id = A.sk.idx;
    const B = M.bodyAt(t);
    const fwd = _fwd.set(Math.sin(B.yaw), 0, Math.cos(B.yaw)), left = _left.set(Math.cos(B.yaw), 0, -Math.sin(B.yaw));
    const yC = M.yC(t), yP = M.yP(t);
    pose.body = B;
    pose.wp[0].set(B.x, 0.5 * (M.gF(t) + M.gH(t)), B.z);
    pose.wq[0].setFromAxisAngle(AY, B.yaw);
    const pz = S.pelvis[2], cz = S.chest[2];
    const Aa = cz - pz, Bh = S.chest[1] - S.pelvis[1], R = Math.hypot(Aa, Bh);
    const pitch = Math.atan2(Bh, Aa) - Math.asin(clamp((yC - yP) / R, -1, 1));
    pose.pitch = pitch;
    const sway = M.sway(t);
    pose.wp[id.pelvis].copy(pose.wp[0]).addScaledVector(fwd, pz).addScaledVector(left, sway * 0.5);
    pose.wp[id.pelvis].y = yP;
    pose.wp[id.chest].copy(pose.wp[0]).addScaledVector(fwd, cz * Math.cos(pitch)).addScaledVector(left, sway);
    pose.wp[id.chest].y = yC;
    pose.wp[id.spine].addVectors(pose.wp[id.pelvis], pose.wp[id.chest]).multiplyScalar(0.5);
    const rC = M.rollC(t), rP = M.rollP(t);
    pose.wq[id.pelvis].setFromAxisAngle(AY, B.yaw + B.bendP).multiply(_q1.setFromAxisAngle(AX, pitch)).multiply(_q2.setFromAxisAngle(AZ, rP));
    pose.wq[id.chest].setFromAxisAngle(AY, B.yaw + B.bendC).multiply(_q1.setFromAxisAngle(AX, pitch)).multiply(_q2.setFromAxisAngle(AZ, rC));
    pose.wq[id.spine].copy(pose.wq[id.pelvis]).slerp(pose.wq[id.chest], 0.5);
  }

  function solveLeg(leg, qP, foot, pose, fwd) {
    const b = leg.bones;
    _qT.setFromUnitVectors(AY, foot.n);
    _qY.setFromAxisAngle(AY, foot.yaw);
    _qX.setFromAxisAngle(AX, foot.pitch);
    _Qf.copy(_qT).multiply(_qY).multiply(_qX);
    _F.set(foot.x, foot.y, foot.z).add(_v1.copy(leg.fetOff).applyQuaternion(_Qf));
    _C.set(foot.x, foot.y, foot.z).add(_v1.copy(leg.corOff).applyQuaternion(_Qf));
    _J.copy(leg.jOff).applyQuaternion(qP).add(pose.wp[leg.parent]);
    _v2.subVectors(_F, _J);
    const fore = _v2.dot(fwd), dist = Math.max(_v2.length(), 0.2);
    let al = -leg.swingK * Math.atan2(fore, dist);
    const dmax = (leg.Lm + leg.Lc) * 0.998;
    const dOf = (a) => {
      _dir.copy(leg.dirU).applyAxisAngle(AX, a).applyQuaternion(qP);
      return _v1.copy(_J).addScaledVector(_dir, leg.Lh).distanceTo(_F);
    };
    let over = 0;
    if (dOf(al) > dmax) {
      // the leg would over-extend: swing the upper segment towards the hoof as far as needed
      let best = al, bestD = dOf(al);
      for (let k = -8; k <= 8; k++) { if (k === 0) continue; const a = al + k * 0.1, d = dOf(a); if (d < bestD) { bestD = d; best = a; } }
      if (bestD >= dmax) { over = bestD - dmax; al = best; }
      else { let lo = al, hi = best; for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (dOf(mid) > dmax) lo = mid; else hi = mid; } al = hi; }
    }
    _dir.copy(leg.dirU).applyAxisAngle(AX, al).applyQuaternion(qP);
    _E.copy(_J).addScaledVector(_dir, leg.Lh);
    _pole.copy(fwd).multiplyScalar(leg.front ? 1 : -1); _pole.y += 0.25;
    twoBone(_E, _F, leg.Lm, leg.Lc, _pole, _K);
    swingFrom(qP, leg.dirU, _v2.subVectors(_E, _J), pose.wq[b.upper]);
    swingFrom(qP, leg.dirM, _v2.subVectors(_K, _E), pose.wq[b.mid]);
    swingFrom(qP, leg.dirC, _v2.subVectors(_F, _K), pose.wq[b.cannon]);
    pose.wq[b.pastern].copy(_Qf);
    pose.wq[b.hoof].copy(_Qf);
    pose.wp[b.upper].copy(_J); pose.wp[b.mid].copy(_E); pose.wp[b.cannon].copy(_K); pose.wp[b.pastern].copy(_F); pose.wp[b.hoof].copy(_C);
    return over;
  }

  function neckForward(A, np, pose) {
    const b = A.bind, id = A.sk.idx, cq = pose.wq[id.chest];
    const side = _v4.copy(AX).applyQuaternion(cq);
    const p = _v3.copy(b.neckOff).applyQuaternion(cq).add(pose.wp[id.chest]);
    pose.wp[id.neck[0]].copy(p);
    for (let i = 0; i < 8; i++) {
      const ce = Math.cos(np.e[i]), se = Math.sin(np.e[i]), ca = Math.cos(np.a[i]), sa = Math.sin(np.a[i]);
      _v2.set(sa * ce, se, ca * ce).applyQuaternion(cq);
      frameQuat(_v2, side, pose.wq[id.neck[i]]).multiply(b.neckQInv[i]);
      p.addScaledVector(_v2, b.neckLen[i]);
      if (i < 7) pose.wp[id.neck[i + 1]].copy(p);
    }
    pose.wp[id.head].copy(p);
    const ce = Math.cos(np.eh), se = Math.sin(np.eh), ca = Math.cos(np.ah), sa = Math.sin(np.ah);
    _v2.set(sa * ce, se, ca * ce).applyQuaternion(cq);
    frameQuat(_v2, side, pose.wq[id.head]).multiply(b.headQInv);
    pose.muzzle.copy(p).add(_v1.copy(b.muzzleOff).applyQuaternion(pose.wq[id.head]));
    pose.mouth.copy(p).add(_v1.copy(b.mouthOff).applyQuaternion(pose.wq[id.head]));
  }

  function solve(A, t, pose) {
    const M = A.M, b = A.bind, id = A.sk.idx, sk = A.sk;
    solveTrunk(A, t, pose, M);
    for (let i = 0; i < 4; i++) {
      M.footAt(i, t, pose.feet[i]);
      solveLeg(b.legs[i], pose.wq[b.legs[i].parent], pose.feet[i], pose, _fwd);
    }
    const np = M.neckPose(t);
    neckForward(A, np, pose);
    // ears
    const hd = sk.headFrame.d;
    const ef = M.earFlick(t);
    pose.wq[id.earL].copy(pose.wq[id.head]).multiply(_q1.setFromAxisAngle(hd, ef));
    pose.wq[id.earR].copy(pose.wq[id.head]).multiply(_q1.setFromAxisAngle(hd, -ef * 0.8));
    // tail
    const tp = M.tailPose(t);
    const pq = pose.wq[id.pelvis], tside = _v4.copy(AX).applyQuaternion(pq);
    const p = _v3.copy(sk.bones[id.tail[0]].pos).sub(sk.bones[id.pelvis].pos).applyQuaternion(pq).add(pose.wp[id.pelvis]);
    pose.wp[id.tail[0]].copy(p);
    for (let i = 0; i < 5; i++) {
      const cp = Math.cos(tp.p[i]), sp = Math.sin(tp.p[i]);
      _v2.set(Math.sin(tp.y[i]) * cp, -cp * Math.cos(tp.y[i]), -sp).applyQuaternion(pq);
      frameQuat(_v2, tside, pose.wq[id.tail[i]]).multiply(b.tailQInv);
      p.addScaledVector(_v2, b.tailLen);
      if (i < 4) pose.wp[id.tail[i + 1]].copy(p);
    }
    // forward kinematics for bones without an explicit position
    for (let i = 0; i < sk.bones.length; i++) {
      const par = sk.bones[i].parent;
      if (par < 0) continue;
      if (i === id.spine || i === id.chest) continue;
      if (sk.bones[i].explicit) continue;
      pose.wp[i].subVectors(sk.bones[i].pos, sk.bones[par].pos).applyQuaternion(pose.wq[par]).add(pose.wp[par]);
    }
    return pose;
  }

  function applyPose(A, pose) {
    const bones = A.bones, sk = A.sk.bones, wp = pose.wp, wq = pose.wq;
    for (let i = 0; i < bones.length; i++) {
      const p = sk[i].parent;
      if (p < 0) { bones[i].position.copy(wp[i]); bones[i].quaternion.copy(wq[i]); continue; }
      _q1.copy(wq[p]).invert();
      bones[i].position.subVectors(wp[i], wp[p]).applyQuaternion(_q1);
      bones[i].quaternion.copy(_q1).multiply(wq[i]);
    }
  }

  // ------------------------------------------------------------------ per-animal motion
  const WALK = {
    adult: { e: [49, 51.5, 54, 56.5, 59, 61, 62.5, 63.5], eh: -30, nod: 1.1, bob: 0.006, roll: 0.014 },
    calf: { e: [55, 57.5, 60, 62.5, 65, 67, 69, 70], eh: -27, nod: 2.3, bob: 0.012, roll: 0.024 },
  };
  const GAIT = {
    adult: { N: 9, beta: 0.32, offsets: [0, 0.04, 0.5, 0.54], stepH: 0.2, maxSwing: 0.5, bo: 24 * DEG, bmax: 58 * DEG, tb: 0.14, kH: 0.965, R0: 1.0 },
    calf: { N: 12, beta: 0.34, offsets: [0, 0.04, 0.5, 0.54], stepH: 0.13, maxSwing: 0.36, bo: 26 * DEG, bmax: 54 * DEG, tb: 0.09, kH: 0.965, R0: 0.8 },
  };

  function makeMotion(kind, S, path, sTab, dTab, TL, extra) {
    const g = GAIT[kind], w = WALK[kind];
    const M = { kind, path, S };
    const n = sTab.length - 1, totalD = dTab[n];
    const L = totalD / g.N;
    const sOf = (t) => Math.floor(t / LOOP) * path.len + tabAt(sTab, mod(t, LOOP));
    const own = (t) => Math.floor(t / LOOP) * totalD + tabAt(dTab, mod(t, LOOP));
    const zF = S.front.toe[1] - 0.1 * S.hoof, zH = -(S.hind.toe[1] - 0.1 * S.hoof);
    const k = zH / (zF + zH);
    M.phi0 = extra.phi0;
    const phi = (t) => M.phi0 + own(t) / L;
    M.phi = phi; M.sOf = sOf; M.L = L;
    // the planner uses the phase as a function of the loop-local time, so that every lap is identical
    M.phaseLocal = (t) => M.phi0 + tabAt(dTab, mod(t, LOOP)) / L;
    M.phaseRate = (s) => (1 + g.R0 * pathKappa(path, s)) / L; // gait phase per metre
    M.bodyAt = (t, ds) => {
      const s = sOf(t) + (ds || 0);
      path.at(s + zF, _PF); path.at(s - zH, _PH);
      const B = M._b || (M._b = {});
      B.x = _PH.x + (_PF.x - _PH.x) * k; B.z = _PH.z + (_PF.z - _PH.z) * k;
      B.yaw = Math.atan2(_PF.x - _PH.x, _PF.z - _PH.z);
      B.Fx = _PF.x; B.Fz = _PF.z; B.Hx = _PH.x; B.Hz = _PH.z;
      B.s = s;
      // spine bends into the turn: fore quarters lead, hind quarters trail
      const hd = (ss) => { path.at(ss + 0.06, _T1); path.at(ss - 0.06, _T2); return Math.atan2(_T1.x - _T2.x, _T1.z - _T2.z); };
      const ad = (a, c) => mod(a - c + Math.PI, Math.PI * 2) - Math.PI;
      B.bendC = clamp(ad(hd(s + zF + 0.3), B.yaw), -0.3, 0.3) * 0.3;
      B.bendP = clamp(ad(hd(s - zH - 0.2), B.yaw), -0.55, 0.55);
      B.kappa = Math.abs(ad(hd(s + 0.4), hd(s - 0.4))) / 0.8;
      B.yawF = B.yaw + B.bendC;
      B.yawH = B.yaw + B.bendP;
      return B;
    };
    // ground heights under the fore and hind quarters, smoothed along the loop
    const nh = 1200, dtH = LOOP / nh;
    let gF = new Float32Array(nh), gH = new Float32Array(nh);
    for (let i = 0; i < nh; i++) { const B = M.bodyAt(i * dtH); gF[i] = G.terrainHeight(B.Fx, B.Fz); gH[i] = G.terrainHeight(B.Hx, B.Hz); }
    gF = smoothCircular(smoothCircular(gF, 24), 24);
    gH = smoothCircular(smoothCircular(gH, 24), 24);
    const tbl = (arr) => (t) => { const x = mod(t, LOOP) / dtH, i = Math.floor(x) % nh; return lerp(arr[i], arr[(i + 1) % nh], x - Math.floor(x)); };
    M.gF = tbl(gF); M.gH = tbl(gH);
    const speedAt = (t) => (sOf(t + 0.02) - sOf(t - 0.02)) / 0.04;
    M.speed = speedAt;
    // ---- footsteps
    // feet are placed relative to the frame of the body part they belong to
    const fX = S.frontFootX || S.frontX, hX = S.hindFootX || S.hindX;
    const lats = [hX, fX, -hX, -fX];
    const jointZ = [S.pelvis[2], S.chest[2], S.pelvis[2], S.chest[2]];
    const lineOff = [-zH - S.pelvis[2], zF - S.chest[2], -zH - S.pelvis[2], zF - S.chest[2]];
    const feet = planSteps({
      path, sOf, phi: M.phaseLocal, beta: g.beta, offsets: g.offsets, lats, jointZ, lineOff, maxSwing: g.maxSwing, minStance: 0.06,
      explicit: extra.explicit || [], suppress: extra.suppress || [], bodyAt: M.bodyAt, stepH: g.stepH, phaseRate: M.phaseRate, hoofLen: S.hoof,
    });
    for (const f of feet) { f.bo = g.bo; f.bmax = g.bmax; f.tb = g.tb; }
    M.feet = feet;
    M.footAt = (i, t, out) => footAt(feet[i], t, out);
    // ---- heights (nominal + reach-driven drop so that stance legs never over-extend)
    let yC = new Float32Array(nh), yP = new Float32Array(nh);
    const baseC = S.chest[1] * g.kH, baseP = S.pelvis[1] * g.kH;
    for (let i = 0; i < nh; i++) { const t = i * dtH; yC[i] = gF[i] + baseC - extra.dropC(t); yP[i] = gH[i] + baseP - extra.dropP(t); }
    M.rollC = () => 0; M.rollP = () => 0; M.sway = () => 0;
    for (let pass = 0; pass < 2; pass++) {
      M.yC = tbl(yC); M.yP = tbl(yP);
      const overC = new Float32Array(nh), overP = new Float32Array(nh);
      const pose = newPose(A0);
      for (let i = 0; i < nh; i++) {
        const t = i * dtH;
        solveTrunk(A0, t, pose, M);
        for (let l = 0; l < 4; l++) {
          M.footAt(l, t, pose.feet[l]);
          const leg = A0.bind.legs[l];
          const over = solveLeg(leg, pose.wq[leg.parent], pose.feet[l], pose, _fwd);
          if (leg.front) overC[i] = Math.max(overC[i], over); else overP[i] = Math.max(overP[i], over);
        }
      }
      const dC = smoothCircular(dilateCircular(overC, 22), 12), dP = smoothCircular(dilateCircular(overP, 22), 12);
      for (let i = 0; i < nh; i++) { yC[i] -= dC[i] * 1.15; yP[i] -= dP[i] * 1.15; }
    }
    M.yC = tbl(yC); M.yP = tbl(yP);
    // ---- secondary motion (roll, sway, tail, ears, neck are attached by the caller)
    M.tailPose = (t) => extra.tailPose(t);
    M.earFlick = (t) => extra.earFlick(t);
    M.neckPose = (t) => {
      const np = M._np || (M._np = { e: new Float64Array(8), a: new Float64Array(8), eh: 0, ah: 0 });
      const sp = clamp(speedAt(t) / 1.0, 0, 1.2), ph = phi(t) * Math.PI * 2;
      const nod = w.nod * DEG * sp;
      const x = extra.neck(t, np, ph, nod, w);
      for (let i = 0; i < 8; i++) {
        np.e[i] = w.e[i] * DEG + nod * (0.4 + 0.6 * i / 7) * Math.sin(2 * ph - 0.6 * i / 7 + 0.8) + x.de[i];
        np.a[i] = x.da[i] * (i + 1) / 8;
      }
      np.eh = w.eh * DEG - 0.7 * nod * Math.sin(2 * ph + 0.4) + x.deh;
      np.ah = x.dah;
      return np;
    };
    return M;
  }

  // the motion builder needs a rig for its internal checks; set before use
  let A0 = null;

  // ------------------------------------------------------------------ scene actors
  G.preparePaths = function () {
    // shoreline on the -X side; the mother stops 1.3 m from it, facing the water
    let Rw = 6;
    for (let it = 0; it < 80; it++) { const r = 5 + it * 0.025; if (G.terrainHeight(-r, 0) > 0) { Rw = r; break; } }
    const Sx = -(Rw + 1.3);
    const pathM = teardrop(Sx, 0, 1.0, 2.2, 3.0, 5.6);
    const pathC = offsetPath(pathM, 0.3);
    G.pathM = pathM; G.pathC = pathC;
    G.pathClear = (x, z) => {
      let best = 1e9;
      const p = pathM.pts;
      for (let i = 0; i < p.length; i += 6) { const d = Math.hypot(p[i][0] - x, p[i][1] - z); if (d < best) best = d; }
      return best;
    };
  };
  G.buildActors = function (scene, env) {
    const adult = G.makeGiraffe('adult'), calf = G.makeGiraffe('calf');
    scene.add(adult.mesh, calf.mesh);
    for (const a of [adult, calf]) {
      a.bind = makeBind(a);
      const id = a.sk.idx;
      a.sk.bones[id.root].explicit = true; a.sk.bones[id.pelvis].explicit = true;
      a.sk.bones[id.chest].explicit = true; a.sk.bones[id.head].explicit = true;
      for (const n of id.neck) a.sk.bones[n].explicit = true;
      for (const n of id.tail) a.sk.bones[n].explicit = true;
      for (const k of ['front', 'hind']) for (const s of ['L', 'R']) for (const q of ['upper', 'mid', 'cannon', 'pastern', 'hoof']) a.sk.bones[id[k][s][q]].explicit = true;
      a.pose = newPose(a);
    }
    const pathM = G.pathM, pathC = G.pathC;
    const TL = buildTimeline(pathM, pathC);
    G.timeline = TL;

    // ---- mother
    A0 = adult;
    const ts = TL.ts, tg = TL.tg;
    const Lm = TL.pdM[TL.pdM.length - 1] / GAIT.adult.N;
    const phi0m = 0.97 - mod(tabAt(TL.pdM, TL.ts) / Lm, 1);
    const mDrink = (t) => smooth(ts + 0.15, ts + 1.3, t) * (1 - smooth(tg - 0.45, tg + 0.7, t));
    const mother = {
      phi0: phi0m,
      // wide, staggered drinking stance; the right fore hoof steps out of it as she walks on
      explicit: [
        { foot: 1, t0: ts + 0.45, dur: 0.5, rel: true, lat: 0.27, fwd: 0.35, h: 0.08 },
        { foot: 3, t0: ts + 1.05, dur: 0.5, rel: true, lat: -0.27, fwd: -0.1, h: 0.07 },
        { foot: 3, t0: tg + 0.35, dur: 0.5, lat: -adult.S.frontX, fwd: adult.S.front.toe[1] - 0.1 + 0.66, h: 0.17 },
      ],
      suppress: [],
      dropC: (t) => 0.1 * mDrink(t),
      dropP: (t) => 0.02 * mDrink(t),
      rollC: null, rollP: null, sway: null,
      neck: null, tailPose: null, earFlick: null,
    };
    adult.M = makeMotion('adult', adult.S, pathM, TL.sM, TL.pdM, TL, mother);
    const M = adult.M;
    mother.rollC = (t) => 0.014 * Math.sin(2 * Math.PI * M.phi(t) + 0.6) * clamp(M.speed(t), 0, 1);
    mother.rollP = (t) => 0.012 * Math.sin(2 * Math.PI * M.phi(t) + 2.2) * clamp(M.speed(t), 0, 1);
    mother.sway = (t) => 0.02 * Math.sin(2 * Math.PI * M.phi(t) + 0.3) * clamp(M.speed(t), 0, 1);
    M.rollC = mother.rollC; M.rollP = mother.rollP; M.sway = mother.sway;
    const W = (k) => (Math.PI * 2 * k) / LOOP; // angular frequency with an integer number of cycles per loop
    mother.tailPose = (t) => {
      const tp = M._tp || (M._tp = { p: new Float64Array(5), y: new Float64Array(5) });
      const sw = 0.1 * Math.sin(t * W(7)) + 0.07 * Math.sin(t * W(12) + 1.0);
      const ph = mod(t + 2.0, 5.0);
      const swish = 0.55 * Math.sin(ph * 13) * bump(0, 0.1, 0.55, 0.9, ph);
      for (let i = 0; i < 5; i++) {
        tp.p[i] = adult.bind.tailPitch0 + 0.05 * i + 0.1 * Math.sin(t * W(4) + i * 0.4) * (i / 4);
        tp.y[i] = (sw + swish) * (0.25 + 0.75 * i / 4);
      }
      return tp;
    };
    mother.earFlick = (t) => { const ph = mod(t + 1.3, 4.0); return 0.5 * bump(0, 0.07, 0.12, 0.32, ph); };
    // drinking pose: solve the neck so that the muzzle reaches the water
    const drinkPose = { e: new Float64Array(8), a: new Float64Array(8), eh: 0, ah: 0 };
    const tRef = ts + 3.2;
    const zeroNeck = () => ({ de: new Float64Array(8), da: new Float64Array(8), deh: 0, dah: 0 });
    mother.neck = zeroNeck;
    const poseRef = solve(adult, tRef, newPose(adult));
    // straight ahead of the neck base, in the plane of the chest
    const nb = poseRef.wp[adult.sk.idx.neck[0]];
    const cy = poseRef.body.yaw + poseRef.body.bendC;
    const target = new V3(nb.x + Math.sin(cy) * 1.78, -0.045, nb.z + Math.cos(cy) * 1.78);
    target.y = Math.max(target.y, G.terrainHeight(target.x, target.z) + 0.05);
    {
      // unknowns: neck elevation at the base and at the tip, head elevation, lateral bend.
      // The muzzle must reach the water; a weak preference keeps the neck in a natural shape.
      const P = [-48 * DEG, -55 * DEG, -52 * DEG, 0];
      const PREF = [-48 * DEG, -55 * DEG, -52 * DEG];
      const tmp = newPose(adult);
      const NR = 6;
      const evalRes = (p) => {
        for (let i = 0; i < 8; i++) { const q = i / 7; drinkPose.e[i] = p[0] + (p[1] - p[0]) * q - 5 * DEG * 4 * q * (1 - q); drinkPose.a[i] = p[3] * (i + 1) / 8; }
        drinkPose.eh = p[2]; drinkPose.ah = p[3];
        solveTrunk(adult, tRef, tmp, M);
        neckForward(adult, drinkPose, tmp);
        return [tmp.muzzle.x - target.x, tmp.muzzle.y - target.y, tmp.muzzle.z - target.z, (p[0] - PREF[0]) * 0.15, (p[1] - PREF[1]) * 0.15, (p[2] - PREF[2]) * 0.15];
      };
      const norm = (r) => { let q = 0; for (let i = 0; i < NR; i++) q += r[i] * r[i]; return q; };
      const NP = 4;
      const LIM = [[-70 * DEG, -20 * DEG], [-92 * DEG, -35 * DEG], [-78 * DEG, -38 * DEG], [-0.3, 0.3]];
      for (let it = 0; it < 80; it++) {
        const r0 = evalRes(P), n0 = norm(r0);
        if (n0 < 1e-10) break;
        const J = [];
        for (let j = 0; j < NP; j++) { const Q = P.slice(); Q[j] += 1e-4; const r1 = evalRes(Q); J.push(r1.map((v, i) => (v - r0[i]) / 1e-4)); }
        const A = [], bv = [];
        for (let a = 0; a < NP; a++) { A.push(new Array(NP).fill(0)); bv.push(0); for (let c = 0; c < NP; c++) { let q = 0; for (let i = 0; i < NR; i++) q += J[a][i] * J[c][i]; A[a][c] = q + (a === c ? 1e-7 : 0); } let q = 0; for (let i = 0; i < NR; i++) q += J[a][i] * r0[i]; bv[a] = -q; }
        for (let c = 0; c < NP; c++) { let piv = c; for (let r = c + 1; r < NP; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r; [A[c], A[piv]] = [A[piv], A[c]]; [bv[c], bv[piv]] = [bv[piv], bv[c]]; for (let r = 0; r < NP; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k < NP; k++) A[r][k] -= f * A[c][k]; bv[r] -= f * bv[c]; } }
        const d = bv.map((v, i) => v / A[i][i]);
        let lam = 1, ok = false;
        for (let ls = 0; ls < 14; ls++) {
          const Q = P.map((v, i) => clamp(v + d[i] * lam, LIM[i][0], LIM[i][1]));
          if (norm(evalRes(Q)) < n0) { for (let i = 0; i < NP; i++) P[i] = Q[i]; ok = true; break; }
          lam *= 0.5;
        }
        if (!ok) break;
      }
      for (let i = 0; i < 8; i++) drinkPose.a[i] = P[3];
      const rr2 = evalRes(P);
      for (let i = 0; i < 8; i++) drinkPose.a[i] = P[3];
      M.drinkErr = Math.hypot(rr2[0], rr2[1], rr2[2]);
      evalRes(P);
      M.drinkPose = drinkPose; M.drinkTarget = target;
    }
    mother.neck = (t, np, ph, nod) => {
      const out = M._nx || (M._nx = { de: new Float64Array(8), da: new Float64Array(8), deh: 0, dah: 0 });
      const sip = 0.012 * Math.sin(t * W(30)) * smooth(ts + 1.6, ts + 2.0, t) * (1 - smooth(ts + 4.6, ts + 4.9, t));
      for (let i = 0; i < 8; i++) {
        const lo = smooth(ts - 0.55 + 0.045 * i, ts + 1.45 + 0.045 * i, t) * (1 - smooth(ts + 4.75 + 0.045 * (7 - i), ts + 6.35 + 0.045 * (7 - i), t));
        const de = drinkPose.e[i] + sip * (i / 7) - WALK.adult.e[i] * DEG;
        out.de[i] = de * lo;
        out.da[i] = (0.06 * Math.sin(t * W(2) + 0.4) + drinkPose.a[i] * lo) * (1 - lo) + drinkPose.a[i] * lo + 0.3 * bump(tg - 0.4, tg + 0.6, tg + 2.4, tg + 3.8, t);
      }
      const lo = smooth(ts - 0.25, ts + 1.75, t) * (1 - smooth(ts + 4.75, ts + 6.35, t));
      out.deh = (drinkPose.eh - WALK.adult.eh * DEG) * lo + sip;
      out.dah = 0.3 * bump(tg - 0.4, tg + 0.6, tg + 2.4, tg + 3.8, t) + 0.05 * Math.sin(t * W(3)) * (1 - lo) + drinkPose.ah * lo;
      return out;
    };

    // ---- calf
    A0 = calf;
    const tS = TL.tSt, tS2 = TL.tSt2;
    const stC = (t) => smooth(tS - 0.02, tS + 0.26, t) * (1 - smooth(tS + 0.5, tS + 1.05, t)) + 0.6 * smooth(tS2 - 0.02, tS2 + 0.22, t) * (1 - smooth(tS2 + 0.4, tS2 + 0.85, t));
    const dip = (t) => smooth(tS, tS + 0.22, t) * (1 - smooth(tS + 0.45, tS + 1.0, t)) + 0.55 * smooth(tS2, tS2 + 0.2, t) * (1 - smooth(tS2 + 0.35, tS2 + 0.8, t));
    const zFc = calf.S.front.toe[1] - 0.1 * calf.S.hoof, zHc = -(calf.S.hind.toe[1] - 0.1 * calf.S.hoof);
    const calfCfg = {
      phi0: TL.phi0c,
      // the stumble: the left fore hoof lands short, the right fore hoof makes a quick
      // catch step; everything else follows the ordinary footfall schedule
      explicit: [
        { foot: 1, t0: tS - 0.33, dur: 0.33, lat: calf.S.frontX, fwd: zFc + 0.38, h: 0.12 },
        { foot: 3, t0: tS + 0.08, dur: 0.26, lat: -0.17, fwd: zFc + 0.5, h: 0.12 },
      ],
      suppress: [{ foot: 1, t0: tS - 0.5, t1: tS - 0.01 }, { foot: 3, t0: tS, t1: tS + 0.6 }],
      dropC: (t) => 0.21 * stC(t),
      dropP: (t) => -0.03 * stC(t),
      rollC: null, rollP: null, sway: null, neck: null, tailPose: null, earFlick: null,
    };
    calf.M = makeMotion('calf', calf.S, pathC, TL.oC, TL.pdC, TL, calfCfg);
    const C = calf.M;
    calfCfg.rollC = (t) => -0.11 * stC(t) + 0.05 * Math.exp(-Math.max(t - tS - 0.6, 0) / 0.3) * Math.sin((t - tS - 0.6) * 13) * (t > tS + 0.6 ? 1 : 0) + 0.024 * Math.sin(2 * Math.PI * C.phi(t) + 0.6) * clamp(C.speed(t), 0, 1);
    calfCfg.rollP = (t) => 0.02 * Math.sin(2 * Math.PI * C.phi(t) + 2.2) * clamp(C.speed(t), 0, 1);
    calfCfg.sway = (t) => -0.05 * stC(t) + 0.018 * Math.sin(2 * Math.PI * C.phi(t) + 0.3) * clamp(C.speed(t), 0, 1);
    C.rollC = calfCfg.rollC; C.rollP = calfCfg.rollP; C.sway = calfCfg.sway;
    calfCfg.tailPose = (t) => {
      const tp = C._tp || (C._tp = { p: new Float64Array(5), y: new Float64Array(5) });
      const sw = 0.16 * Math.sin(t * W(10)) + 0.1 * Math.sin(t * W(17) + 1.0);
      const ph = mod(t + 0.7, 4.0);
      const swish = 0.7 * Math.sin(ph * 14) * bump(0, 0.1, 0.5, 0.85, ph);
      const up = 0.5 * dip(t) + 0.12 * Math.sin(t * W(19)) * dip(t);
      for (let i = 0; i < 5; i++) {
        tp.p[i] = calf.bind.tailPitch0 + 0.06 * i + up * (i + 1) / 5 + 0.12 * Math.sin(t * W(6) + i * 0.5) * (i / 4);
        tp.y[i] = (sw + swish + 0.5 * dip(t) * Math.sin(t * W(54) + i)) * (0.25 + 0.75 * i / 4);
      }
      return tp;
    };
    calfCfg.earFlick = (t) => { const ph = mod(t + 0.4, 2.5); return 0.6 * bump(0, 0.07, 0.12, 0.3, ph) + 0.7 * dip(t); };
    calfCfg.neck = (t, np, ph, nod) => {
      const out = C._nx || (C._nx = { de: new Float64Array(8), da: new Float64Array(8), deh: 0, dah: 0 });
      const dp = dip(t), up = bump(tS + 0.85, tS + 1.1, tS + 1.25, tS + 1.65, t);
      const look = 0.42 * Math.sin((t - ts) * W(3) + 0.5) * bump(ts + 1.9, ts + 2.8, tg + 0.2, tg + 1.3, t) + 0.06 * Math.sin(t * W(3));
      const shake = 0.14 * Math.sin((t - tS - 1.0) * 19) * bump(tS + 0.95, tS + 1.1, tS + 1.4, tS + 1.75, t);
      const wgt = [0.45, 0.65, 0.8, 0.95, 1.05, 1.15, 1.25, 1.35];
      for (let i = 0; i < 8; i++) { out.de[i] = -0.4 * dp * wgt[i] + 0.1 * up * wgt[i]; out.da[i] = look + shake * (i / 7); }
      out.deh = -0.2 * dp + 0.1 * up;
      out.dah = look * 1.1 + shake;
      return out;
    };

    // ---- ripples and drips
    const scan = (t) => { const p = solve(adult, t, newPose(adult)); return p; };
    let tIn = -1, tOut = -1;
    for (let t = ts; t < tg; t += 1 / 120) {
      const p = scan(t);
      const wet = p.muzzle.y < 0.0 && G.terrainHeight(p.muzzle.x, p.muzzle.z) < -0.02;
      if (wet && tIn < 0) tIn = t;
      if (!wet && tIn >= 0 && tOut < 0) tOut = t;
    }
    const rin = scan(tIn), rout = scan(tOut);
    env.addRipple(rin.muzzle.x, rin.muzzle.z, tIn, 1.0);
    env.addRipple(rout.muzzle.x, rout.muzzle.z, tOut, 0.8);
    const rr = rng(77);
    for (let t = tIn + 0.38; t < tOut - 0.1; t += 0.36 + rr() * 0.22) {
      const p = scan(t);
      env.addRipple(p.muzzle.x + (rr() - 0.5) * 0.05, p.muzzle.z + (rr() - 0.5) * 0.05, t, 0.28 + rr() * 0.25);
    }
    // hoof splashes where a hoof lands in or leaves the water
    for (const a of [adult, calf]) for (const f of a.M.feet) for (const s of f.steps) {
      if (s.t0 < 0) continue;
      const hT = G.terrainHeight(s.to.x, s.to.z);
      if (hT < -0.015) { env.addRipple(s.to.x, s.to.z, s.t1, 0.75); if (G.terrainHeight(s.from.x, s.from.z) < -0.015) env.addRipple(s.from.x, s.from.z, s.t0, 0.4); }
      else if (G.terrainHeight(s.from.x, s.from.z) < -0.015) env.addRipple(s.from.x, s.from.z, s.t0, 0.4);
    }
    // drips from the mouth while the head is lifted
    const ND = 36, drips = [];
    for (let k = 0; k < ND; k++) {
      const f = k / (ND - 1);
      const t0 = tOut + 0.02 + 2.0 * Math.pow(f, 1.7);
      const p0 = scan(t0), p1 = scan(t0 + 0.02), p0b = scan(t0 - 0.02);
      const vel = new V3().subVectors(p1.mouth, p0b.mouth).multiplyScalar(1 / 0.04 * 0.45);
      vel.x += (rr() - 0.5) * 0.12; vel.z += (rr() - 0.5) * 0.12; vel.y += (rr() - 0.5) * 0.1;
      const pos = p0.mouth.clone().add(_v1.set((rr() - 0.5) * 0.03, -0.01, (rr() - 0.5) * 0.03));
      let tl = 0;
      for (let tau = 0; tau < 1.6; tau += 1 / 240) {
        const x = pos.x + vel.x * tau, z = pos.z + vel.z * tau, y = pos.y + vel.y * tau - 4.9 * tau * tau;
        const h = G.terrainHeight(x, z);
        if (y <= Math.max(h, h < 0 ? 0 : h)) { tl = tau; if (h < -0.01) env.addRipple(x, z, t0 + tau, 0.3 + 0.25 * rr()); break; }
        tl = tau;
      }
      drips.push({ t0, pos, vel, tl, r: 0.015 + rr() * 0.01 });
    }
    const dripGeo = new THREE.SphereGeometry(1, 8, 6);
    const dripMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.75, 0.82, 0.86), roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.85, emissive: new THREE.Color().setRGB(0.25, 0.28, 0.3) });
    const dripMesh = new THREE.InstancedMesh(dripGeo, dripMat, ND);
    dripMesh.frustumCulled = false;
    scene.add(dripMesh);
    const m4 = new THREE.Matrix4(), qd = new Quat(), sd = new V3(), pd = new V3(), upv = new V3(0, 1, 0);
    function updateDrips(t) {
      for (let k = 0; k < ND; k++) {
        const d = drips[k];
        const tau = mod(t - d.t0, LOOP);
        if (tau < d.tl) {
          pd.set(d.pos.x + d.vel.x * tau, d.pos.y + d.vel.y * tau - 4.9 * tau * tau, d.pos.z + d.vel.z * tau);
          _v1.set(d.vel.x, d.vel.y - 9.8 * tau, d.vel.z);
          const sp = _v1.length();
          qd.setFromUnitVectors(upv, _v1.multiplyScalar(1 / Math.max(sp, 1e-6)));
          const grow = smooth(0, 0.05, tau);
          sd.set(d.r, d.r * (1 + Math.min(sp * 0.35, 1.6)), d.r).multiplyScalar(grow);
          m4.compose(pd, qd, sd);
        } else m4.makeScale(0, 0, 0);
        dripMesh.setMatrixAt(k, m4);
      }
      dripMesh.instanceMatrix.needsUpdate = true;
    }

    const actors = {
      adult, calf, timeline: TL, drips,
      update(t) {
        solve(adult, t, adult.pose); applyPose(adult, adult.pose);
        solve(calf, t, calf.pose); applyPose(calf, calf.pose);
        updateDrips(t);
      },
      solve,
    };
    return actors;
  };

  G._motion = { solve, applyPose, newPose, planSteps, footAt, makeBind };
})();
