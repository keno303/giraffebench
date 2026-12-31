import { THREE } from "three";

const ANIM_DURATION = 18; // seconds for full loop
const RADIUS = 2.4;       // hole radius (m)
const HOLE_CENTER = { x: -2.0, z: 0.9 };
const WATER_Y = -0.42;    // water surface y

// ============================================================ helpers ===========================================================
function lerp(a, b, t) { return a + (b - a) * Math.min(1, Math.max(0, t)); }
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function easeInOut(u, a, b) { const x = clamp((u - a) / (b - a), 0, 1); return a + (b - a) * (x * x * (3 - x) / 3); }

// ============================================================ textures ===========================================================
function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  return new THREE.CanvasTexture(canvas);
}

function giraffeHideCanvas() {
  return makeCanvasTexture(512, 512, function (ctx) {
    ctx.fillStyle = "#e9d7b3"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 480; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const r = 6 + Math.random() * 32;
      ctx.fillStyle = "rgba(193,107,45,0.85)";
      ctx.beginPath();
      ctx.ellipse(x, y, r * (0.6 + Math.random()), r * (0.75 - Math.random() * 0.2), Math.random() * Math.PI, 0);
      ctx.fill();
    }
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      ctx.strokeStyle = "rgba(96,46,17,0.55)"; ctx.lineWidth = 2 + Math.random() * 3;
      ctx.beginPath(); ctx.moveTo(x - 3, y - 1); ctx.lineTo(x + 3, y + 1); ctx.stroke();
    }
  });
}

function calfHideCanvas() {
  return makeCanvasTexture(512, 512, function (ctx) {
    ctx.fillStyle = "#d8c09a"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 360; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const r = 4 + Math.random() * 18;
      ctx.fillStyle = "rgba(197,163,101,0.55)";
      ctx.beginPath();
      ctx.ellipse(x, y, r * (0.7 + Math.random()), r * (0.6 - Math.random() * 0.2), Math.random() * Math.PI, 0);
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      ctx.strokeStyle = "rgba(134,86,47,0.45)"; ctx.lineWidth = 2 + Math.random() * 3;
      ctx.beginPath(); ctx.moveTo(x - 4, y - 1); ctx.lineTo(x + 4, y + 1); ctx.stroke();
    }
  });
}

function groundTextureCanvas() {
  return makeCanvasTexture(512, 512, function (ctx) {
    ctx.fillStyle = "#734f2c"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      ctx.fillStyle = "rgba(124,78,37,0.5)";
      ctx.beginPath(); ctx.arc(x, y, 4 + Math.random() * 6, 0); ctx.fill();
    }
    for (let i = 0; i < 180; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      ctx.fillStyle = "rgba(38,40,10,0.6)";
      ctx.beginPath(); ctx.arc(x, y, 5 + Math.random() * 5, 0); ctx.fill();
    }
    for (let i = 0; i < 120; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      ctx.fillStyle = "rgba(97,63,28,0.45)";
      ctx.beginPath(); ctx.arc(x, y, 2 + Math.random() * 4); ctx.fill();
    }
  });

// ============================================================ ground geometry ==================================================
function createGroundMesh() {
  const geom = new THREE.BufferGeometry();
  const W = 96, H = 96;
  const positions = new Float32Array(W * H * 3);
  const uv = new Float32Array(W * H * 2);
  const indices = [];

  for (let i = 0; i < W * H; i++) {
    const col = i % W;
    const row = Math.floor(i / W);
    const x = -6 + col * (12 / W);
    const z = -1.5 + row * (3 / H);
    const r = Math.sqrt((x - HOLE_CENTER.x) * (x - HOLE_CENTER.x) + (z - HOLE_CENTER.z) * (z - HOLE_CENTER.z));
    const norm = clamp((r - RADIUS) / (RADIUS * 0.7), -1, 1); // smoothstep from RADIUS to RADIUS*0.7
    let y = -0.85 * norm;
    y += (Math.sin(x * 12.67) + Math.sin(z * 9.42)) * 0.13;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    uv[i * 2] = Math.max(0, (x + 6) / 12);
    uv[i * 2 + 1] = Math.max(0, (z + 1.5) / 3);

    if (row < H - 1 && col < W - 1) {
      const i1 = row * W + col;
      const i2 = i1 + 1;
      const i3 = (row + 1) * W + col;
      const i4 = i3 + 1;
      indices.push(i1, i2, i3);
      indices.push(i2, i4, i3);
    }
  }

  geom.setAttribute("position", { array: positions, itemSize: 3 });
  geom.setAttribute("uv", { array: uv, itemSize: 2 });
  geom.index = new THREE.IndexGeometry(indices);

  const mat = new THREE.MeshStandardMaterial({ map: makeCanvasTexture(512, 512, groundTextureCanvas()), roughness: 0.85, metalness: 0.02 });
  return new THREE.Mesh(geom, mat);
}

