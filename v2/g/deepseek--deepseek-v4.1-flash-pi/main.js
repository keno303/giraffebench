/* ==========================================================================
   Giraffe & calf at a waterhole  -  procedural Three.js scene.
   All geometry, textures, animation generated in code.
   ========================================================================== */
(function () {
'use strict';

var V3 = THREE.Vector3;
var QT = THREE.Quaternion;
var TAU = Math.PI * 2;

// ---------------------------------------------------------------- math utils
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
function wrap(x, L) { x %= L; if (x < 0) x += L; return x; }
function angleLerp(a, b, t) {
  var d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
  return a + d * t;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

var DOWN = new V3(0, -1, 0);
var UP = new V3(0, 1, 0);
var FWD = new V3(1, 0, 0);
var AXIS_Y = new V3(0, 1, 0);
var AXIS_X = new V3(1, 0, 0);
var AXIS_Z = new V3(0, 0, 1);

function qFromTo(from, to) { return new QT().setFromUnitVectors(from, to); }
function quatYPR(yaw, pitch, roll) {
  var qy = new QT().setFromAxisAngle(AXIS_Y, yaw);
  var qx = new QT().setFromAxisAngle(AXIS_X, pitch);
  var qz = new QT().setFromAxisAngle(AXIS_Z, roll);
  return qy.multiply(qx).multiply(qz);
}

// Two-bone IK solved in a common parent frame. Returns directions + joint pos.
function twoBoneIK(rootPos, target, a, b, pole) {
  var d = new V3().subVectors(target, rootPos);
  var L = d.length();
  var maxL = a + b - 1e-4, minL = Math.abs(a - b) + 1e-4;
  if (L > maxL) { d.multiplyScalar(maxL / L); L = maxL; }
  else if (L < minL) { if (L < 1e-5) d.set(0, -1, 0); else d.multiplyScalar(minL / L); L = minL; }
  var dir = d.clone().normalize();
  var effTarget = rootPos.clone().addScaledVector(dir, L);
  var cosH = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1);
  var ang = Math.acos(cosH);
  var p = pole.clone();
  p.addScaledVector(dir, -p.dot(dir));
  if (p.lengthSq() < 1e-8) { p.set(0, 0, 1).addScaledVector(dir, -dir.z); if (p.lengthSq() < 1e-8) p.set(1, 0, 0); }
  p.normalize();
  var upperDir = dir.clone().multiplyScalar(Math.cos(ang)).addScaledVector(p, Math.sin(ang)).normalize();
  var knee = rootPos.clone().addScaledVector(upperDir, a);
  var lowerDir = effTarget.clone().sub(knee).normalize();
  return { upperDir: upperDir, lowerDir: lowerDir, knee: knee, effTarget: effTarget, L: L };
}

// ------------------------------------------------------------------ terrain
var WATER_LEVEL = -0.80;
function groundHeight(x, z) {
  var r = Math.sqrt(x * x + z * z);
  var basin = -1.2 * Math.exp(-(r * r) / (2 * 7.0 * 7.0));
  var und = 0.10 * Math.sin(x * 0.35 + 1.3) * Math.cos(z * 0.31 - 0.7)
          + 0.06 * Math.sin((x * 0.7 + z * 0.5) + 2.0)
          + 0.035 * Math.sin(x * 1.3 - z * 1.1);
  var hf = smoothstep(10, 60, r);
  var hills = hf * (1.4 * Math.sin(x * 0.05 + 1.0) * Math.cos(z * 0.045 - 0.4)
                  + 0.7 * Math.sin((x + z) * 0.03));
  return basin + und + hills;
}
function gradX(x, z) { var e = 0.7; return (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e); }
function gradZ(x, z) { var e = 0.7; return (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e); }

// ------------------------------------------------------------------- canvas
function makeCoatTexture(opt) {
  var S = opt.size || 1024;
  var cv = document.createElement('canvas'); cv.width = cv.height = S;
  var ctx = cv.getContext('2d');
  var rnd = mulberry32(opt.seed);
  ctx.fillStyle = opt.base; ctx.fillRect(0, 0, S, S);
  // soft mottling
  for (var i = 0; i < 2000; i++) {
    ctx.globalAlpha = 0.04 + rnd() * 0.05;
    ctx.fillStyle = rnd() < 0.5 ? opt.mottleA : opt.mottleB;
    var x = rnd() * S, y = rnd() * S, r = 3 + rnd() * 16;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // patches on a jittered grid (drawn with wrap-around so seams are hidden)
  var grid = opt.grid, cell = S / grid;
  function drawPatch(cx, cy, R, col) {
    var n = 7 + (rnd() * 5 | 0);
    ctx.beginPath();
    var start = rnd() * TAU;
    for (var k = 0; k < n; k++) {
      var a = start + k / n * TAU;
      var rr = R * (0.58 + rnd() * 0.55);
      var px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  }
  for (var gi = 0; gi < grid; gi++) for (var gj = 0; gj < grid; gj++) {
    var cx0 = (gi + 0.5 + (rnd() - 0.5) * 0.55) * cell;
    var cy0 = (gj + 0.5 + (rnd() - 0.5) * 0.55) * cell;
    var R = cell * opt.patchScale * (0.6 + rnd() * 0.55);
    var col = opt.patches[(rnd() * opt.patches.length) | 0];
    for (var dx = -S; dx <= S; dx += S) for (var dy = -S; dy <= S; dy += S)
      drawPatch(cx0 + dx, cy0 + dy, R, col);
  }
  // faint cream speckle on top of patches
  for (var s = 0; s < 700; s++) {
    ctx.globalAlpha = 0.05 + rnd() * 0.05;
    ctx.fillStyle = opt.base;
    var sx = rnd() * S, sy = rnd() * S, sr = 1 + rnd() * 3;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}

function makeGroundTexture() {
  var S = 1024;
  var cv = document.createElement('canvas'); cv.width = cv.height = S;
  var ctx = cv.getContext('2d');
  var rnd = mulberry32(99173);
  ctx.fillStyle = '#7c7548'; ctx.fillRect(0, 0, S, S);
  // patches of dry grass / dirt / green
  var cols = ['#8a8350', '#6f6a3e', '#9a8f58', '#5f6b3a', '#8b7a4a', '#a4945f', '#6b5f38'];
  for (var i = 0; i < 2600; i++) {
    ctx.globalAlpha = 0.12 + rnd() * 0.22;
    ctx.fillStyle = cols[(rnd() * cols.length) | 0];
    var x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 55;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + rnd() * 0.8), rnd() * TAU, 0, TAU);
    ctx.fill();
  }
  // grass strokes
  ctx.globalAlpha = 0.35;
  for (var g = 0; g < 5000; g++) {
    var gx = rnd() * S, gy = rnd() * S, len = 3 + rnd() * 10;
    ctx.strokeStyle = rnd() < 0.5 ? '#5c6a34' : '#7d763f';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + (rnd() - 0.5) * 4, gy - len); ctx.stroke();
  }
  // pebbles
  ctx.globalAlpha = 0.5;
  for (var p = 0; p < 900; p++) {
    ctx.fillStyle = rnd() < 0.5 ? '#9a927e' : '#6e685a';
    var px = rnd() * S, py = rnd() * S, pr = 1 + rnd() * 4;
    ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  var tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = 8;
  return tex;
}

// --------------------------------------------------------------- renderer
var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

var scene = new THREE.Scene();
var fogColor = new THREE.Color(0xcadcea);
scene.fog = new THREE.Fog(fogColor, 42, 200);
renderer.setClearColor(fogColor, 1);

var camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 2000);

// --------------------------------------------------------------- lighting
var hemi = new THREE.HemisphereLight(0xcfe2f2, 0x5b543c, 0.62);
scene.add(hemi);

var sunDir = new V3(0.52, 0.74, 0.42).normalize();
var sun = new THREE.DirectionalLight(0xfff2dc, 1.02);
sun.position.copy(sunDir).multiplyScalar(40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 110;
sun.shadow.camera.left = -26;
sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26;
sun.shadow.camera.bottom = -26;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

var fill = new THREE.DirectionalLight(0xbcd0e6, 0.22);
fill.position.set(-30, 18, -22);
scene.add(fill);

// ----------------------------------------------------------------- sky dome
(function () {
  var skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3f7fce) },
      midColor: { value: new THREE.Color(0x9ec6e6) },
      botColor: { value: new THREE.Color(0xd8d2b8) },
      sunDir: { value: sunDir.clone() }
    },
    vertexShader: [
      'varying vec3 vDir;',
      'void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vDir;',
      'uniform vec3 topColor, midColor, botColor, sunDir;',
      'void main(){',
      '  float h = vDir.y;',
      '  vec3 col = mix(midColor, topColor, smoothstep(0.0, 0.65, h));',
      '  col = mix(botColor, col, smoothstep(-0.22, 0.06, h));',
      '  float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);',
      '  col += vec3(1.0, 0.86, 0.6) * pow(s, 220.0) * 0.9;',
      '  col += vec3(1.0, 0.8, 0.55) * pow(s, 6.0) * 0.10;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  });
  var sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
})();

// ------------------------------------------------------------------ ground
(function () {
  var geo = new THREE.PlaneGeometry(220, 220, 240, 240);
  geo.rotateX(-Math.PI / 2);
  var pos = geo.attributes.position;
  var colors = new Float32Array(pos.count * 3);
  var cA = new THREE.Color(0x6f6a40), cB = new THREE.Color(0x8c8656), cW = new THREE.Color(0x6f7350);
  for (var i = 0; i < pos.count; i++) {
    var x = pos.getX(i), z = pos.getZ(i);
    var y = groundHeight(x, z);
    pos.setY(i, y);
    var r = Math.sqrt(x * x + z * z);
    var wet = smoothstep(7.5, 6.1, r);                 // darker near the water
    var t = 0.5 + 0.5 * Math.sin(x * 0.4) * Math.cos(z * 0.37);
    var c = cA.clone().lerp(cB, t).lerp(cW, wet * 0.7);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  var tex = makeGroundTexture();
  tex.repeat.set(30, 30);
  var mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.96, metalness: 0.0 });
  var ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  scene.add(ground);
})();

