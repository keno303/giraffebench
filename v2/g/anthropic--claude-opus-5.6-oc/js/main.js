'use strict';
(function () {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.1, 700);
  camera.layers.enable(1);
  scene.fog = new THREE.FogExp2(0xdcbd92, 0.0085);
  const sky = makeSky();
  const envScene = new THREE.Scene(); envScene.add(makeSky());
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(envScene, 0, 0.1, 1000).texture;
  scene.environmentIntensity = 0.55;
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffdfb0, 3.6);
  sun.position.copy(SUN_DIR).multiplyScalar(40).add(V3(0, 0, -6)); sun.target.position.set(0, 0, -6);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.045; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 5, far: 80 });
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xbfd4ee, 0x8a6238, 0.55));

  const mother = makeMother(), calf = makeCalf();
  scene.add(mother.g.group, calf.g.group);
  scene.add(makeGround());
  const veg = makeVegetation((x, z) => Math.min(mother.path.distance(x, z), calf.path.distance(x, z)));
  scene.add(veg);
  const st = calf.stone, stone = new THREE.Mesh(veg.userData.rock, new THREE.MeshStandardMaterial({ color: 0x8d7f6c, roughness: 0.9 }));
  stone.position.set(st.x, groundHeight(st.x, st.z) + 0.012, st.z); stone.scale.set(st.r * 0.95, st.r, st.r * 1.1); stone.rotation.y = st.yaw;
  stone.castShadow = stone.receiveShadow = true;
  scene.add(stone);
  const water = makeWater();
  scene.add(water);

  // ---------- water events and drips, all derived from the motion ----------
  const ripples = [], drops = [], rnd = makeRandom(5);
  for (const a of [mother, calf]) for (const l of Object.values(a.legs)) for (const s of l.steps) {
    const h = groundHeight(s.x, s.z);
    if (h < -0.004) { ripples.push([wrap(s.t1), s.x, s.z, 0.30], [wrap(s.t1 + 0.16), s.x, s.z, 0.16]); const n = l.steps[(l.steps.indexOf(s) + 1) % l.steps.length]; ripples.push([wrap(n.t0 + 0.05), s.x, s.z, 0.2]); }
  }
  const lipAt = (t) => { mother.pose(t); return mother.mouth.clone(); };
  let touched = false;
  for (let t = T_STOP; t < 11; t += 0.01) {
    const under = lipAt(t).y < 0.004;
    if (under !== touched) { const p = mother.mouth; ripples.push([t, p.x, p.z, 0.42], [t + 0.12, p.x, p.z, 0.22]); touched = under; if (under) drops.in = t; else drops.out = t; }
  }
  for (let t = drops.in + 0.4; t < drops.out - 0.1; t += 0.5) { const p = lipAt(t); ripples.push([t, p.x, p.z, 0.17 + 0.05 * rnd()]); }
  const G = 9.81;
  for (let i = 0; i < 60; i++) {
    const u = i / 59, te = drops.out + 0.05 + 0.75 * u + 1.9 * u * u * u, p = lipAt(te), p2 = lipAt(te + 0.02), back = -0.05 * rnd();
    const off = V3(back, 0, (rnd() - 0.5) * 0.045).applyQuaternion(mother.headQ); p.add(off);
    const vel = p2.sub(mother.mouth.clone()).multiplyScalar(0), v = lipAt(te + 0.02).sub(lipAt(te - 0.02)).multiplyScalar(25 * 0.55).add(vel);
    v.x += (rnd() - 0.5) * 0.12; v.z += (rnd() - 0.5) * 0.12;
    let tl = 0;
    while (tl < 1.5) { tl += 0.004; const x = p.x + v.x * tl, z = p.z + v.z * tl, y = p.y + v.y * tl - G / 2 * tl * tl; if (y < Math.max(0, groundHeight(x, z))) break; }
    const x = p.x + v.x * tl, z = p.z + v.z * tl, wet = groundHeight(x, z) < 0, size = 0.0065 + 0.0055 * rnd();
    drops.push({ te, p, v, tl, off, size, hang: 0.1 + 0.25 * u, grow: rnd() });
    if (wet) ripples.push([te + tl, x, z, 0.09 + size * 7]);
  }
  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0xdfeaf0, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.82, clearcoat: 1, envMapIntensity: 2.4 }), drops.length);
  dropMesh.frustumCulled = false; dropMesh.renderOrder = 3; scene.add(dropMesh);
  const splashes = ripples.filter((r) => r[3] >= 0.3).flatMap((r) => Array.from({ length: 12 }, () => { const a = rnd() * TAU, s = 0.35 + 0.5 * rnd(); return { t: r[0], x: r[1] + Math.cos(a) * 0.07, z: r[2] + Math.sin(a) * 0.07, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 0.7 + 0.9 * rnd(), size: 0.003 + 0.005 * rnd() }; }));
  const splashMesh = new THREE.InstancedMesh(dropMesh.geometry, dropMesh.material, Math.max(1, splashes.length));
  splashMesh.frustumCulled = false; splashMesh.renderOrder = 3; scene.add(splashMesh);

  const o = new THREE.Object3D(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  function updateDrops(t) {
    drops.forEach((d, i) => {
      const a = t - d.te;
      if (a < -d.hang || a > d.tl) { dropMesh.setMatrixAt(i, hide); return; }
      if (a < 0) {
        const g = 1 + a / d.hang; // swelling at the lip before it lets go
        o.position.copy(mother.mouth).add(V3().copy(d.off)); o.position.y -= d.size * g; o.scale.set(d.size * g * 0.85, d.size * g * 1.25, d.size * g * 0.85);
      } else {
        o.position.set(d.p.x + d.v.x * a, d.p.y - d.size + d.v.y * a - G / 2 * a * a, d.p.z + d.v.z * a);
        const st = 1 + Math.min(1.6, a * 4.5); o.scale.set(d.size / Math.sqrt(st), d.size * st, d.size / Math.sqrt(st));
      }
      o.updateMatrix(); dropMesh.setMatrixAt(i, o.matrix);
    });
    dropMesh.instanceMatrix.needsUpdate = true;
    splashes.forEach((d, i) => {
      const a = wrap(t - d.t), y = d.vy * a - G / 2 * a * a;
      if (y < 0 || a > 1) { splashMesh.setMatrixAt(i, hide); return; }
      o.position.set(d.x + d.vx * a, y, d.z + d.vz * a); o.scale.setScalar(d.size); o.updateMatrix(); splashMesh.setMatrixAt(i, o.matrix);
    });
    splashMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- camera ----------
  camera.position.set(5.0, 2.2, 3.9);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0.15, 1.6, -5.6);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, enablePan: false, minDistance: 3.5, maxDistance: 32, maxPolarAngle: 1.62, minPolarAngle: 0.15 });
  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = camera.aspect < 1.4 ? clamp(36 * 1.4 / camera.aspect, 36, 70) : 36;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();
  controls.update();

  function render(t) {
    mother.pose(t); calf.pose(t);
    WIND.value = t;
    water.userData.update(t, ripples);
    updateDrops(t);
    const floor = Math.max(0, groundHeight(camera.position.x, camera.position.z)) + 0.35;
    if (camera.position.y < floor) { camera.position.y = floor; camera.lookAt(controls.target); }
    renderer.render(scene, camera);
  }
  const start = performance.now();
  const state = window.waterhole = { mother, calf, scene, camera, controls, renderer, ripples, drops, render, held: null };
  let ratio = renderer.getPixelRatio(), last = start, slow = 0, frames = 0;
  renderer.setAnimationLoop(() => {
    // lower the resolution step by step on machines that cannot keep up
    const now = performance.now(), dt = now - last; last = now;
    if (dt < 250 && ++frames > 30) { slow = slow * 0.95 + dt * 0.05; if (slow > 21 && ratio > 0.9) { ratio = Math.max(0.9, ratio - 0.15); renderer.setPixelRatio(ratio); frames = 0; slow = 0; } }
    controls.update();
    render(state.held === null ? wrap((performance.now() - start) / 1000) : state.held);
  });
})();
