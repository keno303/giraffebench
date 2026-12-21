'use strict';
(function () {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Bone order shared by both animals
  const BONES = ['body', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'head', 'jaw'];
  const LEGS = ['fl', 'fr', 'hl', 'hr'];
  for (const l of LEGS) for (let i = 0; i < 4; i++) BONES.push(l + i);
  BONES.push('t0', 't1', 't2');
  const B = {};
  BONES.forEach((n, i) => { B[n] = i; });
  G.BONE = B;
  G.LEGS = LEGS;

  // ---------------------------------------------------------------- anatomy
  // Primitive: [from, fromRadius, to, toRadius, bone | [boneAtFrom, boneAtTo], lateralScale, smoothing]

  function legPrims(out, list, prefixL, prefixR) {
    for (const s of [1, -1]) {
      const pre = s > 0 ? prefixL : prefixR;
      for (const p of list) {
        const a = [p[0][0] * s, p[0][1], p[0][2]], b = [p[2][0] * s, p[2][1], p[2][2]];
        const name = n => n === 'body' ? n : pre + n;
        const bone = Array.isArray(p[4]) ? p[4].map(name) : name(p[4]);
        out.push([a, p[1], b, p[3], bone, p[5] || 1, p[6]]);
      }
    }
  }

  function legJoints(front, hind) {
    const out = {};
    for (const [name, src, s] of [['fl', front, 1], ['fr', front, -1], ['hl', hind, 1], ['hr', hind, -1]])
      out[name] = src.map(p => V(p[0] * s, p[1], p[2]));
    return out;
  }

  function neckPrims(out, pts, radii, sx) {
    for (let i = 0; i < 6; i++)
      out.push([pts[i], radii[i], pts[i + 1], radii[i + 1], 'n' + i, sx, i < 2 ? 0.11 : 0.05]);
  }

  G.adultSpec = function () {
    const neck = [[0, 2.42, 0.56], [0, 2.70, 0.78], [0, 2.98, 0.96], [0, 3.27, 1.12], [0, 3.55, 1.26], [0, 3.83, 1.39], [0, 4.10, 1.50]];
    const prims = [
      [[0, 2.14, -0.40], 0.40, [0, 2.13, 0.28], 0.49, 'body', 0.76, 0.12],
      [[0, 2.10, 0.45], 0.39, [0, 2.40, 0.52], 0.30, 'body', 0.76, 0.12],
      [[0, 2.55, 0.42], 0.23, [0, 2.36, -0.10], 0.23, 'body', 0.62, 0.14],
      [[0, 2.14, -0.58], 0.34, [0, 2.17, -0.36], 0.37, 'body', 0.82, 0.12],
      [[0, 2.34, 0.10], 0.20, [0, 2.29, -0.74], 0.14, 'body', 0.80, 0.14],
      [[0, 1.92, 0.50], 0.20, [0, 1.87, 0.25], 0.18, 'body', 0.75, 0.10],
    ];
    neckPrims(prims, neck, [0.31, 0.235, 0.19, 0.162, 0.14, 0.128, 0.12], 0.66);
    prims.push(
      [[0, 4.13, 1.52], 0.135, [0, 4.09, 1.68], 0.122, 'head', 0.86, 0.06],
      [[0, 4.08, 1.68], 0.110, [0, 3.93, 1.97], 0.062, 'head', 0.80, 0.05],
      [[0, 3.925, 1.97], 0.066, [0, 3.90, 2.02], 0.060, 'head', 0.95, 0.03],
      [[0, 4.02, 1.55], 0.080, [0, 3.86, 1.94], 0.038, 'jaw', 0.78, 0.035],
      [[0.075, 4.17, 1.62], 0.052, [0.085, 4.17, 1.66], 0.048, 'head', 1, 0.04],
      [[-0.075, 4.17, 1.62], 0.052, [-0.085, 4.17, 1.66], 0.048, 'head', 1, 0.04],
      [[0, 4.18, 1.68], 0.048, [0, 4.14, 1.76], 0.040, 'head', 1, 0.04]);
    legPrims(prims, [
      [[0.15, 2.38, 0.40], 0.15, [0.21, 1.98, 0.55], 0.19, ['body', '0'], 0.80, 0.11],
      [[0.215, 1.98, 0.54], 0.175, [0.23, 1.75, 0.49], 0.130, '0', 0.85, 0.07],
      [[0.23, 1.76, 0.49], 0.122, [0.22, 1.42, 0.52], 0.085, '1', 0.88, 0.05],
      [[0.22, 1.50, 0.515], 0.088, [0.21, 1.08, 0.545], 0.058, '1', 1, 0.04],
      [[0.21, 1.065, 0.552], 0.080, [0.21, 0.985, 0.548], 0.070, ['1', '2'], 1, 0.025],
      [[0.21, 1.00, 0.543], 0.056, [0.20, 0.27, 0.530], 0.049, '2', 0.9, 0.025],
      [[0.20, 0.27, 0.525], 0.070, [0.20, 0.22, 0.535], 0.068, ['2', '3'], 1, 0.03],
      [[0.20, 0.23, 0.540], 0.058, [0.20, 0.09, 0.588], 0.064, '3', 1, 0.02],
    ], 'fl', 'fr');
    legPrims(prims, [
      [[0.15, 2.14, -0.55], 0.27, [0.22, 1.85, -0.47], 0.20, ['body', '0'], 0.72, 0.11],
      [[0.13, 2.17, -0.75], 0.16, [0.19, 1.77, -0.62], 0.11, ['body', '0'], 0.80, 0.10],
      [[0.22, 1.94, -0.47], 0.185, [0.235, 1.66, -0.39], 0.130, '0', 0.72, 0.08],
      [[0.235, 1.68, -0.42], 0.135, [0.21, 1.34, -0.60], 0.082, '1', 0.75, 0.06],
      [[0.21, 1.38, -0.58], 0.082, [0.20, 1.08, -0.70], 0.056, '1', 0.85, 0.04],
      [[0.20, 1.07, -0.715], 0.076, [0.20, 0.99, -0.695], 0.062, ['1', '2'], 0.85, 0.025],
      [[0.20, 1.09, -0.760], 0.044, [0.20, 1.02, -0.730], 0.050, '1', 0.8, 0.03],
      [[0.20, 1.00, -0.700], 0.056, [0.20, 0.27, -0.620], 0.049, '2', 0.9, 0.025],
      [[0.20, 0.27, -0.625], 0.068, [0.20, 0.22, -0.613], 0.066, ['2', '3'], 1, 0.03],
      [[0.20, 0.23, -0.610], 0.056, [0.20, 0.09, -0.565], 0.062, '3', 1, 0.02],
    ], 'hl', 'hr');

    return {
      res: 0.026, blend: 0.035, prims,
      center: V(0, 2.15, 0),
      neck: neck.map(p => V(...p)),
      muzzle: V(0, 3.855, 2.055),
      jawPivot: V(0, 4.03, 1.55),
      legs: legJoints(
        [[0.19, 2.45, 0.46], [0.23, 1.78, 0.50], [0.21, 1.04, 0.545], [0.20, 0.245, 0.535], [0.20, 0, 0.600]],
        [[0.19, 2.10, -0.57], [0.235, 1.66, -0.39], [0.20, 1.04, -0.70], [0.20, 0.245, -0.618], [0.20, 0, -0.555]]),
      hoofR: 0.098, hoofH: 0.125,
      tail: [V(0, 2.36, -0.86), V(0, 1.99, -0.99), V(0, 1.62, -1.02), V(0, 1.27, -1.02)],
      tailR: [0.065, 0.035, 0.022], tuft: { len: 0.42, n: 260, r: 0.0035 },
      eye: { p: V(0.113, 4.135, 1.655), r: 0.036 },
      ear: { p: V(0.10, 4.18, 1.50), dir: V(0.90, 0.30, -0.28), len: 0.28, w: 0.078 },
      horn: { a: V(0.05, 4.22, 1.56), b: V(0.072, 4.47, 1.50), r: 0.031, knob: 0.043, hairy: 0 },
      nostril: { p: V(0.036, 3.945, 2.035), r: 0.015 },
      mane: { h: 0.085, w: 0.022, n: 620, color: 0x5e3013 },
      coat: {
        cell: 0.215, small: 0.095, gap: 0.075, warp: 0.035, seed: 3.1,
        dark: 0x4a220d, mid: 0x7a3f18, light: 0xdfc491, plain: 0xd2b684, legFade: [0.30, 1.30], muzzle: 0x574030,
      },
    };
  };

  // Calf: long legs, short slim body, short neck, big domed head, knobbly joints
  G.calfSpec = function () {
    const neck = [[0, 1.27, 0.23], [0, 1.385, 0.31], [0, 1.495, 0.375], [0, 1.600, 0.430], [0, 1.700, 0.475], [0, 1.795, 0.515], [0, 1.885, 0.550]];
    const prims = [
      [[0, 1.165, -0.20], 0.175, [0, 1.165, 0.13], 0.205, 'body', 0.74, 0.06],
      [[0, 1.14, 0.20], 0.175, [0, 1.28, 0.23], 0.130, 'body', 0.74, 0.06],
      [[0, 1.30, 0.17], 0.100, [0, 1.245, -0.08], 0.095, 'body', 0.64, 0.07],
      [[0, 1.165, -0.27], 0.150, [0, 1.19, -0.17], 0.160, 'body', 0.80, 0.05],
    ];
    neckPrims(prims, neck, [0.135, 0.102, 0.086, 0.077, 0.072, 0.070, 0.072], 0.70);
    prims.push(
      [[0, 1.925, 0.565], 0.094, [0, 1.918, 0.655], 0.082, 'head', 0.92, 0.035],
      [[0, 1.905, 0.660], 0.068, [0, 1.830, 0.800], 0.044, 'head', 0.82, 0.028],
      [[0, 1.828, 0.800], 0.046, [0, 1.816, 0.826], 0.042, 'head', 0.98, 0.015],
      [[0, 1.870, 0.595], 0.048, [0, 1.795, 0.785], 0.026, 'jaw', 0.80, 0.018],
      [[0.048, 1.955, 0.630], 0.035, [0.054, 1.955, 0.655], 0.033, 'head', 1, 0.02],
      [[-0.048, 1.955, 0.630], 0.035, [-0.054, 1.955, 0.655], 0.033, 'head', 1, 0.02]);
    legPrims(prims, [
      [[0.065, 1.235, 0.175], 0.072, [0.098, 1.055, 0.262], 0.085, ['body', '0'], 0.78, 0.05],
      [[0.10, 1.055, 0.255], 0.077, [0.11, 0.94, 0.232], 0.058, '0', 0.85, 0.035],
      [[0.11, 0.955, 0.238], 0.054, [0.10, 0.580, 0.250], 0.031, '1', 0.92, 0.025],
      [[0.10, 0.578, 0.258], 0.047, [0.10, 0.532, 0.256], 0.040, ['1', '2'], 1, 0.014],
      [[0.10, 0.540, 0.252], 0.029, [0.10, 0.140, 0.245], 0.027, '2', 0.92, 0.012],
      [[0.10, 0.140, 0.242], 0.040, [0.10, 0.115, 0.248], 0.039, ['2', '3'], 1, 0.015],
      [[0.10, 0.120, 0.250], 0.032, [0.10, 0.045, 0.273], 0.037, '3', 1, 0.01],
    ], 'fl', 'fr');
    legPrims(prims, [
      [[0.066, 1.185, -0.270], 0.122, [0.108, 1.040, -0.225], 0.095, ['body', '0'], 0.74, 0.05],
      [[0.108, 1.070, -0.225], 0.088, [0.120, 0.940, -0.150], 0.062, '0', 0.74, 0.035],
      [[0.120, 0.950, -0.165], 0.062, [0.103, 0.720, -0.285], 0.038, '1', 0.8, 0.028],
      [[0.103, 0.730, -0.280], 0.038, [0.10, 0.585, -0.355], 0.030, '1', 0.9, 0.02],
      [[0.10, 0.585, -0.365], 0.044, [0.10, 0.540, -0.352], 0.036, ['1', '2'], 0.85, 0.014],
      [[0.10, 0.540, -0.355], 0.029, [0.10, 0.140, -0.310], 0.027, '2', 0.92, 0.012],
      [[0.10, 0.140, -0.312], 0.039, [0.10, 0.115, -0.306], 0.038, ['2', '3'], 1, 0.015],
      [[0.10, 0.120, -0.305], 0.031, [0.10, 0.045, -0.282], 0.036, '3', 1, 0.01],
    ], 'hl', 'hr');

    return {
      res: 0.0145, blend: 0.018, prims,
      center: V(0, 1.16, 0),
      neck: neck.map(p => V(...p)),
      muzzle: V(0, 1.797, 0.860),
      jawPivot: V(0, 1.875, 0.59),
      legs: legJoints(
        [[0.085, 1.270, 0.200], [0.11, 0.950, 0.235], [0.10, 0.560, 0.256], [0.10, 0.128, 0.245], [0.10, 0, 0.280]],
        [[0.09, 1.175, -0.270], [0.12, 0.945, -0.150], [0.10, 0.565, -0.355], [0.10, 0.128, -0.308], [0.10, 0, -0.275]]),
      hoofR: 0.052, hoofH: 0.064,
      tail: [V(0, 1.24, -0.40), V(0, 1.06, -0.47), V(0, 0.90, -0.485), V(0, 0.75, -0.485)],
      tailR: [0.028, 0.017, 0.012], tuft: { len: 0.17, n: 130, r: 0.0022 },
      eye: { p: V(0.074, 1.935, 0.650), r: 0.029 },
      ear: { p: V(0.066, 1.975, 0.552), dir: V(0.92, 0.26, -0.22), len: 0.185, w: 0.054 },
      horn: { a: V(0.033, 1.99, 0.580), b: V(0.047, 2.088, 0.562), r: 0.015, knob: 0.017, hairy: 36 },
      nostril: { p: V(0.026, 1.842, 0.842), r: 0.009 },
      mane: { h: 0.075, w: 0.012, n: 520, color: 0x8a4516 },
      coat: {
        cell: 0.118, small: 0.052, gap: 0.095, warp: 0.075, seed: 41.7,
        dark: 0x7a3a12, mid: 0xa95c22, light: 0xe6cd9c, plain: 0xdcc08c, legFade: [0.18, 0.70], muzzle: 0x80634c,
      },
    };
  };

  // ---------------------------------------------------------------- implicit surface

  function prepare(p) {
    const [a, ra, b, rb, bone, sx, k] = p;
    const cx = (a[0] + b[0]) / 2, is = 1 / sx;
    const ax = cx + (a[0] - cx) * is, bx = cx + (b[0] - cx) * is;
    const dx = bx - ax, dy = b[1] - a[1], dz = b[2] - a[2];
    return {
      ax, ay: a[1], az: a[2], dx, dy, dz, l2: dx * dx + dy * dy + dz * dz || 1e-9, ra, rb, cx, is,
      m: Math.min(sx, 1), k: k === undefined ? 0.04 : k,
      bone: Array.isArray(bone) ? bone.map(n => B[n]) : [B[bone]], t: 0,
    };
  }

  function dist(p, x, y, z) {
    const px = p.cx + (x - p.cx) * p.is - p.ax, py = y - p.ay, pz = z - p.az;
    let t = (px * p.dx + py * p.dy + pz * p.dz) / p.l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    p.t = t;
    const qx = px - p.dx * t, qy = py - p.dy * t, qz = pz - p.dz * t;
    return (Math.sqrt(qx * qx + qy * qy + qz * qz) - (p.ra + (p.rb - p.ra) * t)) * p.m;
  }

  function field(prims, x, y, z) {
    let d = 1e9;
    for (let i = 0; i < prims.length; i++) {
      const p = prims[i], e = dist(p, x, y, z), k = p.k;
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  }

  // Surface nets over a sparse grid
  function polygonize(prims, h) {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const p of prims) {
      const r = Math.max(p.ra, p.rb) + 3 * h;
      const ax = p.cx + (p.ax - p.cx) / p.is, bx = p.cx + (p.ax + p.dx - p.cx) / p.is;
      const lo = [Math.min(ax, bx) - r, Math.min(p.ay, p.ay + p.dy) - r, Math.min(p.az, p.az + p.dz) - r];
      const hi = [Math.max(ax, bx) + r, Math.max(p.ay, p.ay + p.dy) + r, Math.max(p.az, p.az + p.dz) + r];
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], lo[i]); max[i] = Math.max(max[i], hi[i]); }
    }
    // Keep the grid symmetric so both flanks mesh identically
    const half = Math.ceil(Math.max(-min[0], max[0]) / h);
    min[0] = -(half + 0.5) * h; max[0] = (half + 0.5) * h;
    const nx = Math.round((max[0] - min[0]) / h) + 1;
    const ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1;
    const F = new Float32Array(nx * ny * nz);
    const S = 6, br = S * h * 0.87;
    for (let k0 = 0; k0 < nz; k0 += S) for (let j0 = 0; j0 < ny; j0 += S) for (let i0 = 0; i0 < nx; i0 += S) {
      const cx = min[0] + (i0 + S / 2) * h, cy = min[1] + (j0 + S / 2) * h, cz = min[2] + (k0 + S / 2) * h;
      const all = prims.map(p => dist(p, cx, cy, cz));
      const dc = Math.min(...all);
      const skip = Math.abs(dc) > br * 1.7 + 0.03;
      const near = skip ? null : prims.filter((p, n) => all[n] < dc + 2 * br + 0.2);
      for (let k = k0; k < Math.min(k0 + S, nz); k++)
        for (let j = j0; j < Math.min(j0 + S, ny); j++)
          for (let i = i0; i < Math.min(i0 + S, nx); i++)
            F[(k * ny + j) * nx + i] = skip ? dc : field(near, min[0] + i * h, min[1] + j * h, min[2] + k * h);
    }

    const cell = new Int32Array(nx * ny * nz).fill(-1);
    const verts = [], idx = [];
    const off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const v = new Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const base = (k * ny + j) * nx + i;
      let mask = 0;
      for (let c = 0; c < 8; c++) { v[c] = F[base + off[c]]; if (v[c] < 0) mask |= 1 << c; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of edges) {
        if ((v[a] < 0) === (v[b] < 0)) continue;
        const t = v[a] / (v[a] - v[b]);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t;
        sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
        sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
        n++;
      }
      cell[base] = verts.length / 3;
      verts.push(min[0] + (i + sx / n) * h, min[1] + (j + sy / n) * h, min[2] + (k + sz / n) * h);
    }
    const step = [1, nx, nx * ny];
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const base = (k * ny + j) * nx + i;
      const inside = F[base] < 0;
      for (let ax = 0; ax < 3; ax++) {
        if (inside === (F[base + step[ax]] < 0)) continue;
        const u = step[(ax + 1) % 3], w = step[(ax + 2) % 3];
        const a = cell[base - u - w], b = cell[base - w], c = cell[base], d = cell[base - u];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        if (inside) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
      }
    }
    const normals = new Float32Array(verts.length);
    const e = h * 0.5;
    for (let i = 0; i < verts.length; i += 3) {
      const x = verts[i], y = verts[i + 1], z = verts[i + 2];
      const near = prims.filter(p => dist(p, x, y, z) < 0.22);
      let gx = field(near, x + e, y, z) - field(near, x - e, y, z);
      let gy = field(near, x, y + e, z) - field(near, x, y - e, z);
      let gz = field(near, x, y, z + e) - field(near, x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      normals[i] = gx / l; normals[i + 1] = gy / l; normals[i + 2] = gz / l;
    }
    return { verts: new Float32Array(verts), normals, idx };
  }

  function addSkinAttributes(geo, prims, blend) {
    const pos = geo.attributes.position, n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const acc = new Float32Array(BONES.length);
    const d = new Float32Array(prims.length), t = new Float32Array(prims.length);
    for (let v = 0; v < n; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
      let dmin = 1e9;
      for (let i = 0; i < prims.length; i++) {
        d[i] = dist(prims[i], x, y, z); t[i] = prims[i].t;
        if (d[i] < dmin) dmin = d[i];
      }
      acc.fill(0);
      for (let i = 0; i < prims.length; i++) {
        const w = Math.exp(-(d[i] - dmin) / blend);
        if (w < 0.002) continue;
        const p = prims[i];
        if (p.bone.length === 1) acc[p.bone[0]] = Math.max(acc[p.bone[0]], w);
        else {
          const f = G.smooth(0.0, 1.0, t[i]);
          acc[p.bone[0]] = Math.max(acc[p.bone[0]], w * (1 - f));
          acc[p.bone[1]] = Math.max(acc[p.bone[1]], w * f);
        }
      }
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        let best = 0;
        for (let b = 1; b < acc.length; b++) if (acc[b] > acc[best]) best = b;
        si[v * 4 + c] = best; sw[v * 4 + c] = acc[best]; sum += acc[best]; acc[best] = 0;
      }
      for (let c = 0; c < 4; c++) sw[v * 4 + c] /= sum;
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }

  // ---------------------------------------------------------------- coat

  function coatMaterial(c) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
    const col = h => ({ value: new THREE.Color(h) });
    const uni = {
      uCell: { value: c.cell }, uSmall: { value: c.small }, uGap: { value: c.gap }, uWarp: { value: c.warp },
      uSeed: { value: c.seed }, uDark: col(c.dark), uMid: col(c.mid), uLight: col(c.light), uPlain: col(c.plain),
      uMuzzle: col(c.muzzle),
    };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCoat;\nvarying vec3 vBind;\nvarying vec3 vCoat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position; vCoat = aCoat;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vBind; varying vec3 vCoat;
