/* Scene assembly, choreography and render loop. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcaa277);
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 320);

  // ---------------------------------------------------------------- mouse orbit
  const orbit = {
    target: new V3(-0.25, 2.15, 0.0),
    theta: -1.22, phi: 1.37, radius: 15.2,
    dragging: false, lastX: 0, lastY: 0, vTheta: 0, vPhi: 0,
    minPhi: 0.28, maxPhi: 1.53, minR: 6.0, maxR: 36,
    update: function () {
      this.theta += this.vTheta; this.phi += this.vPhi;
      this.vTheta *= 0.88; this.vPhi *= 0.88;
      this.phi = G.clamp(this.phi, this.minPhi, this.maxPhi);
      const sp = Math.sin(this.phi);
      camera.position.set(
        this.target.x + this.radius * sp * Math.sin(this.theta),
        this.target.y + this.radius * Math.cos(this.phi),
        this.target.z + this.radius * sp * Math.cos(this.theta)
      );
      camera.lookAt(this.target);
    }
  };
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', function (e) {
    orbit.dragging = true; orbit.lastX = e.clientX; orbit.lastY = e.clientY;
    orbit.vTheta = 0; orbit.vPhi = 0;
    document.body.classList.add('dragging');
    if (dom.setPointerCapture) { try { dom.setPointerCapture(e.pointerId); } catch (err) {} }
  });
  dom.addEventListener('pointermove', function (e) {
    if (!orbit.dragging) return;
    const dx = e.clientX - orbit.lastX, dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX; orbit.lastY = e.clientY;
    orbit.vTheta = -dx * 0.0045;
    orbit.vPhi = -dy * 0.0040;
    orbit.update();
  });
  function endDrag() { orbit.dragging = false; document.body.classList.remove('dragging'); }
  dom.addEventListener('pointerup', endDrag);
  dom.addEventListener('pointercancel', endDrag);
  dom.addEventListener('lostpointercapture', endDrag);
  dom.addEventListener('wheel', function (e) {
    e.preventDefault();
    orbit.radius = G.clamp(orbit.radius * Math.exp(e.deltaY * 0.0011), orbit.minR, orbit.maxR);
    orbit.update();
  }, { passive: false });
  dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  orbit.update();

  // ---------------------------------------------------------------- world
  const world = G.buildWorld(scene, renderer);

  // ---------------------------------------------------------------- paths
  const MOTHER_PTS = [
    [-5.60, 2.85], [-4.50, 2.20], [-3.15, 1.50], [-2.72, 0.45], [-3.35, -1.05],
    [-1.25, -3.40], [1.80, -3.20], [3.55, -0.35], [3.20, 2.35], [0.70, 3.85], [-2.15, 3.65]
  ];
  const CALF_PTS = [
    [-1.20, 3.95], [-2.30, 2.95], [-3.25, 1.05], [-3.35, -0.95], [-1.10, -3.05],
    [1.60, -2.90], [3.25, -0.25], [2.90, 2.15], [0.60, 3.55]
  ];
  function makePath(pts) {
    return new THREE.CatmullRomCurve3(pts.map(function (p) { return new V3(p[0], 0, p[1]); }), true, 'centripetal', 0.5);
  }
  const motherPath = makePath(MOTHER_PTS);
  const calfPath = makePath(CALF_PTS);
  const Lm = motherPath.getLength();
  const Lc = calfPath.getLength();

  // ---------------- mother timeline
  const sD = G.findClosestU(motherPath, -3.15, 1.50, 2000) * Lm;
  const motherDuty = 0.82;
  const motherCycle = Lm / 18;                       // integer number of gait cycles per loop
  const motherPhase = G.mod(0.025 - sD / motherCycle, 1); // all hooves down when she stops to drink
  const T_M_STOP = 1.75, T_M_GO = 5.15;
  function motherS(t) {
    if (t < T_M_STOP) return sD * (t / T_M_STOP);
    if (t < T_M_GO) return sD;
    return sD + (Lm - sD) * ((t - T_M_GO) / (G.LOOP - T_M_GO));
  }

  // ---------------- calf timeline
  const calfDuty = 0.82;
  const calfCycle = Lc / 22;
  const calfPhase = 0.025;
  const T_C_START = 0.70;
  const vC1 = 1.05;
  const sStopC = calfCycle;                         // exactly one cycle -> all hooves down
  const T_C_STUMBLE = T_C_START + sStopC / vC1;
  const STUMBLE_DUR = 1.65;
  const T_C_RESUME = 5.30;
  const vC2 = (Lc - sStopC) / (G.LOOP - T_C_RESUME);
  function calfS(t) {
    if (t < T_C_START) return 0;
    if (t < T_C_STUMBLE) return vC1 * (t - T_C_START);
    if (t < T_C_RESUME) return sStopC;
    return sStopC + vC2 * (t - T_C_RESUME);
  }

  // ---------------------------------------------------------------- animals
  const mother = new G.Giraffe({
    name: 'mother', scene: scene, path: motherPath, isCalf: false,
    cycleDist: motherCycle, duty: motherDuty, phaseShift: motherPhase
  });
  const calf = new G.Giraffe({
    name: 'calf', scene: scene, path: calfPath, isCalf: true,
    cycleDist: calfCycle, duty: calfDuty, phaseShift: calfPhase
  });

  function motherPose(t) {
    const lower = G.smoothstep(1.58, 2.42, t);
    const raise = G.smoothstep(4.62, 5.52, t);
    const drink = lower * (1 - raise);
    return {
      s: motherS(t),
      drinkBlend: drink,
      drinkTargetR: 2.22,
      pitch: 0.060 * drink + 0.010 * Math.sin(t * 1.7) * (1 - drink),
      roll: 0.014 * Math.sin(t * 1.3 + 0.4) + 0.012 * drink * Math.sin(t * 4.6),
      bob: -0.030 * drink,
      yaw: 0.0,
      lookYaw: 0.10 * Math.sin(t * 0.8 + 0.3) * (1 - drink),
      tailSwish: 1.0 + 0.7 * drink
    };
  }

  function calfPose(t) {
    const pose = {
      s: calfS(t), drinkBlend: 0, pitch: 0, roll: 0, bob: 0, yaw: 0, lookYaw: 0,
      tailSwish: 1.0, legOverride: []
    };
    const u = (t - T_C_STUMBLE) / STUMBLE_DUR;
    if (u > 0 && u < 1) {
      const p1 = G.pulse(0.02, 0.52, u);
      const p2 = G.pulse(0.40, 0.86, u);
      const p3 = G.pulse(0.68, 1.0, u);
      pose.pitch = 0.26 * p1 - 0.070 * p2 + 0.035 * p3;
      pose.roll = -0.33 * p1 + 0.20 * p2 - 0.07 * p3;
      pose.bob = -0.105 * p1 - 0.040 * p2 - 0.012 * p3;
      pose.yaw = 0.10 * p1 - 0.065 * p2 + 0.025 * p3;
      pose.lookYaw = 0.28 * p1 - 0.17 * p2;
      pose.tailSwish = 2.4;
      const lf = G.pulse(0.14, 0.42, u);
      const rf = G.pulse(0.44, 0.76, u);
      if (rf > 0) pose.legOverride.push({ name: 'FR', lift: rf });
      if (lf > 0) pose.legOverride.push({ name: 'FL', lift: lf });
    } else if (t > T_C_STUMBLE + STUMBLE_DUR && t < T_C_RESUME) {
      const dt = t - (T_C_STUMBLE + STUMBLE_DUR);
      const w = Math.exp(-dt * 3.8) * Math.sin(dt * 14.0);
      pose.roll = 0.038 * w;
      pose.pitch = 0.018 * w;
      pose.lookYaw = 0.13 * Math.sin(dt * 1.6 + 0.3);
      pose.tailSwish = 1.6;
    } else if (t < T_C_START) {
      pose.lookYaw = 0.09 * Math.sin(t * 1.4 + 0.5);
    }
    return pose;
  }

  // ---------------------------------------------------------------- ripples and drips
  const rippleEvents = [];   // primary ripples (drive both water shader and ring meshes)
  const ringEvents = [];     // ring meshes (two per primary ripple)
  const dripEvents = [];

  // random-ish but deterministic helper
  function rnd(i) { return G.mulberry32(1000 + i * 7919)(); }

  // 1) ripples from the mother's muzzle touching the water while drinking
  let ti = 0;
  for (let tt = 2.28; tt <= 4.80; tt += 0.36) {
    mother.update(tt, motherPose(tt));
    const m = mother.mouthWorld;
    rippleEvents.push({ t: tt, x: m.x, z: m.z, strength: 0.72, life: 2.0 });
    ti++;
  }

  // 2) drips falling from her mouth as she lifts her head and walks away
  const dripTimes = [4.96, 5.12, 5.28, 5.45, 5.64, 5.85, 6.08, 6.34, 6.63, 6.96, 7.32, 7.72, 8.16];
  dripTimes.forEach(function (ts, i) {
    mother.update(ts, motherPose(ts));
    const o = mother.mouthWorld.clone();
    // nudge the source to the lip and give a small forward/sideways velocity
    const f = mother.headDirWorld;
    const sx = o.x + f.x * 0.04, sy = Math.max(o.y - 0.02, G.WATER_Y + 0.06), sz = o.z + f.z * 0.04;
    const vx = f.x * (0.32 + rnd(i) * 0.22) + (rnd(i + 31) - 0.5) * 0.16;
    const vz = f.z * (0.32 + rnd(i + 17) * 0.22) + (rnd(i + 53) - 0.5) * 0.16;
    const vy = -0.05 - rnd(i + 5) * 0.15;
    const g = 9.81;
    let hitT = 0, hx = sx, hy = sy, hz = sz, water = false;
    for (let tau = 0.01; tau < 3.0; tau += 0.005) {
      const x = sx + vx * tau, z = sz + vz * tau;
      const y = sy + vy * tau - 0.5 * g * tau * tau;
      const gh = G.groundHeight(x, z);
      const inWater = (gh < G.WATER_Y - 0.005) && (Math.sqrt(x * x + z * z) < 2.7);
      const surface = inWater ? G.WATER_Y : gh;
      if (y <= surface) { hitT = tau; hx = x; hy = surface; hz = z; water = inWater; break; }
    }
    const ev = { t0: ts, x0: sx, y0: sy, z0: sz, vx: vx, vy: vy, vz: vz, tHit: hitT, xHit: hx, yHit: hy, zHit: hz, water: water };
    dripEvents.push(ev);
    if (water) {
      rippleEvents.push({ t: ts + hitT, x: hx, z: hz, strength: 0.95, life: 2.1 });
    }
  });

  // Build two expanding rings for each primary ripple.
  rippleEvents.forEach(function (ev, i) {
    ringEvents.push({ t: ev.t, x: ev.x, z: ev.z, strength: ev.strength, life: ev.life, delay: 0 });
    ringEvents.push({ t: ev.t + 0.26, x: ev.x, z: ev.z, strength: ev.strength * 0.62, life: ev.life * 0.85, delay: 0.26 });
  });
  ringEvents.forEach(function (ev) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xe9f5f8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(world.rippleRingGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(ev.x, G.WATER_Y + 0.035, ev.z);
    mesh.renderOrder = 3;
    mesh.visible = false;
    scene.add(mesh);
    ev.mesh = mesh;
  });

  // Drip droplet meshes.
  const dripGeo = new THREE.SphereGeometry(0.030, 8, 6);
  const dripMat = new THREE.MeshStandardMaterial({
    color: 0xbfe4f2, emissive: 0x2a4a55, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.92
  });
  dripEvents.forEach(function (ev) {
    const m = new THREE.Mesh(dripGeo, dripMat);
    m.visible = false;
    m.castShadow = false;
    scene.add(m);
    ev.mesh = m;
  });

  function updateEffects(t) {
    // ring meshes
    for (let i = 0; i < ringEvents.length; i++) {
      const ev = ringEvents[i];
      const age = t - ev.t;
      if (age >= 0 && age < ev.life) {
        const radius = 0.10 + age * 0.62;
        ev.mesh.visible = true;
        ev.mesh.scale.set(radius, radius, 1);
        ev.mesh.material.opacity = ev.strength * 0.62 * Math.pow(1 - age / ev.life, 1.55);
      } else {
        ev.mesh.visible = false;
      }
    }
    // water shader ripple slots (up to 8 strongest active)
    const active = [];
    for (let i = 0; i < rippleEvents.length; i++) {
      const ev = rippleEvents[i];
      const age = t - ev.t;
      if (age >= 0 && age < ev.life) active.push({ ev: ev, age: age });
    }
    active.sort(function (a, b) { return (b.ev.strength * (1 - b.age / b.ev.life)) - (a.ev.strength * (1 - a.age / a.ev.life)); });
    const arr = world.waterMat.uniforms.uRipples.value;
    for (let i = 0; i < 8; i++) {
      if (i < active.length) {
        arr[i].set(active[i].ev.x, active[i].ev.z, active[i].age, active[i].ev.strength * 0.9);
      } else {
        arr[i].set(0, 0, 0, 0);
      }
    }
    // droplets
    for (let i = 0; i < dripEvents.length; i++) {
      const ev = dripEvents[i];
      const age = t - ev.t0;
      if (age >= 0 && age < ev.tHit) {
        ev.mesh.visible = true;
        const y = ev.y0 + ev.vy * age - 4.905 * age * age;
        ev.mesh.position.set(ev.x0 + ev.vx * age, y, ev.z0 + ev.vz * age);
        const stretch = 1.0 + Math.min(2.4, age * 4.5);
        ev.mesh.scale.set(0.82 / Math.sqrt(stretch), stretch, 0.82 / Math.sqrt(stretch));
        ev.mesh.material.opacity = 0.92;
      } else {
        ev.mesh.visible = false;
      }
    }
  }

  // ---------------------------------------------------------------- frame loop
  const params = new URLSearchParams(window.location.search);
  const freezeT = params.has('t') ? parseFloat(params.get('t')) : null;

  function updateScene(t) {
    t = G.mod(t, G.LOOP);
    mother.update(t, motherPose(t));
    calf.update(t, calfPose(t));
    world.update(t);
    updateEffects(t);
  }

  orbit.update();
  updateScene(freezeT === null ? 0 : freezeT);

  const startTime = performance.now();
  let frameCount = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const t = freezeT !== null ? freezeT : (((now - startTime) / 1000) % G.LOOP);
    updateScene(t);
    orbit.update();
    renderer.render(scene, camera);
    frameCount++;
  }
  requestAnimationFrame(frame);

  // Debug / verification hooks (not visible in the scene).
  window.__scene = scene;
  window.__world = world;
  window.__mother = mother;
  window.__calf = calf;
  window.__orbit = orbit;
  window.__updateScene = updateScene;
  window.__getFrameCount = function () { return frameCount; };
  window.__info = {
    three: THREE.REVISION,
    Lm: Lm, Lc: Lc, sD: sD,
    motherCycle: motherCycle, motherPhase: motherPhase,
    calfCycle: calfCycle, calfPhase: calfPhase,
    T_C_STUMBLE: T_C_STUMBLE, T_C_RESUME: T_C_RESUME, vC2: vC2
  };
})();
