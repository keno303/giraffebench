// Renderer, camera orbit, terrain, water, ripples and droplets.
(function () {
'use strict';

// ---------------- renderer / scene / camera ----------------
var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
renderer.setSize(window.innerWidth, window.innerHeight);

var scene = new THREE.Scene();
var camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(9, 6, -11);

var cam = { az: 0.6, el: 0.7, dist: 15 };
var target = new THREE.Vector3(0, 1.2, 0);
var dragging = false;
var lastX = 0, lastY = 0;

window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('pointerdown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; });
window.addEventListener('pointermove', function (e) {
  if (dragging) {
    cam.az -= (e.clientX - lastX) * 0.005;
    cam.el = Math.max(-0.2, Math.min(1.2, cam.el + (e.clientY - lastY) * 0.005));
    lastX = e.clientX; lastY = e.clientY;
  }
});
window.addEventListener('pointerup', function () { dragging = false; });
window.addEventListener('wheel', function (e) {
  cam.dist = Math.max(6, Math.min(40, cam.dist * Math.exp(-e.deltaY * 0.001)));
}, { passive: false });

function updateCamera() {
  var sp = Math.sin(cam.el) * cam.dist;
  var cp = Math.cos(cam.el) * cam.dist;
  camera.position.set(target.x + cp * Math.cos(cam.az), sp, target.z + cp * Math.sin(cam.az));
  camera.lookAt(target);
}

function v3(x, y, z) { return new THREE.Vector3(x, y, z); }

// ---------------- terrain ----------------
function hash2(x, z) {
  var n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoise(x, z) {
  var xi = Math.floor(x), zi = Math.floor(z);
  var xf = x - xi, zf = z - zi;
  var u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  var n00 = hash2(xi, zi), n10 = hash2(xi + 1, zi), n01 = hash2(xi, zi + 1), n11 = hash2(xi + 1, zi + 1);
  var x00 = n00 + (n10 - n00) * u;
  var x10 = n01 + (n11 - n01) * u;
  return x00 * (1 - v) + x10 * v;
}
function terrainHeight(x, z) {
  var h = 0.2 * Math.sin(x * 0.35 + 1.7) + 0.15 * Math.cos(z * 0.4) + 0.1 * Math.sin((x * 0.6 + z * 0.5) * 0.5);
  h += (vnoise(x, z) - 0.5) * 0.3;
  return h;
}

var groundGeo = new THREE.PlaneGeometry(90, 90, 140, 140);
var posAttr = groundGeo.attributes.position;
for (var i = 0; i < posAttr.count; i++) {
  posAttr.setY(i, terrainHeight(posAttr.getX(i), posAttr.getZ(i)));
}
groundGeo.computeVertexNormals();
var colors = new Float32Array(posAttr.count * 3);
for (i = 0; i < posAttr.count; i++) {
  var h = posAttr.getY(i);
  var c1 = h > 0.05 ? [0.32, 0.5, 0.2] : [0.5, 0.42, 0.28];
  var c2 = [0.28, 0.42, 0.18];
  var mix = Math.max(0, Math.min(1, (h + 0.1) / 0.6));
  colors[i * 3] = c1[0] + (c2[0] - c1[0]) * mix;
  colors[i * 3 + 1] = c1[1] + (c2[1] - c1[1]) * mix;
  colors[i * 3 + 2] = c1[2] + (c2[2] - c1[2]) * mix;
}
groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
var groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
window.__scene = scene;
var ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

window.__terrainHeight = terrainHeight;

// ---------------- water ----------------
var best = null;
for (var gx = -20; gx <= 20; gx += 2) {
  for (var gz = -20; gz <= 20; gz += 2) {
    var hh = terrainHeight(gx, gz);
    if (!best || hh < best.h) best = { h: hh, x: gx, z: gz };
  }
}
var WATER_TOP = best.h + 0.18;
var WATER_POS = v3(best.x, 0, best.z);
var WATER_R = 3.6;
window.__waterPos = WATER_POS;

var rippleTex = window.__makeRippleTexture();
var waterTex = window.__makeGradientTexture({ top: '#14566e', bottom: '#2e8fb8', n: 800, seed: 3 });

var waterMat = new THREE.MeshStandardMaterial({
  map: waterTex, transparent: true, opacity: 0.92, roughness: 0.08, metalness: 0, depthWrite: false
});
var water = new THREE.Mesh(new THREE.CircleGeometry(WATER_R, 64), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.set(WATER_POS.x, WATER_TOP, WATER_POS.z);
scene.add(water);

if (window.Giraffes && window.Giraffes.ENV) window.Giraffes.ENV.waterTop = WATER_TOP;
if (window.Giraffes && window.Giraffes.setWaterPos) window.Giraffes.setWaterPos(best.x, best.z);

// ---------------- ripples ----------------
var ripples = [];
var rippleMat = new THREE.MeshBasicMaterial({
  map: rippleTex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide
});

function now() { return (performance.now ? performance.now() : Date.now()) / 1000; }

function spawnRipple(x, z) {
  var mesh = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), rippleMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, WATER_TOP, z);
  scene.add(mesh);
  ripples.push({ mesh: mesh, t0: now(), max: 1.4 });
}

function updateRipples() {
  for (var i = ripples.length - 1; i >= 0; i--) {
    var r = ripples[i];
    var age = now() - r.t0;
    if (age > r.max) {
      scene.remove(r.mesh);
      ripples.splice(i, 1);
      continue;
    }
    var k = Math.min(1, age / r.max);
    var s = 0.3 + 1.7 * k;
    r.mesh.scale.set(s, s, 1);
    r.mesh.material.opacity = 0.8 * (1 - k);
  }
}

// ---------------- droplets ----------------
var droplets = [];
var dropMat = new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.9, roughness: 0.1, metalness: 0.1 });

function spawnDroplets(pos, n) {
  for (var i = 0; i < n; i++) {
    var m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), dropMat);
    m.position.copy(pos);
    scene.add(m);
    droplets.push({ mesh: m, t0: now(), life: 1.1 });
  }
}

