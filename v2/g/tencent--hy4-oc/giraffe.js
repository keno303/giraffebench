/* Procedural giraffe rig.  Adult and calf are built from two DIFFERENT sets of
   anatomical parameters (the calf is not a scaled copy of the mother).
   Joints are articulated Object3D pivots; legs are solved with 2-bone IK so
   stance hooves stay fixed in world space.  Neck is solved with CCD so the
   muzzle can reach the water surface exactly. */
'use strict';

var G = {};

G.ADULT = {
  name: 'mother', seed: 90210,
  shoulder: 2.72, bodyLen: 2.45, bodyRy: 0.74, bodyRz: 0.56,
  neckLen: 2.18, neckR0: 0.40, neckR1: 0.255, neckSegs: 4,
  headLen: 0.68, headW: 0.30, headH: 0.34, muzzleLen: 0.30, eyeR: 0.082,
  ossicone: 0.30, earLen: 0.31,
  legL1: 1.34, legL2: 1.24, hoofH: 0.16, legUpperR: 0.235, legLowerR: 0.118,
  legXf: 0.86, legXb: -0.86, legZ: 0.42,
  hipY: 2.60, tailLen: 0.92, maneLen: 0.155,
  stride: 1.92, stance: 0.70, lift: 0.26,
  spotCount: 178, spotSize: 40, roundSpots: 0,
  base: '#e3bd7e', patches: ['#935a2e', '#824820', '#9d6234', '#7c4523'], edge: '#65381d',
  repBody: [1, 1], repLeg: [1.55, 1.55],
  eyeIris: '#6a4423'
};

G.CALF = {
  name: 'calf', seed: 44771,
  shoulder: 1.60, bodyLen: 1.42, bodyRy: 0.47, bodyRz: 0.385,
  /* calf neck is short and thick compared with its very long legs */
  neckLen: 1.00, neckR0: 0.275, neckR1: 0.215, neckSegs: 3,
  /* proportionally larger head & eyes, blunter muzzle */
  headLen: 0.48, headW: 0.255, headH: 0.275, muzzleLen: 0.20, eyeR: 0.078,
  ossicone: 0.13, earLen: 0.255,
  legL1: 0.82, legL2: 0.74, hoofH: 0.11, legUpperR: 0.145, legLowerR: 0.082,
  legXf: 0.50, legXb: -0.50, legZ: 0.275,
  hipY: 1.52, tailLen: 0.50, maneLen: 0.105,
  stride: 1.10, stance: 0.72, lift: 0.17,
  spotCount: 205, spotSize: 29, roundSpots: 1,
  base: '#f0d099', patches: ['#b87a3d', '#c2884a', '#a96c33', '#c79355'], edge: '#96602f',
  repBody: [1.25, 1.25], repLeg: [1.9, 1.9],
  eyeIris: '#503019'
};

var DOWN = new THREE.Vector3(0, -1, 0);

G.coatMat = function (tex, rx, ry, ox, oy) {
  var t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.offset.set(ox || 0, oy || 0);
  t.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    map: t, vertexColors: true, roughness: 0.93, metalness: 0.0
  });
};

G.flat = function (color, rough, opts) {
  return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: rough === undefined ? 0.85 : rough }, opts || {}));
};

G.addMesh = function (parent, geo, mat, shadow) {
  var m = new THREE.Mesh(geo, mat);
  if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m);
  return m;
};

