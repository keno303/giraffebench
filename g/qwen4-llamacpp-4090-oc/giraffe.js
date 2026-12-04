/* ============================================================================
 * Walking giraffe — Three.js (r149, UMD build, runs from file://, no server)
 *
 * Procedurally modelled giraffe with an articulated rig and a plausible
 * "pace" walking gait (giraffes move both legs on one side together).
 * Savanna environment: acacia trees, rocks, grass tufts, dirt path ring,
 * sky dome, fog, sun with shadows, circling birds.
 *
 * Controls: drag = orbit, wheel = zoom, C = chase/free camera, Space = pause.
 * ==========================================================================*/
(function () {
"use strict";

if (typeof THREE === "undefined") return; // error banner shown by index.html

// ----------------------------------------------------------------------------
// Small helpers
// ----------------------------------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

// Deterministic-ish PRNG so the scenery looks the same on every load
let _seed = 20261204;
function srnd() { _seed = (_seed * 1664525 + 1013904223) >>> 0; return _seed / 4294967296; }
function srand(a, b) { return a + srnd() * (b - a); }

// ----------------------------------------------------------------------------
// Renderer / scene / camera
// ----------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
document.getElementById("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG_COLOR = 0xd9dfd6;
scene.fog = new THREE.Fog(FOG_COLOR, 50, 210);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 900);

// ----------------------------------------------------------------------------
// Canvas textures (no external assets → works offline from file://)
// ----------------------------------------------------------------------------
function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")];
}

function canvasTexture(canvas, repeatX, repeatY) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeatX) t.repeat.set(repeatX, repeatY || repeatX);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

// Irregular polygon blob (a giraffe coat patch)
function patch(ctx, cx, cy, r, color) {
  const n = 8 + Math.floor(srnd() * 4);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.72 + srnd() * 0.5);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 0.9;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function patchColor() {
  const tones = ["#7a4a1e", "#6f4218", "#835126", "#754620", "#8a5a2b"];
  return tones[Math.floor(srnd() * tones.length)];
}

// Full-body coat: cream base with brown patches
function coatCanvas(size, count, rMin, rMax, baseTop, baseBottom) {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, baseTop || "#d9b877");
  g.addColorStop(1, baseBottom || baseTop || "#d9b877");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    patch(ctx, srnd() * size, srnd() * size, srand(rMin, rMax), patchColor());
  }
  return c;
}

// Leg coat: patches concentrated at the top, fading to plain cream "socks"
function legCanvas() {
  const [c, ctx] = makeCanvas(256, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.00, "#cf9f5e");
  g.addColorStop(0.38, "#d9b877");
  g.addColorStop(0.62, "#e3d2a8");
  g.addColorStop(1.00, "#e6d8b4");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 26; i++) {
    const y = Math.pow(srnd(), 1.8) * 300; // bias towards the top
    patch(ctx, srnd() * 256, y, srand(9, 26), patchColor());
  }
  return c;
}

// integer repeats → seamless tiling on the wrapped body/neck geometry
const coatTex  = canvasTexture(coatCanvas(512, 90, 13, 32), 2, 2);
const neckTex  = canvasTexture(coatCanvas(512, 64, 11, 26), 2, 3);
const legTex   = canvasTexture(legCanvas());
legTex.wrapS = legTex.wrapT = THREE.ClampToEdgeWrapping;

// Ground: dry savanna grass with noise
function groundCanvas() {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = "#b3a271";
  ctx.fillRect(0, 0, 512, 512);
  const tones = ["#a89a63", "#bfae7c", "#9d945e", "#c6b888", "#8f8a55", "#b7a86e"];
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = tones[Math.floor(srnd() * tones.length)];
    ctx.globalAlpha = 0.25 + srnd() * 0.5;
    const x = srnd() * 512, y = srnd() * 512;
    ctx.fillRect(x, y, 1 + srnd() * 3, 1 + srnd() * 2);
  }
  // sparse darker grass dashes
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 900; i++) {
    ctx.strokeStyle = srnd() > 0.5 ? "#7d7a48" : "#c9bd8d";
    ctx.lineWidth = 1;
    const x = srnd() * 512, y = srnd() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + srand(-2, 2), y - srand(2, 5));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return c;
}
const groundTex = canvasTexture(groundCanvas(), 46, 46);

