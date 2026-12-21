'use strict';
// Terrain, sky, vegetation and water. Units are metres; the water surface is y = 0.

const LOOP = 19.5; // length of the whole sequence in seconds
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), u), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), u), v) * 2 - 1;
}

// 1 at the shoreline, below 1 in the pond, above 1 on land
function pondRho(x, z) {
  return Math.hypot(x / 5.4, z / 3.7) + 0.07 * noise2(x * 0.45 + 7, z * 0.45 + 3)
    - 0.16 * Math.exp(-((x - 0.9) ** 2 + (z + 3.1) ** 2) / 1.3); // small bay where the animals drink
}
function groundHeight(x, z) {
  const rho = pondRho(x, z);
  const far = Math.hypot(x, z + 4);
  const land = 0.36 + 0.24 * noise2(x * 0.23 + 11, z * 0.23 + 5) + 0.1 * noise2(x * 0.55 + 31, z * 0.55)
    + 0.03 * noise2(x * 1.3, z * 1.3 + 9)
    + sstep(14, 70, far) * (1.6 + 2.6 * noise2(x * 0.035 + 2, z * 0.035 + 8));
  const d = rho - 1;
  const basin = d < 0 ? -0.75 * (1 - Math.exp(d * 1.45)) : d * 1.0875;
  return lerp(basin, land, sstep(0.02, 0.5, d));
}
function groundNormal(x, z, e = 0.06, out = new THREE.Vector3()) {
  return out.set(groundHeight(x - e, z) - groundHeight(x + e, z), 2 * e, groundHeight(x, z - e) - groundHeight(x, z + e)).normalize();
}

const GLSL_NOISE = `
float hash31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float noise3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm3(vec3 p){ return noise3(p)*.5+noise3(p*2.03+5.1)*.27+noise3(p*4.1+1.7)*.15+noise3(p*8.3+9.2)*.08; }
vec3 bumpNormal(vec3 n, vec3 viewPos, float h, float amount){
  vec3 dx=dFdx(viewPos), dy=dFdy(viewPos);
  vec3 r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(abs(det)*n-amount*g);
}`;

const SUN_DIR = new THREE.Vector3(-0.62, 0.55, 0.56).normalize();

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sun; ${GLSL_NOISE}
      void main(){
        vec3 d=normalize(vDir); float y=max(d.y,0.);
        vec3 c=mix(vec3(.93,.74,.53),vec3(.52,.66,.80),smoothstep(0.,.28,y));
        c=mix(c,vec3(.17,.35,.63),smoothstep(.2,.95,y));
        float s=max(dot(d,sun),0.);
        c+=vec3(1.,.72,.42)*(pow(s,6.)*.16+pow(s,60.)*.35)+vec3(9.,7.6,5.6)*smoothstep(.9993,.9997,s);
        vec2 q=d.xz/(d.y+.12);
        float cl=fbm3(vec3(q*vec2(.7,1.7),3.))*.75+fbm3(vec3(q*3.1,8.))*.25;
        cl=smoothstep(.5,.78,cl)*smoothstep(.03,.2,d.y);
        c=mix(c,vec3(1.,.93,.84),cl*.62);
        c=mix(c,vec3(.42,.32,.2),smoothstep(0.,-.12,d.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), mat);
  m.frustumCulled = false;
  return m;
}

