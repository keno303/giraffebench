// Renderer, camera, UI and the main loop.
(function () {
  'use strict';
  function start() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    document.getElementById('loading').textContent = 'This page needs WebGL 2, which is not available in this browser.';
    throw err;
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.2, 3000);
  const VIEWS = {
    side: [[11.5, 2.0, 0.7], [0, 2.75, 0.7]],
    quarter: [[8.0, 2.1, 9.5], [0, 2.8, 0.6]],
    rear: [[7.5, 2.6, -8.5], [0, 2.7, 0.4]],
    low: [[6.6, 0.6, 6.4], [0, 2.95, 0.8]],
    top: [[5.0, 13.0, 6.0], [0, 2.4, 0.5]]
  };
  camera.position.fromArray(VIEWS.quarter[0]);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.fromArray(VIEWS.quarter[1]);
  controls.enableDamping = true; controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.497; controls.minDistance = 3; controls.maxDistance = 70;
  controls.update();

  const env = window.GiraffeEnv.build(scene, camera);
  const giraffe = window.Giraffe.build();
  scene.add(giraffe.root);
  const GAIT = window.GiraffeRig.GAIT;

  const state = { phase: 0, time: 0, speed: 1, paused: false, dist: 0, fixedQuality: false };
  let last = performance.now();
  function step(dt) {
    if (!state.paused) {
      state.phase += dt / GAIT.strideT * state.speed;
      state.time += dt;
      state.dist += dt * GAIT.speed * state.speed;
    }
    giraffe.update(state.phase, state.time);
    env.update(state.dist, state.time);
  }
  let accT = 0, accN = 0;
  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, raw); last = now;
    // dynamic resolution: if the GPU cannot hold ~45 fps, render fewer pixels
    accT += raw; accN++;
    if (accN >= 50) {
      if (accT / accN > 0.022 && pixelRatio > 0.75 && !state.fixedQuality) {
        pixelRatio = Math.max(0.75, pixelRatio - 0.25);
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(window.innerWidth, window.innerHeight);
      }
      accT = 0; accN = 0;
    }
    step(dt);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / 0.9);
      const k = tween.t * tween.t * (3 - 2 * tween.t);
      camera.position.lerpVectors(tween.p0, tween.p1, k);
      controls.target.lerpVectors(tween.t0, tween.t1, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  let tween = null;
  function setView(name, instant) {
    const v = VIEWS[name]; if (!v) return;
    if (instant) { camera.position.fromArray(v[0]); controls.target.fromArray(v[1]); controls.update(); tween = null; return; }
    tween = { t: 0, p0: camera.position.clone(), p1: new THREE.Vector3().fromArray(v[0]), t0: controls.target.clone(), t1: new THREE.Vector3().fromArray(v[1]) };
  }

  // ---- UI ----
  const $ = (id) => document.getElementById(id);
  const speed = $('speed'), speedVal = $('speedVal'), pause = $('pause');
  if (speed) speed.addEventListener('input', () => { state.speed = parseFloat(speed.value); speedVal.textContent = state.speed.toFixed(2) + '×'; });
  if (pause) pause.addEventListener('click', () => { state.paused = !state.paused; pause.textContent = state.paused ? 'Play' : 'Pause'; });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); if (pause) pause.click(); }
    if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('noui');
  });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  const loading = $('loading');
  if (loading) loading.remove();
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });

  // hooks for automated checks
  window.app = {
    state, giraffe, camera, controls, renderer, scene, env, GAIT, setView,
    freeze(p) { state.paused = true; state.phase = p; state.time = p * GAIT.strideT; step(0); controls.update(); renderer.render(scene, camera); }
  };
  }
  // let the browser paint the "Building the giraffe…" notice before the (synchronous) mesh generation
  requestAnimationFrame(() => setTimeout(start, 0));
})();
