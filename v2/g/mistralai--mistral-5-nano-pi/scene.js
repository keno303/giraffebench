(() => {
'use strict';

const T = THREE;
const LOOP = 20;
const WATER_LEVEL = -0.12;
const WATER_RADIUS = 3.2;
const PI = Math.PI;
const TAU = PI * 2;
const Y_AXIS = new T.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mod = (v, n) => ((v % n) + n) % n;
const angleLerp = (a, b, t) => {
  let d = mod(b - a + PI, TAU) - PI;
  return a + d * t;
};
let randomState = 0x4a17c9e3;
function random() {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
}
function noise2(x, z) {
  return Math.sin(x * 1.73 + Math.cos(z * 1.21) * 2.1) * 0.5 +
    Math.sin(z * 2.07 - x * 0.63) * 0.3 + Math.cos((x + z) * 3.1) * 0.2;
}
function terrainHeight(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const outside = smooth((r - 3.0) / 1.65);
  const base = noise2(x, z) * 0.19 + Math.sin(x * 0.43 + z * 0.21) * 0.09;
  const bowl = -0.72 * (1 - smooth((r - 2.45) / 1.25));
  return bowl + base * (0.18 + outside * 0.82);
}

function sampleKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b[0]) return lerp(a[1], b[1], smooth((t - a[0]) / (b[0] - a[0])));
  }
  return keys[keys.length - 1][1];
}

function canvasTexture(size, painter) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  painter(ctx, size);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeCoat(calf) {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = calf ? '#e7c88e' : '#d7a15b';
    ctx.fillRect(0, 0, s, s);
    const old = randomState;
    randomState = calf ? 0x71a39b2d : 0x2c91f44a;
    const cols = calf ? 6 : 5, rows = calf ? 8 : 7;
    for (let j = -1; j <= rows; j++) {
      for (let i = -1; i <= cols; i++) {
        const cx = (i + 0.5 + (random() - 0.5) * 0.34) * s / cols;
        const cy = (j + 0.5 + (random() - 0.5) * 0.30) * s / rows;
        const rx = s / cols * (calf ? 0.37 : 0.43) * (0.78 + random() * 0.42);
        const ry = s / rows * (calf ? 0.36 : 0.43) * (0.78 + random() * 0.42);
        const n = 6 + Math.floor(random() * 3);
        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const a = k / n * TAU;
          const wobble = 0.78 + random() * 0.35;
          const x = cx + Math.cos(a) * rx * wobble;
          const y = cy + Math.sin(a) * ry * wobble;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        const colors = calf ? ['#b87b42', '#c18a4c', '#aa7039', '#ca934f'] : ['#87512b', '#9b5c2c', '#a66a32', '#744522'];
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        ctx.fill();
        ctx.strokeStyle = calf ? 'rgba(255,232,177,.32)' : 'rgba(250,218,155,.42)';
        ctx.lineWidth = calf ? 2.2 : 3.0;
        ctx.stroke();
      }
    }
    for (let i = 0; i < 4200; i++) {
      const x = random() * s, y = random() * s;
      ctx.fillStyle = random() > 0.5 ? 'rgba(255,239,190,.075)' : 'rgba(60,45,25,.045)';
      ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 2);
    }
    randomState = old;
  });
}

function makeGroundTexture() {
  return canvasTexture(512, (ctx, s) => {
    const image = ctx.createImageData(s, s);
    const old = randomState;
    randomState = 0x98ab31ef;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = (y * s + x) * 4;
        const n = random() * 24 + Math.sin(x * .11) * 5 + Math.cos(y * .09) * 5;
        image.data[i] = 132 + n;
        image.data[i + 1] = 134 + n * .82;
        image.data[i + 2] = 96 + n * .42;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 1600; i++) {
      const x = random() * s, y = random() * s;
      ctx.strokeStyle = random() > .5 ? 'rgba(50,70,30,.22)' : 'rgba(180,160,100,.16)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + random() * 4 - 2, y - 2 - random() * 5); ctx.stroke();
    }
    randomState = old;
  });
}

