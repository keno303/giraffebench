/* Motion: closed walking paths, gait clock, footstep planner, body / limb poses, drinking,
   the calf's stumble, water ripples and drips. Everything is a pure function of loop time.
   No DOM access. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  const { smooth, smooth5, lerp, clamp, frac, DEG, bump } = G;
  const LOOP = G.LOOP, TAU = G.TAU;
  const H = G.terrainHeight;

  // ------------------------------------------------------------------ path
  function catmull(ctrl, per) {
    const n = ctrl.length, out = [];
    const P = (i) => ctrl[((i % n) + n) % n];
    for (let i = 0; i < n; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const d01 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) || 1e-4;
      const d12 = Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
      const d23 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
      const t0 = 0, t1 = d01, t2 = t1 + d12, t3 = t2 + d23;
      for (let k = 0; k < per; k++) {
        const t = t1 + (t2 - t1) * (k / per);
        const a1x = (t1 - t) / (t1 - t0) * p0[0] + (t - t0) / (t1 - t0) * p1[0];
        const a1z = (t1 - t) / (t1 - t0) * p0[1] + (t - t0) / (t1 - t0) * p1[1];
        const a2x = (t2 - t) / (t2 - t1) * p1[0] + (t - t1) / (t2 - t1) * p2[0];
        const a2z = (t2 - t) / (t2 - t1) * p1[1] + (t - t1) / (t2 - t1) * p2[1];
        const a3x = (t3 - t) / (t3 - t2) * p2[0] + (t - t2) / (t3 - t2) * p3[0];
        const a3z = (t3 - t) / (t3 - t2) * p2[1] + (t - t2) / (t3 - t2) * p3[1];
        const b1x = (t2 - t) / (t2 - t0) * a1x + (t - t0) / (t2 - t0) * a2x;
        const b1z = (t2 - t) / (t2 - t0) * a1z + (t - t0) / (t2 - t0) * a2z;
        const b2x = (t3 - t) / (t3 - t1) * a2x + (t - t1) / (t3 - t1) * a3x;
        const b2z = (t3 - t) / (t3 - t1) * a2z + (t - t1) / (t3 - t1) * a3z;
        out.push([(t2 - t) / (t2 - t1) * b1x + (t - t1) / (t2 - t1) * b2x, (t2 - t) / (t2 - t1) * b1z + (t - t1) / (t2 - t1) * b2z]);
      }
    }
    return out;
  }

  function Path(pts) {
    const n0 = pts.length, cum = new Float64Array(n0 + 1);
    for (let i = 0; i < n0; i++) { const a = pts[i], b = pts[(i + 1) % n0]; cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const L = cum[n0], n = Math.round(L / 0.01), ds = L / n;
    this.L = L; this.n = n; this.ds = ds;
    this.x = new Float64Array(n); this.z = new Float64Array(n);
    this.tx = new Float64Array(n); this.tz = new Float64Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i * ds;
      while (j < n0 - 1 && cum[j + 1] < s) j++;
      const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      const a = pts[j], b = pts[(j + 1) % n0];
      this.x[i] = a[0] + (b[0] - a[0]) * f; this.z[i] = a[1] + (b[1] - a[1]) * f;
    }
    const w = Math.max(1, Math.round(0.3 / ds));
    for (let i = 0; i < n; i++) {
      const a = (i - w + n) % n, b = (i + w) % n;
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
  }
  Path.prototype.at = function (s, out) {
    const n = this.n;
    let u = s / this.ds; u = ((u % n) + n) % n;
    const i = Math.floor(u), f = u - i, j = (i + 1) % n;
    out.x = this.x[i] + (this.x[j] - this.x[i]) * f; out.z = this.z[i] + (this.z[j] - this.z[i]) * f;
    out.tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f; out.tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    out.yaw = Math.atan2(out.tx, out.tz);
    return out;
  };
  // curvature |d yaw / ds| per sample (smoothed over +-0.15 m)
  Path.prototype.curvature = function () {
    const n = this.n, w = 15, k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i - w + n) % n, b = (i + w) % n;
      const cr = this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b], dt = this.tx[a] * this.tx[b] + this.tz[a] * this.tz[b];
      k[i] = Math.abs(Math.atan2(cr, dt)) / (2 * w * this.ds);
    }
    return k;
  };
  Path.prototype.kappa = function (kap, s) {
    const n = this.n; let u = s / this.ds; u = ((u % n) + n) % n;
    const i = Math.floor(u), f = u - i;
    return kap[i] + (kap[(i + 1) % n] - kap[i]) * f;
  };
  Path.prototype.minRadius = function () {
    let m = 1e9;
    for (let i = 0; i < this.n; i++) {
      const a = (i - 20 + this.n) % this.n, b = (i + 20) % this.n;
      const cr = this.tx[a] * this.tz[b] - this.tz[a] * this.tx[b];
      const ang = Math.asin(clamp(cr, -1, 1));
      if (Math.abs(ang) > 1e-6) m = Math.min(m, 40 * this.ds / Math.abs(ang));
    }
    return m;
  };

  // ------------------------------------------------------------------ speed profile / gait clock
  // speed profile: eases to a halt at tStop, stands until tGo, eases out again; slows down in tight turns
  // (path may be null, s0 is the arc position at t = 0, dips are extra slow-downs {a, c, w})
  function makeProfile(L, tStop, tGo, ramp, dips, path, s0) {
    const rate = 240, n = LOOP * rate, dt = 1 / rate;
    const tab = new Float64Array(n + 1);
    const base = function (t) {
      t = G.wrapTime(t);
      let v;
      if (t < tStop - ramp) v = 1;
      else if (t < tStop) v = 0.5 * (1 + Math.cos(Math.PI * (t - (tStop - ramp)) / ramp));
      else if (t < tGo) v = 0;
      else if (t < tGo + ramp) v = 0.5 * (1 - Math.cos(Math.PI * (t - tGo) / ramp));
      else v = 1;
      if (dips) for (const d of dips) v *= 1 - d.a * bump(t, d.c, d.w);
      return v;
    };
    // nominal progress (without the turn slow-down) is used to look up the curvature
    for (let i = 0; i < n; i++) tab[i + 1] = tab[i] + 0.5 * (base(i * dt) + base((i + 1) * dt)) * dt;
    const tab0 = tab.slice(), kap = path ? path.curvature() : null;
    const shape = function (t) {
      let v = base(t);
      if (kap) { const u = G.wrapTime(t) * rate, i = Math.min(n - 1, Math.floor(u)); v /= 1 + 0.7 * path.kappa(kap, s0 + L * tab0[i] / tab0[n]); }
      return v;
    };
    tab[0] = 0;
    for (let i = 0; i < n; i++) tab[i + 1] = tab[i] + 0.5 * (shape(i * dt) + shape((i + 1) * dt)) * dt;
    const v = L / tab[n];
    return {
      shape, v, tStop, tGo, ramp,
      sAt: function (t) { t = G.wrapTime(t); const u = t * rate, i = Math.min(n - 1, Math.floor(u)); return (tab[i] + (tab[i + 1] - tab[i]) * (u - i)) * v; }
    };
  }
  function makeClock(T, tStop, tGo, N, m, freeze) {
    const phiStop = m + freeze;
    const clock = function (t) {
      if (t < 0) return clock(t + LOOP) - N;       // continuous across the loop seam
      t = G.wrapTime(t);
      if (t < tStop) return t / T;
      if (t < tGo) return phiStop;
      return phiStop + (t - tGo) / T;
    };
    return clock;
  }

  function lerpAngle(a, b, f) {
    let d = b - a;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return a + d * f;
  }
  function lowpass(arr, tau, dt) {
    const a = 1 - Math.exp(-dt / tau), n = arr.length, out = new Float64Array(n);
    let s = arr[n - 1];
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { s += (arr[i] - s) * a; if (pass === 1) out[i] = s; }
    return out;
  }

  // ------------------------------------------------------------------ footstep planner
  // legs: index 0 FL, 1 FR, 2 HL, 3 HR.  Each: {off, hx, hz, toe, lat(tLand), fwd(tLand), sw:{th0,thPeak,hMin,hK}}
  function planFeet(cfg) {
    const legs = cfg.legs, dt = 1 / 480, n = Math.round(2 * LOOP / dt);
    const steps = [[], [], [], []], cur = [null, null, null, null], busy = [-1e9, -1e9, -1e9, -1e9], prevFloor = [null, null, null, null], lastLand = [-1e9, -1e9, -1e9, -1e9];
    const pa = { x: 0, z: 0, yaw: 0, tx: 0, tz: 0 }, pb = { x: 0, z: 0, yaw: 0, tx: 0, tz: 0 }, q = { x: 0, z: 0 };
    const bodyAt = function (t, o) { cfg.path.at(cfg.sAt(t), o); return o; };
    const home = function (i, t, o) {
      bodyAt(t, pa);
      const c = Math.cos(pa.yaw), s = Math.sin(pa.yaw), lx = legs[i].hx, lz = legs[i].hz;
      o.x = pa.x + lx * c + lz * s; o.z = pa.z - lx * s + lz * c;
      return o;
    };
    const addStep = function (i, t0, dur, custom, emergency) {
      const t1 = t0 + dur;
      home(i, custom ? t1 : t1 + (1 - cfg.swingFrac) * cfg.T * 0.5, q);
      bodyAt(t1, pa);
      const lat = legs[i].lat(t1) + (custom ? custom.lat : 0), fwd = legs[i].fwd(t1) + (custom ? custom.fwd : 0);
      const c = Math.cos(pa.yaw), s = Math.sin(pa.yaw);
      const x1 = q.x + lat * c + fwd * s, z1 = q.z - lat * s + fwd * c;
      const yaw1 = pa.yaw + legs[i].toe;
      // heel-lift angle reached at lift-off (so a short stance does not pop when the swing starts)
      const p0 = legs[i].sw.th0 * smooth(0, legs[i].sw.roll * 0.7, t0 - lastLand[i]) * (custom ? 0.5 : 1);
      const st = { t0, t1, x0: cur[i][0], z0: cur[i][1], yaw0: cur[i][2], x1, z1, yaw1, p0, catch: !!custom, kind: custom ? 'catch' : (emergency ? 'emerg' : 'gait'), h: custom && custom.h !== undefined ? custom.h : undefined };
      lastLand[i] = t1;
      if (t0 >= 0 && t0 < LOOP) steps[i].push(st);
      cur[i] = [x1, z1, yaw1]; busy[i] = t1;
    };
    const ex = [];
    for (const e of (cfg.extras || [])) { ex.push(e); ex.push(Object.assign({}, e, { t0: e.t0 - LOOP })); }
    for (let i = 0; i < 4; i++) if (legs[i].maxLag === undefined) legs[i].maxLag = 0.42 * cfg.reach;
    ex.sort((a, b) => a.t0 - b.t0);
    let ei = 0;
    for (let k = 0; k < n; k++) {
      const t = -LOOP + k * dt, phi = cfg.phiAt(t);
      for (let i = 0; i < 4; i++) {
        const ph = phi - legs[i].off, fl = Math.floor(ph);
        if (prevFloor[i] === null) prevFloor[i] = fl - (ph - fl < cfg.swingFrac ? 1 : 0);
        const trig = fl > prevFloor[i];
        prevFloor[i] = fl;
        if (trig && t >= busy[i]) {
          if (!cur[i]) { home(i, t, q); cur[i] = [q.x, q.z, bodyAt(t, pa).yaw + legs[i].toe]; }
          addStep(i, t, cfg.swingFrac * cfg.T);
        } else if (!trig && cur[i] && t >= busy[i] + 0.05 && t >= 0) {
          // safety net: a planted hoof left too far behind its hip steps early
          home(i, t, q);
          const la = legs[i].lat(t), fw = legs[i].fwd(t), cc = Math.cos(pa.yaw), ss = Math.sin(pa.yaw);
          if (Math.hypot(q.x + la * cc + fw * ss - cur[i][0], q.z - la * ss + fw * cc - cur[i][1]) > legs[i].maxLag) addStep(i, t, cfg.swingFrac * cfg.T * 0.85, null, true);
        }
      }
      while (ei < ex.length && ex[ei].t0 <= t + 1e-9) {
        const e = ex[ei];
        if (t < busy[e.leg] + 0.015) break;
        if (!cur[e.leg]) { home(e.leg, t, q); cur[e.leg] = [q.x, q.z, bodyAt(t, pa).yaw + legs[e.leg].toe]; }
        addStep(e.leg, t, e.dur, e);
        ei++;
      }
    }
    for (let i = 0; i < 4; i++) {
      steps[i].sort((a, b) => a.t0 - b.t0);
      const base = steps[i].slice();
      for (const s of base) if (s.t1 > LOOP) steps[i].push(Object.assign({}, s, { t0: s.t0 - LOOP, t1: s.t1 - LOOP }));
      steps[i].sort((a, b) => a.t0 - b.t0);
    }

    // --- evaluation
    const X = new V3(1, 0, 0), Yv = new V3(0, 1, 0);
    const qa = new Q4(), qy = new Q4(), qg = new Q4(), qx = new Q4(), v1 = new V3(), v2 = new V3(), nn = new V3();
    const n0 = { x: 0, y: 1, z: 0 }, n1 = { x: 0, y: 1, z: 0 };
    function frame(nrm, yaw, th, toeZ, out) {   // sole-centre offset when the hoof pivots on its toe
      nn.set(nrm.x, nrm.y, nrm.z);
      qa.setFromUnitVectors(Yv, nn); qy.setFromAxisAngle(Yv, yaw); qg.copy(qa).multiply(qy);
      qx.setFromAxisAngle(X, th);
      v1.set(0, 0, toeZ); v2.copy(v1).applyQuaternion(qx);
      return out.copy(v1).sub(v2).applyQuaternion(qg);
    }
    const evalFoot = function (i, t, out) {
      t = G.wrapTime(t);
      const st = steps[i];
      let k = -1;
      for (let j = st.length - 1; j >= 0; j--) if (st[j].t0 <= t) { k = j; break; }
      let c, nxt, nxtT0;
      if (k < 0) { c = st[st.length - 1]; nxt = st[0]; nxtT0 = st[0].t0 + LOOP; }
      else { c = st[k]; nxt = st[(k + 1) % st.length]; nxtT0 = (k + 1 < st.length) ? nxt.t0 : nxt.t0 + LOOP; }
      const L = legs[i], sw = L.sw;
      if (k < 0) t += LOOP;                       // before the first step of the loop: still in the last step of the previous loop
      if (t < c.t1) {
        const u = (t - c.t0) / (c.t1 - c.t0), e = u * u * (3 - 2 * u);
        const y0 = H(c.x0, c.z0), y1 = H(c.x1, c.z1);
        G.terrainNormal(c.x0, c.z0, n0); G.terrainNormal(c.x1, c.z1, n1);
        const len = Math.hypot(c.x1 - c.x0, c.z1 - c.z0);
        let hgt = Math.min(sw.hMax, sw.hMin + sw.hK * len) * Math.min(1, len / 0.25 + 0.35);
        if (c.h !== undefined) hgt = Math.max(hgt, c.h);        // e.g. the hoof must clear the stone it tripped on
        const p0 = c.p0 !== undefined ? c.p0 : sw.th0;
        frame(n0, c.yaw0, p0, L.toeZ, v1);
        const sx = c.x0 + v1.x, sy = y0 + v1.y, sz = c.z0 + v1.z;
        out.x = lerp(sx, c.x1, e); out.z = lerp(sz, c.z1, e);
        out.y = lerp(sy, y1, e) + hgt * 0.5 * (1 - Math.cos(TAU * Math.pow(u, 0.85)));   // zero vertical speed at lift-off and touch-down
        out.yaw = lerpAngle(c.yaw0, c.yaw1, e);
        out.nx = lerp(n0.x, n1.x, e); out.ny = lerp(n0.y, n1.y, e); out.nz = lerp(n0.z, n1.z, e);
        const nl = Math.hypot(out.nx, out.ny, out.nz); out.nx /= nl; out.ny /= nl; out.nz /= nl;
        const thL = -0.1;
        if (u < 0.35) out.pitch = lerp(p0, sw.thPeak, smooth(0, 0.35, u));
        else if (u < 0.9) out.pitch = lerp(sw.thPeak, thL, smooth(0.35, 0.9, u));
        else out.pitch = lerp(thL, 0, smooth(0.9, 1, u));
        out.gy = lerp(y0, y1, e); out.planted = false; out.swing = true;
      } else {
        G.terrainNormal(c.x1, c.z1, n1);
        const since = t - c.t1, until = nxtT0 - t;
        const th = sw.th0 * smooth(sw.roll, 0, until) * smooth(0, sw.roll * 0.7, since) * (nxt.catch ? 0.5 : 1);
        out.yaw = c.yaw1; out.pitch = th;
        out.nx = n1.x; out.ny = n1.y; out.nz = n1.z;
        if (th > 1e-5) { frame(n1, c.yaw1, th, L.toeZ, v1); out.x = c.x1 + v1.x; out.y = H(c.x1, c.z1) + v1.y; out.z = c.z1 + v1.z; }
        else { out.x = c.x1; out.y = H(c.x1, c.z1); out.z = c.z1; }
        out.gy = out.y; out.planted = true; out.swing = false;
      }
      out.y0 = H(c.x0, c.z0); out.y1 = H(c.x1, c.z1);
      return out;
    };
    return { steps, home, bodyAt, evalFoot };
  }

  // ------------------------------------------------------------------ body height from leg reach
  function legMargin(leg, vx, vy, vz) {
    const swing = Math.atan2(vz, -vy) - leg.swing0;
    const a = -leg.kRot * swing, ca = Math.cos(a), sa = Math.sin(a);
    const ex = leg.E0.x - leg.S.x, ey = leg.E0.y - leg.S.y, ez = leg.E0.z - leg.S.z;
    const Ey = ey * ca - ez * sa, Ez = ey * sa + ez * ca + leg.kSlide * swing;
    const dx = vx - ex, dy = vy - Ey, dz = vz - Ez;
    return leg.lowerLen + leg.cannonLen - Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function precomputeBody(plan, g, opt) {
    const rate = 240, n = LOOP * rate, dt = 1 / rate;
    const hF = new Float64Array(n), hH = new Float64Array(n), hL = new Float64Array(n), hR = new Float64Array(n);
    const pT = new Float64Array(n), rT = new Float64Array(n), href = new Float64Array(n);
    const foot = {}, F = new V3(), Q = new Q4(), p = {};
    const yMax = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    for (let k = 0; k < n; k++) {
      const t = k * dt;
      for (let i = 0; i < 4; i++) {
        plan.evalFoot(i, t, foot);
        if (i < 2) hF[k] += foot.gy * 0.5; else hH[k] += foot.gy * 0.5;
        if (i % 2 === 0) hL[k] += foot.gy * 0.5; else hR[k] += foot.gy * 0.5;
      }
      pT[k] = Math.atan2(hF[k] - hH[k], opt.wheel) * 0.85;
      rT[k] = Math.atan2(hL[k] - hR[k], 2 * opt.track) * 0.4;
      href[k] = 0.5 * (hF[k] + hH[k]);
    }
    const pitch = lowpass(pT, 0.22, dt), roll = lowpass(rT, 0.25, dt), hrefS = lowpass(href, 0.16, dt);
    const chestZ = g.spec.chestZ, bindH = g.bindHeight, reserve = 0.005;
    for (let k = 0; k < n; k++) {
      const t = k * dt;
      plan.bodyAt(t, p);
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), cp = Math.cos(pitch[k]), sp = Math.sin(pitch[k]), cr = Math.cos(roll[k]), sr = Math.sin(roll[k]);
      const r0x = c * cr + s * sp * sr, r0y = -c * sr + s * sp * cr, r0z = s * cp;
      const r1x = cp * sr, r1y = cp * cr, r1z = -sp;
      const r2x = -s * cr + c * sp * sr, r2y = s * sr + c * sp * cr, r2z = c * cp;
      for (let i = 0; i < 4; i++) {
        const leg = g.legs[i];
        plan.evalFoot(i, t, foot);
        g.footTarget(foot, leg, F, Q);
        const dx = F.x - p.x, dz = F.z - p.z, off = leg.front ? chestZ : 0;
        // body-frame vector = R^T * d, i.e. dot with the columns of R (r0x..r2z are the rows)
        const bx = r0x * dx + r2x * dz - leg.S.x, bz = r0z * dx + r2z * dz - off - leg.S.z, by = r0y * dx + r2y * dz - leg.S.y;
        let lo = foot.y + 0.35 * (leg.lowerLen + leg.cannonLen), hi = hrefS[k] + bindH + 0.2;
        for (let it = 0; it < 20; it++) {
          const mid = 0.5 * (lo + hi), dy = F.y - mid;
          const m = legMargin(leg, bx + r1x * dy, by + r1y * dy, bz + r1z * dy);
          if (m < reserve) hi = mid; else lo = mid;
        }
        yMax[i][k] = lo;
      }
    }
    const yRaw = new Float64Array(n), kk = 0.018;
    for (let k = 0; k < n; k++) {
      const ref = hrefS[k] + bindH;
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += Math.exp(-(yMax[i][k] - ref) / kk);
      const soft = ref - kk * Math.log(sum);
      yRaw[k] = Math.min(ref - 0.004, soft);
    }
    // The trunk follows a smoothed version of that envelope; what is left over is taken up by each
    // shoulder / hip sinking a few centimetres relative to the trunk (drop), so the body does not jerk.
    const yS = lowpass(yRaw, 0.11, dt);
    const Y = new Float64Array(n), drops = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    const maxDrop = [0.13, 0.13, 0.08, 0.08];
    for (let k = 0; k < n; k++) {
      let lim = 1e9;
      for (let i = 0; i < 4; i++) lim = Math.min(lim, yMax[i][k] + maxDrop[i]);
      Y[k] = Math.min(yS[k], lim);
      for (let i = 0; i < 4; i++) drops[i][k] = clamp(Y[k] - yMax[i][k], 0, maxDrop[i]);
    }
    for (let i = 0; i < 4; i++) {
      const sm = lowpass(drops[i], 0.05, dt);
      for (let k = 0; k < n; k++) drops[i][k] = Math.max(drops[i][k], sm[k]);
    }
    const samp = function (arr, t) { const u = G.wrapTime(t) * rate, i = Math.floor(u) % n, f = u - Math.floor(u); return arr[i] + (arr[(i + 1) % n] - arr[i]) * f; };
    return { yAt: (t) => samp(Y, t), pitchAt: (t) => samp(pitch, t), rollAt: (t) => samp(roll, t), hrefAt: (t) => samp(hrefS, t), dropAt: (i, t) => samp(drops[i], t), Y, yMax };
  }

  // ------------------------------------------------------------------ scene choreography
  const DRINK = { x: -3.0, z: 0.0 };       // mother's drinking spot (body centre)
  const WALK = 14.2;                                                    // seconds of walking per loop (both animals)
  const MT = { N: 12, m: 6, freeze: 0.95, ramp: 1.3, swingFrac: 0.36 };   // mother timing
  MT.T = WALK / MT.N; MT.tStop = (MT.m + MT.freeze) * MT.T; MT.tGo = LOOP - (MT.N - MT.m - MT.freeze) * MT.T;
  const CT = { N: 15, m: 9, freeze: 0.95, ramp: 1.0, swingFrac: 0.36 };   // calf timing
  CT.T = WALK / CT.N; CT.tStop = (CT.m + CT.freeze) * CT.T; CT.tGo = LOOP - (CT.N - CT.m - CT.freeze) * CT.T;
  const MOTHER_DOWN = [0.55, 1.65], MOTHER_UP = [3.85, 5.0];   // relative to tStop

  function newPose() {
    return { x: 0, z: 0, yaw: 0, bodyY: 0, pitch: 0, roll: 0, chestPitch: 0, chestYaw: 0, neckPitch: 0, neckCurl: 0, neckYaw: 0, neckYaw2: 0, neckRoll: 0, neckRoll2: 0, headPitch: 0, headYaw: 0, headRoll: 0,
      tail: [[0, 0], [0, 0], [0, 0], [0, 0]], ears: [0, 0], feet: [{}, {}, {}, {}], legDrop: [0, 0, 0, 0] };
  }
  G.newPose = newPose;

  G.createMotion = function () {
    const mother = new G.Giraffe('adult'), calf = new G.Giraffe('calf');
    const D = DRINK;

    // ---- paths: a closed loop made of two straight legs and two arcs (narrow turn at the water, wide turn inland)
    const mPath = (function () {
      const th = -8 * DEG, h = [Math.cos(th), -Math.sin(th)], n = [h[1], -h[0]];   // heading at the drinking spot (towards the pond centre), left normal
      const a = 0.0, d = 2.6, rt = 2.3, rf = 3.0;
      const S1 = [D.x + a * h[0], D.z + a * h[1]], Ct = [S1[0] + rt * n[0], S1[1] + rt * n[1]];
      const Tf = [D.x - d * h[0], D.z - d * h[1]], Cf = [Tf[0] + rf * n[0], Tf[1] + rf * n[1]];
      const eps = 2 * Math.atan((rf - rt) / (a + d));
      const u = [-Math.cos(eps) * h[0] + Math.sin(eps) * n[0], -Math.cos(eps) * h[1] + Math.sin(eps) * n[1]];
      const e = [Math.cos(eps) * n[0] + Math.sin(eps) * h[0], Math.cos(eps) * n[1] + Math.sin(eps) * h[1]];
      const At = [Ct[0] + rt * e[0], Ct[1] + rt * e[1]], Af = [Cf[0] + rf * e[0], Cf[1] + rf * e[1]];
      const pts = [];
      const line = (p, q, len) => { const k = Math.round(len / 0.45); for (let i = 0; i < k; i++) pts.push([lerp(p[0], q[0], i / k), lerp(p[1], q[1], i / k)]); };
      const arc = (c, r, p0, p1) => {   // left turn from direction (p0 - c) to (p1 - c)
        const a0 = Math.atan2(p0[0] - c[0], p0[1] - c[1]); let a1 = Math.atan2(p1[0] - c[0], p1[1] - c[1]);
        while (a1 < a0) a1 += TAU;
        const k = Math.max(4, Math.round((a1 - a0) * r / 0.45));
        for (let i = 0; i < k; i++) { const an = a0 + (a1 - a0) * i / k; const q = [c[0] + r * Math.sin(an), c[1] + r * Math.cos(an)], l = pts[pts.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.05) pts.push(q); }
      };
      line([D.x, D.z], S1, a); arc(Ct, rt, S1, At); line(At, Af, a + d); arc(Cf, rf, Af, Tf); line(Tf, [D.x, D.z], d);
      return new Path(catmull(pts, 6));
    })();
    const CALF_OFF = 0.55, cpts = [], cum = [0];
    for (let i = 0; i < mPath.n; i += 4) {
      cpts.push([mPath.x[i] + mPath.tz[i] * CALF_OFF, mPath.z[i] - mPath.tx[i] * CALF_OFF]);
      if (cpts.length > 1) cum.push(cum[cum.length - 1] + Math.hypot(cpts[cpts.length - 1][0] - cpts[cpts.length - 2][0], cpts[cpts.length - 1][1] - cpts[cpts.length - 2][1]));
    }
    const cPath = new Path(cpts);
    const calfArcAtMotherS = function (sm) {   // calf path arc length at the point beside mother's arc position sm
      const u = G.wrapTime(sm) / (4 * mPath.ds), i = Math.floor(u) % (cum.length - 1), f = u - Math.floor(u);
      return cum[i] + (cum[i + 1] - cum[i]) * f;
    };

    // ---- mother
    const mProf = makeProfile(mPath.L, MT.tStop, MT.tGo, MT.ramp, null, mPath, 0);
    const mClock = makeClock(MT.T, MT.tStop, MT.tGo, MT.N, MT.m, MT.freeze);
    const wide = (t) => smooth(MT.tStop - 1.9, MT.tStop - 1.5, t) * (1 - smooth(MT.tStop + 0.3, MT.tStop + 0.7, t));
    const mLegs = [
      { off: 0.25, hx: 0.20, hz: 0.50, toe: 3 * DEG, lat: (t) => 0.42 * wide(t), fwd: (t) => 0.12 * wide(t), toeZ: 0.09, sw: { th0: 0.5, thPeak: 0.9, hMin: 0.06, hK: 0.075, hMax: 0.22, roll: 0.3 } },
      { off: 0.75, hx: -0.20, hz: 0.50, toe: -3 * DEG, lat: (t) => -0.42 * wide(t), fwd: (t) => 0.12 * wide(t), toeZ: 0.09, sw: { th0: 0.5, thPeak: 0.9, hMin: 0.06, hK: 0.075, hMax: 0.22, roll: 0.3 } },
      { off: 0.0, hx: 0.21, hz: -0.62, toe: 5 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.086, sw: { th0: 0.65, thPeak: 1.2, hMin: 0.05, hK: 0.065, hMax: 0.2, roll: 0.3 } },
      { off: 0.5, hx: -0.21, hz: -0.62, toe: -5 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.086, sw: { th0: 0.65, thPeak: 1.2, hMin: 0.05, hK: 0.065, hMax: 0.2, roll: 0.3 } }
    ];
    // the mother's arc origin is the drinking spot; shift so that s(tStop) = 0
    const mS = (t) => mProf.sAt(t) - mProf.sAt(MT.tStop);
    const mPlan = planFeet({ path: mPath, sAt: mS, phiAt: mClock, T: MT.T, swingFrac: MT.swingFrac, legs: mLegs, reach: 2.3 });
    const mBody = precomputeBody(mPlan, mother, { wheel: 1.12, track: 0.2 });

    // ---- calf: follows the mother's path, offset to the inside and lagging
    const cStopArc = calfArcAtMotherS(-3.3);
    let cProf, cClock, cPlan, cBody, tS = 3.2, cLegs;
    const cLegsBase = [
      { off: 0.25, hx: 0.12, hz: 0.28, toe: 3 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.062, sw: { th0: 0.5, thPeak: 0.95, hMin: 0.04, hK: 0.07, hMax: 0.16, roll: 0.22 } },
      { off: 0.75, hx: -0.12, hz: 0.28, toe: -3 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.062, sw: { th0: 0.5, thPeak: 0.95, hMin: 0.04, hK: 0.07, hMax: 0.16, roll: 0.22 } },
      { off: 0.0, hx: 0.125, hz: -0.36, toe: 5 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.058, sw: { th0: 0.65, thPeak: 1.2, hMin: 0.035, hK: 0.06, hMax: 0.15, roll: 0.22 } },
      { off: 0.5, hx: -0.125, hz: -0.36, toe: -5 * DEG, lat: () => 0, fwd: () => 0, toeZ: 0.058, sw: { th0: 0.65, thPeak: 1.2, hMin: 0.035, hK: 0.06, hMax: 0.15, roll: 0.22 } }
    ];
    cClock = makeClock(CT.T, CT.tStop, CT.tGo, CT.N, CT.m, CT.freeze);
    for (let pass = 0; pass < 3; pass++) {
      // nominal start position (no dips) so that the calf is at its stop point at tStop
      const nom = makeProfile(cPath.L, CT.tStop, CT.tGo, CT.ramp, null, cPath, 0);
      const s0 = cStopArc - nom.sAt(CT.tStop);
      cProf = makeProfile(cPath.L, CT.tStop, CT.tGo, CT.ramp, [{ a: 0.55, c: tS + 0.3, w: 0.62 }], cPath, s0);
      const cS = (t) => s0 + cProf.sAt(t);
      const extras = [
        { leg: 0, t0: tS + 0.07, dur: 0.24, lat: 0, fwd: 0.30 },
        { leg: 3, t0: tS + 0.17, dur: 0.24, lat: 0, fwd: 0.14 },
        { leg: 2, t0: tS + 0.36, dur: 0.26, lat: 0, fwd: 0.10 },
        { leg: 1, t0: tS + 0.62, dur: 0.30, lat: 0, fwd: 0.06, h: 0.19 }
      ];
      cLegs = cLegsBase;
      cPlan = planFeet({ path: cPath, sAt: cS, phiAt: cClock, T: CT.T, swingFrac: CT.swingFrac, legs: cLegs, extras, reach: 1.36 });
      // the stumble starts when the right fore hoof lands near t ~ 3.2 s
      let best = null;
      for (const s of cPlan.steps[1]) if (s.t0 >= 0 && (!best || Math.abs(s.t1 - 3.2) < Math.abs(best.t1 - 3.2))) best = s;
      tS = best.t1;
    }
    cBody = precomputeBody(cPlan, calf, { wheel: 0.64, track: 0.125 });
    const tripStep = cPlan.steps[1].filter((s) => s.t0 >= 0).sort((a, b) => Math.abs(a.t1 - tS) - Math.abs(b.t1 - tS))[0];
    G.stumbleRock = { x: tripStep.x1 + Math.sin(tripStep.yaw1) * 0.16, z: tripStep.z1 + Math.cos(tripStep.yaw1) * 0.16, r: 0.075 };

    // ---- poses
    const mPose = newPose(), cPose = newPose();
    const P = {};
    const drink = { np: 95 * DEG, nc: 25 * DEG, ny: 0 * DEG, hp: -70 * DEG, ok: false };
    const drinkW = (t) => smooth5((t - (MT.tStop + MOTHER_DOWN[0])) / (MOTHER_DOWN[1] - MOTHER_DOWN[0])) * (1 - smooth5((t - (MT.tStop + MOTHER_UP[0])) / (MOTHER_UP[1] - MOTHER_UP[0])));
    function motherPose(t, pose) {
      t = G.wrapTime(t);
      mPlan.bodyAt(t, P);
      pose.x = P.x; pose.z = P.z; pose.yaw = P.yaw;
      const w = drinkW(t), walk = mProf.shape(t), ph = mClock(t);
      pose.bodyY = mBody.yAt(t) - 0.07 * w;
      pose.pitch = mBody.pitchAt(t) + 5.0 * DEG * w;
      for (let i = 0; i < 4; i++) pose.legDrop[i] = mBody.dropAt(i, t);
      pose.roll = mBody.rollAt(t) + walk * 1.1 * DEG * Math.sin(TAU * ph + 0.4);
      for (let i = 0; i < 4; i++) mPlan.evalFoot(i, t, pose.feet[i]);
      const sway = Math.sin(TAU * ph + 0.6);
      let np = walk * (1.2 + 2.6 * sway) * DEG, nc = 0, ny = walk * 1.5 * DEG * Math.sin(TAU * ph + 2.2), hp = -walk * 1.5 * DEG * sway, hr = 0;
      // glance back at the calf after it stumbles
      const gl = bump(t, tS + 1.15, 0.75);
      ny += 24 * DEG * gl; pose.headYaw = 16 * DEG * gl;
      // small sucking motion while the muzzle is in the water
      const suck = w * Math.sin(TAU * 1.6 * t);
      np = lerp(np, drink.np, w) + 0.45 * DEG * suck;
      nc = lerp(nc, drink.nc, w);
      ny = lerp(ny, drink.ny, w);
      hp = lerp(hp, drink.hp, w) - 0.3 * DEG * suck;
      pose.neckPitch = np; pose.neckCurl = nc; pose.neckYaw = ny; pose.neckYaw2 = 0; pose.neckRoll = 0; pose.neckRoll2 = 0;
      pose.headPitch = hp; pose.headRoll = hr;
      tailPose(pose, t, walk, ph, 0);
      earsPose(pose, t, [2.2, 7.9, 14.1], [4.6, 11.3, 17.8]);
      return pose;
    }
    function tailPose(pose, t, walk, ph, seed) {
      const sw = Math.sin(TAU * (t / LOOP) * 4 + seed) * 5 * DEG;
      let flick = 0;
      const ev = seed ? [1.1, 6.4, 10.2, 15.3, 18.6] : [3.0, 9.6, 16.4];
      for (const e of ev) flick += 34 * DEG * bump(t, e, 0.55) * Math.sin(TAU * 1.8 * (t - e + 0.55));
      const back = (5 + 5 * walk + 3 * walk * Math.sin(TAU * ph * 2 + seed)) * DEG;
      const lat = sw + flick;
      pose.tail[0][0] = back; pose.tail[0][1] = lat * 0.45;
      pose.tail[1][0] = back * 0.4; pose.tail[1][1] = lat * 0.5;
      pose.tail[2][0] = back * 0.2; pose.tail[2][1] = lat * 0.55;
      pose.tail[3][0] = 0; pose.tail[3][1] = lat * 0.5;
    }
    function earsPose(pose, t, el, er) {
      let a = 0, b = 0;
      for (const e of el) a += bump(t, e, 0.2);
      for (const e of er) b += bump(t, e, 0.2);
      pose.ears[0] = 0.5 * a; pose.ears[1] = 0.5 * b;
    }
    function calfPose(t, pose) {
      t = G.wrapTime(t);
      cPlan.bodyAt(t, P);
      pose.x = P.x; pose.z = P.z; pose.yaw = P.yaw;
      const walk = cProf.shape(t), ph = cClock(t);
      const tau = G.wrapDiff(t, tS, LOOP);
      const drop = smooth(0, 0.13, tau) * (1 - smooth(0.42, 1.05, tau));
      const ns = smooth(-0.02, 0.12, tau) * (1 - smooth(0.5, 1.25, tau));
      pose.bodyY = cBody.yAt(t) - 0.075 * drop + 0.006 * bump(tau, 1.12, 0.22);
      for (let i = 0; i < 4; i++) pose.legDrop[i] = cBody.dropAt(i, t);
      pose.pitch = cBody.pitchAt(t) + 11 * DEG * drop;
      pose.roll = cBody.rollAt(t) + 5 * DEG * drop + walk * 1.6 * DEG * Math.sin(TAU * ph + 0.4);
      for (let i = 0; i < 4; i++) cPlan.evalFoot(i, t, pose.feet[i]);
      const sway = Math.sin(TAU * ph + 0.9);
      let np = walk * (2.5 + 5.5 * sway) * DEG + 34 * DEG * ns;
      let nc = 12 * DEG * ns;
      let ny = walk * 2.2 * DEG * Math.sin(TAU * ph + 2.2);
      let hp = -walk * 3.0 * DEG * sway - 18 * DEG * ns;
      let hy = 0;
      // shakes its head after recovering
      hy += 13 * DEG * bump(tau, 1.55, 0.42) * Math.sin(TAU * 2.6 * (tau - 1.15));
      // waits by the water: looks around, sniffs towards the ground, watches mother leave
      const idle = smooth(CT.tStop + 0.2, CT.tStop + 0.9, t) * (1 - smooth(CT.tGo - 0.6, CT.tGo + 0.2, t));
      ny += idle * 13 * DEG * Math.sin(TAU * (t - CT.tStop) / 3.2);
      hy += idle * 10 * DEG * Math.sin(TAU * (t - CT.tStop) / 3.2 + 0.9);
      const sniff = bump(t, CT.tStop + 2.6, 1.0);
      np += 30 * DEG * sniff; nc += 8 * DEG * sniff; hp -= 12 * DEG * sniff;
      pose.neckPitch = np; pose.neckCurl = nc; pose.neckYaw = ny; pose.neckYaw2 = 0; pose.neckRoll = 0; pose.neckRoll2 = 0;
      pose.headPitch = hp; pose.headYaw = hy; pose.headRoll = 0;
      tailPose(pose, t, walk, ph, 1.7);
      earsPose(pose, t, [1.3, 5.9, 9.4, 13.2, 17.1], [3.1, 7.6, 11.9, 15.5, 19.0]);
      return pose;
    }

    // ---- solve the mother's drinking pose (neck IK) so that the muzzle reaches the water
    const hd = mPath.at(0, {}), hx = hd.tx, hz = hd.tz;     // she drinks straight ahead of where she stands
    let dShore = 0;
    while (G.pondD(D.x + hx * dShore, D.z + hz * dShore) >= 1 && dShore < 6) dShore += 0.01;
    const target = new V3(D.x + hx * (dShore + 0.42), -0.04, D.z + hz * (dShore + 0.42));
    const tDrink = MT.tStop + MOTHER_DOWN[1] + 0.2;
    (function solveDrink() {
      const pose = motherPose(tDrink, mPose), x = [drink.np, drink.nc, drink.ny, drink.hp], mz = new V3(), d = new V3(), hq = new Q4();
      const ha = new V3(0, Math.sin(mother.spec.head.pitch * DEG), Math.cos(mother.spec.head.pitch * DEG));
      const resid = function (v, out) {
        drink.np = v[0]; drink.nc = v[1]; drink.ny = v[2]; drink.hp = v[3];
        motherPose(tDrink, pose);
        mother.setPose(pose); mother.muzzleWorld(mz);
        mother.bones.head.getWorldQuaternion(hq);
        d.copy(ha).applyQuaternion(hq);
        out[0] = mz.x - target.x; out[1] = mz.y - target.y; out[2] = mz.z - target.z;
        out[3] = (Math.atan2(d.y, Math.hypot(d.x, d.z)) + 70 * DEG) * 0.6;
      };
      const r = [0, 0, 0, 0], r2 = [0, 0, 0, 0], rn = [0, 0, 0, 0], J = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
      const norm = (v) => { let e = 0; for (let i = 0; i < 4; i++) e += v[i] * v[i]; return Math.sqrt(e); };
      let lam = 0.05;
      for (let it = 0; it < 80; it++) {
        resid(x, r);
        const err = norm(r);
        if (G.MOTION_DEBUG) console.log('drink it', it, 'err', err.toExponential(3), 'lam', lam.toExponential(1), 'x', x.map((v) => (v / DEG).toFixed(2)).join(' '));
        if (err < 1e-4) break;
        for (let j = 0; j < 4; j++) { const v = x.slice(); v[j] += 1e-3; resid(v, r2); for (let i = 0; i < 4; i++) J[i][j] = (r2[i] - r[i]) / 1e-3; }
        // Levenberg-Marquardt step with a simple trust region on the damping
        let accepted = false;
        for (let tr = 0; tr < 8 && !accepted; tr++) {
          const A = [], b = [];
          for (let i = 0; i < 4; i++) { A.push([]); for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += J[k][i] * J[k][j]; A[i].push(s + (i === j ? lam : 0)); } let s = 0; for (let k = 0; k < 4; k++) s += J[k][i] * r[k]; b.push(-s); }
          for (let i = 0; i < 4; i++) { let m = i; for (let k = i + 1; k < 4; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]]; for (let k = i + 1; k < 4; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; } }
          const dx = [0, 0, 0, 0];
          for (let i = 3; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < 4; j++) s -= A[i][j] * dx[j]; dx[i] = s / A[i][i]; }
          const xn = x.map((v, j) => v + clamp(dx[j], -0.3, 0.3));
          resid(xn, rn);
          if (norm(rn) < err) { for (let j = 0; j < 4; j++) x[j] = xn[j]; lam = Math.max(1e-5, lam * 0.4); accepted = true; }
          else lam *= 4;
        }
        if (!accepted) break;
      }
      resid(x, r);
      drink.np = x[0]; drink.nc = x[1]; drink.ny = x[2]; drink.hp = x[3];
      drink.err = Math.hypot(r[0], r[1], r[2]);
      drink.ok = drink.err < 0.02;
    })();

    // ---- ripples: muzzle entering / drinking / leaving, drips landing in the pond
    const ripples = [];
    const mzA = new V3(), mzB = new V3();
    let tIn = -1, tOut = -1;
    for (let t = MT.tStop + MOTHER_DOWN[0]; t < MT.tStop + MOTHER_DOWN[1] + 0.3; t += 1 / 240) {
      motherPose(t, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
      if (mzA.y <= 0) { tIn = t; break; }
    }
    for (let t = MT.tStop + MOTHER_UP[0] - 0.2; t < MT.tStop + MOTHER_UP[1]; t += 1 / 240) {
      motherPose(t, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
      if (mzA.y > 0) { tOut = t; break; }
    }
    motherPose(tIn, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
    ripples.push({ x: mzA.x, z: mzA.z, t0: tIn, amp: 0.015, pri: 3 });
    for (let t = tIn + 0.55; t < tOut - 0.15; t += 0.62) {
      motherPose(t, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
      ripples.push({ x: mzA.x + 0.02, z: mzA.z, t0: t, amp: 0.0075, pri: 2 });
    }
    motherPose(tOut, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
    ripples.push({ x: mzA.x, z: mzA.z, t0: tOut, amp: 0.012, pri: 3 });

    // ---- drips from the mother's mouth after she lifts her head
    const rnd = G.rng(4711), drips = [];
    const dt0 = tOut + 0.03;
    for (let i = 0; i < 46; i++) {
      const f = i / 45, tb = dt0 + 3.3 * Math.pow(f, 1.7) + (rnd() - 0.5) * 0.05 * (1 - f);
      motherPose(tb, mPose); mother.setPose(mPose); mother.muzzleWorld(mzA);
      motherPose(tb + 0.02, mPose); mother.setPose(mPose); mother.muzzleWorld(mzB);
      const v0 = mzB.clone().sub(mzA).divideScalar(0.02).multiplyScalar(0.55);
      v0.x += (rnd() - 0.5) * 0.2; v0.z += (rnd() - 0.5) * 0.2; v0.y = Math.min(v0.y, 0.2) - rnd() * 0.15;
      const p0 = mzA.clone(); p0.y -= 0.01;
      let life = 2.5, hitWater = false;
      for (let tau = 0.01; tau < 2.5; tau += 0.01) {
        const y = p0.y + v0.y * tau - 4.905 * tau * tau;
        const x = p0.x + v0.x * tau, z = p0.z + v0.z * tau;
        const inPond = G.pondD(x, z) < 1;
        const surf = inPond ? 0 : H(x, z);
        if (y <= surf) { life = tau; hitWater = inPond; if (inPond) ripples.push({ x, z, t0: tb + tau, amp: 0.0055 + 0.004 * rnd(), pri: 1 }); break; }
      }
      drips.push({ t0: tb, p0, v0, life, r: 0.009 + 0.011 * rnd() * (1 - 0.5 * f) });
    }
    ripples.sort((a, b) => b.pri - a.pri);
    const rippleList = ripples.slice(0, 40);

    const dripGeo = new THREE.SphereGeometry(1, 8, 6);
    const dripMat = new THREE.MeshStandardMaterial({ color: 0xd6e6ee, roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.82 });
    const dripMesh = new THREE.InstancedMesh(dripGeo, dripMat, drips.length);
    dripMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    dripMesh.frustumCulled = false;
    dripMesh.name = 'drips';

    // ---- wear mask for the ground
    const wm = [], wc = [];
    for (let i = 0; i < mPath.n; i += 8) wm.push([mPath.x[i], mPath.z[i]]);
    for (let i = 0; i < cPath.n; i += 8) wc.push([cPath.x[i], cPath.z[i]]);
    const wearPaths = [{ pts: wm, width: 1.25 }, { pts: wc, width: 0.8 }];

    const _m = new THREE.Matrix4(), _q = new Q4(), _s = new V3(), _p = new V3();
    function update(t, dt) {
      t = G.wrapTime(t);
      motherPose(t, mPose); calfPose(t, cPose);
      mother.setPose(mPose); calf.setPose(cPose);
      for (let i = 0; i < drips.length; i++) {
        const d = drips[i], tau = G.wrapDiff(t, d.t0, LOOP);
        if (tau >= 0 && tau < d.life) {
          _p.copy(d.p0).addScaledVector(d.v0, tau); _p.y -= 4.905 * tau * tau;
          const vy = d.v0.y - 9.81 * tau;
          _s.set(d.r, d.r * (1.25 + Math.min(1.6, Math.abs(vy) * 0.22)), d.r);
          _m.compose(_p, _q.identity(), _s);
        } else _m.makeScale(0, 0, 0);
        dripMesh.setMatrixAt(i, _m);
      }
      dripMesh.instanceMatrix.needsUpdate = true;
    }

    return {
      mother, calf, drips: dripMesh, wearPaths, ripples: rippleList,
      update, motherPose, calfPose, drink, mPlan, cPlan, mPath, cPath, mBody, cBody, mProf, cProf, tS, tIn, tOut, target, MT, CT,
      dShore
    };
  };
})();
