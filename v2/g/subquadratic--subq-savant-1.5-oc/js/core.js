/* Core math, terrain and shared constants.
   Everything in this scene is generated procedurally at runtime. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var WATER_LEVEL = 0.03;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function easeInOut(t) {
    t = clamp(t, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  function pulse(t, a, b, c, d) {
    return smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
  }
  // Progress 0..1 with a short linear acceleration, a long constant-speed cruise
  // and a short deceleration.  a and d are fractions of the total duration.
  function trapezoid(u, a, d) {
    u = clamp(u, 0, 1);
    var total = 1 - (a + d) * 0.5;
    var s;
    if (u < a) s = (u * u) / (2 * a);
    else if (u < 1 - d) s = a * 0.5 + (u - a);
    else { var w = 1 - u; s = total - (w * w) / (2 * d); }
    return s / total;
  }
  function mod(a, n) { return ((a % n) + n) % n; }

  // Small deterministic PRNG so every run creates the same landscape and coats.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Smooth value noise on a small integer lattice.
  function hash2(ix, iz) {
    var h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  }
  function valueNoise(x, z) {
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = x - ix, fz = z - iz;
    var ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    var a = hash2(ix, iz), b = hash2(ix + 1, iz);
    var c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  }

  /* The terrain is a gentle savanna plain with a dished waterhole at the origin.
     It is shared by the landscape mesh, all vegetation and every hoof target. */
  function terrainHeight(x, z) {
    var r = Math.sqrt(x * x + z * z);
    var base = 0.32
      + 0.10 * Math.sin(x * 0.42 + 0.4) * Math.cos(z * 0.37 - 0.2)
      + 0.045 * Math.sin(x * 1.15 + z * 0.8 + 1.0)
      + 0.03 * Math.sin(z * 1.7 - x * 0.6);
    // low rises far away, hidden partly by haze
    base += smoothstep(14, 30, r) * (0.35 + 0.45 * Math.sin(x * 0.16 + 1.3) * Math.cos(z * 0.13 - 0.4));
    var bowl = 1 - smoothstep(1.65, 3.55, r);
    var h = base - 1.05 * bowl + 0.03 * Math.sin(x * 3 + z * 2) * bowl;
    // soft undulations on the rim so the ground is visibly uneven
    h += 0.035 * Math.sin(x * 0.9 + 2.1) * Math.sin(z * 0.85 - 0.7) * smoothstep(3.2, 4.6, r);
    return h;
  }

  // Radius at which open water meets the shore (for ripple checks).
  function isWater(x, z) {
    return Math.sqrt(x * x + z * z) < 3.12 && terrainHeight(x, z) < WATER_LEVEL + 0.015;
  }

  function damp(current, target, lambda, dt) {
    return lerp(current, target, 1 - Math.exp(-lambda * dt));
  }

  window.G = {
    TAU: TAU,
    WATER_LEVEL: WATER_LEVEL,
    clamp: clamp,
    lerp: lerp,
    smoothstep: smoothstep,
    easeInOut: easeInOut,
    pulse: pulse,
    trapezoid: trapezoid,
    mod: mod,
    mulberry32: mulberry32,
    valueNoise: valueNoise,
    terrainHeight: terrainHeight,
    isWater: isWater,
    damp: damp
  };
})();
