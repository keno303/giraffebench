/* app.js -- procedural savanna waterhole, giraffe cow and calf. All geometry,
   textures and animation generated in code. */
(function () {
'use strict';

var THREE = window.THREE;
var SIM = window.SIM;
var V3 = THREE.Vector3;
var TAU = Math.PI * 2;
var WATER_Y = SIM.WATER.y;

THREE.ColorManagement.enabled = false;

/* ------------------------------------------------------------ utilities */
function rngFactory(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
var clamp = SIM.clamp, lerp = SIM.lerp, smoothstep = SIM.smoothstep;

/* ------------------------------------------------------------ renderer */
var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if ('useLegacyLights' in renderer) renderer.useLegacyLights = true;
document.body.appendChild(renderer.domElement);

var scene = new THREE.Scene();
var camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);
// fov is fitted to the window aspect after the helpers below
scene.fog = new THREE.FogExp2(0xcbc4ac, 0.0092);

/* ---------------------------------------------------------------- sky */
var sunDir = new V3(0.755, 0.643, -0.127).normalize();
var skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    uSunDir: { value: sunDir },
    uSunCol: { value: new V3(1.0, 0.86, 0.62) },
    uTop: { value: new V3(0.29, 0.47, 0.72) },
    uMid: { value: new V3(0.60, 0.70, 0.82) },
    uBot: { value: new V3(0.90, 0.85, 0.74) }
  },
  vertexShader: [
    'varying vec3 vDir;',
    'void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
  ].join('\n'),
  fragmentShader: [
    'uniform vec3 uSunDir, uSunCol, uTop, uMid, uBot;',
    'varying vec3 vDir;',
    'float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }',
    'float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
    '  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }',
    'void main(){',
    '  vec3 d = normalize(vDir);',
    '  float y = d.y;',
    '  vec3 col = mix(uBot, uMid, smoothstep(-0.22, 0.16, y));',
    '  col = mix(col, uTop, smoothstep(0.02, 0.42, y));',
    '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
    '  col += uSunCol * pow(sd, 1400.0) * 3.2;',
    '  col += uSunCol * pow(sd, 9.0) * 0.11;',
    '  if (y > 0.015) {',
    '    vec2 uv = d.xz / (y + 0.30) * 0.62;',
    '    float c = n2(uv*1.5)*0.55 + n2(uv*3.3)*0.29 + n2(uv*6.9)*0.16;',
    '    c = smoothstep(0.50, 0.74, c) * smoothstep(0.015, 0.24, y);',
    '    col = mix(col, vec3(0.97,0.95,0.92), c*0.50);',
    '  }',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n')
});
var sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), skyMat);
sky.frustumCulled = false;
scene.add(sky);

/* -------------------------------------------------------------- lights */
var sun = new THREE.DirectionalLight(0xfff0d8, 1.05);
sun.position.copy(sunDir).multiplyScalar(60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 140;
sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.022;
sun.target.position.set(-5, 0, 3);
scene.add(sun); scene.add(sun.target);

var hemi = new THREE.HemisphereLight(0xbdd2e8, 0x6b5a3c, 0.42);
scene.add(hemi);
scene.add(new THREE.AmbientLight(0x9fb0c0, 0.10));

/* ------------------------------------------------------ canvas textures */
function canvasTex(w, h, draw, repeat) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  var g = c.getContext('2d');
  draw(g, w, h);
  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

/* grass / dirt detail (greyscale multiplier) */
var groundDetail = canvasTex(512, 512, function (g, w, h) {
  var img = g.createImageData(w, h);
  var d = img.data;
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var n = SIM.terrainRaw(x * 0.05, y * 0.05) * 0.5 + 0.5;
      var f = SIM.terrainRaw(x * 0.22 + 31.7, y * 0.22 - 12.3);
      var speck = (Math.random() - 0.5) * 0.10;
      var v = 0.80 + 0.20 * n + 0.13 * f + speck;
      v = Math.max(0, Math.min(1, v));
      var i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}, 55);

/* -------------------------------------------------------------- terrain */
var TERRAIN_SIZE = 190, TERRAIN_SEG = 340;
(function buildTerrain() {
  var geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEG, TERRAIN_SEG);
  geo.rotateX(-Math.PI / 2);
  var pos = geo.attributes.position;
  var col = new Float32Array(pos.count * 3);
  var cDry = new THREE.Color(0xab9764), cGrass = new THREE.Color(0x8a8443),
      cGreen = new THREE.Color(0x5f7137), cMud = new THREE.Color(0x73604a),
      cSand = new THREE.Color(0xb8a87d);
  var tmp = new THREE.Color();
  for (var i = 0; i < pos.count; i++) {
    var x = pos.getX(i), z = pos.getZ(i);
    var h = SIM.terrainHeight(x, z);
    pos.setY(i, h);
    var n1 = SIM.terrainRaw(x * 0.09 + 5.1, z * 0.09 - 8.4) * 0.5 + 0.5;
    var n2 = SIM.terrainRaw(x * 0.28 - 2.7, z * 0.28 + 3.3) * 0.5 + 0.5;
    var d = Math.sqrt(Math.pow(x / SIM.WATER.rx, 2) + Math.pow(z / SIM.WATER.rz, 2));
    var moist = 1 - smoothstep(1.0, 2.4, d);
    tmp.copy(cDry).lerp(cGrass, clamp(n1 * 1.25, 0, 1));
    tmp.lerp(cGreen, moist * 0.42 * (0.5 + 0.5 * n2));
    var shore = 1 - smoothstep(0.0, 0.30, Math.abs(h - WATER_Y));
    tmp.lerp(cMud, shore * 0.55);
    tmp.lerp(cSand, clamp((0.55 - h) * 0.5, 0, 1) * 0.25);
    var v = 0.78 + 0.42 * n2;
    col[i * 3] = tmp.r * v; col[i * 3 + 1] = tmp.g * v; col[i * 3 + 2] = tmp.b * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  var mat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: groundDetail, roughness: 0.97, metalness: 0.0
  });
  var m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.castShadow = false;
  scene.add(m);
})();

/* ---------------------------------------------------------------- water */
var waterDepthTex = (function () {
  var N = 128, data = new Uint8Array(N * N * 4);
  var R = 7.6;
  for (var j = 0; j < N; j++) {
    for (var i = 0; i < N; i++) {
      var x = (i / (N - 1) * 2 - 1) * R, z = (j / (N - 1) * 2 - 1) * R;
      var depth = clamp((WATER_Y - SIM.terrainHeight(x, z)) / 0.75, 0, 1);
      var k = (j * N + i) * 4;
      data[k] = depth * 255; data[k + 1] = 0; data[k + 2] = 0; data[k + 3] = 255;
    }
  }
  var t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.needsUpdate = true;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
})();

