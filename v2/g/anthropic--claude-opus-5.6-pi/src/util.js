// Shared maths, deterministic noise and the terrain height function.
const G = (window.G = {});
G.T = 20; // loop length in seconds

G.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
G.lerp = (a, b, t) => a + (b - a) * t;
G.smooth = (a, b, x) => { const t = G.clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
G.smoother = (a, b, x) => { const t = G.clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
// 0 -> 1 -> 0 window
G.win = (a, b, c, d, x) => G.smoother(a, b, x) * (1 - G.smoother(c, d, x));
G.mod = (a, n) => ((a % n) + n) % n;

G.rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

G.hash2 = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
G.noise2 = (x, y) => { // smooth value noise in -1..1
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = G.hash2(xi, yi), b = G.hash2(xi + 1, yi), c = G.hash2(xi, yi + 1), d = G.hash2(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
};

// ---- terrain ---------------------------------------------------------------
G.pond = { x: 2.3, z: -5.08, r: 5.1 };
G.pondDist = (x, z) => { // signed distance to the shoreline, negative inside
  const dx = x - G.pond.x, dz = z - G.pond.z, a = Math.atan2(dz, dx);
  const r = G.pond.r + 0.32 * Math.sin(3 * a + 0.4) + 0.2 * Math.sin(5 * a + 2.1) + 0.9 * G.smooth(0.2, 1, -Math.sin(a + 0.5));
  return Math.hypot(dx, dz) - r;
};
G.height = (x, z) => { // water level is y = 0
  const pd = G.pondDist(x, z);
  let h = pd < 0 ? 0.8 * Math.tanh(pd * 0.34) : 0.42 * Math.tanh(pd * 0.32);
  const m = G.smooth(-0.3, 2.4, pd);
  h += m * (0.21 * G.noise2(x * 0.42 + 3.7, z * 0.42 - 1.3) + 0.07 * G.noise2(x * 1.05 + 9, z * 1.05 + 4));
  h += 0.012 * G.noise2(x * 3.1, z * 3.1) * G.smooth(-1, 1, pd);
  const r = Math.hypot(x, z);
  if (r > 12) {
    h += G.smooth(12, 45, r) * (0.7 + 0.9 * G.noise2(x * 0.07, z * 0.07));
    h += G.smooth(55, 150, r) * (5 + 7 * G.noise2(x * 0.018 + 5, z * 0.018));
  }
  return h;
};
G.normal = (x, z, out, e = 0.07) => out.set(
  G.height(x - e, z) - G.height(x + e, z), 2 * e, G.height(x, z - e) - G.height(x, z + e)).normalize();
