/* scene.js — Three.js rendering for the giraffe waterhole scene.
 * All geometry, textures and animation are generated in code.
 * Depends on: THREE (r147 global), THREE.OrbitControls, GCore (core.js).
 */
(function () {
'use strict';

var C = window.GCore;
var U = C.utils;
var LOOP = C.LOOP, WATER_Y = C.WATER_Y;

// ---------------------------------------------------------------- renderer
var canvas = document.getElementById('scene');
var renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.title = 'WEBGL-ERR';
  return;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

var scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9cdb2, 42, 130);

var camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(8.2, 4.6, 10.2);

var controls = new THREE.OrbitControls(camera, canvas);
controls.target.set(0, 1.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.rotateSpeed = 0.55;
controls.enablePan = false;
controls.minDistance = 4.5;
controls.maxDistance = 42;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

// ---------------------------------------------------------------- lights & sky
var SUN_DIR = U.vnorm([14, 22, -8]);
var sun = new THREE.DirectionalLight(0xfff1dc, 1.28);
sun.position.set(SUN_DIR[0] * 30, SUN_DIR[1] * 30, SUN_DIR[2] * 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbdd2e4, 0x8a744d, 0.6));

var skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uSunDir: { value: new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]) } },
  vertexShader: [
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = normalize(position);',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n'),
  fragmentShader: [
    'uniform vec3 uSunDir;',
    'varying vec3 vDir;',
    'void main() {',
    '  float h = vDir.y;',
    '  vec3 zenith = vec3(0.33, 0.53, 0.78);',
    '  vec3 horizon = vec3(0.88, 0.83, 0.71);',
    '  vec3 ground = vec3(0.72, 0.66, 0.55);',
    '  vec3 col = h >= 0.0 ? mix(horizon, zenith, pow(h, 0.58)) : mix(horizon, ground, min(-h * 4.0, 1.0));',
    '  float s = pow(max(dot(vDir, uSunDir), 0.0), 70.0);',
    '  col += vec3(1.0, 0.88, 0.66) * s * 0.55;',
    '  float s2 = pow(max(dot(vDir, uSunDir), 0.0), 6.0);',
    '  col += vec3(0.9, 0.75, 0.5) * s2 * 0.10;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n')
});
var sky = new THREE.Mesh(new THREE.SphereGeometry(220, 24, 16), skyMat);
scene.add(sky);

// ---------------------------------------------------------------- terrain
function makeGroundTexture() {
  var c = document.createElement('canvas');
  c.width = c.height = 256;
  var g = c.getContext('2d');
  g.fillStyle = '#9a8a62';
  g.fillRect(0, 0, 256, 256);
  var rng = U.makeRng(1234);
  for (var i = 0; i < 5200; i++) {
    var v = rng();
    g.fillStyle = v < 0.5 ? 'rgba(70,58,38,0.10)' : 'rgba(215,200,160,0.08)';
    var r = 0.6 + rng() * 2.2;
    g.beginPath();
    g.arc(rng() * 256, rng() * 256, r, 0, 6.2832);
    g.fill();
  }
  for (var j = 0; j < 26; j++) {
    g.fillStyle = 'rgba(120,102,66,0.10)';
    g.beginPath();
    g.ellipse(rng() * 256, rng() * 256, 8 + rng() * 26, 6 + rng() * 18, rng() * 3.14, 0, 6.2832);
    g.fill();
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(11, 11);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

(function buildTerrain() {
  var SIZE = 70, SEG = 150;
  var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  var pos = geo.attributes.position;
  var colors = new Float32Array(pos.count * 3);
  var col = new THREE.Color();
  var grass = new THREE.Color(0xa8925a);
  var dirt = new THREE.Color(0x8a6f4a);
  var mud = new THREE.Color(0x5d4a33);
  var silt = new THREE.Color(0x453a28);
  var trail = new THREE.Color(0xb5a37b);
  var tmp = new THREE.Color();
  for (var i = 0; i < pos.count; i++) {
    var x = pos.getX(i), z = pos.getZ(i);
    var h = C.terrainH(x, z);
    pos.setY(i, h);
    var r = Math.sqrt(x * x + z * z);
    // base: dry grass <-> dirt patches
    var patch = U.fbm(x * 0.16 + 41.2, z * 0.16 + 17.9);
    col.copy(grass).lerp(dirt, U.smoothstep(0.35, 0.75, patch));
    // higher ground browner
    col.lerp(dirt, U.smoothstep(12, 26, r) * 0.5);
    // muddy shore around the waterhole
    col.lerp(mud, U.smoothstep(6.4, 4.6, r) * 0.85);
    // submerged silt
    if (h < WATER_Y + 0.06) col.lerp(silt, U.smoothstep(WATER_Y + 0.06, WATER_Y - 0.25, h));
    // worn trail along the paths
    var d = C.pathDistAt(x, z);
    col.lerp(trail, (1 - U.smoothstep(0.7, 1.7, d)) * 0.55);
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  var mat = new THREE.MeshStandardMaterial({
    map: makeGroundTexture(), vertexColors: true, roughness: 1.0, metalness: 0.0
  });
  var mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
})();

// ---------------------------------------------------------------- water
var waterUniforms = {
  uRipples: { value: [] },
  uRippleCount: { value: 0 },
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]) }
};
for (var wi = 0; wi < 24; wi++) waterUniforms.uRipples.value.push(new THREE.Vector4(0, 0, 0, 0));

var waterMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: waterUniforms,
  vertexShader: [
    'varying vec3 vW;',
    'void main() {',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n'),
  fragmentShader: [
    'uniform vec4 uRipples[24];',
    'uniform int uRippleCount;',
    'uniform float uTime;',
    'uniform vec3 uSunDir;',
    'varying vec3 vW;',
    'void main() {',
    '  vec2 p = vW.xz;',
    '  vec2 grad = vec2(0.0);',
    '  float wsum = 0.0;',
    // gentle ambient waves (periodic with the loop)
    '  vec2 d1 = vec2(1.7, 0.6);',
    '  vec2 d2 = vec2(-0.8, 1.5);',
    '  vec2 d3 = vec2(0.4, -2.2);',
    '  float w1 = dot(p, d1) + uTime * 0.98;',
    '  float w2 = dot(p, d2) + uTime * 1.64;',
    '  float w3 = dot(p, d3) + uTime * 2.29;',
    '  grad += 0.020 * d1 * cos(w1);',
    '  grad += 0.016 * d2 * cos(w2);',
    '  grad += 0.010 * d3 * cos(w3);',
    // touch ripples
    '  for (int i = 0; i < 24; i++) {',
    '    if (i >= uRippleCount) break;',
    '    vec4 rp = uRipples[i];',
    '    float age = rp.z;',
    '    float amp = rp.w;',
    '    vec2 dv = p - rp.xy;',
    '    float r = length(dv);',
    '    float front = age * 1.45;',
    '    if (r < front + 0.6 && age < 2.4) {',
    '      float env = exp(-age * 1.45) * exp(-r * 0.72) * amp;',
    '      float ph = r * 15.0 - age * 10.5;',
    '      float wv = sin(ph);',
    '      float dhdr = env * (15.0 * cos(ph) - 0.72 * sin(ph));',
    '      vec2 dir = r > 1e-3 ? dv / r : vec2(0.0);',
    '      grad += dir * dhdr * 0.30;',
    '      wsum += wv * env;',
    '    }',
    '  }',
    '  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);',
    '  float depthMix = smoothstep(4.6, 1.2, length(p));',
    '  vec3 deep = vec3(0.035, 0.115, 0.135);',
    '  vec3 shallow = vec3(0.14, 0.27, 0.25);',
    '  vec3 base = mix(shallow, deep, depthMix);',
    '  vec3 skyRef = vec3(0.55, 0.69, 0.84);',
    '  vec3 col = mix(base, skyRef, fres * 0.55);',
    '  vec3 H = normalize(uSunDir + V);',
    '  float spec = pow(max(dot(n, H), 0.0), 130.0);',
    '  col += vec3(1.0, 0.95, 0.8) * spec * 1.0;',
    '  col += vec3(0.85, 0.92, 1.0) * max(wsum, 0.0) * 0.22;',
    '  gl_FragColor = vec4(col, 0.90);',
    '}'
  ].join('\n')
});
var water = new THREE.Mesh(new THREE.CircleGeometry(4.9, 72), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_Y;
scene.add(water);

// ---------------------------------------------------------------- coat textures
function makeCoatTexture(o) {
  var c = document.createElement('canvas');
  c.width = c.height = 512;
  var g = c.getContext('2d');
  var rng = U.makeRng(o.seed);
  g.fillStyle = o.base;
  g.fillRect(0, 0, 512, 512);
  // mottling
  for (var i = 0; i < 800; i++) {
    g.fillStyle = o.mottle;
    g.globalAlpha = 0.05 + rng() * 0.05;
    g.beginPath();
    g.ellipse(rng() * 512, rng() * 512, 4 + rng() * 16, 3 + rng() * 12, rng() * 3.14, 0, 6.2832);
    g.fill();
  }
  g.globalAlpha = 1;
  // spots on a jittered grid
  var cells = o.grid, cw = 512 / cells;
  for (var gy = 0; gy < cells; gy++) {
    for (var gx = 0; gx < cells; gx++) {
      if (rng() < o.skip) continue;
      var cx = (gx + 0.2 + rng() * 0.6) * cw;
      var cy = (gy + 0.2 + rng() * 0.6) * cw;
      var r = o.rMin + rng() * (o.rMax - o.rMin);
      var k = 9;
      g.beginPath();
      var pts = [];
      for (var a = 0; a < k; a++) {
        var ang = a / k * 6.2832;
        var rr = r * (1 + (rng() - 0.5) * 2 * o.jitter);
        pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr * 0.85]);
      }
      g.moveTo((pts[0][0] + pts[k - 1][0]) / 2, (pts[0][1] + pts[k - 1][1]) / 2);
      for (var b = 0; b < k; b++) {
        var nx = pts[(b + 1) % k];
        g.quadraticCurveTo(pts[b][0], pts[b][1], (pts[b][0] + nx[0]) / 2, (pts[b][1] + nx[1]) / 2);
      }
      g.closePath();
      g.globalAlpha = o.spotAlpha * (0.8 + rng() * 0.2);
      g.fillStyle = o.spot;
      g.fill();
    }
  }
  g.globalAlpha = 1;
  if (o.belly) {
    var grad = g.createLinearGradient(0, 260, 0, 512);
    grad.addColorStop(0, 'rgba(242,233,210,0)');
    grad.addColorStop(1, 'rgba(242,233,210,0.55)');
    g.fillStyle = grad;
    g.fillRect(0, 260, 512, 252);
  }
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------- giraffe builder
var DOWN = new THREE.Vector3(0, -1, 0);
var UP = new THREE.Vector3(0, 1, 0);

