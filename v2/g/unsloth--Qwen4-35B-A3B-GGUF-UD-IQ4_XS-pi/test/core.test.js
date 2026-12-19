/* Headless validation of the giraffe animation core. Run: node test/core.test.js */
'use strict';
const C = require('../core.js');
const U = C.utils;

let failures = 0, warnings = 0;
function ok(cond, msg) {
  if (!cond) { failures++; console.error('FAIL: ' + msg); }
  else console.log('ok  : ' + msg);
}
function warn(cond, msg) {
  if (!cond) { warnings++; console.warn('WARN: ' + msg); }
}
function near(a, b, eps) { return Math.abs(a - b) <= eps; }

const { MOTHER, CALF, LOOP, WATER_Y } = C;
const N = 1920; // sample every 10 ms

// ---------------------------------------------------------------- 1. loop continuity
{
  const a0 = C.animalState(MOTHER, 0), a1 = C.animalState(MOTHER, LOOP);
  let dp = U.vlen(U.vsub(a0.pos, a1.pos));
  let dyaw = Math.abs(U.wrapAngle(a0.yaw - a1.yaw));
  let df = 0;
  for (let i = 0; i < 4; i++) df = Math.max(df, U.vlen(U.vsub(a0.feet[i].pos, a1.feet[i].pos)));
  let dm = U.vlen(U.vsub(a0.muzzle, a1.muzzle));
  ok(dp < 0.02, `mother loop continuity: body Δ=${dp.toFixed(4)}m`);
  ok(dyaw < 0.02, `mother loop continuity: yaw Δ=${dyaw.toFixed(4)}rad`);
  ok(df < 0.03, `mother loop continuity: feet Δ=${df.toFixed(4)}m`);
  ok(dm < 0.05, `mother loop continuity: muzzle Δ=${dm.toFixed(4)}m`);

  const c0 = C.animalState(CALF, 0), c1 = C.animalState(CALF, LOOP);
  let dpc = U.vlen(U.vsub(c0.pos, c1.pos));
  let dyc = Math.abs(U.wrapAngle(c0.yaw - c1.yaw));
  let dfc = 0;
  for (let i = 0; i < 4; i++) dfc = Math.max(dfc, U.vlen(U.vsub(c0.feet[i].pos, c1.feet[i].pos)));
  ok(dpc < 0.02, `calf loop continuity: body Δ=${dpc.toFixed(4)}m`);
  ok(dyc < 0.02, `calf loop continuity: yaw Δ=${dyc.toFixed(4)}rad`);
  ok(dfc < 0.03, `calf loop continuity: feet Δ=${dfc.toFixed(4)}m`);
}

// ---------------------------------------------------------------- 2. muzzle reaches the water while drinking
{
  let minY = 1e9, maxY = -1e9, minR = 1e9, maxR = 0, aboveGround = true;
  for (let t = 7.15; t <= 10.15; t += 0.02) {
    const m = C.animalState(MOTHER, t).muzzle;
    const r = Math.hypot(m[0], m[2]);
    minY = Math.min(minY, m[1]); maxY = Math.max(maxY, m[1]);
    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    if (m[1] < C.terrainH(m[0], m[2]) + 0.015) aboveGround = false;
  }
  ok(minY > WATER_Y - 0.10 && maxY < WATER_Y + 0.16,
    `muzzle stays at water level while drinking: y∈[${minY.toFixed(3)},${maxY.toFixed(3)}] water=${WATER_Y}`);
  ok(maxR < 3.95, `muzzle over the water: max r=${maxR.toFixed(2)} (waterline ~3.75, disc 4.2)`);
  ok(minR > 2.0, `muzzle not too deep: min r=${minR.toFixed(2)}`);
  ok(aboveGround, 'muzzle never below terrain while drinking');
}

// ---------------------------------------------------------------- 3. neck & head above ground everywhere
{
  let worst = 1e9, worstT = -1;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    for (const an of [MOTHER, CALF]) {
      const st = C.animalState(an, t);
      // sample the neck chain base->knee->end
      for (let k = 0; k <= 8; k++) {
        const f = k / 8;
        const p = f < 0.5
          ? U.vlerp(st.neck.base, st.neck.knee, f * 2)
          : U.vlerp(st.neck.knee, st.neck.end, (f - 0.5) * 2);
        const clr = p[1] - C.terrainH(p[0], p[2]);
        if (clr < worst) { worst = clr; worstT = t; }
      }
    }
  }
  ok(worst > 0.02, `neck chain never clips ground: min clearance ${worst.toFixed(3)}m at t=${worstT.toFixed(2)}`);
}

