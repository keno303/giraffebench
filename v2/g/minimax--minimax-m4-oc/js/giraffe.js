// Procedural giraffe: proportions (adult / calf are different parameter sets, not a
// scaled copy), skeleton, skinned mesh built from lofted tubes, and the coat shader.
(function () {
  'use strict';
  const G = window.G;
  const { clamp, lerp, smooth, cr, noise2 } = G;
  const V3 = THREE.Vector3;
  const DEG = Math.PI / 180;

  // ------------------------------------------------------------------ proportions
  // Animal frame: +Z forward, +Y up, +X left. Units: metres.
  // Joint tables for the legs are [y, z] at the leg's lateral position.
  function makeSpec(kind) {
    if (kind === 'calf') {
      return {
        kind,
        pelvis: [0, 1.19, -0.22], spine: [0, 1.2, 0.02], chest: [0, 1.21, 0.26],
        neckN: 8, neckBase: [0, 1.33, 0.47], neckEnd: [0, 2.02, 0.92], neckBaseIdx: 8,
        headLen: 0.4, headElev: -30 * DEG,
        frontX: 0.115, hindX: 0.11, frontFootX: 0.105, hindFootX: 0.14,
        front: { top: [1.36, 0.3], shoulder: [1.22, 0.44], elbow: [0.98, 0.265], knee: [0.545, 0.275], fetlock: [0.145, 0.26], coronet: [0.075, 0.285], toe: [0, 0.345] },
        hind: { top: [1.27, -0.27], hip: [1.19, -0.26], stifle: [0.86, -0.15], hock: [0.57, -0.32], fetlock: [0.145, -0.3], coronet: [0.075, -0.285], toe: [0, -0.225] },
        T: 0.56, hoof: 0.62, knob: 1.2, cannon: 0.92,
        // [z, y, tiltDeg, rx, up, down, exponent]
        torso: [
          [-0.47, 1.21, 0, 0.02, 0.02, 0.02, 2.0],
          [-0.455, 1.21, 0, 0.085, 0.095, 0.1, 2.1],
          [-0.41, 1.205, 0, 0.135, 0.155, 0.165, 2.2],
          [-0.31, 1.2, 0, 0.168, 0.18, 0.2, 2.3],
          [-0.13, 1.195, 0, 0.185, 0.19, 0.215, 2.3],
          [0.07, 1.195, 0, 0.195, 0.225, 0.245, 2.3],
          [0.25, 1.2, 0, 0.195, 0.285, 0.265, 2.25],
          [0.38, 1.235, 8, 0.185, 0.285, 0.27, 2.2],
          [0.47, 1.33, 24, 0.155, 0.235, 0.24, 2.1],
          [0.56, 1.48, 40, 0.118, 0.185, 0.185, 2.0],
          [0.65, 1.62, 52, 0.094, 0.15, 0.15, 2.0],
          [0.74, 1.76, 57, 0.078, 0.122, 0.122, 2.0],
          [0.83, 1.895, 57, 0.068, 0.105, 0.105, 2.0],
          [0.9, 1.995, 57, 0.062, 0.095, 0.095, 2.0],
          [0.925, 2.03, 57, 0.045, 0.07, 0.07, 2.0],
        ],
        torsoStep: 0.03,
        // [s along head axis, rx, up, down]
        head: [
          [0.0, 0.035, 0.035, 0.035], [0.04, 0.066, 0.062, 0.066], [0.14, 0.08, 0.078, 0.09], [0.27, 0.084, 0.078, 0.1],
          [0.4, 0.07, 0.066, 0.092], [0.58, 0.052, 0.05, 0.07], [0.76, 0.043, 0.042, 0.055], [0.91, 0.046, 0.043, 0.052], [0.985, 0.03, 0.028, 0.03],
        ],
        headStep: 0.02,
        ear: { len: 0.145, w: 0.72, s: 0.1, u: 0.045, x: 0.072 },
        oss: { len: 0.07, r: 0.015, knob: 0.022, s: 0.07, u: 0.07, x: 0.036 },
        eye: { r: 0.019, s: 0.29, u: 0.022, x: 0.074 },
        tail: { base: [0, 1.335, -0.445], dir: [0, -0.96, -0.27], len: 0.5, r: 0.52 },
        mane: { h: 0.035, w: 0.009, from: 0.12 },
        look: {
          scale: 8.4, lineW: 0.105, warp: 0.2, seed: 37.3,
          patchA: 0x7b431d, patchB: 0xb06f33, line: 0xeedfc0, dark: 0x2a1d15,
        },
      };
    }
    return {
      kind: 'adult',
      pelvis: [0, 2.1, -0.45], spine: [0, 2.12, 0.05], chest: [0, 2.15, 0.5],
      neckN: 8, neckBase: [0, 2.36, 0.98], neckEnd: [0, 4.19, 2.3], neckBaseIdx: 8,
      headLen: 0.69, headElev: -32 * DEG,
      frontX: 0.21, hindX: 0.2, frontFootX: 0.2, hindFootX: 0.245,
      front: { top: [2.5, 0.6], shoulder: [2.2, 0.86], elbow: [1.75, 0.5], knee: [0.95, 0.52], fetlock: [0.24, 0.49], coronet: [0.115, 0.54], toe: [0, 0.66] },
      hind: { top: [2.28, -0.52], hip: [2.12, -0.5], stifle: [1.5, -0.26], hock: [0.97, -0.62], fetlock: [0.24, -0.57], coronet: [0.115, -0.52], toe: [0, -0.4] },
      T: 1.0, hoof: 1.0, knob: 1.0, cannon: 1.0,
      torso: [
        [-0.82, 2.13, 0, 0.03, 0.03, 0.03, 2.0],
        [-0.805, 2.13, 0, 0.14, 0.15, 0.17, 2.2],
        [-0.75, 2.125, 0, 0.235, 0.25, 0.3, 2.3],
        [-0.56, 2.12, 0, 0.3, 0.32, 0.37, 2.35],
        [-0.25, 2.11, 0, 0.335, 0.345, 0.385, 2.4],
        [0.1, 2.11, 0, 0.35, 0.42, 0.43, 2.35],
        [0.45, 2.13, 0, 0.36, 0.54, 0.5, 2.3],
        [0.75, 2.2, 8, 0.34, 0.56, 0.52, 2.2],
        [0.98, 2.36, 22, 0.29, 0.46, 0.48, 2.1],
        [1.193, 2.647, 38, 0.22, 0.36, 0.36, 2.0],
        [1.406, 2.935, 48, 0.17, 0.28, 0.28, 2.0],
        [1.64, 3.254, 53, 0.135, 0.22, 0.22, 2.0],
        [1.874, 3.573, 54, 0.115, 0.185, 0.185, 2.0],
        [2.097, 3.882, 54, 0.1, 0.16, 0.16, 2.0],
        [2.278, 4.126, 54, 0.092, 0.145, 0.145, 2.0],
        [2.331, 4.201, 54, 0.07, 0.11, 0.11, 2.0],
      ],
      torsoStep: 0.05,
      head: [
        [0.0, 0.05, 0.05, 0.05], [0.04, 0.1, 0.095, 0.1], [0.14, 0.122, 0.12, 0.135], [0.27, 0.128, 0.118, 0.15],
        [0.4, 0.105, 0.1, 0.14], [0.58, 0.076, 0.075, 0.105], [0.76, 0.062, 0.06, 0.08], [0.91, 0.066, 0.062, 0.076], [0.985, 0.045, 0.04, 0.045],
      ],
      headStep: 0.03,
      ear: { len: 0.2, w: 1.0, s: 0.1, u: 0.07, x: 0.108 },
      oss: { len: 0.15, r: 0.021, knob: 0.03, s: 0.07, u: 0.105, x: 0.055 },
      eye: { r: 0.027, s: 0.29, u: 0.035, x: 0.116 },
      tail: { base: [0, 2.36, -0.8], dir: [0, -0.97, -0.24], len: 0.95, r: 1.0 },
      mane: { h: 0.065, w: 0.013, from: 0.25 },
      look: {
        scale: 5.0, lineW: 0.062, warp: 0.12, seed: 3.7,
        patchA: 0x5a2910, patchB: 0x8a461d, line: 0xe9d6b0, dark: 0x241812,
      },
    };
  }

  // Leg cross-section profiles, bottom to top: [segment, t, rx, rz, front offset, flag]
  // flag: 0 normal, 1 joint knob, 2 cannon (thin). Radii are in "thickness units".
  const FRONT_PROFILE = [
    ['hoof', 1.0, 0.085, 0.105, 0.0, 0],
    ['hoof', 0.5, 0.084, 0.104, 0.0, 0],
    ['hoof', 0.0, 0.074, 0.09, 0.0, 0],
    ['pastern', 0.5, 0.052, 0.06, 0.0, 0],
    ['cannon', 1.0, 0.064, 0.074, 0.0, 1],
    ['cannon', 0.86, 0.049, 0.057, 0.0, 2],
    ['cannon', 0.5, 0.046, 0.055, 0.0, 2],
    ['cannon', 0.14, 0.058, 0.07, 0.0, 2],
    ['cannon', 0.0, 0.082, 0.098, 0.008, 1],
    ['radius', 0.9, 0.066, 0.08, 0.0, 0],
    ['radius', 0.55, 0.086, 0.11, 0.0, 0],
    ['radius', 0.25, 0.112, 0.15, 0.0, 0],
    ['radius', 0.06, 0.122, 0.168, 0.0, 0],
    ['radius', 0.0, 0.124, 0.178, -0.01, 1],
    ['humerus', 0.5, 0.14, 0.235, 0.0, 0],
    ['humerus', 0.0, 0.15, 0.27, 0.0, 0],
    ['top', 0.0, 0.085, 0.25, 0.0, 0, -0.05],
  ];
  const HIND_PROFILE = [
    ['hoof', 1.0, 0.083, 0.103, 0.0, 0],
    ['hoof', 0.5, 0.082, 0.102, 0.0, 0],
    ['hoof', 0.0, 0.072, 0.088, 0.0, 0],
    ['pastern', 0.5, 0.052, 0.06, 0.0, 0],
    ['cannon', 1.0, 0.064, 0.074, 0.0, 1],
    ['cannon', 0.86, 0.049, 0.058, 0.0, 2],
    ['cannon', 0.5, 0.046, 0.056, 0.0, 2],
    ['cannon', 0.14, 0.056, 0.07, 0.0, 2],
    ['cannon', 0.0, 0.07, 0.098, -0.024, 1],
    ['tibia', 0.88, 0.06, 0.084, 0.0, 0],
    ['tibia', 0.6, 0.082, 0.122, 0.0, 0],
    ['tibia', 0.3, 0.112, 0.178, 0.0, 0],
    ['tibia', 0.08, 0.124, 0.2, 0.0, 0],
    ['tibia', 0.0, 0.132, 0.225, 0.0, 1],
    ['femur', 0.55, 0.155, 0.3, 0.0, 0],
    ['femur', 0.0, 0.165, 0.345, 0.0, 0],
    ['top', 0.0, 0.09, 0.29, 0.0, 0, -0.05],
  ];

  // ------------------------------------------------------------------ skeleton
  function buildSkeleton(S) {
    const bones = [];
    const add = (name, parent, p) => { bones.push({ name, parent, pos: new V3(p[0], p[1], p[2]) }); return bones.length - 1; };
    const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const idx = {};
    idx.root = add('root', -1, [0, 0, 0]);
    idx.pelvis = add('pelvis', idx.root, S.pelvis);
    idx.spine = add('spine', idx.pelvis, S.spine);
    idx.chest = add('chest', idx.spine, S.chest);
    idx.neck = [];
    for (let i = 0; i < S.neckN; i++) idx.neck.push(add('neck' + i, i === 0 ? idx.chest : idx.neck[i - 1], lerp3(S.neckBase, S.neckEnd, i / S.neckN)));
    idx.head = add('head', idx.neck[S.neckN - 1], S.neckEnd);
    // head frame
    const d = new V3(0, Math.sin(S.headElev), Math.cos(S.headElev)), u = new V3(0, Math.cos(S.headElev), -Math.sin(S.headElev));
    const hp = (s, uu, x) => {
      const p = new V3(x, S.neckEnd[1], S.neckEnd[2]).addScaledVector(d, s * S.headLen).addScaledVector(u, uu);
      return [p.x, p.y, p.z];
    };
    idx.earL = add('earL', idx.head, hp(S.ear.s, S.ear.u, S.ear.x));
    idx.earR = add('earR', idx.head, hp(S.ear.s, S.ear.u, -S.ear.x));
    idx.tail = [];
    for (let i = 0; i < 5; i++) {
      const p = lerp3(S.tail.base, [S.tail.base[0] + S.tail.dir[0] * S.tail.len, S.tail.base[1] + S.tail.dir[1] * S.tail.len, S.tail.base[2] + S.tail.dir[2] * S.tail.len], i / 5);
      idx.tail.push(add('tail' + i, i === 0 ? idx.pelvis : idx.tail[i - 1], p));
    }
    idx.front = {}; idx.hind = {};
    for (const side of [1, -1]) {
      const nm = side > 0 ? 'L' : 'R';
      const fx = S.frontX * side, hx = S.hindX * side;
      const f = S.front, h = S.hind;
      const F = (idx.front[nm] = {});
      F.upper = add('humerus' + nm, idx.chest, [fx, f.shoulder[0], f.shoulder[1]]);
      F.mid = add('radius' + nm, F.upper, [fx, f.elbow[0], f.elbow[1]]);
      F.cannon = add('cannonF' + nm, F.mid, [fx, f.knee[0], f.knee[1]]);
      F.pastern = add('pasternF' + nm, F.cannon, [fx, f.fetlock[0], f.fetlock[1]]);
      F.hoof = add('hoofF' + nm, F.pastern, [fx, f.coronet[0], f.coronet[1]]);
      const H = (idx.hind[nm] = {});
      H.upper = add('femur' + nm, idx.pelvis, [hx, h.hip[0], h.hip[1]]);
      H.mid = add('tibia' + nm, H.upper, [hx, h.stifle[0], h.stifle[1]]);
      H.cannon = add('cannonH' + nm, H.mid, [hx, h.hock[0], h.hock[1]]);
      H.pastern = add('pasternH' + nm, H.cannon, [hx, h.fetlock[0], h.fetlock[1]]);
      H.hoof = add('hoofH' + nm, H.pastern, [hx, h.coronet[0], h.coronet[1]]);
    }
    return { bones, idx, headFrame: { d, u } };
  }

  // ------------------------------------------------------------------ mesh builder
  function Builder() {
    this.pos = []; this.nor = []; this.pat = []; this.tint = []; this.si = []; this.sw = []; this.idx = [];
  }
  const _v = new V3(), _n = new V3(), _t1 = new V3(), _t2 = new V3(), _pp = new V3(), _tt = [0, 0, 0, 0];
  const X_AXIS = new V3(1, 0, 0);

  // rings: [{c, x, y, rx, ru, rd, e, w:[[bone,weight]...], u, ...}]
  Builder.prototype.tube = function (rings, o) {
    const seg = o.seg || 16;
    const M = 3;
    const all = [];
    const capRings = (R, away, len) => {
      const out = [];
      const a = away.clone();
      a.addScaledVector(R.x, -a.dot(R.x)).addScaledVector(R.y, -a.dot(R.y)).normalize();
      if (len <= 0) { out.push(Object.assign({}, R, { c: R.c.clone(), rx: 1e-4, ru: 1e-4, rd: 1e-4, apex: a.clone() })); return out; }
      for (let m = 1; m <= M; m++) {
        const ph = (m / M) * Math.PI / 2, s = Math.max(Math.cos(ph), 1e-4);
        out.push(Object.assign({}, R, { c: R.c.clone().addScaledVector(a, len * Math.sin(ph)), rx: R.rx * s, ru: R.ru * s, rd: R.rd * s, apex: m === M ? a.clone() : null }));
      }
      return out;
    };
    if (o.capA !== undefined && o.capA !== null) {
      const away = new V3().subVectors(rings[0].c, rings[1].c);
      all.push(...capRings(rings[0], away, o.capA).reverse());
    }
    for (const r of rings) all.push(r);
    if (o.capB !== undefined && o.capB !== null) {
      const away = new V3().subVectors(rings[rings.length - 1].c, rings[rings.length - 2].c);
      all.push(...capRings(rings[rings.length - 1], away, o.capB));
    }
    const n = all.length, base = this.pos.length / 3;
    const P = [];
    for (let i = 0; i < n; i++) {
      const R = all[i], row = [];
      const ex = 2 / (R.e || 2);
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const ux = Math.sign(cs) * Math.pow(Math.abs(cs), ex), uy = Math.sign(sn) * Math.pow(Math.abs(sn), ex);
        const ry = uy >= 0 ? R.ru : R.rd;
        row.push(new V3().copy(R.c).addScaledVector(R.x, ux * R.rx).addScaledVector(R.y, uy * ry));
      }
      P.push(row);
    }
    let flip = false, decided = false;
    for (let i = 0; i < n; i++) {
      const R = all[i];
      for (let j = 0; j < seg; j++) {
        const p = P[i][j];
        if (R.apex) _n.copy(R.apex);
        else {
          _t1.subVectors(P[i][(j + 1) % seg], P[i][(j - 1 + seg) % seg]);
          _t2.subVectors(P[Math.min(i + 1, n - 1)][j], P[Math.max(i - 1, 0)][j]);
          _n.crossVectors(_t1, _t2);
          if (_n.lengthSq() < 1e-14) _n.subVectors(p, R.c);
          _n.normalize();
          _v.subVectors(p, R.c);
          if (!decided && _v.lengthSq() > 1e-8) { flip = _n.dot(_v) < 0; decided = true; }
          if (flip) _n.negate();
        }
        this.pos.push(p.x, p.y, p.z);
        this.nor.push(_n.x, _n.y, _n.z);
        o.pat(p, R, _pp); this.pat.push(_pp.x, _pp.y, _pp.z);
        o.tint(p, R, _tt); this.tint.push(_tt[0], _tt[1], _tt[2], _tt[3]);
        const w = R.w;
        for (let k = 0; k < 4; k++) { this.si.push(w[k] ? w[k][0] : 0); this.sw.push(w[k] ? w[k][1] : 0); }
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a = base + i * seg + j, b = base + i * seg + ((j + 1) % seg), c = base + (i + 1) * seg + j, d = base + (i + 1) * seg + ((j + 1) % seg);
        if (flip) this.idx.push(a, c, b, b, c, d);
        else this.idx.push(a, b, c, b, d, c);
      }
    }
  };

  Builder.prototype.build = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPat', new THREE.Float32BufferAttribute(this.pat, 3));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 4));
    const n = this.sw.length;
    const sw = new Float32Array(n);
    for (let i = 0; i < n; i += 4) {
      const t = this.sw[i] + this.sw[i + 1] + this.sw[i + 2] + this.sw[i + 3] || 1;
      for (let k = 0; k < 4; k++) sw[i + k] = this.sw[i + k] / t;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(this.idx);
    return g;
  };

  function pchip(xs, ys) {
    const n = xs.length, h = [], d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
    return (x) => {
      let i = 0;
      while (i < n - 2 && x > xs[i + 1]) i++;
      const t = clamp((x - xs[i]) / h[i], 0, 1), t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
    };
  }
  // weights along a chain of bones: [{u, bone, b}] ordered by u
  function chainWeights(chain, u) {
    const out = [];
    for (let k = 0; k < chain.length; k++) {
      const a = k === 0 ? 1 : smooth(chain[k].u - chain[k].b, chain[k].u + chain[k].b, u);
      const z = k === chain.length - 1 ? 0 : smooth(chain[k + 1].u - chain[k + 1].b, chain[k + 1].u + chain[k + 1].b, u);
      const w = a - z;
      if (w > 1e-4) out.push([chain[k].bone, w]);
    }
    return out;
  }

  // ------------------------------------------------------------------ parts
  function buildTorso(B, S, sk) {
    const st = S.torso, id = sk.idx;
    const C = st.map((s) => new V3(0, s[1], s[0]));
    const U = [0];
    for (let i = 1; i < C.length; i++) U[i] = U[i - 1] + C[i].distanceTo(C[i - 1]);
    const uAtZ = (z) => { for (let i = 0; i < st.length - 1; i++) if (z <= st[i + 1][0]) return lerp(U[i], U[i + 1], (z - st[i][0]) / (st[i + 1][0] - st[i][0])); return U[U.length - 1]; };
    const uN0 = U[S.neckBaseIdx], uEnd = U[U.length - 1];
    const chain = [
      { u: -1, bone: id.pelvis, b: 0 },
      { u: uAtZ(S.pelvis[2]), bone: id.spine, b: 0.22 * S.T + 0.02 },
      { u: uAtZ(S.chest[2]), bone: id.chest, b: 0.22 * S.T + 0.02 },
      { u: uN0, bone: id.neck[0], b: 0.11 * S.T + 0.01 },
    ];
    for (let i = 1; i < S.neckN; i++) chain.push({ u: lerp(uN0, uEnd, i / S.neckN), bone: id.neck[i], b: 0.07 * S.T + 0.008 });
    const rings = [];
    const sample = (i, t) => {
      const a = Math.max(i - 1, 0), d = Math.min(i + 2, st.length - 1);
      const f = (k) => cr(st[a][k], st[i][k], st[i + 1][k], st[d][k], t);
      const tau = f(2) * DEG;
      const u = lerp(U[i], U[i + 1], t);
      return {
        c: new V3(0, cr(C[a].y, C[i].y, C[i + 1].y, C[d].y, t), cr(C[a].z, C[i].z, C[i + 1].z, C[d].z, t)),
        x: X_AXIS.clone(), y: new V3(0, Math.cos(tau), -Math.sin(tau)),
        rx: Math.max(f(3), 0.002), ru: Math.max(f(4), 0.002), rd: Math.max(f(5), 0.002), e: f(6), u,
        w: chainWeights(chain, u),
      };
    };
    for (let i = 0; i < st.length - 1; i++) {
      const n = Math.max(1, Math.round((U[i + 1] - U[i]) / S.torsoStep));
      for (let k = 0; k < n; k++) rings.push(sample(i, k / n));
    }
    rings.push(sample(st.length - 2, 1));
    const ps = S.look.scale;
    const nb = new V3(S.neckBase[0], S.neckBase[1], S.neckBase[2]);
    const ndir = new V3().subVectors(new V3(S.neckEnd[0], S.neckEnd[1], S.neckEnd[2]), nb).normalize();
    const neckStretch = S.kind === 'calf' ? 0.72 : 0.62;
    B.tube(rings, {
      seg: 28, capA: 0.03 * S.T, capB: 0.05 * S.T,
      pat: (p, R, out) => {
        out.copy(p).multiplyScalar(ps);
        const w = smooth(uN0 - 0.1 * S.T, uN0 + 0.55 * S.T, R.u);
        if (w > 0) {
          const al = _t1.subVectors(p, nb).dot(ndir);
          out.addScaledVector(ndir, -al * ps * (1 - neckStretch) * w);
          const s2 = 1 + 0.9 * smooth(uEnd - 0.45 * S.T, uEnd, R.u); // smaller spots near the head
          out.multiplyScalar(s2);
        }
      },
      tint: (p, R, out) => {
        _t1.subVectors(p, R.c);
        const ly = _t1.dot(R.y) / (_t1.dot(R.y) >= 0 ? R.ru : R.rd);
        const belly = smooth(0.45, 1.0, -ly) * smooth(0, 0.3, R.u) * (1 - smooth(uN0 - 0.3 * S.T, uN0, R.u));
        out[0] = 1 - 0.8 * belly; out[1] = 0; out[2] = 0.35 * belly; out[3] = 0;
      },
    });
    return { rings, chain, U, uN0, uEnd };
  }

  function buildMane(B, S, sk, torso) {
    const ps = S.look.scale;
    const rings = [];
    const u0 = torso.uN0 - S.mane.from * S.T - 0.1 * S.T;
    for (const R of torso.rings) {
      if (R.u < u0) continue;
      const grow = smooth(u0, u0 + 0.25 * S.T, R.u);
      const h = S.mane.h * grow * (0.75 + 0.5 * noise2(R.u * 9 / S.T, 3.3));
      rings.push({
        c: R.c.clone().addScaledVector(R.y, R.ru + h * 0.35), x: X_AXIS.clone(), y: R.y.clone(),
        rx: S.mane.w, ru: Math.max(h * 0.75, 0.004), rd: 0.03 * S.T, e: 2, u: R.u, w: R.w,
      });
    }
    B.tube(rings, {
      seg: 6, capA: 0.02, capB: 0.02,
      pat: (p, R, out) => out.copy(p).multiplyScalar(ps),
      tint: (p, R, out) => { out[0] = 0; out[1] = 0.82; out[2] = 0; out[3] = 0; },
    });
  }

  function buildHead(B, S, sk) {
    const id = sk.idx, d = sk.headFrame.d, u = sk.headFrame.u;
    const L = S.headLen;
    const p0 = new V3(S.neckEnd[0], S.neckEnd[1], S.neckEnd[2]).addScaledVector(d, -0.035 * L);
    const st = S.head;
    const rings = [];
    const W = [[id.head, 1]];
    for (let i = 0; i < st.length - 1; i++) {
      const n = Math.max(1, Math.round(((st[i + 1][0] - st[i][0]) * L) / S.headStep));
      for (let k = 0; k < n; k++) {
        const t = k / n, a = Math.max(i - 1, 0), e = Math.min(i + 2, st.length - 1);
        const f = (q) => Math.max(cr(st[a][q], st[i][q], st[i + 1][q], st[e][q], t), 0.002);
        const s = lerp(st[i][0], st[i + 1][0], t);
        rings.push({ c: p0.clone().addScaledVector(d, s * L), x: X_AXIS.clone(), y: u.clone(), rx: f(1), ru: f(2), rd: f(3), e: 2.15, s, w: W });
      }
    }
    const last = st[st.length - 1];
    rings.push({ c: p0.clone().addScaledVector(d, last[0] * L), x: X_AXIS.clone(), y: u.clone(), rx: last[1], ru: last[2], rd: last[3], e: 2.15, s: last[0], w: W });
    const ps = S.look.scale;
    const nb = new V3(S.neckBase[0], S.neckBase[1], S.neckBase[2]);
    const ndir = new V3().subVectors(new V3(S.neckEnd[0], S.neckEnd[1], S.neckEnd[2]), nb).normalize();
    const neckStretch = S.kind === 'calf' ? 0.72 : 0.62;
    const pat = (p, R, out) => {
      out.copy(p).multiplyScalar(ps);
      const al = _t1.subVectors(p, nb).dot(ndir);
      out.addScaledVector(ndir, -al * ps * (1 - neckStretch));
      out.multiplyScalar(1.9 + 1.6 * smooth(0.1, 0.7, R.s)); // small spots on the face
    };
    B.tube(rings, {
      seg: 18, capA: 0.03 * L, capB: 0.03 * L, pat,
      tint: (p, R, out) => {
        const mz = smooth(0.6, 0.84, R.s);
        _t1.subVectors(p, R.c);
        const ly = _t1.dot(R.y) / (_t1.dot(R.y) >= 0 ? R.ru : R.rd);
        out[0] = 1 - mz; out[1] = mz * (0.55 + 0.2 * smooth(-0.2, 0.8, ly)); out[2] = 0; out[3] = 0;
        // nostrils and mouth line
        const lx = Math.abs(_t1.dot(R.x)) / R.rx;
        if (R.s > 0.86 && ly > 0.1 && lx > 0.25 && lx < 0.8) out[1] = Math.max(out[1], 0.9);
        if (R.s > 0.66 && ly < -0.1 && ly > -0.5) out[1] = Math.max(out[1], 0.7 * smooth(0.66, 0.74, R.s));
      },
    });
    // ears
    for (const side of [1, -1]) {
      const bone = side > 0 ? id.earL : id.earR;
      const base = new V3(side * S.ear.x, S.neckEnd[1], S.neckEnd[2]).addScaledVector(d, S.ear.s * L).addScaledVector(u, S.ear.u);
      const ax = new V3(side * 0.78, 0, 0).addScaledVector(u, 0.4).addScaledVector(d, -0.48).normalize();
      const wx = u.clone().addScaledVector(ax, -u.dot(ax)).normalize();
      const ty = new V3().crossVectors(ax, wx).normalize();
      const es = [[0, 0.022, 0.014], [0.25, 0.05, 0.013], [0.55, 0.052, 0.011], [0.82, 0.034, 0.008], [1.0, 0.008, 0.004]];
      const er = es.map((q, i) => {
        const a = Math.max(i - 1, 0), i1 = Math.min(i + 1, es.length - 1), e = Math.min(i + 2, es.length - 1);
        const f = (k) => Math.max(cr(es[a][k], es[i][k], es[i1][k], es[e][k], 0), 0.002);
        return { c: base.clone().addScaledVector(ax, q[0] * S.ear.len), x: wx.clone(), y: ty.clone(), rx: f(1) * S.ear.w, ru: f(2) * S.ear.w, rd: f(2) * S.ear.w, e: 2, s: q[0], w: [[bone, 1]] };
      });
      B.tube(er, {
        seg: 10, capA: 0.01, capB: 0.012, pat,
        tint: (p, R, out) => { const front = _t1.subVectors(p, R.c).dot(ty) * side; out[0] = 0.25; out[1] = 0.12; out[2] = front > 0 ? 0.6 : 0; out[3] = 0; },
      });
      // ossicones
      const ob = new V3(side * S.oss.x, S.neckEnd[1], S.neckEnd[2]).addScaledVector(d, S.oss.s * L).addScaledVector(u, S.oss.u - 0.02);
      const oa = new V3(side * 0.14, 0, 0).addScaledVector(u, 0.97).addScaledVector(d, -0.2).normalize();
      const ox = X_AXIS.clone().addScaledVector(oa, -oa.x).normalize();
      const oy = new V3().crossVectors(oa, ox).normalize();
      const os = [[0, 1.15], [0.45, 0.95], [0.78, 1.0], [0.93, S.oss.knob / S.oss.r], [1.0, 0.5]];
      const orr = os.map((q) => ({ c: ob.clone().addScaledVector(oa, q[0] * S.oss.len), x: ox.clone(), y: oy.clone(), rx: q[1] * S.oss.r, ru: q[1] * S.oss.r, rd: q[1] * S.oss.r, e: 2, s: q[0], w: W }));
      B.tube(orr, {
        seg: 8, capA: 0, capB: S.oss.r * 0.7, pat,
        tint: (p, R, out) => { out[0] = 0.3 * (1 - R.s); out[1] = 0.25 + 0.65 * smooth(0.45, 0.9, R.s); out[2] = 0; out[3] = 0; },
      });
    }
  }

  function buildLeg(B, S, sk, which, side) {
    const id = sk.idx, nm = side > 0 ? 'L' : 'R';
    const J = S[which], front = which === 'front';
    const prof = front ? FRONT_PROFILE : HIND_PROFILE;
    const X = (front ? S.frontX : S.hindX) * side;
    const P = (k) => new V3(X, J[k][0], J[k][1]);
    const hoofLen = 0.105 * S.hoof;
    const chainPts = [new V3(X, 0, J.toe[1] - hoofLen), P('coronet'), P('fetlock'), P(front ? 'knee' : 'hock'), P(front ? 'elbow' : 'stifle'), P(front ? 'shoulder' : 'hip'), P('top')];
    const segKeys = ['hoof', 'pastern', 'cannon', front ? 'radius' : 'tibia', front ? 'humerus' : 'femur', 'top'];
    const U = [0];
    for (let i = 1; i < chainPts.length; i++) U[i] = U[i - 1] + chainPts[i].distanceTo(chainPts[i - 1]);
    const at = (u) => {
      u = clamp(u, 0, U[U.length - 1]);
      let i = 0;
      while (i < U.length - 2 && u > U[i + 1]) i++;
      return new V3().lerpVectors(chainPts[i], chainPts[i + 1], (u - U[i]) / (U[i + 1] - U[i]));
    };
    const us = [], rxs = [], rzs = [], dzs = [], dxs = [];
    for (const r of prof) {
      const si = segKeys.indexOf(r[0]);
      const k = r[0] === 'hoof' ? S.hoof : S.T * (r[5] === 1 ? S.knob : r[5] === 2 ? S.cannon : 1);
      us.push(lerp(U[si], U[si + 1], r[1])); rxs.push(r[2] * k); rzs.push(r[3] * k); dzs.push(r[4] * S.T); dxs.push((r[6] || 0) * S.T * side);
    }
    const fRx = pchip(us, rxs), fRz = pchip(us, rzs), fDz = pchip(us, dzs), fDx = pchip(us, dxs);
    const L = sk.idx[which][nm];
    const torsoBone = front ? id.chest : id.pelvis;
    const chain = [
      { u: -1, bone: L.hoof, b: 0 },
      { u: U[1], bone: L.pastern, b: 0.014 * S.T },
      { u: U[2], bone: L.cannon, b: 0.032 * S.T },
      { u: U[3], bone: L.mid, b: 0.055 * S.T },
      { u: U[4], bone: L.upper, b: 0.075 * S.T },
      { u: U[5], bone: torsoBone, b: 0.16 * S.T },
    ];
    const rings = [];
    const step = 0.045 * S.T;
    const n = Math.ceil(U[U.length - 1] / step);
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * U[U.length - 1];
      const c = at(u);
      const dir = _t1.subVectors(at(u + 0.05 * S.T), at(u - 0.05 * S.T)).normalize();
      const y = new V3(0, -dir.z, dir.y).normalize();
      // the hoof is cut level with the ground: its rings are horizontal
      y.lerp(new V3(0, 0, 1), smooth(U[2], U[1], u)).normalize();
      c.addScaledVector(y, fDz(u));
      c.x += fDx(u);
      rings.push({ c, x: X_AXIS.clone(), y, rx: fRx(u), ru: fRz(u), rd: fRz(u), e: 2.1, u, w: chainWeights(chain, u) });
    }
    const ps = S.look.scale * 1.12;
    const yKnee = J[front ? 'knee' : 'hock'][0], yFet = J.fetlock[0], yCor = J.coronet[0];
    const fq = (y) => 1 + 0.85 * smooth(yKnee * 1.05, yFet * 1.3, y);
    const F = new Float32Array(129);
    for (let i = 1; i < 129; i++) { const y0 = ((i - 1) / 128) * yKnee, y1 = (i / 128) * yKnee; F[i] = F[i - 1] + 0.5 * (fq(y0) + fq(y1)) * (yKnee / 128); }
    const Fy = (y) => { const t = clamp(y / yKnee, 0, 1) * 128, i = Math.min(Math.floor(t), 127); return lerp(F[i], F[i + 1], t - i); };
    B.tube(rings, {
      seg: 14, capA: 0, capB: 0.06 * S.T,
      pat: (p, R, out) => { const f = fq(p.y); out.set(p.x * f * ps, Fy(p.y) * ps * 0.6, p.z * f * ps); },
      tint: (p, R, out) => {
        const inner = smooth(0.0, 0.6, -(p.x - X) * side / R.rx);
        const low = smooth(yKnee * 0.95, yFet * 1.4, p.y);
        out[0] = (1 - 0.6 * low) * (1 - 0.3 * inner) * (1 - smooth(yCor + 0.03 * S.T, yCor, p.y));
        out[1] = smooth(yCor + 0.012 * S.T, yCor - 0.006 * S.T, p.y);
        out[2] = 0.3 * low * inner; out[3] = 0;
      },
    });
  }

  function buildTail(B, S, sk) {
    const id = sk.idx, t = S.tail;
    const base = new V3(t.base[0], t.base[1], t.base[2]), dir = new V3(t.dir[0], t.dir[1], t.dir[2]).normalize();
    const wx = X_AXIS.clone(), ty = new V3().crossVectors(dir, wx).normalize();
    const st = [[0, 0.042, 0], [0.08, 0.03, 0], [0.4, 0.02, 0], [0.68, 0.016, 0.2], [0.75, 0.04, 1], [0.88, 0.05, 1], [1.0, 0.012, 1]];
    const rings = [];
    const chain = [{ u: -1, bone: id.tail[0], b: 0 }];
    for (let i = 1; i < 5; i++) chain.push({ u: (i / 5) * t.len, bone: id.tail[i], b: 0.05 * t.len });
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      let k = 0;
      while (k < st.length - 2 && s > st[k + 1][0]) k++;
      const f = (s - st[k][0]) / (st[k + 1][0] - st[k][0]);
      const r = lerp(st[k][1], st[k + 1][1], f) * t.r * (1 + 0.12 * Math.sin(s * 60) * smooth(0.7, 0.8, s));
      rings.push({ c: base.clone().addScaledVector(dir, s * t.len), x: wx.clone(), y: ty.clone(), rx: r, ru: r, rd: r, e: 2, s, dark: lerp(st[k][2], st[k + 1][2], f), w: chainWeights(chain, s * t.len) });
    }
    B.tube(rings, {
      seg: 8, capA: 0.03 * t.r, capB: 0.05 * t.r,
      pat: (p, R, out) => out.copy(p).multiplyScalar(S.look.scale * 2.2),
      tint: (p, R, out) => { out[0] = 0.8 * (1 - R.dark); out[1] = R.dark; out[2] = 0.2 * (1 - R.dark); out[3] = 0; },
    });
  }

  // ------------------------------------------------------------------ coat material
  const COAT_PARS = /* glsl */ `
    uniform vec3 uPatchA; uniform vec3 uPatchB; uniform vec3 uLine; uniform vec3 uDark;
    uniform float uSeed; uniform float uLineW; uniform float uWarp;
    varying vec3 vPat; varying vec4 vTint;
    vec3 h33(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.xxy + p.yxx) * p.zyx);
    }
    // x: distance to the nearest cell border, y: per-cell random, z: F1
    vec3 voro(vec3 x) {
      vec3 n = floor(x), f = fract(x);
      vec3 mg = vec3(0.0), mr = vec3(0.0);
      float md = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 r = g + h33(n + g) - f;
        float d = dot(r, r);
        if (d < md) { md = d; mr = r; mg = g; }
      }
      float bd = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = mg + vec3(float(i), float(j), float(k));
        vec3 r = g + h33(n + g) - f;
        vec3 dr = r - mr;
        if (dot(dr, dr) > 0.0001) bd = min(bd, dot(0.5 * (mr + r), normalize(dr)));
      }
      return vec3(bd, h33(n + mg + 7.31).x, sqrt(md));
    }
  `;
  const COAT_MAIN = /* glsl */ `
    {
      vec3 p = vPat + uSeed;
      vec3 wv = vec3(sin(p.y * 2.1 + p.z * 1.3 + uSeed), sin(p.z * 2.4 + p.x * 1.1 + uSeed * 1.7), sin(p.x * 2.2 + p.y * 1.6 - uSeed));
      p += uWarp * wv;
      vec3 v = voro(p);
      float aa = fwidth(v.x) * 0.9 + 0.004;
      float edge = smoothstep(uLineW - aa, uLineW + aa, v.x);
      float inner = smoothstep(uLineW, uLineW + 0.42, v.x);
      vec3 spotCol = mix(uPatchB, uPatchA, 0.2 + 0.8 * inner) * (0.82 + 0.36 * v.y);
      vec3 cream = uLine * (0.9 + 0.14 * v.y);
      vec3 col = mix(cream, spotCol, edge);
      col = mix(cream, col, vTint.x);
      col = mix(col, uLine * 1.04, vTint.z);
      float fw = fwidth(vPat.x) * 170.0;
      float fur = sin(vPat.x * 170.0 + sin(vPat.y * 31.0) * 2.0) * sin(vPat.y * 120.0 + vPat.z * 70.0);
      col *= 1.0 + 0.05 * fur * clamp(1.0 - fw, 0.0, 1.0);
      col = mix(col, uDark, vTint.y);
      diffuseColor.rgb = col;
    }
  `;
  function makeCoatMaterial(look) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    const uni = {
      uPatchA: { value: new THREE.Color(look.patchA) }, uPatchB: { value: new THREE.Color(look.patchB) },
      uLine: { value: new THREE.Color(look.line) }, uDark: { value: new THREE.Color(look.dark) },
      uSeed: { value: look.seed }, uLineW: { value: look.lineW }, uWarp: { value: look.warp },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aPat; attribute vec4 aTint; varying vec3 vPat; varying vec4 vTint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = aPat; vTint = aTint;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + COAT_PARS)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + COAT_MAIN)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, vTint.y);');
    };
    mat.customProgramCacheKey = () => 'giraffe-coat';
    return mat;
  }

  // ------------------------------------------------------------------ assemble
  G.makeGiraffe = function (kind) {
    const S = makeSpec(kind);
    const sk = buildSkeleton(S);
    const B = new Builder();
    const torso = buildTorso(B, S, sk);
    buildMane(B, S, sk, torso);
    buildHead(B, S, sk);
    for (const side of [1, -1]) { buildLeg(B, S, sk, 'front', side); buildLeg(B, S, sk, 'hind', side); }
    buildTail(B, S, sk);
    const geo = B.build();
    const mat = makeCoatMaterial(S.look);
    const tb = sk.bones.map((b) => { const bone = new THREE.Bone(); bone.name = b.name; return bone; });
    sk.bones.forEach((b, i) => {
      if (b.parent >= 0) { tb[b.parent].add(tb[i]); tb[i].position.copy(b.pos).sub(sk.bones[b.parent].pos); }
    });
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.add(tb[0]);
    mesh.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(tb);
    mesh.bind(skeleton);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    // eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0705, roughness: 0.12, metalness: 0.0 });
    const eyeGeo = new THREE.SphereGeometry(1, 14, 10);
    const d = sk.headFrame.d, u = sk.headFrame.u;
    const hb = tb[sk.idx.head];
    for (const side of [1, -1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      const p = new V3(side * S.eye.x, S.neckEnd[1], S.neckEnd[2]).addScaledVector(d, S.eye.s * S.headLen).addScaledVector(u, S.eye.u);
      eye.position.copy(p).sub(sk.bones[sk.idx.head].pos);
      eye.scale.set(S.eye.r * 0.8, S.eye.r, S.eye.r);
      hb.add(eye);
    }
    return { mesh, bones: tb, spec: S, S, sk, kind };
  };

})();
