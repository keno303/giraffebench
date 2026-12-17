/* Procedural giraffe waterhole scene - all geometry, textures and animation generated in code. */
(function () {
'use strict';
var T = window.THREE;
if (!T) return;
var params = new URLSearchParams(window.location.search);
var frozen = params.has('freeze');

/* ------------------------------------------------------------------ */
/* constants and small helpers                                         */
/* ------------------------------------------------------------------ */
var DURATION = 20, FPS = 60, NFRAMES = DURATION * FPS, DT = 1 / FPS;
var WATER_LEVEL = -0.25, WATER_R = 3.05;
var TAU = Math.PI * 2;
var YAXIS = new T.Vector3(0, 1, 0), ZAXIS = new T.Vector3(0, 0, 1), XAXIS = new T.Vector3(1, 0, 0);
var ZAXIS_NEG = new T.Vector3(0, 0, -1);

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
function gauss(x, c, w) { var u = (x - c) / w; return Math.exp(-u * u); }
function randGen(seed) {
  var s = seed >>> 0;
  return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function groundHeight(x, z) {
  var h = 0.075 * Math.sin(0.42 * x + 0.31 * z) +
          0.058 * Math.cos(0.35 * x - 0.53 * z) +
          0.032 * Math.sin(0.95 * x + 1.2 * z);
  var r2 = x * x + z * z;
  h -= 0.85 * Math.exp(-r2 / 9.61);
  return h;
}

/* trapezoid velocity profile: starts and ends at rest, constant speed between */
function trap(t, t0, t1, x0, x1, ramp) {
  if (t <= t0) return x0;
  if (t >= t1) return x1;
  ramp = ramp || 0.18;
  var dur = t1 - t0, u = t - t0, a = dur * ramp;
  var v = (x1 - x0) / (dur - a), s;
  if (u < a) s = 0.5 * v * u * u / a;
  else if (u < dur - a) s = 0.5 * v * a + v * (u - a);
  else { var rem = dur - u; s = (x1 - x0) - 0.5 * v * rem * rem / a; }
  return x0 + s;
}

/* normalised integral of a speed-modulation function over an interval */
function profile(t0, t1, fn) {
  var M = 900, tab = new Float32Array(M + 1), total = 0, i;
  for (i = 1; i <= M; i++) {
    var ta = t0 + (i - 1) * (t1 - t0) / M, tb = t0 + i * (t1 - t0) / M;
    total += fn((ta + tb) / 2) * (tb - ta);
    tab[i] = total;
  }
  return function (t) {
    if (t <= t0) return 0;
    if (t >= t1) return 1;
    var f = (t - t0) / (t1 - t0) * M, k = Math.floor(f);
    return lerp(tab[k], tab[k + 1], f - k) / total;
  };
}

/* ------------------------------------------------------------------ */
/* renderer, scene, lights, sky                                        */
/* ------------------------------------------------------------------ */
var renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: frozen });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
document.body.appendChild(renderer.domElement);

var scene = new T.Scene();
scene.fog = new T.Fog(0xb6cedd, 30, 85);

var skyGeo = new T.SphereGeometry(150, 32, 20);
var skyCol = [], sp = skyGeo.attributes.position;
for (var si = 0; si < sp.count; si++) {
  var hy = clamp(sp.getY(si) / 150, -1, 1);
  var c = new T.Color();
  if (hy > 0.0) c.set(0x86b6d2).lerp(new T.Color(0x2f6aa2), Math.pow(hy, 0.65));
  else c.set(0x86b6d2).lerp(new T.Color(0x9c916f), Math.min(1, -hy * 2));
  skyCol.push(c.r, c.g, c.b);
}
skyGeo.setAttribute('color', new T.Float32BufferAttribute(skyCol, 3));
var sky = new T.Mesh(skyGeo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, depthWrite: false, fog: false }));
sky.frustumCulled = false;
scene.add(sky);

scene.add(new T.HemisphereLight(0xc7def0, 0x6b6043, 0.42));
var sun = new T.DirectionalLight(0xffe9c8, 0.80);
sun.position.set(-9, 16, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
sun.shadow.camera.top = 17; sun.shadow.camera.bottom = -17;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 55;
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);
sun.target.position.set(-1, 0, 0);