/* --------------------------------------------------------------- builder */
G.build = function (P) {
  var rig = { P: P, legs: [], neck: [], ears: [] };
  var coat = U.coatTexture({
    seed: P.seed, base: P.base, patches: P.patches, edge: P.edge,
    count: P.spotCount, size: P.spotSize, round: P.roundSpots
  });
  rig.coat = coat;
  var bodyTex = G.coatMat(coat, P.repBody[0], P.repBody[1], 0.03, 0.07);
  var legTex = G.coatMat(coat, P.repLeg[0], P.repLeg[1], 0.31, 0.42);
  /* small-spot variant for the rounded shoulder/haunch blend volumes */
  var blendTex = G.coatMat(coat, 4, 4, 0.15, 0.25);
  rig.bodyMat = bodyTex; rig.legMat = legTex;

  var dark = G.flat(0x3a2b20, 0.72);
  var jointMat = G.flat(P.name === 'calf' ? 0xdcb98a : 0xc39a67, 0.92);
  var darker = G.flat(0x241a14, 0.55);
  var maneMat = G.flat(P.name === 'calf' ? 0x6b432a : 0x47291a, 0.95);
  var muzzleMat = G.flat(P.name === 'calf' ? 0x6b4a33 : 0x5a3a27, 0.82);
  var eyeMat = G.flat(0x140e0a, 0.18);
  var irisMat = G.flat(P.eyeIris, 0.35);
  var glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  var root = new THREE.Object3D();
  var body = new THREE.Object3D();
  root.add(body);
  rig.root = root; rig.body = body;

  /* ---- torso: lofted barrel, deep chest, sloping back, rounded ends ---- */
  var bcY = P.shoulder - P.bodyRy * 0.80;
  var n = 15, pts = [], rs = [], i, t, x, f;
  for (i = 0; i < n; i++) {
    t = i / (n - 1);
    x = -P.bodyLen * 0.5 + t * P.bodyLen;
    f = Math.pow(Math.sin(Math.PI * (0.055 + 0.89 * t)), 0.42);
    var chest = 0.80 + 0.26 * U.smooth((t - 0.25) / 0.7);
    var ry = P.bodyRy * f * chest;
    var rz = P.bodyRz * f * (0.86 + 0.14 * Math.sin(Math.PI * t));
    var cy = bcY + 0.13 * (t - 0.45) + 0.035 * Math.sin(Math.PI * t);
    pts.push([x, cy, 0]); rs.push([ry, rz]);
  }
  G.addMesh(body, U.loft(pts, rs, 'x', 20, 0.13), bodyTex);

  /* shoulder hump & haunch volumes for a less tubular silhouette */
  var hump = U.ball(0.45 * P.bodyRy * 1.6, 0.44 * P.bodyRy, 0.92 * P.bodyRz, blendTex, 14, 10);
  hump.position.set(P.legXf * 0.82, bcY + 0.20 * P.bodyRy, 0);
  body.add(hump);
  var haunch = U.ball(0.40 * P.bodyRy * 1.5, 0.40 * P.bodyRy, 0.90 * P.bodyRz, blendTex, 14, 10);
  haunch.position.set(P.legXb * 0.82, bcY - 0.03, 0);
  body.add(haunch);
  /* withers blend: softens the neck / shoulder junction */
  var withers = U.ball(P.bodyRy * 0.82, P.bodyRy * 0.66, P.bodyRz * 0.92, blendTex, 16, 12);
  withers.position.set(P.bodyLen * 0.5 - 0.24 * (P.bodyLen / 2.45), bcY + P.bodyRy * 0.68, 0);
  body.add(withers);

  /* ---- neck: articulated segments, each its own loft + mane ridge ---- */
  var segLen = P.neckLen / P.neckSegs;
  var attach = new THREE.Object3D();
  attach.position.set(P.bodyLen * 0.5 - 0.24 * (P.bodyLen / 2.45), bcY + P.bodyRy * 0.70, 0);
  body.add(attach);
  rig.neckAttach = attach;
  var parent = attach;
  for (i = 0; i < P.neckSegs; i++) {
    var joint = new THREE.Object3D();
    parent.add(joint);
    var q0 = i / P.neckSegs, q1 = (i + 1) / P.neckSegs;
    var np = [], nr = [], k, m = 7;
    for (k = 0; k < m; k++) {
      var u = k / (m - 1);
      var frac = q0 + u * (q1 - q0);
      var rad = U.lerp(P.neckR0, P.neckR1, frac) * (1 + 0.035 * Math.sin(frac * 9));
      np.push([0, u * segLen, 0]);
      nr.push([rad * 0.96, rad * 0.80]);
    }
    /* slight widening at the base of the neck */
    nr[0][0] *= 1.10; nr[0][1] *= 1.08;
    var nmat = G.coatMat(coat, 1, 1 / P.neckSegs * P.repBody[1], 0.12, q0 * P.repBody[1]);
    G.addMesh(joint, U.loft(np, nr, 'y', 16, 0.10), nmat);
    /* stiff mane hairs on the dorsal (rear) edge of the neck */
    var hairs = Math.round(segLen / 0.115) + 2;
    for (var h = 0; h < hairs; h++) {
      var hy = (h + 0.4) / hairs * segLen;
      var hr = U.lerp(P.neckR0, P.neckR1, q0 + (hy / segLen) * (q1 - q0));
      var hair = U.coneTuft(P.maneLen * (0.7 + 0.5 * U.hash2(i * 7 + h, P.seed)), P.name === 'calf' ? 0.028 : 0.038, maneMat, 6);
      hair.rotation.z = -Math.PI / 2 + 0.25;
      hair.position.set(-hr * 0.92, hy, 0);
      joint.add(hair);
    }
    var tip = new THREE.Object3D(); tip.position.set(0, segLen, 0); joint.add(tip);
    rig.neck.push({ joint: joint, tip: tip, len: segLen });
    parent = tip;
  }
  rig.neckTip = parent;

  /* ---- head (built along local +X = muzzle direction) ---- */
  var head = new THREE.Object3D();
  parent.add(head);
  rig.head = head;
  var hp = [], hr2 = [], hm = 11;
  for (i = 0; i < hm; i++) {
    var u2 = i / (hm - 1);
    var xx = -0.11 + u2 * P.headLen;
    var bulge = Math.pow(Math.sin(Math.PI * (0.10 + 0.80 * u2)), 0.55);
    var taper = U.lerp(1.0, 0.60, U.smooth((u2 - 0.35) / 0.65));
    hp.push([xx, 0.02 + 0.035 * u2, 0]);
    hr2.push([P.headH * bulge * (u2 < 0.42 ? 1 : 0.80) * taper + 0.025,
              P.headW * bulge * taper + 0.02]);
  }
  var headMat = G.coatMat(coat, 0.55, 0.55, 0.56, 0.18);
  G.addMesh(head, U.loft(hp, hr2, 'x', 16, 0.07), headMat);

  /* muzzle, lips, nostrils, mouth */
  var mz = U.ball(P.muzzleLen * 0.60, P.headH * 0.42, P.headW * 0.86, muzzleMat, 16, 12);
  mz.position.set(P.headLen - 0.012, -0.005, 0); head.add(mz);
  var lip = U.ball(P.muzzleLen * 0.44, P.headH * 0.16, P.headW * 0.72, G.flat(0x38261c, 0.7), 14, 10);
  lip.position.set(P.headLen - 0.005, -P.headH * 0.31, 0); head.add(lip);
  for (var sgn = -1; sgn <= 1; sgn += 2) {
    var nost = U.ball(0.052 * (P.headLen / 0.68), 0.029, 0.030, darker, 10, 8);
    nost.position.set(P.headLen + P.muzzleLen * 0.30, P.headH * 0.15, sgn * P.headW * 0.45);
    nost.rotation.z = 0.45; head.add(nost);
  }
  var mouth = G.addMesh(head, new THREE.BoxGeometry(P.muzzleLen * 0.75, 0.012, P.headW * 0.95), darker);
  mouth.position.set(P.headLen - 0.01, -P.headH * 0.24, 0);

  /* eyes with iris, pupil and catch-light; big in the calf */
  for (sgn = -1; sgn <= 1; sgn += 2) {
    var ex = P.headLen * 0.26, ey = P.headH * 0.36, ez = sgn * P.headW * 0.88;
    var eye = U.ball(P.eyeR, P.eyeR * 1.05, P.eyeR * 0.60, eyeMat, 14, 12);
    eye.position.set(ex, ey, ez); head.add(eye);
    var iris = U.ball(P.eyeR * 0.62, P.eyeR * 0.66, P.eyeR * 0.36, irisMat, 12, 10);
    iris.position.set(ex + 0.008, ey, ez + sgn * P.eyeR * 0.42); head.add(iris);
    var pupil = U.ball(P.eyeR * 0.30, P.eyeR * 0.34, P.eyeR * 0.18, darker, 10, 8);
    pupil.position.set(ex + 0.016, ey, ez + sgn * P.eyeR * 0.68); head.add(pupil);
    var gl = U.ball(P.eyeR * 0.11, P.eyeR * 0.11, P.eyeR * 0.06, glintMat, 8, 6);
    gl.position.set(ex + 0.026, ey + P.eyeR * 0.28, ez + sgn * P.eyeR * 0.80); head.add(gl);
    /* upper lashes */
    for (var l = 0; l < 3; l++) {
      var lash = U.coneTuft(P.eyeR * 0.95, 0.008, maneMat, 5);
      lash.position.set(ex - 0.045 + l * 0.045, ey + P.eyeR * 0.82, ez + sgn * 0.005);
      lash.rotation.z = -0.55 - l * 0.18; lash.rotation.x = sgn * 0.4;
      head.add(lash);
    }
  }

  /* ears: leaf shaped, on pivots so they can twitch */
  for (sgn = -1; sgn <= 1; sgn += 2) {
    var ep = new THREE.Object3D();
    ep.position.set(-0.015, P.headH * 0.40, sgn * P.headW * 0.70);
    ep.rotation.x = sgn * 0.45;
    head.add(ep);
    var epts = [], ers = [], ee = 6;
    for (i = 0; i < ee; i++) {
      var eu = i / (ee - 1);
      epts.push([-0.02 - eu * P.earLen * 0.42, eu * P.earLen * 0.30, sgn * eu * P.earLen]);
      ers.push([P.earLen * (0.10 + 0.16 * Math.sin(Math.PI * Math.pow(eu, 0.8))) , 0.028]);
    }
    /* ear built along z-like direction: use a flattened loft on 'y' then rotate */
    var eg = U.loft(epts, ers, 'y', 10, 0.05);
    var earMesh = G.addMesh(ep, eg, G.coatMat(coat, 0.4, 0.4, 0.7, 0.6));
    earMesh.material.side = THREE.DoubleSide;
    var rim = U.ball(P.earLen * 0.09, 0.012, P.earLen * 0.13, G.flat(0x6a442b, 0.9), 8, 6);
    rim.position.set(-0.02 - P.earLen * 0.40, P.earLen * 0.29, sgn * P.earLen * 0.95);
    ep.add(rim);
    rig.ears.push({ pivot: ep, side: sgn });
  }

  /* ossicones: short in the calf, long with dark tufts in the adult */
  for (sgn = -1; sgn <= 1; sgn += 2) {
    var ox = -0.04, oz = sgn * P.headW * 0.46;
    var op = [], orr = [], oc = 5;
    for (i = 0; i < oc; i++) {
      var ou = i / (oc - 1);
      op.push([ox - ou * P.ossicone * 0.16, P.headH * 0.48 + ou * P.ossicone, oz + sgn * ou * P.ossicone * 0.10]);
      orr.push([U.lerp(P.headW * 0.15, P.headW * 0.10, ou), U.lerp(P.headW * 0.15, P.headW * 0.10, ou)]);
    }
    G.addMesh(head, U.loft(op, orr, 'y', 10, 0.05), G.coatMat(coat, 0.3, 0.3, 0.2, 0.8));
    var tuft = U.coneTuft(P.ossicone * (P.name === 'calf' ? 0.62 : 0.34), P.headW * 0.15, maneMat, 8);
    tuft.position.set(ox - P.ossicone * 0.16, P.headH * 0.48 + P.ossicone * 1.10, oz + sgn * P.ossicone * 0.10);
    tuft.rotation.z = Math.PI;
    head.add(tuft);
  }
  /* median bump (subtle, characteristic of giraffes) */
  var bump = U.ball(P.headW * 0.20, P.headW * 0.13, P.headW * 0.17, headMat, 10, 8);
  bump.position.set(0.06, P.headH * 0.56, 0); head.add(bump);

  var muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(P.headLen + P.muzzleLen * 0.34, -P.headH * 0.16, 0);
  head.add(muzzleAnchor);
  rig.muzzle = muzzleAnchor;

  /* ---- legs ---- */
  var legDefs = [
    { n: 'LF', f: 1, s: -1, x: P.legXf, ph: 0.00 },
    { n: 'LH', f: 0, s: -1, x: P.legXb, ph: 0.06 },
    { n: 'RF', f: 1, s: 1, x: P.legXf, ph: 0.50 },
    { n: 'RH', f: 0, s: 1, x: P.legXb, ph: 0.56 }
  ];
  for (i = 0; i < legDefs.length; i++) {
    var L = legDefs[i];
    var hip = new THREE.Object3D();
    hip.position.set(L.x, P.hipY, L.s * P.legZ);
    body.add(hip);
    /* upper leg (loft from bottom to top so winding stays correct) */
    var up = [], ur = [], uu, um = 8;
    for (k = 0; k < um; k++) {
      uu = k / (um - 1);
      up.push([0, -P.legL1 + uu * P.legL1, 0]);
      var rr = U.lerp(P.legLowerR * 1.06, P.legUpperR, Math.pow(uu, 0.75));
      ur.push([rr * (1.0 + 0.16 * (1 - uu)), rr]);
    }
    G.addMesh(hip, U.loft(up, ur, 'y', 12, 0.09), legTex);
    var knee = new THREE.Object3D(); knee.position.set(0, -P.legL1, 0); hip.add(knee);
    var kneeCap = U.ball(P.legLowerR * 1.30, P.legLowerR * 1.05, P.legLowerR * 1.25, jointMat, 10, 8);
    knee.add(kneeCap);
    var lo = [], lr = [];
    for (k = 0; k < um; k++) {
      uu = k / (um - 1);
      lo.push([0, -P.legL2 + uu * P.legL2, 0]);
      var r2 = U.lerp(P.legLowerR * 0.72, P.legLowerR * 1.12, Math.pow(uu, 1.6));
      lr.push([r2, r2 * 0.94]);
    }
    G.addMesh(knee, U.loft(lo, lr, 'y', 12, 0.08), legTex);
    var fet = new THREE.Object3D(); fet.position.set(0, -P.legL2, 0); knee.add(fet);
    var fetBall = U.ball(P.legLowerR * 0.86, P.legLowerR * 0.80, P.legLowerR * 0.86, jointMat, 10, 8);
    fet.add(fetBall);
    /* cloven hoof: two toes + dark hoof wall, bottom at -hoofH */
    var hh = P.hoofH, hw = P.legLowerR * 1.05;
    for (var toe = -1; toe <= 1; toe += 2) {
      var tp = [], tr = [], tc = 5;
      for (k = 0; k < tc; k++) {
        var tu = k / (tc - 1);
        tp.push([tu * hh * 0.22, -hh + tu * hh, toe * hw * 0.52]);
        tr.push([hw * (0.72 + 0.24 * (1 - tu)), hw * (0.48 + 0.05 * tu)]);
      }
      G.addMesh(fet, U.loft(tp, tr, 'y', 10, 0.0), dark);
    }
    var coronet = U.ball(hw * 0.95, hh * 0.30, hw * 0.98, dark, 10, 8);
    coronet.position.set(0, -hh * 0.84, 0); fet.add(coronet);

    rig.legs.push({
      name: L.n, front: L.f, side: L.s, ph: L.ph,
      hip: hip, knee: knee, fet: fet,
      l1: P.legL1, l2: P.legL2, hoofH: P.hoofH,
      neutral: new THREE.Vector3(L.x, 0, L.s * P.legZ),
      plant: new THREE.Vector3(), swingFrom: new THREE.Vector3(),
      foot: new THREE.Vector3(), inStance: true, settle: 0, override: null
    });
  }

  /* ---- tail ---- */
  var tail = new THREE.Object3D();
  tail.position.set(-P.bodyLen * 0.5 + 0.04, bcY + P.bodyRy * 0.34, 0);
  tail.rotation.z = -0.30;
  body.add(tail);
  var tp2 = [], tr2 = [], tm = 7;
  for (i = 0; i < tm; i++) {
    var vt = i / (tm - 1);
    tp2.push([0, -vt * P.tailLen, 0]);
    tr2.push([U.lerp(0.070, 0.028, vt) * (P.tailLen / 0.92 + 0.1), U.lerp(0.070, 0.028, vt) * (P.tailLen / 0.92 + 0.1)]);
  }
  G.addMesh(tail, U.loft(tp2, tr2, 'y', 9, 0.05), G.coatMat(coat, 0.5, 0.8, 0.82, 0.1));
  var tuft2 = U.coneTuft(P.tailLen * (P.name === 'calf' ? 0.42 : 0.36), 0.075 * (P.tailLen / 0.92 + 0.1), maneMat, 9);
  tuft2.position.set(0, -P.tailLen, 0); tail.add(tuft2);
  rig.tail = tail;
  rig.tailTuft = tuft2;

  return rig;
};

