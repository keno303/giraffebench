/* Scene assembly, 20 second loop choreography, water effects and camera orbit. */
(function () {
  'use strict';
  var G = window.G;
  var TAU = G.TAU;

  var CYCLE = 20.0;
  var RX = 3.40, RZ = 1.52, CZ = 5.24;
  // Ramanujan's ellipse perimeter; the walk path is the flat loop around the near shore.
  var PATH_LEN = Math.PI * (3 * (RX + RZ) - Math.sqrt((3 * RX + RZ) * (RX + 3 * RZ)));
  var DRINK_DIST = PATH_LEN * 0.25;   // inner lane, x = 0, z = 3.72
  var CALF_LAG = 3.30;

  /* ----------------------------------------------------------- renderer */
  var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9b88e, 26, 78);

  var camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(6.7, 6.4, 12.1);

  /* --------------------------------------------------------- the world */
  var windUniform = { value: 0 };
  var sky = World.createSky(scene);
  var lights = World.createLights(scene);
  var ground = World.createGround(scene);
  var water = World.createWater(scene);
  var grass = World.createGrass(scene, windUniform);
  var reeds = World.createReeds(scene);
  World.createRocks(scene);
  World.createAcacias(scene);
  World.createHills(scene);

  /* --------------------------------------------------------- the animals */
  var mother = new Giraffe(scene, GiraffeConfigs.adult);
  var calf = new Giraffe(scene, GiraffeConfigs.calf);

  function pathPoint(d, out) {
    out = out || {};
    var th = Math.PI + (d / PATH_LEN) * TAU;
    out.x = RX * Math.cos(th);
    out.z = CZ + RZ * Math.sin(th);
    var dx = -RX * Math.sin(th), dz = RZ * Math.cos(th);
    out.yaw = Math.atan2(dx, dz);
    return out;
  }

  /* Mother: walks in, stops at the water, drinks, lifts her head and walks on.
     Calf: follows, stops a little way back, stumbles while the mother drinks,
     recovers, and follows again.  All curves meet themselves at t = 0 / 20. */
  function motherProgress(t) {
    t = G.mod(t, CYCLE);
    if (t < 0.70) return 0;
    if (t < 4.90) return DRINK_DIST * G.trapezoid((t - 0.70) / 4.20, 0.22, 0.24);
    if (t < 11.00) return DRINK_DIST;
    if (t < 19.42) return DRINK_DIST + (PATH_LEN - DRINK_DIST) * G.trapezoid((t - 11.00) / 8.42, 0.12, 0.16);
    return PATH_LEN;
  }
  function calfProgress(t) {
    t = G.mod(t, CYCLE);
    if (t < 1.30) return 0;
    if (t < 6.00) return DRINK_DIST * G.trapezoid((t - 1.30) / 4.70, 0.22, 0.24);
    if (t < 11.20) return DRINK_DIST;
    if (t < 19.58) return DRINK_DIST + (PATH_LEN - DRINK_DIST) * G.trapezoid((t - 11.20) / 8.38, 0.12, 0.16);
    return PATH_LEN;
  }
  function progressSpeed(fn, t) {
    var p = G.mod(t, CYCLE);
    var eps = 0.015;
    var p2 = Math.min(p + eps, CYCLE);
    return (fn(p2) - fn(p)) / Math.max(1e-5, p2 - p);
  }

  var STUMBLE_T0 = 6.75;
  function stumbleAmount(t) {
    // sudden trip, wobbly attempt to catch herself, then a soft overshoot and recovery
    return G.pulse(t, 6.75, 7.10, 8.15, 8.88);
  }
  function calfFootAdjust(leg, t) {
    if (leg.front && leg.side === 1) {
      var k = G.pulse(t, 6.82, 7.02, 8.28, 8.78);
      return { x: 0.16 * k, z: 0.10 * k };
    }
    if (leg.front && leg.side === -1) {
      var k2 = G.pulse(t, 7.20, 7.42, 8.05, 8.48);
      return { x: -0.045 * k2, z: -0.025 * k2 };
    }
    return null;
  }

  // initial placement
  (function initAnimals() {
    var pm = pathPoint(0), pc = pathPoint(-CALF_LAG);
    mother.root.position.set(pm.x, G.terrainHeight(pm.x, pm.z), pm.z);
    mother.root.rotation.y = pm.yaw;
    mother.resetFeet(pm.x, pm.z, pm.yaw);
    calf.root.position.set(pc.x, G.terrainHeight(pc.x, pc.z), pc.z);
    calf.root.rotation.y = pc.yaw;
    calf.resetFeet(pc.x, pc.z, pc.yaw);
  })();

  /* ---------------------------------------------------------- water FX */
  var UP = new THREE.Vector3(0, 1, 0);

  function WaterFX() {
    this.ripples = [];
    for (var i = 0; i < 14; i++) this.ripples.push({ x: 0, z: 0, age: 0, strength: 0, active: false });
    this.rippleLife = 3.4;

    var dropGeo = new THREE.SphereGeometry(1, 10, 8);
    var dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfeaff, roughness: 0.04, metalness: 0.0,
      transparent: true, opacity: 0.88, clearcoat: 1.0, clearcoatRoughness: 0.05
    });
    this.dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, 30);
    this.dropMesh.frustumCulled = false;
    scene.add(this.dropMesh);
    this.drops = [];
    for (var d = 0; d < 30; d++) {
      this.drops.push({ active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3() });
    }

    var splashMat = new THREE.MeshBasicMaterial({ color: 0xe2f5ff, transparent: true, opacity: 0.82 });
    this.splashMesh = new THREE.InstancedMesh(dropGeo, splashMat, 56);
    this.splashMesh.frustumCulled = false;
    scene.add(this.splashMesh);
    this.splashes = [];
    for (var s = 0; s < 56; s++) {
      this.splashes.push({ active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 });
    }

    // crisp expanding rings layered over the shader ripples so every touch reads clearly
    this.rings = [];
    var ringGeo = new THREE.RingGeometry(0.88, 1.0, 56);
    for (var r = 0; r < 14; r++) {
      var rm = new THREE.MeshBasicMaterial({
        color: 0xd9f4ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var ring = new THREE.Mesh(ringGeo, rm);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = G.WATER_LEVEL + 0.012;
      ring.visible = false;
      ring.renderOrder = 3;
      scene.add(ring);
      this.rings.push(ring);
    }

    this.dummy = new THREE.Object3D();
    this.rng = G.mulberry32(31415);
    this.dropCount = 0;
    this.splashCount = 0;
    this.waterHits = 0;
    this.shoreHits = 0;
  }

  WaterFX.prototype.addRipple = function (x, z, strength) {
    if (!G.isWater(x, z)) return false;
    var slot = null, oldest = -1;
    for (var i = 0; i < this.ripples.length; i++) {
      var r = this.ripples[i];
      if (!r.active) { slot = r; break; }
      if (r.age > oldest) { oldest = r.age; slot = r; }
    }
    slot.x = x; slot.z = z; slot.age = 0; slot.strength = strength; slot.active = true;
    return true;
  };

  WaterFX.prototype.emitDrop = function (pos, vel) {
    for (var i = 0; i < this.drops.length; i++) {
      var d = this.drops[i];
      if (!d.active) {
        d.active = true;
        d.pos.copy(pos);
        d.vel.copy(vel);
        this.dropCount++;
        return true;
      }
    }
    return false;
  };

  WaterFX.prototype.spawnSplash = function (pos, n) {
    for (var k = 0; k < n; k++) {
      for (var i = 0; i < this.splashes.length; i++) {
        var s = this.splashes[i];
        if (!s.active) {
          s.active = true;
          s.pos.set(pos.x + (this.rng() - 0.5) * 0.04, G.WATER_LEVEL + 0.01, pos.z + (this.rng() - 0.5) * 0.04);
          var a = this.rng() * TAU, sp = 0.35 + this.rng() * 0.55;
          s.vel.set(Math.cos(a) * sp * 0.5, 0.9 + this.rng() * 0.9, Math.sin(a) * sp * 0.5);
          s.life = 0.34 + this.rng() * 0.16;
          this.splashCount++;
          break;
        }
      }
    }
  };

  WaterFX.prototype.update = function (dt) {
    var i, r;
    // ripples
    var uni = water.uniforms.uRipples.value;
    for (i = 0; i < this.ripples.length; i++) {
      r = this.ripples[i];
      if (r.active) {
        r.age += dt;
        if (r.age > this.rippleLife) r.active = false;
      }
      if (r.active) uni[i].set(r.x, r.z, r.age, r.strength);
      else uni[i].set(0, 0, 0, 0);
      var ring = this.rings[i];
      if (r.active) {
        ring.visible = true;
        ring.position.x = r.x; ring.position.z = r.z;
        var rs = 0.14 + r.age * 0.52;
        ring.scale.set(rs, rs, 1);
        ring.material.opacity = G.clamp(r.strength, 0, 1) * 0.40 * Math.exp(-r.age * 1.05) * G.smoothstep(0, 0.08, r.age);
      } else {
        ring.visible = false;
      }
    }
    // falling drops
    for (i = 0; i < this.drops.length; i++) {
      var d = this.drops[i];
      if (!d.active) continue;
      d.vel.y -= 9.8 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y <= G.WATER_LEVEL + 0.012) {
        if (G.isWater(d.pos.x, d.pos.z)) {
          this.addRipple(d.pos.x, d.pos.z, 1.15);
          this.spawnSplash(d.pos, 3);
          this.waterHits++;
        } else {
          this.shoreHits++;
        }
        d.active = false;
      } else if (d.pos.y <= G.terrainHeight(d.pos.x, d.pos.z) + 0.008) {
        this.shoreHits++;
        d.active = false;
      }
    }
    // splash droplets
    for (i = 0; i < this.splashes.length; i++) {
      var s = this.splashes[i];
      if (!s.active) continue;
      s.vel.y -= 9.8 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.life -= dt;
      if (s.life <= 0 || s.pos.y < G.terrainHeight(s.pos.x, s.pos.z)) s.active = false;
    }
    // write drop instances
    var dummy = this.dummy;
    var vtmp = new THREE.Vector3();
    for (i = 0; i < this.drops.length; i++) {
      var dr = this.drops[i];
      if (!dr.active) {
        dummy.position.set(0, -50, 0); dummy.scale.set(0.0001, 0.0001, 0.0001); dummy.quaternion.identity();
      } else {
        dummy.position.copy(dr.pos);
        var sp = dr.vel.length();
        if (sp > 1e-4) {
          vtmp.copy(dr.vel).multiplyScalar(1 / sp);
          dummy.quaternion.setFromUnitVectors(UP, vtmp);
        }
        var stretch = 1.0 + Math.min(2.2, sp * 0.38);
        dummy.scale.set(0.016, 0.031 * stretch, 0.016);
      }
      dummy.updateMatrix();
      this.dropMesh.setMatrixAt(i, dummy.matrix);
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;

    for (i = 0; i < this.splashes.length; i++) {
      var ss = this.splashes[i];
      if (!ss.active) {
        dummy.position.set(0, -50, 0); dummy.scale.set(0.0001, 0.0001, 0.0001); dummy.quaternion.identity();
      } else {
        dummy.position.copy(ss.pos);
        dummy.quaternion.identity();
        var k = 0.006 + 0.008 * G.clamp(ss.life / 0.35, 0, 1);
        dummy.scale.set(k, k, k);
      }
      dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
  };

  WaterFX.prototype.activeDropCount = function () {
    var n = 0; for (var i = 0; i < this.drops.length; i++) if (this.drops[i].active) n++; return n;
  };
  WaterFX.prototype.activeRippleCount = function () {
    var n = 0; for (var i = 0; i < this.ripples.length; i++) if (this.ripples[i].active) n++; return n;
  };

  var waterFX = new WaterFX();

  /* ----------------------------------------------------- simulation step */
  var nextContactEmit = 6.10;
  var nextDripEmit = 9.80;
  var lastPhase = -1;
  var lastMouth = new THREE.Vector3();
  var hasLastMouth = false;
  var dropRng = G.mulberry32(271828);
  var mouthTmp = new THREE.Vector3();

  var stats = { minSeparation: Infinity, maxReachError: 0 };

  function update(t, dt) {
    var phase = G.mod(t, CYCLE);
    var cycle = Math.floor(t / CYCLE + 1e-9);
    if (phase < lastPhase - 1e-6) {
      nextContactEmit = 6.10;
      nextDripEmit = 9.80;
      hasLastMouth = false;
    }
    lastPhase = phase;

    // ----- mother -----
    var aM = motherProgress(phase);
    var dM = cycle * PATH_LEN + aM;
    var pM = pathPoint(aM);
    var turnToWater = G.smoothstep(4.60, 5.18, phase) * (1 - G.smoothstep(10.38, 10.95, phase));
    var yawM = pM.yaw + turnToWater * (Math.PI / 2);
    // the tangent at the drinking point is +X (yaw pi/2); facing the water is yaw pi.
    var speedM = progressSpeed(motherProgress, t);

    var spreadM = G.smoothstep(4.88, 5.55, phase) * (1 - G.smoothstep(9.88, 10.45, phase));
    var dropM = G.smoothstep(5.12, 6.20, phase) * (1 - G.smoothstep(9.85, 10.50, phase));
    var neckM = G.smoothstep(5.32, 6.52, phase) * (1 - G.smoothstep(9.55, 10.50, phase));
    var jawM = G.smoothstep(6.10, 6.55, phase) * (1 - G.smoothstep(9.45, 9.72, phase));
    jawM *= 0.55 + 0.45 * Math.sin(phase * 11.0);

    var driveM = {
      x: pM.x, z: pM.z, yaw: yawM,
      dist: dM, speed: speedM,
      velX: Math.sin(yawM) * speedM, velZ: Math.cos(yawM) * speedM,
      moving: speedM > 0.22,
      drinkSpread: spreadM, drinkDrop: dropM, drinkNeck: neckM,
      jaw: jawM,
      stumble: 0, stumbleTime: 0
    };

    // ----- calf -----
    var aC = calfProgress(phase);
    var dC = cycle * PATH_LEN + aC;
    var pC = pathPoint(aC - CALF_LAG);
    var st = stumbleAmount(phase);
    var stT = phase - STUMBLE_T0;
    var yawC = pC.yaw + st * 0.10 * Math.sin(stT * 9.0);
    var speedC = progressSpeed(calfProgress, t);

    var driveC = {
      x: pC.x, z: pC.z, yaw: yawC,
      dist: dC, speed: speedC,
      velX: Math.sin(yawC) * speedC, velZ: Math.cos(yawC) * speedC,
      moving: speedC > 0.22,
      drinkSpread: 0, drinkDrop: 0, drinkNeck: 0,
      jaw: st * 0.30,
      stumble: st, stumbleTime: stT,
      footAdjust: calfFootAdjust
    };

    mother.update(driveM, t, dt);
    calf.update(driveC, t, dt);
    mother.root.updateMatrixWorld(true);
    calf.root.updateMatrixWorld(true);

    // ----- water drops and ripples -----
    if (phase > 6.10 && phase < 9.66 && phase >= nextContactEmit) {
      mother.getMuzzleWorld(mouthTmp);
      waterFX.addRipple(mouthTmp.x, mouthTmp.z, 0.85);
      nextContactEmit += 0.26;
    }

    mother.getMuzzleWorld(mouthTmp);
    if (phase > 9.78 && phase < 11.35 && phase >= nextDripEmit) {
      var vx = 0, vy = 0, vz = 0;
      if (hasLastMouth && dt > 1e-4) {
        vx = G.clamp((mouthTmp.x - lastMouth.x) / dt, -1.2, 1.2);
        vy = G.clamp((mouthTmp.y - lastMouth.y) / dt, -1.2, 1.2);
        vz = G.clamp((mouthTmp.z - lastMouth.z) / dt, -1.2, 1.2);
      }
      var dropVel = new THREE.Vector3(
        vx * 0.30 + (dropRng() - 0.5) * 0.07,
        Math.min(0.10, vy * 0.22) - 0.10,
        vz * 0.30 + (dropRng() - 0.5) * 0.07
      );
      waterFX.emitDrop(mouthTmp, dropVel);
      nextDripEmit += 0.058 + dropRng() * 0.020;
    }
    lastMouth.copy(mouthTmp);
    hasLastMouth = true;

    waterFX.update(dt);

    // ----- stats for automated checks -----
    var sep = Math.hypot(mother.root.position.x - calf.root.position.x, mother.root.position.z - calf.root.position.z);
    if (sep < stats.minSeparation && t > 0.01) stats.minSeparation = sep;
    var ms = mother.getState(), cs = calf.getState();
    for (var k = 0; k < 4; k++) {
      stats.maxReachError = Math.max(stats.maxReachError, ms.feet[k].reachError, cs.feet[k].reachError);
    }

    // atmosphere
    sky.material.uniforms.uTime.value = t;
    water.uniforms.uTime.value = t;
    windUniform.value = t;
  }

  /* ------------------------------------------------------------ camera */
  var orbit = {
    target: new THREE.Vector3(-0.35, 2.25, 1.35),
    theta: 0.56, phi: 1.37, radius: 14.2,
    tTheta: 0.56, tPhi: 1.37, tRadius: 14.2
  };

  function applyCamera(dt) {
    if (dt > 0) {
      orbit.theta = G.damp(orbit.theta, orbit.tTheta, 12, dt);
      orbit.phi = G.damp(orbit.phi, orbit.tPhi, 12, dt);
      orbit.radius = G.damp(orbit.radius, orbit.tRadius, 10, dt);
    }
    var sp = Math.sin(orbit.phi);
    // narrow windows pull the camera back a little so both animals stay in view
    var aspect = window.innerWidth / Math.max(1, window.innerHeight);
    var fit = G.clamp(1.45 / Math.max(aspect, 0.1), 1.0, 1.75);
    var rr = orbit.radius * fit;
    camera.position.set(
      orbit.target.x + rr * sp * Math.sin(orbit.theta),
      orbit.target.y + rr * Math.cos(orbit.phi),
      orbit.target.z + rr * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);
  }

  (function initControls() {
    var canvas = renderer.domElement;
    var dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      orbit.tTheta -= dx * 0.0052;
      orbit.tPhi = G.clamp(orbit.tPhi - dy * 0.0052, 0.20, 1.47);
    });
    function endDrag() { dragging = false; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    window.addEventListener('pointerup', endDrag);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      orbit.tRadius = G.clamp(orbit.tRadius * Math.exp(e.deltaY * 0.0011), 6.0, 25.0);
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  })();

  /* -------------------------------------------------------- time control */
  var simTime = 0;
  var paused = false;
  var params = new URLSearchParams(window.location.search);
  var startParam = params.get('t');
  if (startParam !== null) paused = params.get('pause') === '1';

  function advance(dt) {
    if (dt <= 0) return;
    simTime += dt;
    update(simTime, dt);
  }

  if (startParam !== null) {
    var startAt = Math.max(0, parseFloat(startParam) || 0);
    while (simTime < startAt - 1e-7) advance(Math.min(1 / 60, startAt - simTime));
  }
  // settle the first pose (also covers t=0, where the pre-roll loop does nothing)
  if (simTime < 1e-6) update(0.0001, 0.0001);

  applyCamera(0);
  renderer.render(scene, camera);

  var lastNow = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    if (!paused) advance(dt);
    applyCamera(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* -------------------------------------------------- external inspection */
  window.__giraffe = {
    scene: scene, camera: camera, renderer: renderer, orbit: orbit,
    mother: mother, calf: calf, waterFX: waterFX,
    getState: function () {
      var ms = mother.getState(), cs = calf.getState();
      return {
        time: simTime,
        phase: G.mod(simTime, CYCLE),
        paused: paused,
        mother: ms,
        calf: cs,
        centreDistance: Math.hypot(ms.x - cs.x, ms.z - cs.z),
        dropCount: waterFX.dropCount,
        splashCount: waterFX.splashCount,
        waterHits: waterFX.waterHits,
        shoreHits: waterFX.shoreHits,
        activeDrops: waterFX.activeDropCount(),
        activeRipples: waterFX.activeRippleCount(),
        stats: { minSeparation: stats.minSeparation, maxReachError: stats.maxReachError }
      };
    },
    advance: function (dt) { advance(dt); applyCamera(0); renderer.render(scene, camera); },
    setPaused: function (v) { paused = !!v; },
    simulate: function (from, to, dt, sampler) {
      var t = from;
      while (t < to - 1e-9) {
        var step = Math.min(dt, to - t);
        advance(step);
        t += step;
        if (sampler) sampler(window.__giraffe.getState());
      }
    },
    resetStats: function () { stats.minSeparation = Infinity; stats.maxReachError = 0; }
  };
})();
