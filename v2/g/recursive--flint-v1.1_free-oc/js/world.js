// ---------- world: ground, waterhole, rocks, lights, camera orbit ----------

function bump(x, z, s) {
  var d = Math.hypot(x, z);
  return s * Math.exp(-d * d / (2 * s * s));
}
function terrainHeight(x, z) {
  var h = 0.45 + 0.12 * Math.sin(0.9 * x + 1.3) + 0.10 * Math.cos(0.8 * z) + 0.06 * Math.sin(0.7 * x - 0.9 * z + 2.0);
  h += bump(x - 9, z - 7, 1.4);
  h += bump(x + 7, z + 8, 1.6);
  h += bump(x - 5, z + 8, 1.1);
  h += bump(x + 8, z - 6, 1.2);
  // waterhole depression: flat bottom inside r<2, then rising up to r=4
  var r = Math.hypot(x, z);
  if (r < 2.0) h -= 1.15;
  else if (r < 4.0) h -= 1.15 * (1 - smoothstep((r - 2.0) / 2.0));
  return h;
}
function makeTerrainGeometry() {
  var size = 70, seg = 140;
  var pos = [], idx = [];
  for (var iy = 0; iy <= seg; iy++) {
    var z = -size / 2 + (iy / seg) * size;
    for (var ix = 0; ix <= seg; ix++) {
      var x = -size / 2 + (ix / seg) * size;
      pos.push(x, terrainHeight(x, z), z);
    }
  }
  for (var iy = 0; iy < seg; iy++) {
    for (var ix = 0; ix < seg; ix++) {
      var a = iy * (seg + 1) + ix;
      idx.push(a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1);
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function makeDiscGeometry(radius, seg) {
  var pos = [0, 0, 0];
  var idx = [];
  var base = 1;
  for (var ring = 1; ring <= seg; ring++) {
    var rr = (radius * ring) / seg;
    for (var i = 0; i < seg; i++) {
      var a = 2 * Math.PI * i / seg;
      pos.push(rr * Math.cos(a), 0, rr * Math.sin(a));
    }
  }
  for (var i = 0; i < seg; i++) idx.push(0, base + i, base + (i + 1) % seg);
  for (var ring = 1; ring < seg; ring++) {
    for (var i = 0; i < seg; i++) {
      var a = base + (ring - 1) * seg + i;
      var b = base + (ring - 1) * seg + (i + 1) % seg;
      var c = base + ring * seg + i;
      var d = base + ring * seg + (i + 1) % seg;
      idx.push(a, b, d, a, d, c);
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
function makeRockGeometry(seed) {
  var rnd = mulberry32(seed);
  var g = new THREE.IcosahedronGeometry(1, 1);
  var pos = g.attributes.position;
  for (var i = 0; i < pos.count; i++) {
    var n = 0.65 + rnd() * 0.7;
    pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n, pos.getZ(i) * n);
  }
  return g;
}

// camera orbit state
var camTheta = -0.9, camPhi = 1.0, camRadius = 8;
var camTarget = v3(0, 0.2, 0);
function orbitDrag(dx, dy) {
  camTheta -= dx * 0.005;
  camPhi = clamp(camPhi + dy * 0.005, 0.15, Math.PI - 0.15);
}
function orbitZoom(d) {
  camRadius = clamp(camRadius * Math.exp(-d * 0.001), 4, 60);
}
function updateCameraPos(camera) {
  var sp = Math.sin(camPhi);
  var cp = Math.cos(camPhi);
  var target = camTarget;
  var pos = target.clone().add(new THREE.Vector3(
    camRadius * sp * Math.sin(camTheta),
    camRadius * cp,
    camRadius * sp * Math.cos(camTheta)
  ));
  camera.position.copy(pos);
  camera.lookAt(target);
}

function initWorld() {
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101418);

  var W = {};
  W.scene = scene;

  // renderer
  var width = window.innerWidth || 1;
  var height = window.innerHeight || 1;
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  setRendererColorSpace(renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (renderer.domElement && renderer.domElement.tagName === 'CANVAS') {
    document.body.appendChild(renderer.domElement);
  }

  // camera
  var camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 200);
  camera.position.set(camTarget.x + 6.5, 5.0, 6.5);
  camera.lookAt(camTarget);
  W.camera = camera;

  // lights
  var hemi = new THREE.HemisphereLight(0xffffff, 0x556655, 0.55);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(6, 12, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 60;
  sun.shadow.camera.left = -20; sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
  scene.add(sun);

  // ground
  var groundGeo = makeTerrainGeometry();
  var groundMat = new THREE.MeshStandardMaterial({ color: 0x6b7a5a, roughness: 1.0, metalness: 0.0 });
  groundMat.side = THREE.DoubleSide;
  groundMat.receiveShadow = true;
  var ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // water
  var waterY = terrainHeight(0, 0) + 0.02;
  W.waterY = waterY;
  var waterMat = new THREE.MeshStandardMaterial({
    color: 0x3f9fd0, transparent: true, opacity: 0.92,
    roughness: 0.15, metalness: 0.1, depthWrite: false
  });
  waterMat.side = THREE.DoubleSide;
  var waterGeo = makeDiscGeometry(1.7, 48);
  W.waterGeo = waterGeo;
  var water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, waterY, 0);
  scene.add(water);

  // ripples
  W.ripples = [];
  W.spawnRipple = function (x, z) {
    W.ripples.push({ x: x, z: z, t0: performance.now(), dur: 0.8, amp: 0.18, speed: 4.5, freq: 2.5, rMax: 0.85 });
  };
  W.updateWater = function (t) {
    // drop finished ripples
    W.ripples = W.ripples.filter(function (rip) {
      return (t * 1000 - rip.t0) < rip.dur * 1.5 * 1000;
    });
    var attr = waterGeo.attributes.position;
    var n = attr.count;
    for (var i = 0; i < n; i++) {
      var x = attr.getX(i), z = attr.getZ(i);
      var d = Math.hypot(x, z);
      var y = waterY;
      for (var r = 0; r < W.ripples.length; r++) {
        var rip = W.ripples[r];
        if (d < rip.rMax) {
          var env = smoothstep(clamp(d / rip.rMax, 0, 1));
          var ph = (t * 1000 - rip.t0) * rip.speed;
          y += rip.amp * env * Math.sin(ph - d * rip.freq);
        }
      }
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
  };

  // rocks
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x5a5248, roughness: 0.95, metalness: 0.0 });
  var rocks = [
    { x: 8.5, z: 6.5, s: 1.6, seed: 11 },
    { x: -7.5, z: 8.0, s: 1.2, seed: 22 },
    { x: 6.0, z: -7.5, s: 1.4, seed: 33 },
    { x: -8.0, z: -7.0, s: 1.0, seed: 44 },
    { x: 10.5, z: -5.0, s: 1.1, seed: 55 },
    { x: -4.5, z: -9.5, s: 0.9, seed: 66 }
  ];
  W.rocks = [];
  for (var ri = 0; ri < rocks.length; ri++) {
    var rg = makeRockGeometry(rocks[ri].seed);
    var rm = new THREE.Mesh(rg, rockMat);
    rm.position.set(rocks[ri].x, terrainHeight(rocks[ri].x, rocks[ri].z) + 0.9 * rocks[ri].s, rocks[ri].z);
    rm.scale.set(rocks[ri].s, rocks[ri].s, rocks[ri].s);
    rm.castShadow = true;
    scene.add(rm);
    W.rocks.push(rm);
  }

  // water edge: add a torus-like rim? skip

  W.renderer = renderer;
  W.hemi = hemi;
  W.sun = sun;
  return W;
}
