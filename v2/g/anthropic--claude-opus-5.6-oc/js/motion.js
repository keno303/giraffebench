'use strict';
// Every pose is a pure function of loop time. Footsteps are planned in world space first;
// the limbs are then solved to reach them, so a planted hoof cannot drift.

const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
const wrap = (t) => ((t % LOOP) + LOOP) % LOOP;
const qy = (a) => new THREE.Quaternion().setFromAxisAngle(UP, a);
const qx = (a) => new THREE.Quaternion().setFromAxisAngle(AX, a);
const qz = (a) => new THREE.Quaternion().setFromAxisAngle(AZ, a);
const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
// piecewise smooth curve through [time, value] keys, periodic over the loop
function keyed(keys) {
  return (t) => {
    t = wrap(t);
    let a = keys[keys.length - 1], b = keys[0], ta = a[0] - LOOP, tb = b[0];
    for (let i = 0; i < keys.length; i++) if (keys[i][0] <= t) { a = keys[i]; ta = a[0]; b = keys[(i + 1) % keys.length]; tb = b[0] + (i + 1 === keys.length ? LOOP : 0); }
    return lerp(a[1], b[1], sstep(ta, tb, t));
  };
}

class Path {
  constructor(points) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => V3(x, 0, z)), true, 'centripetal');
    const M = this.M = 1600;
    let p = curve.getSpacedPoints(M).slice(0, M).map((v) => [v.x, v.z]);
    for (let it = 0; it < 900; it++) p = p.map((q, i) => { const a = p[(i + M - 1) % M], b = p[(i + 1) % M]; return [q[0] * 0.5 + (a[0] + b[0]) * 0.25, q[1] * 0.5 + (a[1] + b[1]) * 0.25]; });
    this.p = p; this.c = [0];
    for (let i = 0; i < M; i++) { const a = p[i], b = p[(i + 1) % M]; this.c.push(this.c[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    this.L = this.c[M];
  }
  at(s) {
    s = ((s % this.L) + this.L) % this.L;
    let lo = 0, hi = this.M;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.c[m] <= s) lo = m; else hi = m; }
    const u = (s - this.c[lo]) / (this.c[hi] - this.c[lo]), a = this.p[lo], b = this.p[hi % this.M];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  }
  dir(s) { const a = this.at(s - 0.12), b = this.at(s + 0.12), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
  distance(x, z) { let d = 1e9; for (let i = 0; i < this.M; i += 8) d = Math.min(d, Math.hypot(this.p[i][0] - x, this.p[i][1] - z)); return d; }
}

const LEG_PHASE = { HL: 0, FL: 0.065, HR: 0.5, FR: 0.565 };