// ============================================================ water geometry + ripple shader ==============================================
function createWaterSurface() {
  const geom = new THREE.BufferGeometry();
  const W = 48, H = 24;
  const positions = new Float32Array(W * H * 3);
  for (let i = 0; i < H * W; i++) {
    const row = Math.floor(i / H), col = i % H;
    positions[i * 3] = -1.7 + col * (3.4 / W);
    positions[i * 3 + 1] = WATER_Y;
    positions[i * 3 + 2] = -0.75 + row * (1.5 / H);
  }

  const idxArray = new Uint32Array((W - 1) * (H - 1) * 4);
  let k = 0;
  for (let row = 0; row < H - 1; row++) {
    for (let col = 0; col < W - 1; col++) {
      const i1 = row * W + col, i2 = i1 + 1, i3 = (row + 1) * W + col, i4 = i3 + 1;
      idxArray[k++] = i1; idxArray[k++] = i2; idxArray[k++] = i3;
      idxArray[k++] = i2; idxArray[k++] = i4; idxArray[k++] = i3;
    }
  }

  const geom2 = new THREE.BufferGeometry();
  geom2.setAttribute("position", { array: positions, itemSize: 3 });
  geom2.index = new THREE.IndexGeometry(idxArray);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRipplePos: { value: new THREE.Vector3(HOLE_CENTER.x, WATER_Y, HOLE_CENTER.z) },
      uAmplitude: { value: 0 }
    },
    vertexShader: `

uniform float uTime;
uniform vec3 uRipplePos;
uniform float uAmplitude;

void main() {
  float x = gl_in_vertex.x - (-1.7);
  float z = gl_in_vertex.z - (-0.75);
  float d1 = sqrt((x + 2.0) * (x + 2.0) + (z - 0.9) * (z - 0.9));

  float wave = sin(uTime * 0.9 + x * 2.2 + z * 3.4);
  float ripples = 0.0;
  if (uAmplitude > 0.0) {
    float dist = d1 - Math.max(0, 2.4 - uAmplitude * 0.5);
    if (dist >= 0 && dist <= 2.5) { ripples = wave; }
  }

  gl_out_color.rgb = vec3(0.02 + wave * 0.018, 0.30 + wave * 0.06, 0.75 + wave * 0.1);
}
`,
    fragmentShader: `

uniform float uTime;
uniform vec3 uRipplePos;
uniform float uAmplitude;

void main() {
  float x = gl_out_color.x - (-1.7);
  float z = gl_out_color.z - (-0.75);
  float d1 = sqrt((x + 2.0) * (x + 2.0) + (z - 0.9) * (z - 0.9));

  float wave = sin(uTime * 0.9 + x * 2.2 + z * 3.4);
  float ripples = 0.0;
  if (uAmplitude > 0.0) {
    float dist = d1 - Math.max(0, 2.4 - uAmplitude * 0.5);
    if (dist >= 0 && dist <= 2.5) { ripples = wave; }
  }

  gl_out_color.rgb = vec3(0.02 + wave * 0.018, 0.30 + wave * 0.06, 0.75 + wave * 0.1);
}
`,
    transparent: true, opacity: 1, side: THREE.DoubleSide
  });

  return new THREE.Mesh(geom2, mat);
}

