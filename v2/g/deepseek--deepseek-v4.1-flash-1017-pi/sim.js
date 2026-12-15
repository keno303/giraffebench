/* sim.js -- procedural terrain, locomotion, IK and pose solving.
   Pure math on top of THREE.Vector3 so it can be unit tested in node. */
(function (root) {
'use strict';

var THREE = root.THREE || (typeof require === 'function' ? require('./three.min.js') : null);
if (!THREE) throw new Error('THREE required');
var V3 = THREE.Vector3;

/* ------------------------------------------------------------------ math */
var TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function smootherstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }

/* --------------------------------------------------------------- noise */
function hash2(ix, iz) {
  var h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z) {
  var ix = Math.floor(x), iz = Math.floor(z);
  var fx = x - ix, fz = z - iz;
  var ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  var a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}
function fbm(x, z, oct) {
  var s = 0, amp = 0.5, f = 1;
  for (var i = 0; i < oct; i++) { s += amp * (vnoise(x * f, z * f) - 0.5) * 2; amp *= 0.5; f *= 2.03; }
  return s;
}

/* ------------------------------------------------------------- terrain */
var WATER = { x: 0, z: 0, y: -0.5, rx: 4.2, rz: 3.4 };

function terrainRaw(x, z) {
  return fbm(x * 0.045 + 7.3, z * 0.045 - 2.1, 3) * 0.95 +
         fbm(x * 0.17 - 3.7, z * 0.17 + 5.2, 2) * 0.20;
}
function basinInfo(x, z) {
  var dx = (x - WATER.x) / WATER.rx, dz = (z - WATER.z) / WATER.rz;
  var d = Math.sqrt(dx * dx + dz * dz);
  return { d: d, w: smoothstep(2.35, 0.30, d) };
}
function terrainHeight(x, z) {
  var b = basinInfo(x, z);
  var raw = terrainRaw(x, z);
  var h = raw * (1 - b.w * 0.72) - 1.06 * b.w;
  /* distant rim so the world edge is hidden behind a rise */
  var rr = Math.sqrt(x * x + z * z);
  if (rr > 38) {
    var rim = smoothstep(38, 86, rr);
    h += rim * (5.2 + 2.6 * fbm(x * 0.021 + 3.1, z * 0.021 - 5.4, 2));
  }
  return h;
}
function terrainNormal(x, z, out) {
  var e = 0.15;
  var hL = terrainHeight(x - e, z), hR = terrainHeight(x + e, z);
  var hD = terrainHeight(x, z - e), hU = terrainHeight(x, z + e);
  out = out || new V3();
  out.set(hL - hR, 2 * e, hD - hU).normalize();
  return out;
}

/* --------------------------------------------------------------- tracks */
/* piecewise cubic hermite over a closed loop of keys, unwrapped yaw */
function makeTrack(keys, period) {
  var n = keys.length;
  var tan = [];
  for (var i = 0; i < n; i++) {
    var prev = keys[(i - 1 + n) % n], next = keys[(i + 1) % n];
    var tp = prev.t, tn = next.t;
    if (i === 0) tp -= period;
    if (i === n - 1) tn += period;
    var dt = tn - tp;
    var k = keys[i];
    if (k.hold) tan.push({ x: 0, z: 0, yaw: 0 });
    else tan.push({ x: (next.x - prev.x) / dt, z: (next.z - prev.z) / dt, yaw: (next.yaw - prev.yaw) / dt });
  }
  /* extended list: unique keys + virtual closing key */
  var K = keys.slice();
  K.push({ t: period, x: keys[0].x, z: keys[0].z, yaw: keys[0].yaw + TAU });
  var Tn = tan.slice();
  Tn.push({ x: tan[0].x, z: tan[0].z, yaw: tan[0].yaw });

  return function sample(t) {
    t = ((t % period) + period) % period;
    var i = 0;
    while (i < K.length - 2 && t >= K[i + 1].t) i++;
    var p0 = K[i], p1 = K[i + 1];
    var dt = p1.t - p0.t;
    var s = dt > 1e-9 ? clamp((t - p0.t) / dt, 0, 1) : 0;
    var s2 = s * s, s3 = s2 * s;
    var h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
    var m0 = Tn[i], m1 = Tn[i + 1];
    return {
      x: h00 * p0.x + h10 * dt * m0.x + h01 * p1.x + h11 * dt * m1.x,
      z: h00 * p0.z + h10 * dt * m0.z + h01 * p1.z + h11 * dt * m1.z,
      yaw: h00 * p0.yaw + h10 * dt * m0.yaw + h01 * p1.yaw + h11 * dt * m1.yaw
    };
  };
}

/* ----------------------------------------------------------- dimensions */
/* adult female giraffe ~4.3 m tall, calf ~2.15 m */
var ADULT = {
  name: 'adult',
  /* torso loft: [z, centerY, halfWidth, halfHeight] */
  torso: [
    [-0.99, 2.34, 0.045, 0.055],
    [-0.94, 2.35, 0.150, 0.180],
    [-0.82, 2.35, 0.255, 0.300],
    [-0.55, 2.35, 0.325, 0.415],
    [-0.25, 2.38, 0.340, 0.450],
    [ 0.05, 2.42, 0.338, 0.468],
    [ 0.35, 2.46, 0.320, 0.458],
    [ 0.60, 2.48, 0.292, 0.420],
    [ 0.78, 2.50, 0.220, 0.330],
    [ 0.90, 2.52, 0.110, 0.190],
    [ 0.94, 2.52, 0.040, 0.075]
  ],
  legs: [
    /* front right / front left / hind right / hind left */
    { side:  1, front: true,  hx: 0.300, hy: 2.10, hz:  0.52, L1: 1.005, L2: 0.995,
      fet: 0.250, pastern: 0.130, hoof: 0.120, rTop: 0.128, rMid: 0.078, rBot: 0.050,
      rKnee: 0.072, rFet: 0.055, splay: 0.44, poleBack: 1 },
    { side: -1, front: true,  hx: -0.300, hy: 2.10, hz:  0.52, L1: 1.005, L2: 0.995,
      fet: 0.250, pastern: 0.130, hoof: 0.120, rTop: 0.128, rMid: 0.078, rBot: 0.050,
      rKnee: 0.072, rFet: 0.055, splay: 0.44, poleBack: 1 },
    { side:  1, front: false, hx: 0.300, hy: 2.02, hz: -0.62, L1: 1.080, L2: 0.845,
      fet: 0.250, pastern: 0.130, hoof: 0.120, rTop: 0.150, rMid: 0.082, rBot: 0.050,
      rKnee: 0.076, rFet: 0.055, splay: 0.0, poleBack: -1 },
    { side: -1, front: false, hx: -0.300, hy: 2.02, hz: -0.62, L1: 1.080, L2: 0.845,
      fet: 0.250, pastern: 0.130, hoof: 0.120, rTop: 0.150, rMid: 0.082, rBot: 0.050,
      rKnee: 0.076, rFet: 0.055, splay: 0.0, poleBack: -1 }
  ],
  neckBase: new V3(0, 2.62, 0.70),
  neckLen: 1.78,
  neckR: [0.255, 0.232, 0.205, 0.180, 0.156, 0.134, 0.116, 0.104],
  restHead: new V3(0, 4.08, 1.38),
  headLen: 0.72,
  head: [
    /* [z, cy, halfWidth, halfHeight] local, +z forward */
    [-0.075, 0.000, 0.060, 0.072],
    [-0.020, 0.005, 0.088, 0.105],
    [ 0.070, 0.010, 0.098, 0.113],
    [ 0.170, 0.005, 0.098, 0.112],
    [ 0.270, -0.002, 0.088, 0.100],
    [ 0.380, -0.012, 0.077, 0.085],
    [ 0.490, -0.020, 0.068, 0.074],
    [ 0.580, -0.028, 0.060, 0.066],
    [ 0.660, -0.034, 0.052, 0.058],
    [ 0.705, -0.038, 0.034, 0.040],
    [ 0.725, -0.040, 0.012, 0.016]
  ],
  earLen: 0.20, earW: 0.052,
  ossiLen: 0.185, ossiR: 0.021, ossiKnob: 0.031,
  tailBase: new V3(0, 2.66, -0.95), tailLen: 0.90, tailR: 0.048,
  hoofR: 0.062, hoofH: 0.120,
  eye: 0.030,
  stance: { x: 0.300, frontZ: 0.52, hindZ: -0.62 },
  gait: { T: 1.25, beta: 0.62, lift: 0.175, phases: [0.00, 0.06, 0.50, 0.56] },
  hipPivot: new V3(0, 2.02, -0.55),
  withers: 2.94,
  splayMax: 0.42,
  crouchMax: 0.40,
  pitchMax: 0.26,
  muzzleFwd: 1.24
};

var CALF = {
  name: 'calf',
  /* calf: much shorter neck, proportionally bigger head, longer legs, rounder body */
  torso: [
    [-0.545, 1.285, 0.035, 0.042],
    [-0.515, 1.290, 0.110, 0.135],
    [-0.440, 1.292, 0.175, 0.205],
    [-0.290, 1.288, 0.212, 0.255],
    [-0.120, 1.292, 0.226, 0.276],
    [ 0.060, 1.302, 0.228, 0.282],
    [ 0.230, 1.318, 0.214, 0.268],
    [ 0.360, 1.332, 0.178, 0.226],
    [ 0.440, 1.340, 0.110, 0.150],
    [ 0.480, 1.344, 0.040, 0.058]
  ],
  legs: [
    { side:  1, front: true,  hx: 0.170, hy: 1.26, hz:  0.30, L1: 0.600, L2: 0.600,
      fet: 0.160, pastern: 0.090, hoof: 0.070, rTop: 0.078, rMid: 0.048, rBot: 0.030,
      rKnee: 0.044, rFet: 0.034, splay: 0.30, poleBack: 1 },
    { side: -1, front: true,  hx: -0.170, hy: 1.26, hz:  0.30, L1: 0.600, L2: 0.600,
      fet: 0.160, pastern: 0.090, hoof: 0.070, rTop: 0.078, rMid: 0.048, rBot: 0.030,
      rKnee: 0.044, rFet: 0.034, splay: 0.30, poleBack: 1 },
    { side:  1, front: false, hx: 0.170, hy: 1.22, hz: -0.36, L1: 0.660, L2: 0.520,
      fet: 0.160, pastern: 0.090, hoof: 0.070, rTop: 0.092, rMid: 0.050, rBot: 0.030,
      rKnee: 0.046, rFet: 0.034, splay: 0.0, poleBack: -1 },
    { side: -1, front: false, hx: -0.170, hy: 1.22, hz: -0.36, L1: 0.660, L2: 0.520,
      fet: 0.160, pastern: 0.090, hoof: 0.070, rTop: 0.092, rMid: 0.050, rBot: 0.030,
      rKnee: 0.046, rFet: 0.034, splay: 0.0, poleBack: -1 }
  ],
  neckBase: new V3(0, 1.425, 0.395),
  neckLen: 0.70,
  neckR: [0.150, 0.138, 0.122, 0.107, 0.093, 0.082, 0.074, 0.068],
  restHead: new V3(0, 2.02, 0.66),
  headLen: 0.495,
  head: [
    [-0.066, 0.000, 0.055, 0.068],
    [-0.011, 0.007, 0.079, 0.097],
    [ 0.066, 0.011, 0.088, 0.102],
    [ 0.154, 0.004, 0.087, 0.099],
    [ 0.248, -0.004, 0.077, 0.087],
    [ 0.336, -0.015, 0.067, 0.075],
    [ 0.413, -0.026, 0.058, 0.065],
    [ 0.462, -0.033, 0.047, 0.053],
    [ 0.495, -0.037, 0.015, 0.020]
  ],
  earLen: 0.155, earW: 0.048,
  ossiLen: 0.062, ossiR: 0.016, ossiKnob: 0.023,
  tailBase: new V3(0, 1.47, -0.52), tailLen: 0.52, tailR: 0.033,
  hoofR: 0.040, hoofH: 0.070,
  eye: 0.021,
  stance: { x: 0.170, frontZ: 0.30, hindZ: -0.36 },
  gait: { T: 1.00, beta: 0.60, lift: 0.125, phases: [0.02, 0.10, 0.52, 0.60] },
  hipPivot: new V3(0, 1.22, -0.32),
  withers: 1.58,
  splayMax: 0.30,
  crouchMax: 0.30,
  pitchMax: 0.22,
  muzzleFwd: 0.86
};

/* ---------------------------------------------------------------- paths */
var PERIOD = 20;
/* mother: in to the water, drink, pivot, walk out, pivot. one lap == 2*pi of yaw */
var motherTrack = makeTrack([
  { t: 0.00, x: -6.98, z: 3.96, yaw: 2.088 },
  { t: 1.40, x: -6.03, z: 3.42, yaw: 2.112 },
  { t: 2.60, x: -5.05, z: 2.86, yaw: 2.068 },
  { t: 3.60, x: -3.85, z: 2.18, yaw: 2.088, hold: true },
  { t: 4.00, x: -3.85, z: 2.18, yaw: 2.088, hold: true },
  { t: 9.60, x: -3.85, z: 2.18, yaw: 2.088, hold: true },
  { t: 10.40, x: -3.85, z: 2.18, yaw: 2.088, hold: true },
  { t: 13.20, x: -3.85, z: 2.18, yaw: 5.228, hold: true },
  { t: 16.80, x: -6.98, z: 3.96, yaw: 5.228, hold: true },
  { t: 20.00, x: -6.98, z: 3.96, yaw: 8.371, hold: true }
], PERIOD);

function drinkWeight(t) {
  return smoothstep(3.88, 5.08, t) * (1 - smoothstep(9.62, 10.35, t));
}

/* stumble envelope for the calf: quick catch, lurch, recovery */
function stumble(t, t0) {
  var d = t - t0;
  var out = { drop: 0, pitch: 0, roll: 0, fwd: 0, side: 0, head: 0, yaw: 0 };
  if (d < -0.35 || d > 2.1) return out;
  /* catch: body drops and pitches forward fast */
  var a = smoothstep(-0.10, 0.22, d) * (1 - smoothstep(0.30, 0.95, d));
  /* rebound overshoot */
  var b = smoothstep(0.42, 0.78, d) * (1 - smoothstep(0.95, 1.55, d));
  /* residual wobble */
  var c = smoothstep(1.10, 1.35, d) * (1 - smoothstep(1.55, 2.05, d));
  out.drop = -0.235 * a + 0.012 * b - 0.006 * c;
  out.pitch = 0.40 * a - 0.13 * b + 0.03 * c;
  out.roll = -0.13 * a + 0.06 * b - 0.02 * c;
  out.fwd = 0.085 * a - 0.035 * b;
  out.side = -0.09 * a + 0.04 * b;
  out.head = 0.30 * a - 0.12 * b;
  out.yaw = 0.05 * a - 0.03 * b;
  return out;
}

function motherPose(t) {
  var p = motherTrack(t);
  var d = drinkWeight(t);
  var ph = (t / ADULT.gait.T) * TAU;
  var walking = 1 - d;
  return {
    x: p.x, z: p.z, yaw: p.yaw,
    lift: -ADULT.crouchMax * d + 0.020 * Math.sin(ph * 2.0) * walking,
    pitch: ADULT.pitchMax * d + 0.012 * Math.sin(ph * 2.0 + 0.7) * walking,
    roll: 0.030 * Math.sin(ph + 1.1) * walking,
    splay: d,
    drink: d,
    bob: 0.030 * Math.sin(ph * 2.0 + 0.4) * walking,
    yawWobble: 0.030 * Math.sin(ph + 0.3) * walking
  };
}

var CALF_DELAY = 1.40;
var CALF_OFFSET = { x: 0.494 * 1.35, z: 0.869 * 1.35 };
var CALF_ADV = { x: 0.869 * 0.78, z: -0.494 * 0.78 };

function calfPose(t) {
  var tt = t - CALF_DELAY;
  var p = motherTrack(tt);
  var d = drinkWeight(tt);
  var ph = (t / CALF.gait.T) * TAU;
  var st = stumble(t, 15.25);
  var walking = (1 - d) * (1 - Math.min(1, st.drop * -4));
  var adv = smoothstep(5.00, 6.40, tt) * (1 - smoothstep(9.30, 10.70, tt));
  return {
    x: p.x + CALF_OFFSET.x + CALF_ADV.x * adv + st.fwd * 0.869 + st.side * 0.494,
    z: p.z + CALF_OFFSET.z + CALF_ADV.z * adv + st.fwd * -0.494 + st.side * 0.869,
    yaw: p.yaw + st.yaw,
    lift: -CALF.crouchMax * d + 0.016 * Math.sin(ph * 2.0) * walking + st.drop,
    pitch: CALF.pitchMax * d + 0.010 * Math.sin(ph * 2.0 + 0.7) * walking + st.pitch,
    roll: 0.028 * Math.sin(ph + 1.1) * walking + st.roll,
    splay: d,
    drink: d,
    bob: 0.022 * Math.sin(ph * 2.0 + 0.4) * walking,
    yawWobble: 0.026 * Math.sin(ph + 0.3) * walking,
    stumble: st
  };
}

/* ------------------------------------------------------------- solving */
var _m = new THREE.Matrix4();
var _q = new THREE.Quaternion();
var _e = new THREE.Euler();

function bodyMatrix(pose, spec) {
  var m = new THREE.Matrix4();
  var hip = spec.hipPivot;
  m.makeTranslation(pose.x, terrainHeight(pose.x, pose.z) + pose.lift, pose.z);
  m.multiply(new THREE.Matrix4().makeRotationY(pose.yaw + pose.yawWobble));
  m.multiply(new THREE.Matrix4().makeTranslation(hip.x, hip.y, hip.z));
  m.multiply(new THREE.Matrix4().makeRotationX(pose.pitch));
  m.multiply(new THREE.Matrix4().makeRotationZ(pose.roll));
  m.multiply(new THREE.Matrix4().makeTranslation(-hip.x, -hip.y, -hip.z));
  return m;
}

/* two-bone ik: returns joint position */
function solve2Bone(rootP, target, L1, L2, poleDir) {
  var d = target.clone().sub(rootP);
  var dist = d.length();
  var maxR = (L1 + L2) * 0.9995;
  var minR = Math.abs(L1 - L2) + 0.02;
  var clamped = clamp(dist, minR, maxR);
  var u = d.clone().normalize();
  var cosA = (L1 * L1 + clamped * clamped - L2 * L2) / (2 * L1 * clamped);
  cosA = clamp(cosA, -1, 1);
  var ang = Math.acos(cosA);
  var w = poleDir.clone().sub(u.clone().multiplyScalar(poleDir.dot(u)));
  if (w.lengthSq() < 1e-8) w.set(0, 0, 1).sub(u.clone().multiplyScalar(u.z));
  if (w.lengthSq() < 1e-8) w.set(1, 0, 0);
  w.normalize();
  var joint = rootP.clone()
    .add(u.clone().multiplyScalar(L1 * Math.cos(ang)))
    .add(w.clone().multiplyScalar(L1 * Math.sin(ang)));
  var end = rootP.clone().add(u.clone().multiplyScalar(clamped));
  return { joint: joint, end: end, dist: dist, over: dist > maxR };
}

/* foot target: deterministic function of time -> planted, never slides */
function footState(t, legIdx, spec, poseFn) {
  var g = spec.gait;
  var ph = g.phases[legIdx];
  var u = t / g.T + ph;
  var cyc = Math.floor(u);
  var lp = u - cyc;
  var tLand = (cyc - ph) * g.T;
  var half = g.beta * g.T * 0.5;

  function plantAt(tl) {
    var pp = poseFn(tl + half);
    var leg = spec.legs[legIdx];
    var sx = leg.hx + Math.sign(leg.hx) * (leg.front ? spec.splayMax : 0) * pp.splay;
    var cz = leg.front ? spec.stance.frontZ : spec.stance.hindZ;
    var s = Math.sin(pp.yaw), c = Math.cos(pp.yaw);
    var x = pp.x + sx * c + cz * s;
    var z = pp.z - sx * s + cz * c;
    return { x: x, z: z, yaw: pp.yaw, y: terrainHeight(x, z) };
  }

  if (lp < g.beta) {
    var p = plantAt(tLand);
    return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, lift: 0, swing: 0, grounded: true };
  }
  var sp = (lp - g.beta) / (1 - g.beta);
  var a = plantAt(tLand);
  var b = plantAt(tLand + g.T);
  var dx = b.x - a.x, dz = b.z - a.z;
  var stepLen = Math.sqrt(dx * dx + dz * dz);
  var lh = g.lift * smoothstep(0.05, 0.32, stepLen);
  var e = sp * sp * (3 - 2 * sp);
  var x = lerp(a.x, b.x, e);
  var z = lerp(a.z, b.z, e);
  var gy = terrainHeight(x, z);
  var y = lerp(a.y, b.y, e) + lh * Math.sin(Math.PI * sp);
  if (y < gy) y = gy;
  var dyaw = ((b.yaw - a.yaw + Math.PI * 3) % TAU) - Math.PI;
  return { x: x, y: y, z: z, yaw: a.yaw + dyaw * e, lift: lh * Math.sin(Math.PI * sp), swing: sp, grounded: false };
}

