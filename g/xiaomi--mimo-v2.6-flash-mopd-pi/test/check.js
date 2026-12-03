/* Headless sanity checks: geometry winding, IK, foot planting, NaN hunting.
   Run: node test/check.js */
'use strict';
const path = require('path');
global.THREE = require(path.join(__dirname, '..', 'lib', 'three.min.js'));

const fs = require('fs');
const base = path.join(__dirname, '..', 'js');
for (const f of ['util.js', 'textures.js', 'giraffe.js', 'gait.js', 'world.js']) {
  // eslint-disable-next-line no-eval
  (0, eval)(fs.readFileSync(path.join(base, f), 'utf8'));
}
const GIR = global.GIR;
const U = GIR.util;

let fails = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ok   ' + msg);
  else { fails++; console.log('  FAIL ' + msg + (extra !== undefined ? '  → ' + extra : '')); }
}

/* ---------- 1. loft winding / normals ---------- */
console.log('\n[1] loft geometry');
{
  const secs = [];
  for (let i = 0; i <= 6; i++) secs.push({ p: [i * 0.5, 0, 0], w: 1, h: 0.6 });
  const g = U.makeLoft(secs, 16, { upHint: [0, 1, 0] });
  const pos = g.attributes.position.array;
  const nrm = g.attributes.normal.array;
  let outward = 0, inward = 0;
  for (let i = 0; i < g.attributes.position.count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    // axis is the x axis at y=z=0
    const d = Math.hypot(y, z);
    if (d < 1e-4) continue;
    const dot = (nrm[i * 3] * y + nrm[i * 3 + 2] * z) / d;
    if (dot > 0.25) outward++; else if (dot < -0.25) inward++;
  }
  ok(outward > inward * 5, `normals point outward (${outward} out / ${inward} in)`, `${outward}/${inward}`);
  ok(g.index.count > 0 && Number.isFinite(pos[0]), 'has indices and finite positions');
}

/* ---------- 2. model builds headless ---------- */
console.log('\n[2] model');
const model = GIR.buildGiraffe();
ok(model.legs.length === 4, 'four legs');
ok(model.neckSegs.length === 8, 'eight neck segments');
ok(model.head && model.ears.length === 2 && model.eyes.length === 2, 'head parts');
{
  const box = new THREE.Box3().setFromObject(model.root);
  ok(Number.isFinite(box.min.x) && Number.isFinite(box.max.y), 'bounding box finite',
    JSON.stringify({ min: box.min.toArray().map(n => +n.toFixed(2)), max: box.max.toArray().map(n => +n.toFixed(2)) }));
  console.log('       bbox ' + JSON.stringify({
    min: box.min.toArray().map(n => +n.toFixed(2)), max: box.max.toArray().map(n => +n.toFixed(2))
  }));
}

/* ---------- 3. gait ---------- */
console.log('\n[3] gait');
const pathObj = GIR.makePath(16, 0);
const gait = new GIR.Gait(model, pathObj, { stride: 1.5, duty: 0.63, lift: 0.30 });

let nan = 0, minStanceY = Infinity, maxStanceY = -Infinity, stanceDrift = 0, samples = 0;
let prevStance = [null, null, null, null];
const dt = 1 / 60;
let s = 0, speed = 1.4;
for (let step = 0; step < 60 * 40; step++) {   // 40 seconds of walking
  s += speed * dt;
  gait.update(dt, s, speed);
  model.root.updateMatrixWorld(true);

  // NaN sweep
  model.root.traverse(o => {
    const p = o.position, q = o.quaternion;
    if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w)) nan++;
  });

  for (let i = 0; i < 4; i++) {
    const leg = model.legs[i];
    const fw = gait.footWorld[i];
    const S = gait.stride;
    const k = Math.floor(s / S + leg.phase);
    const p = (s - (k - leg.phase) * S) / S;
    const duty = gait.dutyFor(speed);
    if (p < duty) {                       // stance: must be planted at y = 0
      if (fw.y < minStanceY) minStanceY = fw.y;
      if (fw.y > maxStanceY) maxStanceY = fw.y;
      if (prevStance[i]) {
        const d = Math.hypot(fw.x - prevStance[i].x, fw.z - prevStance[i].z);
        if (d > stanceDrift) stanceDrift = d;
      }
      prevStance[i] = fw.clone();
      samples++;
    } else {
      prevStance[i] = null;
    }
  }
}
ok(nan === 0, 'no NaN in the skeleton after 40 s', nan);
ok(Math.abs(minStanceY) < 1e-6 && Math.abs(maxStanceY) < 1e-6,
  'planted hooves sit exactly on the ground', `min=${minStanceY} max=${maxStanceY}`);
