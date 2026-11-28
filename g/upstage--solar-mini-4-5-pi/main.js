import * as THREE from 'three';
import { Giraffe } from './giraffe.js';
import { buildEnvironment } from './environment.js';

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
buildEnvironment(scene);

// ------------------------------------------------------------------- camera
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 600);

const camTarget = new THREE.Vector3(0, 3.2, 0);
const orbit = {
  theta: 0.78,        // around Y
  phi: 1.38,          // from +Y
  radius: 19,
  minPhi: 0.35,
  maxPhi: 1.5,
  minRadius: 5.2,
  maxRadius: 18,
  autoRotate: true,
};

function placeCamera() {
  const sp = Math.sin(orbit.phi);
  camera.position.set(
    camTarget.x + orbit.radius * sp * Math.sin(orbit.theta),
    camTarget.y + orbit.radius * Math.cos(orbit.phi),
    camTarget.z + orbit.radius * sp * Math.cos(orbit.theta)
  );
  camera.lookAt(camTarget.x, camTarget.y, camTarget.z);
  camera.theta = orbit.theta;
  camera.phi = orbit.phi;
  camera.radius = orbit.radius;
}

placeCamera();

// -------------------------------------------------------------------- input
const keys = Object.create(null);
let dragging = false;
let lastX = 0, lastY = 0;
let wheelAcc = 0;

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if (e.code === 'KeyF') orbit.autoRotate = !orbit.autoRotate;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  orbit.autoRotate = false;
  document.body.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbit.theta -= (e.clientX - lastX) * 0.0055;
  orbit.phi = THREE.MathUtils.clamp(orbit.phi + (e.clientY - lastY) * 0.0042, orbit.minPhi, orbit.maxPhi);
  lastX = e.clientX;
  lastY = e.clientY;
});
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointercancel', () => { dragging = false; });
addEventListener('wheel', (e) => {
  e.preventDefault();
  wheelAcc += e.deltaY;
}, { passive: false });
addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ------------------------------------------------------------------ model
const giraffe = new Giraffe(scene);

// -------------------------------------------------------------------- HUD
const hSpeed = document.getElementById('hSpeed');
const hPos = document.getElementById('hPos');
const hMut = document.getElementById('hMut');
let lastHud = 0;

// ----------------------------------------------------------------- loop
const clock = new THREE.Clock();

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // ---- camera ----------------------------------------------------------
  orbit.theta = ((orbit.theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (orbit.autoRotate) orbit.theta += dt * 0.10;
  orbit.radius = THREE.MathUtils.clamp(orbit.radius + wheelAcc * 0.0016, orbit.minRadius, orbit.maxRadius);
  wheelAcc *= Math.pow(0.02, dt);
  camTarget.lerp(new THREE.Vector3(giraffe.root.position.x, 3.2, giraffe.root.position.z), 1 - Math.pow(1e-3, dt));
  placeCamera();

  // ---- walking ---------------------------------------------------------
  giraffe.root.getWorldDirection(_fwd);
  _right.crossVectors(_fwd, _up).normalize();
  if (_right.lengthSq() < 0.01) _right.set(1, 0, 0).normalize();

  const fwdInput = (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) - (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
  const sideInput = (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const moving = Math.abs(fwdInput) > 0.01;
  const strafing = Math.abs(sideInput) > 0.01;

  if (moving || strafing) {
    _move.set(-_fwd.x * fwdInput - _right.x * sideInput, 0, -_fwd.z * fwdInput - _right.z * sideInput).normalize();
    const speed = (moving ? 2.3 : 0) * (keys['ShiftLeft'] || keys['ShiftRight'] ? 1.7 : 1);
    giraffe.root.position.addScaledVector(_move, speed * dt);

    // Yaw towards travel direction.
    if (moving) {
      const target = Math.atan2(-_move.x, -_move.z);
      let d = ((target - giraffe.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      giraffe.root.rotation.y += d * Math.min(1, dt * 6);
      const turn = THREE.MathUtils.clamp(d * 0.6, -1, 1);
      giraffe.turnAmount = THREE.MathUtils.lerp(giraffe.turnAmount, turn, Math.min(1, dt * 5));
      giraffe.speed = speed;
    } else {
      giraffe.turnAmount = THREE.MathUtils.lerp(giraffe.turnAmount, 0, Math.min(1, dt * 4));
      giraffe.speed = 0;
    }
  } else {
    giraffe.turnAmount = THREE.MathUtils.lerp(giraffe.turnAmount, 0, Math.min(1, dt * 4));
    giraffe.speed = Math.max(0, giraffe.speed - 2.2 * dt);
  }

  // Body bob at the root level (feet stay on the ground line).
  const bob = Math.abs(Math.sin(giraffe.walkPhase * 1.0)) * 0.05 * THREE.MathUtils.clamp(giraffe.speed / 2.3, 0, 1);
  giraffe.root.position.y = bob;

  giraffe.update(dt);

  // ---- HUD ------------------------------------------------------------
  if (performance.now() - lastHud > 100) {
    lastHud = performance.now();
    const sp = THREE.MathUtils.clamp(giraffe.speed / 2.3, 0, 1);
    hSpeed.textContent = sp.toFixed(2);
    hPos.textContent = `${Math.round(Math.hypot(giraffe.root.position.x, giraffe.root.position.z))} m`;
    hMut.textContent = `${(keys['ShiftLeft'] || keys['ShiftRight'] ? 1.7 : 1).toFixed(1)}×`;
  }

  renderer.render(scene, camera);
}

// Debug + console inspection handle.
window.__giraffe = { giraffe, scene, camera, renderer, orbit, THREE };

requestAnimationFrame(animate);