/* circular-arc neck with prescribed arc length */
function neckArc(B, H, L, pole, n) {
  var d = H.clone().sub(B);
  var c = d.length();
  var u = c > 1e-6 ? d.clone().multiplyScalar(1 / c) : new V3(0, 1, 0);
  var pts = [];
  if (c >= L * 0.9995) {
    for (var i = 0; i <= n; i++) pts.push(B.clone().lerp(H, i / n));
    return pts;
  }
  /* solve sin(a)/a = c/L */
  var ratio = c / L;
  var lo = 1e-4, hi = Math.PI - 1e-4;
  for (var k = 0; k < 40; k++) {
    var mid = (lo + hi) * 0.5;
    if (Math.sin(mid) / mid > ratio) lo = mid; else hi = mid;
  }
  var a = (lo + hi) * 0.5;
  var R = L / (2 * a);
  var w = pole.clone().sub(u.clone().multiplyScalar(pole.dot(u)));
  if (w.lengthSq() < 1e-8) w.set(0, 0, 1);
  w.normalize();
  var mid2 = B.clone().add(H).multiplyScalar(0.5);
  var centre = mid2.clone().add(w.clone().multiplyScalar(-R * Math.cos(a)));
  for (var j = 0; j <= n; j++) {
    var ang = -a + 2 * a * (j / n);
    pts.push(centre.clone()
      .add(w.clone().multiplyScalar(R * Math.cos(ang)))
      .add(u.clone().multiplyScalar(R * Math.sin(ang))));
  }
  return pts;
}