var MAX_RIPPLES = 16;
var ripples = [];
for (var ri = 0; ri < MAX_RIPPLES; ri++) ripples.push(new THREE.Vector4(0, 0, -999, 0));
var rippleIdx = 0;
function addRipple(x, z, strength) {
  var r = ripples[rippleIdx];
  r.set(x, z, waterClock, strength);
  rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;
}

var waterUniforms = {
  uTime: { value: 0 },
  uSun: { value: sunDir },
  uSunCol: { value: new V3(1.0, 0.90, 0.72) },
  uCam: { value: new V3() },
  uShallow: { value: new V3(0.36, 0.42, 0.34) },
  uDeep: { value: new V3(0.10, 0.18, 0.19) },
  uSky: { value: new V3(0.62, 0.72, 0.84) },
  uDepth: { value: waterDepthTex },
  uRip: { value: ripples }
};

var waterMat = new THREE.ShaderMaterial({
  uniforms: waterUniforms,
  transparent: true,
  depthWrite: false,
  vertexShader: [
    'varying vec3 vW;',
    'void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp; }'
  ].join('\n'),
  fragmentShader: [
    'uniform float uTime; uniform vec3 uSun, uSunCol, uCam, uShallow, uDeep, uSky;',
    'uniform sampler2D uDepth; uniform vec4 uRip[16];',
    'varying vec3 vW;',
    'float ripH(vec2 p){',
    '  float h = 0.0;',
    '  for (int i = 0; i < 16; i++) {',
    '    vec4 r = uRip[i];',
    '    float age = uTime - r.z;',
    '    if (age < 0.0 || age > 4.5) continue;',
    '    float d = length(p - r.xy);',
    '    float front = age * 1.30;',
    '    float ring = exp(-pow((d - front) / 0.20, 2.0)) * exp(-age * 0.85);',
    '    float centre = exp(-d * 2.6) * exp(-age * 3.2) * 0.6;',
    '    h += (ring * sin((d - front) * 17.0) + centre * sin(age * 19.0 - d * 9.0)) * r.w;',
    '  }',
    '  return h;',
    '}',
    'void main(){',
    '  vec2 p = vW.xz;',
    '  float h0 = ripH(p);',
    '  float hx = ripH(p + vec2(0.05, 0.0));',
    '  float hz = ripH(p + vec2(0.0, 0.05));',
    '  float windX = sin(p.x * 1.55 + uTime * 1.15) * 0.010 + sin(p.y * 2.31 - uTime * 0.83) * 0.007;',
    '  float windZ = cos(p.y * 1.78 - uTime * 1.02) * 0.010 + cos(p.x * 2.05 + uTime * 0.71) * 0.007;',
    '  vec3 N = normalize(vec3(-((hx - h0) / 0.05) * 0.42 - windX, 1.0, -((hz - h0) / 0.05) * 0.42 - windZ));',
    '  vec2 uv = (p + vec2(7.6)) / 15.2;',
    '  float depth = texture2D(uDepth, uv).r;',
    '  vec3 V = normalize(uCam - vW);',
    '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.5);',
    '  vec3 base = mix(uShallow, uDeep, smoothstep(0.02, 0.55, depth));',
    '  vec3 col = mix(base, uSky, fres * 0.66);',
    '  vec3 L = normalize(uSun);',
    '  vec3 Hv = normalize(L + V);',
    '  float sp = pow(max(dot(N, Hv), 0.0), 260.0) * 2.6 + pow(max(dot(N, Hv), 0.0), 26.0) * 0.10;',
    '  col += uSunCol * sp;',
    '  col += vec3(0.86,0.93,0.96) * clamp(abs(h0) * 3.4, 0.0, 1.0) * 0.22;',
    '  float alpha = mix(0.34, 0.93, smoothstep(0.0, 0.30, depth));',
    '  gl_FragColor = vec4(col, alpha);',
    '}'
  ].join('\n')
});
var waterGeo = new THREE.CircleGeometry(7.6, 96);
waterGeo.rotateX(-Math.PI / 2);
var waterMesh = new THREE.Mesh(waterGeo, waterMat);
waterMesh.position.y = WATER_Y;
waterMesh.renderOrder = 2;
scene.add(waterMesh);

