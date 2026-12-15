(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  function setSRGB(THREE, tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined) {
      tex.encoding = THREE.sRGBEncoding;
    }
  }

  // Generates a unique procedural giraffe coat texture (color + bump)
  // AND a matching leg-stocking texture that fades smoothly from spotted upper leg
  // to natural creamy-tan unspotted lower cannon bone & pastern!
  function createGiraffeCoatTextures(THREE, options) {
    const M = G.MathUtils;
    const seed = options.seed || 42;
    const isCalf = !!options.isCalf;
    const size = options.size || 512;

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cctx = colorCanvas.getContext('2d');
    const cImg = cctx.createImageData(size, size);

    const legCanvas = document.createElement('canvas');
    legCanvas.width = size;
    legCanvas.height = size;
    const lctx = legCanvas.getContext('2d');
    const lImg = lctx.createImageData(size, size);

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');
    const bImg = bctx.createImageData(size, size);

    // Grid of jittered Voronoi feature points (periodic in u & v!)
    const gridN = isCalf ? 13 : 10;
    const ptsX = new Float32Array(gridN * gridN);
    const ptsY = new Float32Array(gridN * gridN);
    const ptsTone = new Float32Array(gridN * gridN);
    const rng = M.mulberry32(seed);

    for (let gy = 0; gy < gridN; gy++) {
      for (let gx = 0; gx < gridN; gx++) {
        const idx = gy * gridN + gx;
        ptsX[idx] = gx + 0.14 + rng() * 0.72;
        ptsY[idx] = gy + 0.14 + rng() * 0.72;
        ptsTone[idx] = rng();
      }
    }

    // Mother: deep mahogany/chestnut reticulated patches on warm cream-buff hide
    // Calf: distinct warmer golden-cinnamon/tawny patches on lighter creamy coat
    const baseR = isCalf ? 236 : 226;
    const baseG = isCalf ? 212 : 198;
    const baseB = isCalf ? 168 : 150;

    const spotR1 = isCalf ? 156 : 114;
    const spotG1 = isCalf ? 82 : 54;
    const spotB1 = isCalf ? 34 : 22;

    const spotR2 = isCalf ? 116 : 74;
    const spotG2 = isCalf ? 58 : 34;
    const spotB2 = isCalf ? 24 : 15;

    const gapWidth = isCalf ? 0.155 : 0.118;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      // CanvasTexture has flipY=true: canvas y=size (v=1) maps to UV v=0 (upper shoulder/hip, SPOTTED),
      // and canvas y=0 (v=0) maps to UV v=1 (lower cannon/pastern near hoof, PALE unspotted stocking!).
      const legSpotFade = M.smootherstep(0.18, 0.56, v);

      for (let x = 0; x < size; x++) {
        const u = x / size;

        const angU = u * Math.PI * 2;
        const angV = v * Math.PI * 2;
        const w1 = M.fbm2D(
          Math.cos(angU) * 1.9 + 4.3,
          Math.sin(angU) * 1.9 + Math.cos(angV) * 1.9 + 2.1,
          3,
          seed + 17
        );
        const w2 = M.fbm2D(
          Math.sin(angV) * 2.1 + 7.7,
          Math.cos(angV) * 2.1 + Math.sin(angU) * 2.1 + 9.2,
          3,
          seed + 53
        );

        const wu = ((u + (w1 - 0.5) * 0.055) % 1 + 1) % 1;
        const wv = ((v + (w2 - 0.5) * 0.055) % 1 + 1) % 1;

        const px = wu * gridN;
        const py = wv * gridN;
        const cx = Math.floor(px);
        const cy = Math.floor(py);

        let d1 = 1e9;
        let d2 = 1e9;
        let bestTone = 0.5;

        for (let oy = -1; oy <= 1; oy++) {
          const ny = (cy + oy + gridN) % gridN;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = (cx + ox + gridN) % gridN;
            const idx = ny * gridN + nx;
            let fx = ptsX[idx];
            let fy = ptsY[idx];
            if (cx + ox < 0) fx -= gridN;
            else if (cx + ox >= gridN) fx += gridN;
            if (cy + oy < 0) fy -= gridN;
            else if (cy + oy >= gridN) fy += gridN;

            const dx = px - fx;
            const dy = py - fy;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < d1) {
              d2 = d1;
              d1 = d;
              bestTone = ptsTone[idx];
            } else if (d < d2) {
              d2 = d;
            }
          }
        }

        const edgeDist = d2 - d1;
        const borderJitter = (M.valueNoise2D(u * 42, v * 42, seed + 131) - 0.5) * 0.058;
        const spotMask = M.smoothstep(gapWidth - 0.035, gapWidth + 0.045, edgeDist + borderJitter);

        const centerDark = M.clamp(1.0 - d1 * 0.85, 0, 1) * 0.22;
        const tone = M.clamp(bestTone * 0.75 + centerDark, 0, 1);

        const sr = M.lerp(spotR1, spotR2, tone);
        const sg = M.lerp(spotG1, spotG2, tone);
        const sb = M.lerp(spotB1, spotB2, tone);

        const fur =
          (M.valueNoise2D(u * 90, v * 160, seed + 229) - 0.5) * 15 +
          (M.hash2(x, y, seed + 311) - 0.5) * 7;

        const r = M.clamp(Math.round(M.lerp(baseR, sr, spotMask) + fur), 0, 255);
        const g = M.clamp(Math.round(M.lerp(baseG, sg, spotMask) + fur * 0.9), 0, 255);
        const b = M.clamp(Math.round(M.lerp(baseB, sb, spotMask) + fur * 0.8), 0, 255);

        const p = (y * size + x) * 4;
        cImg.data[p] = r;
        cImg.data[p + 1] = g;
        cImg.data[p + 2] = b;
        cImg.data[p + 3] = 255;

        // Leg texture: fades cleanly to soft cream-tan unspotted lower stockings!
        const lm = spotMask * legSpotFade;
        const lr = M.clamp(Math.round(M.lerp(baseR * 0.97, sr, lm) + fur), 0, 255);
        const lg = M.clamp(Math.round(M.lerp(baseG * 0.95, sg, lm) + fur * 0.9), 0, 255);
        const lb = M.clamp(Math.round(M.lerp(baseB * 0.92, sb, lm) + fur * 0.8), 0, 255);
        lImg.data[p] = lr;
        lImg.data[p + 1] = lg;
        lImg.data[p + 2] = lb;
        lImg.data[p + 3] = 255;

        const bumpVal = M.clamp(Math.round(128 + fur * 2.2 + (spotMask - 0.5) * 16), 0, 255);
        bImg.data[p] = bumpVal;
        bImg.data[p + 1] = bumpVal;
        bImg.data[p + 2] = bumpVal;
        bImg.data[p + 3] = 255;
      }
    }

    cctx.putImageData(cImg, 0, 0);
    lctx.putImageData(lImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    setSRGB(THREE, map);
    map.anisotropy = 4;

    const legMap = new THREE.CanvasTexture(legCanvas);
    legMap.wrapS = THREE.RepeatWrapping;
    legMap.wrapT = THREE.ClampToEdgeWrapping;
    setSRGB(THREE, legMap);
    legMap.anisotropy = 4;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;

    return { map, legMap, bumpMap };
  }

  function createBarkTexture(THREE) {
    const M = G.MathUtils;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const ridge = M.fbm2D(u * 20.0, v * 4.5, 4, 907);
        const fine = M.valueNoise2D(u * 55, v * 22, 991);
        const s = 0.45 + 0.50 * ridge + 0.14 * (fine - 0.5);
        const idx = (y * size + x) * 4;
        img.data[idx] = M.clamp(Math.round(104 * s), 0, 255);
        img.data[idx + 1] = M.clamp(Math.round(82 * s), 0, 255);
        img.data[idx + 2] = M.clamp(Math.round(62 * s), 0, 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    setSRGB(THREE, tex);
    return tex;
  }

  function createRockTexture(THREE) {
    const M = G.MathUtils;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const n1 = M.fbm2D(u * 10, v * 10, 4, 331);
        const n2 = M.fbm2D(u * 28, v * 16, 3, 647);
        const lichen = M.smoothstep(0.66, 0.78, M.fbm2D(u * 14 + 3, v * 14 - 2, 3, 811));
        const s = 0.62 + 0.44 * n1 + 0.14 * (n2 - 0.5);
        let r = 138 * s;
        let g = 116 * s;
        let b = 94 * s;
        r = M.lerp(r, 128, lichen * 0.45);
        g = M.lerp(g, 134, lichen * 0.45);
        b = M.lerp(b, 86, lichen * 0.45);
        const idx = (y * size + x) * 4;
        img.data[idx] = M.clamp(Math.round(r), 0, 255);
        img.data[idx + 1] = M.clamp(Math.round(g), 0, 255);
        img.data[idx + 2] = M.clamp(Math.round(b), 0, 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    setSRGB(THREE, tex);
    return tex;
  }

  G.Textures = {
    createGiraffeCoatTextures,
    createBarkTexture,
    createRockTexture,
  };
})();
