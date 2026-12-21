'use strict';
// Terrain, water, sky and vegetation. Everything is procedural.
const PERIOD = 20;
const G = {};                       // shared globals
const V3 = THREE.Vector3;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(i, j) { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}
function fbm(x, y, oct) { let s = 0, a = .5; for (let k = 0; k < oct; k++) { s += a * vnoise(x, y); x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; a *= .5; } return s; }

// pool is an irregular ellipse; main.js positions it where the mother's mouth reaches
const POOL = { x: -3, z: -1.4, rx: 3.2, rz: 2.3, ang: 0 };
function poolDist(x, z) {           // <1 inside the water
  const dx = x - POOL.x, dz = z - POOL.z, c = Math.cos(POOL.ang), s = Math.sin(POOL.ang);
  const u = (dx * c + dz * s) / POOL.rx, v = (-dx * s + dz * c) / POOL.rz;
  return Math.hypot(u, v) * (1 + (fbm(x * .7 + 3, z * .7 + 9, 3) - .45) * .35);
}
function groundH(x, z) {
  let h = .13 + (fbm(x * .22, z * .22, 4) - .47) * .75 + (fbm(x * 1.3, z * 1.3, 2) - .4) * .07;
  const r = Math.hypot(x, z - 2);
  h += smooth(16, 60, r) * (fbm(x * .045 + 7, z * .045, 4) - .35) * 9;
  const d = poolDist(x, z);
  const bed = -.42 + .4 * smooth(.25, 1.0, d);           // below water level (y = 0)
  return lerp(bed, h, smooth(.82, 1.45, d));
}

const SUN_DIR = new V3(.55, .62, .42).normalize();
const SKY_GLSL = `
uniform vec3 sunDir;
vec3 skyColor(vec3 d){
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(vec3(0.80,0.80,0.76), vec3(0.42,0.62,0.86), pow(h,0.45));
  c = mix(c, vec3(0.20,0.40,0.72), smoothstep(0.35,1.0,h));
  float s = max(dot(d, sunDir), 0.0);
  c += vec3(1.0,0.82,0.55) * (pow(s,900.0)*4.0 + pow(s,12.0)*0.22);
  return c;
}`;

function makeCanvas(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = fn(x, y), i = (y * size + x) * 4;
    img.data[i] = v[0]; img.data[i + 1] = v[1]; img.data[i + 2] = v[2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
// tileable value noise for textures
function tnoise(x, y, p) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, m = k => ((k % p) + p) % p;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash2(m(i), m(j)), hash2(m(i + 1), m(j)), u), lerp(hash2(m(i), m(j + 1)), hash2(m(i + 1), m(j + 1)), u), v);
}

function buildTerrain(scene) {
  // non-uniform grid: fine near the action, coarse far away
  const N = 420, pos = [], col = [], uv = [], idx = [];
  const warp = u => { const a = u * 2 - 1; return Math.sign(a) * (Math.abs(a) * 22 + Math.pow(Math.abs(a), 4) * 100); };
  const dry = new THREE.Color(0xb8945c), sand = new THREE.Color(0xc2a378), red = new THREE.Color(0x9a6b45),
    grass = new THREE.Color(0x8d8a4a), mud = new THREE.Color(0x54402c), bed = new THREE.Color(0x3e3a25), c = new THREE.Color();
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = warp(i / N), z = warp(j / N) + 2, h = groundH(x, z);
    pos.push(x, h, z); uv.push(x * .45, z * .45);
    c.copy(sand).lerp(dry, smooth(.35, .6, fbm(x * .5, z * .5, 3)));
    c.lerp(red, smooth(.5, .68, fbm(x * .17 + 20, z * .17, 4)));
    c.lerp(grass, smooth(.46, .66, fbm(x * .33 + 4, z * .33 + 30, 4)) * .8);
    const d = poolDist(x, z);
    c.lerp(mud, 1 - smooth(1.02, 1.38, d));
    c.lerp(bed, 1 - smooth(.6, 1.0, d));
    c.convertSRGBToLinear(); col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const tex = makeCanvas(512, (x, y) => {
    let v = 0, a = .5;
    for (let f = 8; f <= 256; f *= 2) { v += a * tnoise(x * f / 512, y * f / 512, f); a *= .62; }
    let l = 150 + v * 85;
    const s = hash2(x >> 1, y >> 1);
    if (s > .985) l += 45; else if (s < .02) l -= 55;
    l = clamp(l, 0, 255); return [l, l * .985, l * .96];
  });
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: .035, roughness: .96 });
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
}

