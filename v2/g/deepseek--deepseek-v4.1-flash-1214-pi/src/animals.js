/* ------------------------------------------------------------------
   animals.js — procedural giraffes: geometry, rigs, IK, choreography
   ------------------------------------------------------------------ */
'use strict';

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const ZAXIS = new THREE.Vector3(0, 0, 1);
const XAXIS = new THREE.Vector3(1, 0, 0);
const W1 = TAU / 20.0;

const TL = {
  loop: 20.0,
  mother: {
    walk1: [0.45, 4.55], walk2: [11.10, 18.90],
    splayL: [4.80, 5.25], splayR: [5.05, 5.50],
    retL: [9.95, 10.40], retR: [10.20, 10.65],
    lower: [5.15, 6.35], drink: [6.35, 9.25], lift: [9.25, 10.45],
    crouchIn: [4.95, 6.10], crouchOut: [9.45, 10.70],
    n1: 4, n2: 17, duty1: 0.66, duty2: 0.66
  },
  calf: {
    walk1: [0.75, 5.25], walk2: [11.35, 19.33],
    stumble: [14.15, 15.15], n1: 7, n2: 22, duty1: 0.64, duty2: 0.62
  }
};

/* ---------------- oval loop path (stadium) ---------------- */
const PATH = { x0: -11.6, z0: 0.2, xd: -6.8, R: 1.25, S1: 4.8 };
PATH.ARC = Math.PI * PATH.R;
PATH.L = 2 * PATH.S1 + 2 * PATH.ARC;
PATH.LAG = 3.2;
PATH.WAIT = 3.2;

const _pathOut = { x: 0, z: 0, tx: 1, tz: 0 };
function ovalPoint(s, out) {
  out = out || _pathOut;
  const L = PATH.L;
  s = ((s % L) + L) % L;
  const S1 = PATH.S1, A = PATH.ARC, R = PATH.R, z0 = PATH.z0, x0 = PATH.x0, xd = PATH.xd, zc = z0 + R;
  if (s < S1) {
    out.x = x0 + s; out.z = z0; out.tx = 1; out.tz = 0;
  } else if (s < S1 + A) {
    const th = -Math.PI / 2 + (s - S1) / R;
    out.x = xd + R * Math.cos(th); out.z = zc + R * Math.sin(th);
    out.tx = -Math.sin(th); out.tz = Math.cos(th);
  } else if (s < 2 * S1 + A) {
    const u = s - (S1 + A);
    out.x = xd - u; out.z = z0 + 2 * R; out.tx = -1; out.tz = 0;
  } else {
    const th = Math.PI / 2 + (s - (2 * S1 + A)) / R;
    out.x = x0 + R * Math.cos(th); out.z = zc + R * Math.sin(th);
    out.tx = -Math.sin(th); out.tz = Math.cos(th);
  }
  return out;
}

/* velocity profile with smooth start/stop ramps; returns distance fraction */
function travelFrac(u, a) {
  a = a === undefined ? 0.18 : a;
  u = clamp(u, 0, 1);
  const den = 1 - a;
  if (u < a) { const v = u / a; return a * (v * v * v - 0.5 * v * v * v * v) / den; }
  if (u > 1 - a) { const v = (1 - u) / a; return 1 - a * (v * v * v - 0.5 * v * v * v * v) / den; }
  return (a * 0.5 + (u - a)) / den;
}

function motherS(t) {
  const m = TL.mother;
  if (t <= m.walk1[0]) return 0;
  if (t < m.walk1[1]) return PATH.S1 * travelFrac((t - m.walk1[0]) / (m.walk1[1] - m.walk1[0]));
  if (t <= m.walk2[0]) return PATH.S1;
  if (t < m.walk2[1]) return PATH.S1 + (PATH.L - PATH.S1) * travelFrac((t - m.walk2[0]) / (m.walk2[1] - m.walk2[0]));
  return PATH.L;
}
function calfS(t) {
  const c = TL.calf, lag = PATH.LAG, wait = PATH.WAIT;
  const s0 = -lag, sA = PATH.S1 - wait, sB = PATH.L - lag;
  if (t <= c.walk1[0]) return s0;
  if (t < c.walk1[1]) return s0 + (sA - s0) * travelFrac((t - c.walk1[0]) / (c.walk1[1] - c.walk1[0]));
  if (t <= c.walk2[0]) return sA;
  if (t < c.walk2[1]) return sA + (sB - sA) * travelFrac((t - c.walk2[0]) / (c.walk2[1] - c.walk2[0]));
  return sB;
}

/* ---------------- configuration ---------------- */
const MOTHER_CFG = {
  isCalf: false, baseY: 2.28, stanceZ: 0.34, socketZ: 0.275, splayZ: 0.99,
  strideRef: 1.17, stepLift: 0.145, tailLen: 0.96, tailR0: 0.056, tailR1: 0.019, tailTuft: 0.068,
  neckRings: 26, neckSides: 14, neckBaseR: 0.335, neckTopR: 0.146, neckCtrl: 0.74,
  neckBase: new THREE.Vector3(0.82, 0.44, 0),
  restH: new THREE.Vector3(1.44, 2.46, 0),
  restDir: new THREE.Vector3(0.80, -0.60, 0).normalize(),
  neckBaseDir: new THREE.Vector3(0.34, 0.94, 0).normalize(),
  neckEndDir: new THREE.Vector3(0.44, 0.90, 0).normalize(),
  drinkDir: new THREE.Vector3(0.17, -0.975, 0.03).normalize(),
  drinkBaseDir: new THREE.Vector3(0.76, 0.65, 0).normalize(),
  drinkEndDir: new THREE.Vector3(0.06, -0.998, 0).normalize(),
  drinkTarget: { x: PATH.xd + 2.78, z: PATH.z0 + 0.10 },
  mouthLocal: new THREE.Vector3(0.668, -0.098, 0),
  maneH: 0.072, maneW: 0.027,
  torso: [
    [-1.18, 0.12, 0.16, 0.12], [-1.08, 0.10, 0.34, 0.28], [-0.82, 0.07, 0.44, 0.35],
    [-0.42, 0.02, 0.42, 0.385], [0.0, -0.02, 0.43, 0.40], [0.42, 0.05, 0.48, 0.38],
    [0.78, 0.12, 0.52, 0.35], [1.02, 0.06, 0.45, 0.29], [1.18, -0.02, 0.24, 0.18]
  ],
  torsoLen: 2.36, torsoCirc: 2.46,
  belly: { pos: [0.0, -0.365, 0], scale: [0.92, 0.105, 0.30] },
  chest: { pos: [1.04, -0.10, 0], r: 0.25, scale: [0.95, 1.1, 0.86] },
  rump: { pos: [-0.96, 0.11, 0], r: 0.33, scale: [0.88, 1.08, 0.94] },
  shoulders: { r: 0.205, x: 0.80, y: 0.10, z: 0.282, scale: [0.95, 1.38, 0.80] },
  haunches: { r: 0.275, x: -0.82, y: 0.06, z: 0.278, scale: [1.0, 1.30, 0.76] },
  legs: {
    LF: { isFront: true, side: -1, x: 0.80, socketY: 0.14, l1: 0.78, l2: 0.84, l3: 0.64, pastern: 0.13, hoofH: 0.11, hoofDepth: 0.158, hoofW: 0.058, hoofGap: 0.011, hoofX: 0.030, pasternR: 0.061, upperR: [[0, 0.195], [0.35, 0.152], [1, 0.108]], midR: [[0, 0.110], [0.5, 0.092], [1, 0.079]], cannonR: [[0, 0.076], [0.5, 0.063], [1, 0.057]] },
    RF: { isFront: true, side: 1, x: 0.80, socketY: 0.14, l1: 0.78, l2: 0.84, l3: 0.64, pastern: 0.13, hoofH: 0.11, hoofDepth: 0.158, hoofW: 0.058, hoofGap: 0.011, hoofX: 0.030, pasternR: 0.061, upperR: [[0, 0.195], [0.35, 0.152], [1, 0.108]], midR: [[0, 0.110], [0.5, 0.092], [1, 0.079]], cannonR: [[0, 0.076], [0.5, 0.063], [1, 0.057]] },
    LH: { isFront: false, side: -1, x: -0.80, socketY: 0.07, l1: 0.82, l2: 0.88, l3: 0.64, pastern: 0.13, hoofH: 0.11, hoofDepth: 0.158, hoofW: 0.058, hoofGap: 0.011, hoofX: 0.030, pasternR: 0.061, upperR: [[0, 0.225], [0.35, 0.175], [1, 0.122]], midR: [[0, 0.123], [0.5, 0.092], [1, 0.068]], cannonR: [[0, 0.070], [0.5, 0.060], [1, 0.055]] },
    RH: { isFront: false, side: 1, x: -0.80, socketY: 0.07, l1: 0.82, l2: 0.88, l3: 0.64, pastern: 0.13, hoofH: 0.11, hoofDepth: 0.158, hoofW: 0.058, hoofGap: 0.011, hoofX: 0.030, pasternR: 0.061, upperR: [[0, 0.225], [0.35, 0.175], [1, 0.122]], midR: [[0, 0.123], [0.5, 0.092], [1, 0.068]], cannonR: [[0, 0.070], [0.5, 0.060], [1, 0.055]] }
  },
  phase: { LH: 0.0, LF: 0.25, RH: 0.5, RF: 0.75 },
  head: {
    cranium: [[-0.12, 0.0, 0.075, 0.060], [-0.06, 0.015, 0.125, 0.095], [0.06, 0.025, 0.152, 0.108], [0.20, 0.02, 0.148, 0.106], [0.32, 0.0, 0.122, 0.094], [0.37, -0.015, 0.095, 0.082]],
    muzzle: [[0.30, -0.005, 0.115, 0.090], [0.42, -0.022, 0.108, 0.088], [0.55, -0.045, 0.090, 0.080], [0.65, -0.062, 0.074, 0.072], [0.69, -0.068, 0.055, 0.060]],
    jawPivot: [0.16, -0.075, 0], jaw: [[0.0, 0.0, 0.050, 0.070], [0.14, -0.015, 0.060, 0.078], [0.30, -0.030, 0.052, 0.066], [0.44, -0.036, 0.042, 0.052], [0.50, -0.030, 0.030, 0.040]],
    eye: { x: 0.195, y: 0.080, z: 0.104, r: 0.037 }, eyeRimR: 0.043,
    ear: { x: 0.0, y: 0.108, z: 0.100, len: 0.36, width: 0.205, thick: 0.022, cup: 0.05, tilt: 0.20, sweep: 0.20 },
    oss: { x: 0.045, y: 0.155, z: 0.058, h: 0.17, r0: 0.034, r1: 0.027, tuftR: 0.052, splay: 0.18, tiltBack: 0.22 },
    cheek: { x: 0.105, y: -0.055, z: 0.078, r: 0.070, scale: [1.15, 1.0, 0.72] },
    nose: { x: 0.675, y: -0.055, r: 0.062, scale: [0.50, 0.72, 0.95], nostrilX: 0.705, nostrilY: -0.040, nostrilZ: 0.040, nostrilR: 0.017 },
    lip: { x: 0.43, y: -0.024, r: 0.050, scale: [1.0, 0.55, 0.95] },
    foreheadTuft: { x: 0.05, y: 0.166, r: 0.034, scale: [0.9, 0.7, 1.5] },
    headCirc: 0.70, headLen: 0.82
  }
};

