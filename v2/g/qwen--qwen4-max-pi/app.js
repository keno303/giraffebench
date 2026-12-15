/* Giraffe waterhole scene — all geometry, textures and animation generated in code.
   Three.js r128 (UMD, vendored). Plain script, works from file://. */
'use strict';

const HAS_DOM = (typeof document !== 'undefined' && typeof window !== 'undefined');
const TAU = Math.PI * 2;
const LOOP = 20.0;                 // seconds, whole sequence loops
const WATER_Y = -0.32;             // water surface height
const POOL_R = 2.45;               // water disc radius

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const scol = h => new THREE.Color(h).convertSRGBToLinear();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smooth01(x) { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); }
function sstep(a, b, x) { return smooth01((x - a) / (b - a)); }
function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function lerpAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------------- terrain ---------------- */
function baseNoise(x, z) {
  return 0.16 * Math.sin(x * 0.16 + 1.7) * Math.cos(z * 0.13 - 0.6)
       + 0.09 * Math.sin(x * 0.34 + z * 0.21 + 0.5)
       + 0.05 * Math.sin(x * 0.71 - z * 0.53 + 2.1);
}
function groundHeight(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const mask = 0.45 + 0.55 * sstep(9, 16, r);      // gentler near the animals
  let h = baseNoise(x, z) * mask;
  const t = Math.max(0, 1 - (r / 3.3) * (r / 3.3)); // waterhole bowl
  h -= 0.9 * Math.pow(t, 1.25);
  return h;
}
function groundNormal(x, z) {
  const e = 0.15;
  const dx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const dz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return V3(-dx, 2 * e, -dz).normalize();
}

/* ---------------- path (closed loop around the waterhole) ---------------- */
const pathPts = [
  V3(5.6, 0, 0.0), V3(4.6, 0, 0.0), V3(3.55, 0, 0.0),
  V3(2.61, 0, 1.0), V3(1.37, 0, 2.41), V3(-0.52, 0, 2.74),
  V3(-2.18, 0, 1.8), V3(-2.84, 0, 0.0), V3(-2.18, 0, -1.8),
  V3(-0.52, 0, -2.74), V3(1.37, 0, -2.41), V3(2.75, 0, -1.23),
  V3(4.3, 0, -1.4), V3(5.7, 0, -0.8), V3(6.0, 0, -0.15)
];
const curve = new THREE.CatmullRomCurve3(pathPts, true, 'catmullrom', 0.5);
const PATH_LEN = curve.getLength();
let DRINK_U = 0;
{
  let best = 1e9;
  for (let i = 0; i < 4000; i++) {
    const u = i / 4000, p = curve.getPointAt(u);
    const d = (p.x - 3.55) * (p.x - 3.55) + p.z * p.z;
    if (d < best) { best = d; DRINK_U = u; }
  }
}
const S_DRINK = DRINK_U * PATH_LEN;
const T_ARRIVE = 3.0, T_LEAVE = 8.4;
function ramp(u) { return 0.75 * u + 0.25 * smooth01(u); } // near-constant cruise, soft ends
function motherS(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  if (t < T_ARRIVE) return S_DRINK * smooth01(t / T_ARRIVE);
  if (t < T_LEAVE) return S_DRINK;
  return S_DRINK + (PATH_LEN - S_DRINK) * ramp((t - T_LEAVE) / (LOOP - T_LEAVE));
}
function pathPos(s) { return curve.getPointAt((((s % PATH_LEN) + PATH_LEN) % PATH_LEN) / PATH_LEN); }
function pathTan(s) { return curve.getTangentAt((((s % PATH_LEN) + PATH_LEN) % PATH_LEN) / PATH_LEN); }
function drinkAmount(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  return sstep(3.3, 4.4, t) * (1 - sstep(7.2, 8.4, t));
}
function stumbleAmount(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  if (t < 15.0 || t > 16.4) return 0;
  const u = (t - 15.0) / 1.4;
  // quick buckle, brief hold, recovery with slight overshoot
  const buckle = sstep(0, 0.22, u) * (1 - sstep(0.5, 0.92, u));
  const recover = -0.18 * Math.sin(Math.PI * sstep(0.75, 1.0, u));
  return buckle + recover;
}

/* ---------------- giraffe configurations ---------------- */
const MOTHER = {
  name: 'mother',
  clearance: 2.18, bellyMin: 1.60, hoofH: 0.11,
  bodyLen: 2.10, bodyDepth: 0.86, bodyWidth: 0.62,
  neckBase: V3(0, 0.50, 0.78), neckSegs: [0.75, 0.68, 0.55],
  neckR: [0.185, 0.150, 0.115, 0.095],
  neckPose: [0.85, 0.10, -0.14], headRot: -0.52,
  headLen: 0.60, skull: V3(0.115, 0.125, 0.21), muzzle: V3(0.078, 0.082, 0.17),
  earLen: 0.17, ossiconeH: 0.10,
  front: { off: V3(0.26, 0.0, 0.74), L1: 1.10, L2: 1.06, rTop: 0.105, rBot: 0.062 },
  hind:  { off: V3(0.24, -0.33, -0.70), femur: 0.50, femurRot: -0.55, Lt: 0.76, Lc: 0.78, rTop: 0.115, rBot: 0.055 },
  tailLen: [0.32, 0.30, 0.28],
  trigger: 0.45, overshoot: 0.20, swingDur: 0.26, swingRef: 1.6, lift: 0.17, stride: 0.65,
  splayWidth: 0.66, splayLead: 0.14, drinkDip: 0.50, drinkPitch: 0.16,
  coat: { base: '#c4a674', patch: '#6e3a1a', patch2: '#7f4a22', gap: 0.22, fuzz: 0 },
  delay: 0
};
const CALF = {
  name: 'calf',
  clearance: 1.20, bellyMin: 0.80, hoofH: 0.075,
  bodyLen: 1.05, bodyDepth: 0.50, bodyWidth: 0.37,
  neckBase: V3(0, 0.28, 0.42), neckSegs: [0.34, 0.30, 0.24],
  neckR: [0.095, 0.080, 0.066, 0.056],
  neckPose: [0.62, 0.08, -0.10], headRot: -0.46,
  headLen: 0.40, skull: V3(0.092, 0.10, 0.155), muzzle: V3(0.062, 0.066, 0.115),
  earLen: 0.155, ossiconeH: 0.035,
  front: { off: V3(0.155, 0.02, 0.40), L1: 0.60, L2: 0.59, rTop: 0.062, rBot: 0.038 },
  hind:  { off: V3(0.145, -0.02, -0.36), femur: 0.28, femurRot: -0.55, Lt: 0.46, Lc: 0.47, rTop: 0.068, rBot: 0.034 },
  tailLen: [0.18, 0.16, 0.15],
  trigger: 0.28, overshoot: 0.14, swingDur: 0.16, swingRef: 1.1, lift: 0.11, stride: 0.42,
  splayWidth: 0.3, splayLead: 0.05, drinkDip: 0, drinkPitch: 0,
  coat: { base: '#d2b88c', patch: '#9c6236', patch2: '#aa7142', gap: 0.26, fuzz: 1 },
  delay: 1.8, lateral: 1.70
};

