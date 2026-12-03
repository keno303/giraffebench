/* giraffe.js — builds the giraffe rig: hierarchical skeleton + meshes.
   Axes: forward = +Z, up = +Y, right = +X. Units = meters (life size). */
'use strict';

/* Capsule via LatheGeometry (THREE r128 has no CapsuleGeometry) */
function capsuleGeo(r, len, seg) {
  const pts = [], N = 6;
  for (let i = 0; i <= N; i++) {           // bottom cap
    const a = (i / N) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.sin(a) * r, -len / 2 - Math.cos(a) * r));
  }
  pts.push(new THREE.Vector2(r, len / 2 - 0.0001)); // shaft (skip duplicate)
  for (let i = N; i >= 0; i--) {           // top cap
    const a = (i / N) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.sin(a) * r, len / 2 + Math.cos(a) * r));
  }
  return new THREE.LatheGeometry(pts, seg || 12);
}

function buildGiraffe(coat) {
  const G = {};

  /* ---------- materials (cloned textures -> per-part pattern scale) ---------- */
  const mat = (ru, rv, tint, extra) => {
    const map = coat.map.clone(); map.needsUpdate = true; map.repeat.set(ru, rv);
    const bmp = coat.bump.clone(); bmp.needsUpdate = true; bmp.repeat.set(ru, rv);
    return new THREE.MeshStandardMaterial(Object.assign({
      map, bumpMap: bmp, bumpScale: 0.35, roughness: 0.93, metalness: 0,
      color: tint || 0xffffff,
    }, extra || {}));
  };
  const plain = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign(
    { color: c, roughness: r === undefined ? 0.95 : r, metalness: 0 }, extra || {}));
  G.mats = {
    torso: mat(3, 2),
    neck: mat(3, 1.8),
    legUpper: mat(2.5, 4.5),
    legLower: mat(3.5, 5, 0xf0dcae),    // pale lower legs w/ faint markings
    head: mat(2.5, 2.5, 0xf7e9cd),
    belly: plain(0xe9dbb3, 1),
    mane: plain(0x53321b, 0.9),
    hoof: plain(0x3b322b, 0.8),
    horn: plain(0xb99a6b, 0.85),
    knob: plain(0x38231a, 0.9),
    eye: plain(0x211711, 0.25),
    sparkle: plain(0xf8f8ff, 0.2),
    dark: plain(0x2c1d14, 0.9),
    tongue: plain(0x8e5a6b, 0.7),
  };

  /* ---------- root & body ---------- */
  const root = new THREE.Group();          // placed on the path by main.js
  const body = new THREE.Group();          // bob / pitch / roll applied here
  root.add(body);
  G.group = root; G.body = body;

  const ellipsoid = (r, s, m) => {         // scaled sphere mesh (no children!)
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), m);
    mesh.scale.set(s[0], s[1], s[2]);
    mesh.castShadow = true;
    return mesh;
  };
  const addE = (parent, r, s, x, y, z, m) => {
    const e = ellipsoid(r, s, m); e.position.set(x, y, z); parent.add(e); return e;
  };

  /* torso — one continuous lathe body: unbroken coat pattern rump->chest */
  const prof = [[0.02, -1.06], [0.14, -1.02], [0.26, -0.95], [0.36, -0.82],
    [0.42, -0.62], [0.46, -0.35], [0.48, -0.05], [0.50, 0.25], [0.52, 0.50],
    [0.48, 0.72], [0.40, 0.88], [0.28, 0.98], [0.14, 1.03], [0.02, 1.05]]
    .map(p => new THREE.Vector2(p[0], p[1]));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), G.mats.torso);
  torso.scale.set(0.80, 1, 1);            // narrower than deep, like the real animal
  torso.rotation.x = Math.PI / 2;         // body axis -> +Z, chest forward
  torso.position.set(0, 2.66, -0.02);
  torso.castShadow = true;
  body.add(torso);
  addE(body, 0.30, [1.10, 0.55, 0.70], 0, 3.05, 0.45, G.mats.neck);   // withers
  addE(body, 0.34, [0.90, 0.75, 1.60], 0, 2.24, 0.02, G.mats.belly);  // underline
  addE(body, 0.30, [0.85, 0.85, 0.85], 0, 3.02, 0.85, G.mats.neck);   // neck base fill

  /* ---------- neck: 7 vertebrae, like the real animal ---------- */
  const neckRoot = new THREE.Group();
  neckRoot.position.set(0, 3.14, 0.78);
  neckRoot.userData.base = 0.55;          // ~32 deg forward lean
  neckRoot.rotation.x = 0.55;
  body.add(neckRoot);
  G.neckRoot = neckRoot; G.verts = [];
  let parent = neckRoot;
  const VB = 0.028;                        // per-vertebra curvature
  for (let i = 0; i < 7; i++) {
    const v = new THREE.Group();
    v.position.set(0, i === 0 ? 0.06 : 0.26, 0);
    v.userData.base = VB;
    v.rotation.x = VB;
    const r = 0.225 - i * 0.011;
    const mesh = new THREE.Mesh(capsuleGeo(r, 0.10, 14), G.mats.neck);
    mesh.position.y = 0.13;
    mesh.castShadow = true;
    v.add(mesh);
    // mane ridge on the dorsal edge
    const mane = ellipsoid(0.055, [0.5, 1.0, 0.6], G.mats.mane);
    mane.position.set(0, 0.13, -r - 0.01);
    v.add(mane);
    parent.add(v);
    G.verts.push(v);
    parent = v;
  }

  /* ---------- head ---------- */
  const head = new THREE.Group();
  head.position.set(0, 0.24, 0.05);
  parent.add(head);
  G.head = head;
  // base pitch: counter-rotate the neck curve so the muzzle points forward
  head.userData.base = -(neckRoot.userData.base + 7 * VB) + 0.34;
  head.rotation.x = head.userData.base;

  addE(head, 0.24, [0.78, 0.85, 1.05], 0, 0.02, 0.18, G.mats.head);    // skull
  addE(head, 0.19, [0.70, 0.68, 1.55], 0, -0.08, 0.50, G.mats.head);   // muzzle
  addE(head, 0.10, [0.78, 0.62, 0.95], 0, -0.13, 0.70, G.mats.belly);  // pale lip
  addE(head, 0.085, [0.62, 0.50, 1.25], 0, -0.20, 0.34, G.mats.head);   // jaw fill
  addE(head, 0.07, [1.0, 0.55, 1.25], 0.145, 0.12, 0.28, G.mats.head); // brow R
  addE(head, 0.07, [1.0, 0.55, 1.25], -0.145, 0.12, 0.28, G.mats.head);// brow L
  // nostrils
  addE(head, 0.028, [1, 1, 1], 0.058, -0.045, 0.70, G.mats.dark);
  addE(head, 0.028, [1, 1, 1], -0.058, -0.045, 0.70, G.mats.dark);

  // eyes + catchlights (stored for blink)
  G.eyes = [];
  for (const s of [1, -1]) {
    const eye = ellipsoid(0.056, [1, 1, 1], G.mats.eye);
    eye.position.set(0.155 * s, 0.045, 0.335);
    const spark = ellipsoid(0.014, [1, 1, 1], G.mats.sparkle);
    spark.position.set(0.028 * s, 0.02, 0.045);
    eye.add(spark);                       // scaled mesh w/ child: spark is a sphere, scale is 1 — safe
    head.add(eye);
    G.eyes.push(eye);
  }

  // ossicones
  for (const s of [1, -1]) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.16, 8), G.mats.horn);
    h.position.set(0.075 * s, 0.21, 0.10);
    h.rotation.z = -0.12 * s; h.rotation.x = -0.15;
    h.castShadow = true;
    head.add(h);
    const knob = ellipsoid(0.048, [1, 0.85, 1], G.mats.knob);
    knob.position.set(0.087 * s, 0.30, 0.083);
    head.add(knob);
  }

  // ears (pivots flick)
  G.ears = [];
  for (const s of [1, -1]) {
    const piv = new THREE.Group();
    piv.position.set(0.175 * s, 0.09, 0.0);
    piv.rotation.set(-0.55, 0, 0.55 * s);
    const ear = ellipsoid(0.14, [0.34, 0.62, 1.0], G.mats.head);
    ear.position.set(0, 0, 0.13);
    piv.add(ear);
    head.add(piv);
    G.ears.push(piv);
  }

  /* ---------- tail ---------- */
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 2.72, -1.02);
  tailRoot.rotation.x = -0.5;
  body.add(tailRoot);
  G.tailRoot = tailRoot; G.tailSegs = [];
  let tp = tailRoot;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0 : -0.17, 0);
    seg.userData.base = -0.10;
    seg.rotation.x = -0.10;
    const m = new THREE.Mesh(capsuleGeo(0.045 - i * 0.005, 0.09, 8),
      i < 4 ? G.mats.legUpper : G.mats.mane);
    m.position.y = -0.10;
    m.castShadow = true;
    seg.add(m);
    tp.add(seg);
    G.tailSegs.push(seg);
    tp = seg;
  }
  const tuft = ellipsoid(0.07, [1.1, 1.9, 1.1], G.mats.mane);
  tuft.position.set(0, -0.24, 0);
  tp.add(tuft);

  buildLegs(G);   // defined below
  calibrate(G);
  return G;
}

