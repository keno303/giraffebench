'use strict';
// Builds a skinned giraffe from anatomical measurements. The body is a signed distance field made of
// lofts (muscle and bone masses), polygonised once at start-up.
// Bind space: +x forward, +y up, +z the animal's right, soles on y = 0.

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- measurements: mother and calf are specified independently ----------
const ADULT = {
  seed: 1207, hair: 1,
  trunk: [ // x, top, bottom, half width
    [-1.00, 2.17, 1.96, 0.05], [-0.92, 2.27, 1.82, 0.15], [-0.78, 2.36, 1.70, 0.245], [-0.58, 2.42, 1.65, 0.30], [-0.32, 2.46, 1.60, 0.335], [-0.04, 2.52, 1.50, 0.36],
    [0.22, 2.64, 1.45, 0.345], [0.44, 2.78, 1.47, 0.30], [0.62, 2.76, 1.58, 0.255], [0.78, 2.62, 1.76, 0.19], [0.88, 2.46, 1.95, 0.11]],
  neck: { root: [0.50, 2.36], len: 1.92, elev: 45, n: 10, r: [ // fraction, dorsal, ventral, side
    [0, 0.34, 0.40, 0.20], [0.12, 0.30, 0.32, 0.18], [0.25, 0.235, 0.24, 0.148], [0.42, 0.178, 0.185, 0.122], [0.62, 0.142, 0.145, 0.105], [0.82, 0.120, 0.120, 0.092], [0.95, 0.112, 0.115, 0.088], [1.02, 0.10, 0.11, 0.085]] },
  head: { pitch: -35, len: 0.62,
    skull: [[-0.10, 0, 0.05, 0.07, 0.06], [-0.02, 0, 0.095, 0.10, 0.092], [0.08, 0, 0.118, 0.10, 0.104], [0.17, 0, 0.112, 0.09, 0.100], [0.27, 0, 0.083, 0.075, 0.078], [0.38, 0, 0.060, 0.058, 0.060], [0.48, 0, 0.050, 0.050, 0.054], [0.57, 0, 0.050, 0.048, 0.060], [0.63, -0.005, 0.040, 0.042, 0.053]],
    jaw: [[0.02, -0.095, 0.04, 0.055, 0.050], [0.10, -0.105, 0.045, 0.058, 0.060], [0.22, -0.088, 0.035, 0.040, 0.050], [0.36, -0.070, 0.026, 0.026, 0.036], [0.50, -0.064, 0.024, 0.024, 0.036], [0.585, -0.060, 0.022, 0.024, 0.040]],
    eye: [0.165, 0.036, 0.086], eyeR: 0.030, horn: { from: [0.045, 0.085, 0.046], to: [-0.035, 0.275, 0.068], r: [0.027, 0.021, 0.027] }, bump: [0.215, 0.092, 0.042],
    nostril: [0.605, 0.018, 0.040], ear: { root: [-0.01, 0.045, 0.088], len: 0.215, w: 0.052, droop: 0.12 }, lip: [0.575, -0.085] },
  fore: { z: 0.215, zf: 0.19, scap: [0.42, 2.50], pivot: [0.40, 1.72], knee: [0.45, 0.965], fet: [0.44, 0.285], foot: 0.51, toe: 0.137, hoofTop: 0.115, hoof: [0.135, 0.11, 0.098] },
  hind: { z: 0.17, zf: 0.185, pivot: [-0.60, 2.06], stifle: [-0.42, 1.62], hock: [-0.81, 1.03], fet: [-0.73, 0.285], foot: -0.66, toe: 0.132, hoofTop: 0.11, hoof: [0.13, 0.105, 0.092] },
  r: { // fraction along the segment, front, back, side
    shoulder: [[-0.1, 0.10, 0.12, 0.06], [0.25, 0.15, 0.19, 0.095], [0.65, 0.155, 0.19, 0.115], [1.05, 0.12, 0.15, 0.10]],
    upperArm: [[0, 0.13, 0.14, 0.11], [0.6, 0.12, 0.135, 0.10], [1.1, 0.095, 0.115, 0.085]],
    forearm: [[-0.05, 0.110, 0.125, 0.092], [0.22, 0.098, 0.100, 0.080], [0.5, 0.074, 0.074, 0.062], [0.78, 0.058, 0.060, 0.052], [0.93, 0.064, 0.060, 0.058], [1.04, 0.062, 0.058, 0.057]],
    foreCannon: [[-0.04, 0.062, 0.062, 0.057], [0.12, 0.050, 0.054, 0.050], [0.35, 0.040, 0.046, 0.041], [0.75, 0.039, 0.044, 0.040], [0.95, 0.047, 0.054, 0.049], [1.03, 0.045, 0.052, 0.047]],
    thigh: [[-0.35, 0.16, 0.18, 0.09], [0.1, 0.24, 0.27, 0.135], [0.55, 0.20, 0.25, 0.135], [1.05, 0.135, 0.15, 0.105]],
    ham: [[0, 0.13, 0.13, 0.10], [0.5, 0.14, 0.13, 0.10], [1, 0.08, 0.08, 0.06]],
    gaskin: [[-0.05, 0.125, 0.145, 0.098], [0.25, 0.102, 0.115, 0.082], [0.6, 0.064, 0.070, 0.055], [0.88, 0.052, 0.058, 0.048], [1.03, 0.056, 0.056, 0.050]],
    hindCannon: [[-0.05, 0.058, 0.070, 0.052], [0.12, 0.050, 0.058, 0.048], [0.4, 0.040, 0.046, 0.039], [0.78, 0.039, 0.045, 0.039], [0.95, 0.046, 0.054, 0.047], [1.03, 0.044, 0.052, 0.046]],
    pastern: [[-0.1, 0.043, 0.050, 0.046], [0.5, 0.044, 0.050, 0.046], [1.1, 0.055, 0.060, 0.056]],
    hockPoint: 0.036, heel: 0.03,
  },
  tail: { root: [-0.965, 2.16], len: 0.95, r: [0.042, 0.014], tuft: 0.42 },
  mane: 0.072,
  coat: { cell: 0.255, line: 0.0125, cream: 0xe2c594, patch: [0x7c4320, 0x5f3016, 0x935429], stocking: 0xe6d0a8, belly: 0xe8d6b4, core: 0.62, rag: 0.006 },
};

