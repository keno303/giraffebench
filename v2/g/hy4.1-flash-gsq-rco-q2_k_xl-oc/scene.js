/* Procedural savanna waterhole scene: adult giraffe and calf.
   All geometry, textures and animation are generated in code. */
(function () {
'use strict';

const T = 20.0;                 // loop period in seconds
const WATER_LEVEL = -0.02;
const HOLE_CX = 0.0, HOLE_CZ = 0.0;
const HOLE_RX = 4.3, HOLE_RZ = 3.6;   // bowl radii
const PI = Math.PI;
const TAU = PI * 2;
const OMEGA = TAU / T;   // base angular frequency for seamless 20s looping

// ---------- math helpers ----------
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const quintic = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const mod = (a, n) => ((a % n) + n) % n;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// smooth value noise
const NOISE_SIZE = 256;
const noiseTable = new Float32Array(NOISE_SIZE * NOISE_SIZE);
(function () {
  const r = mulberry32(1337);
  for (let i = 0; i < noiseTable.length; i++) noiseTable[i] = r();
})();
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const g = (ix, iy) => noiseTable[(mod(iy, NOISE_SIZE) * NOISE_SIZE + mod(ix, NOISE_SIZE))];
  const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm(x, y, octaves) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    s += amp * valueNoise(x * f, y * f);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

function holeDist(x, z) {
  return Math.hypot((x - HOLE_CX) / HOLE_RX, (z - HOLE_CZ) / HOLE_RZ);
}

function terrainHeight(x, z) {
  // rolling ground with gentle undulations and small local bumps
  let h = 0.34 + 0.34 * (fbm(x * 0.055 + 4.1, z * 0.055 + 2.7, 4) - 0.5)
        + 0.10 * Math.sin(x * 0.19 + z * 0.12)
        + 0.06 * Math.cos(z * 0.23 - x * 0.08)
        + 0.045 * (fbm(x * 0.42, z * 0.42, 2) - 0.5);
  const r = holeDist(x, z);
  if (r < 1.75) {
    const b = smooth((1.75 - r) / 1.75);
    h -= 1.02 * b * b;
  }
  return h;
}
function terrainNormal(x, z, out) {
  const e = 0.12;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return out.set(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
}

// ---------- renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd8c8ad, 0.013);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 220);

// sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uSunDir: { value: new THREE.Vector3(0.48, 0.55, -0.68).normalize() } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 uSunDir; varying vec3 vDir;
    void main(){
      float h = clamp(vDir.y, -0.15, 1.0);
      vec3 horizon = vec3(0.87, 0.80, 0.67);
      vec3 mid = vec3(0.62, 0.74, 0.85);
      vec3 zenith = vec3(0.28, 0.48, 0.74);
      vec3 col = mix(horizon, mid, smoothstep(0.0, 0.34, h));
      col = mix(col, zenith, smoothstep(0.25, 0.95, h));
      float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
      col += vec3(1.0, 0.72, 0.36) * (pow(sd, 260.0) * 1.2 + pow(sd, 12.0) * 0.20);
      col = mix(vec3(0.78,0.70,0.58), col, smoothstep(-0.12, 0.02, h));
      gl_FragColor = vec4(col, 1.0);
    }`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 20), skyMat));

const hemi = new THREE.HemisphereLight(0xbdd8ee, 0x9b7f52, 0.75);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe6bd, 2.15);
sun.position.set(28, 32, -40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 110;
sun.shadow.bias = -0.00045;
sun.shadow.normalBias = 0.025;
scene.add(sun);
scene.add(sun.target);

const maxAniso = renderer.capabilities.getMaxAnisotropy();

// ---------- procedural textures ----------
function mixRGB(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function makeVoronoiTexture(cfg) {
  const size = cfg.size || 512;
  const nx = cfg.cellsX, ny = cfg.cellsY;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rng = mulberry32(cfg.seed);
  const pts = new Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const idx = j * nx + i;
    pts[idx] = {
      x: (i + 0.5 + (rng() - 0.5) * 0.74) * (size / nx),
      y: (j + 0.5 + (rng() - 0.5) * 0.74) * (size / ny),
      shade: (rng() - 0.5) * 2,
      cellSeed: rng() * 100
    };
  }
  const cw = size / nx, ch = size / ny;
  const patch = cfg.patch, line = cfg.line, pale = cfg.pale;
  for (let py = 0; py < size; py++) {
    const gy0 = Math.floor(py / ch);
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const gx0 = Math.floor(px / cw);
      let d1 = 1e9, d2 = 1e9, near = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = gx0 + dx, cy = gy0 + dy;
        const wx = Math.floor(cx / nx) * size, wy = Math.floor(cy / ny) * size;
        const p = pts[mod(cy, ny) * nx + mod(cx, nx)];
        const ddx = p.x + wx - px, ddy = p.y + wy - py;
        const d = Math.sqrt(ddx * ddx + ddy * ddy);
        if (d < d1) { d2 = d1; d1 = d; near = p; } else if (d < d2) d2 = d;
      }
      const grain = (valueNoise(px * 0.13 + cfg.seed, py * 0.13) - 0.5);
      const edge = d2 - d1;
      // canvas is flipped on upload: texture v=1 maps to canvas top.
      // widen cream lines toward the hooves so spots shrink and vanish.
      const fade = cfg.legFade ? smooth(((1 - v) - 0.42) / 0.52) : 0;
      const lineW = cfg.lineWidth * (1 + 0.35 * grain + 2.4 * fade);
      const isLine = edge < lineW;
      let col;
      if (isLine) {
        col = mixRGB(line, pale, fade * 0.85);
      } else {
        const shadeT = clamp(0.5 + near.shade * 0.16 + grain * 0.14, 0, 1);
        col = mixRGB(
          [patch[0] * 0.72, patch[1] * 0.72, patch[2] * 0.72],
          [Math.min(1, patch[0] * 1.20), Math.min(1, patch[1] * 1.20), Math.min(1, patch[2] * 1.20)],
          shadeT
        );
        // slight dark border inside patches
        if (edge < lineW * 1.9) col = mixRGB(col, [patch[0] * 0.55, patch[1] * 0.55, patch[2] * 0.55], 0.25);
        col = mixRGB(col, pale, fade * 0.72);
      }
      const k = (py * size + px) * 4;
      data[k] = clamp(col[0] * 255, 0, 255);
      data[k + 1] = clamp(col[1] * 255, 0, 255);
      data[k + 2] = clamp(col[2] * 255, 0, 255);
      data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeGroundTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x * 0.09, y * 0.09, 3);
    const fine = valueNoise(x * 0.7, y * 0.7);
    const v = 0.80 + 0.32 * n + 0.14 * (fine - 0.5);
    const k = (y * size + x) * 4;
    img.data[k] = clamp(238 * v, 0, 255);
    img.data[k + 1] = clamp(230 * v, 0, 255);
    img.data[k + 2] = clamp(210 * v, 0, 255);
    img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

// ---------- terrain ----------
const groundTex = makeGroundTexture();
const groundGeo = new THREE.PlaneGeometry(150, 150, 190, 190);
groundGeo.rotateX(-PI / 2);
{
  const pos = groundGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dryGrass = [0.68, 0.57, 0.34];
  const dryGold = [0.78, 0.66, 0.42];
  const dampSand = [0.55, 0.46, 0.31];
  const mud = [0.29, 0.24, 0.18];
  const wetDark = [0.19, 0.18, 0.14];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    const r = holeDist(x, z);
    const n = fbm(x * 0.12 + 9, z * 0.12 + 3, 3);
    let c = mixRGB(dryGrass, dryGold, clamp(n * 1.3, 0, 1));
    const wet = smooth((1.22 - r) / 0.36);
    c = mixRGB(c, dampSand, wet * 0.85);
    const submerged = smooth((WATER_LEVEL + 0.10 - y) / 0.28);
    c = mixRGB(c, mud, submerged * 0.85);
    c = mixRGB(c, wetDark, submerged * 0.55);
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();
}
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
  map: groundTex, vertexColors: true, roughness: 0.96, metalness: 0
}));
ground.receiveShadow = true;
scene.add(ground);

// ---------- vegetation ----------
const timeUniform = { value: 0 };
function makeGrassGeometry(height, width) {
  // 4 crossed tapered blades
  const verts = [], uvs = [], idx = [];
  for (let b = 0; b < 4; b++) {
    const a = b * PI / 4 + 0.2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const bx = -sa * width, bz = ca * width;
    const h = height * (0.72 + 0.14 * b);
    const lean = 0.16 * h;
    const base = verts.length / 3;
    verts.push(-bx, 0, -bz, bx, 0, bz, ca * lean, h, sa * lean);
    uvs.push(0, 0, 1, 0, 0.5, 1);
    idx.push(base, base + 1, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function makeGrassMaterial(baseColor) {
  const m = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float ph = uTime * 1.6 + instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
       float sw = sin(ph) * 0.055 * max(position.y, 0.0);
       transformed.x += sw; transformed.z += sw * 0.6;`);
  };
  return m;
}
const rngVeg = mulberry32(90210);
const grassGeo = makeGrassGeometry(0.30, 0.032);
const grassMat = makeGrassMaterial(0xffffff);
const grassCount = 2600;
const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
grass.receiveShadow = true;
const dummy = new THREE.Object3D();
const grassColors = [new THREE.Color(0xb99a55), new THREE.Color(0x9a8c46), new THREE.Color(0xc9b16a), new THREE.Color(0x8e8445)];
let placed = 0, tries = 0;
while (placed < grassCount && tries < grassCount * 8) {
  tries++;
  const x = (rngVeg() - 0.5) * 66, z = (rngVeg() - 0.5) * 66;
  const r = holeDist(x, z);
  if (r < 1.12) continue;
  const y = terrainHeight(x, z);
  dummy.position.set(x, y - 0.02, z);
  dummy.rotation.set(0, rngVeg() * TAU, 0);
  const s = 0.7 + rngVeg() * 0.95;
  dummy.scale.set(s, s * (0.7 + rngVeg() * 0.7), s);
  dummy.updateMatrix();
  grass.setMatrixAt(placed, dummy.matrix);
  grass.setColorAt(placed, grassColors[Math.floor(rngVeg() * grassColors.length)]);
  placed++;
}
grass.count = placed;
grass.instanceMatrix.needsUpdate = true;
if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
scene.add(grass);

