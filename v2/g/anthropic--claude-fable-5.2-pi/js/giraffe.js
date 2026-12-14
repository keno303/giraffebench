// Procedural giraffe: proportions spec -> skinned mesh + skeleton + pose solver (IK legs, FK/IK neck).
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  const DEG = Math.PI / 180;
  const X_AXIS = new V3(1, 0, 0), Y_AXIS = new V3(0, 1, 0), Z_AXIS = new V3(0, 0, 1);

  // ====================================================================== proportion specs
  // Side-profile data, metres. Pairs are [y (up), z (forward)].
  const ADULT = {
    seed: 3.7, freq: 3.1, line: 0.085, soft: 0.05, warp: 0.38,
    colBase: 0xdcc79c, colEdge: 0x86491f, colCenter: 0x562c12,
    fore: { x: 0.19, hoofZ: 0.80, ys: [0, 0.07, 0.20, 0.93, 1.80, 2.22, 2.56], zs: [0.80, 0.81, 0.76, 0.76, 0.70, 0.92] },
    hind: { x: 0.20, hoofZ: -0.76, ys: [0, 0.07, 0.19, 0.98, 1.52, 2.00, 2.42], zs: [-0.76, -0.78, -0.84, -0.92, -0.50, -0.70] },
    trunk: [ // d: dorsal point, v: ventral point, w: half width
      { d: [2.27, -1.04], v: [2.10, -1.05], w: 0.06 },
      { d: [2.38, -1.00], v: [1.86, -1.03], w: 0.19 },
      { d: [2.45, -0.86], v: [1.71, -0.92], w: 0.27 },
      { d: [2.48, -0.62], v: [1.68, -0.66], w: 0.31 },
      { d: [2.50, -0.30], v: [1.70, -0.32], w: 0.345 },
      { d: [2.58, 0.05], v: [1.66, 0.05], w: 0.37 },
      { d: [2.72, 0.33], v: [1.66, 0.40], w: 0.36 },
      { d: [2.85, 0.55], v: [1.70, 0.72], w: 0.33 },
      { d: [2.90, 0.63], v: [1.80, 0.96], w: 0.30 },
      { d: [2.94, 0.69], v: [2.08, 1.10], w: 0.26 },
      { d: [2.98, 0.74], v: [2.42, 1.24], w: 0.22 },
    ],
    neck: { base: [2.51, 0.864], ang: 62, len: 2.08, n: 7,
      prof: [[0.42, 0.31, 0.185], [0.70, 0.25, 0.15], [1.00, 0.205, 0.125], [1.30, 0.175, 0.108], [1.60, 0.152, 0.098], [1.85, 0.135, 0.092], [2.08, 0.125, 0.09], [2.15, 0.07, 0.055]] },
    head: { ang: -25, sz: 1, sy: 1, sw: 1, eyeR: 0.031, ossLen: 0.15, ossR: 0.026, earLen: 0.235, earW: 0.105 },
    tail: { base: [2.31, -1.02], len: 0.95, tuft: 0.5, r: 0.027 },
    mane: 0.06,
    legK: null,
  };

  const CALF = {
    seed: 11.3, freq: 5.6, line: 0.11, soft: 0.07, warp: 0.5,
    colBase: 0xe6d4ae, colEdge: 0xa87140, colCenter: 0x80522c,
    // legs are derived from the adult tables by remapping joint heights (legs are long for the body),
    // with slimmer muscles but relatively knobbier joints and bigger hooves.
    fore: { x: 0.115, hoofZ: 0.435, ys: [0, 0.05, 0.135, 0.61, 1.15, 1.40, 1.63] },
    hind: { x: 0.12, hoofZ: -0.44, ys: [0, 0.05, 0.13, 0.63, 0.98, 1.28, 1.53] },
    legK: { kz: 0.62, m: 0.55, b: 0.62, j: 0.74, h: 0.70 },
    trunk: [
      { d: [1.42, -0.60], v: [1.32, -0.605], w: 0.035 },
      { d: [1.50, -0.575], v: [1.20, -0.59], w: 0.11 },
      { d: [1.535, -0.49], v: [1.10, -0.52], w: 0.155 },
      { d: [1.55, -0.35], v: [1.07, -0.37], w: 0.175 },
      { d: [1.565, -0.15], v: [1.075, -0.16], w: 0.19 },
      { d: [1.61, 0.04], v: [1.06, 0.06], w: 0.20 },
      { d: [1.675, 0.18], v: [1.065, 0.24], w: 0.195 },
      { d: [1.72, 0.27], v: [1.09, 0.40], w: 0.18 },
      { d: [1.75, 0.33], v: [1.17, 0.555], w: 0.165 },
      { d: [1.775, 0.38], v: [1.33, 0.64], w: 0.145 },
      { d: [1.785, 0.405], v: [1.50, 0.69], w: 0.125 },
    ],
    neck: { base: [1.57, 0.48], ang: 58, len: 0.72, n: 7,
      prof: [[0.16, 0.165, 0.105], [0.28, 0.13, 0.085], [0.40, 0.105, 0.07], [0.52, 0.09, 0.062], [0.62, 0.082, 0.058], [0.72, 0.078, 0.056], [0.76, 0.045, 0.035]] },
    head: { ang: -20, sz: 0.56, sy: 0.66, sw: 0.68, eyeR: 0.025, ossLen: 0.05, ossR: 0.02, earLen: 0.15, earW: 0.07 },
    tail: { base: [1.45, -0.60], len: 0.50, tuft: 0.24, r: 0.02 },
    mane: 0.05,
  };

  // adult leg outlines: [y, zFront, zBack, halfWidth, xCenter, class]
  const FORE_T = [
    [2.47, 0.86, 0.54, 0.040, 0.20, 'm'], [2.25, 0.99, 0.50, 0.095, 0.243, 'm'], [2.00, 0.965, 0.53, 0.108, 0.235, 'm'],
    [1.80, 0.905, 0.585, 0.098, 0.212, 'm'], [1.60, 0.868, 0.635, 0.082, 0.195, 'm'], [1.30, 0.838, 0.678, 0.064, 0.19, 'm'],
    [1.06, 0.822, 0.700, 0.055, 0.19, 'b'], [0.95, 0.838, 0.686, 0.066, 0.19, 'j'], [0.85, 0.824, 0.702, 0.056, 0.19, 'j'],
    [0.70, 0.803, 0.715, 0.045, 0.19, 'b'], [0.40, 0.800, 0.716, 0.043, 0.19, 'b'], [0.27, 0.806, 0.706, 0.049, 0.19, 'j'],
    [0.20, 0.818, 0.692, 0.058, 0.19, 'j'], [0.13, 0.832, 0.728, 0.048, 0.19, 'j'], [0.075, 0.878, 0.748, 0.060, 0.19, 'h'],
    [0.0, 0.905, 0.735, 0.074, 0.19, 'h'],
  ];
  const HIND_T = [
    [2.36, -0.47, -0.88, 0.042, 0.19, 'm'], [2.12, -0.36, -1.00, 0.108, 0.247, 'm'], [1.82, -0.335, -0.985, 0.122, 0.24, 'm'],
    [1.56, -0.375, -0.925, 0.10, 0.218, 'm'], [1.36, -0.50, -0.905, 0.076, 0.205, 'm'], [1.16, -0.665, -0.93, 0.058, 0.20, 'b'],
    [1.03, -0.775, -0.972, 0.054, 0.20, 'j'], [0.95, -0.812, -0.99, 0.058, 0.20, 'j'], [0.86, -0.832, -0.958, 0.050, 0.20, 'j'],
    [0.70, -0.832, -0.930, 0.043, 0.20, 'b'], [0.40, -0.802, -0.896, 0.042, 0.20, 'b'], [0.26, -0.787, -0.89, 0.049, 0.20, 'j'],
    [0.19, -0.776, -0.906, 0.057, 0.20, 'j'], [0.12, -0.756, -0.866, 0.047, 0.20, 'j'], [0.07, -0.706, -0.838, 0.059, 0.20, 'h'],
    [0.0, -0.672, -0.848, 0.072, 0.20, 'h'],
  ];

  function remap(y, a, b) { // piecewise linear map through knot arrays a -> b
    for (let i = 1; i < a.length; i++) if (y <= a[i] || i === a.length - 1) return b[i - 1] + ((y - a[i - 1]) / (a[i] - a[i - 1])) * (b[i] - b[i - 1]);
    return y;
  }
  // leg table + joints for a spec (the calf derives both from the adult data)
  function legData(spec, front) {
    const A = front ? ADULT.fore : ADULT.hind, S = front ? spec.fore : spec.hind, T = front ? FORE_T : HIND_T, K = spec.legK;
    const rows = T.map((r) => {
      if (!K) return { y: r[0], zf: r[1], zb: r[2], w: r[3], x: r[4], cls: r[5] };
      const g = K[r[5]];
      const c = S.hoofZ + ((r[1] + r[2]) / 2 - A.hoofZ) * K.kz, hd = ((r[1] - r[2]) / 2) * g;
      return { y: remap(r[0], A.ys, S.ys), zf: c + hd, zb: c - hd, w: r[3] * g, x: S.x + (r[4] - A.x) * g, cls: r[5] };
    });
    const zs = K ? A.zs.map((z) => S.hoofZ + (z - A.hoofZ) * K.kz) : A.zs;
    const ys = S.ys;
    // joints: ground, coronet, fetlock, knee(carpus/hock), mid(elbow/stifle), root(shoulder/hip)
    const J = (i) => new V3(S.x, ys[i], zs[i]);
    return { rows, ys, G0: new V3(S.x, 0, zs[0]), C0: J(1), F0: J(2), K0: J(3), M0: J(4), J0: J(5), x: S.x };
  }

  // ====================================================================== mesh builder
  function Builder(boneIndex) {
    this.pos = []; this.idx = []; this.si = []; this.sw = []; this.col = []; this.coat = [];
    this.boneIndex = boneIndex;
  }
  const GEO_KEYS = ['dy', 'dz', 'vy', 'vz', 'w', 'x', 'egg'];
  function normSt(s) {
    return { dy: s.d[0], dz: s.d[1], vy: s.v[0], vz: s.v[1], w: s.w, x: s.x || 0, egg: s.egg || 0, n: s.n || 2,
      m: s.m === undefined ? 1 : s.m, s: s.s || 1, c: s.c || [1, 1, 1], b: s.b || { trunk: 1 } };
  }
  function interp(p0, p1, p2, p3, t) {
    const o = {}, t2 = t * t, t3 = t2 * t;
    for (const k of GEO_KEYS) {
      o[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
    }
    o.w = Math.max(o.w, Math.min(p1.w, p2.w) * 0.9);
    o.n = p1.n + (p2.n - p1.n) * t; o.m = p1.m + (p2.m - p1.m) * t; o.s = p1.s + (p2.s - p1.s) * t;
    o.c = [0, 1, 2].map((i) => p1.c[i] + (p2.c[i] - p1.c[i]) * t);
    o.b = {};
    for (const k in p1.b) o.b[k] = (o.b[k] || 0) + p1.b[k] * (1 - t);
    for (const k in p2.b) o.b[k] = (o.b[k] || 0) + p2.b[k] * t;
    return o;
  }
  Builder.prototype.tube = function (stations, o) {
    o = o || {};
    const st = stations.map(normSt), n = st.length, segs = o.segs || 14, sub = o.sub || 3;
    const g = (i) => st[Math.max(0, Math.min(n - 1, i))];
    const rings = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) rings.push(interp(g(i - 1), g(i), g(i + 1), g(i + 2), k / sub));
    rings.push(st[n - 1]);
    const base = this.pos.length / 3, v = new V3();
    const sgnpow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
    const push = (px, py, pz, r, mMul) => {
      if (o.mirror) px = -px;
      v.set(px, py, pz);
      if (o.xf) v.applyMatrix4(o.xf);
      this.pos.push(v.x, v.y, v.z);
      this.col.push(r.c[0], r.c[1], r.c[2]);
      this.coat.push(r.m * mMul, r.s);
      const ws = Object.keys(r.b).map((k) => [this.boneIndex(o.mirror ? k.replace(/L$/, 'R') : k), r.b[k]]).filter((a) => a[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
      let tot = 0; ws.forEach((a) => (tot += a[1]));
      for (let k = 0; k < 4; k++) { this.si.push(ws[k] ? ws[k][0] : 0); this.sw.push(ws[k] ? ws[k][1] / tot : 0); }
    };
    for (const r of rings) {
      const cy = (r.dy + r.vy) / 2, cz = (r.dz + r.vz) / 2, uy = (r.dy - r.vy) / 2, uz = (r.dz - r.vz) / 2, e = 2 / r.n;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2, cx = sgnpow(Math.cos(a), e), sy = sgnpow(Math.sin(a), e);
        let mm = 1;
        if (o.belly) mm = 1 - o.belly * Math.pow(Math.max(0, -sy), 1.5);
        if (o.cleft && Math.abs(a - Math.PI / 2) < 0.01) { /* toe cleft handled by geometry below */ }
        let rad = 1;
        if (o.cleft) rad = 1 - o.cleft * Math.exp(-Math.pow((a - Math.PI / 2) / 0.22, 2)) * (r.c[0] < 0.5 ? 1 : 0);
        push(r.x + r.w * (1 + r.egg * sy) * cx, cy + uy * sy * rad, cz + uz * sy * rad, r, mm);
      }
    }
    const P = (i) => new V3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    // orientation test
    const c0 = new V3(); for (let j = 0; j < segs; j++) c0.add(P(base + j)); c0.multiplyScalar(1 / segs);
    const p00 = P(base), nrm = new V3().crossVectors(P(base + segs).sub(p00), P(base + 1).sub(p00));
    const flip = nrm.dot(p00.clone().sub(c0)) < 0;
    const tri = (a, b, c) => { if (flip) this.idx.push(a, c, b); else this.idx.push(a, b, c); };
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segs; j++) {
      const a = base + i * segs + j, b = base + i * segs + ((j + 1) % segs), c = a + segs, d = b + segs;
      tri(a, c, b); tri(b, c, d);
    }
    const cap = (ri, bulge, rev) => {
      const r = rings[ri], r2 = rings[ri === 0 ? 1 : ri - 1];
      const cy = (r.dy + r.vy) / 2, cz = (r.dz + r.vz) / 2, ax = new V3(r.x - r2.x, cy - (r2.dy + r2.vy) / 2, cz - (r2.dz + r2.vz) / 2).normalize();
      const ci = this.pos.length / 3;
      push(r.x + ax.x * bulge, cy + ax.y * bulge, cz + ax.z * bulge, r, 1);
      for (let j = 0; j < segs; j++) {
        const a = base + ri * segs + j, b = base + ri * segs + ((j + 1) % segs);
        if (rev) tri(a, ci, b); else tri(a, b, ci);
      }
    };
    if (o.capA !== undefined) cap(0, o.capA, false);
    if (o.capB !== undefined) cap(rings.length - 1, o.capB, true);
  };
  Builder.prototype.geometry = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aCoat', new THREE.Float32BufferAttribute(this.coat, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  };

  // ====================================================================== coat material
  function coatMaterial(spec) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, vertexColors: true });
    const u = {
      uFreq: { value: spec.freq }, uSeed: { value: spec.seed }, uLine: { value: spec.line }, uSoft: { value: spec.soft }, uWarp: { value: spec.warp },
      uBase: { value: new THREE.Color(spec.colBase) }, uEdge: { value: new THREE.Color(spec.colEdge) }, uCenter: { value: new THREE.Color(spec.colCenter) },
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aCoat; varying vec3 vRest; varying vec2 vCoat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vCoat = aCoat;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vRest; varying vec2 vCoat;
          uniform float uFreq, uSeed, uLine, uSoft, uWarp; uniform vec3 uBase, uEdge, uCenter;
          vec3 gh3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
          float gh1(float n){ return fract(sin(n)*43758.5453); }
          float gvn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); float n=dot(i, vec3(1.0,57.0,113.0));
            return mix(mix(mix(gh1(n),gh1(n+1.0),f.x), mix(gh1(n+57.0),gh1(n+58.0),f.x), f.y), mix(mix(gh1(n+113.0),gh1(n+114.0),f.x), mix(gh1(n+170.0),gh1(n+171.0),f.x), f.y), f.z); }
          vec3 gvoro(vec3 x){ vec3 p=floor(x), f=fract(x); float d1=8.0, d2=8.0, id=0.0;
            for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
              vec3 b=vec3(float(i),float(j),float(k)); vec3 o=gh3(p+b); vec3 r=b+0.15+o*0.7-f; float d=dot(r,r);
              if(d<d1){ d2=d1; d1=d; id=o.x+o.y*3.1; } else if(d<d2){ d2=d; } }
            return vec3(sqrt(d1), sqrt(d2), fract(id*7.31)); }`)
        .replace('#include <color_fragment>', `
          vec3 cp = vRest*uFreq*vCoat.y + uSeed;
          vec3 cw = cp + uWarp*(vec3(gvn(cp*2.1), gvn(cp*2.1+17.1), gvn(cp*2.1-9.4)) - 0.5) + 0.12*uWarp*(vec3(gvn(cp*7.0+3.0), gvn(cp*7.0+31.0), gvn(cp*7.0-13.0)) - 0.5);
          vec3 vo = gvoro(cw);
          float edge = vo.y - vo.x;
          float pm = smoothstep(uLine, uLine + uSoft, edge);
          float fine = gvn(vRest*55.0)*0.5 + gvn(vRest*130.0)*0.5;
          vec3 pc = mix(uEdge, uCenter, smoothstep(0.05, 0.55, edge));
          pc *= 0.82 + 0.36*vo.z;
          vec3 coatc = mix(uBase, pc, pm*vCoat.x);
          coatc *= 0.9 + 0.2*fine;
          diffuseColor.rgb = coatc * vColor;`);
    };
    return mat;
  }

  // ====================================================================== model
  G.makeGiraffe = function (kind) {
    const S = kind === 'calf' ? CALF : ADULT;
    const fore = legData(S, true), hind = legData(S, false);
    const nk = S.neck, nAng = nk.ang * DEG, nDir = new V3(0, Math.sin(nAng), Math.cos(nAng)), nSeg = nk.len / nk.n;
    const nPerp = [Math.cos(nAng), -Math.sin(nAng)]; // dorsal direction in (y,z)
    const nC = (s) => [nk.base[0] + s * nDir.y, nk.base[1] + s * nDir.z];
    const headJ = new V3(0, nC(nk.len)[0], nC(nk.len)[1]);
    const hd = S.head, hAng = hd.ang * DEG;
    const headXf = new THREE.Matrix4().makeRotationX(-hAng).setPosition(headJ);
    const H0 = new V3(0, hind.J0.y, hind.J0.z), S0 = new V3(0, fore.J0.y, fore.J0.z);
    const M0 = H0.clone().add(S0).multiplyScalar(0.5);

    // ---------------------------------------------------------------- skeleton definition
    const defs = [], index = {};
    const add = (name, parent, p) => { index[name] = defs.length; defs.push({ name, parent, p: p.clone() }); };
    add('trunk', null, H0);
    for (let i = 1; i <= nk.n; i++) add('n' + i, i === 1 ? 'trunk' : 'n' + (i - 1), new V3(0, nC((i - 1) * nSeg)[0], nC((i - 1) * nSeg)[1]));
    add('head', 'n' + nk.n, headJ);
    const earRoot = (s) => new V3(s * 0.082 * hd.sw, 0.065 * hd.sy, -0.03 * hd.sz).applyMatrix4(headXf);
    add('earL', 'head', earRoot(1)); add('earR', 'head', earRoot(-1));
    const tl = S.tail, tDir = new V3(0, -0.975, -0.22).normalize(), tSeg = (tl.len + tl.tuft * 0.5) / 5;
    const tailBase = new V3(0, tl.base[0], tl.base[1]);
    for (let i = 1; i <= 5; i++) add('t' + i, i === 1 ? 'trunk' : 't' + (i - 1), tailBase.clone().addScaledVector(tDir, (i - 1) * tSeg));
    const legs = [];
    const addLeg = (D, front, side) => {
      const p = front ? 'f' : 'h', sfx = side > 0 ? 'L' : 'R';
      const mx = (v) => new V3(v.x * side, v.y, v.z);
      const names = ['up', 'lo', 'ca', 'pa', 'ho'].map((n) => p + '_' + n + sfx);
      add(names[0], 'trunk', mx(D.J0)); add(names[1], names[0], mx(D.M0)); add(names[2], names[1], mx(D.K0));
      add(names[3], names[2], mx(D.F0)); add(names[4], names[3], mx(D.C0));
      const L = { front, side, bones: names.map((n) => index[n]), J0: mx(D.J0), M0: mx(D.M0), K0: mx(D.K0), F0: mx(D.F0), C0: mx(D.C0), G0: mx(D.G0) };
      L.L1 = L.J0.distanceTo(L.M0); L.L2 = L.M0.distanceTo(L.K0); L.Lc = L.K0.distanceTo(L.F0);
      L.gC = L.C0.clone().sub(L.G0); L.pv0 = L.C0.clone().sub(L.F0);
      const r0 = L.F0.clone().sub(L.J0); L.R0 = r0.length();
      const ed0 = r0.clone().normalize(), ef0 = new V3().crossVectors(ed0, X_AXIS);
      const c0 = L.F0.clone().sub(L.K0); L.c0d = c0.dot(ed0); L.c0f = c0.dot(ef0);
      L.Rlim = 0.992 * (L.L1 + L.L2 + L.Lc);
      L.bend = front ? -1 : 1;
      L.q0 = [[L.J0, L.M0], [L.M0, L.K0], [L.K0, L.F0], [L.F0, L.C0]].map(([a, b]) => basisQ(b.clone().sub(a).normalize(), X_AXIS, new Q4()).invert());
      legs.push(L);
    };
    addLeg(fore, true, 1); addLeg(fore, true, -1); addLeg(hind, false, 1); addLeg(hind, false, -1);
    const bi = (name) => { if (index[name] === undefined) throw new Error('bone ' + name); return index[name]; };

    // ---------------------------------------------------------------- mesh
    const B = new Builder(bi);
    // --- trunk + neck (one continuous loft)
    const neckW = (s) => { // skin weights along the neck chain
      const u = s / nSeg, w = {};
      for (let j = 1; j <= nk.n; j++) { const t = 1 - Math.abs(u - (j - 0.5)); if (t > 0) w['n' + j] = t; }
      if (u > nk.n - 0.5) w.head = u - (nk.n - 0.5);
      const tw = G.clamp(1.25 - u * 0.75, 0, 1); if (tw > 0) { for (const k in w) w[k] *= 1 - tw; w.trunk = tw; }
      return w;
    };
    const tr = S.trunk.map((s, i) => ({ d: s.d, v: s.v, w: s.w, egg: i >= 3 && i <= 8 ? -0.16 : -0.05, n: 2.25, b: { trunk: 1 }, m: 1, s: 1 }));
    const nT = tr.length;
    tr[nT - 2].b = { trunk: 0.85, n1: 0.1, n2: 0.05 }; tr[nT - 1].b = { trunk: 0.62, n1: 0.2, n2: 0.18 };
    nk.prof.forEach(([s, h, w], i) => {
      const c = nC(s);
      tr.push({ d: [c[0] + h * nPerp[0], c[1] + h * nPerp[1]], v: [c[0] - h * nPerp[0], c[1] - h * nPerp[1]], w, egg: -0.08, n: 2.1, b: neckW(Math.min(s, nk.len)), m: 1, s: 1 + 0.25 * (i / nk.prof.length) });
    });
    B.tube(tr, { segs: 20, sub: 4, capA: 0.03, capB: 0.02, belly: 0.75 });
    // --- mane
    const maneC = [0.26, 0.15, 0.08], mh = S.mane * 0.8;
    const mane = [];
    const mSt = (dy, dz, ny, nz, h, b) => mane.push({ d: [dy + ny * h, dz + nz * h], v: [dy - ny * 0.02, dz - nz * 0.02], w: 0.007 + h * 0.06, m: 0, c: maneC, b });
    { const a = S.trunk[nT - 4], b2 = S.trunk[nT - 1]; mSt(a.d[0], a.d[1], 1, 0, mh * 0.2, { trunk: 1 }); mSt(b2.d[0], b2.d[1], 0.8, -0.6, mh * 0.75, tr[nT - 1].b); }
    nk.prof.slice(0, -1).forEach(([s, h], i, arr) => {
      const c = nC(s);
      mSt(c[0] + h * nPerp[0], c[1] + h * nPerp[1], nPerp[0], nPerp[1], mh * (i === arr.length - 1 ? 0.45 : 1), neckW(s));
    });
    B.tube(mane, { segs: 6, sub: 3, capA: 0.0, capB: 0.02 });
    // --- tail
    const tailSt = [], tTot = tl.len + tl.tuft, tuftC = [0.10, 0.075, 0.06];
    const tW = (s) => { const u = s / tSeg, w = {}; for (let j = 1; j <= 5; j++) { const t = 1 - Math.abs(u - (j - 0.5)); if (t > 0) w['t' + j] = t; } if (u < 0.5) w.trunk = 0.5 - u; if (u > 4.5) w.t5 = 1; return w; };
    [[0, 1.25, 0], [0.12, 1.0, 0], [0.4, 0.75, 0], [0.75, 0.55, 0], [0.97, 0.5, 0], [1.0, 0.6, 1]].forEach(([f, r, t]) => {
      const s = f * tl.len, y = tl.base[0] + tDir.y * s, z = tl.base[1] + tDir.z * s, rr = r * tl.r;
      tailSt.push({ d: [y - 0.22 * rr, z + 0.975 * rr], v: [y + 0.22 * rr, z - 0.975 * rr], w: rr, m: t ? 0 : 0.8, s: 1.8, c: t ? tuftC : [1, 1, 1], b: tW(s) });
    });
    [[0.2, 1.9], [0.5, 2.1], [0.8, 1.5], [1.0, 0.4]].forEach(([f, r]) => {
      const s = tl.len + f * tl.tuft, y = tl.base[0] + tDir.y * s, z = tl.base[1] + tDir.z * s, rr = r * tl.r;
      tailSt.push({ d: [y - 0.22 * rr, z + 0.975 * rr], v: [y + 0.22 * rr, z - 0.975 * rr], w: rr * 0.8, m: 0, c: tuftC, b: tW(Math.min(s, tSeg * 5)) });
    });
    B.tube(tailSt, { segs: 8, sub: 2, capB: 0.02 });
    // --- legs
    const hoofC = [0.13, 0.105, 0.09];
    const legTube = (D, front, side) => {
      const p = front ? 'f' : 'h', ys = D.ys;
      const bands = [0.26, 0.15, 0.09, 0.045, 0.02].map((b) => b * (ys[5] / (front ? 2.22 : 2.0)));
      const jy = [ys[5], ys[4], ys[3], ys[2], ys[1]], names = ['trunk', p + '_upL', p + '_loL', p + '_caL', p + '_paL', p + '_hoL'];
      const st = D.rows.map((r) => {
        const sv = jy.map((y, i) => G.sstep(y + bands[i], y - bands[i], r.y));
        const w = {}; let prev = 0;
        w[names[0]] = 1 - sv[0];
        for (let k = 1; k < 5; k++) w[names[k]] = Math.max(0, sv[k - 1] - sv[k]);
        w[names[5]] = sv[4];
        const hoof = r.cls === 'h';
        const low = G.sstep(ys[3] * 1.25, ys[2], r.y); // fade pattern toward the fetlock
        return { d: [r.y, r.zf], v: [r.y, r.zb], w: r.w, x: r.x, n: hoof ? 2.6 : 2, b: w, m: hoof ? 0 : 1 - 0.62 * low, s: 1 + 1.1 * low, c: hoof ? hoofC : [1, 1, 1] };
      });
      B.tube(st, { segs: 12, sub: 3, capB: 0, mirror: side < 0, cleft: 0.3 });
    };
    legTube(fore, true, 1); legTube(fore, true, -1); legTube(hind, false, 1); legTube(hind, false, -1);
    // --- head (built in head-local space: z = toward muzzle, y = dorsal)
    const sz = hd.sz, sy = hd.sy, sw = hd.sw;
    const muzzle = [0.13, 0.1, 0.085], face = [0.93, 0.86, 0.78];
    const hSt = [
      [-0.07, 0.04, -0.05, 0.04, 1, face], [-0.035, 0.10, -0.11, 0.085, 1, face], [0.05, 0.125, -0.15, 0.106, 0.9, face], [0.14, 0.135, -0.145, 0.116, 0.75, face],
      [0.24, 0.112, -0.125, 0.10, 0.55, face], [0.34, 0.085, -0.105, 0.08, 0.3, [0.7, 0.6, 0.5]], [0.44, 0.066, -0.09, 0.066, 0.1, [0.36, 0.29, 0.24]],
      [0.52, 0.064, -0.082, 0.067, 0, muzzle], [0.575, 0.052, -0.068, 0.06, 0, muzzle], [0.605, 0.026, -0.045, 0.04, 0, muzzle],
    ].map(([z, t, b, w, m, c]) => ({ d: [t * sy, z * sz], v: [b * sy, z * sz], w: w * sw, m, s: 1.7, c, n: 2.2, egg: z > 0.3 ? 0.05 : -0.12, b: z < 0 ? { head: 0.8, ['n' + nk.n]: 0.2 } : { head: 1 } }));
    B.tube(hSt, { segs: 14, sub: 3, capA: 0.02, capB: 0.015, xf: headXf });
    const mouth0 = new V3(0, -0.05 * sy, 0.59 * sz).applyMatrix4(headXf);
    // ossicones + ears
    const dark = [0.035, 0.028, 0.022];
    [1, -1].forEach((s) => {
      const L = hd.ossLen, R = hd.ossR;
      const oxf = headXf.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.05 * sw, 0.105 * sy, 0.035 * sz))
        .multiply(new THREE.Matrix4().makeRotationX(-0.42)).multiply(new THREE.Matrix4().makeRotationZ(-s * 0.16));
      const ost = [[-0.03, 1.25, 0.8, face], [L * 0.3, 1.0, 0.7, face], [L * 0.75, 0.95, 0.2, [0.5, 0.4, 0.3]], [L, 1.25, 0, dark], [L + R * 1.3, 1.0, 0, dark]]
        .map(([y, r, m, c]) => ({ d: [y, R * r], v: [y, -R * r], w: R * r, m, s: 2, c, b: { head: 1 } }));
      B.tube(ost, { segs: 8, sub: 2, capB: R * 0.5, xf: oxf });
      // ear: flat leaf along local +y
      const eL = hd.earLen, eW = hd.earW, en = s > 0 ? 'earL' : 'earR';
      const exf = new THREE.Matrix4().makeTranslation(s * 0.082 * sw, 0.065 * sy, -0.03 * sz);
      exf.premultiply(headXf);
      exf.multiply(new THREE.Matrix4().makeRotationY(s * 0.5)).multiply(new THREE.Matrix4().makeRotationZ(-s * 1.2)).multiply(new THREE.Matrix4().makeRotationY(s * 0.6));
      const outer = [0.82, 0.72, 0.6];
      const est = [[0, 0.3], [0.12, 0.55], [0.35, 0.95], [0.6, 1.0], [0.85, 0.6], [1.0, 0.12]]
        .map(([f, r], i) => ({ d: [f * eL, eW * r * 0.5], v: [f * eL, -eW * r * 0.5], w: 0.012 + 0.014 * r, m: 0, c: i < 1 ? face : outer, b: i === 0 ? { head: 0.6, [en]: 0.4 } : { [en]: 1 } }));
      B.tube(est, { segs: 8, sub: 2, capB: 0.005, xf: exf });
    });

    const geo = B.geometry();
    const mat = coatMaterial(S);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    const bones = defs.map((d) => { const b = new THREE.Bone(); b.name = d.name; return b; });
    defs.forEach((d, i) => {
      if (d.parent === null) { bones[i].position.copy(d.p); mesh.add(bones[i]); }
      else { const pi = index[d.parent]; bones[i].position.copy(d.p).sub(defs[pi].p); bones[pi].add(bones[i]); }
    });
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    // eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a0705, roughness: 0.08, metalness: 0.0 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x1c130d, roughness: 0.7 });
    [1, -1].forEach((s) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(hd.eyeR, 14, 10), eyeMat);
      e.position.copy(new V3(s * 0.098 * sw, 0.045 * sy, 0.15 * sz).applyMatrix4(headXf)).sub(headJ);
      e.scale.set(0.7, 1, 1.15);
      bones[index.head].add(e);
      // upper lid / lashes
      const lid = new THREE.Mesh(new THREE.SphereGeometry(hd.eyeR * 1.12, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.36), skinMat);
      lid.position.copy(e.position); lid.scale.set(0.8, 1, 1.2);
      lid.rotation.set(-hAng + 0.2, 0, -s * 0.35);
      bones[index.head].add(lid);
      // nostril
      const no = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), skinMat);
      no.position.copy(new V3(s * 0.034 * sw, 0.034 * sy, 0.56 * sz).applyMatrix4(headXf)).sub(headJ);
      no.scale.set(0.011 * sw, 0.007 * sw, 0.02 * sw); no.rotation.set(-hAng, s * 0.5, 0);
      bones[index.head].add(no);
    });

    // ================================================================== pose solver
    const M = { kind, mesh, bones, index, legs, spec: S, H0, S0, M0, mouth0 };
    M.zF = fore.G0.z; M.zH = hind.G0.z; M.xF = fore.x; M.xH = hind.x;
    M.standF = fore.J0.y - fore.F0.y; M.standH = hind.J0.y - hind.F0.y;
    M.neckRest = { e0: nAng, eh0: hAng, hr0: hAng - nAng, seg: nSeg, n: nk.n };
    const qT = (M.qT = new Q4()), trunkPos = (M.trunkPos = new V3());
    const wq = defs.map(() => new Q4());
    const t1 = new V3(), t2 = new V3(), t3 = new V3(), t4 = new V3(), t5 = new V3(), tq = new Q4(), tq2 = new Q4(), tq3 = new Q4();
    const qy = new Q4(), qx = new Q4(), qz = new Q4();
    const fwdT = new V3();

    function setTrunk(mx, my, mz, yaw, pitch, roll) {
      qy.setFromAxisAngle(Y_AXIS, yaw); qx.setFromAxisAngle(X_AXIS, -pitch); qz.setFromAxisAngle(Z_AXIS, roll);
      qT.copy(qy).multiply(qx).multiply(qz);
      trunkPos.copy(H0).sub(M0).applyQuaternion(qT); trunkPos.x += mx; trunkPos.y += my; trunkPos.z += mz;
      fwdT.set(0, 0, 1).applyQuaternion(qT);
    }
    const toWorld = (M.toWorld = (rest, out) => out.copy(rest).sub(H0).applyQuaternion(qT).add(trunkPos));
    const smin = (a, b, k) => { const m = Math.min(a, b); return m - Math.log(Math.exp(-k * (a - m)) + Math.exp(-k * (b - m))) / k; };

    const legState = legs.map(() => ({ F: new V3(), C: new V3(), qh: new Q4(), J: new V3() }));
    const dyJ = S0.y - H0.y, dzJ = S0.z - H0.z, LJ = Math.hypot(dyJ, dzJ), angJ = Math.atan2(dyJ, dzJ);

    // inp: {front:[x,z], rear:[x,z], lurch, roll, dropF, dropH, feet:[{pos,yaw,pitch,nrm,u,gy,flex,pf}]}  feet order FL FR HL HR
    M.solveBody = function (inp) {
      const fx = inp.front[0] - inp.rear[0], fz = inp.front[1] - inp.rear[1];
      const yaw = Math.atan2(fx, fz), fl = Math.hypot(fx, fz), ux = fx / fl, uz = fz / fl;
      const zc = (M.zF + M.zH) / 2;
      const off = M0.z - zc, lx = uz, lz = -ux; // left vector
      const mx = (inp.front[0] + inp.rear[0]) / 2 + ux * off + lx * (inp.lurch || 0);
      const mz = (inp.front[1] + inp.rear[1]) / 2 + uz * off + lz * (inp.lurch || 0);
      // hoof poses -> coronet / fetlock positions
      for (let i = 0; i < 4; i++) {
        const L = legs[i], f = inp.feet[i], s = legState[i];
        qy.setFromAxisAngle(Y_AXIS, f.yaw);
        tq.setFromUnitVectors(Y_AXIS, f.nrm);
        qx.setFromAxisAngle(X_AXIS, f.pitch);
        s.qh.copy(tq).multiply(qy).multiply(qx);
        s.C.copy(L.gC).applyQuaternion(s.qh).add(f.pos);
        qx.setFromAxisAngle(X_AXIS, f.pitch * 0.8 + (f.pf || 0));
        tq2.copy(qy).multiply(qx);
        s.F.copy(s.C).sub(t1.copy(L.pv0).applyQuaternion(tq2));
      }
      // girdle heights
      const nomF = (inp.feet[0].gy + inp.feet[1].gy) / 2 + legs[0].F0.y + M.standF - (inp.dropF || 0);
      const nomH = (inp.feet[2].gy + inp.feet[3].gy) / 2 + legs[2].F0.y + M.standH - (inp.dropH || 0);
      let yF = nomF, yH = nomH, pitch = 0;
      for (let it = 0; it < 5; it++) {
        pitch = Math.asin(G.clamp((yF - yH) / LJ, -0.9, 0.9)) - angJ + (inp.pitchAdd || 0) * 0;
        setTrunk(mx, (yF + yH) / 2, mz, yaw, pitch, inp.roll || 0);
        let aF = nomF, aH = nomH;
        for (let i = 0; i < 4; i++) {
          const L = legs[i], s = legState[i], f = inp.feet[i];
          toWorld(L.J0, s.J);
          const d2 = (s.J.x - s.F.x) ** 2 + (s.J.z - s.F.z) ** 2;
          let lim = s.F.y + Math.sqrt(Math.max(L.Rlim * L.Rlim - d2, 0.02));
          if (f.u >= 0) lim += 0.3 * Math.pow(Math.sin(Math.PI * f.u), 2);
          const allowed = (i < 2 ? yF : yH) + (lim - s.J.y);
          if (i < 2) aF = smin(aF, allowed, 40); else aH = smin(aH, allowed, 40);
        }
        yF = aF; yH = aH;
      }
      pitch = Math.asin(G.clamp((yF - yH) / LJ, -0.9, 0.9)) - angJ;
      setTrunk(mx, (yF + yH) / 2, mz, yaw, pitch, inp.roll || 0);
      M.pitch = pitch; M.yaw = yaw;
      const root = bones[0];
      root.position.copy(trunkPos); root.quaternion.copy(qT); wq[0].copy(qT);
      for (let i = 0; i < 4; i++) solveLeg(i, inp.feet[i]);
    };

    function basisQ2(d, a, out) { return basisQ(d, a, out); }
    function solveLeg(i, f) {
      const L = legs[i], s = legState[i];
      const J = toWorld(L.J0, s.J), F = s.F;
      const l = t1.copy(F).sub(J), ll = l.length();
      const ed = t2.copy(l).multiplyScalar(1 / ll);
      const a = t3.crossVectors(fwdT, ed);
      if (a.lengthSq() < 1e-6) a.set(1, 0, 0).applyQuaternion(qT); else a.normalize();
      const ef = t4.crossVectors(ed, a);
      // cannon: rigid-pendulum rule + scripted flexion about the hinge axis
      const c = t5.copy(ed).multiplyScalar(L.c0d).addScaledVector(ef, L.c0f);
      if (f.flex) c.applyAxisAngle(a, f.flex);
      const K = new V3().copy(F).sub(c);
      const maxD = (L.L1 + L.L2) * 0.9995;
      let D = K.distanceTo(J);
      for (let it = 0; it < 24 && D > maxD; it++) { // straighten toward the root joint if out of reach
        c.normalize().addScaledVector(ed, 0.12).normalize().multiplyScalar(L.Lc);
        K.copy(F).sub(c); D = K.distanceTo(J);
      }
      D = G.clamp(D, Math.abs(L.L1 - L.L2) + 1e-3, maxD);
      const u = new V3().copy(K).sub(J).normalize();
      const p = new V3().copy(ef).addScaledVector(u, -ef.dot(u)).normalize();
      const cosA = G.clamp((L.L1 * L.L1 + D * D - L.L2 * L.L2) / (2 * L.L1 * D), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
      const Mj = new V3().copy(J).addScaledVector(u, L.L1 * cosA).addScaledVector(p, L.L1 * sinA * L.bend);
      // if the root->knee distance was clamped, re-seat the knee so the chain stays exact below it
      const dirs = [t1.copy(Mj).sub(J).normalize().clone(), t1.copy(K).sub(Mj).normalize().clone(), t1.copy(F).sub(K).normalize().clone(), t1.copy(s.C).sub(F).normalize().clone()];
      const bn = L.bones;
      let parentQ = qT;
      for (let k = 0; k < 4; k++) {
        basisQ(dirs[k], a, tq).multiply(L.q0[k]);
        wq[bn[k]].copy(tq);
        bones[bn[k]].quaternion.copy(tq2.copy(parentQ).invert()).multiply(tq);
        parentQ = wq[bn[k]];
      }
      wq[bn[4]].copy(s.qh);
      bones[bn[4]].quaternion.copy(tq2.copy(parentQ).invert()).multiply(s.qh);
    }

    // ---------------------------------------------------------------- neck / head
    const NG = [0.45, 0.8, 1, 1, 1, 1, 1];
    const neckBase0 = defs[index.n1].p, mouthRel = mouth0.clone().sub(headJ); // rest offset (y,z)
    const headPos = (M.headPos = new V3()), qHead = (M.qHead = new Q4());
    function neckChain(d, c, hr, out) { // 2D forward kinematics in trunk sagittal plane: returns [fwd, up] of mouth relative to neck base
      let z = 0, y = 0, e = 0;
      for (let i = 0; i < nk.n; i++) { e = nAng + d * NG[i] + c * i; z += nSeg * Math.cos(e); y += nSeg * Math.sin(e); }
      const eh = e + hr, da = eh - hAng, ca = Math.cos(da), sa = Math.sin(da);
      out[0] = z + mouthRel.z * ca - mouthRel.y * sa; out[1] = y + mouthRel.z * sa + mouthRel.y * ca;
      return out;
    }
    // Solve neck deflection d and curvature c so the mouth reaches a world target (trunk pose must be solved already)
    M.neckIK = function (target, hr, cMax) {
      t1.copy(target).sub(trunkPos).applyQuaternion(tq.copy(qT).invert()).add(H0).sub(neckBase0);
      const yaw = Math.atan2(t1.x, t1.z), tf = Math.hypot(t1.x, t1.z), tu = t1.y;
      let d = Math.atan2(tu, tf) - nAng, c = -0.05;
      const r = [0, 0], r1 = [0, 0], r2 = [0, 0], h = 1e-4;
      for (let it = 0; it < 30; it++) {
        neckChain(d, c, hr, r);
        const ex = r[0] - tf, ey = r[1] - tu;
        if (Math.abs(ex) + Math.abs(ey) < 1e-5) break;
        neckChain(d + h, c, hr, r1); neckChain(d, c + h, hr, r2);
        const a11 = (r1[0] - r[0]) / h, a21 = (r1[1] - r[1]) / h, a12 = (r2[0] - r[0]) / h, a22 = (r2[1] - r[1]) / h;
        const det = a11 * a22 - a12 * a21;
        if (Math.abs(det) < 1e-9) break;
        let dd = -(a22 * ex - a12 * ey) / det, dc = -(-a21 * ex + a11 * ey) / det;
        const sc = Math.min(1, 0.35 / Math.max(Math.abs(dd), Math.abs(dc) * 3, 1e-9));
        d += dd * sc; c = G.clamp(c + dc * sc, -(cMax || 0.2), cMax || 0.2);
      }
      return { d, c, yaw };
    };
    // np: {d, c, yaw, hr, headYaw, headRoll}
    M.setNeck = function (np) {
      qy.setFromAxisAngle(Y_AXIS, np.yaw || 0);
      const qb = tq3.copy(qT).multiply(qy);
      let parentQ = qT, e = 0;
      toWorld(neckBase0, headPos);
      for (let i = 0; i < nk.n; i++) {
        e = nAng + np.d * NG[i] + np.c * i;
        qx.setFromAxisAngle(X_AXIS, -(e - nAng));
        const bidx = index['n' + (i + 1)];
        wq[bidx].copy(qb).multiply(qx);
        bones[bidx].quaternion.copy(tq2.copy(parentQ).invert()).multiply(wq[bidx]);
        headPos.add(t1.copy(nDir).multiplyScalar(nSeg).applyQuaternion(wq[bidx]));
        parentQ = wq[bidx];
      }
      const eh = e + np.hr;
      qy.setFromAxisAngle(Y_AXIS, (np.yaw || 0) + (np.headYaw || 0));
      qx.setFromAxisAngle(X_AXIS, -(eh - hAng)); qz.setFromAxisAngle(Z_AXIS, np.headRoll || 0);
      qHead.copy(qT).multiply(qy).multiply(qx).multiply(qz);
      bones[index.head].quaternion.copy(tq2.copy(parentQ).invert()).multiply(qHead);
    };
    M.mouthWorld = (out) => out.copy(mouthRel).applyQuaternion(qHead).add(headPos);
    const eul = new THREE.Euler();
    M.setEars = function (l, r) { // angles: fold back
      bones[index.earL].quaternion.setFromEuler(eul.set(0, l * 0.9, l * 0.5));
      bones[index.earR].quaternion.setFromEuler(eul.set(0, -r * 0.9, -r * 0.5));
    };
    M.setTail = function (swing, sway, curl) { // swing: fore-aft (x axis), sway: sideways (z axis)
      for (let i = 1; i <= 5; i++) {
        const k = i === 1 ? 1 : 0.55;
        bones[index['t' + i]].quaternion.setFromEuler(eul.set(swing[Math.min(i - 1, swing.length - 1)] * k + (i > 1 ? curl : 0), 0, sway[Math.min(i - 1, sway.length - 1)] * k));
      }
    };
    // debug / validation helpers
    M.hoofBone = (i) => bones[legs[i].bones[4]];
    M.legState = legState;
    M.probePoints = function () { // world-space sample points for clearance checks
      const pts = [];
      mesh.updateMatrixWorld(true);
      const add = (b) => pts.push(new V3().setFromMatrixPosition(b.matrixWorld));
      bones.forEach(add);
      S.trunk.forEach((s) => { pts.push(toWorld(new V3(0, (s.d[0] + s.v[0]) / 2, (s.d[1] + s.v[1]) / 2), new V3())); });
      return pts;
    };
    return M;
  };

  function basisQ(d, a, out) {
    const y = _by.copy(d).negate();
    const x = _bx.copy(a).addScaledVector(y, -a.dot(y)).normalize();
    const z = _bz.crossVectors(x, y);
    _bm.makeBasis(x, y, z);
    return out.setFromRotationMatrix(_bm);
  }
  const _bx = new V3(), _by = new V3(), _bz = new V3(), _bm = new THREE.Matrix4();
})();
