(() => {
  'use strict';

  const LOOP = 20;
  const WATER_Y = 0;
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (a, b, x) => {
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  };
  const smoother = u => {
    u = clamp(u, 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  };
  const mixAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  function randomSource(seed) {
    return () => {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd8bd91, 27, 72);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.08, 140);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  document.body.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xc9e2ee, 0x65462b, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd7a0, 2.35);
  sun.position.set(-9, 14, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -17;
  sun.shadow.camera.right = 17;
  sun.shadow.camera.top = 17;
  sun.shadow.camera.bottom = -17;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 45;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x9bbbd0, 0.35);
  fill.position.set(8, 6, -10);
  scene.add(fill);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x668fa5) },
        horizonColor: { value: new THREE.Color(0xf0c88f) },
        lowColor: { value: new THREE.Color(0xb99a6c) },
        sunDirection: { value: new THREE.Vector3(-0.45, 0.42, 0.32).normalize() }
      },
      vertexShader: `
        varying vec3 vDirection;
        void main(){
          vec4 world = modelMatrix * vec4(position, 1.0);
          vDirection = world.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 lowColor;
        uniform vec3 sunDirection;
        varying vec3 vDirection;
        void main(){
          vec3 d = normalize(vDirection);
          float h = d.y;
          vec3 col = mix(horizonColor, topColor, smoothstep(-0.05, 0.72, h));
          col = mix(lowColor, col, smoothstep(-0.28, 0.02, h));
          float sd = max(dot(d, sunDirection), 0.0);
          col += vec3(1.0, 0.67, 0.32) * pow(sd, 18.0) * 0.32;
          col += vec3(1.0, 0.88, 0.64) * pow(sd, 950.0) * 2.2;
          float wisps = sin(d.x * 19.0 + d.z * 11.0) * sin(d.z * 27.0 - d.x * 7.0);
          wisps = smoothstep(0.72, 0.98, wisps) * smoothstep(0.08, 0.35, h) * (1.0 - smoothstep(0.45, 0.7, h));
          col = mix(col, vec3(0.92, 0.83, 0.70), wisps * 0.12);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  );
  scene.add(sky);

  function shoreFactor(a) {
    return 1 + 0.045 * Math.sin(a * 3 + 0.7) + 0.025 * Math.sin(a * 7 - 1.2) + 0.015 * Math.cos(a * 11);
  }
  function pondRadius(x, z) {
    const nx = x / 5.15, nz = z / 3.95;
    return Math.hypot(nx, nz) / shoreFactor(Math.atan2(nz, nx));
  }
  function groundHeight(x, z) {
    const base = 0.34 + 0.12 * Math.sin(x * 0.43) + 0.09 * Math.cos(z * 0.51) +
      0.05 * Math.sin((x + z) * 0.91) + 0.025 * Math.sin(x * 1.31 - z * 0.77);
    const r = pondRadius(x, z);
    const bowl = 1.50 * (1 - smooth(0.43, 1.18, r));
    return base - bowl;
  }
  function groundMax(x, z, wx = 0.18, wz = 0.28) {
    return Math.max(
      groundHeight(x, z),
      groundHeight(x - wx, z - wz), groundHeight(x + wx, z - wz),
      groundHeight(x - wx, z + wz), groundHeight(x + wx, z + wz)
    );
  }

  function makeGroundTexture() {
    const rnd = randomSource(9182);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#ded5bd';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const v = 110 + Math.floor(rnd() * 120);
      g.fillStyle = `rgba(${v},${v * 0.91},${v * 0.72},${0.025 + rnd() * 0.07})`;
      const s = 0.4 + rnd() * 1.8;
      g.fillRect(rnd() * 256, rnd() * 256, s, s);
    }
    for (let i = 0; i < 250; i++) {
      g.strokeStyle = `rgba(86,75,45,${0.03 + rnd() * 0.06})`;
      g.lineWidth = 0.5;
      const x = rnd() * 256, y = rnd() * 256;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 5, y - 2 - rnd() * 5);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  const groundGeo = new THREE.PlaneGeometry(76, 76, 150, 150);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position;
  const groundColors = new Float32Array(gp.count * 3);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i);
    const y = groundHeight(x, z);
    gp.setY(i, y);
    const r = pondRadius(x, z);
    const n = 0.5 + 0.25 * Math.sin(x * 1.7 + z * 0.8) * Math.cos(z * 1.23 - x * 0.37);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.27 - x * 0.09);
    const wet = 1 - smooth(0.93, 1.32, r);
    tmpColor.setHSL(0.09 + patch * 0.025 + n * 0.015, 0.30 + patch * 0.14 - wet * 0.12, 0.29 + n * 0.06 + patch * 0.035 - wet * 0.12);
    groundColors[i * 3] = tmpColor.r;
    groundColors[i * 3 + 1] = tmpColor.g;
    groundColors[i * 3 + 2] = tmpColor.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(groundColors, 3));
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
    map: makeGroundTexture(), vertexColors: true, roughness: 1, metalness: 0
  }));
  ground.receiveShadow = true;
  scene.add(ground);

  // A closed, arc-length parameterized trail keeps the following calf on the mother's path.
  const routePoints = [
    [-6.0, 0.4], [-6.35, -2.0], [-4.4, -4.15], [0.0, -4.95],
    [4.6, -3.65], [5.75, -0.1], [3.8, 3.75], [-0.8, 4.75],
    [-4.9, 3.95], [-7.35, 1.45]
  ].map(p => new THREE.Vector3(p[0], 0, p[1]));
  const route = new THREE.CatmullRomCurve3(routePoints, true, 'catmullrom', 0.32);
  route.arcLengthDivisions = 2400;
  const ROUTE_LENGTH = route.getLength();
  const LEAD = 7.0;
  const ROUTE_START = ROUTE_LENGTH - LEAD;
  const CALF_GAP = 3.8;
  function routePose(distance) {
    const d = ((distance % ROUTE_LENGTH) + ROUTE_LENGTH) % ROUTE_LENGTH;
    const u = d / ROUTE_LENGTH;
    const p = route.getPointAt(u);
    const tangent = route.getTangentAt(u).normalize();
    return { p, tangent, heading: Math.atan2(tangent.x, tangent.z) };
  }
  function motherTravel(t) {
    if (t < 4) return LEAD * smoother(t / 4);
    if (t < 9) return LEAD;
    return LEAD + (ROUTE_LENGTH - LEAD) * smoother((t - 9) / 11);
  }

  function makeCoatTexture(seed, calf = false) {
    const rnd = randomSource(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 768;
    const g = c.getContext('2d');
    g.fillStyle = calf ? '#e2c28e' : '#ddb77d';
    g.fillRect(0, 0, 768, 768);
    const cols = calf ? 8 : 6;
    const rows = calf ? 8 : 7;
    const cw = 768 / cols, ch = 768 / rows;
    const colors = calf
      ? ['#a66a35', '#b47740', '#95592e', '#bd8147', '#9f6233']
      : ['#703816', '#82431d', '#914c22', '#63300f', '#9a552a', '#78401d'];
    for (let row = -1; row <= rows; row++) {
      for (let col = -1; col <= cols; col++) {
        const cx = (col + 0.5) * cw + (rnd() - 0.5) * cw * 0.42;
        const cy = (row + 0.5) * ch + (rnd() - 0.5) * ch * 0.42;
        const rx = cw * (0.37 + rnd() * 0.13);
        const ry = ch * (0.36 + rnd() * 0.15);
        const count = 5 + Math.floor(rnd() * 3);
        g.beginPath();
        for (let k = 0; k < count; k++) {
          const a = k / count * Math.PI * 2;
          const rr = 0.67 + rnd() * 0.43;
          const x = cx + Math.cos(a) * rx * rr;
          const y = cy + Math.sin(a) * ry * rr;
          if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
        g.fillStyle = colors[Math.floor(rnd() * colors.length)];
        g.fill();
        g.strokeStyle = calf ? '#e7ca98' : '#dfbc82';
        g.lineWidth = calf ? 5 : 7;
        g.lineJoin = 'miter';
        g.stroke();
        g.globalAlpha = 0.12;
        g.fillStyle = '#f4d49c';
        for (let k = 0; k < 9; k++) {
          g.beginPath();
          g.arc(cx + (rnd() - 0.5) * rx, cy + (rnd() - 0.5) * ry, 1 + rnd() * 4, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  const SPHERE = new THREE.SphereGeometry(1, 28, 20);
  const SMALL_SPHERE = new THREE.SphereGeometry(1, 16, 12);
  const SEGMENT = new THREE.CylinderGeometry(0.84, 1, 1, 14, 1, false);
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  function ellipsoid(parent, position, scale, material, small = false) {
    const m = new THREE.Mesh(small ? SMALL_SPHERE : SPHERE, material);
    m.position.copy(position);
    m.scale.copy(scale);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function setSegment(mesh, a, b, radius) {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.0001, d.length());
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, d.normalize());
    mesh.scale.set(radius, len, radius);
  }
  function staticBranch(parent, a, b, r1, r2, material) {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 9), material);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Y_AXIS, d.clone().normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  class NeckTube {
    constructor(material) {
      this.rings = 20;
      this.radial = 14;
      this.positions = new Float32Array(this.rings * this.radial * 3);
      this.uvs = new Float32Array(this.rings * this.radial * 2);
      const indices = [];
      for (let i = 0; i < this.rings; i++) {
        for (let j = 0; j < this.radial; j++) {
          const k = i * this.radial + j;
          this.uvs[k * 2] = j / this.radial * 1.6;
          this.uvs[k * 2 + 1] = i / (this.rings - 1) * 2.2;
        }
      }
      for (let i = 0; i < this.rings - 1; i++) {
        for (let j = 0; j < this.radial; j++) {
          const next = (j + 1) % this.radial;
          const a = i * this.radial + j;
          const b = (i + 1) * this.radial + j;
          const c = (i + 1) * this.radial + next;
          const d = i * this.radial + next;
          indices.push(a, b, d, b, c, d);
        }
      }
      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
      this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
      this.geometry.setIndex(indices);
      this.mesh = new THREE.Mesh(this.geometry, material);
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      this.mesh.frustumCulled = false;
    }
    update(points, radius) {
      this.curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.42);
      const frames = this.curve.computeFrenetFrames(this.rings - 1, false);
      for (let i = 0; i < this.rings; i++) {
        const u = i / (this.rings - 1);
        const p = this.curve.getPointAt(u);
        const r = radius * (1.08 - 0.40 * u) * (1 + 0.035 * Math.sin(u * Math.PI * 3));
        for (let j = 0; j < this.radial; j++) {
          const a = j / this.radial * Math.PI * 2;
          const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
          const v = p.clone().addScaledVector(n, r);
          const k = (i * this.radial + j) * 3;
          this.positions[k] = v.x;
          this.positions[k + 1] = v.y;
          this.positions[k + 2] = v.z;
        }
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.computeVertexNormals();
    }
  }

  class Giraffe {
    constructor(cfg) {
      this.cfg = cfg;
      this.root = new THREE.Group();
      this.root.rotation.order = 'YXZ';
      scene.add(this.root);
      this.gap = cfg.gap || 0;
      this.stride = ROUTE_LENGTH / Math.max(1, Math.round(ROUTE_LENGTH / cfg.stride));
      this.coatTexture = makeCoatTexture(cfg.seed, cfg.calf);
      this.coat = new THREE.MeshStandardMaterial({ map: this.coatTexture, roughness: 0.93 });
      this.legCoat = new THREE.MeshStandardMaterial({
        map: this.coatTexture, color: cfg.calf ? 0xf3d7a7 : 0xe2c28f, roughness: 0.96
      });
      this.cream = new THREE.MeshStandardMaterial({ color: cfg.calf ? 0xd9b77e : 0xcda66c, roughness: 1 });
      this.dark = new THREE.MeshStandardMaterial({ color: 0x352a20, roughness: 0.88 });
      this.muzzleMat = new THREE.MeshStandardMaterial({ color: cfg.calf ? 0x6c5540 : 0x51463a, roughness: 0.92 });
      this.eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x090b09, roughness: 0.08, clearcoat: 1 });
      this.glintMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
      this.hoofMat = new THREE.MeshStandardMaterial({ color: 0x282722, roughness: 0.72 });
      this.bodyParts = [];
      this.addBodyPart(new THREE.Vector3(0, cfg.bodyY, 0), cfg.bodyScale, this.coat, -0.075);
      this.addBodyPart(new THREE.Vector3(0, cfg.bodyY + 0.28, cfg.bodyScale.z * 0.52),
        new THREE.Vector3(cfg.bodyScale.x * 0.96, cfg.bodyScale.y * 1.02, cfg.bodyScale.z * 0.55), this.coat, -0.04);
      this.addBodyPart(new THREE.Vector3(0, cfg.bodyY - 0.06, -cfg.bodyScale.z * 0.58),
        new THREE.Vector3(cfg.bodyScale.x * 0.94, cfg.bodyScale.y * 0.90, cfg.bodyScale.z * 0.53), this.coat, 0.03);
      this.addBodyPart(new THREE.Vector3(0, cfg.bodyY - cfg.bodyScale.y * 0.67, -0.03),
        new THREE.Vector3(cfg.bodyScale.x * 0.78, cfg.bodyScale.y * 0.30, cfg.bodyScale.z * 0.76), this.cream, 0);

      this.neckTube = new NeckTube(this.coat);
      this.root.add(this.neckTube.mesh);
      this.mane = [];
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(BOX, this.dark);
        m.scale.set(cfg.calf ? 0.045 : 0.065, cfg.calf ? 0.09 : 0.13, cfg.calf ? 0.035 : 0.05);
        m.castShadow = true;
        this.root.add(m);
        this.mane.push(m);
      }

      this.head = new THREE.Group();
      this.root.add(this.head);
      const w = cfg.headWidth, h = cfg.headHeight, L = cfg.noseLength;
      ellipsoid(this.head, new THREE.Vector3(0, 0, L * 0.30), new THREE.Vector3(w, h, L * 0.43), this.coat);
      ellipsoid(this.head, new THREE.Vector3(0, -h * 0.25, L * 0.77), new THREE.Vector3(w * 0.86, h * 0.55, L * 0.27), this.muzzleMat);
      this.jaw = new THREE.Group();
      this.jaw.position.set(0, -h * 0.42, L * 0.40);
      this.head.add(this.jaw);
      ellipsoid(this.jaw, new THREE.Vector3(0, 0, L * 0.16), new THREE.Vector3(w * 0.76, h * 0.27, L * 0.40), this.cream, true);
      const mouthLine = new THREE.Mesh(BOX, this.dark);
      mouthLine.position.set(0, -h * 0.30, L * 0.94);
      mouthLine.scale.set(w * 0.92, 0.018, 0.025);
      this.head.add(mouthLine);
      this.ears = [];
      for (const side of [-1, 1]) {
        ellipsoid(this.head, new THREE.Vector3(side * w * 0.87, h * 0.20, L * 0.37),
          new THREE.Vector3(w * 0.18, h * 0.18, w * 0.18), this.eyeMat, true);
        ellipsoid(this.head, new THREE.Vector3(side * w * 1.01, h * 0.25, L * 0.40),
          new THREE.Vector3(0.012, 0.012, 0.012), this.glintMat, true);
        ellipsoid(this.head, new THREE.Vector3(side * w * 0.34, -h * 0.18, L * 0.98),
          new THREE.Vector3(w * 0.10, h * 0.07, 0.018), this.dark, true);
        const ear = new THREE.Group();
        ear.position.set(side * w * 0.72, h * 0.58, -L * 0.03);
        this.head.add(ear);
        const earMesh = ellipsoid(ear, new THREE.Vector3(side * cfg.earLength * 0.42, 0, 0),
          new THREE.Vector3(cfg.earLength * 0.55, h * 0.22, w * 0.40), this.coat, true);
        earMesh.rotation.z = side * 0.08;
        ear.userData.side = side;
        this.ears.push(ear);
        const ox = side * w * 0.46;
        const oy = h * 0.72;
        const oz = -L * 0.10;
        const stalkTop = new THREE.Vector3(ox * 1.08, oy + cfg.ossiconeLength, oz - 0.025);
        const stalk = new THREE.Mesh(SEGMENT, this.cream);
        setSegment(stalk, new THREE.Vector3(ox, oy, oz), stalkTop, cfg.calf ? 0.035 : 0.042);
        stalk.castShadow = true;
        this.head.add(stalk);
        ellipsoid(this.head, stalkTop, new THREE.Vector3(
          cfg.calf ? 0.072 : 0.09, cfg.calf ? 0.065 : 0.085, cfg.calf ? 0.072 : 0.09), this.dark, true);
      }

      this.legs = [];
      const defs = [
        { x: -cfg.legX, z: cfg.frontZ, front: true, offset: 0.00 },
        { x:  cfg.legX, z: cfg.frontZ, front: true, offset: 0.50 },
        { x: -cfg.legX, z: cfg.hindZ,  front: false, offset: 0.75 },
        { x:  cfg.legX, z: cfg.hindZ,  front: false, offset: 0.25 }
      ];
      defs.forEach((d, index) => {
        const leg = { ...d, index, upper: new THREE.Mesh(SEGMENT, this.coat), lower: new THREE.Mesh(SEGMENT, this.legCoat) };
        leg.upper.castShadow = leg.lower.castShadow = true;
        leg.upper.receiveShadow = leg.lower.receiveShadow = true;
        this.root.add(leg.upper, leg.lower);
        leg.hipJoint = ellipsoid(this.root, new THREE.Vector3(), new THREE.Vector3(1, 1, 1), this.coat, true);
        leg.knee = ellipsoid(this.root, new THREE.Vector3(), new THREE.Vector3(1, 1, 1), this.coat, true);
        leg.fetlock = ellipsoid(this.root, new THREE.Vector3(), new THREE.Vector3(1, 1, 1), this.cream, true);
        leg.hoof = new THREE.Group();
        this.root.add(leg.hoof);
        const hw = cfg.hoofWidth;
        for (const side of [-1, 1]) {
          const toe = new THREE.Mesh(BOX, this.hoofMat);
          toe.position.set(side * hw * 0.24, 0, 0.025);
          toe.scale.set(hw * 0.45, cfg.hoofHeight, cfg.hoofLength);
          toe.castShadow = true;
          leg.hoof.add(toe);
        }
        this.legs.push(leg);
      });

      this.tailSegments = [new THREE.Mesh(SEGMENT, this.coat), new THREE.Mesh(SEGMENT, this.coat)];
      this.tailSegments.forEach(m => { m.castShadow = true; this.root.add(m); });
      this.tailTuft = ellipsoid(this.root, new THREE.Vector3(), new THREE.Vector3(
        cfg.calf ? 0.07 : 0.10, cfg.calf ? 0.16 : 0.24, cfg.calf ? 0.07 : 0.10), this.dark, true);
      this.mouthWorld = new THREE.Vector3();
      this.bodyQuat = new THREE.Quaternion();
      this.bodyCenter = new THREE.Vector3();
    }

    addBodyPart(position, scale, material, rotX) {
      const mesh = ellipsoid(this.root, position, scale, material);
      const baseQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0));
      this.bodyParts.push({ mesh, position: position.clone(), baseQuat });
    }

    bodyTransform(p) {
      const c = this.cfg;
      return p.clone().sub(new THREE.Vector3(0, c.bodyY, 0)).applyQuaternion(this.bodyQuat).add(this.bodyCenter);
    }

    anchor(travel, leg) {
      const pose = routePose(ROUTE_START + travel - this.gap);
      const forward = new THREE.Vector3(Math.sin(pose.heading), 0, Math.cos(pose.heading));
      const side = new THREE.Vector3(Math.cos(pose.heading), 0, -Math.sin(pose.heading));
      const ahead = this.stride * this.cfg.stance * 0.5;
      const p = pose.p.clone().addScaledVector(forward, leg.z + ahead).addScaledVector(side, leg.x);
      p.y = groundMax(p.x, p.z, this.cfg.hoofWidth * 0.6, this.cfg.hoofLength * 0.55) + 0.012;
      return p;
    }

    footTarget(leg, travel, moving, stumble) {
      const q = travel / this.stride + leg.offset;
      const cycle = Math.floor(q);
      const phase = q - cycle;
      const s0 = (cycle - leg.offset) * this.stride;
      const a0 = this.anchor(s0, leg);
      let world, swing = 0;
      if (phase <= this.cfg.stance) {
        world = a0;
      } else {
        const a1 = this.anchor(s0 + this.stride, leg);
        const u = (phase - this.cfg.stance) / (1 - this.cfg.stance);
        const e = u * u * (3 - 2 * u);
        world = a0.clone().lerp(a1, e);
        swing = Math.sin(Math.PI * u);
        let lift = this.cfg.stepHeight * swing * moving;
        if (this.cfg.calf && leg.index === 1) lift *= 1 - stumble * 0.72;
        world.y += lift;
      }
      world.y = Math.max(world.y, groundMax(world.x, world.z, this.cfg.hoofWidth * 0.6, this.cfg.hoofLength * 0.55) + 0.012);
      const local = world.sub(this.root.position).applyAxisAngle(Y_AXIS, -this.root.rotation.y);
      return { local, swing };
    }

    solveLeg(leg, hip, ankle) {
      const c = this.cfg;
      const delta = ankle.clone().sub(hip);
      const distance = clamp(delta.length(), 0.05, c.upperLength + c.lowerLength - 0.008);
      const dir = delta.normalize();
      const a = (c.upperLength ** 2 - c.lowerLength ** 2 + distance ** 2) / (2 * distance);
      const h = Math.sqrt(Math.max(0, c.upperLength ** 2 - a ** 2));
      const pole = new THREE.Vector3(0, 0, leg.front ? 1 : -1);
      pole.addScaledVector(dir, -pole.dot(dir));
      if (pole.lengthSq() < 0.0001) pole.set(0, 0, 1);
      pole.normalize();
      return hip.clone().addScaledVector(dir, a).addScaledVector(pole, h);
    }

    solveNeck(base, control, target) {
      const lengths = [this.cfg.neckLength * 0.34, this.cfg.neckLength * 0.33, this.cfg.neckLength * 0.33];
      const total = lengths[0] + lengths[1] + lengths[2];
      const targetDir = target.clone().sub(base);
      if (targetDir.length() > total * 0.995) target = base.clone().add(targetDir.normalize().multiplyScalar(total * 0.995));
      const pts = [base.clone()];
      for (let i = 1; i < 3; i++) {
        const u = i / 3, v = 1 - u;
        pts.push(base.clone().multiplyScalar(v * v).add(control.clone().multiplyScalar(2 * v * u)).add(target.clone().multiplyScalar(u * u)));
      }
      pts.push(target.clone());
      for (let iteration = 0; iteration < 8; iteration++) {
        pts[3].copy(target);
        for (let i = 2; i >= 0; i--) {
          const d = pts[i].clone().sub(pts[i + 1]).normalize();
          pts[i].copy(pts[i + 1]).addScaledVector(d, lengths[i]);
        }
        pts[0].copy(base);
        for (let i = 0; i < 3; i++) {
          const d = pts[i + 1].clone().sub(pts[i]).normalize();
          pts[i + 1].copy(pts[i]).addScaledVector(d, lengths[i]);
        }
      }
      pts[3].copy(target);
      return pts;
    }

    sampleNeck(points, u) {
      const f = clamp(u, 0, 0.9999) * 3;
      const i = Math.floor(f);
      return points[i].clone().lerp(points[i + 1], f - i);
    }

    update(t, travel, drink, stumble, speed, eastBlend) {
      const c = this.cfg;
      const pose = routePose(ROUTE_START + travel - this.gap);
      let heading = pose.heading;
      if (!c.calf) heading = mixAngle(heading, Math.PI / 2, eastBlend);
      if (c.calf) heading += stumble * Math.sin((t - 10.8) * 4.2) * 0.075;
      this.root.position.set(pose.p.x, groundHeight(pose.p.x, pose.p.z) + 0.018, pose.p.z);
      this.root.rotation.set(0, heading, 0);
      const moving = smooth(0.04, 0.48, Math.abs(speed));
      const phase = travel / this.stride * Math.PI * 2;
      const bob = Math.sin(phase * 2) * (c.calf ? 0.022 : 0.032) * moving;
      const pitch = Math.sin(phase) * 0.012 * moving + stumble * (0.20 + 0.035 * Math.sin(t * 5));
      const roll = stumble * Math.sin((t - 10.8) * 3.4) * 0.27;
      const drop = stumble * 0.18;
      this.bodyQuat.setFromEuler(new THREE.Euler(pitch, 0, roll, 'XYZ'));
      this.bodyCenter.set(0, c.bodyY + bob - drop, 0);
      for (const part of this.bodyParts) {
        part.mesh.position.copy(this.bodyTransform(part.position));
        part.mesh.quaternion.copy(this.bodyQuat).multiply(part.baseQuat);
      }

      for (const leg of this.legs) {
        const foot = this.footTarget(leg, travel, moving, stumble);
        const sole = foot.local;
        const ankle = sole.clone().add(new THREE.Vector3(0, c.hoofHeight, 0));
        const hip = this.bodyTransform(new THREE.Vector3(leg.x, c.hipY, leg.z));
        const knee = this.solveLeg(leg, hip, ankle);
        setSegment(leg.upper, hip, knee, c.upperRadius);
        setSegment(leg.lower, knee, ankle, c.lowerRadius);
        leg.hipJoint.position.copy(hip);
        leg.hipJoint.scale.setScalar(c.upperRadius * 1.13);
        leg.knee.position.copy(knee);
        leg.knee.scale.set(c.upperRadius * 0.88, c.upperRadius * 0.82, c.upperRadius * 0.90);
        leg.fetlock.position.copy(ankle);
        leg.fetlock.scale.setScalar(c.lowerRadius * 0.82);
        leg.hoof.position.set(sole.x, sole.y + c.hoofHeight * 0.5, sole.z);
        leg.hoof.rotation.set(-foot.swing * 0.16 * moving, 0, 0);
      }

      const base = c.neckBase.clone();
      const standingHead = c.headOrigin.clone();
      if (c.calf) {
        standingHead.y -= stumble * 0.24;
        standingHead.z += stumble * 0.10;
      }
      const standingDir = new THREE.Vector3(0, c.calf ? 0.06 : 0.10, 1).normalize();
      let headOrigin = standingHead;
      let headDir = standingDir;
      let control = c.neckControl.clone();
      if (!c.calf && drink > 0) {
        const drinkingDir = new THREE.Vector3(0, -0.78, 0.63).normalize();
        const nose = new THREE.Vector3(0, WATER_Y - this.root.position.y - 0.018, c.drinkReach);
        const drinkingHead = nose.clone().addScaledVector(drinkingDir, -c.noseLength);
        headOrigin = standingHead.clone().lerp(drinkingHead, drink);
        headDir = standingDir.clone().lerp(drinkingDir, drink).normalize();
        control = c.neckControl.clone().lerp(c.drinkControl, drink);
      }
      if (c.calf && stumble > 0) {
        headDir.y -= stumble * 0.48;
        headDir.normalize();
      }
      const neutralNeck = this.solveNeck(base, control, headOrigin);
      const neck = neutralNeck.map(p => this.bodyTransform(p));
      this.neckTube.update(neck, c.neckRadius);
      for (let i = 0; i < this.mane.length; i++) {
        const p = this.neckTube.curve.getPointAt((i + 0.5) / this.mane.length);
        p.z -= c.neckRadius * 0.70;
        p.y += 0.025;
        this.mane[i].position.copy(p);
        this.mane[i].quaternion.copy(this.bodyQuat);
        this.mane[i].rotateX(-0.22);
      }
      this.head.position.copy(neck[3]);
      const hq = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, headDir);
      this.head.quaternion.copy(this.bodyQuat).multiply(hq);
      this.jaw.rotation.x = drink * (0.13 + Math.sin(t * 8.0) * 0.055) + stumble * 0.12;
      this.ears.forEach((ear, i) => {
        const side = ear.userData.side;
        ear.rotation.z = side * (0.18 + Math.sin(t * Math.PI * 2 / LOOP * 3 + i) * 0.055) + stumble * side * 0.18;
        ear.rotation.x = Math.sin(t * Math.PI * 2 / LOOP * 2 + i * 2) * 0.045;
      });

      const tailBase = c.tailBase.clone();
      const swish = Math.sin(t * Math.PI * 2 / LOOP * 2 + (c.calf ? 1.4 : 0)) * c.tailLength * 0.15 +
        stumble * Math.sin(t * 12) * 0.18;
      const tailMid = tailBase.clone().add(new THREE.Vector3(swish * 0.35, -c.tailLength * 0.52, -c.tailLength * 0.14));
      const tailEnd = tailBase.clone().add(new THREE.Vector3(swish, -c.tailLength * 0.94, -c.tailLength * 0.24));
      const tb = this.bodyTransform(tailBase), tm = this.bodyTransform(tailMid), te = this.bodyTransform(tailEnd);
      setSegment(this.tailSegments[0], tb, tm, c.calf ? 0.032 : 0.045);
      setSegment(this.tailSegments[1], tm, te, c.calf ? 0.024 : 0.033);
      this.tailTuft.position.copy(te);
      this.tailTuft.quaternion.copy(this.bodyQuat);
      this.root.updateMatrixWorld(true);
      this.mouthWorld.copy(this.head.localToWorld(new THREE.Vector3(0, -c.headHeight * 0.32, c.noseLength * 0.97)));
    }
  }

  const mother = new Giraffe({
    seed: 712367, calf: false, gap: 0, stride: 2.35, stance: 0.69,
    bodyY: 2.85, bodyScale: new THREE.Vector3(0.60, 0.68, 1.30),
    hipY: 2.62, frontZ: 0.88, hindZ: -0.88, legX: 0.43,
    upperLength: 1.45, lowerLength: 1.40, upperRadius: 0.17, lowerRadius: 0.11,
    hoofWidth: 0.25, hoofLength: 0.34, hoofHeight: 0.16, stepHeight: 0.28,
    neckBase: new THREE.Vector3(0, 3.28, 0.92), headOrigin: new THREE.Vector3(0, 5.75, 1.65),
    neckControl: new THREE.Vector3(0, 4.65, 1.45), drinkControl: new THREE.Vector3(0, 1.95, 1.82),
    neckLength: 3.10, neckRadius: 0.30, drinkReach: 2.65,
    headWidth: 0.27, headHeight: 0.30, noseLength: 1.05, earLength: 0.38, ossiconeLength: 0.38,
    tailBase: new THREE.Vector3(0, 3.05, -1.25), tailLength: 1.25
  });
  const calf = new Giraffe({
    seed: 991827, calf: true, gap: 0, stride: 1.40, stance: 0.66,
    bodyY: 1.30, bodyScale: new THREE.Vector3(0.40, 0.48, 0.78),
    hipY: 1.20, frontZ: 0.52, hindZ: -0.52, legX: 0.28,
    upperLength: 0.72, lowerLength: 0.68, upperRadius: 0.11, lowerRadius: 0.073,
    hoofWidth: 0.17, hoofLength: 0.23, hoofHeight: 0.11, stepHeight: 0.19,
    neckBase: new THREE.Vector3(0, 1.58, 0.52), headOrigin: new THREE.Vector3(0, 2.62, 0.88),
    neckControl: new THREE.Vector3(0, 2.15, 0.78), drinkControl: new THREE.Vector3(),
    neckLength: 1.45, neckRadius: 0.20, drinkReach: 0,
    headWidth: 0.24, headHeight: 0.25, noseLength: 0.80, earLength: 0.29, ossiconeLength: 0.22,
    tailBase: new THREE.Vector3(0, 1.43, -0.75), tailLength: 0.72
  });

  // Water: all waves and expanding touch rings are evaluated procedurally in the shader.
  const rippleData = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0));
  const waterUniforms = { uTime: { value: 0 }, uRipples: { value: rippleData } };
  const waterGeo = new THREE.PlaneGeometry(11.2, 8.6, 120, 96);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: waterUniforms,
    vertexShader: `
      uniform float uTime;
      uniform vec4 uRipples[8];
      varying vec2 vLocal;
      varying vec3 vWorld;
      varying float vWave;
      void main(){
        vec3 p = position;
        float wt = uTime * 0.31415926535;
        float wave = sin(p.x * 1.7 + wt * 2.0) * 0.004 + sin(p.z * 2.1 - wt * 3.0) * 0.003;
        for(int i = 0; i < 8; i++){
          vec2 delta = p.xz - uRipples[i].xy;
          float dist = length(delta);
          float age = uTime - uRipples[i].z;
          float valid = step(0.0, age) * step(age, 3.4) * step(0.001, uRipples[i].w);
          float radius = age * 1.05;
          float ring = exp(-abs(dist - radius) * 5.0) * exp(-age * 0.72) * valid;
          wave += sin(dist * 20.0 - age * 10.0) * ring * 0.032 * uRipples[i].w;
        }
        p.y += wave;
        vLocal = p.xz;
        vWave = wave;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vLocal;
      varying vec3 vWorld;
      varying float vWave;
      void main(){
        vec2 q = vLocal / vec2(5.35, 4.05);
        float a = atan(q.y, q.x);
        float shore = 1.0 + 0.045 * sin(a * 3.0 + 0.7) + 0.025 * sin(a * 7.0 - 1.2) + 0.015 * cos(a * 11.0);
        float r = length(q) / shore;
        if(r > 1.13) discard;
        float edge = 1.0 - smoothstep(1.01, 1.13, r);
        float wt = uTime * 0.31415926535;
        float nx = sin(vLocal.x * 3.2 + wt * 2.0) * 0.035 + sin(vLocal.y * 5.1 - wt * 3.0) * 0.018;
        float nz = cos(vLocal.y * 3.7 - wt * 2.0) * 0.035 + cos(vLocal.x * 4.3 + wt) * 0.015;
        nx += vWave * 2.2;
        nz += vWave * 1.7;
        vec3 n = normalize(vec3(nx, 1.0, nz));
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
        vec3 deep = vec3(0.025, 0.090, 0.075);
        vec3 skyRef = vec3(0.20, 0.32, 0.34);
        vec3 col = mix(deep, skyRef, 0.12 + fresnel * 0.48);
        vec3 sunDir = normalize(vec3(-0.45, 0.72, 0.32));
        float glint = pow(max(dot(reflect(-sunDir, n), viewDir), 0.0), 95.0);
        col += vec3(1.0, 0.78, 0.46) * glint * 0.85;
        col += vec3(0.32, 0.48, 0.43) * min(abs(vWave) * 9.0, 0.30);
        float murk = sin(vLocal.x * 0.7 + sin(vLocal.y * 0.9)) * sin(vLocal.y * 0.8 - vLocal.x * 0.3);
        col *= 0.94 + murk * 0.06;
        col = mix(col, vec3(0.12, 0.15, 0.09), smoothstep(0.78, 1.08, r) * 0.45);
        gl_FragColor = vec4(col, (0.91 + fresnel * 0.07) * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  water.position.y = WATER_Y;
  water.renderOrder = 2;
  scene.add(water);
  let rippleCursor = 0;
  function addRipple(x, z, t, strength = 1) {
    rippleData[rippleCursor].set(x, z, t, strength);
    rippleCursor = (rippleCursor + 1) % rippleData.length;
  }
  function clearRipples() {
    rippleData.forEach(r => r.set(0, 0, -100, 0));
    rippleCursor = 0;
  }

  class Drips {
    constructor() {
      this.mesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 7, 5),
        new THREE.MeshPhysicalMaterial({ color: 0xc4e5e5, transparent: true, opacity: 0.76, roughness: 0.12, clearcoat: 1 }),
        72
      );
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = false;
      scene.add(this.mesh);
      this.particles = Array.from({ length: 72 }, () => ({ active: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }));
      this.emitCarry = 0;
      this.touchCarry = 0;
      this.dummy = new THREE.Object3D();
      this.rnd = randomSource(66721);
      this.hideAll();
    }
    hideAll() {
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      for (let i = 0; i < 72; i++) this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    reset() {
      this.particles.forEach(p => p.active = false);
      this.emitCarry = this.touchCarry = 0;
      this.hideAll();
      clearRipples();
    }
    spawn(mouth) {
      const p = this.particles.find(p => !p.active);
      if (!p) return;
      p.active = true;
      p.life = 0;
      p.p.copy(mouth).add(new THREE.Vector3((this.rnd() - 0.5) * 0.05, -0.025, (this.rnd() - 0.5) * 0.05));
      p.v.set((this.rnd() - 0.5) * 0.16, 0.10 + this.rnd() * 0.22, (this.rnd() - 0.5) * 0.16);
    }
    update(dt, t, mouth, drink) {
      if (drink > 0.93 && t > 4.8 && t < 7.9) {
        this.touchCarry -= dt;
        if (this.touchCarry <= 0) {
          addRipple(mouth.x, mouth.z, t, 1.0);
          this.touchCarry = 0.30;
        }
      } else this.touchCarry = 0;
      if (t > 7.35 && t < 8.85 && drink > 0.015 && drink < 0.995) {
        this.emitCarry += dt * 24;
        while (this.emitCarry >= 1) {
          this.spawn(mouth);
          this.emitCarry -= 1;
        }
      } else this.emitCarry = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.active) {
          p.life += dt;
          p.v.y -= 4.9 * dt;
          p.p.addScaledVector(p.v, dt);
          const er = Math.sqrt((p.p.x / 5.35) ** 2 + (p.p.z / 4.05) ** 2);
          if (p.p.y <= WATER_Y && er < 1.13 && p.v.y < 0) {
            addRipple(p.p.x, p.p.z, t, 0.55);
            p.active = false;
          } else if (p.p.y <= groundHeight(p.p.x, p.p.z) || p.life > 2.8) p.active = false;
        }
        if (p.active) {
          this.dummy.position.copy(p.p);
          this.dummy.scale.set(0.018, 0.035 + Math.min(0.035, Math.abs(p.v.y) * 0.012), 0.018);
        } else {
          this.dummy.position.set(0, -100, 0);
          this.dummy.scale.setScalar(0);
        }
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  const drips = new Drips();

  // Savanna detail is instanced and generated from fixed seeds.
  const rnd = randomSource(202503);
  const grassGeo = new THREE.BufferGeometry();
  const grassPositions = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const bx = (rnd() - 0.5) * 0.18, bz = (rnd() - 0.5) * 0.18;
    const dx = Math.cos(a), dz = Math.sin(a);
    const w = 0.018 + rnd() * 0.018, h = 0.55 + rnd() * 0.45;
    grassPositions.push(
      bx - dz * w, 0, bz + dx * w,
      bx + dz * w, 0, bz - dx * w,
      bx + dx * 0.14, h, bz + dz * 0.14
    );
  }
  grassGeo.setAttribute('position', new THREE.Float32BufferAttribute(grassPositions, 3));
  grassGeo.computeVertexNormals();
  const grass = new THREE.InstancedMesh(grassGeo, new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, side: THREE.DoubleSide
  }), 2800);
  const dummy = new THREE.Object3D();
  let grassCount = 0;
  for (let i = 0; i < 7200 && grassCount < 2800; i++) {
    const x = (rnd() - 0.5) * 50, z = (rnd() - 0.5) * 50;
    const r = pondRadius(x, z);
    if (r < 1.22 || rnd() < 0.20) continue;
    dummy.position.set(x, groundHeight(x, z), z);
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
    const s = 0.24 + rnd() * 0.52;
    dummy.scale.set(s * (0.7 + rnd() * 0.5), s, s * (0.7 + rnd() * 0.5));
    dummy.updateMatrix();
    grass.setMatrixAt(grassCount, dummy.matrix);
    tmpColor.setHSL(0.10 + rnd() * 0.055, 0.34 + rnd() * 0.20, 0.30 + rnd() * 0.20);
    grass.setColorAt(grassCount, tmpColor);
    grassCount++;
  }
  grass.count = grassCount;
  grass.receiveShadow = true;
  grass.castShadow = false;
  scene.add(grass);

  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }), 150);
  for (let i = 0; i < 150; i++) {
    let x, z, r;
    do {
      x = (rnd() - 0.5) * 35; z = (rnd() - 0.5) * 35;
      r = pondRadius(x, z);
    } while (r < 1.03);
    const s = 0.045 + rnd() * 0.16;
    dummy.position.set(x, groundHeight(x, z) + s * 0.35, z);
    dummy.rotation.set(rnd() * 2, rnd() * 3, rnd() * 2);
    dummy.scale.set(s * (1 + rnd()), s * 0.65, s * (0.8 + rnd() * 0.7));
    dummy.updateMatrix();
    stones.setMatrixAt(i, dummy.matrix);
    tmpColor.setHSL(0.09, 0.10 + rnd() * 0.12, 0.26 + rnd() * 0.20);
    stones.setColorAt(i, tmpColor);
  }
  stones.castShadow = stones.receiveShadow = true;
  scene.add(stones);

  const reedMat = new THREE.MeshStandardMaterial({ color: 0x66713c, roughness: 1 });
  const reedHeadMat = new THREE.MeshStandardMaterial({ color: 0x59452b, roughness: 1 });
  for (let clump = 0; clump < 34; clump++) {
    const a = rnd() * Math.PI * 2;
    const r = 1.04 + rnd() * 0.16;
    const shore = shoreFactor(a);
    const cx = Math.cos(a) * 5.15 * r * shore, cz = Math.sin(a) * 3.95 * r * shore;
    for (let j = 0; j < 5; j++) {
      const x = cx + (rnd() - 0.5) * 0.42, z = cz + (rnd() - 0.5) * 0.42;
      const y = groundHeight(x, z), h = 0.35 + rnd() * 0.55;
      const lean = new THREE.Vector3((rnd() - 0.5) * 0.14, h, (rnd() - 0.5) * 0.14);
      staticBranch(scene, new THREE.Vector3(x, y, z), new THREE.Vector3(x, y, z).add(lean), 0.012, 0.006, reedMat);
      if (j % 2 === 0) ellipsoid(scene, new THREE.Vector3(x, y, z).add(lean), new THREE.Vector3(0.025, 0.09, 0.025), reedHeadMat, true);
    }
  }

  function acacia(x, z, scale, seed) {
    const rr = randomSource(seed);
    const group = new THREE.Group();
    group.position.set(x, groundHeight(x, z), z);
    group.scale.setScalar(scale);
    scene.add(group);
    const bark = new THREE.MeshStandardMaterial({ color: 0x4b3825, roughness: 1 });
    const leafMats = [0x3f4c32, 0x4b5836, 0x35452f, 0x596440, 0x46533a].map(color =>
      new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: false }));
    const canopyGeo = new THREE.IcosahedronGeometry(1, 2);
    const cp = canopyGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const f = 1 + 0.075 * Math.sin(x * 13 + z * 9) * Math.cos(y * 11 - z * 7);
      cp.setXYZ(i, x * f, y * f, z * f);
    }
    canopyGeo.computeVertexNormals();
    const base = new THREE.Vector3(0, 0, 0);
    const fork = new THREE.Vector3((rr() - 0.5) * 0.42, 2.45, (rr() - 0.5) * 0.42);
    staticBranch(group, base, fork, 0.20, 0.12, bark);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + rr() * 0.35;
      const end = new THREE.Vector3(Math.cos(a) * (1.45 + rr() * 0.85), 3.35 + rr() * 0.65, Math.sin(a) * (1.35 + rr() * 0.80));
      staticBranch(group, fork, end, 0.10, 0.028, bark);
      for (let k = 0; k < 4; k++) {
        const p = end.clone().add(new THREE.Vector3((rr() - 0.5) * 1.25, 0.12 + rr() * 0.32, (rr() - 0.5) * 1.15));
        const crown = ellipsoid(group, p,
          new THREE.Vector3(0.80 + rr() * 0.55, 0.26 + rr() * 0.18, 0.75 + rr() * 0.50),
          leafMats[(i + k) % leafMats.length]);
        crown.geometry = canopyGeo;
      }
    }
  }
  acacia(-12.5, -7.5, 1.15, 81);
  acacia(11.5, -8.5, 1.35, 82);
  acacia(15.5, 1.5, 0.85, 83);
  acacia(-14.0, 9.0, 0.82, 84);
  acacia(3.0, -15.0, 1.25, 85);

  const motePositions = new Float32Array(100 * 3);
  for (let i = 0; i < 100; i++) {
    motePositions[i * 3] = (rnd() - 0.5) * 28;
    motePositions[i * 3 + 1] = 0.5 + rnd() * 6;
    motePositions[i * 3 + 2] = (rnd() - 0.5) * 24;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    color: 0xffe2ac, size: 0.025, transparent: true, opacity: 0.42, depthWrite: false
  }));
  scene.add(motes);

  // Mouse/touch orbit, with no visible controls or overlays.
  const orbit = { theta: 0.76, phi: 1.29, radius: 21.0, target: new THREE.Vector3(-0.4, 2.15, 0) };
  let dragging = false, lastX = 0, lastY = 0;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    orbit.theta -= (e.clientX - lastX) * 0.005;
    orbit.phi = clamp(orbit.phi - (e.clientY - lastY) * 0.004, 0.42, 1.43);
    lastX = e.clientX; lastY = e.clientY;
  });
  canvas.addEventListener('pointerup', e => {
    dragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointercancel', () => dragging = false);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    orbit.radius = clamp(orbit.radius * Math.exp(e.deltaY * 0.001), 9.5, 34);
  }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  function updateCamera() {
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
      orbit.target.y + orbit.radius * Math.cos(orbit.phi),
      orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);
  }
  updateCamera();
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  });

  function stumbleAmount(t) {
    if (t < 10.8 || t > 14.2) return 0;
    if (t < 11.55) return smooth(10.8, 11.55, t);
    if (t < 12.35) return 1;
    return 1 - smooth(12.35, 14.2, t);
  }

  const start = performance.now();
  let previousNow = start;
  let previousT = 0;
  function animate(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - previousNow) / 1000));
    previousNow = now;
    const t = ((now - start) / 1000) % LOOP;
    if (t < previousT) drips.reset();
    const travel = motherTravel(t);
    const speed = (motherTravel(Math.min(LOOP, t + 0.025)) - motherTravel(Math.max(0, t - 0.025))) / 0.05;
    const drink = smooth(4.25, 5.35, t) * (1 - smooth(7.35, 8.65, t));
    const eastBlend = smooth(2.3, 3.8, t) * (1 - smooth(9.0, 10.3, t));
    const stumble = stumbleAmount(t);
    mother.update(t, travel, drink, 0, speed, eastBlend);
    calf.update(t, travel - CALF_GAP, 0, stumble, speed, 0);
    waterUniforms.uTime.value = t;
    drips.update(dt, t, mother.mouthWorld, drink);
    motes.rotation.y = Math.sin(t * Math.PI * 2 / LOOP) * 0.025;
    motes.position.y = Math.sin(t * Math.PI * 2 / LOOP * 2) * 0.08;
    updateCamera();
    renderer.render(scene, camera);
    previousT = t;
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
})();
