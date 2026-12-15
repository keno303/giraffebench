/* Scene assembly, lighting, orbit camera and the 20 s loop. */
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;
  const params = new URLSearchParams(location.search);
  const num = function (k, d) { return params.has(k) ? parseFloat(params.get(k)) : d; };

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = num('exp', 0.92);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(G.SKY.horizon.clone().multiplyScalar(0.97), G.FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.25, 2500);

  // --- lights
  const centre = new V3(-1.5, 0, -1.0);
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.4);
  sun.position.copy(centre).addScaledVector(G.SUN_DIR, 70);
  sun.target.position.copy(centre);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -21; sc.right = 21; sc.top = 21; sc.bottom = -21; sc.near = 20; sc.far = 130;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0xc4dcff, 0x9a8458, 1.25));

  // --- world
  scene.add(G.buildSky());
  const motion = G.createMotion();   // giraffes + paths / footfalls / ripples (pure data, no DOM)
  G.setWearPaths(motion ? motion.wearPaths : []);
  const ground = G.buildGround();
  scene.add(ground);
  const water = G.buildWater(motion ? motion.ripples : []);
  water.material.uniforms.uNoise.value = G.noiseTex;
  scene.add(water);
  const scenery = G.buildScenery(motion);
  scene.add(scenery);
  water.userData.hide = [scenery.userData.grass];

  const mother = motion.mother, calf = motion.calf;
  scene.add(mother.mesh, calf.mesh, motion.drips);

  // --- orbit camera (mouse / touch)
  const cam = {
    target: new V3(num('tx', -2.4), num('ty', 1.5), num('tz', -1.8)),
    az: num('az', 0.5), el: num('el', 0.1), dist: num('dist', 16.5),
    gAz: 0, gEl: 0, gDist: 0, gTarget: new V3()
  };
  cam.gAz = cam.az; cam.gEl = cam.el; cam.gDist = cam.dist; cam.gTarget.copy(cam.target);
  const el = renderer.domElement;
  const pointers = new Map();
  let mode = null, pinch = 0;
  el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  el.addEventListener('pointerdown', function (e) {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = Array.from(pointers.values());
      pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      mode = 'pinch';
    } else mode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan' : 'rotate';
  });
  el.addEventListener('pointermove', function (e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (mode === 'rotate') {
      cam.gAz -= dx * 0.0052;
      cam.gEl = G.clamp(cam.gEl + dy * 0.0052, 0.02, 1.5);
    } else if (mode === 'pan') {
      const k = cam.dist * 0.0016;
      const right = new V3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new V3().setFromMatrixColumn(camera.matrixWorld, 1);
      cam.gTarget.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
      cam.gTarget.y = G.clamp(cam.gTarget.y, 0.2, 6);
    } else if (mode === 'pinch' && pointers.size === 2) {
      const q = Array.from(pointers.values());
      const d = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y);
      if (pinch > 0 && d > 0) cam.gDist = G.clamp(cam.gDist * pinch / d, 3, 90);
      pinch = d;
    }
  });
  function release(e) { pointers.delete(e.pointerId); if (pointers.size === 0) mode = null; }
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('wheel', function (e) {
    e.preventDefault();
    cam.gDist = G.clamp(cam.gDist * Math.exp(e.deltaY * 0.0011), 3, 90);
  }, { passive: false });

  function placeCamera(dt) {
    const k = 1 - Math.exp(-dt * 12);
    cam.az += (cam.gAz - cam.az) * k; cam.el += (cam.gEl - cam.el) * k; cam.dist += (cam.gDist - cam.dist) * k;
    cam.target.lerp(cam.gTarget, k);
    const ce = Math.cos(cam.el);
    camera.position.set(cam.target.x + cam.dist * ce * Math.sin(cam.az), cam.target.y + cam.dist * Math.sin(cam.el), cam.target.z + cam.dist * ce * Math.cos(cam.az));
    const gy = G.terrainHeight(camera.position.x, camera.position.z) + 0.3;
    if (camera.position.y < gy) camera.position.y = gy;
    camera.lookAt(cam.target);
  }

  window.addEventListener('resize', function () {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    water.userData.resize(window.innerWidth, window.innerHeight);
  });

  // --- loop
  let fixedT = params.has('t') ? num('t', 0) : null;
  const t0 = performance.now();
  let last = t0, frames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const t = fixedT !== null ? fixedT : G.wrapTime((now - t0) / 1000);
    motion.update(t, dt);
    scenery.userData.update(t);
    water.material.uniforms.uTime.value = t;
    placeCamera(dt);
    camera.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
    water.userData.renderReflection(renderer, scene, camera);
    renderer.render(scene, camera);
    frames++;
    if (frames === 3) window.__ready = true;
  }
  // hooks for automated checks (no visible effect)
  window.__scene = { scene, camera, renderer, mother, calf, water, motion, cam, freeze: function (t) { fixedT = t; } };
  requestAnimationFrame(frame);
})();
