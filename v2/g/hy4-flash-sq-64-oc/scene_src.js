// Procedural giraffe waterhole scene - all geometry/textures/animation generated in code.
const LOOP = 20;
const WATER_Y = 0.04;
const HOLE_R = 3.25;
const MAX_RIPPLES = 16;

// ---------- utilities ----------
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function noise2(x, z) {
  return 0.26 * Math.sin(x * 0.13) * Math.cos(z * 0.11)
       + 0.17 * Math.sin(x * 0.31 + z * 0.27)
       + 0.11 * Math.cos(z * 0.42 - x * 0.19)
       + 0.05 * Math.sin(x * 0.83 + z * 0.71);
}
function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const basin = -1.35 * Math.exp(-Math.pow(r / (HOLE_R * 1.05), 4));
  const rim = 0.32 * Math.exp(-Math.pow((r - HOLE_R - 0.75) / 1.5, 2));
  return noise2(x, z) + basin + rim;
}

function makeCanvasTexture(draw, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function coatTexture(isCalf) {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = isCalf ? '#e0c48d' : '#d9b877';
    ctx.fillRect(0, 0, w, h);
    // subtle hide grain
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = 'rgba(120,80,30,' + (0.02 + Math.random() * 0.05) + ')';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    const n = isCalf ? 78 : 54;
    for (let i = 0; i < n; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const rx = (isCalf ? 7 : 12) * (0.6 + Math.random() * 0.9);
      const ry = rx * (0.62 + Math.random() * 0.4);
      ctx.beginPath();
      for (let a = 0; a <= 24; a++) {
        const th = a / 24 * Math.PI * 2;
        const wob = 0.82 + 0.28 * Math.sin(3 * th + i) + 0.1 * Math.cos(5 * th + i * 2);
        const px = x + rx * wob * Math.cos(th);
        const py = y + ry * wob * Math.sin(th);
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = isCalf ? 'rgba(126,84,42,0.62)' : 'rgba(112,72,34,0.82)';
      ctx.fill();
    }
  }, 256, 256);
}

function dirtTexture() {
  return makeCanvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#8a7a54'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 90 + Math.random() * 70;
      ctx.fillStyle = 'rgba(' + (v + 20) + ',' + v + ',' + (v - 30) + ',0.35)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
  }, 256, 256);
}

// ---------- renderer / scene ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8dbbd6);
scene.fog = new THREE.Fog(0x9fc2d8, 38, 110);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(10, 7.5, 15);
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.set(0, 2.0, 0);
controls.minDistance = 6;
controls.maxDistance = 55;
controls.maxPolarAngle = Math.PI * 0.495;

scene.add(new THREE.HemisphereLight(0xdff0ff, 0x6b5a38, 0.75));
const sun = new THREE.DirectionalLight(0xfff0d0, 1.5);
sun.position.set(-18, 28, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0006;
scene.add(sun);

// ---------- terrain ----------
const groundTex = dirtTexture();
groundTex.repeat.set(18, 18);
const groundGeo = new THREE.PlaneGeometry(120, 120, 128, 128);
groundGeo.rotateX(-Math.PI / 2);
const gp = groundGeo.attributes.position;
for (let i = 0; i < gp.count; i++) {
  gp.setY(i, groundHeight(gp.getX(i), gp.getZ(i)));
}
groundGeo.computeVertexNormals();
const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, color: 0xbba46e });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.receiveShadow = true;
scene.add(ground);

// distant acacias / rocks, purely procedural
function addTree(x, z, s) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 2.2 * s, 7), new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 }));
  trunk.position.y = groundHeight(x, z) + 1.1 * s; trunk.castShadow = true; g.add(trunk);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x4b6b3a, roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry((0.9 + Math.random() * 0.35) * s, 10, 6), canopyMat);
    c.scale.y = 0.34;
    c.position.set((Math.random() - 0.5) * 1.6 * s, groundHeight(x, z) + (2.1 + Math.random() * 0.3) * s, (Math.random() - 0.5) * 1.6 * s);
    c.castShadow = true; g.add(c);
  }
  g.position.set(x, 0, z); scene.add(g);
}
[[-16, -8, 1.1], [-14, 10, 0.9], [14, -10, 1.0], [18, 6, 1.15], [5, -16, 0.85], [-7, 16, 0.95]].forEach(p => addTree(p[0], p[1], p[2]));
function addRock(x, z, s) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), new THREE.MeshStandardMaterial({ color: 0x77705e, roughness: 1, flatShading: true }));
  m.position.set(x, groundHeight(x, z) + s * 0.35, z);
  m.rotation.set(Math.random(), Math.random(), Math.random());
  m.castShadow = true; m.receiveShadow = true; scene.add(m);
}
[[-12, 4, 0.8], [11, -5, 0.9], [3, 12, 0.6], [-6, -12, 0.7]].forEach(p => addRock(p[0], p[1], p[2]));

