// Renderer, camera, orbit controls and the frame loop.
(function () {
  'use strict';
  const G = window.G;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.15, 5000);
  camera.position.set(-3.2, 2.7, 9.8);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(-8.3, 1.9, -1.3);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 4;
  controls.maxDistance = 70;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.5;
  controls.update();

  G.preparePaths();
  const env = G.buildEnvironment(scene);
  const actors = G.buildActors ? G.buildActors(scene, env) : null;

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  const t0 = performance.now();
  function frame() {
    requestAnimationFrame(frame);
    const t = G.mod((performance.now() - t0) / 1000, G.LOOP);
    if (actors) actors.update(t);
    env.update(t, camera);
    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  G.debug = { renderer, scene, camera, controls, env, actors };
})();
