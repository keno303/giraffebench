(function () {
  'use strict';

  var PI = Math.PI, TAU = PI * 2;
  var WATER = { x: 0, z: 0, level: -0.10, radius: 3.6 };
  var T = 20.0;
  var clamp = function (x, a, b) { return x < a ? a : (x > b ? b : x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smoothstep = function (e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  var wrap = function (x, m) { return ((x % m) + m) % m; };
  var cssColor = function (a) { return 'rgb(' + a[0] + ',' + a[1] + ',' + a[2] + ')'; };
  var lerpAngle = function (a, b, t) {
    var d = ((b - a + PI) % TAU + TAU) % TAU - PI;
    return a + d * t;
  };
  function mulberry32(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var x = s, x2 = x;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function terrainHeight(x, z) {
    var h = 0.16 * Math.sin(x * 0.31 + 0.7) * Math.cos(z * 0.27 - 0.4)
      + 0.11 * Math.sin(x * 0.13 - 1.1) * Math.cos(z * 0.19 + 0.9)
      + 0.05 * Math.sin(x * 0.73 + 2.2) * Math.cos(z * 0.61 + 0.3);
    var dx = x - WATER.x, dz = z - WATER.z;
    var d2 = dx * dx + dz * dz;
    h -= 0.58 * Math.exp(-d2 / (2 * 3.05 * 3.05));
    return h;
  }

  // ---------- renderer / scene ----------
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fc3d1);
  scene.fog = new THREE.Fog(0xa9c4cf, 38, 150);

  var camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);

  function buildSkyEnvironment() {
    try {
      var envScene = new THREE.Scene();
      var geo = new THREE.SphereGeometry(60, 32, 16);
      var mat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: {
          topColor: { value: new THREE.Color(0x4f86b8) },
          bottomColor: { value: new THREE.Color(0xe4ece8) },
          offset: { value: 10.0 },
          exponent: { value: 0.65 }
        },
        vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; uniform float offset; uniform float exponent; varying vec3 vWorld; void main(){ float h = normalize(vWorld + vec3(0.0,offset,0.0)).y; gl_FragColor = vec4(mix(bottomColor, topColor, pow(max(h,0.0),exponent)),1.0); }'
      });
      envScene.add(new THREE.Mesh(geo, mat));
      var pmrem = new THREE.PMREMGenerator(renderer);
      var rt = pmrem.fromScene(envScene, 0.02);
      scene.environment = rt.texture;
      pmrem.dispose();
      return rt;
    } catch (err) {
      return null;
    }
  }
  buildSkyEnvironment();

  // ---------- sky dome ----------
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4f86b8) },
      bottomColor: { value: new THREE.Color(0xdfeaec) },
      offset: { value: 14.0 },
      exponent: { value: 0.72 }
    },
    vertexShader: 'varying vec3 vWorld; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; uniform float offset; uniform float exponent; varying vec3 vWorld; void main(){ float h = normalize(vWorld + vec3(0.0,offset,0.0)).y; gl_FragColor = vec4(mix(bottomColor, topColor, pow(max(h,0.0),exponent)),1.0); }'
  });
  var sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), skyMat);
  scene.add(sky);

  // ---------- lights ----------
  var hemi = new THREE.HemisphereLight(0xcfe4ee, 0x5b4a32, 0.62);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff1d4, 1.18);
  sun.position.set(18, 28, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 100;
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x334455, 0.18));

  // ---------- textures ----------
  function makeGiraffeTexture(kind) {
    var W = 2048, H = 1024;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var rnd = mulberry32(kind === 'calf' ? 22117 : 88131);
    var baseA = kind === 'calf' ? [205, 158, 104] : [202, 158, 103];
    var baseB = kind === 'calf' ? [188, 139, 88] : [186, 140, 92];
    var belly = kind === 'calf' ? [238, 220, 190] : [232, 214, 184];
    function rgb(a) { return 'rgb(' + a[0] + ',' + a[1] + ',' + a[2] + ')'; }
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.00, rgb(baseA));
    grad.addColorStop(0.28, rgb(baseA));
    grad.addColorStop(0.42, rgb(belly));
    grad.addColorStop(0.58, rgb(belly));
    grad.addColorStop(0.72, rgb(baseB));
    grad.addColorStop(1.00, rgb(baseB));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // fine speckle noise
    for (var i = 0; i < 5200; i++) {
      var x = rnd() * W, y = rnd() * H, a = 0.02 + rnd() * 0.05;
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(70,42,22,' + a + ')' : 'rgba(255,240,210,' + a + ')';
      ctx.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    var patchCount = kind === 'calf' ? 52 : 28;
    var darkPalettes = kind === 'calf'
      ? [[92, 52, 26], [116, 64, 30], [76, 40, 18], [128, 74, 34]]
      : [[96, 56, 28], [118, 70, 34], [82, 44, 22], [132, 82, 42]];
    function drawBlob(cx, cy, sx, sy, rot) {
      var n = 8 + Math.floor(rnd() * 7);
      ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var ang = k / n * TAU;
        var rx = sx * (0.62 + rnd() * 0.52);
        var ry = sy * (0.62 + rnd() * 0.52);
        var px = cx + Math.cos(ang + rot) * rx;
        var py = cy + Math.sin(ang + rot) * ry;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      var col = darkPalettes[Math.floor(rnd() * darkPalettes.length)];
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.93)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(226,196,148,0.25)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    function drawAt(x, y, sx, sy, rot) {
      drawBlob(x, y, sx, sy, rot);
      drawBlob(x + W, y, sx, sy, rot);
      drawBlob(x - W, y, sx, sy, rot);
      drawBlob(x, y + H, sx, sy, rot);
      drawBlob(x, y - H, sx, sy, rot);
      drawBlob(x + W, y + H, sx, sy, rot);
      drawBlob(x + W, y - H, sx, sy, rot);
      drawBlob(x - W, y + H, sx, sy, rot);
      drawBlob(x - W, y - H, sx, sy, rot);
    }
    for (var p = 0; p < patchCount; p++) {
      var px = rnd() * W;
      var py = rnd() * H;
      if (py > H * 0.44 && py < H * 0.56) continue;
      var psx = (kind === 'calf' ? 30 : 46) * (0.65 + rnd() * 0.75);
      var psy = (kind === 'calf' ? 26 : 38) * (0.65 + rnd() * 0.8);
      drawAt(px, py, psx, psy, rnd() * TAU);
    }
    // belly streaks
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = belly[0] + ',' + belly[1] + ',' + belly[2];
    for (var s = 0; s < 34; s++) {
      var sx2 = rnd() * W, sy2 = rnd() * H;
      if (sy2 > H * 0.40 && sy2 < H * 0.60) {
        ctx.beginPath(); ctx.moveTo(sx2, sy2); ctx.quadraticCurveTo(sx2 + 30, sy2 + 10, sx2 + 70, sy2 + 2); ctx.stroke();
      }
    }
    ctx.restore();
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function makeNeckTexture(kind) {
    var W = 1024, H = 1024;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var rnd = mulberry32(kind === 'calf' ? 33123 : 99211);
    var base = kind === 'calf' ? [201, 148, 96] : [198, 152, 102];
    ctx.fillStyle = cssColor(base);
    ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 2800; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(80,46,24,' + (0.03 + rnd() * 0.06) + ')' : 'rgba(255,235,200,' + (0.03 + rnd() * 0.05) + ')';
      ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    var cols = [[92, 54, 27], [116, 68, 33], [80, 42, 20]];
    function blob(cx, cy, rx, ry) {
      var n = 9;
      ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var a = k / n * TAU, j = k / n * TAU + rnd() * 0.5;
        var px = cx + Math.cos(j) * rx * (0.65 + rnd() * 0.5);
        var py = cy + Math.sin(j) * ry * (0.65 + rnd() * 0.5);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      var col = cols[Math.floor(rnd() * cols.length)];
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.9)';
      ctx.fill();
    }
    for (var p = 0; p < 26; p++) {
      var x = rnd() * W, y = rnd() * H;
      var rx = 24 + rnd() * 42, ry = 30 + rnd() * 52;
      blob(x, y, rx, ry);
      blob(x + W, y, rx, ry);
      blob(x - W, y, rx, ry);
      blob(x, y + H, rx, ry);
      blob(x, y - H, rx, ry);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function makeHeadTexture(kind) {
    var W = 512, H = 512;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var rnd = mulberry32(kind === 'calf' ? 7172 : 1171);
    var base = kind === 'calf' ? [198, 140, 86] : [198, 152, 102];
    ctx.fillStyle = cssColor(base); ctx.fillRect(0, 0, W, H);
    var cols = [[90, 52, 26], [112, 66, 32], [78, 40, 19]];
    for (var p = 0; p < 18; p++) {
      var x = rnd() * W, y = rnd() * H;
      var rx = 18 + rnd() * 32, ry = 20 + rnd() * 38;
      var n = 8; ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var a = k / n * TAU, j = k / n * TAU + rnd() * 0.6;
        var px = x + Math.cos(j) * rx * (0.6 + rnd() * 0.5);
        var py = y + Math.sin(j) * ry * (0.6 + rnd() * 0.5);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      var col = cols[Math.floor(rnd() * cols.length)];
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.9)';
      ctx.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function makeLegTexture(kind) {
    var W = 512, H = 1024;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var rnd = mulberry32(kind === 'calf' ? 5119 : 11331);
    var base = kind === 'calf' ? [194, 140, 90] : [192, 146, 96];
    ctx.fillStyle = cssColor(base); ctx.fillRect(0, 0, W, H);
    for (var i = 0; i < 2200; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(80,46,24,' + (0.02 + rnd() * 0.05) + ')' : 'rgba(255,235,200,' + (0.02 + rnd() * 0.04) + ')';
      ctx.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    var cols = [[88, 50, 24], [112, 64, 30], [76, 40, 18]];
    for (var p = 0; p < 14; p++) {
      var x = rnd() * W, y = rnd() * H;
      var rx = 16 + rnd() * 30, ry = 50 + rnd() * 100;
      var n = 8; ctx.beginPath();
      for (var k = 0; k < n; k++) {
        var a = k / n * TAU, j = k / n * TAU + rnd() * 0.4;
        var px = x + Math.cos(j) * rx * (0.7 + rnd() * 0.4);
        var py = y + Math.sin(j) * ry * (0.7 + rnd() * 0.4);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      var col = cols[Math.floor(rnd() * cols.length)];
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(225,195,150,0.18)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function makeGroundTexture() {
    var W = 1024, H = 1024;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var rnd = mulberry32(424242);
    ctx.fillStyle = '#6d713f'; ctx.fillRect(0, 0, W, H);
    var cols = ['#7b7444', '#5d6136', '#84764a', '#6a6038', '#4d5230'];
    function ellipse(x, y, rx, ry, col) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rnd() * TAU, 0, TAU); ctx.fill();
    }
    for (var i = 0; i < 220; i++) {
      var x = rnd() * W, y = rnd() * H;
      ellipse(x, y, 4 + rnd() * 22, 3 + rnd() * 16, cols[Math.floor(rnd() * cols.length)]);
      ellipse(x + W, y, 4 + rnd() * 22, 3 + rnd() * 16, cols[Math.floor(rnd() * cols.length)]);
      ellipse(x - W, y, 4 + rnd() * 22, 3 + rnd() * 16, cols[Math.floor(rnd() * cols.length)]);
      ellipse(x, y + H, 4 + rnd() * 22, 3 + rnd() * 16, cols[Math.floor(rnd() * cols.length)]);
      ellipse(x, y - H, 4 + rnd() * 22, 3 + rnd() * 16, cols[Math.floor(rnd() * cols.length)]);
    }
    for (var j = 0; j < 2400; j++) {
      var gx = rnd() * W, gy = rnd() * H;
      ctx.fillStyle = rnd() < 0.55 ? 'rgba(190,180,110,' + (0.03 + rnd() * 0.08) + ')' : 'rgba(45,50,28,' + (0.03 + rnd() * 0.08) + ')';
      ctx.fillRect(gx, gy, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.anisotropy = 4;
    return tex;
  }

  var groundTex = makeGroundTexture();
  var motherBodyTex = makeGiraffeTexture('mother');
  var calfBodyTex = makeGiraffeTexture('calf');
  var motherNeckTex = makeNeckTexture('mother');
  var calfNeckTex = makeNeckTexture('calf');
  var motherHeadTex = makeHeadTexture('mother');
  var calfHeadTex = makeHeadTexture('calf');
  var motherLegTex = makeLegTexture('mother');
  var calfLegTex = makeLegTexture('calf');

  // ---------- terrain ----------
  var terrainGeo = new THREE.PlaneGeometry(90, 90, 190, 190);
  terrainGeo.rotateX(-PI / 2);
  (function () {
    var pos = terrainGeo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var grassA = new THREE.Color(0x69723f), grassB = new THREE.Color(0x837b49), mud = new THREE.Color(0x4b3a29);
    var tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = terrainHeight(x, z);
      pos.setY(i, h);
      var d = Math.hypot(x - WATER.x, z - WATER.z);
      var wet = smoothstep(5.4, 3.0, d);
      var n = 0.5 + 0.5 * Math.sin(x * 1.7 + z * 1.3);
      tmp.copy(grassA).lerp(grassB, n * 0.6);
      tmp.lerp(mud, wet * 0.8);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
  })();
  var terrainMat = new THREE.MeshStandardMaterial({
    map: groundTex, vertexColors: true, roughness: 1.0, metalness: 0.0
  });
  var terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ---------- water ----------
  function createWaterMesh(radius, rings, segments) {
    var positions = [], uvs = [], indices = [];
    positions.push(0, 0, 0); uvs.push(0.5, 0.5);
    for (var r = 1; r <= rings; r++) {
      var rad = radius * r / rings;
      for (var s = 0; s < segments; s++) {
        var ang = s / segments * TAU;
        positions.push(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
        uvs.push(0.5 + Math.cos(ang) * rad / (2 * radius), 0.5 + Math.sin(ang) * rad / (2 * radius));
      }
    }
    for (var s0 = 0; s0 < segments; s0++) {
      indices.push(0, 1 + s0, 1 + ((s0 + 1) % segments));
    }
    for (var ring = 1; ring < rings; ring++) {
      var base0 = 1 + (ring - 1) * segments;
      var base1 = 1 + ring * segments;
      for (var q = 0; q < segments; q++) {
        var q1 = (q + 1) % segments;
        indices.push(base0 + q, base1 + q, base1 + q1);
        indices.push(base0 + q, base1 + q1, base0 + q1);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  var waterGeo = createWaterMesh(WATER.radius * 1.15, 40, 128);
  var waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2b6571, roughness: 0.07, metalness: 0.02, transparent: true, opacity: 0.82,
    envMapIntensity: 1.35, clearcoat: 0.45, clearcoatRoughness: 0.16, side: THREE.DoubleSide
  });
  var water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER.level;
  water.receiveShadow = true;
  scene.add(water);
  // save base water heights for ripple animation
  var waterBase = new Float32Array(waterGeo.attributes.position.count);
  (function () { for (var i = 0; i < waterBase.length; i++) waterBase[i] = waterGeo.attributes.position.getY(i); })();

  // water ripple rings
  var ripplePool = [];
  for (var ri = 0; ri < 34; ri++) {
    var rg = new THREE.RingGeometry(0.86, 1.0, 64);
    var rm = new THREE.MeshBasicMaterial({ color: 0xdff3f2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    var rmMesh = new THREE.Mesh(rg, rm);
    rmMesh.rotation.x = -PI / 2;
    rmMesh.position.y = WATER.level + 0.006;
    rmMesh.visible = false;
    scene.add(rmMesh);
    ripplePool.push({ mesh: rmMesh, mat: rm, age: 0, life: 1, active: false });
  }
  function spawnRipple(x, z, scale) {
    var item = null;
    for (var i = 0; i < ripplePool.length; i++) { if (!ripplePool[i].active) { item = ripplePool[i]; break; } }
    if (!item) return;
    item.active = true; item.age = 0; item.life = 0.9 + Math.random() * 0.7; item.scale = scale || 1;
    item.mesh.position.x = x; item.mesh.position.z = z;
    item.mesh.scale.setScalar(0.15 * item.scale);
    item.mat.opacity = 0.48;
    item.mesh.visible = true;
  }
  function updateRipples(dt) {
    for (var i = 0; i < ripplePool.length; i++) {
      var it = ripplePool[i];
      if (!it.active) continue;
      it.age += dt;
      var t = it.age / it.life;
      if (t >= 1) { it.active = false; it.mesh.visible = false; continue; }
      var s = (0.12 + 0.55 * t) * it.scale;
      it.mesh.scale.set(s, s, s);
      it.mat.opacity = 0.46 * (1 - t);
    }
  }

  // droplets
  var dropletPool = [];
  var dropletMat = new THREE.MeshPhysicalMaterial({ color: 0x9fd6e0, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.75, envMapIntensity: 1.2 });
  var dropletGeo = new THREE.SphereGeometry(0.018, 8, 6);
  for (var di = 0; di < 70; di++) {
    var dm = new THREE.Mesh(dropletGeo, dropletMat);
    dm.visible = false;
    scene.add(dm);
    dropletPool.push({ mesh: dm, vel: new THREE.Vector3(), active: false });
  }
  var dripCounter = 0;
  function emitDroplet(x, y, z) {
    var item = null;
    for (var i = 0; i < dropletPool.length; i++) { if (!dropletPool[i].active) { item = dropletPool[i]; break; } }
    if (!item) return;
    item.active = true; item.mesh.visible = true;
    item.mesh.position.set(x, y, z);
    item.vel.set((Math.random() - 0.5) * 0.10, -0.15 - Math.random() * 0.2, (Math.random() - 0.5) * 0.10);
  }
  function updateDroplets(dt) {
    for (var i = 0; i < dropletPool.length; i++) {
      var it = dropletPool[i];
      if (!it.active) continue;
      it.vel.y -= 9.81 * dt;
      it.mesh.position.addScaledVector(it.vel, dt);
      var px = it.mesh.position.x, pz = it.mesh.position.z;
      if (it.mesh.position.y <= WATER.level && Math.hypot(px, pz) < WATER.radius) {
        spawnRipple(px, pz, 0.55);
        it.active = false; it.mesh.visible = false;
      } else if (it.mesh.position.y <= terrainHeight(px, pz) + 0.01) {
        it.active = false; it.mesh.visible = false;
      }
    }
  }

  // ---------- path ----------
  var PATH_POINTS = [
    [-4.6, 4.8], [-3.9, 4.0], [-2.8, 3.2], [-1.3, 2.2], [-0.3, 2.9],
    [0.9, 3.6], [1.6, 3.1], [0.4, 4.8], [-1.6, 5.6]
  ].map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); });
  var path = new THREE.CatmullRomCurve3(PATH_POINTS, true, 'centripetal');
  path.arcLengthDivisions = 2200;
  var PATH_LEN = path.getLength();
  var D_POINT = new THREE.Vector3(-1.3, 0, 2.2);
  var sD = 0, uD = 0;
  (function () {
    var best = 1e9;
    for (var i = 0; i <= 2400; i++) {
      var u = i / 2400;
      var p = path.getPointAt(u);
      var d = p.distanceTo(D_POINT);
      if (d < best) { best = d; sD = u * PATH_LEN; uD = u; }
    }
  })();
  // speed profile: dip while approaching/standing at water
  var SPEED_DIP_CENTER = 6.45, SPEED_DIP_WIDTH = 2.0;
  var SPEED_MIN = 0.18;
  var SPEED_STEPS = 3200;
  var speedCum = new Float32Array(SPEED_STEPS + 1);
  (function () {
    var total = 0;
    for (var i = 1; i <= SPEED_STEPS; i++) {
      var t = (i - 1) * T / SPEED_STEPS;
      var v = 1 - 0.82 * Math.exp(-Math.pow((t - SPEED_DIP_CENTER) / SPEED_DIP_WIDTH, 2));
      v = Math.max(v, SPEED_MIN);
      total += v * T / SPEED_STEPS;
      speedCum[i] = total;
    }
    var scale = PATH_LEN / total;
    window.__sM = function (t) {
      t = wrap(t, T);
      var x = t * SPEED_STEPS / T;
      var i = Math.floor(x), f = x - i;
      if (i >= SPEED_STEPS) return PATH_LEN;
      var c = speedCum[i] * (1 - f) + speedCum[i + 1] * f;
      return PATH_LEN * c / total;
    };
    window.__sD = sD;
    window.__PATH_LEN = PATH_LEN;
    window.__speedInfo = { scale: scale, total: total, center: SPEED_DIP_CENTER };
  })();

  // ---------- giraffe geometry helpers ----------
  function makeBodyGeometry(len, height, depth, hump) {
    var rings = 64, seg = 48;
    var positions = [], uvs = [], indices = [];
    for (var i = 0; i <= rings; i++) {
      var t = i / rings;
      var x = -len / 2 + t * len;
      var shape = Math.pow(Math.sin(Math.PI * t), 0.55);
      if (hump) shape += hump * Math.exp(-Math.pow((t - 0.62) / 0.16, 2));
      shape *= (0.92 + 0.08 * t);
      var rY = height / 2 * shape, rZ = depth / 2 * shape;
      for (var j = 0; j < seg; j++) {
        var ang = j / seg * TAU;
        positions.push(x, rY * Math.cos(ang), rZ * Math.sin(ang));
        uvs.push(t, j / seg);
      }
    }
    for (var ri = 0; ri < rings; ri++) {
      for (var sj = 0; sj < seg; sj++) {
        var a = ri * seg + sj;
        var b = (ri + 1) * seg + sj;
        var c = (ri + 1) * seg + (sj + 1) % seg;
        var d = ri * seg + (sj + 1) % seg;
        indices.push(a, b, c, a, c, d);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeNeckGeometry(length, rBase, rTop, rings, seg) {
    rings = rings || 32; seg = seg || 24;
    var positions = [], uvs = [], indices = [];
    for (var i = 0; i <= rings; i++) {
      var t = i / rings;
      var y = t * length;
      var r = lerp(rBase, rTop, Math.pow(t, 0.92));
      for (var j = 0; j < seg; j++) {
        var ang = j / seg * TAU;
        positions.push(Math.cos(ang) * r, y, Math.sin(ang) * r);
        uvs.push(t, j / seg);
      }
    }
    for (var ri = 0; ri < rings; ri++) {
      for (var sj = 0; sj < seg; sj++) {
        var a = ri * seg + sj;
        var b = (ri + 1) * seg + sj;
        var c = (ri + 1) * seg + (sj + 1) % seg;
        var d = ri * seg + (sj + 1) % seg;
        indices.push(a, b, c, a, c, d);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeBoneMesh(length, rProximal, rDistal) {
    var geo = new THREE.CylinderGeometry(rDistal, rProximal, length, 12, 4, false);
    geo.rotateX(PI);
    geo.translate(0, -length / 2, 0);
    var mesh = new THREE.Mesh(geo, legMaterialCache.current);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  var legMaterialCache = { current: null };

  function sphereGeo(radius) {
    return new THREE.SphereGeometry(radius, 14, 10);
  }

  function makeHoof(height) {
    var g = new THREE.Group();
    var geo = new THREE.SphereGeometry(1, 12, 8);
    for (var s = -1; s <= 1; s += 2) {
      var toe = new THREE.Mesh(geo, hoofMaterialCache.current);
      toe.scale.set(0.052, height * 0.5, 0.085);
      toe.position.set(s * 0.048, -height * 0.5, 0.018);
      toe.castShadow = true;
      g.add(toe);
    }
    return g;
  }
  var hoofMaterialCache = { current: null };

  var motherSpec = {
    isCalf: false,
    bodyLen: 2.42, bodyH: 1.32, bodyD: 1.02, hump: 0.11,
    bodyCenterHeight: 2.42,
    shoulderLocal: { x: 0.82, y: 0.48, z: 0.33 },
    hipLocal: { x: -0.82, y: 0.30, z: 0.37 },
    neckBase: { x: 1.02, y: 0.40, z: 0 },
    neckLen: 2.15, neckBaseR: 0.33, neckTopR: 0.24,
    headLen: 0.62, headH: 0.30, headW: 0.22,
    frontJoint: { L1: 1.34, L2: 1.74 },
    hindJoint: { L1: 1.34, L2: 1.05, L3: 0.45 },
    hoofHeight: 0.13,
    standHeight: 2.42,
    footForward: 0.82, footLateralFront: 0.33, footLateralHind: 0.37,
    stride: 1.02, swingFrac: 0.34, swingHeight: 0.20,
    restNeck: -0.61, restHead: 0.16,
    drinkPitch: -0.32, drinkDrop: 0.20, drinkHeadTilt: 0.58
  };
  var calfSpec = {
    isCalf: true,
    bodyLen: 1.38, bodyH: 0.80, bodyD: 0.64, hump: 0.055,
    bodyCenterHeight: 1.56,
    shoulderLocal: { x: 0.56, y: 0.34, z: 0.24 },
    hipLocal: { x: -0.56, y: 0.22, z: 0.26 },
    neckBase: { x: 0.68, y: 0.24, z: 0 },
    neckLen: 1.15, neckBaseR: 0.22, neckTopR: 0.15,
    headLen: 0.42, headH: 0.19, headW: 0.16,
    frontJoint: { L1: 0.82, L2: 1.10 },
    hindJoint: { L1: 0.75, L2: 0.67, L3: 0.34 },
    hoofHeight: 0.10,
    standHeight: 1.56,
    footForward: 0.56, footLateralFront: 0.22, footLateralHind: 0.24,
    stride: 0.55, swingFrac: 0.36, swingHeight: 0.12,
    restNeck: -0.61, restHead: 0.16,
    drinkPitch: -0.30, drinkDrop: 0.12, drinkHeadTilt: 0.58
  };
  motherSpec.stride = PATH_LEN / 15;
  calfSpec.stride = PATH_LEN / 30;

  function createGiraffe(opts) {
    var isCalf = !!opts.isCalf;
    var bodyMat = new THREE.MeshStandardMaterial({ map: opts.textures.body, roughness: 0.84, metalness: 0.0 });
    var neckMat = new THREE.MeshStandardMaterial({ map: opts.textures.neck, roughness: 0.86, metalness: 0.0 });
    var headMat = new THREE.MeshStandardMaterial({ map: opts.textures.head, roughness: 0.82, metalness: 0.0 });
    var legMat = new THREE.MeshStandardMaterial({ map: opts.textures.leg, roughness: 0.8, metalness: 0.0 });
    var jointMat = new THREE.MeshStandardMaterial({ color: isCalf ? 0xc79a5f : 0xcfa166, roughness: 0.9 });
    var hoofMat = new THREE.MeshStandardMaterial({ color: isCalf ? 0x3a2a1e : 0x2f2117, roughness: 0.72 });
    var maneMat = new THREE.MeshStandardMaterial({ color: 0x3a2b1c, roughness: 0.95 });
    var tongueMat = new THREE.MeshStandardMaterial({ color: 0xb86a78, roughness: 0.6 });
    var darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1510, roughness: 0.5 });
    var whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.4 });

    var root = new THREE.Group();
    var bodyPivot = new THREE.Group();
    bodyPivot.position.y = opts.bodyCenterHeight;
    bodyPivot.rotation.order = 'YXZ';
    root.add(bodyPivot);

    var bodyGeo = makeBodyGeometry(opts.bodyLen, opts.bodyH, opts.bodyD, opts.hump);
    var torso = new THREE.Mesh(bodyGeo, bodyMat);
    torso.castShadow = true; torso.receiveShadow = true;
    bodyPivot.add(torso);

    // spine crest
    var crestGeo = new THREE.CylinderGeometry(0.018, 0.04, opts.bodyLen * 0.68, 6);
    var crest = new THREE.Mesh(crestGeo, maneMat);
    crest.rotation.z = PI / 2;
    crest.position.set(-opts.bodyLen * 0.12, opts.bodyH * 0.49, 0);
    crest.castShadow = true;
    bodyPivot.add(crest);

    // neck
    var neckPivot = new THREE.Group();
    neckPivot.position.set(opts.neckBase.x, opts.neckBase.y, 0);
    bodyPivot.add(neckPivot);
    var neckGeo = makeNeckGeometry(opts.neckLen, opts.neckBaseR, opts.neckTopR, 32, 24);
    var neck = new THREE.Mesh(neckGeo, neckMat);
    neck.castShadow = true; neck.receiveShadow = true;
    neckPivot.add(neck);
    var maneGeo = new THREE.CylinderGeometry(0.022, 0.045, opts.neckLen * 0.92, 6);
    var mane = new THREE.Mesh(maneGeo, maneMat);
    mane.position.set(0, opts.neckLen * 0.48, -(opts.neckBaseR + opts.neckTopR) * 0.42);
    mane.castShadow = true;
    neckPivot.add(mane);

    // head
    var headPivot = new THREE.Group();
    headPivot.position.set(0, opts.neckLen, 0);
    neckPivot.add(headPivot);
    var headGeo = new THREE.SphereGeometry(1, 24, 16);
    headGeo.scale(opts.headLen * 0.55, opts.headH * 0.5, opts.headW * 0.5);
    headGeo.translate(opts.headLen * 0.46, 0, 0);
    var head = new THREE.Mesh(headGeo, headMat);
    head.castShadow = true; head.receiveShadow = true;
    headPivot.add(head);
    var muzzleGeo = new THREE.SphereGeometry(1, 20, 12);
    muzzleGeo.scale(opts.headLen * 0.28, opts.headH * 0.23, opts.headW * 0.43);
    muzzleGeo.translate(opts.headLen * 0.78, -opts.headH * 0.12, 0);
    var muzzle = new THREE.Mesh(muzzleGeo, new THREE.MeshStandardMaterial({ color: isCalf ? 0xd9c4a6 : 0xdfcdb0, roughness: 0.72 }));
    muzzle.castShadow = true;
    headPivot.add(muzzle);
    var tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), tongueMat);
    tongue.scale.set(opts.headW * 0.16, opts.headH * 0.20, opts.headW * 0.14);
    tongue.position.set(opts.headLen * 0.86, -opts.headH * 0.32, 0);
    tongue.visible = false;
    headPivot.add(tongue);
    var mouthAnchor = new THREE.Object3D();
    mouthAnchor.position.set(opts.headLen * 0.90, -opts.headH * 0.20, 0);
    headPivot.add(mouthAnchor);

    // ears
    var ears = [];
    for (var e = -1; e <= 1; e += 2) {
      var earPivot = new THREE.Group();
      earPivot.position.set(opts.headLen * 0.12, opts.headH * 0.34, e * opts.headW * 0.72);
      earPivot.rotation.y = e * 0.5;
      earPivot.rotation.z = e * 0.25;
      var outer = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bodyMat);
      outer.scale.set(opts.headW * 0.58, opts.headH * 0.16, opts.headW * 0.28);
      outer.castShadow = true;
      earPivot.add(outer);
      var inner = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), darkMat);
      inner.scale.set(opts.headW * 0.36, opts.headH * 0.09, opts.headW * 0.16);
      inner.position.set(0, 0, e * 0.012);
      earPivot.add(inner);
      headPivot.add(earPivot);
      ears.push(earPivot);
    }

    // ossicones
    var ossicones = [];
    for (var o = -1; o <= 1; o += 2) {
      var oss = new THREE.Group();
      oss.position.set(opts.headLen * 0.27, opts.headH * 0.54, o * opts.headW * 0.40);
      var ossGeo = new THREE.CylinderGeometry(0.014, 0.024, opts.headH * 0.60, 8);
      var ossMesh = new THREE.Mesh(ossGeo, headMat);
      ossMesh.castShadow = true;
      oss.add(ossMesh);
      var tip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), darkMat);
      tip.position.y = opts.headH * 0.31;
      oss.add(tip);
      headPivot.add(oss);
      ossicones.push(oss);
    }

    // eyes
    var eyes = [];
    for (var yi = -1; yi <= 1; yi += 2) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), darkMat);
      eye.scale.set(1, 1.15, 0.7);
      eye.position.set(opts.headLen * 0.55, opts.headH * 0.08, yi * opts.headW * 0.54);
      headPivot.add(eye);
      var glint = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), whiteMat);
      glint.position.copy(eye.position).add(new THREE.Vector3(0.010, 0.012, yi * 0.008));
      headPivot.add(glint);
      eyes.push(eye);
    }

    // legs
    var legs = [];
    function addLeg(isHind, forwardOffset, lateralOffset, jointCfg, front) {
      var legGroup = new THREE.Group();
      var L1 = front ? jointCfg.L1 : jointCfg.L1;
      var L2 = front ? jointCfg.L2 : jointCfg.L2;
      var L3 = front ? 0 : jointCfg.L3;
      var upper = makeBoneMesh(L1, front ? 0.115 : 0.20, front ? 0.095 : 0.23);
      legGroup.add(upper);
      legGroup.add(new THREE.Mesh(sphereGeo(front ? 0.115 : 0.23), jointMat));
      var lowerPivot = null, cannonPivot = null, hoofGroup = null;
      var lengths = { L1: L1, L2: L2, L3: L3 };
      if (front) {
        lowerPivot = new THREE.Group(); lowerPivot.position.set(0, -L1, 0); legGroup.add(lowerPivot);
        var lower = makeBoneMesh(L2, front ? 0.09 : 0.18, front ? 0.08 : 0.22);
        lowerPivot.add(lower);
        lowerPivot.add(new THREE.Mesh(sphereGeo(front ? 0.08 : 0.22), jointMat));
        hoofGroup = new THREE.Group(); hoofGroup.position.set(0, -L2, 0); lowerPivot.add(hoofGroup);
        hoofGroup.add(makeHoof(opts.hoofHeight));
      } else {
        lowerPivot = new THREE.Group(); lowerPivot.position.set(0, -L1, 0); legGroup.add(lowerPivot);
        var tibia = makeBoneMesh(L2, front ? 0.08 : 0.18, front ? 0.08 : 0.22);
        tibiaPivotAdd(lowerPivot, tibia);
        cannonPivot = new THREE.Group(); cannonPivot.position.set(0, -L2, 0); lowerPivot.add(cannonPivot);
        var cannon = makeBoneMesh(L3, 0.048, 0.062);
        cannonPivot.add(cannon);
        cannonPivot.add(new THREE.Mesh(sphereGeo(0.048), jointMat));
        hoofGroup = new THREE.Group(); hoofGroup.position.set(0, -L3, 0); cannonPivot.add(hoofGroup);
        hoofGroup.add(makeHoof(opts.hoofHeight));
      }
      var leg = {
        root: legGroup, upper: upper, lower: lowerPivot, tibia: lowerPivot, cannon: cannonPivot,
        hoof: hoofGroup, isHind: isHind, lengths: lengths,
        forwardOffset: forwardOffset, lateralOffset: lateralOffset,
        jointLocal: new THREE.Vector3(opts.shoulderLocal.x, opts.shoulderLocal.y, opts.shoulderLocal.z),
        footPos: new THREE.Vector3(), phaseOffset: 0,
        swinging: false, swingT: 0, swingStart: new THREE.Vector3(), swingTarget: new THREE.Vector3(),
        prevP: null, stanceLead: 0.325, stride: opts.stride, swingFrac: opts.swingFrac,
        swingHeight: opts.swingHeight, hoofHeight: opts.hoofHeight
      };
      return leg;
    }
    function tibiaPivotAdd(parent, tibia) { parent.add(tibia); }
    var frontSpec = { shoulderLocal: opts.shoulderLocal, hipLocal: { x: -opts.shoulderLocal.x, y: opts.hipLocal.y, z: opts.hipLocal.z } };
    // create four legs
    var legsRoot = new THREE.Group();
    scene.add(legsRoot);
    function makeLeg(isHind, sideZ, forwardOffset, lateralOffset, jointCfg) {
      var legGroup = new THREE.Group();
      var L1 = jointCfg.L1, L2 = jointCfg.L2, L3 = jointCfg.L3;
      var upper = makeBoneMesh(L1, isHind ? 0.20 : 0.115, isHind ? 0.23 : 0.095);
      legGroup.add(upper);
      legGroup.add(new THREE.Mesh(sphereGeo(isHind ? 0.23 : 0.115), jointMat));
      var lowerPivot = null, cannonPivot = null, hoofGroup = null;
      var lengths = { L1: L1, L2: L2, L3: L3 };
      if (!isHind) {
        lowerPivot = new THREE.Group(); lowerPivot.position.set(0, -L1, 0); legGroup.add(lowerPivot);
        var lower = makeBoneMesh(L2, 0.09, 0.18);
        lowerPivot.add(lower);
        lowerPivot.add(new THREE.Mesh(sphereGeo(0.08), jointMat));
        hoofGroup = new THREE.Group(); hoofGroup.position.set(0, -L2, 0); lowerPivot.add(hoofGroup);
        hoofGroup.add(makeHoof(opts.hoofHeight));
        var leg = { root: legGroup, upper: upper, lower: lowerPivot, tibia: lowerPivot, cannon: null, hoof: hoofGroup, isHind: false, lengths: lengths, forwardOffset: forwardOffset, lateralOffset: lateralOffset, jointLocal: new THREE.Vector3(opts.shoulderLocal.x, opts.shoulderLocal.y, opts.shoulderLocal.z * sideZ), footPos: new THREE.Vector3(), phaseOffset: 0, swinging: false, swingT: 0, swingStart: new THREE.Vector3(), swingTarget: new THREE.Vector3(), prevP: null, stanceLead: 0.325, stride: opts.stride, swingFrac: opts.swingFrac, swingHeight: opts.swingHeight, hoofHeight: opts.hoofHeight };
        legsRoot.add(legGroup);
        legs.push(leg);
        return leg;
      }
      upper = makeBoneMesh(L1, 0.20, 0.115);
      legGroup.add(upper);
      legGroup.add(new THREE.Mesh(sphereGeo(0.115), jointMat));
      var femurR = 0.20, femurL = 0.115;
      lowerPivot = new THREE.Group(); lowerPivot.position.set(0, -L1, 0); legGroup.add(lowerPivot);
      var tibia = makeBoneMesh(L2, 0.18, 0.08);
      lowerPivot.add(tibia);
      lowerPivot.add(new THREE.Mesh(sphereGeo(0.08), jointMat));
      cannonPivot = new THREE.Group(); cannonPivot.position.set(0, -L2, 0); lowerPivot.add(cannonPivot);
      var cannon = makeBoneMesh(L3, 0.048, 0.062);
      cannonPivot.add(cannon);
      cannonPivot.add(new THREE.Mesh(sphereGeo(0.048), jointMat));
      hoofGroup = new THREE.Group(); hoofGroup.position.set(0, -L3, 0); cannonPivot.add(hoofGroup);
      hoofGroup.add(makeHoof(opts.hoofHeight));
      var legH = { root: legGroup, upper: upper, lower: lowerPivot, tibia: lowerPivot, cannon: cannonPivot, hoof: hoofGroup, isHind: true, lengths: lengths, forwardOffset: forwardOffset, lateralOffset: lateralOffset, jointLocal: new THREE.Vector3(opts.hipLocal.x, opts.hipLocal.y, opts.hipLocal.z * sideZ), footPos: new THREE.Vector3(), phaseOffset: 0, swinging: false, swingT: 0, swingStart: new THREE.Vector3(), swingTarget: new THREE.Vector3(), prevP: null, stanceLead: 0.325, stride: opts.stride, swingFrac: opts.swingFrac, swingHeight: opts.swingHeight, hoofHeight: opts.hoofHeight };
      legsRoot.add(legGroup);
      legs.push(legH);
      return legH;
    }
    makeLeg(false, 1, opts.footForward, opts.footLateralFront, { L1: opts.frontJoint.L1, L2: opts.frontJoint.L2 });
    makeLeg(false, -1, opts.footForward, opts.footLateralFront, { L1: opts.frontJoint.L1, L2: opts.frontJoint.L2 });
    makeLeg(true, 1, opts.footForward, opts.footLateralHind, { L1: opts.hindJoint.L1, L2: opts.hindJoint.L2, L3: opts.hindJoint.L3 });
    makeLeg(true, -1, opts.footForward, opts.footLateralHind, { L1: opts.hindJoint.L1, L2: opts.hindJoint.L2, L3: opts.hindJoint.L3 });

    // tail
    var tailPivot = new THREE.Group();
    tailPivot.position.set(-opts.bodyLen * 0.47, opts.bodyH * 0.42, 0);
    tailPivot.rotation.z = -0.25;
    tailPivot.rotation.x = 0.18;
    bodyPivot.add(tailPivot);
    var tailGeo = new THREE.CylinderGeometry(0.018, 0.045, 0.72, 7);
    var tail = new THREE.Mesh(tailGeo, bodyMat);
    tail.position.y = -0.34;
    tail.castShadow = true;
    tailPivot.add(tail);
    var tuft = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), maneMat);
    tuft.position.y = -0.73;
    tuft.scale.set(0.8, 1.35, 0.8);
    tailPivot.add(tuft);
    var mouthPoint = new THREE.Vector3();
    mouthAnchor.getWorldPosition(mouthPoint);

    return {
      root: root, bodyPivot: bodyPivot, neckPivot: neckPivot, headPivot: headPivot,
      ears: ears, ossicones: ossicones, eyes: eyes, tongue: tongue, mouthAnchor: mouthAnchor,
      tailPivot: tailPivot, legs: legs, legsRoot: legsRoot, specs: opts, mouthPoint: mouthPoint, isCalf: isCalf
    };
  }

  legMaterialCache.current = new THREE.MeshStandardMaterial({ map: motherLegTex, roughness: 0.8 });
  hoofMaterialCache.current = new THREE.MeshStandardMaterial({ color: 0x2f2117, roughness: 0.72 });
  var mother = createGiraffe(Object.assign({}, motherSpec, {
    isCalf: false,
    textures: { body: motherBodyTex, neck: motherNeckTex, head: motherHeadTex, leg: motherLegTex }
  }));
  legMaterialCache.current = new THREE.MeshStandardMaterial({ map: calfLegTex, roughness: 0.8 });
  hoofMaterialCache.current = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.72 });
  var calf = createGiraffe(Object.assign({}, calfSpec, {
    isCalf: true,
    textures: { body: calfBodyTex, neck: calfNeckTex, head: calfHeadTex, leg: calfLegTex }
  }));
  scene.add(mother.root);
  scene.add(calf.root);

  // ---------- drink pose calibration (mother) ----------
  var drinkNeckZ = -1.75, drinkHeadZ = 0.58;
  function computeMouthYForPose(neckZ, headZ) {
    // place mother at drinking spot, facing water centre
    var dx = WATER.x - (-1.3), dz = WATER.z - 2.2;
    var yaw = Math.atan2(-dz, dx);
    var ground = terrainHeight(-1.3, 2.2);
    mother.root.position.set(-1.3, ground, 2.2);
    mother.root.rotation.y = yaw;
    var baseY = mother.specs.bodyCenterHeight - mother.specs.drinkDrop;
    mother.bodyPivot.position.set(0, baseY, 0);
    mother.bodyPivot.rotation.set(0, 0, mother.specs.drinkPitch, 'YXZ');
    mother.bodyPivot.updateMatrix();
    mother.neckPivot.rotation.set(0, 0, neckZ, 'YXZ');
    mother.neckPivot.updateMatrix();
    mother.headPivot.rotation.set(0, 0, headZ, 'YXZ');
    mother.headPivot.updateMatrix();
    mother.root.updateMatrixWorld(true);
    var p = mother.mouthAnchor.getWorldPosition(new THREE.Vector3());
    return p;
  }
  (function () {
    var targetY = WATER.level + 0.005;
    var lo = -2.60, hi = -1.10;
    for (var i = 0; i < 28; i++) {
      var mid = (lo + hi) / 2;
      var p = computeMouthYForPose(mid, mother.specs.drinkHeadTilt);
      if (p.y > targetY) hi = mid; else lo = mid;
    }
    drinkNeckZ = (lo + hi) / 2;
    // compute headZ as well with a simple second pass using fixed mouth anchor? Use 0.58 default adjusted by yaw/height? Keep neck solved, keep head tilt.
    drinkHeadZ = mother.specs.drinkHeadTilt;
  })();

  window.__computeMouthY = computeMouthYForPose;
  // ---------- animal animation ----------
  var motherState = null, calfState = null;
  var down = new THREE.Vector3(0, -1, 0);

  var motherLegConfigs = [];
  // build configs used by the gait solver
  function makeLegCfg(animal, isHind, sideZ) {
    var s = animal.specs;
    return {
      isHind: isHind,
      forwardOffset: s.footForward,
      lateralOffset: (isHind ? s.footLateralHind : s.footLateralFront) * sideZ,
      jointLocal: isHind
        ? new THREE.Vector3(s.hipLocal.x, s.hipLocal.y, s.hipLocal.z * sideZ)
        : new THREE.Vector3(s.shoulderLocal.x, s.shoulderLocal.y, s.shoulderLocal.z * sideZ),
      stride: s.stride,
      swingFrac: s.swingFrac,
      swingHeight: s.swingHeight,
      hoofHeight: s.hoofHeight
    };
  }

  function terrainNormal(x, z) {
    var e = 0.12;
    var hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
    var hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
    return new THREE.Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
  }

  function solveFrontIK(leg, hip, foot, forward) {
    var dir = new THREE.Vector3().subVectors(foot, hip);
    var d = clamp(dir.length(), Math.abs(leg.lengths.L1 - leg.lengths.L2) + 0.01, leg.lengths.L1 + leg.lengths.L2 - 0.01);
    var n = dir.clone().normalize();
    var dActual = Math.min(dir.length(), leg.lengths.L1 + leg.lengths.L2 - 0.01);
    var a = (leg.lengths.L1 * leg.lengths.L1 - leg.lengths.L2 * leg.lengths.L2 + dActual * dActual) / (2 * dActual);
    var h = Math.sqrt(Math.max(0, leg.lengths.L1 * leg.lengths.L1 - a * a));
    var pole = new THREE.Vector3(-forward.x, -0.30, -forward.z).normalize();
    var perp = pole.clone().addScaledVector(n, -pole.dot(n));
    if (perp.lengthSq() < 1e-6) perp.set(-forward.z, 0, forward.x);
    perp.normalize();
    var elbow = hip.clone().addScaledVector(n, a).addScaledVector(perp, h);
    var femurDir = new THREE.Vector3().subVectors(elbow, hip).normalize();
    var tibiaDir = new THREE.Vector3().subVectors(foot, elbow).normalize();
    var q1 = new THREE.Quaternion().setFromUnitVectors(down, femurDir);
    var q2 = new THREE.Quaternion().setFromUnitVectors(down, tibiaDir);
    var qLowerLocal = q1.clone().invert().multiply(q2);
    return { q1: q1, q2: q2, qLowerLocal: qLowerLocal, elbow: elbow };
  }

  function solveHindIK(leg, hip, foot, forward) {
    var fLen = leg.lengths.L3;
    var knee = new THREE.Vector3(foot.x, foot.y + fLen, foot.z);
    var dir = new THREE.Vector3().subVectors(knee, hip);
    var d = clamp(dir.length(), Math.abs(leg.lengths.L1 - leg.lengths.L2) + 0.01, leg.lengths.L1 + leg.lengths.L2 - 0.01);
    var n = dir.clone().normalize();
    var dActual = Math.min(dir.length(), leg.lengths.L1 + leg.lengths.L2 - 0.01);
    var a = (leg.lengths.L1 * leg.lengths.L1 - leg.lengths.L2 * leg.lengths.L2 + dActual * dActual) / (2 * dActual);
    var h = Math.sqrt(Math.max(0, leg.lengths.L1 * leg.lengths.L1 - a * a));
    var pole = new THREE.Vector3(forward.x, 0.15, forward.z).normalize();
    var perp = pole.clone().addScaledVector(n, -pole.dot(n));
    if (perp.lengthSq() < 1e-6) perp.set(-forward.z, 0, forward.x);
    perp.normalize();
    var stifle = hip.clone().addScaledVector(n, a).addScaledVector(perp, h);
    var femurDir = new THREE.Vector3().subVectors(stifle, hip).normalize();
    var tibiaDir = new THREE.Vector3().subVectors(knee, stifle).normalize();
    var cannonDir = new THREE.Vector3(0, -1, 0);
    var q1 = new THREE.Quaternion().setFromUnitVectors(down, femurDir);
    var q2 = new THREE.Quaternion().setFromUnitVectors(down, tibiaDir);
    var q3 = new THREE.Quaternion().setFromUnitVectors(down, cannonDir);
    var qTibiaLocal = q1.clone().invert().multiply(q2);
    var qCannonLocal = q2.clone().invert().multiply(q3);
    return { q1: q1, q2: q2, q3: q3, qTibiaLocal: qTibiaLocal, qCannonLocal: qCannonLocal, stifle: stifle, knee: knee };
  }

  function updateAnimal(animal, t, dt, opts) {
    var spec = animal.specs;
    var isCalf = !!spec.isCalf;
    var s = opts.s;
    var uu = s / PATH_LEN;
    var pathPoint = path.getPointAt(uu);
    var tan = path.getTangentAt(uu);
    var yaw = Math.atan2(-tan.z, tan.x);
    var x = pathPoint.x, z = pathPoint.z;
    var forward = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    var left = new THREE.Vector3(-forward.z, 0, forward.x);
    if (isCalf) { x += left.x * 1.22; z += left.z * 1.22; }
    var groundY = terrainHeight(x, z);
    var maxTerrain = groundY;
    for (var k = 0; k < 8; k++) {
      var ang = k / 8 * TAU;
      var sx = x + Math.cos(ang) * spec.bodyLen * 0.36;
      var sz = z + Math.sin(ang) * spec.bodyD * 0.36;
      maxTerrain = Math.max(maxTerrain, terrainHeight(sx, sz));
    }
    var stumble = opts.stumble || 0;
    var bob = Math.sin((opts.phase || 0) * TAU * 2) * (isCalf ? 0.008 : 0.012);
    var pitch = Math.atan2(terrainHeight(x + forward.x * 1.1, z + forward.z * 1.1) - terrainHeight(x - forward.x * 1.1, z - forward.z * 1.1), 2.2) * 0.45;
    var hL = terrainHeight(x + left.x * 0.55, z + left.z * 0.55);
    var hR = terrainHeight(x - left.x * 0.55, z - left.z * 0.55);
    var roll = Math.atan2(hL - hR, 1.1) * 0.35;
    if (isCalf && stumble > 0) {
      pitch += 0.035 * stumble;
      roll += 0.10 * stumble;
    } else if (!isCalf && opts.drinkPose) {
      pitch = lerp(pitch, spec.drinkPitch, opts.drinkPose);
      roll = lerp(roll, 0, opts.drinkPose);
    }
    var drop = 0;
    if (isCalf && opts.drinkPose) drop = spec.drinkDrop * opts.drinkPose;
    else if (!isCalf && opts.drinkPose) drop = spec.drinkDrop * opts.drinkPose;
    var bodyY = spec.standHeight - drop + bob * (1 - (opts.drinkPoseActual || 0));
    animal.root.position.set(x, groundY, z);
    animal.root.rotation.y = yaw;
    animal.bodyPivot.position.set(0, bodyY, 0);
    animal.bodyPivot.rotation.set(roll, 0, pitch, 'YXZ');
    animal.root.updateMatrixWorld(true);
    // body yaw blend toward water during drinking
    if (!isCalf && opts.drinkPose > 0.001) {
      var targetYaw = Math.atan2(-(WATER.z - z), WATER.x - x);
      var blended = lerpAngle(yaw, targetYaw, opts.drinkPose * 0.99);
      animal.root.rotation.y = blended;
      animal.bodyPivot.rotation.y = 0;
      // re-derive forward for feet from blended yaw
      forward.set(Math.cos(blended), 0, -Math.sin(blended));
      left.set(-forward.z, 0, forward.x);
      // keep body pivot yaw in sync with body root yaw (pivot is child of root, so bodyPivot.rotation.y would add; set 0)
      animal.bodyPivot.rotation.set(roll, 0, pitch, 'YXZ');
      animal.root.updateMatrixWorld(true);
    }
    // drink pose
    var dm = opts.drinkPose || 0;
    animal.neckPivot.rotation.set(0, 0, lerp(spec.restNeck, drinkNeckZ, dm), 'YXZ');
    animal.headPivot.rotation.set(0, 0, lerp(spec.restHead, drinkHeadZ, dm), 'YXZ');
    animal.tongue.visible = dm > 0.08;
    animal.ears.forEach(function (ear, idx) { ear.rotation.z = idx === 0 ? -0.25 - 0.05 * Math.sin(t * 0.7 + idx) : 0.25 + 0.05 * Math.sin(t * 0.8 + idx); });
    animal.ossicones.forEach(function (os, idx) { os.rotation.z = (idx === 0 ? 1 : -1) * 0.04 * Math.sin(t * 0.55 + idx * 2); });
    // tail sway
    animal.tailPivot.rotation.z = -0.25 + 0.10 * Math.sin(t * 0.9 + (isCalf ? 2.1 : 0));
    animal.tailPivot.rotation.x = 0.18 + 0.07 * Math.sin(t * 1.13 + (isCalf ? 1.3 : 0));
    // legs
    animal.legsRoot.updateMatrixWorld(true);
    for (var li = 0; li < animal.legs.length; li++) {
      var leg = animal.legs[li];
      var cfg = makeLegCfg(animal, leg.isHind, leg.jointLocal.z >= 0 ? 1 : -1);
      // determine hip world
      var hipWorld = leg.jointLocal.clone().applyMatrix4(animal.bodyPivot.matrixWorld);
      var baseX = animal.root.position.x + forward.x * cfg.forwardOffset + left.x * leg.lateralOffset;
      var baseZ = animal.root.position.z + forward.z * cfg.forwardOffset + left.z * leg.lateralOffset;
      var baseTerrain = terrainHeight(baseX, baseZ);
      var foot = new THREE.Vector3(baseX, baseTerrain + cfg.hoofHeight, baseZ);
      var phaseOff = leg.isHind ? (leg.jointLocal.z >= 0 ? 0.58 : 0.68) : (leg.jointLocal.z >= 0 ? 0.06 : 0.22);
      var phase = wrap((opts.phase || 0) + phaseOff, 1);
      // swing start/end detection
      var prevP = leg.prevP;
      if (prevP === null || prevP > phase) {
        // wrap crossed
      }
      leg.prevP = phase;
      if (phase < cfg.swingFrac) {
        if (!leg.swinging) {
          leg.swinging = true;
          leg.swingT = 0;
          leg.swingStart.copy(foot);
          // landing target: future body position
          var futureS = s + cfg.stride * cfg.swingFrac;
          var futS = wrap(futureS, PATH_LEN);
          var futPoint = path.getPointAt(futS / PATH_LEN);
          var futTan = path.getTangentAt(futS / PATH_LEN);
          var futYaw = Math.atan2(-futTan.z, futTan.x);
          var futForward = new THREE.Vector3(Math.cos(futYaw), 0, -Math.sin(futYaw));
          var futLeft = new THREE.Vector3(-futForward.z, 0, futForward.x);
          var lead = 0.5 * cfg.stride * 0.65;
          var landX = futPoint.x + futForward.x * (cfg.forwardOffset + lead) + futLeft.x * cfg.lateralOffset;
          var landZ = futPoint.z + futForward.z * (cfg.forwardOffset + lead) + futLeft.z * cfg.lateralOffset;
          var stumbleExtra = (opts.stumbleExtra && opts.stumble > 0.05 && !leg.isHind && leg.jointLocal.z < 0) ? opts.stumble * 0.20 : 0;
          if (stumbleExtra > 0) {
            landX += futLeft.x * stumbleExtra + futForward.x * 0.06 * opts.stumble;
            landZ += futLeft.z * stumbleExtra + futForward.z * 0.06 * opts.stumble;
          }
          var landTerrain = terrainHeight(landX, landZ);
          leg.swingTarget.set(landX, landTerrain + cfg.hoofHeight, landZ);
          leg.swingT = 0;
        }
        var st = clamp(phase / cfg.swingFrac, 0, 1);
        var eased = st * st * (3 - 2 * st);
        var stumbleLift = opts.stumbleLift || 0;
        var swingLift = cfg.swingHeight * Math.sin(PI * eased) * (1 + 0.55 * clamp(stumbleLift, 0, 1));
        foot.set(lerp(leg.swingStart.x, leg.swingTarget.x, eased), lerp(leg.swingStart.y, leg.swingTarget.y, eased) + swingLift, lerp(leg.swingStart.z, leg.swingTarget.z, eased));
        if (opts.stumbleExtra && leg.isHind === false) { /* reserved */ }
      } else {
        if (leg.swinging) {
          leg.swinging = false;
          leg.swingT = 1;
          leg.footPos.copy(leg.swingTarget);
        }
        foot.copy(leg.footPos);
      }
      // handle IK
      if (leg.isHind) {
        var ik = solveHindIK(leg, hipWorld, foot, forward);
        leg.root.position.copy(hipWorld);
        leg.root.quaternion.copy(ik.q1);
        var qTibiaWorld = ik.q1.clone().multiply(ik.qTibiaLocal);
        leg.tibia.quaternion.copy(ik.qTibiaLocal);
        leg.cannon.quaternion.copy(ik.qCannonLocal);
        // flat hoof compensation using parent world quaternion
        var parentQ = qTibiaWorld.clone().multiply(ik.qCannonLocal);
        var normal = terrainNormal(foot.x, foot.z);
        var qFlat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        var qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(forward.x, forward.z));
        var qWorld = qYaw.clone().multiply(qFlat);
        var localHoof = parentQ.clone().invert().multiply(qWorld);
        leg.hoof.quaternion.copy(localHoof);
      } else {
        var ikf = solveFrontIK(leg, hipWorld, foot, forward);
        leg.root.position.copy(hipWorld);
        leg.root.quaternion.copy(ikf.q1);
        leg.lower.quaternion.copy(ikf.qLowerLocal);
        var parentQF = ikf.q1.clone().multiply(ikf.qLowerLocal);
        var normalF = terrainNormal(foot.x, foot.z);
        var qFlatF = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normalF);
        var qYawF = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(forward.x, forward.z));
        var qWorldF = qYawF.clone().multiply(qFlatF);
        var localHoofF = parentQF.clone().invert().multiply(qWorldF);
        leg.hoof.quaternion.copy(localHoofF);
      }
      leg.footPos.y = foot.y;
    }
    animal.mouthAnchor.getWorldPosition(animal.mouthPoint);
  }


  // ---------- water ripples from drinking ----------
  var rippleClock = 0, mouthRippleClock = 0, dripClock = 0;
  function resetTransient() {
    for (var i = 0; i < dropletPool.length; i++) { dropletPool[i].active = false; dropletPool[i].mesh.visible = false; }
    for (var j = 0; j < ripplePool.length; j++) { ripplePool[j].active = false; ripplePool[j].mesh.visible = false; }
    rippleClock = 0; mouthRippleClock = 0; dripClock = 0;
    dripCounter = 0;
  }

  function updateScene(t, dt) {
    if (t < 0.06) { resetTransient(); initFootPos(mother); initFootPos(calf); }
    var sM = window.__sM(t);
    var sC = wrap(sM - 0.8, PATH_LEN);
    var phaseM = sM / mother.specs.stride;
    var phaseC = sC / calf.specs.stride;
    // speed at this time for drinking amount
    var dm = smoothstep(sD - 0.7, sD + 0.15, sM) * (1 - smoothstep(sD + 3.2, sD + 5.4, sM));
    var stumbleWindow = smoothstep(13.5, 14.3, t) * (1 - smoothstep(15.1, 16.1, t));
    var stumble = 0;
    if (stumbleWindow > 0) {
      stumble = 0.8 + 0.2 * Math.sin(t * 23.0);
      stumble = Math.min(stumble, 1.0);
    }
    // mother drink pose
    var drinkPose = calf.isCalf ? 0 : dm;
    var motherS = sM;
    var motherStumble = 0;
    updateAnimal(mother, t, dt, {
      s: motherS,
      phase: phaseM,
      drinkPose: motherS > sD ? dm : 0,
      stumble: 0,
      drinkPoseActual: dm
    });
    // attach calf with drink false; stumble
    updateAnimal(calf, t, dt, {
      s: sC,
      phase: phaseC,
      drinkPose: 0,
      stumble: stumble,
      stumbleLift: stumble,
      stumbleExtra: true
    });
    // reset drink pose on calf tongue
    calf.tongue.visible = false;
    // gait phase offsets
    // (handled inside updateAnimal)
    // water surface animation
    var posAttr = waterGeo.attributes.position;
    for (var i = 0; i < posAttr.count; i++) {
      var wx = posAttr.getX(i), wz = posAttr.getZ(i);
      var wave = 0.0055 * Math.sin(wx * 2.4 + t * 1.7) + 0.004 * Math.sin(wz * 3.1 - t * 2.1) + 0.003 * Math.sin((wx + wz) * 1.7 + t * 1.3);
      posAttr.setY(i, waterBase[i] + wave);
    }
    posAttr.needsUpdate = true;
    waterGeo.computeVertexNormals();
    updateRipples(dt);
    updateDroplets(dt);
    // drink triggers
    var mouth = mother.mouthPoint;
    var overWater = terrainHeight(mouth.x, mouth.z) < WATER.level - 0.02 && Math.hypot(mouth.x, mouth.z) < WATER.radius + 0.4;
    if (dm > 0.25 && dm < 0.999 && sM > sD + 0.05 && sM < sD + 3.6) {
      rippleClock += dt;
      if (rippleClock > 0.82) {
        rippleClock = 0;
        if (overWater) spawnRipple(mouth.x, mouth.z, 0.7);
      }
      dripClock += dt;
      if (dripClock > 0.62) {
        dripClock = 0;
        emitDroplet(mouth.x, mouth.y - 0.005, mouth.z);
      }
    }
    if (dm > 0.05) {
      mouthRippleClock += dt;
      if (mouthRippleClock > 1.1) {
        mouthRippleClock = 0;
        if (overWater) spawnRipple(mouth.x, mouth.z, 0.35);
      }
    }
    // camera orbit
    updateCamera(dt);
    scene.updateMatrixWorld(true);
  }

  // ---------- camera ----------
  var cam = { yaw: 0.62, pitch: 0.26, dist: 20.5, target: new THREE.Vector3(0, 2.6, 0), dragging: false, px: 0, py: 0 };
  function updateCamera(dt) {
    var k = 1 - Math.exp(-dt * 8.0);
    var px = cam.target.x + cam.dist * Math.cos(cam.pitch) * Math.sin(cam.yaw);
    var py = cam.target.y + cam.dist * Math.sin(cam.pitch);
    var pz = cam.target.z + cam.dist * Math.cos(cam.pitch) * Math.cos(cam.yaw);
    // keep above terrain
    var gh = terrainHeight(px, pz);
    if (py < gh + 0.8) py = gh + 0.8;
    camera.position.set(px, py, pz);
    camera.lookAt(cam.target);
  }
  var canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', function (e) {
    cam.dragging = true; cam.px = e.clientX; cam.py = e.clientY;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!cam.dragging) return;
    var dx = e.clientX - cam.px, dy = e.clientY - cam.py;
    cam.px = e.clientX; cam.py = e.clientY;
    cam.yaw -= dx * 0.0052;
    cam.pitch = clamp(cam.pitch + dy * 0.0045, 0.03, 1.42);
  });
  function endDrag(e) { cam.dragging = false; }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.0011), 8, 38);
  }, { passive: false });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------- boot ----------
  mother.root.position.set(-4.6, terrainHeight(-4.6, 4.8), 4.8);
  calf.root.position.set(-4.6, terrainHeight(-4.6, 4.8), 4.8);
  mother.root.rotation.y = 0.4;
  calf.root.rotation.y = 0.4;
  // initial gait foot positions roughly under bodies
  function initFootPos(animal) {
    var s = animal.isCalf ? wrap(window.__sM(0) - 0.8, PATH_LEN) : window.__sM(0);
    var pt = path.getPointAt(s / PATH_LEN);
    var tan = path.getTangentAt(s / PATH_LEN);
    var yaw = Math.atan2(-tan.z, tan.x);
    var f = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    var l = new THREE.Vector3(-f.z, 0, f.x);
    for (var i = 0; i < animal.legs.length; i++) {
      var leg = animal.legs[i];
      var isHind = leg.isHind;
      var lat = (leg.isHind ? animal.specs.footLateralHind : animal.specs.footLateralFront) * (leg.jointLocal.z >= 0 ? 1 : -1);
      var fwd = animal.specs.footForward;
      var x = pt.x + f.x * fwd + l.x * lat;
      var z = pt.z + f.z * fwd + l.z * lat;
      if (animal.isCalf) { x += l.x * 1.22; z += l.z * 1.22; }
      var y = terrainHeight(x, z) + animal.specs.hoofHeight;
      leg.footPos.set(x, y, z);
      leg.swinging = false; leg.prevP = null; leg.swingT = 0;
    }
  }
  initFootPos(mother);
  initFootPos(calf);
  resetTransient();
  updateScene(0, 0);

  // debug API for automated checks
  window.__giraffe = {
    scene: scene, camera: camera, mother: mother, calf: calf, renderer: renderer,
    update: updateScene, terrainHeight: terrainHeight, path: path, WATER: WATER,
    spec: function () { return { sD: sD, pathLen: PATH_LEN, drinkNeckZ: drinkNeckZ }; }
  };

  var clock = new THREE.Clock();
  var time = 0;
  function animate() {
    requestAnimationFrame(animate);
    var dt = Math.min(clock.getDelta(), 0.05);
    time = (time + dt) % T;
    updateScene(time, dt);
    renderer.render(scene, camera);
  }
  if (typeof requestAnimationFrame !== 'undefined') animate();
})();
