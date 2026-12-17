/* ============================================================
   Giraffe & calf at the waterhole - part 2 of 3
   parametrised giraffe builder: body, neck, head, tail, legs.
   The calf uses its own proportion table (NOT a scaled copy):
   shorter neck relative to body, larger head & eyes, stubby
   ossicones with tufts, leggier build, knobby joints.
   ============================================================ */
(function () {
  'use strict';
  var G3 = window.G3;
  var lerp = G3.lerp, sq = G3.sq;

  /* place a bone whose geometry spans y in [0, len] from its joint */
  var _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
  var _M = new THREE.Matrix4();
  function orientBone(mesh, dir, fwdHint) {
    _Y.copy(dir).normalize();
    _X.crossVectors(fwdHint, _Y);
    if (_X.lengthSq() < 1e-8) _X.set(1, 0, 0);
    _X.normalize();
    _Z.crossVectors(_X, _Y);
    _M.makeBasis(_X, _Y, _Z);
    mesh.quaternion.setFromRotationMatrix(_M);
  }
  G3.orientBone = orientBone;

  /* geometry helper: tapered limb / neck segment along +Y, [0..len] */
  function segmentGeo(rBottom, rTop, len, radial) {
    var g = new THREE.CylinderGeometry(rTop, rBottom, len, radial || 12, 1);
    g.translate(0, len * 0.5, 0);
    return g;
  }
  G3.segmentGeo = segmentGeo;

  function scaledSphere(sx, sy, sz, w, h) {
    var g = new THREE.SphereGeometry(1, w || 18, h || 12);
    g.scale(sx, sy, sz);
    return g;
  }

  /* ============================================================
     proportion tables
     ============================================================ */
  G3.giraffeParams = function (kind) {
    if (kind === 'calf') {
      return {
        kind: 'calf',
        /* --- body: short and shallow, still growing --- */
        bodyL: 1.34, bodyD: 0.62, bodyW: 0.48,
        shoulderH: 1.30,
        /* --- legs: long and spindly relative to the body --- */
        legUpper: 0.535, legMid: 0.535, legLower: 0.185, hoofH: 0.088,
        legHipR: 0.062, legKneeR: 0.041, legAnkleR: 0.023,
        /* --- neck: noticeably shorter relative to the torso --- */
        neckLen: 1.02, neckBaseR: 0.165, neckTipR: 0.088, neckSegs: 6,
        neckUp: 0.66, neckFwd: 0.42,
        /* --- head: big relative to the body, short muzzle --- */
        headLen: 0.44, headW: 0.205, headH: 0.235, muzzleLen: 0.175,
        eyeR: 0.085, eyeScale: 1.0, earScale: 1.22,
        earL: 0.20, ossiL: 0.075, ossiR: 0.030, ossiTuft: true,
        maneH: 0.065,
        /* --- tail: short --- */
        tailLen: 0.52, tailR: 0.026,
        /* --- gait: quick, bouncy, diagonal pairs (trot) --- */
        strideLen: 1.02, duty: 0.52, swingH: 0.115,
        gaitPhase: [0.0, 0.5, 0.5, 0.0],   /* LF, RF, LH, RH */
        bobAmp: 0.045, speedFactor: 1.16,
        /* coat: lighter, redder, smaller patches */
        coat: {
          seed: 9231, line: 0xe6d7b6, patch: 0xb2703c, patch2: 0xc98a52,
          patchCount: 150, size: 512
        },
        legCoat: 0xa2663c,
        dark: 0x4a3524
      };
    }
    /* adult female */
    return {
      kind: 'adult',
      bodyL: 2.55, bodyD: 1.14, bodyW: 0.72,
      shoulderH: 2.62,
      legUpper: 1.05, legMid: 1.05, legLower: 0.38, hoofH: 0.16,
      legHipR: 0.106, legKneeR: 0.064, legAnkleR: 0.037,
      neckLen: 1.98, neckBaseR: 0.285, neckTipR: 0.148, neckSegs: 8,
      neckUp: 0.72, neckFwd: 0.60,
      headLen: 0.88, headW: 0.315, headH: 0.375, muzzleLen: 0.30,
      eyeR: 0.077, eyeScale: 1.0, earScale: 1.0,
      earL: 0.335, ossiL: 0.155, ossiR: 0.043, ossiTuft: false,
      maneH: 0.10,
      tailLen: 0.95, tailR: 0.05,
      strideLen: 1.72, duty: 0.62, swingH: 0.20,
      gaitPhase: [0.0, 0.5, 0.07, 0.57],   /* LF, RF, LH, RH (amble) */
      bobAmp: 0.038, speedFactor: 1.0,
      coat: {
        seed: 4471, line: 0xe9d9a8, patch: 0xa95f26, patch2: 0xc47c31,
        patchCount: 95, size: 1024
      },
      legCoat: 0x9c5c2c,
      dark: 0x4a3524
    };
  };

  /* ============================================================
     build
     ============================================================ */
  G3.buildGiraffe = function (P) {
    var coatTex = G3.makeCoatTexture(P.coat);
    var legCoatTex = coatTex.clone();
    legCoatTex.needsUpdate = true;
    legCoatTex.repeat.set(2, 4);
    var legTex = G3.makeMottleTexture({ seed: P.coat.seed + 17, base: P.legCoat, blobs: 200, noise: 12 });
    legTex.repeat.set(2, 3);
    var darkTex = G3.makeMottleTexture({ seed: P.coat.seed + 91, base: P.dark, blobs: 120, noise: 10 });

    var coatMat = new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.86, metalness: 0.0 });
    var legCoatMat = new THREE.MeshStandardMaterial({ map: legCoatTex, roughness: 0.86, metalness: 0.0 });
    var legMat = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.88, metalness: 0.0 });
    var darkMat = new THREE.MeshStandardMaterial({ map: darkTex, color: 0xffffff, roughness: 0.92, metalness: 0.0 });
    var skinMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.72, metalness: 0.0 });
    var eyeMat = new THREE.MeshStandardMaterial({ color: 0x22150c, roughness: 0.16, metalness: 0.12 });
    var hornMat = new THREE.MeshStandardMaterial({ color: 0x7d5b3c, roughness: 0.68, metalness: 0.0 });

    var group = new THREE.Group();          /* body frame */
    var L = P.bodyL, D = P.bodyD, W = P.bodyW;
    var halfL = L * 0.5, halfD = D * 0.5, halfW = W * 0.5;

    /* ---------------- body ---------------- */
    var bodyGeo = new THREE.SphereGeometry(1, 30, 20);
    (function () {
      var pos = bodyGeo.attributes.position;
      var v = new THREE.Vector3();
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        var nx = v.x, ny = v.y, nz = v.z;
        var x = nx * halfW, y = ny * halfD, z = nz * halfL;
        if (ny > 0) y += halfD * 0.38 * Math.exp(-sq((z - halfL * 0.42) / (halfL * 0.42))) * ny;   /* withers */
        if (ny > 0) y -= halfD * 0.22 * Math.exp(-sq((z + halfL * 0.62) / (halfL * 0.38))) * ny;   /* rump slope */
        if (ny < 0) y -= halfD * 0.22 * Math.exp(-sq((z - halfL * 0.58) / (halfL * 0.42))) * (-ny); /* deep chest */
        if (ny < 0) y += halfD * 0.20 * Math.exp(-sq((z + halfL * 0.42) / (halfL * 0.42))) * (-ny); /* belly tuck */
        x *= 1 - 0.16 * Math.exp(-sq((z - halfL * 0.92) / (halfL * 0.38)));
        pos.setXYZ(i, x, y, z);
      }
      bodyGeo.computeVertexNormals();
    })();
    var body = new THREE.Mesh(bodyGeo, coatMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    /* ---------------- neck ---------------- */
    var neckSegs = [];
    var NS = P.neckSegs;
    for (var i = 0; i < NS; i++) {
      var t0 = i / NS, t1 = (i + 1) / NS;
      var r0 = lerp(P.neckBaseR, P.neckTipR, t0), r1 = lerp(P.neckBaseR, P.neckTipR, t1);
      var segLen = (P.neckLen / NS) * 1.26;
      /* own texture offset per segment -> the pattern does not repeat in rings */
      var segTex = coatTex.clone();
      segTex.needsUpdate = true;
      segTex.offset.set(((i * 0.3719) % 1), ((i * 0.618) % 1));
      var segMat = new THREE.MeshStandardMaterial({ map: segTex, roughness: 0.86, metalness: 0.0 });
      var mesh = new THREE.Mesh(segmentGeo(r0, r1, segLen, 14), segMat);
      mesh.userData.len = segLen;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      /* mane along the dorsal side */
      var maneH = P.maneH * (1 - 0.35 * t0);
      var mane = new THREE.Mesh(new THREE.BoxGeometry(r1 * 0.40, segLen * 1.38, maneH), darkMat);
      mane.position.set(0, segLen * 0.5, r1 * 0.50);
      mane.rotation.x = -0.10;
      mane.castShadow = true;
      mesh.add(mane);
      neckSegs.push(mesh);
      G3.scene.add(mesh);          /* positioned in world space each frame */
    }

    /* ---------------- head ---------------- */
    var head = new THREE.Group();
    var HL = P.headLen;
    var s = HL / 0.78;                       /* head unit scale */
    G3.scene.add(head);                      /* positioned in world space each frame */

    /* cranium */
    var skull = new THREE.Mesh(scaledSphere(0.138 * s, 0.152 * s, 0.208 * s, 22, 16), coatMat);
    skull.position.set(0, 0.012 * s, 0.115 * s);
    skull.castShadow = true;
    head.add(skull);

    /* face / nasal bridge (tapered towards the muzzle) */
    var face = new THREE.Mesh(new THREE.CylinderGeometry(0.105 * s, 0.150 * s, 0.42 * s, 14), coatMat);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, -0.045 * s, 0.32 * s);
    face.scale.set(1, 1, 0.86);
    face.castShadow = true;
    head.add(face);

    /* muzzle */
    var muzzle = new THREE.Mesh(scaledSphere(0.108 * s, 0.098 * s, 0.125 * s, 18, 12), coatMat);
    muzzle.position.set(0, -0.108 * s, 0.575 * s);
    muzzle.castShadow = true;
    head.add(muzzle);
    /* dark nose pad */
    var nose = new THREE.Mesh(scaledSphere(0.082 * s, 0.062 * s, 0.058 * s, 14, 10), skinMat);
    nose.position.set(0, -0.118 * s, 0.675 * s);
    head.add(nose);
    /* nostrils */
    for (var nz = -1; nz <= 1; nz += 2) {
      var nostril = new THREE.Mesh(scaledSphere(0.026 * s, 0.017 * s, 0.036 * s, 10, 8), eyeMat);
      nostril.position.set(nz * 0.052 * s, -0.108 * s, 0.712 * s);
      nostril.rotation.y = nz * 0.5;
      head.add(nostril);
    }

    /* lower jaw (articulated) */
    var jaw = new THREE.Group();
    jaw.position.set(0, -0.085 * s, 0.245 * s);
    var jawMesh = new THREE.Mesh(scaledSphere(0.082 * s, 0.052 * s, 0.185 * s, 14, 10), coatMat);
    jawMesh.position.set(0, -0.035 * s, 0.175 * s);
    jawMesh.castShadow = true;
    jaw.add(jawMesh);
    var lip = new THREE.Mesh(scaledSphere(0.088 * s, 0.036 * s, 0.055 * s, 12, 8), skinMat);
    lip.position.set(0, -0.035 * s, 0.335 * s);
    jaw.add(lip);
    head.add(jaw);

    /* eyes + brow ridge */
    var eyes = [];
    for (var e = -1; e <= 1; e += 2) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(P.eyeR * s * P.eyeScale, 16, 12), eyeMat);
      eye.position.set(e * 0.168 * s, 0.115 * s, 0.245 * s);
      eye.scale.set(1, 1, 0.82);
      head.add(eye);
      eyes.push(eye);
      var brow = new THREE.Mesh(scaledSphere(0.082 * s, 0.036 * s, 0.088 * s, 12, 8), coatMat);
      brow.position.set(e * 0.163 * s, 0.185 * s, 0.238 * s);
      brow.rotation.z = e * 0.35;
      head.add(brow);
    }

    /* ears (articulated pivots) */
    var ears = [];
    for (var ea = -1; ea <= 1; ea += 2) {
      var earPivot = new THREE.Group();
      earPivot.position.set(ea * 0.205 * s, 0.185 * s, -0.045 * s);
      var earMesh = new THREE.Mesh(scaledSphere(0.036 * s * P.earScale, 0.088 * s * P.earScale, 0.155 * s * P.earScale, 12, 10), coatMat);
      earMesh.position.set(ea * 0.052 * s, 0.078 * s, -0.062 * s);
      earMesh.rotation.set(0.22, ea * 0.30, ea * -0.55);
      earMesh.castShadow = true;
      earPivot.add(earMesh);
      var earInner = new THREE.Mesh(scaledSphere(0.023 * s, 0.062 * s, 0.115 * s, 10, 8), skinMat);
      earInner.position.set(ea * 0.062 * s, 0.072 * s, -0.052 * s);
      earInner.rotation.copy(earMesh.rotation);
      earPivot.add(earInner);
      head.add(earPivot);
      ears.push(earPivot);
    }

    /* ossicones */
    var ossi = [];
    for (var o = -1; o <= 1; o += 2) {
      var oss = new THREE.Group();
      oss.position.set(o * 0.092 * s, 0.185 * s, 0.115 * s);
      var horn = new THREE.Mesh(segmentGeo(P.ossiR * s, P.ossiR * s * 0.82, P.ossiL * s, 10), hornMat);
      horn.rotation.z = -o * 0.22;
      horn.rotation.x = -0.12;
      horn.castShadow = true;
      oss.add(horn);
      var knob = new THREE.Mesh(new THREE.SphereGeometry(P.ossiR * s * 1.28, 12, 10), P.ossiTuft ? darkMat : hornMat);
      knob.position.set(Math.sin(-o * 0.22) * P.ossiL * s * -1, Math.cos(0.12) * P.ossiL * s, -Math.sin(0.12) * P.ossiL * s);
      oss.add(knob);
      if (P.ossiTuft) {
        var tuft = new THREE.Mesh(new THREE.ConeGeometry(P.ossiR * s * 1.15, P.ossiL * s * 1.5, 8), darkMat);
        tuft.position.copy(knob.position);
        tuft.position.y += P.ossiL * s * 0.45;
        tuft.rotation.z = -o * 0.35;
        oss.add(tuft);
      }
      head.add(oss);
      ossi.push(oss);
    }

    /* ---------------- tail ---------------- */
    var tailRoot = new THREE.Group();
    tailRoot.position.set(0, halfD * 0.42, -halfL * 0.90);
    group.add(tailRoot);
    var tailSegs = [];
    var TN = 5;
    var parent = tailRoot;
    for (var t = 0; t < TN; t++) {
      var seg = new THREE.Group();
      seg.position.set(0, 0, t === 0 ? 0 : -(P.tailLen / TN));
      var tl = P.tailLen / TN;
      var tm = new THREE.Mesh(segmentGeo(P.tailR * (1 - t / (TN + 1.2)), P.tailR * (1 - (t + 1) / (TN + 1.2)), tl, 8), coatMat);
      tm.rotation.x = -Math.PI / 2;   /* along -Z */
      tm.position.z = -tl;
      tm.castShadow = true;
      seg.add(tm);
      parent.add(seg);
      parent = seg;
      tailSegs.push(seg);
    }
    var tuftEnd = new THREE.Mesh(new THREE.ConeGeometry(P.tailR * 1.5, P.tailLen * 0.30, 8), darkMat);
    tuftEnd.rotation.x = Math.PI / 2;
    tuftEnd.position.z = -P.tailLen * 0.17;
    parent.add(tuftEnd);

    /* ---------------- legs ---------------- */
    /* geometry spans y in [0, len] downward from the joint */
    var legs = [];
    var legDefs = [
      { id: 'LF', front: true, side: -1 },
      { id: 'RF', front: true, side: 1 },
      { id: 'LH', front: false, side: -1 },
      { id: 'RH', front: false, side: 1 }
    ];
    for (var li = 0; li < legDefs.length; li++) {
      var def = legDefs[li];
      var leg = {
        id: def.id,
        front: def.front,
        side: def.side,
        hipLocal: new THREE.Vector3(
          def.side * (def.front ? W * 0.445 : W * 0.415),
          def.front ? -D * 0.145 : -D * 0.09,
          def.front ? L * 0.385 : -L * 0.40
        )
      };
      var upper = new THREE.Mesh(segmentGeo(P.legHipR, P.legKneeR, P.legUpper, 12), legCoatMat);
      var mid = new THREE.Mesh(segmentGeo(P.legKneeR * 0.86, P.legAnkleR * 1.35, P.legMid, 10), legCoatMat);
      var lower = new THREE.Mesh(segmentGeo(P.legAnkleR * 1.28, P.legAnkleR * 0.82, P.legLower, 9), legMat);
      /* joint bulbs - knobby on the calf, subtle on the adult */
      var kneeBall = new THREE.Mesh(new THREE.SphereGeometry(P.legKneeR * (P.kind === 'calf' ? 1.45 : 1.05), 10, 8), legCoatMat);
      var ankleBall = new THREE.Mesh(new THREE.SphereGeometry(P.legAnkleR * (P.kind === 'calf' ? 1.7 : 1.18), 10, 8), legMat);
      /* hoof: fetlock + cloven hoof */
      var hoof = new THREE.Group();
      var fet = new THREE.Mesh(new THREE.SphereGeometry(P.legAnkleR * 1.15, 10, 8), legMat);
      fet.position.y = P.hoofH * 0.86;
      hoof.add(fet);
      var hoofBody = new THREE.Mesh(new THREE.CylinderGeometry(P.legAnkleR * 1.28, P.legAnkleR * 1.62, P.hoofH * 0.72, 10), darkMat);
      hoofBody.position.y = P.hoofH * 0.38;
      hoof.add(hoofBody);
      for (var toe = -1; toe <= 1; toe += 2) {
        var toeM = new THREE.Mesh(new THREE.SphereGeometry(P.legAnkleR * 0.86, 10, 8), darkMat);
        toeM.position.set(toe * P.legAnkleR * 0.72, P.hoofH * 0.10, P.legAnkleR * 0.42);
        toeM.scale.set(0.72, 0.55, 1.0);
        hoof.add(toeM);
      }
      [upper, mid, lower, kneeBall, ankleBall, hoof].forEach(function (m) {
        m.castShadow = true;
        m.receiveShadow = true;
        G3.scene.add(m);
      });
      leg.upper = upper;
      leg.mid = mid;
      leg.lower = lower;
      leg.kneeBall = kneeBall;
      leg.ankleBall = ankleBall;
      leg.hoof = hoof;
      legs.push(leg);
    }

    return {
      group: group,
      body: body,
      P: P,
      neckSegs: neckSegs,
      head: head,
      jaw: jaw,
      eyes: eyes,
      ears: ears,
      ossi: ossi,
      tailRoot: tailRoot,
      tailSegs: tailSegs,
      legs: legs,
      coatMat: coatMat,
      darkMat: darkMat
    };
  };
})();