/* ------------------------------------------------------------ foliage */
(function vegetation() {
  var rnd = rngFactory(20240711);
  /* grass tufts */
  var bladeGeo = (function () {
    var pos = [], nor = [], uv = [];
    var nBlades = 5;
    for (var b = 0; b < nBlades; b++) {
      var a = (b / nBlades) * TAU + rnd() * 0.6;
      var lean = 0.35 + rnd() * 0.5;
      var hgt = 0.22 + rnd() * 0.34;
      var w = 0.018 + rnd() * 0.012;
      var dx = Math.cos(a), dz = Math.sin(a);
      var px = Math.cos(a + 1.57), pz = Math.sin(a + 1.57);
      var tipx = dx * lean * hgt, tipz = dz * lean * hgt;
      pos.push(-px * w, 0, -pz * w, px * w, 0, pz * w, tipx, hgt, tipz);
      for (var k = 0; k < 3; k++) nor.push(0, 1, 0);
      uv.push(0, 0, 1, 0, 0.5, 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  })();
  var tuftMat = new THREE.MeshStandardMaterial({
    color: 0x8f8a52, roughness: 1.0, side: THREE.DoubleSide
  });
  var COUNT = 3200;
  var inst = new THREE.InstancedMesh(bladeGeo, tuftMat, COUNT);
  var mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3(), pv = new V3();
  var col = new THREE.Color();
  var placed = 0, guard = 0;
  while (placed < COUNT && guard < COUNT * 30) {
    guard++;
    var ang = rnd() * TAU, rad = 3.2 + Math.pow(rnd(), 0.70) * 27;
    var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad * 0.95;
    var h = SIM.terrainHeight(x, z);
    if (h < WATER_Y + 0.06) continue;
    var d = Math.sqrt(Math.pow(x / SIM.WATER.rx, 2) + Math.pow(z / SIM.WATER.rz, 2));
    if (rnd() > clamp(0.20 + 0.85 * (1 - smoothstep(1.1, 2.6, d)), 0, 1)) continue;
    var s = 0.65 + rnd() * 1.0;
    pv.set(x, h, z);
    q.setFromAxisAngle(new V3(0, 1, 0), rnd() * TAU);
    sc.set(s, s * (0.75 + rnd() * 0.6), s);
    mtx.compose(pv, q, sc);
    inst.setMatrixAt(placed, mtx);
    var tint = 0.75 + rnd() * 0.5;
    col.setRGB(0.42 * tint + 0.16, 0.40 * tint + 0.13, 0.20 * tint + 0.05);
    inst.setColorAt(placed, col);
    placed++;
  }
  inst.count = placed;
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);

  /* rocks */
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x8d857a, roughness: 0.95, flatShading: true });
  for (var r = 0; r < 16; r++) {
    var ra = rnd() * TAU, rr = 3.0 + rnd() * 26;
    var rx = Math.cos(ra) * rr, rz = Math.sin(ra) * rr;
    var rh = SIM.terrainHeight(rx, rz);
    if (rh < WATER_Y + 0.02) continue;
    var size = 0.18 + rnd() * 0.55;
    var rg = new THREE.IcosahedronGeometry(size, 1);
    var rp = rg.attributes.position;
    for (var vi = 0; vi < rp.count; vi++) {
      var f = 0.78 + Math.random() * 0.44;
      rp.setXYZ(vi, rp.getX(vi) * f, rp.getY(vi) * f * 0.72, rp.getZ(vi) * f);
    }
    rg.computeVertexNormals();
    var rm = new THREE.Mesh(rg, rockMat);
    rm.position.set(rx, rh - size * 0.25, rz);
    rm.rotation.set(rnd(), rnd() * TAU, rnd());
    rm.castShadow = true; rm.receiveShadow = true;
    scene.add(rm);
  }

  /* low bushes */
  var bushMat = new THREE.MeshStandardMaterial({ color: 0x4a5a2c, roughness: 0.95, flatShading: true });
  for (var bi = 0; bi < 26; bi++) {
    var ba = rnd() * TAU, br = 4.6 + rnd() * 14;
    var bx = Math.cos(ba) * br, bz = Math.sin(ba) * br * 0.9;
    var bh = SIM.terrainHeight(bx, bz);
    if (bh < WATER_Y + 0.05) continue;
    var bg2 = new THREE.Group();
    var nb = 2 + Math.floor(rnd() * 3);
    for (var k2 = 0; k2 < nb; k2++) {
      var bl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.30 + rnd() * 0.35, 1), bushMat);
      bl.position.set((rnd() - 0.5) * 0.7, 0.18 + rnd() * 0.35, (rnd() - 0.5) * 0.7);
      bl.scale.set(1, 0.72 + rnd() * 0.4, 1);
      bl.castShadow = true; bl.receiveShadow = true;
      bg2.add(bl);
    }
    bg2.position.set(bx, bh, bz);
    scene.add(bg2);
  }

  /* acacia trees */
  var barkMat = new THREE.MeshStandardMaterial({ color: 0x554636, roughness: 0.95 });
  var leafMat = new THREE.MeshStandardMaterial({ color: 0x53602c, roughness: 0.9, flatShading: true });
  var trees = [[-19, -13, 1.15], [17, -16, 0.95], [22, 11, 1.05], [-24, 12, 0.85]];
  trees.forEach(function (tr) {
    var tx = tr[0], tz = tr[1], ts = tr[2];
    var th = SIM.terrainHeight(tx, tz);
    var grp = new THREE.Group();
    grp.position.set(tx, th, tz);
    /* trunk: a few segments with a lean */
    var trunkH = 3.4 * ts;
    var seg = 6, prev = new V3(0, 0, 0), lean = 0.35 * ts;
    for (var i = 1; i <= seg; i++) {
      var t0 = (i - 1) / seg, t1 = i / seg;
      var p0 = new V3(Math.sin(t0 * 1.2) * lean * t0, trunkH * t0, Math.cos(t0 * 0.8) * lean * 0.4 * t0);
      var p1 = new V3(Math.sin(t1 * 1.2) * lean * t1, trunkH * t1, Math.cos(t1 * 0.8) * lean * 0.4 * t1);
      var dir = p1.clone().sub(p0);
      var len = dir.length();
      var cyl = new THREE.Mesh(new THREE.CylinderGeometry((0.22 - 0.13 * t1) * ts, (0.24 - 0.13 * t0) * ts, len, 7), barkMat);
      cyl.position.copy(p0).add(dir.clone().multiplyScalar(0.5));
      cyl.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir.normalize());
      cyl.castShadow = true;
      grp.add(cyl);
      prev = p1;
    }
    /* flat umbrella canopy */
    for (var b = 0; b < 5; b++) {
      var ang2 = (b / 5) * TAU + 0.4;
      var rr2 = 1.5 * ts + Math.random() * 0.9 * ts;
      var bl = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0 * ts, 1), leafMat);
      bl.position.set(prev.x + Math.cos(ang2) * rr2 * 0.55, prev.y + 0.35 * ts + Math.random() * 0.3, prev.z + Math.sin(ang2) * rr2 * 0.55);
      bl.scale.set(1.55 * ts, 0.42 * ts, 1.5 * ts);
      bl.castShadow = true;
      grp.add(bl);
    }
    var top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25 * ts, 1), leafMat);
    top.position.copy(prev).add(new V3(0, 0.5 * ts, 0));
    top.scale.set(2.1 * ts, 0.45 * ts, 2.0 * ts);
    top.castShadow = true;
    grp.add(top);
    scene.add(grp);
  });

  /* reeds at the water edge */
  var reedGeo = new THREE.CylinderGeometry(0.008, 0.016, 0.9, 4);
  reedGeo.translate(0, 0.45, 0);
  var reedMat = new THREE.MeshStandardMaterial({ color: 0x6d7a3a, roughness: 1 });
  var reeds = new THREE.InstancedMesh(reedGeo, reedMat, 420);
  var rn = 0;
  for (var i2 = 0; i2 < 4000 && rn < 420; i2++) {
    var a2 = rnd() * TAU;
    var dd = 0.92 + rnd() * 0.22;
    var x2 = SIM.WATER.rx * dd * Math.cos(a2), z2 = SIM.WATER.rz * dd * Math.sin(a2);
    var h2 = SIM.terrainHeight(x2, z2);
    if (h2 > WATER_Y + 0.18 || h2 < WATER_Y - 0.22) continue;
    pv.set(x2, h2, z2);
    q.setFromAxisAngle(new V3(0, 1, 0), rnd() * TAU);
    var s2 = 0.55 + rnd() * 0.9;
    sc.set(1, s2, 1);
    mtx.compose(pv, q, sc);
    reeds.setMatrixAt(rn++, mtx);
  }
  reeds.count = rn;
  reeds.instanceMatrix.needsUpdate = true;
  scene.add(reeds);
})();