ok(stanceDrift < 1e-6, 'planted hooves do not slide', stanceDrift.toExponential(2));
ok(samples > 1000, 'collected plenty of stance samples', samples);

/* reach: knee bend should stay sane, no fully-locked or inverted legs */
{
  let minBend = 99, maxBend = -99, minClear = 99, maxStretch = 0;
  s = 0;
  for (let step = 0; step < 60 * 20; step++) {
    s += speed * dt;
    gait.update(dt, s, speed);
    model.root.updateMatrixWorld(true);
    for (const leg of model.legs) {
      const hip = leg.hip.position;
      const knee = model.body.worldToLocal(leg.knee.getWorldPosition(new THREE.Vector3()));
      const foot = model.body.worldToLocal(leg.foot.getWorldPosition(new THREE.Vector3()));
      // rigid-chain checks
      const dHipKnee = knee.distanceTo(hip);
      if (Math.abs(dHipKnee - leg.L1) > 1e-4) { fails++; console.log('  FAIL upper bone length ' + leg.name); }
      const d = hip.distanceTo(foot);
      maxStretch = Math.max(maxStretch, d / (leg.L1 + leg.L2));
      // interior angle at the knee
      const a = knee.distanceTo(hip), b = knee.distanceTo(foot);
      const cosA = U.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
      const bend = Math.acos(cosA) * 180 / Math.PI;
      if (bend < minBend) minBend = bend;
      if (bend > maxBend) maxBend = bend;
    }
    for (let i = 0; i < 4; i++) minClear = Math.min(minClear, gait.footWorld[i].y);
  }
  ok(minBend > 8 && maxBend < 172,
    'knee interior angle stays natural', `min=${minBend.toFixed(1)}° max=${maxBend.toFixed(1)}°`);
  ok(maxStretch <= 1.0001, 'chain never over-extends', maxStretch.toFixed(4));
  ok(minClear >= -1e-6, 'no hoof sinks below the ground', minClear);
}

/* ---------- 4. speed variation ---------- */
console.log('\n[4] speed changes');
{
  let bad = 0;
  s = 0;
  for (let step = 0; step < 60 * 30; step++) {
    const sp = 0.6 + 2.2 * (0.5 + 0.5 * Math.sin(step / 240));
    s += sp * dt;
    gait.update(dt, s, sp);
    model.root.traverse(o => {
      if (!Number.isFinite(o.position.x + o.quaternion.w)) bad++;
    });
  }
  ok(bad === 0, 'accelerating / braking keeps the rig finite', bad);
}

/* ---------- 5. world builds headless ---------- */
console.log('\n[5] world (headless, no textures)');
{
  const scene = new THREE.Scene();
  const w = GIR.buildWorld(scene);
  ok(!!w.ground && !!w.sky && !!w.sun, 'ground, sky and sun exist');
  ok(w.grass.count > 0, 'instanced grass placed', w.grass.count);
  ok(w.trees.length >= 15, 'acacias placed', w.trees.length);
}

console.log(fails === 0 ? '\nALL CHECKS PASSED' : `\n${fails} CHECK(S) FAILED`);
process.exit(fails ? 1 : 0);
