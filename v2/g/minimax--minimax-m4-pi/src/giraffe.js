/* Procedural giraffe: skeleton, lofted skinned mesh, coat shader and leg IK.
   Two independent proportion sets (adult / calf) - the calf is NOT a scaled copy. No DOM access. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
  const { smooth, lerp, clamp, DEG } = G;

  // ------------------------------------------------------------------ specs
  // torso ring: [z, centreY, dorsal half-depth, ventral half-depth, half-width upper, half-width lower, superellipse exp]
  function adultSpec() {
    return {
      name: 'adult',
      patScale: 3.1, legPat: 1.7, headPat: 2.3, neckPat: 1.25,
      lineW: 0.085, patOffset: new V3(3.7, 11.3, 5.1),
      cream: 0xe9dcc0, patchA: 0x8a5527, patchB: 0x5d3515, dark: 0x1a1410,
      pivotY: 2.45, chestZ: 0.05,
      seg: { torso: 30, neck: 22, head: 22, leg: 14 },
      torso: [
        [-1.00, 2.30, 0.07, 0.07, 0.07, 0.07, 2.0],
        [-0.95, 2.30, 0.22, 0.20, 0.17, 0.19, 2.1],
        [-0.84, 2.27, 0.33, 0.33, 0.25, 0.29, 2.2],
        [-0.66, 2.27, 0.37, 0.38, 0.29, 0.34, 2.3],
        [-0.44, 2.29, 0.36, 0.35, 0.30, 0.34, 2.3],
        [-0.20, 2.33, 0.355, 0.34, 0.30, 0.34, 2.3],
        [0.05, 2.37, 0.39, 0.40, 0.29, 0.33, 2.3],
        [0.28, 2.41, 0.46, 0.48, 0.27, 0.32, 2.3],
        [0.50, 2.44, 0.52, 0.55, 0.24, 0.30, 2.2],
        [0.70, 2.44, 0.50, 0.55, 0.21, 0.28, 2.2],
        [0.88, 2.43, 0.42, 0.50, 0.18, 0.24, 2.1],
        [1.00, 2.43, 0.28, 0.36, 0.13, 0.17, 2.0],
        [1.05, 2.43, 0.10, 0.12, 0.05, 0.06, 2.0]
      ],
      front: {
        S: [0.19, 2.50, 0.50], E: [0.20, 1.93, 0.26], K: [0.20, 1.03, 0.29], F: [0.20, 0.25, 0.26], H: [0.20, 0.0, 0.33],
        toeZ: 0.09, hoofH: 0.10,
        r: [[0.10, 0.20, 0.24], [0.171, 0.251, 0.342], [0.142, 0.182, 0.205], [0.120, 0.142, 0.154], [0.091, 0.103, 0.108], [0.078, 0.085, 0.089],
          [0.087, 0.100, 0.093], [0.068, 0.073, 0.075], [0.054, 0.057, 0.062], [0.052, 0.057, 0.062], [0.068, 0.071, 0.080], [0.057, 0.059, 0.062],
          [0.068, 0.078, 0.071], [0.072, 0.09, 0.075]],
        kRot: 0.9, kSlide: 0.2, pole: 1
      },
      hind: {
        S: [0.19, 2.30, -0.62], E: [0.21, 1.80, -0.38], K: [0.21, 1.10, -0.80], F: [0.21, 0.25, -0.76], H: [0.21, 0.0, -0.69],
        toeZ: 0.086, hoofH: 0.10,
        r: [[0.11, 0.22, 0.26], [0.185, 0.269, 0.370], [0.146, 0.224, 0.258], [0.118, 0.157, 0.190], [0.087, 0.101, 0.123], [0.069, 0.076, 0.090],
          [0.078, 0.084, 0.112], [0.063, 0.065, 0.076], [0.052, 0.056, 0.060], [0.052, 0.056, 0.060], [0.065, 0.067, 0.076], [0.056, 0.058, 0.060],
          [0.065, 0.074, 0.067], [0.068, 0.086, 0.072]],
        kRot: 0.6, kSlide: 0.0, pole: -1
      },
      neck: {
        pivot: [0, 2.36, 0.72], len: 2.10, a0: 48, a1: 62, n: 6,
        r: [[-0.14, 0.20, 0.22, 0.34, 0.40], [-0.05, 0.20, 0.22, 0.36, 0.42], [0.0, 0.195, 0.21, 0.36, 0.42], [0.12, 0.17, 0.185, 0.31, 0.35],
          [0.3, 0.14, 0.15, 0.24, 0.26], [0.5, 0.12, 0.125, 0.19, 0.20], [0.7, 0.105, 0.11, 0.155, 0.16], [0.85, 0.098, 0.10, 0.135, 0.14],
          [0.95, 0.095, 0.095, 0.125, 0.13], [1.0, 0.095, 0.095, 0.12, 0.125]]
      },
      head: {
        pitch: -25, len: 0.70,
        r: [[-0.025, 0.0, 0.10, 0.11, 0.085, 0.08], [0.06, 0.01, 0.125, 0.14, 0.105, 0.095], [0.16, 0.01, 0.13, 0.16, 0.12, 0.10],
          [0.26, 0.0, 0.11, 0.145, 0.10, 0.085], [0.36, -0.005, 0.085, 0.11, 0.078, 0.065], [0.47, -0.01, 0.07, 0.085, 0.062, 0.052],
          [0.57, -0.01, 0.065, 0.075, 0.056, 0.05], [0.65, -0.01, 0.062, 0.07, 0.055, 0.05], [0.695, -0.01, 0.045, 0.05, 0.04, 0.038]],
        muzzle: [0.70, -0.035], mouthFrom: 0.47
      },
      eye: { d: 0.16, lat: 0.113, up: 0.052, r: 0.03 },
      ear: { d: 0.0, lat: 0.09, up: 0.035, len: 0.21, w: 0.062, t: 0.016 },
      oss: { d: 0.07, lat: 0.052, up: 0.125, h: 0.19, r: 0.024, kr: 0.036 },
      tail: { base: [0, 2.47, -0.97], len: 1.0, r0: 0.024, r1: 0.013, tuft: 0.2, tr: 0.05, n: 4 },
      mane: { h: 0.05, t: 0.013 }
    };
  }

  function calfSpec() {
    return {
      name: 'calf',
      patScale: 5.6, legPat: 1.6, headPat: 2.0, neckPat: 1.2,
      lineW: 0.115, patOffset: new V3(41.2, 7.9, 23.4),
      cream: 0xf0e4c8, patchA: 0xb27a3e, patchB: 0x8c5a28, dark: 0x1e1713,
      pivotY: 1.40, chestZ: 0.03,
      seg: { torso: 26, neck: 18, head: 20, leg: 12 },
      torso: [
        [-0.57, 1.40, 0.045, 0.045, 0.045, 0.045, 2.0],
        [-0.53, 1.40, 0.14, 0.13, 0.10, 0.115, 2.1],
        [-0.45, 1.385, 0.21, 0.21, 0.15, 0.175, 2.2],
        [-0.32, 1.38, 0.235, 0.235, 0.175, 0.20, 2.3],
        [-0.15, 1.385, 0.23, 0.225, 0.18, 0.20, 2.3],
        [0.03, 1.395, 0.235, 0.235, 0.175, 0.195, 2.3],
        [0.18, 1.41, 0.255, 0.26, 0.165, 0.19, 2.3],
        [0.31, 1.425, 0.285, 0.285, 0.15, 0.18, 2.2],
        [0.42, 1.43, 0.29, 0.29, 0.135, 0.17, 2.2],
        [0.51, 1.43, 0.25, 0.27, 0.115, 0.15, 2.1],
        [0.57, 1.43, 0.16, 0.19, 0.08, 0.10, 2.0],
        [0.60, 1.43, 0.06, 0.07, 0.03, 0.035, 2.0]
      ],
      front: {
        S: [0.115, 1.50, 0.28], E: [0.12, 1.17, 0.13], K: [0.12, 0.64, 0.15], F: [0.12, 0.17, 0.13], H: [0.12, 0.0, 0.18],
        toeZ: 0.062, hoofH: 0.07,
        r: [[0.06, 0.12, 0.145], [0.097, 0.143, 0.194], [0.084, 0.108, 0.121], [0.071, 0.085, 0.092], [0.055, 0.063, 0.066], [0.049, 0.054, 0.056],
          [0.056, 0.065, 0.060], [0.043, 0.046, 0.048], [0.033, 0.036, 0.039], [0.033, 0.036, 0.039], [0.044, 0.045, 0.052], [0.037, 0.038, 0.040],
          [0.044, 0.050, 0.045], [0.049, 0.061, 0.051]],
        kRot: 0.9, kSlide: 0.12, pole: 1
      },
      hind: {
        S: [0.115, 1.43, -0.36], E: [0.125, 1.12, -0.22], K: [0.125, 0.70, -0.47], F: [0.125, 0.17, -0.45], H: [0.125, 0.0, -0.40],
        toeZ: 0.058, hoofH: 0.07,
        r: [[0.066, 0.132, 0.156], [0.107, 0.156, 0.214], [0.087, 0.134, 0.154], [0.071, 0.095, 0.116], [0.054, 0.063, 0.077], [0.044, 0.049, 0.057],
          [0.052, 0.055, 0.073], [0.040, 0.041, 0.049], [0.032, 0.036, 0.039], [0.032, 0.036, 0.039], [0.042, 0.044, 0.050], [0.037, 0.038, 0.040],
          [0.042, 0.048, 0.043], [0.046, 0.057, 0.048]],
        kRot: 0.6, kSlide: 0.0, pole: -1
      },
      neck: {
        pivot: [0, 1.40, 0.42], len: 0.98, a0: 50, a1: 63, n: 6,
        r: [[-0.2, 0.125, 0.14, 0.20, 0.24], [-0.07, 0.125, 0.14, 0.215, 0.25], [0.0, 0.12, 0.13, 0.215, 0.25], [0.14, 0.105, 0.115, 0.185, 0.205],
          [0.32, 0.09, 0.095, 0.148, 0.158], [0.52, 0.079, 0.082, 0.122, 0.128], [0.72, 0.071, 0.074, 0.104, 0.108], [0.87, 0.068, 0.07, 0.094, 0.097],
          [0.96, 0.067, 0.067, 0.089, 0.092], [1.0, 0.067, 0.067, 0.087, 0.09]]
      },
      head: {
        pitch: -22, len: 0.44,
        r: [[-0.015, 0.0, 0.072, 0.078, 0.065, 0.06], [0.04, 0.008, 0.092, 0.098, 0.082, 0.072], [0.10, 0.01, 0.098, 0.108, 0.09, 0.076],
          [0.16, 0.004, 0.085, 0.098, 0.078, 0.066], [0.22, 0.0, 0.068, 0.078, 0.062, 0.054], [0.28, -0.004, 0.056, 0.062, 0.05, 0.045],
          [0.34, -0.006, 0.05, 0.054, 0.045, 0.042], [0.40, -0.006, 0.046, 0.05, 0.043, 0.04], [0.435, -0.006, 0.033, 0.036, 0.031, 0.03]],
        muzzle: [0.44, -0.026], mouthFrom: 0.27
      },
      eye: { d: 0.10, lat: 0.083, up: 0.042, r: 0.0245 },
      ear: { d: 0.0, lat: 0.068, up: 0.028, len: 0.165, w: 0.056, t: 0.014 },
      oss: { d: 0.045, lat: 0.037, up: 0.09, h: 0.06, r: 0.017, kr: 0.025 },
      tail: { base: [0, 1.55, -0.555], len: 0.56, r0: 0.016, r1: 0.009, tuft: 0.12, tr: 0.032, n: 4 },
      mane: { h: 0.034, t: 0.009 }
    };
  }
  G.giraffeSpecs = { adult: adultSpec, calf: calfSpec };

  // ------------------------------------------------------------------ loft builder
  const X_AXIS = new V3(1, 0, 0), Y_AXIS = new V3(0, 1, 0), Z_AXIS = new V3(0, 0, 1);
  const _ax = new V3(), _az = new V3(), _t = new V3(), _p = new V3();
  function Loft() {
    this.pos = []; this.idx = []; this.si = []; this.sw = []; this.pat = []; this.coat = [];
    this.count = 0;
  }
  // add a ring of `seg` vertices around centre c, in the plane normal to tangent t.
  Loft.prototype.ring = function (c, t, rxT, rxB, rzT, rzB, exp, seg, weights, patC, patS, coat, axRef) {
    _t.copy(t).normalize();
    _ax.copy(axRef || X_AXIS);
    _ax.addScaledVector(_t, -_ax.dot(_t)).normalize();
    _az.crossVectors(_t, _ax);
    const start = this.count, e = 2 / exp;
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * G.TAU;
      const cs = Math.cos(th), sn = Math.sin(th);
      const cx = Math.sign(cs) * Math.pow(Math.abs(cs), e), sx = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      const rx = sn >= 0 ? rxT : rxB, rz = sn >= 0 ? rzT : rzB;
      _p.copy(c).addScaledVector(_ax, cx * rx).addScaledVector(_az, sx * rz);
      this.pos.push(_p.x, _p.y, _p.z);
      const w = typeof weights === 'function' ? weights(_p, j) : weights;
      let sum = 0;
      for (let k = 0; k < w.length; k++) sum += w[k][1];
      for (let k = 0; k < 4; k++) {
        if (k < w.length) { this.si.push(w[k][0]); this.sw.push(w[k][1] / sum); }
        else { this.si.push(0); this.sw.push(0); }
      }
      this.pat.push(patC.x + (_p.x - c.x) * patS, patC.y + (_p.y - c.y) * patS, patC.z + (_p.z - c.z) * patS);
      this.coat.push(coat[0], coat[1], coat[2], 0);
    }
    this.count += seg;
    return start;
  };
  Loft.prototype.connect = function (a, b, seg) {
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      this.idx.push(a + j, a + j1, b + j, a + j1, b + j1, b + j);
    }
  };
  Loft.prototype.cap = function (r, seg, c, patC, patS, coat, weights, start) {
    const i = this.count++;
    this.pos.push(c.x, c.y, c.z);
    const w = typeof weights === 'function' ? weights(c, 0) : weights;
    let sum = 0;
    for (let k = 0; k < w.length; k++) sum += w[k][1];
    for (let k = 0; k < 4; k++) {
      if (k < w.length) { this.si.push(w[k][0]); this.sw.push(w[k][1] / sum); }
      else { this.si.push(0); this.sw.push(0); }
    }
    this.pat.push(patC.x, patC.y, patC.z);
    this.coat.push(coat[0], coat[1], coat[2], 0);
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      if (start) this.idx.push(i, r + j1, r + j);
      else this.idx.push(i, r + j, r + j1);
    }
  };

  // ------------------------------------------------------------------ coat shader
  const COAT_GLSL = `
    uniform vec3 uCream; uniform vec3 uPatchA; uniform vec3 uPatchB; uniform vec3 uDark;
    uniform float uLineW; uniform vec3 uPatOffset;
    varying vec3 vPat; varying vec4 vCoat;
    vec3 gHash3(vec3 p) {
      p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
      return fract(sin(p) * 43758.5453123);
    }
    float gVoronoi(vec3 x, out float rnd) {
      vec3 n = floor(x), f = fract(x);
      vec3 mg = vec3(0.0), mr = vec3(0.0); float md = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 r = g + gHash3(n + g) - f;
        float d = dot(r, r);
        if (d < md) { md = d; mr = r; mg = g; }
      }
      float bd = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = mg + vec3(float(i), float(j), float(k));
        vec3 r = g + gHash3(n + g) - f;
        vec3 dr = r - mr;
        if (dot(dr, dr) > 0.0001) bd = min(bd, dot(0.5 * (mr + r), normalize(dr)));
      }
      rnd = gHash3(n + mg + 17.0).x;
      return bd;
    }
    vec3 gCoat(vec3 pat, vec4 coat) {
      vec3 x = pat + uPatOffset;
      x += 0.075 * sin(x.yzx * 5.3 + 1.7) + 0.04 * sin(x.zxy * 11.7 + 0.3);
      float rnd;
      float bd = gVoronoi(x, rnd);
      float aa = clamp(fwidth(bd) * 1.4, 0.003, 0.25);
      float w = uLineW * (0.8 + 0.45 * rnd);
      float ptc = smoothstep(w - aa, w + aa, bd);
      float core = smoothstep(w, w + 0.34, bd);
      float rnd2 = fract(rnd * 7.31 + 0.37);
      vec3 pc = mix(uPatchA, uPatchB, core * (0.5 + 0.5 * rnd2)) * (0.86 + 0.28 * rnd2);
      vec3 col = mix(uCream, pc, ptc);
      col = mix(uCream * 0.97, col, coat.x);
      // fine fur grain
      float gr = fract(sin(dot(floor(pat * 90.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      col *= 0.95 + 0.1 * gr;
      col = mix(col, uDark, coat.y);
      return col * coat.z;
    }`;

  function coatMaterial(spec) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    const uniforms = {
      uCream: { value: new THREE.Color(spec.cream) }, uPatchA: { value: new THREE.Color(spec.patchA) },
      uPatchB: { value: new THREE.Color(spec.patchB) }, uDark: { value: new THREE.Color(spec.dark) },
      uLineW: { value: spec.lineW }, uPatOffset: { value: spec.patOffset }
    };
    mat.userData.uniforms = uniforms;
    mat.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aPat;\nattribute vec4 aCoat;\nvarying vec3 vPat;\nvarying vec4 vCoat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = aPat; vCoat = aCoat;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + COAT_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = gCoat(vPat, vCoat);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, vCoat.y);');
    };
    mat.customProgramCacheKey = function () { return 'giraffe-coat'; };
    return mat;
  }

  // ------------------------------------------------------------------ helpers
  const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4();
  const _x0 = new V3(), _z0 = new V3(), _x1 = new V3(), _z1 = new V3();
  // rotation taking the frame (lateral n0, direction d0) onto (n1, d1)
  function basisQuat(out, d0, n0, d1, n1) {
    _x0.copy(n0).addScaledVector(d0, -n0.dot(d0)).normalize(); _z0.crossVectors(_x0, d0);
    _x1.copy(n1).addScaledVector(d1, -n1.dot(d1)).normalize(); _z1.crossVectors(_x1, d1);
    _m0.makeBasis(_x0, d0, _z0); _m1.makeBasis(_x1, d1, _z1);
    _m0.transpose(); _m1.multiply(_m0);
    return out.setFromRotationMatrix(_m1);
  }

  function neckPoint(spec, s, out, tanOut) {
    const nk = spec.neck, L = nk.len;
    // integrate the centre line (angle varies linearly from a0 to a1)
    const n = 24, h = s / n;
    let y = nk.pivot[1], z = nk.pivot[2];
    for (let i = 0; i < n; i++) {
      const a = (nk.a0 + (nk.a1 - nk.a0) * ((i + 0.5) * h / L)) * DEG;
      y += Math.sin(a) * h; z += Math.cos(a) * h;
    }
    out.set(0, y, z);
    const a = (nk.a0 + (nk.a1 - nk.a0) * clamp(s / L, -0.2, 1.2)) * DEG;
    if (tanOut) tanOut.set(0, Math.sin(a), Math.cos(a));
    return out;
  }
  function tableLookup(tab, s) {
    // tab rows sorted by first column; linear interpolation
    if (s <= tab[0][0]) return tab[0];
    for (let i = 1; i < tab.length; i++) {
      if (s <= tab[i][0]) {
        const a = tab[i - 1], b = tab[i], f = (s - a[0]) / (b[0] - a[0]);
        return a.map((v, k) => v + (b[k] - v) * f);
      }
    }
    return tab[tab.length - 1];
  }

  // ------------------------------------------------------------------ Giraffe
  function Giraffe(kind) {
    const spec = kind === 'calf' ? calfSpec() : adultSpec();
    this.spec = spec;
    this.kind = kind;
    const B = (this.bones = {}), list = [];
    const bindPos = {};
    function bone(name, parent, pos) {
      const b = new THREE.Bone();
      b.name = name;
      b.userData.bind = new V3(pos[0], pos[1], pos[2]);
      if (parent) { b.position.copy(b.userData.bind).sub(B[parent].userData.bind); B[parent].add(b); }
      else b.position.copy(b.userData.bind);
      B[name] = b; list.push(b);
      return b;
    }
    const s = spec;
    bone('root', null, [0, 0, 0]);
    bone('hips', 'root', [0, s.pivotY, 0]);
    bone('chest', 'hips', [0, s.pivotY, s.chestZ]);
    const nk = s.neck, nb = nk.n, c = new V3(), tn = new V3();
    for (let i = 0; i < nb; i++) {
      neckPoint(s, (i / nb) * nk.len, c);
      bone('neck' + i, i === 0 ? 'chest' : 'neck' + (i - 1), [0, c.y, c.z]);
    }
    neckPoint(s, nk.len, c);
    const poll = c.clone();
    bone('head', 'neck' + (nb - 1), [0, c.y, c.z]);
    const hp = s.head.pitch * DEG;
    const ha = new V3(0, Math.sin(hp), Math.cos(hp)), hu = new V3(0, Math.cos(hp), -Math.sin(hp));
    const earBones = [];
    for (const sd of [1, -1]) {
      const e = s.ear;
      const base = poll.clone().addScaledVector(ha, e.d).addScaledVector(hu, e.up).add(new V3(sd * e.lat, 0, 0));
      bone('ear' + (sd > 0 ? 'L' : 'R'), 'head', [base.x, base.y, base.z]);
      earBones.push(sd);
    }
    this.legs = [];
    const loft = new Loft();
    const idx = (n) => list.indexOf(B[n]);
    const PAT = s.patScale;

    // ---- torso
    {
      const seg = s.seg.torso, rings = s.torso;
      let prev = -1;
      const chestI = idx('chest'), hipsI = idx('hips'), neck0 = idx('neck0');
      const zMin = rings[0][0], zMax = rings[rings.length - 1][0];
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i];
        const ctr = new V3(0, r[1], r[0]);
        const wf = function (p) {
          const wc = smooth(-0.3, 0.25, p.z - s.chestZ);
          const wn = 0.42 * smooth(0.45, 1.0, p.z) * smooth(r[1] + 0.05, r[1] + 0.42, p.y);
          const w = [];
          if (wn > 0.001) w.push([neck0, wn]);
          w.push([chestI, wc * (1 - wn)]);
          w.push([hipsI, (1 - wc) * (1 - wn)]);
          return w;
        };
        const coat = [1, 0, 1];
        const r0 = loft.ring(ctr, Z_AXIS, r[4], r[5], r[2], r[3], r[6], seg, wf, ctr.clone().multiplyScalar(PAT), PAT, coat);
        // lighter, less spotted underside
        for (let j = 0; j < seg; j++) {
          const low = smooth(-0.2, -0.95, Math.sin((j / seg) * G.TAU));
          loft.coat[(r0 + j) * 4] = 1 - 0.4 * low;
        }
        if (prev >= 0) loft.connect(prev, r0, seg);
        else loft.cap(r0, seg, new V3(0, r[1], r[0] - 0.02), ctr.clone().multiplyScalar(PAT), PAT, coat, wf, true);
        prev = r0;
      }
      const last = rings[rings.length - 1];
      loft.cap(prev, seg, new V3(0, last[1], last[0] + 0.015), new V3(0, last[1], last[0]).multiplyScalar(PAT), PAT, [1, 0, 1], [[chestI, 1]], false);
      void zMin; void zMax;
    }

    // ---- neck + mane
    const neckW = function (u) { // u in bone units 0..nb ; returns weights
      const i = clamp(Math.floor(u), 0, nb - 1), f = u - i;
      const w = [];
      if (f < 0.25 && i > 0) { const wp = 0.5 * (1 - f / 0.25); w.push([idx('neck' + (i - 1)), wp], [idx('neck' + i), 1 - wp]); }
      else if (f > 0.75 && i < nb - 1) { const wn = 0.5 * ((f - 0.75) / 0.25); w.push([idx('neck' + (i + 1)), wn], [idx('neck' + i), 1 - wn]); }
      else w.push([idx('neck' + i), 1]);
      return w;
    };
    {
      const seg = s.seg.neck, tab = nk.r, L = nk.len;
      let prev = -1, patC = null, prevC = null, prevS = 1;
      const chestI = idx('chest'), neck0 = idx('neck0');
      const stations = [];
      for (const row of tab) stations.push(row[0]);
      for (let i = 0; i < stations.length; i++) {
        const su = stations[i], ss = su * L;
        neckPoint(s, ss, c, tn);
        const row = tableLookup(tab, su);
        const sc = lerp(1, s.neckPat, clamp(su, 0, 1));
        if (!patC) patC = c.clone().multiplyScalar(PAT);
        else patC = patC.clone().add(c.clone().sub(prevC).multiplyScalar(PAT * 0.5 * (prevS + sc)));
        prevC = c.clone(); prevS = sc;
        let w;
        if (su < -0.1) w = [[chestI, 1]];
        else if (su < 0) w = [[chestI, 0.6], [neck0, 0.4]];
        else if (su < 0.05) w = [[chestI, 0.25], [neck0, 0.75]];
        else w = neckW(su * nb);
        const r0 = loft.ring(c.clone(), tn, row[1], row[2], row[3], row[4], 2.15, seg, w, patC, PAT * sc, [1, 0, 1]);
        if (prev >= 0) loft.connect(prev, r0, seg);
        else loft.cap(r0, seg, c.clone().addScaledVector(tn, -0.02), patC, PAT * sc, [1, 0, 1], w, true);
        prev = r0;
      }
      // mane: thin dark ridge along the dorsal line
      const m = s.mane, mseg = 6;
      let pm = -1, lastMane = null;
      const ms = [];
      for (let i = 0; i <= 14; i++) ms.push(lerp(0.03, 0.985, i / 14));
      for (let i = 0; i < ms.length; i++) {
        const su = ms[i];
        neckPoint(s, su * L, c, tn);
        const row = tableLookup(tab, su);
        const dorsal = new V3(0, tn.z, -tn.y);
        const fade = smooth(0.03, 0.1, su) * smooth(0.985, 0.93, su);
        const ctr = c.clone().addScaledVector(dorsal, row[3] + m.h * 0.45 * fade - 0.004);
        const w = neckW(su * nb);
        const r0 = loft.ring(ctr, tn, m.t * (0.4 + 0.6 * fade), m.t * (0.4 + 0.6 * fade), m.h * (0.25 + 0.75 * fade), m.h * 0.5, 2.0, mseg, w, ctr.clone().multiplyScalar(PAT), PAT, [0, 0.86, 1]);
        if (pm >= 0) loft.connect(pm, r0, mseg);
        else loft.cap(r0, mseg, ctr.clone().addScaledVector(tn, -0.01), ctr.clone().multiplyScalar(PAT), PAT, [0, 0.86, 1], w, true);
        pm = r0; lastMane = ctr.clone();
      }
      loft.cap(pm, mseg, lastMane.clone().addScaledVector(tn, 0.01), lastMane.clone().multiplyScalar(PAT), PAT, [0, 0.86, 1], neckW(0.985 * nb), false);
    }

    // ---- head
    {
      const seg = s.seg.head, hd = s.head, headI = idx('head'), lastNeck = idx('neck' + (nb - 1));
      let prev = -1, patC = null, prevC = null, prevS = s.neckPat;
      for (let i = 0; i < hd.r.length; i++) {
        const r = hd.r[i];
        const ctr = poll.clone().addScaledVector(ha, r[0]).addScaledVector(hu, r[1]);
        const sc = lerp(s.neckPat, s.headPat, smooth(-0.02, 0.12, r[0]));
        if (!patC) patC = poll.clone().multiplyScalar(PAT);
        else patC = patC.clone().add(ctr.clone().sub(prevC).multiplyScalar(PAT * 0.5 * (prevS + sc)));
        prevC = ctr.clone(); prevS = sc;
        const w = i === 0 ? [[lastNeck, 0.5], [headI, 0.5]] : [[headI, 1]];
        const f = r[0] / hd.len;
        const spot = 0.92 * smooth(hd.mouthFrom + 0.1, hd.mouthFrom - 0.14, r[0]);
        const dark = 0.34 * smooth(hd.mouthFrom - 0.02, hd.len - 0.04, r[0]);
        const r0 = loft.ring(ctr, ha, r[4], r[5], r[2], r[3], 2.2, seg, w, patC, PAT * sc, [spot, dark, 1]);
        // mouth line: darken the lateral vertices of the muzzle
        if (r[0] >= hd.mouthFrom) {
          const md = 0.75 * smooth(hd.mouthFrom, hd.mouthFrom + 0.08, r[0]) * smooth(hd.len + 0.02, hd.len - 0.03, r[0]);
          loft.coat[(r0 + 0) * 4 + 1] = Math.max(dark, md);
          loft.coat[(r0 + seg / 2) * 4 + 1] = Math.max(dark, md);
        }
        if (prev >= 0) loft.connect(prev, r0, seg);
        else loft.cap(r0, seg, ctr.clone().addScaledVector(ha, -0.012), patC, PAT * sc, [spot, dark, 1], w, true);
        prev = r0;
      }
      const lr = hd.r[hd.r.length - 1];
      const tip = poll.clone().addScaledVector(ha, lr[0]).addScaledVector(hu, lr[1]);
      loft.cap(prev, seg, tip.clone().addScaledVector(ha, 0.012), tip.clone().multiplyScalar(PAT), PAT * s.headPat, [0, 0.4, 1], [[headI, 1]], false);

      // ears
      for (const sd of [1, -1]) {
        const e = s.ear, eb = idx('ear' + (sd > 0 ? 'L' : 'R'));
        const base = B['ear' + (sd > 0 ? 'L' : 'R')].userData.bind;
        const dir = new V3(sd * 0.82, 0, 0).addScaledVector(hu, 0.34).addScaledVector(ha, -0.46).normalize();
        const wdir = hu.clone().addScaledVector(dir, -hu.dot(dir)).normalize();
        const st = [[0.0, 0.35, 0.5], [0.22, 0.85, 1.0], [0.5, 1.0, 1.0], [0.78, 0.72, 0.8], [1.0, 0.16, 0.4]];
        let pe = -1;
        for (let i = 0; i < st.length; i++) {
          const ctr = base.clone().addScaledVector(dir, (st[i][0] - 0.06) * e.len);
          const r0 = loft.ring(ctr, dir, e.w * st[i][1], e.w * st[i][1] * 0.8, e.t * st[i][2], e.t * st[i][2], 2.0, 8, [[eb, 1]], ctr.clone().multiplyScalar(PAT), PAT * s.headPat, [0.35, 0, 1.04], wdir);
          if (pe >= 0) loft.connect(pe, r0, 8);
          pe = r0;
        }
        loft.cap(pe, 8, base.clone().addScaledVector(dir, e.len * 0.97), base.clone().multiplyScalar(PAT), PAT, [0.35, 0, 1.04], [[eb, 1]], false);
      }
      // ossicones
      for (const sd of [1, -1]) {
        const o = s.oss;
        const base = poll.clone().addScaledVector(ha, o.d).addScaledVector(hu, o.up).add(new V3(sd * o.lat, 0, 0));
        const dir = hu.clone().multiplyScalar(0.95).addScaledVector(ha, -0.3).add(new V3(sd * 0.12, 0, 0)).normalize();
        const st = [[-0.03, 1.25, 0], [0.25, 0.95, 0], [0.7, 0.9, 0], [0.86, 1.45, 0.9], [0.97, 1.25, 0.9], [1.03, 0.6, 0.9]];
        let po = -1;
        for (let i = 0; i < st.length; i++) {
          const ctr = base.clone().addScaledVector(dir, st[i][0] * o.h);
          const r0 = loft.ring(ctr, dir, o.r * st[i][1], o.r * st[i][1], o.r * st[i][1], o.r * st[i][1], 2.0, 8, [[headI, 1]], ctr.clone().multiplyScalar(PAT), PAT * s.headPat, [0, st[i][2] * 0.9, 1]);
          if (po >= 0) loft.connect(po, r0, 8);
          po = r0;
        }
        loft.cap(po, 8, base.clone().addScaledVector(dir, o.h * 1.05), base.clone().multiplyScalar(PAT), PAT, [0, 0.9, 1], [[headI, 1]], false);
      }
    }

    // ---- legs
    const buildLeg = (parentName, L, side, front) => {
      const sd = side, seg = s.seg.leg;
      const P = (a) => new V3(a[0] * sd, a[1], a[2]);
      const S = P(L.S), E = P(L.E), K = P(L.K), F = P(L.F), H = P(L.H);
      const pI = idx(parentName);
      const nU = (front ? 'shoulder' : 'thigh') + (sd > 0 ? 'L' : 'R');
      const nL = (front ? 'forearm' : 'shin') + (sd > 0 ? 'L' : 'R');
      const nC = (front ? 'cannon' : 'hcannon') + (sd > 0 ? 'L' : 'R');
      const nP = 'pastern' + (front ? 'F' : 'H') + (sd > 0 ? 'L' : 'R');
      bone(nU, parentName, [S.x, S.y, S.z]);
      bone(nL, nU, [E.x, E.y, E.z]);
      bone(nC, nL, [K.x, K.y, K.z]);
      bone(nP, nC, [F.x, F.y, F.z]);
      const U = idx(nU), Lw = idx(nL), Cw = idx(nC), Pw = idx(nP);
      const R = L.r;
      const up = S.clone().add(new V3(-sd * 0.075, front ? 0.17 : 0.15, front ? -0.03 : -0.04));
      const mid = S.clone().lerp(E, 0.5).add(new V3(-sd * 0.02, 0, front ? 0.02 : -0.04));
      const hoofTop = new V3(H.x, L.hoofH, H.z - 0.004);
      const st = [
        { c: up, r: R[0], w: [[U, 1]], spot: 1 },
        { c: mid, r: R[1], w: [[U, 1]], spot: 1 },
        { c: E, r: R[2], w: [[U, 0.5], [Lw, 0.5]], spot: 1 },
        { c: E.clone().lerp(K, 0.25), r: R[3], w: [[Lw, 0.88], [U, 0.12]], spot: 1 },
        { c: E.clone().lerp(K, 0.55), r: R[4], w: [[Lw, 1]], spot: 0.95 },
        { c: E.clone().lerp(K, 0.82), r: R[5], w: [[Lw, 0.85], [Cw, 0.15]], spot: 0.78 },
        { c: K, r: R[6], w: [[Lw, 0.5], [Cw, 0.5]], spot: 0.6, dz: front ? 0.008 : -0.016 },
        { c: K.clone().lerp(F, 0.15), r: R[7], w: [[Cw, 0.85], [Lw, 0.15]], spot: 0.42 },
        { c: K.clone().lerp(F, 0.5), r: R[8], w: [[Cw, 1]], spot: 0.3 },
        { c: K.clone().lerp(F, 0.85), r: R[9], w: [[Cw, 0.85], [Pw, 0.15]], spot: 0.2 },
        { c: F, r: R[10], w: [[Cw, 0.5], [Pw, 0.5]], spot: 0.12 },
        { c: F.clone().lerp(hoofTop, 0.6), r: R[11], w: [[Pw, 1]], spot: 0.02 },
        { c: hoofTop.clone().add(new V3(0, 0.012, 0)), r: R[12], w: [[Pw, 1]], spot: 0, dark: 0 },
        { c: hoofTop.clone().add(new V3(0, 0.006, 0.004)), r: R[12], w: [[Pw, 1]], spot: 0, dark: 1 },
        { c: new V3(H.x, 0.0, H.z + 0.012), r: R[13], w: [[Pw, 1]], spot: 0, dark: 1 }
      ];
      let prev = -1, patC = null, prevC = null, prevS = 1;
      const down = new V3(0, -1, 0);
      for (let i = 0; i < st.length; i++) {
        const q = st[i];
        const ctr = q.c.clone(); if (q.dz) ctr.z += q.dz;
        const sc = lerp(1, s.legPat, smooth(0.1, 0.75, i / (st.length - 1))) * (i >= 7 ? 1.15 : 1);
        if (!patC) patC = ctr.clone().multiplyScalar(PAT);
        else patC = patC.clone().add(ctr.clone().sub(prevC).multiplyScalar(PAT * 0.5 * (prevS + sc)));
        prevC = ctr.clone(); prevS = sc;
        const coat = [q.spot, q.dark || 0, 1];
        const r0 = loft.ring(ctr, down, q.r[0], q.r[0], q.r[1], q.r[2], 2.15, seg, q.w, patC, PAT * sc, coat);
        if (prev >= 0) loft.connect(prev, r0, seg);
        else loft.cap(r0, seg, ctr.clone().add(new V3(0, 0.03, 0)), patC, PAT, coat, q.w, true);
        prev = r0;
      }
      loft.cap(prev, seg, new V3(H.x, 0.0, H.z + 0.012), new V3(H.x, 0, H.z).multiplyScalar(PAT), PAT, [0, 1, 1], [[Pw, 1]], false);

      const parentBind = B[parentName].userData.bind;
      const rel = (v) => v.clone().sub(parentBind);
      const leg = {
        front, side: sd, parent: B[parentName],
        upper: B[nU], lower: B[nL], cannon: B[nC], pastern: B[nP],
        S: rel(S), E0: rel(E), K0: rel(K), F0: rel(F),
        dLower0: K.clone().sub(E).normalize(), dCannon0: F.clone().sub(K).normalize(),
        lowerLen: K.distanceTo(E), cannonLen: F.distanceTo(K),
        o: F.clone().sub(H), toeZ: L.toeZ, H0: H.clone(), Sbind: S.clone(),
        kRot: L.kRot, kSlide: L.kSlide, pole: L.pole
      };
      leg.swing0 = Math.atan2(leg.F0.z - leg.S.z, -(leg.F0.y - leg.S.y));
      leg.maxReach = S.distanceTo(E) + leg.lowerLen + leg.cannonLen;
      leg.jointY = S.y; // shoulder / hip joint height in bind
      this.legs.push(leg);
    };
    buildLeg('chest', s.front, 1, true);
    buildLeg('chest', s.front, -1, true);
    buildLeg('hips', s.hind, 1, false);
    buildLeg('hips', s.hind, -1, false);

    // ---- tail
    {
      const tl = s.tail, seg = 8;
      const base = new V3(tl.base[0], tl.base[1], tl.base[2]);
      const dir = new V3(0, -1, -0.1).normalize();
      const tn = [];
      for (let i = 0; i < tl.n; i++) tn.push('tail' + i);
      let prevName = 'hips';
      const pts = [];
      for (let i = 0; i < tl.n; i++) {
        const p = base.clone().addScaledVector(dir, (i / tl.n) * tl.len * 0.8);
        pts.push(p);
        bone(tn[i], prevName, [p.x, p.y, p.z]);
        prevName = tn[i];
      }
      const st = [];
      const tube = [0, 0.12, 0.26, 0.4, 0.54, 0.66, 0.76];
      for (const f of tube) st.push([f, lerp(tl.r0, tl.r1, f / 0.76), 0]);
      const t0 = 0.78;
      st.push([t0, tl.r1 * 1.1, 0.2], [t0 + 0.03, tl.tr * 0.75, 1], [t0 + 0.09, tl.tr, 1], [t0 + 0.15, tl.tr * 0.8, 1], [t0 + 0.21, tl.tr * 0.25, 1]);
      let prev = -1;
      for (let i = 0; i < st.length; i++) {
        const f = st[i][0];
        const ctr = base.clone().addScaledVector(dir, f * tl.len);
        const u = f / 0.8 * tl.n;
        let w;
        if (u <= 0) w = [[idx('tail0'), 1]];
        else {
          const k = clamp(Math.floor(u), 0, tl.n - 1), ff = u - k;
          if (ff < 0.3 && k > 0) w = [[idx(tn[k - 1]), 0.5 * (1 - ff / 0.3)], [idx(tn[k]), 1 - 0.5 * (1 - ff / 0.3)]];
          else if (ff > 0.7 && k < tl.n - 1) w = [[idx(tn[k + 1]), 0.5 * ((ff - 0.7) / 0.3)], [idx(tn[k]), 1 - 0.5 * ((ff - 0.7) / 0.3)]];
          else w = [[idx(tn[k]), 1]];
        }
        const r = st[i][1];
        const r0 = loft.ring(ctr, dir, r, r, r, r, 2.0, seg, w, ctr.clone().multiplyScalar(PAT), PAT * 2, [0.25, st[i][2] * 0.95, 1]);
        if (prev >= 0) loft.connect(prev, r0, seg);
        else loft.cap(r0, seg, ctr.clone().addScaledVector(dir, -0.02), ctr.clone().multiplyScalar(PAT), PAT, [0.25, 0, 1], w, true);
        prev = r0;
      }
      const end = base.clone().addScaledVector(dir, (st[st.length - 1][0] + 0.012) * tl.len);
      loft.cap(prev, seg, end, end.clone().multiplyScalar(PAT), PAT, [0, 0.95, 1], [[idx(tn[tl.n - 1]), 1]], false);
      this.tailBones = tn.map((n) => B[n]);
    }

    // ---- assemble
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(loft.pos, 3));
    geo.setAttribute('aPat', new THREE.Float32BufferAttribute(loft.pat, 3));
    geo.setAttribute('aCoat', new THREE.Float32BufferAttribute(loft.coat, 4));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(loft.si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(loft.sw, 4));
    geo.setIndex(loft.idx);
    geo.computeVertexNormals();
    this.geometry = geo;

    const root = B.root;
    root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(list);
    this.material = coatMaterial(spec);
    const mesh = new THREE.SkinnedMesh(geo, this.material);
    mesh.add(root);
    mesh.bind(this.skeleton);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.mesh = mesh;
    this.neckBones = []; for (let i = 0; i < nb; i++) this.neckBones.push(B['neck' + i]);

    // muzzle marker (lower lip) and eyes / nostrils, rigidly attached to the head bone
    const hb = B.head;
    const mz = s.head.muzzle;
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.copy(poll).addScaledVector(ha, mz[0]).addScaledVector(hu, mz[1]).sub(hb.userData.bind);
    hb.add(this.muzzle);
    this.headTop = new THREE.Object3D();
    this.headTop.position.copy(poll).addScaledVector(hu, s.head.r[2][2] + s.oss.h).sub(hb.userData.bind);
    hb.add(this.headTop);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0705, roughness: 0.12, metalness: 0.0 });
    const eyeGeo = new THREE.SphereGeometry(1, 14, 10);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x17110e, roughness: 0.6 });
    this.headParts = [];
    for (const sd of [1, -1]) {
      const e = s.eye;
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(e.r);
      eye.position.copy(poll).addScaledVector(ha, e.d).addScaledVector(hu, e.up).add(new V3(sd * e.lat, 0, 0)).sub(hb.userData.bind);
      hb.add(eye); this.headParts.push(eye);
      // nostril: a flat dark slit lying on the upper side of the muzzle
      const hlr = s.head.r[s.head.r.length - 2];
      const nd = new THREE.Mesh(eyeGeo, darkMat);
      nd.scale.set(hlr[4] * 0.2, hlr[2] * 0.07, hlr[2] * 0.5);
      const nrm = new V3(sd * 0.78, 0, 0).addScaledVector(hu, 0.62).normalize();
      const np = poll.clone().addScaledVector(ha, hlr[0] - hlr[2] * 0.1).addScaledVector(hu, hlr[1] + hlr[2] * 0.45).add(new V3(sd * hlr[4] * 0.6, 0, 0)).sub(hb.userData.bind);
      nd.position.copy(np);
      const nz = ha.clone().addScaledVector(nrm, -ha.dot(nrm)).normalize();
      const nx = new V3().crossVectors(nrm, nz);
      nd.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nx, nrm, nz));
      hb.add(nd); this.headParts.push(nd);
    }
    this.bindHeight = s.pivotY;
  }

  // ------------------------------------------------------------ foot target
  // foot: {x,y,z: hoof sole centre (world), nx,ny,nz: ground normal, yaw, pitch}
  // pitch > 0: heel raised (the caller has already pivoted the sole centre about the toe)
  const _qa = new Q4(), _qy = new Q4(), _qg = new Q4(), _qx = new Q4(), _v = new V3(), _v2 = new V3(), _nv = new V3();
  Giraffe.prototype.footTarget = function (foot, leg, outF, outQ) {
    _nv.set(foot.nx, foot.ny, foot.nz);
    _qa.setFromUnitVectors(Y_AXIS, _nv);
    _qy.setFromAxisAngle(Y_AXIS, foot.yaw);
    _qg.copy(_qa).multiply(_qy);
    _qx.setFromAxisAngle(X_AXIS, foot.pitch);
    outQ.copy(_qg).multiply(_qx);
    outF.set(foot.x, foot.y, foot.z).add(_v2.copy(leg.o).applyQuaternion(outQ));
    return outF;
  };

  // ------------------------------------------------------------ leg IK
  const _pq = new Q4(), _ps = new V3(), _ppos = new V3(), _inv = new THREE.Matrix4();
  const _Fl = new V3(), _rel = new V3(), _E = new V3(), _e = new V3(), _pole = new V3(), _K = new V3(), _Fc = new V3();
  const _d1 = new V3(), _d2 = new V3(), _n = new V3();
  const _qU = new Q4(), _qL = new Q4(), _qC = new Q4(), _qP = new Q4(), _qi = new Q4(), _qj = new Q4();
  // Solve one leg. Fw: fetlock target (world), Qhoof: desired hoof orientation (world).
  // Returns the remaining distance if the target was out of reach (0 when reachable).
  Giraffe.prototype.solveLeg = function (leg, Fw, Qhoof) {
    const parent = leg.parent;
    parent.matrixWorld.decompose(_ppos, _pq, _ps);
    _inv.copy(parent.matrixWorld).invert();
    _Fl.copy(Fw).applyMatrix4(_inv);
    _rel.subVectors(_Fl, leg.S);
    const swing = Math.atan2(_rel.z, -_rel.y) - leg.swing0;
    _qU.setFromAxisAngle(X_AXIS, -leg.kRot * swing);
    // the shoulder / hip slides along the trunk with the limb swing and sinks a little when the leg has to reach far
    leg.upper.position.copy(leg.S);
    leg.upper.position.z += leg.kSlide * swing;
    leg.upper.position.y -= leg.drop || 0;
    _E.copy(leg.E0).sub(leg.S).applyQuaternion(_qU).add(leg.upper.position);
    const a = leg.lowerLen, b = leg.cannonLen;
    const d = _E.distanceTo(_Fl);
    const dc = clamp(d, Math.abs(a - b) + 1e-3, a + b - 1e-4);
    _e.subVectors(_Fl, _E).divideScalar(d);
    const cosA = clamp((a * a + dc * dc - b * b) / (2 * a * dc), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    _pole.set(0, 0, leg.pole);
    _pole.addScaledVector(_e, -_pole.dot(_e));
    if (_pole.lengthSq() < 1e-8) _pole.set(0, 0, 1);
    _pole.normalize();
    _K.copy(_E).addScaledVector(_e, a * cosA).addScaledVector(_pole, a * sinA);
    _n.crossVectors(_e, _pole);
    if (_n.x < 0) _n.negate();
    _d1.subVectors(_K, _E).divideScalar(a);
    _Fc.copy(_E).addScaledVector(_e, dc);
    _d2.subVectors(_Fc, _K).divideScalar(b);
    basisQuat(_qL, leg.dLower0, X_AXIS, _d1, _n);
    basisQuat(_qC, leg.dCannon0, X_AXIS, _d2, _n);
    leg.upper.quaternion.copy(_qU);
    leg.lower.quaternion.copy(_qi.copy(_qU).invert()).multiply(_qL);
    leg.cannon.quaternion.copy(_qi.copy(_qL).invert()).multiply(_qC);
    // qL and qC are both orientations in the parent (trunk) space, so the pastern's local rotation is qC^-1 * (parentWorld^-1 * hoofWorld)
    _qP.copy(_pq).invert().multiply(Qhoof);
    leg.pastern.quaternion.copy(_qi.copy(_qC).invert()).multiply(_qP);
    return Math.max(0, d - (a + b));
  };

  // ------------------------------------------------------------ pose
  // p: { x, z, yaw, bodyY, pitch, roll, chestPitch, chestYaw, neckPitch, neckCurl, neckYaw, neckRoll,
  //      headPitch, headYaw, headRoll, tail:[[x,z]..], ears:[l,r], feet:[4 x foot] }
  const _F = new V3(), _Qh = new Q4();
  Giraffe.prototype.setPose = function (p) {
    const B = this.bones, mesh = this.mesh, s = this.spec;
    mesh.position.set(p.x, 0, p.z);
    mesh.rotation.set(0, p.yaw, 0);
    B.hips.position.set(0, p.bodyY, p.bodyZ || 0);
    B.hips.rotation.set(p.pitch, 0, p.roll, 'XYZ');
    B.chest.rotation.set(p.chestPitch || 0, p.chestYaw || 0, 0, 'XYZ');
    const nb = this.neckBones.length;
    for (let i = 0; i < nb; i++) {
      const base = i === 0 ? 0.7 : i === 1 ? 0.3 : 0;
      this.neckBones[i].rotation.set(
        p.neckPitch * base + p.neckCurl * (i / 15),
        p.neckYaw * base + p.neckYaw2 * (i / 15),
        p.neckRoll * base + p.neckRoll2 * (i / 15), 'XYZ');
    }
    B.head.rotation.set(p.headPitch, p.headYaw, p.headRoll, 'YXZ');
    const tl = p.tail || [];
    for (let i = 0; i < this.tailBones.length; i++) {
      const a = tl[i] || [0, 0];
      this.tailBones[i].rotation.set(a[0], 0, a[1]);
    }
    const er = p.ears || [0, 0];
    B.earL.rotation.set(0, er[0], er[0] * 0.5);
    B.earR.rotation.set(0, -er[1], -er[1] * 0.5);
    mesh.updateMatrixWorld(true);
    let miss = 0;
    for (let i = 0; i < 4; i++) {
      const leg = this.legs[i];
      leg.drop = p.legDrop ? p.legDrop[i] : 0;
      this.footTarget(p.feet[i], leg, _F, _Qh);
      miss = Math.max(miss, this.solveLeg(leg, _F, _Qh));
    }
    return miss;
  };

  Giraffe.prototype.muzzleWorld = function (out) {
    this.mesh.updateMatrixWorld(true);
    return this.muzzle.getWorldPosition(out);
  };

  G.Giraffe = Giraffe;
})();
