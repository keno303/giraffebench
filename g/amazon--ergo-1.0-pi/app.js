/* Scene, environment, camera rig and animation loop for the giraffe study. */
(function () {
  'use strict';

  const container = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0xbfd8e8);
  scene.background = skyColor;
  scene.fog = new THREE.Fog(skyColor, 20, 58);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.05, 150);

  // ---------------------------------------------------------------- lights
  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x8a6f47, 0.78));
  const sun = new THREE.DirectionalLight(0xfff1da, 1.65);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 7;
  sun.shadow.camera.bottom = -5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  // ---------------------------------------------------------------- ground
  function groundTexture() {
    const rand = (function (seed) {
      return function () {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    })(1234);
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#96905c';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 7000; i++) {
      const x = rand() * S, y = rand() * S;
      const r = 1 + rand() * 4;
      const greens = rand() > 0.5;
      ctx.fillStyle = greens
        ? `rgba(80,92,45,${0.05 + rand() * 0.12})`
        : `rgba(190,165,100,${0.05 + rand() * 0.12})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // The circular walking track, slightly worn into the grass. A radial
  // alpha ramp feathers the edges instead of leaving a hard ring.
  const trackCanvas = document.createElement('canvas');
  trackCanvas.width = trackCanvas.height = 256;
  (function () {
    const ctx = trackCanvas.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0.00, 'rgba(168,146,99,0)');
    g.addColorStop(0.80, 'rgba(168,146,99,0)');
    g.addColorStop(0.87, 'rgba(168,146,99,0.55)');
    g.addColorStop(0.94, 'rgba(168,146,99,0.55)');
    g.addColorStop(1.00, 'rgba(168,146,99,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  })();
  const track = new THREE.Mesh(
    new THREE.PlaneGeometry(14.7, 14.7),
    new THREE.MeshStandardMaterial({
      map: new THREE.CanvasTexture(trackCanvas), roughness: 1,
      transparent: true, depthWrite: false
    })
  );
  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.008;
  track.receiveShadow = true;
  scene.add(track);

  // ---------------------------------------------------------------- scenery
  function makeAcacia(x, z, scale, seed) {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4c2d, roughness: 1 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x66753a, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x748443, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x596a33, roughness: 1 })
    ];
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.24, 2.5, 7), trunkMat);
    trunk.position.y = 1.25;
    trunk.rotation.z = (seed % 7 - 3) * 0.02;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.35, 6), trunkMat);
      branch.position.set((i - 1) * 0.32, 2.15, (i % 2) * 0.25);
      branch.rotation.z = (i - 1) * -0.65;
      branch.rotation.x = (i % 2) * 0.4;
      g.add(branch);
    }
    const blobs = [
      [-0.72, 2.65, 0.05, 0.95], [0.55, 2.85, 0.2, 1.1], [0.1, 3.15, -0.4, 1.0],
      [0.15, 2.7, 0.65, 0.85], [-0.25, 3.35, 0.1, 0.8]
    ];
    blobs.forEach(function (b, i) {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leafMats[(i + seed) % 3]);
      crown.position.set(b[0], b[1], b[2]);
      crown.scale.set(b[3] * 1.35, b[3] * 0.42, b[3]);
      g.add(crown);
    });
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    g.rotation.y = seed * 1.7;
    g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
  }

  makeAcacia(-9.5, -4.5, 1.25, 1);
  makeAcacia(8.8, -7.0, 1.05, 2);
  makeAcacia(-8.0, 8.0, 0.95, 3);
  makeAcacia(10.5, 5.5, 1.4, 4);
  makeAcacia(-13.0, 1.0, 1.1, 5);
  makeAcacia(3.5, -13.5, 1.2, 6);

  // Dry grass tufts.
  (function () {
    let seed = 99;
    const rand = function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const geo = new THREE.ConeGeometry(0.07, 0.34, 4);
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0x8f8547, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0xa79a55, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x77763c, roughness: 1 })
    ];
    for (let i = 0; i < 220; i++) {
      const a = rand() * Math.PI * 2;
      const r = 2.2 + rand() * 16;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r > 5.2 && r < 7.8) continue; // keep the track clear
      const tuft = new THREE.Mesh(geo, mats[i % 3]);
      tuft.position.set(x, 0.15, z);
      tuft.rotation.y = rand() * Math.PI;
      tuft.rotation.z = (rand() - 0.5) * 0.35;
      tuft.scale.setScalar(0.7 + rand() * 0.9);
      tuft.receiveShadow = true;
      scene.add(tuft);
    }
  })();

  // A few distant clouds.
  (function () {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
    [[-16, 11, -24], [12, 13, -30], [-4, 15, -38]].forEach(function (p, i) {
      const g = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6 + (k % 2) * 0.7, 12, 8), mat);
        puff.position.set(k * 2.0, (k % 3) * 0.5, (k % 2) * 0.8);
        puff.scale.y = 0.55;
        g.add(puff);
      }
      g.position.set(p[0], p[1], p[2]);
      g.scale.setScalar(1 + i * 0.25);
      scene.add(g);
    });
  })();

  // ---------------------------------------------------------------- giraffe
  const giraffe = createGiraffe();
  scene.add(giraffe.root);

  const PATH_RADIUS = 6.5;
  let travel = 1.8; // meters along the track
  const state = {
    playing: true,
    speed: 1,
    follow: true,
    view: 'full'
  };
  let gait = 0;
  let elapsed = 0;

  function placeGiraffe() {
    const a = travel / PATH_RADIUS;
    giraffe.root.position.set(
      PATH_RADIUS * Math.sin(a),
      0,
      PATH_RADIUS * Math.cos(a)
    );
    giraffe.root.rotation.y = a + Math.PI / 2;
  }
  placeGiraffe();

  // ---------------------------------------------------------------- camera rig
  const rig = {
    theta: 0.72, phi: 1.16, radius: 9.5,
    desiredTheta: 0.72, desiredPhi: 1.16, desiredRadius: 9.5,
    target: new THREE.Vector3(0, 2.7, 0),
    lastHeading: null
  };

  function animalHeading() { return giraffe.root.rotation.y; }

  function desiredTarget() {
    const out = new THREE.Vector3();
    if (state.view === 'head') {
      giraffe.headPivot.getWorldPosition(out);
      out.y -= 0.03;
      return out;
    }
    if (!state.follow) return out.set(0, 2.6, 0);
    out.copy(giraffe.root.position);
    out.y += 2.65;
    return out;
  }

  function setView(view) {
    state.view = view;
    const h = animalHeading();
    if (view === 'full') {
      rig.desiredRadius = 9.5; rig.desiredPhi = 1.16; rig.desiredTheta = h + 0.72;
    } else if (view === 'head') {
      rig.desiredRadius = 2.35; rig.desiredPhi = 1.40; rig.desiredTheta = h + 0.62;
    } else if (view === 'side') {
      rig.desiredRadius = 7.2; rig.desiredPhi = 1.32; rig.desiredTheta = h + Math.PI / 2;
    }
    document.querySelectorAll('[data-view]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === view);
    });
  }

  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 9);
    // Keep the chosen view angle relative to the animal as it rounds the track.
    const h = animalHeading();
    if (rig.lastHeading === null) rig.lastHeading = h;
    const dh = h - rig.lastHeading;
    rig.lastHeading = h;
    if (state.follow && !dragging) {
      rig.desiredTheta += dh;
      rig.theta += dh;
    }
    rig.theta += (rig.desiredTheta - rig.theta) * k;
    rig.phi += (rig.desiredPhi - rig.phi) * k;
    rig.radius += (rig.desiredRadius - rig.radius) * k;

    const wanted = desiredTarget();
    rig.target.lerp(wanted, 1 - Math.exp(-dt * 7));

    const sinPhi = Math.sin(rig.phi);
    camera.position.set(
      rig.target.x + rig.radius * sinPhi * Math.sin(rig.theta),
      rig.target.y + rig.radius * Math.cos(rig.phi),
      rig.target.z + rig.radius * sinPhi * Math.cos(rig.theta)
    );
    camera.lookAt(rig.target);
  }

  // Orbit input: drag rotates, wheel zooms, double-click restores full view.
  const dom = renderer.domElement;
  let dragging = false, lastX = 0, lastY = 0;
  dom.addEventListener('pointerdown', function (e) {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    dom.setPointerCapture(e.pointerId);
  });
  dom.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    rig.desiredTheta -= dx * 0.0052;
    rig.desiredPhi = Math.max(0.22, Math.min(1.52, rig.desiredPhi - dy * 0.0042));
  });
  dom.addEventListener('pointerup', function () { dragging = false; });
  dom.addEventListener('pointercancel', function () { dragging = false; });
  dom.addEventListener('dblclick', function () { setView('full'); });
  dom.addEventListener('wheel', function (e) {
    e.preventDefault();
    rig.desiredRadius = Math.max(2.0, Math.min(20, rig.desiredRadius * (1 + e.deltaY * 0.001)));
  }, { passive: false });
  dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ---------------------------------------------------------------- UI
  const playBtn = document.getElementById('play');
  playBtn.addEventListener('click', function () {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? 'Pause' : 'Walk';
    playBtn.classList.toggle('paused', !state.playing);
  });
  const speed = document.getElementById('speed');
  const speedValue = document.getElementById('speedValue');
  speed.addEventListener('input', function () {
    state.speed = parseFloat(speed.value);
    speedValue.textContent = state.speed.toFixed(2) + '×';
  });
  document.getElementById('follow').addEventListener('change', function (e) {
    state.follow = e.target.checked;
    if (!state.follow && state.view === 'head') setView('full');
  });
  document.querySelectorAll('[data-view]').forEach(function (b) {
    b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
  });
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
    if (e.key === '1') setView('full');
    if (e.key === '2') setView('head');
    if (e.key === '3') setView('side');
  });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  const CYCLE_SECONDS = 1.35;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    if (state.playing) {
      const step = dt * state.speed;
      gait = (gait + step / CYCLE_SECONDS) % 1;
      // One stride per cycle per leg; match ground speed to avoid foot skating.
      travel += (giraffe.stride / CYCLE_SECONDS) * step;
      giraffe.update(gait, elapsed, state.speed > 0 ? 1 : 0);
      placeGiraffe();
    } else {
      giraffe.update(gait, elapsed, 0);
    }

    giraffe.root.updateMatrixWorld(true);
    updateCamera(dt);

    const p = giraffe.root.position;
    sun.position.set(p.x + 6, 11, p.z + 4);
    sun.target.position.set(p.x, 0, p.z);
    sun.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  setView('full');
  updateCamera(1);
  animate();
})();