// -------------------------------------------------------------------- water
var waterUniforms = {
  uTime: { value: 0 },
  uCamPos: { value: new V3() },
  uSunDir: { value: sunDir.clone() },
  uDeep: { value: new THREE.Color(0x1e4a52) },
  uShallow: { value: new THREE.Color(0x4a7a6e) },
  uSky: { value: new THREE.Color(0x9fc8e6) },
  uFogCol: { value: fogColor.clone() },
  uFogNear: { value: 42 },
  uFogFar: { value: 200 },
  uRipples: { value: (function () { var a = []; for (var i = 0; i < 8; i++) a.push(new THREE.Vector4(0, 0, -1000, 0)); return a; })() }
};
(function () {
  var geo = new THREE.PlaneGeometry(18, 18, 160, 160);
  geo.rotateX(-Math.PI / 2);
  var mat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: [
      'uniform float uTime;',
      'uniform vec4 uRipples[8];',
      'varying vec3 vWorld;',
      'varying vec3 vNormal;',
      'varying float vGlow;',
      'float baseWaves(vec2 p){',
      '  float t=uTime;',
      '  float h=0.0;',
      '  h += 0.020*sin(p.x*1.6 + t*0.9);',
      '  h += 0.016*sin(p.y*2.1 - t*1.1);',
      '  h += 0.010*sin((p.x+p.y)*3.1 + t*1.6);',
      '  h += 0.007*sin((p.x-p.y*0.7)*4.3 - t*2.1);',
      '  return h;',
      '}',
      'float rippleH(vec2 p, out float glow){',
      '  float t=uTime; glow=0.0; float h=0.0;',
      '  for(int i=0;i<8;i++){',
      '    vec4 rp=uRipples[i];',
      '    float age=t-rp.z;',
      '    if(rp.w>0.001 && age>0.0 && age<5.0){',
      '      float dist=distance(p,rp.xy);',
      '      float front=age*1.15;',
      '      float d=dist-front;',
      '      float env=exp(-age*0.8)*exp(-(d*d)*2.4);',
      '      h += rp.w*env*cos(d*6.0)*0.16;',
      '      glow += rp.w*env;',
      '    }',
      '  }',
      '  return h;',
      '}',
      'float heightAt(vec2 p, out float glow){ return baseWaves(p) + rippleH(p, glow); }',
      'void main(){',
      '  vec3 p = position;',
      '  float e=0.20; float gl, gl2;',
      '  float hL=heightAt(p.xz+vec2(-e,0.0),gl2);',
      '  float hR=heightAt(p.xz+vec2( e,0.0),gl2);',
      '  float hD=heightAt(p.xz+vec2(0.0,-e),gl2);',
      '  float hU=heightAt(p.xz+vec2(0.0, e),gl2);',
      '  float h =heightAt(p.xz,gl);',
      '  p.y += h;',
      '  vNormal = normalize(vec3(-(hR-hL)/(2.0*e), 1.0, -(hU-hD)/(2.0*e)));',
      '  vGlow = gl;',
      '  vec4 wp = modelMatrix * vec4(p,1.0);',
      '  vWorld = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uCamPos, uSunDir, uDeep, uShallow, uSky, uFogCol;',
      'uniform float uFogNear, uFogFar;',
      'varying vec3 vWorld; varying vec3 vNormal; varying float vGlow;',
      'void main(){',
      '  vec3 N = normalize(vNormal);',
      '  vec3 V = normalize(uCamPos - vWorld);',
      '  float fres = pow(1.0 - clamp(dot(N,V),0.0,1.0), 3.0);',
      '  vec3 base = mix(uDeep, uShallow, 0.55);',
      '  vec3 col = mix(base, uSky, 0.20 + 0.62*fres);',
      '  vec3 H = normalize(normalize(uSunDir) + V);',
      '  float spec = pow(max(dot(N,H),0.0), 200.0) * 1.1;',
      '  col += vec3(1.0,0.95,0.82) * spec;',
      '  col += vGlow * vec3(0.6,0.8,0.9) * 0.55;',
      '  float alpha = 0.60 + 0.34*fres;',
      '  float dist = distance(uCamPos, vWorld);',
      '  float f = clamp((dist-uFogNear)/(uFogFar-uFogNear),0.0,1.0);',
      '  col = mix(col, uFogCol, f);',
      '  col = pow(clamp(col,0.0,1.0), vec3(0.4545));',
      '  gl_FragColor = vec4(col, alpha);',
      '}'
    ].join('\n')
  });
  var water = new THREE.Mesh(geo, mat);
  water.position.y = WATER_LEVEL;
  water.renderOrder = 2;
  scene.add(water);
})();