// ---------- water shader with ripples ----------
const rippleCenters = [];
const rippleTimes = [];
for (let i = 0; i < MAX_RIPPLES; i++) { rippleCenters.push(new THREE.Vector3(0, 0, 0)); rippleTimes.push(-100); }
const waterUniforms = {
  uTime: { value: 0 },
  uCenter: { value: rippleCenters },
  uStart: { value: rippleTimes }
};
const waterMat = new THREE.ShaderMaterial({
  uniforms: waterUniforms,
  transparent: true,
  depthWrite: false,
  vertexShader: `
    uniform float uTime;
    uniform vec3 uCenter[${MAX_RIPPLES}];
    uniform float uStart[${MAX_RIPPLES}];
    varying vec2 vUv;
    varying float vRip;
    void main(){
      vUv = uv;
      vec3 p = position;
      float wave = 0.018*sin(p.x*2.3+uTime*1.3) + 0.014*sin(p.z*2.9-uTime*1.7);
      float rip = 0.0;
      for(int i=0;i<${MAX_RIPPLES};i++){
        float age = uTime - uStart[i];
        if(age>0.0 && age<3.2){
          float d = distance(p.xz, uCenter[i].xz);
          float front = age*0.95;
          float ring = sin((d-front)*11.0);
          float env = exp(-abs(d-front)*1.7)*exp(-age*0.75);
          rip += ring*env*0.055;
        }
      }
      p.y += wave + rip;
      vRip = rip;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    varying float vRip;
    uniform float uTime;
    void main(){
      vec3 deep = vec3(0.09,0.30,0.34);
      vec3 shallow = vec3(0.20,0.50,0.48);
      float mixf = 0.5+0.5*sin(vUv.x*18.0+uTime*0.7)*sin(vUv.y*18.0-uTime*0.5);
      vec3 col = mix(deep,shallow,mixf*0.5);
      col += vec3(0.35,0.45,0.42)*abs(vRip)*7.0;
      float edge = smoothstep(0.0,0.06,vUv.x)*smoothstep(0.0,0.06,1.0-vUv.x);
      gl_FragColor = vec4(col, 0.86);
    }
  `
});
const waterGeo = new THREE.CircleGeometry(HOLE_R, 84);
waterGeo.rotateX(-Math.PI / 2);
const water = new THREE.Mesh(waterGeo, waterMat);
water.position.y = WATER_Y;
scene.add(water);

function addRipple(x, z, time) {
  let idx = 0, oldest = -100;
  for (let i = 0; i < MAX_RIPPLES; i++) {
    if (rippleTimes[i] < oldest) { oldest = rippleTimes[i]; idx = i; }
  }
  rippleCenters[idx].set(x, WATER_Y, z);
  rippleTimes[idx] = time;
}

// ---------- droplets ----------
const dropletMat = new THREE.MeshStandardMaterial({ color: 0xbfe4e6, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.8 });
const dropletGeo = new THREE.SphereGeometry(1, 8, 6);
const droplets = [];
for (let i = 0; i < 44; i++) {
  const m = new THREE.Mesh(dropletGeo, dropletMat);
  m.visible = false; scene.add(m);
  droplets.push({ mesh: m, active: false, vel: new THREE.Vector3() });
}
function spawnDrip(pos) {
  for (let i = 0; i < droplets.length; i++) {
    const d = droplets[i];
    if (!d.active) {
      d.active = true;
      d.mesh.visible = true;
      d.mesh.scale.setScalar(0.025 + Math.random() * 0.02);
      d.mesh.position.copy(pos);
      d.vel.set(-pos.x * 0.35 + (Math.random() - 0.5) * 0.18, -0.2 - Math.random() * 0.3, -pos.z * 0.35 + (Math.random() - 0.5) * 0.18);
      return;
    }
  }
}
function updateDroplets(dt, t) {
  for (const d of droplets) {
    if (!d.active) continue;
    d.vel.y -= 9.8 * dt;
    d.mesh.position.addScaledVector(d.vel, dt);
    if (d.mesh.position.y <= WATER_Y) {
      addRipple(THREE.MathUtils.clamp(d.mesh.position.x, -HOLE_R * 0.95, HOLE_R * 0.95), THREE.MathUtils.clamp(d.mesh.position.z, -HOLE_R * 0.95, HOLE_R * 0.95), t);
      d.active = false; d.mesh.visible = false;
    }
  }
}

