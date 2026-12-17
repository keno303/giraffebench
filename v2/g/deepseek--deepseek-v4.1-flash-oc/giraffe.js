'use strict';
/* =====================================================================
   giraffe.js - procedural giraffe: skeleton, lofted body geometry,
   automatic skin weights, procedural coat pattern material.
   Adult and calf share the builder but use different proportion sets,
   so the calf is NOT a scaled copy of the adult.
   ===================================================================== */

/* ------------------------- bone hierarchy ---------------------------- */
const GIRAFFE_BONES = [
  ['root', null],
  ['pelvis', 'root'], ['spine', 'root'], ['chest', 'spine'],
  ['tail1', 'pelvis'], ['tail2', 'tail1'], ['tail3', 'tail2'],
  ['neck1', 'chest'], ['neck2', 'neck1'], ['neck3', 'neck2'], ['neck4', 'neck3'], ['head', 'neck4'],
  ['jaw', 'head'], ['earL', 'head'], ['earR', 'head'], ['ossiL', 'head'], ['ossiR', 'head'],
  ['shoulderL', 'chest'], ['elbowL', 'shoulderL'], ['carpusL', 'elbowL'], ['fetlockL', 'carpusL'], ['hoofL', 'fetlockL'],
  ['shoulderR', 'chest'], ['elbowR', 'shoulderR'], ['carpusR', 'elbowR'], ['fetlockR', 'carpusR'], ['hoofR', 'fetlockR'],
  ['hipL', 'pelvis'], ['stifleL', 'hipL'], ['hockL', 'stifleL'], ['hfL', 'hockL'], ['hhL', 'hfL'],
  ['hipR', 'pelvis'], ['stifleR', 'hipR'], ['hockR', 'stifleR'], ['hfR', 'hockR'], ['hhR', 'hfR']
];
const BONE_INDEX = {};
GIRAFFE_BONES.forEach((b, i) => { BONE_INDEX[b[0]] = i; });

/* ------------------------- proportion sets --------------------------- */
/* Units: metres. Forward is -Z, up is +Y, the animal's left is +X.
   Every value is an absolute rest position (y measured from the ground). */

function adultParams() {
  const P = {
    /* spine / body */
    root: [0, 2.48, 0.06], pelvis: [0, 2.46, 0.50], spine: [0, 2.52, -0.14], chest: [0, 2.52, -0.70],
    /* neck + head */
    neck1: [0, 2.86, -0.78], neck2: [0, 3.36, -0.92], neck3: [0, 3.84, -0.99], neck4: [0, 4.30, -0.99],
    head: [0, 4.72, -0.99],
    /* tail */
    tail1: [0, 2.70, 0.94], tail2: [0, 2.16, 1.06], tail3: [0, 1.62, 1.08],
    /* front legs */
    shoulderL: [0.335, 2.44, -0.66], elbowL: [0.325, 1.66, -0.78], carpusL: [0.315, 0.84, -0.44],
    fetlockL: [0.305, 0.20, -0.60], hoofL: [0.305, 0.00, -0.58],
    /* hind legs */
    hipL: [0.335, 2.32, 0.68], stifleL: [0.325, 1.56, 0.34], hockL: [0.315, 0.80, 0.82],
    hfL: [0.305, 0.20, 0.70], hhL: [0.305, 0.00, 0.66],
    /* head details */
    earL: [0.125, 4.88, -0.88], ossiL: [0.068, 4.80, -1.09], jaw: [0, 4.60, -1.22], jawTip: [0, 4.46, -1.58],
    muzzle: [0, 4.45, -1.665], occiput: [0, 4.72, -0.99]
  };
  mirror(P);
  /* shape descriptors */
  P.torso = [
    { p: [0, 2.44, 1.06], a: 0.185, bT: 0.20, bB: 0.22 },
    { p: [0, 2.46, 0.86], a: 0.345, bT: 0.34, bB: 0.36 },
    { p: [0, 2.475, 0.54], a: 0.415, bT: 0.395, bB: 0.45 },
    { p: [0, 2.495, 0.12], a: 0.415, bT: 0.435, bB: 0.525 },
    { p: [0, 2.515, -0.30], a: 0.412, bT: 0.505, bB: 0.545 },
    { p: [0, 2.535, -0.64], a: 0.392, bT: 0.585, bB: 0.500 },
    { p: [0, 2.545, -0.90], a: 0.320, bT: 0.545, bB: 0.420 },
    { p: [0, 2.560, -1.06], a: 0.225, bT: 0.415, bB: 0.310 }
  ];
  P.neck = [
    { p: [0, 2.88, -0.80], a: 0.255, bT: 0.315, bB: 0.275 },
    { p: [0, 3.10, -0.86], a: 0.222, bT: 0.282, bB: 0.242 },
    { p: [0, 3.38, -0.92], a: 0.201, bT: 0.258, bB: 0.216 },
    { p: [0, 3.64, -0.965], a: 0.187, bT: 0.242, bB: 0.200 },
    { p: [0, 3.88, -0.99], a: 0.176, bT: 0.230, bB: 0.189 },
    { p: [0, 4.12, -0.995], a: 0.166, bT: 0.218, bB: 0.178 },
    { p: [0, 4.34, -0.99], a: 0.155, bT: 0.203, bB: 0.168 },
    { p: [0, 4.56, -0.975], a: 0.137, bT: 0.176, bB: 0.150 },
    { p: [0, 4.70, -0.955], a: 0.119, bT: 0.147, bB: 0.130 }
  ];
  /* head profile: t along the skull axis, from the occiput to the muzzle tip */
  P.headAxis = [[0, 4.72, -0.99], [0, 4.45, -1.665]];
  P.headProf = [
    [0.00, 0.116, 0.138, 0.126],
    [0.16, 0.131, 0.166, 0.144],
    [0.30, 0.139, 0.181, 0.155],
    [0.46, 0.131, 0.166, 0.146],
    [0.62, 0.105, 0.127, 0.119],
    [0.78, 0.089, 0.103, 0.097],
    [0.90, 0.081, 0.092, 0.086],
    [1.00, 0.069, 0.077, 0.073]
  ];
  P.legRad = {  /* normalised radius along a front leg */
    upper: 0.205, elbow: 0.135, carpus: 0.098, cannon: 0.070, fetlock: 0.060, hoofR: 0.072
  };
  P.hindRad = {
    upper: 0.275, stifle: 0.155, hock: 0.098, cannon: 0.066, fetlock: 0.058, hoofR: 0.070
  };
  P.ear = { len: 0.295, w: 0.082, th: 0.017, up: 0.12, back: 0.72 };
  P.ossi = { len: 0.235, r0: 0.043, r1: 0.025, knob: 0.036 };
  P.tailR = [0.058, 0.045, 0.036, 0.030];
  P.eyeR = 0.037;
  P.patchScale = 0.335;
  P.patchSeed = 3.0;
  P.cream = new THREE.Vector3(0.735, 0.630, 0.430);
  P.pale = new THREE.Vector3(0.800, 0.720, 0.545);
  P.darkA = new THREE.Vector3(0.330, 0.108, 0.030);
  P.darkB = new THREE.Vector3(0.205, 0.052, 0.014);
  P.bodyH = 2.48;      /* root bone height above ground in the rest pose */
  P.scaleName = 'mother';
  return P;
}

