(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  function createSkyDome(THREE, sunDir) {
    const geo = new THREE.SphereGeometry(125, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: sunDir.clone().normalize() },
        uZenith: { value: new THREE.Color(0x2f5f92) },
        uMidSky: { value: new THREE.Color(0x7fa7c4) },
        uHorizon: { value: new THREE.Color(0xf2be7a) },
        uGround: { value: new THREE.Color(0xa67c4b) },
        uSunCol: { value: new THREE.Color(0xfff4d0) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunCol;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col;
          if (h < 0.0) {
            col = mix(uHorizon, uGround, smoothstep(0.0, -0.25, h));
          } else {
            vec3 lower = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
            col = mix(lower, uZenith, smoothstep(0.18, 0.85, h));
          }

          float sunAmt = max(dot(d, uSunDir), 0.0);
          col += vec3(1.0, 0.74, 0.38) * pow(sunAmt, 5.0) * 0.34;
          col += uSunCol * pow(sunAmt, 44.0) * 0.58;
          col += uSunCol * smoothstep(0.9985, 0.9994, sunAmt) * 1.4;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  // Smooth tapered curved branch helper (zero visible cylinder seams!)
  function createTaperedCurveMesh(THREE, points, rStart, rEnd, tubularSegs, radialSegs, mat) {
    const curve = new THREE.CatmullRomCurve3(points);
    const frames = curve.computeFrenetFrames(tubularSegs, false);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      curve.getPointAt(t, p);
      const r = rStart + (rEnd - rStart) * t;
      const N = frames.normals[i];
      const B = frames.binormals[i];
      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const theta = u * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        n.set(
          ct * N.x + st * B.x,
          ct * N.y + st * B.y,
          ct * N.z + st * B.z
        ).normalize();
        positions.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        normals.push(n.x, n.y, n.z);
        uvs.push(u, t * 2.5);
      }
    }
    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = (i + 1) * stride + j;
        const d = c + 1;
        // Outward-facing counter-clockwise winding along Frenet (N, B, T) frame
        indices.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Organic gnarled flat-topped African Acacia tree with feathery multi-tuft umbrella canopy
  function buildAcaciaTree(THREE, barkMat, foliageMats, seed, scale) {
    const M = G.MathUtils;
    const rng = M.mulberry32(seed);
    const tree = new THREE.Group();
    const s = scale || 1.0;

    // Continuous curved main trunk with flared root base (ZERO seams!)
    const pBase = new THREE.Vector3(0, -0.25, 0);
    const pLow = new THREE.Vector3((rng() - 0.5) * 0.25 * s, 1.0 * s, (rng() - 0.5) * 0.25 * s);
    const pMid = new THREE.Vector3(pLow.x + (rng() - 0.5) * 0.42 * s, 2.05 * s, pLow.z + (rng() - 0.5) * 0.42 * s);
    const pFork = new THREE.Vector3(pMid.x + (rng() - 0.5) * 0.28 * s, 2.85 * s, pMid.z + (rng() - 0.5) * 0.28 * s);

    tree.add(createTaperedCurveMesh(THREE, [pBase, pLow, pMid, pFork], 0.30 * s, 0.16 * s, 10, 8, barkMat));

    // Organic irregular foliage tuft geometry (lumpy, not smooth pancakes!)
    const puffGeo = new THREE.IcosahedronGeometry(1.0, 1);
    const pPos = puffGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const bump = 0.78 + 0.44 * M.fbm2D(vx * 2.2 + seed, vz * 2.2 + vy * 1.8, 2, seed + 13);
      pPos.setXYZ(i, vx * bump, vy * bump * 0.34, vz * bump);
    }
    puffGeo.computeVertexNormals();

    const limbs = 5 + Math.floor(rng() * 2);
    const crownTopY = (4.35 + rng() * 0.35) * s;

    for (let i = 0; i < limbs; i++) {
      const ang = (i / limbs) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const spread = (1.75 + rng() * 1.15) * s;
      const pMidLimb = new THREE.Vector3(
        pFork.x + Math.cos(ang) * spread * 0.52,
        M.lerp(pFork.y, crownTopY - 0.35 * s, 0.55) + (rng() - 0.5) * 0.25 * s,
        pFork.z + Math.sin(ang) * spread * 0.52
      );
      const pEnd = new THREE.Vector3(
        pFork.x + Math.cos(ang) * spread,
        crownTopY - (0.15 + rng() * 0.32) * s,
        pFork.z + Math.sin(ang) * spread
      );

      tree.add(createTaperedCurveMesh(THREE, [pFork, pMidLimb, pEnd], 0.125 * s, 0.048 * s, 7, 6, barkMat));

      // 2-3 sub-branches fanning into flat layered umbrella foliage clusters
      for (let j = 0; j < 2; j++) {
        const subAng = ang + (j === 0 ? -0.52 : 0.52) + (rng() - 0.5) * 0.28;
        const subR = (0.75 + rng() * 0.65) * s;
        const pTip = new THREE.Vector3(
          pEnd.x + Math.cos(subAng) * subR,
          crownTopY + (rng() - 0.4) * 0.22 * s,
          pEnd.z + Math.sin(subAng) * subR
        );
        tree.add(createTaperedCurveMesh(THREE, [pEnd, pTip], 0.048 * s, 0.02 * s, 4, 5, barkMat));

        // Cluster of 3-4 varied feathery foliage tufts around each sub-branch tip
        for (let k = 0; k < 3; k++) {
          const mat = foliageMats[(i + j + k) % foliageMats.length];
          const tuft = new THREE.Mesh(puffGeo, mat);
          const offAng = rng() * Math.PI * 2;
          const offR = (0.25 + rng() * 0.58) * s;
          tuft.position.set(
            pTip.x + Math.cos(offAng) * offR,
            pTip.y + (k * 0.11 + (rng() - 0.5) * 0.14) * s,
            pTip.z + Math.sin(offAng) * offR
          );
          const rad = (0.72 + rng() * 0.55) * s;
          tuft.scale.set(rad, (0.65 + rng() * 0.42) * s, rad * (0.82 + rng() * 0.35));
          tuft.rotation.y = rng() * Math.PI * 2;
          tuft.castShadow = true;
          tuft.receiveShadow = true;
          tree.add(tuft);
        }
      }
    }

    // Central feathered umbrella cap
    for (let k = 0; k < 4; k++) {
      const tuft = new THREE.Mesh(puffGeo, foliageMats[k % foliageMats.length]);
      const a = (k / 4) * Math.PI * 2 + rng() * 0.5;
      tuft.position.set(
        pFork.x + Math.cos(a) * 0.55 * s,
        crownTopY + (0.18 + rng() * 0.18) * s,
        pFork.z + Math.sin(a) * 0.55 * s
      );
      const rad = (0.95 + rng() * 0.48) * s;
      tuft.scale.set(rad, 0.72 * s, rad * 0.9);
      tuft.rotation.y = rng() * Math.PI * 2;
      tuft.castShadow = true;
      tuft.receiveShadow = true;
      tree.add(tuft);
    }

    return tree;
  }

  function createRockGeometry(THREE, seed, radius) {
    const M = G.MathUtils;
    const geo = new THREE.IcosahedronGeometry(radius, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const n = M.fbm2D(x * 1.9 + seed, z * 1.9 - y * 1.4 + seed * 0.7, 3, seed);
      const scale = 0.70 + 0.58 * n;
      x *= scale * 1.28;
      y *= scale * 0.64;
      z *= scale * 1.12;
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function createGrassTuftGeometry(THREE) {
    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];

    const blades = 6;
    let vOff = 0;
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + b * 0.41;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const lean = 0.15 + (b % 3) * 0.065;
      const h = 0.30 + (b % 3) * 0.10;
      const w = 0.024;

      const segs = 3;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const bw = w * (1.0 - t * 0.92);
        const y = t * h;
        const bend = t * t * lean;
        const cx = ca * (0.04 + bend);
        const cz = sa * (0.04 + bend);

        const px = -sa * bw;
        const pz = ca * bw;

        positions.push(cx - px, y, cz - pz);
        positions.push(cx + px, y, cz + pz);
        normals.push(ca * 0.4, 0.9, sa * 0.4);
        normals.push(ca * 0.4, 0.9, sa * 0.4);

        // Warm earthy olive-green base -> golden sun-dried savanna tip
        const r = 0.38 + 0.46 * t;
        const g = 0.38 + 0.38 * t;
        const bl = 0.16 + 0.16 * t;
        colors.push(r, g, bl, r, g, bl);
      }

      for (let s = 0; s < segs; s++) {
        const a = vOff + s * 2;
        const b1 = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b1, b1, c, d);
      }
      vOff += (segs + 1) * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return geo;
  }

  function buildEnvironment(THREE, scene, sunDir) {
    const M = G.MathUtils;
    const T = G.Terrain;
    const envGroup = new THREE.Group();

    // 1. Sky Dome & Warm Golden Savanna Atmospheric Haze
    const sky = createSkyDome(THREE, sunDir);
    envGroup.add(sky);
    scene.fog = new THREE.FogExp2(0xdfba84, 0.0135);

    // 2. Balanced Golden-Hour Lighting (rich earthy tones, never washed out!)
    const hemiLight = new THREE.HemisphereLight(0x8cb3db, 0x7c5832, 0.62);
    envGroup.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffe1ae, 2.05);
    sunLight.position.copy(sunDir).multiplyScalar(28);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 65;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 15;
    sunLight.shadow.camera.bottom = -13;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
    envGroup.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x88aacf, 0.36);
    fillLight.position.set(-14, 10, -12);
    envGroup.add(fillLight);

    // 3. Procedural Flat-Topped Acacia Trees
    const barkTex = G.Textures.createBarkTexture(THREE);
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkTex,
      roughness: 0.95,
      metalness: 0.0,
    });
    const foliageMats = [
      new THREE.MeshStandardMaterial({ color: 0x4c5d2c, roughness: 0.90 }),
      new THREE.MeshStandardMaterial({ color: 0x5c6d32, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x6b7736, roughness: 0.90 }),
    ];

    const treeSpecs = [
      { x: 10.6, z: -7.2, scale: 1.28, seed: 101 },
      { x: -10.2, z: -8.2, scale: 1.18, seed: 202 },
      { x: 2.2, z: -12.6, scale: 1.38, seed: 303 },
      { x: 14.8, z: 2.4, scale: 1.08, seed: 404 },
      { x: -13.6, z: 4.8, scale: 1.15, seed: 505 },
      { x: -4.4, z: -15.5, scale: 1.0, seed: 606 },
    ];
    for (const ts of treeSpecs) {
      const tree = buildAcaciaTree(THREE, barkMat, foliageMats, ts.seed, ts.scale);
      tree.position.set(ts.x, T.getTerrainHeight(ts.x, ts.z), ts.z);
      envGroup.add(tree);
    }

    // 4. Weathered Textured Savanna Sandstone Boulders (warm earthy tone, well clear of animal hooves!)
    const rockTex = G.Textures.createRockTexture(THREE);
    const rockMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      color: 0xe6d6c0,
      roughness: 0.92,
      metalness: 0.01,
    });
    const wetRockMat = new THREE.MeshStandardMaterial({
      map: rockTex,
      color: 0xa6937d,
      roughness: 0.64,
      metalness: 0.04,
    });

    const rockPlacements = [
      // Far bank boulders framing the waterhole
      { x: 7.8, z: -3.2, r: 0.76, seed: 11, wet: true },
      { x: 8.6, z: -2.3, r: 0.46, seed: 12, wet: false },
      { x: 5.8, z: -5.1, r: 0.62, seed: 13, wet: true },
      { x: 1.1, z: -5.3, r: 0.52, seed: 14, wet: true },
      { x: 6.8, z: 2.2, r: 0.54, seed: 15, wet: true },
      { x: 7.7, z: 2.8, r: 0.34, seed: 16, wet: false },
      // Background scattered boulders
      { x: -5.2, z: -6.8, r: 0.88, seed: 17, wet: false },
      { x: -4.2, z: -7.2, r: 0.48, seed: 18, wet: false },
      { x: 11.2, z: -1.4, r: 0.72, seed: 19, wet: false },
      // Small weathered stones near edge of foreground trail (well clear of all hooves!)
      { x: -3.4, z: 3.1, r: 0.22, seed: 20, wet: false },
      { x: -5.9, z: 0.3, r: 0.20, seed: 21, wet: false },
    ];

    for (const rp of rockPlacements) {
      const geo = createRockGeometry(THREE, rp.seed, rp.r);
      const mesh = new THREE.Mesh(geo, rp.wet ? wetRockMat : rockMat);
      const y = T.getTerrainHeight(rp.x, rp.z);
      mesh.position.set(rp.x, y + rp.r * 0.14, rp.z);
      mesh.rotation.y = rp.seed * 1.3;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      envGroup.add(mesh);
    }

    // 5. Lush Instanced Swaying Savanna Grass & Shoreline Reeds
    const grassGeo = createGrassTuftGeometry(THREE);
    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });

    const rng = M.mulberry32(7731);
    const tuftData = [];
    const maxTufts = 1350;

    for (let i = 0; i < 3200 && tuftData.length < maxTufts; i++) {
      const x = (rng() - 0.5) * 38;
      const z = (rng() - 0.5) * 34;
      const y = T.getTerrainHeight(x, z);
      if (y < T.WATER_LEVEL + 0.04) continue;
      // Keep the immediate muddy drinking approach cove open for clear view of hooves & water ripples
      const inDrinkingCove = x > -3.6 && x < -0.5 && z > -2.0 && z < 1.3;
      if (inDrinkingCove) continue;

      const isReed = y < T.WATER_LEVEL + 0.25 && (x > 0.2 || z < -2.2 || z > 2.2);
      const patch = M.fbm2D(x * 0.32 + 3.1, z * 0.32 - 2.2, 2, 521);
      if (!isReed && patch < 0.38 && rng() < 0.72) continue;

      tuftData.push({
        x,
        y: y - 0.02,
        z,
        rotY: rng() * Math.PI * 2,
        sx: isReed ? 0.95 + rng() * 0.55 : 0.75 + rng() * 0.9,
        sy: isReed ? 1.65 + rng() * 1.05 : 0.65 + rng() * 1.0,
        phase: rng() * Math.PI * 2,
      });
    }

    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, tuftData.length);
    grassMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < tuftData.length; i++) {
      const d = tuftData[i];
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.scale.set(d.sx, d.sy, d.sx);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    envGroup.add(grassMesh);

    function update(simTime) {
      for (let i = 0; i < tuftData.length; i++) {
        const d = tuftData[i];
        const sway = Math.sin(simTime * 1.45 + d.phase + d.x * 0.35) * 0.085;
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(sway, d.rotY, sway * 0.6);
        dummy.scale.set(d.sx, d.sy, d.sx);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(i, dummy.matrix);
      }
      grassMesh.instanceMatrix.needsUpdate = true;
    }

    scene.add(envGroup);
    return { envGroup, sunLight, update };
  }

  G.Environment = {
    buildEnvironment,
  };
})();
