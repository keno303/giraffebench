/* Procedural giraffe & calf waterhole scene — all geometry, textures and motion in code. */
(function () {
'use strict';

if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

var T = 20.0;                 // exact loop duration (seconds)
var WATER_Y = -0.20;          // water surface height
var PI = Math.PI, TAU = 2 * PI;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function smootherstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/* Terrain                                                                     */
/* -------------------------------------------------------------------------- */
function terrainH(x, z) {
  var r = Math.hypot(x, z);
  var rolling = 0.18 * Math.sin(0.14 * x + 0.5) * Math.cos(0.12 * z - 0.3)
              + 0.085 * Math.sin(0.33 * x - 0.24 * z + 1.1)
              + 0.042 * Math.sin(0.71 * x + 0.55 * z)
              + 0.022 * Math.cos(1.15 * x - 0.9 * z);
  var basin = -0.92 * Math.exp(-(r * r) / (3.35 * 3.35));
  var rim = 0.09 * Math.exp(-Math.pow((r - 4.15) / 1.35, 2));
  var farHills = 0.55 * smoothstep(13, 28, r) * (0.5 + 0.5 * Math.sin(0.21 * x - 0.17 * z));
  return rolling + basin + rim + farHills;
}
function terrainNormal(x, z) {
  var e = 0.12;
  var dx = (terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e);
  var dz = (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e);
  return new THREE.Vector3(-dx, 1, -dz).normalize();
}

/* -------------------------------------------------------------------------- */
/* Closed path with arc-length lookup                                          */
/* -------------------------------------------------------------------------- */
/* Smooth closed elliptical loop around the waterhole; D lies on its NE edge with
   tangent pointing straight toward the water. Traversed clockwise. */
var D = { x: -4.25, z: 1.13 };
var ELL_CX = -5.69, ELL_CZ = -1.25, ELL_A = 3.60, ELL_B = 2.60;
var ELL_PHI_D = Math.atan2((D.z - ELL_CZ) / ELL_B, (D.x - ELL_CX) / ELL_A);
function ellipsePoint(phi) {
  return { x: ELL_CX + ELL_A * Math.cos(phi), z: ELL_CZ + ELL_B * Math.sin(phi) };
}
function buildPath(lateralOffset) {
  var N = 720, pts = [], s = 0, i, p;
  for (i = 0; i <= N; i++) {
    // clockwise from S (opposite D), so s=0 is S and s=L/2 is D
    var phi = ELL_PHI_D - PI - i / N * TAU;
    p = ellipsePoint(phi);
    if (i > 0) s += Math.hypot(p.x - pts[i-1].x, p.z - pts[i-1].z);
    pts.push({ x: p.x, z: p.z, s: s, phi: phi });
  }
  var L = s;
  function sample(sQuery) {
    var sq = ((sQuery % L) + L) % L;
    var lo = 0, hi = pts.length - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (pts[mid].s <= sq) lo = mid; else hi = mid;
    }
    var a = pts[lo], b = pts[hi];
    var f = (b.s - a.s) > 1e-9 ? (sq - a.s) / (b.s - a.s) : 0;
    var phi = lerp(a.phi, b.phi, f);
    // clockwise tangent
    var tx = ELL_A * Math.sin(phi), tz = -ELL_B * Math.cos(phi);
    var tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    var nx = -tz, nz = tx;
    return {
      x: lerp(a.x, b.x, f) + nx * lateralOffset,
      z: lerp(a.z, b.z, f) + nz * lateralOffset,
      tx: tx, tz: tz, nx: nx, nz: nz,
      curvature: (ELL_A * ELL_B) / Math.pow(ELL_B*ELL_B*Math.cos(phi)*Math.cos(phi) + ELL_A*ELL_A*Math.sin(phi)*Math.sin(phi), 1.5)
    };
  }
  return { sample: sample, L: L, sOut: L * 0.5, points: pts };
}
var motherPath = buildPath(0.0);
var calfPath = buildPath(-0.68);
var S = ellipsePoint(ELL_PHI_D - PI);
var D_SAMPLE = motherPath.sample(motherPath.sOut);

/* Timing: mother approaches water from t=0, drinks, then walks the rest of the loop */
var T_DRINK_START = 7.60;
var T_DRINK_END = 11.50;
var V_M = motherPath.sOut / T_DRINK_START;
var V_M_RETURN = (motherPath.L - motherPath.sOut) / (T - T_DRINK_END);
function motherS(t) {
  if (t < T_DRINK_START) return V_M * t;
  if (t < T_DRINK_END) return motherPath.sOut;
  return motherPath.sOut + V_M_RETURN * (t - T_DRINK_END);
}

/* Calf follows behind with its own pause while watching mother drink */
var CALF_GAP0 = 2.85;
var CALF_T_ARR = 9.00;
var CALF_S_STOP = motherPath.sOut - 2.45;
var CALF_V_A = (CALF_S_STOP + CALF_GAP0) / CALF_T_ARR;
var CALF_T_DEP = T_DRINK_END + 2.45 / V_M_RETURN;
var CALF_V_B = (motherPath.L - CALF_GAP0 - CALF_S_STOP) / (T - CALF_T_DEP);
function calfS(t) {
  if (t < CALF_T_ARR) return -CALF_GAP0 + CALF_V_A * t;
  if (t < CALF_T_DEP) return CALF_S_STOP;
  return CALF_S_STOP + CALF_V_B * (t - CALF_T_DEP);
}

/* -------------------------------------------------------------------------- */
/* Procedural textures (canvas)                                                */
/* -------------------------------------------------------------------------- */
var HAS_CANVAS = (typeof document !== 'undefined' && document.createElement);
function makeCanvas(w, h) {
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}
function wrapTexture(canvas, isColor) {
  var tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (isColor) tex.encoding = THREE.sRGBEncoding;
  return tex;
}
function dummyTexture() {
  var d = new THREE.DataTexture(new Uint8Array([200, 180, 145, 255]), 1, 1);
  d.needsUpdate = true; return d;
}

/* Tileable Voronoi-ish giraffe coat pattern */
function makeCoatTexture(cfg) {
  if (!HAS_CANVAS) return { map: dummyTexture(), bump: dummyTexture() };
  var size = 512, rng = mulberry32(cfg.seed);
  var c = makeCanvas(size, size), g = c.getContext('2d');
  var bc = makeCanvas(size, size), bg = bc.getContext('2d');
  g.fillStyle = cfg.bg; g.fillRect(0, 0, size, size);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, size, size);

  var grid = cfg.grid, cell = size / grid, pts = [];
  for (var iy = 0; iy < grid; iy++) {
    for (var ix = 0; ix < grid; ix++) {
      pts.push({
        x: (ix + 0.18 + rng() * 0.64) * cell,
        y: (iy + 0.18 + rng() * 0.64) * cell,
        r: cell * (cfg.radiusMin + rng() * (cfg.radiusMax - cfg.radiusMin)),
        n: cfg.angular ? (7 + Math.floor(rng() * 5)) : (11 + Math.floor(rng() * 5)),
        tone: rng(),
        rot: rng() * TAU
      });
    }
  }
  function drawPatch(p, ox, oy) {
    var cx = p.x + ox, cy = p.y + oy;
    var verts = [];
    for (var k = 0; k < p.n; k++) {
      var a = p.rot + k / p.n * TAU;
      var rr = p.r * (cfg.angular ? (0.82 + rng() * 0.36) : (0.88 + rng() * 0.24));
      verts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr * cfg.aspect });
    }
    g.beginPath(); bg.beginPath();
    for (var k2 = 0; k2 <= verts.length; k2++) {
      var v0 = verts[k2 % verts.length], v1 = verts[(k2 + 1) % verts.length];
      var mx = (v0.x + v1.x) * 0.5, my = (v0.y + v1.y) * 0.5;
      if (k2 === 0) { g.moveTo(v0.x, v0.y); bg.moveTo(v0.x, v0.y); }
      if (cfg.angular) {
        g.lineTo(v1.x, v1.y); bg.lineTo(v1.x, v1.y);
      } else {
        g.quadraticCurveTo(v0.x, v0.y, mx, my);
        bg.quadraticCurveTo(v0.x, v0.y, mx, my);
      }
    }
    g.closePath(); bg.closePath();
    var col = cfg.colors[Math.floor(p.tone * cfg.colors.length) % cfg.colors.length];
    var grad = g.createRadialGradient(cx - p.r * 0.2, cy - p.r * 0.2, p.r * 0.1, cx, cy, p.r * 1.15);
    grad.addColorStop(0, col[1]); grad.addColorStop(0.75, col[0]); grad.addColorStop(1, col[2]);
    g.fillStyle = grad; g.fill();
    g.strokeStyle = cfg.edge; g.lineWidth = cfg.edgeWidth; g.stroke();
    bg.fillStyle = '#a0a0a0'; bg.fill();
    bg.strokeStyle = '#6a6a6a'; bg.lineWidth = cfg.edgeWidth; bg.stroke();
  }
  for (var j = 0; j < pts.length; j++) {
    for (var oy = -size; oy <= size; oy += size)
      for (var ox = -size; ox <= size; ox += size)
        drawPatch(pts[j], ox, oy);
  }
  // fine hair grain
  for (var n = 0; n < 7000; n++) {
    var x = rng() * size, y = rng() * size;
    g.fillStyle = rng() > 0.5 ? 'rgba(255,248,225,0.06)' : 'rgba(60,35,15,0.05)';
    g.fillRect(x, y, 1 + rng() * 2, 1);
    bg.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    bg.fillRect(x, y, 1 + rng() * 2, 1);
  }
  return { map: wrapTexture(c, true), bump: wrapTexture(bc, false) };
}