function calfOffsetDir(p, tan) {
  // fixed left side of travel: continuous around the full circuit, outward on the arc
  return V3(tan.z, 0, -tan.x).normalize();
}

/* ---------------- skeleton ---------------- */
function buildSkeleton(c) {
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);
  const bones = { root, torso, legs: [] };

  function makeLeg(side, front) {
    const cfg = front ? c.front : c.hind;
    const hip = new THREE.Group();
    hip.position.set(side * cfg.off.x, cfg.off.y, cfg.off.z);
    torso.add(hip);
    const leg = { side, front, hip, cfg, state: 'stance', plant: V3(0, 0, 0), from: V3(), to: V3(), swingP: 0, swingDur: c.swingDur, foot: V3() };
    if (front) {
      leg.upper = new THREE.Group(); hip.add(leg.upper);
      leg.lower = new THREE.Group(); leg.lower.position.y = -cfg.L1; leg.upper.add(leg.lower);
      leg.hoof = new THREE.Group(); leg.hoof.position.y = -cfg.L2; leg.lower.add(leg.hoof);
      leg.L1 = cfg.L1; leg.L2 = cfg.L2;
    } else {
      leg.femur = new THREE.Group(); leg.femur.rotation.x = cfg.femurRot; hip.add(leg.femur);
      leg.stifle = new THREE.Group(); leg.stifle.position.y = -cfg.femur; leg.femur.add(leg.stifle);
      leg.upper = leg.stifle;
      leg.lower = new THREE.Group(); leg.lower.position.y = -cfg.Lt; leg.stifle.add(leg.lower);
      leg.hoof = new THREE.Group(); leg.hoof.position.y = -cfg.Lc; leg.lower.add(leg.hoof);
      leg.L1 = cfg.Lt; leg.L2 = cfg.Lc;
    }
    bones.legs.push(leg);
    return leg;
  }
  makeLeg(1, true); makeLeg(-1, true); makeLeg(1, false); makeLeg(-1, false);

  // neck chain
  const nb = new THREE.Group(); nb.position.copy(c.neckBase); torso.add(nb);
  bones.neck = [nb];
  let parent = nb;
  for (let i = 0; i < 3; i++) {
    if (i > 0) { const g = new THREE.Group(); g.position.y = c.neckSegs[i - 1]; parent.add(g); bones.neck.push(g); parent = g; }
  }
  const head = new THREE.Group(); head.position.y = c.neckSegs[2]; parent.add(head);
  bones.head = head;
  const jaw = new THREE.Group(); jaw.position.set(0, -0.06 * (c.bodyLen / 2.1), 0.18 * (c.bodyLen / 2.1)); head.add(jaw);
  bones.jaw = jaw;
  const tip = new THREE.Object3D(); tip.position.set(0, -0.055 * (c.bodyLen / 2.1), c.headLen); head.add(tip);
  bones.muzzleTip = tip;
  bones.ears = [];
  for (const s of [1, -1]) {
    const e = new THREE.Group(); e.position.set(s * c.skull.x * 0.95, c.skull.y * 0.75, 0.02); head.add(e); bones.ears.push(e);
  }
  // tail
  const tb = new THREE.Group(); tb.position.set(0, 0.12 * (c.bodyLen / 2.1), -c.bodyLen * 0.5); torso.add(tb);
  bones.tail = [tb];
  parent = tb;
  for (let i = 0; i < 3; i++) {
    if (i > 0) { const g = new THREE.Group(); g.position.y = -c.tailLen[i - 1]; parent.add(g); bones.tail.push(g); parent = g; }
  }
  bones.tailTip = parent;
  return bones;
}

/* ---------------- animal state + per-frame update ---------------- */
function makeAnimal(c) {
  const bones = buildSkeleton(c);
  const a = {
    c, bones, pos: V3(), yaw: 0, speed: 0, phase: 0, stepCooldown: 0,
    rootY: c.clearance, drink: 0, stumble: 0, events: null, prevDrink: 0, forceSplay: false,
    lastDripLoop: -1, drinkRippleT: 0, prevTip: V3(), tipWorld: V3()
  };
  // initial foot plants
  const p0 = pathPos(motherS(-2 - c.delay));
  const t0 = pathTan(motherS(-2 - c.delay));
  const yaw0 = Math.atan2(t0.x, t0.z);
  const base = p0.clone().addScaledVector(calfOffsetDir(p0, t0), c.lateral || 0);
  for (const leg of bones.legs) {
    const off = legOffset(a, leg, 0);
    const w = off.applyAxisAngle(V3(0, 1, 0), yaw0).add(base);
    leg.plant.set(w.x, groundHeight(w.x, w.z) + c.hoofH, w.z);
    leg.foot.copy(leg.plant);
  }
  return a;
}

function legOffset(a, leg, drink) {
  const c = a.c;
  const cfg = leg.front ? c.front : c.hind;
  let x = cfg.off.x, z = cfg.off.z;
  if (leg.front && drink > 0) {
    x = lerp(cfg.off.x, c.splayWidth, drink);
    z = cfg.off.z + c.splayLead * drink;
  }
  return V3(leg.side * x, 0, z);
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = V3(), _v2 = V3(), _v3 = V3();
const DOWN = V3(0, -1, 0);
const AXIS_Y = V3(0, 1, 0);

function solveTwoBone(upperObj, lowerObj, hoofObj, hipW, footW, L1, L2, bendW, torsoQuat, rootQuat) {
  _v.copy(footW).sub(hipW);
  let d = _v.length();
  const maxD = (L1 + L2) * 0.999;
  if (d > maxD) { _v.multiplyScalar(maxD / d); d = maxD; }
  if (d < 0.05) { _v.set(0, -0.05, 0); d = 0.05; }
  const dir = _v.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0.0001, L1 * L1 - a * a));
  _v2.copy(bendW).addScaledVector(dir, -bendW.dot(dir));
  if (_v2.lengthSq() < 1e-6) _v2.set(0, 0, -1);
  _v2.normalize();
  const knee = _v3.copy(hipW).addScaledVector(dir, a).addScaledVector(_v2, h);
  // upper orientation: local -Y -> hip->knee, expressed in parent (torso or femur) frame
  const parentQ = upperObj.parent.getWorldQuaternion(_q);
  _v.copy(knee).sub(hipW).normalize();
  upperObj.quaternion.setFromUnitVectors(DOWN, _v.applyQuaternion(parentQ.invert()));
  // lower
  const upQ = upperObj.getWorldQuaternion(_q);
  _v.copy(footW).sub(knee).normalize();
  lowerObj.quaternion.setFromUnitVectors(DOWN, _v.applyQuaternion(upQ.invert()));
  // hoof stays flat, aligned with animal heading
  const lowQ = lowerObj.getWorldQuaternion(_q);
  hoofObj.quaternion.copy(lowQ.invert().multiply(rootQuat));
}