// ============================================================ giraffe body (articulated legs) ============================================================
function buildGiraffeBody() {
  const body = new THREE.Group();
  const hideMap = giraffeHideCanvas();

  // Main body capsule
  const bodyMesh = new THREE.Mesh(new THREE.SphericalGeometry(1, 24, 28), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  bodyMesh.scale.set(0.55, 0.4, 0.35);
  bodyMesh.position.set(-0.15, -0.28, 0);
  body.add(bodyMesh);

  // Neck group (anchored so it rotates during drinking)
  const neck = new THREE.Group();
  neck.position.set(-0.62, 0.3, 0);
  body.add(neck);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.18, 1.2, 20, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  neckMesh.position.set(-0.1, -0.6, 0);
  body.add(neckMesh);

  // Head group
  const head = new THREE.Group();
  head.position.set(-0.62, 0.3, 0);
  body.add(head);

  // Eyes
  const eyeL = new THREE.Mesh(new THREE.SphericalGeometry(0.055, 10, 12), new THREE.MeshStandardMaterial({ color: "#331b0c", roughness: 0.55 }));
  eyeL.position.set(-0.09, -0.02, -0.07);
  head.add(eyeL);

  const eyeR = new THREE.Mesh(new THREE.SphericalGeometry(0.055, 10, 12), new THREE.MeshStandardMaterial({ color: "#331b0c", roughness: 0.55 }));
  eyeR.position.set(-0.09, -0.02, 0.07);
  head.add(eyeR);

  // Mouth group (opens during drinking)
  const mouth = new THREE.Group();
  const tongueMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.135, 14, 14), new THREE.MeshStandardMaterial({ color: "#8c5e2f", roughness: 0.6 }));
  tongueMesh.position.set(-0.07, -0.03, 0);
  mouth.add(tongueMesh);
  head.add(mouth);

  // Ears (long floppy ears)
  const earL = new THREE.Group();
  earL.position.set(0.16, 0.45, -0.30);
  earL.rotation.set(0, Math.PI * 0.75, -0.45);
  const earLMesh = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.08, 8, 20), new THREE.MeshStandardMaterial({ color: "#8d6a3d", roughness: 0.6 }));
  earL.add(earLMesh);
  head.add(earL);

  const earR = new THREE.Group();
  earR.position.set(-0.16, 0.45, -0.30);
  earR.rotation.set(0, -Math.PI * 0.75, -0.45);
  const earRMesh = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.08, 8, 20), new THREE.MeshStandardMaterial({ color: "#8d6a3d", roughness: 0.6 }));
  earR.add(earRMesh);
  head.add(earR);

  // Leg groups — articulated legs with hip rotation
  const frontL = new THREE.Group();
  frontL.position.set(-0.25, -0.45, -0.15); // left front hip

  const legLMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.9, 16, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  legLMesh.position.set(-0.25, -0.3, 0);
  legLMesh.rotation.x = Math.PI * 0.9; // forward-pointing hip bend
  frontL.add(legLMesh);

  const heelLMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: "#5a3c14", roughness: 0.7 }));
  heelLMesh.position.set(-0.25, -0.65, 0); // left front hoof
  frontL.add(heelLMesh);

  const backR = new THREE.Group();
  backR.position.set(-0.25, -0.45, 0.15); // right back hip

  const legRMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.9, 16, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  legRMesh.position.set(-0.25, -0.3, -0.3);
  legRMesh.rotation.x = Math.PI * 0.9; // forward-pointing hip bend
  backR.add(legRMesh);

  const heelRMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.12, 12, 8), new THREE.MeshStandardMaterial({ color: "#5a3c14", roughness: 0.7 }));
  heelRMesh.position.set(-0.25, -0.65, -0.3); // right back hoof
  backR.add(heelRMesh);

  body.add(frontL);
  body.add(backR);

  return { body: body, neck: neck, head: head, mouth: mouth, frontL: frontL, backR: backR };
}

