// Choreography: paths, footstep planning (planted hooves), body/neck channels, ripples and drips.
// Everything is a pure function of loop time t, so the sequence repeats exactly.
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;
  const DEG = Math.PI / 180, TAU = Math.PI * 2;
  const { clamp, lerp, sstep, keys } = G;
  const T0 = -6, T1 = G.LOOP + 6, DT = 1 / 200;

  // ------------------------------------------------------------------ helpers
  function makePath(prims, sAnchor, ax, az, ayaw) {
    const P = [[0, 0]], S = [0], Y = [0];
    let x = 0, z = 0, yaw = 0, s = 0;
    for (const p of prims) {
      const n = Math.max(1, Math.round(p.len / 0.04)), ds = p.len / n, dy = (p.turn || 0) / n;
      for (let i = 0; i < n; i++) {
        yaw += dy / 2; x += Math.sin(yaw) * ds; z += Math.cos(yaw) * ds; yaw += dy / 2; s += ds;
        P.push([x, z]); S.push(s); Y.push(yaw);
      }
    }
    const find = (q) => { let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= q) lo = m; else hi = m; } return lo; };
    const local = (q) => {
      const i = find(clamp(q, 0, s)), f = (q - S[i]) / (S[i + 1] - S[i]); // extrapolates linearly outside
      return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f, Y[i] + (Y[i + 1] - Y[i]) * clamp(f, 0, 1)];
    };
    const a = local(sAnchor), d = ayaw - a[2], c = Math.cos(d), sn = Math.sin(d);
    const rot = (px, pz) => [px * c + pz * sn, -px * sn + pz * c];
    const ar = rot(a[0], a[1]);
    return {
      length: s,
      pos(q) { const l = local(q), r = rot(l[0], l[1]); return [r[0] - ar[0] + ax, r[1] - ar[1] + az]; },
      yaw(q) { return local(q)[2] + d; },
    };
  }
  function table(fn) { // cumulative integral of fn over [T0, T1]
    const n = Math.ceil((T1 - T0) / DT), a = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) a[i + 1] = a[i] + fn(T0 + (i + 0.5) * DT) * DT;
    const at = (t) => { const u = clamp((t - T0) / DT, 0, n - 1e-9), i = Math.floor(u); return a[i] + (a[i + 1] - a[i]) * (u - i); };
    const inv = (v) => { // monotone tables only
      let lo = 0, hi = n;
      if (v <= a[0]) return T0; if (v >= a[n]) return T1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; }
      return T0 + (lo + (v - a[lo]) / Math.max(a[hi] - a[lo], 1e-12)) * DT;
    };
    return { at, inv };
  }
  const angLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

  // ================================================================== actor engine
  // cfg: { M, body(t), clocks:[{t0,t1,phi(t),tOf(phi)}], beta, offs[4], lift, eps, blocked(i,t0,t1), custom:[{leg,t0,t1,ref,lat,fwd,lift}],
  //        splay(i,t), obstacle:{x,z,r,h}, trip:{leg,t0,t1,pos} }
  function Actor(cfg) {
    const A = this, M = cfg.M;
    Object.assign(A, cfg);
    A.feet = [0, 1, 2, 3].map(() => ({ pos: new V3(), yaw: 0, pitch: 0, nrm: new V3(0, 1, 0), u: -1, gy: 0, flex: 0, pf: 0 }));
    A.inp = { front: null, rear: null, lurch: 0, roll: 0, dropF: 0, dropH: 0, feet: A.feet };
    const nt = new V3();
    const obs = cfg.obstacle;
    const obsH = (x, z) => (obs ? obs.h * 1.5 * sstep(obs.r + 0.15, obs.r * 0.3, Math.hypot(x - obs.x, z - obs.z)) : 0);

    A.home = function (i, t, lat, fwd) {
      const b = A.body(t), front = i < 2, base = front ? b.front : b.rear, side = i % 2 === 0 ? 1 : -1;
      const x = (front ? M.xF : M.xH) + (A.splay ? A.splay(i, t) : 0) + (lat || 0);
      return { x: base[0] + b.lx * side * x + b.ux * (fwd || 0), z: base[1] + b.lz * side * x + b.uz * (fwd || 0), yaw: b.yaw };
    };
    const finish = (p) => {
      if (obs) { // never plant a hoof on the stone
        const dx = p.x - obs.x, dz = p.z - obs.z, d = Math.hypot(dx, dz), m = obs.r + 0.13;
        if (d < m && !p.keep) { p.x = obs.x + (dx / (d || 1)) * m; p.z = obs.z + (dz / (d || 1)) * m; }
      }
      p.y = G.heightAt(p.x, p.z) + 0.007;
      p.nrm = G.normalAt(p.x, p.z, new V3());
      return p;
    };
    // ---- plan all footfalls for the whole loop
    A.steps = [[], [], [], []];
    A.start = [];
    for (let i = 0; i < 4; i++) {
      const ev = [];
      for (const c of A.clocks) {
        const kA = Math.floor(c.phi(Math.max(c.t0, T0))) - 2, kB = Math.ceil(c.phi(Math.min(c.t1, T1))) + 1;
        for (let k = kA; k <= kB; k++) {
          const p0 = k + A.offs[i], t0 = c.tOf(p0);
          if (t0 < c.t0 || t0 >= c.t1 || t0 <= T0 + 0.01) continue;
          ev.push({ t0, t1: c.tOf(p0 + 1 - A.beta), tm: c.tOf(p0 + 1 - A.beta / 2), reg: true });
        }
      }
      for (const cs of A.custom || []) if (cs.leg === i) ev.push(cs);
      ev.sort((a, b) => a.t0 - b.t0);
      let cur = finish(A.home(i, T0));
      A.start[i] = cur;
      for (const e of ev) {
        let to, lift = A.lift * (i < 2 ? 1 : 0.85), t1 = e.t1, trip = false;
        if (e.reg) {
          if (A.trip && A.trip.leg === i && Math.abs(e.t0 - A.trip.t0) < 0.02) {
            to = { x: A.trip.x, z: A.trip.z, yaw: A.body(A.trip.t1).yaw, keep: true }; t1 = A.trip.t1; trip = true; lift *= 0.75;
          } else {
            if (A.blocked && A.blocked(i, e.t0, e.t1)) continue;
            to = A.home(i, e.tm);
            const d = Math.hypot(to.x - cur.x, to.z - cur.z);
            if (d < A.eps && Math.abs(Math.atan2(Math.sin(to.yaw - cur.yaw), Math.cos(to.yaw - cur.yaw))) < 0.06) continue;
            lift *= 0.45 + 0.55 * clamp(d / A.stride, 0, 1);
          }
        } else {
          to = A.home(i, e.ref, e.lat, e.fwd);
          if (e.lift) lift = e.lift;
        }
        finish(to);
        if (A.steps[i].length && A.steps[i][A.steps[i].length - 1].t1 > e.t0) continue; // never overlap swings
        A.steps[i].push({ t0: e.t0, t1, from: cur, to, lift, trip });
        cur = to;
      }
    }
    // ---- evaluate one foot at time t
    A.foot = function (i, t) {
      const st = A.steps[i], f = A.feet[i];
      let lo = -1, hi = st.length;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (st[m].t0 <= t) lo = m; else hi = m; }
      f.flex = 0; f.pf = 0; f.pitch = 0;
      if (lo < 0 || t >= st[lo].t1) {
        const p = lo < 0 ? A.start[i] : st[lo].to;
        f.pos.set(p.x, p.y, p.z); f.yaw = p.yaw; f.nrm.copy(p.nrm); f.u = -1; f.gy = p.y;
        f.since = lo < 0 ? 9 : t - st[lo].t1;
        return f;
      }
      const s = st[lo], u = (t - s.t0) / (s.t1 - s.t0), a = s.from, b = s.to;
      const e = s.trip ? u * (1.6 - 0.6 * u) : 0.35 * u + 0.65 * u * u * (3 - 2 * u); // a tripped hoof stops abruptly
      const x = lerp(a.x, b.x, e), z = lerp(a.z, b.z, e);
      const g = G.heightAt(x, z) + obsH(x, z) * sstep(0, 0.22, u) * sstep(1, 0.78, u);
      const bump = Math.pow(Math.sin(Math.PI * u), 1.3) * (s.trip ? 1 - 0.5 * u : 1);
      const h = s.lift * bump;
      f.pos.set(x, g + h, z);
      f.yaw = angLerp(a.yaw, b.yaw, e);
      f.nrm.copy(a.nrm).lerp(b.nrm, e).normalize();
      f.u = u; f.gy = lerp(a.y, b.y, e);
      const front = i < 2;
      const hh = g + h - G.heightAt(x, z);
      f.pitch = Math.min((front ? 0.75 : 0.95) * Math.sin(Math.PI * Math.pow(u, 0.7)) * (1 - 0.55 * u), hh * 8.5);
      if (s.trip) f.pitch = Math.min(f.pitch + 0.5 * u * u, hh * 8.5 + 0.0);
      const sw = clamp(Math.hypot(b.x - a.x, b.z - a.z) / A.stride, 0.25, 1);
      f.flex = (front ? 0.95 : 0.55) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 1.2) * sw;
      return f;
    };
    A.speedAt = (t) => { const a = A.body(t - 0.02), b = A.body(t + 0.02); return Math.hypot((a.front[0] + a.rear[0] - b.front[0] - b.rear[0]) / 2, (a.front[1] + a.rear[1] - b.front[1] - b.rear[1]) / 2) / 0.04; };
    A.phiAt = (t) => { for (const c of A.clocks) if (t < c.t1) return c.phi(t); return 0; };
    // ---- pose the model at time t
    A.apply = function (t) {
      const b = A.body(t), inp = A.inp;
      for (let i = 0; i < 4; i++) A.foot(i, t);
      inp.front = b.front; inp.rear = b.rear;
      const sp = clamp(A.speedAt(t) / A.cruise, 0, 1.2), ph = A.phiAt(t) * TAU;
      inp.lurch = -A.sway * Math.sin(ph) * sp; inp.roll = A.sway * 0.5 * Math.sin(ph + 0.6) * sp; inp.dropF = 0.03 * sp * A.M.standF; inp.dropH = 0.03 * sp * A.M.standH;
      A.extra(t, inp, sp, ph);
      M.solveBody(inp);
      M.setNeck(A.neck(t, sp, ph));
      A.misc(t, sp, ph);
    };
  }

  // ================================================================== the show
  G.buildShow = function (scene, env) {
    const mom = G.makeGiraffe('adult'), calf = G.makeGiraffe('calf');
    scene.add(mom.mesh, calf.mesh);

    // ---------------------------------------------------------------- staging
    const thW = -104 * DEG, inx = -Math.cos(thW), inz = -Math.sin(thW);
    const psiS = Math.atan2(inx, inz) - 20 * DEG;                 // mother's heading while drinking
    const hx = Math.sin(psiS), hz = Math.cos(psiS), lx = hz, lz = -hx;
    const rW = G.pondR(thW) + 0.72;                               // front hooves' line: 0.8 m from the waterline
    const wbM = mom.zF - mom.zH, wbC = calf.zF - calf.zH;
    const mStop = [Math.cos(thW) * rW - hx * wbM / 2, Math.sin(thW) * rW - hz * wbM / 2];

    // timeline (seconds)
    const TM = { stop: 4.55, splay: 4.7, lower0: 5.7, drink0: 7.1, drink1: 9.9, up1: 10.95, back0: 10.8, back1: 12.4, go: 12.4 };
    const TC = { trip: 2.5, stop: 7.3, go: 13.5 };

    // mother: approach path A (ends straight), departure path B (starts at the retreat pose)
    const sStopM = 13.3;
    const pathMA = makePath([{ len: 6 }, { len: 4.5, turn: -12 * DEG }, { len: 2.8 }, { len: 3 }], sStopM, mStop[0], mStop[1], psiS);
    const vMA = keys([[T0, 1.15], [3.25, 1.15], [TM.stop, 0], [TM.back0, 0], [11.5, -0.85], [TM.back1, 0]]);
    const iMA = table(vMA), sMA = (t) => sStopM + iMA.at(Math.min(t, TM.go)) - iMA.at(8);
    const backPos = pathMA.pos(sMA(TM.go));
    const pathMB = makePath([{ len: 2.5 * 112 * DEG, turn: -112 * DEG }, { len: 6, turn: 16 * DEG }, { len: 12 }], 0, backPos[0], backPos[1], psiS);
    const vMB = keys([[TM.go, 0], [TM.go + 1.6, 1.2], [T1, 1.2]]);
    const iMB = table(vMB), sMB = (t) => iMB.at(t) - iMB.at(TM.go);
    function bodyOn(pathA, sA, pathB, sB, tSw, wb) {
      return function (t) {
        const p = t < tSw ? pathA : pathB, s = t < tSw ? sA(t) : sB(t);
        const front = p.pos(s + wb / 2), rear = p.pos(s - wb / 2);
        const dx = front[0] - rear[0], dz = front[1] - rear[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
        return { front, rear, ux, uz, lx: uz, lz: -ux, yaw: Math.atan2(ux, uz) };
      };
    }
    // gait clocks: phase advances 1 per stride; arrival / departure clocks are aligned to the stops
    function clock(rateFn, tRef, phiRef, t0, t1) {
      const tb = table(rateFn), base = tb.at(tRef);
      return { t0, t1, phi: (t) => phiRef + tb.at(t) - base, tOf: (p) => tb.inv(p - phiRef + base) };
    }
    const TsM = 1.85, betaM = 0.66, offs = [0.15, 0.65, 0.0, 0.5]; // FL FR HL HR : lateral-sequence walk, near-pace like a giraffe
    const momClocks = [
      clock(() => 1 / TsM, TM.stop, 0.65 + 1 - betaM, T0, 8),              // FR lands exactly at the stop
      clock(() => 1 / TsM, TM.go + 0.05, 0.0, 8, T1 + 1),                  // HL lifts first when leaving
    ];
    const S1 = 0.5, S2 = 0.95;
    const momCustom = [
      { leg: 0, t0: 4.70, t1: 5.12, ref: 8, lat: S1, fwd: 0.03, lift: 0.1 }, { leg: 1, t0: 5.12, t1: 5.54, ref: 8, lat: S1, fwd: 0.03, lift: 0.1 },
      { leg: 0, t0: 5.54, t1: 5.94, ref: 8, lat: S2, fwd: 0.06, lift: 0.1 }, { leg: 1, t0: 5.94, t1: 6.34, ref: 8, lat: S2, fwd: 0.06, lift: 0.1 },
      { leg: 1, t0: 10.85, t1: 11.3, ref: TM.go, lat: 0.4, fwd: 0.3, lift: 0.13 }, { leg: 2, t0: 11.0, t1: 11.5, ref: TM.go, lat: 0, fwd: 0, lift: 0.1 },
      { leg: 0, t0: 11.33, t1: 11.83, ref: TM.go, lat: 0, fwd: 0, lift: 0.14 }, { leg: 3, t0: 11.58, t1: 12.08, ref: TM.go, lat: 0, fwd: 0, lift: 0.1 },
      { leg: 1, t0: 11.86, t1: 12.3, ref: TM.go, lat: 0, fwd: 0, lift: 0.12 },
    ];
    const drinkDrop = keys([[5.95, 0], [7.0, 0.36], [TM.drink1 + 0.15, 0.36], [10.95, 0]]);
    const drinkW = keys([[TM.lower0, 0], [TM.drink0, 1], [TM.drink1, 1], [10.35, 0.42], [TM.up1, 0]]);
    const mouthTarget = new V3();
    const momLook = keys([[11.0, 0], [11.7, 0.45], [12.6, 0.4], [13.6, 0]]);
    const pulse = (t, c, w) => { const x = (t - c) / w; return Math.exp(-x * x); };

    const momA = new Actor({
      M: mom, cruise: 1.15, stride: 2.1, sway: 0.03, lift: 0.17, eps: 0.05, beta: betaM, offs, clocks: momClocks, custom: momCustom,
      body: bodyOn(pathMA, sMA, pathMB, sMB, TM.go, wbM),
      blocked: (i, a, b) => (i < 2 ? b > 4.62 && a < 12.42 : b > 10.7 && a < 12.3),
      extra(t, inp) {
        const d = drinkDrop(t);
        inp.dropF += d;
        if (d > 0) { const k = d / 0.36 * 0.62; if (this.feet[0].u < 0) this.feet[0].flex = k; if (this.feet[1].u < 0) this.feet[1].flex = k; }
      },
      neck(t, sp, ph) {
        const R = mom.neckRest;
        const bob = 0.045 * Math.sin(2 * ph + 1.0) * sp;
        const walk = { d: -0.13 + bob + 0.05 * (1 - sp), c: 0.012, yaw: 0.05 * Math.sin(ph) * sp + momLook(t), hr: R.hr0 + 0.16 - bob * 0.9, headYaw: momLook(t) * 0.6 };
        const w = drinkW(t);
        if (w <= 0) return walk;
        const tgt = nt2.copy(mouthTarget);
        tgt.y += 0.006 * Math.sin(t * 7.5) * sstep(TM.drink0, TM.drink0 + 0.3, t);
        const hr = -0.30 + 0.04 * Math.sin(t * 7.5 + 1);
        const ik = mom.neckIK(tgt, hr, 0.09);
        const e = w * w * (3 - 2 * w);
        return { d: lerp(walk.d, ik.d, e), c: lerp(walk.c, ik.c, e), yaw: lerp(walk.yaw, ik.yaw, e), hr: lerp(walk.hr, hr, Math.pow(e, 1.5)), headYaw: walk.headYaw * (1 - e) };
      },
      misc(t, sp, ph) {
        const fl = 0.5 * pulse(t, 2.1, 0.12) + 0.6 * pulse(t, 8.3, 0.1) + 0.5 * pulse(t, 9.2, 0.1) + 0.7 * pulse(t, 10.3, 0.15) + 0.4 * pulse(t, 15.5, 0.12);
        mom.setEars(0.15 + fl, 0.15 + fl * 0.7 + 0.4 * pulse(t, 6.2, 0.1));
        const sw = 0.10 * Math.sin(2 * ph) * sp, swish = 0.3 * Math.sin(t * 5.2) * (pulse(t, 8.6, 0.5) + pulse(t, 14.2, 0.45) + pulse(t, 1.4, 0.4));
        mom.setTail([0.12 + sw, 0.05 + sw * 0.8, sw], [0.08 * Math.sin(ph) * sp + swish, swish * 1.3 + 0.1 * Math.sin(ph - 0.8) * sp, swish * 1.5], 0);
      },
    });
    const nt2 = new V3();

    // calf: approach (with the stumble), wait beside the mother, follow her out
    const cStop = [mStop[0] + lx * 2.35 - hx * 1.55, mStop[1] + lz * 2.35 - hz * 1.55], psiC = psiS + 9 * DEG;
    const sStopC = 14.5;
    const pathCA = makePath([{ len: 8 }, { len: 4, turn: -7 * DEG }, { len: 2.5 }, { len: 2 }], sStopC, cStop[0], cStop[1], psiC);
    const tS = TC.trip;
    const vCA = keys([[T0, 1.22], [tS, 1.22], [tS + 0.2, 0.3], [tS + 0.55, 0.1], [tS + 0.95, 0.16], [tS + 1.7, 1.5], [5.9, 1.5], [TC.stop, 0]]);
    const iCA = table(vCA), sCA = (t) => sStopC + iCA.at(Math.min(t, 9)) - iCA.at(9);
    const pathCB = makePath([{ len: 1.5 * 100 * DEG, turn: -100 * DEG }, { len: 5, turn: -6 * DEG }, { len: 12 }], 0, cStop[0], cStop[1], psiC);
    const vCB = keys([[TC.go, 0], [TC.go + 1.2, 1.3], [T1, 1.3]]);
    const iCB = table(vCB), sCB = (t) => iCB.at(t) - iCB.at(TC.go);
    const TsC = 1.02, betaC = 0.62;
    const boost = keys([[tS, 0], [tS + 0.12, 1.2], [tS + 0.9, 0.9], [tS + 1.5, 0.3], [6.5, 0.25], [7.3, 0]]);
    const tripT0 = tS - 0.7 * (1 - betaC) * TsC;
    const calfClocks = [
      clock((t) => (1 + boost(t)) / TsC, tripT0, 0.15, T0, 10),
      clock(() => 1 / (TsC * 0.95), TC.go + 0.03, 0.0, 10, T1 + 1),
    ];
    const calfBody = bodyOn(pathCA, sCA, pathCB, sCB, TC.go, wbC);
    const bT = calfBody(tS);
    const tripPos = { x: bT.front[0] + bT.lx * calf.xF + bT.ux * 0.06, z: bT.front[1] + bT.lz * calf.xF + bT.uz * 0.06 };
    const rock = { x: tripPos.x + bT.ux * 0.225 + bT.lx * 0.02, z: tripPos.z + bT.uz * 0.225 + bT.lz * 0.02, r: 0.13, h: 0.095 };
    const cDrop = keys([[tS, 0], [tS + 0.2, 0.27], [tS + 0.5, 0.08], [tS + 0.75, 0.13], [tS + 1.3, 0]]);
    const cFlex = keys([[tS - 0.02, 0], [tS + 0.2, 0.85], [tS + 0.32, 0.65]]);
    const cRoll = keys([[tS, 0], [tS + 0.2, -0.11], [tS + 0.5, 0.05], [tS + 0.85, -0.03], [tS + 1.3, 0]]);
    const cLurch = keys([[tS, 0], [tS + 0.25, 0.06], [tS + 0.6, -0.03], [tS + 1.2, 0]]);
    const cNeck = keys([[tS, 0], [tS + 0.17, -0.5], [tS + 0.5, 0.3], [tS + 0.85, -0.1], [tS + 1.25, 0.06], [tS + 1.8, 0]]);
    const cBrace = keys([[tS, 0], [tS + 0.25, 0.1], [tS + 0.95, 0.08], [tS + 1.7, 0]]);
    const cIdle = keys([[7.4, 0], [8.3, 1], [9.7, 1], [10.25, 0]]);           // lowers its head towards the water
    const cLook = keys([[6.9, 0], [7.5, -0.5], [8.2, 0], [10.1, 0], [10.5, -0.75], [12.6, -0.85], [13.4, -0.3], [14.2, 0]]); // watches the mother
    const calfA = new Actor({
      M: calf, cruise: 1.22, stride: 1.25, sway: 0.016, lift: 0.115, eps: 0.03, beta: betaC, offs, clocks: calfClocks,
      body: calfBody, obstacle: rock,
      trip: { leg: 0, t0: tripT0, t1: tS, x: tripPos.x, z: tripPos.z },
      blocked: (i, a, b) => i < 2 && b > tS + 0.01 && a < tS + 0.86,
      custom: [
        { leg: 0, t0: tS + 0.31, t1: tS + 0.53, ref: tS + 0.8, lat: 0.1, fwd: 0.10, lift: 0.2 },
        { leg: 1, t0: tS + 0.56, t1: tS + 0.80, ref: tS + 0.95, lat: 0.1, fwd: 0.04, lift: 0.12 },
      ],
      splay: (i, t) => (i < 2 ? cBrace(t) : cBrace(t) * 0.4),
      extra(t, inp) {
        inp.dropF += cDrop(t); inp.roll += cRoll(t); inp.lurch += cLurch(t);
        if (this.feet[0].u < 0 && t >= tS - 0.02 && t < tS + 0.32) this.feet[0].flex = cFlex(t);
      },
      neck(t, sp, ph) {
        const R = calf.neckRest;
        const bob = 0.06 * Math.sin(2 * ph + 1.0) * Math.min(sp, 1);
        const st = cNeck(t), idle = cIdle(t), look = cLook(t);
        const d = -0.16 + bob + st - 0.75 * idle + 0.1 * pulse(t, 10.2, 0.25);
        return { d, c: 0.01 - 0.05 * idle + st * 0.08, yaw: 0.06 * Math.sin(ph) * sp + look * 0.55, hr: R.hr0 - (d + 0.16) * 0.75 + 0.1 - st * 0.4 - 0.25 * idle, headYaw: look * 0.6, headRoll: 0.12 * Math.sin(t * 2.3) * idle };
      },
      misc(t, sp, ph) {
        const fl = 1.1 * pulse(t, tS + 0.25, 0.3) + 0.6 * pulse(t, 8.8, 0.1) + 0.6 * pulse(t, 11.4, 0.12) + 0.5 * pulse(t, 16.8, 0.1) + 0.5 * pulse(t, 1.0, 0.1);
        calf.setEars(0.1 + fl, 0.1 + fl * 0.8 + 0.5 * pulse(t, 9.4, 0.1));
        const sw = 0.14 * Math.sin(2 * ph) * sp, up = -1.3 * pulse(t, tS + 0.3, 0.35);
        const swish = 0.7 * Math.sin(t * 7.5) * (pulse(t, 8.2, 0.6) + pulse(t, 11.8, 0.5) + pulse(t, 5.0, 0.4) + 0.8 * pulse(t, tS + 0.9, 0.4));
        calf.setTail([0.15 + sw + up, 0.05 + sw + up * 0.5, sw], [swish, swish * 1.4, swish * 1.6], 0);
      },
    });

    // the stone the calf trips over
    {
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.22 * G.n2(x * 1.7 + 3, z * 1.7 + y * 2.1);
        p.setXYZ(i, x * n * rock.r * 1.05, y * n * rock.h * 1.25, z * n * rock.r * 0.9);
      }
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 0.9 }));
      m.position.set(rock.x, G.heightAt(rock.x, rock.z) - rock.h * 0.2, rock.z);
      m.rotation.y = 0.7; m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    }

    // ---------------------------------------------------------------- drinking target, ripples, drips
    const tmp = new V3(), tmp2 = new V3();
    momA.apply(8.4);
    {
      const nb = mom.toWorld(new V3(0, mom.spec.neck.base[0], mom.spec.neck.base[1]), new V3());
      const reach = 0.962 * (mom.spec.neck.len + 0.6), v = nb.y + 0.028;
      const horiz = Math.sqrt(Math.max(reach * reach - v * v, 0.3));
      const a = psiS + 13 * DEG; // reach slightly towards the open water
      mouthTarget.set(nb.x + Math.sin(a) * horiz, -0.028, nb.z + Math.cos(a) * horiz);
      G.dbgDrink = { nbY: nb.y, horiz, shore: G.shoreDist(mouthTarget.x, mouthTarget.z), depth: -G.heightAt(mouthTarget.x, mouthTarget.z) };
    }
    const rip = env.ripples;
    let nRip = 0;
    const addRipple = (x, z, t, amp, big) => { if (nRip < rip.length) rip[nRip++].set(x, z, t, big ? 0.5 + amp : Math.min(amp, 0.49)); };
    let tTouch = TM.drink0;
    for (let t = TM.lower0; t < TM.drink0 + 0.2; t += 0.01) { momA.apply(t); if (mom.mouthWorld(tmp).y < 0.004) { tTouch = t; break; } }
    addRipple(mouthTarget.x, mouthTarget.z, tTouch, 1.0, true);
    for (let t = tTouch + 0.5; t < TM.drink1 - 0.2; t += 0.46) addRipple(mouthTarget.x, mouthTarget.z, t, 0.55, true);
    addRipple(mouthTarget.x, mouthTarget.z, TM.drink1 + 0.03, 1.1, true);
    // drips: ballistic droplets leaving the wet muzzle while the head comes up
    const ND = 54, rnd = G.rng(77), drips = [];
    for (let i = 0; i < ND; i++) {
      const ts = TM.drink1 + 0.04 + 2.5 * Math.pow((i + rnd()) / ND, 1.7);
      momA.apply(ts); mom.mouthWorld(tmp);
      momA.apply(ts + 0.03); mom.mouthWorld(tmp2);
      const p0 = tmp.clone(); p0.x += (rnd() - 0.5) * 0.05; p0.z += (rnd() - 0.5) * 0.05; p0.y -= 0.02;
      const v0 = tmp2.sub(tmp).multiplyScalar((1 / 0.03) * 0.3); v0.x += (rnd() - 0.5) * 0.25; v0.z += (rnd() - 0.5) * 0.25; v0.y = Math.min(v0.y, 0.6) - 0.1;
      let tau = 0, x = p0.x, y = p0.y, z = p0.z;
      while (tau < 3) { tau += 0.004; x = p0.x + v0.x * tau; z = p0.z + v0.z * tau; y = p0.y + v0.y * tau - 4.905 * tau * tau; if (y <= Math.max(0, G.heightAt(x, z))) break; }
      const wet = G.heightAt(x, z) < -0.004;
      drips.push({ ts, p0, v0, life: tau, r: 0.008 + rnd() * 0.01 });
      if (wet && (i % 2 === 0 || i < 14)) addRipple(x, z, ts + tau, 0.2 + rnd() * 0.22, false);
    }
    const dripMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc4d6e4, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.62, emissive: 0x39424a }), ND);
    dripMesh.frustumCulled = false;
    scene.add(dripMesh);
    const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), dsc = new V3(), dv = new V3(), UP = new V3(0, 1, 0);
    function updateDrips(t) {
      for (let i = 0; i < ND; i++) {
        const d = drips[i], tau = t - d.ts;
        if (tau < 0 || tau > d.life) { dm.makeScale(0, 0, 0); dm.setPosition(0, -5, 0); }
        else {
          tmp.set(d.p0.x + d.v0.x * tau, d.p0.y + d.v0.y * tau - 4.905 * tau * tau, d.p0.z + d.v0.z * tau);
          dv.set(d.v0.x, d.v0.y - 9.81 * tau, d.v0.z);
          const sp = dv.length();
          dq.setFromUnitVectors(UP, dv.multiplyScalar(1 / Math.max(sp, 1e-3)));
          const grow = sstep(0, 0.06, tau);
          dsc.set(d.r * grow, d.r * grow * (1.2 + 0.35 * Math.min(sp, 4)), d.r * grow);
          dm.compose(tmp, dq, dsc);
        }
        dripMesh.setMatrixAt(i, dm);
      }
      dripMesh.instanceMatrix.needsUpdate = true;
    }

    const show = {
      mom, calf, momA, calfA, rock, mouthTarget, TM, TC,
      update(t) { momA.apply(t); calfA.apply(t); updateDrips(t); },
    };
    // development self-check (only runs with ?check): planted hooves, ground / water / mutual clearance
    show.check = function () {
      const R = { fk: 0, slide: 0, slideT: 0, sink: 9, sinkT: 0, reach: 0, reachT: 0, minDist: 9, minDistT: 0, dryFoot: 9, boneClear: 9, boneClearT: 0, drink: G.dbgDrink, ripples: nRip };
      const prev = {}, q = new THREE.Quaternion(), p = new V3(), c = new V3(), w = new V3();
      for (let t = 0; t <= G.LOOP; t += 1 / 60) {
        show.update(t);
        mom.mesh.updateMatrixWorld(true); calf.mesh.updateMatrixWorld(true);
        [momA, calfA].forEach((A, ai) => {
          const M = A.M;
          for (let i = 0; i < 4; i++) {
            const f = A.feet[i], L = M.legs[i], hb = M.hoofBone(i), ls = M.legState[i];
            p.setFromMatrixPosition(hb.matrixWorld); hb.getWorldQuaternion(q);
            if (f.u < 0) { const e = p.distanceTo(ls.C); if (e > R.fk) { R.fk = e; R.fkT = t; } } else R.fkSwing = Math.max(R.fkSwing || 0, p.distanceTo(ls.C));
            c.copy(L.gC).negate().applyQuaternion(q).add(p); // actual ground contact point
            const key = ai + '_' + i, st = f.u < 0;
            if (st && prev[key] && prev[key].st) { const d = c.distanceTo(prev[key].c); if (d > R.slide) { R.slide = d; R.slideT = t; } }
            prev[key] = { st, c: c.clone() };
            if (st) R.dryFoot = Math.min(R.dryFoot, c.y);
            for (const [ox, oz] of [[0.06, 0.08], [-0.06, 0.08], [0.06, -0.08], [-0.06, -0.08], [0, 0]]) {
              const k = M.kind === 'calf' ? 0.65 : 1;
              w.set(ox * k, 0, oz * k).applyQuaternion(q).add(c);
              const cl = w.y - G.heightAt(w.x, w.z);
              if (cl < R.sink) { R.sink = cl; R.sinkT = t; }
            }
            const rr = ls.J.distanceTo(ls.F) / (L.L1 + L.L2 + L.Lc);
            if (rr > R.reach) { R.reach = rr; R.reachT = t; }
          }
          M.bones.forEach((b) => { p.setFromMatrixPosition(b.matrixWorld); const cl = p.y - G.heightAt(p.x, p.z); if (cl < R.boneClear && !/_ho|_pa/.test(b.name)) { R.boneClear = cl; R.boneClearT = t; } });
        });
        const a = mom.probePoints(), b = calf.probePoints();
        for (const x of a) for (const y of b) { const d = x.distanceTo(y); if (d < R.minDist) { R.minDist = d; R.minDistT = t; } }
      }
      for (const k in R) if (typeof R[k] === 'number') R[k] = +R[k].toFixed(4);
      R.steps = [momA, calfA].map((A) => A.steps.map((s) => s.filter((x) => x.t1 > 0 && x.t0 < G.LOOP).length));
      return R;
    };
    return show;
  };
})();
