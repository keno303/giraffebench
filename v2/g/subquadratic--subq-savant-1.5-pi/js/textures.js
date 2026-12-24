/* Procedurally painted textures. Nothing is loaded from disk or network. */
(function () {
  'use strict';
  const G = window.G;

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  G.makeCanvas = makeCanvas;

  function canvasTexture(canvas, opts) {
    opts = opts || {};
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = opts.wrapS || THREE.RepeatWrapping;
    tex.wrapT = opts.wrapT || THREE.RepeatWrapping;
    if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    tex.anisotropy = opts.anisotropy || 8;
    tex.needsUpdate = true;
    return tex;
  }
  G.canvasTexture = canvasTexture;

  function hexToRgb(hex) {
    if (hex[0] === '#') hex = hex.slice(1);
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }

  // Periodic Voronoi coat texture: irregular patches separated by pale lines.
  // Each animal gets its own palette, cell density, line width and organic distortion.
  G.makeCoatTexture = function (o) {
    const size = o.size || 512;
    const cols = o.cols, rows = o.rows;
    const palette = o.palette.map(hexToRgb);
    const line = hexToRgb(o.lineColor);
    const rng = G.mulberry32(o.seed || 1);
    const seeds = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        seeds.push({
          x: (i + 0.5 + (rng() - 0.5) * (o.jitter === undefined ? 0.72 : o.jitter)) / cols,
          y: (j + 0.5 + (rng() - 0.5) * (o.jitter === undefined ? 0.72 : o.jitter)) / rows,
          c: palette[Math.floor(rng() * palette.length) % palette.length],
          shade: 0.86 + rng() * 0.26
        });
      }
    }
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const lineWidth = o.lineWidth === undefined ? 0.13 : o.lineWidth;
    const softness = o.softness === undefined ? 0.035 : o.softness;
    const warp = o.warp === undefined ? 0.035 : o.warp;
    const warp2 = o.warp2 === undefined ? 0.018 : o.warp2;
    const mottle = o.mottle === undefined ? 0.09 : o.mottle;
    const warm = o.warm || [1.0, 0.96, 0.9];

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        let u = (px + 0.5) / size;
        let v = (py + 0.5) / size;
        // Periodic organic warp so patches look hand painted instead of polygonal.
        const wu = u + warp * Math.sin(G.TWO_PI * (v * 2 + 0.13) + o.seed) + warp2 * Math.sin(G.TWO_PI * (v * 3 + u * 1 + 0.6));
        const wv = v + warp * Math.sin(G.TWO_PI * (u * 2 + 0.37) + o.seed * 0.7) + warp2 * Math.sin(G.TWO_PI * (u * 3 - v + 0.2));
        let d1 = 1e9, d2 = 1e9, c1 = palette[0], shade = 1;
        for (let k = 0; k < seeds.length; k++) {
          const s = seeds[k];
          let dx = wu - s.x; if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
          let dy = wv - s.y; if (dy > 0.5) dy -= 1; else if (dy < -0.5) dy += 1;
          const d = Math.sqrt((dx * cols) * (dx * cols) + (dy * rows) * (dy * rows));
          if (d < d1) { d2 = d1; d1 = d; c1 = s.c; shade = s.shade; }
          else if (d < d2) { d2 = d; }
        }
        const edge = d2 - d1;
        let f = (edge - lineWidth * 0.5) / Math.max(0.0001, softness);
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        f = f * f * (3 - 2 * f);
        // subtle large-scale mottling and fine grain
        const mot = 1 + mottle * Math.sin(u * 31.0 + v * 17.0 + o.seed) * Math.sin(v * 23.0 - u * 11.0);
        const grain = 1 + (rng() - 0.5) * 0.06;
        const r = (line[0] + (c1[0] * shade * mot - line[0]) * f) * grain * warm[0];
        const g = (line[1] + (c1[1] * shade * mot - line[1]) * f) * grain * warm[1];
        const b = (line[2] + (c1[2] * shade * mot - line[2]) * f) * grain * warm[2];
        const idx = (py * size + px) * 4;
        data[idx] = Math.max(0, Math.min(255, r));
        data[idx + 1] = Math.max(0, Math.min(255, g));
        data[idx + 2] = Math.max(0, Math.min(255, b));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvasTexture(canvas, { anisotropy: o.anisotropy || 8 });
  };

  // Soft earthy detail map for the terrain, multiplied with vertex colours.
  G.makeGroundDetailTexture = function () {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = G.mulberry32(4242);
    ctx.fillStyle = '#e9e2d3';
    ctx.fillRect(0, 0, size, size);
    // broad blotches
    for (let i = 0; i < 900; i++) {
      const x = rng() * size, y = rng() * size, r = 6 + rng() * 36;
      const dark = rng() > 0.45;
      const a = 0.025 + rng() * 0.055;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, dark ? 'rgba(70,56,32,' + a + ')' : 'rgba(255,247,220,' + a + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // fine grass / pebble strokes, wrapped at edges
    for (let i = 0; i < 5000; i++) {
      const x = rng() * size, y = rng() * size;
      const len = 1 + rng() * 5;
      const ang = rng() * Math.PI;
      const dark = rng() > 0.5;
      ctx.strokeStyle = dark ? 'rgba(58,48,26,' + (0.04 + rng() * 0.12) + ')' : 'rgba(255,248,225,' + (0.05 + rng() * 0.14) + ')';
      ctx.lineWidth = 0.6 + rng() * 1.4;
      for (let ox = -size; ox <= size; ox += size) {
        for (let oy = -size; oy <= size; oy += size) {
          const sx = x + ox, sy = y + oy;
          if (sx < -8 || sx > size + 8 || sy < -8 || sy > size + 8) continue;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
    }
    return canvasTexture(c, { anisotropy: 8 });
  };

  // A small noisy texture for rock and bark.
  G.makeRockTexture = function (seed, base, contrast) {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = G.mulberry32(seed || 11);
    ctx.fillStyle = base || '#8b8173';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 700; i++) {
      const x = rng() * size, y = rng() * size, r = 2 + rng() * 16;
      const a = 0.03 + rng() * (contrast || 0.1);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(30,24,18,' + a + ')' : 'rgba(255,240,210,' + a + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return canvasTexture(c, { anisotropy: 4 });
  };

  // Leafy canopy texture with transparent gaps is not needed (canopies are built from
  // many small geometric leaf clusters); this adds colour variation to the foliage.
  G.makeFoliageTexture = function (seed) {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    const rng = G.mulberry32(seed || 7);
    ctx.fillStyle = '#5f6d32';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 1100; i++) {
      const x = rng() * size, y = rng() * size;
      const r = 2 + rng() * 9;
      const pal = ['#77853c', '#4d5e28', '#8b9345', '#3e4f23', '#6c7a34', '#9aa154'];
      ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
      ctx.globalAlpha = 0.35 + rng() * 0.45;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.35 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return canvasTexture(c, { anisotropy: 4 });
  };
})();
