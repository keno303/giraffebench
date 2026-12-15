(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  // Deterministic PRNG (Mulberry32)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed || 1337, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function smootherstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function valueNoise2D(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }

  function fbm2D(x, y, octaves, seed) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    const s = seed || 101;
    for (let i = 0; i < octaves; i++) {
      val += amp * valueNoise2D(x * freq, y * freq, s + i * 79);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return val / norm;
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(a, b, t) {
    return a + wrapAngle(b - a) * t;
  }

  function wrapTime(t, period) {
    let r = t % period;
    if (r < 0) r += period;
    return r;
  }

  // Periodic smooth bump centered at t0 with half-width hw
  function periodicBump(t, t0, hw, period) {
    let d = t - t0;
    if (d > period * 0.5) d -= period;
    if (d < -period * 0.5) d += period;
    const u = Math.abs(d) / hw;
    if (u >= 1) return 0;
    const s = 1 - u * u;
    return s * s * s;
  }

  // Periodic plateau: rises from tStart to tStart+fadeIn, holds until tEnd-fadeOut, falls to tEnd
  function periodicWindow(t, tStart, tEnd, fadeIn, fadeOut, period) {
    const tt = wrapTime(t, period);
    let local = tt - tStart;
    if (local < 0) local += period;
    let dur = tEnd - tStart;
    if (dur < 0) dur += period;
    if (local > dur) return 0;
    if (local < fadeIn) return smootherstep(0, fadeIn, local);
    if (local > dur - fadeOut) return smootherstep(dur, dur - fadeOut, local);
    return 1;
  }

  // Evaluate closed Catmull-Rom spline with arbitrary keyframe times over [0, period)
  function evalPeriodicSpline(keys, t, period) {
    const tt = wrapTime(t, period);
    const n = keys.length;
    let i1 = n - 1;
    for (let i = 0; i < n; i++) {
      if (keys[i].t <= tt) i1 = i;
      else break;
    }
    const i0 = (i1 - 1 + n) % n;
    const i2 = (i1 + 1) % n;
    const i3 = (i1 + 2) % n;

    const k0 = keys[i0];
    const k1 = keys[i1];
    const k2 = keys[i2];
    const k3 = keys[i3];

    let dt12 = k2.t - k1.t;
    if (dt12 <= 0) dt12 += period;
    let dt01 = k1.t - k0.t;
    if (dt01 <= 0) dt01 += period;
    let dt23 = k3.t - k2.t;
    if (dt23 <= 0) dt23 += period;

    let elapsed = tt - k1.t;
    if (elapsed < 0) elapsed += period;
    const u = clamp(elapsed / dt12, 0, 1);

    const u2 = u * u;
    const u3 = u2 * u;

    // Hermite tangents using Catmull-Rom with non-uniform dt protection
    function interpCoord(c0, c1, c2, c3) {
      // If segment is stationary (k1 == k2), keep tangent zero for clean pause
      const v01 = (c1 - c0) / dt01;
      const v12 = (c2 - c1) / dt12;
      const v23 = (c3 - c2) / dt23;

      let m1 = 0.5 * (v01 + v12) * dt12;
      let m2 = 0.5 * (v12 + v23) * dt12;

      if (Math.abs(c2 - c1) < 1e-4) {
        m1 = 0;
        m2 = 0;
      } else {
        if (Math.abs(c1 - c0) < 1e-4) m1 = 0;
        if (Math.abs(c3 - c2) < 1e-4) m2 = 0;
      }

      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      return h00 * c1 + h10 * m1 + h01 * c2 + h11 * m2;
    }

    const x = interpCoord(k0.x, k1.x, k2.x, k3.x);
    const z = interpCoord(k0.z, k1.z, k2.z, k3.z);
    return { x, z };
  }

  G.MathUtils = {
    mulberry32,
    hash2,
    clamp,
    lerp,
    smoothstep,
    smootherstep,
    valueNoise2D,
    fbm2D,
    wrapAngle,
    lerpAngle,
    wrapTime,
    periodicBump,
    periodicWindow,
    evalPeriodicSpline,
  };
})();