function startSwing(a, l, ideal, fwd) {
  const c = a.c;
  l.state = 'swing'; l.swingP = 0;
  l.swingDur = c.swingDur * (l.front ? 1 : 1.06) * clamp(c.swingRef / Math.max(a.speed, 0.6), 0.55, 1.2);
  l.from.copy(l.plant);
  const add = Math.min(c.overshoot + a.speed * l.swingDur * 0.55, 0.5);
  l.to.copy(ideal).addScaledVector(fwd, add);
  l.to.y = groundHeight(l.to.x, l.to.z) + c.hoofH;
  // keep the landing point reachable from the hip at touchdown
  const hipW = l.upper.getWorldPosition(V3());
  _v.copy(l.to).sub(hipW);
  const maxR = (l.L1 + l.L2) * 0.92;
  if (_v.length() > maxR) l.to.copy(hipW).addScaledVector(_v.normalize(), maxR);
  l.to.y = groundHeight(l.to.x, l.to.z) + c.hoofH;
}

function updateAnimal(a, t, dt) {
  const c = a.c, b = a.bones;
  a.stumble = c.name === 'calf' ? stumbleAmount(t) : 0;
  if (c.name === 'calf') {
    a.lag = (a.lag || 0) + dt * (0.6 * Math.max(0, a.stumble) - 0.22 * (a.lag || 0));
  }
  const tm = t - c.delay - (a.lag || 0);
  const s = motherS(tm);
  const p = pathPos(s), tan = pathTan(s);
  const base = p.clone().addScaledVector(calfOffsetDir(p, tan), c.lateral || 0);
  a.drink = c.name === 'mother' ? drinkAmount(t) : 0;

  let yaw = Math.atan2(tan.x, tan.z);
  if (a.drink > 0) {
    const radialYaw = Math.atan2(-p.x, -p.z);
    yaw = lerpAngle(yaw, radialYaw, a.drink * 0.85);
  }
  if (c.name === 'calf') {
    const tml = ((tm % LOOP) + LOOP) % LOOP;
    const holdW = sstep(T_ARRIVE + 0.3, T_ARRIVE + 1.2, tml) * (1 - sstep(T_LEAVE - 1.0, T_LEAVE - 0.2, tml));
    base.addScaledVector(tan, -0.55 * holdW);   // stand back while mother drinks
    const mpos = pathPos(motherS(t));
    const yawToM = Math.atan2(mpos.x - base.x, mpos.z - base.z);
    yaw = lerpAngle(yaw, yawToM, holdW * 0.85); // watch mother
    yaw += 0.06 * Math.sin(t * 0.9 + 2);
    a.drinkHold = holdW > 0.5;
    // smooth pursuit so tight curvature never teleports the calf
    if (!a.smoothBase) { a.smoothBase = base.clone(); a.smoothYaw = yaw; }
    a.smoothBase.lerp(base, 1 - Math.exp(-dt * 3.5));
    base.copy(a.smoothBase);
    a.smoothYaw = lerpAngle(a.smoothYaw, yaw, 1 - Math.exp(-dt * 5));
    yaw = a.smoothYaw;
  }
  a.yaw = yaw;
  a.pos.set(base.x, 0, base.z);
  if (a.prevBase) {
    const inst = base.distanceTo(a.prevBase) / Math.max(dt, 1e-4);
    a.speed = lerp(a.speed, inst, 0.25);
  }
  a.prevBase = base.clone();

  // stumble lurch forward
  const fwd = V3(Math.sin(yaw), 0, Math.cos(yaw));
  if (a.stumble > 0) a.pos.addScaledVector(fwd, 0.10 * a.stumble);

  a.phase += a.speed * dt / c.stride;
  const bob = 0.028 * Math.sin(a.phase * TAU * 2) * clamp(a.speed, 0, 1);
  const sway = 0.035 * Math.sin(a.phase * TAU) * clamp(a.speed, 0, 1);
  const dip = c.drinkDip * a.drink + 0.24 * Math.max(0, a.stumble);
  let rootY = groundHeight(a.pos.x, a.pos.z) + c.clearance + bob - dip;

  const pitch = -0.02 + c.drinkPitch * a.drink + 0.40 * Math.max(0, a.stumble);
  const roll = sway + 0.02 * Math.sin(t * 0.7);
  b.root.position.set(a.pos.x, rootY, a.pos.z);
  b.root.rotation.set(0, yaw, 0);
  b.torso.rotation.set(pitch, 0, roll);

  // neck & head pose
  const d = a.drink, st = Math.max(0, a.stumble);
  const idle = c.name === 'calf' ? 0.06 : 0.04;
  b.neck[0].rotation.x = c.neckPose[0] + idle * Math.sin(t * 0.7 + 1) + 1.90 * d + 0.55 * st - 0.15 * Math.max(0, -a.stumble);
  b.neck[0].rotation.y = 0.05 * Math.sin(t * 0.5) + (a.drink > 0 ? a.waterAim || 0 : 0);
  b.neck[0].rotation.z = 0.03 * Math.sin(t * 0.62 + 2);
  b.neck[1].rotation.x = c.neckPose[1] + 0.03 * Math.sin(t * 0.9) - 0.04 * d + 0.30 * st;
  b.neck[2].rotation.x = c.neckPose[2] + 0.025 * Math.sin(t * 1.1 + 1) + 0.08 * d + 0.15 * st;
  b.head.rotation.x = c.headRot + 0.04 * Math.sin(t * 0.8 + 3) - 0.90 * d * d + 0.35 * st;
  b.head.rotation.y = 0.06 * Math.sin(t * 0.45 + 1) + (c.name === 'calf' ? 0.12 * Math.sin(t * 0.55) * (a.drinkHold ? 1 : 0) : 0);
  b.jaw.rotation.x = 0.16 * d * (0.5 + 0.5 * Math.sin(t * 5.5));
  for (let i = 0; i < 2; i++) {
    const e = b.ears[i];
    e.rotation.z = (i === 0 ? 1 : -1) * (0.45 + 0.12 * Math.sin(t * 1.3 + i * 2.4) + 0.1 * Math.sin(t * 4.1 + i));
    e.rotation.x = -0.25 + 0.1 * Math.sin(t * 0.9 + i);
  }
  b.tail[0].rotation.x = 0.35 + 0.12 * Math.sin(t * 1.1 + 0.5);
  b.tail[0].rotation.z = 0.18 * Math.sin(t * 1.7) + 0.3 * d * Math.sin(t * 3.2);
  for (let i = 1; i < 3; i++) {
    b.tail[i].rotation.x = 0.10 * Math.sin(t * 1.9 + i);
    b.tail[i].rotation.z = 0.14 * Math.sin(t * 2.3 + i * 1.3);
  }
  a.drinkHold = a.drinkHold || false;

  b.root.updateMatrixWorld(true);
  const rootQuat = b.root.getWorldQuaternion(new THREE.Quaternion());
  const torsoQuat = b.torso.getWorldQuaternion(new THREE.Quaternion());
  const bendW = V3(0, 0, -1).applyQuaternion(rootQuat);

  // water aim for drinking head
  if (a.drink > 0.01) {
    const radialYaw = Math.atan2(-p.x, -p.z);
    a.waterAim = clamp(wrapAngle(radialYaw - yaw) * 0.9, -0.45, 0.45);
    b.neck[0].rotation.y = a.waterAim;
    b.root.updateMatrixWorld(true);
  }

  /* ---- gait: distance-triggered steps, feet planted during stance ---- */
  const tml = ((t % LOOP) + LOOP) % LOOP;
  const noStep = c.name === 'calf' && tml > 15.0 && tml < 15.25;   // forelegs brace briefly
  if (c.name === 'mother') {
    if ((d > 0.12 && a.prevDrink <= 0.12) || (d < 0.08 && a.prevDrink >= 0.08)) a.forceSplay = true;
    a.prevDrink = d;
  }
  a.stepCooldown -= dt;
  const ideals = b.legs.map(leg => {
    const off = legOffset(a, leg, d).applyAxisAngle(AXIS_Y, yaw).add(a.pos);
    off.y = groundHeight(off.x, off.z) + c.hoofH;
    return off;
  });
  for (const side of [1, -1]) {
    const pair = b.legs.filter(l => l.side === side);
    const opp = b.legs.filter(l => l.side !== side);
    const oppOk = opp.every(l => l.state === 'stance' || l.swingP > 0.5);
    const trigOf = l => c.trigger * (l.front ? 1 : 0.6);
    const needs = pair.map(l => l.state === 'stance'
      ? Math.hypot(l.plant.x - ideals[b.legs.indexOf(l)].x, l.plant.z - ideals[b.legs.indexOf(l)].z) / trigOf(l) : 0);
    const brace = noStep;
    if (!brace && (a.forceSplay || (oppOk && a.stepCooldown <= 0 && (needs[0] > 1 || needs[1] > 1)))) {
      pair.forEach((l, i) => {
        const idx = b.legs.indexOf(l);
        if (l.state === 'stance' && (a.forceSplay ? l.front : needs[i] > 0.55)) {
          startSwing(a, l, ideals[idx], fwd);
        }
      });
      a.stepCooldown = c.swingDur * 0.5;
    } else {
      // emergency: a single leg drifting too far steps even out of phase
      pair.forEach((l, i) => {
        if (l.state === 'stance' && !(noStep && l.front) && needs[i] > 1.45) {
          startSwing(a, l, ideals[b.legs.indexOf(l)], fwd);
        }
      });
      // during the brace, hind legs still step normally
      if (brace && oppOk && a.stepCooldown <= 0) {
        pair.forEach((l, i) => {
          if (!l.front && l.state === 'stance' && needs[i] > 1) startSwing(a, l, ideals[b.legs.indexOf(l)], fwd);
        });
        a.stepCooldown = c.swingDur * 0.5;
      }
    }
  }
  a.forceSplay = false;
  b.legs.forEach((leg, i) => {
    if (leg.state === 'swing') {
      leg.swingP += dt / leg.swingDur;
      const u = smooth01(leg.swingP);
      leg.foot.lerpVectors(leg.from, leg.to, u);
      leg.foot.y += c.lift * Math.sin(Math.PI * clamp(leg.swingP, 0, 1));
      if (leg.swingP >= 1) { leg.state = 'stance'; leg.plant.copy(leg.to); leg.foot.copy(leg.plant); }
    } else {
      leg.foot.copy(leg.plant);
    }
  });

  /* ---- keep body low enough that every leg reaches its planted foot ---- */
  for (let iter = 0; iter < 3; iter++) {
    b.root.position.y = rootY;
    b.root.updateMatrixWorld(true);
    let worst = 0;
    for (const leg of b.legs) {
      if (leg.state !== 'stance') continue;  // airborne feet don't constrain the body
      const hipW = leg.upper.getWorldPosition(V3());
      const dd = hipW.distanceTo(leg.foot);
      const over = dd - (leg.L1 + leg.L2) * 0.985;
      if (over > worst) worst = over;
    }
    if (worst <= 0) break;
    rootY -= worst;
  }
  const bellyFloor = c.bellyMin - (c.name === 'calf' ? 0.18 * Math.max(0, a.stumble) : 0);
  rootY = Math.max(rootY, groundHeight(a.pos.x, a.pos.z) + bellyFloor);
  b.root.position.y = rootY;
  a.rootY = rootY;
  b.root.updateMatrixWorld(true);

  /* ---- IK ---- */
  for (const leg of b.legs) {
    const hipW = leg.upper.getWorldPosition(V3());
    solveTwoBone(leg.upper, leg.lower, leg.hoof, hipW, leg.foot, leg.L1, leg.L2, bendW, torsoQuat, rootQuat);
  }
  b.root.updateMatrixWorld(true);
  b.muzzleTip.getWorldPosition(a.tipWorld);

  /* ---- events: ripples & drips ---- */
  if (a.events) {
    const tip = a.tipWorld;
    const r = Math.hypot(tip.x, tip.z);
    if (c.name === 'mother') {
      if (d > 0.96 && tip.y < WATER_Y + 0.07 && r < POOL_R) {
        a.drinkRippleT -= dt;
        if (a.drinkRippleT <= 0) { a.events.ripple(tip.x, tip.z, 0.55); a.drinkRippleT = 0.42; }
      }
      const loopIdx = Math.floor(t / LOOP);
      if (t % LOOP > 7.5 && t % LOOP < 8.35 && a.lastDripLoop !== loopIdx) {
        a.lastDripLoop = loopIdx;
        a.events.drips(tip, 14);
      }
      if (t % LOOP > 8.35 && t % LOOP < 8.75 && a.lastDripLoop === loopIdx && !a.drip2) {
        a.drip2 = true; a.events.drips(tip, 5);
      }
      if (t % LOOP < 1) a.drip2 = false;
    }
  }
  a.prevTip.copy(a.tipWorld);
}