// Dirt path texture
function dirtCanvas() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#b59a6d";
  ctx.fillRect(0, 0, 256, 256);
  const tones = ["#a98f63", "#c0a678", "#9c855c", "#bfa87e"];
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = tones[Math.floor(srnd() * tones.length)];
    ctx.globalAlpha = 0.3 + srnd() * 0.5;
    ctx.fillRect(srnd() * 256, srnd() * 256, 1 + srnd() * 3, 1 + srnd() * 2);
  }
  ctx.globalAlpha = 1;
  return c;
}
const dirtTex = canvasTexture(dirtCanvas(), 8, 1);

// Sky dome gradient
function skyCanvas() {
  const [c, ctx] = makeCanvas(16, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, "#3f74b5");
  g.addColorStop(0.45, "#7fb0d8");
  g.addColorStop(0.78, "#c3d9e8");
  g.addColorStop(1.0, "#e8e4d2");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  return c;
}

// ----------------------------------------------------------------------------
// Materials
// ----------------------------------------------------------------------------
const MAT = {
  coat:   new THREE.MeshStandardMaterial({ map: coatTex, roughness: 0.92, metalness: 0 }),
  neck:   new THREE.MeshStandardMaterial({ map: neckTex, roughness: 0.92, metalness: 0 }),
  leg:    new THREE.MeshStandardMaterial({ map: legTex,  roughness: 0.9,  metalness: 0 }),
  belly:  new THREE.MeshStandardMaterial({ color: 0xdcc79b, roughness: 0.95 }),
  hoof:   new THREE.MeshStandardMaterial({ color: 0x2c2118, roughness: 0.55, metalness: 0.05 }),
  dark:   new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 }),
  tuft:   new THREE.MeshStandardMaterial({ color: 0x33261a, roughness: 1.0 }),
  eye:    new THREE.MeshStandardMaterial({ color: 0x140d07, roughness: 0.15, metalness: 0.1 }),
  eyeShine: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  nostril: new THREE.MeshStandardMaterial({ color: 0x241812, roughness: 0.8 }),
  innerEar: new THREE.MeshStandardMaterial({ color: 0xc9a183, roughness: 0.9 }),
  trunk:  new THREE.MeshStandardMaterial({ color: 0x6d4c2f, roughness: 1.0 }),
  leaf:   new THREE.MeshStandardMaterial({ color: 0x5c6f33, roughness: 1.0 }),
  leaf2:  new THREE.MeshStandardMaterial({ color: 0x4c5f2b, roughness: 1.0 }),
  rock:   new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 1.0 }),
  grass:  new THREE.MeshStandardMaterial({ color: 0xa8a35e, roughness: 1.0 }),
  bird:   new THREE.MeshBasicMaterial({ color: 0x2a2a30, side: THREE.DoubleSide }),
  hill:   new THREE.MeshStandardMaterial({ color: 0x9aa77e, roughness: 1.0 }),
};

