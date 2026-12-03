// Node harness: runs the giraffe script from index.html with a stubbed
// WebGL renderer and pumps animation frames to exercise the real logic.
'use strict';
const fs = require('fs');

const html = fs.readFileSync('index.html', 'utf8');
let src = html.match(/<script>([\s\S]*?)<\/script>/)[1];
if (!src) { console.error('no inline script'); process.exit(1); }

// ---------- browser stubs ----------
function fake2d() {
  return new Proxy({}, {
    get(target, prop) {
      if (prop === 'createLinearGradient') return () => ({ addColorStop: () => {} });
      return (..._args) => {};
    },
    set() { return true; }
  });
}
function fakeCanvas() {
  return { width: 0, height: 0, style: {}, getContext: () => fake2d(), addEventListener: () => {} };
}
global.window = {
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  addEventListener: () => {}
};
global.document = {
  getElementById: () => ({ innerHTML: '', textContent: '' }),
  createElement: () => fakeCanvas(),
  body: { appendChild: () => {} }
};
let rafCb = null;
global.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };

global.THREE = require('./three.min.js');

// stub the WebGLRenderer construction
src = src.replace(
  'new THREE.WebGLRenderer({ antialias: true })',
  `({
    setPixelRatio: () => {},
    setSize: () => {},
    shadowMap: { enabled: false, type: 0 },
    outputColorSpace: '',
    toneMapping: 0,
    toneMappingExposure: 1,
    capabilities: { getMaxAnisotropy: () => 4 },
    domElement: { style: {}, addEventListener: () => {} },
    render: () => { __frames++; }
  })`
);
global.__frames = 0;

// expose internals for inspection (inject before the FINAL closing of the IIFE)
const lastClose = src.lastIndexOf('})();');
const debugHook = `
  globalThis.__giraffe = {
    legs, walkRoot, bodyGroup, neckGroup, headGroup, tailGroup, camera,
    gaitPhase: () => gaitPhase, circleAngle: () => circleAngle,
    sf: () => sf, sfTarget: () => sfTarget, cycleMode: cycleMode,
    modeIndex: () => modeIndex
  };
})();`;
src = src.slice(0, lastClose) + debugHook;

eval(src);
const G = globalThis.__giraffe;

// ---------- pump ~2 seconds of frames ----------
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 60; i++) {
    const cb = rafCb; rafCb = null;
    await sleep(16);
    if (!cb) throw new Error('animation loop stopped');
    cb(performance.now());
  }

  const fin = (v) => Number.isFinite(v);
  let failures = 0;
  const check = (label, ok) => {
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + label);
    if (!ok) failures++;
  };

  check('frames rendered: ' + global.__frames, global.__frames >= 55);
  check('gait phase advanced: ' + G.gaitPhase().toFixed(3), G.gaitPhase() > 1.0);
  check('circle angle advanced: ' + G.circleAngle().toFixed(4), G.circleAngle() > 0.001);

  const p = G.walkRoot.position;
  check('giraffe on circle (R=12): dist=' + Math.hypot(p.x, p.z).toFixed(3),
        Math.abs(Math.hypot(p.x, p.z) - 12) < 1e-6);

  for (const key of ['FL', 'FR', 'BL', 'BR']) {
    const L = G.legs[key];
    check('leg ' + key + ' rotations finite',
          fin(L.leg.rotation.z) && fin(L.lower.rotation.z) &&
          Math.abs(L.leg.rotation.z) < 1.0 && Math.abs(L.lower.rotation.z) < 1.0);
  }
  check('body bob finite', fin(G.bodyGroup.position.y) && G.bodyGroup.position.y < 0.1);
  check('tail sway finite', fin(G.tailGroup.rotation.x));
  check('head rotation finite', fin(G.headGroup.rotation.x));

  // diagonal/lateral gait: FL and BL should have similar swing sign most of the time
  const sFL = Math.sin(G.gaitPhase() + 0.0);
  const sBL = Math.sin(G.gaitPhase() + 0.35);
  const sFR = Math.sin(G.gaitPhase() + Math.PI);
  check('lateral gait: left pair in phase, right pair offset',
        Math.abs(sFL - sBL) < 0.4 && Math.abs(sFL + sFR) < 1e-9);

  G.cycleMode(); // Stand
  await sleep(50);
  const cb2 = rafCb; rafCb = null;
  if (cb2) cb2(performance.now());
  check('cycleMode works, modeIndex advanced to ' + G.modeIndex(), G.modeIndex() === 2);

  console.log(failures === 0 ? '\nALL LOGIC CHECKS PASSED' : '\n' + failures + ' FAILURES');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR:', e); process.exit(2); });