function displace(geo, seed, amt) {
  var pos = geo.attributes.position;
  var v = new THREE.Vector3();
  for (var i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    var n = U.fbm(v.x * 2.3 + seed, v.z * 2.3 + v.y * 1.7 + seed * 0.37) - 0.5;
    var s = 1 + n * amt;
    v.multiplyScalar(s);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildGiraffe(spec, coatOpts, palette) {
  var root = new THREE.Group();          // body group: origin at hip-height reference
  var coatTex = makeCoatTexture(coatOpts);
  var coatMat = new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.92, metalness: 0 });
  var legMat = new THREE.MeshStandardMaterial({ color: palette.legs, roughness: 0.95 });
  var hoofMat = new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.55 });
  var tuftMat = new THREE.MeshStandardMaterial({ color: palette.tuft, roughness: 1 });
  var eyeMat = new THREE.MeshStandardMaterial({ color: 0x14100b, roughness: 0.25 });
  var darkMat = new THREE.MeshStandardMaterial({ color: 0x1a140e, roughness: 0.8 });

  function addMesh(geo, mat, parent, x, y, z) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  // --- body
  var bodyGeo = displace(new THREE.SphereGeometry(1, 22, 16), spec.neckBase[0] + 3.1, 0.05);
  var body = addMesh(bodyGeo, coatMat, root, spec.bodyC[0], spec.bodyC[1], spec.bodyC[2]);
  body.scale.set(spec.bodyR[0], spec.bodyR[1], spec.bodyR[2]);
  // withers hump
  var hump = addMesh(displace(new THREE.SphereGeometry(1, 12, 10), 7.7, 0.06), coatMat,
    root, 0, spec.bodyC[1] + spec.bodyR[1] * 0.55, spec.bodyC[2] + spec.bodyR[2] * 0.42);
  hump.scale.set(spec.bodyR[0] * 0.62, spec.bodyR[1] * 0.5, spec.bodyR[2] * 0.4);

  // --- neck chain
  var neckRoot = new THREE.Group();
  neckRoot.position.set(spec.neckBase[0], spec.neckBase[1], spec.neckBase[2]);
  root.add(neckRoot);
  var nr = spec.neckL1 * 0.16;
  var lowNeck = addMesh(new THREE.CylinderGeometry(nr * 0.72, nr, spec.neckL1, 10), coatMat, neckRoot, 0, spec.neckL1 / 2, 0);
  addMesh(new THREE.SphereGeometry(nr * 1.06, 10, 8), coatMat, neckRoot, 0, 0, 0); // shoulder blend
  var neckMid = new THREE.Group();
  neckMid.position.set(0, spec.neckL1, 0);
  neckRoot.add(neckMid);
  var ur = spec.neckL2 * 0.135;
  addMesh(new THREE.CylinderGeometry(ur * 0.8, ur, spec.neckL2, 10), coatMat, neckMid, 0, spec.neckL2 / 2, 0);
  addMesh(new THREE.SphereGeometry(ur * 1.12, 10, 8), coatMat, neckMid, 0, 0, 0); // neck joint
  // mane ridge along the back of the neck
  var mane = addMesh(new THREE.BoxGeometry(nr * 0.34, spec.neckL1 * 0.96, nr * 0.5), tuftMat, neckRoot, 0, spec.neckL1 / 2, -nr * 0.72);
  mane.rotation.x = 0.06;

  // --- head
  var headRoot = new THREE.Group();
  headRoot.position.set(0, spec.neckL2, 0);
  neckMid.add(headRoot);
  var s = spec.headLen / 0.42;           // head scale factor
  var skull = addMesh(displace(new THREE.SphereGeometry(1, 14, 12), 5.2, 0.04), coatMat, headRoot, 0, 0.02 * s, 0.06 * s);
  skull.scale.set(0.135 * s, 0.125 * s, 0.17 * s);
  var muzzle = addMesh(new THREE.SphereGeometry(1, 12, 10), coatMat, headRoot, 0, -0.035 * s, 0.24 * s);
  muzzle.scale.set(0.082 * s, 0.07 * s, 0.125 * s);
  // nostrils
  addMesh(new THREE.SphereGeometry(0.014 * s, 6, 6), darkMat, headRoot, 0.032 * s, -0.02 * s, 0.345 * s);
  addMesh(new THREE.SphereGeometry(0.014 * s, 6, 6), darkMat, headRoot, -0.032 * s, -0.02 * s, 0.345 * s);
  // mouth line
  var mouth = addMesh(new THREE.BoxGeometry(0.075 * s, 0.008 * s, 0.05 * s), darkMat, headRoot, 0, -0.075 * s, 0.30 * s);
  mouth.rotation.x = 0.25;
  // eyes
  addMesh(new THREE.SphereGeometry(0.030 * s, 8, 8), eyeMat, headRoot, 0.105 * s, 0.055 * s, 0.10 * s);
  addMesh(new THREE.SphereGeometry(0.030 * s, 8, 8), eyeMat, headRoot, -0.105 * s, 0.055 * s, 0.10 * s);
  // ears (animated)
  var ears = [];
  for (var side = -1; side <= 1; side += 2) {
    var earG = new THREE.Group();
    earG.position.set(0.115 * s, 0.115 * s, -0.02 * s);
    headRoot.add(earG);
    var ear = addMesh(new THREE.SphereGeometry(1, 10, 8), coatMat, earG, 0.055 * s * side, 0, 0);
    ear.scale.set(0.075 * s * palette.earScale, 0.032 * s * palette.earScale, 0.048 * s * palette.earScale);
    ear.rotation.z = side * -0.5;
    ears.push(earG);
  }
  // ossicones
  for (var os = -1; os <= 1; os += 2) {
    var og = new THREE.Group();
    og.position.set(0.05 * s, 0.13 * s, 0.02 * s);
    og.rotation.z = os * -0.18;
    headRoot.add(og);
    addMesh(new THREE.CylinderGeometry(0.016 * s, 0.02 * s, 0.10 * s * palette.ossicone, 6), coatMat, og, 0, 0.05 * s * palette.ossicone, 0);
    addMesh(new THREE.SphereGeometry(0.030 * s * palette.ossicone, 8, 6), tuftMat, og, 0, 0.105 * s * palette.ossicone, 0);
  }

  // --- tail chain
  var tailRoot = new THREE.Group();
  tailRoot.position.set(spec.tailBase[0], spec.tailBase[1], spec.tailBase[2]);
  tailRoot.rotation.x = 0.62;
  root.add(tailRoot);
  var tailSegs = [];
  var parent = tailRoot;
  for (var ts = 0; ts < 3; ts++) {
    var len = spec.tailSeg[ts];
    var seg = new THREE.Group();
    if (ts > 0) seg.position.set(0, -spec.tailSeg[ts - 1], 0);
    parent.add(seg);
    addMesh(new THREE.CylinderGeometry(0.020 + 0.012 * (2 - ts) * 0.4, 0.026 + 0.012 * (2 - ts) * 0.4, len, 7),
      ts === 2 ? tuftMat : coatMat, seg, 0, -len / 2, 0);
    tailSegs.push(seg);
    parent = seg;
  }
  var tuft = addMesh(new THREE.ConeGeometry(0.045, 0.16, 7), tuftMat, parent, 0, -spec.tailSeg[2] - 0.05, 0);
  tuft.rotation.x = Math.PI;

  // --- legs
  var legs = [];
  var hips = spec.hipF.concat(spec.hipH);
  for (var li = 0; li < 4; li++) {
    var isFront = li < 2;
    var legRoot = new THREE.Group();
    legRoot.position.set(hips[li][0], hips[li][1], hips[li][2]);
    root.add(legRoot);
    var rTop = (isFront ? 0.085 : 0.105) * (spec.legScale || 1);
    var rMid = (isFront ? 0.062 : 0.075) * (spec.legScale || 1);
    addMesh(new THREE.CylinderGeometry(rMid, rTop, spec.legL1, 9), legMat, legRoot, 0, -spec.legL1 / 2, 0);
    var kneeG = new THREE.Group();
    kneeG.position.set(0, -spec.legL1, 0);
    legRoot.add(kneeG);
    addMesh(new THREE.SphereGeometry(rMid * 1.25, 9, 8), legMat, kneeG, 0, 0, 0);
    addMesh(new THREE.CylinderGeometry(rMid * 0.72, rMid, spec.legL2, 8), legMat, kneeG, 0, -spec.legL2 / 2, 0);
    var hoofG = new THREE.Group();
    hoofG.position.set(0, -spec.legL2, 0);
    kneeG.add(hoofG);
    addMesh(new THREE.CylinderGeometry(rMid * 0.85, rMid * 1.12, spec.hoofH, 8), hoofMat, hoofG, 0, -spec.hoofH / 2 + 0.01, 0);
    legs.push({ root: legRoot, knee: kneeG, hoof: hoofG });
  }

  return {
    root: root, neckRoot: neckRoot, neckMid: neckMid, headRoot: headRoot,
    ears: ears, tailRoot: tailRoot, tailSegs: tailSegs, legs: legs
  };
}

