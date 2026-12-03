/* util.js – small math helpers, seeded RNG, lofted geometry, canvas textures.
   Everything hangs off the global GIR namespace so index.html can load plain
   <script> tags from file:// (no modules, no build step). */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util = {};

  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smoothstep = function (e0, e1, x) {
    var t = U.clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.damp = function (a, b, lambda, dt) { return U.lerp(a, b, 1 - Math.exp(-lambda * dt)); };
  U.TAU = Math.PI * 2;

  /* deterministic RNG so the animal looks the same on every reload */
  U.rng = function (seed) {
    var a = (seed >>> 0) || 1;
    var f = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = function (lo, hi) { return lo + (hi - lo) * f(); };
    f.int = function (lo, hi) { return Math.floor(lo + (hi - lo + 1) * f()); };
    f.pick = function (arr) { return arr[Math.floor(f() * arr.length) % arr.length]; };
    f.sign = function () { return f() < 0.5 ? -1 : 1; };
    return f;
  };

  /* ------------------------------------------------------------------ *
   * makeLoft(sections, radial, opts)
   *   sections: [{p:[x,y,z], w:halfWidth, h:halfHeight}, ...]
   *   Sweeps an ellipse along the section centres. "w" is measured along the
   *   side vector (cross(tangent, upHint)), "h" along the resulting up vector,
   *   so a body authored along +X gets w = half width (Z) and h = half height (Y).
   * ------------------------------------------------------------------ */
  U.makeLoft = function (sections, radial, opts) {
    opts = opts || {};
    var vScale = (opts.vScale === undefined) ? 1 : opts.vScale;
    var upHint = new THREE.Vector3().fromArray(opts.upHint || [0, 1, 0]);
    var n = sections.length, i, j;

    var C = [], T = [], R = [], UP = [];
    for (i = 0; i < n; i++) C.push(new THREE.Vector3().fromArray(sections[i].p));
    for (i = 0; i < n; i++) {
      var t = new THREE.Vector3();
      if (i === 0) t.copy(C[1]).sub(C[0]);
      else if (i === n - 1) t.copy(C[n - 1]).sub(C[n - 2]);
      else t.copy(C[i + 1]).sub(C[i - 1]);
      if (t.lengthSq() < 1e-12) t.set(1, 0, 0);
      T.push(t.normalize());
    }
    for (i = 0; i < n; i++) {
      var r = new THREE.Vector3().crossVectors(T[i], upHint);
      if (r.lengthSq() < 1e-10) r.crossVectors(T[i], new THREE.Vector3(0, 0, 1));
      r.normalize();
      var u = new THREE.Vector3().crossVectors(r, T[i]).normalize();
      if (u.dot(upHint) < 0) { r.negate(); u.crossVectors(r, T[i]).normalize(); }
      R.push(r); UP.push(u);
    }

    var cum = [0];
    for (i = 1; i < n; i++) cum[i] = cum[i - 1] + C[i].distanceTo(C[i - 1]);
    var total = cum[n - 1] || 1;

    var pos = [], uv = [], idx = [];
    for (i = 0; i < n; i++) {
      var s = sections[i];
      for (j = 0; j <= radial; j++) {
        var a = (j / radial) * U.TAU, ca = Math.cos(a), sa = Math.sin(a);
        pos.push(
          C[i].x + R[i].x * ca * s.w + UP[i].x * sa * s.h,
          C[i].y + R[i].y * ca * s.w + UP[i].y * sa * s.h,
          C[i].z + R[i].z * ca * s.w + UP[i].z * sa * s.h
        );
        uv.push(j / radial, (cum[i] / total) * vScale);
      }
    }
    var stride = radial + 1;
    for (i = 0; i < n - 1; i++) {
      for (j = 0; j < radial; j++) {
        var a0 = i * stride + j, b0 = a0 + 1, c0 = a0 + stride, d0 = c0 + 1;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
    }

    // flat caps (authored sections taper to a small radius, so these are tiny)
    if (opts.capStart !== false && sections[0].w > 1e-4) {
      var cs = pos.length / 3;
      pos.push(C[0].x, C[0].y, C[0].z); uv.push(0.5, 0);
      for (j = 0; j < radial; j++) idx.push(cs, j, j + 1);
    }
    if (opts.capEnd !== false && sections[n - 1].w > 1e-4) {
      var ce = pos.length / 3, base = (n - 1) * stride;
      pos.push(C[n - 1].x, C[n - 1].y, C[n - 1].z); uv.push(0.5, 1);
      for (j = 0; j < radial; j++) idx.push(ce, base + j + 1, base + j);
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  /* rounded helper: shrink the first/last section so caps disappear */
  U.roundEnds = function (sections, k) {
    k = k === undefined ? 0.55 : k;
    var out = sections.map(function (s) { return { p: s.p.slice(), w: s.w, h: s.h }; });
    var a = out[0], b = out[out.length - 1];
    a.w *= k; a.h *= k;
    b.w *= k; b.h *= k;
    return out;
  };

  /* --------------------------------------------------------------- *
   * canvas helpers (no-ops when running headless in node)
   * --------------------------------------------------------------- */
  U.hasDOM = typeof document !== 'undefined' && !!document.createElement;

  U.canvas = function (w, h) {
    if (!U.hasDOM) return null;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };

  U.tex = function (canvas, opts) {
    if (!canvas) return null;
    opts = opts || {};
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
    t.anisotropy = opts.anisotropy || 8;
    t.needsUpdate = true;
    return t;
  };

  /* organic blob path (used for the coat patches) */
  U.blob = function (ctx, cx, cy, rx, ry, rnd, points, wobble) {
    points = points || 11;
    wobble = wobble === undefined ? 0.26 : wobble;
    var pts = [], i;
    for (i = 0; i < points; i++) {
      var a = (i / points) * U.TAU;
      var k = 1 + (rnd() - 0.5) * 2 * wobble;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    ctx.beginPath();
    for (i = 0; i < points; i++) {
      var p = pts[i], q = pts[(i + 1) % points];
      var mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.quadraticCurveTo(p[0], p[1], mx, my);
    }
    var last = pts[0];
    ctx.quadraticCurveTo(pts[points - 1][0], pts[points - 1][1], (pts[points - 1][0] + last[0]) / 2, (pts[points - 1][1] + last[1]) / 2);
    ctx.quadraticCurveTo(last[0], last[1], (last[0] + pts[1][0]) / 2, (last[1] + pts[1][1]) / 2);
    ctx.closePath();
  };

  U.mix = function (c1, c2, t) {
    var a = U.hex(c1), b = U.hex(c2);
    return 'rgb(' + Math.round(U.lerp(a[0], b[0], t)) + ',' +
      Math.round(U.lerp(a[1], b[1], t)) + ',' +
      Math.round(U.lerp(a[2], b[2], t)) + ')';
  };
  U.hex = function (h) {
    if (typeof h !== 'string') return h;
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };

})(typeof window !== 'undefined' ? window : globalThis);
