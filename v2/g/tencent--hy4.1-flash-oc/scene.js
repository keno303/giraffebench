(function () {
'use strict';

// ---------------------------------------------------------------------------
// Globals & helpers
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;
const WATER_A = 2.25, WATER_B = 1.85; // waterhole half-axes (irregular ellipse)
const LOOP_T = 19.5;
const T_APPROACH = 5.0, T_DRINK = 4.0;
const MAX_RIPPLES = 18;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function ease(t) { return t * t * (3 - 2 * t); }
function wrap(v, m) { return ((v % m) + m) % m; }
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---------------------------------------------------------------------------
// Renderer, scene, camera, lights, sky
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd8c39c, 0.012);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 220);

const SUN_DIR = V(-0.62, 0.70, -0.35).normalize();
const hemi = new THREE.HemisphereLight(0xc9ddf2, 0x8a6e48, 0.86);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe7bd, 1.85);
sun.position.copy(SUN_DIR).multiplyScalar(30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
sun.shadow.camera.top = 13; sun.shadow.camera.bottom = -13;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xa8c3d8, 0.35);
fill.position.set(8, 5, -10);
scene.add(fill);

// Procedural sky dome
const skyGeo = new THREE.SphereGeometry(120, 32, 20);
const skyColors = [];
const skyPos = skyGeo.attributes.position;
const skyTop = new THREE.Color(0x4c86b8), skyMid = new THREE.Color(0x9fc4dc), skyHor = new THREE.Color(0xf0d9ad);
for (let i = 0; i < skyPos.count; i++) {
  const y = skyPos.getY(i) / 120;
  const c = new THREE.Color();
  if (y > 0.15) c.copy(skyMid).lerp(skyTop, smoothstep(0.15, 0.85, y));
  else c.copy(skyHor).lerp(skyMid, smoothstep(-0.05, 0.15, y));
  skyColors.push(c.r, c.g, c.b);
}
skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyColors, 3));
scene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));

// Sun glow disc
const glowGeo = new THREE.CircleGeometry(5.5, 32);
const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0.55, fog: false, depthWrite: false });
const glow = new THREE.Mesh(glowGeo, glowMat);
glow.position.copy(SUN_DIR).multiplyScalar(100);
glow.lookAt(0, 2, 0);
scene.add(glow);

// ---------------------------------------------------------------------------
// Terrain (uneven ground + waterhole basin)
// ---------------------------------------------------------------------------
function shoreQ(x, z) {
  const th = Math.atan2(z, x);
  const wob = 1 + 0.075 * Math.sin(3 * th + 0.6) + 0.045 * Math.cos(5 * th - 1.1);
  return Math.hypot(x / WATER_A, z / WATER_B) / wob;
}

function terrainH(x, z) {
  const q = shoreQ(x, z);
  let h = q <= 1
    ? -0.52 * (1 - q * q)
    : 0.55 * (1 - Math.exp(-(q - 1) * 1.45)) + 0.045 * Math.pow(q - 1, 1.4);
  const und = smoothstep(0.97, 1.45, q);
  h += und * (0.14 * Math.sin(0.55 * x + 0.35 * z) + 0.10 * Math.cos(0.42 * z - 0.6 * x) + 0.045 * Math.sin(1.4 * x - 0.9 * z));
  // small hummocks on the animals' route
  h += 0.13 * Math.exp(-((x - 1.2) * (x - 1.2) + (z - 2.2) * (z - 2.2)) / 0.42);
  h += 0.11 * Math.exp(-((x + 3.4) * (x + 3.4) + (z + 1.9) * (z + 1.9)) / 0.55);
  h += 0.07 * Math.exp(-((x - 2.8) * (x - 2.8) + (z - 0.4) * (z - 0.4)) / 0.35);
  return h;
}

function terrainNormal(x, z) {
  const e = 0.06;
  return V(terrainH(x - e, z) - terrainH(x + e, z), 2 * e, terrainH(x, z - e) - terrainH(x, z + e)).normalize();
}

(function buildTerrain() {
  const SIZE = 90, SEG = 210;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dry = new THREE.Color(0xb99a68), dry2 = new THREE.Color(0x9d8759);
  const wet = new THREE.Color(0x6a563c), mud = new THREE.Color(0x4b3f2e);
  const grass = new THREE.Color(0x8b8b4f);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainH(x, z);
    pos.setY(i, h);
    const q = shoreQ(x, z);
    const n = hash2(Math.floor(x * 1.7), Math.floor(z * 1.7));
    c.copy(dry).lerp(dry2, n * 0.65);
    c.lerp(grass, smoothstep(0.45, 0.85, hash2(x * 0.35, z * 0.35)) * 0.32 * smoothstep(1.3, 2.5, q));
    if (q < 1.26) c.lerp(wet, smoothstep(1.26, 1.0, q) * 0.85);
    if (q < 1.03) c.lerp(mud, smoothstep(1.03, 0.6, q) * 0.9);
    const shade = 0.92 + 0.14 * hash2(x * 3.1, z * 2.3);
    colors[i * 3] = c.r * shade; colors[i * 3 + 1] = c.g * shade; colors[i * 3 + 2] = c.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
  mesh.receiveShadow = true;
  scene.add(mesh);
})();

// ---------------------------------------------------------------------------
// Water surface with animated ripples
// ---------------------------------------------------------------------------
const ripples = [];
for (let i = 0; i < MAX_RIPPLES; i++) ripples.push(new THREE.Vector4(0, 0, -100, 0));
let rippleCursor = 0;
let simTime = 0;

function addRipple(x, z, strength) {
  const r = ripples[rippleCursor];
  r.set(x, z, simTime, strength);
  rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
}

const waterUniforms = {
  uTime: { value: 0 },
  uRipples: { value: ripples },
  uSunDir: { value: SUN_DIR.clone() },
  uA: { value: WATER_A },
  uB: { value: WATER_B }
};