// The scene is intentionally made only from primitives and generated canvases.
const scene = new T.Scene();
scene.background = new T.Color(0xa9c5c5);
scene.fog = new T.Fog(0xb5c7bc, 24, 58);
const camera = new T.PerspectiveCamera(43, innerWidth / innerHeight, 0.1, 120);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const sky = new T.Mesh(
  new T.SphereGeometry(75, 32, 16),
  new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: { top: { value: new T.Color(0x5b91b5) }, bottom: { value: new T.Color(0xc5d9d4) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vDir; void main(){ float h=clamp(vDir.y*1.2+.45,0.0,1.0); vec3 c=mix(bottom,top,h); float sun=pow(max(dot(normalize(vDir),normalize(vec3(-.45,.65,.35))),0.0),180.0); c+=vec3(1.0,.72,.38)*sun*.45; gl_FragColor=vec4(c,1.0); }'
  })
);
scene.add(sky);
scene.add(new T.HemisphereLight(0xd9edff, 0x625638, 1.8));
const sun = new T.DirectionalLight(0xffe8c8, 2.6);
sun.position.set(-9, 15, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -16;
sun.shadow.camera.right = sun.shadow.camera.top = 16;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0004;
scene.add(sun);

const groundTexture = makeGroundTexture();
groundTexture.repeat.set(7, 7);
const groundGeo = new T.PlaneGeometry(42, 42, 110, 110);
groundGeo.rotateX(-PI / 2);
const gp = groundGeo.attributes.position;
const groundColors = [];
for (let i = 0; i < gp.count; i++) {
  const x = gp.getX(i), z = gp.getZ(i);
  const h = terrainHeight(x, z);
  gp.setY(i, h);
  const n = noise2(x * 2.3, z * 2.3) * .5 + .5;
  const c = new T.Color().setHSL(.20 + n * .015, .18 + n * .06, .40 + n * .055 + h * .025);
  const r = Math.sqrt(x * x + z * z);
  const shore = 1 - smooth((r - 3.0) / 1.1);
  if (shore > 0) c.lerp(new T.Color(0xb09a70), shore * .72);
  groundColors.push(c.r, c.g, c.b);
}
groundGeo.setAttribute('color', new T.Float32BufferAttribute(groundColors, 3));
groundGeo.computeVertexNormals();
const ground = new T.Mesh(groundGeo, new T.MeshStandardMaterial({
  map: groundTexture, vertexColors: true, roughness: 1, metalness: 0
}));
ground.receiveShadow = true;
scene.add(ground);

const waterUniforms = {
  uTime: { value: 0 },
  uPhase: { value: 0 },
  uRipples: { value: Array.from({ length: 8 }, () => new T.Vector4(0, 0, -100, 0)) },
  uDeep: { value: new T.Color(0x315f60) },
  uShallow: { value: new T.Color(0x769b91) }
};
const waterGeo = new T.CircleGeometry(WATER_RADIUS, 128);
waterGeo.rotateX(-PI / 2);
const wp = waterGeo.attributes.position;
for (let i = 0; i < wp.count; i++) {
  const x = wp.getX(i), z = wp.getZ(i);
  const a = Math.atan2(z, x), r = Math.sqrt(x * x + z * z);
  const f = 1 + .035 * Math.sin(a * 5) + .022 * Math.cos(a * 9);
  wp.setX(i, x * f); wp.setZ(i, z * f);
}
waterGeo.computeVertexNormals();
const water = new T.Mesh(waterGeo, new T.ShaderMaterial({
  uniforms: waterUniforms,
  side: T.DoubleSide,
  vertexShader: `
    uniform float uTime;
    uniform float uPhase;
    uniform vec4 uRipples[8];
    varying vec3 vWorld;
    varying float vWave;
    void main(){
      vec3 p=position;
      float wave=0.0;
      for(int i=0;i<8;i++){
        float age=uTime-uRipples[i].z;
        if(age>0.0 && age<4.0){
          float d=distance(p.xz,uRipples[i].xy);
          float radius=age*1.18;
          float q=(d-radius)*4.8; float ring=exp(-q*q);
          wave+=sin((d-radius)*19.0)*ring*exp(-age*1.05)*uRipples[i].w;
        }
      }
      p.y+=wave*.065+sin(p.x*2.1+uPhase*3.0)*cos(p.z*2.4-uPhase*2.0)*.006;
      vWave=wave;
      vec4 world=modelMatrix*vec4(p,1.0);
      vWorld=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
  fragmentShader: `
    uniform float uTime;
    uniform float uPhase;
    uniform vec4 uRipples[8];
    uniform vec3 uDeep;
    uniform vec3 uShallow;
    varying vec3 vWorld;
    varying float vWave;
    void main(){
      float n=sin(vWorld.x*3.7+sin(vWorld.z*2.3+uPhase*2.0))*cos(vWorld.z*4.1-uPhase*3.0)*.5+.5;
      float rings=0.0;
      for(int i=0;i<8;i++){
        float age=uTime-uRipples[i].z;
        if(age>0.0 && age<4.0){
          float d=distance(vWorld.xz,uRipples[i].xy);
          float radius=age*1.18;
          float q=(d-radius)*4.8;
          rings+=sin((d-radius)*19.0)*exp(-q*q)*exp(-age*1.05)*uRipples[i].w;
        }
      }
      vec3 col=mix(uDeep,uShallow,.28+n*.25);
      float edge=smoothstep(2.35,3.25,length(vWorld.xz));
      col=mix(col,vec3(.34,.39,.29),edge*.32);
      vec3 viewDir=normalize(cameraPosition-vWorld);
      float fres=pow(1.0-clamp(viewDir.y,0.0,1.0),3.0);
      col=mix(col,vec3(.57,.72,.72),fres*.48);
      vec3 sunDir=normalize(vec3(-.45,.8,.35));
      vec3 halfDir=normalize(sunDir+viewDir);
      float spec=pow(max(dot(vec3(0.0,1.0,0.0),halfDir),0.0),90.0);
      col+=vec3(1.0,.82,.55)*spec*.55;
      col+=vec3(.22,.32,.29)*rings*.22+vWave*.18;
      gl_FragColor=vec4(col,1.0);
    }`
}));
water.position.y = WATER_LEVEL;
scene.add(water);

// Scattered vegetation and stones are generated geometry, not assets.
const clearancePoints = [
  [-6, -3.5], [-3.5, -5], [0, -4.5], [4, -4.5],
  [5.5, -1], [4, 3.5], [0, 5], [-4.5, 3.5], [-6, -3.5]
];
function nearRoute(x, z, margin) {
  for (let i = 0; i < clearancePoints.length - 1; i++) {
    const a = clearancePoints[i], b = clearancePoints[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const f = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const px = a[0] + dx * f, pz = a[1] + dz * f;
    if ((x - px) * (x - px) + (z - pz) * (z - pz) < margin * margin) return true;
  }
  return false;
}
const grassGeo = new T.ConeGeometry(.018, .28, 3);
grassGeo.translate(0, .14, 0);
const grass = new T.InstancedMesh(grassGeo, new T.MeshStandardMaterial({ color: 0x687348, roughness: 1 }), 520);
const dummy = new T.Object3D();
for (let i = 0; i < 520; i++) {
  let a, r, x, z, attempts = 0;
  do {
    a = random() * TAU; r = 3.7 + Math.pow(random(), .65) * 16;
    x = Math.cos(a) * r; z = Math.sin(a) * r; attempts++;
  } while (nearRoute(x, z, .55) && attempts < 30);
  dummy.position.set(x, terrainHeight(x, z), z);
  dummy.rotation.set((random() - .5) * .25, random() * TAU, (random() - .5) * .25);
  dummy.scale.set(.65 + random() * .8, .55 + random() * .85, .65 + random() * .8);
  dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
}
grass.receiveShadow = true;
scene.add(grass);

const rockMat = new T.MeshStandardMaterial({ color: 0x777464, roughness: .95 });
for (let i = 0; i < 42; i++) {
  const a = random() * TAU, r = 4.1 + random() * 14;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (nearRoute(x, z, 1.05)) continue;
  const s = .10 + random() * .28;
  const rock = new T.Mesh(new T.DodecahedronGeometry(1, 0), rockMat);
  rock.position.set(x, terrainHeight(x, z) + s * .35, z);
  rock.scale.set(s * (1 + random()), s * (.45 + random() * .5), s * (1 + random()));
  rock.rotation.set(random(), random() * TAU, random());
  rock.castShadow = rock.receiveShadow = true;
  scene.add(rock);
}
const reedMat = new T.MeshStandardMaterial({ color: 0x687344, roughness: 1 });
for (let i = 0; i < 74; i++) {
  const a = random() * TAU, r = 3.35 + random() * .65;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (nearRoute(x, z, .55)) continue;
  const h = .35 + random() * .75;
  const reed = new T.Mesh(new T.CylinderGeometry(.012, .022, h, 5), reedMat);
  reed.position.set(x, terrainHeight(x, z) + h * .5, z);
  reed.rotation.z = (random() - .5) * .25;
  scene.add(reed);
}

function makeTree(x, z, scale) {
  const group = new T.Group();
  const trunkMat = new T.MeshStandardMaterial({ color: 0x5c4934, roughness: 1 });
  const leafMat = new T.MeshStandardMaterial({ color: 0x53633d, roughness: 1 });
  const trunk = new T.Mesh(new T.CylinderGeometry(.13 * scale, .24 * scale, 3.2 * scale, 7), trunkMat);
  trunk.position.y = 1.6 * scale; trunk.castShadow = true; group.add(trunk);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    const branch = new T.Mesh(new T.CylinderGeometry(.045 * scale, .09 * scale, 1.7 * scale, 6), trunkMat);
    branch.position.set(Math.cos(a) * .45 * scale, 3.1 * scale, Math.sin(a) * .45 * scale);
    branch.rotation.z = Math.cos(a) * .65; branch.rotation.x = Math.sin(a) * .65;
    group.add(branch);
  }
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU;
    const crown = new T.Mesh(new T.SphereGeometry(1, 12, 8), leafMat);
    crown.position.set(Math.cos(a) * 1.15 * scale, (3.55 + (i % 2) * .25) * scale, Math.sin(a) * 1.15 * scale);
    crown.scale.set(1.25 * scale, .38 * scale, 1.0 * scale);
    crown.castShadow = true; group.add(crown);
  }
  group.position.set(x, terrainHeight(x, z), z);
  scene.add(group);
}
for (let i = 0; i < 9; i++) {
  const a = i / 9 * TAU + .3, r = 13 + random() * 7;
  makeTree(Math.cos(a) * r, Math.sin(a) * r, .75 + random() * .65);
}

// A closed route keeps the 20-second performance seamless.
const route = new T.CatmullRomCurve3([
  new T.Vector3(-6.0, 0, -3.5),
  new T.Vector3(-3.5, 0, -5.0),
  new T.Vector3(0, 0, -4.5),
  new T.Vector3(4.0, 0, -4.5),
  new T.Vector3(5.5, 0, -1.0),
  new T.Vector3(4.0, 0, 3.5),
  new T.Vector3(0, 0, 5.0),
  new T.Vector3(-4.5, 0, 3.5)
], true, 'catmullrom', .5);
const routeLength = route.getLength();
let drinkU = 0;
let drinkDistance = Infinity;
for (let i = 0; i <= 1200; i++) {
  const u = i / 1200, p = route.getPointAt(u);
  const d = (p.x) * (p.x) + (p.z + 4.5) * (p.z + 4.5);
  if (d < drinkDistance) { drinkDistance = d; drinkU = u; }
}
const departU = Math.min(.82, drinkU + .34);
const motherUKeys = [
  [0, 0], [3.6, drinkU], [9.2, drinkU], [15, departU], [20, 1]
];
// Route progress is also the gait clock: stance anchors therefore advance by
// a consistent distance even on the faster return section.
const clockKeys = motherUKeys;
const lowerKeys = [[0, 0], [1.8, 0], [3.4, 1], [8.4, 1], [9.6, 0], [20, 0]];
const drinkKeys = [[0, 0], [4.2, 0], [5.2, 1], [8.2, 1], [9.4, 0], [20, 0]];
const splayKeys = [[0, 0], [1.5, 0], [3.0, 1], [8.6, 1], [9.7, 0], [20, 0]];
function localTime(t) { return mod(t, LOOP); }
function periodicValue(t, keys) {
  const cycle = Math.floor(t / LOOP);
  return cycle + sampleKeys(keys, t - cycle * LOOP);
}
function motherU(t) { return periodicValue(t, motherUKeys); }
function clock01(t) { return periodicValue(t, clockKeys); }
function routePoint(u) { return route.getPointAt(mod(u, 1)); }
function routeYaw(u) {
  const tangent = route.getTangentAt(mod(u, 1)).normalize();
  return Math.atan2(tangent.x, tangent.z);
}
const drinkPoint = routePoint(drinkU);
const drinkYaw = Math.atan2(-drinkPoint.x, -drinkPoint.z);

function motherPose(t) {
  const local = localTime(t), u = motherU(t), p = routePoint(u);
  const tangentYaw = routeYaw(u);
  let yaw = tangentYaw;
  if (local > 2.5 && local < 3.6) yaw = angleLerp(tangentYaw, drinkYaw, smooth((local - 2.5) / 1.1));
  else if (local >= 3.6 && local < 9.2) yaw = drinkYaw;
  else if (local >= 9.2 && local < 11.0) yaw = angleLerp(drinkYaw, tangentYaw, smooth((local - 9.2) / 1.8));
  const lower = sampleKeys(lowerKeys, local);
  const gait = 48 * clock01(t);
  return {
    x: p.x, z: p.z, yaw, lower,
    drink: sampleKeys(drinkKeys, local),
    splay: sampleKeys(splayKeys, local),
    pitch: .055 * lower + Math.sin(gait * TAU) * .012,
    roll: 0, trip: 0, gait
  };
}

const CALF_LAG = .55;
const CALF_GAP = 3.0;
function calfPose(t) {
  const local = localTime(t), u = motherU(t - CALF_LAG) - CALF_GAP / routeLength, p = routePoint(u);
  const gait = 64 * clock01(t - CALF_LAG);
  const tripIn = smooth((local - 12.15) / .65);
  const tripOut = 1 - smooth((local - 13.55) / 1.05);
  const trip = clamp(tripIn * tripOut, 0, 1);
  const wobble = Math.sin((local - 12.15) * 8.5) * trip;
  return {
    x: p.x, z: p.z, yaw: routeYaw(u), lower: 0, drink: 0, splay: 0,
    pitch: Math.sin(gait * TAU) * .014 - .20 * trip,
    roll: .34 * wobble, trip, wobble, gait
  };
}

function timeForClock(value) {
  value = clamp(value, 0, 1);
  let lo = 0, hi = LOOP;
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) * .5;
    if (sampleKeys(clockKeys, mid) < value) lo = mid; else hi = mid;
  }
  return (lo + hi) * .5;
}
function poseAtGait(g, cycles, poseFunction, timeOffset = 0) {
  const v = g / cycles, cycle = Math.floor(v), f = v - cycle;
  return poseFunction(timeForClock(f) + cycle * LOOP + timeOffset);
}
function footOffset(leg, pose, params) {
  const front = leg.front ? 1 : -1;
  return new T.Vector3(
    leg.side * params.hipX + leg.side * pose.splay * params.splayX,
    0,
    front * params.hipZ + front * pose.splay * params.splayZ
  );
}
function footAnchor(leg, g, cycles, poseFunction, params, timeOffset = 0) {
  const pose = poseAtGait(g, cycles, poseFunction, timeOffset);
  const off = footOffset(leg, pose, params);
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  const x = pose.x + off.x * c + off.z * s;
  const z = pose.z - off.x * s + off.z * c;
  return { x, z, y: terrainHeight(x, z) + params.hoofCenter, yaw: pose.yaw };
}
function footTarget(leg, t, cycles, gait, poseFunction, params, timeOffset = 0) {
  // One gait clock unit is one complete step for each leg. During stance the
  // anchor is never recomputed from the moving body, so the hoof cannot skate.
  const p = gait + leg.offset, k = Math.floor(p), fraction = p - k;
  const a = footAnchor(leg, k - leg.offset, cycles, poseFunction, params, timeOffset);
  const b = footAnchor(leg, k + 1 - leg.offset, cycles, poseFunction, params, timeOffset);
  if (fraction < .78) return a;
  const u = smooth((fraction - .78) / .22);
  return {
    x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u),
    y: lerp(a.y, b.y, u) + Math.sin(u * PI) * params.stepLift,
    yaw: angleLerp(a.yaw, b.yaw, u)
  };
}

const sphereGeo = new T.SphereGeometry(1, 24, 16);
const smallSphereGeo = new T.SphereGeometry(1, 12, 8);
function shadowMesh(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }
function ellipsoid(parent, material, position, scale, geometry = sphereGeo) {
  const mesh = shadowMesh(new T.Mesh(geometry, material));
  mesh.position.copy(position); mesh.scale.copy(scale); parent.add(mesh); return mesh;
}
function segmentMesh(material, r0, r1, sides = 10) {
  return shadowMesh(new T.Mesh(new T.CylinderGeometry(r1, r0, 1, sides), material));
}
function setSegment(mesh, a, b) {
  const direction = new T.Vector3().subVectors(b, a);
  const length = Math.max(.0001, direction.length());
  mesh.position.copy(a).add(b).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.normalize());
  mesh.scale.set(1, length, 1);
}
function makeHoof(material, params) {
  const group = new T.Group();
  const width = params.hoofWidth;
  for (const side of [-1, 1]) {
    const half = shadowMesh(new T.Mesh(new T.BoxGeometry(width * .46, params.hoofCenter * 2, params.hoofLength), material));
    half.position.set(side * width * .27, 0, .025);
    group.add(half);
  }
  return group;
}

function makeGiraffe(params, calf) {
  const coatTexture = makeCoat(calf);
  coatTexture.repeat.set(calf ? 1.5 : 1.25, calf ? 1.5 : 1.25);
  const coat = new T.MeshStandardMaterial({ map: coatTexture, color: 0xffffff, roughness: .9 });
  const light = new T.MeshStandardMaterial({ color: calf ? 0xe9c68c : 0xd9ad70, roughness: .95 });
  const dark = new T.MeshStandardMaterial({ color: calf ? 0x6e4a2d : 0x51351f, roughness: .9 });
  const hoof = new T.MeshStandardMaterial({ color: 0x352d25, roughness: .72 });
  const eye = new T.MeshStandardMaterial({ color: 0x11100d, roughness: .25 });
  const root = new T.Group(), legGroup = new T.Group();
  scene.add(root); scene.add(legGroup);
  const rig = { params, calf, root, legGroup, coat, legs: [], neckSegments: [], neckJoints: [] };

  ellipsoid(root, coat, new T.Vector3(0, 0, 0), new T.Vector3(params.bodyW, params.bodyH, params.bodyL));
  ellipsoid(root, coat, new T.Vector3(0, .04, params.bodyL * .62), new T.Vector3(params.bodyW * .88, params.bodyH * .92, params.bodyL * .43));
  ellipsoid(root, coat, new T.Vector3(0, .02, -params.bodyL * .62), new T.Vector3(params.bodyW * .91, params.bodyH * .9, params.bodyL * .40));
  ellipsoid(root, light, new T.Vector3(0, -params.bodyH * .62, -.05), new T.Vector3(params.bodyW * .72, params.bodyH * .25, params.bodyL * .72));

  const legDefs = [
    { side: -1, front: true, offset: 0 }, { side: 1, front: true, offset: .5 },
    { side: -1, front: false, offset: .25 }, { side: 1, front: false, offset: .75 }
  ];
  for (const def of legDefs) {
    const leg = Object.assign({}, def);
    leg.upper = shadowMesh(new T.Mesh(new T.CylinderGeometry(params.legLowerR, params.legUpperR, 1, 10), coat));
    leg.lower = shadowMesh(new T.Mesh(new T.CylinderGeometry(params.ankleR, params.legLowerR, 1, 10), coat));
    leg.hipJoint = shadowMesh(new T.Mesh(smallSphereGeo, coat));
    leg.kneeJoint = shadowMesh(new T.Mesh(smallSphereGeo, coat));
    leg.ankleJoint = shadowMesh(new T.Mesh(smallSphereGeo, coat));
    leg.hoof = makeHoof(hoof, params);
    leg.hipJoint.scale.setScalar(params.legUpperR * 1.08);
    leg.kneeJoint.scale.setScalar(params.legLowerR * 1.10);
    leg.ankleJoint.scale.setScalar(params.ankleR * 1.15);
    legGroup.add(leg.upper, leg.lower, leg.hipJoint, leg.kneeJoint, leg.ankleJoint, leg.hoof);
    rig.legs.push(leg);
  }

  rig.neckBase = new T.Vector3(0, params.neckBaseY, params.neckBaseZ);
  for (let i = 0; i < 3; i++) {
    const seg = segmentMesh(coat, params.neckRadii[i], params.neckRadii[i + 1], 12);
    root.add(seg); rig.neckSegments.push(seg);
  }
  for (let i = 0; i < 4; i++) {
    const joint = shadowMesh(new T.Mesh(smallSphereGeo, coat));
    joint.scale.setScalar(params.neckRadii[i] * 1.03);
    root.add(joint); rig.neckJoints.push(joint);
  }
  rig.head = new T.Group(); root.add(rig.head);
  const h = params.head;
  ellipsoid(rig.head, coat, new T.Vector3(0, 0, .18 * h.length), new T.Vector3(h.width, h.height, h.length * .62));
  ellipsoid(rig.head, light, new T.Vector3(0, -.12 * h.height, .58 * h.length), new T.Vector3(h.width * .80, h.height * .57, h.length * .52));
  ellipsoid(rig.head, dark, new T.Vector3(0, -.17 * h.height, .84 * h.length), new T.Vector3(h.width * .61, h.height * .28, h.length * .22), smallSphereGeo);
  for (const side of [-1, 1]) {
    ellipsoid(rig.head, eye, new T.Vector3(side * h.width * .88, h.height * .22, .34 * h.length), new T.Vector3(h.width * .12, h.height * .14, h.width * .12), smallSphereGeo);
    const ear = ellipsoid(rig.head, light, new T.Vector3(side * h.width * 1.12, h.height * .42, .02), new T.Vector3(h.width * .42, h.height * .16, h.width * .22), smallSphereGeo);
    ear.rotation.z = side * .48;
    const ossicone = segmentMesh(dark, h.width * .13, h.width * .09, 7);
    const a = new T.Vector3(side * h.width * .43, h.height * .72, .02);
    const b = new T.Vector3(side * h.width * .48, h.height * (calf ? 1.35 : 1.65), -.01);
    setSegment(ossicone, a, b); rig.head.add(ossicone);
    ellipsoid(rig.head, dark, b, new T.Vector3(h.width * .16, h.width * .16, h.width * .16), smallSphereGeo);
  }
  rig.mouthLocal = new T.Vector3(0, -.17 * h.height, .94 * h.length);

  rig.tailSegments = [];
  for (let i = 0; i < 3; i++) {
    const seg = segmentMesh(i === 2 ? dark : coat, params.tailR * (1 - i * .18), params.tailR * (1 - (i + 1) * .18), 7);
    root.add(seg); rig.tailSegments.push(seg);
  }
  rig.tailTuft = ellipsoid(root, dark, new T.Vector3(), new T.Vector3(params.tailR * 2.3, params.tailR * 4.0, params.tailR * 2.3), smallSphereGeo);
  return rig;
}

const adultParams = {
  bodyW: .62, bodyH: .62, bodyL: 1.15,
  hipX: .47, hipZ: .78, hipY: -.22,
  upperLeg: 1.45, lowerLeg: 1.35, legUpperR: .18, legLowerR: .125, ankleR: .085,
  hoofCenter: .11, hoofWidth: .25, hoofLength: .32, ankleHeight: .12, stepLift: .24,
  splayX: .10, splayZ: .34,
  neckBaseY: .35, neckBaseZ: .95, neckLengths: [.95, .85, .65], neckRadii: [.29, .235, .17, .125],
  headStandY: 2.05, headStandZ: 2.0,
  head: { width: .32, height: .30, length: .88 },
  rootHeight: 2.75, lowerAmount: .45, drinkReach: 1.65,
  tailR: .055
};
const calfParams = {
  bodyW: .42, bodyH: .42, bodyL: .78,
  hipX: .30, hipZ: .53, hipY: -.15,
  upperLeg: .72, lowerLeg: .66, legUpperR: .105, legLowerR: .075, ankleR: .052,
  hoofCenter: .075, hoofWidth: .16, hoofLength: .21, ankleHeight: .085, stepLift: .15,
  splayX: 0, splayZ: 0,
  neckBaseY: .22, neckBaseZ: .62, neckLengths: [.48, .42, .32], neckRadii: [.18, .145, .105, .08],
  headStandY: 1.15, headStandZ: 1.0,
  head: { width: .38, height: .34, length: .92 },
  rootHeight: 1.25, lowerAmount: 0, drinkReach: 1.0, timeOffset: CALF_LAG,
  tailR: .035
};
const adult = makeGiraffe(adultParams, false);
const calf = makeGiraffe(calfParams, true);

function rootQuaternion(pose, target) {
  return target.setFromEuler(new T.Euler(pose.pitch, pose.yaw, pose.roll, 'YXZ'));
}
function solveTwoBone(a, target, l1, l2, bendDirection) {
  const delta = new T.Vector3().subVectors(target, a);
  let distance = delta.length();
  const minDistance = Math.abs(l1 - l2) + .001, maxDistance = l1 + l2 - .001;
  distance = clamp(distance, minDistance, maxDistance);
  const direction = delta.normalize();
  const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = bendDirection.clone().addScaledVector(direction, -bendDirection.dot(direction));
  if (bend.lengthSq() < .0001) bend.set(0, 0, 1);
  bend.normalize();
  const knee = a.clone().addScaledVector(direction, along).addScaledVector(bend, height);
  const ankle = a.clone().addScaledVector(direction, distance);
  return { knee, ankle };
}
function solveNeck(base, target, lengths, bendVector) {
  const total = lengths.reduce((a, b) => a + b, 0);
  const delta = new T.Vector3().subVectors(target, base);
  const distance = delta.length();
  if (distance > total - .002) target = base.clone().addScaledVector(delta.normalize(), total - .002);
  const points = [];
  for (let i = 0; i <= 3; i++) {
    const f = i / 3;
    points.push(base.clone().lerp(target, f).addScaledVector(bendVector, Math.sin(f * PI)));
  }
  points[0].copy(base); points[3].copy(target);
  for (let iteration = 0; iteration < 18; iteration++) {
    points[3].copy(target);
    for (let i = 2; i >= 0; i--) {
      const d = new T.Vector3().subVectors(points[i], points[i + 1]);
      if (d.lengthSq() < .000001) d.set(0, 1, 0);
      points[i].copy(points[i + 1]).addScaledVector(d.normalize(), lengths[i]);
    }
    points[0].copy(base);
    for (let i = 0; i < 3; i++) {
      const d = new T.Vector3().subVectors(points[i + 1], points[i]);
      if (d.lengthSq() < .000001) d.set(0, 1, 0);
      points[i + 1].copy(points[i]).addScaledVector(d.normalize(), lengths[i]);
    }
  }
  points[3].copy(target);
  return points;
}

function updateRig(rig, pose, t, cycles, poseFunction) {
  const p = rig.params;
  const feet = rig.legs.map(leg => footTarget(leg, t, cycles, pose.gait, poseFunction, p, p.timeOffset || 0));
  const rootQ = rootQuaternion(pose, new T.Quaternion());
  const nominalGround = [];
  for (const leg of rig.legs) {
    const off = footOffset(leg, pose, p), c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
    const x = pose.x + off.x * c + off.z * s, z = pose.z - off.x * s + off.z * c;
    nominalGround.push(terrainHeight(x, z));
  }
  const averageGround = nominalGround.reduce((a, b) => a + b, 0) / nominalGround.length;
  let rootY = averageGround + p.rootHeight - pose.lower * p.lowerAmount - (pose.trip ? .23 * pose.trip : 0) + Math.sin(pose.gait * TAU) * .018;
  const rootPos = new T.Vector3(pose.x, rootY, pose.z);
  const maxLeg = p.upperLeg + p.lowerLeg;
  for (let iteration = 0; iteration < 5; iteration++) {
    let excess = 0;
    for (let i = 0; i < rig.legs.length; i++) {
      const leg = rig.legs[i], def = leg;
      const hipLocal = new T.Vector3(def.side * p.hipX, p.hipY, (def.front ? 1 : -1) * p.hipZ);
      const hip = hipLocal.applyQuaternion(rootQ).add(rootPos);
      const ankle = new T.Vector3(feet[i].x, feet[i].y + p.ankleHeight, feet[i].z);
      excess = Math.max(excess, hip.distanceTo(ankle) - maxLeg * .985);
    }
    if (excess <= .001) break;
    rootY -= excess * 1.04;
    rootPos.y = rootY;
  }
  // Keep the barrel safely above even the highest nearby patch of ground.
  const bodyFloor = terrainHeight(pose.x, pose.z) + p.bodyH + .18;
  if (rootY < bodyFloor) { rootY = bodyFloor; rootPos.y = rootY; }
  rig.root.position.copy(rootPos); rig.root.quaternion.copy(rootQ);

  for (let i = 0; i < rig.legs.length; i++) {
    const leg = rig.legs[i], def = leg, foot = feet[i];
    const hipLocal = new T.Vector3(def.side * p.hipX, p.hipY, (def.front ? 1 : -1) * p.hipZ);
    const hip = hipLocal.applyQuaternion(rootQ).add(rootPos);
    const ankleTarget = new T.Vector3(foot.x, foot.y + p.ankleHeight, foot.z);
    const forward = new T.Vector3(0, 0, def.front ? 1 : -1).applyQuaternion(rootQ);
    const solved = solveTwoBone(hip, ankleTarget, p.upperLeg, p.lowerLeg, forward);
    setSegment(leg.upper, hip, solved.knee);
    setSegment(leg.lower, solved.knee, solved.ankle);
    leg.hipJoint.position.copy(hip); leg.kneeJoint.position.copy(solved.knee); leg.ankleJoint.position.copy(solved.ankle);
    leg.hoof.position.set(foot.x, foot.y, foot.z);
    leg.hoof.quaternion.setFromAxisAngle(Y_AXIS, foot.yaw);
  }

  const standTarget = new T.Vector3(0, p.headStandY, p.headStandZ);
  let headTarget = standTarget;
  let headPitch = .10 + Math.sin(pose.gait * TAU) * .025;
  let headRoll = 0;
  if (!rig.calf && pose.drink > .001) {
    const forward = new T.Vector3(Math.sin(pose.yaw), 0, Math.cos(pose.yaw));
    const mouthWorld = new T.Vector3(pose.x, WATER_LEVEL + .025, pose.z).addScaledVector(forward, p.drinkReach);
    const localHeadQ = new T.Quaternion().setFromEuler(new T.Euler(lerp(.10, 1.25, pose.drink), 0, 0, 'YXZ'));
    const worldHeadQ = rootQ.clone().multiply(localHeadQ);
    const mouthOffset = rig.mouthLocal.clone().applyQuaternion(worldHeadQ);
    const jointWorld = mouthWorld.clone().sub(mouthOffset);
    const jointLocal = jointWorld.sub(rootPos).applyQuaternion(rootQ.clone().invert());
    headTarget = standTarget.clone().lerp(jointLocal, pose.drink);
    headPitch = lerp(.10, 1.25, pose.drink);
  } else if (rig.calf && pose.trip > .001) {
    headTarget.y -= .30 * pose.trip;
    headTarget.x += .24 * pose.wobble;
    headPitch += .28 * pose.wobble;
    headRoll = .38 * pose.wobble;
  }
  const bend = new T.Vector3(0, rig.calf ? .10 : .24, rig.calf ? .16 : .42);
  if (!rig.calf && pose.drink > .5) bend.set(0, .08, .48);
  const neckPoints = solveNeck(rig.neckBase, headTarget, p.neckLengths, bend);
  for (let i = 0; i < 3; i++) setSegment(rig.neckSegments[i], neckPoints[i], neckPoints[i + 1]);
  for (let i = 0; i < 4; i++) rig.neckJoints[i].position.copy(neckPoints[i]);
  rig.head.position.copy(neckPoints[3]);
  rig.head.quaternion.setFromEuler(new T.Euler(headPitch, 0, headRoll, 'YXZ'));

  const tailBase = new T.Vector3(0, .22, -p.bodyL * .94);
  const sway = Math.sin(t * TAU / LOOP * 3 + (rig.calf ? 1.4 : 0)) * .12;
  const tailPoints = [
    tailBase,
    tailBase.clone().add(new T.Vector3(sway * .25, -.38, -.13)),
    tailBase.clone().add(new T.Vector3(sway * .55, -.76, -.20)),
    tailBase.clone().add(new T.Vector3(sway, -1.10 * (rig.calf ? .72 : 1), -.23))
  ];
  for (let i = 0; i < 3; i++) setSegment(rig.tailSegments[i], tailPoints[i], tailPoints[i + 1]);
  rig.tailTuft.position.copy(tailPoints[3]);
  rig.root.updateMatrixWorld(true);
  const mouthWorld = rig.mouthLocal.clone().applyMatrix4(rig.head.matrixWorld);
  return { mouthWorld, rootY, feet };
}

// Water contact and mouth drips share the same ripple field.
const ripples = Array.from({ length: 8 }, () => ({ x: 0, z: 0, start: -100, strength: 0 }));
let rippleCursor = 0, nextTouch = 5.1, nextDrip = 8.25, lastEffectTime = -1;
let effectRandom = 0x91827364;
function effectRandomValue() {
  effectRandom = (Math.imul(effectRandom, 1103515245) + 12345) >>> 0;
  return effectRandom / 4294967296;
}
function addRipple(x, z, strength, time) {
  const r = ripples[rippleCursor]; rippleCursor = (rippleCursor + 1) % ripples.length;
  r.x = x; r.z = z; r.start = time; r.strength = strength;
}
const dripGeometry = new T.SphereGeometry(.048, 7, 5);
const dripMaterial = new T.MeshStandardMaterial({ color: 0xb9e1df, roughness: .18, metalness: .05, transparent: true, opacity: .82 });
const drips = [];
for (let i = 0; i < 30; i++) {
  const mesh = new T.Mesh(dripGeometry, dripMaterial);
  mesh.visible = false; scene.add(mesh);
  drips.push({ mesh, velocity: new T.Vector3(), life: 0 });
}
let dripCursor = 0;
function spawnDrip(position) {
  const d = drips[dripCursor]; dripCursor = (dripCursor + 1) % drips.length;
  d.mesh.visible = true; d.mesh.position.copy(position);
  d.mesh.scale.set(.80, 1.9, .80);
  d.velocity.set((effectRandomValue() - .5) * .35, -.15 - effectRandomValue() * .25, (effectRandomValue() - .5) * .35);
  d.life = 2.5;
}
function resetEffects() {
  for (const r of ripples) { r.start = -100; r.strength = 0; }
  for (const d of drips) { d.life = 0; d.mesh.visible = false; }
  nextTouch = 5.1; nextDrip = 8.25; rippleCursor = 0; dripCursor = 0;
  effectRandom = 0x91827364;
}
function updateEffects(t, motherResult, pose) {
  if (lastEffectTime < 0 || t < lastEffectTime - .05) resetEffects();
  const dt = lastEffectTime < 0 || t < lastEffectTime ? 1 / 60 : Math.min(.05, Math.max(.001, t - lastEffectTime));
  const mouth = motherResult.mouthWorld;
  if (pose.drink > .94 && t >= nextTouch && t < 8.25) {
    addRipple(mouth.x, mouth.z, .95, t);
    nextTouch += .43;
  }
  if (t > 8.2 && t < 9.65 && pose.drink < .96 && pose.drink > .025 && t >= nextDrip) {
    spawnDrip(mouth); nextDrip += .085;
  }
  for (const d of drips) {
    if (d.life <= 0) continue;
    d.life -= dt;
    d.velocity.y -= 5.8 * dt;
    d.mesh.position.addScaledVector(d.velocity, dt);
    d.mesh.scale.y = 1.9 + Math.min(1.5, -d.velocity.y * .18);
    if (d.mesh.position.y <= WATER_LEVEL) {
      addRipple(d.mesh.position.x, d.mesh.position.z, .55, t);
      d.life = 0; d.mesh.visible = false;
    } else if (d.life <= 0) d.mesh.visible = false;
  }
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i];
    waterUniforms.uRipples.value[i].set(r.x, r.z, r.start, t - r.start < 4 ? r.strength : 0);
  }
  waterUniforms.uTime.value = t;
  waterUniforms.uPhase.value = t * TAU / LOOP;
  lastEffectTime = t;
}

// Mouse/touch orbit and wheel zoom; there is deliberately no visible interface.
const orbit = { theta: .72, phi: 1.13, radius: 17.5, target: new T.Vector3(0, 1.8, 0) };
let dragging = false, lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', e => {
  if (!dragging) return;
  orbit.theta -= (e.clientX - lastX) * .006;
  orbit.phi = clamp(orbit.phi - (e.clientY - lastY) * .005, .28, 1.48);
  lastX = e.clientX; lastY = e.clientY;
});
renderer.domElement.addEventListener('pointerup', e => { dragging = false; });
renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault(); orbit.radius = clamp(orbit.radius * (1 + e.deltaY * .001), 8, 30);
}, { passive: false });
function updateCamera() {
  const horizontal = Math.sin(orbit.phi) * orbit.radius;
  camera.position.set(
    orbit.target.x + Math.sin(orbit.theta) * horizontal,
    orbit.target.y + Math.cos(orbit.phi) * orbit.radius,
    orbit.target.z + Math.cos(orbit.theta) * horizontal
  );
  camera.lookAt(orbit.target);
}
updateCamera();
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const startTime = performance.now();
let previousTime = -1;
function frame(now) {
  const t = mod((now - startTime) * .001, LOOP);
  const adultPose = motherPose(t), calfPoseValue = calfPose(t);
  const adultResult = updateRig(adult, adultPose, t, 48, motherPose);
  updateRig(calf, calfPoseValue, t, 64, calfPose);
  updateEffects(t, adultResult, adultPose);
  renderer.render(scene, camera);
  previousTime = t;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