// ============================================================ calf body (articulated legs) ===========================================================
function buildCalfBody() {
  const body = new THREE.Group();
  const hideMap = calfHideCanvas();

  // Main body capsule (smaller proportions than giraffe)
  const bodyMesh = new THREE.Mesh(new THREE.SphericalGeometry(1, 24, 28), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  bodyMesh.scale.set(0.36, 0.27, 0.22);
  bodyMesh.position.set(-0.15, -0.28, 0);
  body.add(bodyMesh);

  // Neck (shorter)
  const neck = new THREE.Group();
  neck.position.set(-0.25, 0.15, 0);
  body.add(neck);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.10, 0.45, 18, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  neckMesh.position.set(-0.05, -0.22, 0);
  body.add(neckMesh);

  // Head (smaller, different proportions from giraffe)
  const head = new THREE.Group();
  head.position.set(-0.25, 0.15, 0);
  body.add(head);

  // Eyes
  const eyeL = new THREE.Mesh(new THREE.SphericalGeometry(0.035, 10, 12), new THREE.MeshStandardMaterial({ color: "#331b0c", roughness: 0.55 }));
  eyeL.position.set(-0.06, -0.02, -0.07);
  head.add(eyeL);

  const eyeR = new THREE.Mesh(new THREE.SphericalGeometry(0.035, 10, 12), new THREE.MeshStandardMaterial({ color: "#331b0c", roughness: 0.55 }));
  eyeR.position.set(-0.06, -0.02, 0.07);
  head.add(eyeR);

  // Mouth (smaller)
  const mouth = new THREE.Group();
  const tongueMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.085, 14, 14), new THREE.MeshStandardMaterial({ color: "#8c5e2f", roughness: 0.6 }));
  tongueMesh.position.set(-0.05, -0.03, 0);
  mouth.add(tongueMesh);
  head.add(mouth);

  // Ears (shorter and more upright)
  const earL = new THREE.Group();
  earL.position.set(0.1, 0.30, -0.20);
  earL.rotation.set(0, Math.PI * 0.5, -0.2);
  const earLMesh = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.055, 8, 18), new THREE.MeshStandardMaterial({ color: "#8d6a3d", roughness: 0.6 }));
  earL.add(earLMesh);
  head.add(earL);

  const earR = new THREE.Group();
  earR.position.set(-0.1, 0.30, -0.20);
  earR.rotation.set(0, -Math.PI * 0.5, -0.2);
  const earRMesh = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.055, 8, 18), new THREE.MeshStandardMaterial({ color: "#8d6a3d", roughness: 0.6 }));
  earR.add(earRMesh);
  head.add(earR);

  // Leg groups — articulated legs with hip rotation
  const frontL = new THREE.Group();
  frontL.position.set(-0.15, -0.25, -0.12); // left front hip

  const legLMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.55, 14, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  legLMesh.position.set(-0.15, -0.2, 0);
  legLMesh.rotation.x = Math.PI * 0.9; // forward-pointing hip bend
  frontL.add(legLMesh);

  const heelLMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.08, 10, 6), new THREE.MeshStandardMaterial({ color: "#5a3c14", roughness: 0.7 }));
  heelLMesh.position.set(-0.15, -0.45, 0); // left front hoof
  frontL.add(heelLMesh);

  const backR = new THREE.Group();
  backR.position.set(-0.15, -0.25, 0.12); // right back hip

  const legRMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.55, 14, true), new THREE.MeshStandardMaterial({ map: hideMap, roughness: 0.65, metalness: 0 }));
  legRMesh.position.set(-0.15, -0.2, -0.3);
  legRMesh.rotation.x = Math.PI * 0.9; // forward-pointing hip bend
  backR.add(legRMesh);

  const heelRMesh = new THREE.Mesh(new THREE.SphericalGeometry(0.08, 10, 6), new THREE.MeshStandardMaterial({ color: "#5a3c14", roughness: 0.7 }));
  heelRMesh.position.set(-0.15, -0.45, -0.3); // right back hoof
  backR.add(heelRMesh);

  body.add(frontL);
  body.add(backR);

  return { body: body, neck: neck, head: head, mouth: mouth, frontL: frontL, backR: backR };
}

// ============================================================ pose functions ===========================================================
function getGiraffePose(t) {
  const start = 0.5; // giraffe walks in at t=0.5
  const arrive = 3.5; // arrives at waterhole at t=3.5
  const leave = 7.5; // leaves waterhole at t=7.5
  const end = ANIM_DURATION;

  if (t < arrive) {
    const p = clamp((t - start) / (arrive - start), 0);
    return { x: lerp(-1.0, HOLE_CENTER.x, p), z: lerp(1.6, HOLE_CENTER.z, p), facing: Math.PI * 0.95, walkPhase: Math.abs(Math.sin(t * 3)) };
  } else if (t < leave) {
    return { x: HOLE_CENTER.x, z: HOLE_CENTER.z, facing: Math.PI * 0.95, walkPhase: 0 }; // standing at waterhole
  } else {
    const p = clamp((t - leave) / (end - leave), 0);
    return { x: lerp(HOLE_CENTER.x, 3.0, p), z: lerp(HOLE_CENTER.z, 1.6, p), facing: Math.PI * 0.95, walkPhase: Math.abs(Math.sin(t * 3)) };
  }
}

function getCalfPose(t) {
  const giraffePose = getGiraffePose(t);
  return { x: giraffePose.x + 0.8, z: giraffePose.z - 0.3, facing: giraffePose.facing, walkPhase: giraffePose.walkPhase };
}

// ============================================================ water ripples ===========================================================
function getRippleAmplitude(t) {
  // Ripple triggered at t=3.2, peaks around t=4.5, fades out by t=6.8
  if (t < 3.2 || t > 6.8) return 0;
  const p = clamp((t - 3.2) / 3.6, 0);
  return Math.sin(p * Math.PI) * 0.15; // peak amplitude at ~0.15
}