/* lower-leg cream with sparse small spots (or calf speckles) */
function makeSockTexture(cfg) {
  if (!HAS_CANVAS) return dummyTexture();
  var size = 256, rng = mulberry32(cfg.seed), c = makeCanvas(size, size), g = c.getContext('2d');
  g.fillStyle = cfg.bg; g.fillRect(0, 0, size, size);
  for (var i = 0; i < cfg.count; i++) {
    var x = rng() * size, y = rng() * size * 0.85;
    var r = cfg.spotMin + rng() * (cfg.spotMax - cfg.spotMin);
    var fade = 1 - smoothstep(0.25, 0.85, y / size);
    g.globalAlpha = cfg.alpha * fade;
    g.fillStyle = cfg.spot;
    g.beginPath(); g.ellipse(x, y, r, r * (0.7 + rng() * 0.5), rng() * PI, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  for (var n = 0; n < 1800; n++) {
    g.fillStyle = rng() > 0.5 ? 'rgba(255,250,235,0.08)' : 'rgba(90,65,40,0.05)';
    g.fillRect(rng() * size, rng() * size, 1.5, 1);
  }
  return wrapTexture(c, true);
}

function makeGroundTexture() {
  if (!HAS_CANVAS) return { map: dummyTexture(), bump: dummyTexture() };
  var size = 512, rng = mulberry32(7712);
  var c = makeCanvas(size, size), g = c.getContext('2d');
  var bc = makeCanvas(size, size), bg = bc.getContext('2d');
  g.fillStyle = '#b59a6e'; g.fillRect(0, 0, size, size);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, size, size);
  for (var i = 0; i < 2400; i++) {
    var x = rng() * size, y = rng() * size, r = 2 + rng() * 18;
    var col = ['#a98b60', '#c2a87a', '#9b8058', '#bfae82', '#8f7550'][Math.floor(rng() * 5)];
    g.globalAlpha = 0.10 + rng() * 0.18;
    g.fillStyle = col;
    g.beginPath(); g.ellipse(x, y, r, r * (0.4 + rng() * 0.7), rng() * PI, 0, TAU); g.fill();
    bg.fillStyle = rng() > 0.5 ? '#9a9a9a' : '#686868';
    bg.beginPath(); bg.ellipse(x, y, r * 0.7, r * 0.4, rng() * PI, 0, TAU); bg.fill();
  }
  for (var n = 0; n < 14000; n++) {
    var px = rng() * size, py = rng() * size;
    g.fillStyle = rng() > 0.45 ? 'rgba(240,222,175,0.14)' : 'rgba(65,48,28,0.14)';
    g.fillRect(px, py, 1 + rng() * 2, 1 + rng() * 2);
  }
  g.globalAlpha = 1;
  return { map: wrapTexture(c, true), bump: wrapTexture(bc, false) };
}

/* -------------------------------------------------------------------------- */
/* Sculpted geometry helpers                                                   */
/* -------------------------------------------------------------------------- */
function keyframeEval(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (var i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      var f = smoothstep(keys[i-1][0], keys[i][0], t);
      return lerp(keys[i-1][1], keys[i][1], f);
    }
  }
  return keys[keys.length - 1][1];
}
function makeTorsoGeometry(cfg) {
  var zs = 36, rs = 26, tile = cfg.tile;
  var pos = [], uv = [], col = [], idx = [];
  var zMin = cfg.zMin, zMax = cfg.zMax;
  var midR = (keyframeEval(cfg.rx, (zMin + zMax) * 0.5) + keyframeEval(cfg.ry, (zMin + zMax) * 0.5));
  var tilesAround = Math.max(2, Math.round(TAU * midR / tile));
  for (var i = 0; i <= zs; i++) {
    var f = i / zs, z = lerp(zMin, zMax, f);
    var top = keyframeEval(cfg.top, z), bot = keyframeEval(cfg.bot, z);
    var cy = (top + bot) * 0.5, ry = (top - bot) * 0.5;
    var rx = keyframeEval(cfg.rx, z);
    // round off the ends
    var endTaper = Math.pow(Math.sin(PI * clamp(f * 0.94 + 0.03, 0, 1)), 0.28);
    rx *= endTaper; ry *= endTaper;
    for (var j = 0; j <= rs; j++) {
      var a = j / rs * TAU, ca = Math.cos(a), sa = Math.sin(a);
      var ex = 2 / 2.25;
      var x = rx * Math.sign(ca) * Math.pow(Math.abs(ca), ex);
      var y = cy + ry * Math.sign(sa) * Math.pow(Math.abs(sa), ex);
      // slight dorsal ridge and belly tuck
      if (sa > 0.65) y += 0.025 * cfg.scale * (sa - 0.65) / 0.35;
      pos.push(x, y, z);
      uv.push(j / rs * tilesAround, z / tile);
      var belly = smoothstep(-0.35, -0.9, sa);
      var shade = 1.0 - belly * 0.13 + (sa > 0.7 ? -0.05 : 0);
      col.push(shade, shade * 0.99, shade * 0.96);
    }
  }
  for (var i2 = 0; i2 < zs; i2++) {
    for (var j2 = 0; j2 < rs; j2++) {
      var A = i2 * (rs + 1) + j2, B = A + rs + 1;
      idx.push(A, A + 1, B, A + 1, B + 1, B);
    }
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/* A rounded, tapered limb/neck segment from y=0 down to y=-len */
function makeSegmentGeometry(rTop, rBot, len, cfg) {
  cfg = cfg || {};
  var rs = cfg.rs || 14, hs = cfg.hs || 8, tile = cfg.tile || 1.0;
  var wx = cfg.wx || 1.0, wz = cfg.wz || 1.0;
  var bulge = cfg.bulge || 0, cap = cfg.cap !== false;
  var pos = [], uv = [], idx = [];
  var rAvg = (rTop + rBot) * 0.5 * (wx + wz) * 0.5;
  var tilesAround = Math.max(1, Math.round(TAU * rAvg / tile));
  var rows = hs + (cap ? 2 : 0);
  for (var i = 0; i <= rows; i++) {
    var t, r;
    if (cap && i === 0) { t = -0.05; r = rTop * 0.90; }
    else if (cap && i === rows) { t = 1.05; r = rBot * 0.90; }
    else {
      t = cap ? (i - 1) / hs : i / hs;
      var u = clamp(t, 0, 1);
      r = lerp(rTop, rBot, u) * (1 + bulge * Math.sin(PI * u));
      if (t < 0) r = rTop * (0.90 + 0.10 * (1 + t / 0.05));
      if (t > 1) r = rBot * (0.90 + 0.10 * (1 - (t - 1) / 0.05));
    }
    var y = -t * len;
    for (var j = 0; j <= rs; j++) {
      var a = j / rs * TAU;
      pos.push(r * wx * Math.cos(a), y, r * wz * Math.sin(a));
      uv.push(j / rs * tilesAround, (cfg.vOffset || 0) + t * len / tile);
    }
  }
  for (var i2 = 0; i2 < rows; i2++) {
    for (var j2 = 0; j2 < rs; j2++) {
      var A = i2 * (rs + 1) + j2, B = A + rs + 1;
      idx.push(A, A + 1, B, A + 1, B + 1, B);
    }
  }
  var geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeHoofGeometry(w, h, l) {
  var geo = new THREE.CylinderGeometry(w * 0.72, w, h, 10, 1);
  geo.scale(1, 1, l / w);
  geo.translate(0, -h * 0.5, l * 0.14);
  return geo;
}

function makeEarGeometry(len, wid) {
  var geo = new THREE.SphereGeometry(1, 10, 8);
  geo.scale(wid, len * 0.5, 0.025);
  geo.translate(0, len * 0.5, 0);
  return geo;
}

/* -------------------------------------------------------------------------- */
/* Leg IK (2D sagittal CCD, exact planted foot targets)                        */
/* -------------------------------------------------------------------------- */
function solveChainIK(rootZ, rootY, targetZ, targetY, lengths, rest, limits) {
  var n = lengths.length, i, k, s;
  var fold = n === 3 ? [0.92, -1.05, 0.20] : [0.95, -1.05, 0.55, 0.0];
  var starts = [rest.slice()];
  for (var w = 0; w < 2; w++) {
    var st = [];
    for (i = 0; i < n; i++) {
      var v = w === 0 ? lerp(rest[i], fold[i], 0.55) : fold[i];
      st.push(clamp(v, limits[i][0], limits[i][1]));
    }
    starts.push(st);
  }
  var bestErr = 1e9, best = starts[0];
  for (s = 0; s < starts.length; s++) {
    var a = starts[s].slice();
    for (k = 0; k < 38; k++) {
      var z = rootZ, y = rootY;
      for (i = 0; i < n; i++) {
        z += lengths[i] * Math.sin(a[i]);
        y -= lengths[i] * Math.cos(a[i]);
      }
      var err = Math.hypot(z - targetZ, y - targetY);
      if (err < bestErr) { bestErr = err; best = a.slice(); }
      if (err < 0.002) break;
      for (i = n - 1; i >= 0; i--) {
        var jz = rootZ, jy = rootY;
        for (var m = 0; m < i; m++) { jz += lengths[m] * Math.sin(a[m]); jy -= lengths[m] * Math.cos(a[m]); }
        var ez = jz, ey = jy;
        for (var m2 = i; m2 < n; m2++) { ez += lengths[m2] * Math.sin(a[m2]); ey -= lengths[m2] * Math.cos(a[m2]); }
        var angE = Math.atan2(ez - jz, -(ey - jy));
        var angT = Math.atan2(targetZ - jz, -(targetY - jy));
        var delta = angT - angE;
        while (delta > PI) delta -= TAU;
        while (delta < -PI) delta += TAU;
        a[i] = clamp(a[i] + delta, limits[i][0], limits[i][1]);
      }
    }
  }
  return best;
}

/* Smooth constant-curvature neck solve for drinking: two parameters (base pitch,
   total bend) produce a graceful arc with the muzzle at the water surface. */
function solveSmoothNeck(rootZ, rootY, targetZ, targetY, lengths) {
  var nNeck = lengths.length - 1;
  function anglesFor(a0, bend) {
    var out = [];
    for (var i = 0; i < nNeck; i++) out.push(a0 + bend * i / (nNeck - 1));
    var headRel = clamp(0.30 + bend * 0.18, 0.15, 0.95);
    out.push(out[nNeck - 1] + headRel);
    return out;
  }
  function cost(a0, bend) {
    var a = anglesFor(a0, bend), z = rootZ, y = rootY;
    for (var i = 0; i < lengths.length; i++) {
      z += lengths[i] * Math.sin(a[i]);
      y += lengths[i] * Math.cos(a[i]);
    }
    var e = Math.hypot(z - targetZ, y - targetY);
    return e * e + 0.0004 * (bend * bend + a0 * a0);
  }
  var bestA = 0.3, bestB = 1.0, bestC = 1e9;
  var aLo = 0.20, aHi = 2.65, bLo = -0.35, bHi = 2.10;
  for (var pass = 0; pass < 3; pass++) {
    var steps = pass === 0 ? 18 : 12;
    bestC = 1e9;
    for (var ia = 0; ia <= steps; ia++) {
      var aa = lerp(aLo, aHi, ia / steps);
      for (var ib = 0; ib <= steps; ib++) {
        var bb = lerp(bLo, bHi, ib / steps);
        var c = cost(aa, bb);
        if (c < bestC) { bestC = c; bestA = aa; bestB = bb; }
      }
    }
    var da = (aHi - aLo) / steps, db = (bHi - bLo) / steps;
    aLo = bestA - da; aHi = bestA + da;
    bLo = bestB - db; bHi = bestB + db;
  }
  return anglesFor(bestA, bestB);
}

/* Relative-angle CCD: q[0] is base pitch, q[i>0] is bend relative to previous link.
   This keeps the neck curvature smooth and allows a deep drinking arc. */
function solveNeckIK(rootZ, rootY, targetZ, targetY, lengths, rest, limits) {
  var n = lengths.length, q = rest.slice(), i, k;
  function absolutes(arr) {
    var out = [], acc = 0;
    for (var j = 0; j < n; j++) { acc += arr[j]; out.push(acc); }
    return out;
  }
  var bestErr = 1e9, best = q.slice();
  for (k = 0; k < 36; k++) {
    var a = absolutes(q), z = rootZ, y = rootY;
    for (i = 0; i < n; i++) { z += lengths[i] * Math.sin(a[i]); y += lengths[i] * Math.cos(a[i]); }
    var err = Math.hypot(z - targetZ, y - targetY);
    if (err < bestErr) { bestErr = err; best = q.slice(); }
    if (err < 0.002) break;
    for (i = n - 1; i >= 0; i--) {
      var jz = rootZ, jy = rootY;
      for (var m = 0; m < i; m++) { jz += lengths[m] * Math.sin(a[m]); jy += lengths[m] * Math.cos(a[m]); }
      var ez = jz, ey = jy;
      for (var m2 = i; m2 < n; m2++) { ez += lengths[m2] * Math.sin(a[m2]); ey += lengths[m2] * Math.cos(a[m2]); }
      var angE = Math.atan2(ez - jz, ey - jy);
      var angT = Math.atan2(targetZ - jz, targetY - jy);
      var delta = angT - angE;
      while (delta > PI) delta -= TAU;
      while (delta < -PI) delta += TAU;
      q[i] = clamp(q[i] + delta, limits[i][0], limits[i][1]);
      a = absolutes(q);
    }
  }
  return absolutes(best);
}

/* -------------------------------------------------------------------------- */
/* Animal construction                                                        */
/* -------------------------------------------------------------------------- */
var coatMother = makeCoatTexture({
  seed: 31415, bg: '#f0e2c4', grid: 4, radiusMin: 0.36, radiusMax: 0.46,
  angular: true, aspect: 1.0, edge: '#e6d3ad', edgeWidth: 3,
  colors: [['#763a15', '#8b4a1f', '#5a2b0e'], ['#88451a', '#9c5524', '#673212'], ['#6a3312', '#80411a', '#4f240c']]
});
var coatCalf = makeCoatTexture({
  seed: 92731, bg: '#f4e6cb', grid: 5, radiusMin: 0.28, radiusMax: 0.38,
  angular: false, aspect: 0.92, edge: '#ebd9b8', edgeWidth: 2,
  colors: [['#b68148', '#c79357', '#976635'], ['#a9753e', '#bc874e', '#8b5d2e'], ['#c08b52', '#d09d63', '#a06c39']]
});
var sockMother = makeSockTexture({ seed: 501, bg: '#efe2c6', count: 55, spotMin: 3, spotMax: 9, alpha: 0.8, spot: '#8a4e20' });
var sockCalf = makeSockTexture({ seed: 502, bg: '#f1e4ca', count: 120, spotMin: 3, spotMax: 8, alpha: 0.65, spot: '#b5824a' });

function makeAnimal(cfg) {
  var tile = cfg.tile;
  var coatMat = new THREE.MeshStandardMaterial({
    map: coatMother === cfg.coat ? coatMother.map : coatCalf.map,
    bumpMap: coatMother === cfg.coat ? coatMother.bump : coatCalf.bump,
    bumpScale: 0.018, roughness: 0.88, metalness: 0.0,
    vertexColors: true, color: 0xffffff
  });
  var plainCoatMat = coatMat.clone(); plainCoatMat.vertexColors = false;
  var sockMat = new THREE.MeshStandardMaterial({ map: cfg.sock, roughness: 0.9 });
  var skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.82 });
  var creamMat = new THREE.MeshStandardMaterial({ color: cfg.creamColor, roughness: 0.9 });
  var darkMat = new THREE.MeshStandardMaterial({ color: 0x2b1c12, roughness: 0.85 });
  var hoofMat = new THREE.MeshStandardMaterial({ color: 0x2e2a25, roughness: 0.62, metalness: 0.05 });
  var eyeMat = new THREE.MeshStandardMaterial({ color: 0x140d08, roughness: 0.12, metalness: 0.05 });
  var earInnerMat = new THREE.MeshStandardMaterial({ color: 0xb88776, roughness: 0.85 });

  var root = new THREE.Group();
  var body = new THREE.Group();
  root.add(body);

  function mesh(geo, mat, parent) {
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  // Torso
  var torso = mesh(makeTorsoGeometry(cfg.torso), coatMat, body);

  // Shoulder / haunch muscle bulges
  var shoulderGeo = new THREE.SphereGeometry(1, 14, 10);
  [-1, 1].forEach(function (sgn) {
    var sh = mesh(shoulderGeo, plainCoatMat, body);
    sh.scale.set(cfg.shoulderBulge[0], cfg.shoulderBulge[1], cfg.shoulderBulge[2]);
    sh.position.set(sgn * cfg.legXFront * 0.72, cfg.shoulderY - 0.16, cfg.torsoZFront);
    var hp = mesh(shoulderGeo, plainCoatMat, body);
    hp.scale.set(cfg.hipBulge[0], cfg.hipBulge[1], cfg.hipBulge[2]);
    hp.position.set(sgn * cfg.legXBack * 0.72, cfg.hipY - 0.16, cfg.torsoZBack);
  });

  // Legs
  var legs = [];
  cfg.legDefs.forEach(function (ld) {
    var leg = {
      name: ld.name, isFront: ld.isFront, side: ld.side,
      attach: new THREE.Vector3(ld.x, ld.y, ld.z),
      lengths: ld.lengths, rest: ld.rest, limits: ld.limits,
      hoofH: cfg.hoofH, segMeshes: [], jointMeshes: [],
      hoofGroup: new THREE.Group()
    };
    var n = ld.lengths.length;
    for (var i = 0; i < n; i++) {
      var rTop = ld.radii[i], rBot = ld.radii[i + 1];
      var useSock = (i >= ld.sockStart);
      var mat = useSock ? sockMat : plainCoatMat;
      var geo = makeSegmentGeometry(rTop, rBot, ld.lengths[i] * 1.07, {
        tile: tile, wx: ld.wx, wz: ld.wz, bulge: i === 0 ? 0.18 : 0.05,
        vOffset: i * 0.37
      });
      leg.segMeshes.push(mesh(geo, mat, body));
      var jm = mesh(new THREE.SphereGeometry(rBot * 0.96, 10, 8), useSock ? sockMat : plainCoatMat, body);
      jm.scale.set(ld.wx, 0.95, ld.wz);
      leg.jointMeshes.push(jm);
    }
    var hoof = mesh(makeHoofGeometry(cfg.hoofW, cfg.hoofH, cfg.hoofL), hoofMat, leg.hoofGroup);
    // cloven cleft hint
    var cleft = mesh(new THREE.BoxGeometry(cfg.hoofW * 0.08, cfg.hoofH * 0.7, cfg.hoofL * 0.85), darkMat, leg.hoofGroup);
    cleft.position.set(0, -cfg.hoofH * 0.55, cfg.hoofL * 0.18);
    body.add(leg.hoofGroup);
    legs.push(leg);
  });

  // Neck chain
  var neck = {
    base: new THREE.Vector3(0, cfg.neckBaseY, cfg.neckBaseZ),
    lengths: cfg.neckLengths,
    segMeshes: [], maneMeshes: []
  };
  for (var ni = 0; ni < neck.lengths.length; ni++) {
    var f = ni / (neck.lengths.length - 1);
    var r0 = lerp(cfg.neckR0, cfg.neckR1, f);
    var r1 = lerp(cfg.neckR0, cfg.neckR1, (ni + 1) / neck.lengths.length);
    var segGeo = makeSegmentGeometry(r0, r1, neck.lengths[ni] * 1.16, {
      tile: tile, wx: 0.92, wz: 1.12, bulge: 0.03, vOffset: ni * 0.43
    });
    var sm = mesh(segGeo, plainCoatMat, body);
    // orient segment along +Y (from base upward), so flip geometry
    sm.rotation.z = PI;
    neck.segMeshes.push(sm);
    // 2 mane tufts per segment on dorsal (-Z) side
    for (var mt = 0; mt < 2; mt++) {
      var tuft = mesh(new THREE.ConeGeometry(cfg.maneW * (0.8 + 0.3 * rngMane(ni, mt)), cfg.maneH * (0.8 + 0.4 * rngMane(ni + 7, mt)), 5), darkMat, body);
      neck.maneMeshes.push({ mesh: tuft, seg: ni, frac: (mt + 0.5) / 2 });
    }
  }
  function rngMane(a, b) { var x = Math.sin(a * 12.9898 + b * 78.233 + cfg.seed) * 43758.5453; return x - Math.floor(x); }

  // Head group
  var head = new THREE.Group();
  body.add(head);
  var hs = cfg.headScale;
  var cranium = mesh(new THREE.SphereGeometry(1, 14, 12), plainCoatMat, head);
  cranium.scale.set(0.135 * hs, 0.135 * hs, 0.20 * hs);
  cranium.position.set(0, 0, 0.16 * hs);
  var face = mesh(makeSegmentGeometry(0.125 * hs, 0.082 * hs, 0.40 * hs, { tile: tile, wx: 0.95, wz: 0.95, vOffset: 0.2 }), plainCoatMat, head);
  face.rotation.x = -PI / 2;
  face.position.set(0, -0.005 * hs, 0.26 * hs);
  var muzzle = mesh(new THREE.SphereGeometry(1, 12, 10), creamMat, head);
  muzzle.scale.set(0.082 * hs, 0.068 * hs, 0.105 * hs);
  muzzle.position.set(0, -0.025 * hs, 0.60 * hs);
  // nostrils
  [-1, 1].forEach(function (s) {
    var nos = mesh(new THREE.SphereGeometry(0.017 * hs, 8, 6), darkMat, head);
    nos.scale.set(0.6, 1.1, 1.4);
    nos.position.set(s * 0.052 * hs, 0.005 * hs, 0.655 * hs);
    // eye + eyelids + lashes
    var eye = mesh(new THREE.SphereGeometry(0.043 * hs, 12, 10), eyeMat, head);
    eye.position.set(s * 0.129 * hs, 0.045 * hs, 0.175 * hs);
    var lid = mesh(new THREE.TorusGeometry(0.041 * hs, 0.010 * hs, 6, 12), skinMat, head);
    lid.position.copy(eye.position); lid.rotation.y = s * PI * 0.5;
    for (var el = 0; el < 4; el++) {
      var lash = mesh(new THREE.ConeGeometry(0.0045 * hs, 0.030 * hs, 4), darkMat, head);
      lash.position.set(s * (0.145 + el * 0.002) * hs, (0.075 - el * 0.008) * hs, (0.15 + el * 0.015) * hs);
      lash.rotation.z = -s * (0.5 + el * 0.12);
    }
    // ear
    var ear = mesh(makeEarGeometry(cfg.earL * hs, cfg.earW * hs), skinMat, head);
    ear.position.set(s * 0.115 * hs, 0.115 * hs, 0.03 * hs);
    ear.rotation.z = -s * 1.05;
    ear.rotation.y = s * 0.45;
    var earIn = mesh(makeEarGeometry(cfg.earL * hs * 0.76, cfg.earW * hs * 0.62), earInnerMat, head);
    earIn.position.copy(ear.position); earIn.rotation.copy(ear.rotation);
    // ossicone
    var oss = mesh(makeSegmentGeometry(cfg.ossR * hs, cfg.ossR * 0.68 * hs, cfg.ossL * hs, { tile: tile, wx: 1, wz: 1 }), skinMat, head);
    oss.rotation.z = PI;
    oss.position.set(s * 0.075 * hs, 0.125 * hs, 0.065 * hs);
    oss.rotation.x = -0.12;
    var tuft = mesh(new THREE.SphereGeometry(cfg.ossR * hs * 0.92, 8, 6), darkMat, head);
    tuft.scale.set(1, 1.25, 1);
    tuft.position.set(s * 0.075 * hs, 0.125 * hs + cfg.ossL * hs, 0.052 * hs);
  });
  // jaw
  var jaw = new THREE.Group();
  jaw.position.set(0, -0.055 * hs, 0.20 * hs);
  head.add(jaw);
  var jawMesh = mesh(new THREE.SphereGeometry(1, 10, 8), creamMat, jaw);
  jawMesh.scale.set(0.075 * hs, 0.042 * hs, 0.21 * hs);
  jawMesh.position.set(0, -0.015 * hs, 0.17 * hs);

  // Tail
  var tail = [];
  for (var ti = 0; ti < 3; ti++) {
    var tr = lerp(cfg.tailR, cfg.tailR * 0.5, ti / 2);
    var tm = mesh(makeSegmentGeometry(tr, tr * 0.85, cfg.tailLens[ti], { tile: tile, wx: 1, wz: 1 }), ti === 0 ? plainCoatMat : darkMat, body);
    tail.push(tm);
  }
  var tailTuft = mesh(new THREE.SphereGeometry(cfg.tailTuft, 10, 8), darkMat, body);
  tailTuft.scale.set(0.65, 2.0, 0.65);

  return {
    cfg: cfg, root: root, body: body, legs: legs, neck: neck, head: head, jaw: jaw,
    tail: tail, tailTuft: tailTuft, skinMat: skinMat,
    muzzleLocal: new THREE.Vector3(0, -0.025 * hs, 0.66 * hs),
    headBaseLocal: new THREE.Vector3(0, 0, 0)
  };
}

/* -------------------------------------------------------------------------- */
/* Animal configurations: distinctly different adult / calf proportions        */
/* -------------------------------------------------------------------------- */
var motherCfg = {
  seed: 11, coat: coatMother, sock: sockMother, sideLean: 0.22,
  tile: 1.10, skinColor: 0xb08c62, creamColor: 0xe6d6b4,
  shoulderY: 2.20, hipY: 2.16,
  torsoZFront: 0.72, torsoZBack: -0.78,
  legXFront: 0.38, legXBack: 0.40,
  shoulderBulge: [0.14, 0.22, 0.24], hipBulge: [0.15, 0.22, 0.24],
  hoofH: 0.15, hoofW: 0.17, hoofL: 0.21,
  torso: {
    tile: 1.10, scale: 1.0, zMin: -1.22, zMax: 1.20,
    top: [[-1.22, 2.12], [-0.85, 2.20], [-0.30, 2.28], [0.30, 2.40], [0.65, 2.46], [1.20, 2.34]],
    bot: [[-1.22, 1.72], [-0.80, 1.64], [-0.10, 1.54], [0.55, 1.55], [1.20, 1.68]],
    rx:  [[-1.22, 0.24], [-0.80, 0.46], [-0.20, 0.44], [0.45, 0.49], [0.90, 0.44], [1.20, 0.24]],
    ry:  [[-1.22, 0.22], [-0.80, 0.30], [-0.10, 0.38], [0.60, 0.44], [1.20, 0.32]]
  },
  legDefs: [
    { name:'FL', isFront:true, side:-1, x:-0.38, y:2.20, z:0.72,
      lengths:[1.18, 0.96, 0.16], radii:[0.175, 0.115, 0.078, 0.068], sockStart:1,
      rest:[0.05, -0.02, 0.0], limits:[[-0.58, 0.92], [-1.38, 0.62], [-0.60, 0.60]], wx:1.0, wz:1.08 },
    { name:'FR', isFront:true, side:1, x:0.38, y:2.20, z:0.72,
      lengths:[1.18, 0.96, 0.16], radii:[0.175, 0.115, 0.078, 0.068], sockStart:1,
      rest:[0.05, -0.02, 0.0], limits:[[-0.58, 0.92], [-1.38, 0.62], [-0.60, 0.60]], wx:1.0, wz:1.08 },
    { name:'HL', isFront:false, side:-1, x:-0.40, y:2.16, z:-0.78,
      lengths:[0.84, 0.86, 0.46, 0.16], radii:[0.195, 0.135, 0.095, 0.072, 0.065], sockStart:2,
      rest:[0.40, -0.52, 0.16, 0.0], limits:[[-0.42, 1.18], [-1.48, 0.10], [-0.75, 0.88], [-0.60, 0.60]], wx:1.0, wz:1.08 },
    { name:'HR', isFront:false, side:1, x:0.40, y:2.16, z:-0.78,
      lengths:[0.84, 0.86, 0.46, 0.16], radii:[0.195, 0.135, 0.095, 0.072, 0.065], sockStart:2,
      rest:[0.40, -0.52, 0.16, 0.0], limits:[[-0.42, 1.18], [-1.48, 0.10], [-0.75, 0.88], [-0.60, 0.60]], wx:1.0, wz:1.08 }
  ],
  neckBaseY: 2.34, neckBaseZ: 0.86,
  neckLengths: [0.245, 0.245, 0.245, 0.245, 0.245, 0.245, 0.245, 0.245],
  neckR0: 0.31, neckR1: 0.145, maneW: 0.050, maneH: 0.175,
  headScale: 1.12, earL: 0.30, earW: 0.11, ossR: 0.046, ossL: 0.26,
  tailR: 0.055, tailLens: [0.48, 0.42, 0.30], tailTuft: 0.075
};

var calfCfg = {
  seed: 29, coat: coatCalf, sock: sockCalf, sideLean: 0.22,
  tile: 0.66, skinColor: 0xc09c74, creamColor: 0xf0e2c6,
  shoulderY: 1.32, hipY: 1.30,
  torsoZFront: 0.46, torsoZBack: -0.48,
  legXFront: 0.235, legXBack: 0.245,
  shoulderBulge: [0.09, 0.13, 0.14], hipBulge: [0.09, 0.13, 0.14],
  hoofH: 0.105, hoofW: 0.115, hoofL: 0.145,
  torso: {
    tile: 0.66, scale: 0.62, zMin: -0.72, zMax: 0.70,
    top: [[-0.72, 1.36], [-0.48, 1.42], [0.00, 1.44], [0.38, 1.48], [0.70, 1.40]],
    bot: [[-0.72, 1.04], [-0.40, 0.98], [0.10, 0.95], [0.50, 0.98], [0.70, 1.06]],
    rx:  [[-0.72, 0.16], [-0.42, 0.29], [0.00, 0.28], [0.38, 0.30], [0.70, 0.17]],
    ry:  [[-0.72, 0.16], [-0.42, 0.22], [0.00, 0.245], [0.40, 0.25], [0.70, 0.17]]
  },
  legDefs: [
    { name:'FL', isFront:true, side:-1, x:-0.235, y:1.32, z:0.46,
      lengths:[0.71, 0.55, 0.14], radii:[0.105, 0.072, 0.052, 0.045], sockStart:1,
      rest:[0.06, -0.03, 0.0], limits:[[-0.62, 0.96], [-1.45, 0.62], [-0.65, 0.65]], wx:1.0, wz:1.05 },
    { name:'FR', isFront:true, side:1, x:0.235, y:1.32, z:0.46,
      lengths:[0.71, 0.55, 0.14], radii:[0.105, 0.072, 0.052, 0.045], sockStart:1,
      rest:[0.06, -0.03, 0.0], limits:[[-0.62, 0.96], [-1.45, 0.62], [-0.65, 0.65]], wx:1.0, wz:1.05 },
    { name:'HL', isFront:false, side:-1, x:-0.245, y:1.30, z:-0.48,
      lengths:[0.50, 0.52, 0.28, 0.14], radii:[0.12, 0.082, 0.060, 0.047, 0.042], sockStart:2,
      rest:[0.42, -0.54, 0.16, 0.0], limits:[[-0.48, 1.22], [-1.50, 0.10], [-0.80, 0.92], [-0.65, 0.65]], wx:1.0, wz:1.05 },
    { name:'HR', isFront:false, side:1, x:0.245, y:1.30, z:-0.48,
      lengths:[0.50, 0.52, 0.28, 0.14], radii:[0.12, 0.082, 0.060, 0.047, 0.042], sockStart:2,
      rest:[0.42, -0.54, 0.16, 0.0], limits:[[-0.48, 1.22], [-1.50, 0.10], [-0.80, 0.92], [-0.65, 0.65]], wx:1.0, wz:1.05 }
  ],
  neckBaseY: 1.42, neckBaseZ: 0.52,
  neckLengths: [0.13, 0.13, 0.13, 0.13, 0.13, 0.13],
  neckR0: 0.175, neckR1: 0.10, maneW: 0.032, maneH: 0.085,
  headScale: 0.80, earL: 0.25, earW: 0.10, ossR: 0.033, ossL: 0.095,
  tailR: 0.035, tailLens: [0.28, 0.25, 0.18], tailTuft: 0.048
};

/* -------------------------------------------------------------------------- */
/* Gait planner (analytic, exact stance locks, periodic)                       */
/* -------------------------------------------------------------------------- */
function buildGait(animal, path, sOfT, cfg) {
  // Curvature-adaptive step phase: shorter steps on tight bends, exact integer
  // number of cycles per loop so stance/swing is seamless at t=0 / t=T.
  var L = path.L, M = 480, table = new Float64Array(M + 1), acc = 0, i;
  for (i = 1; i <= M; i++) {
    var dMid = (i - 0.5) / M * L;
    var curv = path.sample(dMid).curvature;
    var localStride = clamp(cfg.desiredStride * (1 - 0.95 * Math.min(curv, 0.85)), cfg.minStride, cfg.desiredStride);
    acc += (L / M) / localStride;
    table[i] = acc;
  }
  var N = Math.max(6, Math.round(acc));
  for (i = 0; i <= M; i++) table[i] *= N / acc;
  function phaseOf(d) {
    var x = (((d % L) + L) % L) / L * M;
    var lo = Math.min(M - 1, Math.floor(x)), f = x - lo;
    return lerp(table[lo], table[lo + 1], f);
  }
  function dOfPhase(q) {
    var qq = ((q % N) + N) % N;
    var lo = 0, hi = M;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (table[mid] <= qq) lo = mid; else hi = mid;
    }
    var f = (table[hi] - table[lo]) > 1e-9 ? (qq - table[lo]) / (table[hi] - table[lo]) : 0;
    return (lo + f) / M * L;
  }
  var duty = 0.67;
  var phases = { FL: 0.0, HR: 0.0, FR: 0.5, HL: 0.5 };
  var stepH = cfg.stepHeight;
  var frontSpread = cfg.frontSpread;
  var anchorZ = { FL: cfg.legZFront, FR: cfg.legZFront, HL: cfg.legZBack, HR: cfg.legZBack };

  function footPos(leg, d) {
    var ph = phases[leg.name];
    var q = phaseOf(d) + ph;
    var k = Math.floor(q), f = q - k;
    function plant(idx) {
      var dk = dOfPhase(idx - ph);
      var dMid = dOfPhase(idx - ph + duty * 0.5);
      var sp = path.sample(dMid);
      // local +X of the animal corresponds to the right normal of the tangent
      var rx = sp.tz, rz = -sp.tx;
      var x = sp.x + rx * leg.attach.x + sp.tx * anchorZ[leg.name];
      var z = sp.z + rz * leg.attach.x + sp.tz * anchorZ[leg.name];
      // deliberate drinking stance step for mother's front legs: splay forward + out
      if (frontSpread > 0 && leg.isFront) {
        var dd = Math.abs(dMid - path.sOut);
        dd = Math.min(dd, L - dd);
        var w = Math.exp(-Math.pow(dd / 0.85, 2));
        x += sp.tx * frontSpread * w + rx * leg.side * frontSpread * 0.45 * w;
        z += sp.tz * frontSpread * w + rz * leg.side * frontSpread * 0.45 * w;
      }
      return { x: x, z: z, y: terrainH(x, z) + 0.004, dPlant: dk };
    }
    var a = plant(k), b = plant(k + 1);
    if (f <= duty) {
      return { x: a.x, y: a.y, z: a.z, planted: true, swing: 0, dPlant: a.dPlant };
    }
    var u = (f - duty) / (1 - duty);
    var e = smootherstep(0, 1, u);
    var x = lerp(a.x, b.x, e), z = lerp(a.z, b.z, e);
    var ground = terrainH(x, z) + 0.004;
    var y = lerp(a.y, b.y, e) + stepH * Math.pow(Math.sin(PI * u), 1.25);
    return { x: x, y: Math.max(y, ground), z: z, planted: false, swing: u, dPlant: a.dPlant };
  }
  function allFeet(d) {
    var out = {};
    for (var i2 = 0; i2 < animal.legs.length; i2++) {
      var leg = animal.legs[i2];
      out[leg.name] = footPos(leg, d);
    }
    return out;
  }
  return { footPos: footPos, allFeet: allFeet, strides: N, duty: duty, phaseOf: phaseOf, dOfPhase: dOfPhase };
}

/* -------------------------------------------------------------------------- */
/* Scene setup                                                                 */
/* -------------------------------------------------------------------------- */
var renderer, scene, camera;
var mother, calf, motherGait, calfGait;
var waterMesh, waterUniforms, rippleList = [], rippleUniformArray = [];
var MAX_RIPPLES = 20;
var droplets = [];
var grassMesh, rocksGroup;
var orbit = { theta: 0.72, phi: 1.18, radius: 10.6, target: new THREE.Vector3(-3.4, 1.75, 0.05),
              dTheta: 0.72, dPhi: 1.18, dRadius: 10.6 };

function addRipple(t, x, z, strength, kind) {
  rippleList.push({ t: ((t % T) + T) % T, x: x, z: z, s: strength, kind: (kind === undefined ? 1 : kind) });
}
function selectRipples() {
  var hi = rippleList.filter(function (r) { return r.kind === 0; }).sort(function (a, b) { return a.t - b.t; });
  var lo = rippleList.filter(function (r) { return r.kind === 1; }).sort(function (a, b) { return a.t - b.t; });
  function pick(arr, quota) {
    if (arr.length <= quota) return arr;
    var out = [];
    for (var i = 0; i < quota; i++) out.push(arr[Math.floor(i * arr.length / quota)]);
    return out;
  }
  var picked = pick(hi, 11).concat(pick(lo, MAX_RIPPLES - 11));
  picked.sort(function (a, b) { return a.t - b.t; });
  rippleList = picked;
}

function initRenderer() {
  if (!HAS_CANVAS) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  document.body.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xcbb994, 0.011);
  camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 160);

  // Sky dome
  var skyGeo = new THREE.SphereGeometry(90, 32, 20);
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: new THREE.Vector3(0.55, 0.62, 0.42).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec3 vDir; uniform vec3 uSun;',
      'void main(){',
      '  float h = clamp(vDir.y, 0.0, 1.0);',
      '  vec3 zenith = vec3(0.16, 0.36, 0.68);',
      '  vec3 mid = vec3(0.42, 0.64, 0.84);',
      '  vec3 horiz = vec3(0.82, 0.74, 0.60);',
      '  vec3 col = mix(horiz, mid, smoothstep(0.0, 0.15, h));',
      '  col = mix(col, zenith, smoothstep(0.12, 0.65, h));',
      '  float sun = pow(max(dot(normalize(vDir), uSun), 0.0), 480.0);',
      '  float glow = pow(max(dot(normalize(vDir), uSun), 0.0), 14.0);',
      '  col += vec3(1.0,0.92,0.72) * sun * 1.4 + vec3(0.95,0.72,0.42) * glow * 0.22;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  var hemi = new THREE.HemisphereLight(0xa9cbe8, 0x5c4a32, 0.55);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffe9c2, 1.35);
  sun.position.set(13, 17, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 48;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);

  // Terrain
  var gTex = makeGroundTexture();
  var groundGeo = new THREE.PlaneGeometry(90, 90, 180, 180);
  groundGeo.rotateX(-PI / 2);
  var gp = groundGeo.attributes.position;
  var gcol = new Float32Array(gp.count * 3);
  for (var i = 0; i < gp.count; i++) {
    var x = gp.getX(i), z = gp.getZ(i), h = terrainH(x, z);
    gp.setY(i, h);
    var r = Math.hypot(x, z);
    var wet = 1 - smoothstep(3.3, 5.6, r);
    var grass = smoothstep(5.0, 9.0, r) * (0.55 + 0.45 * Math.sin(0.45 * x + 0.3 * z) * Math.cos(0.31 * z));
    var base = new THREE.Color(0x9b8358);
    var mud = new THREE.Color(0x4d3f2d);
    var grassCol = new THREE.Color(0x7e824a);
    base.lerp(grassCol, clamp(grass, 0, 0.55));
    base.lerp(mud, wet * 0.82);
    var n = 0.93 + 0.14 * (0.5 + 0.5 * Math.sin(x * 2.3 + z * 1.7) * Math.cos(x * 1.1 - z * 2.9));
    gcol[i*3] = base.r * n; gcol[i*3+1] = base.g * n; gcol[i*3+2] = base.b * n;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
  groundGeo.computeVertexNormals();
  gTex.map.repeat.set(26, 26); gTex.bump.repeat.set(26, 26);
  var ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
    map: gTex.map, bumpMap: gTex.bump, bumpScale: 0.045, vertexColors: true, roughness: 0.96
  }));
  ground.receiveShadow = true;
  scene.add(ground);

  // Water with analytic ripple normals
  var ripArr = [];
  for (var ri = 0; ri < MAX_RIPPLES; ri++) ripArr.push(new THREE.Vector4(0, 0, -100, 0));
  waterUniforms = {
    uTime: { value: 0 },
    uRipples: { value: ripArr },
    uSunDir: { value: new THREE.Vector3(13, 17, 9).normalize() }
  };
  var waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: waterUniforms,
    vertexShader: [
      'uniform float uTime; uniform vec4 uRipples[20];',
      'varying vec3 vWorld; varying float vWave; varying vec3 vNorm;',
      'float waveH(vec2 p){',
      '  float h = 0.0022*sin(p.x*4.1 + p.y*2.7 + uTime*1.7)',
      '          + 0.0018*sin(p.x*2.3 - p.y*4.9 - uTime*1.3)',
      '          + 0.0012*sin(p.x*7.7 + p.y*6.1 + uTime*2.2);',
      '  for(int i=0;i<20;i++){',
      '    vec4 R = uRipples[i]; if(R.w < 0.001) continue;',
      '    float age = mod(uTime - R.z + 20.0, 20.0);',
      '    if(age > 3.2) continue;',
      '    float d = length(p - R.xy);',
      '    float front = 0.55 + age * 1.18;',
      '    float env = exp(-pow((d - front) / 0.42, 2.0)) * exp(-age * 0.78) * R.w;',
      '    h += 0.030 * env * sin(15.0 * (d - front));',
      '  }',
      '  return h;',
      '}',
      'void main(){',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  float h = waveH(wp.xz);',
      '  float e = 0.045;',
      '  float hL = waveH(wp.xz - vec2(e,0.0));',
      '  float hR = waveH(wp.xz + vec2(e,0.0));',
      '  float hD = waveH(wp.xz - vec2(0.0,e));',
      '  float hU = waveH(wp.xz + vec2(0.0,e));',
      '  vNorm = normalize(vec3(hL - hR, 2.0*e, hD - hU));',
      '  wp.y += h;',
      '  vWorld = wp.xyz; vWave = h;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec3 uSunDir;',
      'varying vec3 vWorld; varying float vWave; varying vec3 vNorm;',
      'void main(){',
      '  vec2 p = vWorld.xz;',
      '  float m1 = sin(p.x*7.3 + p.y*4.1 + uTime*1.9);',
      '  float m2 = sin(p.x*4.7 - p.y*8.9 - uTime*1.4);',
      '  float m3 = sin(p.x*13.1 + p.y*11.7 + uTime*2.6);',
      '  vec3 N = normalize(vNorm + vec3(0.012*(m1+m3*0.4), 0.0, 0.012*(m2-m3*0.4)));',
      '  vec3 V = normalize(cameraPosition - vWorld);',
      '  float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);',
      '  float r = length(vWorld.xz);',
      '  vec3 deep = vec3(0.13, 0.25, 0.24);',
      '  vec3 shallow = vec3(0.30, 0.31, 0.23);',
      '  vec3 base = mix(deep, shallow, smoothstep(1.0, 3.6, r));',
      '  vec3 skyRefl = mix(vec3(0.88,0.79,0.63), vec3(0.42,0.62,0.81), clamp(reflect(-V,N).y*1.6,0.0,1.0));',
      '  vec3 col = mix(base, skyRefl, 0.22 + 0.62*fres);',
      '  vec3 H = normalize(uSunDir + V);',
      '  float spec = pow(max(dot(N,H),0.0), 160.0);',
      '  col += vec3(1.0,0.94,0.78)*spec*1.6;',
      '  float crest = clamp(abs(vWave)*16.0, 0.0, 0.45);',
      '  col += vec3(0.72,0.78,0.75)*crest;',
      '  float alpha = mix(0.88, 0.66, smoothstep(2.0, 3.3, r)) * (1.0 - smoothstep(3.05, 3.65, r));',
      '  gl_FragColor = vec4(col, alpha);',
      '}'
    ].join('\n')
  });
  waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 8.2, 128, 128), waterMat);
  waterMesh.rotation.x = -PI / 2;
  waterMesh.position.y = WATER_Y;
  waterMesh.renderOrder = 2;
  scene.add(waterMesh);

  // Grass tufts
  var rng = mulberry32(4242);
  var bladeGeo = new THREE.ConeGeometry(0.028, 0.30, 4);
  bladeGeo.translate(0, 0.15, 0);
  var grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide });
  var count = 1900;
  grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, count * 3);
  grassMesh.castShadow = false; grassMesh.receiveShadow = true;
  var dummy = new THREE.Object3D(), gc = new THREE.Color();
  var placed = 0, tries = 0;
  while (placed < count && tries < count * 12) {
    tries++;
    var gx = (rng() - 0.5) * 34, gz = (rng() - 0.5) * 34;
    var gr = Math.hypot(gx, gz);
    if (gr < 4.15 || gr > 17) continue;
    var gh = terrainH(gx, gz);
    if (gh < WATER_Y + 0.10) continue;
    var sc = (0.55 + rng() * 1.25) * (0.6 + 0.5 * smoothstep(4.2, 7.0, gr));
    gc.setHSL(0.15 + rng() * 0.05, 0.35 + rng() * 0.18, 0.07 + rng() * 0.07);
    for (var b = 0; b < 3; b++) {
      dummy.position.set(gx + (rng()-0.5)*0.08, gh - 0.02, gz + (rng()-0.5)*0.08);
      dummy.rotation.set((rng()-0.5)*0.35, rng()*TAU, (rng()-0.5)*0.35);
      dummy.scale.set(sc * (0.8+rng()*0.4), sc * (0.7+rng()*0.7), sc * (0.8+rng()*0.4));
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed * 3 + b, dummy.matrix);
      grassMesh.setColorAt(placed * 3 + b, gc);
    }
    placed++;
  }
  grassMesh.count = placed * 3;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);

  // Rocks & pebbles
  rocksGroup = new THREE.Group();
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x766b58, roughness: 0.94 });
  var rockGeo = new THREE.IcosahedronGeometry(1, 1);
  var rp = rockGeo.attributes.position;
  for (var rv = 0; rv < rp.count; rv++) {
    var vx = rp.getX(rv), vy = rp.getY(rv), vz = rp.getZ(rv);
    var n = 0.85 + 0.22 * Math.sin(vx * 5.1 + vy * 3.7 + vz * 4.3);
    rp.setXYZ(rv, vx * n, vy * n, vz * n);
  }
  rockGeo.computeVertexNormals();
  for (var rk = 0; rk < 75; rk++) {
    var ang = rng() * TAU, rad = 3.65 + rng() * 9.5;
    var rx2 = Math.cos(ang) * rad, rz2 = Math.sin(ang) * rad;
    var m = new THREE.Mesh(rockGeo, rockMat);
    var s = 0.08 + Math.pow(rng(), 2) * 0.42;
    m.scale.set(s * (0.8 + rng() * 0.8), s * (0.45 + rng() * 0.45), s * (0.8 + rng() * 0.8));
    m.position.set(rx2, terrainH(rx2, rz2) - s * 0.16, rz2);
    m.rotation.set(rng(), rng() * TAU, rng());
    m.castShadow = true; m.receiveShadow = true;
    rocksGroup.add(m);
  }
  scene.add(rocksGroup);

  // Background acacia trees
  addAcacia(scene, -13.5, -9.5, 1.05, mulberry32(91));
  addAcacia(scene, 12.0, -12.0, 0.85, mulberry32(92));
  addAcacia(scene, 16.5, 4.5, 1.15, mulberry32(93));
  addAcacia(scene, -17.0, 10.0, 0.92, mulberry32(94));

  // Animals
  mother = makeAnimal(motherCfg);
  calf = makeAnimal(calfCfg);
  scene.add(mother.root);
  scene.add(calf.root);
  motherGait = buildGait(mother, motherPath, motherS, {
    desiredStride: 1.15, minStride: 0.52, stepHeight: 0.17, frontSpread: 0.18,
    legZFront: motherCfg.torsoZFront, legZBack: motherCfg.torsoZBack
  });
  calfGait = buildGait(calf, calfPath, calfS, {
    desiredStride: 0.76, minStride: 0.36, stepHeight: 0.135, frontSpread: 0,
    legZFront: calfCfg.torsoZFront, legZBack: calfCfg.torsoZBack
  });
  calf.stumbleCatch = calfGait.footPos(calf.legs[0], calfS(2.26));
  calf.stumbleLand = calfGait.footPos(calf.legs[0], calfS(3.07));

  // Droplet pool
  var dropGeo = new THREE.SphereGeometry(0.028, 8, 6);
  dropGeo.scale(0.8, 1.75, 0.8);
  var dropMat = new THREE.MeshStandardMaterial({ color: 0xd8ecf2, roughness: 0.08, metalness: 0.08, transparent: true, opacity: 0.86 });
  for (var di = 0; di < 24; di++) {
    var dm = new THREE.Mesh(dropGeo, dropMat);
    dm.visible = false; scene.add(dm);
    droplets.push(dm);
  }

  scheduleRipples();
  setupControls();
  window.addEventListener('resize', onResize);
}

