/* ------------------------------------------------------------------
   world.js — savanna terrain, waterhole shader, sky, vegetation, light
   ------------------------------------------------------------------ */
'use strict';

const WATER_Y = -0.35;
const WATER_CX = 0.6, WATER_CZ = 0.0;

function waterRadiusAt(x, z) {
  const th = Math.atan2(z - WATER_CZ, x - WATER_CX);
  return 4.85 + 0.22 * Math.sin(3 * th + 0.6) + 0.12 * Math.sin(5 * th + 0.4) + 0.06 * Math.sin(8 * th + 1.7);
}

function terrainHeight(x, z) {
  const dx = x - WATER_CX, dz = z - WATER_CZ;
  const r = Math.hypot(dx, dz);
  const Rw = waterRadiusAt(x, z);
  let base = 0.16
    + 0.28 * (fbm(x * 0.045 + 11.3, z * 0.045 - 7.1, 3) - 0.5)
    + 0.13 * (fbm(x * 0.13 - 4.2, z * 0.13 + 9.4, 2) - 0.5)
    + 0.05 * (fbm(x * 0.55 + 3.1, z * 0.55 + 1.7, 2) - 0.5);
  const far = smoothstep(11, 40, r);
  base += far * (0.65 + 2.0 * fbm(x * 0.026 + 20.2, z * 0.026 + 5.6, 3));
  base += 0.028 * Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 1.3 - x * 0.4) * smoothstep(0.0, 1.6, r - Rw);
  if (r < Rw) {
    const u = clamp(r / Rw, 0, 1);
    return WATER_Y - 0.95 * Math.pow(Math.max(0, 1 - u * u), 0.72);
  }
  const d = r - Rw;
  const t = smoothstep(0, 1.9, d);
  return WATER_Y + (base - WATER_Y) * t;
}

const _tn = new THREE.Vector3();
function terrainNormal(x, z, out) {
  const e = 0.18;
  const hx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const hz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  out = out || _tn;
  return out.set(-hx, 1, -hz).normalize();
}

/* distance to the animals' oval walking loop (stadium centre -9.2, 1.45) */
function distToOvalPath(x, z) {
  const cx = -9.2, cz = 1.45, half = 2.4, R = 1.25;
  const ax = Math.max(Math.abs(x - cx) - half, 0);
  const az = Math.abs(z - cz);
  return Math.hypot(ax, az) - R;
}

/* ------------------------------------------------------------------
   Terrain colour map
   ------------------------------------------------------------------ */