// reeds around the shoreline
const reedGeo = makeGrassGeometry(0.85, 0.026);
const reedMat = makeGrassMaterial(0xffffff);
const reed = new THREE.InstancedMesh(reedGeo, reedMat, 260);
const reedColors = [new THREE.Color(0x6f7d42), new THREE.Color(0x8a8b4c), new THREE.Color(0x5c6d3b)];
let rc = 0;
for (let i = 0; i < 600 && rc < 260; i++) {
  const ang = rngVeg() * TAU;
  const r = 1.00 + rngVeg() * 0.24;
  const x = HOLE_CX + Math.cos(ang) * HOLE_RX * r;
  const z = HOLE_CZ + Math.sin(ang) * HOLE_RZ * r;
  const y = terrainHeight(x, z);
  if (y < WATER_LEVEL - 0.06) continue;
  dummy.position.set(x, y - 0.03, z);
  dummy.rotation.set(0, rngVeg() * TAU, 0);
  const s = 0.65 + rngVeg() * 0.8;
  dummy.scale.set(s, s, s);
  dummy.updateMatrix();
  reed.setMatrixAt(rc, dummy.matrix);
  reed.setColorAt(rc, reedColors[Math.floor(rngVeg() * reedColors.length)]);
  rc++;
}
reed.count = rc;
reed.instanceMatrix.needsUpdate = true;
if (reed.instanceColor) reed.instanceColor.needsUpdate = true;
scene.add(reed);

// stones
const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c7d69, roughness: 0.95, flatShading: true });
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 90);
for (let i = 0; i < 90; i++) {
  let x, z, r;
  do {
    const ang = rngVeg() * TAU;
    r = 1.05 + rngVeg() * 0.75;
    x = HOLE_CX + Math.cos(ang) * HOLE_RX * r;
    z = HOLE_CZ + Math.sin(ang) * HOLE_RZ * r;
  } while (Math.hypot(x, z) < 6.5 && rngVeg() < 0.7);
  dummy.position.set(x, terrainHeight(x, z) + 0.02, z);
  dummy.rotation.set(rngVeg() * 3, rngVeg() * 6, rngVeg() * 3);
  const s = 0.4 + rngVeg() * 1.1;
  dummy.scale.set(s * 1.2, s * 0.6, s);
  dummy.updateMatrix();
  rocks.setMatrixAt(i, dummy.matrix);
}
rocks.instanceMatrix.needsUpdate = true;
rocks.castShadow = true; rocks.receiveShadow = true;
scene.add(rocks);

// distant acacia trees
const barkMat = new THREE.MeshStandardMaterial({ color: 0x5a4634, roughness: 1 });
const canopyMat = new THREE.MeshStandardMaterial({ color: 0x4f6234, roughness: 0.9, flatShading: true });
const canopyMat2 = new THREE.MeshStandardMaterial({ color: 0x5e703a, roughness: 0.9, flatShading: true });
function makeAcacia(x, z, scale, seed) {
  const r = mulberry32(seed);
  const g = new THREE.Group();
  const y0 = terrainHeight(x, z);
  g.position.set(x, y0 - 0.1, z);
  const trunkH = 3.2 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.28 * scale, trunkH, 7), barkMat);
  trunk.position.y = trunkH / 2; trunk.rotation.z = (r() - 0.5) * 0.16;
  trunk.castShadow = true;
  g.add(trunk);
  for (let b = 0; b < 5; b++) {
    const ang = b / 5 * TAU + r() * 0.4;
    const len = (1.6 + r() * 1.3) * scale;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.11 * scale, len, 5), barkMat);
    branch.position.set(Math.cos(ang) * len * 0.35, trunkH + len * 0.25, Math.sin(ang) * len * 0.35);
    branch.rotation.set(Math.sin(ang) * 0.75, 0, -Math.cos(ang) * 0.75);
    branch.castShadow = true;
    g.add(branch);
    for (let c = 0; c < 2; c++) {
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry((1.1 + r() * 0.6) * scale, 1),
        (b + c) % 2 ? canopyMat : canopyMat2);
      crown.scale.set(1.5, 0.34, 1.35);
      crown.position.set(Math.cos(ang) * len * (0.75 + c * 0.25), trunkH + len * 0.48 + r() * 0.2, Math.sin(ang) * len * (0.75 + c * 0.25));
      crown.castShadow = true;
      g.add(crown);
    }
  }
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8 * scale, 1), canopyMat);
  top.scale.set(1.6, 0.3, 1.5);
  top.position.y = trunkH + 1.2 * scale;
  top.castShadow = true;
  g.add(top);
  scene.add(g);
}
[[-19, -17, 1.3], [21, -16, 1.1], [-22, 14, 1.4], [18, 19, 1.2], [3, -24, 1.0], [-26, 1, 0.9], [26, 4, 1.15]]
  .forEach((p, i) => makeAcacia(p[0], p[1], p[2], 500 + i * 37));