const CALF = {
  seed: 88, hair: 0.62,
  trunk: [
    [-0.50, 1.335, 1.20, 0.035], [-0.455, 1.40, 1.11, 0.090], [-0.37, 1.445, 1.05, 0.128], [-0.25, 1.47, 1.035, 0.148], [-0.10, 1.485, 1.02, 0.160], [0.06, 1.515, 0.995, 0.162],
    [0.20, 1.565, 0.985, 0.152], [0.31, 1.60, 1.00, 0.134], [0.40, 1.575, 1.06, 0.112], [0.48, 1.49, 1.16, 0.078], [0.525, 1.41, 1.25, 0.045]],
  neck: { root: [0.30, 1.375], len: 0.80, elev: 45, n: 8, r: [
    [0, 0.175, 0.20, 0.105], [0.14, 0.145, 0.155, 0.090], [0.3, 0.108, 0.112, 0.074], [0.5, 0.086, 0.088, 0.063], [0.75, 0.073, 0.074, 0.056], [0.95, 0.069, 0.072, 0.055], [1.03, 0.063, 0.07, 0.054]] },
  head: { pitch: -35, len: 0.335,
    skull: [[-0.075, 0, 0.040, 0.05, 0.045], [-0.02, 0, 0.078, 0.070, 0.072], [0.045, 0, 0.090, 0.070, 0.080], [0.105, 0, 0.080, 0.062, 0.074], [0.165, 0, 0.056, 0.050, 0.055], [0.225, 0, 0.042, 0.040, 0.043], [0.28, 0, 0.037, 0.034, 0.041], [0.325, -0.004, 0.028, 0.030, 0.036]],
    jaw: [[0.01, -0.062, 0.03, 0.036, 0.034], [0.06, -0.068, 0.03, 0.036, 0.040], [0.13, -0.056, 0.024, 0.026, 0.033], [0.21, -0.046, 0.018, 0.018, 0.026], [0.30, -0.042, 0.016, 0.017, 0.028]],
    eye: [0.098, 0.020, 0.066], eyeR: 0.0255, horn: { from: [0.03, 0.065, 0.034], to: [-0.018, 0.135, 0.047], r: [0.016, 0.011, 0.013] }, bump: [0.12, 0.062, 0.025],
    nostril: [0.312, 0.012, 0.028], ear: { root: [-0.012, 0.030, 0.066], len: 0.172, w: 0.043, droop: 0.2 }, lip: [0.30, -0.058] },
  fore: { z: 0.105, zf: 0.10, scap: [0.29, 1.46], pivot: [0.265, 1.085], knee: [0.30, 0.625], fet: [0.29, 0.185], foot: 0.335, toe: 0.071, hoofTop: 0.07, hoof: [0.070, 0.058, 0.050] },
  hind: { z: 0.088, zf: 0.10, pivot: [-0.30, 1.265], stifle: [-0.19, 1.02], hock: [-0.42, 0.665], fet: [-0.37, 0.185], foot: -0.325, toe: 0.069, hoofTop: 0.07, hoof: [0.068, 0.056, 0.048] },
  r: {
    shoulder: [[-0.1, 0.05, 0.06, 0.03], [0.25, 0.075, 0.092, 0.045], [0.65, 0.075, 0.090, 0.054], [1.05, 0.058, 0.070, 0.046]],
    upperArm: [[0, 0.062, 0.066, 0.052], [0.6, 0.056, 0.062, 0.047], [1.1, 0.045, 0.054, 0.041]],
    forearm: [[-0.05, 0.052, 0.058, 0.043], [0.22, 0.045, 0.047, 0.038], [0.5, 0.034, 0.035, 0.030], [0.78, 0.030, 0.031, 0.028], [0.93, 0.041, 0.037, 0.037], [1.04, 0.040, 0.036, 0.037]],
    foreCannon: [[-0.04, 0.040, 0.038, 0.037], [0.13, 0.029, 0.031, 0.029], [0.35, 0.0225, 0.026, 0.0235], [0.75, 0.0225, 0.0255, 0.0235], [0.95, 0.031, 0.035, 0.033], [1.03, 0.030, 0.034, 0.032]],
    thigh: [[-0.35, 0.075, 0.085, 0.045], [0.1, 0.108, 0.125, 0.064], [0.55, 0.088, 0.112, 0.064], [1.05, 0.062, 0.068, 0.050]],
    ham: [[0, 0.06, 0.06, 0.045], [0.5, 0.062, 0.058, 0.045], [1, 0.036, 0.036, 0.028]],
    gaskin: [[-0.05, 0.058, 0.066, 0.046], [0.25, 0.046, 0.052, 0.038], [0.6, 0.030, 0.034, 0.028], [0.88, 0.028, 0.033, 0.027], [1.03, 0.034, 0.035, 0.032]],
    hindCannon: [[-0.05, 0.036, 0.043, 0.033], [0.12, 0.029, 0.034, 0.029], [0.4, 0.0225, 0.026, 0.0225], [0.78, 0.0225, 0.0255, 0.0225], [0.95, 0.030, 0.035, 0.032], [1.03, 0.029, 0.034, 0.031]],
    pastern: [[-0.1, 0.028, 0.032, 0.030], [0.5, 0.027, 0.031, 0.029], [1.1, 0.034, 0.037, 0.034]],
    hockPoint: 0.022, heel: 0.018,
  },
  tail: { root: [-0.485, 1.325], len: 0.42, r: [0.022, 0.008], tuft: 0.17 },
  mane: 0.040,
  coat: { cell: 0.118, line: 0.0085, cream: 0xf0d9ad, patch: [0xb0703a, 0x9a5d2d, 0xc4854c], stocking: 0xf1e0c0, belly: 0xf3e5ca, core: 0.86, rag: 0.0045 },
};

