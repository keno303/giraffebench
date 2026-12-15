/*
 * Kinematics, gait and neck solving for the giraffe scene (pure math, no rendering).
 * The 20 s cycle is simulated at start-up in fixed 120 Hz steps (two warm-up cycles),
 * then baked into arrays. Every rendered frame is therefore a pure function of time.
 */
(function (global) {
  'use strict';

  var CYCLE = 20, FPS = 120, NF = CYCLE * FPS, DT = 1 / FPS;
  var STRIDE = 30, NJ = 8, PI = Math.PI;
  var WATER = 0, POND_R = 2.9, STUMBLE_T = 17.0, RESET_T = 2.0, TAU0 = RESET_T;
  var SIPS = [7.4, 8.2, 9.0, 9.8], CONTACT = [6.8, 7.4, 8.2, 9.0, 9.8];
  var DRIPS = [10.9, 11.1, 11.3];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ease(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
  function ramp(t, a, b) { return ease((t - a) / (b - a)); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function wrap(t) { var m = t % CYCLE; return m < 0 ? m + CYCLE : m; }

  // Uneven savanna with a shallow waterhole at the origin (water level y = 0).
  function groundH(x, z) {
    var r = Math.sqrt(x * x + z * z);
    var base = 0.2 + 0.07 * Math.sin(0.7 * x + 0.4) * Math.cos(0.6 * z) +
      0.05 * Math.sin(1.9 * x - 1.1 * z + 1.0) + 0.025 * Math.sin(3.1 * x + 2.3 * z) +
      0.02 * Math.cos(5.3 * x - 4.1 * z);
    var u = clamp((r - 1.5) / 1.2, 0, 1);
    return base - 0.5 * (1 - u * u * (3 - 2 * u));
  }

  // Mother: walks in from the west, drinks at the bank, walks back, turns around.
  var MS = { x: -7.5, z: 0 }, MD = { x: -3.3, z: 0 };
  function motherKin(tau) {
    var t = wrap(tau);
    var u1 = ramp(t, 2.2, 5.6), u2 = ramp(t, 15.0, 17.8);
    var sp = ramp(t, 5.6, 6.4) - ramp(t, 11.6, 12.5);
    return {
      x: MS.x + (MD.x - MS.x) * (u1 - u2), z: 0,
      th: PI * ramp(t, 12.5, 15.0) + PI * ramp(t, 17.8, 19.8),
      Hc: mix(2.25, 1.65, sp), sp: sp,
      nd: ramp(t, 6.0, 7.0) - ramp(t, 10.6, 11.4)
    };
  }

  // Calf: the mother's track delayed by 1.3 s, 0.6 m behind and 1.3 m to her left.
  function calfKin(tau) {
    var m = motherKin(tau - 1.3);
    var c = Math.cos(m.th), s = Math.sin(m.th);
    return { x: m.x - 0.6 * c - 1.3 * s, z: m.z - 0.6 * s + 1.3 * c, th: m.th,
      Hc: 1.1, sp: 0, nd: 0 };
  }

  var MOTHER = {
    name: 'mother', N: 7, Ls: 0.27, Lh: 0.5, base: [0.5, 0.3], upT: [1.7, 2.2],
    phiUp: [0.95, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, -0.2],
    phiDown: [-0.98, -0.98, -0.98, -0.98, -0.98, -0.98, -0.98, -1.2],
    upper: 1.1, lower: 1.2,
    hips: [[0.55, -0.12, 0.3], [0.55, -0.12, -0.3], [-0.6, -0.15, 0.28], [-0.6, -0.15, -0.28]],
    rest: [[0.75, 0.5], [0.75, -0.5], [-0.8, 0.45], [-0.8, -0.45]],
    splay: [[1.2, 0.9], [1.2, -0.9]],
    thr: 0.5, forceDev: 0.75, lead: 0.3, K: 2, swingBase: 0.25,
    drink: true, stumble: false
  };
  var CALF = {
    name: 'calf', N: 5, Ls: 0.17, Lh: 0.36, base: [0.4, 0.25], upT: [0.85, 0.95],
    phiUp: [0.9, 0.8, 0.7, 0.6, 0.5, -0.1], phiDown: [0.9, 0.8, 0.7, 0.6, 0.5, -0.1],
    upper: 0.52, lower: 0.58,
    hips: [[0.35, -0.1, 0.18], [0.35, -0.1, -0.18], [-0.35, -0.1, 0.16], [-0.35, -0.1, -0.16]],
    rest: [[0.4, 0.26], [0.4, -0.26], [-0.42, 0.24], [-0.42, -0.24]],
    splay: null,
    thr: 0.28, forceDev: 0.4, lead: 0.22, K: 2, swingBase: 0.16,
    drink: false, stumble: true
  };

  // Scratch arrays for neck forward kinematics.
  var PX = new Float64Array(NJ + 1), PY = new Float64Array(NJ + 1), MX = 0, MY = 0;

  function neckFK(spec, phi) {
    var x = spec.base[0], y = spec.base[1], N = spec.N;
    PX[0] = x; PY[0] = y;
    for (var j = 0; j < N; j++) {
      x += spec.Ls * Math.cos(phi[j]); y += spec.Ls * Math.sin(phi[j]);
      PX[j + 1] = x; PY[j + 1] = y;
    }
    MX = x + spec.Lh * Math.cos(phi[N]); MY = y + spec.Lh * Math.sin(phi[N]);
  }

  // Cyclic coordinate descent on absolute joint angles, in the body's sagittal plane.
  function solveNeck(spec, phi, tx, ty) {
    for (var it = 0; it < 8; it++) {
      for (var j = spec.N; j >= 0; j--) {
        neckFK(spec, phi);
        var ax = MX - PX[j], ay = MY - PY[j], bx = tx - PX[j], by = ty - PY[j];
        var ang = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
        phi[j] = clamp(phi[j] + 0.8 * ang, -2.2, 1.9);
      }
    }
    neckFK(spec, phi);
    return [MX, MY];
  }

  function sipDip(tau) {
    var d = 0;
    for (var i = 0; i < SIPS.length; i++) {
      var q = (tau - SIPS[i]) / 0.16;
      d += Math.exp(-q * q);
    }
    return d;
  }

  function restOf(spec, i, sp) {
    if (spec.splay && i < 2) {
      var r = spec.rest[i], s = spec.splay[i];
      return [mix(r[0], s[0], sp), mix(r[1], s[1], sp)];
    }
    return spec.rest[i];
  }

  function newAnim(spec) {
    var legs = [];
    for (var i = 0; i < 4; i++) {
      legs.push({ mode: 0, ax: 0, ay: 0, az: 0, fx: 0, fy: 0, fz: 0,
        tx: 0, ty: 0, tz: 0, t0: 0, dur: 1, arc: 0 });
    }
    return { spec: spec, legs: legs, prev: null, tauPrev: -DT,
      frames: new Float32Array(NF * STRIDE) };
  }

  function startSwing(L, to, t, spec) {
    L.fx = L.ax; L.fy = L.ay; L.fz = L.az;
    L.tx = to[0]; L.ty = to[1]; L.tz = to[2];
    var d = Math.hypot(L.tx - L.fx, L.tz - L.fz);
    L.dur = clamp(spec.swingBase + 0.15 * d, spec.swingBase, 0.5);
    L.arc = clamp(0.05 + 0.2 * d, 0.05, 0.3);
    L.t0 = t; L.mode = 1;
  }

  function footPos(L, t) {
    if (L.mode === 0) return [L.ax, L.ay, L.az];
    var u = clamp((t - L.t0) / L.dur, 0, 1), su = u * u * (3 - 2 * u);
    return [mix(L.fx, L.tx, su), mix(L.fy, L.ty, u) + L.arc * Math.sin(PI * u), mix(L.fz, L.tz, su)];
  }

  // One fixed step of an animal: gait (planted anchors, swings to new anchors),
  // neck solve, and optionally recording into frames plus water events.
  function stepAnimal(A, kin, tau, k, sink) {
    var spec = A.spec, t = k * DT;
    var c = Math.cos(kin.th), s = Math.sin(kin.th);
    var rootY = groundH(kin.x, kin.z) + kin.Hc;
    var vx = 0, vz = 0;
    if (A.prev) { vx = (kin.x - A.prev.x) / DT; vz = (kin.z - A.prev.z) / DT; }
    A.prev = { x: kin.x, z: kin.z };
    var reachMax = 0.97 * (spec.upper + spec.lower);
    var ideal = [], hip = [], i, L;

    for (i = 0; i < 4; i++) {
      var rest = restOf(spec, i, kin.sp), hp = spec.hips[i];
      var hx = kin.x + hp[0] * c - hp[2] * s, hz = kin.z + hp[0] * s + hp[2] * c;
      var hy = rootY + hp[1];
      var ix = kin.x + rest[0] * c - rest[1] * s + spec.lead * vx;
      var iz = kin.z + rest[0] * s + rest[1] * c + spec.lead * vz;
      var gy = groundH(ix, iz);
      var dvMax = Math.sqrt(Math.max(0, reachMax * reachMax - (hy - gy) * (hy - gy)));
      var dh = Math.hypot(ix - hx, iz - hz);
      if (dh > dvMax) {
        var q = dvMax / dh;
        ix = hx + (ix - hx) * q; iz = hz + (iz - hz) * q; gy = groundH(ix, iz);
      }
      ideal.push([ix, gy, iz]); hip.push([hx, hy, hz]);
    }

    // Landings
    for (i = 0; i < 4; i++) {
      L = A.legs[i];
      if (L.mode === 1 && t >= L.t0 + L.dur) {
        L.mode = 0; L.ax = L.tx; L.ay = L.ty; L.az = L.tz;
        if (sink && Math.hypot(L.tx, L.tz) < POND_R) {
          sink.ripples.push({ tau: tau, x: L.tx, z: L.tz, amp: 0.03 });
        }
      }
    }
    if (k === 0) {
      for (i = 0; i < 4; i++) {
        L = A.legs[i]; L.ax = ideal[i][0]; L.ay = ideal[i][1]; L.az = ideal[i][2];
      }
    }

    // Reset at a moment when the animal is idle and settled: every hoof on its ideal spot.
    // This makes the state independent of earlier history, so the cycle repeats exactly.
    if (A.tauPrev < RESET_T && tau >= RESET_T) {
      for (i = 0; i < 4; i++) {
        L = A.legs[i]; L.mode = 0; L.ax = ideal[i][0]; L.ay = ideal[i][1]; L.az = ideal[i][2];
      }
    }
    var still = Math.hypot(vx, vz) < 0.02 && (A.prevTh === undefined ||
      Math.abs(kin.th - A.prevTh) / DT < 0.02);
    A.prevTh = kin.th;

    // Scripted stumble: the calf's front-left foot catches and is lifted forward.
    if (spec.stumble && A.tauPrev < STUMBLE_T && tau >= STUMBLE_T && A.legs[0].mode === 0) {
      var sf = ideal[0];
      var to = [sf[0] + 0.25 * c, groundH(sf[0] + 0.25 * c, sf[2] + 0.25 * s), sf[2] + 0.25 * s];
      startSwing(A.legs[0], to, t, spec);
      A.legs[0].dur = 0.45; A.legs[0].arc = 0.28;
    }

    // Start at most one new swing per step (K allowed when the leg is forced).
    var nSw = 0;
    for (i = 0; i < 4; i++) if (A.legs[i].mode === 1) nSw++;
    var best = -1, bestScore = -1;
    for (i = 0; i < 4; i++) {
      L = A.legs[i];
      if (L.mode !== 0) continue;
      var dev = Math.hypot(L.ax - ideal[i][0], L.az - ideal[i][2]);
      var hd = Math.hypot(L.ax - hip[i][0], L.az - hip[i][2]);
      var dvS = Math.sqrt(Math.max(0, reachMax * reachMax - (hip[i][1] - L.ay) * (hip[i][1] - L.ay)));
      var forced = hd > dvS || dev > spec.forceDev;
      if (still && dev > 0.003) forced = true;
      if (!forced && (dev < spec.thr || nSw >= spec.K)) continue;
      var score = (forced ? 100 : 0) + dev;
      if (score > bestScore) { best = i; bestScore = score; }
    }
    if (best >= 0) startSwing(A.legs[best], ideal[best], t, spec);

    // Pitch and roll: calf stumble recovery
    var pitch = 0, roll = 0, u = tau - STUMBLE_T;
    if (spec.stumble && u >= 0 && u < 1.8) {
      pitch = -0.25 * Math.exp(-3 * u) * Math.sin(9 * u);
      roll = 0.06 * Math.exp(-3 * u) * Math.sin(7 * u + 1);
    }

    // Neck: blend of upright and drinking poses, then CCD onto the mouth target.
    var N = spec.N, phi = [], j;
    for (j = 0; j <= N; j++) phi.push(mix(spec.phiUp[j], spec.phiDown[j], kin.nd));
    var tw = [kin.x + c * spec.upT[0], rootY + spec.upT[1], kin.z + s * spec.upT[0]];
    if (spec.drink) {
      var dw = [-2.0, WATER - 0.06 * sipDip(tau), 0];
      for (j = 0; j < 3; j++) tw[j] = mix(tw[j], dw[j], kin.nd);
    }
    var lx = (tw[0] - kin.x) * c + (tw[2] - kin.z) * s, ly = tw[1] - rootY;
    var m = solveNeck(spec, phi, lx, ly);
    var mouth = [kin.x + c * m[0], rootY + m[1], kin.z + s * m[0]];

    if (spec.drink && sink) {
      for (var e = 0; e < CONTACT.length; e++) {
        if (A.tauPrev < CONTACT[e] && CONTACT[e] <= tau) {
          sink.ripples.push({ tau: tau, x: mouth[0], z: mouth[2], amp: 0.05 });
        }
      }
      for (e = 0; e < DRIPS.length; e++) {
        if (A.tauPrev < DRIPS[e] && DRIPS[e] <= tau) {
          var fall = Math.sqrt(2 * Math.max(mouth[1] - WATER, 0.05) / 9.8);
          sink.drops.push({ tau: tau, x: mouth[0], y: mouth[1], z: mouth[2], fall: fall });
          sink.ripples.push({ tau: wrap(tau + fall), x: mouth[0], z: mouth[2], amp: 0.03 });
        }
      }
    }

    // Record one frame (cycle window only)
    if (sink) {
      var f = k - RESET_T * FPS, o = f * STRIDE, F = A.frames;
      F[o] = kin.x; F[o + 1] = rootY; F[o + 2] = kin.z; F[o + 3] = c; F[o + 4] = s;
      F[o + 5] = pitch; F[o + 6] = roll;
      for (i = 0; i < 4; i++) {
        var fp = footPos(A.legs[i], t);
        F[o + 7 + 3 * i] = fp[0]; F[o + 8 + 3 * i] = fp[1]; F[o + 9 + 3 * i] = fp[2];
      }
      for (j = 0; j < NJ; j++) F[o + 19 + j] = j <= N ? phi[j] : 0;
      F[o + 27] = mouth[0]; F[o + 28] = mouth[1]; F[o + 29] = mouth[2];
    }
    A.tauPrev = tau;
  }

  // Bake the full cycle. Returns frame arrays plus water events.
  function bake() {
    var M = newAnim(MOTHER), C = newAnim(CALF);
    var sink = { ripples: [], drops: [] };
    var k0 = RESET_T * FPS, total = k0 + NF;
    for (var k = 0; k < total; k++) {
      var tau = (k % NF) / FPS;
      var rec = k >= k0 ? sink : null;
      stepAnimal(M, motherKin(tau), tau, k, rec);
      stepAnimal(C, calfKin(tau), tau, k, rec);
    }
    // Wrap check: state after the last step versus the first recorded frame
    var tEnd = total * DT, wrapErr = 0;
    for (var side = 0; side < 2; side++) {
      var A = side ? C : M;
      for (var i = 0; i < 4; i++) {
        var fp = footPos(A.legs[i], tEnd), o = i * 3 + 7;
        for (var q = 0; q < 3; q++) wrapErr = Math.max(wrapErr, Math.abs(fp[q] - A.frames[o + q]));
      }
    }
    sink.ripples.sort(function (a, b) { return a.tau - b.tau; });
    return { mother: M.frames, calf: C.frames, ripples: sink.ripples, drops: sink.drops,
      wrapErr: wrapErr, FPS: FPS, NF: NF, STRIDE: STRIDE, NJ: NJ, TAU0: TAU0 };
  }

  global.GiraffeSim = {
    bake: bake, motherKin: motherKin, calfKin: calfKin, groundH: groundH,
    CYCLE: CYCLE, FPS: FPS, NF: NF, STRIDE: STRIDE, NJ: NJ, MOTHER: MOTHER, CALF: CALF, TAU0: TAU0,
    neckFK: neckFK, solveNeck: solveNeck, footPos: footPos, mix: mix, PI: PI
  };
})(typeof window !== 'undefined' ? window : this);