/* --------------------------------------------------------- coat texture */
function makeCoat(opts) {
  var S = 1024;
  var c = document.createElement('canvas');
  c.width = c.height = S;
  var g = c.getContext('2d');
  var rnd = rngFactory(opts.seed);
  g.fillStyle = opts.base;
  g.fillRect(0, 0, S, S);

  /* subtle base mottling, generated small and upscaled (cheap) */
  var MS = 128;
  var mc = document.createElement('canvas');
  mc.width = mc.height = MS;
  var mg = mc.getContext('2d');
  var bg = mg.createImageData(MS, MS);
  var bd = bg.data;
  var baseC = new THREE.Color(opts.base);
  for (var y = 0; y < MS; y++) {
    for (var x = 0; x < MS; x++) {
      var n = (SIM.terrainRaw(x * 0.048, y * 0.048) * 0.5 + 0.5);
      var v = 0.90 + n * 0.16;
      var k = (y * MS + x) * 4;
      bd[k] = Math.min(255, baseC.r * 255 * v);
      bd[k + 1] = Math.min(255, baseC.g * 255 * v);
      bd[k + 2] = Math.min(255, baseC.b * 255 * v);
      bd[k + 3] = 255;
    }
  }
  mg.putImageData(bg, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(mc, 0, 0, S, S);

  var cells = opts.cells;
  var cs = S / cells;
  var patch = new THREE.Color(opts.patch);
  function blob(cx, cy, r, fill, rot) {
    var n = 7 + Math.floor(rnd() * 3);
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU + rot;
      var rr = r * (0.80 + rnd() * 0.30);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    g.beginPath();
    for (var j = 0; j < pts.length; j++) {
      var p0 = pts[j], p1 = pts[(j + 1) % pts.length];
      var mx = (p0[0] + p1[0]) * 0.5, my = (p0[1] + p1[1]) * 0.5;
      if (j === 0) g.moveTo(p0[0] + cx, p0[1] + cy);
      g.quadraticCurveTo(mx + cx, my + cy, p1[0] + cx, p1[1] + cy);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  for (var j2 = 0; j2 < cells; j2++) {
    for (var i2 = 0; i2 < cells; i2++) {
      var cx = (i2 + 0.5 + (rnd() - 0.5) * 0.80) * cs;
      var cy = (j2 + 0.5 + (rnd() - 0.5) * 0.80) * cs;
      var r = cs * (0.430 + rnd() * 0.150);
      var rot = rnd() * TAU;
      var shade = 0.80 + rnd() * 0.40;
      var col = patch.clone().multiplyScalar(shade);
      var fill = '#' + col.getHexString();
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          blob(cx + ox * S, cy + oy * S, r, fill, rot);
        }
      }
    }
  }
  /* soft edge pass + fine speckle */
  if (g.filter !== undefined) { /* noop */ }
  var fin = g.getImageData(0, 0, S, S);
  var fd = fin.data;
  for (var yy = 0; yy < S; yy++) {
    for (var xx = 0; xx < S; xx++) {
      var kk = (yy * S + xx) * 4;
      var sp = (rnd() - 0.5) * opts.grain;
      fd[kk] = clamp(fd[kk] + sp * 255, 0, 255);
      fd[kk + 1] = clamp(fd[kk + 1] + sp * 255, 0, 255);
      fd[kk + 2] = clamp(fd[kk + 2] + sp * 255, 0, 255);
    }
  }
  g.putImageData(fin, 0, 0);

  var t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

/* ----------------------------------------------------------- geometry */
var TILE = { adult: 1.05, calf: 0.62 };
var coatTex = {
  adult: makeCoat({ seed: 7, base: '#c2a678', patch: '#6b4326', cells: 8, grain: 0.045 }),
  calf: makeCoat({ seed: 31, base: '#c9ac81', patch: '#7b5330', cells: 11, grain: 0.075 })
};

/* loft along +Z with elliptical rings: sections [z, cy, rx, ry] */
function loftZ(sections, seg, tile, capA, capB, shade) {
  var pos = [], uv = [], idx = [], col = [];
  var rings = sections.length, vAcc = 0;
  for (var i = 0; i < rings; i++) {
    var s = sections[i];
    if (i > 0) vAcc += Math.abs(s[0] - sections[i - 1][0]);
    var circ = Math.PI * (s[2] + s[3]);
    for (var j = 0; j <= seg; j++) {
      var a = (j / seg) * TAU;
      pos.push(Math.cos(a) * s[2], s[1] + Math.sin(a) * s[3], s[0]);
      uv.push((j / seg) * circ / tile, vAcc / tile);
      var sh = shade ? (0.78 + 0.34 * (0.5 - 0.5 * Math.sin(a))) : 1.0;
      col.push(sh, sh, sh);
    }
  }
  var stride = seg + 1;
  for (var i2 = 0; i2 < rings - 1; i2++) {
    for (var j2 = 0; j2 < seg; j2++) {
      var a0 = i2 * stride + j2, b0 = a0 + 1, c0 = a0 + stride, d0 = c0 + 1;
      idx.push(a0, b0, c0, b0, d0, c0);
    }
  }
  function cap(ringIdx, flip) {
    var base = ringIdx * stride;
    var ci = pos.length / 3;
    var s2 = sections[ringIdx];
    pos.push(0, s2[1], s2[0] + (flip ? -0.004 : 0.004));
    uv.push(0.5, 0.5);
    col.push(0.95, 0.95, 0.95);
    for (var j3 = 0; j3 < seg; j3++) {
      if (flip) idx.push(ci, base + j3, base + j3 + 1);
      else idx.push(ci, base + j3 + 1, base + j3);
    }
  }
  if (capA) cap(0, true);
  if (capB) cap(rings - 1, false);
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* tube along +Y from 0..len with radius profile [[t,r],...] */
function limbY(profile, len, seg, tile) {
  var pos = [], uv = [], idx = [], col = [];
  var rings = profile.length;
  for (var i = 0; i < rings; i++) {
    var t = profile[i][0], r = profile[i][1];
    var circ = TAU * r;
    for (var j = 0; j <= seg; j++) {
      var a = (j / seg) * TAU;
      pos.push(Math.cos(a) * r, t * len, Math.sin(a) * r);
      uv.push((j / seg) * circ / tile, t * len / tile);
      col.push(1, 1, 1);
    }
  }
  var stride = seg + 1;
  for (var i2 = 0; i2 < rings - 1; i2++) {
    for (var j2 = 0; j2 < seg; j2++) {
      var a0 = i2 * stride + j2, b0 = a0 + 1, c0 = a0 + stride, d0 = c0 + 1;
      idx.push(a0, b0, c0, b0, d0, c0);
    }
  }
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* -------------------------------------------------------------- giraffe */
var UP = new V3(0, 1, 0);

function setDir(obj, dir, up) {
  var z = dir.clone().normalize();
  var x = new V3().crossVectors(up, z);
  if (x.lengthSq() < 1e-7) x.set(1, 0, 0);
  x.normalize();
  var y = new V3().crossVectors(z, x).normalize();
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

function Giraffe(spec) {
  this.spec = spec;
  this.tile = TILE[spec.name];
  var tile = this.tile;
  var tex = coatTex[spec.name];
  this.matCoat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.0 });
  this.matCoatShaded = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.0, vertexColors: true });
  this.matDark = new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.7 });
  this.matMane = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95, side: THREE.DoubleSide });
  this.matMuzzle = new THREE.MeshStandardMaterial({ color: 0x4b3a2e, roughness: 0.55 });
  this.matEye = new THREE.MeshStandardMaterial({ color: 0x140f0c, roughness: 0.18 });
  this.matHoof = new THREE.MeshStandardMaterial({ color: 0x2e2823, roughness: 0.55 });

  this.group = new THREE.Group();
  scene.add(this.group);

  var self = this;
  function add(mesh, parent) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    (parent || self.group).add(mesh);
    return mesh;
  }

  /* torso */
  this.body = new THREE.Group();
  this.body.matrixAutoUpdate = false;
  this.group.add(this.body);
  var torsoMesh = add(new THREE.Mesh(loftZ(spec.torso, 26, tile, true, true, true), this.matCoatShaded), this.body);
  torsoMesh.name = spec.name + ':torso';

  /* neck: dynamic tube */
  this.neckSegs = 12, this.neckRings = 11;
  this.neckGeo = new THREE.BufferGeometry();
  var npos = new Float32Array((this.neckRings) * (this.neckSegs + 1) * 3);
  var nuv = new Float32Array((this.neckRings) * (this.neckSegs + 1) * 2);
  this.neckGeo.setAttribute('position', new THREE.BufferAttribute(npos, 3));
  this.neckGeo.setAttribute('uv', new THREE.BufferAttribute(nuv, 2));
  var nidx = [];
  for (var i = 0; i < this.neckRings - 1; i++) {
    for (var j = 0; j < this.neckSegs; j++) {
      var a0 = i * (this.neckSegs + 1) + j, b0 = a0 + 1, c0 = a0 + this.neckSegs + 1, d0 = c0 + 1;
      nidx.push(a0, b0, c0, b0, d0, c0);
    }
  }
  this.neckGeo.setIndex(nidx);
  this.neckMesh = add(new THREE.Mesh(this.neckGeo, this.matCoat));
  this.neckMesh.name = spec.name + ':neck';

  /* mane strip */
  this.maneGeo = new THREE.BufferGeometry();
  this.manePos = new Float32Array((this.neckRings) * 2 * 3);
  this.maneGeo.setAttribute('position', new THREE.BufferAttribute(this.manePos, 3));
  var midx = [];
  for (var m = 0; m < this.neckRings - 1; m++) {
    var p0 = m * 2, p1 = p0 + 1, p2 = p0 + 2, p3 = p0 + 3;
    midx.push(p0, p2, p1, p1, p2, p3);
  }
  this.maneGeo.setIndex(midx);
  this.maneMesh = add(new THREE.Mesh(this.maneGeo, this.matMane));
  this.maneMesh.castShadow = false;

  /* head */
  this.head = new THREE.Group();
  this.group.add(this.head);
  var headMesh = add(new THREE.Mesh(loftZ(spec.head, 18, tile, true, true, true), this.matCoatShaded), this.head);
  headMesh.name = spec.name + ':head';
  /* jaw */
  var jaw = [];
  var hl = spec.headLen;
  jaw.push([hl * 0.06, -0.075 * hl, 0.055, 0.030]);
  jaw.push([hl * 0.35, -0.078 * hl, 0.060, 0.036]);
  jaw.push([hl * 0.62, -0.072 * hl, 0.052, 0.030]);
  jaw.push([hl * 0.85, -0.062 * hl, 0.040, 0.022]);
  jaw.push([hl * 0.95, -0.055 * hl, 0.022, 0.012]);
  add(new THREE.Mesh(loftZ(jaw, 12, tile, true, true, true), this.matCoatShaded), this.head);
  /* muzzle */
  var muz = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), this.matMuzzle);
  muz.scale.set(0.052 * (spec.name === 'adult' ? 1 : 1.35), 0.044 * (spec.name === 'adult' ? 1 : 1.35), 0.05);
  muz.position.set(0, -0.036, spec.headLen * 0.955);
  add(muz, this.head);
  /* ears */
  this.ears = [];
  for (var e = 0; e < 2; e++) {
    var sgn = e === 0 ? 1 : -1;
    var eg = new THREE.Group();
    var ear = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), this.matCoat);
    ear.scale.set(spec.earW * 0.62, spec.earW * 0.42, spec.earLen * 0.5);
    ear.position.set(0, 0, spec.earLen * 0.42);
    add(ear, eg);
    eg.position.set(sgn * spec.earW * 0.95, spec.earLen * 0.55, spec.headLen * 0.09);
    eg.rotation.set(-0.5, sgn * -0.5, sgn * 0.55);
    this.head.add(eg);
    this.ears.push(eg);
  }
  /* ossicones */
  for (var o = 0; o < 2; o++) {
    var sg = o === 0 ? 1 : -1;
    var og = new THREE.Group();
    var stalk = new THREE.Mesh(new THREE.CylinderGeometry(spec.ossiR * 0.85, spec.ossiR, spec.ossiLen, 8), this.matCoat);
    stalk.position.y = spec.ossiLen * 0.5;
    add(stalk, og);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(spec.ossiKnob, 10, 8), this.matDark);
    knob.position.y = spec.ossiLen;
    add(knob, og);
    og.position.set(sg * spec.ossiR * 2.4, spec.ossiLen * 0.55, spec.headLen * 0.13);
    og.rotation.z = sg * -0.20;
    og.rotation.x = -0.10;
    this.head.add(og);
  }
  /* eyes */
  for (var ey = 0; ey < 2; ey++) {
    var sy = ey === 0 ? 1 : -1;
    var eye = new THREE.Mesh(new THREE.SphereGeometry(spec.eye, 10, 8), this.matEye);
    eye.position.set(sy * spec.head[2][2] * 0.93, 0.026, spec.headLen * 0.27);
    add(eye, this.head);
  }

  /* legs */
  this.legs = [];
  for (var L = 0; L < 4; L++) {
    var leg = spec.legs[L];
    var obj = { spec: leg };
    var profU = [[0, leg.rTop], [0.12, leg.rTop * 1.04], [0.45, leg.rMid * 1.28], [0.8, leg.rMid * 1.02], [1, leg.rMid]];
    var profL = [[0, leg.rMid * 1.10], [0.18, leg.rMid * 0.94], [0.7, leg.rBot * 1.10], [1, leg.rBot]];
    obj.upper = add(new THREE.Mesh(limbY(profU, leg.L1, 14, tile), this.matCoat));
    obj.upper.name = spec.name + ':legUpper' + L;
    obj.lower = add(new THREE.Mesh(limbY(profL, leg.L2, 14, tile), this.matCoat));
    obj.knee = add(new THREE.Mesh(new THREE.SphereGeometry(leg.rKnee, 12, 10), this.matCoat));
    obj.fet = add(new THREE.Mesh(new THREE.SphereGeometry(leg.rFet, 12, 10), this.matCoat));
    obj.shoulder = add(new THREE.Mesh(new THREE.SphereGeometry(leg.rTop * 1.16, 12, 10), this.matCoat));
    var pasternProf = [[0, leg.rFet * 0.92], [0.5, leg.rFet * 0.78], [1, leg.rFet * 0.86]];
    obj.pastern = add(new THREE.Mesh(limbY(pasternProf, leg.fet - leg.hoof, 10, tile), this.matCoat));
    obj.hoof = add(new THREE.Mesh(limbY([[0, leg.hoof * 0.92], [0.55, leg.hoof * 1.06], [1, leg.hoof * 0.98]], leg.hoof, 12, tile), this.matHoof));
    obj.hoof.name = spec.name + ':hoof' + L;
    this.legs.push(obj);
  }

  /* tail */
  this.tailRings = 7;
  this.tailGeo = new THREE.BufferGeometry();
  this.tailPos = new Float32Array(this.tailRings * 7 * 3);
  this.tailGeo.setAttribute('position', new THREE.BufferAttribute(this.tailPos, 3));
  var tidx = [];
  for (var ti = 0; ti < this.tailRings - 1; ti++) {
    for (var tj = 0; tj < 6; tj++) {
      var t0 = ti * 7 + tj, t1 = t0 + 1, t2 = t0 + 7, t3 = t2 + 1;
      tidx.push(t0, t1, t2, t1, t3, t2);
    }
  }
  this.tailGeo.setIndex(tidx);
  this.tailMesh = add(new THREE.Mesh(this.tailGeo, this.matCoat));
  this.tailMesh.castShadow = false;
  this.tuft = add(new THREE.Mesh(new THREE.SphereGeometry(spec.tailR * 1.9, 10, 8), this.matMane));
  this.tuft.scale.set(1, 2.1, 1);
}