// ----------------------------------------------------------------------------
// Mesh factory
// ----------------------------------------------------------------------------
function mesh(geo, mat, parent, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  if (x !== undefined) m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
const sphere = (r, w, h) => new THREE.SphereGeometry(r, w || 20, h || 16);
const cyl = (rt, rb, h, s) => new THREE.CylinderGeometry(rt, rb, h, s || 10);

// ----------------------------------------------------------------------------
// The giraffe
// ----------------------------------------------------------------------------
// Units ≈ metres. Model faces +Z. Overall: ~5 m tall, ~4 m long.
const NECK_TILT = 0.62;      // neck pitch from vertical (rad)
const NECK_LEN = 2.4;
const HIP_Y = 2.40;          // hip joint height
const THIGH_LEN = 1.0;
const SHIN_LEN = 1.14;
const TORSO_Y = 2.55;

const giraffe = new THREE.Group();
scene.add(giraffe);

const torso = new THREE.Group();  // bobs / sways independently of the legs
torso.position.y = TORSO_Y;
giraffe.add(torso);

// --- trunk -----------------------------------------------------------------
{
  const body = mesh(sphere(1, 26, 20), MAT.coat, torso, 0, 0, -0.1);
  body.scale.set(0.95, 0.9, 1.45);

  const hump = mesh(sphere(1, 20, 16), MAT.coat, torso, 0, 0.38, 0.8); // shoulder hump
  hump.scale.set(0.72, 0.7, 0.85);

  const rump = mesh(sphere(1, 20, 16), MAT.coat, torso, 0, 0.08, -1.15);
  rump.scale.set(0.8, 0.78, 0.85);

  const belly = mesh(sphere(1, 18, 14), MAT.belly, torso, 0, -0.42, -0.15); // lighter underside
  belly.scale.set(0.8, 0.55, 1.2);

  const neckBase = mesh(sphere(0.5, 16, 12), MAT.coat, torso, 0, 0.42, 1.1);
  neckBase.scale.set(0.9, 1.0, 1.0);
}

// --- neck + head ------------------------------------------------------------
const neckPivot = new THREE.Group();
neckPivot.position.set(0, 0.5, 1.05);
neckPivot.rotation.x = NECK_TILT;
torso.add(neckPivot);

{
  const neck = mesh(cyl(0.17, 0.31, NECK_LEN, 12), MAT.neck, neckPivot, 0, NECK_LEN / 2, 0);
  neck.scale.z = 0.86; // slightly flattened front-to-back, like a real neck

  // mane along the back edge of the neck
  const mane = mesh(new THREE.BoxGeometry(0.07, NECK_LEN * 0.96, 0.16), MAT.dark, neckPivot, 0, NECK_LEN / 2, -0.24);
  mane.rotation.x = 0.05;
}

const headPivot = new THREE.Group();
headPivot.position.set(0, NECK_LEN, 0);
headPivot.rotation.x = -NECK_TILT - 0.25; // world pitch ≈ -0.25: muzzle slightly down
neckPivot.add(headPivot);

const earL = new THREE.Group(), earR = new THREE.Group();
{
  // skull
  const skull = mesh(sphere(0.26, 18, 14), MAT.coat, headPivot, 0, 0.05, 0.18);
  skull.scale.set(0.75, 0.82, 1.05);

  // muzzle
  const muzzle = mesh(cyl(0.115, 0.165, 0.46, 12), MAT.coat, headPivot, 0, -0.03, 0.6);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.scale.x = 0.9;
  const noseTip = mesh(sphere(0.12, 14, 10), MAT.coat, headPivot, 0, -0.03, 0.82);
  noseTip.scale.set(0.9, 0.85, 0.7);

  // nostrils
  mesh(sphere(0.03, 8, 6), MAT.nostril, headPivot, 0.055, 0.05, 0.87);
  mesh(sphere(0.03, 8, 6), MAT.nostril, headPivot, -0.055, 0.05, 0.87);

  // jaw / chin
  const jaw = mesh(sphere(0.16, 14, 10), MAT.belly, headPivot, 0, -0.14, 0.42);
  jaw.scale.set(0.72, 0.55, 1.5);

  // eyes (with a tiny specular dot each)
  for (const s of [1, -1]) {
    const eye = mesh(sphere(0.062, 12, 10), MAT.eye, headPivot, 0.185 * s, 0.14, 0.16);
    eye.scale.set(0.75, 1, 1);
    mesh(sphere(0.016, 6, 5), MAT.eyeShine, headPivot, 0.215 * s, 0.17, 0.2);
    // brow ridge
    const brow = mesh(sphere(0.075, 10, 8), MAT.coat, headPivot, 0.175 * s, 0.21, 0.12);
    brow.scale.set(0.6, 0.5, 1.1);
  }

  // ossicones (horn-like knobs)
  for (const s of [1, -1]) {
    const og = new THREE.Group();
    og.position.set(0.09 * s, 0.26, 0.04);
    og.rotation.z = -0.18 * s;
    og.rotation.x = -0.1;
    headPivot.add(og);
    mesh(cyl(0.03, 0.038, 0.2, 8), MAT.coat, og, 0, 0.1, 0);
    const knob = mesh(sphere(0.052, 10, 8), MAT.dark, og, 0, 0.22, 0);
    knob.scale.y = 0.85;
  }

  // ears — pivot at the base so they can flick; point up-and-out
  for (const [grp, s] of [[earL, 1], [earR, -1]]) {
    grp.position.set(0.2 * s, 0.2, -0.02);
    grp.rotation.z = 0.9 * s;    // stick out and slightly up
    grp.rotation.y = 0.5 * s;
    headPivot.add(grp);
    const outer = mesh(sphere(0.15, 12, 8), MAT.coat, grp, 0.13 * s, 0, 0);
    outer.scale.set(1.5, 0.62, 0.9);
    const inner = mesh(sphere(0.11, 10, 8), MAT.innerEar, grp, 0.13 * s, 0.015, 0.02);
    inner.scale.set(1.25, 0.45, 0.7);
  }
}

// --- tail -------------------------------------------------------------------
const tailPivot = new THREE.Group();
tailPivot.position.set(0, 0.16, -1.52);
torso.add(tailPivot);
const tailMid = new THREE.Group();
{
  mesh(cyl(0.055, 0.042, 0.55, 8), MAT.coat, tailPivot, 0, -0.275, 0);
  tailMid.position.set(0, -0.55, 0);
  tailMid.rotation.x = 0.35;
  tailPivot.add(tailMid);
  mesh(cyl(0.042, 0.028, 0.5, 8), MAT.coat, tailMid, 0, -0.25, 0);
  const tuft = mesh(sphere(0.09, 10, 8), MAT.tuft, tailMid, 0, -0.56, 0);
  tuft.scale.set(1, 1.7, 1);
}

// --- legs --------------------------------------------------------------------
// hierarchy per leg: hip → knee → ankle(hoof). Two-segment leg with a knee
// joint; front knees fold forward, hind (hock-style) fold backward.
function buildLeg(side, front) {
  // side: +1 = giraffe left (+X), -1 = right. front: true/false
  const hip = new THREE.Group();
  hip.position.set(0.38 * side, HIP_Y, front ? 0.95 : -1.05);
  hip.rotation.z = -0.045 * side; // slight inward stance
  giraffe.add(hip);

  // thigh / upper leg
  const thigh = mesh(cyl(front ? 0.165 : 0.155, 0.095, THIGH_LEN, 10), MAT.leg, hip, 0, -THIGH_LEN / 2, 0);
  thigh.scale.z = 0.88;

  if (!front) {
    // muscular haunch on hind legs
    const haunch = mesh(sphere(0.3, 14, 12), MAT.coat, hip, 0, -0.22, -0.06);
    haunch.scale.set(0.62, 0.95, 0.95);
  } else {
    // shoulder blend
    const shoulder = mesh(sphere(0.26, 14, 12), MAT.coat, hip, 0, -0.08, -0.02);
    shoulder.scale.set(0.6, 0.9, 0.85);
  }

  const knee = new THREE.Group();
  knee.position.set(0, -THIGH_LEN, 0);
  hip.add(knee);
  mesh(sphere(0.085, 10, 8), MAT.leg, knee, 0, 0, 0.02); // joint cap

  const shin = mesh(cyl(0.068, 0.05, SHIN_LEN, 8), MAT.leg, knee, 0, -SHIN_LEN / 2, 0);
  shin.scale.z = 0.9;

  const ankle = new THREE.Group();
  ankle.position.set(0, -SHIN_LEN, 0);
  knee.add(ankle);

  // fetlock + cloven hooves (two halves)
  mesh(sphere(0.07, 10, 8), MAT.leg, ankle, 0, -0.01, 0);
  for (const s of [1, -1]) {
    const hoof = mesh(new THREE.BoxGeometry(0.075, 0.24, 0.19), MAT.hoof, ankle, 0.047 * s, -0.14, 0.02);
    hoof.rotation.y = 0.06 * s;
  }

  return { hip, knee, ankle, front, side };
}

const legs = [
  buildLeg(+1, true),   // left front
  buildLeg(-1, true),   // right front
  buildLeg(+1, false),  // left hind
  buildLeg(-1, false),  // right hind
];

// Giraffes "pace": the two legs on the same side swing nearly together,
// with the hind leg slightly offset. Phase offsets in radians.
const GAIT_OFFSET = [0, Math.PI + 0.18, 0.32, Math.PI + 0.5];

// ----------------------------------------------------------------------------
// Environment
// ----------------------------------------------------------------------------
// sky dome
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 16),
    new THREE.MeshBasicMaterial({ map: canvasTexture(skyCanvas()), side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(sky);
}

// ground
{
  const g = new THREE.Mesh(new THREE.CircleGeometry(380, 56), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }));
  g.rotation.x = -Math.PI / 2;
  g.receiveShadow = true;
  scene.add(g);
}