/* ================= rendering (browser only) ================= */
let renderer, scene, camera, water, waterUniforms, sunDir;
const ripples = [];
let rippleSlot = 0;
const drips = [];
let grassMeshes = [], clock;
const camState = { theta: 0.75, phi: 1.22, dist: 10.5, target: V3(1.6, 1.7, 0.2), auto: true, vT: 0, vP: 0 };
let mother, calf;

function addRipple(x, z, amp) {
  if (!waterUniforms) return;
  const u = waterUniforms.uRipples.value[rippleSlot % 12];
  u.set(x, z, clock ? clock.getElapsedTime() : 0, amp);
  rippleSlot++;
}

function spawnDrips(pos, n) {
  const rnd = mulberry((pos.x * 1000 + pos.z * 77) | 0);
  for (let i = 0; i < n; i++) {
    let d = drips.find(dd => !dd.active);
    if (!d) {
      if (drips.length >= 40) break;
      const m = new THREE.Mesh(dripGeo, dripMat);
      m.castShadow = false; scene.add(m);
      d = { mesh: m, active: false, vel: V3(), delay: 0 };
      drips.push(d);
    }
    d.active = true; d.delay = i * 0.055 + rnd() * 0.03;
    d.mesh.visible = false;
    d.mesh.position.copy(pos).add(V3((rnd() - 0.5) * 0.08, -0.02, (rnd() - 0.5) * 0.08));
    d.vel.set((rnd() - 0.5) * 0.5, -0.1 - rnd() * 0.3, (rnd() - 0.5) * 0.5);
    const sc = 0.6 + rnd() * 0.8;
    d.mesh.scale.set(sc, sc * 1.4, sc);
  }
}
let dripGeo, dripMat;