// ---------- spline path ----------
const momKeys = [
  { t: 0,  p: [-9.5, 0] },
  { t: 3.6, p: [-4.5, 0] },
  { t: 7.0, p: [-4.5, 0] },
  { t: 11.0, p: [0, 9] },
  { t: 15.0, p: [7.5, 6] },
  { t: 17.0, p: [9.5, 0] },
  { t: 18.5, p: [5.5, -7] },
  { t: 20.0, p: [-9.5, 0] }
];
function wrapT(t) { t %= LOOP; if (t < 0) t += LOOP; return t; }
function pathAt(keys, t) {
  t = wrapT(t);
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i], b = keys[i + 1];
  const dt = b.t - a.t;
  const u = clamp((t - a.t) / dt, 0, 1);
  const prev = keys[Math.max(0, i - 1)], next = keys[Math.min(keys.length - 1, i + 2)];
  const stationary = (a.p[0] === b.p[0] && a.p[1] === b.p[1]);
  const va = stationary ? [0, 0] : [(b.p[0] - prev.p[0]) / (b.t - prev.t), (b.p[1] - prev.p[1]) / (b.t - prev.t)];
  const vb = stationary ? [0, 0] : [(next.p[0] - a.p[0]) / (next.t - a.t), (next.p[1] - a.p[1]) / (next.t - a.t)];
  const h00 = 2*u*u*u - 3*u*u + 1, h10 = u*u*u - 2*u*u + u;
  const h01 = -2*u*u*u + 3*u*u, h11 = u*u*u - u*u;
  const x = h00*a.p[0] + h10*dt*va[0] + h01*b.p[0] + h11*dt*vb[0];
  const z = h00*a.p[1] + h10*dt*va[1] + h01*b.p[1] + h11*dt*vb[1];
  const dx = (6*u*u-6*u)*a.p[0]/dt + (3*u*u-4*u+1)*va[0] + (-6*u*u+6*u)*b.p[0]/dt + (3*u*u-2*u)*vb[0];
  const dz = (6*u*u-6*u)*a.p[1]/dt + (3*u*u-4*u+1)*va[1] + (-6*u*u+6*u)*b.p[1]/dt + (3*u*u-2*u)*vb[1];
  const segX = b.p[0] - a.p[0], segZ = b.p[1] - a.p[1];
  const segLen = Math.hypot(segX, segZ);
  const rawLen = Math.hypot(dx, dz);
  const len = rawLen || 1;
  let hx, hz;
  if (rawLen < 0.05) {
    if (segLen > 0.01) { hx = segX / segLen; hz = segZ / segLen; }
    else {
      const px = a.p[0] - prev.p[0], pz = a.p[1] - prev.p[1];
      const pl = Math.hypot(px, pz) || 1;
      hx = px / pl; hz = pz / pl;
    }
  } else {
    const dot = dx * segX + dz * segZ;
    if (dot >= 0 || segLen < 0.01) { hx = dx / len; hz = dz / len; }
    else { hx = -dx / len; hz = -dz / len; }
  }
  const speed = Math.max(rawLen, segLen / dt * 0.15);
  return { x, z, hx, hz, speed };
}
function motherPose(t) { return pathAt(momKeys, t); }
function calfPose(t) {
  const base = pathAt(momKeys, wrapT(t - 1.35));
  const perpX = -base.hz, perpZ = base.hx;
  return { x: base.x + perpX * 1.9, z: base.z + perpZ * 1.9, hx: base.hx, hz: base.hz, speed: base.speed };
}

