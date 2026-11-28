/**
 * giraffe.js — a procedural, rigged, walking giraffe built entirely from
 * primitive geometry. No model files, no external assets.
 *
 * Coordinate system
 * -----------------
 *   - Y is up, the giraffe walks along +Z.
 *   - The root group is placed at ground level (hooves at y = 0).
 *   - Units are metres; total height is about 5.2 m at the shoulder/ossicone.
 *
 * Rig
 * ---
 *   Root
 *     Torso (barrel, shoulder, haunch, withers)
 *       ShoulderR / HipL / HipR  -> leg pivots at the joints
 *         Leg chain:  thigh -> knee -> hock -> pastern -> hoof
 *       Neck (6 segments) -> Ossicones + Head
 *     Tail
 *
 * Limb geometry is a chain of tapered cylinders. Each limb joint rotates on
 * X (forward/back swing), Z (abduction) and Y (yaw), so the FK chain reads as
 * a real four-legged walk with a slight diagonal-lag gait.
 */
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- shared materials ----------------------------------------------
function mat(color, roughness = 0.9, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, ...extra });
}

const MAT = {
  body: mat(0xc48a43),
  bodyLight: mat(0xd19b59),
  bodyDark: mat(0xa96c30),
  skin: mat(0xba7248),
  hoof: mat(0x2b211c, 0.72),
  hair: mat(0x5b3c23),
  horn: mat(0xe8dab4, 0.55, { metalness: 0.08 }),
  eye: new THREE.MeshStandardMaterial({ color: 0x1b1210, roughness: 0.08, metalness: 0.4 }),
  tongue: mat(0xd87676, 0.6),
  muzzle: mat(0xd2a06b),
};

// ---------- small helpers ------------------------------------------------
function tube(a, b, r0, r1, material, radial = 14) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r0, r1, len, radial, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function ball(r, material, seg = 14, ring = 10) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, ring), material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function cone(r, h, material, radial = 10) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, radial), material);
  m.castShadow = true;
  return m;
}

// =========================================================================
export class Giraffe {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = 'Giraffe';
    this.root.rotation.order = 'YXZ';
    scene.add(this.root);

    this.walkPhase = 0;
    this.speed = 0;
    this.time = 0;
    this.turnAmount = 0;