function addAcacia(parent, x, z, scale, rng) {
  var g = new THREE.Group();
  var barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3727, roughness: 0.95 });
  var leafMat = new THREE.MeshStandardMaterial({ color: 0x43552e, roughness: 0.92 });
  var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.22 * scale, 2.4 * scale, 7), barkMat);
  trunk.position.y = 1.2 * scale; trunk.rotation.z = (rng() - 0.5) * 0.12;
  trunk.castShadow = true; g.add(trunk);
  for (var b = 0; b < 4; b++) {
    var a = b / 4 * TAU + rng() * 0.4;
    var br = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.09 * scale, 1.45 * scale, 6), barkMat);
    br.position.set(Math.cos(a) * 0.50 * scale, 2.75 * scale, Math.sin(a) * 0.50 * scale);
    br.rotation.z = -Math.cos(a) * 0.62; br.rotation.x = Math.sin(a) * 0.62;
    br.castShadow = true; g.add(br);
  }
  for (var c = 0; c < 9; c++) {
    var a2 = rng() * TAU, d = rng() * 1.85 * scale;
    var cl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75 * scale * (0.7 + rng() * 0.6), 1), leafMat);
    cl.scale.set(1.55, 0.28 + rng() * 0.16, 1.25);
    cl.position.set(Math.cos(a2) * d, (3.35 + rng() * 0.35) * scale, Math.sin(a2) * d);
    cl.castShadow = true; cl.receiveShadow = true;
    g.add(cl);
  }
  g.position.set(x, terrainH(x, z) - 0.08, z);
  parent.add(g);
}