/* ------------------------------------------------------------ neck FK/CCD */
/* 2D sagittal coordinates in BODY frame: +X forward, +Y up. */
G.neckFK = function (P, pitches, nod) {
  var a = rigNeckAttach(P), segLen = P.neckLen / P.neckSegs;
  var x = a.x, y = a.y, ang = 0, origins = [];
  for (var i = 0; i < P.neckSegs; i++) {
    origins.push({ x: x, y: y });
    ang += pitches[i];
    x += Math.sin(ang) * segLen;
    y += Math.cos(ang) * segLen;
  }
  var mx = x + Math.cos(nod) * (P.headLen + P.muzzleLen * 0.34);
  var my = y + Math.sin(nod) * (P.headLen + P.muzzleLen * 0.34) - P.headH * 0.16;
  return { x: x, y: y, mx: mx, my: my, origins: origins, lean: ang };
};

function rigNeckAttach(P) {
  var bcY = P.shoulder - P.bodyRy * 0.80;
  return { x: P.bodyLen * 0.5 - 0.24 * (P.bodyLen / 2.45), y: bcY + P.bodyRy * 0.70 };
}

/* Smooth-arc neck solver: a single curvature k shared by all cervical joints
   plus the poll angle `nod`.  Two unknowns, solved by damped Gauss-Newton.
   Keeping the curvature shared avoids the spiral/uncoiled CCD solutions and
   produces the smooth forward-and-down arc a drinking giraffe really makes. */