function makeGround() {
  const N = 400, pos = new Float32Array((N + 1) * (N + 1) * 3), wet = new Float32Array((N + 1) * (N + 1));
  const idx = new Uint32Array(N * N * 6);
  const warp = (u) => Math.sign(u) * (13 * Math.abs(u) + 180 * Math.pow(Math.abs(u), 5));
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) {
    const x = warp(i / N * 2 - 1), z = warp(j / N * 2 - 1) - 4;
    pos[k * 3] = x; pos[k * 3 + 1] = groundHeight(x, z); pos[k * 3 + 2] = z;
    wet[k] = pondRho(x, z);
  }
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRho', new THREE.BufferAttribute(wet, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRho; varying float vRho; varying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRho=aRho; vW=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vRho; varying vec3 vW; float gH; float gWet; ${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `
        float big=fbm3(vW*vec3(.35,.35,.35)), mid=fbm3(vW*2.3+4.), fine=fbm3(vW*17.);
        float peb=smoothstep(.66,.78,noise3(vW*21.))*smoothstep(.45,.6,mid);
        vec3 dry=mix(vec3(.40,.265,.145),vec3(.58,.43,.26),smoothstep(.3,.7,mid));
        dry=mix(dry,vec3(.45,.35,.19),smoothstep(.45,.65,big)*.45);
        dry*=.72+.55*fine; dry=mix(dry,vec3(.55,.47,.38)*(.7+.5*fine),peb*.3);
        float edge=vRho+(mid-.5)*.06;
        gWet=1.-smoothstep(1.015,1.16,edge);
        float crack=.35*smoothstep(.05,.0,abs(noise3(vW*5.2+2.)-.5))*(1.-gWet)*smoothstep(1.55,1.12,edge);
        vec3 mud=mix(vec3(.17,.115,.07),vec3(.24,.17,.105),fine);
        vec3 c=mix(dry,mud,gWet*.93)*(1.-crack*.35);
        diffuseColor.rgb=c;
        gH=mid*.05+fine*.022+peb*.004-crack*.012;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.97,.42,gWet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal=bumpNormal(normal,-vViewPosition,gH,mix(.9,.45,gWet)*(1.-smoothstep(18.,60.,length(vViewPosition))));`);
  };
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

const WIND = { value: 0 };
function addWind(mat, strength) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uT = WIND;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
      .replace('#include <project_vertex>', `
        vec4 wp=instanceMatrix*vec4(transformed,1.);
        vec3 root=instanceMatrix[3].xyz; float hh=max(wp.y-root.y,0.);
        float w=${(TAU / LOOP).toFixed(6)}*uT;
        float sway=sin(w*5.+root.x*.6+root.z*.4)*.6+sin(w*13.+root.x*2.3+root.z*1.7)*.4;
        wp.x+=sway*hh*${strength.toFixed(3)}; wp.z+=sway*hh*${(strength * 0.4).toFixed(3)};
        vec4 mvPosition=viewMatrix*wp;
        gl_Position=projectionMatrix*mvPosition;`);
  };
}

function bladeTuft(rnd, blades, height, spread, width, lean) {
  const p = [], n = [], c = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * TAU, r = rnd() * spread, h = height * (0.55 + 0.45 * rnd()), l = lean * (0.3 + rnd()) * h, w = width * (0.7 + rnd() * 0.6);
    const x = Math.cos(a) * r, z = Math.sin(a) * r, sx = -Math.sin(a) * w, sz = Math.cos(a) * w, dx = Math.cos(a) * l, dz = Math.sin(a) * l;
    const P = [[x - sx, 0, z - sz], [x + sx, 0, z + sz], [x + dx * 0.35 - sx * 0.7, h * 0.55, z + dz * 0.35 - sz * 0.7], [x + dx * 0.35 + sx * 0.7, h * 0.55, z + dz * 0.35 + sz * 0.7], [x + dx, h, z + dz]];
    const K = [0.45, 0.45, 0.85, 0.85, 1.12];
    for (const i of [0, 1, 2, 2, 1, 3, 2, 3, 4]) { p.push(...P[i]); n.push(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35); c.push(K[i], K[i], K[i]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

function scatter(geo, mat, places) {
  const m = new THREE.InstancedMesh(geo, mat, places.length), o = new THREE.Object3D();
  places.forEach((p, i) => {
    o.position.set(p.x, p.y, p.z); o.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
    if (p.sx) o.scale.set(p.sx, p.sy, p.sz); else o.scale.setScalar(p.s);
    o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, p.c);
  });
  m.frustumCulled = false;
  return m;
}

// `trail(x, z)` returns the distance to the animals' trodden path
function makeVegetation(trail) {
  const group = new THREE.Group(), rnd = makeRandom(41);
  const grass = [], tall = [], reeds = [];
  for (let i = 0; i < 60000; i++) {
    const r = 3 + 62 * Math.pow(rnd(), 1.7), a = rnd() * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r - 4;
    const rho = pondRho(x, z);
    if (rho < 1.13) continue;
    const dens = 0.5 + 0.5 * noise2(x * 0.3 + 3, z * 0.3) + 0.35 * noise2(x * 1.1, z * 1.1 + 4);
    const path = trail(x, z);
    if (rnd() > dens * 1.15 * (0.12 + 0.88 * sstep(0.5, 1.5, path)) * sstep(1.1, 1.6, rho)) continue;
    const g = rnd(), c = new THREE.Color().setRGB(lerp(0.50, 0.66, g), lerp(0.42, 0.50, rnd()), lerp(0.17, 0.23, g));
    const isTall = path > 1.7 && rho > 1.5 && Math.hypot((x - 0.4) / 4.6, (z + 7.3) / 4.4) > 1 && rnd() < 0.3;
    (isTall ? tall : grass).push({ x, y: groundHeight(x, z) - 0.015, z, ry: rnd() * TAU, s: (0.55 + 0.75 * rnd()) * (1 + r * 0.012), c });
  }
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() * 2 - 1) * 7, z = (rnd() * 2 - 1) * 5.4, rho = pondRho(x, z);
    if (rho < 0.93 || rho > 1.08) continue;
    const clump = noise2(x * 0.6 + 20, z * 0.6 + 14);
    if (clump < 0.12 || rnd() < sstep(5.0, 4.0, Math.abs(x)) * sstep(-0.6, -1.8, z) * 1.01 || rnd() < sstep(-3.4, -1.6, x) * sstep(0.4, 1.4, z) * 1.01) continue;
    reeds.push({ x, y: groundHeight(x, z) - 0.03, z, ry: rnd() * TAU, s: 0.7 + rnd() * 0.6, c: new THREE.Color().setRGB(0.30 + 0.16 * rnd(), 0.38 + 0.1 * rnd(), 0.13) });
  }
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  addWind(gm, 0.1);
  const a = scatter(bladeTuft(rnd, 9, 0.2, 0.09, 0.0045, 0.5), gm, grass);
  const b = scatter(bladeTuft(rnd, 13, 0.62, 0.13, 0.005, 0.42), gm, tall);
  const c = scatter(bladeTuft(rnd, 7, 1.0, 0.07, 0.008, 0.2), gm, reeds);
  for (const m of [a, b, c]) { m.receiveShadow = true; group.add(m); }
  b.castShadow = c.castShadow = true;
  a.layers.set(1); b.layers.set(1); // layer 1 is left out of the water's reflection pass

  const rock = new THREE.IcosahedronGeometry(1, 3), rp = rock.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < rp.count; i++) {
    v.fromBufferAttribute(rp, i);
    v.multiplyScalar(1 + 0.22 * noise2(v.x * 1.7 + v.y * 1.1, v.z * 1.7 - v.y) + 0.07 * noise2(v.x * 5 + v.y * 3, v.z * 5 + v.y * 2));
    rp.setXYZ(i, v.x, v.y, v.z);
  }
  rock.computeVertexNormals();
  const rocks = [];
  for (let i = 0; i < 260; i++) {
    const r = 5 + 45 * rnd() * rnd(), an = rnd() * TAU, x = Math.cos(an) * r, z = Math.sin(an) * r - 3;
    if (trail(x, z) < 1.9 || pondRho(x, z) < 0.95) continue;
    const s = 0.05 + 0.32 * Math.pow(rnd(), 3), k = 0.36 + 0.14 * rnd();
    rocks.push({ x, y: groundHeight(x, z) + s * 0.1, z, ry: rnd() * TAU, rx: rnd() * 0.4, sx: s * (1 + rnd() * 0.5), sy: s * 0.68, sz: s, c: new THREE.Color().setRGB(k * 1.08, k * 0.94, k * 0.78) });
  }
  const rm = scatter(rock, new THREE.MeshStandardMaterial({ roughness: 0.92 }), rocks);
  rm.castShadow = rm.receiveShadow = true;
  group.add(rm);
  group.userData.rock = rock;
  group.add(makeAcacias(rnd));
  return group;
}

function makeAcacias(rnd) {
  const group = new THREE.Group(), segs = [], leaves = [];
  const trees = [[-13, -22, 1.05], [11, -27, 1.15], [-27, -39, 1.2], [25, -20, 0.95], [2, -48, 1.25], [-24, 3, 1], [23, 13, 1.05], [-9, 25, 1.1], [40, -46, 1.3], [-46, -18, 1.2], [15, 35, 1.2], [-40, -62, 1.3], [16, -66, 1.3]];
  const branch = (p, d, len, r, depth, s) => {
    const q = p.clone().addScaledVector(d, len);
    segs.push([p, q, r, r * 0.68]);
    if (depth === 0) {
      for (let i = 0; i < 70; i++) {
        const a = rnd() * TAU, rr = Math.sqrt(rnd()) * 0.95 * s;
        const x = q.x + Math.cos(a) * rr, z = q.z + Math.sin(a) * rr, y = q.y + (rnd() * 0.42 - 0.08 - 0.16 * rr * rr) * s;
        const k = 0.6 + 0.65 * rnd();
        leaves.push({ x, y, z, rx: rnd() * 3, ry: rnd() * 6, rz: rnd() * 3, s: s * (0.7 + 0.8 * rnd()), c: new THREE.Color().setRGB(0.2 * k, 0.26 * k, 0.085 * k) });
      }
      return;
    }
    const n = depth === 3 ? 4 : 3, off = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const a = off + i / n * TAU + rnd() * 0.6, out = depth === 3 ? 0.75 : 1.15, up = depth === 1 ? 0.28 : 0.75;
      branch(q, new THREE.Vector3(Math.cos(a) * out + d.x * 0.6, up, Math.sin(a) * out + d.z * 0.6).normalize(), len * (0.52 + 0.16 * rnd()), r * 0.58, depth - 1, s);
    }
  };
  for (const [x, z, s] of trees) branch(new THREE.Vector3(x, groundHeight(x, z) - 0.2, z), new THREE.Vector3(rnd() * 0.24 - 0.12, 1, rnd() * 0.24 - 0.12).normalize(), 2.7 * s, 0.19 * s, 3, s);
  const bark = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 1, 1, 7, 1), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }), segs.length);
  const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  segs.forEach(([p, q, r], i) => {
    const d = q.clone().sub(p), l = d.length();
    o.position.copy(p).add(q).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.normalize()); o.scale.set(r, l * 1.05, r);
    o.updateMatrix(); bark.setMatrixAt(i, o.matrix);
  });
  bark.frustumCulled = false; bark.castShadow = true;
  const lp = [], ln = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU, b = rnd() * 2 - 1, cx = Math.cos(a) * 0.12, cz = Math.sin(a) * 0.12, cy = b * 0.07, w = 0.045;
    const t = rnd() * TAU;
    lp.push(cx, cy, cz, cx + Math.cos(t) * 0.13, cy + 0.03, cz + Math.sin(t) * 0.13, cx + Math.cos(t + 0.8) * w * 2, cy + 0.02, cz + Math.sin(t + 0.8) * w * 2);
    for (let j = 0; j < 3; j++) ln.push(0, 1, 0);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3));
  const lm = scatter(lg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), leaves);
  lm.castShadow = true;
  group.add(bark, lm);
  return group;
}

const MAX_RIPPLES = 28;
function makeWater() {
  const g = new THREE.PlaneGeometry(13.2, 9.6, 150, 110), p = g.attributes.position, depth = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) depth[i] = -groundHeight(p.getX(i), -p.getY(i));
  g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  const rip = [];
  for (let i = 0; i < MAX_RIPPLES; i++) rip.push(new THREE.Vector4());
  const shader = {
    name: 'Water',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uT: { value: 0 }, uCount: { value: 0 }, uRip: { value: rip }, sun: { value: SUN_DIR } },
    vertexShader: `uniform mat4 textureMatrix; attribute float aDepth; varying float vDepth; varying vec4 vUv4; varying vec3 vW;
      void main(){ vDepth=aDepth; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vUv4=textureMatrix*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT; uniform int uCount; uniform vec4 uRip[${MAX_RIPPLES}]; uniform vec3 sun; uniform vec3 color;
      varying float vDepth; varying vec4 vUv4; varying vec3 vW; ${GLSL_NOISE}
      void main(){
        if(vDepth<-.004) discard;
        vec2 p=vW.xz, g=vec2(0.); float w=${(TAU / LOOP).toFixed(6)}*uT;
        g+=vec2(.9,.3)*cos(dot(p,vec2(5.1,1.8))+w*9.)*.0045;
        g+=vec2(-.4,.9)*cos(dot(p,vec2(-3.4,7.3))+w*13.)*.0045;
        g+=vec2(.6,-.8)*cos(dot(p,vec2(8.7,-11.2))-w*17.)*.0035;
        g+=(vec2(noise3(vec3(p*2.2,1.)),noise3(vec3(p*2.2,7.)))-.5)*.008;
        float crest=0.;
        for(int i=0;i<${MAX_RIPPLES};i++){
          if(i>=uCount) break;
          vec2 d=p-uRip[i].xy; float r=length(d)+1e-4, a=uRip[i].z, x=r-.48*a, wd=.09+.055*a;
          float env=uRip[i].w*exp(-a*.85)*exp(-x*x/(wd*wd))/(1.+.9*r)*smoothstep(0.,.05,a)*(1.-smoothstep(3.4,4.4,a));
          float k=44./(1.+.35*a);
          g+=d/r*cos(k*x)*env; crest+=env*max(0.,sin(k*x));
        }
        vec3 n=normalize(vec3(-g.x,1.,-g.y)), v=normalize(cameraPosition-vW);
        float f=.02+.98*pow(1.-max(dot(n,v),0.),5.);
        vec4 q=vUv4; q.xy+=n.xz*q.w*.22;
        vec3 refl=texture2DProj(tDiffuse,q).rgb;
        float murk=1.-exp(-max(vDepth,0.)*5.5);
        vec3 body=mix(vec3(.17,.13,.075),vec3(.075,.085,.06),murk);
        float spec=pow(max(dot(reflect(-v,n),sun),0.),420.)*3.;
        float a=clamp(max(murk*.94,f)+crest*.25,0.,1.)*smoothstep(-.004,.012,vDepth);
        vec3 c=mix(body*.75,refl*.93,clamp(f*1.25+.05,0.,1.))+vec3(1.,.85,.6)*spec+crest*vec3(.35,.32,.27);
        gl_FragColor=vec4(c/max(a,.35)*max(a,.35),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };
  const water = new THREE.Reflector(g, { textureWidth: 1024, textureHeight: 1024, clipBias: 0.002, shader, multisample: 4 });
  water.rotation.x = -Math.PI / 2;
  water.material.transparent = true;
  water.renderOrder = 2;
  // events: [time, x, z, strength]; the ripple state is a pure function of loop time
  water.userData.update = (t, events) => {
    const u = water.material.uniforms;
    u.uT.value = t;
    const live = [];
    for (const e of events) { const a = ((t - e[0]) % LOOP + LOOP) % LOOP; if (a < 4.4) live.push([e, a, e[3] * Math.exp(-a)]); }
    live.sort((a, b) => b[2] - a[2]);
    const n = Math.min(live.length, MAX_RIPPLES);
    for (let i = 0; i < n; i++) u.uRip.value[i].set(live[i][0][1], live[i][0][2], live[i][1], live[i][0][3]);
    u.uCount.value = n;
  };
  return water;
}
