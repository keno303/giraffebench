/* Entry point: bake the 20 s cycle, build the scene, run the loop. */
(function () {
  'use strict';
  var THREE = window.THREE;
  var Sim = window.GiraffeSim, Rig = window.GiraffeRig, World = window.GiraffeWorld;

  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 200);
  var orbit = World.createOrbit(camera, renderer.domElement);

  var baked = Sim.bake();
  var env = World.createWorld(scene, baked.ripples);

  var mother = Rig.buildAnimal(scene, Rig.ADULT, Sim.MOTHER);
  var calf = Rig.buildAnimal(scene, Rig.CALF, Sim.CALF);

  // Falling drips from the mother's mouth.
  var dripMat = new THREE.MeshStandardMaterial({ color: 0xbfe3ea, roughness: 0.1, transparent: true, opacity: 0.85 });
  var drips = baked.drops.map(function (d) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), dripMat);
    m.scale.set(1, 1.6, 1);
    m.visible = false;
    m.castShadow = false;
    scene.add(m);
    return { data: d, mesh: m };
  });

  var NF = baked.NF, FPS = baked.FPS, ST = baked.STRIDE, TAU0 = baked.TAU0;
  var bufM = new Float32Array(ST), bufC = new Float32Array(ST);

  function sample(arr, f, out) {
    var i0 = Math.floor(f), a = f - i0;
    i0 = ((i0 % NF) + NF) % NF;
    var i1 = (i0 + 1) % NF;
    for (var j = 0; j < ST; j++) out[j] = arr[i0 * ST + j] * (1 - a) + arr[i1 * ST + j] * a;
  }

  var t0 = performance.now();
  function frame(now) {
    var phase = ((now - t0) / 1000) % Sim.CYCLE;
    var f = phase * FPS;
    var tau = (phase + TAU0) % Sim.CYCLE;

    sample(baked.mother, f, bufM);
    sample(baked.calf, f, bufC);
    Rig.applyPose(mother, bufM, tau);
    Rig.applyPose(calf, bufC, tau);

    for (var i = 0; i < drips.length; i++) {
      var d = drips[i].data, age = (tau - d.tau + Sim.CYCLE) % Sim.CYCLE;
      var vis = age < d.fall;
      drips[i].mesh.visible = vis;
      if (vis) drips[i].mesh.position.set(d.x, d.y - 4.9 * age * age, d.z);
    }

    env.waterTime.value = tau;
    orbit.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  requestAnimationFrame(frame);
})();