G.solveNeck = function (P, targetBody, basePitches, nod0, out) {
  var n = P.neckSegs, i;
  var shape = [];
  for (i = 0; i < n; i++) shape.push(1 - 0.075 * i);
  var pitchesFor = function (k) {
    var a = [];
    for (var j = 0; j < n; j++) a.push(k * shape[j]);
    return a;
  };
  var k = (out.k === undefined) ? 0.86 : out.k;
  var nod = (out.nod === undefined) ? (nod0 - 0.9) : out.nod;
  var e = 0.012;
  for (var it = 0; it < 16; it++) {
    var f = G.neckFK(P, pitchesFor(k), nod);
    var ex = f.mx - targetBody.x, ey = f.my - targetBody.y;
    if (Math.hypot(ex, ey) < 0.008) break;
    var fk1 = G.neckFK(P, pitchesFor(k + e), nod), fk2 = G.neckFK(P, pitchesFor(k - e), nod);
    var fn1 = G.neckFK(P, pitchesFor(k), nod + e), fn2 = G.neckFK(P, pitchesFor(k), nod - e);
    var a = (fk1.mx - fk2.mx) / (2 * e), c = (fk1.my - fk2.my) / (2 * e);
    var b = (fn1.mx - fn2.mx) / (2 * e), d = (fn1.my - fn2.my) / (2 * e);
    var det = a * d - b * c;
    if (Math.abs(det) < 0.00001) break;
    var dk = (-ex * d + b * ey) / det;
    var dn = (-a * ey + ex * c) / det;
    k = U.clamp(k + U.clamp(dk, -0.28, 0.28), 0.16, 1.48);
    nod = U.clamp(nod + U.clamp(dn, -0.28, 0.28), -1.60, 0.30);
  }
  out.k = k; out.nod = nod;
  var pf = pitchesFor(k);
  for (i = 0; i < n; i++) out.pitches[i] = pf[i];
  return out;
};