// ---------- water and ripples ----------
const ripples = [];
const WATER_RADIAL = 46, WATER_ANGULAR = 88;
const waterGeo = new THREE.BufferGeometry();
{
  const verts = [], uvs = [], idx = [];
  const rings = WATER_RADIAL + 1, segs = WATER_ANGULAR + 1;
  for (let ri = 0; ri < rings; ri++) {
    const R = (ri / WATER_RADIAL) * 1.24;
    for (let ai = 0; ai < segs; ai++) {
      const a = ai / WATER_ANGULAR * TAU;
      verts.push(HOLE_CX + Math.cos(a) * HOLE_RX * R, WATER_LEVEL, HOLE_CZ + Math.sin(a) * HOLE_RZ * R);
      uvs.push(0.5 + Math.cos(a) * R * 0.45, 0.5 + Math.sin(a) * R * 0.45);
    }
  }
  for (let ri = 0; ri < WATER_RADIAL; ri++) for (let ai = 0; ai < WATER_ANGULAR; ai++) {
    const a = ri * segs + ai, b = a + segs;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  waterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  waterGeo.setIndex(idx);
  waterGeo.computeVertexNormals();
}
const waterMat = new THREE.MeshStandardMaterial({
  color: 0x35616a, roughness: 0.14, metalness: 0.12,
  transparent: true, opacity: 0.78, side: THREE.DoubleSide,
  depthWrite: false
});
const water = new THREE.Mesh(waterGeo, waterMat);
water.renderOrder = 1;
scene.add(water);

function addRipple(x, z, amp, timeNow) {
  if (Math.hypot((x - HOLE_CX) / HOLE_RX, (z - HOLE_CZ) / HOLE_RZ) > 1.05) return;
  ripples.push({ x, z, amp, t0: timeNow });
  if (ripples.length > 22) ripples.shift();
}
function rippleHeight(x, z, t) {
  let y = 0;
  for (let i = 0; i < ripples.length; i++) {
    const rp = ripples[i];
    const age = t - rp.t0;
    if (age < 0 || age > 3.2) continue;
    const r = Math.hypot(x - rp.x, z - rp.z);
    const front = age * 1.25;
    const d = (r - front) / 0.62;
    const env = Math.exp(-d * d) * Math.exp(-age * 0.95) * Math.exp(-r * 0.28);
    y += rp.amp * env * Math.sin(10.5 * (r - front));
  }
  return y;
}
function updateWater(t) {
  // remove expired
  for (let i = ripples.length - 1; i >= 0; i--) if (t - ripples[i].t0 > 3.2) ripples.splice(i, 1);
  const pos = waterGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, WATER_LEVEL + rippleHeight(x, z, t));
  }
  pos.needsUpdate = true;
  waterGeo.computeVertexNormals();
}

// droplets
const DROP_COUNT = 42;
const dropGeo = new THREE.SphereGeometry(1, 8, 6);
const dropMat = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85 });
const drops = [];
for (let i = 0; i < DROP_COUNT; i++) {
  const m = new THREE.Mesh(dropGeo, dropMat);
  m.visible = false; m.renderOrder = 2;
  scene.add(m);
  drops.push({ mesh: m, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0.03 });
}
function spawnDrop(pos, vel, size) {
  for (let i = 0; i < DROP_COUNT; i++) {
    const d = drops[i];
    if (!d.active) {
      d.active = true; d.pos.copy(pos); d.vel.copy(vel); d.size = size;
      d.mesh.visible = true;
      d.mesh.position.copy(pos);
      d.mesh.scale.set(size * 0.75, size * 1.4, size * 0.75);
      return;
    }
  }
}
function updateDrops(dt, t) {
  for (let i = 0; i < DROP_COUNT; i++) {
    const d = drops[i];
    if (!d.active) continue;
    d.vel.y -= 9.81 * dt;
    d.pos.addScaledVector(d.vel, dt);
    d.mesh.position.copy(d.pos);
    d.mesh.scale.set(d.size * 0.75, d.size * 1.55, d.size * 0.75);
    if (d.pos.y <= WATER_LEVEL + 0.01 &&
        Math.hypot((d.pos.x - HOLE_CX) / HOLE_RX, (d.pos.z - HOLE_CZ) / HOLE_RZ) < 1.05) {
      addRipple(d.pos.x, d.pos.z, 0.065, t);
      d.active = false; d.mesh.visible = false;
    } else if (d.pos.y < -2) {
      d.active = false; d.mesh.visible = false;
    }
  }
}

