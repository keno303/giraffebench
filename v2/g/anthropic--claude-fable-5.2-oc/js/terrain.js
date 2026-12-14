'use strict';
// Height field of the savanna floor and the waterhole. The rendered mesh and all
// foot placement use exactly the same triangulated grid.
var Terrain = (function () {
  const T = {};
  T.WATER_Y = 0;
  T.POND_R = 5.6;
  const CS = 0.3, NU = 110, GROW = 1.09, NOUT = 68;
  const bumps = [];
  T.addBump = (x, z, h, r) => bumps.push({ x, z, h, r });

  T.pondRadius = function (th) {
    return T.POND_R * (1 + 0.1 * Math.sin(2 * th + 0.6) + 0.06 * Math.sin(3 * th + 2.1) + 0.03 * Math.sin(5 * th + 1.0));
  };
  T.pondD = function (x, z) {
    return Math.hypot(x, z) / T.pondRadius(Math.atan2(z, x));
  };
  T.raw = function (x, z) {
    const r = Math.hypot(x, z);
    const d = T.pondD(x, z);
    let base;
    if (d < 1) { const p = 1 - d * d; base = -0.95 * (0.7 * p + 0.3 * p * p); }
    else base = 0.4 * (1 - Math.exp(-(d - 1) * 2.9));
    let n = 0.36 * U.fbm2(x / 9 + 3.1, z / 9 - 1.7, 3, 11)
      + 0.11 * U.vnoise2(x / 2.6 + 9.2, z / 2.6 + 4.4, 23)
      + 0.035 * U.vnoise2(x / 0.95, z / 0.95, 37);
    const k = 0.1 + 0.9 * U.sstep(1.0, 2.0, d);
    let h = base + n * k;
    // rolling plain and far hills
    h += 3.5 * U.sstep(45, 160, r) * (0.5 + 0.5 * U.fbm2(x / 140 + 7, z / 140 + 2, 3, 51));
    const far = U.sstep(500, 1300, r);
    if (far > 0) {
      const ridge = 1 - Math.abs(U.fbm2(x / 420 + 1.3, z / 420 - 5.2, 4, 77));
      h += far * (20 + 150 * ridge * ridge * (0.35 + 0.65 * (0.5 + 0.5 * U.vnoise2(x / 900, z / 900, 91))));
    }
    for (let i = 0; i < bumps.length; i++) {
      const b = bumps[i], dx = x - b.x, dz = z - b.z, q = (dx * dx + dz * dz) / (b.r * b.r);
      if (q < 9) h += b.h * Math.exp(-q);
    }
    return h;
  };

  T.build = function () {
    const half = [];
    for (let i = 0; i <= NU; i++) half.push(i * CS);
    let cs = CS;
    for (let i = 0; i < NOUT; i++) { cs *= GROW; half.push(half[half.length - 1] + cs); }
    const xs = [];
    for (let i = half.length - 1; i > 0; i--) xs.push(-half[i]);
    for (let i = 0; i < half.length; i++) xs.push(half[i]);
    const n = xs.length;
    const H = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = T.raw(xs[i], xs[j]);
    T.xs = xs; T.n = n; T.H = H; T.extent = half[half.length - 1];
    T.uni = NU * CS; T.i0 = NOUT;
  };
  function cell(x) {
    const xs = T.xs;
    if (x > -T.uni && x < T.uni) return T.i0 + Math.floor((x + T.uni) / CS);
    let lo = 0, hi = T.n - 1;
    if (x <= xs[0]) return 0;
    if (x >= xs[hi]) return hi - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return lo;
  }
  T.heightAt = function (x, z) {
    const xs = T.xs, n = T.n, H = T.H;
    const i = Math.min(cell(x), n - 2), j = Math.min(cell(z), n - 2);
    const u = U.clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), v = U.clamp((z - xs[j]) / (xs[j + 1] - xs[j]), 0, 1);
    const h00 = H[j * n + i], h10 = H[j * n + i + 1], h01 = H[(j + 1) * n + i], h11 = H[(j + 1) * n + i + 1];
    if (u + v <= 1) return h00 + u * (h10 - h00) + v * (h01 - h00);
    return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
  };
  T.normalAt = function (x, z, e) {
    e = e || 0.15;
    const hx = T.heightAt(x + e, z) - T.heightAt(x - e, z), hz = T.heightAt(x, z + e) - T.heightAt(x, z - e);
    const nx = -hx / (2 * e), nz = -hz / (2 * e), l = Math.hypot(nx, 1, nz);
    return [nx / l, 1 / l, nz / l];
  };
  return T;
})();
if (typeof module !== 'undefined') module.exports = Terrain;