// worn dirt path ring the giraffe walks along
const PATH_RADIUS = 26;
{
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(PATH_RADIUS - 2.2, PATH_RADIUS + 2.2, 96),
    new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  ring.receiveShadow = true;
  scene.add(ring);
}

// acacia trees (flat-topped)
function acacia(x, z, s) {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  t.scale.setScalar(s);
  t.rotation.y = srand(0, Math.PI * 2);

  const trunkH = srand(4.5, 6.5);
  const trunk = mesh(cyl(0.16, 0.34, trunkH, 7), MAT.trunk, t, 0, trunkH / 2, 0);
  trunk.rotation.z = srand(-0.08, 0.08);

  // a couple of branches
  for (let i = 0; i < 2; i++) {
    const br = mesh(cyl(0.07, 0.13, srand(1.6, 2.6), 6), MAT.trunk, t, 0, trunkH * srand(0.72, 0.9), 0);
    br.rotation.z = srand(0.5, 0.9) * (i === 0 ? 1 : -1);
    br.position.x = 0.5 * (i === 0 ? 1 : -1);
  }

  // flat canopy: several squashed spheres
  const canopyY = trunkH + 0.3;
  const n = 4 + Math.floor(srnd() * 3);
  for (let i = 0; i < n; i++) {
    const leaf = mesh(sphere(1, 12, 8), srnd() > 0.5 ? MAT.leaf : MAT.leaf2, t,
      srand(-2.2, 2.2), canopyY + srand(-0.25, 0.45), srand(-2.0, 2.0));
    leaf.scale.set(srand(1.5, 2.6), srand(0.32, 0.5), srand(1.4, 2.4));
    leaf.castShadow = true;
  }
  scene.add(t);
}