/* ---- canvas textures ---- */
function coatTexture(cfg, kind) {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry(cfg.fuzz * 999 + (kind === 'leg' ? 17 : kind === 'face' ? 31 : 7));
  g.fillStyle = cfg.base; g.fillRect(0, 0, S, S);
  const cells = kind === 'face' ? 6 : 8;
  const cs = S / cells;
  for (let iy = -1; iy <= cells; iy++) {
    for (let ix = -1; ix <= cells; ix++) {
      const cx = (ix + 0.5 + (rnd() - 0.5) * 0.5) * cs;
      const cy = (iy + 0.5 + (rnd() - 0.5) * 0.5) * cs;
      let rad = cs * (0.5 - cfg.gap * 0.5) * (0.8 + rnd() * 0.35);
      if (kind === 'leg') {
        const fade = clamp(1 - cy / (S * 0.72), 0, 1);
        rad *= fade * 0.8;
        if (rad < 3) continue;
      }
      if (kind === 'face' && cy > S * 0.62) rad *= 0.35;
      g.fillStyle = rnd() < 0.5 ? cfg.patch : cfg.patch2;
      if (cfg.fuzz) { g.shadowColor = cfg.patch; g.shadowBlur = 7; }
      g.beginPath();
      const pts = 9;
      for (let k = 0; k <= pts; k++) {
        const ang = k / pts * TAU;
        const rr = rad * (0.82 + rnd() * 0.36);
        const px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr * (0.85 + rnd() * 0.2);
        if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
      g.shadowBlur = 0;
    }
  }
  // fine speckle
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  if (kind === 'leg') { // pale lower legs
    const gr = g.createLinearGradient(0, S * 0.68, 0, S);
    gr.addColorStop(0, 'rgba(238,228,205,0)');
    gr.addColorStop(1, 'rgba(232,222,200,0.85)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}
function detailTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rnd = mulberry(42);
  g.fillStyle = '#b8a678'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = rnd();
    g.fillStyle = v < 0.5 ? 'rgba(90,75,50,0.18)' : 'rgba(235,225,190,0.15)';
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40);
  t.encoding = THREE.sRGBEncoding;
  return t;
}
function grassTexture() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rnd = mulberry(9);
  g.clearRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) {
    const x0 = 8 + rnd() * (S - 16), bend = (rnd() - 0.5) * 34;
    const hgt = S * (0.55 + rnd() * 0.42);
    const col = ['#b8b060', '#cdc472', '#a8a850', '#d6cd7e'][i % 4];
    g.strokeStyle = col; g.lineWidth = 3.6 + rnd() * 2.2;
    g.beginPath(); g.moveTo(x0, S);
    g.quadraticCurveTo(x0 + bend * 0.4, S - hgt * 0.6, x0 + bend, S - hgt);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

/* ---- mesh builders ---- */
function bodyMesh(c, mat) {
  const geo = new THREE.SphereGeometry(1, 30, 22);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // barrel: deeper chest, sloping back, shoulder hump
    const zz = z; // -1..1 along body
    let depth = 1 + 0.10 * (1 - zz) * 0.5 - 0.12 * Math.max(0, -zz - 0.3);
    let hump = 0.16 * Math.exp(-Math.pow((zz - 0.62) / 0.30, 2)) * Math.max(0, y);
    let belly = -0.06 * Math.max(0, -y) * (1 - Math.abs(zz) * 0.4);
    x *= c.bodyWidth * 0.5 * (1 - 0.13 * Math.max(0, zz - 0.4));
    y = y * c.bodyDepth * 0.5 * depth + hump + belly;
    z *= c.bodyLen * 0.5;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function taperedLimb(rTop, rBot, len, mat, segs) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs || 10, 1);
  g.translate(0, -len / 2, 0);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}
function addCoatAndMeshes(a) {
  const c = a.c, b = a.bones;
  const bodyTex = coatTexture(c.coat, 'body');
  const legTex = coatTexture(c.coat, 'leg');
  const faceTex = coatTexture(c.coat, 'face');
  const matBody = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.92 });
  const matLeg = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.92 });
  const matFace = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.9 });
  const matDark = new THREE.MeshStandardMaterial({ color: scol(0x3a2a1c), roughness: 0.85 });
  const matHoof = new THREE.MeshStandardMaterial({ color: scol(0x2e2620), roughness: 0.7 });
  const matMane = new THREE.MeshStandardMaterial({ color: scol(c.coat.fuzz ? 0x8a5a30 : 0x5a3418), roughness: 1 });
  const matEye = new THREE.MeshStandardMaterial({ color: scol(0x140d08), roughness: 0.25 });
  const matInner = new THREE.MeshStandardMaterial({ color: scol(0xc9a088), roughness: 0.9 });

  b.torso.add(bodyMesh(c, matBody));
  const nbBlend = new THREE.Mesh(new THREE.SphereGeometry(c.neckR[0] * 1.12, 12, 10), matBody);
  nbBlend.position.copy(c.neckBase); nbBlend.castShadow = true;
  b.torso.add(nbBlend);
  // neck
  for (let i = 0; i < 3; i++) {
    const L = c.neckSegs[i];
    const neck = taperedLimb(c.neckR[i], c.neckR[i + 1], L, matBody, 12);
    neck.rotation.x = Math.PI; // cylinder built downward; neck grows +Y
    neck.position.y = 0;
    const holder = new THREE.Group(); holder.add(neck);
    // mane ridge on dorsal side
    const mane = new THREE.Mesh(new THREE.BoxGeometry(c.neckR[i] * 0.5, L * 0.98, c.neckR[i] * 0.55), matMane);
    mane.position.set(0, L * 0.5, -c.neckR[i] * 0.92);
    mane.castShadow = true;
    b.neck[i].add(holder); b.neck[i].add(mane);
  }
  // head
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), matFace);
  skull.scale.copy(c.skull); skull.position.set(0, 0.01, c.skull.z * 0.8);
  skull.castShadow = true; b.head.add(skull);
  const muz = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), matFace);
  muz.scale.copy(c.muzzle); muz.position.set(0, -c.skull.y * 0.32, c.skull.z * 1.7);
  muz.castShadow = true; b.head.add(muz);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), matDark);
  nose.scale.set(c.muzzle.x * 0.95, c.muzzle.y * 0.8, c.muzzle.z * 0.5);
  nose.position.set(0, -c.skull.y * 0.30, c.headLen * 0.93);
  b.head.add(nose);
  const jawM = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), matFace);
  jawM.scale.set(c.muzzle.x * 0.8, c.muzzle.y * 0.55, c.muzzle.z * 1.15);
  jawM.position.set(0, -0.01, c.muzzle.z * 0.9);
  b.jaw.add(jawM);
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(c.skull.x * 0.26, 10, 8), matEye);
    eye.position.set(s * c.skull.x * 0.88, c.skull.y * 0.42, c.skull.z * 0.95);
    b.head.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(c.skull.x * 0.08, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    glint.position.set(s * c.skull.x * 0.98, c.skull.y * 0.52, c.skull.z * 1.05);
    b.head.add(glint);
    // ear (lateral, slightly swept)
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), matFace);
    ear.scale.set(c.earLen * 0.62, c.earLen * 0.14, c.earLen * 0.30);
    ear.position.set(s * c.earLen * 0.45, 0, -c.earLen * 0.1);
    ear.castShadow = true;
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), matInner);
    earIn.scale.set(c.earLen * 0.45, c.earLen * 0.08, c.earLen * 0.20);
    earIn.position.set(s * c.earLen * 0.45, c.earLen * 0.06, -c.earLen * 0.1);
    b.ears[s === 1 ? 0 : 1].add(ear); b.ears[s === 1 ? 0 : 1].add(earIn);
    // ossicone
    const oc = new THREE.Group();
    oc.position.set(s * c.skull.x * 0.45, c.skull.y * 0.95, c.skull.z * 0.35);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(c.skull.x * 0.16, c.skull.x * 0.2, c.ossiconeH, 8), matFace);
    stalk.position.y = c.ossiconeH / 2; oc.add(stalk);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(c.skull.x * (c.coat.fuzz ? 0.22 : 0.30), 8, 6), matDark);
    knob.position.y = c.ossiconeH; knob.scale.y = c.coat.fuzz ? 0.6 : 0.85; oc.add(knob);
    if (!c.coat.fuzz) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(c.skull.x * 0.16, c.skull.x * 0.4, 6), matDark);
      tuft.position.y = c.ossiconeH + c.skull.x * 0.28; oc.add(tuft);
    }
    b.head.add(oc);
  }
  // legs
  for (const leg of b.legs) {
    const cfg = leg.cfg;
    if (leg.front) {
      const up = taperedLimb(cfg.rTop, cfg.rTop * 0.62, leg.L1, matBody, 10);
      leg.upper.add(up);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), matBody);
      shoulder.scale.set(cfg.rTop * 1.2, cfg.rTop * 1.9, cfg.rTop * 1.6);
      shoulder.position.set(-leg.side * 0.05, -leg.L1 * 0.12, 0); shoulder.castShadow = true;
      leg.upper.add(shoulder);
      const lo = taperedLimb(cfg.rTop * 0.55, cfg.rBot, leg.L2, matLeg, 8);
      leg.lower.add(lo);
    } else {
      const fem = taperedLimb(cfg.rTop, cfg.rTop * 0.72, cfg.femur, matBody, 10);
      leg.femur.add(fem);
      const haunch = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), matBody);
      haunch.scale.set(cfg.rTop * 1.35, cfg.rTop * 2.1, cfg.rTop * 1.9);
      haunch.position.set(-leg.side * 0.06, -cfg.femur * 0.1, 0.02); haunch.castShadow = true;
      leg.hip.add(haunch);
      const tib = taperedLimb(cfg.rTop * 0.66, cfg.rBot * 1.2, leg.L1, matBody, 8);
      leg.stifle.add(tib);
      const can = taperedLimb(cfg.rBot * 1.1, cfg.rBot, leg.L2, matLeg, 8);
      leg.lower.add(can);
    }
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(c.hoofH * 0.62, c.hoofH * 0.72, c.hoofH, 10), matHoof);
    hoof.position.y = -c.hoofH / 2; hoof.castShadow = true;
    leg.hoof.add(hoof);
    const fet = new THREE.Mesh(new THREE.SphereGeometry(c.hoofH * 0.55, 8, 6), matLeg);
    fet.position.y = c.hoofH * 0.25; leg.hoof.add(fet);
  }
  // tail
  for (let i = 0; i < 3; i++) {
    const seg = taperedLimb(c.neckR[3] * 0.35 * (1 - i * 0.2), c.neckR[3] * 0.3 * (1 - i * 0.2), c.tailLen[i], matBody, 6);
    b.tail[i].add(seg);
  }
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(c.neckR[3] * 0.5, c.tailLen[2] * 1.1, 7), matDark);
  tuft.position.y = -c.tailLen[2] * 0.75; tuft.rotation.x = Math.PI;
  b.tail[2].add(tuft);
}