function calfParams() {
  const P = {
    root: [0, 1.10, 0.02], pelvis: [0, 1.08, 0.22], spine: [0, 1.10, -0.10], chest: [0, 1.11, -0.33],
    neck1: [0, 1.28, -0.37], neck2: [0, 1.47, -0.44], neck3: [0, 1.66, -0.48], neck4: [0, 1.82, -0.475],
    head: [0, 1.955, -0.50],
    tail1: [0, 1.22, 0.42], tail2: [0, 1.06, 0.48], tail3: [0, 0.92, 0.50],
    shoulderL: [0.162, 1.13, -0.30], elbowL: [0.156, 0.80, -0.35], carpusL: [0.150, 0.42, -0.22],
    fetlockL: [0.144, 0.10, -0.28], hoofL: [0.144, 0.00, -0.27],
    hipL: [0.162, 1.06, 0.31], stifleL: [0.156, 0.71, 0.15], hockL: [0.150, 0.34, 0.37],
    hfL: [0.144, 0.09, 0.31], hhL: [0.144, 0.00, 0.29],
    earL: [0.074, 2.015, -0.425], ossiL: [0.040, 1.985, -0.55], jaw: [0, 1.865, -0.635], jawTip: [0, 1.775, -0.80],
    muzzle: [0, 1.767, -0.845], occiput: [0, 1.955, -0.50]
  };
  mirror(P);
  P.torso = [
    { p: [0, 1.075, 0.47], a: 0.090, bT: 0.100, bB: 0.110 },
    { p: [0, 1.085, 0.38], a: 0.152, bT: 0.152, bB: 0.168 },
    { p: [0, 1.095, 0.25], a: 0.182, bT: 0.172, bB: 0.216 },
    { p: [0, 1.105, 0.07], a: 0.181, bT: 0.188, bB: 0.248 },
    { p: [0, 1.115, -0.11], a: 0.179, bT: 0.209, bB: 0.258 },
    { p: [0, 1.120, -0.29], a: 0.168, bT: 0.240, bB: 0.234 },
    { p: [0, 1.120, -0.41], a: 0.134, bT: 0.222, bB: 0.190 },
    { p: [0, 1.120, -0.49], a: 0.094, bT: 0.174, bB: 0.139 }
  ];
  P.neck = [
    { p: [0, 1.29, -0.38], a: 0.108, bT: 0.128, bB: 0.112 },
    { p: [0, 1.385, -0.415], a: 0.094, bT: 0.118, bB: 0.099 },
    { p: [0, 1.475, -0.44], a: 0.086, bT: 0.110, bB: 0.089 },
    { p: [0, 1.565, -0.462], a: 0.080, bT: 0.104, bB: 0.083 },
    { p: [0, 1.655, -0.478], a: 0.075, bT: 0.100, bB: 0.078 },
    { p: [0, 1.745, -0.485], a: 0.071, bT: 0.094, bB: 0.072 },
    { p: [0, 1.825, -0.486], a: 0.067, bT: 0.088, bB: 0.067 },
    { p: [0, 1.895, -0.482], a: 0.060, bT: 0.078, bB: 0.059 },
    { p: [0, 1.945, -0.478], a: 0.052, bT: 0.064, bB: 0.050 }
  ];
  P.headAxis = [[0, 1.955, -0.50], [0, 1.767, -0.845]];
  P.headProf = [
    [0.00, 0.064, 0.075, 0.068],
    [0.16, 0.075, 0.092, 0.079],
    [0.30, 0.079, 0.101, 0.086],
    [0.46, 0.075, 0.093, 0.079],
    [0.62, 0.060, 0.072, 0.066],
    [0.78, 0.052, 0.059, 0.055],
    [0.90, 0.047, 0.054, 0.049],
    [1.00, 0.041, 0.046, 0.043]
  ];
  P.legRad = { upper: 0.088, elbow: 0.058, carpus: 0.044, cannon: 0.031, fetlock: 0.028, hoofR: 0.034 };
  P.hindRad = { upper: 0.122, stifle: 0.070, hock: 0.045, cannon: 0.030, fetlock: 0.027, hoofR: 0.033 };
  P.ear = { len: 0.165, w: 0.052, th: 0.012, up: 0.14, back: 0.66 };
  P.ossi = { len: 0.062, r0: 0.023, r1: 0.019, knob: 0.023 };
  P.tailR = [0.028, 0.022, 0.018, 0.015];
  P.eyeR = 0.020;
  P.patchScale = 0.155;
  P.patchSeed = 11.0;
  P.cream = new THREE.Vector3(0.760, 0.655, 0.455);
  P.pale = new THREE.Vector3(0.830, 0.755, 0.580);
  P.darkA = new THREE.Vector3(0.355, 0.125, 0.036);
  P.darkB = new THREE.Vector3(0.225, 0.062, 0.018);
  P.bodyH = 1.10;
  P.scaleName = 'calf';
  return P;
}
function mirror(P) {
  for (const k of Object.keys(P)) {
    if (k.endsWith('L') && Array.isArray(P[k])) {
      const r = k.slice(0, -1) + 'R';
      P[r] = [-P[k][0], P[k][1], P[k][2]];
    }
  }
}