C.CALF.legScale = 0.62; // thinner legs relative to body (calf proportions)
var mother = buildGiraffe(C.MOTHER,
  { seed: 11, base: '#c7a273', mottle: '#a8865c', spot: '#6f4a2a', grid: 6, rMin: 30, rMax: 72, jitter: 0.38, skip: 0.10, spotAlpha: 0.92, belly: false },
  { legs: 0xd6c6a4, tuft: 0x33261a, earScale: 1.0, ossicone: 1.0 });
var calf = buildGiraffe(C.CALF,
  { seed: 77, base: '#e0cfa9', mottle: '#cdb98f', spot: '#b98f60', grid: 7, rMin: 13, rMax: 30, jitter: 0.15, skip: 0.22, spotAlpha: 0.72, belly: true },
  { legs: 0xe6dbc0, tuft: 0x4a3826, earScale: 1.3, ossicone: 0.7 });
scene.add(mother.root);
scene.add(calf.root);

// ---------------------------------------------------------------- environment props
var rngEnv = U.makeRng(20261219);

function makeAcacia(height, spread) {
  var g = new THREE.Group();
  var trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 });
  var trunkH = height * 0.52;
  var trunk = new THREE.Mesh(new THREE.CylinderGeometry(height * 0.028, height * 0.05, trunkH, 7), trunkMat);
  trunk.position.y = trunkH / 2;
  trunk.rotation.z = (rngEnv() - 0.5) * 0.16;
  trunk.castShadow = true;
  g.add(trunk);
  // branches
  for (var b = 0; b < 3; b++) {
    var bl = height * (0.16 + rngEnv() * 0.1);
    var br = new THREE.Mesh(new THREE.CylinderGeometry(height * 0.012, height * 0.022, bl, 5), trunkMat);
    var ang = rngEnv() * 6.2832;
    br.position.set(Math.cos(ang) * spread * 0.18, trunkH * (0.8 + rngEnv() * 0.15), Math.sin(ang) * spread * 0.18);
    br.rotation.z = Math.cos(ang) * 0.7;
    br.rotation.x = -Math.sin(ang) * 0.7;
    br.castShadow = true;
    g.add(br);
  }
  // flat umbrella canopy
  var leafMat = new THREE.MeshStandardMaterial({ color: 0x5a6b2f, roughness: 1 });
  var leafMat2 = new THREE.MeshStandardMaterial({ color: 0x4a5a26, roughness: 1 });
  for (var cI = 0; cI < 5; cI++) {
    var cr = spread * (0.45 + rngEnv() * 0.4);
    var canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), cI % 2 ? leafMat : leafMat2);
    canopy.scale.set(cr, cr * 0.24, cr * (0.8 + rngEnv() * 0.4));
    canopy.position.set(
      (rngEnv() - 0.5) * spread * 0.9,
      trunkH + height * 0.34 + (rngEnv() - 0.5) * height * 0.08,
      (rngEnv() - 0.5) * spread * 0.9);
    canopy.castShadow = true;
    g.add(canopy);
  }
  return g;
}

