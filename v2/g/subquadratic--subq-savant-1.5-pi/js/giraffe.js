/* Procedural giraffe: lofted body parts, articulated legs solved with IK and
   a gait that keeps every planted hoof fixed in world space. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;

  function basisQuat(zDir, upHint) {
    const z = zDir.clone().normalize();
    let x = new V3().crossVectors(upHint, z);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    x.normalize();
    const y = new V3().crossVectors(z, x).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  G.Giraffe = function (opts) {
    this.opts = opts;
    this.isCalf = !!opts.isCalf;
    this.scene = opts.scene;
    this.path = opts.path;
    this.L = this.path.getLength();
    this.cycleDist = opts.cycleDist;
    this.duty = opts.duty === undefined ? 0.80 : opts.duty;
    this.phaseShift = opts.phaseShift || 0;
    this.name = opts.name || (this.isCalf ? 'calf' : 'mother');
    this._tmpA = new V3(); this._tmpB = new V3(); this._tmpC = new V3();

    this.setupDimensions();
    this.buildMaterials();
    this.buildBody();
    this.buildLegs();
  };

  G.Giraffe.prototype.setupDimensions = function () {
    const calf = this.isCalf;
    this.centerY = calf ? 0.94 : 2.42;
    this.thick = calf ? 0.49 : 1.0;
    if (calf) {
      this.torsoHalfLen = 0.53;
      this.torsoProfiles = [
        [-0.53, 0.075, 0.100, -0.015], [-0.48, 0.160, 0.210, -0.015], [-0.36, 0.200, 0.255, -0.008],
        [-0.18, 0.215, 0.272, 0.000], [0.02, 0.220, 0.278, 0.008], [0.20, 0.213, 0.272, 0.015],
        [0.36, 0.190, 0.250, 0.022], [0.46, 0.150, 0.210, 0.026], [0.52, 0.080, 0.130, 0.028]
      ];
      this.baseY = 1.075; this.baseZ = 0.36;
      this.n1 = 0.35; this.n2 = 0.38;
      this.standUp = 0.59; this.standFwd = 0.21;
      this.headLen = 0.40;
      this.standHeadDir = new V3(0, -0.36, 0.93).normalize();
      this.drinkHeadDir = new V3(0, -0.86, 0.51).normalize();
      this.bobAmp = 0.010;
      this.legsDef = [
        { name: 'HL', x: 0.150, z: -0.31, dy: -0.10, front: false, offset: 0.00, lengths: [0.36, 0.40, 0.36], pastern: 0.09, lift: 0.10 },
        { name: 'FL', x: 0.170, z: 0.31, dy: -0.12, front: true, offset: 0.25, lengths: [0.33, 0.37, 0.39], pastern: 0.09, lift: 0.10 },
        { name: 'HR', x: -0.150, z: -0.31, dy: -0.10, front: false, offset: 0.50, lengths: [0.36, 0.40, 0.36], pastern: 0.09, lift: 0.10 },
        { name: 'FR', x: -0.170, z: 0.31, dy: -0.12, front: true, offset: 0.75, lengths: [0.33, 0.37, 0.39], pastern: 0.09, lift: 0.10 }
      ];
    } else {
      this.torsoHalfLen = 1.08;
      this.torsoProfiles = [
        [-1.08, 0.145, 0.190, -0.060], [-0.98, 0.300, 0.435, -0.055], [-0.78, 0.390, 0.540, -0.040],
        [-0.45, 0.425, 0.580, -0.012], [-0.05, 0.435, 0.590, 0.015], [0.34, 0.420, 0.588, 0.045],
        [0.68, 0.380, 0.560, 0.072], [0.92, 0.300, 0.465, 0.088], [1.06, 0.165, 0.265, 0.095]
      ];
      this.baseY = 2.84; this.baseZ = 0.76;
      this.n1 = 1.20; this.n2 = 1.25;
      this.standUp = 2.17; this.standFwd = 0.62;
      this.headLen = 0.72;
      this.standHeadDir = new V3(0, -0.34, 0.94).normalize();
      this.drinkHeadDir = new V3(0, -0.945, 0.327).normalize();
      this.bobAmp = 0.022;
      this.legsDef = [
        { name: 'HL', x: 0.30, z: -0.64, dy: -0.18, front: false, offset: 0.00, lengths: [0.70, 0.82, 0.72], pastern: 0.16, lift: 0.17 },
        { name: 'FL', x: 0.34, z: 0.64, dy: -0.20, front: true, offset: 0.25, lengths: [0.66, 0.78, 0.78], pastern: 0.16, lift: 0.17 },
        { name: 'HR', x: -0.30, z: -0.64, dy: -0.18, front: false, offset: 0.50, lengths: [0.70, 0.82, 0.72], pastern: 0.16, lift: 0.17 },
        { name: 'FR', x: -0.34, z: 0.64, dy: -0.20, front: true, offset: 0.75, lengths: [0.66, 0.78, 0.78], pastern: 0.16, lift: 0.17 }
      ];
    }
    this.neckBaseLocal = new V3(0, this.baseY - this.centerY, this.baseZ);
    this.tailLen = calf ? 0.42 : 0.70;
  };

  G.Giraffe.prototype.buildMaterials = function () {
    const calf = this.isCalf;
    const palette = calf
      ? ['#8e4a23', '#9c552b', '#a65e30', '#934d27', '#864621']
      : ['#6b3514', '#7b4018', '#88481b', '#733a16', '#81431a'];
    const lineColor = calf ? '#d7b890' : '#d9c199';
    this.bodyTex = G.makeCoatTexture({
      size: 512, cols: calf ? 10 : 9, rows: calf ? 10 : 9,
      palette: palette, lineColor: lineColor,
      lineWidth: calf ? 0.098 : 0.078, softness: calf ? 0.058 : 0.018,
      seed: calf ? 51 : 17, warp: calf ? 0.055 : 0.036, warp2: calf ? 0.028 : 0.018,
      mottle: calf ? 0.11 : 0.10, anisotropy: 8
    });
    this.smallTex = G.makeCoatTexture({
      size: 384, cols: calf ? 7 : 5, rows: calf ? 11 : 8,
      palette: palette, lineColor: lineColor,
      lineWidth: calf ? 0.115 : 0.090, softness: calf ? 0.070 : 0.020,
      seed: calf ? 63 : 29, warp: calf ? 0.060 : 0.040, warp2: calf ? 0.028 : 0.018,
      mottle: calf ? 0.10 : 0.09, anisotropy: 8
    });

    this.mats = {
      body: new THREE.MeshStandardMaterial({ map: this.bodyTex, roughness: calf ? 0.95 : 0.84, metalness: 0.0 }),
      small: new THREE.MeshStandardMaterial({ map: this.smallTex, roughness: calf ? 0.95 : 0.86, metalness: 0.0 }),
      mane: new THREE.MeshStandardMaterial({ color: 0x362113, roughness: 1.0 }),
      hoof: new THREE.MeshStandardMaterial({ color: 0x231b16, roughness: 0.55, metalness: 0.0 }),
      eye: new THREE.MeshStandardMaterial({ color: 0x080605, roughness: 0.08, metalness: 0.0 }),
      glint: new THREE.MeshBasicMaterial({ color: 0xfff6e2 }),
      nose: new THREE.MeshStandardMaterial({ color: 0x3c2b23, roughness: 0.82 }),
      earInner: new THREE.MeshStandardMaterial({ color: 0xd9b49b, roughness: 0.9 }),
      lowerLip: new THREE.MeshStandardMaterial({ color: 0x6b4a3b, roughness: 0.85 })
    };
    if (calf) {
      // a little fuzz: reuse the coat map as a subtle bump map
      this.mats.body.bumpMap = this.bodyTex; this.mats.body.bumpScale = 0.012;
      this.mats.small.bumpMap = this.smallTex; this.mats.small.bumpScale = 0.010;
    }
  };

  G.Giraffe.prototype.addMesh = function (parent, mesh, shadow) {
    if (shadow !== false) { mesh.castShadow = true; mesh.receiveShadow = true; }
    parent.add(mesh);
    return mesh;
  };

  G.Giraffe.prototype.buildBody = function () {
    const calf = this.isCalf, th = this.thick;
    this.root = new THREE.Group();
    this.root.name = this.name + '_root';
    this.scene.add(this.root);
    this.body = new THREE.Group();
    this.body.name = this.name + '_body';
    this.root.add(this.body);

    // ---- torso: lofted along Z from rump to chest
    const torso = G.loftMesh(this.torsoProfiles.map(function (p) {
      // 4th value lifts the section; after rotateX(+90deg) local -Z becomes +Y
      return { y: p[0], rx: p[1], rz: p[2], z: -(p[3] || 0) };
    }), 22, this.mats.body, { vRepeat: calf ? 1.25 : 1.35 });
    torso.geometry.rotateX(Math.PI / 2);
    this.torsoMesh = torso;
    this.addMesh(this.body, torso);

    // ---- neck (two articulated lofted segments)
    this.neckLower = new THREE.Group();
    this.neckUpper = new THREE.Group();
    this.scene.add(this.neckLower);
    this.scene.add(this.neckUpper);

    const nl = this.n1, nu = this.n2;
    const nr = calf ? 0.54 : 1.0;
    const lowerSections = [
      { y: 0.0, rx: 0.30 * nr, rz: 0.32 * nr },
      { y: -nl * 0.28, rx: 0.265 * nr, rz: 0.285 * nr },
      { y: -nl * 0.65, rx: 0.205 * nr, rz: 0.22 * nr },
      { y: -nl, rx: 0.155 * nr, rz: 0.17 * nr }
    ];
    const upperSections = [
      { y: 0.0, rx: 0.155 * nr, rz: 0.17 * nr },
      { y: -nu * 0.30, rx: 0.138 * nr, rz: 0.15 * nr },
      { y: -nu * 0.72, rx: 0.116 * nr, rz: 0.128 * nr },
      { y: -nu, rx: 0.10 * nr, rz: 0.112 * nr }
    ];
    this.neckLowerMesh = G.loftMesh(lowerSections, 16, this.mats.body, { vRepeat: 1.0 });
    this.neckUpperMesh = G.loftMesh(upperSections, 16, this.mats.body, { vRepeat: 1.0 });
    this.neckLowerMesh.castShadow = true; this.neckLowerMesh.receiveShadow = true;
    this.neckUpperMesh.castShadow = true; this.neckUpperMesh.receiveShadow = true;
    this.neckLower.add(this.neckLowerMesh);
    this.neckUpper.add(this.neckUpperMesh);

    // joint filler at the middle of the neck
    const neckJoint = new THREE.Mesh(new THREE.SphereGeometry(0.158 * nr, 14, 10), this.mats.body);
    neckJoint.scale.set(1.0, 1.0, 1.06);
    neckJoint.castShadow = true;
    this.neckUpper.add(neckJoint);

    // mane along the dorsal (+Z) side of both neck segments
    const self = this;
    function addMane(seg, length, sections, scale) {
      const count = Math.max(5, Math.round(length / (0.105 * scale)));
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count;
        const y = -length * f;
        // interpolate radius rz at this y
        let rr = sections[sections.length - 1].rz;
        for (let k = 0; k < sections.length - 1; k++) {
          const a = sections[k], b = sections[k + 1];
          if (y <= a.y && y >= b.y) {
            const tt = (a.y - y) / (a.y - b.y);
            rr = G.lerp(a.rz, b.rz, tt); break;
          }
        }
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.028 * scale, 0.115 * scale, 5), self.mats.mane);
        cone.rotation.x = Math.PI / 2;
        cone.position.set(0, y, rr * 0.94);
        cone.castShadow = false;
        seg.add(cone);
      }
    }
    addMane(this.neckLower, nl, lowerSections, calf ? 0.55 : 1.0);
    addMane(this.neckUpper, nu, upperSections, calf ? 0.55 : 1.0);

    // ---- head group (origin at poll, +Z toward the muzzle)
    this.head = new THREE.Group();
    this.scene.add(this.head);
    const hl = this.headLen;
    const hr = calf ? 1.0 : 1.0;
    const hs = calf ? 1.0 : 1.0;
    const headSections = calf ? [
      { y: 0.0, rx: 0.098, rz: 0.110 }, { y: 0.060, rx: 0.122, rz: 0.135 },
      { y: 0.14, rx: 0.120, rz: 0.133 }, { y: 0.24, rx: 0.100, rz: 0.114 },
      { y: 0.33, rx: 0.078, rz: 0.094 }, { y: 0.38, rx: 0.062, rz: 0.076 },
      { y: 0.40, rx: 0.044, rz: 0.050 }
    ] : [
      { y: 0.0, rx: 0.155, rz: 0.17 }, { y: 0.10, rx: 0.19, rz: 0.205 },
      { y: 0.24, rx: 0.185, rz: 0.205 }, { y: 0.40, rx: 0.155, rz: 0.175 },
      { y: 0.56, rx: 0.125, rz: 0.145 }, { y: 0.68, rx: 0.105, rz: 0.12 },
      { y: 0.72, rx: 0.075, rz: 0.085 }
    ];
    const headMesh = G.loftMesh(headSections, 18, this.mats.small, { vRepeat: calf ? 0.8 : 0.75 });
    headMesh.geometry.rotateX(Math.PI / 2);
    this.addMesh(this.head, headMesh);

    const tipRx = calf ? 0.070 : 0.098, tipRy = calf ? 0.080 : 0.112;
    // soft muzzle pad and nostrils
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), this.mats.nose);
    muzzle.scale.set(tipRx * 0.92, tipRy * 0.72, calf ? 0.050 : 0.075);
    muzzle.position.set(0, -tipRy * 0.18, hl - (calf ? 0.012 : 0.022));
    this.addMesh(this.head, muzzle);
    [-1, 1].forEach(function (s) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(calf ? 0.010 : 0.018, 8, 6), this.mats.eye);
      nostril.scale.set(1.0, 0.75, 0.6);
      nostril.position.set(s * tipRx * 0.42, -tipRy * 0.12, hl + (calf ? 0.020 : 0.036));
      this.head.add(nostril);
    }, this);
    // mouth / lower lip: a small dark curve just under the muzzle
    const lip = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), this.mats.lowerLip);
    lip.scale.set(tipRx * 0.58, calf ? 0.014 : 0.026, calf ? 0.035 : 0.055);
    lip.position.set(0, -tipRy * 0.68, hl - (calf ? 0.035 : 0.055));
    this.head.add(lip);

    // eyes
    const eyeScale = calf ? 1.0 : 1.0;
    const eyeZ = hl * (calf ? 0.30 : 0.33);
    const eyeX = calf ? 0.112 : 0.168;
    const eyeY = calf ? 0.038 : 0.055;
    const eyeR = calf ? 0.030 : 0.040;
    this.eyes = [];
    [-1, 1].forEach(function (s) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 12, 8), this.mats.eye);
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.scale.set(0.85, 1.0, 1.0);
      this.head.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.24, 6, 4), this.mats.glint);
      glint.position.set(s * (eyeX + eyeR * 0.55), eyeY + eyeR * 0.32, eyeZ + eyeR * 0.45);
      this.head.add(glint);
      this.eyes.push(eye);
    }, this);
    // eyelid / brow ridge blending eyes into the coat
    [-1, 1].forEach(function (s) {
      const brow = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 1.25, 10, 6), this.mats.small);
      brow.scale.set(0.72, 0.62, 1.15);
      brow.position.set(s * (eyeX - eyeR * 0.28), eyeY + eyeR * 0.55, eyeZ - eyeR * 0.15);
      this.head.add(brow);
    }, this);

    // ears: large leaf-shaped pinnae, proportionally much larger on the calf
    this.ears = [];
    const earLen = calf ? 0.185 : 0.205;
    const earWid = calf ? 0.098 : 0.090;
    const earThick = calf ? 0.026 : 0.032;
    [-1, 1].forEach(function (s) {
      const ear = new THREE.Group();
      ear.position.set(s * (calf ? 0.080 : 0.130), calf ? 0.100 : 0.125, calf ? 0.082 : 0.11);
      const outer = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), this.mats.small);
      outer.scale.set(earThick, earLen, earWid);
      outer.castShadow = true;
      ear.add(outer);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), this.mats.earInner);
      inner.scale.set(earThick * 0.45, earLen * 0.74, earWid * 0.62);
      inner.position.set(-s * earThick * 0.55, -earLen * 0.05, earWid * 0.20);
      ear.add(inner);
      ear.rotation.z = -s * (calf ? 1.22 : 1.18);
      ear.rotation.x = -0.20;
      ear.userData.side = s;
      ear.userData.baseZ = ear.rotation.z;
      this.head.add(ear);
      this.ears.push(ear);
    }, this);

    // ossicones: substantial knobbed horns on the mother, small furry buds on the calf
    this.ossicones = [];
    [-1, 1].forEach(function (s) {
      const g = new THREE.Group();
      if (calf) {
        const bud = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.040, 8), this.mats.mane);
        bud.position.y = 0.020; g.add(bud);
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), this.mats.mane);
        tuft.position.y = 0.055; tuft.scale.set(1, 0.8, 1); g.add(tuft);
        g.position.set(s * 0.054, 0.120, 0.060);
      } else {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.040, 0.185, 10), this.mats.mane);
        shaft.position.y = 0.092; g.add(shaft);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), this.mats.mane);
        knob.position.y = 0.19; knob.scale.set(1, 0.86, 1); g.add(knob);
        g.position.set(s * 0.082, 0.185, 0.085);
      }
      g.rotation.z = -s * 0.14;
      g.rotation.x = -0.12;
      g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      this.head.add(g);
      this.ossicones.push(g);
    }, this);

    // ---- tail, attached to the body group
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.20 * (calf ? 0.9 : 1.0), -this.torsoHalfLen + (calf ? 0.06 : 0.10));
    const tl = this.tailLen;
    const tailMesh = G.loftMesh([
      { y: 0.0, rx: 0.060 * th, rz: 0.060 * th }, { y: -tl * 0.35, rx: 0.045 * th, rz: 0.045 * th },
      { y: -tl * 0.78, rx: 0.032 * th, rz: 0.032 * th }, { y: -tl, rx: 0.026 * th, rz: 0.026 * th }
    ], 10, this.mats.small, { vRepeat: 2.0 });
    this.addMesh(this.tail, tailMesh);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075 * th, 10, 8), this.mats.mane);
    tuft.scale.set(0.85, 1.75, 0.85);
    tuft.position.y = -tl - 0.055 * th;
    this.addMesh(this.tail, tuft);
    this.tail.rotation.x = calf ? 0.30 : 0.38;
    this.body.add(this.tail);
  };

  G.Giraffe.prototype.buildLegs = function () {
    const calf = this.isCalf, th = this.thick;
    this.legs = [];
    this.legsDef.forEach(function (d) {
      const leg = {
        name: d.name, x: d.x, z: d.z, dy: d.dy, front: d.front, offset: d.offset,
        lengths: d.lengths.slice(), pastern: d.pastern, lift: d.lift
      };
      const defs = [
        { key: 'upper', key: 'upper', len: d.lengths[0] },
        { key: 'lower', key: 'lower', len: d.lengths[1] },
        { key: 'cannon', key: 'cannon', len: d.lengths[2] }
      ];
      leg.groups = {};
      leg.groups.upper = new THREE.Group();
      leg.groups.lower = new THREE.Group();
      leg.groups.cannon = new THREE.Group();
      leg.groups.hoof = new THREE.Group();
      this.scene.add(leg.groups.upper, leg.groups.lower, leg.groups.cannon, leg.groups.hoof);

      const l1 = d.lengths[0], l2 = d.lengths[1], l3 = d.lengths[2];
      const isFront = d.front;
      const topThick = (isFront ? 1.0 : 1.10);
      // upper segment
      const upperGeo = G.loftGeometry([
        { y: 0.0, rx: 0.20 * th * topThick, rz: 0.25 * th * topThick },
        { y: -l1 * 0.40, rx: 0.155 * th * topThick, rz: 0.20 * th * topThick },
        { y: -l1 * 0.82, rx: 0.112 * th, rz: 0.14 * th },
        { y: -l1, rx: 0.098 * th, rz: 0.118 * th }
      ], 12, this.mats.small, { vRepeat: 1.5 });
      leg.upperMesh = new THREE.Mesh(upperGeo, this.mats.small);
      leg.upperMesh.castShadow = true; leg.upperMesh.receiveShadow = true;
      leg.groups.upper.add(leg.upperMesh);

      // lower segment
      const lowerGeo = G.loftGeometry([
        { y: 0.0, rx: 0.100 * th, rz: 0.120 * th },
        { y: -l2 * 0.35, rx: 0.085 * th, rz: 0.100 * th },
        { y: -l2 * 0.80, rx: 0.068 * th, rz: 0.080 * th },
        { y: -l2, rx: 0.075 * th, rz: 0.085 * th }
      ], 12, this.mats.small, { vRepeat: 1.8 });
      leg.lowerMesh = new THREE.Mesh(lowerGeo, this.mats.small);
      leg.lowerMesh.castShadow = true; leg.lowerMesh.receiveShadow = true;
      leg.groups.lower.add(leg.lowerMesh);

      // cannon
      const cannonGeo = G.loftGeometry([
        { y: 0.0, rx: 0.074 * th, rz: 0.084 * th },
        { y: -l3 * 0.45, rx: 0.055 * th, rz: 0.063 * th },
        { y: -l3 * 0.86, rx: 0.052 * th, rz: 0.060 * th },
        { y: -l3, rx: 0.064 * th, rz: 0.072 * th }
      ], 10, this.mats.small, { vRepeat: 2.2 });
      leg.cannonMesh = new THREE.Mesh(cannonGeo, this.mats.small);
      leg.cannonMesh.castShadow = true; leg.cannonMesh.receiveShadow = true;
      leg.groups.cannon.add(leg.cannonMesh);

      // joint knobs (elbow/knee, carpus/hock, fetlock)
      const j1 = new THREE.Mesh(new THREE.SphereGeometry(0.095 * th, 12, 8), this.mats.small);
      j1.position.set(0, -l1, 0.005); j1.castShadow = true; leg.groups.upper.add(j1);
      const j2 = new THREE.Mesh(new THREE.SphereGeometry(isFront ? 0.078 * th : 0.088 * th, 12, 8), this.mats.small);
      j2.position.set(0, -l2, 0.0); j2.castShadow = true; leg.groups.lower.add(j2);

      // pastern + hoof (local -Y runs from fetlock to the ground contact)
      const ph = d.pastern;
      const pasternGeo = G.loftGeometry([
        { y: 0.0, rx: 0.060 * th, rz: 0.070 * th },
        { y: -ph * 0.48, rx: 0.052 * th, rz: 0.060 * th }
      ], 10, this.mats.small, { vRepeat: 0.6 });
      const pasternMesh = new THREE.Mesh(pasternGeo, this.mats.small);
      pasternMesh.castShadow = true; leg.groups.hoof.add(pasternMesh);
      const hoofGeo = G.loftGeometry([
        { y: -ph * 0.40, rx: 0.060 * th, rz: 0.070 * th },
        { y: -ph * 0.70, rx: 0.080 * th, rz: 0.090 * th },
        { y: -ph, rx: 0.090 * th, rz: 0.100 * th }
      ], 12, this.mats.hoof, { vRepeat: 0.5 });
      const hoofMesh = new THREE.Mesh(hoofGeo, this.mats.hoof);
      hoofMesh.castShadow = true; hoofMesh.receiveShadow = true;
      leg.groups.hoof.add(hoofMesh);
      const fetlock = new THREE.Mesh(new THREE.SphereGeometry(0.060 * th, 10, 8), this.mats.small);
      fetlock.position.set(0, 0, 0); fetlock.castShadow = true; leg.groups.hoof.add(fetlock);

      this.legs.push(leg);
    }, this);
  };

  // World position of a hoof plant for a leg when the animal's path distance is sPlant.
  G.Giraffe.prototype.plantPos = function (leg, sPlant, out) {
    out = out || new V3();
    const u = G.mod(sPlant / this.L, 1);
    const p = this.path.getPointAt(u, this._tmpA);
    const tan = this.path.getTangentAt(u, this._tmpB);
    // local +X (animal's left) and local +Z (forward) in world XZ
    const lx = tan.z, lz = -tan.x;
    const x = p.x + lx * leg.x + tan.x * leg.z;
    const z = p.z + lz * leg.x + tan.z * leg.z;
    return out.set(x, G.groundHeight(x, z), z);
  };

  G.Giraffe.prototype.getFootTarget = function (leg, s, out) {
    out = out || new V3();
    const q = s / this.cycleDist + this.phaseShift + leg.offset;
    const k = Math.floor(q);
    const frac = q - k;
    const duty = this.duty;
    const sTd = (k - this.phaseShift - leg.offset) * this.cycleDist;
    const mid = sTd + duty * this.cycleDist * 0.5;
    const plantA = this.plantPos(leg, mid, this._tmpC).clone();
    if (frac < duty) return out.copy(plantA);
    const u = (frac - duty) / (1 - duty);
    const plantB = this.plantPos(leg, mid + this.cycleDist, new V3());
    const e = u * u * (3 - 2 * u);
    out.set(G.lerp(plantA.x, plantB.x, e), 0, G.lerp(plantA.z, plantB.z, e));
    const gy = G.lerp(plantA.y, plantB.y, e);
    out.y = gy + leg.lift * Math.pow(Math.sin(Math.PI * u), 1.1);
    return out;
  };

  // Find a path distance near sGuess where every hoof is in stance.
  G.Giraffe.prototype.snapStopDistance = function (sGuess) {
    const target = 0.025;
    let bestS = sGuess, bestErr = 1e9;
    // p = frac(s / cycleDist + phaseShift); want p == target and all legs in stance.
    for (let n = -2; n <= 2; n++) {
      const k = Math.round(sGuess / this.cycleDist) + n;
      const s = (k + target - this.phaseShift) * this.cycleDist;
      // verify all four legs are in stance at s
      let ok = true;
      for (let i = 0; i < this.legsDef.length; i++) {
        const q = s / this.cycleDist + this.phaseShift + this.legsDef[i].offset;
        if (q - Math.floor(q) >= this.duty - 1e-6) ok = false;
      }
      if (!ok) continue;
      const err = Math.abs(s - sGuess);
      if (err < bestErr) { bestErr = err; bestS = s; }
    }
    return bestS;
  };

  G.Giraffe.prototype.setupHead = function (dir, upHint) {
    this.head.quaternion.copy(basisQuat(dir, upHint));
  };

  /* pose fields:
       s                 path distance (metres)
       drinkBlend        0..1 head lowered to water
       drinkTargetR     radius from waterhole centre where muzzle touches water
       lookYaw           small head turn in radians
       pitch, roll, dip  extra body pose (radians / metres)
       bob                extra vertical body offset
       legOverride       optional [{name, lift 0..1, targetX, targetZ}]
       tailSwish         tail phase offset / amplitude
     */
  G.Giraffe.prototype.update = function (t, pose) {
    const calf = this.isCalf;
    const s = pose.s;
    const u = G.mod(s / this.L, 1);
    const p = this.path.getPointAt(u, this._tmpA).clone();
    const tan = this.path.getTangentAt(u, this._tmpB).clone();
    const yaw = Math.atan2(tan.x, tan.z) + (pose.yaw || 0);
    const ground = G.groundHeight(p.x, p.z);

    // gait bob & sway (frozen when s is frozen, so planted feet never slide)
    const cyclePos = (s / this.cycleDist) * G.TWO_PI;
    const gaitBob = -this.bobAmp * (0.5 - 0.5 * Math.cos(2 * cyclePos + 0.6));
    const gaitRoll = (calf ? 0.012 : 0.010) * Math.sin(cyclePos + 0.3);
    const gaitPitch = (calf ? 0.006 : 0.004) * Math.sin(2 * cyclePos + 1.1);

    this.root.position.set(p.x, ground + gaitBob + (pose.bob || 0), p.z);
    this.root.rotation.set(0, yaw, 0);
    this.root.updateMatrixWorld(true);

    const fwd = new V3(Math.sin(yaw), 0, Math.cos(yaw));
    const left = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new V3(0, 1, 0);

    const pitch = gaitPitch + (pose.pitch || 0);
    const roll = gaitRoll + (pose.roll || 0);
    const euler = new THREE.Euler(pitch, 0, roll, 'XYZ');
    this.body.position.set(0, this.centerY, 0);
    this.body.rotation.copy(euler);
    this.pose = { pitch: pitch, roll: roll, yaw: yaw, fwd: fwd, left: left, s: s, t: t };

    // ---------- legs
    const overrideMap = {};
    if (pose.legOverride) pose.legOverride.forEach(function (o) { overrideMap[o.name] = o; });
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      // hip / shoulder anchor in world space
      const anchorLocal = new V3(leg.x, leg.dy, leg.z).applyEuler(euler);
      anchorLocal.y += this.centerY;
      const S = this.root.localToWorld(anchorLocal.clone());
      // foot target
      const foot = this.getFootTarget(leg, s, new V3());
      const ov = overrideMap[leg.name];
      if (ov) {
        // a recovery step that lifts and puts the hoof back on its planted spot
        foot.y += leg.lift * Math.sin(Math.PI * G.clamp(ov.lift, 0, 1));
      }
      const F = new V3(foot.x, foot.y + leg.pastern, foot.z);
      const H = new V3(F.x, F.y + leg.lengths[2], F.z);
      const bend = fwd.clone().multiplyScalar(leg.front ? -1.0 : 1.0);
      const K = G.twoBoneIK(S, H, leg.lengths[0], leg.lengths[1], bend);

      G.orientSegment(leg.groups.upper, S, K, fwd.clone().multiplyScalar(-1));
      G.orientSegment(leg.groups.lower, K, H, fwd.clone().multiplyScalar(-1));
      G.orientSegment(leg.groups.cannon, H, F, fwd.clone().multiplyScalar(-1));
      G.orientSegment(leg.groups.hoof, F, foot, fwd.clone().multiplyScalar(-1));
      leg.footWorld = foot;
      leg.S = S;
    }

    // ---------- neck + head
    const baseLocal = this.neckBaseLocal.clone().applyEuler(euler);
    baseLocal.y += this.centerY;
    const baseW = this.root.localToWorld(baseLocal);
    const standPoll = baseW.clone()
      .add(new V3(0, this.standUp, this.standFwd).applyQuaternion(this.root.quaternion));
    // gentle idle/look bob
    standPoll.y += (calf ? 0.012 : 0.020) * Math.sin(t * 2.3 + (calf ? 1.1 : 0.0));
    const lookShift = new V3(Math.sin(pose.lookYaw || 0), 0, 0).applyQuaternion(this.root.quaternion);
    standPoll.add(lookShift.clone().multiplyScalar(calf ? 0.06 : 0.18));

    const blend = pose.drinkBlend || 0;
    let poll = standPoll;
    let headDir = new V3(0, this.standHeadDir.y, this.standHeadDir.z).applyQuaternion(this.root.quaternion);
    if (blend > 0.0001) {
      // muzzle target on the water surface, in front of the animal toward the centre
      const r = Math.sqrt(p.x * p.x + p.z * p.z);
      const dirIn = new V3(-p.x, 0, -p.z);
      if (r > 1e-4) dirIn.multiplyScalar(1 / r); else dirIn.set(0, 0, -1);
      const tr = pose.drinkTargetR === undefined ? 2.22 : pose.drinkTargetR;
      const wobble = Math.sin(t * 7.5) * 0.022;
      const muzzle = new V3(
        p.x + dirIn.x * (r - tr + wobble),
        G.WATER_Y + 0.012 + 0.006 * Math.sin(t * 9.0),
        p.z + dirIn.z * (r - tr + wobble)
      );
      let drinkDirLocal = new V3(0, this.drinkHeadDir.y, this.drinkHeadDir.z);
      // small lateral tongue motion
      drinkDirLocal.x = 0.04 * Math.sin(t * 5.0);
      drinkDirLocal.normalize();
      const drinkDir = drinkDirLocal.applyQuaternion(this.root.quaternion).normalize();
      const drinkPoll = muzzle.clone().sub(drinkDir.clone().multiplyScalar(this.headLen));
      poll = standPoll.clone().lerp(drinkPoll, blend);
      headDir = headDir.clone().lerp(drinkDir, blend).normalize();
    }

    const bendDirNeck = fwd.clone();
    const mid = G.twoBoneIK(baseW, poll, this.n1, this.n2, bendDirNeck);

    // dorsal reference for each neck segment
    function dorsal(segDir) {
      const df = segDir.dot(fwd), du = segDir.y;
      return fwd.clone().multiplyScalar(-du).add(up.clone().multiplyScalar(df)).normalize();
    }
    G.orientSegment(this.neckLower, baseW, mid, dorsal(poll.clone().sub(baseW).normalize()));
    G.orientSegment(this.neckUpper, mid, poll, dorsal(poll.clone().sub(baseW).normalize()));
    this.head.position.copy(poll);
    this.setupHead(headDir, up);
    this.mouthWorld = poll.clone().add(headDir.clone().multiplyScalar(this.headLen));
    this.pollWorld = poll.clone();
    this.headDirWorld = headDir.clone();
    this.neckBaseWorld = baseW.clone();
    this.baseWorld = baseW.clone();

    // ear flick
    for (let e = 0; e < this.ears.length; e++) {
      const ear = this.ears[e];
      ear.rotation.z = ear.userData.baseZ + 0.10 * Math.sin(t * 3.1 + e * 1.7 + (calf ? 0.8 : 0.0));
    }
    // tail swish
    const sw = pose.tailSwish === undefined ? 1 : pose.tailSwish;
    this.tail.rotation.z = sw * (calf ? 0.42 : 0.34) * Math.sin(t * 2.6 + (calf ? 1.4 : 0.0));
    this.tail.rotation.x = (calf ? 0.30 : 0.38) + 0.10 * Math.sin(t * 1.7 + 0.4);

    // keep a record for checks / debugging
    this.rootGround = ground;
  };

  // Utility: compute how far the nearest hoof is from its planted target (debugging aid).
  G.Giraffe.prototype.getFootWorld = function (name) {
    for (let i = 0; i < this.legs.length; i++) if (this.legs[i].name === name) return this.legs[i].footWorld;
    return null;
  };
})();