// ripple trigger
var rippleIdx = 0;
function triggerRipple(x, z, strength) {
  var r = waterUniforms.uRipples.value[rippleIdx];
  r.set(x, z, waterUniforms.uTime.value, strength);
  rippleIdx = (rippleIdx + 1) % 8;
}

// ------------------------------------------------------------------ props
(function () {
  var rnd = mulberry32(4242);
  var rockMat = new THREE.MeshStandardMaterial({ color: 0x4c4a42, roughness: 1.0, metalness: 0.0, flatShading: true });
  var rockMat2 = new THREE.MeshStandardMaterial({ color: 0x3b3933, roughness: 1.0, metalness: 0.0, flatShading: true });
  for (var i = 0; i < 14; i++) {
    var a = rnd() * TAU, rr = 10 + rnd() * 18;
    var x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    var y = groundHeight(x, z);
    var s = 0.18 + rnd() * 0.42;
    var rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rnd() < 0.5 ? rockMat : rockMat2);
    rock.position.set(x, y + s * 0.35, z);
    rock.rotation.set(rnd() * TAU, rnd() * TAU, rnd() * TAU);
    rock.scale.set(1, 0.6 + rnd() * 0.5, 1);
    rock.castShadow = true; rock.receiveShadow = true;
    scene.add(rock);
  }
  // distant acacia-like trees
  var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4530, roughness: 1.0 });
  var leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x39532a, roughness: 1.0 }),
    new THREE.MeshStandardMaterial({ color: 0x45612f, roughness: 1.0 })
  ];
  for (var tr = 0; tr < 8; tr++) {
    var ta = rnd() * TAU, trr = 24 + rnd() * 32;
    var tx = Math.cos(ta) * trr, tz = Math.sin(ta) * trr;
    var ty = groundHeight(tx, tz);
    var th = 3.5 + rnd() * 2.5;
    var tg = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, th, 6), trunkMat);
    trunk.position.y = th / 2; trunk.castShadow = true; tg.add(trunk);
    var canopyY = th + 0.2;
    var CR = 1.9 + rnd() * 1.3;
    for (var c = 0; c < 4; c++) {
      var cm = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), leafMats[(rnd() * 2) | 0]);
      var ca = rnd() * TAU, cr = rnd() * CR * 0.55;
      cm.position.set(Math.cos(ca) * cr, canopyY + (rnd() - 0.5) * 0.4, Math.sin(ca) * cr);
      cm.scale.set(CR * (0.7 + rnd() * 0.5), 0.30 * CR, CR * (0.7 + rnd() * 0.5));
      cm.castShadow = true; tg.add(cm);
    }
    tg.position.set(tx, ty, tz);
    tg.rotation.y = rnd() * TAU;
    scene.add(tg);
  }
  // grass tufts
  var gMats = [
    new THREE.MeshStandardMaterial({ color: 0x3c4a1c, roughness: 1.0 }),
    new THREE.MeshStandardMaterial({ color: 0x4a5524, roughness: 1.0 }),
    new THREE.MeshStandardMaterial({ color: 0x5c5a2c, roughness: 1.0 })
  ];
  var blade = new THREE.ConeGeometry(0.032, 0.5, 3, 1);
  blade.translate(0, 0.25, 0);
  for (var t = 0; t < 170; t++) {
    var ta = rnd() * TAU, tr = 7.0 + rnd() * 22;
    var tx = Math.cos(ta) * tr, tz = Math.sin(ta) * tr;
    var ty = groundHeight(tx, tz);
    if (ty < WATER_LEVEL + 0.15) continue;
    var tuft = new THREE.Group();
    var n = 3 + (rnd() * 4 | 0);
    for (var b = 0; b < n; b++) {
      var m = new THREE.Mesh(blade, gMats[(rnd() * gMats.length) | 0]);
      m.position.set((rnd() - 0.5) * 0.28, 0, (rnd() - 0.5) * 0.28);
      m.rotation.set((rnd() - 0.5) * 0.5, rnd() * TAU, (rnd() - 0.5) * 0.5);
      var sc = 0.7 + rnd() * 0.9; m.scale.set(sc, sc, sc);
      tuft.add(m);
    }
    tuft.position.set(tx, ty, tz);
    scene.add(tuft);
  }
})();

