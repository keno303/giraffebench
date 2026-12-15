// Shared helpers (classic script, no modules so index.html works from file://)
(function () {
  const G = window.G = {};
  G.T = 20;                       // loop length in seconds
  G.TAU = Math.PI * 2;
  const clamp = G.clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.sstep5 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
  G.fract = x => x - Math.floor(x);
  G.mod = (a, n) => ((a % n) + n) % n;

  G.rng = function (seed) {       // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hash2(ix, iz, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  G.hash2 = hash2;

  function vnoise(x, z, seed) {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
    const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  G.vnoise = vnoise;                        // 0..1
  G.fbm = function (x, z, oct, seed) {      // ~0..1
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f, seed + i * 17); n += a; a *= 0.5; f *= 2.03; }
    return s / n;
  };
  // tileable value noise on an integer period (for canvas textures)
  G.tnoise = function (x, y, per, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const w = v => ((v % per) + per) % per;
    const a = hash2(w(ix), w(iy), seed), b = hash2(w(ix + 1), w(iy), seed);
    const c = hash2(w(ix), w(iy + 1), seed), d = hash2(w(ix + 1), w(iy + 1), seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
})();
