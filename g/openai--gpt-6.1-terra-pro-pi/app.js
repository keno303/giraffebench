/* A small, self-contained procedural field study. No assets or server required. */
(() => {
  'use strict';
  const host = document.getElementById('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  } catch (e) {
    document.getElementById('error').hidden = false;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdedbc8);
  scene.fog = new THREE.Fog(0xdedbc8, 15, 42);
  // Keep the whole animal in frame on narrow screens as well as desktop.
  function fieldOfView() {
    const aspect = innerWidth / innerHeight;
    return Math.min(65, Math.max(34, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * 1.1 / aspect))));
  }
  const camera = new THREE.PerspectiveCamera(fieldOfView(), innerWidth / innerHeight, 0.1, 100);
  const initialCamera = new THREE.Vector3(6.6, 4.7, 11.7);
  const initialTarget = new THREE.Vector3(0.2, 2.35, 0);
  camera.position.copy(initialCamera);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.copy(initialTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 7;
  controls.maxDistance = 19;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = Math.PI / 2 - 0.025;
  controls.enablePan = false;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xfff7df, 0x8a886b, 0.75));
  const sun = new THREE.DirectionalLight(0xffe4b9, 1.15);
  sun.position.set(-5, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 });
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xf5f0d9, 0.35);
  fill.position.set(5, 4, -6);
  scene.add(fill);

  // Reproducible randomness keeps the markings and landscape stable on refresh.
  function randomGenerator(seed) {
    return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  }
  const random = randomGenerator(37217);
  const rand = (a, b) => a + (b - a) * random();
  function material(color, roughness = 1) { return new THREE.MeshStandardMaterial({ color, roughness }); }

  // A Voronoi hide: irregular, individually coloured islands with pale channels.
  function makeCoatTexture(seed, columns, rows, gap) {
    const r = randomGenerator(seed), canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d7b783'; ctx.fillRect(0, 0, 1024, 1024);
    const points = [];
    for (let y = -1; y <= rows; y++) for (let x = -1; x <= columns; x++) {
      points.push({ x: (x + 0.5 + (r() - 0.5) * 0.65) * 1024 / columns, y: (y + 0.5 + (r() - 0.5) * 0.65) * 1024 / rows });
    }
    function clip(poly, a, b) {
      const nx = b.x - a.x, ny = b.y - a.y, c = (b.x * b.x + b.y * b.y - a.x * a.x - a.y * a.y) / 2;
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const dp = p.x * nx + p.y * ny - c, dq = q.x * nx + q.y * ny - c;
        if (dp <= 0) out.push(p);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
          const t = dp / (dp - dq); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
        }
      }
      return out;
    }
    for (const p of points) {
      if (p.x < -100 || p.x > 1124 || p.y < -100 || p.y > 1124) continue;
      let poly = [{ x: -100, y: -100 }, { x: 1124, y: -100 }, { x: 1124, y: 1124 }, { x: -100, y: 1124 }];
      for (const q of points) {
        if (p === q || Math.abs(p.x - q.x) > 300 || Math.abs(p.y - q.y) > 300) continue;
        poly = clip(poly, p, q); if (!poly.length) break;
      }
      if (poly.length < 3) continue;
      const cx = poly.reduce((n, v) => n + v.x, 0) / poly.length;
      const cy = poly.reduce((n, v) => n + v.y, 0) / poly.length;
      const scale = gap + r() * 0.07;
      ctx.beginPath();
      poly.forEach((v, i) => { const x = cx + (v.x - cx) * scale, y = cy + (v.y - cy) * scale; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.closePath();
      const light = Math.floor(29 + r() * 12);
      ctx.fillStyle = `hsl(${19 + r() * 9}, ${38 + r() * 12}%, ${light}%)`;
      ctx.fill();
    }
    // Subtle flecking prevents an overly clean, flat surface.
    for (let i = 0; i < 18000; i++) {
      const x = r() * 1024, y = r() * 1024;
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,234,188,.045)' : 'rgba(69,38,20,.035)';
      ctx.fillRect(x, y, 1.5 + r() * 3, 1.5 + r() * 3);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const coat = new THREE.MeshStandardMaterial({ map: makeCoatTexture(5, 16, 11, 0.84), roughness: 0.94 });
  const fineCoat = new THREE.MeshStandardMaterial({ map: makeCoatTexture(19, 10, 13, 0.79), roughness: 0.95 });
  const tan = material(0xc8a16c), pale = material(0xdcc9a5), muzzleMat = material(0xb6a084);
  const dark = material(0x49372b), hoofMat = material(0x5c4c3d), maneMat = material(0x6e4832);
  const earInner = material(0xa67c68), eyeMat = new THREE.MeshStandardMaterial({ color: 0x211c16, roughness: 0.25 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xfff8df });
  const sphereGeo = new THREE.SphereGeometry(1, 32, 20);
  function ellipsoid(parent, mat, pos, scale, rotation) {
    const m = new THREE.Mesh(sphereGeo, mat);
    m.position.set(...pos); m.scale.set(...scale);
    if (rotation) m.rotation.set(...rotation);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  // Elliptical, smoothly joined rings, useful for tapered organic anatomy.
  function tube(parent, mat, rings, segments = 24) {
    const verts = [], uvs = [], indices = [];
    for (let i = 0; i < rings.length; i++) {
      const [x, y, z, rx, rz] = rings[i];
      for (let j = 0; j <= segments; j++) {
        const a = j / segments * Math.PI * 2;
        verts.push(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz);
        uvs.push(j / segments, i / (rings.length - 1));
      }
    }
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j, b = a + segments + 1;
      if (rings[rings.length - 1][1] >= rings[0][1]) indices.push(a, b, a + 1, b, b + 1, a + 1);
      else indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  }
  function segment(parent, mat, a, b, radiusA, radiusB) {
    const dir = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a));
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusB, radiusA, dir.length(), 12), mat);
    mesh.position.copy(new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }

  const giraffe = new THREE.Group(); scene.add(giraffe);
  // Long, sloping back, deep chest, and subtly fuller haunches.
  ellipsoid(giraffe, coat, [-0.12, 2.38, 0], [1.43, 0.68, 0.53], [0, 0, -0.055]);
  ellipsoid(giraffe, coat, [0.77, 2.37, 0], [0.62, 0.77, 0.54], [0, 0, -0.1]);
  ellipsoid(giraffe, coat, [-1.03, 2.36, 0], [0.54, 0.60, 0.51]);
  // A continuous rising neck curves slightly forward into the head.
  tube(giraffe, fineCoat, [
    [0.76,2.15,0,0.49,0.47],[0.90,2.40,0,0.47,0.43],[1.02,2.75,0,0.39,0.35],
    [1.15,3.15,0,0.32,0.29],[1.27,3.58,0,0.27,0.25],[1.38,4.00,0,0.24,0.22],
    [1.48,4.39,0,0.22,0.20],[1.56,4.65,0,0.21,0.19],[1.57,4.77,0,0.18,0.17]
  ]);
  // Mane follows the rear edge of the neck in small overlapping tufts.
  for (let i = 0; i < 27; i++) {
    const t = i / 26, x = 0.44 + 0.91 * t, y = 2.72 + 1.92 * t;
    ellipsoid(giraffe, maneMat, [x, y, 0], [0.075 - t * 0.02, 0.095, 0.065], [0, 0, -0.25]);
  }
  // Head is a separate pivot for a gentle counter-sway.
  const head = new THREE.Group(); head.position.set(1.57, 4.65, 0); giraffe.add(head);
  ellipsoid(head, fineCoat, [0.12, 0.06, 0], [0.39, 0.28, 0.23], [0, 0, -0.12]);
  ellipsoid(head, tan, [0.37, -0.07, 0], [0.33, 0.19, 0.19], [0, 0, -0.18]);
  ellipsoid(head, muzzleMat, [0.59, -0.12, 0], [0.22, 0.155, 0.205]);
  ellipsoid(head, pale, [0.52, -0.21, 0], [0.23, 0.075, 0.185]);
  // Ears, ossicones and eyes are paired on both sides.
  for (const side of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(-0.08, 0.17, side * 0.19); ear.rotation.x = side * 0.45; ear.rotation.y = side * -0.25; head.add(ear);
    ellipsoid(ear, tan, [-0.08, 0.02, side * 0.19], [0.22, 0.09, 0.30], [0, side * -0.25, side * 0.12]);
    ellipsoid(ear, earInner, [-0.07, 0.075, side * 0.20], [0.16, 0.035, 0.22], [0, side * -0.25, side * 0.12]);
    segment(head, tan, [0.00, 0.25, side * 0.12], [-0.04, 0.54, side * 0.16], 0.065, 0.055);
    ellipsoid(head, dark, [-0.04, 0.55, side * 0.16], [0.085, 0.09, 0.075]);
    ellipsoid(head, tan, [0.21, 0.13, side * 0.208], [0.095, 0.075, 0.034]);
    ellipsoid(head, eyeMat, [0.23, 0.14, side * 0.238], [0.044, 0.047, 0.020]);
    ellipsoid(head, glintMat, [0.24, 0.155, side * 0.255], [0.009, 0.009, 0.006]);
    ellipsoid(head, dark, [0.67, -0.075, side * 0.163], [0.045, 0.026, 0.018], [0, 0, -0.3]);
    // Fine mouth crease.
    segment(head, dark, [0.51,-0.235,side * 0.15], [0.68,-0.22,side * 0.13], 0.008, 0.005);
  }
  // Each leg has two independently articulated sections and a broad, cloven hoof.
  const legs = [];
  for (const front of [false, true]) for (const side of [-1, 1]) {
    const root = new THREE.Group(); root.position.set(front ? 0.82 : -1.03, 2.23, side * 0.34); giraffe.add(root);
    const upperLen = front ? 1.06 : 1.04, lowerLen = 0.94;
    ellipsoid(root, coat, [0, -0.15, 0], [front ? 0.24 : 0.28, 0.43, 0.21]);
    tube(root, fineCoat, [[0,0,0,.20,.17],[0,-.25,0,.18,.15],[0,-.65,0,.115,.105],[0,-upperLen,0,.10,.09]]);
    const knee = new THREE.Group(); knee.position.y = -upperLen; root.add(knee);
    ellipsoid(knee, tan, [0,0,0], [.115,.14,.11]);
    tube(knee, tan, [[0,0,0,.105,.10],[0,-.25,0,.085,.08],[0,-.65,0,.075,.07],[0,-lowerLen,0,.11,.105]]);
    const foot = new THREE.Group(); foot.position.y = -lowerLen; knee.add(foot);
    ellipsoid(foot, pale, [0,-.025,0], [.135,.15,.12]);
    ellipsoid(foot, hoofMat, [.045,-.11,0], [.19,.095,.14]);
    segment(foot, dark, [.17,-.19,0],[.18,-.11,0],.008,.008);
    legs.push({ root, knee, foot, front, side });
  }
  const tail = new THREE.Group(); tail.position.set(-1.39, 2.49, 0); giraffe.add(tail);
  segment(tail, tan, [0,0,0],[-.20,-.36,0], .07,.055);
  segment(tail, tan, [-.20,-.36,0],[-.29,-.76,0], .055,.035);
  ellipsoid(tail, dark, [-.30,-.82,0], [.075,.18,.075], [0,0,-.2]);

  // A matte, softly lit savanna, with a few distant acacias and grasses.
  const groundMat = material(0xc5b992);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const grassMaterials = [material(0x8e936d), material(0xa69f78), material(0xb0a477)];
  for (let i = 0; i < 260; i++) {
    const x = rand(-14,14), z = rand(-12,9);
    if (Math.abs(x) < 2.3 && Math.abs(z) < 1.6) continue;
    const h = rand(.09,.34), mat = grassMaterials[Math.floor(rand(0,3))];
    for (let j=0;j<3;j++) {
      const blade = segment(scene, mat, [x,0.01,z], [x+rand(-.10,.10),h*rand(.6,1),z+rand(-.08,.08)], .009,.002);
      blade.castShadow = false;
    }
  }
  const trunkMat = material(0x817a60), leaves = [material(0x939979),material(0xa0a482),material(0x858e70)];
  function tree(x,z,s) {
    const g = new THREE.Group(); g.position.set(x,0,z); g.scale.setScalar(s); scene.add(g);
    segment(g,trunkMat,[0,0,0],[.12,2.1,0],.13,.075);
    segment(g,trunkMat,[.08,1.3,0],[-.72,2.12,.06],.065,.025);
    segment(g,trunkMat,[.1,1.4,0],[.82,2.18,0],.065,.025);
    for(let i=0;i<8;i++) {
      const px = rand(-1.2,1.2), pz = rand(-.55,.55);
      ellipsoid(g,leaves[i%3],[px,2.16+rand(-.05,.17),pz],[rand(.55,.85),rand(.16,.26),rand(.38,.65)]);
    }
  }
  tree(-8,-10,1.15); tree(8,-13,1.35); tree(-13,-16,1.35); tree(14,-18,1.55);
  // Low hazy ridge line, tucked into the fog.
  const hillMat = material(0xb4b49a);
  for (let i=0;i<8;i++) ellipsoid(scene,hillMat,[-16+i*5,-.6,-23-rand(0,3)],[rand(4,6),rand(1.3,2.5),3]);

  const toggle = document.getElementById('toggle'), toggleIcon = document.getElementById('toggle-icon');
  const speed = document.getElementById('speed'), speedValue = document.getElementById('speed-value');
  let playing = true, time = 0, previous = performance.now();
  toggle.addEventListener('click', () => {
    playing = !playing; toggleIcon.textContent = playing ? 'Ⅱ' : '▶';
    toggle.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
    toggle.title = playing ? 'Pause animation' : 'Play animation';
  });
  speed.addEventListener('input', () => { speedValue.textContent = Number(speed.value).toFixed(1) + '×'; });
  document.getElementById('reset').addEventListener('click', () => { camera.position.copy(initialCamera); controls.target.copy(initialTarget); controls.update(); });
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - previous) / 1000, 0.05); previous = now;
    if (playing) time += dt * Number(speed.value);
    const phase = time * 2.5;
    for (const leg of legs) {
      // Giraffes use a pacing walk: both legs on the same side move together,
      // with a small offset between fore and hind legs.
      const p = phase + (leg.side === 1 ? Math.PI : 0) + (leg.front ? 0 : 0.32);
      leg.root.rotation.z = Math.sin(p) * 0.25;
      const lift = Math.max(0, Math.sin(p));
      leg.knee.rotation.z = (leg.front ? -1 : 1) * lift * 0.32;
      leg.foot.rotation.z = -leg.root.rotation.z * 0.55 - leg.knee.rotation.z * 0.55;
    }
    giraffe.position.y = 0.035 + Math.cos(phase * 2) * 0.025;
    giraffe.rotation.z = Math.sin(phase) * 0.012;
    head.rotation.z = Math.sin(phase - 0.7) * 0.025;
    tail.rotation.x = Math.sin(phase * 0.6) * 0.22;
    tail.rotation.z = Math.sin(phase * 0.7) * 0.06;
    controls.update(); renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.fov = fieldOfView(); camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
})();