// ---------- gait IK ----------
const DOWN = new THREE.Vector3(0, -1, 0);
function makeLeg(material, hoofMat, len1, len2, width) {
  const pivot = new THREE.Group();
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.95, width * 0.78, len1, 12), material);
  upper.position.y = -len1 / 2; upper.castShadow = true; pivot.add(upper);
  const knee = new THREE.Group(); knee.position.y = -len1; pivot.add(knee);
  const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(width * 0.95, 12, 8), material);
  kneeBall.castShadow = true; knee.add(kneeBall);
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.62, width * 0.7, len2, 12), material);
  lower.position.y = -len2 / 2; lower.castShadow = true; knee.add(lower);
  const hoof = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.9, width * 0.82, width * 1.15, 10), hoofMat);
  hoof.position.y = -len2 - width * 0.4; hoof.castShadow = true; knee.add(hoof);
  return { pivot, knee, len1, len2 };
}
function solveLeg(leg, shoulderWorld, footTarget, bendSign, heading, bodyQuat) {
  const v = footTarget.clone().sub(shoulderWorld);
  let d = v.length();
  const maxD = leg.len1 + leg.len2 - 0.012;
  const minD = Math.abs(leg.len1 - leg.len2) + 0.03;
  d = clamp(d, minD, maxD);
  const dir = v.normalize();
  const cosA = clamp((leg.len1*leg.len1 + d*d - leg.len2*leg.len2) / (2*leg.len1*d), -1, 1);
  const theta = Math.acos(cosA);
  const fwd = new THREE.Vector3(heading.x, 0, heading.z).normalize();
  const n = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0,1,0)).normalize();
  const perp = new THREE.Vector3().crossVectors(n, dir).normalize().multiplyScalar(bendSign);
  const kneePos = shoulderWorld.clone().addScaledVector(dir, leg.len1*Math.cos(theta)).addScaledVector(perp, leg.len1*Math.sin(theta));
  const upDir = kneePos.clone().sub(shoulderWorld).normalize();
  const lowDir = footTarget.clone().sub(kneePos).normalize();
  const qUpWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, upDir);
  const qLowWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, lowDir);
  const invBody = bodyQuat.clone().invert();
  leg.pivot.quaternion.copy(invBody.multiply(qUpWorld));
  const shoulderWorldQ = bodyQuat.clone().multiply(leg.pivot.quaternion);
  leg.knee.quaternion.copy(shoulderWorldQ.clone().invert().multiply(qLowWorld));
}