const CALF_CFG = {
  isCalf: true, baseY: 1.0, stanceZ: 0.22, socketZ: 0.17, splayZ: 0.6,
  strideRef: 0.68, stepLift: 0.115, tailLen: 0.56, tailR0: 0.034, tailR1: 0.014, tailTuft: 0.048,
  neckRings: 26, neckSides: 14, neckBaseR: 0.172, neckTopR: 0.088, neckCtrl: 0.33,
  neckBase: new THREE.Vector3(0.42, 0.24, 0),
  restH: new THREE.Vector3(0.78, 1.02, 0),
  restDir: new THREE.Vector3(0.80, -0.60, 0).normalize(),
  neckBaseDir: new THREE.Vector3(0.36, 0.93, 0).normalize(),
  neckEndDir: new THREE.Vector3(0.45, 0.89, 0).normalize(),
  drinkDir: new THREE.Vector3(0.17, -0.975, 0.03).normalize(),
  drinkBaseDir: new THREE.Vector3(0.76, 0.65, 0).normalize(),
  drinkEndDir: new THREE.Vector3(0.06, -0.998, 0).normalize(),
  drinkTarget: { x: 0, z: 0 },
  mouthLocal: new THREE.Vector3(0.566, -0.092, 0),
  maneH: 0.042, maneW: 0.016,
  torso: [
    [-0.64, 0.06, 0.075, 0.065], [-0.58, 0.05, 0.185, 0.165], [-0.42, 0.04, 0.245, 0.210],
    [-0.20, 0.0, 0.240, 0.225], [0.02, -0.02, 0.250, 0.230], [0.24, 0.02, 0.270, 0.220],
    [0.42, 0.06, 0.290, 0.200], [0.56, 0.03, 0.240, 0.160], [0.64, -0.02, 0.110, 0.090]
  ],
  torsoLen: 1.28, torsoCirc: 1.47,
  belly: { pos: [0.0, -0.195, 0], scale: [0.50, 0.068, 0.175] },
  chest: { pos: [0.55, -0.055, 0], r: 0.135, scale: [0.95, 1.08, 0.88] },
  rump: { pos: [-0.52, 0.045, 0], r: 0.182, scale: [0.88, 1.06, 0.95] },
  shoulders: { r: 0.112, x: 0.42, y: 0.055, z: 0.172, scale: [0.95, 1.35, 0.80] },
  haunches: { r: 0.155, x: -0.42, y: 0.035, z: 0.170, scale: [1.0, 1.30, 0.78] },
  legs: {
    LF: { isFront: true, side: -1, x: 0.42, socketY: 0.07, l1: 0.37, l2: 0.41, l3: 0.30, pastern: 0.075, hoofH: 0.07, hoofDepth: 0.108, hoofW: 0.040, hoofGap: 0.008, hoofX: 0.020, pasternR: 0.040, upperR: [[0, 0.102], [0.4, 0.080], [1, 0.060]], midR: [[0, 0.062], [0.5, 0.053], [1, 0.046]], cannonR: [[0, 0.044], [0.5, 0.038], [1, 0.035]] },
    RF: { isFront: true, side: 1, x: 0.42, socketY: 0.07, l1: 0.37, l2: 0.41, l3: 0.30, pastern: 0.075, hoofH: 0.07, hoofDepth: 0.108, hoofW: 0.040, hoofGap: 0.008, hoofX: 0.020, pasternR: 0.040, upperR: [[0, 0.102], [0.4, 0.080], [1, 0.060]], midR: [[0, 0.062], [0.5, 0.053], [1, 0.046]], cannonR: [[0, 0.044], [0.5, 0.038], [1, 0.035]] },
    LH: { isFront: false, side: -1, x: -0.42, socketY: 0.03, l1: 0.39, l2: 0.43, l3: 0.30, pastern: 0.075, hoofH: 0.07, hoofDepth: 0.108, hoofW: 0.040, hoofGap: 0.008, hoofX: 0.020, pasternR: 0.040, upperR: [[0, 0.118], [0.35, 0.094], [1, 0.066]], midR: [[0, 0.069], [0.5, 0.057], [1, 0.047]], cannonR: [[0, 0.041], [0.5, 0.037], [1, 0.034]] },
    RH: { isFront: false, side: 1, x: -0.42, socketY: 0.03, l1: 0.39, l2: 0.43, l3: 0.30, pastern: 0.075, hoofH: 0.07, hoofDepth: 0.108, hoofW: 0.040, hoofGap: 0.008, hoofX: 0.020, pasternR: 0.040, upperR: [[0, 0.118], [0.35, 0.094], [1, 0.066]], midR: [[0, 0.069], [0.5, 0.057], [1, 0.047]], cannonR: [[0, 0.041], [0.5, 0.037], [1, 0.034]] }
  },
  phase: { LH: 0.0, LF: 0.25, RH: 0.5, RF: 0.75 },
  head: {
    cranium: [[-0.11, 0.0, 0.070, 0.065], [-0.05, 0.015, 0.125, 0.105], [0.06, 0.025, 0.150, 0.122], [0.19, 0.022, 0.145, 0.120], [0.29, 0.005, 0.120, 0.108], [0.33, -0.008, 0.098, 0.095]],
    muzzle: [[0.27, -0.005, 0.112, 0.100], [0.37, -0.020, 0.104, 0.096], [0.47, -0.040, 0.090, 0.086], [0.55, -0.055, 0.076, 0.076], [0.59, -0.060, 0.060, 0.064]],
    jawPivot: [0.14, -0.070, 0], jaw: [[0.0, 0.0, 0.050, 0.076], [0.12, -0.012, 0.060, 0.084], [0.26, -0.025, 0.054, 0.072], [0.39, -0.032, 0.044, 0.058], [0.45, -0.026, 0.032, 0.044]],
    eye: { x: 0.185, y: 0.082, z: 0.118, r: 0.050 }, eyeRimR: 0.057,
    ear: { x: 0.0, y: 0.112, z: 0.112, len: 0.33, width: 0.22, thick: 0.022, cup: 0.055, tilt: 0.25, sweep: 0.17 },
    oss: { x: 0.045, y: 0.155, z: 0.060, h: 0.075, r0: 0.033, r1: 0.029, tuftR: 0.056, splay: 0.36, tiltBack: 0.18 },
    cheek: { x: 0.10, y: -0.055, z: 0.088, r: 0.070, scale: [1.10, 1.0, 0.75] },
    nose: { x: 0.585, y: -0.055, r: 0.058, scale: [0.50, 0.72, 0.95], nostrilX: 0.612, nostrilY: -0.040, nostrilZ: 0.040, nostrilR: 0.017 },
    lip: { x: 0.39, y: -0.022, r: 0.048, scale: [1.0, 0.55, 0.95] },
    foreheadTuft: { x: 0.05, y: 0.165, r: 0.042, scale: [0.9, 0.78, 1.5] },
    headCirc: 0.78, headLen: 0.70
  }
};

