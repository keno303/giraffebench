'use strict';
(function () {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);
  camera.position.set(6.2, 3.0, 10.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(4.4, 1.8, -0.6);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 2.5;
  controls.maxDistance = 20;
  controls.maxPolarAngle = Math.PI * 0.52;
  controls.screenSpacePanning = false;

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // keep the whole waterhole in view on narrow windows
    const half = Math.tan(THREE.MathUtils.degToRad(20));
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(half * Math.max(1, 1.5 / camera.aspect)));
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const anim = G.createAnimation();
  G.buildTerrain(scene);
  const scenery = G.buildScenery(scene, anim);
  const mother = G.buildGiraffe(anim.mother.spec);
  const calf = G.buildGiraffe(anim.calf.spec);
  scene.add(mother.group, calf.group);
  const water = G.buildWater(scene, anim, renderer);

  const flick = (t, at) => at.reduce((s, c) => {
    const u = G.mod(t - c, G.LOOP);
    return u < 0.6 ? s + Math.sin(u / 0.6 * Math.PI * 3) * (1 - u / 0.6) : s;
  }, 0);

  function animateFace(g, t, times, stumble) {
    g.ears.forEach((ear, i) => {
      const s = i ? -1 : 1;
      const f = flick(t, times[i]);
      ear.rotation.set(0, s * (f * 0.5 + stumble * 0.7), s * (f * 0.35 - stumble * 0.4));
    });
    // blink
    const b = Math.max(...times[2].map(c => 1 - Math.min(1, Math.abs(G.mod(t - c + 10, G.LOOP) - 10) / 0.11)));
    g.lids.forEach((lid, i) => { lid.rotation.z = (i ? 1 : -1) * b * 1.25; lid.scale.setScalar(1 + 0.03 * b); });
  }

  function setTime(t) {
    const pose = anim.poseAt(t);
    mother.apply(pose.mother.mats);
    calf.apply(pose.calf.mats);
    animateFace(mother, t, [[1.3, 8.4, 14.7], [3.9, 9.1, 17.2], [2.2, 6.4, 13.6, 18.3]], 0);
    animateFace(calf, t, [[0.8, 8.0, 12.6, 16.1], [5.6, 9.7, 15.0], [1.7, 7.3, 11.4, 17.6]], pose.calf.stumble);
    water.update(t);
    scenery.update(t);
    return pose;
  }

  function render() {
    renderer.shadowMap.needsUpdate = true;
    water.renderReflection(camera);
    renderer.render(scene, camera);
  }

  let start = null, frozen = null;
  renderer.setAnimationLoop(now => {
    if (start === null) start = now;
    controls.update();
    const floor = G.height(camera.position.x, camera.position.z) + 0.35;
    if (camera.position.y < floor) camera.position.y = floor;
    setTime(frozen !== null ? frozen : G.mod((now - start) / 1000, G.LOOP));
    render();
  });

  // inspection hook for automated checks
  G.debug = {
    anim, water, camera, controls, renderer,
    freeze(t) { frozen = t; },
    shot(t, pos, target) {
      frozen = t;
      if (pos) camera.position.set(...pos);
      if (target) controls.target.set(...target);
      controls.update();
      setTime(t);
      render();
    },
  };
})();