// ---------- paths ----------
function makeClosedPath(points) {
  const pts = points.map(p => new THREE.Vector3(p[0], 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
  curve.arcLengthDivisions = 1200;
  curve.updateArcLengths();
  return curve;
}
// Mother's loop: approaches from the west, drinks facing the water, then circles around it.
const motherPoints = [
  [-8.80, -2.60],  // start: approaching from the south-west
  [-9.40, -0.45],
  [-7.30,  0.10],
  [-4.45,  0.00],  // drinking spot (west bank, heading +X toward the water)
  [-3.95,  0.25],  // edge, begins curve around shore
  [-3.35,  2.85],
  [-0.80,  5.60],
  [ 3.60,  6.25],
  [ 7.60,  4.10],
  [ 8.80,  0.20],
  [ 7.40, -4.20],
  [ 3.20, -6.60],
  [-1.60, -6.90],
  [-6.20, -5.50]
];
const motherPath = makeClosedPath(motherPoints);
const motherLen = motherPath.getLength();
const motherN = Math.round(motherLen / 1.52);
const motherStride = motherLen / motherN;
// find arc-length fraction of the drinking point
function closestU(curve, x, z) {
  let best = 0, bestD = 1e9;
  for (let i = 0; i < 1200; i++) {
    const u = i / 1200;
    const p = curve.getPointAt(u);
    const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d < bestD) { bestD = d; best = u; }
  }
  return best;
}
const drinkU = closestU(motherPath, -4.45, 0.0);
const drinkK = Math.round(drinkU * motherN);
const motherDrinkS = drinkK * motherStride;
const drinkPos = motherPath.getPointAt(motherDrinkS / motherLen);
const drinkTan = motherPath.getTangentAt(motherDrinkS / motherLen);

// Calf path runs ~2.4m outside the mother's path so they never overlap.
const calfPoints = motherPoints.map((p) => {
  const dx = p[0] - HOLE_CX, dz = p[1] - HOLE_CZ;
  const d = Math.hypot(dx, dz) || 1;
  const gap = 2.45;
  return [p[0] + dx / d * gap, p[1] + dz / d * gap];
});
const calfPath = makeClosedPath(calfPoints);
const calfLen = calfPath.getLength();
const calfN = Math.round(calfLen / 0.98);
const calfStride = calfLen / calfN;
const calfDrinkS = drinkK * calfStride;  // matching phase progression

// movement schedules (smooth starts/stops, periodic at t=0/20)
const T_APPROACH_END = 4.0;
const T_DRINK_END = 8.2;
const T_DEPART_END = 13.6;
const motherAwayK = drinkK + Math.round((5.0 / motherStride));

function motherS(t) {
  const s0 = 0, sD = motherDrinkS, sA = motherAwayK * motherStride, sL = motherLen;
  if (t < T_APPROACH_END) return lerp(s0, sD, quintic(t / T_APPROACH_END));
  if (t < T_DRINK_END) return sD;
  if (t < T_DEPART_END) return lerp(sD, sA, quintic((t - T_DRINK_END) / (T_DEPART_END - T_DRINK_END)));
  return lerp(sA, sL, quintic((t - T_DEPART_END) / (T - T_DEPART_END)));
}
const T_CALF_APPROACH_END = 4.7;
const T_CALF_DRINK_END = 9.0;
const T_CALF_DEPART_END = 14.6;
const calfAwayK = drinkK + Math.round((5.0 / calfStride) + 1);

function calfS(t) {
  const s0 = 0, sD = calfDrinkS, sA = calfAwayK * calfStride, sL = calfLen;
  if (t < T_CALF_APPROACH_END) return lerp(s0, sD, quintic(t / T_CALF_APPROACH_END));
  if (t < T_CALF_DRINK_END) return sD;
  if (t < T_CALF_DEPART_END) return lerp(sD, sA, quintic((t - T_CALF_DRINK_END) / (T_CALF_DEPART_END - T_CALF_DRINK_END)));
  return lerp(sA, sL, quintic((t - T_CALF_DEPART_END) / (T - T_CALF_DEPART_END)));
}

// ---------- giraffe rig ----------
function taperedSegmentGeometry(r0, r1, len, radial, uvScale, v0, v1) {
  const verts = [], uvs = [], idx = [];
  // local +Y from 0 to len
  for (let j = 0; j <= 1; j++) {
    const y = j * len, r = j ? r1 : r0;
    for (let i = 0; i <= radial; i++) {
      const a = i / radial * TAU;
      verts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push(i / radial * TAU * r0 * uvScale, lerp(v0, v1, j));
    }
  }
  for (let i = 0; i < radial; i++) {
    const a = i, b = radial + 1 + i;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeTorsoGeometry(cfg, uvScale) {
  // rings along local x (forward +X); cross-section in y/z
  const rings = 18, capRings = 4, radial = 22;
  const totalRings = rings + 2 * capRings;
  const verts = [], uvs = [], idx = [];
  const L = cfg.torsoLen;
  const capDepth = Math.min(cfg.torsoDepth, cfg.torsoWidth) * 0.48;
  for (let j = 0; j <= totalRings; j++) {
    let f, x, scale, v;
    if (j < capRings) {
      const ang = (capRings - j) / capRings * PI * 0.5;
      f = 0; scale = Math.cos(ang);
      x = -L * 0.5 - capDepth * Math.sin(ang);
      v = -capDepth * ang * uvScale;
    } else if (j > capRings + rings) {
      const ang = (j - capRings - rings) / capRings * PI * 0.5;
      f = 1; scale = Math.cos(ang);
      x = L * 0.5 + capDepth * Math.sin(ang);
      v = (L + capDepth * ang) * uvScale;
    } else {
      f = (j - capRings) / rings; scale = 1;
      x = lerp(-L * 0.5, L * 0.5, f);
      v = f * L * uvScale;
    }
    // deep chest in front, tucked flank behind the middle, rounded rump
    const s = Math.sin(f * PI);
    const front = Math.exp(-Math.pow((f - 0.76) / 0.24, 2));
    const rear = Math.exp(-Math.pow((f - 0.10) / 0.20, 2));
    const dome = Math.pow(s, 0.35);
    const ry = cfg.torsoDepth * (0.32 + 0.47 * dome + 0.26 * front - 0.10 * Math.exp(-Math.pow((f - 0.34) / 0.14, 2))) * scale;
    const rz = cfg.torsoWidth * (0.30 + 0.54 * dome + 0.18 * front + 0.10 * rear) * scale;
    const cy = cfg.torsoCenterY + 0.08 * front - 0.08 * rear - 0.03 * (1 - s);
    // gentle withers near the shoulders, sloping down toward the croup
    const hump = 0.11 * cfg.torsoDepth * Math.exp(-Math.pow((f - 0.74) / 0.22, 2)) * scale;
    for (let i = 0; i <= radial; i++) {
      const a = i / radial * TAU;
      const ca = Math.cos(a), sa = Math.sin(a); // ca=1 top, sa=1 right
      const topBoost = ca > 0 ? hump * ca * ca : 0;
      const y = cy + ca * (ry + topBoost);
      const z = sa * rz * (ca < 0 ? 0.90 : 1.0);
      verts.push(x, y, z);
      uvs.push(a * (cfg.torsoWidth + cfg.torsoDepth) * uvScale * scale, v);
    }
  }
  const segs = radial + 1;
  for (let j = 0; j < totalRings; j++) for (let i = 0; i < radial; i++) {
    const a = j * segs + i, b = a + segs;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeHeadGeometry(cfg, uvScale) {
  // elongated head along +X from skull base to muzzle tip
  const rings = 10, radial = 16;
  const verts = [], uvs = [], idx = [];
  const L = cfg.headLen;
  for (let j = 0; j <= rings; j++) {
    const f = j / rings;
    const x = f * L;
    const taper = 1 - 0.52 * smooth(f);
    const ry = cfg.headH * 0.5 * taper * (1 + 0.12 * Math.sin(f * PI));
    const rz = cfg.headW * 0.5 * taper * (1 + 0.10 * Math.sin(f * PI));
    const cy = -0.035 * L * f;
    for (let i = 0; i <= radial; i++) {
      const a = i / radial * TAU;
      verts.push(x, cy + Math.cos(a) * ry, Math.sin(a) * rz);
      uvs.push(i / radial * cfg.headW * uvScale, f * L * uvScale);
    }
  }
  const segs = radial + 1;
  for (let j = 0; j < rings; j++) for (let i = 0; i < radial; i++) {
    const a = j * segs + i, b = a + segs;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeHoofGeometry(size) {
  // flat-bottomed wedge hoof: bottom y=0, top y=size.h
  const w = size.w, l = size.l, h = size.h;
  const verts = [
    -l * 0.48, 0, -w * 0.5,  -l * 0.48, 0, w * 0.5,
     l * 0.52, 0, -w * 0.43,  l * 0.52, 0, w * 0.43,
    -l * 0.34, h, -w * 0.36, -l * 0.34, h, w * 0.36,
     l * 0.24, h, -w * 0.32,  l * 0.24, h, w * 0.32
  ];
  const idx = [
    0,2,1, 1,2,3,          // bottom
    4,5,6, 5,7,6,          // top
    0,1,5, 0,5,4,          // back
    2,6,7, 2,7,3,          // front
    0,4,6, 0,6,2,          // left
    1,3,7, 1,7,5           // right
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

class Giraffe {
  constructor(cfg, path, strideD, phaseOffset, sideSign, coatTex, legTex) {
    this.cfg = cfg;
    this.path = path;
    this.pathLen = path.getLength();
    this.strideD = strideD;
    this.sideSign = sideSign;
    this.coatTex = coatTex;
    this.legTex = legTex;
    this.body = new THREE.Group();
    scene.add(this.body);
    const c = cfg;
    const uvScale = 1 / (coatTex.userData.cellSize ? coatTex.userData.cellSize * 8 : 1.8);

    const coatMat = new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.92, side: THREE.DoubleSide });
    const legMat = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.94, side: THREE.DoubleSide });

    // torso + upper shoulder / haunch masses
    const torso = new THREE.Mesh(makeTorsoGeometry(c, uvScale), coatMat);
    torso.castShadow = true; torso.receiveShadow = true;
    this.body.add(torso);

    // dynamic neck tube
    this.neckRings = 14;
    this.neckRadial = 14;
    const nv = (this.neckRings + 1) * (this.neckRadial + 1);
    const npos = new Float32Array(nv * 3), nuv = new Float32Array(nv * 2), nidx = [];
    const segsN = this.neckRadial + 1;
    for (let j = 0; j <= this.neckRings; j++) for (let i = 0; i <= this.neckRadial; i++) {
      const k = j * segsN + i;
      nuv[k * 2] = i / this.neckRadial * c.neckR0 * TAU * uvScale;
      nuv[k * 2 + 1] = (j / this.neckRings * c.neckLen) * uvScale;
    }
    for (let j = 0; j < this.neckRings; j++) for (let i = 0; i < this.neckRadial; i++) {
      const a = j * segsN + i, b = a + segsN;
      nidx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    this.neckGeo = new THREE.BufferGeometry();
    this.neckGeo.setAttribute('position', new THREE.BufferAttribute(npos, 3));
    this.neckGeo.setAttribute('uv', new THREE.BufferAttribute(nuv, 2));
    this.neckGeo.setIndex(nidx);
    const neckMesh = new THREE.Mesh(this.neckGeo, coatMat);
    neckMesh.castShadow = true; neckMesh.receiveShadow = true;
    this.body.add(neckMesh);

    // mane tufts along dorsal neck
    const maneMat = new THREE.MeshStandardMaterial({ color: c.maneColor, roughness: 1 });
    const tuftGeo = new THREE.ConeGeometry(c.maneSize, c.maneSize * 2.2, 5);
    this.mane = [];
    for (let i = 1; i < this.neckRings; i++) {
      const t = new THREE.Mesh(tuftGeo, maneMat);
      t.castShadow = true;
      this.body.add(t);
      this.mane.push({ mesh: t, frac: i / this.neckRings });
    }

    // head group
    this.head = new THREE.Group();
    this.body.add(this.head);
    const headMesh = new THREE.Mesh(makeHeadGeometry(c, uvScale), coatMat);
    headMesh.castShadow = true; headMesh.receiveShadow = true;
    this.head.add(headMesh);

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.85 });
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(c.headW * 0.30, 12, 8), darkMat);
    muzzle.scale.set(1.25, 0.82, 1.02);
    muzzle.position.set(c.headLen * 0.94, -c.headLen * 0.035, 0);
    this.head.add(muzzle);
    const nostrilGeo = new THREE.SphereGeometry(c.headW * 0.055, 7, 6);
    for (const s of [-1, 1]) {
      const n = new THREE.Mesh(nostrilGeo, darkMat);
      n.position.set(c.headLen * 1.02, -c.headLen * 0.03, s * c.headW * 0.16);
      this.head.add(n);
    }
    // lower jaw (animated slightly when drinking)
    this.jaw = new THREE.Group();
    this.jaw.position.set(c.headLen * 0.62, -c.headH * 0.34, 0);
    this.head.add(this.jaw);
    const jawMesh = new THREE.Mesh(new THREE.SphereGeometry(c.headW * 0.26, 10, 8), darkMat);
    jawMesh.scale.set(1.6, 0.55, 0.85);
    jawMesh.position.set(c.headLen * 0.20, 0, 0);
    this.jaw.add(jawMesh);

    // eyes + eyelids + lashes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120e0b, roughness: 0.18 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x9a6d3f, roughness: 0.9 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(c.eyeSize, 12, 10), eyeMat);
      eye.position.set(c.headLen * 0.28, c.headH * 0.14, s * c.headW * 0.46);
      this.head.add(eye);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(c.eyeSize * 1.25, 10, 8), lidMat);
      lid.scale.set(1.25, 0.72, 0.45);
      lid.position.set(c.headLen * 0.28, c.headH * 0.18, s * c.headW * 0.40);
      this.head.add(lid);
      for (let k = 0; k < 4; k++) {
        const lash = new THREE.Mesh(new THREE.ConeGeometry(c.eyeSize * 0.10, c.eyeSize * 0.75, 4), darkMat);
        lash.position.set(c.headLen * 0.28 - c.eyeSize * 0.6 + k * c.eyeSize * 0.36,
          c.headH * 0.14 + c.eyeSize * 0.95, s * c.headW * 0.48);
        lash.rotation.x = s * 0.35;
        this.head.add(lash);
      }
    }

    // ossicones
    const tuftMat = new THREE.MeshStandardMaterial({ color: c.tuftColor, roughness: 1 });
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(c.ossiconeR * 0.75, c.ossiconeR, c.ossiconeLen, 8), coatMat);
      horn.position.set(c.headLen * 0.16, c.headH * 0.46 + c.ossiconeLen * 0.5, s * c.headW * 0.27);
      horn.rotation.z = -0.12; horn.rotation.x = s * 0.10;
      horn.castShadow = true;
      this.head.add(horn);
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(c.ossiconeR * (c.isCalf ? 1.8 : 1.45), 9, 7), tuftMat);
      tuft.scale.set(0.9, 1.25, 0.9);
      tuft.position.set(c.headLen * 0.16 - c.ossiconeLen * 0.12, c.headH * 0.46 + c.ossiconeLen, s * c.headW * 0.27);
      this.head.add(tuft);
    }

    // ears
    this.ears = [];
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(c.headLen * 0.03, c.headH * 0.34, s * c.headW * 0.42);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(c.earLen * 0.42, 10, 8), coatMat);
      leaf.scale.set(0.55, 0.32, 1.5);
      leaf.position.set(-c.earLen * 0.20, 0, s * c.earLen * 0.55);
      ear.add(leaf);
      this.head.add(ear);
      this.ears.push({ group: ear, side: s });
    }

    // tail
    this.tail = [];
    const tailY = c.torsoCenterY + c.torsoDepth * 0.28;
    const tailX = -c.torsoLen * 0.48;
    const tailLen = c.tailLen;
    const tailR = c.tailR;
    for (let i = 0; i < 5; i++) {
      const geo = taperedSegmentGeometry(tailR * (1 - i * 0.13), tailR * (1 - (i + 1) * 0.13),
        tailLen / 5, 7, uvScale, 0, 0.2);
      geo.userData.baseLen = tailLen / 5;
      const seg = new THREE.Mesh(geo, coatMat);
      seg.castShadow = true;
      this.body.add(seg);
      this.tail.push(seg);
    }
    const tailTuft = new THREE.Mesh(new THREE.ConeGeometry(tailR * 1.7, tailLen * 0.38, 7), tuftMat);
    tailTuft.castShadow = true;
    this.body.add(tailTuft);
    this.tailTuft = tailTuft;

    // legs: create world-space meshes for each articulated segment
    this.legs = [];
    const legNames = [
      { id: 'LF', fore: true,  side: -1, p: 0.54 },
      { id: 'RF', fore: true,  side:  1, p: 0.36 },
      { id: 'LH', fore: false, side: -1, p: 0.00 },
      { id: 'RH', fore: false, side:  1, p: 0.18 }
    ];
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2b241d, roughness: 0.88 });
    const hoofGeo = makeHoofGeometry(c.hoof);
    for (const ld of legNames) {
      const segLens = ld.fore ? c.foreSegs : c.hindSegs;
      const radii = ld.fore ? c.foreRadii : c.hindRadii;
      const totalLeg = segLens[0] + segLens[1] + segLens[2];
      const parts = [];
      let cum = 0;
      for (let i = 0; i < 3; i++) {
        const v0 = cum / totalLeg, v1 = (cum + segLens[i]) / totalLeg;
        const geo = taperedSegmentGeometry(radii[i], radii[i + 1], segLens[i], 12, uvScale, v0, v1);
        geo.userData.baseLen = segLens[i];
        const mesh = new THREE.Mesh(geo, legMat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);
        parts.push(mesh);
        cum += segLens[i];
      }
      // knee / hock joint knob
      const knob = new THREE.Mesh(new THREE.SphereGeometry(radii[2] * 1.15, 10, 8), legMat);
      knob.castShadow = true;
      scene.add(knob);
      // pastern
      const pGeo = taperedSegmentGeometry(radii[3], radii[3] * 0.9, c.pastern, 9, uvScale, 0.94, 1.0);
      pGeo.userData.baseLen = c.pastern;
      const pastern = new THREE.Mesh(pGeo, legMat);
      pastern.castShadow = true;
      scene.add(pastern);
      // hoof
      const hoof = new THREE.Mesh(hoofGeo, hoofMat);
      hoof.castShadow = true; hoof.receiveShadow = true;
      scene.add(hoof);
      this.legs.push({ ...ld, segLens, radii, totalLeg, parts, knob, pastern, hoof });
    }
    this.tmp = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.yAxis = new THREE.Vector3(0, 1, 0);
    this.xAxis = new THREE.Vector3(1, 0, 0);
  }

  // solve 3-link IK with bend poles
  solveLeg(root, target, lens, pole1, pole2) {
    const P = [
      root.clone(),
      root.clone().addScaledVector(pole1, Math.min((lens[0] + lens[1] + lens[2] - root.distanceTo(target)) * 0.35, 0.35)).addScaledVector(pole2, 0.02),
      root.clone().addScaledVector(pole2, Math.min((lens[0] + lens[1] + lens[2] - root.distanceTo(target)) * 0.35, 0.35)).addScaledVector(pole1, 0.02),
      target.clone()
    ];
    // initial placement along segment lengths
    const dir = target.clone().sub(root).normalize();
    P[0].copy(root);
    P[1].copy(root).addScaledVector(dir, lens[0]).addScaledVector(pole1, 0.12);
    P[2].copy(root).addScaledVector(dir, lens[0] + lens[1]).addScaledVector(pole2, 0.12);
    P[3].copy(target);
    const d = root.distanceTo(target);
    const maxD = lens[0] + lens[1] + lens[2] - 0.004;
    const effTarget = d > maxD ? root.clone().addScaledVector(dir, maxD) : target.clone();
    const L = [lens[0], lens[1], lens[2]];
    for (let iter = 0; iter < 14; iter++) {
      // backward reach from target
      P[3].copy(effTarget);
      for (let i = 2; i >= 0; i--) {
        const v = P[i].clone().sub(P[i + 1]);
        if (v.lengthSq() < 1e-8) v.copy(dir).negate();
        P[i].copy(P[i + 1]).addScaledVector(v.normalize(), L[i]);
      }
      // enforce bend pole half-plane
      const axis = effTarget.clone().sub(root).normalize();
      for (const idx of [1, 2]) {
        const proj = root.clone().addScaledVector(axis, P[idx].clone().sub(root).dot(axis));
        const perp = P[idx].clone().sub(proj);
        const pole = idx === 1 ? pole1 : pole2;
        if (perp.dot(pole) < 0 && perp.lengthSq() > 1e-6) {
          P[idx].copy(proj).addScaledVector(perp, -1);
        }
      }
      // forward reach from root
      P[0].copy(root);
      for (let i = 1; i <= 3; i++) {
        const v = P[i].clone().sub(P[i - 1]);
        if (v.lengthSq() < 1e-8) v.copy(dir);
        P[i].copy(P[i - 1]).addScaledVector(v.normalize(), L[i - 1]);
      }
    }
    return P;
  }

  placeSegment(mesh, a, b) {
    mesh.position.copy(a);
    const dir = b.clone().sub(a);
    const len = dir.length();
    this.q.setFromUnitVectors(this.yAxis, dir.normalize());
    mesh.quaternion.copy(this.q);
    const base = mesh.geometry.userData.baseLen || 1;
    mesh.scale.set(1, len / base, 1);
  }

  stanceFoot(leg, k, splay, extraForward) {
    const s = mod((k - leg.p) * this.strideD, this.pathLen);
    const p = this.path.getPointAt(s / this.pathLen);
    const t = this.path.getTangentAt(s / this.pathLen);
    const right = new THREE.Vector3(-t.z, 0, t.x); // +Z = right when facing +X
    const c = this.cfg;
    const jointX = leg.fore ? c.shoulderX : c.hipX;
    const lead = c.footLead;
    const lat = leg.side * c.legHalfWidth + (leg.fore ? splay : splay * 0.25);
    const x = p.x + t.x * (jointX + lead + extraForward) + right.x * lat;
    const z = p.z + t.z * (jointX + lead + extraForward) + right.z * lat;
    return new THREE.Vector3(x, terrainHeight(x, z), z);
  }

  update(t, clock, s, splayAtK, drinkWeight, drinkYaw, stumble, mouthCallback) {
    const c = this.cfg;
    const p = this.path.getPointAt(mod(s, this.pathLen) / this.pathLen);
    const tan = this.path.getTangentAt(mod(s, this.pathLen) / this.pathLen);
    const yaw = Math.atan2(-tan.z, tan.x) + drinkWeight * drinkYaw;
    const brake = c.breath * Math.sin(clock * OMEGA * 5);

    // stumble body motion (calf only)
    let pitch = -0.02 * Math.sin(clock * OMEGA * 4) - (stumble ? stumble.pitch : 0);
    let roll = stumble ? stumble.roll : 0;
    const drop = (c.drinkDrop * drinkWeight) + (stumble ? stumble.drop : 0) + brake * 0.01;
    const bodyY = terrainHeight(p.x, p.z) - drop;

    this.body.position.set(p.x, bodyY, p.z);
    this.body.rotation.set(0, yaw, 0);
    this.body.rotateX(roll);
    this.body.rotateZ(pitch);
    this.body.updateMatrixWorld(true);

    // neck curve: constant arc length, interpolated pose + solved drinking angle
    const computeNeck = (delta) => {
      const pts = [];
      const N = this.neckRings;
      const ds = c.neckLen / N;
      let x = c.neckBaseX, y = c.neckBaseY - c.drinkDrop * drinkWeight, z = 0;
      const yawLocal = drinkYaw * drinkWeight;
      const ca = Math.cos(yawLocal), sa = Math.sin(yawLocal);
      pts.push(new THREE.Vector3(x, y, z));
      let theta = 0;
      for (let i = 0; i < N; i++) {
        const f = (i + 0.5) / N;
        const thUp = lerp(c.neckAngleUp0, c.neckAngleUp1, f);
        const thDn = lerp(c.neckAngleDown0, c.neckAngleDown1, f) + delta;
        theta = lerp(thUp, thDn, drinkWeight) + (stumble ? stumble.neckDip : 0) * (0.4 + f);
        // rotate horizontal direction by yawLocal in XZ plane
        pts.push(new THREE.Vector3(
          x + ca * Math.cos(theta) * ds,
          y + Math.sin(theta) * ds,
          z - sa * Math.cos(theta) * ds
        ));
        x = pts[pts.length - 1].x; y = pts[pts.length - 1].y; z = pts[pts.length - 1].z;
      }
      return { pts, theta };
    };
    // solve delta so the muzzle tip reaches the water surface during drinking
    let delta = 0;
    if (drinkWeight > 0.02) {
      let lo = -0.9, hi = 0.9;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) * 0.5;
        const r = computeNeck(mid);
        const end = r.pts[r.pts.length - 1];
        const muzzleY = bodyY + end.y + Math.sin(r.theta - 0.12) * c.headLen;
        if (muzzleY > WATER_LEVEL + 0.01) hi = mid; else lo = mid;
      }
      delta = (lo + hi) * 0.5 * drinkWeight;
    }
    const neck = computeNeck(delta);
    const pts = neck.pts;
    const posAttr = this.neckGeo.attributes.position;
    const segsN = this.neckRadial + 1;
    for (let j = 0; j <= this.neckRings; j++) {
      const f = j / this.neckRings;
      const p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(this.neckRings, j + 1)];
      const tang = p1.clone().sub(p0).normalize();
      const side = new THREE.Vector3(Math.cos(drinkYaw * drinkWeight), 0, -Math.sin(drinkYaw * drinkWeight));
      const binorm = new THREE.Vector3().crossVectors(tang, side).normalize();
      const r = lerp(c.neckR0, c.neckR1, smooth(f)) * (1 + 0.06 * Math.sin(f * PI));
      for (let i = 0; i <= this.neckRadial; i++) {
        const a = i / this.neckRadial * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const k = j * segsN + i;
        posAttr.setXYZ(k,
          pts[j].x + r * (ca * side.x + sa * binorm.x),
          pts[j].y + r * (ca * side.y + sa * binorm.y),
          pts[j].z + r * (ca * side.z + sa * binorm.z));
      }
      // mane tuft along dorsal side
      if (j > 0 && j < this.neckRings) {
        const m = this.mane[j - 1];
        const dorsal = new THREE.Vector3().crossVectors(side, tang).normalize();
        m.mesh.position.copy(pts[j]).addScaledVector(dorsal, r * 0.92 + c.maneSize * 0.8);
        this.q.setFromUnitVectors(this.yAxis, dorsal);
        m.mesh.quaternion.copy(this.q);
      }
    }
    posAttr.needsUpdate = true;
    this.neckGeo.computeVertexNormals();

    // head placement & orientation
    const headPos = pts[this.neckRings];
    const headTheta = neck.theta - 0.12 * drinkWeight + (stumble ? stumble.neckDip * 0.35 : 0);
    this.head.position.copy(headPos);
    const horizYaw = drinkYaw * drinkWeight;
    // rotate +X to head direction
    this.head.rotation.set(0, horizYaw, headTheta);
    const nod = drinkWeight * 0.10 * Math.sin(clock * OMEGA * 11);
    this.jaw.rotation.z = -(0.10 * drinkWeight + Math.max(0, nod));
    for (const e of this.ears) e.group.rotation.y = e.side * (0.12 + 0.10 * Math.sin(clock * OMEGA * 7 + e.side));

    // report mouth world position for ripples / drips
    const mouth = new THREE.Vector3(c.headLen * 1.00, -c.headLen * 0.035, 0);
    this.head.updateMatrixWorld(true);
    mouth.applyMatrix4(this.head.matrixWorld);
    if (mouthCallback) mouthCallback(mouth, drinkWeight);

    // tail swish
    const tailY = c.torsoCenterY + c.torsoDepth * 0.28;
    let tx = -c.torsoLen * 0.48, ty = tailY, tz = 0;
    const swish = Math.sin(clock * OMEGA * 7) * 0.14 + Math.sin(clock * OMEGA * 17) * 0.04;
    for (let i = 0; i < 5; i++) {
      const segLen = c.tailLen / 5;
      const a = new THREE.Vector3(tx, ty, tz);
      const f = i / 5;
      const b = new THREE.Vector3(tx - segLen * (0.22 + 0.28 * f), ty - segLen * 0.95, tz + swish * segLen * (0.6 + f));
      this.placeSegment(this.tail[i], a, b);
      tx = b.x; ty = b.y; tz = b.z;
    }
    const tEnd = new THREE.Vector3(tx, ty, tz);
    const tDir = new THREE.Vector3(-0.3, -1, swish).normalize();
    this.tailTuft.position.copy(tEnd).addScaledVector(tDir, c.tailLen * 0.19);
    this.q.setFromUnitVectors(this.yAxis, tDir.clone().negate());
    this.tailTuft.quaternion.copy(this.q);

    // legs
    const g = s / this.strideD;
    const duty = c.duty;
    const maxReach = this.legs[0].totalLeg;
    const backDir = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
    const fwdDir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const rightDir = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const bodyQuat = this.body.quaternion;
    for (const leg of this.legs) {
      const n = Math.floor(g + leg.p);
      const q = (g + leg.p) - n;
      const side = leg.side * this.sideSign;
      // discrete per-stride splay: stance hooves never slide during the transition
      const spA = splayAtK ? splayAtK(n) : 0;
      const spB = splayAtK ? splayAtK(n + 1) : 0;
      const A = this.stanceFoot(leg, n, spA, leg.fore ? spA : 0);
      const B = this.stanceFoot(leg, n + 1, spB, leg.fore ? spB : 0);
      let foot, lift = 0;
      if (q < duty) {
        foot = A;
      } else {
        const u = (q - duty) / (1 - duty);
        const e = smooth(u);
        foot = new THREE.Vector3(lerp(A.x, B.x, e), lerp(A.y, B.y, e), lerp(A.z, B.z, e));
        lift = Math.sin(PI * u) * c.stepLift;
        foot.y += lift;
      }
      // stumble: front-left leg buckles / catches
      if (stumble && leg.id === 'LF') {
        const u = stumble.u;
        if (u > 0.12 && u < 0.62) {
          const w = Math.sin(PI * (u - 0.12) / 0.50);
          foot.y += w * 0.22;
          foot.addScaledVector(fwdDir, w * 0.18);
          foot.addScaledVector(rightDir, -w * 0.1);
        }
      }
      const rootLocal = new THREE.Vector3(leg.fore ? c.shoulderX : c.hipX,
        leg.fore ? c.shoulderY : c.hipY, side * c.legHalfWidth);
      const root = rootLocal.applyMatrix4(this.body.matrixWorld);
      const nrm = terrainNormal(foot.x, foot.z, new THREE.Vector3());
      // fetlock sits above the hoof + pastern along the local ground normal
      const fetlock = foot.clone().addScaledVector(nrm, c.hoof.h + c.pastern);
      const pole1 = (leg.fore ? backDir : fwdDir).clone().addScaledVector(rightDir, side * 0.18).normalize();
      const pole2 = (leg.fore ? fwdDir : backDir).clone().addScaledVector(rightDir, side * 0.08).normalize();
      const P = this.solveLeg(root, fetlock, leg.segLens, pole1, pole2);
      for (let i = 0; i < 3; i++) {
        this.placeSegment(leg.parts[i], P[i], P[i + 1]);
      }
      leg.knob.position.copy(P[2]);
      this.placeSegment(leg.pastern, P[3], foot.clone().addScaledVector(nrm, c.hoof.h));
      leg.hoof.position.copy(foot);
      this.q.setFromUnitVectors(this.yAxis, nrm);
      leg.hoof.quaternion.copy(this.q);
      // rotate hoof to body heading about the ground normal
      const yawQ = new THREE.Quaternion().setFromAxisAngle(this.yAxis, yaw);
      leg.hoof.quaternion.multiply(yawQ);

      // hoof touchdown ripple
      if (q >= duty && (q - duty) / (1 - duty) < 0.06 && t - leg.lastTouch > 0.4) {
        leg.lastTouch = t;
        if (holeDist(foot.x, foot.z) < 1.05 && foot.y < WATER_LEVEL + 0.08) {
          addRipple(foot.x, foot.z, 0.055, clock);
        }
      }
    }
  }
}