/* -------------------------------------------------------------------------- */
/* Pose evaluation (pure function of t)                                        */
/* -------------------------------------------------------------------------- */
var _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _qA = new THREE.Quaternion();
var UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

function stumbleEnvelope(t, center) {
  var x = t - center;
  if (x < -0.35 || x > 0.95) return 0;
  return Math.sin(clamp((x + 0.35) / 1.30, 0, 1) * PI);
}

function evaluateAnimal(animal, gait, path, sOfT, t, isMother) {
  var cfg = animal.cfg;
  var d = sOfT(t);
  var sp = path.sample(d);
  var feet = gait.allFeet(d);
  var hs = [];
  for (var i = 0; i < animal.legs.length; i++) hs.push(feet[animal.legs[i].name].y);
  // smooth minimum of foot terrain heights (ensures all legs always reach the ground)
  var k = 24, sum = 0;
  for (var m = 0; m < hs.length; m++) sum += Math.exp(-k * hs[m]);
  var softMin = -Math.log(sum) / k;

  var walkAmt = isMother
    ? (t < T_DRINK_START || t > T_DRINK_END ? 1 : 0)
    : (t < CALF_T_ARR || t > CALF_T_DEP ? 1 : 0);
  var drinkAmt = isMother ? smoothstep(T_DRINK_START - 0.10, T_DRINK_START + 0.65, t)
                          * (1 - smoothstep(T_DRINK_END - 0.05, T_DRINK_END + 0.85, t)) : 0;

  var gaitPhase = gait.phaseOf(d) * TAU;
  var bob = walkAmt * (0.025 * Math.sin(gaitPhase * 2));
  var crouch = drinkAmt * 0.055;

  // stumble for the calf: one clear trip & recovery on the outbound walk
  var st = 0, stRecover = 0;
  if (!isMother) {
    st = stumbleEnvelope(t, 2.60);
    stRecover = stumbleEnvelope(t, 14.6) * 0.38;
  }
  var stumble = st + stRecover;
  crouch += st * 0.13;

  var rootY = softMin - 0.012 + bob - crouch;
  var yaw = Math.atan2(sp.tx, sp.tz);

  // pitch follows slope + drinking lean + stumble pitch
  var fAvg = (feet.FL.y + feet.FR.y) * 0.5, bAvg = (feet.HL.y + feet.HR.y) * 0.5;
  var slopePitch = clamp(Math.atan2(bAvg - fAvg, cfg.torsoZFront - cfg.torsoZBack), -0.18, 0.18);
  var pitch = slopePitch * 0.65 + drinkAmt * 0.055 + st * 0.16;
  var roll = walkAmt * 0.025 * Math.sin(gaitPhase) + (isMother ? 0 : cfg.sideLean * st) + stRecover * 0.05;

  animal.root.position.set(sp.x, rootY, sp.z);
  animal.root.rotation.set(0, yaw, 0);
  animal.body.position.set(0, 0, 0);
  animal.body.rotation.set(pitch, 0, roll);
  animal.root.updateMatrixWorld(true);

  // STANCE FOOT TARGETS: exact world coordinates, never slide while planted
  for (var li = 0; li < animal.legs.length; li++) {
    var leg = animal.legs[li];
    var ft = feet[leg.name];
    var wx = ft.x, wy = ft.y, wz = ft.z;

    // Calf stumble: front-left foot catches on the ground, then flails forward
    // to the next natural gait plant (zero sliding, seamless recovery).
    if (!isMother && leg.name === 'FL' && animal.stumbleCatch && t >= 2.28 && t <= 3.06) {
      var sc = animal.stumbleCatch, sl = animal.stumbleLand;
      if (t < 2.62) {
        wx = sc.x; wy = sc.y; wz = sc.z;
      } else {
        var u = clamp((t - 2.62) / 0.44, 0, 1);
        var e = smootherstep(0, 1, u);
        wx = lerp(sc.x, sl.x, e); wz = lerp(sc.z, sl.z, e);
        wy = lerp(sc.y, sl.y, e) + 0.13 * Math.sin(PI * u);
      }
    }
    var targetWorld = new THREE.Vector3(wx, wy + leg.hoofH, wz);
    var targetLocal = animal.body.worldToLocal(targetWorld.clone());
    var dxLeg = targetLocal.x - leg.attach.x;
    var dzLeg = targetLocal.z - leg.attach.z;
    // hip/shoulder abduction for lateral offset; fore/aft reach stays signed
    var denom = Math.max(0.35, Math.abs(dzLeg));
    var phi = clamp(Math.atan2(dxLeg, denom) * (dzLeg >= 0 ? 1 : -1), -1.10, 1.10);
    var sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
    var angles = solveChainIK(
      0, leg.attach.y,
      dzLeg / cosPhi, targetLocal.y,
      leg.lengths, leg.rest, leg.limits
    );

    // place articulated segments
    var jx = leg.attach.x, jz = leg.attach.z, jy = leg.attach.y;
    var pos = new THREE.Vector3(jx, jy, jz);
    for (var si = 0; si < leg.lengths.length; si++) {
      var step = leg.lengths[si] * Math.sin(angles[si]);
      var nx3 = jx + sinPhi * step;
      var nz3 = jz + cosPhi * step;
      var ny3 = jy - leg.lengths[si] * Math.cos(angles[si]);
      var end = new THREE.Vector3(nx3, ny3, nz3);
      var seg = leg.segMeshes[si];
      seg.position.copy(pos);
      seg.quaternion.setFromUnitVectors(DOWN, end.clone().sub(pos).normalize());
      leg.jointMeshes[si].position.copy(end);
      pos = end; jx = nx3; jz = nz3; jy = ny3;
    }
    // hoof level with terrain
    var footLocal = animal.body.worldToLocal(new THREE.Vector3(wx, wy, wz));
    var nWorld = terrainNormal(wx, wz);
    var upLocal = nWorld.clone().applyQuaternion(animal.body.getWorldQuaternion(_qA).invert()).lerp(UP, 0.35).normalize();
    leg.hoofGroup.position.copy(footLocal);
    leg.hoofGroup.quaternion.setFromUnitVectors(UP, upLocal);
  }

  // Neck: relative-angle chain, normal alert pose or IK to water while drinking
  var totalLen = animal.neck.lengths.length;
  var neckRestRel = [], neckLim = [];
  for (var ni = 0; ni < totalLen; ni++) {
    neckRestRel.push(0.22 + 0.014 * Math.sin(gaitPhase + ni * 0.45) + st * (0.22 - 0.03 * ni));
    neckLim.push([ni === 0 ? -0.25 : -0.42, ni === 0 ? 1.25 : 0.42]);
  }
  neckRestRel.push(1.40 + 0.03 * Math.sin(gaitPhase + 1.0));
  neckLim.push([-0.25, 1.90]);
  var relN = neckRestRel.slice();
  if (isMother) {
    var drinkWorld = new THREE.Vector3(
      D_SAMPLE.x + D_SAMPLE.tx * 1.70, WATER_Y - 0.025, D_SAMPLE.z + D_SAMPLE.tz * 1.70
    );
    drinkWorld.x += 0.045 * Math.sin(t * TAU * 2 / T);
    drinkWorld.z += 0.035 * Math.cos(t * TAU * 3 / T);
    var drinkLocal = animal.body.worldToLocal(drinkWorld.clone());
    var solved = solveSmoothNeck(
      animal.neck.base.z, animal.neck.base.y,
      drinkLocal.z, drinkLocal.y,
      animal.neck.lengths.concat([cfg.headScale * 0.66])
    );
    var accRel = 0;
    for (var bi = 0; bi < solved.length; bi++) {
      var targetRel = solved[bi] - accRel;
      relN[bi] = lerp(relN[bi], targetRel, drinkAmt);
      accRel = solved[bi];
    }
  } else {
    // curious head glance toward mother while waiting
    var look = (t > CALF_T_ARR && t < CALF_T_DEP) ? 0.5 + 0.5 * Math.sin(t * TAU * 3 / T) : 0;
    relN[totalLen] += look * 0.14 + st * 0.22;
  }
  var anglesN = [], acc = 0;
  for (var ci = 0; ci < relN.length; ci++) { acc += relN[ci]; anglesN.push(acc); }

  var nz2 = animal.neck.base.z, ny2 = animal.neck.base.y;
  for (var sj = 0; sj < totalLen; sj++) {
    var a0 = anglesN[sj];
    var enz = nz2 + animal.neck.lengths[sj] * Math.sin(a0);
    var eny = ny2 + animal.neck.lengths[sj] * Math.cos(a0);
    var p0 = new THREE.Vector3(0, ny2, nz2), p1 = new THREE.Vector3(0, eny, enz);
    var segM = animal.neck.segMeshes[sj];
    segM.position.copy(p0);
    segM.quaternion.setFromUnitVectors(UP, p1.clone().sub(p0).normalize());
    for (var mt = 0; mt < 2; mt++) {
      var tuf = animal.neck.maneMeshes[sj * 2 + mt];
      var frac = tuf.frac;
      var nr = lerp(animal.neckR0, animal.neckR1, (sj + frac) / totalLen) * 0.96;
      tuf.mesh.position.set(0,
        lerp(ny2, eny, frac) + nr * Math.sin(a0),
        lerp(nz2, enz, frac) - nr * Math.cos(a0));
      tuf.mesh.rotation.set(a0 - PI / 2, 0, 0);
    }
    nz2 = enz; ny2 = eny;
  }
  animal.head.position.set(0, ny2, nz2);
  animal.head.rotation.set(anglesN[totalLen] - PI / 2, 0, 0);
  animal.head.rotation.y = (isMother ? 0.04 * Math.sin(t * TAU * 2 / T) : 0.10 * Math.sin(t * TAU * 3 / T)) * (1 - drinkAmt);
  animal.jaw.rotation.x = isMother ? drinkAmt * (0.06 + 0.07 * Math.sin(t * TAU * 29 / T)) : 0.015 * Math.sin(t * TAU * 6 / T);

  // Tail sway
  var tx = 0, ty = cfg.torso.top[0][1] + 0.02, tz = cfg.torso.zMin + 0.05;
  for (var tl = 0; tl < 3; tl++) {
    var sway = 0.12 * Math.sin(t * TAU * 7 / T - tl * 0.6);
    var ang = 0.25 + tl * 0.12;
    var ty2 = ty - cfg.tailLens[tl] * Math.cos(ang);
    var tz2 = tz - cfg.tailLens[tl] * Math.sin(ang);
    var tp0 = new THREE.Vector3(sway * 0.4, ty, tz), tp1 = new THREE.Vector3(sway, ty2, tz2);
    animal.tail[tl].position.copy(tp0);
    animal.tail[tl].quaternion.setFromUnitVectors(DOWN, tp1.clone().sub(tp0).normalize());
    tx = sway; ty = ty2; tz = tz2;
  }
  animal.tailTuft.position.set(tx, ty - cfg.tailTuft * 0.8, tz - 0.03);

  // World muzzle position for ripple / drip spawning
  animal.root.updateMatrixWorld(true);
  var muzzleWorld = animal.muzzleLocal.clone();
  animal.head.localToWorld(muzzleWorld);
  return {
    d: d, feet: feet, muzzleWorld: muzzleWorld,
    drinkAmt: drinkAmt, stumble: st, rootY: rootY, yaw: yaw,
    pitch: pitch, roll: roll
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic periodic ripple & drip schedule                               */
/* -------------------------------------------------------------------------- */
var dripEvents = [];
function scheduleRipples() {
  // Footsteps entering / standing in the shallows
  [ { a: mother, g: motherGait, s: motherS, offset: 0 },
    { a: calf, g: calfGait, s: calfS, offset: 0 } ].forEach(function (item) {
    var duty = item.g.duty;
    var n = item.g.strides + 3;
    for (var k = -2; k < n; k++) {
      for (var li = 0; li < item.a.legs.length; li++) {
        var leg = item.a.legs[li];
        var ph = (leg.name === 'FL' || leg.name === 'HR') ? 0 : 0.5;
        var dk = item.g.dOfPhase(k - ph);
        // find time when cumulative distance equals dk
        var tp = timeForDistance(item.s, dk);
        if (tp === null) continue;
        var midD = item.g.dOfPhase(k - ph + duty * 0.5);
        var ft = item.g.footPos(leg, midD);
        if (ft.y < WATER_Y + 0.02) {
          addRipple(tp, ft.x, ft.z, clamp((WATER_Y - ft.y) * 2.2 + 0.35, 0.3, 1.0), 1);
          // gentle continuous ripple while standing in water
          if (tp > 0 && tp < T) {
            var hold = item.a === mother ? (T_DRINK_END - T_DRINK_START) : 0;
            if (hold > 0 && tp >= T_DRINK_START - 0.1 && tp <= T_DRINK_END) {
              for (var rt = tp + 0.55; rt < T_DRINK_END; rt += 0.6)
                addRipple(rt, ft.x, ft.z, 0.22, 1);
            }
          }
        }
      }
    }
  });

  // Muzzle sipping at water
  var lapX = D_SAMPLE.x + D_SAMPLE.tx * 1.70, lapZ = D_SAMPLE.z + D_SAMPLE.tz * 1.70;
  for (var lt = T_DRINK_START + 0.55; lt < T_DRINK_END - 0.35; lt += 0.30) {
    addRipple(lt, lapX + 0.045 * Math.sin(lt * TAU * 2 / T), lapZ + 0.035 * Math.cos(lt * TAU * 3 / T), 0.85, 0);
  }

  // Drips from mother's mouth as she lifts her head
  var g = 9.8;
  for (var j = 0; j < 15; j++) {
    var ts = T_DRINK_END + 0.14 + j * 0.075 + (j % 3) * 0.012;
    if (ts >= T - 1.5) break;
    var pose = evaluateAnimal(mother, motherGait, motherPath, motherS, ts, true);
    var p = pose.muzzleWorld;
    if (p.y < WATER_Y + 0.14) continue;
    var vx = (j % 2 ? 1 : -1) * (0.05 + (j % 4) * 0.025);
    var vy = -0.15 - (j % 3) * 0.05;
    var vz = 0.06 + (j % 5) * 0.02;
    var fall = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0.01, p.y - WATER_Y))) / g;
    var hitX = p.x + vx * fall, hitZ = p.z + vz * fall;
    dripEvents.push({ t0: ts, x: p.x, y: p.y, z: p.z, vx: vx, vy: vy, vz: vz, fall: fall });
    addRipple(ts + fall, hitX, hitZ, 0.60 + (j % 3) * 0.08, 0);
  }
  selectRipples();
}

