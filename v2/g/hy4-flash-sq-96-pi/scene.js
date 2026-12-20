(function () {
'use strict';

var T = THREE;

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function bump(t, start, dur) {
  var u = (t - start) / dur;
  if (u <= 0 || u >= 1) return 0;
  return Math.pow(Math.sin(Math.PI * u), 1.4);
}
function angleLerp(a, b, t) {
  var d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

var WATER_LEVEL = -0.32;

/* ------------------------------------------------------------------ */
/* renderer, scene, camera                                             */
/* ------------------------------------------------------------------ */
var renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
document.body.appendChild(renderer.domElement);

var scene = new T.Scene();
scene.fog = new T.FogExp2(0xbfcac4, 0.0095);

var camera = new T.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 500);

/* ------------------------------------------------------------------ */
/* mouse orbit (self contained, no external controls file)             */
/* ------------------------------------------------------------------ */
var orbit = { theta: 0.86, phi: 1.12, radius: 20.5, target: new T.Vector3(5.5, 1.1, 1.2) };
var dragging = false, lastX = 0, lastY = 0;
var el = renderer.domElement;
el.addEventListener('pointerdown', function (e) {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', function (e) {
  if (!dragging) return;
  orbit.theta -= (e.clientX - lastX) * 0.0055;
  orbit.phi = clamp(orbit.phi - (e.clientY - lastY) * 0.0045, 0.22, 1.48);
  lastX = e.clientX; lastY = e.clientY;
});
el.addEventListener('pointerup', function () { dragging = false; });
el.addEventListener('pointercancel', function () { dragging = false; });
el.addEventListener('wheel', function (e) {
  e.preventDefault();
  orbit.radius = clamp(orbit.radius * (1 + e.deltaY * 0.0011), 8, 52);
}, { passive: false });
function updateCamera() {
  var sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
  camera.position.set(
    orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
    orbit.target.y + orbit.radius * cp,
    orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
  );
  camera.lookAt(orbit.target);
}
window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------------------------------------------ */
/* sky                                                                 */
/* ------------------------------------------------------------------ */
var sunDir = new T.Vector3(0.55, 0.72, 0.42).normalize();
var sky = new T.Mesh(
  new T.SphereGeometry(190, 40, 24),
  new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: sunDir } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec3 vP; uniform vec3 sunDir;',
      'void main(){',
      '  vec3 d = normalize(vP);',
      '  float h = clamp(d.y*0.5+0.5, 0.0, 1.0);',
      '  vec3 horizon = vec3(0.72, 0.77, 0.76);',
      '  vec3 mid = vec3(0.36, 0.57, 0.74);',
      '  vec3 zenith = vec3(0.18, 0.36, 0.60);',
      '  vec3 c = mix(horizon, mid, smoothstep(0.48,0.68,h));',
      '  c = mix(c, zenith, smoothstep(0.66,0.95,h));',
      '  float s = max(dot(d, normalize(sunDir)), 0.0);',
      '  c += vec3(1.0,0.78,0.48) * pow(s, 42.0) * 0.55;',
      '  c += vec3(1.0,0.92,0.72) * pow(s, 900.0) * 1.2;',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'
    ].join('\n')
  })
);
scene.add(sky);

/* ------------------------------------------------------------------ */
/* lights                                                              */
/* ------------------------------------------------------------------ */
scene.add(new T.HemisphereLight(0xbcd8f0, 0x8d7047, 0.62));
var sun = new T.DirectionalLight(0xfff0d2, 1.25);
sun.position.copy(sunDir).multiplyScalar(28);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun);

/* ------------------------------------------------------------------ */
/* uneven terrain                                                      */
/* ------------------------------------------------------------------ */
function terrainHeight(x, z) {
  var r = Math.sqrt(x * x + z * z);
  var basin = -1.18 * Math.exp(-(r * r) / (2 * 4.6 * 4.6));
  var rim = 0.16 * Math.exp(-Math.pow(r - 8.6, 2) / (2 * 1.6 * 1.6));
  var noiseScale = 0.22 + 0.78 * smoothstep(4.2, 12.0, r);
  var n = 0.34 * Math.sin(x * 0.23 + 0.6) * Math.cos(z * 0.21 - 0.3)
        + 0.18 * Math.sin(x * 0.51 + z * 0.37)
        + 0.095 * Math.cos(z * 0.83 - x * 0.29);
  return basin + rim + n * noiseScale + 0.02;
}

var terrainGeo = new T.PlaneGeometry(100, 100, 150, 150);
terrainGeo.rotateX(-Math.PI / 2);
var tp = terrainGeo.attributes.position;
var tcol = new Float32Array(tp.count * 3);
var rndC = mulberry32(77123);
var cSand = new T.Color(0xac946b), cDry = new T.Color(0xbca478), cWet = new T.Color(0x716048),
    cGrass = new T.Color(0x87915c), cDark = new T.Color(0x6e7650);
var tmpC = new T.Color();
for (var i = 0; i < tp.count; i++) {
  var x = tp.getX(i), z = tp.getZ(i);
  var h = terrainHeight(x, z);
  tp.setY(i, h);
  var r = Math.sqrt(x * x + z * z);
  var wet = 1 - smoothstep(WATER_LEVEL - 0.05, WATER_LEVEL + 0.5, h);
  var g = smoothstep(7.5, 16, r) * (0.35 + 0.65 * smoothstep(-0.1, 0.7, h));
  var grain = (rndC() - 0.5) * 0.11 + 0.07 * Math.sin(x * 1.7) * Math.cos(z * 1.3);
  tmpC.copy(cSand).lerp(cDry, clamp(0.3 + grain + h * 0.15, 0, 1));
  tmpC.lerp(cGrass, clamp(g * 0.75, 0, 0.8));
  tmpC.lerp(cDark, clamp(g * 0.26 * (0.5 + 0.5 * Math.sin(x * 0.9 + z * 0.7)), 0, 0.3));
  tmpC.lerp(cWet, wet * 0.82);
  tcol[i * 3] = tmpC.r; tcol[i * 3 + 1] = tmpC.g; tcol[i * 3 + 2] = tmpC.b;
}
terrainGeo.setAttribute('color', new T.BufferAttribute(tcol, 3));
terrainGeo.computeVertexNormals();
var terrain = new T.Mesh(terrainGeo, new T.MeshStandardMaterial({
  vertexColors: true, roughness: 1.0, metalness: 0.0
}));
terrain.receiveShadow = true;
scene.add(terrain);