// ---------- distance field ----------
const LUT = 48;
function loft(bone, k, ox, oy, oz, ax, ay, stations, sigma) {
  // stations: [t along axis, offset along up, rUp, rDown, rSide]; up = axis rotated +90 degrees in the xy plane
  const t0 = stations[0][0], t1 = stations[stations.length - 1][0], lut = new Float32Array((LUT + 1) * 4);
  let maxR = 0;
  const n = stations.length;
  for (let i = 0, s = 0; i <= LUT; i++) {
    const t = lerp(t0, t1, i / LUT);
    while (s < n - 2 && t > stations[s + 1][0]) s++;
    const a = stations[s], b = stations[s + 1], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1);
    for (let c = 0; c < 4; c++) {
      const tan = (j) => j === 0 ? (stations[1][c + 1] - stations[0][c + 1]) / (stations[1][0] - stations[0][0])
        : j === n - 1 ? (stations[j][c + 1] - stations[j - 1][c + 1]) / (stations[j][0] - stations[j - 1][0])
        : (stations[j + 1][c + 1] - stations[j - 1][c + 1]) / (stations[j + 1][0] - stations[j - 1][0]);
      const u2 = u * u, u3 = u2 * u;
      lut[i * 4 + c] = (2 * u3 - 3 * u2 + 1) * a[c + 1] + (u3 - 2 * u2 + u) * h * tan(s) + (3 * u2 - 2 * u3) * b[c + 1] + (u3 - u2) * h * tan(s + 1);
    }
    maxR = Math.max(maxR, Math.abs(lut[i * 4]) + Math.max(lut[i * 4 + 1], lut[i * 4 + 2], lut[i * 4 + 3]));
  }
  const m = (t0 + t1) / 2, inv = LUT / (t1 - t0);
  return {
    bone, k, sigma, cx: ox + ax * m, cy: oy + ay * m, cz: oz, R: (t1 - t0) / 2 + maxR,
    along: (x, y) => (x - ox) * ax + (y - oy) * ay,
    d(x, y, z) {
      const px = x - ox, py = y - oy, t = px * ax + py * ay;
      let f = (t - t0) * inv, ex = 0;
      if (f < 0) { ex = t0 - t; f = 0; } else if (f > LUT) { ex = t - t1; f = LUT; }
      let i = f | 0; if (i >= LUT) i = LUT - 1;
      const u = f - i, j = i * 4, L = lut;
      const off = L[j] + (L[j + 4] - L[j]) * u, pn = -px * ay + py * ax - off, ps = z - oz, q = pn > 0 ? 1 : 2;
      const rn = L[j + q] + (L[j + 4 + q] - L[j + q]) * u, rs = L[j + 3] + (L[j + 7] - L[j + 3]) * u, rc = Math.min(rn, rs) * 0.7;
      const a = pn / rn, b = ps / rs, c = ex / rc, k0 = Math.sqrt(a * a + b * b + c * c);
      if (k0 < 1e-4) return -Math.min(rn, rs);
      const k1 = Math.sqrt((a / rn) ** 2 + (b / rs) ** 2 + (c / rc) ** 2);
      return k0 < 0.5 ? (k0 - 1) * Math.min(rn, rs) : k0 * (k0 - 1) / k1;
    },
  };
}
function ball(bone, k, x0, y0, z0, r, rx = r, ry = r, rz = r, sigma) {
  return {
    bone, k, sigma, cx: x0, cy: y0, cz: z0, R: Math.max(rx, ry, rz),
    d(x, y, z) {
      const a = (x - x0) / rx, b = (y - y0) / ry, c = (z - z0) / rz, k0 = Math.sqrt(a * a + b * b + c * c);
      if (k0 < 0.05) return -Math.min(rx, ry, rz);
      return k0 * (k0 - 1) / Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
    },
  };
}
function field(list, x, y, z) {
  let d = 1e3;
  for (let i = 0; i < list.length; i++) {
    const p = list[i], e = p.d(x, y, z);
    if (p.sub) { d = Math.max(d, -e); continue; }
    const h = Math.max(p.k - Math.abs(d - e), 0) / p.k;
    d = Math.min(d, e) - h * h * p.k * 0.25;
  }
  return Math.max(d, -y);
}