// -------------------------------------------------------------------- path
var KEY_ORDER = ['FL', 'FR', 'RL', 'RR'];
var pathCurve, PATH_LEN, STRIDE_M, STRIDE_C, DP, YAW_WATER, V_A, V_B;
var CALF_GAP, CALF_STRIDE_C;

(function buildPath() {
  var R = 6.9;
  var pts = [];
  for (var i = 0; i < 12; i++) {
    var a = (144 + i * 30) * Math.PI / 180;
    var rr = R * (1 + 0.04 * Math.sin(3 * a + 0.4));
    pts.push(new V3(rr * Math.cos(a), 0, rr * Math.sin(a)));
  }
  pathCurve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  PATH_LEN = pathCurve.getLength();

  STRIDE_M = PATH_LEN / Math.round(PATH_LEN / 1.8);      // mother gait cycle distance
  STRIDE_C = PATH_LEN / 30;                              // calf gait cycle distance
  DP = Math.round((0.6 * PATH_LEN) / STRIDE_M) * STRIDE_M;

  var stopP = pathCurve.getPointAt(DP / PATH_LEN);
  var inward = new V3(-stopP.x, 0, -stopP.z).normalize();
  YAW_WATER = Math.atan2(-inward.z, inward.x);

  V_A = DP / 9;
  V_B = (PATH_LEN - DP) / 6;

  // calf stop = a multiple of its own cycle, ~3.5m behind
  var j = Math.round((DP - 3.5) / STRIDE_C);
  CALF_GAP = DP - j * STRIDE_C;
})();

function pathPosition(d) {
  var u = wrap(d, PATH_LEN) / PATH_LEN;
  return pathCurve.getPointAt(clamp(u, 0, 1));
}
function pathYaw(d) {
  var u = wrap(d, PATH_LEN) / PATH_LEN;
  var tan = pathCurve.getTangentAt(clamp(u, 0, 1));
  return Math.atan2(-tan.z, tan.x);
}
function signedFromDp(d) {
  var s = wrap(d - DP, PATH_LEN);
  if (s > PATH_LEN / 2) s -= PATH_LEN;
  return s;
}
function yawAt(d) {
  var s = signedFromDp(d);
  var turn = smoothstep(-4.5, -0.6, s) * (1.0 - smoothstep(0.0, 2.2, s));
  return angleLerp(pathYaw(d), YAW_WATER, turn);
}

// --------------------------------------------------------------- animal rig
function scaleUV(geo, su, sv) {
  var uv = geo.attributes.uv;
  for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
}
function cylDown(len, rTop, rBot, seg) {
  var g = new THREE.CylinderGeometry(rTop, rBot, len, seg || 10, 1);
  g.translate(0, -len / 2, 0);
  return g;
}
function cylUp(len, rTop, rBot, seg) {
  var g = new THREE.CylinderGeometry(rTop, rBot, len, seg || 10, 1);
  g.translate(0, len / 2, 0);
  return g;
}

function buildHead(spec, coatMat, lightMat, darkMat, eyeMat) {
  var g = new THREE.Group();
  var L = spec.headLen, R = spec.headR;
  var skull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), coatMat);
  skull.scale.set(L * 0.44, R * 1.05, R * 0.92);
  skull.position.x = L * 0.40; skull.castShadow = true; g.add(skull);
  var muzzle = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), coatMat);
  muzzle.scale.set(L * 0.30, R * 0.70, R * 0.66);
  muzzle.position.x = L * 0.82; muzzle.castShadow = true; g.add(muzzle);
  for (var s = -1; s <= 1; s += 2) {
    var oss = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.11, R * 0.15, spec.ossicone, 8), coatMat);
    oss.position.set(L * 0.30, R * 0.95 + spec.ossicone * 0.5, s * R * 0.30);
    oss.castShadow = true; g.add(oss);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(R * 0.19, 10, 8), darkMat);
    knob.position.set(L * 0.30, R * 0.95 + spec.ossicone, s * R * 0.30); g.add(knob);
    var ear = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), lightMat);
    ear.scale.set(spec.earSize * 0.55, spec.earSize * 0.20, spec.earSize * 0.75);
    ear.position.set(L * 0.20, R * 0.72, s * R * 1.05);
    ear.rotation.z = s * 0.35; ear.rotation.x = s * 0.5;
    ear.castShadow = true; g.add(ear);
    var eye = new THREE.Mesh(new THREE.SphereGeometry(R * 0.16, 10, 8), eyeMat);
    eye.position.set(L * 0.40, R * 0.30, s * R * 0.82); g.add(eye);
    var nos = new THREE.Mesh(new THREE.SphereGeometry(R * 0.06, 8, 6), darkMat);
    nos.position.set(L * 0.99, R * 0.00, s * R * 0.20); g.add(nos);
  }
  var tip = new THREE.Object3D();
  tip.position.set(L * 1.04, -R * 0.06, 0);
  g.add(tip);
  g.userData.muzzle = tip;
  return g;
}

