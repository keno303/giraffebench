"use strict";
/*
 * Giraffe waterhole scene — fully procedural (geometry, textures, animation).
 * Adult giraffe + calf: walk to waterhole, mother drinks (ripples, drips),
 * calf follows and stumbles once, then recovers. 18 s seamless loop.
 * Orbit with mouse (drag), zoom with wheel. No UI, no external assets.
 */
(function () {

// ============================== 0. utilities ==============================
const TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : (x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const frac = x => x - Math.floor(x);
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function makeValueNoise(seed) {
  const rnd = mulberry32(seed);
  const P = new Float32Array(65536);
  for (let i = 0; i < P.length; i++) P[i] = rnd();
  const lat = (i, j) => P[((i & 255) << 8) | (j & 255)];
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = lat(xi, yi), b = lat(xi + 1, yi), c = lat(xi, yi + 1), d = lat(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) {
    let s = 0, amp = 0.5, f = 1;
    for (let o = 0; o < 4; o++) { s += amp * vnoise(x * f, y * f); f *= 2; amp *= 0.5; }
    return s; // ~[0,1)
  }
  return { vnoise, fbm };
}
// piecewise smooth keyframe curve: keys = [[t,v],...]
function keys(t, arr) {
  if (t <= arr[0][0]) return arr[0][1];
  for (let i = 0; i < arr.length - 1; i++) {
    if (t < arr[i + 1][0]) {
      const s = sstep(arr[i][0], arr[i + 1][0], t);
      return lerp(arr[i][1], arr[i + 1][1], s);
    }
  }
  return arr[arr.length - 1][1];
}

// ============================== 1. world ==============================
const T_LOOP = 18.0;
const WATER_Y = -0.35;
const WATER_R = 2.42;          // rendered water disc radius
const RIM_R = 3.0;             // waterhole bowl radius in terrain
const noiseA = makeValueNoise(20261219);
const noiseB = makeValueNoise(97531);

function groundHeight(x, z) {
  let h = (noiseA.fbm(x * 0.055 + 3.1, z * 0.055 - 1.7) - 0.5) * 1.05;
  h += (noiseB.fbm(x * 0.21, z * 0.21) - 0.5) * 0.22;
  h += (noiseB.fbm(x * 0.85 + 7.3, z * 0.85 + 2.9) - 0.5) * 0.06;
  const d = Math.hypot(x, z);
  if (d < RIM_R + 1.4) {
    const bowl = Math.pow(Math.max(0, 1 - (d / RIM_R)), 1.5);
    const target = -1.15 * bowl + 0.02;
    const w = sstep(RIM_R + 1.4, RIM_R - 0.6, d);
    h = h * (1 - w) + target * w;
  }
  return h;
}

// path anchors
const M0 = { x: -6.6, z: 2.5 };                        // mother start
const fM1 = (() => { const dx = -M0.x, dz = -M0.z; const l = Math.hypot(dx, dz); return { x: dx / l, z: dz / l }; })();
const MW = { x: -fM1.x * 2.9, z: -fM1.z * 2.9 };       // mother water-edge point (radius 2.9, M0 side)
const DRINK_ROOT = { x: MW.x - fM1.x * 0.75, z: MW.z - fM1.z * 0.75 };
const MT = { x: -fM1.x * 1.6, z: -fM1.z * 1.6 };       // muzzle aim on water
const PERP = { x: -fM1.z, z: fM1.x };                  // lane offset direction
const LANE = 2.8;
const C0 = { x: M0.x + PERP.x * LANE, z: M0.z + PERP.z * LANE };
const CW = { x: MW.x + PERP.x * LANE - fM1.x * 0.5, z: MW.z + PERP.z * LANE - fM1.z * 0.5 };
const calfFaceCW = (() => { const dx = CW.x - C0.x, dz = CW.z - C0.z, l = Math.hypot(dx, dz); return { x: dx / l, z: dz / l }; })();
const calfFaceM = (() => { const dx = DRINK_ROOT.x - CW.x, dz = DRINK_ROOT.z - CW.z, l = Math.hypot(dx, dz); return { x: dx / l, z: dz / l }; })();
const calfFaceBack = (() => { const dx = C0.x - CW.x, dz = C0.z - CW.z, l = Math.hypot(dx, dz); return { x: dx / l, z: dz / l }; })();

// ============================== 2. renderer / scene ==============================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.cursor = "grab";

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0xd7e3ea);
scene.fog = new THREE.Fog(HORIZON.getHex(), 22, 62);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 260);

const SUN_DIR = new THREE.Vector3(0.55, 0.78, 0.30).normalize();
const sun = new THREE.DirectionalLight(0xfff1dc, 1.45);
sun.position.copy(SUN_DIR).multiplyScalar(38);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
sun.shadow.camera.near = 4; sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbdd4ee, 0x9a8a66, 0.62));
const fill = new THREE.DirectionalLight(0xcfd8e6, 0.28);
fill.position.set(-14, 10, -8);
scene.add(fill);

// sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    uZenith: { value: new THREE.Color(0x3f74c9) },
    uHorizon: { value: HORIZON.clone() },
    uSunDir: { value: SUN_DIR.clone() }
  },
  vertexShader: `
    varying vec3 vW;
    void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `
    uniform vec3 uZenith, uHorizon, uSunDir; varying vec3 vW;
    void main(){
      vec3 d = normalize(vW);
      float t = pow(clamp(d.y, 0.0, 1.0), 0.55);
      vec3 col = mix(uHorizon, uZenith, t);
      float s = pow(max(dot(d, uSunDir), 0.0), 22.0);
      col += vec3(1.0, 0.85, 0.6) * s * 0.55;
      float g = pow(max(dot(d, uSunDir), 0.0), 3.0);
      col += vec3(0.9, 0.75, 0.55) * g * 0.10;
      gl_FragColor = vec4(col, 1.0);
    }`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), skyMat));

// ============================== 3. procedural textures ==============================
function canvasTexture(cv, srgb) {
  const tex = new THREE.CanvasTexture(cv);
  if (srgb) tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeFurBump() {
  const S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const rnd = mulberry32(4242);
  g.fillStyle = "#808080"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * TAU, l = 2 + rnd() * 5;
    const v = 128 + (rnd() - 0.5) * 90;
    g.strokeStyle = "rgba(" + (v | 0) + "," + (v | 0) + "," + (v | 0) + ",0.5)";
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return canvasTexture(cv, false);
}
const furBump = makeFurBump();

function blobPath(g, cx, cy, r, rnd, n, squash, rot) {
  const offs = [];
  for (let k = 0; k < n; k++) offs.push(0.62 + rnd() * 0.62);
  g.beginPath();
  for (let k = 0; k <= n; k++) {
    const a = rot + (k % n) / n * TAU;
    const o = offs[k % n];
    const x = cx + Math.cos(a) * r * o;
    const y = cy + Math.sin(a) * r * o * squash;
    if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

function makeCoatTexture(opt) {
  const S = 1024, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const rnd = mulberry32(opt.seed);
  g.fillStyle = opt.base; g.fillRect(0, 0, S, S);
  // mottled base
  for (let i = 0; i < 140; i++) {
    const x = rnd() * S, y = rnd() * S, r = 25 + rnd() * 95;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? opt.baseDark : opt.baseLight);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = 0.08 + rnd() * 0.10;
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  // patches
  g.save();
  if ("filter" in g) g.filter = "blur(" + opt.blur + "px)";
  for (let i = 0; i < opt.nPatches; i++) {
    const cx = rnd() * S, cy = rnd() * S;
    const r = opt.patchR[0] + rnd() * (opt.patchR[1] - opt.patchR[0]);
    const n = 8 + Math.floor(rnd() * 6);
    const shade = rnd();
    g.fillStyle = shade < 0.5 ? opt.patchA : (shade < 0.8 ? opt.patchB : opt.patchC);
    g.globalAlpha = 0.82 + rnd() * 0.18;
    blobPath(g, cx, cy, r, rnd, n, 0.65 + rnd() * 0.7, rnd() * TAU);
    g.fill();
  }
  g.restore();
  g.globalAlpha = 1;
  // leg fade (patches dissolve toward bottom / white legs)
  if (opt.legFade) {
    const gr = g.createLinearGradient(0, S * opt.fadeTop, 0, S);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(1, opt.legColor);
    g.fillStyle = gr; g.fillRect(0, S * opt.fadeTop, S, S * (1 - opt.fadeTop));
  }
  // calf fuzz / fine hair
  for (let i = 0; i < (opt.fuzz ? 5200 : 2600); i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * TAU, l = 2 + rnd() * 4;
    g.strokeStyle = opt.fuzz ? "rgba(240,232,214,0.10)" : "rgba(60,40,20,0.06)";
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return canvasTexture(cv, true);
}

const ADULT_COAT = makeCoatTexture({
  seed: 1101, base: "#cbb185", baseDark: "#a98d5f", baseLight: "#e2d0a8",
  nPatches: 95, patchR: [42, 88], patchA: "#6e4218", patchB: "#7d4d1e", patchC: "#5d3612",
  blur: 5, legFade: false, fuzz: false
});
const CALF_COAT = makeCoatTexture({
  seed: 7702, base: "#dcc79c", baseDark: "#c3a878", baseLight: "#efe0ba",
  nPatches: 150, patchR: [26, 52], patchA: "#8a5a26", patchB: "#96662e", patchC: "#7a4c1e",
  blur: 7, legFade: false, fuzz: true
});
const ADULT_LEG_UP = makeCoatTexture({
  seed: 1101, base: "#cbb185", baseDark: "#a98d5f", baseLight: "#e2d0a8",
  nPatches: 60, patchR: [40, 80], patchA: "#6e4218", patchB: "#7d4d1e", patchC: "#5d3612",
  blur: 5, legFade: true, fadeTop: 0.62, legColor: "rgba(232,220,196,1)", fuzz: false
});
const CALF_LEG_UP = makeCoatTexture({
  seed: 7702, base: "#dcc79c", baseDark: "#c3a878", baseLight: "#efe0ba",
  nPatches: 90, patchR: [24, 46], patchA: "#8a5a26", patchB: "#96662e", patchC: "#7a4c1e",
  blur: 7, legFade: true, fadeTop: 0.55, legColor: "rgba(238,228,206,1)", fuzz: true
});
const ADULT_LEG_LOW = makeCoatTexture({
  seed: 31, base: "#e6dcc4", baseDark: "#d4c6a6", baseLight: "#f2ead6",
  nPatches: 10, patchR: [26, 50], patchA: "#8a6a3a", patchB: "#96784a", patchC: "#7a5c30",
  blur: 8, legFade: true, fadeTop: 0.30, legColor: "rgba(238,230,212,1)", fuzz: false
});
const CALF_LEG_LOW = makeCoatTexture({
  seed: 77, base: "#eee4cc", baseDark: "#ddd0b2", baseLight: "#f7f0de",
  nPatches: 16, patchR: [20, 40], patchA: "#96703c", patchB: "#a27c48", patchC: "#86622f",
  blur: 8, legFade: true, fadeTop: 0.26, legColor: "rgba(242,236,222,1)", fuzz: true
});

function makeGroundTexture() {
  const S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d");
  const rnd = mulberry32(555);
  g.fillStyle = "#b3925e"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const c = rnd();
    gr.addColorStop(0, c < 0.35 ? "#9c7c48" : (c < 0.6 ? "#c4a672" : (c < 0.8 ? "#8f9a55" : "#a8895a")));
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = 0.10 + rnd() * 0.14;
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 900; i++) { // pebbles & cracks
    const x = rnd() * S, y = rnd() * S;
    g.fillStyle = rnd() < 0.5 ? "rgba(90,70,45,0.35)" : "rgba(220,205,170,0.30)";
    g.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  return canvasTexture(cv, true);
}
const groundTex = makeGroundTexture();
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(9, 9);

function makeGrassTexture() {
  const S = 128, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32(808);
  for (let i = 0; i < 26; i++) {
    const x = 14 + rnd() * (S - 28);
    const h = 40 + rnd() * 78;
    const bend = (rnd() - 0.5) * 46;
    const w = 2.2 + rnd() * 2.4;
    const tone = 120 + rnd() * 70;
    g.strokeStyle = "rgba(" + (tone | 0) + "," + ((tone * 0.92) | 0) + "," + ((tone * 0.5) | 0) + ",0.95)";
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, S);
    g.quadraticCurveTo(x + bend * 0.3, S - h * 0.6, x + bend, S - h);
    g.stroke();
  }
  return canvasTexture(cv, true);
}
const grassTex = makeGrassTexture();

// ============================== 4. terrain / scatter / water ==============================
(function buildGround() {
  const seg = 150, size = 76;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const d = Math.hypot(x, z);
    const wet = sstep(3.9, 2.5, d);
    const v = 0.86 + 0.24 * noiseB.fbm(x * 0.5, z * 0.5);
    col.setRGB(v, v, v);
    if (wet > 0) { // wet mud ring
      col.lerp(new THREE.Color(0.36, 0.28, 0.19), wet * 0.7);
    }
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: groundTex, vertexColors: true, roughness: 0.96, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
})();

// water
const waterUniforms = {
  uTime: { value: 0 },
  uRipples: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  uDeep: { value: new THREE.Color(0x1c474f) },
  uShallow: { value: new THREE.Color(0x3f7d84) },
  uSky: { value: new THREE.Color(0xa8c8d8) },
  uSunDir: { value: SUN_DIR.clone() },
  uSunCol: { value: new THREE.Color(0xffe8c0) }
};
const waterMat = new THREE.ShaderMaterial({
  uniforms: waterUniforms, transparent: true, depthWrite: false,
  vertexShader: `
    uniform float uTime; uniform vec4 uRipples[24];
    varying vec3 vW; varying vec3 vN; varying float vH;
    float rippleH(vec2 p){
      float h = 0.0;
      for(int i=0;i<24;i++){
        vec4 r = uRipples[i];
        float age = uTime - r.z;
        if(r.w > 0.001 && age > 0.0 && age < 3.5){
          float d = length(p - r.xy);
          float front = age * 1.55;
          float env = exp(-0.5*d) * exp(-1.1*age) * smoothstep(0.0, 0.1, age);
          h += r.w * 0.045 * sin(8.5*(d - front)) * env * smoothstep(front + 0.55, front - 0.45, d);
        }
      }
      return h;
    }
    float ambH(vec2 p){
      return 0.010*sin(p.x*2.7 + uTime*1.5)
           + 0.008*sin(p.y*3.3 - uTime*1.2 + 1.7)
           + 0.005*sin((p.x+p.y)*4.1 + uTime*2.1);
    }
    float H(vec2 p){ return ambH(p) + rippleH(p); }
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      float h = H(wp.xz);
      wp.y += h;
      float e = 0.07;
      float hx = H(wp.xz + vec2(e,0.0)) - H(wp.xz - vec2(e,0.0));
      float hz = H(wp.xz + vec2(0.0,e)) - H(wp.xz - vec2(0.0,e));
      vN = normalize(vec3(-hx/(2.0*e), 1.0, -hz/(2.0*e)));
      vH = h; vW = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform vec3 uDeep, uShallow, uSky, uSunDir, uSunCol;
    varying vec3 vW; varying vec3 vN; varying float vH;
    void main(){
      float d = length(vW.xz);
      if(d > 2.44) discard;
      vec3 N = normalize(vN);
      vec3 V = normalize(cameraPosition - vW);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      vec3 col = mix(uDeep, uShallow, clamp(0.35 + vH*6.0, 0.0, 1.0));
      col = mix(col, uSky, 0.25 + fres*0.55);
      vec3 Hf = normalize(uSunDir + V);
      float spec = pow(max(dot(N, Hf), 0.0), 90.0) * 1.3;
      col += uSunCol * spec;
      col += vec3(0.85, 0.92, 1.0) * clamp(vH*12.0, 0.0, 0.30);
      float alpha = 0.92 * smoothstep(2.44, 2.1, d) + 0.05;
      gl_FragColor = vec4(col, alpha);
    }`
});
const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2, 84, 84), waterMat);
waterMesh.rotation.x = -Math.PI / 2;
waterMesh.position.y = WATER_Y;
waterMesh.renderOrder = 2;
scene.add(waterMesh);

const ripples = []; // {x,z,t0,amp}
function addRipple(x, z, amp, t) {
  ripples.push({ x, z, t0: t, amp });
  if (ripples.length > 24) ripples.shift();
}
function updateWater(t) {
  waterUniforms.uTime.value = t;
  const arr = waterUniforms.uRipples.value;
  for (let i = 0; i < 24; i++) {
    const r = ripples[i];
    if (r && t - r.t0 < 3.6) arr[i].set(r.x, r.z, r.t0, r.amp);
    else arr[i].set(0, 0, -99, 0);
  }
}

// scatter: rocks, grass, acacia trees
(function scatter() {
  const rnd = mulberry32(9090);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7264, roughness: 0.95 });
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU, r = 5 + rnd() * 14;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - M0.x, z - M0.z) < 3) continue;
    const geo = new THREE.IcosahedronGeometry(0.35 + rnd() * 0.55, 1);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const n = 0.75 + 0.5 * noiseB.fbm(p.getX(k) * 2 + i, p.getZ(k) * 2);
      p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * 0.7, p.getZ(k) * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.set(x, groundHeight(x, z) + 0.12, z);
    m.rotation.y = rnd() * TAU;
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  const gGeo = new THREE.PlaneGeometry(0.62, 0.5);
  gGeo.translate(0, 0.25, 0);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * TAU, r = 4.2 + rnd() * 16;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = groundHeight(x, z);
    const s = 0.6 + rnd() * 0.9;
    const g1 = new THREE.Mesh(gGeo, grassMat);
    g1.position.set(x, y, z); g1.rotation.y = rnd() * TAU; g1.scale.setScalar(s);
    const g2 = g1.clone(); g2.rotation.y += Math.PI / 2;
    scene.add(g1, g2);
  }
  // acacia trees
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6d5138, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a6b39, roughness: 1 });
  const trees = [[12.5, -9.5, 1.15], [-15.5, -12.0, 0.95], [14, 6.5, 0.8]];
  for (const [tx, tz, ts] of trees) {
    const gy = groundHeight(tx, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * ts, 0.24 * ts, 3.4 * ts, 7), trunkMat);
    trunk.position.set(tx, gy + 1.7 * ts, tz);
    trunk.rotation.z = (rnd() - 0.5) * 0.24;
    trunk.castShadow = true;
    scene.add(trunk);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * ts, 0.12 * ts, 1.6 * ts, 6), trunkMat);
    br.position.set(tx + 0.5 * ts, gy + 3.1 * ts, tz + 0.2 * ts);
    br.rotation.z = -0.7;
    br.castShadow = true;
    scene.add(br);
    for (let k = 0; k < 4; k++) {
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.5 * ts, 12, 8), leafMat);
      canopy.scale.y = 0.32;
      canopy.position.set(tx + (rnd() - 0.5) * 2.6 * ts, gy + (3.6 + rnd() * 0.8) * ts, tz + (rnd() - 0.5) * 2.6 * ts);
      canopy.castShadow = true;
      scene.add(canopy);
    }
  }
})();

// ============================== 5. giraffe rig ==============================
function limbGeo(rBottom, rTop, len, seg) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, len, seg || 10, 1);
  geo.translate(0, len / 2, 0);
  return geo;
}
const _up = new THREE.Vector3(0, 1, 0);
function quatToDir(out, dir) {
  return out.setFromUnitVectors(_up, dir);
}

function buildGiraffe(P, mats) {
  const root = new THREE.Group();
  scene.add(root);
  const parts = { root };

  // body
  const body = new THREE.Group(); root.add(body); parts.body = body;
  const addBody = (geo, x, y, z, sx, sy, sz, mat) => {
    const m = new THREE.Mesh(geo, mat || mats.coat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    m.castShadow = true;
    body.add(m); return m;
  };
  const sph = new THREE.SphereGeometry(1, 20, 14);
  addBody(sph, 0, 0, 0, P.bodyW * 0.5, P.bodyD * 0.5, P.bodyLen * 0.52);           // barrel
  addBody(sph, 0, -0.02, P.bodyLen * 0.36, P.bodyW * 0.47, P.bodyD * 0.52, P.bodyLen * 0.30); // chest
  addBody(sph, 0, 0.03, -P.bodyLen * 0.42, P.bodyW * 0.40, P.bodyD * 0.44, P.bodyLen * 0.28); // rump
  addBody(sph, 0, P.bodyD * 0.28, P.bodyLen * 0.30, P.bodyW * 0.34, P.bodyD * 0.30, P.bodyLen * 0.26); // shoulder blend

  // neck segments
  const n1 = new THREE.Group(); root.add(n1); parts.neck1 = n1;
  const n1m = new THREE.Mesh(limbGeo(P.neckR0, P.neckR1, P.neckL1, 12), mats.coat);
  n1m.castShadow = true; n1.add(n1m);
  const n2 = new THREE.Group(); root.add(n2); parts.neck2 = n2;
  const n2m = new THREE.Mesh(limbGeo(P.neckR1, P.neckR2, P.neckL2, 12), mats.coat);
  n2m.castShadow = true; n2.add(n2m);
  const neckJoint = new THREE.Mesh(new THREE.SphereGeometry(P.neckR1 * 1.06, 12, 10), mats.coat);
  neckJoint.castShadow = true; n2.add(neckJoint);

  // head (local +Z forward, +Y up)
  const head = new THREE.Group(); root.add(head); parts.head = head;
  const hl = P.headLen, hw = P.headW;
  const skullLen = hl * 0.46;
  const skull = new THREE.Mesh(sph, mats.coat);
  skull.position.set(0, 0.04, skullLen * 0.40);
  skull.scale.set(hw * 0.62, hw * 0.68, skullLen * 0.70);
  skull.castShadow = true; head.add(skull);
  const muzzle = new THREE.Mesh(limbGeo(hw * 0.52, hw * 0.38, hl * 0.55, 10), mats.coat);
  muzzle.rotation.x = Math.PI / 2; // +Y -> +Z
  muzzle.position.set(0, -0.03, skullLen * 0.68);
  muzzle.castShadow = true; head.add(muzzle);
  const jaw = new THREE.Group(); jaw.position.set(0, -hw * 0.26, skullLen * 0.52); head.add(jaw); parts.jaw = jaw;
  const jawM = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.56, hw * 0.30, hl * 0.52), mats.coat);
  jawM.position.set(0, -hw * 0.12, hl * 0.26);
  jawM.castShadow = true; jaw.add(jawM);
  const tongue = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.30, 0.035, 0.26), mats.tongue);
  tongue.position.set(0, -hw * 0.20, hl * 0.28);
  jaw.add(tongue); parts.tongue = tongue;
  // eyes
  const eyeGeo = new THREE.SphereGeometry(hw * 0.17, 10, 8);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, mats.eye);
    e.position.set(s * hw * 0.52, 0.12, skullLen * 0.50);
    head.add(e);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(hw * 0.055, 6, 5), mats.glint);
    glint.position.set(s * hw * 0.57, 0.16, skullLen * 0.58);
    head.add(glint);
  }
  // ears
  parts.ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * hw * 0.38, 0.17, skullLen * 0.10);
    const em = new THREE.Mesh(sph, mats.coat);
    em.scale.set(hw * 0.30, hw * 0.10, hw * 0.46);
    em.position.set(s * hw * 0.26, 0.0, -hw * 0.10);
    em.castShadow = true;
    ear.add(em);
    ear.rotation.z = s * 1.0;
    ear.rotation.x = -0.30;
    head.add(ear);
    parts.ears.push(ear);
  }
  // ossicones
  for (const s of [-1, 1]) {
    const o = new THREE.Group();
    o.position.set(s * P.headW * 0.14, 0.24, skullLen * 0.42);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * P.oscScale, 0.03 * P.oscScale, P.oscH, 7), mats.coat);
    st.position.y = P.oscH / 2; st.castShadow = true; o.add(st);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045 * P.oscScale * (P.oscFuzz ? 1.25 : 1), 8, 6), mats.dark);
    knob.position.y = P.oscH + 0.02; knob.castShadow = true; o.add(knob);
    head.add(o);
  }
  // nostrils
  for (const s of [-1, 1]) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.022 * hw * 3, 6, 5), mats.dark);
    n.position.set(s * hw * 0.16, 0.06, skullLen * 0.68 + hl * 0.55);
    head.add(n);
  }
  // chin beard
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 6), mats.dark);
  beard.position.set(0, -hw * 0.40, skullLen * 0.72);
  beard.rotation.x = 0.5;
  head.add(beard);

  // mane tufts along neck
  parts.mane = [];
  const maneN = P.maneN;
  for (let i = 0; i < maneN; i++) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.030 * P.maneScale, 0.11 * P.maneScale, 5), mats.dark);
    t.castShadow = true;
    root.add(t);
    parts.mane.push({ mesh: t, s: (i + 0.5) / maneN });
  }

  // tail (chain extends along local +Y; group +Y is aimed along tail dir, i.e. downward)
  parts.tail = [];
  let parent = root;
  const segs = P.tailSegs;
  for (let i = 0; i < segs.length; i++) {
    const grp = new THREE.Group();
    parent.add(grp);
    if (i > 0) grp.position.y = segs[i - 1].len;
    const m = new THREE.Mesh(limbGeo(segs[i].r * 0.8, segs[i].r, segs[i].len, 8), mats.coat);
    m.castShadow = true;
    grp.add(m);
    parts.tail.push(grp);
    parent = grp;
  }
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(P.tailTuft, 8, 6), mats.dark);
  tuft.scale.y = 1.5; tuft.position.y = segs[segs.length - 1].len + P.tailTuft * 0.6;
  tuft.castShadow = true;
  parent.add(tuft);

  // legs
  parts.legs = [];
  for (let i = 0; i < 4; i++) {
    const up = new THREE.Group(); root.add(up);
    const upm = new THREE.Mesh(limbGeo(P.legR1, P.legR0, P.legL1, 10), mats.legUp);
    upm.castShadow = true; up.add(upm);
    const lo = new THREE.Group(); root.add(lo);
    const lom = new THREE.Mesh(limbGeo(P.legR2, P.legR1, P.legL2, 8), mats.legLow);
    lom.castShadow = true; lo.add(lom);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(P.legR1 * 1.12, 10, 8), mats.legUp);
    knee.castShadow = true; lo.add(knee);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(P.hoofR * 0.86, P.hoofR, P.hoofH, 10), mats.hoof);
    hoof.position.y = P.legL2 + P.hoofH * 0.48;
    hoof.castShadow = true;
    lo.add(hoof);
    parts.legs.push({ up, lo, hoof });
  }
  return parts;
}

// two-bone IK: knee position
const _d = new THREE.Vector3(), _p = new THREE.Vector3(), _dd = new THREE.Vector3();
function solveTwoBone(H, F, L1, L2, pole, outK) {
  _dd.subVectors(F, H);
  const d = _dd.length();
  const dmin = Math.abs(L1 - L2) + 1e-4, dmax = L1 + L2 - 1e-4;
  const dc = clamp(d, dmin, dmax);
  _dd.normalize();
  _p.copy(pole).addScaledVector(_dd, -pole.dot(_dd));
  if (_p.lengthSq() < 1e-8) { _p.set(0, 1, 0); _p.addScaledVector(_dd, -_dd.y); }
  _p.normalize();
  const a = (L1 * L1 - L2 * L2 + dc * dc) / (2 * dc);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  outK.copy(H).addScaledVector(_dd, a).addScaledVector(_p, h);
  return { dist: d, over: d > dmax };
}

// ============================== 6. giraffe parameters ==============================
const ADULT = {
  name: "mother",
  standH: 3.5, bodyLen: 2.5, bodyW: 1.08, bodyD: 1.18,
  neckL1: 1.45, neckL2: 1.30, neckR0: 0.27, neckR1: 0.21, neckR2: 0.16,
  headLen: 0.95, headW: 0.36, oscH: 0.16, oscScale: 1.0, oscFuzz: false,
  legL1: 1.55, legL2: 1.62, legR0: 0.165, legR1: 0.105, legR2: 0.070,
  hoofH: 0.16, hoofR: 0.105,
  tailSegs: [{ len: 0.46, r: 0.075 }, { len: 0.40, r: 0.062 }, { len: 0.38, r: 0.05 }],
  tailTuft: 0.15,
  stride: 1.55, stance: 0.62, lift: 0.26,
  maneN: 15, maneScale: 1.0,
  sideF: 0.42, sideH: 0.40, frontZ: 0.95, backZ: -0.92
};
const CALF = {
  name: "calf",
  standH: 1.85, bodyLen: 1.55, bodyW: 0.72, bodyD: 0.82,
  neckL1: 0.72, neckL2: 0.58, neckR0: 0.17, neckR1: 0.135, neckR2: 0.10,
  headLen: 0.66, headW: 0.28, oscH: 0.09, oscScale: 0.8, oscFuzz: true,
  legL1: 0.78, legL2: 0.82, legR0: 0.095, legR1: 0.062, legR2: 0.045,
  hoofH: 0.10, hoofR: 0.068,
  tailSegs: [{ len: 0.26, r: 0.05 }, { len: 0.22, r: 0.042 }, { len: 0.20, r: 0.034 }],
  tailTuft: 0.095,
  stride: 0.62, stance: 0.58, lift: 0.15,
  maneN: 10, maneScale: 0.7,
  sideF: 0.28, sideH: 0.27, frontZ: 0.58, backZ: -0.56
};

const matsAdult = {
  coat: new THREE.MeshStandardMaterial({ map: ADULT_COAT, bumpMap: furBump, bumpScale: 0.22, roughness: 0.85 }),
  legUp: new THREE.MeshStandardMaterial({ map: ADULT_LEG_UP, bumpMap: furBump, bumpScale: 0.22, roughness: 0.85 }),
  legLow: new THREE.MeshStandardMaterial({ map: ADULT_LEG_LOW, bumpMap: furBump, bumpScale: 0.18, roughness: 0.8 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2b1a0e, roughness: 0.9 }),
  hoof: new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.55 }),
  eye: new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.15 }),
  glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  tongue: new THREE.MeshStandardMaterial({ color: 0xb06a6a, roughness: 0.7 })
};
const matsCalf = {
  coat: new THREE.MeshStandardMaterial({ map: CALF_COAT, bumpMap: furBump, bumpScale: 0.25, roughness: 0.9 }),
  legUp: new THREE.MeshStandardMaterial({ map: CALF_LEG_UP, bumpMap: furBump, bumpScale: 0.25, roughness: 0.9 }),
  legLow: new THREE.MeshStandardMaterial({ map: CALF_LEG_LOW, bumpMap: furBump, bumpScale: 0.2, roughness: 0.85 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.9 }),
  hoof: new THREE.MeshStandardMaterial({ color: 0x2a1d13, roughness: 0.55 }),
  eye: new THREE.MeshStandardMaterial({ color: 0x140e09, roughness: 0.15 }),
  glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  tongue: new THREE.MeshStandardMaterial({ color: 0xb87474, roughness: 0.7 })
};

const mother = { P: ADULT, parts: buildGiraffe(ADULT, matsAdult), walker: null };
const calf = { P: CALF, parts: buildGiraffe(CALF, matsCalf), walker: null };
initWalker(mother, Math.atan2(fM1.x, fM1.z), M0);
initWalker(calf, Math.atan2(calfFaceCW.x, calfFaceCW.z), C0);

// ============================== 7. giraffe controller ==============================
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _K = new THREE.Vector3(), _H = new THREE.Vector3(), _Ft = new THREE.Vector3();
const _e = new THREE.Euler();

function initWalker(g, startYaw, startPos) {
  const P = g.P;
  g.walker = {
    phase: 0, standTime: 0,
    legs: [0, 1, 2, 3].map(() => ({
      anchor: new THREE.Vector3(), newAnchor: new THREE.Vector3(),
      plantFrom: new THREE.Vector3(),
      settleT0: -1, settleFrom: new THREE.Vector3(), settleTo: new THREE.Vector3(),
      phPrev: 0, swinging: false
    }))
  };
  g.yaw = startYaw;
  const fx = Math.sin(startYaw), fz = Math.cos(startYaw);
  const rx = Math.cos(startYaw), rz = -Math.sin(startYaw);
  g.footWorld = [null, null, null, null];
  for (let i = 0; i < 4; i++) {
    const side = (i % 2 === 0 ? 1 : -1);
    const front = i < 2;
    const a = g.walker.legs[i].anchor;
    a.set(
      startPos.x + fx * (front ? P.frontZ : P.backZ) + rx * side * (front ? P.sideF : P.sideH),
      0,
      startPos.z + fz * (front ? P.frontZ : P.backZ) + rz * side * (front ? P.sideF : P.sideH)
    );
    a.y = groundHeight(a.x, a.z);
    g.footWorld[i] = a.clone();
  }
  g.headDirPrev = null;
  g.prevFootPos = null;
}

// set body transform; expose basis + attach points
function setBody(g, pos, yaw, pitch, roll, heightFactor) {
  const P = g.P, parts = g.parts;
  g.yaw = yaw;
  _f.set(Math.sin(yaw), 0, Math.cos(yaw));
  _r.set(Math.cos(yaw), 0, -Math.sin(yaw));
  _u.set(0, 1, 0);
  const bodyY = pos.y + P.standH * heightFactor - P.bodyD * 0.42;
  parts.body.position.set(pos.x, bodyY, pos.z);
  _e.set(pitch, yaw, roll, "YXZ");
  parts.body.quaternion.setFromEuler(_e);
  parts.body.updateMatrixWorld(true);
  g.f = _f.clone(); g.r = _r.clone(); g.u = _u.clone();
  g.bodyPos = new THREE.Vector3(pos.x, bodyY, pos.z);
  // attach points (hip/shoulder)
  g.hips = [
    parts.body.localToWorld(new THREE.Vector3(P.sideF, P.bodyD * 0.10, P.frontZ)),
    parts.body.localToWorld(new THREE.Vector3(-P.sideF, P.bodyD * 0.10, P.frontZ)),
    parts.body.localToWorld(new THREE.Vector3(P.sideH, P.bodyD * 0.05, P.backZ)),
    parts.body.localToWorld(new THREE.Vector3(-P.sideH, P.bodyD * 0.05, P.backZ))
  ];
  g.neckBase = parts.body.localToWorld(new THREE.Vector3(0, P.bodyD * 0.34, P.bodyLen * 0.40));
  g.tailBase = parts.body.localToWorld(new THREE.Vector3(0, P.bodyD * 0.18, -P.bodyLen * 0.50));
}

const LEG_POLE = [
  new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, -1),  // front: elbow backward
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)     // hind: stifle forward
];

function applyLegs(g, feet, t) {
  const P = g.P, parts = g.parts;
  g.feetState = feet;
  const maxReach = P.legL1 + P.legL2 + P.hoofH * 0.5;
  for (let i = 0; i < 4; i++) {
    const foot = feet[i]; // {pos:Vector3, stance:bool, swing:bool}
    const hip = g.hips[i];
    // clamp foot target into leg reach so segments never stretch/gap
    _d.subVectors(foot.pos, hip);
    const dl = _d.length();
    if (dl > maxReach) { foot.pos.copy(hip).addScaledVector(_d.divideScalar(dl), maxReach); }
    const pole = _v.copy(LEG_POLE[i]).applyQuaternion(parts.body.quaternion);
    // hoof axis: flat when planted, along leg when swinging
    const hoofUp = _v2.set(0, 1, 0);
    let ft = _Ft.copy(foot.pos).addScaledVector(hoofUp, P.hoofH);
    for (let it = 0; it < 2; it++) {
      const res = solveTwoBone(hip, ft, P.legL1, P.legL2, pole, _K);
      const dir = _v3.subVectors(ft, _K).normalize();
      const blend = foot.swing ? 1.0 : (foot.stance ? 0.0 : 0.5);
      hoofUp.set(0, 1, 0).lerp(dir, blend).normalize();
      ft.copy(foot.pos).addScaledVector(hoofUp, P.hoofH);
      if (it === 0) g.legOver = res.over;
    }
    const leg = parts.legs[i];
    // upper: hip -> knee
    leg.up.position.copy(hip);
    quatToDir(_q, _v3.subVectors(_K, hip).normalize());
    leg.up.quaternion.copy(_q);
    // lower: knee -> fetlock
    leg.lo.position.copy(_K);
    quatToDir(_q, _v3.subVectors(ft, _K).normalize());
    leg.lo.quaternion.copy(_q);
    // hoof world orientation: flat when planted
    const desired = _q2.identity();
    if (foot.swing) desired.copy(_q);
    leg.hoof.quaternion.copy(_q).invert().multiply(desired);
    // keep hoof world pos at foot
    g.footWorld = g.footWorld || [null, null, null, null];
    g.footWorld[i] = foot.pos.clone();
  }
}

const _nA = new THREE.Vector3(), _nB = new THREE.Vector3(), _nC = new THREE.Vector3(), _nD = new THREE.Vector3();
function applyNeck(g, aim, headPitch) {
  const P = g.P, parts = g.parts;
  const B = g.neckBase;
  // clamp aim into neck+head reach
  _nA.subVectors(aim, B);
  const al = _nA.length();
  const maxReach = (P.neckL1 + P.neckL2 + P.headLen * 0.82) * 0.985;
  if (al > maxReach) _nA.multiplyScalar(maxReach / al);
  const aimC = _nB.copy(B).add(_nA);
  // iterate head direction estimate
  let headDir = g.headDirPrev ? g.headDirPrev.clone() : new THREE.Vector3(0, 1, 0);
  const tipTarget = _nC.copy(aimC);
  for (let it = 0; it < 2; it++) {
    tipTarget.copy(aimC).addScaledVector(headDir, -P.headLen * 0.82);
    const pole = _nD.copy(g.u).addScaledVector(g.f, -0.25).normalize();
    const res = solveTwoBone(B, tipTarget, P.neckL1, P.neckL2, pole, _K);
    g.neckOver = res.over;
    parts.neck1.position.copy(B);
    quatToDir(_q, _nA.subVectors(_K, B).normalize());
    parts.neck1.quaternion.copy(_q);
    parts.neck2.position.copy(_K);
    headDir = _nA.subVectors(tipTarget, _K).normalize().clone();
    quatToDir(_q, headDir);
    parts.neck2.quaternion.copy(_q);
  }
  g.headDirPrev = headDir;
  // head group at end of neck2
  const tip = _nA.copy(_K).addScaledVector(headDir, P.neckL2);
  parts.head.position.copy(tip);
  const zA = headDir.clone();
  const xA = new THREE.Vector3().crossVectors(_up, zA);
  if (xA.lengthSq() < 1e-6) xA.set(1, 0, 0); else xA.normalize();
  const yA = new THREE.Vector3().crossVectors(zA, xA).normalize();
  const m = new THREE.Matrix4().makeBasis(xA, yA, zA);
  parts.head.quaternion.setFromRotationMatrix(m);
  if (headPitch) parts.head.quaternion.multiply(_q2.setFromEuler(_e.set(headPitch, 0, 0)));
  parts.head.updateMatrixWorld(true);
  // muzzle tip world
  g.muzzleTip = parts.head.localToWorld(new THREE.Vector3(0, -g.P.headW * 0.1, g.P.headLen * 1.02));
  // mane tufts along neck centerline (dorsal side)
  const mane = parts.mane;
  for (const mt of mane) {
    const s = mt.s;
    let px, py, pz, dx, dy, dz;
    if (s < 0.52) {
      const k = s / 0.52;
      px = lerp(B.x, _K.x, k); py = lerp(B.y, _K.y, k); pz = lerp(B.z, _K.z, k);
      dx = _K.x - B.x; dy = _K.y - B.y; dz = _K.z - B.z;
    } else {
      const k = (s - 0.52) / 0.48;
      px = lerp(_K.x, tip.x, k); py = lerp(_K.y, tip.y, k); pz = lerp(_K.z, tip.z, k);
      dx = tip.x - _K.x; dy = tip.y - _K.y; dz = tip.z - _K.z;
    }
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    // dorsal = component of body-up perpendicular to neck dir; fallback to -f when neck vertical
    let ax = g.u.x - dx * (g.u.x * dx + g.u.y * dy + g.u.z * dz);
    let ay = g.u.y - dy * (g.u.x * dx + g.u.y * dy + g.u.z * dz);
    let az = g.u.z - dz * (g.u.x * dx + g.u.y * dy + g.u.z * dz);
    let alen = Math.hypot(ax, ay, az);
    if (alen < 0.25) { ax = -g.f.x + g.u.x * 0.3; ay = g.u.y * 0.3; az = -g.f.z; alen = Math.hypot(ax, ay, az); }
    ax /= alen; ay /= alen; az /= alen;
    const rr = lerp(P.neckR0, P.neckR2, s) * 0.9;
    mt.mesh.position.set(px + ax * rr, py + ay * rr, pz + az * rr);
    quatToDir(_q, _nD.set(ax, ay, az));
    mt.mesh.quaternion.copy(_q);
  }
}

function applyTail(g, swish, lift) {
  const parts = g.parts;
  const bq = parts.body.quaternion;
  // local-space tail direction: down, swung side-to-side, lifted/back for stumbles
  const local = _v.set(0.30 * Math.sin(swish * 2.0), -1.0, -0.45 - 1.1 * lift).normalize();
  const dir = _v2.copy(local).applyQuaternion(bq);
  parts.tail[0].position.copy(g.tailBase);
  quatToDir(_q, dir);
  parts.tail[0].quaternion.copy(_q);
  for (let i = 1; i < parts.tail.length; i++) {
    const l2 = _v3.set(
      0.30 * Math.sin(swish * 2.0 + i * 0.9),
      -1.0,
      -0.45 - 1.1 * lift + 0.25 * Math.sin(swish * 2.4 + i)
    ).normalize().applyQuaternion(bq);
    parts.tail[i].quaternion.copy(parts.tail[i - 1].quaternion).invert().multiply(quatToDir(_q2, l2));
  }
}

function applyExtras(g, cmd) {
  const parts = g.parts;
  parts.jaw.rotation.x = cmd.jawOpen || 0;
  const tl = cmd.tongueOut || 0;
  parts.tongue.scale.z = tl > 0.001 ? 1 + tl * 6 : 0.001;
  parts.tongue.position.z = g.P.headLen * 0.26 + tl * 0.5;
  parts.tongue.visible = tl > 0.001;
  const ears = parts.ears;
  ears[0].rotation.z = 1.0 + (cmd.earL || 0);
  ears[1].rotation.z = -1.0 - (cmd.earR || 0);
  ears[0].rotation.x = -0.30 + (cmd.earLx || 0);
  ears[1].rotation.x = -0.30 + (cmd.earRx || 0);
}

// ============================== 8. walkers / foot placement ==============================
function walkerStep(g, t, dt, speed, rootPos, overrides) {
  const P = g.P, W = g.walker;
  const feet = [];
  const standing = speed < 0.05;
  if (standing) {
    W.standTime += dt;
    if (W.standTime > 0.25) {
      // snap all planted where they are
      for (let i = 0; i < 4; i++) {
        const lg = W.legs[i];
        if (g.footWorld && g.footWorld[i]) lg.anchor.copy(g.footWorld[i]);
        lg.anchor.y = groundHeight(lg.anchor.x, lg.anchor.z);
        lg.swinging = false;
      }
      W.phase = 0;
    }
  } else {
    W.standTime = 0;
    const cycle = P.stride / Math.max(speed, 0.05);
    W.phase += dt / cycle;
  }
  const cycle = P.stride / Math.max(speed, 0.05);
  const stanceT = P.stance * cycle;
  if (standing && W.standTime <= dt * 1.5 && g.footWorld) {
    // first standing frame: freeze anchors where feet actually are (no teleport/slip);
    // legs frozen mid-swing get a short smooth final step
    for (let i = 0; i < 4; i++) {
      const lg = W.legs[i];
      if (g.footWorld[i]) {
        if (lg.swinging) {
          lg.settleT0 = t; lg.settleFrom.copy(g.footWorld[i]); lg.settleTo.copy(lg.newAnchor);
        } else {
          lg.anchor.copy(g.footWorld[i]); lg.anchor.y = groundHeight(g.footWorld[i].x, g.footWorld[i].z);
        }
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const lg = W.legs[i];
    const side = (i % 2 === 0 ? 1 : -1);
    const front = i < 2;
    const ph = frac(W.phase + (i < 2 ? 0 : 0.5));
    let pos = _v.set(0, 0, 0), stance = true, swing = false;
    const ov = overrides ? overrides[i] : null;
    if (ov) {
      pos.copy(ov.pos);
      stance = false; swing = true;
      lg.swinging = false;
      if (lg.settleT0 >= 0 && t >= lg.settleT0 + 0.25) lg.settleT0 = -1; // override supersedes mini-settle
      if (ov.planted) { lg.anchor.copy(pos); lg.anchor.y = groundHeight(pos.x, pos.z); lg.plantFrom.copy(pos); }
    } else if (standing || W.standTime > 0) {
      if (lg.settleT0 >= 0) {
        const k = sstep(lg.settleT0, lg.settleT0 + 0.25, t);
        pos.lerpVectors(lg.settleFrom, lg.settleTo, k);
        pos.y = groundHeight(pos.x, pos.z) + 0.06 * Math.sin(Math.PI * k);
        stance = k < 1; swing = k < 1;
        if (k >= 1) {
          lg.settleT0 = -1; lg.swinging = false;
          lg.anchor.copy(lg.settleTo); lg.anchor.y = groundHeight(lg.settleTo.x, lg.settleTo.z);
          lg.plantFrom.copy(lg.settleTo);
        }
      } else {
        pos.copy(lg.anchor);
        stance = true;
      }
    } else {
      if (ph < lg.phPrev && !ov) { // wrapped: plant before the branch reads the anchor
        lg.anchor.copy(lg.newAnchor);
        lg.swinging = false;
      }
      if (ph < P.stance) {
        pos.copy(lg.anchor);
        stance = true;
        lg.swinging = false;
      } else {
        if (!lg.swinging) {
          lg.swinging = true;
          lg.newAnchor.copy(rootPos)
            .addScaledVector(g.f, speed * stanceT * 0.5 + 0.14)
            .addScaledVector(g.r, side * (front ? P.sideF : P.sideH) * 1.0);
          lg.newAnchor.y = groundHeight(lg.newAnchor.x, lg.newAnchor.z);
          lg.plantFrom = lg.anchor.clone();
        }
        const s = sstep(0, 1, (ph - P.stance) / (1 - P.stance));
        pos.lerpVectors(lg.plantFrom, lg.newAnchor, s);
        pos.y = groundHeight(pos.x, pos.z) + P.lift * Math.sin(Math.PI * s);
        stance = false; swing = true;
      }
    }
    lg.phPrev = ph;
    pos.y = Math.max(pos.y, groundHeight(pos.x, pos.z));
    if (g.prevFootPos && g.prevFootPos[i] && !ov) {
      const jump = Math.hypot(pos.x - g.prevFootPos[i].x, pos.z - g.prevFootPos[i].z);
      if (jump > 0.3) {
        diag.jumpAt = { t: +t.toFixed(2), leg: i, jump: +jump.toFixed(2),
          from: [g.prevFootPos[i].x.toFixed(2), g.prevFootPos[i].z.toFixed(2)],
          to: [pos.x.toFixed(2), pos.z.toFixed(2)],
          ph: +ph.toFixed(2), stance, swing,
          anchor: [lg.anchor.x.toFixed(2), lg.anchor.z.toFixed(2)],
          newAnchor: [lg.newAnchor.x.toFixed(2), lg.newAnchor.z.toFixed(2)],
          plantFrom: [lg.plantFrom.x.toFixed(2), lg.plantFrom.z.toFixed(2)],
          speed: +speed.toFixed(2) };
      }
    }
    g.prevFootPos = g.prevFootPos || [null, null, null, null];
    g.prevFootPos[i] = pos.clone();
    feet.push({ pos: pos.clone(), stance, swing, override: !!ov });
  }
  return feet;
}

// ============================== 9. drips ==============================
const drips = [];
const dripGeo = new THREE.SphereGeometry(0.026, 8, 6);
const dripMat = new THREE.MeshStandardMaterial({ color: 0xcfe8ee, roughness: 0.1, transparent: true, opacity: 0.85 });
for (let i = 0; i < 36; i++) {
  const m = new THREE.Mesh(dripGeo, dripMat);
  m.visible = false;
  scene.add(m);
  drips.push({ mesh: m, active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0 });
}
let dripAcc = 0;
function spawnDrip(pos, vel) {
  for (const d of drips) {
    if (!d.active) {
      d.active = true; d.life = 0;
      d.pos.copy(pos);
      d.vel.copy(vel);
      d.mesh.visible = true;
      return;
    }
  }
}
function updateDrips(dt, t) {
  for (const d of drips) {
    if (!d.active) continue;
    d.life += dt;
    d.vel.y -= 8.6 * dt;
    d.pos.addScaledVector(d.vel, dt);
    const inWater = Math.hypot(d.pos.x, d.pos.z) < WATER_R - 0.1;
    if (inWater && d.pos.y <= WATER_Y + 0.03) {
      addRipple(d.pos.x, d.pos.z, 0.30, t);
      d.active = false; d.mesh.visible = false;
      continue;
    }
    if (d.pos.y <= groundHeight(d.pos.x, d.pos.z) + 0.02 || d.life > 2.6) {
      d.active = false; d.mesh.visible = false;
      continue;
    }
    d.mesh.position.copy(d.pos);
    const sp = d.vel.length();
    d.mesh.scale.set(1, 1 + Math.min(sp * 0.10, 1.4), 1);
  }
}

// ============================== 10. director (timeline) ==============================
const DT = 1 / 60;
let simTime = 0;

function planPos(plan, t) {
  // returns {x,z, speed, face}
  for (const seg of plan) {
    if (t >= seg.t0 && t < seg.t1) {
      if (seg.type === "walk") {
        const s = sstep(seg.t0, seg.t1, t);
        const x = lerp(seg.a.x, seg.b.x, s), z = lerp(seg.a.z, seg.b.z, s);
        const eps = 0.016;
        const s2 = sstep(seg.t0, seg.t1, Math.min(t + eps, seg.t1));
        const s1 = sstep(seg.t0, seg.t1, Math.max(t - eps, seg.t0));
        const vx = (lerp(seg.a.x, seg.b.x, s2) - lerp(seg.a.x, seg.b.x, s1)) / (2 * eps);
        const vz = (lerp(seg.a.z, seg.b.z, s2) - lerp(seg.a.z, seg.b.z, s1)) / (2 * eps);
        const speed = Math.hypot(vx, vz);
        const dx = seg.b.x - seg.a.x, dz = seg.b.z - seg.a.z;
        const l = Math.hypot(dx, dz) || 1;
        return { x, z, speed, fx: dx / l, fz: dz / l };
      }
      return { x: seg.at.x, z: seg.at.z, speed: 0, fx: seg.fx, fz: seg.fz };
    }
  }
  const last = plan[plan.length - 1];
  return { x: last.at ? last.at.x : last.b.x, z: last.at ? last.at.z : last.b.z, speed: 0, fx: last.fx || 1, fz: last.fz || 0 };
}

const motherPlan = [
  { t0: 0.0, t1: 1.0, type: "stand", at: M0, fx: fM1.x, fz: fM1.z },
  { t0: 1.0, t1: 6.0, type: "walk", a: M0, b: MW },
  { t0: 6.0, t1: 9.6, type: "stand", at: DRINK_ROOT, fx: fM1.x, fz: fM1.z },
  { t0: 9.6, t1: 10.1, type: "stand", at: DRINK_ROOT, fx: -fM1.x, fz: -fM1.z },
  { t0: 10.1, t1: 15.0, type: "walk", a: MW, b: M0 },
  { t0: 15.0, t1: 18.0, type: "stand", at: M0, fx: fM1.x, fz: fM1.z }
];
const calfPlan = [
  { t0: 0.0, t1: 1.8, type: "stand", at: C0, fx: calfFaceCW.x, fz: calfFaceCW.z },
  { t0: 1.8, t1: 7.6, type: "walk", a: C0, b: CW },
  { t0: 7.6, t1: 10.3, type: "stand", at: CW, fx: calfFaceM.x, fz: calfFaceM.z },
  { t0: 10.3, t1: 10.8, type: "stand", at: CW, fx: calfFaceBack.x, fz: calfFaceBack.z },
  { t0: 10.8, t1: 16.2, type: "walk", a: CW, b: C0 },
  { t0: 16.2, t1: 18.0, type: "stand", at: C0, fx: calfFaceCW.x, fz: calfFaceCW.z }
];

const diag = {
  t: 0,
  mother: { feet: [], body: null, muzzle: null, neckOver: false, legOver: false },
  calf: { feet: [], body: null, muzzle: null, neckOver: false, legOver: false },
  dist: 0, ripples: 0, drips: 0, slip: 0, pen: 0
};
const slipTrack = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(),
  new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];

function terrainOrient(x, z, fx, fz, rx, rz) {
  const P1 = 0.9;
  const hF = groundHeight(x + fx * P1, z + fz * P1);
  const hB = groundHeight(x - fx * P1, z - fz * P1);
  const hR = groundHeight(x + rx * P1, z + rz * P1);
  const hL = groundHeight(x - rx * P1, z - rz * P1);
  return {
    pitch: clamp((hB - hF) / (2 * P1), -0.16, 0.16),
    roll: clamp((hR - hL) / (2 * P1), -0.14, 0.14),
    avg: (hF + hB + hR + hL) / 4
  };
}

let lastRippleCount = 0;

function updateGiraffe(g, plan, t, dt, extra) {
  const P = g.P;
  const pp = planPos(plan, t);
  // yaw rate-limited toward facing
  const targetYaw = Math.atan2(pp.fx, pp.fz);
  let dyaw = targetYaw - g.yaw;
  while (dyaw > Math.PI) dyaw -= TAU;
  while (dyaw < -Math.PI) dyaw += TAU;
  const maxTurn = 4.0 * dt;
  g.yaw += clamp(dyaw, -maxTurn, maxTurn);
  const yaw = g.yaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);

  const terr = terrainOrient(pp.x, pp.z, fx, fz, rx, rz);
  const pos = new THREE.Vector3(pp.x, terr.avg, pp.z);

  // pose modifiers
  let heightFactor = 1, pitchExtra = 0, rollExtra = 0, yDrop = 0;
  let drinkM = 0;
  if (extra.drink) {
    drinkM = keys(t, extra.drink);
    heightFactor = 1 - 0.28 * drinkM;
    pitchExtra = 0.24 * drinkM;
  }
  if (extra.stumble) {
    const s = keys(t, extra.stumble.pitch);
    pitchExtra += s;
    yDrop += keys(t, extra.stumble.drop);
    heightFactor -= 0.10 * clamp(-yDrop, 0, 1);
  }
  // gait bob
  const speed = pp.speed;
  if (speed > 0.05) {
    const cyc = P.stride / speed;
    pitchExtra += 0.02 * Math.sin(TAU * 2 * g.walker.phase);
    pos.y += 0.03 * Math.sin(TAU * 2 * g.walker.phase + 1.2);
    rollExtra += 0.02 * Math.sin(TAU * g.walker.phase);
  }
  // idle breathing (loop-locked)
  pos.y += 0.012 * Math.sin(TAU * 6 * t / T_LOOP + (g === calf ? 2.1 : 0));

  pos.y += yDrop;
  setBody(g, pos, yaw, terr.pitch + pitchExtra, terr.roll + rollExtra, heightFactor);

  // foot overrides (scripted steps: splay / stumble fold+replant / settle)
  const overrides = extra.footOverrides || [null, null, null, null];
  const feet = walkerStep(g, t, dt, speed, pos, overrides);
  // drink splay handled via overrides; also blend stance width when standing & drinkM>0
  applyLegs(g, feet, t);

  // neck aim
  const L = P.neckL1 + P.neckL2;
  const carry = _v.copy(g.neckBase)
    .addScaledVector(g.f, L * 0.80)
    .addScaledVector(g.u, L * 0.78);
  carry.x += 0.05 * Math.sin(TAU * 2 * t / T_LOOP + 1.0);
  let aim = carry.clone();
  if (extra.drinkAim && drinkM > 0.001) {
    const lapBob = extra.lapBob ? extra.lapBob(t) : 0;
    const wa = _v2.set(extra.drinkAim.x, WATER_Y + 0.16 + lapBob, extra.drinkAim.z);
    aim.lerp(wa, drinkM);
  }
  if (extra.stumble && extra.stumble.neck) {
    const k = keys(t, extra.stumble.neck);
    aim.addScaledVector(g.f, L * 0.45 * k).addScaledVector(g.u, -L * 0.30 * k);
  }
  const headPitch = (extra.headPitch ? extra.headPitch(t) : 0);
  applyNeck(g, aim, headPitch);

  // tail / extras
  const swish = 0.22 * Math.sin(TAU * 3 * t / T_LOOP + (g === calf ? 1.3 : 0)) + (speed > 0.05 ? 0.12 * Math.sin(TAU * g.walker.phase) : 0);
  let tailLift = 0;
  if (extra.stumble && extra.stumble.tail) tailLift = keys(t, extra.stumble.tail);
  applyTail(g, swish, tailLift);

  let jawOpen = 0, tongueOut = 0;
  if (extra.jaw) {
    jawOpen = keys(t, extra.jaw);
    tongueOut = extra.tongue ? keys(t, extra.tongue) : 0;
  }
  let earL = 0, earR = 0;
  if (extra.ears) {
    earL = keys(t, extra.ears[0]);
    earR = keys(t, extra.ears[1]);
  }
  applyExtras(g, { jawOpen, tongueOut, earL, earR });

  return { speed, drinkM };
}

// mother/calf control curves
const motherDrinkM = [[0, 0], [6.0, 0], [6.7, 1], [8.4, 1], [9.1, 0], [18, 0]];
const motherJaw = [[0, 0], [6.8, 0], [7.0, 0.14], [8.3, 0.14], [8.7, 0], [18, 0]];
const motherTongue = [[0, 0], [6.8, 0], [7.0, 0.12], [8.3, 0.12], [8.7, 0], [18, 0]];
const calfStumble = {
  pitch: [[0, 0], [13.0, 0], [13.25, 0.40], [13.5, 0.30], [13.8, -0.10], [14.2, 0], [18, 0]],
  drop: [[0, 0], [13.0, 0], [13.3, -0.42], [13.6, -0.30], [13.9, 0.04], [14.2, 0], [18, 0]],
  neck: [[0, 0], [12.9, 0], [13.25, 1], [13.6, 0.8], [14.1, 0], [18, 0]],
  tail: [[0, 0], [13.0, 0], [13.3, 0.9], [13.7, 0.5], [14.2, 0], [18, 0]]
};
const calfStumbleFeet = [
  { leg: 0, t0: 13.0, t1: 13.45, kind: "fold", lift: 0.30 },
  { leg: 1, t0: 13.02, t1: 13.45, kind: "fold", lift: 0.30 },
  { leg: 0, t0: 13.45, t1: 13.95, kind: "replant", lift: 0.16 },
  { leg: 1, t0: 13.47, t1: 13.95, kind: "replant", lift: 0.16 }
];
const motherSplayFeet = [
  { leg: 0, t0: 6.1, t1: 6.75, kind: "splay", lift: 0.14 },
  { leg: 1, t0: 6.12, t1: 6.75, kind: "splay", lift: 0.14 }
];
// settle steps in the closing idle so feet rest exactly on the loop-start anchors
const motherSettleFeet = [
  { leg: 0, t0: 15.3, t1: 15.65, kind: "settle", lift: 0.10 },
  { leg: 1, t0: 15.6, t1: 15.95, kind: "settle", lift: 0.10 },
  { leg: 2, t0: 15.9, t1: 16.25, kind: "settle", lift: 0.10 },
  { leg: 3, t0: 16.2, t1: 16.55, kind: "settle", lift: 0.10 }
];
const calfSettleFeet = [
  { leg: 0, t0: 16.5, t1: 16.85, kind: "settle", lift: 0.08 },
  { leg: 1, t0: 16.8, t1: 17.15, kind: "settle", lift: 0.08 },
  { leg: 2, t0: 17.1, t1: 17.45, kind: "settle", lift: 0.08 },
  { leg: 3, t0: 17.4, t1: 17.75, kind: "settle", lift: 0.08 }
];

function lapBob(t) {
  const env = sstep(6.6, 6.8, t) * (1 - sstep(8.3, 8.5, t));
  return env * 0.09 * Math.sin(TAU * 2.1 * (t - 6.7));
}

let prevMuzzle = new THREE.Vector3();
let prevMuzzleT = -1;

function director(t, dt) {
  // ----- mother -----
  updateGiraffe(mother, motherPlan, t, dt, {
    drink: motherDrinkM,
    drinkAim: MT,
    lapBob,
    jaw: motherJaw,
    tongue: motherTongue,
    footOverrides: buildOverrideList(mother, motherSplayFeet.concat(motherSettleFeet), t),
    ears: [[
      [0, 0], [2.2, 0], [2.4, 0.5], [2.6, 0], [18, 0]
    ], [
      [0, 0], [7.0, 0], [7.2, 0.5], [7.4, 0], [18, 0]
    ]]
  });

  // ----- calf -----
  updateGiraffe(calf, calfPlan, t, dt, {
    stumble: calfStumble,
    footOverrides: buildOverrideList(calf, calfStumbleFeet.concat(calfSettleFeet), t),
    ears: [[
      [0, 0], [3.4, 0], [3.6, 0.5], [3.8, 0], [11.2, 0], [11.4, 0.5], [11.6, 0], [18, 0]
    ], [
      [0, 0], [5.2, 0], [5.4, 0.5], [5.6, 0], [16.4, 0], [16.6, 0.5], [16.8, 0], [18, 0]
    ]]
  });

  // ----- separation (lane-offset paths guarantee it; report distance) -----
  diag.dist = Math.hypot(mother.bodyPos.x - calf.bodyPos.x, mother.bodyPos.z - calf.bodyPos.z);

  // ----- ripples from drinking lapping -----
  const mtip = mother.muzzleTip;
  if (mtip && prevMuzzleT >= 0 && t > 6.6 && t < 8.5) {
    if (prevMuzzle.y > WATER_Y + 0.02 && mtip.y <= WATER_Y + 0.02) {
      addRipple(mtip.x, mtip.z, 1.0, t);
    }
  }

  // ----- drips from mother's mouth when lifting head -----
  if (mtip && t > 8.7 && t < 10.7) {
    const mv = _v.subVectors(mtip, prevMuzzle).divideScalar(Math.max(dt, 1e-4));
    dripAcc += dt * 9;
    while (dripAcc >= 1) {
      dripAcc -= 1;
      spawnDrip(mtip, new THREE.Vector3(mv.x * 0.4 + (Math.random() - 0.5) * 0.2, -0.25 + Math.random() * 0.1, mv.z * 0.4 + (Math.random() - 0.5) * 0.2));
    }
  } else {
    dripAcc = 0;
  }
  if (mtip) { prevMuzzle.copy(mtip); prevMuzzleT = t; }

  // diagnostics
  diag.t = t;
  diag.mother.body = mother.bodyPos.toArray();
  diag.calf.body = calf.bodyPos.toArray();
  diag.mother.muzzle = mother.muzzleTip ? mother.muzzleTip.toArray() : null;
  diag.calf.muzzle = calf.muzzleTip ? calf.muzzleTip.toArray() : null;
  diag.mother.neckOver = mother.neckOver; diag.calf.neckOver = calf.neckOver;
  diag.mother.legOver = mother.legOver; diag.calf.legOver = calf.legOver;
  if (mother.legOver || calf.legOver) {
    if (!diag.legOverAt) diag.legOverAt = { t: +t.toFixed(2), mother: mother.legOver, calf: calf.legOver };
  }
  diag.ripples = ripples.filter(r => t - r.t0 < 3.6).length;
  diag.drips = drips.filter(d => d.active).length;
  for (const [g, key] of [[mother, "mother"], [calf, "calf"]]) {
    const arr = [];
    for (let i = 0; i < 4; i++) {
      const fw = g.footWorld[i];
      const gh = groundHeight(fw.x, fw.z);
      arr.push({ p: fw.toArray(), stance: g.walker && true, contact: fw.y <= gh + 0.035, gap: +(fw.y - gh).toFixed(3) });
      // slip detection
      const st = slipTrack[key === "mother" ? i : i + 4];
      const contactNow = fw.y <= gh + 0.035;
      const ovActive = g.feetState && g.feetState[i] && g.feetState[i].override;
      if (key === "calf" && i === 3) {
        if (!diag.stDbg) diag.stDbg = [];
        diag.stDbg.push([+t.toFixed(2), +st.x.toFixed(2), +st.z.toFixed(2), st.w, +fw.x.toFixed(2), +fw.z.toFixed(2), +fw.y.toFixed(2), +gh.toFixed(2), contactNow ? 1 : 0, ovActive ? 1 : 0]);
        if (diag.stDbg.length > 400) diag.stDbg.shift();
      }
      if (contactNow && st.w > 0 && !ovActive && !(g.walker && g.walker.legs[i] && g.walker.legs[i].settleT0 >= 0) && t > 0.05 && (st.x !== 0 || st.z !== 0) && g.feetState && g.feetState[i] && g.feetState[i].stance) {
        const moved = Math.hypot(fw.x - st.x, fw.z - st.z);
        if (moved > 1e-3) diag.slip = Math.max(diag.slip, moved);
        if (moved > 0.4) diag.slipAt = { t: +t.toFixed(2), key, leg: i, moved: +moved.toFixed(2), from: [st.x.toFixed(2), st.z.toFixed(2)], to: [fw.x.toFixed(2), fw.z.toFixed(2)] };
        else if (moved > 0.008 && !diag.slipSmall) diag.slipSmall = { t: +t.toFixed(2), key, leg: i, moved: +moved.toFixed(3) };
      }
      if (contactNow && st.w > 0 && t > 0.05 && (st.x !== 0 || st.z !== 0)) {
        const dd = Math.hypot(fw.x - st.x, fw.z - st.z);
        if (dd > 0.5) diag.stJump = { t: +t.toFixed(2), key, leg: i, dd: +dd.toFixed(2), from: [st.x.toFixed(2), st.z.toFixed(2)], to: [fw.x.toFixed(2), fw.z.toFixed(2)], gap: +(fw.y - gh).toFixed(3) };
      }
      if (contactNow) st.set(fw.x, 0, fw.z, 1); else st.w = 0;
      diag.pen = Math.max(diag.pen, gh - fw.y);
    }
    diag[key].feet = arr;
  }
}
// override list builder (endpoints from previous-frame body frame)
function buildOverrideList(g, defs, t) {
  const out = [];
  for (const s of defs) {
    if (t < s.t0 || t >= s.t1) continue;
    const side = (s.leg % 2 === 0 ? 1 : -1);
    const from = g.footWorld && g.footWorld[s.leg] ? g.footWorld[s.leg].clone() : new THREE.Vector3();
    const lift = s.lift || 0;
    const kind = s.kind;
    let to;
    if (kind === "splay") {
      to = new THREE.Vector3().copy(g.bodyPos).addScaledVector(g.f, g.P.frontZ * 1.02).addScaledVector(g.r, side * 0.62);
      to.y = groundHeight(to.x, to.z);
    } else if (kind === "fold") {
      to = new THREE.Vector3().copy(g.bodyPos).addScaledVector(g.f, g.P.frontZ * 0.45).addScaledVector(g.r, side * 0.30);
      to.y = groundHeight(to.x, to.z) + 0.30;
    } else if (kind === "settle") {
      const side2 = (s.leg % 2 === 0 ? 1 : -1);
      const front = s.leg < 2;
      to = new THREE.Vector3().copy(g.bodyPos)
        .addScaledVector(g.f, front ? g.P.frontZ : g.P.backZ)
        .addScaledVector(g.r, side2 * (front ? g.P.sideF : g.P.sideH));
      to.y = groundHeight(to.x, to.z);
    } else {
      to = new THREE.Vector3().copy(g.bodyPos).addScaledVector(g.f, g.P.frontZ * 0.95).addScaledVector(g.r, side * 0.40);
      to.y = groundHeight(to.x, to.z);
    }
    const k = sstep(s.t0, s.t1 - 0.10, t);
    const p = from.clone().lerp(to, k);
    if (kind === "fold") p.y = lerp(from.y, to.y, k);
    else p.y = groundHeight(p.x, p.z) + lift * Math.sin(Math.PI * k);
    out[s.leg] = { pos: p, planted: t >= s.t1 - 0.12 };
  }
  return out;
}

// ============================== 11. camera / controls ==============================
const orb = {
  theta: 0.72, phi: 1.25, dist: 11.5,
  target: new THREE.Vector3(-2.6, 1.9, 1.5),
  vTheta: 0, vPhi: 0
};
function updateCamera() {
  orb.theta += orb.vTheta; orb.phi += orb.vPhi;
  orb.vTheta *= 0.88; orb.vPhi *= 0.88;
  orb.phi = clamp(orb.phi, 0.14, 1.50);
  orb.dist = clamp(orb.dist, 6, 42);
  const sp = Math.sin(orb.phi), cp = Math.cos(orb.phi);
  camera.position.set(
    orb.target.x + orb.dist * sp * Math.sin(orb.theta),
    orb.target.y + orb.dist * cp,
    orb.target.z + orb.dist * sp * Math.cos(orb.theta)
  );
  const minY = groundHeight(camera.position.x, camera.position.z) + 0.4;
  if (camera.position.y < minY) camera.position.y = minY;
  camera.lookAt(orb.target);
}
let dragging = false, lastX = 0, lastY = 0;
renderer.domElement.addEventListener("pointerdown", e => { dragging = true; lastX = e.clientX; lastY = e.clientY; renderer.domElement.style.cursor = "grabbing"; });
window.addEventListener("pointerup", () => { dragging = false; renderer.domElement.style.cursor = "grab"; });
window.addEventListener("pointermove", e => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  orb.theta -= dx * 0.0035;
  orb.phi -= dy * 0.0035;
});
renderer.domElement.addEventListener("wheel", e => {
  e.preventDefault();
  orb.dist *= Math.exp(e.deltaY * 0.0011);
}, { passive: false });

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================== 12. main loop ==============================
// full frame function used by loop & tests
function fullStep(dt, doRender) {
  simTime += dt;
  const t = simTime % T_LOOP;
  director(t, dt);
  updateWater(t);
  updateDrips(dt, t);
  updateCamera();
  if (doRender !== false) renderer.render(scene, camera);
}

let lastNow = performance.now();
let paused = false;
function loop() {
  const now = performance.now();
  let dt = (now - lastNow) / 1000;
  lastNow = now;
  dt = clamp(dt, 0.001, 0.05);
  if (!paused) fullStep(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ============================== 13. test hooks ==============================
window.__app = {
  reset() {
    simTime = 0;
    initWalker(mother, Math.atan2(fM1.x, fM1.z), M0);
    initWalker(calf, Math.atan2(calfFaceCW.x, calfFaceCW.z), C0);
    ripples.length = 0;
    for (const d of drips) { d.active = false; d.mesh.visible = false; }
    prevMuzzleT = -1;
    dripAcc = 0;
    diag.slip = 0; diag.pen = 0; diag.slipAt = null; diag.slipSmall = null; diag.stJump = null; diag.jumpAt = null; diag.legOverAt = null;
    for (const s of slipTrack) s.set(0, 0, 0, 0);
  },
  tick(dt) { fullStep(dt, false); },
  setPaused(p) { paused = !!p; },
  render() { renderer.render(scene, camera); },
  seekTo(t) {
    this.reset();
    const n = Math.max(1, Math.round(t / DT));
    for (let i = 0; i < n; i++) fullStep(DT, false);
  },
  diag: diag,
  girls: { mother, calf },
  three: { scene, camera, renderer, THREE }
};
window.__errors = [];
window.addEventListener("error", e => { window.__errors.push(String(e.message)); });

})();