    this._buildTorso();
    this._buildNeck();
    this._buildLegs();
    this._buildTail();
    this._buildPattern();
  }

  // ------------------------------------------------------------- torso -----
  _buildTorso() {
    const torso = new THREE.Group();
    torso.name = 'Torso';
    this.root.add(torso);

    const bodyMat = MAT.body;

    // --- barrel: overlapping spheres forming a rounded barrel torso.
    const barrel = [
      [0.00, 0.00, 0.00, 0.80, 0.94, 0.95],  // x, y, z, rx, ry, rz
      [0.00, -0.02, -0.58, 0.76, 0.98, 1.0],
      [0.00, -0.04, -1.02, 0.70, 0.95, 0.97],
      [0.00, 0.00, 0.42, 0.72, 0.98, 1.0],
      [0.00, 0.04, 0.96, 0.62, 0.86, 0.95],
      [0.00, 0.00, 0.55, 0.72, 0.94, 1.0],
      [0.00, -0.02, -0.90, 0.70, 0.94, 1.0],
    ];
    for (const [x, y, z, sx, sy, sz] of barrel) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.86, 26, 18), bodyMat);
      m.position.set(x, 2.30 + y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.receiveShadow = true;
      torso.add(m);
    }

    // Shoulder blade and haunch volume.
    const shoulder = ball(0.68, bodyMat, 20, 14);
    shoulder.position.set(0, 2.32, 0.58);
    shoulder.scale.set(0.85, 0.95, 1.0);
    torso.add(shoulder);
    const haunch = ball(0.68, bodyMat, 20, 14);
    haunch.position.set(0, 2.32, -0.92);
    haunch.scale.set(0.85, 0.95, 1.0);
    torso.add(haunch);

    // Keel (breastbone ridge) and withers.
    const keel = cone(0.26, 1.2, MAT.bodyLight, 10);
    keel.position.set(0, 2.34, 0.14);
    keel.rotation.set(-0.85, 0, 0.04);
    keel.castShadow = true;
    torso.add(keel);

    const withers = cone(0.34, 0.8, MAT.bodyLight, 12);
    withers.position.set(0, 2.44, 0.94);
    withers.rotation.set(-0.6, 0, 0);
    withers.castShadow = true;
    torso.add(withers);

    this.torso = torso;
  }

  // --------------------------------------------------------------- neck ----
  _buildNeck() {
    const neck = new THREE.Group();
    neck.name = 'Neck';
    neck.position.set(0, 2.38, 0.92);
    this.root.add(neck);

    const SEG = 0.30;
    const COUNT = 7;
    this.neckSegments = [];

    for (let i = 0; i < COUNT; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, -SEG * i, 0);
      const t = 1 - i * 0.03;
      seg.add(tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -SEG, 0), 0.34 * t, 0.30 * t, MAT.body, 18));
      const joint = ball(0.33 * t, MAT.body, 16, 10);
      joint.position.y = -SEG * 0.5;
      joint.scale.set(1, 0.7, 1);
      seg.add(joint);
      neck.add(seg);
      this.neckSegments.push(seg);
    }

    // Neck stripe to break up the cylinder look.
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.17, SEG * COUNT, 8, 1, true),
      MAT.bodyLight
    );
    stripe.position.y = -SEG * COUNT / 2;
    stripe.rotation.z = 0.10;
    stripe.scale.set(0.9, 1.15, 1);
    neck.add(stripe);

    // Ossicones.
    const oss = new THREE.Group();
    oss.position.set(0, SEG * COUNT + 0.03, -0.02);
    for (const sx of [-1, 1]) {
      const o = new THREE.Group();
      o.position.x = sx * 0.075;
      const stem = cone(0.026, 0.18, MAT.horn, 8);
      stem.position.y = 0.09;
      stem.rotation.z = -sx * 0.10;
      o.add(stem);
      const knob = ball(0.048, MAT.skin, 10, 8);
      knob.position.set(0, 0.19, 0.01);
      o.add(knob);
      oss.add(o);
    }
    neck.add(oss);

    // Head.
    const head = new THREE.Group();
    head.name = 'Head';
    head.position.set(0, SEG * COUNT + 0.02, 0.0);
    neck.add(head);
    this.head = head;

    const skull = ball(0.34, MAT.body, 22, 16);
    skull.position.set(0, 0.05, -0.14);
    skull.scale.set(0.82, 0.92, 1.18);
    head.add(skull);

    const forehead = ball(0.30, MAT.body, 20, 14);
    forehead.position.set(0, 0.12, 0.13);
    forehead.scale.set(0.78, 0.82, 0.96);
    head.add(forehead);

    // Muzzle.
    const muzzle = new THREE.Group();
    muzzle.position.set(0, -0.04, 0.30);
    this.muzzle = muzzle;
    muzzle.add(tube(new THREE.Vector3(0, 0, -0.24), new THREE.Vector3(0, 0, 0.24), 0.16, 0.20, MAT.body, 16));
    const nose = ball(0.18, MAT.skin, 18, 14);
    nose.position.set(0, 0.0, 0.27);
    nose.scale.set(0.82, 0.78, 1.0);
    muzzle.add(nose);

    for (const sx of [-1, 1]) {
      const nostril = ball(0.024, MAT.hair, 8, 6);
      nostril.position.set(sx * 0.062, -0.035, 0.11);
      nostril.scale.set(1, 0.8, 0.3);
      muzzle.add(nostril);

      const brow = ball(0.10, MAT.hair, 10, 8);
      brow.position.set(sx * 0.21, 0.21, 0.16);
      brow.scale.set(1, 0.42, 0.9);
      brow.rotation.x = 0.35;
      brow.rotation.z = -sx * 0.15;
      head.add(brow);
    }

    for (const sx of [-1, 1]) {
      const eye = ball(0.052, MAT.eye, 14, 12);
      eye.position.set(sx * 0.185, 0.17, 0.18);
      head.add(eye);

      const ear = new THREE.Group();
      ear.position.set(sx * 0.25, 0.19, -0.06);
      const flap = cone(0.05, 0.26, MAT.body, 8);
      flap.position.set(-sx * 0.075, 0.0, 0);
      flap.rotation.z = sx * -1.1;
      ear.add(flap);
      const inner = cone(0.024, 0.13, MAT.skin, 6);
      inner.position.set(-sx * 0.105, 0.015, 0);
      inner.rotation.z = sx * -1.0;
      ear.add(inner);
      head.add(ear);
    }

    // Tongue (only shown while licking).
    const tongue = new THREE.Group();
    tongue.position.set(0, -0.12, 0.26);
    tongue.visible = false;
    const t = ball(0.06, MAT.tongue, 10, 8);
    t.scale.set(0.7, 0.45, 1.7);
    t.rotation.x = -1.1;
    tongue.add(t);
    head.add(tongue);
    this.tongue = tongue;

    const chin = ball(0.055, MAT.hair, 8, 6);
    chin.position.set(0, -0.16, 0.17);
    head.add(chin);
  }

  // --------------------------------------------------------------- legs ----
  _buildLegs() {
    this.legs = [];
    const HIP_Y = 2.62;

    const dims = [
      { len: 0.86, r1: 0.115, r2: 0.078, material: MAT.bodyLight }, // thigh
      { len: 0.76, r1: 0.070, r2: 0.052, material: MAT.body },      // knee
      { len: 0.76, r1: 0.050, r2: 0.040, material: MAT.body },      // hock
      { len: 0.38, r1: 0.042, r2: 0.034, material: MAT.hoof },      // pastern
    ];

    for (let i = 0; i < 2; i++) {
      const front = i === 0;
      const side = front ? 1 : -1;
      const z = front ? 0.62 : -0.94;

      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, HIP_Y, z);
      this.root.add(pivot);

      const leg = { pivot, side, front, chain: [] };
      this.legs.push(leg);

      // Shoulder / hip ball joint.
      const ballJoint = ball(0.14, MAT.body, 14, 10);
      ballJoint.position.y = -0.02;
      pivot.add(ballJoint);

      let parent = pivot;
      for (let s = 0; s < dims.length; s++) {
        const d = dims[s];
        const group = new THREE.Group();
        group.position.set(0, s === 0 ? 0.14 : 0, 0);
        group.add(tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -d.len, 0), d.r1, d.r2, d.material, 12));

        if (s === 0) group.rotation.z = side * 0.06;

        const jointBall = ball(d.r1 * 0.95, MAT.body, 12, 10);
        jointBall.position.y = -d.len * 0.5;
        group.add(jointBall);

        parent.add(group);
        const joint = new THREE.Group();
        joint.position.y = -d.len;
        group.add(joint);
        leg.chain.push({ group, joint, dim: d, segment: s });
        parent = joint;
      }

      // Hoof.
      const pastern = leg.chain[3].group;
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.20, 12), MAT.hoof);
      hoof.position.y = -0.10;
      hoof.castShadow = true;
      pastern.add(hoof);

      for (let k = -1; k <= 1; k++) {
        const claw = cone(0.012, 0.05, MAT.hair, 6);
        claw.position.set(k * 0.028, -0.23, 0.035);
        claw.rotation.x = -1.2;
        pastern.add(claw);
      }

      // Fur fringe at the hock.
      for (let k = -1; k <= 1; k++) {
        const tuft = cone(0.018, 0.13, MAT.hair, 6);
        tuft.position.set(0.05, -0.72, 0);
        tuft.rotation.z = -0.4;
        tuft.rotation.x = 0.15 + k * 0.08;
        parent.add(tuft);
      }
    }
  }

  // --------------------------------------------------------------- tail ----
  _buildTail() {
    const tail = new THREE.Group();
    tail.position.set(0, 2.42, -1.10);
    this.tailRoot = tail;
    this.root.add(tail);

    this.tailChain = [];
    let parent = tail;
    for (let i = 0; i < 7; i++) {
      const seg = new THREE.Group();
      seg.add(tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.12, 0), 0.036 * (1 - i * 0.08), 0.022 * (1 - i * 0.08), MAT.hair, 8));
      parent.add(seg);
      const joint = new THREE.Group();
      joint.position.y = -0.12;
      seg.add(joint);
      this.tailChain.push(seg);
      parent = joint;
    }
    const tuft = ball(0.08, MAT.hair, 10, 8);
    tuft.position.y = -0.12;
    tuft.scale.set(0.55, 1.25, 0.55);
    parent.add(tuft);
  }

  // ----------------------------------------------------------- pattern ----
  _buildPattern() {
    this.pattern = [];
    let seed = 424242;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

    const add = (x, y, z, sx, sy, sz, ry = 0) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), MAT.hair);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = ry;
      m.castShadow = false;
      this.root.add(m);
      this.pattern.push(m);
    };

    for (let i = 0; i < 14; i++) {
      add(
        (rnd() - 0.5) * 1.10,
        2.30 + 0.34 + (rnd() - 0.35) * 0.60,
        -0.95 + rnd() * 1.55,
        0.030 + rnd() * 0.05,
        0.018 + rnd() * 0.026,
        0.09 + rnd() * 0.05,
        rnd() * Math.PI
      );
    }
    for (let i = 0; i < 7; i++) {
      add(
        (rnd() - 0.5) * 0.48,
        2.42 + 0.28 + rnd() * 0.85,
        (rnd() - 0.5) * 0.36,
        0.026 + rnd() * 0.036,
        0.016 + rnd() * 0.024,
        0.09 + rnd() * 0.05,
        rnd() * Math.PI
      );
    }
    // Blaze on the muzzle and forehead.
    for (const sx of [-1, 1]) {
      const blaze = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), MAT.bodyLight);
      blaze.position.set(sx * 0.10, -0.02, 0.31);
      blaze.scale.set(0.6, 1.1, 1.8);
      this.root.add(blaze);
      this.pattern.push(blaze);
    }
  }

  // -------------------------------------------------------------- pose -----
  _poseLeg(leg, phase) {
    const { chain, side, front } = leg;
    // Same-side (front-left / hind-right) legs swing together: a pacing gait.
    const p = front ? phase : phase + Math.PI * 0.5;
    const swing = Math.sin(p);
    const lift = Math.pow(Math.max(0, Math.sin(p)), 2.2) * 0.72;
    const push = Math.pow(Math.max(0, Math.cos(p)), 2);

    const [thigh, knee, hock, pastern] = chain;

    thigh.group.rotation.x = -swing * 0.42 + lift * 0.06;
    thigh.group.rotation.z = side * (0.02 - swing * 0.06);
    thigh.group.rotation.y = side * swing * 0.06;

    knee.group.rotation.x = -swing * 0.12 - push * 0.30 - lift * 0.10;
    knee.group.rotation.z = side * swing * 0.14;

    hock.group.rotation.x = -swing * 0.05 - push * 0.14 - lift * 0.20;
    hock.group.rotation.z = -side * swing * 0.18;

    pastern.group.rotation.x = -push * 0.06 - lift * 0.04;
    pastern.group.rotation.z = -side * lift * 0.10;

    leg.pivot.rotation.z = side * (0.010 - lift * 0.012);
    leg.pivot.rotation.y = side * swing * 0.05;
    leg.pivot.rotation.x = -swing * 0.02;
  }

  _poseNeck(phase, lift) {
    const n = this.neckSegments.length;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const seg = this.neckSegments[i];
      seg.rotation.x = -0.10 * (1 - t) + lift * (0.30 * t + 0.08);
      seg.rotation.y = Math.sin(phase * 0.6 + i * 0.5) * 0.045 * (1 - t);
    }
  }

  _poseHead(phase, lift) {
    const h = this.head;
    h.rotation.x = -0.12 - lift * 0.45 + Math.sin(phase * 2.0) * 0.015;
    h.rotation.z = Math.sin(phase * 0.55) * 0.04;
    h.rotation.y = Math.sin(phase * 0.4) * 0.06;

    this.muzzle.rotation.x = Math.sin(phase * 2.1) * 0.03;
    this.muzzle.rotation.y = Math.sin(phase * 1.3) * 0.035;

    for (const ear of h.children) {
      if (ear.type === 'Group' && ear.children.length) {
        ear.rotation.y = Math.sin(phase * 0.8) * 0.08;
        ear.rotation.z = 0.05;
      }
    }

    const lick = Math.sin(this.time * 1.5);
    this.tongue.visible = lick > 0.6;
    if (this.tongue.visible) {
      this.tongue.rotation.z = -1.0 + Math.sin(this.time * 6.5) * 0.25;
    }
  }

  _poseTail(phase) {
    const sway = Math.sin(phase * 0.6) * 0.55;
    this.tailChain.forEach((seg, i) => {
      const t = i / this.tailChain.length;
      seg.rotation.z = sway * (1 - t * 0.7) + Math.sin(phase * 2.5 + i * 0.8) * 0.09;
      seg.rotation.x = Math.sin(phase * 2.0 + i * 0.7) * 0.08;
    });
  }

  // --------------------------------------------------------------- tick ----
  update(dt, speedMultiplier = 1) {
    this.time += dt;

    // Body bob that scales with speed.
    const spd = THREE.MathUtils.clamp(this.speed / 2.3, 0, 1);
    this.walkPhase += dt * 1.75 * (0.35 + spd * 0.65);

    for (const leg of this.legs) {
      this._poseLeg(leg, this.walkPhase + (leg.front ? 0 : Math.PI * 0.5));
    }

    const neckLift = this.speed > 0.4 ? 0.0 : -0.12;
    this._poseNeck(this.walkPhase, neckLift + Math.sin(this.walkPhase * 0.8) * 0.12);
    this._poseHead(this.walkPhase, neckLift);
    this._poseTail(this.walkPhase);

    // Root keeps upright; main.js handles motion.
    this.root.rotation.z = -this.turnAmount * 0.12;
    this.root.rotation.x = 0;
  }
/**
 * Debug helper: report the world-space bounding box of named parts.
 * Used for verifying the rig without any visual tooling.
 */
measureParts() {
  const out = {};
  const THREE_ = this.root.position.constructor;
  const THREE_Box = new THREE.Box3();
  const probe = (name, obj) => {
    if (!obj) return;
    THREE_Box.setFromObject(obj, true);
    const s = new THREE_();
    const mn = new THREE_();
    const mx = new THREE_();
    THREE_Box.getSize(s);
    mn.copy(THREE_Box.min);
    mx.copy(THREE_Box.max);
    out[name] = {
      min: [mn.x, mn.y, mn.z].map((v) => +v.toFixed(3)),
      max: [mx.x, mx.y, mx.z].map((v) => +v.toFixed(3)),
      size: [s.x, s.y, s.z].map((v) => +v.toFixed(3)),
    };
  };
  probe('torso', this.torso);
  probe('neck', this.neck);
  probe('head', this.head);
  for (let i = 0; i < this.legs.length; i++) {
    probe(`leg${i}`, this.legs[i].pivot);
  }
  probe('tail', this.tailRoot);
  return out;
}
}
