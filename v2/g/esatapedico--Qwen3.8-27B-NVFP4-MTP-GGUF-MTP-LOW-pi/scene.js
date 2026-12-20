/* Giraffe waterhole scene — all geometry, textures and animation generated in code.
 * Open index.html directly (no server, no assets). Three.js UMD from three.min.js.
 */
(function () {
'use strict';
const T = (typeof THREE !== 'undefined') ? THREE : require('./three.min.js');

/* ================= utils ================= */
const clamp = (x, a, b) => x < a ? a : (x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = x => x - Math.floor(x);
function lerpAngle(a, b, t) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function mulberry(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/* ================= terrain ================= */
function groundH(x, z) {
  const r = Math.hypot(x, z);
  let h = 0.42 * Math.sin(0.16 * x + 0.8) * Math.cos(0.13 * z - 0.5)
        + 0.34 * Math.sin(0.21 * z + 1.2) * Math.cos(0.11 * x)
        + 0.22 * Math.sin(0.33 * x - 0.4) * Math.sin(0.29 * z + 0.9);
  h *= sstep(6.0, 10.0, r);                // keep the waterhole area flatter
  h -= 0.10 * Math.max(0, 1 - r / 28);     // gentle bowl
  const b = sstep(3.7, 2.45, r);           // waterhole basin
  const bb = b * b * (3 - 2 * b);
  h = h + (-0.75 - h) * bb;
  return h;
}
const WATER_Y = -0.4;
const WATER_R = 2.9;

/* ================= closed walking circuit around the waterhole ================= */
const ctrl = [
  [7.5, -2.5], [4.2, -3.4], [2.9, -3.1], [-1.8, -4.6], [-5.8, -3.4],
  [-6.8, 1.2], [-4.2, 4.9], [0.8, 6.2], [5.4, 4.2]
];
let PATH = null;
function buildPath() {
  const pts3 = ctrl.map(p => new T.Vector3(p[0], 0, p[1]));
  const curve = new T.CatmullRomCurve3(pts3, true, 'catmullrom', 0.5);
  const raw = curve.getPoints(1400);
  for (const p of raw) p.y = groundH(p.x, p.z);
  const N = raw.length - 1;
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) cum[i + 1] = cum[i] + raw[i].distanceTo(raw[i + 1]);
  const L = cum[N];
  const M = 2000;
  const pts = new Array(M), cum2 = new Float64Array(M + 1);
  let ri = 0;
  for (let i = 0; i < M; i++) {
    const s = L * i / M;
    while (ri < N - 1 && cum[ri + 1] < s) ri++;
    const segLen = (cum[ri + 1] - cum[ri]) || 1e-6;
    const f = (s - cum[ri]) / segLen;
    pts[i] = new T.Vector3().lerpVectors(raw[ri], raw[ri + 1], f);
    cum2[i] = s;
  }
  cum2[M] = L;
  const wrap = i => ((i % M) + M) % M;
  function idxOfS(s) {
    s = ((s % L) + L) % L;
    let i = Math.min(M - 1, Math.floor(s / L * M));
    while (i > 0 && cum2[i] > s) i--;
    while (i < M - 1 && cum2[i + 1] <= s) i++;
    return i;
  }
  function posAt(s) {
    s = ((s % L) + L) % L;
    const i = idxOfS(s);
    const a = pts[i], b = pts[wrap(i + 1)];
    const f = (s - cum2[i]) / (cum2[i + 1] - cum2[i]);
    return a.clone().lerp(b, clamp(f, 0, 1));
  }
  function tanAt(s) {
    s = ((s % L) + L) % L;
    const i = idxOfS(s);
    const v = new T.Vector3().subVectors(pts[wrap(i + 1)], pts[i]);
    v.y = 0;
    if (v.lengthSq() < 1e-9) v.set(1, 0, 0);
    return v.normalize();
  }
  PATH = { pts, cum2, L, posAt, tanAt };
  let best = 0, bestR = 1e9;
  for (let i = 0; i < M; i++) {
    const r = Math.hypot(pts[i].x, pts[i].z);
    if (r < bestR) { bestR = r; best = i; }
  }
  PATH.sDrink = cum2[best];
  PATH.pDrink = pts[best].clone();
  PATH.rDrink = bestR;
  return PATH;
}
function w2lXZ(rx, rz, yaw, wx, wz) {
  const dx = wx - rx, dz = wz - rz;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  return { x: dx * cy - dz * sy, z: dx * sy + dz * cy };
}

/* ================= schedules (periodic in LOOP) ================= */
const LOOP = 19.5;
const CALF_DELAY = 1.5;    // calf follows 1.5 s behind the mother
const CALF_SIDE = 1.7;     // lateral offset of the calf (right of mother's path)
const DRINK_T0 = 4.0, DRINK_T1 = 5.3, LIFT_T0 = 10.7, LIFT_T1 = 12.0;
const STUM_T0 = 5.05, STUM_T1 = 6.45;
const easeIO = x => sstep(0.06, 0.94, clamp(x, 0, 1));

function motherS(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  const sD = PATH.sDrink, L = PATH.L;
  const d1 = sD, d2 = L - sD;
  if (t < DRINK_T0) return d1 * easeIO(t / DRINK_T0);
  if (t < LIFT_T1) return sD;
  return sD + d2 * easeIO((t - LIFT_T1) / (LOOP - LIFT_T1));
}
function motherSpeed(t) {
  const e = 0.02;
  return (motherS(t + e) - motherS(t - e)) / (2 * e);
}
function motherDrinkPose(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  return sstep(DRINK_T0, DRINK_T1, t) * (1 - sstep(LIFT_T0, LIFT_T1, t));
}
function motherState(t) {
  const s = motherS(t);
  const pos = PATH.posAt(s);
  const tan = PATH.tanAt(s);
  const drink = motherDrinkPose(t);
  let yaw = Math.atan2(tan.x, tan.z);
  const toW = new T.Vector3(-pos.x, 0, -pos.z);
  if (toW.lengthSq() > 1e-6) yaw = lerpAngle(yaw, Math.atan2(toW.x, toW.z), drink);
  const right = new T.Vector3(-tan.z, 0, tan.x);
  return { pos, tan, yaw, right, s, speed: motherSpeed(t), drink };
}
function calfState(t) {
  const m = motherState(t - CALF_DELAY);
  const pos = m.pos.clone().addScaledVector(m.right, CALF_SIDE);
  let yaw = Math.atan2(m.tan.x, m.tan.z);
  const toM = new T.Vector3().subVectors(m.pos, pos);
  yaw = lerpAngle(yaw, Math.atan2(toM.x, toM.z), 0.45 * m.drink);
  return { pos, tan: m.tan, yaw, right: m.right, speed: m.speed,
           motherPos: m.pos, motherDrink: m.drink,
           lookingAt: m.drink > 0.05 || m.speed < 0.1 };
}
function calfStumble(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  const out = { pitch: 0, head: 0, y: 0, flLunge: 0 };
  if (t < STUM_T0 || t > STUM_T1) return out;
  const u = (t - STUM_T0) / (STUM_T1 - STUM_T0);
  const slip = Math.exp(-Math.pow((u - 0.22) / 0.16, 2));
  const rock = Math.exp(-Math.pow((u - 0.55) / 0.20, 2));
  const rec = 1 - sstep(0.62, 0.98, u);
  out.flLunge = slip;
  out.pitch = 0.16 * slip + 0.09 * rock * Math.sin(u * Math.PI * 3) + 0.04 * rec;
  out.head = 0.30 * slip + 0.10 * rock * Math.sin(u * Math.PI * 3 + 0.6) - 0.10 * rec;
  out.y = -0.06 * slip - 0.02 * rock;
  return out;
}

/* ================= coat patterns (procedural canvas textures) ================= */
function makePatternTexture(seed, opts) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const rnd = mulberry(seed);
  const pts = [];
  for (let i = 0; i < opts.spots; i++) {
    const px = rnd() * S, py = rnd() * S;
    const shade = (rnd() - 0.5) * opts.varCol;
    const cols = [[px, py], [px + S, py], [px - S, py], [px, py + S], [px - S, py + S], [px + S, py + S], [px - S, py - S], [px + S, py - S]];
    pts.push({
      cols,
      col: opts.baseCol.map(v => clamp(v + shade, 0, 255)),
      light: opts.lightCol.map(v => clamp(v + shade * 0.5, 0, 255))
    });
  }
  const ch = opts.channel;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let d1 = 1e18, d2 = 1e18, owner = 0;
      for (let i = 0; i < pts.length; i++) {
        for (let k = 0; k < pts[i].cols.length; k++) {
          const dx = x - pts[i].cols[k][0], dy = y - pts[i].cols[k][1];
          const d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; owner = i; } else if (d < d2) d2 = d;
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      let col;
      if (edge < ch) {
        const t = edge / ch;
        col = opts.channelCol.map(v => v * (0.88 + 0.12 * t));
      } else {
        const p = pts[owner];
        const fade = Math.min(1, Math.sqrt(d1) / (opts.spotR || 30));
        col = p.col.map((v, i2) => lerp(p.light[i2], v, 0.45 + 0.55 * fade));
      }
      const n = (vnoise(x * 0.05, y * 0.05) - 0.5) * 22;
      const o = (y * S + x) * 4;
      img.data[o] = clamp(col[0] + n, 0, 255);
      img.data[o + 1] = clamp(col[1] + n, 0, 255);
      img.data[o + 2] = clamp(col[2] + n * 0.8, 0, 255);
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  if (T.SRGBColorSpace !== undefined) tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/* ================= giraffe parameter sets (mother vs true calf proportions) ================= */
const MOTHER_P = {
  hipY: 1.30, torsoY: 1.46,
  torso: [0.44, 0.43, 1.00],
  hipPos: [[-0.44, 1.30, 0.60], [0.44, 1.30, 0.60], [-0.40, 1.24, -0.74], [0.40, 1.24, -0.74]],
  legUpper: 0.72, legLower: 0.60, legR: 0.10, hoofH: 0.10, hoofBox: [0.14, 0.13, 0.26],
  neckRoot: [0, 1.50, 0.50], neckL1: 0.95, neckL2: 0.80, neckR: 0.15,
  head: { skull: [0.30, 0.27, 0.34], muzzle: [0.19, 0.19, 0.30], ossi: 0.20, ossiR: 0.045, earW: 0.17 },
  tailBase: [0, 1.44, -0.94], tailL1: 0.5, tailL2: 0.45,
  kneelDrop: 0.28, spread: 0.20,
  restHeadBase: [0, 2.80, 1.60],
  drinkTarget: [0, 0.06, 0.86],
};
const CALF_P = {
  // genuinely different build: short stubby body, long slender legs,
  // short low neck, relatively big head, tiny ossicones — not a scaled copy
  hipY: 0.95, torsoY: 1.04,
  torso: [0.30, 0.29, 0.47],
  hipPos: [[-0.30, 0.95, 0.42], [0.30, 0.95, 0.42], [-0.27, 0.90, -0.50], [0.27, 0.90, -0.50]],
  legUpper: 0.50, legLower: 0.43, legR: 0.065, hoofH: 0.075, hoofBox: [0.09, 0.09, 0.17],
  neckRoot: [0, 1.08, 0.34], neckL1: 0.36, neckL2: 0.32, neckR: 0.085,
  head: { skull: [0.24, 0.22, 0.30], muzzle: [0.15, 0.15, 0.26], ossi: 0.05, ossiR: 0.028, earW: 0.14 },
  tailBase: [0, 1.02, -0.64], tailL1: 0.30, tailL2: 0.28,
  kneelDrop: 0.18, spread: 0.12,
  restHeadBase: [0, 1.24, 0.96],
  drinkTarget: [0, 0.60, 0.60],
};

function buildGiraffe(kind, mats) {
  const P = kind === 'mother' ? MOTHER_P : CALF_P;
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  const body = new T.Group();
  root.add(body);

  const mk = (w, h, d, x, y, z, mat) => {
    const m = new T.Mesh(new T.SphereGeometry(1, 20, 14), mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = true;
    body.add(m);
    return m;
  };
  const [tw, th, tl] = P.torso;
  mk(tw, th, tl, 0, P.torsoY, 0, mats.body);
  mk(tw * 0.78, th * 0.8, tl * 0.62, 0, P.torsoY - 0.04, -tl * 0.62, mats.body);
  mk(tw * 0.82, th * 0.72, tl * 0.5, 0, P.torsoY + 0.05, tl * 0.55, mats.body);

  // legs FL FR HL HR — 2-bone IK per leg, hooves planted (no sliding)
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    const hip = new T.Vector3(...P.hipPos[i]);
    const up = new T.Mesh(new T.CylinderGeometry(P.legR, P.legR * 0.8, 1, 8), mats.body);
    const lo = new T.Mesh(new T.CylinderGeometry(P.legR * 0.75, P.legR * 0.55, 1, 8), mats.leg);
    const hoof = new T.Mesh(new T.BoxGeometry(...P.hoofBox), mats.hoof);
    up.castShadow = lo.castShadow = true;
    up.scale.y = P.legUpper; lo.scale.y = P.legLower;
    body.add(up, lo, hoof);
    legs.push({
      hip, front, up, lo, hoof,
      plantWorld: null, wasStance: false,
      phaseOff: (i === 0 || i === 3) ? 0 : 0.5,
      lift: kind === 'mother' ? 0.16 : 0.10,
    });
  }

  // neck 2-bone chain + head (meshes are children of body, placed by IK in body-local)
  const nUp = new T.Mesh(new T.CylinderGeometry(P.neckR * 0.8, P.neckR, 1, 10), mats.body);
  const nLo = new T.Mesh(new T.CylinderGeometry(P.neckR * 0.62, P.neckR * 0.78, 1, 10), mats.body);
  nUp.castShadow = nLo.castShadow = true;
  nUp.scale.y = P.neckL1; nLo.scale.y = P.neckL2;
  body.add(nUp, nLo);
  const head = new T.Group();
  body.add(head);
  const H = P.head;
  const skull = new T.Mesh(new T.BoxGeometry(...H.skull), mats.body);
  skull.position.set(0, 0.02, 0.16); skull.castShadow = true; head.add(skull);
  const muz = new T.Mesh(new T.BoxGeometry(...H.muzzle), mats.muzzle);
  muz.position.set(0, -0.05, H.skull[2] / 2 + H.muzzle[2] / 2 - 0.02); head.add(muz);
  const nose = new T.Mesh(new T.SphereGeometry(H.muzzle[0] * 0.52, 10, 8), mats.dark);
  nose.position.set(0, -0.04, H.skull[2] / 2 + H.muzzle[2] - 0.02); nose.scale.set(1, 0.85, 0.7); head.add(nose);
  for (const s of [-1, 1]) {
    const oss = new T.Mesh(new T.CylinderGeometry(H.ossiR * 0.8, H.ossiR, H.ossi, 8), mats.dark);
    oss.position.set(s * H.skull[0] * 0.28, H.skull[1] / 2 + H.ossi * 0.4, 0.0);
    head.add(oss);
    const tip = new T.Mesh(new T.SphereGeometry(H.ossiR * 1.2, 8, 6), mats.dark);
    tip.position.set(s * H.skull[0] * 0.28, H.skull[1] / 2 + H.ossi * 0.95, 0); head.add(tip);
    const ear = new T.Mesh(new T.BoxGeometry(H.earW, 0.05, 0.09), mats.body);
    ear.position.set(s * (H.skull[0] / 2 + H.earW / 2 - 0.03), 0.06, -0.04);
    ear.rotation.y = s * 0.55; head.add(ear);
    const eye = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), mats.eye);
    eye.position.set(s * H.skull[0] * 0.5, 0.05, H.skull[2] * 0.35); head.add(eye);
  }
  // tail
  const tail = new T.Group();
  tail.position.set(...P.tailBase);
  body.add(tail);
  const t1 = new T.Mesh(new T.CylinderGeometry(P.legR * 0.5, P.legR * 0.4, 1, 6), mats.body);
  const t2 = new T.Mesh(new T.CylinderGeometry(P.legR * 0.35, P.legR * 0.25, 1, 6), mats.body);
  const tuft = new T.Mesh(new T.ConeGeometry(0.07, 0.3, 8), mats.dark);
  t1.scale.y = P.tailL1; t2.scale.y = P.tailL2;
  t1.position.y = -P.tailL1 / 2;
  t2.position.y = -P.tailL1 - P.tailL2 / 2;
  tuft.position.y = -P.tailL1 - P.tailL2 - 0.12; tuft.rotation.x = Math.PI;
  tail.add(t1, t2, tuft);

  const anim = {
    root, body, legs, nUp, nLo, head, tail, P,
    drink: 0, lookYaw: 0, lookPitch: 0, gaitPhase: 0,
    mouthWorld: new T.Vector3(),
  };
  return { anim, root };
}

/* 2-bone IK. Returns joint position; clamps target to reach. */
function ik2(base, target, L1, L2, pref, outJoint, outTarget) {
  const d = new T.Vector3().subVectors(target, base);
  let dist = d.length();
  const maxD = L1 + L2 - 1e-4, minD = Math.abs(L1 - L2) + 1e-4;
  if (dist > maxD || dist < minD) {
    dist = clamp(dist, minD, maxD);
    d.normalize().multiplyScalar(dist);
    target.copy(base).add(d);
  }
  const dir = d.clone().divideScalar(dist);
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const n = new T.Vector3().copy(pref).addScaledVector(dir, -pref.dot(dir));
  if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
  n.normalize();
  outJoint.copy(base).addScaledVector(dir, a).addScaledVector(n, h);
  if (outTarget) outTarget.copy(target);
  return outJoint;
}

/* pure neck pose (no meshes): shared by rendering and droplet origins */
function neckPose(P, drink) {
  const base = new T.Vector3(...P.neckRoot);
  if (drink > 0.01) {
    base.y -= P.kneelDrop * 0.6 * drink;
    base.z += 0.12 * drink;
  }
  const headT = new T.Vector3().lerpVectors(
    new T.Vector3(...P.restHeadBase), new T.Vector3(...P.drinkTarget), drink);
  const elbow = new T.Vector3();
  const headT2 = headT.clone();
  ik2(base, headT2, P.neckL1, P.neckL2, new T.Vector3(0, 0, -1), elbow, headT);
  const headPitch = lerp(-0.08, 0.95, drink);
  return { base, headT, elbow, headPitch };
}

/* mother's mouth world position at time t (pure — for droplets & ripples) */
function computeMouthWorld(t) {
  const ms = motherState(t);
  const P = MOTHER_P;
  const np = neckPose(P, ms.drink);
  const q = new T.Quaternion().setFromEuler(new T.Euler(
    lerp(-0.08, 0.95, ms.drink) + 0.05 * Math.sin(t * 2.6) * ms.drink, 0, 0, 'XYZ'));
  const noseLocal = new T.Vector3(0, -0.04, P.head.skull[2] / 2 + P.head.muzzle[2] - 0.02);
  noseLocal.applyQuaternion(q);
  const local = np.headT.clone().add(noseLocal);
  const cy = Math.cos(ms.yaw), sy = Math.sin(ms.yaw);
  return new T.Vector3(
    ms.pos.x + local.x * cy + local.z * sy,
    groundH(ms.pos.x, ms.pos.z) + 0.02 + local.y,
    ms.pos.z - local.x * sy + local.z * cy);
}

/* deterministic droplets: pure function of loop time */
const DROPLET_N = 9;
function dropletInfo(k) {
  const ts = 10.85 + k * 0.155;
  const mw = computeMouthWorld(ts);
  const disc = 0.25 * 0.25 + 4 * 3.1 * (mw.y - WATER_Y);
  const u = (Math.sqrt(Math.max(disc, 0)) - 0.25) / 6.2;
  return { ts, land: ts + Math.max(u, 0.05), mw };
}

/* ================= per-frame animal update ================= */
function updateAnimal(an, t, o) {
  const P = an.P;
  const st = o.state;
  const stumble = o.stumble || { pitch: 0, head: 0, y: 0, flLunge: 0 };
  const yaw = st.yaw;
  const bob = 0.045 * Math.sin(an.gaitPhase * 2) * st.walk + stumble.y;
  an.root.position.set(st.pos.x, groundH(st.pos.x, st.pos.z) + 0.02 + bob, st.pos.z);
  const slope = (groundH(st.pos.x + st.tan.x * 0.6, st.pos.z + st.tan.z * 0.6) -
                 groundH(st.pos.x - st.tan.x * 0.6, st.pos.z - st.tan.z * 0.6)) / 1.2;
  an.root.rotation.set(-Math.atan(slope) + stumble.pitch, yaw, 0.018 * Math.sin(an.gaitPhase) * st.walk);

  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const rootX = an.root.position.x, rootZ = an.root.position.z, rootY = an.root.position.y;
  const fwdX = sy, fwdZ = cy;
  const stride = o.stride;
  const phase = an.gaitPhase;

  for (let i = 0; i < 4; i++) {
    const leg = an.legs[i];
    const hip = leg.hip.clone();
    if (i < 2 && an.drink > 0.01) {
      hip.x += (i === 0 ? -1 : 1) * P.spread * an.drink;
      hip.y -= P.kneelDrop * an.drink;
    }
    const ph = fract(phase / (Math.PI * 2) + leg.phaseOff);
    const stance = ph < 0.5;
    // touchdown point sits under this leg's hip (front hips ahead of root,
    // rear hips behind) so the required leg length stays within 2-bone reach
    const hipZ = P.hipPos[i][2];
    const plantX = rootX + fwdX * hipZ, plantZ = rootZ + fwdZ * hipZ;
    let footLocal;
    if (stance) {
      // planted: touchdown point fixed in world space -> no sliding.
      // Re-anchor if the stored plant point got left far behind (e.g. after
      // standing still) so the leg never stretches to a stale point.
      const pw = leg.plantWorld;
      if (!leg.wasStance || (pw && Math.hypot(pw.x - plantX, pw.z - plantZ) > 0.6 * stride)) {
        leg.plantWorld = { x: plantX, z: plantZ };
      }
      const l = w2lXZ(rootX, rootZ, yaw, leg.plantWorld.x, leg.plantWorld.z);
      footLocal = new T.Vector3(l.x, groundH(leg.plantWorld.x, leg.plantWorld.z) - rootY + P.hoofH, l.z);
    } else {
      const u = (ph - 0.5) * 2, e = u * u * (3 - 2 * u);
      // a plant point left far behind (after standing still) would make the
      // IK stretch the leg; start the swing from near the body instead
      let fromW = leg.plantWorld;
      if (!fromW || Math.hypot(fromW.x - plantX, fromW.z - plantZ) > 0.8 * stride) {
        // start from directly under the hip (always within leg reach)
        fromW = { x: rootX + fwdX * hipZ, z: rootZ + fwdZ * hipZ };
      }
      const toW = { x: rootX + fwdX * (hipZ + 0.15 * stride), z: rootZ + fwdZ * (hipZ + 0.15 * stride) };
      const wx = lerp(fromW.x, toW.x, e), wz = lerp(fromW.z, toW.z, e);
      // foot tracks local terrain + lift (no floating over dips, no sinking)
      const gy = groundH(wx, wz) + leg.lift * Math.sin(Math.PI * u);
      const l = w2lXZ(rootX, rootZ, yaw, wx, wz);
      footLocal = new T.Vector3(l.x, gy - rootY, l.z);
    }
    leg.wasStance = stance;
    if (i === 0 && stumble.flLunge > 0.01) {
      footLocal.z += 0.34 * stumble.flLunge;
      footLocal.y += 0.05 * stumble.flLunge;
    }
    // ease toward standing pose when stopped
    const sf = 1 - clamp(st.speed / 0.5, 0, 1);
    if (sf > 0.02) {
      const stX = hip.x + (i % 2 ? 0.05 : -0.05), stZ = hip.z + (i < 2 ? 0.06 : -0.06);
      const stWx = rootX + stX * cy + stZ * sy, stWz = rootZ - stX * sy + stZ * cy;
      footLocal.lerp(new T.Vector3(stX, groundH(stWx, stWz) - rootY + P.hoofH, stZ), sf * 0.92);
      if (sf > 0.5) {
        leg.plantWorld = { x: stWx, z: stWz };
        leg.wasStance = true;
      }
    }
    // 2-bone leg IK
    const F = footLocal;
    const L1 = P.legUpper, L2 = P.legLower;
    const d = new T.Vector3().subVectors(F, hip);
    let dist = d.length();
    const maxD = L1 + L2 - 0.01, minD = Math.abs(L1 - L2) + 0.01;
    if (dist > maxD || dist < minD) {
      dist = clamp(dist, minD, maxD);
      d.normalize().multiplyScalar(dist);
      F.copy(hip).add(d);
    }
    dist = F.distanceTo(hip);
    const dir = new T.Vector3().subVectors(F, hip).divideScalar(dist);
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pref = new T.Vector3(0, 0, leg.front ? 1 : -1);
    const n = new T.Vector3().copy(pref).addScaledVector(dir, -pref.dot(dir));
    if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
    n.normalize();
    const knee = new T.Vector3().copy(hip).addScaledVector(dir, a).addScaledVector(n, h);
    orientCyl(leg.up, hip, knee);
    orientCyl(leg.lo, knee, F);
    leg.hoof.position.set(F.x, F.y - P.hoofH * 0.5, F.z + 0.03);
    leg.hoof.rotation.set(0.18, 0, 0);
  }

  // neck + head
  const np = neckPose(P, an.drink);
  orientCyl(an.nUp, np.base, np.elbow);
  orientCyl(an.nLo, np.elbow, np.headT);
  an.head.position.copy(np.headT);
  an.head.rotation.set(
    np.headPitch + an.lookPitch + stumble.head * 0.6,
    an.lookYaw, 0);

  // tail
  const sway = Math.sin(an.gaitPhase + 0.7) * 0.35 * st.walk + 0.12 * Math.sin(t * 2 * Math.PI * 4 / LOOP);
  an.tail.rotation.set(0.35 + 0.35 * an.drink, 0, sway * 0.3);

  // mouth world position (for calf gaze + droplets)
  const mp = new T.Vector3(0, -0.04, P.head.skull[2] / 2 + P.head.muzzle[2] - 0.02);
  an.head.localToWorld(mp);
  an.mouthWorld.copy(mp);
}
const _oA = new T.Vector3();
function orientCyl(mesh, a, b) {
  const dir = _oA.subVectors(b, a);
  const len = dir.length();
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  if (len > 1e-6) {
    dir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
  }
  mesh.scale.set(1, len, 1);
}

/* ================= water (shader ripples where touched) ================= */
const RIP_N = 24;
let waterMesh = null;
const RIPPLE_FS = `
uniform float uTime, uLoop;
uniform vec4 uRip[${RIP_N}];
float ripH(vec2 p){
  float h = 0.0;
  for(int i=0;i<${RIP_N};i++){
    vec4 R = uRip[i];
    float age = mod(uTime - R.z + uLoop, uLoop);
    if(R.w > 0.001 && age < 4.0){
      float d = distance(p, R.xy);
      float x = d - age * 0.85;
      h += R.w * sin(x * 20.0) * exp(-x * x * 42.0)
           * exp(-age * 1.05) * smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(2.6, 4.0, age));
    }
  }
  return h;
}`;
function buildWater(scene) {
  const geo = new T.PlaneGeometry(WATER_R * 2, WATER_R * 2, 46, 46);
  geo.rotateX(-Math.PI / 2);
  const uni = {
    uTime: { value: 0 }, uLoop: { value: LOOP },
    uRip: { value: Array.from({ length: RIP_N }, () => new T.Vector4(0, 0, -99, 0)) },
    uCam: { value: new T.Vector3() },
  };
  const mat = new T.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 vP;
      ${RIPPLE_FS}
      void main(){
        vP = position.xy;
        float h = ripH(position.xy) * 0.05;
        h += 0.010 * sin(position.x * 2.4 + uTime * 0.8) * sin(position.y * 2.1 - uTime * 0.55);
        vec3 pos = position; pos.y += h;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vP = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uCam;
      varying vec2 vP;
      ${RIPPLE_FS}
      void main(){
        vec2 p = vP;
        float e = 0.07;
        float h0 = ripH(p), hx = ripH(p + vec2(e,0.0)), hz = ripH(p + vec2(0.0,e));
        float ha = 0.010 * sin(p.x * 2.4 + uTime * 0.8) * sin(p.y * 2.1 - uTime * 0.55);
        float hbx = 0.010 * sin((p.x+e) * 2.4 + uTime * 0.8) * sin(p.y * 2.1 - uTime * 0.55);
        float hbz = 0.010 * sin(p.x * 2.4 + uTime * 0.8) * sin((p.y+e) * 2.1 - uTime * 0.55);
        vec3 n = normalize(vec3(-(hx - h0 + (hbx - ha)) / e, 1.0, -(hz - h0 + (hbz - ha)) / e));
        vec3 V = normalize(uCam - vec3(p.x, ${WATER_Y.toFixed(2)}, p.y));
        vec3 sun = normalize(vec3(0.55, 0.8, 0.3));
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        vec3 deep = vec3(0.07, 0.28, 0.36), shal = vec3(0.24, 0.54, 0.58);
        vec3 col = mix(shal, deep, clamp(length(p) / ${WATER_R.toFixed(2)}, 0.0, 1.0));
        col = mix(col, vec3(0.75, 0.86, 0.93), fres * 0.55);
        float spec = pow(max(dot(reflect(-sun, n), V), 0.0), 90.0);
        col += vec3(1.0, 0.95, 0.85) * spec * 0.9;
        float alpha = 0.86 * (1.0 - smoothstep(${(WATER_R * 0.93).toFixed(2)}, ${WATER_R.toFixed(2)}, length(p)));
        if(alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }`
  });
  waterMesh = new T.Mesh(geo, mat);
  waterMesh.position.y = WATER_Y;
  waterMesh.renderOrder = 2;
  scene.add(waterMesh);
  return waterMesh;
}
/* ripples are a pure function of loop time:
 * slots 0..11  — mother's mouth lapping the water while drinking
 * slots 12..20 — droplets hitting the water as the head lifts
 */
function fillRipples(loopT, camPos) {
  const arr = waterMesh.material.uniforms.uRip.value;
  for (let k = 0; k < 12; k++) {
    const t0 = 5.3 + k * 0.49;
    const mw = computeMouthWorld(t0);
    arr[k].set(mw.x, mw.z, t0, 0.55);
  }
  for (let k = 0; k < DROPLET_N; k++) {
    const d = dropletInfo(k);
    const r = mulberry(1000 + k);
    const vx = (r() - 0.5) * 0.16, vz = (r() - 0.5) * 0.16;
    const jx = (r() - 0.5) * 0.08, jz = (r() - 0.5) * 0.08;
    arr[12 + k].set(
      d.mw.x + jx + vx * (d.land - d.ts),
      d.mw.z + jz + vz * (d.land - d.ts),
      d.land, 0.5);
  }
  for (let k = 12 + DROPLET_N; k < RIP_N; k++) arr[k].set(0, 0, -99, 0);
  waterMesh.material.uniforms.uTime.value = loopT;
  waterMesh.material.uniforms.uCam.value.copy(camPos);
}

/* ================= custom orbit camera ================= */
function makeOrbit(camera, dom) {
  const st = { yaw: 0.95, pitch: 0.40, radius: 15.5, tYaw: 0.95, tPitch: 0.40, tRadius: 15.5,
               target: new T.Vector3(0, 0.9, 0) };
  let drag = false, lx = 0, ly = 0, pinch = 0;
  const down = (x, y) => { drag = true; lx = x; ly = y; };
  const move = (x, y) => {
    if (!drag) return;
    st.tYaw -= (x - lx) * 0.006;
    st.tPitch = clamp(st.tPitch + (y - ly) * 0.005, 0.05, 1.4);
    lx = x; ly = y;
  };
  const up = () => { drag = false; pinch = 0; };
  dom.addEventListener('mousedown', e => down(e.clientX, e.clientY));
  window.addEventListener('mousemove', e => move(e.clientX, e.clientY));
  window.addEventListener('mouseup', up);
  dom.addEventListener('wheel', e => { e.preventDefault(); st.tRadius = clamp(st.tRadius * (e.deltaY > 0 ? 1.1 : 0.9), 6, 40); }, { passive: false });
  dom.addEventListener('touchstart', e => {
    e.preventDefault();
    if (e.touches.length === 1) down(e.touches[0].clientX, e.touches[0].clientY);
    else if (e.touches.length === 2) pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  }, { passive: false });
  dom.addEventListener('touchmove', e => {
    e.preventDefault();
    if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY);
    else if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinch > 0) st.tRadius = clamp(st.tRadius * pinch / d, 6, 40);
      pinch = d;
    }
  }, { passive: false });
  dom.addEventListener('touchend', up);
  function update() {
    st.yaw += (st.tYaw - st.yaw) * 0.12;
    st.pitch += (st.tPitch - st.pitch) * 0.12;
    st.radius += (st.tRadius - st.radius) * 0.12;
    const cph = Math.cos(st.pitch), sph = Math.sin(st.pitch);
    camera.position.set(
      st.target.x + st.radius * cph * Math.sin(st.yaw),
      st.target.y + st.radius * sph,
      st.target.z + st.radius * cph * Math.cos(st.yaw));
    camera.lookAt(st.target);
  }
  return { update };
}

/* ================= environment ================= */
function makeGroundTexture(pathPts) {
  const S = 1024, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const G = 128, world = 44;
  const dGrid = new Float32Array(G * G).fill(1e9);
  const p2 = [];
  for (let i = 0; i < pathPts.length; i += 3) p2.push(pathPts[i]);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const x = (gx / (G - 1) - 0.5) * world, z = (gy / (G - 1) - 0.5) * world;
    let d = 1e9;
    for (let i = 0; i < p2.length; i++) {
      const dx = x - p2[i].x, dz = z - p2[i].z;
      const dd = dx * dx + dz * dz;
      if (dd < d) d = dd;
    }
    dGrid[gy * G + gx] = Math.sqrt(d);
  }
  const pathDist = (x, z) => {
    const fx = clamp((x / world + 0.5) * (G - 1), 0, G - 1.001), fz = clamp((z / world + 0.5) * (G - 1), 0, G - 1.001);
    const x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
    const i = z0 * G + x0;
    return lerp(lerp(dGrid[i], dGrid[i + 1], tx), lerp(dGrid[i + G], dGrid[i + G + 1], tx), tz);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wx = (x / (S - 1) - 0.5) * world, wz = (y / (S - 1) - 0.5) * world;
      const r = Math.hypot(wx, wz);
      const n1 = vnoise(wx * 0.35, wz * 0.35), n2 = vnoise(wx * 1.2 + 40, wz * 1.2 + 7);
      let cr = lerp(104, 138, n1), cg = lerp(140, 168, n1), cb = lerp(62, 84, n1);
      if (n2 > 0.62) {
        const t = (n2 - 0.62) / 0.38;
        cr = lerp(cr, 178, t * 0.8); cg = lerp(cg, 158, t * 0.8); cb = lerp(cb, 96, t * 0.8);
      }
      const tsh = clamp((groundH(wx, wz) + 0.8) / 1.6, 0, 1);
      cr *= 0.85 + 0.3 * tsh; cg *= 0.85 + 0.3 * tsh; cb *= 0.85 + 0.3 * tsh;
      if (r < 4.8) {
        const t = sstep(4.8, 2.9, r) * (0.75 + 0.25 * n2);
        cr = lerp(cr, 138, t); cg = lerp(cg, 104, t); cb = lerp(cb, 70, t);
      }
      const pd = pathDist(wx, wz);
      if (pd < 0.75) {
        const t = (1 - sstep(0.35, 0.75, pd)) * 0.9;
        cr = lerp(cr, 156, t); cg = lerp(cg, 122, t); cb = lerp(cb, 84, t);
      }
      const o = (y * S + x) * 4;
      img.data[o] = cr; img.data[o + 1] = cg; img.data[o + 2] = cb; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = 8;
  if (T.SRGBColorSpace !== undefined) tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function buildEnvironment(scene) {
  const gGeo = new T.PlaneGeometry(44, 44, 96, 96);
  gGeo.rotateX(-Math.PI / 2);
  const pos = gGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundH(pos.getX(i), pos.getZ(i)));
  gGeo.computeVertexNormals();
  const ground = new T.Mesh(gGeo, new T.MeshStandardMaterial({ map: makeGroundTexture(PATH.pts), roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const sky = new T.Mesh(new T.SphereGeometry(170, 24, 12), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        float h = clamp(d.y * 1.4 + 0.15, 0.0, 1.0);
        vec3 zen = vec3(0.36, 0.58, 0.78), hor = vec3(0.93, 0.83, 0.64);
        vec3 col = mix(hor, zen, pow(h, 0.65));
        vec3 sunDir = normalize(vec3(0.55, 0.8, 0.3));
        col += vec3(1.0, 0.85, 0.6) * pow(max(dot(d, sunDir), 0.0), 24.0) * 0.7;
        gl_FragColor = vec4(col, 1.0);
      }`
  }));
  scene.add(sky);

  const sun = new T.DirectionalLight(0xfff2d8, 2.1);
  sun.position.set(16, 24, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(new T.HemisphereLight(0xb8d0e8, 0x8a7a5a, 0.75));

  const rnd = mulberry(1234);
  const trunkMat = new T.MeshStandardMaterial({ color: 0x6a4a30, roughness: 1 });
  const leafMat = new T.MeshStandardMaterial({ color: 0x557a35, roughness: 1, flatShading: true });
  const leafMat2 = new T.MeshStandardMaterial({ color: 0x6a8a3a, roughness: 1, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + rnd() * 0.6;
    const rad = 8.5 + rnd() * 4.5;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    if (Math.abs(x) > 20 || Math.abs(z) > 20) continue;
    const y = groundH(x, z);
    const h = 2.4 + rnd() * 1.6;
    const trunk = new T.Mesh(new T.CylinderGeometry(0.09, 0.16, h, 7), trunkMat);
    trunk.position.set(x, y + h / 2, z);
    trunk.rotation.z = (rnd() - 0.5) * 0.2;
    trunk.castShadow = true;
    scene.add(trunk);
    const lm = rnd() > 0.5 ? leafMat : leafMat2;
    for (let k = 0; k < 3; k++) {
      const b = new T.Mesh(new T.IcosahedronGeometry(0.9 + rnd() * 0.8, 0), lm);
      b.scale.set(1 + rnd(), 0.32 + rnd() * 0.2, 1 + rnd());
      b.position.set(x + (rnd() - 0.5) * 1.6, y + h - 0.3 + rnd() * 0.5, z + (rnd() - 0.5) * 1.6);
      b.castShadow = true;
      scene.add(b);
    }
  }
  const rockMat = new T.MeshStandardMaterial({ color: 0x8a7a68, roughness: 1, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = i < 4 ? 4.4 + rnd() * 1.8 : 6.8 + rnd() * 7;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    const s = 0.18 + rnd() * 0.5;
    const rock = new T.Mesh(new T.IcosahedronGeometry(s, 0), rockMat);
    rock.position.set(x, groundH(x, z) + s * 0.4, z);
    rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    rock.scale.set(1, 0.7, 1.2);
    rock.castShadow = true;
    scene.add(rock);
  }
  const reedMat = new T.MeshStandardMaterial({ color: 0x7a8a4a, roughness: 1 });
  for (let i = 0; i < 26; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = 3.0 + rnd() * 0.7;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    const h = 0.4 + rnd() * 0.45;
    const r = new T.Mesh(new T.CylinderGeometry(0.012, 0.02, h, 4), reedMat);
    r.position.set(x, groundH(x, z) + h / 2, z);
    r.rotation.x = (rnd() - 0.5) * 0.4;
    r.rotation.z = (rnd() - 0.5) * 0.4;
    scene.add(r);
  }
}

/* ================= main ================= */
function main() {
  buildPath();
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  const scene = new T.Scene();
  scene.fog = new T.Fog(0xd8c8a8, 26, 110);
  const camera = new T.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 400);
  const orbit = makeOrbit(camera, renderer.domElement);

  buildEnvironment(scene);
  buildWater(scene);

  const motherBodyTex = makePatternTexture(101, { spots: 26, baseCol: [150, 92, 48], lightCol: [196, 138, 84], channelCol: [232, 208, 164], varCol: 34, channel: 3.2, spotR: 34 });
  const calfBodyTex = makePatternTexture(77, { spots: 34, baseCol: [196, 152, 104], lightCol: [232, 200, 158], channelCol: [240, 224, 192], varCol: 26, channel: 4.5, spotR: 26 });
  const rep = (tex, rx, ry) => { const t = tex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return t; };
  const motherMats = {
    body: new T.MeshStandardMaterial({ map: rep(motherBodyTex, 3, 1), roughness: 0.9 }),
    leg: new T.MeshStandardMaterial({ map: rep(motherBodyTex, 2, 2.5), color: 0xf2e2c8, roughness: 0.9 }),
    muzzle: new T.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.9 }),
    hoof: new T.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.95 }),
    dark: new T.MeshStandardMaterial({ color: 0x54402e, roughness: 0.9 }),
    eye: new T.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.4 }),
  };
  const calfMats = {
    body: new T.MeshStandardMaterial({ map: rep(calfBodyTex, 2.2, 0.8), roughness: 0.9 }),
    leg: new T.MeshStandardMaterial({ map: rep(calfBodyTex, 1.6, 2.2), color: 0xf7ecd8, roughness: 0.9 }),
    muzzle: new T.MeshStandardMaterial({ color: 0xd8b484, roughness: 0.9 }),
    hoof: new T.MeshStandardMaterial({ color: 0x46352a, roughness: 0.95 }),
    dark: new T.MeshStandardMaterial({ color: 0x6a5440, roughness: 0.9 }),
    eye: new T.MeshStandardMaterial({ color: 0x241a12, roughness: 0.4 }),
  };

  const mother = buildGiraffe('mother', motherMats);
  const calf = buildGiraffe('calf', calfMats);
  scene.add(mother.root, calf.root);

  // strides: integer strides per lap -> gait loops seamlessly at the seam
  // strides sized to leg reach (integer steps per lap keeps the loop seamless)
  const strideM = PATH.L / 32;
  const strideC = PATH.L / 82;

  const dropGeo = new T.SphereGeometry(0.033, 8, 6);
  const dropMat = new T.MeshStandardMaterial({ color: 0x8fc8e8, roughness: 0.25, transparent: true, opacity: 0.9 });
  const drops = [];
  for (let i = 0; i < DROPLET_N; i++) {
    const m = new T.Mesh(dropGeo, dropMat);
    m.visible = false;
    scene.add(m);
    drops.push(m);
  }

  // invisible debug handle (no UI) for verification
  let __loopT = 0;
  window.__giraffe = {
    get t() { return __loopT; },
    get mother() { return mother.root.position; },
    get calf() { return calf.root.position; },
    get mouth() { return mother.anim.mouthWorld; },
    get drops() { return drops; },
    get motherHead() { return mother.anim.head.position; },
    get calfHead() { return calf.anim.head.position; },
    get motherAnim() { return mother.anim; },
    get calfAnim() { return calf.anim; },
    get scene() { return scene; },
    get renderer() { return renderer; },
    get groundH() { return groundH; },
    get P() { return { M: MOTHER_P, C: CALF_P }; },
  };
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function sceneTime() {
    if (typeof window !== 'undefined' && window.__forceT !== undefined) {
      return ((window.__forceT % LOOP) + LOOP) % LOOP;
    }
    return (performance.now() / 1000) % LOOP;
  }

  function renderFrame(loopT) {
    __loopT = loopT;

    // mother
    const ms = motherState(loopT);
    const walkM = clamp(ms.speed / 0.8, 0, 1);
    const an = mother.anim;
    an.gaitPhase = (motherS(loopT) / strideM) * Math.PI * 2;
    an.drink = ms.drink;
    an.lookYaw = 0.12 * Math.sin(loopT * Math.PI * 2 * 3 / LOOP);
    an.lookPitch = 0;
    updateAnimal(an, loopT, {
      state: { pos: ms.pos, tan: ms.tan, yaw: ms.yaw, drink: ms.drink, speed: ms.speed, walk: walkM },
      stumble: { pitch: 0, head: 0, y: 0, flLunge: 0 },
      stride: strideM
    });

    // calf
    const cs = calfState(loopT);
    const walkC = clamp(cs.speed / 0.8, 0, 1);
    const ac = calf.anim;
    ac.gaitPhase = (motherS(loopT - CALF_DELAY) / strideC) * Math.PI * 2;
    ac.drink = 0;
    const stub = calfStumble(loopT);
    let lookYaw = 0, lookPitch = 0;
    if (cs.lookingAt) {
      const dir = mother.anim.mouthWorld.clone().sub(cs.pos);
      const dh = Math.hypot(dir.x, dir.z) || 1e-5;
      lookYaw = clamp(Math.atan2(dir.x, dir.z) - cs.yaw, -1.1, 1.1) * 0.9;
      lookPitch = clamp(-Math.atan2(dir.y, dh) + 0.15, -0.5, 0.9);
    }
    ac.lookYaw = lookYaw;
    ac.lookPitch = lookPitch;
    updateAnimal(ac, loopT, {
      state: { pos: cs.pos, tan: cs.tan, yaw: cs.yaw, drink: 0, speed: cs.speed, walk: walkC },
      stumble: stub,
      stride: strideC
    });

    // droplets (deterministic closed-form trajectories)
    for (let i = 0; i < DROPLET_N; i++) {
      const d = dropletInfo(i);
      if (loopT < d.ts || loopT > d.land) { drops[i].visible = false; continue; }
      const r = mulberry(1000 + i);
      const jx = (r() - 0.5) * 0.08, jz = (r() - 0.5) * 0.08;
      const vx = (r() - 0.5) * 0.16, vz = (r() - 0.5) * 0.16;
      const u = loopT - d.ts;
      drops[i].position.set(
        d.mw.x + jx + vx * u,
        d.mw.y - 0.25 * u - 3.1 * u * u,
        d.mw.z + jz + vz * u);
      drops[i].visible = true;
    }
    fillRipples(loopT, camera.position);

    orbit.update();
    renderer.render(scene, camera);
  }

  // debug: step the scene synchronously at a given loop time (no UI)
  window.__giraffe.step = t => renderFrame(((t % LOOP) + LOOP) % LOOP);

  function frame() {
    renderFrame(sceneTime());
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (typeof document !== 'undefined' && document.body) {
  main();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    T, groundH, buildPath, w2lXZ,
    motherS, motherSpeed, motherState, calfState, calfStumble, motherDrinkPose,
    neckPose, computeMouthWorld, dropletInfo,
    MOTHER_P, CALF_P, LOOP, CALF_DELAY, WATER_Y, WATER_R,
    PATH: () => PATH,
  };
}
})();
