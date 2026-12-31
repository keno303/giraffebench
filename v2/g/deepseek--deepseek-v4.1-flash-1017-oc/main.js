/* ============================================================
   main.js — scene setup, path, animation, controls
   ============================================================ */
'use strict';

(function () {

  const PERIOD = 20;
  const QS = new URLSearchParams(location.search);
  const FREEZE = QS.has('t') ? parseFloat(QS.get('t')) : null;
  const TEST = QS.get('test') === '1';

  // ----------------------------------------------------------------
  // renderer / scene
  // ----------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd8d2ba, 0.0105);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 700);

  const sunDir = new THREE.Vector3(0.58, 0.50, 0.64).normalize();
  const sun = new THREE.DirectionalLight(0xffe6bc, 2.55);
  sun.position.copy(sunDir).multiplyScalar(46);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 1; sc.far = 110;
  if (QS.get('noshadow') === '1') sun.castShadow = false;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.028;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xa9c8e6, 0x6d5c3c, 1.10);
  scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xcfe0ff, 0.42);
  fill.position.set(-18, 14, -22);
  scene.add(fill);

  const world = World.build(sunDir);
  scene.add(world.group);



  // ----------------------------------------------------------------
  // path
  // ----------------------------------------------------------------
  const Path = (function () {
    const N = 1400;
    const pts = [], cum = [0];
    const radiusAt = th => World.PATH_R(th);
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const r = radiusAt(th);
      pts.push(new THREE.Vector3(Math.cos(th) * r, 0, Math.sin(th) * r));
    }
    for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const L = cum[N];
    function at(s) {
      s = ((s % L) + L) % L;
      let lo = 0, hi = N;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
      const t = (s - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
      return pts[lo].clone().lerp(pts[hi], t);
    }
    function yawAt(s) {
      const e = 0.22;
      const a = at(s - e), b = at(s + e);
      return Math.atan2(b.x - a.x, b.z - a.z);
    }
    function arcAtTheta(th) {
      let best = 0, bd = 1e9;
      for (let i = 0; i <= N; i++) {
        const d = Math.abs(Math.atan2(Math.sin((i / N) * Math.PI * 2 - th), Math.cos((i / N) * Math.PI * 2 - th)));
        if (d < bd) { bd = d; best = i; }
      }
      return cum[best];
    }
    return { at, yawAt, L, arcAtTheta };
  })();

  const TH_DRINK = -1.28;
  const S_DRINK = Path.arcAtTheta(TH_DRINK);

  // ----------------------------------------------------------------
  // schedule (speed profile, turning, gait distance)
  // ----------------------------------------------------------------
  function buildSchedule(cfg) {
    const N = 2400, dt = PERIOD / N;
    const s = [0], tArr = [0];
    for (let i = 1; i <= N; i++) {
      const t = (i - 0.5) * dt;
      s.push(s[i - 1] + cfg.speed(t) * dt);
      tArr.push(i * dt);
    }
    const v = Path.L / s[N];
    for (let i = 0; i <= N; i++) s[i] *= v;

    // choose start offset so the animal is at the drink spot mid-pause
    const midIdx = Math.round((cfg.pauseMid / PERIOD) * N);
    const s0 = S_DRINK - s[midIdx] - (cfg.lag || 0);

    const xs = new Float64Array(N + 1), zs = new Float64Array(N + 1), yaw = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const p = Path.at(s0 + s[i]);
      xs[i] = p.x; zs[i] = p.z;
      yaw[i] = Path.yawAt(s0 + s[i]) + cfg.turn(i * dt);
    }
    // gait distance: body travel + turning + explicit settling shuffle
    const g = new Float64Array(N + 1);
    const extra = cfg.extraG || (() => 0);
    for (let i = 1; i <= N; i++) {
      const dx = xs[i] - xs[i - 1], dz = zs[i] - zs[i - 1];
      let dy = yaw[i] - yaw[i - 1];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const de = extra(i * dt) - extra((i - 1) * dt);
      g[i] = g[i - 1] + Math.hypot(dx, dz) + cfg.turnGain * Math.abs(dy) + Math.abs(de);
    }
    const G = g[N];
    const cycles = Math.max(2, Math.round(G / cfg.stride));
    const stride = G / cycles;

    function idx(t) {
      t = ((t % PERIOD) + PERIOD) % PERIOD;
      const f = (t / PERIOD) * N;
      const i = Math.min(N - 1, Math.floor(f));
      return [i, f - i];
    }
    function poseAt(t) {
      const [i, f] = idx(t);
      return {
        x: xs[i] + (xs[i + 1] - xs[i]) * f,
        z: zs[i] + (zs[i + 1] - zs[i]) * f,
        yaw: yaw[i] + (yaw[i + 1] - yaw[i]) * f,
        g: g[i] + (g[i + 1] - g[i]) * f
      };
    }
    function gAt(t) { return poseAt(t).g; }
    // inverse: gait distance -> time (wrapping across cycles)
    function tAtG(gv) {
      const cyc = Math.floor(gv / G);
      const gr = gv - cyc * G;
      let lo = 0, hi = N;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g[m] <= gr) lo = m; else hi = m; }
      const f = (gr - g[lo]) / (g[lo + 1] - g[lo] || 1);
      return (lo + f) * dt + cyc * PERIOD;
    }
    return { poseAt, gAt, tAtG, stride, G, s0, speed: v, N, dt, yawArr: yaw, xArr: xs, zArr: zs, gArr: g };
  }

  // ----------------------------------------------------------------
  // animals
  // ----------------------------------------------------------------
  const motherRig = Giraffe.build(Giraffe.SPEC_ADULT, 20260101);
  const calfRig = Giraffe.build(Giraffe.SPEC_CALF, 777333);
  scene.add(motherRig.root);
  scene.add(calfRig.root);

  // timeline constants
  const TL = {
    stopIn0: 4.15, stopIn1: 5.25,
    settleIn0: 4.4, settleIn1: 5.9,
    drop0: 5.8, drop1: 6.9,
    neck0: 6.2, neck1: 7.2,
    drink0: 6.9, drink1: 8.6,
    rise0: 8.6, rise1: 9.5,
    settleOut0: 9.0, settleOut1: 10.2,
    goOut0: 9.7, goOut1: 10.8
  };

  function walkSpeed(t) {
    const stop = U.smoothstep(TL.stopIn0, TL.stopIn1, t) *
                 (1 - U.smoothstep(TL.goOut0, TL.goOut1, t));
    return 1 - stop;
  }
  function settle(t) {
    return U.smoothstep(TL.settleIn0, TL.settleIn1, t) * (1 - U.smoothstep(TL.settleOut0, TL.settleOut1, t));
  }
  function motherTurn(t) { return -1.42 * settle(t); }
  function calfTurn(t) { return -0.26 * U.smoothstep(5.0, 6.3, t) * (1 - U.smoothstep(8.9, 10.2, t)); }
  function motherDrink(t) {
    return U.smoothstep(TL.neck0, TL.neck1, t) * (1 - U.smoothstep(TL.rise0, TL.rise1, t));
  }
  function motherDrop(t) {
    return U.smoothstep(TL.drop0, TL.drop1, t) * (1 - U.smoothstep(TL.rise0, TL.rise1, t));
  }
  function motherSettleG(t) { return 2.6 * settle(t); }

  const motherSched = buildSchedule({
    speed: walkSpeed, turn: motherTurn, turnGain: 0.7,
    stride: 1.55, pauseMid: 7.5, extraG: motherSettleG
  });
  const calfSched = buildSchedule({
    speed: walkSpeed, turn: calfTurn, turnGain: 0.7,
    stride: 0.98, pauseMid: 7.5, lag: 4.0
  });

  const ANIMALS = [
    { rig: motherRig, sched: motherSched, spec: Giraffe.SPEC_ADULT, isCalf: false },
    { rig: calfRig, sched: calfSched, spec: Giraffe.SPEC_CALF, isCalf: true }
  ];

  // legs sorted as [frontL, frontR, hindL, hindR]
  // lateral-sequence walk: LH, LF, RH, RF
  const PHASES = [0.25, 0.75, 0.0, 0.5];

  // ----------------------------------------------------------------
  // pose functions
  // ----------------------------------------------------------------
  function stumbleEnv(t) {
    const t0 = 11.55;
    const dt = t - t0;
    if (dt < 0 || dt > 2.4) return 0;
    const attack = U.smoothstep(0, 0.11, dt);
    const decay = Math.exp(-Math.max(0, dt - 0.11) * 2.9);
    const wob = Math.cos((dt - 0.11) * 8.5);
    return attack * (0.62 * wob + 0.50) * decay;
  }

  function calfLook(t) {
    // calf looks up at mother while she drinks
    return 0.22 * (U.smoothstep(5.6, 6.6, t) - U.smoothstep(8.8, 9.8, t));
  }

  function poseWithOffset(A, t) {
    const p = A.sched.poseAt(t);
    if (!A.isCalf) {
      const s = settle(t);
      if (s > 0.0001) {
        const r = Math.hypot(p.x, p.z) || 1;
        p.x += (p.x / r) * 0.85 * s;
        p.z += (p.z / r) * 0.85 * s;
      }
    }
    return p;
  }

  function updateAnimal(A, t, ctx) {
    const rig = A.rig, spec = A.spec, sched = A.sched;
    const p = poseWithOffset(A, t);
    const groundY = World.heightAt(p.x, p.z);

    const drinkT = A.isCalf ? 0 : motherDrink(t);
    const dropT = A.isCalf ? 0 : motherDrop(t);
    const setT = A.isCalf ? 0 : settle(t);
    const stum = A.isCalf ? stumbleEnv(t) : 0;
    const moving = U.clamp(Math.abs(sched.gAt(t + 0.02) - sched.gAt(t - 0.02)) / 0.04 / Math.max(0.2, sched.speed), 0, 1);

    // gait bob
    const g = sched.gAt(t);
    const stepPhase = (g / sched.stride) * Math.PI * 2;
    const bob = 0.016 * Math.sin(stepPhase * 2 + 0.7) * (0.35 + 0.65 * moving);
    const sway = 0.012 * Math.sin(stepPhase) * moving;

    let bodyY = spec.bodyY + bob - 0.71 * dropT - 0.17 * stum;
    let pitch = 0.30 * dropT + 0.36 * stum + 0.035 * Math.sin(stepPhase * 2) * moving;
    let roll = sway * 0.8 + 0.22 * stum;
    const yaw = p.yaw;

    // terrain conforming (computed from feet after target solve)
    rig.root.position.set(p.x, groundY, p.z);
    rig.root.rotation.y = yaw;
    rig.body.position.set(0, bodyY, 0);
    rig.body.rotation.set(pitch, 0, roll);
    rig.root.updateMatrixWorld(true);

    // ---------------- feet ----------------
    const D = spec.duty;
    const S = sched.stride;
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const targets = [];
    const downFlags = [];

    for (let li = 0; li < 4; li++) {
      const leg = rig.legs[li];
      const ph = PHASES[li];
      const off = leg.isFront ? spec.footOffset.front : spec.footOffset.hind;
      const xq = g / S + ph;
      const k = Math.floor(xq);
      const u = xq - k;

      const splayAt = (tt) => {
        const s = A.isCalf ? 0 : settle(tt);
        if (leg.isFront) return { x: 0.52 * s, z: 1.30 * s };
        return { x: 0.06 * s, z: -0.16 * s };
      };
      const plantAt = (tt) => {
        const pp = poseWithOffset(A, tt);
        const sp = splayAt(tt);
        const lx = leg.side * (off[0] + sp.x);
        const sb = A.isCalf ? 0 : settle(tt);
        const lz = off[1] + sp.z + D * S * 0.5 * (1 - sb);
        const wx = pp.x + Math.sin(pp.yaw) * lz + Math.cos(pp.yaw) * lx;
        const wz = pp.z + Math.cos(pp.yaw) * lz - Math.sin(pp.yaw) * lx;
        return new THREE.Vector3(wx, World.heightAt(wx, wz) + spec.legs[leg.isFront ? 'front' : 'hind'].hoof, wz);
      };

      let foot, grounded;
      if (u < D) {
        const tk = sched.tAtG(S * (k - ph));
        foot = plantAt(tk);
        grounded = true;
      } else {
        const w = (u - D) / (1 - D);
        const t0 = sched.tAtG(S * (k - ph));
        const t1 = sched.tAtG(S * (k + 1 - ph));
        const a = plantAt(t0), b = plantAt(t1);
        const e = U.easeInOut(w);
        foot = a.clone().lerp(b, e);
        const liftH = spec.legs[leg.isFront ? 'front' : 'hind'].hoof * 1.75;
        foot.y += Math.sin(Math.PI * w) * liftH;
        grounded = false;
      }
      // stumble extra lift on front right
      if (A.isCalf && li === 1) {
        const e = Math.max(0, stum);
        foot.y += e * 0.10 * Math.sin(Math.PI * U.clamp((t - 11.55) / 0.9, 0, 1));
      }
      targets.push(foot);
      downFlags.push(grounded);
    }

    // terrain pitch/roll (before body-height solve, so hips account for it)
    const hFL = targets[0].y, hFR = targets[1].y, hHL = targets[2].y, hHR = targets[3].y;
    const wheel = Math.abs(spec.footOffset.front[1] - spec.footOffset.hind[1]);
    const track = Math.abs(spec.footOffset.front[0]) * 2;
    const pitchT = Math.atan2((hHL + hHR) * 0.5 - (hFL + hFR) * 0.5, wheel) * 0.55;
    const rollT = Math.atan2((hFR + hHR) * 0.5 - (hFL + hHL) * 0.5, track) * 0.55;
    pitch += pitchT; roll += rollT;
    rig.body.rotation.set(pitch, 0, roll);
    rig.root.updateMatrixWorld(true);

    // lower body if legs over-extend
    for (let iter = 0; iter < 6; iter++) {
      rig.root.updateMatrixWorld(true);
      let worst = 0;
      for (let li = 0; li < 4; li++) {
        const leg = rig.legs[li];
        const hipW = leg.root.getWorldPosition(new THREE.Vector3());
        const need = hipW.distanceTo(targets[li]) / (leg.l1 + leg.l2 + leg.cannon);
        worst = Math.max(worst, need);
      }
      if (worst > 0.975) {
        bodyY -= (worst - 0.975) * (spec.legs.front.l1 + spec.legs.front.l2 + spec.legs.front.cannon) * 1.03;
        rig.body.position.y = bodyY;
        rig.root.updateMatrixWorld(true);
      } else break;
    }

    const bodyQ = rig.body.getWorldQuaternion(new THREE.Quaternion());
    rig.bodyWorldQ.copy(bodyQ);

    // ---------------- legs IK ----------------
    const qDown = new THREE.Quaternion();
    const qC = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const kneeW = new THREE.Vector3();
    for (let li = 0; li < 4; li++) {
      const leg = rig.legs[li];
      const hipW = leg.root.getWorldPosition(new THREE.Vector3());
      const toFoot = targets[li].clone().sub(hipW);
      const rawD = toFoot.length();
      const maxD = (leg.l1 + leg.l2 + leg.cannon) * 0.999;
      const minD = leg.cannon + Math.abs(leg.l1 - leg.l2) + 0.01;
      const d = U.clamp(rawD, minD, maxD);
      const dirLeg = toFoot.normalize();
      const ank = hipW.clone().addScaledVector(dirLeg, d - leg.cannon);
      const bend = leg.isFront ? fwd.clone().negate() : fwd.clone();
      Giraffe.solveTwoBone(hipW, ank, leg.l1, leg.l2, bend, kneeW);

      const dirU = kneeW.clone().sub(hipW).normalize();
      const dirL = ank.clone().sub(kneeW).normalize();

      qDown.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dirU);
      Giraffe.setLocalFromWorld(leg.root, qDown, bodyQ);
      const qU = qDown.clone();
      qDown.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dirL);
      Giraffe.setLocalFromWorld(leg.knee, qDown, qU);
      const qL = qDown.clone();
      qDown.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dirLeg);
      Giraffe.setLocalFromWorld(leg.ankle, qDown, qL);
      Giraffe.setLocalFromWorld(leg.hoofG, qC, qDown);
    }

    // ---------------- neck ----------------
    rig.root.updateMatrixWorld(true);
    const neckBaseW = rig.neckJoints[0].getWorldPosition(new THREE.Vector3());
    const lookYaw = A.isCalf ? calfLook(t) : 0;

    // rest directions in body space
    const restDirs = [];
    for (let i = 0; i < 3; i++) {
      const e = spec.restElev[i] + 0.02 * Math.sin(stepPhase + i * 0.7) * moving;
      restDirs.push(new THREE.Vector3(
        Math.sin(lookYaw) * Math.cos(e), Math.sin(e), Math.cos(lookYaw) * Math.cos(e)
      ).applyQuaternion(bodyQ).normalize());
    }
    const restHead = new THREE.Vector3(
      Math.sin(lookYaw) * Math.cos(spec.headRestPitch), Math.sin(spec.headRestPitch),
      Math.cos(lookYaw) * Math.cos(spec.headRestPitch)
    ).applyQuaternion(bodyQ).normalize();

    // drinking: IK muzzle to water
    let drinkDirs = null, drinkHead = null;
    if (drinkT > 0.001) {
      const target = new THREE.Vector3(0.02, 0, 2.75).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(rig.root.position);
      target.y = World.WATER_Y + 0.085 + 0.018 * Math.sin(t * 6.3) * Math.min(1, drinkT * 1.6);
      const L1 = spec.neckLen * 2, L2 = spec.neckLen + spec.headLen;
      const mid = new THREE.Vector3();
      const bend = new THREE.Vector3(Math.sin(yaw), 0.25, Math.cos(yaw)).normalize();
      Giraffe.solveTwoBone(neckBaseW, target, L1, L2, bend, mid);
      const d1 = mid.clone().sub(neckBaseW).normalize();
      const d2 = target.clone().sub(mid).normalize();
      drinkDirs = [d1, d1.clone(), d2];
      drinkHead = d2.clone();
    }

    const dirs = [];
    for (let i = 0; i < 3; i++) {
      let d = restDirs[i];
      if (drinkDirs) d = restDirs[i].clone().lerp(drinkDirs[i], drinkT).normalize();
      dirs.push(d);
    }
    let headDir = restHead;
    if (drinkHead) headDir = restHead.clone().lerp(drinkHead, drinkT).normalize();

    let parentQ = bodyQ.clone();
    const qUp = new THREE.Quaternion();
    for (let i = 0; i < 3; i++) {
      qUp.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirs[i]);
      Giraffe.setLocalFromWorld(rig.neckJoints[i], qUp, parentQ);
      parentQ = qUp.clone();
      rig.neckDirs[i].copy(dirs[i]);
    }
    qUp.setFromUnitVectors(new THREE.Vector3(0, 0, 1), headDir);
    Giraffe.setLocalFromWorld(rig.headG, qUp, parentQ);
    rig.headDir.copy(headDir);

    // tail
    const tailSwing = Math.sin(t * 1.5708 + (A.isCalf ? 1.3 : 0)) * 0.22 + Math.sin(t * 4.084) * 0.06;
    for (let i = 0; i < rig.tail.joints.length; i++) {
      const j = rig.tail.joints[i];
      j.rotation.z = tailSwing * (0.6 + i * 0.35);
      j.rotation.x = 0.10 + 0.06 * Math.sin(t * 2.1991 + i);
    }

    rig.root.updateMatrixWorld(true);

    // world-space muzzle
    const muzzleW = rig.headG.localToWorld(rig.muzzleLocal.clone());

    // ---------------- contact data for water ----------------
    if (!A.isCalf) {
      const mouthTouching = drinkT > 0.55 && muzzleW.y < World.WATER_Y + 0.10;
      A.muzzleW = muzzleW;
      A.mouthTouching = mouthTouching;
    }

    A.pose = { p, groundY, bodyY, pitch, roll, drinkT, stum, yaw, muzzleW, targets, downFlags, moving };
  }

  // ----------------------------------------------------------------
  // water interaction: ripples + drips
  // ----------------------------------------------------------------
  const rippleEvents = [];
  const dripList = [];

  function buildInteractions() {
    // muzzle contact ripples while drinking
    for (let tt = 7.0; tt <= 8.7; tt += 0.4) {
      updateAnimal(ANIMALS[0], tt, null);
      const m = ANIMALS[0].muzzleW;
      if (m && m.y < World.WATER_Y + 0.12) {
        rippleEvents.push({ x: m.x, z: m.z, t0: tt, s: 0.9 });
      }
    }
    // drips while the head lifts
    const dripTimes = [8.72, 8.87, 9.02, 9.17, 9.32, 9.47, 9.62];
    for (const dt of dripTimes) {
      updateAnimal(ANIMALS[0], dt, null);
      const m = ANIMALS[0].muzzleW.clone();
      m.y -= 0.05;
      const fall = Math.sqrt(Math.max(0.05, (m.y - World.WATER_Y) * 2 / 9.8));
      dripList.push({ t0: dt, p0: m, fall });
      const ix = m.x, iz = m.z;
      const rr = Math.hypot(ix, iz);
      if (rr < World.WATER_R - 0.1) {
        rippleEvents.push({ x: ix, z: iz, t0: dt + fall, s: 0.75 });
      }
    }
    // a couple of drips during the drink itself
    for (let tt = 7.3; tt < 8.5; tt += 0.85) {
      updateAnimal(ANIMALS[0], tt, null);
      const m = ANIMALS[0].muzzleW.clone();
      const fall = Math.sqrt(Math.max(0.05, (m.y - World.WATER_Y) * 2 / 9.8));
      dripList.push({ t0: tt, p0: m, fall });
    }
  }

  // drip meshes
  const dripMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff2f5, roughness: 0.05, metalness: 0.0,
    transparent: true, opacity: 0.92, emissive: 0x223033, emissiveIntensity: 0.6
  });
  const dripGeo = new THREE.SphereGeometry(1, 8, 6);
  const drips = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(dripGeo, dripMat);
    m.visible = false;
    scene.add(m);
    drips.push(m);
  }

  // ----------------------------------------------------------------
  // camera controls
  // ----------------------------------------------------------------
  const cam = {
    az: QS.has('az') ? parseFloat(QS.get('az')) : 0.58,
    el: QS.has('el') ? parseFloat(QS.get('el')) : 0.082,
    dist: QS.has('dist') ? parseFloat(QS.get('dist')) : 13.0,
    target: new THREE.Vector3(0.5, 1.5, -0.3),
    drag: false, lx: 0, ly: 0, auto: true
  };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', e => {
    cam.drag = true; cam.auto = false; cam.lx = e.clientX; cam.ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!cam.drag) return;
    const dx = e.clientX - cam.lx, dy = e.clientY - cam.ly;
    cam.lx = e.clientX; cam.ly = e.clientY;
    cam.az -= dx * 0.006;
    cam.el = U.clamp(cam.el + dy * 0.004, 0.02, 1.35);
  });
  const endDrag = () => { cam.drag = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    cam.dist = U.clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.09), 5, 42);
    cam.auto = false;
  }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const CLOSE = QS.get('close');
  function updateCamera(dt) {
    if (CLOSE) {
      const rig = motherRig;
      const headW = rig.headG.getWorldPosition(new THREE.Vector3());
      const bodyW = rig.body.getWorldPosition(new THREE.Vector3());
      let target = headW, dist = 2.6;
      if (CLOSE === 'body') { target = bodyW; dist = 5.5; }
      if (CLOSE === 'legs') { target = rig.legs[0].hoofG.getWorldPosition(new THREE.Vector3()).setY(0.8); dist = 2.6; }
      if (CLOSE === 'calf') {
        const h = calfRig.headG.getWorldPosition(new THREE.Vector3());
        target = h; dist = 1.6;
      }
      const yaw = rig.root.rotation.y + 0.9;
      camera.position.set(target.x + Math.sin(yaw) * dist, target.y + dist * 0.22, target.z + Math.cos(yaw) * dist);
      camera.lookAt(target);
      return;
    }
    if (orthoCam) {
      const rig = orthoCam.userData.target;
      const yaw = rig.root.rotation.y;
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const box = new THREE.Box3().setFromObject(rig.root);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const aspect = window.innerWidth / window.innerHeight;
      const vh = Math.max(size.y, size.x / aspect, size.z / aspect) * 1.12 + 0.15;
      orthoCam.left = -vh * aspect * 0.5;
      orthoCam.right = vh * aspect * 0.5;
      orthoCam.top = vh * 0.5;
      orthoCam.bottom = -vh * 0.5;
      orthoCam.position.copy(center).addScaledVector(right, 30);
      orthoCam.lookAt(center);
      orthoCam.updateProjectionMatrix();
      return;
    }
    if (cam.auto) cam.az += dt * 0.012;
    const ce = Math.cos(cam.el), se = Math.sin(cam.el);
    camera.position.set(
      cam.target.x + Math.sin(cam.az) * ce * cam.dist,
      cam.target.y + se * cam.dist,
      cam.target.z + Math.cos(cam.az) * ce * cam.dist
    );
    camera.lookAt(cam.target);
  }

  // ----------------------------------------------------------------
  // animation loop
  // ----------------------------------------------------------------
  let T = 4.2, last = performance.now();
  const waterMat = world.water.material;
  waterMat.uniforms.uSunDir.value.copy(sunDir);
  
  function update(t) {
    // animals
    updateAnimal(ANIMALS[0], t, null);
    updateAnimal(ANIMALS[1], t, null);

    // shadow focus
    const mp = motherRig.root.position;
    sun.target.position.set(mp.x * 0.6, 0, mp.z * 0.6);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 46);

    // ripples
    const active = [];
    for (const r of rippleEvents) {
      const age = ((t - r.t0) % PERIOD + PERIOD) % PERIOD;
      if (age < 3.2) active.push({ r, age, t0: t - age });
    }
    // also add live contact ripple
    const mw = ANIMALS[0].muzzleW;
    if (ANIMALS[0].mouthTouching && mw) {
      const ph = Math.floor(t * 2.4);
      const phT = ph / 2.4;
      const rr = Math.hypot(mw.x, mw.z);
      if (rr < World.WATER_R) active.push({ r: { x: mw.x, z: mw.z, t0: phT, s: 0.6 }, age: t - phT });
    }
    active.sort((a, b) => a.age - b.age);
    for (let i = 0; i < World.MAX_RIPPLES; i++) {
      const u = waterMat.uniforms.uRipples.value[i];
      if (i < active.length) {
        const a = active[i];
        u.set(a.r.x, a.r.z, a.t0 !== undefined ? a.t0 : a.r.t0, a.r.s);
      } else u.set(0, 0, -100, 0);
    }
    waterMat.uniforms.uTime.value = t;
    if (scene.fog) waterMat.uniforms.uFogColor.value.copy(scene.fog.color);

    // drips
    let di = 0;
    for (const d of dripList) {
      const age = ((t - d.t0) % PERIOD + PERIOD) % PERIOD;
      if (age > d.fall + 0.15) continue;
      if (di >= drips.length) break;
      const mesh = drips[di++];
      const y = d.p0.y - 0.5 * 9.8 * age * age;
      const vy = 9.8 * age;
      mesh.position.set(d.p0.x, Math.max(World.WATER_Y + 0.01, y), d.p0.z);
      const stretch = 1 + Math.min(2.5, vy * 0.12);
      mesh.scale.set(0.034, 0.034 * stretch, 0.034);
      mesh.visible = y > World.WATER_Y - 0.02;
    }
    for (let i = di; i < drips.length; i++) drips[i].visible = false;
  }

  // ----------------------------------------------------------------
  // debug / test harness
  // ----------------------------------------------------------------
  const capsuleSets = {
    get(A) {
      const rig = A.rig, spec = A.spec;
      const out = [];
      const bw = rig.body.getWorldQuaternion(new THREE.Quaternion());
      const add = (p0, p1, r) => out.push({ p0, p1, r });
      const rump = rig.body.localToWorld(new THREE.Vector3(0, 0, spec.torso[0][0]));
      const chest = rig.body.localToWorld(new THREE.Vector3(0, 0.02, spec.torso[spec.torso.length - 2][0]));
      add(rump, chest, spec.torso[4][3] * 0.98);
      const nb = rig.neckJoints[0].getWorldPosition(new THREE.Vector3());
      const hd = rig.headG.getWorldPosition(new THREE.Vector3());
      add(nb, hd, spec.neckRad[1][0]);
      add(hd, rig.headG.localToWorld(rig.muzzleLocal.clone()), spec.headW * 1.1);
      for (const leg of rig.legs) {
        const h = leg.root.getWorldPosition(new THREE.Vector3());
        const f = leg.hoofG.getWorldPosition(new THREE.Vector3());
        add(h, f, leg.isFront ? spec.legs.front.rHip * 0.8 : spec.legs.hind.rHip * 0.8);
      }
      return out;
    }
  };

  function segSegDist(a0, a1, b0, b1) {
    const u = new THREE.Vector3().subVectors(a1, a0);
    const v = new THREE.Vector3().subVectors(b1, b0);
    const w = new THREE.Vector3().subVectors(a0, b0);
    const a = u.dot(u), b = u.dot(v), c = v.dot(v), d = u.dot(w), e = v.dot(w);
    const D = a * c - b * b;
    let sc, tc;
    if (D < 1e-8) { sc = 0; tc = (b > c ? d / b : e / c); }
    else { sc = (b * e - c * d) / D; tc = (a * e - b * d) / D; }
    sc = U.clamp(sc, 0, 1); tc = U.clamp(tc, 0, 1);
    const p = a0.clone().addScaledVector(u, sc);
    const q = b0.clone().addScaledVector(v, tc);
    return p.distanceTo(q);
  }

  function runChecks() {
    const res = { minGap: 1e9, minGapT: 0, maxGroundPen: 0, maxSlide: 0, loopErr: 0, muzzleY: null, minLegExt: 9, maxLegExt: 0 };
    let prevFeet = null;
    let prevLoop = null;
    const dt = 1 / 60;
    for (let i = 0; i < 1200; i++) {
      const t = i * dt;
      update(t);
      const a = capsuleSets.get(ANIMALS[0]);
      const b = capsuleSets.get(ANIMALS[1]);
      for (const ca of a) for (const cb of b) {
        const d = segSegDist(ca.p0, ca.p1, cb.p0, cb.p1) - ca.r - cb.r;
        if (d < res.minGap) { res.minGap = d; res.minGapT = t; }
      }
      // hoof ground penetration & slide
      const feet = [];
      for (const A of ANIMALS) {
        for (let li = 0; li < A.rig.legs.length; li++) {
          const leg = A.rig.legs[li];
          const hw = leg.hoofG.getWorldPosition(new THREE.Vector3());
          const gh = World.heightAt(hw.x, hw.z);
          const bottom = hw.y - leg.hoofH;
          const gap = bottom - gh;
          if (gap < res.maxGroundPen) res.maxGroundPen = gap;
          feet.push({ x: hw.x, y: hw.y, z: hw.z, gap, down: A.pose.downFlags[li] });
        }
      }
      if (prevFeet) {
        for (let k = 0; k < feet.length; k++) {
          const f = feet[k], pf = prevFeet[k];
          if (f.down && pf.down) {
            const dxz = Math.hypot(f.x - pf.x, f.z - pf.z);
            if (dxz > res.maxSlide) res.maxSlide = dxz;
          }
        }
      }
      prevFeet = feet;
      // muzzle height while drinking
      if (Math.abs(t - 7.6) < dt * 0.6) {
        res.muzzleY = ANIMALS[0].muzzleW.y;
      }
      // muzzle clearance above ground for both animals
      for (const A of ANIMALS) {
        const mw = A.pose.muzzleW;
        const clr = mw.y - World.heightAt(mw.x, mw.z);
        if (res.minMuzzleClear === undefined || clr < res.minMuzzleClear) { res.minMuzzleClear = clr; res.minMuzzleClearT = +t.toFixed(2); }
      }
      // leg extension
      for (const A of ANIMALS) {
        for (const leg of A.rig.legs) {
          const hipW = leg.root.getWorldPosition(new THREE.Vector3());
          const ank = leg.hoofG.getWorldPosition(new THREE.Vector3());
          const ext = hipW.distanceTo(ank) / (leg.l1 + leg.l2 + leg.cannon);
          if (ext > res.maxLegExt) { res.maxLegExt = ext; res.maxExtT = +t.toFixed(2); res.maxExtLeg = (A.isCalf ? 'c' : 'm') + A.rig.legs.indexOf(leg); }
          res.minLegExt = Math.min(res.minLegExt, ext);
        }
      }
      if (i === 0) prevLoop = snapshot();
    }
    update(PERIOD - 0.0001);
    const endSnap = snapshot();
    const ld = loopDiff(prevLoop, endSnap);
    res.loopErr = ld.d; res.loopIdx = ld.idx;
    res.minGap = +res.minGap.toFixed(3);
    res.maxGroundPen = +res.maxGroundPen.toFixed(4);
    res.maxSlide = +res.maxSlide.toFixed(4);
    res.loopErr = +res.loopErr.toFixed(5);
    res.maxLegExt = +res.maxLegExt.toFixed(3);
    res.minLegExt = +res.minLegExt.toFixed(3);
    if (res.muzzleY !== null) res.muzzleY = +res.muzzleY.toFixed(3);
    if (res.minMuzzleClear !== undefined) res.minMuzzleClear = +res.minMuzzleClear.toFixed(3);
    return res;
  }

  function snapshot() {
    const out = [];
    for (const A of ANIMALS) {
      out.push(A.rig.root.position.clone());
      out.push(A.rig.headG.getWorldPosition(new THREE.Vector3()));
      for (const leg of A.rig.legs) out.push(leg.hoofG.getWorldPosition(new THREE.Vector3()));
    }
    return out;
  }
  function loopDiff(a, b) {
    let m = 0, idx = -1;
    for (let i = 0; i < a.length; i++) { const d = a[i].distanceTo(b[i]); if (d > m) { m = d; idx = i; } }
    return { d: m, idx };
  }

  // ----------------------------------------------------------------
  // debug silhouette / study modes (no UI, only via query string)
  // ----------------------------------------------------------------
  const STUDY = QS.get('study');
  const MASK = QS.get('mask') === '1';
  let orthoCam = null;

  if (STUDY || MASK) {
    scene.fog = null;
    scene.background = new THREE.Color(0x000000);
    sun.visible = false; hemi.visible = false; fill.visible = false;
    if (MASK) {
      world.group.traverse(o => {
        if (o.isMesh) {
          o.material = new THREE.MeshBasicMaterial({ color: 0x161616 });
          o.castShadow = false; o.receiveShadow = false;
        }
      });
    } else {
      world.group.visible = false;
    }
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const target = STUDY === 'calf' ? calfRig : motherRig;
    for (const A of ANIMALS) {
      A.rig.root.traverse(o => {
        if (o.isMesh) {
          o.material = (A.rig === target) ? white : new THREE.MeshBasicMaterial({ color: 0x222222 });
          o.castShadow = false; o.receiveShadow = false;
        }
      });
    }
    if (STUDY) {
      orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
      orthoCam.userData.target = target;
    }
  }

  // ----------------------------------------------------------------
  buildInteractions();
  // precompute so first frame is correct
  update(0);

  let started = false;
  function frame(now) {
    const dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    if (FREEZE === null) T = (T + dt) % PERIOD;
    else T = ((FREEZE % PERIOD) + PERIOD) % PERIOD;
    update(T);
    updateCamera(FREEZE === null ? dt : 0);
    renderer.render(scene, orthoCam || camera);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  requestAnimationFrame(frame);

  if (TEST) {
    setTimeout(() => {
      const r = runChecks();
      update(8.9);
      renderer.render(scene, camera);
      r.shadowMap = !!sun.shadow.map;
      r.dripsVisible = drips.filter(d => d.visible).length;
      r.dripY = drips.filter(d => d.visible).map(d => +d.position.y.toFixed(2));
      r.calls = renderer.info.render.calls;
      r.tris = renderer.info.render.triangles;
      r.textures = renderer.info.memory.textures;
      r.geometries = renderer.info.memory.geometries;
      document.title = 'CHK ' + JSON.stringify(r);
      const d = document.createElement('div');
      d.id = 'chk';
      d.textContent = JSON.stringify(r);
      d.style.display = 'none';
      document.body.appendChild(d);
    }, 60);
  }

  if (QS.get('framing') === '1') {
    setTimeout(() => {
      const out = [];
      const v = new THREE.Vector3();
      const proj = p => {
        v.copy(p).project(camera);
        return [+(v.x * 0.5 + 0.5).toFixed(2), +(v.y * 0.5 + 0.5).toFixed(2), +(v.z).toFixed(2)];
      };
      for (let t = 0; t < 20; t += 2) {
        update(t);
        updateCamera(0);
        const row = { t };
        for (const A of ANIMALS) {
          const key = A.isCalf ? 'c' : 'm';
          const box = new THREE.Box3().setFromObject(A.rig.root);
          const c = box.getCenter(new THREE.Vector3());
          const s = box.getSize(new THREE.Vector3());
          row[key] = { c: proj(c), h: proj(A.rig.headG.getWorldPosition(new THREE.Vector3())), size: +s.y.toFixed(2) };
        }
        out.push(row);
      }
      document.title = 'FRAME ' + JSON.stringify(out);
    }, 60);
  }

  if (QS.get('probe') === '1') {
    setTimeout(() => {
      const out = {};
      for (const A of ANIMALS) {
        const rig = A.rig;
        updateAnimal(A, parseFloat(QS.get('pt') || '7.5'), null);
        const key = A.isCalf ? 'calf' : 'mother';
        const pv = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
        const pos = o => pv(o.getWorldPosition(new THREE.Vector3()));
        out[key] = {
          root: pos(rig.root),
          neckBase: pos(rig.neckJoints[0]),
          head: pos(rig.headG),
          muzzle: pv(rig.headG.localToWorld(rig.muzzleLocal.clone())),
          withers: pv(rig.body.localToWorld(new THREE.Vector3(0, 0.45, 0.42))),
          feet: rig.legs.map(l => pos(l.hoofG)),
          hips: rig.legs.map(l => pos(l.root)),
          bodyY: +rig.body.position.y.toFixed(2),
          pitch: +rig.body.rotation.x.toFixed(3),
          yaw: +rig.root.rotation.y.toFixed(3)
        };
      }
      update(7.5);
      out.buildMs = Math.round(performance.now() - window.__t0);
      out.ripples = waterMat.uniforms.uRipples.value.map(v => [v.x, v.y, v.z, v.w].map(n => Number.isFinite(n) ? +n.toFixed(2) : String(n)));
      out.events = rippleEvents.length;
      out.muzzle = ANIMALS[0].muzzleW ? ANIMALS[0].muzzleW.toArray().map(n => +n.toFixed(2)) : null;
      document.title = 'PROBE ' + JSON.stringify(out);
    }, 60);
  }
  if (QS.get('tex') === '1') {
    setTimeout(() => {
      const which = QS.get('which') || 'adult';
      const spec = which === 'calf' ? Giraffe.SPEC_CALF : Giraffe.SPEC_ADULT;
      const tex = Giraffe.coatTexture(which === 'calf' ? 777333 : 20260101, spec.coat);
      const cv = tex.image;
      const W = 64, H = 32;
      const c2 = document.createElement('canvas');
      c2.width = W; c2.height = H;
      const cx = c2.getContext('2d');
      cx.drawImage(cv, 0, 0, W, H);
      const d = cx.getImageData(0, 0, W, H).data;
      const chars = ' .:-=+*#%@';
      let out = '';
      let mean = [0, 0, 0];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          mean[0] += d[i]; mean[1] += d[i + 1]; mean[2] += d[i + 2];
          const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
          out += chars[Math.min(9, Math.floor(l * 10.2))];
        }
        out += '|';
      }
      mean = mean.map(v => Math.round(v / (W * H)));
      document.title = 'TEX ' + JSON.stringify(mean) + ' ' + out;
    }, 60);
  }

  window.__scene = { scene, camera, update, updateAnimal, ANIMALS, Path, runChecks, World };
})();