// place trees away from the path ring
for (let i = 0; i < 14; i++) {
  const ang = srand(0, Math.PI * 2);
  const r = srnd() > 0.45 ? srand(38, 120) : srand(6, 16);
  acacia(Math.cos(ang) * r, Math.sin(ang) * r, srand(0.8, 1.5));
}

// rocks
for (let i = 0; i < 16; i++) {
  const ang = srand(0, Math.PI * 2);
  const r = srand(10, 90);
  const rock = mesh(new THREE.DodecahedronGeometry(srand(0.25, 1.1), 0), MAT.rock, scene,
    Math.cos(ang) * r, 0.1, Math.sin(ang) * r);
  rock.rotation.set(srnd() * 3, srnd() * 3, srnd() * 3);
  rock.scale.y = srand(0.5, 0.8);
}

// grass tufts
{
  const tuftGeo = new THREE.ConeGeometry(0.09, 0.5, 5);
  const tuftMat = MAT.grass;
  for (let i = 0; i < 220; i++) {
    const ang = srand(0, Math.PI * 2);
    const r = srand(4, 110);
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    const onPath = Math.abs(r - PATH_RADIUS) < 2.4;
    if (onPath) continue;
    const tuft = new THREE.Mesh(tuftGeo, tuftMat);
    tuft.position.set(x, 0.2, z);
    tuft.scale.set(srand(0.7, 1.6), srand(0.6, 1.5), srand(0.7, 1.6));
    tuft.rotation.y = srnd() * Math.PI;
    tuft.castShadow = true;
    scene.add(tuft);
  }
}

