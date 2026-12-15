(function () {
  const G = window.G;
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(G.fogColor, 0.0042);
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 3000);
  camera.position.set(1.5, 3.0, 11.5);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(-2.4, 1.7, -0.3);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 2.5;
  controls.maxDistance = 45;
  if (params.has('cam')) { const v = params.get('cam').split(',').map(Number); camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); }
  controls.update();

  const sun = new THREE.DirectionalLight(0xffd9a8, 3.3);
  sun.position.copy(G.sunDir).multiplyScalar(40).add(new THREE.Vector3(0, 0, 0));
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 5; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(0x9bbbe8, 0x7a6038, 1.15);
  scene.add(hemi);

  G.setupStory();
  G.createAnimals();
  G.placeStumble();
  G.buildSky(scene);
  G.buildTerrain(scene);
  G.buildWater(scene, renderer);
  G.buildScenery(scene);
  G.grassU = G.sceneryMats[0].userData.U; G.reedU = G.sceneryMats[1].userData.U;
  G.mother.build(scene); G.calf.build(scene);
  G.buildEffects(scene);

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  });

  const t0 = performance.now();
  const fixedT = params.has('t') ? parseFloat(params.get('t')) : null;
  function frame() {
    const t = window.__T !== undefined ? window.__T : (fixedT !== null ? fixedT : ((performance.now() - t0) / 1000) % G.T);
    G.time = t;
    G.sky.material.uniforms.uTime.value = t;
    G.sky.position.copy(camera.position);
    G.mother.pose(t); G.mother.updateMesh(t);
    G.calf.pose(t); G.calf.updateMesh(t);
    G.updateDrops(t);
    G.grassU.uTime.value = t; G.reedU.uTime.value = t;
    G.setWater(t, G.activeRipples(t));
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  window.__controls = controls; window.G = G; window.__scene = scene; window.__camera = camera;
})();