(function placeTrees() {
  var spots = [
    [13.5, 0.6, 1.0], [17, 2.2, 1.25], [12.5, 3.6, 0.85], [20, 4.4, 1.4],
    [15, 5.5, 1.05], [24, 1.4, 1.5], [18, 3.0, 0.9], [14, 4.9, 1.15],
    [30, 2.7, 1.7], [27, 5.9, 1.6]
  ];
  for (var i = 0; i < spots.length; i++) {
    var r = spots[i][0], a = spots[i][1], sc = spots[i][2];
    var x = Math.cos(a) * r, z = Math.sin(a) * r;
    var t = makeAcacia(4.2 * sc, 2.6 * sc);
    t.position.set(x, C.terrainH(x, z) - 0.05, z);
    t.rotation.y = rngEnv() * 6.2832;
    scene.add(t);
  }
})();

(function placeRocks() {
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7264, roughness: 1 });
  var rockMat2 = new THREE.MeshStandardMaterial({ color: 0x8d8172, roughness: 1 });
  for (var i = 0; i < 14; i++) {
    var a = rngEnv() * 6.2832;
    var r = 5.0 + rngEnv() * 1.6;
    if (i > 5) r = 8 + rngEnv() * 12;
    var x = Math.cos(a) * r, z = Math.sin(a) * r;
    var sc = 0.14 + rngEnv() * 0.4;
    var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), i % 2 ? rockMat : rockMat2);
    rock.scale.y = 0.55 + rngEnv() * 0.3;
    rock.rotation.set(rngEnv() * 3, rngEnv() * 3, rngEnv() * 3);
    rock.position.set(x, C.terrainH(x, z) + sc * 0.18, z);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }
  // the stumble mound rock (matches the terrain bump)
  var moundRock = new THREE.Mesh(new THREE.SphereGeometry(0.30, 10, 8), rockMat2);
  moundRock.scale.set(1.15, 0.42, 1.0);
  moundRock.position.set(C.MOUND.x, C.terrainH(C.MOUND.x, C.MOUND.z) - 0.10, C.MOUND.z);
  moundRock.castShadow = true;
  scene.add(moundRock);
})();

