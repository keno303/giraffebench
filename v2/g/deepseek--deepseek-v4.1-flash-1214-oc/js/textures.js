/* Procedural textures — every pixel is generated here at runtime. No image files are loaded. */
(function () {
  'use strict';
  const G = (window.G = window.G || {});

  // ---------- deterministic random + noise ----------
  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function hash2(x, y, s) {
    let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  G.hash2 = hash2;
  function wrap(v, p) { return ((v % p) + p) % p; }
  function pnoise(x, y, period, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const x0 = wrap(ix, period), x1 = wrap(ix + 1, period);
    const y0 = wrap(iy, period), y1 = wrap(iy + 1, period);
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  }
  G.pnoise = pnoise;
  function pfbm(x, y, period, oct, seed) {
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) {
      v += amp * pnoise(x * f, y * f, period * f, seed + o * 17);
      norm += amp; amp *= 0.5; f *= 2;
    }
    return v / norm;
  }
  G.pfbm = pfbm;
  function vnoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  }
  G.vnoise = vnoise;
  G.fbm = function (x, y, oct, seed, lac, gain) {
    lac = lac || 2; gain = gain === undefined ? 0.5 : gain;
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) {
      v += amp * vnoise(x * f, y * f, seed + o * 31);
      norm += amp; amp *= gain; f *= lac;
    }
    return v / norm;
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function rgb(c) { return [c[0] / 255, c[1] / 255, c[2] / 255]; }

  const ANISO = 8;
  function canvasTexture(canvas, isColor, aniso) {
    const t = new THREE.CanvasTexture(canvas);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso || ANISO;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    return t;
  }
  G.canvasTexture = canvasTexture;

  // ---------- Giraffe coat generator ----------
  // Toroidal, warped Voronoi cells give irregular liver-coloured patches separated by pale hair lines.
  const COAT_STYLES = {
    mother: {
      gx: 11, gy: 17, seed: 137, jitter: 0.86, stretchX: 0.92, stretchY: 1.0,
      line: [226, 201, 158], lineW: 4.6, lineWobble: 1.3,
      cells: [[104, 48, 21], [128, 63, 28], [144, 79, 36], [88, 40, 18], [118, 55, 23], [153, 91, 46]],
      cellsWeights: [0.24, 0.25, 0.18, 0.16, 0.12, 0.05],
      hair: 0.075, mottle: 0.075, fuzz: 0.0, warmRim: 0.55, lineNoise: 0.55,
      edgeDark: 0.25
    },
    calf: {
      gx: 14, gy: 21, seed: 911, jitter: 0.9, stretchX: 0.86, stretchY: 1.06,
      line: [208, 158, 102], lineW: 4.3, lineWobble: 1.5,
      cells: [[142, 73, 33], [166, 88, 40], [112, 52, 25], [180, 104, 53], [128, 61, 29], [98, 45, 22]],
      cellsWeights: [0.24, 0.22, 0.18, 0.12, 0.14, 0.10],
      hair: 0.11, mottle: 0.09, fuzz: 1.0, warmRim: 0.35, lineNoise: 0.65,
      edgeDark: 0.18
    }
  };

  function pickCellColor(ix, iy, st, seed) {
    const h1 = hash2(ix, iy, seed + 5), h2 = hash2(ix, iy, seed + 9), h3 = hash2(ix, iy, seed + 13);
    let acc = 0, chosen = 0;
    for (let i = 0; i < st.cells.length; i++) { acc += st.cellsWeights[i]; if (h1 <= acc) { chosen = i; break; } }
    const base = st.cells[chosen];
    // Per-cell value/hue drift, keeps the mosaic rich instead of repetitive.
    const v = 0.82 + h2 * 0.34;
    const rshift = (h3 - 0.5) * 22;
    return [clamp(base[0] * v + rshift, 0, 255), clamp(base[1] * v * 0.96 + rshift * 0.25, 0, 255), clamp(base[2] * v * 0.9, 0, 255)];
  }

  // opts: styleName, width, height, head:{fadeStart,fadeEnd,muzzleColor} OR leg:{fadeStart,fadeEnd,stockColor}
  function makeCoatSurface(opts) {
    const st = COAT_STYLES[opts.styleName];
    const W = opts.width || 512, H = opts.height || 1024;
    const seed = st.seed + (opts.seedOffset || 0);
    const wx = st.gx, wy = st.gy;
    const cw = W / wx, ch = H / wy;
    const sites = [];
    for (let j = 0; j < wy; j++) {
      for (let i = 0; i < wx; i++) {
        const jx = hash2(i, j, seed + 21), jy = hash2(i, j, seed + 22);
        sites.push({
          x: (i + 0.5 + (jx - 0.5) * st.jitter) * cw * st.stretchX,
          y: (j + 0.5 + (jy - 0.5) * st.jitter) * ch * st.stretchY,
          col: pickCellColor(i, j, st, seed)
        });
      }
    }
    const colorCanvas = document.createElement('canvas'); colorCanvas.width = W; colorCanvas.height = H;
    const bumpCanvas = document.createElement('canvas'); bumpCanvas.width = W; bumpCanvas.height = H;
    const cctx = colorCanvas.getContext('2d'), bctx = bumpCanvas.getContext('2d');
    const cimg = cctx.createImageData(W, H), bimg = bctx.createImageData(W, H);
    const cdata = cimg.data, bdata = bimg.data;
    const lineCol = st.line;
    const head = opts.head || null;
    const leg = opts.leg || null;
    const fadeStart = opts.fadeStart !== undefined ? opts.fadeStart : (head ? head.fadeStart : (leg ? leg.fadeStart : 99));
    const fadeEnd = opts.fadeEnd !== undefined ? opts.fadeEnd : (head ? head.fadeEnd : (leg ? leg.fadeEnd : 100));
    const plainCol = head ? head.muzzleColor : (leg ? leg.stockColor : null);

    // sample nearest cell in a 3x3 neighbourhood using site coordinates in stretched pixel space
    function cellAt(u, v) {
      // periodic warped coordinates, in cell units
      const w1 = Math.sin(6.28318 * (2 * u + v) + seed * 0.11) * 0.115
               + Math.sin(6.28318 * (3 * v - u) + seed * 0.07) * 0.085
               + Math.sin(6.28318 * (2 * u - 3 * v) + 1.7) * 0.05;
      const w2 = Math.cos(6.28318 * (u + 2 * v) + seed * 0.13) * 0.12
               + Math.sin(6.28318 * (3 * u - 2 * v) + 0.6) * 0.07
               + Math.cos(6.28318 * (2 * u + 3 * v) + 2.2) * 0.045;
      const gxp = (u + w1 / wx) * wx;
      const gyp = (v + w2 / wy) * wy;
      const ix = Math.floor(gxp), iy = Math.floor(gyp);
      const px = gxp * cw * st.stretchX, py = gyp * ch * st.stretchY;
      let d1 = 1e9, d2 = 1e9, best = null;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const cx = ix + di, cy = iy + dj;
          const wi = wrap(cx, wx), wj = wrap(cy, wy);
          const s = sites[wj * wx + wi];
          // wrapped displacement in site-space pixels
          let sxp = s.x + (cx - wi) * cw * st.stretchX;
          let syp = s.y + (cy - wj) * ch * st.stretchY;
          // account for site centre offset produced by wrapped grid
          sxp += (wi - cx) * cw * st.stretchX * 0;
          const dx = px - sxp, dy = py - syp;
          // slight anisotropic metric makes patches look hand-drawn
          const dd = Math.sqrt(dx * dx * 0.94 + dy * dy * 1.02 + 0.0001);
          if (dd < d1) { d2 = d1; d1 = dd; best = s; }
          else if (dd < d2) { d2 = dd; }
        }
      }
      return { d1: d1, edge: d2 - d1, col: best.col };
    }

    let p = 0;
    for (let py = 0; py < H; py++) {
      const v = 1 - (py + 0.5) / H;
      for (let px = 0; px < W; px++, p += 4) {
        const u = (px + 0.5) / W;
        const c = cellAt(u, v);
        // irregular border thickness
        const lw = st.lineW * (0.82 + 0.5 * pnoise(u * 8, v * 12, 8, seed + 41));
        let lineMask = 1 - sstep(lw * 0.62, lw * 1.38, c.edge);
        // fine hair flow + mottling
        const flow = pfbm(u * 42, v * 20, 42, 2, seed + 77); // this is quasi-periodic in v because period arg applies both axes
        const hairlines = pnoise(u * 150, v * 34, 150, seed + 91) - 0.5;
        const mott = pfbm(u * 5, v * 7, 5, 3, seed + 55) - 0.5;
        const fuzz = st.fuzz ? (hash2(px, py, seed + 101) - 0.5) : 0;
        const tone = 1 + (flow - 0.5) * 0.10 + mott * st.mottle * 2 + hairlines * st.hair * 2 + fuzz * 0.13;
        // edge darkening just inside the patches
        const rim = (1 - lineMask) * sstep(lw * 3.2, lw * 0.9, c.edge) * st.edgeDark;
        let r = c.col[0] * tone * (1 - rim) + (c.col[0] * 0.55) * rim;
        let g = c.col[1] * tone * (1 - rim) + (c.col[1] * 0.50) * rim;
        let b = c.col[2] * tone * (1 - rim) + (c.col[2] * 0.45) * rim;
        // warm lighter rim inside the line gives the coat a soft, fleshy transition
        const warm = (1 - lineMask) * (1 - rim) * 0.0;
        // line colour with slight variation
        const lt = 0.9 + (flow - 0.5) * 0.16 + (pnoise(u * 38, v * 60, 38, seed + 61) - 0.5) * 0.12;
        const lr = lineCol[0] * lt, lg = lineCol[1] * lt, lb = lineCol[2] * lt;
        r = mix(r, lr, lineMask); g = mix(g, lg, lineMask); b = mix(b, lb, lineMask);
        // plain region fades (muzzle or lower leg stockings)
        if (plainCol) {
          const fade = sstep(fadeStart, fadeEnd, v);
          if (fade > 0) {
            const pt = 1 + (flow - 0.5) * 0.10 + hairlines * st.hair + fuzz * 0.1;
            // stockings gently brighten toward the hoof
            const brighten = leg ? 1 + 0.06 * sstep(fadeStart, 1.0, v) : 1.0;
            let pr = plainCol[0] * pt * brighten, pg = plainCol[1] * pt * brighten, pb = plainCol[2] * pt * brighten;
            // a few faint ghost spots at the fade margin
            if (leg) {
              const ghost = (1 - sstep(fadeStart - 0.10, fadeEnd, v)) * 0.25;
              pr = mix(pr, c.col[0] * 1.05, ghost * 0.55);
              pg = mix(pg, c.col[1] * 1.02, ghost * 0.55);
              pb = mix(pb, c.col[2] * 0.95, ghost * 0.55);
            }
            r = mix(r, pr, fade); g = mix(g, pg, fade); b = mix(b, pb, fade);
          }
        }
        cdata[p] = clamp(r, 0, 255); cdata[p + 1] = clamp(g, 0, 255); cdata[p + 2] = clamp(b, 0, 255); cdata[p + 3] = 255;
        // bump: lines slightly recessed, cells pillowed, hair grain
        let bump = 132 - lineMask * 34 + (1 - rim) * 18 + hairlines * 22 + (flow - 0.5) * 18 + fuzz * 16;
        bump = clamp(bump, 0, 255);
        bdata[p] = bump; bdata[p + 1] = bump; bdata[p + 2] = bump; bdata[p + 3] = 255;
      }
    }
    // second pass for line noise (cheap: already baked through sstep). Finish canvases.
    cctx.putImageData(cimg, 0, 0); bctx.putImageData(bimg, 0, 0);
    return { colorCanvas, bumpCanvas };
  }

  G.makeCoatSet = function () {
    const sets = {};
    function set(name, opts) {
      const s = makeCoatSurface(opts);
      sets[name] = {
        map: canvasTexture(s.colorCanvas, true, ANISO),
        bump: canvasTexture(s.bumpCanvas, false, ANISO)
      };
    }
    // --- mother (reticulated, clean pale lines, chestnut polygons) ---
    set('motherBody', { styleName: 'mother', width: 512, height: 1024, seedOffset: 0 });
    sets.motherNeck = sets.motherBody;
    set('motherHead', {
      styleName: 'mother', width: 512, height: 512, seedOffset: 3, head: { fadeStart: 0.74, fadeEnd: 0.94, muzzleColor: [216, 185, 134] }
    });
    set('motherLeg', {
      styleName: 'mother', width: 256, height: 512, seedOffset: 7, fadeStart: 0.50, fadeEnd: 0.80,
      leg: { stockColor: [174, 140, 96] }, plainCol: [174, 140, 96]
    });
    // --- calf (tawny, smaller rusty patches, fuzzy; pattern runs further down legs) ---
    set('calfBody', { styleName: 'calf', width: 512, height: 1024, seedOffset: 0 });
    sets.calfNeck = sets.calfBody;
    set('calfHead', {
      styleName: 'calf', width: 512, height: 512, seedOffset: 2, head: { fadeStart: 0.72, fadeEnd: 0.93, muzzleColor: [202, 156, 108] }
    });
    set('calfLeg', {
      styleName: 'calf', width: 256, height: 512, seedOffset: 5, fadeStart: 0.68, fadeEnd: 0.93,
      leg: { stockColor: [160, 116, 74] }, plainCol: [160, 116, 74]
    });
    return sets;
  };

  // ---------- terrain detail textures ----------
  G.makeGroundTextures = function () {
    const S = 512;
    const cc = document.createElement('canvas'); cc.width = S; cc.height = S;
    const bc = document.createElement('canvas'); bc.width = S; bc.height = S;
    const cctx = cc.getContext('2d'), bctx = bc.getContext('2d');
    const ci = cctx.createImageData(S, S), bi = bctx.createImageData(S, S);
    const cd = ci.data, bd = bi.data;
    const seed = 503;
    let p = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++, p += 4) {
        const u = x / S, v = y / S;
        const big = pfbm(u * 5, v * 5, 5, 4, seed);            // 0..1
        const med = pfbm(u * 17, v * 17, 17, 3, seed + 9);
        const fine = hash2(x, y, seed + 31) - 0.5;
        const grit = Math.max(0, pnoise(u * 72, v * 72, 72, seed + 7) - 0.68) * 3.0;
        // tiny pebbles and straw flecks (kept sparse so the surface never reads as a tiled pattern)
        const pebN = pnoise(u * 54, v * 54, 54, seed + 41);
        const pebble = G.sstep(0.86, 0.93, pebN) * (hash2(x, y, seed + 17) > 0.55 ? 1 : 0);
        const fleck = Math.max(0, pnoise(u * 38 + 0.3, v * 38 + 0.7, 38, seed + 11) - 0.80) * 2.4;
        const val = 0.74 + (big - 0.5) * 0.20 + (med - 0.5) * 0.14 + fine * 0.045 + grit * 0.10 + fleck * 0.05 - pebble * 0.10;
        const r = clamp(255 * val * 1.02, 0, 255), g = clamp(255 * val * 0.975, 0, 255), b = clamp(255 * val * 0.90, 0, 255);
        cd[p] = r; cd[p + 1] = g; cd[p + 2] = b; cd[p + 3] = 255;
        const bv = clamp(128 + (med - 0.5) * 80 + fine * 55 + grit * 110 + pebble * 85 + fleck * 45 + (big - 0.5) * 28, 0, 255);
        bd[p] = bv; bd[p + 1] = bv; bd[p + 2] = bv; bd[p + 3] = 255;
      }
    }
    cctx.putImageData(ci, 0, 0); bctx.putImageData(bi, 0, 0);
    const map = canvasTexture(cc, true, ANISO);
    const bump = canvasTexture(bc, false, ANISO);
    return { map: map, bump: bump };
  };

  // ---------- bark ----------
  G.makeBarkTextures = function () {
    const W = 128, H = 256;
    const cc = document.createElement('canvas'); cc.width = W; cc.height = H;
    const bc = document.createElement('canvas'); bc.width = W; bc.height = H;
    const cctx = cc.getContext('2d'), bctx = bc.getContext('2d');
    const ci = cctx.createImageData(W, H), bi = bctx.createImageData(W, H);
    const cd = ci.data, bd = bi.data;
    const seed = 771;
    let p = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, p += 4) {
      const u = x / W, v = y / H;
      const ridge = pfbm(u * 10, v * 3, 10, 3, seed) - 0.5;
      const fine = pnoise(u * 28, v * 18, 28, seed + 5) - 0.5;
      const f = hash2(x, y, seed + 1) - 0.5;
      const val = 0.52 + ridge * 0.55 + fine * 0.2 + f * 0.1;
      cd[p] = clamp(255 * val * 0.72, 0, 255); cd[p + 1] = clamp(255 * val * 0.64, 0, 255); cd[p + 2] = clamp(255 * val * 0.50, 0, 255); cd[p + 3] = 255;
      const b = clamp(128 + ridge * 200 + fine * 80 + f * 40, 0, 255);
      bd[p] = b; bd[p + 1] = b; bd[p + 2] = b; bd[p + 3] = 255;
    }
    cctx.putImageData(ci, 0, 0); bctx.putImageData(bi, 0, 0);
    return { map: canvasTexture(cc, true, 4), bump: canvasTexture(bc, false, 4) };
  };

  // ---------- soft round sprite for water glints / dust ----------
  G.makeGlowTexture = function () {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,250,235,0.75)'); g.addColorStop(1, 'rgba(255,245,225,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };

  G.coatStyles = COAT_STYLES;
})();
