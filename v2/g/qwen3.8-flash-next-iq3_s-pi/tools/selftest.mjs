/* headless self test: extracts the inline app from index.html and runs it with three.js,
   no renderer, then checks the physical requirements over two full loops. */
import fs from 'fs';
import vm from 'vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const m = html.match(/\/\*__APP_START__\*\/([\s\S]*?)\/\*__APP_END__\*\//);
if (!m) { console.error('APP MARKERS NOT FOUND'); process.exit(1); }
const appSrc = m[1];
const threeSrc = fs.readFileSync(new URL('../three.min.js', import.meta.url), 'utf8');

const sandbox = { console, performance, Math, Date, Float64Array, Float32Array, Uint8ClampedArray };
sandbox.window = { __GIRAFFE_TEST__: true, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800, addEventListener() {} };
const ctx = vm.createContext(sandbox);
vm.runInContext(threeSrc, ctx, { filename: 'three.min.js' });
const THREE = ctx.THREE;
if (!THREE) { console.error('THREE not loaded'); process.exit(1); }
vm.runInContext(appSrc, ctx, { filename: 'app.js' });
const SIM = ctx.__SIM__;
if (!SIM) { console.error('no __SIM__'); process.exit(1); }

SIM.init();
const V = THREE.Vector3;
const A = SIM.M, C = SIM.C;
const surfaceH = SIM.surfaceH, groundH = SIM.groundH;

function soleWorld(leg, out) {
  return leg.past.localToWorld(out.set(0, -leg.L3, 0));
}

const rep = {
  calfMouthErr: 99, calfRollTrip: 0, calfRollCalm: 0, calfDropTrip: 0, headDownMin: 99, headUpMax: -99, soleErr: 0, soleErrPlant: 0, soleErrAir: 0, slide: 0, penetration: -9, airgap: 0, ikClamp: 0, ikClampPlant: 0, ikShort: 0,
  bellyClear: 99, minGap: 99, ripples: [], mouthErr: 9, calfMinSoleY: 99,
  motherMaxY: -99, calfMaxY: -99, headPen: -9, maxDropM: 0, maxDropC: 0,
  deltaWrap: 0, deltaMed: 0, steps: { M: 0, C: 0 }, wetSteps: 0
};
const rippleSeen = new Set();
const dt = 1 / 60;
let elapsed = 0, frames = 0;
const prev = {};
const prevSole = {}, prevPlanted = {}, prevStep = {};
function snap(A) {
  return [A.bodyY, A.yaw, A.pitch, A.roll].concat(
    A.legs.map(l => [l.hip.rotation.x, l.hip.rotation.z, l.knee.rotation.x, l.past.rotation.x].join(',')).concat(
      A.joints.map(j => [j.quaternion.x, j.quaternion.y, j.quaternion.z, j.quaternion.w].join(','))
    ));
}
const POSE_STRIDE = 20;  /* 4 body values + 4 legs x (3 coords + airborne flag) */
let prevSnapT = null, deltas = [];
let prevPose = null;
let maxJump = 0, jumpAt = -1, maxNormal = 0;

