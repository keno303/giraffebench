'use strict';
/* =====================================================================
   lib.js - math, noise, procedural textures, mesh builder, IK solver
   All content is generated in code. No external assets.
   ===================================================================== */

/* ---------------------------- scalar math ---------------------------- */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
const smootherstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * t * (t * (t * 6 - 15) + 10); };
const easeInOut = x => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));
const frac = x => x - Math.floor(x);
const sign = x => (x < 0 ? -1 : 1);

/* ---------------------------- noise ---------------------------------- */
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function hash3(x, y, z) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
function fbm(x, y, oct, lac, gain) {
  oct = oct || 4; lac = lac || 2.0; gain = gain || 0.5;
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f); norm += amp; amp *= gain; f *= lac; }
  return s / norm;
}
/* periodic value noise: wraps every px / py lattice cells (for seamless textures) */
function pnoise(x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (i, p) => ((i % p) + p) % p;
  const a = hash2(w(xi, px), w(yi, py)), b = hash2(w(xi + 1, px), w(yi, py));
  const c = hash2(w(xi, px), w(yi + 1, py)), d = hash2(w(xi + 1, px), w(yi + 1, py));
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
function pfbm(x, y, px, py, oct) {
  oct = oct || 4;
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * pnoise(x * f, y * f, px * f, py * f);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return s / norm;
}

/* ---------------------------- canvas textures ------------------------ */
function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return c;
}
/* detailed neutral ground texture (multiplied by terrain vertex colours) */
function groundDetailTexture(size) {
  size = size || 512;
  const c = newCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const N = 10; // lattice period in cells
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * N, v = y / size * N;
      let n = pfbm(u * 2.0, v * 2.0, N * 2, N * 2, 4);
      const n2 = pfbm(u * 7.0 + 3.1, v * 7.0 - 1.7, N * 7, N * 7, 3);
      const n3 = pfbm(u * 22.0, v * 22.0, N * 22, N * 22, 2);
      let g = 0.80 + 0.26 * n + 0.16 * n2 + 0.10 * n3;
      // sparse dry blades / litter flecks
      const sp = pfbm(u * 40.0 + 9.0, v * 40.0 + 4.0, N * 40, N * 40, 2);
      g *= 1.0 + 0.22 * smoothstep(0.35, 0.75, sp);
      g = clamp(g, 0.25, 1.45);
      const i = (y * size + x) * 4;
      const warm = 1.0 + 0.05 * n;
      d[i] = clamp(g * 255 * warm, 0, 255);
      d[i + 1] = clamp(g * 255 * (1.0 + 0.015 * n2), 0, 255);
      d[i + 2] = clamp(g * 255 * (0.96 + 0.02 * n3), 0, 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/* fine isotropic fur grain, seamless */
function furGrainTexture(size) {
  size = size || 256;
  const c = newCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const N = 16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * N, v = y / size * N;
      // directional-ish fine grain: stretched noise to suggest hair
      const n = pfbm(u * 3.0, v * 12.0, N * 3, N * 12, 3) * 0.5 +
                pfbm(u * 9.0 + 1.3, v * 26.0, N * 9, N * 26, 2) * 0.5;
      const g = clamp(0.86 + 0.22 * n, 0.55, 1.15);
      const i = (y * size + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = clamp(g * 255, 0, 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/* soft water surface detail (used as a small-scale normal perturbation source) */
function waterDetailTexture(size) {
  size = size || 256;
  const c = newCanvas(size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const N = 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * N, v = y / size * N;
      const n = pfbm(u * 2.0, v * 2.0, N * 2, N * 2, 3) * 0.6 +
                pfbm(u * 6.0 + 2.0, v * 6.0 + 5.0, N * 6, N * 6, 2) * 0.4;
      const i = (y * size + x) * 4;
      const g = clamp(0.5 + 0.5 * n, 0, 1) * 255;
      d[i] = d[i + 1] = d[i + 2] = g;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/* equirectangular sky: gradient + soft clouds + sun glow */
function skyTexture(w, h, sunDir) {
  w = w || 1024; h = h || 512;
  const c = newCanvas(w, h), ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const N = 6;
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);                 // 0 = zenith, 1 = nadir
    // elevation angle: v=0 -> +90deg, v=0.5 -> 0deg, v=1 -> -90deg
    const elev = (0.5 - v) * Math.PI;
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const az = u * TAU;
      // gradient
      let r, g, b;
      const up = clamp01(elev * 2.2 + 0.15);
      const horizon = Math.exp(-Math.pow((v - 0.5) * 6.0, 2));
      const zenith = [0.10, 0.29, 0.68];
      const mid = [0.30, 0.54, 0.87];
      const low = [0.63, 0.73, 0.82];
      const ground = [0.30, 0.30, 0.24];
      if (v < 0.5) {
        const t = v / 0.5;                  // 0 zenith -> 1 horizon
        const t1 = smoothstep(0, 0.72, t);
        r = lerp(zenith[0], mid[0], t1); g = lerp(zenith[1], mid[1], t1); b = lerp(zenith[2], mid[2], t1);
        const t2 = smoothstep(0.6, 1.0, t);
        r = lerp(r, low[0], t2); g = lerp(g, low[1], t2); b = lerp(b, low[2], t2);
      } else {
        const t = (v - 0.5) / 0.5;
        const t1 = smoothstep(0, 0.35, t);
        r = lerp(low[0], ground[0], t1); g = lerp(low[1], ground[1], t1); b = lerp(low[2], ground[2], t1);
      }
      // clouds: only above the horizon, moderate band
      if (v < 0.52) {
        const band = Math.exp(-Math.pow((v - 0.30) * 4.2, 2));
        const stretch = 1.0 / Math.max(0.22, Math.cos(elev * 0.85));
        let cn = pfbm(u * N, v * N * 2.2, N, N * 2, 5);
        cn = cn * 0.5 + 0.5;
        let cover = smoothstep(0.52, 0.78, cn);
        cover *= band * 0.92 * clamp01(stretch * 0.55);
        cover = clamp01(cover);
        const shade = 0.86 + 0.14 * smoothstep(0.78, 0.95, cn);
        const cl = [0.97 * shade, 0.97 * shade, 0.985 * shade];
        r = lerp(r, cl[0], cover); g = lerp(g, cl[1], cover); b = lerp(b, cl[2], cover);
      }
      // sun glow
      const sy = Math.sin(sunDir.y), sa = Math.atan2(sunDir.z, sunDir.x);
      const dElev = elev - Math.asin(clamp(sunDir.y, -1, 1));
      let dAz = az - sa;
      while (dAz > Math.PI) dAz -= TAU; while (dAz < -Math.PI) dAz += TAU;
      const cosAng = Math.cos(dElev) * Math.cos(dAz);
      const glow = Math.pow(clamp01(cosAng), 220) * 6.0 + Math.pow(clamp01(cosAng), 14) * 0.20;
      r += glow * 1.0; g += glow * 0.95; b += glow * 0.80;
      const i = (y * w + x) * 4;
      d[i] = clamp(r * 255, 0, 255);
      d[i + 1] = clamp(g * 255, 0, 255);
      d[i + 2] = clamp(b * 255, 0, 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------------------------- mesh builder --------------------------- */
class MeshBuilder {
  constructor() {
    this.pos = []; this.uv = []; this.coat = []; this.si = []; this.sw = [];
    this.idx = []; this.groups = [];
    this._mat = -1; this._gs = 0;
  }
  setMaterial(m) {
    if (m === this._mat) return;
    if (this._mat >= 0) this.groups.push({ start: this._gs, count: this.idx.length - this._gs, materialIndex: this._mat });
    this._mat = m; this._gs = this.idx.length;
  }
  get count() { return this.pos.length / 3; }
  vert(p, u, v, coat, weights) {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(u, v);
    this.coat.push(coat[0], coat[1]);
    // weights: [[bone, w], ...] up to 4
    const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
    let tot = 0;
    for (let i = 0; i < weights.length && i < 4; i++) tot += weights[i][1];
    if (tot <= 0) { sw[0] = 1; }
    else {
      for (let i = 0; i < weights.length && i < 4; i++) { si[i] = weights[i][0]; sw[i] = weights[i][1] / tot; }
    }
    this.si.push(si[0], si[1], si[2], si[3]);
    this.sw.push(sw[0], sw[1], sw[2], sw[3]);
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  finish() {
    if (this._mat >= 0) { this.groups.push({ start: this._gs, count: this.idx.length - this._gs, materialIndex: this._mat }); this._mat = -2; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCoat', new THREE.Float32BufferAttribute(this.coat, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
/* rest-position attribute must equal the bind pose position for stable coat pattern */
function attachRestAttribute(geom) {
  const p = geom.attributes.position.array;
  geom.setAttribute('aRest', new THREE.Float32BufferAttribute(Float32Array.from(p), 3));
}

/* ---------------------------- frame / loft helpers ------------------- */
function quatFromUnitVectors(a, b) {
  const q = new THREE.Quaternion();
  const r = a.dot(b) + 1;
  if (r < 1e-8) {
    // 180 degrees
    const ax = Math.abs(a.x) > Math.abs(a.z) ? new THREE.Vector3(-a.y, a.x, 0) : new THREE.Vector3(0, -a.z, a.y);
    ax.normalize();
    q.setFromAxisAngle(ax, Math.PI);
  } else {
    q.set(a.x * b.y - a.y * b.x, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, r).normalize();
  }
  return q;
}
/* build rotation-minimising frames along a polyline */
function buildFrames(pts, refUp) {
  const n = pts.length;
  const tan = [], nor = [], bin = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(b, a);
    if (t.lengthSq() < 1e-12) t.set(0, 1, 0);
    tan.push(t.normalize());
  }
  let up = refUp.clone().normalize();
  // initial frame
  let right = new THREE.Vector3().crossVectors(up, tan[0]);
  if (right.lengthSq() < 1e-8) right = new THREE.Vector3(1, 0, 0).cross(tan[0]);
  right.normalize();
  let u2 = new THREE.Vector3().crossVectors(tan[0], right).normalize();
  nor.push(right); bin.push(u2);
  for (let i = 1; i < n; i++) {
    const q = quatFromUnitVectors(tan[i - 1], tan[i]);
    const r = right.clone().applyQuaternion(q);
    const uu = u2.clone().applyQuaternion(q);
    // re-orthogonalise against the new tangent
    r.sub(tan[i].clone().multiplyScalar(r.dot(tan[i]))).normalize();
    uu.crossVectors(tan[i], r).normalize();
    right = r; u2 = uu;
    nor.push(r); bin.push(u2);
  }
  return { tan, nor, bin };
}
/* Loft a tube through rings.
   rings: [{p:[x,y,z], a:num, bTop:num, bBot:num, w:[[bone,weight]..], roll:num, squash:num}]
   opts: {segs, refUp, capStart, capEnd, superellipse:exp, coat:(i,t)=>[pale,ao], uvScale} */
function addTube(mb, rings, opts) {
  const segs = opts.segs || 14;
  const refUp = opts.refUp ? opts.refUp.clone() : new THREE.Vector3(0, 1, 0);
  const pts = rings.map(r => new THREE.Vector3(r.p[0], r.p[1], r.p[2]));
  const fr = buildFrames(pts, refUp);
  const e = opts.superellipse || 1.0;
  const uvScale = opts.uvScale || 0.13;
  const defCoat = opts.coat || (() => [0, 0]);
  const coatAt = (i, s) => (rings[i].coat ? rings[i].coat(i, s) : defCoat(i, s));
  const start = mb.count;
  // arc length along the centre line for v
  const along = [0];
  for (let i = 1; i < rings.length; i++) along.push(along[i - 1] + pts[i].distanceTo(pts[i - 1]));
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const right = fr.nor[i].clone(), up = fr.bin[i].clone();
    if (r.roll) {
      const q = new THREE.Quaternion().setFromAxisAngle(fr.tan[i], r.roll);
      right.applyQuaternion(q); up.applyQuaternion(q);
    }
    const a = (r.a !== undefined) ? r.a : 0.2;
    const bT = (r.bTop !== undefined) ? r.bTop : a;
    const bB = (r.bBot !== undefined) ? r.bBot : a;
    const around = [];
    for (let s = 0; s < segs; s++) {
      const th = s / segs * TAU;
      const cs = Math.cos(th), sn = Math.sin(th);
      let cx, cy;
      if (e === 1.0) { cx = cs; cy = sn; }
      else {
        cx = sign(cs) * Math.pow(Math.abs(cs), e);
        cy = sign(sn) * Math.pow(Math.abs(sn), e);
      }
      const b = sn >= 0 ? bT : bB;
      const p = new THREE.Vector3()
        .copy(pts[i])
        .addScaledVector(right, a * cx)
        .addScaledVector(up, b * cy);
      const c = coatAt(i, s / segs);
      // u advances with physical arc length around the ring
      const meanR = (a + (bT + bB) * 0.5) * 0.5;
      const uarc = (meanR * 1.35) * (th) / uvScale;
      mb.vert([p.x, p.y, p.z], uarc, along[i] / uvScale, c, r.w);
      around.push(mb.count - 1);
    }
    if (i > 0) {
      const prev = start + (i - 1) * segs;
      for (let s = 0; s < segs; s++) {
        const s2 = (s + 1) % segs;
        mb.quad(prev + s, prev + s2, around[s2], around[s]);
      }
    }
  }
  // caps: fan to a centre vertex (independent vertices so normals stay crisp)
  if (opts.capStart !== false) {
    const r0 = rings[0];
    const right = fr.nor[0], up = fr.bin[0];
    const b0 = r0.p[1];
    const off = (r0.capOff !== undefined ? r0.capOff : (r0.bTop + r0.bBot) * 0.5 * 0.85);
    const cp = new THREE.Vector3(...r0.p).addScaledVector(up, off);
    const cindex = mb.count;
    mb.vert([cp.x, cp.y, cp.z], 0, along[0] / uvScale, coatAt(0, 0), r0.w);
    // duplicate rim for crisp cap normals
    const rim = [];
    for (let s = 0; s < segs; s++) {
      const src = mb.pos.slice((start + s) * 3, (start + s) * 3 + 3);
      mb.vert(src, mb.uv[(start + s) * 2], mb.uv[(start + s) * 2 + 1], coatAt(0, s / segs), r0.w);
      rim.push(mb.count - 1);
    }
    for (let s = 0; s < segs; s++) mb.tri(cindex, rim[s], rim[(s + 1) % segs]);
  }
  if (opts.capEnd !== false) {
    const i = rings.length - 1;
    const r1 = rings[i];
    const right = fr.nor[i], up = fr.bin[i];
    const base = start + i * segs;
    const off = (r1.capOff !== undefined ? r1.capOff : (r1.bTop + r1.bBot) * 0.5 * 0.9);
    const cp = new THREE.Vector3(...r1.p).addScaledVector(up, off);
    const cindex = mb.count;
    mb.vert([cp.x, cp.y, cp.z], 0, along[i] / uvScale, coatAt(i, 0), r1.w);
    const rim = [];
    for (let s = 0; s < segs; s++) {
      mb.vert([mb.pos[(base + s) * 3], mb.pos[(base + s) * 3 + 1], mb.pos[(base + s) * 3 + 2]],
        mb.uv[(base + s) * 2], mb.uv[(base + s) * 2 + 1], coatAt(i, s / segs), r1.w);
      rim.push(mb.count - 1);
    }
    for (let s = 0; s < segs; s++) mb.tri(cindex, rim[(s + 1) % segs], rim[s]);
  }
  return { start, count: mb.count - start };
}
/* add a blobby ellipsoid (used for joint masses, eyes, rocks) */
function addBlob(mb, centre, radii, weights, coatVal, segsU, segsV, deform) {
  segsU = segsU || 12; segsV = segsV || 9;
  const idx = [];
  for (let j = 0; j <= segsV; j++) {
    const v = j / segsV, phi = v * Math.PI;
    const row = [];
    for (let i = 0; i < segsU; i++) {
      const u = i / segsU, th = u * TAU;
      let x = Math.sin(phi) * Math.cos(th), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(th);
      let rr = 1;
      if (deform) rr = deform(x, y, z, u, v);
      const p = [centre[0] + x * radii[0] * rr, centre[1] + y * radii[1] * rr, centre[2] + z * radii[2] * rr];
      mb.vert(p, u * 3.0, v * 3.0, coatVal, weights);
      row.push(mb.count - 1);
    }
    idx.push(row);
  }
  for (let j = 0; j < segsV; j++) {
    for (let i = 0; i < segsU; i++) {
      const i2 = (i + 1) % segsU;
      mb.quad(idx[j][i], idx[j][i2], idx[j + 1][i2], idx[j + 1][i]);
    }
  }
  return idx;
}
/* weighted sample of a chain: returns weights for a point near a chain of joints */
function chainWeights(p, chain, bones, sharp) {
  sharp = sharp || 1.0;
  let best = 0, bt = 0, bd = Infinity;
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i], b = chain[i + 1];
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
    const len2 = abx * abx + aby * aby + abz * abz;
    let t = len2 > 1e-9 ? (apx * abx + apy * aby + apz * abz) / len2 : 0;
    t = clamp01(t);
    const cx = a.x + abx * t, cy = a.y + aby * t, cz = a.z + abz * t;
    const d = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
    if (d < bd) { bd = d; best = i; bt = t; }
  }
  const w = [[bones[best], Math.pow(1 - bt, sharp)], [bones[best + 1], Math.pow(bt, sharp)]];
  return w;
}

/* ---------------------------- inverse kinematics -------------------- */
/* Cyclic coordinate descent over a chain of joints whose local offsets and
   local quaternions are expressed in the parent bone's frame.
   offsets[i] : THREE.Vector3 local translation of joint i
   quats[i]   : THREE.Quaternion local rotation of joint i (modified in place)
   tipOffset  : THREE.Vector3 tip position in the last joint's frame
   target     : THREE.Vector3 target expressed in the chain base frame
   opts: {iters, twistFree, maxReach} */
const _m4a = new THREE.Matrix4(), _m4b = new THREE.Matrix4();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
function solveCCD(offsets, quats, tipOffset, target, opts) {
  const n = offsets.length;
  const iters = (opts && opts.iters) || 10;
  const pos = [];
  for (let i = 0; i < n; i++) pos.push(new THREE.Vector3());
  const tip = new THREE.Vector3();
  const rot = []; // accumulated world (base frame) rotation of each joint
  for (let i = 0; i < n; i++) rot.push(new THREE.Quaternion());

  function fk() {
    _m4a.identity();
    for (let i = 0; i < n; i++) {
      _m4a.multiply(_m4b.makeTranslation(offsets[i].x, offsets[i].y, offsets[i].z));
      _m4a.multiply(_m4b.makeRotationFromQuaternion(quats[i]));
      pos[i].setFromMatrixPosition(_m4a);
      rot[i].setFromRotationMatrix(_m4a);
    }
    _m4b.makeTranslation(tipOffset.x, tipOffset.y, tipOffset.z);
    _m4a.multiply(_m4b);
    tip.setFromMatrixPosition(_m4a);
    return tip;
  }
  // clamp target to reach
  let reach = tipOffset.length();
  for (let i = 0; i < n; i++) reach += offsets[i].length();
  fk();
  const rootPos = new THREE.Vector3();
  // base position = position of joint 0's parent = origin of base frame
  rootPos.set(0, 0, 0);
  const dRoot = new THREE.Vector3().subVectors(target, rootPos);
  const maxR = reach * 0.995;
  if (dRoot.length() > maxR) dRoot.setLength(maxR);
  const tgt = rootPos.clone().add(dRoot);

  for (let it = 0; it < iters; it++) {
    fk();
    for (let j = n - 1; j >= 0; j--) {
      _v1.subVectors(tip, pos[j]);
      _v2.subVectors(tgt, pos[j]);
      if (_v1.lengthSq() < 1e-10 || _v2.lengthSq() < 1e-10) continue;
      _v1.normalize(); _v2.normalize();
      const cosA = clamp(_v1.dot(_v2), -1, 1);
      if (cosA > 0.999999) continue;
      _q1.setFromUnitVectors(_v1, _v2);
      // q_j_new = rot_{j-1}^-1 * Q * rot_{j-1} * q_j_old
      if (j > 0) {
        _q2.copy(rot[j - 1]).invert();
        quats[j].premultiply(rot[j - 1]).premultiply(_q1).premultiply(_q2);
      } else {
        quats[j].premultiply(_q1);
      }
      if (opts && opts.twistFree) {
        const q = quats[j];
        // remove rotation about the local +Y (twist) axis
        const s = Math.hypot(q.w, q.x, q.z) || 1;
        q.set(q.x / s, 0, q.z / s, q.w / s).normalize();
      }
      quats[j].normalize();
      fk();
    }
    if (tip.distanceToSquared(tgt) < 1e-7) break;
  }
  fk();
  return tip.clone();
}