var camera = new T.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 400);
var camTarget = new T.Vector3(-4.4, 1.65, 0.2);
var curTheta = -0.42, curPhi = 1.16, curRad = 18.5;
var tgtTheta = curTheta, tgtPhi = curPhi, tgtRad = curRad;
function updateCamera() {
  var sp2 = Math.sin(curPhi), cp = Math.cos(curPhi);
  camera.position.set(
    camTarget.x + curRad * sp2 * Math.sin(curTheta),
    camTarget.y + curRad * cp,
    camTarget.z + curRad * sp2 * Math.cos(curTheta));
  camera.lookAt(camTarget);
}
updateCamera();
var dragging = false, lastX = 0, lastY = 0;
var el = renderer.domElement;
el.addEventListener('pointerdown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; el.setPointerCapture(e.pointerId); });
el.addEventListener('pointermove', function (e) {
  if (!dragging) return;
  tgtTheta -= (e.clientX - lastX) * 0.0055;
  tgtPhi = clamp(tgtPhi - (e.clientY - lastY) * 0.0055, 0.22, 1.52);
  lastX = e.clientX; lastY = e.clientY;
});
el.addEventListener('pointerup', function () { dragging = false; });
el.addEventListener('pointercancel', function () { dragging = false; });
el.addEventListener('wheel', function (e) { e.preventDefault(); tgtRad = clamp(tgtRad * Math.exp(e.deltaY * 0.0011), 6, 38); }, { passive: false });
el.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* ------------------------------------------------------------------ */
/* terrain, rocks, grass, trees                                        */
/* ------------------------------------------------------------------ */
var groundGeo = new T.PlaneGeometry(74, 74, 148, 148);
groundGeo.rotateX(-Math.PI / 2);
var gp = groundGeo.attributes.position, gcol = [], rndGrass = randGen(7311);
var cGrass = new T.Color(0x5f7041), cDry = new T.Color(0x948358), cWet = new T.Color(0x5d5946), tmpC = new T.Color();
for (var gi = 0; gi < gp.count; gi++) {
  var gx = gp.getX(gi), gz = gp.getZ(gi), gy = groundHeight(gx, gz);
  gp.setY(gi, gy);
  var n = 0.5 + 0.5 * Math.sin(gx * 0.8 + gz * 1.1) * Math.cos(gz * 0.7 - gx * 0.4);
  tmpC.copy(cGrass).lerp(cDry, clamp(n * 0.75 + rndGrass() * 0.18, 0, 1));
  var rr = Math.sqrt(gx * gx + gz * gz);
  if (rr < 4.0) tmpC.lerp(cWet, (1 - rr / 4.0) * 0.85);
  gcol.push(tmpC.r, tmpC.g, tmpC.b);
}
groundGeo.setAttribute('color', new T.Float32BufferAttribute(gcol, 3));
groundGeo.computeVertexNormals();
var ground = new T.Mesh(groundGeo, new T.MeshLambertMaterial({ vertexColors: true }));
ground.receiveShadow = true;
scene.add(ground);

/* basin under the water */
var basin = new T.Mesh(new T.CircleGeometry(WATER_R * 1.06, 64), new T.MeshLambertMaterial({ color: 0x615c47 }));
basin.rotation.x = -Math.PI / 2;
basin.position.y = -0.78;
scene.add(basin);

var rockMat = new T.MeshPhongMaterial({ color: 0x8b8578, flatShading: true, shininess: 4 });
var grassMatA = new T.MeshLambertMaterial({ color: 0x6f8048, side: T.DoubleSide });
var grassMatB = new T.MeshLambertMaterial({ color: 0x92a05a, side: T.DoubleSide });
var rndDeco = randGen(91234), dummy = new T.Object3D();
var rockGeo = new T.IcosahedronGeometry(1, 0);
for (var rki = 0; rki < 26; rki++) {
  var ang = rndDeco() * TAU, rad = 4.1 + rndDeco() * 17;
  var rx = Math.cos(ang) * rad, rz = Math.sin(ang) * rad;
  var rock = new T.Mesh(rockGeo, rockMat);
  var sc = 0.16 + rndDeco() * 0.35;
  rock.scale.set(sc * (1 + rndDeco()), sc * 0.6, sc * (1 + rndDeco()));
  rock.position.set(rx, groundHeight(rx, rz) + sc * 0.22, rz);
  rock.rotation.set(rndDeco(), rndDeco() * TAU, rndDeco() * 0.4);
  rock.castShadow = true; rock.receiveShadow = true;
  scene.add(rock);
}
var bladeGeo = new T.ConeGeometry(0.045, 1, 3);
bladeGeo.translate(0, 0.5, 0);
var tuftsA = new T.InstancedMesh(bladeGeo, grassMatA, 700);
var tuftsB = new T.InstancedMesh(bladeGeo, grassMatB, 700);
var countA = 0, countB = 0;
for (var gr = 0; gr < 240; gr++) {
  var ga = rndDeco() * TAU, grr = 3.6 + Math.sqrt(rndDeco()) * 18;
  var bx = Math.cos(ga) * grr, bz = Math.sin(ga) * grr, by = groundHeight(bx, bz);
  for (var b = 0; b < 3; b++) {
    dummy.position.set(bx + (rndDeco() - 0.5) * 0.35, by, bz + (rndDeco() - 0.5) * 0.35);
    dummy.rotation.set((rndDeco() - 0.5) * 0.5, rndDeco() * TAU, (rndDeco() - 0.5) * 0.5);
    var hh = 0.18 + rndDeco() * 0.34;
    dummy.scale.set(0.7 + rndDeco() * 0.7, hh, 0.7 + rndDeco() * 0.7);
    dummy.updateMatrix();
    if (rndDeco() < 0.5) tuftsA.setMatrixAt(countA++, dummy.matrix);
    else tuftsB.setMatrixAt(countB++, dummy.matrix);
  }
}
tuftsA.count = countA; tuftsB.count = countB;
scene.add(tuftsA); scene.add(tuftsB);

var trunkMat = new T.MeshLambertMaterial({ color: 0x5b4a35 });
var leafMat = new T.MeshPhongMaterial({ color: 0x4d7046, flatShading: true, shininess: 5 });
[[-15, -10, 1.0], [13, 9, 0.8], [-17, 8, 0.7]].forEach(function (p, idx) {
  var tree = new T.Group();
  var tr = new T.Mesh(new T.CylinderGeometry(0.16 * p[2], 0.3 * p[2], 4.3 * p[2], 7), trunkMat);
  tr.position.y = 2.15 * p[2]; tr.castShadow = true;
  tree.add(tr);
  for (var k = 0; k < 4; k++) {
    var leaf = new T.Mesh(new T.SphereGeometry(1, 10, 7), leafMat);
    leaf.scale.set((1.7 + (k % 2) * 0.5) * p[2], 0.32 * p[2], (1.3 + (k % 3) * 0.3) * p[2]);
    leaf.position.set((k - 1.5) * 0.85 * p[2], (4.0 + (k % 2) * 0.35) * p[2], ((k % 3) - 1) * 0.5 * p[2]);
    leaf.castShadow = true;
    tree.add(leaf);
  }
  tree.position.set(p[0], groundHeight(p[0], p[1]), p[1]);
  tree.rotation.y = idx * 1.7;
  scene.add(tree);
});

/* ------------------------------------------------------------------ */
/* procedural coat textures                                            */
/* ------------------------------------------------------------------ */
function coatTexture(seed, base, patchA, patchB, patches, size) {
  var cv = document.createElement('canvas'); cv.width = cv.height = size;
  var g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  var rr = randGen(seed);
  for (var i = 0; i < patches; i++) {
    var cx = rr() * size, cy = rr() * size, rad = size * (0.019 + rr() * 0.036);
    var verts = 7 + Math.floor(rr() * 4), pts = [];
    for (var j = 0; j < verts; j++) {
      var a = j / verts * TAU, r2 = rad * (0.62 + rr() * 0.72);
      pts.push([Math.cos(a) * r2, Math.sin(a) * r2 * 0.84]);
    }
    for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
      g.beginPath();
      g.moveTo(cx + pts[0][0] + ox * size, cy + pts[0][1] + oy * size);
      for (var j2 = 1; j2 < pts.length; j2++) g.lineTo(cx + pts[j2][0] + ox * size, cy + pts[j2][1] + oy * size);
      g.closePath();
      g.fillStyle = rr() < 0.28 ? patchB : patchA; g.fill();
      g.strokeStyle = 'rgba(59,31,12,0.30)'; g.lineWidth = Math.max(1, size / 240); g.stroke();
    }
  }
  /* hair grain */
  g.globalAlpha = 0.09;
  for (var h = 0; h < 900; h++) {
    var hx = rr() * size, hy = rr() * size;
    g.strokeStyle = rr() < 0.5 ? '#3a2412' : '#fff3d0';
    g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + (rr() - 0.5) * 5, hy + 2 + rr() * 5); g.stroke();
  }
  g.globalAlpha = 1;
  var tex = new T.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}