(function placeGrass() {
  var COUNT = 340;
  var geo = new THREE.ConeGeometry(0.05, 0.44, 3);
  geo.translate(0, 0.22, 0);
  var mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  var inst = new THREE.InstancedMesh(geo, mat, COUNT);
  var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  var v = new THREE.Vector3(), sc = new THREE.Vector3();
  var col = new THREE.Color();
  var rng = U.makeRng(99);
  var placed = 0, guard = 0;
  while (placed < COUNT && guard++ < 5000) {
    var a = rng() * 6.2832;
    var r = 5.1 + rng() * 19;
    var x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (C.pathDistAt(x, z) < 0.65) continue;
    var y = C.terrainH(x, z);
    if (y < WATER_Y + 0.02) continue;
    e.set((rng() - 0.5) * 0.5, rng() * 6.2832, (rng() - 0.5) * 0.5);
    q.setFromEuler(e);
    var s = 0.6 + rng() * 0.9;
    v.set(s * (0.7 + rng() * 0.6), s, s * (0.7 + rng() * 0.6));
    m.compose(new THREE.Vector3(x, y - 0.02, z), q, v);
    inst.setMatrixAt(placed, m);
    col.setHSL(0.13 + rng() * 0.03, 0.42 + rng() * 0.15, 0.34 + rng() * 0.14);
    inst.setColorAt(placed, col);
    placed++;
  }
  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = true;
  scene.add(inst);
})();

// ---------------------------------------------------------------- drips
var dripPool = [];
(function () {
  var geo = new THREE.SphereGeometry(0.024, 8, 8);
  var mat = new THREE.MeshStandardMaterial({
    color: 0xcfe9f2, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85
  });
  for (var i = 0; i < 8; i++) {
    var d = new THREE.Mesh(geo, mat);
    d.visible = false;
    scene.add(d);
    dripPool.push(d);
  }
})();

