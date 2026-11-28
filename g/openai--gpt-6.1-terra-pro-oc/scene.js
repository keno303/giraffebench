/* The Long Walk — a small, entirely procedural wildlife study. */
(function () {
  'use strict';
  const host = document.getElementById('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (error) {
    document.getElementById('fallback').style.display = 'block';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9ddc6);
  scene.fog = new THREE.FogExp2(0xe9ddc6, 0.018);
  const camera = new THREE.OrthographicCamera(-6, 6, 4, -4, 0.1, 150);
  const target = new THREE.Vector3(-0.65, 2.75, 0);
  let azimuth = 0.22, elevation = 0.105;
  function updateCamera() {
    const distance = 20;
    camera.position.set(target.x + distance * Math.sin(azimuth) * Math.cos(elevation), target.y + distance * Math.sin(elevation), target.z + distance * Math.cos(azimuth) * Math.cos(elevation));
    camera.lookAt(target);
  }
  updateCamera();
  scene.add(new THREE.HemisphereLight(0xfff5df, 0x9c835b, 2.0));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
  sun.position.set(-5, 11, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.5, far: 35 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xf8dfbc, 0.7);
  fill.position.set(4, 5, -8);
  scene.add(fill);

  // A deterministic, seamless cellular pattern gives every part its own
  // irregular coat rather than placing flat decals over the animal.
  function coatTexture(cells, seed) {
    const size = 512, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    let state = seed;
    function random() { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; }
    const points = [];
    for (let y = 0; y < cells; y++) {
      points[y] = [];
      for (let x = 0; x < cells; x++) points[y][x] = { x: x + 0.22 + random() * 0.56, y: y + 0.22 + random() * 0.56, shade: random() };
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = x / size * cells, py = y / size * cells;
        const ix = Math.floor(px), iy = Math.floor(py);
        let first = 100, second = 100, shade = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const gx = ix + ox, gy = iy + oy;
          const point = points[(gy + cells) % cells][(gx + cells) % cells];
          const dx = px - (point.x + (gx < 0 ? -cells : gx >= cells ? cells : 0));
          const dy = py - (point.y + (gy < 0 ? -cells : gy >= cells ? cells : 0));
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < first) { second = first; first = d; shade = point.shade; } else if (d < second) second = d;
        }
        // Thin, softly irregular ivory channels between russet patches.
        const edge = second - first + 0.018 * Math.sin(px * 17 + Math.sin(py * 13));
        const blend = THREE.MathUtils.smoothstep(edge, 0.035, 0.105);
        const fleck = (Math.sin(x * 0.39 + y * 0.18) + Math.sin(y * 0.43 - x * 0.12)) * 1.5;
        const light = [226, 194, 143], dark = [151 + shade * 25, 91 + shade * 23, 49 + shade * 16];
        const i = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) image.data[i + c] = light[c] * (1 - blend) + dark[c] * blend + fleck;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const coatMap = coatTexture(9, 71);
  const coat = new THREE.MeshStandardMaterial({ map: coatMap, color: 0xffffff, roughness: 1 });
  const bodyMap = coatMap.clone();
  bodyMap.repeat.set(2, 1);
  bodyMap.needsUpdate = true;
  const bodyCoat = new THREE.MeshStandardMaterial({ map: bodyMap, color: 0xffffff, roughness: 1 });
  const smallCoat = new THREE.MeshStandardMaterial({ map: coatTexture(12, 203), color: 0xffffff, roughness: 1 });
  const tan = new THREE.MeshStandardMaterial({ color: 0xd7ad78, roughness: 1 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe3c79a, roughness: 1 });
  const muzzleMat = new THREE.MeshStandardMaterial({ color: 0xb68a64, roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x514133, roughness: 1 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x554739, roughness: 1 });
  const innerEar = new THREE.MeshStandardMaterial({ color: 0xb88470, roughness: 1 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x241b16, roughness: 0.28 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xfff5de });
  const sphereGeo = new THREE.SphereGeometry(1, 32, 20);
  function ellipsoid(parent, material, position, scale, rotation) {
    const mesh = new THREE.Mesh(sphereGeo, material);
    mesh.position.set(...position); mesh.scale.set(...scale);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function segment(parent, a, b, r1, r2, material, radial) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, direction.length(), radial || 16, 1), material);
    mesh.position.copy(start.add(end).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  const animal = new THREE.Group();
  scene.add(animal);
  const torso = new THREE.Group();
  animal.add(torso);
  // The higher shoulder and sloping back are characteristic of a giraffe.
  ellipsoid(torso, bodyCoat, [-0.1, 2.94, 0], [1.28, 0.68, 0.48], [0, 0, 0.06]);
  ellipsoid(torso, coat, [0.65, 3.04, 0], [0.67, 0.75, 0.49], [0, 0, -0.10]);
  ellipsoid(torso, coat, [-1.02, 2.91, 0], [0.48, 0.61, 0.43]);
  // Neck is a gently tapered, slightly forward-leaning form with overlapping
  // musculature at the shoulder and a small throat at its top.
  segment(torso, [0.71, 3.12, 0], [1.28, 5.18, 0], 0.36, 0.19, coat, 32);
  ellipsoid(torso, coat, [0.83, 3.44, 0], [0.39, 0.76, 0.37], [0, 0, -0.22]);
  ellipsoid(torso, coat, [1.27, 5.10, 0], [0.22, 0.32, 0.22], [0, 0, -0.15]);

  // A short dark mane follows the back edge of the long neck.
  for (let i = 0; i < 38; i++) {
    const t = i / 37;
    const x = 0.48 + t * 0.56, y = 3.49 + t * 1.67;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.038 - t * 0.008, 0.15, 5), dark);
    tuft.position.set(x, y, -0.015); tuft.rotation.z = 0.9; tuft.castShadow = true; torso.add(tuft);
  }
  const head = new THREE.Group();
  head.position.set(1.31, 5.21, 0);
  torso.add(head);
  ellipsoid(head, smallCoat, [0.12, 0.05, 0], [0.39, 0.34, 0.25], [0, 0, -0.22]);
  ellipsoid(head, tan, [0.40, -0.11, 0], [0.43, 0.22, 0.20], [0, 0, -0.24]);
  ellipsoid(head, muzzleMat, [0.71, -0.20, 0], [0.21, 0.16, 0.205], [0, 0, -0.12]);
  ellipsoid(head, pale, [0.56, -0.27, 0], [0.25, 0.09, 0.18]);
  // Ears and ossicones appear on both sides of the head.
  for (const side of [-1, 1]) {
    const ear = ellipsoid(head, pale, [-0.13, 0.26, side * 0.32], [0.13, 0.25, 0.11], [side * 0.75, 0, -0.45]);
    ellipsoid(head, innerEar, [-0.12, 0.27, side * 0.40], [0.075, 0.16, 0.035], [side * 0.75, 0, -0.45]);
    segment(head, [0.03, 0.27, side * 0.13], [0.02, 0.60, side * 0.16], 0.065, 0.052, tan, 12);
    ellipsoid(head, dark, [0.02, 0.61, side * 0.16], [0.075, 0.075, 0.075]);
    ellipsoid(head, pale, [0.28, 0.09, side * 0.212], [0.09, 0.08, 0.028]);
    ellipsoid(head, eyeMat, [0.30, 0.10, side * 0.239], [0.045, 0.047, 0.021]);
    ellipsoid(head, glintMat, [0.312, 0.116, side * 0.257], [0.011, 0.011, 0.007]);
    ellipsoid(head, dark, [0.72, -0.13, side * 0.174], [0.042, 0.024, 0.012], [0, 0, -0.4]);
    segment(head, [0.58, -0.29, side * 0.17], [0.76, -0.29, side * 0.14], 0.008, 0.008, dark, 6);
  }
  // Legs are articulated at the shoulder/hip and knee, with the near and far
  // pairs offset by half a stride. The lower legs retain their pale stockings.
  const legs = [];
  function makeLeg(x, z, front) {
    const hip = new THREE.Group(); hip.position.set(x, 2.76, z); animal.add(hip);
    const upperLength = front ? 1.18 : 1.10;
    ellipsoid(hip, coat, [0, -0.12, 0], [front ? 0.22 : 0.25, 0.43, 0.20]);
    segment(hip, [0, -0.12, 0], [0, -upperLength, 0], front ? 0.17 : 0.20, 0.105, coat, 20);
    const knee = new THREE.Group(); knee.position.y = -upperLength; hip.add(knee);
    ellipsoid(knee, smallCoat, [0, 0, 0], [0.115, 0.14, 0.115]);
    const lowerLength = front ? 1.49 : 1.57;
    segment(knee, [0, 0, 0], [0, -lowerLength + 0.14, 0], 0.105, 0.085, pale, 16);
    segment(knee, [0, 0, 0], [0, -lowerLength * 0.55, 0], 0.108, 0.09, smallCoat, 16);
    ellipsoid(knee, pale, [0, -lowerLength + 0.20, 0], [0.10, 0.18, 0.11]);
    ellipsoid(knee, hoofMat, [0.055, -lowerLength + 0.075, 0], [0.17, 0.095, 0.145]);
    legs.push({ hip, knee, front, z });
  }
  makeLeg(-0.88, -0.30, false); makeLeg(0.83, -0.30, true);
  makeLeg(-0.88, 0.30, false); makeLeg(0.83, 0.30, true);
  // Flexible tail and a dark, brush-like end.
  const tail = new THREE.Group(); tail.position.set(-1.27, 3.05, 0); torso.add(tail);
  segment(tail, [0, 0, 0], [-0.30, -0.22, 0], 0.075, 0.052, tan);
  segment(tail, [-0.30, -0.22, 0], [-0.49, -0.72, 0], 0.052, 0.035, tan);
  ellipsoid(tail, dark, [-0.52, -0.79, 0], [0.095, 0.24, 0.09], [0, 0, -0.25]);

  const groundMat = new THREE.MeshStandardMaterial({ color: 0xc8b797, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.025; ground.receiveShadow = true; scene.add(ground);
  // A soft contact shadow anchors the animal even on devices with weak shadows.
  const shadowCanvas = document.createElement('canvas'); shadowCanvas.width = shadowCanvas.height = 128;
  const sc = shadowCanvas.getContext('2d'); const gradient = sc.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(71,55,36,.33)'); gradient.addColorStop(1, 'rgba(71,55,36,0)');
  sc.fillStyle = gradient; sc.fillRect(0, 0, 128, 128);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2; contact.position.set(0, 0.006, 0); scene.add(contact);

  // Sparse landscape details stay muted, so the animal remains the focus.
  let rndState = 812;
  function rand() { rndState = (rndState * 1664525 + 1013904223) >>> 0; return rndState / 4294967296; }
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x9c9872, roughness: 1, side: THREE.DoubleSide });
  const grassMat2 = new THREE.MeshStandardMaterial({ color: 0xb4a780, roughness: 1, side: THREE.DoubleSide });
  function grass(x, z, s) {
    const group = new THREE.Group(); group.position.set(x, 0, z); group.scale.setScalar(s);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5 + rand() * .3, height = .16 + rand() * .22;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, Math.cos(angle) * .13, height, Math.sin(angle) * .13, Math.cos(angle + .6) * .045, 0, Math.sin(angle + .6) * .045], 3));
      geometry.computeVertexNormals(); group.add(new THREE.Mesh(geometry, i % 2 ? grassMat : grassMat2));
    }
    scene.add(group);
  }
  for (let i = 0; i < 115; i++) {
    const x = (rand() - .5) * 25, z = (rand() - .5) * 19;
    if (Math.abs(x) < 2.3 && Math.abs(z) < 1.8) continue;
    grass(x, z, .6 + rand() * .8);
  }
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x9c9b7e, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x9a9279, roughness: 1 });
  function acacia(x, z, scale) {
    const tree = new THREE.Group(); tree.position.set(x, 0, z); tree.scale.setScalar(scale); scene.add(tree);
    segment(tree, [0, 0, 0], [0.1, 2.15, 0], .11, .065, trunkMat, 7);
    segment(tree, [0.08, 1.5, 0], [-.72, 2.35, 0], .06, .025, trunkMat, 7);
    segment(tree, [0.1, 1.7, 0], [.87, 2.37, 0], .055, .02, trunkMat, 7);
    for (const [px, py, pz, sx, sy, sz] of [[0,2.45,0,1.2,.25,.48],[-.72,2.35,0,.7,.21,.42],[.85,2.42,0,.76,.23,.42]]) {
      ellipsoid(tree, treeMat, [px, py, pz], [sx, sy, sz]);
    }
  }
  acacia(-13, -20, .65); acacia(12, -22, .7);

  let playing = true, speedIndex = 1, walkTime = 0, previous = performance.now();
  const speeds = [0.6, 1, 1.5];
  const toggle = document.getElementById('toggle'), speedButton = document.getElementById('speed');
  toggle.addEventListener('click', function () {
    playing = !playing;
    document.getElementById('play-icon').className = playing ? 'pause-icon' : 'play-icon';
    document.getElementById('status').textContent = playing ? 'IN MOTION' : 'PAUSED';
    toggle.setAttribute('aria-label', playing ? 'Pause walking' : 'Resume walking');
  });
  speedButton.addEventListener('click', function () {
    speedIndex = (speedIndex + 1) % speeds.length;
    speedButton.textContent = speeds[speedIndex] + '×';
    speedButton.setAttribute('aria-label', 'Walking speed ' + speeds[speedIndex] + ' times; click to change');
  });
  let dragging = false, lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('pointerdown', function (event) {
    dragging = true; lastX = event.clientX; lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
    document.getElementById('hint').style.opacity = '0';
  });
  renderer.domElement.addEventListener('pointermove', function (event) {
    if (!dragging) return;
    azimuth -= (event.clientX - lastX) * .005;
    elevation = THREE.MathUtils.clamp(elevation + (event.clientY - lastY) * .003, -.02, .48);
    lastX = event.clientX; lastY = event.clientY; updateCamera();
  });
  renderer.domElement.addEventListener('pointerup', function () { dragging = false; });
  renderer.domElement.addEventListener('pointercancel', function () { dragging = false; });
  function resize() {
    const width = host.clientWidth, height = host.clientHeight;
    const aspect = width / height;
    // Preserve enough horizontal room for the muzzle and tail on narrow screens.
    const viewHeight = aspect < .8 ? Math.max(8.5, 5.7 / aspect) : 7.5;
    camera.left = -viewHeight * aspect / 2; camera.right = viewHeight * aspect / 2;
    camera.top = viewHeight / 2; camera.bottom = -viewHeight / 2;
    target.x = aspect < .8 ? 0.15 : -0.65;
    camera.updateProjectionMatrix(); updateCamera(); renderer.setSize(width, height);
  }
  window.addEventListener('resize', resize); resize();
  function animate(now) {
    requestAnimationFrame(animate);
    const delta = Math.min((now - previous) / 1000, .05); previous = now;
    if (playing) walkTime += delta * speeds[speedIndex];
    const phase = walkTime * 2.35;
    legs.forEach(function (leg) {
      // Giraffes use a pacing gait: both legs on one side move together.
      const p = phase + (leg.z > 0 ? 0 : Math.PI) + (leg.front ? 0 : 0.42);
      leg.hip.rotation.z = Math.sin(p) * (leg.front ? .25 : .23);
      leg.knee.rotation.z = Math.max(0, Math.sin(p - .55)) * (leg.front ? .25 : -.24);
    });
    torso.position.y = Math.sin(phase * 2) * .025;
    torso.rotation.z = Math.sin(phase) * .012;
    head.rotation.z = Math.sin(phase - .7) * .025;
    tail.rotation.x = Math.sin(phase * .65) * .3;
    tail.rotation.z = Math.sin(phase * .65) * .08;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}());