// ============================================================ scene setup ===========================================================
const scene = new THREE.Scene();

// Sky texture (background)
scene.background = makeCanvasTexture(512, 512, function (ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#0d1428"); g.addColorStop(0.6, "#1e2a47"); g.addColorStop(1, "#3c5a87");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    ctx.fillStyle = "rgba(224,238,255,0.06)";
    ctx.beginPath(); ctx.arc(x, y, 1 + Math.random() * 2); ctx.fill();
  }
});

// Ground
const groundMesh = createGroundMesh();
scene.add(groundMesh);

// Water
const waterSurface = createWaterSurface();
waterSurface.position.set(-1.4, WATER_Y + 0.05, 0.6);
scene.add(waterSurface);

// Lighting
const sun = new THREE.PointLight(new THREE.Color("#ffffff"), 2.4, 20, 0.2, true);
sun.position.set(7, 13, -4);
sun.intensity = 0.5;
scene.add(sun);
sun.castShadow = false;

const ambient = new THREE.AmbientLight(new THREE.Color("#ffffff"), 0.9, 60, 2.0);
ambient.intensity = 0.35;
ambient.color = new THREE.Color("#e8d7b9");
scene.add(ambient);

// Giraffe group (adult giraffe parameters)
const giraffeBody = buildGiraffeBody();
// Calf group (calf proportions, not scaled copy of giraffe)
const calfBody = buildCalfBody();

// Camera
const camera = new THREE.PerspectiveCamera(55);
camera.position.set(0, 1.85, 0);
camera.lookAt(HOLE_CENTER.x, HOLE_CENTER.y, HOLE_CENTER.z);

// Scene elements
scene.add(giraffeBody.body);
scene.add(calfBody.body);

// Fog for depth of field
scene.fog = new THREE.Fog(new THREE.Color("#f3dbb8"), 2, 18);

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// Custom mouse orbit controls (no UI)
let yaw = 0, pitch = -0.35;
function applyCamera() {
  const r = 6;
  const x = HOLE_CENTER.x + Math.cos(yaw) * r;
  const y = Math.sin(pitch) * r; // distance from center along pitch direction
  const z = HOLE_CENTER.z - Math.sin(yaw) * r;
  camera.position.set(x, y, z);
  camera.lookAt(HOLE_CENTER.x, HOLE_CENTER.y, HOLE_CENTER.z);
}

function handleMove(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  const dx = (e.clientX - rect.left) * 0.2;
  const dy = (e.clientY - rect.top) * 0.2;
  yaw -= dx * 0.015;
  pitch -= dy * 0.015;
  applyCamera();
}

renderer.domElement.addEventListener("mousemove", handleMove);
applyCamera();

// ============================================================ droplet particle system ===========================================================
const DROPS = 12;               // total waterdroplets in the buffer
const DROP_RADIUS = 0.035;      // radius of each droplet (m)
const GRAVITY = -9.8;           // gravity (m/s²)
let dropSpawnCount = 0;        // number of droplets currently spawned
let dropTimer = 0;             // seconds since the last droplet was spawned

// Create the droplet meshes — all hidden at first
const drops = [];
for (let i = 0; i < DROPS; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(DROP_RADIUS, DROPS, 6), new THREE.MeshStandardMaterial({ color: "#c8d5f2", roughness: 0.1, metalness: 0.2 }));
  m.visible = false;
  scene.add(m);
  drops.push(m);
}

// Spawn one droplet from the mother's mouth at a moment of drinking
function spawnDropletAtMouth(mouthPos) {
  const i = dropSpawnCount % DROPS;
  const m = drops[i];
  // A slight horizontal offset so that the droplets scatter
  m.position.copy(mouthPos);
  m.position.x += (Math.random() - 0.5) * 0.1;
  m.position.z += (Math.random() - 0.5) * 0.1;
  m.velocities = new THREE.Vector3(0, 2.5, 0); // initial upward toss
  m.visible = true;
  dropSpawnCount++;
}

// Update all droplets with gravity and recycle them when they hit the water
function updateDroplet(dt) {
  const yTarget = WATER_Y + 0.15; // level where droplets meet the water
  for (let i = 0; i < DROPS; i++) {
    const m = drops[i];
    if (!m.visible) continue;
    const v = m.velocities || new THREE.Vector3();
    m.position.x += v.x * dt;
    m.position.y += (v.y + GRAVITY * dt) * dt; // gravity applied each frame
    m.position.z += v.z * dt;
    // recycle when the droplet reaches the water surface
    if (m.position.y <= yTarget) {
      m.visible = false;
    }
  }
}