// ---------------------------------------------------------------- animation
var _q = new THREE.Quaternion();
var _q2 = new THREE.Quaternion();
var _v = new THREE.Vector3();
var _v2 = new THREE.Vector3();
var _m4 = new THREE.Matrix4();
var _e = new THREE.Euler();

function applyAnimal(spec, model, t) {
  var st = C.animalState(spec, t);
  var root = model.root;
  root.position.set(st.pos[0], st.pos[1], st.pos[2]);
  _e.set(st.pitch, st.yaw, st.roll, 'YXZ');
  root.quaternion.setFromEuler(_e);
  var qBody = root.quaternion;
  var qInv = _q2.copy(qBody).invert();

  // legs: IK in body-local space
  var hips = spec.hipF.concat(spec.hipH);
  for (var i = 0; i < 4; i++) {
    var foot = st.feet[i].pos;
    _v.set(foot[0] - st.pos[0], foot[1] - st.pos[1], foot[2] - st.pos[2]).applyQuaternion(qInv);
    var bendRef = i < 2 ? [0, 0, -1] : [0, 0, 1];  // front knees bend back, hocks forward
    var ik = C.solveIK(hips[i], [_v.x, _v.y, _v.z], spec.legL1, spec.legL2, bendRef);
    var leg = model.legs[i];
    _v2.set(ik.thighDir[0], ik.thighDir[1], ik.thighDir[2]);
    var qThigh = new THREE.Quaternion().setFromUnitVectors(DOWN, _v2);
    leg.root.quaternion.copy(qThigh);
    _v2.set(ik.shinDir[0], ik.shinDir[1], ik.shinDir[2]);
    var qShin = new THREE.Quaternion().setFromUnitVectors(DOWN, _v2);
    leg.knee.quaternion.copy(qThigh).invert().multiply(qShin);
    // hoof stays flat on the terrain
    var n = C.terrainNormal(foot[0], foot[2]);
    var qHoof = new THREE.Quaternion().setFromUnitVectors(UP, _v.set(n[0], n[1], n[2]));
    var chain = new THREE.Quaternion().copy(qBody).multiply(qThigh).multiply(leg.knee.quaternion);
    leg.hoof.quaternion.copy(chain.invert()).multiply(qHoof);
  }

  // neck: IK to the (world) target, converted to body space
  var targetW = C.neckTargetWorld(spec, t);
  _v.set(targetW[0] - st.pos[0], targetW[1] - st.pos[1], targetW[2] - st.pos[2]).applyQuaternion(qInv);
  var ikN = C.solveIK(spec.neckBase, [_v.x, _v.y, _v.z], spec.neckL1, spec.neckL2, [0, 1, -0.35]);
  _v2.set(ikN.thighDir[0], ikN.thighDir[1], ikN.thighDir[2]);
  var qN1 = new THREE.Quaternion().setFromUnitVectors(UP, _v2);
  model.neckRoot.quaternion.copy(qN1);
  _v2.set(ikN.shinDir[0], ikN.shinDir[1], ikN.shinDir[2]);
  var qN2 = new THREE.Quaternion().setFromUnitVectors(UP, _v2);
  model.neckMid.quaternion.copy(qN1).invert().multiply(qN2);
  // head basis
  _v.set(st.headFwd[0], st.headFwd[1], st.headFwd[2]).applyQuaternion(qInv);
  var fL = _v.clone();
  _v.set(st.headUp[0], st.headUp[1], st.headUp[2]).applyQuaternion(qInv);
  var uL = _v.clone();
  _v.set(st.headRight[0], st.headRight[1], st.headRight[2]).applyQuaternion(qInv);
  var rL = _v.clone();
  _m4.makeBasis(rL, uL, fL);
  var qHeadBody = new THREE.Quaternion().setFromRotationMatrix(_m4);
  var chainN = new THREE.Quaternion().copy(qN1).multiply(model.neckMid.quaternion);
  model.headRoot.quaternion.copy(chainN.invert()).multiply(qHeadBody);

  // tail sway
  var ph = st.phase;
  var sway = Math.sin(2 * Math.PI * ph * 2 + 0.4);
  var sway2 = Math.sin(2 * Math.PI * ph * 2 + 1.5);
  model.tailRoot.rotation.x = 0.62 + 0.10 * sway2;
  model.tailRoot.rotation.z = 0.16 * sway;
  model.tailSegs[0].rotation.x = 0.10 * sway2;
  model.tailSegs[1].rotation.x = 0.16 * Math.sin(2 * Math.PI * ph * 2 + 2.2);
  model.tailSegs[2].rotation.x = 0.20 * Math.sin(2 * Math.PI * ph * 2 + 3.1);
  if (spec === C.CALF) {
    var eSt = C.calfStumble(t);
    model.tailSegs[1].rotation.x += eSt.tail * 0.45;
    model.tailSegs[2].rotation.x += eSt.tail * 0.55;
    model.tailRoot.rotation.z += eSt.tail * 0.3;
  }

  // ear flicks (periodic)
  var tt = ((t % LOOP) + LOOP) % LOOP;
  var f1 = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (5 * tt / LOOP + 0.13))), 24);
  var f2 = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (7 * tt / LOOP + 0.61))), 24);
  model.ears[0].rotation.z = -0.55 * f1;
  model.ears[1].rotation.z = 0.55 * f2;
  if (spec === C.CALF) {
    var eS = C.calfStumble(t);
    model.ears[0].rotation.z -= eS.head * 0.5;
    model.ears[1].rotation.z += eS.head * 0.5;
  }
}