// ---------- giraffe builder ----------
function buildGiraffe(cfg) {
  const root = new THREE.Group();
  scene.add(root);
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const coatMat = new THREE.MeshStandardMaterial({ map: coatTexture(cfg.calf), roughness: 0.88, color: 0xffffff });
  const maneMat = new THREE.MeshStandardMaterial({ color: cfg.calf ? 0x6d4a2a : 0x5c3b22, roughness: 0.9 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2c2824, roughness: 0.75 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x302820, roughness: 0.7 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x11100e, roughness: 0.2 });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 18), coatMat);
  torso.scale.set(cfg.bodyW * 0.5, cfg.bodyH * 0.5, cfg.bodyL * 0.5);
  torso.castShadow = true; torso.receiveShadow = true; bodyGroup.add(torso);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), coatMat);
  rump.scale.set(cfg.bodyW * 0.46, cfg.bodyH * 0.46, cfg.bodyL * 0.24);
  rump.position.z = -cfg.bodyL * 0.34; rump.castShadow = true; bodyGroup.add(rump);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), coatMat);
  chest.scale.set(cfg.bodyW * 0.46, cfg.bodyH * 0.48, cfg.bodyL * 0.28);
  chest.position.z = cfg.bodyL * 0.32; chest.castShadow = true; bodyGroup.add(chest);

  // neck chain: segments each pivot rotates relative to parent
  const neckParts = [];
  let parent = bodyGroup;
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Group();
    if (i === 0) p.position.set(0, cfg.bodyH * 0.12, cfg.bodyL * 0.34);
    else p.position.y = -cfg.neckSeg;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(cfg.neckR * (1 - i * 0.09), cfg.neckR * (1 - i * 0.13), cfg.neckSeg, 14), coatMat);
    seg.position.y = -cfg.neckSeg / 2; seg.castShadow = true; p.add(seg);
    parent.add(p);
    neckParts.push(p);
    parent = p;
  }
  // mane ridge along neck back side
  const mane = new THREE.Mesh(THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(cfg.neckR * 0.32, cfg.neckLen * 0.82, 4, 8) : new THREE.CylinderGeometry(cfg.neckR * 0.32, cfg.neckR * 0.32, cfg.neckLen * 0.82, 8), maneMat);
  mane.rotation.x = 0.42;
  mane.position.set(0, cfg.bodyH * 0.12 + cfg.neckLen * 0.40, cfg.bodyL * 0.34 + cfg.neckLen * 0.85);
  bodyGroup.add(mane);

  // head attached to neck tip
  const head = new THREE.Group();
  head.position.y = -cfg.neckSeg;
  neckParts[3].add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), coatMat);
  skull.scale.set(cfg.headR * 1.05, cfg.headR * 0.85, cfg.headR * 1.35);
  skull.castShadow = true; head.add(skull);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), coatMat);
  muzzle.scale.set(cfg.headR * 0.72, cfg.headR * 0.6, cfg.headR * 0.9);
  muzzle.position.set(0, -cfg.headR * 0.75, -cfg.headR * 0.75);
  muzzle.castShadow = true; head.add(muzzle);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(cfg.headR * 0.62, 10, 8), darkMat);
  nose.position.set(0, -cfg.headR * 1.18, -cfg.headR * 0.92); head.add(nose);
  // ears
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(cfg.headR * 0.42, cfg.headR * 0.85, 8), coatMat);
    ear.position.set(s * cfg.headR * 0.85, cfg.headR * 0.55, 0.1);
    ear.rotation.z = -s * 0.5; ear.castShadow = true; head.add(ear);
  }
  // ossicones
  for (const s of [-1, 1]) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(cfg.headR * 0.16, cfg.headR * 0.2, cfg.headR * 0.5, 8), darkMat);
    o.position.set(s * cfg.headR * 0.38, cfg.headR * 0.95, -cfg.headR * 0.15);
    o.castShadow = true; head.add(o);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(cfg.headR * 0.22, 10, 8), darkMat);
    tip.position.set(s * cfg.headR * 0.38, cfg.headR * 1.22, -cfg.headR * 0.15); head.add(tip);
  }
  // eyes
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(cfg.headR * 0.13, 10, 8), eyeMat);
    eye.position.set(s * cfg.headR * 0.86, -cfg.headR * 0.1, -cfg.headR * 0.5); head.add(eye);
  }

  // legs: front shoulder z=+bodyL*0.3, hind z=-bodyL*0.3
  const legs = [];
  const specs = [
    { name: 'FL', z: cfg.bodyL * 0.30, side: 1, sign: -1, phase: 0.0 },
    { name: 'FR', z: cfg.bodyL * 0.30, side: -1, sign: -1, phase: 0.5 },
    { name: 'HL', z: -cfg.bodyL * 0.30, side: 1, sign: 1, phase: 0.0 },
    { name: 'HR', z: -cfg.bodyL * 0.30, side: -1, sign: 1, phase: 0.5 }
  ];
  for (const sp of specs) {
    const leg = makeLeg(coatMat, hoofMat, cfg.leg1, cfg.leg2, cfg.legW);
    leg.pivot.position.set(sp.side * cfg.bodyW * 0.34, -cfg.bodyH * 0.12, sp.z);
    bodyGroup.add(leg.pivot);
    leg.name = sp.name; leg.sign = sp.sign; leg.phase = sp.phase;
    leg.localOffset = new THREE.Vector3(sp.side * cfg.bodyW * 0.34, -cfg.bodyH * 0.12, sp.z);
    legs.push(leg);
  }

  // tail
  const tail = new THREE.Group(); tail.position.set(0, cfg.bodyH * 0.22, -cfg.bodyL * 0.45); bodyGroup.add(tail);
  const tailStem = new THREE.Mesh(new THREE.CylinderGeometry(cfg.legW * 0.5, cfg.legW * 0.6, cfg.bodyL * 0.28, 8), coatMat);
  tailStem.position.y = -cfg.bodyL * 0.14; tail.add(tailStem);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(cfg.headR * 0.5, 10, 8), darkMat);
  tuft.position.y = -cfg.bodyL * 0.3; tail.add(tuft);

  return { group: root, bodyGroup, neckParts, head, legs, tail, cfg };
}

const adultCfg = {
  calf: false, bodyH: 1.02, bodyW: 1.18, bodyL: 2.75,
  neckSeg: 0.50, neckLen: 2.0, neckR: 0.23,
  headR: 0.32, leg1: 1.22, leg2: 1.24, legW: 0.135,
  bodyHeight: 2.62, stride: 1.08, lift: 0.26
};
const calfCfg = {
  calf: true, bodyH: 0.86, bodyW: 0.92, bodyL: 2.05,
  neckSeg: 0.28, neckLen: 1.12, neckR: 0.17,
  headR: 0.27, leg1: 0.85, leg2: 0.85, legW: 0.105,
  bodyHeight: 1.72, stride: 0.86, lift: 0.19
};
const adult = buildGiraffe(adultCfg);
const calf = buildGiraffe(calfCfg);

