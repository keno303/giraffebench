/* giraffe.js – procedural anatomy. Everything is lofted from hand-authored
   cross-sections and parented into a joint hierarchy that gait.js drives. */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util;

  var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };

  function std(o) { return new THREE.MeshStandardMaterial(o); }

  function mesh(geo, mat, parent, pos, rot, scale) {
    var m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  /* ellipsoid shorthand */
  function blob(parent, mat, pos, scale, seg) {
    var g = new THREE.SphereGeometry(1, seg || 16, seg ? Math.max(6, seg >> 1) : 12);
    return mesh(g, mat, parent, pos, null, scale);
  }

  /* ---------------------------------------------------------------- */
  GIR.buildGiraffe = function () {
    var T = GIR.textures;
    var texBody = T.coat({ seed: 7, cols: 8, rows: 8, size: 512 });
    var texNeck = T.coat({ seed: 19, cols: 6, rows: 8, size: 512 });
    var texHead = T.coat({ seed: 41, cols: 9, rows: 9, size: 512, dark: '#9c551e' });
    var texUpper = T.coat({ seed: 55, cols: 5, rows: 7, size: 256, gap: 0.2 });
    var texLower = T.leg({ seed: 61 });

    var matCoat = std({ map: texBody, color: texBody ? 0xffffff : 0xc98a45, roughness: 0.92, metalness: 0.0 });
    var matNeck = std({ map: texNeck, color: texNeck ? 0xffffff : 0xc98a45, roughness: 0.92 });
    var matHead = std({ map: texHead, color: texHead ? 0xffffff : 0xc98a45, roughness: 0.9 });
    var matUpper = std({ map: texUpper, color: texUpper ? 0xffffff : 0xc98a45, roughness: 0.92 });
    var matLower = std({ map: texLower, color: texLower ? 0xffffff : 0xefe6d4, roughness: 0.95 });
    var matHoof = std({ color: 0x3b332c, roughness: 0.55, metalness: 0.02 });
    var matDark = std({ color: 0x2e2118, roughness: 0.95 });          // mane, tuft
    var matOssi = std({ color: 0x5b4a38, roughness: 0.8 });
    var matEye = std({ color: 0x120c07, roughness: 0.18, metalness: 0.05 });
    var matEyeRing = std({ color: 0x6b4a26, roughness: 0.9 });
    var matMouth = std({ color: 0x2a1a12, roughness: 0.9 });
    var matLash = std({ color: 0x1a120b, roughness: 1 });

    var root = new THREE.Object3D();
    root.name = 'giraffe';
    var body = new THREE.Object3D();
    body.name = 'body';
    root.add(body);

    /* ---------------- torso ---------------- */
    var torsoSec = [
      { p: [-1.24, 2.80, 0], w: 0.10, h: 0.13 },
      { p: [-1.14, 2.82, 0], w: 0.24, h: 0.33 },
      { p: [-0.92, 2.84, 0], w: 0.34, h: 0.48 },
      { p: [-0.55, 2.85, 0], w: 0.36, h: 0.52 },
      { p: [-0.15, 2.86, 0], w: 0.35, h: 0.54 },
      { p: [0.25, 2.89, 0], w: 0.35, h: 0.55 },
      { p: [0.62, 2.94, 0], w: 0.34, h: 0.55 },
      { p: [0.85, 3.00, 0], w: 0.30, h: 0.50 },
      { p: [1.05, 3.06, 0], w: 0.23, h: 0.38 },
      { p: [1.20, 3.12, 0], w: 0.14, h: 0.24 },
      { p: [1.28, 3.15, 0], w: 0.07, h: 0.13 }
    ];
    mesh(U.makeLoft(U.roundEnds(torsoSec, 0.6), 22, { upHint: [0, 1, 0] }), matCoat, body);

    // withers hump + shoulder / haunch muscle masses
    blob(body, matCoat, [0.70, 3.16, 0], [0.30, 0.26, 0.26]);
    blob(body, matCoat, [0.74, 2.86, 0], [0.44, 0.56, 0.40]);   // shoulder
    blob(body, matCoat, [-0.88, 2.86, 0], [0.46, 0.54, 0.42]);  // haunch
    blob(body, matCoat, [0.98, 2.52, 0], [0.26, 0.30, 0.26]);   // brisket
    blob(body, matCoat, [-0.30, 2.44, 0], [0.55, 0.24, 0.33]);  // belly

    /* ---------------- neck ---------------- */
    var NECK_SEGS = 8, NECK_LEN = 0.26;
    var neckBase = new THREE.Object3D();
    neckBase.name = 'neckBase';
    neckBase.position.set(1.02, 3.22, 0);
    neckBase.rotation.z = -0.52;                 // lean forward
    body.add(neckBase);

    var neckSegs = [];
    var parent = neckBase;
    for (var i = 0; i < NECK_SEGS; i++) {
      var t0 = i / NECK_SEGS, t1 = (i + 1) / NECK_SEGS;
      var r0 = U.lerp(0.245, 0.125, t0), r1 = U.lerp(0.245, 0.125, t1);
      var h0 = U.lerp(0.275, 0.135, t0), h1 = U.lerp(0.275, 0.135, t1);
      var seg = new THREE.Object3D();
      seg.name = 'neck' + i;
      seg.position.y = i === 0 ? 0 : NECK_LEN;
      seg.userData.restZ = i === 0 ? 0 : 0.045;   // straightens towards the top
      seg.rotation.z = seg.userData.restZ;
      parent.add(seg);
      var sec = [
        { p: [0, 0, 0], w: r0, h: h0 },
        { p: [0, NECK_LEN * 0.5, 0], w: (r0 + r1) / 2, h: (h0 + h1) / 2 },
        { p: [0, NECK_LEN, 0], w: r1, h: h1 }
      ];
      mesh(U.makeLoft(sec, 16, { upHint: [0, 0, 1] }), matNeck, seg);
      // mane: a row of short bristles along the back of every segment
      var fin = new THREE.Object3D();
      fin.position.set(-r0 * 0.92, NECK_LEN * 0.5, 0);
      seg.add(fin);
      for (var b = 0; b < 5; b++) {
        var bt = b / 4;
        var bh = U.lerp(h0, h1, bt) * 2;
        mesh(new THREE.ConeGeometry(0.035, 0.11, 5), matDark, fin,
          [0, U.lerp(-NECK_LEN * 0.45, NECK_LEN * 0.45, bt), 0],
          [0, 0, Math.PI * 0.5], [1, 1, 1 + bh * 0.6]);
      }
      neckSegs.push(seg);
      parent = seg;
    }

    /* ---------------- head ---------------- */
    var head = new THREE.Object3D();
    head.name = 'head';
    head.position.y = NECK_LEN;
    head.rotation.z = 0.20;
    parent.add(head);

    var headSec = [
      { p: [0.00, 0.00, 0], w: 0.075, h: 0.085 },
      { p: [0.07, -0.005, 0], w: 0.115, h: 0.135 },
      { p: [0.17, -0.015, 0], w: 0.135, h: 0.155 },
      { p: [0.28, -0.030, 0], w: 0.115, h: 0.135 },
      { p: [0.39, -0.050, 0], w: 0.090, h: 0.105 },
      { p: [0.50, -0.065, 0], w: 0.078, h: 0.088 },
      { p: [0.58, -0.072, 0], w: 0.068, h: 0.076 },
      { p: [0.63, -0.075, 0], w: 0.040, h: 0.045 }
    ];
    mesh(U.makeLoft(U.roundEnds(headSec, 0.55), 18, { upHint: [0, 1, 0] }), matHead, head);

    // jaw / throat
    blob(head, matHead, [0.30, -0.10, 0], [0.16, 0.075, 0.10]);
    // brow ridges
    blob(head, matHead, [0.185, 0.075, 0.105], [0.075, 0.045, 0.055]);
    blob(head, matHead, [0.185, 0.075, -0.105], [0.075, 0.045, 0.055]);

    // ossicones
    [-1, 1].forEach(function (s) {
      var o = new THREE.Object3D();
      o.position.set(0.10, 0.13, 0.072 * s);
      o.rotation.x = 0.16 * s;
      o.rotation.z = -0.10;
      head.add(o);
      mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.17, 8), matOssi, o, [0, 0.085, 0]);
      blob(o, matOssi, [0, 0.175, 0], [0.042, 0.038, 0.042], 10);
    });

    // ears
    var ears = [];
    [-1, 1].forEach(function (s) {
      var e = new THREE.Object3D();
      e.position.set(0.045, 0.115, 0.115 * s);
      e.rotation.set(0.55 * s, -0.55 * s, 0.25);
      head.add(e);
      var m = blob(e, matHead, [0.02, 0.055, 0.03 * s], [0.055, 0.115, 0.035], 12);
      m.rotation.z = -0.25;
      // darker inner ear
      var inner = blob(e, matMouth, [0.03, 0.055, 0.045 * s], [0.03, 0.085, 0.02], 10);
      inner.rotation.z = -0.25;
      ears.push(e);
    });

    // eyes
    var eyes = [];
    [-1, 1].forEach(function (s) {
      var ring = blob(head, matEyeRing, [0.20, 0.045, 0.118 * s], [0.055, 0.05, 0.035], 12);
      var eye = blob(head, matEye, [0.205, 0.045, 0.135 * s], [0.036, 0.036, 0.028], 12);
      // lashes: a tiny dark lid above the eye
      var lid = mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
        matLash, head, [0.205, 0.052, 0.132 * s], [0.25, 0, 0], [0.042, 0.04, 0.03]);
      eyes.push({ eye: eye, lid: lid, ring: ring });
    });

    // nostrils + mouth line
    [-1, 1].forEach(function (s) {
      blob(head, matMouth, [0.565, -0.03, 0.045 * s], [0.028, 0.02, 0.016], 8);
      var line = mesh(new THREE.BoxGeometry(0.24, 0.012, 0.012), matMouth, head,
        [0.44, -0.088, 0.055 * s], [0, 0, -0.12]);
      line.castShadow = false;
    });
    // chin
    blob(head, matHead, [0.55, -0.10, 0], [0.05, 0.03, 0.05], 10);

    /* ---------------- tail ---------------- */
    var tailBase = new THREE.Object3D();
    tailBase.name = 'tailBase';
    tailBase.position.set(-1.20, 3.00, 0);
    tailBase.rotation.z = 2.35;                   // down and back
    body.add(tailBase);
    var tailSegs = [], tp = tailBase;
    for (var k = 0; k < 4; k++) {
      var ts = new THREE.Object3D();
      ts.position.y = k === 0 ? 0 : 0.20;
      ts.userData.restZ = k === 0 ? 0 : 0.10;
      ts.rotation.z = ts.userData.restZ;
      tp.add(ts);
      var rr = U.lerp(0.055, 0.028, k / 4);
      mesh(U.makeLoft([
        { p: [0, 0, 0], w: rr, h: rr },
        { p: [0, 0.20, 0], w: rr * 0.85, h: rr * 0.85 }
      ], 8, { upHint: [0, 0, 1] }), k < 2 ? matCoat : matDark, ts);
      tailSegs.push(ts);
      tp = ts;
    }
    var tuft = mesh(new THREE.ConeGeometry(0.055, 0.30, 8), matDark, tp, [0, 0.30, 0]);
    tuft.rotation.x = 0.001;

    /* ---------------- legs ---------------- */
    function makeLeg(cfg) {
      var hip = new THREE.Object3D();
      hip.name = cfg.name;
      hip.position.set(cfg.x, cfg.y, cfg.z);
      body.add(hip);

      var L1 = cfg.L1, L2 = cfg.L2;
      // upper segment: shoulder/thigh mass tapering into the knee
      var upSec = [
        { p: [0, 0, 0], w: cfg.rw0, h: cfg.rh0 },
        { p: [0, -L1 * 0.35, 0], w: cfg.rw0 * 0.78, h: cfg.rh0 * 0.78 },
        { p: [0, -L1 * 0.75, 0], w: U.lerp(cfg.rw0, cfg.rw1, 0.7), h: U.lerp(cfg.rh0, cfg.rh1, 0.7) },
        { p: [0, -L1, 0], w: cfg.rw1, h: cfg.rh1 }
      ];
      var upper = mesh(U.makeLoft(upSec, 14, { upHint: [0, 0, 1] }), matUpper, hip);

      var knee = new THREE.Object3D();
      knee.position.y = -L1;
      hip.add(knee);
      // knee knob
      blob(knee, matUpper, [0, 0.02, 0], [cfg.rw1 * 1.15, cfg.rh1 * 1.1, cfg.rw1 * 1.15], 10);

      var loSec = [
        { p: [0, 0, 0], w: cfg.rw1, h: cfg.rh1 },
        { p: [0, -L2 * 0.18, 0], w: cfg.rw1 * 0.86, h: cfg.rh1 * 0.86 },
        { p: [0, -L2 * 0.6, 0], w: cfg.rw2, h: cfg.rh2 },
        { p: [0, -L2 * 0.92, 0], w: cfg.rw2 * 1.05, h: cfg.rh2 * 1.1 },
        { p: [0, -L2, 0], w: cfg.rw2 * 1.1, h: cfg.rh2 * 1.15 }
      ];
      var lower = mesh(U.makeLoft(loSec, 12, { upHint: [0, 0, 1] }), cfg.upperHalf ? matUpper : matLower, knee);

      var foot = new THREE.Object3D();
      foot.position.y = -L2;
      knee.add(foot);
      // fetlock bulge just above the coronet
      blob(foot, cfg.upperHalf ? matUpper : matLower, [0, 0.17, 0], [cfg.rw2 * 1.2, cfg.rh2 * 1.2, cfg.rw2 * 1.2], 10);
      // hoof: bottom flush with the ground contact point (the IK target)
      var hoof = mesh(new THREE.CylinderGeometry(0.072, 0.094, 0.15, 12), matHoof, foot, [0, 0.075, 0]);
      hoof.scale.z = 1.05;
      mesh(new THREE.CylinderGeometry(0.096, 0.10, 0.03, 12), matHoof, foot, [0, 0.015, 0]);

      return {
        cfg: cfg, hip: hip, knee: knee, foot: foot,
        L1: L1, L2: L2,
        rest: V3(cfg.x, 0, cfg.z),
        pole: V3(cfg.pole, 0, cfg.z > 0 ? 0.10 : -0.10),
        phase: cfg.phase, name: cfg.name
      };
    }

    var legs = [
      makeLeg({ name: 'frontLeft', x: 0.72, y: 2.95, z: 0.30, L1: 1.65, L2: 1.50,
        rw0: 0.20, rh0: 0.24, rw1: 0.105, rh1: 0.115, rw2: 0.062, rh2: 0.062,
        pole: -1, phase: 0.00, upperHalf: false }),
      makeLeg({ name: 'frontRight', x: 0.72, y: 2.95, z: -0.30, L1: 1.65, L2: 1.50,
        rw0: 0.20, rh0: 0.24, rw1: 0.105, rh1: 0.115, rw2: 0.062, rh2: 0.062,
        pole: -1, phase: 0.50, upperHalf: false }),
      makeLeg({ name: 'hindLeft', x: -0.85, y: 2.90, z: 0.32, L1: 1.70, L2: 1.45,
        rw0: 0.26, rh0: 0.30, rw1: 0.115, rh1: 0.125, rw2: 0.062, rh2: 0.062,
        pole: -1, phase: 0.75, upperHalf: true }),
      makeLeg({ name: 'hindRight', x: -0.85, y: 2.90, z: -0.32, L1: 1.70, L2: 1.45,
        rw0: 0.26, rh0: 0.30, rw1: 0.115, rh1: 0.125, rw2: 0.062, rh2: 0.062,
        pole: -1, phase: 0.25, upperHalf: true })
    ];

    return {
      root: root, body: body, neckBase: neckBase, neckSegs: neckSegs, head: head,
      ears: ears, eyes: eyes, tailBase: tailBase, tailSegs: tailSegs, legs: legs,
      materials: { coat: matCoat, hoof: matHoof }
    };
  };

})(typeof window !== 'undefined' ? window : globalThis);