/* rocks and grass, all generated */
var rockGeo = new T.IcosahedronGeometry(1, 1);
var rockMat = new T.MeshStandardMaterial({ color: 0x8a8577, roughness: 1, flatShading: true });
var rndR = mulberry32(9931);
for (var k = 0; k < 46; k++) {
  var rr = 7.4 + rndR() * 28;
  var aa = rndR() * Math.PI * 2;
  var rx = Math.cos(aa) * rr, rz = Math.sin(aa) * rr;
  var s = 0.14 + rndR() * 0.42;
  var rock = new T.Mesh(rockGeo, rockMat);
  rock.position.set(rx, terrainHeight(rx, rz) + s * 0.35, rz);
  rock.scale.set(s * (0.8 + rndR()), s * (0.5 + rndR() * 0.5), s * (0.8 + rndR()));
  rock.rotation.set(rndR(), rndR() * 6.28, rndR());
  rock.castShadow = true; rock.receiveShadow = true;
  scene.add(rock);
}
var bladeGeo = new T.ConeGeometry(0.035, 0.55, 3);
var grassMat = new T.MeshStandardMaterial({ color: 0x77834f, roughness: 1, side: T.DoubleSide });
var grassCount = 900;
var grass = new T.InstancedMesh(bladeGeo, grassMat, grassCount);
var dummy = new T.Object3D();
var rndG = mulberry32(4417);
var gc = new T.Color();
for (var gi = 0; gi < grassCount; gi++) {
  var gr = 8.0 + rndG() * 30;
  var ga = rndG() * Math.PI * 2;
  var gx = Math.cos(ga) * gr, gz = Math.sin(ga) * gr;
  dummy.position.set(gx, terrainHeight(gx, gz) + 0.22, gz);
  dummy.rotation.set((rndG() - 0.5) * 0.5, rndG() * 6.28, (rndG() - 0.5) * 0.5);
  var gs = 0.55 + rndG() * 1.1;
  dummy.scale.set(gs, gs, gs);
  dummy.updateMatrix();
  grass.setMatrixAt(gi, dummy.matrix);
  gc.setHSL(0.20 + rndG() * 0.05, 0.28 + rndG() * 0.12, 0.27 + rndG() * 0.14);
  grass.setColorAt(gi, gc);
}
grass.instanceMatrix.needsUpdate = true;
scene.add(grass);

/* a few distant acacias */
function makeTree(x, z, scale) {
  var g = new T.Group();
  var bark = new T.MeshStandardMaterial({ color: 0x5e4b37, roughness: 1, flatShading: true });
  var leaf = new T.MeshStandardMaterial({ color: 0x4a6240, roughness: 1, flatShading: true });
  var trunk = new T.Mesh(new T.CylinderGeometry(0.16, 0.34, 3.4, 7), bark);
  trunk.position.y = 1.7; trunk.castShadow = true; g.add(trunk);
  for (var b = 0; b < 4; b++) {
    var br = new T.Mesh(new T.CylinderGeometry(0.05, 0.13, 1.7, 6), bark);
    br.position.set(Math.cos(b * 1.57) * 0.55, 3.0, Math.sin(b * 1.57) * 0.55);
    br.rotation.z = Math.cos(b * 1.57) * 0.75;
    br.rotation.x = -Math.sin(b * 1.57) * 0.75;
    g.add(br);
  }
  for (var c = 0; c < 5; c++) {
    var crown = new T.Mesh(new T.SphereGeometry(1, 9, 6), leaf);
    crown.position.set((c - 2) * 0.72, 3.75 + (c % 2) * 0.15, (c % 3 - 1) * 0.55);
    crown.scale.set(1.25, 0.32, 1.15);
    crown.castShadow = true;
    g.add(crown);
  }
  g.position.set(x, terrainHeight(x, z), z);
  g.scale.setScalar(scale);
  scene.add(g);
}
makeTree(-16, -13, 1.35); makeTree(-24, 5, 1.05); makeTree(14, -20, 1.2);
makeTree(25, 12, 0.95); makeTree(-9, 24, 1.15); makeTree(31, -9, 1.0);

/* ------------------------------------------------------------------ */
/* water surface with procedural ripples                               */
/* ------------------------------------------------------------------ */
var WATER_R = 7.9, WATER_RINGS = 30, WATER_SEGS = 112;
var waterPos = [], waterUV = [], waterIdx = [];
for (var ri = 0; ri <= WATER_RINGS; ri++) {
  var rad = WATER_R * ri / WATER_RINGS;
  for (var si = 0; si < WATER_SEGS; si++) {
    var ang = si / WATER_SEGS * Math.PI * 2;
    waterPos.push(Math.cos(ang) * rad, WATER_LEVEL, Math.sin(ang) * rad);
    waterUV.push(0.5 + Math.cos(ang) * rad / (2 * WATER_R), 0.5 + Math.sin(ang) * rad / (2 * WATER_R));
  }
}
for (var ri2 = 0; ri2 < WATER_RINGS; ri2++) {
  for (var si2 = 0; si2 < WATER_SEGS; si2++) {
    var a = ri2 * WATER_SEGS + si2;
    var b = ri2 * WATER_SEGS + (si2 + 1) % WATER_SEGS;
    var cc = (ri2 + 1) * WATER_SEGS + si2;
    var d = (ri2 + 1) * WATER_SEGS + (si2 + 1) % WATER_SEGS;
    waterIdx.push(a, b, cc, b, d, cc);
  }
}
var waterGeo = new T.BufferGeometry();
waterGeo.setAttribute('position', new T.Float32BufferAttribute(waterPos, 3));
waterGeo.setAttribute('uv', new T.Float32BufferAttribute(waterUV, 2));
waterGeo.setIndex(waterIdx);
waterGeo.computeVertexNormals();
var water = new T.Mesh(waterGeo, new T.MeshPhongMaterial({
  color: 0x305356, specular: 0xc8e6e0, shininess: 120,
  transparent: true, opacity: 0.85, side: T.DoubleSide,
  depthWrite: false
}));
water.receiveShadow = false;
scene.add(water);