uniform float uCell, uSmall, uGap, uWarp, uSeed;
uniform vec3 uDark, uMid, uLight, uPlain, uMuzzle;
${G.GLSL_NOISE}
// returns (distance to patch border in cell units, random value of patch, distance to patch centre)
vec3 patches(vec3 p){
  vec3 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0, id = 0.0; vec3 r1 = vec3(0.0), r2 = vec3(0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z); vec3 r = g + 0.12 + 0.76 * hash33(i + g + uSeed) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = r; id = hash13(i + g + uSeed * 1.7); }
    else if (d < d2) { d2 = d; r2 = r; }
  }
  float edge = dot(0.5 * (r1 + r2), normalize(r2 - r1));
  return vec3(edge, id, sqrt(d1));
}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 q = vBind;
  q.x = abs(q.x) + (q.x < 0.0 ? 7.31 : 0.0);
  vec3 wq = vec3(fbm3(q / uCell * 1.6 + uSeed), fbm3(q / uCell * 1.6 + 11.0), fbm3(q / uCell * 1.6 + 23.0)) - 0.44;
  vec3 wf = vec3(vnoise(q / uCell * 6.0), vnoise(q / uCell * 6.0 + 5.0), vnoise(q / uCell * 6.0 + 9.0)) - 0.5;
  vec3 pw = vBind + wq * uWarp * 1.6 + wf * uWarp * 0.45;
  float aa = fwidth(vBind.y) + fwidth(vBind.z) + fwidth(vBind.x);
  vec3 a = patches(pw / vec3(uCell, uCell * 1.08, uCell));
  vec3 b = patches(pw / uSmall);
  float ea = aa / uCell + 0.012, eb = aa / uSmall + 0.02;
  float big = smoothstep(uGap - ea, uGap + ea, a.x);
  float sml = smoothstep(uGap * 1.2 - eb, uGap * 1.2 + eb, b.x);
  float pat = mix(big, sml, vCoat.y);
  float id = mix(a.y, b.y, vCoat.y), rad = mix(a.z, b.z, vCoat.y);
  vec3 patchCol = mix(uDark, uMid, clamp(id * 0.7 + rad * 0.55 - 0.15 + (fbm3(vBind / uSmall * 1.5) - 0.44) * 0.9, 0.0, 1.0));
  vec3 base = mix(uPlain, uLight, vCoat.x);
  vec3 coat = mix(base, patchCol, pat * vCoat.x);
  coat = mix(coat, uMid, smoothstep(0.55, 0.8, vnoise(vBind * 42.0 + uSeed)) * (1.0 - vCoat.x) * 0.45);
  coat = mix(coat, uMuzzle, vCoat.z);
  // short hair: streaks along the body plus fine grain
  float hair = vnoise(vBind * vec3(190.0, 45.0, 190.0)) - 0.5;
  coat *= 1.0 + 0.22 * hair + 0.30 * (fbm3(vBind * 9.0 + uSeed) - 0.44);
  diffuseColor.rgb = coat;
}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * rim * 0.55;
}`);
    };
    m.customProgramCacheKey = () => 'coat';
    return m;
  }

  // x: patch strength, y: small-patch blend, z: dark muzzle
  function coatAttribute(geo, spec) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const out = new Float32Array(pos.count * 3);
    const p = new THREE.Vector3(), head = spec.neck[6];
    const headLen = head.distanceTo(spec.muzzle);
    const dir = spec.muzzle.clone().sub(head).normalize();
    const [f0, f1] = spec.coat.legFade;
    const belly = spec.legs.fl[1].y;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const nx = nor.getX(i), ny = nor.getY(i);
      let strength = G.smooth(f0, f1, p.y);
      let small = 1 - G.smooth(belly * 0.72, belly * 1.08, p.y);
      // pale belly and inner thighs
      if (p.y < belly * 1.22 && p.y > f0) {
        const inner = G.smooth(0.15, 0.8, -nx * Math.sign(p.x || 1)) * (1 - G.smooth(belly * 0.11, belly * 0.14, Math.abs(p.x)));
        const under = G.smooth(0.55, 0.95, -ny);
        strength *= 1 - 0.8 * Math.max(inner * (p.y < belly * 1.1 ? 1 : 0), under);
      }
      let muzzle = 0;
      const along = p.clone().sub(head).dot(dir) / headLen;
      if (p.distanceTo(head) < headLen * 1.4) {
        const k = G.smooth(-0.1, 0.35, along);
        small = Math.max(small, k);
        strength *= 1 - G.smooth(0.3, 0.68, along) * 0.95;
        muzzle = G.smooth(0.66, 0.93, along) * 0.92;
      }
      out[i * 3] = strength; out[i * 3 + 1] = G.clamp(small, 0, 1); out[i * 3 + 2] = muzzle;
    }
    geo.setAttribute('aCoat', new THREE.BufferAttribute(out, 3));
  }

  // ---------------------------------------------------------------- detail parts

  function mergeGeometries(list) {
    const pos = [], nor = [], idx = [];
    let base = 0;
    for (const g of list) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
      else for (let i = 0; i < p.count; i++) idx.push(base + i);
      base += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setIndex(idx);
    return out;
  }
  G.mergeGeometries = mergeGeometries;

  // Tube through points with per-point radius
  function tube(pts, radii, seg) {
    const pos = [], idx = [];
    const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
      u.set(1, 0, 0); if (Math.abs(t.x) > 0.9) u.set(0, 0, 1);
      u.addScaledVector(t, -u.dot(t)).normalize();
      w.crossVectors(t, u);
      for (let s = 0; s < seg; s++) {
        const a = s / seg * Math.PI * 2, r = radii[i];
        pos.push(pts[i].x + (u.x * Math.cos(a) + w.x * Math.sin(a)) * r,
          pts[i].y + (u.y * Math.cos(a) + w.y * Math.sin(a)) * r,
          pts[i].z + (u.z * Math.cos(a) + w.z * Math.sin(a)) * r);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < seg; s++) {
      const a = i * seg + s, b = i * seg + (s + 1) % seg;
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  G.tube = tube;

  function hoofGeometry(r, h, sole) {
    const g = new THREE.CylinderGeometry(r * 0.72, r, h, 28, 4, false);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i);
      const y = p.getY(i) + h / 2, f = y / h;
      const front = z > 0 ? z / r : 0;
      const cleft = Math.exp(-((x / (r * 0.13)) ** 2)) * front;
      z *= 1 + 0.22 * (1 - f) * front;
      z -= cleft * r * 0.28;
      z -= f * r * 0.22;
      p.setXYZ(i, x * 0.96 + sole.x, y + sole.y, z + sole.z);
    }
    g.computeVertexNormals();
    return g;
  }

  function earGeometry(len, w) {
    const nu = 14, nv = 12, pos = [], col = [], idx = [];
    const outer = new THREE.Color(0xb88a58), inner = new THREE.Color(0xd9b496), tip = new THREE.Color(0x4a2c18);
    const c = new THREE.Color();
    for (let side = 0; side < 2; side++) {
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const half = w * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.16 + u * 0.84)), 0.8);
        for (let j = 0; j <= nv; j++) {
          const v = j / nv * 2 - 1;
          const cup = v * v * half * 0.75;
          // local frame: x along the ear, y width, z opening direction
          pos.push(u * len, v * half * (1 - 0.15 * u), cup - (side ? 0 : (1 - v * v) * w * 0.2));
          c.copy(side ? inner : outer);
          if (side) c.lerp(outer, G.smooth(0.55, 0.95, Math.abs(v)));
          c.lerp(tip, G.smooth(0.78, 1, u));
          col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j, b = a + nv + 1;
        if (side) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---------------------------------------------------------------- assembly

  G.buildGiraffe = function (spec) {
    const prims = spec.prims.map(prepare);
    const mesh = polygonize(prims, spec.res);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(mesh.verts, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    geo.setIndex(mesh.idx);
    addSkinAttributes(geo, prims, spec.blend);
    coatAttribute(geo, spec);

    const group = new THREE.Group();
    const bones = BONES.map(() => {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      return b;
    });
    const skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    function skinned(g, m) {
      const s = new THREE.SkinnedMesh(g, m);
      s.bind(skeleton, new THREE.Matrix4());
      s.frustumCulled = false;
      s.castShadow = true;
      s.receiveShadow = true;
      group.add(s);
      return s;
    }
    skinned(geo, coatMaterial(spec.coat));

    const parts = {};
    function attach(name, g, m, shadow = true) {
      if (!parts[name]) {
        const p = new THREE.Group();
        p.matrixAutoUpdate = false;
        parts[name] = p;
        group.add(p);
      }
      const o = new THREE.Mesh(g, m);
      o.castShadow = shadow;
      o.receiveShadow = true;
      o.frustumCulled = false;
      parts[name].add(o);
      return o;
    }
    const std = (color, roughness = 0.8, extra) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness }, extra));
    const hoofMat = std(0x2c221b, 0.45), hornMat = std(0x8a5830, 0.95), hairDark = std(0x1d120b, 0.75),
      eyeMat = std(0x0d0705, 0.06), lidMat = std(0x6b4a30, 0.8), dark = std(0x120a07, 0.7);
    const earMat = std(0xffffff, 0.85, { vertexColors: true });

    for (const leg of LEGS) attach(leg + '3', hoofGeometry(spec.hoofR, spec.hoofH, spec.legs[leg][4]), hoofMat);

    const rnd = G.rng(Math.floor(spec.coat.seed * 100));
    const ears = [], lids = [];
    for (const s of [1, -1]) {
      const mir = v => new THREE.Vector3(v.x * s, v.y, v.z);
      const e = spec.eye, ep = mir(e.p);
      const ball = new THREE.SphereGeometry(e.r, 24, 18);
      ball.translate(ep.x, ep.y, ep.z);
      attach('head', ball, eyeMat);
      // upper lid with lashes and a lower lid
      for (const top of [true, false]) {
        const lid = new THREE.SphereGeometry(e.r * 1.13, 24, 8, 0, Math.PI * 2, 0, Math.PI * (top ? 0.36 : 0.26));
        if (!top) lid.rotateX(Math.PI);
        const holder = attach('head', lid, lidMat);
        holder.position.copy(ep);
        if (top) lids.push(holder);
      }
      const lashes = [];
      for (let i = 0; i < 16; i++) {
        const a = -1.2 + i / 15 * 2.4;
        const p0 = new THREE.Vector3(s * e.r * 0.85 * Math.cos(a * 0.6), e.r * 0.62, e.r * 0.82 * Math.sin(a)).add(ep);
        const d = new THREE.Vector3(s * Math.cos(a), 0.25 - rnd() * 0.25, Math.sin(a) * 0.8).normalize();
        const p1 = p0.clone().addScaledVector(d, e.r * 0.7);
        const p2 = p1.clone().addScaledVector(d, e.r * 0.5).add(new THREE.Vector3(0, -e.r * 0.25, 0));
        lashes.push(tube([p0, p1, p2], [e.r * 0.05, e.r * 0.035, e.r * 0.008], 4));
      }
      attach('head', mergeGeometries(lashes), dark, false);

      const nostril = new THREE.SphereGeometry(spec.nostril.r, 14, 10);
      nostril.scale(0.65, 0.8, 1.35);
      nostril.rotateX(0.5);
      const np = mir(spec.nostril.p);
      nostril.translate(np.x, np.y, np.z);
      attach('head', nostril, dark);

      const h = spec.horn, ha = mir(h.a), hb = mir(h.b);
      const mid = ha.clone().lerp(hb, 0.5);
      attach('head', tube([ha, mid, hb], [h.r * 1.35, h.r, h.r * 0.95], 14), hornMat);
      const knob = new THREE.SphereGeometry(h.knob, 16, 12);
      knob.translate(hb.x, hb.y, hb.z);
      attach('head', knob, hairDark);
      const tufts = [];
      for (let i = 0; i < (h.hairy || 24); i++) {
        const d = new THREE.Vector3(rnd() - 0.5, rnd() * 0.9, rnd() - 0.5).normalize();
        const p0 = hb.clone().addScaledVector(d, h.knob * 0.6);
        const p1 = p0.clone().addScaledVector(d, h.knob * (h.hairy ? 2.4 : 0.9));
        tufts.push(tube([p0, p1], [h.knob * 0.14, h.knob * 0.02], 3));
      }
      attach('head', mergeGeometries(tufts), hairDark);

      const er = spec.ear, root = mir(er.p);
      const eg = earGeometry(er.len, er.w);
      const x = mir(er.dir).normalize();
      const z = new THREE.Vector3(s * 0.7, -0.1, 0.75);
      z.addScaledVector(x, -z.dot(x)).normalize();
      const y = new THREE.Vector3().crossVectors(z, x);
      eg.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
      const ear = attach('head', eg, earMat);
      ear.position.copy(root);
      ears.push(ear);
    }
    // mouth line
    {
      const m = spec.muzzle, head = spec.neck[6];
      const fwd = m.clone().sub(head).normalize();
      const r = head.distanceTo(m) * 0.1;
      for (const s of [1, -1]) {
        const a = m.clone().addScaledVector(fwd, -r * 0.25);
        const b = m.clone().addScaledVector(fwd, -r * 1.3).add(new THREE.Vector3(s * r * 0.88, -r * 0.12, 0));
        const c = m.clone().addScaledVector(fwd, -r * 2.8).add(new THREE.Vector3(s * r * 0.98, -r * 0.30, 0));
        attach('head', tube([a, b, c], [r * 0.08, r * 0.1, r * 0.03], 6), dark, false);
      }
    }

    // mane: tufts of hair along the crest of the neck, skinned with the neck
    {
      const mn = spec.mane, neckPts = spec.neck, strands = [];
      const front = prims;
      const p = new THREE.Vector3();
      for (let i = 0; i < mn.n; i++) {
        const u = i / mn.n * 6.1, k = Math.min(5, Math.floor(u)), f = u - k;
        const a = neckPts[k], b = neckPts[k + 1];
        const axisPt = a.clone().lerp(b, f);
        const t = b.clone().sub(a).normalize();
        const back = new THREE.Vector3(0, t.z, -t.y);
        const sideOff = (rnd() - 0.5) * mn.w * 1.6;
        // march out of the body to find the surface
        let r = 0;
        for (; r < 0.6; r += 0.006) {
          p.copy(axisPt).addScaledVector(back, r); p.x = sideOff;
          if (field(front, p.x, p.y, p.z) > -0.006) break;
        }
        const len = mn.h * (0.7 + 0.5 * rnd()) * (1 - 0.35 * G.smooth(4.5, 6.1, u));
        const d = back.clone().addScaledVector(t, -0.25 + rnd() * 0.3);
        d.x += (rnd() - 0.5) * 0.45;
        d.normalize();
        const p0 = p.clone().addScaledVector(back, -0.008);
        const p1 = p0.clone().addScaledVector(d, len * 0.55);
        const p2 = p0.clone().addScaledVector(d, len);
        strands.push(tube([p0, p1, p2], [mn.w * 0.42, mn.w * 0.3, mn.w * 0.04], 4));
      }
      const g = mergeGeometries(strands);
      addSkinAttributes(g, prims, spec.blend);
      skinned(g, std(mn.color, 0.9));
    }

    // tail and tuft
    for (let i = 0; i < 3; i++) {
      const a = spec.tail[i], b = spec.tail[i + 1];
      const r0 = spec.tailR[i], r1 = i < 2 ? spec.tailR[i + 1] : spec.tailR[2] * 0.8;
      const g = tube([a.clone().lerp(b, -0.06), a.clone().lerp(b, 0.5), b], [r0, (r0 + r1) / 2, r1], 12);
      attach('t' + i, g, std(spec.coat.plain, 0.9));
    }
    {
      const strands = [], tip = spec.tail[3], start = spec.tail[2], tf = spec.tuft;
      for (let i = 0; i < tf.n; i++) {
        const f = rnd();
        const p0 = start.clone().lerp(tip, 0.55 + 0.45 * f);
        const a = rnd() * 6.283, sp = rnd() * 0.22;
        const l = tf.len * (0.55 + 0.6 * rnd());
        const p1 = p0.clone().add(new THREE.Vector3(Math.cos(a) * sp * l * 0.8, -l * 0.5, Math.sin(a) * sp * l * 0.8));
        const p2 = p1.clone().add(new THREE.Vector3(Math.cos(a) * sp * l * 0.2, -l * 0.5, Math.sin(a) * sp * l * 0.2));
        strands.push(tube([p0, p1, p2], [tf.r, tf.r * 0.8, tf.r * 0.15], 3));
      }
      attach('t2', mergeGeometries(strands), hairDark);
    }

    return {
      group, spec, bones, ears, lids, parts,
      apply(matrices) {
        for (let i = 0; i < matrices.length; i++) bones[i].matrixWorld.copy(matrices[i]);
        for (const name in parts) {
          parts[name].matrix.copy(matrices[B[name]]);
          parts[name].matrixWorldNeedsUpdate = true;
        }
      },
    };
  };
})();
