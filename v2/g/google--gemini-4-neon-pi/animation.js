// 20-second seamless choreography, zero-slide cyclic footstep planner, calf stumble, mother drinking splay, ripples & drips
(function (global) {
  'use strict';

  const LOOP_DURATION = 20.0;

  function smoothstep(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }

  function quintic(t) {
    const u = Math.max(0, Math.min(1, t));
    return u * u * u * (10 + u * (-15 + 6 * u));
  }

  function wrapTime(t) {
    return ((t % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(a, b, t) {
    return a + wrapAngle(b - a) * t;
  }

  /**
   * Builds a closed smooth savanna walking loop + timing profile for an animal.
   */
  function createLoopPath(controlPts, stopStart, stopEnd, drinkYaw, stumbleSlow) {
    const curve = new THREE.CatmullRomCurve3(
      controlPts.map((p) => new THREE.Vector3(p[0], 0, p[1])),
      true,
      'centripetal',
      0.5
    );
    const totalLength = curve.getLength();

    // Build smooth speed profile v(t) on [0, 20) that is 0 during [stopStart, stopEnd]
    // and smoothly accelerates/decelerates outside the stop, normalized so integral(v) = 1.0 (one full loop!).
    const SAMPLES = 800;
    const dt = LOOP_DURATION / SAMPLES;
    const rawSpeed = new Float32Array(SAMPLES + 1);
    const cumU = new Float32Array(SAMPLES + 1);

    let integral = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      const t = i * dt;
      let v = 1.0;
      if (t >= stopStart && t <= stopEnd) {
        v = 0.0;
      } else if (t > stopStart - 1.1 && t < stopStart) {
        v = 1.0 - smoothstep(stopStart - 1.1, stopStart, t);
      } else if (t > stopEnd && t < stopEnd + 1.2) {
        v = smoothstep(stopEnd, stopEnd + 1.2, t);
      }
      // Realistic brief momentum dip when the calf stumbles on the uneven slope (t ≈ 3.0..3.7s)
      if (stumbleSlow && t > 2.9 && t < 3.85) {
        const dip = Math.exp(-Math.pow((t - 3.35) / 0.24, 2));
        v *= Math.max(0.28, 1.0 - dip * 0.70);
      }
      rawSpeed[i] = v;
      if (i > 0) {
        integral += 0.5 * (rawSpeed[i - 1] + rawSpeed[i]) * dt;
      }
      cumU[i] = integral;
    }
    for (let i = 0; i <= SAMPLES; i++) {
      cumU[i] /= integral;
      rawSpeed[i] = (rawSpeed[i] / integral) * totalLength; // meters per second
    }

    // Shift curve parameter so that the drinking control point (index 2 in our layout) aligns with uStop!
    const uAtStop = cumU[Math.round((stopStart / LOOP_DURATION) * SAMPLES)];
    // Find arc-length fraction of controlPts[2] (the drinking bank)
    let bestCurveU = 0;
    let bestD = 1e9;
    const drinkPt = new THREE.Vector3(controlPts[2][0], 0, controlPts[2][1]);
    for (let i = 0; i < 400; i++) {
      const cu = i / 400;
      const p = curve.getPointAt(cu);
      const d = p.distanceToSquared(drinkPt);
      if (d < bestD) {
        bestD = d;
        bestCurveU = cu;
      }
    }
    const uOffset = (bestCurveU - uAtStop + 1.0) % 1.0;

    function sample(tRaw) {
      const t = wrapTime(tRaw);
      const fi = (t / LOOP_DURATION) * SAMPLES;
      const i0 = Math.floor(fi) % SAMPLES;
      const i1 = (i0 + 1) % SAMPLES;
      const frac = fi - Math.floor(fi);

      let u0 = cumU[i0];
      let u1 = i1 === 0 ? 1.0 : cumU[i1];
      const uNorm = u0 + (u1 - u0) * frac;
      const speed = rawSpeed[i0] + (rawSpeed[i1] - rawSpeed[i0]) * frac;

      const curveU = (uNorm + uOffset) % 1.0;
      const pos = curve.getPointAt(curveU);
      const tan = curve.getTangentAt(curveU);
      let yaw = Math.atan2(tan.x, tan.z);

      // Smoothly turn body heading to face straight into the waterhole while drinking!
      if (drinkYaw !== null && drinkYaw !== undefined) {
        const turnIn = smoothstep(stopStart - 1.0, stopStart + 0.35, t);
        const turnOut = 1.0 - smoothstep(stopEnd - 0.25, stopEnd + 1.25, t);
        const faceWaterW = turnIn * turnOut;
        yaw = lerpAngle(yaw, drinkYaw, faceWaterW);
      }

      return {
        x: pos.x,
        z: pos.z,
        yaw: yaw,
        speed: speed,
        arcDist: uNorm * totalLength,
        uNorm: uNorm,
      };
    }

    return {
      curve,
      totalLength,
      stopStart,
      stopEnd,
      sample,
    };
  }

  /**
   * Computes exact world foot position from animal state + local stance offset (left +X, forward +Z).
   */
  function worldFootAt(state, localX, localZ) {
    const T = global.SavannaTerrain;
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);
    // Forward = (sinY, cosY), Left (+X) = (cosY, -sinY)
    const wx = state.x + cosY * localX + sinY * localZ;
    const wz = state.z - sinY * localX + cosY * localZ;
    const wy = T.getTerrainHeight(wx, wz);
    const normal = T.getTerrainNormal(wx, wz, new THREE.Vector3());
    return { x: wx, y: wy, z: wz, normal };
  }

  /**
   * Precomputes a mathematically zero-slide cyclic footstep schedule for all 4 legs over [0, 20s).
   * Supports:
   *  - Authentic giraffe pacing gait (ipsilateral hind-before-front)
   *  - Mother's sequential outward/inward front-leg splay steps for drinking (zero slide!)
   *  - Calf's downhill stumble + hurried balance-recovery catch steps (zero slide!)
   */
  function buildCyclicFootsteps(path, profile, config) {
    const N = config.strides;
    const strideLen = path.totalLength / N;

    // Giraffe pacing gait phases: Left Hind -> Left Front -> Right Hind -> Right Front
    const gaitPhase = { BL: 0.0, FL: 0.16, BR: 0.5, FR: 0.66 };

    // Local resting hoof offsets relative to pelvis-centered body origin
    // Note: our giraffe pelvis sits at local z = profile.pelvisZ, shoulders at local z = profile.shoulderZ!
    // We anchor trajectory (state.x, state.z) at mid-body (z=0 in giraffe rest space), so:
    const restOff = {
      FL: { x:  profile.shoulderX * 1.02, z: profile.shoulderZ + 0.04 },
      FR: { x: -profile.shoulderX * 1.02, z: profile.shoulderZ + 0.04 },
      BL: { x:  profile.hipX * 1.02,      z: profile.pelvisZ - 0.04 },
      BR: { x: -profile.hipX * 1.02,      z: profile.pelvisZ - 0.04 },
    };

    // Helper: invert arcDist -> time t in [0, 20) outside the drinking stop
    function findTimeForArc(targetArc) {
      const a = ((targetArc % path.totalLength) + path.totalLength) % path.totalLength;
      // Binary search on [0, 20)
      let lo = 0;
      let hi = LOOP_DURATION;
      for (let it = 0; it < 26; it++) {
        const mid = 0.5 * (lo + hi);
        if (path.sample(mid).arcDist < a) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }

    const schedules = {};

    for (const key of ['FL', 'FR', 'BL', 'BR']) {
      const off = restOff[key];
      const steps = [];

      for (let m = 0; m < N; m++) {
        const arcCenter = ((m + gaitPhase[key]) * strideLen) % path.totalLength;
        const tCenter = findTimeForArc(arcCenter);
        const st = path.sample(tCenter);

        // Slight lead anticipation so foot plants smoothly ahead of hip/shoulder during stance
        const leadZ = st.speed > 0.25 ? Math.min(0.28, st.speed * 0.11) : 0.0;
        const wf = worldFootAt(st, off.x, off.z + leadZ);

        // Estimate swing duration based on local speed (~34% of stride period)
        const strideDur = st.speed > 0.2 ? Math.min(1.6, strideLen / st.speed) : 1.1;
        const swingDur = Math.max(0.24, Math.min(0.46, strideDur * 0.34));

        steps.push({
          tCenter: tCenter,
          tPlant: wrapTime(tCenter - strideDur * 0.32),
          swingDur: swingDur,
          x: wf.x,
          y: wf.y,
          z: wf.z,
          normal: wf.normal,
          liftHeight: profile.isCalf ? 0.17 : 0.26,
          tag: 'walk',
        });
      }

      // Sort chronologically by tCenter in [0, 20)
      steps.sort((a, b) => a.tCenter - b.tCenter);

      // Compute clean non-overlapping [tPlant, tLift] intervals from consecutive step centers
      // First, remove any walking step that lands awkwardly right inside the drinking stop window
      const cleaned = [];
      for (const s of steps) {
        if (s.tCenter > path.stopStart - 0.12 && s.tCenter < path.stopEnd + 0.18) {
          continue;
        }
        cleaned.push(s);
      }

      // Insert exact standing arrival step right at stopStart so all 4 hooves stand squarely at the bank!
      const stopState = path.sample(path.stopStart + 0.45);
      const arrivalFoot = worldFootAt(stopState, off.x, off.z);
      // Stagger arrival step slightly per leg so hooves settle naturally one by one
      const arrivalStagger = { BL: -0.45, FL: -0.22, BR: -0.10, FR: 0.12 }[key];
      cleaned.push({
        tCenter: path.stopStart + arrivalStagger,
        swingDur: 0.36,
        x: arrivalFoot.x,
        y: arrivalFoot.y,
        z: arrivalFoot.z,
        normal: arrivalFoot.normal,
        liftHeight: profile.isCalf ? 0.14 : 0.20,
        tag: 'arrive',
      });

      // MOTHER'S SEQUENTIAL DRINKING SPLAY STEPS (zero slide!)
      if (config.drinkSplay && (key === 'FL' || key === 'FR')) {
        const side = key === 'FL' ? 1 : -1;
        const splayState = path.sample((path.stopStart + path.stopEnd) * 0.5);
        // Wide splayed front stance on the damp bank (+0.96m lateral, +0.26m forward toward water!)
        const splayFoot = worldFootAt(splayState, side * 0.96, off.z + 0.28);

        // Step OUT sequentially: FL at 5.45s, FR at 5.95s
        const tOut = key === 'FL' ? path.stopStart + 0.35 : path.stopStart + 0.85;
        cleaned.push({
          tCenter: tOut,
          swingDur: 0.46,
          x: splayFoot.x,
          y: splayFoot.y,
          z: splayFoot.z,
          normal: splayFoot.normal,
          liftHeight: 0.20,
          tag: 'splayOut',
        });

        // Step BACK IN sequentially before walking away: FL at 10.95s, FR at 11.45s
        const exitState = path.sample(path.stopEnd + 0.05);
        const returnFoot = worldFootAt(exitState, off.x, off.z);
        const tIn = key === 'FL' ? path.stopEnd - 0.95 : path.stopEnd - 0.45;
        cleaned.push({
          tCenter: tIn,
          swingDur: 0.46,
          x: returnFoot.x,
          y: returnFoot.y,
          z: returnFoot.z,
          normal: returnFoot.normal,
          liftHeight: 0.20,
          tag: 'splayIn',
        });
      }

      // CALF'S STUMBLE + HURRIED BALANCE-RECOVERY STEPS (zero slide!)
      if (config.stumble) {
        // Stumble occurs around t = 3.00s .. 4.30s on the uneven downward slope!
        // Only replace regular steps strictly inside the stumble window per leg
        const winStart = (key === 'FL' || key === 'FR') ? 2.86 : 2.98;
        for (let i = cleaned.length - 1; i >= 0; i--) {
          if (cleaned[i].tCenter >= winStart && cleaned[i].tCenter <= 4.28) {
            cleaned.splice(i, 1);
          }
        }

        if (key === 'FL') {
          // 1. FL trips/plants awkwardly short on the uneven dip lip at t=3.02s (stays LOCKED while knee buckles!)
          const st1 = path.sample(3.04);
          const f1 = worldFootAt(st1, off.x + 0.04, off.z + 0.04);
          cleaned.push({
            tCenter: 3.02,
            swingDur: 0.22,
            x: f1.x,
            y: f1.y,
            z: f1.z,
            normal: f1.normal,
            liftHeight: 0.05, // low scuffed trip!
            tag: 'stumbleTrip',
          });
          // 2. Quick corrective recovery step forward at t=3.68s
          const st2 = path.sample(3.72);
          const f2 = worldFootAt(st2, off.x + 0.14, off.z + 0.16);
          cleaned.push({
            tCenter: 3.68,
            swingDur: 0.24,
            x: f2.x,
            y: f2.y,
            z: f2.z,
            normal: f2.normal,
            liftHeight: 0.22,
            tag: 'stumbleRecover',
          });
          // 3. Smooth transition step back into normal gait at t=4.26s
          const st3 = path.sample(4.28);
          const f3 = worldFootAt(st3, off.x, off.z + 0.10);
          cleaned.push({
            tCenter: 4.26,
            swingDur: 0.24,
            x: f3.x,
            y: f3.y,
            z: f3.z,
            normal: f3.normal,
            liftHeight: 0.16,
            tag: 'walk',
          });
        } else if (key === 'FR') {
          // Hurried wide catch-step at t=3.36s to arrest the forward pitch!
          const st1 = path.sample(3.40);
          const f1 = worldFootAt(st1, off.x - 0.18, off.z + 0.24);
          cleaned.push({
            tCenter: 3.36,
            swingDur: 0.24,
            x: f1.x,
            y: f1.y,
            z: f1.z,
            normal: f1.normal,
            liftHeight: 0.21,
            tag: 'stumbleCatch',
          });
          // Quick stabilizing step at t=4.18s
          const st2 = path.sample(4.20);
          const f2 = worldFootAt(st2, off.x, off.z + 0.12);
          cleaned.push({
            tCenter: 4.18,
            swingDur: 0.26,
            x: f2.x,
            y: f2.y,
            z: f2.z,
            normal: f2.normal,
            liftHeight: 0.16,
            tag: 'walk',
          });
        } else if (key === 'BL') {
          const st1 = path.sample(3.46);
          const f1 = worldFootAt(st1, off.x + 0.08, off.z + 0.10);
          cleaned.push({
            tCenter: 3.46,
            swingDur: 0.24,
            x: f1.x,
            y: f1.y,
            z: f1.z,
            normal: f1.normal,
            liftHeight: 0.17,
            tag: 'walk',
          });
          const st2 = path.sample(4.12);
          const f2 = worldFootAt(st2, off.x + 0.04, off.z + 0.12);
          cleaned.push({
            tCenter: 4.12,
            swingDur: 0.24,
            x: f2.x,
            y: f2.y,
            z: f2.z,
            normal: f2.normal,
            liftHeight: 0.16,
            tag: 'walk',
          });
        } else if (key === 'BR') {
          const st1 = path.sample(3.15);
          const f1 = worldFootAt(st1, off.x - 0.08, off.z + 0.10);
          cleaned.push({
            tCenter: 3.15,
            swingDur: 0.24,
            x: f1.x,
            y: f1.y,
            z: f1.z,
            normal: f1.normal,
            liftHeight: 0.17,
            tag: 'walk',
          });
          const st2 = path.sample(3.96);
          const f2 = worldFootAt(st2, off.x - 0.05, off.z + 0.14);
          cleaned.push({
            tCenter: 3.96,
            swingDur: 0.25,
            x: f2.x,
            y: f2.y,
            z: f2.z,
            normal: f2.normal,
            liftHeight: 0.16,
            tag: 'walk',
          });
        }
      }

      // Sort all steps by tCenter and prune any step closer than 0.36s to its predecessor (except deliberate stumble steps)
      cleaned.sort((a, b) => a.tCenter - b.tCenter);
      const finalSteps = [];
      for (const s of cleaned) {
        if (finalSteps.length > 0) {
          const prev = finalSteps[finalSteps.length - 1];
          const gap = s.tCenter - prev.tCenter;
          if (gap < 0.34 && s.tag === 'walk') continue;
        }
        finalSteps.push(s);
      }

      // Assign exact [tLiftFromPrev, tPlant] for every step!
      // Step i plants at tPlant = s.tCenter, and its swing occupies [tPlant - swingDur, tPlant]!
      // Clamp swingDur to at most 62% of the gap to previous step so stance is always cleanly >= 38%!
      const M = finalSteps.length;
      for (let i = 0; i < M; i++) {
        const cur = finalSteps[i];
        const prev = finalSteps[(i - 1 + M) % M];
        let gap = cur.tCenter - prev.tCenter;
        if (gap <= 0) gap += LOOP_DURATION;
        cur.tPlant = wrapTime(cur.tCenter);
        cur.swingDur = Math.min(cur.swingDur, gap * 0.56);
        cur.tLiftPrev = wrapTime(cur.tPlant - cur.swingDur);
      }

      schedules[key] = finalSteps;
    }

    return schedules;
  }

  /**
   * Evaluates exact foot target (pos, normal, pitch, isPlanted) at loop time t in [0, 20).
   * GUARANTEES 0.000m foot sliding during stance and obstacle-clearing parabolic arcs during swing!
   */
  function evaluateFoot(steps, tRaw, outPos, outNorm) {
    const T = global.SavannaTerrain;
    const t = wrapTime(tRaw);
    const M = steps.length;

    // Find the last step whose tPlant <= t (cyclic)
    let prevIdx = M - 1;
    for (let i = 0; i < M; i++) {
      if (steps[i].tPlant <= t) {
        prevIdx = i;
      } else {
        break;
      }
    }
    const nextIdx = (prevIdx + 1) % M;
    const prev = steps[prevIdx];
    const next = steps[nextIdx];

    // Time remaining until next.tPlant
    let dtToNext = next.tPlant - t;
    if (dtToNext < 0) dtToNext += LOOP_DURATION;

    if (dtToNext > next.swingDur) {
      // STANCE PHASE: 100% LOCKED PLANTED! Zero sliding!
      outPos.set(prev.x, prev.y, prev.z);
      outNorm.copy(prev.normal);

      // Subtle heel-lift toe-roll only during last 0.09s before lift-off (pivoting on toe)
      const timeUntilLift = dtToNext - next.swingDur;
      const toeRoll = timeUntilLift < 0.09 ? (1.0 - timeUntilLift / 0.09) * 0.22 : 0.0;
      return { planted: true, pitch: toeRoll, swingU: 0 };
    }

    // SWING PHASE: u goes 0 (lift-off from prev) -> 1 (plant at next)
    const u = 1.0 - dtToNext / Math.max(0.001, next.swingDur);
    const s = quintic(u);

    const x = prev.x + (next.x - prev.x) * s;
    const z = prev.z + (next.z - prev.z) * s;
    const linearY = prev.y + (next.y - prev.y) * s;
    const terrainY = T.getTerrainHeight(x, z);
    const arc = Math.pow(Math.sin(u * Math.PI), 1.25) * next.liftHeight;
    const y = Math.max(linearY, terrainY) + arc;

    outPos.set(x, y, z);
    outNorm.copy(prev.normal).lerp(next.normal, s).normalize();
    // Natural hoof pitch during swing: toe tilts down at lift, levels out before landing
    const swingPitch = Math.sin(u * Math.PI) * 0.42 - Math.sin(u * Math.PI * 2) * 0.14;
    return { planted: false, pitch: swingPitch, swingU: u };
  }

  /**
   * Builds the complete coordinated Mother + Calf animation controller.
   */
  function createChoreography(mother, calf, waterSystem) {
    const T = global.SavannaTerrain;

    // 1. MOTHER'S CLOSED SAVANNA LOOP (perimeter ~20.5m, drinking bank at index 2: (-0.55, 2.38))
    const motherPts = [
      [-3.5, 5.5],   // 0: western grassy slope
      [-2.1, 3.8],   // 1: descending uneven bank toward waterhole
      [-0.55, 2.38], // 2: DRINKING BANK (firm damp shore, open deep water right ahead!)
      [2.0, 3.1],    // 3: walking away east along shoreline rise
      [3.5, 5.5],    // 4: eastern grassy hillock
      [1.5, 7.6],    // 5: southern savanna ridge
      [-1.7, 7.6],   // 6: western return curve
    ];
    // Facing straight north-northwest from (-0.55, 2.38) toward open water at (-1.15, -0.6)
    const motherDrinkYaw = Math.atan2(-1.15 - -0.55, -0.6 - 2.38);
    const motherPath = createLoopPath(motherPts, 5.15, 11.95, motherDrinkYaw, false);

    // 2. CALF'S CLOSED LOOP (follows 2.6-3.3m BEHIND mother along a slightly wider parallel savanna trail!)
    // Index 2 is the calf's waiting spot (-2.95, 3.45), 2.63m to mother's left-rear!
    // When mother departs east at 11.95s, calf departs 0.85s later (12.80s) so mother stays 2.4-3.4m ahead ALL loop!
    // 2. CALF'S CLOSED LOOP (strictly trailing behind & radially outside Mother's loop -> >= 1.9m separation EVERYWHERE!)
    const calfLoopPts = [
      [-5.6, 6.8],   // 0: outer western slope
      [-4.1, 4.9],   // 1: descending the uneven stumble dip!
      [-2.95, 3.45], // 2: STOP SPOT beside/behind mother (2.63m clear separation!)
      [-0.3, 2.75],  // 3: trails cleanly behind mother's vacated bank (mother is already 3.2m ahead!)
      [3.3, 3.1],    // 4: outer NE trail behind mother
      [6.1, 6.0],    // 5: outer eastern rise (2.6m outside mother[3.5, 5.5]!)
      [3.5, 10.1],   // 6: outer SE savanna ridge (2.9m outside mother[1.5, 7.6]!)
      [-2.7, 10.1],  // 7: outer SW return curve (2.7m outside mother[-1.7, 7.6]!)
    ];
    const calfDrinkYaw = Math.atan2(-1.6 - -2.95, -0.4 - 3.45);
    const calfPath = createLoopPath(calfLoopPts, 5.45, 12.65, calfDrinkYaw, true);

    const motherSteps = buildCyclicFootsteps(motherPath, mother.profile, {
      strides: 14,
      drinkSplay: true,
      stumble: false,
    });
    const calfSteps = buildCyclicFootsteps(calfPath, calf.profile, {
      strides: 28,
      drinkSplay: false,
      stumble: true,
    });

    // Reusable per-frame pose objects
    function makeFootState() {
      return {
        FL: { pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), pitch: 0, buckle: 0 },
        FR: { pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), pitch: 0, buckle: 0 },
        BL: { pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), pitch: 0, buckle: 0 },
        BR: { pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), pitch: 0, buckle: 0 },
      };
    }

    const mFeet = makeFootState();
    const cFeet = makeFootState();
    const mPelvis = new THREE.Vector3();
    const cPelvis = new THREE.Vector3();

    const prevMouthPos = new THREE.Vector3();
    const curMouthPos = new THREE.Vector3();
    const mouthVel = new THREE.Vector3();
    let hasPrevMouth = false;
    let lastDrinkRippleElapsed = -10;
    let lastDripElapsed = -10;
    let lastCalfRippleElapsed = -10;
    let dripCounter = 0;

    /**
     * Evaluates and applies exact poses for both Mother and Calf at loop time `t` in [0, 20),
     * and drives real-time water ripples & mouth drips using continuous `elapsed` and `dt`.
     */
    function update(elapsed, dt, forcedLoopTime) {
      const t = forcedLoopTime !== undefined ? wrapTime(forcedLoopTime) : wrapTime(elapsed);

      // =====================================================================
      // A. MOTHER POSE
      // =====================================================================
      const mState = motherPath.sample(t);
      const mP = mother.profile;

      const mEval = {};
      for (const k of ['FL', 'FR', 'BL', 'BR']) {
        mEval[k] = evaluateFoot(motherSteps[k], t, mFeet[k].pos, mFeet[k].normal);
        mFeet[k].pitch = mEval[k].pitch;
        mFeet[k].buckle = 0;
      }

      // Compute exact terrain ground under front & rear pairs for realistic slope-following posture
      const mGroundFront = 0.5 * (
        T.getTerrainHeight(mFeet.FL.pos.x, mFeet.FL.pos.z) +
        T.getTerrainHeight(mFeet.FR.pos.x, mFeet.FR.pos.z)
      );
      const mGroundRear = 0.5 * (
        T.getTerrainHeight(mFeet.BL.pos.x, mFeet.BL.pos.z) +
        T.getTerrainHeight(mFeet.BR.pos.x, mFeet.BR.pos.z)
      );

      // Splay progression (matches sequential FL/FR outward & inward steps!)
      const splayW =
        smoothstep(5.35, 6.45, t) * (1.0 - smoothstep(10.65, 11.75, t));

      // Drinking neck-lower envelope (smooth lift starting at 9.45s -> high by 10.95s so drips stream visibly!)
      const neckDownW =
        smoothstep(6.05, 7.15, t) * (1.0 - smoothstep(9.45, 10.95, t));
      // Active sipping envelope
      const sipW =
        smoothstep(7.05, 7.45, t) * (1.0 - smoothstep(9.35, 9.65, t));

      // Walking gait bob & subtle lateral weight shift (smoothly fades to 0 when standing)
      const mWalkFactor = Math.min(1.0, mState.speed / 1.4);
      const mStrideAngle = (mState.arcDist / (motherPath.totalLength / 14)) * Math.PI * 2;
      const mBob = Math.sin(mStrideAngle * 2.0) * 0.036 * mWalkFactor;
      const mRoll = Math.sin(mStrideAngle) * 0.028 * mWalkFactor;

      // Natural shoulder drop during front-leg splay (~0.48m lower so neck easily reaches water!)
      const sinY = Math.sin(mState.yaw);
      const cosY = Math.cos(mState.yaw);
      const pelvisWorldX = mState.x + sinY * mP.pelvisZ;
      const pelvisWorldZ = mState.z + cosY * mP.pelvisZ;

      // Keep pelvis stately & upright when walking (only 0.04m slight bend), dropping naturally during splay!
      const slopePitch = Math.atan2(mGroundRear - mGroundFront, mP.shoulderZ - mP.pelvisZ);
      const splayTorsoPitch = splayW * 0.36;
      const pelvisDrop = splayW * 0.16 + 0.04;

      mPelvis.set(pelvisWorldX, mGroundRear + mP.hipY - pelvisDrop + mBob, pelvisWorldZ);

      // Dynamic reach guard on ALL 4 of mother's planted legs using exact socket lateral & pitch offsets!
      const mTorsoPitch = slopePitch * 0.72 + splayTorsoPitch;
      const mMaxHind = (mP.hindL1 + mP.hindL2 + mP.hindL3) * 0.975;
      for (const hk of ['BL', 'BR']) {
        if (mEval[hk].planted) {
          const sgn = hk === 'BL' ? 1 : -1;
          const sockX = pelvisWorldX + cosY * sgn * mP.hipX;
          const sockZ = pelvisWorldZ - sinY * sgn * mP.hipX;
          const horiz = Math.hypot(mFeet[hk].pos.x - sockX, mFeet[hk].pos.z - sockZ);
          const maxVert = Math.sqrt(Math.max(0.25, mMaxHind * mMaxHind - horiz * horiz));
          const maxPelvisY = mFeet[hk].pos.y + mP.hindPastern * 0.95 + maxVert + 0.04;
          if (mPelvis.y > maxPelvisY) mPelvis.y = maxPelvisY;
        }
      }
      const mShoulderAbovePelvis =
        (mP.shoulderY - mP.hipY) * Math.cos(mTorsoPitch) -
        (mP.shoulderZ - mP.pelvisZ) * Math.sin(mTorsoPitch);
      const mShoulderX = mState.x + sinY * mP.shoulderZ;
      const mShoulderZ = mState.z + cosY * mP.shoulderZ;
      const mMaxFront = (mP.frontL1 + mP.frontL2 + mP.frontL3) * 0.975;
      for (const fk of ['FL', 'FR']) {
        if (mEval[fk].planted) {
          const sgn = fk === 'FL' ? 1 : -1;
          const sockX = mShoulderX + cosY * sgn * mP.shoulderX;
          const sockZ = mShoulderZ - sinY * sgn * mP.shoulderX;
          const horiz = Math.hypot(mFeet[fk].pos.x - sockX, mFeet[fk].pos.z - sockZ);
          const maxVert = Math.sqrt(Math.max(0.25, mMaxFront * mMaxFront - horiz * horiz));
          const maxPelvisY = mFeet[fk].pos.y + mP.frontPastern * 0.95 + maxVert - mShoulderAbovePelvis;
          if (mPelvis.y > maxPelvisY) mPelvis.y = maxPelvisY;
        }
      }

      // Gentle walking neck swing (classic giraffe rhythmic forward-back neck counterbalance!)
      const walkNeckBob = Math.sin(mStrideAngle * 2.0 - 0.6) * 0.075 * mWalkFactor;
      const lookAroundYaw = Math.sin(t * (Math.PI * 2 / LOOP_DURATION) * 2.0 + 0.5) * 0.14 * (1.0 - neckDownW);

      // Base neck pitch down toward water (exact water-kiss calibration blended purely by sipW so head lifts cleanly!)
      let mNeckPitchDown = walkNeckBob + neckDownW * 1.38;
      const mHeadPitch =
        -walkNeckBob * 0.65 -
        neckDownW * 0.28 +
        sipW * Math.sin(t * 9.5) * 0.032;
      const mJawOpen = sipW * (0.06 + 0.055 * Math.sin(t * 11.0));

      const motherPose = {
        pelvisPos: mPelvis,
        yaw: mState.yaw,
        pitch: slopePitch * 0.72 + splayTorsoPitch,
        roll: mRoll,
        spinePitch: splayW * 0.08,
        spineYaw: Math.sin(mStrideAngle) * 0.04 * mWalkFactor,
        spineRoll: -mRoll * 0.5,
        chestPitch: splayW * 0.06,
        neckPitchDown: mNeckPitchDown,
        neckYaw: lookAroundYaw,
        neckCurve: neckDownW * 0.08,
        headPitch: mHeadPitch,
        headYaw: lookAroundYaw * 0.45,
        headRoll: 0,
        jawOpen: mJawOpen,
        earPitchL: Math.sin(t * 2.2) * 0.06,
        earYawL: Math.sin(t * 1.57) * 0.12,
        earRollL: 0,
        earPitchR: Math.cos(t * 2.5) * 0.06,
        earYawR: -Math.sin(t * 1.57 + 0.8) * 0.12,
        earRollR: 0,
        tailPitch: 0.04 + mWalkFactor * 0.08,
        tailSway: Math.sin(t * (Math.PI * 2 / LOOP_DURATION) * 5.0) * 0.18 + Math.sin(t * 4.4) * 0.08,
        feet: mFeet,
      };

      mother.applyPose(motherPose);

      // Exact closed-loop water-kiss calibration ONLY while actively drinking (sipW > 0.02)
      // so her head lifts smoothly and gracefully right after t=9.65s!
      if (sipW > 0.02) {
        const targetWaterY = T.WATER_LEVEL - 0.008;
        for (let iter = 0; iter < 3; iter++) {
          mother.getMouthWorldPosition(curMouthPos);
          const dy = curMouthPos.y - targetWaterY;
          mNeckPitchDown += Math.max(-0.42, Math.min(0.42, (dy / 2.20) * sipW));
          motherPose.neckPitchDown = mNeckPitchDown;
          mother.applyPose(motherPose);
        }
      }

      // Read exact final world mouth position for ripples & falling water droplets
      mother.getMouthWorldPosition(curMouthPos);

      if (waterSystem && dt > 0) {
        if (hasPrevMouth) {
          mouthVel.subVectors(curMouthPos, prevMouthPos).divideScalar(Math.max(0.004, dt));
        } else {
          mouthVel.set(0, 0, 0);
        }

        const pondDepthAtMouth = T.WATER_LEVEL - T.getTerrainHeight(curMouthPos.x, curMouthPos.z);

        // 1. DRINKING RIPPLES where mother's muzzle touches the water!
        if (curMouthPos.y <= T.WATER_LEVEL + 0.065 && pondDepthAtMouth > 0.04) {
          if (elapsed - lastDrinkRippleElapsed > 0.32) {
            lastDrinkRippleElapsed = elapsed;
            waterSystem.addRipple(
              curMouthPos.x,
              curMouthPos.z,
              0.92,
              1.12,
              18.5,
              1.10,
              2.4
            );
          }
        }

        // 2. WATER DRIPS from mother's wet mouth as she lifts her head! (t ≈ 9.48s .. 11.65s)
        const liftDripWindow = t >= 9.48 && t <= 11.65 && curMouthPos.y > T.WATER_LEVEL + 0.04;
        if (liftDripWindow) {
          // Crisp glistening droplets streaming as lips pull up from the water, tapering naturally
          const progress = (t - 9.48) / (11.65 - 9.48);
          const dripInterval = 0.028 + progress * 0.075;
          if (elapsed - lastDripElapsed >= dripInterval) {
            lastDripElapsed = elapsed;
            dripCounter++;
            const burst = progress < 0.55 ? 2 : 1;
            for (let b = 0; b < burst; b++) {
              const jitterX = Math.sin(dripCounter * 12.7 + b * 4.1) * 0.055;
              const jitterZ = Math.cos(dripCounter * 9.3 + b * 3.7) * 0.055;
              const dropR = (0.025 - progress * 0.010) * (0.88 + (b % 2) * 0.25);
              waterSystem.emitDroplet(
                curMouthPos.x + jitterX,
                curMouthPos.y - 0.025,
                curMouthPos.z + jitterZ,
                mouthVel.x * 0.22 + jitterX * 1.6,
                Math.min(0.28, mouthVel.y * 0.16) - 0.30,
                mouthVel.z * 0.22 + jitterZ * 1.6,
                dropR,
                false
              );
            }
          }
        }

        prevMouthPos.copy(curMouthPos);
        hasPrevMouth = true;
      }

      // =====================================================================
      // B. CALF POSE (distinct lively gait + unmistakable downhill stumble & recovery!)
      // =====================================================================
      const cState = calfPath.sample(t);
      const cP = calf.profile;

      const cEval = {};
      for (const k of ['FL', 'FR', 'BL', 'BR']) {
        cEval[k] = evaluateFoot(calfSteps[k], t, cFeet[k].pos, cFeet[k].normal);
        cFeet[k].pitch = cEval[k].pitch;
        cFeet[k].buckle = 0;
      }

      const cGroundFront = 0.5 * (
        T.getTerrainHeight(cFeet.FL.pos.x, cFeet.FL.pos.z) +
        T.getTerrainHeight(cFeet.FR.pos.x, cFeet.FR.pos.z)
      );
      const cGroundRear = 0.5 * (
        T.getTerrainHeight(cFeet.BL.pos.x, cFeet.BL.pos.z) +
        T.getTerrainHeight(cFeet.BR.pos.x, cFeet.BR.pos.z)
      );

      // --- CALF STUMBLE ENVELOPE (t = 3.00s .. 4.35s) ---
      // Sharp asymmetric drop peaking at t = 3.38s (front left knee buckles low!),
      // followed by dynamic bounce-back recovery & proud head shake around t = 3.85s..4.35s!
      let stumbleDrop = 0;
      let stumblePitch = 0;
      let stumbleRoll = 0;
      let stumbleNeckWhip = 0;
      let stumbleTailFlare = 0;
      let recoveryShake = 0;

      if (t >= 2.95 && t <= 4.45) {
        // Primary buckle peak around t=3.36s
        const rise = smoothstep(2.98, 3.32, t);
        const recover = 1.0 - smoothstep(3.42, 3.98, t);
        const buckleEnv = rise * recover;

        // Secondary smaller wobble at t=3.78s as FR catches weight
        const wobble2 = Math.exp(-Math.pow((t - 3.76) / 0.16, 2)) * 0.35;

        stumbleDrop = buckleEnv * 0.28 + wobble2 * 0.08;
        stumblePitch = buckleEnv * 0.44 + wobble2 * 0.14;
        stumbleRoll = buckleEnv * 0.22 - wobble2 * 0.12;
        // Neck pitches sharply forward-down on stumble, then whips upward during recovery!
        const whipUp = Math.exp(-Math.pow((t - 3.92) / 0.22, 2));
        stumbleNeckWhip = buckleEnv * 0.62 - whipUp * 0.38;
        stumbleTailFlare = buckleEnv * 0.85 + wobble2 * 0.45;
        recoveryShake = Math.exp(-Math.pow((t - 4.12) / 0.18, 2)) * Math.sin((t - 3.9) * 26.0) * 0.24;

        // Apply dramatic anatomical knee buckle to planted FL leg (hoof stays 100% planted!)
        cFeet.FL.buckle = buckleEnv * 0.92;
        cFeet.FR.buckle = wobble2 * 0.45;
      }

      // Calf curious water-sniffing while mother drinks (t ≈ 7.1s .. 10.6s)
      const calfCuriousW =
        smoothstep(7.1, 8.0, t) * (1.0 - smoothstep(9.7, 10.7, t));

      const cWalkFactor = Math.min(1.0, cState.speed / 1.2);
      const cStrideAngle = (cState.arcDist / (calfPath.totalLength / 28)) * Math.PI * 2;
      const cBob = Math.sin(cStrideAngle * 2.0) * 0.024 * cWalkFactor;
      const cRoll = Math.sin(cStrideAngle) * 0.026 * cWalkFactor;

      const cSinY = Math.sin(cState.yaw);
      const cCosY = Math.cos(cState.yaw);
      const cPelvisX = cState.x + cSinY * cP.pelvisZ;
      const cPelvisZ = cState.z + cCosY * cP.pelvisZ;
      const cSlopePitch = Math.atan2(cGroundRear - cGroundFront, cP.shoulderZ - cP.pelvisZ);

      // Keep standing calf tall & graceful, dropping sharply during stumble!
      cPelvis.set(
        cPelvisX,
        cGroundRear + cP.hipY - 0.025 - stumbleDrop * 0.42 + cBob,
        cPelvisZ
      );

      // Dynamic reach guard on ALL 4 of calf's planted legs using exact socket lateral & pitch offsets!
      const cTorsoPitch = cSlopePitch * 0.75 + stumblePitch + calfCuriousW * 0.08;
      const cMaxHind = (cP.hindL1 + cP.hindL2 + cP.hindL3) * 0.975;
      for (const hk of ['BL', 'BR']) {
        if (cEval[hk].planted) {
          const sgn = hk === 'BL' ? 1 : -1;
          const sockX = cPelvisX + cCosY * sgn * cP.hipX;
          const sockZ = cPelvisZ - cSinY * sgn * cP.hipX;
          const horiz = Math.hypot(cFeet[hk].pos.x - sockX, cFeet[hk].pos.z - sockZ);
          const maxVert = Math.sqrt(Math.max(0.12, cMaxHind * cMaxHind - horiz * horiz));
          const maxPelvisY = cFeet[hk].pos.y + cP.hindPastern * 0.95 + maxVert + 0.04;
          if (cPelvis.y > maxPelvisY) cPelvis.y = maxPelvisY;
        }
      }
      const cShoulderAbovePelvis =
        (cP.shoulderY - cP.hipY) * Math.cos(cTorsoPitch) -
        (cP.shoulderZ - cP.pelvisZ) * Math.sin(cTorsoPitch);
      const cShoulderX = cState.x + cSinY * cP.shoulderZ;
      const cShoulderZ = cState.z + cCosY * cP.shoulderZ;
      const cMaxFront = (cP.frontL1 + cP.frontL2 + cP.frontL3) * 0.975;
      for (const fk of ['FL', 'FR']) {
        if (cEval[fk].planted) {
          const sgn = fk === 'FL' ? 1 : -1;
          const sockX = cShoulderX + cCosY * sgn * cP.shoulderX;
          const sockZ = cShoulderZ - cSinY * sgn * cP.shoulderX;
          const horiz = Math.hypot(cFeet[fk].pos.x - sockX, cFeet[fk].pos.z - sockZ);
          const maxVert = Math.sqrt(Math.max(0.12, cMaxFront * cMaxFront - horiz * horiz));
          const maxPelvisY = cFeet[fk].pos.y + cP.frontPastern * 0.95 + maxVert - cShoulderAbovePelvis;
          if (cPelvis.y > maxPelvisY) cPelvis.y = maxPelvisY;
        }
      }

      // Curious calf glances toward mother while walking & lowers head gently toward shallow edge while waiting
      const cNeckYaw =
        Math.sin(t * (Math.PI * 2 / LOOP_DURATION) * 3.0) * 0.18 * (1.0 - calfCuriousW) +
        calfCuriousW * 0.26 + // glances subtly toward mother drinking beside it!
        recoveryShake * 0.7;

      const cNeckPitchDown =
        Math.sin(cStrideAngle * 2.0 - 0.4) * 0.08 * cWalkFactor +
        stumbleNeckWhip +
        calfCuriousW * 0.88; // leans head curiously down toward water/shore

      const calfPose = {
        pelvisPos: cPelvis,
        yaw: cState.yaw,
        pitch: cSlopePitch * 0.75 + stumblePitch + calfCuriousW * 0.08,
        roll: cRoll + stumbleRoll,
        spinePitch: stumblePitch * 0.25,
        spineYaw: Math.sin(cStrideAngle) * 0.06 * cWalkFactor - stumbleRoll * 0.35,
        spineRoll: -cRoll * 0.4,
        chestPitch: stumblePitch * 0.2,
        neckPitchDown: cNeckPitchDown,
        neckYaw: cNeckYaw,
        neckCurve: calfCuriousW * 0.12 - stumbleDrop * 0.25,
        neckRoll: recoveryShake * 0.5,
        headPitch: -stumbleNeckWhip * 0.35 - calfCuriousW * 0.28 + Math.sin(t * 3.14) * 0.05,
        headYaw: recoveryShake + calfCuriousW * 0.15,
        headRoll: recoveryShake * 0.45,
        jawOpen: 0,
        // Perky expressive calf ears (pin back briefly during stumble!)
        earPitchL: -stumbleTailFlare * 0.45 + Math.sin(t * 3.8) * 0.12,
        earYawL: Math.sin(t * 2.5) * 0.16,
        earRollL: -stumbleTailFlare * 0.25,
        earPitchR: -stumbleTailFlare * 0.45 + Math.cos(t * 4.1) * 0.12,
        earYawR: -Math.sin(t * 2.5 + 0.6) * 0.16,
        earRollR: stumbleTailFlare * 0.25,
        // Tail bounces enthusiastically and flares high during stumble!
        tailPitch: 0.12 + cWalkFactor * 0.16 + stumbleTailFlare * 0.78,
        tailSway: Math.sin(t * (Math.PI * 2 / LOOP_DURATION) * 7.0) * 0.24 + recoveryShake * 1.1,
        feet: cFeet,
      };

      calf.applyPose(calfPose);

      // Optional tiny ripple if calf's hoof touches the very wet shoreline edge
      if (waterSystem && dt > 0 && elapsed - lastCalfRippleElapsed > 0.6) {
        for (const k of ['FL', 'FR']) {
          const fp = cFeet[k].pos;
          if (T.getTerrainHeight(fp.x, fp.z) < T.WATER_LEVEL + 0.01 && !cEval[k].planted && cEval[k].swingU > 0.85) {
            lastCalfRippleElapsed = elapsed;
            waterSystem.addRipple(fp.x, fp.z, 0.35, 0.9, 22.0, 1.8, 3.8);
          }
        }
      }
    }

    /**
     * Automated QA verification across all 400 frames of the 20s loop (for headless verification).
     * Checks: zero stance foot slide, mother-calf separation, ground clearance, mouth-water contact, loop continuity.
     */
    function runSelfCheck() {
      const N = 400;
      let minCenterDist = 1e9;
      let worstDistT = 0;
      let minCapsuleDist = 1e9;
      let maxStanceSlide = 0;
      let worstSlideInfo = '';
      let minHoofClearance = 1e9;
      let minMotherMouthY = 1e9;
      let maxCalfStumblePitch = 0;
      let minCalfKneeDrop = 1e9;

      const prevPos = { M: {}, C: {} };
      const prevPlanted = { M: {}, C: {} };

      for (let i = 0; i <= N; i++) {
        const t = (i / N) * LOOP_DURATION;
        update(t, 0, t);

        const mL = mother.getWorldLandmarks();
        const cL = calf.getWorldLandmarks();

        // Center-to-center distance
        const cd = Math.hypot(mL.pelvis.x - cL.pelvis.x, mL.pelvis.z - cL.pelvis.z);
        if (cd < minCenterDist) {
          minCenterDist = cd;
          worstDistT = t;
        }

        // Pairwise landmark separation (pelvis, chest, head, hooves)
        const mPts = [mL.pelvis, mL.chest, mL.head, mL.mouth];
        const cPts = [cL.pelvis, cL.chest, cL.head, cL.mouth];
        for (const mp of mPts) {
          for (const cp of cPts) {
            const d = mp.distanceTo(cp);
            if (d < minCapsuleDist) minCapsuleDist = d;
          }
        }

        // Ground clearance & stance slide checks
        for (const [label, lm, steps] of [
          ['M', mL, motherSteps],
          ['C', cL, calfSteps],
        ]) {
          for (const k of ['FL', 'FR', 'BL', 'BR']) {
            const h = lm.hooves[k];
            const gy = T.getTerrainHeight(h.x, h.z);
            const clr = h.y - gy;
            if (clr < minHoofClearance) minHoofClearance = clr;

            const ev = evaluateFoot(steps[k], t, new THREE.Vector3(), new THREE.Vector3());
            if (i > 0 && ev.planted && prevPlanted[label][k]) {
              const slide = Math.hypot(h.x - prevPos[label][k].x, h.z - prevPos[label][k].z);
              if (slide > maxStanceSlide) {
                maxStanceSlide = slide;
                worstSlideInfo = label + '_' + k + '@' + t.toFixed(2);
              }
            }
            prevPos[label][k] = h.clone();
            prevPlanted[label][k] = ev.planted;
          }
        }

        if (mL.mouth.y < minMotherMouthY) minMotherMouthY = mL.mouth.y;
        if (t >= 3.0 && t <= 4.0) {
          const p = calf.bones[0].rotation.x;
          if (p > maxCalfStumblePitch) maxCalfStumblePitch = p;
          const kneeY = new THREE.Vector3().setFromMatrixPosition(calf.legs.FL.bCannon.bone.matrixWorld).y;
          const kneeClr = kneeY - T.getTerrainHeight(cL.hooves.FL.x, cL.hooves.FL.z);
          if (kneeClr < minCalfKneeDrop) minCalfKneeDrop = kneeClr;
        }
      }

      // Check exact loop closure t=0 vs t=20
      update(0, 0, 0);
      const m0 = mother.getWorldLandmarks();
      const c0 = calf.getWorldLandmarks();
      update(LOOP_DURATION, 0, LOOP_DURATION);
      const m20 = mother.getWorldLandmarks();
      const c20 = calf.getWorldLandmarks();
      const loopErr = m0.pelvis.distanceTo(m20.pelvis) + c0.pelvis.distanceTo(c20.pelvis);

      return {
        minCenterDist: +minCenterDist.toFixed(3),
        worstDistT: +worstDistT.toFixed(2),
        minCapsuleDist: +minCapsuleDist.toFixed(3),
        maxStanceSlide: +maxStanceSlide.toFixed(5),
        worstSlideInfo,
        minHoofClearance: +minHoofClearance.toFixed(4),
        minMotherMouthY: +minMotherMouthY.toFixed(3),
        maxCalfStumblePitchDeg: +(maxCalfStumblePitch * 180 / Math.PI).toFixed(1),
        minCalfKneeClearance: +minCalfKneeDrop.toFixed(3),
        loopContinuityErr: +loopErr.toFixed(5),
      };
    }

    return {
      LOOP_DURATION,
      update,
      runSelfCheck,
    };
  }

  global.GiraffeChoreography = {
    LOOP_DURATION,
    createChoreography,
  };
})(window);