// ---------- coat configurations ----------
function makeCoat(cfg) {
  const bodyTex = makeVoronoiTexture({
    seed: cfg.seed, size: 512, cellsX: 8, cellsY: 8,
    patch: cfg.patch, line: cfg.line, pale: cfg.line, lineWidth: cfg.lineWidth
  });
  bodyTex.userData.cellSize = cfg.cellSize;
  const legTex = makeVoronoiTexture({
    seed: cfg.seed + 71, size: 512, cellsX: 9, cellsY: 11,
    patch: cfg.patch, line: cfg.line, pale: cfg.legPale, lineWidth: cfg.lineWidth * 0.85,
    legFade: true
  });
  legTex.userData.cellSize = cfg.cellSize * 0.72;
  return [bodyTex, legTex];
}

const adultCfg = {
  isCalf: false, seed: 4211,
  patch: [0.49, 0.28, 0.13], line: [0.91, 0.84, 0.68], legPale: [0.87, 0.81, 0.67],
  lineWidth: 3.4, cellSize: 0.34,
  maneColor: 0x4a2c16, tuftColor: 0x2e1c10, maneSize: 0.065,
  torsoLen: 2.05, torsoDepth: 1.02, torsoWidth: 0.78,
  torsoCenterY: 2.52, baseHeight: 2.52,
  shoulderX: 0.72, shoulderY: 2.14, hipX: -0.68, hipY: 2.48,
  shoulderMassY: 2.42,
  legHalfWidth: 0.34, footLead: 0.36, stepLift: 0.27, duty: 0.72,
  foreSegs: [0.52, 0.62, 0.92], hindSegs: [0.68, 0.78, 0.94],
  foreRadii: [0.185, 0.135, 0.095, 0.068], hindRadii: [0.215, 0.145, 0.100, 0.070],
  pastern: 0.13, hoof: { w: 0.19, l: 0.21, h: 0.14 },
  neckBaseX: 0.78, neckBaseY: 3.06, neckLen: 2.22,
  neckR0: 0.28, neckR1: 0.175,
  neckAngleUp0: 0.94, neckAngleUp1: 0.82,
  neckAngleDown0: -0.86, neckAngleDown1: -1.32,
  drinkDrop: 0.46, drinkYaw: 0, breath: 0.02,
  headLen: 0.66, headW: 0.29, headH: 0.28, eyeSize: 0.058,
  ossiconeLen: 0.22, ossiconeR: 0.045, earLen: 0.30,
  tailLen: 1.05, tailR: 0.055
};

