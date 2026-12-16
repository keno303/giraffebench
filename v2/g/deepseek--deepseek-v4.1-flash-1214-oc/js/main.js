/* Main: assembly, camera orbit, timeline, water droplets & ripples, loop. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;
  const TAU = Math.PI * 2;
  const clamp = G.clamp, mod = G.mod, sstep = G.sstep, mix = G.mix;
  const LOOP = 20;
  const RIPPLE_LIFE = 4.9;

  // ------------------------------------------------------------------
  // Paths (top-down x,z). Point 0 is the drinking / standing spot.
  // ------------------------------------------------------------------
  const PATHS = {
    mother: {
      points: [
        [-4.25, 0.42],   // drinking spot on the west bank, facing the water
        [-3.88, 0.06],   // she swings away along the bank before turning up-country
        [-3.86, -0.82],
        [-4.55, -1.68],
        [-5.95, -2.28],
        [-7.70, -2.25],
        [-9.10, -1.30],
        [-9.55, 0.35],
        [-8.80, 2.00],
        [-7.20, 2.35],
        [-5.75, 0.95]
      ],
      cycles: 10, stopCycle: 3
    },
    calf: {
      points: [
        [-2.02, 3.24],   // calf's spot on the south shore, turned toward the pond
        [-3.65, 3.82],   // she sets off westward after her mother, then loops along the south shore
        [-6.60, 4.08],
        [-9.60, 3.95],
        [-11.60, 3.35],
        [-10.50, 2.90],
        [-8.20, 3.42],
        [-5.85, 3.68],
        [-3.70, 3.60]
      ],
      cycles: 18, stopCycle: 8
    }
  };
  const MOTHER_WATER_TARGET = new V3(-2.52, G.WATER_LEVEL, 0.28);

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------
  function boot() {
    const canvas = document.createElement('canvas');
    canvas.id = 'stage';
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;display:block;touch-action:none;outline:none;';
    document.body.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.10;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.12, 520);

    // orbit state
    const ORBIT_DEFAULT = { theta: -0.10, phi: 1.33, radius: 15.3, tx: -1.90, ty: 2.45, tz: 0.35 };
    const orbit = {
      theta: ORBIT_DEFAULT.theta, phi: ORBIT_DEFAULT.phi, radius: ORBIT_DEFAULT.radius,
      thetaT: ORBIT_DEFAULT.theta, phiT: ORBIT_DEFAULT.phi, radiusT: ORBIT_DEFAULT.radius,
      target: new V3(ORBIT_DEFAULT.tx, ORBIT_DEFAULT.ty, ORBIT_DEFAULT.tz)
    };

    // world (terrain, water, sky, trees, grass...)
    const world = G.buildWorld(scene, renderer);

    // coat textures & materials
    const sets = G.makeCoatSet();
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3a281b, roughness: 0.97, metalness: 0.0 });
    const mats = { sets: sets, hair: hairMat };

    // animals
    const mother = new G.Giraffe(scene, G.CONFIGS.mother, mats, PATHS.mother, MOTHER_WATER_TARGET);
    const calf = new G.Giraffe(scene, G.CONFIGS.calf, mats, PATHS.calf, null);

    // ------------------------------------------------------------------
    // Water events: muzzle contact, falling drops, calf's catch-step
    // ------------------------------------------------------------------
    const events = [];        // { phase, x, z, strength }
    const drops = [];         // falling water drops from the mother's lips
    const splashes = [];      // tiny kicked-up beads at impact

    function addEvent(phase, x, z, strength) {
      events.push({ phase: mod(phase, LOOP), x: x, z: z, strength: strength });
    }

    // continuous, gentle lapping while her muzzle is in the water
    {
      const rng = G.rng(5151);
      let tt = 4.80;
      while (tt < 9.94) {
        const d = mother._drinkBlend(tt);
        if (d > 0.992) {
          const strength = 0.48 + 0.34 * Math.max(0, Math.sin(tt * 1.7 + 0.4));
          addEvent(tt, MOTHER_WATER_TARGET.x + (rng() - 0.5) * 0.05, MOTHER_WATER_TARGET.z + (rng() - 0.5) * 0.05, strength);
          // occasional bigger lap as she shifts her muzzle
          if (rng() < 0.24) addEvent(tt + 0.09, MOTHER_WATER_TARGET.x + (rng() - 0.5) * 0.10, MOTHER_WATER_TARGET.z + (rng() - 0.5) * 0.10, strength * 1.4);
        }
        tt += 0.24 + rng() * 0.035;
      }
    }

    // schedule of drips while she raises her head and chews
    {
      const rng = G.rng(83471);
      const TL = G.TL.mother;
      const phases = [];
      let tt = TL.dripStart;
      while (tt < TL.dripEnd) { phases.push(tt); tt += 0.135 + rng() * 0.115; }
      [10.50, 10.66, 10.83, 10.98, 11.10, 11.24, 11.40, 11.58, 11.82, 12.05, 12.28, 12.62].forEach(v => phases.push(v));
      phases.sort((a, b) => a - b);
      let last = -1;
      for (const ph of phases) {
        if (ph - last < 0.065) continue;
        last = ph;
        const s1 = mother.evaluate(ph);
        const p0 = s1.mouth.clone();
        if (p0.y < G.WATER_LEVEL + 0.09) continue; // still under water; no airborne drop yet
        const dt = 0.035;
        const s2 = mother.evaluate(ph + dt);
        const p1 = s2.mouth.clone();
        const vmx = (p1.x - p0.x) / dt, vmy = (p1.y - p0.y) / dt, vmz = (p1.z - p0.z) / dt;
        const drop = {
          phase: mod(ph, LOOP),
          p0: new V3(p0.x + (rng() - 0.5) * 0.03, p0.y - 0.02, p0.z + (rng() - 0.5) * 0.03),
          // each drop carries a little of the head's motion, then scatters slightly as it falls
          v: new V3(clamp(vmx * 0.26, -0.5, 0.7) + (rng() - 0.5) * 0.44, clamp(vmy * 0.18, -0.45, 0.2) - (0.04 + rng() * 0.24), clamp(vmz * 0.26, -0.5, 0.5) + (rng() - 0.5) * 0.42),
          size: 0.014 + rng() * 0.011,
          hitTime: 0, hitX: 0, hitZ: 0, water: false, rippleStrength: 0.52 + rng() * 0.34, stretch: 1.7 + rng() * 0.8
        };
        // ballistic flight to water or bank
        const g = 9.81, floorW = G.WATER_LEVEL;
        const dy = drop.p0.y - floorW;
        let tw = -1;
        if (dy >= 0) tw = (drop.v.y + Math.sqrt(Math.max(0, drop.v.y * drop.v.y + 2 * g * dy))) / g; else tw = 0.04;
        tw = Math.max(0.03, tw);
        const wx = drop.p0.x + drop.v.x * tw, wz = drop.p0.z + drop.v.z * tw;
        const rW = G.pondR(wx, wz);
        if (rW < 1.045 && G.groundHeight(wx, wz) < floorW + 0.02) {
          drop.hitTime = tw; drop.hitX = wx; drop.hitZ = wz; drop.water = true;
          addEvent(drop.phase + tw, wx, wz, drop.rippleStrength);
          // splash beads kicked up from the surface
          const nS = 3 + Math.floor(rng() * 2);
          for (let k = 0; k < nS; k++) {
            splashes.push({
              phase: mod(drop.phase + tw, LOOP), p0: new V3(wx, floorW + 0.01, wz),
              v: new V3((rng() - 0.5) * 0.85, 0.9 + rng() * 1.05, (rng() - 0.5) * 0.85),
              life: 0.34 + rng() * 0.16, size: 0.014 + rng() * 0.012
            });
          }
        } else {
          // find the bank impact by bisection so drops never fall through the ground
          let lo = 0, hi = 3.0, hx = wx, hz = wz;
          for (let it = 0; it < 22; it++) {
            const mid = (lo + hi) * 0.5;
            const mx = drop.p0.x + drop.v.x * mid, mz = drop.p0.z + drop.v.z * mid;
            const my = drop.p0.y + drop.v.y * mid - 0.5 * g * mid * mid;
            if (my <= G.groundHeight(mx, mz)) hi = mid; else lo = mid;
          }
          drop.hitTime = Math.max(0.05, hi);
          drop.hitX = drop.p0.x + drop.v.x * drop.hitTime; drop.hitZ = drop.p0.z + drop.v.z * drop.hitTime;
          drop.water = false;
        }
        drops.push(drop);
      }
      // put the mother back at the start pose for subsequent set-up
      mother.evaluate(0);
    }

    // the calf's wet catch-step: a strong ring when the hoof lands in the shallows and a softer one as it leaves
    {
      const ct = calf.catchTarget, C = G.TL.calf;
      addEvent(C.catchOut[1], ct.x, ct.z, 1.75);
      addEvent(C.catchOut[1] + 0.16, ct.x, ct.z, 0.85);
      addEvent(C.catchBack[0], ct.x, ct.z, 0.52);
      // little splash beads from the catch step
      const rng = G.rng(6120);
      for (let k = 0; k < 9; k++) {
        splashes.push({
          phase: mod(C.catchOut[1], LOOP), p0: new V3(ct.x + (rng() - 0.5) * 0.12, G.WATER_LEVEL + 0.015, ct.z + (rng() - 0.5) * 0.12),
          v: new V3((rng() - 0.5) * 1.25, 1.0 + rng() * 1.15, (rng() - 0.5) * 1.25), life: 0.38 + rng() * 0.2, size: 0.019 + rng() * 0.014
        });
      }
    }
    events.sort((a, b) => a.phase - b.phase);

    // ------------------------------------------------------------------
    // Droplet rendering pools
    // ------------------------------------------------------------------
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfe7ee, roughness: 0.03, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.62, depthWrite: false, emissive: 0x1a2a32, emissiveIntensity: 0.35
    });
    const dropGeo = new THREE.SphereGeometry(1, 10, 8);
    const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, drops.length + splashes.length + 3);
    dropMesh.frustumCulled = false; dropMesh.castShadow = false; dropMesh.renderOrder = 5;
    scene.add(dropMesh);

    // a glistening thread of saliva/water hanging from the lower lip while she lifts her head
    const strandMat = new THREE.MeshPhysicalMaterial({
      color: 0xc9e2ea, roughness: 0.05, metalness: 0.0, clearcoat: 1.0, transparent: true, opacity: 0.52, depthWrite: false,
      emissive: 0x17262d, emissiveIntensity: 0.3
    });
    const strandGeo = new THREE.CylinderGeometry(0.9, 0.28, 1, 7, 1, true);
    strandGeo.translate(0, -0.5, 0); // hangs down from origin
    const strand = new THREE.Mesh(strandGeo, strandMat);
    strand.frustumCulled = false; strand.renderOrder = 4; strand.visible = false;
    scene.add(strand);

    // ------------------------------------------------------------------
    // Evaluate the whole scene at loop time t (0..20)
    // ------------------------------------------------------------------
    const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _p = new V3(), _d = new V3(), _Y = new V3(0, 1, 0);
    const rippleUniforms = world.water.material.uniforms.uRipples.value;
    const MAXR = world.water.material.uniforms.uRipples.value.length;

    function updateRipples(t) {
      let n = 0;
      // tight list of active events
      for (let i = 0; i < events.length && n < MAXR; i++) {
        const ev = events[i];
        const age = mod(t - ev.phase, LOOP);
        if (age < RIPPLE_LIFE) {
          rippleUniforms[n].set(ev.x, ev.z, Math.max(0.0001, age), ev.strength);
          n++;
        }
      }
      world.water.material.uniforms.uRippleCount.value = n;
      return n;
    }

    function updateDrops(t, st) {
      let idx = 0;
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        let age = mod(t - d.phase, LOOP);
        if (age < 0 || age > d.hitTime) continue;
        _p.copy(d.p0);
        _p.x += d.v.x * age; _p.z += d.v.z * age; _p.y += d.v.y * age - 0.5 * 9.81 * age * age;
        _d.set(d.v.x, d.v.y - 9.81 * age, d.v.z);
        const sp = _d.length();
        _q.setFromUnitVectors(_Y, _d.multiplyScalar(1 / sp));
        const r = d.size * (age > d.hitTime - 0.05 ? 0.7 : 1.0);
        _s.set(r * 1.05, r * d.stretch * (0.72 + clamp(sp, 0, 6) * 0.10), r * 1.05);
        _m4.compose(_p, _q, _s);
        dropMesh.setMatrixAt(idx++, _m4);
      }
      for (let i = 0; i < splashes.length; i++) {
        const sp = splashes[i];
        const age = mod(t - sp.phase, LOOP);
        if (age > sp.life) continue;
        _p.copy(sp.p0); _p.x += sp.v.x * age; _p.z += sp.v.z * age; _p.y += sp.v.y * age - 0.5 * 9.81 * age * age;
        _d.set(sp.v.x, sp.v.y - 9.81 * age, sp.v.z);
        const v = _d.length(); _q.setFromUnitVectors(_Y, _d.multiplyScalar(1 / Math.max(v, 1e-4)));
        const rr = sp.size * (1 - 0.55 * (age / sp.life));
        _s.set(rr, rr * (1.5 + v * 0.35), rr);
        _m4.compose(_p, _q, _s);
        dropMesh.setMatrixAt(idx++, _m4);
      }
      // a bead at the tip of the hanging strand
      const M = G.TL.mother;
      const strandEnv = sstep(9.98, 10.28, t) * (1 - sstep(12.85, 13.25, t));
      if (strandEnv > 0.01 && st.drink < 0.985) {
        const len = strandEnv * (0.10 + 0.055 * Math.abs(Math.sin(t * 8.6)) + 0.03 * st.drink);
        const mouth = st.mouth;
        // hangs straight down from the lower lip, with a tiny pendulum sway
        strand.position.set(mouth.x + Math.sin(t * 6.2) * 0.012, mouth.y - 0.004, mouth.z + Math.cos(t * 5.1) * 0.010);
        strand.scale.set(0.011 * strandEnv, Math.max(0.001, len), 0.011 * strandEnv);
        strand.visible = true;
        // bead gathering at the tip of the thread
        const bx = strand.position.x, by = strand.position.y - len, bz = strand.position.z;
        const br = 0.020 * strandEnv * (0.8 + 0.3 * Math.sin(t * 12.0));
        _p.set(bx, by, bz); _q.identity(); _s.set(br * 0.9, br * 1.35, br * 0.9);
        _m4.compose(_p, _q, _s);
        dropMesh.setMatrixAt(idx++, _m4);
      } else {
        strand.visible = false;
      }
      dropMesh.count = idx;
      dropMesh.instanceMatrix.needsUpdate = true;
    }

    function evaluateAt(t, elapsedForWater) {
      t = mod(t, LOOP);
      const sm = mother.evaluate(t);
      const sc = calf.evaluate(t);
      world.setTime(elapsedForWater === undefined ? t : elapsedForWater, camera.position);
      const nRip = updateRipples(t);
      updateDrops(t, sm);
      return { sm: sm, sc: sc, ripples: nRip };
    }

    // ------------------------------------------------------------------
    // Camera orbit controls (mouse, wheel, touch)
    // ------------------------------------------------------------------
    const pointers = new Map();
    let pinchDist = 0;
    canvas.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        pinchDist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      prev.x = e.clientX; prev.y = e.clientY;
      if (pointers.size === 1) {
        orbit.thetaT -= dx * 0.0052;
        orbit.phiT -= dy * 0.0046;
        orbit.phiT = clamp(orbit.phiT, 0.42, 1.47);
      } else if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinchDist > 0) {
          orbit.radiusT *= pinchDist / Math.max(d, 1);
          orbit.radiusT = clamp(orbit.radiusT, 6.5, 33);
        }
        pinchDist = d;
      }
    });
    function endPointer(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const k = Math.exp(clamp(e.deltaY, -180, 180) * 0.0011);
      orbit.radiusT = clamp(orbit.radiusT * k, 6.5, 33);
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('dblclick', function () {
      orbit.thetaT = ORBIT_DEFAULT.theta; orbit.phiT = ORBIT_DEFAULT.phi; orbit.radiusT = ORBIT_DEFAULT.radius;
    });
    // keyboard nudge for accessibility without adding any UI
    window.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') orbit.thetaT += 0.12;
      else if (e.key === 'ArrowRight') orbit.thetaT -= 0.12;
      else if (e.key === 'ArrowUp') orbit.phiT = clamp(orbit.phiT - 0.06, 0.42, 1.47);
      else if (e.key === 'ArrowDown') orbit.phiT = clamp(orbit.phiT + 0.06, 0.42, 1.47);
      else if (e.key === '+' || e.key === '=') orbit.radiusT = clamp(orbit.radiusT * 0.9, 6.5, 33);
      else if (e.key === '-' || e.key === '_') orbit.radiusT = clamp(orbit.radiusT / 0.9, 6.5, 33);
    });

    function updateCamera(dt, immediate) {
      const k = immediate ? 1 : 1 - Math.exp(-dt * 11.0);
      orbit.theta += (orbit.thetaT - orbit.theta) * k;
      orbit.phi += (orbit.phiT - orbit.phi) * k;
      orbit.radius += (orbit.radiusT - orbit.radius) * k;
      const sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * cp,
        orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
      );
      const minY = G.groundHeight(camera.position.x, camera.position.z) + 0.75;
      if (camera.position.y < minY) camera.position.y = minY;
      camera.lookAt(orbit.target);
    }
    updateCamera(0, true);

    function onResize() {
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', onResize);

    // ------------------------------------------------------------------
    // Loop
    // ------------------------------------------------------------------
    const hp = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    let stillT = hp.has('still') ? parseFloat(hp.get('still')) : null;
    // begin the loop with the mother already approaching the waterhole, so the opening frame is alive
    const startOffset = hp.has('t') ? parseFloat(hp.get('t')) : 2.0;
    let t0 = null;
    let lastElapsed = 0;
    let elapsed = 0;
    let frameCount = 0;

    function frame(now) {
      requestAnimationFrame(frame);
      // the animation clock starts with the first presented frame (so slow shader compilation never skips the opening pose)
      if (t0 === null) t0 = now;
      // wall-clock loop time: the 20 s cycle stays true even if the frame rate dips; dt is only smoothed for the camera
      const rawElapsed = Math.max(0, (now - t0) / 1000);
      const dt = Math.min(0.05, Math.max(0.0001, rawElapsed - lastElapsed));
      lastElapsed = rawElapsed;
      elapsed = rawElapsed;
      const t = stillT !== null && isFinite(stillT) ? mod(stillT, LOOP) : mod((isFinite(startOffset) ? startOffset : 0) + elapsed, LOOP);
      evaluateAt(t, elapsed);
      updateCamera(dt, false);
      renderer.render(scene, camera);
      frameCount++;
      if (frameCount === 2) window.__giraffeReady = true;
    }

    // debug / inspection hooks (no on-screen UI)
    window.__g = {
      THREE: THREE, renderer: renderer, scene: scene, camera: camera, world: world, mother: mother, calf: calf,
      events: events, drops: drops, splashes: splashes, orbit: orbit, paths: PATHS,
      evaluateAt: evaluateAt,
      setTime: function (t) { stillT = mod(t, LOOP); evaluateAt(stillT, elapsed); updateCamera(0, true); renderer.render(scene, camera); },
      resume: function () { stillT = null; },
      setOrbit: function (theta, phi, radius) { orbit.thetaT = orbit.theta = theta; orbit.phiT = orbit.phi = phi; if (radius) orbit.radiusT = orbit.radius = radius; updateCamera(0, true); },
      setView: function (tx, ty, tz, theta, phi, radius) { orbit.target.set(tx, ty, tz); orbit.thetaT = orbit.theta = theta; orbit.phiT = orbit.phi = phi; orbit.radiusT = orbit.radius = radius; updateCamera(0, true); }
    };

    // first pose immediately, then start the loop
    evaluateAt(mod((isFinite(startOffset) ? startOffset : 0) + (stillT !== null && isFinite(stillT) ? stillT : 0), LOOP), 0);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  window.__GIRAFFE_START = boot;
})();