function buildBody(S) {
  const prims = [], carve = [], piv = {}, scale = S.hair, deg = Math.PI / 180;
  const N = S.neck, H = S.head, na = N.elev * deg, segLen = N.len / N.n;
  const nx = Math.cos(na), ny = Math.sin(na), hx = Math.cos(H.pitch * deg), hy = Math.sin(H.pitch * deg);
  const H0 = [N.root[0] + nx * N.len, N.root[1] + ny * N.len];
  const headPt = (a, b, c) => [H0[0] + hx * a - hy * b, H0[1] + hy * a + hx * b, c];

  piv.pelvis = [S.hind.pivot[0], S.hind.pivot[1], 0];
  piv.chest = [S.fore.scap[0], S.hind.pivot[1], 0];
  const xa = S.hind.pivot[0] * 0.75, xb = S.fore.pivot[0] * 0.9;
  prims.push(loft((x) => { const w = sstep(xa, xb, x); return [['pelvis', 1 - w], ['chest', w]]; }, 0.05 * scale, 0, 0, 0, 1, 0,
    S.trunk.map(([x, t, b, w]) => { const c = lerp(b, t, 0.47); return [x, c, t - c, c - b, w]; }), 0.05 * scale));

  for (let i = 0; i < N.n; i++) piv['neck' + i] = [N.root[0] + nx * segLen * i, N.root[1] + ny * segLen * i, 0];
  prims.push(loft((x, y, t) => {
    const f = clamp(t / segLen - 0.5, 0, N.n - 1), i = Math.min(Math.floor(f), N.n - 2), u = sstep(0, 1, f - i), c = 1 - sstep(-0.04 * N.len, 0.2 * N.len, t);
    return [['chest', c], ['neck' + i, (1 - u) * (1 - c)], ['neck' + (i + 1), u * (1 - c)]];
  }, 0.16 * scale, N.root[0], N.root[1], 0, nx, ny, N.r.map(([f, d, v, s]) => [f * N.len, 0, d, v, s]), 0.05 * scale));

  piv.head = [H0[0], H0[1], 0];
  piv.jaw = headPt(0.02, H.jaw[0][1] * 0.7, 0);
  const sg = 0.03 * scale;
  prims.push(loft('head', 0.06 * scale, H0[0], H0[1], 0, hx, hy, H.skull, sg));
  prims.push(loft('jaw', 0.02 * scale, H0[0], H0[1], 0, hx, hy, H.jaw, sg * 0.35));
  for (const s of [-1, 1]) {
    const e = headPt(H.eye[0], H.eye[1], s * (H.eye[2] - H.eyeR * 0.42));
    prims.push(ball('head', 0.02 * scale, e[0], e[1], e[2], H.eyeR * 1.2, undefined, undefined, undefined, sg));
    const brow = headPt(H.eye[0] - 0.01, H.eye[1] + H.eyeR * 0.95, s * (H.eye[2] - H.eyeR * 0.45));
    prims.push(ball('head', 0.025 * scale, brow[0], brow[1], brow[2], H.eyeR * 0.95, H.eyeR * 1.6, H.eyeR * 0.7, H.eyeR * 0.95, sg));
    const h0 = headPt(...H.horn.from), h1 = headPt(...H.horn.to), r = H.horn.r;
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, rr = u < 0.6 ? lerp(r[0], r[1], u / 0.6) : lerp(r[1], r[2], sstep(0.6, 0.95, u));
      prims.push(ball('head', 0.016 * scale, lerp(h0[0], h1[0], u), lerp(h0[1], h1[1], u), s * lerp(H.horn.from[2], H.horn.to[2], Math.sqrt(u)), rr, undefined, undefined, undefined, sg));
    }
    const nn = headPt(H.nostril[0], H.nostril[1], s * (H.nostril[2] + 0.012 * scale));
    const c = ball('head', 0.01, nn[0], nn[1], nn[2], 0.016 * scale, 0.02 * scale, 0.011 * scale, 0.012 * scale); c.sub = true; carve.push(c);
  }
  const bp = headPt(H.bump[0], H.bump[1] - H.bump[2] * 0.55, 0);
  prims.push(ball('head', 0.05 * scale, bp[0], bp[1], 0, H.bump[2], H.bump[2] * 1.5, H.bump[2], H.bump[2] * 1.05, sg));

  const legs = {};
  const seg = (bone, k, a, b, z, st, sigma) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    prims.push(loft(bone, k, a[0], a[1], z, dx / l, dy / l, st.map(([f, u, d, w]) => [f * l, 0, u, d, w]), sigma));
  };
  for (const side of [-1, 1]) {
    const LR = side < 0 ? 'L' : 'R', F = S.fore, B = S.hind, R = S.r, k = 0.05 * scale, s2 = 0.018 * scale, s3 = 0.045 * scale;
    const f = 'F' + LR, h = 'H' + LR, zf = side * F.zf, zb = side * B.zf;
    const add = (n, p, z) => { piv[n] = [p[0], p[1], z]; };
    add(f + 'scap', F.scap, side * F.z); add(f + 'up', F.pivot, side * F.z); add(f + 'can', F.knee, zf); add(f + 'foot', F.fet, zf);
    add(h + 'fem', B.pivot, side * B.z); add(h + 'gas', B.stifle, side * (B.z + 0.03 * scale)); add(h + 'can', B.hock, zb); add(h + 'foot', B.fet, zb);
    const sh = [F.pivot[0] + 0.13 * scale, F.pivot[1] + 0.33 * scale];
    seg(f + 'scap', 0.10 * scale, F.scap, sh, side * F.z * 0.93, R.shoulder, s3);
    seg(f + 'scap', 0.09 * scale, sh, F.pivot, side * F.z * 1.02, R.upperArm, s3);
    seg(f + 'up', k, F.pivot, F.knee, side * lerp(F.z, F.zf, 0.6), R.forearm, s2);
    seg(f + 'can', k * 0.6, F.knee, F.fet, zf, R.foreCannon, s2);
    seg(f + 'foot', k * 0.6, F.fet, [F.foot - 0.02 * scale, F.hoofTop], zf, R.pastern, s2);
    seg(h + 'fem', 0.12 * scale, B.pivot, B.stifle, side * (B.z + 0.012 * scale), R.thigh, s3);
    seg(h + 'fem', 0.12 * scale, [B.pivot[0] - 0.17 * scale, B.pivot[1] + 0.02], [B.stifle[0] - 0.20 * scale, B.stifle[1] + 0.02], side * B.z * 0.92, R.ham, s3);
    seg(h + 'gas', 0.06 * scale, B.stifle, B.hock, side * lerp(B.z + 0.03 * scale, B.zf, 0.55), R.gaskin, s2 * 1.4);
    prims.push(ball(h + 'can', 0.035 * scale, B.hock[0] - R.hockPoint * 1.5, B.hock[1] + R.hockPoint * 0.9, zb, R.hockPoint, undefined, undefined, undefined, s2));
    seg(h + 'can', k * 0.6, B.hock, B.fet, zb, R.hindCannon, s2);
    seg(h + 'foot', k * 0.6, B.fet, [B.foot - 0.02 * scale, B.hoofTop], zb, R.pastern, s2);
    for (const [bn, L, z] of [[f, F, zf], [h, B, zb]]) {
      const [toe, heel, w] = L.hoof, y = L.hoofTop;
      prims.push(ball(bn + 'foot', 0.02 * scale, L.fet[0] - R.heel * 1.6, L.fet[1] - R.heel * 1.5, z, R.heel, undefined, undefined, undefined, s2));
      prims.push(loft(bn + 'foot', 0.012 * scale, L.foot, y, z, 0, -1, [[0, 0, toe * 0.62, heel * 0.72, w * 0.72], [y * 0.5, 0, toe * 0.82, heel * 0.86, w * 0.87], [y, 0, toe, heel, w], [y * 1.6, 0, toe * 1.04, heel * 1.04, w * 1.04]], s2));
      const c = ball(bn + 'foot', 0.01, L.foot + toe, y * 0.2, z, 1, toe * 0.55, y * 0.75, 0.011 * scale + 0.002); c.sub = true; carve.push(c);
    }
    legs[f] = F; legs[h] = B;
  }
  const T = S.tail, tn = 6;
  for (let i = 0; i < tn; i++) piv['tail' + i] = [T.root[0], T.root[1] - T.len * i / tn, 0];
  for (const LR of ['L', 'R']) piv['ear' + LR] = headPt(H.ear.root[0], H.ear.root[1], (LR === 'L' ? -1 : 1) * H.ear.root[2]);
  return { prims: prims.concat(carve), piv, H0, headPt, hdir: [hx, hy], ndir: [nx, ny], segLen };
}

