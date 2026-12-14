'use strict';
// Small math / noise helpers shared by all modules.
var U = (function () {
  const U = {};
  U.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.sstep = (a, b, x) => {
    x = U.clamp((x - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
  };
  U.rng = function (a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.ihash = function (x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  // value noise in [-1,1]; optional period for tileable noise
  U.vnoise2 = function (x, y, s, period) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = fade(x - xi), fy = fade(y - yi);
    let x0 = xi, x1 = xi + 1, y0 = yi, y1 = yi + 1;
    if (period) {
      x0 = ((x0 % period) + period) % period; x1 = ((x1 % period) + period) % period;
      y0 = ((y0 % period) + period) % period; y1 = ((y1 % period) + period) % period;
    }
    const a = U.ihash(x0, y0, s), b = U.ihash(x1, y0, s), c = U.ihash(x0, y1, s), d = U.ihash(x1, y1, s);
    return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1;
  };
  U.fbm2 = function (x, y, oct, s, period) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * U.vnoise2(x * f, y * f, s + i * 17, period ? period * f : 0);
      norm += amp; amp *= 0.5; f *= 2;
    }
    return sum / norm;
  };
  U.vnoise3 = function (x, y, z, s) {
    const zi = Math.floor(z), fz = fade(z - zi);
    const a = U.vnoise2(x, y, s + zi * 131), b = U.vnoise2(x, y, s + (zi + 1) * 131);
    return a + (b - a) * fz;
  };
  // Uniformly sampled function table with linear interpolation.
  U.Table = class {
    constructor(t0, dt, arr) { this.t0 = t0; this.dt = dt; this.a = arr; this.n = arr.length; }
    at(t) {
      const f = (t - this.t0) / this.dt;
      if (f <= 0) return this.a[0];
      if (f >= this.n - 1) return this.a[this.n - 1];
      const i = Math.floor(f);
      return this.a[i] + (this.a[i + 1] - this.a[i]) * (f - i);
    }
    // first time at which a non-decreasing table reaches v
    inv(v) {
      const a = this.a;
      if (v <= a[0]) return this.t0;
      if (v > a[this.n - 1]) return this.t0 + (this.n - 1) * this.dt;
      let lo = 0, hi = this.n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] >= v) hi = m; else lo = m; }
      const d = a[hi] - a[lo];
      return this.t0 + (lo + (d > 1e-12 ? (v - a[lo]) / d : 1)) * this.dt;
    }
  };
  U.smin = function (a, b, k) {
    const h = U.clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
    return b + (a - b) * h - k * h * (1 - h);
  };
  return U;
})();
if (typeof module !== 'undefined') module.exports = U;
