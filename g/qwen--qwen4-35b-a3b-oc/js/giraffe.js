/* Procedural giraffe. Faces +X, walks in place (the world scrolls past).
   Hierarchy: root → body group, neck group (→ head), tail chain, 4 legs
   (hip → knee → hoof pivots). Gait is a pace-like lateral amble:
   same-side legs move nearly together, hind legs lag slightly — the
   characteristic giraffe/camel walk. */
window.Giraffe = (function () {
  'use strict';

  var STRIDE_DUTY = 0.62;          // fraction of cycle a foot is on the ground

  function build(opts) {
    opts = opts || {};
    var aniso = opts.maxAniso || 4;

    /* ---------- materials ---------- */
    function coatMat(o, rx, ry) {
      var tex = GTex.coat(o);
      tex.repeat.set(rx, ry);
      tex.anisotropy = aniso;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, metalness: 0 });
    }
    var matBody = coatMat({ spotCount: 14, spotR: [40, 80] }, 2.2, 1.2);
    var matHead = coatMat({ spotCount: 16, spotR: [26, 48] }, 1.6, 1.2);
    var matThigh = coatMat({ spotCount: 18, spotR: [35, 60], legTop: true }, 1, 1.6);
    var matShin = coatMat({ spotCount: 0, base: '#e9dcc0',
      mottle: ['#e2d2b2', '#efe4c8', '#dccba8'] }, 1, 1.5);
    var matMane = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 1 });
    var matTuft = new THREE.MeshStandardMaterial({ color: 0x2f2115, roughness: 1 });
    var matHoof = new THREE.MeshStandardMaterial({ color: 0x33291f, roughness: 0.55 });
    var matKnob = new THREE.MeshStandardMaterial({ color: 0x3a281a, roughness: 0.8 });
    var matEye = new THREE.MeshStandardMaterial({ color: 0x201410, roughness: 0.15 });
    var matNostril = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.9 });
    var matEarIn = new THREE.MeshStandardMaterial({ color: 0xd9c0a2, roughness: 0.95 });

    var root = new THREE.Group();
    var bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    function mesh(geo, mat, x, y, z) {
      var m = new THREE.Mesh(geo, mat);
      if (x !== undefined) m.position.set(x, y, z);
      return m;
    }
    function ellipsoid(rx, ry, rz, mat, x, y, z, seg) {
      var m = mesh(new THREE.SphereGeometry(1, seg || 22, seg ? seg - 4 : 16), mat, x, y, z);
      m.scale.set(rx, ry, rz);
      return m;
    }

    /* ---------- torso (deformed ellipsoid + withers & chest bumps) ---------- */
    var bodyGeo = new THREE.SphereGeometry(1, 40, 28);
    (function deform(g) {
      var p = g.attributes.position, v = new THREE.Vector3();
      for (var i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        v.x *= 1.06; v.y *= 0.55; v.z *= 0.45;
        var rear = Math.min(1, Math.max(0, -v.x / 1.06));   // 0 front … 1 rear
        v.z *= 1 - 0.22 * rear;
        v.y *= 1 - 0.10 * rear;
        if (v.y < 0) v.y *= 1 - 0.18 * rear;                // belly lifts to rear
        p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
    })(bodyGeo);
    var torso = mesh(bodyGeo, matBody, 0, 2.28, 0);
    torso.rotation.z = 0.06;                                // withers higher than hips
    bodyGroup.add(torso);
    bodyGroup.add(ellipsoid(0.30, 0.15, 0.22, matBody, 0.42, 2.72, 0));   // withers
    bodyGroup.add(ellipsoid(0.20, 0.26, 0.24, matBody, 0.52, 2.06, 0));   // chest

    /* ---------- neck: overlapping tapered cylinders along a curve ---------- */
    var neckGroup = new THREE.Group();
    neckGroup.position.set(0.5, 2.4, 0);                    // base inside shoulder
    root.add(neckGroup);

    var neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.00, 0.00, 0),
      new THREE.Vector3(0.10, 0.45, 0),
      new THREE.Vector3(0.22, 0.95, 0),
      new THREE.Vector3(0.34, 1.45, 0),
      new THREE.Vector3(0.44, 1.90, 0),
      new THREE.Vector3(0.50, 2.20, 0),
      new THREE.Vector3(0.52, 2.42, 0)
    ]);
    function neckR(t) { return 0.14 + 0.19 * Math.pow(1 - t, 1.25); }

    var NS = 14;
    for (var i = 0; i < NS; i++) {
      var t0 = i / NS, t1 = (i + 1) / NS;
      var p0 = neckCurve.getPointAt(t0), p1 = neckCurve.getPointAt(t1);
      var mid = p0.clone().add(p1).multiplyScalar(0.5);
      var dir = p1.clone().sub(p0);
      var len = dir.length() * 1.10;                        // overlap joints
      var tex = GTex.coat({ spotCount: 12, spotR: [50, 90] });
      tex.repeat.set(2, 0.32);                              // keep spots ~round
      tex.offset.set(Math.random(), Math.random() * 3);     // vary per segment
      tex.anisotropy = aniso;
      var segMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93 });
      var cyl = mesh(new THREE.CylinderGeometry(neckR(t1), neckR(t0), len, 12, 1),
        segMat, mid.x, mid.y, mid.z);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      neckGroup.add(cyl);
      if (i < NS - 1) {
        neckGroup.add(mesh(new THREE.SphereGeometry(neckR(t1) * 1.04, 12, 10),
          segMat, p1.x, p1.y, p1.z));
      }
    }

    /* mane along the dorsal (back) edge of the neck */
    for (var k = 0; k < 16; k++) {
      var t = 0.06 + (k / 15) * 0.91;
      var p = neckCurve.getPointAt(t), T = neckCurve.getTangentAt(t);
      var up = new THREE.Vector3(-T.y, T.x, 0).normalize();
      var zAx = new THREE.Vector3(0, 0, -1);
      var m = new THREE.Matrix4().makeBasis(up, T, zAx);
      var q = new THREE.Quaternion().setFromRotationMatrix(m);
      var piece = mesh(new THREE.BoxGeometry(0.14, 0.22, 0.08), matMane);
      piece.position.copy(p).addScaledVector(up, neckR(t) * 1.0);
      piece.quaternion.copy(q);
      piece.rotateY((Math.random() - 0.5) * 0.5);
      var s = 1 - 0.35 * t;
      piece.scale.set(s, s, s);
      neckGroup.add(piece);
    }

    /* ---------- head ---------- */
    var headGroup = new THREE.Group();
    headGroup.position.copy(neckCurve.getPointAt(1));
    headGroup.rotation.z = -0.12;
    neckGroup.add(headGroup);

    headGroup.add(ellipsoid(0.28, 0.24, 0.20, matHead, 0.02, 0, 0));        // skull
    headGroup.add(ellipsoid(0.26, 0.17, 0.16, matHead, 0.30, -0.08, 0));    // muzzle
    headGroup.add(ellipsoid(0.17, 0.09, 0.11, matHead, 0.26, -0.16, 0));    // jaw
    headGroup.add(ellipsoid(0.14, 0.10, 0.15, matHead, 0.06, 0.12, 0));     // forehead
    var mouth = mesh(new THREE.BoxGeometry(0.12, 0.014, 0.10), matNostril,
      0.40, -0.155, 0);
    mouth.rotation.z = 0.15;
    headGroup.add(mouth);

    [-1, 1].forEach(function (s) {
      var nostril = mesh(new THREE.SphereGeometry(1, 10, 8), matNostril,
        0.47, -0.01, 0.06 * s);
      nostril.scale.set(0.035, 0.025, 0.03);
      headGroup.add(nostril);
      var eye = mesh(new THREE.SphereGeometry(0.075, 14, 12), matEye,
        0.14, 0.06, 0.155 * s);
      headGroup.add(eye);
      headGroup.userData[s > 0 ? 'eyeL' : 'eyeR'] = eye;
      headGroup.add(ellipsoid(0.09, 0.035, 0.055, matHead, 0.13, 0.125, 0.155 * s));

      // ear
      var ear = new THREE.Group();
      ear.position.set(-0.03, 0.17, 0.15 * s);
      ear.rotation.x = 0.6 * s;
      ear.rotation.z = -0.25;
      var disc = mesh(new THREE.SphereGeometry(1, 14, 10), matHead);
      disc.scale.set(0.085, 0.19, 0.045);
      ear.add(disc);
      var inner = mesh(new THREE.SphereGeometry(1, 12, 8), matEarIn);
      inner.scale.set(0.06, 0.145, 0.03);
      inner.position.z = -0.02 * s;
      ear.add(inner);
      headGroup.add(ear);
      headGroup.userData[s > 0 ? 'earL' : 'earR'] = ear;
      ear.userData.baseRotX = ear.rotation.x;

      // ossicone
      var oss = new THREE.Group();
      oss.position.set(0.0, 0.19, 0.07 * s);
      oss.rotation.x = 0.22 * s;
      oss.rotation.z = 0.06;
      oss.add(mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.16, 8), matHead, 0, 0.08, 0));
      oss.add(mesh(new THREE.SphereGeometry(0.052, 12, 10), matKnob, 0, 0.175, 0));
      headGroup.add(oss);
    });

    /* ---------- tail (3-segment chain + tuft) ---------- */
    var tailGroup = new THREE.Group();
    tailGroup.position.set(-0.92, 2.42, 0);
    tailGroup.rotation.z = -0.15;
    root.add(tailGroup);
    var tailSegs = [];
    (function buildTail() {
      var parent = tailGroup;
      var dims = [[0.055, 0.042, 0.50], [0.042, 0.030, 0.45], [0.030, 0.020, 0.35]];
      for (var i = 0; i < 3; i++) {
        var g = new THREE.Group();
        g.position.y = i === 0 ? 0 : -dims[i - 1][2];
        g.add(mesh(new THREE.CylinderGeometry(dims[i][1], dims[i][0], dims[i][2], 8),
          matBody, 0, -dims[i][2] / 2, 0));
        parent.add(g);
        parent = g;
        tailSegs.push(g);
      }
      var tuft = mesh(new THREE.SphereGeometry(1, 12, 10), matTuft, 0, -0.42, 0);
      tuft.scale.set(0.07, 0.16, 0.07);
      parent.add(tuft);
    })();

    /* ---------- legs ---------- */
    function buildLeg(cfg) {
      var rootG = new THREE.Group();
      rootG.position.set(cfg.x, cfg.hipY, cfg.z);
      var hip = new THREE.Group();
      rootG.add(hip);
      hip.add(mesh(new THREE.CylinderGeometry(cfg.rUTop, cfg.rUBot, cfg.upperLen, 12),
        matThigh, 0, -cfg.upperLen / 2, 0));
      var knee = new THREE.Group();
      knee.position.y = -cfg.upperLen;
      hip.add(knee);
      knee.add(mesh(new THREE.SphereGeometry(cfg.rUBot * 1.06, 12, 10), matShin, 0, 0, 0));
      knee.add(mesh(new THREE.CylinderGeometry(cfg.rLTop, cfg.rLBot, cfg.lowerLen, 10),
        matShin, 0, -cfg.lowerLen / 2, 0));
      var hoof = new THREE.Group();
      hoof.position.y = -cfg.lowerLen;
      knee.add(hoof);
      hoof.add(mesh(new THREE.CylinderGeometry(cfg.rLBot * 1.35, cfg.rLBot * 1.65,
        cfg.hoofH, 10), matHoof, 0, -cfg.hoofH / 2, 0));
      root.add(rootG);
      return { root: rootG, hip: hip, knee: knee, cfg: cfg, baseHipY: cfg.hipY };
    }

    var legDefs = [
      // order matches the UI dots: FR, HR, FL, HL
      { name: 'FR', x: 0.50, z: 0.28, hipY: 2.52, upperLen: 1.22, lowerLen: 1.18,
        hoofH: 0.15, rUTop: 0.160, rUBot: 0.095, rLTop: 0.075, rLBot: 0.055,
        restHip: 0.00, restKnee: 0.12, swingKnee: 0.85, amp: 0.28, offset: 0.00 },
      { name: 'HR', x: -0.55, z: 0.30, hipY: 2.43, upperLen: 1.22, lowerLen: 1.18,
        hoofH: 0.15, rUTop: 0.190, rUBot: 0.100, rLTop: 0.072, rLBot: 0.055,
        restHip: 0.32, restKnee: 0.62, swingKnee: 0.90, amp: 0.24, offset: 0.06 },
      { name: 'FL', x: 0.50, z: -0.28, hipY: 2.52, upperLen: 1.22, lowerLen: 1.18,
        hoofH: 0.15, rUTop: 0.160, rUBot: 0.095, rLTop: 0.075, rLBot: 0.055,
        restHip: 0.00, restKnee: 0.12, swingKnee: 0.85, amp: 0.28, offset: 0.50 },
      { name: 'HL', x: -0.55, z: -0.30, hipY: 2.43, upperLen: 1.22, lowerLen: 1.18,
        hoofH: 0.15, rUTop: 0.190, rUBot: 0.100, rLTop: 0.072, rLBot: 0.055,
        restHip: 0.32, restKnee: 0.62, swingKnee: 0.90, amp: 0.24, offset: 0.56 }
    ];
    var legs = legDefs.map(buildLeg);

    /* ---------- animation state ---------- */
    var nextSwish = 4 + Math.random() * 6, swishT = -1;
    var nextTwitch = 2 + Math.random() * 4, twitchT = -1, twitchSide = 1;
    var nextBlink = 3 + Math.random() * 4, blinkT = -1;

    function poseLeg(leg, phase, walk) {
      var cfg = leg.cfg;
      var u = (phase + cfg.offset) % 1;
      var hipA, kneeA;
      if (u < STRIDE_DUTY) {                       // stance: foot travels back
        var s = u / STRIDE_DUTY;
        hipA = cfg.amp * Math.cos(s * Math.PI);
        kneeA = cfg.restKnee;
      } else {                                     // swing: foot lifts & folds
        var s2 = (u - STRIDE_DUTY) / (1 - STRIDE_DUTY);
        var e = s2 * s2 * (3 - 2 * s2);
        hipA = THREE.MathUtils.lerp(-cfg.amp, cfg.amp, e);
        kneeA = cfg.restKnee + cfg.swingKnee *
          Math.sin(Math.min(s2 * 1.15, 1) * Math.PI);
      }
      var hipT = THREE.MathUtils.lerp(cfg.restHip, cfg.restHip + hipA, walk);
      var kneeT = THREE.MathUtils.lerp(cfg.restKnee, kneeA, walk);
      leg.hip.rotation.z = hipT;
      leg.knee.rotation.z = -kneeT;
      // keep the hoof near the ground through the stance arc
      var L = cfg.upperLen + cfg.lowerLen;
      var swing = walk > 0.01 ? hipT - cfg.restHip : 0;
      leg.root.position.y = leg.baseHipY - L * (1 - Math.cos(swing)) * 0.85 * walk;
      return u < STRIDE_DUTY;
    }

    function update(phase, time, walk, dt) {
      var stances = legs.map(function (leg) { return poseLeg(leg, phase, walk); });

      // body bob / sway / breathing
      root.position.y = walk * 0.018 * (0.5 + 0.5 * Math.sin(4 * Math.PI * phase + 0.6));
      root.rotation.x = walk * 0.02 * Math.sin(2 * Math.PI * phase) + 0.004 * Math.sin(time * 0.7);
      root.rotation.z = walk * 0.01 * Math.sin(4 * Math.PI * phase + 1.2);
      var br = Math.sin(time * 1.15);
      bodyGroup.scale.set(1 + 0.005 * br, 1 + 0.007 * Math.sin(time * 1.15 + 0.4), 1);

      // neck sway; head counter-rotates to stay steady (typical giraffe walk)
      neckGroup.rotation.z = walk * (0.03 * Math.sin(4 * Math.PI * phase + 1.0) +
        0.012 * Math.sin(time * 0.5)) + (1 - walk) * 0.01 * Math.sin(time * 0.8);
      neckGroup.rotation.y = walk * 0.02 * Math.sin(Math.PI * phase + 0.3);
      headGroup.rotation.z = -0.12 - neckGroup.rotation.z * 0.85 +
        0.025 * Math.sin(4 * Math.PI * phase + 2.0) * walk;
      headGroup.rotation.y = -neckGroup.rotation.y * 0.6 +
        0.03 * Math.sin(time * 0.33) * (1 - walk * 0.5);

      // tail sway + occasional swish
      if (swishT < 0 && time > nextSwish) { swishT = 0; }
      if (swishT >= 0) {
        swishT += dt;
        if (swishT > 1.6) { swishT = -1; nextSwish = time + 5 + Math.random() * 7; }
      }
      var swish = swishT >= 0 ? Math.sin(Math.PI * Math.min(1, swishT / 1.6)) * 0.22 : 0;
      var w1 = 2 * Math.PI * phase * 0.5;
      tailSegs[0].rotation.z = -0.03 + 0.05 * Math.sin(w1 + 0.2) + swish * 0.18;
      tailSegs[0].rotation.x = 0.04 * Math.sin(2 * Math.PI * phase + 1.0);
      tailSegs[1].rotation.z = 0.06 * Math.sin(w1 + 0.9) + swish * 0.6;
      tailSegs[1].rotation.x = 0.05 * Math.sin(2 * Math.PI * phase + 1.6);
      tailSegs[2].rotation.z = 0.07 * Math.sin(w1 + 1.6) + swish * 0.8;
      tailSegs[2].rotation.x = 0.06 * Math.sin(2 * Math.PI * phase + 2.2);

      // ear twitches
      if (twitchT < 0 && time > nextTwitch) {
        twitchT = 0; twitchSide = Math.random() < 0.5 ? 1 : -1;
        nextTwitch = time + 3 + Math.random() * 6;
      }
      ['earL', 'earR'].forEach(function (key) {
        var ear = headGroup.userData[key];
        var side = key === 'earL' ? 1 : -1;
        var tw = 0;
        if (twitchT >= 0 && side === twitchSide) {
          var pr = Math.min(1, twitchT / 0.5);
          tw = Math.sin(pr * Math.PI * 4) * 0.3 * (1 - pr);
        }
        ear.rotation.x = ear.userData.baseRotX + tw;
      });
      if (twitchT >= 0) { twitchT += dt; if (twitchT > 0.5) twitchT = -1; }

      // blinks
      if (blinkT < 0 && time > nextBlink) blinkT = 0;
      if (blinkT >= 0) {
        blinkT += dt;
        var bp = Math.min(1, blinkT / 0.16);
        var bsy = 1 - Math.sin(bp * Math.PI) * 0.88;
        headGroup.userData.eyeL.scale.y = bsy;
        headGroup.userData.eyeR.scale.y = bsy;
        if (blinkT > 0.16) {
          blinkT = -1;
          headGroup.userData.eyeL.scale.y = 1;
          headGroup.userData.eyeR.scale.y = 1;
          nextBlink = time + 3 + Math.random() * 5;
        }
      }

      return stances;
    }

    return { group: root, update: update };
  }

  return { build: build };
})();