/* --------------------------------------------------------------- leg IK */
var _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _v = new THREE.Vector3();

G.aimAt = function (obj, from, to, parentQuat) {
  _v.subVectors(to, from).normalize();
  var q = new THREE.Quaternion().setFromUnitVectors(DOWN, _v);
  if (parentQuat) obj.quaternion.copy(parentQuat.clone().invert().multiply(q));
  else obj.quaternion.copy(q);
  return q;
};

G.solveLeg = function (leg, hipWorld, footWorld, bodyQuat, backward) {
  var A = _v.set(footWorld.x, footWorld.y + leg.hoofH, footWorld.z).clone();
  var d = A.clone().sub(hipWorld);
  var len = d.length();
  var maxL = leg.l1 + leg.l2 - 0.002;
  if (len > maxL) { d.multiplyScalar(maxL / len); len = maxL; A.copy(hipWorld).add(d); }
  var u = d.clone().normalize();
  var a = (leg.l1 * leg.l1 - leg.l2 * leg.l2 + len * len) / (2 * len);
  var h = Math.sqrt(Math.max(0.0001, leg.l1 * leg.l1 - a * a));
  /* bend direction: knees point backwards, projected perpendicular to the leg */
  var bend = backward.clone().addScaledVector(u, -backward.dot(u));
  if (bend.lengthSq() < 0.0001) bend.set(0, 0, 1).addScaledVector(u, -u.z);
  bend.normalize();
  var K = hipWorld.clone().addScaledVector(u, a).addScaledVector(bend, h);
  var qHip = G.aimAt(leg.hip, hipWorld, K, bodyQuat);
  var qKnee = G.aimAt(leg.knee, K, A, qHip);
  /* hoof held upright: fetlock world orientation = identity */
  leg.fet.quaternion.copy(qKnee.clone().invert());
};