/* ------------------------- geometry helpers -------------------------- */
function ringFrom(pos, a, bT, bB, w, opts) {
  const r = { p: pos, a: a, bTop: bT, bBot: bB, w: w };
  if (opts) for (const k of Object.keys(opts)) r[k] = opts[k];
  return r;
}
function coatDefault() { return [0.0, 0.0]; }

/* ------------------------- main builder ------------------------------ */
function buildGiraffeGeometry(P) {
  const mb = new MeshBuilder();
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const bone = (n) => BONE_INDEX[n];
  const chainBones = (names) => names.map(bone);
  const jp = (n) => V(P[n]);

  const MAT = { coat: 0, hoof: 1, eye: 2, hair: 3, dark: 4 };

  /* ---- coat paleness helper: pale lower legs + belly ---- */
  function legCoat(t) {  /* t = 0 top of leg .. 1 hoof */
    return [smoothstep(0.45, 0.85, t) * 0.85, 0];
  }
  function paleFromY(y, y0, y1) { return smoothstep(y0, y1, y); }
  function bellyCoat(x, y, z) { return [0, 0]; }

  /* =============== TORSO =============== */
  mb.setMaterial(MAT.coat);
  {
    const chain = [jp('pelvis'), jp('spine'), jp('chest')];
    const bones = chainBones(['pelvis', 'spine', 'chest']);
    const rings = P.torso.map((t, i) => {
      const w = chainWeights(V(t.p), chain, bones, 1.1);
      const belly = 0.30 + 0.30 * smoothstep(0.30, 0.55, t.bB);
      const coatFn = (idx, s) => {
        const sn = Math.sin(s * TAU);
        const p = belly * smoothstep(0.10, 0.80, -sn);
        return [p, 1.0 - 0.12 * smoothstep(0.2, 1.0, sn)];
      };
      return ringFrom(t.p, t.a, t.bT, t.bB, w, { coat: coatFn });
    });
    addTube(mb, rings, { segs: 26, refUp: new THREE.Vector3(0, 1, 0), superellipse: 0.88, uvScale: 0.14 });
  }

  /* =============== NECK =============== */
  {
    const chain = [jp('chest'), jp('neck1'), jp('neck2'), jp('neck3'), jp('neck4'), jp('head')];
    const bones = chainBones(['chest', 'neck1', 'neck2', 'neck3', 'neck4', 'head']);
    const rings = P.neck.map((n, i) => {
      const w = chainWeights(V(n.p), chain, bones, 1.05);
      const t = i / (P.neck.length - 1);
      return ringFrom(n.p, n.a, n.bT, n.bB, w, {
        coat: (idx, s) => {
          const sn = Math.sin(s * TAU);
          const pale = 0.30 * smoothstep(0.1, 1.0, -sn) * (1 - t);
          return [pale, 1.0 - 0.13 * smoothstep(0.0, 1.0, sn)];
        }
      });
    });
    addTube(mb, rings, { segs: 20, refUp: new THREE.Vector3(0, 0, -1), superellipse: 0.94, uvScale: 0.14, capStart: false, capEnd: false });
  }

  /* =============== HEAD =============== */
  const HEAD_A = V(P.headAxis[0]), HEAD_B = V(P.headAxis[1]);
  const HEAD_L = new THREE.Vector3().subVectors(HEAD_B, HEAD_A).length();
  const HEAD_DIR = new THREE.Vector3().subVectors(HEAD_B, HEAD_A).normalize();
  {
    const A = HEAD_A, B = HEAD_B, L = HEAD_L, dir = HEAD_DIR;
    const rings = P.headProf.map(h => {
      const p = A.clone().addScaledVector(dir, L * h[0]);
      return ringFrom([p.x, p.y, p.z], h[1], h[2], h[3], [[bone('head'), 1]], {
        coat: (i, s) => {
          const sn = Math.sin(s * TAU);
          const t = h[0];
          const pale = smoothstep(0.55, 0.95, t) * 0.9 + 0.35 * smoothstep(0.1, 1.0, -sn);
          return [clamp01(pale), 1.0];
        }
      });
    });
    addTube(mb, rings, { segs: 18, refUp: new THREE.Vector3(0, 1, 0), superellipse: 0.92, uvScale: 0.10, capStart: false });
    /* jaw / lower muzzle */
    const jw = [[bone('jaw'), 1]];
    const jawA = A.clone().addScaledVector(dir, L * 0.30).add(new THREE.Vector3(0, -0.055 * L * 1.4, 0));
    const jawB = A.clone().addScaledVector(dir, L * 1.02).add(new THREE.Vector3(0, -0.020 * L, 0));
    const jawRings = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const p = jawA.clone().lerp(jawB, t);
      const r = lerp(0.075, 0.045, t) * (L / 0.62);
      jawRings.push(ringFrom([p.x, p.y, p.z], r, r * 0.68, r * 0.62, jw, {}));
    }
    addTube(mb, jawRings, { segs: 12, refUp: new THREE.Vector3(0, 1, 0), uvScale: 0.10 });
  }

  /* =============== EARS / OSSICONES / EYES =============== */
  {
    const A = HEAD_A, B = HEAD_B, L = HEAD_L, dir = HEAD_DIR;
    for (const side of ['L', 'R']) {
      const sgn = side === 'L' ? 1 : -1;
      const base = V(P['ear' + side]);
      /* ear: flat leaf pointing out / back / up */
      const pts = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        const p = base.clone()
          .addScaledVector(new THREE.Vector3(sgn, 0, 0), P.ear.len * t * 0.92)
          .addScaledVector(new THREE.Vector3(0, 0, 1), P.ear.len * t * P.ear.back)
          .addScaledVector(new THREE.Vector3(0, 1, 0), P.ear.len * t * P.ear.up + P.ear.len * 0.14 * Math.sin(t * Math.PI));
        pts.push(p);
      }
      const rings = pts.map((p, i) => {
        const t = i / (pts.length - 1);
        const wdt = P.ear.w * (0.42 + 0.72 * Math.sin(Math.min(1, t * 1.05) * Math.PI) + 0.10);
        return ringFrom([p.x, p.y, p.z], wdt, P.ear.th * (1 - 0.4 * t), P.ear.th * (1 - 0.4 * t), [[bone('ear' + side), 1]], {
          coat: (idx, s) => [0.55 + 0.25 * Math.sin(s * TAU), 1.0]
        });
      });
      addTube(mb, rings, { segs: 10, refUp: new THREE.Vector3(0, 1, 0), uvScale: 0.07 });
      /* ossicone with knob */
      const o = V(P['ossi' + side]);
      const oRings = [];
      const n = 5;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = o.clone()
          .addScaledVector(new THREE.Vector3(0, 1, 0), P.ossi.len * t * 0.94)
          .addScaledVector(dir, P.ossi.len * t * 0.30);
        let r = lerp(P.ossi.r0, P.ossi.r1, t);
        if (t > 0.72) r = lerp(P.ossi.r1, P.ossi.knob, smoothstep(0.72, 0.92, t)) * (1 - 0.55 * smoothstep(0.9, 1.0, t));
        oRings.push(ringFrom([p.x, p.y, p.z], r, r, r, [[bone('ossi' + side), 1]], {}));
      }
      addTube(mb, oRings, { segs: 10, refUp: new THREE.Vector3(0, 0, -1), uvScale: 0.05 });
      /* eye */
      mb.setMaterial(MAT.eye);
      const headWide = A.clone().addScaledVector(dir, 0.30 * L);
      const eyePos = headWide.clone()
        .addScaledVector(new THREE.Vector3(sgn, 0, 0), P.headProf[2][1] * 0.94)
        .add(new THREE.Vector3(0, 0.012, 0));
      addBlob(mb, [eyePos.x, eyePos.y, eyePos.z], [P.eyeR * 0.75, P.eyeR, P.eyeR], [[bone('head'), 1]], [0, 0.5], 10, 8);
      /* dark muzzle tip */
      mb.setMaterial(MAT.dark);
      const mz = B.clone().addScaledVector(dir, -L * 0.09);
      addBlob(mb, [mz.x, mz.y, mz.z], [P.headProf[7][1] * 1.06, P.headProf[7][2] * 1.08, P.headProf[7][2] * 1.02], [[bone('head'), 1]], [1, 1], 12, 9);
      mb.setMaterial(MAT.coat);
    }
  }

  /* =============== MANE =============== */
  {
    mb.setMaterial(MAT.hair);
    const chain = [jp('chest'), jp('neck1'), jp('neck2'), jp('neck3'), jp('neck4'), jp('head')];
    const bones = chainBones(['chest', 'neck1', 'neck2', 'neck3', 'neck4', 'head']);
    const pts = [];
    const prof = [];
    /* start on the withers */
    const torsoTop = P.torso[5];
    pts.push(new THREE.Vector3(torsoTop.p[0], torsoTop.p[1] + torsoTop.bT * 0.96, torsoTop.p[2]));
    prof.push(0.052);
    P.neck.forEach((n, i) => {
      pts.push(new THREE.Vector3(n.p[0], n.p[1] + n.bT * 0.94, n.p[2]));
      prof.push(lerp(0.050, 0.026, i / (P.neck.length - 1)));
    });
    const rings = pts.map((p, i) => {
      const w = chainWeights(p, chain, bones, 1.1);
      const h = prof[Math.min(i, prof.length - 1)];
      return ringFrom([p.x, p.y, p.z], h, h * 0.30, h * 0.18, w, {
        coat: (idx, s) => [0.15, 0.85]
      });
    });
    addTube(mb, rings, { segs: 8, refUp: new THREE.Vector3(0, 0, -1), uvScale: 0.10 });
  }

  /* =============== TAIL =============== */
  {
    const chain = [jp('pelvis'), jp('tail1'), jp('tail2'), jp('tail3')];
    const bones = chainBones(['pelvis', 'tail1', 'tail2', 'tail3']);
    const pts = [jp('tail1'), jp('tail2'), jp('tail3')];
    const rings = [];
    const R = P.tailR;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const p = new THREE.Vector3();
      if (t < 0.5) p.copy(pts[0]).lerp(pts[1], t / 0.5);
      else p.copy(pts[1]).lerp(pts[2], (t - 0.5) / 0.5);
      const r = R[Math.min(2, Math.floor(t * 3))] * (1 - 0.25 * t);
      const w = chainWeights(p, chain, bones, 1.0);
      rings.push(ringFrom([p.x, p.y, p.z], r, r, r, w, {
        coat: (idx, s) => [0.25, 1.0]
      }));
    }
    mb.setMaterial(MAT.coat);
    addTube(mb, rings, { segs: 10, refUp: new THREE.Vector3(0, 0, -1), uvScale: 0.10 });
    /* tuft */
    mb.setMaterial(MAT.hair);
    const tip = pts[2].clone();
    const tuftLen = P.tailR[0] * 5.0;
    const tRings = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const p = tip.clone().add(new THREE.Vector3(0.012 * Math.sin(t * 3), -tuftLen * t, 0.02 * t));
      const r = lerp(R[2] * 0.9, R[3] * 1.5, smoothstep(0, 0.5, t)) * (1 - 0.7 * smoothstep(0.6, 1.0, t));
      tRings.push(ringFrom([p.x, p.y, p.z], r, r, r, [[bone('tail3'), 1]], {}));
    }
    addTube(mb, tRings, { segs: 8, refUp: new THREE.Vector3(0, 0, -1), uvScale: 0.08 });
  }

  /* =============== LEGS =============== */
  const legDefs = [
    { side: 'L', kind: 'front' }, { side: 'R', kind: 'front' },
    { side: 'L', kind: 'hind' }, { side: 'R', kind: 'hind' }
  ];
  for (const def of legDefs) {
    const s = def.side;
    const front = def.kind === 'front';
    const jn = front
      ? ['shoulder' + s, 'elbow' + s, 'carpus' + s, 'fetlock' + s, 'hoof' + s]
      : ['hip' + s, 'stifle' + s, 'hock' + s, 'hf' + s, 'hh' + s];
    const base = front ? 'chest' : 'pelvis';
    const chain = [jp(base), jp(jn[0]), jp(jn[1]), jp(jn[2]), jp(jn[3]), jp(jn[4])];
    const bones = chainBones([base, jn[0], jn[1], jn[2], jn[3], jn[4]]);
    const R = front ? P.legRad : P.hindRad;
    const A = jp(jn[0]), B1 = jp(jn[1]), C = jp(jn[2]), D = jp(jn[3]), E = jp(jn[4]);
    const jpts = [A, B1, C, D, E];
    const segLen = [];
    let total = 0;
    for (let i = 0; i < 4; i++) { const d = jpts[i].distanceTo(jpts[i + 1]); segLen.push(d); total += d; }
    const cum = [0];
    for (let i = 0; i < 4; i++) cum.push(cum[i] + segLen[i]);
    /* point at a fraction of the total leg arc length */
    function legPointAt(f) {
      const s = clamp01(f) * total;
      for (let i = 0; i < 4; i++) {
        if (s <= cum[i + 1] + 1e-9) {
          const t = (s - cum[i]) / Math.max(1e-9, segLen[i]);
          return jpts[i].clone().lerp(jpts[i + 1], t);
        }
      }
      return E.clone();
    }
    /* (arc fraction, radius) profile - joint fractions differ front vs hind */
    const jf = front ? [0, 0.312, 0.660, 0.921, 1.0] : [0, 0.327, 0.678, 0.921, 1.0];
    const prof = front ? [
      [0.00, R.upper], [0.14, lerp(R.upper, R.elbow, 0.55)], [0.31, R.elbow * 1.02],
      [0.48, lerp(R.elbow, R.carpus, 0.6)], [0.66, R.carpus * 1.06], [0.80, R.cannon * 1.10],
      [0.90, R.cannon * 0.94], [0.97, R.fetlock * 1.18], [1.00, R.fetlock]
    ] : [
      [0.00, R.upper], [0.15, lerp(R.upper, R.stifle * 1.3, 0.6)], [0.327, R.stifle * 1.30],
      [0.48, lerp(R.stifle, R.hock, 0.5)], [0.678, R.hock * 1.18], [0.81, R.cannon * 1.10],
      [0.90, R.cannon * 0.94], [0.97, R.fetlock * 1.18], [1.00, R.fetlock]
    ];
    const rings = [];
    for (let i = 0; i < prof.length; i++) {
      const t = prof[i][0];
      const p = legPointAt(t);
      const w = chainWeights(p, chain, bones, 1.0);
      const r = prof[i][1];
      const pale = smoothstep(0.42, 0.95, t) * 0.88;
      rings.push(ringFrom([p.x, p.y, p.z], r, r * 1.12, r * 0.94, w, {
        coat: (idx, s) => {
          const sn = Math.sin(s * TAU);
          return [clamp01(pale + 0.25 * smoothstep(0.2, 1.0, -sn) * smoothstep(0.3, 0.9, t)), 1.0 - 0.12 * Math.max(0, sn)];
        }
      }));
    }
    mb.setMaterial(MAT.coat);
    addTube(mb, rings, { segs: 14, refUp: new THREE.Vector3(0, 0, -1), superellipse: 0.96, uvScale: 0.11, capEnd: false });
    /* hoof */
    mb.setMaterial(MAT.hoof);
    const hRings = [];
    const hb = prof[prof.length - 1][1] * 1.04;
    const hts = [0, 0.35, 0.75, 1.0];
    const hr = [hb, hb * 1.14, hb * 1.24, hb * 1.16];
    for (let i = 0; i < hts.length; i++) {
      const p = D.clone().lerp(E, hts[i]);
      hRings.push(ringFrom([p.x, p.y, p.z], hr[i], hr[i] * 1.05, hr[i] * 0.92, [[bone(jn[4]), 1]], {
        coat: (idx, s) => [0.0, 0.75]
      }));
    }
    addTube(mb, hRings, { segs: 12, refUp: new THREE.Vector3(0, 0, -1), uvScale: 0.08, capEnd: true });
  }

  /* =============== JOINT MASSES (hide seams) =============== */
  {
    mb.setMaterial(MAT.coat);
    const wBody = (n) => [[bone(n), 1]];
    for (const s of ['L', 'R']) {
      const sgn = s === 'L' ? 1 : -1;
      /* scapula / shoulder mass */
      const sh = jp('shoulder' + s);
      addBlob(mb, [sh.x - sgn * 0.03, sh.y + 0.10, sh.z - 0.02],
        [P.legRad.upper * 1.16, P.legRad.upper * 1.55, P.legRad.upper * 1.30], wBody('chest'), [0.02, 0.95], 14, 10);
      /* haunch */
      const hp = jp('hip' + s);
      addBlob(mb, [hp.x - sgn * 0.05, hp.y - 0.02, hp.z + 0.02],
        [P.hindRad.upper * 1.10, P.hindRad.upper * 1.30, P.hindRad.upper * 1.32], wBody('pelvis'), [0.05, 0.9], 14, 10);
      /* knee / carpus */
      const cp = jp('carpus' + s);
      addBlob(mb, [cp.x, cp.y, cp.z], [P.legRad.carpus * 1.16, P.legRad.carpus * 1.20, P.legRad.carpus * 1.10], wBody('carpus' + s), [0.5, 1], 10, 8);
      const hk = jp('hock' + s);
      addBlob(mb, [hk.x, hk.y, hk.z], [P.hindRad.hock * 1.25, P.hindRad.hock * 1.30, P.hindRad.hock * 1.25], wBody('hock' + s), [0.45, 1], 10, 8);
    }
  }

  const geom = mb.finish();
  attachRestAttribute(geom);
  return geom;
}

