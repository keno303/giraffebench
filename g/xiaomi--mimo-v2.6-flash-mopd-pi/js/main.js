/* main.js – renderer, camera rig, input, HUD and the frame loop. */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util;

  var state = {
    speed: 1.4, targetSpeed: 1.4, paused: false, mode: 0,
    zoom: 1, azimuth: 0.9, polar: 1.15, radius: 11,
    showHelp: true, showMarkers: false, s: 0, fps: 0
  };
  GIR.state = state;

  var MODE_NAMES = ['follow', 'side', 'head', 'orbit'];

  function boot() {
    var canvas = document.getElementById('c');
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd6e3ec);

    var camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 900);
    camera.position.set(10, 4, 12);

    var world = GIR.buildWorld(scene);
    var model = GIR.buildGiraffe();
    scene.add(model.root);
    var path = GIR.makePath(16, 0.0);
    var gait = new GIR.Gait(model, path, { stride: 1.5, duty: 0.63, lift: 0.30 });

    /* foot markers (debug view) */
    var markers = [];
    for (var i = 0; i < 4; i++) {
      var mk = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff3020 }));
      mk.visible = false;
      scene.add(mk);
      markers.push(mk);
    }

    /* ---------------- HUD ---------------- */
    var el = function (id) { return document.getElementById(id); };
    var hud = {
      fps: el('fps'), spd: el('spd'), mode: el('mode'), phase: el('phase'),
      title: el('title'), help: el('help'), stats: el('stats')
    };
    function setMode(m) {
      state.mode = ((m % 4) + 4) % 4;
      if (hud.mode) hud.mode.textContent = MODE_NAMES[state.mode];
    }
    setMode(0);

    /* ---------------- input ---------------- */
    var dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      if (state.mode !== 3) {
        // seed the orbit angles from the current view so the jump is small
        state.azimuth = Math.atan2(camera.position.x - target.x, camera.position.z - target.z);
        setMode(3);
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      state.azimuth -= dx * 0.006;
      state.polar = U.clamp(state.polar - dy * 0.005, 0.25, 1.52);
    });
    function endDrag(e) { dragging = false; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      state.zoom = U.clamp(state.zoom * (1 + (e.deltaY > 0 ? 0.09 : -0.09)), 0.35, 3);
    }, { passive: false });

    window.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k === ' ') { state.paused = !state.paused; e.preventDefault(); }
      else if (k === '1') setMode(0);
      else if (k === '2') setMode(1);
      else if (k === '3') setMode(2);
      else if (k === '4') setMode(3);
      else if (k === 'ArrowUp') { state.targetSpeed = U.clamp(state.targetSpeed + 0.2, 0.2, 3.2); e.preventDefault(); }
      else if (k === 'ArrowDown') { state.targetSpeed = U.clamp(state.targetSpeed - 0.2, 0.2, 3.2); e.preventDefault(); }
      else if (k === 'r' || k === 'R') { state.s = 0; state.speed = state.targetSpeed = 1.4; }
      else if (k === 'h' || k === 'H') { state.showHelp = !state.showHelp; hud.help.style.display = state.showHelp ? '' : 'none'; }
      else if (k === 'g' || k === 'G') {
        state.showMarkers = !state.showMarkers;
        for (var i = 0; i < markers.length; i++) markers[i].visible = state.showMarkers;
      }
    });

    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    });

    /* ---------------- camera rig ---------------- */
    var target = new THREE.Vector3(0, 2.6, 0);
    var desired = new THREE.Vector3();
    var lookAt = new THREE.Vector3();
    var headPos = new THREE.Vector3();
    var bodyPos = new THREE.Vector3();

    function updateCamera(dt) {
      model.head.getWorldPosition(headPos);
      model.body.getWorldPosition(bodyPos);
      var yaw = model.root.rotation.y;
      var c = Math.cos(yaw), sn = Math.sin(yaw);
      function rot(x, z) { return [x * c + z * sn, -x * sn + z * c]; }

      if (state.mode === 0) {                       // three-quarter follow
        var o = rot(-7.6 * state.zoom, 5.2 * state.zoom);
        desired.set(bodyPos.x + o[0], bodyPos.y + 3.4 * state.zoom + 1.4, bodyPos.z + o[1]);
        lookAt.set(headPos.x * 0.35 + bodyPos.x * 0.65, 3.1, headPos.z * 0.35 + bodyPos.z * 0.65);
      } else if (state.mode === 1) {                // side profile, tracking
        var o1 = rot(0.4, 9.5 * state.zoom);
        desired.set(bodyPos.x + o1[0], 3.1 + state.zoom * 0.6, bodyPos.z + o1[1]);
        lookAt.set(bodyPos.x, 2.9, bodyPos.z);
      } else if (state.mode === 2) {                // head close-up
        var o2 = rot(-1.9 * state.zoom, 1.9 * state.zoom);
        desired.set(headPos.x + o2[0], headPos.y + 0.35, headPos.z + o2[1]);
        lookAt.copy(headPos).add(new THREE.Vector3(0.2, -0.05, 0));
      } else {                                      // free orbit
        var r = state.radius * state.zoom;
        desired.set(
          bodyPos.x + r * Math.sin(state.polar) * Math.sin(state.azimuth),
          bodyPos.y + 2.4 + r * Math.cos(state.polar),
          bodyPos.z + r * Math.sin(state.polar) * Math.cos(state.azimuth)
        );
        lookAt.set(bodyPos.x, 2.7, bodyPos.z);
      }

      var k = state.mode === 3 ? 9 : 4.5;
      var f = 1 - Math.exp(-k * Math.max(dt, 1e-4));
      camera.position.lerp(desired, f);
      target.lerp(lookAt, f);
      camera.lookAt(target);
    }

    /* ---------------- loop ---------------- */
    var clock = new THREE.Clock();
    var acc = 0, frames = 0, fpsTimer = 0;
    var minFootY = 99, maxFootY = -99, errCount = 0;
    var diag = {
      ready: false, fps: 0, minFootY: 0, maxFootY: 0, bodyY: 0, headY: 0,
      stride: gait.stride, speed: state.speed, errors: 0, mode: MODE_NAMES[0]
    };
    GIR.diag = diag;
    window.__giraffe = diag;

    window.addEventListener('error', function () { errCount++; diag.errors = errCount; });

    function frame() {
      requestAnimationFrame(frame);
      var dt = Math.min(clock.getDelta(), 0.05);

      if (!state.paused) {
        state.speed = U.damp(state.speed, state.targetSpeed, 3, dt);
        state.s += state.speed * dt;
        try {
          gait.update(dt, state.s, state.speed);
        } catch (err) {
          errCount++; diag.errors = errCount;
          if (errCount < 3) console.error(err);
        }
      }

      // diagnostics: are the hooves actually on the ground?
      minFootY = 99; maxFootY = -99;
      for (var i = 0; i < 4; i++) {
        var fw = gait.footWorld[i];
        if (fw.y < minFootY) minFootY = fw.y;
        if (fw.y > maxFootY) maxFootY = fw.y;
        if (state.showMarkers) markers[i].position.copy(fw);
      }

      world.followSun(model.root.position);
      updateCamera(dt);
      renderer.render(scene, camera);

      frames++; fpsTimer += dt;
      if (fpsTimer >= 0.5) {
        state.fps = Math.round(frames / fpsTimer);
        frames = 0; fpsTimer = 0;
        if (hud.fps) hud.fps.textContent = state.fps;
        if (hud.spd) hud.spd.textContent = state.speed.toFixed(2) + ' m/s';
        if (hud.phase) hud.phase.textContent = (gait.phase * 100).toFixed(0) + '%';
      }
      diag.fps = state.fps;
      diag.minFootY = minFootY;
      diag.maxFootY = maxFootY;
      diag.bodyY = model.body.getWorldPosition(new THREE.Vector3()).y;
      diag.headY = headPos.y;
      diag.speed = state.speed;
      diag.mode = MODE_NAMES[state.mode];
      diag.ready = true;
      acc += dt;
    }

    // prime the skeleton once so the first painted frame is already posed
    gait.update(0.016, 0, state.speed);
    model.root.updateMatrixWorld(true);
    updateCamera(1);
    frame();

    GIR.camera = camera;
    GIR.scene = scene;
    GIR.renderer = renderer;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})(typeof window !== 'undefined' ? window : globalThis);
