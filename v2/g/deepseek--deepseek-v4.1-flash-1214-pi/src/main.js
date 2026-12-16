/* ------------------------------------------------------------------
   main.js — scene assembly, timeline, water drips & ripples, orbit camera
   ------------------------------------------------------------------ */
'use strict';

(function () {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 700);

  const sunDir = new THREE.Vector3(0.55, 0.38, 0.45).normalize();
  const world = buildWorld(scene, renderer, sunDir);
  world.water.uniforms.uSunDir.value.copy(sunDir);

  const mother = createGiraffe('mother');
  const calf = createGiraffe('calf');
  scene.add(mother.root);
  scene.add(calf.root);

  /* ---------------- orbit camera ---------------- */
  const orbit = {
    target: new THREE.Vector3(-5.0, 1.85, 0.9),
    theta: 0.90, phi: 0.185, radius: 12.0,
    tTheta: 0.90, tPhi: 0.185, tRadius: 12.0,
    minPhi: 0.045, maxPhi: 1.46, minR: 7.0, maxR: 34.0
  };
  let dragging = false, lastPX = 0, lastPY = 0;
  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 10.0);
    orbit.theta += (orbit.tTheta - orbit.theta) * k;
    orbit.phi += (orbit.tPhi - orbit.phi) * k;
    orbit.radius += (orbit.tRadius - orbit.radius) * k;
    const ce = Math.cos(orbit.phi), se = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + orbit.radius * Math.sin(orbit.theta) * ce,
      orbit.target.y + orbit.radius * se,
      orbit.target.z + orbit.radius * Math.cos(orbit.theta) * ce
    );
    camera.lookAt(orbit.target);
  }
  updateCamera(1);

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lastPX = e.clientX; lastPY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPX, dy = e.clientY - lastPY;
    lastPX = e.clientX; lastPY = e.clientY;
    orbit.tTheta -= dx * 0.0052;
    orbit.tPhi = clamp(orbit.tPhi + dy * 0.0042, orbit.minPhi, orbit.maxPhi);
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { }
    canvas.style.cursor = 'grab';
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.tRadius = clamp(orbit.tRadius * Math.exp(e.deltaY * 0.0011), orbit.minR, orbit.maxR);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.style.cursor = 'grab';

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  /* ---------------- drips & ripple bookkeeping ---------------- */
  const water = world.water;
  const drops = [];
  const DROP_N = 48;
  const dropGeo = new THREE.SphereGeometry(1, 10, 8);
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf7ff, emissive: 0x1c303c, emissiveIntensity: 0.55, roughness: 0.03, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.02, transparent: true, opacity: 0.88 });
  for (let i = 0; i < DROP_N; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    m.visible = false; m.frustumCulled = false;
    scene.add(m);
    drops.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, size: 0.015 });
  }
  const ripples = [];
  let nextContactRipple = 0;

  // deterministic drip plan while the mother lifts her head
  const dripPlan = [];
  {
    const rnd = mulberry32(4242);
    let tt = 9.20;
    while (tt < 10.92) {
      const n = rnd() < 0.38 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        dripPlan.push({
          t: tt + k * 0.022,
          vx: (rnd() - 0.5) * 0.50,
          vz: (rnd() - 0.5) * 0.50,
          vy: -0.15 - rnd() * 0.25,
          ox: (rnd() - 0.5) * 0.13,
          oz: (rnd() - 0.5) * 0.10,
          size: 0.017 + rnd() * 0.011
        });
      }
      tt += 0.052 + rnd() * 0.030;
    }
  }
  let dripIdx = 0;
  let dropRndState = 0;
  let prevMouth = new THREE.Vector3();
  let mouthValid = false;

  function resetEffects() {
    for (const d of drops) { d.active = false; d.mesh.visible = false; }
    ripples.length = 0;
    nextContactRipple = 0;
    dripIdx = 0;
    dropRndState = 0;
    mouthValid = false;
  }
  function addRipple(x, z, strength, t0) {
    if (terrainHeight(x, z) > WATER_Y + 0.02) return; // only on open water
    ripples.push({ x, z, t0, strength });
    while (ripples.length > WATER_RIPPLE_SLOTS) ripples.shift();
  }
  function spawnDrop(x, y, z, vx, vy, vz, size, t0) {
    let d = drops.find(o => !o.active);
    if (!d) { d = drops[0]; }
    d.active = true; d.vx = vx; d.vy = vy; d.vz = vz; d.size = size;
    d.mesh.position.set(x, y, z);
    d.mesh.scale.set(size, size * 1.55, size);
    d.mesh.visible = true;
  }

  /* ---------------- simulation ---------------- */
  const state = { t: 0, motherInfo: null, calfInfo: null, minCenterDist: 1e9, maxClamped: 0 };
  function simulate(t, dt, prevT, noWrap) {
    // wrap reset
    if (!noWrap && t < prevT - 0.001) resetEffects();
    if (noWrap && t < prevT - 0.001) resetEffects();

    const mi = updateGiraffe(mother, t);
    const ci = updateGiraffe(calf, t);
    state.t = t; state.motherInfo = mi; state.calfInfo = ci;

    // --- continuous contact ripples while drinking ---
    if (mi.contact > 0.15) {
      if (nextContactRipple === 0) nextContactRipple = t;
      if (t >= nextContactRipple) {
        addRipple(mi.mouthWorld.x, mi.mouthWorld.z, 0.85 * mi.contact + 0.12, t);
        nextContactRipple = t + 0.36;
      }
    } else if (t < 9.0) {
      nextContactRipple = 0;
    }

    // --- water drops falling from the mouth ---
    while (dripIdx < dripPlan.length && dripPlan[dripIdx].t <= t) {
      const p = dripPlan[dripIdx++];
      // only spawn once the mouth is above the surface
      if (mi.mouthWorld.y > WATER_Y + 0.035) {
        let mvx = 0, mvz = 0, mvy = 0;
        if (mouthValid && dt > 0.0001) {
          mvx = clamp((mi.mouthWorld.x - prevMouth.x) / dt, -1.5, 1.5);
          mvz = clamp((mi.mouthWorld.z - prevMouth.z) / dt, -1.5, 1.5);
          mvy = clamp((mi.mouthWorld.y - prevMouth.y) / dt, -1.5, 1.5);
        }
        spawnDrop(
          mi.mouthWorld.x + p.ox, mi.mouthWorld.y - 0.025, mi.mouthWorld.z + p.oz,
          p.vx + mvx * 0.22, p.vy + mvy * 0.12, p.vz + mvz * 0.22, p.size, t
        );
      }
    }
    // integrate drops
    if (dt > 0) {
      for (const d of drops) {
        if (!d.active) continue;
        d.vy -= 9.8 * dt;
        const nx = d.mesh.position.x + d.vx * dt;
        const ny = d.mesh.position.y + d.vy * dt;
        const nz = d.mesh.position.z + d.vz * dt;
        d.mesh.position.set(nx, ny, nz);
        // slight elongation with speed
        const sp = Math.hypot(d.vx, d.vy, d.vz);
        d.mesh.scale.set(d.size * 0.9, d.size * (1.2 + sp * 0.26), d.size * 0.9);
        const gh = terrainHeight(nx, nz);
        if (ny <= WATER_Y) {
          if (gh < WATER_Y + 0.005) {
            addRipple(nx, nz, 0.80 + d.size * 18.0, t);
          }
          d.active = false; d.mesh.visible = false;
        } else if (ny <= gh) {
          d.active = false; d.mesh.visible = false;
        }
      }
    }
    prevMouth.copy(mi.mouthWorld); mouthValid = true;

    // --- ripple uniforms ---
    for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t0 > 3.6) ripples.splice(i, 1);
    for (let i = 0; i < WATER_RIPPLE_SLOTS; i++) {
      const u = water.uniforms.uRipples.value[i];
      if (i < ripples.length) {
        const r = ripples[i];
        u.set(r.x, r.z, t - r.t0, r.strength);
      } else u.set(0, 0, 0, 0);
    }
    water.uniforms.uTime.value = t;
    water.uniforms.uCamPos.value.copy(camera.position);
    water.uniforms.uFogColor.value.copy(scene.fog.color);
    water.uniforms.uFogDensity.value = scene.fog.density;
    water.uniforms.uContact.value.set(mi.mouthWorld.x, mi.mouthWorld.z, mi.contact, t);
    world.sky.material.uniforms.uTime.value = t;
    // distant birds circle slowly, periodic over the 20 s loop
    if (world.birds) {
      for (const b of world.birds) {
        const sp = b.sp, a = sp.ph + TAU * sp.k * t / TL.loop;
        b.g.position.set(sp.cx + Math.cos(a) * sp.rx, sp.y + 0.5 * Math.sin(a * 2 + sp.ph), sp.cz + Math.sin(a) * sp.rz);
        b.g.rotation.y = Math.atan2(-Math.cos(a) * sp.rx, -Math.sin(a) * sp.rz) + Math.PI / 2;
        const flap = 0.55 * Math.sin(TAU * sp.fl * t / TL.loop + sp.ph * 3.0) + 0.1;
        b.r.rotation.x = -flap;
        b.l.rotation.x = flap;
      }
    }

    // --- simple separation statistics for verification ---
    const dx = mother.root.position.x - calf.root.position.x;
    const dz = mother.root.position.z - calf.root.position.z;
    const dist = Math.hypot(dx, dz);
    state.centerDist = dist;
    state.maxClamped = Math.max(state.maxClamped, mother.stats.clamped, calf.stats.clamped);
  }

  /* ---------------- main loop ---------------- */
  let simTime = 0, lastWall = performance.now(), paused = false;
  let debugRenderOnly = false;
  function frame(now) {
    requestAnimationFrame(frame);
    const dtRaw = Math.min(0.05, Math.max(0.0, (now - lastWall) / 1000));
    lastWall = now;
    if (!paused) {
      const prevT = simTime;
      simTime += dtRaw;
      if (simTime >= TL.loop) simTime -= TL.loop;
      updateCamera(dtRaw);
      simulate(simTime, dtRaw, prevT, false);
    } else {
      updateCamera(Math.min(0.05, dtRaw));
    }
    renderer.render(scene, camera);
  }

  /* ---------------- debug / verification API (not visible UI) ---------------- */
  const debug = {
    seek(t) {
      paused = true;
      t = clamp(t, 0, TL.loop - 1e-4);
      resetEffects();
      state.maxClamped = 0;
      mother.stats.clamped = 0; mother.stats.maxRatio = 0;
      calf.stats.clamped = 0; calf.stats.maxRatio = 0;
      const n = Math.max(1, Math.ceil(t * 60));
      let prev = 0;
      updateCamera(1);
      for (let i = 1; i <= n; i++) {
        const tt = (i / n) * t;
        updateCamera(1 / 60);
        simulate(tt, tt - prev, prev, true);
        prev = tt;
      }
      simTime = t; lastWall = performance.now();
      renderer.render(scene, camera);
      return debug.state();
    },
    play() { paused = false; lastWall = performance.now(); },
    pause() { paused = true; },
    scan(hz = 60) {
      paused = true;
      resetEffects();
      state.maxClamped = 0; mother.stats.clamped = 0; mother.stats.maxRatio = 0; calf.stats.clamped = 0; calf.stats.maxRatio = 0;
      const dt = 1 / hz, n = Math.round(TL.loop * hz);
      const prev = { mother: {}, calf: {} };
      const res = { maxSlide: 0, slideAt: '', minFootClear: 1e9, footClearAt: '', minMouthClear: 1e9, minDist: 1e9, maxClamped: 0, maxMR: 0, maxCR: 0, minMY: 1e9, minCY: 1e9, maxDrops: 0, maxRipples: 0, bad: [] };
      let prevT = 0;
      for (let i = 1; i <= n; i++) {
        const tt = (i / hz) % TL.loop;
        simulate(tt, dt, prevT, false);
        prevT = tt;
        const mi = state.motherInfo, ci = state.calfInfo;
        for (const [an, nm] of [[mother, 'mother'], [calf, 'calf']]) {
          for (const k of ['LF', 'RF', 'LH', 'RH']) {
            const f = an.legs[k].footWorld;
            if (!f) continue;
            const clear = f.y - terrainHeight(f.x, f.z);
            if (clear < res.minFootClear) { res.minFootClear = clear; res.footClearAt = `${nm}.${k}@${tt.toFixed(2)}`; }
            const pv = prev[nm][k];
            if (pv && f.swing === 0 && pv.swing === 0) {
              const sl = Math.hypot(f.x - pv.x, f.z - pv.z);
              if (sl > res.maxSlide) { res.maxSlide = sl; res.slideAt = `${nm}.${k}@${tt.toFixed(2)}`; }
            }
            prev[nm][k] = { x: f.x, z: f.z, swing: f.swing };
          }
        }
        const mc = mi.mouthWorld.y - terrainHeight(mi.mouthWorld.x, mi.mouthWorld.z);
        if (mc < res.minMouthClear) res.minMouthClear = mc;
        res.minDist = Math.min(res.minDist, state.centerDist);
        res.maxClamped = Math.max(res.maxClamped, mother.stats.clamped, calf.stats.clamped);
        res.maxMR = Math.max(res.maxMR, mother.stats.maxRatio);
        res.maxCR = Math.max(res.maxCR, calf.stats.maxRatio);
        res.minMY = Math.min(res.minMY, mi.bodyY); res.minCY = Math.min(res.minCY, ci.bodyY);
        res.maxDrops = Math.max(res.maxDrops, drops.filter(d => d.active).length);
        res.maxRipples = Math.max(res.maxRipples, ripples.length);
      }
      if (res.maxSlide > 1e-4) res.bad.push('foot slide');
      if (res.minFootClear < -0.005) res.bad.push('hoof below ground');
      if (res.minMouthClear < -0.05) res.bad.push('mouth below ground');
      if (res.maxClamped > 0) res.bad.push('IK clamped');
      if (res.minDist < 2.0) res.bad.push('animals too close');
      this.seek(0);
      return res;
    },
    get paused() { return paused; },
    state() {
      const legInfo = (a) => {
        const o = {};
        for (const k of ['LF', 'RF', 'LH', 'RH']) {
          const f = a.legs[k].footWorld || null;
          o[k] = f ? { x: f.x, y: f.y, z: f.z, swing: f.swing } : null;
        }
        return o;
      };
      return {
        t: state.t,
        mother: { x: mother.root.position.x, z: mother.root.position.z, yaw: mother.root.rotation.y, bodyY: state.motherInfo ? state.motherInfo.bodyY : 0, contact: state.motherInfo ? state.motherInfo.contact : 0, mouth: state.motherInfo ? state.motherInfo.mouthWorld.toArray() : null, feet: legInfo(mother), stats: mother.stats },
        calf: { x: calf.root.position.x, z: calf.root.position.z, yaw: calf.root.rotation.y, bodyY: state.calfInfo ? state.calfInfo.bodyY : 0, feet: legInfo(calf), stats: calf.stats },
        centerDist: state.centerDist,
        ripples: ripples.map(r => ({ x: r.x, z: r.z, age: state.t - r.t0, s: r.strength })),
        dropsActive: drops.filter(d => d.active).length,
        maxClamped: state.maxClamped
      };
    },
    get mother() { return mother; },
    get calf() { return calf; },
    get world() { return world; },
    get scene() { return scene; },
    get camera() { return camera; },
    get renderer() { return renderer; },
    get orbit() { return orbit; }
  };
  window.giraffeDebug = debug;

  requestAnimationFrame((now) => { lastWall = now; requestAnimationFrame(frame); });
})();
