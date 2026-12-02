(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];

  function mulberry32(seed) {
    return function () {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const random = mulberry32(0x67a2f1);
  const canvas = $('#scene');
  const errorPanel = $('#webgl-error');

  if (!window.THREE) {
    errorPanel.hidden = false;
    errorPanel.querySelector('h2').textContent = 'Three.js could not be loaded';
    errorPanel.querySelector('p').textContent = 'Keep three.min.js beside index.html, then reopen the file.';
    $('#loader').classList.add('done');
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch (error) {
    errorPanel.hidden = false;
    $('#loader').classList.add('done');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc5c3a7, 0.0115);

  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.08, 400);
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // ---------- Procedural surface maps ----------

  function makeCoatMaps({ size, columns, rows, seed }) {
    const rng = mulberry32(seed);
    const colorCanvas = document.createElement('canvas');
    const bumpCanvas = document.createElement('canvas');
    colorCanvas.width = colorCanvas.height = size;
    bumpCanvas.width = bumpCanvas.height = size;
    const colorContext = colorCanvas.getContext('2d');
    const bumpContext = bumpCanvas.getContext('2d');
    const colorImage = colorContext.createImageData(size, size);
    const bumpImage = bumpContext.createImageData(size, size);
    const cw = size / columns;
    const ch = size / rows;
    const points = [];

    for (let y = 0; y < rows; y++) {
      points[y] = [];
      for (let x = 0; x < columns; x++) {
        points[y][x] = {
          x: (x + 0.16 + rng() * 0.68) * cw,
          y: (y + 0.16 + rng() * 0.68) * ch,
          tone: 0.82 + rng() * 0.34,
          warmth: rng()
        };
      }
    }

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const warpX = px + Math.sin(py * 0.021) * 4.2 + Math.sin(py * 0.006 + 1.4) * 5.5;
        const warpY = py + Math.sin(px * 0.018 + 0.7) * 3.5;
        const cx = Math.floor(warpX / cw);
        const cy = Math.floor(warpY / ch);
        let first = Infinity;
        let second = Infinity;
        let nearest = points[0][0];

        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const gx = (cx + ox + columns) % columns;
            const gy = clamp(cy + oy, 0, rows - 1);
            const p = points[gy][gx];
            let dx = Math.abs(warpX - p.x);
            let dy = Math.abs(warpY - p.y);
            if (dx > size * 0.5) dx = size - dx;
            const d = dx * dx + dy * dy;
            if (d < first) {
              second = first;
              first = d;
              nearest = p;
            } else if (d < second) {
              second = d;
            }
          }
        }

        const edge = Math.sqrt(second) - Math.sqrt(first);
        const raggedEdge = 9.5 + Math.sin(px * 0.043 + py * 0.019) * 2.3 + Math.sin(py * 0.071) * 1.3;
        const blend = clamp((edge - raggedEdge) / 2.2 + 0.5, 0, 1);
        const grain = (Math.sin(px * 12.91 + py * 73.17) * 43758.5453 % 1 + 1) % 1;
        const fiber = Math.sin(px * 0.63 + Math.sin(py * 0.037) * 2.2) * 1.4;
        const noise = (grain - 0.5) * 7 + fiber;
        const lightPatch = 0.93 + nearest.warmth * 0.1;
        const patch = [
          (132 + 17 * nearest.warmth) * nearest.tone,
          (74 + 10 * nearest.warmth) * nearest.tone,
          (38 + 6 * nearest.warmth) * nearest.tone
        ];
        const cream = [205 * lightPatch, 181 * lightPatch, 137 * lightPatch];
        const edgeTint = clamp(edge / Math.max(1, cw * 0.35), 0, 1);
        const index = (py * size + px) * 4;

        for (let c = 0; c < 3; c++) {
          const patchColor = patch[c] * (0.9 + edgeTint * 0.13);
          colorImage.data[index + c] = clamp(lerp(cream[c], patchColor, blend) + noise, 0, 255);
        }
        colorImage.data[index + 3] = 255;
        const bump = 126 + blend * 15 - (1 - blend) * 5 + noise * 0.7;
        bumpImage.data[index] = bumpImage.data[index + 1] = bumpImage.data[index + 2] = clamp(bump, 0, 255);
        bumpImage.data[index + 3] = 255;
      }
    }

    colorContext.putImageData(colorImage, 0, 0);
    bumpContext.putImageData(bumpImage, 0, 0);
    const map = new THREE.CanvasTexture(colorCanvas);
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = bumpMap.anisotropy = Math.min(8, maxAnisotropy);
    map.wrapS = map.wrapT = bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    return { map, bumpMap };
  }

  const bodyCoat = makeCoatMaps({ size: 1024, columns: 8, rows: 7, seed: 9217 });
  const limbCoat = makeCoatMaps({ size: 512, columns: 4, rows: 6, seed: 4172 });
  const headCoat = makeCoatMaps({ size: 512, columns: 5, rows: 4, seed: 7331 });

  function coatMaterial(coat, bumpScale = 0.018) {
    return new THREE.MeshPhysicalMaterial({
      map: coat.map,
      bumpMap: coat.bumpMap,
      bumpScale,
      roughness: 0.9,
      metalness: 0,
      sheen: 0.42,
      sheenColor: new THREE.Color(0xd8bd8c),
      sheenRoughness: 0.92
    });
  }

  const bodyMaterial = coatMaterial(bodyCoat, 0.022);
  const limbMaterial = coatMaterial(limbCoat, 0.016);
  const headMaterial = coatMaterial(headCoat, 0.014);
  const muzzleMaterial = new THREE.MeshStandardMaterial({ color: 0x514236, roughness: 0.94 });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x211b17, roughness: 0.86 });
  const hoofMaterial = new THREE.MeshStandardMaterial({ color: 0x29251f, roughness: 0.72 });
  const maneMaterial = new THREE.MeshStandardMaterial({ color: 0x30251b, roughness: 1 });

  // ---------- Small geometry helpers ----------

  const unitSphere = new THREE.SphereGeometry(1, 40, 28);
  const smallSphere = new THREE.SphereGeometry(1, 20, 14);

  function addMesh(geometry, material, parent, position, scale, cast = true, receive = true) {
    const object = new THREE.Mesh(geometry, material);
    if (position) object.position.set(position[0], position[1], position[2]);
    if (scale) object.scale.set(scale[0], scale[1], scale[2]);
    object.castShadow = cast;
    object.receiveShadow = receive;
    parent.add(object);
    return object;
  }

  function createTorsoGeometry() {
    const geometry = new THREE.SphereGeometry(1, 96, 64);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const chest = Math.exp(-Math.pow((z - 0.63) / 0.51, 2));
      const rump = Math.exp(-Math.pow((z + 0.74) / 0.5, 2));
      const waist = Math.exp(-Math.pow(z / 0.48, 2));
      const rx = 0.57 + chest * 0.135 + rump * 0.095 - waist * 0.052;
      const ry = 0.735 + chest * 0.12 + rump * 0.075 - waist * 0.043;
      let px = x * rx;
      let py = y * ry - waist * 0.075 + chest * Math.max(0, y) * 0.055;
      const pz = z * 1.17 + x * x * 0.055;
      if (py < -0.5) py -= Math.sin((z + 1) * Math.PI * 0.5) * 0.025;
      p.setXYZ(i, px, py, pz);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  function createNeckGeometry() {
    const rings = 44;
    const sides = 48;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const centerY = 1.48 * t;
      const centerZ = 0.42 * t + Math.sin(t * Math.PI) * 0.055;
      const rx = lerp(0.345, 0.17, Math.pow(t, 0.82));
      const rz = lerp(0.43, 0.215, Math.pow(t, 0.8));
      for (let j = 0; j <= sides; j++) {
        const u = j / sides;
        const angle = u * TAU;
        const x = Math.cos(angle) * rx;
        const z = centerZ + Math.sin(angle) * rz;
        const y = centerY + Math.cos(angle * 2) * 0.012 * (1 - t);
        positions.push(x, y, z);
        uvs.push(u * 1.15, t * 1.35);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j;
        const b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function createLegSegment(length, topRadius, bottomRadius, radial = 28, height = 14) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= height; i++) {
      const t = i / height;
      const profile = 1 + Math.sin(t * Math.PI) * 0.025;
      const radius = lerp(topRadius, bottomRadius, t) * profile;
      for (let j = 0; j <= radial; j++) {
        const u = j / radial;
        const a = u * TAU;
        positions.push(Math.cos(a) * radius, -length * t, Math.sin(a) * radius * 1.04);
        uvs.push(u, t * length * 0.8);
      }
    }
    for (let i = 0; i < height; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function createTailGeometry() {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.28, -0.1),
      new THREE.Vector3(0, -0.68, -0.28),
      new THREE.Vector3(0, -1.02, -0.48)
    ]);
    const rings = 28;
    const sides = 16;
    const frames = curve.computeFrenetFrames(rings, false);
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const center = curve.getPointAt(t);
      const radius = lerp(0.064, 0.028, t);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * TAU;
        const normal = frames.normals[Math.min(i, rings)].clone().multiplyScalar(Math.cos(a) * radius);
        const binormal = frames.binormals[Math.min(i, rings)].clone().multiplyScalar(Math.sin(a) * radius);
        const point = center.clone().add(normal).add(binormal);
        positions.push(point.x, point.y, point.z);
        uvs.push(j / sides, t * 2);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j;
        const b = a + sides + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  // ---------- Giraffe rig ----------

  const giraffe = new THREE.Group();
  giraffe.name = 'Giraffa camelopardalis';
  scene.add(giraffe);

  const bodyRig = new THREE.Group();
  bodyRig.position.y = 3.05;
  giraffe.add(bodyRig);

  const torso = addMesh(createTorsoGeometry(), bodyMaterial, bodyRig);
  torso.name = 'Torso';

  const neckBase = new THREE.Group();
  neckBase.position.set(0, 0.37, 0.77);
  bodyRig.add(neckBase);
  const neck = addMesh(createNeckGeometry(), bodyMaterial, neckBase);
  neck.name = 'Neck';

  // Short, dark dorsal mane, following the back of the neck.
  const maneGeometry = new THREE.ConeGeometry(0.062, 0.19, 5, 1);
  for (let i = 0; i < 34; i++) {
    const t = 0.035 + i / 33 * 0.91;
    const y = 1.48 * t;
    const z = 0.42 * t + Math.sin(t * Math.PI) * 0.055;
    const rz = lerp(0.43, 0.215, Math.pow(t, 0.8));
    const bristle = addMesh(maneGeometry, maneMaterial, neckBase, [0, y + 0.035, z - rz - 0.025]);
    const direction = new THREE.Vector3(0, 1.48, 0.42).normalize().multiplyScalar(0.74)
      .add(new THREE.Vector3(0, 0.08, -1).multiplyScalar(0.5)).normalize();
    bristle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    bristle.scale.setScalar(0.82 + random() * 0.34);
  }

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, 0.42);
  neckBase.add(headPivot);

  addMesh(unitSphere, headMaterial, headPivot, [0, 0.035, 0.17], [0.22, 0.255, 0.35]);
  addMesh(unitSphere, headMaterial, headPivot, [0, -0.035, 0.43], [0.167, 0.177, 0.34]);
  addMesh(unitSphere, muzzleMaterial, headPivot, [0, -0.115, 0.655], [0.196, 0.146, 0.238]);
  addMesh(unitSphere, headMaterial, headPivot, [0, -0.19, 0.46], [0.145, 0.095, 0.22]);

  const eyes = [];
  const ears = [];
  const eyeWhiteMaterial = new THREE.MeshStandardMaterial({ color: 0x17130f, roughness: 0.18, metalness: 0.05 });
  const irisMaterial = new THREE.MeshStandardMaterial({ color: 0x8a5b25, roughness: 0.2 });
  const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xfffcf0 });
  const innerEarMaterial = new THREE.MeshStandardMaterial({ color: 0x765443, roughness: 1 });

  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.188, 0.09, 0.34);
    headPivot.add(eye);
    addMesh(smallSphere, eyeWhiteMaterial, eye, [0, 0, 0], [0.061, 0.064, 0.061]);
    addMesh(smallSphere, irisMaterial, eye, [side * 0.051, 0.003, 0.014], [0.016, 0.038, 0.038]);
    addMesh(smallSphere, glintMaterial, eye, [side * 0.065, 0.022, 0.035], [0.009, 0.009, 0.009], false, false);
    const rim = addMesh(new THREE.TorusGeometry(0.064, 0.007, 6, 28), muzzleMaterial, eye);
    rim.rotation.y = Math.PI / 2;
    rim.scale.set(1, 1.06, 1);
    addMesh(smallSphere, headMaterial, eye, [side * 0.024, 0.052, -0.005], [0.037, 0.02, 0.07]);
    eyes.push(eye);

    const ear = new THREE.Group();
    ear.position.set(side * 0.18, 0.2, 0.005);
    ear.rotation.z = -side * 0.56;
    ear.rotation.x = -0.12;
    headPivot.add(ear);
    addMesh(unitSphere, headMaterial, ear, [0, 0.12, 0], [0.13, 0.25, 0.052]);
    addMesh(unitSphere, innerEarMaterial, ear, [0, 0.12, 0.044], [0.083, 0.177, 0.018]);
    ears.push(ear);

    const horn = new THREE.Group();
    horn.position.set(side * 0.102, 0.235, 0.055);
    horn.rotation.z = -side * 0.12;
    headPivot.add(horn);
    addMesh(new THREE.CylinderGeometry(0.031, 0.042, 0.25, 16), headMaterial, horn, [0, 0.12, 0]);
    addMesh(smallSphere, darkMaterial, horn, [0, 0.258, 0], [0.052, 0.06, 0.052]);

    addMesh(smallSphere, darkMaterial, headPivot, [side * 0.094, -0.073, 0.866], [0.034, 0.022, 0.014]);
    const mouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.187, -0.145, 0.52),
      new THREE.Vector3(side * 0.198, -0.157, 0.65),
      new THREE.Vector3(side * 0.173, -0.146, 0.78)
    ]);
    addMesh(new THREE.TubeGeometry(mouthCurve, 12, 0.0035, 5, false), darkMaterial, headPivot);
  }

  addMesh(smallSphere, maneMaterial, headPivot, [0, 0.278, 0.12], [0.08, 0.035, 0.09]);
  const beard = addMesh(new THREE.ConeGeometry(0.052, 0.16, 7), maneMaterial, headPivot, [0, -0.27, 0.43]);
  beard.rotation.x = Math.PI;

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.35, -1.07);
  bodyRig.add(tailPivot);
  addMesh(createTailGeometry(), limbMaterial, tailPivot);
  const tailTuft = addMesh(unitSphere, maneMaterial, tailPivot, [0, -1.06, -0.5], [0.115, 0.285, 0.105]);
  tailTuft.rotation.x = -0.25;
  for (let i = 0; i < 9; i++) {
    const strand = addMesh(new THREE.ConeGeometry(0.022, 0.32 + random() * 0.16, 5), maneMaterial,
      tailPivot, [(random() - 0.5) * 0.1, -1.12 - random() * 0.12, -0.5 + (random() - 0.5) * 0.07]);
    strand.rotation.x = Math.PI + (random() - 0.5) * 0.25;
  }

  const legs = [];
  const LEG = { upper: 1.27, lower: 1.30, cannon: 0.19, ankle: 0.29 };

  function createLeg(id, side, kind) {
    const front = kind === 'front';
    const hip = new THREE.Group();
    const base = new THREE.Vector3(side * (front ? 0.405 : 0.43), front ? 2.77 : 2.74, front ? 0.72 : -0.77);
    hip.position.copy(base);
    giraffe.add(hip);

    const upperTop = front ? 0.175 : 0.225;
    addMesh(createLegSegment(LEG.upper, upperTop, front ? 0.101 : 0.112), limbMaterial, hip);
    const knee = new THREE.Group();
    knee.position.y = -LEG.upper;
    hip.add(knee);
    addMesh(smallSphere, limbMaterial, knee, [0, 0, 0], [front ? 0.105 : 0.116, 0.112, front ? 0.108 : 0.119]);
    addMesh(createLegSegment(LEG.lower, front ? 0.096 : 0.108, 0.068), limbMaterial, knee);
    const ankle = new THREE.Group();
    ankle.position.y = -LEG.lower;
    knee.add(ankle);
    addMesh(smallSphere, limbMaterial, ankle, [0, 0, 0], [0.075, 0.079, 0.076]);
    addMesh(createLegSegment(LEG.cannon, 0.066, 0.054, 20, 6), limbMaterial, ankle);

    const hoof = new THREE.Group();
    hoof.position.y = -LEG.cannon;
    ankle.add(hoof);
    addMesh(unitSphere, hoofMaterial, hoof, [-0.044, 0, 0.041], [0.061, 0.083, 0.125]);
    addMesh(unitSphere, hoofMaterial, hoof, [0.044, 0, 0.041], [0.061, 0.083, 0.125]);
    addMesh(new THREE.BoxGeometry(0.014, 0.07, 0.11), darkMaterial, hoof, [0, -0.004, 0.072]);

    const offsets = { FL: 0.23, FR: 0.73, HL: 0, HR: 0.5 };
    const leg = { id, side, kind, hip, knee, ankle, hoof, base, offset: offsets[id], contact: true };
    legs.push(leg);
    return leg;
  }

  createLeg('FL', -1, 'front');
  createLeg('FR', 1, 'front');
  createLeg('HL', -1, 'hind');
  createLeg('HR', 1, 'hind');

  // ---------- Ground, atmosphere, and vegetation ----------

  const hemi = new THREE.HemisphereLight(0xd9e8ed, 0x8c7047, 1.65);
  scene.add(hemi);
  const sunDirection = new THREE.Vector3(0.42, 0.76, 0.48).normalize();
  const sun = new THREE.DirectionalLight(0xffebc4, 3.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 7;
  sun.shadow.camera.bottom = -5;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 65;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.018;
  scene.add(sun);
  scene.add(sun.target);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(175, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x356a88) },
        horizonColor: { value: new THREE.Color(0xddd6ba) },
        lowerColor: { value: new THREE.Color(0xaaa584) },
        sunDirection: { value: sunDirection }
      },
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 lowerColor;
        uniform vec3 sunDirection;
        varying vec3 vDirection;
        void main() {
          vec3 d = normalize(vDirection);
          float h = d.y;
          vec3 color = mix(horizonColor, topColor, smoothstep(-0.04, 0.17, h));
          color = mix(lowerColor, color, smoothstep(-0.18, 0.015, h));
          float sunAmount = max(dot(d, normalize(sunDirection)), 0.0);
          color += vec3(1.0, .69, .34) * pow(sunAmount, 22.0) * .18;
          color += vec3(1.0, .86, .59) * pow(sunAmount, 320.0) * .72;
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  );
  scene.add(sky);

  function radialTexture(inner, outer, size = 128) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture('rgba(255,246,213,1)', 'rgba(255,218,151,0)'),
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  }));
  sunSprite.position.copy(sunDirection).multiplyScalar(135);
  sunSprite.scale.set(19, 19, 1);
  scene.add(sunSprite);

  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = groundCanvas.height = 512;
  const groundContext = groundCanvas.getContext('2d');
  const groundImage = groundContext.createImageData(512, 512);
  const groundRandom = mulberry32(9821);
  for (let i = 0; i < groundImage.data.length; i += 4) {
    const n = (groundRandom() - 0.5) * 20;
    groundImage.data[i] = 151 + n;
    groundImage.data[i + 1] = 137 + n * 0.8;
    groundImage.data[i + 2] = 91 + n * 0.45;
    groundImage.data[i + 3] = 255;
  }
  groundContext.putImageData(groundImage, 0, 0);
  for (let i = 0; i < 1600; i++) {
    const shade = groundRandom() > 0.5 ? '101,94,58' : '201,180,119';
    groundContext.strokeStyle = `rgba(${shade},${0.05 + groundRandom() * 0.12})`;
    groundContext.lineWidth = 0.5 + groundRandom();
    const x = groundRandom() * 512;
    const y = groundRandom() * 512;
    groundContext.beginPath();
    groundContext.moveTo(x, y);
    groundContext.lineTo(x + (groundRandom() - 0.5) * 5, y - 2 - groundRandom() * 5);
    groundContext.stroke();
  }
  const groundMap = new THREE.CanvasTexture(groundCanvas);
  groundMap.colorSpace = THREE.SRGBColorSpace;
  groundMap.wrapS = groundMap.wrapT = THREE.RepeatWrapping;
  groundMap.repeat.set(32, 32);
  groundMap.anisotropy = Math.min(8, maxAnisotropy);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshStandardMaterial({ map: groundMap, color: 0xb9ad7c, roughness: 1, bumpMap: groundMap, bumpScale: 0.035 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.035;
  ground.receiveShadow = true;
  scene.add(ground);

  const clearing = new THREE.Mesh(
    new THREE.CircleGeometry(8.5, 64),
    new THREE.MeshBasicMaterial({
      map: radialTexture('rgba(113,91,51,.24)', 'rgba(113,91,51,0)'),
      transparent: true,
      depthWrite: false,
      opacity: 0.55
    })
  );
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.y = -0.021;
  clearing.scale.y = 1.35;
  scene.add(clearing);

  const shadowTextureCanvas = document.createElement('canvas');
  shadowTextureCanvas.width = 128;
  shadowTextureCanvas.height = 256;
  const shadowCtx = shadowTextureCanvas.getContext('2d');
  const shadowGradient = shadowCtx.createRadialGradient(64, 128, 4, 64, 128, 120);
  shadowGradient.addColorStop(0, 'rgba(25,24,15,.38)');
  shadowGradient.addColorStop(0.45, 'rgba(25,24,15,.18)');
  shadowGradient.addColorStop(1, 'rgba(25,24,15,0)');
  shadowCtx.fillStyle = shadowGradient;
  shadowCtx.fillRect(0, 0, 128, 256);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowTextureCanvas), transparent: true, depthWrite: false, opacity: 0.65 })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = -0.008;
  scene.add(contactShadow);

  // Wind-swept grass: one instanced draw call, with a vertex-shader breeze.
  function createGrassTuft() {
    const positions = [];
    const uvs = [];
    const indices = [];
    let vertex = 0;
    for (let blade = 0; blade < 5; blade++) {
      const angle = blade / 5 * TAU + (random() - 0.5) * 0.4;
      const width = 0.024 + random() * 0.018;
      const bend = (random() - 0.5) * 0.2;
      const dir = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
      const side = new THREE.Vector2(-dir.y, dir.x).multiplyScalar(width);
      const base = new THREE.Vector2(dir.x, dir.y).multiplyScalar((random() - 0.5) * 0.05);
      const lean = new THREE.Vector2(dir.x * bend + side.x, dir.y * bend + side.y);
      positions.push(
        base.x - side.x, 0, base.y - side.y,
        base.x + side.x, 0, base.y + side.y,
        lean.x, 0.67 + random() * 0.12, lean.y,
        lean.x + side.x * 0.55, 0.79 + random() * 0.16, lean.y + side.y * 0.55,
        lean.x + dir.x * 0.12, 1, lean.y + dir.y * 0.12
      );
      uvs.push(0, 0, 1, 0, 0, 0.7, 1, 0.8, 0.5, 1);
      indices.push(vertex, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3, vertex + 2, vertex + 3, vertex + 4);
      vertex += 5;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  const grassCount = 6000;
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  const grass = new THREE.InstancedMesh(createGrassTuft(), grassMaterial, grassCount);
  const dummy = new THREE.Object3D();
  const grassColor = new THREE.Color();
  for (let i = 0; i < grassCount; i++) {
    const radius = 1.8 + Math.sqrt(random()) * 52;
    const angle = random() * TAU;
    dummy.position.set(Math.cos(angle) * radius, -0.025, Math.sin(angle) * radius);
    dummy.rotation.set(0, random() * TAU, (random() - 0.5) * 0.12);
    const height = 0.2 + Math.pow(random(), 1.7) * 0.52;
    dummy.scale.set(0.75 + random() * 0.8, height, 0.75 + random() * 0.8);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    const dry = random();
    grassColor.setHSL(0.105 + dry * 0.055, 0.31 + dry * 0.23, 0.27 + random() * 0.13);
    grass.setColorAt(i, grassColor);
  }
  grass.receiveShadow = true;
  grass.instanceMatrix.needsUpdate = true;
  grass.instanceColor.needsUpdate = true;
  scene.add(grass);

  let grassShader;
  grassMaterial.onBeforeCompile = shader => {
    shader.uniforms.uTime = { value: 0 };
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float breeze = sin(uTime * 1.35 + instanceMatrix[3].x * .31 + instanceMatrix[3].z * .23);
        transformed.x += position.y * position.y * breeze * .075;
        transformed.z += position.y * position.y * breeze * .026;
      #endif
    `);
    grassShader = shader;
  };

  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x665039, roughness: 1, flatShading: true });
  const barkLightMaterial = new THREE.MeshStandardMaterial({ color: 0x776044, roughness: 1, flatShading: true });
  const leafMaterials = [0x53613b, 0x637044, 0x485936].map(color =>
    new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true })
  );
  const canopyGeometry = new THREE.IcosahedronGeometry(1, 1);

  function branchBetween(a, b, r1, r2, parent, material = trunkMaterial) {
    const direction = b.clone().sub(a);
    const branch = addMesh(new THREE.CylinderGeometry(r2, r1, direction.length(), 7, 1), material, parent);
    branch.position.copy(a).add(b).multiplyScalar(0.5);
    branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    return branch;
  }

  function createAcacia(x, z, scale = 1, rotation = 0) {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.rotation.y = rotation;
    tree.scale.setScalar(scale);
    scene.add(tree);
    const lean = (random() - 0.5) * 0.3;
    branchBetween(new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean, 2.65, 0.08), 0.23, 0.11, tree);
    const crown = new THREE.Group();
    crown.position.set(lean, 2.75, 0.08);
    tree.add(crown);
    const branches = 5;
    for (let i = 0; i < branches; i++) {
      const a = i / branches * TAU + random() * 0.35;
      const end = new THREE.Vector3(Math.cos(a) * (0.8 + random() * 0.45), 0.38 + random() * 0.25, Math.sin(a) * (0.7 + random() * 0.4));
      branchBetween(new THREE.Vector3(lean * 0.8, 1.85, 0.05), end.clone().add(new THREE.Vector3(0, 0.85, 0)), 0.09, 0.035, tree);
      const blob = addMesh(canopyGeometry, leafMaterials[i % leafMaterials.length], crown,
        [end.x, end.y + 0.15, end.z], [1.25 + random() * 0.45, 0.34 + random() * 0.17, 0.85 + random() * 0.35]);
      blob.rotation.y = random() * TAU;
    }
    addMesh(canopyGeometry, leafMaterials[1], crown, [0, 0.44, 0], [1.55, 0.42, 1.25]);
    return tree;
  }

  [
    [-8, -11, 1.25, 0.4], [10, -15, 1.05, 2.2], [-14, 7, 1.5, 1.1],
    [16, 11, 1.25, 3.5], [-23, -2, 1.8, 0.8], [4, 27, 1.35, 2.5],
    [28, -22, 1.7, 1.7], [-31, 24, 1.55, 0.2], [32, 18, 1.9, 2.8],
    [-7, 40, 1.6, 1.4], [17, -38, 1.4, 0.3]
  ].forEach(args => createAcacia(...args));

  const rockRandom = mulberry32(6122);
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x898069, roughness: 1, flatShading: true });
  for (let i = 0; i < 30; i++) {
    const a = rockRandom() * TAU;
    const r = 4 + rockRandom() * 43;
    const s = 0.09 + Math.pow(rockRandom(), 2) * 0.34;
    const rock = addMesh(rockGeometry, rockMaterial, scene,
      [Math.cos(a) * r, s * 0.28, Math.sin(a) * r],
      [s * (1 + rockRandom()), s * 0.55, s * (0.8 + rockRandom() * 0.6)]);
    rock.rotation.set(rockRandom(), rockRandom() * TAU, rockRandom() * 0.4);
  }

  const bushGeometry = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 25; i++) {
    const a = random() * TAU;
    const r = 8 + random() * 40;
    const s = 0.3 + random() * 0.65;
    const bush = addMesh(bushGeometry, leafMaterials[i % 3], scene,
      [Math.cos(a) * r, s * 0.34, Math.sin(a) * r], [s * 1.3, s * 0.65, s]);
    bush.rotation.y = random() * TAU;
  }

  // A few high, slow birds give the sky a sense of scale.
  const birds = [];
  const birdMaterial = new THREE.MeshBasicMaterial({ color: 0x414b48, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
  for (let i = 0; i < 5; i++) {
    const bird = new THREE.Group();
    const wingGeometry = new THREE.BufferGeometry();
    wingGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0, -0.42, 0, -0.08, -0.15, 0, 0.1, 0, 0, 0, 0.15, 0, 0.1, 0.42, 0, -0.08
    ], 3));
    wingGeometry.setIndex([0, 1, 2, 3, 4, 5]);
    wingGeometry.computeVertexNormals();
    bird.add(new THREE.Mesh(wingGeometry, birdMaterial));
    bird.position.set(-25 + i * 3.1, 14 + (i % 2) * 2, -28 - i * 2);
    bird.scale.setScalar(0.7 + random() * 0.5);
    bird.userData.offset = i * 0.8;
    scene.add(bird);
    birds.push(bird);
  }

  const pollenCount = 130;
  const pollenPositions = new Float32Array(pollenCount * 3);
  for (let i = 0; i < pollenCount; i++) {
    pollenPositions[i * 3] = (random() - 0.5) * 25;
    pollenPositions[i * 3 + 1] = 0.4 + random() * 6;
    pollenPositions[i * 3 + 2] = (random() - 0.5) * 25;
  }
  const pollenGeometry = new THREE.BufferGeometry();
  pollenGeometry.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
  const pollen = new THREE.Points(pollenGeometry, new THREE.PointsMaterial({
    color: 0xfff1bd, size: 0.025, transparent: true, opacity: 0.42, depthWrite: false, sizeAttenuation: true
  }));
  scene.add(pollen);

  const dustTexture = radialTexture('rgba(193,166,111,.5)', 'rgba(193,166,111,0)', 64);
  const dustPuffs = [];
  for (let i = 0; i < 14; i++) {
    const puff = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dustTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      color: 0xd0b47e
    }));
    puff.visible = false;
    puff.userData.life = 1;
    scene.add(puff);
    dustPuffs.push(puff);
  }
  let dustCursor = 0;
  const dustOrigin = new THREE.Vector3();

  function emitDust(leg) {
    const puff = dustPuffs[dustCursor++ % dustPuffs.length];
    leg.hoof.getWorldPosition(dustOrigin);
    puff.position.copy(dustOrigin);
    puff.position.y = 0.07;
    puff.scale.set(0.12, 0.12, 1);
    puff.material.opacity = 0.2;
    puff.material.rotation = random() * TAU;
    puff.userData.drift = (random() - 0.5) * 0.09;
    puff.userData.life = 0;
    puff.visible = true;
  }

  // ---------- Walking simulation ----------

  const gait = {
    duration: 2.35,
    stance: 0.62,
    amplitude: 0.7,
    speed: 0,
    pathRadius: 28,
    distance: 0,
    phase: 0
  };
  gait.speed = 2 * gait.amplitude / (gait.stance * gait.duration);

  function solveLeg(leg, phase, bob, time) {
    const localPhase = (phase + leg.offset) % 1;
    const inStance = localPhase < gait.stance;
    let footZ;
    let ankleY;
    let footPitch;

    if (inStance) {
      const u = localPhase / gait.stance;
      footZ = gait.amplitude * (1 - 2 * u);
      ankleY = LEG.ankle;
      footPitch = 0;
    } else {
      const u = (localPhase - gait.stance) / (1 - gait.stance);
      const eased = smooth(u);
      footZ = lerp(-gait.amplitude, gait.amplitude, eased);
      ankleY = LEG.ankle + Math.pow(Math.sin(Math.PI * u), 1.25) * 0.27;
      footPitch = Math.sin(Math.PI * (u - 0.12)) * 0.19;
    }

    const hipY = leg.base.y + bob;
    leg.hip.position.y = hipY;
    leg.hip.rotation.z = leg.side * (leg.kind === 'front' ? 0.018 : 0.025);
    leg.hip.rotation.x = 0;
    leg.knee.rotation.x = 0;

    const targetY = ankleY - hipY;
    const targetZ = footZ;
    const rawDistance = Math.hypot(targetY, targetZ);
    const distance = clamp(rawDistance, Math.abs(LEG.upper - LEG.lower) + 0.001, LEG.upper + LEG.lower - 0.002);
    const a = Math.atan2(targetZ, -targetY);
    const beta = Math.acos(clamp((LEG.upper * LEG.upper + distance * distance - LEG.lower * LEG.lower) /
      (2 * LEG.upper * distance), -1, 1));
    const front = leg.kind === 'front';
    const q1 = front ? a - beta : a + beta;
    const q2 = front ? beta * 2 : -beta * 2;
    const q12 = q1 + q2;

    leg.hip.rotation.x = -q1;
    leg.knee.rotation.x = -q2;
    leg.ankle.rotation.x = -q12 + footPitch;
    leg.ankle.rotation.z = -leg.side * 0.012;
    leg.touchdown = inStance && !leg.contact;
    leg.contact = inStance;

    // Small scapular / pelvic motion keeps the long legs from feeling pinned on.
    if (front) leg.hip.position.z = leg.base.z + Math.sin(localPhase * TAU) * 0.012;
    else leg.hip.position.z = leg.base.z + Math.sin(localPhase * TAU + 0.5) * 0.01;
    leg.hoof.rotation.y = Math.sin(localPhase * TAU) * 0.015;
  }

  // ---------- Camera and interaction ----------

  const cameraRig = {
    theta: 0.68,
    phi: 1.32,
    radius: 10.7,
    goalTheta: 0.68,
    goalPhi: 1.32,
    goalRadius: 10.7,
    target: new THREE.Vector3(0, 2.7, 0),
    view: 'follow'
  };

  const views = {
    follow: { offset: new THREE.Vector3(6.8, 2.2, 7.8), height: 2.7, z: 0.16, fov: 42 },
    profile: { offset: new THREE.Vector3(8.6, 1.65, 0), height: 2.72, z: 0.05, fov: 39 },
    portrait: { offset: new THREE.Vector3(2.25, 0.45, 2.85), height: 0, z: 0, fov: 37 }
  };

  function setView(name, immediate = false) {
    const view = views[name];
    if (!view) return;
    cameraRig.view = name;
    const offset = view.offset;
    cameraRig.goalRadius = offset.length();
    cameraRig.goalTheta = Math.atan2(offset.x, offset.z);
    cameraRig.goalPhi = Math.acos(clamp(offset.y / cameraRig.goalRadius, -1, 1));
    if (immediate) {
      cameraRig.radius = cameraRig.goalRadius;
      cameraRig.theta = cameraRig.goalTheta;
      cameraRig.phi = cameraRig.goalPhi;
    }
    $$('.camera-switcher button').forEach(button => {
      const active = button.dataset.view === name;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  $$('.camera-switcher button').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  $('#reset-camera').addEventListener('click', () => setView('follow'));

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const hint = $('.gesture-hint');
  canvas.addEventListener('pointerdown', event => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    hint.classList.add('hidden');
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    cameraRig.goalTheta -= dx * 0.005;
    cameraRig.goalPhi = clamp(cameraRig.goalPhi + dy * 0.004, 0.3, 1.52);
  });
  canvas.addEventListener('pointerup', event => {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    cameraRig.goalRadius = clamp(cameraRig.goalRadius * Math.exp(event.deltaY * 0.001), 2.1, 24);
    hint.classList.add('hidden');
  }, { passive: false });
  setTimeout(() => hint.classList.add('hidden'), 10000);

  let paused = false;
  let tempo = 1;
  const playButton = $('#play-toggle');
  function updatePlayState() {
    $('.control-bar').classList.toggle('paused', paused);
    playButton.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    playButton.title = paused ? 'Play (Space)' : 'Pause (Space)';
    $('#motion-state').textContent = paused ? 'Paused' : 'Walking';
    $('.live-dot').style.background = paused ? '#d8c9a4' : '';
  }
  playButton.addEventListener('click', () => { paused = !paused; updatePlayState(); });
  $('#speed').addEventListener('input', event => {
    tempo = Number(event.target.value);
    $('#speed-value').value = `${tempo.toFixed(2)}×`;
    $('#speed-value').textContent = `${tempo.toFixed(2)}×`;
  });

  const notes = $('#field-notes');
  function toggleNotes(open) {
    notes.classList.toggle('open', open);
    notes.setAttribute('aria-hidden', String(!open));
    $('#notes-open').setAttribute('aria-expanded', String(open));
  }
  $('#notes-open').addEventListener('click', () => toggleNotes(!notes.classList.contains('open')));
  $('#notes-close').addEventListener('click', () => toggleNotes(false));

  window.addEventListener('keydown', event => {
    if (event.target.matches('input, textarea')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      paused = !paused;
      updatePlayState();
    } else if (event.key === '1') setView('follow');
    else if (event.key === '2') setView('profile');
    else if (event.key === '3') setView('portrait');
    else if (event.key === 'Escape') toggleNotes(false);
  });

  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(innerWidth, innerHeight);
  });

  // ---------- Frame update ----------

  const clock = new THREE.Clock();
  let simulationTime = 0;
  let firstFrame = true;
  const desiredTarget = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const localTarget = new THREE.Vector3();
  const headWorld = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const footElements = {};
  $$('.gait-readout [data-foot]').forEach(element => { footElements[element.dataset.foot] = element; });

  function updateCamera(dt) {
    const responsiveness = 1 - Math.exp(-dt * 7);
    cameraRig.theta += (cameraRig.goalTheta - cameraRig.theta) * responsiveness;
    cameraRig.phi += (cameraRig.goalPhi - cameraRig.phi) * responsiveness;
    cameraRig.radius += (cameraRig.goalRadius - cameraRig.radius) * responsiveness;

    const view = views[cameraRig.view];
    if (cameraRig.view === 'portrait') {
      headPivot.getWorldPosition(headWorld);
      desiredTarget.copy(headWorld);
    } else {
      localTarget.set(0, view.height - 3.05, view.z);
      // bodyRig's height is represented separately; target in world/root space.
      localTarget.y = view.height;
      localTarget.applyAxisAngle(worldUp, giraffe.rotation.y);
      desiredTarget.copy(giraffe.position).add(localTarget);
    }
    cameraRig.target.lerp(desiredTarget, 1 - Math.exp(-dt * 5.5));

    const sinPhi = Math.sin(cameraRig.phi);
    desiredCamera.set(
      cameraRig.radius * sinPhi * Math.sin(cameraRig.theta),
      cameraRig.radius * Math.cos(cameraRig.phi),
      cameraRig.radius * sinPhi * Math.cos(cameraRig.theta)
    );
    desiredCamera.applyAxisAngle(worldUp, giraffe.rotation.y);
    desiredCamera.add(cameraRig.target);
    if (desiredCamera.y < 0.32) desiredCamera.y = 0.32;
    camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * 9));
    camera.lookAt(cameraRig.target);
    const targetFov = view.fov;
    const nextFov = targetFov + (camera.fov - targetFov) * Math.exp(-dt * 5);
    if (Math.abs(nextFov - camera.fov) > 0.001) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }

  function animate() {
    requestAnimationFrame(animate);
    const realDt = Math.min(clock.getDelta(), 0.1);
    const dt = paused ? 0 : realDt * tempo;
    simulationTime += dt;
    gait.distance += gait.speed * dt;
    gait.phase = (simulationTime / gait.duration) % 1;

    const pathAngle = gait.distance / gait.pathRadius;
    giraffe.position.set(
      gait.pathRadius * (1 - Math.cos(pathAngle)),
      0,
      gait.pathRadius * Math.sin(pathAngle)
    );
    giraffe.rotation.y = pathAngle;

    const bob = Math.sin(gait.phase * TAU * 2) * 0.022 + Math.sin(gait.phase * TAU) * 0.008;
    bodyRig.position.y = 3.05 + bob;
    bodyRig.rotation.z = Math.sin(gait.phase * TAU) * 0.012;
    bodyRig.rotation.x = Math.sin(gait.phase * TAU * 2 + 0.35) * 0.006;
    bodyRig.rotation.y = Math.sin(gait.phase * TAU) * 0.008;

    const breath = (Math.sin(simulationTime * 1.25) + 1) * 0.5;
    torso.scale.set(1 + breath * 0.0025, 1 + breath * 0.004, 1 + breath * 0.003);

    for (const leg of legs) {
      solveLeg(leg, gait.phase, bob, simulationTime);
      const element = footElements[leg.id];
      if (element) element.classList.toggle('contact', leg.contact);
    }

    neckBase.rotation.x = -0.018 + Math.sin(gait.phase * TAU * 2 - 0.55) * 0.014;
    neckBase.rotation.z = Math.sin(gait.phase * TAU) * 0.006;
    headPivot.rotation.x = 0.022 + Math.sin(gait.phase * TAU * 2 - 0.8) * 0.019;
    headPivot.rotation.y = Math.sin(simulationTime * 0.31) * 0.024;
    headPivot.rotation.z = Math.sin(gait.phase * TAU) * 0.006;

    const earTwitch = Math.pow(Math.max(0, Math.sin(simulationTime * 0.47)), 20) * 0.24;
    ears[0].rotation.x = -0.12 + Math.sin(simulationTime * 1.3) * 0.025 - earTwitch;
    ears[1].rotation.x = -0.12 + Math.sin(simulationTime * 1.3 + 1.1) * 0.025 - earTwitch * 0.7;
    tailPivot.rotation.x = -0.08 + Math.sin(simulationTime * 0.71) * 0.13;
    tailPivot.rotation.z = Math.sin(simulationTime * 0.43) * 0.17;
    tailPivot.rotation.y = Math.sin(simulationTime * 0.29) * 0.08;

    const blinkClock = (simulationTime + 0.8) % 4.9;
    let eyeOpen = 1;
    if (blinkClock < 0.2) eyeOpen = Math.abs(blinkClock / 0.1 - 1);
    eyeOpen = clamp(eyeOpen, 0.08, 1);
    eyes.forEach(eye => { eye.scale.y = eyeOpen; });

    contactShadow.position.x = giraffe.position.x;
    contactShadow.position.z = giraffe.position.z;
    contactShadow.rotation.z = -giraffe.rotation.y;
    sun.position.copy(giraffe.position).addScaledVector(sunDirection, 28);
    sun.target.position.set(giraffe.position.x, 0, giraffe.position.z);
    sun.target.updateMatrixWorld();

    if (grassShader) grassShader.uniforms.uTime.value = simulationTime;
    pollen.position.set(giraffe.position.x, 0, giraffe.position.z);
    pollen.rotation.y = simulationTime * 0.008;
    birds.forEach((bird, i) => {
      bird.position.x += realDt * (0.24 + i * 0.018);
      bird.position.z += realDt * 0.045;
      if (bird.position.x > 42) bird.position.x = -45;
      bird.rotation.z = Math.sin(simulationTime * 1.4 + bird.userData.offset) * 0.035;
    });

    giraffe.updateMatrixWorld();
    for (const leg of legs) {
      if (leg.touchdown) emitDust(leg);
    }
    for (const puff of dustPuffs) {
      if (!puff.visible) continue;
      puff.userData.life += dt;
      const life = puff.userData.life;
      if (life > 1.15) {
        puff.visible = false;
        continue;
      }
      const size = 0.12 + life * 0.38;
      puff.scale.set(size, size, 1);
      puff.position.x += puff.userData.drift * dt;
      puff.position.y += dt * 0.045;
      puff.material.opacity = 0.2 * Math.pow(1 - life / 1.15, 1.6);
    }

    updateCamera(realDt);
    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(() => $('#loader').classList.add('done'));
    }
  }

  setView('follow', true);
  cameraRig.target.set(0, 2.7, 0);
  camera.position.set(6.8, 4.9, 7.8);
  camera.lookAt(cameraRig.target);

  // Helpful when inspecting the procedural rig from the browser console.
  window.GIRAFFE_DEBUG = { THREE, renderer, scene, camera, giraffe, bodyRig, headPivot, legs, sun };
  animate();
})();