/* ------------------------------------------------------------------
   util.js — deterministic noise, procedural textures, geometry helpers
   ------------------------------------------------------------------ */
'use strict';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

function fbm(x, z, oct) {
  oct = oct || 4;
  let s = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, z * f);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

function hexToRgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/* ------------------------------------------------------------------
   Coat texture: seamless tiled Voronoi "giraffe patch" canvas
   ------------------------------------------------------------------ */
function makeCoatCanvas(opts) {
  const size = opts.size || 512;
  const cells = opts.cells || 5;
  const gap = opts.gap !== undefined ? opts.gap : 0.15;
  const gapVar = opts.gapVar !== undefined ? opts.gapVar : 0.055;
  const warp = opts.warp !== undefined ? opts.warp : 0.42;
  const grain = opts.grain !== undefined ? opts.grain : 0.055;
  const base = hexToRgb(opts.base || '#e6cfab');
  const colors = (opts.colors || ['#74391f', '#834526', '#693219']).map(hexToRgb);
  const seed = opts.seed || 1;
  const rnd = mulberry32(seed * 7919 + 13);
  const seeds = [];
  for (let j = 0; j < cells; j++) {
    seeds[j] = [];
    for (let i = 0; i < cells; i++) {
      seeds[j][i] = {
        x: i + 0.5 + (rnd() - 0.5) * 0.74,
        y: j + 0.5 + (rnd() - 0.5) * 0.74,
        col: colors[Math.floor(rnd() * colors.length)],
        shade: 0.88 + rnd() * 0.22
      };
    }
  }
  const ph1 = rnd() * TAU, ph2 = rnd() * TAU, ph3 = rnd() * TAU, ph4 = rnd() * TAU;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const inv = 1 / size;

  for (let py = 0; py < size; py++) {
    const v = (py + 0.5) * inv;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) * inv;
      // seamless periodic domain warp
      const wx = warp * (0.62 * Math.sin(TAU * (u + v) + ph1) + 0.28 * Math.sin(TAU * (2 * u - v) + ph2) + 0.16 * Math.sin(TAU * (3 * u + 2 * v) + ph3));
      const wy = warp * (0.62 * Math.cos(TAU * (u - 2 * v) + ph2) + 0.28 * Math.sin(TAU * (2 * u + 2 * v) + ph4) + 0.16 * Math.cos(TAU * (u + 3 * v) + ph1));
      const x = (u * cells) + wx, y = (v * cells) + wy;
      const ix = Math.floor(x), iy = Math.floor(y);
      let d1 = 1e9, d2 = 1e9, best = null;
      for (let dj = -1; dj <= 1; dj++) {
        const cj = iy + dj, jj = ((cj % cells) + cells) % cells, ky = cj - jj;
        for (let di = -1; di <= 1; di++) {
          const ci = ix + di, ii = ((ci % cells) + cells) % cells, kx = ci - ii;
          const s = seeds[jj][ii];
          const dx = s.x + kx - x, dy = s.y + ky - y;
          const dd = dx * dx + dy * dy;
          if (dd < d1) { d2 = d1; d1 = dd; best = s; }
          else if (dd < d2) { d2 = dd; }
        }
      }
      const r1 = Math.sqrt(d1), r2 = Math.sqrt(d2);
      const gv = gap + gapVar * (0.65 * Math.sin(TAU * (u * 2 + v * 3) + ph3) + 0.35 * Math.sin(TAU * (u * 5 - v * 2) + ph4));
      const isPatch = (r2 - r1) > gv;
      const n = hash2(px * 3 + seed * 17, py * 5 - seed * 11) - 0.5;
      let r, g, b;
      if (isPatch) {
        // richer centre, slightly lighter rim, fine hair grain
        const rim = 1.0 + 0.11 * smoothstep(0.22, 0.68, r1);
        const k = best.shade * rim * (1 + grain * 1.6 * n);
        r = best.col[0] * k; g = best.col[1] * k; b = best.col[2] * k;
      } else {
        const k = 1 + grain * 1.25 * n + 0.035 * Math.sin(TAU * (u * 3 + v * 2) + ph1);
        r = base[0] * k; g = base[1] * k; b = base[2] * k;
      }
      const o = (py * size + px) * 4;
      data[o] = clamp(r, 0, 255); data[o + 1] = clamp(g, 0, 255); data[o + 2] = clamp(b, 0, 255); data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

let MAX_ANISO = 8;
function canvasTexture(canvas, opts) {
  opts = opts || {};
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.needsUpdate = true;
  return t;
}

function makeCoatTexture(opts) {
  return canvasTexture(makeCoatCanvas(opts));
}

/* ------------------------------------------------------------------
   Geometry helpers
   ------------------------------------------------------------------ */
function fixSeamNormals(geo, rings, ringSize) {
  const n = geo.attributes.normal;
  for (let i = 0; i < rings; i++) {
    const a = i * ringSize, b = i * ringSize + (ringSize - 1);
    n.setXYZ(b, n.getX(a), n.getY(a), n.getZ(a));
  }
  n.needsUpdate = true;
}

/* Catmull-Rom scalar interpolation through key values */
function crScalar(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function crVec(keys, t) {
  const n = keys.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n, i + 2)];
  return [
    crScalar(k0[0], k1[0], k2[0], k3[0], u),
    crScalar(k0[1], k1[1], k2[1], k3[1], u),
    crScalar(k0[2], k1[2], k2[2], k3[2], u),
    crScalar(k0[3], k1[3], k2[3], k3[3], u)
  ];
}

