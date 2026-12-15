// Giraffe waterhole scene — fully procedural geometry, textures and animation.
// 20-second seamless loop: mother walks to water, drinks, walks away;
// calf follows, stumbles, recovers. Hooves are planted via footprint anchoring.
'use strict';

// ---------------------------------------------------------------- utilities
const WATER_Y = -0.42;
const WATER_R = 4.0;      // visual water disc radius (shore is ~3.7)
const LOOP_T = 20.0;
const W = Math.PI * 2 / LOOP_T; // base angular frequency: all idle motion is loop-periodic

function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function frac(x) { return ((x % 1) + 1) % 1; }
function lerp(a, b, t) { return a + (b - a) * t; }
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- path (defined first: terrain is flattened along the walking corridor)
// Paths are generated analytically: a gentle circle around the waterhole with a
// smooth Gaussian dent at the drink stop. Dense sampling (2 deg) means the
// spline follows the analytic curve exactly — no corner surprises. The mother
// stands at the dent bottom (parallel to the shore) and turns her neck sideways
// down to the water, as real giraffes do.
const R0 = 5.5, DENT_TH = 0.35, DENT_W = 0.35, DENT_D = 1.95;
const N_PATH = 180, TH_START = 2.1;
function dentRadius(th) {
  let d = th - DENT_TH;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return R0 + 0.3 * Math.sin(2 * th + 1) - DENT_D * Math.exp(-(d / DENT_W) * (d / DENT_W));
}
const pathPoints = [];
const STOP_INDEX = Math.round((TH_START - DENT_TH) / (2 * Math.PI / N_PATH));
for (let i = 0; i < N_PATH; i++) {
  const th = TH_START - i * (2 * Math.PI / N_PATH);
  const r = dentRadius(th);
  pathPoints.push(new THREE.Vector3(r * Math.cos(th), 0, r * Math.sin(th)));
}
let curve = new THREE.CatmullRomCurve3(pathPoints, true, 'centripetal');
curve.arcLengthDivisions = 1000;
let L = curve.getLength();
function arcAtU(u) {
  const lengths = curve.getLengths();
  return lengths[Math.round(clamp(u, 0, 1) * (lengths.length - 1))];
}
// One uniform stride for the whole loop: phase is an integer at the loop seam,
// so the gait (and every footprint) matches exactly across the wrap.
const NS = Math.max(10, Math.round(L / 1.45));
const stride = L / NS;
const sDrink = arcAtU(STOP_INDEX / N_PATH); // exact arc position of the drink stop
const corridorPts = curve.getPoints(260);

// The calf follows at a fixed distance along its own version of the loop:
// identical except the water's-edge corner is rounded wide (the mother pivots
// there at zero speed; the calf never has to). Scaled to the same total length
// so the lag is exactly periodic across the loop seam.
const CALF_LAG = 4.5;
const calfPoints = [];
for (let i = 0; i < N_PATH; i++) {
  const th = TH_START - i * (2 * Math.PI / N_PATH);
  const r = R0 + 0.3 * Math.sin(2 * th + 1);
  calfPoints.push(new THREE.Vector3(r * Math.cos(th), 0, r * Math.sin(th)));
}
let curveC = new THREE.CatmullRomCurve3(calfPoints, true, 'centripetal');
curveC.arcLengthDivisions = 1000;
{
  const k = L / curveC.getLength();
  for (const p of calfPoints) { p.x *= k; p.z *= k; }
  curveC = new THREE.CatmullRomCurve3(calfPoints, true, 'centripetal');
  curveC.arcLengthDivisions = 1000;
}
const Lc = curveC.getLength();
function distToCorridor(x, z) {
  let best = 1e9;
  for (let i = 0; i < corridorPts.length; i++) {
    const dx = x - corridorPts[i].x, dz = z - corridorPts[i].z;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// ---------------------------------------------------------------- terrain
function baseNoise(x, z) {
  return 0.55 * Math.sin(x * 0.16 + 1.3) * Math.cos(z * 0.13 - 0.7)
       + 0.30 * Math.sin(x * 0.31 - 2.1) * Math.sin(z * 0.27 + 1.1)
       + 0.14 * Math.sin(x * 0.71 + 0.5) * Math.cos(z * 0.63 + 2.3)
       + 0.06 * Math.sin(x * 1.7 + 3.0) * Math.sin(z * 1.9 - 1.0);
}
function terrainHeight(x, z) {
  const d = Math.sqrt(x * x + z * z);
  const bowl = -1.10 * smoothstep(6.0, 0.8, d);
  const flat = smoothstep(1.0, 2.8, distToCorridor(x, z)); // smooth walking corridor
  return baseNoise(x, z) * smoothstep(3.2, 7.5, d) * 0.9 * flat + bowl + 0.05;
}

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9c8a4, 34, 95);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(10.5, 5.0, 11.5);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.3, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 3.5;
controls.maxDistance = 45;
controls.maxPolarAngle = 1.48;

const SUN_DIR = new THREE.Vector3(0.45, 0.62, 0.35).normalize();

// sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uSun: { value: SUN_DIR } },
  vertexShader: `
    varying vec3 vDir;
    void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uSun; varying vec3 vDir;
    void main() {
      float h = clamp(vDir.y, 0.0, 1.0);
      vec3 col = mix(vec3(0.93, 0.82, 0.62), vec3(0.30, 0.52, 0.80), pow(h, 0.55));
      float s = max(dot(normalize(vDir), uSun), 0.0);
      col += vec3(1.0, 0.85, 0.6) * (pow(s, 350.0) * 1.2 + pow(s, 12.0) * 0.18);
      gl_FragColor = vec4(col, 1.0);
    }`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), skyMat));

// lights
const sun = new THREE.DirectionalLight(0xffe8c4, 1.35);
sun.position.set(20, 28, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -20; sun.shadow.camera.right = 20;
sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbfd6e8, 0x8a6f4d, 0.55));

