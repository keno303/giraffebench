// Scene setup, water contact events, render loop.
(() => {
  const T = G.T, renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 900);
  camera.layers.enable(1);
  camera.position.set(8.8, 2.5, -9.6);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(-0.9, 1.75, 0.6);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, minDistance: 3, maxDistance: 38, enablePan: false, maxPolarAngle: 1.62 });

  const world = G.buildWorld(scene, renderer);
  // The mirror camera is cloned lazily from the main one: keep grass (layer 1) out of it.
  const getRC = world.water.getReflectionCamera;
  world.water.getReflectionCamera = function (c) { const r = getRC.call(this, c); r.layers.set(0); return r; };

  const animals = G.buildAnimals ? G.buildAnimals(scene) : null;
  const fx = animals && G.buildWaterFx(scene, animals, world);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = camera.aspect < 1.2 ? 48 : 30; camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize); resize();

  const draw = (t) => {
    world.update(t);
    if (animals) { animals.mother.pose(t); animals.calf.pose(t); fx.update(t); }
    renderer.render(scene, camera);
  };
  let frozen = null;
  const start = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    controls.update();
    const c = camera.position, floor = Math.max(G.height(c.x, c.z), 0) + 0.25;
    if (c.y < floor) { c.y = floor; camera.lookAt(controls.target); }
    draw(frozen === null ? G.mod((now - start) / 1000, T) : frozen);
  };
  requestAnimationFrame(loop);
  Object.assign(G, { renderer, scene, camera, controls, animals, draw, freeze: (t) => { frozen = t; } });
})();
