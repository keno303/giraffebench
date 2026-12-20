// ---------- timeline, animation, ripples, droplets, camera input ----------

var DURATION = 16;

var MOTHER_PATH = [
  { t: 0.0, x: -5.0 },
  { t: 2.6, x: -0.6 },
  { t: 3.0, x: 0.0 },
  { t: 5.4, x: 0.0 },
  { t: 8.4, x: -1.4 },
  { t: 11.0, x: -5.0 },
  { t: DURATION, x: -5.0 }
];
var CALF_PATH = [
  { t: 0.0, x: -5.9 },
  { t: 2.6, x: -1.3 },
  { t: 3.0, x: -0.7 },
  { t: 5.4, x: -0.7 },
  { t: 8.4, x: -2.1 },
  { t: 11.0, x: -5.7 },
  { t: DURATION, x: -5.9 }
];

var STUMBLE = { t0: 6.9, t1: 8.3 };

function pathAt(path, t) {
  t = mod(t, DURATION);
  for (var i = 0; i < path.length - 1; i++) {
    if (t >= path[i].t && t <= path[i + 1].t) {
      var segLen = path[i + 1].t - path[i].t;
      var s = segLen > 0 ? (t - path[i].t) / segLen : 0;
      var st = smoothstep(clamp(s, 0, 1));
      return lerp(path[i].x, path[i + 1].x, st);
    }
  }
  return path[path.length - 1].x;
}
function facingAt(t) {
  t = mod(t, DURATION);
  for (var i = 0; i < MOTHER_PATH.length - 1; i++) {
    if (t >= MOTHER_PATH[i].t && t <= MOTHER_PATH[i + 1].t) {
      if (MOTHER_PATH[i + 1].x > MOTHER_PATH[i].x) return 0;
      if (MOTHER_PATH[i + 1].x < MOTHER_PATH[i].x) return Math.PI;
    }
  }
  return 0;
}
function stumbleMix(t) {
  if (t < STUMBLE.t0 || t > STUMBLE.t1) return 0;
  if (t < STUMBLE.t0 + 0.5) return smoothstep((t - STUMBLE.t0) / 0.5);
  if (t > STUMBLE.t1 - 0.5) return 1 - smoothstep((t - (STUMBLE.t1 - 0.5)) / 0.5);
  return 1;
}
function stumbleGlitch(t) {
  var m = stumbleMix(t);
  if (m <= 0) return 0;
  if (t < STUMBLE.t0 + 0.5) return smoothstep((t - STUMBLE.t0) / 0.5);
  if (t > STUMBLE.t1 - 0.5) return 1 - smoothstep((t - (STUMBLE.t1 - 0.5)) / 0.5);
  return 1;
}

// scene clock (overridable for testing)
var SCENE_START = null;
function sceneTimeNow() {
  if (typeof window !== 'undefined' && window.__overrideTime !== undefined) {
    return mod(window.__overrideTime, DURATION);
  }
  var now = performance.now();
  if (SCENE_START === null) SCENE_START = now;
  return mod((now - SCENE_START) / 1000, DURATION);
}

// ---------- global scene state ----------
var W;
var mother, calf;
var droplets = [];
var dropGeo, dropMat;
var nextDropAt = 0;
var MOTHER_DRINK = { start: 3.0, end: 4.8 };

function makeCoatMaterial(tex) {
  var m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0 });
  m.map = tex;
  return m;
}
function setCastShadow(obj) {
  obj.traverse(function (o) {
    if (o.isMesh) o.castShadow = true;
  });
}

function legPhaseFor(animal, leg, t) {
  var off = leg.off;
  if (animal === calf && leg === calf.legs[0] && stumbleMix(t) > 0) {
    off += stumbleGlitch(t) * 0.5;
  }
  return mod(t * GAIT_SPEED + off, 1);
}
function updateLegs(animal, t) {
  for (var i = 0; i < animal.legs.length; i++) {
    var leg = animal.legs[i];
    var p = legPhaseFor(animal, leg, t);
    var pts = legPointsFor(leg, p);
    // keep hooves planted: paw rests on the terrain surface
    var th = terrainHeight(pts[2].x, pts[2].z);
    pts[2].y = th;
    leg.chain.setPoints(pts);
    leg.chain.update();
  }
}
function updateNeck(animal, t) {
  var pts;
  if (animal.drink && t > animal.drink.start && t < animal.drink.end) {
    var target = v3(animal.root.position.x + 0.18, W.waterY + 0.03, 0);
    pts = animal.cfg.neck.map(function (p) {
      return v3(lerp(p.x, target.x, 1), lerp(p.y, target.y, 1), lerp(p.z, target.z, 1));
    });
  } else {
    pts = animal.cfg.neck.map(function (p) { return p.clone(); });
  }
  animal.neckChain.setPoints(pts);
  animal.neckChain.update();
}
function updateHead(animal, t, mix) {
  var target = animal.neckChain.points[animal.cfg.neck.length - 1].clone();
  if (animal === calf && mix > 0) target.y -= 0.30 * mix;
  animal.headG.position.copy(target);
  if (animal.drink && t > animal.drink.start && t < animal.drink.end) {
    animal.headG.rotation.z = -0.8;
  } else {
    animal.headG.rotation.z = 0;
  }
}

