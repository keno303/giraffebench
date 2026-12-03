/* textures.js – every pixel is generated at runtime, so index.html works from
   file:// with zero external assets. */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util;
  var T = GIR.textures = {};

  /* reticulated giraffe coat: cream "mortar" between irregular brown patches */
  T.coat = function (o) {
    o = o || {};
    var cols = o.cols || 8, rows = o.rows || 8;
    var size = o.size || 512;
    var seed = o.seed || 3;
    var base = o.base || '#efe0c2';
    var dark = o.dark || '#a45a20';
    var light = o.light || '#d68b3c';
    var gap = o.gap === undefined ? 0.16 : o.gap;      // fraction of cell left as mortar
    var fade = o.fade || 0;                             // 0 = full strength everywhere
    var c = U.canvas(size, size);
    if (!c) return null;
    var ctx = c.getContext('2d');
    var rnd = U.rng(seed);

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    var cw = size / cols, ch = size / rows;
    for (var j = 0; j < rows; j++) {
      for (var i = 0; i < cols; i++) {
        var cx = (i + 0.5 + (rnd() - 0.5) * 0.42) * cw;
        var cy = (j + 0.5 + (rnd() - 0.5) * 0.42) * ch;
        var rx = cw * (0.5 - gap * 0.5) * (0.86 + rnd() * 0.3);
        var ry = ch * (0.5 - gap * 0.5) * (0.86 + rnd() * 0.3);
        var t = rnd();
        var col = U.mix(dark, light, t * t);
        var alpha = 1 - fade * rnd();
        // draw 3x3 so patches wrap seamlessly over the UV seam
        for (var oy = -1; oy <= 1; oy++) {
          for (var ox = -1; ox <= 1; ox++) {
            var px = cx + ox * size, py = cy + oy * size;
            if (px < -cw || px > size + cw || py < -ch || py > size + ch) continue;
            var sub = U.rng(seed + i * 131 + j * 977 + (ox + 1) * 37 + (oy + 1) * 71);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = col;
            U.blob(ctx, px, py, rx, ry, sub, 10 + ((i + j) % 4), 0.24);
            ctx.fill();
            // slightly darker rim gives the patches depth
            ctx.globalAlpha = alpha * 0.35;
            ctx.strokeStyle = U.mix(dark, '#5e3210', 0.5);
            ctx.lineWidth = Math.max(1.5, size / 300);
            ctx.stroke();
          }
        }
      }
    }
    ctx.globalAlpha = 1;

    // fine mottling / hair grain
    for (var k = 0; k < size * 3; k++) {
      var x = rnd() * size, y = rnd() * size;
      ctx.globalAlpha = 0.05 + rnd() * 0.09;
      ctx.fillStyle = rnd() < 0.5 ? '#ffffff' : '#3a2410';
      ctx.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
    return U.tex(c, { repeat: o.repeat || [1, 1] });
  };

  /* lower legs: pale, almost white, with faint smudges */
  T.leg = function (o) {
    o = o || {};
    var size = o.size || 256;
    var c = U.canvas(size, size);
    if (!c) return null;
    var ctx = c.getContext('2d');
    var rnd = U.rng(o.seed || 11);
    var g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#e9d9ba');
    g.addColorStop(0.45, '#f2e8d5');
    g.addColorStop(1, '#faf5ea');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    for (var j = 0; j < 5; j++) {
      for (var i = 0; i < 5; i++) {
        var cx = (i + 0.5 + (rnd() - 0.5) * 0.5) * size / 5;
        var cy = (rnd() * 0.55) * size;              // spots only near the top
        var a = 0.5 * (1 - cy / (size * 0.6));
        if (a <= 0.02) continue;
        ctx.globalAlpha = a;
        ctx.fillStyle = U.mix('#b06a2c', '#d68b3c', rnd());
        U.blob(ctx, cx, cy, size / 14, size / 16, U.rng(i * 53 + j * 17), 9, 0.3);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (var k = 0; k < 900; k++) {
      ctx.globalAlpha = 0.05 + rnd() * 0.06;
      ctx.fillStyle = rnd() < 0.5 ? '#ffffff' : '#8a6a44';
      ctx.fillRect(rnd() * size, rnd() * size, 1, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
    return U.tex(c, { repeat: [1, 1] });
  };

  /* savannah grass */
  T.grass = function (o) {
    o = o || {};
    var size = o.size || 512;
    var c = U.canvas(size, size);
    if (!c) return null;
    var ctx = c.getContext('2d');
    var rnd = U.rng(o.seed || 21);
    ctx.fillStyle = o.base || '#7e8c46';
    ctx.fillRect(0, 0, size, size);
    var i, k;
    for (i = 0; i < 260; i++) {                        // broad colour variation
      ctx.globalAlpha = 0.16 + rnd() * 0.2;
      ctx.fillStyle = U.mix('#6b7a3a', '#a9a459', rnd());
      U.blob(ctx, rnd() * size, rnd() * size, size * (0.05 + rnd() * 0.12), size * (0.04 + rnd() * 0.1), U.rng(i * 7 + 3), 8, 0.35);
      ctx.fill();
    }
    for (i = 0; i < 5200; i++) {                        // blades
      ctx.globalAlpha = 0.18 + rnd() * 0.5;
      ctx.strokeStyle = U.mix('#5d6b30', '#b7b268', rnd());
      ctx.lineWidth = 1 + rnd() * 1.6;
      var x = rnd() * size, y = rnd() * size, len = 3 + rnd() * 9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 5, y - len);
      ctx.stroke();
    }
    for (k = 0; k < 90; k++) {                          // dry patches
      ctx.globalAlpha = 0.2 + rnd() * 0.25;
      ctx.fillStyle = U.mix('#9a8b52', '#7a6a3c', rnd());
      U.blob(ctx, rnd() * size, rnd() * size, size * (0.02 + rnd() * 0.05), size * (0.02 + rnd() * 0.05), U.rng(k * 31 + 5), 9, 0.4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return U.tex(c, { repeat: o.repeat || [1, 1] });
  };

  /* trodden dirt track */
  T.dirt = function (o) {
    o = o || {};
    var size = o.size || 256;
    var c = U.canvas(size, size);
    if (!c) return null;
    var ctx = c.getContext('2d');
    var rnd = U.rng(o.seed || 33);
    ctx.fillStyle = '#9a805a';
    ctx.fillRect(0, 0, size, size);
    for (var i = 0; i < 700; i++) {
      ctx.globalAlpha = 0.1 + rnd() * 0.3;
      ctx.fillStyle = U.mix('#7d6444', '#bda584', rnd());
      U.blob(ctx, rnd() * size, rnd() * size, 2 + rnd() * 14, 2 + rnd() * 12, U.rng(i * 13 + 1), 8, 0.4);
      ctx.fill();
    }
    for (var k = 0; k < 400; k++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.4;
      ctx.fillStyle = rnd() < 0.5 ? '#6b563a' : '#c8b492';
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, 0.6 + rnd() * 2.2, 0, U.TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return U.tex(c, { repeat: o.repeat || [1, 1] });
  };

  /* soft radial blob used for the fake contact shadow under the animal */
  T.blobShadow = function () {
    var size = 128;
    var c = U.canvas(size, size);
    if (!c) return null;
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

})(typeof window !== 'undefined' ? window : globalThis);