// ---------- polygonising (surface nets) ----------
function polygonise(prims, box, h, skip, emit) {
  const [x0, y0, z0, x1, y1, z1] = box, nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1;
  const B = 6, val = new Float32Array(nx * ny * nz).fill(1), bx = Math.ceil(nx / B), by = Math.ceil(ny / B), bz = Math.ceil(nz / B), lists = new Array(bx * by * bz);
  const rad = B * h * 0.87;
  for (let c = 0; c < bz; c++) for (let b = 0; b < by; b++) for (let a = 0; a < bx; a++) {
    const cx = x0 + (a + 0.5) * B * h, cy = y0 + (b + 0.5) * B * h, cz = z0 + (c + 0.5) * B * h;
    const near = prims.filter((p) => Math.hypot(p.cx - cx, p.cy - cy, p.cz - cz) < p.R + rad + 0.16 && (p.sub || p.d(cx, cy, cz) < rad * 1.6 + 0.16));
    lists[a + bx * (b + by * c)] = near;
    const d = near.length ? field(near, cx, cy, cz) : 1, flat = Math.abs(d) > rad * 2.4 + 0.02;
    for (let k = c * B; k < Math.min(nz, c * B + B); k++) for (let j = b * B; j < Math.min(ny, b * B + B); j++) for (let i = a * B; i < Math.min(nx, a * B + B); i++)
      val[i + nx * (j + ny * k)] = flat ? d : field(near, x0 + i * h, y0 + j * h, z0 + k * h);
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cn = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k);
    let m = 0;
    for (let c = 0; c < 8; c++) { cn[c] = val[o + (c & 1) + (c >> 1 & 1) * nx + (c >> 2) * nx * ny]; if (cn[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) if ((m >> a & 1) !== (m >> b & 1)) {
      const t = cn[a] / (cn[a] - cn[b]);
      sx += lerp(a & 1, b & 1, t); sy += lerp(a >> 1 & 1, b >> 1 & 1, t); sz += lerp(a >> 2, b >> 2, t); n++;
    }
    const x = x0 + (i + sx / n) * h, y = y0 + (j + sy / n) * h, z = z0 + (k + sz / n) * h;
    if (skip && skip(x, y, z)) continue;
    vid[o] = emit.vertex(x, y, z, lists[Math.floor(i / B) + bx * (Math.floor(j / B) + by * Math.floor(k / B))]);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) emit.index.push(a, c, b, a, d, c); else emit.index.push(a, b, c, a, c, d); };
  const X = 1, Y = nx, Z = nx * ny;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = i + nx * (j + ny * k), v = val[o] < 0;
    if (v !== val[o + X] < 0) quad(vid[o - Y - Z], vid[o - Z], vid[o], vid[o - Y], !v);
    if (v !== val[o + Y] < 0) quad(vid[o - X - Z], vid[o - X], vid[o], vid[o - Z], !v);
    if (v !== val[o + Z] < 0) quad(vid[o - X - Y], vid[o - Y], vid[o], vid[o - X], !v);
  }
}

