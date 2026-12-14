'use strict';
(function () {
  const LOOP = 20;
  const dbg = {};
  location.hash.replace(/^#/, '').split('&').forEach((kv) => { const [k, v] = kv.split('='); if (k) dbg[k] = v; });

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;
  document.body.appendChild(renderer.domElement);
  const canvas = renderer.domElement;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(World.horizon.clone().multiplyScalar(0.97), 0.0016);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.2, 6000);

  // ---- world ----
  const adult = Giraffe.build(Giraffe.ADULT), calfM = Giraffe.build(Giraffe.CALF);
  Scenario.plan(adult, calfM);
  Terrain.build();
  Scenario.finalize();
  scene.add(adult.group, calfM.group);
  World.buildSky(scene);
  // image based ambient light from the sky itself
  {
    const pm = new THREE.PMREMGenerator(renderer), s2 = new THREE.Scene();
    s2.add(World.sky.clone());
    scene.environment = pm.fromScene(s2, 0, 0.1, 100).texture;
    pm.dispose();
  }
  const sun = new THREE.DirectionalLight(World.sunColor, 3.4);
  sun.position.copy(World.sunDir).multiplyScalar(60);
  sun.target.position.set(4, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 5; sc.far = 130;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);

  const clear = Scenario.clear;
  World.buildTerrain(scene);
  const water = World.buildWater(scene, renderer);
  World.buildGrass(scene, clear);
  World.buildTrees(scene);
  World.buildRocks(scene, clear);

  // ---- orbit camera ----
  const orbit = (function () {
    const tgt = new THREE.Vector3(6.0, 1.75, -0.6), goalT = tgt.clone();
    let th = 3.42, ph = 1.47, rad = 15.5, gth = th, gph = ph, grad = rad;
    if (dbg.cam) { const a = dbg.cam.split(',').map(Number); gth = th = a[0]; gph = ph = a[1]; grad = rad = a[2]; if (a.length > 5) { tgt.set(a[3], a[4], a[5]); goalT.copy(tgt); } }
    const ptrs = new Map();
    let pinch = 0;
    const v = new THREE.Vector3(), right = new THREE.Vector3(), upv = new THREE.Vector3();
    function pan(dx, dy) {
      const k = rad * 0.0012;
      right.setFromMatrixColumn(camera.matrixWorld, 0); upv.setFromMatrixColumn(camera.matrixWorld, 1);
      goalT.addScaledVector(right, -dx * k).addScaledVector(upv, dy * k);
      goalT.y = U.clamp(goalT.y, 0.2, 8); goalT.x = U.clamp(goalT.x, -30, 30); goalT.z = U.clamp(goalT.z, -30, 30);
    }
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); pinch = 0; });
    canvas.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 1) {
        if (p.b === 2 || p.b === 1 || p.sh) pan(dx, dy);
        else { gth -= dx * 0.0055; gph = U.clamp(gph - dy * 0.0045, 0.2, 1.545); }
      } else if (ptrs.size === 2) {
        const a = [...ptrs.values()], d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinch > 0) grad = U.clamp(grad * pinch / d, 3, 70);
        pinch = d; pan(dx * 0.5, dy * 0.5);
      }
    });
    const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); grad = U.clamp(grad * Math.exp(e.deltaY * 0.0012), 3, 70); }, { passive: false });
    return {
      set(a, b, c, x, y, z) { th = gth = a; ph = gph = b; rad = grad = c; tgt.set(x, y, z); goalT.copy(tgt); },
      update(dt) {
        const k = 1 - Math.exp(-dt * 9);
        th += (gth - th) * k; ph += (gph - ph) * k; rad += (grad - rad) * k; tgt.lerp(goalT, k);
        v.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)).multiplyScalar(rad).add(tgt);
        const minY = Math.max(Terrain.heightAt(v.x, v.z), 0) + 0.35;
        if (v.y < minY) v.y = minY;
        camera.position.copy(v); camera.lookAt(tgt); camera.updateMatrixWorld();
      }
    };
  })();

  // ---- water interaction: ripples from hooves and muzzle, drips from the mouth ----
  const fx = (function () {
    const ND = 90, drops = [];
    for (let i = 0; i < ND; i++) drops.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0.01 });
    const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xdfeaf2, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.82, envMapIntensity: 1.6 }), ND);
    dm.frustumCulled = false; dm.castShadow = false;
    scene.add(dm);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), upv = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let rnd = U.rng(5), acc = 0, mouthIn = false, nextSip = 0, lastT = -1;
    const prevW = { m: [0, 0, 0, 0], c: [0, 0, 0, 0] }, lastMouth = new THREE.Vector3(), mv = new THREE.Vector3();
    const wet = (x, z) => Terrain.heightAt(x, z) < Terrain.WATER_Y - 0.008;
    function reset() { for (const d of drops) d.on = false; rnd = U.rng(5); acc = 0; mouthIn = false; nextSip = 0; water.clearRipples(); }
    function hooves(an, pw, t, skip) {
      for (let i = 0; i < 4; i++) {
        const w = an.foot[i].w, so = an.sole[i];
        if (!skip && wet(so[0], so[2])) {
          if (w === 0 && pw[i] > 0) water.addRipple(so[0], so[2], t, an.S.name === 'adult' ? 0.75 : 0.5);
          else if (w > 0 && pw[i] === 0) water.addRipple(so[0], so[2], t, 0.4);
        }
        pw[i] = w;
      }
    }
    return {
      update(t, dt) {
        const jump = t < lastT || t - lastT > 0.5;
        if (jump) reset();
        lastT = t;
        const mo = Scenario.mother, m = mo.mouth;
        hooves(mo, prevW.m, t, jump); hooves(Scenario.calf, prevW.c, t, jump);
        // muzzle in the water
        const inNow = m[1] < Terrain.WATER_Y + 0.004 && wet(m[0], m[2]);
        if (inNow && !mouthIn) { water.addRipple(m[0], m[2], t, 1.0); nextSip = t + 0.3; }
        if (inNow && t >= nextSip) { water.addRipple(m[0] + (rnd() - 0.5) * 0.05, m[2] + (rnd() - 0.5) * 0.05, t, 0.42 + 0.2 * rnd()); nextSip = t + 0.36 + 0.2 * rnd(); }
        if (!inNow && mouthIn) water.addRipple(m[0], m[2], t, 1.0);
        mouthIn = inNow;
        mv.set(m[0], m[1], m[2]).sub(lastMouth).divideScalar(Math.max(dt, 1e-3)); if (jump) mv.set(0, 0, 0);
        lastMouth.set(m[0], m[1], m[2]);
        // drips after drinking
        const t0 = 11.3;
        if (!inNow && t > t0 && t < 15.6 && dt > 0) {
          acc += dt * (75 * Math.exp(-(t - t0) * 1.5) + 5 * U.sstep(15.6, 14.2, t));
          while (acc >= 1) {
            acc -= 1;
            const d = drops.find((o) => !o.on);
            if (!d) break;
            d.on = true; d.s = 0.007 + 0.009 * rnd();
            d.p.set(m[0] + (rnd() - 0.5) * 0.05, m[1] - 0.02, m[2] + (rnd() - 0.5) * 0.05);
            d.v.copy(mv).multiplyScalar(0.35); d.v.x += (rnd() - 0.5) * 0.25; d.v.z += (rnd() - 0.5) * 0.25; d.v.y = Math.min(d.v.y, 0.3);
          }
        }
        for (let i = 0; i < ND; i++) {
          const d = drops[i];
          if (d.on) {
            d.v.y -= 9.81 * dt; d.p.addScaledVector(d.v, dt);
            const g = Terrain.heightAt(d.p.x, d.p.z);
            if (g < Terrain.WATER_Y && d.p.y <= Terrain.WATER_Y) { water.addRipple(d.p.x, d.p.z, t, 0.16 + d.s * 8); d.on = false; }
            else if (d.p.y <= g) d.on = false;
          }
          if (d.on) {
            const sp = d.v.length();
            dir.copy(d.v).normalize(); q.setFromUnitVectors(upv, sp > 1e-3 ? dir : upv);
            sc.set(d.s, d.s * (1 + Math.min(sp * 0.3, 1.8)), d.s);
            M.compose(d.p, q, sc); dm.setMatrixAt(i, M);
          } else dm.setMatrixAt(i, zero);
        }
        dm.instanceMatrix.needsUpdate = true;
      }
    };
  })();

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole action in frame on narrow windows
    camera.fov = camera.aspect < 1.5 ? U.clamp(2 * Math.atan(Math.tan(18 * Math.PI / 180) * 1.5 / camera.aspect) * 180 / Math.PI, 36, 80) : 36;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    water.setSize(w * pr, h * pr);
  }
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now(), clock = 0, tLoop = dbg.t0 ? +dbg.t0 : 0;
  const speed = dbg.speed ? +dbg.speed : 1;
  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.max(0, (now - last) / 1000), dt = Math.min(real, 0.05);
    last = now;
    clock += dt;
    // the story runs on real time so one loop always lasts exactly 20 s
    tLoop = (tLoop + Math.min(real, 1) * speed) % LOOP;
    if (dbg.t !== undefined) tLoop = +dbg.t;
    const fade = dbg.t !== undefined ? 1 : U.sstep(0, 0.5, tLoop) * U.sstep(LOOP, LOOP - 0.5, tLoop);
    canvas.style.opacity = fade.toFixed(3);

    if (dbg.follow) {
      const an = dbg.follow === 'm' ? Scenario.mother : Scenario.calf;
      an.pose(tLoop);
      orbit.set(an.fr.ang + (dbg.side ? +dbg.side : 1.57), dbg.ph ? +dbg.ph : 1.45, dbg.rad ? +dbg.rad : 8, an.O[0], an.O[1] + (dbg.dy ? +dbg.dy : 0), an.O[2]);
    }
    orbit.update(dt);
    Giraffe.apply(adult, Scenario.mother.pose(tLoop));
    Giraffe.apply(calfM, Scenario.calf.pose(tLoop));
    fx.update(tLoop, dt * speed);
    water.uniforms.uTime.value = tLoop;
    water.uniforms.uClock.value = clock;
    World.grass.uni.uClock.value = clock;
    World.sky.material.uniforms.uClock.value = clock;
    renderer.shadowMap.needsUpdate = true;
    water.renderReflection(scene, camera, [World.grass.mesh]);
    renderer.render(scene, camera);
    window.__frames = (window.__frames || 0) + 1;
  }
  requestAnimationFrame(frame);
})();
