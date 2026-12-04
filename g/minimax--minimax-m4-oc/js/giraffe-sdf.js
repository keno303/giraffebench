// Procedural giraffe body: signed-distance primitives -> surface nets mesh + skin weights.
// Everything is generated at load time; no external assets.
(function () {
  'use strict';

  const STRIDE = 16; // per primitive: type, ax,ay,az, bx,by,bz, r1,r2, sx,rot, k,bone,region,cut,pad
  const T_CONE = 0, T_ELL = 1;

  function makePrims() {
    const P = [];
    function add(type, a, b, r1, r2, o) {
      o = o || {};
      P.push(type, a[0], a[1], a[2], b[0], b[1], b[2], r1, r2,
        o.sx || 1, o.rot || 0, o.k === undefined ? 0.1 : o.k, o.bone || 0, o.region || 0, o.cut ? 1 : 0, 0);
    }
    const cone = (a, b, r1, r2, o) => add(T_CONE, a, b, r1, r2, o);
    const ell = (c, rx, ry, rz, o) => add(T_ELL, c, c, rx, ry, Object.assign({ k: 0.12, sx: rz }, o));
    const side = (f) => [f(1), f(-1)];
    const B = window.GiraffeRig.BONES;
    const J = window.GiraffeRig.JOINTS;
    const b = (name) => B.indexOf(name);

    // ---- trunk (laterally compressed) ----
    const TS = 0.8;
    cone([0, 2.56, -0.90], [0, 2.50, -0.70], 0.36, 0.49, { sx: TS, k: 0.14, bone: b('pelvis') });
    cone([0, 2.50, -0.70], [0, 2.48, -0.30], 0.49, 0.50, { sx: TS, k: 0.14, bone: b('pelvis') });
    cone([0, 2.48, -0.30], [0, 2.49, 0.10], 0.50, 0.53, { sx: TS, k: 0.14, bone: b('spine') });
    cone([0, 2.49, 0.10], [0, 2.55, 0.45], 0.53, 0.60, { sx: TS, k: 0.14, bone: b('spine') });
    cone([0, 2.55, 0.45], [0, 2.62, 0.68], 0.60, 0.60, { sx: TS, k: 0.14, bone: b('thorax') });
    ell([0, 2.40, 0.98], 0.19, 0.24, 0.22, { bone: b('thorax'), k: 0.14 });          // brisket
    ell([0, 2.40, -0.62], 0.30, 0.34, 0.42, { bone: b('pelvis'), k: 0.16 });        // belly / flank fill
    // withers hump
    ell([0, 3.10, 0.62], 0.16, 0.17, 0.34, { bone: b('thorax'), k: 0.14 });

    // ---- neck ----
    const NS = 0.62;
    const nr = [0.41, 0.355, 0.295, 0.24, 0.198, 0.166, 0.142];
    for (let i = 0; i < 6; i++) {
      cone(J['neck' + i], i < 5 ? J['neck' + (i + 1)] : J.head, nr[i], nr[i + 1], { sx: NS, k: 0.1, bone: b('neck' + i) });
    }

    // ---- head ----
    const hp = window.GiraffeRig.headPoint, hb = b('head');
    cone(hp(0.00), hp(0.15), 0.146, 0.159, { sx: 0.95, k: 0.08, bone: hb });
    cone(hp(0.15), hp(0.30), 0.159, 0.118, { sx: 0.92, k: 0.08, bone: hb });
    cone(hp(0.30), hp(0.43), 0.118, 0.101, { sx: 0.90, k: 0.08, bone: hb });
    cone(hp(0.43), hp(0.52), 0.101, 0.090, { sx: 0.95, k: 0.08, bone: hb });
    // nose bulb + brow ridges
    ell(hp(0.50, 0.005), 0.096, 0.092, 0.10, { bone: hb, k: 0.06 });
    ell(hp(0.17, 0.078, 0.105), 0.045, 0.032, 0.075, { bone: hb, k: 0.05 });
    ell(hp(0.17, 0.078, -0.105), 0.045, 0.032, 0.075, { bone: hb, k: 0.05 });
    // lower jaw
    cone(hp(0.10, -0.085), hp(0.47, -0.075), 0.084, 0.062, { sx: 0.85, k: 0.07, bone: hb });
    // cheeks / jaw angle
    ell(hp(0.07, -0.06), 0.129, 0.146, 0.146, { bone: hb, k: 0.08 });

    // ---- tail ----
    const tr = [0.045, 0.034, 0.028, 0.025, 0.023, 0.022, 0.03];
    for (let i = 0; i < 6; i++) {
      cone(J['tail' + i], i < 5 ? J['tail' + (i + 1)] : [0, 1.30, -1.31], tr[i], tr[i + 1], { k: 0.06, bone: b('tail' + i) });
    }
    // tuft
    cone([0, 1.50, -1.31], [0, 1.10, -1.31], 0.062, 0.045, { k: 0.05, bone: b('tail5'), region: 2 });
    cone([0, 1.10, -1.31], [0, 0.86, -1.31], 0.045, 0.012, { k: 0.05, bone: b('tail5'), region: 2 });

    // ---- legs ----
    side((s) => {
      const S = s > 0 ? 'L' : 'R';
      const x = (v) => v * s;
      // shoulder blade muscle mass
      ell([x(0.27), 2.715, 0.86], 0.15, 0.50, 0.27, { rot: -0.45, bone: b('scap' + S), k: 0.12 });
      // upper arm
      cone([x(0.25), 2.38, 1.02], [x(0.23), 1.97, 0.80], 0.165, 0.125, { sx: 0.78, k: 0.1, bone: b('arm' + S) });
      // forearm
      cone([x(0.23), 1.97, 0.80], [x(0.23), 1.45, 0.835], 0.118, 0.078, { sx: 0.9, k: 0.08, bone: b('fore' + S) });
      cone([x(0.23), 1.45, 0.835], [x(0.23), 1.04, 0.86], 0.082, 0.064, { sx: 0.95, k: 0.08, bone: b('fore' + S) });
      // knee (carpus)
      ell([x(0.23), 1.02, 0.865], 0.078, 0.095, 0.088, { bone: b('fore' + S), k: 0.05 });
      // cannon
      cone([x(0.23), 1.00, 0.86], [x(0.23), 0.31, 0.86], 0.057, 0.050, { sx: 0.95, k: 0.06, bone: b('cannonF' + S) });
      // fetlock
      ell([x(0.23), 0.30, 0.855], 0.066, 0.070, 0.072, { bone: b('cannonF' + S), k: 0.05 });
      // pastern
      cone([x(0.23), 0.29, 0.86], [x(0.23), 0.10, 0.925], 0.052, 0.058, { k: 0.05, bone: b('hoofF' + S) });
      // hoof
      cone([x(0.23), 0.085, 0.925], [x(0.23), 0.035, 0.955], 0.070, 0.082, { sx: 0.95, k: 0.03, bone: b('hoofF' + S), region: 1, cut: true });

      // thigh
      ell([x(0.25), 2.32, -0.70], 0.165, 0.50, 0.30, { rot: -0.44, bone: b('femur' + S), k: 0.12 });
      cone([x(0.24), 2.62, -0.82], [x(0.25), 1.95, -0.50], 0.21, 0.15, { sx: 0.72, k: 0.12, bone: b('femur' + S) });
      // gaskin (tibia)
      cone([x(0.25), 1.95, -0.50], [x(0.25), 1.50, -0.79], 0.135, 0.078, { sx: 0.82, k: 0.1, bone: b('tibia' + S) });
      cone([x(0.25), 1.50, -0.79], [x(0.25), 1.17, -1.02], 0.082, 0.062, { sx: 0.9, k: 0.08, bone: b('tibia' + S) });
      // hock + point of hock
      ell([x(0.25), 1.15, -1.035], 0.068, 0.092, 0.086, { bone: b('tibia' + S), k: 0.05 });
      cone([x(0.25), 1.17, -1.05], [x(0.25), 1.30, -1.115], 0.045, 0.03, { k: 0.05, bone: b('tibia' + S) });
      // cannon
      cone([x(0.25), 1.13, -1.03], [x(0.25), 0.31, -0.96], 0.057, 0.050, { sx: 0.95, k: 0.06, bone: b('cannonH' + S) });
      ell([x(0.25), 0.30, -0.965], 0.066, 0.070, 0.072, { bone: b('cannonH' + S), k: 0.05 });
      // pastern + hoof
      cone([x(0.25), 0.29, -0.96], [x(0.25), 0.10, -0.895], 0.052, 0.058, { k: 0.05, bone: b('hoofH' + S) });
      cone([x(0.25), 0.085, -0.895], [x(0.25), 0.035, -0.865], 0.070, 0.082, { sx: 0.95, k: 0.03, bone: b('hoofH' + S), region: 1, cut: true });
      return 0;
    });
    return new Float32Array(P);
  }

  function evalPrim(P, o, x, y, z) {
    const type = P[o];
    if (type === T_CONE) {
      const sx = P[o + 9];
      const ax = P[o + 1], ay = P[o + 2], az = P[o + 3];
      const bax = P[o + 4] - ax, bay = P[o + 5] - ay, baz = P[o + 6] - az;
      const r1 = P[o + 7], r2 = P[o + 8];
      const pax = (x - ax) / sx, pay = y - ay, paz = z - az;
      const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
      const yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
      const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy;
      const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      let d;
      if (Math.sign(zz) * a2 * z2 > k) d = Math.sqrt(x2 + z2) * il2 - r2;
      else if (Math.sign(yy) * a2 * y2 < k) d = Math.sqrt(x2 + y2) * il2 - r1;
      else d = (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
      d *= sx;
      if (P[o + 14] > 0) d = Math.max(d, -y);
      return d;
    }
    // ellipsoid, long axis (local y) tilted from vertical toward +z by rot
    const rx = P[o + 7], ry = P[o + 8], rz = P[o + 9], rot = P[o + 10];
    const dx = x - P[o + 1], dy = y - P[o + 2], dz = z - P[o + 3];
    const c = Math.cos(rot), s = Math.sin(rot);
    const ly = dy * c + dz * s, lz = -dy * s + dz * c;
    const ax = dx / rx, ay = ly / ry, az = lz / rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / rx, by = ay / ry, bz = az / rz;
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    let d = k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
    if (P[o + 14] > 0) d = Math.max(d, -y);
    return d;
  }

  // polynomial smooth minimum
  function smin(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  function primBounds(P, o) {
    const type = P[o];
    if (type === T_CONE) {
      const sx = P[o + 9], r = Math.max(P[o + 7], P[o + 8]) * sx;
      return [Math.min(P[o + 1], P[o + 4]) - r, Math.min(P[o + 2], P[o + 5]) - r, Math.min(P[o + 3], P[o + 6]) - r,
        Math.max(P[o + 1], P[o + 4]) + r, Math.max(P[o + 2], P[o + 5]) + r, Math.max(P[o + 3], P[o + 6]) + r];
    }
    const r = Math.max(P[o + 7], P[o + 8], P[o + 9]);
    return [P[o + 1] - r, P[o + 2] - r, P[o + 3] - r, P[o + 1] + r, P[o + 2] + r, P[o + 3] + r];
  }

  function build(h) {
    const t0 = performance.now();
    const P = makePrims();
    const np = P.length / STRIDE;
    const bounds = [];
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < np; i++) {
      const bb = primBounds(P, i * STRIDE);
      bounds.push(bb);
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], bb[a]); hi[a] = Math.max(hi[a], bb[a + 3]); }
    }
    const pad = h * 3;
    for (let a = 0; a < 3; a++) { lo[a] -= pad; hi[a] += pad; }
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
    const val = new Float32Array(nx * ny * nz).fill(1);
    const BS = 8, margin = 0.2;
    const bx = Math.ceil(nx / BS), by = Math.ceil(ny / BS), bz = Math.ceil(nz / BS);
    const blocks = new Array(bx * by * bz);
    const sxy = nx * ny;
    for (let kb = 0; kb < bz; kb++) for (let jb = 0; jb < by; jb++) for (let ib = 0; ib < bx; ib++) {
      const x0 = lo[0] + ib * BS * h - margin, y0 = lo[1] + jb * BS * h - margin, z0 = lo[2] + kb * BS * h - margin;
      const x1 = x0 + BS * h + 2 * margin, y1 = y0 + BS * h + 2 * margin, z1 = z0 + BS * h + 2 * margin;
      const list = [];
      for (let i = 0; i < np; i++) {
        const bb = bounds[i];
        if (bb[0] < x1 && bb[3] > x0 && bb[1] < y1 && bb[4] > y0 && bb[2] < z1 && bb[5] > z0) list.push(i * STRIDE);
      }
      blocks[ib + bx * (jb + by * kb)] = list;
      if (!list.length) continue;
      const i1 = Math.min(nx, (ib + 1) * BS), j1 = Math.min(ny, (jb + 1) * BS), k1 = Math.min(nz, (kb + 1) * BS);
      for (let k = kb * BS; k < k1; k++) for (let j = jb * BS; j < j1; j++) for (let i = ib * BS; i < i1; i++) {
        const x = lo[0] + i * h, y = lo[1] + j * h, z = lo[2] + k * h;
        let d = 1e3;
        for (let q = 0; q < list.length; q++) {
          const o = list[q];
          d = smin(d, evalPrim(P, o, x, y, z), P[o + 11]);
        }
        val[i + nx * j + sxy * k] = d;
      }
    }
    const t1 = performance.now();

    // ---- surface nets ----
    const cx = nx - 1, cy = ny - 1, cz = nz - 1;
    const cellV = new Int32Array(cx * cy * cz).fill(-1);
    const pos = [];
    const cxy = cx * cy;
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      const base = i + nx * j + sxy * k;
      const v0 = val[base], v1 = val[base + 1], v2 = val[base + nx], v3 = val[base + nx + 1];
      const v4 = val[base + sxy], v5 = val[base + sxy + 1], v6 = val[base + sxy + nx], v7 = val[base + sxy + nx + 1];
      const mask = (v0 < 0 ? 1 : 0) | (v1 < 0 ? 2 : 0) | (v2 < 0 ? 4 : 0) | (v3 < 0 ? 8 : 0) | (v4 < 0 ? 16 : 0) | (v5 < 0 ? 32 : 0) | (v6 < 0 ? 64 : 0) | (v7 < 0 ? 128 : 0);
      if (mask === 0 || mask === 255) continue;
      let sx_ = 0, sy_ = 0, sz_ = 0, n = 0;
      const e = (a, b, ax_, ay_, az_, bx_, by_, bz_) => {
        if ((a < 0) === (b < 0)) return;
        const t = a / (a - b);
        sx_ += ax_ + (bx_ - ax_) * t; sy_ += ay_ + (by_ - ay_) * t; sz_ += az_ + (bz_ - az_) * t; n++;
      };
      e(v0, v1, 0, 0, 0, 1, 0, 0); e(v2, v3, 0, 1, 0, 1, 1, 0); e(v4, v5, 0, 0, 1, 1, 0, 1); e(v6, v7, 0, 1, 1, 1, 1, 1);
      e(v0, v2, 0, 0, 0, 0, 1, 0); e(v1, v3, 1, 0, 0, 1, 1, 0); e(v4, v6, 0, 0, 1, 0, 1, 1); e(v5, v7, 1, 0, 1, 1, 1, 1);
      e(v0, v4, 0, 0, 0, 0, 0, 1); e(v1, v5, 1, 0, 0, 1, 0, 1); e(v2, v6, 0, 1, 0, 0, 1, 1); e(v3, v7, 1, 1, 0, 1, 1, 1);
      cellV[i + cx * j + cxy * k] = pos.length / 3;
      pos.push(lo[0] + (i + sx_ / n) * h, lo[1] + (j + sy_ / n) * h, lo[2] + (k + sz_ / n) * h);
    }
    const idx = [];
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    };
    for (let k = 1; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 1; i < cx; i++) {
      const base = i + nx * j + sxy * k;
      const v0 = val[base];
      const c0 = i + cx * j + cxy * k;
      if ((v0 < 0) !== (val[base + 1] < 0)) quad(cellV[c0 - cx - cxy], cellV[c0 - cxy], cellV[c0], cellV[c0 - cx], v0 >= 0);
      if ((v0 < 0) !== (val[base + nx] < 0)) quad(cellV[c0 - 1 - cxy], cellV[c0 - 1], cellV[c0], cellV[c0 - cxy], v0 >= 0);
      if ((v0 < 0) !== (val[base + sxy] < 0)) quad(cellV[c0 - 1 - cx], cellV[c0 - cx], cellV[c0], cellV[c0 - 1], v0 >= 0);
    }
    const t2 = performance.now();

    // ---- refine: project onto surface, normals, skin weights, region masks ----
    const nv = pos.length / 3;
    const position = new Float32Array(pos);
    const normal = new Float32Array(nv * 3);
    const skinIndex = new Uint16Array(nv * 4);
    const skinWeight = new Float32Array(nv * 4);
    const region = new Float32Array(nv * 2);
    const eps = 0.004;
    const dists = new Float32Array(np);
    const blockOf = (x, y, z) => {
      const ib = Math.min(bx - 1, Math.max(0, Math.floor((x - lo[0]) / (BS * h))));
      const jb = Math.min(by - 1, Math.max(0, Math.floor((y - lo[1]) / (BS * h))));
      const kb = Math.min(bz - 1, Math.max(0, Math.floor((z - lo[2]) / (BS * h))));
      return blocks[ib + bx * (jb + by * kb)];
    };
    const evalList = (list, x, y, z) => {
      let d = 1e3;
      for (let q = 0; q < list.length; q++) { const o = list[q]; d = smin(d, evalPrim(P, o, x, y, z), P[o + 11]); }
      return d;
    };
    const TAU = 0.055;
    for (let v = 0; v < nv; v++) {
      let x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
      const list = blockOf(x, y, z);
      let gx = 0, gy = 1, gz = 0;
      for (let it = 0; it < 3; it++) {
        gx = evalList(list, x + eps, y, z) - evalList(list, x - eps, y, z);
        gy = evalList(list, x, y + eps, z) - evalList(list, x, y - eps, z);
        gz = evalList(list, x, y, z + eps) - evalList(list, x, y, z - eps);
        const g2 = gx * gx + gy * gy + gz * gz;
        const gl = Math.sqrt(g2) || 1;
        gx /= gl; gy /= gl; gz /= gl;
        const d = evalList(list, x, y, z);
        const step = Math.max(-h, Math.min(h, d / Math.max(gl, 0.5)));
        x -= gx * step; y -= gy * step; z -= gz * step;
      }
      position[v * 3] = x; position[v * 3 + 1] = y; position[v * 3 + 2] = z;
      normal[v * 3] = gx; normal[v * 3 + 1] = gy; normal[v * 3 + 2] = gz;
      // weights
      let dmin = 1e9;
      for (let q = 0; q < np; q++) { const d = evalPrim(P, q * STRIDE, x, y, z); dists[q] = d; if (d < dmin) dmin = d; }
      // accumulate per bone
      const bw = new Float32Array(window.GiraffeRig.BONES.length);
      let hoof = 0, tuft = 0;
      for (let q = 0; q < np; q++) {
        const w = Math.exp(-(dists[q] - dmin) / TAU);
        bw[P[q * STRIDE + 12]] += w;
        const r = P[q * STRIDE + 13];
        if (r === 1) hoof = Math.max(hoof, Math.min(1, Math.max(0, 0.02 - dists[q]) / 0.02 + 0.5));
        if (r === 2) tuft = Math.max(tuft, Math.min(1, Math.max(0, 0.02 - dists[q]) / 0.02 + 0.5));
      }
      // top 4
      for (let s = 0; s < 4; s++) {
        let bi = 0, bv = -1;
        for (let q = 0; q < bw.length; q++) if (bw[q] > bv) { bv = bw[q]; bi = q; }
        skinIndex[v * 4 + s] = bi; skinWeight[v * 4 + s] = Math.max(bv, 0);
        bw[bi] = -1;
      }
      const sum = skinWeight[v * 4] + skinWeight[v * 4 + 1] + skinWeight[v * 4 + 2] + skinWeight[v * 4 + 3] || 1;
      for (let s = 0; s < 4; s++) skinWeight[v * 4 + s] /= sum;
      region[v * 2] = hoof; region[v * 2 + 1] = tuft;
    }
    // orient triangles consistently with the normals
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      const ux = position[b * 3] - position[a * 3], uy = position[b * 3 + 1] - position[a * 3 + 1], uz = position[b * 3 + 2] - position[a * 3 + 2];
      const wx = position[c * 3] - position[a * 3], wy = position[c * 3 + 1] - position[a * 3 + 1], wz = position[c * 3 + 2] - position[a * 3 + 2];
      const nxn = uy * wz - uz * wy, nyn = uz * wx - ux * wz, nzn = ux * wy - uy * wx;
      const dot = nxn * (normal[a * 3] + normal[b * 3] + normal[c * 3]) + nyn * (normal[a * 3 + 1] + normal[b * 3 + 1] + normal[c * 3 + 1]) + nzn * (normal[a * 3 + 2] + normal[b * 3 + 2] + normal[c * 3 + 2]);
      if (dot < 0) { idx[t + 1] = c; idx[t + 2] = b; }
    }
    const t3 = performance.now();
    console.log('[giraffe] sdf grid ' + nx + 'x' + ny + 'x' + nz + ' (' + (val.length / 1e6).toFixed(2) + 'M samples) ' +
      (t1 - t0).toFixed(0) + 'ms, nets ' + (t2 - t1).toFixed(0) + 'ms, refine ' + (t3 - t2).toFixed(0) + 'ms, ' + nv + ' verts, ' + idx.length / 3 + ' tris');
    return { position, normal, skinIndex, skinWeight, region, index: new Uint32Array(idx), sdf: (x, y, z) => {
      let d = 1e3;
      for (let q = 0; q < np; q++) { const o = q * STRIDE; d = smin(d, evalPrim(P, o, x, y, z), P[o + 11]); }
      return d;
    } };
  }

  window.GiraffeSDF = { build };
})();