// ---------------------------------------------------------------- ground
function makeGroundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#b59a6d'; g.fillRect(0, 0, 512, 512);
  const rng = mulberry32(1234);
  for (let i = 0; i < 9000; i++) {
    const x = rng() * 512, y = rng() * 512, r = rng() * 2.2 + 0.4;
    g.fillStyle = rng() < 0.5 ? 'rgba(90,70,45,0.18)' : 'rgba(225,205,160,0.16)';
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  }
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = 'rgba(120,100,60,0.12)'; g.lineWidth = 1;
    const x = rng() * 512, y = rng() * 512;
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 26, y + (rng() - 0.5) * 26); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14);
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  return t;
}

const terrGeo = new THREE.PlaneGeometry(100, 100, 170, 170);
terrGeo.rotateX(-Math.PI / 2);
{
  const pos = terrGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cDirt = new THREE.Color(0xb09468), cGrass = new THREE.Color(0x9a9a55), cMud = new THREE.Color(0x6f5a40);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    const d = Math.sqrt(x * x + z * z);
    const g = 0.5 + 0.5 * Math.sin(x * 0.23 + 4.0) * Math.cos(z * 0.19 - 1.0);
    const col = cDirt.clone().lerp(cGrass, g * 0.55 * smoothstep(4.5, 8.0, d));
    col.lerp(cMud, smoothstep(5.0, 3.3, d));
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrGeo.computeVertexNormals();
}
const terrain = new THREE.Mesh(terrGeo, new THREE.MeshStandardMaterial({
  map: makeGroundTexture(), vertexColors: true, roughness: 0.95, metalness: 0
}));
terrain.receiveShadow = true;
scene.add(terrain);

// ---------------------------------------------------------------- water (ripples via uniforms)
const MAX_RIPPLES = 24;
const rippleUniforms = [];
for (let i = 0; i < MAX_RIPPLES; i++) rippleUniforms.push(new THREE.Vector4(0, 0, -100, 0));
const waterUniforms = {
  uTime: { value: 0 },
  uLoop: { value: 0 },
  uSun: { value: SUN_DIR },
  uRipples: { value: rippleUniforms }
};
const RIPPLE_GLSL = `
  uniform float uTime;
  uniform float uLoop;
  uniform vec4 uRipples[${MAX_RIPPLES}];
  float rippleH(vec2 p) {
    float h = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uLoop - r.z;
      if (r.w > 0.0 && age > 0.0 && age < 6.0) {
        float d = distance(p, r.xy);
        float band = d - age * 1.5;
        h += r.w * sin(band * 9.0) * exp(-band * band * 4.0) * exp(-age * 0.9) * exp(-d * 0.25);
      }
    }
    h += 0.008 * sin(p.x * 2.1 + uTime * 0.9) * cos(p.y * 1.7 - uTime * 0.7);
    return h;
  }`;
const waterMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: waterUniforms,
  vertexShader: RIPPLE_GLSL + `
    varying vec3 vWorld;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      wp.y += rippleH(wp.xz);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: RIPPLE_GLSL + `
    uniform vec3 uSun;
    varying vec3 vWorld;
    void main() {
      vec2 p = vWorld.xz;
      float e = 0.06;
      float h0 = rippleH(p);
      float hx = rippleH(p + vec2(e, 0.0));
      float hz = rippleH(p + vec2(0.0, e));
      vec3 n = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));
      vec3 view = normalize(cameraPosition - vWorld);
      float fres = pow(1.0 - max(dot(view, n), 0.0), 3.0);
      float dC = length(p) / ${WATER_R.toFixed(2)};
      vec3 col = mix(vec3(0.06, 0.14, 0.13), vec3(0.22, 0.30, 0.24), smoothstep(0.35, 1.0, dC));
      col = mix(col, vec3(0.55, 0.68, 0.80), fres * 0.75);
      vec3 hv = normalize(view + uSun);
      col += vec3(1.0, 0.9, 0.7) * pow(max(dot(n, hv), 0.0), 120.0) * 1.4;
      col += vec3(0.9, 0.95, 1.0) * max(h0, 0.0) * 2.2;
      gl_FragColor = vec4(col, 0.92 - fres * 0.15);
    }`
});
const water = new THREE.Mesh(new THREE.CircleGeometry(WATER_R, 72), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_Y;
scene.add(water);

const ripples = [];
function addRipple(x, z, amp, tLoop) {
  if (ripples.length >= MAX_RIPPLES) ripples.shift();
  ripples.push({ x, z, t0: tLoop, amp });
}
function syncRipples() {
  for (let i = 0; i < MAX_RIPPLES; i++) {
    const r = ripples[i];
    if (r) rippleUniforms[i].set(r.x, r.z, r.t0, r.amp);
    else rippleUniforms[i].set(0, 0, -100, 0);
  }
}

// ---------------------------------------------------------------- vegetation / rocks
const rngWorld = mulberry32(777);
function makeTree(x, z, s, seed) {
  const rng = mulberry32(seed);
  const g = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: 0x6b4f33, roughness: 1 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x4d5f26, roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * s, 0.24 * s, 2.6 * s, 7), bark);
  trunk.position.y = 1.3 * s; trunk.rotation.z = (rng() - 0.5) * 0.14;
  trunk.castShadow = true; g.add(trunk);
  for (let i = 0; i < 3; i++) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.08 * s, 1.3 * s, 5), bark);
    const a = rng() * Math.PI * 2;
    br.position.set(Math.cos(a) * 0.5 * s, 2.5 * s, Math.sin(a) * 0.5 * s);
    br.rotation.set(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8);
    br.castShadow = true; g.add(br);
  }
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1.5 * s, 10, 7), leaf);
    const a = rng() * Math.PI * 2, r = rng() * 1.3 * s;
    c.position.set(Math.cos(a) * r, (2.9 + rng() * 0.5) * s, Math.sin(a) * r);
    c.scale.set(1, 0.32, 1);
    c.castShadow = true; g.add(c);
  }
  g.position.set(x, terrainHeight(x, z) - 0.05, z);
  scene.add(g);
}
makeTree(12, -8, 1.25, 11); makeTree(-12, 7, 1.5, 22); makeTree(-2, 12.5, 1.1, 33);
makeTree(14.5, 5, 1.4, 44); makeTree(8, 12, 1.0, 55); makeTree(-14, -7, 1.3, 66);

const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8073, roughness: 0.95 });
[60, 150, 210, 280, 330].forEach((deg) => {
  const a = deg * Math.PI / 180, r = 3.5 + rngWorld() * 0.6;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rngWorld() * 0.2, 0), rockMat);
  rock.position.set(x, terrainHeight(x, z) + 0.05, z);
  rock.scale.set(1, 0.6 + rngWorld() * 0.4, 1);
  rock.rotation.set(rngWorld() * 3, rngWorld() * 3, rngWorld() * 3);
  rock.castShadow = true; rock.receiveShadow = true;
  scene.add(rock);
});

// dry grass tufts (instanced)
{
  const grassGeo = new THREE.ConeGeometry(0.055, 0.4, 4);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  const count = 650;
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  const col = new THREE.Color();
  let placed = 0, guard = 0;
  while (placed < count && guard++ < 8000) {
    const x = (rngWorld() - 0.5) * 64, z = (rngWorld() - 0.5) * 64;
    const d = Math.sqrt(x * x + z * z);
    const y = terrainHeight(x, z);
    if (d < 3.5 || y < WATER_Y + 0.08) continue;
    e.set((rngWorld() - 0.5) * 0.35, rngWorld() * Math.PI, (rngWorld() - 0.5) * 0.35);
    q.setFromEuler(e);
    const s = 0.7 + rngWorld() * 1.1;
    sc.set(s, s, s);
    m.compose(new THREE.Vector3(x, y + 0.18 * s, z), q, sc);
    grass.setMatrixAt(placed, m);
    col.setHSL(0.13 + rngWorld() * 0.05, 0.35 + rngWorld() * 0.2, 0.42 + rngWorld() * 0.16);
    grass.setColorAt(placed, col);
    placed++;
  }
  grass.count = placed;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  scene.add(grass);
}
// reeds at the water's edge
{
  const reedGeo = new THREE.ConeGeometry(0.03, 0.85, 4);
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x6d7a3a, roughness: 1 });
  const count = 130;
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let placed = 0, guard = 0;
  while (placed < count && guard++ < 5000) {
    const a = rngWorld() * Math.PI * 2;
    const r = 3.0 + rngWorld() * 0.9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = terrainHeight(x, z);
    if (y < WATER_Y - 0.15 || y > WATER_Y + 0.35) continue;
    e.set((rngWorld() - 0.5) * 0.25, rngWorld() * Math.PI, (rngWorld() - 0.5) * 0.25);
    q.setFromEuler(e);
    const s = 0.7 + rngWorld() * 0.8;
    m.compose(new THREE.Vector3(x, y + 0.4 * s, z), q, new THREE.Vector3(s, s, s));
    reeds.setMatrixAt(placed, m);
    placed++;
  }
  reeds.count = placed;
  reeds.instanceMatrix.needsUpdate = true;
  scene.add(reeds);
}

// ---------------------------------------------------------------- coat textures (tileable voronoi patches)
function coatTexture(seed, baseHex, patchHex, count, rMin, rMax) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const rng = mulberry32(seed);
  const base = new THREE.Color(baseHex), patch = new THREE.Color(patchHex);
  const seeds = [];
  for (let i = 0; i < count; i++) {
    seeds.push({ x: rng() * S, y: rng() * S, r: rMin + rng() * (rMax - rMin), sh: 0.82 + rng() * 0.36 });
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let best = 1e9, bestSeed = null;
      for (let i = 0; i < count; i++) {
        const s = seeds[i];
        let dx = Math.abs(x - s.x); if (dx > S / 2) dx = S - dx;
        let dy = Math.abs(y - s.y); if (dy > S / 2) dy = S - dy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) { best = d; bestSeed = s; }
      }
      const n = (rng() - 0.5) * 0.05;
      const t = smoothstep(bestSeed.r, bestSeed.r - 3.5, best);
      const idx = (y * S + x) * 4;
      img.data[idx] = clamp(lerp(base.r, patch.r * bestSeed.sh, t) + n, 0, 1) * 255;
      img.data[idx + 1] = clamp(lerp(base.g, patch.g * bestSeed.sh, t) + n, 0, 1) * 255;
      img.data[idx + 2] = clamp(lerp(base.b, patch.b * bestSeed.sh, t) + n, 0, 1) * 255;
      img.data[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- giraffe builder
// Forward is +Z. All dimensions are explicit per animal (calf is NOT a scaled copy:
// relatively longer legs, much shorter neck, smaller body, bigger ears/eyes).
function buildGiraffe(P) {
  const coatTex = coatTexture(P.seed, P.baseColor, P.patchColor, P.patchCount, P.patchRMin, P.patchRMax);
  const coat = new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.9 });
  const cream = new THREE.MeshStandardMaterial({ color: P.creamColor, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2e2119, roughness: 0.8 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.25 });

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  function ell(rx, ry, rz, mat, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), mat);
    m.scale.set(rx, ry, rz); m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    (parent || root).add(m);
    return m;
  }

  // torso
  ell(P.chestR.x, P.chestR.y, P.chestR.z, coat, 0, 0, P.chestZ);
  ell(P.rumpR.x, P.rumpR.y, P.rumpR.z, coat, 0, 0.02 * P.scaleRef, P.rumpZ);
  ell(P.chestR.x * 0.72, P.chestR.y * 0.55, P.chestR.z * 0.55, coat, 0, P.chestR.y * 0.72, P.chestZ + 0.1 * P.scaleRef); // withers
  ell(P.chestR.x * 0.85, P.chestR.y * 0.7, P.chestR.z * 0.9, cream, 0, -P.chestR.y * 0.45, P.chestZ - 0.1 * P.scaleRef); // belly

  // neck chain
  const neckBase = new THREE.Group();
  neckBase.position.set(0, P.chestR.y * 0.82, P.chestZ + P.chestR.z * 0.55);
  neckBase.rotation.order = 'YXZ';
  root.add(neckBase);
  const neckJoints = [];
  const segLen = P.neckLen / P.neckSegs;
  let parent = neckBase;
  for (let i = 0; i < P.neckSegs; i++) {
    const j = new THREE.Group();
    if (i > 0) j.position.y = segLen;
    parent.add(j);
    const r0 = lerp(P.neckR0, P.neckR1, i / P.neckSegs);
    const r1 = lerp(P.neckR0, P.neckR1, (i + 1) / P.neckSegs);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, segLen * 1.06, 10), coat);
    seg.position.y = segLen / 2; seg.castShadow = true;
    j.add(seg);
    const mane = new THREE.Mesh(new THREE.BoxGeometry(r0 * 0.5, segLen * 1.05, r0 * 0.55), dark);
    mane.position.set(0, segLen / 2, -r0 * 0.95);
    j.add(mane);
    neckJoints.push(j);
    parent = j;
  }

  // head
  const head = new THREE.Group();
  head.position.y = segLen;
  head.rotation.order = 'YXZ';
  parent.add(head);
  const hs = P.headScale;
  ell(0.14 * hs, 0.16 * hs, 0.26 * hs, coat, 0, 0.02 * hs, 0.10 * hs, head);
  ell(0.10 * hs, 0.10 * hs, 0.22 * hs, coat, 0, -0.04 * hs, 0.38 * hs, head); // muzzle
  ell(0.075 * hs, 0.05 * hs, 0.16 * hs, cream, 0, -0.085 * hs, 0.40 * hs, head); // chin/lower muzzle
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.075 * hs, 0.22 * hs);
  head.add(jaw);
  ell(0.08 * hs, 0.045 * hs, 0.19 * hs, cream, 0, -0.01 * hs, 0.13 * hs, jaw);
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.08 * hs, 0.55 * hs);
  head.add(mouth);
  ell(0.022 * hs, 0.016 * hs, 0.02 * hs, dark, 0.055 * hs, -0.015 * hs, 0.565 * hs, head); // nostrils
  ell(0.022 * hs, 0.016 * hs, 0.02 * hs, dark, -0.055 * hs, -0.015 * hs, 0.565 * hs, head);
  ell(0.036 * hs * P.eyeRel, 0.04 * hs * P.eyeRel, 0.03 * hs * P.eyeRel, eyeMat, 0.115 * hs, 0.075 * hs, 0.16 * hs, head);
  ell(0.036 * hs * P.eyeRel, 0.04 * hs * P.eyeRel, 0.03 * hs * P.eyeRel, eyeMat, -0.115 * hs, 0.075 * hs, 0.16 * hs, head);
  const ears = [];
  for (const side of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(side * 0.12 * hs, 0.13 * hs, -0.03 * hs);
    head.add(eg);
    const ear = ell(0.045 * hs * P.earRel, 0.10 * hs * P.earRel, 0.022 * hs, coat, 0, 0.07 * hs * P.earRel, 0, eg);
    ear.rotation.z = side * 0.2;
    eg.rotation.z = side * 0.55;
    eg.rotation.y = side * 0.3;
    ears.push({ g: eg, side });
  }
  for (const side of [-1, 1]) { // ossicones
    const og = new THREE.Group();
    og.position.set(side * 0.06 * hs, 0.16 * hs, 0.02 * hs);
    head.add(og);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * hs, 0.022 * hs, P.ossiconeH * hs, 6), coat);
    stalk.position.y = P.ossiconeH * hs / 2; stalk.castShadow = true;
    og.add(stalk);
    ell(0.03 * hs, 0.032 * hs, 0.03 * hs, dark, 0, P.ossiconeH * hs, 0, og);
  }

  // tail
  const tailBase = new THREE.Group();
  tailBase.position.set(0, P.rumpR.y * 0.55, P.rumpZ - P.rumpR.z * 0.85);
  root.add(tailBase);
  const tailJoints = [];
  parent = tailBase;
  const tailSeg = P.tailLen / 3;
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group();
    j.position.y = i === 0 ? 0 : -tailSeg;
    parent.add(j);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * P.scaleRef * (1 - i * 0.2), 0.026 * P.scaleRef * (1 - i * 0.2), tailSeg, 6), coat);
    seg.position.y = -tailSeg / 2; seg.castShadow = true;
    j.add(seg);
    tailJoints.push(j);
    parent = j;
  }
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05 * P.scaleRef, 0.22 * P.scaleRef, 6), dark);
  tuft.position.y = -tailSeg - 0.08 * P.scaleRef;
  tuft.rotation.x = Math.PI;
  parent.add(tuft);

  // legs: hip -> knee -> hoof, two-bone IK
  const legs = [];
  const legDefs = [
    { front: true, side: -1, offset: 0.75, name: 'LF' },
    { front: true, side: 1, offset: 0.25, name: 'RF' },
    { front: false, side: -1, offset: 0.50, name: 'LH' },
    { front: false, side: 1, offset: 0.00, name: 'RH' }
  ];
  for (const def of legDefs) {
    const attach = new THREE.Vector3(
      def.side * (def.front ? P.hipWFront : P.hipWHind),
      def.front ? -P.chestR.y * 0.15 : -P.rumpR.y * 0.10,
      def.front ? P.chestZ + P.chestR.z * 0.45 : P.rumpZ - P.rumpR.z * 0.15
    );
    const legRoot = new THREE.Group();
    legRoot.position.copy(attach);
    legRoot.rotation.order = 'YXZ';
    root.add(legRoot);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(P.legR * 0.72, P.legR, P.lu, 9), coat);
    upper.position.y = -P.lu / 2; upper.castShadow = true;
    legRoot.add(upper);
    if (!def.front) ell(P.legR * 1.7, P.lu * 0.42, P.legR * 2.0, coat, 0, -P.lu * 0.22, 0.01, legRoot); // thigh
    else ell(P.legR * 1.45, P.lu * 0.36, P.legR * 1.6, coat, 0, -P.lu * 0.2, 0, legRoot); // shoulder muscle
    const knee = new THREE.Group();
    knee.position.y = -P.lu;
    legRoot.add(knee);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(P.legR * 0.5, P.legR * 0.62, P.ll, 8), cream);
    lower.position.y = -P.ll / 2; lower.castShadow = true;
    knee.add(lower);
    const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(P.legR * 0.66, 8, 6), cream);
    kneeBall.castShadow = true;
    knee.add(kneeBall);
    const hoof = new THREE.Group();
    hoof.position.y = -P.ll;
    knee.add(hoof);
    const hoofMesh = new THREE.Mesh(new THREE.CylinderGeometry(P.legR * 0.62, P.legR * 0.72, P.hoofH, 8), dark);
    hoofMesh.position.y = -P.hoofH / 2; hoofMesh.castShadow = true;
    hoof.add(hoofMesh);
    legs.push({
      def, attach, root: legRoot, knee, hoof,
      lu: P.lu, ll: P.ll, hoofH: P.hoofH,
      lat: def.side * (def.front ? P.hipWFront : P.hipWHind) * 0.95,
      fwd: attach.z
    });
  }

  scene.add(root);
  return {
    root, neckBase, neckJoints, head, jaw, mouth, tailBase, tailJoints, ears, legs, P,
    bodyH: P.bodyH,
    stride: 0, duty: 0.60,
    neckWalkBase: P.neckWalkBase,
    drinkBase: 1.6, drinkLower: 0.95,
    segLen
  };
}

const MOTHER_P = {
  seed: 101, baseColor: 0xc8a06a, patchColor: 0x74451e, patchCount: 62, patchRMin: 13, patchRMax: 22,
  creamColor: 0xe9ddc2, scaleRef: 1,
  chestR: { x: 0.42, y: 0.50, z: 0.85 }, chestZ: 0.35,
  rumpR: { x: 0.38, y: 0.44, z: 0.60 }, rumpZ: -0.78,
  neckLen: 2.0, neckSegs: 7, neckR0: 0.155, neckR1: 0.095, neckWalkBase: 0.62,
  headScale: 1.0, eyeRel: 1.0, earRel: 1.0, ossiconeH: 0.13,
  tailLen: 1.0,
  lu: 1.44, ll: 1.42, hoofH: 0.10, legR: 0.085,
  hipWFront: 0.235, hipWHind: 0.27,
  bodyH: 2.76
};
const CALF_P = {
  seed: 202, baseColor: 0xd9bc8f, patchColor: 0x9c5a2c, patchCount: 78, patchRMin: 8, patchRMax: 15,
  creamColor: 0xf0e6d0, scaleRef: 0.55,
  chestR: { x: 0.245, y: 0.285, z: 0.46 }, chestZ: 0.20,
  rumpR: { x: 0.225, y: 0.255, z: 0.34 }, rumpZ: -0.44,
  neckLen: 0.72, neckSegs: 6, neckR0: 0.085, neckR1: 0.055, neckWalkBase: 0.50,
  headScale: 0.62, eyeRel: 1.3, earRel: 1.35, ossiconeH: 0.06,
  tailLen: 0.5,
  lu: 0.86, ll: 0.84, hoofH: 0.06, legR: 0.05,
  hipWFront: 0.14, hipWHind: 0.16,
  bodyH: 1.62
};

const mother = buildGiraffe(MOTHER_P);
const calf = buildGiraffe(CALF_P);
mother.cv = curve; mother.L = L; mother.sDrink = sDrink;
calf.cv = curveC; calf.L = Lc; calf.sDrink = sDrink - CALF_LAG;
mother.stride = stride;
calf.stride = L / Math.max(10, Math.round(L / 1.0));
// hooves land half a stance-sweep ahead of the hip, so reach stays symmetric
for (const l of mother.legs) l.fwd = l.attach.z + 0.3 * stride;
for (const l of calf.legs) l.fwd = l.attach.z + 0.3 * calf.stride;
function motherPhase(s) { return s / stride; }

// ---------------------------------------------------------------- timing
// Walk in (decelerating to the stop), drink, walk out (accelerating).
// Cruise speed is identical at t=0 and t=20 so the loop seam has continuous motion.
const DRINK_DUR = 3.0;
const RAMP = 2.0;
const VC = L / (LOOP_T - DRINK_DUR - RAMP);
const T1 = sDrink / VC + RAMP / 2;          // arrival at water
const T_DE = T1 + DRINK_DUR;                // departure
const T2 = LOOP_T - T_DE;

function makeProfile(T, shape) {
  const M = 512;
  const v = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) v[i] = shape((i / M) * T);
  let sum = 0;
  for (let i = 1; i <= M; i++) sum += (v[i - 1] + v[i]) / 2;
  const cum = new Float64Array(M + 1);
  let acc = 0;
  for (let i = 1; i <= M; i++) { acc += (v[i - 1] + v[i]) / 2 / sum; cum[i] = acc; }
  return {
    frac(x) {
      const xx = clamp(x, 0, 1) * M;
      const i = Math.floor(xx), f = xx - i;
      return lerp(cum[i], cum[Math.min(M, i + 1)], f);
    },
    timeAt(fracTarget) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (this.frac(mid) < fracTarget) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    }
  };
}
const prof1 = makeProfile(T1, t => 1 - smoothstep(T1 - RAMP, T1, t));
const prof2 = makeProfile(T2, t => smoothstep(0, RAMP, t));

function motherS(t) {
  if (t <= T1) return sDrink * prof1.frac(t / T1);
  if (t <= T_DE) return sDrink;
  return sDrink + (L - sDrink) * prof2.frac((t - T_DE) / T2);
}
function motherSpeed(t) {
  const e = 0.02;
  return (motherS(Math.min(LOOP_T, t + e)) - motherS(Math.max(0, t - e))) / (2 * e);
}

// Front-leg splay steps aligned with the gait: they begin and end at the nearest
// phases where BOTH front hooves are in stance (frac(phase) = 0.30), so no foot
// ever teleports, regardless of the fractional stop phase.
const phaseAtStop = sDrink / stride;
const splayOutPhase = Math.floor(phaseAtStop - 0.30) + 0.30;
let splayBackPhase = Math.ceil(phaseAtStop - 0.30) + 0.30;
if (splayBackPhase < phaseAtStop + 0.02) splayBackPhase += 1;
const splayOutStart = T1 * prof1.timeAt(clamp((splayOutPhase * stride) / sDrink, 0, 1));
const splayOutEnd = splayOutStart + 0.8;
const splayBackEnd = T_DE + T2 * prof2.timeAt(clamp(((splayBackPhase - phaseAtStop) * stride) / (L - sDrink), 0, 1));
const splayBackStart = splayBackEnd - 0.8;

function drinkAmount(t) {
  if (t < T1 + 0.3) return 0;
  if (t < T1 + 1.5) return smoothstep(T1 + 0.3, T1 + 1.5, t);
  if (t < T_DE - 1.2) return 1;
  if (t < T_DE + 0.6) return 1 - smoothstep(T_DE - 1.2, T_DE + 0.6, t);
  return 0;
}
// calf stumble envelope (drop, brief hold, wobbly recovery)
function stumbleEnv(t) {
  if (t < 3.05 || t > 4.6) return 0;
  if (t < 3.3) return smoothstep(3.05, 3.3, t);
  if (t < 3.75) return 1;
  const r = (t - 3.75) / 0.85;
  return (1 - smoothstep(0, 1, r)) * (1 + 0.2 * Math.sin(r * Math.PI * 2));
}

// ---------------------------------------------------------------- posing
const _pos = new THREE.Vector3(), _tan = new THREE.Vector3(), _right = new THREE.Vector3();
const _tmpV = new THREE.Vector3(), _tmpV2 = new THREE.Vector3(), _mouthW = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function pathFrame(s, cv, len) {
  const u = frac(s / len);
  cv.getPointAt(u, _pos);
  _tan.copy(cv.getTangentAt(u));
  _tan.y = 0; _tan.normalize();
  _right.crossVectors(UP, _tan).normalize();
}

// footprint anchor: where a hoof rests, derived purely from travelled distance
function anchor(g, leg, s, out) {
  pathFrame(s, g.cv, g.L);
  out.copy(_pos).addScaledVector(_right, leg.lat).addScaledVector(_tan, leg.fwd);
  out.y = terrainHeight(out.x, out.z) + leg.hoofH;
  return out;
}

function solveLeg(leg, t) {
  const h = Math.hypot(t.x, t.z), v = -t.y;
  const lu = leg.lu, ll = leg.ll;
  let d = Math.hypot(h, v);
  d = clamp(d, Math.abs(lu - ll) + 0.02, lu + ll - 0.015);
  const sc = d / Math.max(1e-6, Math.hypot(h, v));
  const hc = h * sc, vc = Math.max(0.05, v * sc);
  const phi = Math.atan2(hc, vc);
  const A = Math.acos(clamp((lu * lu + d * d - ll * ll) / (2 * lu * d), -1, 1));
  const B = Math.acos(clamp((lu * lu + ll * ll - d * d) / (2 * lu * ll), -1, 1));
  const sg = leg.def.front ? 1 : -1;
  const tiltU = phi - sg * A;
  const relK = sg * (Math.PI - B);
  leg.root.rotation.y = Math.atan2(t.x, t.z);
  leg.root.rotation.x = -tiltU;
  leg.knee.rotation.x = -relK;
  leg.hoof.rotation.x = tiltU + relK;
}

const DRINK_JOINT_CURVE = [0.10, 0.12, 0.11, 0.09, 0.06, 0.04, 0.01];

function poseAnimal(g, o) {
  const P = g.P;
  pathFrame(o.s, g.cv, g.L);
  const x = _pos.x, z = _pos.z;
  const heading = Math.atan2(_tan.x, _tan.z);
  const gy = terrainHeight(x, z);

  const aheadY = terrainHeight(x + _tan.x * 0.9, z + _tan.z * 0.9);
  const behindY = terrainHeight(x - _tan.x * 0.9, z - _tan.z * 0.9);
  const rightY = terrainHeight(x + _right.x * 0.6, z + _right.z * 0.6);
  const leftY = terrainHeight(x - _right.x * 0.6, z - _right.z * 0.6);
  let pitch = Math.atan2(behindY - aheadY, 1.8) * 0.5;
  let roll = Math.atan2(rightY - leftY, 1.2) * 0.55;

  const drink = o.drink || 0, stum = o.stumble || 0;
  // walking bob (body dips at stance extremes) + crouch near the drinking stop
  const distStop = Math.min(Math.abs(o.s - g.sDrink), Math.abs(o.s - g.sDrink + g.L), Math.abs(o.s - g.sDrink - g.L));
  const crouch = 0.15 * P.scaleRef * (1 - smoothstep(0.4, 6.0, distStop));
  const bob = 0.03 * P.scaleRef * Math.sin(o.phase * Math.PI * 4 + 0.5) * o.walkAmt
            - 0.09 * P.scaleRef * (0.5 + 0.5 * Math.cos(o.phase * Math.PI * 4)) * o.walkAmt
            + 0.012 * P.scaleRef * Math.sin(o.t * W * 4 + P.seed);
  let bodyY = gy + g.bodyH + bob - crouch - g.drinkLower * drink - 0.24 * stum;
  pitch += 0.05 * drink + 0.38 * stum;
  roll += 0.07 * stum * Math.sin(o.t * 9);

  g.root.position.set(x, bodyY, z);
  g.root.rotation.set(pitch, heading, roll);
  g.root.updateMatrixWorld(true);

  // ---- feet
  const isMother = g === mother;
  for (const leg of g.legs) {
    const p = frac(o.phase + leg.def.offset);
    const sLand = o.s - p * g.stride; // distance at which this hoof landed
    const target = _tmpV;

    if (isMother && leg.def.front && o.t >= splayOutStart && o.t < splayBackEnd) {
      // splayed drinking stance: step out, hold, step back — all as lifted steps
      const sPlayLand = sDrink - frac(phaseAtStop + leg.def.offset) * stride;
      anchor(g, leg, sPlayLand, _tmpV2);
      pathFrame(sPlayLand, g.cv, g.L);
      const splayed = _tmpV2.addScaledVector(_tan, 0.65).addScaledVector(_right, leg.def.side * 0.22);
      splayed.y = terrainHeight(splayed.x, splayed.z) + leg.hoofH;
      if (o.t < splayOutEnd) {
        const q = smoothstep(0, 1, (o.t - splayOutStart) / (splayOutEnd - splayOutStart));
        anchor(g, leg, sLand, target);
        target.lerp(splayed, q);
        target.y += Math.sin(Math.PI * q) * 0.12;
        const minY = terrainHeight(target.x, target.z) + leg.hoofH + 0.02 * Math.sin(Math.PI * q);
        if (target.y < minY) target.y = minY;
      } else if (o.t < splayBackStart) {
        target.copy(splayed);
      } else {
        const q = smoothstep(0, 1, (o.t - splayBackStart) / (splayBackEnd - splayBackStart));
        anchor(g, leg, sLand, target);
        const to = target.clone();
        target.copy(splayed).lerp(to, q);
        target.y += Math.sin(Math.PI * q) * 0.12;
        const minY = terrainHeight(target.x, target.z) + leg.hoofH + 0.02 * Math.sin(Math.PI * q);
        if (target.y < minY) target.y = minY;
      }
    } else if (p < g.duty) {
      anchor(g, leg, sLand, target); // stance: hoof fixed on its footprint
    } else {
      const q = (p - g.duty) / (1 - g.duty);
      anchor(g, leg, sLand, target);
      const from = _tmpV2.copy(target);
      anchor(g, leg, sLand + g.stride, target);
      target.lerpVectors(from, target, smoothstep(0, 1, q));
      const lift = Math.sin(Math.PI * q);
      target.y += lift * 0.15 * P.scaleRef;
      const minY = terrainHeight(target.x, target.z) + leg.hoofH + 0.02 * lift;
      if (target.y < minY) target.y = minY;
    }

    const local = g.root.worldToLocal(target.clone()).sub(leg.attach);
    solveLeg(leg, local);
  }

  // ---- neck / head
  const neckBob = 0.05 * Math.sin(o.phase * Math.PI * 4) * o.walkAmt;
  let base = g.neckWalkBase + neckBob;
  let headWorldPitch = 0.12;
  let neckYaw = 0;
  if (isMother) {
    base = lerp(base, g.drinkBase, drink);
    headWorldPitch = lerp(0.12, 1.25, drink);
    neckYaw = 0.7 * drink; // neck turns sideways toward the water while drinking
  } else {
    base += 0.30 * stum;
    neckYaw = 0.22 * Math.sin(o.t * W * 2 + 1.0) * (1 - o.walkAmt);
    headWorldPitch = 0.18 + 0.1 * stum;
  }
  g.neckBase.rotation.set(base, neckYaw, 0);
  let total = base;
  for (let i = 0; i < g.neckJoints.length; i++) {
    const curl = (DRINK_JOINT_CURVE[i] || 0) * drink * (isMother ? 1 : 0);
    const walkCurve = -0.045 + 0.02 * Math.sin(o.phase * Math.PI * 4 + i * 0.6) * o.walkAmt;
    g.neckJoints[i].rotation.x = curl + walkCurve * (1 - drink);
    total += g.neckJoints[i].rotation.x;
  }
  g.head.rotation.x = headWorldPitch - total;
  g.head.rotation.y = neckYaw * 0.5 + (isMother ? 0.3 * drink : 0);

  let jawOpen = 0;
  if (isMother) {
    if (o.t > T1 + 1.4 && o.t < T_DE - 0.7) jawOpen = 0.10 * (0.5 + 0.5 * Math.sin(o.t * W * 19));
    else if (o.t >= T_DE - 0.7 && o.t < T_DE + 1.8) jawOpen = 0.06 * (0.5 + 0.5 * Math.sin(o.t * W * 13));
  }
  g.jaw.rotation.x = jawOpen;

  for (const ear of g.ears) {
    const flick = Math.sin(o.t * W * 7 + P.seed + ear.side) * Math.sin(o.t * W + ear.side * 2.0);
    ear.g.rotation.z = ear.side * (0.55 + 0.22 * flick + 0.25 * stum);
    ear.g.rotation.y = ear.side * (0.3 + 0.15 * Math.sin(o.t * W * 3 + ear.side));
  }

  g.tailBase.rotation.x = 0.45 + 0.1 * Math.sin(o.t * W * 5 + P.seed);
  for (let i = 0; i < g.tailJoints.length; i++) {
    g.tailJoints[i].rotation.x = 0.12 + 0.08 * Math.sin(o.t * W * 5 + P.seed + i * 0.7);
    g.tailJoints[i].rotation.z = 0.14 * Math.sin(o.t * W * 4 + i * 0.9 + P.seed) * (0.4 + o.walkAmt);
  }

  g.root.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- drink calibration
// Find neck base angle + body drop so the muzzle just touches the water at the stop.
(function calibrate() {
  pathFrame(sDrink, curve, L);
  const targetY = WATER_Y + 0.02;
  let best = null;
  for (const lower of [0.7, 0.85, 1.0, 1.2]) {
    mother.drinkLower = lower;
    const poseAt = (baseAngle) => {
      mother.drinkBase = baseAngle;
      poseAnimal(mother, { s: sDrink, phase: phaseAtStop, drink: 1, stumble: 0, t: T1 + 1.8, walkAmt: 0 });
      mother.mouth.getWorldPosition(_mouthW);
      return _mouthW.y;
    };
    let lo = 0.7, hi = 2.6;
    const yLo = poseAt(lo), yHi = poseAt(hi);
    if (!(yHi <= targetY && targetY <= yLo)) continue;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (poseAt(mid) > targetY) lo = mid; else hi = mid;
    }
    poseAt((lo + hi) / 2);
    mother.mouth.getWorldPosition(_mouthW);
    const overWater = terrainHeight(_mouthW.x, _mouthW.z) < WATER_Y;
    if (overWater) { best = { lower, base: (lo + hi) / 2 }; break; }
    if (!best) best = { lower, base: (lo + hi) / 2 };
  }
  if (best) { mother.drinkLower = best.lower; mother.drinkBase = best.base; }
  else { mother.drinkLower = 1.1; mother.drinkBase = 2.0; }
})();

// ---------------------------------------------------------------- droplets
const dropGeo = new THREE.SphereGeometry(0.026, 6, 5);
const dropMat = new THREE.MeshStandardMaterial({ color: 0xa8cfdd, transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 });
const droplets = [];
for (let i = 0; i < 48; i++) {
  const m = new THREE.Mesh(dropGeo, dropMat);
  m.visible = false;
  scene.add(m);
  droplets.push({ mesh: m, vel: new THREE.Vector3(), alive: false });
}
const rngDrip = mulberry32(4242);
function spawnDrop(pos) {
  const d = droplets.find(dd => !dd.alive);
  if (!d) return;
  d.alive = true;
  d.mesh.visible = true;
  d.mesh.position.copy(pos);
  d.mesh.position.x += (rngDrip() - 0.5) * 0.08;
  d.mesh.position.z += (rngDrip() - 0.5) * 0.08;
  d.vel.set((rngDrip() - 0.5) * 0.35, -0.15 - rngDrip() * 0.3, (rngDrip() - 0.5) * 0.35);
  const s = 0.7 + rngDrip() * 0.8;
  d.mesh.scale.set(s, s * 1.4, s);
}
function updateDroplets(dt, tLoop) {
  for (const d of droplets) {
    if (!d.alive) continue;
    d.vel.y -= 9.8 * dt;
    d.mesh.position.addScaledVector(d.vel, dt);
    const p = d.mesh.position;
    const r = Math.hypot(p.x, p.z);
    if (p.y <= WATER_Y && r < WATER_R - 0.1) {
      addRipple(p.x, p.z, 0.016, tLoop);
      d.alive = false; d.mesh.visible = false;
    } else if (p.y <= terrainHeight(p.x, p.z) + 0.02) {
      d.alive = false; d.mesh.visible = false;
    }
  }
}
function resetDroplets() {
  for (const d of droplets) { d.alive = false; d.mesh.visible = false; }
}

// ---------------------------------------------------------------- animation loop
const clock = new THREE.Clock();
let prevLoop = 0;
let sipTimer = 0, dripTimer = 0, prevMouthY = null;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;
  const t = elapsed % LOOP_T;

  if (t < prevLoop) { // loop wrap: reset transient state
    ripples.length = 0;
    resetDroplets();
    sipTimer = 0; dripTimer = 0; prevMouthY = null;
  }
  prevLoop = t;

  const S = motherS(t);
  const speed = motherSpeed(t);
  const walkAmt = clamp(speed / 1.8, 0, 1);
  const drink = drinkAmount(t);
  poseAnimal(mother, { s: S, phase: motherPhase(S), drink, stumble: 0, t, walkAmt });

  const Sc = S - CALF_LAG;
  poseAnimal(calf, {
    s: Sc, phase: Sc / calf.stride, drink: 0,
    stumble: stumbleEnv(t), t, walkAmt: clamp(speed / 1.2, 0, 1)
  });

  // mouth / water interaction
  mother.mouth.getWorldPosition(_mouthW);
  const inWater = terrainHeight(_mouthW.x, _mouthW.z) < WATER_Y;
  const submerged = _mouthW.y < WATER_Y + 0.03 && inWater;
  if (prevMouthY !== null && prevMouthY >= WATER_Y + 0.03 && submerged) {
    addRipple(_mouthW.x, _mouthW.z, 0.085, t); // first touch
  }
  if (submerged && t > T1 + 1.3 && t < T_DE - 0.6) {
    sipTimer += dt;
    if (sipTimer > 0.45) {
      sipTimer = 0;
      addRipple(_mouthW.x + (rngDrip() - 0.5) * 0.15, _mouthW.z + (rngDrip() - 0.5) * 0.15, 0.045, t);
    }
  }
  prevMouthY = _mouthW.y;

  // drips while the head lifts and the mouth is still over the water
  if (t > T_DE - 1.2 && t < T_DE + 0.6 && _mouthW.y > WATER_Y + 0.05 && inWater) {
    dripTimer += dt;
    if (dripTimer > 0.045) { dripTimer = 0; spawnDrop(_mouthW); }
  }
  updateDroplets(dt, t);

  syncRipples();
  waterUniforms.uTime.value = elapsed;
  waterUniforms.uLoop.value = t;
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
