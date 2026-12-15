(function (G) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(G.FOG_COLOR, G.FOG_DENSITY);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 1500);
  camera.position.set(8.2, 2.5, 11.8);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0.4, 1.6, 2.8);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 3; controls.maxDistance = 40; controls.maxPolarAngle = Math.PI * 0.495;
  controls.update();

  const sky = G.makeSky(); scene.add(sky);
  scene.environment = G.makeEnvironment(renderer);
  const sun = new THREE.DirectionalLight(G.lin(1.0, 0.88, 0.72), 3.2);
  sun.position.copy(G.SUN_DIR).multiplyScalar(60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 10; sc.far = 130;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);

  const terrain = G.buildTerrain(); scene.add(terrain);
  G.buildRocks(scene); G.buildTrees(scene);
  const water = G.buildWater(renderer); scene.add(water.mesh);
  water.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());

  const mother = new G.Giraffe(G.GIRAFFE_ADULT, G.COAT_ADULT);
  scene.add(mother.root);
  const calf = new G.Giraffe(G.GIRAFFE_CALF, G.COAT_CALF);
  scene.add(calf.root);
  const tD = performance.now();
  const director = new G.Director(scene, mother, calf, water);
  G.simMs = performance.now() - tD;
  if (director.rockInfo) G.addRock(scene, director.rockInfo.x, director.rockInfo.z, 0.12, 71, 0.6, 1.1);
  G.debug = { mother, calf, scene, camera, renderer, controls, director, water };
  G.freezeT = (new URLSearchParams(location.search)).get('t');
  const cp = (new URLSearchParams(location.search)).get('cam');
  if (cp) { const v = cp.split(',').map(parseFloat); camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); controls.update(); }
  G.freezeT = G.freezeT === null ? undefined : parseFloat(G.freezeT);

  const pp = G.PATH_POINTS;
  const grass = G.buildGrass(scene, (x, z) => {
    const r = G.pondR(x, z);
    let d = 1e9;
    for (let i = 0; i < pp.length; i++) { const dx = pp[i].x - x, dz = pp[i].z - z; d = Math.min(d, dx * dx + dz * dz); }
    d = Math.sqrt(d);
    const patch = G.sstep(0.35, 0.65, G.fbm2(x * 0.12 + 3, z * 0.12, 3, 21));
    return G.sstep(1.4, 2.6, r) * (0.25 + 0.75 * patch) * (0.12 + 0.88 * G.sstep(1.8, 5.0, d));
  }, 52000);

  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    controls.update();
    G.clock = clock.elapsedTime;
    director.apply(G.freezeT !== undefined ? G.freezeT : G.clock);
    { const hmin = G.heightAt(camera.position.x, camera.position.z) + 0.5; if (camera.position.y < hmin) camera.position.y = hmin; }
    grass.userData.uTime.value += dt;
    sky.position.copy(camera.position);
    water.uniforms.uTime.value += dt;
    water.renderReflection(scene, camera);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    water.setSize(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
  });
  frame();
})(window.G);