// ---------------------------------------------------------------- 4. leg IK reachable + feet on ground
{
  let worstOver = 0, worstUnder = 0, floatFoot = 0;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    for (const an of [MOTHER, CALF]) {
      const st = C.animalState(an, t);
      const q = U.eulerToMat(st.pitch, st.yaw, st.roll);
      const hips = an.hipF.concat(an.hipH);
      for (let l = 0; l < 4; l++) {
        const hipW = U.vadd(st.pos, U.matApplyRot(q, hips[l]));
        const foot = st.feet[l].pos;
        const d = U.vlen(U.vsub(foot, hipW));
        const L1 = an.legL1, L2 = an.legL2;
        worstOver = Math.max(worstOver, d - (L1 + L2));
        worstUnder = Math.max(worstUnder, (Math.abs(L1 - L2)) - d);
        const g = C.terrainH(foot[0], foot[2]);
        if (st.feet[l].planted && Math.abs(foot[1] - (g + 0.02)) > 0.001) floatFoot++;
        if (foot[1] < g - 0.001) floatFoot++;
      }
    }
  }
  ok(worstOver < 0.005, `legs never over-extended: worst ${worstOver.toFixed(4)}m`);
  ok(worstUnder < 0.02, `legs never over-compressed: worst ${worstUnder.toFixed(4)}m`);
  ok(floatFoot === 0, `feet always on/planted correctly (violations: ${floatFoot})`);
}

// ---------------------------------------------------------------- 5. no foot sliding during stance
{
  // a planted foot must keep the exact same world position across the stance
  let slide = 0, worstSlide = 0;
  for (const an of [MOTHER, CALF]) {
    for (let l = 0; l < 4; l++) {
      let prev = null, prevT = -1;
      for (let i = 0; i < N; i++) {
        const t = i * LOOP / N;
        const f = C.footTarget(an, l, t);
        if (f.planted) {
          if (prev && near(t, prevT + LOOP / N, 1e-9) && U.vlen(U.vsub(f.pos, prev)) > 0.004) {
            // allowed only during scripted re-plant/blend windows for the mother
            const tt = ((t % LOOP) + LOOP) % LOOP;
            const isScripted = an === MOTHER && (
              (tt >= C.T_ARRIVE && tt < C.T_ARRIVE + 1.2) ||
              (tt >= C.T_STOP_END && tt < C.T_STOP_END + 0.65));
            if (!isScripted) { slide++; worstSlide = Math.max(worstSlide, U.vlen(U.vsub(f.pos, prev))); }
          }
          prev = f.pos; prevT = t;
        } else prev = null;
      }
    }
  }
  ok(slide === 0, `no sliding during stance (violations: ${slide}, worst ${worstSlide.toFixed(4)}m)`);
}

// ---------------------------------------------------------------- 6. animals never intersect
{
  let minD = 1e9, minT = -1;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    const m = C.animalState(MOTHER, t), c = C.animalState(CALF, t);
    const d = U.vlen(U.vsub(m.pos, c.pos));
    if (d < minD) { minD = d; minT = t; }
  }
  ok(minD > 1.0, `mother-calf body distance always safe: min ${minD.toFixed(2)}m at t=${minT.toFixed(2)}`);

  // calf muzzle / mother body, and mother muzzle vs calf body
  let minMC = 1e9;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    const m = C.animalState(MOTHER, t), c = C.animalState(CALF, t);
    minMC = Math.min(minMC, U.vlen(U.vsub(m.muzzle, c.pos)), U.vlen(U.vsub(c.muzzle, m.pos)));
  }
  ok(minMC > 0.8, `muzzle-to-body clearance: min ${minMC.toFixed(2)}m`);
}

// ---------------------------------------------------------------- 7. bodies never clip the ground
{
  let worst = 1e9;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    for (const an of [MOTHER, CALF]) {
      const st = C.animalState(an, t);
      const bellyLocalY = an.bodyC[1] - an.bodyR[1];
      const q = U.eulerToMat(st.pitch, st.yaw, st.roll);
      const bellyW = U.vadd(st.pos, U.matApplyRot(q, [an.bodyC[0], bellyLocalY, an.bodyC[2]]));
      // worst-case terrain under the belly footprint
      let gmax = -1e9;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        gmax = Math.max(gmax, C.terrainH(bellyW[0] + dx * an.bodyR[2] * 0.6, bellyW[2] + dz * an.bodyR[2] * 0.6));
      }
      worst = Math.min(worst, bellyW[1] - gmax);
    }
  }
  ok(worst > 0.15, `bellies clear the ground: min ${worst.toFixed(2)}m`);
}

// ---------------------------------------------------------------- 8. calf stays out of the water
{
  let minR = 1e9;
  for (let i = 0; i < N; i++) {
    const t = i * LOOP / N;
    const c = C.animalState(CALF, t);
    for (const f of c.feet) minR = Math.min(minR, Math.hypot(f.pos[0], f.pos[2]));
    minR = Math.min(minR, Math.hypot(c.pos[0], c.pos[2]) - 0.7);
  }
  ok(minR > 4.6, `calf never near the water: min radius ${minR.toFixed(2)}m`);
}