Giraffe.prototype.update = function (sol, time) {
  var spec = this.spec;
  var bm = sol.bodyMatrix;

  this.body.matrix.copy(bm);
  this.body.matrixWorldNeedsUpdate = true;

  /* ---- neck tube ---- */
  var pts = sol.neck.points;
  var R = spec.neckR;
  var upW = new V3(0, 1, 0).applyMatrix4(new THREE.Matrix4().extractRotation(bm)).normalize();
  var yaw = sol.pose.yaw;
  var side = new V3(Math.cos(yaw), 0, -Math.sin(yaw)).normalize();
  var pos = this.neckGeo.attributes.position.array;
  var uv = this.neckGeo.attributes.uv.array;
  var k = 0, ku = 0, vAcc = 0;
  var prevP = null;
  var dorsal = new V3(), tang = new V3(), e1 = new V3(), e2 = new V3();
  var dorsalPts = [];
  for (var i = 0; i < this.neckRings; i++) {
    var idx = Math.min(pts.length - 1, Math.round(i * (pts.length - 1) / (this.neckRings - 1)));
    var p = pts[idx];
    var i0 = Math.max(0, idx - 1), i1 = Math.min(pts.length - 1, idx + 1);
    tang.copy(pts[i1]).sub(pts[i0]).normalize();
    dorsal.crossVectors(tang, side).normalize();
    if (dorsal.lengthSq() < 1e-6) dorsal.copy(upW);
    e1.copy(dorsal);
    e2.crossVectors(tang, e1).normalize();
    var r = R[Math.min(R.length - 1, Math.round(i * (R.length - 1) / (this.neckRings - 1)))];
    if (prevP) vAcc += p.distanceTo(prevP);
    var circ = TAU * r;
    for (var j = 0; j <= this.neckSegs; j++) {
      var a = (j / this.neckSegs) * TAU;
      var ca = Math.cos(a), sa = Math.sin(a);
      pos[k++] = p.x + (e1.x * ca + e2.x * sa) * r;
      pos[k++] = p.y + (e1.y * ca + e2.y * sa) * r;
      pos[k++] = p.z + (e1.z * ca + e2.z * sa) * r;
      uv[ku++] = (j / this.neckSegs) * circ / this.tile;
      uv[ku++] = vAcc / this.tile;
    }
    dorsalPts.push({ p: p.clone(), e1: e1.clone(), r: r });
    prevP = p;
  }
  this.neckGeo.attributes.position.needsUpdate = true;
  this.neckGeo.attributes.uv.needsUpdate = true;
  this.neckGeo.computeVertexNormals();

  /* ---- mane ---- */
  var mp = this.manePos;
  var mh = (spec.name === 'adult' ? 0.055 : 0.032);
  for (var mi = 0; mi < this.neckRings; mi++) {
    var dp = dorsalPts[mi];
    var inner = dp.p.clone().add(dp.e1.clone().multiplyScalar(dp.r * 0.92));
    var outer = dp.p.clone().add(dp.e1.clone().multiplyScalar(dp.r + mh));
    mp[mi * 6 + 0] = inner.x; mp[mi * 6 + 1] = inner.y; mp[mi * 6 + 2] = inner.z;
    mp[mi * 6 + 3] = outer.x; mp[mi * 6 + 4] = outer.y; mp[mi * 6 + 5] = outer.z;
  }
  this.maneGeo.attributes.position.needsUpdate = true;
  this.maneGeo.computeVertexNormals();

  /* ---- head ---- */
  this.head.position.copy(sol.neck.headBase);
  setDir(this.head, sol.neck.headDir, upW);
  var flick = Math.sin(time * 3.1 + (spec.name === 'adult' ? 0 : 1.7)) * 0.10;
  var flick2 = Math.sin(time * 2.3 + 0.9) * 0.07;
  this.ears[0].rotation.z = 0.55 + flick;
  this.ears[1].rotation.z = -0.55 - flick2;
  this.ears[0].rotation.x = -0.5 + flick2 * 0.6;
  this.ears[1].rotation.x = -0.5 + flick * 0.6;

  /* ---- legs ---- */
  var gy = 0;
  for (var li = 0; li < 4; li++) {
    var L = sol.legs[li];
    var o = this.legs[li];
    var legSpec = L.leg;
    var dU = L.knee.clone().sub(L.shoulder);
    var lenU = dU.length();
    o.upper.position.copy(L.shoulder);
    o.upper.quaternion.setFromUnitVectors(UP, dU.clone().normalize());
    o.upper.scale.set(1, lenU / legSpec.L1, 1);

    var dL = L.ankle.clone().sub(L.knee);
    var lenL = dL.length();
    o.lower.position.copy(L.knee);
    o.lower.quaternion.setFromUnitVectors(UP, dL.clone().normalize());
    o.lower.scale.set(1, lenL / legSpec.L2, 1);

    o.knee.position.copy(L.knee);
    o.fet.position.copy(L.ankle);
    o.shoulder.position.copy(L.shoulder);

    var fwdF = new V3(Math.sin(L.footYaw), 0, Math.cos(L.footYaw));
    var hoofTop = L.foot.clone().add(new V3(0, legSpec.hoof, 0));
    var dP = hoofTop.clone().sub(L.ankle);
    var lenP = dP.length();
    if (lenP > 1e-4) {
      o.pastern.position.copy(L.ankle);
      o.pastern.quaternion.setFromUnitVectors(UP, dP.clone().normalize());
      o.pastern.scale.set(1, lenP / Math.max(0.01, legSpec.fet - legSpec.hoof), 1);
    }
    o.hoof.position.copy(L.foot);
    o.hoof.quaternion.setFromAxisAngle(UP, L.footYaw);
    /* slight hoof tilt following the ground normal */
    var nrm = SIM.terrainNormal(L.foot.x, L.foot.z);
    var tiltQ = new THREE.Quaternion().setFromUnitVectors(UP, nrm);
    o.hoof.quaternion.premultiply(tiltQ);
  }

  /* ---- tail ---- */
  var tp = this.tailPos;
  var tpts = sol.tail;
  var tailUp = upW;
  for (var ti = 0; ti < this.tailRings; ti++) {
    var idxT = Math.min(tpts.length - 1, ti);
    var pc = tpts[idxT];
    var nxt = tpts[Math.min(tpts.length - 1, idxT + 1)];
    var prv = tpts[Math.max(0, idxT - 1)];
    var tg = nxt.clone().sub(prv).normalize();
    var rr = spec.tailR * (1 - 0.45 * (ti / (this.tailRings - 1)));
    var b1 = new V3().crossVectors(tg, tailUp).normalize();
    if (b1.lengthSq() < 1e-6) b1.set(1, 0, 0);
    var b2 = new V3().crossVectors(b1, tg).normalize();
    for (var tj = 0; tj < 7; tj++) {
      var a2 = (tj / 7) * TAU;
      var o2 = (ti * 7 + tj) * 3;
      tp[o2] = pc.x + (b1.x * Math.cos(a2) + b2.x * Math.sin(a2)) * rr;
      tp[o2 + 1] = pc.y + (b1.y * Math.cos(a2) + b2.y * Math.sin(a2)) * rr;
      tp[o2 + 2] = pc.z + (b1.z * Math.cos(a2) + b2.z * Math.sin(a2)) * rr;
    }
  }
  this.tailGeo.attributes.position.needsUpdate = true;
  this.tailGeo.computeVertexNormals();
  this.tuft.position.copy(tpts[tpts.length - 1]);
  this.tuft.quaternion.setFromUnitVectors(UP, tpts[tpts.length - 1].clone().sub(tpts[tpts.length - 3]).normalize());
};

