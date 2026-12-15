'use strict';
global.THREE = require('./three.min.js');
require('./app.js');
const G = globalThis.GA;
const { makeAnimal, updateAnimal, MOTHER, CALF, WATER_Y, POOL_R, LOOP, V3 } = G;

const mother = makeAnimal(MOTHER);
const calf = makeAnimal(CALF);
const dt = 1 / 60;
let t = -2;
for (let i = 0; i < 120; i++) { t += dt; updateAnimal(mother, t, dt); updateAnimal(calf, t, dt); }

const stats = {
  slip: 0, penetration: 0, overreach: 0, belly: 0, minSep: 1e9,
  drinkTip: [], walkHeadY: [0, 0], maxHeadY: [0, 0], minTipY: 1e9, tipAtDrink: null,
  stumbleDip: 0, loopJump: 0
};
const prevPlants = [mother, calf].map(a => a.bones.legs.map(l => l.plant.clone()));
const prevStates = [mother, calf].map(a => a.bones.legs.map(l => l.state));
let sepInfo = null;

function bodySpheres(a) {
  const b = a.bones, c = a.c;
  const out = [];
  const torso = b.torso.getWorldPosition(V3());
  const fwd = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
  out.push({ p: torso, r: c.bodyWidth * 0.75 });
  out.push({ p: torso.clone().addScaledVector(fwd, c.bodyLen * 0.30), r: c.bodyDepth * 0.52 });
  out.push({ p: torso.clone().addScaledVector(fwd, -c.bodyLen * 0.30), r: c.bodyDepth * 0.50 });
  for (const n of b.neck) out.push({ p: n.getWorldPosition(V3()), r: c.neckR[0] * 1.2 });
  out.push({ p: b.head.getWorldPosition(V3()), r: c.skull.z * 1.1 });
  return out;
}

const N = Math.round(LOOP * 2 / dt);
for (let i = 0; i < N; i++) {
  t += dt;
  const tl = ((t % LOOP) + LOOP) % LOOP;
  updateAnimal(mother, t, dt);
  updateAnimal(calf, t, dt);
  [mother, calf].forEach((a, ai) => {
    const c = a.c;
    a.bones.legs.forEach((l, li) => {
      // stance feet must not move
      if (l.state === 'stance' && prevStates[ai][li] === 'stance') {
        const d = l.foot.distanceTo(prevPlants[ai][li]);
        if (d > 1e-6) stats.slip = Math.max(stats.slip, d);
      }
      prevStates[ai][li] = l.state;
      prevPlants[ai][li].copy(l.plant);
      // hoof bottom vs ground
      const hw = l.hoof.getWorldPosition(V3());
      const bottom = hw.y - c.hoofH;
      const pen = G.groundHeight(hw.x, hw.z) - bottom;
      if (pen > 0.02) stats.penetration = Math.max(stats.penetration, pen);
      // reach
      const hipW = l.upper.getWorldPosition(V3());
      const over = hipW.distanceTo(l.foot) - (l.L1 + l.L2);
      if (over > 0.01) stats.overreach = Math.max(stats.overreach, over);
    });
    const bellyY = a.rootY - c.bodyDepth * 0.5;
    const bpen = G.groundHeight(a.pos.x, a.pos.z) - bellyY;
    if (bpen > 0) stats.belly = Math.max(stats.belly, bpen);
    const headY = a.bones.head.getWorldPosition(V3()).y;
    stats.maxHeadY[ai] = Math.max(stats.maxHeadY[ai], headY);
    if (a.speed > 0.5) stats.walkHeadY[ai] = headY;
  });
  // separation
  const sa = bodySpheres(mother), sb = bodySpheres(calf);
  for (const x of sa) for (const y of sb) {
    const sep = x.p.distanceTo(y.p) - x.r - y.r;
    if (sep < stats.minSep) { stats.minSep = sep; sepInfo = { t: tl, x: x.p.toArray(), y: y.p.toArray() }; }
  }
  // drinking contact
  if (tl > 4.6 && tl < 7.0) {
    const tip = mother.tipWorld;
    stats.drinkTip.push([tl, tip.x, tip.y, tip.z, Math.hypot(tip.x, tip.z)]);
  }
  if (tl > 15.0 && tl < 16.4) stats.stumbleDip = Math.max(stats.stumbleDip, CALF.clearance - calf.rootY + G.groundHeight(calf.pos.x, calf.pos.z));
}
// loop continuity
const p0 = G.pathPos(G.motherS(0)), p1 = G.pathPos(G.motherS(LOOP - 1e-6));
stats.loopJump = p0.distanceTo(p1);

const dts = stats.drinkTip;
const mid = dts[Math.floor(dts.length / 2)];
console.log('=== results ===');
console.log('max stance slip (m):', stats.slip.toFixed(6));
console.log('max hoof penetration (m):', stats.penetration.toFixed(4));
console.log('max leg overreach (m):', stats.overreach.toFixed(4));
console.log('max belly penetration (m):', stats.belly.toFixed(4));
console.log('min body separation (m):', stats.minSep.toFixed(3), JSON.stringify(sepInfo));
console.log('loop jump (m):', stats.loopJump.toFixed(4));
console.log('max head Y mother/calf:', stats.maxHeadY.map(v => v.toFixed(2)));
console.log('walking head Y mother/calf:', stats.walkHeadY.map(v => v.toFixed(2)));
console.log('stumble dip (m):', stats.stumbleDip.toFixed(3));
console.log('drink tip samples (t,x,y,z,r):');
for (let k = 0; k < dts.length; k += Math.floor(dts.length / 8)) console.log(' ', dts[k].map(v => v.toFixed(3)).join(' '));
console.log('WATER_Y', WATER_Y, 'POOL_R', POOL_R);
console.log('path len', G.PATH_LEN.toFixed(2), 'sDrink', G.S_DRINK.toFixed(2));