function makeLeg(spec, key, coatMat, lightMat, darkMat) {
  var front = key[0] === 'F', left = key[1] === 'L';
  var side = left ? 1 : -1;
  var hx = front ? spec.hipFrontX : spec.hipRearX;
  var hy = front ? spec.shoulderY : spec.hipY;
  var hz = side * spec.trackZ;

  var hip = new THREE.Group(); hip.position.set(hx, hy, hz);
  var upper = new THREE.Group(); hip.add(upper);
  var ug = cylDown(spec.legUpper, spec.legRTop, spec.legRKnee); scaleUV(ug, 1.5, 2.4);
  var um = new THREE.Mesh(ug, coatMat); um.castShadow = true; upper.add(um);

  var knee = new THREE.Group(); knee.position.y = -spec.legUpper; upper.add(knee);
  var km = new THREE.Mesh(new THREE.SphereGeometry(spec.legRKnee * 1.08, 12, 10), coatMat);
  km.castShadow = true; knee.add(km);

  var lower = new THREE.Group(); knee.add(lower);
  var lg = cylDown(spec.legLower, spec.legRKnee, spec.legRBot); scaleUV(lg, 1.4, 2.2);
  var lm = new THREE.Mesh(lg, lightMat); lm.castShadow = true; lower.add(lm);

  var hoof = new THREE.Group(); hoof.position.y = -spec.legLower; lower.add(hoof);
  var hm = new THREE.Mesh(new THREE.CylinderGeometry(spec.legRBot * 1.22, spec.legRBot * 1.35, spec.hoofH, 10), darkMat);
  hm.position.y = -spec.hoofH * 0.5; hm.castShadow = true; hoof.add(hm);

  return {
    key: key, hip: hip, upper: upper, lower: lower, hoof: hoof,
    upperLen: spec.legUpper, lowerLen: spec.legLower,
    hipX: hx, hipZ: hz, phase: spec.phases[key],
    halfStride: spec.strideCycle * spec.stanceFrac * 0.5,
    pole: front ? new V3(-1, 0, 0) : new V3(1, 0, 0),
    lastCycle: -1
  };
}

function createAnimal(spec) {
  var root = new THREE.Group();
  var coat = spec.texture;
  var coatMat = new THREE.MeshStandardMaterial({ map: coat, roughness: 0.82, metalness: 0.0 });
  var lightMat = new THREE.MeshStandardMaterial({ map: coat, color: 0xccbf9d, roughness: 0.86, metalness: 0.0 });
  var darkMat = new THREE.MeshStandardMaterial({ color: 0x241c14, roughness: 0.55, metalness: 0.0 });
  var eyeMat = new THREE.MeshStandardMaterial({ color: 0x0d0a07, roughness: 0.15, metalness: 0.10 });

  // torso
  var tg = new THREE.SphereGeometry(1, 30, 22); scaleUV(tg, 2.3, 1.0);
  var torso = new THREE.Mesh(tg, coatMat);
  torso.scale.set(spec.torsoScale.x, spec.torsoScale.y, spec.torsoScale.z);
  torso.position.set(spec.torsoCenter.x, spec.torsoCenter.y, spec.torsoCenter.z);
  torso.castShadow = true; torso.receiveShadow = true;
  root.add(torso);
  // shoulder hump
  var hump = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), coatMat);
  hump.scale.set(spec.torsoScale.x * 0.55, spec.torsoScale.y * 0.85, spec.torsoScale.z * 0.92);
  hump.position.set(spec.hipFrontX + 0.12, spec.shoulderY - spec.torsoScale.y * 0.05, 0);
  hump.castShadow = true; root.add(hump);
  // rump
  var rump = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), coatMat);
  rump.scale.set(spec.torsoScale.x * 0.5, spec.torsoScale.y * 0.92, spec.torsoScale.z * 0.98);
  rump.position.set(spec.hipRearX - 0.05, spec.hipY + spec.torsoScale.y * 0.05, 0);
  rump.castShadow = true; root.add(rump);

  // legs
  var legs = {};
  for (var i = 0; i < KEY_ORDER.length; i++) {
    var lg = makeLeg(spec, KEY_ORDER[i], coatMat, lightMat, darkMat);
    legs[KEY_ORDER[i]] = lg;
    root.add(lg.hip);
  }

  // neck
  var neckBase = new THREE.Group();
  neckBase.position.set(spec.neckBase.x, spec.neckBase.y, spec.neckBase.z);
  root.add(neckBase);
  var nbMesh = new THREE.Mesh(new THREE.SphereGeometry(spec.neckR0 * 1.06, 14, 12), coatMat);
  nbMesh.castShadow = true; neckBase.add(nbMesh);

  var neckLower = new THREE.Group(); neckBase.add(neckLower);
  var nlGeo = cylUp(spec.neckL1, spec.neckR1, spec.neckR0, 12); scaleUV(nlGeo, 1.5, 3.0);
  var nlMesh = new THREE.Mesh(nlGeo, coatMat); nlMesh.castShadow = true; neckLower.add(nlMesh);

  var neckMid = new THREE.Group(); neckMid.position.y = spec.neckL1; neckLower.add(neckMid);
  var neckUpper = new THREE.Group(); neckMid.add(neckUpper);
  var nuGeo = cylUp(spec.neckL2, spec.neckR2, spec.neckR1, 12); scaleUV(nuGeo, 1.5, 3.0);
  var nuMesh = new THREE.Mesh(nuGeo, coatMat); nuMesh.castShadow = true; neckUpper.add(nuMesh);

  var headPivot = new THREE.Group(); headPivot.position.y = spec.neckL2; neckUpper.add(headPivot);
  var head = buildHead(spec, coatMat, lightMat, darkMat, eyeMat);
  headPivot.add(head);

  // tail
  var tail = new THREE.Group();
  tail.position.set(spec.hipRearX - 0.12, spec.hipY + spec.torsoScale.y * 0.55, 0);
  root.add(tail);
  var tailSeg = new THREE.Group(); tailSeg.rotation.z = -0.5; tail.add(tailSeg);
  var tlGeo = cylDown(spec.tailLen, spec.legRBot * 0.9, spec.legRBot * 0.6, 8);
  var tlMesh = new THREE.Mesh(tlGeo, coatMat); tlMesh.castShadow = true; tailSeg.add(tlMesh);
  var tuft = new THREE.Mesh(new THREE.SphereGeometry(spec.legRBot * 1.6, 8, 6), darkMat);
  tuft.scale.set(1, 1.8, 1); tuft.position.y = -spec.tailLen; tailSeg.add(tuft);

  return {
    spec: spec, root: root, legs: legs,
    neckBase: neckBase, neckLower: neckLower, neckUpper: neckUpper,
    head: head, muzzle: head.userData.muzzle,
    tailSeg: tailSeg,
    drinkTargetWorld: null, isMother: !!spec.drinksBytes
  };
}

