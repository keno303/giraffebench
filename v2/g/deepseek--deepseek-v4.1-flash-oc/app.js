'use strict';
/* =====================================================================
   app.js - scene assembly, locomotion (planted-hoof gait + IK),
   the 20 second looping sequence, splashes and camera.
   ===================================================================== */
(function () {

  /* ------------------------------ setup ------------------------------ */
  const q = new URLSearchParams(location.search);
  const FREEZE = q.has('t') ? parseFloat(q.get('t')) : null;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.08, 900);

  const SUN_DIR = new THREE.Vector3(0.46, 0.50, 0.32).normalize();

  const shared = {
    ground: groundDetailTexture(512),
    fur: furGrainTexture(256),
    water: waterDetailTexture(256)
  };
  shared.sky = skyTexture(1024, 512, SUN_DIR);

  /* ------------------------------ path ------------------------------ */
  const PERIOD = 20.0;
  const RAW = [
    [3.9, 5.4], [0.5, 6.5], [-3.6, 5.7], [-5.8, 2.3],
    [-4.9, -1.7], [-1.5, -4.2], [2.4, -3.8], [4.9, -1.3], [5.4, 2.1]
  ];
  const PATH_L = 24.0;
  let pts = RAW.map(p => new THREE.Vector3(p[0], 0, p[1]));
  let curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const SCL = PATH_L / curve.getLength();
  pts = pts.map(p => p.clone().multiplyScalar(SCL));
  curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const L = curve.getLength();

  /* pond placed just outside the loop, beside the mid point of the path */
  const midP = curve.getPointAt(0.5);
  const midT = curve.getTangentAt(0.5);
  const leftN = new THREE.Vector3(-midT.z, 0, midT.x).normalize();
  const centroid = new THREE.Vector3();
  pts.forEach(p => centroid.add(p));
  centroid.multiplyScalar(1 / pts.length);
  const toC = new THREE.Vector3(centroid.x - midP.x, 0, centroid.z - midP.z).normalize();
  const SIDE = leftN.dot(toC) > 0 ? -1 : 1;      // sign that points away from the loop
  const outN = new THREE.Vector3().copy(leftN).multiplyScalar(SIDE);
  POND.x = midP.x + outN.x * (POND.R + 1.05);
  POND.z = midP.z + outN.z * (POND.R + 1.05);

  /* ------------------------------ world ------------------------------ */
  const sky = buildSky(scene, renderer, shared);
  scene.environment = sky.envMap;
  const fogColor = new THREE.Color(0.58, 0.655, 0.715);
  scene.fog = new THREE.Fog(fogColor, 55, 235);
  buildTerrain(scene, shared);
  const water = buildWater(scene, shared, shared.sky);
  water.uniforms.uSunDir.value.copy(SUN_DIR);
  water.uniforms.uFogColor.value.copy(fogColor);
  buildScenery(scene, shared);

  /* ------------------------------ lights ------------------------------ */
  const sun = new THREE.DirectionalLight(0xfff3e2, 2.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const SH = 15;
  sun.shadow.camera.left = -SH; sun.shadow.camera.right = SH;
  sun.shadow.camera.top = SH; sun.shadow.camera.bottom = -SH;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 130;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.42, 0.55, 0.78), new THREE.Color(0.09, 0.10, 0.05), 0.50);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0xffffff, 0.06));

  /* ------------------------------ animals ------------------------------ */
  const mother = new Giraffe(adultParams(), shared);
  const calf = new Giraffe(calfParams(), shared);
  scene.add(mother.group);
  scene.add(calf.group);

  /* per animal locomotion config */
  function makeLoco(g, opts) {
    const P = g.P;
    return {
      g: g, P: P,
      NC: opts.cycles,                       // gait cycles per lap (must be even)
      duty: 0.72,
      phases: { F_L: 0.13, B_L: 0.0, F_R: 0.63, B_R: 0.5 },
      lateral: opts.lateral,                 // swung along the outward normal
      lift: opts.lift,
      reach: opts.reach,
      sideX: {
        F_L: P.hoofL[0], F_R: -P.hoofL[0],
        B_L: P.hhL[0], B_R: -P.hhL[0]
      },
      neutZ: {
        F_L: P.hoofL[2], F_R: P.hoofL[2],
        B_L: P.hhL[2], B_R: P.hhL[2]
      }
    };
  }
  const legLen = (P, front, side) => {
    const jn = front
      ? ['shoulder' + side, 'elbow' + side, 'carpus' + side, 'fetlock' + side, 'hoof' + side]
      : ['hip' + side, 'stifle' + side, 'hock' + side, 'hf' + side, 'hh' + side];
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const a = P[jn[i]], b = P[jn[i + 1]];
      s += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    return s;
  };
  const motherLoco = makeLoco(mother, {
    cycles: 16, lateral: 0.0, lift: 0.135,
    reach: null
  });
  motherLoco.reach = {
    F_L: legLen(mother.P, true, 'L'), F_R: legLen(mother.P, true, 'R'),
    B_L: legLen(mother.P, false, 'L'), B_R: legLen(mother.P, false, 'R')
  };
  const CALF_OFF = 1.62;
  const calfLoco = makeLoco(calf, { cycles: 26, lateral: -CALF_OFF, lift: 0.085 });
  calfLoco.reach = {
    F_L: legLen(calf.P, true, 'L'), F_R: legLen(calf.P, true, 'R'),
    B_L: legLen(calf.P, false, 'L'), B_R: legLen(calf.P, false, 'R')
  };

  /* -------------------------------- time -------------------------------- */
  const TA = 7.6, TB = 12.4, SIG = 0.45;   /* TA+TB must equal PERIOD so the rest plateau
                                              is centred: u == 0.5 exactly there, which makes
                                              the gait phase a whole number -> all hooves down */
  function logcosh(x) { const a = Math.abs(x); return a + Math.log1p(Math.exp(-2 * a)) - Math.LN2; }
  function F(t) { return t - 0.5 * SIG * (logcosh((t - TA) / SIG) - logcosh((t - TB) / SIG)); }
  const F0 = F(0), F1 = F(PERIOD);
  function uOf(t) { return (F(clamp(t, 0, PERIOD)) - F0) / (F1 - F0); }
  const stopC = 0.5 * (TA + TB);   /* u == 0.5 exactly here */

  /* body path position for a given u (mother) */
  const _p = new THREE.Vector3(), _t = new THREE.Vector3();
  function pathAt(u, out) {
    u = clamp(u, 0, 1);
    out = out || new THREE.Vector3();
    return out.copy(curve.getPointAt(u));
  }
  function tangentAt(u, out) {
    out = out || new THREE.Vector3();
    out.copy(curve.getTangentAt(clamp(u, 0, 1)));
    out.y = 0;
    return out.normalize();
  }
  /* mother body centre + basis at a given u */
  function bodyBasis(u, loco, out) {
    pathAt(u, _p);
    tangentAt(u, _t);
    const nx = -_t.z * SIDE, nz = _t.x * SIDE;   /* outward normal */
    out.pos.set(_p.x + nx * loco.lateral, 0, _p.z + nz * loco.lateral);
    out.fwd.copy(_t);
    out.right.set(-_t.z, 0, _t.x);               /* animal left */
    out.pos.y = terrainHeight(out.pos.x, out.pos.z);
    return out;
  }
  function newBasis() {
    return { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), right: new THREE.Vector3() };
  }

  /* ------------------------- foot placement (no sliding) ------------------------- */
  /* world position where a foot was planted at the stance start of cycle k */
  function plantedFoot(loco, key, k, out) {
    const ph = loco.phases[key];
    const uStart = (k - ph) / loco.NC;
    if (uStart < -0.4) { /* clamp for the first cycles */ }
    const b = newBasis();
    const uu = clamp(uStart, 0, 1);
    bodyBasis(uu, loco, b);
    const stride = 1 / loco.NC * L;              /* metres per cycle */
    const landOff = 0.375 * stride;
    const z = loco.neutZ[key] + landOff;
    const x = loco.sideX[key];
    out.set(
      b.pos.x + b.fwd.x * z + b.right.x * x,
      0,
      b.pos.z + b.fwd.z * z + b.right.z * x
    );
    out.y = terrainHeight(out.x, out.z);
    return out;
  }
  const _fA = new THREE.Vector3(), _fB = new THREE.Vector3(), _fC = new THREE.Vector3();
  function footTarget(loco, key, u, out) {
    const phase = u * loco.NC + loco.phases[key];
    const k = Math.floor(phase);
    const fr = phase - k;
    if (fr < loco.duty) {
      plantedFoot(loco, key, k, out);
      return out;
    }
    const sw = (fr - loco.duty) / (1 - loco.duty);
    plantedFoot(loco, key, k, _fA);
    plantedFoot(loco, key, k + 1, _fB);
    const s = sw * sw * (3 - 2 * sw);
    out.lerpVectors(_fA, _fB, s);
    const gy = terrainHeight(out.x, out.z);
    const arc = _fA.y + (_fB.y - _fA.y) * s;
    out.y = Math.max(gy, arc) + loco.lift * Math.sin(Math.PI * sw);
    return out;
  }

  /* ------------------------- pose helpers ------------------------- */
  const _e = new THREE.Euler();
  function setRot(g, name, x, y, z) { g.byName[name].quaternion.setFromEuler(_e.set(x, y, z, 'XYZ')); }
  const _qtmp = new THREE.Quaternion();
  function addRot(g, name, x, y, z) {
    _qtmp.setFromEuler(_e.set(x, y, z, 'XYZ'));
    g.byName[name].quaternion.multiply(_qtmp);
  }

  /* ================= the mother ================= */
  const mBasis = newBasis(), cBasis = newBasis();
  const mFoot = { F_L: new THREE.Vector3(), F_R: new THREE.Vector3(), B_L: new THREE.Vector3(), B_R: new THREE.Vector3() };
  const cFoot = { F_L: new THREE.Vector3(), F_R: new THREE.Vector3(), B_L: new THREE.Vector3(), B_R: new THREE.Vector3() };
  const LEGKEYS = ['F_L', 'F_R', 'B_L', 'B_R'];

  /* drinking posture blend */
  function drinkW(t) { return smootherstep(8.2, 9.45, t) * (1 - smootherstep(10.30, 11.15, t)); }
  const POND_DIR = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q5 = new THREE.Quaternion();

  function poseAnimal(loco, t, u, basis, stumbleT) {
    const g = loco.g, P = loco.P;
    /* --- body transform --- */
    bodyBasis(u, loco, basis);
    const nrm = terrainNormal(basis.pos.x, basis.pos.z, _fC);
    /* gentler alignment so the animals do not look glued to the slope */
    const nrmSoft = _fC.clone().lerp(_up, 0.35).normalize();
    _q1.setFromUnitVectors(new THREE.Vector3(0, 0, -1), basis.fwd);
    _q2.setFromUnitVectors(_up, nrmSoft);
    g.group.quaternion.copy(_q2).multiply(_q1);
    g.group.position.set(basis.pos.x, basis.pos.y, basis.pos.z);

    /* --- root height + pose --- */
    const phase = u * loco.NC;
    const stepW = Math.sin(phase * TAU * 2.0);
    let drop = 0, pitch = 0, roll = 0;

    if (loco === motherLoco) {
      const dw = drinkW(t);
      drop = 0.95 * dw;
      pitch = -0.15 * dw;
      /* slight lean toward the water while drinking */
      POND_DIR.set(POND.x - basis.pos.x, 0, POND.z - basis.pos.z).normalize();
      const leanSide = POND_DIR.dot(basis.right);
      roll = -0.10 * dw * (leanSide > 0 ? 1 : -1);
      drop += 0.012 * stepW * (1 - dw);
    }
    /* stumble overlay (calf) */
    let st = null;
    if (stumbleT !== null && stumbleT >= 0 && stumbleT <= 1) {
      const a = smootherstep(0.0, 0.28, stumbleT) * (1 - smootherstep(0.56, 1.0, stumbleT));
      const b = smootherstep(0.04, 0.34, stumbleT) * (1 - smootherstep(0.52, 0.96, stumbleT));
      pitch += -0.62 * a;
      drop += 0.30 * b;
      roll += 0.14 * Math.sin(stumbleT * Math.PI * 2.3) * b;
      st = { a: a, b: b };
    }
    g.byName['root'].position.y = P.bodyH - drop;
    setRot(g, 'root', pitch, 0, roll);

    /* --- spine / tail / ears --- */
    const sway = Math.sin(phase * TAU);
    setRot(g, 'pelvis', 0.01 * sway, 0.03 * sway, 0);
    setRot(g, 'spine', -0.01 * sway, 0.02 * sway, 0.02 * sway);
    const tailS = Math.sin(phase * TAU * 0.5);
    setRot(g, 'tail1', 0.10 + 0.10 * tailS * 0.4, 0.10 * tailS, 0);
    setRot(g, 'tail2', 0.06, 0.16 * Math.sin(phase * TAU * 0.5 - 0.7), 0);
    setRot(g, 'tail3', 0.03, 0.20 * Math.sin(phase * TAU * 0.5 - 1.3), 0);
    setRot(g, 'earL', 0.10 + 0.05 * sway, 0.12, 0.10);
    setRot(g, 'earR', 0.10 + 0.05 * sway, -0.12, -0.10);

    /* --- neck (authored) --- */
    const bob = Math.sin(phase * TAU * 2.0);
    setRot(g, 'neck1', 0.03 + 0.022 * bob, 0.0, 0.0);
    setRot(g, 'neck2', -0.02 + 0.020 * bob, 0.0, 0.0);
    setRot(g, 'neck3', 0.02 + 0.016 * bob, 0.0, 0.0);
    setRot(g, 'neck4', 0.03 + 0.014 * bob, 0.0, 0.0);
    setRot(g, 'head', 0.02 + 0.02 * bob, 0.0, 0.0);
    setRot(g, 'jaw', 0.0, 0.0, 0.0);
    if (loco === calfLoco && st) {
      addRot(g, 'neck1', 0.30 * st.a, 0.0, 0.0);
      addRot(g, 'neck2', 0.32 * st.a, 0.0, 0.0);
      addRot(g, 'neck3', 0.28 * st.a, 0.0, 0.0);
      addRot(g, 'neck4', 0.22 * st.a, 0.0, 0.0);
      addRot(g, 'head', 0.18 * st.a - 0.30 * st.b, 0.0, 0.0);
      addRot(g, 'jaw', -0.30 * st.b, 0.0, 0.0);
    }
    /* look toward the waterhole while approaching */
    if (loco === motherLoco) {
      const dw0 = smootherstep(11.8, 14.4, t) * (1 - smootherstep(16.6, 18.6, t));
      if (dw0 > 0.001) {
        POND_DIR.set(POND.x - basis.pos.x, 0, POND.z - basis.pos.z).normalize();
        const local = POND_DIR.dot(basis.right);       /* + means to her left */
        const fwdDot = POND_DIR.dot(basis.fwd);
        const yaw = Math.atan2(local, fwdDot) * (2 - Math.min(Math.PI, Math.abs(Math.atan2(local, fwdDot))) / Math.PI * 0.7);
        addRot(g, 'neck2', 0.0, -yaw * 0.35 * dw0, 0.0);
        addRot(g, 'neck3', 0.0, -yaw * 0.35 * dw0, 0.0);
        addRot(g, 'head', 0.05 * dw0, -yaw * 0.30 * dw0, 0.0);
      }
    }
    /* remember authored neck quats for blending */
    if (loco.authored) {
      for (const n of loco.authored) loco.authored[n] = g.byName[n].quaternion.clone();
    }
  }

  const NECKN = ['neck1', 'neck2', 'neck3', 'neck4', 'head'];
  mother.authored = {}; calf.authored = {};
  for (const n of NECKN) { mother.authored[n] = new THREE.Quaternion(); calf.authored[n] = new THREE.Quaternion(); }

  /* ------------------------- the mother drinks ------------------------- */
  const _tgt = new THREE.Vector3();
  function resolveBodyHeight(loco, feet) {
    const g = loco.g;
    g.group.updateMatrixWorld(true);
    let worst = 0;
    for (const key of LEGKEYS) {
      const leg = g.legs[key];
      const sh = leg.baseBone.matrixWorld;
      /* the chain root is the first joint of the leg, a child of the base bone */
      const jb = g.byName[leg.joints[0]];
      _fA.setFromMatrixPosition(jb.matrixWorld);
      const d = _fA.distanceTo(feet[key]);
      const maxLen = loco.reach[key] * 0.965;
      if (d > maxLen) worst = Math.max(worst, d - maxLen);
    }
    if (worst > 0) {
      g.byName['root'].position.y = Math.max(0.12, g.byName['root'].position.y - worst);
      g.group.updateMatrixWorld(true);
    }
  }

  /* ------------------------- ripple + drip systems ------------------------- */
  const nowClock = { t: 0 };
  const ripPos = water.uniforms.uRipPos.value;
  const ripDat = water.uniforms.uRipDat.value;
  let ripCursor = 0;
  function emitRipple(x, z, strength, t0) {
    const i = ripCursor % MAX_RIPPLES; ripCursor++;
    ripPos[i].set(x, z, 0);
    ripDat[i].set(t0, strength, 0, 0);
  }
  const DROPS = 18;
  const dropGeo = new THREE.SphereGeometry(1, 7, 6);
  const dropMat = new THREE.MeshStandardMaterial({ color: 0xdcf0f6, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.85 });
  const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, DROPS);
  dropMesh.frustumCulled = false;
  dropMesh.castShadow = false;
  scene.add(dropMesh);
  const drops = [];
  for (let i = 0; i < DROPS; i++) drops.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, r: 0.02 });
  const _m4 = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _dv = new THREE.Vector3(), _dsc = new THREE.Vector3();
  function spawnDrop(p, v, r) {
    let best = -1, worst = -1;
    for (let i = 0; i < DROPS; i++) { if (drops[i].life <= 0) { best = i; break; } if (drops[i].life < worst || worst < 0) { worst = drops[i].life; best = i; } }
    const d = drops[best];
    d.p.copy(p); d.v.copy(v); d.life = 2.4; d.r = r;
  }
  function updateDrops(dt, tNow) {
    for (let i = 0; i < DROPS; i++) {
      const d = drops[i];
      if (d.life > 0) {
        d.life -= dt;
        d.v.y -= 9.81 * dt;
        d.p.addScaledVector(d.v, dt);
        const surf = 0.0;
        if (d.p.y <= surf) {
          d.life = 0;
          if (isWater(d.p.x, d.p.z)) emitRipple(d.p.x, d.p.z, 0.5 + 0.5 * hash2(i, nowClock.t), nowClock.t);
          else { /* small dust puff: nothing */ }
        }
      }
      if (d.life > 0) {
        const sp = d.v.length();
        _dv.copy(d.v).normalize();
        _dq.setFromUnitVectors(_up, sp > 0.01 ? _dv : _up);
        _dsc.set(d.r, d.r * (1 + Math.min(1.6, sp * 0.10) * 0.55), d.r);
        _m4.compose(d.p, _dq, _dsc);
      } else {
        _m4.makeScale(0, 0, 0);
      }
      dropMesh.setMatrixAt(i, _m4);
    }
    dropMesh.instanceMatrix.needsUpdate = true;
  }

  /* ------------------------- per frame animal update ------------------------- */
  const STUMBLE_T0 = 3.35, STUMBLE_DUR = 1.65;
  function updateMother(t, dt) {
    const g = mother, P = g.P;
    const u = uOf(t);
    poseAnimal(motherLoco, t, u, mBasis, null);
    /* foot targets: the fore legs step out sideways to brace while drinking
       (they are lifted while moving, so the hooves never slide) */
    const dw = drinkW(t);
    const splayP = {
      F_L: smootherstep(8.20, 9.05, t) * (1 - smootherstep(10.62, 11.18, t)),
      F_R: smootherstep(8.58, 9.45, t) * (1 - smootherstep(10.28, 10.86, t))
    };
    for (const key of LEGKEYS) {
      const ft = footTarget(motherLoco, key, u, mFoot[key]);
      if (key[0] === 'F') {
        const p = splayP[key];
        const sgn = key[2] === 'L' ? 1 : -1;
        ft.addScaledVector(mBasis.right, sgn * 0.62 * p);
        ft.addScaledVector(mBasis.fwd, 0.03 * p);
        ft.y = terrainHeight(ft.x, ft.z) + 0.17 * Math.sin(Math.PI * clamp01(p));
      }
    }
    resolveBodyHeight(motherLoco, mFoot);
    for (const key of LEGKEYS) g.solveLeg(key, mFoot[key], 9);
    g.group.updateMatrixWorld(true);
    /* level hooves with the ground */
    for (const key of LEGKEYS) {
      const leg = g.legs[key];
      const fb = g.byName[leg.joints[3]];
      fb.getWorldQuaternion(_q1);
      _q2.copy(g.group.quaternion);
      g.byName[leg.hoof].quaternion.copy(_q1).invert().multiply(_q2);
    }
    /* neck: blend the authored pose with the drinking IK */
    if (dw > 0.001) {
      POND_DIR.set(POND.x - mBasis.pos.x, 0, POND.z - mBasis.pos.z).normalize();
      const reachH = 1.16;
      const sip = Math.sin(t * 3.1) * 0.035 * dw;
      _tgt.set(
        mBasis.pos.x + POND_DIR.x * reachH,
        -0.055 + sip,
        mBasis.pos.z + POND_DIR.z * reachH
      );
      /* the target must stay over the water */
      const dist = Math.hypot(_tgt.x - POND.x, _tgt.z - POND.z);
      const Re = pondRadiusAt(Math.atan2(_tgt.z - POND.z, _tgt.x - POND.x));
      if (dist > Re - 0.35) {
        const k = (Re - 0.35) / dist;
        _tgt.x = POND.x + (_tgt.x - POND.x) * k;
        _tgt.z = POND.z + (_tgt.z - POND.z) * k;
      }
      g.solveNeck(_tgt, 12);
      for (const n of NECKN) {
        _q5.copy(g.byName[n].quaternion);
        g.byName[n].quaternion.slerpQuaternions(g.authored[n], _q5, dw);
      }
      setRot(g, 'jaw', -0.42 * dw * (0.5 + 0.5 * Math.sin(t * 3.1)), 0, 0);
      g.group.updateMatrixWorld(true);
      return { dw: dw };
    }
    g.group.updateMatrixWorld(true);
    return { dw: 0 };
  }

  function updateCalf(t, dt) {
    const g = calf, P = g.P;
    const DELAY = 2.0;
    const tLag = clamp(t - DELAY, -PERIOD, PERIOD);
    const u = uOf(tLag < 0 ? tLag + PERIOD : tLag);
    let stumbleT = -1;
    if (t >= STUMBLE_T0 && t <= STUMBLE_T0 + STUMBLE_DUR) stumbleT = (t - STUMBLE_T0) / STUMBLE_DUR;
    poseAnimal(calfLoco, t, u, cBasis, stumbleT);
    for (const key of LEGKEYS) footTarget(calfLoco, key, u, cFoot[key]);
    resolveBodyHeight(calfLoco, cFoot);
    for (const key of LEGKEYS) g.solveLeg(key, cFoot[key], 9);
    g.group.updateMatrixWorld(true);
    for (const key of LEGKEYS) {
      const leg = g.legs[key];
      const fb = g.byName[leg.joints[3]];
      fb.getWorldQuaternion(_q1);
      _q2.copy(g.group.quaternion);
      g.byName[leg.hoof].quaternion.copy(_q1).invert().multiply(_q2);
    }
    /* the calf lowers its head to the ground while its mother is away */
    const graze = smootherstep(11.4, 12.8, t) * (1 - smootherstep(13.6, 14.6, t));
    if (graze > 0.001) {
      addRot(g, 'neck1', 0.55 * graze, 0, 0);
      addRot(g, 'neck2', 0.62 * graze, 0, 0);
      addRot(g, 'neck3', 0.52 * graze, 0, 0);
      addRot(g, 'neck4', 0.40 * graze, 0, 0);
      addRot(g, 'head', 0.30 * graze, 0, 0);
    }
    g.group.updateMatrixWorld(true);
    return { stumbleT: stumbleT };
  }

  /* muzzle contact ripples + drips */
  let lastMuzzleRipple = -10;
  let dripTimer = 0;
  const _mw = new THREE.Vector3();
  function updateWaterContact(t, dt, state) {
    mother.muzzleWorld(_mw);
    const inWater = isWater(_mw.x, _mw.z);
    /* continuous lap ripples while drinking */
    if (state.dw > 0.35 && inWater && _mw.y < 0.06) {
      if (t - lastMuzzleRipple > 0.24) {
        lastMuzzleRipple = t;
        emitRipple(_mw.x, _mw.z, 0.75, nowClock.t);
      }
    }
    /* drips while she lifts her head */
    const lift = smootherstep(10.20, 10.60, t) * (1 - smootherstep(11.30, 11.80, t));
    if (lift > 0.25) {
      dripTimer -= dt;
      if (dripTimer <= 0) {
        dripTimer = 0.085 + hash2(t * 31.7, 3.3) * 0.10;
        const spread = 0.05;
        spawnDrop(
          new THREE.Vector3(
            _mw.x + (hash2(t * 11.1, 1.0) - 0.5) * spread,
            _mw.y - 0.01,
            _mw.z + (hash2(t * 17.3, 2.0) - 0.5) * spread),
          new THREE.Vector3((hash2(t * 3.7, 4) - 0.5) * 0.35, -0.25 - hash2(t * 5.1, 5) * 0.4, (hash2(t * 7.9, 6) - 0.5) * 0.35),
          0.016 + hash2(t * 9.1, 7) * 0.012
        );
      }
    }
    /* a few drips kept running just after the mouth left the water */
    updateDrops(dt, t);
  }

  /* ------------------------- camera ------------------------- */
  let camAz = q.has('az') ? parseFloat(q.get('az')) * Math.PI / 180 : 0.62;
  let camEl = q.has('el') ? parseFloat(q.get('el')) * Math.PI / 180 : 0.20;
  let camDist = q.has('d') ? parseFloat(q.get('d')) : 15.5;
  const camTarget = new THREE.Vector3(0, 2.2, 0);
  let drag = false, lastX = 0, lastY = 0;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { drag = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointerup', e => { drag = false; try { el.releasePointerCapture(e.pointerId); } catch (err) { } });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    camAz -= (e.clientX - lastX) * 0.006;
    camEl = clamp(camEl + (e.clientY - lastY) * 0.0045, 0.02, 1.32);
    lastX = e.clientX; lastY = e.clientY;
  });
  el.addEventListener('wheel', e => {
    e.preventDefault();
    camDist = clamp(camDist * (1 + Math.sign(e.deltaY) * 0.09), 5.0, 60.0);
  }, { passive: false });
  /* touch pinch */
  let pinch0 = 0;
  el.addEventListener('touchmove', e => {
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinch0) camDist = clamp(camDist * (pinch0 / d), 5.0, 60.0);
      pinch0 = d;
    }
  }, { passive: true });
  el.addEventListener('touchend', () => { pinch0 = 0; });
  el.style.cursor = 'grab';

  /* ------------------------- main loop ------------------------- */
  const clock = new THREE.Clock();
  const t0ms = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let state = { dw: 0 };
  const _mid = new THREE.Vector3();
  const _camPos = new THREE.Vector3();

  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    nowClock.t += dt;
    /* wall-clock driven so the sequence always lasts exactly 20 s */
    const elapsed = ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0ms) / 1000;
    const t = FREEZE !== null ? FREEZE : (elapsed % PERIOD);

    state = updateMother(t, dt);
    updateCalf(t, dt);
    updateWaterContact(t, dt, state);
    water.uniforms.uTime.value = nowClock.t;

    /* shadow + fog follow the animals */
    _mid.set(
      (mother.group.position.x + calf.group.position.x) * 0.5,
      (mother.group.position.y + calf.group.position.y) * 0.5,
      (mother.group.position.z + calf.group.position.z) * 0.5
    );
    sun.target.position.copy(_mid);
    sun.position.copy(_mid).addScaledVector(SUN_DIR, 45);
    sun.target.updateMatrixWorld();

    /* camera */
    const want = _mid.clone().lerp(new THREE.Vector3(POND.x, 0, POND.z), 0.28);
    want.y = _mid.y + 1.5;
    camTarget.lerp(want, FREEZE !== null ? 1.0 : 0.045);
    _camPos.set(
      camTarget.x + camDist * Math.cos(camEl) * Math.sin(camAz),
      camTarget.y + camDist * Math.sin(camEl) + 0.6,
      camTarget.z + camDist * Math.cos(camEl) * Math.cos(camAz)
    );
    const minY = terrainHeight(_camPos.x, _camPos.z) + 0.6;
    if (_camPos.y < minY) _camPos.y = minY;
    camera.position.copy(_camPos);
    camera.lookAt(camTarget);

    renderer.render(scene, camera);
    window.__ready = true;
    if (q.has('dbg')) {
      const mw = new THREE.Vector3(); mother.muzzleWorld(mw);
      document.body.setAttribute('data-dbg', JSON.stringify({
        t: +t.toFixed(2), pond: [+POND.x.toFixed(2), +POND.z.toFixed(2)],
        motherPos: mother.group.position.toArray().map(v => +v.toFixed(2)),
        calfPos: calf.group.position.toArray().map(v => +v.toFixed(2)),
        muzzle: mw.toArray().map(v => +v.toFixed(2)),
        dw: +state.dw.toFixed(2),
        drips: drops.reduce((a, d) => a + (d.life > 0 ? 1 : 0), 0),
        ripples: ripCursor,
        sep: +mother.group.position.distanceTo(calf.group.position).toFixed(2),
        u: +uOf(t).toFixed(4),
        waterAlpha: water.mesh.visible, camY: +camera.position.y.toFixed(2),
        feet: LEGKEYS.map(k => mFoot[k].toArray().map(v => +v.toFixed(2))),
        calfFeet: LEGKEYS.map(k => cFoot[k].toArray().map(v => +v.toFixed(2)))
      }));
    }
    requestAnimationFrame(frame);
  }
  frame();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
