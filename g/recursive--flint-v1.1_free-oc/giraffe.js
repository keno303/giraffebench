/* Giraffe - a procedural, walking giraffe built from Three.js primitives.
 * Classic scripts only: index.html loads lib/three.min.js (Three.js UMD)
 * and then this file. No server, no build step.
 *
 * The model is hand-built from BoxGeometry / SphereGeometry / CylinderGeometry /
 * ConeGeometry / TubeGeometry (neck follows a CatmullRomCurve3).
 * A giraffe-like spot pattern is generated on a canvas and used as skin texture.
 */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    document.body.innerHTML +=
      '<p style="color:#c00;font-family:sans-serif">Three.js failed to load (lib/three.min.js missing).</p>';
    return;
  }

  // ------------------------------------------------------------------
  // Small helpers
  // ------------------------------------------------------------------

  function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
  function asVec(p) {
    if (p && p.isVector3) return p;
    return v3(p[0], p[1], p[2]);
  }

  function addBox(w, h, d, x, y, z, mat, parent) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    (parent || scene).add(mesh);
    mesh.castShadow = true;
    return mesh;
  }

  function addSphere(r, x, y, z, mat, parent, scale) {
    var mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), mat);
    mesh.position.set(x, y, z);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    (parent || scene).add(mesh);
    mesh.castShadow = true;
    return mesh;
  }

  function addCylinderBetween(p1, p2, r, mat, parent, seg) {
    p1 = asVec(p1); p2 = asVec(p2);
    var dir = new THREE.Vector3().subVectors(p2, p1);
    var len = dir.length();
    var mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    var mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 12), mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    (parent || scene).add(mesh);
    mesh.castShadow = true;
    return mesh;
  }

  function addConeBetween(p1, p2, r, h, mat, parent) {
    p1 = asVec(p1); p2 = asVec(p2);
    var dir = new THREE.Vector3().subVectors(p2, p1).normalize();
    var mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), mat);
    mesh.position.copy(p1).addScaledVector(dir, h / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    (parent || scene).add(mesh);
    mesh.castShadow = true;
    return mesh;
  }

  function tubeAlongPoints(points, radius, mat, parent, tubularSegments, radialSegments) {
    var pts = points.map(function (p) { return asVec(p); });
    var curve = new THREE.CatmullRomCurve3(pts);
    var geo = new THREE.TubeGeometry(curve, tubularSegments || 24, radius, radialSegments || 10, false);
    var mesh = new THREE.Mesh(geo, mat);
    (parent || scene).add(mesh);
    mesh.castShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------------
  // Giraffe-like spot texture (canvas -> CanvasTexture)
  // ------------------------------------------------------------------

  function makeSpotTexture() {
    var c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#b98d5e');
    g.addColorStop(0.5, '#a97a4c');
    g.addColorStop(1, '#96683f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    var seed = 987654321;
    function rnd() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (var i = 0; i < 170; i++) {
      var x = rnd() * 512;
      var y = rnd() * 512;
      var rx = 4 + rnd() * 13;
      var ry = 2 + rnd() * 5;
      ctx.fillStyle = rnd() < 0.5 ? '#6b4a28' : '#cba276';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (var j = 0; j < 14; j++) {
      var x2 = rnd() * 512;
      var y2 = rnd() * 512;
      ctx.fillStyle = 'rgba(70,45,25,0.28)';
      ctx.beginPath();
      ctx.ellipse(x2, y2, 18 + rnd() * 26, 10 + rnd() * 20, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  // ------------------------------------------------------------------
  // Scene, camera, lights, ground
  // ------------------------------------------------------------------

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 28, 75);

  var camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(3.4, 3.2, -12.5);
  var lookAt = new THREE.Vector3(0, 1.8, 0);
  camera.lookAt(lookAt);

  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  var hemi = new THREE.HemisphereLight(0xcfe8ff, 0x5f7d4e, 0.95);
  var sun = new THREE.DirectionalLight(0xfff2d0, 2.4);
  sun.position.set(5, 9, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 45;
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.bias = -0.0004;
  var fill = new THREE.DirectionalLight(0xd6e6ff, 0.6);
  fill.position.set(-7, 5, 3);

  scene.add(hemi, sun, fill);

  var groundMat = new THREE.MeshStandardMaterial({ color: 0x4c8a44, roughness: 1 });
  var groundGeo = new THREE.CircleGeometry(45, 64);
  groundGeo.rotateX(-Math.PI / 2);
  var ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  var darkMat = new THREE.MeshStandardMaterial({ color: 0x26221e, roughness: 0.55 });
  var hornMat = new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.6 });
  var eyeMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.12 });
  var greenMat = new THREE.MeshStandardMaterial({ color: 0x4d8f4a, roughness: 0.9 });
  var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 });

  // Simple low-poly trees for the environment
  function addTree(x, z, s) {
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 0.45 * s, 1.2 * s, 8), trunkMat);
    trunk.position.set(x, 0.6 * s, z);
    var c1 = new THREE.Mesh(new THREE.ConeGeometry(1.15 * s, 2.4 * s, 10), greenMat);
    c1.position.set(x, 1.2 * s + 1.2 * s, z);
    var c2 = new THREE.Mesh(new THREE.ConeGeometry(0.7 * s, 1.2 * s, 8), greenMat);
    c2.position.set(x, 1.2 * s + 2.4 * s + 0.6 * s, z);
    scene.add(trunk, c1, c2);
  }
  addTree(-9, 7, 1.1);
  addTree(9.5, 9, 1.4);
  addTree(5, -8, 0.9);

  // ------------------------------------------------------------------
  // Giraffe model
  // ------------------------------------------------------------------

  var spotTexture = makeSpotTexture();
  var skinMat = new THREE.MeshStandardMaterial({ map: spotTexture, roughness: 0.8, metalness: 0 });

  function buildGiraffe() {
    var root = new THREE.Group();

    // --- legs ---
    // Trot gait: diagonal pairs (FL,BR) and (FR,BL) swing together.
    var legDefs = [
      { n: 'FL', x: -0.55, z: -0.75, ph: 0 },
      { n: 'FR', x: 0.55, z: -0.75, ph: Math.PI / 2 },
      { n: 'BL', x: -0.55, z: 0.75, ph: Math.PI / 2 },
      { n: 'BR', x: 0.55, z: 0.75, ph: 0 }
    ];
    var legs = [];
    legDefs.forEach(function (d) {
      var leg = new THREE.Group();
      leg.position.set(d.x, 1.02, d.z);
      root.add(leg);
      legs.push({ leg: leg, phase: d.ph });

      // hip joint (leg group origin is at the hip, y = 1.02)
      addSphere(0.18, 0, 0, 0, skinMat, leg);
      // upper leg: hip -> knee (knee at world y = 0.62)
      addCylinderBetween([0, 0, 0], [0, -0.40, 0], 0.15, skinMat, leg);
      addSphere(0.2, 0, -0.40, 0, skinMat, leg);
      // lower leg: knee -> ankle (ankle at world y = 0.34)
      addCylinderBetween([0, -0.40, 0], [0, -0.68, 0], 0.12, skinMat, leg);
      addSphere(0.15, 0, -0.68, 0, skinMat, leg);
      // hoof (world y = 0.13)
      addBox(0.38, 0.26, 0.55, 0, -0.89, 0, darkMat, leg);
    });

    // --- body ---
    var body = new THREE.Group();
    root.add(body);
    addBox(2.0, 1.5, 2.4, 0, 1.55, 0, skinMat, body);
    addSphere(0.85, 0, 1.7, 0.95, skinMat, body, [1, 0.8, 0.6]);
    addSphere(0.85, 0, 1.7, -0.95, skinMat, body, [1, 0.8, 0.6]);
    addSphere(0.3, -0.45, 2.3, 0.1, skinMat, body);
    addSphere(0.3, 0.45, 2.3, 0.1, skinMat, body);

    // --- neck (TubeGeometry along a CatmullRomCurve3) ---
    var neck = new THREE.Group();
    neck.position.set(0, 2.45, 0);
    root.add(neck);
    var neckPts = [
      [0, 0.10, 0.0],
      [0, 0.75, -0.18],
      [0, 1.35, -0.50],
      [0, 1.85, -0.90],
      [0, 2.15, -1.15],
      [0, 2.42, -1.30]
    ];
    tubeAlongPoints(neckPts, 0.2, skinMat, neck, 32, 12);

    // --- head (child of neck) ---
    var head = new THREE.Group();
    head.position.set(0, 2.28, -1.30); // neck-local offset to the head
    neck.add(head);
    // skull
    addBox(0.62, 0.62, 0.6, 0, 0.12, 0, skinMat, head);
    // ossicones (point backwards, slightly up)
    addConeBetween([-0.2, 0.52, 0.12], [-0.2, 0.67, 0.87], 0.13, 0.78, hornMat, head);
    addConeBetween([0.2, 0.52, 0.12], [0.2, 0.67, 0.87], 0.13, 0.78, hornMat, head);
    // small ears
    addConeBetween([-0.33, 0.44, -0.02], [-0.33, 0.72, -0.02], 0.09, 0.28, hornMat, head);
    addConeBetween([0.33, 0.44, -0.02], [0.33, 0.72, -0.02], 0.09, 0.28, hornMat, head);
    // eyes
    addSphere(0.1, -0.34, 0.22, 0.3, eyeMat, head);
    addSphere(0.1, 0.34, 0.22, 0.3, eyeMat, head);
    // muzzle (protrudes forward, i.e. toward -z)
    addBox(0.5, 0.42, 0.55, 0, -0.14, -0.52, skinMat, head);
    // nostrils + mouth
    addSphere(0.05, -0.15, -0.34, -0.72, darkMat, head);
    addSphere(0.05, 0.15, -0.34, -0.72, darkMat, head);
    addBox(0.34, 0.035, 0.1, 0, -0.37, -0.52, darkMat, head);

    // --- tail (at the rump) ---
    var tail = new THREE.Group();
    tail.position.set(0, 1.5, -1.32);
    root.add(tail);
    addCylinderBetween([0, 0.05, -0.15], [0, 0.85, -0.45], 0.1, skinMat, tail);
    addConeBetween([0, 0.83, -0.43], [0, 1.15, -0.62], 0.17, 0.42, hornMat, tail);

    var giraffe = {
      root: root,
      body: body,
      neck: neck,
      head: head,
      tail: tail,
      legs: legs,
      update: function (t) {
        // leg swing (trot)
        legs.forEach(function (l) {
          l.leg.rotation.x = Math.sin(t * 2.4 + l.phase) * 0.55;
        });
        // body breathing
        body.rotation.x = Math.sin(t * 2.2) * 0.03;
        // neck sway / nod
        neck.rotation.z = Math.sin(t * 1.9) * 0.16;
        neck.rotation.x = Math.sin(t * 2.4) * 0.1;
        // head nod
        head.rotation.x = Math.sin(t * 2.0) * 0.05;
        head.rotation.z = Math.sin(t * 1.5) * 0.08;
        // tail wag
        tail.rotation.z = Math.sin(t * 5.0) * 0.3;
      }
    };
    scene.add(root);
    return giraffe;
  }

  var giraffe = buildGiraffe();

  // ------------------------------------------------------------------
  // Animation loop
  // ------------------------------------------------------------------

  var clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    var t = clock.getElapsedTime();
    giraffe.update(t);
    // gentle camera drift
    camera.position.x = 3.4 + Math.sin(t * 0.4) * 0.5;
    camera.lookAt(lookAt);
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Debug/testing hook (not required for the demo to run)
  window.__giraffeDebug = { giraffe: giraffe, scene: scene, camera: camera };
})();
