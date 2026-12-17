/* =====================================================================
   Giraffes at a waterhole -- everything (geometry, textures, animation)
   is generated procedurally in this file.  No external assets.
   Runs directly from file:// with a classic <script> tag.
   ===================================================================== */
(function () {
'use strict';

/* ------------------------------ small math ------------------------------ */
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return a + d * t;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2i(ix, iy, seed) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, seed), b = hash2i(ix + 1, iy, seed);
  const c = hash2i(ix, iy + 1, seed), d = hash2i(ix + 1, iy + 1, seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
function fbm(x, y, seed, oct) {
  let v = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { v += amp * vnoise(x * f, y * f, seed + i * 137); norm += amp; f *= 2.03; amp *= 0.5; }
  return v / norm;
}
function profileFn(pts) {
  return function (t) {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) {
        const a = pts[i - 1], b = pts[i];
        const u = (t - a[0]) / (b[0] - a[0]);
        return lerp(a[1], b[1], u * u * (3 - 2 * u));
      }
    }
    return pts[pts.length - 1][1];
  };
}

/* ------------------------------- terrain -------------------------------- */
const WATER_Y = 0.02;          // water surface height
const CRATER_R = 2.85;         // radius of the waterhole depression
const TERR = 66;               // ground extent (m)

function groundHeight(x, z) {
  const r = Math.sqrt(x * x + z * z);
  let h = 0.42;
  h += 0.60 * (fbm(x * 0.052, z * 0.052, 17, 3) - 0.5);
  h += 0.11 * (vnoise(x * 0.29, z * 0.29, 5) - 0.5);
  h += 0.035 * (vnoise(x * 1.15, z * 1.15, 9) - 0.5);
  const c = 1 - smoothstep(0.85, CRATER_R, r);
  h -= c * 0.62;
  return h;
}

/* ------------------------------ textures -------------------------------- */
let MAX_ANISO = 4;
function finishTex(cv, repeat) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = MAX_ANISO;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}

/* giraffe coat: cream ground colour + irregular polygonal patches */
function makeCoatTexture(o) {
  const S = o.size || 640;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(o.seed);
  ctx.fillStyle = o.base; ctx.fillRect(0, 0, S, S);
  // soft mottling (layered solid blobs; avoids canvas gradient colour issues)
  for (let i = 0; i < 190; i++) {
    const x = rnd() * S, y = rnd() * S, r = S * (0.05 + rnd() * 0.16);
    const c = rnd() < 0.5 ? o.baseLight : o.baseDark;
    ctx.fillStyle = c;
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = 0.055 * k;
      ctx.beginPath(); ctx.arc(x, y, r * (k / 3), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // irregular patches (drawn 4x so they wrap across the texture edges)
  const grid = Math.ceil(Math.sqrt(o.patchCount));
  const cell = S / grid;
  for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) {
    const cx = (gx + 0.5 + (rnd() - 0.5) * 0.8) * cell;
    const cy = (gy + 0.5 + (rnd() - 0.5) * 0.8) * cell;
    const rad = cell * (0.30 + rnd() * 0.24);
    const k = 8 + Math.floor(rnd() * 5);
    const pts = [];
    for (let i = 0; i < k; i++) {
      const a = (i / k) * TAU;
      const rr = rad * (0.68 + 0.5 * vnoise(Math.cos(a) * 1.7 + gx * 3.1, Math.sin(a) * 1.7 + gy * 2.7, o.seed));
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * (0.82 + rnd() * 0.36)]);
    }
    const hue = rnd();
    let fill = o.patch;
    if (hue < 0.34) fill = o.patchLight; else if (hue > 0.72) fill = o.patchDark;
    for (const off of [[0, 0], [S, 0], [0, S], [S, S], [-S, 0], [0, -S], [-S, -S], [S, -S], [-S, S]]) {
      ctx.beginPath();
      for (let i = 0; i <= pts.length; i++) {
        const p0 = pts[i % pts.length], p1 = pts[(i + 1) % pts.length];
        const mx = (p0[0] + p1[0]) / 2 + off[0], my = (p0[1] + p1[1]) / 2 + off[1];
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.quadraticCurveTo(p0[0] + off[0], p0[1] + off[1], mx, my);
      }
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = o.patchEdge; ctx.lineWidth = S * 0.0035; ctx.stroke();
    }
  }
  // fine hair speckle
  for (let i = 0; i < S * 2.2; i++) {
    const x = rnd() * S, y = rnd() * S;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(60,35,15,0.06)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  return finishTex(cv);
}

/* dusty savanna ground with a wet ring around the waterhole */
function makeGroundTexture() {
  const S = 768;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const cSand = [176, 154, 108], cGrass = [150, 148, 88], cDark = [116, 96, 62],
    cMud = [104, 84, 55], cWet = [82, 66, 45], cLight = [206, 187, 142];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const wx = u * TERR - TERR / 2, wz = v * TERR - TERR / 2;
      const n1 = fbm(wx * 0.32, wz * 0.32, 3, 3);
      const n2 = vnoise(wx * 2.6, wz * 2.6, 21);
      const n3 = fbm(wx * 0.11 + 4.2, wz * 0.11 - 1.7, 8, 2);
      const grassAmt = smoothstep(0.52, 0.72, n3) * 0.55;
      let r = lerp(cSand[0], cGrass[0], grassAmt), g = lerp(cSand[1], cGrass[1], grassAmt), b = lerp(cSand[2], cGrass[2], grassAmt);
      const shade = (n1 - 0.5) * 150 + (n2 - 0.5) * 42;
      r += shade; g += shade * 0.95; b += shade * 0.82;
      const lightAmt = smoothstep(0.62, 0.85, n1) * 0.35;
      r = lerp(r, cLight[0], lightAmt); g = lerp(g, cLight[1], lightAmt); b = lerp(b, cLight[2], lightAmt);
      const darkAmt = smoothstep(0.42, 0.18, n1) * 0.45;
      r = lerp(r, cDark[0], darkAmt); g = lerp(g, cDark[1], darkAmt); b = lerp(b, cDark[2], darkAmt);
      // mud / wet soil near the waterhole
      const dist = Math.sqrt(wx * wx + wz * wz);
      const mud = smoothstep(4.6, 2.2, dist);
      r = lerp(r, cMud[0], mud * 0.8); g = lerp(g, cMud[1], mud * 0.8); b = lerp(b, cMud[2], mud * 0.8);
      const wet = smoothstep(3.1, 1.75, dist);
      r = lerp(r, cWet[0], wet * 0.9); g = lerp(g, cWet[1], wet * 0.9); b = lerp(b, cWet[2], wet * 0.9);
      const i = (y * S + x) * 4;
      d[i] = clamp(r, 0, 255); d[i + 1] = clamp(g, 0, 255); d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // scattered pebbles
  const rnd = mulberry32(91);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 3.2;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(120,102,72,0.5)' : 'rgba(196,180,146,0.45)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, rnd() * TAU, 0, TAU); ctx.fill();
  }
  return finishTex(cv);
}

/* --------------------------------- sky ---------------------------------- */
function buildSky(scene) {
  const geo = new THREE.SphereGeometry(220, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x4d84c4) },
      uHorizon: { value: new THREE.Color(0xcfd9d6) },
      uGround: { value: new THREE.Color(0x9c8b69) },
      uSunDir: { value: new THREE.Vector3(0.52, 0.62, 0.46).normalize() }
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon, uGround, uSunDir;
      void main(){
        float h = vDir.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(0.02, 0.55, h));
        col = mix(col, uGround, smoothstep(0.0, -0.14, h));
        float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += vec3(1.0,0.86,0.62) * pow(s, 26.0) * 0.42;
        col += vec3(1.0,0.80,0.55) * pow(s, 4.0) * 0.11;
        gl_FragColor = vec4(col, 1.0);
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);
  return sky;
}

