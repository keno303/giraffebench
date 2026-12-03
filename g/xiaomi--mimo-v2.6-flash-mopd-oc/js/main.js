/* main.js — renderer, scene graph, UI wiring, frame loop */
(function (G) {
  'use strict';

  function boot() {
    var canvas = document.getElementById('scene');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 2200);
    camera.position.set(14, 4.5, 14);

    var env = G.environment.build(scene);
    var rig = G.buildGiraffe();
    scene.add(rig.root);

    var anim = new G.Animator(rig);
    var cam = new G.CameraRig(camera, canvas);

    /* ------------------------------------------------------------ UI ----- */
    var $ = function (id) { return document.getElementById(id); };
    var speedEl = $('speed'), vSpeed = $('vSpeed');
    speedEl.addEventListener('input', function () {
      anim.speed = parseFloat(speedEl.value);
      vSpeed.textContent = anim.speed.toFixed(2) + ' m/s';
    });

    function segment(id, attr, cb) {
      var box = $(id), btns = box.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        (function (b) {
          b.addEventListener('click', function () {
            for (var j = 0; j < btns.length; j++) btns[j].classList.remove('on');
            b.classList.add('on');
            cb(b.getAttribute(attr));
          });
        })(btns[i]);
      }
    }
    segment('gait', 'data-gait', function (v) { anim.setGait(v); });
    segment('cam', 'data-cam', function (v) { cam.setMode(v); });

    var sunEl = $('sun'), vSun = $('vSun');
    var SUN_NAMES = ['dawn', 'early morning', 'morning', 'late morning', 'midday',
                     'afternoon', 'late afternoon', 'golden hour', 'dusk'];
    sunEl.addEventListener('input', function () {
      var p = parseFloat(sunEl.value) / 100;
      env.setTime(p);
      vSun.textContent = SUN_NAMES[Math.min(SUN_NAMES.length - 1,
        Math.floor(p * SUN_NAMES.length))];
    });
    env.setTime(parseFloat(sunEl.value) / 100);
    vSun.textContent = 'afternoon';

    var paused = false;
    function togglePause() {
      paused = !paused;
      anim.paused = paused;
      $('pause').textContent = paused ? 'Resume' : 'Pause';
    }
    $('pause').addEventListener('click', togglePause);
    $('reset').addEventListener('click', function () { cam.reset(); });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space') { e.preventDefault(); togglePause(); }
      else if (e.key === 'r' || e.key === 'R') cam.reset();
      else if (e.key === 'c' || e.key === 'C') {
        var order = ['follow', 'orbit', 'cinema'];
        var next = order[(order.indexOf(cam.mode) + 1) % order.length];
        cam.setMode(next);
        var btns = document.querySelectorAll('#cam button');
        for (var i = 0; i < btns.length; i++)
          btns[i].classList.toggle('on', btns[i].getAttribute('data-cam') === next);
      }
    });

    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    /* ---------------------------------------------------------- loop ----- */
    var clock = new THREE.Clock();
    var focus = new THREE.Vector3();
    var fpsEl = $('fps'), lastFps = performance.now(), frames = 0, firstFrame = true;
    var loader = $('loader');

    function frame() {
      requestAnimationFrame(frame);
      var dt = Math.min(clock.getDelta(), 0.05);

      anim.update(dt);
      focus.copy(rig.root.position);
      focus.y += 2.15;
      cam.update(dt, focus, anim.yaw);
      env.update(rig.root.position);
      renderer.render(scene, camera);

      frames++;
      var now = performance.now();
      if (now - lastFps >= 600) {
        fpsEl.textContent = Math.round(frames * 1000 / (now - lastFps)) + ' fps · ' +
          renderer.info.render.triangles.toLocaleString('en-US') + ' tris · three.js r' +
          THREE.REVISION;
        lastFps = now; frames = 0;
      }
      if (firstFrame) {
        firstFrame = false;
        setTimeout(function () { loader.classList.add('gone'); }, 120);
      }
    }
    frame();

    window.__giraffe = { anim: anim, rig: rig, cam: cam, env: env,
                         renderer: renderer, scene: scene, camera: camera };
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
  else window.addEventListener('DOMContentLoaded', boot);

})(window.G = window.G || {});
