/* ============================================================
   giraffe.js — procedural giraffe anatomy, coat, rig
   ============================================================ */
'use strict';

const Giraffe = (function () {
  const TAU = Math.PI * 2;
  const V3 = THREE.Vector3;
  const Q = THREE.Quaternion;
  const _v = new V3(), _v2 = new V3(), _q = new Q(), _q2 = new Q();
  const DOWN = new V3(0, -1, 0);
  const UP = new V3(0, 1, 0);

  // ------------------------------------------------------------------
  // coat texture: Voronoi cells = giraffe patches, cream seams
  // ------------------------------------------------------------------
  function coatTexture(seed, o) {
    const S = o.size || 768;
    const N = o.cells || 6;
    // keep raw sRGB values: Color() converts sRGB->linear, undo that for canvas writing
    const base = new THREE.Color(o.base).convertLinearToSRGB();
    const patch = new THREE.Color(o.patch).convertLinearToSRGB();
    const rnd = U.mulberry32(seed);
    const seeds = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        seeds.push({
          x: 0.5 + (rnd() - 0.5) * 0.62,
          y: 0.5 + (rnd() - 0.5) * 0.62,
          sh: rnd(),
          hue: (rnd() - 0.5) * 0.10
        });
      }
    }
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(S, S);
    const d = img.data;
    const gap = o.gap || 0.0115;
    const warp = o.warp === undefined ? 0.010 : o.warp;
    const fade = o.fade || null; // {start,end} toward base color at high v

    const pcol = new THREE.Color();
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const wu = u + warp * U.fbm(u * 6.0 + 2.1, v * 6.0 - 1.3, 3);
        const wv = v + warp * U.fbm(u * 6.0 - 4.7, v * 6.0 + 3.2, 3);
        let d1 = 1e9, d2 = 1e9, id1 = 0;
        const ci = Math.floor(wu * N), cj = Math.floor(wv * N);
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            const i = ci + di, j = cj + dj;
            const si = ((i % N) + N) % N, sj = ((j % N) + N) % N;
            const s = seeds[sj * N + si];
            const px = (i + s.x) / N, py = (j + s.y) / N;
            const dx = wu - px, dy = wv - py;
            const dd = dx * dx + dy * dy;
            if (dd < d1) { d2 = d1; d1 = dd; id1 = sj * N + si; }
            else if (dd < d2) { d2 = dd; }
          }
        }
        const dist1 = Math.sqrt(d1), dist2 = Math.sqrt(d2);
        const edge = dist2 - dist1;
        const s = seeds[id1];
        pcol.copy(patch).multiplyScalar(0.84 + s.sh * 0.30);
        // darker toward patch centre
        pcol.multiplyScalar(0.94 + 0.10 * U.clamp(dist1 * 5.0, 0, 1));
        const t = U.smoothstep(gap * 0.55, gap * 1.55, edge);
        let r = base.r + (pcol.r - base.r) * t;
        let g = base.g + (pcol.g - base.g) * t;
        let b = base.b + (pcol.b - base.b) * t;
        if (fade) {
          const f = U.smoothstep(fade.start, fade.end, v);
          r = r + (base.r * 0.97 - r) * f;
          g = g + (base.g * 0.97 - g) * f;
          b = b + (base.b * 0.97 - b) * f;
        }
        // fine grain
        const gr = 0.94 + 0.10 * U.fbm(u * 90.0, v * 90.0, 2);
        const idx = (y * S + x) * 4;
        d[idx] = U.clamp(r * gr, 0, 1) * 255;
        d[idx + 1] = U.clamp(g * gr, 0, 1) * 255;
        d[idx + 2] = U.clamp(b * gr, 0, 1) * 255;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  function scaleUV(geo, su, sv, ov) {
    const uv = geo.attributes.uv;
    if (!uv) return geo;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv + (ov || 0));
    uv.needsUpdate = true;
    return geo;
  }

  function coatMat(tex, ru, rv, opts) {
    const t = tex.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(ru, rv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({
      map: t,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.FrontSide
    });
    if (opts && opts.color) m.color = new THREE.Color(opts.color);
    return m;
  }

  // ------------------------------------------------------------------
  // specs
  // ------------------------------------------------------------------
  // torso sections: [z, y, rx, ry] in body-local space (origin = body centre)
  const SPEC_ADULT = {
    name: 'adult',
    bodyY: 2.26,
    torso: [
      [-1.24, 0.03, 0.045, 0.05],
      [-1.16, 0.03, 0.22, 0.24],
      [-0.98, 0.01, 0.35, 0.39],
      [-0.72, -0.02, 0.42, 0.45],
      [-0.34, -0.04, 0.445, 0.465],
      [0.06, -0.035, 0.445, 0.475],
      [0.42, -0.005, 0.425, 0.465],
      [0.70, 0.025, 0.365, 0.425],
      [0.90, 0.05, 0.27, 0.33],
      [1.03, 0.06, 0.15, 0.19],
      [1.10, 0.065, 0.04, 0.05]
    ],
    neckBase: [0, 0.30, 0.76],
    neckLen: 0.69,
    neckRad: [[0.272, 0.305], [0.232, 0.262], [0.198, 0.222], [0.158, 0.175]],
    restElev: [0.96, 0.80, 0.66],     // rad above horizontal, per segment
    headLen: 0.66,
    headW: 0.135,
    headH: 0.15,
    headRestPitch: -0.10,             // rad, + = up
    ossicone: 0.135,
    earLen: 0.17,
    tailLen: 0.92,
    tailR: 0.05,
    legs: {
      front: {
        hip: [0.315, -0.10, 0.70],
        l1: 0.92, l2: 0.62, cannon: 0.50, hoof: 0.16,
        rHip: 0.165, rKnee: 0.095, rAnkle: 0.068, rCannon: 0.060,
        hipBall: 0.165
      },
      hind: {
        hip: [0.315, -0.12, -0.80],
        l1: 0.70, l2: 0.72, cannon: 0.64, hoof: 0.16,
        rHip: 0.205, rKnee: 0.110, rAnkle: 0.075, rCannon: 0.066,
        hipBall: 0.20
      }
    },
    footOffset: { front: [0.315, 0.72], hind: [0.315, -0.86] },
    stride: 1.55,
    duty: 0.66,
    coat: { base: '#e8d4aa', patch: '#7c4a27', cells: 6, gap: 0.0165 },
    texRep: { torso: [2, 1.5], neck: [1, 0.46], leg: [2, 1.0], head: [1.0, 0.7] },
    voice: 1
  };

  const SPEC_CALF = {
    name: 'calf',
    bodyY: 1.02,
    torso: [
      [-0.56, 0.01, 0.022, 0.025],
      [-0.52, 0.01, 0.105, 0.115],
      [-0.44, 0.00, 0.165, 0.185],
      [-0.31, -0.012, 0.20, 0.215],
      [-0.14, -0.018, 0.212, 0.225],
      [0.03, -0.016, 0.212, 0.228],
      [0.19, -0.002, 0.20, 0.222],
      [0.31, 0.012, 0.172, 0.198],
      [0.40, 0.022, 0.125, 0.15],
      [0.455, 0.026, 0.07, 0.085],
      [0.485, 0.028, 0.018, 0.022]
    ],
    neckBase: [0, 0.135, 0.345],
    neckLen: 0.275,
    neckRad: [[0.125, 0.14], [0.108, 0.12], [0.095, 0.105], [0.08, 0.088]],
    restElev: [1.02, 0.86, 0.72],
    headLen: 0.335,
    headW: 0.082,
    headH: 0.09,
    headRestPitch: -0.06,
    ossicone: 0.045,
    earLen: 0.115,
    tailLen: 0.44,
    tailR: 0.026,
    legs: {
      front: {
        hip: [0.155, -0.045, 0.335],
        l1: 0.44, l2: 0.30, cannon: 0.225, hoof: 0.10,
        rHip: 0.082, rKnee: 0.050, rAnkle: 0.038, rCannon: 0.032,
        hipBall: 0.085
      },
      hind: {
        hip: [0.155, -0.055, -0.40],
        l1: 0.33, l2: 0.345, cannon: 0.28, hoof: 0.10,
        rHip: 0.108, rKnee: 0.058, rAnkle: 0.041, rCannon: 0.036,
        hipBall: 0.105
      }
    },
    footOffset: { front: [0.155, 0.35], hind: [0.155, -0.44] },
    stride: 0.98,
    duty: 0.62,
    coat: { base: '#eedcba', patch: '#96603a', cells: 7, gap: 0.0175 },
    texRep: { torso: [1.5, 1.1], neck: [1, 0.46], leg: [2, 1.0], head: [0.9, 0.6] },
    voice: 2
  };

  // ------------------------------------------------------------------
  function makeHead(spec, mats) {
    const g = new THREE.Group();
    const L = spec.headLen, W = spec.headW, H = spec.headH;
    const s = L / 0.66;
    // head loft runs along +Z (muzzle forward), sections ordered back -> front
    const secs = [
      { p: [-0.06 * s, 0, 0.012], rx: 0.012, ry: 0.014 },
      { p: [0.00, 0.004 * s, 0], rx: 0.62 * W, ry: 0.70 * H },
      { p: [0.10 * s, 0.012 * s, 0], rx: 0.98 * W, ry: 1.00 * H },
      { p: [0.24 * s, 0.004 * s, 0], rx: 0.92 * W, ry: 0.90 * H },
      { p: [0.38 * s, -0.022 * s, 0], rx: 0.72 * W, ry: 0.72 * H },
      { p: [0.52 * s, -0.045 * s, 0], rx: 0.55 * W, ry: 0.60 * H },
      { p: [0.62 * s, -0.055 * s, 0], rx: 0.42 * W, ry: 0.50 * H },
      { p: [L, -0.062 * s, 0], rx: 0.10 * W, ry: 0.16 * H }
    ].map(o => ({ p: [o.p[2], o.p[1], o.p[0]], rx: o.rx, ry: o.ry }));
    // p is [x,y,z]; swap so the length runs along +Z
    const geo = scaleUV(U.loft(secs.map(o => ({ p: [o.p[0], o.p[1], o.p[2]], rx: o.rx, ry: o.ry })), 18, new V3(1, 0, 0)), spec.texRep.head[0], spec.texRep.head[1]);
    // loft travels along +Z; its ring uses right=+X, binormal=+Y
    const head = new THREE.Mesh(geo, mats.head);
    head.castShadow = true; head.receiveShadow = true;
    g.add(head);

    // muzzle nose pad
    const nose = new THREE.Mesh(new THREE.SphereGeometry(W * 0.62, 12, 9), mats.muzzle);
    nose.scale.set(1.0, 0.85, 0.75);
    nose.position.set(0, -0.055 * s, L * 0.985);
    nose.castShadow = true;
    g.add(nose);

    // nostrils
    for (const sx of [-1, 1]) {
      const n = new THREE.Mesh(new THREE.SphereGeometry(W * 0.15, 8, 6), mats.dark);
      n.position.set(sx * W * 0.28, -0.03 * s, L * 0.99);
      g.add(n);
    }

    // eyes
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(W * 0.30, 12, 10), mats.eye);
      eye.position.set(sx * W * 0.86, 0.055 * s, 0.30 * s);
      g.add(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(W * 0.085, 6, 5), mats.glint);
      glint.position.set(sx * W * 0.95, 0.075 * s, 0.325 * s);
      g.add(glint);
      // brow ridge
      const brow = new THREE.Mesh(new THREE.SphereGeometry(W * 0.26, 8, 6), mats.head);
      brow.scale.set(1, 0.55, 0.9);
      brow.position.set(sx * W * 0.72, 0.11 * s, 0.28 * s);
      g.add(brow);
    }

    // ossicones
    for (const sx of [-1, 1]) {
      const o = new THREE.Group();
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(spec.headW * 0.17, spec.headW * 0.20, spec.ossicone, 7),
        mats.horn);
      stalk.position.y = spec.ossicone * 0.5;
      o.add(stalk);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.25, 8, 6), mats.horn);
      knob.position.y = spec.ossicone;
      knob.scale.set(1, 0.8, 1);
      o.add(knob);
      o.position.set(sx * W * 0.42, H * 0.82, 0.12 * s);
      o.rotation.z = -sx * 0.16;
      o.rotation.x = -0.12;
      o.traverse(m => { if (m.isMesh) m.castShadow = true; });
      g.add(o);
    }

    // ears
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      const eg = U.loft([
        { p: [0, 0, 0], rx: 0.020 * s + 0.008, ry: 0.012 * s + 0.005 },
        { p: [0, 0.055 * s + 0.02, 0], rx: 0.028 * s + 0.010, ry: 0.014 * s + 0.006 },
        { p: [0, 0.10 * s + 0.05, 0], rx: 0.020 * s + 0.008, ry: 0.010 * s + 0.004 },
        { p: [0, spec.earLen, 0], rx: 0.004, ry: 0.004 }
      ], 9, new V3(1, 0, 0));
      scaleUV(eg, spec.texRep.head[0] * 0.6, spec.texRep.head[1] * 0.6);
      const m = new THREE.Mesh(eg, mats.head);
      m.scale.set(1, 1, 0.42);
      m.castShadow = true;
      ear.add(m);
      ear.position.set(sx * W * 0.72, H * 0.55, -0.02 * s);
      ear.rotation.z = sx * 1.15;
      ear.rotation.x = -0.25;
      g.add(ear);
    }

    // mane tufts along the head/neck top handled in neck
    return g;
  }

  function makeTail(spec, mats) {
    const root = new THREE.Group();
    const joints = [];
    let parent = root;
    const n = 3;
    for (let i = 0; i < n; i++) {
      const seg = new THREE.Group();
      const len = spec.tailLen / n;
      const geo = U.loft([
        { p: [0, 0, 0], rx: spec.tailR * (1 - i * 0.22), ry: spec.tailR * (1 - i * 0.22) },
        { p: [0, -len, 0], rx: spec.tailR * (0.78 - i * 0.22), ry: spec.tailR * (0.78 - i * 0.22) }
      ], 8);
      scaleUV(geo, 1.2, 1.0);
      const m = new THREE.Mesh(geo, mats.tail);
      m.castShadow = true;
      seg.add(m);
      seg.position.y = i === 0 ? 0 : -spec.tailLen / n;
      parent.add(seg);
      joints.push(seg);
      parent = seg;
    }
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(spec.tailR * 1.5, 8, 7), mats.horn);
    tuft.scale.set(1, 2.6, 1);
    tuft.position.y = -0.05;
    parent.add(tuft);
    return { root, joints };
  }

  function makeMane(spec, mats, neckJoints) {
    // small dark tufts along dorsal line of each neck segment
    for (let s = 0; s < neckJoints.length; s++) {
      const j = neckJoints[s];
      const len = spec.neckLen;
      const r = spec.neckRad[s][1];
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.4) / 4.4;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.85, 5), mats.mane);
        cone.position.set(0, len * t, -r * 0.92);
        cone.rotation.x = -0.5;
        cone.castShadow = true;
        j.add(cone);
      }
    }
  }

  function makeLeg(spec, side, isFront, mats) {
    const L = isFront ? spec.legs.front : spec.legs.hind;
    const root = new THREE.Group();
    root.position.set(L.hip[0] * side, L.hip[1], L.hip[2]);

    // hip ball
    const ball = new THREE.Mesh(new THREE.SphereGeometry(L.hipBall, 14, 11), mats.body);
    ball.castShadow = true;
    root.add(ball);

    // upper
    const upperGeo = U.loft([
      { p: [0, 0.02, 0], rx: L.rHip * 1.02, ry: L.rHip * 0.96 },
      { p: [0, -L.l1 * 0.35, 0], rx: L.rHip * 0.94, ry: L.rHip * 0.9 },
      { p: [0, -L.l1 * 0.72, 0], rx: L.rKnee * 1.45, ry: L.rKnee * 1.35 },
      { p: [0, -L.l1, 0], rx: L.rKnee, ry: L.rKnee }
    ], 14);
    scaleUV(upperGeo, spec.texRep.leg[0], spec.texRep.leg[1]);
    const upper = new THREE.Mesh(upperGeo, mats.upper);
    upper.castShadow = true; upper.receiveShadow = true;
    root.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -L.l1;
    root.add(knee);
    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(L.rKnee * 1.12, 12, 10), mats.lower);
    kneeBall.castShadow = true;
    knee.add(kneeBall);

    const lowerGeo = U.loft([
      { p: [0, 0, 0], rx: L.rKnee * 1.05, ry: L.rKnee * 1.0 },
      { p: [0, -L.l2 * 0.5, 0], rx: L.rKnee * 0.82, ry: L.rKnee * 0.78 },
      { p: [0, -L.l2, 0], rx: L.rAnkle, ry: L.rAnkle * 0.92 }
    ], 12);
    scaleUV(lowerGeo, spec.texRep.leg[0], spec.texRep.leg[1] * 1.15);
    const lower = new THREE.Mesh(lowerGeo, mats.lower);
    lower.castShadow = true;
    knee.add(lower);

    const ankle = new THREE.Group();
    ankle.position.y = -L.l2;
    knee.add(ankle);
    const ankleBall = new THREE.Mesh(new THREE.SphereGeometry(L.rAnkle * 1.25, 10, 8), mats.lower);
    ankleBall.castShadow = true;
    ankle.add(ankleBall);

    const cannonGeo = U.loft([
      { p: [0, 0, 0], rx: L.rCannon, ry: L.rCannon * 0.95 },
      { p: [0, -L.cannon * 0.55, 0], rx: L.rCannon * 0.9, ry: L.rCannon * 0.86 },
      { p: [0, -L.cannon, 0], rx: L.rCannon * 1.02, ry: L.rCannon * 0.96 }
    ], 10);
    scaleUV(cannonGeo, spec.texRep.leg[0], 0.5);
    const cannon = new THREE.Mesh(cannonGeo, mats.cannon);
    cannon.castShadow = true;
    ankle.add(cannon);

    const hoofG = new THREE.Group();
    hoofG.position.y = -L.cannon;
    ankle.add(hoofG);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(L.rCannon * 1.30, L.rCannon * 1.55, L.hoof, 10), mats.hoof);
    hoof.position.y = -L.hoof * 0.5;
    hoof.castShadow = true;
    hoofG.add(hoof);
    // little dewclaw bumps
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(L.rCannon * 0.34, 6, 5), mats.hoof);
      b.position.set(sx * L.rCannon * 0.95, -L.hoof * 0.82, -L.rCannon * 0.75);
      hoofG.add(b);
    }

    return {
      root, knee, ankle, hoofG,
      l1: L.l1, l2: L.l2, cannon: L.cannon, hoofH: L.hoof,
      total: L.l1 + L.l2 + L.cannon + L.hoof,
      isFront, side,
      hipLocal: new V3(L.hip[0] * side, L.hip[1], L.hip[2])
    };
  }

  function build(spec, seed) {
    const coat = coatTexture(seed, spec.coat);
    const coatLeg = coatTexture(seed + 91, Object.assign({}, spec.coat, {
      fade: { start: 0.42, end: 0.88 }
    }));
    const R = spec.texRep;
    const bodyMat = new THREE.MeshStandardMaterial({ map: coat, roughness: 0.86, metalness: 0.0 });
    const legMat = new THREE.MeshStandardMaterial({ map: coatLeg, roughness: 0.88, metalness: 0.0 });
    const mats = {
      body: bodyMat,
      neck: bodyMat,
      head: bodyMat,
      upper: legMat,
      lower: legMat,
      cannon: legMat,
      tail: legMat,
      hoof: new THREE.MeshStandardMaterial({ color: 0x2e2a25, roughness: 0.62, metalness: 0.02 }),
      horn: new THREE.MeshStandardMaterial({ color: 0x3b3025, roughness: 0.8 }),
      muzzle: new THREE.MeshStandardMaterial({ color: 0x5a4634, roughness: 0.9 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x241d17, roughness: 0.75 }),
      eye: new THREE.MeshStandardMaterial({ color: 0x0c0906, roughness: 0.18, metalness: 0.1 }),
      glint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, emissive: 0x555555 }),
      mane: new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95 })
    };

    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = spec.bodyY;
    root.add(body);

    // torso
    const torsoGeo = scaleUV(U.loft(spec.torso.map(s => ({ p: [0, s[1], s[0]], rx: s[2], ry: s[3] })), 24, new V3(1, 0, 0)), R.torso[0], R.torso[1]);
    const torso = new THREE.Mesh(torsoGeo, mats.body);
    torso.castShadow = true; torso.receiveShadow = true;
    body.add(torso);

    // neck chain
    const neckJoints = [];
    const neckPivots = [];
    let parent = body;
    const neckBase = new V3(spec.neckBase[0], spec.neckBase[1], spec.neckBase[2]);
    for (let i = 0; i < 3; i++) {
      const j = new THREE.Group();
      if (i === 0) j.position.copy(neckBase);
      else j.position.y = spec.neckLen;
      parent.add(j);
      const r0 = spec.neckRad[i], r1 = spec.neckRad[i + 1];
      const geo = U.loft([
        { p: [0, -0.02, 0], rx: r0[0] * 1.02, ry: r0[1] * 1.02 },
        { p: [0, spec.neckLen * 0.45, 0], rx: (r0[0] * 0.6 + r1[0] * 0.4), ry: (r0[1] * 0.6 + r1[1] * 0.4) },
        { p: [0, spec.neckLen, 0], rx: r1[0], ry: r1[1] }
      ], 18);
      scaleUV(geo, R.neck[0], R.neck[1], i * R.neck[1]);
      const m = new THREE.Mesh(geo, mats.neck);
      m.castShadow = true; m.receiveShadow = true;
      j.add(m);
      // joint ball
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r0[0] * 1.05, 12, 10), mats.neck);
      ball.scale.set(1, 1, r0[1] / r0[0]);
      ball.castShadow = true;
      j.add(ball);
      neckJoints.push(j);
      neckPivots.push(j);
      parent = j;
    }
    makeMane(spec, mats, neckJoints);

    // head
    const headG = makeHead(spec, mats);
    headG.position.y = spec.neckLen;
    parent.add(headG);

    // tail
    const tail = makeTail(spec, mats);
    tail.root.position.set(0, 0.10, spec.torso[0][0] + 0.06);
    body.add(tail.root);

    // legs
    const legs = [];
    for (const isFront of [true, false]) {
      for (const side of [-1, 1]) {
        const leg = makeLeg(spec, side, isFront, mats);
        body.add(leg.root);
        legs.push(leg);
      }
    }
    // order: front L, front R, hind L, hind R  (side -1 = left)
    legs.sort((a, b) => (a.isFront === b.isFront ? a.side - b.side : (a.isFront ? -1 : 1)));

    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    return {
      spec, root, body, torso, neckJoints, headG, tail, legs, mats,
      muzzleLocal: new V3(0, -0.055 * (spec.headLen / 0.66), spec.headLen * 0.99),
      bodyWorldQ: new Q(),
      bodyWorldP: new V3(),
      headWorldDir: new V3(),
      neckDirs: [new V3(), new V3(), new V3()],
      headDir: new V3()
    };
  }

  // ------------------------------------------------------------------
  // posing helpers
  // ------------------------------------------------------------------
  function setLocalFromWorld(obj, qWorld, parentQ) {
    obj.quaternion.copy(parentQ).invert().multiply(qWorld);
  }

  function aimBone(obj, fromDir, toDir, parentQ, rollRef) {
    // rotate so local -Y (or +Y) maps to dir
    _q.setFromUnitVectors(fromDir, toDir);
    obj.quaternion.copy(parentQ).invert().multiply(_q);
  }

  // Solve two-bone IK. Returns joint position.
  function solveTwoBone(hip, target, l1, l2, bendDir, out) {
    _v.copy(target).sub(hip);
    let dist = _v.length();
    const maxD = (l1 + l2) * 0.9995;
    const minD = Math.abs(l1 - l2) + 0.02;
    if (dist > maxD) dist = maxD;
    if (dist < minD) dist = minD;
    _v.normalize();
    _v2.copy(bendDir).sub(_v.clone().multiplyScalar(bendDir.dot(_v)));
    if (_v2.lengthSq() < 1e-8) _v2.set(0, 0, 1);
    _v2.normalize();
    const cosA = U.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const a = Math.acos(cosA);
    out.copy(hip).addScaledVector(_v, Math.cos(a) * l1).addScaledVector(_v2, Math.sin(a) * l1);
    return out;
  }

  return {
    build, SPEC_ADULT, SPEC_CALF, coatTexture, solveTwoBone,
    setLocalFromWorld, aimBone
  };
})();