// ----------------------------------------------------------- giraffe specs
function motherSpec(tex) {
  return {
    texture: tex,
    shoulderY: 2.32, hipY: 2.12,
    hipFrontX: 0.80, hipRearX: -0.88, trackZ: 0.44,
    legUpper: 1.25, legLower: 1.18,
    legRTop: 0.20, legRKnee: 0.13, legRBot: 0.085,
    hoofH: 0.14,
    torsoCenter: { x: 0.0, y: 2.42, z: 0 }, torsoScale: { x: 1.24, y: 0.48, z: 0.44 },
    neckBase: { x: 0.96, y: 2.74, z: 0 },
    neckL1: 1.30, neckL2: 1.25,
    neckR0: 0.175, neckR1: 0.145, neckR2: 0.12,
    standNeckOffset: { x: 0.55, y: 2.0 },
    standHeadDir: { x: 1.0, y: -0.12, z: 0 },
    headLen: 0.92, headR: 0.185, ossicone: 0.26, earSize: 0.30,
    tailLen: 0.95,
    phases: { FL: 0.0, FR: 0.5, RL: 0.75, RR: 0.25 },
    stanceFrac: 0.78, strideCycle: STRIDE_M, swingHeight: 0.22,
    drinksBytes: true
  };
}
function calfSpec(tex) {
  return {
    texture: tex,
    shoulderY: 1.20, hipY: 1.08,
    hipFrontX: 0.48, hipRearX: -0.54, trackZ: 0.26,
    legUpper: 0.64, legLower: 0.60,
    legRTop: 0.105, legRKnee: 0.070, legRBot: 0.048,
    hoofH: 0.075,
    torsoCenter: { x: 0.0, y: 1.28, z: 0 }, torsoScale: { x: 0.66, y: 0.33, z: 0.32 },
    neckBase: { x: 0.52, y: 1.44, z: 0 },
    neckL1: 0.55, neckL2: 0.50,
    neckR0: 0.105, neckR1: 0.088, neckR2: 0.072,
    standNeckOffset: { x: 0.26, y: 0.70 },
    standHeadDir: { x: 1.0, y: -0.15, z: 0 },
    headLen: 0.56, headR: 0.145, ossicone: 0.10, earSize: 0.17,
    tailLen: 0.42,
    phases: { FL: 0.0, FR: 0.5, RL: 0.75, RR: 0.25 },
    stanceFrac: 0.78, strideCycle: STRIDE_C, swingHeight: 0.13,
    drinksBytes: false
  };
}

var motherTex = makeCoatTexture({
  seed: 1234, base: '#e9d8ac',
  mottleA: '#d9c79a', mottleB: '#f2e6c2',
  patches: ['#8a5a2c', '#7c4c22', '#94622f'],
  grid: 6, patchScale: 0.86
});
var calfTex = makeCoatTexture({
  seed: 777, base: '#efe2c4',
  mottleA: '#e2d3b0', mottleB: '#f8efd8',
  patches: ['#a1733f', '#946538', '#b1834c'],
  grid: 9, patchScale: 0.72
});

var mother = createAnimal(motherSpec(motherTex));
var calf = createAnimal(calfSpec(calfTex));
scene.add(mother.root);
scene.add(calf.root);
mother.isMother = true;

// mother drinking target (fixed world point)
(function () {
  var stopP = pathPosition(DP);
  var inward = new V3(-stopP.x, 0, -stopP.z).normalize();
  var wr = 5.5;
  var wp = stopP.clone().multiplyScalar(wr / stopP.length());
  wp.y = WATER_LEVEL - 0.03;
  mother.drinkTargetWorld = new V3(wp.x, wp.y + mother.spec.headLen * 0.90, wp.z);
})();