const waterVertex = `
  uniform float uTime;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  uniform float uA, uB;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vQ;
  varying float vRip;

  float shoreQ(vec2 p) {
    float th = atan(p.y, p.x);
    float wob = 1.0 + 0.075 * sin(3.0 * th + 0.6) + 0.045 * cos(5.0 * th - 1.1);
    return length(vec2(p.x / uA, p.y / uB)) / wob;
  }
  float waveH(vec2 p) {
    float h = 0.006 * sin(p.x * 2.4 + uTime * 1.3) * cos(p.y * 2.1 - uTime * 0.9)
            + 0.004 * sin((p.x + p.y) * 3.6 + uTime * 1.7);
    float rip = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age >= 0.0 && age < 3.6 && r.w > 0.001) {
        float d = length(p - r.xy);
        float front = age * 1.05;
        float dr = d - front;
        float env = exp(-dr * dr * 7.0) * exp(-age * 1.05) * r.w;
        rip += 0.034 * env * sin(dr * 24.0);
      }
    }
    return h + rip;
  }
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float h = waveH(wp.xz);
    wp.y += h;
    float e = 0.035;
    float hx = waveH(wp.xz + vec2(e, 0.0)) - waveH(wp.xz - vec2(e, 0.0));
    float hz = waveH(wp.xz + vec2(0.0, e)) - waveH(wp.xz - vec2(0.0, e));
    vNormalW = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));
    vWorld = wp.xyz;
    vQ = shoreQ(wp.xz);
    vRip = h;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const waterFragment = `
  uniform float uTime;
  uniform vec3 uSunDir;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vQ;
  varying float vRip;
  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 deep = vec3(0.055, 0.125, 0.115);
    vec3 shallow = vec3(0.17, 0.175, 0.115);
    vec3 body = mix(deep, shallow, smoothstep(0.15, 1.0, vQ));
    vec3 sky = mix(vec3(0.52, 0.62, 0.68), vec3(0.26, 0.44, 0.60), clamp(N.y * 0.4 + 0.3, 0.0, 1.0));
    vec3 col = mix(body, sky, fres * 0.42 + 0.06);
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 180.0);
    col += vec3(1.0, 0.92, 0.72) * spec * 0.45;
    float rippleGlow = clamp(abs(vRip) * 10.0, 0.0, 1.0);
    col += vec3(0.26, 0.30, 0.27) * rippleGlow * 0.50;
    float edge = 1.0 - smoothstep(0.955, 1.015, vQ);
    col = mix(col, vec3(0.55, 0.50, 0.36), smoothstep(0.90, 1.0, vQ) * 0.25);
    gl_FragColor = vec4(col, edge * 0.86);
  }
