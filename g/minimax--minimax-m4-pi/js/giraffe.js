// giraffe.js — procedural giraffe: lofted skinned mesh, procedural coat shader, IK walk gait.
// Coordinate system (model space): +X forward, +Y up, +Z = the giraffe's right side. Units: metres.
(function (global) {
  'use strict';
  const V3 = THREE.Vector3;
  const DEG = Math.PI / 180;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lin = (c) => Math.pow(c, 2.2);               // sRGB -> linear (approx.)
  const C3 = (r, g, b) => [lin(r), lin(g), lin(b)];
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // ------------------------------------------------------------------ splines
  // Cubic Hermite through v[] at integer params, with monotone-limited tangents.
  function hermite(v, t) {
    const n = v.length - 1;
    if (t <= 0) return v[0];
    if (t >= n) return v[n];
    const i = Math.floor(t), f = t - i;
    const p0 = v[i > 0 ? i - 1 : 0], p1 = v[i], p2 = v[i + 1], p3 = v[i + 2 <= n ? i + 2 : n];
    const d0 = p1 - p0, d1 = p2 - p1, d2 = p3 - p2;
    const lim = (dA, dB) => (dA * dB <= 0 ? 0 : Math.sign(dB) * Math.min(Math.abs(dB), 3 * Math.abs(dA), 3 * Math.abs(dB)));
    const m1 = i > 0 ? lim(d0, d1) : d1;
    const m2 = i + 2 <= n ? lim(d1, d2) : d1;
    const f2 = f * f, f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * p1 + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2 + (f3 - f2) * m2;
  }
  // piecewise table lookup with smooth interpolation: us ascending
  function table(u, us, vs) {
    const n = us.length;
    if (u <= us[0]) return vs[0];
    if (u >= us[n - 1]) return vs[n - 1];
    let i = 0;
    while (u > us[i + 1]) i++;
    return hermite(vs, i + (u - us[i]) / (us[i + 1] - us[i]));
  }
  // Resample control rings {x,y,rf,rb,rs,tilt,egg,e,...} to a finer ring spacing.
  function resample(ctrl, spacing) {
    const keys = Object.keys(ctrl[0]);
    const ch = {};
    for (const k of keys) ch[k] = ctrl.map((c) => c[k] || 0);
    const out = [];
    for (let i = 0; i < ctrl.length - 1; i++) {
      const a = ctrl[i], b = ctrl[i + 1];
      const len = a.len || Math.hypot(b.x - a.x, b.y - a.y);
      const m = Math.max(1, Math.ceil(len / spacing));
      for (let k = 0; k < m; k++) {
        const t = i + k / m, o = {};
        for (const key of keys) o[key] = hermite(ch[key], t);
        out.push(o);
      }
    }
    const last = {};
    for (const key of keys) last[key] = ctrl[ctrl.length - 1][key] || 0;
    out.push(last);
    return out;
  }
  // control rows [y, xFront, xBack, rs, tiltDeg] -> control rings
  function legCtrl(rows, z) {
    return rows.map((r) => ({
      x: (r[1] + r[2]) / 2, y: r[0], rf: (r[1] - r[2]) / 2, rb: (r[1] - r[2]) / 2, rs: r[3],
      tilt: r[4] || 0, egg: 0, e: 2.15, z,
    }));
  }

  // ------------------------------------------------------------------ mesh builder
  class Builder {
    constructor() { this.p = []; this.c = []; this.a = []; this.l = []; this.si = []; this.sw = []; this.idx = []; this.n = 0; }
    vert(px, py, pz, col, pat, w) {
      this.p.push(px, py, pz);
      this.c.push(col[0], col[1], col[2]);
      this.a.push(pat[0], pat[1], pat[2], pat[3]);
      this.l.push(pat.length > 4 ? pat[4] : 1);
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += k < w.length ? w[k][1] : 0;
      for (let k = 0; k < 4; k++) {
        this.si.push(k < w.length ? w[k][0] : 0);
        this.sw.push(k < w.length ? w[k][1] / sum : 0);
      }
      return this.n++;
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('aPat', new THREE.Float32BufferAttribute(this.a, 4));
      g.setAttribute('aLine', new THREE.Float32BufferAttribute(this.l, 1));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
      g.setIndex(this.idx);
      g.computeVertexNormals();
      return g;
    }
  }

  // Skin weights along a bone chain. joints: [{s, b}] (path param of the joint, blend half-width).
  function chainW(s, joints, ids) {
    const w = new Array(ids.length).fill(0);
    let fp = 1;
    for (let j = 0; j < joints.length; j++) {
      const f = sstep(joints[j].s - joints[j].b, joints[j].s + joints[j].b, s);
      w[j] += fp * (1 - f);
      fp = f;
    }
    w[ids.length - 1] += fp;
    const out = [];
    for (let j = 0; j < ids.length; j++) if (w[j] > 1e-4) out.push([ids[j], w[j]]);
    out.sort((a, b) => b[1] - a[1]);
    out.length = Math.min(out.length, 4);
    const sum = out.reduce((a, c) => a + c[1], 0);
    for (const o of out) o[1] /= sum;
    return out;
  }

  // Loft a tube through rings. ring = {c, ax, bx, rt, rb, rs, e, egg, col, pat(px,py,pz,ring,yy,zz), w}
  // with ax x bx = path tangent (so +ax is "dorsal/front" and +bx is the right side).
  function loft(B, rings, opt) {
    opt = opt || {};
    const seg = opt.seg || 20;
    const emit = (ring, sc, shift, dir) => {
      const start = B.n;
      for (let k = 0; k < seg; k++) {
        const th = (k / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const e = ring.e || 2;
        const u = Math.sign(cs) * Math.pow(Math.abs(cs), 2 / e);
        const v = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / e);
        const zz = ring.rs * sc * u * (1 - (ring.egg || 0) * sstep(-0.3, 1, v));
        const yy = (v >= 0 ? ring.rt : ring.rb) * sc * v;
        const px = ring.c[0] + ring.bx[0] * zz + ring.ax[0] * yy + (dir ? dir[0] * shift : 0);
        const py = ring.c[1] + ring.bx[1] * zz + ring.ax[1] * yy + (dir ? dir[1] * shift : 0);
        const pz = ring.c[2] + ring.bx[2] * zz + ring.ax[2] * yy + (dir ? dir[2] * shift : 0);
        B.vert(px, py, pz, ring.col, ring.pat(px, py, pz, ring, yy, zz), ring.w);
      }
      return start;
    };
    const connect = (a, b) => {
      for (let k = 0; k < seg; k++) {
        const k1 = (k + 1) % seg;
        B.idx.push(a + k, b + k, a + k1, a + k1, b + k, b + k1);
      }
    };
    const fan = (rs, ci, flip) => {
      for (let k = 0; k < seg; k++) {
        const k1 = (k + 1) % seg;
        if (flip) B.idx.push(ci, rs + k1, rs + k); else B.idx.push(ci, rs + k, rs + k1);
      }
    };
    const centerVert = (ring, shift, dir) => B.vert(
      ring.c[0] + (dir ? dir[0] * shift : 0), ring.c[1] + (dir ? dir[1] * shift : 0), ring.c[2] + (dir ? dir[2] * shift : 0),
      ring.col, ring.pat(ring.c[0], ring.c[1], ring.c[2], ring, 0, 0), ring.w);
    const tangent = (i, sign) => {
      const a = rings[clamp(i, 0, rings.length - 1)].c, b = rings[clamp(i + sign, 0, rings.length - 1)].c;
      const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    };
    const cap = (i, isEnd, kind, len) => {
      const ring = rings[i], dir = tangent(i, isEnd ? 1 : -1);
      if (kind === 'round') {
        let prev = ringStart[i];
        const m = 3;
        for (let j = 1; j <= m; j++) {
          const a = (j / (m + 1)) * Math.PI / 2;
          const s = emit(ring, Math.cos(a), Math.sin(a) * len, dir);
          connect(prev, s);
          prev = s;
        }
        fan(prev, centerVert(ring, len, dir), isEnd);
      } else if (kind === 'flat') {
        const s = emit(ring, 1, 0, null);
        fan(s, centerVert(ring, 0, null), isEnd);
      }
    };
    const ringStart = rings.map((r) => emit(r, 1, 0, null));
    for (let i = 0; i < rings.length - 1; i++) connect(ringStart[i], ringStart[i + 1]);
    if (opt.capStart) cap(0, false, opt.capStart, opt.capLen0 || 0.03);
    if (opt.capEnd) cap(rings.length - 1, true, opt.capEnd, opt.capLen1 || 0.03);
  }

  // Ellipsoid (uv-sphere) appended to the builder; frame = [ex, ey, ez] orthonormal.
  function ellipsoid(B, c, radii, frame, col, w, segU, segV) {
    segU = segU || 12; segV = segV || 8;
    const start = B.n;
    for (let j = 0; j <= segV; j++) {
      const ph = (j / segV) * Math.PI, sy = Math.cos(ph), sr = Math.sin(ph);
      for (let i = 0; i < segU; i++) {
        const th = (i / segU) * Math.PI * 2;
        const lx = sr * Math.cos(th) * radii[0], ly = sy * radii[1], lz = sr * Math.sin(th) * radii[2];
        B.vert(c[0] + frame[0][0] * lx + frame[1][0] * ly + frame[2][0] * lz,
          c[1] + frame[0][1] * lx + frame[1][1] * ly + frame[2][1] * lz,
          c[2] + frame[0][2] * lx + frame[1][2] * ly + frame[2][2] * lz, col, [0, 0, 0, 0], w);
      }
    }
    for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
      const i1 = (i + 1) % segU, a = start + j * segU + i, b = start + j * segU + i1, d = start + (j + 1) * segU + i, e = start + (j + 1) * segU + i1;
      B.idx.push(a, b, d, b, e, d);
    }
  }

  // ------------------------------------------------------------------ anatomy (metres)
  // Neck axis: starts at the base of the neck, curves from 40 deg to 63 deg above horizontal.
  const NECK_LEN = 2.25;
  const neckAngle = (u) => 40 + 23 * (u / NECK_LEN);
  const neckTable = (() => {
    const pts = [[0.92, 2.61]];
    let x = 0.92, y = 2.61;
    for (let i = 1; i <= 225; i++) {
      const a = neckAngle(i * 0.01) * DEG;
      x += Math.cos(a) * 0.01; y += Math.sin(a) * 0.01;
      pts.push([x, y]);
    }
    return pts;
  })();
  const neckCenter = (u) => {
    const f = clamp(u, 0, NECK_LEN) * 100, i = Math.min(Math.floor(f), 224), t = f - i;
    return [lerp(neckTable[i][0], neckTable[i + 1][0], t), lerp(neckTable[i][1], neckTable[i + 1][1], t)];
  };
  const NECK_U = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.25];
  const NECK_THICK = [0.94, 0.80, 0.68, 0.58, 0.50, 0.43, 0.37, 0.33, 0.31];
  const NECK_WIDTH = [0.30, 0.22, 0.175, 0.145, 0.125, 0.11, 0.10, 0.095, 0.095];
  const HEAD_O = neckCenter(NECK_LEN);
  const HEAD_PITCH = -32 * DEG;
  const HX = [Math.cos(HEAD_PITCH), Math.sin(HEAD_PITCH)];   // head axis (towards muzzle)
  const HY = [-Math.sin(HEAD_PITCH), Math.cos(HEAD_PITCH)];  // head dorsal axis
  const headPt = (x, y, z) => [HEAD_O[0] + HX[0] * x + HY[0] * y, HEAD_O[1] + HX[1] * x + HY[1] * y, z];

  const LEG_Z = 0.21;
  // [y, xFront, xBack, halfWidth, ringTiltDeg]
  const FRONT_LEG = [
    [2.72, 0.80, 0.60, 0.035, 0], [2.60, 0.90, 0.55, 0.09, 0], [2.40, 1.00, 0.50, 0.13, 0], [2.20, 1.06, 0.48, 0.16, 0],
    [2.05, 1.08, 0.47, 0.175, 0], [1.90, 1.04, 0.46, 0.17, 0], [1.75, 0.95, 0.47, 0.155, 0], [1.62, 0.87, 0.52, 0.135, 0],
    [1.50, 0.84, 0.60, 0.115, 0], [1.35, 0.82, 0.64, 0.095, 0], [1.15, 0.795, 0.655, 0.078, 0], [1.00, 0.78, 0.66, 0.068, 0],
    [0.93, 0.785, 0.66, 0.066, 0], [0.86, 0.775, 0.655, 0.060, 0], [0.70, 0.76, 0.65, 0.047, 0], [0.45, 0.755, 0.645, 0.043, 0],
    [0.36, 0.76, 0.642, 0.047, 0], [0.30, 0.775, 0.635, 0.056, 0], [0.25, 0.80, 0.65, 0.052, 18], [0.19, 0.85, 0.69, 0.050, 32],
    [0.135, 0.885, 0.725, 0.058, 12], [0.10, 0.90, 0.735, 0.066, 3], [0.05, 0.918, 0.738, 0.072, 0], [0.00, 0.93, 0.74, 0.075, 0],
  ];
  const HIND_LEG = [
    [2.40, -0.60, -0.84, 0.03, 0], [2.34, -0.52, -0.92, 0.075, 0], [2.22, -0.44, -1.00, 0.125, 0], [2.05, -0.35, -1.06, 0.175, 0],
    [1.85, -0.28, -1.08, 0.20, 0], [1.68, -0.30, -1.06, 0.18, 0], [1.55, -0.33, -1.03, 0.15, 0], [1.42, -0.42, -1.00, 0.12, 0],
    [1.28, -0.56, -0.985, 0.095, 0], [1.15, -0.72, -0.99, 0.075, 0], [1.06, -0.83, -1.03, 0.065, 0], [1.00, -0.865, -1.055, 0.06, 0],
    [0.93, -0.875, -1.035, 0.052, 0], [0.80, -0.87, -1.01, 0.045, 0], [0.55, -0.86, -0.985, 0.042, 0], [0.38, -0.85, -0.975, 0.046, 0],
    [0.30, -0.835, -0.985, 0.056, 0], [0.25, -0.815, -0.97, 0.052, 18], [0.19, -0.77, -0.93, 0.050, 32], [0.135, -0.74, -0.895, 0.056, 12],
    [0.10, -0.728, -0.905, 0.064, 3], [0.05, -0.72, -0.905, 0.068, 0], [0.00, -0.71, -0.90, 0.07, 0],
  ];
  const TAIL = [ // [x, y, radius]
    [-0.99, 2.335, 0.036], [-1.07, 2.22, 0.030], [-1.115, 2.0, 0.024], [-1.125, 1.7, 0.019], [-1.12, 1.4, 0.016],
    [-1.11, 1.1, 0.014], [-1.105, 0.95, 0.022], [-1.10, 0.80, 0.045], [-1.095, 0.65, 0.048], [-1.09, 0.52, 0.032], [-1.085, 0.42, 0.006],
  ];

  // Coat pattern coordinates. S0 = 1/cell size on the body.
  const S0 = 1 / 0.22;
  const legScale = (y) => (y >= 1.7 ? S0 : y >= 0.9 ? lerp(S0, 10, sstep(1.7, 0.9, y)) : lerp(10, 14.3, sstep(0.9, 0.3, y)));
  const LEG_YTOP = 1.7;
  const legYint = (() => {
    const N = 440, y0 = 2.2, dy = y0 / N, a = new Float32Array(N + 1);
    a[N] = y0 * S0;
    for (let i = N - 1; i >= 0; i--) a[i] = a[i + 1] - legScale((i + 0.5) * dy) * dy;
    return (y) => { if (y >= y0) return y * S0; const f = clamp(y / dy, 0, N), i = Math.min(Math.floor(f), N - 1); return lerp(a[i], a[i + 1], f - i); };
  })();

  const CREAM = C3(0.93, 0.86, 0.72), WHITE = C3(0.96, 0.93, 0.86), HOOF = C3(0.25, 0.22, 0.20), PASTERN = C3(0.78, 0.74, 0.68);
  const DARK = C3(0.17, 0.10, 0.06), MANE = C3(0.20, 0.12, 0.07), TUFT = C3(0.07, 0.05, 0.04), MUZZLE = C3(0.50, 0.44, 0.38);

  // ------------------------------------------------------------------ skeleton
  function buildSkeleton() {
    const defs = [['root', null, [0, 0, 0]], ['hips', 'root', [-0.72, 2.20, 0]], ['chest', 'hips', [0.20, 2.30, 0]]];
    const nk = (k) => neckCenter(k * 0.375);
    defs.push(['neck1', 'chest', nk(0)], ['neck2', 'neck1', nk(1)], ['neck3', 'neck2', nk(2)], ['neck4', 'neck3', nk(3)],
      ['neck5', 'neck4', nk(4)], ['neck6', 'neck5', nk(5)], ['head', 'neck6', nk(6)]);
    defs.push(['tail1', 'hips', [-1.0, 2.33, 0]], ['tail2', 'tail1', [-1.115, 2.0, 0]], ['tail3', 'tail2', [-1.125, 1.65, 0]],
      ['tail4', 'tail3', [-1.12, 1.3, 0]], ['tail5', 'tail4', [-1.105, 0.95, 0]]);
    for (const [s, sg] of [['R', 1], ['L', -1]]) {
      defs.push(['scap' + s, 'chest', [0.62, 2.82, 0.21 * sg]], ['hum' + s, 'scap' + s, [0.95, 2.05, 0.23 * sg]],
        ['rad' + s, 'hum' + s, [0.60, 1.57, 0.21 * sg]], ['canF' + s, 'rad' + s, [0.72, 0.84, 0.20 * sg]],
        ['pasF' + s, 'canF' + s, [0.705, 0.28, 0.20 * sg]]);
      defs.push(['fem' + s, 'hips', [-0.72, 2.20, 0.24 * sg]], ['tib' + s, 'fem' + s, [-0.40, 1.55, 0.23 * sg]],
        ['canH' + s, 'tib' + s, [-0.97, 1.02, 0.21 * sg]], ['pasH' + s, 'canH' + s, [-0.91, 0.29, 0.21 * sg]]);
      defs.push(['ear' + s, 'head', headPt(-0.035, 0.085, 0.10 * sg)]);
    }
    const BI = {}, rest = [], parent = [];
    defs.forEach((d, i) => { BI[d[0]] = i; rest.push(new V3(d[2][0], d[2][1], d[2][2])); parent.push(d[1] === null ? -1 : BI[d[1]]); });
    return { BI, rest, parent, names: defs.map((d) => d[0]) };
  }

  // ------------------------------------------------------------------ geometry
  function buildGeometry(SK) {
    const B = new Builder();
    const { BI, rest } = SK;
    const R = (n) => [rest[BI[n]].x, rest[BI[n]].y, rest[BI[n]].z];
    const cumS = (rings) => { const s = [0]; for (let i = 1; i < rings.length; i++) s.push(s[i - 1] + Math.hypot(rings[i].c[0] - rings[i - 1].c[0], rings[i].c[1] - rings[i - 1].c[1], rings[i].c[2] - rings[i - 1].c[2])); return s; };
    const nearestS = (rings, s, x, y, z) => { let bi = 0, bd = 1e9; rings.forEach((r, i) => { const d = Math.hypot(r.c[0] - x, r.c[1] - y, (r.c[2] || 0) - (z || 0)); if (d < bd) { bd = d; bi = i; } }); return s[bi]; };
    const toRings = (rs) => rs.map((o) => {
      const t = o.tilt * DEG;
      return { c: [o.x, o.y, o.z || 0], ax: [Math.cos(t), Math.sin(t), 0], bx: [0, 0, 1], rt: Math.max(0.001, o.rf), rb: Math.max(0.001, o.rb), rs: Math.max(0.001, o.rs), e: o.e || 2, egg: o.egg || 0 };
    });

    // ---------------- trunk + neck (one continuous loft)
    const trunkCtrl = [
      // tx, ty, bx, by, halfWidth
      [-1.00, 2.34, -1.02, 2.00, 0.14, 0.05], [-0.90, 2.44, -0.88, 1.88, 0.29, 0.05], [-0.75, 2.50, -0.72, 1.80, 0.36, 0.08],
      [-0.50, 2.55, -0.48, 1.76, 0.40, 0.16], [-0.20, 2.62, -0.18, 1.69, 0.44, 0.26], [0.10, 2.72, 0.12, 1.62, 0.46, 0.30],
      [0.35, 2.85, 0.38, 1.58, 0.45, 0.30], [0.52, 2.94, 0.62, 1.57, 0.41, 0.30], [0.585, 2.96, 0.86, 1.68, 0.36, 0.28],
      [0.61, 2.968, 1.06, 1.93, 0.32, 0.24], [0.618, 2.97, 1.222, 2.25, 0.30, 0.18],
    ].map((r) => ({ x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, rf: Math.hypot(r[0] - r[2], r[1] - r[3]) / 2, rb: Math.hypot(r[0] - r[2], r[1] - r[3]) / 2, rs: r[4], tilt: Math.atan2(r[1] - r[3], r[0] - r[2]) / DEG, egg: r[5], e: 2.2, len: Math.hypot(r[0] - r[2], r[1] - r[3]) }));
    const trunkRings = toRings(resample(trunkCtrl, 0.035));
    for (let u = 0.03; u <= NECK_LEN + 1e-6; u += 0.03) {
      const c = neckCenter(u), a = neckAngle(u) * DEG;
      trunkRings.push({ c: [c[0], c[1], 0], ax: [-Math.sin(a), Math.cos(a), 0], bx: [0, 0, 1], rt: table(u, NECK_U, NECK_THICK) / 2, rb: table(u, NECK_U, NECK_THICK) / 2, rs: table(u, NECK_U, NECK_WIDTH), e: 2.1, egg: 0.15, u });
    }
    const ts = cumS(trunkRings);
    const sNeck0 = nearestS(trunkRings, ts, 0.92, 2.61, 0);
    // pattern coordinates per ring: linear on the trunk, tube-following (shrinking cells) up the neck
    let UN = 0, prevS = sNeck0;
    for (const r of trunkRings) {
      const u = r.u || 0;
      r.sN = lerp(S0, 1 / 0.125, clamp(u / NECK_LEN, 0, 1));
      if (ts[trunkRings.indexOf(r)] > sNeck0) UN += r.sN * (ts[trunkRings.indexOf(r)] - prevS);
      prevS = ts[trunkRings.indexOf(r)];
      r.UN = sNeck0 * S0 + UN;
      // blend into the tube-following coordinates only once the neck rings are roughly parallel
      // (the rings fan out around the withers, where a tube parametrisation would smear the pattern)
      r.t = sstep(sNeck0 + 0.05, sNeck0 + 0.75, ts[trunkRings.indexOf(r)]);
    }
    const trunkIds = ['hips', 'chest', 'neck1', 'neck2', 'neck3', 'neck4', 'neck5', 'neck6', 'head'].map((n) => BI[n]);
    const trunkJoints = [{ s: nearestS(trunkRings, ts, 0.20, 2.30, 0), b: 0.35 }, { s: sNeck0, b: 0.20 }];
    for (let k = 1; k <= 5; k++) { const c = neckCenter(k * 0.375); trunkJoints.push({ s: nearestS(trunkRings, ts, c[0], c[1], 0), b: 0.14 }); }
    trunkJoints.push({ s: ts[ts.length - 1], b: 0.10 });
    trunkRings.forEach((r, i) => {
      const w = chainW(ts[i], trunkJoints, trunkIds);
      r.w = w;
      const half = (r.rt + r.rb) / 2;
      r.pat = (px, py, pz, ring, yy, zz) => {
        const a = [px * S0, py * S0, pz * S0];
        const vent = sstep(0.35, 1.0, -yy / half);                 // belly side
        const str = 1 - 0.35 * vent;
        if (ring.t <= 0) return [a[0], a[1], a[2], str, 1];
        return [lerp(a[0], yy * ring.sN, ring.t), lerp(a[1], ring.UN, ring.t), lerp(a[2], zz * ring.sN, ring.t), str, lerp(1, S0 / ring.sN, ring.t)];
      };
      r.col = mix3(CREAM, WHITE, 0.6 * sstep(0.3, 1.0, -r.c[1] / 2.0));
    });
    loft(B, trunkRings, { seg: 40, capStart: 'round', capLen0: 0.07, capEnd: 'flat' });

    // ---------------- mane (ridge of hair along the dorsal line)
    {
      const hs = (h) => (0.72 + 0.28 * Math.abs(Math.sin(h * 91.7) * Math.cos(h * 37.3)));
      let prev = -1;
      trunkRings.forEach((r, i) => {
        const s = ts[i];
        const onNeck = sstep(sNeck0 - 0.25, sNeck0 + 0.25, s), onBack = 1 - sstep(ts[0] + 0.25, sNeck0 - 0.2, s);
        const top = sstep(sNeck0 - 0.3, sNeck0 + 0.1, s);
        if (s < ts[0] + 0.2 || s > ts[ts.length - 1] - 0.10) return;
        const h = lerp(0.012, 0.075, top) * hs(i * 0.37) * (0.6 + 0.4 * onBack);
        const w = lerp(0.016, 0.024, top);
        const offs = [[-0.012, -w], [0.55 * h, -0.6 * w], [h, 0], [0.55 * h, 0.6 * w], [-0.012, w]];
        const start = B.n;
        for (const [dy, dz] of offs) {
          const px = r.c[0] + r.ax[0] * (r.rt + dy), py = r.c[1] + r.ax[1] * (r.rt + dy);
          B.vert(px, py, dz, MANE, [0, 0, 0, 0], r.w);
        }
        if (prev >= 0) for (let j = 0; j < 4; j++) B.idx.push(prev + j, prev + j + 1, start + j, prev + j + 1, start + j + 1, start + j);
        prev = start;
      });
    }

    // ---------------- head
    const headRows = [ // x, yTop, yBottom, halfWidth
      [-0.17, 0.03, -0.07, 0.05], [-0.12, 0.09, -0.14, 0.085], [-0.04, 0.135, -0.185, 0.11], [0.05, 0.17, -0.21, 0.125],
      [0.13, 0.195, -0.215, 0.14], [0.21, 0.20, -0.20, 0.145], [0.30, 0.175, -0.175, 0.13], [0.40, 0.14, -0.15, 0.105],
      [0.50, 0.115, -0.125, 0.088], [0.60, 0.102, -0.10, 0.082], [0.675, 0.095, -0.082, 0.082], [0.725, 0.082, -0.062, 0.078],
    ];
    const headCtrl = headRows.map((r) => ({ x: r[0], y: (r[1] + r[2]) / 2, rf: (r[1] - r[2]) / 2, rb: (r[1] - r[2]) / 2, rs: r[3], tilt: 0, egg: -0.2, e: 2.3 }));
    const headRings = toRings(resample(headCtrl, 0.02)).map((r) => ({
      c: headPt(r.c[0], r.c[1], 0), ax: [HY[0], HY[1], 0], bx: [0, 0, 1], rt: r.rt, rb: r.rb, rs: r.rs, e: r.e, egg: r.egg, lx: r.c[0], ly: r.c[1],
    }));
    const headW = [[BI.head, 1]];
    const HS = 1 / 0.075;
    headRings.forEach((r) => {
      r.w = headW;
      r.pat = (px, py, pz, ring, yy, zz) => {
        const f = sstep(0.42, 0.66, ring.lx);                     // towards the muzzle
        return [ring.lx * HS, ring.ly * HS, pz * HS, 0.9 * (1 - 0.75 * f), S0 / HS];
      };
      r.col = mix3(CREAM, MUZZLE, sstep(0.40, 0.68, r.lx));
    });
    loft(B, headRings, { seg: 28, capStart: 'round', capLen0: 0.045, capEnd: 'round', capLen1: 0.045 });
    const headSurfZ = (lx, ly) => { // approximate half-width of the head surface at local (lx, ly)
      const i = clamp(Math.round((lx + 0.17) / 0.9 * (headRings.length - 1)), 0, headRings.length - 1), r = headRings[i];
      const v = clamp((ly - r.ly) / r.rt, -1, 1);
      return r.rs * Math.sqrt(Math.max(0, 1 - v * v)) * (1 + 0.2 * sstep(-0.3, 1, v));
    };
    const headFrame = [[HX[0], HX[1], 0], [HY[0], HY[1], 0], [0, 0, 1]];
    // eyes: lids (in the skinned mesh) + eyeballs (separate glossy meshes, added by the caller)
    const eyes = [];
    for (const sg of [1, -1]) {
      const ex = 0.205, ey = 0.085, ez = sg * 0.128;
      eyes.push({ pos: headPt(ex, ey, ez), radius: 0.035 });
      // eyelid ring
      const out = new V3(0.22, 0.25, sg).normalize();
      const t1 = new V3(HX[0], HX[1], 0).cross(out).normalize(), t2 = new V3().crossVectors(out, t1);
      const lid = [];
      const ringN = 14;
      const c = headPt(ex, ey, ez + sg * 0.004);
      for (let k = 0; k < ringN; k++) {
        const a = (k / ringN) * Math.PI * 2, rr = 0.035 + 0.004 * Math.cos(a); // thicker at the top/bottom
        const ring = [];
        for (let j = 0; j < 6; j++) {
          const b = (j / 6) * Math.PI * 2, tr = 0.0085;
          const p = new V3().copy(t1).multiplyScalar(Math.cos(a) * (rr + tr * Math.cos(b))).addScaledVector(t2, Math.sin(a) * (rr + tr * Math.cos(b))).addScaledVector(out, tr * Math.sin(b));
          ring.push(B.vert(c[0] + p.x, c[1] + p.y, c[2] + p.z, DARK, [0, 0, 0, 0], headW));
        }
        lid.push(ring);
      }
      for (let k = 0; k < ringN; k++) for (let j = 0; j < 6; j++) {
        const a = lid[k][j], b = lid[(k + 1) % ringN][j], c2 = lid[k][(j + 1) % 6], d = lid[(k + 1) % ringN][(j + 1) % 6];
        B.idx.push(a, c2, b, b, c2, d);
      }
      // nostril
      const np = headPt(0.715, 0.062, sg * 0.036);
      ellipsoid(B, np, [0.024, 0.008, 0.011], headFrame, C3(0.08, 0.06, 0.05), headW, 10, 6);
      // mouth line
      const mpts = [];
      for (let k = 0; k <= 10; k++) {
        const lx = lerp(0.50, 0.735, k / 10), ly = lerp(-0.058, -0.012, k / 10);
        mpts.push(headPt(lx, ly, sg * (headSurfZ(lx, ly) - 0.001)));
      }
      const mr = [];
      for (let k = 0; k < mpts.length; k++) {
        const a = mpts[Math.max(k - 1, 0)], b = mpts[Math.min(k + 1, mpts.length - 1)];
        const dir = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const up = new V3(HY[0], HY[1], 0), side = new V3().crossVectors(dir, up).normalize();
        const ring = [];
        for (let j = 0; j < 6; j++) {
          const an = (j / 6) * Math.PI * 2, r1 = 0.0042;
          ring.push(B.vert(mpts[k][0] + up.x * Math.cos(an) * r1 + side.x * Math.sin(an) * r1, mpts[k][1] + up.y * Math.cos(an) * r1 + side.y * Math.sin(an) * r1,
            mpts[k][2] + side.z * Math.sin(an) * r1, C3(0.10, 0.08, 0.07), [0, 0, 0, 0], headW));
        }
        mr.push(ring);
      }
      for (let k = 0; k < mr.length - 1; k++) for (let j = 0; j < 6; j++) {
        const a = mr[k][j], b = mr[k + 1][j], c2 = mr[k][(j + 1) % 6], d = mr[k + 1][(j + 1) % 6];
        B.idx.push(a, b, c2, b, d, c2);
      }
    }

    // ---------------- ears + ossicones
    const tubeAlong = (base, dirV, rows, colFn, str, sc, w) => {
      const d = new V3(dirV[0], dirV[1], dirV[2]).normalize();
      const ref = Math.abs(d.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0);
      const ax = ref.clone().addScaledVector(d, -ref.dot(d)).normalize();
      const bx = new V3().crossVectors(d, ax);
      const rings = rows.map((r) => ({
        c: [base[0] + d.x * r[0], base[1] + d.y * r[0], base[2] + d.z * r[0]], ax: [ax.x, ax.y, ax.z], bx: [bx.x, bx.y, bx.z],
        rt: r[1], rb: r[1], rs: r[2], e: 2, egg: 0, col: colFn(r[0]), w: w || headW,
        pat: (px, py, pz, ring, yy, zz) => [(px - base[0]) * sc, (py - base[1]) * sc, (pz - base[2]) * sc, str],
      }));
      loft(B, rings, { seg: 12, capStart: 'flat', capEnd: 'round', capLen1: rows[rows.length - 1][3] || 0.012 });
      return { d, ax, bx };
    };
    for (const sg of [1, -1]) {
      // ear: leaf-shaped, flat face looking forward
      const f = tubeAlong(headPt(-0.035, 0.085, sg * 0.10), [-0.30, 0.34, sg * 0.89],
        [[0.0, 0.022, 0.016], [0.04, 0.044, 0.013], [0.10, 0.056, 0.011], [0.16, 0.050, 0.009], [0.21, 0.032, 0.007], [0.245, 0.012, 0.004]],
        (t) => mix3(CREAM, WHITE, sstep(0.02, 0.12, t)), 0.45, 1 / 0.06, [[BI['ear' + (sg > 0 ? 'R' : 'L')], 1]]);
      // ossicone
      tubeAlong(headPt(-0.03, 0.155, sg * 0.058), [-0.30, 0.94, sg * 0.16],
        [[0.0, 0.027, 0.027], [0.05, 0.022, 0.022], [0.12, 0.020, 0.020], [0.165, 0.027, 0.027], [0.19, 0.031, 0.031]],
        (t) => mix3(C3(0.42, 0.30, 0.20), C3(0.12, 0.07, 0.04), sstep(0.06, 0.17, t)), 0.25, 1 / 0.05);
    }
    // median forehead boss
    ellipsoid(B, headPt(0.10, 0.185, 0), [0.05, 0.022, 0.04], headFrame, CREAM, headW, 12, 8);

    // ---------------- legs
    for (const [s, sg] of [['R', 1], ['L', -1]]) {
      for (const isFront of [true, false]) {
        const z = LEG_Z * sg;
        const rings = toRings(resample(legCtrl(isFront ? FRONT_LEG : HIND_LEG, z), 0.022));
        const s = cumS(rings);
        const names = isFront ? ['chest', 'scap' + s, 'hum' + s, 'rad' + s, 'canF' + s, 'pasF' + s] : ['hips', 'fem' + s, 'tib' + s, 'canH' + s, 'pasH' + s];
        const ids = names.map((n) => BI[n]);
        const jr = isFront ? [[0.62, 2.82, 0.15], [0.95, 2.05, 0.13], [0.60, 1.57, 0.10], [0.72, 0.84, 0.06], [0.705, 0.28, 0.045]]
          : [[-0.72, 2.20, 0.18], [-0.40, 1.55, 0.13], [-0.97, 1.02, 0.08], [-0.91, 0.29, 0.045]];
        const joints = jr.map((j) => ({ s: nearestS(rings, s, j[0], j[1], z), b: j[2] }));
        const x0 = isFront ? 0.72 : -0.75;
        rings.forEach((r, i) => {
          r.w = chainW(s[i], joints, ids);
          r.pat = (px, py, pz) => {
            const sc = legScale(py);
            const inner = sstep(0.0, 0.12, -sg * (pz - z));          // side facing the body
            const fade = sstep(0.32, 0.95, py);
            return [x0 * S0 + (px - x0) * sc, legYint(py), z * S0 + (pz - z) * sc, (0.30 + 0.70 * fade) * (1 - 0.4 * inner * sstep(0.9, 1.5, py)), S0 / sc];
          };
          const hoof = sstep(0.15, 0.08, r.c[1]);
          r.col = mix3(mix3(CREAM, WHITE, sstep(1.1, 0.6, r.c[1])), mix3(PASTERN, HOOF, hoof), sstep(0.34, 0.2, r.c[1]));
        });
        loft(B, rings, { seg: 20, capStart: 'round', capLen0: 0.03, capEnd: 'flat' });
      }
    }

    // ---------------- tail
    {
      const ctrl = TAIL.map((t) => ({ x: t[0], y: t[1], rf: t[2], rb: t[2], rs: t[2], tilt: 0, egg: 0, e: 2 }));
      const rings = toRings(resample(ctrl, 0.025));
      const s = cumS(rings);
      const ids = ['hips', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'].map((n) => BI[n]);
      const joints = [[-0.99, 2.335, 0.05], [-1.115, 2.0, 0.12], [-1.125, 1.65, 0.12], [-1.12, 1.3, 0.12], [-1.105, 0.95, 0.12]].map((j) => ({ s: nearestS(rings, s, j[0], j[1], 0), b: j[2] }));
      rings.forEach((r, i) => {
        r.w = chainW(s[i], joints, ids);
        r.pat = (px, py, pz, ring, yy, zz) => [yy * 9, -py * 9, zz * 9, 0.75 * sstep(1.1, 1.5, py), 0.6];
        r.col = mix3(CREAM, TUFT, sstep(1.02, 0.86, r.c[1]));
      });
      loft(B, rings, { seg: 12, capStart: 'round', capLen0: 0.02, capEnd: 'round', capLen1: 0.03 });
    }

    return { geometry: B.build(), eyes };
  }

  // ------------------------------------------------------------------ coat material
  const PATTERN_GLSL = /* glsl */`
    varying vec4 vPat;
    varying vec3 vRest;
    varying float vLine;
    vec3 gHash3(vec3 p) {
      p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
      return fract(sin(p) * 43758.5453123);
    }
    float gNoise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(gHash3(i).x, gHash3(i + vec3(1,0,0)).x, f.x), mix(gHash3(i + vec3(0,1,0)).x, gHash3(i + vec3(1,1,0)).x, f.x), f.y),
                 mix(mix(gHash3(i + vec3(0,0,1)).x, gHash3(i + vec3(1,0,1)).x, f.x), mix(gHash3(i + vec3(0,1,1)).x, gHash3(i + vec3(1,1,1)).x, f.x), f.y), f.z);
    }
    // 3D cellular noise: returns (F1, F2, cellRandom1, cellRandom2)
    vec4 gCells(vec3 x) {
      vec3 n = floor(x), f = fract(x);
      float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = gHash3(n + g);
        vec3 r = g + o - f;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; id = o.xy; } else if (d < d2) { d2 = d; }
      }
      return vec4(sqrt(d1), sqrt(d2), id);
    }
  `;
  const PATTERN_MAIN = /* glsl */`
    {
      vec3 q = vPat.xyz;
      vec3 wq = q + 0.20 * (vec3(gNoise(q * 1.6 + 7.1), gNoise(q * 1.6 + 19.7), gNoise(q * 1.6 + 3.3)) - 0.5);
      vec4 vo = gCells(wq);
      float edge = vo.y - vo.x;
      float lw = (0.058 + 0.022 * gNoise(q * 2.3 + 11.0)) * vLine;
      float aa = fwidth(edge) * 0.9 + 1e-4;
      float m = smoothstep(lw - aa, lw + aa, edge);      // 0 on the cream network lines, 1 inside a patch
      vec3 pcol = mix(vec3(0.250, 0.098, 0.030), vec3(0.090, 0.032, 0.011), vo.z);
      pcol *= mix(0.80, 1.10, smoothstep(0.0, 0.5, edge)) * (0.86 + 0.28 * gNoise(q * 3.7 + 5.0));
      float fur = 0.5 * gNoise(vRest * 150.0) + 0.5 * gNoise(vRest * 48.0);
      diffuseColor.rgb *= 0.92 + 0.16 * fur;
      diffuseColor.rgb = mix(diffuseColor.rgb, pcol, m * vPat.w);
    }
  `;
  function makeCoatMaterial() {
    // short sleek coat: a little sheen gives the soft rim light of fur at grazing angles
    const mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.74, metalness: 0.0,
      sheen: 0.55, sheenRoughness: 0.5, sheenColor: new THREE.Color().setRGB(0.50, 0.38, 0.25),
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aPat;\nattribute float aLine;\nvarying vec4 vPat;\nvarying vec3 vRest;\nvarying float vLine;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = aPat;\nvRest = position;\nvLine = aLine;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PATTERN_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + PATTERN_MAIN);
    };
    return mat;
  }

  // ------------------------------------------------------------------ gait
  const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  const _a = new V3(), _b = new V3(), _h1 = new V3(), _h2 = new V3();
  // Rotation taking the rest frame (r, h0) onto (d, h): r/d = bone direction, h0/h = hinge axis.
  function frameQuat(out, r, h0, d, h) {
    _h1.copy(h0).addScaledVector(r, -h0.dot(r)).normalize();
    _h2.copy(h).addScaledVector(d, -h.dot(d)).normalize();
    _a.crossVectors(r, _h1);
    _m1.makeBasis(r, _h1, _a);
    _b.crossVectors(d, _h2);
    _m2.makeBasis(d, _h2, _b);
    _m2.multiply(_m1.transpose());
    return out.setFromRotationMatrix(_m2);
  }

  class Giraffe {
    constructor() {
      const SK = buildSkeleton();
      this.SK = SK;
      const built = buildGeometry(SK);
      this.bones = SK.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
      this.bones.forEach((b, i) => {
        const p = SK.parent[i];
        if (p >= 0) { this.bones[p].add(b); b.position.copy(SK.rest[i]).sub(SK.rest[p]); }
        else b.position.copy(SK.rest[i]);
      });
      this.wq = this.bones.map(() => new THREE.Quaternion());
      this.wp = this.bones.map((_, i) => SK.rest[i].clone());
      this.restPos = this.bones.map((b) => b.position.clone());
      this.bones[0].updateMatrixWorld(true);
      this.skeleton = new THREE.Skeleton(this.bones);

      this.mesh = new THREE.SkinnedMesh(built.geometry, makeCoatMaterial());
      this.mesh.add(this.bones[0]);
      this.mesh.bind(this.skeleton);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.mesh.frustumCulled = false;

      // glossy eyeballs ride on the head bone
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0603, roughness: 0.08, metalness: 0.0 });
      const eyeGeo = new THREE.SphereGeometry(1, 20, 14);
      const hr = SK.rest[SK.BI.head];
      for (const e of built.eyes) {
        const m = new THREE.Mesh(eyeGeo, eyeMat);
        m.scale.setScalar(e.radius);
        m.position.set(e.pos[0] - hr.x, e.pos[1] - hr.y, e.pos[2] - hr.z);
        this.bones[SK.BI.head].add(m);
      }

      // speed is the walking speed at 1x; setGait() trades stride length against cadence for other speeds
      this.params = { period: 2.4, stride: 2.5, duty: 0.64, speed: 2.5 / 2.4 };
      this.reach = 0;
      this._legs = this._makeLegs(SK);
      this._tmp = { n: new V3(), pp: new V3(), u: new V3(), l: new V3(), h: new V3(), M: new V3(), K: new V3(), d: new V3(), q: [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], e: new THREE.Euler(), q1: new THREE.Quaternion(), q2: new THREE.Quaternion() };
      this.update(0);
    }

    // Stride length (m) -> period (s) at the nominal walking speed. Feet stay planted: stance travel = stride * duty.
    setGait(stride) {
      const P = this.params;
      P.stride = stride;
      P.period = stride / P.speed;
      const half = stride * P.duty * 0.5, fwd = 0.58 * half / 0.8;
      for (const leg of this._legs) {
        leg.xFront = leg.xN + (leg.isFront ? fwd : half);
        leg.xBack = leg.xN - (leg.isFront ? 2 * half - fwd : half);
      }
    }

    _makeLegs(SK) {
      const { BI, rest } = SK;
      const legs = [];
      for (const [s, sg, isFront, offset] of [['R', 1, false, 0.5], ['R', 1, true, 0.75], ['L', -1, false, 0.0], ['L', -1, true, 0.25]]) {
        const nm = isFront ? ['scap', 'hum', 'rad', 'canF', 'pasF'] : ['fem', 'tib', 'canH', 'pasH'];
        const idx = nm.map((n) => BI[n + s]);
        const toe = isFront ? new V3(0.93, 0, 0.20 * sg) : new V3(-0.71, 0, 0.21 * sg);
        const k = isFront ? 1 : 0;                               // index of the upper limb bone within idx
        const R0 = rest[idx[k]], M0 = rest[idx[k + 1]], K0 = rest[idx[k + 2]], F0 = rest[idx[k + 3]];
        const pole = new V3(isFront ? -1 : 1, 0, 0);
        const h0 = new V3().subVectors(K0, R0).normalize().cross(pole).normalize();
        const half = this.params.stride * this.params.duty * 0.5;
        // neutral toe x: under the shoulder joint (front) / hip joint (hind), so the limb is vertical at mid-stance
        const xN = isFront ? 1.175 : -0.72;
        legs.push({
          s, sg, isFront, offset, pole, h0, toe,
          is: isFront ? idx[0] : -1, iu: idx[k], il: idx[k + 1], ic: idx[k + 2], ip: idx[k + 3],
          L1: R0.distanceTo(M0), L2: M0.distanceTo(K0), Lc: K0.distanceTo(F0),
          r1: new V3().subVectors(M0, R0).normalize(), r2: new V3().subVectors(K0, M0).normalize(),
          r3: new V3().subVectors(F0, K0).normalize(), r4: new V3().subVectors(toe, F0).normalize(),
          o: new V3().subVectors(F0, toe),                           // toe -> fetlock (flat hoof)
          xN, xFront: xN, xBack: xN,
          lift: isFront ? 0.34 : 0.20, breakAngle: (isFront ? 50 : 46) * DEG, swingPitch: (isFront ? 14 : 10) * DEG,
          alphaRest: Math.atan2(F0.x - K0.x, K0.y - F0.y), alphaBreak: (isFront ? 9 : 12) * DEG, flex: (isFront ? -72 : 46) * DEG,
          flexPow: isFront ? 0.6 : 1.3, flexExp: isFront ? 2.2 : 1.5,
          tiltK: 0.6,                                            // how much the cannon follows the limb's swing angle
          zToe: toe.z, wasStance: true,
        });
      }
      this._legs = legs;
      this.setGait(this.params.stride);
      return legs;
    }

    _setLocal(i, q) {
      const b = this.bones[i], p = this.SK.parent[i];
      b.quaternion.copy(q);
      this.wq[i].multiplyQuaternions(this.wq[p], q);
      this.wp[i].copy(b.position).applyQuaternion(this.wq[p]).add(this.wp[p]);
    }
    _setWorld(i, q) {
      const b = this.bones[i], p = this.SK.parent[i];
      b.quaternion.copy(this.wq[p]).invert().multiply(q);
      this.wq[i].copy(q);
      this.wp[i].copy(b.position).applyQuaternion(this.wq[p]).add(this.wp[p]);
    }
    _euler(i, x, y, z) { this._tmp.e.set(x, y, z, 'YXZ'); this._tmp.q1.setFromEuler(this._tmp.e); this._setLocal(i, this._tmp.q1); }

    // Foot trajectory + analytic IK for one leg. ph: stride phase in [0,1).
    _solveLeg(leg, ph) {
      const P = this.params, T = this._tmp, beta = P.duty;
      const p = (ph + leg.offset) % 1;
      const xF = leg.xFront, xB = leg.xBack;
      let toeX, toeY, phi, alpha, sink = 0;
      if (p < beta) {                                   // stance: toe fixed to the (moving) ground
        const s = p / beta;
        toeX = xF + (xB - xF) * s;
        toeY = 0;
        const bo = sstep(0.76, 1.0, s);                  // break-over: heel lifts, hoof rolls onto the toe
        sink = 0.045 * Math.pow(Math.sin(Math.PI * Math.min(s / 0.9, 1)), 2);   // fetlock sinks under load at mid-stance
        phi = bo * leg.breakAngle;
        alpha = leg.alphaRest + leg.tiltK * Math.atan2(toeX - this.wp[leg.iu].x, this.wp[leg.iu].y) + bo * leg.alphaBreak;
      } else {                                          // swing
        const s = (p - beta) / (1 - beta), s2 = s * s, s3 = s2 * s;
        const vs = (xB - xF) * (1 - beta) / beta;        // ground speed in swing units (C1 continuity)
        toeX = (2 * s3 - 3 * s2 + 1) * xB + (s3 - 2 * s2 + s) * vs + (-2 * s3 + 3 * s2) * xF + (s3 - s2) * vs;
        toeY = leg.lift * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 1.3);
        phi = leg.breakAngle * (1 - sstep(0.25, 0.92, s)) + leg.swingPitch * Math.sin(Math.PI * Math.min(s / 0.92, 1));
        const Rw = this.wp[leg.iu];
        const a0 = leg.tiltK * Math.atan2(xB - Rw.x, Rw.y), a1 = leg.tiltK * Math.atan2(xF - Rw.x, Rw.y);
        alpha = leg.alphaRest + a0 * (1 - sstep(0, 0.5, s)) + a1 * sstep(0.55, 1.0, s) + leg.alphaBreak * (1 - sstep(0, 0.45, s))
          + leg.flex * Math.pow(Math.sin(Math.PI * Math.pow(s, leg.flexPow)), leg.flexExp);
      }
      if (leg.isFront) {                                // scapula swings with the limb
        const th = 0.26 * clamp((toeX - leg.xN) / (0.5 * (xF - xB)), -1.3, 1.3);
        this._tmp.e.set(0, 0, th, 'YXZ'); this._tmp.q1.setFromEuler(this._tmp.e);
        this._setLocal(leg.is, this._tmp.q1);
      }
      const c = Math.cos(phi), sn = Math.sin(phi);
      const Fx = toeX + leg.o.x * c + leg.o.y * sn, Fy = toeY - leg.o.x * sn + leg.o.y * c - sink;
      const Kx = Fx - Math.sin(alpha) * leg.Lc, Ky = Fy + Math.cos(alpha) * leg.Lc;
      const Rw = this.wp[leg.iu];
      T.n.set(Kx - Rw.x, Ky - Rw.y, leg.zToe - Rw.z);
      const d = T.n.length();
      T.n.divideScalar(d);
      const dc = clamp(d, Math.abs(leg.L1 - leg.L2) + 0.02, leg.L1 + leg.L2 - 0.003);
      if (d > this.reach) this.reach = d;
      const cosA = clamp((leg.L1 * leg.L1 + dc * dc - leg.L2 * leg.L2) / (2 * leg.L1 * dc), -1, 1);
      const sinA = Math.sqrt(1 - cosA * cosA);
      T.pp.copy(leg.pole).addScaledVector(T.n, -leg.pole.dot(T.n)).normalize();
      T.u.copy(T.n).multiplyScalar(cosA).addScaledVector(T.pp, sinA);
      T.M.copy(Rw).addScaledVector(T.u, leg.L1);
      T.K.copy(Rw).addScaledVector(T.n, dc);
      T.l.subVectors(T.K, T.M).normalize();
      T.h.crossVectors(T.n, leg.pole).normalize();
      T.d.set(Math.sin(alpha), -Math.cos(alpha), 0);
      frameQuat(T.q[0], leg.r1, leg.h0, T.u, T.h); this._setWorld(leg.iu, T.q[0]);
      frameQuat(T.q[1], leg.r2, leg.h0, T.l, T.h); this._setWorld(leg.il, T.q[1]);
      frameQuat(T.q[2], leg.r3, leg.h0, T.d, T.h); this._setWorld(leg.ic, T.q[2]);
      T.d.set(toeX - Fx, toeY - Fy, 0).normalize();
      frameQuat(T.q[3], leg.r4, leg.h0, T.d, T.h); this._setWorld(leg.ip, T.q[3]);
      const stance = p < beta;
      if (stance && leg.wasStance === false && this.onFootfall) this.onFootfall(leg, toeX - 0.09, leg.zToe);
      leg.wasStance = stance;
      return { toeX, toeY, phi, stance };
    }

    update(t) {
      const P = this.params, SK = this.SK, BI = SK.BI;
      const ph = ((t / P.period) % 1 + 1) % 1, TAU = Math.PI * 2;
      const mid = P.duty * 0.5, swMid = 1 - (1 - P.duty) * 0.5;
      const c4 = (x) => Math.cos(2 * TAU * x), c1 = (x) => Math.cos(TAU * x);
      // --- trunk: inverted-pendulum bob, roll towards the supporting side, yaw with the swinging hip
      // (the walking animal carries its trunk a little lower than the square-standing rest pose)
      const bH = -0.025 + 0.018 * c4(ph - mid), bC = -0.035 + 0.024 * c4(ph - (mid + 0.25));
      const rH = -0.020 * c1(ph - mid), rC = -0.018 * c1(ph - (mid + 0.25));
      const sH = -0.022 * c1(ph - mid), sC = -0.016 * c1(ph - (mid + 0.25));
      const yH = -0.022 * c1(ph - swMid), yC = -0.018 * c1(ph - (swMid + 0.25));
      this.bones[BI.hips].position.copy(this.restPos[BI.hips]).add(_a.set(0, bH, sH));
      this._euler(BI.hips, rH, yH, 0.004 * Math.sin(2 * TAU * ph));
      this.bones[BI.chest].position.copy(this.restPos[BI.chest]).add(_a.set(0, bC - bH, sC - sH));
      this._euler(BI.chest, rC - rH, yC - yH, 0);
      // --- neck: pumps forward/back once per stride (travelling wave), head stays steadier
      let fwd = 0;
      for (let k = 0; k < 6; k++) {
        const f = (k === 0 ? 0.044 : 0.019) * Math.cos(TAU * (ph - 0.07) - k * 0.38);
        fwd += f;
        this._euler(BI['neck' + (k + 1)], 0.012 * Math.sin(TAU * ph - k * 0.5), 0.006 * Math.sin(TAU * (ph - 0.3)), -f);
      }
      this._euler(BI.head, 0, 0.01 * Math.sin(TAU * (ph - 0.2)), 0.72 * fwd + 0.012 * Math.sin(2 * TAU * (ph - 0.1)));
      // --- tail: hanging, with a travelling lateral wave and an occasional swish
      const sw = Math.exp(-Math.pow((((t + 2.3) % 5.2) - 1.1) / 0.55, 2)) * Math.sin(TAU * 2.1 * t);
      for (let k = 0; k < 5; k++) {
        const a = (0.05 + 0.03 * k) * Math.sin(TAU * ph - k * 0.6) + sw * (0.12 + 0.07 * k);
        this._euler(BI['tail' + (k + 1)], a, 0, k === 0 ? 0.10 : 0.015 * Math.sin(TAU * ph * 2 - k));
      }
      // --- ears: the odd flick, on their own timers
      const flick = (per, off) => { const x = ((t + off) % per) / per - 0.08; return Math.exp(-Math.pow(x / 0.045, 2)) * Math.sin(x * 95); };
      const eR = flick(3.7, 0.4), eL = flick(5.3, 2.1);
      this._euler(BI.earR, 0.30 * eR + 0.025 * Math.sin(TAU * ph * 2), 0.22 * eR, 0);
      this._euler(BI.earL, -0.30 * eL - 0.025 * Math.sin(TAU * ph * 2 + 1.0), 0.22 * eL, 0);
      // --- legs
      for (const leg of this._legs) this._solveLeg(leg, ph);
    }
  }

  global.Giraffe = Giraffe;
})(window);
