// Renderer, camera orbit, main loop.
(function () {
  'use strict';
  const G = window.G;
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const EXPOSURE = 0.82;
  renderer.toneMappingExposure = EXPOSURE;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 2500);

  camera.layers.enable(1);
  const env = G.buildEnvironment(scene, renderer);
  if (G.buildVegetation) G.buildVegetation(scene, env);
  const show = G.buildShow ? G.buildShow(scene, env) : null;

  // ------------------------------------------------------------ orbit camera (mouse / touch)
  const orbit = {
    target: new THREE.Vector3(-2.0, 1.5, -6.6),
    az: 0.42, pol: 1.45, dist: 14.5,           // current
    taz: 0.42, tpol: 1.45, tdist: 14.5,        // goal (damped)
  };
  if (params.get('cam')) {
    const c = params.get('cam').split(',').map(Number);
    orbit.az = orbit.taz = c[0]; orbit.pol = orbit.tpol = c[1]; orbit.dist = orbit.tdist = c[2];
    if (c.length >= 6) orbit.target.set(c[3], c[4], c[5]);
  }
  const ptrs = new Map();
  let pinch = 0;
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); el.setPointerCapture(e.pointerId); });
  const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) {
      if (p.b === 2 || e.shiftKey) { // pan
        const s = orbit.dist * 0.0012;
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
        orbit.target.addScaledVector(right, -dx * s);
        orbit.target.y = G.clamp(orbit.target.y + dy * s, 0.3, 6);
        orbit.target.x = G.clamp(orbit.target.x, -25, 25); orbit.target.z = G.clamp(orbit.target.z, -25, 25);
      } else {
        orbit.taz -= dx * 0.0052;
        orbit.tpol = G.clamp(orbit.tpol - dy * 0.0042, 0.25, 1.62);
      }
    } else if (ptrs.size === 2) {
      const a = [...ptrs.values()];
      const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
      if (pinch > 0) orbit.tdist = G.clamp(orbit.tdist * (pinch / d), 4, 60);
      pinch = d;
    }
  });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.tdist = G.clamp(orbit.tdist * Math.exp(e.deltaY * 0.0011), 4, 60);
  }, { passive: false });

  function placeCamera(dt) {
    const k = 1 - Math.exp(-dt * 9);
    orbit.az += (orbit.taz - orbit.az) * k;
    orbit.pol += (orbit.tpol - orbit.pol) * k;
    orbit.dist += (orbit.tdist - orbit.dist) * k;
    const sp = Math.sin(orbit.pol), cp = Math.cos(orbit.pol);
    camera.position.set(
      orbit.target.x + orbit.dist * sp * Math.sin(orbit.az),
      orbit.target.y + orbit.dist * cp,
      orbit.target.z + orbit.dist * sp * Math.cos(orbit.az));
    // never dip below the ground / water
    const gy = Math.max(G.heightAt(camera.position.x, camera.position.z), 0) + 0.35;
    if (camera.position.y < gy) camera.position.y = gy;
    camera.lookAt(orbit.target);
  }

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // ------------------------------------------------------------ loop
  const fixedT = params.has('t') ? parseFloat(params.get('t')) : null;
  let last = performance.now();
  const startMs = last - 400; // wall-clock driven: the loop always lasts exactly G.LOOP seconds
  function frame(now) {
    const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
    last = now;
    const clock = Math.max(now - startMs, 0) / 1000;
    const t = fixedT !== null ? fixedT : clock % G.LOOP;
    if (show) show.update(t, dt);
    env.waterMat.uniforms.uTime.value = t;
    env.skyMat.uniforms.uTime.value = clock;
    if (G.vegTime) G.vegTime.value = clock;
    // soft cut at the loop seam
    let fade = 1;
    if (fixedT === null) fade = Math.min(G.sstep(0, 0.35, t), G.sstep(G.LOOP, G.LOOP - 0.35, t));
    renderer.toneMappingExposure = EXPOSURE * fade;
    if (params.get('follow') && show) { // dev aid: keep an animal centred
      const M = params.get('follow') === 'calf' ? show.calf : show.mom;
      const fy = params.has('fy') ? parseFloat(params.get('fy')) : null;
      if (fy !== null) orbit.target.copy(M.headPos).y += fy;
      else orbit.target.set(M.trunkPos.x, M.trunkPos.y * (parseFloat(params.get('fh')) || 0.8), M.trunkPos.z);
    }
    placeCamera(dt);
    renderer.shadowMap.needsUpdate = true;
    env.renderReflection(camera);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  G.debug = { renderer, scene, camera, env, show, orbit };
  if (params.has('check') && show) console.log('CHECK ' + JSON.stringify(show.check()));
  requestAnimationFrame(frame);
})();