function buildSky(scene) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: `varying vec3 vd; void main(){ vd = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: SKY_GLSL + `
    varying vec3 vd;
    float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
    void main(){
      vec3 d = normalize(vd); vec3 c = skyColor(d);
      if(d.y>0.0){ vec2 p = d.xz/(d.y+0.12)*1.6; float v=0.0, a=0.5;
        for(int k=0;k<5;k++){ v+=a*n2(p); p=p*2.1+3.7; a*=0.52; }
        c = mix(c, vec3(0.97,0.95,0.91), smoothstep(0.52,0.80,v)*smoothstep(0.02,0.2,d.y)*0.8); }
      gl_FragColor = vec4(c,1.0);
    }`
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), m);
  s.renderOrder = -10; scene.add(s);
}

const MAXR = 40;
function buildWater(scene) {
  const g = new THREE.PlaneGeometry(POOL.rx * 3.2, POOL.rx * 3.2, 220, 220);
  g.rotateX(-Math.PI / 2); g.translate(POOL.x, 0, POOL.z);
  const p = g.attributes.position, depth = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) depth[i] = -groundH(p.getX(i), p.getZ(i));
  g.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
  const rt = new THREE.WebGLRenderTarget(1024, 1024);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      sunDir: { value: SUN_DIR }, time: { value: 0 }, refl: { value: rt.texture },
      texMat: { value: new THREE.Matrix4() },
      rip: { value: Array.from({ length: MAXR }, () => new THREE.Vector4(0, 0, 99, 0)) }
    },
    vertexShader: `
    #define MAXR ${MAXR}
    attribute float depth; uniform vec4 rip[MAXR]; uniform mat4 texMat;
    varying float vDepth; varying vec3 wp; varying vec4 vProj;
    void main(){
      vec3 p = position; float h = 0.0;
      for(int i=0;i<MAXR;i++){ vec4 r=rip[i]; if(r.w<=0.0) continue;
        float d = length(p.xz-r.xy) - r.z*0.55;
        h += r.w*0.012*exp(-d*d*60.0)*cos(d*30.0)*exp(-r.z*1.3); }
      p.y += h*smoothstep(0.0,0.05,depth);
      vDepth = depth; wp = p; vProj = texMat*vec4(p.x,0.0,p.z,1.0);
      gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0);
    }`,
    fragmentShader: SKY_GLSL + `
    #define MAXR ${MAXR}
    uniform vec4 rip[MAXR]; uniform float time; uniform sampler2D refl;
    varying float vDepth; varying vec3 wp; varying vec4 vProj;
    void main(){
      if(vDepth < -0.015) discard;
      vec2 grad = vec2(0.0); float foam = 0.0;
      for(int i=0;i<MAXR;i++){ vec4 r=rip[i]; if(r.w<=0.0) continue;
        vec2 q = wp.xz - r.xy; float l = length(q)+1e-4; float age=r.z;
        float d = l - age*0.55;
        float env = r.w*exp(-d*d*38.0)*exp(-age*1.15)/(1.0+l*1.2);
        grad += q/l * (-sin(d*34.0)) * env*0.55;
        foam += r.w*exp(-l*l*500.0)*exp(-age*7.0);
      }
      // gentle wind wavelets; frequencies are multiples of 1/20 Hz so the loop is seamless
      float w = 6.2831853*time/20.0;
      grad += 0.012*vec2(cos(wp.x*5.1+wp.z*2.3+w*14.0), cos(wp.z*6.3-wp.x*1.7-w*17.0));
      grad += 0.007*vec2(cos(wp.x*13.0-wp.z*9.0-w*31.0), cos(wp.x*8.0+wp.z*15.0+w*37.0));
      vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
      vec3 v = normalize(cameraPosition - wp);
      vec3 rd = reflect(-v, n); rd.y = abs(rd.y);
      vec2 uv = vProj.xy/vProj.w + grad*0.12;
      vec3 rc = texture2D(refl, uv).rgb;
      float fr = 0.12 + 0.88*pow(1.0-max(dot(n,v),0.0), 3.0);
      float dk = smoothstep(0.0,0.35,vDepth);
      vec3 body = mix(vec3(0.33,0.26,0.15), vec3(0.11,0.13,0.08), dk);
      vec3 c = mix(body, rc, clamp(fr+0.12,0.0,1.0));
      c += vec3(1.0,0.9,0.7)*pow(max(dot(rd,sunDir),0.0),220.0)*2.0;
      c += clamp(grad.x*0.9 - grad.y*0.7, -0.12, 0.3);
      c = mix(c, vec3(0.85,0.85,0.8), clamp(foam,0.0,0.6));
      float a = smoothstep(-0.012,0.07,vDepth)*clamp(0.55+dk*0.3+fr*0.4,0.0,0.97);
      gl_FragColor = vec4(c, a);
    }`
  });
  const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 2; scene.add(mesh);
  return { mesh, mat, rt };
}

// merge simple geometries (position/normal/color) into one
function mergeGeo(list) {
  const pos = [], nor = [], col = [];
  for (const { g, m, c } of list) {
    const gg = g.index ? g.toNonIndexed() : g.clone();
    if (m) gg.applyMatrix4(m);
    const p = gg.attributes.position.array, n = gg.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); col.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
function tube(a, b, r0, r1, seg) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg || 7, 1, true);
  const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1));
  return { g, m };
}

function buildAcacia(scene, x, z, s, seed) {
  const R = rng(seed), wood = [], bark = new THREE.Color(0x55402d).convertSRGBToLinear();
  const top = [];
  const base = new V3(0, -.2, 0), mid = new V3((R() - .5) * .8, 2.2, (R() - .5) * .8);
  wood.push({ ...tube(base, mid, .26, .18, 9), c: bark });
  for (let i = 0; i < 6; i++) {
    const an = i / 6 * 6.283 + R(), r = 1.2 + R() * 1.6;
    const e = new V3(mid.x + Math.cos(an) * r, 3.9 + R() * .9, mid.z + Math.sin(an) * r);
    const k = mid.clone().lerp(e, .5); k.y += .35;
    wood.push({ ...tube(mid, k, .12, .08), c: bark }, { ...tube(k, e, .08, .03), c: bark });
    top.push(e);
  }
  const trunk = new THREE.Mesh(mergeGeo(wood), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  const leafG = new THREE.BufferGeometry();
  const lp = [], ln = [];
  for (let k = 0; k < 9; k++) {
    const a = R() * 6.28, rr = R() * .16, cx = Math.cos(a) * rr, cz = Math.sin(a) * rr, cy = (R() - .5) * .09, b = R() * 6.28;
    const c = Math.cos(b) * .075, sn = Math.sin(b) * .075;
    lp.push(cx - c, cy, cz - sn, cx + sn * .4, cy + .02, cz - c * .4, cx + c, cy, cz + sn);
    for (let q = 0; q < 3; q++) ln.push(0, 1, 0);
  }
  leafG.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  leafG.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3));
  const nL = 2600;
  const leaves = new THREE.InstancedMesh(leafG, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff }), nL);
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < nL; i++) {
    const t = top[i % top.length], a = R() * 6.28, r = Math.sqrt(R()) * 1.45;
    const yy = (1 - (r / 1.45) ** 2) * .45 * R();
    d.position.set(t.x + Math.cos(a) * r, t.y + yy + (R() - .5) * .1, t.z + Math.sin(a) * r);
    d.rotation.set((R() - .5) * .9, R() * 6.28, (R() - .5) * .9); d.scale.setScalar(.8 + R() * .7); d.updateMatrix();
    leaves.setMatrixAt(i, d.matrix);
    leaves.setColorAt(i, c.setHSL(.19 + R() * .06, .35 + R() * .15, .2 + yy * .2 + R() * .08).convertSRGBToLinear());
  }
  const g = new THREE.Group(); g.add(trunk, leaves);
  g.position.set(x, groundH(x, z), z); g.scale.setScalar(s);
  trunk.castShadow = leaves.castShadow = true;
  scene.add(g);
}

function buildVegetation(scene, clear) {
  const R = rng(77);
  // grass tufts
  const bp = [], bn = [], bc = [];
  for (let k = 0; k < 16; k++) {
    const a = R() * 6.28, r = R() * .09, x = Math.cos(a) * r, z = Math.sin(a) * r, h = .16 + R() * .24;
    const lx = Math.cos(a) * h * (.25 + R() * .5), lz = Math.sin(a) * h * (.25 + R() * .5), w = .008;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const mx = x + lx * .4, mz = z + lz * .4;
    const P = [[x - px, 0, z - pz], [x + px, 0, z + pz], [mx + px * .7, h * .65, mz + pz * .7], [x - px, 0, z - pz], [mx + px * .7, h * .65, mz + pz * .7], [mx - px * .7, h * .65, mz - pz * .7], [mx - px * .7, h * .65, mz - pz * .7], [mx + px * .7, h * .65, mz + pz * .7], [x + lx, h, z + lz]];
    for (const q of P) { bp.push(...q); bn.push(0, 1, 0); const t = Math.pow(.35 + .65 * q[1] / h, 2.2); bc.push(t, t, t); }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  tg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
  tg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  const N = 9000;
  const grass = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), N);
  const d = new THREE.Object3D(), c = new THREE.Color();
  let n = 0, guard = 0;
  while (n < N && guard++ < 200000) {
    const a = R() * 6.28, r = Math.pow(R(), .7) * 42, x = Math.cos(a) * r, z = Math.sin(a) * r + 2;
    if (poolDist(x, z) < 1.18 || fbm(x * .33 + 4, z * .33 + 30, 4) < .42 + R() * .16) continue;
    const near = clear(x, z);
    if (near < .25) continue;
    d.position.set(x, groundH(x, z) - .02, z); d.rotation.set(0, R() * 6.28, 0);
    d.scale.setScalar((.6 + R() * .9) * (near < 1 ? .55 : 1)); d.updateMatrix();
    grass.setMatrixAt(n, d.matrix);
    grass.setColorAt(n, c.setHSL(.11 + R() * .08, .35 + R() * .2, .38 + R() * .2).convertSRGBToLinear()); n++;
  }
  grass.count = n; grass.receiveShadow = true; scene.add(grass);
  // reeds at the far rim of the pool
  const reeds = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 160);
  n = 0; guard = 0;
  while (n < 160 && guard++ < 20000) {
    const x = POOL.x + (R() - .5) * 8, z = POOL.z + (R() - .5) * 7, pd = poolDist(x, z);
    if (pd < .9 || pd > 1.18 || clear(x, z) < 1.3 || (x - POOL.x) * .3 + (z - POOL.z) > -.3) continue;
    d.position.set(x, groundH(x, z) - .03, z); d.rotation.set(0, R() * 6.28, 0); d.scale.set(1, 2 + R() * 1.6, 1); d.updateMatrix();
    reeds.setMatrixAt(n, d.matrix); reeds.setColorAt(n, c.setHSL(.2 + R() * .05, .4, .3 + R() * .12).convertSRGBToLinear()); n++;
  }
  reeds.count = n; reeds.castShadow = true; scene.add(reeds);
  // pebbles and rocks
  const rg = new THREE.IcosahedronGeometry(1, 2);
  const rp = rg.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const v = new V3().fromBufferAttribute(rp, i);
    v.multiplyScalar(.75 + .5 * fbm(v.x * 1.7 + 5 + v.z, v.y * 1.7 - v.z, 3));
    rp.setXYZ(i, v.x, v.y, v.z);
  }
  rg.computeVertexNormals();
  const rm = new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true });
  G.rockGeo = rg; G.rockMat = rm;
  const rocks = new THREE.InstancedMesh(rg, rm, 900);
  n = 0; guard = 0;
  while (n < 900 && guard++ < 60000) {
    const a = R() * 6.28, r = R() * R() * 30, x = POOL.x + Math.cos(a) * r, z = POOL.z + Math.sin(a) * r;
    const big = R() < .025, s = big ? .18 + R() * .35 : .012 + R() * R() * .07;
    if (clear(x, z) < (big ? 1.5 : .3) || (big && poolDist(x, z) < .9)) continue;
    d.position.set(x, groundH(x, z) + s * .15, z); d.rotation.set(R() * 3, R() * 6, R() * 3); d.scale.set(s, s * .65, s); d.updateMatrix();
    rocks.setMatrixAt(n, d.matrix); rocks.setColorAt(n, c.setHSL(.07 + R() * .03, .15 + R() * .15, .33 + R() * .2).convertSRGBToLinear()); n++;
  }
  rocks.count = n; rocks.castShadow = rocks.receiveShadow = true; scene.add(rocks);
  // acacias
  buildAcacia(scene, -13, -10, 1.35, 3);
  buildAcacia(scene, 9, -14, 1.15, 8);
  buildAcacia(scene, 15, 7, 1.0, 12);
  buildAcacia(scene, -18, 12, 1.2, 15);
  for (let i = 0; i < 22; i++) { const a = R() * 6.28, r = 30 + R() * 45; buildAcacia(scene, Math.cos(a) * r, Math.sin(a) * r, .8 + R() * .7, 100 + i); }
}