/* --------------------------------------------------------------- gait */
G.initGait = function (rig, pos, yaw) {
  rig.phase = 0;
  var fwd = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  var R = new THREE.Matrix4().makeRotationY(yaw);
  var half = rig.P.stride * rig.P.stance * 0.5;
  for (var i = 0; i < rig.legs.length; i++) {
    var L = rig.legs[i];
    var p = L.neutral.clone().applyMatrix4(R).add(pos).addScaledVector(fwd, half);
    p.y = U.terrainHeight(p.x, p.z) + 0.012;
    L.plant.copy(p); L.swingFrom.copy(p); L.foot.copy(p);
    L.inStance = true; L.settle = 0;
  }
};

G.updateGait = function (rig, dt, pos, yaw, speed, phases) {
  var P = rig.P, half = P.stride * P.stance * 0.5;
  var R = new THREE.Matrix4().makeRotationY(yaw);
  var fwd = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  rig.phase += (speed * dt) / P.stride;
  if (rig.phase > 4096) rig.phase -= 4096;
  var stopped = speed < 0.055;

  for (var i = 0; i < rig.legs.length; i++) {
    var L = rig.legs[i];
    var neutral = L.neutral.clone().applyMatrix4(R).add(pos);
    var swingTo = neutral.clone().addScaledVector(fwd, half);
    swingTo.y = U.terrainHeight(swingTo.x, swingTo.z) + 0.012;

    if (L.override) {
      /* airborne stumble step: explicit trajectory, no ground contact */
      var ov = L.override;
      var w = U.clamp(ov.w, 0, 1);
      L.foot.lerpVectors(ov.from, ov.to, U.smooth(w));
      L.foot.y += Math.sin(Math.PI * w) * ov.lift;
      L.foot.y = Math.max(L.foot.y, U.terrainHeight(L.foot.x, L.foot.z) + 0.035);
      L.inStance = false;
      continue;
    }

    if (stopped && !L.inStance) {
      /* animal halted mid-stride: lower that airborne hoof smoothly to its
         plant position instead of snapping it there */
      L.settle = Math.min(1, L.settle + dt / 0.28);
      L.foot.lerpVectors(L.swingFrom, swingTo, U.smooth(L.settle));
      L.foot.y = Math.max(L.foot.y, U.terrainHeight(L.foot.x, L.foot.z) + 0.02);
      if (L.settle >= 1) {
        L.inStance = true; L.settle = 0;
        L.plant.copy(swingTo); L.plant.y = U.terrainHeight(L.plant.x, L.plant.z) + 0.012;
        L.foot.copy(L.plant);
      }
      continue;
    }

    var u = ((rig.phase + L.ph) % 1 + 1) % 1;
    var wantStance = u < P.stance;

    if (wantStance) {
      if (!L.inStance) {
        /* replant exactly where the swing was aiming: no discontinuity */
        L.plant.copy(swingTo);
        L.plant.y = U.terrainHeight(L.plant.x, L.plant.z) + 0.012;
      }
      L.inStance = true;
      L.settle = 0;
      L.foot.copy(L.plant);           /* world-fixed hoof for the whole stance */
    } else {
      if (L.inStance) { L.swingFrom.copy(L.foot); L.settle = 0; }
      L.inStance = false;
      var sw = (u - P.stance) / (1 - P.stance);
      L.foot.lerpVectors(L.swingFrom, swingTo, U.smoother(sw));
      L.foot.y += Math.sin(Math.PI * sw) * P.lift;
      L.foot.y = Math.max(L.foot.y, U.terrainHeight(L.foot.x, L.foot.z) + 0.025);
    }
  }
};

