// main.js — renderer, orbit camera, UI and the animation loop.
(function () {
  'use strict';
  const V3 = THREE.Vector3;
  const q = new URLSearchParams(location.search);
  const num = (k, d) => (q.has(k) && q.get(k) !== '' ? parseFloat(q.get(k)) : d);

  const canvas = document.getElementById('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    document.getElementById('nogl').style.display = 'flex';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(num('fov', 30), 1, 0.1, 6000);
  const world = createWorld(scene);
  const giraffe = new Giraffe();
  scene.add(giraffe.mesh);

  if (q.get('ui') === '0') document.getElementById('ui').style.display = 'none';

  // ---------------------------------------------------------------- dust kicked up at each footfall
  const dust = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const N = 32, parts = [];
    for (let i = 0; i < N; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xdcc7a0, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false;
      scene.add(sp);
      parts.push({ sp, age: 1, life: 1, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: 0.6 });
    }
    let next = 0;
    return {
      emit(x, z) {
        for (let k = 0; k < 8; k++) {
          const p = parts[next]; next = (next + 1) % N;
          const a = Math.random() * Math.PI * 2, r = Math.random() * 0.07;
          p.sp.position.set(x + Math.cos(a) * r, 0.05 + Math.random() * 0.03, z + Math.sin(a) * r);
          p.vx = Math.cos(a) * 0.25; p.vz = Math.sin(a) * 0.25; p.vy = 0.12 + Math.random() * 0.22;
          p.age = 0; p.life = 1.0 + Math.random() * 0.9; p.s0 = 0.14 + Math.random() * 0.10; p.s1 = 0.60 + Math.random() * 0.55;
          p.sp.visible = true;
        }
      },
      update(dt, groundSpeed) {
        for (const p of parts) {
          if (!p.sp.visible) continue;
          p.age += dt;
          const t = p.age / p.life;
          if (t >= 1) { p.sp.visible = false; continue; }
          const drag = Math.exp(-2.2 * dt);
          p.vx *= drag; p.vz *= drag; p.vy *= drag;
          p.sp.position.x += (p.vx - groundSpeed) * dt;      // the ground (and settled dust) slides backwards
          p.sp.position.y += p.vy * dt; p.sp.position.z += p.vz * dt;
          p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(t));
          p.sp.material.opacity = 0.36 * (1 - t) * (1 - t) * Math.min(1, t * 12);
        }
      },
    };
  })();
  giraffe.onFootfall = (leg, x, z) => dust.emit(x, z);

  // ---------------------------------------------------------------- orbit camera
  const PRESETS = {
    '34': { az: 0.66, el: 0.09, dist: 12.5 },
    side: { az: 0.0, el: 0.03, dist: 13.0 },
    front: { az: 1.42, el: 0.06, dist: 13.5 },
    rear: { az: 2.45, el: 0.12, dist: 13.0 },
    top: { az: 0.3, el: 1.25, dist: 15.0 },
  };
  const orbit = {
    az: num('az', PRESETS['34'].az), el: num('el', PRESETS['34'].el), dist: num('dist', PRESETS['34'].dist),
    target: new V3(num('tx', 0.5), num('ty', 2.3), 0), vaz: 0, vel: 0, auto: !q.has('t') && !q.has('az'), user: false,
  };
  const goal = { az: orbit.az, el: orbit.el, dist: orbit.dist };
  const clampEl = (e) => Math.max(-0.03, Math.min(1.5, e));
  const pointers = new Map();
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.user = true; orbit.auto = false; orbit.vaz = orbit.vel = 0;
    document.getElementById('auto').checked = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 1) {
      goal.az -= dx * 0.0055;
      goal.el = clampEl(goal.el + dy * 0.0045);
      orbit.vaz = -dx * 0.0055; orbit.vel = dy * 0.0045;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) goal.dist = Math.max(3.5, Math.min(60, goal.dist * pinch / d));
      pinch = d;
    }
  });
  const release = (e) => { pointers.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    goal.dist = Math.max(3.5, Math.min(60, goal.dist * Math.exp(e.deltaY * 0.0012)));
    orbit.auto = false; document.getElementById('auto').checked = false;
  }, { passive: false });

  // ---------------------------------------------------------------- UI
  const $ = (id) => document.getElementById(id);
  let timeScale = 1, paused = false;
  $('speed').addEventListener('input', (e) => { timeScale = parseFloat(e.target.value); $('speedv').textContent = timeScale.toFixed(2) + '×'; });
  $('pause').addEventListener('click', () => { paused = !paused; $('pause').textContent = paused ? 'Resume' : 'Pause'; });
  $('auto').addEventListener('change', (e) => { orbit.auto = e.target.checked; });
  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => {
    const p = PRESETS[b.dataset.cam];
    // take the short way round
    const turns = Math.round((orbit.az - p.az) / (Math.PI * 2));
    goal.az = p.az + turns * Math.PI * 2; goal.el = p.el; goal.dist = p.dist;
    orbit.auto = false; $('auto').checked = false;
  }));

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------- loop
  // Faster walking = longer strides and quicker cadence (as in real animals), not just a faster playback.
  const frozen = q.has('t');
  const strideFor = (ts) => Math.max(1.6, Math.min(2.7, 2.5 * Math.pow(ts, 0.4)));
  const baseSpeed = giraffe.params.speed;
  let simTime = num('t', 0), phase = simTime / giraffe.params.period, dist = simTime * baseSpeed;
  let last = performance.now(), frames = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!frozen) {
      giraffe.setGait(strideFor(timeScale));
      if (!paused) {
        simTime += dt * timeScale;
        phase += dt * timeScale / giraffe.params.period;
        dist += dt * timeScale * baseSpeed;
      }
    }
    giraffe.update(phase * giraffe.params.period);
    world.update(dist, simTime);
    dust.update(frozen || paused ? 0 : dt * timeScale, timeScale * baseSpeed);

    if (orbit.auto) goal.az += dt * 0.07;
    else if (pointers.size === 0) {            // inertia after a drag
      goal.az += orbit.vaz; goal.el = clampEl(goal.el + orbit.vel);
      orbit.vaz *= Math.pow(0.04, dt); orbit.vel *= Math.pow(0.04, dt);
    }
    const k = 1 - Math.pow(0.0015, dt);
    orbit.az += (goal.az - orbit.az) * k;
    orbit.el += (goal.el - orbit.el) * k;
    orbit.dist += (goal.dist - orbit.dist) * k;
    // keep the whole animal in view on narrow (portrait) screens
    const fit = camera.aspect < 1.2 ? 1 + (1.2 - camera.aspect) * 0.9 : 1;
    const d = orbit.dist * fit;
    const ce = Math.cos(orbit.el), se = Math.sin(orbit.el);
    camera.position.set(orbit.target.x + d * ce * Math.sin(orbit.az), Math.max(0.15, orbit.target.y + d * se), orbit.target.z + d * ce * Math.cos(orbit.az));
    camera.lookAt(orbit.target);

    renderer.render(scene, camera);
    if (++frames === 2) window.__ready = true;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