/* ------------------------- skeleton ---------------------------------- */
function buildGiraffeSkeleton(P) {
  const bones = [];
  const byName = {};
  GIRAFFE_BONES.forEach((b, i) => {
    const bone = new THREE.Bone();
    bone.name = b[0];
    bones.push(bone);
    byName[b[0]] = bone;
  });
  GIRAFFE_BONES.forEach((b, i) => {
    const [name, parent] = b;
    const p = P[name];
    if (parent === null) {
      bones[i].position.set(p[0], p[1], p[2]);
    } else {
      const pp = P[parent];
      bones[i].position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      byName[parent].add(bones[i]);
    }
    bones[i].quaternion.identity();
  });
  return { bones, byName };
}

/* ------------------------- coat material ----------------------------- */
const COAT_GLSL = `
vec3 gHash33(vec3 p){
  p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6)));
  return fract(sin(p)*43758.5453123);
}
float gVoro(vec3 p, out vec3 cid){
  vec3 ip = floor(p), fp = p - ip;
  float f1 = 9.0, f2 = 9.0;
  vec3 id = vec3(0.0);
  for (int i=-1;i<=1;i++){
    for (int j=-1;j<=1;j++){
      for (int k=-1;k<=1;k++){
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 o = gHash33(ip + g + 0.5);
        vec3 d = g + o - fp;
        float dd = dot(d,d);
        if (dd < f1) { f2 = f1; f1 = dd; id = ip + g; }
        else if (dd < f2) { f2 = dd; }
      }
    }
  }
  cid = id;
  return sqrt(f2) - sqrt(f1);
}
`;
function makeCoatMaterial(P, shared) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.92, metalness: 0.0, map: shared.fur
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPatchScale = { value: P.patchScale };
    shader.uniforms.uSeed = { value: P.patchSeed };
    shader.uniforms.uCream = { value: P.cream.clone() };
    shader.uniforms.uPale = { value: P.pale.clone() };
    shader.uniforms.uDarkA = { value: P.darkA.clone() };
    shader.uniforms.uDarkB = { value: P.darkB.clone() };
    shader.uniforms.uFadeY0 = { value: P.bodyH * 0.28 };
    shader.uniforms.uFadeY1 = { value: P.bodyH * 0.52 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRest;\nattribute vec2 aCoat;\nvarying vec3 vRest;\nvarying vec2 vCoat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest;\nvCoat = aCoat;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec2 vCoat;\nuniform float uPatchScale;\nuniform float uSeed;\nuniform vec3 uCream;\nuniform vec3 uPale;\nuniform vec3 uDarkA;\nuniform vec3 uDarkB;\nuniform float uFadeY0;\nuniform float uFadeY1;\n' + COAT_GLSL)
      .replace('#include <map_fragment>', `
        float grain = 1.0;
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          grain = sampledDiffuseColor.r;
        #endif
        vec3 pw = vRest / uPatchScale + vec3(uSeed);
        vec3 cid;
        float edge = gVoro(pw, cid);
        vec3 rnd = gHash33(cid + 31.7);
        float isPatch = 1.0;
        float lineW = 0.105 + 0.105 * rnd.y;
        float patchAmt = isPatch * smoothstep(lineW * 0.5, lineW * 1.55, edge);
        float hf = smoothstep(uFadeY0, uFadeY1, vRest.y);
        patchAmt *= mix(0.62, 1.0, hf);
        vec3 dark = mix(uDarkA, uDarkB, rnd.z);
        vec3 col = mix(uCream, dark, patchAmt);
        col = mix(col, uPale, clamp(vCoat.x, 0.0, 1.0));
        col *= (grain * 0.34 + 0.66);
        col *= vCoat.y;
        diffuseColor.rgb *= col;
      `);
  };
  return mat;
}