function texCopy(tex, rx, ry) {
  var t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return t;
}

/* ------------------------------------------------------------------ */
/* tube mesh used for neck                                              */
/* ------------------------------------------------------------------ */
function makeTube(rings, sides, mat) {
  var coords = [], uvs = [], idx = [], k, j;
  for (k = 0; k < rings; k++) for (j = 0; j <= sides; j++) {
    coords.push(0, 0, 0); uvs.push(j / sides, k / (rings - 1));
  }
  for (k = 0; k < rings - 1; k++) for (j = 0; j < sides; j++) {
    var a = k * (sides + 1) + j, b = a + sides + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  var geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  var mesh = new T.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
function updateTube(mesh, pts, r0, r1, squash) {
  var pos = mesh.geometry.attributes.position, sides = pos.count / pts.length - 1;
  var tangent = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), p = new T.Vector3();
  for (var i = 0; i < pts.length; i++) {
    var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    tangent.subVectors(b, a).normalize();
    u.crossVectors(tangent, ZAXIS);
    if (u.lengthSq() < 1e-6) u.crossVectors(tangent, XAXIS);
    u.normalize(); v.crossVectors(ZAXIS, u).normalize();
    var r = lerp(r0, r1, i / (pts.length - 1));
    for (var j = 0; j <= sides; j++) {
      var ang = j / sides * TAU;
      p.copy(pts[i]).addScaledVector(u, Math.cos(ang) * r).addScaledVector(v, Math.sin(ang) * r * squash);
      pos.setXYZ(i * (sides + 1) + j, p.x, p.y, p.z);
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

/* ------------------------------------------------------------------ */
/* giraffe rig                                                          */
/* ------------------------------------------------------------------ */
function makeGiraffe(spec) {
  var rig = new T.Group();
  scene.add(rig);

  var baseTex = coatTexture(spec.seed, spec.base, spec.patch, spec.patch2, spec.patches, 512);
  var bodyMat = new T.MeshLambertMaterial({ map: texCopy(baseTex, 2.2, 1.35) });
  var neckMat = new T.MeshLambertMaterial({ map: texCopy(baseTex, 1.0, 2.6), side: T.DoubleSide });
  var limbMat = new T.MeshLambertMaterial({ map: texCopy(baseTex, 1.0, 1.5) });
  var headMat = new T.MeshLambertMaterial({ map: texCopy(baseTex, 1.0, 1.0) });
  var creamMat = new T.MeshLambertMaterial({ color: spec.cream });
  var hoofMat = new T.MeshLambertMaterial({ color: 0x332b22 });
  var darkMat = new T.MeshLambertMaterial({ color: 0x241a14 });
  var eyeMat = new T.MeshPhongMaterial({ color: 0x3a2113, shininess: 80 });
  var innerEar = new T.MeshLambertMaterial({ color: 0xb98f70 });

  /* torso */
  var torsoGeo = new T.SphereGeometry(1, 34, 22);
  var tp = torsoGeo.attributes.position;
  for (var i = 0; i < tp.count; i++) {
    var x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i);
    var taper = 1 - 0.13 * Math.max(0, -x);
    var hump = 0.10 * gauss(x, 0.42, 0.5);
    tp.setXYZ(i, x * spec.bx, (y * spec.by * taper + hump * Math.max(0, y)), z * spec.bz * taper);
  }
  torsoGeo.computeVertexNormals();
  var torso = new T.Mesh(torsoGeo, bodyMat);
  torso.castShadow = true; torso.receiveShadow = true;
  rig.add(torso);

  /* neck and mane */
  var neck = makeTube(spec.neckSegs + 1, 12, neckMat);
  rig.add(neck);
  var maneMat = new T.MeshLambertMaterial({ color: 0x4b2c17 });
  var mane = makeTube(spec.neckSegs + 1, 6, maneMat);
  rig.add(mane);

  /* head */
  var head = new T.Group();
  var hs = spec.headScale;
  function headPart(geo, mat, x, y, z, sx, sy, sz) {
    var m = new T.Mesh(geo, mat);
    m.position.set(x * hs, y * hs, z * hs);
    m.scale.set(sx * hs, sy * hs, sz * hs);
    m.castShadow = true;
    head.add(m);
    return m;
  }
  var sph = new T.SphereGeometry(1, 14, 10);
  headPart(sph, headMat, 0.16, 0.02, 0, 0.30, 0.23, 0.22);
  headPart(sph, creamMat, 0.44, -0.045, 0, 0.25, 0.155, 0.175);
  headPart(sph, darkMat, 0.655, -0.045, 0, 0.055, 0.065, 0.085);
  for (var s = -1; s <= 1; s += 2) {
    headPart(sph, eyeMat, 0.23, 0.13, s * 0.195, 0.075, 0.075, 0.043);
    headPart(sph, creamMat, 0.24, 0.14, s * 0.207, 0.022, 0.022, 0.012);
    var ear = headPart(sph, headMat, -0.075, 0.28, s * 0.27, 0.16, 0.075, 0.055);
    ear.rotation.z = -0.35; ear.rotation.x = s * 0.3;
    headPart(sph, innerEar, -0.055, 0.285, s * 0.305, 0.11, 0.035, 0.018);
    var oss = headPart(new T.CylinderGeometry(0.045, 0.06, 1, 8), headMat, 0.015, 0.34, s * 0.14, 1, spec.ossLen, 1);
    oss.rotation.z = -0.12;
    headPart(sph, darkMat, 0.02, 0.34 + spec.ossLen * hs * 0.5, s * 0.15, 0.075, 0.055, 0.075);
    headPart(sph, darkMat, 0.60, 0.005, s * 0.115, 0.022, 0.018, 0.014);
  }
  var mouth = headPart(new T.BoxGeometry(1, 1, 1), darkMat, 0.53, -0.125, 0, 0.20, 0.016, 0.10);
  rig.add(head);

  /* legs */
  var legGeo = new T.CylinderGeometry(1, 1, 1, 10);
  var legs = [];
  for (var li = 0; li < 4; li++) {
    var upper = new T.Mesh(legGeo, limbMat);
    var lower = new T.Mesh(legGeo, limbMat);
    var hoof = new T.Mesh(new T.CylinderGeometry(spec.hoofR, spec.hoofR * 1.05, spec.hoofH, 10), hoofMat);
    upper.castShadow = true; lower.castShadow = true; hoof.castShadow = true;
    upper.receiveShadow = true; lower.receiveShadow = true;
    rig.add(upper); rig.add(lower); rig.add(hoof);
    legs.push({ upper: upper, lower: lower, hoof: hoof, state: null });
  }

  /* tail */
  var tail = new T.Group();
  var tailMesh = makeTube(6, 7, limbMat);
  tailMesh.material = limbMat;
  var tailPts = [];
  for (var ti = 0; ti < 6; ti++) tailPts.push(new T.Vector3(-ti * spec.tailLen / 5, -ti * spec.tailLen * 0.26, 0));
  updateTube(tailMesh, tailPts, spec.tailR, spec.tailR * 0.55, 0.9);
  tail.add(tailMesh);
  var tuft = new T.Mesh(new T.SphereGeometry(1, 8, 6), darkMat);
  tuft.scale.set(spec.tailLen * 0.10, spec.tailLen * 0.19, spec.tailLen * 0.10);
  tuft.position.set(-spec.tailLen, -spec.tailLen * 0.26, 0);
  tail.add(tuft);
  tail.position.set(-spec.bx * 0.97, spec.by * 0.12, 0);
  rig.add(tail);

  return { spec: spec, rig: rig, torso: torso, neck: neck, mane: mane, head: head, legs: legs, tail: tail, mouth: mouth };
}

/* ------------------------------------------------------------------ */
/* anatomy / motion specifications                                     */
/* ------------------------------------------------------------------ */
var MOTHER = {
  isCalf: false, seed: 1207, base: '#d2ad71', patch: '#5e3418', patch2: '#7d4a22', patches: 170,
  cream: '#e8d4a8', bx: 1.30, by: 0.62, bz: 0.55,
  bodyY: 2.30, drinkLower: 0.55,
  U: 1.25, L: 1.38, hoofH: 0.18, hoofR: 0.135, legR1: 0.165, legR2: 0.12,
  neckLen: 2.50, neckSegs: 9, neckR0: 0.30, neckR1: 0.165,
  neckBase: [1.05, 0.45], headScale: 1.0, ossLen: 0.24, tailLen: 0.95, tailR: 0.085,
  frontAnchor: [0.95, 0.14], rearAnchor: [-0.92, 0.10], frontZ: 0.44, rearZ: 0.40,
  stride: 0.56, z: 1.15,
  startX: -10.2, drinkX: -2.4, outT: [0.5, 5.7], backT: [11.5, 16.7],
  down: [6.1, 6.6], drinkEnd: 9.2, liftEnd: 10.0, turn1: [10.3, 11.5], turn2: [17.3, 18.5],
  drinkAngles: [1.90, 2.60], muzzleLen: 0.70
};
var CALF = {
  isCalf: true, seed: 5519, base: '#e7d2a6', patch: '#a67440', patch2: '#bf8b54', patches: 230,
  cream: '#f2e1be', bx: 0.88, by: 0.42, bz: 0.36,
  bodyY: 1.55, drinkLower: 0.35,
  U: 0.70, L: 0.98, hoofH: 0.13, hoofR: 0.095, legR1: 0.115, legR2: 0.085,
  neckLen: 1.45, neckSegs: 8, neckR0: 0.205, neckR1: 0.115,
  neckBase: [0.68, 0.32], headScale: 0.72, ossLen: 0.14, tailLen: 0.55, tailR: 0.055,
  frontAnchor: [0.62, 0.10], rearAnchor: [-0.60, 0.08], frontZ: 0.28, rearZ: 0.26,
  stride: 0.39, z: -1.25,
  startX: -12.6, drinkX: -3.1, outT: [0.5, 7.05], backT: [11.6, 18.15],
  down: [7.4, 7.9], drinkEnd: 9.3, liftEnd: 10.05, turn1: [10.35, 11.6], turn2: [18.15, 19.1],
  drinkAngles: [2.10, 2.80], muzzleLen: 0.50
};

function motherX(t) {
  if (t <= MOTHER.outT[0]) return MOTHER.startX;
  if (t < MOTHER.outT[1]) return trap(t, MOTHER.outT[0], MOTHER.outT[1], MOTHER.startX, MOTHER.drinkX, 0.16);
  if (t < MOTHER.backT[0]) return MOTHER.drinkX;
  if (t < MOTHER.backT[1]) return trap(t, MOTHER.backT[0], MOTHER.backT[1], MOTHER.drinkX, MOTHER.startX, 0.16);
  return MOTHER.startX;
}
var calfStumbleFn = function (t) {
  return 1 - 0.78 * gauss(t, 3.25, 0.23) + 0.30 * gauss(t, 3.78, 0.30);
};
var calfOutP = profile(CALF.outT[0], CALF.outT[1], calfStumbleFn);
var calfBackFn = function (t) { return 1 - 0.33 * gauss(t, 15.1, 0.28); };
var calfBackP = profile(CALF.backT[0], CALF.backT[1], calfBackFn);
function calfX(t) {
  if (t <= CALF.outT[0]) return CALF.startX;
  if (t < CALF.outT[1]) return CALF.startX + (CALF.drinkX - CALF.startX) * calfOutP(t);
  if (t < CALF.backT[0]) return CALF.drinkX;
  if (t < CALF.backT[1]) return CALF.drinkX + (CALF.startX - CALF.drinkX) * calfBackP(t);
  return CALF.startX;
}
function yawAt(t, s) {
  if (t < s.turn1[0]) return 0;
  if (t < s.turn1[1]) return Math.PI * smooth((t - s.turn1[0]) / (s.turn1[1] - s.turn1[0]));
  if (t < s.turn2[0]) return Math.PI;
  if (t < s.turn2[1]) return Math.PI * (1 + smooth((t - s.turn2[0]) / (s.turn2[1] - s.turn2[0])));
  return TAU;
}
function drinkAt(t, s) {
  var d = 0;
  if (t >= s.down[0] && t < s.down[1]) d = smooth((t - s.down[0]) / (s.down[1] - s.down[0]));
  else if (t >= s.down[1] && t < s.drinkEnd) d = 1;
  else if (t >= s.drinkEnd && t < s.liftEnd) d = 1 - smooth((t - s.drinkEnd) / (s.liftEnd - s.drinkEnd));
  if (d > 0.985) d += 0.013 * Math.sin((t - s.down[1]) * 7.0);
  return clamp(d, 0, 1);
}
function isWalking(t, s) {
  if (t > s.outT[0] + 0.08 && t < s.outT[1] - 0.08) return true;
  if (t > s.backT[0] + 0.08 && t < s.backT[1] - 0.08) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* precomputed animation frames                                        */
/* ------------------------------------------------------------------ */
function solveIK(S, A, U, L, bendSign, fwd, out) {
  var dx = A.x - S.x, dy = A.y - S.y, dz = A.z - S.z;
  var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  var maxD = U + L - 0.004, minD = Math.abs(U - L) + 0.03;
  if (dist > maxD) { var k = maxD / dist; A.x = S.x + dx * k; A.y = S.y + dy * k; A.z = S.z + dz * k; dist = maxD; }
  if (dist < minD) { var k2 = minD / Math.max(dist, 1e-5); A.x = S.x + dx * k2; A.y = S.y + dy * k2; A.z = S.z + dz * k2; dist = minD; }
  var ux = (A.x - S.x) / dist, uy = (A.y - S.y) / dist, uz = (A.z - S.z) / dist;
  var a = (U * U - L * L + dist * dist) / (2 * dist);
  var h = Math.sqrt(Math.max(0, U * U - a * a));
  var bx = fwd.x * bendSign, by = fwd.y * bendSign, bz = fwd.z * bendSign;
  var dot = bx * ux + by * uy + bz * uz;
  bx -= ux * dot; by -= uy * dot; bz -= uz * dot;
  var bl = Math.sqrt(bx * bx + by * by + bz * bz);
  if (bl < 1e-5) { bx = 0; by = 0; bz = 1; bl = 1; }
  bx /= bl; by /= bl; bz /= bl;
  out.S.set(S.x, S.y, S.z);
  out.K.set(S.x + ux * a + bx * h, S.y + uy * a + by * h, S.z + uz * a + bz * h);
  out.A.set(A.x, A.y, A.z);
}

function buildFrames(giraffe) {
  var s = giraffe.spec, frames = new Array(NFRAMES);
  var legState = [];
  var gait = 0, prevX = null;
  for (var fi = 0; fi < NFRAMES; fi++) {
    var t = fi * DT;
    var x = s.isCalf ? calfX(t) : motherX(t);
    if (prevX !== null) gait += Math.abs(x - prevX);
    prevX = x;
    var yaw = yawAt(t, s), d = drinkAt(t, s), qYaw = new T.Quaternion().setFromAxisAngle(YAXIS, yaw);
    var fwd = XAXIS.clone().applyQuaternion(qYaw);
    var lat = ZAXIS.clone().applyQuaternion(qYaw);
    var bob = 0, pitch = 0, dip = 0, jerk = 0, roll = 0;
    if (isWalking(t, s)) {
      bob = 0.032 * Math.sin(gait * TAU / 1.12);
      pitch = 0.016 * Math.sin(gait * TAU / 1.12 + 1.1);
    }
    if (s.isCalf) {
      var st = gauss(t, 3.25, 0.22), rec = gauss(t, 3.72, 0.27), st2 = gauss(t, 15.1, 0.24);
      dip += -0.21 * st + 0.07 * rec - 0.11 * st2;
      pitch += -0.31 * st + 0.09 * rec - 0.11 * st2;
      roll += 0.14 * st - 0.05 * rec;
      jerk = 0.46 * st + 0.14 * st2;
    }
    pitch += -0.052 * d;
    var root = new T.Vector3(x, groundHeight(x, s.z) + s.bodyY + bob + dip - d * s.drinkLower, s.z);
    var qPitch = new T.Quaternion().setFromAxisAngle(ZAXIS, pitch);
    var qRoll = new T.Quaternion().setFromAxisAngle(XAXIS, roll);
    var q = qYaw.clone().multiply(qPitch).multiply(qRoll), qInv = q.clone().invert();

    /* neck points (body local) */
    var npts = [], p = new T.Vector3(s.neckBase[0], s.neckBase[1], 0);
    var seg = s.neckLen / s.neckSegs;
    npts.push(p.clone());
    for (var ni = 0; ni < s.neckSegs; ni++) {
      var u = ni / (s.neckSegs - 1);
      var upright = 0.17 + 0.20 * u + jerk * (1 - u);
      var downAng = lerp(s.drinkAngles[0], s.drinkAngles[1], u);
      var ang = lerp(upright, downAng, smooth(d));
      var sway = 0.035 * Math.sin(t * 1.9 + ni * 0.55);
      p = p.clone().add(new T.Vector3(Math.sin(ang) * seg, Math.cos(ang) * seg, sway));
      npts.push(p.clone());
    }
    var tipLocal = npts[npts.length - 1];
    var mdirL = new T.Vector3(1, -0.10, 0).lerp(new T.Vector3(0.18, -0.98, 0), smooth(d)).normalize();
    if (s.isCalf) mdirL.y -= 0.05 * jerk;
    mdirL.normalize();
    var mMat = new T.Matrix4().makeBasis(mdirL, ZAXIS.clone().cross(mdirL).normalize(), ZAXIS);
    var headQ = new T.Quaternion().setFromRotationMatrix(mMat);
    var mouthLocal = tipLocal.clone().addScaledVector(mdirL, s.muzzleLen * 0.92);
    var mouthWorld = mouthLocal.clone().applyQuaternion(q).add(root);

    /* legs */
    var legData = [];
    var linSpeed = fi > 0 ? (x - (s.isCalf ? calfX((fi - 1) * DT) : motherX((fi - 1) * DT))) / DT : 0;
    var turnSpeed = fi > 0 ? Math.abs(yaw - yawAt((fi - 1) * DT, s)) / DT * (s.isCalf ? 0.75 : 1.05) : 0;
    var speed = Math.sqrt(linSpeed * linSpeed + turnSpeed * turnSpeed);
    for (var li = 0; li < 4; li++) {
      var blend = smooth((t - ((s.isCalf ? 19.15 : 18.9) + li * 0.05)) / 0.45);
      var front = li < 2, side = (li % 2 === 0) ? -1 : 1;
      var anchor = front ? s.frontAnchor : s.rearAnchor;
      var A0 = new T.Vector3(anchor[0], anchor[1], side * (front ? s.frontZ : s.rearZ));
      var S = A0.clone().applyQuaternion(q).add(root);
      var zOff = (front ? s.frontZ : s.rearZ) + (front ? 0.10 + 0.32 * d : 0.07);
      var localTarget = new T.Vector3(anchor[0] + (front ? 0.10 + 0.22 * d : -0.08), 0, side * zOff);
      var desired = localTarget.clone().applyQuaternion(qYaw).add(new T.Vector3(root.x, 0, root.z));
      desired.y = groundHeight(desired.x, desired.z) + s.hoofH * 0.5;
      var canonical = new T.Vector3(anchor[0] + (front ? 0.10 : -0.08), 0, side * ((front ? s.frontZ + 0.10 : s.rearZ + 0.07)));
      canonical.applyQuaternion(qYaw).add(new T.Vector3(root.x, 0, root.z));
      canonical.y = groundHeight(canonical.x, canonical.z) + s.hoofH * 0.5;

      var st8 = legState[li];
      if (!st8) {
        st8 = { plant: desired.clone(), mode: 0, sx: desired.x, sz: desired.z, ex: desired.x, ez: desired.z, ey: desired.y, u: 0, dur: 0.4, lift: 0.2 };
        legState[li] = st8;
      }
      var dh = Math.sqrt((S.x - st8.plant.x) * (S.x - st8.plant.x) + (S.z - st8.plant.z) * (S.z - st8.plant.z));
      var dd = Math.sqrt((desired.x - st8.plant.x) * (desired.x - st8.plant.x) + (desired.z - st8.plant.z) * (desired.z - st8.plant.z));
      var threshold = s.stride * (front ? (li === 0 ? 1.0 : 0.88) : (li === 2 ? 0.94 : 0.82));
      if (st8.mode === 0 && dh > threshold && speed > 0.05 && blend < 0.5) {
        st8.mode = 1; st8.u = 0; st8.sx = st8.plant.x; st8.sz = st8.plant.z;
        st8.ex = desired.x; st8.ez = desired.z; st8.ey = desired.y;
        st8.dur = clamp(threshold / Math.max(0.5, speed * 0.85), 0.26, 0.55);
        st8.lift = (s.isCalf ? 0.11 : 0.18) + speed * 0.045;
      }
      var landed = false;
      if (st8.mode === 1) {
        st8.u += DT / st8.dur;
        var uu = smooth(st8.u);
        var nx = lerp(st8.sx, st8.ex, uu), nz = lerp(st8.sz, st8.ez, uu);
        st8.plant.set(nx, lerp(st8.plant.y, st8.ey, uu) + st8.lift * Math.sin(Math.PI * st8.u), nz);
        if (st8.u >= 1) {
          st8.mode = 0;
          st8.plant.set(st8.ex, groundHeight(st8.ex, st8.ez) + s.hoofH * 0.5, st8.ez);
          landed = true;
        }
      }
      if (blend > 0 && blend < 1 && st8.mode === 0) {
        var dcan = Math.sqrt((canonical.x - st8.plant.x) * (canonical.x - st8.plant.x) + (canonical.z - st8.plant.z) * (canonical.z - st8.plant.z));
        if (dcan > 0.015) {
          st8.mode = 1; st8.u = 0;
          st8.sx = st8.plant.x; st8.sz = st8.plant.z;
          st8.ex = canonical.x; st8.ez = canonical.z; st8.ey = canonical.y;
          st8.dur = 0.3; st8.lift = s.isCalf ? 0.09 : 0.12;
        }
      }
      if (blend >= 1 && st8.mode === 0) st8.plant.copy(canonical);
      var F = st8.plant.clone();
      var ankle = F.clone().add(new T.Vector3(0, s.hoofH * 0.55, 0));
      var joint = { S: new T.Vector3(), K: new T.Vector3(), A: new T.Vector3() };
      solveIK(S, ankle, s.U, s.L, front ? -1 : 1, fwd, joint);
      var hoofUp = joint.A.clone().sub(F).normalize();
      legData.push({
        S: joint.S.clone().applyQuaternion(qInv).sub(root.clone().applyQuaternion(qInv)),
        K: joint.K.clone().applyQuaternion(qInv).sub(root.clone().applyQuaternion(qInv)),
        A: joint.A.clone().applyQuaternion(qInv).sub(root.clone().applyQuaternion(qInv)),
        F: F.clone().applyQuaternion(qInv).sub(root.clone().applyQuaternion(qInv)),
        up: hoofUp.applyQuaternion(qInv),
        landed: landed,
        plantWorld: F.clone(), swinging: st8.mode === 1,
        landX: st8.plant.x, landZ: st8.plant.z,
        inWater: groundHeight(st8.plant.x, st8.plant.z) < WATER_LEVEL - 0.04
      });
    }
    frames[fi] = {
      root: root, q: q, d: d, mouthWorld: mouthWorld, mouthLocal: mouthLocal,
      neckPts: npts, headPos: tipLocal.clone(), headQ: headQ, legs: legData,
      tailPhase: t * (s.isCalf ? 4.1 : 2.8), drink: d, time: t
    };
  }
  return frames;
}

var mother = makeGiraffe(MOTHER);
var calf = makeGiraffe(CALF);
var motherFrames = buildFrames(mother);
var calfFrames = buildFrames(calf);

/* ------------------------------------------------------------------ */
/* water surface with ripples                                           */
/* ------------------------------------------------------------------ */
var WRINGS = 34, WSEGS = 72;
var waterGeo = new T.BufferGeometry(), wpos = [], wuv = [], widx = [];
var waterXZ = [];
for (var wi = 0; wi < WRINGS; wi++) for (var wj = 0; wj <= WSEGS; wj++) {
  var rr = WATER_R * wi / (WRINGS - 1), aa = wj / WSEGS * TAU;
  var wx = Math.cos(aa) * rr, wz = Math.sin(aa) * rr;
  wpos.push(wx, WATER_LEVEL, wz); wuv.push(wj / WSEGS * 3, wi / (WRINGS - 1) * 3);
  waterXZ.push(wx, wz);
}
for (var wi2 = 0; wi2 < WRINGS - 1; wi2++) for (var wj2 = 0; wj2 < WSEGS; wj2++) {
  var a2 = wi2 * (WSEGS + 1) + wj2, b2 = a2 + WSEGS + 1;
  widx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1);
}
waterGeo.setAttribute('position', new T.Float32BufferAttribute(wpos, 3));
waterGeo.setAttribute('uv', new T.Float32BufferAttribute(wuv, 2));
waterGeo.setIndex(widx);
var waterMat = new T.MeshPhongMaterial({
  color: 0x25596b, specular: 0xdaf2f0, shininess: 110,
  transparent: true, opacity: 0.89, side: T.DoubleSide
});
var water = new T.Mesh(waterGeo, waterMat);
water.receiveShadow = true;
scene.add(water);

var ripples = [];
function addRipple(x, z, strength) {
  if (Math.sqrt(x * x + z * z) > WATER_R - 0.1) return;
  ripples.push({ x: x, z: z, t0: simTime, a: strength });
  if (ripples.length > 36) ripples.shift();
}
function updateWater(t) {
  var pa = waterGeo.attributes.position;
  for (var i = 0; i < waterXZ.length / 2; i++) {
    var x = waterXZ[i * 2], z = waterXZ[i * 2 + 1], h = 0;
    h += 0.012 * Math.sin(x * 2.6 + t * 1.7) * Math.cos(z * 2.2 - t * 1.2);
    h += 0.008 * Math.sin((x + z) * 4.1 - t * 2.6);
    for (var k = 0; k < ripples.length; k++) {
      var rp = ripples[k], age = t - rp.t0;
      if (age < 0 || age > 2.2) continue;
      var dx = x - rp.x, dz = z - rp.z, dist = Math.sqrt(dx * dx + dz * dz);
      var front = age * 1.65;
      var env = Math.exp(-Math.pow((dist - front) / 0.75, 2));
      if (env < 0.01) continue;
      h += rp.a * env * Math.sin((dist - front) * 10) * Math.exp(-age * 0.8) / (1 + dist * 0.25);
    }
    pa.setY(i, WATER_LEVEL + h);
  }
  pa.needsUpdate = true;
  waterGeo.computeVertexNormals();
  ripples = ripples.filter(function (r) { return t - r.t0 < 2.2; });
}

/* drips */
var drips = [], dripGeo = new T.SphereGeometry(1, 7, 6);
var dripMat = new T.MeshPhongMaterial({ color: 0xdaf3f7, transparent: true, opacity: 0.94, shininess: 100 });
for (var di = 0; di < 34; di++) {
  var dm = new T.Mesh(dripGeo, dripMat);
  dm.visible = false; dm.scale.setScalar(0.072);
  scene.add(dm);
  drips.push({ mesh: dm, active: false, v: new T.Vector3(), p: new T.Vector3() });
}
function spawnDrip(p) {
  for (var i = 0; i < drips.length; i++) {
    var d = drips[i];
    if (!d.active) {
      d.active = true; d.p.copy(p);
      d.p.x += (Math.random() - 0.5) * 0.10; d.p.z += (Math.random() - 0.5) * 0.10;
      d.v.set(0.10 + Math.random() * 0.16, -0.15 - Math.random() * 0.2, (Math.random() - 0.5) * 0.08);
      d.mesh.visible = true; d.mesh.position.copy(d.p);
      return;
    }
  }
}
function updateDrips(t, dt) {
  for (var i = 0; i < drips.length; i++) {
    var d = drips[i];
    if (!d.active) continue;
    d.v.y -= 3.6 * dt;
    d.p.addScaledVector(d.v, dt);
    d.mesh.position.copy(d.p);
    var floor = Math.sqrt(d.p.x * d.p.x + d.p.z * d.p.z) < WATER_R ? WATER_LEVEL : groundHeight(d.p.x, d.p.z);
    if (d.p.y < floor) {
      d.active = false; d.mesh.visible = false;
      if (Math.sqrt(d.p.x * d.p.x + d.p.z * d.p.z) < WATER_R - 0.1) addRipple(d.p.x, d.p.z, 0.09);
    }
  }
}

/* ------------------------------------------------------------------ */
/* animation state & render loop                                       */
/* ------------------------------------------------------------------ */
var simTime = 0, lastFrame = -1, lastDrip = -1, lastSip = -1, lastCalfSip = -1;
var qTmp = new T.Quaternion(), dirTmp = new T.Vector3(), midTmp = new T.Vector3();
var UP = new T.Vector3(0, 1, 0);

function applyAnimal(g, frames) {
  var f = frames[Math.min(NFRAMES - 1, Math.floor(simTime * FPS))];
  g.rig.position.copy(f.root);
  g.rig.quaternion.copy(f.q);
  updateTube(g.neck, f.neckPts, g.spec.neckR0, g.spec.neckR1, 0.86);
  var manePts = [];
  for (var mi = 0; mi < f.neckPts.length; mi++) {
    var q0 = f.neckPts[Math.max(0, mi - 1)], q1 = f.neckPts[Math.min(f.neckPts.length - 1, mi + 1)];
    var ddx = q1.x - q0.x, ddy = q1.y - q0.y, dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
    var off = lerp(g.spec.neckR0, g.spec.neckR1, mi / (f.neckPts.length - 1)) * 0.94;
    manePts.push(new T.Vector3(f.neckPts[mi].x - ddy / dl * off, f.neckPts[mi].y + ddx / dl * off, f.neckPts[mi].z));
  }
  updateTube(g.mane, manePts, 0.036 * g.spec.headScale, 0.022 * g.spec.headScale, 0.65);
  g.head.position.copy(f.headPos);
  g.head.quaternion.copy(f.headQ);
  g.tail.rotation.set(0.10 * Math.sin(f.tailPhase), 0.16 * Math.sin(f.tailPhase * 0.63), 0.20 * Math.sin(f.tailPhase + 0.8));
  for (var i = 0; i < 4; i++) {
    var ld = f.legs[i], lg = g.legs[i];
    dirTmp.subVectors(ld.K, ld.S);
    var len1 = dirTmp.length();
    lg.upper.position.copy(midTmp.addVectors(ld.S, ld.K).multiplyScalar(0.5));
    lg.upper.quaternion.setFromUnitVectors(UP, dirTmp.clone().normalize());
    lg.upper.scale.set(g.spec.legR1, len1 * 0.995, g.spec.legR1);
    dirTmp.subVectors(ld.A, ld.K);
    var len2 = dirTmp.length();
    lg.lower.position.copy(midTmp.addVectors(ld.K, ld.A).multiplyScalar(0.5));
    lg.lower.quaternion.setFromUnitVectors(UP, dirTmp.clone().normalize());
    lg.lower.scale.set(g.spec.legR2, len2 * 0.995, g.spec.legR2);
    lg.hoof.position.copy(ld.F);
    lg.hoof.quaternion.setFromUnitVectors(UP, ld.up);
  }
  return f;
}

var debugTime = null;
if (params.has('t')) debugTime = parseFloat(params.get('t')) || 0;
function diagnostics() {
  var slip = 0, penetrations = 0, worst = 0, seam = 0, slipAt = 0;
  [[mother, motherFrames], [calf, calfFrames]].forEach(function (pair) {
    var fr = pair[1], s = pair[0].spec;
    for (var i = 1; i < fr.length; i++) {
      for (var k = 0; k < 4; k++) {
        var l = fr[i].legs[k], prev = fr[i - 1].legs[k];
        if (!l.swinging && !prev.swinging) {
          var dx = l.plantWorld.x - prev.plantWorld.x, dz = l.plantWorld.z - prev.plantWorld.z;
          var sl = Math.sqrt(dx * dx + dz * dz);
          if (sl > slip) { slip = sl; slipAt = i * DT; }
        }
        var diff = l.plantWorld.y - s.hoofH * 0.5 - groundHeight(l.plantWorld.x, l.plantWorld.z);
        if (diff < -0.002) { penetrations++; worst = Math.min(worst, diff); }
      }
    }
    var a = fr[0], b = fr[fr.length - 1];
    var sr = a.root.distanceTo(b.root), sq = a.q.angleTo(b.q), sl2 = 0;
    for (var j = 0; j < 4; j++) sl2 += a.legs[j].F.distanceTo(b.legs[j].F);
    seam += sr + sq + sl2;
    if (params.has('diag2')) console.log('SEAM ' + (pair[0].spec.isCalf ? 'calf' : 'mother') + ' ' + sr.toFixed(4) + ' ' + sq.toFixed(4) + ' ' + sl2.toFixed(4));
  });
  return { maxSlip: +slip.toFixed(5), slipAt: +slipAt.toFixed(2), penetrations: penetrations, worstPenetration: +worst.toFixed(4), loopSeam: +seam.toFixed(4) };
}
if (params.has('diag')) console.log('DIAG ' + JSON.stringify(diagnostics()));

window.__sceneDebug = {
  diagnostics: diagnostics,
  setTime: function (t) { debugTime = t; },
  clearTime: function () { debugTime = null; },
  info: function () {
    return { time: simTime, ripples: ripples.length, drips: drips.filter(function (d) { return d.active; }).length,
      mother: mother.rig.position.toArray(), calf: calf.rig.position.toArray() };
  }
};

var clock = new T.Clock();
var frozenTicks = frozen ? 4 : Infinity;
function animate() {
  if (frozenTicks > 0) { frozenTicks--; requestAnimationFrame(animate); }
  var dtReal = Math.min(clock.getDelta(), 0.05);
  if (debugTime !== null) simTime = ((debugTime % DURATION) + DURATION) % DURATION;
  else simTime = (simTime + dtReal) % DURATION;

  var fi = Math.floor(simTime * FPS);
  var mf = applyAnimal(mother, motherFrames);
  var cf = applyAnimal(calf, calfFrames);

  /* water contacts from feet */
  if (fi !== lastFrame) {
    [mf, cf].forEach(function (f) {
      f.legs.forEach(function (l) {
        if (l.landed && l.inWater) addRipple(l.landX, l.landZ, 0.12);
      });
    });
    /* muzzle sipping */
    if (mf.d > 0.9 && Math.floor(simTime / 0.22) !== lastSip) {
      lastSip = Math.floor(simTime / 0.22);
      addRipple(mf.mouthWorld.x, mf.mouthWorld.z, 0.10);
    }
    if (cf.d > 0.9 && Math.floor(simTime / 0.27) !== lastCalfSip) {
      lastCalfSip = Math.floor(simTime / 0.27);
      addRipple(cf.mouthWorld.x, cf.mouthWorld.z, 0.08);
    }
    /* drips while mother raises head */
    if (mf.time >= 9.15 && mf.time <= 10.45 && fi % 4 === 0 && fi !== lastDrip) {
      lastDrip = fi;
      spawnDrip(mf.mouthWorld);
    }
    lastFrame = fi;
  }
  updateDrips(simTime, dtReal);
  updateWater(simTime);

  if (frozen) { curTheta = tgtTheta; curPhi = tgtPhi; curRad = tgtRad; }
  else {
    curTheta += (tgtTheta - curTheta) * 0.12;
    curPhi += (tgtPhi - curPhi) * 0.12;
    curRad += (tgtRad - curRad) * 0.12;
  }
  updateCamera();
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
})();
