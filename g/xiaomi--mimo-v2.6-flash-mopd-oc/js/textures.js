/* textures.js — every pixel is generated at runtime, so index.html works from file:// */
(function (G) {
  'use strict';

  function canvas(size, h) {
    var c = document.createElement('canvas');
    c.width = size; c.height = h || size;
    return c;
  }

  /* ---------------------------------------------------------------- coat ---
     Reticulated giraffe pattern: irregular polygons separated by cream lines.
     Drawn with a 3x3 wrap so the texture tiles seamlessly on any surface.   */
  function makeCoat(opts) {
    opts = opts || {};
    var size = opts.size || 1024;
    var cells = opts.cells || 6;
    var seed = opts.seed || 11;
    var base = opts.base || '#ecdfba';
    var lineW = opts.lineW != null ? opts.lineW : 0.048;
    var scale = opts.scale != null ? opts.scale : 1;   // patch size multiplier
    var fade = opts.fade || 0;                          // bottom fraction washed to cream

    var cv = canvas(size), ctx = cv.getContext('2d');
    var rng = G.mulberry32(seed);
    var cell = size / cells;

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    var polys = [], gx, gy, k;
    for (gy = 0; gy < cells; gy++) {
      for (gx = 0; gx < cells; gx++) {
        var cx = (gx + 0.5) * cell + (rng() - 0.5) * cell * 0.30;
        var cy = (gy + 0.5) * cell + (rng() - 0.5) * cell * 0.30;
        /* sized so neighbouring patches just overlap — the cream stroke then
           carves the thin separations that make it read as a mosaic */
        var R = cell * 0.47 * scale * (0.92 + rng() * 0.20);
        var n = 5 + ((rng() * 3) | 0);
        var pts = [];
        for (k = 0; k < n; k++) {
          var a = (k / n) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / n) * 0.55;
          var r = R * (0.90 + rng() * 0.20);
          pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
        var hue = 21 + (rng() - 0.5) * 11;
        var sat = 50 + rng() * 16;
        var lig = 34 + rng() * 11;
        polys.push({
          pts: pts,
          fill: 'hsl(' + hue + ',' + sat + '%,' + lig + '%)',
          blobs: [
            [cx + (rng() - 0.5) * R, cy + (rng() - 0.5) * R, R * (0.5 + rng() * 0.5),
             'hsla(' + (hue - 6) + ',' + (sat + 10) + '%,' + (lig - 13) + '%,0.5)'],
            [cx + (rng() - 0.5) * R, cy + (rng() - 0.5) * R, R * (0.4 + rng() * 0.5),
             'hsla(' + (hue + 8) + ',' + (sat - 6) + '%,' + (lig + 14) + '%,0.4)']
          ]
        });
      }
    }

    var offs = [-size, 0, size], ox, oy, i, j;

    function trace(p, dx, dy) {
      ctx.beginPath();
      ctx.moveTo(p.pts[0][0] + dx, p.pts[0][1] + dy);
      for (var q = 1; q < p.pts.length; q++) ctx.lineTo(p.pts[q][0] + dx, p.pts[q][1] + dy);
      ctx.closePath();
    }

    /* 1. fills + interior mottling */
    for (i = 0; i < polys.length; i++) {
      for (ox = 0; ox < 3; ox++) for (oy = 0; oy < 3; oy++) {
        var dx = offs[ox], dy = offs[oy], p = polys[i];
        trace(p, dx, dy);
        ctx.fillStyle = p.fill;
        ctx.fill();
        ctx.save();
        ctx.clip();
        for (j = 0; j < p.blobs.length; j++) {
          var b = p.blobs[j];
          var g = ctx.createRadialGradient(b[0] + dx, b[1] + dy, 0, b[0] + dx, b[1] + dy, b[2]);
          g.addColorStop(0, b[3]);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, size);
        }
        ctx.restore();
      }
    }

    /* 2. cream separations on top — this is what makes it read as a mosaic */
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = base;
    ctx.lineWidth = cell * lineW;
    for (i = 0; i < polys.length; i++) {
      for (ox = 0; ox < 3; ox++) for (oy = 0; oy < 3; oy++) {
        trace(polys[i], offs[ox], offs[oy]);
        ctx.stroke();
      }
    }

    /* 3. optional wash towards cream at the bottom (lower legs) */
    if (fade > 0) {
      var gg = ctx.createLinearGradient(0, size * (1 - fade), 0, size);
      gg.addColorStop(0, 'rgba(0,0,0,0)');
      gg.addColorStop(0.55, 'rgba(236,223,186,0.55)');
      gg.addColorStop(1, 'rgba(240,231,203,1)');
      ctx.fillStyle = gg;
      ctx.fillRect(0, size * (1 - fade), size, size * fade);
    }

    /* 4. fine grain */
    var img = ctx.getImageData(0, 0, size, size), d = img.data;
    for (i = 0; i < d.length; i += 4) {
      var nse = (rng() - 0.5) * 13;
      d[i] += nse; d[i + 1] += nse; d[i + 2] += nse;
    }
    ctx.putImageData(img, 0, 0);

    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* --------------------------------------------------------------- ground ---
     Tileable by construction: every term is a sine with an integer frequency,
     so the pattern wraps exactly at the canvas edge.                          */
  function makeGround(size) {
    size = size || 256;
    var cv = canvas(size), ctx = cv.getContext('2d');
    var rng = G.mulberry32(4242);
    var i, x, y;

    /* a handful of directional sine bands -> soft blotches that tile */
    var bands = [];
    for (i = 0; i < 7; i++) {
      bands.push({
        fx: 1 + ((rng() * 5) | 0), fy: 1 + ((rng() * 5) | 0),
        px: rng() * 6.283, py: rng() * 6.283,
        amp: 1 / (1 + i * 0.8)
      });
    }
    var norm = 0;
    for (i = 0; i < bands.length; i++) norm += bands[i].amp;

    var img = ctx.createImageData(size, size), d = img.data;
    var TAU = Math.PI * 2;
    for (y = 0; y < size; y++) {
      for (x = 0; x < size; x++) {
        var n = 0;
        for (i = 0; i < bands.length; i++) {
          var b = bands[i];
          n += b.amp * Math.sin(TAU * b.fx * x / size + b.px) *
                       Math.sin(TAU * b.fy * y / size + b.py);
        }
        n = (n / norm) * 0.5 + 0.5;                 /* 0..1 */
        var n2 = Math.sin(TAU * 3 * x / size + 1.1) * Math.sin(TAU * 2 * y / size + 0.4);
        var v = G.clamp(n * 0.75 + (n2 * 0.5 + 0.5) * 0.25, 0, 1);
        /* ramp: greenish grass -> dry straw -> bare earth */
        var r, g, bl;
        if (v < 0.5) { var k = v / 0.5; r = 104 + 52 * k; g = 118 + 22 * k; bl = 62 + 26 * k; }
        else { var k2 = (v - 0.5) / 0.5; r = 156 + 30 * k2; g = 140 - 18 * k2; bl = 88 - 14 * k2; }
        var grain = (rng() - 0.5) * 26;
        var o = (y * size + x) * 4;
        d[o] = r + grain; d[o + 1] = g + grain; d[o + 2] = bl + grain * 0.8; d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    /* dry grass strokes on top */
    ctx.lineWidth = 1;
    for (i = 0; i < 900; i++) {
      var px2 = rng() * size, py2 = rng() * size, len = 2 + rng() * 5;
      var ang = rng() * Math.PI * 2;
      ctx.strokeStyle = 'hsla(' + (48 + rng() * 22) + ',' + (25 + rng() * 30) + '%,' +
                        (40 + rng() * 35) + '%,0.45)';
      ctx.beginPath();
      ctx.moveTo(px2, py2);
      ctx.lineTo(px2 + Math.cos(ang) * len, py2 + Math.sin(ang) * len);
      ctx.stroke();
    }

    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* ---------------------------------------------------------------- grass --- */
  function makeGrassBlade(size) {
    size = size || 128;
    var cv = canvas(size, size), ctx = cv.getContext('2d');
    var rng = G.mulberry32(99);
    ctx.clearRect(0, 0, size, size);
    for (var i = 0; i < 16; i++) {
      var x0 = size * (0.12 + rng() * 0.76);
      var lean = (rng() - 0.5) * size * 0.55;
      var h = size * (0.45 + rng() * 0.52);
      var w = size * (0.028 + rng() * 0.03);
      var tipX = x0 + lean, tipY = size - h;
      var cX = x0 + lean * 0.35, cY = size - h * 0.55;
      var hue = 52 + rng() * 26, sat = 30 + rng() * 30, lig = 30 + rng() * 26;
      ctx.fillStyle = 'hsl(' + hue + ',' + sat + '%,' + lig + '%)';
      ctx.beginPath();
      ctx.moveTo(x0 - w, size);
      ctx.quadraticCurveTo(cX - w * 0.7, cY, tipX, tipY);
      ctx.quadraticCurveTo(cX + w * 0.7, cY, x0 + w, size);
      ctx.closePath();
      ctx.fill();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  G.textures = {
    makeCoat: makeCoat,
    makeGround: makeGround,
    makeGrassBlade: makeGrassBlade
  };

})(window.G = window.G || {});