/* ---- environment ---- */
function buildGround() {
  const SIZE = 240, SEG = 190;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const rnd = mulberry(1234);
  const trailPts = [];
  for (let i = 0; i < 140; i++) trailPts.push(curve.getPointAt(i / 140));
  const cGrass = scol(0x8f8544), cGrass2 = scol(0xb4a468),
        cSand = scol(0xc0a878), cMud = scol(0x5f4c36), cTrail = scol(0x93805a);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const r = Math.hypot(x, z);
    const n = clamp(0.5 + 0.35 * Math.sin(x * 0.9 + z * 1.3) * Math.sin(x * 0.23 - z * 0.31 + 1)
          + 0.25 * Math.sin(x * 0.07 - z * 0.11 + 2.2) + 0.15 * Math.sin(x * 2.1 + z * 1.7), 0, 1);
    tmp.copy(cGrass).lerp(cGrass2, n);
    if (r < 4.2) tmp.lerp(cSand, sstep(4.2, 3.0, r));
    if (r < 2.9) tmp.lerp(cMud, sstep(2.9, 2.35, r));
    let dTrail = 1e9;
    for (const p of trailPts) { const dx = x - p.x, dz = z - p.z; const dd = dx * dx + dz * dz; if (dd < dTrail) dTrail = dd; }
    if (dTrail < 1.0 && r > 2.8) tmp.lerp(cTrail, 0.5 * (1 - dTrail));
    const v = 0.92 + rnd() * 0.12;
    colors[i * 3] = tmp.r * v; colors[i * 3 + 1] = tmp.g * v; colors[i * 3 + 2] = tmp.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 1 });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  scene.add(m);
}