class Walker {
  // cfg: path, strides, phase, stop (time of standstill at path origin), speed (relative speed over time), ...
  constructor(giraffe, cfg) {
    this.g = giraffe; this.cfg = cfg; this.S = giraffe.S;
    const S = this.S, F = S.fore, H = S.hind, P = this.path = cfg.path;
    this.stride = P.L / cfg.strides; this.duty = cfg.duty;
    this.wb = F.foot - H.foot; this.xm = (F.foot + H.foot) / 2; this.yb = H.pivot[1];

    const N = this.N = 7800, acc = new Float64Array(N + 1), i0 = Math.round(cfg.stop / LOOP * N);
    for (let i = 0; i < N; i++) acc[i + 1] = acc[i] + Math.max(0, cfg.speed((i + 0.5) / N * LOOP));
    this.scale = P.L / acc[N];
    this.table = Array.from(acc, (v) => (v - acc[i0]) * this.scale);
    this.cruise = this.scale / (LOOP / N);

    this.legs = {};
    for (const n of ['HL', 'FL', 'HR', 'FR']) {
      const side = n[1] === 'L' ? -1 : 1, L = n[0] === 'F' ? F : H;
      this.legs[n] = { n, side, L, fore: n[0] === 'F', steps: [], chain: n[0] === 'F' ? [L.pivot, L.knee, L.fet] : [L.pivot, L.stifle, L.hock, L.fet] };
    }
    this.planSteps();
    if (cfg.edit) cfg.edit(this);
    for (const l of Object.values(this.legs)) {
      l.steps.sort((a, b) => a.t0 - b.t0);
      for (const s of l.steps) this.settle(s, l);
    }
  }
  // Lower the shoulders or hips just enough, and smoothly in time, for every leg to reach its foothold.
  fitHeight() {
    const n = 390, dt = LOOP / n, blank = () => new Float64Array(n);
    this.low = { n, fore: blank(), hind: blank() };
    for (let pass = 0; pass < 4; pass++) {
      const need = { fore: blank(), hind: blank() };
      for (let i = 0; i < n; i++) {
        this.pose(i * dt);
        for (const l of Object.values(this.legs)) { const k = l.fore ? 'fore' : 'hind', c = this.contact[l.n]; if (c.gap > 0.0005) need[k][i] = Math.max(need[k][i], c.gap * 1.2 + 0.003); }
      }
      for (const k of ['fore', 'hind']) {
        const total = need[k].map((v, i) => v + this.low[k][i]), W = 3;
        const wide = total.map((_, i) => { let m = 0; for (let j = -W; j <= W; j++) m = Math.max(m, total[(i + j + n) % n]); return m; });
        this.low[k] = wide.map((_, i) => { let a = 0, b = 0; for (let j = -W; j <= W; j++) { const w = 1 + Math.cos(Math.PI * j / (W + 1)); a += w * wide[(i + j + n) % n]; b += w; } return a / b; });
      }
    }
  }
  lowering(k, t) {
    const L = this.low, f = t / LOOP * L.n, i = Math.floor(f), u = f - i, a = L[k], p = (j) => a[(i + j + L.n) % L.n];
    return p(0) + 0.5 * u * (p(1) - p(-1) + u * (2 * p(-1) - 5 * p(0) + 4 * p(1) - p(2) + u * (3 * (p(0) - p(1)) + p(2) - p(-1))));
  }
  s(t) {
    const k = Math.floor(t / LOOP); t = (t - k * LOOP) / LOOP * this.N;
    const i = Math.min(this.N - 1, Math.floor(t));
    return lerp(this.table[i], this.table[i + 1], t - i) + k * this.path.L;
  }
  time(s) {
    const L = this.path.L, k = Math.floor((s - this.table[0]) / L); s -= k * L;
    let lo = 0, hi = this.N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.table[m] < s) lo = m; else hi = m; }
    return (lo + (s - this.table[lo]) / Math.max(1e-9, this.table[hi] - this.table[lo])) / this.N * LOOP + k * LOOP;
  }
  // point relative to the body at path position s: `fwd` from the fore/hind girdle, `lat` to the right
  local(s, x, lat) {
    const p = this.path.at(s + x), d = this.path.dir(s + x);
    return { x: p[0] - d[1] * lat, z: p[1] + d[0] * lat, yaw: Math.atan2(-d[1], d[0]) };
  }
  planSteps() {
    const { strides, phase, back } = this.cfg, St = this.stride, sw = 1 - this.duty;
    this.swingTime = sw * St / this.cruise;
    for (const l of Object.values(this.legs)) {
      const x = l.L.foot - this.xm;
      let k0 = Math.ceil(this.table[0] / St - phase - LEG_PHASE[l.n]);
      for (let k = k0; k < k0 + strides; k++) {
        const s0 = (k + phase + LEG_PHASE[l.n]) * St, s1 = s0 + sw * St, mid = s1 + this.duty * St / 2;
        const goal = { ...this.local(mid - back - (l.fore ? this.cfg.foreBack : 0), x, l.side * this.cfg.track * (l.fore ? 1.1 : 1.15)), lift: this.cfg.lift, heel: 1 }, t0 = this.time(s0);
        // a step interrupted by a standstill is set down beneath the body and completed when walking resumes
        const h = this.cfg.halts.map((c) => ({ ...c, s: this.s(c.at) })).find((c) => s0 < c.s && s1 > c.s - 0.17 * St && !(c.hindOnly && l.fore));
        if (h) {
          l.steps.push({ t0, t1: t0 + this.swingTime * 1.1, ...this.local(h.s, x + 0.02 * this.wb, l.side * this.cfg.track * 1.15), lift: this.cfg.lift * 0.8, heel: 0.8 });
          const g0 = h.resume + 0.05; l.steps.push({ ...goal, t0: g0, t1: Math.max(s1 > h.s ? this.time(s1) : 0, g0 + this.swingTime * 0.8) });
        } else l.steps.push({ t0, t1: Math.min(this.time(s1), t0 + this.swingTime * 1.12), ...goal });
      }
    }
  }
  settle(st, l) {
    const [toe, heel, w] = l.L.hoof, n = groundNormal(st.x, st.z, toe);
    st.q = new THREE.Quaternion().setFromUnitVectors(UP, n).multiply(qy(st.yaw));
    st.p = V3(st.x, groundHeight(st.x, st.z), st.z);
    // rest the sole on the highest contact point beneath it
    let up = 0;
    for (let i = 0; i <= 12; i++) {
      const a = i / 12 * TAU, c = Math.cos(a), r = V3(c * (c > 0 ? toe : heel) * (i < 12 ? 1 : 0), 0, Math.sin(a) * w).applyQuaternion(st.q);
      up = Math.max(up, groundHeight(st.x + r.x, st.z + r.z) - st.p.y - r.y);
    }
    st.p.y += up + 0.001;
  }
  foot(l, t) {
    const st = l.steps, n = st.length;
    let i = n - 1, tt = t;
    for (let k = 0; k < n; k++) if (st[k].t0 <= t) i = k;
    if (t < st[0].t0) { i = n - 1; tt = t + LOOP; }
    const cur = st[i], next = st[(i + 1) % n], tn = next.t0 + (i + 1 === n ? LOOP : 0);
    const toe = V3(l.L.toe, 0, 0);
    if (tt >= cur.t1) {
      const rise = sstep(tn - 0.24, tn, tt) * 34 * next.heel;
      return { planted: true, step: cur, q: cur.q.clone(), toe: toe.applyQuaternion(cur.q).add(cur.p), rho: rise };
    }
    const prev = st[(i + n - 1) % n], u = (tt - cur.t0) / (cur.t1 - cur.t0), e = lerp(u, u - Math.sin(TAU * u) / TAU, 0.85);
    const q = prev.q.clone().slerp(cur.q, sstep(0, 1, u)), a = toe.clone().applyQuaternion(prev.q).add(prev.p), b = toe.applyQuaternion(cur.q).add(cur.p), p = a.lerp(b, e);
    const arc = cur.trip ? Math.sin(Math.PI * Math.pow(u, 0.8)) * 0.55 : Math.sin(Math.PI * Math.pow(u, 0.82));
    p.y += cur.lift * arc;
    // swing slightly outwards, the hind foot more so, to pass the standing legs
    const flare = (l.fore ? 0.07 : 0.1) * this.S.hair * l.side * Math.sin(Math.PI * u), side = V3(0, 0, 1).applyQuaternion(q);
    p.x += side.x * flare; p.z += side.z * flare;
    const clear = groundHeight(p.x, p.z) + 0.02 * Math.min(1, 6 * u, 6 * (1 - u)); // keep clear of bumps between footholds
    if (p.y < clear) p.y = clear;
    const rho = cur.trip ? lerp(34, 48, sstep(0, 0.4, u)) * (1 - sstep(0.72, 1, u))
      : cur.heel * (lerp(34, 58, sstep(0, 0.25, u)) * (1 - sstep(0.28, 0.9, u)));
    return { planted: false, step: cur, q, toe: p, rho };
  }

  pose(t) {
    t = wrap(t);
    const { cfg, S, g } = this, b = g.bone, B = g.body, s = this.s(t), wb = this.wb;
    const eps = 0.04, v = (this.s(t + eps) - this.s(t - eps)) / (2 * eps), mv = clamp(v / this.cruise, 0, 1.2);
    const ph = s / this.stride - cfg.phase;
    const F = this.path.at(s + wb / 2), H = this.path.at(s - wb / 2);
    const gf = this.smoothGround(F), gh = this.smoothGround(H);
    const m = cfg.body(t, mv);
    const bob = cfg.bob * mv;
    const dF = m.fore - this.lowering('fore', t) - cfg.crouch - bob * 0.5 * (1 - Math.cos(TAU * 2 * (ph - 0.265))), dH = m.hind - this.lowering('hind', t) - cfg.crouch - bob * 0.5 * (1 - Math.cos(TAU * 2 * (ph - 0.2)));
    const yaw = Math.atan2(-(F[1] - H[1]), F[0] - H[0]);
    const pitch = Math.atan2(gf - gh, wb) * 0.8 + Math.atan2(dF - dH, wb);
    const roll = m.roll + mv * 1.6 * RAD * Math.sin(TAU * (ph - 0.15));
    const sway = (m.sway || 0) + mv * cfg.bob * 0.7 * Math.sin(TAU * (ph + 0.05));
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const mid = V3((F[0] + H[0]) / 2 - fz * sway + fx * (m.surge || 0), (gf + gh) / 2 + (dF + dH) / 2 + this.yb, (F[1] + H[1]) / 2 + fx * sway + fz * (m.surge || 0));
    const df = this.path.dir(s + wb / 2), dh = this.path.dir(s - wb / 2);
    let bend = Math.atan2(-(dh[0] * df[1] - dh[1] * df[0]), dh[0] * df[0] + dh[1] * df[1]);
    bend = clamp(bend * 0.3, -0.16, 0.16);
    const base = qy(yaw).multiply(qz(pitch)).multiply(qx(roll));
    const qc = base.clone().multiply(qy(bend)).multiply(qx(mv * 0.012 * Math.sin(TAU * ph))), qp = base.clone().multiply(qy(-bend)).multiply(qx(-mv * 0.03 * Math.sin(TAU * (ph + 0.1))));
    const place = (n, q, pivotQ, at) => { b[n].quaternion.copy(q); b[n].position.copy(at); };
    const trunkPt = (n) => { const c = B.piv[n]; return V3(c[0] - this.xm, c[1] - this.yb, c[2]).applyQuaternion(base).add(mid); };
    place('pelvis', qp, null, trunkPt('pelvis')); place('chest', qc, null, trunkPt('chest'));
    const on = (n, p) => { const c = B.piv[n]; return V3(p[0] - c[0], p[1] - c[1], (p[2] || 0) - c[2]).applyQuaternion(b[n].quaternion).add(b[n].position); };

    this.contact = {};
    for (const l of Object.values(this.legs)) this.solveLeg(l, t, on);

    // neck: segment elevations in the vertical plane of each segment's azimuth
    const nk = cfg.neck(t, mv, ph), n = S.neck.n, len = B.segLen, elev = [], az = [];
    const cy = yaw + bend, root = on('neck0', B.piv.neck0) && on('chest', B.piv.neck0);
    const baseLift = (u) => Math.pow(1 - u, 4);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; elev.push(nk.elev + nk.curve * (u - 0.5) + (42 + pitch / RAD - nk.elev) * 0.4 * baseLift(u)); az.push(nk.yaw * Math.pow(u, 0.8)); }
    let headPitch = nk.head, headYaw = nk.yaw + nk.headYaw, jawOpen = nk.jaw || 0;
    if (nk.reach > 0) {
      const T = nk.target, dx = T.x - root.x, dz = T.z - root.z, azT = -(Math.atan2(-dz, dx) - cy) / RAD, L = S.head.lip, ch = Math.cos(nk.reachHead * RAD), shh = Math.sin(nk.reachHead * RAD);
      const wx = Math.hypot(dx, dz) - (L[0] * ch - L[1] * shh), wy = T.y - root.y - (L[0] * shh + L[1] * ch);
      let A = -50, C = 0;
      const ang = (i, a, c) => { const u = (i + 0.5) / n; return a + c * (u - 0.5) + 62 * baseLift(u); };
      const end = (a, c) => { let x = 0, y = 0; for (let i = 0; i < n; i++) { const e = ang(i, a, c) * RAD; x += Math.cos(e) * len; y += Math.sin(e) * len; } return [x - wx, y - wy]; };
      for (let it = 0; it < 14; it++) {
        const e = end(A, C), a1 = end(A + 0.1, C), c1 = end(A, C + 0.1), j = [(a1[0] - e[0]) * 10, (c1[0] - e[0]) * 10, (a1[1] - e[1]) * 10, (c1[1] - e[1]) * 10], det = j[0] * j[3] - j[1] * j[2];
        A += clamp(-(j[3] * e[0] - j[1] * e[1]) / det, -12, 12); C = clamp(C + clamp(-(j[0] * e[1] - j[2] * e[0]) / det, -25, 25), -110, 110);
      }
      this.reachError = Math.hypot(...end(A, C));
      for (let i = 0; i < n; i++) { elev[i] = lerp(elev[i], ang(i, A, C), nk.reach); az[i] = lerp(az[i], azT, nk.reach); }
      headPitch = lerp(headPitch, nk.reachHead, nk.reach); headYaw = lerp(headYaw, azT, nk.reach);
    }
    const p = root.clone(), Y = qy(cy), dir = V3(B.ndir[0] * len, B.ndir[1] * len, 0);
    for (let i = 0; i < n; i++) {
      const q = Y.clone().multiply(qy(-az[i] * RAD)).multiply(qz((elev[i] - S.neck.elev) * RAD));
      place('neck' + i, q, null, p); p.add(dir.clone().applyQuaternion(q));
    }
    const qh = Y.clone().multiply(qy(-headYaw * RAD)).multiply(qz((headPitch - S.head.pitch) * RAD)).multiply(qx((nk.headRoll || 0) * RAD));
    place('head', qh, null, p);
    place('jaw', qh.clone().multiply(qz(-jawOpen * RAD)), null, on('head', B.piv.jaw));
    const ear = cfg.ears(t);
    place('earL', qh.clone().multiply(qy(-ear[0] * RAD)).multiply(qx(-ear[2] * RAD)), null, on('head', B.piv.earL));
    place('earR', qh.clone().multiply(qy(ear[1] * RAD)).multiply(qx(ear[2] * RAD)), null, on('head', B.piv.earR));
    const blink = cfg.blink.reduce((a, c) => Math.max(a, 1 - sstep(0.04, 0.11, Math.abs(t - c))), 0), hood = nk.reach > 0 ? 0.35 * nk.reach : 0;
    for (const lid of g.lids) lid.rotation.x = -lid.userData.side * lerp(0.62, -0.75, Math.max(blink, hood));

    // tail: a hanging chain with travelling swing
    const tp = on('pelvis', B.piv.tail0), tl = V3(0, -S.tail.len / 6, 0), w = TAU / LOOP;
    for (let i = 0; i < 6; i++) {
      const lag = i * 0.55, sw = cfg.tail(t);
      const lat = (3 + 2.4 * i) * Math.sin(w * cfg.tailRate * t - lag) * sw + mv * (2 + i) * Math.sin(TAU * ph - lag), aft = 13 - 3.4 * i + 2 * Math.sin(w * 7 * t - lag) + 20 * (cfg.tailUp ? cfg.tailUp(t) : 0);
      const q = qy(yaw - bend).multiply(qx(lat * RAD)).multiply(qz(-aft * RAD));
      place('tail' + i, q, null, tp); tp.add(tl.clone().applyQuaternion(q));
    }
    this.mouth = V3(S.head.lip[0], S.head.lip[1], 0);
    const hp = B.hdir; this.mouth = V3(hp[0] * S.head.lip[0] - hp[1] * S.head.lip[1], hp[1] * S.head.lip[0] + hp[0] * S.head.lip[1], 0).applyQuaternion(qh).add(p);
    this.headQ = qh; this.yaw = yaw;
  }

  smoothGround(p) {
    const r = this.wb * 0.3; let h = 2 * groundHeight(p[0], p[1]);
    for (let i = 0; i < 6; i++) h += groundHeight(p[0] + r * Math.cos(i * TAU / 6), p[1] + r * Math.sin(i * TAU / 6));
    return h / 8;
  }

  solveLeg(l, t, on) {
    const { S, g } = this, b = g.bone, piv = g.body.piv, n = l.n, trunk = l.fore ? 'chest' : 'pelvis', qb = b[trunk].quaternion, inv = qb.clone().invert();
    const ft = this.foot(l, t), z = l.side * l.L.z, zf = l.side * l.L.zf;
    const heelVec = V3(l.L.fet[0] - l.L.foot - l.L.toe, l.L.fet[1], 0); // toe tip -> fetlock
    const names = l.fore ? ['up', 'can'] : ['fem', 'gas', 'can'];
    const seg = []; for (let i = 0; i < names.length; i++) seg.push([l.chain[i + 1][0] - l.chain[i][0], l.chain[i + 1][1] - l.chain[i][1]]);
    const chainAt = (f) => { let x = 0, y = 0, a = 0; for (let i = 0; i < seg.length; i++) { if (i > 0) a += (i === 1 ? -f : f * 1.05); const c = Math.cos(a), s = Math.sin(a); x += seg[i][0] * c - seg[i][1] * s; y += seg[i][0] * s + seg[i][1] * c; } return [x, y]; };
    const fmin = l.fore ? 0.02 : -0.3, far = Math.hypot(...chainAt(fmin)) * 0.9995;
    let pivot, target, qf;
    const setTarget = (rho) => { qf = ft.q.clone().multiply(qz(-rho * RAD)); target = heelVec.clone().applyQuaternion(qf).add(ft.toe); };
    setTarget(ft.rho);
    if (l.fore) {
      const sp = on('chest', piv[n + 'scap']), r = target.clone().sub(sp).applyQuaternion(inv), a = Math.atan2(r.x, -r.y) * 0.38, c = Math.cos(a), s = Math.sin(a), qs = qb.clone().multiply(qz(a));
      const e = [l.L.pivot[0] - l.L.scap[0], l.L.pivot[1] - l.L.scap[1]];
      b[n + 'scap'].quaternion.copy(qs); b[n + 'scap'].position.copy(sp);
      pivot = V3(e[0] * c - e[1] * s, e[0] * s + e[1] * c, 0).applyQuaternion(qb).add(sp);
    } else pivot = on('pelvis', piv[n + 'fem']);
    // over-long reach: first the girdle glides a little, then the heel lifts around the planted toe
    const slack = 0.06 * S.hair;
    let gap = target.distanceTo(pivot) - far;
    if (gap > 0) { const mv = Math.min(gap, slack), d = target.clone().sub(pivot).normalize().multiplyScalar(mv); pivot.add(d); if (l.fore) b[n + 'scap'].position.add(d); }
    let extra = 0;
    if (target.distanceTo(pivot) > far) {
      let best = 0, bd = target.distanceTo(pivot);
      for (let m = 2; m <= 60 - Math.min(ft.rho, 55); m += 2) { setTarget(ft.rho + m); const d = target.distanceTo(pivot); if (d < bd) { bd = d; best = m; } else break; }
      let lo = 0, hi = best;
      if (bd < far) for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; setTarget(ft.rho + m); if (target.distanceTo(pivot) > far) lo = m; else hi = m; }
      extra = hi; setTarget(ft.rho + extra);
    }
    const r = target.clone().sub(pivot).applyQuaternion(inv), abd = -Math.atan2(r.z, -r.y), dn = -Math.hypot(r.y, r.z), dist = Math.hypot(r.x, dn);
    let lo = fmin, hi = 2.5;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (Math.hypot(...chainAt(m)) > dist) lo = m; else hi = m; }
    const f = (lo + hi) / 2, c = chainAt(f), aim = Math.atan2(dn, r.x) - Math.atan2(c[1], c[0]), q0 = qb.clone().multiply(qx(abd)), at = pivot.clone();
    let a = aim;
    for (let i = 0; i < names.length; i++) {
      if (i > 0) a += (i === 1 ? -f : f * 1.05);
      const q = q0.clone().multiply(qz(a)), bn = b[n + names[i]];
      bn.quaternion.copy(q); bn.position.copy(at);
      at.add(V3(seg[i][0], seg[i][1], 0).applyQuaternion(q));
    }
    b[n + 'foot'].quaternion.copy(qf); b[n + 'foot'].position.copy(target);
    this.contact[n] = { planted: ft.planted, toe: ft.toe.clone(), gap: at.distanceTo(target), extra, flex: f, q: qf.clone(), step: ft.step, abd };
  }
}