/* Torso-like loft along +X. keys: [x, centerY, radiusY, radiusZ] */
function buildTorsoGeometry(keys, sides, uRepeat, vRepeat, offU, offV, subdiv) {
  subdiv = subdiv || 3;
  const rings = (keys.length - 1) * subdiv + 1;
  const ringSize = sides + 1;
  const pos = [], uv = [], idx = [];
  const xmin = keys[0][0], xmax = keys[keys.length - 1][0];
  for (let i = 0; i < rings; i++) {
    const k = crVec(keys, i / (rings - 1));
    const x = k[0], cy = k[1], ry = Math.max(0.004, k[2]), rz = Math.max(0.004, k[3]);
    for (let j = 0; j < ringSize; j++) {
      const a = (j / sides) * TAU;
      pos.push(x, cy - ry * Math.cos(a), rz * Math.sin(a));
      uv.push((j / sides) * uRepeat + offU, ((x - xmin) / (xmax - xmin)) * vRepeat + offV);
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * ringSize + j, b = (i + 1) * ringSize + j, c = i * ringSize + j + 1, d = (i + 1) * ringSize + j + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  // caps (duplicated vertices so normals stay sharp)
  const startCenter = pos.length / 3;
  const k0 = keys[0];
  pos.push(k0[0], k0[1], 0); uv.push(0.5 * uRepeat + offU, offV);
  const startBase = pos.length / 3;
  for (let j = 0; j < ringSize; j++) {
    const a = (j / sides) * TAU;
    pos.push(k0[0], k0[1] - k0[2] * Math.cos(a), k0[3] * Math.sin(a));
    uv.push((j / sides) * uRepeat + offU, offV);
  }
  for (let j = 0; j < sides; j++) idx.push(startCenter, startBase + j, startBase + j + 1);
  const endCenter = pos.length / 3;
  const k1 = keys[keys.length - 1];
  pos.push(k1[0], k1[1], 0); uv.push(0.5 * uRepeat + offU, vRepeat + offV);
  const endBase = pos.length / 3;
  for (let j = 0; j < ringSize; j++) {
    const a = (j / sides) * TAU;
    pos.push(k1[0], k1[1] - k1[2] * Math.cos(a), k1[3] * Math.sin(a));
    uv.push((j / sides) * uRepeat + offU, vRepeat + offV);
  }
  for (let j = 0; j < sides; j++) idx.push(endCenter, endBase + j + 1, endBase + j);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  fixSeamNormals(geo, rings, ringSize);
  return geo;
}

/* Generic static tube along arbitrary points. radii: array of numbers or [rA,rB]. */
function buildTubeGeometry(points, radii, sides, uRepeat, vRepeat, offU, offV, opts) {
  opts = opts || {};
  const n = points.length, ringSize = sides + 1;
  const pos = [], uv = [], idx = [];
  const tangents = [], lengths = [0];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    tangents.push(new THREE.Vector3().subVectors(b, a).normalize());
    if (i > 0) lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  const total = lengths[n - 1] || 1;
  // parallel transport frames
  let A = opts.a0 ? opts.a0.clone() : new THREE.Vector3(1, 0, 0);
  A.addScaledVector(tangents[0], -A.dot(tangents[0]));
  if (A.lengthSq() < 1e-5) A.set(0, 0, 1).addScaledVector(tangents[0], -tangents[0].z);
  A.normalize();
  for (let i = 0; i < n; i++) {
    const T = tangents[i];
    A.addScaledVector(T, -A.dot(T));
    if (A.lengthSq() < 1e-6) A.set(1, 0, 0).addScaledVector(T, -T.x);
    A.normalize();
    const B = new THREE.Vector3().crossVectors(T, A).normalize();
    const r = Array.isArray(radii[i]) ? radii[i] : [radii[i], radii[i]];
    for (let j = 0; j < ringSize; j++) {
      const a = (j / sides) * TAU;
      const ca = Math.cos(a) * r[0], sa = Math.sin(a) * r[1];
      pos.push(points[i].x + A.x * ca + B.x * sa, points[i].y + A.y * ca + B.y * sa, points[i].z + A.z * ca + B.z * sa);
      uv.push((j / sides) * uRepeat + offU, (lengths[i] / total) * vRepeat + offV);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * ringSize + j, b = (i + 1) * ringSize + j, c = i * ringSize + j + 1, d = (i + 1) * ringSize + j + 1;
      idx.push(a, c, b, c, d, b);
    }
  }
  if (opts.caps !== false) {
    // start cap
    const sc = pos.length / 3;
    pos.push(points[0].x, points[0].y, points[0].z); uv.push(offU, offV);
    const sb = pos.length / 3;
    const T0 = tangents[0];
    let A0 = opts.a0 ? opts.a0.clone() : new THREE.Vector3(1, 0, 0);
    A0.addScaledVector(T0, -A0.dot(T0)); if (A0.lengthSq() < 1e-5) A0.set(0, 0, 1).addScaledVector(T0, -T0.z); A0.normalize();
    const B0 = new THREE.Vector3().crossVectors(T0, A0).normalize();
    const r0 = Array.isArray(radii[0]) ? radii[0] : [radii[0], radii[0]];
    for (let j = 0; j < ringSize; j++) {
      const a = (j / sides) * TAU;
      pos.push(points[0].x + A0.x * Math.cos(a) * r0[0] + B0.x * Math.sin(a) * r0[1], points[0].y + A0.y * Math.cos(a) * r0[0] + B0.y * Math.sin(a) * r0[1], points[0].z + A0.z * Math.cos(a) * r0[0] + B0.z * Math.sin(a) * r0[1]);
      uv.push((j / sides) * uRepeat + offU, offV);
    }
    for (let j = 0; j < sides; j++) idx.push(sc, sb + j + 1, sb + j);
    // end cap
    const ec = pos.length / 3;
    pos.push(points[n - 1].x, points[n - 1].y, points[n - 1].z); uv.push(offU, vRepeat + offV);
    const eb = pos.length / 3;
    const Tn = tangents[n - 1];
    let An = opts.a0 ? opts.a0.clone() : new THREE.Vector3(1, 0, 0);
    An.addScaledVector(Tn, -An.dot(Tn)); if (An.lengthSq() < 1e-5) An.set(0, 0, 1).addScaledVector(Tn, -Tn.z); An.normalize();
    const Bn = new THREE.Vector3().crossVectors(Tn, An).normalize();
    const rn = Array.isArray(radii[n - 1]) ? radii[n - 1] : [radii[n - 1], radii[n - 1]];
    for (let j = 0; j < ringSize; j++) {
      const a = (j / sides) * TAU;
      pos.push(points[n - 1].x + An.x * Math.cos(a) * rn[0] + Bn.x * Math.sin(a) * rn[1], points[n - 1].y + An.y * Math.cos(a) * rn[0] + Bn.y * Math.sin(a) * rn[1], points[n - 1].z + An.z * Math.cos(a) * rn[0] + Bn.z * Math.sin(a) * rn[1]);
      uv.push((j / sides) * uRepeat + offU, vRepeat + offV);
    }
    for (let j = 0; j < sides; j++) idx.push(ec, eb + j, eb + j + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  fixSeamNormals(geo, n, ringSize);
  return geo;
}

/* Limb: straight tapered tube from origin down -Y. keys: [t, radius] */
function buildLimbGeometry(length, radiusKeys, sides, uRepeat, vRepeat, offU, offV) {
  const steps = 9;
  const pts = [], radii = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push(new THREE.Vector3(0, -t * length, 0));
    radii.push(Math.max(0.004, radiusAtKeys(radiusKeys, t)));
  }
  return buildTubeGeometry(pts, radii, sides, uRepeat, vRepeat, offU, offV, { a0: new THREE.Vector3(1, 0, 0), caps: true });
}
function radiusAtKeys(keys, t) {
  // smooth interpolation of [t, r] keys
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  let u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  u = u * u * (3 - 2 * u);
  return lerp(a[1], b[1], u);
}

function makeSphereMesh(radius, mat, uRepeat, vRepeat, offU, offV, ws, hs, scale) {
  const geo = new THREE.SphereGeometry(radius, ws || 18, hs || 14);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRepeat + (offU || 0), uv.getY(i) * vRepeat + (offV || 0));
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, mat);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/* Dynamic tube builder for the neck (frames constrained so Z is always the side axis). */
function makeDynamicTube(rings, sides, uRepeat, vRepeat, offU, offV) {
  const ringSize = sides + 1;
  const pos = new Float32Array(rings * ringSize * 3);
  const uv = new Float32Array(rings * ringSize * 2);
  const idx = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < ringSize; j++) {
      uv[(i * ringSize + j) * 2] = (j / sides) * uRepeat + offU;
      uv[(i * ringSize + j) * 2 + 1] = (i / (rings - 1)) * vRepeat + offV;
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * ringSize + j, b = (i + 1) * ringSize + j, c = i * ringSize + j + 1, d = (i + 1) * ringSize + j + 1;
      idx.push(a, c, b, c, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const Z = new THREE.Vector3(0, 0, 1);
  const tmpT = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpP = new THREE.Vector3();
  function update(points, radiiA, radiiB) {
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
      tmpT.subVectors(b, a).normalize();
      tmpB.crossVectors(tmpT, Z).normalize();
      for (let j = 0; j < ringSize; j++) {
        const ang = (j / sides) * TAU;
        const ca = Math.cos(ang) * radiiA[i], sa = Math.sin(ang) * radiiB[i];
        tmpP.copy(points[i]).addScaledVector(Z, ca).addScaledVector(tmpB, sa);
        const o = (i * ringSize + j) * 3;
        pos[o] = tmpP.x; pos[o + 1] = tmpP.y; pos[o + 2] = tmpP.z;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    fixSeamNormals(geo, rings, ringSize);
    geo.computeBoundingSphere();
  }
  return { geometry: geo, update, rings, sides };
}

/* Leaf-shaped ear geometry. Local: length along +X, width along Z, thickness along Y. */
function buildEarGeometry(len, width, thick, cup) {
  const segL = 8, segW = 4;
  const pos = [], uv = [], idx = [];
  // two surfaces (front/back), grid segL+1 x segW+1
  for (let side = 0; side < 2; side++) {
    const base = pos.length / 3;
    for (let i = 0; i <= segL; i++) {
      const t = i / segL;
      // leaf width profile: narrow at base, widest at 55%, pointed tip
      const w = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.55 + 0.45 * Math.pow(t, 0.3));
      const half = width * 0.5 * w;
      for (let j = 0; j <= segW; j++) {
        const s = (j / segW) * 2 - 1;
        const z = s * half;
        const y = (side === 0 ? 1 : -1) * thick * 0.5 * (1 - s * s) + cup * (1 - s * s) * (t - 0.4) * (side === 0 ? 1 : 0.3);
        pos.push(t * len, y, z);
        uv.push(t, (s + 1) * 0.5);
      }
    }
    const row = segW + 1;
    for (let i = 0; i < segL; i++) for (let j = 0; j < segW; j++) {
      const a = base + i * row + j, b = base + (i + 1) * row + j, c = base + i * row + j + 1, d = base + (i + 1) * row + j + 1;
      if (side === 0) idx.push(a, c, b, c, d, b); else idx.push(a, b, c, c, b, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/* smooth deterministic pulse: 0 outside, 1 inside with smooth edges */
function pulse(t, t0, t1, edge) {
  edge = edge || 0.15;
  return smoothstep(t0, t0 + edge, t) * (1 - smoothstep(t1 - edge, t1, t));
}