function buildWater() {
  const geo = new THREE.CircleGeometry(POOL_R, 80, 0, TAU);
  geo.rotateX(-Math.PI / 2);
  waterUniforms = {
    uTime: { value: 0 },
    uRipples: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
    uSun: { value: sunDir.clone() },
    uDeep: { value: new THREE.Color(0x16332c) },
    uShallow: { value: new THREE.Color(0x4a7a5c) },
    uSky: { value: new THREE.Color(0xbcd6e8) }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: waterUniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform float uTime; uniform vec4 uRipples[12];
      varying vec3 vWorld; varying vec3 vNorm; varying vec2 vUv2;
      float waveH(vec2 p, out vec2 grad){
        float h=0.0; grad=vec2(0.0);
        h += 0.008*sin(p.x*3.1+uTime*1.2); grad.x += 0.008*3.1*cos(p.x*3.1+uTime*1.2);
        h += 0.006*sin(p.y*4.3-uTime*0.9); grad.y += 0.006*4.3*cos(p.y*4.3-uTime*0.9);
        h += 0.004*sin((p.x+p.y)*6.0+uTime*2.0); grad += vec2(0.004*6.0*cos((p.x+p.y)*6.0+uTime*2.0));
        for(int i=0;i<12;i++){
          vec4 rp=uRipples[i]; float age=uTime-rp.z;
          if(age>0.0 && age<5.0 && rp.w>0.0){
            vec2 d=p-rp.xy; float r=length(d)+1e-4; float c=age*1.5;
            float dr=r-c;
            float env=rp.w*exp(-age*1.05)*exp(-dr*dr*5.0)*smoothstep(0.0,0.25,age);
            float ph=dr*22.0;
            h += env*cos(ph)*0.025;
            float dh=env*(-10.0*dr*cos(ph)-22.0*sin(ph))*0.02;
            grad += (d/r)*dh;
          }
        }
        return h;
      }
      void main(){
        vec3 wp=(modelMatrix*vec4(position,1.0)).xyz;
        vec2 g; float h=waveH(wp.xz,g);
        wp.y += h;
        vNorm=normalize(vec3(-g.x,1.0,-g.y));
        vWorld=wp; vUv2=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0);
      }`,
    fragmentShader: `
      uniform vec3 uSun,uDeep,uShallow,uSky; uniform float uTime;
      varying vec3 vWorld; varying vec3 vNorm; varying vec2 vUv2;
      void main(){
        vec3 n=normalize(vNorm);
        vec3 v=normalize(cameraPosition-vWorld);
        float edge=smoothstep(0.5,0.40,length(vUv2-0.5));
        float fres=pow(1.0-max(dot(n,v),0.0),3.0);
        vec3 col=mix(uDeep,uShallow,0.35+0.3*n.x);
        col=mix(col,uSky,clamp(fres*0.85,0.0,1.0));
        vec3 hv=normalize(uSun+v);
        float spec=pow(max(dot(n,hv),0.0),180.0);
        col+=vec3(1.0,0.95,0.8)*spec*1.2;
        float sparkle=pow(max(dot(n,hv),0.0),24.0)*0.10;
        col+=sparkle;
        float alpha=(0.78+0.18*fres)*edge;
        gl_FragColor=vec4(col,alpha);
      }`
  });
  water = new THREE.Mesh(geo, mat);
  water.position.y = WATER_Y;
  water.renderOrder = 2;
  scene.add(water);
}

function buildSky() {
  const geo = new THREE.SphereGeometry(300, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: sunDir.clone() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uSun; varying vec3 vDir;
      void main(){
        float h=clamp(vDir.y,0.0,1.0);
        vec3 zen=vec3(0.22,0.42,0.72);
        vec3 hor=vec3(0.86,0.85,0.78);
        vec3 col=mix(hor,zen,pow(h,0.55));
        float s=max(dot(normalize(vDir),normalize(uSun)),0.0);
        col+=vec3(1.0,0.85,0.6)*pow(s,350.0)*2.0;
        col+=vec3(1.0,0.8,0.55)*pow(s,12.0)*0.22;
        gl_FragColor=vec4(col,1.0);
      }`
  });
  scene.add(new THREE.Mesh(geo, mat));
}

