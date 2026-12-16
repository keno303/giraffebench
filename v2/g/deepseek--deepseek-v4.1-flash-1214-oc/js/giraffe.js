/* Giraffes — procedural anatomy, articulated IK legs, coat mapping, secondary motion. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;
  const Q4 = THREE.Quaternion;
  const clamp = G.clamp, sstep = G.sstep, mix = G.mix, mod = G.mod;
  const Y_AXIS = new V3(0, 1, 0);
  const X_AXIS = new V3(1, 0, 0);
  const TAU = Math.PI * 2;

  // Timeline shared with the main module (seconds within the 20 s loop)
  G.TL = {
    LOOP: 20,
    mother: {
      tArr: 3.30, tDep: 11.55,
      dropIn: 3.50, dropInEnd: 4.80, liftIn: 9.95, liftEnd: 11.15,
      splayOut: [[3.36, 3.92], [3.64, 4.22]], splayBack: [[10.96, 11.38], [11.08, 11.50]],
      dripStart: 10.05, dripEnd: 13.35
    },
    calf: {
      tArr: 6.00, tDep: 12.10,
      catchOut: [7.58, 7.96], catchBack: [8.56, 8.94],
      stumbleStart: 7.42, stumblePeak: 7.96, stumbleRecover: 9.22
    }
  };

  // ---------------- geometry helpers ----------------
  // Torso/head loft: rings along +Z, profile [z, cy, rx, rvTop, rvBottom]
  function loftZ(profile, radial, exp, v0, v1) {
    const rows = profile.length, cols = radial + 1;
    const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), col = new Float32Array(rows * cols * 3);
    const idx = [];
    const e = 2 / (exp || 2);
    for (let r = 0; r < rows; r++) {
      const p = profile[r], z = p[0], cy = p[1], rx = p[2], top = p[3], bot = p[4];
      const v = v0 + (v1 - v0) * (r / (rows - 1));
      for (let j = 0; j < cols; j++) {
        const a = (j / radial) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const cx = Math.sign(ca) * Math.pow(Math.abs(ca), e);
        const sy = Math.sign(sa) * Math.pow(Math.abs(sa), e);
        const k = (r * cols + j);
        pos[k * 3] = rx * cx;
        pos[k * 3 + 1] = cy + (sa >= 0 ? top : bot) * sy;
        pos[k * 3 + 2] = z;
        uv[k * 2] = j / radial; uv[k * 2 + 1] = v;
        const tint = 0.84 + 0.16 * (sa * 0.5 + 0.5);
        col[k * 3] = tint; col[k * 3 + 1] = tint * 0.985; col[k * 3 + 2] = tint * 0.94;
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < radial; j++) {
      const a = r * cols + j, b = a + 1, c = (r + 1) * cols + j, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Limb loft: rings along +Y (proximal at y=0), profile [t, rx, rz, ox, oz]
  function loftY(profile, len, radial, v0, v1, exp) {
    const rows = profile.length, cols = radial + 1;
    const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
    const idx = [];
    const e = 2 / (exp || 2);
    for (let r = 0; r < rows; r++) {
      const p = profile[r], t = p[0], rx = p[1], rz = p[2], ox = p[3] || 0, oz = p[4] || 0;
      const v = v0 + (v1 - v0) * t;
      for (let j = 0; j < cols; j++) {
        const a = (j / radial) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const cx = Math.sign(ca) * Math.pow(Math.abs(ca), e);
        const sz = Math.sign(sa) * Math.pow(Math.abs(sa), e);
        const k = r * cols + j;
        pos[k * 3] = ox + rx * cx; pos[k * 3 + 1] = t * len; pos[k * 3 + 2] = oz + rz * sz;
        uv[k * 2] = j / radial; uv[k * 2 + 1] = v;
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < radial; j++) {
      const a = r * cols + j, b = a + 1, c = (r + 1) * cols + j, d = c + 1;
      // reversed winding: cross-sections are XZ, rings advance along +Y
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Dynamic tube (neck, tail): rows x (radial+1), filled every frame from a curve
  function makeDynamicTube(rows, radial) {
    const cols = radial + 1;
    const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
    const idx = [];
    for (let r = 0; r < rows; r++) {
      for (let j = 0; j < cols; j++) {
        const k = r * cols + j;
        uv[k * 2] = j / radial; uv[k * 2 + 1] = r / (rows - 1);
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let j = 0; j < radial; j++) {
      const a = r * cols + j, b = a + 1, c = (r + 1) * cols + j, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.userData = { rows: rows, radial: radial, cols: cols };
    return g;
  }

  // Cloven hoof: two horny toes, bottom at local y=0, forward +Z
  function makeHoofGeometry(w, len, h) {
    const prof = [];
    const pos = [], idx = [];
    const radial = 10, cols = radial + 1;
    const steps = [[0.0, 0.235, 0.46, 0.05], [0.22, 0.25, 0.505, 0.055], [0.55, 0.235, 0.46, 0.02], [0.82, 0.20, 0.37, -0.035], [1.0, 0.155, 0.26, -0.085]];
    for (let toe = 0; toe < 2; toe++) {
      const s = toe === 0 ? -1 : 1;
      const base = pos.length / 3;
      for (let r = 0; r < steps.length; r++) {
        const st = steps[r], t = st[0], wr = st[1] * w * 1.05, lr = st[2] * len, cz = st[3] * len;
        const cx = s * w * (0.25 - 0.055 * t);
        for (let j = 0; j < cols; j++) {
          const a = (j / radial) * TAU;
          const ca = Math.cos(a), sa = Math.sin(a);
          // superellipse for a blunt, solid hoof wall
          const cx2 = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72);
          const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.72);
          pos.push(cx + wr * cx2, t * h, cz + lr * sz);
        }
      }
      for (let r = 0; r < steps.length - 1; r++) for (let j = 0; j < radial; j++) {
        const a = base + r * cols + j, b = a + 1, c = base + (r + 1) * cols + j, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Leaf-shaped ear (grid surface), base at origin, points along +X, cupped toward +Y
  function makeEarGeometry(len, wid, cup) {
    const nt = 9, ns = 6;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nt; i++) {
      const t = i / nt;
      const prof = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.8) * (1 - 0.18 * t);
      const half = wid * 0.5 * prof + 0.006 * (1 - t);
      const x = t * len + 0.10 * len * Math.sin(Math.PI * t) * 0;
      for (let j = 0; j <= ns; j++) {
        const s = (j / ns) * 2 - 1;
        const z = s * half;
        const y = cup * (s * s - 0.45) * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.02 * len * Math.sin(t * Math.PI) * 0.0;
        pos.push(x, y, z);
        uv.push(t, j / ns);
      }
    }
    for (let i = 0; i < nt; i++) for (let j = 0; j < ns; j++) {
      const a = i * (ns + 1) + j, b = a + 1, c = a + ns + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---------------- anatomy presets ----------------
  // Profiles are deliberately NOT uniform scalings of each other:
  // the calf has a rounder, shorter barrel, much longer legs relative to its body,
  // a short neck, an almost adult-sized head, bigger ears and stubby tufted ossicones.
  const ADULT_TORSO = [
    [-1.105, 0.10, 0.09, 0.14, 0.12],
    [-1.075, 0.08, 0.235, 0.34, 0.30],
    [-0.97, 0.06, 0.300, 0.425, 0.395],
    [-0.82, 0.03, 0.322, 0.46, 0.45],
    [-0.62, 0.01, 0.338, 0.49, 0.505],
    [-0.38, 0.00, 0.355, 0.53, 0.555],
    [-0.10, 0.00, 0.365, 0.565, 0.565],
    [0.16, 0.005, 0.360, 0.595, 0.555],
    [0.38, 0.015, 0.348, 0.625, 0.545],
    [0.58, 0.015, 0.338, 0.61, 0.535],
    [0.78, 0.025, 0.300, 0.545, 0.50],
    [0.93, 0.04, 0.225, 0.42, 0.41],
    [1.025, 0.075, 0.085, 0.18, 0.17]
  ];
  const CALF_TORSO = [
    [-0.69, 0.055, 0.05, 0.085, 0.08],
    [-0.665, 0.05, 0.145, 0.205, 0.19],
    [-0.57, 0.035, 0.188, 0.275, 0.265],
    [-0.42, 0.015, 0.202, 0.31, 0.305],
    [-0.24, 0.0, 0.208, 0.33, 0.33],
    [-0.02, 0.0, 0.210, 0.345, 0.335],
    [0.18, 0.005, 0.205, 0.36, 0.325],
    [0.34, 0.015, 0.196, 0.368, 0.315],
    [0.47, 0.025, 0.178, 0.345, 0.30],
    [0.58, 0.035, 0.148, 0.275, 0.26],
    [0.645, 0.05, 0.065, 0.12, 0.115]
  ];
  const ADULT_HEAD = [
    [-0.105, 0.02, 0.025, 0.025, 0.025],
    [-0.065, 0.02, 0.085, 0.105, 0.10],
    [0.015, 0.02, 0.116, 0.126, 0.125],
    [0.095, 0.015, 0.113, 0.116, 0.128],
    [0.18, 0.005, 0.104, 0.10, 0.12],
    [0.28, -0.012, 0.086, 0.077, 0.097],
    [0.39, -0.032, 0.074, 0.060, 0.082],
    [0.50, -0.046, 0.066, 0.050, 0.070],
    [0.585, -0.054, 0.060, 0.044, 0.060],
    [0.635, -0.056, 0.050, 0.034, 0.048],
    [0.665, -0.054, 0.032, 0.022, 0.030],
    [0.675, -0.054, 0.007, 0.006, 0.007]
  ];
  const CALF_HEAD = [
    [-0.095, 0.015, 0.022, 0.022, 0.022],
    [-0.055, 0.02, 0.078, 0.088, 0.084],
    [0.012, 0.02, 0.104, 0.110, 0.112],
    [0.085, 0.012, 0.102, 0.100, 0.112],
    [0.16, 0.0, 0.092, 0.085, 0.102],
    [0.25, -0.012, 0.078, 0.067, 0.086],
    [0.34, -0.03, 0.070, 0.055, 0.077],
    [0.42, -0.04, 0.063, 0.046, 0.066],
    [0.47, -0.046, 0.056, 0.037, 0.054],
    [0.50, -0.048, 0.036, 0.023, 0.034],
    [0.512, -0.046, 0.007, 0.006, 0.007]
  ];

  const ADULT = {
    kind: 'mother', rootH: 2.08, torso: ADULT_TORSO, torsoExp: 2.16, torsoVC: true,
    neckBase: [0, 0.48, 0.74], neckLens: [0.55, 0.61, 0.55, 0.39], neckAngles: [31, 27, 13, -5],
    withers: { pos: [0, 0.395, 0.63], scale: [0.275, 0.31, 0.385], rot: 0.26 },
    neckRadii: [[0, 0.295, 0.365], [0.10, 0.275, 0.335], [0.25, 0.245, 0.30], [0.45, 0.205, 0.252], [0.65, 0.172, 0.208], [0.82, 0.148, 0.176], [0.94, 0.130, 0.15], [1, 0.114, 0.132]],
    head: ADULT_HEAD, headExp: 2.15, headRadial: 22, mouthLocal: new V3(0, -0.064, 0.628),
    alertPitch: 0.16, drinkPitch: 1.00, headLookScale: 0.38,
    jawHinge: [0, -0.082, 0.105], jawProf: [[0.0, 0.0, 0.060, 0.020, 0.048], [0.12, -0.006, 0.055, 0.018, 0.046], [0.28, -0.022, 0.047, 0.014, 0.038], [0.42, -0.036, 0.040, 0.012, 0.032], [0.50, -0.042, 0.018, 0.006, 0.016]],
    eyePos: [0.102, 0.048, 0.158], eyeR: 0.027, eyeSocket: [0.041, 0.036, 0.041],
    nosePos: [0, -0.047, 0.662], noseScale: [0.050, 0.034, 0.032],
    earLen: 0.300, earWid: 0.178, earCup: 0.046, earBase: [0.098, 0.088, -0.004], earYaw: 0.28, earRoll: 0.46,
    ossBase: [0.060, 0.110, 0.018], ossLen: 0.245, ossR: 0.034, ossCurve: -0.036, ossTuft: 0.080, ossTufts: 6,
    fore: {
      x: 0.24, y: 0.44, z: 0.64, up: 0.62, low: 0.98, can: 0.86, pas: 0.15, hoofH: 0.14, hoofW: 0.158, hoofL: 0.225,
      neutralX: 0.255, neutralZ: 0.725,
      upProf: [[0, 0.125, 0.195, 0, 0.01], [0.12, 0.155, 0.225, 0, 0.012], [0.36, 0.145, 0.205, 0, 0.0], [0.66, 0.113, 0.152, 0, -0.005], [0.88, 0.093, 0.118, 0, -0.01], [1, 0.085, 0.104, 0, -0.01]],
      lowProf: [[0, 0.10, 0.125, 0, -0.01], [0.10, 0.108, 0.145, 0, 0.0], [0.27, 0.110, 0.150, 0, 0.006], [0.48, 0.091, 0.124, 0, 0.006], [0.72, 0.070, 0.091, 0, 0.0], [0.90, 0.060, 0.075, 0, 0.0], [0.97, 0.066, 0.080, 0, 0.0], [1, 0.072, 0.086, 0, 0.0]],
      canProf: [[0, 0.066, 0.078, 0, 0.0], [0.08, 0.060, 0.070, 0, 0.0], [0.40, 0.052, 0.060, 0, 0.0], [0.78, 0.050, 0.058, 0, 0.0], [0.90, 0.060, 0.068, 0, 0.0], [0.97, 0.066, 0.074, 0, 0.0], [1, 0.063, 0.070, 0, 0.0]],
      pasProf: [[0, 0.064, 0.072, 0, 0.0], [0.4, 0.060, 0.068, 0, 0.0], [1, 0.069, 0.079, 0, 0.005]],
      rest: [[0.06, -0.993, -0.12], [0.02, -0.955, 0.29], [0.03, -0.995, -0.09]],
      vUp: [0.0, 0.5], vLow: [0.5, 1.0], elbowCap: [0.098, 0.125, 0.14], kneeCap: [0.075, 0.09, 0.102], fetCap: [0.067, 0.074, 0.082]
    },
    hind: {
      x: 0.22, y: 0.30, z: -0.74, up: 0.72, low: 0.92, can: 0.86, pas: 0.15, hoofH: 0.14, hoofW: 0.146, hoofL: 0.21,
      neutralX: 0.235, neutralZ: -0.775,
      upProf: [[0, 0.15, 0.235, 0, 0.02], [0.15, 0.175, 0.27, 0, 0.03], [0.40, 0.16, 0.24, 0, 0.02], [0.70, 0.12, 0.17, 0, 0.0], [0.90, 0.09, 0.115, 0, -0.01], [1, 0.08, 0.10, 0, -0.01]],
      lowProf: [[0, 0.095, 0.125, 0, -0.01], [0.12, 0.10, 0.14, 0, 0.0], [0.35, 0.098, 0.14, 0, 0.01], [0.60, 0.075, 0.10, 0, 0.01], [0.82, 0.058, 0.075, 0, 0.015], [0.93, 0.055, 0.07, 0, 0.02], [1, 0.066, 0.08, 0, 0.01]],
      canProf: [[0, 0.068, 0.080, 0, 0.012], [0.08, 0.064, 0.075, 0, 0.01], [0.40, 0.054, 0.062, 0, 0.0], [0.80, 0.052, 0.060, 0, 0.0], [0.92, 0.062, 0.070, 0, 0.0], [1, 0.064, 0.072, 0, 0.0]],
      pasProf: [[0, 0.064, 0.072, 0, 0.0], [0.4, 0.060, 0.068, 0, 0.0], [1, 0.069, 0.079, 0, 0.005]],
      rest: [[0.08, -0.94, 0.33], [0.03, -0.91, -0.42], [0.02, -0.995, 0.10]],
      vUp: [0.0, 0.52], vLow: [0.52, 1.0], elbowCap: [0.105, 0.125, 0.135], kneeCap: [0.068, 0.09, 0.115], fetCap: [0.067, 0.074, 0.082]
    },
    maneN: 62, maneLen: 0.085, maneThick: 0.021, maneFrom: 0.02, maneTo: 0.92,
    tailLen: 0.98, tailR0: 0.048, tailR1: 0.022, tailTuft: 0.30, tailRoot: [0, 0.16, -1.07], tailTufts: 11,
    bob: 0.036, stepH: 0.25, bodyPitchDrink: 0.32, bodyDropDrink: 0.22, walkSpeedRef: 1.5, stopShiftRF: 0.0, var: {}
  };

  const CALF = {
    kind: 'calf', rootH: 1.10, torso: CALF_TORSO, torsoExp: 2.05, torsoVC: true,
    neckBase: [0, 0.29, 0.47], neckLens: [0.25, 0.28, 0.24, 0.17], neckAngles: [26, 15, -1, -14],
    withers: { pos: [0, 0.225, 0.385], scale: [0.17, 0.19, 0.235], rot: 0.26 },
    neckRadii: [[0, 0.155, 0.185], [0.12, 0.15, 0.178], [0.30, 0.14, 0.165], [0.50, 0.125, 0.145], [0.70, 0.112, 0.13], [0.85, 0.102, 0.117], [0.95, 0.096, 0.108], [1, 0.092, 0.102]],
    head: CALF_HEAD, headExp: 2.1, headRadial: 22, mouthLocal: new V3(0, -0.048, 0.468),
    alertPitch: 0.10, drinkPitch: 1.0, headLookScale: 0.32,
    jawHinge: [0, -0.064, 0.075], jawProf: [[0.0, 0.0, 0.052, 0.016, 0.040], [0.10, -0.006, 0.048, 0.015, 0.038], [0.22, -0.018, 0.042, 0.012, 0.032], [0.33, -0.030, 0.036, 0.010, 0.026], [0.40, -0.034, 0.016, 0.005, 0.014]],
    eyePos: [0.092, 0.042, 0.118], eyeR: 0.029, eyeSocket: [0.041, 0.037, 0.04],
    nosePos: [0, -0.041, 0.502], noseScale: [0.041, 0.029, 0.026],
    earLen: 0.265, earWid: 0.188, earCup: 0.042, earBase: [0.094, 0.09, -0.006], earYaw: 0.30, earRoll: 0.42,
    ossBase: [0.054, 0.106, 0.022], ossLen: 0.072, ossR: 0.030, ossCurve: -0.010, ossTuft: 0.095, ossTufts: 8,
    fore: {
      x: 0.155, y: 0.27, z: 0.43, up: 0.38, low: 0.59, can: 0.49, pas: 0.09, hoofH: 0.09, hoofW: 0.095, hoofL: 0.135,
      neutralX: 0.16, neutralZ: 0.47,
      upProf: [[0, 0.082, 0.118, 0, 0.0], [0.2, 0.095, 0.14, 0, 0.01], [0.55, 0.08, 0.11, 0, 0.0], [0.85, 0.062, 0.08, 0, -0.005], [1, 0.058, 0.072, 0, -0.005]],
      lowProf: [[0, 0.062, 0.078, 0, 0.0], [0.15, 0.068, 0.09, 0, 0.005], [0.4, 0.06, 0.08, 0, 0.005], [0.7, 0.044, 0.057, 0, 0.0], [0.92, 0.038, 0.048, 0, 0.0], [1, 0.046, 0.055, 0, 0.0]],
      canProf: [[0, 0.038, 0.046, 0, 0.0], [0.1, 0.034, 0.041, 0, 0.0], [0.6, 0.030, 0.036, 0, 0.0], [0.86, 0.033, 0.039, 0, 0.0], [1, 0.042, 0.048, 0, 0.0]],
      pasProf: [[0, 0.04, 0.046, 0, 0.0], [0.4, 0.038, 0.043, 0, 0.0], [1, 0.044, 0.05, 0, 0.003]],
      rest: [[0.06, -0.99, -0.11], [0.02, -0.95, 0.30], [0.03, -0.995, -0.09]],
      vUp: [0.0, 0.52], vLow: [0.52, 1.0], elbowCap: [0.07, 0.082, 0.09], kneeCap: [0.047, 0.055, 0.06], fetCap: [0.044, 0.048, 0.052]
    },
    hind: {
      x: 0.145, y: 0.21, z: -0.46, up: 0.46, low: 0.55, can: 0.49, pas: 0.09, hoofH: 0.09, hoofW: 0.09, hoofL: 0.128,
      neutralX: 0.15, neutralZ: -0.485,
      upProf: [[0, 0.10, 0.155, 0, 0.02], [0.2, 0.11, 0.17, 0, 0.025], [0.5, 0.095, 0.14, 0, 0.01], [0.8, 0.068, 0.095, 0, 0.0], [1, 0.056, 0.072, 0, -0.005]],
      lowProf: [[0, 0.065, 0.085, 0, 0.0], [0.2, 0.068, 0.092, 0, 0.005], [0.5, 0.058, 0.078, 0, 0.005], [0.8, 0.039, 0.05, 0, 0.008], [0.95, 0.036, 0.045, 0, 0.012], [1, 0.043, 0.052, 0, 0.006]],
      canProf: [[0, 0.040, 0.048, 0, 0.006], [0.1, 0.037, 0.044, 0, 0.005], [0.6, 0.032, 0.038, 0, 0.0], [0.86, 0.035, 0.041, 0, 0.0], [1, 0.042, 0.048, 0, 0.0]],
      pasProf: [[0, 0.04, 0.046, 0, 0.0], [0.4, 0.038, 0.043, 0, 0.0], [1, 0.044, 0.05, 0, 0.003]],
      rest: [[0.08, -0.94, 0.33], [0.03, -0.91, -0.42], [0.02, -0.995, 0.10]],
      vUp: [0.0, 0.55], vLow: [0.55, 1.0], elbowCap: [0.066, 0.078, 0.082], kneeCap: [0.043, 0.056, 0.07], fetCap: [0.044, 0.048, 0.052]
    },
    maneN: 58, maneLen: 0.060, maneThick: 0.019, maneFrom: 0.02, maneTo: 0.92,
    tailLen: 0.50, tailR0: 0.028, tailR1: 0.015, tailTuft: 0.21, tailRoot: [0, 0.085, -0.665], tailTufts: 13,
    bob: 0.028, stepH: 0.155, bodyPitchDrink: 0.0, bodyDropDrink: 0.0, walkSpeedRef: 1.25, stopShiftRF: 0.0, var: {}
  };

  function fwdFromYaw(yaw, out) { out = out || new V3(); return out.set(Math.sin(yaw), 0, Math.cos(yaw)); }
  function yawFromDir(x, z) { return Math.atan2(x, z); }
  function localToWorldXZ(px, pz, yaw, lx, lz, out) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    out.x = px + lx * c + lz * s; out.z = pz + (-lx * s + lz * c); return out;
  }
  const _n = new V3();
  function quatOnGround(x, z, yaw) {
    G.terrainNormal(x, z, _n);
    const f = fwdFromYaw(yaw, new V3());
    const dot = f.dot(_n);
    f.addScaledVector(_n, -dot).normalize();
    const right = new V3().crossVectors(_n, f).normalize();
    const m = new THREE.Matrix4().makeBasis(right, _n, f);
    return new Q4().setFromRotationMatrix(m);
  }

  // ---------------- the animal ----------------
  class Giraffe {
    constructor(scene, cfg, mats, pathDef, waterTarget) {
      this.scene = scene; this.cfg = cfg; this.mats = mats; this.kind = cfg.kind;
      this.group = new THREE.Group(); this.group.name = cfg.kind; scene.add(this.group);
      this.waterTarget = waterTarget ? waterTarget.clone() : null;
      this.duty = 0.80; this.stopPhase = 0.772;
      this.path = this._buildPath(pathDef);
      // stance heading at the pause: the mother turns to face the water squarely while she drinks
      const sp = this.poseAtS(this.path.sStop);
      this.stopPos = { x: sp.x, z: sp.z };
      this.pathYawAtStop = sp.yaw;
      this.stopYaw = sp.yaw;
      if (this.kind === 'mother' && this.waterTarget) {
        this.stopYaw = Math.atan2(this.waterTarget.x - sp.x, this.waterTarget.z - sp.z);
      } else if (this.kind === 'calf') {
        // the calf turns to contemplate the pond while she stands at its edge
        this.stopYaw = Math.atan2(G.POND.cx - sp.x, G.POND.cz - sp.z);
      }
      this.stopYawDelta = Math.atan2(Math.sin(this.stopYaw - sp.yaw), Math.cos(this.stopYaw - sp.yaw));
      this.plants = this._buildPlants();
      this._buildBody();
      this._buildNeck();
      this._buildHead();
      this._buildLegs();
      this._buildTail();
      this._buildSpecials();
      this.state = {};
      this.debug = {};
      this.evaluate(0);
    }

    _buildPath(def) {
      const pts = def.points.map(p => new V3(p[0], 0, p[1]));
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
      curve.arcLengthDivisions = 800;
      curve.updateArcLengths();
      const L = curve.getLength();
      const N = def.cycles;
      const stride = L / N;
      const sStop = (def.stopCycle + this.stopPhase) * stride;
      const uStart = mod(1 - sStop / L, 1);
      return { curve: curve, L: L, N: N, stride: stride, sStop: sStop, uStart: uStart, def: def };
    }

    poseAtS(s) {
      const P = this.path;
      const u = mod(P.uStart + s / P.L, 1);
      const pt = P.curve.getPointAt(u);
      // true geometric tangent by central difference along arc length; curve.getTangentAt averages
      // across the closed seam and would blur the heading at waypoints.
      const du = 0.0015;
      const pa = P.curve.getPointAt(mod(u + du, 1)), pb = P.curve.getPointAt(mod(u - du, 1));
      let tx = pa.x - pb.x, tz = pa.z - pb.z;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const yaw = Math.atan2(tx, tz);
      return { x: pt.x, z: pt.z, yaw: yaw, fwdX: tx, fwdZ: tz };
    }

    _legDefs() {
      // Footfall order of a lateral-sequence walk: LH(0.0), LF(0.25), RH(0.5), RF(0.75).
      // Local +X is the animal's left; RH/RF are the camera-facing side when facing east.
      return [
        { id: 'LH', type: 'hind', side: 1, offset: 0.00, special: null },
        { id: 'LF', type: 'fore', side: 1, offset: 0.25, special: 'splayA' },
        { id: 'RH', type: 'hind', side: -1, offset: 0.50, special: null },
        { id: 'RF', type: 'fore', side: -1, offset: 0.75, special: 'splayB' }
      ];
    }

    _makePlant(leg, sMid) {
      const c = this.cfg, ld = c[leg.type];
      const pose = this.poseAtS(sMid);
      const p = { x: 0, z: 0 };
      localToWorldXZ(pose.x, pose.z, pose.yaw, leg.side * ld.neutralX, ld.neutralZ, p);
      const y = G.groundHeight(p.x, p.z) + 0.02;
      const quat = quatOnGround(p.x, p.z, pose.yaw);
      return { x: p.x, y: y, z: p.z, quat: quat, yaw: pose.yaw };
    }

    _makeStopPlant(leg, forwardShift) {
      const c = this.cfg, ld = c[leg.type];
      const p = { x: 0, z: 0 };
      localToWorldXZ(this.stopPos.x, this.stopPos.z, this.stopYaw, leg.side * ld.neutralX, ld.neutralZ + forwardShift, p);
      const y = G.groundHeight(p.x, p.z) + 0.02;
      return { x: p.x, y: y, z: p.z, quat: quatOnGround(p.x, p.z, this.stopYaw), yaw: this.stopYaw };
    }

    _buildPlants() {
      const P = this.path, legs = this._legDefs();
      const kMin = -4, kMax = P.N + 6;
      const plants = {};
      for (const leg of legs) {
        const arr = {};
        for (let k = kMin; k <= kMax; k++) {
          const sL = (k + leg.offset) * P.stride;
          const sE = sL + this.duty * P.stride;
          // Her left foreleg lands so close to the pause under its natural schedule that it needs no special
          // treatment; every other stance overlapping the pause is planted square around the standing pose.
          // RF (the last to land, with the longest stance left after the pause) also takes its own early
          // take-off step (see _buildSpecials) before rejoining the regular schedule.
          const naturalLF = leg.id === 'LF' && this.kind === 'mother';
          if (!naturalLF && sL - 1e-5 <= P.sStop && P.sStop <= sE + 1e-5) {
            arr[k] = this._makeStopPlant(leg, leg.id === 'RF' ? this.cfg.stopShiftRF : 0);
          } else {
            arr[k] = this._makePlant(leg, (sL + sE) * 0.5);
          }
        }
        plants[leg.id] = arr;
      }
      this._legs = legs; this._kMin = kMin; this._kMax = kMax;
      return plants;
    }

    _matFor(setName, opts) {
      opts = opts || {};
      const s = this.mats.sets[setName];
      return new THREE.MeshStandardMaterial({
        map: s.map, bumpMap: opts.noBump ? null : s.bump, bumpScale: opts.bump === undefined ? 0.035 : opts.bump,
        roughness: opts.roughness === undefined ? 0.86 : opts.roughness, metalness: 0.0,
        vertexColors: !!opts.vc, color: opts.color === undefined ? 0xffffff : opts.color
      });
    }

    _addMesh(geom, mat, shadow) {
      const m = new THREE.Mesh(geom, mat);
      m.castShadow = shadow !== false; m.receiveShadow = true;
      this.group.add(m);
      return m;
    }

    _buildBody() {
      const c = this.cfg, mats = this.mats;
      const prefix = c.kind === 'mother' ? 'mother' : 'calf';
      this.bodyMat = this._matFor(prefix + 'Body', { vc: true, bump: c.kind === 'mother' ? 0.028 : 0.05 });
      const geo = loftZ(c.torso, 30, c.torsoExp, 0.03, 0.93);
      this.body = this._addMesh(geo, this.bodyMat, true);
    }

    _buildNeck() {
      const c = this.cfg, prefix = c.kind === 'mother' ? 'mother' : 'calf';
      this.neckMat = this._matFor(prefix + 'Neck', { bump: c.kind === 'mother' ? 0.03 : 0.052 });
      this.neckRadial = 18; this.neckRows = 28;
      this.neckGeo = makeDynamicTube(this.neckRows, this.neckRadial);
      this.neck = this._addMesh(this.neckGeo, this.neckMat, true);
      // rounded shoulder / withers mantle: fills the junction between barrel and neck, hiding the seam
      if (c.withers) {
        const w = c.withers;
        const wm = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), this.neckMat);
        wm.position.set(w.pos[0], w.pos[1], w.pos[2]);
        wm.scale.set(w.scale[0], w.scale[1], w.scale[2]);
        wm.rotation.x = w.rot;
        wm.castShadow = true; wm.receiveShadow = true;
        this.body.add(wm); this.withers = wm;
      }
      this.neckCurve = new THREE.CatmullRomCurve3([new V3(), new V3(), new V3(), new V3(), new V3()], false, 'centripetal', 0.5);
      this.neckFrames = [];
      for (let i = 0; i < this.neckRows; i++) this.neckFrames.push({ p: new V3(), t: new V3(), r: new V3(), u: new V3(), rx: 0, rz: 0 });
      this.neckJointsWorld = [new V3(), new V3(), new V3(), new V3(), new V3()];

      // dorsal mane — individual stiff hair cones rebuilt along the neck every frame
      const n = c.maneN;
      const cone = new THREE.ConeGeometry(1, 1, 4, 1);
      this.mane = new THREE.InstancedMesh(cone, this.mats.hair, n);
      this.mane.castShadow = true; this.mane.frustumCulled = false;
      this.maneU = []; this.maneJ = [];
      const rng = G.rng(c.kind === 'mother' ? 501 : 777);
      for (let i = 0; i < n; i++) {
        this.maneU.push(c.maneFrom + (c.maneTo - c.maneFrom) * ((i + 0.5) / n));
        this.maneJ.push([(rng() - 0.5) * 0.5, 0.78 + rng() * 0.5, (rng() - 0.5) * 0.45]);
      }
      this.group.add(this.mane);
    }

    _buildHead() {
      const c = this.cfg, mats = this.mats, prefix = c.kind === 'mother' ? 'mother' : 'calf';
      const head = new THREE.Group(); this.group.add(head); this.head = head;
      this.headMat = this._matFor(prefix + 'Head', { bump: c.kind === 'mother' ? 0.03 : 0.05 });
      const hgeo = loftZ(c.head, c.headRadial, c.headExp, 0.03, 0.985);
      const hcol = hgeo.attributes.color;
      if (hcol) hgeo.deleteAttribute('color');
      this.headMesh = new THREE.Mesh(hgeo, this.headMat); this.headMesh.castShadow = true; this.headMesh.receiveShadow = true; head.add(this.headMesh);

      // lower jaw — hinged so the animal can mouth the water and chew after lifting her head
      const jaw = new THREE.Group();
      jaw.position.set(c.jawHinge[0], c.jawHinge[1], c.jawHinge[2]);
      head.add(jaw); this.jaw = jaw;
      const jgeo = loftZ(c.jawProf, 14, 2.0, 0.06, 0.95);
      jgeo.deleteAttribute('color');
      const jmat = new THREE.MeshStandardMaterial({ color: c.kind === 'mother' ? 0xcfae84 : 0xbd9065, roughness: 0.83, metalness: 0 });
      this.jawMat = jmat;
      const jm = new THREE.Mesh(jgeo, jmat); jm.castShadow = true; jm.receiveShadow = true; jaw.add(jm);

      // nose pad + nostrils
      const noseMat = new THREE.MeshStandardMaterial({ color: 0x2f2420, roughness: 0.52, metalness: 0.02 });
      this.noseMat = noseMat;
      const noseGeo = new THREE.SphereGeometry(1, 14, 10);
      const nose = new THREE.Mesh(noseGeo, noseMat);
      nose.position.set(c.nosePos[0], c.nosePos[1], c.nosePos[2]);
      nose.scale.set(c.noseScale[0], c.noseScale[1], c.noseScale[2]);
      nose.castShadow = true; head.add(nose);
      for (const s of [-1, 1]) {
        const ns = new THREE.Mesh(noseGeo, noseMat);
        ns.position.set(s * c.noseScale[0] * 0.52, c.nosePos[1] + c.noseScale[1] * 0.28, c.nosePos[2] + c.noseScale[2] * 0.55);
        ns.scale.set(c.noseScale[0] * 0.26, c.noseScale[1] * 0.34, c.noseScale[2] * 0.42);
        head.add(ns);
      }

      // eyes: glossy dark orbs in slightly raised sockets
      const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0705, roughness: 0.07, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.05 });
      const socketMat = new THREE.MeshStandardMaterial({ color: c.kind === 'mother' ? 0xb08759 : 0xa2744c, roughness: 0.88 });
      this.eyes = [];
      const eyeGeo = new THREE.SphereGeometry(1, 16, 12);
      for (const s of [-1, 1]) {
        const sock = new THREE.Mesh(eyeGeo, socketMat);
        sock.position.set(s * (c.eyePos[0] - 0.008), c.eyePos[1] + 0.004, c.eyePos[2]);
        sock.scale.set(c.eyeSocket[0], c.eyeSocket[1], c.eyeSocket[2]);
        head.add(sock);
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(s * (c.eyePos[0] + 0.008), c.eyePos[1], c.eyePos[2]);
        eye.scale.setScalar(c.eyeR);
        eye.userData.side = s;
        head.add(eye); this.eyes.push(eye);
        // dark lash line / brow above the eye
        const brow = new THREE.Mesh(eyeGeo, noseMat);
        brow.position.set(s * (c.eyePos[0] + 0.010), c.eyePos[1] + c.eyeR * 0.86, c.eyePos[2] + 0.004);
        brow.scale.set(c.eyeR * 0.95, c.eyeR * 0.32, c.eyeR * 1.0);
        brow.rotation.z = s * 0.25;
        head.add(brow);
      }

      // ears — cup-shaped leaf meshes on pivots
      this.earPivots = [];
      const earOuterMat = new THREE.MeshStandardMaterial({ color: c.kind === 'mother' ? 0xc59b6b : 0xb17c4f, roughness: 0.9, side: THREE.DoubleSide });
      const earInnerMat = new THREE.MeshStandardMaterial({ color: c.kind === 'mother' ? 0x8a6452 : 0x966652, roughness: 0.86, side: THREE.DoubleSide });
      const earGeo = makeEarGeometry(c.earLen, c.earWid, c.earCup);
      const earInnerGeo = makeEarGeometry(c.earLen * 0.74, c.earWid * 0.68, c.earCup * 0.8);
      for (const s of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(s * c.earBase[0], c.earBase[1], c.earBase[2]);
        pivot.rotation.order = 'YXZ';
        const outer = new THREE.Mesh(earGeo, earOuterMat); outer.castShadow = true; outer.receiveShadow = true;
        pivot.add(outer);
        const inner = new THREE.Mesh(earInnerGeo, earInnerMat);
        inner.position.set(c.earLen * 0.10, 0.010, 0);
        pivot.add(inner);
        pivot.userData.side = s;
        head.add(pivot); this.earPivots.push(pivot);
      }

      // ossicones (the short horn-like ossicones) with dark hair tufts
      const ossMat = new THREE.MeshStandardMaterial({ color: c.kind === 'mother' ? 0xb28b63 : 0xa2734d, roughness: 0.86 });
      this.ossMat = ossMat;
      const tuftGeo = new THREE.ConeGeometry(1, 1, 5, 1);
      const rng = G.rng(c.kind === 'mother' ? 3011 : 4022);
      for (const s of [-1, 1]) {
        const bx = s * c.ossBase[0], by = c.ossBase[1], bz = c.ossBase[2];
        const pts = [new V3(bx, by - 0.02, bz), new V3(bx, by + c.ossLen * 0.5, bz + c.ossCurve * 0.35), new V3(bx, by + c.ossLen, bz + c.ossCurve)];
        for (let i = 0; i < 2; i++) {
          const a = pts[i], b = pts[i + 1];
          const g = new THREE.CylinderGeometry(c.ossR * (1.0 + i * 0.13), c.ossR * (0.86 + i * 0.18), a.distanceTo(b), 10, 1);
          const m = new THREE.Mesh(g, ossMat); m.castShadow = true;
          m.position.copy(a).add(b).multiplyScalar(0.5);
          m.quaternion.setFromUnitVectors(Y_AXIS, b.clone().sub(a).normalize());
          head.add(m);
        }
        const top = pts[2];
        const knob = new THREE.Mesh(new THREE.SphereGeometry(c.ossR * 1.28, 12, 9), ossMat);
        knob.position.copy(top); knob.scale.set(1, 0.9, 1); knob.castShadow = true; head.add(knob);
        for (let i = 0; i < c.ossTufts; i++) {
          const ang = (i / c.ossTufts) * TAU + rng() * 0.6;
          const spread = c.kind === 'mother' ? 0.28 : 0.55;
          const dir = new V3(Math.cos(ang) * spread, 1, Math.sin(ang) * spread - 0.12).normalize();
          if (c.kind === 'calf') dir.x *= 1.25;
          const tuft = new THREE.Mesh(tuftGeo, this.mats.hair);
          const tl = c.ossTuft * (0.75 + rng() * 0.5);
          tuft.position.copy(top).addScaledVector(dir, tl * 0.42);
          tuft.quaternion.setFromUnitVectors(Y_AXIS, dir);
          tuft.scale.set(c.ossR * (c.kind === 'mother' ? 0.46 : 0.62), tl, c.ossR * (c.kind === 'mother' ? 0.46 : 0.62));
          tuft.castShadow = true; head.add(tuft);
        }
      }
      // forelock tuft
      const flN = c.kind === 'mother' ? 4 : 5;
      const foreY = c.kind === 'mother' ? 0.134 : 0.124;
      for (let i = 0; i < flN; i++) {
        const dir = new V3((rng() - 0.5) * 0.7, -0.25 + rng() * 0.4, 0.75 + rng() * 0.4).normalize();
        const tl = (c.kind === 'mother' ? 0.085 : 0.06) * (0.7 + rng() * 0.5);
        const tuft = new THREE.Mesh(tuftGeo, this.mats.hair);
        tuft.position.set((rng() - 0.5) * 0.035, foreY, c.ossBase[2] + 0.045 + i * 0.008);
        tuft.quaternion.setFromUnitVectors(Y_AXIS, dir);
        tuft.scale.set(0.017, tl, 0.017);
        head.add(tuft);
      }

      // keep references for blink & mouth calculations
      this.mouthLocal = c.mouthLocal.clone();
      head.updateMatrixWorld(true);
    }

    _buildLegs() {
      const c = this.cfg, prefix = c.kind === 'mother' ? 'mother' : 'calf';
      const sets = this.mats.sets;
      const meshMat = new THREE.MeshStandardMaterial({
        map: sets[prefix + 'Leg'].map, bumpMap: sets[prefix + 'Leg'].bump, bumpScale: c.kind === 'mother' ? 0.03 : 0.05,
        roughness: 0.87, metalness: 0
      });
      const stockSet = sets[prefix + 'Leg'];
      const stockMat = new THREE.MeshStandardMaterial({
        map: stockSet.map, bumpMap: stockSet.bump, bumpScale: 0.025, roughness: 0.86, metalness: 0.0, color: 0xffffff
      });
      this.legMeshMat = meshMat; this.stockMat = stockMat;
      const jointGeo = new THREE.SphereGeometry(1, 12, 9);
      const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2b221b, roughness: 0.44, metalness: 0.06 });
      this.hoofMat = hoofMat;

      for (const leg of this._legs) {
        const ld = c[leg.type];
        const L = {
          def: leg, up: ld.up, low: ld.low, can: ld.can, pas: ld.pas, hoofH: ld.hoofH,
          chain: ld.up + ld.low + ld.can
        };
        // segment geometries are built once; v-ranges make coat continue from thigh into forearm.
        // lower legs are made a touch sturdier than the raw profiles, hooves a little larger and bolder.
        const fat = (prof, k) => prof.map(p => [p[0], p[1] * k, p[2] * k, p[3] || 0, p[4] || 0]);
        const kCan = 1.12, kPas = 1.08, kLow = 1.04;
        L.upMesh = this._addMesh(loftY(ld.upProf, ld.up, 14, ld.vUp[0], ld.vUp[1], 2.0), meshMat, true);
        L.lowMesh = this._addMesh(loftY(fat(ld.lowProf, kLow), ld.low, 14, ld.vLow[0], ld.vLow[1], 2.0), meshMat, true);
        L.canMesh = this._addMesh(loftY(fat(ld.canProf, kCan), ld.can, 12, 0.84, 0.97, 2.0), stockMat, true);
        L.pasMesh = this._addMesh(loftY(fat(ld.pasProf, kPas), ld.pas, 12, 0.92, 0.97, 2.0), stockMat, true);
        // joint caps — kept compact and covered in coat/skin so knees and hocks read as joints, not balls
        L.j1Cap = this._addMesh(jointGeo, meshMat, true); L.j1Cap.scale.set(ld.elbowCap[0] * 0.80, ld.elbowCap[1] * 0.84, ld.elbowCap[2] * 0.82);
        L.j2Cap = this._addMesh(jointGeo, meshMat, true); L.j2Cap.scale.set(ld.kneeCap[0] * 0.82, ld.kneeCap[1] * 0.86, ld.kneeCap[2] * 0.88);
        if (leg.type === 'hind') {
          // prominent hock point (calcaneus) behind the joint
          L.hockCap = this._addMesh(jointGeo, meshMat, true);
          L.hockCap.scale.set(ld.kneeCap[0] * 0.78, ld.kneeCap[1] * 0.88, ld.kneeCap[2] * 1.22);
        }
        L.fetCap = this._addMesh(jointGeo, stockMat, true); L.fetCap.scale.set(ld.fetCap[0] * 0.88, ld.fetCap[1] * 0.88, ld.fetCap[2] * 0.88);
        // cloven hoof
        const hg = makeHoofGeometry(ld.hoofW * 1.12, ld.hoofL * 1.10, ld.hoofH);
        L.hoof = this._addMesh(hg, hoofMat, true);
        L.hoof.matrixAutoUpdate = true;
        L.restV = ld.rest.map(v => new V3(v[0], v[1], v[2]).normalize());
        L.pts = [new V3(), new V3(), new V3(), new V3()];
        L.H = new V3(); L.Hq = new Q4(); L.F = new V3();
        this['leg_' + leg.id] = L;
        this._legObjs = this._legObjs || [];
        this._legObjs.push(L);
      }
    }

    _buildTail() {
      const c = this.cfg, prefix = c.kind === 'mother' ? 'mother' : 'calf';
      this.tailMat = this._matFor(prefix + 'Neck', { bump: 0.03 });
      this.tailRows = 14; this.tailRadial = 8;
      this.tailGeo = makeDynamicTube(this.tailRows, this.tailRadial);
      this.tail = this._addMesh(this.tailGeo, this.tailMat, true);
      this.tailCurve = new THREE.CatmullRomCurve3([new V3(), new V3(), new V3(), new V3(), new V3(), new V3(), new V3()], false, 'centripetal', 0.5);
      // hair tuft at the end of the tail
      const tg = new THREE.Group(); this.group.add(tg); this.tailTuftGroup = tg;
      const cone = new THREE.ConeGeometry(1, 1, 5, 1);
      const rng = G.rng(c.kind === 'mother' ? 812 : 913);
      for (let i = 0; i < c.tailTufts; i++) {
        const m = new THREE.Mesh(cone, this.mats.hair); m.castShadow = true;
        const ang = (i / c.tailTufts) * TAU + rng() * 0.5;
        const spread = c.kind === 'mother' ? 0.28 : 0.48;
        const len = c.tailTuft * (0.72 + rng() * 0.55);
        m.position.set(Math.cos(ang) * (c.kind === 'mother' ? 0.012 : 0.016), len * 0.42, Math.sin(ang) * (c.kind === 'mother' ? 0.012 : 0.016));
        m.rotation.set(Math.sin(ang) * spread, 0, -Math.cos(ang) * spread);
        m.scale.set(c.kind === 'mother' ? 0.020 : 0.027, len, c.kind === 'mother' ? 0.020 : 0.027);
        tg.add(m);
      }
      this.tailTipDir = new V3(0, -1, 0);
    }

    _buildSpecials() {
      const c = this.cfg, TL = G.TL, stopPose = this.poseAtS(this.path.sStop);
      this.stopPose = stopPose;

      // Custom take-off sequence for the right foreleg (RF). It is the last foot to land before
      // the long pause and would otherwise stay planted far too long when the walk resumes.
      // At departure it takes a short balancing step forward (plantA), then swings to the next
      // regular plant exactly in time to rejoin the normal gait schedule.
      {
        const P = this.path, RF = this._legs.find(l => l.id === 'RF');
        const kStop = Math.floor(P.sStop / P.stride - RF.offset);
        const base = this.plants.RF[kStop];
        const plantA = this._makePlant(RF, P.sStop + 0.48 * P.stride);
        const plantB = this.plants.RF[kStop + 1];
        this.rfDep = {
          kStop: kStop, base: base, plantA: plantA, plantB: plantB,
          s0: P.sStop, s1: P.sStop + 0.06 * P.stride, s2: P.sStop + 0.18 * P.stride,
          s3: P.sStop + 0.78 * P.stride, s4: P.sStop + 0.978 * P.stride
        };
      }
      if (c.kind === 'mother') {
        // front hooves that step out sideways when she splays her legs to drink
        const mk = (legId, lx, lz) => {
          const p = { x: 0, z: 0 };
          localToWorldXZ(this.stopPos.x, this.stopPos.z, this.stopYaw, lx, lz, p);
          return { x: p.x, z: p.z, y: G.groundHeight(p.x, p.z) + 0.02, quat: quatOnGround(p.x, p.z, this.stopYaw) };
        };
        // Splayed forelegs: the camera-side foot (RF) reaches forward into the wet margin close to
        // its eventual walking plant, so stepping back for departure is a short, natural adjustment.
        this.splay = {
          LF: mk('LF', 0.96, 0.82),
          RF: mk('RF', -0.96, 0.80)
        };
        // drinking head aim: mouth meets the water surface at waterTarget, square with the body
        this.drinkYaw = this.stopYaw;
      } else if (c.kind === 'calf') {
        // catch-step target for the right foreleg: find a nearby spot in the shallows
        const base = this._stanceAtStop(this._legs.find(l => l.id === 'RF'));
        const f = fwdFromYaw(this.stopYaw, new V3());
        const out = new V3(-Math.cos(this.stopYaw), 0, Math.sin(this.stopYaw)); // local -X = camera-facing side
        let best = null, bestScore = -1e9;
        for (let fw = 0.06; fw <= 0.58; fw += 0.02) {
          for (let sd = -0.04; sd <= 0.20; sd += 0.03) {
            const x = base.x + f.x * fw + out.x * sd, z = base.z + f.z * fw + out.z * sd;
            const gy = G.groundHeight(x, z);
            const waterDepth = G.WATER_LEVEL - gy; // positive = submerged depth
            // prefer a shallow mouthful of water just ahead of the stance, easily reached from the stumble
            let score = -Math.abs(waterDepth - 0.05) * 10 - Math.abs(fw - 0.28) * 1.6 - Math.abs(sd - 0.05) * 2.5;
            if (G.pondR(x, z) > 1.12) score -= 10;
            if (waterDepth < 0.015) score -= 8;
            if (score > bestScore) { bestScore = score; best = { x: x, z: z, y: gy + 0.02, depth: waterDepth }; }
          }
        }
        this.catchTarget = { x: best.x, z: best.z, y: best.y, quat: quatOnGround(best.x, best.z, this.stopYaw), depth: best.depth };
        this.catchBase = base;
        this.catchLegId = 'RF';
      }
    }

    _stanceAtStop(leg) {
      const P = this.path;
      const m = P.sStop / P.stride - leg.offset;
      const k = Math.floor(m);
      return this.plants[leg.id][k];
    }

    // ---------- timeline helpers ----------
    _drinkBlend(t) {
      const M = G.TL.mother;
      const dIn = sstep(M.dropIn, M.dropInEnd, t);
      const dOut = 1 - sstep(M.liftIn, M.liftEnd, t);
      return dIn * dOut;
    }
    _bodyDrink(t) {
      const M = G.TL.mother;
      return sstep(M.dropIn, M.dropIn + 0.95, t) * (1 - sstep(M.liftIn + 0.05, M.liftEnd - 0.05, t));
    }

    _motionTable(tArr, tDep, sStop) {
      // s(t): smooth starts and stops with cruising speed in between; exact integrals, sampled at 240 Hz
      const P = this.path, L = P.L, h = 1 / 240, n = Math.round(20 / h);
      const tab = new Float32Array(n + 1);
      function shapeInt(t, T, rIn, rOut) {
        // integral from 0..t of smoothstep(0,rIn,x)*(1-smoothstep(T-rOut,T,x))
        const steps = Math.max(1, Math.round(t / h));
        let acc = 0; const dt = t / steps;
        for (let i = 0; i < steps; i++) {
          const x = (i + 0.5) * dt;
          acc += sstep(0, rIn, x) * (1 - sstep(T - rOut, T, x)) * dt;
        }
        return acc;
      }
      const rIn1 = 0.50, rOut1 = 0.55, rIn2 = 0.58, rOut2 = 0.65;
      const A1 = shapeInt(tArr, tArr, rIn1, rOut1);
      const A2 = shapeInt(20 - tDep, 20 - tDep, rIn2, rOut2);
      const v1 = sStop / A1, v2 = (L - sStop) / A2;
      let s = 0;
      tab[0] = 0;
      for (let i = 1; i <= n; i++) {
        const tm = (i - 0.5) * h;
        let v = 0;
        if (tm < tArr) v = v1 * sstep(0, rIn1, tm) * (1 - sstep(tArr - rOut1, tArr, tm));
        else if (tm >= tDep) { const x = tm - tDep; v = v2 * sstep(0, rIn2, x) * (1 - sstep((20 - tDep) - rOut2, 20 - tDep, x)); }
        s += v * h;
        tab[i] = s;
      }
      // pin the exact endpoints to kill accumulated integration error
      for (let i = 0; i <= Math.round(tArr / h); i++) tab[i] = Math.min(tab[i], sStop);
      tab[Math.round(tArr / h)] = sStop;
      const iDep = Math.round(tDep / h);
      const rem = L - sStop, cur = tab[n] - sStop;
      for (let i = iDep; i <= n; i++) tab[i] = sStop + (cur > 0 ? (tab[i] - sStop) * rem / cur : rem * (i - iDep) / (n - iDep));
      tab[iDep] = sStop; tab[n] = L;
      this._tab = tab; this._tabH = h; this._tArr = tArr; this._tDep = tDep;
      this._vAvg = L / ((tArr + (20 - tDep)) - (rIn1 * 0.5 + rOut1 * 0.5 + rIn2 * 0.5 + rOut2 * 0.5));
    }

    sAt(t) {
      const x = clamp(t, 0, 20) / this._tabH, i = Math.floor(x), f = x - i;
      const tab = this._tab;
      if (i >= tab.length - 1) return tab[tab.length - 1];
      return tab[i] + (tab[i + 1] - tab[i]) * f;
    }
    speedAt(t) {
      const e = 0.02;
      return (this.sAt(clamp(t + e, 0, 20)) - this.sAt(clamp(t - e, 0, 20))) / (Math.max(0.001, Math.min(20, t + e) - Math.max(0, t - e)));
    }

    _pulse(t, center, width) {
      const d = mod(t - center + 10, 20) - 10;
      return Math.exp(-(d / width) * (d / width));
    }

    // ---------- alert neck builder ----------
    _alertNeck(params) {
      const c = this.cfg, B = c.neckBase;
      const out = [new V3(B[0], B[1], B[2])];
      let z = B[2], y = B[1];
      const lat = params.lat || 0;
      const lookYaw = params.lookYaw || 0;
      for (let i = 0; i < 4; i++) {
        const extra = (params.bend ? params.bend[i] : 0);
        const sway = (params.sway ? params.sway[i] : 0);
        const ang = (c.neckAngles[i] + extra + sway) * Math.PI / 180;
        z += Math.sin(ang) * c.neckLens[i];
        y += Math.cos(ang) * c.neckLens[i];
        const frac = (i + 1) / 4;
        const x = lat * frac + Math.sin(lookYaw) * c.headLookScale * Math.pow(frac, 1.25) * 0.9;
        out.push(new V3(x, y, z));
      }
      return out;
    }

    _solveNeckIK(base, targetLocal, lateralT) {
      const c = this.cfg;
      const A = c.neckLens[0] + c.neckLens[1], Bv = c.neckLens[2] + c.neckLens[3];
      const dz = targetLocal.z - base.z, du = targetLocal.y - base.y;
      const d0 = Math.hypot(dz, du) + 1e-6;
      const d = Math.min(d0, A + Bv - 0.004);
      const ez = dz / d0, eu = du / d0;
      const x = (A * A - Bv * Bv + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(A * A - x * x, 0));
      const pz = -eu, pu = ez; // bulge forward/upward
      const midz = base.z + ez * x + pz * h, midu = base.y + eu * x + pu * h;
      const tipz = base.z + ez * d, tipu = base.y + eu * d;
      const la = lateralT;
      const joints = [];
      joints.push(new V3(0, base.y, base.z));
      joints.push(new V3(la * 0.16, base.y + (midu - base.y) * 0.53, base.z + (midz - base.z) * 0.53));
      joints.push(new V3(la * 0.50, midu, midz));
      joints.push(new V3(la * 0.82, midu + (tipu - midu) * 0.52, midz + (tipz - midz) * 0.52));
      joints.push(new V3(la, tipu, tipz));
      return { joints: joints, ratio: d0 / (A + Bv), reach: A + Bv };
    }

    _neckRadii(t) {
      const R = this.cfg.neckRadii;
      for (let i = 0; i < R.length - 1; i++) {
        if (t <= R[i + 1][0]) {
          const k = clamp((t - R[i][0]) / (R[i + 1][0] - R[i][0]), 0, 1);
          return [mix(R[i][1], R[i + 1][1], k), mix(R[i][2], R[i + 1][2], k)];
        }
      }
      return [R[R.length - 1][1], R[R.length - 1][2]];
    }

    _updateNeckGeometry(curve) {
      const frames = this.neckFrames, rows = this.neckRows, rad = this.neckRadial, cols = rad + 1;
      const pos = this.neckGeo.attributes.position.array;
      const _T = new V3(), _R = new V3(), _U = new V3(), _X = X_AXIS;
      for (let i = 0; i < rows; i++) {
        const u = i / (rows - 1);
        const p = curve.getPoint(u);
        const t = curve.getTangent(u).normalize();
        // keep the right vector pointing roughly along +X (the neck is essentially planar in X)
        _R.copy(_X).addScaledVector(t, -_X.dot(t)).normalize();
        _U.crossVectors(t, _R).normalize();
        const rr = this._neckRadii(u);
        const f = frames[i]; f.p.copy(p); f.t.copy(t); f.r.copy(_R); f.u.copy(_U); f.rx = rr[0]; f.rz = rr[1];
        for (let j = 0; j < cols; j++) {
          const a = (j / rad) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const k = (i * cols + j) * 3;
          pos[k] = p.x + _R.x * rr[0] * ca + _U.x * rr[1] * sa;
          pos[k + 1] = p.y + _R.y * rr[0] * ca + _U.y * rr[1] * sa;
          pos[k + 2] = p.z + _R.z * rr[0] * ca + _U.z * rr[1] * sa;
        }
      }
      this.neckGeo.attributes.position.needsUpdate = true;
      this.neckGeo.computeVertexNormals();
      this.neckGeo.attributes.normal.needsUpdate = true;
    }

    neckFrameAt(u) {
      const x = clamp(u, 0, 1) * (this.neckRows - 1), i = Math.min(this.neckRows - 2, Math.floor(x)), f = x - i;
      const a = this.neckFrames[i], b = this.neckFrames[i + 1];
      return {
        p: new V3().lerpVectors(a.p, b.p, f), t: new V3().lerpVectors(a.t, b.t, f).normalize(),
        r: new V3().lerpVectors(a.r, b.r, f).normalize(), u: new V3().lerpVectors(a.u, b.u, f).normalize(),
        rx: mix(a.rx, b.rx, f), rz: mix(a.rz, b.rz, f)
      };
    }

    _updateMane() {
      const c = this.cfg, m4 = new THREE.Matrix4(), q = new Q4(), sc = new V3(), dir = new V3(), pos = new V3();
      for (let i = 0; i < c.maneN; i++) {
        const j = this.maneJ[i];
        const fr = this.neckFrameAt(this.maneU[i] + j[2] * 0.008);
        pos.copy(fr.p).addScaledVector(fr.u, fr.rz - 0.008);
        dir.copy(fr.u).multiplyScalar(1.0).addScaledVector(fr.t, -0.22).addScaledVector(fr.r, j[0] * 0.55).normalize();
        const len = c.maneLen * j[1];
        pos.addScaledVector(dir, len * 0.32);
        q.setFromUnitVectors(Y_AXIS, dir);
        // fuller at mid-neck, tapering toward the poll and the withers
        const taper = 0.78 + 0.36 * Math.sin(Math.PI * clamp(this.maneU[i], 0, 1));
        sc.set(c.maneThick * taper, len, c.maneThick * taper);
        m4.compose(pos, q, sc);
        this.mane.setMatrixAt(i, m4);
      }
      this.mane.instanceMatrix.needsUpdate = true;
    }

    // ---------- foot targets ----------
    _gaitFoot(leg, s) {
      const P = this.path;
      const m = s / P.stride - leg.offset;
      const k = Math.floor(m);
      const frac = m - k;
      const a = this.plants[leg.id][k], b = this.plants[leg.id][k + 1];
      if (frac < this.duty) {
        return { H: new V3(a.x, a.y, a.z), q: a.quat.clone(), stance: true, k: k, prog: 0, a: a };
      }
      const p = (frac - this.duty) / (1 - this.duty);
      const sp = p * p * (3 - 2 * p);
      const H = new V3(mix(a.x, b.x, sp), mix(a.y, b.y, sp), mix(a.z, b.z, sp));
      H.y += this.cfg.stepH * Math.pow(Math.sin(Math.PI * p), 0.9);
      const q = a.quat.clone().slerp(b.quat, sstep(0, 1, p));
      // let the hoof hang toe-down through the swing, then level out for landing
      const tip = 0.42 * Math.sin(Math.PI * p) * (1 - 0.35 * p);
      q.multiply(new Q4().setFromAxisAngle(X_AXIS, tip));
      return { H: H, q: q, stance: false, k: k, prog: p, a: a, b: b };
    }

    _specialFootOverrides(t, s) {
      // returns map legId -> {H,q}; computed in evaluate
      const c = this.cfg, TL = G.TL, out = {};
      const stepBetween = (a, b, p, lift, tip) => {
        const H = new V3(mix(a.x, b.x, p), mix(a.y, b.y, p) + lift * Math.sin(Math.PI * p), mix(a.z, b.z, p));
        const q = a.quat.clone().slerp(b.quat, p);
        q.multiply(new Q4().setFromAxisAngle(X_AXIS, tip * Math.sin(Math.PI * p)));
        return { H: H, q: q };
      };
      if (c.kind === 'mother') {
        const M = TL.mother;
        const legs = { LF: this._legs.find(l => l.id === 'LF'), RF: this._legs.find(l => l.id === 'RF') };
        const names = ['LF', 'RF'];
        for (let i = 0; i < 2; i++) {
          const id = names[i], leg = legs[id];
          const base = this._stanceAtStop(leg), tgt = this.splay[id];
          const outWin = M.splayOut[i], backWin = M.splayBack[i];
          if (t >= outWin[0] && t < backWin[1]) {
            if (t < outWin[1]) out[id] = stepBetween(base, tgt, sstep(outWin[0], outWin[1], t), 0.10, 0.30);
            else if (t < backWin[0]) out[id] = { H: new V3(tgt.x, tgt.y, tgt.z), q: tgt.quat.clone() };
            else out[id] = stepBetween(tgt, base, sstep(backWin[0], backWin[1], t), 0.10, 0.30);
          }
        }
      } else if (c.kind === 'calf') {
        const C = TL.calf;
        const base = this.catchBase, tgt = this.catchTarget;
        if (t >= C.catchOut[0] && t < C.catchBack[1]) {
          if (t < C.catchOut[1]) out.RF = stepBetween(base, tgt, sstep(C.catchOut[0], C.catchOut[1], t), 0.16, 0.38);
          else if (t < C.catchBack[0]) out.RF = { H: new V3(tgt.x, tgt.y, tgt.z), q: tgt.quat.clone() };
          else out.RF = stepBetween(tgt, base, sstep(C.catchBack[0], C.catchBack[1], t), 0.12, 0.38);
        }
      }
      // RF's custom take-off sequence after the pause (rejoins regular gait exactly at s4)
      const D = this.rfDep;
      if (s > D.s0 + 1e-5 && s < D.s4 - 1e-5) {
        if (s < D.s1) {
          out.RF = { H: new V3(D.base.x, D.base.y, D.base.z), q: D.base.quat.clone() };
        } else if (s < D.s2) {
          out.RF = stepBetween(D.base, D.plantA, sstep(D.s1, D.s2, s), c.stepH * 0.78, 0.34);
        } else if (s < D.s3) {
          out.RF = { H: new V3(D.plantA.x, D.plantA.y, D.plantA.z), q: D.plantA.quat.clone() };
        } else {
          out.RF = stepBetween(D.plantA, D.plantB, sstep(D.s3, D.s4, s), c.stepH, 0.40);
        }
      }
      return out;
    }

    _stumble(t) {
      const C = G.TL.calf;
      const lurch = sstep(C.stumbleStart, C.stumblePeak, t) * (1 - sstep(C.stumblePeak + 0.36, C.stumbleRecover, t));
      // secondary wobble around the peak and just after the catch
      const d = t - 8.03;
      const wob = Math.sin(d * 11.5) * Math.exp(-(d / 0.34) * (d / 0.34));
      const wob2 = Math.sin((t - 8.1) * 8.5) * Math.exp(-Math.pow((t - 8.18) / 0.38, 2));
      return {
        lurch: lurch, wob: wob, wob2: wob2,
        drop: 0.26 * lurch + 0.035 * Math.abs(wob2),
        pitch: 0.27 * lurch + 0.06 * wob2,
        roll: 0.30 * lurch + 0.08 * wob2 + 0.015 * wob,
        yaw: -0.10 * lurch,
        fwd: 0.18 * lurch,
        side: -0.08 * lurch,
        neckBend: 23 * lurch + 4.0 * wob2,
        headPitch: 0.39 * lurch + 0.16 * wob2,
        jaw: 0.12 * lurch + 0.055 * Math.max(0, wob2)
      };
    }

    // ---------- full pose evaluation ----------
    evaluate(t) {
      const c = this.cfg, mats = this.mats, P = this.path, TL = G.TL;
      t = mod(t, 20);
      this.debug.maxUnreach = 0; this.debug.legLowerRaw = 0; this.debug.legLowerLeg = '';
      // lazily build the s(t) table for the current schedule
      if (c.kind === 'mother') {
        if (!this._tab) this._motionTable(TL.mother.tArr, TL.mother.tDep, P.sStop);
      } else {
        if (!this._tab) this._motionTable(TL.calf.tArr, TL.calf.tDep, P.sStop);
      }
      const s = clamp(this.sAt(t), 0, P.L);
      const cphase = mod(s / P.stride, 1);
      const pose = this.poseAtS(s);
      const speed = this.speedAt(t);
      const walkAmt = clamp(speed / (P.L / 15.0), 0, 1) * sstep(0.02, 0.35, speed);
      const stranded = 1 - sstep(0.02, 0.45, speed);

      let bodyExtra = { pitch: 0, roll: 0, drop: 0, yaw: 0, fwd: 0, side: 0, drink: 0, stumble: null };
      let dNeck = 0, bodyDrink = 0;
      let lookYaw = 0, alertPitch = c.alertPitch, nod = 0, jawOpen = 0.02;
      let neckSway = [0, 0, 0, 0], neckBend = null, neckLat = 0;
      let earFlick = [0, 0], eyeBlink = 0, chew = 0;

      // all idle oscillations use integer multiples of the loop's fundamental (2π/20 s⁻¹) so t=0 and t=20 match exactly
      const W0 = TAU / 20;
      if (c.kind === 'mother') {
        const M = TL.mother;
        dNeck = this._drinkBlend(t);
        bodyDrink = this._bodyDrink(t);
        bodyExtra.drink = bodyDrink;
        // ----- head / neck acting -----
        const scan = Math.sin(t * 2 * W0 + 0.4) * 0.07 * (1 - dNeck);
        lookYaw = scan;
        // while standing before lowering, glance toward the calf
        const glance = this._pulse(t, 3.05, 0.28) * (-0.28) + this._pulse(t, 4.05, 0.25) * (-0.22);
        lookYaw += glance;
        // after lifting her head she looks around, chewing
        const afterLift = sstep(M.liftIn + 0.45, M.liftEnd, t) * (1 - sstep(M.tDep - 0.1, M.tDep + 0.2, t));
        lookYaw += afterLift * 0.20 * Math.sin((t - 10.0) * 2.0 + 0.3);
        alertPitch = c.alertPitch + 0.035 * Math.sin(t * 3 * W0 + 1.2);
        nod = walkAmt * 0.022 * Math.sin(TAU * 2 * cphase + 0.4);
        chew = afterLift * 0.095 * (0.5 + 0.5 * Math.sin(t * 24.0)) + 0.02 * Math.exp(-Math.pow((t - 3.25) / 0.25, 2));
        jawOpen = 0.02 + 0.045 * dNeck + chew;
        neckSway[0] = Math.sin(t * 2 * W0) * 1.1 + walkAmt * Math.sin(TAU * cphase) * 1.3;
        neckSway[1] = Math.sin(t * 2 * W0 + 0.5) * 1.2 + walkAmt * Math.sin(TAU * cphase + 0.5) * 1.1;
        neckSway[2] = Math.sin(t * 2 * W0 + 1.0) * 1.6;
        neckSway[3] = Math.sin(t * 2 * W0 + 1.5) * 2.0;
        neckLat = walkAmt * 0.035 * Math.sin(TAU * cphase + 0.7);
        const flicks = [[2.35, 0.055], [4.25, 0.05], [11.25, 0.06], [11.95, 0.05], [13.1, 0.055], [15.7, 0.05], [18.2, 0.055]];
        for (const f of flicks) { earFlick[0] += this._pulse(t, f[0], f[1]); earFlick[1] += this._pulse(t, f[0] + 0.13, f[1]); }
        const blinks = [2.65, 6.7, 11.85, 13.0, 15.1, 18.05];
        for (const b of blinks) eyeBlink = Math.max(eyeBlink, this._pulse(t, b, 0.045));
        // soft breathing / rumination motion while standing
        if (bodyDrink > 0) bodyExtra.roll += 0.008 * bodyDrink * Math.sin(t * 4 * W0);
      } else {
        const C = TL.calf;
        const st = this._stumble(t);
        bodyExtra.stumble = st;
        bodyExtra.pitch = st.pitch; bodyExtra.roll = st.roll; bodyExtra.yaw = st.yaw; bodyExtra.drop = st.drop;
        bodyExtra.fwd = st.fwd; bodyExtra.side = st.side;
        // curious calf: looks around, glances up at mother while standing at the water
        lookYaw = 0.10 * Math.sin(t * 3 * W0 + 0.5) * (1 - st.lurch);
        const atWater = sstep(C.tArr - 0.2, C.tArr + 0.5, t) * (1 - sstep(C.tDep - 0.2, C.tDep + 0.4, t));
        lookYaw += atWater * (0.20 + 0.10 * Math.sin(t * 2 * W0 + 0.3));
        // flinch toward the stumble
        lookYaw += -0.10 * st.lurch;
        alertPitch = c.alertPitch + 0.05 * Math.sin(t * 3 * W0 + 0.2) + st.headPitch;
        nod = walkAmt * 0.03 * Math.sin(TAU * 2 * cphase + 0.9);
        jawOpen = 0.018 + st.jaw + atWater * 0.02 * (0.5 + 0.5 * Math.sin(t * 5.0));
        neckSway[0] = Math.sin(t * 3 * W0 + 0.3) * 1.8 + walkAmt * Math.sin(TAU * cphase) * 2.0;
        neckSway[1] = Math.sin(t * 3 * W0 + 0.8) * 2.0 + walkAmt * Math.sin(TAU * cphase + 0.5) * 1.8;
        neckSway[2] = Math.sin(t * 3 * W0 + 1.3) * 2.6;
        neckSway[3] = Math.sin(t * 3 * W0 + 1.8) * 3.0;
        neckLat = walkAmt * 0.03 * Math.sin(TAU * cphase + 0.4);
        neckBend = [st.neckBend * 0.45, st.neckBend * 0.85, st.neckBend * 1.05, st.neckBend * 0.95];
        const flicks = [[1.15, 0.055], [1.85, 0.05], [3.3, 0.055], [5.15, 0.05], [6.55, 0.06], [7.15, 0.05], [9.75, 0.05], [10.35, 0.055], [11.7, 0.055], [13.4, 0.05], [15.2, 0.055], [16.6, 0.05], [18.3, 0.055], [19.1, 0.05]];
        for (const f of flicks) { earFlick[0] += this._pulse(t, f[0], f[1]); earFlick[1] += this._pulse(t, f[0] + 0.1, f[1]); }
        const blinks = [0.9, 2.7, 4.4, 6.9, 9.6, 11.2, 13.2, 15.0, 16.9, 18.9];
        for (const b of blinks) eyeBlink = Math.max(eyeBlink, this._pulse(t, b, 0.045));
      }

      // ----- feet targets (gait + special steps) -----
      const special = this._specialFootOverrides(t, s);
      const foot = {};
      for (const leg of this._legs) {
        if (special[leg.id]) foot[leg.id] = { H: special[leg.id].H, q: special[leg.id].q, stance: true };
        else foot[leg.id] = this._gaitFoot(leg, s);
      }

      // ----- body root pose -----
      let yaw = pose.yaw + bodyExtra.yaw;
      if (this.stopYawDelta !== 0) {
        // turn squarely toward the water while standing, and swing back onto the path when leaving
        const T0 = c.kind === 'mother' ? TL.mother : TL.calf;
        // the calf turns away a little more slowly, letting her feet start walking before the pivot completes
        const outStart = c.kind === 'mother' ? T0.tDep - 0.02 : T0.tDep + 0.20;
        const outDur = c.kind === 'mother' ? 0.72 : 0.95;
        const yawBlend = sstep(T0.tArr - 0.85, T0.tArr - 0.08, t) * (1 - sstep(outStart, outStart + outDur, t));
        yaw += this.stopYawDelta * yawBlend;
      }
      const fwd = fwdFromYaw(pose.yaw, new V3());
      const left = new V3(Math.cos(pose.yaw), 0, -Math.sin(pose.yaw)); // local +X
      const bx = pose.x + fwd.x * bodyExtra.fwd + left.x * bodyExtra.side;
      const bz = pose.z + fwd.z * bodyExtra.fwd + left.z * bodyExtra.side;
      const g0 = G.groundHeight(pose.x, pose.z);
      // terrain-following tilt, damped so the silhouette stays upright and elegant
      const eT = 0.9;
      const slopeF = (G.groundHeight(pose.x + fwd.x * eT, pose.z + fwd.z * eT) - G.groundHeight(pose.x - fwd.x * eT, pose.z - fwd.z * eT)) / (2 * eT);
      const slopeL = (G.groundHeight(pose.x + left.x * 0.7, pose.z + left.z * 0.7) - G.groundHeight(pose.x - left.x * 0.7, pose.z - left.z * 0.7)) / 1.4;
      const pitchTerrain = -Math.atan(slopeF) * 0.36;
      const rollTerrain = Math.atan(slopeL) * 0.22;
      // gait bob & sway
      const bob = c.bob * walkAmt * (0.55 + 0.45 * Math.cos(TAU * 2 * cphase + 0.7));
      const swayRoll = 0.016 * walkAmt * Math.sin(TAU * cphase + 0.3);
      const swayLat = 0.025 * walkAmt * Math.sin(TAU * cphase + 0.3);
      let pitch = pitchTerrain + bodyExtra.pitch + (c.kind === 'mother' ? c.bodyPitchDrink * bodyDrink : 0);
      let roll = rollTerrain + bodyExtra.roll + swayRoll;
      const root = new V3(bx + left.x * swayLat, g0 + c.rootH + bob - bodyExtra.drop - (c.kind === 'mother' ? c.bodyDropDrink * bodyDrink : 0), bz + left.z * swayLat);
      const qBody = new Q4().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
      this._root = root; this._qBody = qBody; this._yaw = yaw; this._pitch = pitch; this._roll = roll;

      // ----- helper: leg anchors & fetlock targets -----
      const legAnchors = {};
      const jx = [new V3(), new V3(), new V3(), new V3()];
      for (const L of this._legObjs) {
        const leg = L.def, ld = c[leg.type];
        const S = new V3(leg.side * ld.x, ld.y, ld.z);
        const H = foot[leg.id].H, q = foot[leg.id].q;
        const F = new V3(0, ld.hoofH + ld.pas, 0).applyQuaternion(q).add(H);
        legAnchors[leg.id] = { S_local: S, S: S.clone().applyQuaternion(qBody).add(root), F: F, H: H, q: q, ld: ld, leg: leg };
      }

      // lower the body slightly if any planted hoof would otherwise over-extend a leg
      let legLower = 0;
      {
        let maxOver = 0, overId = '';
        for (const id in legAnchors) {
          const A = legAnchors[id], L = this._legObjs.find(o => o.def.id === id);
          const dist = A.S.distanceTo(A.F);
          const over = dist - (L.chain - 0.02);
          if (over > maxOver) { maxOver = over; overId = id; }
        }
        if (maxOver > 0) {
          this.debug.legLowerLeg = overId; this.debug.legLowerRaw = maxOver;
          legLower = maxOver * 1.08 + 0.01;
          root.y -= legLower;
          for (const id in legAnchors) legAnchors[id].S.copy(legAnchors[id].S_local).applyQuaternion(qBody).add(root);
        }
      }
      this.debug.legLower = legLower;

      // ----- neck & head -----
      const alertJ = this._alertNeck({ lat: neckLat, lookYaw: lookYaw, sway: neckSway, bend: neckBend });
      // alert head orientation: mostly world-level, yawed with the body plus a curious look
      const qHeadAlert = new Q4().setFromEuler(new THREE.Euler(alertPitch + nod, yaw + lookYaw, roll * 0.35, 'YXZ'));
      let extraNeckDrop = 0, neckIK = null, qHead = qHeadAlert, jLocal = alertJ, headFinalQuat = qHeadAlert;
      if (c.kind === 'mother' && dNeck > 0 && this.waterTarget) {
        const qHeadDrink = new Q4().setFromEuler(new THREE.Euler(c.drinkPitch, this.drinkYaw, 0, 'YXZ'));
        const mouthOff = this.mouthLocal.clone().applyQuaternion(qHeadDrink);
        const TW = new V3().copy(this.waterTarget).sub(mouthOff);
        const invQ = qBody.clone().invert();
        let TL0 = TW.clone().sub(root).applyQuaternion(invQ);
        let ik0 = this._solveNeckIK(alertJ[0], TL0, TL0.x);
        // if the water is a touch too far, crouch a little deeper until the muzzle reaches it.
        // The extra crouch fades in with the lowering blend, so she does not sink before her neck goes down.
        const dropW = sstep(0.32, 1.0, dNeck);
        let need = 0;
        for (let it = 0; it < 4; it++) {
          const d0 = Math.hypot(TL0.z - alertJ[0].z, TL0.y - alertJ[0].y);
          const A = c.neckLens[0] + c.neckLens[1], Bv = c.neckLens[2] + c.neckLens[3];
          const shortfall = d0 - (A + Bv - 0.012);
          if (shortfall > 0.002) {
            const step = (shortfall * 1.03 + 0.003) * dropW;
            if (step < 0.0004) break;
            need += step; root.y -= step;
            TL0 = TW.clone().sub(root).applyQuaternion(invQ);
            ik0 = this._solveNeckIK(alertJ[0], TL0, TL0.x);
          } else break;
        }
        extraNeckDrop = need;
        neckIK = ik0;
        const blend = sstep(0, 1, dNeck);
        jLocal = alertJ.map((j, i) => i === 0 ? j.clone() : j.clone().lerp(ik0.joints[i], blend));
        // enforce the exact IK tip/orientation at full drink
        this.debug.drinkRatio = ik0.ratio;
        headFinalQuat = qHeadAlert.clone().slerp(qHeadDrink, blend);
        if (dNeck > 0.999) { jLocal[4].copy(ik0.joints[4]); headFinalQuat.copy(qHeadDrink); }
        qHead = qHeadDrink;
      }
      if (extraNeckDrop > 0) {
        for (const id in legAnchors) legAnchors[id].S.copy(legAnchors[id].S_local).applyQuaternion(qBody).add(root);
      }
      this.debug.extraNeckDrop = extraNeckDrop;
      this.rootWithNeck = root.clone();

      // world-space neck joints → smooth curve
      const jw = this.neckJointsWorld;
      for (let i = 0; i < 5; i++) jw[i].copy(jLocal[i]).applyQuaternion(qBody).add(root);
      this.neckCurve.points[0].copy(jw[0]); this.neckCurve.points[1].copy(jw[1]); this.neckCurve.points[2].copy(jw[2]);
      this.neckCurve.points[3].copy(jw[3]); this.neckCurve.points[4].copy(jw[4]);
      this.neckCurve.updateArcLengths();
      this._updateNeckGeometry(this.neckCurve);
      this._updateMane();

      // head
      this.head.position.copy(jw[4]);
      this.head.quaternion.copy(headFinalQuat);
      this.jaw.rotation.x = jawOpen;
      // ears: base + flick, plus slight droop during the calf's stumble
      for (let i = 0; i < 2; i++) {
        const p = this.earPivots[i], sgn = p.userData.side; // -1 is local -X
        const baseYaw = sgn > 0 ? -c.earYaw : -Math.PI + c.earYaw;
        const baseRoll = -c.earRoll * (c.kind === 'mother' ? 1 : 0.92);
        let rollE = baseRoll + earFlick[i] * 0.34;
        let yawE = baseYaw + (earFlick[i] * (sgn > 0 ? -0.22 : 0.22)) + Math.sin(t * 3 * W0 + i * 1.7) * 0.045 * (sgn > 0 ? 1 : -1);
        if (c.kind === 'calf' && bodyExtra.stumble) {
          const l = bodyExtra.stumble.lurch;
          rollE += l * 0.42; // ears flatten sideways when startled
          yawE += (sgn > 0 ? 1 : -1) * l * 0.18;
        }
        p.rotation.set(0, yawE, rollE);
        // blink: squash the eye vertically
        const eye = this.eyes[i];
        eye.scale.set(c.eyeR, c.eyeR * (1 - 0.88 * clamp(eyeBlink, 0, 1)), c.eyeR);
      }
      this.head.updateMatrixWorld(true);
      const mouthW = this.mouthLocal.clone().applyMatrix4(this.head.matrixWorld);
      if (c.kind === 'mother' && dNeck > 0.999 && this.waterTarget) this.debug.mouthErr = mouthW.distanceTo(this.waterTarget);

      // body mesh
      this.body.position.copy(root); this.body.quaternion.copy(qBody);

      // ----- solve & place each leg -----
      const _dir = new V3(), _u = new V3();
      for (const L of this._legObjs) {
        const leg = L.def, A = legAnchors[leg.id], ld = A.ld;
        const S = A.S, F = A.F;
        // rest joints in current body frame
        const pts = L.pts;
        pts[0].copy(S);
        pts[1].copy(S).addScaledVector(L.restV[0].clone().applyQuaternion(qBody), L.up);
        pts[2].copy(pts[1]).addScaledVector(L.restV[1].clone().applyQuaternion(qBody), L.low);
        pts[3].copy(pts[2]).addScaledVector(L.restV[2].clone().applyQuaternion(qBody), L.can);
        const chain = L.chain;
        let unreach = 0;
        if (leg.type === 'fore') {
          // Forelegs: giraffe forelegs are long, straight columns that fold chiefly at the elbow.
          // Solve a two-bone chain (upper arm + forearm/cannon column) with the elbow flexing back and out.
          const a = L.up, b = L.low + L.can;
          _dir.copy(F).sub(S); let d = _dir.length();
          const target = F.clone();
          if (d > chain - 0.004) { target.copy(S).addScaledVector(_dir.clone().normalize(), chain - 0.004); unreach = d - (chain - 0.004); d = chain - 0.004; }
          d = Math.max(d, Math.abs(b - a) + 0.001);
          const e = target.clone().sub(S).normalize();
          const x = (a * a - b * b + d * d) / (2 * d);
          const h = Math.sqrt(Math.max(0, a * a - x * x));
          const pole = new V3(leg.side * 0.38, -0.10, -1.0).applyQuaternion(qBody);
          pole.addScaledVector(e, -pole.dot(e));
          if (pole.lengthSq() < 1e-6) pole.set(0, 0, -1).applyQuaternion(qBody);
          pole.normalize();
          const E2 = S.clone().addScaledVector(e, x).addScaledVector(pole, h);
          const lowDir = target.clone().sub(E2).normalize();
          const K2 = E2.clone().addScaledVector(lowDir, L.low);
          pts[0].copy(S); pts[1].copy(E2); pts[2].copy(K2); pts[3].copy(K2).addScaledVector(lowDir, L.can);
        } else {
          // Hind legs: three-bone FABRIK from the rest Z-pose keeps the stifle forward and hock back.
          const maxReach = chain - 0.002;
          _dir.copy(F).sub(S); let dist = _dir.length();
          const target = new V3().copy(F);
          if (dist > maxReach) { target.copy(S).addScaledVector(_dir.normalize(), maxReach); unreach = dist - maxReach; }
          for (let it = 0; it < 7; it++) {
            pts[3].copy(target);
            for (let i = 2; i >= 0; i--) {
              const len = i === 0 ? L.up : i === 1 ? L.low : L.can;
              _dir.copy(pts[i]).sub(pts[i + 1]).normalize();
              pts[i].copy(pts[i + 1]).addScaledVector(_dir, len);
            }
            pts[0].copy(S);
            for (let i = 0; i < 3; i++) {
              const len = i === 0 ? L.up : i === 1 ? L.low : L.can;
              _dir.copy(pts[i + 1]).sub(pts[i]).normalize();
              pts[i + 1].copy(pts[i]).addScaledVector(_dir, len);
            }
          }
        }
        const E = pts[1], K = pts[2], Fsol = pts[3];
        if (unreach > 0.002) { this.debug.maxUnreach = Math.max(this.debug.maxUnreach || 0, unreach); }
        const place = (mesh, a, b) => {
          mesh.position.copy(a);
          _dir.copy(b).sub(a).normalize();
          mesh.quaternion.setFromUnitVectors(Y_AXIS, _dir);
        };
        place(L.upMesh, S, E);
        place(L.lowMesh, E, K);
        place(L.canMesh, K, Fsol);
        const hoofTop = new V3(0, ld.hoofH, 0).applyQuaternion(A.q).add(A.H);
        place(L.pasMesh, Fsol, hoofTop);
        L.hoof.position.copy(A.H); L.hoof.quaternion.copy(A.q);
        // caps
        L.j1Cap.position.copy(E);
        L.j2Cap.position.copy(K);
        L.fetCap.position.copy(Fsol);
        if (L.hockCap) {
          // hock cap sits a little behind the joint in body-forward terms
          const back = new V3(0, 0, -1).applyQuaternion(qBody);
          L.hockCap.position.copy(K).addScaledVector(back, ld.kneeCap[2] * 0.42).addScaledVector(Y_AXIS, -ld.kneeCap[1] * 0.08);
          L.hockCap.quaternion.copy(qBody);
        }
        L.ptsWorld = { S: S.clone(), E: E.clone(), K: K.clone(), F: Fsol.clone(), H: A.H.clone() };
      }

      // ----- tail -----
      const tailRootLocal = new V3(c.tailRoot[0], c.tailRoot[1], c.tailRoot[2]);
      const tRoot = tailRootLocal.clone().applyQuaternion(qBody).add(root);
      const back = new V3(0, 0, -1).applyQuaternion(qBody);
      const leftW = new V3(1, 0, 0).applyQuaternion(qBody);
      const down = new V3(0, -1, 0);
      const swayPhase = (c.kind === 'mother' ? 3 * W0 : 4 * W0) * t + cphase * TAU;
      const swayAmp = 0.055 * (0.4 + 0.6 * walkAmt) + 0.03;
      const tLen = c.tailLen;
      const tp = this.tailCurve.points;
      for (let i = 0; i < tp.length; i++) {
        const u = i / (tp.length - 1);
        const backAmt = tLen * (0.16 * (1 - u) + 0.07);
        const downAmt = tLen * (0.10 + 0.90 * Math.pow(u, 1.25));
        const latAmt = tLen * swayAmp * Math.sin(swayPhase - u * 3.3) * Math.pow(u, 1.25) + bodyExtra.roll * 0.0;
        tp[i].copy(tRoot).addScaledVector(back, backAmt).addScaledVector(down, downAmt).addScaledVector(leftW, latAmt);
      }
      this.tailCurve.updateArcLengths();
      this._updateTubeFromCurve(this.tailGeo, this.tailCurve, function (u) {
        const r = mix(c.tailR0, c.tailR1, Math.pow(u, 0.8));
        return [r, r];
      });
      // tail tuft group
      const endA = tp[tp.length - 1], endB = tp[tp.length - 2];
      this.tailTipDir.copy(endA).sub(endB).normalize();
      this.tailTuftGroup.position.copy(endA).addScaledVector(this.tailTipDir, -0.015);
      this.tailTuftGroup.quaternion.setFromUnitVectors(Y_AXIS, this.tailTipDir);

      // ----- state export -----
      this.state = {
        t: t, s: s, cphase: cphase, speed: speed, walkAmt: walkAmt, root: root.clone(), qBody: qBody.clone(), yaw: yaw,
        mouth: mouthW, headPos: jw[4].clone(), drink: dNeck, bodyDrink: bodyDrink, lookYaw: lookYaw,
        foot: foot, legAnchors: legAnchors, stumble: bodyExtra.stumble
      };
      this.debug.s = s; this.debug.cphase = cphase; this.debug.speed = speed;
      return this.state;
    }

    _updateTubeFromCurve(geo, curve, radiiFn) {
      const ud = geo.userData, rows = ud.rows, rad = ud.radial, cols = ud.cols;
      const pos = geo.attributes.position.array;
      const _R = new V3(), _U = new V3(), _X = X_AXIS;
      for (let i = 0; i < rows; i++) {
        const u = i / (rows - 1);
        const p = curve.getPoint(u), t = curve.getTangent(u).normalize();
        _R.copy(_X).addScaledVector(t, -_X.dot(t));
        if (_R.lengthSq() < 1e-5) _R.set(0, 0, 1).addScaledVector(t, -t.z);
        _R.normalize();
        _U.crossVectors(t, _R).normalize();
        const rr = radiiFn(u);
        for (let j = 0; j < cols; j++) {
          const a = (j / rad) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const k = (i * cols + j) * 3;
          pos[k] = p.x + _R.x * rr[0] * ca + _U.x * rr[1] * sa;
          pos[k + 1] = p.y + _R.y * rr[0] * ca + _U.y * rr[1] * sa;
          pos[k + 2] = p.z + _R.z * rr[0] * ca + _U.z * rr[1] * sa;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.attributes.normal.needsUpdate = true;
    }
  }

  G.CONFIGS = { mother: ADULT, calf: CALF };
  G.Giraffe = Giraffe;
})();