function timeForDistance(sOfT, dTarget) {
  if (dTarget < 0 || dTarget > motherPath.L + 0.001) return null;
  var lo = 0, hi = T;
  for (var i = 0; i < 40; i++) {
    var mid = (lo + hi) * 0.5;
    if (sOfT(mid) < dTarget) lo = mid; else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function updateRipples(t) {
  for (var i = 0; i < MAX_RIPPLES; i++) {
    var r = rippleList[i], u = waterUniforms.uRipples.value[i];
    if (r) { u.set(r.x, r.z, r.t, r.s); }
    else u.set(0, 0, -100, 0);
  }
  waterUniforms.uTime.value = t;
  for (var j = 0; j < droplets.length; j++) {
    var dm = droplets[j], de = dripEvents[j];
    if (!de) { dm.visible = false; continue; }
    var age = (t - de.t0 + T) % T;
    if (age < de.fall) {
      dm.visible = true;
      dm.position.set(de.x + de.vx * age, de.y + de.vy * age - 0.5 * 9.8 * age * age, de.z + de.vz * age);
      var sc = 0.75 + 0.25 * Math.sin(age * 12);
      dm.scale.set(sc, 1 + age * 1.2, sc);
    } else dm.visible = false;
  }
}

/* -------------------------------------------------------------------------- */
/* Orbit camera control                                                       */
/* -------------------------------------------------------------------------- */
function setupControls() {
  var el = renderer.domElement, drag = false, px = 0, py = 0;
  el.addEventListener('pointerdown', function (e) {
    drag = true; px = e.clientX; py = e.clientY;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - px, dy = e.clientY - py;
    px = e.clientX; py = e.clientY;
    orbit.dTheta -= dx * 0.006;
    orbit.dPhi = clamp(orbit.dPhi - dy * 0.005, 0.22, 1.46);
  });
  el.addEventListener('pointerup', function () { drag = false; });
  el.addEventListener('pointercancel', function () { drag = false; });
  el.addEventListener('wheel', function (e) {
    e.preventDefault();
    orbit.dRadius = clamp(orbit.dRadius * (1 + Math.sign(e.deltaY) * 0.08), 5.0, 30.0);
  }, { passive: false });
}
function updateCamera() {
  orbit.theta = lerp(orbit.theta, orbit.dTheta, 0.14);
  orbit.phi = lerp(orbit.phi, orbit.dPhi, 0.14);
  orbit.radius = lerp(orbit.radius, orbit.dRadius, 0.14);
  var x = orbit.target.x + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta);
  var y = orbit.target.y + orbit.radius * Math.cos(orbit.phi);
  var z = orbit.target.z + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta);
  y = Math.max(y, terrainH(x, z) + 0.65);
  camera.position.set(x, y, z);
  camera.lookAt(orbit.target);
}
function onResize() {
  if (!renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/* -------------------------------------------------------------------------- */
/* Main loop                                                                   */
/* -------------------------------------------------------------------------- */
var startTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!startTime) startTime = now;
  var t = ((now - startTime) * 0.001) % T;
  evaluateAnimal(mother, motherGait, motherPath, motherS, t, true);
  evaluateAnimal(calf, calfGait, calfPath, calfS, t, false);
  updateRipples(t);
  updateCamera();
  renderer.render(scene, camera);
}

