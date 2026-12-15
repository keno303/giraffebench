(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  const WATER_LEVEL = 0.0;
  const WATER_CENTER_X = 2.6;
  const WATER_CENTER_Z = -0.75;

  // Deterministic analytical terrain heightfield shared by mesh, IK, plants, rocks, water
  function getTerrainHeight(x, z) {
    const M = G.MathUtils;

    // 1. Broad, gently sloping natural savanna waterhole basin around WATER_CENTER
    const dx = x - WATER_CENTER_X;
    const dz = z - WATER_CENTER_Z;
    const rx = dx * 0.94 + dz * 0.34;
    const rz = -dx * 0.34 + dz * 0.94;
    const angle = Math.atan2(rz, rx);
    const lobe =
      1.0 +
      0.13 * Math.sin(angle * 2.0 + 0.5) +
      0.08 * Math.cos(angle * 3.0 - 0.9) +
      0.045 * Math.sin(angle * 5.0 + 1.2);
    const radiusX = 5.45 * lobe;
    const radiusZ = 3.95 * lobe;
    const normDist = Math.sqrt((rx * rx) / (radiusX * radiusX) + (rz * rz) / (radiusZ * radiusZ));

    // Gentle natural bank slope: deep (-0.82m) at center, smooth waterline at normDist ~ 0.96,
    // gradual rise out to ~+0.36m at normDist ~ 1.75 (NO steep artificial cliff!)
    let basin = 0;
    if (normDist < 1.85) {
      const s = M.smootherstep(0.0, 1.85, normDist);
      basin = M.lerp(-0.84, 0.38, s);
      // Slight gentle shelf right at water's edge so giraffes walk smoothly down into the shallow rim
      const shoreShelf = Math.exp(-Math.pow((normDist - 1.05) / 0.32, 2));
      basin -= 0.06 * shoreShelf;
    } else {
      basin = 0.38;
    }

    // 2. Uneven savanna rolling undulations
    const broad =
      0.34 * Math.sin(x * 0.13 + 0.3) * Math.cos(z * 0.11 - 0.2) +
      0.24 * Math.sin((x * 0.085 - z * 0.13) + 1.0) +
      0.18 * (M.fbm2D(x * 0.11 + 11.3, z * 0.11 - 7.1, 3, 401) - 0.5) * 2.0;

    // Visible medium uneven lumps & dips across the walking ground
    const med =
      0.14 * (M.fbm2D(x * 0.32 - 3.7, z * 0.32 + 5.2, 3, 733) - 0.5) * 2.0;

    // Micro-unevenness
    const micro =
      0.032 * (M.fbm2D(x * 1.15 + 2.1, z * 1.15 - 4.4, 2, 919) - 0.5) * 2.0;

    // Keep water basin cleanly carved, bring in full uneven ground outside the shallow shoreline
    const landMask = M.smootherstep(0.72, 1.38, normDist);

    // 3. Scenic distant savanna hills behind the waterhole (z < -7)
    const backRidge =
      M.smootherstep(-5.5, -24.0, z) *
      (2.8 + 1.25 * Math.sin(x * 0.13 + 0.6) + 0.65 * Math.cos(x * 0.25 - 1.1));

    // 4. Rolling west/southwest savanna rise that the animals walk over on the loop
    const westMound =
      0.52 * Math.exp(-((x + 6.5) * (x + 6.5) / 15.0 + (z - 3.0) * (z - 3.0) / 12.0));

    // 5. Distinct small uneven erosion gully/dip along the calf's stumble zone (~x = -5.85, z = 2.25)
    const stumbleDip =
      -0.17 * Math.exp(-((x + 5.85) * (x + 5.85) / 0.65 + (z - 2.25) * (z - 2.25) / 0.55)) +
      0.09 * Math.exp(-((x + 6.45) * (x + 6.45) / 0.55 + (z - 2.40) * (z - 2.40) / 0.55));

    // Gentle sandy/muddy drinking cove on the western edge (-2.4 .. -0.4, z ~ -0.4)
    const approachCove =
      -0.07 * Math.exp(-((x + 1.5) * (x + 1.5) / 4.2 + (z + 0.4) * (z + 0.4) / 3.4));

    return (
      basin +
      landMask * (broad + med + micro + westMound + stumbleDip) +
      approachCove +
      backRidge
    );
  }

  function getTerrainNormal(x, z, outVec) {
    const eps = 0.08;
    const hL = getTerrainHeight(x - eps, z);
    const hR = getTerrainHeight(x + eps, z);
    const hD = getTerrainHeight(x, z - eps);
    const hU = getTerrainHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    if (outVec) {
      outVec.set(nx / len, ny / len, nz / len);
      return outVec;
    }
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  function getWaterDepth(x, z) {
    return WATER_LEVEL - getTerrainHeight(x, z);
  }

  function createTerrainTextures(THREE) {
    const M = G.MathUtils;
    const size = 512;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cctx = colorCanvas.getContext('2d');
    const cImg = cctx.createImageData(size, size);

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');
    const bImg = bctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const nx = Math.cos(u * Math.PI * 2) * 2.4 + 5.0;
        const ny = Math.sin(u * Math.PI * 2) * 2.4 + 5.0;
        const nz = Math.cos(v * Math.PI * 2) * 2.4 + 5.0;
        const nw = Math.sin(v * Math.PI * 2) * 2.4 + 5.0;

        const n1 = M.fbm2D(nx + nz * 0.7, ny + nw * 0.7, 4, 211);
        const n2 = M.fbm2D(u * 26.0, v * 26.0, 3, 557);
        const pebble = M.valueNoise2D(u * 64.0, v * 64.0, 719);
        const grain = M.hash2(x, y, 881);

        const idx = (y * size + x) * 4;
        const shade = 0.78 + 0.30 * n1 + 0.12 * (n2 - 0.5) + 0.06 * (pebble - 0.5) + 0.04 * (grain - 0.5);
        cImg.data[idx] = M.clamp(Math.round(230 * shade), 0, 255);
        cImg.data[idx + 1] = M.clamp(Math.round(212 * shade), 0, 255);
        cImg.data[idx + 2] = M.clamp(Math.round(182 * shade), 0, 255);
        cImg.data[idx + 3] = 255;

        const bump = M.clamp(Math.round((0.45 * n1 + 0.32 * n2 + 0.15 * pebble + 0.08 * grain) * 255), 0, 255);
        bImg.data[idx] = bump;
        bImg.data[idx + 1] = bump;
        bImg.data[idx + 2] = bump;
        bImg.data[idx + 3] = 255;
      }
    }
    cctx.putImageData(cImg, 0, 0);
    bctx.putImageData(bImg, 0, 0);

    const colorTex = new THREE.CanvasTexture(colorCanvas);
    colorTex.wrapS = THREE.RepeatWrapping;
    colorTex.wrapT = THREE.RepeatWrapping;
    colorTex.repeat.set(18, 18);
    if ('colorSpace' in colorTex && THREE.SRGBColorSpace) {
      colorTex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.sRGBEncoding !== undefined) {
      colorTex.encoding = THREE.sRGBEncoding;
    }

    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(18, 18);

    return { colorTex, bumpTex };
  }

  function buildTerrainMesh(THREE) {
    const M = G.MathUtils;
    const size = 84;
    const segs = 200;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    // Rich, warm, sun-baked East African savanna palette (not washed out!)
    const cDeepMud = new THREE.Color(0x281e15);
    const cWetMud = new THREE.Color(0x4a3522);
    const cDampBank = new THREE.Color(0x7c5a37);
    const cDryEarth = new THREE.Color(0xa67746);
    const cReddishSoil = new THREE.Color(0x9b6238);
    const cDryGrass = new THREE.Color(0x887c3c);
    const cOliveGrass = new THREE.Color(0x636b32);
    const cRockSlope = new THREE.Color(0x6e5946);
    const tmp = new THREE.Color();
    const grassTmp = new THREE.Color();
    const norm = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      getTerrainNormal(x, z, norm);
      const slope = 1.0 - norm.y;
      const patch = M.fbm2D(x * 0.21 + 4.2, z * 0.21 - 1.9, 3, 307);
      const fine = M.fbm2D(x * 0.78 - 2.1, z * 0.78 + 6.3, 2, 613);
      const redPatch = M.fbm2D(x * 0.16 - 5.1, z * 0.16 + 3.4, 2, 419);

      if (y < WATER_LEVEL - 0.12) {
        tmp.copy(cDeepMud).lerp(cWetMud, M.smootherstep(-0.75, -0.12, y));
      } else if (y < WATER_LEVEL + 0.14) {
        // Dark wet muddy rim right around the waterhole
        tmp.copy(cWetMud).lerp(cDampBank, M.smootherstep(WATER_LEVEL - 0.12, WATER_LEVEL + 0.14, y));
      } else if (y < WATER_LEVEL + 0.30) {
        tmp.copy(cDampBank).lerp(cDryEarth, M.smootherstep(WATER_LEVEL + 0.14, WATER_LEVEL + 0.30, y));
      } else {
        tmp.copy(cDryEarth).lerp(cReddishSoil, M.smootherstep(0.35, 0.72, redPatch) * 0.65);

        // Rich mottled golden-olive savanna grass across higher ground
        const grassWeight =
          M.smootherstep(0.24, 0.56, y) * M.smootherstep(0.26, 0.68, patch + 0.15 * (fine - 0.5));
        grassTmp.copy(cDryGrass).lerp(cOliveGrass, M.clamp(patch * 1.2 - 0.22, 0, 1));
        tmp.lerp(grassTmp, grassWeight * 0.88);

        // Worn dusty game trail leading from west to the drinking cove
        const trailDist = Math.abs(z - (-0.4 - 0.34 * (x + 1.2)));
        const onTrail =
          Math.exp(-(trailDist * trailDist) / 2.2) *
          M.smootherstep(-9.5, -1.5, x) *
          M.smootherstep(0.5, -1.0, x);
        tmp.lerp(cDryEarth, onTrail * 0.65);
      }

      if (slope > 0.045) {
        tmp.lerp(cRockSlope, M.smootherstep(0.045, 0.20, slope) * 0.55);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const { colorTex, bumpTex } = createTerrainTextures(THREE);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: colorTex,
      bumpMap: bumpTex,
      bumpScale: 0.08,
      roughness: 0.94,
      metalness: 0.0,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    return mesh;
  }

  G.Terrain = {
    WATER_LEVEL,
    WATER_CENTER_X,
    WATER_CENTER_Z,
    getTerrainHeight,
    getTerrainNormal,
    getWaterDepth,
    buildTerrainMesh,
  };
})();