/* --------------------------------- water -------------------------------- */
function makeDiskGeometry(radius, rings, sectors) {
  const pos = [0, 0, 0], nor = [0, 1, 0], uv = [0.5, 0.5], idx = [];
  for (let i = 1; i <= rings; i++) {
    const r = radius * i / rings;
    for (let j = 0; j < sectors; j++) {
      const a = j / sectors * TAU;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, 0, z); nor.push(0, 1, 0);
      uv.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
    }
  }
  for (let j = 0; j < sectors; j++) {
    const a = 1 + j, b = 1 + ((j + 1) % sectors);
    idx.push(0, b, a);
  }
  for (let i = 1; i < rings; i++) {
    const s0 = 1 + (i - 1) * sectors, s1 = 1 + i * sectors;
    for (let j = 0; j < sectors; j++) {
      const j2 = (j + 1) % sectors;
      idx.push(s0 + j, s0 + j2, s1 + j);
      idx.push(s0 + j2, s1 + j2, s1 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const MAX_RIPPLES = 16;
function buildWater() {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.52, 0.62, 0.46).normalize() },
    uDeep: { value: new THREE.Color(0x2b4b52) },
    uShallow: { value: new THREE.Color(0x5c7f74) },
    uSky: { value: new THREE.Color(0xa8c4dd) },
    uSunColor: { value: new THREE.Color(0xfff0d2) },
    uFogColor: { value: new THREE.Color(0xc9d3d1) },
    uFogNear: { value: 26 }, uFogFar: { value: 130 },
    uRipples: { value: [] }
  };
  for (let i = 0; i < MAX_RIPPLES; i++) uniforms.uRipples.value.push(new THREE.Vector4(0, 0, -100, 0));
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      uniform float uTime;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      varying vec3 vWorldPos;
      varying vec3 vNrm;
      varying float vH;
      float waveH(vec2 p){
        float h = 0.0;
        h += 0.0125 * sin(p.x * 1.571 + uTime * 0.942);
        h += 0.0105 * sin(p.y * 2.199 - uTime * 0.628);
        h += 0.0075 * sin((p.x + p.y * 0.7) * 2.827 + uTime * 1.257);
        h += 0.0055 * sin((p.x * 0.6 - p.y) * 3.77 - uTime * 1.571);
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 r = uRipples[i];
          if (r.w > 0.001) {
            float dt = uTime - r.z;
            if (dt > 0.0 && dt < 7.0) {
              float d = distance(p, r.xy);
              float ring = d - dt * 1.05;
              float env = exp(-ring * ring * 4.2) * exp(-dt * 0.5) * exp(-d * 0.12) * r.w;
              h += env * sin(d * 14.0 - dt * 9.5);
            }
          }
        }
        return h;
      }
      void main(){
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        float e = 0.055;
        float h = waveH(wp.xz);
        float hx = waveH(wp.xz + vec2(e, 0.0));
        float hz = waveH(wp.xz + vec2(0.0, e));
        vNrm = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
        vWorldPos = wp + vec3(0.0, h, 0.0);
        vH = h;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vWorldPos;
      varying vec3 vNrm;
      varying float vH;
      uniform vec3 uSunDir, uDeep, uShallow, uSky, uSunColor, uFogColor;
      uniform float uFogNear, uFogFar;
      void main(){
        vec3 N = normalize(vNrm);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
        vec3 col = mix(uDeep, uShallow, clamp(vH * 26.0 + 0.5, 0.0, 1.0));
        col = mix(col, uSky, fres * 0.62 + 0.14);
        vec3 H = normalize(uSunDir + V);
        float ndh = max(dot(N, H), 0.0);
        col += uSunColor * pow(ndh, 280.0) * 1.75;
        col += uSunColor * pow(ndh, 26.0) * 0.10;
        float dist = length(cameraPosition - vWorldPos);
        col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
        gl_FragColor = vec4(col, 0.935);
        gl_FragColor = linearToOutputTexel(gl_FragColor);
      }`
  });
  const mesh = new THREE.Mesh(makeDiskGeometry(3.05, 52, 104), mat);
  mesh.position.y = WATER_Y;
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

/* ------------------------------ giraffe rig ------------------------------ */
/* Torso / neck are built by re-mapping a sphere: the sphere's z axis becomes
   the spine direction, x/y the cross section (elliptical, variable radius). */
function makeTorsoGeometry(spec) {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (v.z + 1) * 0.5;
    pos.setXYZ(i, v.x * spec.torsoW(t), v.y * spec.torsoH(t) + spec.torsoCY(t), v.z * spec.bodyHalfLen);
    uv.setXY(i, (Math.atan2(v.y, v.x) / TAU + 1.25) % 1, t);
  }
  g.computeVertexNormals();
  return g;
}
function makeNeckGeometry(spec) {
  const g = new THREE.SphereGeometry(1, 26, 30);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (v.z + 1) * 0.5;
    const r = spec.neckR(t);
    pos.setXYZ(i, v.x * r * spec.neckW, v.y * r * spec.neckH + spec.neckCY(t), t * spec.neckLen + spec.neckBow * Math.sin(t * Math.PI));
    uv.setXY(i, (Math.atan2(v.y, v.x) / TAU + 1.25) % 1, t);
  }
  g.computeVertexNormals();
  return g;
}
function makeManeGeometry(spec) {
  const N = 30, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = 0.015 + (i / N) * 0.955;
    const r = spec.neckR(t);
    const y = spec.neckCY(t) + r * spec.neckH * 0.86;
    const z = t * spec.neckLen + spec.neckBow * Math.sin(t * Math.PI);
    const crest = y + spec.maneH * (0.62 + 0.38 * Math.abs(Math.sin(i * 2.31 + 0.7)));
    pos.push(0, y, z);
    pos.push(0, crest, z + 0.012 * Math.sin(i * 1.7));
  }
  for (let i = 0; i < N; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    idx.push(a, b, c, b, d, c);
    idx.push(a, c, b, b, c, d);  // double sided strip
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildHead(spec, mats) {
  const G = new THREE.Group();
  const H = spec.head;
  const part = (geo, mat, sx, sy, sz, x, y, z, rx, ry, rz) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    if (rz) m.rotation.z = rz;
    m.castShadow = true;
    G.add(m);
    return m;
  };
  const sphere = new THREE.SphereGeometry(1, 20, 16);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  // cranium + cheeks
  part(sphere, mats.coatHead, H.skull[0], H.skull[1], H.skull[2], 0, H.skullY, H.skullZ);
  part(sphere, mats.coatHead, H.skull[0] * 0.86, H.skull[1] * 0.86, H.skull[2] * 1.12, 0, H.skullY + 0.012, H.skullZ + H.skull[2] * 0.75);
  // muzzle (tapered, slightly bent down towards the tip)
  const mg = new THREE.CylinderGeometry(1, 1, 1, 16, 3);
  const mp = mg.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const y = mp.getY(i);            // -0.5 .. 0.5 (tip at +)
    const t = y + 0.5;
    const r = lerp(H.muzzleR0, H.muzzleR1, t);
    mp.setXYZ(i, mp.getX(i) * r, y * H.muzzleLen + H.muzzleLen * 0.5, mp.getZ(i) * r * 0.92);
  }
  mg.computeVertexNormals();
  const muzzle = new THREE.Mesh(mg, mats.coatHead);
  muzzle.rotation.x = Math.PI / 2 + H.muzzleDip;
  muzzle.position.set(0, H.muzzleY, H.muzzleZ);
  muzzle.castShadow = true;
  G.add(muzzle);
  // lower jaw
  part(sphere, mats.coatHead, H.jaw[0], H.jaw[1], H.jaw[2], 0, H.jawY, H.jawZ, -0.16);
  // mouth line (dark)
  part(sphere, mats.dark, H.muzzleR0 * 0.95, H.muzzleR0 * 0.16, H.muzzleLen * 0.42, 0, H.jawY + H.jaw[1] * 0.62, H.jawZ + H.jaw[2] * 0.72);
  // eyes + brow ridges
  for (const s of [-1, 1]) {
    part(sphere, mats.dark, H.eyeR, H.eyeR, H.eyeR, s * H.eyePos[0], H.eyePos[1], H.eyePos[2]);
    part(sphere, mats.coatHead, H.eyeR * 1.9, H.eyeR * 1.15, H.eyeR * 1.75, s * H.eyePos[0] * 0.94, H.eyePos[1] + H.eyeR * 1.05, H.eyePos[2] - H.eyeR * 0.35);
    // nostrils
    part(sphere, mats.dark, H.nostril[0], H.nostril[1], H.nostril[2], s * H.nostril[3], H.nostril[4], H.nostril[5], 0, 0, -0.5 * s);
    // ossicones
    const o = new THREE.Mesh(cyl, mats.coatHead);
    o.scale.set(H.ossiR, H.ossiH, H.ossiR);
    o.position.set(s * H.ossiPos[0], H.ossiPos[1], H.ossiPos[2]);
    o.rotation.z = -s * H.ossiTilt;
    o.rotation.x = H.ossiFwd;
    o.castShadow = true; G.add(o);
    const knob = new THREE.Mesh(sphere, mats.coatFlat);
    knob.scale.setScalar(H.ossiR * 1.32);
    knob.position.set(s * (H.ossiPos[0] + Math.sin(H.ossiTilt) * H.ossiH * 0.5),
      H.ossiPos[1] + Math.cos(H.ossiTilt) * H.ossiH * 0.5, H.ossiPos[2] + H.ossiH * 0.5 * H.ossiFwd);
    knob.castShadow = true; G.add(knob);
    // ears
    const ear = new THREE.Mesh(sphere, mats.coatHead);
    ear.scale.set(H.ear[0], H.ear[1], H.ear[2]);
    ear.position.set(s * H.earPos[0], H.earPos[1], H.earPos[2]);
    ear.rotation.z = -s * H.earTilt;
    ear.rotation.y = s * 0.55;
    ear.castShadow = true; G.add(ear);
    const earIn = new THREE.Mesh(sphere, mats.earIn);
    earIn.scale.set(H.ear[0] * 0.62, H.ear[1] * 0.72, H.ear[2] * 1.02);
    earIn.position.set(s * (H.earPos[0] + H.ear[0] * 0.28), H.earPos[1] + H.ear[1] * 0.1, H.earPos[2] + H.ear[2] * 0.2);
    earIn.rotation.copy(ear.rotation);
    G.add(earIn);
  }
  return G;
}

function buildGiraffe(spec, mats) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // ---- torso ----
  const torso = new THREE.Mesh(makeTorsoGeometry(spec), mats.coatBody);
  torso.castShadow = true; torso.receiveShadow = true;
  body.add(torso);

  // ---- neck ----
  const neckRoot = new THREE.Group();
  neckRoot.position.set(spec.neckBase[0], spec.neckBase[1], spec.neckBase[2]);
  body.add(neckRoot);
  const neck = new THREE.Mesh(makeNeckGeometry(spec), mats.coatNeck);
  neck.castShadow = true; neck.receiveShadow = true;
  neckRoot.add(neck);
  const mane = new THREE.Mesh(makeManeGeometry(spec), mats.mane);
  mane.castShadow = true;
  neckRoot.add(mane);

  // ---- head ----
  const headGroup = new THREE.Group();
  headGroup.position.set(0, spec.neckCY(1), spec.neckLen);
  neckRoot.add(headGroup);
  const head = buildHead(spec, mats);
  headGroup.add(head);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(spec.head.muzzlePoint[0], spec.head.muzzlePoint[1], spec.head.muzzlePoint[2]);
  headGroup.add(muzzle);

  // ---- tail ----
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, spec.torsoCY(0.02) + spec.torsoH(0.02) * 0.15, -spec.bodyHalfLen * 0.92);
  body.add(tailRoot);
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(spec.tailR, spec.tailR * 0.72, spec.tailLen1, 8), mats.coatNeck);
  t1.position.y = -spec.tailLen1 * 0.5; t1.castShadow = true; tailRoot.add(t1);
  const tailMid = new THREE.Group();
  tailMid.position.y = -spec.tailLen1;
  tailRoot.add(tailMid);
  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(spec.tailR * 0.72, spec.tailR * 0.55, spec.tailLen2, 8), mats.coatNeck);
  t2.position.y = -spec.tailLen2 * 0.5; t2.castShadow = true; tailMid.add(t2);
  const tuft = new THREE.Mesh(new THREE.CylinderGeometry(spec.tailR * 1.5, spec.tailR * 0.28, spec.tailTuft, 8), mats.mane);
  tuft.position.y = -spec.tailLen2 - spec.tailTuft * 0.42; tuft.castShadow = true; tailMid.add(tuft);

  // ---- legs ----
  const legs = [];
  for (const L of spec.legs) {
    const lroot = new THREE.Group();
    lroot.position.set(L.x, spec.hipLocalY, L.z);
    body.add(lroot);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(spec.legR1, spec.legR2, spec.legUpper, 12), mats.coatLeg);
    upper.position.y = -spec.legUpper * 0.5;
    upper.castShadow = true; upper.receiveShadow = true;
    lroot.add(upper);
    const knee = new THREE.Group();
    knee.position.y = -spec.legUpper;
    lroot.add(knee);
    const kball = new THREE.Mesh(new THREE.SphereGeometry(spec.legR1 * 0.62, 12, 10), mats.coatFlat);
    kball.scale.set(1, 0.85, 1.12);
    kball.castShadow = true;
    knee.add(kball);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(spec.legR3, spec.legR4, spec.legLower, 10), mats.legLight);
    lower.position.y = -spec.legLower * 0.5;
    lower.castShadow = true; lower.receiveShadow = true;
    knee.add(lower);
    const fet = new THREE.Mesh(new THREE.SphereGeometry(spec.legR4 * 1.0, 10, 8), mats.coatFlat);
    fet.position.y = -spec.legLower;
    fet.scale.set(1, 0.8, 1.05);
    fet.castShadow = true;
    knee.add(fet);
    // hoof lives in world space so it always sits flat on the ground
    const hoofGroup = new THREE.Group();
    root.add(hoofGroup);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(spec.hoofR * 1.02, spec.hoofR * 1.18, spec.hoofH, 12), mats.hoof);
    hoof.position.y = -spec.hoofH * 0.5;
    hoof.scale.z = 1.16;
    hoof.castShadow = true; hoof.receiveShadow = true;
    hoofGroup.add(hoof);
    legs.push({
      root: lroot, knee, hoofGroup, home: new THREE.Vector3(L.x, spec.hipLocalY, L.z),
      front: L.front, side: L.side
    });
  }

  return { root, body, neckRoot, headGroup, muzzle, tailRoot, tailMid, legs, spec };
}

/* --------------------------- proportions -------------------------------- */
/* adult female giraffe and her calf: separate dimension sets (a calf is NOT a
   scaled copy: shorter neck, bigger head relative to body, longer legs
   relative to body, small ossicones, fuzzy mane). */
const MOTHER_SPEC = {
  bodyHalfLen: 1.38,
  torsoW: profileFn([[0, 0.27], [0.12, 0.42], [0.35, 0.48], [0.62, 0.50], [0.85, 0.47], [1, 0.34]]),
  torsoH: profileFn([[0, 0.33], [0.15, 0.48], [0.42, 0.55], [0.70, 0.61], [0.88, 0.57], [1, 0.35]]),
  torsoCY: profileFn([[0, -0.05], [0.30, -0.01], [0.62, 0.06], [0.85, 0.13], [1, 0.16]]),
  ride: 2.55,
  hipLocalY: -0.34,
  neckBase: [0, 0.52, 1.00],
  neckLen: 2.45,
  neckR: profileFn([[0, 0.30], [0.25, 0.245], [0.60, 0.195], [1, 0.148]]),
  neckW: 0.86, neckH: 1.0,
  neckCY: profileFn([[0, 0.02], [0.5, -0.02], [1, -0.05]]),
  neckBow: 0.055,
  maneH: 0.055,
  headLen: 0.95,
  head: {
    skull: [0.205, 0.215, 0.255], skullY: 0.055, skullZ: 0.185,
    muzzleR0: 0.152, muzzleR1: 0.112, muzzleLen: 0.56, muzzleY: 0.02, muzzleZ: 0.345, muzzleDip: 0.16,
    jaw: [0.132, 0.122, 0.25], jawY: -0.105, jawZ: 0.415,
    eyeR: 0.052, eyePos: [0.163, 0.132, 0.255],
    nostril: [0.030, 0.020, 0.052, 0.060, 0.036, 0.755],
    ossiR: 0.033, ossiH: 0.155, ossiPos: [0.086, 0.262, 0.152], ossiTilt: 0.16, ossiFwd: 0.05,
    ear: [0.062, 0.125, 0.042], earPos: [0.222, 0.192, 0.042], earTilt: 1.18,
    muzzlePoint: [0, -0.055, 0.90]
  },
  legUpper: 1.04, legLower: 1.08,
  legR1: 0.205, legR2: 0.132, legR3: 0.092, legR4: 0.075,
  hoofR: 0.105, hoofH: 0.17,
  legs: [
    { x: 0.34, z: 0.92, front: true, side: 1, muscle: 0.30 },
    { x: -0.34, z: 0.92, front: true, side: -1, muscle: 0.30 },
    { x: 0.40, z: -0.94, front: false, side: 1, muscle: 0.34 },
    { x: -0.40, z: -0.94, front: false, side: -1, muscle: 0.34 }
  ],
  stride: 1.75, duty: 0.66, stepH: 0.23,
  tailR: 0.052, tailLen1: 0.52, tailLen2: 0.46, tailTuft: 0.30,
  uprightNeck: 0.30, uprightHead: 0.12,
  drinkDrop: 0.34, splay: 1.18, hipSlideDrink: 0.30,
  reachFwd: 1.15
};
const CALF_SPEC = {
  bodyHalfLen: 0.74,
  torsoW: profileFn([[0, 0.155], [0.12, 0.235], [0.35, 0.27], [0.62, 0.285], [0.85, 0.27], [1, 0.185]]),
  torsoH: profileFn([[0, 0.20], [0.15, 0.29], [0.42, 0.33], [0.70, 0.36], [0.88, 0.33], [1, 0.21]]),
  torsoCY: profileFn([[0, -0.02], [0.30, 0.0], [0.62, 0.035], [0.85, 0.07], [1, 0.085]]),
  ride: 1.40,
  hipLocalY: -0.18,
  neckBase: [0, 0.29, 0.52],
  neckLen: 0.72,
  neckR: profileFn([[0, 0.155], [0.25, 0.132], [0.60, 0.108], [1, 0.082]]),
  neckW: 0.90, neckH: 1.02,
  neckCY: profileFn([[0, 0.01], [0.5, -0.01], [1, -0.02]]),
  neckBow: 0.018,
  maneH: 0.040,
  headLen: 0.56,
  head: {
    skull: [0.128, 0.138, 0.150], skullY: 0.035, skullZ: 0.105,
    muzzleR0: 0.088, muzzleR1: 0.066, muzzleLen: 0.30, muzzleY: 0.012, muzzleZ: 0.195, muzzleDip: 0.12,
    jaw: [0.082, 0.072, 0.15], jawY: -0.062, jawZ: 0.25,
    eyeR: 0.036, eyePos: [0.104, 0.082, 0.16],
    nostril: [0.019, 0.013, 0.032, 0.036, 0.022, 0.435],
    ossiR: 0.021, ossiH: 0.072, ossiPos: [0.055, 0.165, 0.09], ossiTilt: 0.32, ossiFwd: 0.30,
    ear: [0.062, 0.128, 0.038], earPos: [0.158, 0.138, 0.030], earTilt: 1.22,
    muzzlePoint: [0, -0.035, 0.52]
  },
  legUpper: 0.61, legLower: 0.63,
  legR1: 0.118, legR2: 0.079, legR3: 0.052, legR4: 0.041,
  hoofR: 0.062, hoofH: 0.105,
  legs: [
    { x: 0.19, z: 0.50, front: true, side: 1, muscle: 0.165 },
    { x: -0.19, z: 0.50, front: true, side: -1, muscle: 0.165 },
    { x: 0.22, z: -0.52, front: false, side: 1, muscle: 0.185 },
    { x: -0.22, z: -0.52, front: false, side: -1, muscle: 0.185 }
  ],
  stride: 1.05, duty: 0.62, stepH: 0.155,
  tailR: 0.030, tailLen1: 0.30, tailLen2: 0.24, tailTuft: 0.17,
  uprightNeck: 0.42, uprightHead: 0.06,
  drinkDrop: 0.16, splay: 0.55, hipSlideDrink: 0.16,
  reachFwd: 0.55
};

/* ------------------------------- paths ---------------------------------- */
function makeCurve(pts) {
  const v = pts.map(p => new THREE.Vector3(p[0], 0, p[1]));
  return new THREE.CatmullRomCurve3(v, true, 'catmullrom', 0.5);
}
const MOTHER_PATH = makeCurve([
  [11.8, 3.4], [8.8, 2.9], [5.6, 2.0], [3.5, 0.6], [4.3, -1.9],
  [7.0, -4.2], [10.2, -4.6], [12.4, -2.2], [12.8, 1.0]
]);
const CALF_PATH = makeCurve([
  [11.9, 0.9], [9.0, 0.5], [6.1, -0.3], [4.9, -2.2], [6.0, -4.3],
  [8.3, -6.4], [11.1, -6.3], [13.1, -3.8], [13.4, -0.6]
]);
const M_LEN = MOTHER_PATH.getLength();
const C_LEN = CALF_PATH.getLength();
/* arc length of the drinking stop = point closest to the 4th control point */
function measureStop(curve, target) {
  let best = 0, bestD = 1e9;
  for (let i = 0; i <= 2000; i++) {
    const u = i / 2000;
    const p = curve.getPointAt(u);
    const d = p.distanceToSquared(target);
    if (d < bestD) { bestD = d; best = u; }
  }
  return best * curve.getLength();
}
const M_STOP = measureStop(MOTHER_PATH, new THREE.Vector3(3.5, 0, 0.6));
const C_STOP = measureStop(CALF_PATH, new THREE.Vector3(4.9, 0, -2.2));

function buildTimeline(sStop, L) {
  return [
    { t: 0.0, s: 0, tan: 1.55 },
    { t: 2.6, s: sStop * 0.447 },
    { t: 4.6, s: sStop * 0.737 },
    { t: 5.6, s: sStop * 0.872 },
    { t: 6.6, s: sStop, tan: 0 },
    { t: 11.8, s: sStop, tan: 0 },
    { t: 13.4, s: sStop + (L - sStop) * 0.157 },
    { t: 15.2, s: sStop + (L - sStop) * 0.382 },
    { t: 17.0, s: sStop + (L - sStop) * 0.607 },
    { t: 18.6, s: sStop + (L - sStop) * 0.816 },
    { t: 20.0, s: L, tan: 1.55 }
  ];
}
/* monotone cubic hermite through (t,s) keys -> {s, v} */
function makeTimeline(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1].s - keys[i].s) / (keys[i + 1].t - keys[i].t));
  m.push(keys[0].tan !== undefined ? keys[0].tan : d[0]);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m.push(0);
    else {
      const h0 = keys[i].t - keys[i - 1].t, h1 = keys[i + 1].t - keys[i].t;
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      m.push((w0 + w1) / (w0 / d[i - 1] + w1 / d[i]));
    }
  }
  m.push(keys[n - 1].tan !== undefined ? keys[n - 1].tan : d[n - 2]);
  return function (t) {
    let i = 0;
    while (i < n - 2 && t > keys[i + 1].t) i++;
    const h = keys[i + 1].t - keys[i].t, u = clamp((t - keys[i].t) / h, 0, 1);
    const u2 = u * u, u3 = u2 * u;
    const s = (2 * u3 - 3 * u2 + 1) * keys[i].s + (u3 - 2 * u2 + u) * h * m[i] +
      (-2 * u3 + 3 * u2) * keys[i + 1].s + (u3 - u2) * h * m[i + 1];
    const v = (6 * u2 - 6 * u) * keys[i].s / h + (3 * u2 - 4 * u + 1) * m[i] +
      (-6 * u2 + 6 * u) * keys[i + 1].s / h + (3 * u2 - 2 * u) * m[i + 1];
    return { s: s, v: Math.max(0, v) };
  };
}
const M_TIME = makeTimeline(buildTimeline(M_STOP, M_LEN));
const C_TIME = makeTimeline(buildTimeline(C_STOP, C_LEN));

/* ------------------------------- IK ------------------------------------- */
const DOWN = new THREE.Vector3(0, -1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _pole = new THREE.Vector3(), _pole2 = new THREE.Vector3();

function solve2Bone(hip, target, l1, l2, pole, outKnee, outEnd) {
  _a.subVectors(target, hip);
  let d = _a.length();
  if (d < 1e-5) d = 1e-5;
  const dClamped = clamp(d, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.997);
  _a.multiplyScalar(dClamped / d);
  outEnd.copy(hip).add(_a);
  _b.copy(_a).normalize();
  const cosA = clamp((l1 * l1 + dClamped * dClamped - l2 * l2) / (2 * l1 * dClamped), -1, 1);
  const ang = Math.acos(cosA);
  _c.copy(pole).addScaledVector(_b, -pole.dot(_b));
  if (_c.lengthSq() < 1e-8) _c.set(0.01, 0.01, 1).addScaledVector(_b, -_b.z);
  _c.normalize();
  outKnee.copy(hip)
    .addScaledVector(_b, l1 * Math.cos(ang))
    .addScaledVector(_c, l1 * Math.sin(ang));
}

/* ------------------------------- walker --------------------------------- */
function makeWalker(spec, curve, timeline, len, phaseOffsets) {
  const feet = [];
  for (let i = 0; i < 4; i++) {
    feet.push({
      state: 0,               // 0 = stance (planted), 1 = swing
      phase: 0.06 * i,
      swingT: 0,
      pos: new THREE.Vector3(),
      lift: new THREE.Vector3()
    });
  }
  return {
    spec, curve, timeline, len,
    stride: len / Math.max(1, Math.round(len / spec.stride)),
    phaseOffsets,
    feet,
    pos: new THREE.Vector3(), heading: 0, speed: 0, s: 0,
    bodyY: 0, pitch: 0, roll: 0,
    neckQ: new THREE.Quaternion(), headQ: new THREE.Quaternion()
  };
}

const GAIT_PHASES = [0.0, 0.25, 0.5, 0.75];

/* ---------------------------- scene setup ------------------------------- */
THREE.ColorManagement.legacyMode = false;   // colours are sRGB, shaders work in linear
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9d3d1, 30, 165);
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

buildSky(scene);

const hemi = new THREE.HemisphereLight(0x9fb9d2, 0x9c855c, 0.42);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0cf, 1.28);
sun.position.set(16, 21, 13);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 70;
sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
sun.shadow.camera.top = 17; sun.shadow.camera.bottom = -17;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.028;
scene.add(sun);
scene.add(sun.target);
const sunDir = sun.position.clone().normalize();

/* ground */
const groundTex = makeGroundTexture();
const groundGeo = new THREE.PlaneGeometry(TERR, TERR, 230, 230);
groundGeo.rotateX(-Math.PI / 2);
{
  const p = groundGeo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
  groundGeo.computeVertexNormals();
}
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
  map: groundTex, roughness: 0.97, metalness: 0.0
}));
ground.receiveShadow = true;
scene.add(ground);

/* water */
const water = buildWater();
scene.add(water.mesh);

/* ---------------------------- vegetation -------------------------------- */
function buildTree(x, z, scale, seed) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 0.95 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x445a22, roughness: 0.92, flatShading: true });
  const h = 3.6 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * scale, 0.32 * scale, h, 8), bark);
  trunk.position.y = h * 0.5;
  trunk.rotation.z = (rnd() - 0.5) * 0.16;
  trunk.castShadow = true; trunk.receiveShadow = true;
  g.add(trunk);
  const nb = 4;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * TAU + rnd() * 0.7;
    const bl = (1.5 + rnd() * 0.9) * scale;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * scale, 0.115 * scale, bl, 6), bark);
    br.position.set(Math.cos(a) * bl * 0.32, h * (0.82 + rnd() * 0.12), Math.sin(a) * bl * 0.32);
    br.rotation.set(Math.cos(a) * 1.05, 0, -Math.sin(a) * 1.05);
    br.castShadow = true;
    g.add(br);
  }
  const nLeaf = 6;
  for (let i = 0; i < nLeaf; i++) {
    const a = (i / nLeaf) * TAU + rnd() * 0.9;
    const rr = (0.75 + rnd() * 1.15) * scale;
    const s = new THREE.Mesh(new THREE.SphereGeometry(rr, 10, 7), leaf);
    s.position.set(Math.cos(a) * rr * 1.25, h * (0.94 + rnd() * 0.16), Math.sin(a) * rr * 1.25);
    s.scale.y = 0.30 + rnd() * 0.12;
    s.castShadow = true; s.receiveShadow = true;
    g.add(s);
  }
  g.position.set(x, groundHeight(x, z), z);
  return g;
}
scene.add(buildTree(-9.5, -8.2, 1.35, 3));
scene.add(buildTree(21.5, -12.5, 1.15, 7));
scene.add(buildTree(-15.5, 6.5, 1.5, 11));
scene.add(buildTree(19.5, 17.5, 1.05, 17));

/* rocks */
{
  const rnd = mulberry32(41);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x877860, roughness: 0.98 });
  for (let i = 0; i < 11; i++) {
    const a = rnd() * TAU, r = 4.2 + rnd() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85;
    const geo = new THREE.IcosahedronGeometry(0.22 + rnd() * 0.55, 1);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      p.setXYZ(k, p.getX(k) * (0.82 + rnd() * 0.36), p.getY(k) * (0.42 + rnd() * 0.34), p.getZ(k) * (0.82 + rnd() * 0.36));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.set(x, groundHeight(x, z) + 0.06, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }
}
/* dry grass tufts */
{
  const rnd = mulberry32(73);
  const tuftGeo = new THREE.ConeGeometry(0.022, 0.27, 4);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x7d7440, roughness: 1 });
  const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, 260);
  tuftMat.color.set(0x7d7440);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (let i = 0; i < 260; i++) {
    const a = rnd() * TAU, r = 3.2 + rnd() * 15;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const s = 0.6 + rnd() * 1.5;
    q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.55, rnd() * TAU, (rnd() - 0.5) * 0.55));
    sc.set(s, s * (0.75 + rnd() * 0.8), s);
    m4.compose(new THREE.Vector3(x, groundHeight(x, z) + 0.14 * s, z), q, sc);
    inst.setMatrixAt(i, m4);
  }
  inst.castShadow = true; inst.receiveShadow = true;
  scene.add(inst);
}

/* ------------------------------ materials -------------------------------- */
function makeMats(cfg) {
  const base = makeCoatTexture(cfg.coat);
  const mk = (rep) => {
    const t = base.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep[0], rep[1]);
    return t;
  };
  return {
    coatBody: new THREE.MeshStandardMaterial({ map: base, roughness: 0.87, metalness: 0.0 }),
    coatNeck: new THREE.MeshStandardMaterial({ map: mk([1.6, 0.85]), roughness: 0.86 }),
    coatHead: new THREE.MeshStandardMaterial({ map: mk([1.6, 1.3]), roughness: 0.82 }),
    coatLeg: new THREE.MeshStandardMaterial({ map: mk([1.35, 0.55]), roughness: 0.88 }),
    coatFlat: new THREE.MeshStandardMaterial({ color: cfg.coatFlat, roughness: 0.88 }),
    legLight: new THREE.MeshStandardMaterial({ color: cfg.legLight, roughness: 0.9 }),
    mane: new THREE.MeshStandardMaterial({ color: cfg.mane, roughness: 0.95, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.75 }),
    earIn: new THREE.MeshStandardMaterial({ color: 0xc4a08c, roughness: 0.9 }),
    hoof: new THREE.MeshStandardMaterial({ color: 0x3b3128, roughness: 0.72 })
  };
}
const motherMats = makeMats({
  coat: {
    size: 720, seed: 1231,
    base: '#e7d4a8', baseLight: '#f2e4c2', baseDark: '#d3b98a',
    patch: '#a9622c', patchLight: '#c07a38', patchDark: '#8a4c22', patchEdge: '#7c4420',
    patchCount: 40
  },
  legLight: 0xcbb48d, mane: 0x5c3b22, coatFlat: 0xe0cda3
});
const calfMats = makeMats({
  coat: {
    size: 512, seed: 8817,
    base: '#efdcbc', baseLight: '#f8ecd4', baseDark: '#dfc79e',
    patch: '#c08a52', patchLight: '#d2a066', patchDark: '#a9703c', patchEdge: '#9a6636',
    patchCount: 46
  },
  legLight: 0xd6c09a, mane: 0x6d4a2a, coatFlat: 0xe9d8b6
});

/* pole vector that reproduces the natural upright neck / head pose */
function computeUpPole(spec) {
  const nb = new THREE.Vector3(spec.neckBase[0], spec.neckBase[1], spec.neckBase[2]);
  const nd = new THREE.Vector3(0, Math.cos(spec.uprightNeck), Math.sin(spec.uprightNeck));
  const hd = new THREE.Vector3(0, Math.sin(spec.uprightHead), Math.cos(spec.uprightHead));
  const joint = nb.clone().addScaledVector(nd, spec.neckLen);
  const target = joint.clone().addScaledVector(hd, spec.headLen);
  const axis = target.clone().sub(nb).normalize();
  const rel = joint.clone().sub(nb);
  rel.addScaledVector(axis, -rel.dot(axis));
  if (rel.lengthSq() < 1e-8) rel.set(0, 0, 1);
  return rel.normalize();
}
MOTHER_SPEC.upPole = computeUpPole(MOTHER_SPEC);
CALF_SPEC.upPole = computeUpPole(CALF_SPEC);

/* the spot over the water where the mother puts her muzzle down */
const DRINK_TARGET = MOTHER_PATH.getPointAt((M_STOP / M_LEN) % 1).multiplyScalar(0.56);
DRINK_TARGET.y = WATER_Y + 0.05;

const mother = makeWalker(MOTHER_SPEC, MOTHER_PATH, (t) => M_TIME(((t % 20) + 20) % 20), M_LEN, GAIT_PHASES);
mother.giraffe = buildGiraffe(MOTHER_SPEC, motherMats);
mother.body = mother.giraffe.body;
scene.add(mother.giraffe.root);

const calf = makeWalker(CALF_SPEC, CALF_PATH, (t) => C_TIME(((t % 20) + 20) % 20), C_LEN, GAIT_PHASES);
calf.giraffe = buildGiraffe(CALF_SPEC, calfMats);
calf.body = calf.giraffe.body;
scene.add(calf.giraffe.root);

/* ------------------------------- ripples --------------------------------- */
let simTime = 0;
let rippleIdx = 0;
function spawnRipple(x, z, amp) {
  const r = water.uniforms.uRipples.value[rippleIdx];
  r.set(x, z, simTime, amp);
  rippleIdx = (rippleIdx + 1) % MAX_RIPPLES;
}

/* --------------------------------- drips --------------------------------- */
const DROPS = 26;
const dropPool = [];
{
  const geo = new THREE.SphereGeometry(0.036, 8, 6);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9dc0cb, roughness: 0.12, metalness: 0.05,
    transparent: true, opacity: 0.82
  });
  for (let i = 0; i < DROPS; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    m.scale.set(1, 1.7, 1);
    scene.add(m);
    dropPool.push({ mesh: m, vel: new THREE.Vector3(), life: 0, active: false });
  }
}
function spawnDrip(pos, vel) {
  for (const d of dropPool) {
    if (!d.active) {
      d.active = true; d.life = 0;
      d.mesh.visible = true;
      d.mesh.position.copy(pos);
      d.vel.copy(vel);
      return;
    }
  }
}
function updateDrips(dt) {
  for (const d of dropPool) {
    if (!d.active) continue;
    d.life += dt;
    d.vel.y -= 7.4 * dt;
    d.mesh.position.addScaledVector(d.vel, dt);
    const p = d.mesh.position;
    const overWater = (p.x * p.x + p.z * p.z) < 9.2;
    if (p.y <= WATER_Y + 0.012 && overWater) {
      spawnRipple(p.x, p.z, 0.016);
      d.active = false; d.mesh.visible = false;
    } else if (d.life > 3.2 || p.y < WATER_Y - 2.5) {
      d.active = false; d.mesh.visible = false;
    }
  }
}

/* -------------------------------- camera --------------------------------- */
const camState = { theta: 1.12, phi: 0.98, radius: 17.5 };
const camSmooth = { theta: camState.theta, phi: camState.phi, radius: camState.radius };
const camTarget = new THREE.Vector3(4.0, 2.62, -0.4);
let dragging = false, lastX = 0, lastY = 0;
const canvasEl = renderer.domElement;
canvasEl.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  try { canvasEl.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
});
canvasEl.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  camState.theta -= dx * 0.0062;
  camState.phi = clamp(camState.phi - dy * 0.0055, 0.16, 1.52);
});
const endDrag = (e) => { dragging = false; };
canvasEl.addEventListener('pointerup', endDrag);
canvasEl.addEventListener('pointercancel', endDrag);
canvasEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  camState.radius = clamp(camState.radius * Math.exp(e.deltaY * 0.0011), 5.5, 34);
}, { passive: false });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ------------------------------ animation -------------------------------- */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _knee = new THREE.Vector3(), _end = new THREE.Vector3();
const _tgt = new THREE.Vector3(), _hip = new THREE.Vector3();

function worldToBody(w, v, out) {
  out.copy(v).sub(w.body.position);
  return out.applyQuaternion(_q3.copy(w.body.quaternion).invert());
}

function updateWalker(w, t, dt, opt) {
  const spec = w.spec;
  const st = w.timeline(t);
  const speed = st.v;
  const s = Math.max(0, st.s - (opt.lag || 0));
  w.s = s; w.speed = speed;

  const u = (s / w.len) % 1;
  const p = w.curve.getPointAt(u, _v1);
  const tan = w.curve.getTangentAt(u, _v2);
  let heading = Math.atan2(tan.x, tan.z);
  if (opt.lookTarget && opt.lookAmt > 0) {
    const want = Math.atan2(opt.lookTarget.x - p.x, opt.lookTarget.z - p.z);
    heading = lerpAngle(heading, want, opt.lookAmt);
  }
  w.heading = heading;
  w.pos.set(p.x, 0, p.z);
  if (opt.posOffset) { w.pos.x += opt.posOffset.x; w.pos.z += opt.posOffset.z; }

  const sinH = Math.sin(heading), cosH = Math.cos(heading);
  const drink = opt.drinkAmt || 0;
  const lead = 0.5 * spec.duty * w.stride;

  /* ---- feet: world targets, stance keeps them fixed (no sliding) ---- */
  let gySum = 0, gFront = 0, gRear = 0, gLeft = 0, gRight = 0;
  for (let i = 0; i < 4; i++) {
    const L = spec.legs[i];
    const f = w.feet[i];
    const splay = drink * spec.splay * L.side * (L.front ? 1 : 0.42);
    const slide = drink * spec.hipSlideDrink * L.side * (L.front ? 1 : 0.55);
    let lx = L.x + splay;
    let lz = L.z + lead * (1 - drink * 0.5);
    if (opt.footExtra) {
      const ex = opt.footExtra(i, f);
      if (ex) { lx += ex.x; lz += ex.z; }
    }
    const wx = w.pos.x + lx * cosH + lz * sinH;
    const wz = w.pos.z - lx * sinH + lz * cosH;
    if (!f.ideal) { f.ideal = new THREE.Vector3(); f.hipOff = new THREE.Vector3(); }
    f.ideal.set(wx, groundHeight(wx, wz) + spec.hoofH, wz);
    f.hipOff.set(slide, 0, -drink * (L.front ? 0.06 : 0.14));
    if (!f.init) { f.init = true; f.pos.copy(f.ideal); }

    const phase = (((s / w.stride) + w.phaseOffsets[i]) % 1 + 1) % 1;
    const inSwing = phase >= spec.duty;
    if (inSwing) {
      if (!f.wasSwing) { f.wasSwing = true; f.swingT = 0; f.lift.copy(f.pos); }
      const progP = (phase - spec.duty) / (1 - spec.duty);
      f.swingT = Math.min(1, Math.max(f.swingT + dt / 0.52, progP));
      if (f.swingT >= 1) {
        f.pos.copy(f.ideal);
      } else {
        const e = f.swingT * f.swingT * (3 - 2 * f.swingT);
        f.pos.lerpVectors(f.lift, f.ideal, e);
        const stepH = spec.stepH * (opt.stepScale ? opt.stepScale(i) : 1);
        f.pos.y += stepH * Math.sin(f.swingT * Math.PI);
      }
    } else {
      f.wasSwing = false;
    }
    const gy = f.ideal.y - spec.hoofH;
    gySum += gy;
    if (L.front) gFront += gy * 0.5; else gRear += gy * 0.5;
    if (L.side > 0) gRight += gy * 0.5; else gLeft += gy * 0.5;
  }

  /* ---- body pose (follows ground, never sinks into it) ---- */
  const groundAvg = gySum * 0.25;
  w.bodyY = groundAvg + spec.ride - drink * spec.drinkDrop - (opt.stumbleDip || 0);
  const wheelbase = Math.abs(spec.legs[0].z - spec.legs[2].z);
  const track = Math.abs(spec.legs[0].x) + Math.abs(spec.legs[1].x) + 0.001;
  w.pitch = Math.atan2(gRear - gFront, wheelbase) * 0.85 + (opt.stumblePitch || 0)
    + Math.sin(s / w.stride * TAU) * 0.013 * (speed > 0.1 ? 1 : 0);
  w.roll = Math.atan2(gLeft - gRight, track) * 0.6 + (opt.stumbleRoll || 0);

  w.body.position.set(w.pos.x, w.bodyY, w.pos.z);
  _e1.set(w.pitch, heading, w.roll);
  w.body.quaternion.setFromEuler(_e1);

  /* ---- leg IK (solved in body space) ---- */
  const legs = w.giraffe.legs;
  for (let i = 0; i < 4; i++) {
    const L = spec.legs[i];
    const f = w.feet[i];
    const leg = legs[i];
    _hip.set(L.x + f.hipOff.x, spec.hipLocalY, L.z + f.hipOff.z);
    leg.root.position.copy(_hip);
    worldToBody(w, f.pos, _tgt);
    const pole = L.front ? FWD : _pole2.set(0, 0, -1);
    solve2Bone(_hip, _tgt, spec.legUpper, spec.legLower, pole, _knee, _end);
    _v1.subVectors(_knee, _hip).normalize();
    leg.root.quaternion.setFromUnitVectors(DOWN, _v1);
    _v2.subVectors(_end, _knee).normalize();
    leg.knee.quaternion.copy(leg.root.quaternion).invert()
      .multiply(_q4.setFromUnitVectors(DOWN, _v2));
    // hoof lives in world space, always flat on the ground
    leg.hoofGroup.position.copy(f.pos);
    const e = 0.3;
    const hx = groundHeight(f.pos.x + e, f.pos.z) - groundHeight(f.pos.x - e, f.pos.z);
    const hz = groundHeight(f.pos.x, f.pos.z + e) - groundHeight(f.pos.x, f.pos.z - e);
    _v2.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    leg.hoofGroup.quaternion.setFromUnitVectors(_v3.set(0, 1, 0), _v2);
  }

  /* ---- neck + head IK: chain of neck bone + head bone reaches the target ---- */
  const nb = _v1.set(spec.neckBase[0], spec.neckBase[1], spec.neckBase[2]);
  const up = _v2.copy(nb)
    .addScaledVector(_v3.set(0, Math.cos(spec.uprightNeck), Math.sin(spec.uprightNeck)), spec.neckLen)
    .addScaledVector(_hip.set(0, Math.sin(spec.uprightHead), Math.cos(spec.uprightHead)), spec.headLen);
  if (opt.headBob) { up.y += opt.headBob.y; up.z += opt.headBob.z; }
  _v3.copy(nb).applyQuaternion(w.body.quaternion).add(w.body.position);   // neck base, world
  const fwd = _hip.set(Math.sin(heading), 0, Math.cos(heading));
  _tgt.copy(_v3).addScaledVector(fwd, spec.reachFwd);
  _tgt.y = WATER_Y + 0.05;
  worldToBody(w, _tgt, _tgt);
  _tgt.lerp(up, 1 - drink);
  _pole.copy(spec.upPole).lerp(FWD, drink).normalize();
  solve2Bone(nb, _tgt, spec.neckLen, spec.headLen, _pole, _knee, _end);
  _v1.subVectors(_knee, nb).normalize();
  w.neckQ.setFromUnitVectors(FWD, _v1);
  _v2.subVectors(_end, _knee).normalize();
  _q3.copy(w.neckQ).invert().multiply(_q4.setFromUnitVectors(FWD, _v2));
  w.giraffe.neckRoot.quaternion.copy(w.neckQ);
  w.giraffe.headGroup.quaternion.copy(_q3);

  /* ---- tail ---- */
  const tR = w.giraffe.tailRoot, tM = w.giraffe.tailMid;
  tR.rotation.x = -0.10 + 0.055 * Math.sin(t * 1.2566 + 0.6) + speed * 0.02 + (opt.tailLift || 0);
  tR.rotation.z = 0.06 * Math.sin(t * 0.942);
  tM.rotation.x = 0.12 + 0.20 * Math.sin(t * 1.885 + 1.1) + speed * 0.05 + (opt.tailLift || 0) * 1.8;
  tM.rotation.z = 0.12 * Math.sin(t * 1.2566 + 0.4);

  w.giraffe.root.updateWorldMatrix(true, true);
}

/* ------------------------------- sequences ------------------------------- */
function stumbleEnv(t) {
  return smoothstep(12.45, 12.95, t) * (1 - smoothstep(13.55, 14.55, t));
}

const lastMuzzle = new THREE.Vector3();
let dripTimer = 0, rippleTimer = 0;

function animate(dt, t) {
  const drinkAmt = smoothstep(6.9, 8.6, t) * (1 - smoothstep(10.6, 12.1, t));
  const lookAmt = smoothstep(6.55, 7.9, t) * (1 - smoothstep(11.9, 13.3, t));

  updateWalker(mother, t, dt, {
    drinkAmt: drinkAmt, lookAmt: lookAmt, lookTarget: DRINK_TARGET,
    headBob: {
      y: Math.sin(t * 2.199) * 0.018 * drinkAmt,
      z: Math.sin(t * 1.571) * 0.018 * drinkAmt
    }
  });

  const env = stumbleEnv(t);
  const wobble = Math.sin((t - 12.55) * 10.5) * env;
  /* separation guarantee: the calf never walks through her mother */
  const pushX = { x: 0, z: 0 };
  {
    const dx = calf.pos.x - mother.pos.x, dz = calf.pos.z - mother.pos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const minD = 1.95;
    if (d < minD && d > 1e-4) {
      pushX.x = dx / d * (minD - d);
      pushX.z = dz / d * (minD - d);
    }
  }
  updateWalker(calf, (t + 20 - 0.34) % 20, dt, {
    drinkAmt: 0, lookAmt: 0, lookTarget: null,
    posOffset: pushX,
    lag: env * 0.32,
    stumbleDip: env * 0.155,
    stumblePitch: env * 0.30 + wobble * 0.045,
    stumbleRoll: wobble * 0.115,
    tailLift: env * 0.42,
    headBob: { y: -env * 0.30, z: env * 0.24 },
    stepScale: (i) => (i === 0 ? 1 - env * 0.72 : 1),
    footExtra: (i) => (i === 0 ? { x: -env * 0.13, z: -env * 0.30 } : (i === 1 ? { x: env * 0.05, z: -env * 0.12 } : null))
  });

  /* water contact effects from the mother's muzzle */
  mother.giraffe.muzzle.getWorldPosition(_v3);
  const muzzleSpeed = _v3.distanceTo(lastMuzzle) / Math.max(dt, 1e-4);
  lastMuzzle.copy(_v3);
  const nearWater = _v3.y < WATER_Y + 0.34;
  rippleTimer -= dt;
  if (nearWater && drinkAmt > 0.5 && rippleTimer <= 0) {
    rippleTimer = 0.30;
    spawnRipple(_v3.x, _v3.z, 0.046);
    spawnRipple(_v3.x + (Math.random() - 0.5) * 0.18, _v3.z + (Math.random() - 0.5) * 0.18, 0.024);
  }
  // drips fall from her mouth as she lifts her head
  dripTimer -= dt;
  const lifting = t > 10.55 && t < 12.3 && _v3.y > WATER_Y + 0.22;
  if (lifting && dripTimer <= 0) {
    dripTimer = 0.105;
    _v1.copy(_v3);
    _v2.set((Math.random() - 0.5) * 0.22, -0.28 - Math.random() * 0.35 - muzzleSpeed * 0.10, (Math.random() - 0.5) * 0.22);
    spawnDrip(_v1, _v2);
  }

  updateDrips(dt);
  water.uniforms.uTime.value = t;
}

/* --------------------------------- loop ---------------------------------- */
const qs = new URLSearchParams(location.search);
const fixedTime = qs.has("time") ? parseFloat(qs.get("time")) : null;
const camOverride = qs.get('cam');
if (camOverride) {
  const parts = camOverride.split(',').map(parseFloat);
  camState.theta = camSmooth.theta = parts[0];
  camState.phi = camSmooth.phi = parts[1];
  camState.radius = camSmooth.radius = parts[2];
}
if (qs.has('target')) {
  const p = qs.get('target').split(',').map(parseFloat);
  camTarget.set(p[0], p[1], p[2]);
}

let last = performance.now();
let warmed = false;
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (!(dt > 0) || dt > 0.05) dt = 0.0167;

  if (fixedTime !== null) {
    simTime = fixedTime;
  } else {
    simTime += dt;
  }
  const t = ((simTime % 20) + 20) % 20;
  if (!warmed && fixedTime !== null) {
    // deterministic warm-up so accumulated effects (ripples, drips) are present
    warmed = true;
    const step = 1 / 60;
    for (let s = 0; s < fixedTime - 1e-6; s += step) {
      const st = Math.min(step, fixedTime - s);
      simTime = s + st;
      animate(st, (((s + st) % 20) + 20) % 20);
    }
    simTime = fixedTime;
  }
  animate(fixedTime !== null ? 0.001 : dt, t);

  // camera
  camSmooth.theta = lerpAngle(camSmooth.theta, camState.theta, 1 - Math.exp(-dt * 9));
  camSmooth.phi += (camState.phi - camSmooth.phi) * (1 - Math.exp(-dt * 9));
  camSmooth.radius += (camState.radius - camSmooth.radius) * (1 - Math.exp(-dt * 7));
  _v1.copy(mother.pos).lerp(calf.pos, 0.30);
  _v2.set(_v1.x, 2.62 + Math.sin(t * 0.3142) * 0.12, _v1.z);
  if (fixedTime !== null) camTarget.copy(_v2);
  else camTarget.lerp(_v2, 1 - Math.exp(-dt * 1.5));
  const sp = Math.sin(camSmooth.phi);
  camera.position.set(
    camTarget.x + camSmooth.radius * sp * Math.sin(camSmooth.theta),
    camTarget.y + camSmooth.radius * Math.cos(camSmooth.phi),
    camTarget.z + camSmooth.radius * sp * Math.cos(camSmooth.theta)
  );
  camera.lookAt(camTarget);
  sun.position.copy(sunDir).multiplyScalar(34).add(camTarget);
  sun.target.position.copy(camTarget);
  sun.target.updateMatrixWorld();

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* exposed for tuning */
window.__giraffe = { mother, calf, scene, camera, spawnRipple, groundHeight, WATER_Y, M_LEN, C_LEN, M_STOP, C_STOP };
})();