function solveAnimal(spec, pose, t) {
  var groundY = terrainHeight(pose.x, pose.z);
  var rootY = groundY + pose.lift;
  var bm = bodyMatrix(pose, spec);

  /* --- legs --- */
  var feet = [], legs = [];
  for (var i = 0; i < 4; i++) feet.push(footState(t, i, spec, spec.poseFn));

  function computeLegs(rootAdjust) {
    var out = [];
    var bmAdj = bm.clone();
    bmAdj.elements[13] += rootAdjust;
    for (var i = 0; i < 4; i++) {
      var leg = spec.legs[i];
      var f = feet[i];
      var shoulder = new V3(leg.hx, leg.hy, leg.hz).applyMatrix4(bmAdj);
      var ankle = new V3(f.x, f.y + leg.fet, f.z);
      var s = Math.sin(pose.yaw), c = Math.cos(pose.yaw);
      var pole = new V3((leg.poleBack || 1) * s * 0.9, 0.25, (leg.poleBack || 1) * c * 0.9).normalize();
      var r = solve2Bone(shoulder, ankle, leg.L1, leg.L2, pole);
      out.push({ shoulder: shoulder, knee: r.joint, ankle: ankle, foot: new V3(f.x, f.y, f.z),
                 dist: r.dist, over: r.over, grounded: f.grounded, footYaw: f.yaw, lift: f.lift, leg: leg });
    }
    return out;
  }

  var legsOut = computeLegs(0);
  /* if any leg would be over-extended, lower the body (never let hooves leave ground) */
  var worst = 0;
  for (var i2 = 0; i2 < 4; i2++) {
    var maxR = (spec.legs[i2].L1 + spec.legs[i2].L2) * 0.985;
    if (legsOut[i2].dist > maxR) worst = Math.max(worst, legsOut[i2].dist - maxR);
  }
  if (worst > 0) {
    legsOut = computeLegs(-worst - 0.002);
    rootY -= worst + 0.002;
  }
  var bodyPos = new V3(pose.x, rootY, pose.z);

  /* --- neck --- */
  var d = pose.drink;
  var neckBaseW = spec.neckBase.clone().applyMatrix4(bm);
  if (worst > 0) neckBaseW.y -= worst + 0.002;

  var restHeadW = spec.restHead.clone().applyMatrix4(bm);
  if (worst > 0) restHeadW.y -= worst + 0.002;
  var swayX = Math.sin(t * 0.9 + 1.3) * 0.035 * (1 - d);
  var swayY = Math.sin(t * 1.7 + 0.2) * 0.022 * (1 - d);
  restHeadW.x += swayX * Math.cos(pose.yaw) + swayY * Math.sin(pose.yaw);
  restHeadW.z += -swayX * Math.sin(pose.yaw) + swayY * Math.cos(pose.yaw);

  /* drinking target on the water surface ahead of the animal */
  var fwd = new V3(Math.sin(pose.yaw), 0, Math.cos(pose.yaw));
  var tgt = new V3(pose.x, WATER.y - 0.055, pose.z).add(fwd.clone().multiplyScalar(spec.muzzleFwd));
  var headDown = new V3(fwd.x * 0.42, -0.91, fwd.z * 0.42).normalize();
  var drinkHeadBase = tgt.clone().sub(headDown.clone().multiplyScalar(spec.headLen));

  var headBaseW = restHeadW.clone().lerp(drinkHeadBase, d);
  var chord = headBaseW.clone().sub(neckBaseW);
  var cl = chord.length();
  var minChord = spec.neckLen * 0.60;
  if (cl < minChord) headBaseW.copy(neckBaseW).add(chord.clone().normalize().multiplyScalar(minChord));
  if (cl > spec.neckLen * 0.995) headBaseW.copy(neckBaseW).add(chord.clone().normalize().multiplyScalar(spec.neckLen * 0.995));

  var poleN = new V3(fwd.x * 0.85, 0.35, fwd.z * 0.85).normalize();
  var neckPts = neckArc(neckBaseW, headBaseW, spec.neckLen, poleN, 10);

  /* head direction */
  var restDir = new V3(fwd.x * 0.93, -0.36, fwd.z * 0.93).normalize();
  var drinkDir = tgt.clone().sub(headBaseW);
  if (drinkDir.lengthSq() < 1e-6) drinkDir.copy(headDown);
  drinkDir.normalize();
  var headDir = restDir.clone().lerp(drinkDir, d).normalize();

  var muzzle = headBaseW.clone().add(headDir.clone().multiplyScalar(spec.headLen));
  var headTop = headBaseW.clone().add(headDir.clone().multiplyScalar(spec.headLen * 0.30)).add(new V3(0, 0.10, 0));

  /* tail */
  var tailBaseW = spec.tailBase.clone().applyMatrix4(bm);
  var tail = [];
  for (var k = 0; k <= 6; k++) {
    var s = k / 6;
    var sway = Math.sin(t * 1.6 + k * 0.55) * 0.055 * s * s;
    var curl = -0.10 * s * s;
    tail.push(new V3(
      tailBaseW.x + sway * Math.cos(pose.yaw) + fwd.x * curl,
      tailBaseW.y - spec.tailLen * s * (0.96 - 0.10 * s) + 0.02 * Math.sin(t * 2.1 + k * 0.8) * s,
      tailBaseW.z - sway * Math.sin(pose.yaw) + fwd.z * curl
    ));
  }

  return {
    spec: spec, pose: pose, bodyMatrix: bm, bodyPos: bodyPos, rootY: rootY, groundY: groundY,
    feet: feet, legs: legsOut,
    neck: { base: neckBaseW, points: neckPts, headBase: headBaseW, headDir: headDir, muzzle: muzzle, headTop: headTop, drink: d },
    tail: tail
  };
}

ADULT.poseFn = motherPose;
CALF.poseFn = calfPose;

function solve(t) {
  t = ((t % PERIOD) + PERIOD) % PERIOD;
  var mp = motherPose(t);
  var cp = calfPose(t);
  return { t: t, mother: solveAnimal(ADULT, mp, t), calf: solveAnimal(CALF, cp, t) };
}

var SIM = {
  PERIOD: PERIOD, WATER: WATER, ADULT: ADULT, CALF: CALF,
  terrainHeight: terrainHeight, terrainNormal: terrainNormal, terrainRaw: terrainRaw,
  motherPose: motherPose, calfPose: calfPose, solve: solve,
  solveAnimal: solveAnimal, footState: footState, neckArc: neckArc, solve2Bone: solve2Bone,
  drinkWeight: drinkWeight, stumble: stumble, smoothstep: smoothstep, clamp: clamp, lerp: lerp,
  CALF_OFFSET: CALF_OFFSET
};

root.SIM = SIM;
if (typeof module !== 'undefined' && module.exports) module.exports = SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