// Number of droplets that should be spawned at time t (based on the drinking window)
function getDropletCount(t) {
  // Droplets fall from the mother's mouth while she is drinking (t ∈ [3.8, 6.5])
  if (t < 3.8 || t > 6.5) return 0;
  const p = clamp((t - 3.8) / (6.5 - 3.8), 0);
  return Math.floor(p * DROPS);
}

// ============================================================ animation loop ===========================================================
let elapsed = 0;

function tick(dt) {
  elapsed += dt;
  const t = (elapsed % ANIM_DURATION);

  // Update giraffe
  const giraffePose = getGiraffePose(t);
  giraffeBody.body.position.set(giraffePose.x, -0.85, giraffePose.z); // y fixed at body center height
  giraffeBody.body.rotation.set(0, Math.PI * 0.95, Math.min(1, easeInOut(t, ANIM_DURATION * 0.33, ANIM_DURATION * 0.51)) * -0.15); // pitch during drinking

  // Legs: front-left and back-right are "front" (rotated toward +X)
  if (giraffePose.walkPhase > 0.01) {
    giraffeBody.frontL.rotation.z = Math.PI * 0.9 + Math.sin(giraffePose.walkPhase * 5) * 0.25; // -pi/2 base -> rotate around z axis
    giraffeBody.backR.rotation.z = -Math.PI * 0.9 - Math.sin(giraffePose.walkPhase * 5) * 0.25; // +pi/2 base
  } else {
    giraffeBody.frontL.rotation.z = Math.PI * 0.9; // standing
    giraffeBody.backR.rotation.z = -Math.PI * 0.9;
  }

  // Head dip during drinking
  const drinkProgress = easeInOut(t, ANIM_DURATION * 0.33, ANIM_DURATION * 0.51);
  giraffeBody.head.rotation.x = -Math.PI * 0.25 * Math.min(1, drinkProgress);
  giraffeBody.mouth.position.set(-0.2, 0.5, 0.2); // adjust mouth for drinking

  // Droplets — spawn one every 0.3s while mother is lifting her head and drinking
  dropTimer += dt;
  if (dropTimer >= 0.3 && getDropletCount(t) > 0 && dropSpawnCount < DROPS) {
    const mouthPos = giraffeBody.mouth.position;
    spawnDropletAtMouth(mouthPos);
    dropTimer = 0;
  }
  updateDroplet(dt);

  // Update calf (follows giraffe with a lag)
  const calfPose = getCalfPose(t);

  // Calf stumble: falls forward during the drinking window, recovers by t ~ 7.2s
  const fallPeak = easeInOut(t, ANIM_DURATION * 0.25, ANIM_DURATION * 0.33);  // rises to peak at t = 6.0s
  const recovery  = easeInOut(t, ANIM_DURATION * 0.33, ANIM_DURATION * 0.39); // recovers back by t = 7.2s
  const calfStumbleAngle = Math.PI * 0.18 * (fallPeak - recovery);

  calfBody.body.position.set(calfPose.x, -0.68, calfPose.z);
  calfBody.body.rotation.set(0, calfPose.facing, -Math.PI * 0.35 - calfStumbleAngle); // slight pitch back

  if (calfPose.walkPhase > 0.01) {
    calfBody.frontL.rotation.y = Math.PI * 0.9 + Math.sin(calfPose.walkPhase * 4) * 0.25;
    calfBody.backR.rotation.y = -Math.PI * 0.9 - Math.sin(calfPose.walkPhase * 4) * 0.25;
  } else {
    calfBody.frontL.rotation.y = Math.PI * 0.9; // standing
    calfBody.backR.rotation.y = -Math.PI * 0.9;
  }

  // Water ripple
  waterSurface.position.set(-1.4, WATER_Y + 0.05, 0.6);
  const ripples = getRippleAmplitude(t);
  waterSurface.material.uniforms.uAmplitude.value = ripples;
  waterSurface.material.uniforms.uTime.value = elapsed;

  // Render
  renderer.render(scene, camera);
}

const clock = new THREE.Clock();
function frameLoop() {
  const dt = clock.getDelta();
  tick(dt);
  requestAnimationFrame(frameLoop);
}

frameLoop();