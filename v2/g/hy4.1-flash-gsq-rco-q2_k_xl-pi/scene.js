(function () {
'use strict';

// ============================================================================
// Constants and deterministic randomness
// ============================================================================
const LOOP = 20.0;
const WATER_Y = -0.16;
const PI = Math.PI;
const TAU = PI * 2;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function linColor(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function angleLerp(a, b, t) {
  let d = ((b - a + PI) % TAU + TAU) % TAU - PI;
  return a + d * t;
}
function hermite(p0, p1, m0, m1, t) {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 +
         (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
}

// ============================================================================
// Terrain
// ============================================================================
function groundHeight(x, z) {
  const rr = Math.sqrt(x * x + z * z * 0.92);
  let h = 0.30
    + 0.16 * Math.sin(0.26 * x + 0.7) * Math.cos(0.22 * z - 0.4)
    + 0.09 * Math.sin(0.55 * x - 0.42 * z)
    + 0.05 * Math.cos(0.85 * x + 0.65 * z);
  h += -0.92 * Math.exp(-Math.pow(rr / 2.75, 2.3))
     + 0.16 * Math.exp(-Math.pow((rr - 3.7) / 0.85, 2));
  // gentle hills further away
  const far = Math.max(0, rr - 9);
  h += 0.07 * far * Math.sin(0.18 * x + 0.5) * Math.cos(0.15 * z);
  return h;
}
function groundNormal(x, z) {
  const e = 0.09;
  const hx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const hz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return new THREE.Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
}

// ============================================================================
// Renderer, scene, camera, lights, sky
// ============================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9cfb8, 22, 78);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 220);

const SUN_DIR = new THREE.Vector3(-0.52, 0.72, 0.46).normalize();
const sun = new THREE.DirectionalLight(0xfff0d0, 1.9);
sun.position.copy(SUN_DIR).multiplyScalar(28);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 4;
sun.shadow.camera.far = 70;
sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcd8ea, 0x8a7448, 0.72));
const fill = new THREE.DirectionalLight(0xa8c4d8, 0.45);
fill.position.set(10, 8, -12);
scene.add(fill);

// Procedural sky dome
const skyGeo = new THREE.SphereGeometry(130, 32, 20);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: SUN_DIR } },
  vertexShader: `
    varying vec3 vDir;
    void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: `
    varying vec3 vDir; uniform vec3 sunDir;
    void main(){
      float h = clamp(vDir.y, -0.15, 1.0);
      vec3 horizon = vec3(0.86, 0.81, 0.69);
      vec3 zenith  = vec3(0.34, 0.58, 0.79);
      vec3 c = mix(horizon, zenith, pow(clamp(h,0.0,1.0), 0.58));
      float sunDot = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
      c += vec3(1.0, 0.82, 0.52) * pow(sunDot, 16.0) * 0.28;
      c += vec3(1.0, 0.9, 0.7) * pow(sunDot, 320.0) * 0.9;
      gl_FragColor = vec4(c, 1.0);
    }
  `
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

// ============================================================================
// Procedural reticulated giraffe coat texture (tileable Voronoi)
// ============================================================================
function makeCoatTexture(seed, darkA, darkB, cream, cells, lineW) {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(S, S);
  const data = img.data;
  const rand = mulberry32(seed);
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  const shade = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) {
    px[i] = 0.18 + 0.64 * rand();
    py[i] = 0.18 + 0.64 * rand();
    shade[i] = rand();
  }
  const cA = new THREE.Color(darkA), cB = new THREE.Color(darkB), cC = new THREE.Color(cream);
  for (let y = 0; y < S; y++) {
    const gy = (y / S) * cells;
    const cy = Math.floor(gy);
    for (let x = 0; x < S; x++) {
      const gx = (x / S) * cells;
      const cx = Math.floor(gx);
      let d1 = 1e9, d2 = 1e9, id1 = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const ny = ((cy + oy) % cells + cells) % cells;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = ((cx + ox) % cells + cells) % cells;
          const sx = cx + ox + px[ny * cells + nx];
          const sy = cy + oy + py[ny * cells + nx];
          const d = (sx - gx) * (sx - gx) + (sy - gy) * (sy - gy);
          if (d < d1) { d2 = d1; d1 = d; id1 = ny * cells + nx; }
          else if (d < d2) { d2 = d; }
        }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      // organic wobble along the cream seams
      const wobble = 0.018 * Math.sin(gx * 9.7 + gy * 6.3) + 0.011 * Math.sin(gx * 17.1 - gy * 14.2);
      const e = edge + wobble;
      const patch = smoothstep((e - (lineW - 0.025)) / 0.06);
      const grain = 0.035 * Math.sin(x * 0.63 + y * 0.41) + 0.025 * Math.sin(x * 1.7 - y * 1.3);
      const sh = shade[id1];
      const r = lerp(cC.r, lerp(cA.r, cB.r, sh) + grain, patch);
      const g = lerp(cC.g, lerp(cA.g, cB.g, sh) + grain, patch);
      const b = lerp(cC.b, lerp(cA.b, cB.b, sh) + grain * 0.8, patch);
      const idx = (y * S + x) * 4;
      data[idx] = clamp(r, 0, 1) * 255;
      data[idx + 1] = clamp(g, 0, 1) * 255;
      data[idx + 2] = clamp(b, 0, 1) * 255;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}
const adultCoat = makeCoatTexture(4127, '#5d341b', '#84502b', '#e9d6b2', 7, 0.075);
const calfCoat  = makeCoatTexture(9317, '#7a4a22', '#9e6331', '#e8d2a8', 8, 0.085);
function texView(base, ru, rv, ou, ov) {
  const t = base.clone();
  t.repeat.set(ru, rv); t.offset.set(ou || 0, ov || 0);
  t.needsUpdate = true;
  return t;
}

// ============================================================================
// Geometry helpers
// ============================================================================
function crInterp(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function sampleProfile(profile, t) {
  const n = profile.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const a = profile[Math.max(0, i - 1)], b = profile[i], c = profile[i + 1], d = profile[Math.min(n, i + 2)];
  return {
    z: crInterp(a.z, b.z, c.z, d.z, u),
    cy: crInterp(a.cy, b.cy, c.cy, d.cy, u),
    rx: Math.max(0.01, crInterp(a.rx, b.rx, c.rx, d.rx, u)),
    ry: Math.max(0.01, crInterp(a.ry, b.ry, c.ry, d.ry, u))
  };
}
function makeLoft(profile, rings, radial, mat, capStart, capEnd) {
  const pos = [], uv = [], idx = [];
  const addRing = (s, v, pinch) => {
    const p = pinch || 0;
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * TAU;
      pos.push(s.rx * Math.cos(th), s.cy + s.ry * Math.sin(th), s.z);
      uv.push(lerp(j / radial, 0.5, p), v);
    }
  };
  let totalRings = rings;
  if (capStart) totalRings += 3;
  if (capEnd) totalRings += 3;
  if (capStart) {
    const s = sampleProfile(profile, 0);
    const ext = Math.max(s.rx, s.ry) * 0.55;
    for (let k = 3; k >= 1; k--) {
      const t = k / 3, sc = Math.sqrt(Math.max(0, 1 - t * t));
      addRing({ rx: s.rx * sc, ry: s.ry * sc, cy: s.cy, z: s.z - t * ext }, -t * 0.05, t * t);
    }
  }
  for (let i = 0; i < rings; i++) addRing(sampleProfile(profile, i / (rings - 1)), i / (rings - 1), 0);
  if (capEnd) {
    const s = sampleProfile(profile, 1);
    const ext = Math.max(s.rx, s.ry) * 0.55;
    for (let k = 1; k <= 3; k++) {
      const t = k / 3, sc = Math.sqrt(Math.max(0, 1 - t * t));
      addRing({ rx: s.rx * sc, ry: s.ry * sc, cy: s.cy, z: s.z + t * ext }, 1 + t * 0.05, t * t);
    }
  }
  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      const a = i * radial + j, b = i * radial + j2;
      const c = (i + 1) * radial + j2, d = (i + 1) * radial + j;
      idx.push(a, d, b, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

const NECK_RINGS = 20, NECK_RAD = 12;
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
function setSegment(mesh, a, b) {
  _v1.subVectors(b, a);
  const len = _v1.length();
  if (len < 1e-5) return;
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  _q.setFromUnitVectors(UP, _v1.multiplyScalar(1 / len));
  mesh.quaternion.copy(_q);
  mesh.scale.set(1, len, 1);
}

function makeSegmentMesh(rBot, rTop, mat, radial, openEnded) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, 1, radial || 10, 1, !!openEnded);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ============================================================================
// Terrain mesh + water + ripples
// ============================================================================
function buildTerrain() {
  const N = 128, SIZE = 92;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N, N);
  geo.rotateX(-PI / 2);
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const cGrass = new THREE.Color(0x8b8c4b), cDry = new THREE.Color(0xb0a163);
  const cMud = new THREE.Color(0x6b563b), cBank = new THREE.Color(0x8c7650);
  const cHill = new THREE.Color(0x9c9a68);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const h = groundHeight(x, z);
    p.setY(i, h);
    const rr = Math.hypot(x, z * 0.96);
    const n = 0.5 + 0.5 * Math.sin(x * 1.3 + z * 0.9) * Math.cos(x * 0.7 - z * 1.1);
    tmp.copy(cGrass).lerp(cDry, 0.35 + 0.45 * n);
    if (rr > 12) tmp.lerp(cHill, clamp((rr - 12) / 16, 0, 0.65));
    if (h < WATER_Y + 0.22) tmp.lerp(cMud, smoothstep((WATER_Y + 0.22 - h) / 0.45));
    else if (h < WATER_Y + 0.55) tmp.lerp(cBank, 0.5 * smoothstep((WATER_Y + 0.55 - h) / 0.35));
    tmp.convertSRGBToLinear();
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
buildTerrain();

const MAX_RIPPLES = 16;
const ripples = [];
const rippleUniform = [];
for (let i = 0; i < MAX_RIPPLES; i++) rippleUniform.push(new THREE.Vector4(0, 0, 99, 0));

const waterMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: {
    uRipples: { value: rippleUniform },
    uTime: { value: 0 },
    uSun: { value: SUN_DIR },
    uEye: { value: new THREE.Vector3() }
  },
  vertexShader: `
    uniform vec4 uRipples[${MAX_RIPPLES}];
    uniform float uTime;
    varying vec3 vWorld;
    varying vec3 vNorm;
    float waveHeight(vec2 p){
      float h = 0.006*sin(p.x*3.1 + uTime*1.1)*cos(p.y*2.7 - uTime*0.9);
      h += 0.004*sin((p.x+p.y)*5.2 + uTime*1.7);
      for(int i=0;i<${MAX_RIPPLES};i++){
        vec4 r = uRipples[i];
        float age = r.z;
        if(age > 8.0) continue;
        float d = length(p - r.xy);
        float front = age * 0.95;
        float env = exp(-pow((d - front)/0.32, 2.0)) * exp(-age*0.75) * r.w;
        h += env * sin(14.0*(d - front));
      }
      return h;
    }
    void main(){
      vec3 pos = position;
      vec2 p = vec2(position.x, position.z);
      float h = waveHeight(p);
      pos.y += h;
      float e = 0.035;
      float hx = waveHeight(p + vec2(e,0.0)) - waveHeight(p - vec2(e,0.0));
      float hz = waveHeight(p + vec2(0.0,e)) - waveHeight(p - vec2(0.0,e));
      vNorm = normalize(vec3(-hx/(2.0*e), 1.0, -hz/(2.0*e)));
      vec4 wp = modelMatrix * vec4(pos,1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uSun; uniform vec3 uEye;
    varying vec3 vWorld; varying vec3 vNorm;
    void main(){
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uEye - vWorld);
      float fres = pow(1.0 - max(dot(N,V),0.0), 3.2);
      vec3 deep = vec3(0.16, 0.19, 0.13);
      vec3 sky  = vec3(0.62, 0.74, 0.82);
      vec3 c = mix(deep, sky, 0.18 + 0.75*fres);
      vec3 H = normalize(uSun + V);
      float spec = pow(max(dot(N,H),0.0), 110.0);
      c += vec3(1.0,0.93,0.78) * spec * 0.85;
      float slope = length(N.xz);
      c += vec3(0.5,0.48,0.4) * smoothstep(0.12,0.4,slope) * 0.25;
      gl_FragColor = vec4(c, 0.74 + 0.18*fres);
    }
  `
});
function buildWater() {
  const RINGS = 26, SEG = 72;
  const pos = [], idx = [];
  for (let r = 0; r <= RINGS; r++) {
    const frac = r / RINGS;
    for (let j = 0; j < SEG; j++) {
      const th = (j / SEG) * TAU;
      // find shoreline radius along angle via bisection
      let lo = 0, hi = 4.2;
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) * 0.5;
        if (groundHeight(Math.cos(th) * mid, Math.sin(th) * mid) < WATER_Y) lo = mid; else hi = mid;
      }
      const rad = lo * frac;
      pos.push(Math.cos(th) * rad, WATER_Y, Math.sin(th) * rad);
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let j = 0; j < SEG; j++) {
      const j2 = (j + 1) % SEG;
      const a = r * SEG + j, b = r * SEG + j2;
      const c = (r + 1) * SEG + j2, d = (r + 1) * SEG + j;
      idx.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, waterMat);
  mesh.renderOrder = 2;
  scene.add(mesh);
}
buildWater();

function addRipple(x, z, amp, birthT) {
  // only inside pond
  if (groundHeight(x, z) > WATER_Y + 0.02) return;
  ripples.push({ x, z, t: birthT === undefined ? simTime : birthT, amp: amp || 0.025 });
  if (ripples.length > MAX_RIPPLES) ripples.shift();
}
function updateRipples(t) {
  while (ripples.length && t - ripples[0].t > 6) ripples.shift();
  for (let i = 0; i < MAX_RIPPLES; i++) {
    const r = ripples[i];
    if (r) rippleUniform[i].set(r.x, r.z, t - r.t, r.amp);
    else rippleUniform[i].set(0, 0, 99, 0);
  }
}

// ============================================================================
// Droplets
// ============================================================================
const dropGeo = new THREE.SphereGeometry(1, 8, 6);
const dropMat = new THREE.MeshPhysicalMaterial({
  color: 0xd8e8ef, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.78,
  clearcoat: 1.0
});
const droplets = [];
for (let i = 0; i < 28; i++) {
  const m = new THREE.Mesh(dropGeo, dropMat);
  m.visible = false;
  scene.add(m);
  droplets.push({ mesh: m, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.03 });
}
function spawnDrip(pos, vel) {
  for (let i = 0; i < droplets.length; i++) {
    const d = droplets[i];
    if (!d.active) {
      d.active = true; d.x = pos.x; d.y = pos.y; d.z = pos.z;
      d.vx = vel.x; d.vy = vel.y; d.vz = vel.z;
      d.size = 0.04 + 0.025 * Math.random();
      d.mesh.position.set(d.x, d.y, d.z);
      d.mesh.scale.set(d.size, d.size * 1.5, d.size);
      d.mesh.visible = true;
      return;
    }
  }
}
function updateDroplets(dt) {
  for (let i = 0; i < droplets.length; i++) {
    const d = droplets[i];
    if (!d.active) continue;
    d.vy -= 9.81 * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    const surface = Math.max(WATER_Y, groundHeight(d.x, d.z));
    if (d.y <= surface) {
      d.active = false; d.mesh.visible = false;
      if (surface === WATER_Y) addRipple(d.x, d.z, 0.018);
    } else {
      d.mesh.position.set(d.x, d.y, d.z);
      d.mesh.scale.set(d.size, d.size * 1.5, d.size);
    }
  }
}

// ============================================================================
// Environment: grass, rocks, acacia trees
// ============================================================================
const envRand = mulberry32(7731);
function buildGrass() {
  // a tuft of 4 tapered blades
  const verts = [], idx = [], cols = [];
  for (let b = 0; b < 4; b++) {
    const ang = (b / 4) * TAU + 0.3;
    const w = 0.022, h = 0.34 + 0.06 * (b % 2);
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const px = -dz * w, pz = dx * w;
    const base = verts.length / 3;
    verts.push(-px, 0, -pz, px, 0, pz, dx * 0.10, h, dz * 0.10);
    cols.push(0.16, 0.19, 0.05, 0.16, 0.19, 0.05, 0.38, 0.34, 0.10);
    idx.push(base, base + 1, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  const COUNT = 1800;
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let k = 0; k < COUNT * 3 && n < COUNT; k++) {
    const x = (envRand() - 0.5) * 34, z = (envRand() - 0.5) * 34;
    const h = groundHeight(x, z);
    if (h < WATER_Y + 0.14) continue;
    dummy.position.set(x, h - 0.01, z);
    dummy.rotation.y = envRand() * TAU;
    const s = 0.65 + envRand() * 1.15;
    dummy.scale.set(s, s * (0.7 + envRand() * 0.6), s);
    dummy.updateMatrix();
    inst.setMatrixAt(n++, dummy.matrix);
  }
  inst.count = n;
  inst.castShadow = false; inst.receiveShadow = true;
  scene.add(inst);
}
buildGrass();

function buildRocks() {
  const mat = new THREE.MeshStandardMaterial({ color: linColor(0x5d5347), roughness: 0.95 });
  for (let i = 0; i < 28; i++) {
    let x, z, tries = 0;
    do {
      x = (envRand() - 0.5) * 24; z = (envRand() - 0.5) * 24;
      tries++;
    } while ((groundHeight(x, z) < WATER_Y + 0.05 || pathClearance(x, z) < 1.7) && tries < 80);
    const geo = new THREE.IcosahedronGeometry(0.25 + envRand() * 0.32, 1);
    const p = geo.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const f = 0.8 + 0.35 * envRand();
      p.setXYZ(j, p.getX(j) * f, p.getY(j) * f * 0.65, p.getZ(j) * f);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, groundHeight(x, z) + 0.06, z);
    m.rotation.y = envRand() * TAU;
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
}
const barkMat = new THREE.MeshStandardMaterial({ color: linColor(0x5d4b39), roughness: 1 });
const leafMat = new THREE.MeshStandardMaterial({ color: linColor(0x5b7038), roughness: 0.9, side: THREE.DoubleSide });
function buildAcacia(x, z, scale) {
  const r = mulberry32(Math.floor((x + 30) * 131 + (z + 30) * 977));
  const group = new THREE.Group();
  const y0 = groundHeight(x, z);
  group.position.set(x, y0, z);
  const trunkH = 2.8 * scale;
  const trunk = makeSegmentMesh(0.28 * scale, 0.16 * scale, barkMat, 8);
  trunk.position.set(0, trunkH * 0.5, 0); trunk.scale.y = trunkH;
  group.add(trunk);
  const canopyCenters = [];
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * TAU + r() * 0.5;
    const len = (1.4 + r() * 0.9) * scale;
    const start = new THREE.Vector3(0, trunkH * (0.72 + r() * 0.25), 0);
    const end = new THREE.Vector3(Math.cos(ang) * len, trunkH + (0.3 + r() * 0.7) * scale, Math.sin(ang) * len);
    const br = makeSegmentMesh(0.12 * scale, 0.05 * scale, barkMat, 6);
    setSegment(br, start, end);
    group.add(br);
    canopyCenters.push(end);
  }
  canopyCenters.push(new THREE.Vector3(0, trunkH + 0.75 * scale, 0));
  for (const c of canopyCenters) {
    for (let k = 0; k < 5; k++) {
      const ox = (r() - 0.5) * 2.0 * scale, oz = (r() - 0.5) * 2.0 * scale;
      const geo = new THREE.SphereGeometry((0.65 + r() * 0.5) * scale, 8, 6);
      const p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) * 0.28);
      geo.computeVertexNormals();
      const leaf = new THREE.Mesh(geo, leafMat);
      leaf.position.set(c.x + ox, c.y + (r() - 0.5) * 0.25 * scale, c.z + oz);
      leaf.castShadow = true; leaf.receiveShadow = true;
      group.add(leaf);
    }
  }
  scene.add(group);
}
buildAcacia(-11.5, 9.5, 1.15);
buildAcacia(10.5, -9.5, 0.95);
buildAcacia(13.5, 8.0, 1.25);
buildAcacia(-13.0, -10.5, 1.0);

// ============================================================================
// Giraffe specifications (adult vs calf: distinct proportions)
// ============================================================================
const ADULT = {
  name: 'adult', coat: adultCoat,
  bodyLen: 2.45, bodyY: 2.40,
  torso: [
    { z: -1.22, cy: -0.10, rx: 0.42, ry: 0.47 },
    { z: -0.80, cy: 0.02, rx: 0.55, ry: 0.60 },
    { z: -0.15, cy: -0.02, rx: 0.52, ry: 0.58 },
    { z: 0.58, cy: 0.18, rx: 0.54, ry: 0.65 },
    { z: 1.22, cy: 0.00, rx: 0.47, ry: 0.57 }
  ],
  hipZ: -0.88, shoulderZ: 0.86, hipX: 0.42, shoulderX: 0.44, rootY: -0.10,
  L: [0.78, 0.80, 0.82, 0.22], // humerus, radius, cannon, pastern
  rad: [0.185, 0.135, 0.095, 0.085, 0.105],
  neckLen: 2.10, neckBaseY: 0.34, neckBaseZ: 0.88,
  neckR: [0.30, 0.25, 0.21, 0.18, 0.16], neckDepth: [0.38, 0.33, 0.29, 0.25, 0.22],
  headLen: 0.72, headW: 0.135, headH: 0.16, ossicone: 0.24,
  eyeR: 0.055, earLen: 0.18, mane: 0.09, hoofW: 0.125,
  strideCycles: 14, swingFrac: 0.18, liftH: 0.24,
  coatTorso: [2.4, 1.9], coatNeck: [1.3, 2.1], coatLeg: [1.1, 2.4], coatHead: [1.0, 1.0]
};
const CALF = {
  name: 'calf', coat: calfCoat,
  bodyLen: 1.55, bodyY: 1.66,
  torso: [
    { z: -0.77, cy: -0.06, rx: 0.27, ry: 0.31 },
    { z: -0.50, cy: 0.02, rx: 0.35, ry: 0.40 },
    { z: -0.10, cy: -0.01, rx: 0.34, ry: 0.39 },
    { z: 0.36, cy: 0.12, rx: 0.34, ry: 0.42 },
    { z: 0.77, cy: 0.00, rx: 0.30, ry: 0.37 }
  ],
  hipZ: -0.56, shoulderZ: 0.55, hipX: 0.27, shoulderX: 0.28, rootY: -0.07,
  L: [0.55, 0.55, 0.57, 0.17],
  rad: [0.120, 0.090, 0.065, 0.058, 0.072],
  neckLen: 1.00, neckBaseY: 0.24, neckBaseZ: 0.55,
  neckR: [0.19, 0.16, 0.14, 0.12, 0.11], neckDepth: [0.24, 0.21, 0.18, 0.16, 0.145],
  headLen: 0.52, headW: 0.105, headH: 0.125, ossicone: 0.10,
  eyeR: 0.050, earLen: 0.14, mane: 0.065, hoofW: 0.082,
  strideCycles: 20, swingFrac: 0.20, liftH: 0.16,
  coatTorso: [2.2, 1.6], coatNeck: [1.2, 1.6], coatLeg: [1.0, 2.0], coatHead: [0.9, 0.9]
};

// ============================================================================
// Paths
// ============================================================================
const MOTHER_WAYPOINTS = [
  [0.8, 3.6], [-1.8, 3.7], [-3.7, 2.1], [-4.5, -0.4], [-4.2, -3.0],
  [-2.6, -2.0], [-0.8, -3.4], [2.2, -3.5], [4.2, -1.5], [3.8, 1.6]
];
const motherCurve = new THREE.CatmullRomCurve3(
  MOTHER_WAYPOINTS.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'catmullrom', 0.5
);
const MOTHER_LEN = motherCurve.getLength();
let U_DRINK = 0;
{
  let best = 1e9;
  for (let i = 0; i < 1000; i++) {
    const u = i / 1000;
    const p = motherCurve.getPointAt(u);
    const d = Math.hypot(p.x + 2.6, p.z + 2.0);
    if (d < best) { best = d; U_DRINK = u; }
  }
}
const D1 = U_DRINK * MOTHER_LEN;
const D2 = (1 - U_DRINK) * MOTHER_LEN;

const PAUSE_M = [6.4, 12.4];
const PAUSE_C = [7.3, 13.3];

const CALF_OFFSET = 3.6;
const calfWaypoints = MOTHER_WAYPOINTS.map(([x, z]) => {
  const rr = Math.max(0.5, Math.hypot(x, z));
  return [x + (x / rr) * CALF_OFFSET, z + (z / rr) * CALF_OFFSET];
});
const calfCurve = new THREE.CatmullRomCurve3(
  calfWaypoints.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'catmullrom', 0.5
);
const CALF_LEN = calfCurve.getLength();

function pathClearance(x, z) {
  let minD = 1e9;
  for (const c of [motherCurve, calfCurve]) {
    for (let i = 0; i < 80; i++) {
      const p = c.getPointAt(i / 80);
      minD = Math.min(minD, Math.hypot(x - p.x, z - p.z));
    }
  }
  return minD;
}
buildRocks();

function easeDistance(dur, dist, vStart, vEnd) {
  return function (t) {
    const tau = clamp(t / dur, 0, 1);
    const m0 = vStart * dur / dist;
    const m1 = vEnd * dur / dist;
    return hermite(0, dist, m0, m1, tau);
  };
}
const motherDistApproach = easeDistance(PAUSE_M[0], D1, 1.55, 0);
const motherDistDepart = easeDistance(LOOP - PAUSE_M[1], D2, 0, 1.55);

const LAG_T = PAUSE_C[0] - PAUSE_M[0]; // calf follows mother 0.9s behind

const DRINK_YAW = Math.atan2(2.6, 2.0); // facing pond center from drink spot

function pathState(curve, len, uRaw, yawOverride, yawBlend) {
  let u = ((uRaw % 1) + 1) % 1;
  const p = curve.getPointAt(u);
  const tan = curve.getTangentAt(u);
  let yaw = Math.atan2(tan.x, tan.z);
  if (yawOverride !== undefined && yawBlend > 0) yaw = angleLerp(yaw, yawOverride, yawBlend);
  return { x: p.x, z: p.z, u, yaw };
}
function motherU(t) {
  t = ((t % LOOP) + LOOP) % LOOP;
  if (t < PAUSE_M[0]) return motherDistApproach(t) / MOTHER_LEN;
  if (t < PAUSE_M[1]) return U_DRINK;
  return U_DRINK + motherDistDepart(t - PAUSE_M[1]) / MOTHER_LEN;
}
const CALF_U_START = motherU(LOOP - LAG_T);
function calfPhaseProgress(t) {
  const tw = ((t % LOOP) + LOOP) % LOOP;
  return (motherU(tw - LAG_T) - CALF_U_START + 1) % 1;
}
function calfU(t) { return (CALF_U_START + calfPhaseProgress(t)) % 1; }
function motherState(t) {
  let tWrapped = ((t % LOOP) + LOOP) % LOOP;
  let blend = 0;
  // turn toward water shortly before drinking, hold, turn away after
  if (tWrapped > PAUSE_M[0] - 1.4 && tWrapped < PAUSE_M[0]) blend = smoothstep((tWrapped - (PAUSE_M[0] - 1.4)) / 1.4);
  else if (tWrapped >= PAUSE_M[0] && tWrapped < PAUSE_M[1]) blend = 1;
  else if (tWrapped >= PAUSE_M[1] && tWrapped < PAUSE_M[1] + 1.6) blend = 1 - smoothstep((tWrapped - PAUSE_M[1]) / 1.6);
  return pathState(motherCurve, MOTHER_LEN, motherU(tWrapped), DRINK_YAW, blend * 0.92);
}
function calfState(t) {
  const tw = ((t % LOOP) + LOOP) % LOOP;
  let blend = 0;
  if (tw > PAUSE_C[0] - 1.0 && tw < PAUSE_C[0]) blend = smoothstep((tw - (PAUSE_C[0] - 1.0)) / 1.0);
  else if (tw >= PAUSE_C[0] && tw < PAUSE_C[1]) blend = 1;
  else if (tw >= PAUSE_C[1] && tw < PAUSE_C[1] + 1.2) blend = 1 - smoothstep((tw - PAUSE_C[1]) / 1.2);
  // while waiting, look toward mother / water
  return pathState(calfCurve, CALF_LEN, calfU(tw), DRINK_YAW, blend * 0.70);
}

// ============================================================================
// Gait: analytic phase based, planted stances
// ============================================================================
const LEG_IDS = ['FL', 'FR', 'HL', 'HR'];
function buildGait(spec, stateFn, progressFn, curveLen, pause, offsetShift) {
  const offsets = [0, 0.25, 0.5, 0.75].map(o => o + offsetShift);
  const nCyc = spec.strideCycles;
  const stride = curveLen / nCyc;
  const avgSpeed = curveLen / LOOP;
  const cycleDur = stride / Math.max(avgSpeed, 0.5);
  const swingDur = Math.min(0.30, Math.max(0.12, spec.swingFrac * cycleDur));

  // dense phase table for mid-stance lookup
  const NS = 1000;
  const phaseTable = offsets.map(o => {
    const arr = new Float64Array(NS + 1);
    for (let i = 0; i <= NS; i++) arr[i] = nCyc * (i / NS) + o; // u = i/NS approximately
    return arr;
  });
  // true phase uses real u(t), not linear; build from u(t)
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i <= NS; i++) {
      phaseTable[k][i] = nCyc * progressFn((i / NS) * LOOP * (1 - 1e-7)) + offsets[k];
    }
  }

  function tForPhase(k, target) {
    // map target into range covered by [0, LOOP]
    const p0 = phaseTable[k][0], pEnd = phaseTable[k][NS];
    const span = pEnd - p0;
    if (span < 0.001) return 0;
    let guard = 0;
    while (target < p0 + 1e-6 && guard++ < 50) target += span;
    guard = 0;
    while (target > pEnd - 1e-6 && guard++ < 50) target -= span;
    let lo = 0, hi = NS;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) * 0.5;
      if (phaseTable[k][Math.round(mid)] < target) lo = mid; else hi = mid;
    }
    return ((lo + hi) * 0.5) / NS * LOOP;
  }

  // compute stances indexed by cycle number n
  const stanceCache = new Map();
  const pPause = offsets.map(o => nCyc * progressFn(pause[0]) + o);
  const nDrink = pPause.map(p => Math.floor(p + 1e-6));

  function hipOffsetWorld(t, k, splay) {
    const st = stateFn(t);
    const side = (k === 0 || k === 2) ? -1 : 1; // left = -X? local +X = right when yaw=0; we use side: k0=FL -> +X? define below
    const isFront = k < 2;
    const lx = side * (isFront ? spec.shoulderX : spec.hipX) + (isFront ? side * 0.34 * splay : side * 0.05 * splay);
    const lz = (isFront ? spec.shoulderZ : spec.hipZ) + (isFront ? 0.20 * splay : -0.04 * splay);
    const c = Math.cos(st.yaw), s = Math.sin(st.yaw);
    // local +X maps to (cos yaw, 0, -sin yaw), local +Z maps to (sin yaw, 0, cos yaw)
    return new THREE.Vector3(st.x + lx * c + lz * s, 0, st.z - lx * s + lz * c);
  }

  function drinkStance(k) {
    const key = k + ':drink';
    if (stanceCache.has(key)) return stanceCache.get(key);
    const p = hipOffsetWorld((pause[0] + pause[1]) * 0.5, k, 1);
    p.y = groundHeight(p.x, p.z);
    stanceCache.set(key, p);
    return p;
  }
  function stancePos(k, n) {
    const key = k + ':' + n;
    if (stanceCache.has(key)) return stanceCache.get(key);
    if (n === nDrink[k]) return drinkStance(k);
    const tMid = tForPhase(k, n > nDrink[k] ? n - 0.5 : n + 0.5);
    const splay = (Math.abs(n - nDrink[k]) === 1) ? 0.35 : 0;
    const p = hipOffsetWorld(tMid, k, splay);
    p.y = groundHeight(p.x, p.z);
    stanceCache.set(key, p);
    return p;
  }

  function hoofAt(t, k) {
    const tw = ((t % LOOP) + LOOP) % LOOP;
    const p = nCyc * progressFn(tw) + offsets[k];
    const n = Math.floor(p + 1e-7);
    const f = p - n;
    const nD = nDrink[k];
    let out;
    if (tw >= pause[0] && tw < pause[1]) {
      out = drinkStance(k).clone();
    } else if (tw < pause[0]) {
      if (n === nD) {
        // forced settling step into the drinking stance in the last 0.34s
        const tStart = pause[0] - 0.34;
        const u = smoothstep((tw - tStart) / (pause[0] - tStart));
        const from = stancePos(k, nD - 1);
        const to = drinkStance(k);
        out = from.clone().lerp(to, u);
        out.y = groundHeight(out.x, out.z) + spec.liftH * 0.55 * Math.sin(PI * u);
      } else if (f < spec.swingFrac) {
        const u = smoothstep(f / spec.swingFrac);
        const from = stancePos(k, n - 1), to = stancePos(k, n);
        out = from.clone().lerp(to, u);
        out.y = Math.max(groundHeight(out.x, out.z) + 0.01,
          lerp(from.y, to.y, u) + spec.liftH * Math.sin(PI * u));
      } else {
        out = stancePos(k, n).clone();
      }
    } else {
      const pDep = p + 1;
      const nDep = Math.floor(pDep + 1e-7), fDep = pDep - nDep;
      if (tw < pause[1] + 0.45) {
        // lift out of the drinking stance as the body turns away
        const u = smoothstep((tw - pause[1]) / 0.45);
        const from = drinkStance(k), to = stancePos(k, nD + 1);
        out = from.clone().lerp(to, u);
        out.y = Math.max(groundHeight(out.x, out.z) + 0.01,
          lerp(from.y, to.y, u) + spec.liftH * Math.sin(PI * u));
      } else if (fDep < spec.swingFrac) {
        const u = smoothstep(fDep / spec.swingFrac);
        const from = stancePos(k, nDep - 1), to = stancePos(k, nDep);
        out = from.clone().lerp(to, u);
        out.y = Math.max(groundHeight(out.x, out.z) + 0.01,
          lerp(from.y, to.y, u) + spec.liftH * Math.sin(PI * u));
      } else {
        out = stancePos(k, nDep).clone();
      }
    }
    return out;
  }
  function isStance(t, k) {
    const tw = ((t % LOOP) + LOOP) % LOOP;
    if (tw >= pause[0] && tw < pause[1]) return true;
    const p = nCyc * progressFn(tw) + offsets[k];
    const n = Math.floor(p + 1e-7), f = p - n;
    if (tw < pause[0] && n === nDrink[k] && tw >= pause[0] - 0.34) return false;
    if (tw >= pause[1] && tw < pause[1] + 0.45) return false;
    if (tw >= pause[1]) {
      const pDep = p + 1;
      return (pDep - Math.floor(pDep + 1e-7)) >= spec.swingFrac;
    }
    return f >= spec.swingFrac;
  }
  return { hoofAt, isStance, stride, cycleDur, stancePos, nDrink, tForPhase, hipOffsetWorld, phaseAt: t => nCyc * progressFn(((t % LOOP) + LOOP) % LOOP) }; /* DEBUG */
}

const motherGait = buildGait(ADULT, motherState, motherU, MOTHER_LEN, PAUSE_M, 0.28);
const calfGait = buildGait(CALF, calfState, calfPhaseProgress, CALF_LEN, PAUSE_C, 0.30);

// ============================================================================
// Giraffe construction
// ============================================================================
function makeHoofMesh(spec, coat) {
  const g = new THREE.Group();
  const hoofMat = new THREE.MeshStandardMaterial({ color: linColor(0x2f291f), roughness: 0.55 });
  for (let s = -1; s <= 1; s += 2) {
    const toe = new THREE.Mesh(new THREE.CylinderGeometry(spec.hoofW * 0.42, spec.hoofW * 0.55, spec.L[3] * 0.95, 8), hoofMat);
    toe.position.set(s * spec.hoofW * 0.48, spec.L[3] * 0.45, spec.hoofW * 0.18);
    toe.castShadow = true; toe.receiveShadow = true;
    g.add(toe);
  }
  const heel = new THREE.Mesh(new THREE.SphereGeometry(spec.hoofW * 0.52, 8, 6), new THREE.MeshStandardMaterial({ map: texView(coat, 0.6, 0.6), roughness: 0.9 }));
  heel.scale.set(1, 0.7, 1.2);
  heel.position.set(0, spec.L[3] * 0.75, -spec.hoofW * 0.2);
  g.add(heel);
  return g;
}

function createGiraffe(spec, stateFn, gait, isMother) {
  const root = new THREE.Group();
  scene.add(root);
  const coat = spec.coat;

  const torsoMat = new THREE.MeshStandardMaterial({ map: texView(coat, spec.coatTorso[0], spec.coatTorso[1], 0.04, 0.11), roughness: 0.92 });
  const neckMat = new THREE.MeshStandardMaterial({ map: texView(coat, spec.coatNeck[0], spec.coatNeck[1], 0.21, 0.37), roughness: 0.92 });
  const legMat = new THREE.MeshStandardMaterial({ map: texView(coat, spec.coatLeg[0], spec.coatLeg[1], 0.51, 0.29), roughness: 0.93 });
  const headMat = new THREE.MeshStandardMaterial({ map: texView(coat, spec.coatHead[0], spec.coatHead[1], 0.13, 0.63), roughness: 0.93 });
  const darkMat = new THREE.MeshStandardMaterial({ color: linColor(0x382a1c), roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: linColor(0x15110c), roughness: 0.12, metalness: 0.05 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: linColor(0xece2cf), roughness: 0.6 });

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Torso
  const torso = makeLoft(spec.torso, 28, 18, torsoMat, true, true);
  bodyGroup.add(torso);



  // Legs visual objects
  const legs = [];
  for (let k = 0; k < 4; k++) {
    const isFront = k < 2;
    const r = spec.rad;
    const segs = [
      makeSegmentMesh(r[0], r[1], legMat, 10, true),
      makeSegmentMesh(r[1], r[2], legMat),
      makeSegmentMesh(r[2], r[3], legMat),
      makeSegmentMesh(r[3], r[4], legMat)
    ];
    const joints = [
      new THREE.Mesh(new THREE.SphereGeometry(r[1] * 1.15, 10, 8), legMat),
      new THREE.Mesh(new THREE.SphereGeometry(r[2] * 1.25, 10, 8), legMat),
      new THREE.Mesh(new THREE.SphereGeometry(r[3] * 1.35, 10, 8), legMat)
    ];
    for (const j of joints) { j.castShadow = true; j.receiveShadow = true; }
    const hoof = makeHoofMesh(spec, coat);
    segs.forEach(s => root.add(s));
    joints.forEach(j => root.add(j));
    root.add(hoof);
    legs.push({ segs, joints, hoof, isFront, side: (k === 0 || k === 2) ? 1 : -1 });
  }

  // Dynamic neck loft (in body-local sagittal plane)
  const neckGeo = new THREE.BufferGeometry();
  neckGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NECK_RINGS * NECK_RAD * 3), 3));
  neckGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(NECK_RINGS * NECK_RAD * 2), 2));
  const nIdx = [];
  for (let i = 0; i < NECK_RINGS - 1; i++) for (let j = 0; j < NECK_RAD; j++) {
    const j2 = (j + 1) % NECK_RAD;
    const a = i * NECK_RAD + j, b = i * NECK_RAD + j2;
    const c = (i + 1) * NECK_RAD + j2, d = (i + 1) * NECK_RAD + j;
    nIdx.push(a, d, b, b, d, c);
  }
  neckGeo.setIndex(nIdx);
  const neckMesh = new THREE.Mesh(neckGeo, neckMat);
  neckMesh.castShadow = true; neckMesh.receiveShadow = true;
  bodyGroup.add(neckMesh);

  // Mane tufts along dorsal neck
  const maneMat = new THREE.MeshStandardMaterial({ color: linColor(0x3b2b1d), roughness: 1 });
  const mane = [];
  for (let i = 0; i < 14; i++) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(spec.mane * 0.45, spec.mane * 1.6, 5), maneMat);
    tuft.castShadow = true;
    bodyGroup.add(tuft);
    mane.push(tuft);
  }

  // Head group
  const headGroup = new THREE.Group();
  bodyGroup.add(headGroup);
  const headProfile = [
    { z: -0.14, cy: 0.02, rx: spec.headW * 1.05, ry: spec.headH * 1.05 },
    { z: 0.02, cy: 0.04, rx: spec.headW * 1.18, ry: spec.headH * 1.25 },
    { z: spec.headLen * 0.38, cy: 0.01, rx: spec.headW, ry: spec.headH },
    { z: spec.headLen * 0.72, cy: -0.02, rx: spec.headW * 0.78, ry: spec.headH * 0.74 },
    { z: spec.headLen, cy: -0.04, rx: spec.headW * 0.62, ry: spec.headH * 0.58 }
  ];
  const skull = makeLoft(headProfile, 18, 12, headMat, true, true);
  headGroup.add(skull);

  // Ossicones
  for (const s of [-1, 1]) {
    const base = new THREE.Vector3(s * spec.headW * 0.62, spec.headH * 1.05, 0.06);
    const tip = new THREE.Vector3(s * spec.headW * 0.72, spec.headH * 1.05 + spec.ossicone, 0.02);
    const horn = makeSegmentMesh(spec.headW * 0.32, spec.headW * 0.20, darkMat, 8);
    setSegment(horn, base, tip);
    headGroup.add(horn);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(spec.headW * 0.34, 8, 6), darkMat);
    tuft.position.copy(tip); tuft.scale.set(0.85, 1.15, 0.85);
    tuft.castShadow = true; headGroup.add(tuft);
  }
  // Ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(spec.headW * 0.45, spec.earLen, 7), headMat);
    ear.position.set(s * spec.headW * 1.5, spec.headH * 0.85, -0.09);
    ear.rotation.z = -s * 1.15; ear.rotation.x = -0.35;
    ear.castShadow = true; headGroup.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(spec.headW * 0.28, spec.earLen * 0.7, 6), darkMat);
    inner.position.copy(ear.position); inner.rotation.copy(ear.rotation);
    headGroup.add(inner);
  }
  // Eyes with lashes
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(spec.eyeR, 12, 10), eyeMat);
    eye.position.set(s * spec.headW * 1.06, spec.headH * 0.52, spec.headLen * 0.24);
    headGroup.add(eye);
    const socket = new THREE.Mesh(new THREE.TorusGeometry(spec.eyeR * 1.12, spec.eyeR * 0.18, 6, 14), darkMat);
    socket.position.copy(eye.position); socket.rotation.y = PI / 2;
    headGroup.add(socket);
    for (let l = 0; l < 5; l++) {
      const lash = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.006, spec.eyeR * 0.8, 4), darkMat);
      const a = -0.6 + l * 0.35;
      lash.position.set(s * (spec.headW * 1.06 + spec.eyeR * 0.35),
        spec.headH * 0.52 + Math.sin(a) * spec.eyeR * 1.15,
        spec.headLen * 0.24 + Math.cos(a) * spec.eyeR * 1.15);
      lash.rotation.x = a;
      headGroup.add(lash);
    }
  }
  // Nostrils and mouth
  for (const s of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(spec.eyeR * 0.36, 8, 6), darkMat);
    nostril.scale.set(0.5, 0.35, 1.4);
    nostril.position.set(s * spec.headW * 0.48, spec.headH * 0.05, spec.headLen * 0.86);
    headGroup.add(nostril);
  }
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), darkMat);
  jaw.scale.set(spec.headW * 0.58, spec.headH * 0.20, spec.headLen * 0.24);
  jaw.position.set(0, -spec.headH * 0.62, spec.headLen * 0.80);
  jaw.castShadow = true;
  headGroup.add(jaw);
  const lip = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), whiteMat);
  lip.scale.set(spec.headW * 0.55, spec.headH * 0.15, spec.headLen * 0.18);
  lip.position.set(0, -spec.headH * 0.45, spec.headLen * 0.90);
  headGroup.add(lip);

  // Tail
  const tailSegs = [];
  for (let i = 0; i < 3; i++) {
    const tr = spec.rad[3] * (0.75 - i * 0.16);
    const tm = makeSegmentMesh(tr, tr * 0.8, i < 2 ? legMat : darkMat, 6);
    bodyGroup.add(tm);
    tailSegs.push(tm);
  }
  const tailTuft = new THREE.Mesh(new THREE.ConeGeometry(spec.rad[3] * 1.35, spec.bodyLen * 0.17, 8), darkMat);
  tailTuft.castShadow = true;
  bodyGroup.add(tailTuft);

  const animal = {
    spec, stateFn, gait, isMother, root, bodyGroup, legs, neckMesh, mane, headGroup, jaw, tailSegs, tailTuft,
    mouthWorld: new THREE.Vector3(), drinkW: 0, bodyQuat: new THREE.Quaternion(), bodyPos: new THREE.Vector3()
  };
  updateNeckGeometry(animal, walkNeckLocal(animal, 0));
  return animal;
}

// Neck pose helpers (all in body-local sagittal coordinates: (y, z))
function walkNeckLocal(animal, t) {
  const s = animal.spec;
  const angles = [1.06, 1.13, 1.15, 1.12, 1.02];
  const seg = s.neckLen / 5;
  let y = s.neckBaseY, z = s.neckBaseZ;
  const pts = [new THREE.Vector2(y, z)];
  for (let i = 0; i < 5; i++) {
    const a = angles[i] + 0.025 * Math.sin(t * 1.4 + i * 0.8);
    y += seg * Math.sin(a); z += seg * Math.cos(a);
    pts.push(new THREE.Vector2(y, z));
  }
  // head direction nearly horizontal, slightly down
  const hAng = -0.10 + 0.03 * Math.sin(t * 1.2);
  const mouth = new THREE.Vector2(y + s.headLen * Math.sin(hAng), z + s.headLen * Math.cos(hAng));
  return { pts, mouth, hAng };
}

function twoBoneIK2D(ay, az, by, bz, L1, L2, poleY, poleZ, bendSign) {
  const dy = by - ay, dz = bz - az;
  const d = Math.max(0.001, Math.hypot(dy, dz));
  const clamped = clamp(d, Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.01);
  const a = (L1 * L1 - L2 * L2 + clamped * clamped) / (2 * clamped);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const uy = dy / d, uz = dz / d;
  // perpendicular in (y,z) plane
  let py = -uz, pz = uy;
  const dot = py * poleY + pz * poleZ;
  if (dot * bendSign < 0) { py = -py; pz = -pz; }
  return new THREE.Vector2(ay + uy * a + py * h, az + uz * a + pz * h);
}

function drinkNeckLocal(animal, t) {
  const s = animal.spec;
  // target mouth in body-local sagittal coords, at water surface in front of hooves
  // convert world water target to body local (body pitch accounted for by caller via localTarget)
  const target = animal.localDrinkTarget;
  const B = new THREE.Vector2(s.neckBaseY, s.neckBaseZ);
  const M = new THREE.Vector2(target.y, target.z);
  const L1 = s.neckLen * 0.52, L2 = s.neckLen * 0.48;
  const dist = B.distanceTo(M);
  const reach = s.neckLen + s.headLen;
  const Mclamped = M.clone();
  if (dist > reach * 0.985) Mclamped.sub(B).multiplyScalar(reach * 0.985 / dist).add(B);
  // head direction: forward-down toward the water
  const dir = Mclamped.clone().sub(B).normalize();
  let hy = dir.x * 0.55 - 0.80, hz = dir.y * 0.55 + 0.55;
  const hl = Math.hypot(hy, hz); hy /= hl; hz /= hl;
  const H = new THREE.Vector2(Mclamped.x - hy * s.headLen, Mclamped.y - hz * s.headLen);
  // neck 2-bone IK with forward-up pole
  const J = twoBoneIK2D(B.x, B.y, H.x, H.y, L1, L2, 0.35, 1.0, 1);
  // subdivide the two bone chains into 5 segments
  const pts = [B.clone()];
  for (let i = 1; i <= 3; i++) pts.push(B.clone().lerp(J, i / 3));
  for (let i = 1; i <= 2; i++) pts.push(J.clone().lerp(H, i / 2));
  const hAng = Math.atan2(hy, hz);
  return { pts, mouth: Mclamped, hAng };
}

function blendNeckPose(a, b, w) {
  const pts = a.pts.map((p, i) => p.clone().lerp(b.pts[i], w));
  const mouth = a.mouth.clone().lerp(b.mouth, w);
  return { pts, mouth, hAng: angleLerp(a.hAng, b.hAng, w) };
}

function catmullNeckPoint(pts, u) {
  const n = pts.length - 1;
  const f = clamp(u, 0, 0.999999) * n;
  const i = Math.floor(f), t = f - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  return new THREE.Vector2(crInterp(p0.x, p1.x, p2.x, p3.x, t), crInterp(p0.y, p1.y, p2.y, p3.y, t));
}

function updateNeckGeometry(animal, pose) {
  const s = animal.spec;
  const pos = animal.neckMesh.geometry.attributes.position;
  const uv = animal.neckMesh.geometry.attributes.uv;
  const pts = pose.pts;
  for (let i = 0; i < NECK_RINGS; i++) {
    const u = i / (NECK_RINGS - 1);
    const c = catmullNeckPoint(pts, u);
    const eps = 0.005;
    const c1 = catmullNeckPoint(pts, clamp(u - eps, 0, 1));
    const c2 = catmullNeckPoint(pts, clamp(u + eps, 0, 1));
    const ty = c2.x - c1.x, tz = c2.y - c1.y;
    const tl = Math.max(1e-5, Math.hypot(ty, tz));
    const ny = tz / tl, nz = -ty / tl; // perpendicular in sagittal plane (dorsal)
    const fi = u * 4;
    const fx = Math.min(3, Math.floor(fi)), ft = fi - fx;
    const rx = lerp(s.neckR[fx], s.neckR[Math.min(4, fx + 1)], ft);
    const ry = lerp(s.neckDepth[fx], s.neckDepth[Math.min(4, fx + 1)], ft);
    for (let j = 0; j < NECK_RAD; j++) {
      const th = (j / NECK_RAD) * TAU;
      const x = rx * Math.cos(th);
      const d = ry * Math.sin(th);
      const idx = i * NECK_RAD + j;
      pos.setXYZ(idx, x, c.x + ny * d, c.y + nz * d);
      uv.setXY(idx, j / NECK_RAD, u);
    }
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  animal.neckMesh.geometry.computeVertexNormals();

  // mane along dorsal ridge
  for (let i = 0; i < animal.mane.length; i++) {
    const u = 0.08 + 0.84 * (i / (animal.mane.length - 1));
    const c = catmullNeckPoint(pts, u);
    const c1 = catmullNeckPoint(pts, clamp(u - 0.01, 0, 1));
    const c2 = catmullNeckPoint(pts, clamp(u + 0.01, 0, 1));
    const ty = c2.x - c1.x, tz = c2.y - c1.y;
    const tl = Math.max(1e-5, Math.hypot(ty, tz));
    const ny = tz / tl, nz = -ty / tl;
    const tuft = animal.mane[i];
    tuft.position.set(0, c.x + ny * s.neckDepth[Math.min(4, Math.floor(u * 4))] * 0.9, c.y + nz * s.neckDepth[Math.min(4, Math.floor(u * 4))] * 0.9);
    tuft.rotation.set(Math.atan2(ny, nz) + PI / 2, 0, 0);
  }

  // Head transform: +Z along head direction in sagittal plane
  const hb = pts[pts.length - 1];
  const ha = pose.hAng;
  const dirY = Math.sin(ha), dirZ = Math.cos(ha);
  const upY = dirZ, upZ = -dirY;
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, upY, upZ), new THREE.Vector3(0, dirY, dirZ));
  animal.headGroup.position.set(0, hb.x, hb.y);
  animal.headGroup.quaternion.setFromRotationMatrix(m);
  animal.mouthWorld.set(0, pose.mouth.x, pose.mouth.y).applyQuaternion(animal.bodyQuat).add(animal.bodyPos);
  animal.jaw.rotation.x = 0.08 * animal.drinkW;
}

// ============================================================================
// Leg IK and body pose solver
// ============================================================================
function solveLegIK(rootW, hoofW, fwdW, rightW, spec, isFront, swingFlex) {
  const L1 = spec.L[0], L2 = spec.L[1], L3 = spec.L[2], L4 = spec.L[3];
  const groundN = groundNormal(hoofW.x, hoofW.z);
  // pastern from hoof to fetlock: up and slightly back
  const fet = hoofW.clone().addScaledVector(groundN, L4 * 0.94).addScaledVector(fwdW, -L4 * 0.24);

  // cannon direction from fetlock upward; tilts forward when swinging
  let canon = groundN.clone().multiplyScalar(1).addScaledVector(fwdW, swingFlex).addScaledVector(rightW, (isFront ? 1 : -1) * 0.03);
  canon.normalize();
  let upperJoint = fet.clone().addScaledVector(canon, L3);
  // ensure |upperJoint - rootW| within [|L1-L2|, L1+L2]
  let d = upperJoint.distanceTo(rootW);
  const maxD = L1 + L2 - 0.012, minD = Math.abs(L1 - L2) + 0.02;
  if (d > maxD || d < minD) {
    const toRoot = rootW.clone().sub(fet).normalize();
    const targetD = clamp(d, minD, maxD);
    // blend canon direction toward toRoot until distance matches
    let lo = 0, hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const dir = canon.clone().lerp(toRoot, mid).normalize();
      const p = fet.clone().addScaledVector(dir, L3);
      if (p.distanceTo(rootW) > targetD) lo = mid; else hi = mid;
    }
    const dir = canon.clone().lerp(toRoot, (lo + hi) * 0.5).normalize();
    upperJoint = fet.clone().addScaledVector(dir, L3);
  }
  // pole for 2-bone IK: elbow behind for front, stifle forward for hind
  const pole = fwdW.clone().multiplyScalar(isFront ? -1 : 1).addScaledVector(rightW, 0.45).normalize();
  const dirRU = upperJoint.clone().sub(rootW);
  const distRU = dirRU.length();
  dirRU.multiplyScalar(1 / Math.max(distRU, 1e-6));
  const a = (L1 * L1 - L2 * L2 + distRU * distRU) / (2 * distRU);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const poleProj = pole.clone().addScaledVector(dirRU, -pole.dot(dirRU)).normalize();
  const midJoint = rootW.clone().addScaledVector(dirRU, a).addScaledVector(poleProj, h);
  return { root: rootW, j1: midJoint, j2: upperJoint, fet, hoof: hoofW, groundN };
}

function updateAnimal(animal, t) {
  const s = animal.spec;
  const st = animal.stateFn(t);
  const c = Math.cos(st.yaw), sn = Math.sin(st.yaw);
  const fwdW = new THREE.Vector3(sn, 0, c);
  const rightW = new THREE.Vector3(c, 0, -sn);
  const hooves = [];
  const swings = [];
  for (let k = 0; k < 4; k++) {
    const h = animal.gait.hoofAt(t, k);
    hooves.push(h);
    // estimate swing flex from hoof vertical lift above ground
    const lift = Math.max(0, h.y - groundHeight(h.x, h.z));
    swings.push(clamp(lift / s.liftH, 0, 1));
  }

  // Stumble for calf: front-right knee buckles and recovers
  let buckle = 0;
  if (!animal.isMother) {
    const tStumble = 2.5;
    const d = t - tStumble;
    if (d > -0.35 && d < 0.75) {
      if (d < 0) buckle = smoothstep((d + 0.35) / 0.35);
      else buckle = 1 - smoothstep(d / 0.75);
      // secondary little wobble during recovery
      buckle *= (1 - 0.22 * Math.exp(-Math.pow((d - 0.40) / 0.12, 2)));
    }
  }

  // Body pose fitted to four hoof heights / reach
  let bodyY = s.bodyY + groundHeight(st.x, st.z) - 0.30;
  let pitch = 0, roll = 0;
  const totalL = s.L[0] + s.L[1] + s.L[2] + s.L[3];
  for (let iter = 0; iter < 3; iter++) {
    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, st.yaw);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
    const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll);
    const q = qYaw.clone().multiply(qPitch).multiply(qRoll);
    const desired = [];
    for (let k = 0; k < 4; k++) {
      const isFront = k < 2;
      const side = (k === 0 || k === 2) ? 1 : -1;
      const lx = side * (isFront ? s.shoulderX : s.hipX);
      const lz = isFront ? s.shoulderZ : s.hipZ;
      const localRoot = new THREE.Vector3(lx, s.rootY, lz);
      const rootW = localRoot.applyQuaternion(q).add(new THREE.Vector3(st.x, bodyY, st.z));
      const dx = hooves[k].x - rootW.x, dz = hooves[k].z - rootW.z;
      const horiz = Math.hypot(dx, dz);
      let effL = totalL;
      if (buckle > 0 && k === 1) effL *= (1 - 0.22 * buckle);
      const reach = Math.sqrt(Math.max(0.04, Math.pow(0.93 * effL, 2) - horiz * horiz));
      desired.push(hooves[k].y + reach - (rootW.y - bodyY));
    }
    const frontY = (desired[0] + desired[1]) * 0.5;
    const rearY = (desired[2] + desired[3]) * 0.5;
    const leftY = (desired[0] + desired[2]) * 0.5;
    const rightY = (desired[1] + desired[3]) * 0.5;
    bodyY += ((frontY + rearY) * 0.5 - bodyY) * 0.85;
    pitch = clamp(pitch + Math.atan2(rearY - frontY, s.shoulderZ - s.hipZ) * 0.85, -0.28, 0.30);
    roll = clamp(roll + Math.atan2(leftY - rightY, 2 * s.shoulderX) * 0.85, -0.28, 0.28);
  }
  // subtle walking head/body sway and stumble tilt
  roll += buckle * 0.14 + 0.012 * Math.sin(t * 2.1);
  pitch += buckle * 0.16;

  const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, st.yaw);
  const q = qYaw.clone()
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  bodyY = Math.max(bodyY, groundHeight(st.x, st.z) + s.rootY + 0.55);
  animal.bodyPos.set(st.x, bodyY, st.z);
  animal.bodyQuat.copy(q);
  animal.bodyGroup.position.copy(animal.bodyPos);
  animal.bodyGroup.quaternion.copy(q);

  // Solve legs; lower body slightly if any leg cannot reach
  let legData = [];
  for (let pass = 0; pass < 2; pass++) {
    legData = [];
    let drop = 0;
    for (let k = 0; k < 4; k++) {
      const isFront = k < 2, side = (k === 0 || k === 2) ? 1 : -1;
      const localRoot = new THREE.Vector3(
        side * (isFront ? s.shoulderX : s.hipX), s.rootY, isFront ? s.shoulderZ : s.hipZ
      );
      const rootW = localRoot.clone().applyQuaternion(q).add(animal.bodyPos);
      const d = rootW.distanceTo(hooves[k]);
      const maxReach = (s.L[0] + s.L[1] + s.L[2] + s.L[3]) * 0.99;
      if (d > maxReach) drop = Math.max(drop, (d - maxReach) * 0.9);
    }
    if (drop > 0.001) {
      const minY = groundHeight(st.x, st.z) + s.rootY + 0.55;
      animal.bodyPos.y -= Math.min(drop, Math.max(0, animal.bodyPos.y - minY));
      animal.bodyGroup.position.copy(animal.bodyPos);
    }
    for (let k = 0; k < 4; k++) {
      const isFront = k < 2, side = (k === 0 || k === 2) ? 1 : -1;
      const localRoot = new THREE.Vector3(
        side * (isFront ? s.shoulderX : s.hipX), s.rootY, isFront ? s.shoulderZ : s.hipZ
      );
      const rootW = localRoot.clone().applyQuaternion(q).add(animal.bodyPos);
      legData.push(solveLegIK(rootW, hooves[k], fwdW, rightW, s, isFront, swings[k] * 0.38));
    }
    if (drop < 0.001) break;
  }

  // Update leg visuals
  for (let k = 0; k < 4; k++) {
    const L = legData[k], vis = animal.legs[k];
    setSegment(vis.segs[0], L.root, L.j1);
    setSegment(vis.segs[1], L.j1, L.j2);
    setSegment(vis.segs[2], L.j2, L.fet);
    setSegment(vis.segs[3], L.fet, L.hoof);
    vis.joints[0].position.copy(L.j1);
    vis.joints[1].position.copy(L.j2);
    vis.joints[2].position.copy(L.fet);
    vis.hoof.position.copy(L.hoof);
    const qN = new THREE.Quaternion().setFromUnitVectors(UP, L.groundN);
    const qY = new THREE.Quaternion().setFromAxisAngle(UP, st.yaw);
    vis.hoof.quaternion.copy(qN.multiply(qY));
  }

  // Neck / head pose
  const walk = walkNeckLocal(animal, t);
  let drinkW = 0;
  if (animal.isMother) {
    if (t >= PAUSE_M[0] && t < PAUSE_M[1]) {
      drinkW = smoothstep((t - PAUSE_M[0]) / 1.5) * (1 - smoothstep((t - (PAUSE_M[1] - 1.1)) / 1.1));
    }
  } else {
    // calf curious head dip while waiting
    if (t >= PAUSE_C[0] + 1.2 && t < PAUSE_C[1] - 1.0) {
      drinkW = 0.20 * smoothstep((t - (PAUSE_C[0] + 1.2)) / 0.8) * (1 - smoothstep((t - (PAUSE_C[1] - 1.6)) / 0.8));
    }
  }
  animal.drinkW = drinkW;
  if (drinkW > 0.001) {
    // world target on water surface in front of front hooves
    const drinkSpot = motherState(PAUSE_M[0] + 1);
    const targetWorld = new THREE.Vector3(drinkSpot.x + Math.sin(DRINK_YAW) * 2.05, WATER_Y + 0.015,
      drinkSpot.z + Math.cos(DRINK_YAW) * 2.05);
    const invQ = animal.bodyQuat.clone().invert();
    animal.localDrinkTarget = targetWorld.clone().sub(animal.bodyPos).applyQuaternion(invQ);
    const drink = drinkNeckLocal(animal, t);
    updateNeckGeometry(animal, blendNeckPose(walk, drink, drinkW));
  } else {
    updateNeckGeometry(animal, walk);
  }

  // Tail sway
  // Tail coordinates are body-local (tailSegs are children of bodyGroup)
  const tailRoot = new THREE.Vector3(0, 0.06, -s.bodyLen * 0.48);
  let prev = tailRoot;
  const sway = 0.16 * Math.sin(t * 2.3 + (animal.isMother ? 0 : 1.5)) + buckle * 0.35;
  for (let i = 0; i < 3; i++) {
    const segLen = s.bodyLen * 0.46 / 3;
    const next = prev.clone().add(new THREE.Vector3(
      sway * (i + 1) * segLen * 0.25,
      -segLen * (i === 0 ? 0.96 : 0.99),
      -segLen * (i === 0 ? 0.16 : 0.05)
    ));
    setSegment(animal.tailSegs[i], prev, next);
    prev = next;
  }
  const tuftEnd = prev.clone().add(new THREE.Vector3(sway * 0.04, -s.bodyLen * 0.10, -0.01));
  setSegment(animal.tailTuft, prev, tuftEnd);

  return { hooves, st, buckle, drinkW };
}

const mother = createGiraffe(ADULT, motherState, motherGait, true);
const calf = createGiraffe(CALF, calfState, calfGait, false);

// ============================================================================
// Camera orbit controls (mouse / touch / wheel)
// ============================================================================
const orbit = {
  target: new THREE.Vector3(-1.2, 1.5, 0.5),
  az: 0.78, el: 0.36, dist: 19.5,
  tAz: 0.78, tEl: 0.36, tDist: 19.5
};
let dragging = false, lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', e => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  orbit.tAz -= dx * 0.006;
  orbit.tEl = clamp(orbit.tEl + dy * 0.005, 0.06, 1.40);
});
renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault();
  orbit.tDist = clamp(orbit.tDist * Math.exp(e.deltaY * 0.001), 5.5, 32);
}, { passive: false });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
function updateCamera() {
  orbit.az = lerp(orbit.az, orbit.tAz, 0.12);
  orbit.el = lerp(orbit.el, orbit.tEl, 0.12);
  orbit.dist = lerp(orbit.dist, orbit.tDist, 0.12);
  const ce = Math.cos(orbit.el);
  camera.position.set(
    orbit.target.x + orbit.dist * ce * Math.sin(orbit.az),
    orbit.target.y + orbit.dist * Math.sin(orbit.el),
    orbit.target.z + orbit.dist * ce * Math.cos(orbit.az)
  );
  camera.lookAt(orbit.target);
}

// ============================================================================
// Simulation & loop
// ============================================================================
let simTime = 0;
let lastFrame = performance.now();
let lastDrinkRipple = -1, lastDripTime = -1;
const debugTime = (function () {
  const m = window.location.search.match(/[?&]t=([0-9.]+)/);
  return m ? parseFloat(m[1]) : null;
})();

function simulate(t) {
  const mInfo = updateAnimal(mother, t);
  const cInfo = updateAnimal(calf, t);
  // ripples from mother's mouth while drinking
  if (mother.drinkW > 0.75 && t - lastDrinkRipple > 0.32) {
    addRipple(mother.mouthWorld.x, mother.mouthWorld.z, 0.030);
    lastDrinkRipple = t;
  }
  // drips when lifting head (t in 11.4 .. 13.3)
  if (t > PAUSE_M[1] - 1.05 && t < PAUSE_M[1] + 0.55 && t - lastDripTime > 0.11) {
    const p = mother.mouthWorld.clone();
    const vel = new THREE.Vector3((Math.random() - 0.5) * 0.25, -0.4 - Math.random() * 0.4, (Math.random() - 0.5) * 0.25);
    spawnDrip(p, vel);
    lastDripTime = t;
  }
  // ripples from hooves in shallow water
  for (const h of mInfo.hooves.concat(cInfo.hooves)) {
    if (groundHeight(h.x, h.z) < WATER_Y + 0.02 && h.y - groundHeight(h.x, h.z) < 0.04) {
      // only at touchdown moments detected via phase
    }
  }
  return { mInfo, cInfo };
}

function renderFrame(t) {
  simulate(t);
  updateRipples(t);
  waterMat.uniforms.uTime.value = t;
  waterMat.uniforms.uEye.value.copy(camera.position);
  updateCamera();
  renderer.render(scene, camera);
}

function animate(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  if (debugTime !== null) {
    simTime = debugTime;
    lastDrinkRipple = -10; lastDripTime = -10;
    // clear active droplets & ripples for deterministic snapshot
    for (const d of droplets) { d.active = false; d.mesh.visible = false; }
    ripples.length = 0;
    // pre-populate ripples/drips appropriate to this time
    if (debugTime > PAUSE_M[0] + 0.9 && debugTime < PAUSE_M[1] + 0.2) {
      for (let tt = PAUSE_M[0] + 0.9; tt < debugTime; tt += 0.32) {
        const mi = updateAnimal(mother, tt);
        addRipple(mother.mouthWorld.x, mother.mouthWorld.z, 0.03, tt);
      }
    }
    // deterministic falling drips when lifting head
    const dripRand = mulberry32(8811);
    for (let tt = PAUSE_M[1] - 1.05; tt < Math.min(debugTime, PAUSE_M[1] + 0.55); tt += 0.11) {
      const mi = updateAnimal(mother, tt);
      if (mother.drinkW < 0.2) continue;
      const p = mother.mouthWorld.clone();
      const vel = new THREE.Vector3((dripRand() - 0.5) * 0.25, -0.4 - dripRand() * 0.4, (dripRand() - 0.5) * 0.25);
      const age = debugTime - tt;
      const y = p.y + vel.y * age - 4.905 * age * age;
      const surface = Math.max(WATER_Y, groundHeight(p.x + vel.x * age, p.z + vel.z * age));
      if (y > surface + 0.02) {
        const d = droplets.find(dd => !dd.active);
        if (d) {
          d.active = true; d.mesh.visible = true;
          d.x = p.x + vel.x * age; d.y = y; d.z = p.z + vel.z * age;
          d.size = 0.04 + 0.025 * dripRand();
          d.mesh.position.set(d.x, d.y, d.z);
          d.mesh.scale.set(d.size, d.size * 1.5, d.size);
        }
      } else {
        addRipple(p.x + vel.x * age, p.z + vel.z * age, 0.018, tt);
      }
    }
    renderFrame(debugTime);
  } else {
    simTime = (simTime + dt) % LOOP;
    if (simTime < lastDrinkRipple) lastDrinkRipple = -10;
    if (simTime < lastDripTime) lastDripTime = -10;
    updateDroplets(dt);
    renderFrame(simTime);
  }
  requestAnimationFrame(animate);
}
renderFrame(0);
requestAnimationFrame(animate);

// ============================================================================
// Hidden diagnostics (no UI/text)
// ============================================================================
window.__diag = function (t) {
  const m = updateAnimal(mother, t);
  const c = updateAnimal(calf, t);
  const info = { mother: m, calf: c, minSep: 1e9, maxGroundErr: 0, maxSlide: 0, maxReachErr: 0, slideInfo: null };
  // body capsule separation in XZ
  const segOf = (res, spec) => {
    const yaw = res.st.yaw, s = Math.sin(yaw), co = Math.cos(yaw);
    const a = new THREE.Vector2(res.st.x - s * spec.bodyLen * 0.5, res.st.z - co * spec.bodyLen * 0.5);
    const b = new THREE.Vector2(res.st.x + s * spec.bodyLen * 0.5, res.st.z + co * spec.bodyLen * 0.5);
    return [a, b];
  };
  function distSegPoint(a, b, p) {
    const ab = b.clone().sub(a);
    const tt = clamp(p.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1);
    return p.distanceTo(a.clone().addScaledVector(ab, tt));
  }
  function segDist(s1, s2) {
    return Math.min(distSegPoint(s1[0], s1[1], s2[0]), distSegPoint(s1[0], s1[1], s2[1]),
      distSegPoint(s2[0], s2[1], s1[0]), distSegPoint(s2[0], s2[1], s1[1]));
  }
  const A = segOf(m, ADULT), B = segOf(c, CALF);
  info.minSep = segDist(A, B) - (0.55 + 0.35);
  for (const [res, spec, gait] of [[m, ADULT, motherGait], [c, CALF, calfGait]]) {
    for (let k = 0; k < 4; k++) {
      const h = res.hooves[k];
      const gh = groundHeight(h.x, h.z);
      info.maxGroundErr = Math.max(info.maxGroundErr, h.y - gh);
      info.maxPenetration = Math.max(info.maxPenetration || 0, gh - h.y);
      // check sliding during stance by comparing hoof positions at t and t+0.02
      if (gait.isStance(t, k) && gait.isStance(t + 0.02, k)) {
        const h2 = gait.hoofAt(t + 0.02, k);
        const sl = Math.hypot(h2.x - h.x, h2.z - h.z) / 0.02;
        if (sl > info.maxSlide) { info.maxSlide = sl; info.slideInfo = { t, k, animal: res === m ? 'mother' : 'calf' }; }
      }
    }
  }
  return info;
};
window.__setSimTime = function (t) { simTime = t; };
window.__scene = { scene, mother, calf, camera, renderer, drinkNeckLocal, walkNeckLocal, blendNeckPose, updateNeckGeometry, motherGait, calfGait }; /* DEBUG */
window.__orbit = orbit;
})();