// ---------- animation ----------
function drinkAmount(t, start, hold, end) {
  if (t < start || t > end) return 0;
  if (t < start + 0.7) return smooth((t - start) / 0.7);
  if (t < hold) return 1;
  return 1 - smooth((t - hold) / (end - hold));
}
function stumbleAmount(t) {
  const start = 11.0, peak = 11.9, end = 13.0;
  if (t < start || t > end) return 0;
  if (t < peak) return smooth((t - start) / (peak - start));
  return 1 - smooth((t - peak) / (end - peak));
}
let lastT = 0;
function animateGiraffe(g, pose, t, cfg, drink, stumble, isCalf) {
  const gy = groundHeight(pose.x, pose.z);
  const bodyBase = gy + cfg.bodyHeight - drink * 0.35 - stumble * 0.16;
  const bodyPos = new THREE.Vector3(pose.x, bodyBase, pose.z);
  const hx = pose.hx, hz = pose.hz;
  const yaw = Math.atan2(hx, hz);
  const aheadX = pose.x + hx * 0.35, aheadZ = pose.z + hz * 0.35;
  const behindX = pose.x - hx * 0.35, behindZ = pose.z - hz * 0.35;
  let pitch = -Math.atan((groundHeight(aheadX, aheadZ) - groundHeight(behindX, behindZ)) / 0.7);
  pitch = clamp(pitch, -0.1, 0.1);
  const perpX = -hz, perpZ = hx;
  let roll = Math.atan((groundHeight(pose.x + perpX * 0.45, pose.z + perpZ * 0.45) - groundHeight(pose.x - perpX * 0.45, pose.z - perpZ * 0.45)) / 0.9);
  roll = clamp(roll, -0.1, 0.1);
  if (stumble > 0) {
    roll += stumble * 0.30 * Math.sin(t * 9);
    pitch += stumble * 0.24 * Math.sin(t * 7 + 1.2);
  }
  const bodyEuler = new THREE.Euler(pitch, yaw, roll, 'YXZ');
  const bodyQuat = new THREE.Quaternion().setFromEuler(bodyEuler);
  g.group.position.set(bodyPos.x, bodyPos.y, bodyPos.z);
  g.bodyGroup.rotation.set(pitch, yaw, roll, 'YXZ');
  g.bodyGroup.updateMatrix();

  // neck joint angles: upright ~1.16 rad above horizontal, drinking ~ -0.98 rad
  const alpha = 1.16 - drink * 2.35 + stumble * 0.22 * Math.sin(t * 8);
  const upWorld = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(hx, 0, hz).normalize();
  let parentQuat = bodyQuat.clone();
  let neckTip = new THREE.Vector3(0, cfg.bodyH * 0.12, cfg.bodyL * 0.34).applyQuaternion(bodyQuat).add(bodyPos);
  for (let i = 0; i < g.neckParts.length; i++) {
    const a = alpha - i * 0.075;
    const dir = fwd.clone().multiplyScalar(Math.cos(a)).addScaledVector(upWorld, Math.sin(a)).normalize();
    const qWorld = new THREE.Quaternion().setFromUnitVectors(DOWN, dir);
    const rel = parentQuat.clone().invert().multiply(qWorld);
    g.neckParts[i].quaternion.copy(rel);
    parentQuat = qWorld;
    neckTip.addScaledVector(dir, cfg.neckSeg);
  }
  // head orientation follows last neck segment
  g.head.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(DOWN, fwd.clone().multiplyScalar(Math.cos(alpha - 0.3)).addScaledVector(upWorld, Math.sin(alpha - 0.3)).normalize()).premultiply(parentQuat.clone().invert()));
  g.head.updateMatrix();
  // muzzle world position from neck tip plus head direction
  const headDir = fwd.clone().multiplyScalar(Math.cos(alpha - 0.3)).addScaledVector(upWorld, Math.sin(alpha - 0.3)).normalize();
  const muzzle = neckTip.clone().addScaledVector(headDir, cfg.headR * 1.35);
  g.tail.rotation.x = 0.08 * Math.sin(t * 3.1);

  for (const leg of g.legs) {
    const cyc = t / cfg.stride + leg.phase;
    const idx = Math.floor(cyc);
    const ph = cyc - idx;
    const duty = 0.62;
    const t0 = (idx - leg.phase) * cfg.stride;
    const t1 = (idx + 1 - leg.phase) * cfg.stride;
    const p0 = poseAtForAnimal(t0, isCalf);
    const p1 = poseAtForAnimal(t1, isCalf);
    const yaw0 = Math.atan2(p0.hx, p0.hz);
    const yaw1 = Math.atan2(p1.hx, p1.hz);
    const off = leg.localOffset;
    const a0 = off.clone().applyAxisAngle(new THREE.Vector3(0,1,0), yaw0).add(new THREE.Vector3(p0.x, groundHeight(p0.x, p0.z), p0.z));
    const a1 = off.clone().applyAxisAngle(new THREE.Vector3(0,1,0), yaw1).add(new THREE.Vector3(p1.x, groundHeight(p1.x, p1.z), p1.z));
    a0.y += 0.03; a1.y += 0.03;
    let foot;
    if (ph < duty) foot = a0.clone();
    else {
      const s = smooth((ph - duty) / (1 - duty));
      foot = a0.clone().lerp(a1, s);
      const speedFactor = clamp(pose.speed / 1.6, 0, 1);
      foot.y += Math.sin(Math.PI * s) * cfg.lift * speedFactor * (1 - stumble * 0.4);
    }
    if (stumble > 0 && leg.name[0] === 'F') {
      foot.x += stumble * 0.10 * Math.sin(t * 10 + (leg.name[1] === 'L' ? 0 : 1.7));
      foot.z -= stumble * 0.12;
    }
    const shoulderWorld = off.clone().applyQuaternion(bodyQuat).add(bodyPos);
    solveLeg(leg, shoulderWorld, foot, leg.sign, new THREE.Vector3(hx, 0, hz), bodyQuat);
  }
  return { muzzle, headDir, neckTip };
}

