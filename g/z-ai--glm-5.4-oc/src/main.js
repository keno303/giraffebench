// main.js — app: renderer, staged build, simulation loop, path, adaptive quality, URL params, window.__app
window.G = window.G || {};
(function (G) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search);
  var app = window.__app = { ready: false, simTime: 0, speed: 1, paused: false, stand: 0, frame: 0, errors: [] };
  window.addEventListener('error', function (e) { app.errors.push(String(e.message)); });
  var canvas = $('view'), renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { $('err').classList.add('show'); $('loader').style.display = 'none'; return; }
  if (!renderer.capabilities.isWebGL2) app.warnings = ['WebGL2 not available, falling back to WebGL1'];
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  G.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1500);
  var PATH_R = 30, PATH_C = new THREE.Vector3(0, 0, -PATH_R), pathS = 0;

  // shadow map size by device class (tier 0 = desktop, 1 = laptop, 2 = phone)
  var mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || Math.min(screen.width, screen.height) < 700;
  var maxTex = renderer.capabilities.maxTextureSize;
  var shadowSize = mobile ? 2048 : (maxTex >= 8192 ? 4096 : 2048);
  var dprMax = Math.min(window.devicePixelRatio || 1, 2), dpr = dprMax, dprMin = 0.6;

  function setDPR(d) { dpr = G.clamp(d, dprMin, dprMax); renderer.setPixelRatio(dpr); }
  function resize() { var w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = (w / h < 0.8) ? 46 : 38; camera.updateProjectionMatrix(); if (app.controls) app.controls.aspectScale = (w / h < 0.8) ? 1.55 : 1; }
  window.addEventListener('resize', resize);
  setDPR(dpr); resize();

  // ---- staged build with progress
  function step(msg, p) { $('loadmsg').textContent = msg; $('loadbar').style.width = Math.round(p * 100) + '%'; return G.nextFrame(); }
  var giraffe, env, rig, grid, ruler, blinkT = 2, ui;
  function labelSprite(text) {
    var cv = G.makeCanvas(256, 64), c = cv.getContext('2d');
    c.fillStyle = 'rgba(30,25,18,0.75)'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#f3ede2'; c.font = 'bold 36px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 128, 34);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: G.tex(cv, { srgb: true, clamp: true }), transparent: true, depthWrite: false })); s.scale.set(0.7, 0.175, 1); return s;
  }
  async function build() {
    await step('Planting the savanna…', 0.05);
    env = new G.Environment(scene, renderer, { pathR: PATH_R, seed: 11 });
    env.sun.shadow.mapSize.set(shadowSize, shadowSize);
    await step('Painting the hide…', 0.25);
    var body = G.tex(G.makeSkinCanvas(2048, 14, { seed: 3, hue: [22, 30], sat: [0.58, 0.72], lit: [0.30, 0.40], lineFrac: 0.16, warp: 70 }), { srgb: true });
    await step('…and the legs and face', 0.55);
    var fine = G.tex(G.makeSkinCanvas(1024, 18, { seed: 8, hue: [20, 27], sat: [0.55, 0.70], lit: [0.21, 0.31], lineFrac: 0.11, warp: 34, cream: [0.90, 0.85, 0.72] }), { srgb: true });
    var fur = G.tex(G.makeFurBumpCanvas(512, 12), { repeat: [10, 10] });
    await step('Assembling 2,300 kg of giraffe…', 0.75);
    rig = new G.Rig();
    // hoof-strike dust: a small pool of soft sprites
    var dustTex = G.tex(G.makeCloudCanvas(128, 33), { srgb: true, clamp: true }), dust = [];
    for (var di = 0; di < 24; di++) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color: 0xb9a070, transparent: true, opacity: 0, depthWrite: false })); sp.visible = false; sp.userData.life = 0; scene.add(sp); dust.push(sp); }
    var dustNext = 0;
    rig.onFootfall = function (leg, pos) {
      if (app.speed * (1 - app.stand) < 0.6) return;
      for (var k = 0; k < 3; k++) { var s = dust[dustNext]; dustNext = (dustNext + 1) % dust.length; s.visible = true; s.userData.life = 0.75; s.userData.seed = Math.random() * 6.28;
        s.position.set(pos.x + (Math.random() - 0.5) * 0.3, 0.12 + Math.random() * 0.1, pos.z + (Math.random() - 0.5) * 0.3); s.scale.set(0.3, 0.2, 1); }
    };
    app.dust = dust;
    giraffe = G.buildGiraffe(rig, { body: body, fine: fine, fur: fur });
    scene.add(giraffe.mesh);
    // grid + ruler
    grid = new THREE.GridHelper(200, 200, 0x1a1a1a, 0x1a1a1a); grid.material.transparent = true; grid.material.opacity = 0.18; grid.position.set(0, 0.01, -PATH_R); grid.visible = q.get('grid') === '1'; scene.add(grid);
    ruler = new THREE.Group();
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 5.0, 8), new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.6 })); pole.position.y = 2.5; ruler.add(pole);
    for (var m = 1; m <= 5; m++) { var tick = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0xe2a24a })); tick.position.set(0.25, m, 0); ruler.add(tick); var l = labelSprite(m === 5 ? '≈ 4.9 m  ossicones' : m + ' m'); l.position.set(0.62, m + 0.1, 0); ruler.add(l); }
    var hmark = labelSprite('3.1 m  withers'); hmark.position.set(0.62, 3.2, 0); ruler.add(hmark);
    ruler.visible = q.get('ruler') === '1'; if (ruler.visible) $('ruler').checked = true; scene.add(ruler);
    // camera rig, UI, params
    app.controls = new G.CameraRig(camera, canvas);
    app.controls.onFocus = function (x, y) { app.focus(x, y); };
    if (q.get('tour') === '0') { app.controls.autoTour = false; $('tour').checked = false; }
    if (q.get('follow') === '0') { app.controls.follow = false; $('follow').checked = false; }
    ui = new G.UI(app);
    app.speed = parseFloat(q.get('speed')) || 1; if (q.get('speed')) ui.setSpeed(app.speed);
    if (q.get('sun')) { var su = parseFloat(q.get('sun')); env.setSun(su); ui.setSun(su); }
    if (q.get('pause') === '1') { app.paused = true; $('pause').checked = true; }
    if (q.get('ui') === '0') document.body.classList.add('hidden-ui');
    if (q.has('cam')) { app.setCam(q.get('cam')); ui.mark(q.get('cam')); } else ui.mark('portrait');
    if (q.get('still') !== '1') $('hint').style.opacity = '0';
    // first frame(s) before revealing
    for (var i = 0; i < 3; i++) sim(1 / 30);
    renderer.render(scene, camera);
    $('loader').style.opacity = '0'; setTimeout(function () { $('loader').style.display = 'none'; }, 900);
    if (q.has('t')) advance(parseFloat(q.get('t')) || 0);
    app.ready = true;
  }

  // ---- simulation
  var tmpV = new THREE.Vector3();
  function sim(dt) {
    var target = app.paused ? 1 : 0; app.stand += (target - app.stand) * G.damp(2.5, dt); if (Math.abs(app.stand - target) < 0.002) app.stand = target;
    var v = app.speed * (1 - app.stand);
    pathS += v * dt; app.simTime += dt;
    var psi = pathS / PATH_R;
    giraffe.mesh.position.set(PATH_C.x + PATH_R * Math.sin(psi), 0, PATH_C.z + PATH_R * Math.cos(psi));
    giraffe.mesh.rotation.y = psi;
    rig.update(app.simTime, dt, { speed: v, stand: app.stand });
    // blink
    blinkT -= dt; if (blinkT < 0) blinkT = 2.5 + Math.random() * 4;
    var bk = blinkT < 0.14 ? Math.sin(Math.PI * blinkT / 0.14) : 0;
    giraffe.lids.forEach(function (l) { l.scale.y = 0.45 + 0.8 * bk; });
    if (app.dust) app.dust.forEach(function (s) { if (!s.visible) return; s.userData.life -= dt; if (s.userData.life <= 0) { s.visible = false; return; } var f = 1 - s.userData.life / 0.75; s.position.y += dt * 0.35; s.scale.set(0.3 + f * 0.9, 0.2 + f * 0.5, 1); s.material.opacity = 0.32 * (1 - f) * Math.min(1, f * 6); });
    // ruler follows beside the giraffe (its left side)
    var ch = Math.cos(psi), sh = Math.sin(psi); var gx = giraffe.mesh.position.x + 2.6 * sh, gz = giraffe.mesh.position.z + 2.6 * ch;
    ruler.position.set(gx, 0, gz);
    env.update(giraffe.mesh.position, dt);
    app.controls.update(dt, giraffe.mesh.position, psi);
  }
  function advance(sec) { var n = Math.ceil(sec * 30); for (var i = 0; i < n; i++) sim(1 / 30); }
  function render() { renderer.render(scene, camera); app.frame++; }

  app.setSpeed = function (v) { app.speed = G.clamp(v, 0, 2.2); $('fact-stride').textContent = (1.4 * Math.sqrt(Math.max(app.speed, 0.01))).toFixed(1) + ' m'; };
  app.setSun = function (u) { env.setSun(u); };
  app.setCam = function (name) { app.controls.preset(name); };
  app.advance = advance; app.step = function (n) { for (var i = 0; i < (n || 1); i++) render(); };
  app.project = function (name) { var b = rig && rig.rest[name]; if (!b) return null; tmpV.copy(b).applyMatrix4(giraffe.mesh.matrixWorld).project(camera); return { x: (tmpV.x + 1) / 2 * window.innerWidth, y: (1 - tmpV.y) / 2 * window.innerHeight }; };
  app.focus = function (x, y) {
    var rc = new THREE.Raycaster(), v = new THREE.Vector2(x / window.innerWidth * 2 - 1, -(y / window.innerHeight) * 2 + 1); rc.setFromCamera(v, camera);
    var hit = rc.intersectObject(giraffe.mesh, false)[0]; if (!hit) return;
    var p = giraffe.mesh.worldToLocal(hit.point.clone()), c = Math.cos(giraffe.mesh.rotation.y), s = Math.sin(giraffe.mesh.rotation.y);
    var lx = p.x * c - p.z * s, lz = p.x * s + p.z * c; app.controls.localTarget.set(lx, p.y, lz);
  };
  app.stats = function () { var r = renderer.info.render, m = renderer.info.memory; return { fps: fps, calls: r.calls, triangles: r.triangles, programs: renderer.info.programs.length, geometries: m.geometries, textures: m.textures, dpr: dpr, shadow: shadowSize, simTime: app.simTime, errors: app.errors.slice() }; };
  app.state = function () { var p = giraffe.mesh.position; return { pos: [p.x, p.y, p.z], yaw: giraffe.mesh.rotation.y, speed: app.speed * (1 - app.stand), stand: app.stand, cam: [camera.position.x, camera.position.y, camera.position.z], target: app.controls.tTarget.toArray() }; };
  app.scene = scene; app.camera = camera; app.renderer = renderer; Object.defineProperty(app, 'giraffe', { get: function () { return giraffe && giraffe.mesh; } });

  // ---- loop with adaptive resolution
  var last = performance.now(), ema = 16, fps = 60, acc = 0, frames = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    var dt = Math.min((now - last) / 1000, 0.05); last = now; if (dt <= 0) dt = 0.001;
    sim(dt); render();
    var ft = (performance.now() - now); ema = ema * 0.9 + ft * 0.1; frames++; acc += dt; fps = frames / Math.max(acc, 0.001);
    if (acc > 0.5) { if (ui) ui.hud(fps, renderer.info.render.calls, renderer.info.render.triangles, 'DPR ' + dpr.toFixed(2) + ' · shadows ' + shadowSize + (mobile ? ' · mobile tier' : ' · desktop tier')); frames = 0; acc = 0; }
    if (ema > 40 && dpr > dprMin) { setDPR(dpr - 0.1); resize(); ema = 16; }
    else if (ema < 18 && dpr < dprMax) { setDPR(dpr + 0.1); resize(); ema = 30; }
  }
  build().then(function () { requestAnimationFrame(loop); }).catch(function (e) { app.errors.push(String(e && e.stack || e)); $('loadmsg').textContent = 'Error: ' + e.message; console.error(e); });
})(window.G);
