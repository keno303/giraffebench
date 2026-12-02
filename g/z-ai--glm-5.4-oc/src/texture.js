// texture.js — procedural canvases: giraffe skin, fur bump, ground, grass, bark, leaves, cloud.
window.G = window.G || {};
(function (G) {
  'use strict';

  // Tileable giraffe pattern: jittered-grid Voronoi with domain warp, cream lines, brown patches.
  G.makeSkinCanvas = function (size, cells, opt) {
    var rnd = G.mulberry32(opt.seed || 7);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    var img = ctx.createImageData(size, size), d = img.data;
    var cs = size / cells, N = cells * cells;
    var pts = new Float32Array(N * 2), col = new Float32Array(N * 3);
    for (var j = 0; j < cells; j++) for (var i = 0; i < cells; i++) {
      var k = j * cells + i;
      pts[k * 2] = (i + 0.2 + 0.6 * rnd()) * cs;
      pts[k * 2 + 1] = (j + 0.2 + 0.6 * rnd()) * cs;
      var c = G.hslToRgb(
        opt.hue[0] + (opt.hue[1] - opt.hue[0]) * rnd(),
        opt.sat[0] + (opt.sat[1] - opt.sat[0]) * rnd(),
        opt.lit[0] + (opt.lit[1] - opt.lit[0]) * rnd());
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
    }
    var half = size / 2;
    var warpA = G.makeNoiseGrid(rnd, 48, size), warpB = G.makeNoiseGrid(rnd, 48, size);
    var lineW = opt.lineFrac * cs, warp = opt.warp;
    var cream = opt.cream || [0.96, 0.92, 0.82];
    var o = 0;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++, o += 4) {
        var wx = x + warp * (warpA(x, y) - 0.5);
        var wy = y + warp * (warpB(x, y + 31) - 0.5);
        var ci = Math.floor(wx / cs), cj = Math.floor(wy / cs);
        var d1 = 1e9, d2 = 1e9, k1 = 0;
        for (var dj = -1; dj <= 1; dj++) for (var di = -1; di <= 1; di++) {
          var kk = (((cj + dj + cells) % cells) * cells) + ((ci + di + cells) % cells);
          var dx = wx - pts[kk * 2], dy = wy - pts[kk * 2 + 1];
          if (dx > half) dx -= size; else if (dx < -half) dx += size;
          if (dy > half) dy -= size; else if (dy < -half) dy += size;
          var dd = Math.sqrt(dx * dx + dy * dy);
          if (dd < d1) { d2 = d1; d1 = dd; k1 = kk; } else if (dd < d2) d2 = dd;
        }
        var edge = d2 - d1, g = G.hash2(x, y) - 0.5, r, gg, b;
        if (edge < lineW) {
          var sh = 0.90 + 0.10 * (edge / lineW) + g * 0.06;
          r = cream[0] * sh; gg = cream[1] * sh; b = cream[2] * sh;
        } else {
          var t = G.clamp((edge - lineW) / (cs * 0.5), 0, 1);
          var sh2 = (0.88 + 0.12 * t) * (1 + g * 0.16);
          r = col[k1 * 3] * sh2; gg = col[k1 * 3 + 1] * sh2; b = col[k1 * 3 + 2] * sh2;
        }
        d[o] = r * 255; d[o + 1] = gg * 255; d[o + 2] = b * 255; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  };

  // Anisotropic (vertically stretched) tileable noise for fur bump maps.
  G.makeFurBumpCanvas = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    var img = ctx.createImageData(size, size), d = img.data;
    var nA = G.makeNoiseGrid(rnd, 64, size), nB = G.makeNoiseGrid(rnd, 32, size);
    var o = 0;
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++, o += 4) {
      var v = 0.55 * G.hash2(x, y) + 0.30 * nA(x, y) + 0.15 * nB(x * 1, y * 0.25);
      v = G.clamp(v, 0, 1) * 255;
      d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  };

  // Savanna ground: dry grass with greener patches, soil speckles; returns {color, bump}
  G.makeGroundCanvases = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    var bv = G.makeCanvas(size, size), bctx = bv.getContext('2d');
    var img = ctx.createImageData(size, size), d = img.data;
    var bimg = bctx.createImageData(size, size), bd = bimg.data;
    var nBig = G.makeNoiseGrid(rnd, 16, size), nMid = G.makeNoiseGrid(rnd, 96, size);
    var dry = [0.80, 0.69, 0.44], green = [0.66, 0.66, 0.38], soil = [0.58, 0.48, 0.32];
    var o = 0;
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++, o += 4) {
      var a = nBig(x, y), m = nMid(x, y), h = G.hash2(x, y), hs = G.hash2(x * 3 + 7, y * 5 + 1);
      var t = G.smoothstep(0.40, 0.72, a) * 0.8, soilT = G.smoothstep(0.80, 0.93, m * 0.6 + h * 0.4);
      var grain = 0.85 + 0.3 * hs;
      var r = G.lerp(dry[0], green[0], t), g = G.lerp(dry[1], green[1], t), b = G.lerp(dry[2], green[2], t);
      r = G.lerp(r, soil[0], soilT); g = G.lerp(g, soil[1], soilT); b = G.lerp(b, soil[2], soilT);
      var blade = G.smoothstep(0.86, 1.0, nMid(x, y * 0.2)) * 0.12;
      d[o] = G.clamp((r * grain + blade), 0, 1) * 255;
      d[o + 1] = G.clamp((g * grain + blade), 0, 1) * 255;
      d[o + 2] = G.clamp((b * grain + blade * 0.5), 0, 1) * 255;
      d[o + 3] = 255;
      var bv2 = 0.5 + 0.3 * (hs - 0.5) + 0.2 * (m - 0.5);
      bd[o] = bd[o + 1] = bd[o + 2] = G.clamp(bv2, 0, 1) * 255; bd[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); bctx.putImageData(bimg, 0, 0);
    return { color: cv, bump: bv };
  };

  // Grass tuft sprite (alpha): several tapered blades from the bottom centre.
  G.makeGrassCanvas = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    for (var i = 0; i < 26; i++) {
      var x0 = size * (0.25 + 0.5 * rnd()), x1 = x0 + (rnd() - 0.5) * size * 0.5, h = size * (0.45 + 0.5 * rnd());
      var g = rnd();
      ctx.strokeStyle = g < 0.5 ? 'rgba(176,150,70,' + (0.85 + 0.15 * rnd()) + ')' : (g < 0.8 ? 'rgba(120,140,60,0.95)' : 'rgba(96,110,50,0.95)');
      ctx.lineWidth = size * (0.012 + 0.012 * rnd());
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, size); ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.3, size - h * 0.6, x1, size - h); ctx.stroke();
    }
    return cv;
  };

  G.makeBarkCanvas = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    var img = ctx.createImageData(size, size), d = img.data;
    var n = G.makeNoiseGrid(rnd, 24, size);
    var o = 0;
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++, o += 4) {
      var v = 0.45 + 0.35 * n(x * 0.15, y) + 0.2 * (G.hash2(x, y) - 0.5);
      d[o] = G.clamp(v * 1.05, 0, 1) * 255; d[o + 1] = G.clamp(v * 0.85, 0, 1) * 255; d[o + 2] = G.clamp(v * 0.65, 0, 1) * 255; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  };

  G.makeLeafCanvas = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    var img = ctx.createImageData(size, size), d = img.data;
    var n = G.makeNoiseGrid(rnd, 40, size);
    var o = 0;
    for (var y = 0; y < size; y++) for (var x = 0; x < size; x++, o += 4) {
      var v = n(x, y), h = G.hash2(x * 2, y * 3);
      var r = 0.22 + 0.18 * v + 0.08 * h, g = 0.34 + 0.22 * v + 0.06 * h, b = 0.12 + 0.08 * v;
      d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  };

  // Soft cloud puff (alpha)
  G.makeCloudCanvas = function (size, seed) {
    var rnd = G.mulberry32(seed);
    var cv = G.makeCanvas(size, size), ctx = cv.getContext('2d');
    for (var i = 0; i < 14; i++) {
      var x = size * (0.3 + 0.4 * rnd()), y = size * (0.35 + 0.3 * rnd()), r = size * (0.12 + 0.2 * rnd());
      var gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,252,246,0.55)'); gr.addColorStop(1, 'rgba(255,252,246,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return cv;
  };
})(window.G);
