// Deterministic uneven savanna terrain, waterhole basin, sky dome, and environment props
(function (global) {
  'use strict';

  const WATER_LEVEL = 0.0;
  const POND_CENTER_X = -1.2;
  const POND_CENTER_Z = -1.6;

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  /**
   * Signed normalized radial distance to the waterhole shoreline.
   * < 1.0 means inside waterhole basin; ~1.0 is shoreline.
   */
  function getPondNormalizedDist(x, z) {
    const dx = x - POND_CENTER_X;
    const dz = z - POND_CENTER_Z;
    const angle = Math.atan2(dz, dx);

    // Organic asymmetric waterhole outline (gentle kidney / oval)
    const rx = 4.95 + 0.55 * Math.sin(angle * 2.0 + 0.4) + 0.32 * Math.cos(angle * 3.0 - 0.8);
    const rz = 3.45 + 0.35 * Math.cos(angle * 2.0 - 0.5) + 0.25 * Math.sin(angle * 3.0 + 1.1);

    const nx = dx / rx;
    const nz = dz / rz;
    return Math.sqrt(nx * nx + nz * nz);
  }

  /**
   * Exact analytical terrain height at any world (x, z).
   * Guarantees smooth, unmistakably uneven savanna ground + natural waterhole depression.
   */
  function getTerrainHeight(x, z) {
    const rPond = getPondNormalizedDist(x, z);

    // Base rolling savanna undulations (multi-frequency smooth waves)
    const undul1 =
      0.34 * Math.sin(x * 0.21 + 0.6) * Math.cos(z * 0.19 - 0.4) +
      0.24 * Math.sin(x * 0.13 - z * 0.16 + 1.2) +
      0.16 * Math.cos(x * 0.37 + z * 0.29 - 0.7) +
      0.08 * Math.sin(x * 0.68 - z * 0.54 + 2.1);

    // Gentle upward slope away from waterhole so the pond sits in a natural drainage basin
    const distFromPondCenter = Math.hypot(x - POND_CENTER_X, z - POND_CENTER_Z);
    const basinRise = 0.58 * smoothstep(2.8, 12.0, distFromPondCenter);

    // Distinct uneven ridge/mound on the southern-western approach where the calf stumbles
    // Creates a clear sloping bank around (-3.8, 6.2) dropping toward (-2.2, 4.0)
    const ridgeDx = x + 4.2;
    const ridgeDz = z - 6.6;
    const approachMound = 0.42 * Math.exp(-(ridgeDx * ridgeDx) / 9.5 - (ridgeDz * ridgeDz) / 7.5);

    // Small local dip/hollow near (-3.1, 5.2) along the calf's approach slope
    const dipDx = x + 3.15;
    const dipDz = z - 5.15;
    const stumbleDip = -0.15 * Math.exp(-(dipDx * dipDx) / 1.4 - (dipDz * dipDz) / 1.4);

    // Eastern grassy rise along the walk-away curve
    const eastDx = x - 4.2;
    const eastDz = z - 6.2;
    const eastRise = 0.48 * Math.exp(-(eastDx * eastDx) / 14.0 - (eastDz * eastDz) / 12.0);

    // Distant framing savanna hills (radius 24m..78m)
    const farFactor = smoothstep(20.0, 58.0, distFromPondCenter);
    const farAngle = Math.atan2(z, x);
    const farHills =
      farFactor *
      (2.4 +
        2.1 * Math.sin(farAngle * 2.0 + 0.9) +
        1.35 * Math.cos(farAngle * 3.0 - 0.5) +
        0.9 * Math.sin(farAngle * 5.0 + 1.4));

    // Combine outside-pond land elevation (ensure land outside pond is comfortably above water)
    let landY = 0.26 + basinRise + undul1 * 0.72 + approachMound + stumbleDip + eastRise + farHills;
    // Keep southern drinking bank gentle and natural around y ≈ 0.08..0.35 near rPond ≈ 1.05..1.35
    const bankBlend = 1.0 - smoothstep(0.92, 1.55, rPond);
    landY = landY * (1.0 - bankBlend * 0.45) + (0.24 + undul1 * 0.22) * (bankBlend * 0.45);

    // Carve waterhole depression smoothly inside rPond < 1.15
    // At rPond = 0 -> depth = -0.82; at rPond = 1.0 -> y ≈ 0.0; smooth transition up to rPond = 1.28
    const pondMask = 1.0 - smoothstep(0.15, 1.18, rPond);
    const pondBed = -0.82 + 0.14 * Math.sin(x * 0.7) * Math.cos(z * 0.65);

    // Smooth shoreline blend so rPond ≈ 0.97..1.03 crosses WATER_LEVEL = 0.0 cleanly
    const shoreT = smoothstep(0.86, 1.16, rPond);
    const blended = pondBed * (1.0 - shoreT) + landY * shoreT;
    // Extra subtle depression right in the middle
    return blended - 0.12 * pondMask * (1.0 - shoreT);
  }

  /**
   * Analytical finite-difference terrain normal at (x, z).
   */
  function getTerrainNormal(x, z, target) {
    const eps = 0.08;
    const hL = getTerrainHeight(x - eps, z);
    const hR = getTerrainHeight(x + eps, z);
    const hD = getTerrainHeight(x, z - eps);
    const hU = getTerrainHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2.0 * eps;
    const nz = hD - hU;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    if (target) {
      return target.set(nx / len, ny / len, nz / len);
    }
    return new THREE.Vector3(nx / len, ny / len, nz / len);
  }

  /**
   * Checks if a point (x, z) is too close to the giraffe walking corridor or waterhole drinking bank.
   */
  function isClearForProp(x, z, minClearance) {
    // Exclude waterhole interior
    if (getPondNormalizedDist(x, z) < 1.06) return false;
    // Exclude southern walking loop zone (oval roughly centered at (-0.3, 5.4), rx=6.6, rz=4.6)
    const lx = (x + 0.3) / (6.4 + minClearance);
    const lz = (z - 5.4) / (4.4 + minClearance);
    if (lx * lx + lz * lz < 1.0) return false;
    // Exclude default camera sightline corridor around (8.8, 9.2) -> (-0.4, 2.4)
    if (x > 3.5 && x < 11.0 && z > 4.5 && z < 11.5) return false;
    return true;
  }

  /**
   * Builds the radial-clustered high-resolution terrain mesh with vertex color blending.
   */
  function createTerrainMesh() {
    const segs = 192;
    const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const count = pos.count;
    const colors = new Float32Array(count * 3);
    const normTmp = new THREE.Vector3();

    // Non-linear coordinate mapping: dense detail near waterhole & walking loop, smooth stretch to 82m
    const mapCoord = (u) => {
      const s = Math.sign(u);
      const a = Math.abs(u);
      return s * (a * 16.0 + a * a * a * 66.0);
    };

    const cBed = new THREE.Color(0x3a2f1e);
    const cWetMud = new THREE.Color(0x4b3824);
    const cDryDirt = new THREE.Color(0x9a7346);
    const cOchreGrass = new THREE.Color(0x8c773e);
    const cOliveGrass = new THREE.Color(0x636333);
    const cSlopeRock = new THREE.Color(0x75593f);
    const cOut = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const ux = pos.getX(i);
      const uz = pos.getZ(i);
      const x = mapCoord(ux);
      const z = mapCoord(uz);
      const y = getTerrainHeight(x, z);
      pos.setXYZ(i, x, y, z);

      getTerrainNormal(x, z, normTmp);
      const slope = 1.0 - normTmp.y;

      const patchN =
        0.5 +
        0.3 * Math.sin(x * 0.42 + z * 0.31) +
        0.2 * Math.cos(x * 0.87 - z * 0.63 + 1.3);

      // Blend colors realistically by elevation & moisture around waterhole
      if (y < -0.06) {
        cOut.copy(cBed);
      } else if (y < 0.22) {
        const t = smoothstep(-0.06, 0.22, y);
        cOut.copy(cWetMud).lerp(cDryDirt, t * 0.72);
      } else {
        const grassT = smoothstep(0.28, 1.05, y);
        cOut.copy(cDryDirt).lerp(cOchreGrass, grassT * (0.45 + 0.55 * patchN));
        if (patchN > 0.52) {
          cOut.lerp(cOliveGrass, (patchN - 0.52) * grassT * 0.9);
        }
      }

      // Expose dusty ochre trail slightly along the walking loop
      const trailR = Math.hypot((x + 0.3) / 4.2, (z - 5.5) / 3.1);
      const trailMask = Math.exp(-Math.pow((trailR - 1.0) / 0.26, 2));
      if (y > 0.14) {
        cOut.lerp(cDryDirt, trailMask * 0.45);
      }

      // Slight dusty rocky tint on steeper slopes
      if (slope > 0.04) {
        cOut.lerp(cSlopeRock, Math.min(0.55, slope * 3.5));
      }

      colors[i * 3] = cOut.r;
      colors[i * 3 + 1] = cOut.g;
      colors[i * 3 + 2] = cOut.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    // Recompute UVs in world meters so detail texture tiles evenly without stretching
    const uv = geo.attributes.uv;
    for (let i = 0; i < count; i++) {
      uv.setXY(i, pos.getX(i) * 0.055, pos.getZ(i) * 0.055);
    }

    const detail = global.SceneTextures.createTerrainDetailTextures();
    const mat = new THREE.MeshStandardMaterial({
      map: detail.map,
      bumpMap: detail.bumpMap,
      bumpScale: 0.14,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  /**
   * Creates a realistic African savanna golden-hour Sky Dome shader.
   */
  function createSkyDome(sunDir) {
    const geo = new THREE.SphereGeometry(145, 48, 32);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: sunDir.clone().normalize() },
        uZenithColor: { value: new THREE.Color(0x3a6fa5) },
        uMidSkyColor: { value: new THREE.Color(0x88a9c4) },
        uHorizonColor: { value: new THREE.Color(0xf0c78d) },
        uSunGlowColor: { value: new THREE.Color(0xffdfa3) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // Warm golden horizon -> clear dusty blue zenith
          vec3 col = mix(uHorizonColor, uMidSkyColor, pow(h, 0.42));
          col = mix(col, uZenithColor, pow(h, 1.15));

          // Subtle below-horizon ground haze
          if (dir.y < 0.0) {
            col = mix(uHorizonColor, vec3(0.55, 0.43, 0.28), clamp(-dir.y * 4.0, 0.0, 1.0));
          }

          // Mie forward scatter sun halo + crisp warm sun disc
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunGlowColor * pow(sunDot, 5.0) * 0.34;
          col += vec3(1.0, 0.93, 0.76) * pow(sunDot, 48.0) * 0.55;
          col += vec3(1.0, 0.98, 0.90) * smoothstep(0.9985, 0.9996, sunDot) * 1.4;

          // Subtle wispy high savanna cirrus bands
          float cloudBand = sin(dir.x * 9.0 + dir.z * 5.0) * cos(dir.z * 11.0 - dir.x * 4.0);
          float cloudMask = smoothstep(0.08, 0.32, h) * (1.0 - smoothstep(0.32, 0.65, h));
          col = mix(col, vec3(0.98, 0.87, 0.72), max(0.0, cloudBand) * cloudMask * 0.14);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  /**
   * Builds a procedural flat-topped African umbrella acacia tree.
   */
  function createAcaciaTree(seed, scale, barkMat, leafMat) {
    const rand = global.SceneTextures.mulberry32(seed);
    const group = new THREE.Group();

    // Slightly curved main trunk
    const trunkH = 3.2 * scale;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3((rand() - 0.5) * 0.25 * scale, trunkH * 0.45, (rand() - 0.5) * 0.25 * scale),
      new THREE.Vector3((rand() - 0.5) * 0.45 * scale, trunkH, (rand() - 0.5) * 0.45 * scale),
    ]);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.22 * scale, 8, false);
    // Taper trunk upward
    const tPos = trunkGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const y = tPos.getY(i);
      const t = Math.max(0, Math.min(1, y / trunkH));
      const cPt = trunkCurve.getPoint(t);
      const taper = 1.25 - 0.42 * t;
      tPos.setX(i, cPt.x + (tPos.getX(i) - cPt.x) * taper);
      tPos.setZ(i, cPt.z + (tPos.getZ(i) - cPt.z) * taper);
    }
    trunkGeo.computeVertexNormals();
    const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    const topPt = trunkCurve.getPoint(1);
    const branchCount = 5 + Math.floor(rand() * 3);

    // Spreading upward V-shaped primary limbs + layered flat canopy pads
    for (let b = 0; b < branchCount; b++) {
      const ang = (b / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const spread = (2.1 + rand() * 1.4) * scale;
      const rise = (1.5 + rand() * 0.9) * scale;

      const mid = new THREE.Vector3(
        topPt.x + Math.cos(ang) * spread * 0.52,
        topPt.y + rise * 0.58,
        topPt.z + Math.sin(ang) * spread * 0.52
      );
      const tip = new THREE.Vector3(
        topPt.x + Math.cos(ang) * spread,
        topPt.y + rise,
        topPt.z + Math.sin(ang) * spread
      );

      const bCurve = new THREE.CatmullRomCurve3([
        topPt.clone().add(new THREE.Vector3(0, -0.25 * scale, 0)),
        mid,
        tip,
      ]);
      const bGeo = new THREE.TubeGeometry(bCurve, 8, 0.085 * scale, 6, false);
      const bMesh = new THREE.Mesh(bGeo, barkMat);
      bMesh.castShadow = true;
      group.add(bMesh);

      // Flat-topped airy canopy foliage cushions around branch tip (smooth organic clusters)
      const padCount = 5;
      for (let p = 0; p < padCount; p++) {
        const pAng = (p / padCount) * Math.PI * 2 + rand() * 0.6;
        const pDist = (0.35 + rand() * 0.85) * scale;
        const rx = (1.15 + rand() * 0.55) * scale;
        const ry = (0.26 + rand() * 0.14) * scale;
        const rz = (1.05 + rand() * 0.55) * scale;

        const padGeo = new THREE.SphereGeometry(1.0, 14, 10);
        const pPos = padGeo.attributes.position;
        for (let k = 0; k < pPos.count; k++) {
          const vx = pPos.getX(k);
          const vy = pPos.getY(k);
          const vz = pPos.getZ(k);
          const n =
            0.84 +
            0.22 * Math.sin(vx * 5.2 + p * 2.1) * Math.cos(vz * 4.8 - b) +
            0.12 * Math.cos(vx * 9.0 + vy * 7.0);
          const flatY = vy > 0 ? Math.pow(vy, 0.72) * 0.68 : vy * 0.88;
          pPos.setXYZ(k, vx * rx * n, flatY * ry * n, vz * rz * n);
        }
        padGeo.computeVertexNormals();
        const pad = new THREE.Mesh(padGeo, leafMat);
        pad.position.set(
          tip.x + Math.cos(pAng) * pDist,
          tip.y + (rand() - 0.35) * 0.32 * scale,
          tip.z + Math.sin(pAng) * pDist
        );
        pad.castShadow = true;
        pad.receiveShadow = true;
        group.add(pad);
      }
    }

    // Central crown foliage fill
    const crownGeo = new THREE.SphereGeometry(1.0, 16, 10);
    const cPos = crownGeo.attributes.position;
    for (let k = 0; k < cPos.count; k++) {
      const vx = cPos.getX(k);
      const vy = cPos.getY(k);
      const vz = cPos.getZ(k);
      const n = 0.88 + 0.18 * Math.sin(vx * 4.1 + vz * 3.7);
      const flatY = vy > 0 ? Math.pow(vy, 0.72) * 0.70 : vy * 0.9;
      cPos.setXYZ(k, vx * 2.0 * scale * n, flatY * 0.42 * scale * n, vz * 1.9 * scale * n);
    }
    crownGeo.computeVertexNormals();
    const crown = new THREE.Mesh(crownGeo, leafMat);
    crown.position.set(topPt.x, topPt.y + 1.85 * scale, topPt.z);
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);

    return group;
  }

  /**
   * Populates the savanna environment with acacia trees, rocks, reeds, and dry grass tufts.
   * Returns an update(time) callback for subtle wind sway on reeds & grass.
   */
  function createEnvironmentProps(scene) {
    const rand = global.SceneTextures.mulberry32(4242);
    const barkTex = global.SceneTextures.createBarkTexture();
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x3e4d25,
      roughness: 0.90,
      metalness: 0.01,
    });

    // 1. Iconic umbrella acacia trees framing the waterhole and distant savanna
    const treeSpecs = [
      { x: -11.5, z: -8.5, s: 1.25, seed: 11 },
      { x: 7.8, z: -9.8, s: 1.12, seed: 23 },
      { x: -15.5, z: 3.5, s: 1.35, seed: 37 },
      { x: 16.5, z: -1.8, s: 1.18, seed: 53 },
      { x: -2.2, z: -18.5, s: 1.45, seed: 71 },
      { x: -24.0, z: -16.0, s: 1.55, seed: 89 },
      { x: 22.0, z: -17.5, s: 1.5, seed: 103 },
    ];
    for (const ts of treeSpecs) {
      const tree = createAcaciaTree(ts.seed, ts.s, barkMat, leafMat);
      const y = getTerrainHeight(ts.x, ts.z);
      tree.position.set(ts.x, y - 0.08, ts.z);
      tree.rotation.y = rand() * Math.PI * 2;
      scene.add(tree);
    }

    // 2. Weathered savanna rocks & shoreline boulders (smooth textured warm ironstone, outside walking corridors)
    const rockTex = global.SceneTextures.createRockTexture();
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      bumpMap: rockTex,
      bumpScale: 0.06,
      color: 0x9b8670,
      roughness: 0.94,
      metalness: 0.03,
    });

    const rockPlacements = [
      // Far & side waterhole shore rocks
      { x: -5.9, z: -3.2, sx: 1.15, sy: 0.52, sz: 0.95 },
      { x: -4.9, z: -4.6, sx: 0.72, sy: 0.38, sz: 0.68 },
      { x: 2.9, z: -3.9, sx: 1.30, sy: 0.56, sz: 1.05 },
      { x: 3.9, z: -2.8, sx: 0.65, sy: 0.34, sz: 0.55 },
      { x: -1.2, z: -5.3, sx: 1.40, sy: 0.54, sz: 0.90 },
      { x: -6.5, z: 0.8, sx: 0.88, sy: 0.40, sz: 0.75 },
      { x: 4.5, z: 0.4, sx: 0.92, sy: 0.44, sz: 0.80 },
      // Small low half-buried stone right beside the calf's stumble dip (outside hoof footprint!)
      { x: -3.25, z: 5.55, sx: 0.32, sy: 0.13, sz: 0.26 },
      { x: -5.15, z: 4.75, sx: 0.44, sy: 0.18, sz: 0.36 },
      // Outer savanna boulders
      { x: -9.5, z: 7.5, sx: 1.4, sy: 0.68, sz: 1.1 },
      { x: 8.6, z: 3.2, sx: 1.2, sy: 0.52, sz: 0.95 },
      { x: -8.5, z: -6.2, sx: 1.5, sy: 0.65, sz: 1.2 },
    ];

    for (let i = 0; i < rockPlacements.length; i++) {
      const rp = rockPlacements[i];
      const rGeo = new THREE.IcosahedronGeometry(1.0, 2);
      const rPos = rGeo.attributes.position;
      for (let k = 0; k < rPos.count; k++) {
        const vx = rPos.getX(k);
        const vy = rPos.getY(k);
        const vz = rPos.getZ(k);
        const n =
          0.80 +
          0.24 * Math.sin(vx * 3.3 + i * 2.3) * Math.cos(vz * 3.7 - vy * 2.5) +
          0.10 * Math.cos(vx * 6.5 + vz * 5.8);
        rPos.setXYZ(k, vx * rp.sx * n, vy * rp.sy * n, vz * rp.sz * n);
      }
      rGeo.computeVertexNormals();
      const rock = new THREE.Mesh(rGeo, rockMat);
      const ry = getTerrainHeight(rp.x, rp.z);
      rock.position.set(rp.x, ry - rp.sy * 0.28, rp.z);
      rock.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    }

    // 3. Waterhole shoreline reeds / sedges (far & side banks, leaving southern drinking bank clear)
    const reedGeo = new THREE.ConeGeometry(0.022, 1.05, 4, 3);
    reedGeo.translate(0, 0.525, 0);
    // Slight natural droop curve on reed blade
    const reedPos = reedGeo.attributes.position;
    for (let i = 0; i < reedPos.count; i++) {
      const y = reedPos.getY(i);
      reedPos.setX(i, reedPos.getX(i) + y * y * 0.14);
    }
    reedGeo.computeVertexNormals();

    const reedMat = new THREE.MeshStandardMaterial({
      color: 0x6b7438,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const reedTransforms = [];
    for (let c = 0; c < 42; c++) {
      // Cluster along western, northern, and eastern shores (avoid southern drinking bank z > 0.7, x in [-3.5, 2.5])
      const ang = rand() * Math.PI * 2;
      const dist = 0.94 + rand() * 0.18;
      // Approximate shore radius
      const rx = 4.95 + 0.55 * Math.sin(ang * 2.0 + 0.4) + 0.32 * Math.cos(ang * 3.0 - 0.8);
      const rz = 3.45 + 0.35 * Math.cos(ang * 2.0 - 0.5) + 0.25 * Math.sin(ang * 3.0 + 1.1);
      const cx = POND_CENTER_X + Math.cos(ang) * rx * dist;
      const cz = POND_CENTER_Z + Math.sin(ang) * rz * dist;

      // Leave southern drinking bank completely open for mother & calf!
      if (cz > 0.3 && cx > -3.8 && cx < 2.2) continue;

      const blades = 8 + Math.floor(rand() * 8);
      for (let b = 0; b < blades; b++) {
        const bx = cx + (rand() - 0.5) * 0.50;
        const bz = cz + (rand() - 0.5) * 0.50;
        const by = getTerrainHeight(bx, bz);
        // Strictly on shoreline & very shallow rim — never floating in open water!
        if (by < -0.05 || by > 0.38 || getPondNormalizedDist(bx, bz) < 0.97) continue;
        reedTransforms.push({
          x: bx,
          y: by - 0.04,
          z: bz,
          ry: rand() * Math.PI * 2,
          sx: 0.75 + rand() * 0.45,
          sy: 0.60 + rand() * 0.70,
          phase: rand() * Math.PI * 2,
        });
      }
    }

    const reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedTransforms.length);
    reedMesh.castShadow = false;
    reedMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const cReed = new THREE.Color();
    for (let i = 0; i < reedTransforms.length; i++) {
      const rt = reedTransforms[i];
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(0, rt.ry, 0);
      dummy.scale.set(rt.sx, rt.sy, rt.sx);
      dummy.updateMatrix();
      reedMesh.setMatrixAt(i, dummy.matrix);
      cReed.setHSL(0.18 + rand() * 0.06, 0.34 + rand() * 0.12, 0.26 + rand() * 0.14);
      reedMesh.setColorAt(i, cReed);
    }
    reedMesh.instanceMatrix.needsUpdate = true;
    if (reedMesh.instanceColor) reedMesh.instanceColor.needsUpdate = true;
    scene.add(reedMesh);

    // 4. Dry golden savanna grass tufts scattered across uneven mounds
    // Build a crossed-blade tuft geometry (5 curved blades merged)
    const tuftGeos = [];
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.ConeGeometry(0.032, 0.55, 3, 2);
      blade.translate(0, 0.275, 0);
      const bp = blade.attributes.position;
      const bAng = (b / 5) * Math.PI * 2 + 0.3;
      const lean = 0.22 + (b % 2) * 0.12;
      for (let k = 0; k < bp.count; k++) {
        const y = bp.getY(k);
        bp.setX(k, bp.getX(k) + Math.cos(bAng) * y * y * lean * 2.2);
        bp.setZ(k, bp.getZ(k) + Math.sin(bAng) * y * y * lean * 2.2);
      }
      blade.computeVertexNormals();
      tuftGeos.push(blade);
    }
    // Merge the 5 blades manually into a single BufferGeometry
    let totalVerts = 0;
    let totalIndices = 0;
    for (const g of tuftGeos) {
      totalVerts += g.attributes.position.count;
      totalIndices += g.index ? g.index.count : g.attributes.position.count;
    }
    const mergedPos = new Float32Array(totalVerts * 3);
    const mergedNorm = new Float32Array(totalVerts * 3);
    const mergedIdx = new Uint16Array(totalIndices);
    let vOff = 0;
    let iOff = 0;
    for (const g of tuftGeos) {
      mergedPos.set(g.attributes.position.array, vOff * 3);
      mergedNorm.set(g.attributes.normal.array, vOff * 3);
      if (g.index) {
        const idxArr = g.index.array;
        for (let k = 0; k < idxArr.length; k++) {
          mergedIdx[iOff + k] = idxArr[k] + vOff;
        }
        iOff += idxArr.length;
      }
      vOff += g.attributes.position.count;
      g.dispose();
    }
    const tuftGeo = new THREE.BufferGeometry();
    tuftGeo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
    tuftGeo.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
    tuftGeo.setIndex(new THREE.BufferAttribute(mergedIdx, 1));

    const grassMat = new THREE.MeshStandardMaterial({
      color: 0x9b8447,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    const grassList = [];
    for (let i = 0; i < 950; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 3.8 + Math.pow(rand(), 0.70) * 34.0;
      const gx = POND_CENTER_X + Math.cos(ang) * dist;
      const gz = POND_CENTER_Z + Math.sin(ang) * dist;
      const gy = getTerrainHeight(gx, gz);
      if (gy < 0.28 || getPondNormalizedDist(gx, gz) < 1.12) continue; // keep muddy bank & water clear
      // Keep grass sparser right on the beaten dusty trail
      const trailR = Math.hypot((gx + 0.3) / 4.2, (gz - 5.5) / 3.1);
      if (Math.abs(trailR - 1.0) < 0.16 && rand() < 0.78) continue;

      const s = 0.52 + rand() * 0.72;
      grassList.push({ x: gx, y: gy - 0.03, z: gz, ry: rand() * Math.PI * 2, s });
    }

    const grassMesh = new THREE.InstancedMesh(tuftGeo, grassMat, grassList.length);
    grassMesh.receiveShadow = true;
    const cGrass = new THREE.Color();
    for (let i = 0; i < grassList.length; i++) {
      const gl = grassList[i];
      dummy.position.set(gl.x, gl.y, gl.z);
      dummy.rotation.set(0, gl.ry, 0);
      dummy.scale.set(gl.s, gl.s * (0.65 + rand() * 0.45), gl.s);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      cGrass.setHSL(0.11 + rand() * 0.06, 0.30 + rand() * 0.16, 0.32 + rand() * 0.14);
      grassMesh.setColorAt(i, cGrass);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    scene.add(grassMesh);

    // Subtle wind sway update for shoreline reeds
    function updateProps(elapsed) {
      for (let i = 0; i < reedTransforms.length; i++) {
        const rt = reedTransforms[i];
        const sway = Math.sin(elapsed * 1.65 + rt.phase + rt.x * 0.4) * 0.065;
        dummy.position.set(rt.x, rt.y, rt.z);
        dummy.rotation.set(sway, rt.ry, sway * 0.5);
        dummy.scale.set(rt.sx, rt.sy, rt.sx);
        dummy.updateMatrix();
        reedMesh.setMatrixAt(i, dummy.matrix);
      }
      reedMesh.instanceMatrix.needsUpdate = true;
    }

    return { updateProps };
  }

  global.SavannaTerrain = {
    WATER_LEVEL,
    POND_CENTER_X,
    POND_CENTER_Z,
    getPondNormalizedDist,
    getTerrainHeight,
    getTerrainNormal,
    isClearForProp,
    createTerrainMesh,
    createSkyDome,
    createEnvironmentProps,
  };
})(window);
