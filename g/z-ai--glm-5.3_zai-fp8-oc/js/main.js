/* main.js — renderer, lights, camera (orbit + auto-follow), circular path,
   UI wiring, main loop. Runs from file:// — no modules, no fetches. */
'use strict';

(function () {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: document.getElementById('scene'),
      antialias: true,
    });
  } catch (e) {
    document.getElementById('err').style.display = 'flex';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9e9f2, 70, 330);

  /* lights */
  const hemi = new THREE.HemisphereLight(0xbfd7ea, 0xc9b285, 0.5);
  scene.add(hemi);
  const sunDir = new THREE.Vector3(0.55, 0.8, 0.25).normalize();
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.near = 10; sc.far = 260; sc.left = -16; sc.right = 16;
  sc.top = 16; sc.bottom = -16;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  /* world & giraffe */
  const world = World.build(scene);
  const coat = Tex.giraffeCoat();
  const giraffe = buildGiraffe(coat);
  scene.add(giraffe.group);
  const walker = Walker.create(giraffe);

  /* hoof-dust on strike */
  const v3 = new THREE.Vector3();
  walker.onStrike = (leg, s) => {
    leg.hoof.getWorldPosition(v3);
    world.puff(v3, s);
  };

  /* camera */
  const cam = new THREE.PerspectiveCamera(50,
    window.innerWidth / window.innerHeight, 0.5, 900);
  const PATH_R = 28;
  let phi = 0;                                  // angle on the walking circle
  const target = new THREE.Vector3(PATH_R, 2.6, 0);
  let az = 0 + Math.PI + 0.45, pol = 1.25, dist = 13;
  let userAzUntil = -1, dragging = false;
  let paused = false, follow = true, speedTarget = 0.55;
  const pins = new Map();                        // active pointers (pinch)

  function easeAngle(cur, tgt, k) {
    let d = ((tgt - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return cur + d * k;
  }

  const canvasEl = renderer.domElement;
  canvasEl.addEventListener('pointerdown', e => {
    pins.set(e.pointerId, [e.clientX, e.clientY]);
    dragging = pins.size === 1;
    canvasEl.setPointerCapture(e.pointerId);
  });
  canvasEl.addEventListener('pointermove', e => {
    if (!pins.has(e.pointerId)) return;
    const prev = pins.get(e.pointerId);
    pins.set(e.pointerId, [e.clientX, e.clientY]);
    if (pins.size === 1) {
      az -= (e.clientX - prev[0]) * 0.0055;
      pol = Math.min(1.45, Math.max(0.12, pol - (e.clientY - prev[1]) * 0.004));
      userAzUntil = clockNow() + 6;
    } else if (pins.size === 2) {
      const arr = [...pins.values()];
      const d = Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]);
      if (canvasEl._pd) dist = Math.min(80, Math.max(6, dist * (canvasEl._pd / d)));
      canvasEl._pd = d;
      userAzUntil = clockNow() + 6;
    }
  });
  const endPin = e => {
    pins.delete(e.pointerId);
    canvasEl._pd = 0;
    dragging = pins.size === 1;
  };
  canvasEl.addEventListener('pointerup', endPin);
  canvasEl.addEventListener('pointercancel', endPin);
  canvasEl.addEventListener('wheel', e => {
    dist = Math.min(80, Math.max(6, dist * Math.exp(e.deltaY * 0.0011)));
    userAzUntil = clockNow() + 6;
    e.preventDefault();
  }, { passive: false });

  /* UI */
  const $ = id => document.getElementById(id);
  $('speed').addEventListener('input', e => {
    speedTarget = e.target.value / 100;
    $('speedVal').textContent = e.target.value + '%';
  });
  $('pauseBtn').addEventListener('click', () => {
    paused = !paused;
    $('pauseBtn').textContent = paused ? 'Resume' : 'Pause';
  });
  $('camBtn').addEventListener('click', () => {
    dist = 13; pol = 1.25; userAzUntil = -1;
  });
  $('follow').addEventListener('change', e => { follow = e.target.checked; });
  $('shadows').addEventListener('change', e => { sun.castShadow = e.target.checked; });
  window.addEventListener('keydown', e => {
    if (e.code === 'Space') {
      e.preventDefault();
      $('pauseBtn').click();
    }
  });
  window.addEventListener('resize', () => {
    cam.aspect = window.innerWidth / window.innerHeight;
    cam.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* main loop */
  const clock = new THREE.Clock();
  const clockNow = () => clock.elapsedTime;
  let t = 0;

  /* adaptive quality: degrade shadows/pixel ratio if the GPU struggles */
  let perfT = 0, perfN = 0, quality = 2;
  function degrade() {
    quality--;
    if (quality === 1) {
      renderer.setPixelRatio(1);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      sun.shadow.mapSize.set(1024, 1024);
    } else {
      sun.castShadow = false;
      document.getElementById('shadows').checked = false;
    }
  }

  /* debug hook for headless verification (harmless in normal use) */
  window.__DBG = { giraffe, walker, cam, scene, world, getState: () => ({ t, phi, az, pol, dist, paused }) };

  function frame() {
    requestAnimationFrame(frame);
    const dtRaw = clock.getDelta();
    const dt = Math.min(dtRaw, 0.05);
    const gdt = paused ? 0 : dt;
    t += gdt;

    /* fps watchdog (checked once per ~2 s of wall time) */
    perfT += dtRaw; perfN++;
    if (perfT > 2) {
      const fps = perfN / perfT;
      if (fps < 28 && quality > 0) degrade();
      perfN = perfT = 0;
    }

    /* advance along the circular path: v = stride * frequency */
    const v = walker.freq * walker.strideLen * walker.walkBlend;
    phi += (gdt * v) / PATH_R;
    giraffe.group.position.set(Math.cos(phi) * PATH_R, 0, Math.sin(phi) * PATH_R);
    giraffe.group.rotation.y = Math.atan2(-Math.sin(phi), Math.cos(phi));

    walker.update(gdt, t, paused ? 0 : speedTarget, cam.position);
    world.update(dt, t);

    /* sun follows the giraffe so shadow resolution stays high */
    const gp = giraffe.group.position;
    sun.position.copy(gp).addScaledVector(sunDir, 90);
    sun.target.position.copy(gp);

    /* camera: smooth-follow target; drift behind the giraffe when idle */
    target.lerp(new THREE.Vector3(gp.x, 2.6, gp.z), 1 - Math.exp(-3.2 * dt));
    if (follow && clockNow() > userAzUntil && !dragging) {
      az = easeAngle(az, giraffe.group.rotation.y + Math.PI + 0.45, 1 - Math.exp(-0.9 * dt));
    }
    cam.position.set(
      target.x + Math.sin(pol) * Math.sin(az) * dist,
      target.y + Math.cos(pol) * dist,
      target.z + Math.sin(pol) * Math.cos(az) * dist);
    cam.lookAt(target);

    renderer.render(scene, cam);
  }
  frame();
})();