var mother = new Giraffe(SIM.ADULT);
var calf = new Giraffe(SIM.CALF);

/* ---------------------------------------------------------------- drips */
var MAX_DRIPS = 70;
var dripPos = new Float32Array(MAX_DRIPS * 3);
var dripSize = new Float32Array(MAX_DRIPS);
var drips = [];
for (var di = 0; di < MAX_DRIPS; di++) {
  drips.push({ alive: false, p: new V3(), v: new V3(), life: 0 });
  dripPos[di * 3 + 1] = -999;
}
var dripGeo = new THREE.BufferGeometry();
dripGeo.setAttribute('position', new THREE.BufferAttribute(dripPos, 3));
dripGeo.setAttribute('aSize', new THREE.BufferAttribute(dripSize, 1));
var dripMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {},
  vertexShader: [
    'attribute float aSize; varying float vS;',
    'void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);',
    '  gl_PointSize = aSize * (620.0 / max(1.0, -mv.z));',
    '  gl_Position = projectionMatrix * mv; vS = aSize; }'
  ].join('\n'),
  fragmentShader: [
    'varying float vS;',
    'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d);',
    '  if (r > 0.5) discard;',
    '  float a = smoothstep(0.5, 0.12, r);',
    '  vec3 c = mix(vec3(0.62,0.72,0.74), vec3(1.0,1.0,1.0), smoothstep(0.5, 0.05, r));',
    '  gl_FragColor = vec4(c, a * 0.9); }'
  ].join('\n')
});
var dripPoints = new THREE.Points(dripGeo, dripMat);
dripPoints.frustumCulled = false;
dripPoints.renderOrder = 3;
scene.add(dripPoints);

