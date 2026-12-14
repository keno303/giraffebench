'use strict';
// Procedural giraffe: proportions (specs), skinned mesh generation and coat shader.
// Model space: +x forward, +y up, +z to the animal's right. Units: metres.
var Giraffe = (function () {
  const G = {};
  const DEG = Math.PI / 180;
  const NECK_N = 5;
  G.NECK_N = NECK_N;
  // bone indices
  const B = { trunk: 0, neck: 1, head: 6, earL: 7, earR: 8, tail: 9, FL: 13, FR: 16, HL: 19, HR: 23 };
  G.B = B; G.NB = 27;

  // ---------------- proportions ----------------
  // Sagittal sections: [dorsalX, dorsalY, ventralX, ventralY, halfWidth, lDorsal, lVentral, egg]
  G.ADULT = {
    name: 'adult',
    sh: [0.60, 2.10, 0.19], L1: 1.10, L2: 0.78,
    fFoot: { fb: 0.10, fh: 0.22, tl: 0.10, hl: 0.10, hw: 0.088, ch: 0.10 }, fTrack: 0.16,
    hip: [-0.62, 2.05, 0.20], stifle: [-0.38, 1.55], hock: [-0.88, 1.02], hFet: [-0.82, 0.24],
    hFoot: { fb: 0.095, fh: 0.24, tl: 0.095, hl: 0.095, hw: 0.082, ch: 0.10 }, hTrack: 0.15,
    jb: 0.075, bwTop: 0.32, dUp: 0.12, dDown: 0.085, scap: 0.15,
    neck: { j0: [0.80, 2.62], ang: 58 * DEG, len: 1.80 },
    trunk: [
      [-0.99, 2.10, -0.99, 1.90, 0.10, -3, -3, 0],
      [-0.90, 2.30, -0.92, 1.76, 0.22, -3, -3, 0.05],
      [-0.62, 2.43, -0.62, 1.72, 0.31, -3, -3, 0.12],
      [-0.28, 2.52, -0.28, 1.70, 0.365, -3, -3, 0.14],
      [0.08, 2.66, 0.08, 1.65, 0.385, -3, -3, 0.16],
      [0.36, 2.85, 0.38, 1.62, 0.365, -2, -2, 0.26],
      [0.52, 2.98, 0.56, 1.63, 0.34, -0.5, -0.95, 0.3],
      [0.61, 3.02, 0.80, 1.71, 0.315, -0.3, -0.68, 0.26],
      [0.69, 3.06, 1.00, 1.97, 0.285, -0.14, -0.45, 0.2],
      [0.76, 3.09, 1.13, 2.38, 0.25, 0.04, -0.16, 0.14],
      [0.83, 3.13, 1.25, 2.87, 0.21, 0.32, 0.4, 0.08],
      [1.129, 3.476, 1.425, 3.29, 0.158, 0.9, 0.9, 0.04],
      [1.401, 3.836, 1.630, 3.693, 0.125, 1.35, 1.35, 0],
      [1.641, 4.204, 1.827, 4.088, 0.105, 1.8, 1.8, 0]
    ],
    maneFrom: 6, maneH: 0.05, maneW: 0.022,
    // front leg sections top->down: [y, frontX, backX, halfWidth]
    fLeg: [
      [2.55, 0.83, 0.36, 0.04], [2.30, 0.86, 0.34, 0.13], [2.05, 0.84, 0.36, 0.145], [1.80, 0.76, 0.40, 0.125],
      [1.62, 0.71, 0.47, 0.10], [1.40, 0.685, 0.51, 0.082], [1.18, 0.67, 0.535, 0.07], [1.06, 0.685, 0.53, 0.078],
      [0.98, 0.69, 0.53, 0.08], [0.90, 0.67, 0.54, 0.068], [0.75, 0.648, 0.55, 0.052], [0.45, 0.645, 0.552, 0.05],
      [0.30, 0.655, 0.545, 0.058], [0.22, 0.668, 0.53, 0.066], [0.15, 0.70, 0.56, 0.058], [0.10, 0.745, 0.585, 0.068]
    ],
    // hind leg sections: [frontX, frontY, backX, backY, halfWidth]
    hLeg: [
      [-0.38, 2.31, -0.88, 2.29, 0.05], [-0.30, 2.17, -0.96, 2.15, 0.145], [-0.27, 1.95, -0.99, 1.93, 0.155],
      [-0.29, 1.72, -0.95, 1.72, 0.135], [-0.36, 1.56, -0.90, 1.52, 0.105], [-0.50, 1.38, -0.90, 1.33, 0.08],
      [-0.65, 1.20, -0.92, 1.17, 0.062], [-0.76, 1.06, -0.965, 1.085, 0.058], [-0.78, 0.98, -0.93, 0.96, 0.056],
      [-0.775, 0.80, -0.885, 0.80, 0.047], [-0.765, 0.45, -0.87, 0.45, 0.046], [-0.755, 0.30, -0.875, 0.30, 0.055],
      [-0.75, 0.24, -0.89, 0.23, 0.064], [-0.72, 0.15, -0.86, 0.15, 0.056], [-0.675, 0.10, -0.835, 0.10, 0.066]
    ],
    head: {
      ang: -25 * DEG, j: [0.03, -0.035],
      secs: [[-0.06, 0.07, -0.06, 0.06], [0.0, 0.115, -0.12, 0.095], [0.08, 0.135, -0.16, 0.11], [0.18, 0.135, -0.15, 0.115],
        [0.30, 0.105, -0.125, 0.09], [0.42, 0.075, -0.105, 0.07], [0.52, 0.056, -0.09, 0.066], [0.60, 0.042, -0.075, 0.06], [0.645, 0.012, -0.045, 0.036]],
      len: 0.645, mouth: [0.615, -0.055], eye: [0.215, 0.052, 0.107, 0.03],
      ossi: { u: 0.105, v: 0.115, z: 0.055, len: 0.17, r: 0.023, back: 0.35, tuft: 0.28 },
      ear: { u: 0.035, v: 0.07, z: 0.092, len: 0.21, w: 0.05 },
      nostril: [0.585, 0.032, 0.028, 0.016]
    },
    tail: { base: [-0.955, 2.2], len: 0.95, tuft: 0.4, r: 0.034 },
    capR: { trunk: 0.5, neck: 0.3, leg: 0.12, head: 0.2 },
    stride: 2.15, duty: 0.68, lag: 0.1, lift: 0.2,
    coat: { ground: 0xd9c392, belly: 0xe3d4b0, leg: 0xdccba4, face: 0xc9ad7e, muzzle: 0x5a4636, mane: 0x5e3619, patch: 0x5f3417,
      scale: 3.6, line: 0.055, jag: 0.1, seed: [3.7, 9.1, 1.3], legFade: [0.35, 1.15] }
  };

  G.CALF = {
    name: 'calf',
    sh: [0.36, 1.36, 0.105], L1: 0.70, L2: 0.52,
    fFoot: { fb: 0.065, fh: 0.14, tl: 0.06, hl: 0.06, hw: 0.054, ch: 0.065 }, fTrack: 0.105,
    hip: [-0.37, 1.34, 0.11], stifle: [-0.215, 1.02], hock: [-0.535, 0.67], hFet: [-0.50, 0.155],
    hFoot: { fb: 0.06, fh: 0.155, tl: 0.06, hl: 0.06, hw: 0.05, ch: 0.065 }, hTrack: 0.10,
    jb: 0.045, bwTop: 0.2, dUp: 0.085, dDown: 0.07, scap: 0.1,
    neck: { j0: [0.46, 1.60], ang: 62 * DEG, len: 0.80 },
    trunk: [
      [-0.585, 1.40, -0.585, 1.27, 0.05, -3, -3, 0],
      [-0.53, 1.52, -0.54, 1.17, 0.115, -3, -3, 0.05],
      [-0.37, 1.60, -0.37, 1.15, 0.165, -3, -3, 0.1],
      [-0.17, 1.64, -0.17, 1.15, 0.19, -3, -3, 0.12],
      [0.05, 1.70, 0.05, 1.12, 0.20, -3, -3, 0.14],
      [0.22, 1.77, 0.24, 1.10, 0.19, -2, -2, 0.2],
      [0.31, 1.81, 0.38, 1.12, 0.175, -0.22, -0.42, 0.22],
      [0.36, 1.82, 0.52, 1.24, 0.155, -0.13, -0.29, 0.18],
      [0.40, 1.83, 0.61, 1.45, 0.13, -0.04, -0.11, 0.12],
      [0.435, 1.840, 0.673, 1.714, 0.105, 0.14, 0.18, 0.06],
      [0.560, 2.000, 0.736, 1.906, 0.082, 0.4, 0.4, 0],
      [0.669, 2.168, 0.813, 2.092, 0.07, 0.6, 0.6, 0],
      [0.771, 2.340, 0.899, 2.272, 0.064, 0.8, 0.8, 0]
    ],
    maneFrom: 6, maneH: 0.036, maneW: 0.016,
    fLeg: [
      [1.66, 0.50, 0.22, 0.03], [1.50, 0.52, 0.21, 0.075], [1.34, 0.505, 0.22, 0.085], [1.20, 0.46, 0.245, 0.075],
      [1.08, 0.43, 0.285, 0.058], [0.94, 0.415, 0.305, 0.048], [0.80, 0.405, 0.315, 0.042], [0.71, 0.42, 0.31, 0.05],
      [0.655, 0.425, 0.31, 0.052], [0.60, 0.41, 0.318, 0.044], [0.50, 0.392, 0.326, 0.033], [0.30, 0.39, 0.328, 0.032],
      [0.20, 0.398, 0.322, 0.038], [0.14, 0.406, 0.312, 0.044], [0.095, 0.425, 0.33, 0.038], [0.065, 0.452, 0.345, 0.043]
    ],
    hLeg: [
      [-0.21, 1.53, -0.54, 1.51, 0.03], [-0.165, 1.43, -0.585, 1.41, 0.088], [-0.15, 1.28, -0.60, 1.27, 0.095],
      [-0.16, 1.13, -0.575, 1.13, 0.082], [-0.205, 1.02, -0.545, 1.00, 0.064], [-0.30, 0.90, -0.55, 0.87, 0.05],
      [-0.40, 0.79, -0.565, 0.77, 0.04], [-0.465, 0.705, -0.595, 0.72, 0.04], [-0.475, 0.645, -0.57, 0.635, 0.038],
      [-0.47, 0.53, -0.54, 0.53, 0.031], [-0.463, 0.30, -0.53, 0.30, 0.03], [-0.458, 0.20, -0.538, 0.20, 0.036],
      [-0.455, 0.155, -0.548, 0.15, 0.042], [-0.435, 0.095, -0.53, 0.095, 0.037], [-0.408, 0.065, -0.515, 0.065, 0.042]
    ],
    head: {
      ang: -20 * DEG, j: [0.02, -0.025],
      secs: [[-0.04, 0.045, -0.04, 0.04], [0.0, 0.085, -0.085, 0.07], [0.06, 0.10, -0.11, 0.08], [0.13, 0.098, -0.10, 0.083],
        [0.20, 0.075, -0.085, 0.064], [0.27, 0.055, -0.072, 0.052], [0.32, 0.042, -0.064, 0.047], [0.355, 0.03, -0.055, 0.043], [0.38, 0.008, -0.035, 0.026]],
      len: 0.38, mouth: [0.362, -0.04], eye: [0.135, 0.038, 0.076, 0.023],
      ossi: { u: 0.068, v: 0.085, z: 0.04, len: 0.07, r: 0.016, back: 0.4, tuft: 0.6 },
      ear: { u: 0.02, v: 0.05, z: 0.066, len: 0.155, w: 0.04 },
      nostril: [0.345, 0.022, 0.02, 0.011]
    },
    tail: { base: [-0.555, 1.47], len: 0.5, tuft: 0.22, r: 0.02 },
    capR: { trunk: 0.27, neck: 0.16, leg: 0.08, head: 0.13 },
    stride: 1.45, duty: 0.66, lag: 0.08, lift: 0.14,
    coat: { ground: 0xe2d1a8, belly: 0xe9dcc0, leg: 0xe4d6b6, face: 0xd4bb90, muzzle: 0x645041, mane: 0x6e4526, patch: 0x80522b,
      scale: 7.0, line: 0.07, jag: 0.17, seed: [41.3, 17.9, 26.4], legFade: [0.22, 0.75] }
  };

  // ---------------- rest skeleton ----------------
  G.rig = function (S) {
    const R = { S };
    const na = S.neck.ang, seg = S.neck.len / NECK_N;
    R.neckDir = [Math.cos(na), Math.sin(na)];
    R.neckSeg = seg;
    R.neckJ = [];
    for (let i = 0; i <= NECK_N; i++) R.neckJ.push([S.neck.j0[0] + R.neckDir[0] * seg * i, S.neck.j0[1] + R.neckDir[1] * seg * i]);
    R.headJ = R.neckJ[NECK_N];
    const ha = S.head.ang;
    R.hd = [Math.cos(ha), Math.sin(ha)]; R.he = [-Math.sin(ha), Math.cos(ha)];
    R.headPt = (u, v) => [R.headJ[0] + (u - S.head.j[0]) * R.hd[0] + (v - S.head.j[1]) * R.he[0], R.headJ[1] + (u - S.head.j[0]) * R.hd[1] + (v - S.head.j[1]) * R.he[1]];
    R.mouth = R.headPt(S.head.mouth[0], S.head.mouth[1]);
    R.fFet = [S.sh[0], S.sh[1] - S.L1 - S.L2];
    R.carpus = [S.sh[0], S.sh[1] - S.L1];
    R.fSole = [R.fFet[0] + S.fFoot.fb, 0];
    R.hSole = [S.hFet[0] + S.hFoot.fb, 0];
    const fem = [S.stifle[0] - S.hip[0], S.stifle[1] - S.hip[1]], tib = [S.hock[0] - S.stifle[0], S.hock[1] - S.stifle[1]], can = [S.hFet[0] - S.hock[0], S.hFet[1] - S.hock[1]];
    R.fem = fem; R.tib = tib; R.can = can;
    R.A0 = [fem[0] + can[0], fem[1] + can[1]];
    R.lenA = Math.hypot(R.A0[0], R.A0[1]); R.lenT = Math.hypot(tib[0], tib[1]);
    R.midX = (S.sh[0] + S.hip[0]) / 2; R.midY = (S.sh[1] + S.hip[1]) / 2;
    const tl = S.tail, tseg = (tl.len + tl.tuft) / 4, td = [-0.2 / Math.hypot(0.2, 0.98), -0.98 / Math.hypot(0.2, 0.98)];
    R.tailDir = td; R.tailSeg = tseg; R.tailJ = [];
    for (let i = 0; i <= 4; i++) R.tailJ.push([tl.base[0] + td[0] * tseg * i, tl.base[1] + td[1] * tseg * i]);
    const e = S.head.ear, eb = R.headPt(e.u, e.v);
    R.earBase = [eb[0], eb[1], e.z];
    // rest frames: 12 numbers per bone (origin, x axis, y axis, z axis)
    const F = new Float64Array(G.NB * 12);
    const setI = (b, x, y, z) => { F.set([x, y, z, 1, 0, 0, 0, 1, 0, 0, 0, 1], b * 12); };
    const setDir = (b, ax, ay, az, bx, by) => {
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), yx = dx / l, yy = dy / l;
      F.set([ax, ay, az, yy, -yx, 0, yx, yy, 0, 0, 0, 1], b * 12); // x = y cross z
    };
    setI(B.trunk, 0, 0, 0);
    for (let i = 0; i < NECK_N; i++) setI(B.neck + i, R.neckJ[i][0], R.neckJ[i][1], 0);
    setI(B.head, R.headJ[0], R.headJ[1], 0);
    setI(B.earL, eb[0], eb[1], -e.z); setI(B.earR, eb[0], eb[1], e.z);
    for (let i = 0; i < 4; i++) setI(B.tail + i, R.tailJ[i][0], R.tailJ[i][1], 0);
    for (const [b, sd] of [[B.FL, -1], [B.FR, 1]]) {
      const z = sd * S.sh[2];
      setDir(b, S.sh[0], S.sh[1], z, R.carpus[0], R.carpus[1]);
      setDir(b + 1, R.carpus[0], R.carpus[1], z, R.fFet[0], R.fFet[1]);
      setI(b + 2, R.fFet[0], R.fFet[1], z);
    }
    for (const [b, sd] of [[B.HL, -1], [B.HR, 1]]) {
      const z = sd * S.hip[2];
      setDir(b, S.hip[0], S.hip[1], z, S.stifle[0], S.stifle[1]);
      setDir(b + 1, S.stifle[0], S.stifle[1], z, S.hock[0], S.hock[1]);
      setDir(b + 2, S.hock[0], S.hock[1], z, S.hFet[0], S.hFet[1]);
      setI(b + 3, S.hFet[0], S.hFet[1], z);
    }
    R.rest = F;
    return R;
  };

  // ---------------- skin accumulation ----------------
  class Skin {
    constructor() { this.pos = []; this.idx = []; this.si = []; this.sw = []; this.col = []; this.coat = []; }
    vert(x, y, z, o) {
      this.pos.push(x, y, z);
      const w = o.w; let tot = 0;
      for (let i = 1; i < w.length; i += 2) tot += w[i];
      for (let i = 0; i < 4; i++) { this.si.push(i * 2 < w.length ? w[i * 2] : 0); this.sw.push(i * 2 < w.length ? w[i * 2 + 1] / tot : 0); }
      this.col.push(o.col[0], o.col[1], o.col[2]);
      this.coat.push(o.spot, o.ps);
      return this.pos.length / 3 - 1;
    }
    geometry(scale, seed) {
      const g = new THREE.BufferGeometry(), n = this.pos.length / 3, pat = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const k = scale * this.coat[i * 2 + 1];
        pat[i * 3] = this.pos[i * 3] * k + seed[0]; pat[i * 3 + 1] = this.pos[i * 3 + 1] * k + seed[1]; pat[i * 3 + 2] = this.pos[i * 3 + 2] * k + seed[2];
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.setAttribute('aCoat', new THREE.Float32BufferAttribute(this.coat, 2));
      g.setAttribute('aPat', new THREE.BufferAttribute(pat, 3));
      g.setIndex(this.idx);
      g.computeVertexNormals();
      return g;
    }
  }
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  // key: [cx,cy,cz, Hx,Hy,Hz, Wx,Wy,Wz, egg, ...extra]
  function tube(skin, keys, opt, attr) {
    const sub = opt.sub || 4, n = opt.n || 16, nk = keys.length, nf = keys[0].length;
    const rings = [];
    for (let k = 0; k < nk - 1; k++) {
      const k0 = keys[Math.max(k - 1, 0)], k1 = keys[k], k2 = keys[k + 1], k3 = keys[Math.min(k + 2, nk - 1)];
      for (let s = 0; s < sub; s++) {
        const t = s / sub, r = new Float64Array(nf + 1);
        for (let f = 0; f < nf; f++) r[f] = f >= 10 && opt.linearExtra ? k1[f] + (k2[f] - k1[f]) * t : cr(k0[f], k1[f], k2[f], k3[f], t);
        r[nf] = k + t; rings.push(r);
      }
    }
    { const r = new Float64Array(nf + 1); r.set(keys[nk - 1]); r[nf] = nk - 1; rings.push(r); }
    // caps: extra shrinking rings
    const capRing = (r, dirSign, other, len) => {
      let tx = r[0] - other[0], ty = r[1] - other[1], tz = r[2] - other[2];
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const out = [];
      for (const a of [35 * DEG, 65 * DEG]) {
        const q = new Float64Array(r), c = Math.cos(a), s = Math.sin(a) * len;
        q[0] += tx * s; q[1] += ty * s; q[2] += tz * s;
        for (let f = 3; f < 9; f++) q[f] *= c;
        out.push(q);
      }
      const pole = new Float64Array(r);
      pole[0] += tx * len; pole[1] += ty * len; pole[2] += tz * len;
      return { out, pole };
    };
    const hl = (r) => Math.min(Math.hypot(r[3], r[4], r[5]), Math.hypot(r[6], r[7], r[8]));
    const c0 = opt.cap0 === undefined ? 0.6 : opt.cap0, c1 = opt.cap1 === undefined ? 0.6 : opt.cap1;
    const first = rings[0], last = rings[rings.length - 1];
    const capA = capRing(first, -1, rings[1], hl(first) * c0), capB = capRing(last, 1, rings[rings.length - 2], hl(last) * c1);
    const all = [capA.out[1], capA.out[0], ...rings, capB.out[0], capB.out[1]];
    // winding sign
    const r0 = rings[0], r1 = rings[1];
    const tx = r1[0] - r0[0], ty = r1[1] - r0[1], tz = r1[2] - r0[2];
    const cx = r0[4] * r0[8] - r0[5] * r0[7], cy = r0[5] * r0[6] - r0[3] * r0[8], cz = r0[3] * r0[7] - r0[4] * r0[6];
    const flip = cx * tx + cy * ty + cz * tz < 0;
    const o = { w: null, col: null, spot: 0, ps: 1 }, info = { c: 0, s: 0, k: 0, f: null };
    const q = opt.sq || 1;
    const sh = (v) => (q === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), q));
    const base = [];
    for (const r of all) {
      const b0 = skin.pos.length / 3; base.push(b0);
      for (let j = 0; j < n; j++) {
        const th = j / n * Math.PI * 2, c = sh(Math.cos(th)), s = sh(Math.sin(th)), wv = s * (1 - r[9] * c);
        const x = r[0] + c * r[3] + wv * r[6], y = r[1] + c * r[4] + wv * r[7], z = r[2] + c * r[5] + wv * r[8];
        info.c = c; info.s = s; info.k = r[nf]; info.f = r;
        attr(x, y, z, info, o);
        skin.vert(x, y, z, o);
      }
    }
    const quad = (a, b, c, d) => { if (flip) skin.idx.push(a, c, b, b, c, d); else skin.idx.push(a, b, c, b, d, c); };
    for (let i = 0; i < all.length - 1; i++) for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      quad(base[i] + j, base[i] + j2, base[i + 1] + j, base[i + 1] + j2);
    }
    // poles
    const poleV = (p, r) => { info.c = 0; info.s = 0; info.k = r[nf]; info.f = r; attr(p[0], p[1], p[2], info, o); return skin.vert(p[0], p[1], p[2], o); };
    const pa = poleV(capA.pole, first), pb = poleV(capB.pole, last), bl = base[base.length - 1];
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      if (flip) { skin.idx.push(pa, base[0] + j, base[0] + j2); skin.idx.push(pb, bl + j2, bl + j); }
      else { skin.idx.push(pa, base[0] + j2, base[0] + j); skin.idx.push(pb, bl + j, bl + j2); }
    }
  }
  // sagittal key: a = dorsal/front point, b = opposite point
  const sag = (ax, ay, bx, by, hw, z, egg, extra) => [(ax + bx) / 2, (ay + by) / 2, z, (ax - bx) / 2, (ay - by) / 2, 0, 0, 0, hw, egg || 0].concat(extra || []);

  function addGeo(skin, g, m, o) {
    const base = skin.pos.length / 3, p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); skin.vert(v.x, v.y, v.z, o); }
    const ix = g.index;
    for (let i = 0; i < ix.count; i++) skin.idx.push(base + ix.getX(i));
  }

  // ---------------- build ----------------
  G.build = function (S) {
    const R = G.rig(S);
    const coat = new Skin(), dark = new Skin();
    const C = {};
    for (const k of ['ground', 'belly', 'leg', 'face', 'muzzle', 'mane']) { const c = new THREE.Color(S.coat[k]); C[k] = [c.r, c.g, c.b]; }
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const blackish = [0.012, 0.009, 0.007], hoofC = [0.05, 0.04, 0.032];
    const seg = R.neckSeg, nl = S.neck.len;

    const neckW = (l) => {
      const cT = -0.6 * seg;
      if (l <= cT) return [B.trunk, 1];
      const top = (NECK_N - 0.5) * seg;
      if (l >= top) return [B.neck + NECK_N - 1, 1];
      let k = Math.floor(l / seg - 0.5), c0, c1, b0, b1;
      if (l < 0.5 * seg) { c0 = cT; c1 = 0.5 * seg; b0 = B.trunk; b1 = B.neck; }
      else { c0 = (k + 0.5) * seg; c1 = c0 + seg; b0 = B.neck + k; b1 = b0 + 1; }
      let t = (l - c0) / (c1 - c0); t = t * t * (3 - 2 * t);
      return [b0, 1 - t, b1, t];
    };

    // trunk + neck
    const tk = S.trunk.map((s) => sag(s[0], s[1], s[2], s[3], s[4], 0, s[7], [s[5], s[6]]));
    tube(coat, tk, { sub: 5, n: 22, cap0: 0.8, cap1: 0.3 }, (x, y, z, inf, o) => {
      const f = inf.f, l = U.lerp(f[11], f[10], (inf.c + 1) / 2);
      o.w = neckW(l);
      const under = l < -0.1 ? U.sstep(-0.45, -0.95, inf.c) : 0;
      o.col = mix(C.ground, C.belly, under);
      o.spot = 1 - 0.8 * under;
      o.ps = 1 + 0.4 * U.clamp(l / nl, 0, 1);
    });
    // mane
    {
      const mk = [];
      for (let i = S.maneFrom; i < S.trunk.length; i++) {
        const s = S.trunk[i]; let nx = s[0] - s[2], ny = s[1] - s[3]; const ln = Math.hypot(nx, ny); nx /= ln; ny /= ln;
        const h = S.maneH * (i === S.maneFrom ? 0.25 : i === S.maneFrom + 1 ? 0.7 : 1);
        const cx = s[0] + nx * h * 0.55, cy = s[1] + ny * h * 0.55;
        mk.push([cx, cy, 0, nx * h, ny * h, 0, 0, 0, S.maneW, 0.5, s[5]]);
      }
      tube(coat, mk, { sub: 4, n: 8, cap0: 1.5, cap1: 1.2 }, (x, y, z, inf, o) => {
        o.w = neckW(inf.f[10]); o.col = mix(C.mane, C.ground, U.sstep(-0.2, -1, inf.c) * 0.6); o.spot = 0; o.ps = 1;
      });
    }
    // head
    const H = S.head, hw1 = [B.head, 1];
    {
      const hk = H.secs.map((s) => { const a = R.headPt(s[0], s[1]), b = R.headPt(s[0], s[2]); return sag(a[0], a[1], b[0], b[1], s[3], 0, 0.12, [s[0] / H.len]); });
      tube(coat, hk, { sub: 4, n: 18, cap0: 0.8, cap1: 0.9, sq: 0.9 }, (x, y, z, inf, o) => {
        const u = inf.f[10];
        o.w = hw1;
        const mz = U.sstep(0.62, 0.9, u);
        let c = mix(C.face, C.muzzle, mz);
        c = mix(c, C.belly, U.sstep(-0.3, -0.9, inf.c) * (1 - mz) * 0.6);
        o.col = c;
        o.spot = 0.75 * U.sstep(0.6, 0.38, u) * U.sstep(0.75, 0.3, inf.c);
        o.ps = 2.1;
      });
    }
    const hp3 = (u, v, z) => { const p = R.headPt(u, v); return new THREE.Vector3(p[0], p[1], z); };
    const hdV = new THREE.Vector3(R.hd[0], R.hd[1], 0), heV = new THREE.Vector3(R.he[0], R.he[1], 0), zV = new THREE.Vector3(0, 0, 1);
    // generic tube along a 3D axis
    const axisKeys = (base, dir, wideAxis, list) => {
      const h1 = wideAxis.clone().addScaledVector(dir, -wideAxis.dot(dir)).normalize(), h2 = dir.clone().cross(h1);
      return list.map(([t, a, b, e]) => {
        const c = base.clone().addScaledVector(dir, t);
        return [c.x, c.y, c.z, h1.x * a, h1.y * a, h1.z * a, h2.x * b, h2.y * b, h2.z * b, 0, e === undefined ? t : e];
      });
    };
    for (const sd of [-1, 1]) {
      // ossicones
      const os = H.ossi, dir = heV.clone().multiplyScalar(Math.cos(os.back)).addScaledVector(hdV, -Math.sin(os.back)).addScaledVector(zV, sd * 0.16).normalize();
      const L = os.len, r = os.r;
      const ok = axisKeys(hp3(os.u, os.v - 0.03, sd * os.z), dir, hdV, [[0, r * 1.5, r * 1.5, 0], [L * 0.3, r * 1.05, r * 1.05, 0.3], [L * 0.7, r, r, 0.7], [L * 0.9, r * 1.25, r * 1.25, 0.9], [L, r * 1.1, r * 1.1, 1]]);
      tube(coat, ok, { sub: 3, n: 10, cap0: 0.1, cap1: 0.9 }, (x, y, z, inf, o) => {
        o.w = hw1; o.col = mix(C.face, blackish, U.sstep(1 - os.tuft - 0.1, 1 - os.tuft + 0.12, inf.f[10])); o.spot = 0; o.ps = 1;
      });
      // ears
      const e = H.ear, ed = zV.clone().multiplyScalar(sd * 0.82).addScaledVector(heV, 0.3).addScaledVector(hdV, -0.45).normalize();
      const wide = heV.clone().addScaledVector(hdV, 0.5).normalize();
      const ek = axisKeys(hp3(e.u, e.v, sd * e.z), ed, wide, [[0, e.w * 0.45, e.w * 0.4, 0], [e.len * 0.25, e.w * 0.85, e.w * 0.3, 0.25], [e.len * 0.55, e.w, e.w * 0.22, 0.55], [e.len * 0.85, e.w * 0.6, e.w * 0.14, 0.85], [e.len, e.w * 0.2, e.w * 0.08, 1]]);
      const eb = sd < 0 ? B.earL : B.earR;
      tube(coat, ek, { sub: 3, n: 10, cap0: 0.2, cap1: 1 }, (x, y, z, inf, o) => {
        const t = inf.f[10];
        o.w = t < 0.3 ? [eb, 0.5 + t / 0.6, B.head, 0.5 - t / 0.6] : [eb, 1];
        o.col = mix(C.face, C.belly, 0.4); o.spot = 0; o.ps = 1;
      });
      // eyes + nostrils
      const M = new THREE.Matrix4(), ey = H.eye;
      const basis = new THREE.Matrix4().makeBasis(hdV, heV, zV);
      M.copy(basis).scale(new THREE.Vector3(ey[3], ey[3], ey[3] * 0.8)).setPosition(hp3(ey[0], ey[1], sd * ey[2]));
      addGeo(dark, new THREE.SphereGeometry(1, 14, 10), M, { w: hw1, col: [0.006, 0.004, 0.003], spot: 0, ps: 1 });
      // brow ridge
      M.copy(basis).scale(new THREE.Vector3(ey[3] * 1.9, ey[3] * 0.9, ey[3] * 0.9)).setPosition(hp3(ey[0] - ey[3] * 0.1, ey[1] + ey[3] * 0.95, sd * (ey[2] - ey[3] * 0.25)));
      addGeo(coat, new THREE.SphereGeometry(1, 10, 8), M, { w: hw1, col: mix(C.face, C.muzzle, 0.25), spot: 0, ps: 1 });
      const ns = H.nostril;
      M.copy(basis).scale(new THREE.Vector3(ns[3], ns[3] * 0.45, ns[3] * 0.6)).setPosition(hp3(ns[0], ns[1], sd * ns[2]));
      addGeo(coat, new THREE.SphereGeometry(1, 8, 6), M, { w: hw1, col: mix(C.muzzle, blackish, 0.8), spot: 0, ps: 1 });
    }
    // tail
    {
      const tl = S.tail, td = new THREE.Vector3(R.tailDir[0], R.tailDir[1], 0), L = tl.len, r = tl.r, Tt = tl.tuft;
      const tk2 = axisKeys(new THREE.Vector3(tl.base[0] - td.x * 0.06, tl.base[1] - td.y * 0.06, 0), td, new THREE.Vector3(1, 0, 0),
        [[0, r * 1.4, r * 1.4], [L * 0.25, r, r], [L * 0.7, r * 0.7, r * 0.7], [L + 0.06, r * 0.65, r * 0.65], [L + 0.06 + Tt * 0.25, r * 1.5, r * 1.5], [L + 0.06 + Tt * 0.6, r * 1.6, r * 1.6], [L + 0.06 + Tt, r * 0.5, r * 0.5]]);
      tube(coat, tk2, { sub: 4, n: 8, cap0: 0.3, cap1: 1.5 }, (x, y, z, inf, o) => {
        const d = Math.max(0, inf.f[10] - 0.06), f = d / R.tailSeg, k = Math.min(3, Math.floor(f)), t = f - k;
        o.w = k < 3 && t > 0.7 ? [B.tail + k, 1 - (t - 0.7) / 0.6, B.tail + k + 1, (t - 0.7) / 0.6] : k > 0 && t < 0.3 ? [B.tail + k, 0.5 + t / 0.6, B.tail + k - 1, 0.5 - t / 0.6] : [B.tail + k, 1];
        if (d < 0.05) o.w = [B.trunk, 1 - d / 0.1, B.tail, d / 0.1];
        o.col = mix(C.ground, blackish, U.sstep(L - 0.05, L + 0.1, d)); o.spot = 0.8 * U.sstep(L * 0.9, L * 0.5, d); o.ps = 2.6;
      });
    }
    // legs
    const chainW = (px, py, chain, bwTop, bw) => {
      let best = 0, bd = 1e9, bt = 0, braw = 0;
      for (let k = 0; k < chain.length; k++) {
        const c = chain[k], dx = c[3] - c[1], dy = c[4] - c[2], l2 = dx * dx + dy * dy;
        const raw = ((px - c[1]) * dx + (py - c[2]) * dy) / l2, t = U.clamp(raw, 0, 1);
        const d = Math.hypot(px - c[1] - dx * t, py - c[2] - dy * t);
        if (d < bd - 1e-9) { bd = d; best = k; bt = t; braw = raw; }
      }
      const c = chain[best], len = Math.hypot(c[3] - c[1], c[4] - c[2]), ds = bt * len, de = (1 - bt) * len;
      let wp = 0, wn = 0;
      const out = [];
      if (best === 0) wp = braw < 0 ? 0.5 + 0.5 * Math.min(1, -braw * len / bwTop) : Math.max(0, 0.5 - 0.5 * ds / bwTop);
      else { const b = best === chain.length - 1 ? bw * 0.6 : bw; if (ds < b) wp = 0.5 - 0.5 * ds / b; }
      if (best < chain.length - 1) { const b = best === chain.length - 2 ? bw * 0.6 : bw; if (de < b) wn = 0.5 - 0.5 * de / b; }
      out.push(c[0], 1 - wp - wn);
      if (wp > 0) out.push(best === 0 ? B.trunk : chain[best - 1][0], wp);
      if (wn > 0) out.push(chain[best + 1][0], wn);
      return out;
    };
    const lf = S.coat.legFade;
    const legAttr = (chain, topY, kneeY) => (x, y, z, inf, o) => {
      o.w = chainW(x, y, chain, S.bwTop, S.jb);
      const low = U.sstep(lf[1], lf[0], y);
      o.col = mix(C.ground, C.leg, low);
      o.spot = 1 - 0.9 * low;
      o.ps = 1.1 + 1.5 * U.sstep(topY, kneeY, y);
    };
    const hoof = (zc, foot, toeX, heelX, topF, topB, topHw, bone) => {
      for (const s of [-1, 1]) {
        const k = [sag(topF, foot.ch * 1.15, topB, foot.ch * 1.15, topHw * 0.52, zc + s * topHw * 0.42, 0),
          sag(topF + (toeX - topF) * 0.5, foot.ch * 0.55, topB + (heelX - topB) * 0.5, foot.ch * 0.55, (topHw + foot.hw) * 0.26, zc + s * (topHw + foot.hw) * 0.225, 0),
          sag(toeX, 0, heelX, 0, foot.hw * 0.5, zc + s * foot.hw * 0.48, 0)];
        tube(dark, k, { sub: 2, n: 10, cap0: 0.05, cap1: 0.02, sq: 0.8 }, (x, y, z, inf, o) => { o.w = [bone, 1]; o.col = hoofC; o.spot = 0; o.ps = 1; });
      }
    };
    for (const [b, sd] of [[B.FL, -1], [B.FR, 1]]) {
      const z = sd * S.sh[2];
      const chain = [[b, S.sh[0], S.sh[1], R.carpus[0], R.carpus[1]], [b + 1, R.carpus[0], R.carpus[1], R.fFet[0], R.fFet[1]], [b + 2, R.fFet[0], R.fFet[1], R.fSole[0], 0]];
      const keys = S.fLeg.map((s) => sag(s[1], s[0], s[2], s[0], s[3], z, 0));
      tube(coat, keys, { sub: 3, n: 14, cap0: 0.5, cap1: 0.3 }, legAttr(chain, S.sh[1], R.carpus[1]));
      const last = S.fLeg[S.fLeg.length - 1];
      hoof(z, S.fFoot, R.fSole[0] + S.fFoot.tl, R.fSole[0] - S.fFoot.hl, last[1], last[2], last[3], b + 2);
    }
    for (const [b, sd] of [[B.HL, -1], [B.HR, 1]]) {
      const z = sd * S.hip[2];
      const chain = [[b, S.hip[0], S.hip[1], S.stifle[0], S.stifle[1]], [b + 1, S.stifle[0], S.stifle[1], S.hock[0], S.hock[1]],
        [b + 2, S.hock[0], S.hock[1], S.hFet[0], S.hFet[1]], [b + 3, S.hFet[0], S.hFet[1], R.hSole[0], 0]];
      const keys = S.hLeg.map((s) => sag(s[0], s[1], s[2], s[3], s[4], z, 0));
      tube(coat, keys, { sub: 3, n: 14, cap0: 0.5, cap1: 0.3 }, legAttr(chain, S.hip[1], S.hock[1]));
      const last = S.hLeg[S.hLeg.length - 1];
      hoof(z, S.hFoot, R.hSole[0] + S.hFoot.tl, R.hSole[0] - S.hFoot.hl, last[0], last[2], last[4], b + 3);
    }

    const cs = S.coat;
    const geo = coat.geometry(cs.scale, cs.seed), dgeo = dark.geometry(1, [0, 0, 0]);
    const bones = [], inv = [];
    const m = new THREE.Matrix4();
    for (let i = 0; i < G.NB; i++) {
      const bn = new THREE.Bone(); bn.matrixAutoUpdate = false; bones.push(bn);
      const F = R.rest, o = i * 12;
      m.set(F[o + 3], F[o + 6], F[o + 9], F[o], F[o + 4], F[o + 7], F[o + 10], F[o + 1], F[o + 5], F[o + 8], F[o + 11], F[o + 2], 0, 0, 0, 1);
      bn.matrixWorld.copy(m);
      inv.push(m.clone().invert());
    }
    const skel = new THREE.Skeleton(bones, inv);
    const mat = G.coatMaterial(cs);
    const dmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.0 });
    const group = new THREE.Group();
    for (const [g, mm] of [[geo, mat], [dgeo, dmat]]) {
      const sm = new THREE.SkinnedMesh(g, mm);
      sm.bind(skel, new THREE.Matrix4());
      sm.frustumCulled = false; sm.castShadow = true; sm.receiveShadow = true;
      group.add(sm);
    }
    return { S, R, group, bones, skel };
  };

  // write solved frames (12 numbers per bone) into the bone matrices
  G.apply = function (model, F) {
    const bones = model.bones;
    for (let i = 0; i < G.NB; i++) {
      const o = i * 12;
      bones[i].matrixWorld.set(F[o + 3], F[o + 6], F[o + 9], F[o], F[o + 4], F[o + 7], F[o + 10], F[o + 1], F[o + 5], F[o + 8], F[o + 11], F[o + 2], 0, 0, 0, 1);
    }
  };

  // ---------------- coat material ----------------
  G.coatMaterial = function (cs) {
    const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, sheen: 0.3, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.75, 0.62, 0.45) });
    const patch = new THREE.Color(cs.patch);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uPatch = { value: patch };
      sh.uniforms.uLine = { value: cs.line };
      sh.uniforms.uJag = { value: cs.jag };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aPat; attribute vec2 aCoat; varying vec3 vPat; varying vec2 vCoat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = aPat; vCoat = aCoat;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vPat; varying vec2 vCoat; uniform vec3 uPatch; uniform float uLine; uniform float uJag;
          vec3 h33(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
          float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
            float a=h33(i).x, b=h33(i+vec3(1,0,0)).x, c=h33(i+vec3(0,1,0)).x, d=h33(i+vec3(1,1,0)).x;
            float e=h33(i+vec3(0,0,1)).x, g=h33(i+vec3(1,0,1)).x, h=h33(i+vec3(0,1,1)).x, k=h33(i+vec3(1,1,1)).x;
            return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(h,k,f.x),f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec3 p = vPat;
            p += uJag * (vec3(n3(p*2.7), n3(p*2.7+7.3), n3(p*2.7+13.1)) - 0.5) + 0.035*(vec3(n3(p*9.), n3(p*9.+3.3), n3(p*9.+5.1)) - 0.5);
            vec3 ip = floor(p), fp = fract(p);
            float d1 = 9.; vec3 r1 = vec3(0.), g1 = vec3(0.);
            for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) for (int k=-1;k<=1;k++){
              vec3 g = vec3(float(i),float(j),float(k));
              vec3 r = g + 0.12 + 0.76*h33(ip+g) - fp; float d = dot(r,r);
              if (d < d1){ d1 = d; r1 = r; g1 = g; }
            }
            vec3 id = ip + g1;
            float edge = 9.;
            for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) for (int k=-1;k<=1;k++){
              vec3 g = g1 + vec3(float(i),float(j),float(k));
              vec3 r = g + 0.12 + 0.76*h33(ip+g) - fp; vec3 dr = r - r1;
              if (dot(dr,dr) > 1e-5) edge = min(edge, dot(0.5*(r1+r), normalize(dr)));
            }
            float aa = clamp(length(fwidth(vPat))*0.8, 0.012, 0.2);
            float m = smoothstep(uLine, uLine + aa + 0.02, edge);
            float cv = h33(id + 0.5).x;
            vec3 pc = uPatch * (0.8 + 0.4*cv);
            pc *= mix(1.18, 0.86, smoothstep(0.0, 0.4, edge));
            diffuseColor.rgb = mix(diffuseColor.rgb, pc, m * vCoat.x);
            float fur = n3(vPat*23.0)*0.6 + n3(vPat*61.0)*0.4;
            diffuseColor.rgb *= 0.9 + 0.2*fur;
          }`);
    };
    return m;
  };
  return G;
})();
if (typeof module !== 'undefined') module.exports = Giraffe;