// distant hills for depth
for (let i = 0; i < 5; i++) {
  const ang = srand(0, Math.PI * 2);
  const r = srand(190, 260);
  const hill = mesh(sphere(1, 16, 12), MAT.hill, scene, Math.cos(ang) * r, -6, Math.sin(ang) * r);
  hill.scale.set(srand(50, 90), srand(18, 30), srand(40, 70));
  hill.castShadow = false;
  hill.receiveShadow = false;
}

// circling birds (two-triangle wings)
const birds = [];
{
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0,  0.9, 0.12, -0.15,  0.55, 0, 0.35,
  ], 3));
  wingGeo.computeVertexNormals();
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Group();
    const wl = new THREE.Mesh(wingGeo, MAT.bird);
    const wr = new THREE.Mesh(wingGeo, MAT.bird);
    wr.scale.x = -1;
    b.add(wl, wr);
    b.scale.setScalar(srand(0.8, 1.4));
    scene.add(b);
    birds.push({
      g: b, wl, wr,
      r: srand(28, 55), y: srand(16, 26), speed: srand(0.12, 0.22) * (srnd() > 0.5 ? 1 : -1),
      phase: srand(0, Math.PI * 2), flap: srand(5, 8),
    });
  }
}

// ----------------------------------------------------------------------------
// Lighting
// ----------------------------------------------------------------------------
scene.add(new THREE.HemisphereLight(0xbdd7f0, 0x8f7f55, 0.85));