/* ---------- legs ---------- */
function buildLegs(G) {
  G.legs = [];
  const M = G.mats;
  const mesh = (geo, m) => { const x = new THREE.Mesh(geo, m); x.castShadow = true; return x; };
  const capsuleMesh = (r, len, m, y) => {
    const x = mesh(capsuleGeo(r, len, 12), m);
    x.position.y = y; return x;
  };
  const hoofAssembly = (parent, M) => {
    // coronet band + hoof
    const cor = mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.045, 10), M.legLower);
    cor.position.y = -0.045; parent.add(cor);
    const hoof = mesh(new THREE.CylinderGeometry(0.088, 0.115, 0.135, 10), M.hoof);
    hoof.position.y = -0.13; parent.add(hoof);
    return hoof;
  };

  for (const side of [1, -1]) {
    const leg = { side, hooves: [] };

    /* FRONT: shoulder -> (humerus+forearm) -> carpus -> metacarpus -> hoof */
    {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.34 * side, 2.58, 0.60);
      shoulder.userData.base = 0;
      G.body.add(shoulder);
      const upper = capsuleMesh(0.155, 1.12, M.legUpper, -0.72);
      shoulder.add(upper);
      const deltoid = mesh(new THREE.SphereGeometry(0.20, 14, 12), M.legUpper);
      deltoid.scale.set(0.8, 1.1, 0.9); deltoid.position.set(0, -0.12, 0.02);
      shoulder.add(deltoid);

      const elbow = new THREE.Group();
      elbow.position.set(0, -1.42, 0);
      elbow.userData.base = 0;
      shoulder.add(elbow);
      const carpalKnob = mesh(new THREE.SphereGeometry(0.145, 14, 12), M.legUpper);
      carpalKnob.scale.set(0.8, 1.05, 0.9); carpalKnob.position.y = 0.01;
      elbow.add(carpalKnob);
      const cannon = capsuleMesh(0.092, 1.00, M.legLower, -0.60);
      elbow.add(cannon);

      const fetlock = new THREE.Group();
      fetlock.position.set(0, -1.12, 0);
      fetlock.userData.base = 0.14;
      fetlock.rotation.x = 0.14;
      elbow.add(fetlock);
      const hoof = hoofAssembly(fetlock, M);
      leg.kind = 'front'; leg.pivot = shoulder; leg.mid = elbow;
      leg.hoof = hoof;
    }

    /* HIND: hip -> femur -> stifle -> tibia -> hock -> cannon -> hoof */
    {
      const hip = new THREE.Group();
      hip.position.set(0.36 * side, 2.55, -0.58);
      hip.userData.base = 0.20;           // thigh slopes forward-down
      hip.rotation.x = 0.20;
      G.body.add(hip);
      const haunch = mesh(new THREE.SphereGeometry(0.40, 16, 12), M.legUpper);
      haunch.scale.set(0.40, 0.52, 0.46); haunch.position.set(0.02 * side, -0.10, -0.02);
      hip.add(haunch);
      const thigh = capsuleMesh(0.175, 0.62, M.legUpper, -0.50);
      hip.add(thigh);

      const stifle = new THREE.Group();
      stifle.position.set(0, -0.82, 0);
      stifle.userData.base = -0.55;       // tibia heads back-down to the hock
      stifle.rotation.x = -0.55;
      hip.add(stifle);
      const gaskin = capsuleMesh(0.125, 0.52, M.legUpper, -0.385);
      stifle.add(gaskin);

      const hock = new THREE.Group();
      hock.position.set(0, -0.78, 0);
      hock.userData.base = 0.35;          // cannon returns to vertical
      hock.rotation.x = 0.35;
      stifle.add(hock);
      const hockKnob = mesh(new THREE.SphereGeometry(0.115, 14, 12), M.legUpper);
      hockKnob.scale.set(0.75, 1.0, 1.05); hockKnob.position.y = 0.0;
      hock.add(hockKnob);
      const cannon2 = capsuleMesh(0.088, 0.95, M.legLower, -0.565);
      hock.add(cannon2);

      const fetlock = new THREE.Group();
      fetlock.position.set(0, -1.05, 0);
      fetlock.userData.base = 0.13;
      fetlock.rotation.x = 0.13;
      hock.add(fetlock);
      const hoof = hoofAssembly(fetlock, M);

      const leg2 = { side, kind: 'hind', pivot: hip, stifle, hock, hoof };
      leg.hind = leg2;
      G.legs.push(leg2);
    }
    G.legs.push(leg);                     // front leg record
  }
}

/* Drop every hoof exactly onto y=0 (measured from the built rig) */
function calibrate(G) {
  const v = new THREE.Vector3();
  G.group.updateMatrixWorld(true);
  for (const L of G.legs) {
    L.hoof.getWorldPosition(v);
    L.pivot.position.y -= (v.y + 0.065);  // hoof mesh center sits 6.5cm above ground
  }
  G.group.updateMatrixWorld(true);
}