/* ------------------------- giraffe object ---------------------------- */
class Giraffe {
  constructor(P, shared) {
    this.P = P;
    const sk = buildGiraffeSkeleton(P);
    this.bones = sk.bones;
    this.byName = sk.byName;
    const geom = buildGiraffeGeometry(P);
    const mats = [
      makeCoatMaterial(P, shared),
      new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.42, metalness: 0.02 }),
      new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 0.12, metalness: 0.05 }),
      new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.95, metalness: 0.0 }),
      new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.55, metalness: 0.0 })
    ];
    this.mesh = new THREE.SkinnedMesh(geom, mats);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.add(this.bones[0]);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.group = new THREE.Group();
    this.group.add(this.mesh);

    /* IK chain definitions (joint offsets + local quaternions live here) */
    const V = (n) => new THREE.Vector3(P[n][0], P[n][1], P[n][2]);
    this.chains = {};
    const legChains = [
      ['F_L', 'chest', ['shoulderL', 'elbowL', 'carpusL', 'fetlockL'], 'hoofL'],
      ['F_R', 'chest', ['shoulderR', 'elbowR', 'carpusR', 'fetlockR'], 'hoofR'],
      ['B_L', 'pelvis', ['hipL', 'stifleL', 'hockL', 'hfL'], 'hhL'],
      ['B_R', 'pelvis', ['hipR', 'stifleR', 'hockR', 'hfR'], 'hhR']
    ];
    this.legs = {};
    for (const [key, base, jn, hoof] of legChains) {
      const bones = [base].concat(jn);
      const offsets = [];
      for (let i = 0; i < jn.length; i++) {
        offsets.push(new THREE.Vector3().subVectors(V(jn[i]), V(bones[i])));
      }
      const tipOffset = new THREE.Vector3().subVectors(V(hoof), V(jn[jn.length - 1]));
      this.legs[key] = {
        base: base, joints: jn, hoof: hoof, offsets: offsets, tipOffset: tipOffset,
        quats: jn.map(() => new THREE.Quaternion()),
        baseBone: this.byName[base]
      };
    }
    /* neck chain (chest -> ... -> head), tip = muzzle */
    {
      const bones = ['chest', 'neck1', 'neck2', 'neck3', 'neck4', 'head'];
      const offsets = [];
      for (let i = 1; i < bones.length; i++) offsets.push(new THREE.Vector3().subVectors(V(bones[i]), V(bones[i - 1])));
      const tipOffset = new THREE.Vector3().subVectors(V('muzzle'), V('head'));
      this.neck = {
        base: 'chest', joints: bones.slice(1), offsets: offsets, tipOffset: tipOffset,
        quats: bones.slice(1).map(() => new THREE.Quaternion()),
        baseBone: this.byName['chest']
      };
    }
    this.rest = {};
    for (const n of Object.keys(this.byName)) this.rest[n] = this.byName[n].quaternion.clone();
  }
  setRot(name, x, y, z) {
    this.byName[name].quaternion.setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
  }
  applyQuats(names, quats) {
    for (let i = 0; i < names.length; i++) this.byName[names[i]].quaternion.copy(quats[i]);
  }
  /* solve one leg's IK given a world-space contact point */
  solveLeg(key, worldTarget, iters) {
    const L = this.legs[key];
    const b = L.baseBone;
    _invBase.copy(b.matrixWorld).invert();
    _tmpV.copy(worldTarget).applyMatrix4(_invBase);
    solveCCD(L.offsets, L.quats, L.tipOffset, _tmpV, { iters: iters || 8, twistFree: true });
    this.applyQuats(L.joints, L.quats);
  }
  /* solve the neck so the muzzle reaches a world point */
  solveNeck(worldTarget, iters) {
    const N = this.neck;
    _invBase.copy(N.baseBone.matrixWorld).invert();
    _tmpV.copy(worldTarget).applyMatrix4(_invBase);
    solveCCD(N.offsets, N.quats, N.tipOffset, _tmpV, { iters: iters || 10, twistFree: false });
    this.applyQuats(N.joints, N.quats);
  }
  resetChain(key) {
    const L = this.legs[key];
    for (const q of L.quats) q.identity();
    this.applyQuats(L.joints, L.quats);
  }
  muzzleWorld(out) {
    out = out || new THREE.Vector3();
    out.copy(this.neck.tipOffset);
    return this.byName['head'].localToWorld(out);
  }
  hoofWorld(key, out) {
    const L = this.legs[key];
    return this.byName[L.hoof].getWorldPosition(out || new THREE.Vector3());
  }
}
const _invBase = new THREE.Matrix4();
const _tmpV = new THREE.Vector3();