if (HAS_CANVAS) {
  initRenderer();
  requestAnimationFrame(frame);
}

/* expose internals for offline math verification (no UI) */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    T: T, WATER_Y: WATER_Y, terrainH: terrainH,
    motherPath: motherPath, calfPath: calfPath,
    motherS: motherS, calfS: calfS,
    T_DRINK_START: T_DRINK_START, T_DRINK_END: T_DRINK_END,
    makeAnimal: makeAnimal, motherCfg: motherCfg, calfCfg: calfCfg,
    buildGait: buildGait, evaluateAnimal: evaluateAnimal,
    initAnimals: function () {
      mother = makeAnimal(motherCfg); calf = makeAnimal(calfCfg);
      mother.sideLean = 0.22; calf.sideLean = 0.22;
      motherGait = buildGait(mother, motherPath, motherS, {
        desiredStride: 1.15, minStride: 0.52, stepHeight: 0.17, frontSpread: 0.18,
        legZFront: motherCfg.torsoZFront, legZBack: motherCfg.torsoZBack
      });
      calfGait = buildGait(calf, calfPath, calfS, {
        desiredStride: 0.76, minStride: 0.36, stepHeight: 0.135, frontSpread: 0,
        legZFront: calfCfg.torsoZFront, legZBack: calfCfg.torsoZBack
      });
      calf.stumbleCatch = calfGait.footPos(calf.legs[0], calfS(2.26));
      calf.stumbleLand = calfGait.footPos(calf.legs[0], calfS(3.07));
      scheduleRipples();
      return { mother: mother, calf: calf, motherGait: motherGait, calfGait: calfGait };
    },
    getState: function () {
      return { mother: mother, calf: calf, motherGait: motherGait, calfGait: calfGait,
               ripples: rippleList, drips: dripEvents, rocks: rocksGroup, grass: grassMesh, scene: scene };
    }
  };
}
})();
