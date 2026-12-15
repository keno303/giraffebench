(function () {
  "use strict";

  const LOOP = 19.5;
  const WATER_Y = -0.5;
  const WATER_SURFACE = -0.02;
  const WATER_R = 3.72;
  const SHORE_R = 4.28;
  const HOOF = 0.012;

  const TL = {
    stand1: 0.7,
    arrive: 5.3,
    splay1: 6.4,
    lower1: 7.5,
    drink1: 9.8,
    raise1: 11.1,
    splay0: 11.95,
    turn1: 13.55,
    home: 17.15,
    turn0: 18.7,
    end: LOOP
  };

  const HOME = { x: 0.12, z: 9.2 };
  const DRINK = { x: -0.06, z: 4.15 };
  const YAW_WATER = Math.PI;
  const YAW_AWAY = 0;

  const TAU = Math.PI * 2;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function wrap(t, L) {
    t %= L;
    return t < 0 ? t + L : t;
  }
  function lerpAngle(a, b, t) {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return a + d * t;
  }
  function hash(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, y) {
    let f = 0, a = 0.5, s = 0;
    for (let i = 0; i < 5; i++) {
      f += a * noise2(x, y);
      s += a;
      x = x * 2.03 + 13.1;
      y = y * 2.01 + 4.7;
      a *= 0.5;
    }
    return f / s;
  }

  function hump(x, z, px, pz, h, r) {
    const d = Math.hypot(x - px, z - pz) / r;
    return h * Math.exp(-d * d);
  }

  function terrainHeight(x, z) {
    const r = Math.hypot(x, z);
    const n = fbm(x * 0.085 + 2.2, z * 0.085 - 1.4) - 0.5;
    const n2 = fbm(x * 0.22 - 4.0, z * 0.22 + 3.0) - 0.5;
    const bowlT = clamp(r / 6.4, 0, 1);
    const bowl = lerp(WATER_Y - 0.95, 0.22, Math.pow(bowlT, 1.05));
    const outside = smoothstep(5.1, 8.4, r);
    let h = lerp(bowl, 0.16, outside);
    const uneven = smoothstep(WATER_Y + 0.02, WATER_Y + 0.55, h);
    h += n * (0.16 + 0.32 * outside) * (0.45 + 0.55 * uneven);
    h += n2 * 0.07 * uneven;
    h += hump(x, z, -2.4, 8.2, 0.34, 1.5);
    h += hump(x, z, 3.6, 7.4, 0.28, 1.25);
    h += hump(x, z, -3.1, 5.6, 0.22, 1.1);
    h += hump(x, z, 4.2, 10.4, 0.3, 1.6);
    h += hump(x, z, 2.8, 3.4, 0.18, 0.9);
    h += hump(x, z, -1.6, 11.5, 0.2, 1.3);
    return h;
  }

  function terrainNormal(x, z) {
    const e = 0.18;
    const hL = terrainHeight(x - e, z);
    const hR = terrainHeight(x + e, z);
    const hD = terrainHeight(x, z - e);
    const hU = terrainHeight(x, z + e);
    const nx = hL - hR;
    const nz = hD - hU;
    const ny = 2 * e;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  function localToWorld(pose, lx, lz) {
    const c = Math.cos(pose.yaw);
    const s = Math.sin(pose.yaw);
    return {
      x: pose.x + lx * c + lz * s,
      z: pose.z - lx * s + lz * c
    };
  }

  // ---------------------------------------------------------------------------
  // Specs — calf is not a scaled adult. Neck, head, legs and bulk differ.
  // ---------------------------------------------------------------------------

  function torsoAdult() {
    return [
      { z: -0.8, y: 1.66, rx: 0.11, ry: 0.17 },
      { z: -0.58, y: 1.76, rx: 0.21, ry: 0.32 },
      { z: -0.32, y: 1.84, rx: 0.255, ry: 0.38 },
      { z: 0.0, y: 1.9, rx: 0.27, ry: 0.405 },
      { z: 0.28, y: 1.96, rx: 0.255, ry: 0.4 },
      { z: 0.5, y: 2.0, rx: 0.22, ry: 0.35 },
      { z: 0.72, y: 1.9, rx: 0.17, ry: 0.27 },
      { z: 0.92, y: 1.72, rx: 0.11, ry: 0.17 }
    ];
  }
  function torsoCalf() {
    return [
      { z: -0.44, y: 0.9, rx: 0.1, ry: 0.14 },
      { z: -0.28, y: 0.98, rx: 0.175, ry: 0.24 },
      { z: -0.08, y: 1.04, rx: 0.2, ry: 0.27 },
      { z: 0.12, y: 1.06, rx: 0.195, ry: 0.265 },
      { z: 0.28, y: 1.01, rx: 0.16, ry: 0.21 },
      { z: 0.42, y: 0.92, rx: 0.105, ry: 0.145 }
    ];
  }
  function headAdult() {
    return [
      { z: -0.1, y: 0.02, rx: 0.078, ry: 0.098 },
      { z: 0.0, y: 0.03, rx: 0.112, ry: 0.124 },
      { z: 0.1, y: 0.018, rx: 0.104, ry: 0.114 },
      { z: 0.22, y: -0.012, rx: 0.076, ry: 0.08 },
      { z: 0.36, y: -0.046, rx: 0.05, ry: 0.048 },
      { z: 0.5, y: -0.062, rx: 0.036, ry: 0.032 },
      { z: 0.58, y: -0.066, rx: 0.02, ry: 0.018 }
    ];
  }
  function headCalf() {
    return [
      { z: -0.08, y: 0.03, rx: 0.078, ry: 0.098 },
      { z: 0.0, y: 0.05, rx: 0.108, ry: 0.122 },
      { z: 0.09, y: 0.036, rx: 0.1, ry: 0.11 },
      { z: 0.17, y: 0.01, rx: 0.078, ry: 0.08 },
      { z: 0.26, y: -0.016, rx: 0.055, ry: 0.052 },
      { z: 0.35, y: -0.028, rx: 0.034, ry: 0.032 }
    ];
  }

  const ADULT = {
    calf: false,
    seed: 11.7,
    scale: 3.6,
    soft: 0.055,
    belly: 1.52,
    lower: 0.58,
    neckTop: 3.55,
    cycle: 1.06,
    lift: 0.15,
    neckLen: 2.02,
    neckR0: 0.19,
    neckR1: 0.11,
    neckLean: 0.36,
    headRest: -0.42,
    eyeR: 0.024,
    ossH: 0.2,
    ossR: 0.032,
    earS: 1,
    mane: 0.05,
    tail: 0.86,
    tuft: 0.085,
    torso: torsoAdult(),
    head: headAdult(),
    neckBase: { x: 0, y: 2.08, z: 0.66 },
    front: {
      upper: 0.5, mid: 0.58, cannon: 0.76, pastern: 0.16,
      ru: 0.145, rm: 0.095, rc: 0.068, rp: 0.048,
      attach: { x: 0.15, y: 1.86, z: 0.46 },
      home: { x: 0.2, z: 0.58 },
      splay: { x: 0.98, z: 0.78 },
      hoofW: 0.075, hoofH: 0.07, hoofD: 0.11
    },
    hind: {
      upper: 0.46, mid: 0.54, cannon: 0.72, pastern: 0.15,
      ru: 0.15, rm: 0.092, rc: 0.066, rp: 0.046,
      attach: { x: 0.15, y: 1.78, z: -0.4 },
      home: { x: 0.2, z: -0.55 },
      hoofW: 0.072, hoofH: 0.068, hoofD: 0.105
    }
  };

  const CALF = {
    calf: true,
    seed: 53.2,
    scale: 5.1,
    soft: 0.155,
    belly: 0.78,
    lower: 0.3,
    neckTop: 1.52,
    cycle: 0.56,
    lift: 0.085,
    neckLen: 0.5,
    neckR0: 0.118,
    neckR1: 0.078,
    neckLean: 0.5,
    headRest: -0.55,
    eyeR: 0.036,
    ossH: 0.032,
    ossR: 0.02,
    earS: 1.28,
    mane: 0.028,
    tail: 0.36,
    tuft: 0.05,
    torso: torsoCalf(),
    head: headCalf(),
    neckBase: { x: 0, y: 1.14, z: 0.34 },
    front: {
      upper: 0.27, mid: 0.29, cannon: 0.35, pastern: 0.095,
      ru: 0.098, rm: 0.072, rc: 0.05, rp: 0.036,
      attach: { x: 0.11, y: 0.93, z: 0.24 },
      home: { x: 0.145, z: 0.32 },
      splay: { x: 0.42, z: 0.36 },
      hoofW: 0.05, hoofH: 0.048, hoofD: 0.072
    },
    hind: {
      upper: 0.25, mid: 0.27, cannon: 0.33, pastern: 0.09,
      ru: 0.102, rm: 0.07, rc: 0.048, rp: 0.034,
      attach: { x: 0.11, y: 0.9, z: -0.22 },
      home: { x: 0.14, z: -0.28 },
      hoofW: 0.048, hoofH: 0.046, hoofD: 0.068
    }
  };

  // fix attach Y from leg length so stance is slightly bent
  [ADULT, CALF].forEach(function (sp) {
    ["front", "hind"].forEach(function (k) {
      const L = sp[k];
      const len = L.upper + L.mid + L.cannon + L.pastern;
      L.attach.y = len * (sp.calf ? 0.9 : 0.915);
      L.len = len;
    });
  });

  // ---------------------------------------------------------------------------
  // Renderer / scene
  // ---------------------------------------------------------------------------

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0xc9ad86, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.physicallyCorrectLights = false;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe4cba6, 0.0115);

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.08, 340);
  const orbit = {
    target: new THREE.Vector3(0.4, 2.1, 8.2),
    theta: Math.PI / 2 + 0.22,
    phi: 1.18,
    radius: 16
  };

  const sun = new THREE.DirectionalLight(0xffe2bc, 1.55);
  sun.position.set(13, 19, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 52;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.025;
  sun.target.position.set(0.8, 0.6, 6.5);
  scene.add(sun);
  scene.add(sun.target);

  scene.add(new THREE.HemisphereLight(0xd7e7f6, 0xb89262, 0.46));
  const fill = new THREE.DirectionalLight(0xc9d8ea, 0.34);
  fill.position.set(-9, 8, 11);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffc49a, 0.2);
  rim.position.set(-8, 7, -12);
  scene.add(rim);

  // ---------------------------------------------------------------------------
  // Coat shader
  // ---------------------------------------------------------------------------

  function attachCoat(mat, spec) {
    mat.userData.isCoat = true;
    mat.userData.spec = spec;
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uSeed = { value: spec.seed };
      shader.uniforms.uScale = { value: spec.scale };
      shader.uniforms.uSoft = { value: spec.soft };
      shader.uniforms.uCalf = { value: spec.calf ? 1 : 0 };
      shader.uniforms.uBelly = { value: spec.belly };
      shader.uniforms.uLower = { value: spec.lower };
      shader.uniforms.uNeckTop = { value: spec.neckTop };
      shader.vertexShader = "attribute vec3 aBind;\nvarying vec3 vBind;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n\tvBind = aBind;"
      );
      shader.fragmentShader =
        "varying vec3 vBind;\nuniform float uSeed;\nuniform float uScale;\nuniform float uSoft;\nuniform float uCalf;\nuniform float uBelly;\nuniform float uLower;\nuniform float uNeckTop;\n" +
        "float hash13(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }\n" +
        "vec2 worley(vec3 p, float seed){\n" +
        "  vec3 ip=floor(p); vec3 fp=fract(p); float f1=8.0; float f2=8.0; float id=0.0;\n" +
        "  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){\n" +
        "    vec3 g=vec3(float(x),float(y),float(z)); vec3 c=ip+g;\n" +
        "    vec3 j=vec3(hash13(c+seed), hash13(c+seed+17.2), hash13(c+seed+41.7));\n" +
        "    float dist=length(g+j-fp);\n" +
        "    if(dist<f1){ f2=f1; f1=dist; id=hash13(c+seed+9.2); }\n" +
        "    else if(dist<f2){ f2=dist; }\n" +
        "  }\n" +
        "  return vec2(f2-f1, id);\n" +
        "}\n" +
        "vec3 coatColor(vec3 p){\n" +
        "  float head=smoothstep(uNeckTop-0.05, uNeckTop+0.25, p.y);\n" +
        "  float leg=1.0-smoothstep(uLower, uLower+0.55, p.y);\n" +
        "  float sc=uScale * mix(1.0, 1.65, head) * mix(1.0, 1.55, leg);\n" +
        "  vec2 w=worley(p*sc + vec3(uSeed*0.17), uSeed);\n" +
        "  vec2 w2=worley(p*sc*0.47 + vec3(2.4), uSeed+4.0);\n" +
        "  float edge=smoothstep(0.0, uSoft, min(w.x, w2.x*0.85));\n" +
        "  vec3 cream=mix(vec3(0.97,0.86,0.50), vec3(0.86,0.64,0.28), uCalf);\n" +
        "  vec3 brownA=mix(vec3(0.30,0.12,0.04), vec3(0.24,0.09,0.03), uCalf);\n" +
        "  vec3 brownB=mix(vec3(0.62,0.32,0.08), vec3(0.50,0.20,0.05), uCalf);\n" +
        "  vec3 brown=mix(brownA, brownB, w.y);\n" +
        "  vec3 col=mix(brown, cream, edge);\n" +
        "  float belly=smoothstep(uBelly-0.22, uBelly+0.18, p.y);\n" +
        "  col=mix(col, cream, (1.0-belly)*0.28);\n" +
        "  vec3 low=mix(vec3(0.24,0.15,0.09), col, 0.25);\n" +
        "  col=mix(col, low, smoothstep(uLower+0.15, uLower-0.25, p.y));\n" +
        "  float grit=hash13(p*37.0+uSeed)*0.07;\n" +
        "  col*=0.96+grit;\n" +
        "  return col;\n" +
        "}\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\n\tdiffuseColor.rgb *= coatColor(vBind);"
      );
      mat.userData.shader = shader;
    };
    return mat;
  }

  function makeCoatMat(spec) {
    const mat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      shininess: 7,
      specular: new THREE.Color(0.1, 0.08, 0.06),
      side: THREE.DoubleSide
    });
    return attachCoat(mat, spec);
  }

  // ---------------------------------------------------------------------------
  // Geometry helpers
  // ---------------------------------------------------------------------------

  function loftZ(sections, radial) {
    const geo = new THREE.BufferGeometry();
    const pos = [];
    const idx = [];
    const rings = sections.length;
    const stride = radial + 1;
    for (let i = 0; i < rings; i++) {
      const s = sections[i];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        pos.push(Math.cos(a) * s.rx, s.y + Math.sin(a) * s.ry, s.z);
      }
    }
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * stride + j;
        const b = a + stride;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    // caps
    const c0 = pos.length / 3;
    pos.push(0, sections[0].y, sections[0].z);
    const c1 = pos.length / 3;
    pos.push(0, sections[rings - 1].y, sections[rings - 1].z);
    for (let j = 0; j < radial; j++) {
      idx.push(c0, j + 1, j);
      const a = (rings - 1) * stride + j;
      idx.push(c1, a, a + 1);
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function tubeY(r0, r1, length, radial, segs, dir, bulge) {
    // dir +1 grows +Y, dir -1 grows -Y. Origin at y=0.
    const geo = new THREE.BufferGeometry();
    const pos = [];
    const idx = [];
    const stride = radial + 1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = dir * t * length;
      const k = Math.sin(t * Math.PI);
      const r = lerp(r0, r1, t) + (bulge || 0) * k;
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * stride + j;
        const b = a + stride;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const top = pos.length / 3;
    pos.push(0, 0, 0);
    const bot = pos.length / 3;
    pos.push(0, dir * length, 0);
    for (let j = 0; j < radial; j++) {
      idx.push(top, j, j + 1);
      const a = segs * stride + j;
      idx.push(bot, a + 1, a);
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function ellipseTubeY(rx0, rz0, rx1, rz1, length, radial, segs) {
    const geo = new THREE.BufferGeometry();
    const pos = [];
    const idx = [];
    const stride = radial + 1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = t * length;
      const rx = lerp(rx0, rx1, t);
      const rz = lerp(rz0, rz1, t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        pos.push(Math.cos(a) * rx, y, Math.sin(a) * rz);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * stride + j;
        const b = a + stride;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  const UNIT_SPHERE = new THREE.SphereGeometry(1, 14, 10);

  function sphereMesh(r, mat, sx, sy, sz) {
    const geo = new THREE.SphereGeometry(1, 12, 8);
    geo.scale(sx != null ? sx : r, sy != null ? sy : r, sz != null ? sz : r);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function addBindFromWorld(mesh, animalRoot) {
    if (!mesh.geometry) return;
    mesh.updateWorldMatrix(true, false);
    animalRoot.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(animalRoot.matrixWorld).invert();
    const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const src = mesh.geometry;
    if (src.userData.shared) {
      mesh.geometry = src.clone();
    }
    const geo = mesh.geometry;
    const p = geo.attributes.position;
    const arr = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      arr[i * 3] = v.x;
      arr[i * 3 + 1] = v.y;
      arr[i * 3 + 2] = v.z;
    }
    geo.setAttribute("aBind", new THREE.Float32BufferAttribute(arr, 3));
  }

  // ---------------------------------------------------------------------------
  // Animal build
  // ---------------------------------------------------------------------------

  function buildAnimal(spec) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const coat = makeCoatMat(spec);
    const coatSkin = makeCoatMat(spec);
    coatSkin.skinning = true;
    const hoofMat = new THREE.MeshPhongMaterial({ color: spec.calf ? 0x3a2a22 : 0x2c211c, shininess: 22, specular: 0x222222, side: THREE.DoubleSide });
    const darkMat = new THREE.MeshPhongMaterial({ color: spec.calf ? 0x5a3418 : 0x3d2412, shininess: 3 });
    const tuftMat = new THREE.MeshPhongMaterial({ color: 0x24160f, shininess: 2 });
    const earInMat = new THREE.MeshPhongMaterial({ color: spec.calf ? 0xd9a08a : 0xc98478, shininess: 4 });
    const scleraMat = new THREE.MeshPhongMaterial({ color: 0xf4f1ea, shininess: 40 });
    const irisMat = new THREE.MeshPhongMaterial({ color: 0x6a3d18, shininess: 70, specular: 0x332211 });
    const pupilMat = new THREE.MeshPhongMaterial({ color: 0x070605, shininess: 90 });
    const lidMat = new THREE.MeshPhongMaterial({ color: spec.calf ? 0xb07d45 : 0xc4a36c, shininess: 3 });
    const tongueMat = new THREE.MeshPhongMaterial({ color: 0x6d3a58, shininess: 28, specular: 0x331122 });

    const torso = new THREE.Mesh(loftZ(spec.torso, 28), coat);
    torso.castShadow = torso.receiveShadow = true;
    torso.visible = false;
    body.add(torso);
    const bodyEll = sphereMesh(1, coat, spec.calf ? 0.42 : 0.58, spec.calf ? 0.36 : 0.48, spec.calf ? 0.55 : 0.92);
    bodyEll.name = "bodyEll";
    bodyEll.position.set(0, spec.front.attach.y - (spec.calf ? 0.08 : 0.12), spec.calf ? 0.02 : 0.05);
    body.add(bodyEll);

    // belly roundness for the calf — extra soft volume so it isn't a thin adult
    if (spec.calf) {
      const belly = sphereMesh(0.14, coat, 0.13, 0.1, 0.16);
      belly.position.set(0, spec.front.attach.y - 0.22, 0.02);
      body.add(belly);
    }

    // neck
    const neckAnchor = new THREE.Group();
    neckAnchor.position.set(spec.neckBase.x, spec.neckBase.y, spec.neckBase.z);
    neckAnchor.rotation.x = spec.neckLean;
    body.add(neckAnchor);

    const nBones = 7;
    const seg = spec.neckLen / (nBones - 1);
    const bones = [];
    let parentBone = neckAnchor;
    for (let i = 0; i < nBones; i++) {
      const b = new THREE.Group();
      b.position.y = i === 0 ? 0 : seg;
      parentBone.add(b);
      bones.push(b);
      parentBone = b;
    }

    // mane along nape (local -Z is outside of the drink curl)
    const maneBits = [];
    for (let i = 0; i < nBones; i++) {
      const h = spec.mane * (1 - i / nBones * 0.45);
      const geo = new THREE.BoxGeometry(spec.calf ? 0.035 : 0.028, seg * 0.92, h);
      const mane = new THREE.Mesh(geo, darkMat);
      mane.position.set(0, seg * 0.45, -(spec.neckR0 * (1 - i / nBones) + h * 0.45));
      mane.castShadow = true;
      bones[i].add(mane);
      const nr = lerp(spec.neckR0, spec.neckR1, i / (nBones - 1));
      const segMesh = new THREE.Mesh(tubeY(nr * 1.05, lerp(spec.neckR0, spec.neckR1, (i + 1) / (nBones - 1)) * 0.95, seg * 1.05, 12, 4, 1, nr * 0.08), coat);
      segMesh.name = "neckSeg";
      segMesh.castShadow = true;
      segMesh.receiveShadow = true;
      bones[i].add(segMesh);
      maneBits.push(mane);
    }

    // head
    const head = new THREE.Group();
    head.rotation.x = spec.headRest;
    bones[nBones - 1].add(head);

    const headMesh = new THREE.Mesh(loftZ(spec.head, 22), coat);
    headMesh.castShadow = headMesh.receiveShadow = true;
    headMesh.visible = false;
    head.add(headMesh);
    const skull = sphereMesh(1, coat, spec.calf ? 0.16 : 0.18, spec.calf ? 0.15 : 0.16, spec.calf ? 0.26 : 0.36);
    skull.name = "skull";
    skull.position.set(0, 0.02, spec.calf ? 0.08 : 0.1);
    head.add(skull);
    // explicit muzzle so the profile reads even from a rear-three-quarter angle
    const muzLen = spec.calf ? 0.22 : 0.42;
    const muz = new THREE.Mesh(tubeY(spec.calf ? 0.055 : 0.062, spec.calf ? 0.03 : 0.032, muzLen, 10, 6, 1, 0.004), coat);
    muz.rotation.x = Math.PI / 2;
    muz.position.set(0, spec.calf ? -0.02 : -0.04, spec.calf ? 0.16 : 0.26);
    muz.castShadow = true;
    head.add(muz);

    // jaw
    const jaw = new THREE.Group();
    const last = spec.head[spec.head.length - 1];
    const mid = spec.head[Math.floor(spec.head.length * 0.55)];
    jaw.position.set(0, mid.y - mid.ry * 0.35, mid.z);
    head.add(jaw);
    const jawGeo = loftZ([
      { z: 0, y: 0, rx: mid.rx * 0.7, ry: mid.ry * 0.38 },
      { z: (last.z - mid.z) * 0.55, y: -0.01, rx: last.rx * 1.3, ry: last.ry * 0.7 },
      { z: last.z - mid.z, y: -0.015, rx: last.rx * 0.9, ry: last.ry * 0.55 }
    ], 10);
    const jawMesh = new THREE.Mesh(jawGeo, coat);
    jawMesh.castShadow = true;
    jaw.add(jawMesh);

    const tongue = sphereMesh(0.012, tongueMat, 0.01, 0.008, 0.045);
    tongue.position.set(0, -0.01, spec.calf ? 0.08 : 0.1);
    tongue.visible = false;
    jaw.add(tongue);

    const mouth = new THREE.Object3D();
    mouth.position.set(0, -0.04, spec.calf ? 0.28 : 0.4);
    head.add(mouth);

    // ossicones
    const oss = [];
    const ossSpread = spec.calf ? 0.045 : 0.055;
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * ossSpread, spec.calf ? 0.1 : 0.12, spec.calf ? 0.0 : -0.01);
      const stalk = new THREE.Mesh(tubeY(spec.ossR, spec.ossR * 0.7, spec.ossH, 8, 4, 1, spec.ossR * 0.3), coat);
      stalk.castShadow = true;
      g.add(stalk);
      const tip = sphereMesh(spec.ossR * 0.85, darkMat);
      tip.position.y = spec.ossH;
      g.add(tip);
      if (!spec.calf) {
        const fur = sphereMesh(spec.ossR * 1.1, darkMat);
        fur.position.y = spec.ossH * 0.75;
        g.add(fur);
      }
      head.add(g);
      oss.push(g);
    }
    if (!spec.calf) {
      const midHorn = sphereMesh(0.02, coat);
      midHorn.position.set(0, 0.13, 0.06);
      head.add(midHorn);
    }

    // ears
    const ears = [];
    function makeEar(side) {
      const g = new THREE.Group();
      const ew = 0.045 * spec.earS;
      const eh = 0.11 * spec.earS;
      const ed = 0.012 * spec.earS;
      const outer = new THREE.Mesh(new THREE.SphereGeometry(eh, 10, 8), coat);
      outer.scale.set(ew / eh, 1, ed / eh);
      outer.castShadow = true;
      g.add(outer);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(eh * 0.62, 8, 6), earInMat);
      inner.scale.set(1, 1, 0.55);
      inner.position.z = side * 0.004;
      g.add(inner);
      g.position.set(side * (spec.calf ? 0.09 : 0.1), spec.calf ? 0.09 : 0.1, spec.calf ? -0.02 : -0.03);
      g.rotation.z = side * (spec.calf ? -0.7 : -0.55);
      g.rotation.y = side * 0.35;
      head.add(g);
      return g;
    }
    ears.push(makeEar(-1), makeEar(1));

    // eyes
    const eyes = [];
    const lids = [];
    function makeEye(side) {
      const g = new THREE.Group();
      const r = spec.eyeR;
      const white = sphereMesh(r, scleraMat);
      g.add(white);
      const iris = sphereMesh(r * 0.62, irisMat);
      iris.position.z = side * r * 0.72;
      g.add(iris);
      const pupil = sphereMesh(r * 0.32, pupilMat);
      pupil.position.z = side * r * 0.95;
      g.add(pupil);
      const shine = sphereMesh(r * 0.14, scleraMat);
      shine.position.set(r * 0.22, r * 0.22, side * r * 1.02);
      g.add(shine);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 10, 8), lidMat);
      lid.scale.set(1.15, 0.08, 1.05);
      lid.position.y = r * 0.15;
      g.add(lid);
      // lashes
      for (let i = 0; i < 5; i++) {
        const lash = new THREE.Mesh(new THREE.BoxGeometry(0.003, r * 0.55, 0.003), darkMat);
        const a = (i - 2) * 0.16;
        lash.position.set(Math.sin(a) * r * 0.7, r * 0.72, side * r * 0.35);
        lash.rotation.z = -a;
        lash.rotation.x = side * 0.4;
        g.add(lash);
      }
      g.position.set(side * (spec.calf ? 0.075 : 0.078), spec.calf ? 0.045 : 0.035, spec.calf ? 0.07 : 0.09);
      head.add(g);
      eyes.push(g);
      lids.push(lid);
      return g;
    }
    makeEye(-1);
    makeEye(1);

    // nostrils
    const nostrilMat = new THREE.MeshPhongMaterial({ color: 0x1a1210, shininess: 8 });
    for (const s of [-1, 1]) {
      const n = sphereMesh(spec.calf ? 0.01 : 0.012, nostrilMat);
      n.position.set(s * (spec.calf ? 0.016 : 0.018), last.y + 0.005, last.z - 0.005);
      head.add(n);
    }

    // legs
    const legs = [];
    function buildLeg(def, side, isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(def.attach.x * side, def.attach.y, def.attach.z);
      body.add(pivot);
      const bonesL = [];
      const lengths = [def.upper, def.mid, def.cannon, def.pastern];
      const radii = [
        [def.ru, def.ru * 0.82],
        [def.rm, def.rm * 0.78],
        [def.rc, def.rc * 0.86],
        [def.rp, def.rp * 0.9]
      ];
      const bulges = [def.ru * 0.18, def.rm * 0.08, 0.004, 0.002];
      let parent = pivot;
      for (let i = 0; i < 4; i++) {
        const bone = new THREE.Group();
        parent.add(bone);
        bonesL.push(bone);
        const geo = tubeY(radii[i][0], radii[i][1], lengths[i], 10, 5, -1, bulges[i]);
        const legMat = i >= 2 ? hoofMat : coat;
        const mesh = new THREE.Mesh(geo, i >= 2 ? new THREE.MeshPhongMaterial({ color: 0x2a1c14, shininess: 12, side: THREE.DoubleSide }) : coat);
        mesh.name = "leg" + i;
        mesh.castShadow = mesh.receiveShadow = true;
        bone.add(mesh);
        const joint = sphereMesh(radii[i][0] * 0.85, coat);
        bone.add(joint);
        const next = new THREE.Group();
        next.position.y = -lengths[i];
        bone.add(next);
        parent = next;
      }
      const hoofPivot = parent;
      const hoof = new THREE.Group();
      hoofPivot.add(hoof);
      for (const s of [-1, 1]) {
        const toe = new THREE.Mesh(new THREE.BoxGeometry(def.hoofW * 0.42, def.hoofH, def.hoofD), hoofMat);
        toe.position.set(s * def.hoofW * 0.2, def.hoofH * 0.45, def.hoofD * 0.08);
        toe.rotation.x = -0.18;
        toe.castShadow = true;
        hoof.add(toe);
        const cap = sphereMesh(def.hoofW * 0.22, hoofMat, def.hoofW * 0.2, def.hoofW * 0.16, def.hoofW * 0.32);
        cap.position.set(s * def.hoofW * 0.2, def.hoofH * 0.35, def.hoofD * 0.42);
        hoof.add(cap);
      }
      const effector = new THREE.Object3D();
      effector.position.y = 0;
      hoof.add(effector);
      // hoof geometry sits above the effector; shift hoof so sole is at effector
      hoof.children.forEach(function (ch) {
        if (ch !== effector) ch.position.y += 0;
      });

      const leg = {
        pivot: pivot,
        bones: bonesL,
        hoof: hoof,
        effector: effector,
        isFront: isFront,
        side: side,
        def: def,
        lengths: lengths
      };
      legs.push(leg);
      return leg;
    }
    buildLeg(spec.front, -1, true);
    buildLeg(spec.front, 1, true);
    buildLeg(spec.hind, -1, false);
    buildLeg(spec.hind, 1, false);

    // tail
    const tailAnchor = new THREE.Group();
    const rump = spec.torso[0];
    tailAnchor.position.set(0, rump.y + rump.ry * 0.15, rump.z - 0.02);
    body.add(tailAnchor);
    const tailSegs = spec.calf ? 4 : 5;
    const tailBones = [];
    let tp = tailAnchor;
    const tlen = spec.tail / tailSegs;
    for (let i = 0; i < tailSegs; i++) {
      const b = new THREE.Group();
      tp.add(b);
      tailBones.push(b);
      const r0 = lerp(spec.calf ? 0.028 : 0.035, 0.012, i / tailSegs);
      const r1 = lerp(spec.calf ? 0.028 : 0.035, 0.01, (i + 1) / tailSegs);
      const m = new THREE.Mesh(tubeY(r0, r1, tlen, 6, 3, -1, 0), darkMat);
      m.castShadow = true;
      b.add(m);
      const nxt = new THREE.Group();
      nxt.position.y = -tlen;
      b.add(nxt);
      tp = nxt;
    }
    const tuft = new THREE.Group();
    tp.add(tuft);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const strand = sphereMesh(spec.tuft * 0.35, tuftMat, spec.tuft * 0.22, spec.tuft * 0.9, spec.tuft * 0.22);
      strand.position.set(Math.cos(a) * spec.tuft * 0.25, -spec.tuft * 0.55, Math.sin(a) * spec.tuft * 0.25);
      tuft.add(strand);
    }
    const tuftCore = sphereMesh(spec.tuft * 0.55, tuftMat);
    tuftCore.position.y = -spec.tuft * 0.35;
    tuft.add(tuftCore);

    scene.add(root);
    root.updateMatrixWorld(true);


    // bind coat coordinates in animal space at rest
    root.traverse(function (obj) {
      if (!obj.isMesh && !obj.isSkinnedMesh) return;
      if (!obj.material || !obj.material.userData || !obj.material.userData.isCoat) return;
      addBindFromWorld(obj, root);
    });

    return {
      spec: spec,
      root: root,
      body: body,
      neckAnchor: neckAnchor,
      neckBones: bones,
      head: head,
      jaw: jaw,
      tongue: tongue,
      mouth: mouth,
      ears: ears,
      eyes: eyes,
      lids: lids,
      legs: legs,
      tailBones: tailBones,
      cache: null
    };
  }

  // ---------------------------------------------------------------------------
  // Environment
  // ---------------------------------------------------------------------------

  function buildTerrain() {
    const geo = new THREE.PlaneGeometry(86, 86, 170, 170);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const r = Math.hypot(x, z);
      const wet = 1 - smoothstep(WATER_Y + 0.02, WATER_Y + 0.28, h);
      const grassN = fbm(x * 0.18, z * 0.18);
      const sand = [0.76, 0.62, 0.4];
      const dry = [0.62, 0.56, 0.32];
      const soil = [0.45, 0.34, 0.22];
      const wetC = [0.42, 0.36, 0.26];
      let cr = lerp(sand[0], dry[0], grassN);
      let cg = lerp(sand[1], dry[1], grassN);
      let cb = lerp(sand[2], dry[2], grassN);
      const shore = smoothstep(SHORE_R - 0.2, SHORE_R + 1.4, r) * (1 - smoothstep(SHORE_R + 1.2, SHORE_R + 3.2, r));
      cr = lerp(cr, soil[0], shore * 0.55);
      cg = lerp(cg, soil[1], shore * 0.55);
      cb = lerp(cb, soil[2], shore * 0.55);
      cr = lerp(cr, wetC[0], wet);
      cg = lerp(cg, wetC[1], wet);
      cb = lerp(cb, wetC[2], wet);
      const grit = (hash(x * 3.1, z * 2.7) - 0.5) * 0.04;
      colors[i * 3] = cr + grit;
      colors[i * 3 + 1] = cg + grit * 0.9;
      colors[i * 3 + 2] = cb + grit * 0.7;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }

  function buildSky() {
    const geo = new THREE.SphereGeometry(200, 28, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x6ea0d4) },
        uHor: { value: new THREE.Color(0xf0d2ae) },
        uSun: { value: new THREE.Vector3(13, 19, 7).normalize() }
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: [
        "varying vec3 vDir;",
        "uniform vec3 uTop;",
        "uniform vec3 uHor;",
        "uniform vec3 uSun;",
        "void main(){",
        "  vec3 d = normalize(vDir);",
        "  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);",
        "  vec3 col = mix(uHor, uTop, smoothstep(0.0, 0.72, h));",
        "  float sun = pow(max(dot(d, normalize(uSun)), 0.0), 220.0);",
        "  float glow = pow(max(dot(d, normalize(uSun)), 0.0), 8.0);",
        "  col += vec3(1.0, 0.86, 0.62) * sun * 1.6;",
        "  col += vec3(1.0, 0.75, 0.5) * glow * 0.28;",
        "  gl_FragColor = vec4(col, 1.0);",
        "}"
      ].join("\n")
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -1;
    scene.add(mesh);
  }

  function buildWater() {
    const rings = 36;
    const segs = 72;
    const positions = [];
    const keep = [];
    const depth = [];
    const indices = [];
    for (let i = 0; i <= rings; i++) {
      const rr = (i / rings) * (WATER_R + 0.55);
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * TAU;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const th = terrainHeight(x, z);
        positions.push(x, 0, z);
        const d = WATER_Y - th;
        depth.push(d);
        keep.push(d > -0.02 ? 1 : 0);
      }
    }
    const stride = segs + 1;
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * stride + j;
        indices.push(a, a + stride, a + 1, a + stride, a + stride + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("aKeep", new THREE.Float32BufferAttribute(keep, 1));
    geo.setAttribute("aDepth", new THREE.Float32BufferAttribute(depth, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const uniforms = {
      uTime: { value: 0 },
      uWaterY: { value: WATER_Y },
      uSun: { value: new THREE.Vector3(13, 19, 7).normalize() },
      uR0: { value: new THREE.Vector4(0, 0, -10, 0) },
      uR1: { value: new THREE.Vector4(0, 0, -10, 0) },
      uR2: { value: new THREE.Vector4(0, 0, -10, 0) },
      uR3: { value: new THREE.Vector4(0, 0, -10, 0) },
      uR4: { value: new THREE.Vector4(0, 0, -10, 0) },
      uR5: { value: new THREE.Vector4(0, 0, -10, 0) },
      uReflect: { value: null },
      uUseReflect: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) }
    };

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: uniforms,
      vertexShader: [
        "attribute float aKeep;",
        "attribute float aDepth;",
        "varying float vKeep;",
        "varying float vDepth;",
        "varying vec3 vWorld;",
        "varying vec2 vXZ;",
        "uniform float uTime;",
        "uniform vec4 uR0,uR1,uR2,uR3,uR4,uR5;",
        "float rip(vec2 xz, vec4 r){",
        "  float age = uTime - r.z;",
        "  float alive = step(0.0, age) * step(age, 5.8) * step(0.001, r.w);",
        "  float dist = length(xz - r.xy);",
        "  float env = exp(-dist * 1.05) * exp(-age * 0.58) * r.w;",
        "  return sin(dist * 15.0 - age * 7.5) * env * 0.075 * alive;",
        "}",
        "float hAt(vec2 xz){",
        "  float h = sin(xz.x * 1.6 + uTime * 0.7) * 0.004 + sin(xz.y * 2.0 - uTime * 0.55) * 0.003;",
        "  h += rip(xz, uR0)+rip(xz, uR1)+rip(xz, uR2)+rip(xz, uR3)+rip(xz, uR4)+rip(xz, uR5);",
        "  return h;",
        "}",
        "void main(){",
        "  vKeep = aKeep;",
        "  vDepth = aDepth;",
        "  vec3 p = position;",
        "  p.y += hAt(p.xz);",
        "  vec4 w = modelMatrix * vec4(p, 1.0);",
        "  w.y += uWaterShift;",
        "  vWorld = w.xyz;",
        "  vXZ = p.xz;",
        "  gl_Position = projectionMatrix * viewMatrix * w;",
        "}"
      ].join("\n").replace("uWaterShift", (WATER_Y).toFixed(4)),
      fragmentShader: [
        "varying float vKeep;",
        "varying float vDepth;",
        "varying vec3 vWorld;",
        "varying vec2 vXZ;",
        "uniform float uTime;",
        "uniform vec3 uSun;",
        "uniform vec4 uR0,uR1,uR2,uR3,uR4,uR5;",
        "uniform sampler2D uReflect;",
        "uniform float uUseReflect;",
        "uniform vec2 uResolution;",
        "float rip(vec2 xz, vec4 r){",
        "  float age = uTime - r.z;",
        "  float alive = step(0.0, age) * step(age, 5.8) * step(0.001, r.w);",
        "  float dist = length(xz - r.xy);",
        "  float env = exp(-dist * 1.05) * exp(-age * 0.58) * r.w;",
        "  return sin(dist * 15.0 - age * 7.5) * env * 0.075 * alive;",
        "}",
        "float hAt(vec2 xz){",
        "  float h = sin(xz.x * 1.6 + uTime * 0.7) * 0.004 + sin(xz.y * 2.0 - uTime * 0.55) * 0.003;",
        "  h += rip(xz, uR0)+rip(xz, uR1)+rip(xz, uR2)+rip(xz, uR3)+rip(xz, uR4)+rip(xz, uR5);",
        "  return h;",
        "}",
        "void main(){",
        "  if (vKeep < 0.5) discard;",
        "  float e = 0.08;",
        "  float hx = hAt(vXZ + vec2(e, 0.0)) - hAt(vXZ - vec2(e, 0.0));",
        "  float hz = hAt(vXZ + vec2(0.0, e)) - hAt(vXZ - vec2(0.0, e));",
        "  vec3 nrm = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));",
        "  vec3 viewDir = normalize(cameraPosition - vWorld);",
        "  float fres = pow(1.0 - max(dot(viewDir, nrm), 0.0), 3.0);",
        "  float dep = clamp(vDepth, 0.0, 1.2);",
        "  vec3 shallow = vec3(0.45, 0.62, 0.52);",
        "  vec3 deep = vec3(0.06, 0.24, 0.28);",
        "  vec3 col = mix(shallow, deep, smoothstep(0.0, 0.55, dep));",
        "  col = mix(vec3(0.78, 0.8, 0.72), col, smoothstep(0.0, 0.08, dep));",
        "  vec3 sunDir = normalize(uSun);",
        "  vec3 halfV = normalize(sunDir + viewDir);",
        "  float spec = pow(max(dot(nrm, halfV), 0.0), 90.0);",
        "  col += vec3(1.0, 0.95, 0.85) * spec * 0.7;",
        "  vec2 suv = gl_FragCoord.xy / uResolution;",
        "  vec3 refl = texture2D(uReflect, suv).rgb;",
        "  vec3 sky = mix(vec3(0.85, 0.78, 0.66), vec3(0.55, 0.72, 0.86), fres);",
        "  vec3 env = mix(sky, refl, uUseReflect);",
        "  col = mix(col, env, fres * 0.72);",
        "  float rippleGlow = clamp(abs(hx) + abs(hz), 0.0, 1.0) * 4.0;",
        "  col += vec3(0.75, 0.9, 0.88) * rippleGlow * 0.35;",
        "  float alpha = mix(0.8, 0.95, fres) * smoothstep(-0.02, 0.06, vDepth);", 
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n")
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0;
    mesh.renderOrder = 2;
    scene.add(mesh);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(WATER_R * 0.92, 48),
      new THREE.MeshPhongMaterial({
        color: 0x1e6a72,
        transparent: true,
        opacity: 0.72,
        shininess: 90,
        specular: 0xaad0d4,
        depthWrite: false
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = WATER_SURFACE;
    disc.renderOrder = 1;
    scene.add(disc);
    return { mesh: mesh, uniforms: uniforms, disc: disc };
  }

  function buildTrees() {
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6d5342 });
    const leafCols = [0x6f8a3c, 0x7e9844, 0x5e7a34, 0x8aa04a];
    const spots = [
      [-11, 8, 1.3], [12, 10, 1.15], [-9, 14, 1.5], [15, 3, 1.05],
      [-14, 2, 1.2], [8, -6, 1.35], [-6, -8, 1.1], [18, 14, 1.4],
      [-16, 12, 0.9], [6, 16, 1.25], [-4, 18, 1.0]
    ];
    spots.forEach(function (s, idx) {
      const g = new THREE.Group();
      const y0 = terrainHeight(s[0], s[2] ? s[1] : 0);
      const x = s[0], z = s[1], sc = s[2];
      if (Math.hypot(x, z) < 6.2) return;
      if (x > -1.2 && x < 3.4 && z > 3.8 && z < 12.2) return;
      let y = 0;
      const h = 2.4 * sc;
      for (let i = 0; i < 5; i++) {
        const segH = h / 5;
        const r = (0.13 - i * 0.016) * sc;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r, segH, 7), trunkMat);
        m.position.y = y + segH * 0.5;
        m.rotation.z = (i - 2) * 0.05 + (idx % 2 ? 0.04 : -0.03);
        m.rotation.x = 0.03;
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
        y += segH * 0.9;
      }
      for (let i = 0; i < 7; i++) {
        const mat = new THREE.MeshLambertMaterial({ color: leafCols[(idx + i) % leafCols.length] });
        const blob = new THREE.Mesh(new THREE.SphereGeometry(0.62 * sc, 10, 8), mat);
        const a = (i / 7) * TAU + idx;
        const rad = (i === 0 ? 0.15 : 0.85) * sc;
        blob.scale.set(1.5, 0.32, 1.15);
        blob.position.set(Math.cos(a) * rad, y + 0.15 * sc + (i % 3) * 0.05, Math.sin(a) * rad);
        blob.castShadow = true;
        blob.receiveShadow = true;
        g.add(blob);
      }
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
    });
  }

  function buildRocks() {
    const spots = [[3.4, 2.6, 0.35], [-3.6, 2.2, 0.28], [2.4, -2.8, 0.42], [-2.2, -1.6, 0.22], [5.5, 6.8, 0.5], [-5.2, 9.4, 0.38]];
    spots.forEach(function (s, idx) {
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const n = 0.72 + hash(i + idx * 9, idx + 3) * 0.5;
        p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.62, p.getZ(i) * n);
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({ color: idx % 2 ? 0x8d7968 : 0x7a6858 });
      const m = new THREE.Mesh(geo, mat);
      m.scale.setScalar(s[2]);
      m.position.set(s[0], terrainHeight(s[0], s[1]) + s[2] * 0.25, s[1]);
      m.rotation.y = idx;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    });
  }

  function buildGrass() {
    const blade = new THREE.ConeGeometry(0.045, 0.55, 4);
    blade.translate(0, 0.27, 0);
    const mats = [
      new THREE.MeshLambertMaterial({ color: 0x8a9a48 }),
      new THREE.MeshLambertMaterial({ color: 0x6f8440 }),
      new THREE.MeshLambertMaterial({ color: 0xa3a056 }),
      new THREE.MeshLambertMaterial({ color: 0x7d8f3c })
    ];
    const N = 420;
    const mesh = new THREE.InstancedMesh(blade, mats[0], N);
    const dummy = new THREE.Object3D();
    let placed = 0;
    let guard = 0;
    while (placed < N && guard < N * 10) {
      guard++;
      const x = (Math.random() - 0.5) * 48;
      const z = (Math.random() - 0.5) * 48;
      const th = terrainHeight(x, z);
      if (th < WATER_Y + 0.18) continue;
      if (Math.hypot(x, z) < 3.8) continue;
      dummy.position.set(x, th, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * TAU, (Math.random() - 0.5) * 0.25);
      const s = 0.45 + Math.random() * 0.9;
      dummy.scale.set(s, s * (0.7 + Math.random() * 0.9), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    mesh.count = placed;
    mesh.material = mats[Math.floor(Math.random() * mats.length)];
    // a few extra colored clumps so the plain isn't a single green
    for (let m = 1; m < mats.length; m++) {
      const extra = new THREE.InstancedMesh(blade, mats[m], 80);
      let n = 0;
      for (let i = 0; i < 80; i++) {
        const x = (Math.random() - 0.5) * 40;
        const z = (Math.random() - 0.5) * 40;
        const th = terrainHeight(x, z);
        if (th < WATER_Y + 0.2) continue;
        dummy.position.set(x, th, z);
        dummy.rotation.set(0, Math.random() * TAU, 0);
        const s = 0.6 + Math.random() * 0.8;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        extra.setMatrixAt(n++, dummy.matrix);
      }
      extra.count = n;
      scene.add(extra);
    }
    scene.add(mesh);
  }

  buildSky();
  buildTerrain();
  const water = buildWater();
  buildTrees();
  buildRocks();
  buildGrass();

  const mother = buildAnimal(ADULT);
  const calf = buildAnimal(CALF);

  // ---------------------------------------------------------------------------
  // Poses — pure functions of time so the loop closes
  // ---------------------------------------------------------------------------

  function motherPose(t) {
    t = wrap(t, LOOP);
    let s = 0;
    let yaw = YAW_WATER;
    let walk = 0;
    let splay = 0;
    let drink = 0;

    if (t < TL.stand1) {
      s = 0;
    } else if (t < TL.arrive) {
      s = smoothstep(TL.stand1, TL.arrive, t);
      walk = smoothstep(TL.stand1, TL.stand1 + 0.45, t) * (1 - smoothstep(TL.arrive - 0.55, TL.arrive, t));
    } else if (t < TL.turn1) {
      s = 1;
      splay = smoothstep(TL.arrive + 0.05, TL.splay1, t) * (1 - smoothstep(TL.raise1 + 0.15, TL.splay0, t));
      drink = smoothstep(TL.splay1, TL.lower1, t) * (1 - smoothstep(TL.drink1, TL.raise1, t));
      walk = 0;
    } else if (t < TL.home) {
      if (t < TL.turn1 + 1.45) {
        s = 1;
        yaw = lerpAngle(YAW_WATER, YAW_AWAY, smoothstep(TL.turn1, TL.turn1 + 1.45, t));
        walk = 0.9;
      } else {
        s = 1 - smoothstep(TL.turn1 + 1.45, TL.home, t);
        yaw = YAW_AWAY;
        walk = smoothstep(TL.turn1 + 1.45, TL.turn1 + 1.85, t) * (1 - smoothstep(TL.home - 0.5, TL.home, t));
      }
    } else if (t < TL.turn0) {
      s = 0;
      yaw = lerpAngle(YAW_AWAY, YAW_WATER, smoothstep(TL.home, TL.turn0, t));
      walk = t < TL.turn0 - 0.15 ? 0.85 : smoothstep(TL.turn0, TL.turn0 - 0.35, t);
    } else {
      s = 0;
      yaw = YAW_WATER;
      walk = 0;
    }

    const x = lerp(HOME.x, DRINK.x, s);
    const z = lerp(HOME.z, DRINK.z, s);
    const crouch = -0.045 * splay - 0.05 * drink;
    const pitch = 0.32 * drink;
    return { x: x, z: z, yaw: yaw, walk: walk, splay: splay, drink: drink, crouch: crouch, pitch: pitch, roll: 0, yOff: 0, t: t };
  }

  function calfOffset(t) {
    t = wrap(t, LOOP);
    // Keep the calf behind the mother along Z so a side camera shows both profiles,
    // not a stacked pile. A small X offset stops bodies from lining up exactly.
    let dx = 0.55, dz = 2.15;
    const outW = smoothstep(TL.stand1, TL.stand1 + 0.55, t) * (1 - smoothstep(TL.arrive - 0.45, TL.arrive + 0.35, t));
    const waterW = smoothstep(TL.arrive, TL.arrive + 0.7, t) * (1 - smoothstep(TL.splay0, TL.turn1 + 0.35, t));
    const backW = smoothstep(TL.turn1 + 0.2, TL.turn1 + 0.7, t) * (1 - smoothstep(TL.home, TL.turn0, t));
    dx = lerp(dx, 0.45, outW);
    dz = lerp(dz, 2.35, outW);
    dx = lerp(dx, 0.7, waterW);
    dz = lerp(dz, 1.85, waterW);
    dx = lerp(dx, 0.5, backW);
    dz = lerp(dz, -2.15, backW);
    return { dx: dx, dz: dz };
  }

  function stumbleEnv(t) {
    t = wrap(t, LOOP);
    const attack = smoothstep(2.72, 2.92, t);
    const recover = 1 - smoothstep(3.15, 3.95, t);
    return attack * recover;
  }

  function calfPose(t) {
    t = wrap(t, LOOP);
    const m = motherPose(t);
    const o = calfOffset(t);
    const st = stumbleEnv(t);
    const x = m.x + o.dx + st * 0.14;
    const z = m.z + o.dz + st * 0.05;
    const dt = 0.06;
    const o0 = calfOffset(t - dt);
    const m0 = motherPose(t - dt);
    const o1 = calfOffset(t + dt);
    const m1 = motherPose(t + dt);
    const x0 = m0.x + o0.dx, z0 = m0.z + o0.dz;
    const x1 = m1.x + o1.dx, z1 = m1.z + o1.dz;
    const sp = Math.hypot(x1 - x0, z1 - z0) / (2 * dt);
    const moveYaw = Math.atan2(x1 - x0, z1 - z0);
    const yaw = lerpAngle(m.yaw, moveYaw, clamp(sp / 0.32, 0, 1));
    const walk = clamp(sp / 0.55, 0, 1);
    // keep walk alive through the stumble so recovery steps happen
    const walk2 = Math.max(walk, st > 0.2 ? 0.75 : 0);
    return {
      x: x, z: z, yaw: yaw, walk: walk2, splay: 0, drink: 0,
      crouch: -st * 0.045,
      pitch: st * 0.38,
      roll: -st * 0.2,
      yOff: -st * 0.03,
      t: t
    };
  }

  function bodyFrame(pose, spec) {
    const aheadX = pose.x + Math.sin(pose.yaw) * 0.7;
    const aheadZ = pose.z + Math.cos(pose.yaw) * 0.7;
    const backX = pose.x - Math.sin(pose.yaw) * 0.7;
    const backZ = pose.z - Math.cos(pose.yaw) * 0.7;
    const hA = terrainHeight(aheadX, aheadZ);
    const hB = terrainHeight(backX, backZ);
    const hC = terrainHeight(pose.x, pose.z);
    let pitch = Math.atan2(hB - hA, 1.4) * 0.65 + (pose.pitch || 0);
    pitch = clamp(pitch, -0.22, 0.42);
    const rx = Math.cos(pose.yaw), rz = -Math.sin(pose.yaw);
    const hR = terrainHeight(pose.x + rx * 0.35, pose.z + rz * 0.35);
    const hL = terrainHeight(pose.x - rx * 0.35, pose.z - rz * 0.35);
    let roll = Math.atan2(hL - hR, 0.7) * 0.4 + (pose.roll || 0);
    roll = clamp(roll, -0.28, 0.28);
    const cycle = spec.cycle;
    const bob = Math.sin(pose.t * TAU / cycle * 2) * (spec.calf ? 0.012 : 0.01) * pose.walk;
    const sway = Math.sin(pose.t * TAU / cycle) * (spec.calf ? 0.02 : 0.015) * pose.walk;
    const y = hC + (pose.crouch || 0) + (pose.yOff || 0) + bob;
    return { x: pose.x, y: y, z: pose.z, yaw: pose.yaw, pitch: pitch, roll: roll + sway };
  }

  function footHome(pose, leg) {
    const def = leg.def;
    let lx = def.home.x * leg.side;
    let lz = def.home.z;
    if (leg.isFront && pose.splay) {
      lx = lerp(def.home.x * leg.side, def.splay.x * leg.side, pose.splay);
      lz = lerp(def.home.z, def.splay.z, pose.splay);
    }
    const w = localToWorld(pose, lx, lz);
    w.y = terrainHeight(w.x, w.z) + HOOF;
    return w;
  }

  // ---------------------------------------------------------------------------
  // Gait simulation — hooves lock to world positions while planted
  // ---------------------------------------------------------------------------

  function makeSim(leg) {
    return {
      planted: true,
      plant: { x: 0, y: 0, z: 0 },
      from: { x: 0, y: 0, z: 0 },
      to: { x: 0, y: 0, z: 0 },
      swingT: 1,
      swingDur: 0.36,
      stanceT: 2,
      forced: false,
      liftMul: 1
    };
  }

  function predictPose(animal, t) {
    return animal.spec.calf ? calfPose(t) : motherPose(t);
  }

  function startSwing(animal, leg, t, dur, target, liftMul) {
    const sim = leg.sim;
    sim.planted = false;
    sim.from.x = sim.plant.x; sim.from.y = sim.plant.y; sim.from.z = sim.plant.z;
    sim.swingT = 0;
    sim.swingDur = dur;
    sim.to.x = target.x; sim.to.y = target.y; sim.to.z = target.z;
    sim.forced = true;
    sim.liftMul = liftMul || 1;
    sim.stanceT = 0;
  }

  function reachableTarget(pose, leg, target) {
    const frame = bodyFrame(pose, leg.animalSpec || pose.spec || { cycle: 1, calf: false });
    // shoulder world xz from pose (ignore pitch for the planner — conservative)
    const attach = leg.def.attach;
    const w = localToWorld(pose, attach.x * leg.side, attach.z);
    const dx = target.x - w.x;
    const dz = target.z - w.z;
    const horiz = Math.hypot(dx, dz);
    const maxH = Math.max(0.05, leg.def.len * 0.62);
    if (horiz > maxH) {
      const s = maxH / horiz;
      target.x = w.x + dx * s;
      target.z = w.z + dz * s;
      target.y = terrainHeight(target.x, target.z) + HOOF;
    }
    return target;
  }

  function integrateAnimal(animal, samples) {
    const legs = animal.legs;
    const spec = animal.spec;
    legs.forEach(function (leg, i) {
      leg.sim = makeSim(leg);
      leg.phase = [0.0, 0.5, 0.58, 0.08][i];
      leg.animalSpec = spec;
    });
    const pose0 = predictPose(animal, 0);
    legs.forEach(function (leg) {
      const h = footHome(pose0, leg);
      leg.sim.plant.x = h.x; leg.sim.plant.y = h.y; leg.sim.plant.z = h.z;
      leg.sim.planted = true;
      leg.sim.stanceT = 3;
    });

    const dt = 1 / 60;
    const n = Math.round(LOOP / dt);
    const cache = new Array(n + 1);
    let prevT = 0;
    const stumbleFired = { bad: false, recover: false, catch: false };

    for (let k = 0; k <= n; k++) {
      const t = Math.min(LOOP, k * dt);
      const pose = predictPose(animal, t);
      const stepping = pose.walk > 0.4;
      let plantedCount = 0;
      legs.forEach(function (leg) { if (leg.sim.planted) plantedCount++; });

      legs.forEach(function (leg, li) {
        const sim = leg.sim;
        if (!sim.planted) {
          sim.swingT += dt / sim.swingDur;
          if (sim.swingT >= 1) {
            sim.swingT = 1;
            sim.planted = true;
            sim.plant.x = sim.to.x; sim.plant.y = sim.to.y; sim.plant.z = sim.to.z;
            sim.plant.y = terrainHeight(sim.plant.x, sim.plant.z) + HOOF;
            sim.stanceT = 0;
            sim.forced = false;
          }
        } else {
          sim.stanceT += dt;
          const phase = (t / spec.cycle + leg.phase) % 1;
          const inWindow = phase >= 0.62 && phase < 0.74;
          const home = footHome(pose, leg);
          const err = Math.hypot(home.x - sim.plant.x, home.z - sim.plant.z);
          const splayMove = leg.isFront && Math.abs((predictPose(animal, t).splay || 0) - (predictPose(animal, t - 0.25).splay || 0)) > 0.04;
          const gaitLift = stepping && inWindow && sim.stanceT > 0.16;
          const replant = err > 0.22 && sim.stanceT > 0.14 && (stepping || splayMove || pose.walk > 0.15);
          const settle = pose.walk < 0.2 && err > 0.06 && sim.stanceT > 0.2 && t > TL.turn0 - 0.05 || (t < 0.15 && false);
          if ((gaitLift || replant || settle) && plantedCount >= 3) {
            const landT = t + 0.34;
            const fut = predictPose(animal, landT);
            const target = reachableTarget(fut, leg, footHome(fut, leg));
            startSwing(animal, leg, t, 0.34, target, 1);
            plantedCount--;
          }
        }
      });

      // Calf stumble choreography: short plant, lunge, recovery step. Hoof locks while down.
      if (spec.calf) {
        const fl = legs[0];
        const fr = legs[1];
        if (!stumbleFired.bad && t >= 2.42) {
          stumbleFired.bad = true;
          const fut = predictPose(animal, t + 0.28);
          const target = footHome(fut, fl);
          // land short — behind the ideal plant, still on the ground
          const back = localToWorld(fut, 0, -0.26);
          target.x += (back.x - fut.x) * 0.85;
          target.z += (back.z - fut.z) * 0.85;
          target.y = terrainHeight(target.x, target.z) + HOOF;
          reachableTarget(fut, fl, target);
          if (fl.sim.planted) {
            startSwing(animal, fl, t, 0.28, target, 0.45);
          } else {
            fl.sim.to.x = target.x; fl.sim.to.y = target.y; fl.sim.to.z = target.z;
            fl.sim.liftMul = 0.45;
            fl.sim.swingDur = Math.max(0.12, (1 - fl.sim.swingT) * fl.sim.swingDur);
          }
        }
        if (!stumbleFired.recover && t >= 3.18) {
          stumbleFired.recover = true;
          const fut = predictPose(animal, t + 0.3);
          const target = footHome(fut, fl);
          const fwd = localToWorld(fut, fl.side * 0.06, 0.16);
          target.x = fwd.x; target.z = fwd.z;
          target.y = terrainHeight(target.x, target.z) + HOOF;
          reachableTarget(fut, fl, target);
          if (!fl.sim.planted) {
            fl.sim.to.x = target.x; fl.sim.to.y = target.y; fl.sim.to.z = target.z;
            fl.sim.liftMul = 1.25;
          } else {
            startSwing(animal, fl, t, 0.3, target, 1.25);
          }
        }
        if (!stumbleFired.catch && t >= 3.28) {
          stumbleFired.catch = true;
          if (fr.sim.planted) {
            const fut = predictPose(animal, t + 0.28);
            const target = footHome(fut, fr);
            target.x += 0.08;
            target.y = terrainHeight(target.x, target.z) + HOOF;
            reachableTarget(fut, fr, target);
            startSwing(animal, fr, t, 0.28, target, 1.15);
          }
        }
      }

      const frame = bodyFrame(pose, spec);
      const hooves = legs.map(function (leg) {
        const sim = leg.sim;
        if (sim.planted) {
          return { x: sim.plant.x, y: sim.plant.y, z: sim.plant.z, swing: 0, planted: 1 };
        }
        const u = clamp(sim.swingT, 0, 1);
        const s = u * u * (3 - 2 * u);
        const x = lerp(sim.from.x, sim.to.x, s);
        const z = lerp(sim.from.z, sim.to.z, s);
        let y = lerp(sim.from.y, sim.to.y, s);
        y += Math.sin(u * Math.PI) * spec.lift * sim.liftMul;
        const g = terrainHeight(x, z) + HOOF;
        if (y < g) y = g;
        return { x: x, y: y, z: z, swing: u, planted: 0 };
      });
      cache[k] = {
        x: frame.x, y: frame.y, z: frame.z,
        yaw: frame.yaw, pitch: frame.pitch, roll: frame.roll,
        hooves: hooves,
        drink: pose.drink, walk: pose.walk, splay: pose.splay
      };
      prevT = t;
    }
    animal.cache = cache;
    animal.cacheN = n;
    return cache;
  }

  // ---------------------------------------------------------------------------
  // IK
  // ---------------------------------------------------------------------------

  const _va = new THREE.Vector3();
  const _vb = new THREE.Vector3();
  const _vc = new THREE.Vector3();
  const _vd = new THREE.Vector3();
  const _qa = new THREE.Quaternion();
  const _qb = new THREE.Quaternion();
  const _m4 = new THREE.Matrix4();

  function sphereJoint(ax, ay, az, ra, bx, by, bz, rb, sx, sy, sz) {
    let abx = bx - ax, aby = by - ay, abz = bz - az;
    let d = Math.hypot(abx, aby, abz);
    const maxD = ra + rb - 1e-4;
    const minD = Math.abs(ra - rb) + 1e-4;
    if (d < 1e-6) d = 1e-6;
    if (d > maxD) {
      const s = maxD / d;
      return { x: ax + abx * s * (ra / (ra + rb)), y: ay + aby * s * (ra / (ra + rb)), z: az + abz * s * (ra / (ra + rb)), straight: true };
    }
    const dc = clamp(d, minD, maxD);
    abx /= d; aby /= d; abz /= d;
    const h = (ra * ra - rb * rb + dc * dc) / (2 * dc);
    const midX = ax + abx * h, midY = ay + aby * h, midZ = az + abz * h;
    const lat = Math.sqrt(Math.max(0, ra * ra - h * h));
    let px = sx, py = sy, pz = sz;
    const pLen = Math.hypot(px, py, pz) || 1;
    px /= pLen; py /= pLen; pz /= pLen;
    const dot = px * abx + py * aby + pz * abz;
    px -= abx * dot; py -= aby * dot; pz -= abz * dot;
    let pl = Math.hypot(px, py, pz);
    if (pl < 1e-5) {
      px = 0; py = 1; pz = 0;
      const d2 = px * abx + py * aby + pz * abz;
      px -= abx * d2; py -= aby * d2; pz -= abz * d2;
      pl = Math.hypot(px, py, pz) || 1;
    }
    px /= pl; py /= pl; pz /= pl;
    return { x: midX + px * lat, y: midY + py * lat, z: midZ + pz * lat, straight: false };
  }

  const _axisX = new THREE.Vector3();
  const _axisY = new THREE.Vector3();
  const _axisZ = new THREE.Vector3();
  const _poleV = new THREE.Vector3();
  const _alt = new THREE.Vector3();

  function setBoneDir(bone, dx, dy, dz, px, py, pz) {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-8) return;
    dx /= len; dy /= len; dz /= len;
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_qb);
    _axisY.set(-dx, -dy, -dz);
    _poleV.set(px, py, pz);
    if (_poleV.lengthSq() < 1e-8) _poleV.set(0, 0, 1);
    _poleV.normalize();
    _axisX.crossVectors(_poleV, _axisY);
    if (_axisX.lengthSq() < 1e-8) {
      _alt.set(Math.abs(_axisY.y) > 0.85 ? 1 : 0, Math.abs(_axisY.y) > 0.85 ? 0 : 1, 0);
      _axisX.crossVectors(_alt, _axisY);
    }
    _axisX.normalize();
    _axisZ.crossVectors(_axisX, _axisY).normalize();
    _m4.makeBasis(_axisX, _axisY, _axisZ);
    _qa.setFromRotationMatrix(_m4);
    _qb.invert();
    bone.quaternion.copy(_qb.multiply(_qa));
    bone.scale.set(1, 1, 1);
    bone.updateMatrixWorld(true);
  }

  function solveLeg(animal, leg, hoof, swing, yaw) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    leg.pivot.updateWorldMatrix(true, false);
    const shoulder = new THREE.Vector3();
    leg.pivot.getWorldPosition(shoulder);
    const N = terrainNormal(hoof.x, hoof.z);
    const flex = 0.22 + swing * 0.45;
    const pdx = -N.x + fx * flex;
    const pdy = -N.y;
    const pdz = -N.z + fz * flex;
    const plen = Math.hypot(pdx, pdy, pdz) || 1;
    const pastern = leg.lengths[3];
    const fetlock = {
      x: hoof.x - (pdx / plen) * pastern,
      y: hoof.y - (pdy / plen) * pastern,
      z: hoof.z - (pdz / plen) * pastern
    };
    const fg = terrainHeight(fetlock.x, fetlock.z) + 0.03;
    if (fetlock.y < fg && swing < 0.05) fetlock.y = fg;

    const side = leg.isFront ? 1 : -1;
    const pole = { x: fx * side + rx * leg.side * 0.18, y: 0.05, z: fz * side + rz * leg.side * 0.18 };
    const upper = leg.lengths[0] + leg.lengths[1];
    const cannon = leg.lengths[2];
    const joint = sphereJoint(
      shoulder.x, shoulder.y, shoulder.z, upper * 0.985,
      fetlock.x, fetlock.y, fetlock.z, cannon,
      pole.x, pole.y, pole.z
    );
    const midPole = leg.isFront
      ? { x: -fx, y: 0.1, z: -fz }
      : { x: fx, y: 0.1, z: fz };
    const mid = sphereJoint(
      shoulder.x, shoulder.y, shoulder.z, leg.lengths[0],
      joint.x, joint.y, joint.z, leg.lengths[1],
      midPole.x, midPole.y, midPole.z
    );

    const pts = [
      { x: shoulder.x, y: shoulder.y, z: shoulder.z },
      mid,
      joint,
      fetlock,
      { x: hoof.x, y: hoof.y, z: hoof.z }
    ];
    const poles = [midPole, midPole, pole, { x: fx, y: 0.2, z: fz }];
    for (let i = 0; i < 4; i++) {
      const dx = pts[i + 1].x - pts[i].x;
      const dy = pts[i + 1].y - pts[i].y;
      const dz = pts[i + 1].z - pts[i].z;
      setBoneDir(leg.bones[i], dx, dy, dz, poles[i].x, poles[i].y, poles[i].z);
    }
  }

  // ---------------------------------------------------------------------------
  // Sample cache
  // ---------------------------------------------------------------------------

  function sampleCache(animal, t) {
    const n = animal.cacheN;
    const f = (wrap(t, LOOP) / LOOP) * n;
    const i0 = Math.floor(f) % (n + 1);
    const i1 = Math.min(n, i0 + 1);
    const u = f - Math.floor(f);
    const a = animal.cache[i0];
    const b = animal.cache[i1];
    function lh(i) {
      const A = a.hooves[i], B = b.hooves[i];
      if (A.planted && B.planted && Math.hypot(A.x - B.x, A.z - B.z) < 0.04) {
        return { x: A.x, y: A.y, z: A.z, swing: 0 };
      }
      return {
        x: lerp(A.x, B.x, u),
        y: lerp(A.y, B.y, u),
        z: lerp(A.z, B.z, u),
        swing: lerp(A.swing, B.swing, u)
      };
    }
    return {
      x: lerp(a.x, b.x, u),
      y: lerp(a.y, b.y, u),
      z: lerp(a.z, b.z, u),
      yaw: lerpAngle(a.yaw, b.yaw, u),
      pitch: lerp(a.pitch, b.pitch, u),
      roll: lerp(a.roll, b.roll, u),
      drink: lerp(a.drink, b.drink, u),
      walk: lerp(a.walk, b.walk, u),
      hooves: [0, 1, 2, 3].map(lh)
    };
  }

  // ---------------------------------------------------------------------------
  // Neck
  // ---------------------------------------------------------------------------

  const neckProfile = [0.7, 1.05, 1.25, 1.15, 0.8, 0.4, 0.12];

  function applyNeck(animal, drink, walk, t, stumble) {
    const bones = animal.neckBones;
    const spec = animal.spec;
    const sway = Math.sin(t * TAU / spec.cycle) * 0.03 * walk;
    const bob = Math.sin(t * TAU / spec.cycle * 2) * 0.02 * walk;
    animal.neckAnchor.rotation.x = spec.neckLean + drink * (spec.calf ? 0 : 2.15) + bob * 0.2;
    for (let i = 0; i < bones.length; i++) {
      const bend = drink * neckProfile[i] * (spec.calf ? 0 : 0.28);
      const st = spec.calf ? stumble * (0.35 + neckProfile[i] * 0.4) : 0;
      bones[i].rotation.set(bend + bob * (i === 0 ? 1 : 0.2) + st, 0, sway * (1 - i / bones.length));
      bones[i].scale.set(1, 1, 1);
    }
    animal.head.rotation.x = spec.headRest + drink * 1.55 + (spec.calf ? stumble * 0.45 : 0);
    animal.head.rotation.y = sway * 0.4;
    animal.head.rotation.z = -sway * 0.25;
    animal.jaw.rotation.x = drink * 0.22;
    const extend = drink > 0.55 ? (drink - 0.55) / 0.45 : 0;
    animal.tongue.visible = !spec.calf && drink > 0.62;
    animal.tongue.scale.set(1, 1, 1);
    animal.tongue.visible = drink > 0.75 && !spec.calf;
  }

  function refineDrink(animal, drink) {
    if (animal.spec.calf || drink < 0.35) return;
    const target = new THREE.Vector3();
    animal.neckAnchor.getWorldPosition(target);
    const yaw = animal.root.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let found = null;
    for (let d = 0.3; d <= 2.4; d += 0.18) {
      const x = target.x + fx * d;
      const z = target.z + fz * d;
      if (Math.hypot(x, z) < WATER_R - 0.08) {
        found = new THREE.Vector3(x, WATER_Y + 0.012, z);
        break;
      }
    }
    if (!found) {
      const ang = Math.atan2(target.x, target.z);
      found = new THREE.Vector3(Math.sin(ang) * (WATER_R - 0.2), WATER_Y + 0.012, Math.cos(ang) * (WATER_R - 0.2));
    }
    // blend target so partial drink doesn't snap
    const mouthNow = new THREE.Vector3();
    animal.mouth.getWorldPosition(mouthNow);
    const goal = mouthNow.clone().lerp(found, clamp((drink - 0.35) / 0.65, 0, 1));
    goal.y = lerp(mouthNow.y, found.y, clamp((drink - 0.35) / 0.65, 0, 1));

    for (let iter = 0; iter < 5; iter++) {
      const chain = animal.neckBones.concat([animal.head]);
      for (let i = chain.length - 1; i >= 0; i--) {
        const bone = chain[i];
        bone.updateWorldMatrix(true, true);
        animal.mouth.updateWorldMatrix(true, false);
        const bp = new THREE.Vector3();
        bone.getWorldPosition(bp);
        const mp = new THREE.Vector3();
        animal.mouth.getWorldPosition(mp);
        const toM = mp.sub(bp);
        const toT = goal.clone().sub(bp);
        if (toM.lengthSq() < 1e-6 || toT.lengthSq() < 1e-6) continue;
        toM.normalize();
        toT.normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(toM, toT);
        const ang = 2 * Math.acos(clamp(q.w, -1, 1));
        const maxStep = i === chain.length - 1 ? 0.08 : 0.12;
        let applied = q;
        if (ang > maxStep) {
          applied = new THREE.Quaternion().slerp(q, maxStep / Math.max(ang, 1e-5));
        }
        bone.parent.getWorldQuaternion(_qb);
        bone.getWorldQuaternion(_qa);
        _qa.premultiply(applied);
        _qb.invert();
        bone.quaternion.copy(_qb.multiply(_qa));
        bone.quaternion.normalize();
        bone.scale.set(1, 1, 1);
        // anatomical clamps in local euler
        bone.rotation.x = clamp(bone.rotation.x, animal.spec.headRest - 0.2, 1.35);
        bone.rotation.y = clamp(bone.rotation.y, -0.35, 0.35);
        bone.rotation.z = clamp(bone.rotation.z, -0.3, 0.3);
        bone.updateMatrixWorld(false);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Particles: ripples + drips
  // ---------------------------------------------------------------------------

  const rippleSlots = [0, 1, 2, 3, 4, 5].map(function () { return { x: 0, z: 0, t0: -20, amp: 0 }; });
  let rippleCursor = 0;
  const rings = [];
  for (let i = 0; i < 10; i++) {
    const geo = new THREE.RingGeometry(0.07, 0.1, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe7fff8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    m.renderOrder = 3;
    scene.add(m);
    rings.push({ mesh: m, t0: -10, amp: 0 });
  }
  let ringCursor = 0;

  const DRIP_N = 18;
  const dripGeo = new THREE.SphereGeometry(0.016, 7, 6);
  const dripMat = new THREE.MeshPhongMaterial({
    color: 0xd7f4ff,
    transparent: true,
    opacity: 0.82,
    shininess: 90,
    specular: 0xffffff
  });
  const dripMesh = new THREE.InstancedMesh(dripGeo, dripMat, DRIP_N);
  dripMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dripMesh.count = 0;
  dripMesh.renderOrder = 4;
  dripMesh.frustumCulled = false;
  scene.add(dripMesh);
  const drips = [];
  for (let i = 0; i < DRIP_N; i++) drips.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, s: 0.016 });
  const dripDummy = new THREE.Object3D();

  const dusts = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xcbb48a, transparent: true, opacity: 0, depthWrite: false })
    );
    m.visible = false;
    scene.add(m);
    dusts.push({ mesh: m, alive: false });
  }

  function spawnRipple(x, z, amp, now) {
    const slot = rippleSlots[rippleCursor % rippleSlots.length];
    rippleCursor++;
    slot.x = x; slot.z = z; slot.t0 = now; slot.amp = amp;
    const ring = rings[ringCursor % rings.length];
    ringCursor++;
    ring.t0 = now;
    ring.amp = amp;
    ring.mesh.visible = true;
    ring.mesh.position.set(x, WATER_SURFACE + 0.02, z);
  }

  function spawnDrip(x, y, z) {
    for (let i = 0; i < drips.length; i++) {
      if (!drips[i].alive) {
        const d = drips[i];
        d.alive = true;
        d.x = x + (Math.random() - 0.5) * 0.03;
        d.y = y;
        d.z = z + (Math.random() - 0.5) * 0.03;
        d.vx = (Math.random() - 0.5) * 0.25;
        d.vy = -0.15 - Math.random() * 0.35;
        d.vz = (Math.random() - 0.5) * 0.25;
        d.life = 0;
        d.s = 0.012 + Math.random() * 0.012;
        return;
      }
    }
  }

  function spawnDust(x, y, z, now) {
    for (let i = 0; i < 5; i++) {
      const d = dusts[i];
      d.alive = true;
      d.t0 = now;
      d.mesh.visible = true;
      d.mesh.position.set(x + (Math.random() - 0.5) * 0.12, y + 0.05, z + (Math.random() - 0.5) * 0.12);
      d.vx = (Math.random() - 0.5) * 0.4;
      d.vz = (Math.random() - 0.5) * 0.4;
      d.mesh.material.opacity = 0.45;
      d.mesh.scale.setScalar(0.4);
    }
  }

  let contactAcc = 0;
  let dripAcc = 0;
  let dusted = false;
  let mouthTouching = false;

  function resetFX() {
    rippleSlots.forEach(function (s) { s.t0 = -20; s.amp = 0; });
    rings.forEach(function (r) { r.mesh.visible = false; r.t0 = -10; });
    drips.forEach(function (d) { d.alive = false; });
    dusts.forEach(function (d) { d.alive = false; d.mesh.visible = false; });
    contactAcc = 0;
    dripAcc = 0;
    dusted = false;
    mouthTouching = false;
  }

  function pushRippleUniforms(now) {
    const arr = [water.uniforms.uR0, water.uniforms.uR1, water.uniforms.uR2, water.uniforms.uR3, water.uniforms.uR4, water.uniforms.uR5];
    for (let i = 0; i < 6; i++) {
      const s = rippleSlots[i];
      arr[i].value.set(s.x, s.z, s.t0, s.amp);
    }
    water.uniforms.uTime.value = now;
  }

  function updateFX(dt, now, t, mouthPos, drink) {
    const over = Math.hypot(mouthPos.x, mouthPos.z) < WATER_R - 0.05;
    const overPool = Math.hypot(mouthPos.x, mouthPos.z) < WATER_R - 0.15;
    const touching = drink > 0.72 && overPool && mouthPos.y < WATER_SURFACE + 0.12 && mouthPos.y > WATER_SURFACE - 0.2;
    if (touching) {
      contactAcc += dt;
      const rate = mouthTouching ? 0.26 : 0.02;
      if (contactAcc >= rate) {
        contactAcc = 0;
        spawnRipple(mouthPos.x, mouthPos.z, mouthTouching ? 0.7 : 1.15, now);
      }
    } else {
      contactAcc = 0;
    }
    mouthTouching = touching;

    if (t > TL.drink1 + 0.05 && t < TL.raise1 + 0.55 && !mother.spec.calf) {
      const liftU = smoothstep(TL.drink1, TL.drink1 + 0.35, t) * (1 - smoothstep(TL.raise1 + 0.15, TL.raise1 + 0.55, t));
      dripAcc += dt * (5 + 14 * liftU);
      while (dripAcc >= 1) {
        dripAcc -= 1;
        spawnDrip(mouthPos.x, mouthPos.y - 0.02, mouthPos.z);
      }
    }

    if (!dusted && t > 2.85 && t < 3.05) {
      dusted = true;
      const h = calf.legs[0].sim ? calf.legs[0].sim.plant : { x: calf.root.position.x, y: 0, z: calf.root.position.z };
      spawnDust(h.x, terrainHeight(h.x, h.z), h.z, now);
    }
    if (t < 1) dusted = false;

    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      if (!d.alive) continue;
      d.life += dt;
      d.vy -= 9.2 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const ground = terrainHeight(d.x, d.z);
      const overW = Math.hypot(d.x, d.z) < WATER_R && ground < WATER_Y;
      if (overW && d.y <= WATER_SURFACE) {
        spawnRipple(d.x, d.z, 0.45 + d.s * 8, now);
        d.alive = false;
      } else if (d.y <= ground + 0.01 || d.life > 2.2) {
        d.alive = false;
      }
    }

    let alive = 0;
    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      if (!d.alive) continue;
      const stretch = clamp(1 + (-d.vy) * 0.05, 1, 2.4);
      dripDummy.position.set(d.x, d.y, d.z);
      dripDummy.scale.set(d.s / 0.016, (d.s / 0.016) * stretch, d.s / 0.016);
      dripDummy.rotation.set(0, 0, 0);
      dripDummy.updateMatrix();
      dripMesh.setMatrixAt(alive, dripDummy.matrix);
      alive++;
    }
    dripMesh.count = alive;
    if (alive) dripMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const age = now - r.t0;
      if (age < 0 || age > 2.6) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const u = age / 2.6;
      const sc = 0.4 + u * (3.2 + r.amp * 2.4);
      r.mesh.scale.set(sc, sc, sc);
      r.mesh.material.opacity = (1 - u) * (1 - u) * 0.55 * r.amp;
      r.mesh.position.y = WATER_SURFACE + 0.02 + u * 0.01;
    }

    for (let i = 0; i < dusts.length; i++) {
      const d = dusts[i];
      if (!d.alive) continue;
      const age = now - d.t0;
      if (age > 0.8) {
        d.alive = false;
        d.mesh.visible = false;
        continue;
      }
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.position.y += dt * 0.35;
      d.mesh.scale.setScalar(0.4 + age * 1.6);
      d.mesh.material.opacity = (1 - age / 0.8) * 0.4;
    }
  }

  // ---------------------------------------------------------------------------
  // Reflection
  // ---------------------------------------------------------------------------

  const reflTarget = new THREE.WebGLRenderTarget(640, 360);
  reflTarget.texture.encoding = THREE.LinearEncoding;
  const reflCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.12, 320);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y);
  water.uniforms.uReflect.value = reflTarget.texture;

  function renderReflection() {
    const wy = WATER_Y;
    reflCam.fov = camera.fov;
    reflCam.aspect = camera.aspect;
    reflCam.near = camera.near;
    reflCam.far = camera.far;
    reflCam.position.copy(camera.position);
    reflCam.position.y = wy - (camera.position.y - wy);
    const tgt = orbit.target.clone();
    tgt.y = wy - (orbit.target.y - wy);
    reflCam.up.set(0, -1, 0);
    reflCam.lookAt(tgt);
    reflCam.updateProjectionMatrix();
    water.mesh.visible = false;
    if (water.disc) water.disc.visible = false;
    const prev = renderer.clippingPlanes;
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(reflTarget);
    renderer.clear();
    const gl = renderer.getContext();
    const oldFront = gl.getParameter(gl.FRONT_FACE);
    gl.frontFace(gl.CW);
    renderer.render(scene, reflCam);
    gl.frontFace(oldFront);
    renderer.setRenderTarget(null);
    renderer.clippingPlanes = prev;
    water.mesh.visible = true;
    if (water.disc) water.disc.visible = true;
    water.uniforms.uUseReflect.value = 1;
    water.uniforms.uResolution.value.set(reflTarget.width, reflTarget.height);
  }

  // ---------------------------------------------------------------------------
  // Apply pose
  // ---------------------------------------------------------------------------

  const mouthWorld = new THREE.Vector3();

  function applyAnimal(animal, t) {
    const s = sampleCache(animal, t);
    animal.root.position.set(s.x, s.y, s.z);
    animal.root.rotation.order = "YXZ";
    animal.root.rotation.set(s.pitch, s.yaw, s.roll);
    animal.root.updateMatrixWorld(true);

    const poseT = animal.spec.calf ? calfPose(t) : motherPose(t);
    const st = animal.spec.calf ? stumbleEnv(t) : 0;
    applyNeck(animal, s.drink, s.walk, t, st);
    animal.root.updateMatrixWorld(true);
    if (!animal.spec.calf && false) {
      refineDrink(animal, s.drink);
      if (s.drink > 0.8) {
        animal.root.updateMatrixWorld(true);
        const mp = new THREE.Vector3();
        animal.mouth.getWorldPosition(mp);
        if (mp.y > WATER_Y + 0.015) {
          animal.head.rotation.x += clamp((mp.y - WATER_Y) * 1.1, 0, 0.55);
        }
      }
    }
    animal.root.updateMatrixWorld(true);

    for (let i = 0; i < 4; i++) {
      solveLeg(animal, animal.legs[i], s.hooves[i], s.hooves[i].swing, s.yaw);
    }

    // tail
    const tb = animal.tailBones;
    for (let i = 0; i < tb.length; i++) {
      const k = (i + 1) / tb.length;
      const wag = Math.sin(TAU * (6 * t / LOOP) + i * 0.7) * (0.1 + 0.22 * s.walk) * k;
      const swish = Math.sin(TAU * (3 * t / LOOP) + i) * 0.06 * k;
      tb[i].rotation.set(0.28 + swish + k * 0.12, 0, wag);
    }

    // ears
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const phase = animal.spec.calf ? 1.3 : 0.2;
      const twitch = Math.pow(Math.max(0, Math.sin(TAU * (4 * t / LOOP) + phase + i)), 16);
      const baseZ = side * (animal.spec.calf ? -0.7 : -0.55);
      animal.ears[i].rotation.z = baseZ + side * twitch * 0.45;
      animal.ears[i].rotation.x = Math.sin(TAU * (2 * t / LOOP) + i + phase) * 0.08;
    }

    // blink
    const blink = Math.pow(Math.max(0, Math.sin(TAU * (6 * t / LOOP) + (animal.spec.calf ? 1.7 : 0.4))), 40);
    for (let i = 0; i < animal.lids.length; i++) {
      animal.lids[i].scale.y = 0.08 + blink * 1.7;
    }

    // calf glances toward mother while she drinks
    if (animal.spec.calf) {
      const glance = smoothstep(TL.splay1, TL.lower1, t) * (1 - smoothstep(TL.raise1, TL.splay0, t));
      animal.head.rotation.y += glance * 0.35;
    }

    return s;
  }

  // ---------------------------------------------------------------------------
  // Camera orbit
  // ---------------------------------------------------------------------------

  let dragging = false;
  let lastX = 0, lastY = 0;
  const el = renderer.domElement;

  function applyCamera() {
    const phi = clamp(orbit.phi, 0.18, 1.45);
    orbit.phi = phi;
    orbit.radius = clamp(orbit.radius, 4.5, 32);
    const sp = Math.sin(phi);
    camera.position.set(
      orbit.target.x + orbit.radius * sp * Math.sin(orbit.theta),
      orbit.target.y + orbit.radius * Math.cos(phi),
      orbit.target.z + orbit.radius * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);
  }

  el.addEventListener("pointerdown", function (e) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    orbit.theta -= dx * 0.005;
    orbit.phi -= dy * 0.004;
    applyCamera();
  });
  function endDrag() { dragging = false; }
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
  el.addEventListener("wheel", function (e) {
    e.preventDefault();
    orbit.radius *= Math.exp(e.deltaY * 0.0011);
    applyCamera();
  }, { passive: false });
  el.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  window.addEventListener("resize", function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    reflTarget.setSize(Math.floor(window.innerWidth * pr * 0.5), Math.floor(window.innerHeight * pr * 0.5));
  });

  // ---------------------------------------------------------------------------
  // Precompute + loop
  // ---------------------------------------------------------------------------

  integrateAnimal(mother, 0);
  integrateAnimal(calf, 0);

  // loop-closure check (console only, no on-screen text)
  (function () {
    const a = mother.cache[0];
    const b = mother.cache[mother.cacheN];
    const c0 = calf.cache[0];
    const c1 = calf.cache[calf.cacheN];
    let hoofErr = 0;
    for (let i = 0; i < 4; i++) {
      hoofErr = Math.max(hoofErr, Math.hypot(a.hooves[i].x - b.hooves[i].x, a.hooves[i].z - b.hooves[i].z));
      hoofErr = Math.max(hoofErr, Math.hypot(c0.hooves[i].x - c1.hooves[i].x, c0.hooves[i].z - c1.hooves[i].z));
    }
    const bodyErr = Math.hypot(a.x - b.x, a.z - b.z) + Math.hypot(c0.x - c1.x, c0.z - c1.z);
    if (hoofErr > 0.05 || bodyErr > 0.05) {
      console.warn("loop closure", hoofErr.toFixed(3), bodyErr.toFixed(3));
    }
  })();

  applyCamera();

  let elapsed = 0;
  const q = new URLSearchParams(location.search);
  if (q.has("t")) elapsed = parseFloat(q.get("t")) || 0;
  let lastWrap = 0;
  const clock = new THREE.Clock();

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    const t = wrap(elapsed, LOOP);
    if (t < lastWrap - 0.2) resetFX();
    lastWrap = t;

    const ms = applyAnimal(mother, t);
    applyAnimal(calf, t);
    mother.root.updateMatrixWorld(true);
    mother.mouth.getWorldPosition(mouthWorld);

    updateFX(dt, elapsed, t, mouthWorld, ms.drink);
    pushRippleUniforms(elapsed);

    applyCamera();
    renderReflection();
    renderer.render(scene, camera);
  }

  // hidden debug hook for stills — no on-screen UI
  window.__big = function () {
    const out = [];
    mother.root.updateMatrixWorld(true);
    mother.root.traverse(function (o) {
      if (!o.isMesh || !o.visible) return;
      const b = new THREE.Box3().setFromObject(o);
      const s = b.getSize(new THREE.Vector3());
      if (s.x + s.y + s.z > 1.2) {
        const ws = new THREE.Vector3();
        o.getWorldScale(ws);
        o.geometry.computeBoundingBox();
        const ls = o.geometry.boundingBox.getSize(new THREE.Vector3());
        out.push({ n: o.name || o.geometry.type, w: [+s.x.toFixed(2), +s.y.toFixed(2)], loc: [+ls.x.toFixed(2), +ls.y.toFixed(2), +ls.z.toFixed(2)] });
      }
    });
    return out;
  };
  window.__cam = function (theta, phi, radius, ty) {
    orbit.theta = theta;
    orbit.phi = phi;
    orbit.radius = radius;
    if (ty != null) orbit.target.y = ty;
    applyCamera();
    renderer.render(scene, camera);
  };
  window.__probe = function () {
    function box(obj) {
      const b = new THREE.Box3().setFromObject(obj);
      const s = b.getSize(new THREE.Vector3());
      return { min: [+b.min.x.toFixed(2), +b.min.y.toFixed(2), +b.min.z.toFixed(2)], size: [+s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2)] };
    }
    const legs = mother.legs.map(function (leg, i) {
      const p = new THREE.Vector3();
      leg.effector.getWorldPosition(p);
      const sh = new THREE.Vector3();
      leg.pivot.getWorldPosition(sh);
      return { i: i, hoof: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], shoulder: [+sh.x.toFixed(2), +sh.y.toFixed(2), +sh.z.toFixed(2)], scale: leg.bones[0].scale.toArray() };
    });
    return {
      mpos: mother.root.position.toArray().map(function (v) { return +v.toFixed(2); }),
      mrot: [mother.root.rotation.x, mother.root.rotation.y, mother.root.rotation.z].map(function (v) { return +v.toFixed(2); }),
      cpos: calf.root.position.toArray().map(function (v) { return +v.toFixed(2); }),
      legs: legs,
      neckScale: mother.neckBones[0].scale.toArray(),
      headScale: mother.head.scale.toArray(),
      mouth: (function () { const p = new THREE.Vector3(); mother.mouth.getWorldPosition(p); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; })()
    };
  };

  window.__renderAt = function (time) {
    resetFX();
    const start = Math.max(0, time - 2.4);
    for (let tt = start; tt < time; tt += 1 / 60) {
      const ts = wrap(tt, LOOP);
      const s = applyAnimal(mother, ts);
      mother.root.updateMatrixWorld(true);
      mother.mouth.getWorldPosition(mouthWorld);
      updateFX(1 / 60, tt, ts, mouthWorld, s.drink);
    }
    elapsed = time;
    const s = applyAnimal(mother, wrap(time, LOOP));
    applyAnimal(calf, wrap(time, LOOP));
    mother.root.updateMatrixWorld(true);
    mother.mouth.getWorldPosition(mouthWorld);
    updateFX(1 / 120, time, wrap(time, LOOP), mouthWorld, s.drink);
    pushRippleUniforms(time);
    applyCamera();
    renderReflection();
    renderer.render(scene, camera);
  };

  frame();
})();
