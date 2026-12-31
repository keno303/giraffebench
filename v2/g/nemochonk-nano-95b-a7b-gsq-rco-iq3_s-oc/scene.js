(() => {
  'use strict';

  const LOOP = 20;
  const WATER_LEVEL = -0.14;
  const WATER_RADIUS = 2.25;
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const TAU = Math.PI * 2;

  const mod = (n, m) => ((n % m) + m) % m;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const bump = (t, center, width) => {
    const x = (t - center) / width;
    return Math.abs(x) < 1 ? (1 - x * x) * (1 - x * x) : 0;
  };
  const shortestAngle = (a, b) => mod(b - a + Math.PI, TAU) - Math.PI;

  function randomGenerator(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function groundHeight(x, z) {
    const r = Math.hypot(x, z);
    let h = 0.16 * Math.sin(x * 0.55) * Math.cos(z * 0.47)
      + 0.075 * Math.sin(x * 1.3 + z * 0.8)
      + 0.035 * Math.cos(z * 1.7 - x * 0.25)
      + 0.018 * r;
    const shore = smooth((r - 1.55) / 1.35);
    h -= (1 - shore) * 0.48;
    return h;
  }

  // The rendered ground is a triangulated grid. Use the same piecewise-linear
  // surface for feet and hooves, rather than the slightly different analytic
  // height between grid vertices.
  const GROUND_SIZE = 30;
  const GROUND_SEGMENTS = 90;
  const GROUND_STEP = GROUND_SIZE / GROUND_SEGMENTS;
  const groundGrid = [];
  for (let iz = 0; iz <= GROUND_SEGMENTS; iz++) {
    for (let ix = 0; ix <= GROUND_SEGMENTS; ix++) {
      groundGrid.push(groundHeight(-GROUND_SIZE / 2 + ix * GROUND_STEP, -GROUND_SIZE / 2 + iz * GROUND_STEP));
    }
  }

  function groundSurfaceHeight(x, z) {
    const gx = (x + GROUND_SIZE / 2) / GROUND_STEP;
    const gz = (z + GROUND_SIZE / 2) / GROUND_STEP;
    if (gx < 0 || gz < 0 || gx > GROUND_SEGMENTS || gz > GROUND_SEGMENTS) return groundHeight(x, z);
    const ix = Math.min(GROUND_SEGMENTS - 1, Math.floor(gx));
    const iz = Math.min(GROUND_SEGMENTS - 1, Math.floor(gz));
    const u = gx - ix;
    const v = gz - iz;
    const index = iz * (GROUND_SEGMENTS + 1) + ix;
    const h00 = groundGrid[index];
    const h10 = groundGrid[index + 1];
    const h01 = groundGrid[index + GROUND_SEGMENTS + 1];
    const h11 = groundGrid[index + GROUND_SEGMENTS + 2];
    if (u + v <= 1) return h00 + u * (h10 - h00) + v * (h01 - h00);
    return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
  }

  function groundNormal(x, z) {
    const gx = (x + GROUND_SIZE / 2) / GROUND_STEP;
    const gz = (z + GROUND_SIZE / 2) / GROUND_STEP;
    if (gx < 0 || gz < 0 || gx > GROUND_SEGMENTS || gz > GROUND_SEGMENTS) {
      const e = 0.045;
      const dx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e);
      const dz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
      return new THREE.Vector3(-dx, 1, -dz).normalize();
    }
    const ix = Math.min(GROUND_SEGMENTS - 1, Math.floor(gx));
    const iz = Math.min(GROUND_SEGMENTS - 1, Math.floor(gz));
    const u = gx - ix;
    const v = gz - iz;
    const index = iz * (GROUND_SEGMENTS + 1) + ix;
    const h00 = groundGrid[index];
    const h10 = groundGrid[index + 1];
    const h01 = groundGrid[index + GROUND_SEGMENTS + 1];
    const h11 = groundGrid[index + GROUND_SEGMENTS + 2];
    let dx;
    let dz;
    if (u + v <= 1) {
      dx = (h10 - h00) / GROUND_STEP;
      dz = (h01 - h00) / GROUND_STEP;
    } else {
      dx = (h11 - h01) / GROUND_STEP;
      dz = (h11 - h10) / GROUND_STEP;
    }
    return new THREE.Vector3(-dx, 1, -dz).normalize();
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa8c9d5);
  scene.fog = new THREE.Fog(0xb8d0d5, 18, 58);

  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 150);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(72, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vPosition;
        void main() {
          vPosition = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPosition;
        void main() {
          vec3 d = normalize(vPosition);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 horizon = vec3(0.73, 0.84, 0.86);
          vec3 zenith = vec3(0.30, 0.55, 0.72);
          vec3 col = mix(horizon, zenith, smoothstep(0.48, 0.92, h));
          float sun = pow(max(dot(d, normalize(vec3(-0.45, 0.65, -0.35))), 0.0), 180.0);
          col += vec3(1.0, 0.78, 0.45) * sun * 0.65;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    })
  );
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xd9edf2, 0x596044, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4b5, 1.25);
  sun.position.set(-8, 14, -7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 35;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  function makeGroundTexture() {
    const rng = randomGenerator(7123);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7f8057';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = Math.floor(70 + rng() * 75);
      ctx.fillStyle = `rgb(${v + 12},${v + 15},${Math.floor(v * 0.65)})`;
      const x = rng() * 256;
      const y = rng() * 256;
      ctx.fillRect(x, y, 1 + rng() * 3, 1 + rng() * 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(9, 9);
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  const groundGeometry = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, GROUND_SEGMENTS, GROUND_SEGMENTS);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundPositions = groundGeometry.attributes.position;
  const groundColors = [];
  for (let i = 0; i < groundPositions.count; i++) {
    const x = groundPositions.getX(i);
    const z = groundPositions.getZ(i);
    const y = groundHeight(x, z);
    groundPositions.setY(i, y);
    const n = 0.5 + 0.5 * Math.sin(x * 2.1 + z * 1.7) * Math.cos(z * 1.3);
    const c = new THREE.Color().setHSL(0.16 + n * 0.025, 0.20 + n * 0.08, 0.43 + n * 0.09);
    groundColors.push(c.r, c.g, c.b);
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3));
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeometry,
    new THREE.MeshStandardMaterial({
      map: makeGroundTexture(),
      vertexColors: true,
      roughness: 0.98,
      metalness: 0
    })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  // A radial grid gives the water enough vertices for travelling ripple rings.
  const waterRings = 28;
  const waterSegments = 96;
  const waterVertices = [[0, 0]];
  const waterIndices = [];
  for (let r = 1; r <= waterRings; r++) {
    const radius = WATER_RADIUS * r / waterRings;
    for (let s = 0; s < waterSegments; s++) {
      const a = s / waterSegments * TAU;
      waterVertices.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
  }
  for (let s = 0; s < waterSegments; s++) {
    waterIndices.push(0, 1 + (s + 1) % waterSegments, 1 + s);
  }
  for (let r = 1; r < waterRings; r++) {
    const inner = 1 + (r - 1) * waterSegments;
    const outer = 1 + r * waterSegments;
    for (let s = 0; s < waterSegments; s++) {
      const sn = (s + 1) % waterSegments;
      const a = inner + s;
      const b = inner + sn;
      const c = outer + s;
      const d = outer + sn;
      waterIndices.push(a, d, c, a, b, d);
    }
  }
  const waterGeometry = new THREE.BufferGeometry();
  const waterPositionArray = new Float32Array(waterVertices.length * 3);
  waterVertices.forEach((p, i) => {
    waterPositionArray[i * 3] = p[0];
    waterPositionArray[i * 3 + 1] = WATER_LEVEL;
    waterPositionArray[i * 3 + 2] = p[1];
  });
  waterGeometry.setAttribute('position', new THREE.BufferAttribute(waterPositionArray, 3).setUsage(THREE.DynamicDrawUsage));
  waterGeometry.setIndex(waterIndices);
  waterGeometry.computeVertexNormals();
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x3b8fa1,
    roughness: 0.16,
    metalness: 0.12,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.receiveShadow = true;
  scene.add(water);

  const underwater = new THREE.Mesh(
    new THREE.CircleGeometry(WATER_RADIUS * 0.98, 64),
    new THREE.MeshStandardMaterial({ color: 0x294f48, roughness: 0.9, side: THREE.DoubleSide })
  );
  underwater.rotation.x = -Math.PI / 2;
  underwater.position.y = WATER_LEVEL - 0.16;
  scene.add(underwater);

  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x77776a, roughness: 0.95 });
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const landscapeRng = randomGenerator(9981);
  for (let i = 0; i < 30; i++) {
    const a = landscapeRng() * TAU;
    const r = 2.35 + landscapeRng() * 0.65;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const rock = new THREE.Mesh(rockGeometry, rockMaterial);
    const size = 0.12 + landscapeRng() * 0.24;
    rock.scale.set(size * (0.8 + landscapeRng()), size * 0.55, size * (0.8 + landscapeRng()));
    rock.position.set(x, groundHeight(x, z) + size * 0.25, z);
    rock.rotation.set(landscapeRng(), landscapeRng() * TAU, landscapeRng());
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
  }
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x687447, roughness: 1 });
  const grassGeometry = new THREE.ConeGeometry(0.035, 0.42, 5);
  for (let i = 0; i < 150; i++) {
    const x = (landscapeRng() - 0.5) * 25;
    const z = (landscapeRng() - 0.5) * 25;
    if (Math.hypot(x, z) < 2.7) continue;
    const tuft = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const blade = new THREE.Mesh(grassGeometry, grassMaterial);
      blade.scale.set(0.7 + landscapeRng() * 0.8, 0.6 + landscapeRng() * 0.8, 0.7);
      blade.position.set((landscapeRng() - 0.5) * 0.18, 0.18, (landscapeRng() - 0.5) * 0.18);
      blade.rotation.z = (landscapeRng() - 0.5) * 0.5;
      tuft.add(blade);
    }
    tuft.position.set(x, groundHeight(x, z), z);
    scene.add(tuft);
  }

  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x5b4934, roughness: 1 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x496443, roughness: 1 });
  const treePositions = [[-10, -7], [10, -8], [-11, 8], [11, 9], [0, -12]];
  treePositions.forEach((p, i) => {
    const [x, z] = p;
    const h = 2.8 + (i % 3) * 0.45;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, h, 8), trunkMaterial);
    trunk.position.set(x, groundHeight(x, z) + h / 2, z);
    trunk.castShadow = true;
    scene.add(trunk);
    for (let j = 0; j < 5; j++) {
      const a = j / 5 * TAU;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), leafMaterial);
      crown.scale.set(1.25, 0.32, 0.85);
      crown.position.set(x + Math.cos(a) * 0.85, groundHeight(x, z) + h + 0.1, z + Math.sin(a) * 0.85);
      crown.castShadow = true;
      scene.add(crown);
    }
  });

  function makeCoatTexture(seed, base, patch, count, patchSize) {
    const rng = randomGenerator(seed);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < count; i++) {
      const cx = rng() * 512;
      const cy = rng() * 512;
      const radius = patchSize * (0.65 + rng() * 0.7);
      const sides = 5 + Math.floor(rng() * 4);
      ctx.beginPath();
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU + rng() * 0.18;
        const r = radius * (0.65 + rng() * 0.55);
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r * (0.75 + rng() * 0.45);
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = patch;
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 220, 166, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1.6, 1.6);
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  const motherCoat = makeCoatTexture(4201, '#d9b678', '#76503a', 42, 35);
  const calfCoat = makeCoatTexture(8117, '#e5c58e', '#9a6847', 30, 22);

  const jointGeometry = new THREE.SphereGeometry(1, 12, 8);
  const hoofGeometry = new THREE.BoxGeometry(1, 1, 1);
  const hoofBottomCorners = [
    new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, -0.5, -0.5),
    new THREE.Vector3(-0.5, -0.5, 0.5), new THREE.Vector3(0.5, -0.5, 0.5)
  ];

  function shadowMesh(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function ellipsoid(scale, material, segments = 24) {
    const mesh = shadowMesh(new THREE.Mesh(new THREE.SphereGeometry(1, segments, 16), material));
    mesh.scale.set(scale[0], scale[1], scale[2]);
    return mesh;
  }

  function segmentMesh(material, radiusStart, radiusEnd) {
    // Cylinder height is one; its y axis is aligned to each animated segment.
    const mesh = shadowMesh(new THREE.Mesh(new THREE.CylinderGeometry(radiusEnd, radiusStart, 1, 12), material));
    return mesh;
  }

  function setSegment(mesh, a, b) {
    const direction = b.clone().sub(a);
    const length = Math.max(direction.length(), 0.0001);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.normalize());
    mesh.scale.set(1, length, 1);
  }

  function jointMesh(material, radius) {
    const mesh = shadowMesh(new THREE.Mesh(jointGeometry, material));
    mesh.scale.setScalar(radius);
    return mesh;
  }

  function fixedCylinder(radiusTop, radiusBottom, height, material) {
    return shadowMesh(new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 10), material));
  }

  function makeAnimal(spec, coatTexture) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    scene.add(root);

    const coat = new THREE.MeshStandardMaterial({ map: coatTexture, roughness: 0.86, metalness: 0 });
    const darkCoat = new THREE.MeshStandardMaterial({ color: spec.darkCoat, roughness: 0.9 });
    const muzzleMaterial = new THREE.MeshStandardMaterial({ color: spec.muzzle, roughness: 0.82 });
    const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x151713, roughness: 0.25 });
    const eyeGlintMaterial = new THREE.MeshStandardMaterial({ color: 0xf4f1d8, roughness: 0.2 });
    const hoofMaterial = new THREE.MeshStandardMaterial({ color: 0x3c352b, roughness: 0.72 });

    const torso = ellipsoid([spec.bodyW * 0.5, spec.bodyH * 0.5, spec.bodyL * 0.5], coat);
    torso.position.set(0, spec.bodyY, 0);
    body.add(torso);
    const shoulder = ellipsoid([spec.bodyW * 0.47, spec.bodyH * 0.47, spec.bodyL * 0.23], coat);
    shoulder.position.set(0, spec.bodyY + 0.05, spec.bodyL * 0.30);
    body.add(shoulder);
    const rump = ellipsoid([spec.bodyW * 0.46, spec.bodyH * 0.45, spec.bodyL * 0.22], coat);
    rump.position.set(0, spec.bodyY + 0.02, -spec.bodyL * 0.31);
    body.add(rump);
    const belly = ellipsoid([spec.bodyW * 0.40, spec.bodyH * 0.28, spec.bodyL * 0.38], darkCoat);
    belly.position.set(0, spec.bodyY - spec.bodyH * 0.30, 0);
    body.add(belly);

    const neckLengths = [spec.neckLength * 0.42, spec.neckLength * 0.33, spec.neckLength * 0.25];
    const neckMeshes = neckLengths.map((length, i) => segmentMesh(coat, spec.neckRadius * (1 - i * 0.12), spec.neckRadius * (0.88 - i * 0.12)));
    neckMeshes.forEach(mesh => body.add(mesh));
    const neckJoints = [jointMesh(coat, spec.neckRadius * 0.92), jointMesh(coat, spec.neckRadius * 0.78), jointMesh(coat, spec.neckRadius * 0.62)];
    neckJoints.forEach(mesh => body.add(mesh));

    const head = new THREE.Group();
    body.add(head);
    const hs = spec.headScale;
    const skull = ellipsoid([0.30 * hs, 0.34 * hs, 0.52 * hs], coat);
    skull.position.set(0, 0, 0.25 * hs);
    head.add(skull);
    const muzzle = ellipsoid([0.25 * hs, 0.20 * hs, 0.43 * hs], muzzleMaterial);
    muzzle.position.set(0, -0.12 * hs, 0.72 * hs);
    head.add(muzzle);
    const nose = ellipsoid([0.22 * hs, 0.12 * hs, 0.20 * hs], darkCoat);
    nose.position.set(0, -0.16 * hs, 1.02 * hs);
    head.add(nose);
    for (const side of [-1, 1]) {
      const eye = ellipsoid([0.065 * hs, 0.075 * hs, 0.065 * hs], eyeMaterial, 16);
      eye.position.set(side * 0.275 * hs, 0.11 * hs, 0.39 * hs);
      head.add(eye);
      const glint = ellipsoid([0.018 * hs, 0.022 * hs, 0.018 * hs], eyeGlintMaterial, 12);
      glint.position.set(side * 0.30 * hs, 0.14 * hs, 0.43 * hs);
      head.add(glint);
      const ear = ellipsoid([0.12 * hs, 0.23 * hs, 0.075 * hs], coat, 16);
      ear.position.set(side * 0.36 * hs, 0.22 * hs, 0.08 * hs);
      ear.rotation.z = side * 0.65;
      head.add(ear);
      const ossicone = fixedCylinder(0.045 * hs, 0.065 * hs, 0.43 * hs, darkCoat);
      ossicone.position.set(side * 0.15 * hs, 0.48 * hs, 0.10 * hs);
      head.add(ossicone);
      const knob = ellipsoid([0.085 * hs, 0.10 * hs, 0.085 * hs], darkCoat, 16);
      knob.position.set(side * 0.15 * hs, 0.72 * hs, 0.10 * hs);
      head.add(knob);
    }
    // The lower front of the muzzle is the actual drinking/drip anchor.
    const mouthLocal = new THREE.Vector3(0, -0.28 * hs, 1.20 * hs);

    const legDefinitions = [
      { side: -1, z: spec.bodyL * 0.32, bend: 1, offset: spec.legOffsets[0] },
      { side: 1, z: spec.bodyL * 0.32, bend: 1, offset: spec.legOffsets[1] },
      { side: -1, z: -spec.bodyL * 0.32, bend: -1, offset: spec.legOffsets[2] },
      { side: 1, z: -spec.bodyL * 0.32, bend: -1, offset: spec.legOffsets[3] }
    ];
    const legs = legDefinitions.map(def => {
      const upper = segmentMesh(coat, spec.legRadius * 1.25, spec.legRadius * 0.82);
      const lower = segmentMesh(coat, spec.legRadius * 0.82, spec.legRadius * 0.58);
      const hipJoint = jointMesh(coat, spec.legRadius * 1.25);
      const kneeJoint = jointMesh(coat, spec.legRadius * 0.88);
      const ankleJoint = jointMesh(darkCoat, spec.legRadius * 0.62);
      root.add(upper, lower, hipJoint, kneeJoint, ankleJoint);
      const hoof = shadowMesh(new THREE.Mesh(hoofGeometry, hoofMaterial));
      hoof.scale.set(spec.hoofW, spec.hoofH, spec.hoofL);
      scene.add(hoof);
      return {
        ...def,
        hipBody: new THREE.Vector3(def.side * spec.bodyW * 0.39, spec.bodyY - 0.12, def.z),
        upper, lower, hipJoint, kneeJoint, ankleJoint, hoof
      };
    });

    const tailMeshes = [0, 1, 2].map(() => segmentMesh(darkCoat, 0.055 * hs, 0.035 * hs));
    tailMeshes.forEach(mesh => body.add(mesh));
    const tailTuft = ellipsoid([0.12 * hs, 0.20 * hs, 0.12 * hs], darkCoat, 16);
    body.add(tailTuft);

    return {
      spec, root, body, coat, darkCoat, neckMeshes, neckJoints, neckLengths,
      head, mouthLocal, legs, tailMeshes, tailTuft,
      mouthWorld: new THREE.Vector3()
    };
  }

  const motherSpec = {
    bodyY: 2.55, bodyW: 1.25, bodyH: 1.25, bodyL: 2.90,
    legUpper: 1.50, legLower: 1.50, legRadius: 0.115,
    neckLength: 3.25, neckRadius: 0.27, headScale: 1.0,
    footSpread: 0.49, stepHeight: 0.30, stride: 1.25, duty: 0.55,
    legOffsets: [0, 0.5, 0.25, 0.75],
    hoofW: 0.34, hoofH: 0.16, hoofL: 0.46,
    darkCoat: 0x604632, muzzle: 0x8a6850
  };
  const calfSpec = {
    bodyY: 1.55, bodyW: 0.78, bodyH: 0.86, bodyL: 1.62,
    legUpper: 1.05, legLower: 1.05, legRadius: 0.075,
    neckLength: 1.25, neckRadius: 0.16, headScale: 0.72,
    footSpread: 0.31, stepHeight: 0.22, stride: 1.0, duty: 0.55,
    legOffsets: [0, 0.5, 0.5, 0],
    hoofW: 0.25, hoofH: 0.13, hoofL: 0.34,
    darkCoat: 0x76523b, muzzle: 0x9a7358
  };
  const mother = makeAnimal(motherSpec, motherCoat);
  const calf = makeAnimal(calfSpec, calfCoat);

  // A smooth analytic loop avoids cusps at the drinking approach. The radial
  // indentation brings the route close enough to drink without entering water.
  const drinkAngle = Math.atan2(1.8, 3.0);
  const pathTheta0 = Math.PI / 2;
  const angleDifference = (a, b) => mod(a - b + Math.PI, TAU) - Math.PI;
  class WaterholePath extends THREE.Curve {
    getPoint(u, target = new THREE.Vector3()) {
      const theta = pathTheta0 - TAU * u;
      const d = angleDifference(theta, drinkAngle);
      const indentation = 1 - 0.36 * Math.exp(-0.5 * (d / 0.38) * (d / 0.38));
      return target.set(
        5.5 * Math.cos(theta) * indentation,
        0,
        5.0 * Math.sin(theta) * indentation
      );
    }
  }
  const path = new WaterholePath();
  path.arcLengthDivisions = 1000;
  const pathLength = path.getLength();
  const uDrink = mod((pathTheta0 - drinkAngle) / TAU, 1);
  const walkingSpeed = pathLength / (LOOP - 2.5);
  const distanceToDrink = walkingSpeed * 4.5;
  const uStart = mod(uDrink - distanceToDrink / pathLength, 1);

  function motherProgress(t) {
    t = mod(t, LOOP);
    if (t < 4.5) return uStart + distanceToDrink / pathLength * (t / 4.5);
    if (t < 7) return uDrink;
    return uDrink + (pathLength - distanceToDrink) / pathLength * ((t - 7) / 13);
  }

  function pathState(u) {
    u = mod(u, 1);
    const p = path.getPointAt(u);
    const tangent = path.getTangentAt(u).normalize();
    p.y = groundSurfaceHeight(p.x, p.z);
    return { pos: p, yaw: Math.atan2(tangent.x, tangent.z), tangent };
  }

  function motherState(t) {
    return pathState(motherProgress(t));
  }

  function motherDrink(t) {
    t = mod(t, LOOP);
    if (t < 4.6) return 0;
    if (t < 5.2) return smooth((t - 4.6) / 0.6);
    if (t < 6.3) return 1;
    if (t < 7.1) return 1 - smooth((t - 6.3) / 0.8);
    return 0;
  }

  function calfDrink(t) {
    // The calf follows and watches; only the mother needs to lower her neck.
    return 0;
  }

  function calfStumble(t) {
    return bump(t, 13.35, 0.72);
  }

  function calfState(t) {
    const desired = pathState(motherProgress(mod(t - 4, LOOP)));
    const stumble = calfStumble(t);
    const side = new THREE.Vector3(-desired.tangent.z, 0, desired.tangent.x).normalize();
    desired.pos.addScaledVector(side, stumble * 0.28);
    const m = motherState(t);
    const away = desired.pos.clone().sub(m.pos);
    away.y = 0;
    let distance = away.length();
    if (distance < 4.5) {
      if (distance < 0.001) away.set(1, 0, 0);
      else away.normalize();
      desired.pos.addScaledVector(away, 4.5 - distance);
    }
    desired.pos.y = groundSurfaceHeight(desired.pos.x, desired.pos.z);
    return desired;
  }

  function animalState(animal, t) {
    return animal === mother ? motherState(t) : calfState(t);
  }

  function worldToRootLocal(point, state) {
    const dx = point.x - state.pos.x;
    const dz = point.z - state.pos.z;
    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    return new THREE.Vector3(c * dx - s * dz, point.y - state.pos.y, s * dx + c * dz);
  }

  function rootToWorldLocal(point, state) {
    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    return new THREE.Vector3(
      state.pos.x + c * point.x + s * point.z,
      state.pos.y + point.y,
      state.pos.z - s * point.x + c * point.z
    );
  }

  function waterTouchForState(state) {
    const r = Math.max(Math.hypot(state.pos.x, state.pos.z), 0.001);
    const d = 1.55 / r;
    return new THREE.Vector3(state.pos.x * d, WATER_LEVEL, state.pos.z * d);
  }

  function anchorForLeg(animal, leg, time) {
    const state = animalState(animal, time);
    const offset = new THREE.Vector3(leg.side * animal.spec.footSpread, 0, leg.z);
    offset.applyAxisAngle(Y_AXIS, state.yaw);
    const point = state.pos.clone().add(offset);
    point.y = groundSurfaceHeight(point.x, point.z);
    return { point, yaw: state.yaw };
  }

  function footForLeg(animal, leg, t) {
    const spec = animal.spec;
    const phase = mod(t / spec.stride + leg.offset, 1);
    const landingTime = t - phase * spec.stride;
    const a = anchorForLeg(animal, leg, landingTime);
    if (phase <= spec.duty) {
      return { point: a.point, lift: 0, yaw: a.yaw };
    }
    const b = anchorForLeg(animal, leg, landingTime + spec.stride);
    const u = (phase - spec.duty) / (1 - spec.duty);
    const point = a.point.clone().lerp(b.point, u);
    point.y = groundSurfaceHeight(point.x, point.z);
    let lift = Math.sin(Math.PI * u) * spec.stepHeight;
    let yaw = a.yaw + shortestAngle(a.yaw, b.yaw) * u;
    if (animal === calf) {
      // The right foreleg has a deliberate, recoverable stumble step.
      const stumbleStep = t >= 13.12 && t <= 13.50
        ? Math.sin(Math.PI * (t - 13.12) / 0.38) : 0;
      if (leg === calf.legs[1] && stumbleStep > 0) {
        const state = calfState(t);
        const side = new THREE.Vector3(-state.tangent.z, 0, state.tangent.x).normalize();
        point.addScaledVector(side, stumbleStep * 0.18);
        point.y = groundSurfaceHeight(point.x, point.z);
        lift += stumbleStep * 0.28;
      }
    }
    return { point, lift, yaw };
  }

  function normalNeckPoints(animal) {
    const spec = animal.spec;
    const base = new THREE.Vector3(0, spec.bodyY + 0.35, spec.bodyL * 0.42);
    const directions = [
      new THREE.Vector3(0, 0.95, 0.31).normalize(),
      new THREE.Vector3(0, 0.90, 0.44).normalize(),
      new THREE.Vector3(0, 0.82, 0.57).normalize()
    ];
    const points = [base];
    for (let i = 0; i < 3; i++) {
      points.push(points[i].clone().addScaledVector(directions[i], animal.neckLengths[i]));
    }
    return points;
  }

  function solveNeck(animal, base, target, initial) {
    const lengths = animal.neckLengths;
    const total = lengths.reduce((a, b) => a + b, 0);
    const points = initial.map(p => p.clone());
    const desired = target.clone();
    const reach = desired.clone().sub(base);
    if (reach.length() > total * 0.985) {
      desired.copy(base).addScaledVector(reach.normalize(), total * 0.985);
    }
    for (let iteration = 0; iteration < 16; iteration++) {
      points[3].copy(desired);
      for (let i = 2; i >= 0; i--) {
        const direction = points[i].clone().sub(points[i + 1]);
        if (direction.lengthSq() < 0.000001) direction.set(0, 1, 0);
        points[i].copy(points[i + 1]).addScaledVector(direction.normalize(), lengths[i]);
      }
      points[0].copy(base);
      for (let i = 1; i <= 3; i++) {
        const direction = points[i].clone().sub(points[i - 1]);
        if (direction.lengthSq() < 0.000001) direction.set(0, 1, 0);
        points[i].copy(points[i - 1]).addScaledVector(direction.normalize(), lengths[i - 1]);
      }
    }
    return points;
  }

  function solveLeg(hip, ankle, upperLength, lowerLength, bendSign) {
    const delta = ankle.clone().sub(hip);
    let distance = delta.length();
    distance = clamp(distance, 0.05, upperLength + lowerLength - 0.001);
    const direction = delta.normalize();
    const a = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
    const h = Math.sqrt(Math.max(0, upperLength * upperLength - a * a));
    const forward = new THREE.Vector3(0, 0, bendSign);
    const perpendicular = forward.clone().addScaledVector(direction, -forward.dot(direction));
    if (perpendicular.lengthSq() < 0.00001) perpendicular.set(1, 0, 0);
    perpendicular.normalize();
    if (perpendicular.y < 0) perpendicular.negate();
    const knee = hip.clone().addScaledVector(direction, a).addScaledVector(perpendicular, h);
    return { knee, ankle: hip.clone().addScaledVector(direction, distance) };
  }

  function poseAnimal(animal, t) {
    const spec = animal.spec;
    const state = animalState(animal, t);
    const drink = animal === mother ? motherDrink(t) : calfDrink(t);
    const stumble = animal === calf ? calfStumble(t) : 0;
    const drop = (animal === mother ? 0.32 : 0.22) * drink;
    const roll = animal === calf ? stumble * 0.20 : 0;
    const pitch = animal === calf ? -stumble * 0.075 : 0;

    animal.root.position.copy(state.pos);
    animal.root.rotation.set(0, state.yaw, 0);
    animal.body.position.set(0, -drop, 0);
    animal.body.rotation.set(pitch, 0, roll);

    const base = new THREE.Vector3(0, spec.bodyY + 0.35, spec.bodyL * 0.42);
    const normalPoints = normalNeckPoints(animal);
    const normalEnd = normalPoints[3];
    const normalHeadDirection = new THREE.Vector3(0, -0.12, 1).normalize();
    const mouthAnchorDirection = animal.mouthLocal.clone().normalize();
    const headReach = animal.mouthLocal.length();
    const touch = waterTouchForState(state);
    const waterMouthRoot = worldToRootLocal(touch, state);
    const bodyInverse = animal.body.quaternion.clone().invert();
    const waterMouthBody = waterMouthRoot.sub(animal.body.position).applyQuaternion(bodyInverse);
    const waterDirection = waterMouthBody.clone().sub(base).normalize();
    const waterEnd = waterMouthBody.clone().addScaledVector(waterDirection, -headReach);
    const endTarget = normalEnd.clone().lerp(waterEnd, drink);
    const neckReach = endTarget.clone().sub(base);
    const neckTotal = animal.neckLengths.reduce((sum, length) => sum + length, 0);
    if (neckReach.length() > neckTotal * 0.985) {
      endTarget.copy(base).addScaledVector(neckReach.normalize(), neckTotal * 0.985);
    }
    const normalMouth = normalEnd.clone().addScaledVector(normalHeadDirection, headReach);
    const mouthTarget = normalMouth.lerp(waterMouthBody, drink);
    const headDirection = mouthTarget.clone().sub(endTarget).normalize();
    mouthTarget.copy(endTarget).addScaledVector(headDirection, headReach);
    const neckPoints = solveNeck(animal, base, endTarget, normalPoints);
    for (let i = 0; i < 3; i++) setSegment(animal.neckMeshes[i], neckPoints[i], neckPoints[i + 1]);
    animal.neckJoints[0].position.copy(neckPoints[1]);
    animal.neckJoints[1].position.copy(neckPoints[2]);
    animal.neckJoints[2].position.copy(neckPoints[3]);
    animal.head.position.copy(neckPoints[3]);
    const actualHeadDirection = mouthTarget.clone().sub(neckPoints[3]).normalize();
    animal.head.quaternion.setFromUnitVectors(
      mouthAnchorDirection,
      actualHeadDirection.lengthSq() > 0.001 ? actualHeadDirection : headDirection
    );

    const tailBase = new THREE.Vector3(0, spec.bodyY + 0.05, -spec.bodyL * 0.48);
    const sway = Math.sin(TAU * t / LOOP * 2 + (animal === calf ? 1.7 : 0)) * 0.16;
    const tailPoints = [
      tailBase,
      tailBase.clone().add(new THREE.Vector3(sway * 0.25, -0.42, -0.18)),
      tailBase.clone().add(new THREE.Vector3(sway * 0.65, -0.85, -0.28)),
      tailBase.clone().add(new THREE.Vector3(sway, -1.18, -0.30))
    ];
    for (let i = 0; i < 3; i++) setSegment(animal.tailMeshes[i], tailPoints[i], tailPoints[i + 1]);
    animal.tailTuft.position.copy(tailPoints[3]);

    for (const leg of animal.legs) {
      const hip = leg.hipBody.clone().applyQuaternion(animal.body.quaternion).add(animal.body.position);
      const foot = footForLeg(animal, leg, t);
      const normal = groundNormal(foot.point.x, foot.point.z);
      const ankleWorld = foot.point.clone().addScaledVector(normal, 0.14 + foot.lift);
      const ankle = worldToRootLocal(ankleWorld, state);
      const solved = solveLeg(hip, ankle, spec.legUpper, spec.legLower, leg.bend);
      setSegment(leg.upper, hip, solved.knee);
      setSegment(leg.lower, solved.knee, solved.ankle);
      leg.hipJoint.position.copy(hip);
      leg.kneeJoint.position.copy(solved.knee);
      leg.ankleJoint.position.copy(solved.ankle);
      leg.hoof.position.copy(foot.point).addScaledVector(normal, spec.hoofH * 0.5 + foot.lift);
      const yawQ = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, foot.yaw);
      const tiltQ = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, normal);
      leg.hoof.quaternion.copy(tiltQ).multiply(yawQ);
      // A box can straddle two ground triangles. Raise only enough to keep all
      // four bottom corners above the rendered surface; its stance anchor stays
      // fixed in the horizontal plane.
      leg.hoof.updateMatrixWorld(true);
      let hoofRaise = 0;
      for (const corner of hoofBottomCorners) {
        const worldCorner = leg.hoof.localToWorld(corner.clone());
        hoofRaise = Math.max(hoofRaise, groundSurfaceHeight(worldCorner.x, worldCorner.z) - worldCorner.y);
      }
      if (hoofRaise > -0.001) leg.hoof.position.y += hoofRaise + 0.001;
    }
    animal.root.updateMatrixWorld(true);
    animal.mouthWorld.copy(animal.head.localToWorld(animal.mouthLocal.clone()));
  }

  const rippleEvents = [5.25, 5.65, 6.05].map((birth, i) => {
    const state = motherState(birth);
    const touch = waterTouchForState(state);
    return { birth, x: touch.x + (i - 1) * 0.08, z: touch.z, amplitude: 0.10 };
  });

  function updateWater(t) {
    const positions = waterGeometry.attributes.position;
    for (let i = 0; i < waterVertices.length; i++) {
      const [x, z] = waterVertices[i];
      const ambientPhase = TAU * t / LOOP;
      let y = WATER_LEVEL + 0.018 * Math.sin(x * 3.2 + ambientPhase * 2) + 0.012 * Math.cos(z * 4.1 - ambientPhase);
      for (const ripple of rippleEvents) {
        const age = t - ripple.birth;
        if (age < 0 || age > 2.6) continue;
        const distance = Math.hypot(x - ripple.x, z - ripple.z);
        const front = age * 1.35;
        const envelope = Math.exp(-Math.abs(distance - front) * 2.6) * Math.exp(-age * 0.65) * (1 - age / 2.6);
        y += ripple.amplitude * envelope * Math.sin((distance - front) * 13);
        y -= 0.035 * Math.exp(-distance * 3.5) * Math.exp(-age * 1.4);
      }
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
    waterGeometry.computeVertexNormals();
  }

  const dripMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x8bd5e2, roughness: 0.08, metalness: 0.05,
    transparent: true, opacity: 0.78, clearcoat: 1
  });
  const dripGeometry = new THREE.SphereGeometry(1, 10, 8);
  const drips = [];
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(dripGeometry, dripMaterial);
    mesh.visible = false;
    scene.add(mesh);
    drips.push({ mesh, active: false, birth: 0, start: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 0.04 });
  }
  // Precompute each drop from its birth pose. This makes the animation independent
  // of frame rate and gives every loop exactly the same mouth positions and velocities.
  const dripEvents = [6.35, 6.55, 6.75, 6.95].map((birth, eventIndex) => {
    poseAnimal(mother, birth);
    const rng = randomGenerator(6712 + eventIndex);
    const droplets = [];
    const mouthDirection = mother.mouthLocal.clone().normalize()
      .applyQuaternion(mother.head.getWorldQuaternion(new THREE.Quaternion()));
    for (let j = 0; j < 3; j++) {
      droplets.push({
        start: mother.mouthWorld.clone().addScaledVector(mouthDirection, 0.065),
        velocity: new THREE.Vector3(
          (rng() - 0.5) * 0.42,
          0.12 + rng() * 0.22,
          (rng() - 0.5) * 0.42
        ),
        size: 0.032 + rng() * 0.025
      });
    }
    return { birth, droplets };
  });

  function updateDrips(t) {
    let dripIndex = 0;
    for (const event of dripEvents) {
      for (const d of event.droplets) {
        const mesh = drips[dripIndex++].mesh;
        const age = t - event.birth;
        if (age < 0 || age > 1.25) {
          mesh.visible = false;
          continue;
        }
        mesh.position.copy(d.start).addScaledVector(d.velocity, age);
        mesh.position.y -= 2.4 * age * age;
        if (mesh.position.y < WATER_LEVEL - 0.03) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        mesh.scale.setScalar(d.size * (1 - age * 0.25));
      }
    }
    for (; dripIndex < drips.length; dripIndex++) drips[dripIndex].mesh.visible = false;
  }

  let orbitTheta = 0.72;
  let orbitPhi = 1.08;
  let orbitRadius = 15.5;
  const orbitTarget = new THREE.Vector3(0, 2.0, 0);
  function updateCamera() {
    const sinPhi = Math.sin(orbitPhi);
    camera.position.set(
      orbitTarget.x + orbitRadius * sinPhi * Math.sin(orbitTheta),
      orbitTarget.y + orbitRadius * Math.cos(orbitPhi),
      orbitTarget.z + orbitRadius * sinPhi * Math.cos(orbitTheta)
    );
    camera.lookAt(orbitTarget);
  }
  updateCamera();

  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  renderer.domElement.addEventListener('pointerdown', event => {
    dragging = true;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', event => {
    if (!dragging) return;
    orbitTheta -= (event.clientX - lastPointerX) * 0.006;
    orbitPhi = clamp(orbitPhi - (event.clientY - lastPointerY) * 0.005, 0.18, 1.48);
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    updateCamera();
  });
  const endDrag = () => { dragging = false; };
  renderer.domElement.addEventListener('pointerup', endDrag);
  renderer.domElement.addEventListener('pointercancel', endDrag);
  renderer.domElement.addEventListener('wheel', event => {
    event.preventDefault();
    orbitRadius = clamp(orbitRadius * Math.exp(event.deltaY * 0.001), 7, 28);
    updateCamera();
  }, { passive: false });

  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  function updateScene(t) {
    poseAnimal(mother, t);
    poseAnimal(calf, t);
    scene.updateMatrixWorld(true);
    updateDrips(t);
    updateWater(t);
  }

  updateScene(0);
  const startTime = performance.now();
  function frame(now) {
    const t = mod((now - startTime) / 1000, LOOP);
    updateScene(t);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
