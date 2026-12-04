// Headless smoke test: stub browser APIs, run giraffe.js scene + frames in Node.
const fs = require('fs');
const vm = require('vm');
const THREE = require('./three.min.js');

function ctx2d() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, p) {
      if (p === 'createLinearGradient') return () => grad;
      if (p === 'canvas') return {};
      return typeof p === 'string' ? () => {} : undefined;
    },
    set() { return true; }
  });
}

function makeCanvas() {
  return {
    width: 0, height: 0,
    getContext(kind) { return kind === '2d' ? ctx2d() : null; }
  };
}

const listeners = {};
const sandbox = {
  console,
  Math, Date, JSON, requestAnimationFrame(cb) { sandbox.__frames.push(cb); },
  THREE,
  __frames: [],
  document: {
    createElement(tag) { return tag === 'canvas' ? makeCanvas() : { style: {} }; },
    body: { appendChild() {} }
  },
  window: {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    addEventListener() {}
  }
};
sandbox.window.addEventListener = (ev, cb) => { (listeners[ev] = listeners[ev] || []).push(cb); };
sandbox.globalThis = sandbox;

// Stub the renderer so no WebGL is needed; count render calls.
const RealRenderer = THREE.WebGLRenderer;
THREE.WebGLRenderer = function () {
  return {
    setPixelRatio() {}, setSize() {},
    shadowMap: { enabled: false, type: 0 },
    outputEncoding: 0,
    domElement: {
      addEventListener(ev, cb) { (listeners['dom:' + ev] = listeners['dom:' + ev] || []).push(cb); },
      style: {}
    },
    render() { sandbox.__renders = (sandbox.__renders || 0) + 1; }
  };
};

const ctx = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('./three.min.js', 'utf8'), ctx);
// swap in the stub renderer inside the vm context
sandbox.__stubRenderer = THREE.WebGLRenderer;
vm.runInContext('THREE.WebGLRenderer = globalThis.__stubRenderer;', ctx);

vm.runInContext(fs.readFileSync('./giraffe.js', 'utf8'), ctx);

// run ~120 animation frames
for (let i = 0; i < 120; i++) {
  const q = sandbox.__frames.splice(0);
  if (!q.length) break;
  q.forEach(cb => cb());
}
console.log('frames rendered:', sandbox.__renders);
if (!(sandbox.__renders > 10)) { console.error('FAIL: too few frames'); process.exit(1); }

// exercise the interaction handlers
(listeners['dom:pointerdown'] || []).forEach(f => f({ clientX: 100, clientY: 100 }));
(listeners['pointermove'] || []).forEach(f => f({ clientX: 140, clientY: 120 }));
(listeners['pointerup'] || []).forEach(f => f({}));
(listeners['wheel'] || []).forEach(f => f({ deltaY: 240 }));
(listeners['resize'] || []).forEach(f => f({}));
for (let i = 0; i < 10; i++) {
  const q = sandbox.__frames.splice(0);
  q.forEach(cb => cb());
}
console.log('total renders after interaction:', sandbox.__renders);
console.log('SMOKE_TEST_OK');