function updateScene(t) {
  applyAnimal(C.MOTHER, mother, t);
  applyAnimal(C.CALF, calf, t);

  // ripples
  var rips = C.activeRipples(t, 2.4);
  var n = Math.min(rips.length, 24);
  for (var i = 0; i < 24; i++) {
    if (i < n) waterUniforms.uRipples.value[i].set(rips[i].x, rips[i].z, rips[i].age, rips[i].amp);
    else waterUniforms.uRipples.value[i].set(0, 0, 0, 0);
  }
  waterUniforms.uRippleCount.value = n;
  waterUniforms.uTime.value = ((t % LOOP) + LOOP) % LOOP;

  // drips
  var drips = C.activeDrips(t);
  for (var d = 0; d < dripPool.length; d++) {
    if (d < drips.length) {
      var dr = dripPool[d];
      dr.visible = true;
      dr.position.set(drips[d].pos[0], drips[d].pos[1], drips[d].pos[2]);
      var stretch = 1 + Math.min(drips[d].age * 2.2, 1.6);
      dr.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
    } else {
      dripPool[d].visible = false;
    }
  }
}

// ---------------------------------------------------------------- loop & resize
window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

var clock = new THREE.Clock();
var tAccum = 0;
// optional fixed-time capture for screenshots: index.html?shot=8.0
var shotT = -1;
var mShot = /[?&]shot=([0-9.]+)/.exec(location.search);
if (mShot) shotT = parseFloat(mShot[1]);
// test-only top-down view of the drink spot (no UI; used for headless QA)
if (location.search.indexOf('topdown') >= 0) {
  camera.position.set(-3.12, 5.5, -1.58);
  controls.target.set(-3.12, WATER_Y, -1.59);
  controls.update();
  mother.root.visible = false;
  calf.root.visible = false;
}

function frame() {
  requestAnimationFrame(frame);
  var dt = Math.min(clock.getDelta(), 0.05);
  tAccum += dt;
  var t = shotT >= 0 ? shotT : (tAccum % LOOP);
  updateScene(t);
  controls.update();
  renderer.render(scene, camera);
}
frame();

// ---------------------------------------------------------------- self-test hook (invisible; used for headless checks)
window.__selfTest = function () {
  try {
    var gl = renderer.getContext();
    var times = [0.5, 3.0, 6.6, 8.0, 10.6, 12.0, 13.9, 15.5, 19.0];
    var samples = [];
    var nan = false;
    for (var i = 0; i < times.length; i++) {
      updateScene(times[i]);
      renderer.render(scene, camera);
      var w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      var px = new Uint8Array(4 * 16);
      gl.readPixels((w / 2) | 0, (h / 2) | 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, px);
      var sum = 0;
      for (var j = 0; j < px.length; j++) sum += px[j];
      samples.push(Math.round(sum / px.length));
      var stM = C.animalState(C.MOTHER, times[i]);
      var stC = C.animalState(C.CALF, times[i]);
      if (!isFinite(stM.pos[0] + stM.pos[1] + stM.pos[2] + stC.pos[0] + stC.pos[1] + stC.pos[2])) nan = true;
    }
    var ok = !nan && samples.every(function (s) { return s > 8; });
    window.__testResult = { ok: ok, nan: nan, samples: samples };
    document.title = 'SELFTEST ' + (ok ? 'OK' : 'BAD') + ' ' + samples.join(',');
  } catch (e) {
    document.title = 'SELFTEST ERR ' + e.message;
  }
};
if (location.search.indexOf('selftest') >= 0) {
  setTimeout(function () { window.__selfTest(); }, 600);
}

})();
