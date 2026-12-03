/* ============================================================
   Savanna Walk — a realistic, walking giraffe in Three.js
   No build step. Runs from file:// with vendored three.min.js
   ============================================================ */
(function () {
  'use strict';

  // ---------- tiny utils ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = mulberry32(20261202);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- renderer / scene ----------
  const app = document.getElementById('app');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe6d5ae, 42, 105);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);

  // ---------- lights ----------
  const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.45).normalize();
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 70;
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xbcd6f0, 0xcbb27e, 0.85);
  scene.add(hemi);

  const fill = new THREE.DirectionalLight(0xcfe0f0, 0.35);
  fill.position.set(6, 8, -9);
  scene.add(fill);

  // ---------- sky dome ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.08, 1.0);
        vec3 top = vec3(0.145, 0.36, 0.62);
        vec3 mid = vec3(0.52, 0.70, 0.85);
        vec3 horizon = vec3(0.96, 0.86, 0.66);
        vec3 col = mix(horizon, mid, smoothstep(0.02, 0.30, h));
        col = mix(col, top, smoothstep(0.28, 0.78, h));
        col = mix(col, horizon, smoothstep(0.10, 0.0, h) * 0.55);
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += vec3(1.0, 0.82, 0.52) * pow(s, 220.0) * 1.4;
        col += vec3(1.0, 0.80, 0.50) * pow(s, 8.0) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 24), skyMat);
  scene.add(sky);

  // ---------- canvas texture helpers ----------
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    return t;
  }

  function blobPath(g, cx, cy, r, n, jitter, rng) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.35;
      const rr = r * (0.62 + jitter * rng());
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
    g.beginPath();
    const mid = (i, j) => [(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2];
    const m0 = mid(n - 1, 0);
    g.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const m = mid(i, (i + 1) % n);
      g.quadraticCurveTo(p[0], p[1], m[0], m[1]);
    }
    g.closePath();
  }

  function makeSpotTexture(opts) {
    const rng = mulberry32(opts.seed || 7);
    const W = 1024, H = 1024;
    return canvasTex(W, H, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0.0, opts.top || '#cf9455');
      grad.addColorStop(0.55, opts.mid || '#d9a964');
      grad.addColorStop(1.0, opts.bottom || '#e2b878');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 900; i++) {
        const x = rng() * W, y = rng() * H, r = 1 + rng() * 4;
        g.fillStyle = rng() > 0.5 ? 'rgba(160,110,60,0.10)' : 'rgba(240,210,160,0.10)';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      for (let s = 0; s < opts.count; s++) {
        const cx = rng() * W, cy = rng() * H;
        const r = opts.minR + rng() * (opts.maxR - opts.minR);
        const n = 9 + Math.floor(rng() * 6);
        for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
          blobPath(g, cx + dx, cy + dy, r, n, 0.55, rng);
          g.fillStyle = opts.color || 'rgba(111,59,29,0.94)';
          g.fill();
        }
        for (const dx of [-W, 0, W]) for (const dy of [-H, 0, H]) {
          blobPath(g, cx + dx, cy + dy, r * 0.55, n, 0.5, rng);
          g.fillStyle = 'rgba(84,42,20,0.30)';
          g.fill();
        }
      }
      for (let i = 0; i < 1600; i++) {
        g.fillStyle = 'rgba(235,205,150,0.06)';
        g.fillRect(rng() * W, rng() * H, 2, 2);
      }
    });
  }

  const bodySpots = makeSpotTexture({ seed: 11, count: 22, minR: 55, maxR: 105, top: '#cf9455', mid: '#d9a964', bottom: '#e2b878' });
  const limbSpots = makeSpotTexture({ seed: 23, count: 42, minR: 22, maxR: 52, top: '#cf9455', mid: '#d9a964', bottom: '#e0b172' });
  const neckSpots = makeSpotTexture({ seed: 37, count: 34, minR: 28, maxR: 62, top: '#c98f50', mid: '#d5a260', bottom: '#e0b172' });
  neckSpots.repeat.set(1.5, 2.8);
  limbSpots.repeat.set(2.0, 1.6);
  bodySpots.repeat.set(2.2, 1.6);

  const groundTex = canvasTex(1024, 1024, (g, W, H) => {
    g.fillStyle = '#8a6a42';
    g.fillRect(0, 0, W, H);
    const rng = mulberry32(99);
    const tints = ['#7d5f38', '#6a6540', '#846e42', '#93794a', '#665838', '#947f52'];
    for (let i = 0; i < 110; i++) {
      const x = rng() * W, y = rng() * H, r = 40 + rng() * 160;
      g.fillStyle = tints[Math.floor(rng() * tints.length)];
      g.globalAlpha = 0.16 + rng() * 0.22;
      g.beginPath();
      g.ellipse(x, y, r, r * (0.35 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(90,72,38,0.13)' : 'rgba(226,205,150,0.12)';
      g.fillRect(rng() * W, rng() * H, 1.6, 1.6);
    }
  }, [16, 16]);

  const dustTex = canvasTex(64, 64, (g, W, H) => {
    const grad = g.createRadialGradient(W / 2, H / 2, 2, W / 2, H / 2, W / 2);
    grad.addColorStop(0.0, 'rgba(222,204,165,0.85)');
    grad.addColorStop(0.45, 'rgba(210,190,150,0.38)');
    grad.addColorStop(1.0, 'rgba(210,190,150,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  });

  // ---------- ground ----------
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1.0, metalness: 0.0 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(85, 72), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- clouds ----------
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xfff7ea, roughness: 1, emissive: 0xfff2dd, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 });
  const clouds = [];
  function makeCloud(x, y, z, s) {
    const grp = new THREE.Group();
    const n = 4 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const r = (1.6 + rand() * 2.4) * s;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), cloudMat);
      puff.position.set((rand() - 0.5) * 6 * s, (rand() - 0.5) * 1.1 * s, (rand() - 0.5) * 3.2 * s);
      puff.scale.set(1.0, 0.42 + rand() * 0.22, 0.72);
      grp.add(puff);
    }
    grp.position.set(x, y, z);
    scene.add(grp);
    clouds.push({ grp, speed: 0.35 + rand() * 0.45 });
  }
  makeCloud(-35, 30, -60, 1.6);
  makeCloud(10, 36, -78, 2.1);
  makeCloud(52, 28, -40, 1.35);
  makeCloud(-70, 32, 20, 1.9);
  makeCloud(38, 34, 55, 1.7);
  makeCloud(-15, 40, 72, 2.3);
  makeCloud(75, 30, 5, 1.5);
  makeCloud(-85, 27, -30, 1.4);

  // ---------- scenery ----------
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x556234, roughness: 1.0 });
  const canopyMat2 = new THREE.MeshStandardMaterial({ color: 0x61703a, roughness: 1.0 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d857a, roughness: 1.0, flatShading: true });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x59623a, roughness: 1.0, flatShading: true });
  const hillMat = new THREE.MeshStandardMaterial({ color: 0xb7a077, roughness: 1.0, flatShading: true });

  const scenery = new THREE.Group();
  scene.add(scenery);

  function addAcacia(x, z, s) {
    const g = new THREE.Group();
    const tilt = (rand() - 0.5) * 0.14;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.36 * s, 3.6 * s, 7), treeMat);
    trunk.position.set(0, 1.8 * s, 0);
    trunk.rotation.z = tilt;
    trunk.castShadow = true;
    g.add(trunk);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.13 * s, 2.2 * s, 6), treeMat);
    branch.position.set(0.5 * s, 3.6 * s, 0.1 * s);
    branch.rotation.z = -0.5;
    branch.castShadow = true;
    g.add(branch);
    const mat = rand() > 0.5 ? canopyMat : canopyMat2;
    const lobes = 3 + Math.floor(rand() * 2);
    for (let i = 0; i < lobes; i++) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry((1.7 + rand() * 1.35) * s, 10, 8), mat);
      const a = (i / lobes) * Math.PI * 2 + rand() * 0.8;
      lobe.position.set(Math.cos(a) * (0.7 + rand() * 1.1) * s, (3.9 + rand() * 0.7) * s, Math.sin(a) * (0.7 + rand() * 1.1) * s);
      lobe.scale.set(1.15, 0.30 + rand() * 0.10, 1.15);
      lobe.castShadow = true;
      g.add(lobe);
    }
    g.position.set(x, 0, z);
    g.rotation.y = rand() * Math.PI * 2;
    scenery.add(g);
  }

  function addRock(x, z, s) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    rock.position.set(x, s * 0.35, z);
    rock.scale.set(1.0, 0.55 + rand() * 0.2, 0.75 + rand() * 0.4);
    rock.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.4);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scenery.add(rock);
  }

  function addBush(x, z, s) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), bushMat);
    bush.position.set(x, s * 0.45, z);
    bush.scale.set(1.0, 0.52, 1.0);
    bush.rotation.y = rand() * Math.PI;
    bush.castShadow = true;
    scenery.add(bush);
  }

  function addHill(x, z, s, h) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(s, h, 7), hillMat);
    hill.position.set(x, h * 0.42, z);
    hill.rotation.y = rand() * Math.PI;
    scenery.add(hill);
  }

  const treeSpots = [
    [16, -14, 1.15], [-14, -18, 1.3], [24, 12, 0.95], [-22, 16, 1.25],
    [30, -26, 1.1], [-32, -6, 0.9], [8, -32, 1.35], [-6, 30, 1.15],
    [36, 28, 1.0], [-34, -30, 1.2], [44, 2, 1.25], [-46, 18, 1.05],
    [18, 40, 1.4], [-24, 42, 0.95], [-50, -14, 1.15], [48, -38, 1.2]
  ];
  for (const [x, z, s] of treeSpots) addAcacia(x, z, s);

  const rockSpots = [[6, 8], [-9, 10], [12, -6], [-16, 4], [3, -14], [20, 6], [-28, -8], [10, 22], [-14, -26], [26, -10]];
  for (const [x, z] of rockSpots) addRock(x, z, 0.5 + rand() * 0.9);

  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 12 + rand() * 28;
    addBush(Math.cos(a) * rr, Math.sin(a) * rr, 0.45 + rand() * 0.7);
  }

  const hillSpots = [[-70, -50, 26, 8], [60, -60, 30, 9], [0, -75, 34, 10], [-80, 20, 24, 7], [85, 40, 28, 8], [20, 78, 30, 9], [-45, 70, 26, 7]];
  for (const [x, z, s, h] of hillSpots) addHill(x, z, s, h);

  // grass tufts (instanced)
  const tuftGeo = new THREE.ConeGeometry(0.055, 0.42, 4);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0xa5924f, roughness: 1 });
  const tuftCount = 170;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < tuftCount; i++) {
      const a = rand() * Math.PI * 2;
      const rr = 2.5 + rand() * 30;
      p.set(Math.cos(a) * rr, 0.18, Math.sin(a) * rr);
      q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.35));
      const sc = 0.6 + rand() * 1.3;
      s.set(sc, sc * (0.7 + rand() * 0.9), sc);
      m.compose(p, q, s);
      tufts.setMatrixAt(i, m);
    }
    tufts.instanceMatrix.needsUpdate = true;
  }
  scenery.add(tufts);

  // ============================================================
  //  Giraffe
  // ============================================================
  const giraffe = new THREE.Group();
  scene.add(giraffe);
  const bobGroup = new THREE.Group();
  giraffe.add(bobGroup);

  const coatMat = new THREE.MeshStandardMaterial({ map: bodySpots, roughness: 0.82 });
  const limbMat = new THREE.MeshStandardMaterial({ map: limbSpots, roughness: 0.82 });
  const neckMat = new THREE.MeshStandardMaterial({ map: neckSpots, roughness: 0.82 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x38220f, roughness: 0.95 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2b1c10, roughness: 0.55, metalness: 0.05 });
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x33200f, roughness: 1.0 });

  // reusable tapered-tube builder (straight or along a Catmull-Rom curve)
  function tubeAlong(curve, radiusFn, tubular, radial, uvRepeat) {
    const positions = [], normals = [], uvs = [], indices = [];
    const pt = new THREE.Vector3();
    const frames = curve.computeFrenetFrames(tubular, false);
    for (let i = 0; i <= tubular; i++) {
      const t = i / tubular;
      curve.getPoint(t, pt);
      const N = frames.normals[Math.min(i, tubular)];
      const B = frames.binormals[Math.min(i, tubular)];
      const r = radiusFn(t);
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * Math.PI * 2;
        const cos = Math.cos(th), sin = Math.sin(th);
        const dir = new THREE.Vector3().addScaledVector(N, cos).addScaledVector(B, sin).normalize();
        positions.push(pt.x + dir.x * r, pt.y + dir.y * r, pt.z + dir.z * r);
        normals.push(dir.x, dir.y, dir.z);
        uvs.push(j / radial * uvRepeat[0], t * uvRepeat[1]);
      }
    }
    for (let i = 0; i < tubular; i++) {
      for (let j = 0; j < radial; j++) {
        const a = (i * (radial + 1)) + j;
        const b = ((i + 1) * (radial + 1)) + j;
        const c = ((i + 1) * (radial + 1)) + j + 1;
        const d = (i * (radial + 1)) + j + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // ---- body ----
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), coatMat);
  body.scale.set(1.22, 0.70, 0.55);
  body.position.set(-0.02, 2.62, 0);
  body.castShadow = true; body.receiveShadow = true;
  bobGroup.add(body);

  const rump = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 22), coatMat);
  rump.scale.set(0.72, 0.68, 0.52);
  rump.position.set(-0.78, 2.58, 0);
  rump.castShadow = true;
  bobGroup.add(rump);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 22), coatMat);
  chest.scale.set(0.66, 0.62, 0.47);
  chest.position.set(0.78, 2.55, 0);
  chest.castShadow = true;
  bobGroup.add(chest);

  // ---- neck pivot group (base of neck) ----
  const NECK_BASE = new THREE.Vector3(0.66, 2.52, 0);
  const neckGroup = new THREE.Group();
  neckGroup.position.copy(NECK_BASE);
  bobGroup.add(neckGroup);

  const neckCurveLocal = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.22, 0.60, 0),
    new THREE.Vector3(0.36, 1.20, 0),
    new THREE.Vector3(0.44, 1.74, 0),
    new THREE.Vector3(0.47, 2.06, 0)
  ]);
  const neckGeo = tubeAlong(neckCurveLocal, (t) => lerp(0.34, 0.185, t), 40, 20, [2.0, 3.2]);
  const neck = new THREE.Mesh(neckGeo, neckMat);
  neck.castShadow = true;
  neckGroup.add(neck);

  // mane crest along back of the neck
  const manePts = [];
  for (let i = 0; i <= 22; i++) {
    const t = 0.16 + (i / 22) * 0.84;
    const p = neckCurveLocal.getPoint(t);
    const tan = neckCurveLocal.getTangent(t);
    const n = new THREE.Vector3(-tan.y, tan.x, 0).normalize();
    if (n.y < 0) n.multiplyScalar(-1);
    const off = lerp(0.345, 0.205, t) + 0.045;
    manePts.push(new THREE.Vector3(p.x + n.x * off, p.y + n.y * off, p.z));
  }
  const maneCurve = new THREE.CatmullRomCurve3(manePts);
  const maneGeo = tubeAlong(maneCurve, (t) => lerp(0.085, 0.042, t), 26, 7, [1.0, 4.0]);
  const mane = new THREE.Mesh(maneGeo, maneMat);
  mane.castShadow = true;
  neckGroup.add(mane);

  // ---- head ----
  const headGroup = new THREE.Group();
  headGroup.position.set(0.47, 2.13, 0);
  headGroup.rotation.z = -0.10;
  neckGroup.add(headGroup);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), neckMat);
  skull.scale.set(0.40, 0.30, 0.25);
  skull.position.set(0, 0.02, 0);
  skull.castShadow = true;
  headGroup.add(skull);

  const muzzleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.10, 0.02, 0),
    new THREE.Vector3(0.30, -0.055, 0),
    new THREE.Vector3(0.50, -0.145, 0)
  ]);
  const muzzleGeo = tubeAlong(muzzleCurve, (t) => lerp(0.16, 0.115, t), 18, 14, [1.6, 1.6]);
  const muzzle = new THREE.Mesh(muzzleGeo, limbMat);
  muzzle.castShadow = true;
  headGroup.add(muzzle);

  const nostrilGeo = new THREE.SphereGeometry(0.026, 8, 6);
  for (const zs of [-1, 1]) {
    const nst = new THREE.Mesh(nostrilGeo, darkMat);
    nst.position.set(0.505, -0.155, zs * 0.062);
    nst.scale.set(1.2, 0.8, 1.0);
    headGroup.add(nst);
  }

  const eyeGeo = new THREE.SphereGeometry(0.052, 14, 12);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.18, metalness: 0.15 });
  const hlGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const zs of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.155, 0.085, zs * 0.205);
    eye.scale.set(0.95, 1.1, 1.0);
    headGroup.add(eye);
    const hl = new THREE.Mesh(hlGeo, hlMat);
    hl.position.set(0.185, 0.105, zs * 0.225);
    headGroup.add(hl);
  }

  const earGeo = new THREE.SphereGeometry(1, 14, 10);
  const earMat = new THREE.MeshStandardMaterial({ color: 0xc99b62, roughness: 0.95 });
  const ears = [];
  for (const zs of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, earMat);
    ear.scale.set(0.21, 0.105, 0.055);
    ear.position.set(-0.155, 0.155, zs * 0.255);
    ear.rotation.set(zs * 0.45, 0, 0.30);
    ear.castShadow = true;
    headGroup.add(ear);
    ears.push({ mesh: ear, side: zs, baseRotX: zs * 0.5 });
  }

  const ossBaseGeo = new THREE.CylinderGeometry(0.038, 0.052, 0.30, 8);
  const ossCapGeo = new THREE.SphereGeometry(0.068, 12, 10);
  for (const zs of [-1, 1]) {
    const oss = new THREE.Group();
    const stem = new THREE.Mesh(ossBaseGeo, neckMat);
    stem.position.y = 0.13;
    oss.add(stem);
    const cap = new THREE.Mesh(ossCapGeo, neckMat);
    cap.position.y = 0.28;
    cap.scale.y = 0.9;
    oss.add(cap);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 8), darkMat);
    tuft.scale.set(0.062, 0.088, 0.062);
    tuft.position.y = 0.365;
    oss.add(tuft);
    oss.position.set(-0.02, 0.26, zs * 0.115);
    oss.rotation.set(zs * 0.10, 0, -0.12);
    oss.traverse((o) => { o.castShadow = true; });
    headGroup.add(oss);
  }

  // ---- tail ----
  const tailGroup = new THREE.Group();
  tailGroup.position.set(-1.42, 2.78, 0);
  bobGroup.add(tailGroup);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.22, -0.42, 0),
    new THREE.Vector3(-0.30, -0.95, 0.04),
    new THREE.Vector3(-0.28, -1.28, 0.10)
  ]);
  const tailGeo = tubeAlong(tailCurve, (t) => lerp(0.075, 0.035, t), 22, 8, [1.0, 2.2]);
  const tail = new THREE.Mesh(tailGeo, limbMat);
  tail.castShadow = true;
  tailGroup.add(tail);
  const tailTuft = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), darkMat);
  tailTuft.scale.set(0.075, 0.22, 0.075);
  tailTuft.position.set(-0.28, -1.38, 0.10);
  tailTuft.castShadow = true;
  tailGroup.add(tailTuft);

  // ---- legs ----
  const L_UPPER = 1.08;
  const L_LOWER = 1.13;
  const HOOF_H = 0.17;
  const ANKLE_H = 0.26;

  function makeLegTube(L, r0, r1) {
    const curve = new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, L, 0));
    return tubeAlong(curve, (t) => lerp(r0, r1, t), 10, 14, [1.8, 1.2]);
  }

  function makeHoof() {
    const grp = new THREE.Group();
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.145, HOOF_H, 12), hoofMat);
    hoof.position.y = HOOF_H / 2;
    hoof.castShadow = true;
    grp.add(hoof);
    const fetlock = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), limbMat);
    fetlock.scale.set(1.0, 0.85, 1.0);
    fetlock.position.y = HOOF_H + 0.02;
    grp.add(fetlock);
    return grp;
  }

  const legs = [];
  const legDefs = [
    { name: 'front-L', x: 0.60, z: -0.34, bend: 1.0, r0: 0.235, r1: 0.155 },
    { name: 'front-R', x: 0.60, z: 0.34, bend: 1.0, r0: 0.235, r1: 0.155 },
    { name: 'back-L',  x: -0.62, z: -0.34, bend: -1.0, r0: 0.30, r1: 0.17 },
    { name: 'back-R',  x: -0.62, z: 0.34, bend: -1.0, r0: 0.30, r1: 0.17 }
  ];

  for (const d of legDefs) {
    const upper = new THREE.Mesh(makeLegTube(L_UPPER, d.r0, d.r1), limbMat);
    upper.castShadow = true;
    bobGroup.add(upper);

    const lower = new THREE.Mesh(makeLegTube(L_LOWER, d.r1 * 0.92, 0.105), limbMat);
    lower.castShadow = true;
    bobGroup.add(lower);

    const hoof = makeHoof();
    bobGroup.add(hoof);

    legs.push({ name: d.name, bend: d.bend, hip: new THREE.Vector3(d.x, 2.38, d.z),
                upper, lower, hoof, lastP: 0 });
  }

  // 2-bone IK, forward = +X, up = +Y
  const _axis = new THREE.Vector3(), _n = new THREE.Vector3(), _upper = new THREE.Vector3(), _lower = new THREE.Vector3(), _v = new THREE.Vector3(), _ankle = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);

  function solveLeg(leg, footLocal) {
    // ground point in bobGroup space (y≈0.02)
    _ankle.set(footLocal.x, ANKLE_H, footLocal.z);
    const H = leg.hip;
    _v.subVectors(_ankle, H);
    let d = _v.length();
    d = clamp(d, Math.abs(L_UPPER - L_LOWER) + 0.05, (L_UPPER + L_LOWER) - 0.015);
    _axis.copy(_v).normalize();

    const cosA = clamp((L_UPPER * L_UPPER + d * d - L_LOWER * L_LOWER) / (2 * L_UPPER * d), -1, 1);
    const A = Math.acos(cosA);

    _n.set(leg.bend, 0.22, 0).normalize();
    const proj = _n.dot(_axis);
    _n.addScaledVector(_axis, -proj);
    if (_n.lengthSq() < 1e-4) _n.set(leg.bend, 0.22, 0).normalize();
    _n.normalize();

    _upper.copy(_axis).multiplyScalar(Math.cos(A)).addScaledVector(_n, Math.sin(A)).normalize();

    // upper mesh
    leg.upper.position.copy(H);
    _q1.setFromUnitVectors(_Y, _upper);
    leg.upper.quaternion.copy(_q1);

    // knee in bobGroup space
    const knee = new THREE.Vector3().copy(H).addScaledVector(_upper, L_UPPER);
    _lower.subVectors(_ankle, knee).normalize();

    // lower mesh
    leg.lower.position.copy(knee);
    _q2.setFromUnitVectors(_Y, _lower);
    leg.lower.quaternion.copy(_q2);

    // hoof stays upright, planted at the foot target
    leg.hoof.position.set(footLocal.x, 0.02, footLocal.z);
    leg.hoof.quaternion.identity();
  }

  // ---------- walking path ----------
  const pathRadius = 20;
  let pathAngle = -Math.PI * 0.62;
  let walkSpeed = 1.0;
  const baseSpeed = 0.85;
  let gaitPhase = 0;
  const GAIT_CYCLE = 2.9;
  const legPhaseOffset = { 'front-L': 0.0, 'back-R': 0.27, 'front-R': 0.5, 'back-L': 0.77 };

  // dust particles
  const dustPool = [];
  const dustGeo = new THREE.PlaneGeometry(0.6, 0.6);
  for (let i = 0; i < 46; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: dustTex, transparent: true, opacity: 0.0, depthWrite: false, color: 0xffffff });
    const sprite = new THREE.Mesh(dustGeo, mat);
    sprite.visible = false;
    sprite.renderOrder = 5;
    scene.add(sprite);
    dustPool.push({ sprite, life: 0, maxLife: 1, vel: new THREE.Vector3() });
  }
  let dustCursor = 0;
  function spawnDust(pos, strength) {
    const count = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const p = dustPool[dustCursor];
      dustCursor = (dustCursor + 1) % dustPool.length;
      p.life = p.maxLife = 0.55 + rand() * 0.4;
      p.sprite.visible = true;
      p.sprite.position.set(pos.x + (rand() - 0.5) * 0.3, 0.1 + rand() * 0.14, pos.z + (rand() - 0.5) * 0.3);
      p.vel.set((rand() - 0.5) * 0.9 * strength, 0.55 + rand() * 0.7, (rand() - 0.5) * 0.9 * strength);
      p.sprite.scale.setScalar(0.35 + rand() * 0.3);
    }
  }
  function updateDust(dt) {
    for (const p of dustPool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.sprite.visible = false; p.sprite.material.opacity = 0; continue; }
      p.vel.y = Math.max(p.vel.y - dt * 0.85, 0.12);
      p.vel.x *= (1 - dt * 1.1);
      p.vel.z *= (1 - dt * 1.1);
      p.sprite.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      p.sprite.material.opacity = 0.5 * t;
      p.sprite.scale.multiplyScalar(1 + dt * 2.1);
      p.sprite.lookAt(camera.position);
    }
  }

  // ---------- camera rig ----------
  const cam = {
    theta: 0, phi: 1.18, radius: 9.5,
    target: new THREE.Vector3(0, 2.5, 0),
    userTheta: 0, userPhi: 1.46, userRadius: 9.5,
    panBias: new THREE.Vector3(0, 0, 0),
    lastInteract: -10, interacting: false
  };

  const pointers = new Map();
  let pinchDist = 0;
  const dom = renderer.domElement;

  function markInteract() { cam.lastInteract = performance.now() / 1000; }

  dom.addEventListener('pointerdown', (e) => {
    dom.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button });
    cam.interacting = true;
    markInteract();
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });

  dom.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = pointers.get(e.pointerId);
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    markInteract();
    if (pointers.size === 1) {
      if (p.btn === 2 || e.shiftKey) {
        const fwd = new THREE.Vector3();
        camera.getWorldDirection(fwd);
        const right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize();
        const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
        const scale = cam.radius * 0.0016;
        cam.panBias.addScaledVector(right, dx * scale);
        cam.panBias.addScaledVector(up, -dy * scale);
      } else {
        cam.userTheta -= dx * 0.0052;
        cam.userPhi = clamp(cam.userPhi + dy * 0.0042, 0.35, 1.60);
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const nd = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) cam.userRadius = clamp(cam.userRadius * (pinchDist / nd), 4.5, 24);
      pinchDist = nd;
    }
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) cam.interacting = false;
    markInteract();
  }
  dom.addEventListener('pointerup', endPointer);
  dom.addEventListener('pointercancel', endPointer);
  dom.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.userRadius = clamp(cam.userRadius * (1 + Math.sign(e.deltaY) * 0.09), 4.5, 24);
    markInteract();
  }, { passive: false });
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- UI ----------
  const speedSlider = document.getElementById('speed');
  const speedVal = document.getElementById('speed-val');
  const autoRotateBox = document.getElementById('autorotate');
  const resetBtn = document.getElementById('reset-view');
  const loader = document.getElementById('loader');

  speedSlider.addEventListener('input', () => {
    walkSpeed = parseFloat(speedSlider.value);
    speedVal.textContent = walkSpeed.toFixed(1) + '×';
  });
  resetBtn.addEventListener('click', () => {
    cam.userRadius = 9.5;
    cam.userPhi = 1.46;
    cam.panBias.set(0, 0, 0);
    markInteract();
  });

  // ---------- debug overlay ----------
  const debugOverlay = document.createElement('div');
  debugOverlay.style.cssText = 'position:fixed;z-index:99;top:70px;right:18px;background:rgba(0,0,0,0.75);color:#0f0;font:26px/1.35 monospace;padding:8px 12px;border-radius:8px;pointer-events:none;display:none;white-space:pre;opacity:0.95;border:2px solid #0f0;';
  document.body.appendChild(debugOverlay);
  const debugParams = new URLSearchParams(location.search);
  if (debugParams.has('debug')) debugOverlay.style.display = 'block';

  // ---------- animation ----------
  const clock = new THREE.Clock();
  let nextEarFlick = 3;
  let earFlick = null;
  const _footLocal = new THREE.Vector3();
  const _footWorld = new THREE.Vector3();

  function giraffeHeading(pathAngle) {
    return new THREE.Vector3(-Math.sin(pathAngle), 0, Math.cos(pathAngle));
  }

  function damp(current, target, lambda, dt) {
    return lerp(current, target, 1 - Math.exp(-lambda * dt));
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // advance along circular path
    const speed = baseSpeed * walkSpeed;
    pathAngle += (speed / pathRadius) * dt;
    giraffe.position.set(Math.cos(pathAngle) * pathRadius, 0, Math.sin(pathAngle) * pathRadius);
    const heading = giraffeHeading(pathAngle);
    giraffe.rotation.y = Math.atan2(heading.x, heading.z) - Math.PI / 2;

    // gait
    gaitPhase += dt * walkSpeed;
    const stanceFrac = 0.58;
    const stride = 0.62 * (0.55 + 0.45 * walkSpeed);
    const lift = 0.30 * (0.55 + 0.45 * walkSpeed);

    const footTargets = [];
    for (const leg of legs) {
      const phase = (gaitPhase / GAIT_CYCLE + legPhaseOffset[leg.name]) % 1;
      let fx, fy;
      if (phase < stanceFrac) {
        const k = phase / stanceFrac;
        fx = lerp(stride * 0.5, -stride * 0.5, k);
        fy = 0.02;
      } else {
        const k = (phase - stanceFrac) / (1 - stanceFrac);
        fx = lerp(-stride * 0.5, stride * 0.5, k);
        fy = 0.02 + Math.sin(k * Math.PI) * lift;
      }

      if (phase < leg.lastP) {
        // foot just planted — spawn dust at the hoof
        _footLocal.set(leg.hip.x + fx, 0.02, leg.hip.z);
        _footWorld.copy(_footLocal).applyMatrix4(bobGroup.matrixWorld);
        spawnDust(_footWorld, 0.5 + walkSpeed * 0.35);
      }
      leg.lastP = phase;

      footTargets.push(new THREE.Vector3(leg.hip.x + fx, fy, leg.hip.z));
    }

    for (let i = 0; i < legs.length; i++) solveLeg(legs[i], footTargets[i]);

    // body bob & sway (4 footfalls per cycle)
    const gaitCycles = gaitPhase / GAIT_CYCLE;
    const bobY = Math.sin(gaitCycles * Math.PI * 2 * 4) * 0.035 * walkSpeed;
    bobGroup.position.y = bobY;
    bobGroup.rotation.z = Math.sin(gaitCycles * Math.PI * 2 * 2) * 0.02 * walkSpeed;
    bobGroup.rotation.x = Math.sin(gaitCycles * Math.PI * 2) * 0.02 * walkSpeed;

    // neck & head
    const neckSway = Math.sin(gaitCycles * Math.PI * 2 * 2 + 0.9) * 0.030 * walkSpeed;
    neckGroup.rotation.z = neckSway;
    headGroup.rotation.z = -0.10 + neckSway * 0.55 + Math.sin(gaitCycles * Math.PI * 2 * 2 + 1.7) * 0.018 * walkSpeed;
    headGroup.rotation.y = Math.sin(t * 0.35) * 0.12;

    // tail sway
    tailGroup.rotation.z = Math.sin(t * 1.4) * 0.12 + Math.sin(t * 0.53) * 0.07;
    tailGroup.rotation.x = Math.sin(t * 0.9 + 1.2) * 0.14;

    // ear flicks
    if (t > nextEarFlick) {
      earFlick = { start: t, side: Math.random() > 0.5 ? 1 : -1 };
      nextEarFlick = t + 2.5 + Math.random() * 5;
    }
    for (const ear of ears) {
      let twitch = 0;
      if (earFlick && ear.side === earFlick.side) {
        const d2 = t - earFlick.start;
        if (d2 < 0.45) twitch = Math.sin(d2 * 36) * 0.45 * Math.exp(-d2 * 9);
      }
      ear.mesh.rotation.x = ear.baseRotX + twitch;
    }

    giraffe.updateMatrixWorld(true);

    // clouds drift
    for (const c of clouds) {
      c.grp.position.x += c.speed * dt;
      if (c.grp.position.x > 100) c.grp.position.x = -100;
    }

    // camera follow
    const headingAz = Math.atan2(heading.x, heading.z);
    const baseTheta = headingAz + Math.PI * 0.45;
    const idleTime = performance.now() / 1000 - Math.max(cam.lastInteract, 0);
    const wantAuto = autoRotateBox.checked && idleTime > 3.0 && !cam.interacting;
    if (wantAuto) {
      cam.userTheta = damp(cam.userTheta, baseTheta + Math.sin(t * 0.10) * 0.45, 0.55, dt);
    }
    cam.theta = damp(cam.theta, wantAuto ? cam.userTheta : cam.userTheta, wantAuto ? 0.55 : 18, dt);
    cam.phi = damp(cam.phi, cam.userPhi, 12, dt);
    cam.radius = damp(cam.radius, cam.userRadius, 12, dt);

    cam.panBias.multiplyScalar(1 - dt * 0.9);
    const desiredTarget = new THREE.Vector3(
      giraffe.position.x + cam.panBias.x,
      cam.targetY !== undefined ? cam.targetY : 2.45,
      giraffe.position.z + cam.panBias.z
    );
    cam.target.x = damp(cam.target.x, desiredTarget.x, 10, dt);
    cam.target.y = damp(cam.target.y, desiredTarget.y, 10, dt);
    cam.target.z = damp(cam.target.z, desiredTarget.z, 10, dt);

    const sp = Math.sin(cam.phi), cp = Math.cos(cam.phi);
    camera.position.set(
      cam.target.x + cam.radius * sp * Math.sin(cam.theta),
      cam.target.y + cam.radius * cp,
      cam.target.z + cam.radius * sp * Math.cos(cam.theta)
    );
    camera.lookAt(cam.target);

    // sun follows the giraffe
    sun.position.set(giraffe.position.x + SUN_DIR.x * 30, SUN_DIR.y * 30, giraffe.position.z + SUN_DIR.z * 30);
    sun.target.position.set(giraffe.position.x, 0, giraffe.position.z);

    updateDust(dt);

    if (debugOverlay.style.display === 'block') {
      debugOverlay.textContent = [
        'giraf:(' + giraffe.position.x.toFixed(1) + ',' + giraffe.position.z.toFixed(1) + ') y=' + giraffe.position.y.toFixed(2),
        'cam:  (' + camera.position.x.toFixed(1) + ',' + camera.position.y.toFixed(1) + ',' + camera.position.z.toFixed(1) + ')',
        'targ: (' + cam.target.x.toFixed(1) + ',' + cam.target.y.toFixed(1) + ',' + cam.target.z.toFixed(1) + ')',
        'theta=' + cam.theta.toFixed(2) + ' phi=' + cam.phi.toFixed(2) + ' r=' + cam.radius.toFixed(1),
        'pathA=' + pathAngle.toFixed(2) + ' speed=' + walkSpeed
      ].join('\n');
    }

    renderer.render(scene, camera);
  }

  // ---------- resize ----------
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------- boot ----------
  // park the giraffe at its initial path position immediately
  giraffe.position.set(Math.cos(pathAngle) * pathRadius, 0, Math.sin(pathAngle) * pathRadius);
  const heading0 = giraffeHeading(pathAngle);
  giraffe.rotation.y = Math.atan2(heading0.x, heading0.z) - Math.PI / 2;

  // debug / screenshot params
  const params = new URLSearchParams(location.search);
  const headingAz0 = Math.atan2(heading0.x, heading0.z);
  cam.userTheta = headingAz0 + Math.PI * 0.45;
  if (params.has('radius')) cam.userRadius = parseFloat(params.get('radius'));
  if (params.has('phi')) cam.userPhi = parseFloat(params.get('phi'));
  if (params.has('off')) cam.userTheta = headingAz0 + parseFloat(params.get('off')) * Math.PI;
  if (params.has('gait')) gaitPhase = parseFloat(params.get('gait'));
  if (params.has('speed')) { walkSpeed = parseFloat(params.get('speed')); speedSlider.value = walkSpeed; speedVal.textContent = walkSpeed.toFixed(1) + '×'; }
  if (params.has('freeze')) { walkSpeed = 0.0001; speedSlider.value = 0.05; speedVal.textContent = 'frozen';
    autoRotateBox.checked = false; }
  if (params.has('targetY')) cam.targetY = parseFloat(params.get('targetY'));
  if (params.has('flat')) {
    const flatMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const groundFlat = new THREE.MeshBasicMaterial({ color: 0x2c3540 });
    giraffe.traverse((o) => { if (o.isMesh) o.material = flatMat; });
    ground.material = groundFlat;
    scenery.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x1c2530 }); });
    clouds.forEach((c) => c.grp.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0x1c2530 }); }));
    sky.visible = false;
    scene.background = new THREE.Color(0x141c26);
  }

  // initialize the camera at the final pose immediately (no damp drift on first frame)
  cam.theta = cam.userTheta;
  cam.phi = cam.userPhi;
  cam.radius = cam.userRadius;
  cam.target.set(giraffe.position.x, cam.targetY !== undefined ? cam.targetY : 2.45, giraffe.position.z);
  const sp0 = Math.sin(cam.phi), cp0 = Math.cos(cam.phi);
  camera.position.set(
    cam.target.x + cam.radius * sp0 * Math.sin(cam.theta),
    cam.target.y + cam.radius * cp0,
    cam.target.z + cam.radius * sp0 * Math.cos(cam.theta)
  );
  camera.lookAt(cam.target);

  try {
    renderer.compile(scene, camera);
    requestAnimationFrame(() => { loader.classList.add('done'); });
  } catch (e) {
    loader.querySelector('span').textContent = 'WebGL unavailable: ' + e.message;
  }
  animate();
})();