function mixRgb(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

function makeTerrainTexture(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const extent = 120;
  const cMud = [57, 44, 33], cWet = [99, 77, 54], cSand = [180, 150, 106], cSand2 = [146, 118, 83];
  const cGrass = [137, 133, 71], cOlive = [88, 104, 56], cSoil = [128, 103, 73], cStraw = [190, 168, 104], cFar = [72, 80, 52], cDarkGreen = [70, 84, 48];
  for (let py = 0; py < size; py++) {
    const z = ((py + 0.5) / size - 0.5) * extent;
    for (let px = 0; px < size; px++) {
      const x = ((px + 0.5) / size - 0.5) * extent;
      const dx = x - WATER_CX, dz = z - WATER_CZ;
      const r = Math.hypot(dx, dz);
      const Rw = waterRadiusAt(x, z);
      const h = terrainHeight(x, z);
      const n1 = fbm(x * 0.085 + 3.1, z * 0.085 - 8.4, 3);
      const n2 = fbm(x * 0.29 - 5.2, z * 0.29 + 4.7, 2);
      const n3 = fbm(x * 0.7 + 1.3, z * 0.7 - 2.2, 2);
      let col;
      if (h < WATER_Y + 0.015) {
        col = cMud;
      } else if (h < WATER_Y + 0.16) {
        const t = smoothstep(WATER_Y + 0.015, WATER_Y + 0.16, h);
        col = mixRgb(cWet, cSand2, t * 0.8);
      } else {
        // dry savanna ground
        const g = smoothstep(0.30, 0.62, n1 + 0.26 * (n2 - 0.5));
        col = mixRgb(cSoil, cGrass, g);
        col = mixRgb(col, cDarkGreen, smoothstep(0.42, 0.24, n1) * 0.55);
        col = mixRgb(col, cOlive, smoothstep(0.46, 0.80, n2) * 0.80);
        col = mixRgb(col, cStraw, smoothstep(0.52, 0.84, n3) * 0.62);
        // sandy bank around the waterhole
        const bankT = (1 - smoothstep(1.6, 3.6, r - Rw));
        if (bankT > 0) {
          const sandCol = mixRgb(cSand, cSand2, clamp(n1 * 1.1 + 0.15 * (n2 - 0.5), 0, 1));
          col = mixRgb(col, sandCol, bankT * (0.82 - 0.2 * smoothstep(0.25, 0.5, h)));
        }
        // wet rim
        const wetT = 1 - smoothstep(WATER_Y + 0.16, WATER_Y + 0.36, h);
        if (wetT > 0) col = mixRgb(col, cWet, wetT * 0.72);
        // distant hills
        col = mixRgb(col, cFar, smoothstep(16, 38, r) * (0.40 + 0.3 * n2));
      }
      const speck = (hash2(px * 2 + 11, py * 3 - 7) - 0.5) * 0.14 + (n3 - 0.5) * 0.12;
      const k = 1 + speck;
      const o = (py * size + px) * 4;
      data[o] = clamp(col[0] * k, 0, 255);
      data[o + 1] = clamp(col[1] * k, 0, 255);
      data[o + 2] = clamp(col[2] * k, 0, 255);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeGroundBumpCanvas(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let n = 0.5 + 0.16 * Math.sin(TAU * (u * 2 + v * 3) + 0.4) + 0.12 * Math.sin(TAU * (u * 5 - v * 2) + 1.7)
      + 0.08 * Math.sin(TAU * (u * 9 + v * 7) + 2.3) + 0.06 * Math.sin(TAU * (u * 14 - v * 11) + 0.8);
    n += (hash2(x + 3, y + 9) - 0.5) * 0.14;
    const o = (y * size + x) * 4; const k = clamp(n * 255, 0, 255);
    d[o] = d[o + 1] = d[o + 2] = k; d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ------------------------------------------------------------------
   Sky dome shader
   ------------------------------------------------------------------ */
function createSky(sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSunDir: { value: sunDir.clone() }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform float uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(13.1, 7.7); a *= 0.5; }
        return s;
      }
      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        vec3 zenith = vec3(0.115, 0.29, 0.60);
        vec3 mid = vec3(0.35, 0.56, 0.82);
        vec3 horizon = vec3(0.98, 0.72, 0.47);
        float t = clamp(h, 0.0, 1.0);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, t));
        col = mix(col, zenith, smoothstep(0.16, 0.85, t));
        // warm glow around the low sun
        float sd = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.52, 0.20) * pow(sd, 7.0) * 0.42;
        col += vec3(1.0, 0.78, 0.48) * pow(sd, 42.0) * 0.55;
        col += vec3(1.0, 0.94, 0.80) * smoothstep(0.99955, 0.9999, sd) * 7.0;
        // wispy high clouds
        if (h > -0.02) {
          vec2 cuv = dir.xz / (max(h, 0.0) + 0.24);
          vec2 p = cuv * vec2(0.95, 1.35) + vec2(uTime * 0.004, 0.0);
          float c1 = fbm(p + vec2(1.7, 4.2));
          float c2 = fbm(p * 2.1 + vec2(-3.0, 1.0) + c1 * 0.9);
          float cov = smoothstep(0.43, 0.69, c1 * 0.65 + c2 * 0.42) * smoothstep(0.015, 0.16, h) * (1.0 - smoothstep(0.55, 0.95, h) * 0.40);
          vec3 cloudLit = mix(vec3(0.98, 0.76, 0.60), vec3(1.0, 0.90, 0.78), pow(sd, 2.0));
          vec3 cloudShade = vec3(0.58, 0.56, 0.66);
          vec3 ccol = mix(cloudShade, cloudLit, 0.35 + 0.65 * smoothstep(0.45, 0.85, c1));
          col = mix(col, ccol, cov * 0.80);
        }
        // dusty haze near and below horizon
        col = mix(col, vec3(0.90, 0.71, 0.52), smoothstep(0.035, -0.06, h) * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(280, 40, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/* ------------------------------------------------------------------
   Water surface shader with expanding rings from touches & drops
   ------------------------------------------------------------------ */
const WATER_RIPPLE_SLOTS = 20;
function createWater() {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.38, 0.45).normalize() },
    uCamPos: { value: new THREE.Vector3() },
    uRipples: { value: Array.from({ length: WATER_RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uContact: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFogColor: { value: new THREE.Color(0xe4c09a) },
    uFogDensity: { value: 0.0075 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      precision highp float;
      varying vec2 vXZ;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uCamPos;
      uniform vec4 uRipples[${WATER_RIPPLE_SLOTS}];
      uniform vec4 uContact;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      float rippleHeight(vec2 p) {
        float h = 0.0;
        for (int i = 0; i < ${WATER_RIPPLE_SLOTS}; i++) {
          vec4 r = uRipples[i];
          float str = r.w;
          float age = r.z;
          if (str > 0.001 && age > 0.0 && age < 3.6) {
            vec2 d = p - r.xy;
            float dist = length(d);
            float front = age * 0.58 + 0.03;
            float width = 0.15 + age * 0.115;
            float q = (dist - front) / width;
            float env = exp(-q * q) * exp(-age * 0.82);
            float ring = sin((dist - front) * 25.0 - age * 2.2);
            h += str * env * ring * 0.010;
          }
        }
        if (uContact.z > 0.001) {
          vec2 d = p - uContact.xy;
          float dist = length(d);
          float env = exp(-dist * 3.3) * smoothstep(0.0, 0.07, dist);
          h += uContact.z * env * sin(dist * 46.0 - uTime * 7.5) * 0.0075;
          h += uContact.z * exp(-dist * 7.0) * sin(uTime * 5.0 + uContact.w) * 0.004;
        }
        h += 0.0055 * sin(p.x * 1.25 + uTime * 0.70) * cos(p.y * 1.05 - uTime * 0.45) + 0.0032 * sin(p.y * 2.35 - uTime * 0.60 + p.x * 0.8);
        return h;
      }
      float rippleGlow(vec2 p) {
        float g = 0.0;
        for (int i = 0; i < ${WATER_RIPPLE_SLOTS}; i++) {
          vec4 r = uRipples[i];
          float str = r.w;
          float age = r.z;
          if (str > 0.001 && age > 0.0 && age < 3.6) {
            vec2 d = p - r.xy;
            float dist = length(d);
            float front = age * 0.58 + 0.03;
            float width = 0.15 + age * 0.115;
            float q = (dist - front) / width;
            float env = exp(-q * q) * exp(-age * 0.82);
            float ring = 0.5 + 0.5 * sin((dist - front) * 25.0 - age * 2.2 + 1.57);
            g += str * env * ring;
          }
        }
        if (uContact.z > 0.001) {
          float dist = length(p - uContact.xy);
          float env = exp(-dist * 3.3) * smoothstep(0.0, 0.07, dist);
          g += uContact.z * env * (0.5 + 0.5 * sin(dist * 46.0 - uTime * 7.5 + 1.57)) * 0.62;
        }
        return g;
      }
      void main() {
        vec2 p = vXZ;
        float e = 0.040;
        float h0 = rippleHeight(p);
        float hx = rippleHeight(p + vec2(e, 0.0));
        float hz = rippleHeight(p + vec2(0.0, e));
        vec3 N = normalize(vec3((h0 - hx) / e, 1.0, (h0 - hz) / e));
        N.x += 0.016 * sin(p.y * 61.0 + uTime * 1.7) * sin(p.x * 47.0 - uTime * 1.3);
        N.z += 0.016 * sin(p.x * 57.0 - uTime * 1.9) * sin(p.y * 43.0 + uTime * 1.1);
        N = normalize(N);
        vec3 V = normalize(uCamPos - vec3(p.x, ${WATER_Y.toFixed(3)}, p.y));
        vec3 R = reflect(-V, N);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fres = 0.045 + 0.955 * pow(1.0 - ndv, 3.3);
        float shore = smoothstep(2.6, 5.4, length(p - vec2(${WATER_CX.toFixed(2)}, ${WATER_CZ.toFixed(2)})));
        vec3 deepCol = vec3(0.060, 0.125, 0.135);
        vec3 shallowCol = vec3(0.31, 0.265, 0.175);
        vec3 baseCol = mix(deepCol, shallowCol, shore * 0.85);
        // sky reflection
        float ry = clamp(R.y, 0.0, 1.0);
        vec3 skyCol = mix(vec3(1.0, 0.77, 0.53), vec3(0.42, 0.62, 0.86), smoothstep(0.0, 0.35, ry));
        skyCol = mix(skyCol, vec3(0.16, 0.34, 0.66), smoothstep(0.3, 0.9, ry));
        vec3 col = mix(baseCol, skyCol, clamp(fres * 0.96 + 0.04, 0.0, 1.0));
        // sun glitter
        float sd = max(dot(R, uSunDir), 0.0);
        col += vec3(1.0, 0.82, 0.55) * (pow(sd, 230.0) * 4.0 + pow(sd, 24.0) * 0.16);
        // visible ring crests
        float glow = rippleGlow(p);
        col += vec3(0.95, 0.88, 0.75) * glow * 0.38;
        col += vec3(0.84, 0.90, 0.94) * smoothstep(0.004, 0.014, h0) * 0.30;
        // manual exponential fog
        float fd = length(uCamPos - vec3(p.x, ${WATER_Y.toFixed(3)}, p.y));
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);
        col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const geo = new THREE.PlaneGeometry(16, 16, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(WATER_CX, WATER_Y, WATER_CZ);
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

/* ------------------------------------------------------------------
   Grass tuft / reed geometry
   ------------------------------------------------------------------ */
function makeTuftGeometry(seed, blades, height, spread, baseCol, tipCol) {
  const rnd = mulberry32(seed);
  const pos = [], col = [], uv = [], idx = [];
  const cBase = new THREE.Color(baseCol), cTip = new THREE.Color(tipCol);
  const segs = 4;
  for (let b = 0; b < blades; b++) {
    const ang = rnd() * TAU, rad = rnd() * spread;
    const bx = Math.cos(ang) * rad, bz = Math.sin(ang) * rad;
    const h = height * (0.55 + rnd() * 0.55);
    const w = 0.018 + rnd() * 0.022;
    const leanA = rnd() * TAU, lean = 0.18 + rnd() * 0.55;
    const lx = Math.cos(leanA) * lean, lz = Math.sin(leanA) * lean;
    const base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bend = t * t;
      const cx = bx + lx * bend * h * 0.55, cz = bz + lz * bend * h * 0.55, cy = h * t * (1 - 0.18 * bend);
      // blade faces roughly outward; width tapers
      const ww = w * (1 - t * 0.92);
      const nx = -Math.sin(ang + 1.2), nz = Math.cos(ang + 1.2);
      pos.push(cx - nx * ww, cy, cz - nz * ww, cx + nx * ww, cy, cz + nz * ww);
      const c = cBase.clone().lerp(cTip, Math.pow(t, 0.8));
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      uv.push(0, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2, b2 = a + 1, c2 = a + 2, d2 = a + 3;
      idx.push(a, c2, b2, b2, c2, d2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------
   Acacia trees
   ------------------------------------------------------------------ */
function createAcacia(x, z, scale, seed, mats) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const baseY = terrainHeight(x, z) - 0.12;
  g.position.set(x, baseY, z);
  const barkMat = mats.bark;
  function addBranch(a, b, r0, r1, radial) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(r1, r0, len, radial || 6, 1, false);
    // taper is approximated by two stacked pieces if r0/r1 differ a lot; cylinder top/bottom swapped intentionally
    const m = new THREE.Mesh(geo, barkMat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  // trunk with a slight lean
  const lean = (rnd() - 0.5) * 0.6;
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(lean * 0.35 * scale, 1.25 * scale, (rnd() - 0.5) * 0.2 * scale);
  const p2 = new THREE.Vector3(lean * 0.9 * scale, 2.55 * scale, (rnd() - 0.5) * 0.35 * scale);
  addBranch(p0, p1, 0.34 * scale, 0.25 * scale, 8);
  addBranch(p1, p2, 0.25 * scale, 0.18 * scale, 7);
  const blobPos = [];
  const nb = 5 + Math.floor(rnd() * 2);
  for (let i = 0; i < nb; i++) {
    const ang = (i / nb) * TAU + rnd() * 0.55;
    const spread = (1.7 + rnd() * 1.35) * scale;
    const topY = (4.1 + rnd() * 1.1) * scale;
    const fork = new THREE.Vector3(p2.x + Math.cos(ang) * 0.3 * scale, p2.y - 0.25 * scale, p2.z + Math.sin(ang) * 0.3 * scale);
    const mid = new THREE.Vector3(p2.x + Math.cos(ang) * spread * 0.52, topY * 0.82 + rnd() * 0.3 * scale, p2.z + Math.sin(ang) * spread * 0.52);
    const end = new THREE.Vector3(p2.x + Math.cos(ang) * spread, topY, p2.z + Math.sin(ang) * spread);
    addBranch(fork, mid, 0.15 * scale, 0.09 * scale, 6);
    addBranch(mid, end, 0.09 * scale, 0.035 * scale, 5);
    // twig fork
    const ang2 = ang + (rnd() - 0.5) * 1.3;
    const end2 = new THREE.Vector3(mid.x + Math.cos(ang2) * spread * 0.52, topY + (0.25 + rnd() * 0.45) * scale, mid.z + Math.sin(ang2) * spread * 0.52);
    addBranch(mid, end2, 0.065 * scale, 0.022 * scale, 5);
    blobPos.push(end, end2, mid.clone().lerp(end, 0.45).add(new THREE.Vector3(0, 0.28 * scale, 0)));
    for (let k = 0; k < 6; k++) {
      blobPos.push(new THREE.Vector3(
        p2.x + Math.cos(ang + (rnd() - 0.5) * 1.4) * spread * (0.55 + rnd() * 0.6),
        (5.25 + rnd() * 0.9) * scale,
        p2.z + Math.sin(ang + (rnd() - 0.5) * 1.4) * spread * (0.55 + rnd() * 0.6)));
    }
  }
  // flat-topped crown clusters
  const blobGeo = new THREE.IcosahedronGeometry(1, 2);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, flatShading: true });
  const inst = new THREE.InstancedMesh(blobGeo, canopyMat, blobPos.length);
  const dummy = new THREE.Object3D();
  const colA = new THREE.Color(0x2b381c), colB = new THREE.Color(0x4a582b), colC = new THREE.Color(0x394723);
  for (let i = 0; i < blobPos.length; i++) {
    const p = blobPos[i];
    dummy.position.set(p.x, p.y + 0.25 * scale, p.z);
    dummy.rotation.set((rnd() - 0.5) * 0.7, rnd() * TAU, (rnd() - 0.5) * 0.5);
    const s = (0.44 + rnd() * 0.52) * scale;
    dummy.scale.set(s * (1.0 + rnd() * 0.65), s * (0.28 + rnd() * 0.22), s * (1.0 + rnd() * 0.65));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    const c = colA.clone().lerp(rnd() > 0.5 ? colB : colC, rnd());
    c.multiplyScalar(0.85 + rnd() * 0.3);
    inst.setColorAt(i, c);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = true; inst.receiveShadow = true;
  g.add(inst);
  g.rotation.y = rnd() * TAU;
  return g;
}

/* ------------------------------------------------------------------
   Rock geometry
   ------------------------------------------------------------------ */
function makeRockGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position;
  const rnd = mulberry32(seed);
  const ph = [rnd() * 10, rnd() * 10, rnd() * 10];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.78 + 0.22 * Math.sin(x * 3.1 + ph[0]) * Math.cos(z * 2.7 + ph[1]) + 0.12 * Math.sin(y * 4.3 + ph[2]);
    p.setXYZ(i, x * n, y * n * 0.8, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------
   Build the entire world, return handles
   ------------------------------------------------------------------ */
function buildWorld(scene, renderer, sunDir) {
  MAX_ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const world = {};

  // fog
  const fogColor = new THREE.Color(0xe6c49f);
  scene.fog = new THREE.FogExp2(fogColor, 0.0072);
  scene.background = new THREE.Color(0xd9b48f);

  // sky
  const sky = createSky(sunDir);
  scene.add(sky);
  world.sky = sky;

  // lights
  const hemi = new THREE.HemisphereLight(0x9fc8ff, 0x8c6a46, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd3a2, 3.1);
  sun.position.copy(sunDir).multiplyScalar(34).add(new THREE.Vector3(-4, 0, 1));
  sun.target.position.set(-4, 0, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -19; sun.shadow.camera.right = 19;
  sun.shadow.camera.top = 19; sun.shadow.camera.bottom = -19;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  scene.add(sun); scene.add(sun.target);
  world.sun = sun;
  const fill = new THREE.DirectionalLight(0x9bb8e8, 0.55);
  fill.position.set(-14, 9, -12);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffc48c, 0.35);
  rim.position.set(-10, 4, 14);
  scene.add(rim);

  // terrain
  const terrainTex = canvasTexture(makeTerrainTexture(1024));
  terrainTex.wrapS = terrainTex.wrapT = THREE.ClampToEdgeWrapping;
  const bumpTex = canvasTexture(makeGroundBumpCanvas(256), { linear: true, repeat: [26, 26] });
  const tGeo = new THREE.PlaneGeometry(120, 120, 250, 250);
  tGeo.rotateX(-Math.PI / 2);
  const tp = tGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, terrainHeight(tp.getX(i), tp.getZ(i)));
  tGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ map: terrainTex, bumpMap: bumpTex, bumpScale: 0.8, roughness: 1.0, metalness: 0.0 });
  const terrain = new THREE.Mesh(tGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);
  world.terrain = terrain;

  // water
  const water = createWater();
  scene.add(water.mesh);
  world.water = water;

  // ---------------- rocks ----------------
  const rockMats = [
    new THREE.MeshStandardMaterial({ color: 0x3b332b, roughness: 0.94, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x493e33, roughness: 0.96, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x2f2923, roughness: 0.93, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x514437, roughness: 0.97, metalness: 0.0 })
  ];
  const rockGeos = [makeRockGeometry(11), makeRockGeometry(29), makeRockGeometry(47)];
  const rndR = mulberry32(901);
  function addRock(x, z, sx, sy, sz, matI, geoI, rotY) {
    const m = new THREE.Mesh(rockGeos[geoI % rockGeos.length], rockMats[matI % rockMats.length]);
    const y = terrainHeight(x, z);
    m.position.set(x, y + sy * 0.22, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set((rndR() - 0.5) * 0.4, rotY !== undefined ? rotY : rndR() * TAU, (rndR() - 0.5) * 0.4);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    return m;
  }
  // shoreline stones
  for (let i = 0; i < 22; i++) {
    const th = rndR() * TAU;
    const R0 = 4.85 + 0.22 * Math.sin(3 * th + 0.6) + 0.12 * Math.sin(5 * th + 0.4) + 0.06 * Math.sin(8 * th + 1.7);
    const rr = R0 + (rndR() - 0.5) * 1.4;
    const x = WATER_CX + Math.cos(th) * rr, z = WATER_CZ + Math.sin(th) * rr;
    if (distToOvalPath(x, z) < 1.3) continue;
    const s = 0.14 + rndR() * 0.32;
    addRock(x, z, s * (0.8 + rndR() * 0.7), s * (0.5 + rndR() * 0.45), s * (0.8 + rndR() * 0.7), i, i, rndR() * TAU);
  }
  // scattered rocks in the savanna
  for (let i = 0; i < 18; i++) {
    const x = -28 + rndR() * 58, z = -22 + rndR() * 42;
    const rr = Math.hypot(x - WATER_CX, z - WATER_CZ);
    if (rr < 6.6 || distToOvalPath(x, z) < 2.2) continue;
    const s = 0.20 + rndR() * 0.48;
    addRock(x, z, s * (0.8 + rndR() * 0.8), s * (0.5 + rndR() * 0.5), s * (0.8 + rndR() * 0.8), i + 1, i, rndR() * TAU);
  }
  // stumble stone beside the calf's path on the bank (visual cue, off the walking line)
  addRock(-6.28, 1.24, 0.30, 0.18, 0.24, 1, 2, 0.6);
  addRock(-6.12, 1.02, 0.13, 0.09, 0.12, 2, 0, 1.3);
  world.rockMats = rockMats;

  // ---------------- grass tufts ----------------
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0 });
  const tuftGeo = makeTuftGeometry(101, 9, 0.62, 0.19, 0x4e4a26, 0xc0aa5e);
  const GRASS_N = 3300;
  const grass = new THREE.InstancedMesh(tuftGeo, grassMat, GRASS_N);
  const rndG = mulberry32(551);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let gi = 0, guard = 0;
  while (gi < GRASS_N && guard++ < 70000) {
    const x = -31 + rndG() * 64, z = -25 + rndG() * 48;
    const h = terrainHeight(x, z);
    if (h < WATER_Y + 0.035) continue;
    const rr = Math.hypot(x - WATER_CX, z - WATER_CZ);
    const dPath = distToOvalPath(x, z);
    if (dPath < 0.85) continue;
    // fewer tufts right at the wet rim and on the open bank near the drink spot
    if (rr < 6.1 && rndG() < 0.55) continue;
    if (dPath < 1.6 && rndG() < 0.35) continue;
    const far = smoothstep(9, 26, rr);
    const sc = 0.62 + rndG() * 0.75 + far * 0.55;
    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set(0, rndG() * TAU, 0);
    dummy.scale.set(sc * (0.8 + rndG() * 0.5), sc * (0.75 + rndG() * 0.55), sc * (0.8 + rndG() * 0.5));
    dummy.updateMatrix();
    grass.setMatrixAt(gi, dummy.matrix);
    const dry = rndG();
    cTmp.setRGB(0.82 + dry * 0.30, 0.83 + dry * 0.20, 0.55 + dry * 0.24);
    if (rndG() < 0.34) cTmp.setRGB(0.64 + rndG() * 0.12, 0.80 + rndG() * 0.10, 0.48 + rndG() * 0.08);
    if (rndG() < 0.14) cTmp.setRGB(1.02, 0.93, 0.70);
    grass.setColorAt(gi, cTmp);
    gi++;
  }
  grass.count = gi;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.receiveShadow = true;
  grass.frustumCulled = false;
  scene.add(grass);
  world.grass = grass;

  // ---------------- reeds / sedges at the shoreline ----------------
  const reedMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0 });
  const reedGeo = makeTuftGeometry(303, 7, 1.28, 0.12, 0x3f4a24, 0xb3a25c);
  const REED_N = 260;
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, REED_N);
  const rndS = mulberry32(773);
  let ri = 0, guard2 = 0;
  while (ri < REED_N && guard2++ < 20000) {
    const th = rndS() * TAU;
    const R0 = 4.85 + 0.22 * Math.sin(3 * th + 0.6) + 0.12 * Math.sin(5 * th + 0.4) + 0.06 * Math.sin(8 * th + 1.7);
    // clustered patches
    const cluster = 0.5 + 0.5 * Math.sin(th * 5.0 + 0.8);
    if (rndS() > 0.25 + cluster * 0.7) continue;
    const rr = R0 + 0.12 + rndS() * 1.15;
    const x = WATER_CX + Math.cos(th) * rr, z = WATER_CZ + Math.sin(th) * rr;
    const h = terrainHeight(x, z);
    if (h < WATER_Y + 0.02 || h > 0.45) continue;
    if (distToOvalPath(x, z) < 1.3) continue;
    const sc = 0.6 + rndS() * 0.65;
    dummy.position.set(x, h - 0.02, z);
    dummy.rotation.set(0, rndS() * TAU, 0);
    dummy.scale.set(sc * (0.8 + rndS() * 0.5), sc * (0.8 + rndS() * 0.55), sc * (0.8 + rndS() * 0.5));
    dummy.updateMatrix();
    reeds.setMatrixAt(ri, dummy.matrix);
    cTmp.setRGB(0.72 + rndS() * 0.25, 0.82 + rndS() * 0.16, 0.58 + rndS() * 0.2);
    reeds.setColorAt(ri, cTmp);
    ri++;
  }
  reeds.count = ri;
  reeds.instanceMatrix.needsUpdate = true;
  if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
  reeds.receiveShadow = true;
  reeds.frustumCulled = false;
  scene.add(reeds);
  world.reeds = reeds;

  // ---------------- bushes ----------------
  const bushGeo = makeRockGeometry(77);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0, flatShading: true });
  const BUSH_N = 90;
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_N);
  const rndB = mulberry32(2211);
  let bi = 0, guard3 = 0;
  while (bi < BUSH_N && guard3++ < 8000) {
    const x = -36 + rndB() * 72, z = -30 + rndB() * 56;
    const rr = Math.hypot(x - WATER_CX, z - WATER_CZ);
    if (rr < 8.2 || distToOvalPath(x, z) < 3.0) continue;
    const s = 0.20 + rndB() * 0.52;
    dummy.position.set(x, terrainHeight(x, z) + s * 0.34, z);
    dummy.rotation.set(0, rndB() * TAU, 0);
    dummy.scale.set(s * (1.0 + rndB() * 0.9), s * (0.45 + rndB() * 0.35), s * (1.0 + rndB() * 0.9));
    dummy.updateMatrix();
    bushes.setMatrixAt(bi, dummy.matrix);
    cTmp.setHSL(0.21 + rndB() * 0.045, 0.36 + rndB() * 0.16, 0.060 + rndB() * 0.040);
    bushes.setColorAt(bi, cTmp);
    bi++;
  }
  bushes.count = bi;
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.castShadow = true; bushes.receiveShadow = true;
  scene.add(bushes);
  world.bushes = bushes;

  // ---------------- distant birds ----------------
  {
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2019, side: THREE.DoubleSide });
    const rw = new THREE.BufferGeometry();
    rw.setAttribute('position', new THREE.Float32BufferAttribute([0.14, 0, 0.02, -0.12, 0, 0.02, -0.02, 0, 0.62], 3));
    const lw = new THREE.BufferGeometry();
    lw.setAttribute('position', new THREE.Float32BufferAttribute([0.14, 0, -0.02, -0.12, 0, -0.02, -0.02, 0, -0.62], 3));
    const birds = [];
    const specs = [
      { cx: 6, cz: -25, rx: 17, rz: 8, y: 14.5, ph: 0.3, k: 1, s: 1.0, fl: 9 },
      { cx: 6, cz: -25, rx: 22, rz: 11, y: 16.2, ph: 2.1, k: 1, s: 0.85, fl: 11 },
      { cx: 10, cz: -20, rx: 13, rz: 7, y: 12.6, ph: 4.0, k: 1, s: 0.9, fl: 8 },
      { cx: -8, cz: -30, rx: 19, rz: 9, y: 17.0, ph: 5.2, k: 1, s: 0.8, fl: 10 }
    ];
    for (const sp of specs) {
      const g = new THREE.Group();
      const r = new THREE.Mesh(rw, birdMat), l = new THREE.Mesh(lw, birdMat);
      g.add(r); g.add(l);
      g.scale.setScalar(sp.s);
      scene.add(g);
      birds.push({ g, r, l, sp });
    }
    world.birds = birds;
  }

  // ---------------- acacia trees ----------------
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3c2f, roughness: 0.96, metalness: 0.0 });
  const treeSpecs = [
    [-18.5, -8.5, 1.28, 17],
    [6.0, -16.0, 1.05, 29],
    [21.0, -7.0, 1.16, 43],
    [-27.0, 3.0, 1.05, 61],
    [-8.0, -19.0, 0.92, 73]
  ];
  for (const [tx, tz, ts, sd] of treeSpecs) {
    scene.add(createAcacia(tx, tz, ts, sd, { bark: barkMat }));
  }
  world.barkMat = barkMat;

  // dry fallen branches near the bank for detail
  const twigMat = new THREE.MeshStandardMaterial({ color: 0x6b5842, roughness: 1.0 });
  for (let i = 0; i < 9; i++) {
    const ang = rndR() * TAU;
    const rr = 5.6 + rndR() * 2.6;
    const x = WATER_CX + Math.cos(ang) * rr, z = WATER_CZ + Math.sin(ang) * rr;
    if (distToOvalPath(x, z) < 1.6) continue;
    const len = 0.5 + rndR() * 1.1;
    const geo = new THREE.CylinderGeometry(0.018, 0.045, len, 5);
    const m = new THREE.Mesh(geo, twigMat);
    m.position.set(x, terrainHeight(x, z) + 0.045, z);
    m.rotation.set(Math.PI / 2 + (rndR() - 0.5) * 0.25, rndR() * TAU, (rndR() - 0.5) * 0.2);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  }

  return world;
}