// ---------- giraffe ----------
class Giraffe {
  constructor(S) {
    this.S = S;
    const B = this.body = buildBody(S), k = S.hair, rnd = makeRandom(S.seed);
    this.names = Object.keys(B.piv);
    this.id = Object.fromEntries(this.names.map((n, i) => [n, i]));
    this.bones = this.names.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.set(...B.piv[n]); return b; });
    this.bone = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    const inv = this.names.map((n) => new THREE.Matrix4().makeTranslation(-B.piv[n][0], -B.piv[n][1], -B.piv[n][2]));
    this.group = new THREE.Group();
    this.bones.forEach((b) => this.group.add(b));
    this.skeleton = new THREE.Skeleton(this.bones, inv);

    const pos = [], nrm = [], si = [], sw = [], index = [];
    const eps = 0.0015;
    const emit = { index, vertex: (x, y, z, list) => {
      let gx = 0, gy = 1, gz = 0;
      for (let it = 0; it < 3; it++) {
        const d = field(list, x, y, z);
        gx = field(list, x + eps, y, z) - field(list, x - eps, y, z); gy = field(list, x, y + eps, z) - field(list, x, y - eps, z); gz = field(list, x, y, z + eps) - field(list, x, y, z - eps);
        const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
        if (it < 2) { const st = clamp(d * 2 * eps / l, -0.01 * k, 0.01 * k); x -= gx * st; y -= gy * st; z -= gz * st; }
      }
      pos.push(x, Math.max(0, y), z); nrm.push(gx, gy, gz);
      this.pushWeights(list, x, y, z, si, sw);
      return pos.length / 3 - 1;
    } };
    const F = S.fore, Hd = S.head, w = S.trunk.reduce((m, s) => Math.max(m, s[3]), 0) + 0.06, yl = F.pivot[1] - 0.06 * k, zl = F.zf + 0.13 * k;
    const xMin = S.hind.hock[0] - 0.22 * k, xMax = F.foot + 0.22 * k;
    const H0 = B.H0, r = Hd.len, hb = [H0[0] - 0.12 * k, H0[1] - r * 0.78, -0.17 * k, H0[0] + r * 1.05, H0[1] + r * 0.75, 0.17 * k];
    const inside = (b, m) => (x, y, z) => x > b[0] + m && x < b[3] - m && y > b[1] + m && y < b[4] - m && z > b[2] + m && z < b[5] - m;
    const inHead = inside(hb, 0.035 * k);
    polygonise(B.prims, [S.trunk[0][0] - 0.1, yl - 0.05 * k, -w, H0[0] + 0.3 * k, H0[1] + 0.25 * k, w], 0.02 * lerp(1, k, 0.9), inHead, emit);
    polygonise(B.prims, [xMin, -0.03, -zl, xMax, yl, zl], 0.0105 * lerp(1, k, 0.85), null, emit);
    polygonise(B.prims, hb, 0.0082 * lerp(1, k, 0.8), null, emit);
    const skinCount = pos.length / 3;
    const coat = this.paint(pos, rnd);
    this.addTail(pos, nrm, si, sw, index, coat);
    this.addEars(pos, nrm, si, sw, index, coat);

    const g = new THREE.BufferGeometry();
    const attr = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    attr('position', pos, 3); attr('normal', nrm, 3); attr('skinWeight', sw, 4); attr('aBase', coat.base, 3); attr('aPatch', coat.patch, 3); attr('aEdge', coat.edge, 2);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(si), 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    this.skin = new THREE.SkinnedMesh(g, this.coatMaterial());
    this.skinCount = skinCount;
    this.attach(this.skin);
    this.addHair(rnd);
    this.addEyes();
  }

  attach(mesh) {
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  pushWeights(list, x, y, z, si, sw) {
    const acc = new Map();
    let dm = 1e3;
    const ds = list.map((p) => { const d = p.sub ? 1e3 : p.d(x, y, z); dm = Math.min(dm, d); return d; });
    list.forEach((p, i) => {
      if (p.sub) return;
      const w = Math.exp(-(ds[i] - dm) / (p.sigma || 0.03));
      if (w < 0.004) return;
      const bs = typeof p.bone === 'string' ? [[p.bone, 1]] : p.bone(x, y, p.along(x, y));
      for (const [b, v] of bs) if (v > 0) acc.set(b, Math.max(acc.get(b) || 0, w * v));
    });
    const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, e) => s + e[1], 0);
    for (let i = 0; i < 4; i++) { si.push(top[i] ? this.id[top[i][0]] : 0); sw.push(top[i] ? top[i][1] / sum : 0); }
  }

  // Irregular polygonal patches: cells around seeds spread over the hide, smaller towards legs and head.
  paint(pos, rnd) {
    const S = this.S, C = S.coat, k = S.hair, n = pos.length / 3, B = this.body, base = [], patch = [], edge = [];
    const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
    const cream = lin(C.cream), stock = lin(C.stocking), belly = lin(C.belly), pat = C.patch.map(lin), hoof = lin(0x3a2d24), dark = lin(0x2a1d15), muzzle = lin(0x8f7866), hornC = lin(0x20150f);
    const H = S.head, F = S.fore, [hx, hy] = B.hdir, [nx, ny] = B.ndir;
    const eye = B.headPt(...H.eye), nos = B.headPt(...H.nostril), horn = B.headPt(...H.horn.to);
    const info = (x, y, z) => {
      const ha = (x - B.H0[0]) * hx + (y - B.H0[1]) * hy, hb = -(x - B.H0[0]) * hy + (y - B.H0[1]) * hx;
      const nt = ((x - S.neck.root[0]) * nx + (y - S.neck.root[1]) * ny) / S.neck.len;
      const isHead = nt > 0.9 && ha > -0.07 * k;
      let r = C.cell, w = C.line;
      if (isHead) { r *= 0.24; w = C.line * lerp(0.75, 3.2, sstep(0.0, H.len * 0.6, ha)); }
      else if (nt > 0.12 && x > S.neck.root[0]) r *= lerp(0.86, 0.46, sstep(0.1, 1, nt));
      else {
        const kneeY = x > 0 ? F.knee[1] : S.hind.hock[1], top = F.pivot[1], t = sstep(kneeY * 0.95, top * 1.08, y);
        r *= lerp(0.30, 0.95, t);
        w *= lerp(1.0, 0.95, t);
        w += 0.030 * k * sstep(kneeY * 0.98, kneeY * 0.45, y);
        const under = S.trunk[5][2];
        if (Math.abs(z) < F.z * 0.9) w += 0.05 * k * sstep(under + 0.13 * k, under + 0.02, y) * sstep(under - 0.35 * k, under - 0.1 * k, y);
      }
      return { ha, hb, nt, isHead, r, w };
    };
    const warp = (x, y, z) => { const f = 5 / k, a = C.cell * 0.11; return [x + a * noise2(y * f, z * f + 7), y + a * noise2(x * f + 3, z * f), z + a * noise2(x * f, y * f + 11)]; };
    const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
    const seeds = [];
    for (let q = 0; q < n; q++) {
      const i = order[q] * 3, x = pos[i], y = pos[i + 1], z = pos[i + 2], r = info(x, y, z).r * 0.86;
      let ok = true;
      for (const s of seeds) { const dx = s[0] - x, dy = s[1] - y, dz = s[2] - z; if (dx * dx + dy * dy + dz * dz < r * r) { ok = false; break; } }
      if (ok) { const a = rnd(), c = pat[Math.floor(rnd() * 3)], c2 = pat[Math.floor(rnd() * 3)], m = 0.86 + 0.28 * rnd(); seeds.push([x, y, z, c.map((v, j) => lerp(v, c2[j], a) * m)]); }
    }
    const ds = new Float32Array(seeds.length), mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], I = info(x, y, z), [px, py, pz] = warp(x, y, z);
      let b1 = 0, d1 = 1e9;
      for (let j = 0; j < seeds.length; j++) { const s = seeds[j], dx = s[0] - px, dy = s[1] - py, dz = s[2] - pz, d = ds[j] = dx * dx + dy * dy + dz * dz; if (d < d1) { d1 = d; b1 = j; } }
      const a = seeds[b1], lim = (Math.sqrt(d1) + 0.3 * k) ** 2;
      let e = 1;
      for (let j = 0; j < seeds.length; j++) { if (j === b1 || ds[j] > lim) continue; const s = seeds[j]; e = Math.min(e, (ds[j] - d1) / (2 * Math.hypot(s[0] - a[0], s[1] - a[1], s[2] - a[2]))); }
      let c = cream;
      const under = S.trunk[5][2];
      c = mix3(c, stock, sstep(F.knee[1] * 1.15, F.knee[1] * 0.7, y));
      if (!I.isHead && I.nt < 0.2) c = mix3(c, belly, sstep(under + 0.2 * k, under, y) * sstep(under - 0.4 * k, under - 0.1 * k, y));
      let w = I.w;
      const top = F.hoofTop;
      if (y < top * 1.25) { const t = sstep(top * 1.08, top * 0.92, y + 0.01 * k * noise2(x * 60, z * 60)); c = mix3(c, hoof, t); w = 1; }
      if (I.isHead) {
        const mz = sstep(H.len * 0.62, H.len * 0.92, I.ha); c = mix3(c, muzzle, mz * 0.9);
        c = mix3(c, pat[0], 0.55 * sstep(0.0, 0.085 * k, I.hb) * (1 - mz) * sstep(0, H.len * 0.3, I.ha));
        const de = Math.hypot(x - eye[0], y - eye[1], Math.abs(z) - eye[2]); c = mix3(c, dark, 0.92 * (1 - sstep(H.eyeR * 1.05, H.eyeR * 1.75, de)));
        if (de < H.eyeR * 2.4) w = lerp(1, w, sstep(H.eyeR * 1.5, H.eyeR * 2.4, de));
        const dn = Math.hypot(x - nos[0], y - nos[1], (Math.abs(z) - nos[2]) * 0.7); c = mix3(c, dark, 0.95 * (1 - sstep(0.012 * k, 0.024 * k, dn)));
        const mouth = lerp(-0.052, -0.047, sstep(0.3, 1, I.ha / H.len)) * (k < 1 ? 0.67 : 1);
        if (I.ha > H.len * 0.5) c = mix3(c, dark, 0.85 * (1 - sstep(0.004 * k, 0.013 * k, Math.abs(I.hb - mouth))));
        const dh = Math.hypot(x - horn[0], y - horn[1], Math.abs(z) - horn[2]), hr = 0.085 * k; c = mix3(c, hornC, 1 - sstep(hr * 0.55, hr, dh)); if (dh < hr * 1.6) w = 1;
      }
      base.push(...c); patch.push(...a[3]); edge.push(e, w);
    }
    this.colors = { cream, dark, pat, belly };
    return { base, patch, edge };
  }

  addTail(pos, nrm, si, sw, index, coat) {
    const T = this.S.tail, rings = 24, sides = 9, start = pos.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
      const u = i / rings, a = j / sides * TAU, r = lerp(T.r[0], T.r[1], Math.sqrt(u)) * (i === rings ? 0.1 : 1);
      pos.push(T.root[0] + Math.cos(a) * r, T.root[1] - u * T.len, Math.sin(a) * r); nrm.push(Math.cos(a), 0, Math.sin(a));
      const f = clamp(u * 6 - 0.5, 0, 5), b = Math.min(4, Math.floor(f)), t = f - b;
      si.push(this.id['tail' + b], this.id['tail' + (b + 1)], 0, 0); sw.push(1 - t, t, 0, 0);
      coat.base.push(...this.colors.cream); coat.patch.push(...this.colors.pat[0]); coat.edge.push(0.02 * Math.sin(i * 1.7 + 2 * Math.sin(a)) * this.S.hair, 0.008);
      if (i < rings) { const p = start + i * sides + j, q = start + i * sides + (j + 1) % sides; index.push(p, q, p + sides, q, q + sides, p + sides); }
    }
  }

  addEars(pos, nrm, si, sw, index, coat) {
    const E = this.S.head.ear, nu = 14, nv = 8, { cream, dark, pat, belly } = this.colors;
    for (const s of [-1, 1]) for (const face of [0, 1]) {
      const root = this.body.piv[s < 0 ? 'earL' : 'earR'], start = pos.length / 3, P = [];
      // leaf-shaped cup growing sideways; the opening faces forward and down
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const u = i / nu, v = j / nv * 2 - 1, wd = E.w * (Math.pow(Math.sin(Math.PI * Math.pow(u * 0.93 + 0.07, 0.72)), 0.8) + 0.02), cup = E.w * 0.75 * (1 - 0.6 * u);
        P.push([root[0] - E.len * 0.25 * u + (v * v - 1) * cup + face * 0.004, root[1] + v * wd + E.len * (0.32 * u - E.droop * u * u) , root[2] + s * (u * E.len - 0.012)]);
      }
      const at = (i, j) => P[clamp(i, 0, nu) * (nv + 1) + clamp(j, 0, nv)];
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        const a = at(i + 1, j), b = at(i - 1, j), c = at(i, j + 1), d = at(i, j - 1), m = new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]).cross(new THREE.Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize();
        if ((m.x > 0) !== (face === 1)) m.negate();
        pos.push(...at(i, j)); nrm.push(m.x, m.y, m.z); si.push(this.id[s < 0 ? 'earL' : 'earR'], this.id.head, 0, 0);
        const wh = 1 - sstep(0, 0.15, i / nu); sw.push(1 - wh * 0.6, wh * 0.6, 0, 0);
        const v = Math.abs(j / nv * 2 - 1), t = face ? 0.35 * (1 - v) : 0.25 * sstep(0.5, 1, i / nu);
        coat.base.push(...[0, 1, 2].map((q) => lerp(face ? belly[q] : cream[q], face ? dark[q] : pat[0][q], t))); coat.patch.push(...pat[0]); coat.edge.push(-1, 0);
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = start + i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1, fl = (s > 0) === (face === 1);
        if (fl) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
      }
    }
  }

  addHair(rnd) {
    const S = this.S, B = this.body, k = S.hair, pos = [], nrm = [], col = [], si = [], sw = [];
    const blade = (p, d, len, wd, c0, c1, weights, bend) => {
      const side = new THREE.Vector3().crossVectors(d, V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize().multiplyScalar(wd);
      const m = p.clone().addScaledVector(d, len * 0.55).addScaledVector(bend, len * 0.12), t = p.clone().addScaledVector(d, len).addScaledVector(bend, len * 0.45);
      const q = [p.clone().sub(side), p.clone().add(side), m.clone().sub(side.clone().multiplyScalar(0.8)), m.clone().add(side.clone().multiplyScalar(0.8)), t], u = [0, 0, 0.55, 0.55, 1];
      const nn = d.clone().multiplyScalar(0.5).add(V3(0, 0.3, (rnd() - 0.5) * 1.4)).normalize();
      for (const i of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
        pos.push(q[i].x, q[i].y, q[i].z); nrm.push(nn.x, nn.y, nn.z);
        for (let c = 0; c < 3; c++) col.push(lerp(c0[c], c1[c], u[i]));
        si.push(...weights(u[i])[0]); sw.push(...weights(u[i])[1]);
      }
    };
    const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
    // mane: rooted on the crest of the neck, found by marching out of the distance field
    const [nx, ny] = B.ndir, up = [-ny, nx], mA = lin(S.hair < 1 ? 0x7a4522 : 0x5b2f17), mB = lin(S.hair < 1 ? 0x3e2212 : 0x2c160b), count = S.hair < 1 ? 2600 : 4200;
    const near = B.prims.filter((p) => !p.sub);
    const crest = [];
    for (let i = 0; i <= 80; i++) {
      const u = lerp(0.03, 1.03, i / 80);
      let r = 0.02; const ox = S.neck.root[0] + nx * S.neck.len * u, oy = S.neck.root[1] + ny * S.neck.len * u;
      for (let s = 0; s < 60; s++) { const d = field(near, ox + up[0] * r, oy + up[1] * r, 0); if (d > -0.0005) break; r += Math.max(0.0008, -d * 0.7); }
      const x = ox + up[0] * r, y = oy + up[1] * r, a = [], b = []; this.pushWeights(near, x, y, 0, a, b);
      crest.push([x, y, a, b]);
    }
    for (let i = 0; i < count; i++) {
      const u = rnd(), c = crest[Math.floor(u * 80)], d = crest[Math.floor(u * 80) + 1], f = u * 80 % 1, z = (rnd() + rnd() - 1) * 0.016 * k;
      const p = V3(lerp(c[0], d[0], f) - up[0] * 0.008 * k, lerp(c[1], d[1], f) - up[1] * 0.008 * k, z);
      const dir = V3(up[0] + nx * 0.18, up[1] + ny * 0.18, z * 9 / k + (rnd() - 0.5) * 0.25).normalize(), v = rnd() * 0.5 + 0.7;
      blade(p, dir, S.mane * (0.7 + 0.45 * rnd()) * sstep(-0.02, 0.12, u) * (1 - 0.35 * sstep(0.9, 1, u)), 0.0024 * lerp(1, k, 0.7), mA.map((q) => q * v), mB.map((q) => q * v), () => [c[2], c[3]], V3(-nx * 0.35, -ny * 0.35, 0));
    }
    const T = S.tail, tA = lin(0x1d130d), tB = lin(0x0e0906), t5 = this.id.tail5, t4 = this.id.tail4;
    for (let i = 0; i < (k < 1 ? 380 : 900); i++) {
      const u = rnd(), a = rnd() * TAU, r = T.r[1] * 0.9, p = V3(T.root[0] + Math.cos(a) * r, T.root[1] - T.len * lerp(0.8, 1, u), Math.sin(a) * r);
      const dir = V3(Math.cos(a) * 0.16 * rnd(), -1, Math.sin(a) * 0.16 * rnd()).normalize();
      blade(p, dir, T.tuft * (0.5 + 0.5 * rnd()), 0.0022 * lerp(1, k, 0.6), tA, tB, () => [[t5, t4, 0, 0], [lerp(0.4, 1, u), 1 - lerp(0.4, 1, u), 0, 0]], V3(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1));
    }
    const H = S.head, hid = this.id.head, one = () => [[hid, 0, 0, 0], [1, 0, 0, 0]], blk = lin(0x120c08);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 26; i++) { // upper lashes
        const a = lerp(-0.95, 0.95, rnd()), R = H.eyeR * 1.12, p = V3(...B.headPt(H.eye[0] + Math.sin(a) * R, H.eye[1] + Math.cos(a) * R * 0.62, s * (H.eye[2] + H.eyeR * 0.45)));
        const q = V3(...B.headPt(H.eye[0] + Math.sin(a) * R * 1.8 + 0.01 * k, H.eye[1] + Math.cos(a) * R * 0.95, s * (H.eye[2] + H.eyeR * 1.5)));
        blade(p, q.sub(p).normalize(), H.eyeR * (0.55 + 0.3 * rnd()), 0.0008 * lerp(1, k, 0.4), blk, blk, one, V3(0, -0.25, 0));
      }
      for (let i = 0; i < (k < 1 ? 260 : 170); i++) { // tufts on the ossicones, longer on the calf
        const a = rnd() * TAU, e = rnd(), rr = H.horn.r[2] * 0.9, c = B.headPt(...H.horn.to), d = V3(Math.cos(a) * (1 - e), e * 1.3, Math.sin(a) * (1 - e)).normalize();
        blade(V3(c[0], c[1], s * c[2]).addScaledVector(d, rr * 0.9), d, k < 1 ? 0.030 : 0.016, 0.0016 * lerp(1, k, 0.4), blk, blk, one, V3(-0.4, 0.2, 0));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    this.attach(new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 })));
  }

  addEyes() {
    const H = this.S.head, mat = new THREE.MeshPhysicalMaterial({ color: 0x150b06, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3 });
    this.lids = [];
    for (const s of [-1, 1]) {
      const p = this.body.headPt(H.eye[0], H.eye[1], s * (H.eye[2] - H.eyeR * 0.12)), eye = new THREE.Mesh(new THREE.SphereGeometry(H.eyeR, 24, 18), mat);
      eye.position.set(p[0] - this.body.H0[0], p[1] - this.body.H0[1], p[2]);
      eye.rotation.z = this.S.head.pitch * Math.PI / 180;
      eye.scale.set(1.06, 0.92, 1);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(H.eyeR * 1.07, 24, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3b2718, roughness: 0.85, side: THREE.DoubleSide }));
      lid.userData.side = s;
      eye.add(lid); this.lids.push(lid); this.bone.head.add(eye);
    }
  }

  coatMaterial() {
    const C = this.S.coat, k = this.S.hair;
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.78, side: THREE.DoubleSide, sheen: 0.35, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xffdca8) });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase; attribute vec3 aPatch; attribute vec2 aEdge; varying vec3 vBase; varying vec3 vPatch; varying vec2 vEdge; varying vec3 vBind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBase=aBase; vPatch=aPatch; vEdge=aEdge; vBind=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBase; varying vec3 vPatch; varying vec2 vEdge; varying vec3 vBind; float gFur; ${GLSL_NOISE}`)
        .replace('#include <color_fragment>', `
          vec3 q=vBind/${k.toFixed(3)};
          float rag=(noise3(q*34.)-.5)*1.3+(noise3(q*95.)-.5)*.9;
          float e=vEdge.x-vEdge.y+rag*${C.rag.toFixed(4)};
          float aa=max(fwidth(e)*.7,${(0.0022 * k).toFixed(5)});
          float pm=smoothstep(-aa,aa,e);
          float core=smoothstep(0.,${(C.cell * 0.36).toFixed(4)},e);
          gFur=noise3(q*vec3(190.,75.,190.))*.6+noise3(q*vec3(420.,160.,420.))*.4;
          vec3 pc=vPatch*mix(1.12,${C.core.toFixed(2)},core)*(.86+.28*noise3(q*9.));
          vec3 bc=vBase*(.9+.18*noise3(q*7.));
          vec3 c=mix(bc,pc,pm);
          float dust=smoothstep(.55,.0,vBind.y/${k.toFixed(3)})*.28;
          c=mix(c,vec3(.36,.25,.15),dust*noise3(q*6.)*step(.0,vBind.y));
          diffuseColor.rgb=c*(.80+.36*gFur);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal=bumpNormal(normal,-vViewPosition,gFur*.0022*${k.toFixed(3)},1.-smoothstep(3.,14.,length(vViewPosition)));`);
    };
    return m;
  }
}
