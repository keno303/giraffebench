(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  function start(THREE, OrbitControls) {
    // 1. Renderer — fills entire window cleanly, ACES Filmic tone mapping, crisp soft shadows
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    document.body.appendChild(renderer.domElement);

    // 2. Scene & Camera
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      43,
      window.innerWidth / window.innerHeight,
      0.15,
      220
    );
    camera.position.set(-2.2, 3.85, 12.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-2.1, 1.45, 0.55);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.8;
    controls.maxDistance = 32.0;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // 3. Sun direction (warm low-ish golden-hour angle from northeast-east)
    const sunDir = new THREE.Vector3(0.72, 0.36, -0.59).normalize();

    // 4. Build Environment, Terrain, Water, Mother & Calf
    const env = G.Environment.buildEnvironment(THREE, scene, sunDir);
    const terrainMesh = G.Terrain.buildTerrainMesh(THREE);
    scene.add(terrainMesh);

    const waterSystem = G.Water.createWaterSystem(THREE, sunDir);
    scene.add(waterSystem.group);

    const mother = G.Giraffe.createGiraffe(THREE, false);
    const calf = G.Giraffe.createGiraffe(THREE, true);
    scene.add(mother.root);
    scene.add(calf.root);

    const choreo = G.Choreography.createChoreography(THREE, mother, calf, waterSystem);

    // Expose internal diagnostic handle on window (no UI)
    G._state = { scene, camera, controls, mother, calf, waterSystem, choreo };

    // Optional deterministic timestamp jump for automated visual inspection (via ?t=seconds)
    const params = new URLSearchParams(window.location.search);
    const fixedT = params.has('t') ? parseFloat(params.get('t')) : null;
    if (params.has('cam')) {
      const c = params.get('cam').split(',').map(Number);
      if (c.length === 6 && c.every(Number.isFinite)) {
        camera.position.set(c[0], c[1], c[2]);
        controls.target.set(c[3], c[4], c[5]);
        controls.update();
      }
    }

    // Clamp camera above uneven terrain when user orbits low
    function keepCameraAboveTerrain() {
      const minY = Math.max(
        G.Terrain.WATER_LEVEL + 0.35,
        G.Terrain.getTerrainHeight(camera.position.x, camera.position.z) + 0.45
      );
      if (camera.position.y < minY) {
        camera.position.y = minY;
      }
    }

    // Resize listener
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // If ?t=X is supplied, warm up simulation from X - 1.4s to X so ripples & falling drips exist
    if (fixedT !== null && Number.isFinite(fixedT)) {
      const warmup = 1.4;
      const step = 1 / 60;
      const startT = Math.max(0, fixedT - warmup);
      let simT = startT;
      while (simT < fixedT) {
        simT = Math.min(fixedT, simT + step);
        choreo.update(simT, step);
        waterSystem.update(simT, step);
        env.update(simT);
      }
      controls.update();
      keepCameraAboveTerrain();
      renderer.render(scene, camera);
      return;
    }

    // Live 60fps animation loop (monotonic simTime wraps choreography seamlessly every 20s)
    let simTime = 0;
    let lastNow = performance.now();

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min((now - lastNow) * 0.001, 0.05);
      lastNow = now;
      simTime += dt;

      choreo.update(simTime, dt);
      waterSystem.update(simTime, dt);
      env.update(simTime);

      controls.update();
      keepCameraAboveTerrain();
      renderer.render(scene, camera);
    }

    // Prime frame 0 immediately
    choreo.update(0, 0.016);
    waterSystem.update(0, 0.016);
    env.update(0);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  G.App = { start };
})();