var splashGeo = new THREE.BufferGeometry();
var MAX_SPLASH = 90;
var splashPos = new Float32Array(MAX_SPLASH * 3);
var splashSize = new Float32Array(MAX_SPLASH);
var splashes = [];
for (var si = 0; si < MAX_SPLASH; si++) {
  splashes.push({ alive: false, p: new V3(), v: new V3(), life: 0 });
  splashPos[si * 3 + 1] = -999;
}
splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
splashGeo.setAttribute('aSize', new THREE.BufferAttribute(splashSize, 1));
var splashPoints = new THREE.Points(splashGeo, dripMat.clone());
splashPoints.frustumCulled = false;
splashPoints.renderOrder = 3;
scene.add(splashPoints);

function spawnDrip(p, spread, upv) {
  for (var i = 0; i < MAX_DRIPS; i++) {
    var d = drips[i];
    if (!d.alive) {
      d.alive = true;
      d.p.copy(p);
      d.v.set((Math.random() - 0.5) * spread, -0.2 - Math.random() * 0.5 + (upv || 0), (Math.random() - 0.5) * spread);
      d.life = 0;
      dripSize[i] = 0.048 + Math.random() * 0.032;
      return;
    }
  }
}
function spawnSplash(p, n) {
  for (var k = 0; k < n; k++) {
    for (var i = 0; i < MAX_SPLASH; i++) {
      var d = splashes[i];
      if (!d.alive) {
        d.alive = true;
        d.p.copy(p);
        var a = Math.random() * TAU, r = Math.random() * 0.55;
        d.v.set(Math.cos(a) * r, 0.55 + Math.random() * 0.65, Math.sin(a) * r);
        d.life = 0;
        splashSize[i] = 0.028 + Math.random() * 0.026;
        break;
      }
    }
  }
}

/* -------------------------------------------------------------- camera */
var cam = {
  target: new V3(-3.85, 1.62, 2.28),
  az: 0.95, el: 0.075, dist: 10.6,
  azT: 0.95, elT: 0.075, distT: 10.6,
  drag: false, px: 0, py: 0, idle: true, idleT: 0, az0: 0.95, el0: 0.075
};
function applyCamera() {
  cam.az = lerp(cam.az, cam.azT, 0.16);
  cam.el = lerp(cam.el, cam.elT, 0.16);
  cam.dist = lerp(cam.dist, cam.distT, 0.12);
  var ce = Math.cos(cam.el), se = Math.sin(cam.el);
  camera.position.set(
    cam.target.x + Math.sin(cam.az) * ce * cam.dist,
    cam.target.y + se * cam.dist,
    cam.target.z + Math.cos(cam.az) * ce * cam.dist
  );
  if (camera.position.y < SIM.terrainHeight(camera.position.x, camera.position.z) + 0.6) {
    camera.position.y = SIM.terrainHeight(camera.position.x, camera.position.z) + 0.6;
  }
  camera.lookAt(cam.target);
}
var el = renderer.domElement;
el.addEventListener('pointerdown', function (e) {
  cam.drag = true; cam.px = e.clientX; cam.py = e.clientY; cam.idle = false;
  el.setPointerCapture(e.pointerId);
});
el.addEventListener('pointermove', function (e) {
  if (!cam.drag) return;
  var dx = e.clientX - cam.px, dy = e.clientY - cam.py;
  cam.px = e.clientX; cam.py = e.clientY;
  cam.azT -= dx * 0.006;
  cam.elT = clamp(cam.elT + dy * 0.005, -0.12, 1.15);
});
el.addEventListener('pointerup', function (e) {
  cam.drag = false;
  try { el.releasePointerCapture(e.pointerId); } catch (err) {}
});
el.addEventListener('wheel', function (e) {
  e.preventDefault();
  cam.distT = clamp(cam.distT * (1 + Math.sign(e.deltaY) * 0.09), 5, 46);
  cam.idle = false;
}, { passive: false });
el.addEventListener('contextmenu', function (e) { e.preventDefault(); });