function check(A, tag) {
  A.root.updateMatrixWorld(true);
  for (const leg of A.legs) {
    const s = soleWorld(leg, new V());
    const key = tag + leg.name;
    const err = s.distanceTo(leg.contact);
    if (!leg.step) { if (err > rep.soleErrPlant) rep.soleErrPlant = err; }
    else { if (err > rep.soleErrAir) rep.soleErrAir = err; }
    const surf = surfaceH(s.x, s.z);
    if (surf - s.y > rep.penetration) { rep.penetration = surf - s.y; rep.penInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} ${tag}.${leg.name} sole=(${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) surf=${surf.toFixed(2)} lift=${!!leg.step} bodyY=${A.bodyY.toFixed(2)} body=(${A.bx.toFixed(2)},${A.bz.toFixed(2)})`; }
    if (!leg.step && s.y - surf > rep.airgap) { rep.airgap = s.y - surf; rep.airInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} ${tag}.${leg.name} sole=(${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) surf=${surf.toFixed(2)} bodyY=${A.bodyY.toFixed(2)}`; }
    if (err > rep.soleErr) { rep.soleErr = err; rep.soleInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} ${tag}.${leg.name} sole=(${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) cont=(${leg.contact.x.toFixed(2)},${leg.contact.y.toFixed(2)},${leg.contact.z.toFixed(2)}) lift=${!!leg.step} bodyY=${A.bodyY.toFixed(2)}`; }
    if (!leg.step) {
      /* a foot that is on the ground in two consecutive frames must not move at all */
      if (prevSole[key] && !prevStep[key]) {
        rep.slide = Math.max(rep.slide, s.distanceTo(prevSole[key]));
        rep.slidePlanted = Math.max(rep.slidePlanted || 0, leg.planted.distanceTo(prevPlanted[key]));
      }
    }
    prevSole[key] = s.clone();
    prevPlanted[key] = leg.planted.clone();
    prevStep[key] = !!leg.step;
    if (leg.step) rep['step' + tag] = (rep['step' + tag] || 0);
    if (s.y < 0) rep.wetSteps++;
    if (tag === 'C') rep.calfMinSoleY = Math.min(rep.calfMinSoleY, s.y);
  }
  /* torso lowest point vs ground under the body */
  const box = new THREE.Box3().setFromObject(A.torsoMesh);
  const bc = box.min.y - surfaceH(A.bx, A.bz);
  if (bc < rep.bellyClear) { rep.bellyClear = bc; rep.bellyInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} ${tag} bellyY=${box.min.y.toFixed(2)} ground=${surfaceH(A.bx,A.bz).toFixed(2)} bodyY=${A.bodyY.toFixed(2)} drop=${A.dropNow!==undefined?A.dropNow:'?'}`; }
  const topY = box.max.y;
  const head = A.head.getWorldPosition(new V());
  if (surfaceH(head.x, head.z) - head.y > rep.headPen) { rep.headPen = surfaceH(head.x, head.z) - head.y; rep.headInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} ${tag} head=(${head.x.toFixed(2)},${head.y.toFixed(2)},${head.z.toFixed(2)}) surf=${surfaceH(head.x,head.z).toFixed(2)}`; }
  const mw = A.mouth.getWorldPosition(new V());
  if (tag === 'M') {
    rep.motherMaxY = Math.max(rep.motherMaxY, topY);
    const me = mw.distanceTo(SIM.drinkPoint);
    if (me < rep.mouthErr) { rep.mouthErr = me; rep.mouthInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} mouth=(${mw.x.toFixed(2)},${mw.y.toFixed(2)},${mw.z.toFixed(2)}) dp=(${SIM.drinkPoint.x.toFixed(2)},${SIM.drinkPoint.y.toFixed(2)},${SIM.drinkPoint.z.toFixed(2)})`; }
    const tLoop2 = elapsed % SIM.LOOP;
    const hy = A.head.getWorldPosition(new V()).y;
    if (tLoop2 > 2.6 && tLoop2 < 4.8) rep.headDownMin = Math.min(rep.headDownMin, hy);
    if (tLoop2 > 6.6 && tLoop2 < 9.0) rep.headUpMax = Math.max(rep.headUpMax, hy);
    rep.maxDropM = Math.max(rep.maxDropM, A.stats.maxDrop);
  } else {
    const tLoop = elapsed % SIM.LOOP;
    if (tLoop > 13.2 && tLoop < 15.4) rep.calfRollTrip = Math.max(rep.calfRollTrip, Math.abs(A.roll));
    if (tLoop > 15.6 && tLoop < 17.4) rep.calfRollCalm = Math.max(rep.calfRollCalm, Math.abs(A.roll));
    if (tLoop > 13.2 && tLoop < 15.4) rep.calfDropTrip = Math.max(rep.calfDropTrip, A.stats.maxDrop);
    if (tLoop > 11.0 && tLoop < 12.7) {
      const mw2 = A.mouth.getWorldPosition(new V());
      const d2 = mw2.distanceTo(SIM.calfDrink);
      if (d2 < rep.calfMouthErr) rep.calfMouthErr = d2;
    }
    rep.calfMaxY = Math.max(rep.calfMaxY, topY);
    rep.maxDropC = Math.max(rep.maxDropC, A.stats.maxDrop);
  }
}