// ---------- choreography ----------
const MOTHER_PATH = [[-0.25, -4.35], [1.05, -3.75], [2.75, -4.35], [4.05, -6.3], [3.7, -8.9], [1.6, -10.5], [-1.1, -10.4], [-2.9, -8.9], [-2.6, -7.0], [-1.45, -5.45]];
const CALF_PATH = [[-2.35, -4.3], [-1.2, -3.95], [0.4, -4.15], [2.4, -4.75], [3.9, -6.6], [3.6, -9.0], [1.5, -10.5], [-1.3, -10.5], [-3.5, -9.0], [-3.75, -7.0], [-3.2, -5.45]];
const T_STOP = 4.9, T_GO = 10.7, CALF_STOP = 7.55, CALF_GO = 11.75, TRIP = 5.15;

function makeMother() {
  const g = new Giraffe(ADULT), path = new Path(MOTHER_PATH);
  const walk = keyed([[0, 1], [T_STOP - 1.25, 1], [T_STOP, 0], [T_GO, 0], [T_GO + 1.2, 1]]);
  const splay = keyed([[T_STOP + 0.3, 0], [T_STOP + 1.75, 1], [9.35, 1], [10.45, 0]]);
  const reach = (t) => smoother(T_STOP + 0.55, T_STOP + 2.05, t) * (1 - smoother(8.95, 10.35, t));
  const glance = keyed([[10.3, 0], [11.0, 1], [11.75, 1], [12.6, 0]]), alert = keyed([[8.9, 0], [10.4, 1], [11.6, 1], [13, 0]]);
  const w = TAU / LOOP;
  const m = new Walker(g, {
    path, halts: [{ at: T_STOP, resume: T_GO }], strides: 10, foreBack: 0.27, phase: 0.33, duty: 0.6, stop: T_STOP, track: 0.19, lift: 0.17, back: 0.07, crouch: 0.03, bob: 0.03, speed: walk,
    body: (t) => { const k = splay(t); return { fore: -0.30 * k, hind: -0.03 * k, roll: 0, surge: 0.10 * k }; },
    neck: (t, mv, ph) => ({
      elev: 59 + 6 * alert(t) + 2.6 * mv * Math.cos(TAU * 2 * (ph - 0.32)), curve: 9 + 3 * mv * Math.sin(TAU * 2 * ph), yaw: 38 * glance(t) + 2.5 * Math.sin(w * 2 * t + 1) - 5 * mv, headYaw: 16 * glance(t) + 3 * Math.sin(w * 3 * t),
      head: -33 + 6 * alert(t) + 2.2 * mv * Math.cos(TAU * 2 * (ph - 0.2)), headRoll: 2 * Math.sin(w * 2 * t), reach: reach(t), reachHead: -60, target: m.target(t), jaw: m.jaw(t) }),
    ears: (t) => { const f = (c) => 26 * Math.exp(-(((t - c) / 0.09) ** 2)); return [8 * Math.sin(w * 3 * t) + f(2.1) + f(8.1) + f(8.4) + f(14.6), 8 * Math.sin(w * 4 * t + 1) + f(3.3) + f(8.2) + f(12.1) + f(17), 4 * Math.sin(w * 5 * t)]; },
    blink: [1.2, 4.1, 10.9, 14.2, 17.6], tail: () => 1, tailRate: 11,
    edit: (o) => {
      const at = (n, f) => { const l = o.legs[n]; return o.standing(l.side, 0.30 * f + 0.02, 0.19 + 0.60 * f); };
      const ins = (n, t0, t1, p) => o.legs[n].steps.push({ t0, t1, ...p, lift: 0.09, heel: 0.35 });
      const home = {}; for (const n of ['FL', 'FR']) home[n] = o.legs[n].steps.filter((s) => s.t0 < T_STOP + 0.05).sort((a, b) => a.t0 - b.t0).pop();
      ins('FL', T_STOP + 0.32, T_STOP + 0.64, at('FL', 0.5)); ins('FR', T_STOP + 0.68, T_STOP + 1.0, at('FR', 0.55));
      ins('FL', T_STOP + 1.04, T_STOP + 1.34, at('FL', 1)); ins('FR', T_STOP + 1.38, T_STOP + 1.68, at('FR', 1));
      const back = (n) => ({ x: home[n].x, z: home[n].z, yaw: home[n].yaw });
      ins('FR', 9.42, 9.72, at('FR', 0.5)); ins('FL', 9.74, 10.04, back('FL')); ins('FR', 10.08, 10.36, back('FR'));
    },
  });
  m.fitHeight();
  return m;
}
Walker.prototype.standing = function (side, fwd, lat) {
  const s = this.s(this.cfg.stop), F = this.path.at(s + this.wb / 2), H = this.path.at(s - this.wb / 2), l = Math.hypot(F[0] - H[0], F[1] - H[1]), d = [(F[0] - H[0]) / l, (F[1] - H[1]) / l];
  return { x: F[0] + d[0] * fwd - d[1] * lat * side, z: F[1] + d[1] * fwd + d[0] * lat * side, yaw: Math.atan2(-d[1], d[0]) - side * 0.12 * (lat > 0.3 ? 1 : 0) };
};
// lips just under the surface, with a small sipping motion
Walker.prototype.target = function (t) {
  if (!this.drinkAt) { const p = this.standing(1, 1.27, 0.0); this.drinkAt = [p.x, p.z]; }
  return V3(this.drinkAt[0], -0.012 + 0.006 * Math.sin(TAU * 2 * t), this.drinkAt[1]);
};
Walker.prototype.jaw = (t) => 3.5 * sstep(6.7, 7.0, t) * (1 - sstep(8.8, 9.1, t)) * (0.5 - 0.5 * Math.cos(TAU * 2 * t)) + 2.5 * sstep(9.9, 10.1, t) * (1 - sstep(11.4, 11.7, t)) * (0.5 - 0.5 * Math.cos(TAU * 2.4 * t));

