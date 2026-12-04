/* Scene setup, lighting, treadmill scroll, UI wiring, render loop. */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    if (!renderer.getContext()) throw new Error('no context');
  } catch (e) {
    var err = document.getElementById('err');
    err.style.display = 'block';
    err.textContent = 'WebGL could not start in this browser: ' + e.message;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  app.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe2d7bd, 30, 135);

  var camera = new THREE.PerspectiveCamera(50,
    window.innerWidth / window.innerHeight, 0.1, 600);
  camera.position.set(6.2, 3.4, 7.6);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xb09468, 0.55));

  var sun = new THREE.DirectionalLight(0xfff0d8, 1.55);
  sun.position.set(14, 18, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  var sc = sun.shadow.camera;
  sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11;
  sc.near = 2; sc.far = 60;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  var fill = new THREE.DirectionalLight(0x9fb6d8, 0.28);
  fill.position.set(-10, 6, -8);
  scene.add(fill);

  /* debug hooks: ?noshadow=1 / ?notex=1 */
  var qsDebug = new URLSearchParams(location.search);
  if (qsDebug.has('noshadow')) sun.castShadow = false;

  /* ---------- sky ---------- */
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 20),
    new THREE.MeshBasicMaterial({ map: GTex.sky(), side: THREE.BackSide,
      fog: false, depthWrite: false })
  );
  scene.add(sky);

  /* ---------- ground ---------- */
  var GROUND_SIZE = 400, GROUND_REPEAT = 24;
  var groundTex = GTex.ground();
  groundTex.repeat.set(GROUND_REPEAT, GROUND_REPEAT);
  groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  var ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0 })
  );
  if (qsDebug.has('notex')) ground.material = new THREE.MeshStandardMaterial({
    color: 0xa99a5e, roughness: 1, metalness: 0
  });
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ---------- content ---------- */
  var env = GEnv.build(scene);

  var giraffe = Giraffe.build({ maxAniso: renderer.capabilities.getMaxAnisotropy() });
  giraffe.group.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  scene.add(giraffe.group);

  var controls = new GControls(camera, renderer.domElement,
    new THREE.Vector3(0, 2.3, 0));

  /* ---------- UI ---------- */
  var state = { speed: 1.15, paused: false, phase: 0, walk: 0 };
  var STRIDE = 2.2;                       // metres per full gait cycle
  var TILE = GROUND_SIZE / GROUND_REPEAT; // world metres per ground-tile

  /* optional query params for testing/views: ?az=&el=&r=&ph=&spd= */
  (function () {
    var qs = new URLSearchParams(location.search);
    if (qs.has('spd')) {
      state.speed = parseFloat(qs.get('spd'));
      document.getElementById('speed').value = String(state.speed);
      document.getElementById('speedVal').textContent =
        state.speed.toFixed(2) + ' m/s';
    }
    if (qs.has('ph')) state.phase = parseFloat(qs.get('ph'));
    if (qs.has('az')) { controls.theta = controls.tTheta = parseFloat(qs.get('az')); }
    if (qs.has('el')) { controls.phi = controls.tPhi = parseFloat(qs.get('el')); }
    if (qs.has('r')) { controls.radius = controls.tRadius = parseFloat(qs.get('r')); }
    if (qs.has('az') || qs.has('el') || qs.has('r')) {
      controls.userInteracted = true;   // pinned test views: no auto-rotate
    }
  })();

  var speedInput = document.getElementById('speed');
  var speedVal = document.getElementById('speedVal');
  var pauseBtn = document.getElementById('pause');
  var dots = {
    FR: document.getElementById('dot-FR'),
    HR: document.getElementById('dot-HR'),
    FL: document.getElementById('dot-FL'),
    HL: document.getElementById('dot-HL')
  };

  speedInput.addEventListener('input', function () {
    state.speed = parseFloat(speedInput.value);
    speedVal.textContent = state.speed.toFixed(2) + ' m/s';
  });
  function togglePause() {
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? '▶' : '⏸';
  }
  pauseBtn.addEventListener('click', togglePause);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
  });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ---------- loop ---------- */
  var clock = new THREE.Clock();
  var legNames = ['FR', 'HR', 'FL', 'HL'];

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    var time = clock.elapsedTime;

    if (!state.paused) {
      state.phase += (state.speed * dt) / STRIDE;
      if (state.phase > 1e6) state.phase %= 1;
      var walking = state.speed > 0.05 ? 1 : 0;
      state.walk += (walking - state.walk) * Math.min(1, dt * 3);

      var stances = giraffe.update(state.phase, time, state.walk, dt);

      // treadmill: scroll ground texture and scenery backwards
      groundTex.offset.x += (state.speed * dt) / TILE;
      if (groundTex.offset.x > 1) groundTex.offset.x -= 1; // keep floats small
      env.scroll(state.speed * dt);

      for (var i = 0; i < 4; i++) {
        dots[legNames[i]].classList.toggle('on', !!stances[i]);
      }
    }

    camera.position.copy(controls.update(dt, true));
    camera.lookAt(controls.target);
    renderer.render(scene, camera);
  }
  animate();
})();