// --------------------------------------------------------- foot placement
function plantPos(A, leg, sd) {
  var bs = pathPosition(sd);
  var yaw = yawAt(sd);
  var lx = leg.hipX + leg.halfStride;
  var lz = leg.hipZ;
  var x = bs.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
  var z = bs.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
  return new V3(x, groundHeight(x, z) + A.spec.hoofH, z);
}
function footTarget(A, key, dist) {
  var leg = A.legs[key];
  var C = A.spec.strideCycle, sf = A.spec.stanceFrac;
  var p = wrap(dist / C + leg.phase, 1);
  if (p < sf) {
    return plantPos(A, leg, dist - p * C);
  }
  var q = (p - sf) / (1 - sf);
  var swingStart = dist - q * (1 - sf) * C;
  var a = plantPos(A, leg, swingStart - sf * C);
  var b = plantPos(A, leg, swingStart + (1 - sf) * C);
  var tt = q * q * (3 - 2 * q);
  var out = a.clone().lerp(b, tt);
  var gy = groundHeight(out.x, out.z) + A.spec.hoofH;
  out.y = Math.max(out.y, gy) + A.spec.swingHeight * Math.sin(Math.PI * q);
  return out;
}

// ----------------------------------------------------------------- posing
function poseAnimal(A, pos, quat, feet, neckTargetWorld, headDirWorld, t) {
  var root = A.root;
  root.position.copy(pos);
  root.quaternion.copy(quat);
  var inv = quat.clone().invert();
  var tmp = new V3();

  for (var i = 0; i < KEY_ORDER.length; i++) {
    var key = KEY_ORDER[i];
    var leg = A.legs[key];
    tmp.copy(feet[key]).sub(pos).applyQuaternion(inv);
    var ik = twoBoneIK(leg.hip.position, tmp, leg.upperLen, leg.lowerLen, leg.pole);
    leg.upper.quaternion.copy(qFromTo(DOWN, ik.upperDir));
    var q1 = leg.upper.quaternion;
    leg.lower.quaternion.copy(q1.clone().invert().multiply(qFromTo(DOWN, ik.lowerDir)));
  }

  var nb = A.neckBase.position;
  tmp.copy(neckTargetWorld).sub(pos).applyQuaternion(inv);
  var ikn = twoBoneIK(nb, tmp, A.spec.neckL1, A.spec.neckL2, new V3(1, 0, 0));
  A.neckLower.quaternion.copy(qFromTo(UP, ikn.upperDir));
  var qn1 = A.neckLower.quaternion.clone();
  A.neckUpper.quaternion.copy(qn1.clone().invert().multiply(qFromTo(UP, ikn.lowerDir)));
  var qAcc = qn1.clone().multiply(A.neckUpper.quaternion);

  tmp.copy(headDirWorld).applyQuaternion(inv).normalize();
  A.head.quaternion.copy(qAcc.clone().invert().multiply(qFromTo(FWD, tmp)));

  A.tailSeg.rotation.y = 0.18 * Math.sin(t * 1.7 + (A.isMother ? 0 : 1.3));
  root.updateMatrixWorld(true);
}

// ------------------------------------------------------------- disturbances
function calfDisturb(t) {
  var t0 = 4.7, dur = 1.6, w = (t - t0) / dur;
  if (w < 0 || w > 1) return null;
  var s = Math.sin(Math.PI * w);
  return {
    pitch: 0.34 * s * (1.0 - 0.5 * w),
    roll: 0.10 * Math.sin(2 * Math.PI * w),
    dip: -0.13 * s,
    yaw: 0.16 * Math.sin(Math.PI * w)
  };
}

// --------------------------------------------------------- timeline helpers
function motherDist(t) {
  t = wrap(t, 20);
  if (t < 9) return V_A * t;
  if (t < 14) return DP;
  return DP + V_B * (t - 14);
}
function drinkFactor(t) {
  var down = smoothstep(9.0, 10.3, t);
  var up = smoothstep(12.5, 13.6, t);
  return clamp(down - up, 0, 1);
}

function updateAnimal(A, dist, t, disturb, drink) {
  var sp = pathPosition(dist);
  var yaw = yawAt(dist);
  if (disturb) yaw += disturb.yaw || 0;

  var gx = gradX(sp.x, sp.z), gz = gradZ(sp.x, sp.z);
  var cy = Math.cos(yaw), sy = Math.sin(yaw);
  var gf = gx * cy - gz * sy;
  var gs = gx * sy + gz * cy;
  var pitch = clamp(-Math.atan(gs) * 0.85, -0.12, 0.12);
  var roll = clamp(Math.atan(gf) * 0.85, -0.12, 0.12);

  var gp = dist / A.spec.strideCycle;
  var bob = 0.020 * Math.sin(TAU * gp + 0.6);
  var pos = new V3(sp.x, groundHeight(sp.x, sp.z) + bob, sp.z);

  if (disturb) { pitch += disturb.pitch; roll += disturb.roll; pos.y += disturb.dip; }
  var q = quatYPR(yaw, pitch, roll);

  // feet
  var feet = {};
  for (var i = 0; i < KEY_ORDER.length; i++) {
    var k = KEY_ORDER[i];
    feet[k] = footTarget(A, k, dist);
  }

  // neck + head
  var localStand = new V3(
    A.spec.neckBase.x + A.spec.standNeckOffset.x,
    A.spec.neckBase.y + A.spec.standNeckOffset.y,
    A.spec.neckBase.z
  ).applyQuaternion(q);
  var standWorld = pos.clone().add(localStand);
  standWorld.y += 0.035 * Math.sin(TAU * gp + 1.0);
  standWorld.x += 0.02 * Math.sin(TAU * gp);
  var neckTargetWorld, headDirWorld;
  var standHead = new V3(A.spec.standHeadDir.x, A.spec.standHeadDir.y, A.spec.standHeadDir.z).applyQuaternion(q);
  if (drink > 0) {
    neckTargetWorld = standWorld.clone().lerp(A.drinkTargetWorld, drink);
    headDirWorld = standHead.clone().lerp(new V3(0, -1, 0), drink).normalize();
  } else {
    neckTargetWorld = standWorld;
    headDirWorld = standHead;
  }

  poseAnimal(A, pos, q, feet, neckTargetWorld, headDirWorld, t);
  A.lastFeet = feet;
  A.lastPos = pos;
}