var ripples = [];
function spawnRipple(x, z, amp) {
  if (ripples.length > 26) ripples.shift();
  ripples.push({ x: x, z: z, t: simTime, a: amp === undefined ? 0.09 : amp });
}
function waterHeightAt(x, z, t) {
  var h = 0.010 * Math.sin(x * 2.1 + z * 1.3 + t * 1.7)
        + 0.007 * Math.sin(z * 3.3 - t * 2.2 + x * 0.5);
  for (var i = 0; i < ripples.length; i++) {
    var rp = ripples[i];
    var age = t - rp.t;
    if (age < 0 || age > 3.2) continue;
    var dx = x - rp.x, dz = z - rp.z;
    var dist = Math.sqrt(dx * dx + dz * dz);
    var front = dist - age * 2.25;
    var env = Math.exp(-age * 0.85) * Math.exp(-(front * front) / 0.36);
    h += rp.a * env * Math.cos(front * 7.5);
  }
  return h;
}
function updateWater(t) {
  var p = waterGeo.attributes.position;
  for (var i = 0; i < p.count; i++) {
    var x = p.getX(i), z = p.getZ(i);
    p.setY(i, WATER_LEVEL + waterHeightAt(x, z, t));
  }
  p.needsUpdate = true;
  waterGeo.computeVertexNormals();
  for (var j = ripples.length - 1; j >= 0; j--) if (t - ripples[j].t > 3.2) ripples.splice(j, 1);
}

/* falling droplets */
var drips = [];
var dripGeo = new T.SphereGeometry(0.045, 8, 6);
var dripMat = new T.MeshPhongMaterial({ color: 0x9ab8b4, transparent: true, opacity: 0.85, shininess: 90 });
var rndD = mulberry32(1209);
for (var di = 0; di < 18; di++) {
  var dm = new T.Mesh(dripGeo, dripMat);
  dm.visible = false;
  scene.add(dm);
  drips.push({ mesh: dm, active: false, vx: 0, vy: 0, vz: 0, life: 0 });
}
function spawnDrip(pos) {
  for (var i = 0; i < drips.length; i++) {
    var d = drips[i];
    if (!d.active) {
      d.active = true; d.life = 0;
      d.mesh.visible = true;
      d.mesh.position.copy(pos);
      d.mesh.position.x += (rndD() - 0.5) * 0.05;
      d.mesh.position.z += (rndD() - 0.5) * 0.05;
      var s = 0.6 + rndD() * 0.6;
      d.mesh.scale.setScalar(s);
      d.vx = (rndD() - 0.5) * 0.18;
      d.vz = (rndD() - 0.5) * 0.18;
      d.vy = -0.15 - rndD() * 0.2;
      return;
    }
  }
}
function updateDrips(dt, t) {
  for (var i = 0; i < drips.length; i++) {
    var d = drips[i];
    if (!d.active) continue;
    d.vy -= 9.0 * dt;
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.y += d.vy * dt;
    d.mesh.position.z += d.vz * dt;
    d.life += dt;
    if (d.mesh.position.y <= WATER_LEVEL + waterHeightAt(d.mesh.position.x, d.mesh.position.z, t) + 0.02 || d.life > 3) {
      spawnRipple(d.mesh.position.x, d.mesh.position.z, 0.045);
      d.active = false; d.mesh.visible = false;
    }
  }
}

