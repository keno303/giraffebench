/* Walking Giraffe — procedural Three.js scene (classic script, runs from file://) */
(() => {
  'use strict';
  const THREE = window.THREE;

  // ---------------------------------------------------------------- renderer / scene
  const canvas = document.getElementById('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (err) {
    document.getElementById('hud').innerHTML = '<h1>Giraffe</h1><p>WebGL is not available in this browser, so the 3D scene cannot be shown.</p>';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const HORIZON = new THREE.Color(0xf0d9b3);
  const ZENITH = new THREE.Color(0x5a8ad4);
  scene.fog = new THREE.Fog(HORIZON.clone(), 60, 420);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 1500);

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0xbfd4f0, 0xc9a46a, 0.85);
  scene.add(hemi);
  const SUN_OFFSET = new THREE.Vector3(16, 22, 20);
  const sun = new THREE.DirectionalLight(0xffd6a3, 3.1);
  sun.position.copy(SUN_OFFSET);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -8; sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);
  const rim = new THREE.DirectionalLight(0xcfe2ff, 0.8);
  rim.position.set(-30, 18, -25);
  scene.add(rim);

  // ---------------------------------------------------------------- giraffe pattern shader
  const PATTERN_GLSL = /* glsl */`
    uniform float uScale; uniform float uEdge; uniform float uStrength;
    uniform vec3 uBase; uniform vec3 uPatch; uniform vec3 uOffset;
    uniform float uFade; uniform vec2 uFadeRange; uniform float uBody; uniform vec2 uMuzzle;
    varying vec3 vObjP; varying vec3 vObjN;
    vec3 hash3(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.xxy + p.yxx) * p.zyx);
    }
    float vnoise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      float n000 = hash3(i).x, n100 = hash3(i + vec3(1.0,0.0,0.0)).x, n010 = hash3(i + vec3(0.0,1.0,0.0)).x, n110 = hash3(i + vec3(1.0,1.0,0.0)).x;
      float n001 = hash3(i + vec3(0.0,0.0,1.0)).x, n101 = hash3(i + vec3(1.0,0.0,1.0)).x, n011 = hash3(i + vec3(0.0,1.0,1.0)).x, n111 = hash3(i + vec3(1.0,1.0,1.0)).x;
      return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
    }
    vec3 voronoi(vec3 p) {
      vec3 ip = floor(p), fp = fract(p);
      float f1 = 8.0, f2 = 8.0, id = 0.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 h = hash3(ip + g);
        vec3 r = g + h - fp;
        float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; id = h.x; } else if (d < f2) { f2 = d; }
      }
      return vec3(sqrt(f1), sqrt(f2), id);
    }
    vec2 cellEdge(vec3 q) {
      q += (vec3(vnoise(q * 0.55), vnoise(q * 0.55 + 17.3), vnoise(q * 0.55 + 31.7)) - 0.5) * 0.75;
      vec3 F = voronoi(q);
      return vec2(F.y - F.x, F.z);
    }
    vec3 giraffePattern(vec3 pos, vec3 n) {
      vec3 q = (pos + uOffset) * uScale;
      vec2 E = cellEdge(q);
      float aa = fwidth(E.x) * 1.5 + 0.002;
      float w = smoothstep(uEdge - aa, uEdge + aa, E.x);
      float id = E.y;
      if (uBody > 0.5) {
        // finer spots on the head, blended in (no coordinate stretching)
        float m = smoothstep(4.8, 5.15, pos.y);
        vec3 q2 = (pos + uOffset * 1.7 + 7.0) * uScale * 1.6;
        vec2 E2 = cellEdge(q2);
        float aa2 = fwidth(E2.x) * 1.5 + 0.002;
        float w2 = smoothstep(uEdge - aa2, uEdge + aa2, E2.x);
        w = mix(w, w2, m);
        id = mix(id, E2.y, step(0.5, m));
      }
      float s = uStrength;
      if (uFade > 0.5) s *= 1.0 - smoothstep(uFadeRange.x, uFadeRange.y, pos.y);
      if (uBody > 0.5) {
        s *= 1.0 - 0.9 * (1.0 - smoothstep(-0.55, -0.05, n.y)) * (1.0 - smoothstep(3.0, 3.6, pos.y));
        s *= 1.0 - 0.3 * (1.0 - smoothstep(1.4, 2.0, pos.y));
      }
      vec3 patchCol = uPatch * (0.78 + 0.5 * hash3(vec3(id * 61.0, 2.7, 5.3)).x);
      vec3 col = mix(uBase, patchCol, w * s);
      col *= 0.94 + 0.12 * vnoise(pos * 48.0);
      if (uBody > 0.5) col = mix(col, vec3(0.13, 0.09, 0.07), smoothstep(uMuzzle.x, uMuzzle.y, pos.x) * 0.75);
      return col;
    }`;

  function giraffeMaterial(opts = {}) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
    const u = {
      uScale: { value: opts.scale ?? 3.3 },
      uEdge: { value: opts.edge ?? 0.075 },
      uStrength: { value: opts.strength ?? 1.0 },
      uBase: { value: new THREE.Color(opts.base ?? 0xefdcb0) },
      uPatch: { value: new THREE.Color(opts.patch ?? 0x95501f) },
      uOffset: { value: new THREE.Vector3(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.6) },
      uFade: { value: opts.fade ?? 0 },
      uFadeRange: { value: new THREE.Vector2(...(opts.fadeRange ?? [0, 1])) },
      uBody: { value: opts.body ? 1 : 0 },
      uMuzzle: { value: new THREE.Vector2(3.14, 3.32) },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      m.userData.shader = shader;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position; vObjN = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PATTERN_GLSL)
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= giraffePattern(vObjP, vObjN);');
    };
    m.customProgramCacheKey = () => 'giraffe-pattern-v2';
    return m;
  }

  // ---------------------------------------------------------------- loft geometry
  // stations: [{ p:[x,y,z], ry (vertical radius), rz (lateral radius) }]
  function loft(stations, { rings = 72, radial = 28, weights = null } = {}) {
    const pts = stations.map(s => new THREE.Vector3(...s.p));
    const rad = stations.map(s => new THREE.Vector3(s.ry, s.rz, 0));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const rcurve = new THREE.CatmullRomCurve3(rad, false, 'centripetal');
    const nv = rings * radial + 2;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
    const Z = new THREE.Vector3(0, 0, 1);
    const ringIndex = k => k * radial;
    for (let k = 0; k < rings; k++) {
      const t = k / (rings - 1);
      const C = curve.getPoint(t), r = rcurve.getPoint(t);
      const T = curve.getTangent(t).normalize();
      const nUp = new THREE.Vector3().crossVectors(Z, T).normalize();
      const w = weights ? weights(t) : [1, 0, 0];
      for (let j = 0; j < radial; j++) {
        const th = j / radial * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const i = ringIndex(k) + j;
        pos[3 * i] = C.x + nUp.x * r.x * c;
        pos[3 * i + 1] = C.y + nUp.y * r.x * c;
        pos[3 * i + 2] = C.z + nUp.z * r.x * c + r.y * s;
        uv[2 * i] = j / radial; uv[2 * i + 1] = t;
        si[4 * i] = 0; si[4 * i + 1] = 1; si[4 * i + 2] = 2;
        sw[4 * i] = w[0]; sw[4 * i + 1] = w[1]; sw[4 * i + 2] = w[2];
      }
    }
    const i0 = rings * radial, i1 = i0 + 1;
    const C0 = curve.getPoint(0), T0 = curve.getTangent(0).normalize(), r0 = rcurve.getPoint(0);
    const C1 = curve.getPoint(1), T1 = curve.getTangent(1).normalize(), r1 = rcurve.getPoint(1);
    const P0 = C0.clone().addScaledVector(T0, -r0.x * 0.7);
    const P1 = C1.clone().addScaledVector(T1, r1.x * 0.7);
    pos.set([P0.x, P0.y, P0.z], 3 * i0);
    pos.set([P1.x, P1.y, P1.z], 3 * i1);
    for (let q = 0; q < 4; q++) {
      sw[4 * i0 + q] = sw[q]; si[4 * i0 + q] = si[q];
      const l = 4 * ringIndex(rings - 1);
      sw[4 * i1 + q] = sw[l + q]; si[4 * i1 + q] = si[l + q];
    }
    const idx = [];
    for (let k = 0; k < rings - 1; k++) for (let j = 0; j < radial; j++) {
      const a = ringIndex(k) + j, b = ringIndex(k + 1) + j;
      const c = ringIndex(k) + (j + 1) % radial, d = ringIndex(k + 1) + (j + 1) % radial;
      idx.push(a, c, b, b, c, d);
    }
    for (let j = 0; j < radial; j++) {
      idx.push(i0, ringIndex(0) + (j + 1) % radial, ringIndex(0) + j);
      idx.push(i1, ringIndex(rings - 1) + j, ringIndex(rings - 1) + (j + 1) % radial);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { geo: g, curve, rcurve };
  }

  // ---------------------------------------------------------------- giraffe build
  const bodyGroup = new THREE.Group();
  scene.add(bodyGroup);

  // spine stations: rump -> chest -> neck -> head (1 unit = 1 m)
  const ST = [
    [-1.22, 2.56, 0, 0.02, 0.02],
    [-1.12, 2.58, 0, 0.27, 0.23],
    [-0.85, 2.53, 0, 0.43, 0.35],
    [-0.35, 2.47, 0, 0.50, 0.38],
    [0.20, 2.50, 0, 0.60, 0.41],
    [0.70, 2.66, 0, 0.63, 0.39],
    [1.05, 2.83, 0, 0.52, 0.34],
    [1.28, 3.03, 0, 0.35, 0.27],   // 7  neck base
    [1.52, 3.37, 0, 0.26, 0.21],
    [1.82, 3.81, 0, 0.22, 0.18],
    [2.12, 4.25, 0, 0.195, 0.16],
    [2.42, 4.65, 0, 0.175, 0.145],
    [2.68, 4.95, 0, 0.165, 0.135], // 12 head base
    [2.83, 5.07, 0, 0.17, 0.145],
    [2.98, 5.08, 0, 0.15, 0.125],
    [3.13, 5.00, 0, 0.115, 0.105],
    [3.26, 4.90, 0, 0.095, 0.09],
    [3.33, 4.86, 0, 0.08, 0.075],
    [3.37, 4.83, 0, 0.05, 0.05],
    [3.39, 4.81, 0, 0.015, 0.015],
  ].map(([x, y, z, ry, rz]) => ({ p: [x, y, z], ry, rz }));
  const NS = ST.length - 1; // 19 stations
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bodyWeights = (t) => {
    const wHead = smooth((10.5 / NS), (12.5 / NS), t);
    const wNeck = smooth(5.5 / NS, 7.5 / NS, t) * (1 - wHead);
    return [1 - wNeck - wHead, wNeck, wHead];
  };
  const body = loft(ST, { rings: 96, radial: 36, weights: bodyWeights });

  // bones
  const bodyBone = new THREE.Bone(); bodyBone.name = 'body';
  const neckPos = body.curve.getPoint(7 / NS);
  const headPos = body.curve.getPoint(12 / NS);
  const neckBone = new THREE.Bone(); neckBone.name = 'neck'; neckBone.position.copy(neckPos);
  const headBone = new THREE.Bone(); headBone.name = 'head'; headBone.position.copy(headPos).sub(neckPos);
  bodyBone.add(neckBone); neckBone.add(headBone);

  const bodyMat = giraffeMaterial({ body: true, scale: 3.2, edge: 0.07, strength: 1.0, base: 0xf0dcae, patch: 0x8f4c1f });
  const dbgU = bodyMat.userData.dbg = () => bodyMat;
  const skin = new THREE.SkinnedMesh(body.geo, bodyMat);
  skin.castShadow = true; skin.receiveShadow = true;
  skin.add(bodyBone);
  bodyGroup.add(skin);

  // mane along the dorsal edge of the neck
  const Z = new THREE.Vector3(0, 0, 1);
  const maneStations = [];
  for (let k = 5; k <= 13; k++) {
    const t = k / NS, C = body.curve.getPoint(t), r = body.rcurve.getPoint(t);
    const T = body.curve.getTangent(t).normalize();
    const nUp = new THREE.Vector3().crossVectors(Z, T).normalize();
    const c = C.clone().addScaledVector(nUp, r.x - 0.025);
    const tip = (k === 5 || k === 13) ? 0.02 : 1;
    maneStations.push({ p: [c.x, c.y, c.z], ry: 0.05 * tip, rz: 0.07 * tip });
  }
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.95 });
  const mane = new THREE.SkinnedMesh(loft(maneStations, { rings: 24, radial: 12, weights: bodyWeights }).geo, maneMat);
  mane.castShadow = true;
  bodyGroup.add(mane);

  // bind skeleton (group at origin, identity transforms)
  scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([bodyBone, neckBone, headBone]);
  skin.bind(skeleton);
  mane.bind(skeleton);

  // legs
  const legUpperMat = () => giraffeMaterial({ scale: 3.4, edge: 0.07, strength: 1.0, base: 0xead5a6 });
  const legLowerMat = () => giraffeMaterial({ scale: 4.0, edge: 0.08, strength: 0.85, patch: 0x9a5a2a, base: 0xe9d4a5 });
  const cannonMat = () => giraffeMaterial({ scale: 4.4, edge: 0.08, strength: 0.7, patch: 0x9d6a3a, base: 0xdcc595, fade: 1, fadeRange: [0.3, 1.05] });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2a221b, roughness: 0.5, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2b2016, roughness: 0.95 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0b0907, roughness: 0.2 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x666666 });
  const nailMat = new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.9 });

  const boneGeo = (L, r0, r1, rings = 7) =>
    loft([{ p: [0, 0, 0], ry: r0, rz: r0 }, { p: [0, L, 0], ry: r1, rz: r1 }], { rings, radial: 18 }).geo;
  const sphereGeo = new THREE.SphereGeometry(1, 16, 12);
  const UP = new THREE.Vector3(0, 1, 0);

  const LEGS = [
    { name: 'LF', front: true, hip: [0.85, 2.45, 0.26], L1: 0.75, L2: 0.75, ankle: [0.10, 1.06], rest: 0.85, phase: 0.10 },
    { name: 'RF', front: true, hip: [0.85, 2.45, -0.26], L1: 0.75, L2: 0.75, ankle: [0.10, 1.06], rest: 0.85, phase: 0.60 },
    { name: 'LH', front: false, hip: [-0.95, 2.42, 0.23], L1: 0.80, L2: 0.76, ankle: [-0.20, 1.10], rest: -0.95, phase: 0.0 },
    { name: 'RH', front: false, hip: [-0.95, 2.42, -0.23], L1: 0.80, L2: 0.76, ankle: [-0.20, 1.10], rest: -0.95, phase: 0.5 },
  ];
  for (const leg of LEGS) {
    const upR = leg.front ? 0.17 : 0.21;
    leg.upper = new THREE.Mesh(boneGeo(leg.L1, upR, 0.10), legUpperMat());
    leg.lower = new THREE.Mesh(boneGeo(leg.L2, 0.095, 0.062), legLowerMat());
    const hoofTop = 0.13;
    leg.fetlock = new THREE.Vector3(0, hoofTop, 0);
    leg.cannonLen = Math.hypot(leg.ankle[0], leg.ankle[1] - hoofTop);
    leg.cannon = new THREE.Mesh(boneGeo(leg.cannonLen, 0.055, 0.05), cannonMat());
    leg.hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.078, hoofTop, 18), hoofMat);
    leg.kneeBall = new THREE.Mesh(sphereGeo, legLowerMat()); leg.kneeBall.scale.setScalar(leg.front ? 0.092 : 0.1);
    leg.ankleBall = new THREE.Mesh(sphereGeo, cannonMat()); leg.ankleBall.scale.set(0.062, 0.07, 0.062);
    leg.fetlockBall = new THREE.Mesh(sphereGeo, cannonMat()); leg.fetlockBall.scale.set(0.048, 0.055, 0.048);
    leg.hipBall = new THREE.Mesh(sphereGeo, legUpperMat()); leg.hipBall.scale.setScalar(0.1);
    for (const m of [leg.upper, leg.lower, leg.cannon, leg.hoof, leg.kneeBall, leg.ankleBall, leg.fetlockBall, leg.hipBall]) {
      m.castShadow = true; m.receiveShadow = true; bodyGroup.add(m);
    }
    leg.hipV = new THREE.Vector3(...leg.hip);
  }

  // head details (children of the head bone: local = objectPos - headPos)
  const headLocal = (x, y, z) => new THREE.Vector3(x, y, z).sub(headPos);
  const ears = [];
  for (const s of [1, -1]) {
    const ear = new THREE.Mesh(sphereGeo, legLowerMat());
    ear.scale.set(0.042, 0.082, 0.016);
    ear.position.copy(headLocal(2.72, 5.18, s * 0.16));
    ear.rotation.set(-s * 0.75, s * 0.45, 0.25);
    ear.userData.baseZ = 0.25; ear.userData.side = s;
    ears.push(ear);
    ear.castShadow = true;
    headBone.add(ear);
    const oss = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.027, 0.13, 10), legLowerMat());
    oss.position.copy(headLocal(2.86, 5.26, s * 0.06));
    oss.rotation.set(-s * 0.12, 0, 0);
    headBone.add(oss);
    const tuft = new THREE.Mesh(sphereGeo, darkMat);
    tuft.scale.setScalar(0.04);
    tuft.position.copy(headLocal(2.86, 5.33, s * 0.072));
    headBone.add(tuft);
    const eye = new THREE.Mesh(sphereGeo, eyeMat);
    eye.scale.setScalar(0.042);
    eye.position.copy(headLocal(3.02, 5.09, s * 0.117));
    headBone.add(eye);
    const hi = new THREE.Mesh(sphereGeo, whiteMat);
    hi.scale.setScalar(0.011);
    hi.position.copy(headLocal(3.045, 5.11, s * 0.15));
    headBone.add(hi);
    const nostril = new THREE.Mesh(sphereGeo, nailMat);
    nostril.scale.set(0.024, 0.013, 0.012);
    nostril.position.copy(headLocal(3.35, 4.875, s * 0.04));
    headBone.add(nostril);
  }

  // tail
  const tail = new THREE.Group();
  tail.position.set(-1.2, 2.64, 0);
  tail.rotation.z = 0.32;
  const tailMesh = new THREE.Mesh(boneGeo(-1.0, 0.03, 0.016, 6), giraffeMaterial({ scale: 4.5, edge: 0.08, strength: 0.8 }));
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  const tuft = new THREE.Mesh(sphereGeo, darkMat);
  tuft.scale.set(0.045, 0.15, 0.045);
  tuft.position.y = -1.06;
  tuft.castShadow = true;
  tail.add(tuft);
  bodyGroup.add(tail);

  // ---------------------------------------------------------------- environment
  function groundTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.fillStyle = '#b39a5f'; x.fillRect(0, 0, 1024, 1024);
    const cols = ['#a58c50', '#c2ab70', '#94803f', '#cdb87e', '#8c7a45', '#b89f60'];
    // wrap-safe large soft patches: draw each blob also at +/-size offsets
    for (let i = 0; i < 90; i++) {
      const px = Math.random() * 1024, py = Math.random() * 1024, r = 60 + Math.random() * 220;
      const col = cols[i % cols.length];
      for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) {
        const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
        g.addColorStop(0, col + '66'); g.addColorStop(1, col + '00');
        x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
      }
    }
    for (let i = 0; i < 60000; i++) {
      x.fillStyle = cols[(Math.random() * cols.length) | 0];
      x.globalAlpha = 0.35 + Math.random() * 0.6;
      x.fillRect(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 2, 1 + Math.random() * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // sky dome
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uHorizon: { value: HORIZON }, uZenith: { value: ZENITH }, uSun: { value: SUN_OFFSET.clone().normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = (modelMatrix * vec4(position,1.0)).xyz - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.26, h));
        float sd = max(dot(d, uSun), 0.0);
        col += vec3(1.0, 0.85, 0.6) * pow(sd, 180.0) * 1.6;
        col += vec3(1.0, 0.75, 0.45) * pow(sd, 6.0) * 0.28;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat);
  scene.add(sky);

  // distant hills
  const hillMat = new THREE.MeshStandardMaterial({ color: 0xc5ad86, roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), hillMat);
    const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 300 + Math.random() * 100;
    h.position.set(Math.cos(ang) * dist, -3, Math.sin(ang) * dist);
    h.scale.set(110 + Math.random() * 140, 9 + Math.random() * 12, 80 + Math.random() * 80);
    scene.add(h);
  }

  // clouds
  function cloudTexture() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const x = c.getContext('2d');
    for (let i = 0; i < 18; i++) {
      const px = 40 + Math.random() * 176, py = 50 + Math.random() * 40, r = 18 + Math.random() * 30;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,250,240,0.85)'); g.addColorStop(1, 'rgba(255,250,240,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, opacity: 0.9, fog: false, depthWrite: false });
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Sprite(cloudMat);
    const ang = Math.random() * Math.PI * 2, dist = 320 + Math.random() * 300;
    s.position.set(Math.cos(ang) * dist, 60 + Math.random() * 70, Math.sin(ang) * dist);
    s.scale.set(60 + Math.random() * 90, 22 + Math.random() * 26, 1);
    scene.add(s);
  }

  // acacia trees, rocks
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2a, roughness: 0.95 });
  const leafMats = [0x567a30, 0x6a8c3c, 0x4c6b2c].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
  const trees = [];
  function makeTree(x, z, s) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.3 * s, 4.4 * s, 7), trunkMat);
    trunk.position.y = 2.2 * s; trunk.rotation.z = 0.07; trunk.castShadow = true;
    g.add(trunk);
    for (let i = 0; i < 4; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * s, 0.09 * s, 2.6 * s, 6), trunkMat);
      const a = i / 4 * Math.PI * 2 + Math.random();
      br.position.set(Math.cos(a) * 0.5 * s, 4.6 * s, Math.sin(a) * 0.5 * s);
      br.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75);
      g.add(br);
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 2.4 * s;
      const c = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leafMats[(Math.random() * leafMats.length) | 0]);
      c.scale.set((1.3 + Math.random() * 1.3) * s, (0.45 + Math.random() * 0.35) * s, (1.3 + Math.random() * 1.3) * s);
      c.position.set(Math.cos(a) * r, (5.4 + Math.random() * 0.8) * s, Math.sin(a) * r);
      g.add(c);
    }
    g.position.set(x, 0, z);
    g.rotation.y = Math.random() * Math.PI * 2;
    scene.add(g);
    trees.push(g);
    return g;
  }
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    makeTree(-120 + i * 30 + Math.random() * 20, side * (16 + Math.random() * 70), 0.9 + Math.random() * 0.7);
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7c68, roughness: 1 });
  const rocks = [];
  for (let i = 0; i < 45; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockMat);
    const s = 0.08 + Math.random() * 0.2;
    r.scale.set(s, s * (0.45 + Math.random() * 0.35), s * (0.7 + Math.random() * 0.6));
    r.position.set(-100 + Math.random() * 260, s * 0.25, (Math.random() > 0.5 ? 1 : -1) * (1.6 + Math.random() * 60));
    r.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    r.castShadow = true; r.receiveShadow = true;
    scene.add(r); rocks.push(r);
  }

  // grass tufts (instanced crossed planes with alpha-tested canvas texture)
  function grassTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const x = c.getContext('2d');
    const cols = ['#b7a05c', '#a38c47', '#cbb772', '#8f7b3c', '#d2c28a', '#7f6d34'];
    for (let i = 0; i < 34; i++) {
      const col = cols[(Math.random() * cols.length) | 0];
      const bx = 64 + (Math.random() - 0.5) * 30, tipx = 64 + (Math.random() - 0.5) * 120, tipy = 2 + Math.random() * 50;
      const g = x.createLinearGradient(bx, 96, tipx, tipy);
      g.addColorStop(0, '#6b5a2a'); g.addColorStop(0.4, col); g.addColorStop(1, col + '90');
      x.strokeStyle = g;
      x.lineWidth = 1 + Math.random() * 1.8;
      x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, 96);
      x.quadraticCurveTo(64 + (Math.random() - 0.5) * 40, 60, tipx, tipy);
      x.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const GRASS_N = 900;
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  const grassGeo = (() => {
    const p1 = new THREE.PlaneGeometry(0.8, 0.6); p1.translate(0, 0.3, 0);
    const p2 = p1.clone(); p2.rotateY(Math.PI / 2);
    const pos = new Float32Array([...p1.attributes.position.array, ...p2.attributes.position.array]);
    const uv = new Float32Array([...p1.attributes.uv.array, ...p2.attributes.uv.array]);
    const idx = [...p1.index.array, ...p2.index.array.map(i => i + 4)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })();
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_N);
  grass.receiveShadow = true; grass.castShadow = false;
  const grassData = [];
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const wrapTrees = [];
  for (let i = 0; i < GRASS_N; i++) {
    const x = -100 + Math.random() * 260, z = (Math.random() > 0.5 ? 1 : -1) * (1.5 + Math.random() * 70);
    grassData.push({ x, z, s: 0.6 + Math.random() * 0.8, r: Math.random() * Math.PI });
  }
  scene.add(grass);

  // ---------------------------------------------------------------- animation state
  const GAIT = { T: 1.55, stride: 1.1, duty: 0.64, lift: 0.13 };
  const speedV = GAIT.stride / (GAIT.duty * GAIT.T);
  let gaitT = 0, gx = 0, speed = 1, paused = false;
  const cam = { theta: 0.95, phi: 0.16, dist: 11.5, targetY: 2.7, targetXOff: 0, target: new THREE.Vector3(0, 2.7, 0) };

  const vFoot = new THREE.Vector3(), vAnkle = new THREE.Vector3(), vFet = new THREE.Vector3(), vD = new THREE.Vector3();
  const vKnee = new THREE.Vector3(), vPerp = new THREE.Vector3();
  function placeBone(mesh, a, b) {
    mesh.position.copy(a);
    vD.copy(b).sub(a);
    const len = vD.length() || 1e-6;
    vD.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(UP, vD);
  }
  function footTarget(leg, out) {
    const ph = ((gaitT / GAIT.T) + leg.phase) % 1;
    const S = GAIT.stride;
    let x, y;
    if (ph < GAIT.duty) {
      const s = ph / GAIT.duty;
      x = leg.rest + S / 2 - S * s; y = 0;
    } else {
      const s = (ph - GAIT.duty) / (1 - GAIT.duty);
      const e = s * s * (3 - 2 * s);
      x = leg.rest - S / 2 + S * e;
      y = GAIT.lift * Math.sin(Math.PI * s);
    }
    out.set(gx + x, y, leg.hip[2]);
    return out;
  }
  function solveLeg(leg) {
    footTarget(leg, vFoot);
    bodyGroup.worldToLocal(vFoot);
    vAnkle.copy(vFoot).setX(vFoot.x + leg.ankle[0]).setY(vFoot.y + leg.ankle[1]);
    vFet.copy(vFoot).setY(vFoot.y + leg.fetlock.y);
    vD.copy(vAnkle).sub(leg.hipV);
    let dist = vD.length();
    const maxD = leg.L1 + leg.L2 - 0.004, minD = Math.abs(leg.L1 - leg.L2) + 0.02;
    if (dist > maxD) dist = maxD;
    if (dist < minD) dist = minD;
    vD.normalize();
    const a = (leg.L1 * leg.L1 - leg.L2 * leg.L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, leg.L1 * leg.L1 - a * a));
    vPerp.set(vD.y, -vD.x, 0);
    vKnee.copy(leg.hipV).addScaledVector(vD, a).addScaledVector(vPerp, h * (leg.front ? 1 : -1));
    placeBone(leg.upper, leg.hipV, vKnee);
    placeBone(leg.lower, vKnee, vAnkle);
    placeBone(leg.cannon, vAnkle, vFet);
    leg.hoof.position.copy(vFoot);
    leg.hoof.position.y += 0.065;
    leg.kneeBall.position.copy(vKnee);
    leg.ankleBall.position.copy(vAnkle);
    leg.fetlockBall.position.copy(vFet);
    leg.hipBall.position.copy(leg.hipV);
  }

  function updateGiraffe(dt) {
    const step = paused ? 0 : dt * speed;
    gaitT += step;
    gx += speedV * step;
    const ph = gaitT / GAIT.T;
    bodyGroup.position.set(gx, 0.02 * Math.sin(4 * Math.PI * ph + 0.6), 0);
    bodyGroup.rotation.set(0.02 * Math.sin(2 * Math.PI * ph + 1.0), 0, 0.008 * Math.sin(4 * Math.PI * ph + 2.0));
    bodyGroup.updateMatrixWorld(true);
    for (const leg of LEGS) solveLeg(leg);
    const sway = 0.06 * Math.sin(2 * Math.PI * ph + 0.8) + 0.10 * Math.sin(2 * Math.PI * gaitT / 11.0);
    neckBone.rotation.set(0, sway, 0.02 * Math.sin(4 * Math.PI * ph + 1.2));
    headBone.rotation.set(0, -sway * 0.45, 0.035 * Math.sin(4 * Math.PI * ph + 2.0) + 0.03 * Math.sin(2 * Math.PI * gaitT / 7.3));
    for (const ear of ears) {
      const cyc = ((gaitT + (ear.userData.side > 0 ? 0 : 1.9)) % 5.3) / 5.3;
      const flick = Math.pow(Math.max(0, Math.sin(cyc * Math.PI * 2)), 14);
      ear.rotation.z = ear.userData.baseZ + flick * 0.9 * ear.userData.side;
    }
    tail.rotation.x = 0.12 * Math.sin(2 * Math.PI * gaitT / 2.3);
    tail.rotation.z = 0.32 + 0.05 * Math.sin(2 * Math.PI * gaitT / 1.7 + 1);
  }

  function updateEnvironment(dt) {
    sun.position.set(gx + SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z);
    sun.target.position.set(gx, 0, 0);
    for (const t of trees) if (t.position.x < gx - 140) t.position.x += 360;
    for (const r of rocks) if (r.position.x < gx - 110) r.position.x += 270;
    let dirty = false;
    for (let i = 0; i < GRASS_N; i++) {
      const d = grassData[i];
      if (d.x < gx - 100) { d.x += 260; d.z = (Math.random() > 0.5 ? 1 : -1) * (1.5 + Math.random() * 70); dirty = true; }
    }
    if (dirty || !grass.userData.init) {
      for (let i = 0; i < GRASS_N; i++) {
        const d = grassData[i];
        tmpP.set(d.x, 0, d.z); tmpQ.setFromAxisAngle(UP, d.r); tmpS.setScalar(d.s);
        tmpM.compose(tmpP, tmpQ, tmpS); grass.setMatrixAt(i, tmpM);
      }
      grass.instanceMatrix.needsUpdate = true;
      grass.userData.init = true;
    }
    ground.position.x = Math.round(gx / 10) * 10;
  }

  function updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 3.5);
    cam.target.x += (gx + cam.targetXOff - cam.target.x) * k;
    cam.target.y += (cam.targetY - cam.target.y) * k;
    const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
    camera.position.set(
      cam.target.x + cam.dist * cp * Math.sin(cam.theta),
      cam.target.y + cam.dist * sp,
      cam.target.z + cam.dist * cp * Math.cos(cam.theta));
    camera.lookAt(cam.target);
    sky.position.copy(camera.position);
  }

  // ---------------------------------------------------------------- controls
  let dragging = false, lastX = 0, lastY = 0, pinch = 0, pointers = 0;
  canvas.addEventListener('pointerdown', e => {
    pointers++;
    if (pointers === 1) { dragging = true; lastX = e.clientX; lastY = e.clientY; } else dragging = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  });
  const endPointer = e => { pointers = Math.max(0, pointers - 1); if (pointers === 0) dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
    cam.theta -= dx * 0.006;
    cam.phi = Math.min(1.4, Math.max(-0.05, cam.phi + dy * 0.005));
  });
  canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.min(40, Math.max(4, cam.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) cam.dist = Math.min(40, Math.max(4, cam.dist * pinch / d));
      pinch = d; e.preventDefault();
    }
  }, { passive: false });
  canvas.addEventListener('touchend', () => { pinch = 0; });
  document.getElementById('speed').addEventListener('input', e => { speed = parseFloat(e.target.value); });
  const pauseBtn = document.getElementById('pause');
  pauseBtn.addEventListener('click', () => { paused = !paused; pauseBtn.textContent = paused ? 'Play' : 'Pause'; });
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  });

  // test hooks (used by the verification harness)
  window.__giraffe = {
    setView(theta, phi, dist, targetY, targetXOff) { cam.theta = theta; cam.phi = phi; if (dist) cam.dist = dist; if (targetY !== undefined) { cam.targetY = targetY; cam.target.y = targetY; } if (targetXOff !== undefined) { cam.targetXOff = targetXOff; cam.target.x = gx + targetXOff; } },
    seek(t) { gaitT = t; },
    pause(b) { paused = b; pauseBtn.textContent = paused ? 'Play' : 'Pause'; },
    state() { return { gx, gaitT, speed }; },
    scene, camera, renderer,
  };

  // ---------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    updateGiraffe(dt);
    updateEnvironment(dt);
    updateCamera(dt);
    renderer.render(scene, camera);
  }
  animate();
})();
