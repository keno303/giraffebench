/* Everything in the scene is generated here. No image, model, or animation assets are loaded. */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const LOOP = 20;
  const WATER_Y = 0.035;
  const WATER_RX = 2.25;
  const WATER_RZ = 1.75;
  const UP = new THREE.Vector3(0, 1, 0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const mod = (n, m) => ((n % m) + m) % m;
  function seeded(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = seeded(81472);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xaabfba);
  scene.fog = new THREE.FogExp2(0xb9c3ae, 0.018);

  const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.08, 90);
  camera.position.set(-7.7, 4.15, 6.3);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(-1.85, 1.55, -1.55);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 4.2;
  controls.maxDistance = 27;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minPolarAngle = 0.16;
  controls.enablePan = true;
  controls.update();

  const hemi = new THREE.HemisphereLight(0xd9eced, 0x725334, 0.82);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2ae, 1.45);
  sun.position.set(-7, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 35;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xabc8cf, 0.38);
  fill.position.set(8, 5, -8);
  scene.add(fill);

  // A procedural sky dome, including the sun's soft disc.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(55, 32, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { sunDir: { value: sun.position.clone().normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vDir; uniform vec3 sunDir;
        void main(){
          float h=clamp(vDir.y*.5+.5,0.,1.);
          vec3 horizon=vec3(.77,.75,.61);
          vec3 zenith=vec3(.25,.48,.61);
          vec3 col=mix(horizon,zenith,pow(h,.62));
          float sundot=max(dot(normalize(vDir),sunDir),0.);
          col+=vec3(1.,.66,.30)*pow(sundot,180.)*1.4;
          col+=vec3(1.,.72,.43)*pow(sundot,12.)*.14;
          gl_FragColor=vec4(col,1.);
        }`
    })
  );
  scene.add(sky);

  function shoreFactor(angle) {
    return 1 + 0.045 * Math.sin(angle * 3 + 0.7) + 0.026 * Math.sin(angle * 7 - 1.2);
  }
  function waterRadius(x, z) {
    const ex = x / WATER_RX;
    const ez = z / WATER_RZ;
    const a = Math.atan2(ez, ex);
    return Math.sqrt(ex * ex + ez * ez) / shoreFactor(a);
  }
  function baseGround(x, z) {
    return 0.10 * Math.sin(x * 0.63 + 0.4) * Math.cos(z * 0.48 - 0.3)
      + 0.055 * Math.sin(z * 1.21 + x * 0.29)
      + 0.027 * Math.cos(x * 1.72 - z * 0.81);
  }
  function groundHeight(x, z) {
    const r = waterRadius(x, z);
    const base = baseGround(x, z);
    if (r >= 1.1) return base;
    const cut = smooth(0.77, 1.1, r);
    return mix(WATER_Y - 0.32, base + 0.085, cut);
  }
  function groundNormal(x, z) {
    const e = 0.025;
    const dx = groundHeight(x - e, z) - groundHeight(x + e, z);
    const dz = groundHeight(x, z - e) - groundHeight(x, z + e);
    return new THREE.Vector3(dx, e * 2, dz).normalize();
  }

  function makeSandTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const image = ctx.createImageData(256, 256);
    const r = seeded(9982);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = 180 + Math.floor(r() * 55);
      image.data[i] = n;
      image.data[i + 1] = n - 5;
      image.data[i + 2] = n - 16;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 900; i++) {
      const v = 90 + r() * 90;
      ctx.fillStyle = `rgba(${v},${v * .88},${v * .65},.22)`;
      ctx.beginPath();
      ctx.arc(r() * 256, r() * 256, 0.3 + r() * 1.2, 0, TAU);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  function makeGround() {
    const size = 38;
    const seg = 180;
    const positions = [], colors = [], uvs = [], indices = [];
    const dry = new THREE.Color(0x967545);
    const wet = new THREE.Color(0x51432f);
    const pale = new THREE.Color(0xad8d54);
    for (let iz = 0; iz <= seg; iz++) {
      for (let ix = 0; ix <= seg; ix++) {
        const x = (ix / seg - 0.5) * size;
        const z = (iz / seg - 0.5) * size;
        const y = groundHeight(x, z);
        positions.push(x, y, z);
        uvs.push(ix / seg, iz / seg);
        const r = waterRadius(x, z);
        const moisture = 1 - smooth(0.98, 1.32, r);
        const variation = 0.5 + 0.5 * Math.sin(x * 2.7 + z * 1.9) * Math.cos(z * 3.1);
        const c = dry.clone().lerp(pale, variation * 0.18).lerp(wet, moisture * 0.84);
        colors.push(c.r, c.g, c.b);
      }
    }
    for (let z = 0; z < seg; z++) {
      for (let x = 0; x < seg; x++) {
        const a = z * (seg + 1) + x;
        const b = a + 1;
        const c = a + seg + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({
      map: makeSandTexture(), vertexColors: true, roughness: 0.97, metalness: 0
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  makeGround();

  // Animated water: small wind waves plus expanding rings at muzzle/droplet contacts.
  const rippleData = Array.from({ length: 10 }, () => new THREE.Vector4(999, 999, -100, 0));
  let rippleCursor = 0;
  const waterGeometry = new THREE.CircleGeometry(1, 160);
  waterGeometry.rotateX(-Math.PI / 2);
  const wp = waterGeometry.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i), z = wp.getZ(i);
    const a = Math.atan2(z, x);
    const f = shoreFactor(a);
    wp.setXYZ(i, x * WATER_RX * f, 0, z * WATER_RZ * f);
  }
  waterGeometry.computeVertexNormals();
  const waterMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uCamera: { value: camera.position },
      uSun: { value: sun.position.clone().normalize() },
      uRipples: { value: rippleData }
    },
    vertexShader: `
      varying vec3 vWorld; varying vec2 vUv;
      void main(){
        vUv=uv; vec4 world=modelMatrix*vec4(position,1.);
        vWorld=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      precision highp float;
      varying vec3 vWorld; varying vec2 vUv;
      uniform float uTime; uniform vec3 uCamera; uniform vec3 uSun;
      uniform vec4 uRipples[10];
      void main(){
        vec2 p=vWorld.xz;
        float dx=.022*cos(p.x*5.2+uTime*1.1)+.012*cos((p.x+p.y)*8.7-uTime*.8);
        float dz=.018*cos(p.y*6.1-uTime*.9)+.010*cos((p.x-p.y)*9.3+uTime*.7);
        float rings=0.;
        for(int i=0;i<10;i++){
          float age=uTime-uRipples[i].z;
          if(age>0. && age<4.){
            float d=distance(p,uRipples[i].xy);
            float front=age*.43;
            float envelope=exp(-pow((d-front)*7.5,2.))*exp(-age*.55)*uRipples[i].w;
            float wave=sin((d-front)*45.)*envelope;
            vec2 dir=normalize(p-uRipples[i].xy+vec2(.0001));
            dx+=dir.x*wave*.11; dz+=dir.y*wave*.11; rings+=abs(wave)*.12;
          }
        }
        vec3 N=normalize(vec3(-dx,1.,-dz));
        vec3 V=normalize(uCamera-vWorld);
        float fres=pow(1.-max(dot(N,V),0.),3.);
        float edge=clamp(length(vUv-.5)*2.,0.,1.);
        vec3 deep=vec3(.055,.19,.18);
        vec3 shallow=vec3(.25,.37,.27);
        vec3 sky=vec3(.48,.65,.66);
        vec3 col=mix(deep,shallow,edge*.55);
        col=mix(col,sky,.25+fres*.52);
        vec3 H=normalize(V+uSun);
        float spec=pow(max(dot(N,H),0.),180.);
        col+=vec3(1.,.83,.54)*spec*2.2+vec3(.36,.49,.39)*rings;
        float alpha=.83+fres*.12;
        gl_FragColor=vec4(col,alpha);
      }`
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.position.y = WATER_Y;
  water.renderOrder = 2;
  scene.add(water);
  const rippleVisuals = [];
  let visualRippleCursor = 0;
  for (let i = 0; i < 14; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: 0xc5ddd0, transparent: true, opacity: 0, depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 80), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = WATER_Y + .006;
    ring.visible = false;
    ring.renderOrder = 4;
    scene.add(ring);
    rippleVisuals.push(ring);
  }
  function addRipple(x, z, time, strength) {
    if (waterRadius(x, z) > 1.06) return;
    rippleData[rippleCursor].set(x, z, time, strength);
    rippleCursor = (rippleCursor + 1) % rippleData.length;
    const ring = rippleVisuals[visualRippleCursor];
    visualRippleCursor = (visualRippleCursor + 1) % rippleVisuals.length;
    ring.position.x = x;
    ring.position.z = z;
    ring.userData.started = time;
    ring.userData.strength = strength;
    ring.visible = true;
  }
  function updateRippleVisuals(t) {
    for (const ring of rippleVisuals) {
      if (!ring.visible) continue;
      const age = t - ring.userData.started;
      if (age < 0 || age > 3.2) {
        ring.visible = false;
        continue;
      }
      const radius = .035 + age * .43;
      ring.scale.setScalar(radius);
      ring.material.opacity = (1 - age / 3.2) * .34 * ring.userData.strength;
    }
  }

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x33271b, roughness: 1 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x2e4026, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x3d4d29, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x263820, roughness: 1 })
  ];
  const unitSphere = new THREE.SphereGeometry(1, 20, 14);
  function shadowMesh(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  function ellipsoid(parent, material, position, scale, geometry) {
    const mesh = shadowMesh(new THREE.Mesh(geometry || unitSphere, material));
    mesh.position.copy(position);
    mesh.scale.copy(scale);
    parent.add(mesh);
    return mesh;
  }
  function branchBetween(parent, a, b, r0, r1, material) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const mesh = shadowMesh(new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 7), material));
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
    parent.add(mesh);
    return mesh;
  }
  function makeAcacia(x, z, scale, seed) {
    const r = seeded(seed);
    const tree = new THREE.Group();
    tree.position.set(x, groundHeight(x, z), z);
    tree.scale.setScalar(scale);
    scene.add(tree);
    const top = new THREE.Vector3((r() - .5) * .3, 3.4, 0);
    branchBetween(tree, new THREE.Vector3(), top, .22, .10, barkMat);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + r() * .35;
      const start = new THREE.Vector3(0, 2.2 + r() * .9, 0);
      const end = new THREE.Vector3(Math.cos(a) * (1.15 + r()), 3.65 + r() * .45, Math.sin(a) * (1.0 + r() * .8));
      branchBetween(tree, start, end, .09, .025, barkMat);
      const canopy = ellipsoid(tree, leafMats[i % 3], end, new THREE.Vector3(1.35 + r() * .55, .35 + r() * .18, 1.0 + r() * .4));
      canopy.rotation.y = r() * TAU;
    }
    ellipsoid(tree, leafMats[1], new THREE.Vector3(0, 3.85, 0), new THREE.Vector3(1.65, .42, 1.3));
  }
  makeAcacia(6.8, -5.8, 1.08, 12);
  makeAcacia(10.2, -1.5, 0.82, 34);
  makeAcacia(-9.8, -4.8, 1.05, 65);
  makeAcacia(1.4, 10.5, 0.72, 89);
  makeAcacia(-10.5, -7.8, .8, 105);

  function makeGrass() {
    const g = new THREE.BufferGeometry();
    const verts = [], norms = [];
    for (let b = 0; b < 4; b++) {
      const a = b * Math.PI / 4;
      const dx = Math.cos(a) * .055, dz = Math.sin(a) * .055;
      verts.push(-dx, 0, -dz, dx, 0, dz, dx * 1.7 + .05, .55 + b * .055, dz * 1.7);
      verts.push(-dx, 0, -dz, dx * 1.7 + .05, .55 + b * .055, dz * 1.7, -dx * .2 + .07, .32, -dz * .2);
      for (let k = 0; k < 6; k++) norms.push(0, .35, 1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
    const m = new THREE.MeshStandardMaterial({ color: 0x8c8750, roughness: 1, side: THREE.DoubleSide });
    const count = 950;
    const inst = new THREE.InstancedMesh(g, m, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const color = new THREE.Color();
    let placed = 0;
    while (placed < count) {
      const x = (rand() - .5) * 28;
      const z = (rand() - .5) * 26;
      if (waterRadius(x, z) < 1.17 || rand() < .12) continue;
      pos.set(x, groundHeight(x, z), z);
      q.setFromAxisAngle(UP, rand() * TAU);
      const s = .35 + rand() * .95;
      scl.set(s * (.7 + rand() * .5), s, s);
      matrix.compose(pos, q, scl);
      inst.setMatrixAt(placed, matrix);
      color.setHSL(.13 + rand() * .045, .25 + rand() * .18, .32 + rand() * .18);
      inst.setColorAt(placed, color);
      placed++;
    }
    scene.add(inst);
  }
  makeGrass();

  function makeStonesAndReeds() {
    const rockMats = [
      new THREE.MeshStandardMaterial({ color: 0x504638, roughness: .96 }),
      new THREE.MeshStandardMaterial({ color: 0x68543c, roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0x3d3931, roughness: .95 })
    ];
    for (let i = 0; i < 62; i++) {
      const a = rand() * TAU;
      const r = 1.02 + rand() * .25;
      const x = Math.cos(a) * WATER_RX * r * shoreFactor(a);
      const z = Math.sin(a) * WATER_RZ * r * shoreFactor(a);
      const s = .035 + Math.pow(rand(), 2) * .19;
      const rock = shadowMesh(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), rockMats[i % 3]));
      rock.position.set(x, groundHeight(x, z) + s * .25, z);
      rock.scale.set(s * (1 + rand()), s * (.45 + rand() * .4), s * (.8 + rand()));
      rock.rotation.set(rand(), rand() * TAU, rand());
      scene.add(rock);
    }
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x677143, roughness: 1 });
    for (let i = 0; i < 44; i++) {
      const a = (i < 23 ? .1 : 2.8) + (rand() - .5) * .65;
      const r = 1.0 + rand() * .12;
      const x = Math.cos(a) * WATER_RX * r;
      const z = Math.sin(a) * WATER_RZ * r;
      const h = .35 + rand() * .65;
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(.008, .016, h, 5), reedMat);
      reed.position.set(x, groundHeight(x, z) + h * .5, z);
      reed.rotation.z = (rand() - .5) * .18;
      reed.castShadow = true;
      scene.add(reed);
    }
  }
  makeStonesAndReeds();

  function makeCoat(seed, calf) {
    const r = seeded(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const ctx = c.getContext('2d');
    ctx.fillStyle = calf ? '#dfbd79' : '#d8b16c';
    ctx.fillRect(0, 0, 1024, 1024);
    const cells = calf ? 10 : 9;
    const step = 1024 / cells;
    for (let gy = -1; gy <= cells; gy++) {
      for (let gx = -1; gx <= cells; gx++) {
        const cx = (gx + .5) * step + (r() - .5) * step * .5;
        const cy = (gy + .5) * step + (r() - .5) * step * .5;
        const n = 7 + Math.floor(r() * 4);
        const points = [];
        for (let k = 0; k < n; k++) {
          const a = k / n * TAU + (r() - .5) * .18;
          const rad = step * (.32 + r() * .14);
          points.push([cx + Math.cos(a) * rad * (1 + r() * .22), cy + Math.sin(a) * rad * (1 + r() * .2)]);
        }
        const light = r();
        const red = Math.floor((calf ? 160 : 126) + light * (calf ? 36 : 40));
        const green = Math.floor((calf ? 82 : 65) + light * 30);
        const blue = Math.floor((calf ? 35 : 30) + light * 19);
        ctx.fillStyle = `rgb(${red},${green},${blue})`;
        ctx.beginPath();
        ctx.moveTo((points[0][0] + points[n - 1][0]) / 2, (points[0][1] + points[n - 1][1]) / 2);
        for (let k = 0; k < n; k++) {
          const p = points[k], next = points[(k + 1) % n];
          ctx.quadraticCurveTo(p[0], p[1], (p[0] + next[0]) / 2, (p[1] + next[1]) / 2);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(80,42,22,${calf ? .08 : .16})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    for (let i = 0; i < 22000; i++) {
      const a = r() * .055;
      ctx.fillStyle = r() > .5 ? `rgba(255,238,190,${a})` : `rgba(48,26,14,${a})`;
      ctx.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  function torsoGeometry(c) {
    const rings = 28, around = 36;
    const p = [], uv = [], idx = [];
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      const z = (u - .5) * c.bodyLength;
      const shape = Math.pow(Math.sin(Math.PI * u), .32);
      const front = smooth(.35, .85, u);
      const rx = c.bodyWidth * shape * (1 + .06 * Math.sin(u * Math.PI * 3));
      const ry = c.bodyHeight * shape * (1 + front * .09);
      const cy = c.bodyY + (u - .5) * c.backSlope + front * .055;
      for (let j = 0; j <= around; j++) {
        const v = j / around;
        const a = v * TAU;
        p.push(Math.cos(a) * rx, cy + Math.sin(a) * ry, z);
        uv.push(v * 1.4, u * 1.15);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < around; j++) {
        const a = i * (around + 1) + j;
        const b = a + around + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function downSegment(parent, length, topRadius, bottomRadius, material) {
    const g = new THREE.CylinderGeometry(bottomRadius, topRadius, length, 12, 3);
    const mesh = shadowMesh(new THREE.Mesh(g, material));
    mesh.position.y = -length * .5;
    parent.add(mesh);
    return mesh;
  }
  function upNeckSegment(parent, length, bottomRadius, topRadius, material) {
    const g = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 16, 5);
    const mesh = shadowMesh(new THREE.Mesh(g, material));
    mesh.position.y = length * .5;
    parent.add(mesh);
    ellipsoid(parent, material, new THREE.Vector3(), new THREE.Vector3(bottomRadius, bottomRadius * .8, bottomRadius));
    return mesh;
  }

  function makePath(keys) {
    return function (time) {
      const t = mod(time, LOOP);
      let i = keys.length - 1;
      for (let k = 0; k < keys.length; k++) {
        const next = (k + 1) % keys.length;
        const end = next === 0 ? LOOP : keys[next].t;
        if (t >= keys[k].t && t < end) { i = k; break; }
      }
      const n = keys.length;
      const k0 = (i - 1 + n) % n, k1 = i, k2 = (i + 1) % n, k3 = (i + 2) % n;
      const p0 = keys[k0], p1 = keys[k1], p2 = keys[k2], p3 = keys[k3];
      if (Math.abs(p1.x - p2.x) < 1e-7 && Math.abs(p1.z - p2.z) < 1e-7) {
        return new THREE.Vector3(p1.x, 0, p1.z);
      }
      let t0 = p0.t, t1 = p1.t, t2 = p2.t, t3 = p3.t;
      if (k0 > k1) t0 -= LOOP;
      if (k2 < k1) t2 += LOOP;
      if (k3 < k2 % n && !(k2 === 0 && k3 === 1)) t3 += LOOP;
      if (k3 < k2) t3 += LOOP;
      while (t3 <= t2) t3 += LOOP;
      const tt = t < t1 ? t + LOOP : t;
      const dt = t2 - t1;
      const u = clamp((tt - t1) / dt, 0, 1);
      const u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
      const m1x = (p2.x - p0.x) / (t2 - t0) * dt;
      const m1z = (p2.z - p0.z) / (t2 - t0) * dt;
      const m2x = (p3.x - p1.x) / (t3 - t1) * dt;
      const m2z = (p3.z - p1.z) / (t3 - t1) * dt;
      return new THREE.Vector3(
        h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
        0,
        h00 * p1.z + h10 * m1z + h01 * p2.z + h11 * m2z
      );
    };
  }

  const motherPath = makePath([
    { t: 0, x: -2.8, z: -3.2 },
    { t: 3.8, x: -2.55, z: -2.05 },
    { t: 9.0, x: -2.55, z: -2.05 },
    { t: 12.0, x: -2.65, z: .10 },
    { t: 13.5, x: -3.5, z: .75 },
    { t: 15.0, x: -4.3, z: .10 },
    { t: 16.5, x: -4.4, z: -1.8 },
    { t: 17.7, x: -3.9, z: -3.4 },
    { t: 18.7, x: -2.8, z: -4.2 }
  ]);
  const calfPath = makePath([
    { t: 0, x: -3.72, z: -5.5 },
    { t: 4.6, x: -3.58, z: -4.18 },
    { t: 9.8, x: -3.58, z: -4.18 },
    { t: 12.0, x: -3.62, z: -2.3 },
    { t: 13.4, x: -5.2, z: -1.7 },
    { t: 14.2, x: -6.4, z: -.3 },
    { t: 15.8, x: -6.4, z: -2.0 },
    { t: 16.8, x: -5.9, z: -3.6 },
    { t: 17.8, x: -5.2, z: -5.1 },
    { t: 18.9, x: -3.72, z: -6.2 }
  ]);

  const MOTHER = {
    bodyY: 2.18, bodyLength: 1.92, bodyWidth: .49, bodyHeight: .54, backSlope: -.13,
    foreZ: .68, hindZ: -.70, legX: .34,
    foreHipY: 2.23, foreL1: .99, foreL2: .94, foreP: .32, hoofH: .14,
    hindHipY: 2.12, hindL1: .90, hindL2: .87, hindP: .31,
    legRadius: .105, neckBaseY: 2.43, neckBaseZ: .64,
    neck1: .98, neck2: .87, neckR: .255,
    neutralY: 1.52, neutralZ: .70,
    headScale: 1, stride: .97, stepHeight: .16, duty: .72,
    drinkX: .95, drinkZ: 1.43
  };
  const CALF = {
    bodyY: 1.35, bodyLength: 1.28, bodyWidth: .345, bodyHeight: .405, backSlope: -.045,
    foreZ: .43, hindZ: -.45, legX: .235,
    foreHipY: 1.39, foreL1: .65, foreL2: .58, foreP: .19, hoofH: .09,
    hindHipY: 1.32, hindL1: .61, hindL2: .54, hindP: .18,
    legRadius: .073, neckBaseY: 1.56, neckBaseZ: .40,
    neck1: .49, neck2: .43, neckR: .17,
    neutralY: .67, neutralZ: .38,
    headScale: .69, stride: .62, stepHeight: .105, duty: .72,
    drinkX: 0, drinkZ: 0
  };

  class Giraffe {
    constructor(config, path, isCalf) {
      this.c = config;
      this.path = path;
      this.isCalf = isCalf;
      this.group = new THREE.Group();
      this.group.rotation.order = 'YXZ';
      scene.add(this.group);
      this.body = new THREE.Group();
      this.body.rotation.order = 'YXZ';
      this.group.add(this.body);
      this.heading = 0;
      this.distance = isCalf ? .24 : 0;
      this.previousPosition = path(0);
      this.legs = [];
      this.mouthPosition = new THREE.Vector3();
      this.drink = 0;
      this.spread = 0;

      const coat = makeCoat(isCalf ? 39017 : 17591, isCalf);
      this.coatMat = new THREE.MeshStandardMaterial({ map: coat, roughness: .84, metalness: 0 });
      const plainColor = isCalf ? 0xc99a57 : 0xb88b4e;
      this.plainMat = new THREE.MeshStandardMaterial({ color: plainColor, roughness: .9 });
      this.darkMat = new THREE.MeshStandardMaterial({ color: isCalf ? 0x51412c : 0x3d3024, roughness: .88 });
      this.muzzleMat = new THREE.MeshStandardMaterial({ color: isCalf ? 0x806449 : 0x66513c, roughness: .82 });
      this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x100d09, roughness: .16, metalness: .05 });
      this.hoofMat = new THREE.MeshStandardMaterial({ color: 0x302d27, roughness: .72 });

      this.buildTorso();
      this.buildLegs();
      this.buildNeckAndHead();
      this.buildTail();
      this.reset(0);
    }

    buildTorso() {
      const c = this.c;
      const torso = shadowMesh(new THREE.Mesh(torsoGeometry(c), this.coatMat));
      this.body.add(torso);
      ellipsoid(this.body, this.coatMat,
        new THREE.Vector3(0, c.bodyY + .15, c.foreZ * .72),
        new THREE.Vector3(c.bodyWidth * .87, c.bodyHeight * .83, c.bodyLength * .25));
      ellipsoid(this.body, this.coatMat,
        new THREE.Vector3(0, c.bodyY - .03, c.hindZ * .9),
        new THREE.Vector3(c.bodyWidth * .91, c.bodyHeight * .87, c.bodyLength * .24));
      // A lighter belly and a small brisket keep the barrel from reading as a simple ellipsoid.
      ellipsoid(this.body, this.plainMat,
        new THREE.Vector3(0, c.bodyY - c.bodyHeight * .61, -.03),
        new THREE.Vector3(c.bodyWidth * .71, c.bodyHeight * .33, c.bodyLength * .35));
      ellipsoid(this.body, this.coatMat,
        new THREE.Vector3(0, c.bodyY - .20, c.foreZ + .05),
        new THREE.Vector3(c.bodyWidth * .65, c.bodyHeight * .69, c.bodyLength * .19));
    }

    buildLegs() {
      const c = this.c;
      const defs = [
        { name: 'foreLeft', fore: true, side: -1, offset: 0 },
        { name: 'hindLeft', fore: false, side: -1, offset: .15 },
        { name: 'foreRight', fore: true, side: 1, offset: .50 },
        { name: 'hindRight', fore: false, side: 1, offset: .65 }
      ];
      for (const d of defs) {
        const L1 = d.fore ? c.foreL1 : c.hindL1;
        const L2 = d.fore ? c.foreL2 : c.hindL2;
        const P = d.fore ? c.foreP : c.hindP;
        const hipY = d.fore ? c.foreHipY : c.hindHipY;
        const z = d.fore ? c.foreZ : c.hindZ;
        const hip = new THREE.Object3D();
        hip.rotation.order = 'YXZ';
        hip.position.set(d.side * c.legX, hipY, z);
        this.body.add(hip);
        const r = c.legRadius * (d.fore ? 1 : 1.08);
        ellipsoid(hip, this.coatMat, new THREE.Vector3(), new THREE.Vector3(r * 1.28, r * 1.5, r * 1.32));
        downSegment(hip, L1, r * 1.14, r * .69, this.coatMat);
        const knee = new THREE.Object3D();
        knee.position.y = -L1;
        hip.add(knee);
        ellipsoid(knee, this.plainMat, new THREE.Vector3(), new THREE.Vector3(r * .79, r * .82, r * .8));
        downSegment(knee, L2, r * .67, r * .40, this.coatMat);
        const ankle = new THREE.Object3D();
        ankle.position.y = -L2;
        knee.add(ankle);
        ellipsoid(ankle, this.plainMat, new THREE.Vector3(0, -.025, 0), new THREE.Vector3(r * .51, r * .66, r * .55));
        downSegment(ankle, P, r * .43, r * .40, this.plainMat);
        const hoof = new THREE.Group();
        hoof.position.y = -P - c.hoofH * .5;
        ankle.add(hoof);
        for (const split of [-1, 1]) {
          const hg = new THREE.CylinderGeometry(r * .48, r * .59, c.hoofH, 8, 1);
          const hm = shadowMesh(new THREE.Mesh(hg, this.hoofMat));
          hm.position.x = split * r * .29;
          hm.scale.z = 1.32;
          hoof.add(hm);
        }
        const leg = {
          ...d, hip, knee, ankle, hoof, L1, L2, P,
          anchor: new THREE.Vector3(), swingStart: new THREE.Vector3(), airTarget: new THREE.Vector3(),
          swinging: false, manualSwing: false, manualU: 0, phaseAdjust: 0, settle: 0, prevStance: true
        };
        this.legs.push(leg);
      }
    }

    buildNeckAndHead() {
      const c = this.c;
      this.neckBase = new THREE.Object3D();
      this.neckBase.position.set(0, c.neckBaseY, c.neckBaseZ);
      this.body.add(this.neckBase);
      this.neck1 = new THREE.Object3D();
      this.neck1.rotation.order = 'YXZ';
      this.neckBase.add(this.neck1);
      upNeckSegment(this.neck1, c.neck1, c.neckR, c.neckR * .73, this.coatMat);
      this.neck2 = new THREE.Object3D();
      this.neck2.rotation.order = 'YXZ';
      this.neck2.position.y = c.neck1;
      this.neck1.add(this.neck2);
      upNeckSegment(this.neck2, c.neck2, c.neckR * .75, c.neckR * .49, this.coatMat);
      this.head = new THREE.Object3D();
      this.head.position.y = c.neck2;
      this.neck2.add(this.head);
      const s = c.headScale;
      ellipsoid(this.head, this.coatMat, new THREE.Vector3(0, .015 * s, .04 * s), new THREE.Vector3(.205 * s, .215 * s, .30 * s));
      ellipsoid(this.head, this.coatMat, new THREE.Vector3(0, -.035 * s, .29 * s), new THREE.Vector3(.158 * s, .15 * s, .29 * s));
      ellipsoid(this.head, this.muzzleMat, new THREE.Vector3(0, -.085 * s, .485 * s), new THREE.Vector3(.153 * s, .117 * s, .17 * s));
      this.lowerJaw = ellipsoid(this.head, this.muzzleMat, new THREE.Vector3(0, -.145 * s, .38 * s), new THREE.Vector3(.135 * s, .065 * s, .24 * s));
      for (const side of [-1, 1]) {
        const eye = ellipsoid(this.head, this.eyeMat, new THREE.Vector3(side * .183 * s, .075 * s, .13 * s), new THREE.Vector3(.047 * s, .052 * s, .039 * s));
        const glintMat = new THREE.MeshBasicMaterial({ color: 0xf4e5c7 });
        ellipsoid(eye, glintMat, new THREE.Vector3(side * .65, .4, .55), new THREE.Vector3(.16, .16, .12), new THREE.SphereGeometry(1, 8, 6));
        const nostril = ellipsoid(this.head, this.eyeMat, new THREE.Vector3(side * .095 * s, -.055 * s, .585 * s), new THREE.Vector3(.034 * s, .022 * s, .018 * s));
        nostril.rotation.x = .25;
        const ear = new THREE.Object3D();
        ear.position.set(side * .16 * s, .13 * s, -.12 * s);
        ear.rotation.z = side * -.48;
        ear.rotation.y = side * .25;
        this.head.add(ear);
        const earMesh = ellipsoid(ear, this.coatMat, new THREE.Vector3(side * .13 * s, .06 * s, 0), new THREE.Vector3(.19 * s, .065 * s, .09 * s));
        earMesh.rotation.z = side * .35;
        ellipsoid(ear, this.muzzleMat, new THREE.Vector3(side * .14 * s, .072 * s, .012 * s), new THREE.Vector3(.125 * s, .035 * s, .065 * s));
        if (side < 0) this.earLeft = ear; else this.earRight = ear;
        const horn = new THREE.Object3D();
        horn.position.set(side * .082 * s, .18 * s, -.055 * s);
        horn.rotation.z = side * -.08;
        this.head.add(horn);
        const hornLen = (this.isCalf ? .12 : .245) * s;
        const hm = shadowMesh(new THREE.Mesh(new THREE.CylinderGeometry(.027 * s, .039 * s, hornLen, 8), this.plainMat));
        hm.position.y = hornLen * .5;
        horn.add(hm);
        ellipsoid(horn, this.darkMat, new THREE.Vector3(0, hornLen, 0), new THREE.Vector3(.052 * s, .055 * s, .05 * s));
      }
      this.mouth = new THREE.Object3D();
      this.mouth.position.set(0, -.145 * s, .59 * s);
      this.head.add(this.mouth);
    }

    buildTail() {
      const c = this.c;
      this.tail = new THREE.Object3D();
      this.tail.position.set(0, c.bodyY + .11, -c.bodyLength * .49);
      this.tail.rotation.x = -.32;
      this.body.add(this.tail);
      const len = this.isCalf ? .55 : .88;
      const r = this.isCalf ? .022 : .031;
      const tailMesh = shadowMesh(new THREE.Mesh(new THREE.CylinderGeometry(r * .65, r, len, 7), this.plainMat));
      tailMesh.position.y = -len * .5;
      this.tail.add(tailMesh);
      ellipsoid(this.tail, this.darkMat, new THREE.Vector3(0, -len - .07, 0), new THREE.Vector3(r * 2.3, this.isCalf ? .13 : .19, r * 2.1));
    }

    nominalFoot(leg, spread) {
      const extra = leg.fore ? spread * (this.isCalf ? 0 : .47) : 0;
      const local = new THREE.Vector3(leg.side * (this.c.legX + extra), 0, leg.fore ? this.c.foreZ : this.c.hindZ);
      const p = this.group.localToWorld(local);
      p.y = groundHeight(p.x, p.z);
      return p;
    }

    reset(t) {
      const p = this.path(t);
      this.group.position.set(p.x, groundHeight(p.x, p.z) + .035, p.z);
      this.heading = 0;
      this.group.rotation.y = 0;
      this.distance = this.isCalf ? .24 : 0;
      this.previousPosition.copy(p);
      this.body.position.set(0, 0, 0);
      this.body.rotation.set(0, 0, 0);
      this.group.updateMatrixWorld(true);
      for (const leg of this.legs) {
        leg.anchor.copy(this.nominalFoot(leg, 0));
        leg.swingStart.copy(leg.anchor);
        leg.airTarget.copy(leg.anchor);
        leg.swinging = false;
        leg.manualSwing = false;
        leg.manualU = 0;
        leg.phaseAdjust = 0;
        leg.settle = 0;
        leg.prevStance = true;
      }
    }

    solveLeg(leg, base, normal) {
      const target = base.clone().addScaledVector(normal, leg.P + this.c.hoofH);
      this.body.updateWorldMatrix(true, false);
      const v = this.body.worldToLocal(target).sub(leg.hip.position);
      let d = v.length();
      const maxD = (leg.L1 + leg.L2) * .994;
      if (d > maxD) v.multiplyScalar(maxD / d);
      d = Math.min(d, maxD);
      d = Math.max(d, Math.abs(leg.L1 - leg.L2) + .002);
      const yaw = Math.atan2(v.x, v.z);
      const radial = Math.hypot(v.x, v.z);
      const alpha = Math.atan2(-radial, -v.y);
      const beta = Math.acos(clamp((leg.L1 * leg.L1 + d * d - leg.L2 * leg.L2) / (2 * leg.L1 * d), -1, 1));
      const interior = Math.acos(clamp((leg.L1 * leg.L1 + leg.L2 * leg.L2 - d * d) / (2 * leg.L1 * leg.L2), -1, 1));
      const bend = Math.PI - interior;
      leg.hip.rotation.y = yaw;
      leg.hip.rotation.x = alpha + beta;
      leg.hip.rotation.z = 0;
      leg.knee.rotation.x = -bend;
      leg.hip.updateWorldMatrix(true, true);
      const qGround = new THREE.Quaternion().setFromUnitVectors(UP, normal);
      const qDesired = qGround.multiply(this.group.quaternion.clone());
      const qParent = leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion());
      leg.ankle.quaternion.copy(qParent.invert().multiply(qDesired));
      leg.ankle.updateWorldMatrix(true, true);
    }

    safeStepTarget(leg, nominal, candidate) {
      const maxReach = (leg.L1 + leg.L2) * .965;
      const hip = leg.hip.getWorldPosition(new THREE.Vector3());
      const reaches = (p) => {
        const ankle = p.clone().addScaledVector(groundNormal(p.x, p.z), leg.P + this.c.hoofH);
        return hip.distanceTo(ankle) <= maxReach;
      };
      if (reaches(candidate)) return candidate;
      let low = 0, high = 1;
      for (let i = 0; i < 7; i++) {
        const u = (low + high) * .5;
        const test = nominal.clone().lerp(candidate, u);
        test.y = groundHeight(test.x, test.z);
        if (reaches(test)) low = u; else high = u;
      }
      const safe = nominal.clone().lerp(candidate, low);
      safe.y = groundHeight(safe.x, safe.z);
      return safe;
    }

    updateLegs(t, dt, speed) {
      const c = this.c;
      const moving = speed > .018;
      const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      for (const leg of this.legs) {
        const phase = mod(this.distance / c.stride + leg.offset + leg.phaseAdjust, 1);
        let stance = phase < c.duty;
        let base;
        let end = this.nominalFoot(leg, this.spread);

        // A turn can carry the body farther than a distance-only gait anticipates.
        // Unweight early, take a short recovery step, and only then move the anchor.
        if (moving && stance && !leg.swinging && !leg.manualSwing) {
          const anchorNormal = groundNormal(leg.anchor.x, leg.anchor.z);
          const ankleTarget = leg.anchor.clone().addScaledVector(anchorNormal, leg.P + c.hoofH);
          const reach = leg.hip.getWorldPosition(new THREE.Vector3()).distanceTo(ankleTarget) / (leg.L1 + leg.L2);
          if (reach > .95) {
            leg.manualSwing = true;
            leg.manualU = 0;
            leg.swingStart.copy(leg.anchor);
            leg.swinging = true;
          }
        }

        if (leg.manualSwing) {
          leg.manualU = clamp(leg.manualU + dt / (this.isCalf ? .26 : .30), 0, 1);
          const u = leg.manualU;
          const nominal = end.clone();
          end.addScaledVector(forward, c.stride * .20);
          end.y = groundHeight(end.x, end.z);
          end = this.safeStepTarget(leg, nominal, end);
          base = leg.swingStart.clone().lerp(end, u * u * (3 - 2 * u));
          base.y = groundHeight(base.x, base.z) + Math.sin(Math.PI * u) * c.stepHeight * .85;
          leg.airTarget.copy(end);
          if (u >= 1) {
            leg.anchor.copy(end);
            leg.manualSwing = false;
            leg.swinging = false;
            leg.phaseAdjust = .04 - this.distance / c.stride - leg.offset;
            stance = true;
          }
        } else if (moving) {
          leg.settle = 0;
          if (stance) {
            if (leg.swinging || !leg.prevStance) {
              const landing = this.safeStepTarget(leg, end, leg.airTarget.clone());
              leg.anchor.copy(landing);
              leg.airTarget.copy(landing);
            }
            leg.swinging = false;
            base = leg.anchor.clone();
          } else {
            if (!leg.swinging) {
              leg.swingStart.copy(leg.anchor);
              leg.swinging = true;
            }
            const u = clamp((phase - c.duty) / (1 - c.duty), 0, 1);
            const nominal = end.clone();
            end.addScaledVector(forward, c.stride * .43);
            end.y = groundHeight(end.x, end.z);
            end = this.safeStepTarget(leg, nominal, end);
            const e = u * u * (3 - 2 * u);
            base = leg.swingStart.clone().lerp(end, e);
            base.y = groundHeight(base.x, base.z) + Math.sin(Math.PI * u) * c.stepHeight;
            leg.airTarget.copy(end);
          }
        } else if (leg.swinging) {
          leg.settle += dt / .42;
          const u = clamp(leg.settle, 0, 1);
          base = leg.swingStart.clone().lerp(leg.airTarget, u * u * (3 - 2 * u));
          base.y = groundHeight(base.x, base.z) + Math.sin(Math.PI * u) * c.stepHeight;
          if (u >= 1) {
            const landing = this.safeStepTarget(leg, this.nominalFoot(leg, this.spread), leg.airTarget.clone());
            leg.anchor.copy(landing);
            leg.airTarget.copy(landing);
            base.copy(landing);
            leg.swinging = false;
          }
        } else {
          base = leg.anchor.clone();
        }
        leg.prevStance = stance;
        // During the stumble one hoof unweights vertically and returns to the same spot.
        if (this.isCalf && leg.name === 'foreRight' && t > 2.30 && t < 2.94) {
          const u = (t - 2.30) / .64;
          base.y += Math.sin(Math.PI * u) * .19;
        }
        this.solveLeg(leg, base, groundNormal(base.x, base.z));
      }
    }

    solveNeck(target) {
      const c = this.c;
      const L1 = c.neck1, L2 = c.neck2;
      let d = target.length();
      const maxD = (L1 + L2) * .997;
      if (d > maxD) target.multiplyScalar(maxD / d);
      d = Math.min(d, maxD);
      d = Math.max(d, Math.abs(L1 - L2) + .01);
      const yaw = Math.atan2(target.x, target.z);
      const radial = Math.hypot(target.x, target.z);
      const alpha = Math.atan2(radial, target.y);
      const beta = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const interior = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
      const bend = Math.PI - interior;
      this.neck1.rotation.y = yaw;
      this.neck1.rotation.x = alpha - beta;
      this.neck2.rotation.x = bend;
    }

    updateHead(t) {
      const c = this.c;
      const drink = this.isCalf ? 0 : smooth(4.45, 5.65, t) * (1 - smooth(7.45, 8.95, t));
      this.drink = drink;
      const stumble = this.isCalf ? smooth(2.04, 2.48, t) * (1 - smooth(2.90, 3.48, t)) : 0;
      this.group.updateMatrixWorld(true);
      const neutralAttach = this.body.localToWorld(new THREE.Vector3(0, c.neckBaseY + c.neutralY, c.neckBaseZ + c.neutralZ));
      const headYaw = (this.isCalf ? -.10 : 0) + drink * .62 + stumble * Math.sin(t * 19) * .14;
      const headPitch = .07 + drink * 1.12 + stumble * .18;
      const groupQ = this.group.quaternion.clone();
      const headWorldQ = groupQ.clone()
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, headYaw))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), headPitch));
      const mouthLocal = new THREE.Vector3(0, -.145 * c.headScale, .59 * c.headScale);
      const neutralMuzzle = neutralAttach.clone().add(mouthLocal.clone().applyQuaternion(headWorldQ));
      let desiredMuzzle = neutralMuzzle;
      if (!this.isCalf) {
        const waterTarget = this.group.localToWorld(new THREE.Vector3(c.drinkX, WATER_Y - this.group.position.y - .018, c.drinkZ));
        desiredMuzzle = neutralMuzzle.clone().lerp(waterTarget, drink);
      }
      const attach = desiredMuzzle.clone().sub(mouthLocal.clone().applyQuaternion(headWorldQ));
      const localAttach = this.body.worldToLocal(attach);
      const target = localAttach.sub(this.neckBase.position);
      this.solveNeck(target);
      this.neckBase.updateWorldMatrix(true, true);
      const parentQ = this.head.parent.getWorldQuaternion(new THREE.Quaternion());
      this.head.quaternion.copy(parentQ.invert().multiply(headWorldQ));
      this.head.updateWorldMatrix(true, true);
      this.mouth.getWorldPosition(this.mouthPosition);
      this.lowerJaw.rotation.x = drink * (.06 + .035 * Math.sin(t * 8));
      const earWiggle = Math.sin(t * TAU / LOOP * 7 + (this.isCalf ? 1.3 : 0)) * .065;
      this.earLeft.rotation.x = earWiggle + stumble * .18;
      this.earRight.rotation.x = -earWiggle - stumble * .12;
    }

    update(t, dt, other) {
      const c = this.c;
      const p = this.path(t);
      if (other) {
        const away = p.clone().sub(other.group.position);
        away.y = 0;
        const d = away.length();
        if (d < 2.02 && d > .001) p.addScaledVector(away.normalize(), 2.02 - d);
      }
      const speed = p.distanceTo(this.previousPosition) / Math.max(dt, .001);
      const before = this.path(t - .025);
      const after = this.path(t + .025);
      const tangent = after.sub(before);
      if (tangent.lengthSq() > .000001) {
        const targetHeading = Math.atan2(tangent.x, tangent.z);
        const delta = Math.atan2(Math.sin(targetHeading - this.heading), Math.cos(targetHeading - this.heading));
        this.heading += delta * (1 - Math.exp(-dt * 11));
      }
      const cy = Math.cos(this.heading), sy = Math.sin(this.heading);
      const supportHeights = [];
      for (const side of [-1, 1]) {
        for (const z of [c.foreZ, c.hindZ]) {
          const x = side * c.legX;
          const wx = p.x + cy * x + sy * z;
          const wz = p.z - sy * x + cy * z;
          supportHeights.push(groundHeight(wx, wz));
        }
      }
      const supportY = (Math.min(...supportHeights) + Math.max(...supportHeights)) * .5;
      this.group.position.set(p.x, supportY + .035, p.z);
      this.group.rotation.y = this.heading;
      this.distance += p.distanceTo(this.previousPosition);
      this.previousPosition.copy(p);

      const drinkLower = this.isCalf ? 0 : smooth(4.25, 5.55, t) * (1 - smooth(7.55, 9.0, t));
      this.spread = this.isCalf ? 0 : smooth(2.35, 3.65, t) * (1 - smooth(8.75, 10.1, t));
      const stumble = this.isCalf ? smooth(2.03, 2.47, t) * (1 - smooth(2.92, 3.50, t)) : 0;
      const recovery = this.isCalf ? Math.sin((t - 2.9) * 12) * (1 - smooth(2.9, 3.8, t)) * smooth(2.7, 2.95, t) : 0;
      const bob = speed > .05 ? Math.sin(this.distance / c.stride * TAU * 2) * (this.isCalf ? .018 : .026) : 0;
      this.body.position.set(-stumble * .13, -drinkLower * .49 - stumble * .14 + bob, 0);
      this.body.rotation.x = -stumble * .11 + recovery * .045;
      this.body.rotation.z = -stumble * .19 + recovery * .09;
      this.group.updateMatrixWorld(true);

      // Relax the torso vertically on steep or widely spread support footprints.
      // This changes no foot anchor and preserves a small reserve against full extension.
      let terrainLower = 0;
      for (const leg of this.legs) {
        const foot = this.nominalFoot(leg, this.spread);
        const ankleTarget = foot.addScaledVector(groundNormal(foot.x, foot.z), leg.P + c.hoofH);
        const hip = leg.hip.getWorldPosition(new THREE.Vector3());
        const horizontal = Math.hypot(ankleTarget.x - hip.x, ankleTarget.z - hip.z);
        const maxD = (leg.L1 + leg.L2) * .965;
        if (horizontal < maxD) {
          const allowedDown = Math.sqrt(maxD * maxD - horizontal * horizontal);
          const actualDown = hip.y - ankleTarget.y;
          terrainLower = Math.max(terrainLower, actualDown - allowedDown);
        }
      }
      this.body.position.y -= Math.max(0, terrainLower);
      this.terrainLower = Math.max(0, terrainLower);
      this.group.updateMatrixWorld(true);
      this.updateLegs(t, dt, speed);
      this.updateHead(t);
      this.tail.rotation.z = Math.sin(t * TAU / LOOP * 5 + (this.isCalf ? 2 : 0)) * .16 + stumble * .28;
      this.tail.rotation.x = -.32 + Math.sin(t * TAU / LOOP * 3) * .08;
    }
  }

  const mother = new Giraffe(MOTHER, motherPath, false);
  const calf = new Giraffe(CALF, calfPath, true);

  // A small pool of real, ballistic water droplets.
  const droplets = [];
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xa6d4d0, roughness: .08, metalness: 0, transparent: true, opacity: .78,
    transmission: .25, depthWrite: false
  });
  for (let i = 0; i < 30; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(.023, 8, 6), dropMat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    droplets.push({ mesh, velocity: new THREE.Vector3(), active: false });
  }
  let dropCursor = 0;
  const dropTimes = [7.48, 7.58, 7.69, 7.80, 7.92, 8.04, 8.17, 8.29, 8.42, 8.56, 8.70, 8.85, 9.02, 9.20];
  let nextDrop = 0;
  function spawnDrop(t) {
    const d = droplets[dropCursor];
    dropCursor = (dropCursor + 1) % droplets.length;
    d.active = true;
    d.mesh.visible = true;
    d.mesh.position.copy(mother.mouthPosition);
    d.mesh.position.x += (rand() - .5) * .065;
    d.mesh.position.z += (rand() - .5) * .045;
    d.mesh.scale.set(.72, 1.65, .72);
    d.velocity.set((rand() - .5) * .10, -.10 - rand() * .12, (rand() - .5) * .09);
  }
  function updateDrops(dt, t) {
    while (nextDrop < dropTimes.length && t >= dropTimes[nextDrop]) {
      spawnDrop(t);
      nextDrop++;
    }
    for (const d of droplets) {
      if (!d.active) continue;
      d.velocity.y -= 5.8 * dt;
      d.mesh.position.addScaledVector(d.velocity, dt);
      if (d.mesh.position.y <= WATER_Y && waterRadius(d.mesh.position.x, d.mesh.position.z) < 1.03) {
        addRipple(d.mesh.position.x, d.mesh.position.z, t, .8);
        d.active = false;
        d.mesh.visible = false;
      } else if (d.mesh.position.y <= groundHeight(d.mesh.position.x, d.mesh.position.z)) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  }

  // Tiny backlit dust motes are geometry, not a texture or overlay.
  const motePositions = [];
  for (let i = 0; i < 85; i++) motePositions.push((rand() - .5) * 17, .3 + rand() * 4.2, (rand() - .5) * 15);
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.Float32BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xffdd9b, size: .018, transparent: true, opacity: .42, depthWrite: false }));
  scene.add(motes);

  let lastNow = performance.now() * .001;
  let sequenceTime = 0;
  let lastRippleStep = -1;
  function resetLoop() {
    mother.reset(0);
    calf.reset(0);
    nextDrop = 0;
    dropCursor = 0;
    lastRippleStep = -1;
    for (const d of droplets) { d.active = false; d.mesh.visible = false; }
    for (const r of rippleData) r.set(999, 999, -100, 0);
    for (const ring of rippleVisuals) ring.visible = false;
  }
  resetLoop();

  // Non-visual diagnostics are useful when validating the file:// build in a browser.
  window.__giraffeDebug = {
    get time() { return sequenceTime; },
    mother: mother,
    calf: calf,
    groundHeight: groundHeight,
    groundNormal: groundNormal,
    waterRadius: waterRadius,
    ripples: rippleData,
    droplets: droplets,
    rippleVisuals: rippleVisuals
  };

  function animate(nowMs) {
    requestAnimationFrame(animate);
    const now = nowMs * .001;
    const elapsed = Math.max(.001, now - lastNow);
    const dt = clamp(elapsed, .001, .25);
    lastNow = now;
    const previousT = sequenceTime;
    // The choreography is wall-clock driven: even a slow device loops in 20 seconds.
    sequenceTime += elapsed;
    if (sequenceTime >= LOOP || sequenceTime < previousT) {
      sequenceTime = mod(sequenceTime, LOOP);
      resetLoop();
    }
    const t = sequenceTime;
    mother.update(t, dt, null);
    calf.update(t, dt, mother);
    if (mother.drink > .985 && mother.mouthPosition.y < WATER_Y + .08) {
      const step = Math.floor((t - 5.5) / .20);
      if (step !== lastRippleStep) {
        addRipple(mother.mouthPosition.x, mother.mouthPosition.z, t, .52);
        lastRippleStep = step;
      }
    }
    updateDrops(dt, t);
    waterMaterial.uniforms.uTime.value = t;
    waterMaterial.uniforms.uCamera.value.copy(camera.position);
    updateRippleVisuals(t);
    motes.rotation.y = Math.sin(t * TAU / LOOP) * .035;
    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  });
})();
