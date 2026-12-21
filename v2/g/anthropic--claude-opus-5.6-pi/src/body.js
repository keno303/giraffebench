// Anatomy: each animal is an implicit surface wrapped around its own skeleton,
// polygonised at load time. Rest pose: +Z forward, +X left, hooves on y = 0.
// Bones: 0 pelvis, 1 chest, 2-8 neck, 9 head, 10 jaw, 11+6i leg i (girdle, upper, middle, cannon, pastern, hoof), 35-39 tail.
G.LEG0 = 11; G.TAIL0 = 35; G.NB = 40;

G.specs = {
  mother: {
    seed: 21, size: 1, zC: 0.72, zP: -0.70, yG: 2.0, legTop: 1.55,
    // hip/shoulder, stifle/elbow, hock/carpus, fetlock, coffin joint, toe
    fore: [[0.2, 2.0, 0.86], [0.185, 1.68, 0.61], [0.17, 0.965, 0.675], [0.165, 0.235, 0.665], [0.165, 0.075, 0.725], [0.165, 0, 0.8]],
    hind: [[0.17, 2.03, -0.6], [0.205, 1.57, -0.4], [0.155, 0.9, -0.83], [0.15, 0.235, -0.765], [0.15, 0.075, -0.695], [0.15, 0, -0.62]],
    foreR: [0.15, 0.115, 0.098, 0.056, 0.07, 0.046, 0.042, 0.056, 0.047], hindR: [0.25, 0.165, 0.125, 0.056, 0.066, 0.047, 0.043, 0.056, 0.047],
    hoof: [0.062, 0.088, 0.1],
    neck: [[2.3, 0.66], [2.98, 1.2], [4.03, 1.56]], neckR: [0.33, 0.235, 0.185, 0.155, 0.135, 0.122, 0.114, 0.108],
    head: { pitch: 0.68, L: 0.66, cran: 0.112, cheek: 0.1, face: 0.1, muz: 0.06, eye: 0.036, eyeW: 0.33, eyeX: 0.088, ear: 0.23, oss: 0.17, ossR: 0.026 },
    tail: { y: 2.2, z: -0.98, len: 0.95, r: 0.032, tuft: 0.55 },
    trunk: (P) => {
      P([0, 2.2, 0.52], [0, 2.14, -0.1], 0.47, 0.45, { sx: 0.7 });
      P([0, 2.13, -0.1], [0, 2.2, -0.52], 0.435, 0.34, { sx: 0.8, k: 0.1 });
      P([0, 2.62, 0.5], [0, 2.44, -0.12], 0.165, 0.17, { sx: 0.62, k: 0.16 });
      P([0, 2.44, -0.1], [0, 2.3, -0.62], 0.17, 0.19, { sx: 0.85, k: 0.12 });
      P([0, 2.26, -0.55], [0, 2.14, -0.82], 0.25, 0.16, { sx: 0.9, k: 0.12 });
      P([0, 2.02, 0.76], [0, 1.9, 0.5], 0.23, 0.22, { sx: 0.8, k: 0.12 });
      P([0.12, 2.52, 0.45], [0.2, 2.02, 0.83], 0.13, 0.145, { k: 0.1, w: 'blade', leg: 0 });
    },
    coat: { cell: 0.25, line: 0.1, jag: 0.16, patch: ['#6f4526', '#432716'], base: '#dcbf8c', neckG: 0.6, legG: 0.5, legFade: [0.12, 0.62], belly: 1.86 },
  },
  calf: {
    seed: 58, size: 0.55, zC: 0.38, zP: -0.38, yG: 1.2, legTop: 0.93,
    fore: [[0.108, 1.2, 0.455], [0.1, 1.0, 0.315], [0.094, 0.575, 0.355], [0.092, 0.15, 0.345], [0.092, 0.048, 0.385], [0.092, 0, 0.43]],
    hind: [[0.095, 1.235, -0.32], [0.118, 0.955, -0.2], [0.09, 0.555, -0.46], [0.085, 0.15, -0.42], [0.085, 0.048, -0.375], [0.085, 0, -0.33]],
    foreR: [0.085, 0.063, 0.053, 0.033, 0.046, 0.028, 0.026, 0.036, 0.029], hindR: [0.132, 0.088, 0.066, 0.034, 0.044, 0.029, 0.026, 0.036, 0.029],
    hoof: [0.038, 0.054, 0.062],
    neck: [[1.33, 0.33], [1.6, 0.58], [2.0, 0.7]], neckR: [0.165, 0.125, 0.102, 0.088, 0.079, 0.073, 0.069, 0.067],
    head: { pitch: 0.6, L: 0.37, cran: 0.08, cheek: 0.066, face: 0.066, muz: 0.041, eye: 0.028, eyeW: 0.36, eyeX: 0.062, ear: 0.17, oss: 0.075, ossR: 0.015 },
    tail: { y: 1.33, z: -0.5, len: 0.5, r: 0.018, tuft: 0.24 },
    trunk: (P) => {
      P([0, 1.31, 0.27], [0, 1.29, -0.05], 0.235, 0.222, { sx: 0.7 });
      P([0, 1.285, -0.05], [0, 1.32, -0.28], 0.21, 0.175, { sx: 0.78, k: 0.06 });
      P([0, 1.5, 0.24], [0, 1.44, -0.06], 0.085, 0.09, { sx: 0.66, k: 0.09 });
      P([0, 1.43, -0.05], [0, 1.39, -0.32], 0.09, 0.105, { sx: 0.85, k: 0.07 });
      P([0, 1.35, -0.28], [0, 1.28, -0.43], 0.13, 0.085, { sx: 0.9, k: 0.07 });
      P([0, 1.22, 0.4], [0, 1.17, 0.26], 0.115, 0.11, { sx: 0.8, k: 0.07 });
      P([0.062, 1.46, 0.23], [0.105, 1.21, 0.435], 0.068, 0.082, { k: 0.06, w: 'blade', leg: 0 });
    },
    coat: { cell: 0.15, line: 0.14, jag: 0.05, patch: ['#9a693d', '#7c4e2b'], base: '#ead4a6', neckG: 0.68, legG: 0.55, legFade: [0.1, 0.42], belly: 1.13 },
  },
};