const sun = new THREE.DirectionalLight(0xfff1d6, 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 160;
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(sun.target);

const fill = new THREE.DirectionalLight(0xcfe0ff, 0.3);
fill.position.set(-40, 30, -50);
scene.add(fill);

// ----------------------------------------------------------------------------
// Camera controls (minimal orbit + chase)
// ----------------------------------------------------------------------------
const ctrl = {
  target: new THREE.Vector3(PATH_RADIUS, 3, 0),
  yaw: Math.PI * 0.75,
  pitch: 0.32,
  dist: 16,
  chase: true,
  dragging: false,
  lastX: 0, lastY: 0,
};

const camLabel = document.getElementById("cam");
function updateCamLabel() { camLabel.textContent = "camera: " + (ctrl.chase ? "chase" : "free"); }

const dom = renderer.domElement;
dom.addEventListener("mousedown", (e) => {
  ctrl.dragging = true; ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
  ctrl.chase = false; updateCamLabel();
});
window.addEventListener("mouseup", () => { ctrl.dragging = false; });
window.addEventListener("mousemove", (e) => {
  if (!ctrl.dragging) return;
  ctrl.yaw -= (e.clientX - ctrl.lastX) * 0.005;
  ctrl.pitch = clamp(ctrl.pitch + (e.clientY - ctrl.lastY) * 0.004, 0.03, 1.35);
  ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
});
dom.addEventListener("wheel", (e) => {
  e.preventDefault();
  ctrl.dist = clamp(ctrl.dist * (1 + Math.sign(e.deltaY) * 0.12), 4, 120);
  ctrl.chase = false; updateCamLabel();
}, { passive: false });

// touch: one finger orbit, pinch zoom
let touchDist = 0;
dom.addEventListener("touchstart", (e) => {
  if (e.touches.length === 1) {
    ctrl.dragging = true; ctrl.lastX = e.touches[0].clientX; ctrl.lastY = e.touches[0].clientY;
  } else if (e.touches.length === 2) {
    touchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  }
  ctrl.chase = false; updateCamLabel();
}, { passive: true });
dom.addEventListener("touchmove", (e) => {
  e.preventDefault();
  if (e.touches.length === 1 && ctrl.dragging) {
    ctrl.yaw -= (e.touches[0].clientX - ctrl.lastX) * 0.005;
    ctrl.pitch = clamp(ctrl.pitch + (e.touches[0].clientY - ctrl.lastY) * 0.004, 0.03, 1.35);
    ctrl.lastX = e.touches[0].clientX; ctrl.lastY = e.touches[0].clientY;
  } else if (e.touches.length === 2) {
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    if (touchDist > 0) ctrl.dist = clamp(ctrl.dist * (touchDist / d), 4, 120);
    touchDist = d;
  }
}, { passive: false });
dom.addEventListener("touchend", () => { ctrl.dragging = false; touchDist = 0; });

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyC") { ctrl.chase = !ctrl.chase; updateCamLabel(); }
  if (e.code === "Space") { e.preventDefault(); walking = !walking; }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ----------------------------------------------------------------------------
// Animation
// ----------------------------------------------------------------------------
const SPEED = 1.55;                       // m/s — a relaxed walk
const OMEGA = SPEED / PATH_RADIUS;        // path angular velocity
// stride length ≈ 2.2 m → cycle frequency ≈ SPEED / stride ≈ 0.7 Hz
const CYCLE_HZ = SPEED / 2.2;

const HIP_AMP = 0.34;     // hip swing amplitude (rad)
const KNEE_BASE = 0.10;   // slight bend while standing/stance
const KNEE_AMP = 0.80;    // extra knee bend during swing

let pathAngle = 0;
let gaitPhase = 0;
let walking = true;
let elapsed = 0;

const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const _v = new THREE.Vector3();

function animateLegs(phase) {
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const ph = phase + GAIT_OFFSET[i];
    const s = Math.sin(ph);

    // hip swings; positive rotation.x moves the foot backwards
    leg.hip.rotation.x = HIP_AMP * s;

    // swing factor: 1 mid-swing (leg recovering forward), 0 in stance
    const w = Math.pow(clamp(-Math.cos(ph), 0, 1), 1.35);
    const bend = KNEE_BASE + KNEE_AMP * w;

    if (leg.front) {
      leg.knee.rotation.x = -bend;                 // carpus folds forward
      leg.ankle.rotation.x = bend * 0.72 - 0.04;   // keep hoof roughly level
    } else {
      leg.knee.rotation.x = bend;                  // hock folds backward
      leg.ankle.rotation.x = -bend * 0.72 + 0.04;
    }
  }
}

function updateGiraffe(dt, t) {
  if (walking) {
    pathAngle += OMEGA * dt;
    gaitPhase += CYCLE_HZ * dt * Math.PI * 2;
  }

  // follow the circular path, facing the direction of travel
  const px = Math.cos(pathAngle) * PATH_RADIUS;
  const pz = Math.sin(pathAngle) * PATH_RADIUS;
  giraffe.position.set(px, 0, pz);
  giraffe.rotation.y = -pathAngle;

  animateLegs(gaitPhase);

  const p = gaitPhase;

  // torso: gentle bob (2× per cycle for a pace) + lateral sway (1× per cycle)
  torso.position.y = TORSO_Y + 0.035 * Math.sin(2 * p) - 0.015;
  torso.rotation.z = 0.03 * Math.sin(p);
  torso.rotation.x = 0.012 * Math.sin(2 * p + 1.0);

  // neck: small vertical oscillation; head counter-rotates so the head stays
  // steady in space — a hallmark of the giraffe walk — plus slow look-around.
  neckPivot.rotation.x = NECK_TILT + 0.055 * Math.sin(2 * p + 0.8);
  neckPivot.rotation.z = 0.022 * Math.sin(p);
  const lookYaw = 0.14 * Math.sin(t * 0.13) + 0.07 * Math.sin(t * 0.047 + 2.1);
  headPivot.rotation.x = -NECK_TILT - 0.25 - 0.06 * Math.sin(2 * p + 0.8);
  headPivot.rotation.y = lookYaw - 0.022 * Math.sin(p);
  headPivot.rotation.z = 0.02 * Math.sin(p + 0.6);

  // tail swish
  tailPivot.rotation.x = 0.30 + 0.10 * Math.sin(2 * p + 0.4);
  tailPivot.rotation.z = 0.22 * Math.sin(t * 2.0) + 0.12 * Math.sin(t * 0.63 + 1);
  tailMid.rotation.x = 0.35 + 0.12 * Math.sin(2 * p + 1.2);

  // ear flicks: mostly alert/up, occasional quick flutter
  const flick = Math.pow(Math.max(0, Math.sin(t * 0.85 + 1.7)), 24);
  const flick2 = Math.pow(Math.max(0, Math.sin(t * 0.61)), 24);
  earL.rotation.z = 0.9 + 0.3 * flick2;
  earR.rotation.z = -0.9 - 0.3 * flick;
  earL.rotation.y = 0.5 + 0.15 * Math.sin(t * 0.5);
  earR.rotation.y = -0.5 - 0.15 * Math.sin(t * 0.44 + 1);
}