/* ---------------- materials ---------------- */
function makeGiraffeMaterials(kind) {
  const isCalf = kind === 'calf';
  const S = isCalf ? 0.9 : 1.0; // texture tile physical sizes
  const tile = {
    coat: isCalf ? 0.70 : 1.02,
    lower: isCalf ? 0.46 : 0.62,
    head: isCalf ? 0.46 : 0.58,
    muzzle: isCalf ? 0.34 : 0.42
  };
  const spec = isCalf ? {
    coat: { size: 512, cells: 5, seed: 31, base: '#e8caa0', colors: ['#9a4722', '#aa5629', '#833b1c', '#b56331', '#90401f'], gap: 0.165, gapVar: 0.06, warp: 0.52, grain: 0.07 },
    lower: { size: 512, cells: 6, seed: 37, base: '#e7d0ad', colors: ['#a9734f', '#97623f', '#b5835c'], gap: 0.225, gapVar: 0.06, warp: 0.35, grain: 0.06 },
    head: { size: 512, cells: 6, seed: 41, base: '#e8caa0', colors: ['#9d4b23', '#ad582b', '#883f1c'], gap: 0.17, gapVar: 0.055, warp: 0.42, grain: 0.065 },
    muzzle: { size: 512, cells: 8, seed: 43, base: '#eed9b9', colors: ['#c59d77', '#b98e68'], gap: 0.26, gapVar: 0.06, warp: 0.3, grain: 0.05 }
  } : {
    coat: { size: 512, cells: 5, seed: 3, base: '#d7ba90', colors: ['#6c321b', '#7b3c20', '#5d2a17', '#874424'], gap: 0.10, gapVar: 0.042, warp: 0.45, grain: 0.06 },
    lower: { size: 512, cells: 6, seed: 8, base: '#dcc39d', colors: ['#7d4d32', '#8d5c3c', '#6f432b'], gap: 0.185, gapVar: 0.055, warp: 0.35, grain: 0.055 },
    head: { size: 512, cells: 6, seed: 15, base: '#dcc197', colors: ['#6f351d', '#7d3f21', '#642d18'], gap: 0.125, gapVar: 0.042, warp: 0.4, grain: 0.055 },
    muzzle: { size: 512, cells: 8, seed: 21, base: '#e4cda9', colors: ['#b78d66', '#ad815a'], gap: 0.25, gapVar: 0.07, warp: 0.3, grain: 0.05 }
  };
  const tex = {};
  for (const k of Object.keys(spec)) tex[k] = makeCoatTexture(spec[k]);
  const mat = {
    coat: new THREE.MeshStandardMaterial({ map: tex.coat, roughness: 0.90, metalness: 0.0 }),
    lower: new THREE.MeshStandardMaterial({ map: tex.lower, roughness: 0.92, metalness: 0.0 }),
    head: new THREE.MeshStandardMaterial({ map: tex.head, roughness: 0.88, metalness: 0.0 }),
    muzzle: new THREE.MeshStandardMaterial({ map: tex.muzzle, roughness: 0.86, metalness: 0.0 }),
    belly: new THREE.MeshStandardMaterial({ map: tex.coat, color: 0xfff0dd, roughness: 0.93, metalness: 0.0 }),
    lip: new THREE.MeshStandardMaterial({ color: isCalf ? 0xc59c88 : 0xb98f7c, roughness: 0.8, metalness: 0.0 }),
    nose: new THREE.MeshStandardMaterial({ color: 0x35261f, roughness: 0.62, metalness: 0.0 }),
    nostril: new THREE.MeshStandardMaterial({ color: 0x120b09, roughness: 0.5, metalness: 0.0 }),
    eye: new THREE.MeshPhysicalMaterial({ color: 0x1b0d07, roughness: 0.07, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
    iris: new THREE.MeshStandardMaterial({ color: 0x4d2a15, roughness: 0.25, metalness: 0.0 }),
    eyeRim: new THREE.MeshStandardMaterial({ color: isCalf ? 0x3b2418 : 0x332017, roughness: 0.9 }),
    earInner: new THREE.MeshStandardMaterial({ color: isCalf ? 0xc08d7c : 0xb18270, roughness: 0.92, metalness: 0.0 }),
    mane: new THREE.MeshStandardMaterial({ color: isCalf ? 0x4a2a1a : 0x3a2418, roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide }),
    tuft: new THREE.MeshStandardMaterial({ color: isCalf ? 0x4b2a19 : 0x382217, roughness: 1.0, metalness: 0.0 }),
    hoof: new THREE.MeshStandardMaterial({ color: 0x2b2320, roughness: 0.72, metalness: 0.0 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x2a1814, roughness: 0.85, metalness: 0.0 })
  };
  return { tex, mat, tile };
}

/* ---------------- geometry helpers ---------------- */
function loftX(keys, sides, tile, circ, length, mat, offU, offV, subdiv) {
  const geo = buildTorsoGeometry(keys, sides, circ / tile, length / tile, offU, offV, subdiv || 3);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function spherePart(r, mat, tile, offU, offV, scale, ws, hs) {
  const uRep = (TAU * r) / tile, vRep = (Math.PI * r) / tile;
  return makeSphereMesh(r, mat, uRep, vRep, offU, offV, ws || 18, hs || 14, scale);
}
function ellipsoid(r, mat, sx, sy, sz, ws, hs) {
  const g = new THREE.SphereGeometry(r, ws || 18, hs || 14);
  const m = new THREE.Mesh(g, mat);
  m.scale.set(sx, sy, sz);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildHoofToeGeo(depth, width, height) {
  // lofted rounded toe, bottom at y=0, centered near origin, forward along +X
  const rings = [
    [0.0, 1.00, 1.00], [0.022 * height / 0.1, 1.05, 1.02], [0.45, 1.00, 0.98], [0.82, 0.88, 0.88], [1.0, 0.72, 0.74]
  ];
  const sides = 12, rs = sides + 1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < rings.length; i++) {
    const [t, kx, kz] = rings[i];
    const y = t * height;
    for (let j = 0; j < rs; j++) {
      const a = (j / sides) * TAU;
      pos.push(Math.cos(a) * depth * 0.5 * kx, y, Math.sin(a) * width * 0.5 * kz);
      uv.push(j / sides, t);
    }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = i * rs + j, b = (i + 1) * rs + j, c = i * rs + j + 1, d = (i + 1) * rs + j + 1;
    idx.push(a, c, b, c, d, b);
  }
  // bottom cap
  const bc = pos.length / 3; pos.push(0, 0, 0); uv.push(0.5, 0);
  const bb = pos.length / 3;
  for (let j = 0; j < rs; j++) { const a = (j / sides) * TAU; pos.push(Math.cos(a) * depth * 0.5, 0, Math.sin(a) * width * 0.5); uv.push(j / sides, 0); }
  for (let j = 0; j < sides; j++) idx.push(bc, bb + j, bb + j + 1);
  // top cap
  const tc = pos.length / 3; pos.push(0, height, 0); uv.push(0.5, 1);
  const tb = pos.length / 3;
  for (let j = 0; j < rs; j++) { const a = (j / sides) * TAU; pos.push(Math.cos(a) * depth * 0.36, height, Math.sin(a) * width * 0.37); uv.push(j / sides, 1); }
  for (let j = 0; j < sides; j++) idx.push(tc, tb + j + 1, tb + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  fixSeamNormals(geo, rings.length, rs);
  return geo;
}

function buildHoofGroup(leg, mats, tileLower) {
  const g = new THREE.Group();
  const toeGeo = buildHoofToeGeo(leg.hoofDepth, leg.hoofW, leg.hoofH);
  for (const s of [-1, 1]) {
    const toe = new THREE.Mesh(toeGeo, mats.hoof);
    toe.position.set(leg.hoofX, 0, s * (leg.hoofW * 0.5 + leg.hoofGap * 0.5));
    toe.castShadow = true; toe.receiveShadow = true;
    g.add(toe);
  }
  // coronet band + pastern (pale, small spots)
  const pts = [new THREE.Vector3(0, leg.hoofH * 0.82, 0), new THREE.Vector3(0, leg.hoofH * 0.92, 0), new THREE.Vector3(0, leg.hoofH + leg.pastern * 0.55, 0), new THREE.Vector3(0, leg.hoofH + leg.pastern, 0)];
  const rr = [leg.pasternR * 1.04, leg.pasternR * 1.02, leg.pasternR * 0.96, leg.pasternR * 0.93];
  const pGeo = buildTubeGeometry(pts, rr, 10, (TAU * leg.pasternR) / tileLower, leg.pastern / tileLower, 0.17, 0.43, { a0: XAXIS, caps: true });
  const pastern = new THREE.Mesh(pGeo, mats.lower);
  pastern.castShadow = true; pastern.receiveShadow = true;
  g.add(pastern);
  return g;
}

/* ---------------- build one giraffe ---------------- */
function createGiraffe(kind) {
  const isCalf = kind === 'calf';
  const cfg = isCalf ? CALF_CFG : MOTHER_CFG;
  const M = makeGiraffeMaterials(kind);
  const mats = M.mat, tile = M.tile;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.order = 'YXZ';
  root.add(body);

  // torso
  const torso = loftX(cfg.torso, 24, tile.coat, cfg.torsoCirc, cfg.torsoLen, mats.coat, 0.13, 0.27, 3);
  body.add(torso);
  const belly = ellipsoid(1, mats.belly, cfg.belly.scale[0], cfg.belly.scale[1], cfg.belly.scale[2], 22, 12);
  belly.position.set(cfg.belly.pos[0], cfg.belly.pos[1], cfg.belly.pos[2]);
  body.add(belly);
  const chest = spherePart(cfg.chest.r, mats.coat, tile.coat, 0.31, 0.57, cfg.chest.scale);
  chest.position.set(cfg.chest.pos[0], cfg.chest.pos[1], cfg.chest.pos[2]);
  body.add(chest);
  const rumpMesh = spherePart(cfg.rump.r, mats.coat, tile.coat, 0.73, 0.19, cfg.rump.scale);
  rumpMesh.position.set(cfg.rump.pos[0], cfg.rump.pos[1], cfg.rump.pos[2]);
  body.add(rumpMesh);
  for (const s of [-1, 1]) {
    const sh = spherePart(cfg.shoulders.r, mats.coat, tile.coat, 0.4 + 0.1 * s, 0.2, cfg.shoulders.scale);
    sh.position.set(cfg.shoulders.x, cfg.shoulders.y, s * cfg.shoulders.z);
    body.add(sh);
    const ha = spherePart(cfg.haunches.r, mats.coat, tile.coat, 0.6 + 0.1 * s, 0.4, cfg.haunches.scale);
    ha.position.set(cfg.haunches.x, cfg.haunches.y, s * cfg.haunches.z);
    body.add(ha);
  }

  // neck (dynamic tube)
  const neck = makeDynamicTube(cfg.neckRings, cfg.neckSides, (isCalf ? 0.90 : 1.72) / tile.coat, (isCalf ? 0.90 : 2.24) / tile.coat, 0.21, 0.39);
  const neckMesh = new THREE.Mesh(neck.geometry, mats.coat);
  neckMesh.castShadow = true; neckMesh.receiveShadow = true;
  neckMesh.frustumCulled = false;
  body.add(neckMesh);

  // mane ribbon (dynamic)
  const maneStations = cfg.neckRings;
  const maneGeo = new THREE.BufferGeometry();
  const manePos = new Float32Array(maneStations * 4 * 3);
  const maneIdx = [];
  for (let i = 0; i < maneStations - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    // left sheet, right sheet, top
    maneIdx.push(a, a + 2, b, a + 2, b + 2, b);
    maneIdx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
    maneIdx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
  }
  maneGeo.setAttribute('position', new THREE.BufferAttribute(manePos, 3));
  maneGeo.setIndex(maneIdx);
  const maneMesh = new THREE.Mesh(maneGeo, mats.mane);
  maneMesh.castShadow = true; maneMesh.frustumCulled = false;
  body.add(maneMesh);
  const maneNormals = new Float32Array(maneStations * 4 * 3);

  // head
  const H = cfg.head;
  const head = new THREE.Group();
  body.add(head);
  const cranium = loftX(H.cranium, 18, tile.head, H.headCirc, 0.5, mats.head, 0.23, 0.31, 3);
  head.add(cranium);
  const muzzle = loftX(H.muzzle, 16, tile.muzzle, 0.62, 0.40, mats.muzzle, 0.07, 0.11, 3);
  head.add(muzzle);
  for (const s of [-1, 1]) {
    const ch = spherePart(H.cheek.r, mats.head, tile.head, 0.15 + 0.1 * s, 0.55, H.cheek.scale);
    ch.position.set(H.cheek.x, H.cheek.y, s * H.cheek.z);
    head.add(ch);
  }
  // nose pad & nostrils
  const nose = ellipsoid(1, mats.nose, H.nose.r * H.nose.scale[0], H.nose.r * H.nose.scale[1], H.nose.r * H.nose.scale[2], 16, 12);
  nose.position.set(H.nose.x, H.nose.y, 0);
  head.add(nose);
  for (const s of [-1, 1]) {
    const n = ellipsoid(1, mats.nostril, H.nose.nostrilR * 0.55, H.nose.nostrilR, H.nose.nostrilR * 0.8, 10, 8);
    n.position.set(H.nose.nostrilX, H.nose.nostrilY, s * H.nose.nostrilZ);
    head.add(n);
  }
  // dark mouth interior
  const mouthIn = ellipsoid(1, mats.mouth, 0.060 * (isCalf ? 0.9 : 1.0), 0.016, 0.058 * (isCalf ? 1.0 : 1.0), 12, 8);
  mouthIn.position.set(isCalf ? 0.55 : 0.655, isCalf ? -0.090 : -0.100, 0);
  head.add(mouthIn);
  // lower jaw (animated)
  const jaw = new THREE.Group();
  jaw.position.set(H.jawPivot[0], H.jawPivot[1], H.jawPivot[2]);
  head.add(jaw);
  const jawMesh = loftX(H.jaw, 14, tile.muzzle, 0.46, 0.46, mats.muzzle, 0.19, 0.37, 2);
  jaw.add(jawMesh);
  const lip = ellipsoid(1, mats.lip, H.lip.r * H.lip.scale[0], H.lip.r * H.lip.scale[1], H.lip.r * H.lip.scale[2], 12, 8);
  lip.position.set(H.lip.x, H.lip.y, 0);
  jaw.add(lip);

  // eyes (blink by scaling the glossy eyeball)
  const eyes = [];
  for (const s of [-1, 1]) {
    const rim = ellipsoid(1, mats.eyeRim, H.eyeRimR * 0.95, H.eyeRimR * 0.9, H.eyeRimR * 0.55, 14, 10);
    rim.position.set(H.eye.x, H.eye.y, s * (H.eye.z - 0.012));
    head.add(rim);
    const lid = ellipsoid(1, mats.head, H.eyeRimR * 1.02, H.eyeRimR * 0.58, H.eyeRimR * 0.85, 12, 8);
    lid.position.set(H.eye.x - 0.003, H.eye.y + H.eyeRimR * 0.52, s * (H.eye.z - 0.006));
    head.add(lid);
    const eg = new THREE.Group();
    eg.position.set(H.eye.x, H.eye.y, s * H.eye.z);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(H.eye.r, 18, 14), mats.eye);
    ball.castShadow = false;
    eg.add(ball);
    // iris crescent / pupil side plate to give depth
    const iris = ellipsoid(1, mats.iris, H.eye.r * 0.72, H.eye.r * 0.72, H.eye.r * 0.22, 14, 10);
    iris.position.set(0.006, -0.002, s * H.eye.r * 0.83);
    eg.add(iris);
    const pupil = ellipsoid(1, mats.eye, H.eye.r * 0.42, H.eye.r * 0.52, H.eye.r * 0.16, 12, 10);
    pupil.position.set(0.010, -0.002, s * H.eye.r * 0.93);
    eg.add(pupil);
    head.add(eg);
    eyes.push(eg);
  }

  // ears
  const ears = [];
  const earGeo = buildEarGeometry(H.ear.len, H.ear.width, H.ear.thick, H.ear.cup);
  const earInnerGeo = buildEarGeometry(H.ear.len * 0.86, H.ear.width * 0.78, H.ear.thick * 0.5, H.ear.cup);
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(H.ear.x, H.ear.y, s * H.ear.z);
    const swing = new THREE.Group();
    swing.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    const outer = new THREE.Mesh(earGeo, mats.head);
    outer.castShadow = true; outer.receiveShadow = true;
    swing.add(outer);
    const inner = new THREE.Mesh(earInnerGeo, mats.earInner);
    inner.position.set(0.012, -0.016, 0);
    inner.castShadow = false;
    swing.add(inner);
    pivot.add(swing);
    head.add(pivot);
    const base = { x: -s * H.ear.tilt, y: -s * H.ear.sweep, z: 0 };
    pivot.rotation.set(base.x, base.y, base.z, 'YXZ');
    ears.push({ pivot, base, side: s });
  }

  // ossicones
  const oss = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(H.oss.x, H.oss.y, s * H.oss.z);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(H.oss.r1, H.oss.r0, H.oss.h, 10, 3), mats.head);
    stalk.position.y = H.oss.h * 0.5;
    stalk.castShadow = true; stalk.receiveShadow = true;
    g.add(stalk);
    const tuft = ellipsoid(1, mats.tuft, H.oss.tuftR, H.oss.tuftR * 1.25, H.oss.tuftR, 12, 10);
    tuft.position.y = H.oss.h + H.oss.tuftR * 0.55;
    g.add(tuft);
    const tuft2 = ellipsoid(1, mats.tuft, H.oss.tuftR * 0.62, H.oss.tuftR * 0.8, H.oss.tuftR * 0.62, 10, 8);
    tuft2.position.set(H.oss.tuftR * 0.35, H.oss.h + H.oss.tuftR * 1.35, -s * H.oss.tuftR * 0.3);
    g.add(tuft2);
    g.rotation.set(s * H.oss.splay, 0, -H.oss.tiltBack, 'YXZ');
    head.add(g);
    oss.push(g);
  }
  const ft = spherePart(H.foreheadTuft.r, mats.tuft, 0.4, 0, 0, H.foreheadTuft.scale, 10, 8);
  ft.position.set(H.foreheadTuft.x, H.foreheadTuft.y, 0);
  head.add(ft);

  // tail chain
  const tailRoot = new THREE.Group();
  tailRoot.position.set(isCalf ? -0.60 : -1.13, isCalf ? 0.11 : 0.20, 0);
  body.add(tailRoot);
  const tailSegs = [];
  const tailN = 5, tailSegLen = cfg.tailLen / tailN;
  let tparent = tailRoot;
  for (let i = 0; i < tailN; i++) {
    const seg = new THREE.Group();
    if (i > 0) seg.position.set(0, -tailSegLen, 0);
    const rTop = lerp(cfg.tailR0, cfg.tailR1, i / tailN);
    const rBot = lerp(cfg.tailR0, cfg.tailR1, (i + 1) / tailN);
    const geo = buildLimbGeometry(tailSegLen, [[0, rTop], [1, rBot]], 8, (TAU * (rTop + rBot) * 0.5) / tile.coat, tailSegLen / tile.coat, 0.3 + i * 0.07, 0.6, { caps: false });
    const mesh = new THREE.Mesh(geo, mats.coat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    seg.add(mesh);
    tparent.add(seg);
    tailSegs.push(seg);
    tparent = seg;
  }
  const tuftMesh = ellipsoid(1, mats.tuft, cfg.tailTuft * 0.72, cfg.tailTuft * 1.65, cfg.tailTuft * 0.72, 12, 10);
  tuftMesh.position.set(0, -tailSegLen - cfg.tailTuft * 0.9, 0);
  tparent.add(tuftMesh);
  const tuft2 = ellipsoid(1, mats.tuft, cfg.tailTuft * 0.45, cfg.tailTuft * 0.9, cfg.tailTuft * 0.45, 10, 8);
  tuft2.position.set(0.02, -tailSegLen - cfg.tailTuft * 2.35, 0.015);
  tparent.add(tuft2);

  // legs
  const legs = {};
  const DOWNV = DOWN;
  for (const name of ['LF', 'RF', 'LH', 'RH']) {
    const lc = cfg.legs[name];
    const leg = Object.assign({ name }, lc);
    leg.socketLocal = new THREE.Vector3(lc.x, lc.socketY, lc.side * cfg.socketZ);
    leg.stanceZ = cfg.stanceZ;
    leg.isLeft = lc.side < 0;
    leg.steps = [];
    const tileC = tile.coat, tileL = tile.lower;
    // upper
    const upGeo = buildLimbGeometry(lc.l1, lc.upperR, 12, (TAU * 0.14) / tileC, lc.l1 / tileC, 0.11 + (lc.side > 0 ? 0.43 : 0), 0.19);
    leg.upper = new THREE.Mesh(upGeo, mats.coat);
    // mid
    const midGeo = buildLimbGeometry(lc.l2, lc.midR, 11, (TAU * 0.095) / tileC, lc.l2 / tileC, 0.57 + (lc.side > 0 ? 0.31 : 0), 0.37);
    leg.mid = new THREE.Mesh(midGeo, mats.coat);
    // cannon (paler lower leg)
    const canGeo = buildLimbGeometry(lc.l3, lc.cannonR, 10, (TAU * 0.065) / tileL, lc.l3 / tileL, 0.23 + (lc.side > 0 ? 0.41 : 0), 0.53);
    leg.cannon = new THREE.Mesh(canGeo, mats.lower);
    for (const m of [leg.upper, leg.mid, leg.cannon]) { m.castShadow = true; m.receiveShadow = true; root.add(m); }
    // joints
    const elbowR = lc.isFront ? (isCalf ? 0.064 : 0.105) : (isCalf ? 0.074 : 0.118);
    const carpusR = lc.isFront ? (isCalf ? 0.054 : 0.094) : (isCalf ? 0.047 : 0.080);
    leg.elbow = spherePart(elbowR, mats.coat, tileC, 0.37, 0.47, [1.0, 1.08, 0.92], 14, 10);
    leg.carpus = spherePart(carpusR, mats.lower, tileL, 0.27, 0.61, lc.isFront ? [1.0, 1.12, 0.95] : [0.9, 1.35, 0.85], 14, 10);
    leg.fetlock = spherePart(lc.pasternR * 1.15, mats.lower, tileL, 0.63, 0.17, [1.0, 1.05, 0.95], 12, 9);
    root.add(leg.elbow); root.add(leg.carpus); root.add(leg.fetlock);
    if (!lc.isFront) {
      // point of hock
      leg.hockPoint = spherePart(isCalf ? 0.031 : 0.052, mats.lower, tileL, 0.51, 0.29, [1.25, 1.0, 0.75], 10, 8);
      root.add(leg.hockPoint);
    }
    // hoof + pastern group
    leg.hoofGroup = buildHoofGroup(lc, mats, tileL);
    root.add(leg.hoofGroup);
    legs[name] = leg;
  }

  const animal = {
    kind, isCalf, cfg, mats, tile, root, body, torso, belly, chest, neck, neckMesh, maneMesh, manePos, maneNormals, maneStations,
    head, jaw, eyes, ears, oss, tailRoot, tailSegs, tailSegLen, legs,
    stats: { clamped: 0, maxRatio: 0, minHoofY: 1e9, maxFootSlip: 0 }
  };
  buildSchedules(animal);
  return animal;
}

/* ---------------- foot planting schedules ---------------- */
function worldAtPose(animal, t, lx, lz) {
  const s = animal.isCalf ? calfS(t) : motherS(t);
  const p = ovalPoint(s);
  const yaw = Math.atan2(-p.tz, p.tx);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const x = p.x + lx * c + lz * sn;
  const z = p.z - lx * sn + lz * c;
  return { x, z, yaw, s };
}
function neutralFoot(animal, t, leg, lx, lz) {
  const w = worldAtPose(animal, t, lx, lz);
  return { x: w.x, y: terrainHeight(w.x, w.z), z: w.z, yaw: w.yaw };
}
function copyFoot(f) { return { x: f.x, y: f.y, z: f.z, yaw: f.yaw }; }

function buildSchedules(animal) {
  const cfg = animal.cfg, m = TL.mother, c = TL.calf;
  const legOrder = ['LF', 'RF', 'LH', 'RH'];
  // initial planted feet
  for (const name of legOrder) {
    const leg = animal.legs[name];
    leg.baseFoot = neutralFoot(animal, 0, leg, leg.x, leg.side * cfg.stanceZ);
    leg.steps.length = 0;
  }
  function push(leg, t0, t1, to, lift, tag, kind) {
    const last = leg.steps.length ? leg.steps[leg.steps.length - 1] : null;
    const from = last ? last.to : leg.baseFoot;
    if (last && t0 < last.t1 + 0.005) t0 = last.t1 + 0.005;
    if (t1 <= t0 + 0.015) t1 = t0 + 0.02;
    leg.steps.push({ t0, t1, from: copyFoot(from), to: copyFoot(to), lift, tag, kind: kind || 'walk' });
  }
  function addWalkSteps(leg, tA, tB, sA, sB, N, phase, duty, lift, tag) {
    const T = (tB - tA) / N, swing = (1 - duty) * T, stride = (sB - sA) / N, lead = 0.5 * stride * duty;
    for (let k = 0; k < N + 1; k++) {
      const t0 = tA + (k + phase) * T, t1 = t0 + swing;
      if (t0 >= tB - 0.08) break;
      if (t1 > tB - 0.27) break;
      const to = neutralFoot(animal, t1, leg, leg.x + lead, leg.side * cfg.stanceZ);
      push(leg, t0, t1, to, lift, tag, 'walk');
    }
    const last = leg.steps[leg.steps.length - 1];
    const lastLand = last ? last.t1 : tA;
    const t0f = Math.max(lastLand + 0.045, tB - 0.21);
    let t1f = t0f + Math.max(swing, 0.20);
    if (t1f > tB + 0.16) t1f = tB + 0.16;
    if (t1f <= t0f + 0.03) t1f = t0f + 0.04;
    const toFinal = neutralFoot(animal, tB, leg, leg.x, leg.side * cfg.stanceZ);
    push(leg, t0f, t1f, toFinal, lift * 0.52, tag, 'settle');
  }

  if (!animal.isCalf) {
    for (const name of legOrder) {
      const leg = animal.legs[name];
      addWalkSteps(leg, m.walk1[0], m.walk1[1], 0, PATH.S1, m.n1, cfg.phase[name], m.duty1, cfg.stepLift, 'walk1');
      if (leg.isFront) {
        // splay front legs wide for drinking
        const spT = leg.side < 0 ? m.splayL : m.splayR;
        const rtT = leg.side < 0 ? m.retL : m.retR;
        const splayTo = neutralFoot(animal, m.walk1[1], leg, leg.x + 0.13, leg.side * cfg.splayZ);
        push(leg, spT[0], spT[1], splayTo, cfg.stepLift * 0.82, 'splay', 'splay');
        const backTo = neutralFoot(animal, m.walk2[0], leg, leg.x, leg.side * cfg.stanceZ);
        push(leg, rtT[0], rtT[1], backTo, cfg.stepLift * 0.78, 'splay', 'return');
      }
      addWalkSteps(leg, m.walk2[0], m.walk2[1], PATH.S1, PATH.L, m.n2, cfg.phase[name], m.duty2, cfg.stepLift, 'walk2');
    }
  } else {
    for (const name of legOrder) {
      const leg = animal.legs[name];
      addWalkSteps(leg, c.walk1[0], c.walk1[1], -PATH.LAG, PATH.S1 - PATH.WAIT, c.n1, cfg.phase[name], c.duty1, cfg.stepLift, 'walk1');
      addWalkSteps(leg, c.walk2[0], c.walk2[1], PATH.S1 - PATH.WAIT, PATH.L - PATH.LAG, c.n2, cfg.phase[name], c.duty2, cfg.stepLift, 'walk2');
    }
    // custom trip + catch step for the right fore leg
    const rf = animal.legs.RF;
    const st = rf.steps;
    let firstIdx = -1;
    for (let i = 0; i < st.length; i++) {
      if (st[i].tag === 'walk2' && st[i].t0 >= 14.0) { firstIdx = i; break; }
    }
    if (firstIdx >= 0) {
      let count = 0;
      while (firstIdx + count < st.length && st[firstIdx + count].tag === 'walk2' && st[firstIdx + count].t0 < 15.05) count++;
      if (count > 0) {
        const prev = st[firstIdx - 1];
        const tripTo = neutralFoot(animal, 14.44, rf, rf.x + 0.045, rf.side * cfg.stanceZ);
        const catchTo = neutralFoot(animal, 14.92, rf, rf.x + 0.26, rf.side * (cfg.stanceZ + 0.025));
        const trip = { t0: 14.20, t1: 14.44, from: copyFoot(prev.to), to: copyFoot(tripTo), lift: 0.045, tag: 'stumble', kind: 'trip' };
        const catchStep = { t0: 14.62, t1: 14.92, from: copyFoot(tripTo), to: copyFoot(catchTo), lift: 0.175, tag: 'stumble', kind: 'catch' };
        st.splice(firstIdx, count, trip, catchStep);
        const after = st[firstIdx + 2];
        if (after) after.from = copyFoot(catchTo);
      }
    }
  }
}

function footAtTime(leg, t) {
  let cur = leg.baseFoot;
  for (let i = 0; i < leg.steps.length; i++) {
    const s = leg.steps[i];
    if (t >= s.t1) { cur = s.to; continue; }
    if (t >= s.t0) {
      const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
      const e = u * u * (3 - 2 * u);
      let dyaw = s.to.yaw - s.from.yaw;
      while (dyaw > Math.PI) dyaw -= TAU;
      while (dyaw < -Math.PI) dyaw += TAU;
      const sx = lerp(s.from.x, s.to.x, e);
      const sz = lerp(s.from.z, s.to.z, e);
      const sy = Math.max(lerp(s.from.y, s.to.y, e), terrainHeight(sx, sz));
      return {
        x: sx,
        y: sy + s.lift * Math.pow(Math.sin(Math.PI * u), 0.85),
        z: sz,
        yaw: s.from.yaw + dyaw * e,
        swing: Math.sin(Math.PI * u),
        u, step: s
      };
    }
    break;
  }
  return { x: cur.x, y: cur.y, z: cur.z, yaw: cur.yaw, swing: 0, u: 0, step: null };
}

/* ---------------- math helpers for pose ---------------- */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();

function quatFromHeadDir(dir, roll) {
  const f = _v1.copy(dir).normalize();
  const right = _v2.crossVectors(f, UP);
  if (right.lengthSq() < 1e-6) right.set(0, 0, 1);
  right.normalize();
  const up = _v3.crossVectors(right, f).normalize();
  const m = new THREE.Matrix4().makeBasis(f, up, right);
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  if (roll) q.multiply(_q1.setFromAxisAngle(XAXIS, roll));
  return q;
}
function gauss(t, c, w) { const d = (t - c) / w; return Math.exp(-d * d); }
function periodicPulse(t, c, w) { return gauss(t, c, w) + gauss(t, c + TL.loop, w) + gauss(t, c - TL.loop, w); }
function blinkAt(t, times) {
  let b = 0;
  for (let i = 0; i < times.length; i++) b = Math.max(b, periodicPulse(t, times[i], 0.055));
  return clamp(b * 1.25, 0, 1);
}

/* Convert a world point into body-local coordinates of an animal */
function worldToBodyLocal(animal, wx, wy, wz, out) {
  const root = animal.root;
  const yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = wx - root.position.x, dz = wz - root.position.z;
  out.set(dx * c - dz * s, wy - root.position.y, dx * s + dz * c);
  out.sub(animal.body.position);
  out.applyQuaternion(_q1.copy(animal.body.quaternion).invert());
  return out;
}
function worldToRootLocal(animal, wx, wy, wz, out) {
  const root = animal.root;
  const yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = wx - root.position.x, dz = wz - root.position.z;
  out.set(dx * c - dz * s, wy - root.position.y, dx * s + dz * c);
  return out;
}

/* ---------------- body / foot pose evaluation ---------------- */
function calfStumble(t) {
  const e = smoothstep(14.15, 14.34, t) * (1 - smoothstep(14.52, 15.05, t));
  const tt = t - 14.52;
  const osc = tt > 0 ? Math.exp(-tt * 3.1) * Math.sin(tt * 12.5) : 0;
  return { e, osc };
}

function computeBodyPose(animal, t) {
  const cfg = animal.cfg;
  const s = animal.isCalf ? calfS(t) : motherS(t);
  const p = ovalPoint(s);
  const yaw = Math.atan2(-p.tz, p.tx);
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const w = c0 => 0;
  // walk weight
  let wgt = 0;
  if (!animal.isCalf) {
    for (const iv of [TL.mother.walk1, TL.mother.walk2]) {
      wgt = Math.max(wgt, smoothstep(iv[0] - 0.06, iv[0] + 0.28, t) * (1 - smoothstep(iv[1] - 0.28, iv[1] + 0.06, t)));
    }
  } else {
    for (const iv of [TL.calf.walk1, TL.calf.walk2]) {
      wgt = Math.max(wgt, smoothstep(iv[0] - 0.06, iv[0] + 0.28, t) * (1 - smoothstep(iv[1] - 0.28, iv[1] + 0.06, t)));
    }
  }
  const gp = TAU * s / cfg.strideRef;
  const fx = cfg.legs.LF.x, hx = cfg.legs.LH.x, stz = cfg.stanceZ;
  const toW = (lx, lz) => [p.x + lx * c + lz * sn, p.z - lx * sn + lz * c];
  const P = [toW(fx, -stz), toW(fx, stz), toW(hx, -stz), toW(hx, stz)];
  const hts = P.map(q => terrainHeight(q[0], q[1]));
  const meanG = (hts[0] + hts[1] + hts[2] + hts[3]) * 0.25;
  const gFront = (hts[0] + hts[1]) * 0.5, gRear = (hts[2] + hts[3]) * 0.5;
  const gLeft = (hts[0] + hts[2]) * 0.5, gRight = (hts[1] + hts[3]) * 0.5;
  let pitch = Math.atan2(gFront - gRear, fx - hx) + wgt * 0.012 * Math.sin(2 * gp + 1.2);
  let roll = -Math.atan2(gRight - gLeft, 2 * stz) + wgt * (animal.isCalf ? 0.024 : 0.020) * Math.sin(gp + 0.4);
  let twist = 0, shiftX = 0, crouch = 0;
  const breathe = 0.006 * Math.sin(TAU * 3 * t / TL.loop + (animal.isCalf ? 1.1 : 0.2));
  let bob = wgt * (animal.isCalf ? 0.017 : 0.021) * Math.sin(2 * gp + 0.6);

  if (!animal.isCalf) {
    const bc = smoothstep(TL.mother.crouchIn[0], TL.mother.crouchIn[1], t) * (1 - smoothstep(TL.mother.crouchOut[0], TL.mother.crouchOut[1], t));
    crouch = 0.275 * bc;
    pitch += -0.078 * bc;
    shiftX = -0.05 * bc;
    roll += 0.012 * bc * Math.sin(t * 0.9);
  } else {
    const st = calfStumble(t);
    crouch = 0.15 * st.e + 0.022 * Math.abs(st.osc);
    pitch += -0.265 * st.e + 0.065 * st.osc;
    roll += 0.195 * st.e + 0.075 * st.osc;
    twist = 0.105 * st.e + 0.036 * st.osc;
    shiftX = 0.055 * st.e;
    bob *= 1 - 0.7 * st.e;
  }
  return { s, p, yaw, wgt, gp, meanG, pitch, roll, twist, shiftX, crouch, bob, breathe, baseY: cfg.baseY + meanG - crouch + bob + breathe };
}

/* Solve IK for one leg. Inputs/outputs in root-local space. */
function solveLegIK(animal, leg, socket, targetLocal, qFoot, out) {
  const up = _v1.set(0, 1, 0).applyQuaternion(qFoot);
  const fwd = _v2.set(1, 0, 0).applyQuaternion(qFoot);
  // fetlock target (top of pastern)
  const T = _v3.copy(targetLocal).addScaledVector(up, leg.hoofH + leg.pastern).addScaledVector(fwd, 0.012);
  // carpus / hock
  const J2 = _v4.copy(T).addScaledVector(up, leg.l3);
  const S = _v5.copy(socket);
  const dx = J2.x - S.x, dy = J2.y - S.y, dz = J2.z - S.z;
  let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const maxD = (leg.l1 + leg.l2) * 0.997;
  const ratio = d / (leg.l1 + leg.l2);
  let clamped = false;
  if (d > maxD) {
    const k = maxD / d; d = maxD; J2.set(S.x + dx * k, S.y + dy * k, S.z + dz * k); clamped = true;
  }
  const minD = Math.abs(leg.l1 - leg.l2) + 0.015;
  if (d < minD) { d = minD; }
  const ux = (J2.x - S.x) / d, uy = (J2.y - S.y) / d, uz = (J2.z - S.z) / d;
  const a = (leg.l1 * leg.l1 - leg.l2 * leg.l2 + d * d) / (2 * d);
  const h2 = leg.l1 * leg.l1 - a * a;
  const h = Math.sqrt(Math.max(0, h2));
  // pole: elbow back / stifle forward, pushed outward when the leg splays
  const poleX = leg.isFront ? -1.0 : 1.0;
  const poleZ = leg.side * 0.24 + (targetLocal.z - socket.z) * 1.25;
  let px = poleX, py = 0.10, pz = poleZ;
  const dot = px * ux + py * uy + pz * uz;
  px -= dot * ux; py -= dot * uy; pz -= dot * uz;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl; py /= pl; pz /= pl;
  out.S.copy(S);
  out.J1.set(S.x + ux * a + px * h, S.y + uy * a + py * h, S.z + uz * a + pz * h);
  out.J2.copy(J2);
  out.T.copy(T);
  out.clamped = clamped;
  out.ratio = ratio;
  return out;
}

function placeSegment(mesh, A, B) {
  mesh.position.copy(A);
  _v1.subVectors(B, A);
  const len = _v1.length();
  if (len > 1e-6) _v1.multiplyScalar(1 / len); else _v1.copy(DOWN);
  mesh.quaternion.setFromUnitVectors(DOWN, _v1);
}

/* ---------------- main animal update ---------------- */
const _ikOut = { S: new THREE.Vector3(), J1: new THREE.Vector3(), J2: new THREE.Vector3(), T: new THREE.Vector3(), clamped: false, ratio: 0 };
const _footLocal = new THREE.Vector3();
const _tmpN = new THREE.Vector3();

function updateGiraffe(animal, t) {
  const cfg = animal.cfg, root = animal.root, body = animal.body;
  const bp = computeBodyPose(animal, t);
  const yaw = bp.yaw, cy = Math.cos(yaw), sy = Math.sin(yaw);
  root.position.set(bp.p.x, 0, bp.p.z);
  root.rotation.set(0, yaw, 0);

  // ---- evaluate foot targets & foot orientations in root-local space ----
  const legOrder = ['LF', 'RF', 'LH', 'RH'];
  const inputs = {};
  for (const name of legOrder) {
    const leg = animal.legs[name];
    const f = footAtTime(leg, t);
    worldToRootLocal(animal, f.x, f.y, f.z, _footLocal);
    const target = _footLocal.clone();
    terrainNormal(f.x, f.z, _tmpN);
    // terrain normal into root-local
    const nLocal = new THREE.Vector3(_tmpN.x * cy - _tmpN.z * sy, _tmpN.y, _tmpN.x * sy + _tmpN.z * cy).normalize();
    const swing = f.swing || 0;
    const nBlend = new THREE.Vector3(0, 1, 0).lerp(nLocal, 1 - 0.85 * swing).normalize();
    const qTilt = new THREE.Quaternion().setFromUnitVectors(UP, nBlend);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, f.yaw - yaw);
    const toePitch = swing * (f.step && f.step.kind === 'trip' ? 0.12 : 0.24) + (f.step && f.step.kind === 'catch' ? 0.18 * swing : 0);
    const qToe = new THREE.Quaternion().setFromAxisAngle(ZAXIS, -toePitch);
    const qFoot = qTilt.multiply(qYaw).multiply(qToe);
    inputs[name] = { target, qFoot, foot: f };
  }

  // ---- body transform with reach guard ----
  let bodyY = bp.baseY;
  for (let iter = 0; iter < 5; iter++) {
    body.position.set(bp.shiftX, bodyY, 0);
    body.rotation.set(bp.roll, bp.twist, bp.pitch, 'YXZ');
    body.updateMatrix();
    let excess = 0;
    for (const name of legOrder) {
      const leg = animal.legs[name];
      const inp = inputs[name];
      _v1.copy(leg.socketLocal).applyMatrix4(body.matrix); // socket root-local
      const up = _v2.set(0, 1, 0).applyQuaternion(inp.qFoot);
      const T = _v3.copy(inp.target).addScaledVector(up, leg.hoofH + leg.pastern);
      const J2 = _v4.copy(T).addScaledVector(up, leg.l3);
      const d = J2.distanceTo(_v1);
      const maxD = (leg.l1 + leg.l2) * 0.985;
      if (d > maxD) excess = Math.max(excess, d - maxD);
    }
    if (excess > 0.0008) bodyY -= excess * 1.12 + 0.004; else break;
  }
  body.position.set(bp.shiftX, bodyY, 0);
  body.rotation.set(bp.roll, bp.twist, bp.pitch, 'YXZ');
  body.updateMatrix();

  // ---- neck + head ----
  const H = cfg.restH.clone();
  const restDir = cfg.restDir.clone();
  let d = 0, contact = 0, lookBack = 0;
  if (!animal.isCalf) {
    const m = TL.mother;
    d = smoothstep(m.lower[0], m.lower[1], t) * (1 - smoothstep(m.lift[0], m.lift[1], t));
    contact = smoothstep(m.drink[0] - 0.08, m.drink[0] + 0.10, t) * (1 - smoothstep(m.drink[1] - 0.06, m.drink[1] + 0.14, t));
    lookBack = smoothstep(10.02, 10.28, t) * (1 - smoothstep(10.72, 11.02, t));
    // idle sway (periodic over the 20 s loop)
    H.x += 0.020 * Math.sin(3 * W1 * t + 0.4) + 0.012 * Math.sin(5 * W1 * t + 0.2);
    H.y += 0.026 * Math.sin(2 * W1 * t + 0.7);
    H.z += 0.042 * Math.sin(2 * W1 * t + 1.4) + 0.016 * Math.sin(4 * W1 * t + 0.3);
    restDir.y += 0.024 * Math.sin(3 * W1 * t + 0.5) + 0.030 * lookBack;
    restDir.z += 0.050 * Math.sin(2 * W1 * t + 0.9) - 0.36 * lookBack;
    restDir.normalize();
  } else {
    const cur = pulse(t, 5.75, 10.95, 0.7);
    H.x += 0.030 * cur + 0.018 * Math.sin(3 * W1 * t + 1.1);
    H.y += -0.105 * cur + 0.020 * Math.sin(2 * W1 * t + 0.3);
    H.z += 0.030 * Math.sin(2 * W1 * t + 1.9);
    restDir.y += -0.13 * cur + 0.022 * Math.sin(3 * W1 * t + 1.2);
    restDir.z += 0.06 * cur + 0.040 * Math.sin(2 * W1 * t + 0.8);
    restDir.normalize();
    const st = calfStumble(t);
    H.x += 0.10 * st.e;
    H.y += -0.40 * st.e - 0.10 * st.osc;
    H.z += 0.085 * st.e + 0.11 * st.osc;
    restDir.x += 0.10 * st.e;
    restDir.y += -0.24 * st.e + 0.11 * st.osc;
    restDir.z += 0.09 * st.e + 0.10 * st.osc;
    restDir.normalize();
  }
  let qRest = quatFromHeadDir(restDir, 0);
  let qHead = qRest, Hfinal = H, drinkDir = null, qDrink = null;
  if (!animal.isCalf && d > 0.0001) {
    // mouth bobbing at the water surface while drinking
    const wob = contact;
    const tx = cfg.drinkTarget.x + wob * (0.022 * Math.sin(t * 2.1 + 0.3) + 0.010 * Math.sin(t * 4.7));
    const tz = cfg.drinkTarget.z + wob * (0.024 * Math.sin(t * 1.65 + 0.9));
    const ty = WATER_Y + 0.010 + wob * (0.010 * Math.sin(t * 3.1 + 0.2));
    const Mlocal = worldToBodyLocal(animal, tx, ty, tz, new THREE.Vector3());
    drinkDir = cfg.drinkDir.clone();
    drinkDir.x += 0.025 * Math.sin(t * 1.3 + 0.5) * wob;
    drinkDir.z += 0.035 * Math.sin(t * 1.1 + 0.2) * wob;
    drinkDir.normalize();
    qDrink = quatFromHeadDir(drinkDir, 0);
    const mouthOffset = cfg.mouthLocal.clone().applyQuaternion(qDrink);
    const Hdrink = Mlocal.clone().sub(mouthOffset);
    Hfinal = H.clone().lerp(Hdrink, d);
    Hfinal.x += 0.22 * Math.sin(Math.PI * d);
    qHead = qRest.clone().slerp(qDrink, d);
  } else {
    Hfinal = H;
  }

  // neck Bezier
  const P0 = cfg.neckBase;
  const baseDir = cfg.neckBaseDir.clone().lerp(cfg.drinkBaseDir, d).normalize();
  const endDir = cfg.neckEndDir.clone().lerp(cfg.drinkEndDir, d).normalize();
  const Lc = cfg.neckCtrl;
  const c1 = P0.clone().addScaledVector(baseDir, Lc);
  const c2 = Hfinal.clone().addScaledVector(endDir, -Lc);
  const pts = [], rA = [], rB = [];
  const NR = cfg.neckRings;
  for (let i = 0; i < NR; i++) {
    const u = i / (NR - 1), iu = 1 - u;
    const b0 = iu * iu * iu, b1 = 3 * iu * iu * u, b2 = 3 * iu * u * u, b3 = u * u * u;
    pts.push(new THREE.Vector3(
      P0.x * b0 + c1.x * b1 + c2.x * b2 + Hfinal.x * b3,
      P0.y * b0 + c1.y * b1 + c2.y * b2 + Hfinal.y * b3,
      P0.z * b0 + c1.z * b1 + c2.z * b2 + Hfinal.z * b3));
    const rr = lerp(cfg.neckBaseR, cfg.neckTopR, Math.pow(u, 0.86)) * (1 + 0.085 * Math.sin(Math.PI * u));
    rA.push(rr * 0.88); rB.push(rr * 1.04);
  }
  animal.neck.update(pts, rA, rB);

  // mane ribbon along dorsal side of neck
  {
    const pos = animal.manePos, NRr = animal.maneStations;
    const w = cfg.maneW;
    for (let i = 0; i < NRr; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(NRr - 1, i + 1)];
      _v1.subVectors(b, a).normalize();
      _v2.crossVectors(_v1, ZAXIS).normalize(); // ventral / B axis
      // dorsal direction is -B
      const u = i / (NRr - 1);
      const shape = smoothstep(0.06, 0.22, u) * (1 - smoothstep(0.86, 0.985, u));
      const hh = cfg.maneH * shape * (0.72 + 0.28 * Math.abs(Math.sin(i * 2.15 + 0.4)));
      const bx = p.x - _v2.x * rB[i] * 0.96, by = p.y - _v2.y * rB[i] * 0.96, bz = p.z - _v2.z * rB[i] * 0.96;
      const tx = bx - _v2.x * hh, ty = by - _v2.y * hh, tz = bz - _v2.z * hh;
      const o = i * 12;
      // left base, right base, left tip, right tip
      pos[o] = bx; pos[o + 1] = by; pos[o + 2] = bz - w;
      pos[o + 3] = bx; pos[o + 4] = by; pos[o + 5] = bz + w;
      pos[o + 6] = tx; pos[o + 7] = ty; pos[o + 8] = tz - w * 0.42;
      pos[o + 9] = tx; pos[o + 10] = ty; pos[o + 11] = tz + w * 0.42;
    }
    animal.maneMesh.geometry.attributes.position.needsUpdate = true;
    animal.maneMesh.geometry.computeVertexNormals();
    animal.maneMesh.geometry.computeBoundingSphere();
  }

  // head transform
  animal.head.position.copy(Hfinal);
  animal.head.quaternion.copy(qHead);

  // ---- tail ----
  {
    const sway = 0.22 * Math.sin(2 * W1 * t + (animal.isCalf ? 1.0 : 0.2)) + 0.05 * Math.sin(5 * W1 * t + 0.6);
    const walkSway = bp.wgt * 0.16 * Math.sin(bp.gp + 0.9);
    let extraLift = 0;
    if (animal.isCalf) { const st = calfStumble(t); extraLift = st.e; }
    animal.tailRoot.rotation.set(sway + walkSway, 0, (animal.isCalf ? -0.18 : -0.32) - extraLift * 0.85, 'YXZ');
    for (let i = 0; i < animal.tailSegs.length; i++) {
      const seg = animal.tailSegs[i];
      seg.rotation.x = (sway * 0.30 + walkSway * 0.25) * (0.6 + i * 0.22);
      seg.rotation.z = -0.10 + extraLift * 0.12 + (animal.isCalf ? -0.04 : 0.02) * i;
    }
  }

  // ---- head details: blink, ears, jaw ----
  const blinkTimes = animal.isCalf ? [2.2, 6.6, 9.0, 12.6, 17.2] : [2.9, 7.7, 11.6, 15.8, 18.4];
  const blink = blinkAt(t, blinkTimes);
  for (const eg of animal.eyes) eg.scale.y = Math.max(0.10, 1 - 0.92 * blink);

  let earTwitch = 0;
  if (!animal.isCalf) {
    earTwitch = 0.26 * (periodicPulse(t, 1.35, 0.10) + periodicPulse(t, 6.15, 0.11) + periodicPulse(t, 9.95, 0.10) + periodicPulse(t, 13.2, 0.12) + periodicPulse(t, 16.9, 0.10));
    earTwitch += 0.10 * periodicPulse(t, 6.9, 0.10) - 0.10 * periodicPulse(t, 8.4, 0.12);
  } else {
    earTwitch = 0.30 * (periodicPulse(t, 1.6, 0.10) + periodicPulse(t, 6.8, 0.12) + periodicPulse(t, 8.35, 0.10) + periodicPulse(t, 10.1, 0.11) + periodicPulse(t, 12.2, 0.10) + periodicPulse(t, 17.6, 0.10));
  }
  const stC = animal.isCalf ? calfStumble(t) : { e: 0, osc: 0 };
  for (const ear of animal.ears) {
    const s = ear.side;
    ear.pivot.rotation.x = ear.base.x - s * earTwitch * 0.9 + s * 0.50 * stC.e + s * 0.14 * stC.osc;
    ear.pivot.rotation.y = ear.base.y - s * earTwitch * 0.25;
    ear.pivot.rotation.z = -s * earTwitch * 0.15 + s * 0.16 * stC.e;
  }
  const chew = animal.isCalf ? 0.10 * Math.sin(TAU * 4 * t / TL.loop) : (contact * (0.55 + 0.45 * Math.sin(t * 10.5)) + 0.10 * Math.sin(TAU * 5 * t / TL.loop));
  animal.jaw.rotation.z = -0.022 - 0.058 * chew - 0.018 * contact;

  // ---- legs: IK ----
  for (const name of legOrder) {
    const leg = animal.legs[name];
    const inp = inputs[name];
    _v1.copy(leg.socketLocal).applyMatrix4(body.matrix); // root-local socket
    const socket = _v1.clone();
    solveLegIK(animal, leg, socket, inp.target, inp.qFoot, _ikOut);
    if (_ikOut.clamped) animal.stats.clamped++;
    animal.stats.maxRatio = Math.max(animal.stats.maxRatio, _ikOut.ratio);
    placeSegment(leg.upper, _ikOut.S, _ikOut.J1);
    placeSegment(leg.mid, _ikOut.J1, _ikOut.J2);
    placeSegment(leg.cannon, _ikOut.J2, _ikOut.T);
    leg.elbow.position.copy(_ikOut.J1);
    leg.carpus.position.copy(_ikOut.J2);
    leg.fetlock.position.copy(_ikOut.T);
    if (leg.hockPoint) {
      // bump behind/above the hock
      const up = _v2.set(0, 1, 0).applyQuaternion(inp.qFoot);
      leg.hockPoint.position.copy(_ikOut.J2).addScaledVector(up, -0.015);
      leg.hockPoint.position.x -= 0.045 * Math.cos(yaw) * 0 + 0.0;
      leg.hockPoint.position.addScaledVector(_v3.set(-1, 0, 0), 0.035);
    }
    leg.hoofGroup.position.copy(inp.target);
    leg.hoofGroup.quaternion.copy(inp.qFoot);
    leg.footWorld = inp.foot;
  }

  // ---- matrices and mouth world position ----
  root.updateMatrixWorld(true);
  const mouthWorld = animal.head.localToWorld(cfg.mouthLocal.clone());

  // drinking state for effects
  let contactAmt = 0;
  if (!animal.isCalf) {
    contactAmt = contact * smoothstep(0.93, 0.995, d);
  }
  return {
    mouthWorld,
    contact: contactAmt,
    drinkBlend: d,
    lookBack,
    stumble: stC,
    progress: bp.s,
    bodyY,
    targetHeadWorld: animal.isCalf ? null : new THREE.Vector3(cfg.drinkTarget.x, WATER_Y, cfg.drinkTarget.z)
  };
}