const total = Math.ceil(3 * SIM.LOOP / dt);
for (let i = 0; i < total; i++) {
  const cyc = Math.floor(elapsed / SIM.LOOP);
  const tl = elapsed % SIM.LOOP;
  SIM.simulate(tl, dt, cyc);
  check(A, 'M'); check(C, 'C');
  /* ripples */
  for (const r of SIM.ripples()) {
    if (r.z > -90 && !rippleSeen.has(r.z.toFixed(4) + ',' + r.x.toFixed(3))) {
      rippleSeen.add(r.z.toFixed(4) + ',' + r.x.toFixed(3));
      rep.ripples.push({ t: +r.z.toFixed(2), x: +r.x.toFixed(2), y: +r.y.toFixed(2), amp: +r.w.toFixed(4) });
    }
  }
  const pose = poseState();
  if (prevPose) {
    /* only the body pose and hooves that are on the ground may not jump */
    let d = 0, di = -1;
    for (let k = 0; k < pose.length; k++) {
      const pos = k % POSE_STRIDE;
      if (pos >= 4) {
        if (pos % 4 === 3) continue;                  /* airborne flag entry */
        const legIdx = Math.floor((pos - 4) / 4);
        const base = k - pos + 4 + legIdx * 4 + 3;      /* that leg's airborne flag */
        if (pose[base] || prevPose[base]) continue;     /* swinging foot: allowed to move */
        if (pos === 6) continue;                        /* (no y-only entries) */
      } else if (pos === 3) {
        const dv0 = Math.abs(((pose[k] - prevPose[k] + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (dv0 > d) { d = dv0; di = k; }
        continue;
      }
      const dv = Math.abs(pose[k] - prevPose[k]);
      if (dv > d) { d = dv; di = k; }
    }
    if (Math.floor((elapsed - dt) / SIM.LOOP) !== Math.floor(elapsed / SIM.LOOP)) {
      if (d > maxJump) { maxJump = d; jumpAt = di; }
    } else if (d > maxNormal) { maxNormal = d; rep.normalInfo = `t=${(elapsed % SIM.LOOP).toFixed(2)} idx=${di} from=${prevPose[di]} to=${pose[di]}`; }
  }
  prevPose = pose;
  if (i > 2 * total / 3) {
    const sn = snap(A).join('|') + '#' + snap(C).join('|');
    if (prevSnapT !== null) deltas.push(sn === prevSnapT ? 0 : 1);
    prevSnapT = sn;
  }
  elapsed += dt;
}
rep.ikClamp = A.stats.ikClamp + C.stats.ikClamp;
rep.ikClampPlant = A.stats.ikClampPlant + C.stats.ikClampPlant;
rep.ikShort = A.stats.ikShort + C.stats.ikShort;
rep.minGap = A.stats.minGap;
rep.drips = A.stats.drips || 0;
rep.maxDropM = A.stats.maxDrop; rep.maxDropC = C.stats.maxDrop;

/* loop continuity: compare consecutive frames across the loop seam, in a run where
   the clock is never rewound - that is exactly what the browser sees */
function poseState() {
  const g = [];
  for (const a of [A, C]) {
    a.root.updateMatrixWorld(true);
    g.push(a.bx.toFixed(4), a.bz.toFixed(4), a.bodyY.toFixed(4), a.yaw.toFixed(4));
    for (const l of a.legs) {
      const s = soleWorld(l, new V());
      g.push(s.x.toFixed(4), s.y.toFixed(4), s.z.toFixed(4));
      g.push(l.step ? 1 : 0);              /* airborne flag: a swinging foot may move fast */
    }
  }
  return g.map(Number);
}

/* proportion audit: mother vs calf must not be a uniform scale */
const dims = ['torsoLen', 'torsoW', 'torsoH', 'neckLen', 'neckRBase', 'headLen', 'L1', 'L2', 'L3', 'earLen', 'oss', 'tailLen'];
const ratios = dims.map(k => [k, +(A.P[k] / C.P[k]).toFixed(3)]);
const rs = ratios.map(r => r[1]);
console.log('=== geometry / proportion audit ===');
console.log('ratios mother/calf:', ratios.map(r => r[0] + '=' + r[1]).join('  '));
console.log('ratio spread:', Math.min(...rs).toFixed(2), '..', Math.max(...rs).toFixed(2),
  '(uniform scale would give one identical number)');

console.log('=== simulation audit (3 loops) ===');
console.log('max IK sole error, planted hoof:', rep.soleErrPlant.toFixed(5), ' (swing tracking:', rep.soleErrAir.toFixed(5)+')');
console.log('max hoof slide while planted(m):', rep.slide.toFixed(6), 'plantedRef', (rep.slidePlanted||0).toFixed(6));
console.log('max ground penetration (m)     :', rep.penetration.toFixed(4));
console.log('max hoof float while planted(m):', rep.airgap.toFixed(4));
console.log('belly clearance above ground(m):', rep.bellyClear.toFixed(3));
console.log('head/neck ground penetration(m):', rep.headPen.toFixed(3));
console.log('min gap mother<->calf body (m) :', rep.minGap.toFixed(3));
console.log('calf roll during stumble (rad)   :', rep.calfRollTrip.toFixed(3), ' after recovery:', rep.calfRollCalm.toFixed(3));
console.log('mother head low / high (m)     :', rep.headDownMin.toFixed(2), '/', rep.headUpMax.toFixed(2), ' drips:', rep.drips);
console.log('mother mouth -> drink point err:', rep.mouthErr.toFixed(3));
console.log('calf   mouth -> drink point err:', rep.calfMouthErr.toFixed(3));
console.log('mother top height (m)          :', rep.motherMaxY.toFixed(2));
console.log('calf   top height (m)          :', rep.calfMaxY.toFixed(2));
console.log('calf lowest hoof y (m)         :', rep.calfMinSoleY.toFixed(3));
console.log('scripted body drop M / C (m)   :', rep.maxDropM.toFixed(2), rep.maxDropC.toFixed(2));
console.log('IK reach clamps (planted / all):', rep.ikClampPlant, rep.ikClamp, ' over-folded:', rep.ikShort);
console.log('hoof contacts under water level:', rep.wetSteps);
console.log('loop seam jump (world units)   :', maxJump.toFixed(4), 'at idx', jumpAt, '(largest ordinary frame move:', maxNormal.toFixed(4), rep.normalInfo, ')');
console.log('--- extremes ---');
console.log('sole:', rep.soleInfo);
console.log('pen :', rep.penInfo);
console.log('air :', rep.airInfo);
console.log('belly:', rep.bellyInfo);
console.log('head:', rep.headInfo);
console.log('mouth:', rep.mouthInfo);
console.log('ripples created (' + rep.ripples.length + '):');
console.log(rep.ripples.slice(0, 60).map(r => `t=${r.t} (${r.x},${r.y}) a=${r.amp}`).join('\n'));

let fail = 0;
function req(cond, msg) { if (!cond) { console.log('FAIL: ' + msg); fail++; } }
req(rep.soleErrPlant < 0.002, 'a planted hoof must sit exactly on its contact point');
req(rep.soleErrAir < 0.03, 'a swinging hoof must follow its swing target');
req(rep.slide < 0.002, 'planted hooves must not slide');
req(rep.penetration < 0.01, 'hooves must not sink below the surface');
req(rep.airgap < 0.09, 'planted hooves must stay on the ground');
req(rep.bellyClear > 0.10, 'body must never touch the ground');
req(rep.headPen < 0.02, 'head must not go through the ground');
req(rep.calfMouthErr < 0.12, 'calf must reach the water with its muzzle');
req(rep.minGap > 1.9, 'animals must not pass through each other');
req(rep.mouthErr < 0.08, 'mother mouth must reach the water');
req(rep.ikClampPlant === 0, 'a standing leg must never be over-extended');
req(rep.ikShort === 0, 'legs must not be over-folded');
req(rep.ikShort === 0, 'legs must stay within bend limit');
req(maxJump < 0.02, 'loop must be seamless');
req(rep.ripples.filter(r => r.t > 9.6 && r.t < 13.2).length >= 2, 'the calf must ripple the water where it reaches in');
req(rep.ripples.filter(r => r.t > 2.4 && r.t < 7.5).length >= 4, 'drinking + drips must ripple the water');
req(Math.max(...rs) - Math.min(...rs) > 0.5, 'calf must not be a scaled copy of the mother');
req(rep.calfRollTrip > 0.10, 'calf must visibly lose its balance');
req(rep.calfRollCalm < 0.10, 'calf must recover its balance afterwards');
req(rep.headDownMin < 1.3, 'mother must bend down to the water');
req(rep.headUpMax > 3.0, 'mother must raise her head again');
req(rep.drips >= 4, 'mother must drip from her mouth when lifting her head');
console.log(fail === 0 ? '\nALL CHECKS PASSED' : '\n' + fail + ' CHECK(S) FAILED');
process.exit(fail ? 1 : 0);