/* ------------------------------------------------------------------ */
/* coat textures generated in code                                     */
/* ------------------------------------------------------------------ */
function makeCoat(kind) {
  var size = 512;
  var cv = document.createElement('canvas');
  cv.width = cv.height = size;
  var ctx = cv.getContext('2d');
  var rnd = mulberry32(kind === 'adult' ? 424242 : 99117);
  ctx.fillStyle = kind === 'adult' ? '#e7d3a7' : '#eee0c1';
  ctx.fillRect(0, 0, size, size);

  /* fine grain */
  var img = ctx.getImageData(0, 0, size, size);
  for (var i = 0; i < img.data.length; i += 4) {
    var n = (rnd() - 0.5) * 22;
    img.data[i] = clamp(img.data[i] + n, 0, 255);
    img.data[i + 1] = clamp(img.data[i + 1] + n, 0, 255);
    img.data[i + 2] = clamp(img.data[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);

  var cell = kind === 'adult' ? 84 : 56;
  var cols = Math.ceil(size / cell) + 1;
  for (var gy = -1; gy < cols; gy++) {
    for (var gx = -1; gx < cols; gx++) {
      if (kind === 'calf' && rnd() < 0.12) continue;
      var cx = gx * cell + cell * (0.35 + rnd() * 0.3);
      var cy = gy * cell + cell * (0.35 + rnd() * 0.3);
      var rad = cell * (kind === 'adult' ? 0.30 + rnd() * 0.10 : 0.22 + rnd() * 0.09);
      var nV = 6 + Math.floor(rnd() * 4);
      ctx.beginPath();
      for (var v = 0; v < nV; v++) {
        var a = v / nV * Math.PI * 2 + rnd() * 0.22;
        var rr = rad * (0.72 + rnd() * 0.5);
        var px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (v === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = kind === 'adult'
        ? 'rgb(' + (96 + rnd() * 34 | 0) + ',' + (57 + rnd() * 24 | 0) + ',' + (30 + rnd() * 18 | 0) + ')'
        : 'rgb(' + (150 + rnd() * 38 | 0) + ',' + (102 + rnd() * 30 | 0) + ',' + (58 + rnd() * 25 | 0) + ')';
      ctx.fill();
      ctx.strokeStyle = kind === 'adult' ? 'rgba(60,34,16,0.45)' : 'rgba(112,72,38,0.25)';
      ctx.lineWidth = kind === 'adult' ? 2.2 : 1.0;
      ctx.stroke();
    }
  }
  var tex = new T.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}
var coatAdult = makeCoat('adult');
var coatCalf = makeCoat('calf');
function coatClone(base, u, v) {
  var t = base.clone();
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(u, v);
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ */
/* giraffe rig                                                         */
/* ------------------------------------------------------------------ */
var CFG_ADULT = {
  name: 'adult', bodyY: 2.55, bodyLen: 2.55, bodyRx: 0.58, bodyRy: 0.58,
  neckLen: 2.10, headLen: 0.60, upper: 1.20, lower: 1.20,
  hipX: 0.36, hipZ: 0.85, hoofH: 0.16, step: 1.06, lift: 0.19,
  legR1: 0.135, legR2: 0.085, lowR1: 0.078, lowR2: 0.058,
  texU: 2.3, texV: 1.35, neckPsi: 0.32, headPsi: -0.17,
  tailLen: 0.95, phase: 0.0
};
var CFG_CALF = {
  name: 'calf', bodyY: 1.18, bodyLen: 1.55, bodyRx: 0.34, bodyRy: 0.365,
  neckLen: 1.02, headLen: 0.42, upper: 0.53, lower: 0.53,
  hipX: 0.22, hipZ: 0.52, hoofH: 0.11, step: 0.60, lift: 0.12,
  legR1: 0.086, legR2: 0.056, lowR1: 0.05, lowR2: 0.038,
  texU: 2.0, texV: 1.2, neckPsi: 0.40, headPsi: -0.10,
  tailLen: 0.55, phase: 1.7
};
var STANCE = 0.62;
var UP = new T.Vector3(0, 1, 0);

function placeBone(mesh, a, b) {
  var dir = b.clone().sub(a);
  var len = Math.max(0.001, dir.length());
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
  mesh.scale.y = len;
}

function Giraffe(cfg, baseTex) {
  this.cfg = cfg;
  this.root = new T.Group();
  scene.add(this.root);
  this.bodyPivot = new T.Group();
  this.bodyPivot.position.y = cfg.bodyY;
  this.root.add(this.bodyPivot);

  var coatMat = new T.MeshStandardMaterial({
    map: coatClone(baseTex, cfg.texU, cfg.texV),
    bumpMap: coatClone(baseTex, cfg.texU, cfg.texV), bumpScale: 0.012,
    roughness: 0.94, metalness: 0
  });
  var legMat = new T.MeshStandardMaterial({
    map: coatClone(baseTex, cfg.texU * 0.8, cfg.texV * 0.8),
    color: 0xe4d6bb, roughness: 0.95
  });
  var darkMat = new T.MeshStandardMaterial({ color: 0x3b2b22, roughness: 0.85 });
  var hoofMat = new T.MeshStandardMaterial({ color: 0x33291f, roughness: 0.8 });
  var eyeMat = new T.MeshStandardMaterial({ color: 0x140f0b, roughness: 0.25 });
  var innerEar = new T.MeshStandardMaterial({ color: 0xa97860, roughness: 0.9 });

  /* barrel torso via lathe */
  var prof = [];
  for (var i = 0; i <= 18; i++) {
    var u = i / 18;
    var zz = -cfg.bodyLen / 2 + u * cfg.bodyLen;
    var rr = cfg.bodyRx * (0.56 + 0.44 * Math.pow(Math.sin(Math.PI * u), 0.55));
    if (u > 0.72) rr *= 1 - 0.12 * (u - 0.72) / 0.28;
    prof.push(new T.Vector2(rr, zz));
  }
  var torsoGeo = new T.LatheGeometry(prof, 26);
  torsoGeo.rotateX(Math.PI / 2);
  torsoGeo.scale(1, cfg.bodyRy / cfg.bodyRx, 1);
  var torso = new T.Mesh(torsoGeo, coatMat);
  torso.castShadow = true; torso.receiveShadow = true;
  this.bodyPivot.add(torso);

  var sphereGeo = new T.SphereGeometry(1, 16, 12);
  var chest = new T.Mesh(sphereGeo, coatMat);
  chest.position.set(0, 0.01, cfg.bodyLen * 0.38);
  chest.scale.set(cfg.bodyRx * 0.98, cfg.bodyRy * 0.98, cfg.bodyLen * 0.20);
  chest.castShadow = true; this.bodyPivot.add(chest);
  var rump = new T.Mesh(sphereGeo, coatMat);
  rump.position.set(0, 0.01, -cfg.bodyLen * 0.39);
  rump.scale.set(cfg.bodyRx * 0.96, cfg.bodyRy * 0.96, cfg.bodyLen * 0.19);
  rump.castShadow = true; this.bodyPivot.add(rump);

  /* neck: tapered, slightly curved */
  var neckGeo = new T.CylinderGeometry(cfg.hipX * 0.52, cfg.hipX * 0.84, cfg.neckLen, 16, 8);
  var np = neckGeo.attributes.position;
  for (var nvi = 0; nvi < np.count; nvi++) {
    var vy = np.getY(nvi);
    var tt = (vy + cfg.neckLen / 2) / cfg.neckLen;
    np.setZ(nvi, np.getZ(nvi) - 0.11 * tt * tt);
  }
  neckGeo.computeVertexNormals();
  var neck = new T.Group();
  neck.position.set(0, 0.10, cfg.bodyLen * 0.33);
  this.bodyPivot.add(neck);
  this.neck = neck;
  var neckMesh = new T.Mesh(neckGeo, coatMat);
  neckMesh.position.y = cfg.neckLen / 2;
  neckMesh.castShadow = true; neck.add(neckMesh);
  /* mane */
  var maneMat = new T.MeshStandardMaterial({ color: 0x6b4728, roughness: 1 });
  for (var mi = 0; mi < 14; mi++) {
    var mt = mi / 14;
    var hair = new T.Mesh(new T.ConeGeometry(cfg.hipX * 0.09, cfg.hipX * 0.34, 5), maneMat);
    hair.position.set(0, cfg.neckLen * (0.08 + mt * 0.88), -cfg.hipX * 0.60 + 0.06 * mt);
    hair.rotation.x = -0.5;
    neck.add(hair);
  }

  /* head */
  var head = new T.Group();
  head.position.y = cfg.neckLen;
  neck.add(head);
  this.head = head;
  var hl = cfg.headLen;
  var headGeo = new T.CylinderGeometry(cfg.hipX * 0.32, cfg.hipX * 0.48, hl, 12, 3);
  var headMesh = new T.Mesh(headGeo, coatMat);
  headMesh.position.y = hl * 0.5;
  headMesh.castShadow = true; head.add(headMesh);
  var muzzle = new T.Mesh(sphereGeo, new T.MeshStandardMaterial({ color: 0xbda384, roughness: 0.9 }));
  muzzle.position.y = hl;
  muzzle.scale.set(cfg.hipX * 0.33, cfg.hipX * 0.26, cfg.hipX * 0.36);
  head.add(muzzle);
  var jaw = new T.Mesh(sphereGeo, new T.MeshStandardMaterial({ color: 0x8b6f52, roughness: 0.9 }));
  jaw.position.set(0, hl * 0.88, cfg.hipX * 0.08);
  jaw.scale.set(cfg.hipX * 0.25, cfg.hipX * 0.18, cfg.hipX * 0.30);
  head.add(jaw);
  for (var side = -1; side <= 1; side += 2) {
    var nostril = new T.Mesh(sphereGeo, darkMat);
    nostril.position.set(side * cfg.hipX * 0.16, hl * 1.02, cfg.hipX * 0.20);
    nostril.scale.setScalar(cfg.hipX * 0.055);
    head.add(nostril);
    var eye = new T.Mesh(sphereGeo, eyeMat);
    eye.position.set(side * cfg.hipX * 0.44, hl * 0.66, cfg.hipX * 0.16);
    eye.scale.setScalar(cfg.hipX * 0.085);
    head.add(eye);
    var brow = new T.Mesh(sphereGeo, coatMat);
    brow.position.set(side * cfg.hipX * 0.44, hl * 0.78, cfg.hipX * 0.15);
    brow.scale.set(cfg.hipX * 0.15, cfg.hipX * 0.09, cfg.hipX * 0.10);
    head.add(brow);
    var ear = new T.Mesh(new T.ConeGeometry(cfg.hipX * 0.20, cfg.hipX * 0.55, 7), coatMat);
    ear.position.set(side * cfg.hipX * 0.62, hl * 0.42, -cfg.hipX * 0.06);
    ear.rotation.z = side * 1.15;
    ear.rotation.x = -0.25;
    ear.castShadow = true; head.add(ear);
    var earIn = new T.Mesh(new T.ConeGeometry(cfg.hipX * 0.13, cfg.hipX * 0.40, 7), innerEar);
    earIn.position.copy(ear.position);
    earIn.position.z += cfg.hipX * 0.04;
    earIn.rotation.copy(ear.rotation);
    head.add(earIn);
    var horn = new T.Mesh(new T.CylinderGeometry(cfg.hipX * 0.055, cfg.hipX * 0.07, cfg.hipX * 0.42, 7), coatMat);
    horn.position.set(side * cfg.hipX * 0.27, hl * 0.30, -cfg.hipX * 0.02);
    horn.rotation.z = side * 0.12;
    head.add(horn);
    var knob = new T.Mesh(sphereGeo, darkMat);
    knob.position.set(side * cfg.hipX * 0.30, hl * 0.30 + cfg.hipX * 0.22, -cfg.hipX * 0.02);
    knob.scale.setScalar(cfg.hipX * 0.09);
    head.add(knob);
  }

  /* tail */
  var tail = new T.Group();
  tail.position.set(0, 0.02, -cfg.bodyLen * 0.48);
  this.bodyPivot.add(tail);
  this.tail = tail;
  var tailBone = new T.Mesh(new T.CylinderGeometry(0.035, 0.055, cfg.tailLen, 7), coatMat);
  tailBone.position.set(0, -cfg.tailLen * 0.45, -cfg.tailLen * 0.22);
  tailBone.rotation.x = -0.42;
  tail.add(tailBone);
  var tuft = new T.Mesh(new T.ConeGeometry(0.075, cfg.tailLen * 0.42, 7), darkMat);
  tuft.position.set(0, -cfg.tailLen * 0.92, -cfg.tailLen * 0.46);
  tuft.rotation.x = -0.42;
  tail.add(tuft);

  /* four legs, with two-bone IK */
  this.legs = [];
  var upperGeo = new T.CylinderGeometry(cfg.legR1, cfg.legR2, 1, 12);
  var lowerGeo = new T.CylinderGeometry(cfg.lowR1, cfg.lowR2, 1, 12);
  var kneeGeo = new T.SphereGeometry(cfg.legR2 * 1.35, 10, 8);
  var fetGeo = new T.SphereGeometry(cfg.lowR2 * 1.25, 8, 6);
  var hoofGeo = new T.CylinderGeometry(cfg.lowR2 * 1.25, cfg.lowR2 * 1.6, 1, 10);
  var offsets = [0.0, 0.5, 0.5, 0.0];
  for (var li = 0; li < 4; li++) {
    var isFront = li < 2;
    var sx = li % 2 === 0 ? -1 : 1;
    var hipX = sx * cfg.hipX;
    var hipZ = isFront ? cfg.hipZ : -cfg.hipZ;
    var upper = new T.Mesh(upperGeo, legMat);
    var lower = new T.Mesh(lowerGeo, legMat);
    var knee = new T.Mesh(kneeGeo, legMat);
    var fet = new T.Mesh(fetGeo, legMat);
    var hoof = new T.Mesh(hoofGeo, hoofMat);
    upper.castShadow = lower.castShadow = hoof.castShadow = true;
    this.root.add(upper); this.root.add(lower); this.root.add(knee);
    this.root.add(fet); this.root.add(hoof);
    this.legs.push({
      i: li, hipX: hipX, hipZ: hipZ, front: isFront, side: sx,
      bend: isFront ? -1 : 1, offset: offsets[li],
      upper: upper, lower: lower, knee: knee, fet: fet, hoof: hoof,
      inStance: true, anchor: new T.Vector3(), repos: 0,
      reposStart: new T.Vector3(), reposEnd: new T.Vector3(),
      nextAnchor: new T.Vector3(), swingStart: new T.Vector3()
    });
  }
  this.gaitDist = 0;
  this.tmpFoot = new T.Vector3();
  this.tmpHip = new T.Vector3();
  this.tmpAnkle = new T.Vector3();
}

Giraffe.prototype.predictLanding = function (leg, extraLocalZ) {
  var yaw = this.root.rotation.y;
  var c = Math.cos(yaw), s = Math.sin(yaw);
  var lx = leg.hipX, lz = leg.hipZ + extraLocalZ;
  var wx = this.root.position.x + lx * c + lz * s;
  var wz = this.root.position.z - lx * s + lz * c;
  return new T.Vector3(wx, terrainHeight(wx, wz) + 0.02, wz);
};

Giraffe.prototype.initFeet = function () {
  var cfg = this.cfg;
  var stanceDist = cfg.step * STANCE;
  for (var i = 0; i < this.legs.length; i++) {
    var leg = this.legs[i];
    var ph = (this.gaitDist / cfg.step + leg.offset) % 1;
    var land = this.predictLanding(leg, cfg.step * (1 - STANCE / 2));
    var touch = this.predictLanding(leg, stanceDist / 2);
    if (ph < STANCE) {
      leg.inStance = true;
      leg.anchor.copy(touch).lerp(land, smoothstep(0, 1, ph / STANCE));
      leg.nextAnchor.copy(land);
    } else {
      leg.inStance = false;
      leg.swingStart.copy(touch).lerp(land, 0.35);
      leg.nextAnchor.copy(land);
    }
  }
};

Giraffe.prototype.solveLeg = function (leg, ankleWorld, splay) {
  var yaw = this.root.rotation.y;
  var c = Math.cos(yaw), s = Math.sin(yaw);
  var dx = ankleWorld.x - this.root.position.x;
  var dz = ankleWorld.z - this.root.position.z;
  var lx = dx * c - dz * s;
  var lz = dx * s + dz * c;
  var ly = ankleWorld.y - this.root.position.y;

  var H = this.tmpHip.set(leg.hipX, this.bodyPivot.position.y - 0.08, leg.hipZ);
  var F = this.tmpAnkle.set(lx, ly, lz);
  var v = F.clone().sub(H);
  var D = v.length();
  var u = this.cfg.upper, l = this.cfg.lower;
  var Dc = Math.min(D, u + l - 0.002);
  var vn = v.clone().normalize();
  var a = (u * u - l * l + Dc * Dc) / (2 * Dc);
  var h = Math.sqrt(Math.max(0, u * u - a * a));

  var hx = lx - H.x, hz = lz - H.z;
  var hl = Math.sqrt(hx * hx + hz * hz);
  var dirX = hl > 1e-4 ? hx / hl : 0;
  var dirZ = hl > 1e-4 ? hz / hl : 1;
  var perp;
  if (leg.front) {
    /* front knees splay sideways when the body crouches to drink */
    var sx = leg.side * 0.95, sz = -0.30;
    perp = new T.Vector3(lerp(dirX, sx, splay), 0, lerp(dirZ, sz, splay));
  } else {
    perp = new T.Vector3(dirX, 0, dirZ);
  }
  perp.addScaledVector(vn, -perp.dot(vn));
  if (perp.lengthSq() < 1e-6) perp.set(dirX, 0, dirZ);
  perp.normalize();
  var knee = H.clone().addScaledVector(vn, a).addScaledVector(perp, h * leg.bend);
  var endpoint = H.clone().addScaledVector(vn, Dc);

  placeBone(leg.upper, H, knee);
  placeBone(leg.lower, knee, endpoint);
  leg.knee.position.copy(knee);
  leg.fet.position.copy(endpoint);

  /* hoof hangs below the fetlock */
  var hoofDir = endpoint.clone().sub(knee).normalize();
  var hoofCenter = endpoint.clone().addScaledVector(hoofDir, this.cfg.hoofH * 0.5);
  leg.hoof.position.copy(hoofCenter);
  leg.hoof.quaternion.setFromUnitVectors(UP, hoofDir);
  leg.hoof.scale.y = this.cfg.hoofH;
};

Giraffe.prototype.updateLegs = function (dt, speed, stumble, crouch) {
  var cfg = this.cfg;
  if (speed > 0.02) this.gaitDist += speed * dt;
  var splay = crouch * 0.85;
  var yaw = this.root.rotation.y;
  var cy = Math.cos(yaw), sy = Math.sin(yaw);

  for (var i = 0; i < this.legs.length; i++) {
    var leg = this.legs[i];
    var foot = this.tmpFoot;

    if (leg.repos > 0) {
      /* a deliberate pivot step while standing */
      leg.repos += dt;
      var ru = clamp(leg.repos / 0.32, 0, 1);
      var rs = ru * ru * (3 - 2 * ru);
      foot.lerpVectors(leg.reposStart, leg.reposEnd, rs);
      foot.y += Math.sin(Math.PI * ru) * cfg.lift * 0.75;
      if (ru >= 1) { leg.anchor.copy(leg.reposEnd); leg.inStance = true; leg.repos = 0; }
    } else if (speed <= 0.02) {
      /* planted hooves stay put; when a turn leaves one behind, step it under
         the shoulder instead of stretching or sliding it */
      var hx = this.root.position.x + leg.hipX * cy + leg.hipZ * sy;
      var hz = this.root.position.z - leg.hipX * sy + leg.hipZ * cy;
      var ddx = leg.inStance ? leg.anchor.x - hx : leg.swingStart.x - hx;
      var ddz = leg.inStance ? leg.anchor.z - hz : leg.swingStart.z - hz;
      var far = Math.sqrt(ddx * ddx + ddz * ddz) > cfg.step * 0.34;
      if (!leg.inStance || far) {
        leg.repos = 0.0001;
        leg.reposStart.copy(leg.inStance ? leg.anchor : leg.swingStart);
        leg.inStance = false;
        leg.reposEnd.set(hx, terrainHeight(hx, hz) + 0.02, hz);
        foot.copy(leg.reposStart);
      } else {
        foot.copy(leg.anchor);
      }
    } else {
      var ph = ((this.gaitDist / cfg.step) + leg.offset) % 1;
      if (ph < 0) ph += 1;
      if (ph < STANCE) {
        if (!leg.inStance) { leg.anchor.copy(leg.nextAnchor); leg.inStance = true; }
        foot.copy(leg.anchor);
      } else {
        if (leg.inStance) {
          leg.inStance = false;
          leg.swingStart.copy(leg.anchor);
          leg.nextAnchor.copy(this.predictLanding(leg, cfg.step * (1 - STANCE / 2)));
        }
        var u = (ph - STANCE) / (1 - STANCE);
        var sm = u * u * (3 - 2 * u);
        foot.lerpVectors(leg.swingStart, leg.nextAnchor, sm);
        foot.y += Math.sin(Math.PI * u) * cfg.lift;
      }
    }

    /* stumble: one fore hoof catches, lifts and is set down again */
    if (stumble > 0.01 && leg.i === 0) {
      foot.y += 0.20 * stumble * cfg.bodyY / 2.55;
      foot.x += 0.08 * stumble;
    }
    var ankleWorld = foot.clone();
    ankleWorld.y += cfg.hoofH;
    this.solveLeg(leg, ankleWorld, splay);
  }
};

Giraffe.prototype.update = function (dt, t, st) {
  var cfg = this.cfg;
  this.root.position.set(st.x, terrainHeight(st.x, st.z), st.z);
  this.root.rotation.y = st.yaw;
  var crouch = st.lower / (cfg.name === 'adult' ? 1.22 : 0.55);
  this.bodyPivot.position.y = cfg.bodyY - st.lower - 0.22 * st.stumble;
  this.bodyPivot.rotation.x = st.pitch + 0.24 * st.stumble;
  this.bodyPivot.rotation.z = st.roll + 0.11 * st.stumble * (cfg.name === 'calf' ? 1 : 0);
  this.neck.rotation.x = st.neckPsi + 0.18 * st.stumble;
  this.head.rotation.x = st.headPsiRel - 0.22 * st.stumble;
  this.tail.rotation.z = Math.sin(t * 3.1 + cfg.phase) * 0.22 + st.stumble * 0.5;
  this.tail.rotation.x = Math.sin(t * 2.2 + cfg.phase) * 0.10;
  this.updateLegs(dt, st.speed, st.stumble, clamp(crouch, 0, 1));
};

/* ------------------------------------------------------------------ */
/* paths and timeline                                                  */
/* ------------------------------------------------------------------ */
var P0 = new T.Vector3(13, 0, 8);
var P1 = new T.Vector3(6.6, 0, 2.2);
function V(x, z) { return new T.Vector3(x, 0, z); }
var approach = new T.CatmullRomCurve3([P0, V(11, 6.4), V(8.8, 4.2), P1], false, 'catmullrom', 0.4);
var depart = new T.CatmullRomCurve3([
  P1, V(9, 0), V(12, 0), V(14.5, 4),
  V(15, 9.6), P0
], false, 'catmullrom', 0.4);
var approachLen = approach.getLength();
var departLen = depart.getLength();
var T_APP = 5.4, T_DOWN = 6.2, T_UP = 9.2, T_LEAVE = 10.0, LOOP = 20.0;
var drinkYaw = Math.atan2(P1.x - 8.8, P1.z - 4.2);
var leaveYaw = Math.atan2(9 - P1.x, 0 - P1.z);

var mother = new Giraffe(CFG_ADULT, coatAdult);
var calf = new Giraffe(CFG_CALF, coatCalf);

/* neck two-link IK for drinking */
var drinkPsi = { neck: CFG_ADULT.neckPsi, head: CFG_ADULT.headPsi };
function solveDrink(bodyLocalY, yaw, rootX, rootZ) {
  var cfg = CFG_ADULT;
  var fx = Math.sin(drinkYaw), fz = Math.cos(drinkYaw);
  var tx = rootX + fx * 3.0, tz = rootZ + fz * 3.0;
  var dx = tx - rootX, dz = tz - rootZ;
  var lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  var lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  var sy = bodyLocalY + 0.10;
  var sz = cfg.bodyLen * 0.33;
  var ddz = lz - sz, ddy = (WATER_LEVEL + 0.01 - terrainHeight(rootX, rootZ)) - sy;
  var D = Math.sqrt(ddz * ddz + ddy * ddy);
  var L1 = cfg.neckLen, L2 = cfg.headLen;
  D = clamp(D, Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.01);
  var gamma = Math.atan2(ddz, ddy);
  var A = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
  var psi1 = gamma - A;
  var pollY = sy + L1 * Math.cos(psi1);
  var pollZ = sz + L1 * Math.sin(psi1);
  var psi2abs = Math.atan2(lz - pollZ, (WATER_LEVEL + 0.01 - terrainHeight(rootX, rootZ)) - pollY);
  drinkPsi.neck = psi1;
  drinkPsi.head = psi2abs - psi1;
}
solveDrink(CFG_ADULT.bodyY - 1.22, drinkYaw, P1.x, P1.z);

function motherState(t) {
  var st = {
    x: P0.x, z: P0.z, yaw: 0, speed: 0, lower: 0,
    pitch: 0, roll: 0, stumble: 0,
    neckPsi: CFG_ADULT.neckPsi, headPsiRel: CFG_ADULT.headPsi, walk: false, drink: 0
  };
  if (t < T_APP) {
    var u = t / T_APP;
    var p = approach.getPoint(u);
    var tan = approach.getTangent(u).normalize();
    st.x = p.x; st.z = p.z;
    st.yaw = Math.atan2(tan.x, tan.z);
    st.speed = approachLen / T_APP;
    st.walk = true;
  } else if (t < T_LEAVE) {
    st.x = P1.x; st.z = P1.z;
    var amt = smoothstep(T_APP, T_DOWN, t) * (1 - smoothstep(T_UP, T_LEAVE, t));
    st.lower = amt * 1.22;
    st.drink = smoothstep(T_APP + 0.55, T_DOWN + 0.2, t) * (1 - smoothstep(T_UP, T_LEAVE - 0.2, t));
    st.yaw = angleLerp(drinkYaw, leaveYaw, smoothstep(T_UP + 0.1, T_LEAVE, t));
    st.speed = 0;
    st.pitch = amt * 0.05;
    var bl = CFG_ADULT.bodyY - st.lower;
    solveDrink(bl, st.yaw, st.x, st.z);
    st.neckPsi = lerp(CFG_ADULT.neckPsi, drinkPsi.neck, smoothstep(T_APP, T_DOWN, t) * (1 - smoothstep(T_UP + 0.1, T_LEAVE, t)));
    st.headPsiRel = lerp(CFG_ADULT.headPsi, drinkPsi.head, smoothstep(T_APP, T_DOWN, t) * (1 - smoothstep(T_UP + 0.1, T_LEAVE, t)));
  } else {
    var u2 = (t - T_LEAVE) / (LOOP - T_LEAVE);
    var p2 = depart.getPoint(u2);
    var tan2 = depart.getTangent(u2).normalize();
    st.x = p2.x; st.z = p2.z;
    st.yaw = Math.atan2(tan2.x, tan2.z);
    st.speed = departLen / (LOOP - T_LEAVE);
    st.walk = true;
  }
  return st;
}

/* mother position history so the calf can follow with a delay */
var history = [];
function motherAt(t) {
  if (t < 0) {
    var tan = approach.getTangent(0).normalize();
    return { x: P0.x + tan.x * t * 1.7, z: P0.z + tan.z * t * 1.7,
      yaw: Math.atan2(tan.x, tan.z), speed: 1.7, lower: 0, drink: 0 };
  }
  return motherState(Math.min(t, LOOP - 0.0001));
}
function recordHistory(t, st) {
  history.push({ t: t, x: st.x, z: st.z, yaw: st.yaw });
  while (history.length > 2 && history[1].t < t - 4) history.shift();
}
function sampleHistory(t) {
  if (t <= history[0].t) return history[0];
  for (var i = history.length - 2; i >= 0; i--) {
    if (history[i].t <= t && history[i + 1].t >= t) {
      var a = history[i], b = history[i + 1];
      var u = (t - a.t) / Math.max(0.0001, b.t - a.t);
      return { x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u), yaw: angleLerp(a.yaw, b.yaw, u) };
    }
  }
  return history[history.length - 1];
}

var lastCalfPos = null;
function calfState(t) {
  var delay = 1.15;
  var h = sampleHistory(t - delay);
  var yaw = h.yaw;
  var c = Math.cos(yaw), s = Math.sin(yaw);
  /* follow slightly to the mother's right so they never overlap */
  var side = 1.75;
  var x = h.x + c * side;
  var z = h.z - s * side;
  var stumble = bump(t, 4.05, 1.35) + 0.55 * bump(t, 12.7, 0.95);
  stumble = Math.min(1, stumble);
  if (stumble > 0.01) {
    var fwd = 0.13 * stumble;
    x += Math.sin(yaw) * fwd;
    z += Math.cos(yaw) * fwd;
  }
  var speed = 0;
  if (lastCalfPos) speed = Math.sqrt((x - lastCalfPos.x) * (x - lastCalfPos.x) + (z - lastCalfPos.z) * (z - lastCalfPos.z)) / Math.max(0.0001, dtGlobal);
  lastCalfPos = { x: x, z: z };

  /* hard separation constraint: never pass through the mother */
  var m = motherState(t);
  var ddx = x - m.x, ddz = z - m.z;
  var d = Math.sqrt(ddx * ddx + ddz * ddz);
  var minD = 2.25;
  if (d < minD) {
    if (d < 0.001) { ddx = 1; ddz = 0; d = 1; }
    var push = (minD - d) / d;
    x += ddx * push; z += ddz * push;
  }

  return {
    x: x, z: z, yaw: yaw, speed: clamp(speed, 0, 3.5),
    lower: 0, pitch: 0, roll: 0.06 * stumble, stumble: stumble,
    neckPsi: CFG_CALF.neckPsi + 0.10 * stumble,
    headPsiRel: CFG_CALF.headPsiRel - 0.14 * stumble, walk: speed > 0.05, drink: 0
  };
}

/* ------------------------------------------------------------------ */
/* simulation step                                                     */
/* ------------------------------------------------------------------ */
var dtGlobal = 1 / 60;
var simTime = 0;
var lastDrinkRipple = -1;
var lastDrip = -1;
var muzzleWorld = new T.Vector3();

function simulate(dt, t) {
  dtGlobal = dt;
  simTime = t;
  var ms = motherState(t);
  mother.update(dt, t, ms);
  recordHistory(t, ms);
  var cs = calfState(t);
  calf.update(dt, t, cs);

  mother.root.updateMatrixWorld(true);
  mother.head.localToWorld(muzzleWorld.set(0, CFG_ADULT.headLen, 0));

  if (ms.drink > 0.85) {
    if (t - lastDrinkRipple > 0.27) {
      lastDrinkRipple = t;
      spawnRipple(muzzleWorld.x, muzzleWorld.z, 0.085 + Math.random() * 0.03);
    }
  }
  if (t > T_UP - 0.05 && t < T_LEAVE + 0.85) {
    if (muzzleWorld.y > WATER_LEVEL + 0.06 && t - lastDrip > 0.11) {
      lastDrip = t;
      spawnDrip(muzzleWorld);
      if (Math.random() < 0.5) spawnDrip(muzzleWorld);
    }
  }
  /* a small disturbance when she reaches the water */
  if (t > T_DOWN - 0.25 && t < T_DOWN + 0.05 && Math.random() < 0.25) {
    spawnRipple(P1.x - 1.0, P1.z - 0.4, 0.05);
  }

  updateWater(t);
  updateDrips(dt, t);
}

function resetSim() {
  ripples.length = 0;
  for (var i = 0; i < drips.length; i++) { drips[i].active = false; drips[i].mesh.visible = false; }
  history.length = 0;
  lastCalfPos = null;
  mother.gaitDist = 0;
  calf.gaitDist = 0;
  mother.root.position.set(P0.x, terrainHeight(P0.x, P0.z), P0.z);
  mother.root.rotation.y = Math.atan2(approach.getTangent(0).x, approach.getTangent(0).z);
  mother.initFeet();
  for (var mi = 0; mi < mother.legs.length; mi++) mother.legs[mi].repos = 0;
  var h0 = motherAt(-1.15);
  var side0 = 1.75;
  calf.root.position.set(
    h0.x + Math.cos(h0.yaw) * side0,
    terrainHeight(h0.x + Math.cos(h0.yaw) * side0, h0.z - Math.sin(h0.yaw) * side0),
    h0.z - Math.sin(h0.yaw) * side0
  );
  calf.root.rotation.y = h0.yaw;
  calf.initFeet();
  for (var ci = 0; ci < calf.legs.length; ci++) calf.legs[ci].repos = 0;
  seedHistory();
}

function seedHistory() {
  history.length = 0;
  for (var s = -2.0; s < 0; s += 1 / 30) recordHistory(s, motherAt(s));
}

/* optional deterministic screenshot time (no visible UI) */
var debugParam = null;
try {
  var q = new URLSearchParams(window.location.search).get('t');
  if (q !== null) debugParam = parseFloat(q);
} catch (e) { debugParam = null; }

/* internal diagnostic handle (used only by local test harnesses) */
window.__dbg = {
  mother: mother, calf: calf, terrainHeight: terrainHeight, waterLevel: WATER_LEVEL,
  ripples: ripples, drips: drips, motherState: motherState, calfState: calfState,
  getSimTime: function () { return simTime; }
};

var clock = new T.Clock();
if (debugParam !== null && !isNaN(debugParam)) {
  resetSim();
  var target = clamp(debugParam, 0, LOOP - 0.001);
  for (var step = 0; step < target; step += 1 / 60) simulate(1 / 60, step + 1 / 60);
  updateCamera();
  renderer.render(scene, camera);
  window.__diag = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, cam: camera.position.toArray() };
  window.__ready = true;
} else {
  resetSim();
  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    var prevTime = simTime;
    simTime = (simTime + dt) % LOOP;
    if (simTime < prevTime) {
      /* seamless wrap: rebuild the mother's pre-start history */
      seedHistory();
      lastCalfPos = null;
    }
    simulate(dt, simTime);
    updateCamera();
    renderer.render(scene, camera);
    window.__diag = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, cam: camera.position.toArray() };
  }
  animate();
  window.__ready = true;
}
})();
