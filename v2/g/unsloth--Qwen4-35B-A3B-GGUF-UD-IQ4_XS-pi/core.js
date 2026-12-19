/* core.js — pure math/animation core for the giraffe scene. No THREE, no DOM.
 * Everything is a deterministic pure function of time t (seconds), LOOP-periodic.
 * Coordinate system: +Y up, animals face +Z in body-local space.
 */
(function (global) {
'use strict';

var LOOP = 19.2;            // seconds; whole sequence loops inside 20 s
var WATER_Y = -0.42;

function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  var t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function mod1(x) { return x - Math.floor(x); }

function makeRng(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  var n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, z) {
  var ix = Math.floor(x), iz = Math.floor(z);
  var fx = x - ix, fz = z - iz;
  var sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  var a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x, z) {
  return 0.55 * vnoise(x, z) + 0.30 * vnoise(x * 2.13 + 31.7, z * 2.13 + 11.3)
       + 0.15 * vnoise(x * 4.71 + 7.7, z * 4.71 + 3.1);
}

// tiny 3-vector helpers (arrays [x,y,z])
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vcross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function vlen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
function vnorm(a) { var l = vlen(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; }
function vlerp(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

// ---------------------------------------------------------------- paths
var MOTHER_PTS = [
  [35, 5.75], [75, 6.15], [115, 5.95], [155, 5.70], [185, 5.50],
  [207, 5.40], [230, 5.60], [270, 6.05], [310, 6.40], [340, 6.20]
];
var CALF_SCALE = 1.21;
var CALF_PTS = MOTHER_PTS.map(function (p) { return [p[0], p[1] * CALF_SCALE]; });

function makePath(ctrl) {
  var pts = ctrl.map(function (p) {
    var a = p[0] * Math.PI / 180;
    return [Math.cos(a) * p[1], 0, Math.sin(a) * p[1]];
  });
  var n = pts.length;
  function cr(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    var out = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      out[i] = 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t +
        (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
        (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
    }
    return out;
  }
  var raw = [], PER = 60, i2, k;
  for (i2 = 0; i2 < n; i2++) {
    var p0 = pts[(i2 - 1 + n) % n], p1 = pts[i2], p2 = pts[(i2 + 1) % n], p3 = pts[(i2 + 2) % n];
    for (k = 0; k < PER; k++) raw.push(cr(p0, p1, p2, p3, k / PER));
  }
  var cum = [0], total = 0;
  for (var j = 1; j <= raw.length; j++) {
    total += vlen(vsub(raw[j % raw.length], raw[j - 1]));
    cum.push(total);
  }
  var SAMPLES = 1024, samples = [], idx = 0;
  for (var s = 0; s < SAMPLES; s++) {
    var target = total * s / SAMPLES;
    while (idx < cum.length - 2 && cum[idx + 1] < target) idx++;
    var seg = cum[idx + 1] - cum[idx];
    var f = seg > 0 ? (target - cum[idx]) / seg : 0;
    samples.push(vlerp(raw[idx % raw.length], raw[(idx + 1) % raw.length], f));
  }
  var path = {
    length: total,
    samples: samples,
    pointAt: function (s) {
      var u = mod1(s / total) * SAMPLES;
      var i0 = Math.floor(u) % SAMPLES, i1 = (i0 + 1) % SAMPLES;
      return vlerp(samples[i0], samples[i1], u - Math.floor(u));
    },
    tangentAt: function (s) {
      var d = total / SAMPLES;
      return vnorm(vsub(path.pointAt(s + d), path.pointAt(s - d)));
    },
    arcAtAngle: function (deg) {
      var a = deg * Math.PI / 180, best = 0, bestD = 1e9;
      for (var i3 = 0; i3 < SAMPLES; i3++) {
        var p = samples[i3];
        var ang = Math.atan2(p[2], p[0]);
        var d2 = Math.abs(mod1((ang - a) / (2 * Math.PI)));
        d2 = Math.min(d2, 1 - d2);
        if (d2 < bestD) { bestD = d2; best = i3; }
      }
      return best * total / SAMPLES;
    },
    // sparse points for the distance field
    sparse: function (count) {
      var out = [];
      for (var i4 = 0; i4 < count; i4++) out.push(path.pointAt(total * i4 / count));
      return out;
    }
  };
  return path;
}

var motherPath = makePath(MOTHER_PTS);
var calfPath = makePath(CALF_PTS);

// ---------------------------------------------------------------- distance-to-path field (worn trail)
// Flattens terrain into a smooth corridor around both paths so hooves and
// bodies stay on gently rolling ground (and a visible trail forms).
var PD = (function () {
  var G = 145, EXT = 30, cell = (2 * EXT) / (G - 1);
  var pm = motherPath.sparse(220), pc = calfPath.sparse(220);
  var grid = new Float32Array(G * G);
  for (var gz = 0; gz < G; gz++) {
    for (var gx = 0; gx < G; gx++) {
      var x = -EXT + gx * cell, z = -EXT + gz * cell;
      var d = 1e9;
      for (var i = 0; i < pm.length; i++) {
        var dx = x - pm[i][0], dz = z - pm[i][2];
        var q = dx * dx + dz * dz;
        if (q < d) d = q;
      }
      for (var j = 0; j < pc.length; j++) {
        var dx2 = x - pc[j][0], dz2 = z - pc[j][2];
        var q2 = dx2 * dx2 + dz2 * dz2;
        if (q2 < d) d = q2;
      }
      grid[gz * G + gx] = Math.sqrt(d);
    }
  }
  return {
    G: G, EXT: EXT, cell: cell, grid: grid,
    at: function (x, z) {
      var fx = (x + EXT) / cell, fz = (z + EXT) / cell;
      if (fx < 0 || fz < 0 || fx > G - 1 || fz > G - 1) return 99;
      var x0 = Math.floor(fx), z0 = Math.floor(fz);
      var x1 = Math.min(x0 + 1, G - 1), z1 = Math.min(z0 + 1, G - 1);
      var tx = fx - x0, tz = fz - z0;
      var a = grid[z0 * G + x0], b = grid[z0 * G + x1], c = grid[z1 * G + x0], d2 = grid[z1 * G + x1];
      return lerp(lerp(a, b, tx), lerp(c, d2, tx), tz);
    }
  };
})();

// ---------------------------------------------------------------- terrain
var MOUND = { x: 0, z: 0, r: 0 };   // stumble mound, filled in below

function gradeH(x, z, r) {
  // smooth large-scale ground level used inside the worn corridor
  return 0.6 * (fbm(x * 0.035 + 5.1, z * 0.035 + 9.7) - 0.5) * smoothstep(4.8, 6.5, r)
       + 0.55 * smoothstep(7.0, 26.0, r);
}

function terrainH(x, z) {
  var r = Math.sqrt(x * x + z * z);
  var mask = smoothstep(4.6, 7.5, r);
  var h = (fbm(x * 0.09 + 13.1, z * 0.09 + 7.7) - 0.5) * 1.15 * mask;
  h += (fbm(x * 0.34 + 3.3, z * 0.34 + 9.1) - 0.5) * 0.24 * (0.25 + 0.75 * mask);
  h += 0.55 * smoothstep(7.0, 26.0, r);
  // worn corridor: blend towards the smooth grade near the paths
  var dPath = PD.at(x, z);
  var flat = 1 - smoothstep(1.3, 3.4, dPath);
  h = lerp(h, gradeH(x, z, r), flat * 0.92);
  h += -2.3 * smoothstep(4.6, 1.5, r);                              // the bowl
  h += 0.17 * Math.exp(-((r - 4.8) * (r - 4.8)) / (0.75 * 0.75)) * (1 - 0.6 * flat); // rim
  if (MOUND.r > 0) {
    var dx = x - MOUND.x, dz = z - MOUND.z;
    h += 0.13 * Math.exp(-(dx * dx + dz * dz) / (0.40 * 0.40));     // stumble mound
  }
  return h;
}
function terrainNormal(x, z) {
  var e = 0.12;
  var hx = terrainH(x + e, z) - terrainH(x - e, z);
  var hz = terrainH(x, z + e) - terrainH(x, z - e);
  return vnorm([-hx / (2 * e), 1, -hz / (2 * e)]);
}

// ---------------------------------------------------------------- timeline (mother)
var DRINK_ANGLE = 207;
var S_DRINK = motherPath.arcAtAngle(DRINK_ANGLE);
if (S_DRINK > 0.6 * motherPath.length) S_DRINK = motherPath.length - S_DRINK;

var T_ARRIVE = 6.3;
var T_STOP_END = 11.3;
var T_SETTLE = 0.8;
var T_LAPS_END = 10.2;

function drinkPhase(t) {
  if (t < T_ARRIVE) return 0;
  if (t < T_ARRIVE + T_SETTLE) return 1;
  if (t < T_LAPS_END) return 2;
  if (t < T_STOP_END) return 3;
  return 0;
}

// ease with zero end velocity; trapezoidal velocity profile, peak ~1.3x average
function walkEase(u, r0, r1) {
  r0 = clamp(r0, 0.01, 0.49); r1 = clamp(r1, 0.01, 0.49);
  var vmax = 1 / (1 - (r0 + r1) / 2);
  function V(x) {
    if (x < r0) return vmax * smoothstep(0, r0, x);
    if (x > 1 - r1) return vmax * smoothstep(0, r1, 1 - x);
    return vmax;
  }
  var N = 24, acc = 0, du = 1 / N;
  for (var i = 0; i < N; i++) {
    var u0 = i * du;
    if (u0 >= u) break;
    var u1 = Math.min(u0 + du, u);
    acc += V((u0 + u1) / 2) * (u1 - u0);
  }
  return acc;
}

function motherS(t) {
  var tt = ((t % LOOP) + LOOP) % LOOP;
  var L = motherPath.length;
  if (tt < T_ARRIVE) return S_DRINK * walkEase(tt / T_ARRIVE, 0.16, 0.30);
  if (tt < T_STOP_END) return S_DRINK;
  var u = (tt - T_STOP_END) / (LOOP - T_STOP_END);
  return S_DRINK + (L - S_DRINK) * walkEase(u, 0.10, 0.16);
}
function motherSExt(t) {
  var period = Math.floor(t / LOOP);
  return motherS(t - period * LOOP) + period * motherPath.length;
}

var CALF_LAG = 2.0;
function calfU(t) { return motherSExt(t - CALF_LAG) / motherPath.length; }
function calfS(t) { return calfU(t) * calfPath.length; }

// ---------------------------------------------------------------- stumble (calf)
var T_STUMBLE = 13.0;
var S_STUMBLE = calfS(T_STUMBLE);
(function () {
  var sA = S_STUMBLE + calfPath.length * 0.012;
  var p = calfPath.pointAt(sA);
  var tg = calfPath.tangentAt(sA);
  MOUND.x = p[0] + tg[2] * 0.10;
  MOUND.z = p[2] - tg[0] * 0.10;
  MOUND.r = 1;
})();

function stumbleEnv(d) {
  if (d < 0 || d > 4.6) return { pitch: 0, sink: 0, yaw: 0, roll: 0, head: 0, tail: 0 };
  var pitch = 0.30 * Math.exp(-((d - 0.7) * (d - 0.7)) / 1.0);
  var sink = 0.17 * Math.exp(-((d - 0.6) * (d - 0.6)) / 1.21);
  var yaw = 0.13 * Math.exp(-d * 0.55) * Math.sin(d * 3.6 + 0.4);
  var roll = 0.16 * Math.exp(-((d - 0.8) * (d - 0.8)) / 0.81) * Math.sin(d * 2.9 + 1.2);
  var head = 0.55 * Math.exp(-((d - 0.7) * (d - 0.7)) / 1.44);
  var tail = 0.9 * Math.exp(-d * 0.6) * Math.sin(d * 7.0);
  return { pitch: pitch, sink: sink, yaw: yaw, roll: roll, head: head, tail: tail };
}
function calfStumble(t) {
  var L = calfPath.length;
  var d = ((calfS(t) - S_STUMBLE) % L + L) % L;
  if (d > L / 2) d -= L;
  return stumbleEnv(d);
}

// ---------------------------------------------------------------- headings
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
function tangentYaw(tg) { return Math.atan2(tg[0], tg[2]); }

function motherHeading(t) {
  var s = motherS(t);
  var yawT = tangentYaw(motherPath.tangentAt(s));
  var p = motherPath.pointAt(s);
  var yawW = Math.atan2(-p[0], -p[2]);
  var tt = ((t % LOOP) + LOOP) % LOOP;
  var inBlend = smoothstep(T_ARRIVE, T_ARRIVE + 0.75, tt) *
                (1 - smoothstep(T_STOP_END, T_STOP_END + 0.55, tt));
  return yawT + wrapAngle(yawW - yawT) * inBlend;
}
function calfHeading(t) {
  var yawT = tangentYaw(calfPath.tangentAt(calfS(t)));
  var tt = ((t % LOOP) + LOOP) % LOOP;
  return yawT + 0.055 * Math.sin(2 * Math.PI * 3 * tt / LOOP + 1.7)
              + 0.03 * Math.sin(2 * Math.PI * 7 * tt / LOOP + 0.4);
}

// ---------------------------------------------------------------- animal specs
var MOTHER = {
  name: 'mother', path: motherPath,
  legL1: 1.32, legL2: 1.28, hoofH: 0.14,
  standHipY: 2.42,
  hipF: [[0.31, -0.02, 0.66], [-0.31, -0.02, 0.66]],
  hipH: [[0.33, -0.04, -0.74], [-0.33, -0.04, -0.74]],
  footOff: [[0.34, 0.60], [-0.34, 0.60], [0.37, -0.70], [-0.37, -0.70]],
  legOff: [0, 0.5, 0, 0.5],
  stance: 0.52, swingH: 0.20,
  strideN: 22,
  neckBase: [0, 0.50, 0.80], neckL1: 1.48, neckL2: 1.38, headLen: 0.42,
  standTarget: [0, 2.88, 1.18],
  bodyC: [0, 0.18, 0.05], bodyR: [0.44, 0.56, 1.08],
  tailBase: [0, 0.26, -1.02], tailSeg: [0.34, 0.30, 0.26],
  sFn: motherS, headingFn: motherHeading
};
var CALF = {
  name: 'calf', path: calfPath,
  legL1: 0.78, legL2: 0.78, hoofH: 0.10,
  standHipY: 1.45,
  hipF: [[0.21, -0.02, 0.40], [-0.21, -0.02, 0.40]],
  hipH: [[0.22, -0.03, -0.46], [-0.22, -0.03, -0.46]],
  footOff: [[0.24, 0.36], [-0.24, 0.36], [0.26, -0.48], [-0.26, -0.48]],
  legOff: [0, 0.5, 0, 0.5],
  stance: 0.55, swingH: 0.15,
  strideN: 36,
  neckBase: [0, 0.34, 0.46], neckL1: 0.78, neckL2: 0.70, headLen: 0.34,
  standTarget: [0, 1.42, 1.05],
  bodyC: [0, 0.10, 0.02], bodyR: [0.30, 0.40, 0.62],
  tailBase: [0, 0.14, -0.66], tailSeg: [0.20, 0.17, 0.14],
  sFn: calfS, headingFn: calfHeading
};
MOTHER.stride = motherPath.length / MOTHER.strideN;
CALF.stride = calfPath.length / CALF.strideN;
var EMBED = 0.02;

// ---------------------------------------------------------------- feet
function anchorAt(animal, sArc, legIdx) {
  var p = animal.path.pointAt(sArc);
  var tg = animal.path.tangentAt(sArc);
  var yaw = tangentYaw(tg);
  var fwd = [Math.sin(yaw), 0, Math.cos(yaw)];
  var right = [fwd[2], 0, -fwd[0]];
  var off = animal.footOff[legIdx];
  var wx = p[0] + right[0] * off[0] + fwd[0] * off[1];
  var wz = p[2] + right[2] * off[0] + fwd[2] * off[1];
  return [wx, terrainH(wx, wz) + EMBED, wz];
}

function gaitFoot(animal, legIdx, t) {
  var s = animal.sFn(t);
  var stride = animal.stride;
  var x = s / stride + animal.legOff[legIdx];
  var k = Math.floor(x);
  var ph = x - k;
  var sPlant = stride * (k - animal.legOff[legIdx]);
  var A = anchorAt(animal, sPlant, legIdx);
  if (ph < animal.stance) return { pos: A, planted: true };
  var u = (ph - animal.stance) / (1 - animal.stance);
  var B = anchorAt(animal, sPlant + stride, legIdx);
  var p = vlerp(A, B, smoothstep(0, 1, u));
  // never cut through a bump (e.g. the stumble mound) mid-swing
  var gmin = terrainH(p[0], p[2]) + EMBED;
  if (p[1] < gmin) p[1] = gmin;
  p[1] += animal.swingH * Math.sin(Math.PI * u);
  return { pos: p, planted: false };
}

var DRINK_FEET = [[0.52, 0.62], [-0.52, 0.62], [0.37, -0.72], [-0.37, -0.72]];
var T_SETTLE_FEET = 0.5;   // coordinated settle-step duration on arrival

function drinkFootTarget(animal, legIdx, t, rawPose) {
  var st = rawPose || bodyPoseRaw(animal, t);
  var yaw = st.yaw;
  var fwd = [Math.sin(yaw), 0, Math.cos(yaw)];
  var right = [fwd[2], 0, -fwd[0]];
  var off = DRINK_FEET[legIdx];
  var wx = st.pos[0] + right[0] * off[0] + fwd[0] * off[1];
  var wz = st.pos[2] + right[2] * off[0] + fwd[2] * off[1];
  return [wx, terrainH(wx, wz) + EMBED, wz];
}

// foot target without the body-reach clamp (used by the clamp itself)
function footTargetRaw(animal, legIdx, t) {
  if (animal === MOTHER) {
    var tt = ((t % LOOP) + LOOP) % LOOP;
    if (tt >= T_ARRIVE && tt < T_STOP_END + 0.6) {
      var gait = gaitFoot(animal, legIdx, t);
      if (tt < T_STOP_END) {
        // coordinated settle-step: every hoof glides from its frozen gait pose
        // into the wide drinking stance, then stays planted
        var u = smoothstep(0, 1, (tt - T_ARRIVE) / T_SETTLE_FEET);
        var post = drinkFootTarget(animal, legIdx, t);
        if (u > 0.995) return { pos: post, planted: true };
        var p = vlerp(gait.pos, post, u);
        var gmin = terrainH(p[0], p[2]) + EMBED;
        if (p[1] < gmin) p[1] = gmin;
        p[1] += 0.13 * Math.sin(Math.PI * u) * (1 - 0.4 * u);
        return { pos: p, planted: false };
      }
      // blend window after the stop: scripted stance -> gait
      var u2 = smoothstep(0, 1, (tt - T_STOP_END) / 0.6);
      var held = drinkFootTarget(animal, legIdx, T_STOP_END);
      var p2 = vlerp(held, gait.pos, u2);
      var gmin2 = terrainH(p2[0], p2[2]) + EMBED;
      if (p2[1] < gmin2) p2[1] = gmin2;
      if (!gait.planted) p2[1] += animal.swingH * 0.5 * Math.sin(Math.PI * u2);
      return { pos: p2, planted: u2 > 0.98 ? gait.planted : false };
    }
  }
  return gaitFoot(animal, legIdx, t);
}

// ---------------------------------------------------------------- body pose
function bodyPoseRaw(animal, t) {
  var s = animal.sFn(t);
  var p = animal.path.pointAt(s);
  var yaw = animal.headingFn(t);
  var gy = terrainH(p[0], p[2]);
  var phase = s / animal.stride;
  var bob = 0.028 * Math.sin(2 * Math.PI * 2 * phase + 0.6);
  var roll = 0.045 * Math.sin(2 * Math.PI * phase + 1.1);
  var pitch = 0.02 * Math.sin(2 * Math.PI * 2 * phase + 2.0);
  var sink = 0;
  if (animal === MOTHER) {
    var tt = ((t % LOOP) + LOOP) % LOOP;
    sink = -0.75 * smoothstep(T_ARRIVE, T_ARRIVE + 0.7, tt) *
           (1 - smoothstep(T_LAPS_END, T_STOP_END, tt));
  } else {
    var e = calfStumble(t);
    sink = -e.sink;
    pitch += e.pitch;
    roll += e.roll;
    yaw += e.yaw;
  }
  return {
    pos: [p[0], gy + animal.standHipY + bob + sink, p[2]],
    yaw: yaw, pitch: pitch, roll: roll, phase: phase, sink: sink
  };
}

// body pose with a guarantee that every leg can reach its foot target (3D)
function bodyPose(animal, t) {
  var st = bodyPoseRaw(animal, t);
  // margin covers the pitch/roll approximation used for the hip positions
  var reach = (animal.legL1 + animal.legL2) * 0.95
            - 0.30 * (Math.abs(st.pitch) + Math.abs(st.roll)) - 0.02;
  var hips = animal.hipF.concat(animal.hipH);
  var sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
  var maxY = 1e9;
  for (var i = 0; i < 4; i++) {
    var f = footTargetRaw(animal, i, t);
    // hip world xz from body xz + yaw-rotated hip local offset
    var hx = st.pos[0] + cy * hips[i][0] + sy * hips[i][2];
    var hz = st.pos[2] - sy * hips[i][0] + cy * hips[i][2];
    var dx = hx - f.pos[0], dz = hz - f.pos[2];
    var horiz2 = dx * dx + dz * dz;
    var vert = reach * reach - horiz2;
    var allowY = vert > 0.01 ? f.pos[1] + Math.sqrt(vert) - hips[i][1] - 0.01
                             : f.pos[1] - hips[i][1];
    if (allowY < maxY) maxY = allowY;
  }
  if (st.pos[1] > maxY) st.pos[1] = maxY;
  return st;
}

// ---------------------------------------------------------------- two-bone IK
function solveIK(hip, target, L1, L2, bendRef) {
  var v = vsub(target, hip);
  var d = vlen(v);
  var dMin = Math.abs(L1 - L2) + 0.02, dMax = L1 + L2 - 0.02;
  var dc = clamp(d, dMin, dMax);
  var vh = d > 1e-6 ? vscale(v, 1 / d) : [0, -1, 0];
  var cosT = clamp((L1 * L1 + dc * dc - L2 * L2) / (2 * L1 * dc), -1, 1);
  var th = Math.acos(cosT);
  var b = vsub(bendRef, vscale(vh, vdot(bendRef, vh)));
  if (vlen(b) < 1e-4) b = [0, 0, 1];
  b = vnorm(b);
  var thighDir = vadd(vscale(vh, Math.cos(th)), vscale(b, Math.sin(th)));
  var knee = vadd(hip, vscale(thighDir, L1));
  var shinDir = vnorm(vsub(target, knee));
  return { knee: knee, thighDir: thighDir, shinDir: shinDir, reach: d };
}

// ---------------------------------------------------------------- neck & head
function neckTargetWorld(animal, t) {
  var st = bodyPose(animal, t);
  var q = eulerToMat(st.pitch, st.yaw, st.roll);
  var standW = vadd(st.pos, matApplyRot(q, animal.standTarget));
  if (animal !== MOTHER) {
    var e = calfStumble(t);
    if (e.head > 0.001) {
      standW[1] -= e.head;
      standW = vadd(standW, vscale(matApplyRot(q, [0, 0, 1]), -0.15 * e.head));
    }
    return standW;
  }
  var tt = ((t % LOOP) + LOOP) % LOOP;
  var phase = drinkPhase(tt);
  if (phase === 0) return standW;
  var p = motherPath.pointAt(motherS(t));
  // water point just inside the waterline, on the mother's side of the hole
  var dirO = vnorm([p[0], 0, p[2]]);
  var waterPt = [dirO[0] * 3.50, WATER_Y + 0.32, dirO[2] * 3.50];
  if (phase === 1) {
    var u = smoothstep(0, 1, (tt - T_ARRIVE) / T_SETTLE);
    return vlerp(standW, waterPt, u);
  }
  if (phase === 2) {
    var lap = 0.05 * Math.sin(2 * Math.PI * 2.2 * (tt - T_ARRIVE - T_SETTLE));
    return [waterPt[0], waterPt[1] + lap, waterPt[2]];
  }
  var u2 = smoothstep(0, 1, (tt - T_LAPS_END) / (T_STOP_END - T_LAPS_END));
  var mid = vlerp(waterPt, standW, 0.5);
  mid[1] += 0.35;
  var a = vlerp(waterPt, mid, u2), b2 = vlerp(mid, standW, u2);
  return vlerp(a, b2, u2);
}

function eulerToMat(pitch, yaw, roll) {
  var cy = Math.cos(yaw), sy = Math.sin(yaw);
  var cp = Math.cos(pitch), sp = Math.sin(pitch);
  var cr = Math.cos(roll), sr = Math.sin(roll);
  return [
    cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
    cp * sr, cp * cr, -sp,
    -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp
  ];
}
function matApplyRot(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
  ];
}
function matTranspose(m) {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

// Full kinematic state at time t (world space). Single source of truth for
// renderer and tests.
function animalState(animal, t) {
  var st = bodyPose(animal, t);
  var q = eulerToMat(st.pitch, st.yaw, st.roll);
  var out = {
    pos: st.pos, yaw: st.yaw, pitch: st.pitch, roll: st.roll, phase: st.phase,
    feet: [], neck: null, muzzle: null
  };
  for (var i = 0; i < 4; i++) out.feet.push(footTargetRaw(animal, i, t));
  // neck IK (world space); bend reference up-and-back gives the natural arch
  var targetW = neckTargetWorld(animal, t);
  var baseW = vadd(st.pos, matApplyRot(q, animal.neckBase));
  var bendRefW = matApplyRot(q, [0, 1, -0.35]);
  var ik = solveIK(baseW, targetW, animal.neckL1, animal.neckL2, bendRefW);
  var neckEnd = vadd(ik.knee, vscale(ik.shinDir, animal.neckL2));
  out.neck = { base: baseW, knee: ik.knee, end: neckEnd,
               thighDir: ik.thighDir, shinDir: ik.shinDir };
  // head aims along the upper neck towards the target; muzzle tip ahead of it
  var fwd = vnorm(vsub(targetW, ik.knee));
  var upW = [0, 1, 0];
  var rightH = vnorm(vcross(upW, fwd));
  if (!isFinite(rightH[0])) rightH = [1, 0, 0];
  var upH = vcross(fwd, rightH);
  var muzzle = vadd(neckEnd, vscale(fwd, animal.headLen * 0.85));
  muzzle = vadd(muzzle, vscale(upH, -0.02));
  out.muzzle = muzzle;
  out.headFwd = fwd; out.headUp = upH; out.headRight = rightH;
  return out;
}

// ---------------------------------------------------------------- water effects
var rippleEvents = [];
var dripEvents = [];
(function buildSchedule() {
  var mEntry = animalState(MOTHER, 7.05).muzzle;
  rippleEvents.push({ x: mEntry[0], z: mEntry[2], t0: 7.02, amp: 1.7 });   // entry splash
  for (var k = 0; k < 7; k++) {
    var t0 = 7.15 + k * 0.44;
    var m = animalState(MOTHER, t0).muzzle;
    rippleEvents.push({ x: m[0], z: m[2], t0: t0, amp: 1.0 });
  }
  var mExit = animalState(MOTHER, 10.22).muzzle;
  rippleEvents.push({ x: mExit[0], z: mExit[2], t0: 10.24, amp: 1.35 });
  var G = 9.8;
  // drips: released while the head is rising, once the muzzle is clear of the water
  for (var d = 0; d < 8; d++) {
    var ts = 10.55 + d * 0.09 + 0.012 * Math.sin(d * 12.9898);
    var st = animalState(MOTHER, ts);
    var p0 = [st.muzzle[0], st.muzzle[1] - 0.03, st.muzzle[2]];
    var f = st.headFwd;
    var v0 = [f[0] * 0.22 + 0.02 * Math.sin(d * 78.233), 0.05,
              f[2] * 0.22 + 0.02 * Math.cos(d * 39.425)];
    var dy = p0[1] - (WATER_Y + 0.01);
    var disc = v0[1] * v0[1] + 2 * G * dy;
    var tf = (v0[1] + Math.sqrt(Math.max(disc, 0))) / G;
    var ix = p0[0] + v0[0] * tf, iz = p0[2] + v0[2] * tf;
    dripEvents.push({ p0: p0, v0: v0, t0: ts, tf: tf, ix: ix, iz: iz });
    if (Math.sqrt(ix * ix + iz * iz) < 4.1) {
      rippleEvents.push({ x: ix, z: iz, t0: ts + tf, amp: 0.5 });
    }
  }
  rippleEvents.sort(function (a, b) { return a.t0 - b.t0; });
})();

function activeRipples(t, life) {
  life = life || 2.4;
  var out = [];
  var tt = ((t % LOOP) + LOOP) % LOOP;
  for (var i = 0; i < rippleEvents.length; i++) {
    var ev = rippleEvents[i];
    for (var c = -1; c <= 1; c++) {
      var age = tt - (ev.t0 + c * LOOP);
      if (age >= 0 && age < life) { out.push({ x: ev.x, z: ev.z, age: age, amp: ev.amp }); break; }
    }
  }
  return out;
}

function activeDrips(t) {
  var tt = ((t % LOOP) + LOOP) % LOOP;
  var out = [];
  for (var i = 0; i < dripEvents.length; i++) {
    var ev = dripEvents[i];
    for (var c = -1; c <= 1; c++) {
      var dt = tt - (ev.t0 + c * LOOP);
      if (dt >= 0 && dt <= ev.tf) {
        out.push({
          pos: [ev.p0[0] + ev.v0[0] * dt,
                ev.p0[1] + ev.v0[1] * dt - 0.5 * 9.8 * dt * dt,
                ev.p0[2] + ev.v0[2] * dt],
          age: dt
        });
        break;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- export
var Core = {
  LOOP: LOOP, WATER_Y: WATER_Y,
  MOTHER: MOTHER, CALF: CALF,
  motherPath: motherPath, calfPath: calfPath,
  S_DRINK: S_DRINK, S_STUMBLE: S_STUMBLE, T_STUMBLE: T_STUMBLE, MOUND: MOUND,
  T_ARRIVE: T_ARRIVE, T_STOP_END: T_STOP_END, T_LAPS_END: T_LAPS_END,
  drinkPhase: drinkPhase, calfStumble: calfStumble, motherSExt: motherSExt, calfU: calfU,
  terrainH: terrainH, terrainNormal: terrainNormal,
  bodyPose: bodyPose, bodyPoseRaw: bodyPoseRaw, animalState: animalState,
  footTarget: footTargetRaw, gaitFoot: gaitFoot,
  solveIK: solveIK, neckTargetWorld: neckTargetWorld,
  activeRipples: activeRipples, activeDrips: activeDrips,
  rippleEvents: rippleEvents, dripEvents: dripEvents,
  pathDistAt: function (x, z) { return PD.at(x, z); },
  utils: { clamp: clamp, lerp: lerp, smoothstep: smoothstep, vadd: vadd, vsub: vsub,
           vscale: vscale, vdot: vdot, vcross: vcross, vlen: vlen, vnorm: vnorm,
           vlerp: vlerp, makeRng: makeRng, fbm: fbm, wrapAngle: wrapAngle,
           eulerToMat: eulerToMat, matApplyRot: matApplyRot }
};

if (typeof module !== 'undefined' && module.exports) module.exports = Core;
else global.GCore = Core;

})(typeof window !== 'undefined' ? window : globalThis);
