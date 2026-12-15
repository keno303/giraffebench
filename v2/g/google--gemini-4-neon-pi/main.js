// Main Three.js scene setup, golden-hour savanna lighting, OrbitControls, and real-time animation loop
(function () {
  'use strict';

  const T = window.SavannaTerrain;

  // 1. Renderer (fullscreen, no UI)
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  // 2. Scene & Atmospheric Savanna Haze
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe6c391, 0.0085);

  // 3. Camera & Mouse OrbitControls
  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.1,
    240
  );
  // Default 3/4 golden-hour framing keeping both mother (4.8m tall) and calf framed across the entire 20s loop
  camera.position.set(10.6, 4.8, 12.0);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(-0.9, 1.95, 3.2);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3.2;
  controls.maxDistance = 36.0;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minPolarAngle = 0.12;
  controls.update();

  // 4. Golden-Hour African Savanna Lighting & Sky Dome
  const sunPos = new THREE.Vector3(-42, 22, -46);
  const sunDir = sunPos.clone().normalize();

  const skyDome = T.createSkyDome(sunDir);
  scene.add(skyDome);

  // Generate subtle procedural PMREM environment reflections from our sky dome
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(T.createSkyDome(sunDir));
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();
  } catch (e) {
    // Graceful fallback if PMREM unavailable
  }

  // Primary golden-hour sun directional light with crisp fitted shadows
  const sunLight = new THREE.DirectionalLight(0xffdca6, 1.92);
  sunLight.position.copy(sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -15;
  sunLight.shadow.camera.right = 15;
  sunLight.shadow.camera.top = 15;
  sunLight.shadow.camera.bottom = -15;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);

  // Hemisphere savanna sky / warm dusty earth bounce light
  const hemiLight = new THREE.HemisphereLight(0x95b8dc, 0x7e5a34, 0.62);
  scene.add(hemiLight);

  // Subtle warm front-right bounce fill so shadowed flanks reveal rich coat patterns
  const fillLight = new THREE.DirectionalLight(0xffd29b, 0.28);
  fillLight.position.set(24, 14, 26);
  scene.add(fillLight);

  // 5. Uneven Savanna Terrain, Environment Props & Waterhole
  const terrainMesh = T.createTerrainMesh();
  scene.add(terrainMesh);

  const envProps = T.createEnvironmentProps(scene);
  const waterSystem = window.SavannaWater.createWaterSystem(scene, sunDir);

  // 6. Mother Giraffe & Calf (distinct anatomy + unique coat pattern seeds!)
  const mother = window.GiraffeFactory.createGiraffe({
    isCalf: false,
    coatSeed: 2027,
  });
  scene.add(mother.group);

  const calf = window.GiraffeFactory.createGiraffe({
    isCalf: true,
    coatSeed: 9153,
  });
  scene.add(calf.group);

  // 7. 20-Second Seamless Choreography
  const choreography = window.GiraffeChoreography.createChoreography(
    mother,
    calf,
    waterSystem
  );

  // Expose internal QA hook on window without displaying anything on screen
  window.__giraffeScene = {
    choreography,
    mother,
    calf,
    waterSystem,
    camera,
    controls,
    runSelfCheck: choreography.runSelfCheck,
  };

  // Optional invisible query parameter support for deterministic frame capture during verification
  const params = new URLSearchParams(window.location.search);
  const frozenTParam = params.get('t');
  const camParam = params.get('cam');
  if (camParam) {
    const nums = camParam.split(',').map(Number);
    if (nums.length === 6 && nums.every(Number.isFinite)) {
      camera.position.set(nums[0], nums[1], nums[2]);
      controls.target.set(nums[3], nums[4], nums[5]);
      controls.update();
    }
  }

  // Keep camera above uneven ground when orbiting
  function clampCameraAboveTerrain() {
    const minY = Math.max(T.WATER_LEVEL, T.getTerrainHeight(camera.position.x, camera.position.z)) + 0.55;
    if (camera.position.y < minY) {
      camera.position.y = minY;
    }
  }

  // Resize handler
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  if (params.get('qa') === '1') {
    console.log('QA_SELF_CHECK:' + JSON.stringify(choreography.runSelfCheck()));
  }

  if (frozenTParam !== null && Number.isFinite(parseFloat(frozenTParam))) {
    // Deterministic snapshot mode (used only when ?t=X is explicitly requested):
    // Warm-simulate 2.2s leading up to t so ripples & droplets are mid-flight!
    const targetT = parseFloat(frozenTParam);
    const stepDt = 1 / 30;
    const warmStart = Math.max(0, targetT - 2.2);
    let simT = warmStart;
    while (simT < targetT - 1e-4) {
      const nextT = Math.min(targetT, simT + stepDt);
      const dt = nextT - simT;
      simT = nextT;
      choreography.update(simT, dt, simT);
      waterSystem.update(simT, dt);
    }
    choreography.update(targetT, stepDt, targetT);
    waterSystem.update(targetT, stepDt);
    envProps.updateProps(targetT);
    clampCameraAboveTerrain();
    controls.update();
    function renderFrozen() {
      requestAnimationFrame(renderFrozen);
      controls.update();
      renderer.render(scene, camera);
    }
    requestAnimationFrame(renderFrozen);
    return;
  }

  // Real-time 60fps seamless 20-second loop
  let prevNow = performance.now();
  let elapsed = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const rawDt = (now - prevNow) * 0.001;
    prevNow = now;
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));
    elapsed += dt;

    choreography.update(elapsed, dt);
    waterSystem.update(elapsed, dt);
    envProps.updateProps(elapsed);

    controls.update();
    clampCameraAboveTerrain();
    renderer.render(scene, camera);
  }

  // Initial pose at t=0 before first frame
  choreography.update(0, 0.016);
  waterSystem.update(0, 0.016);
  requestAnimationFrame(animate);
})();