const calfCfg = {
  isCalf: true, seed: 8842,
  patch: [0.60, 0.36, 0.18], line: [0.94, 0.88, 0.75], legPale: [0.91, 0.86, 0.74],
  lineWidth: 2.9, cellSize: 0.22,
  maneColor: 0x6b4424, tuftColor: 0x3b2414, maneSize: 0.045,
  torsoLen: 1.24, torsoDepth: 0.70, torsoWidth: 0.55,
  torsoCenterY: 1.44, baseHeight: 1.44,
  shoulderX: 0.45, shoulderY: 1.16, hipX: -0.42, hipY: 1.36,
  legHalfWidth: 0.21, footLead: 0.24, stepLift: 0.17, duty: 0.72,
  foreSegs: [0.30, 0.34, 0.46], hindSegs: [0.38, 0.44, 0.51],
  foreRadii: [0.115, 0.085, 0.060, 0.043], hindRadii: [0.135, 0.092, 0.064, 0.045],
  pastern: 0.085, hoof: { w: 0.115, l: 0.13, h: 0.085 },
  neckBaseX: 0.48, neckBaseY: 1.76, neckLen: 1.02,
  neckR0: 0.185, neckR1: 0.125,
  neckAngleUp0: 0.86, neckAngleUp1: 0.74,
  neckAngleDown0: -0.80, neckAngleDown1: -1.25,
  drinkDrop: 0.16, drinkYaw: 0, breath: 0.012,
  headLen: 0.50, headW: 0.24, headH: 0.24, eyeSize: 0.052,
  ossiconeLen: 0.10, ossiconeR: 0.038, earLen: 0.24,
  tailLen: 0.68, tailR: 0.038
};