function updateDroplets() {
  for (var i = droplets.length - 1; i >= 0; i--) {
    var d = droplets[i];
    var age = now() - d.t0;
    if (age > d.life) {
      scene.remove(d.mesh);
      droplets.splice(i, 1);
      continue;
    }
    d.mesh.position.y -= 9.8 * age * age;
    d.mesh.material.opacity = 1 - age / d.life;
  }
}

// ---------------- animals ----------------
var animals = window.Giraffes.buildAnimals();
window.__animals = animals;
scene.add(animals.mother.root);
scene.add(animals.calf.root);
var tmpVec = new THREE.Vector3();

function headWorld(A) {
  var g = A.jointGroups['head'];
  if (!g) return null;
  g.getWorldPosition(tmpVec);
  return tmpVec;
}

function mouthWorld() {
  var A = animals.mother;
  var g = A.jointGroups['head'];
  if (!g) return null;
  g.getWorldPosition(tmpVec);
  // muzzle offset in the head joint frame (local +x is forward)
  var off = v3(0.187, -0.099, 0);
  var o = off.clone().applyQuaternion(g.quaternion);
  return tmpVec.clone().add(o);
}

var lastRipple = -10;
function checkWaterTouch() {
  for (var k = 0; k < 2; k++) {
    var A = (k === 0) ? animals.mother : animals.calf;
    var hw = headWorld(A);
    if (!hw) continue;
    var dx = hw.x - WATER_POS.x;
    var dz = hw.z - WATER_POS.z;
    if (hw.y < WATER_TOP + 0.3 && dx * dx + dz * dz < (WATER_R + 0.6) * (WATER_R + 0.6)) {
      if (now() - lastRipple > 0.45) {
        spawnRipple(hw.x, hw.z);
        lastRipple = now();
      }
    }
  }
}

// ---------------- main loop ----------------
function animate() {
  requestAnimationFrame(animate);
  var t = window.Giraffes.now();

  window.Giraffes.placeAnimal(animals.mother, t);
  animals.mother.update(t);
  window.Giraffes.placeAnimal(animals.calf, t);
  animals.calf.update(t);

  scene.updateMatrixWorld(true);

  checkWaterTouch();

  // droplets while the mother lifts her head
  if (t > 8.6 && t < 10.6) {
    var m = mouthWorld();
    if (m && (t % 0.4) > 0.3) spawnDroplets(m, 1);
  }

  updateRipples();
  updateDroplets();

  updateCamera();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

window.__dbg = {
  checkWaterTouch: checkWaterTouch,
  mouthWorld: mouthWorld,
  headWorld: headWorld,
  rippleCount: function () { return ripples.length; },
  dropletCount: function () { return droplets.length; }
};
})();