function poseAtForAnimal(t, isCalf) { return isCalf ? calfPose(t) : motherPose(t); }

// ---------- frame loop ----------
let lastRippleMouth = -100;
let lastDrip = -100;
let prevTime = 0;
function frame() {
  const now = clock.getElapsedTime() % LOOP;
  const dt = Math.min(0.05, now - prevTime < 0 ? now + LOOP - prevTime : now - prevTime);
  prevTime = now;
  waterUniforms.uTime.value = now;
  const momPose = motherPose(now);
  const calfPoseNow = calfPose(now);
  const momDrink = drinkAmount(now, 4.55, 6.35, 7.55);
  const calfDrink = drinkAmount(now, 5.9, 7.5, 8.8);
  const stumble = stumbleAmount(now);
  const momInfo = animateGiraffe(adult, momPose, now, adultCfg, momDrink, 0, false);
  const calfInfo = animateGiraffe(calf, calfPoseNow, now, calfCfg, calfDrink, stumble, true);

  // mouth contact ripples while drinking
  if (momDrink > 0.55 && momInfo.muzzle.y < WATER_Y + 0.45) {
    if (now - lastRippleMouth > 0.55) {
      addRipple(THREE.MathUtils.clamp(momInfo.muzzle.x, -HOLE_R, HOLE_R), THREE.MathUtils.clamp(momInfo.muzzle.z, -HOLE_R, HOLE_R), now);
      lastRippleMouth = now;
    }
  }
  // drips from mouth while lifting head
  if (now > 6.4 && now < 7.7 && momDrink > 0.05) {
    if (now - lastDrip > 0.10) {
      spawnDrip(momInfo.muzzle.clone().add(new THREE.Vector3(0, -0.05, 0)));
      lastDrip = now;
    }
  }
  // calf ripple if drinking near water
  if (calfDrink > 0.6 && calfInfo.muzzle.y < WATER_Y + 0.5 && now - lastRippleMouth > 0.9) {
    addRipple(THREE.MathUtils.clamp(calfInfo.muzzle.x, -HOLE_R, HOLE_R), THREE.MathUtils.clamp(calfInfo.muzzle.z, -HOLE_R, HOLE_R), now);
    lastRippleMouth = now;
  }

  updateDroplets(dt, now);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
const clock = new THREE.Clock();
frame();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