`;

(function buildWater() {
  const RINGS = 44, SEGS = 128;
  const verts = [], idx = [];
  for (let j = 0; j <= RINGS; j++) {
    const r = (j / RINGS) * 1.025;
    for (let i = 0; i <= SEGS; i++) {
      const th = (i / SEGS) * TAU;
      const wob = 1 + 0.075 * Math.sin(3 * th + 0.6) + 0.045 * Math.cos(5 * th - 1.1);
      verts.push(r * WATER_A * wob * Math.cos(th), 0, r * WATER_B * wob * Math.sin(th));
    }
  }
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < SEGS; i++) {
      const a = j * (SEGS + 1) + i, b = a + SEGS + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: waterUniforms, vertexShader: waterVertex, fragmentShader: waterFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  scene.add(mesh);
})();

// ---------------------------------------------------------------------------
// Procedural coat textures (distinct for mother and calf)
// ---------------------------------------------------------------------------
const COAT_TILE = 2.4;

function makeMotherCoat() {
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const GX = 10, GY = 10;
  const seeds = [];
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
    seeds.push({ x: (gx + 0.18 + 0.64 * hash2(gx + 3.1, gy + 7.7)) * W / GX,
                 y: (gy + 0.18 + 0.64 * hash2(gx + 11.3, gy + 2.5)) * H / GY,
                 v: hash2(gx + 19.2, gy + 5.4) });
  }
  const at = (gx, gy) => seeds[((gy + GY) % GY) * GX + ((gx + GX) % GX)];
  const cw = W / GX, ch = H / GY;
  for (let py = 0; py < H; py++) {
    const gy = Math.floor(py / ch);
    for (let px = 0; px < W; px++) {
      const gx = Math.floor(px / cw);
      let d1 = 1e9, d2 = 1e9, v1 = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const wx = gx + ox, wy = gy + oy;
        const s = at(wx, wy);
        const sx = s.x + Math.floor(wx / GX) * W, sy = s.y + Math.floor(wy / GY) * H;
        const dd = Math.hypot(px - sx, py - sy);
        if (dd < d1) { d2 = d1; d1 = dd; v1 = s.v; }
        else if (dd < d2) d2 = dd;
      }
      const border = d2 - d1;
      const patch = smoothstep(8.5, 13.0, border);
      const grain = (hash2(px * 0.7, py * 0.7) - 0.5) * 14;
      const baseR = 236, baseG = 210, baseB = 165;
      const patchR = 145 + v1 * 28, patchG = 86 + v1 * 18, patchB = 50 + v1 * 12;
      const k = (py * W + px) * 4;
      d[k] = clamp(lerp(baseR, patchR, patch) + grain, 0, 255);
      d[k + 1] = clamp(lerp(baseG, patchG, patch) + grain * 0.8, 0, 255);
      d[k + 2] = clamp(lerp(baseB, patchB, patch) + grain * 0.6, 0, 255);
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

function makeCalfCoat() {
  // Calf: fewer, larger, softer-edged irregular patches on a paler cream coat
  const W = 512, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H), d = img.data;
  const GX = 8, GY = 8, CW = W / GX, CH = H / GY;
  const seeds = [];
  for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
    seeds.push({ x: (gx + 0.2 + 0.6 * hash2(gx + 4.7, gy + 9.1)) * CW,
                 y: (gy + 0.2 + 0.6 * hash2(gx + 17.3, gy + 1.9)) * CH,
                 v: hash2(gx + 8.8, gy + 13.2) });
  }
  const at = (gx, gy) => seeds[((gy + GY) % GY) * GX + ((gx + GX) % GX)];
  for (let py = 0; py < H; py++) {
    const gy = Math.floor(py / CH);
    for (let px = 0; px < W; px++) {
      const gx = Math.floor(px / CW);
      let d1 = 1e9, d2 = 1e9, v1 = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const wx = gx + ox, wy = gy + oy;
        const s = at(wx, wy);
        const sx = s.x + Math.floor(wx / GX) * W, sy = s.y + Math.floor(wy / GY) * H;
        const dd = Math.hypot(px - sx, py - sy);
        if (dd < d1) { d2 = d1; d1 = dd; v1 = s.v; }
        else if (dd < d2) d2 = dd;
      }
      const warp = 2.5 * Math.sin(px * 0.055) * Math.cos(py * 0.048);
      const patch = smoothstep(13.0 + warp, 23.0 + warp, d2 - d1);
      const grain = (hash2(px * 0.6, py * 0.6) - 0.5) * 12;
      const baseR = 240, baseG = 224, baseB = 189;
      const pr = 152 + v1 * 26, pg = 94 + v1 * 18, pb = 56 + v1 * 12;
      const k = (py * W + px) * 4;
      d[k] = clamp(lerp(baseR, pr, patch) + grain, 0, 255);
      d[k + 1] = clamp(lerp(baseG, pg, patch) + grain * 0.9, 0, 255);
      d[k + 2] = clamp(lerp(baseB, pb, patch) + grain * 0.7, 0, 255);
      d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c);
}

function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const motherCoat = makeMotherCoat();
const calfCoat = makeCalfCoat();

function coatMaterial(tex) {
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
}
const darkMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.85 });
const hoofMat = new THREE.MeshStandardMaterial({ color: 0x26221d, roughness: 0.72 });
const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120e0a, roughness: 0.18, metalness: 0.05 });
const maneMat = new THREE.MeshStandardMaterial({ color: 0x4b2d1a, roughness: 0.95 });
const calfManeMat = new THREE.MeshStandardMaterial({ color: 0x8a5a35, roughness: 0.98 });
const motherJointMat = new THREE.MeshStandardMaterial({ color: 0xb28a5e, roughness: 0.92 });
const calfJointMat = new THREE.MeshStandardMaterial({ color: 0xd5bd94, roughness: 0.92 });

// ---------------------------------------------------------------------------
// Path system (closed Catmull-Rom, arc-length parameterized)
// ---------------------------------------------------------------------------
class Path {
  constructor(points, closed = true) {
    this.curve = new THREE.CatmullRomCurve3(points.map(p => V(p[0], 0, p[1])), closed, 'centripetal', 0.5);
    this.samples = 800;
    this.pts = [];
    this.cum = [0];
    for (let i = 0; i <= this.samples; i++) {
      const p = this.curve.getPoint(i / this.samples);
      this.pts.push(p);
      if (i > 0) this.cum.push(this.cum[i - 1] + p.distanceTo(this.pts[i - 1]));
    }
    this.length = this.cum[this.samples];
  }
  at(s) {
    s = wrap(s, this.length);
    let lo = 0, hi = this.samples;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (this.cum[mid] <= s) lo = mid; else hi = mid; }
    const span = this.cum[hi] - this.cum[lo] || 1;
    const f = (s - this.cum[lo]) / span;
    const p = this.pts[lo].clone().lerp(this.pts[hi], f);
    const p0 = this.pts[wrap(lo - 2, this.samples)], p1 = this.pts[wrap(hi + 2, this.samples)];
    const t = p1.clone().sub(p0).setY(0).normalize();
    return { pos: p, tangent: t, yaw: Math.atan2(t.x, t.z) };
  }
}

const MOTHER_CTRL = [
  [-4.8, -2.8], [-5.0, -0.8], [-4.3, 1.0], [-2.85, 0.15],
  [-2.95, 2.0], [-0.8, 3.2], [2.0, 2.9], [3.8, 1.0],
  [3.7, -1.5], [1.2, -3.0], [-2.2, -3.3]
];
// scale the control loop so total length is 22 m
let motherPath = new Path(MOTHER_CTRL);
const scaleFactor = 22.0 / motherPath.length;
const motherCtrlScaled = MOTHER_CTRL.map(p => [p[0] * scaleFactor, p[1] * scaleFactor]);
motherPath = new Path(motherCtrlScaled);

// arc length of the drinking station (control point index 3)
const S_DRINK = motherPath.cum[Math.round(3 * motherPath.samples / MOTHER_CTRL.length)];
const V_MOTHER = motherPath.length / (LOOP_T - T_DRINK);

// Calf path: inward offset (toward waterhole) from mother's loop
const calfOffsetPts = [];
const N_OFF = 48;
for (let i = 0; i < N_OFF; i++) {
  const s = (i / N_OFF) * motherPath.length;
  const a = motherPath.at(s);
  let nx = a.tangent.z, nz = -a.tangent.x;
  // ensure normal points toward the waterhole center
  if (nx * (-a.pos.x) + nz * (-a.pos.z) < 0) { nx = -nx; nz = -nz; }
  calfOffsetPts.push([a.pos.x + nx * 1.00, a.pos.z + nz * 1.00]);
}
const calfPath = new Path(calfOffsetPts);
const V_CALF = calfPath.length / (LOOP_T - T_DRINK);

// ---------------------------------------------------------------------------
// Procedural giraffe rig builder
// ---------------------------------------------------------------------------
const SPECS = {
  mother: {
    shoulderY: 1.85, torsoLen: 2.05, torsoRX: 0.42, torsoRY: 0.50,
    neckLen: 2.15, neckR0: 0.205, neckR1: 0.105,
    headLen: 0.56, headW: 0.115, headH: 0.125, ossicone: 0.19,
    shoulderZ: 0.72, hipZ: -0.76, legLat: 0.27,
    L1: 0.62, L2: 0.62, L3: 0.58, pastern: 0.14,
    legR0: 0.092, legR1: 0.055,
    coat: motherCoat, coatTile: 2.4, mane: maneMat, ossiconeTuft: 0.055,
    strideCount: 18, duty: 0.68, lead: 0.13, lift: 0.20,
    neckStand: [0.44, 0.48, 0.50, 0.52], headStand: 1.72,
    neckDrink: [2.28, 2.42, 2.53, 2.58], headDrink: 2.62
  },
  calf: {
    shoulderY: 1.16, torsoLen: 1.28, torsoRX: 0.27, torsoRY: 0.32,
    neckLen: 0.98, neckR0: 0.135, neckR1: 0.075,
    headLen: 0.42, headW: 0.088, headH: 0.095, ossicone: 0.075,
    shoulderZ: 0.46, hipZ: -0.48, legLat: 0.17,
    L1: 0.43, L2: 0.43, L3: 0.36, pastern: 0.10,
    legR0: 0.062, legR1: 0.038,
    coat: calfCoat, coatTile: 2.1, mane: calfManeMat, ossiconeTuft: 0.035,
    strideCount: 16, duty: 0.68, lead: 0.10, lift: 0.15,
    neckStand: [0.52, 0.58, 0.62, 0.65], headStand: 1.78,
    neckDrink: [2.25, 2.40, 2.50, 2.55], headDrink: 2.62
  }
};

function makeCylinder(rTop, rBot, mat, segs = 10) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, 1, segs, 1);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function orientSegment(mesh, a, b) {
  const d = b.clone().sub(a);
  const len = d.length();
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  mesh.scale.set(1, len, 1);
}

function buildTorso(spec, mat) {
  const N = 28, R = 20;
  const verts = [], uvs = [], idx = [];
  const L = spec.torsoLen, half = L / 2;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = -half + t * L;
    const f = Math.pow(Math.sin(Math.PI * t), 0.36);
    const haunch = 1 + 0.09 * Math.exp(-Math.pow((t - 0.18) / 0.14, 2)) + 0.10 * Math.exp(-Math.pow((t - 0.80) / 0.14, 2));
    const rx = spec.torsoRX * f * haunch;
    const ry = spec.torsoRY * f * haunch;
    const withers = 0.10 * (spec.torsoRY / 0.5) * Math.exp(-Math.pow((t - 0.80) / 0.15, 2));
    const cy = 0.02 * Math.sin(Math.PI * t) + withers * 0.4;
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      // slight dorsal ridge (withers) and belly tuck
      const top = sa > 0 ? 1 + withers / (ry + 0.001) : 1;
      const x = rx * ca;
      const y = cy + ry * sa * top;
      verts.push(x, y, z);
      uvs.push((a / TAU) * (TAU * (spec.torsoRX + spec.torsoRY) * 0.5 / spec.coatTile), (z + half) / spec.coatTile);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + R + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function buildHead(spec, mat) {
  const g = new THREE.Group();
  const N = 14, R = 14;
  const verts = [], uvs = [], idx = [];
  const L = spec.headLen;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = t * L;
    // wide cranium tapering to a narrower muzzle
    const w = spec.headW * (1 - 0.42 * smoothstep(0.15, 0.95, t)) * (0.92 + 0.10 * Math.sin(Math.PI * t));
    const h = spec.headH * (1 - 0.40 * smoothstep(0.2, 0.95, t)) * (0.94 + 0.08 * Math.sin(Math.PI * t));
    // top (negative z) slightly domed; bottom (positive z) flat-ish for jaw
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * TAU;
      verts.push(w * Math.cos(a), y, h * Math.sin(a));
      uvs.push((a / TAU) * (TAU * spec.headW / spec.coatTile), y / spec.coatTile);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + R + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const skull = new THREE.Mesh(geo, mat);
  skull.castShadow = true; skull.receiveShadow = true;
  g.add(skull);

  // lower jaw (hinged)
  const jaw = new THREE.Group();
  jaw.position.set(0, L * 0.25, spec.headH * 0.55);
  const jawMesh = makeCylinder(spec.headW * 0.56, spec.headW * 0.42, mat, 10);
  orientSegment(jawMesh, V(0, 0, 0), V(0, L * 0.73, 0));
  jawMesh.scale.set(1, L * 0.73, 0.72);
  jaw.add(jawMesh);
  const lip = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.48, 10, 8), darkMat);
  lip.position.set(0, L * 0.72, 0);
  lip.scale.set(1, 0.55, 0.72);
  jaw.add(lip);
  g.add(jaw);

  // dark muzzle tip / nostrils
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.55, 12, 10), darkMat);
  muzzle.position.set(0, L * 0.95, 0);
  muzzle.scale.set(1.0, 0.65, 0.85);
  g.add(muzzle);
  for (const sgn of [-1, 1]) {
    const nos = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.13, 8, 6), eyeMat);
    nos.position.set(sgn * spec.headW * 0.38, L * 0.93, -spec.headH * 0.18);
    g.add(nos);
    // eyes with dark lids
    const eye = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.22, 10, 8), eyeMat);
    eye.position.set(sgn * spec.headW * 0.88, L * 0.44, -spec.headH * 0.18);
    g.add(eye);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.26, 10, 6), mat);
    lid.position.set(sgn * spec.headW * 0.85, L * 0.44, -spec.headH * 0.30);
    lid.scale.set(0.5, 1.0, 0.5);
    g.add(lid);
    // ossicones
    const os = makeCylinder(spec.ossicone * 0.24, spec.ossicone * 0.38, mat, 8);
    orientSegment(os, V(sgn * spec.headW * 0.55, L * 0.18, -spec.headH * 0.75),
                     V(sgn * spec.headW * 0.62, L * 0.18, -spec.headH * 0.75 - spec.ossicone));
    g.add(os);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(spec.ossiconeTuft, 8, 7), darkMat);
    tuft.position.set(sgn * spec.headW * 0.62, L * 0.18, -spec.headH * 0.75 - spec.ossicone);
    tuft.scale.set(0.85, 0.85, 1.15);
    g.add(tuft);
    // ears
    const ear = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.55, 10, 8), mat);
    ear.position.set(sgn * spec.headW * 1.45, L * 0.10, -spec.headH * 0.12);
    ear.scale.set(1.5, 0.38, 0.72);
    ear.rotation.z = sgn * -0.35;
    g.add(ear);
  }
  return { group: g, jaw };
}

function makeGiraffe(kind) {
  const spec = SPECS[kind];
  const mat = coatMaterial(spec.coat);
  const root = new THREE.Group();
  scene.add(root);
  const body = new THREE.Group();
  body.position.y = spec.shoulderY;
  root.add(body);
  body.add(buildTorso(spec, mat));

  // neck tube with fixed topology, updated each frame
  const NR = 14, NS = 7; // radial segments, rings
  const neckGeo = new THREE.BufferGeometry();
  const neckVerts = new Float32Array((NS + 1) * (NR + 1) * 3);
  const neckUvs = new Float32Array((NS + 1) * (NR + 1) * 2);
  const neckIdx = [];
  for (let i = 0; i <= NS; i++) for (let j = 0; j <= NR; j++) {
    const k = (i * (NR + 1) + j) * 2;
    neckUvs[k] = (j / NR) * (TAU * (spec.neckR0 + spec.neckR1) * 0.5 / spec.coatTile);
    neckUvs[k + 1] = (i / NS) * (spec.neckLen / spec.coatTile);
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
    const a = i * (NR + 1) + j, b = a + NR + 1;
    neckIdx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  neckGeo.setAttribute('position', new THREE.BufferAttribute(neckVerts, 3));
  neckGeo.setAttribute('uv', new THREE.BufferAttribute(neckUvs, 2));
  neckGeo.setIndex(neckIdx);
  const neckMesh = new THREE.Mesh(neckGeo, mat);
  neckMesh.castShadow = true; neckMesh.receiveShadow = true;
  body.add(neckMesh);

  // mane tufts along the dorsal neck line
  const maneCount = kind === 'mother' ? 34 : 24;
  const manes = [];
  for (let i = 0; i < maneCount; i++) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(spec.neckR0 * 0.12, spec.neckLen * 0.055, 5), spec.mane);
    m.castShadow = true;
    body.add(m); manes.push(m);
  }

  const head = buildHead(spec, mat);
  body.add(head.group);

  // tail
  const tailSegs = [];
  const tailCount = 6;
  for (let i = 0; i < tailCount; i++) {
    const r = spec.torsoRX * (0.14 - i * 0.015);
    tailSegs.push(makeCylinder(r * 0.9, r, mat, 7));
  }
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, spec.torsoRY * 0.18, -spec.torsoLen * 0.48);
  body.add(tailRoot);
  for (const m of tailSegs) scene.add(m); // positioned in world each frame
  const tuftGeo = new THREE.ConeGeometry(spec.torsoRX * 0.15, spec.torsoLen * 0.19, 8);
  const tailTuft = new THREE.Mesh(tuftGeo, spec.mane);
  tailTuft.castShadow = true;
  scene.add(tailTuft);

  // 4 articulated legs (world-space meshes)
  const legs = [];
  const legDefs = [
    { name: 'LF', front: true, sgn: -1, phase: 0.00 },
    { name: 'LH', front: false, sgn: -1, phase: 0.08 },
    { name: 'RF', front: true, sgn: 1, phase: 0.50 },
    { name: 'RH', front: false, sgn: 1, phase: 0.58 }
  ];
  for (const def of legDefs) {
    const upper = makeCylinder(spec.legR0 * 0.95, spec.legR0 * 0.78, mat, 9);
    const lower = makeCylinder(spec.legR0 * 0.72, spec.legR1 * 1.05, mat, 9);
    const cannon = makeCylinder(spec.legR1 * 1.05, spec.legR1 * 0.9, mat, 8);
    const pastern = makeCylinder(spec.legR1 * 0.95, spec.legR1 * 0.9, mat, 8);
    const jmat = kind === 'mother' ? motherJointMat : calfJointMat;
    const joint1 = new THREE.Mesh(new THREE.SphereGeometry(spec.legR0 * 0.80, 9, 8), jmat);
    const joint2 = new THREE.Mesh(new THREE.SphereGeometry(spec.legR1 * 1.30, 9, 8), jmat);
    const joint3 = new THREE.Mesh(new THREE.SphereGeometry(spec.legR1 * 1.10, 8, 7), jmat);
    const hoof = new THREE.Group();
    const hw = spec.legR1 * 1.35, hl = spec.legR1 * 2.0, hh = spec.pastern * 0.62;
    for (const s of [-1, 1]) {
      const claw = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.44, hh, hl), hoofMat);
      claw.position.set(s * hw * 0.26, hh * 0.5, hl * 0.18);
      claw.castShadow = true; claw.receiveShadow = true;
      hoof.add(claw);
    }
    const parts = [upper, lower, cannon, pastern, joint1, joint2, joint3, hoof];
    for (const p of parts) { p.castShadow = true; p.receiveShadow = true; scene.add(p); }
    legs.push({ ...def, parts, lastCycle: -1e9 });
  }

  return { kind, spec, mat, root, body, neckMesh, manes, head, tailRoot, tailSegs, tailTuft, legs };
}

const mother = makeGiraffe('mother');
const calf = makeGiraffe('calf');

// ---------------------------------------------------------------------------
// Leg IK & foot placement
// ---------------------------------------------------------------------------
const _tmpA = V(), _tmpB = V(), _tmpC = V(), _tmpP = V();

function footPlacement(g, leg, dist, s0, path, extra) {
  // dist: traveled distance since t=0 (monotone during motion), s0: path arc length at dist=0
  const sp = g.spec;
  const S = path.length / sp.strideCount;
  const cycleF = (dist + leg.phase * S) / S;
  const n = Math.floor(cycleF);
  const p = cycleF - n;
  const sTouch = s0 + (n - leg.phase) * S;
  const sNext = sTouch + S;

  function placementAt(s, phase) {
    const a = path.at(s);
    const side = sp.legLat * leg.sgn;
    const lateral = V(a.tangent.z, 0, -a.tangent.x).multiplyScalar(side);
    const pt = a.pos.clone().add(lateral).addScaledVector(a.tangent, sp.lead);
    if (extra && extra.footAdjust) pt.add(extra.footAdjust(leg, s, phase));
    pt.y = terrainH(pt.x, pt.z) + 0.012;
    return pt;
  }

  const A = placementAt(sTouch, p);
  const B = placementAt(sNext, p);
  let foot;
  if (p < sp.duty) {
    foot = A.clone(); // planted: strictly stationary in world space
  } else {
    const q = (p - sp.duty) / (1 - sp.duty);
    foot = A.clone().lerp(B, ease(q));
    foot.y += Math.sin(Math.PI * q) * sp.lift * (extra && extra.liftScale ? extra.liftScale(leg) : 1);
  }
  if (extra && extra.stepLift) foot.y += extra.stepLift(leg);
  return { foot, p, n, S, touchPos: A, nextPos: B };
}

function solveLegIK(g, leg, footWorld, yaw, roll) {
  const sp = g.spec;
  const attachLocal = V(sp.legLat * leg.sgn, -sp.torsoRY * 0.12, leg.front ? sp.shoulderZ : sp.hipZ);
  const attach = g.body.localToWorld(attachLocal.clone());
  const dx = footWorld.x - attach.x, dz = footWorld.z - attach.z;
  const off = Math.hypot(dx, dz);
  const tilt = clamp(off * 0.20, 0, 0.28);
  const dirH = off > 1e-4 ? V(dx / off, 0, dz / off) : V(Math.sin(yaw), 0, Math.cos(yaw));
  const cannonDir = V(dirH.x * tilt, -Math.sqrt(1 - tilt * tilt), dirH.z * tilt);
  const fetlock = footWorld.clone().add(V(0, sp.pastern, 0));
  const ankle = fetlock.clone().addScaledVector(cannonDir, -sp.L3);

  // 2-bone IK: attach -> elbow/stifle -> ankle
  const A = attach, B = ankle;
  const L1 = sp.L1, L2 = sp.L2;
  const ab = B.clone().sub(A);
  let d = ab.length();
  const maxD = L1 + L2 - 0.004, minD = Math.abs(L1 - L2) + 0.004;
  if (d > maxD) { B.copy(A).addScaledVector(ab.normalize(), maxD); d = maxD; }
  else if (d < minD) { B.copy(A).addScaledVector(ab.normalize(), minD); d = minD; }
  const u = B.clone().sub(A).normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const fwd = V(Math.sin(yaw), 0, Math.cos(yaw));
  // front elbow bends backward, hind stifle points forward
  const pole = leg.front ? fwd.clone().negate() : fwd.clone();
  const poleProj = pole.clone().addScaledVector(u, -pole.dot(u));
  if (poleProj.lengthSq() < 1e-6) poleProj.set(0, 0, 1).addScaledVector(u, -u.z);
  poleProj.normalize();
  const mid = A.clone().addScaledVector(u, a).addScaledVector(poleProj, h);

  const p = leg.parts;
  orientSegment(p[0], A, mid);
  orientSegment(p[1], mid, B);
  orientSegment(p[2], B, fetlock);
  orientSegment(p[3], fetlock, footWorld.clone().add(V(0, sp.pastern * 0.25, 0)));
  p[4].position.copy(mid);
  p[5].position.copy(B);
  p[6].position.copy(fetlock);
  p[7].position.copy(footWorld);
  p[7].rotation.set(0, yaw, 0);
  // tilt hoof slightly to match slope when planted
  if (leg.p < sp.duty) {
    const n = terrainNormal(footWorld.x, footWorld.z);
    p[7].quaternion.setFromUnitVectors(UP, n);
    p[7].rotateY(yaw);
  }
}

// ---------------------------------------------------------------------------
// Neck, head & tail posing
// ---------------------------------------------------------------------------
const _neckPts = [];
function poseNeckAndHead(g, angles, headAngle, jawOpen, time, sway) {
  const sp = g.spec;
  const NS = 7;
  const base = V(0, sp.torsoRY * 0.58, sp.torsoLen * 0.38);
  let cur = base.clone();
  _neckPts.length = 0;
  _neckPts.push(cur.clone());
  for (let i = 0; i < NS; i++) {
    const f = i / (NS - 1);
    const a = lerp(angles[0], angles[1], smoothstep(0, 0.35, f)) * (1 - smoothstep(0.35, 1, f))
            + lerp(angles[2], angles[3], smoothstep(0.65, 1, f)) * smoothstep(0.35, 1, f);
    const yawOff = sway * Math.sin(time * 1.1 + i * 0.35) * (0.015 + 0.01 * f);
    const dir = V(Math.sin(yawOff) * Math.sin(a), Math.cos(a), Math.cos(yawOff) * Math.sin(a));
    cur = cur.clone().addScaledVector(dir, sp.neckLen / NS);
    _neckPts.push(cur.clone());
  }
  // update neck tube rings
  const pos = g.neckMesh.geometry.attributes.position;
  const NR = 14;
  for (let i = 0; i <= NS; i++) {
    const pt = _neckPts[i];
    const prev = _neckPts[Math.max(0, i - 1)], next = _neckPts[Math.min(NS, i + 1)];
    const tang = next.clone().sub(prev).normalize();
    const side = V(1, 0, 0);
    const norm = new THREE.Vector3().crossVectors(tang, side).normalize();
    const f = i / NS;
    const r = lerp(sp.neckR0, sp.neckR1, Math.pow(f, 0.85));
    for (let j = 0; j <= NR; j++) {
      const th = (j / NR) * TAU;
      const v = pt.clone().addScaledVector(side, r * Math.cos(th)).addScaledVector(norm, r * Math.sin(th));
      pos.setXYZ(i * (NR + 1) + j, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  g.neckMesh.geometry.computeVertexNormals();

  // mane along dorsal side
  const count = g.manes.length;
  for (let k = 0; k < count; k++) {
    const f = (k + 0.5) / count;
    const idx = Math.min(NS - 1, Math.floor(f * NS));
    const lf = f * NS - idx;
    const pt = _neckPts[idx].clone().lerp(_neckPts[idx + 1], lf);
    const tang = _neckPts[idx + 1].clone().sub(_neckPts[idx]).normalize();
    const dorsal = V(0, tang.z, -tang.y).normalize(); // perpendicular in sagittal plane, rear side
    const r = lerp(sp.neckR0, sp.neckR1, Math.pow(f, 0.85));
    const m = g.manes[k];
    m.position.copy(pt).addScaledVector(dorsal, r * 0.92);
    m.quaternion.setFromUnitVectors(UP, dorsal.clone().addScaledVector(tang, -0.45).normalize());
    m.scale.set(1, 0.75 + 0.45 * Math.sin(k * 2.1), 1);
  }

  // head at neck tip
  g.head.group.position.copy(_neckPts[NS]);
  g.head.group.rotation.set(headAngle, 0, 0);
  g.head.jaw.rotation.set(jawOpen, 0, 0);
}

function poseTail(g, time, energy) {
  const sp = g.spec;
  const n = g.tailSegs.length;
  let p = g.tailRoot.getWorldPosition(V());
  const segLen = sp.torsoLen * 0.085;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const sway = Math.sin(time * 2.3 - f * 2.2) * (0.12 + 0.18 * f) * energy;
    const swing = 0.22 + 0.10 * f;
    const dir = V(sway, -Math.cos(swing), -Math.sin(swing)).normalize();
    const p2 = p.clone().addScaledVector(dir, segLen);
    orientSegment(g.tailSegs[i], p, p2);
    p = p2;
  }
  const endDir = V(Math.sin(time * 2.3 - 2.2) * 0.28 * energy, -0.85, -0.52).normalize();
  g.tailTuft.position.copy(p).addScaledVector(endDir, sp.torsoLen * 0.07);
  g.tailTuft.quaternion.setFromUnitVectors(UP, endDir.clone().negate());
}

// ---------------------------------------------------------------------------
// Timeline & choreography
// ---------------------------------------------------------------------------
function motherTravel(t) {
  const sD = S_DRINK, v = V_MOTHER;
  if (t < T_APPROACH) return sD - v * (T_APPROACH - t);
  if (t < T_APPROACH + T_DRINK) return sD;
  return sD + v * (t - T_APPROACH - T_DRINK);
}
const M_START = motherTravel(0);
function motherDelta(t) { return motherTravel(t) - M_START; }
function motherSplayBlend(t) {
  if (t < 5.0 || t > 9.1) return 0;
  return smoothstep(5.0, 5.5, t) * (1 - smoothstep(8.55, 9.1, t));
}
function motherDrinkAmount(t) {
  // 0 = walking pose, 1 = head down drinking
  if (t < 5.0) return 0;
  if (t < 6.25) return smoothstep(5.0, 6.25, t);
  if (t < 8.15) return 1;
  if (t < 8.95) return 1 - smoothstep(8.15, 8.95, t);
  return 0;
}
function stumbleAmount(t) {
  // returns {pitch, roll, drop, brace, trip}
  if (t < 10.6 || t > 12.8) return { pitch: 0, roll: 0, drop: 0, trip: 0 };
  if (t < 11.15) {
    const u = smoothstep(10.6, 11.15, t);
    return { pitch: 0.24 * u, roll: -0.20 * u, drop: -0.14 * u, trip: u };
  }
  if (t < 11.8) {
    const u = smoothstep(11.15, 11.8, t);
    return { pitch: lerp(0.24, -0.07, u), roll: lerp(-0.20, 0.06, u), drop: lerp(-0.14, -0.04, u), trip: 1 - u };
  }
  const u = smoothstep(11.8, 12.8, t);
  return { pitch: lerp(-0.07, 0, u), roll: lerp(0.06, 0, u), drop: lerp(-0.04, 0, u), trip: 0 };
}

// ---------------------------------------------------------------------------
// Drip particles
// ---------------------------------------------------------------------------
const drops = [];
const dropGeo = new THREE.SphereGeometry(1, 8, 6);
const dropMat = new THREE.MeshStandardMaterial({ color: 0xdbe3d5, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.88 });
for (let i = 0; i < 24; i++) {
  const m = new THREE.Mesh(dropGeo, dropMat);
  m.visible = false;
  scene.add(m);
  drops.push({ mesh: m, active: false, pos: V(), vel: V(), size: 0.02 });
}
let dropCursor = 0;
function spawnDrop(pos, vel, size) {
  const d = drops[dropCursor];
  dropCursor = (dropCursor + 1) % drops.length;
  d.active = true; d.pos.copy(pos); d.vel.copy(vel); d.size = size;
  d.mesh.visible = true;
  d.mesh.scale.set(size, size * 1.4, size);
}
function updateDrops(dt) {
  for (const d of drops) {
    if (!d.active) continue;
    d.vel.y -= 9.8 * dt;
    d.pos.addScaledVector(d.vel, dt);
    if (d.pos.y <= 0.005) {
      d.active = false; d.mesh.visible = false;
      if (shoreQ(d.pos.x, d.pos.z) < 1) addRipple(d.pos.x, d.pos.z, 0.55);
    } else {
      d.mesh.position.copy(d.pos);
      const stretch = 1 + Math.min(1.4, Math.abs(d.vel.y) * 0.1);
      d.mesh.scale.set(d.size, d.size * stretch, d.size);
    }
  }
}

// ---------------------------------------------------------------------------
// Environment decoration (grass tufts, rocks, acacia trees)
// ---------------------------------------------------------------------------
function makeGrass() {
  // one tuft = 5 slim blades merged into one geometry
  const positions = [], normals = [], indices = [];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * TAU + b * 0.4;
    const ox = Math.cos(a) * 0.055, oz = Math.sin(a) * 0.055;
    const h = 0.11 + 0.07 * hash2(b, 2.3);
    const lean = 0.06 + 0.05 * hash2(b, 7.1);
    const w = 0.014;
    const base = positions.length / 3;
    const bx = ox - Math.sin(a) * w, bz = oz + Math.cos(a) * w;
    const cx = ox + Math.sin(a) * w, cz = oz - Math.cos(a) * w;
    const tx = ox + Math.cos(a) * lean, tz = oz + Math.sin(a) * lean;
    positions.push(bx, 0, bz, cx, 0, cz, tx, h, tz);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    indices.push(base, base + 1, base + 2, base + 1, base, base + 2);
  }
  const tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  tuftGeo.setIndex(indices);
  const count = 2400;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  const inst = new THREE.InstancedMesh(tuftGeo, mat, count);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let k = 0;
  for (let attempt = 0; attempt < 9000 && k < count; attempt++) {
    const x = (hash2(attempt * 1.13, 3.7) - 0.5) * 46;
    const z = (hash2(attempt * 2.71, 9.1) - 0.5) * 46;
    const q = shoreQ(x, z);
    if (q < 1.22) continue;
    dummy.position.set(x, terrainH(x, z) - 0.015, z);
    const s = 0.65 + hash2(x, z) * 0.9;
    dummy.scale.set(s, s * (0.8 + hash2(z, x) * 0.8), s);
    dummy.rotation.set(0, hash2(x, z * 3) * TAU, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(k, dummy.matrix);
    col.setHSL(0.145 + hash2(x * 0.7, z) * 0.04, 0.26, 0.36 + hash2(z * 0.9, x) * 0.11);
    inst.setColorAt(k, col);
    k++;
  }
  inst.count = k;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);
}

function makeRocks() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x968a74, roughness: 0.96, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const th = hash2(i, 5.1) * TAU;
    const r = 3.8 + hash2(i * 2.3, 1.7) * 15;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    if (shoreQ(x, z) < 1.38) continue;
    // keep clear of the animals' walking lanes
    let nearPath = false;
    for (let s = 0; s < motherPath.length; s += 0.5) {
      if (Math.hypot(motherPath.at(s).pos.x - x, motherPath.at(s).pos.z - z) < 1.6) { nearPath = true; break; }
    }
    if (nearPath) continue;
    const s = 0.07 + hash2(i, 8.2) * 0.20;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat);
    m.position.set(x, terrainH(x, z) + s * 0.32, z);
    m.scale.set(1.25, 0.55, 1.0);
    m.rotation.set(hash2(i, 1), hash2(i, 2) * TAU, hash2(i, 3));
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
}

function makeAcacia(x, z, scale) {
  const g = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: 0x574636, roughness: 0.95 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x5c6b3a, roughness: 0.95, flatShading: true });
  const y0 = terrainH(x, z);
  g.position.set(x, y0, z);
  const trunkH = 2.6 * scale;
  const trunk = makeCylinder(0.11 * scale, 0.22 * scale, bark, 7);
  orientSegment(trunk, V(0, 0, 0), V(0, trunkH, 0));
  g.add(trunk);
  const branches = 5;
  const canopyY = trunkH + 0.55 * scale;
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * TAU + hash2(x + i, z) * 0.6;
    const reach = (1.2 + hash2(i, x) * 0.9) * scale;
    const tip = V(Math.cos(a) * reach, canopyY + (hash2(i, z) - 0.5) * 0.35 * scale, Math.sin(a) * reach);
    const br = makeCylinder(0.035 * scale, 0.075 * scale, bark, 6);
    orientSegment(br, V(0, trunkH * 0.85, 0), tip);
    g.add(br);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), leaf);
    crown.position.copy(tip).add(V(0, 0.18 * scale, 0));
    crown.scale.set(reach * 0.72, 0.30 * scale, reach * 0.62);
    crown.castShadow = true; crown.receiveShadow = true;
    g.add(crown);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), leaf);
  top.position.set(0, canopyY + 0.25 * scale, 0);
  top.scale.set(1.65 * scale, 0.36 * scale, 1.5 * scale);
  top.castShadow = true; top.receiveShadow = true;
  g.add(top);
  scene.add(g);
}

function makeReeds() {
  const geo = new THREE.ConeGeometry(0.012, 0.42, 3);
  geo.translate(0, 0.21, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a9252, roughness: 1, side: THREE.DoubleSide });
  const count = 260;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  let k = 0;
  for (let clump = 0; clump < 42 && k < count; clump++) {
    const th = hash2(clump + 3.2, 7.1) * TAU;
    const q = 1.02 + hash2(clump, 1.4) * 0.19;
    const wob = 1 + 0.075 * Math.sin(3 * th + 0.6) + 0.045 * Math.cos(5 * th - 1.1);
    const cx = Math.cos(th) * WATER_A * wob * q;
    const cz = Math.sin(th) * WATER_B * wob * q;
    for (let b = 0; b < 7 && k < count; b++) {
      const x = cx + (hash2(clump * 7 + b, 2.1) - 0.5) * 0.28;
      const z = cz + (hash2(clump * 7 + b, 4.3) - 0.5) * 0.28;
      if (shoreQ(x, z) < 1.0) continue;
      dummy.position.set(x, terrainH(x, z) - 0.02, z);
      const s = 0.55 + hash2(x, z) * 0.9;
      dummy.scale.set(s, s, s);
      dummy.rotation.set((hash2(x, b) - 0.5) * 0.35, hash2(z, b) * TAU, (hash2(z, x) - 0.5) * 0.35);
      dummy.updateMatrix();
      inst.setMatrixAt(k, dummy.matrix);
      col.setHSL(0.17 + hash2(x, z) * 0.05, 0.28, 0.36 + hash2(z, x) * 0.12);
      inst.setColorAt(k, col);
      k++;
    }
  }
  inst.count = k;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);
}

function makeClouds() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const cx = hash2(i * 1.7, 2.3) * 1024;
    const cy = 90 + hash2(i * 3.1, 5.7) * 165;
    const r = 40 + hash2(i, 8.9) * 90;
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, 'rgba(255,252,242,0.55)');
    g.addColorStop(0.55, 'rgba(250,247,238,0.28)');
    g.addColorStop(1, 'rgba(250,247,238,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.8, r * 0.48, 0, 0, TAU);
    ctx.fill();
  }
  const tex = toTexture(c);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(118, 32, 16),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.65, side: THREE.BackSide, depthWrite: false, fog: false }));
  scene.add(dome);
}

makeGrass();
makeReeds();
makeRocks();
makeClouds();
[[-13, -9, 1.15], [12, -11, 1.0], [14, 8, 1.25], [-11, 12, 0.95], [3, 15, 1.1], [-18, 2, 1.3], [18, -2, 1.05]].forEach(p => makeAcacia(p[0], p[1], p[2]));

// ---------------------------------------------------------------------------
// Orbit camera controls (mouse + touch)
// ---------------------------------------------------------------------------
const orbit = { theta: 2.35, phi: 1.28, radius: 10.2, target: V(0, 1.45, 0),
                tTheta: 2.35, tPhi: 1.28, tRadius: 10.2 };
let dragging = false, lastX = 0, lastY = 0, touchDist = 0;

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture && renderer.domElement.setPointerCapture(e.pointerId);
}
function onPointerMove(e) {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  orbit.tTheta -= dx * 0.006;
  orbit.tPhi = clamp(orbit.tPhi - dy * 0.006, 0.22, 1.48);
}
function onPointerUp() { dragging = false; }
renderer.domElement.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault();
  orbit.tRadius = clamp(orbit.tRadius * (1 + Math.sign(e.deltaY) * 0.09), 5.0, 32);
}, { passive: false });
renderer.domElement.addEventListener('touchmove', e => {
  if (e.touches.length === 2) {
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    if (touchDist) orbit.tRadius = clamp(orbit.tRadius * (touchDist / d), 5.0, 32);
    touchDist = d;
  }
}, { passive: true });
renderer.domElement.addEventListener('touchend', () => { touchDist = 0; });

function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 8);
  orbit.theta = lerp(orbit.theta, orbit.tTheta, k);
  orbit.phi = lerp(orbit.phi, orbit.tPhi, k);
  orbit.radius = lerp(orbit.radius, orbit.tRadius, k);
  const r = orbit.radius;
  camera.position.set(
    orbit.target.x + r * Math.sin(orbit.phi) * Math.sin(orbit.theta),
    orbit.target.y + r * Math.cos(orbit.phi),
    orbit.target.z + r * Math.sin(orbit.phi) * Math.cos(orbit.theta)
  );
  camera.lookAt(orbit.target);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// Animation update
// ---------------------------------------------------------------------------
let lastDrinkRipple = -1;
let lastDripTime = -1;
let prevCalfCycle = new Array(4).fill(-1e9);

function updateAnimal(g, t, pathPos, yaw, distTraveled, s0, path, opts) {
  const sp = g.spec;
  g.root.position.set(pathPos.x, 0, pathPos.z);
  g.root.rotation.set(0, yaw, 0);
  const groundY = terrainH(pathPos.x, pathPos.z);
  g.body.position.set(0, groundY + sp.shoulderY + (opts.bodyLift || 0), 0);
  g.body.rotation.set(opts.pitch || 0, 0, opts.roll || 0);
  g.root.updateMatrixWorld(true);

  poseNeckAndHead(g, opts.neckAngles, opts.headAngle, opts.jaw || 0, t, opts.sway !== undefined ? opts.sway : 1);
  poseTail(g, t, opts.tailEnergy || 1);
  g.root.updateMatrixWorld(true);

  const extra = opts.extra;
  for (let i = 0; i < 4; i++) {
    const leg = g.legs[i];
    const pl = footPlacement(g, leg, distTraveled, s0, path, extra);
    solveLegIK(g, leg, pl.foot, yaw, opts.roll || 0);
    if (pl.n !== leg.lastCycle) {
      leg.lastCycle = pl.n;
      if (terrainH(pl.foot.x, pl.foot.z) < 0.02) addRipple(pl.foot.x, pl.foot.z, g.kind === 'mother' ? 0.8 : 0.45);
    }
    if (g.kind === 'calf' && pl.n !== prevCalfCycle[i]) prevCalfCycle[i] = pl.n;
  }
  g.root.updateMatrixWorld(true);
  return g.head.group.localToWorld(V(0, sp.headLen, 0));
}

// calf follows the same temporal schedule on its own slightly shorter inner lane
const CALF_LAG = 0.33;
const S_START_C = wrap(M_START / motherPath.length - CALF_LAG, 1) * calfPath.length;
function calfRawTravel(t) {
  if (t < T_APPROACH) return V_CALF * (t - T_APPROACH);
  if (t < T_APPROACH + T_DRINK) return 0;
  return V_CALF * (t - T_APPROACH - T_DRINK);
}
const C_RAW0 = calfRawTravel(0);
function calfDelta(t) { return calfRawTravel(t) - C_RAW0; }

function animate(t) {
  // --- mother ---
  const dm = motherDelta(t);
  const am = motherPath.at(M_START + dm);
  const drink = motherDrinkAmount(t);
  const splay = motherSplayBlend(t);
  const strideM = motherPath.length / mother.spec.strideCount;
  const gaitBob = Math.sin(dm / strideM * TAU * 2) * 0.016 * (1 - drink);
  const neckAngles = mother.spec.neckStand.map((a, i) => lerp(a, mother.spec.neckDrink[i], drink));
  const sipping = drink > 0.9 ? Math.sin((t - 6.0) * 5.5) * 0.026 : 0;
  neckAngles[2] += sipping * 0.5;
  neckAngles[3] += sipping;
  const headAngle = lerp(mother.spec.headStand, mother.spec.headDrink, drink) + sipping * 0.8;
  const jaw = drink > 0.85 ? (0.5 + 0.5 * Math.sin((t - 6.0) * 5.5)) * 0.15 : 0;
  const splayDir = V(am.tangent.z, 0, -am.tangent.x);

  const motherExtra = {
    footAdjust: (leg) => {
      if (!leg.front || splay <= 0) return V();
      return splayDir.clone().multiplyScalar(leg.sgn * splay * 0.40).addScaledVector(am.tangent, splay * 0.16);
    },
    stepLift: (leg) => leg.front ? Math.sin(Math.PI * splay) * 0.17 : 0,
    liftScale: (leg) => leg.front ? 1 + splay * 0.25 : 1
  };
  const muzzle = updateAnimal(mother, t, am.pos, am.yaw, dm, M_START, motherPath, {
    bodyLift: gaitBob - splay * 0.05,
    pitch: drink * 0.05,
    roll: 0,
    neckAngles, headAngle, jaw,
    sway: 0.5,
    tailEnergy: 0.7 + drink * 0.6,
    extra: motherExtra
  });

  // muzzle-water interaction
  if (drink > 0.75 && muzzle.y < 0.09 && shoreQ(muzzle.x, muzzle.z) < 0.98) {
    if (t - lastDrinkRipple > 0.26) { addRipple(muzzle.x, muzzle.z, 0.9); lastDrinkRipple = t; }
  }
  // drips from the mouth as she lifts her head
  if (t > 8.25 && t < 9.55 && t - lastDripTime > 0.085) {
    const vel = V((Math.random() - 0.5) * 0.35, -0.25 - Math.random() * 0.3, (Math.random() - 0.5) * 0.35);
    spawnDrop(muzzle.clone().add(V(0, -0.02, 0)), vel, 0.022 + Math.random() * 0.014);
    lastDripTime = t;
  }

  // --- calf ---
  const dc = calfDelta(t);
  const ac = calfPath.at(S_START_C + dc);
  const st = stumbleAmount(t);
  const strideC = calfPath.length / calf.spec.strideCount;
  const calfBob = Math.sin(dc / strideC * TAU * 2) * 0.020;
  const calfNeck = calf.spec.neckStand.map((a, i) => a + st.pitch * 0.8);
  const calfHead = calf.spec.headStand + st.pitch * 1.1 + Math.sin(t * 2.2) * 0.018;
  const calfExtra = {
    footAdjust: (leg, s, p) => {
      if (st.trip > 0 && leg.name === 'LF' && p >= calf.spec.duty) {
        const fwd = calfPath.at(s).tangent;
        return V(fwd.x * -0.18 * st.trip, 0, fwd.z * -0.18 * st.trip);
      }
      return V();
    },
    liftScale: (leg) => (st.trip > 0 && leg.name === 'LF') ? 0.55 : 1.15
  };
  updateAnimal(calf, t, ac.pos, ac.yaw, dc, S_START_C, calfPath, {
    bodyLift: calfBob + st.drop,
    pitch: st.pitch,
    roll: st.roll,
    neckAngles: calfNeck,
    headAngle: calfHead,
    sway: 1 + st.trip * 2,
    tailEnergy: 1 + st.trip * 2.5,
    extra: calfExtra
  });
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
window.__scene = { mother, calf, motherPath, calfPath, terrainH, shoreQ, animate,
  drops, ripples, getTime: () => simTime, setTime: (t) => { simTime = t; } };

let startMs = performance.now();
const debugT = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('t') : null;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - startMs) / 1000 - simTime));
  simTime = debugT !== null ? parseFloat(debugT) : (simTime + dt) % LOOP_T;
  const t = simTime;
  waterUniforms.uTime.value = t;
  updateDrops(dt);
  animate(t);
  updateCamera(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

})();
