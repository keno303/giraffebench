'use strict';
// Smoke-test the full browser init path with DOM/WebGL stubs (catches JS errors, not GLSL).
global.THREE = require('./three.min.js');

function ctx2d() {
  const grad = { addColorStop() {} };
  const base = {
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData() {}, measureText: () => ({ width: 0 }),
    canvas: null
  };
  return new Proxy(base, {
    get(t, p) { if (p in t) return t[p]; return () => {}; },
    set(t, p, v) { t[p] = v; return true; }
  });
}
function fakeCanvas() {
  return { width: 0, height: 0, style: {}, getContext: (t) => t === '2d' ? ctx2d() : null, addEventListener() {}, setPointerCapture() {} };
}
global.window = { addEventListener() {}, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, location: { search: '' } };
global.document = {
  readyState: 'complete',
  body: { appendChild() {} },
  createElement: () => fakeCanvas(),
  addEventListener() {}
};
let loopCb = null;
let fakeNow = 0;
global.performance = { now: () => fakeNow };
THREE.WebGLRenderer = class {
  constructor() { this.domElement = fakeCanvas(); this.shadowMap = {}; this.capabilities = { getMaxAnisotropy: () => 4 }; }
  setPixelRatio() {} setSize() {} setAnimationLoop(cb) { loopCb = cb; } render() {}
};

require('./app.js');

// run ~24 simulated seconds through the real animation loop
let frames = 0, dripsSeen = 0, ripplesSeen = 0;
const t0 = Date.now();
while (frames < 1440) {
  fakeNow += 1000 / 60;
  loopCb(); frames++;
  const G = globalThis.GA;
  dripsSeen = Math.max(dripsSeen, G.getDrips().filter(d => d.active || d.mesh.visible).length);
  ripplesSeen = Math.max(ripplesSeen, G.getWaterUniforms().uRipples.value.filter(u => u.z > 0).length);
}
const G = globalThis.GA;
console.log('smoke OK: frames', frames, 'in', Date.now() - t0, 'ms');
console.log('scene objects:', G.getScene().children.length);
console.log('max concurrent drips:', dripsSeen, '| ripple slots used:', ripplesSeen);
console.log('mother rootY:', G.getAnimals()[0].rootY.toFixed(2), 'calf rootY:', G.getAnimals()[1].rootY.toFixed(2));
if (dripsSeen === 0) throw new Error('no drips spawned');
if (ripplesSeen === 0) throw new Error('no ripples spawned');
let meshes = 0; G.getScene().traverse(o => { if (o.isMesh) meshes++; });
console.log('total meshes:', meshes);
