/* Shared math helpers, seeded RNG and gradient noise. No DOM access. */
(function () {
  'use strict';
  const G = (window.G = window.G || {});

  G.TAU = Math.PI * 2;
  G.DEG = Math.PI / 180;
  G.LOOP = 20; // seconds

  G.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.smooth = function (a, b, x) {
    let t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
  G.smooth5 = function (t) {
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  // smooth bump centred on c with half width w (cosine shaped, 0..1)
  G.bump = function (x, c, w) {
    const d = Math.abs(x - c) / w;
    return d >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * d));
  };
  G.wrapTime = function (t) { const T = G.LOOP; return ((t % T) + T) % T; };
  G.frac = function (x) { return x - Math.floor(x); };
  // signed shortest difference a-b on a circle of circumference T
  G.wrapDiff = function (a, b, T) {
    let d = (a - b) % T;
    if (d > T / 2) d -= T;
    if (d < -T / 2) d += T;
    return d;
  };

  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hashInt(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return h >>> 0;
  }
  G.hash2 = function (x, y, s) { return hashInt(x, y, s) / 4294967296; };

  // 2D gradient noise, roughly in [-1, 1]
  G.noise = function (x, y, s) {
    s = s | 0;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    function g(ix, iy, dx, dy) {
      const a = (hashInt(ix, iy, s) / 4294967296) * 6.283185307179586;
      return Math.cos(a) * dx + Math.sin(a) * dy;
    }
    const n00 = g(xi, yi, fx, fy);
    const n10 = g(xi + 1, yi, fx - 1, fy);
    const n01 = g(xi, yi + 1, fx, fy - 1);
    const n11 = g(xi + 1, yi + 1, fx - 1, fy - 1);
    const a = n00 + (n10 - n00) * u;
    const b = n01 + (n11 - n01) * u;
    return (a + (b - a) * v) * 1.41421356;
  };

  G.fbm = function (x, y, oct, s, gain, lac) {
    gain = gain === undefined ? 0.5 : gain;
    lac = lac === undefined ? 2.03 : lac;
    let amp = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * G.noise(x, y, s + i * 31);
      norm += amp;
      amp *= gain;
      x = x * lac + 17.3;
      y = y * lac - 9.1;
    }
    return sum / norm;
  };

  // tiny tiling value-noise texture data (RGBA8), used for surface detail
  G.makeNoiseData = function (size, seed) {
    const data = new Uint8Array(size * size * 4);
    const r = G.rng(seed);
    function tile(period, s) {
      const g = new Float32Array(period * period);
      for (let i = 0; i < g.length; i++) g[i] = r();
      return function (x, y) {
        const xi = Math.floor(x), yi = Math.floor(y);
        const fx = x - xi, fy = y - yi;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
        const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
        const y0 = ((yi % period) + period) % period, y1 = (y0 + 1) % period;
        const a = g[y0 * period + x0], b = g[y0 * period + x1];
        const c = g[y1 * period + x0], d = g[y1 * period + x1];
        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
      };
    }
    const layers = [tile(8, seed), tile(16, seed + 1), tile(32, seed + 2), tile(64, seed + 3)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let n = 0, amp = 0.5, norm = 0;
        for (let l = 0; l < layers.length; l++) {
          const f = (l + 1) * 8 / size;
          n += amp * layers[l](x * f, y * f);
          norm += amp;
          amp *= 0.55;
        }
        n /= norm;
        const i = (y * size + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, Math.round(n * 255)));
        data[i + 3] = 255;
      }
    }
    return data;
  };
})();