G.buildBody = (S) => {
  const V = (a) => new THREE.Vector3(...a), prims = [], z = S.size;
  const P = (a, b, ra, rb, o = {}) => prims.push({ a, b, ra, rb, sx: o.sx || 1, k: o.k ?? 0.04 * z, w: o.w || 'spine', leg: o.leg ?? -1, seg: o.seg || 0 });
  S.trunk(P);
  // neck joints along a gentle S-curve
  const nj = [], [n0, n1, n2] = S.neck;
  for (let i = 0; i <= 7; i++) { const t = i / 7, u = 1 - t; nj.push(V([0, u * u * n0[0] + 2 * u * t * n1[0] + t * t * n2[0], u * u * n0[1] + 2 * u * t * n1[1] + t * t * n2[1]])); }
  for (let i = 0; i < 7; i++) P(nj[i].toArray(), nj[i + 1].toArray(), S.neckR[i], S.neckR[i + 1], { sx: G.lerp(0.62, 0.86, i / 6), k: (i ? 0.03 : 0.16) * z, w: 'neck', seg: i });
  // head frame: x left, v up, w towards the muzzle
  const H = S.head, h0 = nj[7], ca = Math.cos(H.pitch), sa = Math.sin(H.pitch), L = H.L;
  const hp = (x, v, w) => [x, h0.y + v * ca - w * sa, h0.z + v * sa + w * ca];
  const toHead = (p) => { const y = p[1] - h0.y, q = p[2] - h0.z; return [p[0], y * ca + q * sa, -y * sa + q * ca]; };
  const Hd = (a, b, ra, rb, sx, k, w = 'head') => P(hp(...a), hp(...b), ra, rb, { sx, k, w });
  const c = H.cran, f = H.face, m = H.muz;
  Hd([0, 0.02 * L, 0.03 * L], [0, 0.07 * L, 0.3 * L], c * 0.95, c * 0.9, 0.86, 0.05 * z);
  Hd([0, -0.09 * L, 0.2 * L], [0, -0.075 * L, 0.46 * L], H.cheek, H.cheek * 0.66, 0.66, 0.04 * z);
  Hd([0, 0.04 * L, 0.3 * L], [0, -0.03 * L, 0.78 * L], f, m * 0.98, 0.72, 0.04 * z);
  Hd([0, -0.03 * L, 0.78 * L], [0, -0.055 * L, 0.93 * L], m * 0.96, m * 0.93, 1.0, 0.03 * z);
  Hd([0, 0.2 * L, 0.24 * L], [0, 0.12 * L, 0.42 * L], c * 0.4, c * 0.25, 1.2, 0.05 * z);
  Hd([H.eyeX * 0.86, 0.085 * L, (H.eyeW - 0.03) * L], [H.eyeX * 0.8, 0.075 * L, (H.eyeW + 0.06) * L], H.eye * 1.18, H.eye * 0.9, 1, 0.025 * z);
  Hd([0, -0.16 * L, 0.34 * L], [0, -0.128 * L, 0.86 * L], m * 0.72, m * 0.52, 0.95, 0.012 * z, 'jaw');
  const ox = c * 0.42;
  Hd([ox, 0.15 * L, 0.1 * L], [ox * 1.35, 0.15 * L + H.oss, 0.1 * L - H.oss * 0.42], H.ossR * 1.35, H.ossR, 1, 0.03 * z);
  Hd([ox * 1.35, 0.15 * L + H.oss, 0.1 * L - H.oss * 0.42], [ox * 1.4, 0.15 * L + H.oss * 1.08, 0.1 * L - H.oss * 0.45], H.ossR * 1.22, H.ossR * 1.2, 1, 0.012 * z);
  // legs
  const legs = [S.fore, S.hind];
  legs.forEach((j, li) => {
    const r = li ? S.hindR : S.foreR, o = (w, k) => ({ w, leg: li, k: k * z });
    P(j[0], j[1], r[0], r[1], { ...o('up', 0.12), sx: li ? 0.72 : 0.8 });
    P(j[1], G.mix3(j[1], j[2], 0.35), r[1] * 0.95, r[2] * 0.86, o('mid', 0.05));
    P(G.mix3(j[1], j[2], 0.3), j[2], r[2] * 0.9, r[3], o('mid', 0.05));
    const kn = [j[2][0], j[2][1], j[2][2] + (li ? -0.008 : 0.01) * z];
    P([kn[0], kn[1] + 0.03 * z, kn[2]], [kn[0], kn[1] - 0.035 * z, kn[2]], r[4], r[4] * 0.9, o('knee', 0.035));
    if (li) P([kn[0], kn[1] + 0.065 * z, kn[2] - 0.05 * z], [kn[0], kn[1] - 0.05 * z, kn[2] - 0.035 * z], 0.026 * z, 0.034 * z, o('can', 0.04));
    P(j[2], j[3], r[5], r[6], o('can', 0.035));
    P([j[3][0], j[3][1] + 0.01 * z, j[3][2] - 0.006 * z], [j[3][0], j[3][1] - 0.015 * z, j[3][2]], r[7], r[7] * 0.95, o('fet', 0.03));
    P(j[3], j[4], r[8], r[8] * 1.02, o('past', 0.02));
    prims.push({ hoof: true, a: [j[5][0], 0, j[5][2] - S.hoof[1]], w: 'hoof', leg: li, k: 0.012 * z, R: S.hoof });
  });
  for (const p of prims) if (!p.hoof) { p.d = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]]; p.l2 = p.d[0] ** 2 + p.d[1] ** 2 + p.d[2] ** 2 || 1e-9; }

  const dist = (p, x, y, q) => {
    if (p.hoof) {
      const [rx, rz, h] = p.R, t = G.clamp(y / h), X = x - p.a[0], Z = q - p.a[2] + t * rz * 0.3, sx = rx * (1 - 0.22 * t), sz = rz * (1 - 0.28 * t);
      return Math.max((Math.hypot(X / sx, Z / sz) - 1) * sx, -y, y - h);
    }
    const ax = x - p.a[0], ay = y - p.a[1], az = q - p.a[2];
    const t = Math.min(1, Math.max(0, (ax * p.d[0] + ay * p.d[1] + az * p.d[2]) / p.l2));
    const X = (ax - p.d[0] * t) / p.sx, Y = ay - p.d[1] * t, Z = az - p.d[2] * t;
    const l = Math.sqrt(X * X + Y * Y + Z * Z), g = Math.sqrt((X / p.sx) ** 2 + Y * Y + Z * Z) || 1;
    return ((l - p.ra - (p.rb - p.ra) * t) * l) / g || -p.ra; // first-order distance estimate for flattened sections
  };
  const mr = m * 0.93, nx0 = m * 0.6, nv = 0.4 * m, nostril = hp(nx0, -0.055 * L + nv, 0.93 * L + Math.sqrt(mr * mr - nx0 * nx0 - nv * nv));
  const sdf = (x, y, q) => {
    x = Math.abs(x); let d = 1e3;
    for (const p of prims) { const e = dist(p, x, y, q), k = p.k, h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
    const nd = Math.hypot((x - nostril[0]) * 1.1, (y - nostril[1]) * 1.3, q - nostril[2]) - m * 0.2, kk = m * 0.16, hh = Math.max(kk - Math.abs(d + nd), 0) / kk;
    return Math.max(d, -nd) + hh * hh * kk * 0.25;
  };

  // ---- skin weights: soft assignment to the nearest anatomical part
  const add = (o, b, w) => { if (w > 0) o[b] = (o[b] || 0) + w; };
  const nlen = nj.map((_, i) => i);
  const spread = (o, p, x, y, q, w) => {
    const L0 = G.LEG0 + 6 * (p.leg * 2 + (x < 0 ? 1 : 0));
    if (p.w === 'spine') { const c = G.smooth(S.zP * 0.75, S.zC * 0.75, q); add(o, 1, w * c); add(o, 0, w * (1 - c)); }
    else if (p.w === 'neck') {
      const t = ((y - p.a[1]) * p.d[1] + (q - p.a[2]) * p.d[2]) / p.l2, u = p.seg + G.clamp(t, p.seg ? 0 : -1.2, p.seg === 6 ? 1.6 : 1) - 0.5, i = Math.floor(u), fr = u - i;
      const id = (k) => (k < 0 ? 1 : k > 6 ? 9 : 2 + k); add(o, id(i), w * (1 - fr)); add(o, id(i + 1), w * fr);
    } else if (p.w === 'head') add(o, 9, w);
    else if (p.w === 'jaw') { const j = G.smooth(0.36, 0.55, toHead([x, y, q])[2] / L); add(o, 10, w * j); add(o, 9, w * (1 - j)); }
    else if (p.w === 'knee') { const s = G.smooth(-0.07 * z, 0.07 * z, y - (p.a[1] + p.b[1]) / 2); add(o, L0 + 2, w * s); add(o, L0 + 3, w * (1 - s)); }
    else if (p.w === 'fet') { const s = G.smooth(-0.05 * z, 0.05 * z, y - p.a[1]); add(o, L0 + 3, w * s); add(o, L0 + 4, w * (1 - s)); }
    else add(o, L0 + { blade: 0, up: 1, mid: 2, can: 3, past: 4, hoof: 5 }[p.w], w);
  };
  const weights = (x, y, q) => {
    const tau = z * G.lerp(0.012, 0.05, G.smooth(0.15 * z, 1.5 * z, y)) * (y > nj[5].y ? 0.5 : 1), ds = prims.map((p) => dist(p, Math.abs(x), y, q)), dm = Math.min(...ds), o = {};
    prims.forEach((p, i) => { const e = (ds[i] - dm) / tau; if (e < 7) spread(o, p, x, y, q, Math.exp(-e)); });
    let l = Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4); const s = l.reduce((a, b) => a + b[1], 0);
    while (l.length < 4) l.push([0, 0]);
    return [l.map((e) => +e[0]), l.map((e) => e[1] / s)];
  };

  // ---- colouring data: warped coordinates for the patch pattern, mask and tint
  const C = S.coat, nd = nj[7].clone().sub(nj[1]).normalize(), nLen = nj[7].distanceTo(nj[1]);
  const coatOf = (p, n) => {
    let [x, y, q] = p, mask = 1, tint = [0, 0, 0, 0]; const hl = toHead(p), hw = hl[2] / L;
    const v = V(p).sub(nj[1]), along = v.dot(nd), inHead = hw > -0.25 && y > nj[5].y;
    if (y < S.legTop) { // legs: patches shrink towards the hoof
      const lx = Math.sign(x) * S.fore[2][0], lz = q > 0 ? S.fore[2][2] : S.hind[2][2] * 0.9, t = 1 - y / S.legTop, g = 1 / G.lerp(1, C.legG, G.smooth(0, 0.6, t));
      x = lx + (x - lx) * g; q = lz + (q - lz) * g; y = S.legTop - (S.legTop - y) * G.lerp(1, 1 / C.legG, 0.75 * G.smooth(0, 0.5, t));
      mask = G.smooth(C.legFade[0] * S.legTop, C.legFade[1] * S.legTop, y > -9 ? p[1] : 0);
    } else if (along > 0) {
      const u = G.clamp(along / nLen, 0, 1.3), g = 1 / G.lerp(1, C.neckG, G.smooth(0, 1, u)), perp = v.clone().addScaledVector(nd, -along);
      const r = V([0, 0, 0]).addScaledVector(nd, along * (1 + (g - 1) * 0.6)).addScaledVector(perp, g).add(nj[1]); [x, y, q] = r.toArray();
    }
    if (p[1] < C.belly && p[1] > S.legTop * 0.8) mask *= 1 - 0.8 * G.smooth(-0.35, -0.9, n[1]);
    if (inHead) {
      mask *= 1 - G.smooth(0.22, 0.62, hw) * 0.95; if (hl[1] > 0.13 * L) mask *= 0.2;
      const put = (r, g, b, a) => { if (a > tint[3]) tint = [r, g, b, a]; };
      put(0.23, 0.15, 0.1, 0.72 * G.smooth(0.55, 1.0, hw));
      put(0.30, 0.19, 0.11, 0.5 * G.smooth(0.1, 0.2, hl[1] / L) * G.smooth(0.7, 0.2, hw) * (hl[1] < 0.2 * L ? 1 : 0.4));
      const mouth = Math.abs(hl[1] + (0.098 + 0.02 * (1 - hw)) * L); put(0.05, 0.03, 0.025, 0.85 * G.smooth(0.022 * L, 0.006 * L, mouth) * G.smooth(0.6, 0.68, hw));
      put(0.02, 0.012, 0.01, G.smooth(m * 0.42, m * 0.24, Math.hypot(Math.abs(p[0]) - nostril[0], p[1] - nostril[1], p[2] - nostril[2])));
      const ex = Math.hypot(Math.abs(hl[0]) - H.eyeX, hl[1] - 0.085 * L, hl[2] - H.eyeW * L); put(0.05, 0.03, 0.02, 0.85 * G.smooth(H.eye * 1.75, H.eye * 1.1, ex));
      const ot = (hl[1] - 0.15 * L) / H.oss; put(0.03, 0.02, 0.018, G.smooth(0.55, 0.85, ot));
    }
    const hh = S.hoof[2]; if (p[1] < hh * 1.25) tint = [0.055, 0.042, 0.035, G.smooth(hh * 1.12, hh * 0.92, p[1])];
    return [x, y, q, mask, tint];
  };

  // ---- naive surface nets
  const out = { pos: [], nor: [], si: [], sw: [], coat: [], tint: [], idx: [] };
  const mesh = (lo, hi, h, keep) => {
    const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(9), id = (i, j, k) => i + nx * (j + ny * k), B = 5;
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const c = sdf(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h);
      const far = Math.abs(c) > B * h * 1.75;
      for (let kk = k; kk < Math.min(k + B, nz); kk++) for (let jj = j; jj < Math.min(j + B, ny); jj++) for (let ii = i; ii < Math.min(i + B, nx); ii++)
        F[id(ii, jj, kk)] = far ? c : sdf(lo[0] + ii * h, lo[1] + jj * h, lo[2] + kk * h);
    }
    const map = new Int32Array(F.length).fill(-1), e = h * 0.15;
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let cnt = 0, sx = 0, sy = 0, sz = 0, a0 = F[id(i, j, k)] < 0, mixed = false;
      for (let c = 1; c < 8; c++) if ((F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) !== a0) { mixed = true; break; }
      if (!mixed) continue;
      for (let a = 0; a < 3; a++) for (let c = 0; c < 4; c++) {
        const o = [0, 0, 0]; o[(a + 1) % 3] = c & 1; o[(a + 2) % 3] = c >> 1; const f0 = F[id(i + o[0], j + o[1], k + o[2])]; const o2 = o.slice(); o2[a] = 1; const f1 = F[id(i + o2[0], j + o2[1], k + o2[2])];
        if (f0 < 0 === f1 < 0) continue; o[a] = f0 / (f0 - f1); sx += o[0]; sy += o[1]; sz += o[2]; cnt++;
      }
      let x = lo[0] + (i + sx / cnt) * h, y = lo[1] + (j + sy / cnt) * h, q = lo[2] + (k + sz / cnt) * h, gx, gy, gz;
      if (!keep([x, y, q])) continue;
      for (let it = 0; it < 3; it++) {
        const f = sdf(x, y, q); gx = sdf(x + e, y, q) - sdf(x - e, y, q); gy = sdf(x, y + e, q) - sdf(x, y - e, q); gz = sdf(x, y, q + e) - sdf(x, y, q - e);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
        if (it < 2) { const s = G.clamp(f, -h * 0.4, h * 0.4) * 0.9; x -= gx * s; y -= gy * s; q -= gz * s; }
      }
      map[id(i, j, k)] = out.pos.length / 3; out.pos.push(x, y, q); out.nor.push(gx, gy, gz);
      const [si, sw] = weights(x, y, q); out.si.push(...si); out.sw.push(...sw);
      const c = coatOf([x, y, q], [gx, gy, gz]); out.coat.push(c[0], c[1], c[2], c[3]); out.tint.push(...c[4]);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? out.idx.push(a, c, b, a, d, c) : out.idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = F[id(i, j, k)] < 0, M = (a, b, c) => map[id(i - a, j - b, k - c)];
      if (s !== F[id(i + 1, j, k)] < 0) quad(M(0, 1, 1), M(0, 0, 1), M(0, 0, 0), M(0, 1, 0), !s);
      if (s !== F[id(i, j + 1, k)] < 0) quad(M(1, 0, 1), M(1, 0, 0), M(0, 0, 0), M(0, 0, 1), !s);
      if (s !== F[id(i, j, k + 1)] < 0) quad(M(1, 1, 0), M(0, 1, 0), M(0, 0, 0), M(1, 0, 0), !s);
    }
  };
  // three resolutions; the seams overlap slightly on the identical surface
  const yCut = S.legTop, ov = 0.05 * z, neckS = (p) => (p[1] - nj[5].y) * nd.y + (p[2] - nj[5].z) * nd.z;
  const W = 0.52 * z, top = h0.y + 0.55 * z;
  mesh([-W, yCut - 3 * ov, S.zP - 0.55 * z], [W, nj[6].y, h0.z + 0.1 * z], 0.03 * (z * 0.8 + 0.2), (p) => p[1] > yCut - ov && neckS(p) < ov);
  mesh([-0.24 * z - 0.02, nj[4].y, nj[4].z - 0.3 * z], [0.24 * z + 0.02, top, h0.z + L + 0.1 * z], 0.0105 * (z * 0.7 + 0.3), (p) => neckS(p) > 0);
  legs.forEach((j) => { for (const sg of [1, -1]) {
    const zs = j.slice(1).map((a) => a[2]), zlo = Math.min(...zs) - 0.2 * z, zhi = Math.max(...zs) + 0.17 * z, x0 = sg * j[2][0], w = 0.17 * z;
    mesh([sg > 0 ? 0 : x0 - w, -0.03, zlo], [sg > 0 ? x0 + w : 0, yCut + 3 * ov, zhi], 0.0145 * (z * 0.7 + 0.3), (p) => p[1] < yCut);
  } });

  const geo = new THREE.BufferGeometry(), F32 = THREE.Float32BufferAttribute;
  geo.setAttribute('position', new F32(out.pos, 3)); geo.setAttribute('normal', new F32(out.nor, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.si, 4)); geo.setAttribute('skinWeight', new F32(out.sw, 4));
  geo.setAttribute('coat', new F32(out.coat, 4)); geo.setAttribute('tint', new F32(out.tint, 4)); geo.setIndex(out.idx);

  // ---- hair: mane, tail, tail tuft, ossicone tufts (all skinned to the same bones)
  const hair = { p: [], n: [], c: [], si: [], sw: [], idx: [] }, R = G.rng(S.seed);
  const vert = (p, n, c, w) => { hair.p.push(...p); hair.n.push(...n); hair.c.push(...c); hair.si.push(...w[0]); hair.sw.push(...w[1]); return hair.p.length / 3 - 1; };
  const maneN = Math.round(3000 * (z * 0.5 + 0.5)), dors = V([0, nd.z, -nd.y]).negate(); if (dors.z > 0) dors.negate();
  for (let i = 0; i < maneN; i++) {
    const u = 0.35 + 6.65 * R(), k = Math.min(6, Math.floor(u)), c = nj[k].clone().lerp(nj[k + 1], u - k), x = (R() - 0.5) * 0.03 * z;
    let r = 0; while (sdf(x, c.y + dors.y * r, c.z + dors.z * r) < 0 && r < 1) r += 0.004;
    const base = c.addScaledVector(dors, r - 0.012 * z); base.x = x;
    const len = 0.1 * (z * 0.75 + 0.25) * (0.7 + 0.5 * R()) * G.smooth(0.3, 1.3, u), t = nd.clone().multiplyScalar(0.0065 * (z * 0.6 + 0.4)), tip = base.clone().addScaledVector(dors, len).addScaledVector(nd, len * (0.15 + 0.4 * R())); tip.x += (R() - 0.5) * 0.03 * z;
    const w = weights(base.x, base.y, base.z), n = [(R() - 0.5) * 1.4, dors.y + 0.5, dors.z], s = 0.7 + 0.5 * R(), c0 = [0.2 * s, 0.095 * s, 0.035 * s], c1 = [0.13 * s, 0.05 * s, 0.018 * s];
    const a = vert(base.clone().add(t).toArray(), n, c0, w), b = vert(base.clone().sub(t).toArray(), n, c0, w), d = vert(tip.toArray(), n, c1, w); hair.idx.push(a, b, d);
  }
  const Tl = S.tail, tj = []; for (let i = 0; i <= 5; i++) { const t = i / 5; tj.push(V([0, Tl.y - Tl.len * (t - 0.06 * Math.sin(t * 3)), Tl.z - 0.1 * z * Math.sin(Math.min(1, t * 2.2) * 1.57)])); }
  const tw = (u) => { u -= 0.5; const i = Math.floor(u), fr = u - i, b = (k) => (k < 0 ? 0 : G.TAIL0 + Math.min(4, k)); return [[b(i), b(i + 1), 0, 0], [1 - fr, fr, 0, 0]]; };
  const base3 = new THREE.Color(C.base).toArray(); let prev = null;
  for (let i = 0; i <= 25; i++) {
    const u = i / 5, k = Math.min(4, Math.floor(u)), c = tj[k].clone().lerp(tj[k + 1], u - k), r = Tl.r * G.lerp(1.5, 0.42, Math.sqrt(i / 25)), ring = [];
    for (let j = 0; j < 9; j++) { const a = (j / 8) * 6.2832; ring.push(vert([Math.cos(a) * r, c.y + (i < 3 ? Math.sin(a) * r * 0.6 : 0), c.z + Math.sin(a) * r], [Math.cos(a), 0.1, Math.sin(a)], base3.map((v) => v * (1 - 0.5 * i / 25)), tw(u))); }
    if (prev) for (let j = 0; j < 8; j++) hair.idx.push(prev[j], prev[j + 1], ring[j], ring[j], prev[j + 1], ring[j + 1]);
    prev = ring;
  }
  for (let i = 0; i < 260; i++) {
    const u = 3.6 + 1.4 * R(), k = Math.min(4, Math.floor(u)), c = tj[k].clone().lerp(tj[k + 1], u - k), a = R() * 6.283, len = Tl.tuft * (0.6 + 0.5 * R()), sp = (0.02 + 0.05 * R()) * z, wd = 0.006 * z + 0.001, dx = Math.cos(a), dz = Math.sin(a), n = [dx, 0.3, dz], s = 0.02 + 0.02 * R(), col = [s, s * 0.75, s * 0.6], w = tw(u), w2 = tw(5.4);
    const p = [];
    for (const [t, q] of [[0, 1], [0.5, 1], [1, 0.1]]) for (const e of [-1, 1]) p.push(vert([dx * sp * Math.sin(t * 2.4) - dz * wd * q * e, c.y - len * t, c.z + dz * sp * Math.sin(t * 2.4) + dx * wd * q * e], n, col, t ? w2 : w));
    hair.idx.push(p[0], p[1], p[2], p[2], p[1], p[3], p[2], p[3], p[4], p[4], p[3], p[5]);
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new F32(hair.p, 3)); hg.setAttribute('normal', new F32(hair.n, 3)); hg.setAttribute('color', new F32(hair.c, 3));
  hg.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(hair.si, 4)); hg.setAttribute('skinWeight', new F32(hair.sw, 4)); hg.setIndex(hair.idx);

  return { geo, hair: hg, nj, tj, hp, h0, lip: V(hp(0, -0.155 * L, 0.93 * L)), jawPivot: V(hp(0, -0.05 * L, 0.18 * L)) };
};
G.mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