function makeCalf() {
  const g = new Giraffe(CALF), path = new Path(CALF_PATH), T = TRIP, w = TAU / LOOP;
  const speed = keyed([[0, 1], [T - 0.02, 1], [T + 0.42, 0.22], [T + 0.62, 0], [T + 1.2, 0], [T + 1.55, 0.72], [CALF_STOP - 0.45, 0.72], [CALF_STOP, 0], [CALF_GO, 0], [CALF_GO + 0.7, 1.0]]);
  const dip = keyed([[T + 0.04, 0], [T + 0.36, 1], [T + 0.52, 0.92], [T + 1.02, -0.1], [T + 1.35, 0]]);
  const nod = keyed([[T + 0.02, 0], [T + 0.42, 1], [T + 0.86, -0.42], [T + 1.25, 0.12], [T + 1.6, 0]]);
  const tilt = keyed([[T + 0.05, 0], [T + 0.42, 1], [T + 0.80, -0.6], [T + 1.1, 0.3], [T + 1.4, -0.1], [T + 1.65, 0]]);
  const watch = keyed([[CALF_STOP - 0.3, 0], [CALF_STOP + 0.7, 1], [CALF_GO - 0.7, 1], [CALF_GO + 0.2, 0]]);
  const sniff = keyed([[CALF_STOP + 0.6, 0], [CALF_STOP + 1.6, 1], [CALF_STOP + 2.3, 1], [CALF_STOP + 3.1, 0]]);
  const flag = keyed([[T, 0], [T + 0.4, 1], [T + 1.6, 0]]);
  const c = new Walker(g, {
    path, halts: [{ at: CALF_STOP, resume: CALF_GO }, { at: T + 0.9, resume: T + 1.15, hindOnly: true }], strides: 15, foreBack: 0.14, phase: 0.4, duty: 0.6, stop: CALF_STOP, track: 0.092, lift: 0.125, back: 0.035, crouch: 0.02, bob: 0.02, speed, tripTime: T,
    body: (t) => ({ fore: -0.215 * dip(t), hind: -0.035 * dip(t), roll: 8 * RAD * tilt(t), sway: 0.045 * tilt(t), surge: 0.05 * dip(t) }),
    neck: (t, mv, ph) => ({
      elev: 63 + 3.5 * mv * Math.cos(TAU * 2 * (ph - 0.32)) - 40 * nod(t) - 14 * watch(t) - 42 * sniff(t), curve: 7 - 22 * Math.max(0, nod(t)), yaw: -20 * watch(t) * (1 - 0.6 * sniff(t)) - 4 * mv + 12 * tilt(t) + 4 * Math.sin(w * 3 * t), headYaw: -14 * watch(t) * (1 - sniff(t)) + 6 * Math.sin(w * 4 * t + 2) * (1 - mv * 0.6),
      head: -30 + 3 * mv * Math.cos(TAU * 2 * (ph - 0.2)) + 14 * nod(t) - 22 * sniff(t), headRoll: 3 * Math.sin(w * 3 * t) - 7 * tilt(t), reach: 0 }),
    ears: (t) => { const f = (c) => 30 * Math.exp(-(((t - c) / 0.08) ** 2)); return [10 * Math.sin(w * 4 * t + 2) - 28 * flag(t) + f(1.4) + f(8.7) + f(9) + f(13.8), 10 * Math.sin(w * 5 * t) - 28 * flag(t) + f(2.6) + f(9.9) + f(16.2), 6 * Math.sin(w * 6 * t) + 14 * flag(t)]; },
    blink: [0.7, 3.4, T + 0.25, 8.3, 10.6, 13.1, 16.4], tail: () => 1.2, tailRate: 16, tailUp: flag,
    edit: (o) => {
      const FR = o.legs.FR, FL = o.legs.FL, hit = FR.steps.find((s) => s.t0 <= T && s.t1 > T) || FR.steps.reduce((a, s) => Math.abs(s.t0 - T) < Math.abs(a.t0 - T) ? s : a);
      const prev = FR.steps.filter((s) => s.t0 < hit.t0).sort((a, b) => a.t0 - b.t0).pop();
      const goal = { x: hit.x, z: hit.z, yaw: hit.yaw }, k = 0.55;
      Object.assign(hit, { x: lerp(prev.x, goal.x, k), z: lerp(prev.z, goal.z, k), t1: T + 0.16, trip: true, lift: 0.10 });
      const d = [Math.cos(hit.yaw), -Math.sin(hit.yaw)], L = FR.L;
      o.stone = { x: hit.x + d[0] * (L.hoof[0] + 0.075), z: hit.z + d[1] * (L.hoof[0] + 0.075), r: 0.056, yaw: hit.yaw };
      for (const n of ['HL', 'HR', 'FL']) for (const st of o.legs[n].steps) { // later footholds avoid the stone
        const dx = st.x - o.stone.x, dz = st.z - o.stone.z, r = Math.hypot(dx, dz);
        if (r < 0.19) { st.x += dx / r * (0.19 - r); st.z += dz / r * (0.19 - r); }
      }
      FR.steps.push({ t0: T + 0.74, t1: T + 1.06, x: goal.x - d[1] * 0.05, z: goal.z + d[0] * 0.05, yaw: goal.yaw, lift: 0.17, heel: 0.8 });
      const s = o.s(T + 0.46), p = o.local(s, o.S.fore.foot - o.xm + 0.27, -0.21);
      FL.steps.push({ t0: T + 0.17, t1: T + 0.42, ...p, lift: 0.10, heel: 0.8, wide: true });
    },
  });
  c.fitHeight();
  return c;
}
