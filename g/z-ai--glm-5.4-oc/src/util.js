// util.js — seeded random, noise, math and canvas helpers. Classic script, global namespace G.
window.G = window.G || {};
(function (G) {
  'use strict';
  G.TAU = Math.PI * 2;
  G.clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.smoothstep = function (e0, e1, x) {
    var t = G.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t);
  };
  G.easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  // critically damped smoothing factor for a frame step
  G.damp = function (rate, dt) { return 1 - Math.exp(-rate * dt); };

  G.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // fast integer hash -> [0,1)
  G.hash2 = function (x, y) {
    var h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // Periodic bilinear value-noise grid sampled over a size x size (px) domain, tileable.
  G.makeNoiseGrid = function (rnd, n, periodPx) {
    var g = new Float32Array(n * n);
    for (var i = 0; i < g.length; i++) g[i] = rnd();
    var scale = n / periodPx;
    return function (x, y) {
      var fx = x * scale, fy = y * scale;
      var xi = Math.floor(fx), yi = Math.floor(fy);
      var tx = fx - xi, ty = fy - yi;
      var x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n;
      var x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      var sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      var a = g[y0 * n + x0], b = g[y0 * n + x1], c = g[y1 * n + x0], d = g[y1 * n + x1];
      var top = a + (b - a) * sx, bot = c + (d - c) * sx;
      return top + (bot - top) * sy;
    };
  };

  G.hslToRgb = function (h, s, l) {
    // h in degrees -> linear-ish rgb [0,1]
    h = ((h % 360) + 360) % 360 / 360;
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    function f(t) { t = ((t % 1) + 1) % 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 0.5) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  };

  G.makeCanvas = function (w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  G.nextFrame = function () { return new Promise(function (r) { requestAnimationFrame(function () { r(); }); }); };

  // THREE texture from a canvas
  G.tex = function (canvas, o) {
    o = o || {};
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
    if (o.srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = G.maxAniso || 1;
    t.needsUpdate = true;
    return t;
  };
})(window.G);
