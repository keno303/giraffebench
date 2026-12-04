/* Walking giraffe — procedural Three.js scene, runs from file:// (no modules). */
(function () {
  'use strict';

  // ---------- renderer / scene / camera ----------
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9ec7e8);
  scene.fog = new THREE.Fog(0x9ec7e8, 30, 90);

  var camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 300);

  // ---------- lights ----------
  var hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8a7a55, 0.85);
  scene.add(hemi);

  var sun = new THREE.DirectionalLight(0xfff2d9, 1.15);
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // ---------- canvas texture helpers ----------
  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function giraffeSkinTexture() {
    var c = makeCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#d9a95f';
    g.fillRect(0, 0, 512, 512);
    // subtle mottling
    for (var i = 0; i < 900; i++) {
      g.fillStyle = 'rgba(190,140,70,' + (Math.random() * 0.08) + ')';
      var r = 2 + Math.random() * 10;
      g.beginPath();
      g.arc(Math.random() * 512, Math.random() * 512, r, 0, 6.2832);
      g.fill();
    }
    // irregular brown patches
    var cols = ['#7c4a1e', '#8a5322', '#6f3f18'];
    for (var p = 0; p < 26; p++) {
      var cx = Math.random() * 512, cy = Math.random() * 512;
      var rad = 18 + Math.random() * 20;
      g.fillStyle = cols[p % cols.length];
      g.beginPath();
      var pts = 9;
      for (var k = 0; k <= pts; k++) {
        var a = (k / pts) * Math.PI * 2;
        var rr = rad * (0.72 + Math.random() * 0.45);
        var x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function legTexture() {
    var c = makeCanvas(128, 256), g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#d9a95f');
    grad.addColorStop(0.55, '#cfa268');
    grad.addColorStop(0.8, '#7a5a35');
    grad.addColorStop(1, '#3d2c18');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 256);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function groundTexture() {
    var c = makeCanvas(512, 512), g = c.getContext('2d');
    g.fillStyle = '#c2a468';
    g.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 2600; i++) {
      var v = Math.random();
      g.fillStyle = v < 0.5 ? 'rgba(150,120,70,0.25)' : 'rgba(215,190,140,0.22)';
      var s = 1 + Math.random() * 3;
      g.fillRect(Math.random() * 512, Math.random() * 512, s, s);
    }
    // sparse dry grass tufts
    for (var t = 0; t < 130; t++) {
      var x = Math.random() * 512, y = Math.random() * 512;
      g.strokeStyle = 'rgba(140,140,60,0.5)';
      g.lineWidth = 1;
      for (var b = 0; b < 5; b++) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (Math.random() - 0.5) * 8, y - 4 - Math.random() * 6);
        g.stroke();
      }
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  var skinTex = giraffeSkinTexture();
  var legTex = legTexture();

  // ---------- materials ----------
  var matSkin = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.9, metalness: 0 });
  var matLeg = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.9, metalness: 0 });
  var matHoof = new THREE.MeshStandardMaterial({ color: 0x2b2015, roughness: 0.6 });
  var matEye = new THREE.MeshStandardMaterial({ color: 0x14100a, roughness: 0.25 });
  var matInner = new THREE.MeshStandardMaterial({ color: 0xe8d3ae, roughness: 0.95 });
  var matMane = new THREE.MeshStandardMaterial({ color: 0x6f4520, roughness: 0.95 });

  // ---------- giraffe ----------
  var giraffe = new THREE.Group();
  scene.add(giraffe);

  var BODY_Y = 3.1;          // height of body center
  var HIP_X = 0.42;          // lateral offset of hips/shoulders
  var LEG_UPPER = 1.35;      // thigh length
  var LEG_LOWER = 1.35;      // shank length

  // torso: stretched sphere
  var body = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 22), matSkin);
  body.scale.set(1.55, 0.95, 0.8);
  body.position.set(0, BODY_Y, 0.15);
  body.castShadow = true;
  giraffe.add(body);

  // shoulder hump (giraffes are taller at the shoulders)
  var hump = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 16), matSkin);
  hump.scale.set(1.15, 0.75, 0.9);
  hump.position.set(0, BODY_Y + 0.62, -0.45);
  hump.castShadow = true;
  giraffe.add(hump);

  // chest / brisket
  var chest = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 16), matSkin);
  chest.scale.set(0.85, 0.95, 0.9);
  chest.position.set(0, BODY_Y - 0.18, -0.75);
  chest.castShadow = true;
  giraffe.add(chest);

  // rump
  var rump = new THREE.Mesh(new THREE.SphereGeometry(0.68, 20, 16), matSkin);
  rump.scale.set(0.9, 0.9, 0.85);
  rump.position.set(0, BODY_Y + 0.12, 0.95);
  rump.castShadow = true;
  giraffe.add(rump);

  // mane along the neck (added later to neck pivot)
  // ---- neck (pivot at front of body) ----
  var neckPivot = new THREE.Group();
  neckPivot.position.set(0, BODY_Y + 0.35, -0.85);
  giraffe.add(neckPivot);

  var NECK_LEN = 2.9;
  // neck built as a tube along a gentle forward curve, tapering via radius fn
  var neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, NECK_LEN * 0.35, -0.28),
    new THREE.Vector3(0, NECK_LEN * 0.7, -0.5),
    new THREE.Vector3(0, NECK_LEN, -0.62)
  ]);
  var neckGeo = new THREE.TubeGeometry(neckCurve, 20, 0.34, 14, false);
  // taper the tube towards the head
  (function taperTube() {
    var pos = neckGeo.attributes.position;
    var v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // find nearest curve point height ratio by y
      var f = THREE.MathUtils.clamp(v.y / NECK_LEN, 0, 1);
      var shrink = THREE.MathUtils.lerp(1.12, 0.72, f);
      // pull x/z toward the curve centerline at this height
      var cp = neckCurve.getPoint(f);
      v.x = cp.x + (v.x - cp.x) * shrink;
      v.z = cp.z + (v.z - cp.z) * shrink;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    neckGeo.computeVertexNormals();
  })();
  var neck = new THREE.Mesh(neckGeo, matSkin);
  neck.castShadow = true;
  neckPivot.add(neck);

  // mane: small ridge of dark tufts along the back of the neck
  for (var m = 0; m < 11; m++) {
    var f = m / 10;
    var pt = neckCurve.getPoint(f);
    var tuft = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 6), matMane);
    tuft.position.set(pt.x, pt.y, pt.z + 0.3 * (1 - f * 0.4));
    tuft.rotation.x = Math.PI / 2.4;
    neckPivot.add(tuft);
  }

  // ---- head ----
  var headPivot = new THREE.Group();
  headPivot.position.set(0, NECK_LEN, -0.62);
  neckPivot.add(headPivot);

  var skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), matSkin);
  skull.scale.set(0.85, 0.9, 1.15);
  skull.position.set(0, 0.12, -0.12);
  skull.castShadow = true;
  headPivot.add(skull);

  var muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 0.42, 12), matInner);
  muzzle.rotation.x = Math.PI / 2.35;
  muzzle.position.set(0, 0.02, -0.48);
  muzzle.castShadow = true;
  headPivot.add(muzzle);

  // eyes
  [-1, 1].forEach(function (s) {
    var eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), matEye);
    eye.position.set(0.22 * s, 0.2, -0.22);
    headPivot.add(eye);
  });

  // ossicones (horn-like knobs)
  [-1, 1].forEach(function (s) {
    var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 8), matSkin);
    stalk.position.set(0.13 * s, 0.42, -0.02);
    stalk.rotation.z = -0.15 * s;
    headPivot.add(stalk);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), matMane);
    knob.position.set(0.16 * s, 0.57, -0.02);
    headPivot.add(knob);
  });

  // ears
  var ears = [];
  [-1, 1].forEach(function (s) {
    var earPivot = new THREE.Group();
    earPivot.position.set(0.24 * s, 0.34, 0.08);
    var ear = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matSkin);
    ear.scale.set(0.55, 1.0, 0.22);
    ear.position.set(0.12 * s, 0.05, 0);
    ear.rotation.z = -0.9 * s;
    ear.castShadow = true;
    earPivot.add(ear);
    headPivot.add(earPivot);
    ears.push(earPivot);
  });

  // ---- tail ----
  var tailPivot = new THREE.Group();
  tailPivot.position.set(0, BODY_Y + 0.28, 1.28);
  giraffe.add(tailPivot);
  var tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.15, 8), matSkin);
  tail.position.y = -0.55;
  tail.castShadow = true;
  tailPivot.add(tail);
  var tailTuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), matMane);
  tailTuft.position.y = -1.2;
  tailTuft.rotation.x = Math.PI;
  tailPivot.add(tailTuft);

  // ---- legs ----
  // Giraffes pace: both legs on one side move together, other side opposite.
  // Phase offsets (fraction of cycle): LF 0, LH 0.12, RF 0.5, RH 0.62
  var legs = [];
  function makeLeg(x, z, phase, isFront) {
    var hip = new THREE.Group();
    hip.position.set(x, BODY_Y - (isFront ? 0.25 : 0.12), z);
    giraffe.add(hip);

    var upper = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, LEG_UPPER, 10), matLeg);
    upper.position.y = -LEG_UPPER / 2;
    upper.castShadow = true;
    hip.add(upper);

    var knee = new THREE.Group();
    knee.position.y = -LEG_UPPER;
    hip.add(knee);

    var kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), matLeg);
    knee.add(kneeCap);

    var lower = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, LEG_LOWER, 8), matLeg);
    lower.position.y = -LEG_LOWER / 2;
    lower.castShadow = true;
    knee.add(lower);

    var hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 10), matHoof);
    hoof.position.y = -LEG_LOWER - 0.06;
    hoof.castShadow = true;
    knee.add(hoof);

    var leg = { hip: hip, knee: knee, phase: phase, isFront: isFront };
    legs.push(leg);
    return leg;
  }

  makeLeg(-HIP_X, -0.75, 0.00, true);    // left front
  makeLeg(-HIP_X,  0.85, 0.12, false);   // left hind
  makeLeg( HIP_X, -0.75, 0.50, true);    // right front
  makeLeg( HIP_X,  0.85, 0.62, false);   // right hind

  // ---------- environment ----------
  var groundMat = new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 });
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  var groundTex = groundMat.map;

  // acacia-style trees in the distance
  function makeTree(x, z, s) {
    var tree = new THREE.Group();
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 1 });
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 3 * s, 8), trunkMat);
    trunk.position.y = 1.5 * s;
    trunk.castShadow = true;
    tree.add(trunk);
    var canopyMat = new THREE.MeshStandardMaterial({ color: 0x5e7a33, roughness: 1 });
    for (var i = 0; i < 4; i++) {
      var blob = new THREE.Mesh(new THREE.SphereGeometry((0.9 + Math.random() * 0.5) * s, 12, 10), canopyMat);
      blob.scale.y = 0.35;
      blob.position.set((Math.random() - 0.5) * 1.8 * s, (2.9 + Math.random() * 0.6) * s, (Math.random() - 0.5) * 1.8 * s);
      blob.castShadow = true;
      tree.add(blob);
    }
    tree.position.set(x, 0, z);
    scene.add(tree);
  }
  makeTree(-9, -7, 1.6);
  makeTree(11, -12, 2.0);
  makeTree(-14, 6, 1.3);
  makeTree(8, 10, 1.7);

  // scattered rocks
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 1 });
  for (var r = 0; r < 14; r++) {
    var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15 + Math.random() * 0.35, 0), rockMat);
    var ang = Math.random() * Math.PI * 2, dist = 4 + Math.random() * 18;
    rock.position.set(Math.cos(ang) * dist, 0.1, Math.sin(ang) * dist);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.scale.y = 0.6 + Math.random() * 0.4;
    rock.castShadow = true;
    scene.add(rock);
  }

  // giraffe stands slightly off-center so shadows/trees read well
  giraffe.position.set(0, 0, 0);

  // ---------- camera controls (drag orbit + wheel zoom) ----------
  var cam = { theta: 0.9, phi: 1.42, radius: 12.5, target: new THREE.Vector3(0, 3.3, 0) };
  var dragging = false, lastX = 0, lastY = 0, autoSpin = true;

  function updateCamera() {
    cam.phi = THREE.MathUtils.clamp(cam.phi, 0.35, 1.53);
    cam.radius = THREE.MathUtils.clamp(cam.radius, 5, 30);
    var x = cam.target.x + cam.radius * Math.sin(cam.phi) * Math.sin(cam.theta);
    var y = cam.target.y + cam.radius * Math.cos(cam.phi);
    var z = cam.target.z + cam.radius * Math.sin(cam.phi) * Math.cos(cam.theta);
    camera.position.set(x, y, z);
    camera.lookAt(cam.target);
  }
  updateCamera();

  renderer.domElement.addEventListener('pointerdown', function (e) {
    dragging = true; autoSpin = false; lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    cam.theta -= (e.clientX - lastX) * 0.006;
    cam.phi -= (e.clientY - lastY) * 0.004;
    lastX = e.clientX; lastY = e.clientY;
    updateCamera();
  });
  window.addEventListener('pointerup', function () { dragging = false; });
  window.addEventListener('wheel', function (e) {
    cam.radius += e.deltaY * 0.01;
    updateCamera();
  }, { passive: true });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------- animation ----------
  var clock = new THREE.Clock();
  var GAIT_SPEED = 0.85;       // cycles per second (pace)
  var GROUND_SPEED = 3.0;      // treadmill scroll speed, units/s (matches leg cadence)
  var nextEarFlick = 2.0;

  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    var t = clock.elapsedTime;
    var cyc = t * GAIT_SPEED; // cycle fraction accumulates

    // legs: lateral pace gait
    for (var i = 0; i < legs.length; i++) {
      var leg = legs[i];
      var ph = cyc + leg.phase;
      var s = Math.sin(ph * Math.PI * 2);
      // hip swing (fore-aft)
      leg.hip.rotation.x = 0.34 * s;
      // knee: flexes while the leg swings forward (stance -> lift)
      var swing = Math.sin(ph * Math.PI * 2 + 1.9);
      var bend = Math.max(0, swing);
      // hind legs bend backward, front legs (carpus) bend forward —
      // giraffe front "knee" (carpus) flexes forward, hock flexes backward
      if (leg.isFront) leg.knee.rotation.x = -0.85 * bend;
      else leg.knee.rotation.x = 0.85 * bend;
    }

    // body: gentle two-beat bob (pace has a pronounced side-to-side sway)
    var bob = Math.sin(cyc * Math.PI * 4) ;
    body.position.y = BODY_Y + 0.035 * Math.abs(Math.sin(cyc * Math.PI * 2)) + 0.02 * bob;
    hump.position.y = BODY_Y + 0.62 + 0.03 * Math.abs(Math.sin(cyc * Math.PI * 2));
    giraffe.rotation.z = 0.028 * Math.sin(cyc * Math.PI * 2);      // side-to-side roll
    giraffe.rotation.x = 0.012 * Math.sin(cyc * Math.PI * 4);      // slight pitch

    // neck: counter-swing + breathing sway
    neckPivot.rotation.x = -0.12 + 0.05 * Math.sin(cyc * Math.PI * 2 + Math.PI);
    neckPivot.rotation.y = 0.05 * Math.sin(cyc * Math.PI * 2 + 0.6);
    headPivot.rotation.x = 0.1 + 0.07 * Math.sin(cyc * Math.PI * 2 + Math.PI + 0.8);

    // ears: idle twitch, occasional flick
    if (t > nextEarFlick) {
      var e = ears[Math.random() < 0.5 ? 0 : 1];
      e.rotation.z = (Math.random() < 0.5 ? 1 : -1) * 0.5;
      nextEarFlick = t + 1.5 + Math.random() * 3;
    }
    ears[0].rotation.z = THREE.MathUtils.lerp(ears[0].rotation.z, 0.04 * Math.sin(t * 1.3), dt * 3);
    ears[1].rotation.z = THREE.MathUtils.lerp(ears[1].rotation.z, -0.04 * Math.sin(t * 1.1 + 1), dt * 3);

    // tail: swish with the gait + slow sway
    tailPivot.rotation.x = 0.25 + 0.18 * Math.sin(cyc * Math.PI * 2 + 2.2);
    tailPivot.rotation.z = 0.22 * Math.sin(t * 1.7);

    // treadmill: scroll the ground so the giraffe appears to walk
    groundTex.offset.y = (groundTex.offset.y - GROUND_SPEED * dt * (14 / 200)) % 1;
    groundTex.offset.x = 0.002 * Math.sin(t * 0.3);

    // slow camera auto-orbit until the user grabs the scene
    if (autoSpin) {
      cam.theta += dt * 0.05;
      updateCamera();
    }

    renderer.render(scene, camera);
  }
  animate();

  // diagnostics hook (harmless in normal use)
  window.__giraffeReady = true;
  window.__giraffeInfo = function () {
    var v = new THREE.Vector3();
    var proj = function (obj) {
      obj.getWorldPosition(v);
      v.y += 0.5;
      v.project(camera);
      return { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) };
    };
    return {
      ready: true,
      draws: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      bodyNDC: proj(body),
      headNDC: proj(headPivot)
    };
  };
})();