// ---------------------------------------------------------------- 9. stumble happens and recovers
{
  const e0 = C.calfStumble(C.T_STUMBLE - 1.0);
  let peak = 0, peakT = -1;
  for (let t = 0; t < LOOP; t += 0.01) {
    const e = C.calfStumble(t);
    if (e.pitch > peak) { peak = e.pitch; peakT = t; }
  }
  ok(peak > 0.24, `calf stumble lurch present: peak pitch ${peak.toFixed(2)}rad at t=${peakT.toFixed(2)}s`);
  const after = C.calfStumble(peakT + 3.0);
  ok(Math.abs(after.pitch) < 0.01 && Math.abs(after.sink) < 0.01, 'calf fully recovers after the stumble');
  ok(C.T_STUMBLE > 11.5 && C.T_STUMBLE < 16, `stumble occurs while following (t=${C.T_STUMBLE.toFixed(2)}s)`);
}

// ---------------------------------------------------------------- 10. waterhole geometry sanity
{
  let edgeMin = 1e9, innerMax = -1e9;
  for (let a = 0; a < 360; a += 3) {
    const r1 = 4.2, r2 = 3.6;
    const h1 = C.terrainH(r1 * Math.cos(a * Math.PI / 180), r1 * Math.sin(a * Math.PI / 180));
    const h2 = C.terrainH(r2 * Math.cos(a * Math.PI / 180), r2 * Math.sin(a * Math.PI / 180));
    edgeMin = Math.min(edgeMin, h1);
    innerMax = Math.max(innerMax, h2);
  }
  ok(edgeMin > WATER_Y + 0.04, `water disc edge buried in shore: min edge h=${edgeMin.toFixed(3)} > water ${WATER_Y}`);
  ok(innerMax < WATER_Y - 0.02, `waterhole interior submerged: max inner h=${innerMax.toFixed(3)}`);
}

// ---------------------------------------------------------------- 11. speeds stay walk-like
{
  let vmax = 0;
  let prevS = C.motherSExt(0);
  for (let i = 1; i <= N; i++) {
    const t = i * LOOP / N;
    const s = C.motherSExt(t);
    vmax = Math.max(vmax, Math.abs(s - prevS) / (LOOP / N));
    prevS = s;
  }
  warn(vmax < 3.9, `mother peak speed ${vmax.toFixed(2)} m/s (walk-like)`);
  ok(vmax < 4.6, `mother peak speed bounded: ${vmax.toFixed(2)} m/s`);
}

// ---------------------------------------------------------------- 12. effects schedule
{
  ok(C.rippleEvents.length >= 10, `ripple events scheduled: ${C.rippleEvents.length}`);
  let bad = 0;
  for (const ev of C.dripEvents) {
    if (Math.hypot(ev.ix, ev.iz) > 4.1) bad++;
    if (ev.t0 + ev.tf > LOOP) bad++;
    if (ev.p0[1] < C.WATER_Y + 0.05) bad++;
  }
  ok(bad === 0, `all ${C.dripEvents.length} drips land in the water within the loop`);
  const rips = C.activeRipples(8.0);
  ok(rips.length > 0, 'ripples active during drinking');
  const drips = C.activeDrips(10.6);
  ok(drips.length > 0, 'drips active after the head lift');
}

// ---------------------------------------------------------------- 13. drink spot & path sanity
{
  const L = MOTHER.path.length;
  ok(C.S_DRINK > 0.3 * L && C.S_DRINK < 0.62 * L, `drink spot at ${ (C.S_DRINK / L * 100).toFixed(1) }% of the loop`);
  const p = C.motherPath.pointAt(C.S_DRINK);
  const r = Math.hypot(p[0], p[2]);
  ok(r > 5.0 && r < 6.2, `mother stands at the water's edge: r=${r.toFixed(2)}m`);
  ok(Math.abs(MOTHER.stride - L / MOTHER.strideN) < 1e-9 && MOTHER.strideN === Math.round(MOTHER.strideN),
    `mother stride divides the loop exactly (${MOTHER.strideN} cycles)`);
  ok(Math.abs(CALF.stride - C.calfPath.length / CALF.strideN) < 1e-9 && CALF.strideN === Math.round(CALF.strideN),
    `calf stride divides its loop exactly (${CALF.strideN} cycles)`);
}

console.log(`\n${failures === 0 ? 'ALL TESTS PASSED' : failures + ' FAILURES'} (${warnings} warnings)`);
process.exit(failures === 0 ? 0 : 1);