function muzzleLocalFor(animal) {
  if (animal === mother) return v3(0.50, -0.12, 0);
  return v3(0.40, -0.09, 0);
}
function getMuzzleWorld(animal) {
  var v = new THREE.Vector3().copy(muzzleLocalFor(animal));
  return animal.headG.localToWorld(v);
}
function checkWaterTouch(t) {
  if (!(mother && mother.drink && t > MOTHER_DRINK.start && t < MOTHER_DRINK.end)) return;
  var mp;
  try { mp = getMuzzleWorld(mother); } catch (e) { return; }
  if (!mp) return;
  if (Math.hypot(mp.x, mp.z) < 1.75 && mp.y < W.waterY + 0.2) {
    var near = null;
    for (var i = 0; i < W.ripples.length; i++) {
      if (Math.hypot(W.ripples[i].x - mp.x, W.ripples[i].z - mp.z) < 0.6) { near = W.ripples[i]; break; }
    }
    if (!near || (t * 1000 - near.t0) > 300) {
      W.spawnRipple(mp.x, mp.z);
    }
  }
}
function spawnDrop(t) {
  if (t < MOTHER_DRINK.end) return;
  if (t > MOTHER_DRINK.end + 1.6) return;
  if (t < nextDropAt) return;
  var mp;
  try { mp = getMuzzleWorld(mother); } catch (e) { return; }
  if (!mp) return;
  var d = { pos: mp.clone().setY(mp.y - 0.05), life: 1.1, maxLife: 1.1, mesh: null };
  var mesh = new THREE.Mesh(dropGeo, dropMat);
  mesh.position.copy(d.pos);
  W.scene.add(mesh);
  d.mesh = mesh;
  droplets.push(d);
  nextDropAt = t + 0.4;
}
function updateDrops(dt) {
  for (var i = droplets.length - 1; i >= 0; i--) {
    var d = droplets[i];
    d.life -= dt;
    if (d.life <= 0) {
      W.scene.remove(d.mesh);
      droplets.splice(i, 1);
      continue;
    }
    d.pos.y -= 1.5 * dt;
    d.mesh.position.copy(d.pos);
    d.mesh.material.opacity = clamp(d.life / d.maxLife, 0, 1);
  }
}

// ---------- input ----------
var mouseDown = false;
window.addEventListener('mousedown', function (e) { mouseDown = true; });
window.addEventListener('mousemove', function (e) {
  if (mouseDown) {
    orbitDrag(e.movementX, e.movementY);
  }
});
window.addEventListener('mouseup', function () { mouseDown = false; });
window.addEventListener('wheel', function (e) { orbitZoom(e.deltaY); }, { passive: true });
window.addEventListener('resize', function () {
  W.renderer.setSize(window.innerWidth, window.innerHeight);
  W.camera.aspect = window.innerWidth / window.innerHeight;
  W.camera.updateProjectionMatrix();
});

// ---------- init ----------
function init() {
  W = initWorld();

  var motherTex = makeCoatTexture(101);
  var calfTex = makeCoatTexture(202);
  MOTHER_CFG.mat = makeCoatMaterial(motherTex);
  CALF_CFG.mat = makeCoatMaterial(calfTex);
  var jointMat = makeSimpleMaterial(0x3a3a3a, 0.85);
  MOTHER_CFG.jointMat = jointMat;
  CALF_CFG.jointMat = jointMat;
  MOTHER_CFG.jointRadius = 0.05;
  CALF_CFG.jointRadius = 0.045;

  mother = buildGiraffe(MOTHER_CFG);
  mother.drink = MOTHER_DRINK;
  calf = buildGiraffe(CALF_CFG);

  setCastShadow(mother.root);
  setCastShadow(calf.root);

  W.scene.add(mother.root);
  W.scene.add(calf.root);

  mother.muzzleMesh = null;
  calf.muzzleMesh = null;
  mother.headG.traverse(function (o) { if (o.isMesh && o.geometry.type === 'BoxGeometry') mother.muzzleMesh = o; });
  calf.headG.traverse(function (o) { if (o.isMesh && o.geometry.type === 'BoxGeometry') calf.muzzleMesh = o; });

  dropGeo = new THREE.IcosahedronGeometry(0.05, 0);
  dropMat = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 1 });

  var clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    try {
    var dt = clock.getDelta();
    var elapsed = clock.elapsedTime;
    var t = sceneTimeNow();

    var mx = pathAt(MOTHER_PATH, t);
    var mcx = pathAt(CALF_PATH, t);
    var yaw = facingAt(t);
    var mix = stumbleMix(t);
    var cz = 0, cyawOff = 0;
    if (mix > 0) {
      cz = -0.30 * mix;
      cyawOff = Math.sin(Math.PI * clamp((t - STUMBLE.t0) / 0.4, 0, 1)) * 0.4 * mix;
    }
    mother.root.position.set(mx, 0, 0);
    mother.root.rotation.y = yaw;
    calf.root.position.set(mcx, 0, cz);
    calf.root.rotation.y = yaw + cyawOff;

    updateLegs(mother, t);
    updateLegs(calf, t);
    updateNeck(mother, t);
    updateNeck(calf, t);

    updateHead(mother, t, mix);
    updateHead(calf, t, mix);

    checkWaterTouch(t);
    spawnDrop(t);

    W.updateWater(t);
    W.scene.updateMatrixWorld();

    updateDrops(dt);

    updateCameraPos(W.camera);

    W.renderer.render(W.scene, W.camera);
    } catch (e) {
      console.log('ANIMATEERR: ' + (e && e.stack ? e.stack : e));
    }
  }
  requestAnimationFrame(animate);
}
init();
