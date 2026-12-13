'use strict';
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(32, 1, 0.04, 180);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const canvas = renderer.domElement;
document.body.prepend(canvas);
canvas.setAttribute(
  'aria-label',
  'A walking giraffe on the savanna. Drag to orbit, scroll or pinch to zoom. Shift-drag to pan.'
);
const walk = giraffe(scene),
  world = savanna(scene);
const get = (id) => document.getElementById(id),
  play = get('play');
let time = 0,
  previous = 0,
  speed = 1,
  playing = true,
  changed = true;
let yaw = 0.36,
  elevation = -0.054,
  zoom = 1,
  focus = 2.62,
  center = 0.355,
  framing = 1;
const view = { yaw, elevation, zoom, focus, center };
function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setPixelRatio(min(devicePixelRatio, 2, 2200 / w, 1600 / h));
  renderer.setSize(w, h);
  camera.aspect = w / h;
  framing = max(1, 0.69 / camera.aspect);
  // A wider vertical field on portrait displays keeps the animal in the frame
  // without moving the camera deep into the grass.
  camera.fov = (2 * Math.atan(Math.tan((16 * PI) / 180) * framing) * 180) / PI;
  camera.updateProjectionMatrix();
  changed = true;
}
addEventListener('resize', resize);
resize();
function update(stamp) {
  requestAnimationFrame(update);
  const dt = previous ? min(0.09, (stamp - previous) * 0.001) : 0;
  previous = stamp;
  if (playing) time += dt * speed;
  // Smooth changes of framing, especially zoom steps from a mouse wheel.
  const catchUp = 1 - exp(-dt * 19);
  function follow(key, target) {
    const d = target - view[key];
    if (d === 0) return;
    view[key] = abs(d) < 0.00008 ? target : view[key] + d * catchUp;
    changed = true;
  }
  follow('yaw', yaw);
  follow('zoom', zoom);
  follow('elevation', elevation);
  follow('center', center);
  follow('focus', focus);
  if (!changed && !playing) return;
  const radius = 10.65 * view.zoom * (1 + 0.077 * smooth(0.51, 1, abs(sin(view.yaw))));
  const h = max(0.29, view.focus + radius * sin(view.elevation));
  camera.position.set(
    view.center + radius * cos(view.elevation) * sin(view.yaw),
    h,
    radius * cos(view.elevation) * cos(view.yaw)
  );
  camera.lookAt(view.center, view.focus, 0);
  walk(time);
  world(time, camera);
  renderer.render(scene, camera);
  changed = false;
}
function zoomTo(next, x, y) {
  next = clamp(next, 0.225, 1.63);
  const amount = (zoom - next) * 6.108 * framing;
  // Zoom toward the point of interest, then recentre when pulling back out.
  const release = next > zoom ? smooth(0.66, 1.1, next) : 0;
  focus = clamp(focus + (0.5 - y / innerHeight) * amount * cos(elevation), 0.33, 5.03);
  center = clamp(center + ((x - innerWidth * 0.5) / innerHeight) * amount * cos(yaw), -1.1, 1.82);
  focus += (2.62 - focus) * release;
  center += (0.355 - center) * release;
  zoom = next;
}
play.onclick = () => {
  playing = !playing;
  changed = true;
  get('symbol').setAttribute('d', playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2L18 10L5 18Z');
  const label = playing ? 'Pause' : 'Play';
  play.title = label + ' (Space)';
  play.setAttribute('aria-label', label);
};
get('rate').onclick = () => {
  speed = speed === 1 ? 1.5 : speed === 1.5 ? 0.5 : 1;
  get('rate').textContent = speed + '×';
  get('rate').setAttribute('aria-label', `Walking speed: ${speed} times`);
};
get('reset').onclick = () => {
  yaw = 0.36 + TAU * Math.round((yaw - 0.36) / TAU);
  elevation = -0.054;
  zoom = 1;
  focus = 2.62;
  center = 0.355;
};
get('expand').onclick = async () => {
  if (!document.fullscreenEnabled) return;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    get('expand').style.display = 'none';
  }
};
if (!document.fullscreenEnabled) get('expand').style.display = 'none';
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    play.click();
  }
  if (e.code === 'KeyR') get('reset').click();
  if (e.code === 'KeyF') get('expand').click();
});
const pointers = new Map();
let lastSpan = 0;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  lastSpan = 0;
};
canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId);
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointermove = (e) => {
  const old = pointers.get(e.pointerId);
  if (!old) return;
  pointers.set(e.pointerId, e);
  if (pointers.size === 2) {
    const [a, b] = pointers.values(),
      span = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (lastSpan)
      zoomTo((zoom * lastSpan) / max(1, span), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    lastSpan = span;
  } else if (e.buttons === 2 || e.shiftKey) {
    const pan = (6.108 * zoom * framing) / innerHeight;
    focus = clamp(focus + (e.clientY - old.clientY) * pan, 0.32, 5.14);
    center = clamp(center - (e.clientX - old.clientX) * pan * cos(yaw), -1.1, 1.82);
  } else {
    yaw -= (e.clientX - old.clientX) * 0.005;
    elevation = clamp(elevation + 0.004 * (e.clientY - old.clientY), -0.18, 1.2);
  }
};
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoomTo(zoom * exp(e.deltaY * (e.deltaMode === 1 ? 0.02 : 0.0012)), e.clientX, e.clientY);
  },
  { passive: false }
);
canvas.ondblclick = get('reset').onclick;
requestAnimationFrame(update);
