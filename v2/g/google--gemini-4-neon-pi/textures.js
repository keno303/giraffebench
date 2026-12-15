// Procedural canvas PBR texture generators (zero external assets)
(function (global) {
  'use strict';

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

  function hash2D(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise2D(x, y, periodX, periodY, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % periodX) + periodX) % periodX;
    const x1 = (x0 + 1) % periodX;
    const y0 = ((yi % periodY) + periodY) % periodY;
    const y1 = (y0 + 1) % periodY;
    const a = hash2D(x0, y0, seed);
    const b = hash2D(x1, y0, seed);
    const c = hash2D(x0, y1, seed);
    const d = hash2D(x1, y1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  function fbmTileable(u, v, baseFreq, octaves, seed) {
    let sum = 0;
    let amp = 0.5;
    let freq = baseFreq;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * valueNoise2D(u * freq, v * freq, freq, freq, seed + i * 97);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  /**
   * Generates a realistic seamless giraffe coat texture (diffuse + bump).
   * UV layout convention used by our SkinnedMesh giraffe:
   *  - u in [0, 1]: wraps smoothly around circumference or along limb
   *  - v in [0, 1]: encodes anatomical region so belly/lower legs/muzzle fade naturally:
   *      v in [0.00, 0.22]: lower legs & stockings (pale cream with tiny fading flecks)
   *      v in [0.22, 0.52]: upper legs, flanks, torso (rich large polygonal patches)
   *      v in [0.52, 0.82]: neck (medium-large neat polygons tapering toward head)
   *      v in [0.82, 1.00]: head & muzzle (small delicate spots fading to creamy muzzle)
   */
  function createGiraffeCoatTextures(options) {
    const size = options.size || 1024;
    const seed = options.seed || 101;
    const isCalf = !!options.isCalf;
    const rand = mulberry32(seed);

    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d');

    const dImg = dCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const dData = dImg.data;
    const bData = bImg.data;

    // Generate tileable jittered Voronoi sites in grid for authentic polygonal reticulation
    // Use two scales: primary grid for body/neck, finer grid blended on head
    const gx = isCalf ? 13 : 11;
    const gy = isCalf ? 15 : 13;
    const sitesX = new Float32Array(gx * gy);
    const sitesY = new Float32Array(gx * gy);
    const siteTone = new Float32Array(gx * gy);
    const siteWarm = new Float32Array(gx * gy);

    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const idx = j * gx + i;
        sitesX[idx] = i + 0.14 + rand() * 0.72;
        sitesY[idx] = j + 0.14 + rand() * 0.72;
        siteTone[idx] = rand();
        siteWarm[idx] = rand();
      }
    }

    // Color palettes
    // Cream reticulation lines / undercoat
    const creamR = isCalf ? 243 : 235;
    const creamG = isCalf ? 226 : 213;
    const creamB = isCalf ? 192 : 174;

    // Patch base colors (adult: deep chestnut-mahogany/burnt sienna; calf: warm golden-tawny ochre)
    const patchDarkR = isCalf ? 158 : 118;
    const patchDarkG = isCalf ? 90 : 58;
    const patchDarkB = isCalf ? 38 : 22;

    const patchLightR = isCalf ? 196 : 168;
    const patchLightG = isCalf ? 124 : 94;
    const patchLightB = isCalf ? 58 : 38;

    const lineWidthBase = isCalf ? 0.115 : 0.088;

    for (let py = 0; py < size; py++) {
      // Canvas py=0 is top (v=1 in Three.js flipY=true), py=size-1 is bottom (v=0)
      const v = 1.0 - py / (size - 1);

      // Regional scaling: smaller spots on head & lower legs
      const headFactor = Math.max(0, Math.min(1, (v - 0.78) / 0.18));
      const muzzleFade = Math.max(0, Math.min(1, (v - 0.90) / 0.09));
      const lowerLegFade = Math.max(0, Math.min(1, (0.20 - v) / 0.16));

      // Stretch slightly along v on neck/legs, finer on head
      const scaleMult = 1.0 + headFactor * 0.85;

      for (let px = 0; px < size; px++) {
        const u = px / size;

        // Organic edge warp so patch borders look like real Masai/Reticulated fur, not rigid Voronoi
        const warp1 = fbmTileable(u, v, 16, 3, seed + 13) - 0.5;
        const warp2 = fbmTileable(u + 0.37, v + 0.19, 16, 3, seed + 41) - 0.5;
        const warpAmp = isCalf ? 0.42 : 0.34;

        const sx = (u * gx * scaleMult + warp1 * warpAmp + gx * 4) % gx;
        const sy = (v * gy * scaleMult + warp2 * warpAmp + gy * 4) % gy;

        const cx = Math.floor(sx);
        const cy = Math.floor(sy);

        let d1 = 1e9;
        let d2 = 1e9;
        let bestIdx = 0;

        for (let oy = -1; oy <= 1; oy++) {
          const ny = (cy + oy + gy) % gy;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = (cx + ox + gx) % gx;
            const idx = ny * gx + nx;
            let dx = sitesX[idx] - sx;
            let dy = sitesY[idx] - sy;
            if (dx > gx * 0.5) dx -= gx;
            if (dx < -gx * 0.5) dx += gx;
            if (dy > gy * 0.5) dy -= gy;
            if (dy < -gy * 0.5) dy += gy;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < d1) {
              d2 = d1;
              d1 = dist;
              bestIdx = idx;
            } else if (dist < d2) {
              d2 = dist;
            }
          }
        }

        // Edge distance = (d2 - d1)
        const edgeDist = d2 - d1;
        const fineNoise = fbmTileable(u, v, 64, 2, seed + 79);
        const furGrain = valueNoise2D(u * 256, v * 96, 256, 96, seed + 131);

        // Local border width widens slightly near head & lower legs so patches shrink into spots
        const localWidth =
          lineWidthBase +
          headFactor * 0.08 +
          lowerLegFade * 0.24 +
          (fineNoise - 0.5) * 0.055;

        // Soft feathered fur boundary
        const edgeSoft = isCalf ? 0.055 : 0.04;
        let patchMask = (edgeDist - localWidth) / edgeSoft;
        patchMask = Math.max(0, Math.min(1, patchMask));
        patchMask = patchMask * patchMask * (3 - 2 * patchMask);

        // Fade spots smoothly on pale cream lower legs and snout tip
        const fadeOut = Math.max(muzzleFade, lowerLegFade * 0.94);
        patchMask *= 1.0 - fadeOut;

        // Subtle darkening toward patch center + per-patch natural variation
        const tone = siteTone[bestIdx];
        const centerDark = Math.min(1, edgeDist * 1.45);
        const mixT = Math.max(0, Math.min(1, tone * 0.65 + (1 - centerDark) * 0.35));

        let pr = patchDarkR * (1 - mixT) + patchLightR * mixT;
        let pg = patchDarkG * (1 - mixT) + patchLightG * mixT;
        let pb = patchDarkB * (1 - mixT) + patchLightB * mixT;

        // Subtle warm/cool per-patch shift
        const warmShift = (siteWarm[bestIdx] - 0.5) * 14;
        pr += warmShift;
        pg += warmShift * 0.55;

        // Blend cream reticulation & patch
        let r = creamR * (1 - patchMask) + pr * patchMask;
        let g = creamG * (1 - patchMask) + pg * patchMask;
        let b = creamB * (1 - patchMask) + pb * patchMask;

        // Slightly darker dusty-brown tint on muzzle tip (v > 0.94)
        if (v > 0.92) {
          const snoutT = Math.min(1, (v - 0.92) / 0.08);
          r = r * (1 - snoutT * 0.28) + 120 * (snoutT * 0.28);
          g = g * (1 - snoutT * 0.30) + 98 * (snoutT * 0.30);
          b = b * (1 - snoutT * 0.32) + 78 * (snoutT * 0.32);
        }

        // Micro-fur variation
        const micro = (furGrain - 0.5) * 16 + (fineNoise - 0.5) * 10;
        r = Math.max(0, Math.min(255, r + micro));
        g = Math.max(0, Math.min(255, g + micro * 0.9));
        b = Math.max(0, Math.min(255, b + micro * 0.8));

        const p = (py * size + px) * 4;
        dData[p] = r;
        dData[p + 1] = g;
        dData[p + 2] = b;
        dData[p + 3] = 255;

        const bumpVal = Math.max(0, Math.min(255, 118 + (furGrain - 0.5) * 90 + patchMask * 22));
        bData[p] = bumpVal;
        bData[p + 1] = bumpVal;
        bData[p + 2] = bumpVal;
        bData[p + 3] = 255;
      }
    }

    dCtx.putImageData(dImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const map = new THREE.CanvasTexture(diffCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 8;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.ClampToEdgeWrapping;
    bumpMap.anisotropy = 4;

    return { map, bumpMap };
  }

  /**
   * Procedural terrain ground detail textures (fine warm African savanna soil, subtle pebbles & organic mottling).
   */
  function createTerrainDetailTextures() {
    const size = 512;
    const diff = document.createElement('canvas');
    diff.width = size;
    diff.height = size;
    const dCtx = diff.getContext('2d');

    const bump = document.createElement('canvas');
    bump.width = size;
    bump.height = size;
    const bCtx = bump.getContext('2d');

    const dImg = dCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);

    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const n1 = fbmTileable(u, v, 6, 4, 301);
        const n2 = fbmTileable(u, v, 24, 3, 509);
        const grain = valueNoise2D(u * 96, v * 96, 96, 96, 701);

        // Soft warm natural soil modulation (avoids harsh salt-and-pepper noise)
        const lum = 0.88 + (n1 - 0.5) * 0.18 + (n2 - 0.5) * 0.09 + (grain - 0.5) * 0.05;
        const r = Math.max(0, Math.min(255, 212 * lum));
        const g = Math.max(0, Math.min(255, 198 * lum));
        const b = Math.max(0, Math.min(255, 174 * lum));

        const idx = (py * size + px) * 4;
        dImg.data[idx] = r;
        dImg.data[idx + 1] = g;
        dImg.data[idx + 2] = b;
        dImg.data[idx + 3] = 255;

        const bv = Math.max(0, Math.min(255, 128 + (n1 - 0.5) * 65 + (n2 - 0.5) * 75 + (grain - 0.5) * 45));
        bImg.data[idx] = bv;
        bImg.data[idx + 1] = bv;
        bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;
      }
    }

    dCtx.putImageData(dImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const map = new THREE.CanvasTexture(diff);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(14, 14);
    map.encoding = THREE.sRGBEncoding;
    map.anisotropy = 8;

    const bumpMap = new THREE.CanvasTexture(bump);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(14, 14);
    bumpMap.anisotropy = 4;

    return { map, bumpMap };
  }

  /**
   * Procedural weathered African savanna rock texture (warm ironstone brown-grey with mineral variation).
   */
  function createRockTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n1 = fbmTileable(u, v, 8, 4, 1201);
        const n2 = fbmTileable(u, v, 32, 3, 1409);
        const c = 0.62 + n1 * 0.45 + (n2 - 0.5) * 0.18;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.min(255, Math.max(0, 108 * c));
        img.data[idx + 1] = Math.min(255, Math.max(0, 91 * c));
        img.data[idx + 2] = Math.min(255, Math.max(0, 74 * c));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /**
   * Procedural bark texture for acacia trees.
   */
  function createBarkTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const ridge = fbmTileable(u, v * 0.25, 16, 4, 911);
        const fine = valueNoise2D(u * 64, v * 24, 64, 24, 977);
        const c = 0.55 + ridge * 0.55 + (fine - 0.5) * 0.2;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.min(255, Math.max(0, 78 * c));
        img.data[idx + 1] = Math.min(255, Math.max(0, 62 * c));
        img.data[idx + 2] = Math.min(255, Math.max(0, 48 * c));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /**
   * Procedural expressive dark ungulate eye texture.
   */
  function createEyeTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#241a14';
    ctx.fillRect(0, 0, size, size);

    // Rich dark amber-brown iris
    const cx = size * 0.5;
    const cy = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.42);
    grad.addColorStop(0.0, '#120b07');
    grad.addColorStop(0.45, '#3b2211');
    grad.addColorStop(0.75, '#59361b');
    grad.addColorStop(1.0, '#18100b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
    ctx.fill();

    // Horizontal oval ungulate pupil
    ctx.fillStyle = '#070504';
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * 0.22, size * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle warm catchlight
    ctx.fillStyle = 'rgba(255, 244, 220, 0.35)';
    ctx.beginPath();
    ctx.arc(cx - size * 0.11, cy - size * 0.1, size * 0.045, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  global.SceneTextures = {
    mulberry32,
    fbmTileable,
    createGiraffeCoatTextures,
    createTerrainDetailTextures,
    createRockTexture,
    createBarkTexture,
    createEyeTexture,
  };
})(window);