// ---------------------------------------------------------------- droplets
var droplets = [];
(function () {
  var mat = new THREE.MeshStandardMaterial({ color: 0xdcf0ff, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.0 });
  for (var i = 0; i < 26; i++) {
    var d = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), mat);
    d.visible = false;
    scene.add(d);
    droplets.push({ mesh: d, vel: new V3(), life: 0 });
  }
})();
var dripPtr = 0;
function spawnDrip(p) {
  var d = droplets[dripPtr]; dripPtr = (dripPtr + 1) % droplets.length;
  d.mesh.position.set(p.x + (Math.random() - 0.5) * 0.05, p.y, p.z + (Math.random() - 0.5) * 0.05);
  d.mesh.visible = true;
  d.vel.set((Math.random() - 0.5) * 0.25, -0.15, (Math.random() - 0.5) * 0.25);
  d.life = 4.0;
}
function updateDrops(dt, elapsed) {
  for (var i = 0; i < droplets.length; i++) {
    var d = droplets[i];
    if (!d.mesh.visible) continue;
    d.vel.y -= 9.8 * dt;
    d.mesh.position.addScaledVector(d.vel, dt);
    d.life -= dt;
    if (d.mesh.position.y <= WATER_LEVEL) {
      triggerRipple(d.mesh.position.x, d.mesh.position.z, 0.5);
      d.mesh.visible = false;
    } else if (d.life <= 0) {
      d.mesh.visible = false;
    }
  }
}

// ----------------------------------------------------------- hoof splashes
function hoofSplashes(A, elapsed) {
  if (!A.lastFeet) return;
  for (var i = 0; i < KEY_ORDER.length; i++) {
    var k = KEY_ORDER[i];
    var leg = A.legs[k];
    var idx = Math.floor(A.lastDist / A.spec.strideCycle + leg.phase + 1e-6);
    if (idx !== leg.lastCycle) {
      var first = leg.lastCycle < 0;
      leg.lastCycle = idx;
      if (!first) {
        var f = A.lastFeet[k];
        if (groundHeight(f.x, f.z) < WATER_LEVEL - 0.005) triggerRipple(f.x, f.z, 0.45);
      }
    }
  }
}

// ==================================================================
//  Animation loop
// ==================================================================
var clock = new THREE.Clock();
var elapsed = 0;
var lastDrip = -10, lastDrinkRipple = -10, lastDrip2 = -10;

var camTheta = 0.86, camPhi = 1.15, camDist = 17;
var camTarget = new V3(0.5, 1.2, 0);

function updateCamera() {
  var sp = Math.sin(camPhi), cp = Math.cos(camPhi);
  camera.position.set(
    camTarget.x + camDist * sp * Math.sin(camTheta),
    camTarget.y + camDist * cp,
    camTarget.z + camDist * sp * Math.cos(camTheta)
  );
  camera.lookAt(camTarget);
}

// mouse / touch orbit
(function () {
  var el = renderer.domElement;
  var dragging = false, lx = 0, ly = 0;
  el.addEventListener('pointerdown', function (e) {
    dragging = true; lx = e.clientX; ly = e.clientY;
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  el.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    camTheta -= dx * 0.0055;
    camPhi -= dy * 0.0055;
    camPhi = clamp(camPhi, 0.18, 1.52);
  });
  function up(e) { dragging = false; try { el.releasePointerCapture(e.pointerId); } catch (err) {} }
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', function (e) {
    camDist *= (1 + e.deltaY * 0.0012);
    camDist = clamp(camDist, 8, 55);
    e.preventDefault();
  }, { passive: false });
  el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
})();

window.addEventListener('resize', function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function frame() {
  requestAnimationFrame(frame);
  var dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  var t = wrap(elapsed, 20);

  // ---- mother
  var mDist = motherDist(t);
  var drink = drinkFactor(t);
  updateAnimal(mother, mDist, t, null, drink);
  mother.lastDist = mDist;
  hoofSplashes(mother, elapsed);

  // ---- calf (follows behind on the same path)
  var cDist = motherDist(t) - CALF_GAP;
  updateAnimal(calf, cDist, t, calfDisturb(t), 0);
  calf.lastDist = cDist;
  hoofSplashes(calf, elapsed);
  // keep the calf from crowding the mother (defensive)
  // (distance is fixed along the path, so nothing to do here)

  // ---- muzzle position (world)
  var mw = new V3();
  mother.muzzle.getWorldPosition(mw);

  // ripples where the muzzle touches the water
  if (drink > 0.5 && mw.y < WATER_LEVEL + 0.02) {
    if (elapsed - lastDrinkRipple > 0.28) {
      triggerRipple(mw.x, mw.z, 0.9);
      lastDrinkRipple = elapsed;
    }
  }
  // drips as she lifts her head
  if (t > 12.55 && t < 13.5) {
    if (elapsed - lastDrip > 0.20) { spawnDrip(mw); lastDrip = elapsed; }
  } else if (t > 13.6 && t < 14.4) {
    if (elapsed - lastDrip2 > 0.33) { spawnDrip(mw); lastDrip2 = elapsed; }
  }

  updateDrops(dt, elapsed);

  // ---- water
  waterUniforms.uTime.value = elapsed;
  waterUniforms.uCamPos.value.copy(camera.position);

  updateCamera();
  renderer.render(scene, camera);
}
frame();

})();
