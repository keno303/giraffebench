/*
 * Waterhole scene: adult giraffe + calf, fully procedural (no external assets
 * besides three.js). All geometry, textures and animation are generated in code.
 * The whole sequence loops every LOOP_T seconds (<= 20).
 */
(function () {
  'use strict';

  // ======================================================================
  // 0. Parameters / constants
  // ======================================================================
  const LOOP_T = 18.5;                       // loop duration in seconds (must be <= 20)
  const qs = new URLSearchParams(location.search);
  const FIXED_T = qs.has('t') ? parseFloat(qs.get('t')) : null;   // debug: freeze time
  const FIXED_CAM = FIXED_T !== null;

  // ======================================================================
  // 1. Small utilities
  // ======================================================================
  const clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const TAU = Math.PI * 2;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // deterministic value noise
  const NSEED = 20261219;
  function hash2(ix, iz) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(NSEED, 144269553)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
  }
  function fbm(x, z) {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, z * f); n += a; f *= 2.03; a *= 0.5; }
    return s / n; // 0..1
  }

  // ======================================================================
  // 1.5 Walking path around the waterhole (defined before terrain: the
  //     terrain bowl opens toward the drinking spot)
  // ======================================================================
  const PATH_CTRL = [];
  {
    const N = 16;
    for (let i = 0; i < N; i++) {
      const phi = (i / N) * TAU;
      // bulge the loop outward around the drinking spot (keep hooves on dry land)
      let dphi = phi - (-Math.PI / 2);
      while (dphi > Math.PI) dphi -= TAU;
      while (dphi < -Math.PI) dphi += TAU;
      const bulge = 1 + 0.10 * Math.exp(-Math.pow(dphi / 0.5, 2));
      const rx = 4.78 * bulge * (1 + 0.030 * Math.sin(2 * phi + 0.8));
      const rz = 4.62 * bulge * (1 + 0.035 * Math.sin(3 * phi - 1.2));
      PATH_CTRL.push(new THREE.Vector3(Math.cos(phi) * rx, 0, Math.sin(phi) * rz));
    }
  }
  const pathCurve = new THREE.CatmullRomCurve3(PATH_CTRL, true, 'catmullrom', 0.5);
  const PATH_SAMPLES = 1600;
  const pathPts = pathCurve.getSpacedPoints(PATH_SAMPLES); // closed: last == first
  const pathCum = [0];
  {
    let acc = 0;
    for (let i = 1; i < pathPts.length; i++) {
      acc += pathPts[i].distanceTo(pathPts[i - 1]);
      pathCum.push(acc);
    }
  }
  const PATH_LEN = pathCum[pathCum.length - 1];

  function pathAt(s, out) {
    s = ((s % PATH_LEN) + PATH_LEN) % PATH_LEN;
    // binary search in pathCum
    let lo = 0, hi = pathCum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (pathCum[mid] <= s) lo = mid; else hi = mid;
    }
    const seg = pathCum[hi] - pathCum[lo] || 1;
    const u = (s - pathCum[lo]) / seg;
    out = out || new THREE.Vector3();
    out.lerpVectors(pathPts[lo], pathPts[hi], u);
    return out;
  }
  function pathTangentAt(s, out) {
    const a = pathAt(s - 0.12), b = pathAt(s + 0.12);
    out = out || new THREE.Vector3();
    out.subVectors(b, a); out.y = 0; out.normalize();
    return out;
  }

  // drinking spot: path point closest to the -Z side (most negative z)
  const DRINK = { s: 0, pos: new THREE.Vector3(), inward: new THREE.Vector3(), phi: 0 };
  {
    let best = 1e9;
    for (let i = 0; i < PATH_SAMPLES; i++) {
      const p = pathPts[i];
      if (p.z < best) { best = p.z; DRINK.s = pathCum[i]; DRINK.pos.copy(p); }
    }
    DRINK.phi = Math.atan2(DRINK.pos.z, DRINK.pos.x);
    DRINK.inward.set(-DRINK.pos.x, 0, -DRINK.pos.z).normalize();
  }

  // ======================================================================
  // 2. Terrain height field (uneven ground + waterhole bowl)
  // ======================================================================
  const WATER_Y = 0.0;
  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return d;
  }
  function terrainH(x, z) {
    const r = Math.hypot(x, z);
    let base = 0.55 + 1.15 * fbm(x * 0.055 + 3.1, z * 0.055 + 7.7);
    base += 0.30 * Math.sin(x * 0.13 + 1.2) * Math.cos(z * 0.105 - 0.7);
    base += 0.12 * fbm(x * 0.35 + 11.3, z * 0.35 + 5.1);
    // bowl, with a gentle beach sector opening toward the drinking spot
    const phi = Math.atan2(z, x);
    const sector = Math.exp(-Math.pow(angDiff(phi, DRINK.phi) / 0.55, 2));
    const rim = 5.0 + 0.4 * sector + 0.30 * (fbm(x * 0.21 + 47, z * 0.21 + 23) - 0.5);
    const m = 1 - sstep(2.4, rim, r);
    let h = base * (1 - 0.55 * m) - 1.62 * m;
    // beach dimple so the drinking bank sits low (muzzle reach)
    const dD = Math.hypot(x - DRINK.pos.x, z - DRINK.pos.z);
    h -= 0.7 * Math.exp(-Math.pow(dD / 1.3, 2)) * sstep(3.6, 4.2, r);
    return h;
  }
  function terrainNormal(x, z, eps) {
    const hL = terrainH(x - eps, z), hR = terrainH(x + eps, z);
    const hD = terrainH(x, z - eps), hU = terrainH(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  }

  // ======================================================================
  // 3. Renderer / scene / camera / lights / sky
  // ======================================================================
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe4d6b6, 45, 160);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 500);

  const SUN_DIR = new THREE.Vector3(0.55, 0.72, 0.42).normalize();
  const sun = new THREE.DirectionalLight(0xffe9c2, 2.1);
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0xbfd7ee, 0x8a7452, 0.85);
  scene.add(hemi);

  // sky dome
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR.clone() } },
    vertexShader: [
      'varying vec3 vDir;',
      'void main() {',
      '  vDir = normalize(position);',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vDir;',
      'uniform vec3 sunDir;',
      'void main() {',
      '  float h = clamp(vDir.y, -1.0, 1.0);',
      '  vec3 zenith  = vec3(0.34, 0.54, 0.78);',
      '  vec3 horizon = vec3(0.93, 0.86, 0.72);',
      '  vec3 ground  = vec3(0.52, 0.45, 0.35);',
      '  vec3 col = h >= 0.0 ? mix(horizon, zenith, pow(h, 0.55))',
      '                      : mix(horizon, ground, clamp(-h * 3.0, 0.0, 1.0));',
      '  float s = clamp(dot(vDir, sunDir), 0.0, 1.0);',
      '  col += vec3(1.0, 0.86, 0.62) * (pow(s, 700.0) * 1.25 + pow(s, 24.0) * 0.16 + pow(s, 3.0) * 0.05);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 20), skyMat);
  scene.add(sky);

  // ======================================================================
  // 4. Procedural textures (canvas generated)
  // ======================================================================
  function canvasTexture(w, h, draw, opts) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    if (opts && opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    return tex;
  }

  // giraffe coat: irregular chestnut patches on a cream/tan base
  function makeCoatTexture(o) {
    return canvasTexture(1024, 512, (ctx, w, h) => {
      const rnd = mulberry32(o.seed);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, o.baseTop);
      g.addColorStop(0.55, o.baseMid);
      g.addColorStop(1, o.baseBelly);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // fine mottling
      for (let i = 0; i < 2600; i++) {
        const x = rnd() * w, y = rnd() * h, r = 1 + rnd() * 3;
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(120,90,50,0.05)' : 'rgba(255,240,210,0.05)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      }
      // spots
      const n = o.spots;
      for (let i = 0; i < n; i++) {
        const cx = rnd() * w;
        const cy = h * (0.10 + 0.80 * rnd());
        const baseR = o.rMin + rnd() * (o.rMax - o.rMin);
        const nv = 9 + ((rnd() * 5) | 0);
        const colA = o.spotA, colB = o.spotB;
        const mix = rnd();
        ctx.beginPath();
        for (let k = 0; k <= nv; k++) {
          const ang = (k / nv) * TAU;
          const rr = baseR * (0.72 + 0.55 * hash2(i * 31 + k, i * 7 + 3));
          const px = cx + Math.cos(ang) * rr * (0.85 + 0.3 * rnd());
          const py = cy + Math.sin(ang) * rr;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        const rg = ctx.createRadialGradient(cx, cy, baseR * 0.15, cx, cy, baseR * 1.15);
        rg.addColorStop(0, mix < 0.5 ? colA : colB);
        rg.addColorStop(1, mix < 0.5 ? colB : colA);
        ctx.fillStyle = rg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,42,18,0.28)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      // lighter belly wash
      const bg = ctx.createLinearGradient(0, h * 0.72, 0, h);
      bg.addColorStop(0, 'rgba(240,225,195,0)');
      bg.addColorStop(1, 'rgba(240,225,195,0.55)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      // calf fuzz
      if (o.fuzz) {
        ctx.strokeStyle = 'rgba(250,240,215,0.16)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 1500; i++) {
          const x = rnd() * w, y = rnd() * h;
          const a = rnd() * TAU, l = 3 + rnd() * 6;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
        }
      }
    });
  }

  // legs: spotted upper part fading into cream lower leg
  function makeLegTexture(o) {
    return canvasTexture(256, 512, (ctx, w, h) => {
      const rnd = mulberry32(o.seed + 5);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, o.baseTop);
      g.addColorStop(0.5, o.baseMid);
      g.addColorStop(1, o.legCream);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = rnd() * w, y = rnd() * h;
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(120,90,50,0.05)' : 'rgba(255,240,210,0.05)';
        ctx.beginPath(); ctx.arc(x, y, 1 + rnd() * 2.5, 0, TAU); ctx.fill();
      }
      // spots only in upper part, fading out
      for (let i = 0; i < o.legSpots; i++) {
        const cx = rnd() * w;
        const cy = h * (0.04 + 0.34 * rnd());
        const fade = 1 - sstep(0.10, 0.42, cy / h);
        if (fade <= 0.02) continue;
        const baseR = o.rMin + rnd() * (o.rMax - o.rMin);
        ctx.globalAlpha = 0.9 * fade;
        ctx.beginPath();
        const nv = 8 + ((rnd() * 4) | 0);
        for (let k = 0; k <= nv; k++) {
          const ang = (k / nv) * TAU;
          const rr = baseR * (0.75 + 0.5 * hash2(i * 17 + k, i * 5 + 11));
          const px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = rnd() < 0.5 ? o.spotA : o.spotB;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
  }

  const MOTHER_COAT = {
    seed: 11, spots: 120, rMin: 26, rMax: 58,
    baseTop: '#c8a271', baseMid: '#d9ba8b', baseBelly: '#ead9b6',
    spotA: '#6f4522', spotB: '#84552b', fuzz: false,
    legSpots: 30, legCream: '#e6d3ac'
  };
  const CALF_COAT = {
    seed: 77, spots: 95, rMin: 18, rMax: 38,
    baseTop: '#dcc494', baseMid: '#e8d5ae', baseBelly: '#f2e6c8',
    spotA: '#a5763f', spotB: '#b98a54', fuzz: true,
    legSpots: 22, legCream: '#eee0bd'
  };

  // ground detail (multiplied with vertex colors)
  const groundDetailTex = canvasTexture(256, 256, (ctx, w, h) => {
    const rnd = mulberry32(4242);
    ctx.fillStyle = '#efe9da';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * w, y = rnd() * h, r = 0.6 + rnd() * 2.4;
      const v = rnd();
      ctx.fillStyle = v < 0.4 ? 'rgba(120,100,70,0.10)' : (v < 0.75 ? 'rgba(90,80,55,0.07)' : 'rgba(255,250,235,0.10)');
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  }, { repeat: [16, 16] });

  // ======================================================================
  // 5. Terrain mesh
  // ======================================================================
  {
    const SIZE = 64, SEG = 170;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cGrass = new THREE.Color(0.42, 0.40, 0.20);
    const cOlive = new THREE.Color(0.30, 0.36, 0.16);
    const cDirt = new THREE.Color(0.40, 0.30, 0.17);
    const cMud = new THREE.Color(0.18, 0.14, 0.10);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = terrainH(x, z);
      pos.setY(i, h);
      const r = Math.hypot(x, z);
      const phiV = Math.atan2(z, x);
      const sectorV = Math.exp(-Math.pow(angDiff(phiV, DRINK.phi) / 0.55, 2));
      const rEff = r - 1.1 * sectorV;
      const patch = fbm(x * 0.12 + 31, z * 0.12 + 17);
      tmp.copy(cGrass).lerp(cOlive, sstep(0.45, 0.75, patch));
      tmp.lerp(cDirt, sstep(0.55, 0.8, fbm(x * 0.07 + 91, z * 0.07 + 55)) * 0.7);
      // mud / wet ring around the bowl
      const wet = 1 - sstep(3.2, 5.0, rEff);
      tmp.lerp(cMud, clamp(wet * 1.15, 0, 1) * (h < 0.35 ? 1 : sstep(0.35, -0.1, h) * 0.4 + wet * 0.55));
      if (h < -0.05) tmp.lerp(cMud, 0.85);
      const shade = 0.82 + 0.18 * sstep(-0.6, 1.4, h);
      colors[i * 3] = tmp.r * shade;
      colors[i * 3 + 1] = tmp.g * shade;
      colors[i * 3 + 2] = tmp.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: groundDetailTex, roughness: 0.96, metalness: 0.0
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ======================================================================
  // 6. Water (ripples added in animation phase)
  // ======================================================================
  const waterGeo = new THREE.PlaneGeometry(9.8, 9.8, 104, 104);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.95,
    roughness: 0.3, metalness: 0.02
  });
  // r150 color management is off: hex would be read as linear (way too bright),
  // so set the deep-teal albedo explicitly in linear space
  waterMat.color.setRGB(0.020, 0.095, 0.085);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  scene.add(water);
  if (qs.has('solo')) {
    scene.traverse(o => { if (o.isMesh && o !== water && o !== sky) o.visible = false; });
  }
  if (qs.has('wcolor')) waterMat.color.set(qs.get('wcolor'));
  if (qs.has('wopacity')) waterMat.opacity = parseFloat(qs.get('wopacity'));
  if (qs.has('wrough')) waterMat.roughness = parseFloat(qs.get('wrough'));
  if (qs.has('wlambert')) {
    waterMat.dispose();
    const lm = new THREE.MeshLambertMaterial({
      color: waterMat.color.clone(), transparent: true, opacity: waterMat.opacity
    });
    water.material = lm;
  }
  const waterBasePos = waterGeo.attributes.position.array.slice();

  // ======================================================================
  // 7. Environment: rocks, grass tufts, acacia trees
  // ======================================================================
  {
    const rnd = mulberry32(9091);
    // rocks
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 1.0, flatShading: true });
    rockMat.color.setRGB(0.055, 0.048, 0.040);
    for (let i = 0; i < 9; i++) {
      const ang = rnd() * TAU;
      const rad = 4.7 + rnd() * 9;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const s = 0.22 + rnd() * 0.5;
      const geo = new THREE.IcosahedronGeometry(s, 1);
      const p = geo.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const j = 0.85 + 0.30 * hash2(v * 13 + i * 7, i * 3 + 1);
        p.setXYZ(v, p.getX(v) * j, p.getY(v) * j * 0.62, p.getZ(v) * j);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, rockMat);
      m.position.set(x, terrainH(x, z) + s * 0.18, z);
      m.rotation.y = rnd() * TAU;
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    }
    // grass tufts (merged into one geometry)
    const bladeTex = canvasTexture(128, 128, (ctx, w, h) => {
      const rnd2 = mulberry32(555);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 24; i++) {
        const x0 = 6 + rnd2() * (w - 12);
        const tipX = x0 + (rnd2() - 0.5) * 30;
        const tipY = 6 + rnd2() * 50;
        const grad = ctx.createLinearGradient(0, h, 0, tipY);
        const hue = rnd2();
        grad.addColorStop(0, hue < 0.5 ? '#6d6a33' : '#77683a');
        grad.addColorStop(1, hue < 0.5 ? '#c2b269' : '#cbb26a');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3.0 + rnd2() * 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0, h);
        ctx.quadraticCurveTo(x0 + (tipX - x0) * 0.3, h * 0.55, tipX, tipY);
        ctx.stroke();
      }
    });
    bladeTex.wrapS = bladeTex.wrapT = THREE.ClampToEdgeWrapping;
    const positions = [], uvs = [], colorsArr = [], indices = [];
    let vi = 0;
    const tuftCount = 460;
    for (let t = 0; t < tuftCount; t++) {
      const ang = rnd() * TAU;
      const rad = 5.2 + Math.pow(rnd(), 0.8) * 14;
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      const y = terrainH(x, z);
      const ht = 0.26 + rnd() * 0.34;
      const wd = ht * (0.9 + rnd() * 0.5);
      const rot = rnd() * TAU;
      const tint = 0.8 + rnd() * 0.4;
      for (let q2 = 0; q2 < 2; q2++) {
        const a = rot + q2 * Math.PI / 2;
        const dx = Math.cos(a) * wd * 0.5, dz = Math.sin(a) * wd * 0.5;
        positions.push(x - dx, y, z - dz, x + dx, y, z + dz, x + dx, y + ht, z + dz, x - dx, y + ht, z - dz);
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        for (let k = 0; k < 4; k++) colorsArr.push(tint, tint, tint * 0.95);
        indices.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
        vi += 4;
      }
    }
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    gGeo.setAttribute('color', new THREE.Float32BufferAttribute(colorsArr, 3));
    gGeo.setIndex(indices);
    gGeo.computeVertexNormals();
    const gMat = new THREE.MeshStandardMaterial({
      map: bladeTex, alphaTest: 0.42, side: THREE.DoubleSide,
      vertexColors: true, roughness: 0.9
    });
    const grass = new THREE.Mesh(gGeo, gMat);
    grass.receiveShadow = true;
    scene.add(grass);

    // acacia trees
    function addTree(tx, tz, scale, seed) {
      const rnd3 = mulberry32(seed);
      const grp = new THREE.Group();
      const baseY = terrainH(tx, tz);
      grp.position.set(tx, baseY, tz);
      const barkMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      barkMat.color.setRGB(0.060, 0.042, 0.026);
      // trunk polyline with a lean
      const leanA = rnd3() * TAU;
      const pts = [];
      let px = 0, pz = 0;
      const H = 4.2 * scale;
      const SEGN = 5;
      for (let i = 0; i <= SEGN; i++) {
        const f = i / SEGN;
        pts.push(new THREE.Vector3(
          px + Math.cos(leanA) * 0.55 * scale * f * f + (rnd3() - 0.5) * 0.12 * scale,
          H * f,
          pz + Math.sin(leanA) * 0.55 * scale * f * f + (rnd3() - 0.5) * 0.12 * scale
        ));
        px = pts[i].x; pz = pts[i].z;
      }
      for (let i = 0; i < SEGN; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = a.distanceTo(b);
        const r0 = (0.30 - 0.042 * i) * scale, r1 = (0.30 - 0.042 * (i + 1)) * scale;
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 7), barkMat);
        cyl.position.copy(a).add(b).multiplyScalar(0.5);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        cyl.castShadow = true;
        grp.add(cyl);
      }
      // branches
      const top = pts[SEGN];
      for (let b = 0; b < 3; b++) {
        const a = rnd3() * TAU;
        const end = top.clone().add(new THREE.Vector3(Math.cos(a) * (0.9 + rnd3() * 0.7) * scale, (0.5 + rnd3() * 0.5) * scale, Math.sin(a) * (0.9 + rnd3() * 0.7) * scale));
        const len = top.distanceTo(end);
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.09 * scale, len, 6), barkMat);
        cyl.position.copy(top).add(end).multiplyScalar(0.5);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(top).normalize());
        cyl.castShadow = true;
        grp.add(cyl);
      }
      // flat canopy
      const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      leafMat.color.setRGB(0.055, 0.075, 0.030);
      const leafMat2 = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      leafMat2.color.setRGB(0.042, 0.060, 0.024);
      for (let c = 0; c < 8; c++) {
        const a = rnd3() * TAU, rr = rnd3() * 1.9 * scale;
        const s = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), c % 2 ? leafMat : leafMat2);
        s.position.set(
          top.x + Math.cos(a) * rr,
          top.y + (0.02 + rnd3() * 0.45) * scale,
          top.z + Math.sin(a) * rr
        );
        const sc = (0.9 + rnd3() * 0.8) * scale;
        s.scale.set(sc * 1.5, sc * 0.38, sc * 1.35);
        s.castShadow = true;
        grp.add(s);
      }
      scene.add(grp);
    }
    addTree(-15, -11, 1.25, 101);
    addTree(13.5, -15, 1.05, 202);
    addTree(17, 6.5, 1.4, 303);
    addTree(-12, 13, 0.9, 404);
  }

  // ======================================================================
  // 8. Giraffe rig (procedural, articulated)
  // ======================================================================
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  function solve2Bone(anchor, target, L1, L2, bendDir, outElbow) {
    const d = new THREE.Vector3().subVectors(target, anchor);
    let dist = d.length();
    if (dist < 1e-6) { d.set(0, -1, 0); dist = 1; }
    const n = d.clone().divideScalar(dist);
    const dc = clamp(dist, Math.abs(L1 - L2) + 0.03, (L1 + L2) * 0.995);
    const a = (L1 * L1 - L2 * L2 + dc * dc) / (2 * dc);
    const hh = Math.sqrt(Math.max(1e-4, L1 * L1 - a * a));
    const bend = bendDir.clone().addScaledVector(n, -bendDir.dot(n));
    if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1);
    bend.normalize();
    outElbow.copy(anchor).addScaledVector(n, a).addScaledVector(bend, hh);
    return outElbow;
  }

  // FABRIK chain solver: returns points P0..Pn (P0 = base, last = target-ish)
  function solveChain(base, target, lens, iters, bias) {
    const n = lens.length;
    const pts = [];
    const dir = new THREE.Vector3().subVectors(target, base);
    if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
    dir.normalize();
    // break collinearity so FABRIK converges to a bent (giraffe-like) chain
    dir.y += 0.30;
    dir.normalize();
    let total = 0; for (const l of lens) total += l;
    let acc = 0;
    pts.push(base.clone());
    for (let i = 0; i < n; i++) {
      acc += lens[i];
      pts.push(base.clone().addScaledVector(dir, acc));
    }
    const tmp = new THREE.Vector3();
    for (let it = 0; it < iters; it++) {
      // backward
      pts[n].copy(target);
      for (let i = n - 1; i >= 0; i--) {
        tmp.subVectors(pts[i], pts[i + 1]);
        if (tmp.lengthSq() < 1e-10) tmp.set(0, 1, 0);
        tmp.normalize();
        pts[i].copy(pts[i + 1]).addScaledVector(tmp, lens[i]);
      }
      // gentle upward arch bias so the neck keeps a giraffe-like curve
      if (bias) {
        pts[1].y += bias;
        if (n > 2) pts[2].y += bias * 0.5;
      }
      // forward
      pts[0].copy(base);
      for (let i = 0; i < n; i++) {
        tmp.subVectors(pts[i + 1], pts[i]);
        if (tmp.lengthSq() < 1e-10) tmp.set(0, 1, 0);
        tmp.normalize();
        pts[i + 1].copy(pts[i]).addScaledVector(tmp, lens[i]);
      }
    }
    // lock the target with a few clean iterations so the muzzle really lands there
    for (let it = 0; it < 4; it++) {
      pts[n].copy(target);
      for (let i = n - 1; i >= 0; i--) {
        tmp.subVectors(pts[i], pts[i + 1]);
        if (tmp.lengthSq() < 1e-10) tmp.set(0, 1, 0);
        tmp.normalize();
        pts[i].copy(pts[i + 1]).addScaledVector(tmp, lens[i]);
      }
      pts[0].copy(base);
      for (let i = 0; i < n; i++) {
        tmp.subVectors(pts[i + 1], pts[i]);
        if (tmp.lengthSq() < 1e-10) tmp.set(0, 1, 0);
        tmp.normalize();
        pts[i + 1].copy(pts[i]).addScaledVector(tmp, lens[i]);
      }
    }
    return pts;
  }

  function buildGiraffe(cfg) {
    const g = { cfg };
    const coatTex = makeCoatTexture(cfg.coat);
    const legTex = makeLegTexture(cfg.coat);

    function cloneTex(tex, rx, ry) {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return t;
    }

    const HL = cfg.headLen;
    const chunk = cfg.headChunk || 1.0;

    const bodyMat = new THREE.MeshStandardMaterial({ map: cloneTex(coatTex, 1.9, 1.15), roughness: 0.88, metalness: 0 });
    const neckMat = new THREE.MeshStandardMaterial({ map: cloneTex(coatTex, 1.6, 2.2), roughness: 0.88, metalness: 0 });
    const headMat = new THREE.MeshStandardMaterial({ map: cloneTex(coatTex, 3.2, 3.2), roughness: 0.85, metalness: 0 });
    const legMat = new THREE.MeshStandardMaterial({ map: legTex, roughness: 0.9, metalness: 0 });
    const hoofMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
    hoofMat.color.setRGB(0.022, 0.019, 0.016);
    const darkMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    darkMat.color.setRGB(0.014, 0.010, 0.007);
    const noseMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    noseMat.color.setRGB(0.055, 0.038, 0.024);
    const eyeMat = new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.1 });
    eyeMat.color.setRGB(0.012, 0.008, 0.005);

    // ---- torso (world-placed group; +X forward, +Y up, +Z right) ----
    const torso = new THREE.Group();
    const L = cfg.bodyLen, R = cfg.bodyR;
    function blob(mat, sx, sy, sz, px, py, pz) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat);
      m.scale.set(sx, sy, sz);
      m.position.set(px, py, pz);
      m.castShadow = true;
      torso.add(m);
      return m;
    }
    blob(bodyMat, L * 0.52, R, R * 0.90, 0, 0, 0);                       // barrel
    blob(bodyMat, L * 0.30, cfg.chestR * 0.98, cfg.chestR * 0.86, L * 0.30, 0.03, 0); // chest
    blob(bodyMat, L * 0.30, R * 0.97, R * 0.88, -L * 0.32, 0.05, 0);     // rump
    blob(bodyMat, L * 0.16, R * 0.42, R * 0.55, L * 0.20, R * 0.78, 0);  // wither hump
    g.torso = torso;
    scene.add(torso);

    // ---- tail (child of torso) ----
    const tailGroup = new THREE.Group();
    tailGroup.position.set(-L * 0.55, R * 0.45, 0);
    {
      const TL = cfg.tailLen;
      const curve = new THREE.CatmullRomCurve3([
        V3(0, 0, 0), V3(-0.10 * TL, -0.38 * TL, 0.02), V3(-0.03 * TL, -0.72 * TL, 0.05), V3(0.12 * TL, -0.97 * TL, 0.06)
      ]);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, cfg.tailR, 7), neckMat);
      tube.castShadow = true;
      tailGroup.add(tube);
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(cfg.tailTuftR, 10, 8), darkMat);
      tuft.position.set(0.12 * TL, -0.99 * TL, 0.06);
      tuft.scale.set(1, 1.7, 1);
      tuft.castShadow = true;
      tailGroup.add(tuft);
    }
    torso.add(tailGroup);
    g.tailGroup = tailGroup;

    // ---- neck: one smooth deformed tube (fixed topology, rebuilt per frame) ----
    const NECK_N = 22, NECK_M = 10;
    const neckGeo = new THREE.BufferGeometry();
    {
      const posArr = new Float32Array(NECK_N * NECK_M * 3);
      const uvArr = new Float32Array(NECK_N * NECK_M * 2);
      const idx = [];
      for (let i = 0; i < NECK_N; i++) {
        for (let j = 0; j < NECK_M; j++) {
          uvArr[(i * NECK_M + j) * 2] = j / NECK_M;
          uvArr[(i * NECK_M + j) * 2 + 1] = i / (NECK_N - 1);
        }
      }
      for (let i = 0; i < NECK_N - 1; i++) {
        for (let j = 0; j < NECK_M; j++) {
          const a = i * NECK_M + j;
          const b = i * NECK_M + (j + 1) % NECK_M;
          const c = (i + 1) * NECK_M + j;
          const d = (i + 1) * NECK_M + (j + 1) % NECK_M;
          idx.push(a, c, b, b, c, d);
        }
      }
      neckGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      neckGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      neckGeo.setIndex(idx);
    }
    const neckTube = new THREE.Mesh(neckGeo, neckMat);
    neckTube.castShadow = true;
    neckTube.frustumCulled = false;
    scene.add(neckTube);
    g.neckTube = neckTube;
    // blend sphere hiding the neck-shoulder seam
    {
      const bs = new THREE.Mesh(new THREE.SphereGeometry(cfg.neckR[0] * 1.08, 12, 10), neckMat);
      bs.position.set(cfg.bodyLen * 0.40, cfg.bodyR * 0.62, 0);
      bs.castShadow = true;
      torso.add(bs);
    }

    // head group: origin at neck-head joint, +X toward muzzle tip
    const head = new THREE.Group();
    {
      const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), headMat);
      skull.scale.set(HL * 0.30 * chunk, HL * 0.23 * chunk, HL * 0.20 * chunk + cfg.headW * 0.30);
      skull.position.set(HL * 0.13, HL * 0.02, 0);
      skull.castShadow = true;
      head.add(skull);

      const bridge = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), headMat);
      bridge.scale.set(HL * 0.27, HL * 0.125 * chunk, HL * 0.10 * chunk);
      bridge.position.set(HL * 0.42, -HL * 0.05, 0);
      bridge.castShadow = true;
      head.add(bridge);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), noseMat);
      nose.scale.set(HL * 0.10, HL * 0.085 * chunk, HL * 0.085 * chunk);
      nose.position.set(HL * 0.60, -HL * 0.085, 0);
      nose.castShadow = true;
      head.add(nose);

      const mouth = new THREE.Mesh(new THREE.BoxGeometry(HL * 0.13, HL * 0.016, HL * 0.10), darkMat);
      mouth.position.set(HL * 0.55, -HL * 0.125, 0);
      head.add(mouth);

      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(HL * 0.05 * (cfg.bigEyes ? 1.12 : 1), 12, 10), eyeMat);
        eye.position.set(HL * 0.16, HL * 0.08, s * (HL * 0.15 * chunk + cfg.headW * 0.24));
        eye.scale.set(1, 1, 0.75);
        head.add(eye);

        // ear
        const ear = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 9), headMat);
        ear.scale.set(HL * 0.105, HL * 0.30 * chunk, HL * 0.045);
        const earDir = V3(-0.30, 0.72, s * 0.62).normalize();
        ear.quaternion.setFromUnitVectors(V3(0, 1, 0), earDir);
        ear.position.set(HL * 0.03, HL * 0.16, s * (HL * 0.13 * chunk + cfg.headW * 0.30));
        ear.castShadow = true;
        head.add(ear);

        // ossicone
        const oss = new THREE.Mesh(new THREE.CylinderGeometry(HL * 0.030, HL * 0.038, HL * 0.17, 8), headMat);
        const ossDir = V3(-0.12, 1, s * 0.18).normalize();
        oss.quaternion.setFromUnitVectors(V3(0, 1, 0), ossDir);
        oss.position.set(HL * 0.05, HL * 0.24, s * HL * 0.055);
        oss.castShadow = true;
        head.add(oss);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(HL * (cfg.bigKnob ? 0.062 : 0.048), 10, 8), darkMat);
        knob.position.set(HL * 0.05 + ossDir.x * HL * 0.095, HL * 0.24 + ossDir.y * HL * 0.095, s * HL * 0.055 + ossDir.z * HL * 0.095);
        knob.castShadow = true;
        head.add(knob);
      }
    }
    scene.add(head);
    g.head = head;

    // ---- legs (world-placed): 0 LF, 1 RF, 2 LH, 3 RH ----
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const upper = new THREE.Group();
      const um = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.legR[1], cfg.legR[0], cfg.legL1, 10, 1), legMat);
      um.position.y = -cfg.legL1 / 2;
      um.castShadow = true;
      upper.add(um);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(cfg.legR[1] * 1.22, 10, 8), legMat);
      knee.castShadow = true;
      upper.add(knee);
      knee.position.y = -cfg.legL1;
      scene.add(upper);

      const lower = new THREE.Group();
      const lm = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.legR[2], cfg.legR[3], cfg.legL2, 9, 1), legMat);
      lm.position.y = -cfg.legL2 / 2;
      lm.castShadow = true;
      lower.add(lm);
      scene.add(lower);

      const hoof = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.hoofR * 0.92, cfg.hoofR * 1.1, cfg.hoofH, 10), hoofMat);
      hoof.castShadow = true;
      scene.add(hoof);

      legs.push({ upper, lower, hoof });
    }
    g.legs = legs;

    // anchor locals for legs
    g.anchors = [
      V3(cfg.shoulderX, cfg.shoulderY, cfg.legZ),    // LF
      V3(cfg.shoulderX, cfg.shoulderY, -cfg.legZ),   // RF
      V3(cfg.hipX, cfg.hipY, cfg.legZ),              // LH
      V3(cfg.hipX, cfg.hipY, -cfg.legZ)              // RH
    ];

    // place everything from a pose
    const _elbow = new THREE.Vector3();
    const _anchor = new THREE.Vector3();
    const _dir = new THREE.Vector3();
    const _bend = new THREE.Vector3();
    const DOWN = V3(0, -1, 0);

    g.applyPose = function (pose) {
      const c = g.cfg;
      torso.position.copy(pose.torsoPos);
      torso.quaternion.copy(pose.torsoQuat);
      torso.updateMatrixWorld(true);
      tailGroup.rotation.set(pose.tailRotX, 0, pose.tailRotZ);

      // legs (2-bone IK in world space)
      for (let i = 0; i < 4; i++) {
        _anchor.copy(g.anchors[i]);
        torso.localToWorld(_anchor);
        const target = pose.footTargets[i];
        const bendDir = (i < 2) ? _bend.copy(pose.fwdAxis).negate() : pose.fwdAxis;
        solve2Bone(_anchor, target, c.legL1, c.legL2, bendDir, _elbow);
        const leg = g.legs[i];
        leg.upper.position.copy(_anchor);
        _dir.subVectors(_elbow, _anchor).normalize();
        leg.upper.quaternion.setFromUnitVectors(DOWN, _dir);
        leg.lower.position.copy(_elbow);
        _dir.subVectors(target, _elbow).normalize();
        leg.lower.quaternion.setFromUnitVectors(DOWN, _dir);
        // hoof stays vertical, planted on the ground at the foot position
        leg.hoof.position.set(target.x, target.y - c.hoofH / 2, target.z);
      }

      // neck: deform the tube along the solved chain (P0..P3)
      const pts = pose.neckPts;
      const curve = new THREE.CatmullRomCurve3([pts[0], pts[1], pts[2], pts[3]], false, 'catmullrom', 0.5);
      const posAttr = g.neckTube.geometry.attributes.position;
      const side = new THREE.Vector3(), upv = new THREE.Vector3();
      const C = new THREE.Vector3(), T = new THREE.Vector3();
      for (let i = 0; i < NECK_N; i++) {
        const u = i / (NECK_N - 1);
        curve.getPoint(u, C);
        curve.getTangent(u, T);
        side.crossVectors(T, V3(0, 1, 0));
        if (side.lengthSq() < 1e-6) side.crossVectors(T, V3(1, 0, 0));
        side.normalize();
        upv.crossVectors(side, T).normalize();
        const r = lerp(c.neckR[0], c.neckR[3], u);
        for (let j = 0; j < NECK_M; j++) {
          const ang = (j / NECK_M) * TAU;
          const ca = Math.cos(ang) * r, sa = Math.sin(ang) * r;
          posAttr.setXYZ(i * NECK_M + j,
            C.x + side.x * ca + upv.x * sa,
            C.y + side.y * ca + upv.y * sa,
            C.z + side.z * ca + upv.z * sa);
        }
      }
      posAttr.needsUpdate = true;
      g.neckTube.geometry.computeVertexNormals();

      // head at the neck tip
      const fDir = _dir.subVectors(pts[4], pts[3]).normalize();
      const up = V3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(fDir, up);
      if (right.lengthSq() < 1e-6) right.set(0, 0, 1);
      right.normalize();
      const up2 = new THREE.Vector3().crossVectors(right, fDir).normalize();
      const m4 = new THREE.Matrix4().makeBasis(fDir, up2, right);
      g.head.position.copy(pts[3]);
      g.head.quaternion.setFromRotationMatrix(m4);
    };

    return g;
  }

  // ======================================================================
  // 9. Animal configurations
  // ======================================================================
  const ADULT = {
    name: 'mother',
    bodyLen: 2.30, bodyR: 0.50, chestR: 0.55,
    standH: 2.30,
    neckLens: [0.98, 0.90, 0.76],
    neckR: [0.285, 0.235, 0.185, 0.150],
    headLen: 0.80, headW: 0.235, headChunk: 1.0, bigEyes: false, bigKnob: false,
    legL1: 1.18, legL2: 1.40, hoofH: 0.15, hoofR: 0.105,
    legR: [0.165, 0.112, 0.064, 0.048],
    tailLen: 1.0, tailR: 0.034, tailTuftR: 0.062,
    shoulderX: 0.70, hipX: -0.74, shoulderY: -0.16, hipY: -0.12, legZ: 0.27,
    anchorFore: 0.72, anchorHind: -0.86,
    liftH: 0.17,
    neckBias: 0.035,
    splayAmt: 0.45,
    coat: MOTHER_COAT
  };
  const CALF = {
    name: 'calf',
    bodyLen: 1.32, bodyR: 0.385, chestR: 0.41,
    standH: 0.99,
    neckLens: [0.40, 0.33, 0.25],
    neckR: [0.185, 0.155, 0.125, 0.100],
    headLen: 0.47, headW: 0.185, headChunk: 1.18, bigEyes: true, bigKnob: true,
    legL1: 0.52, legL2: 0.60, hoofH: 0.085, hoofR: 0.060,
    legR: [0.082, 0.056, 0.036, 0.028],
    tailLen: 0.52, tailR: 0.022, tailTuftR: 0.042,
    shoulderX: 0.42, hipX: -0.44, shoulderY: -0.11, hipY: -0.09, legZ: 0.20,
    anchorFore: 0.40, anchorHind: -0.48,
    liftH: 0.10,
    neckBias: 0.028,
    splayAmt: 0,
    bigEyes: true,
    coat: CALF_COAT
  };

  const mother = buildGiraffe(ADULT);
  const calf = buildGiraffe(CALF);

  // ======================================================================
  // 10. Choreography: distance profiles, baked foot tracks, pose solver
  // ======================================================================
  const CH = { stopStart: 6.1, stopDur: 3.9 };
  CH.stopEnd = CH.stopStart + CH.stopDur;

  // mother speed shape (periodic, smooth); normalized below so D(T) = L
  function motherW(t) {
    const tA = CH.stopStart, tB = CH.stopEnd;
    let w = 0.82 + 0.18 * sstep(0, 0.8, t);
    w *= 1 - 0.18 * sstep(LOOP_T - 0.8, LOOP_T, t);
    w *= Math.max(1 - sstep(tA - 0.7, tA, t), sstep(tB, tB + 0.7, t));
    return w;
  }

  const SIM_DT = 1 / 240;
  const SIM_N = Math.round(LOOP_T / SIM_DT);
  const mWint = new Float64Array(SIM_N + 1);
  {
    let acc = 0;
    for (let i = 1; i <= SIM_N; i++) {
      acc += 0.5 * (motherW((i - 1) * SIM_DT) + motherW(i * SIM_DT)) * SIM_DT;
      mWint[i] = acc;
    }
  }
  const M_SPEED = PATH_LEN / mWint[SIM_N];
  const mOwn = new Float64Array(SIM_N + 1);
  for (let i = 0; i <= SIM_N; i++) mOwn[i] = M_SPEED * mWint[i];
  const M_IN = mOwn[Math.round(CH.stopStart / SIM_DT)];

  // calf: follows mother with a lag, brakes when too close, stumbles mid-cycle
  const CALF_LAG = 2.7, CALF_GAP = 3.6;
  function calfDip(t) {
    return 1 - 0.88 * (sstep(11.2, 11.7, t) - sstep(12.6, 13.4, t));
  }
  const cOwnRaw = new Float64Array(SIM_N + 1);
  {
    let acc = 0;
    for (let i = 1; i <= SIM_N; i++) {
      const t0 = (i - 1) * SIM_DT, t1 = i * SIM_DT;
      const v0 = M_SPEED * motherW(((t0 - CALF_LAG) % LOOP_T + LOOP_T) % LOOP_T) * calfDip(t0);
      const v1 = M_SPEED * motherW(((t1 - CALF_LAG) % LOOP_T + LOOP_T) % LOOP_T) * calfDip(t1);
      acc += 0.5 * (v0 + v1) * SIM_DT;
      cOwnRaw[i] = acc;
    }
  }
  const C_DEFICIT = PATH_LEN - cOwnRaw[SIM_N];
  const cOwn = new Float64Array(SIM_N + 1);
  for (let i = 0; i <= SIM_N; i++) cOwn[i] = cOwnRaw[i] + C_DEFICIT * sstep(15.0, 18.0, i * SIM_DT);

  // start offsets: mother reaches the drinking spot exactly at stopStart
  const S0 = ((DRINK.s - M_IN) % PATH_LEN + PATH_LEN) % PATH_LEN;
  const S0C = ((S0 - 5.0) % PATH_LEN + PATH_LEN) % PATH_LEN;

  function sampleArr(arr, t) {
    let x = t / SIM_DT;
    x = ((x % SIM_N) + SIM_N) % SIM_N;
    const i = Math.floor(x), f = x - i;
    return arr[i] * (1 - f) + arr[Math.min(i + 1, SIM_N)] * f;
  }
  function motherOwn(t) { return sampleArr(mOwn, t); }
  function motherAbs(t) { return S0 + motherOwn(t); }
  function calfOwn(t) { return sampleArr(cOwn, t); }
  function calfAbs(t) {
    const a = motherAbs(t) - CALF_GAP;
    const b = S0C + calfOwn(t);
    const m = Math.min(a, b);
    return m - 0.5 * Math.log(1 + Math.exp(-Math.abs(a - b) / 0.5));
  }

  // ---- foot planting geometry ----
  function wrapDelta(d) {
    let x = d % PATH_LEN;
    if (x > PATH_LEN / 2) x -= PATH_LEN;
    if (x < -PATH_LEN / 2) x += PATH_LEN;
    return x;
  }
  function splayAt(cfg, sAbs, f) {
    if (!cfg.splayAmt || f >= 2) return 0;
    return cfg.splayAmt * Math.exp(-Math.pow(wrapDelta(sAbs - DRINK.s) / 1.5, 2));
  }
  const _pp = new THREE.Vector3(), _pt = new THREE.Vector3();
  function plantPoint(cfg, sBase, f, out) {
    const sp = splayAt(cfg, sBase + (f < 2 ? cfg.anchorFore : cfg.anchorHind), f);
    const s2 = sBase + (f < 2 ? cfg.anchorFore : cfg.anchorHind) + 0.15 * sp;
    pathAt(s2, _pp);
    pathTangentAt(s2, _pt);
    const side = (f === 0 || f === 2) ? 1 : -1;
    const lat = side * (cfg.legZ + sp);
    out = out || new THREE.Vector3();
    out.set(_pp.x - _pt.z * lat, terrainH(_pp.x - _pt.z * lat, _pp.z + _pt.x * lat) + cfg.hoofH, _pp.z + _pt.x * lat);
    return out;
  }

  // ---- walk-cycle bake: deterministic, foot-locked, periodic ----
  function bakeFeet(cfg, absFn, ownWrapped, M, forced) {
    // continuous own-distance across cycles so the beat grid stays periodic
    const ownFn = (t) => Math.floor(t / LOOP_T) * PATH_LEN + ownWrapped(t);
    const bd = PATH_LEN / M;
    const lead = 0.30 * bd;
    const dt = 1 / 120;
    const tStart = -3 * LOOP_T, tEnd = 2 * LOOP_T;
    const steps = Math.round((tEnd - tStart) / dt);
    const tracks = [[], [], [], []];
    const st = [];
    for (let f = 0; f < 4; f++) st.push({ plant: null, openSeg: null, swing: null });

    function velAt(t) { return (ownFn(t + 0.05) - ownFn(t - 0.05)) / 0.1; }
    function startSwing(f, t, forcedTarget) {
      const s = st[f];
      if (s.openSeg) s.openSeg.t1 = t;
      const from = s.plant.clone();
      const to = forcedTarget ? forcedTarget.clone()
        : plantPoint(cfg, absFn(t) + lead, f);
      const dur = forcedTarget ? 0.55 : clamp(0.5 * bd / Math.max(velAt(t), 0.05), 0.16, 0.9);
      s.swing = { t0: t, t1: t + dur, from, to };
      s.openSeg = null;
      tracks[f].push({ t0: t, t1: t + dur, type: 1, from, to, lift: cfg.liftH * (forcedTarget ? 0.75 : 1) });
    }
    function land(f, t) {
      const s = st[f];
      if (!s.swing) return;
      s.plant = s.swing.to.clone();
      s.swing = null;
      s.openSeg = { t0: t };
      tracks[f].push({ t0: t, t1: 1e9, type: 0, from: s.plant, to: s.plant, lift: 0 });
    }
    // initial stance
    for (let f = 0; f < 4; f++) {
      st[f].plant = plantPoint(cfg, absFn(tStart) + lead, f);
      st[f].openSeg = { t0: tStart };
      tracks[f].push({ t0: tStart, t1: 1e9, type: 0, from: st[f].plant, to: st[f].plant, lift: 0 });
    }
    let nextJ = Math.floor(ownFn(tStart) / bd) + 1;
    let fi = 0;
    for (let i = 0; i <= steps; i++) {
      const t = tStart + i * dt;
      const D = ownFn(t);
      while (nextJ * bd <= D) {
        const pair = ((nextJ % 2) + 2) % 2;
        const feet = pair === 0 ? [0, 3] : [1, 2];
        for (const f of feet) startSwing(f, t, null);
        nextJ++;
      }
      while (fi < forced.length && forced[fi].t <= t) {
        const fs = forced[fi];
        if (st[fs.f].swing) { fs.t += 0.15; continue; }
        startSwing(fs.f, fs.t, plantPoint(cfg, DRINK.s + 0.15 * bd, fs.f));
        fi++;
      }
      for (let f = 0; f < 4; f++) if (st[f].swing && t >= st[f].swing.t1) land(f, st[f].swing.t1);
    }
    // keep raw segment times (they may extend past the loop boundaries so that
    // mid-swing/stance phases stay continuous across the wrap); drop only
    // segments that lie entirely outside [0, LOOP_T)
    for (let f = 0; f < 4; f++) {
      tracks[f] = tracks[f].filter(sg => sg.t1 > 0 && sg.t0 < LOOP_T);
    }
    return tracks;
  }
  const forcedSteps = [
    { f: 0, t: CH.stopStart - 1.5 },
    { f: 1, t: CH.stopStart - 1.2 }
  ];
  const mTracks = bakeFeet(ADULT, motherAbs, motherOwn, 26, forcedSteps);
  const cTracks = bakeFeet(CALF, calfAbs, calfOwn, 46, []);

  function segAt(track, t) {
    let lo = 0, hi = track.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (track[mid].t0 <= t) lo = mid; else hi = mid - 1;
    }
    return track[lo];
  }
  function footPosAt(track, t, out) {
    const s = segAt(track, t);
    out = out || new THREE.Vector3();
    if (s.type === 0) { out.copy(s.from); return out; }
    const u = clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
    const e = u * u * (3 - 2 * u);
    out.lerpVectors(s.from, s.to, e);
    out.y += s.lift * Math.pow(Math.sin(Math.PI * u), 1.2);
    return out;
  }

  // ---- drinking geometry ----
  const YAW_SIGN = (() => {
    const tan = pathTangentAt(DRINK.s, new THREE.Vector3());
    const psi0 = Math.atan2(tan.z, tan.x);
    const psiIn = Math.atan2(DRINK.inward.z, DRINK.inward.x);
    let d = psiIn - psi0;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return Math.sign(d) || 1;
  })();
  const DRINK_DIR = V3(DRINK.pos.x, 0, DRINK.pos.z).normalize();
  const DRINK_RW = (() => {
    for (let r = 2.0; r < 6.5; r += 0.02) {
      if (terrainH(DRINK_DIR.x * r, DRINK_DIR.z * r) > 0) return r - 0.02;
    }
    return 3.5;
  })();
  let DRINKWP = V3(DRINK_DIR.x * (DRINK_RW - 0.3), WATER_Y + 0.02, DRINK_DIR.z * (DRINK_RW - 0.3));
  {
    // make sure the drinking pose is actually reachable
    const reach = ADULT.neckLens[0] + ADULT.neckLens[1] + ADULT.neckLens[2] + ADULT.headLen;
    const tan = pathTangentAt(DRINK.s, new THREE.Vector3());
    const psi = Math.atan2(tan.z, tan.x) + YAW_SIGN * 0.95;
    const q = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), -psi);
    const torsoPos = V3(DRINK.pos.x, terrainH(DRINK.pos.x, DRINK.pos.z) + ADULT.standH - 0.22, DRINK.pos.z);
    const nb = V3(ADULT.bodyLen * 0.40, ADULT.bodyR * 0.62, 0).applyQuaternion(q).add(torsoPos);
    for (let i = 0; i < 6; i++) {
      if (nb.distanceTo(DRINKWP) < reach * 0.93) break;
      const rad = Math.max(2.4, Math.hypot(DRINKWP.x, DRINKWP.z) - 0.2);
      DRINKWP = V3(DRINK_DIR.x * rad, WATER_Y + 0.02, DRINK_DIR.z * rad);
    }
  }

  // ---- full pose solver (pure function of time) ----
  function bez(a, b, c, u, out) {
    out = out || new THREE.Vector3();
    const iu = 1 - u;
    out.set(0, 0, 0)
      .addScaledVector(a, iu * iu)
      .addScaledVector(b, 2 * iu * u)
      .addScaledVector(c, u * u);
    return out;
  }
  function computePose(g, t, isMother) {
    const c = g.cfg;
    const absFn = isMother ? motherAbs : calfAbs;
    const ownFn = isMother ? motherOwn : calfOwn;
    const tracks = isMother ? mTracks : cTracks;
    const absS = absFn(t);
    const pos = pathAt(absS, new THREE.Vector3());
    const tan = pathTangentAt(absS, new THREE.Vector3());
    const own = ownFn(t);
    const bd = PATH_LEN / (isMother ? 26 : 46);

    let yawEnv = 0;
    if (isMother) {
      yawEnv = sstep(CH.stopStart - 0.9, CH.stopStart - 0.1, t) * (1 - sstep(CH.stopEnd - 0.3, CH.stopEnd + 0.7, t));
    }
    const psi = Math.atan2(tan.z, tan.x) + YAW_SIGN * 0.95 * yawEnv;
    const fwd = V3(Math.cos(psi), 0, Math.sin(psi));
    const right = V3(-Math.sin(psi), 0, Math.cos(psi));

    // feet
    const footTargets = [];
    let planY = 0;
    for (let f = 0; f < 4; f++) {
      const p = footPosAt(tracks[f], t);
      footTargets.push(p);
      const sg = segAt(tracks[f], t);
      if (sg.type === 1) {
        const u = clamp((t - sg.t0) / (sg.t1 - sg.t0), 0, 1);
        planY += lerp(sg.from.y, sg.to.y, u * u * (3 - 2 * u));
      } else {
        planY += sg.from.y;
      }
    }
    planY /= 4;

    // stumble envelope (calf only)
    const e = isMother ? 0 : sstep(11.35, 11.7, t) * (1 - sstep(12.4, 13.1, t));

    const bobY = 0.02 * Math.sin(Math.PI * own / bd) + 0.012 * Math.sin(TAU * 2 * t / LOOP_T + 1.3);
    const splayDrop = isMother
      ? 0.30 * sstep(CH.stopStart - 0.7, CH.stopStart + 0.1, t) * (1 - sstep(CH.stopEnd - 0.4, CH.stopEnd + 0.4, t))
      : 0;
    const torsoY = planY + c.standH - splayDrop - 0.15 * e + bobY;

    const hF = terrainH(pos.x + fwd.x * 0.6, pos.z + fwd.z * 0.6);
    const hB = terrainH(pos.x - fwd.x * 0.6, pos.z - fwd.z * 0.6);
    const hR = terrainH(pos.x + right.x * 0.5, pos.z + right.z * 0.5);
    const hL = terrainH(pos.x - right.x * 0.5, pos.z - right.z * 0.5);
    const pitch = clamp(Math.atan2(hF - hB, 1.2) * 0.7, -0.22, 0.22)
      + 0.012 * Math.sin(Math.PI * own / bd + 0.5) + 0.35 * e;
    const roll = clamp(Math.atan2(hR - hL, 1.2) * 0.5, -0.15, 0.15)
      + 0.018 * Math.sin(Math.PI * own / bd + 1.0)
      + e * (0.16 + 0.10 * Math.sin((t - 11.7) * 10) * Math.exp(-Math.max(0, t - 11.7) * 1.2));

    const torsoPos = V3(pos.x, torsoY, pos.z);
    const torsoQuat = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), -psi)
      .multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), pitch))
      .multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), roll));

    // neck
    const nbLocal = V3(c.bodyLen * 0.40, c.bodyR * 0.62, 0);
    const neckBaseWorld = nbLocal.clone().applyQuaternion(torsoQuat).add(torsoPos);
    const NL = c.neckLens[0] + c.neckLens[1] + c.neckLens[2];
    const walkM = neckBaseWorld.clone()
      .addScaledVector(fwd, NL * 0.55 + 0.04 * Math.sin(Math.PI * own / bd))
      .add(V3(0, NL * 0.58 + 0.05 * Math.sin(Math.PI * own / bd + 0.7), 0));
    walkM.addScaledVector(fwd, 0.04 * Math.sin(TAU * 2 * t / LOOP_T + 0.9));
    if (!isMother && e > 0) {
      // head drops toward the ground while stumbling
      walkM.addScaledVector(V3(0, 1, 0), -0.45 * e * NL);
      walkM.addScaledVector(fwd, 0.25 * e * NL);
    }

    let muzzleTarget = walkM;
    if (isMother && t > CH.stopStart - 0.25 && t < CH.stopEnd + 0.05) {
      const tA = CH.stopStart;
      const tLap0 = tA + 0.7, tLap1 = tA + 2.6, tLift1 = tA + 3.3;
      if (t < tLap0) {
        const u = sstep(tA - 0.25, tLap0, t);
        const ctrl = walkM.clone().lerp(DRINKWP, 0.5).add(V3(0, 0.35, 0));
        muzzleTarget = bez(walkM, ctrl, DRINKWP, u);
      } else if (t < tLap1) {
        const p = ((t - tLap0) / 0.62) % 1;
        const dip = Math.pow(Math.sin(Math.PI * p), 2);
        muzzleTarget = DRINKWP.clone().add(V3(0, 0.013 + 0.115 * dip, 0));
        muzzleTarget.addScaledVector(DRINK.inward, 0.03 * Math.sin(TAU * p));
      } else if (t < tLift1) {
        const u = sstep(tLap1, tLift1, t);
        const ctrl = DRINKWP.clone().lerp(walkM, 0.5).add(V3(0, 0.45, 0));
        muzzleTarget = bez(DRINKWP, ctrl, walkM, u);
      } else {
        muzzleTarget = walkM;
      }
    }
    const reach = NL + c.headLen;
    const dv = muzzleTarget.clone().sub(neckBaseWorld);
    const dl = dv.length();
    if (dl > reach * 0.97) muzzleTarget.copy(neckBaseWorld).addScaledVector(dv, (reach * 0.97) / dl);
    // arch bias only while the neck is held up (walking); reduced when reaching water
    const bias = 0.012 + (c.neckBias - 0.012) * (1 - sstep(0.70, 0.85, dl / reach));
    const lens4 = c.neckLens.concat([c.headLen]);
    const neckPts = solveChain(neckBaseWorld, muzzleTarget, lens4, 6, bias);

    const tailRotZ = 0.16 * Math.sin(TAU * 3 * t / LOOP_T + 0.7)
      + (isMother ? 0.10 * Math.sin(TAU * 5 * t / LOOP_T + 2.1) : 0)
      - 0.45 * e;
    const tailRotX = 0.10 * Math.sin(TAU * 2 * t / LOOP_T + 1.9);

    return {
      torsoPos, torsoQuat, footTargets, neckBaseWorld, neckPts,
      muzzleWorld: neckPts[4].clone(),
      fwdAxis: fwd, rightAxis: right, tailRotZ, tailRotX, e
    };
  }

  // ======================================================================
  // 10.5 Water ripples + drips (precomputed, periodic events)
  // ======================================================================
  const rippleEvents = [];
  const drops = [];
  const dropMeshes = [];
  {
    const dropMat = new THREE.MeshStandardMaterial({
      transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.0
    });
    dropMat.color.setRGB(0.03, 0.12, 0.115);
    const dropGeo = new THREE.SphereGeometry(0.030, 8, 6);
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.visible = false;
      scene.add(m);
      dropMeshes.push(m);
    }
    const tA = CH.stopStart;
    for (let k = 0; k < 3; k++) {
      const tau = tA + 0.7 + k * 0.62;
      const p = computePose(mother, tau, true);
      rippleEvents.push({ t0: tau, x: p.muzzleWorld.x, z: p.muzzleWorld.z, amp: 0.05, spd: 1.05 });
    }
    const rndD = mulberry32(31337);
    for (let k = 0; k < 4; k++) {
      const t0 = tA + 2.85 + k * 0.11;
      const p = computePose(mother, t0, true);
      const p0 = p.muzzleWorld.clone();
      const v0 = V3(
        p.fwdAxis.x * 0.08 + (rndD() - 0.5) * 0.08,
        0.05 + rndD() * 0.15,
        p.fwdAxis.z * 0.08 + (rndD() - 0.5) * 0.08
      );
      const a = -4.9, b = v0.y, cc = p0.y - (WATER_Y + 0.02);
      const disc = b * b - 4 * a * cc;
      const tImp = (-b - Math.sqrt(Math.max(0, disc))) / (2 * a);
      drops.push({ t0, p0, v0, tImp });
      rippleEvents.push({ t0: t0 + tImp, x: p0.x + v0.x * tImp, z: p0.z + v0.z * tImp, amp: 0.030, spd: 0.9 });
    }
  }
  function updateWater(tau) {
    const pos = waterGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = waterBasePos[i * 3], z = waterBasePos[i * 3 + 2];
      let y = 0.010 * Math.sin(TAU * 3 * tau / LOOP_T + x * 0.9 + z * 0.6)
        + 0.007 * Math.sin(TAU * 5 * tau / LOOP_T - x * 0.7 + z * 1.1 + 1.7)
        + 0.005 * Math.sin(TAU * 2 * tau / LOOP_T + (x - z) * 1.3 - 0.4);
      for (let k = 0; k < rippleEvents.length; k++) {
        const ev = rippleEvents[k];
        let age = tau - ev.t0;
        if (age < 0) age += LOOP_T;
        if (age > 2.4) continue;
        const rr = Math.hypot(x - ev.x, z - ev.z);
        const d = rr - ev.spd * age;
        if (d > 0.9 || d < -0.9) continue;
        y += ev.amp * Math.exp(-age * 1.5) * Math.exp(-(d * d) / 0.0392) * Math.cos(d * 16) / (1 + 0.55 * rr);
      }
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    waterGeo.computeVertexNormals();
  }

  // ======================================================================
  // 11. Camera orbit controls (custom, no UI)
  // ======================================================================
  const camState = {
    az: parseFloat(qs.get('az')) || 2.35,
    el: parseFloat(qs.get('el')) || 0.34,
    dist: parseFloat(qs.get('d')) || 13.5,
    target: V3(0, 1.5, 0),
    lastInteract: -10
  };
  function applyCamera() {
    const { az, el, dist, target } = camState;
    camera.position.set(
      target.x + dist * Math.cos(el) * Math.sin(az),
      target.y + dist * Math.sin(el),
      target.z + dist * Math.cos(el) * Math.cos(az)
    );
    camera.lookAt(target);
  }
  applyCamera();

  {
    let dragging = false, px = 0, py = 0;
    const el = renderer.domElement;
    el.addEventListener('mousedown', (e) => { dragging = true; px = e.clientX; py = e.clientY; camState.lastInteract = perfT(); });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - px, dy = e.clientY - py;
      px = e.clientX; py = e.clientY;
      camState.az -= dx * 0.0055;
      camState.el = clamp(camState.el + dy * 0.0045, 0.10, 1.42);
      camState.lastInteract = perfT();
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      camState.dist = clamp(camState.dist * (1 + Math.sign(e.deltaY) * 0.09), 5.5, 32);
      camState.lastInteract = perfT();
    }, { passive: false });
    // touch
    let lastTouch = null, lastPinch = 0;
    el.addEventListener('touchstart', (e) => {
      camState.lastInteract = perfT();
      if (e.touches.length === 1) lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      if (e.touches.length === 2) {
        lastPinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      e.preventDefault();
      camState.lastInteract = perfT();
      if (e.touches.length === 1 && lastTouch) {
        const dx = e.touches[0].clientX - lastTouch.x, dy = e.touches[0].clientY - lastTouch.y;
        lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        camState.az -= dx * 0.0055;
        camState.el = clamp(camState.el + dy * 0.0045, 0.10, 1.42);
      } else if (e.touches.length === 2) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (lastPinch > 0) camState.dist = clamp(camState.dist * (lastPinch / Math.max(1, d)), 5.5, 32);
        lastPinch = d;
      }
    }, { passive: false });
  }
  function perfT() { return (performance.now() / 1000); }

  // ======================================================================
  // 12. Main loop
  // ======================================================================
  const t0 = performance.now() / 1000;
  let frameCount = 0;

  function frame() {
    const now = performance.now() / 1000;
    const tRaw = FIXED_T !== null ? FIXED_T : (now - t0);
    const tau = ((tRaw % LOOP_T) + LOOP_T) % LOOP_T;
    if (qs.has('maxframes')) {
      frameCount++;
      if (frameCount >= parseInt(qs.get('maxframes'), 10)) renderer.setAnimationLoop(null);
    }

    if (!FIXED_CAM && (now - camState.lastInteract) > 4) {
      camState.az += 0.03 / 60;
    }
    applyCamera();

    mother.applyPose(computePose(mother, tau, true));
    calf.applyPose(computePose(calf, tau, false));

    // drips from the mother's mouth while she lifts her head
    for (let k = 0; k < drops.length; k++) {
      const d = drops[k];
      let age = tau - d.t0;
      if (age < 0) age += LOOP_T;
      const m = dropMeshes[k];
      if (age >= 0 && age <= d.tImp) {
        m.visible = true;
        m.position.set(
          d.p0.x + d.v0.x * age,
          d.p0.y + d.v0.y * age - 4.9 * age * age,
          d.p0.z + d.v0.z * age
        );
        const vy = Math.abs(d.v0.y - 9.8 * age);
        m.scale.set(1, 1 + vy * 0.06, 1);
      } else {
        m.visible = false;
      }
    }

    updateWater(tau);
    renderer.render(scene, camera);
  }

  if (qs.has('debug')) {
    console.log('DBG PATH_LEN=' + PATH_LEN.toFixed(2) + ' MSPEED=' + M_SPEED.toFixed(3) + ' mWintEnd=' + mWint[SIM_N].toFixed(3));
    console.log('DBG S0=' + S0.toFixed(2) + ' S0C=' + S0C.toFixed(2) + ' mOwnEnd=' + mOwn[SIM_N].toFixed(2) + ' cOwnEnd=' + cOwn[SIM_N].toFixed(2));
    console.log('DBG trk0len=' + mTracks[0].length + ' seg0=' + (mTracks[0][0] ? mTracks[0][0].t0.toFixed(2) + ' ' + mTracks[0][0].from.x.toFixed(2) + ',' + mTracks[0][0].from.y.toFixed(2) + ',' + mTracks[0][0].from.z.toFixed(2) : 'none'));
    const p7 = computePose(mother, 7.3, true);
    console.log('DBG p7 torso=' + p7.torsoPos.x.toFixed(2) + ',' + p7.torsoPos.y.toFixed(2) + ',' + p7.torsoPos.z.toFixed(2) +
      ' foot0=' + p7.footTargets[0].x.toFixed(2) + ',' + p7.footTargets[0].y.toFixed(2) + ',' + p7.footTargets[0].z.toFixed(2) +
      ' nbY=' + p7.neckBaseWorld.y.toFixed(2) + ' muzzleY=' + p7.muzzleWorld.y.toFixed(2));
    console.log('PROBE wmat=' + water.material.type + ' color=' + water.material.color.getHexString() +
      ' opacity=' + water.material.opacity + ' transparent=' + water.material.transparent +
      ' ny=' + waterGeo.attributes.normal.getY(5000).toFixed(3) +
      ' wy=' + waterGeo.attributes.position.getY(5000).toFixed(4) +
      ' vis=' + water.visible + ' renderOrder=' + water.renderOrder);
    const a = computePose(mother, 0, true), b = computePose(mother, LOOP_T - 1e-4, true);
    let md = 0;
    const fd = [];
    for (let f = 0; f < 4; f++) { const d = a.footTargets[f].distanceTo(b.footTargets[f]); fd.push(d.toFixed(3)); md = Math.max(md, d); }
    const dt2 = a.torsoPos.distanceTo(b.torsoPos);
    const dm = a.muzzleWorld.distanceTo(b.muzzleWorld);
    md = Math.max(md, dt2, dm);
    console.log('DBG loopParts feet=' + fd.join(',') + ' torso=' + dt2.toFixed(4) + ' muzzle=' + dm.toFixed(4));
    console.log('DBG torsoA=' + a.torsoPos.x.toFixed(4) + ',' + a.torsoPos.y.toFixed(4) + ',' + a.torsoPos.z.toFixed(4) +
      ' torsoB=' + b.torsoPos.x.toFixed(4) + ',' + b.torsoPos.y.toFixed(4) + ',' + b.torsoPos.z.toFixed(4));
    {
      const sa = [0, 1, 2, 3].map(f => { const s = segAt(mTracks[f], 0); return s.type + ':' + (s.type === 1 ? s.to.y : s.from.y).toFixed(3); });
      const sb = [0, 1, 2, 3].map(f => { const s = segAt(mTracks[f], LOOP_T - 1e-4); return s.type + ':' + (s.type === 1 ? s.to.y : s.from.y).toFixed(3); });
      console.log('DBG planY A=' + sa.join(' ') + ' B=' + sb.join(' '));
    }
    const ca = computePose(calf, 0, false), cb = computePose(calf, LOOP_T - 1e-4, false);
    let md2 = 0;
    for (let f = 0; f < 4; f++) md2 = Math.max(md2, ca.footTargets[f].distanceTo(cb.footTargets[f]));
    md2 = Math.max(md2, ca.torsoPos.distanceTo(cb.torsoPos));
    let minGap = 1e9;
    for (let i = 0; i < 400; i++) {
      const tt = i / 400 * LOOP_T;
      minGap = Math.min(minGap, motherAbs(tt) - calfAbs(tt));
    }
    console.log('DBG loop motherMaxDiff=' + md.toFixed(4) + ' calfMaxDiff=' + md2.toFixed(4) + ' minGap=' + minGap.toFixed(2));
    console.log('DBG drinkWP=' + DRINKWP.x.toFixed(2) + ',' + DRINKWP.y.toFixed(2) + ',' + DRINKWP.z.toFixed(2) +
      ' drinkGroundH=' + terrainH(DRINK.pos.x, DRINK.pos.z).toFixed(2) +
      ' waterlineDrink=' + DRINK_RW.toFixed(2) + ' waterlineOther=' + terrainH(3.6, 0).toFixed(2));
    const pDr = computePose(mother, CH.stopStart + 1.2, true);
    console.log('DBG drinkMuzzleY=' + pDr.muzzleWorld.y.toFixed(3) + ' drinkMuzzle=' +
      pDr.muzzleWorld.x.toFixed(2) + ',' + pDr.muzzleWorld.z.toFixed(2) +
      ' neckBaseY=' + pDr.neckBaseWorld.y.toFixed(2));
  }

  if (FIXED_T !== null) {
    // deterministic capture mode: render a single frame, then stop
    frame();
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      frame();
    });
  } else {
    renderer.setAnimationLoop(frame);
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }
})();