function updateCamera(dt) {
  // desired chase position: behind and slightly above the giraffe
  const behind = new THREE.Vector3(0, 4.6, -8.5);
  behind.applyAxisAngle(new THREE.Vector3(0, 1, 0), giraffe.rotation.y);
  behind.add(giraffe.position);
  const lookAt = giraffe.position.clone().add(new THREE.Vector3(0, 3.2, 0));

  if (ctrl.chase) {
    const k = 1 - Math.exp(-2.5 * dt);
    camPos.lerp(behind, k);
    camTarget.lerp(lookAt, k);
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    // keep orbit angles in sync so handing over to free-cam is seamless
    ctrl.target.copy(camTarget);
    ctrl.yaw = Math.atan2(camera.position.x - camTarget.x, camera.position.z - camTarget.z);
    const d = Math.hypot(camera.position.x - camTarget.x, camera.position.z - camTarget.z);
    ctrl.pitch = clamp(Math.asin(clamp((camera.position.y - camTarget.y) / d, -1, 1)), 0.03, 1.35);
    ctrl.dist = d;
  } else {
    // free orbit around ctrl.target
    camTarget.lerp(ctrl.target, 1 - Math.exp(-6 * dt));
    _v.set(
      Math.sin(ctrl.yaw) * Math.cos(ctrl.pitch),
      Math.sin(ctrl.pitch),
      Math.cos(ctrl.yaw) * Math.cos(ctrl.pitch)
    ).multiplyScalar(ctrl.dist).add(camTarget);
    camera.position.lerp(_v, 1 - Math.exp(-12 * dt));
    camera.lookAt(camTarget);
  }
}

function updateBirds(dt, t) {
  for (const b of birds) {
    const a = b.phase + t * b.speed;
    b.g.position.set(Math.cos(a) * b.r, b.y + Math.sin(t * 0.5 + b.phase) * 1.5, Math.sin(a) * b.r);
    b.g.rotation.y = -a + (b.speed > 0 ? 0 : Math.PI);
    const f = Math.sin(t * b.flap + b.phase) * 0.55;
    b.wl.rotation.z = f;
    b.wr.rotation.z = -f;
  }
}

// keep the shadow frustum centred on the giraffe
function updateSun() {
  sun.position.set(giraffe.position.x + 38, 55, giraffe.position.z + 22);
  sun.target.position.copy(giraffe.position);
}

// initial camera placement
camPos.set(Math.cos(0) * PATH_RADIUS + 8, 4.6, -8.5);
camTarget.set(PATH_RADIUS, 3.2, 0);
camera.position.copy(camPos);
camera.lookAt(camTarget);

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  updateGiraffe(dt, elapsed);
  updateBirds(dt, elapsed);
  updateCamera(dt);
  updateSun();

  renderer.render(scene, camera);
}
frame();

})();