/* ------------------------------------------------------------- runtime */
var clock = 0;
var waterClock = 0;
var tStart = performance.now();
var frozen = null;
(function () {
  var m = /[?&]t=([0-9.]+)/.exec(location.search);
  if (m) frozen = parseFloat(m[1]);
})();

var wasUnderWater = { mother: false, calf: false };
var dripBurst = { mother: 0, calf: 0 };
var rippleTimer = { mother: 0, calf: 0 };
var prevFoot = [{}, {}];

function updateDrips(dt) {
  var i;
  for (i = 0; i < MAX_DRIPS; i++) {
    var d = drips[i];
    if (!d.alive) { dripPos[i * 3 + 1] = -999; continue; }
    d.life += dt;
    d.v.y -= 9.8 * dt;
    d.p.addScaledVector(d.v, dt);
    dripPos[i * 3] = d.p.x;
    dripPos[i * 3 + 1] = d.p.y;
    dripPos[i * 3 + 2] = d.p.z;
    var gh = SIM.terrainHeight(d.p.x, d.p.z);
    if (d.p.y < Math.max(gh, WATER_Y) ) {
      if (gh < WATER_Y) {
        addRipple(d.p.x, d.p.z, 0.34);
        spawnSplash(new V3(d.p.x, WATER_Y, d.p.z), 2);
      }
      d.alive = false;
      dripPos[i * 3 + 1] = -999;
    }
    if (d.life > 6) { d.alive = false; dripPos[i * 3 + 1] = -999; }
  }
  dripGeo.attributes.position.needsUpdate = true;
  dripGeo.attributes.aSize.needsUpdate = true;

  for (i = 0; i < MAX_SPLASH; i++) {
    var s = splashes[i];
    if (!s.alive) { splashPos[i * 3 + 1] = -999; continue; }
    s.life += dt;
    s.v.y -= 9.8 * dt;
    s.p.addScaledVector(s.v, dt);
    splashPos[i * 3] = s.p.x;
    splashPos[i * 3 + 1] = s.p.y;
    splashPos[i * 3 + 2] = s.p.z;
    if (s.p.y < WATER_Y || s.life > 2) { s.alive = false; splashPos[i * 3 + 1] = -999; }
  }
  splashGeo.attributes.position.needsUpdate = true;
  splashGeo.attributes.aSize.needsUpdate = true;
}

function update(dt) {
  var t;
  if (frozen !== null) { t = frozen; clock = frozen; }
  else { clock += dt; t = clock % SIM.PERIOD; }
  waterClock += dt;
  waterUniforms.uTime.value = frozen !== null ? frozen : waterClock;

  var s = SIM.solve(t);
  mother.update(s.mother, clock);
  calf.update(s.calf, clock);

  if (cam.idle) {
    cam.idleT += dt;
    cam.azT = cam.az0 + 0.075 * Math.sin(cam.idleT * 0.16);
    cam.elT = cam.el0 + 0.022 * Math.sin(cam.idleT * 0.113);
  }

  /* --- interaction with the water --- */
  ['mother', 'calf'].forEach(function (k) {
    var a = s[k];
    var m = a.neck.muzzle;
    var gh = SIM.terrainHeight(m.x, m.z);
    var overWater = gh < WATER_Y && m.y < WATER_Y + 0.012;
    rippleTimer[k] -= dt;
    if (overWater && rippleTimer[k] <= 0) {
      addRipple(m.x, m.z, k === 'mother' ? 0.55 : 0.40);
      rippleTimer[k] = 0.85;
    }
    /* head lifting out of the water -> water drips from the mouth */
    if (m.y < WATER_Y - 0.004) wasUnderWater[k] = true;
    else if (wasUnderWater[k] && m.y > WATER_Y + 0.05) {
      wasUnderWater[k] = false;
      dripBurst[k] = 1.35;
    }
    if (dripBurst[k] > 0) {
      dripBurst[k] -= dt;
      if (Math.random() < dt * 30) {
        spawnDrip(m.clone().add(new V3((Math.random() - 0.5) * 0.06, -0.05, (Math.random() - 0.5) * 0.06)), 0.22, 0.25);
      }
    }
    /* hooves entering / leaving the water */
    var wi = k === 'mother' ? 0 : 1;
    a.legs.forEach(function (L, li) {
      var inWater = SIM.terrainHeight(L.foot.x, L.foot.z) < WATER_Y - 0.015;
      var prev = prevFoot[wi][li];
      /* hoof lifting out of the shallows -> splash ring */
      if (prev && prev.grounded && !L.grounded && inWater) {
        addRipple(L.foot.x, L.foot.z, 0.40);
        spawnSplash(new V3(L.foot.x, WATER_Y, L.foot.z), 4);
      }
      prevFoot[wi][li] = { grounded: L.grounded, inWater: inWater };
    });
  });

  updateDrips(dt);

  sky.position.copy(camera.position);
  applyCamera();
  waterUniforms.uCam.value.copy(camera.position);
  sun.position.copy(sunDir).multiplyScalar(60).add(new V3(-5, 0, 3));
  sun.target.position.set(-5, 0, 3);
}

function frame(now) {
  var dt = Math.min(0.05, Math.max(0, (now - tStart) / 1000));
  tStart = now;
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function fitFov() {
  var aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  /* keep a constant horizontal field of view on narrow windows */
  var hHalf = Math.atan(Math.tan(21 * Math.PI / 180) * 1.62);
  var v = 2 * Math.atan(Math.tan(hHalf) / aspect) * 180 / Math.PI;
  camera.fov = Math.min(72, Math.max(40, v));
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', function () {
  fitFov();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

fitFov();
applyCamera();
requestAnimationFrame(frame);
window.__scene = { scene: scene, camera: camera, renderer: renderer, cam: cam, mother: mother, calf: calf, SIM: SIM, coatTex: coatTex, ripples: ripples, drips: drips, dripsAll: drips, splashes: splashes,
  update: update, render: function(){ renderer.render(scene, camera); }, getClock: function(){ return clock; } };
})();
