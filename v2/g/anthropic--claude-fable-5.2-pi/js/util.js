// Shared helpers: namespace, RNG, noise, keyframe channels.
(function () {
  'use strict';
  const G = (window.G = {});
  G.LOOP = 19.6; // seconds, whole sequence
  G.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.sstep = (a, b, x) => {
    const t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function h2(i, j) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  G.hash2 = h2;
  // value noise, range -1..1
  G.n2 = function (x, z) {
    const i = Math.floor(x), j = Math.floor(z);
    const fx = x - i, fz = z - j;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  };
  G.fbm = function (x, z, oct) {
    let s = 0, a = 1, f = 1, n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * G.n2(x * f + o * 17.3, z * f - o * 9.1);
      n += a; a *= 0.5; f *= 2.03;
    }
    return s / n;
  };
  // Keyframe channel: [[t, v], ...] sorted by t; smooth interpolation between keys.
  G.keys = function (k) {
    return function (t) {
      if (t <= k[0][0]) return k[0][1];
      for (let i = 1; i < k.length; i++) {
        if (t < k[i][0]) {
          const a = k[i - 1], b = k[i];
          const u = (t - a[0]) / (b[0] - a[0]);
          return a[1] + (b[1] - a[1]) * (u * u * (3 - 2 * u));
        }
      }
      return k[k.length - 1][1];
    };
  };
  // Tileable RGBA noise texture (independent fbm per channel)
  G.makeNoiseTexture = function (size) {
    const data = new Uint8Array(size * size * 4);
    const per = (x, y, p, s) => {
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const w = (a, b) => h2(((a % p) + p) % p + s * 131, ((b % p) + p) % p + s * 71);
      const a = w(i, j), b = w(i + 1, j), c = w(i, j + 1), d = w(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const o = (y * size + x) * 4;
        for (let c = 0; c < 4; c++) {
          let s = 0, a = 0.5, p = 8, n = 0;
          for (let k = 0; k < 6; k++) {
            s += a * per((x / size) * p, (y / size) * p, p, c * 7 + k);
            n += a; a *= 0.55; p *= 2;
          }
          data[o + c] = Math.round(G.clamp((s / n - 0.5) * 1.9 + 0.5, 0, 1) * 255);
        }
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };
})();