function buildTrees() {
  const rnd = mulberry(77);
  const trunkMat = new THREE.MeshStandardMaterial({ color: scol(0x6b4a30), roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: scol(0x55702e), roughness: 1 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: scol(0x47602a), roughness: 1 });
  const spots = [[-13, -9], [-17, 6], [12, -13], [19, 9], [-9, 16], [15, 17], [-20, -16]];
  for (const [x, z] of spots) {
    const g = new THREE.Group();
    const y = groundHeight(x, z);
    g.position.set(x, y, z);
    const H = 3.4 + rnd() * 2.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.30, H, 8), trunkMat);
    trunk.position.y = H / 2; trunk.rotation.z = (rnd() - 0.5) * 0.12; trunk.castShadow = true;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const a = rnd() * TAU, len = 1.2 + rnd();
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.10, len, 6), trunkMat);
      br.position.set(Math.cos(a) * len * 0.30, H * 0.95, Math.sin(a) * len * 0.30);
      br.rotation.z = Math.cos(a) * 0.6; br.rotation.x = -Math.sin(a) * 0.6;
      br.castShadow = true; g.add(br);
    }
    const blobs = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < blobs; i++) {
      const r = 1.4 + rnd() * 1.6;
      const can = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), rnd() < 0.5 ? leafMat : leafMat2);
      can.scale.y = 0.26 + rnd() * 0.08;
      can.position.set((rnd() - 0.5) * 3.0, H + 0.3 + rnd() * 0.5, (rnd() - 0.5) * 3.0);
      can.castShadow = true; g.add(can);
    }
    scene.add(g);
  }
  // rocks: some at the water's edge, others well outside the walking circuit
  const rockMat = new THREE.MeshStandardMaterial({ color: scol(0x6e6558), roughness: 1 });
  for (let i = 0; i < 11; i++) {
    let x, z;
    if (i < 5) {
      const a = rnd() * TAU, r = 2.0 + rnd() * 0.3;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
    } else {
      const a = Math.PI * 0.35 + rnd() * Math.PI * 1.3, r = 5.8 + rnd() * 3.0;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
    }
    const geo = new THREE.DodecahedronGeometry(0.14 + rnd() * 0.24, 1);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (0.85 + rnd() * 0.3), p.getY(k) * (0.6 + rnd() * 0.3), p.getZ(k) * (0.85 + rnd() * 0.3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.set(x, groundHeight(x, z) + 0.05, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
}

function buildGrass() {
  const tex = grassTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  const rnd = mulberry(555);
  const N = 850;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let k = 0; k < 3; k++) {
    const geo = new THREE.PlaneGeometry(0.55, 0.55);
    geo.translate(0, 0.27, 0);
    geo.rotateY(k * Math.PI / 3);
    const im = new THREE.InstancedMesh(geo, mat, N);
    for (let i = 0; i < N; i++) {
      let x, z, r;
      do { x = (rnd() - 0.5) * 60; z = (rnd() - 0.5) * 60; r = Math.hypot(x, z); } while (r < 3.5 || r > 30);
      const s = 0.6 + rnd() * 0.9;
      dummy.position.set(x, groundHeight(x, z) - 0.02, z);
      dummy.rotation.y = rnd() * TAU;
      dummy.scale.set(s, s * (0.7 + rnd() * 0.7), s);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.14 + rnd() * 0.06, 0.35 + rnd() * 0.2, 0.62 + rnd() * 0.22).convertSRGBToLinear();
      im.setColorAt(i, col);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.receiveShadow = true;
    scene.add(im);
    grassMeshes.push(im);
  }
}

/* ---- camera orbit (no UI) ---- */
function setupControls() {
  const el = renderer.domElement;
  let dragging = false, px = 0, py = 0;
  el.addEventListener('pointerdown', e => { dragging = true; px = e.clientX; py = e.clientY; camState.auto = false; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY;
    camState.vT -= dx * 0.005; camState.vP -= dy * 0.005;
  });
  el.addEventListener('pointerup', e => { dragging = false; });
  el.addEventListener('wheel', e => {
    e.preventDefault(); camState.auto = false;
    camState.dist = clamp(camState.dist * (1 + Math.sign(e.deltaY) * 0.09), 4.5, 32);
  }, { passive: false });
}
function updateCamera(dt) {
  if (camState.auto) camState.theta += dt * 0.03;
  camState.theta += camState.vT; camState.phi += camState.vP;
  camState.vT *= 0.85; camState.vP *= 0.85;
  camState.phi = clamp(camState.phi, 0.18, 1.48);
  const sp = Math.sin(camState.phi), t = camState.target;
  camera.position.set(
    t.x + camState.dist * sp * Math.sin(camState.theta),
    t.y + camState.dist * Math.cos(camState.phi),
    t.z + camState.dist * sp * Math.cos(camState.theta)
  );
  const minY = groundHeight(camera.position.x, camera.position.z) + 0.6;
  if (camera.position.y < minY) camera.position.y = minY;
  camera.lookAt(t);
}

/* ---- init & loop ---- */
function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  document.body.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd8d4c4, 45, 150);
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 600);
  sunDir = V3(0.55, 0.62, 0.38).normalize();

  const sun = new THREE.DirectionalLight(scol(0xffe2b0), 1.7);
  sun.position.copy(sunDir).multiplyScalar(45).add(V3(1, 0, 0));
  sun.target.position.set(1, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13; sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  scene.add(new THREE.HemisphereLight(scol(0xbdd6f0), scol(0xa8875c), 0.42));

  buildSky();
  buildGround();
  buildWater();
  buildTrees();
  buildGrass();

  dripGeo = new THREE.SphereGeometry(0.028, 8, 6);
  dripMat = new THREE.MeshStandardMaterial({ color: scol(0xbfe0e8), transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 });

  mother = makeAnimal(MOTHER);
  calf = makeAnimal(CALF);
  addCoatAndMeshes(mother);
  addCoatAndMeshes(calf);
  scene.add(mother.bones.root);
  scene.add(calf.bones.root);
  mother.events = calf.events = { ripple: addRipple, drips: spawnDrips };

  setupControls();
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  clock = new THREE.Clock();
  const params = new URLSearchParams(window.location.search);
  const startT = params.has('t') ? parseFloat(params.get('t')) || 0 : 0;
  if (params.get('shadows') === '0') renderer.shadowMap.enabled = false;
  if (params.has('ctheta')) camState.theta = parseFloat(params.get('ctheta'));
  if (params.has('cphi')) camState.phi = parseFloat(params.get('cphi'));
  if (params.has('cdist')) camState.dist = parseFloat(params.get('cdist'));
  if (params.has('ctx')) camState.target.set(parseFloat(params.get('ctx')), parseFloat(params.get('cty') || '1.5'), parseFloat(params.get('ctz') || '0'));
  camState.auto = false;
  let simT = startT - 2;
  // warm up gait so first frame is settled
  for (let i = 0; i < 120; i++) { simT += 1 / 60; updateAnimal(mother, simT, 1 / 60); updateAnimal(calf, simT, 1 / 60); }
  simT = startT;
  const frame = (dtOverride) => {
    const dt = dtOverride || Math.min(clock.getDelta(), 0.05);
    simT = (simT + dt) % LOOP;
    const t = simT;
    updateAnimal(mother, t, dt);
    updateAnimal(calf, t, dt);
    waterUniforms.uTime.value = clock.getElapsedTime();
    // ambient ripples
    if (Math.random() < dt * 0.35) {
      const a = Math.random() * TAU, r = Math.random() * 2.0;
      addRipple(Math.cos(a) * r, Math.sin(a) * r, 0.10);
    }
    // drips physics
    for (const d of drips) {
      if (!d.active) continue;
      if (d.delay > 0) { d.delay -= dt; continue; }
      d.mesh.visible = true;
      d.vel.y -= 9.8 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.mesh.position.y <= WATER_Y) {
        const r = Math.hypot(d.mesh.position.x, d.mesh.position.z);
        if (r < POOL_R - 0.05) addRipple(d.mesh.position.x, d.mesh.position.z, 0.22);
        d.active = false; d.mesh.visible = false;
      } else if (d.mesh.position.y <= groundHeight(d.mesh.position.x, d.mesh.position.z)) {
        d.active = false; d.mesh.visible = false;
      }
    }
    updateCamera(dt);
    renderer.render(scene, camera);
  };
  if (params.has('still')) {
    const renderStill = () => {
      updateAnimal(mother, simT, 1 / 60);
      updateAnimal(calf, simT, 1 / 60);
      waterUniforms.uTime.value = clock.getElapsedTime();
      updateCamera(0);
      renderer.render(scene, camera);
    };
    renderStill();
    setTimeout(renderStill, 300);
  } else if (params.has('frames')) {
    const n = parseInt(params.get('frames'), 10) || 60;
    for (let i = 0; i < n; i++) frame(1 / 60);
  } else {
    renderer.setAnimationLoop(() => frame());
  }
}

/* headless-test exports */
globalThis.GA = {
  groundHeight, motherS, drinkAmount, stumbleAmount, pathPos, pathTan, curve, PATH_LEN, S_DRINK,
  makeAnimal, updateAnimal, MOTHER, CALF, WATER_Y, POOL_R, LOOP, V3,
  getScene: () => scene, getDrips: () => drips, getWaterUniforms: () => waterUniforms,
  getAnimals: () => [mother, calf], getCam: () => camera
};

if (HAS_DOM) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