/* ------------------------------------------------------------ pose update */
/* state: {pos, yaw, speed, bodyDrop, bodyPitch, bodyRoll, bob, nod, drink,
           neckTarget, drinkBlend, sway, stumble, t} */
G.update = function (rig, state, dt, tmp) {
  var P = rig.P, i;
  var pos = state.pos;
  rig.root.position.set(pos.x, pos.y, pos.z);
  rig.root.rotation.y = state.yaw;
  rig.body.position.y = state.bodyDrop + state.bob;
  rig.body.rotation.z = state.bodyPitch;
  rig.body.rotation.x = state.bodyRoll;

  /* neck: base pitches + breathing/sway, blended into a CCD solution that
     places the muzzle exactly on the water surface while drinking */
  var base = [];
  var totalBase = P.name === 'calf' ? 0.66 : 0.86;
  for (i = 0; i < P.neckSegs; i++) base.push(totalBase / P.neckSegs * (1 + 0.10 * Math.cos(i)));
  var pitches = base.slice();
  var nod = -0.10 + 0.045 * Math.sin(state.t * 1.15 + (P.name === 'calf' ? 2 : 0));
  if (state.drinkBlend > 0.001 && state.neckTarget) {
    /* transform the world target into body-frame sagittal coordinates */
    var c = Math.cos(-state.bodyPitch), s = Math.sin(-state.bodyPitch);
    var dx = state.neckTarget.s, dy = state.neckTarget.y - (state.bodyDrop + state.bob);
    var tb = { x: dx * c - dy * s, y: dx * s + dy * c };
    if (!rig.sol) rig.sol = { pitches: [0, 0, 0, 0], nod: -1.0 };
    var sol = G.solveNeck(P, tb, pitches, nod, rig.sol);
    for (i = 0; i < P.neckSegs; i++) pitches[i] = U.lerp(base[i], sol.pitches[i], state.drinkBlend);
    nod = U.lerp(nod, sol.nod, state.drinkBlend);
  }
  /* lateral sway of the neck, plus a flail during the stumble */
  var swx = state.sway || 0;
  var lean = 0;
  for (i = 0; i < P.neckSegs; i++) {
    rig.neck[i].joint.rotation.z = -pitches[i];
    rig.neck[i].joint.rotation.x = swx * (0.35 + 0.65 * (i + 1) / P.neckSegs);
    lean += pitches[i];
  }
  nod += state.nodOffset || 0;
  rig.head.rotation.z = lean + nod;
  rig.head.rotation.x = -swx * 0.35 + 0.02 * Math.sin(state.t * 0.9);
  rig.head.rotation.y = 0.05 * Math.sin(state.t * 0.63 + 1.0);

  /* ears twitch, tail swishes */
  for (i = 0; i < rig.ears.length; i++) {
    var e = rig.ears[i];
    e.pivot.rotation.z = 0.07 * Math.sin(state.t * 2.7 + i * 2.1) + (state.stumble || 0) * 0.22;
    e.pivot.rotation.y = 0.10 * Math.sin(state.t * 1.9 + i * 3.0);
  }
  rig.tail.rotation.z = -0.30 + 0.16 * Math.sin(state.t * 1.8) + (state.stumble || 0) * 0.3;
  rig.tail.rotation.x = 0.22 * Math.sin(state.t * 1.35 + 0.7);
  rig.tailTuft.rotation.x = 0.15 * Math.sin(state.t * 2.2);

  rig.root.updateMatrixWorld(true);

  /* planted-hoof gait followed by analytic two-bone IK */
  G.updateGait(rig, dt, pos, state.yaw, state.speed, null);
  var bodyQ = new THREE.Quaternion();
  rig.body.getWorldQuaternion(bodyQ);
  var backward = new THREE.Vector3(-Math.cos(state.yaw), 0, Math.sin(state.yaw));
  var hp = new THREE.Vector3();
  for (i = 0; i < rig.legs.length; i++) {
    var L = rig.legs[i];
    L.hip.getWorldPosition(hp);
    G.solveLeg(L, hp, L.foot, bodyQ, backward);
  }
  var mw = new THREE.Vector3();
  rig.muzzle.getWorldPosition(mw);
  rig.muzzleWorld = mw;
  return mw;
};
