(() => {
  'use strict';

  // All visible assets are made below from geometry and canvas-generated textures.
  const LOOP = 20;
  const WATER_Y = -0.18;
  const WATER_RADIUS = 3.2;
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mod = (v, n) => ((v % n) + n) % n;
  const angleDelta = (a, b) => mod(a - b + Math.PI, TAU) - Math.PI;
  const lerpAngle = (a, b, t) => a + angleDelta(b, a) * t;

  function randomGenerator(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let x = s;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Procedural coat: irregular chestnut islands separated by pale fissures.
  function makeCoatTexture(seed, base, spot, light, columns, rows) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const rand = randomGenerator(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);

    const cw = 512 / columns;
    const ch = 512 / rows;
    for (let row = -1; row <= rows; row++) {
      for (let col = -1; col <= columns; col++) {
        const cx = (col + 0.5) * cw + (rand() - 0.5) * cw * 0.42;
        const cy = (row + 0.5) * ch + (rand() - 0.5) * ch * 0.42;
        const rx = cw * (0.29 + rand() * 0.16);
        const ry = ch * (0.29 + rand() * 0.16);
        const sides = 7 + Math.floor(rand() * 3);
        ctx.beginPath();
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * TAU;
          const jitter = 0.78 + rand() * 0.38;
          const x = cx + Math.cos(a) * rx * jitter;
          const y = cy + Math.sin(a) * ry * jitter;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = spot;
        ctx.fill();
        // A few translucent, smaller islands make the pattern less regular.
        if (rand() > 0.56) {
          ctx.beginPath();
          ctx.ellipse(cx + (rand() - 0.5) * rx, cy + (rand() - 0.5) * ry,
            rx * 0.28, ry * 0.25, rand() * TAU, 0, TAU);
          ctx.fillStyle = light;
          ctx.globalAlpha = 0.32;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }
    // Fine hair-like marks are generated, not image assets.
    ctx.globalAlpha = 0.12;
    for (let i = 0; i < 1800; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      ctx.strokeStyle = rand() > 0.5 ? light : spot;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 3, y + 2 + rand() * 4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1.7, 1.25);
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  function makeGroundTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const rand = randomGenerator(7139);
    ctx.fillStyle = '#77805a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 0.5 + rand() * 2.8;
      const palette = ['#687449', '#879064', '#92966d', '#5f6948', '#a09a70'];
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.globalAlpha = 0.18 + rand() * 0.35;
      ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(9, 9);
    texture.encoding = THREE.sRGBEncoding;
    return texture;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9d5df);
  scene.fog = new THREE.Fog(0xb9d5df, 22, 58);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 120);
  const cameraTarget = new THREE.Vector3(0, 2.0, 0);
  let orbitYaw = -0.72;
  let orbitPitch = 0.34;
  let orbitDistance = 17.5;

  function updateCamera() {
    const cp = Math.cos(orbitPitch);
    camera.position.set(
      cameraTarget.x + orbitDistance * cp * Math.sin(orbitYaw),
      cameraTarget.y + orbitDistance * Math.sin(orbitPitch),
      cameraTarget.z + orbitDistance * cp * Math.cos(orbitYaw)
    );
    camera.lookAt(cameraTarget);
  }
  updateCamera();

  const hemi = new THREE.HemisphereLight(0xe9f5ff, 0x596044, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.15);
  sun.position.set(-9, 15, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 42;
  sun.shadow.bias = -0.00035;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xb9d8e8, 0.35);
  fill.position.set(8, 6, -10);
  scene.add(fill);

  // The same analytic height function drives both the mesh and every hoof.
  function groundHeight(x, z) {
    const r = Math.sqrt(x * x + z * z);
    const rolling = 0.13 * Math.sin(x * 0.43) + 0.11 * Math.cos(z * 0.51)
      + 0.055 * Math.sin((x + z) * 0.91) + 0.035 * Math.cos(x * 1.7 - z * 1.2);
    const depression = -1.0 * Math.exp(-Math.pow(r / 3.0, 4));
    const bankLip = 0.22 * Math.exp(-Math.pow((r - 3.35) / 0.55, 2));
    return rolling + depression + bankLip;
  }

  const groundGeometry = new THREE.PlaneGeometry(42, 42, 112, 112);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundPositions = groundGeometry.attributes.position;
  const groundColors = [];
  const groundRand = randomGenerator(991);
  for (let i = 0; i < groundPositions.count; i++) {
    const x = groundPositions.getX(i);
    const z = groundPositions.getZ(i);
    const y = groundHeight(x, z);
    groundPositions.setY(i, y);
    const variation = 0.88 + groundRand() * 0.18;
    const damp = clamp((-y + 0.1) * 0.65, 0, 0.35);
    groundColors.push(
      (0.43 + damp * 0.18) * variation,
      (0.48 + damp * 0.08) * variation,
      (0.29 + damp * 0.04) * variation
    );
  }
  groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3));
  groundGeometry.computeVertexNormals();
  const groundMaterial = new THREE.MeshStandardMaterial({
    map: makeGroundTexture(), vertexColors: true, roughness: 1, metalness: 0
  });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.receiveShadow = true;
  scene.add(ground);

  // A radial grid lets the water surface itself deform, not just a ring overlay.
  const waterRings = 30;
  const waterSegments = 96;
  const waterPositions = [];
  const waterIndices = [];
  const waterBase = [{ x: 0, z: 0 }];
  waterPositions.push(0, WATER_Y, 0);
  for (let ring = 1; ring <= waterRings; ring++) {
    for (let seg = 0; seg < waterSegments; seg++) {
      const a = (seg / waterSegments) * TAU;
      const radius = WATER_RADIUS + 0.16 * Math.sin(a * 3) + 0.10 * Math.cos(a * 5);
      const r = radius * ring / waterRings;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      waterBase.push({ x, z });
      waterPositions.push(x, WATER_Y, z);
    }
  }
  for (let seg = 0; seg < waterSegments; seg++) {
    waterIndices.push(0, 1 + seg, 1 + (seg + 1) % waterSegments);
  }
  for (let ring = 1; ring < waterRings; ring++) {
    const inner = 1 + (ring - 1) * waterSegments;
    const outer = 1 + ring * waterSegments;
    for (let seg = 0; seg < waterSegments; seg++) {
      const next = (seg + 1) % waterSegments;
      waterIndices.push(inner + seg, outer + seg, outer + next);
      waterIndices.push(inner + seg, outer + next, inner + next);
    }
  }
  const waterGeometry = new THREE.BufferGeometry();
  waterGeometry.setAttribute('position', new THREE.Float32BufferAttribute(waterPositions, 3));
  waterGeometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(waterBase.length * 3).fill(1), 3));
  waterGeometry.setIndex(waterIndices);
  waterGeometry.computeVertexNormals();
  const waterMaterial = new THREE.MeshBasicMaterial({
    color: 0x2f7280, vertexColors: true, transparent: true, opacity: 0.86,
    side: THREE.DoubleSide, depthWrite: false, toneMapped: false
  });
  waterMaterial.toneMapped = false;
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.renderOrder = 0;
  water.receiveShadow = true;
  scene.add(water);

  // Small procedural stones and grass make the bank feel inhabited without assets.
  const rockRand = randomGenerator(4481);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x777568, roughness: 0.95 });
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 24; i++) {
    const a = rockRand() * TAU;
    const r = 3.7 + rockRand() * 7.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const rock = new THREE.Mesh(rockGeometry, rockMaterial);
    const s = 0.12 + rockRand() * 0.32;
    rock.scale.set(s * (0.8 + rockRand()), s * 0.65, s * (0.8 + rockRand()));
    rock.position.set(x, groundHeight(x, z) + s * 0.25, z);
    rock.rotation.set(rockRand(), rockRand() * TAU, rockRand());
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }
  const bladeGeometry = new THREE.ConeGeometry(0.025, 0.38, 5);
  const bladeMaterial = new THREE.MeshStandardMaterial({ color: 0x596f42, roughness: 1 });
  const blades = new THREE.InstancedMesh(bladeGeometry, bladeMaterial, 420);
  const bladeRand = randomGenerator(8128);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 420; i++) {
    const a = bladeRand() * TAU;
    const r = 3.5 + bladeRand() * 10;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    dummy.position.set(x, groundHeight(x, z) + 0.16, z);
    dummy.rotation.set((bladeRand() - 0.5) * 0.35, bladeRand() * TAU, (bladeRand() - 0.5) * 0.35);
    const s = 0.55 + bladeRand() * 0.9;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    blades.setMatrixAt(i, dummy.matrix);
  }
  blades.castShadow = true;
  scene.add(blades);

  // Closed, arc-length parameterized route. The drinking point is opposite the start.
  const routePoints = [];
  const routeAngles = [225, 270, 315, 0, 45, 90, 135, 180];
  for (const degrees of routeAngles) {
    const a = degrees * Math.PI / 180;
    routePoints.push(new THREE.Vector3(5.2 * Math.cos(a), 0, 4.0 * Math.sin(a)));
  }
  const route = new THREE.CatmullRomCurve3(routePoints, true, 'centripetal', 0.5);
  const routeLength = route.getLength();
  let drinkU = 0;
  let drinkDistance = Infinity;
  const desiredDrink = new THREE.Vector3(5.2 * Math.cos(Math.PI / 4), 0, 4 * Math.sin(Math.PI / 4));
  for (let i = 0; i <= 2400; i++) {
    const u = i / 2400;
    const p = route.getPointAt(u);
    const d = p.distanceToSquared(desiredDrink);
    if (d < drinkDistance) {
      drinkDistance = d;
      drinkU = u;
    }
  }
  const drinkS = drinkU * routeLength;
  const drinkBase = route.getPointAt(drinkU);
  const drinkWorldTarget = new THREE.Vector3(
    drinkBase.x * 0.55, WATER_Y + 0.025, drinkBase.z * 0.55
  );

  function routeAt(s) {
    const u = mod(s, routeLength) / routeLength;
    const p = route.getPointAt(u);
    const tangent = route.getTangentAt(u);
    tangent.y = 0;
    tangent.normalize();
    const right = new THREE.Vector3(tangent.z, 0, -tangent.x);
    return { p, tangent, right, yaw: Math.atan2(tangent.x, tangent.z) };
  }

  const animalConfigs = {
    mother: {
      bodyCenter: 2.75, bodyLength: 3.0, bodyWidth: 1.18, bodyHeight: 1.35,
      legUpper: 1.35, legLower: 1.35, legRadius: 0.145,
      neckUpper: 1.60, neckLower: 1.55, neckRadius: 0.235,
      neckBase: 0.25, neckRise: 2.25, neckForward: 0.45,
      headLength: 0.78, headWidth: 0.52, headHeight: 0.44,
      hoofHeight: 0.14, cycles: 16, baseOffset: 0,
      coatSeed: 2027, coatBase: '#d7b678', coatSpot: '#8a5535', coatLight: '#f0d59b',
      coatColumns: 7, coatRows: 8, plainColor: 0xc79a61
    },
    calf: {
      bodyCenter: 1.38, bodyLength: 1.65, bodyWidth: 0.68, bodyHeight: 0.72,
      legUpper: 0.78, legLower: 0.78, legRadius: 0.082,
      neckUpper: 0.68, neckLower: 0.62, neckRadius: 0.135,
      neckBase: 0.20, neckRise: 0.85, neckForward: 0.25,
      headLength: 0.50, headWidth: 0.40, headHeight: 0.36,
      hoofHeight: 0.09, cycles: 24, baseOffset: 1.55,
      coatSeed: 8841, coatBase: '#e2c58c', coatSpot: '#75503a', coatLight: '#f4ddb0',
      coatColumns: 6, coatRows: 7, plainColor: 0xd0aa76
    }
  };

  const sphereGeometry = new THREE.SphereGeometry(1, 24, 16);
  const jointGeometry = new THREE.SphereGeometry(1, 14, 10);
  const boneGeometry = new THREE.CylinderGeometry(0.82, 1, 1, 12);

  function ellipsoid(parent, material, position, scale) {
    const mesh = new THREE.Mesh(sphereGeometry, material);
    mesh.position.copy(position);
    mesh.scale.copy(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function bone(parent, material, radius) {
    const mesh = new THREE.Mesh(boneGeometry, material);
    mesh.userData.radius = radius;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function setBone(mesh, a, b, radius) {
    const direction = b.clone().sub(a);
    const length = Math.max(direction.length(), 0.0001);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.normalize());
    mesh.scale.set(radius, length, radius);
  }

  function setJoint(mesh, p, radius) {
    mesh.position.copy(p);
    mesh.scale.setScalar(radius);
  }

  function solveIK(a, b, l1, l2, bend) {
    const delta = b.clone().sub(a);
    let distance = delta.length();
    const maxReach = l1 + l2 - 0.0001;
    const minReach = Math.abs(l1 - l2) + 0.0001;
    if (distance > maxReach) {
      // The route is designed to stay reachable; this also guards extreme orbit-independent poses.
      b = a.clone().add(delta.normalize().multiplyScalar(maxReach));
      distance = maxReach;
    } else if (distance < minReach) {
      b = a.clone().add(delta.normalize().multiplyScalar(minReach));
      distance = minReach;
    }
    const direction = b.clone().sub(a).normalize();
    const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const perpendicular = bend.clone().sub(direction.clone().multiplyScalar(bend.dot(direction)));
    if (perpendicular.lengthSq() < 0.00001) perpendicular.set(0, 0, 1);
    perpendicular.normalize();
    const joint = a.clone().add(direction.clone().multiplyScalar(along)).add(perpendicular.multiplyScalar(height));
    return { joint, end: b };
  }

  class Giraffe {
    constructor(kind, config) {
      this.kind = kind;
      this.cfg = config;
      this.root = new THREE.Group();
      this.root.name = kind;
      scene.add(this.root);
      this.body = new THREE.Group();
      this.body.position.y = config.bodyCenter;
      this.root.add(this.body);

      const coatTexture = makeCoatTexture(config.coatSeed, config.coatBase, config.coatSpot,
        config.coatLight, config.coatColumns, config.coatRows);
      this.coatMaterial = new THREE.MeshStandardMaterial({ map: coatTexture, roughness: 0.88 });
      this.plainMaterial = new THREE.MeshStandardMaterial({ color: config.plainColor, roughness: 0.9 });
      this.darkMaterial = new THREE.MeshStandardMaterial({ color: 0x3b2d25, roughness: 0.82 });
      this.hoofMaterial = new THREE.MeshStandardMaterial({ color: 0x4b4540, roughness: 0.72 });
      this.eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x171b18, roughness: 0.25 });

      const c = config;
      ellipsoid(this.body, this.coatMaterial, new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(c.bodyWidth * 0.50, c.bodyHeight * 0.50, c.bodyLength * 0.50));
      ellipsoid(this.body, this.coatMaterial, new THREE.Vector3(0, 0.16, c.bodyLength * 0.27),
        new THREE.Vector3(c.bodyWidth * 0.47, c.bodyHeight * 0.47, c.bodyLength * 0.30));
      ellipsoid(this.body, this.coatMaterial, new THREE.Vector3(0, -0.12, -c.bodyLength * 0.28),
        new THREE.Vector3(c.bodyWidth * 0.46, c.bodyHeight * 0.43, c.bodyLength * 0.29));
      ellipsoid(this.body, this.plainMaterial, new THREE.Vector3(0, -c.bodyHeight * 0.36, 0),
        new THREE.Vector3(c.bodyWidth * 0.39, c.bodyHeight * 0.20, c.bodyLength * 0.40));

      this.neckUpper = bone(this.body, this.coatMaterial, c.neckRadius);
      this.neckLower = bone(this.body, this.coatMaterial, c.neckRadius * 0.82);
      this.neckJoint = new THREE.Mesh(jointGeometry, this.coatMaterial);
      this.neckJoint.castShadow = true;
      this.body.add(this.neckJoint);
      this.neckBaseJoint = new THREE.Mesh(jointGeometry, this.coatMaterial);
      this.neckBaseJoint.castShadow = true;
      this.body.add(this.neckBaseJoint);

      this.head = new THREE.Group();
      this.body.add(this.head);
      const hl = c.headLength;
      const hw = c.headWidth;
      const hh = c.headHeight;
      ellipsoid(this.head, this.coatMaterial, new THREE.Vector3(0, 0, hl * 0.32),
        new THREE.Vector3(hw * 0.48, hh * 0.50, hl * 0.38));
      ellipsoid(this.head, this.plainMaterial, new THREE.Vector3(0, -hh * 0.08, hl * 0.68),
        new THREE.Vector3(hw * 0.42, hh * 0.42, hl * 0.32));
      ellipsoid(this.head, this.darkMaterial, new THREE.Vector3(0, -hh * 0.10, hl * 0.94),
        new THREE.Vector3(hw * 0.30, hh * 0.20, hl * 0.09));
      for (const side of [-1, 1]) {
        ellipsoid(this.head, this.eyeMaterial,
          new THREE.Vector3(side * hw * 0.39, hh * 0.17, hl * 0.43),
          new THREE.Vector3(hw * 0.075, hh * 0.10, hl * 0.075));
        const ear = ellipsoid(this.head, this.plainMaterial,
          new THREE.Vector3(side * hw * 0.58, hh * 0.24, hl * 0.12),
          new THREE.Vector3(hw * 0.26, hh * 0.15, hl * 0.16));
        ear.rotation.z = side * 0.35;
        const stalk = bone(this.head, this.plainMaterial, hw * 0.055);
        const a = new THREE.Vector3(side * hw * 0.22, hh * 0.35, hl * 0.10);
        const b = new THREE.Vector3(side * hw * 0.22, hh * 0.35 + (this.kind === 'mother' ? 0.28 : 0.18), hl * 0.10);
        setBone(stalk, a, b, hw * 0.055);
        ellipsoid(this.head, this.darkMaterial,
          new THREE.Vector3(b.x, b.y + 0.025, b.z),
          new THREE.Vector3(hw * 0.11, hh * 0.13, hl * 0.11));
      }

      this.legs = [];
      const legOffsets = [0, 0.5, 0.25, 0.75];
      for (let i = 0; i < 4; i++) {
        const front = i < 2;
        const side = i % 2 === 0 ? -1 : 1;
        const upper = bone(this.root, this.coatMaterial, c.legRadius);
        const lower = bone(this.root, this.plainMaterial, c.legRadius * 0.72);
        const hipJoint = new THREE.Mesh(jointGeometry, this.coatMaterial);
        const kneeJoint = new THREE.Mesh(jointGeometry, this.plainMaterial);
        const ankleJoint = new THREE.Mesh(jointGeometry, this.plainMaterial);
        for (const joint of [hipJoint, kneeJoint, ankleJoint]) {
          joint.castShadow = true;
          this.root.add(joint);
        }
        const hoof = new THREE.Group();
        this.root.add(hoof);
        const hoofWidth = c.hoofHeight * 1.75;
        const hoofDepth = c.hoofHeight * 2.35;
        for (const toe of [-1, 1]) {
          const toeMesh = new THREE.Mesh(new THREE.BoxGeometry(hoofWidth * 0.46, c.hoofHeight, hoofDepth), this.hoofMaterial);
          toeMesh.position.set(toe * hoofWidth * 0.25, -c.hoofHeight * 0.5, hoofDepth * 0.12);
          toeMesh.castShadow = true;
          hoof.add(toeMesh);
        }
        this.legs.push({
          front, side, upper, lower, hipJoint, kneeJoint, ankleJoint, hoof,
          offset: legOffsets[i], zOffset: (front ? 1 : -1) * c.bodyLength * 0.34,
          lift: this.kind === 'mother' ? 0.24 : 0.17
        });
      }

      this.tailUpper = bone(this.body, this.plainMaterial, c.legRadius * 0.45);
      this.tailLower = bone(this.body, this.darkMaterial, c.legRadius * 0.30);
      this.tailTuft = ellipsoid(this.body, this.darkMaterial, new THREE.Vector3(), new THREE.Vector3(c.legRadius * 1.3, c.legRadius * 2.8, c.legRadius * 1.3));
    }

    rootPose(state) {
      const q = routeAt(state.s);
      const p = q.p.clone().addScaledVector(q.right, this.cfg.baseOffset);
      if (this.kind === 'calf') p.addScaledVector(q.right, state.sway || 0);
      p.y = groundHeight(p.x, p.z) + 0.02;
      const rootQuaternion = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, state.yaw);
      const bodyQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(state.bodyPitch || 0, 0, state.bodyRoll || 0, 'XYZ'));
      return { p, yaw: state.yaw, q, rootQuaternion, bodyQuaternion };
    }

    worldToRootLocal(pose, world) {
      const v = world.clone().sub(pose.p).applyQuaternion(pose.rootQuaternion.clone().invert());
      return v;
    }

    worldToBodyLocal(pose, world) {
      const v = this.worldToRootLocal(pose, world);
      v.y -= this.cfg.bodyCenter;
      v.applyQuaternion(pose.bodyQuaternion.clone().invert());
      return v;
    }

    bodyToWorld(pose, local) {
      const v = local.clone().applyQuaternion(pose.bodyQuaternion);
      v.y += this.cfg.bodyCenter;
      v.applyQuaternion(pose.rootQuaternion);
      return v.add(pose.p);
    }

    neckPose(state, pose) {
      const c = this.cfg;
      const h = new THREE.Vector3(0, c.neckBase, c.bodyLength * 0.40);
      const uprightEnd = h.clone().add(new THREE.Vector3(0, c.neckRise, c.neckForward));
      const uprightDirection = new THREE.Vector3(0, 0.12, 1).normalize();
      const drinkTarget = this.worldToBodyLocal(pose, drinkWorldTarget);
      const drinkDirection = drinkTarget.clone().sub(h).normalize();
      const drinkEnd = drinkTarget.clone().addScaledVector(drinkDirection, -c.headLength);
      const amount = state.drink || 0;
      const end = uprightEnd.clone().lerp(drinkEnd, amount);
      if (this.kind === 'calf' && state.neckWobble) {
        end.x += state.neckWobble * 0.18;
        end.y -= state.neckWobble * 0.12;
        end.z += state.neckWobble * 0.08;
      }
      const direction = uprightDirection.clone().lerp(drinkDirection, amount).normalize();
      if (this.kind === 'calf' && state.neckWobble) direction.x += state.neckWobble * 0.12;
      direction.normalize();
      const solved = solveIK(h, end, c.neckUpper, c.neckLower, new THREE.Vector3(0, 0, 1));
      const muzzle = solved.end.clone().addScaledVector(direction, c.headLength);
      return { h, joint: solved.joint, end: solved.end, direction, muzzle };
    }

    supportHeight(x, z, yaw) {
      const c = this.cfg;
      const hoofWidth = c.hoofHeight * 1.75;
      const hoofDepth = c.hoofHeight * 2.35;
      const cosine = Math.cos(yaw);
      const sine = Math.sin(yaw);
      let height = groundHeight(x, z);
      // Sample the complete two-toed footprint, including its interior on slopes.
      for (const toe of [-1, 1]) {
        for (const sx of [-1, 0, 1]) {
          for (const sz of [-1, 0, 1]) {
            const lx = toe * hoofWidth * 0.25 + sx * hoofWidth * 0.23;
            const lz = hoofDepth * 0.12 + sz * hoofDepth * 0.5;
            const wx = x + cosine * lx + sine * lz;
            const wz = z - sine * lx + cosine * lz;
            height = Math.max(height, groundHeight(wx, wz));
          }
        }
      }
      return height;
    }

    plantTarget(s, zOffset, lateral) {
      const q = routeAt(s + zOffset);
      const p = q.p.clone().addScaledVector(q.right, lateral);
      p.y = this.supportHeight(p.x, p.z, q.yaw) + this.cfg.hoofHeight;
      return { p, yaw: q.yaw };
    }

    updateLegs(state, pose) {
      const c = this.cfg;
      const stride = routeLength / c.cycles;
      const lead = c.bodyLength * 0.22;
      const stance = 0.64;
      for (let i = 0; i < this.legs.length; i++) {
        const leg = this.legs[i];
        const raw = state.s / stride + leg.offset;
        const n = Math.floor(raw);
        const phase = raw - n;
        const cycleStart = (n - leg.offset) * stride;
        const lateral = c.baseOffset + leg.side * c.bodyWidth * 0.48;
        const first = this.plantTarget(cycleStart + lead + leg.zOffset, 0, lateral);
        const next = this.plantTarget(cycleStart + stride + lead + leg.zOffset, 0, lateral);
        let foot;
        let footYaw;
        let swing = false;
        if (phase < stance) {
          foot = first.p.clone();
          footYaw = first.yaw;
        } else {
          swing = true;
          const u = (phase - stance) / (1 - stance);
          foot = first.p.clone().lerp(next.p, u);
          foot.y += Math.sin(u * Math.PI) * leg.lift;
          footYaw = lerpAngle(first.yaw, next.yaw, u);
          const minimum = this.supportHeight(foot.x, foot.z, footYaw) + c.hoofHeight;
          if (foot.y < minimum) foot.y = minimum;
          if (this.kind === 'calf' && i === 0 && state.stumbleLift) {
            foot.y += state.stumbleLift * Math.sin(u * Math.PI);
          }
        }
        const localFoot = this.worldToRootLocal(pose, foot);
        const hip = new THREE.Vector3(
          leg.side * c.bodyWidth * 0.48,
          c.bodyCenter - 0.25,
          leg.zOffset
        );
        const bend = new THREE.Vector3(leg.side * 0.10, 0, leg.front ? 1 : -1);
        const solved = solveIK(hip, localFoot, c.legUpper, c.legLower, bend);
        setBone(leg.upper, hip, solved.joint, c.legRadius);
        setBone(leg.lower, solved.joint, solved.end, c.legRadius * 0.72);
        setJoint(leg.hipJoint, hip, c.legRadius * 1.18);
        setJoint(leg.kneeJoint, solved.joint, c.legRadius * 0.92);
        setJoint(leg.ankleJoint, solved.end, c.legRadius * 0.66);
        leg.hoof.position.copy(solved.end);
        leg.hoof.rotation.y = footYaw - pose.yaw;
        leg.hoof.userData.planted = !swing;
        leg.hoof.userData.worldPosition = foot;
      }
    }

    updateTail(state, pose) {
      const c = this.cfg;
      const sway = Math.sin((state.time / LOOP) * TAU * 2 + (this.kind === 'calf' ? 1.7 : 0)) * 0.12;
      const tailDrop = this.kind === 'mother' ? 1.18 : 0.72;
      const a = new THREE.Vector3(0, 0.10, -c.bodyLength * 0.47);
      const b = new THREE.Vector3(sway, -tailDrop * 0.52, -c.bodyLength * 0.50);
      const d = new THREE.Vector3(sway * 1.8, -tailDrop, -c.bodyLength * 0.48);
      setBone(this.tailUpper, a, b, c.legRadius * 0.45);
      setBone(this.tailLower, b, d, c.legRadius * 0.30);
      this.tailTuft.position.copy(d).add(new THREE.Vector3(0, -0.10, 0));
    }

    update(state) {
      this.currentState = state;
      const pose = this.rootPose(state);
      this.root.position.copy(pose.p);
      this.root.quaternion.copy(pose.rootQuaternion);
      this.body.quaternion.copy(pose.bodyQuaternion);
      const neck = this.neckPose(state, pose);
      setBone(this.neckUpper, neck.h, neck.joint, this.cfg.neckRadius);
      setBone(this.neckLower, neck.joint, neck.end, this.cfg.neckRadius * 0.82);
      setJoint(this.neckJoint, neck.joint, this.cfg.neckRadius * 0.92);
      setJoint(this.neckBaseJoint, neck.h, this.cfg.neckRadius * 1.12);
      this.head.position.copy(neck.end);
      this.head.quaternion.setFromUnitVectors(Z_AXIS, neck.direction);
      this.updateLegs(state, pose);
      this.updateTail(state, pose);
      this.currentPose = pose;
      this.currentNeck = neck;
      this.currentMuzzle = this.bodyToWorld(pose, neck.muzzle);
    }
  }

  const mother = new Giraffe('mother', animalConfigs.mother);
  const calf = new Giraffe('calf', animalConfigs.calf);

  function motherState(time) {
    let s;
    if (time < 6.8) {
      s = drinkS * smooth(time / 6.8);
    } else if (time < 12.4) {
      s = drinkS;
    } else {
      s = drinkS + (routeLength - drinkS) * smooth((time - 12.4) / 7.6);
    }
    let drink = 0;
    if (time >= 7.6 && time < 8.3) drink = smooth((time - 7.6) / 0.7);
    else if (time >= 8.3 && time < 10.3) drink = 1;
    else if (time >= 10.3 && time < 11.1) drink = 1 - smooth((time - 10.3) / 0.8);
    return { time, s, yaw: routeAt(s).yaw, drink, sway: 0, bodyRoll: 0, bodyPitch: 0 };
  }

  function calfState(time) {
    const delayed = mod(time - 1.8, LOOP);
    const followed = motherState(delayed);
    const state = {
      time, s: followed.s, yaw: routeAt(followed.s).yaw, drink: 0,
      sway: 0, bodyRoll: 0, bodyPitch: 0, neckWobble: 0, stumbleLift: 0
    };
    if (time >= 14.6 && time <= 16.2) {
      const u = (time - 14.6) / 1.6;
      const envelope = Math.sin(u * Math.PI) ** 2;
      const rock = Math.sin(u * TAU);
      state.sway = 0.30 * envelope * Math.sin(u * Math.PI);
      state.bodyRoll = 0.20 * envelope * rock;
      state.bodyPitch = 0.11 * envelope * rock;
      state.yaw += 0.10 * envelope * rock;
      state.neckWobble = envelope * rock;
      state.stumbleLift = 0.18 * envelope;
    }
    return state;
  }

  function poseMuzzleAt(animal, state) {
    const pose = animal.rootPose(state);
    const neck = animal.neckPose(state, pose);
    return animal.bodyToWorld(pose, neck.muzzle);
  }

  // Deterministic event list: drinking contact and drops during the lift.
  const rippleEvents = [];
  for (const time of [8.3, 8.8, 9.3, 9.8, 10.3]) {
    rippleEvents.push({ time, x: drinkWorldTarget.x, z: drinkWorldTarget.z, life: 2.0, amp: 0.075 });
  }
  const dripEvents = [];
  for (const time of [10.35, 10.55, 10.75, 10.95, 11.15]) {
    const start = poseMuzzleAt(mother, motherState(time));
    const radius = Math.hypot(start.x, start.z);
    const angle = Math.atan2(start.z, start.x);
    const waterEdge = WATER_RADIUS + 0.16 * Math.sin(angle * 3) + 0.10 * Math.cos(angle * 5);
    const groundAtStart = groundHeight(start.x, start.z);
    const onWater = radius < waterEdge - 0.08 && groundAtStart < WATER_Y;
    const surfaceY = onWater ? WATER_Y : groundAtStart;
    const height = Math.max(0.0001, start.y - surfaceY);
    const duration = Math.sqrt(2 * height / 9.81);
    dripEvents.push({ time, start, duration });
    if (onWater) {
      rippleEvents.push({ time: time + duration, x: start.x, z: start.z, life: 1.8, amp: 0.045 });
    }
  }

  const ripplePool = [];
  const rippleGeometry = new THREE.RingGeometry(0.92, 1.0, 64);
  for (let i = 0; i < 18; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: 0xc6ece8, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false
    });
    const mesh = new THREE.Mesh(rippleGeometry, material);
    mesh.renderOrder = 2;
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    ripplePool.push(mesh);
  }
  const dripPool = [];
  const dripGeometry = new THREE.SphereGeometry(1, 10, 8);
  const dripMaterial = new THREE.MeshPhongMaterial({
    color: 0xc5edf0, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.78
  });
  for (let i = 0; i < 8; i++) {
    const mesh = new THREE.Mesh(dripGeometry, dripMaterial);
    mesh.renderOrder = 3;
    mesh.visible = false;
    scene.add(mesh);
    dripPool.push(mesh);
  }

  function activeRipples(time) {
    const active = [];
    for (const event of rippleEvents) {
      // Include the preceding cycle so a ripple crossing the loop boundary is continuous.
      for (const offset of [-LOOP, 0]) {
        const start = event.time + offset;
        const age = time - start;
        if (age >= 0 && age < event.life) active.push({ event, age });
      }
    }
    return active;
  }

  function updateWater(time) {
    const active = activeRipples(time);
    const positions = waterGeometry.attributes.position;
    const colors = waterGeometry.attributes.color;
    const waveTime = (time / LOOP) * TAU;
    for (let i = 0; i < waterBase.length; i++) {
      const base = waterBase[i];
      let y = WATER_Y + 0.012 * Math.sin(base.x * 2.2 + waveTime * 2) * Math.cos(base.z * 2.0 - waveTime * 3);
      for (const item of active) {
        const e = item.event;
        const age = item.age;
        const dx = base.x - e.x;
        const dz = base.z - e.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        const envelope = Math.sin(Math.PI * age / e.life) * Math.exp(-age * 1.3);
        y += Math.sin(distance * 8.5 - age * 10.5) * Math.exp(-distance * 1.1) * envelope * e.amp;
      }
      positions.setY(i, y);
      const shade = clamp(0.88 + (y - WATER_Y) * 3.0, 0.72, 1.08);
      colors.setXYZ(i, shade, shade, shade);
    }
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    waterGeometry.computeVertexNormals();

    for (let i = 0; i < ripplePool.length; i++) {
      const mesh = ripplePool[i];
      if (i >= active.length) {
        mesh.visible = false;
        continue;
      }
      const item = active[i];
      const e = item.event;
      const age = item.age;
      const radius = 0.18 + age * 1.15;
      mesh.visible = true;
      mesh.position.set(e.x, WATER_Y + 0.025, e.z);
      mesh.scale.set(radius, radius, radius);
      mesh.material.opacity = (1 - age / e.life) * 0.34;
    }

    for (let i = 0; i < dripPool.length; i++) {
      const mesh = dripPool[i];
      if (i >= dripEvents.length) {
        mesh.visible = false;
        continue;
      }
      const event = dripEvents[i];
      const age = time - event.time;
      if (age < 0 || age > event.duration) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(
        event.start.x,
        event.start.y - 0.5 * 9.81 * age * age,
        event.start.z
      );
      const stretch = 1 + age * 2.5;
      mesh.scale.set(0.035, 0.055 * stretch, 0.035);
    }
  }

  // Mouse and touch orbit; there are deliberately no visible controls or labels.
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  renderer.domElement.addEventListener('pointerdown', event => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', event => {
    if (!dragging) return;
    orbitYaw -= (event.clientX - lastX) * 0.006;
    orbitPitch = clamp(orbitPitch + (event.clientY - lastY) * 0.005, 0.08, 1.35);
    lastX = event.clientX;
    lastY = event.clientY;
    updateCamera();
  });
  const endDrag = event => {
    dragging = false;
    if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
  };
  renderer.domElement.addEventListener('pointerup', endDrag);
  renderer.domElement.addEventListener('pointercancel', endDrag);
  renderer.domElement.addEventListener('wheel', event => {
    event.preventDefault();
    orbitDistance = clamp(orbitDistance * Math.exp(event.deltaY * 0.001), 8, 32);
    updateCamera();
  }, { passive: false });
  renderer.domElement.addEventListener('contextmenu', event => event.preventDefault());

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const startTime = performance.now();
  function frame(now) {
    const time = mod((now - startTime) / 1000, LOOP);
    mother.update(motherState(time));
    calf.update(calfState(time));
    updateWater(time);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
