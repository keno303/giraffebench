/* giraffe.js — procedural anatomy.
   Everything is built from lofted cross-sections; the rig data returned here
   is consumed by animation.js.  Model space: +X = forward, +Y = up, +Z = right */
(function (G) {
  'use strict';

  var V3 = THREE.Vector3;
  var TAU = Math.PI * 2;

  /* ------------------------------------------------------------- helpers -- */

  function catmullSpine(pts, n) {
    var curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
    var out = [];
    for (var i = 0; i < n; i++) out.push(curve.getPoint(i / (n - 1)));
    return out;
  }

  function straightSpine(a, b, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(new V3().lerpVectors(a, b, i / (n - 1)));
    return out;
  }

  /* profile: [[t, r1, r2], ...] sorted by t */
  function profileAt(prof, t) {
    if (t <= prof[0][0]) return prof[0];
    var last = prof[prof.length - 1];
    if (t >= last[0]) return last;
    for (var i = 1; i < prof.length; i++) {
      if (t <= prof[i][0]) {
        var a = prof[i - 1], b = prof[i];
        var k = (t - a[0]) / (b[0] - a[0]);
        return [t, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      }
    }
    return last;
  }

  /* circular cross-section loft: r1 -> ex (lateral), r2 -> ey (dorsal) */
  function tube(spine, prof, opts) {
    var n = spine.length;
    return new G.Loft({
      n: n, m: opts.m || 20,
      uvU: opts.uvU, uvV: opts.uvV,
      capStart: opts.capStart, capEnd: opts.capEnd,
      refUp: opts.refUp, material: opts.material,
      castShadow: opts.castShadow, receiveShadow: opts.receiveShadow,
      radiusFn: function (i, j, m) {
        var a = (j / m) * TAU, p = profileAt(prof, i / (n - 1));
        return [p[1] * Math.cos(a), p[2] * Math.sin(a)];
      }
    });
  }

  /* sections: [[x, cy, ry, rz], ...] front-to-back along +X */
  function bodyLoft(sections, opts) {
    var n = opts.samples || 44;
    var pts = sections.map(function (s) { return new V3(s[0], s[1], 0); });
    var spine = catmullSpine(pts, n);
    var prof = sections.map(function (s, i) {
      return [i / (sections.length - 1), s[3], s[2]];   // rz, ry
    });
    var l = tube(spine, prof, opts);
    l.freeze(spine);
    return l;
  }

  /* sections: [[y, cx, rx, rz], ...] bottom-to-top along +Y (limb segments) */
  function limbLoft(sections, opts) {
    var n = opts.samples || 14;
    var L = sections[sections.length - 1][0];
    var spine = [];
    for (var i = 0; i < n; i++) spine.push(new V3(0, (i / (n - 1)) * L, 0));
    var prof = sections.map(function (s) {
      return [s[0] / L, s[2], s[3]];   // rx -> ex, rz -> ey
    });
    var o = {};
    for (var k in opts) o[k] = opts[k];
    o.refUp = new V3(0, 0, 1);          // ex = +X (front/back), ey = +Z (lateral)
    var l = tube(spine, prof, o);
    l.freeze(spine);
    return l;
  }

  function sphere(r, mat, seg) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, seg || 16, seg || 12), mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  /* ----------------------------------------------------------- materials -- */
  function makeMaterials() {
    var T = G.textures;
    var coatTex = T.makeCoat({ cells: 6, seed: 11, size: 1024 });
    var faceTex = T.makeCoat({ cells: 12, seed: 31, size: 1024, scale: 0.92, lineW: 0.075 });
    var cannonTex = T.makeCoat({ cells: 6, seed: 23, size: 512, fade: 0.5 });

    var std = function (o) { return new THREE.MeshStandardMaterial(o); };

    return {
      coat: std({ map: coatTex, roughness: 0.86, metalness: 0.0 }),
      face: std({ map: faceTex, roughness: 0.8, metalness: 0.0 }),
      cannon: std({ map: cannonTex, roughness: 0.85, metalness: 0.0 }),
      mane: std({ color: 0x4b3623, roughness: 0.98, metalness: 0.0 }),
      hair: std({ color: 0x2b2119, roughness: 0.95, metalness: 0.0 }),
      hoof: std({ color: 0x35302a, roughness: 0.5, metalness: 0.0 }),
      horn: std({ color: 0x4a3d2e, roughness: 0.75, metalness: 0.0 }),
      hornTip: std({ color: 0x241d16, roughness: 0.6, metalness: 0.0 }),
      eye: std({ color: 0x140e08, roughness: 0.06, metalness: 0.05 }),
      lid: std({ color: 0x3a2c1d, roughness: 0.8 }),
      dark: std({ color: 0x241a12, roughness: 0.7 }),
      earIn: std({ color: 0x8f6f4e, roughness: 0.95 }),
      tongue: std({ color: 0x7a3b3b, roughness: 0.6 })
    };
  }

  /* ------------------------------------------------------------ the body -- */
  var BODY_SECTIONS = [
    [ 1.52, 2.42, 0.10, 0.07],
    [ 1.42, 2.44, 0.24, 0.17],
    [ 1.28, 2.46, 0.36, 0.26],
    [ 1.10, 2.47, 0.45, 0.32],
    [ 0.85, 2.46, 0.53, 0.36],
    [ 0.50, 2.44, 0.56, 0.38],
    [ 0.10, 2.42, 0.56, 0.39],
    [-0.35, 2.41, 0.54, 0.38],
    [-0.75, 2.40, 0.50, 0.36],
    [-1.05, 2.38, 0.42, 0.33],
    [-1.30, 2.36, 0.34, 0.28],
    [-1.48, 2.34, 0.25, 0.21],
    [-1.60, 2.32, 0.14, 0.12],
    [-1.66, 2.31, 0.05, 0.04]
  ];

  var NECK_REST = [
    new V3(1.00, 2.52, 0),
    new V3(1.44, 3.14, 0),
    new V3(1.90, 3.74, 0),
    new V3(2.34, 4.30, 0)
  ];

  var NECK_PROF = [
    [0.00, 0.300, 0.330],
    [0.30, 0.245, 0.275],
    [0.62, 0.185, 0.212],
    [0.86, 0.150, 0.172],
    [1.00, 0.132, 0.152]
  ];

  var TAIL_REST = [
    new V3(-1.56, 2.36, 0),
    new V3(-1.68, 1.98, 0),
    new V3(-1.74, 1.58, 0),
    new V3(-1.73, 1.22, 0)
  ];

  var HEAD_SECTIONS = [
    [0.000,  0.000, 0.112, 0.100],
    [0.080,  0.012, 0.128, 0.112],
    [0.180,  0.006, 0.126, 0.113],
    [0.280, -0.010, 0.115, 0.104],
    [0.380, -0.030, 0.100, 0.090],
    [0.480, -0.045, 0.086, 0.078],
    [0.560, -0.052, 0.078, 0.072],
    [0.620, -0.055, 0.062, 0.060],
    [0.655, -0.056, 0.030, 0.032]
  ];

  /* ---------------------------------------------------------------- head -- */
  function buildHead(mats) {
    var head = new THREE.Group();

    var skull = bodyLoft(HEAD_SECTIONS, {
      samples: 34, m: 22, uvU: 2, uvV: 1, capStart: true, capEnd: true,
      material: mats.face
    });
    skull.freeze(skull._spine);
    head.add(skull.mesh);

    /* cheeks / jaw */
    [-1, 1].forEach(function (s) {
      var cheek = sphere(1, mats.face, 14);
      cheek.scale.set(0.115, 0.078, 0.055);
      cheek.position.set(0.205, -0.052, 0.072 * s);
      head.add(cheek);
      var jaw = sphere(1, mats.face, 12);
      jaw.scale.set(0.10, 0.055, 0.062);
      jaw.position.set(0.30, -0.075, 0.045 * s);
      head.add(jaw);
    });

    /* ossicones */
    [-1, 1].forEach(function (s) {
      var g = new THREE.Group();
      g.position.set(0.105, 0.108, 0.055 * s);
      g.rotation.z = -0.10;
      g.rotation.x = -0.10 * s;
      var shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.030, 0.024, 0.155, 12, 1, false), mats.horn);
      shaft.position.y = 0.0775;
      shaft.castShadow = true;
      g.add(shaft);
      var knob = sphere(0.037, mats.hornTip, 14);
      knob.position.y = 0.163;
      knob.scale.set(1, 0.85, 1);
      g.add(knob);
      head.add(g);
    });

    /* ears */
    var earShape = new THREE.Shape();
    earShape.moveTo(0, 0);
    earShape.bezierCurveTo(0.030, 0.052, 0.105, 0.062, 0.190, 0.006);
    earShape.bezierCurveTo(0.115, -0.050, 0.032, -0.050, 0, 0);
    var earGeo = new THREE.ExtrudeGeometry(earShape, {
      depth: 0.012, bevelEnabled: true, bevelSize: 0.010,
      bevelThickness: 0.006, bevelSegments: 2, curveSegments: 10
    });
    earGeo.translate(0, 0, -0.006);
    var earInGeo = earGeo.clone();
    earInGeo.scale(0.72, 0.66, 1.4);

    var ears = [];
    [-1, 1].forEach(function (s) {
      var pivot = new THREE.Group();
      pivot.position.set(0.045, 0.070, 0.086 * s);
      var dir = new V3(-0.52, 0.44, 0.74 * s).normalize();
      var q = new THREE.Quaternion().setFromUnitVectors(new V3(1, 0, 0), dir);
      pivot.quaternion.copy(q);
      var ear = new THREE.Mesh(earGeo, mats.coat);
      ear.castShadow = true;
      var inner = new THREE.Mesh(earInGeo, mats.earIn);
      inner.position.set(0.014, 0, -0.005 * s);
      pivot.add(ear); pivot.add(inner);
      head.add(pivot);
      ears.push(pivot);
    });

    /* eyes + lids + brow */
    var eyes = [], lids = [];
    [-1, 1].forEach(function (s) {
      var eye = sphere(0.052, mats.eye, 20);
      eye.position.set(0.225, 0.030, 0.104 * s);
      eye.scale.set(1, 0.95, 0.9);
      head.add(eye);
      eyes.push(eye);

      var rim = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.010, 8, 20), mats.lid);
      rim.position.copy(eye.position);
      rim.rotation.x = 0.15 * s;
      rim.scale.set(1, 0.95, 1);
      head.add(rim);

      var lidGeo = new THREE.SphereGeometry(0.056, 18, 12, 0, TAU, 0, Math.PI * 0.52);
      var lid = new THREE.Mesh(lidGeo, mats.coat);
      lid.position.copy(eye.position);
      head.add(lid);
      lids.push(lid);

      var brow = sphere(1, mats.coat, 12);
      brow.scale.set(0.075, 0.030, 0.038);
      brow.position.set(0.205, 0.082, 0.092 * s);
      head.add(brow);
    });

    /* nostrils */
    [-1, 1].forEach(function (s) {
      var n = sphere(1, mats.dark, 12);
      n.scale.set(0.030, 0.017, 0.013);
      n.position.set(0.545, -0.014, 0.056 * s);
      n.rotation.z = -0.35;
      n.rotation.y = 0.25 * s;
      head.add(n);
    });

    /* mouth line */
    [-1, 1].forEach(function (s) {
      var pts = [
        new V3(0.395, -0.070, 0.070 * s),
        new V3(0.470, -0.082, 0.066 * s),
        new V3(0.560, -0.080, 0.056 * s),
        new V3(0.630, -0.070, 0.040 * s)
      ];
      var curve = new THREE.CatmullRomCurve3(pts);
      var geo = new THREE.TubeGeometry(curve, 20, 0.0075, 6, false);
      var m = new THREE.Mesh(geo, mats.dark);
      head.add(m);
    });

    /* chin tuft / lower lip */
    var lip = sphere(1, mats.coat, 12);
    lip.scale.set(0.055, 0.030, 0.048);
    lip.position.set(0.615, -0.080, 0);
    head.add(lip);

    head.userData.ears = ears;
    head.userData.eyes = eyes;
    head.userData.lids = lids;
    return head;
  }

  /* --------------------------------------------------------------- legs -- */
  var LEG_DEFS = [
    { id: 'RF', front: true,  z:  0.265, rest: [[0.78, 2.44], [0.54, 1.68], [0.78, 1.08], [0.80, 0.06]] },
    { id: 'LF', front: true,  z: -0.265, rest: [[0.78, 2.44], [0.54, 1.68], [0.78, 1.08], [0.80, 0.06]] },
    { id: 'RH', front: false, z:  0.250, rest: [[-1.05, 2.42], [-0.83, 1.62], [-1.12, 1.02], [-1.04, 0.06]] },
    { id: 'LH', front: false, z: -0.250, rest: [[-1.05, 2.42], [-0.83, 1.62], [-1.12, 1.02], [-1.04, 0.06]] }
  ];

  var FETLOCK_T = 0.72;

  function buildLeg(def, mats) {
    var r = def.rest;
    var L1 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]);
    var L2 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
    var L3 = Math.hypot(r[3][0] - r[2][0], r[3][1] - r[2][1]);
    var Lc = L3 * FETLOCK_T, Lh = L3 * (1 - FETLOCK_T);

    var upperProf = def.front
      ? [[0, 0.190, 0.168], [0.35, 0.160, 0.142], [0.75, 0.128, 0.113], [1, 0.114, 0.101]]
      : [[0, 0.240, 0.208], [0.35, 0.198, 0.170], [0.75, 0.144, 0.124], [1, 0.120, 0.106]];
    var midProf = def.front
      ? [[0, 0.122, 0.108], [0.4, 0.106, 0.094], [0.8, 0.086, 0.077], [1, 0.075, 0.068]]
      : [[0, 0.132, 0.116], [0.4, 0.108, 0.095], [0.8, 0.082, 0.073], [1, 0.071, 0.064]];
    var cannonProf = [
      [0, 0.066, 0.062], [0.12, 0.055, 0.052], [0.55, 0.050, 0.048],
      [0.88, 0.052, 0.050], [1, 0.060, 0.057]
    ];

    var upper = limbLoft(
      upperProf.map(function (p) { return [p[0] * L1, 0, p[1], p[2]]; }),
      { samples: 16, m: 16, uvU: 1, uvV: 1, material: mats.coat });

    var mid = limbLoft(
      midProf.map(function (p) { return [p[0] * L2, 0, p[1], p[2]]; }),
      { samples: 14, m: 14, uvU: 1, uvV: 1, material: mats.coat });

    var cannon = limbLoft(
      cannonProf.map(function (p) { return [p[0] * Lc, 0, p[1], p[2]]; }),
      { samples: 16, m: 14, uvU: 1, uvV: 1, material: mats.cannon });

    upper.freeze(upper._spine);
    mid.freeze(mid._spine);
    cannon.freeze(cannon._spine);

    /* joints */
    var joints = {};
    joints.elbow = sphere(1, mats.coat, 16);
    joints.elbow.scale.set(def.front ? 0.118 : 0.132, def.front ? 0.128 : 0.140, def.front ? 0.108 : 0.118);
    joints.mid = sphere(1, mats.coat, 14);
    joints.mid.scale.set(def.front ? 0.082 : 0.090, def.front ? 0.086 : 0.096, def.front ? 0.076 : 0.084);
    joints.fetlock = sphere(1, mats.cannon, 14);
    joints.fetlock.scale.set(0.062, 0.066, 0.060);

    /* hoof: two toes hanging under the fetlock, local +Y runs to the ground */
    var hoof = new THREE.Group();
    var pasternLen = Lh * 0.45;
    var pastern = limbLoft(
      [[0, 0, 0.058, 0.055], [pasternLen * 0.5, 0, 0.055, 0.052], [pasternLen, 0, 0.050, 0.048]],
      { samples: 8, m: 12, uvU: 1, uvV: 1, material: mats.cannon });
    pastern.freeze(pastern._spine);
    hoof.add(pastern.mesh);

    var hoofH = Lh - pasternLen + 0.012;
    [-1, 1].forEach(function (s) {
      var h = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.052, hoofH, 10, 1, false), mats.hoof);
      h.position.set(0.006, pasternLen + hoofH * 0.5 - 0.012, 0.030 * s);
      h.rotation.z = -0.05;
      h.castShadow = true; h.receiveShadow = true;
      hoof.add(h);
    });

    return {
      def: def,
      L: [L1, L2, L3], Lc: Lc, Lh: Lh,
      total: L1 + L2 + L3,
      lens: new Float64Array([L1, L2, L3]),
      px: new Float64Array(4), py: new Float64Array(4),
      r: 0, fy: 0, vert: 0, seeded: false,
      meshes: { upper: upper, mid: mid, cannon: cannon, joints: joints, hoof: hoof }
    };
  }

  /* ---------------------------------------------------------- assemble ---- */
  function build() {
    var mats = makeMaterials();
    var root = new THREE.Group();
    root.name = 'giraffe';

    /* torso */
    var body = bodyLoft(BODY_SECTIONS, {
      samples: 56, m: 30, uvU: 2, uvV: 2, capStart: true, capEnd: true,
      material: mats.coat
    });
    body.freeze(body._spine);
    root.add(body.mesh);

    /* neck */
    var neck = new G.Loft({
      n: 46, m: 22, uvU: 1, uvV: 1, capStart: true, capEnd: true,
      material: mats.coat,
      radiusFn: function (i, j, m) {
        var a = (j / m) * TAU, p = profileAt(NECK_PROF, i / 45);
        return [p[1] * Math.cos(a), p[2] * Math.sin(a)];
      }
    });
    root.add(neck.mesh);

    /* mane — a thin box-section ribbon riding the dorsal line of the neck */
    var maneRng = G.mulberry32(5150);
    var maneJit = [];
    for (var mi = 0; mi < 46; mi++) maneJit.push(maneRng());
    var mane = new G.Loft({
      n: 46, m: 4, uvU: 1, uvV: 1, material: mats.mane,
      radiusFn: function (i, j) {
        var t = i / 45;
        var p = profileAt(NECK_PROF, t);
        var w = 0.026 - 0.008 * t;
        var base = p[2] - 0.035;
        var h = (0.105 - 0.035 * t) * (0.72 + 0.55 * maneJit[i]);
        if (j === 0) return [w, base];
        if (j === 1) return [w * 0.55, base + h];
        if (j === 2) return [-w * 0.55, base + h];
        return [-w, base];
      }
    });
    root.add(mane.mesh);

    /* tail + tuft */
    var tail = new G.Loft({
      n: 20, m: 12, uvU: 1, uvV: 1, capStart: true, capEnd: false,
      material: mats.coat,
      radiusFn: function (i, j, m) {
        var a = (j / m) * TAU, t = i / 19;
        var r = 0.052 - 0.030 * t;
        return [r * Math.cos(a), r * Math.sin(a)];
      }
    });
    root.add(tail.mesh);

    var tuft = new G.Loft({
      n: 14, m: 12, uvU: 1, uvV: 1, capStart: false, capEnd: true,
      material: mats.hair,
      radiusFn: function (i, j, m) {
        var a = (j / m) * TAU, t = i / 13;
        var r = 0.030 + 0.052 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 0.020 * t;
        return [r * Math.cos(a), r * Math.sin(a)];
      }
    });
    root.add(tuft.mesh);

    /* head */
    var head = buildHead(mats);
    root.add(head);

    /* legs */
    var legs = LEG_DEFS.map(function (d) {
      var leg = buildLeg(d, mats);
      var m = leg.meshes;
      root.add(m.upper.mesh); root.add(m.mid.mesh); root.add(m.cannon.mesh);
      root.add(m.joints.elbow); root.add(m.joints.mid); root.add(m.joints.fetlock);
      root.add(m.hoof);
      return leg;
    });

    return {
      root: root, mats: mats,
      body: body, neck: neck, mane: mane, tail: tail, tuft: tuft,
      head: head, legs: legs,
      neckRest: NECK_REST.map(function (v) { return v.clone(); }),
      neckPts: NECK_REST.map(function (v) { return v.clone(); }),
      tailRest: TAIL_REST.map(function (v) { return v.clone(); }),
      tailPts: TAIL_REST.map(function (v) { return v.clone(); }),
      headPitch: 0.79   /* radians the skull drops below the neck axis */
    };
  }

  G.buildGiraffe = build;
  G.FETLOCK_T = FETLOCK_T;
  G._profileAt = profileAt;

})(window.G = window.G || {});