const [adultBodyTex, adultLegTex] = makeCoat(adultCfg);
const [calfBodyTex, calfLegTex] = makeCoat(calfCfg);

// drinking yaw: angle body neck toward the waterhole center at the drinking spot
const drinkYaw = -Math.atan2(-drinkPos.z, -drinkPos.x) - Math.atan2(-drinkTan.z, drinkTan.x);
adultCfg.drinkYaw = drinkYaw;
// normalize to [-PI,PI]
adultCfg.drinkYaw = Math.atan2(Math.sin(drinkYaw), Math.cos(drinkYaw));
adultCfg.drinkYaw = clamp(adultCfg.drinkYaw, -0.55, 0.55);

const mother = new Giraffe(adultCfg, motherPath, motherStride, 0, 1, adultBodyTex, adultLegTex);
const calf = new Giraffe(calfCfg, calfPath, calfStride, 0, 1, calfBodyTex, calfLegTex);
for (const g of [mother, calf]) for (const leg of g.legs) leg.lastTouch = -10;
window.__debug = { mother, calf, ripples, drops, terrainHeight, motherLen, motherN, motherStride, drinkU, drinkK, motherDrinkS, calfLen, calfN, calfStride, calfDrinkS, drinkPos: drinkPos.toArray(), drinkYaw, getTime: () => mod((performance.now() - clockStart) * 0.001, T) };

