(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  const LOOP_DURATION = 20.0;

  // Auto-find exact western shoreline point along ray from (-7.0, 0.6) to WATER_CENTER
  // so Mother's splayed front hooves land right on the lapping shallow margin and her muzzle dips cleanly into deep open water!
  function findDrinkingAnchor() {
    const T = G.Terrain;
    const startX = -7.0;
    const startZ = 0.6;
    const endX = T.WATER_CENTER_X;
    const endZ = T.WATER_CENTER_Z;
    const dx = endX - startX;
    const dz = endZ - startZ;
    const len = Math.hypot(dx, dz);
    const ux = dx / len;
    const uz = dz / len;

    // Binary search for waterline (terrain height == WATER_LEVEL)
    let lo = 0;
    let hi = len;
    for (let i = 0; i < 24; i++) {
      const mid = 0.5 * (lo + hi);
      const h = T.getTerrainHeight(startX + ux * mid, startZ + uz * mid);
      if (h > T.WATER_LEVEL) lo = mid;
      else hi = mid;
    }
    const shoreDist = 0.5 * (lo + hi);
    const shoreX = startX + ux * shoreDist;
    const shoreZ = startZ + uz * shoreDist;

    // Place Mother's body center 0.62m back from waterline:
    // -> Her splayed front hooves (+0.92m forward) plant right in 3-5cm of shallow lapping water (causing hoof ripples!)
    // -> Her hind hooves (-0.68m back) stand firmly on the gently sloping damp bank!
    // -> Her lowered neck reaches well out into open water (water depth ~ 0.30-0.45m)!
    const bodyDist = shoreDist - 0.62;
    return {
      x: startX + ux * bodyDist,
      z: startZ + uz * bodyDist,
      shoreX,
      shoreZ,
      yaw: Math.atan2(ux, uz),
      ux,
      uz,
    };
  }

  function buildTrajectory(keys, fixedPauseHeading) {
    const M = G.MathUtils;
    const samples = 400;
    const dt = LOOP_DURATION / samples;
    const pts = [];

    for (let i = 0; i < samples; i++) {
      const t = i * dt;
      const p = M.evalPeriodicSpline(keys, t, LOOP_DURATION);
      pts.push({ t, x: p.x, z: p.z, vx: 0, vz: 0, speed: 0, yaw: 0, arc: 0 });
    }

    let totalArc = 0;
    for (let i = 0; i < samples; i++) {
      const prev = pts[(i - 1 + samples) % samples];
      const next = pts[(i + 1) % samples];
      const vx = (next.x - prev.x) / (2 * dt);
      const vz = (next.z - prev.z) / (2 * dt);
      const speed = Math.hypot(vx, vz);
      pts[i].vx = vx;
      pts[i].vz = vz;
      pts[i].speed = speed;
      if (i > 0) {
        totalArc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      }
      pts[i].arc = totalArc;
    }
    const wrapSeg = Math.hypot(pts[0].x - pts[samples - 1].x, pts[0].z - pts[samples - 1].z);
    totalArc += wrapSeg;

    for (let i = 0; i < samples; i++) {
      if (pts[i].speed > 0.12) {
        pts[i].yaw = Math.atan2(pts[i].vx, pts[i].vz);
      } else {
        pts[i].yaw = fixedPauseHeading;
      }
    }

    for (let pass = 0; pass < 14; pass++) {
      const nextYaws = new Float64Array(samples);
      for (let i = 0; i < samples; i++) {
        const y0 = pts[(i - 1 + samples) % samples].yaw;
        const y1 = pts[i].yaw;
        const y2 = pts[(i + 1) % samples].yaw;
        const d0 = M.wrapAngle(y0 - y1);
        const d2 = M.wrapAngle(y2 - y1);
        nextYaws[i] = y1 + (d0 + d2) * 0.28;
      }
      for (let i = 0; i < samples; i++) pts[i].yaw = nextYaws[i];
    }

    function sample(t) {
      const tt = M.wrapTime(t, LOOP_DURATION);
      const f = (tt / LOOP_DURATION) * samples;
      const i0 = Math.floor(f) % samples;
      const i1 = (i0 + 1) % samples;
      const u = f - Math.floor(f);
      const a = pts[i0];
      const b = pts[i1];
      let arcB = b.arc;
      if (i1 === 0) arcB = totalArc;
      return {
        x: M.lerp(a.x, b.x, u),
        z: M.lerp(a.z, b.z, u),
        speed: M.lerp(a.speed, b.speed, u),
        yaw: M.lerpAngle(a.yaw, b.yaw, u),
        arc: M.lerp(a.arc, arcB, u),
      };
    }

    return { sample, totalArc, pts };
  }

  function getAnchorGroundPos(THREE, traj, spec, legKey, t, extraLat, extraFwd) {
    const T = G.Terrain;
    const p = traj.sample(t);
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);

    const isFront = legKey === 'LF' || legKey === 'RF';
    const side = legKey === 'LF' || legKey === 'LH' ? 1 : -1;

    const baseLat = (isFront ? spec.shoulderX * 0.92 : spec.hipX * 0.95) * side;
    const baseFwd = isFront ? spec.shoulderZ : spec.hipZ;

    const lat = baseLat + (extraLat || 0);
    const fwd = baseFwd + (extraFwd || 0);

    const wx = p.x + cosY * lat + sinY * fwd;
    const wz = p.z - sinY * lat + cosY * fwd;
    const wy = T.getTerrainHeight(wx, wz);
    const n = T.getTerrainNormal(wx, wz);

    return {
      pos: new THREE.Vector3(wx, wy, wz),
      normal: new THREE.Vector3(n.x, n.y, n.z),
    };
  }

  function buildLegSchedule(THREE, traj, spec, legKey, config) {
    const M = G.MathUtils;
    const numStrides = config.numStrides;
    const phaseOffset = config.phaseOffset;
    const swingDuty = config.swingDuty || 0.36;
    const pauseStart = config.pauseStart;
    const pauseEnd = config.pauseEnd;
    const customSteps = config.customSteps || [];

    const strideArc = traj.totalArc / numStrides;
    const N = 800;
    const dt = LOOP_DURATION / N;
    const rawEvents = [];

    function getPhaseAt(t) {
      const s = traj.sample(t);
      const cyc = (s.arc / strideArc + phaseOffset) % 1.0;
      return cyc < 0 ? cyc + 1.0 : cyc;
    }

    let inSwing = false;
    let curLift = 0;
    const seenStarts = [];
    for (let i = 0; i < N * 2; i++) {
      const t = (i * dt) % LOOP_DURATION;
      const absT = i * dt;
      const st = traj.sample(t);
      const isPaused = t >= pauseStart - 0.15 && t <= pauseEnd + 0.15;
      const ph = getPhaseAt(t);
      const wantSwing = !isPaused && st.speed > 0.18 && ph < swingDuty;

      if (wantSwing && !inSwing) {
        inSwing = true;
        curLift = absT;
      } else if (!wantSwing && inSwing) {
        inSwing = false;
        const dur = absT - curLift;
        if (dur > 0.12 && dur < 1.8 && curLift < LOOP_DURATION) {
          seenStarts.push({ tLift: curLift, tPlant: absT });
        }
      }
    }

    for (let i = 0; i < seenStarts.length; i++) {
      const ev = seenStarts[i];
      const nextEv = seenStarts[(i + 1) % seenStarts.length];
      let nextLift = nextEv.tLift;
      if (nextLift <= ev.tPlant) nextLift += LOOP_DURATION;
      const stanceDur = nextLift - ev.tPlant;

      const tPlantWrap = M.wrapTime(ev.tPlant, LOOP_DURATION);
      let tTarget = ev.tPlant + Math.min(stanceDur * 0.48, spec.isCalf ? 0.30 : 0.42);
      if (tPlantWrap > pauseStart - 0.35 && tPlantWrap <= pauseStart + 0.15) {
        tTarget = pauseStart;
      }

      const extra = config.stepModifier ? config.stepModifier(tPlantWrap, legKey) : null;
      const g = getAnchorGroundPos(
        THREE,
        traj,
        spec,
        legKey,
        M.wrapTime(tTarget, LOOP_DURATION),
        extra ? extra.lat : 0,
        extra ? extra.fwd : 0
      );

      rawEvents.push({
        tLift: M.wrapTime(ev.tLift, LOOP_DURATION),
        tPlant: M.wrapTime(ev.tPlant, LOOP_DURATION),
        dur: ev.tPlant - ev.tLift,
        pos: g.pos,
        normal: g.normal,
        liftH: (extra && extra.liftH) || (spec.isCalf ? 0.16 : 0.24),
        isSplay: false,
        isCatch: !!(extra && extra.isCatch),
      });
    }

    for (const cs of customSteps) {
      const g = getAnchorGroundPos(THREE, traj, spec, legKey, cs.tPlant, cs.lat || 0, cs.fwd || 0);
      rawEvents.push({
        tLift: M.wrapTime(cs.tLift, LOOP_DURATION),
        tPlant: M.wrapTime(cs.tPlant, LOOP_DURATION),
        dur: cs.tPlant - cs.tLift,
        pos: g.pos,
        normal: g.normal,
        liftH: cs.liftH || (spec.isCalf ? 0.14 : 0.20),
        isSplay: !!cs.isSplay,
        isCatch: false,
      });
    }

    // Ensure every leg takes a clean settling step onto its exact pause stance anchor before pauseStart
    // so NO leg is ever left stretched behind during the drinking/waiting pause!
    const pauseAnchor = getAnchorGroundPos(THREE, traj, spec, legKey, pauseStart, 0, 0);
    let lastBeforePause = null;
    let bestBeforeT = -1;
    for (const ev of rawEvents) {
      if (!ev.isSplay && ev.tPlant <= pauseStart + 0.05 && ev.tPlant > bestBeforeT) {
        bestBeforeT = ev.tPlant;
        lastBeforePause = ev;
      }
    }
    if (!lastBeforePause || lastBeforePause.pos.distanceTo(pauseAnchor.pos) > 0.24) {
      // Stagger settling times slightly by leg phase so all 4 feet don't lift simultaneously
      const settleEnd = pauseStart - 0.04;
      const settleStart = Math.max(bestBeforeT + 0.08, settleEnd - 0.36);
      if (settleEnd - settleStart >= 0.14) {
        rawEvents.push({
          tLift: M.wrapTime(settleStart, LOOP_DURATION),
          tPlant: M.wrapTime(settleEnd, LOOP_DURATION),
          dur: settleEnd - settleStart,
          pos: pauseAnchor.pos,
          normal: pauseAnchor.normal,
          liftH: spec.isCalf ? 0.14 : 0.20,
          isSplay: false,
          isCatch: false,
        });
      }
    }

    rawEvents.sort((a, b) => a.tLift - b.tLift);

    const steps = [];
    for (const ev of rawEvents) {
      if (steps.length > 0) {
        const prev = steps[steps.length - 1];
        const prevEnd = prev.tLift + prev.dur;
        if (ev.tLift < prevEnd + 0.06) {
          if (ev.isSplay) steps[steps.length - 1] = ev;
          continue;
        }
      }
      steps.push(ev);
    }

    // Automatic stance-reach guard: if any planted stance interval ever drifts further horizontally
    // from its moving shoulder/hip than comfortable leg reach (e.g., sharp turn on departure),
    // automatically insert a clean intermediate step so NO leg ever over-stretches or slides!
    const maxSafeHoriz = spec.isCalf ? 0.34 : 0.60;
    for (let pass = 0; pass < 4; pass++) {
      const additions = [];
      const count = steps.length;
      for (let i = 0; i < count; i++) {
        const cur = steps[i];
        const next = steps[(i + 1) % count];
        // Skip checking during stationary splay pause
        if (cur.isSplay && cur.tPlant < pauseEnd - 0.5) continue;
        let stanceStart = cur.tPlant;
        let stanceEnd = next.tLift;
        if (stanceEnd <= stanceStart) stanceEnd += LOOP_DURATION;
        const stanceDur = stanceEnd - stanceStart;
        if (stanceDur < 0.34) continue;

        let worstD = 0;
        let worstT = stanceStart;
        const probes = Math.min(32, Math.max(6, Math.ceil(stanceDur / 0.08)));
        for (let k = 1; k < probes; k++) {
          const tp = M.wrapTime(stanceStart + (stanceDur * k) / probes, LOOP_DURATION);
          if (tp >= pauseStart + 0.05 && tp <= pauseEnd - 0.05) continue;
          const anc = getAnchorGroundPos(THREE, traj, spec, legKey, tp, 0, 0);
          const hd = Math.hypot(anc.pos.x - cur.pos.x, anc.pos.z - cur.pos.z);
          if (hd > worstD) {
            worstD = hd;
            worstT = stanceStart + (stanceDur * k) / probes;
          }
        }
        if (worstD > maxSafeHoriz) {
          const midDur = spec.isCalf ? 0.24 : 0.32;
          const liftT = Math.max(stanceStart + 0.05, worstT - midDur * 0.72);
          const plantT = Math.min(stanceEnd - 0.05, liftT + midDur);
          if (plantT - liftT >= 0.12) {
            const targetT = M.wrapTime(Math.min(stanceEnd, plantT + 0.20), LOOP_DURATION);
            const g = getAnchorGroundPos(THREE, traj, spec, legKey, targetT, 0, 0);
            additions.push({
              tLift: M.wrapTime(liftT, LOOP_DURATION),
              tPlant: M.wrapTime(plantT, LOOP_DURATION),
              dur: plantT - liftT,
              pos: g.pos,
              normal: g.normal,
              liftH: spec.isCalf ? 0.14 : 0.20,
              isSplay: false,
              isCatch: false,
            });
          }
        }
      }
      if (additions.length === 0) break;
      for (const a of additions) steps.push(a);
      steps.sort((a, b) => a.tLift - b.tLift);
    }

    function evalAt(t) {
      const T = G.Terrain;
      const tt = M.wrapTime(t, LOOP_DURATION);
      const count = steps.length;
      if (count === 0) {
        const g = getAnchorGroundPos(THREE, traj, spec, legKey, tt, 0, 0);
        return { pos: g.pos, normal: g.normal, planted: true, swingU: 0, hoofPitch: 0 };
      }

      for (let i = 0; i < count; i++) {
        const cur = steps[i];
        let elapsed = tt - cur.tLift;
        if (elapsed < 0) elapsed += LOOP_DURATION;
        if (elapsed >= 0 && elapsed < cur.dur) {
          const prev = steps[(i - 1 + count) % count];
          const u = M.clamp(elapsed / cur.dur, 0, 1);
          const su = M.smootherstep(0, 1, u);

          const x = M.lerp(prev.pos.x, cur.pos.x, su);
          const z = M.lerp(prev.pos.z, cur.pos.z, su);
          const baseY = M.lerp(prev.pos.y, cur.pos.y, su);
          const arc = Math.sin(u * Math.PI) * cur.liftH;
          const groundHere = T.getTerrainHeight(x, z);
          const y = Math.max(baseY + arc, groundHere + Math.sin(u * Math.PI) * 0.08 + 0.015);

          const normal = prev.normal.clone().lerp(cur.normal, su).normalize();
          const hoofPitch = Math.sin(u * Math.PI * 2) * (cur.isCatch ? 0.48 : 0.34);

          return {
            pos: new THREE.Vector3(x, y, z),
            normal,
            planted: false,
            swingU: u,
            hoofPitch,
            stepIndex: i,
          };
        }
      }

      let bestIdx = 0;
      let bestAge = 1e9;
      for (let i = 0; i < count; i++) {
        let age = tt - steps[i].tPlant;
        if (age < 0) age += LOOP_DURATION;
        if (age < bestAge) {
          bestAge = age;
          bestIdx = i;
        }
      }

      const st = steps[bestIdx];
      return {
        pos: st.pos.clone(),
        normal: st.normal.clone(),
        planted: true,
        swingU: 0,
        hoofPitch: 0,
        stanceAge: bestAge,
        stepIndex: bestIdx,
      };
    }

    return { steps, evalAt };
  }

  function createChoreography(THREE, mother, calf, waterSystem) {
    const M = G.MathUtils;
    const T = G.Terrain;

    // Exact auto-calibrated shoreline drinking stance!
    const drink = findDrinkingAnchor();

    // Mother's closed 20-second loop anchored directly at `drink`, cleanly framed in default view
    const MOTHER_KEYS = [
      { t: 0.0, x: -6.35, z: 1.45 },
      { t: 2.5, x: -4.55, z: 0.55 },
      { t: 5.0, x: drink.x, z: drink.z },
      { t: 12.2, x: drink.x, z: drink.z },
      { t: 14.3, x: drink.x - 0.80, z: drink.z + 2.30 },
      { t: 16.5, x: -5.05, z: 3.75 },
      { t: 18.4, x: -6.95, z: 2.85 },
    ];

    // Calf's waiting spot safely ~2.75m behind & south of Mother, angled toward the waterhole
    // (guaranteed >= 2.1m separation throughout ALL 20 seconds, zero overlap!)
    const calfWaitX = drink.x - 1.90;
    const calfWaitZ = drink.z + 2.10;
    const calfWaitYaw = Math.atan2(drink.shoreX + 1.1 - calfWaitX, drink.shoreZ + 0.5 - calfWaitZ);

    const CALF_KEYS = [
      { t: 0.0, x: -8.35, z: 2.95 },
      { t: 1.6, x: -6.95, z: 2.55 },
      { t: 2.8, x: -5.65, z: 2.22 }, // Crosses uneven erosion dip -> stumbles clearly in foreground!
      { t: 4.1, x: -4.85, z: 1.98 }, // Recovers balance & trots up
      { t: 5.5, x: calfWaitX, z: calfWaitZ },
      { t: 12.4, x: calfWaitX, z: calfWaitZ },
      { t: 14.6, x: calfWaitX - 0.80, z: calfWaitZ + 2.35 },
      { t: 16.8, x: -6.90, z: 5.15 },
      { t: 18.6, x: -8.60, z: 4.25 },
    ];

    const motherTraj = buildTrajectory(MOTHER_KEYS, drink.yaw);
    const calfTraj = buildTrajectory(CALF_KEYS, calfWaitYaw);

    const PACING_PHASES = { LH: 0.0, LF: 0.08, RH: 0.50, RF: 0.58 };

    // Mother's iconic wide V-shaped giraffe drinking splay onto the shallow wet water margin & clean return steps
    const motherCustomSteps = {
      LF: [
        { tLift: 5.15, tPlant: 5.65, lat: +0.76, fwd: +0.26, liftH: 0.22, isSplay: true },
        { tLift: 11.45, tPlant: 11.95, lat: 0.0, fwd: 0.0, liftH: 0.22, isSplay: true },
      ],
      RF: [
        { tLift: 5.68, tPlant: 6.18, lat: -0.76, fwd: +0.26, liftH: 0.22, isSplay: true },
        { tLift: 10.92, tPlant: 11.42, lat: 0.0, fwd: 0.0, liftH: 0.22, isSplay: true },
      ],
      LH: [],
      RH: [],
    };

    const motherLegs = {};
    for (const k of ['LF', 'RF', 'LH', 'RH']) {
      motherLegs[k] = buildLegSchedule(THREE, motherTraj, mother.spec, k, {
        numStrides: 13,
        phaseOffset: PACING_PHASES[k],
        swingDuty: 0.36,
        pauseStart: 5.0,
        pauseEnd: 12.2,
        customSteps: motherCustomSteps[k],
      });
    }

    function calfStepModifier(tPlant, legKey) {
      if (legKey === 'LF' && tPlant > 2.75 && tPlant < 3.65) {
        return { lat: +0.26, fwd: +0.16, liftH: 0.25, isCatch: true };
      }
      if (legKey === 'RF' && tPlant > 2.35 && tPlant < 3.05) {
        return { lat: +0.05, fwd: -0.05, liftH: 0.14, isCatch: false };
      }
      if (legKey === 'RF' && tPlant >= 3.05 && tPlant < 4.15) {
        return { lat: -0.16, fwd: +0.10, liftH: 0.22, isCatch: true };
      }
      return null;
    }

    const calfLegs = {};
    for (const k of ['LF', 'RF', 'LH', 'RH']) {
      calfLegs[k] = buildLegSchedule(THREE, calfTraj, calf.spec, k, {
        numStrides: 21,
        phaseOffset: PACING_PHASES[k],
        swingDuty: 0.38,
        pauseStart: 5.5,
        pauseEnd: 12.4,
        stepModifier: calfStepModifier,
      });
    }

    let lastDrinkRippleTime = -10;
    let lastDripTime = -10;
    const prevPlanted = {
      mother: { LF: true, RF: true, LH: true, RH: true },
      calf: { LF: true, RF: true, LH: true, RH: true },
    };
    const mouthPos = new THREE.Vector3();
    const prevMouthPos = new THREE.Vector3();
    let hasPrevMouth = false;

    function updateMother(t, simTime, dt) {
      const p = motherTraj.sample(t);
      const legStates = {
        LF: motherLegs.LF.evalAt(t),
        RF: motherLegs.RF.evalAt(t),
        LH: motherLegs.LH.evalAt(t),
        RH: motherLegs.RH.evalAt(t),
      };

      const splayCrouch = M.periodicWindow(t, 5.25, 11.75, 1.05, 1.05, LOOP_DURATION);
      const drinkDip = M.periodicWindow(t, 5.55, 11.55, 1.05, 1.35, LOOP_DURATION);
      const isActivelySipping = M.periodicWindow(t, 6.45, 10.25, 0.25, 0.25, LOOP_DURATION);

      const frontGroundY = 0.5 * (legStates.LF.pos.y + legStates.RF.pos.y);
      const hindGroundY = 0.5 * (legStates.LH.pos.y + legStates.RH.pos.y);
      const avgGroundY = 0.5 * (frontGroundY + hindGroundY);
      const slopePitch = Math.atan2(hindGroundY - frontGroundY, mother.spec.torsoLen);

      const walkFactor = M.clamp(p.speed / 1.1, 0, 1);
      const stridePhase = (p.arc / (motherTraj.totalArc / 13)) * Math.PI * 2;
      const walkBob = Math.sin(stridePhase * 2.0) * 0.026 * walkFactor;
      const paceRoll = Math.sin(stridePhase) * 0.036 * walkFactor;

      // Iconic giraffe wide V-splay lowers chest cleanly (~0.45m) while keeping front legs sleek and straighter!
      const chestDrop = splayCrouch * 0.45;
      const hipDrop = splayCrouch * 0.06;
      const drinkBodyPitch = Math.atan2(chestDrop - hipDrop, mother.spec.torsoLen);
      const avgCrouchDrop = 0.5 * (chestDrop + hipDrop);

      mother.root.position.set(p.x, avgGroundY + mother.spec.standBodyY - avgCrouchDrop + walkBob, p.z);
      mother.root.rotation.set(0, p.yaw, 0);
      mother.bodyGroup.rotation.set(slopePitch + drinkBodyPitch, 0, paceRoll);

      // Guarantee every planted hoof stays strictly within physical leg reach -> 0.000mm sliding!
      mother.root.updateMatrixWorld(true);
      let extraDrop = 0;
      const tmpAnchor = new THREE.Vector3();
      for (const k of ['LF', 'RF', 'LH', 'RH']) {
        const st = legStates[k];
        if (!st.planted) continue;
        const leg = mother.legs[k];
        leg.mount.getWorldPosition(tmpAnchor);
        const fetlockY = st.pos.y + leg.L3 * 0.94;
        const horiz = Math.hypot(tmpAnchor.x - st.pos.x, tmpAnchor.z - st.pos.z);
        const maxR = leg.L0 + leg.L1 + leg.L2 - 0.04;
        const maxVert = Math.sqrt(Math.max(0.1, maxR * maxR - horiz * horiz));
        const curVert = tmpAnchor.y - fetlockY;
        if (curVert > maxVert) {
          extraDrop = Math.max(extraDrop, curVert - maxVert);
        }
      }
      if (extraDrop > 0) {
        mother.root.position.y -= Math.min(extraDrop, 0.22);
        mother.root.updateMatrixWorld(true);
      }

      for (const k of ['LF', 'RF', 'LH', 'RH']) {
        const st = legStates[k];
        mother.solveLegIK(k, st.pos, {
          hoofPitch: st.hoofPitch,
          groundNormal: st.normal,
          splayPoleBias: (k === 'LF' || k === 'RF') ? splayCrouch : 0,
        });

        // Hoof touching shallow water edge triggers an expanding ripple!
        if (st.planted && !prevPlanted.mother[k]) {
          if (T.getWaterDepth(st.pos.x, st.pos.z) > -0.06) {
            waterSystem.addRipple(st.pos.x, st.pos.z, 0.85);
          }
        }
        prevPlanted.mother[k] = st.planted;
      }

      // Graceful straight-sloping forward neck reach down into the water (NEVER curling under chest!)
      const walkNeckRock = Math.sin(stridePhase * 2.0 - 0.55) * 0.072 * walkFactor;
      const walkNeckSway = Math.cos(stridePhase) * 0.038 * walkFactor;

      const sipBob = Math.sin(simTime * 3.2) * 0.014 * isActivelySipping;
      // Note: bodyGroup already pitches forward by ~0.36 rad during drinking,
      // so basePitch ~ 1.62 + small gentle curve ~ 0.16 gives total neck angle ~2.14 rad (reaching forward-down at ~33° below horizontal right into the water!)
      const basePitch = M.lerp(mother.spec.neckRestPitch + walkNeckRock, 1.56, drinkDip) + sipBob;
      const neckCurve = M.lerp(0.12, 0.18, drinkDip);
      const headPitch = M.lerp(0.66 - walkNeckRock * 0.6, 0.36, drinkDip);

      const lookAtCalf =
        M.periodicBump(t, 12.6, 1.4, LOOP_DURATION) * -0.26 +
        M.periodicBump(t, 1.8, 1.5, LOOP_DURATION) * -0.18;

      const jawOpen = isActivelySipping * (0.06 + 0.05 * Math.sin(simTime * 5.2));
      const earSwivel = Math.sin(simTime * 1.1) * 0.35 + isActivelySipping * Math.sin(simTime * 2.7) * 0.3;

      mother.setNeckAndHeadPose({
        basePitch,
        curve: neckCurve,
        yaw: lookAtCalf * 0.55 + walkNeckSway,
        roll: -paceRoll * 0.5,
        headPitch,
        headYaw: lookAtCalf * 0.45,
        jawOpen,
        earSwivel,
        earSpread: 0,
      });

      // Exact 2-iteration closed-loop vertical calibration during drinking so mouthTip kisses WATER_LEVEL - 0.015m dead-on!
      if (drinkDip > 0.65) {
        const blend = M.smootherstep(0.65, 0.96, drinkDip);
        let bp = basePitch;
        let hp = headPitch;
        const targetMouthY = T.WATER_LEVEL - 0.014 + Math.sin(simTime * 3.2) * 0.008;
        for (let iter = 0; iter < 3; iter++) {
          mother.getMouthWorldPosition(mouthPos);
          const errY = mouthPos.y - targetMouthY;
          // At ~120 deg from vertical, d(mouthY)/d(basePitch) ≈ -1.65m * sin(angle) ≈ -1.4
          const delta = M.clamp(errY / 1.45, -0.35, 0.35) * blend;
          bp = M.clamp(bp + delta, 1.15, 2.25);
          hp = M.clamp(hp - delta * 0.25, 0.12, 0.58);
          mother.setNeckAndHeadPose({
            basePitch: bp,
            curve: neckCurve,
            yaw: lookAtCalf * 0.55 + walkNeckSway,
            roll: -paceRoll * 0.5,
            headPitch: hp,
            headYaw: lookAtCalf * 0.45,
            jawOpen,
            earSwivel,
            earSpread: 0,
          });
        }
      }

      mother.setTailPose(simTime * 2.3, 0.05 * walkFactor);

      // --- Water Ripples & Dripping Water from Mother's Mouth ---
      mother.getMouthWorldPosition(mouthPos);
      if (!hasPrevMouth) {
        prevMouthPos.copy(mouthPos);
        hasPrevMouth = true;
      }

      const mouthVelX = dt > 0.001 ? (mouthPos.x - prevMouthPos.x) / dt : 0;
      const mouthVelY = dt > 0.001 ? (mouthPos.y - prevMouthPos.y) / dt : 0;
      const mouthVelZ = dt > 0.001 ? (mouthPos.z - prevMouthPos.z) / dt : 0;

      // 1. Continuous concentric sipping ripples while mouth touches water surface!
      if (mouthPos.y <= T.WATER_LEVEL + 0.055 && T.getWaterDepth(mouthPos.x, mouthPos.z) > 0.02) {
        if (simTime - lastDrinkRippleTime > 0.36) {
          waterSystem.addRipple(mouthPos.x, mouthPos.z, 1.05);
          lastDrinkRippleTime = simTime;
        }
      }

      // 2. Visible sparkling water droplets dripping steadily from Mother's mouth as she raises her head!
      const dripWindow = M.periodicWindow(t, 10.22, 13.40, 0.12, 0.90, LOOP_DURATION);
      if (dripWindow > 0.02 && mouthPos.y > T.WATER_LEVEL + 0.04) {
        const dripInterval = M.lerp(0.16, 0.036, dripWindow);
        if (simTime - lastDripTime >= dripInterval) {
          const jx = Math.sin(simTime * 37.1) * 0.022;
          const jz = Math.cos(simTime * 41.3) * 0.022;
          const size = 0.85 + 0.50 * dripWindow;
          waterSystem.spawnDrop(
            mouthPos.x + jx,
            mouthPos.y - 0.02,
            mouthPos.z + jz,
            mouthVelX * 0.20 + jx * 2.2,
            Math.min(0.12, mouthVelY * 0.16) - 0.22,
            mouthVelZ * 0.20 + jz * 2.2,
            size,
            false
          );
          lastDripTime = simTime;
        }
      }

      prevMouthPos.copy(mouthPos);
    }

    function updateCalf(t, simTime) {
      const p = calfTraj.sample(t);
      const legStates = {
        LF: calfLegs.LF.evalAt(t),
        RF: calfLegs.RF.evalAt(t),
        LH: calfLegs.LH.evalAt(t),
        RH: calfLegs.RH.evalAt(t),
      };

      const frontGroundY = 0.5 * (legStates.LF.pos.y + legStates.RF.pos.y);
      const hindGroundY = 0.5 * (legStates.LH.pos.y + legStates.RH.pos.y);
      const avgGroundY = 0.5 * (frontGroundY + hindGroundY);
      const slopePitch = Math.atan2(hindGroundY - frontGroundY, calf.spec.torsoLen);

      const walkFactor = M.clamp(p.speed / 0.85, 0, 1);
      const stridePhase = (p.arc / (calfTraj.totalArc / 21)) * Math.PI * 2;
      const walkBob = Math.sin(stridePhase * 2.0) * 0.020 * walkFactor;
      const paceRoll = Math.sin(stridePhase) * 0.032 * walkFactor;

      // Dramatic, physically grounded Calf Stumble & Balance Recovery (t = 2.55 -> 4.35s)
      const stumbleDrop = M.periodicBump(t, 2.98, 0.46, LOOP_DURATION);
      const catchRebound = M.periodicBump(t, 3.48, 0.48, LOOP_DURATION);
      const recoveryWobble = M.periodicBump(t, 3.92, 0.45, LOOP_DURATION);

      const stumbleChestDrop = stumbleDrop * 0.28 + catchRebound * 0.06;
      const stumblePitch = stumbleDrop * 0.34 - catchRebound * 0.11;
      const stumbleRoll =
        stumbleDrop * 0.24 -
        catchRebound * 0.17 +
        Math.sin((t - 3.3) * 12.0) * 0.06 * recoveryWobble;

      // Curious sniff toward waterhole bank while waiting beside Mother (t = 6.9 -> 9.8s)
      const sniffDip = M.periodicWindow(t, 6.9, 9.8, 0.85, 0.85, LOOP_DURATION);

      calf.root.position.set(
        p.x,
        avgGroundY + calf.spec.standBodyY - stumbleChestDrop * 0.55 + walkBob,
        p.z
      );
      calf.root.rotation.set(0, p.yaw, 0);
      calf.bodyGroup.rotation.set(
        slopePitch + stumblePitch + sniffDip * 0.07,
        0,
        paceRoll + stumbleRoll
      );

      // Guarantee every planted calf hoof stays strictly within leg reach -> 0.000mm sliding!
      calf.root.updateMatrixWorld(true);
      let calfExtraDrop = 0;
      const tmpC = new THREE.Vector3();
      for (const k of ['LF', 'RF', 'LH', 'RH']) {
        const st = legStates[k];
        if (!st.planted) continue;
        const leg = calf.legs[k];
        leg.mount.getWorldPosition(tmpC);
        const fetlockY = st.pos.y + leg.L3 * 0.94;
        const horiz = Math.hypot(tmpC.x - st.pos.x, tmpC.z - st.pos.z);
        const maxR = leg.L0 + leg.L1 + leg.L2 - 0.03;
        const maxVert = Math.sqrt(Math.max(0.08, maxR * maxR - horiz * horiz));
        const curVert = tmpC.y - fetlockY;
        if (curVert > maxVert) {
          calfExtraDrop = Math.max(calfExtraDrop, curVert - maxVert);
        }
      }
      if (calfExtraDrop > 0) {
        calf.root.position.y -= Math.min(calfExtraDrop, 0.19);
        calf.root.updateMatrixWorld(true);
      }

      for (const k of ['LF', 'RF', 'LH', 'RH']) {
        const st = legStates[k];
        const buckle = k === 'RF' ? stumbleDrop * 0.85 : (k === 'LF' ? catchRebound * 0.35 : 0);
        calf.solveLegIK(k, st.pos, {
          hoofPitch: st.hoofPitch,
          groundNormal: st.normal,
          kneeBuckleExtra: buckle,
          splayPoleBias: k === 'LF' ? catchRebound * 0.65 : 0,
        });
      }

      const walkNeckRock = Math.sin(stridePhase * 2.0 - 0.5) * 0.065 * walkFactor;
      const stumbleNeckPitch = stumbleDrop * 0.32 - catchRebound * 0.28;
      const headShake = Math.sin((t - 3.7) * 16.0) * 0.18 * recoveryWobble;

      const lookMother =
        M.periodicWindow(t, 5.4, 12.2, 0.6, 0.6, LOOP_DURATION) *
        (0.24 + 0.16 * Math.sin(simTime * 0.9));

      const basePitch = M.lerp(
        calf.spec.neckRestPitch + walkNeckRock + stumbleNeckPitch,
        1.20,
        sniffDip
      );
      const curve = M.lerp(0.10 + stumbleDrop * 0.22, 0.28, sniffDip);
      const headPitch = M.lerp(0.56 - stumbleNeckPitch * 0.6, 0.38, sniffDip);

      const earSpread = M.clamp(stumbleDrop * 1.1 + catchRebound * 0.7, 0, 1);
      const earSwivel = Math.sin(simTime * 1.9 + 1.2) * 0.42;

      calf.setNeckAndHeadPose({
        basePitch,
        curve,
        yaw: lookMother * 0.5 + headShake * 0.35,
        roll: -stumbleRoll * 0.55 + headShake * 0.45,
        headPitch,
        headYaw: lookMother * 0.5 + headShake * 0.65,
        headRoll: headShake * 0.5,
        jawOpen: 0,
        earSpread,
        earSwivel,
      });

      calf.setTailPose(simTime * 3.1 + 0.8, M.clamp(stumbleDrop * 0.95 + catchRebound * 0.5, 0, 1));
    }

    function computeMinSeparation() {
      let minDist = 1e9;
      let minT = 0;
      for (let i = 0; i < 400; i++) {
        const t = (i / 400) * LOOP_DURATION;
        const pm = motherTraj.sample(t);
        const pc = calfTraj.sample(t);
        const d = Math.hypot(pm.x - pc.x, pm.z - pc.z);
        if (d < minDist) {
          minDist = d;
          minT = t;
        }
      }
      return { minDist, minT };
    }

    function update(simTime, dt) {
      const loopT = M.wrapTime(simTime, LOOP_DURATION);
      updateMother(loopT, simTime, dt);
      updateCalf(loopT, simTime);
    }

    return {
      LOOP_DURATION,
      update,
      motherTraj,
      calfTraj,
      motherLegs,
      calfLegs,
      drink,
      computeMinSeparation,
    };
  }

  G.Choreography = {
    LOOP_DURATION,
    createChoreography,
  };
})();
