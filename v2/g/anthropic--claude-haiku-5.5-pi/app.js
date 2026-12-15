/*
 * Giraffe and calf at a waterhole - fully procedural Three.js scene.
 * Geometry, coat textures and animation are generated in code.
 * Loop length: 20 s. Camera: mouse orbit.
 */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE) { return; }

  var LOOP = 20.0;            // seconds per loop
  var BETA = 0.6;             // stance duty factor of the walk
  var PX = 2.9, PZ = 2.3;     // pond half axes
  var BED = -0.8;             // pond bed height
  var PIN = 0.45;             // stumble: foot held on the rock (s)
  var RECOV = 1.0;            // stumble: time to hand the foot back to the gait (s)
  var GRAV = 9.81;
  var PI = Math.PI, TAU = 2 * Math.PI;
  var Yax = new THREE.Vector3(0, 1, 0);

  // ---------------------------------------------------------------- utilities
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function mod(a, n) { return ((a % n) + n) % n; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function wrapAng(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function lerpAng(a, b, t) { return a + wrapAng(b - a) * t; }
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- terrain
  // Uneven ground with a pond in the middle (water level y = 0).
  function terrainH(x, z) {
    var base = 0.34 + 0.12 * Math.sin(0.45 * x + 0.3) * Math.cos(0.38 * z)
             + 0.08 * Math.sin(1.25 * x + 0.7 * z + 1.0) + 0.05 * Math.cos(2.1 * z - 0.6 * x);
    // low mud shelf where the calf drinks (lets its short neck reach the water)
    var dx = x - 1.6, dz = z - 3.5;
    var sh = Math.exp(-(dx * dx + dz * dz) / (2 * 0.9 * 0.9));
    base = base - sh * (base - 0.07);
    var r = Math.sqrt((x / PX) * (x / PX) + (z / PZ) * (z / PZ));
    var s = smooth(1.35, 0.9, r);
    return base * (1 - s) + BED * s;
  }

  // ---------------------------------------------------------------- paths
  // Each animal has its own route: Hermite spline through keyed points with
  // explicit velocities (zero at stops). Headings follow the route itself
  // (chord of the last 0.4 m), so an animal that stands still never turns.
  var LOOP_N = 4000, LOOP_DT = LOOP / LOOP_N;
  function makePath(keys) {
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].stop) { keys[i].m = [0, 0]; }
    }
    function pos(tt) {
      tt = mod(tt, LOOP);
      var k = 0;
      while (k < keys.length - 2 && tt >= keys[k + 1].t) { k++; }
      var a = keys[k], b = keys[k + 1];
      var dt = b.t - a.t;
      var u = (tt - a.t) / dt, u2 = u * u, u3 = u2 * u;
      var h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      return {
        x: h00 * a.p[0] + h10 * dt * a.m[0] + h01 * b.p[0] + h11 * dt * b.m[0],
        z: h00 * a.p[1] + h10 * dt * a.m[1] + h01 * b.p[1] + h11 * dt * b.m[1]
      };
    }
    function vel(tt) {
      var e = 0.02;
      var p1 = pos(tt + e), p0 = pos(tt - e);
      return { x: (p1.x - p0.x) / (2 * e), z: (p1.z - p0.z) / (2 * e) };
    }
    // lookup table for arc length and chords
    var px = new Float64Array(LOOP_N), pz = new Float64Array(LOOP_N), cum = new Float64Array(LOOP_N);
    for (var n = 0; n < LOOP_N; n++) {
      var q = pos(n * LOOP_DT);
      px[n] = q.x; pz[n] = q.z;
    }
    var acc = 0;
    cum[0] = 0;
    for (n = 1; n < LOOP_N; n++) {
      acc += Math.hypot(px[n] - px[n - 1], pz[n] - pz[n - 1]);
      cum[n] = acc;
    }
    var total = acc + Math.hypot(px[0] - px[LOOP_N - 1], pz[0] - pz[LOOP_N - 1]);
    function cumU(k) { var q = Math.floor(k / LOOP_N); return cum[mod(k, LOOP_N)] + q * total; }
    var WIN = 0.4;   // metres of route used to determine the heading
    function yaw(tt) {
      var i1 = Math.round(mod(tt, LOOP) / LOOP_DT);
      var target = cumU(i1) - WIN;
      var lo = i1 - LOOP_N, hi = i1;  // binary search: largest j with cumU(j) <= target
      while (lo < hi) {
        var mid = Math.ceil((lo + hi) / 2);
        if (cumU(mid) <= target) { lo = mid; } else { hi = mid - 1; }
      }
      var j = lo;
      var a = mod(j, LOOP_N), b = mod(i1, LOOP_N);
      var dx = px[b] - px[a], dz = pz[b] - pz[a];
      if (Math.hypot(dx, dz) < 1e-4) { return PI; }
      return Math.atan2(dx, dz);
    }
    function speed(tt) { var v = vel(tt); return Math.hypot(v.x, v.z); }
    return { pos: pos, speed: speed, yaw: yaw };
  }

  // Mother: starts at the south side, walks to the drinking spot (north, facing the
  // pond), drinks, walks west, south and back east to the start.
  var MOTHER_PATH = makePath([
    { t: 0.0,  p: [-0.6, 7.7], stop: true },
    { t: 4.8,  p: [-0.6, 3.9], stop: true },
    { t: 10.4, p: [-0.6, 3.9], stop: true },
    { t: 13.4, p: [-2.6, 4.5], m: [-0.7, 0.3] },
    { t: 16.0, p: [-2.9, 7.4], m: [0.1, 0.8] },
    { t: 18.4, p: [-1.5, 8.5], m: [0.8, -0.4] },
    { t: 19.6, p: [-0.6, 7.7], stop: true },
    { t: 20.0, p: [-0.6, 7.7], stop: true }
  ]);
  // Calf: its own route, 2 to 3 m beside and behind the mother.
  var CALF_PATH = makePath([
    { t: 0.0,  p: [1.9, 8.3], stop: true },
    { t: 1.2,  p: [1.9, 8.3], stop: true },
    { t: 6.4,  p: [1.6, 3.5], stop: true },
    { t: 12.0, p: [1.6, 3.5], stop: true },
    { t: 14.6, p: [-0.4, 5.6], m: [-0.7, 0.6] },
    { t: 16.8, p: [-1.0, 6.2], m: [-0.3, 0.9] },
    { t: 18.8, p: [0.6, 8.6], m: [0.6, 0.6] },
    { t: 20.0, p: [1.9, 8.3], stop: true }
  ]);

  function drinkW(tb) {
    return smooth(4.9, 6.3, tb) * (1 - smooth(9.3, 10.5, tb));
  }

  // ---------------------------------------------------------------- body state
  function bodyState(A, t) {
    var p = A.path.pos(t);
    return { x: p.x, z: p.z, yaw: A.path.yaw(t), speed: A.path.speed(t) };
  }

  // ---------------------------------------------------------------- animal profiles
  // Adult and calf are separate parameter sets (not a scaled copy):
  // calf has a deeper, shorter body, a shorter neck, a relatively larger head,
  // stubby ossicones, a short tail, smaller hooves and its own coat.
  var MOTHER = {
    name: 'mother', drinkLag: 0.0, Tc: 1.25, lift: 0.16,
    H: 2.2, Hdrink: 1.45,
    torso: [0.36, 0.40, 0.80],
    neckBase: [0, 0.26, 0.58], neckLen: [0.48, 0.48, 0.47, 0.47],
    neckR: [0.25, 0.21, 0.19, 0.165, 0.14],
    headScale: 1.0, ossicone: 0.13,
    hipX: 0.27, hipY: -0.02, hipZ: 0.40, footFwd: 0.08,
    upper: 1.12, lower: 1.25, rHip: 0.19, rKnee: 0.13, rAnkle: 0.085, hoof: 0.13,
    tail: { y: 0.2, len: 1.0, r: 0.035, base: PI + 0.35 },
    walkNeck: [0.22, 0.14, 0.08, 0.06], walkHead: -0.5,
    drinkNeck: [2.622, 0.156, -0.027, -0.598], drinkHead: -0.454,
    coat: { seed: 1337, base: '#e3c48c', patches: ['#8b5a2b', '#7a4a22', '#9c6b36', '#6e4421'],
            edge: '#3a2412', edgeW: 5, count: 120, rmin: 60, rmax: 120 }
  };
  var CALF = {
    name: 'calf', drinkLag: 1.6, Tc: 1.0, lift: 0.14,
    H: 1.12, Hdrink: 0.72,
    torso: [0.27, 0.31, 0.60],
    neckBase: [0, 0.22, 0.40], neckLen: [0.25, 0.24, 0.23, 0.22],
    neckR: [0.15, 0.13, 0.115, 0.10, 0.09],
    headScale: 0.82, ossicone: 0.05,
    hipX: 0.17, hipY: -0.02, hipZ: 0.30, footFwd: 0.05,
    upper: 0.72, lower: 0.74, rHip: 0.12, rKnee: 0.085, rAnkle: 0.06, hoof: 0.09,
    tail: { y: 0.12, len: 0.5, r: 0.022, base: PI + 0.45 },
    walkNeck: [0.22, 0.14, 0.08, 0.06], walkHead: -0.5,
    drinkNeck: [2.418, 0.218, -0.065, -0.862], drinkHead: -0.262,
    coat: { seed: 4242, base: '#f0dcae', patches: ['#b07c45', '#9a6a36', '#c48d55'],
            edge: '#6b4526', edgeW: 3, count: 170, rmin: 28, rmax: 60 }
  };



  // Foot touchdown point of a leg, computed from the body state at touchdown time T.
  function gaitContact(A, leg, T) {
    var s = bodyState(A, T);
    var S = s.speed * BETA * A.Tc;            // stride length covered during stance
    var lx = leg.n[0], lz = leg.n[1] + 0.5 * S;
    var c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    var x = s.x + lx * c + lz * sn;
    var z = s.z - lx * sn + lz * c;
    return { x: x, y: terrainH(x, z), z: z };
  }

  // Stumble: the front-left foot is held on a rock for PIN seconds, then released.
  function stumbleTau(A, t) {
    var d = mod(t - A.stumbleT, LOOP);
    if (d < PIN) { return A.stumbleT; }
    if (d < PIN + RECOV) { return A.stumbleT + (d - PIN) * (1 + PIN / RECOV); }
    return A.stumbleT + d;
  }
  function stumblePitch(A, t) {
    if (A.stumbleT === null) { return 0; }
    var d = mod(t - A.stumbleT, LOOP);
    if (d > 1.6) { return 0; }
    return 0.2 * Math.sin(PI * d / 1.6);      // nose dips forward
  }

  // Foot world position: stance = pinned at touchdown point, swing = arc to next touchdown.
  function footPos(A, leg, t) {
    var tau = t;
    if (A.stumbleT !== null && leg.stumble) { tau = stumbleTau(A, t); }
    var T = A.Tc, ph = leg.phase;
    var k = Math.floor(tau / T - ph);
    var Tk = (k + ph) * T;
    var u = tau - Tk;
    var P0 = gaitContact(A, leg, Tk);
    if (u < BETA * T) { return P0; }
    var f = (u - BETA * T) / ((1 - BETA) * T);
    var P1 = gaitContact(A, leg, Tk + T);
    var sf = f * f * (3 - 2 * f);
    var x = lerp(P0.x, P1.x, sf), z = lerp(P0.z, P1.z, sf);
    var lift = A.P.lift * smooth(0.05, 0.3, bodyState(A, tau).speed);
    var y = lerp(P0.y, P1.y, f) + lift * Math.sin(PI * f);
    y = Math.max(y, terrainH(x, z) + 0.01);
    return { x: x, y: y, z: z };
  }

  // ---------------------------------------------------------------- IK
  // Two-bone IK in body-local space. Returns knee and (possibly clamped) ankle.
  function ik2(hip, tgt, L1, L2, pole) {
    var d = tgt.clone().sub(hip);
    var dist = d.length();
    var lo = Math.abs(L1 - L2) + 1e-3, hi = L1 + L2 - 1e-3;
    var clamped = false;
    if (dist > hi) { dist = hi; clamped = true; }
    if (dist < lo) { dist = lo; clamped = true; }
    var axis = d.clone().normalize();
    var a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    var r = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
    var p = pole.clone().sub(axis.clone().multiplyScalar(pole.dot(axis))).normalize();
    var knee = hip.clone().add(axis.clone().multiplyScalar(a)).add(p.multiplyScalar(r));
    var ankle = hip.clone().add(axis.multiplyScalar(dist));
    return { knee: knee, ankle: ankle, clamped: clamped };
  }

  // ---------------------------------------------------------------- meshes
  var geoSphere = new THREE.SphereGeometry(1, 28, 20);
  function ellipsoid(r, mat, x, y, z) {
    var m = new THREE.Mesh(geoSphere, mat);
    m.scale.set(r[0], r[1], r[2]);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
  function segGeom(rBot, rTop, len, seg) {
    var g = new THREE.CylinderGeometry(rTop, rBot, len, seg || 14, 1, false);
    g.translate(0, len / 2, 0);
    return g;
  }
  function meshOf(g, mat) {
    var m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // ---------------------------------------------------------------- coat texture
  function drawBlob(g, cx, cy, pts, fill, edge, edgeW) {
    g.beginPath();
    for (var j = 0; j < pts.length; j++) {
      var x = cx + pts[j][0], y = cy + pts[j][1];
      if (j === 0) { g.moveTo(x, y); } else { g.lineTo(x, y); }
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = edgeW;
    g.strokeStyle = edge;
    g.stroke();
  }
  function makeCoatTexture(o) {
    var W = 1024, H = 512;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    var R = rng(o.seed);
    g.fillStyle = o.base;
    g.fillRect(0, 0, W, H);
    // soft mottling
    for (var k = 0; k < 260; k++) {
      g.globalAlpha = 0.04 + R() * 0.07;
      g.fillStyle = R() < 0.5 ? '#ffffff' : '#8a6a40';
      g.beginPath();
      g.arc(R() * W, R() * H, 4 + R() * 16, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    // irregular patches with dark outlines
    for (var i = 0; i < o.count; i++) {
      var cx = R() * W, cy = R() * H;
      var rad = o.rmin + R() * (o.rmax - o.rmin);
      var n = 7 + Math.floor(R() * 5), pts = [];
      var sq = 0.55 + R() * 0.6, rot = R() * TAU;
      for (var j = 0; j < n; j++) {
        var a = j / n * TAU, rr = rad * (0.62 + 0.6 * R());
        var px = Math.cos(a) * rr, py = Math.sin(a) * rr * sq;
        pts.push([px * Math.cos(rot) - py * Math.sin(rot), px * Math.sin(rot) + py * Math.cos(rot)]);
      }
      var col = o.patches[Math.floor(R() * o.patches.length)];
      var offs = [-W, 0, W];
      for (var q = 0; q < offs.length; q++) {
        drawBlob(g, cx + offs[q], cy, pts, col, o.edge, o.edgeW);
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // ---------------------------------------------------------------- animal rig
  function buildAnimal(scene, P) {
    var A = {
      P: P, drinkLag: P.drinkLag, Tc: P.Tc,
      path: P.name === 'calf' ? CALF_PATH : MOTHER_PATH,
      stumbleT: null, clamps: 0
    };
    var root = new THREE.Group();
    scene.add(root);
    var body = new THREE.Group();
    root.add(body);
    A.root = root;
    A.body = body;

    var tex = makeCoatTexture(P.coat);
    var skin = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.7 });
    var hoofM = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.55 });
    var eyeM = new THREE.MeshStandardMaterial({ color: 0x0b0a08, roughness: 0.3 });
    var s = P.headScale;

    // torso (chest + barrel + rump)
    body.add(ellipsoid(P.torso, skin, 0, 0, 0));
    body.add(ellipsoid([P.torso[0] * 0.9, P.torso[1] * 0.85, P.torso[2] * 0.7], skin, 0, -0.03, -P.torso[2] * 0.45));

    // legs: upper (hip->knee), lower (knee->ankle), hoof
    var hoofGeom = new THREE.CylinderGeometry(P.rAnkle * 1.15, P.rAnkle * 1.35, P.hoof, 12, 1, false);
    hoofGeom.translate(0, P.hoof / 2, 0);
    var legDefs = [
      { name: 'FL', hip: [P.hipX, P.hipY, P.hipZ], n: [P.hipX + 0.03, P.hipZ + P.footFwd], phase: 0.0, pole: [0, 0, 1], stumble: true },
      { name: 'HR', hip: [-P.hipX, P.hipY, -P.hipZ], n: [-(P.hipX + 0.03), -(P.hipZ + P.footFwd)], phase: 0.25, pole: [0, 0, -1] },
      { name: 'FR', hip: [-P.hipX, P.hipY, P.hipZ], n: [-(P.hipX + 0.03), P.hipZ + P.footFwd], phase: 0.5, pole: [0, 0, 1] },
      { name: 'HL', hip: [P.hipX, P.hipY, -P.hipZ], n: [P.hipX + 0.03, -(P.hipZ + P.footFwd)], phase: 0.75, pole: [0, 0, -1] }
    ];
    A.legs = legDefs.map(function (d) {
      var pivot = new THREE.Group();
      pivot.position.set(d.hip[0], d.hip[1], d.hip[2]);
      body.add(pivot);
      var upper = meshOf(segGeom(P.rHip, P.rKnee, P.upper, 16), skin);
      pivot.add(upper);
      var kneeG = new THREE.Group();
      kneeG.position.set(0, P.upper, 0);
      pivot.add(kneeG);
      pivot.add(ellipsoid([P.rKnee * 1.25, P.rKnee * 1.1, P.rKnee * 1.25], skin, 0, P.upper, 0));
      var lower = meshOf(segGeom(P.rKnee, P.rAnkle, P.lower, 14), skin);
      kneeG.add(lower);
      var hoof = meshOf(hoofGeom, hoofM);
      body.add(hoof);
      return {
        name: d.name, hipV: new THREE.Vector3(d.hip[0], d.hip[1], d.hip[2]),
        n: d.n, phase: d.phase, stumble: !!d.stumble,
        pole: new THREE.Vector3(d.pole[0], d.pole[1], d.pole[2]),
        pivot: pivot, kneeG: kneeG, hoof: hoof, l1: P.upper, l2: P.lower
      };
    });

    // neck: four pivots, each tilted about X (positive = leaning forward/down)
    A.neckJ = [];
    for (var i = 0; i < 4; i++) {
      var J = new THREE.Group();
      if (i === 0) {
        J.position.set(P.neckBase[0], P.neckBase[1], P.neckBase[2]);
        body.add(J);
      } else {
        J.position.set(0, P.neckLen[i - 1], 0);
        A.neckJ[i - 1].add(J);
      }
      J.add(meshOf(segGeom(P.neckR[i], P.neckR[i + 1], P.neckLen[i], 16), skin));
      J.add(ellipsoid([P.neckR[i] * 1.02, P.neckR[i] * 1.02, P.neckR[i] * 1.02], skin, 0, 0, 0));
      A.neckJ.push(J);
    }

    // head (forward = +Z, mouth at P.mouth)
    var headG = new THREE.Group();
    headG.position.set(0, P.neckLen[3], 0);
    A.neckJ[3].add(headG);
    A.headG = headG;
    headG.add(ellipsoid([0.13 * s, 0.12 * s, 0.17 * s], skin, 0, 0.04 * s, 0.06 * s));          // skull
    headG.add(ellipsoid([0.08 * s, 0.075 * s, 0.20 * s], skin, 0, -0.04 * s, 0.30 * s));         // muzzle
    headG.add(ellipsoid([0.035 * s, 0.03 * s, 0.035 * s], dark, 0.035 * s, -0.10 * s, 0.50 * s)); // nostril-ish
    headG.add(ellipsoid([0.018 * s, 0.018 * s, 0.018 * s], eyeM, 0.12 * s, 0.08 * s, 0.02 * s));
    headG.add(ellipsoid([0.018 * s, 0.018 * s, 0.018 * s], eyeM, -0.12 * s, 0.08 * s, 0.02 * s));
    [1, -1].forEach(function (sd) {
      var ear = ellipsoid([0.085 * s, 0.03 * s, 0.045 * s], skin, sd * 0.15 * s, 0.07 * s, -0.04 * s);
      ear.rotation.z = sd * -0.5;
      headG.add(ear);
      // ossicones (horn-like, dark tip)
      var oss = meshOf(new THREE.CylinderGeometry(0.02 * s, 0.028 * s, P.ossicone, 10), skin);
      oss.position.set(sd * 0.05 * s, 0.14 * s + P.ossicone / 2, -0.02 * s);
      oss.rotation.z = -sd * 0.08;
      headG.add(oss);
      var knob = ellipsoid([0.03 * s, 0.03 * s, 0.03 * s], dark, sd * 0.05 * s, 0.14 * s + P.ossicone, -0.02 * s);
      headG.add(knob);
    });
    A.mouth = new THREE.Vector3(0, -0.09 * s, 0.47 * s);

    // tail
    var tailRoot = new THREE.Group();
    tailRoot.position.set(0, P.tail.y, -P.torso[2] * 0.92);
    body.add(tailRoot);
    A.tailRoot = tailRoot;
    A.tailJ = [];
    var segN = 5, segL = P.tail.len / segN;
    var parent = tailRoot;
    for (var ti = 0; ti < segN; ti++) {
      var tj = new THREE.Group();
      if (ti > 0) { tj.position.set(0, segL, 0); }
      tj.add(meshOf(segGeom(P.tail.r * (1 - ti * 0.12), P.tail.r * (1 - (ti + 1) * 0.12), segL, 8), dark));
      parent.add(tj);
      A.tailJ.push(tj);
      parent = tj;
    }
    for (var tu = 0; tu < 6; tu++) {
      var tuft = ellipsoid([0.02, 0.1, 0.02], dark, Math.cos(tu) * 0.02, segL + 0.05, Math.sin(tu) * 0.02);
      tuft.rotation.z = (tu - 2.5) * 0.12;
      A.tailJ[segN - 1].add(tuft);
    }
    A.tailRoot.rotation.x = P.tail.base;

    return A;
  }

  // ---------------------------------------------------------------- per-frame pose
  // Sets the complete pose of an animal at world time t and returns the mouth position.
  function evaluate(A, t) {
    var P = A.P;
    var tb = mod(t - A.drinkLag, LOOP);
    var s = bodyState(A, t);
    var dW = drinkW(tb);
    var spd = smooth(0.05, 0.3, s.speed);
    var H = lerp(P.H, P.Hdrink, dW);
    var bob = 0.02 * spd * Math.sin(4 * PI * t / A.Tc);
    // feet first: body height follows the average ground under the feet
    var contacts = A.legs.map(function (L) { return footPos(A, L, t); });
    var groundMean = 0;
    for (var ci = 0; ci < contacts.length; ci++) { groundMean += contacts[ci].y / contacts.length; }
    A.root.position.set(s.x, groundMean + H + bob, s.z);
    A.root.rotation.set(0, s.yaw, 0);
    A.body.rotation.set(stumblePitch(A, t), 0, 0);

    // neck and head: walking pose blended into the drinking pose, sipping, head bob
    var sip = 0.05 * Math.sin(TAU * (tb - 6.3) / 1.2) * smooth(6.0, 6.8, tb) * (1 - smooth(9.0, 9.5, tb));
    var walkBob = 0.06 * spd * Math.sin(TAU * t / A.Tc);
    for (var i = 0; i < 4; i++) {
      var a = lerp(P.walkNeck[i], P.drinkNeck[i], dW);
      if (i === 3) { a += 0.6 * sip; }
      A.neckJ[i].rotation.x = a;
    }
    A.headG.rotation.x = lerp(P.walkHead, P.drinkHead, dW) + sip + walkBob;

    // tail sway
    A.tailRoot.rotation.z = 0.22 * Math.sin(TAU * t / 3.3);
    for (var ti = 0; ti < A.tailJ.length; ti++) {
      A.tailJ[ti].rotation.x = 0.07 + 0.03 * Math.sin(TAU * t / 3.3 + ti);
    }

    A.root.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(A.body.matrixWorld).invert();
    var qU = new THREE.Quaternion(), qL = new THREE.Quaternion();
    for (var li = 0; li < A.legs.length; li++) {
      var L = A.legs[li];
      var c = contacts[li];
      var cl = new THREE.Vector3(c.x, c.y, c.z).applyMatrix4(inv);   // contact, body-local
      var ank = cl.clone();
      ank.y += P.hoof;
      var sol = ik2(L.hipV, ank, L.l1, L.l2, L.pole);
      if (sol.clamped) { A.clamps++; }
      var dU = sol.knee.clone().sub(L.hipV).normalize();
      var dL = sol.ankle.clone().sub(sol.knee).normalize();
      L.pivot.quaternion.setFromUnitVectors(Yax, dU);
      qU.copy(L.pivot.quaternion);
      qL.setFromUnitVectors(Yax, dL);
      L.kneeG.quaternion.copy(qU).invert().multiply(qL);
      L.hoof.position.copy(cl);
      L.contact = c;
      L.ankleLocal = sol.ankle;
      L.kneeLocal = sol.knee;
    }
    A.root.updateMatrixWorld(true);
    var mouth = A.mouth.clone().applyMatrix4(A.headG.matrixWorld);
    return { mouth: mouth };
  }

  // ---------------------------------------------------------------- world
  var W = {};   // world state exposed to the animation loop

  function makeGround() {
    var size = 60, seg = 220;
    var g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-PI / 2);
    var pos = g.attributes.position;
    var col = new Float32Array(pos.count * 3);
    var cWet = [0.33, 0.27, 0.19], cOchre = [0.74, 0.60, 0.38], cGrass = [0.60, 0.58, 0.34], cDry = [0.80, 0.68, 0.46];
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainH(x, z);
      pos.setY(i, h);
      var n = 0.5 + 0.5 * Math.sin(0.9 * x + 1.3 * Math.sin(0.7 * z)) * Math.cos(0.8 * z - 0.5 * x);
      var wet = 1 - smooth(0.02, 0.22, h);
      var c = [0, 0, 0];
      for (var k = 0; k < 3; k++) {
        c[k] = lerp(lerp(cOchre[k], cGrass[k], smooth(0.55, 0.85, n)), cDry[k], smooth(0.2, 0.0, n) * 0.5);
        c[k] = lerp(c[k], cWet[k], wet);
      }
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    var m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    m.receiveShadow = true;
    return m;
  }

  function makeWater() {
    var g = new THREE.PlaneGeometry(13, 11, 190, 160);
    g.rotateX(-PI / 2);
    var pos = g.attributes.position;
    var base = new Float32Array(pos.count * 2);
    for (var i = 0; i < pos.count; i++) { base[i * 2] = pos.getX(i); base[i * 2 + 1] = pos.getZ(i); }
    var m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      color: 0x2e5d66, roughness: 0.12, metalness: 0.05, transparent: false
    }));
    m.receiveShadow = true;
    m.userData.base = base;
    return m;
  }

  // Ripples: { t0, x, z, amp }. Expanding damped rings, periodic over the loop.
  var RIPPLE_LIFE = 4.5, RIPPLE_SPEED = 0.42;
  function waterHeightAt(x, z, t, events) {
    var h = 0;
    for (var e = 0; e < events.length; e++) {
      var ev = events[e];
      var dt = mod(t - ev.t0, LOOP);
      if (dt > RIPPLE_LIFE) { continue; }
      var dx = x - ev.x, dz = z - ev.z;
      var d = Math.sqrt(dx * dx + dz * dz);
      var sig = 0.05 + 0.03 * dt;
      var q = (d - RIPPLE_SPEED * dt) / sig;
      h += ev.amp * (1 - 2 * q * q) * Math.exp(-q * q) * Math.exp(-0.9 * dt) * (1 - Math.exp(-10 * dt));
    }
    return h;
  }
  function updateWater(t) {
    var m = W.water;
    var pos = m.geometry.attributes.position;
    var base = m.userData.base;
    var ev = W.events;
    // only events that are alive matter
    var alive = ev.filter(function (e) { return mod(t - e.t0, LOOP) < RIPPLE_LIFE; });
    for (var i = 0; i < pos.count; i++) {
      var x = base[i * 2], z = base[i * 2 + 1];
      var h = alive.length ? waterHeightAt(x, z, t, alive) : 0;
      pos.setY(i, h);
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }

  // Dripping from the mother's mouth while she lifts her head.
  var DRIP_TIMES = [9.7, 9.92, 10.14, 10.36, 10.58];
  var DRIP_G = GRAV;
  function dripLand(m) {
    var landY = terrainH(m.x, m.z) > 0 ? terrainH(m.x, m.z) : 0;
    return landY;
  }

  function buildEvents(mother, calf) {
    var events = [];
    var drops = [];
    // sips: mouths touch the water
    var sipsM = [7.1, 7.9, 8.7];
    var sipsC = [7.5, 8.3, 9.1];
    sipsM.forEach(function (tb) {
      var m = evaluate(mother, tb).mouth;
      events.push({ t0: tb, x: m.x, z: m.z, amp: 0.05, kind: 'sip', y: m.y });
    });
    sipsC.forEach(function (tb) {
      var t = tb + calf.drinkLag;
      var m = evaluate(calf, t).mouth;
      events.push({ t0: t, x: m.x, z: m.z, amp: 0.04, kind: 'sip', y: m.y });
    });
    // drips from the mother's mouth
    DRIP_TIMES.forEach(function (t) {
      var m = evaluate(mother, t).mouth;
      var landY = dripLand(m);
      var tl = Math.sqrt(2 * Math.max(m.y - landY, 0) / DRIP_G);
      drops.push({ t0: t, x: m.x, y0: m.y, z: m.z, landY: landY, tl: tl });
      if (terrainH(m.x, m.z) < 0) {
        events.push({ t0: t + tl, x: m.x, z: m.z, amp: 0.025, kind: 'drop' });
      }
    });
    return { events: events, drops: drops };
  }

  function findStumbleTime(A) {
    var leg = A.legs[0];
    var best = -1, bestT = 14.2;
    for (var tt = 13.6; tt <= 15.0; tt += 0.01) {
      var c = footPos(A, leg, tt);
      var lift = c.y - terrainH(c.x, c.z);
      if (lift > best) { best = lift; bestT = tt; }
    }
    return { t: bestT, lift: best };
  }

  // ---------------------------------------------------------------- scene build
  function buildWorld(scene) {
    // sky gradient as background
    var sc = document.createElement('canvas');
    sc.width = 4; sc.height = 256;
    var sg = sc.getContext('2d');
    var grd = sg.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, '#6f9cc6');
    grd.addColorStop(0.55, '#d6e2e8');
    grd.addColorStop(1.0, '#eadcb9');
    sg.fillStyle = grd;
    sg.fillRect(0, 0, 4, 256);
    var skyTex = new THREE.CanvasTexture(sc);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    scene.background = skyTex;
    scene.fog = new THREE.Fog(0xe2d6b8, 22, 65);

    var hemi = new THREE.HemisphereLight(0xcfe3ff, 0x8a6b3e, 1.0);
    scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff0d4, 2.4);
    sun.position.set(-9, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc2 = sun.shadow.camera;
    sc2.left = -11; sc2.right = 11; sc2.top = 11; sc2.bottom = -11; sc2.near = 1; sc2.far = 45;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);

    W.ground = makeGround();
    scene.add(W.ground);
    W.water = makeWater();
    scene.add(W.water);

    // animals
    W.mother = buildAnimal(scene, MOTHER);
    W.calf = buildAnimal(scene, CALF);

    // stumble: calf's front-left foot catches a low rock during its walk
    W.calf.stumbleT = null;
    var fs = findStumbleTime(W.calf);
    W.calf.stumbleT = fs.t;
    var pinned = footPos(W.calf, W.calf.legs[0], fs.t);
    W.stumbleInfo = { t: fs.t, lift: fs.lift, x: pinned.x, y: pinned.y, z: pinned.z };
    addRock(scene, pinned.x, pinned.z, pinned.y, 0.34, 0.14, 0);

    // ripples and drips
    var ev = buildEvents(W.mother, W.calf);
    W.events = ev.events;
    W.drops = ev.drops.map(function (d) {
      var m = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.85 })
      );
      m.visible = false;
      scene.add(m);
      d.mesh = m;
      return d;
    });

    // scatter rocks and bushes away from the paths and the pond
    var avoid = [];
    for (var t = 0; t < LOOP; t += 0.25) {
      avoid.push(MOTHER_PATH.pos(t));
      var cs = bodyState(W.calf, t);
      avoid.push({ x: cs.x, z: cs.z });
    }
    var R = rng(99);
    var tries = 0, placed = 0, rocks = 0, bushes = 0;
    while (tries < 4000 && (rocks < 26 || bushes < 26)) {
      tries++;
      var x = (R() - 0.5) * 34, z = (R() - 0.5) * 30;
      var h = terrainH(x, z);
      if (h < 0.15) { continue; }
      var near = avoid.some(function (p) { return Math.hypot(p.x - x, p.z - z) < 1.6; });
      if (near) { continue; }
      if (Math.hypot(x, z) < 4.5) { continue; }
      if (R() < 0.5 && rocks < 26) {
        addRock(scene, x, z, null, 0.12 + R() * 0.22, 0.1 + R() * 0.1, R() * 6.28);
        rocks++;
      } else if (bushes < 26) {
        addBush(scene, x, z, R);
        bushes++;
      }
      placed++;
    }
    // acacia-like trees on the horizon
    var R2 = rng(7);
    for (var k = 0; k < 9; k++) {
      var ang = k / 9 * TAU + R2() * 0.4;
      var rad = 17 + R2() * 6;
      addTree(scene, Math.cos(ang) * rad, Math.sin(ang) * rad, 0.9 + R2() * 0.4);
    }
  }

  // Rock: flattened sphere. If topY is given the rock top sits exactly there.
  function addRock(scene, x, z, topY, r, sy, yaw) {
    var h = terrainH(x, z);
    var geom = new THREE.SphereGeometry(1, 12, 8);
    var pos = geom.attributes.position;
    var rr = rng(Math.floor(x * 1000 + z * 37) >>> 0);
    for (var i = 0; i < pos.count; i++) {
      var s = 1 + (rr() - 0.5) * 0.25;
      pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s, pos.getZ(i) * s);
    }
    geom.computeVertexNormals();
    var rock = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0x8a7d6a, roughness: 0.95 }));
    rock.scale.set(r, sy, r);
    var cy = (topY !== null) ? topY - sy : h - 0.3 * sy;
    rock.position.set(x, cy, z);
    rock.rotation.y = yaw;
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    return rock;
  }

  function addBush(scene, x, z, R) {
    var h = terrainH(x, z);
    var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.22 + R() * 0.05, 0.35, 0.25 + R() * 0.08), roughness: 1 });
    var m = ellipsoid([0.5 + R() * 0.4, 0.35 + R() * 0.25, 0.5 + R() * 0.4], mat, x, h + 0.25, z);
    scene.add(m);
  }

  function addTree(scene, x, z, s) {
    var h = terrainH(x, z);
    var trunk = meshOf(new THREE.CylinderGeometry(0.12 * s, 0.22 * s, 3.4 * s, 8), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }));
    trunk.position.set(x, h + 1.7 * s, z);
    scene.add(trunk);
    var canopyMat = new THREE.MeshStandardMaterial({ color: 0x5f7040, roughness: 1 });
    var canopy = ellipsoid([2.3 * s, 0.7 * s, 2.0 * s], canopyMat, x, h + 3.9 * s, z);
    scene.add(canopy);
  }

  // ---------------------------------------------------------------- loop
  W.t = 0;
  function tick(t) {
    W.t = t;
    var m = evaluate(W.mother, t);
    evaluate(W.calf, t);
    updateWater(t);
    // drops
    W.drops.forEach(function (d) {
      var dt = mod(t - d.t0, LOOP);
      if (dt < d.tl) {
        d.mesh.visible = true;
        d.mesh.position.set(d.x, Math.max(d.y0 - 0.5 * DRIP_G * dt * dt, d.landY + 0.02), d.z);
      } else {
        d.mesh.visible = false;
      }
    });
    return m;
  }

  // Test hooks (no DOM needed)
  var api = {
    LOOP: LOOP, MOTHER: MOTHER, CALF: CALF,
    terrainH: terrainH, bodyState: bodyState,
    footPos: footPos, evaluate: evaluate, drinkW: drinkW, stumblePitch: stumblePitch,
    buildWorld: buildWorld, buildAnimal: buildAnimal, tick: tick, W: W, ik2: ik2
  };
  window.GiraffeScene = api;

  // ---------------------------------------------------------------- browser start
  function init() {
    var renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    buildWorld(scene);

    var camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 200);
    camera.position.set(-7.5, 3.6, 13.0);
    var controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(0.2, 1.35, 3.0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 3;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    var fixed = null;
    var q = new URLSearchParams(window.location.search);
    if (q.has('t')) { fixed = parseFloat(q.get('t')); }
    var t0 = performance.now();
    function frame(now) {
      var t = fixed !== null ? mod(fixed, LOOP) : mod((now - t0) / 1000, LOOP);
      tick(t);
      controls.update();
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (typeof document !== 'undefined' && document.body && !window.GIRAFFE_NO_INIT) {
    init();
  }
})();