// ---------- animation timing ----------
function drinkWeight(t, start, end, ramp) {
  return smooth((t - start) / ramp) * (1 - smooth((t - (end - ramp)) / ramp));
}
function stumbleState(t) {
  const t0 = 10.75, dur = 1.85;
  if (t < t0 || t > t0 + dur) return null;
  const u = (t - t0) / dur;
  let pitch = 0, roll = 0, drop = 0, neckDip = 0;
  if (u < 0.48) {
    const w = Math.sin(PI * u / 0.48);
    pitch = 0.30 * w;          // nose dips down
    roll = 0.32 * w;           // tip to one side
    drop = 0.24 * w;           // knees buckle
    neckDip = -0.45 * w;
  } else {
    const v = (u - 0.48) / 0.52;
    const rec = Math.exp(-3.6 * v);
    pitch = -0.12 * rec * Math.cos(PI * v * 1.2);
    roll = -0.13 * rec * Math.cos(PI * v * 1.4);
    drop = 0.06 * rec;
    neckDip = 0.25 * rec;      // head tosses up on recovery
  }
  return { u, pitch, roll, drop, neckDip };
}

// ---------- orbit controls ----------
const target = new THREE.Vector3(-1.4, 1.5, 0.0);
let camTheta = 0.36, camPhi = 1.16, camDist = 14.8;
let goalTheta = camTheta, goalPhi = camPhi, goalDist = camDist;
let dragging = false, lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  goalTheta -= dx * 0.006;
  goalPhi = clamp(goalPhi - dy * 0.005, 0.22, 1.48);
});
renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  goalDist = clamp(goalDist * (1 + e.deltaY * 0.001), 6.0, 46.0);
}, { passive: false });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
function updateCamera() {
  camTheta += (goalTheta - camTheta) * 0.12;
  camPhi += (goalPhi - camPhi) * 0.12;
  camDist += (goalDist - camDist) * 0.12;
  const x = target.x + camDist * Math.sin(camPhi) * Math.sin(camTheta);
  const y = target.y + camDist * Math.cos(camPhi);
  const z = target.z + camDist * Math.sin(camPhi) * Math.cos(camTheta);
  camera.position.set(x, Math.max(y, terrainHeight(x, z) + 0.8), z);
  camera.lookAt(target);
}

// ---------- main loop ----------
const clockStart = performance.now();
let prevClock = 0;
let lastMouthRipple = -10, lastDrip = -10;
let prevPhase = 0;
let clockOverride = null;

function renderFrame(clock, dt) {
  const t = mod(clock, T);
  window.__debug.lastT = t;
  timeUniform.value = clock;
  if (t < prevPhase) { lastMouthRipple = -10; lastDrip = -10; }
  prevPhase = t;

  const mS = motherS(t);
  const cS = calfS(t);
  window.__debug.lastS = mS;
  window.__debug.lastCS = cS;
  const mDrink = drinkWeight(t, T_APPROACH_END, T_DRINK_END, 0.75);
  const mSplayAtK = (k) => 0.28 * smooth(1 - Math.abs(k - drinkK) / 2.2);
  const st = stumbleState(t);

  let mouthPos = null, mouthWeight = 0;
  mother.update(t, clock, mS, mSplayAtK, mDrink, adultCfg.drinkYaw, null, (m, w) => {
    mouthPos = m; mouthWeight = w;
  });
  calf.update(t, clock, cS, null, 0, 0, st, null);

  // ripples from mother's mouth while drinking
  if (mouthPos && mouthWeight > 0.75 && clock - lastMouthRipple > 0.30) {
    lastMouthRipple = clock;
    addRipple(mouthPos.x, mouthPos.z, 0.085, clock);
  }
  // drips from the mouth while lifting the head
  if (mouthPos && t > T_DRINK_END - 0.15 && t < T_DRINK_END + 1.55 && clock - lastDrip > 0.10) {
    lastDrip = clock;
    const w = 0.9 + (Math.random() - 0.5) * 0.3;
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.35,
      -0.15 - Math.random() * 0.25,
      (Math.random() - 0.5) * 0.25
    );
    spawnDrop(mouthPos.clone().add(new THREE.Vector3(0, -0.04, 0)), vel, 0.038 * w);
  }

  updateDrops(dt, clock);
  updateWater(clock);
  updateCamera();
  renderer.render(scene, camera);
}

window.__debug.setCam = (th, ph, dist) => { goalTheta = th; goalPhi = ph; goalDist = dist; camTheta = th; camPhi = ph; camDist = dist; };
window.__debug.setTarget = (x, y, z) => { target.set(x, y, z); };
window.__debug.stepFrame = (t, dt) => renderFrame(t, dt);
window.__debug.renderAt = (targetT) => {
  clockOverride = targetT;
  ripples.length = 0;
  for (const d of drops) { d.active = false; d.mesh.visible = false; }
  lastMouthRipple = -10; lastDrip = -10; prevPhase = -1;
  const step = 1 / 60;
  for (let tt = Math.max(0, targetT - 2.6); tt <= targetT; tt += step) {
    renderFrame(tt, step);
  }
  renderFrame(targetT, step);
};

function animate(now) {
  requestAnimationFrame(animate);
  const clock = clockOverride !== null ? clockOverride : (now - clockStart) * 0.001;
  const dt = Math.min(Math.max(clock - prevClock, 0), 0.05);
  prevClock = clock;
  renderFrame(clock, dt);
}
requestAnimationFrame(animate);
})();
