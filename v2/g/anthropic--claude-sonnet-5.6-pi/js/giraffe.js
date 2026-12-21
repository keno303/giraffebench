'use strict';
// Procedural giraffe: signed-distance body -> surface-nets mesh -> skinned to a flat skeleton.

// ---------------- anatomy (metres, bind pose, facing +z) ----------------
const ADULT = {
  seed: 11, voxel: .024,
  front: { S: [.27, 2.18, .70], E: [.29, 1.66, .46], K: [.27, .96, .60], F: [.27, .22, .59], H: [.27, 0, .66] },
  hind: { S: [.25, 2.12, -.62], E: [.29, 1.62, -.36], K: [.26, 1.00, -.84], F: [.26, .22, -.72], H: [.26, 0, -.65] },
  r: { fu: [.22, .125], fm: [.13, .068], fc: [.062, .054], knee: .09, hu: [.30, .17], hm: [.17, .072], hc: [.063, .055], hock: .092, fet: .076, past: .064 },
  torso: [ // [type, a, radii/b, r0, r1, blend]
    ['e', [0, 2.27, .42], [.43, .60, .58]], ['e', [0, 2.21, -.05], [.44, .52, .74]], ['e', [0, 2.24, -.56], [.36, .43, .46]],
    ['c', [0, 2.66, .52], [0, 2.38, -.72], .22, .17], ['c', [0, 2.02, .78], [0, 2.30, .62], .28, .34]
  ],
  neck: { base: [0, 2.50, .70], top: [0, 4.22, 1.58], n: 7, r0: .345, r1: .122, deep: 1 },
  head: { nose: [0, 3.96, 2.20], skull: .165, muzzle: .088, jaw: .07 },
  horn: { len: .22, r: .04 }, ear: { len: .26, w: .066 }, eye: .042,
  tail: { a: [0, 2.40, -.92], b: [0, 1.22, -1.14], r0: .075, r1: .028, tuft: .5 },
  hoof: { r: .105, h: .13 }, mane: .10,
  coat: { freq: 4.3, gap: .085, warp: .30, patch: 0x6e3614, patch2: 0x8a4a1c, base: 0xe4cfa2, offset: [1.3, 7.1, 2.2] }
};
// a calf is not a small adult: long legs, short neck, shallow narrow body, big head with short muzzle,
// knobbly joints, large ears, small tufted horns
const CALF = {
  seed: 23, voxel: .0155,
  front: { S: [.15, 1.20, .33], E: [.16, .96, .21], K: [.155, .56, .29], F: [.155, .135, .28], H: [.155, 0, .325] },
  hind: { S: [.135, 1.17, -.31], E: [.165, .92, -.17], K: [.145, .59, -.43], F: [.145, .135, -.36], H: [.145, 0, -.32] },
  r: { fu: [.11, .068], fm: [.070, .040], fc: [.039, .034], knee: .063, hu: [.145, .09], hm: [.09, .045], hc: [.040, .035], hock: .061, fet: .050, past: .040 },
  torso: [
    ['e', [0, 1.24, .19], [.20, .26, .30]], ['e', [0, 1.22, -.06], [.19, .23, .36]], ['e', [0, 1.24, -.29], [.18, .22, .24]],
    ['c', [0, 1.41, .24], [0, 1.33, -.36], .10, .095], ['c', [0, 1.14, .37], [0, 1.30, .30], .13, .16]
  ],
  neck: { base: [0, 1.36, .34], top: [0, 2.00, .66], n: 5, r0: .15, r1: .078, deep: 1 },
  head: { nose: [0, 1.85, .99], skull: .122, muzzle: .060, jaw: .045 },
  horn: { len: .085, r: .026 }, ear: { len: .20, w: .056 }, eye: .034,
  tail: { a: [0, 1.34, -.48], b: [0, .80, -.56], r0: .036, r1: .016, tuft: .22 },
  hoof: { r: .062, h: .085 }, mane: .085,
  coat: { freq: 7.6, gap: .13, warp: .52, patch: 0x97531f, patch2: 0xb06a2c, base: 0xeedcb4, offset: [9.4, 2.8, 5.6] }
};

const v3 = a => new V3(a[0], a[1], a[2]);
const mir = (a, s) => new V3(a[0] * s, a[1], a[2]);

// ---------------- SDF primitives ----------------
function sdRoundCone(px, py, pz, p) {
  const bax = p.bx - p.ax, bay = p.by - p.ay, baz = p.bz - p.az;
  const qx = px - p.ax, qy = py - p.ay, qz = pz - p.az;
  let t = (qx * bax + qy * bay + qz * baz) * p.il2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = qx - bax * t, dy = qy - bay * t, dz = qz - baz * t;
  return Math.sqrt(dx * dx * p.sx * p.sx + dy * dy + dz * dz) - (p.r0 + (p.r1 - p.r0) * t);
}
function sdEllipsoid(px, py, pz, p) {
  const x = px - p.ax, y = py - p.ay, z = pz - p.az;
  const k0 = Math.hypot(x / p.rx, y / p.ry, z / p.rz), k1 = Math.hypot(x / (p.rx * p.rx), y / (p.ry * p.ry), z / (p.rz * p.rz));
  return k1 === 0 ? -p.rx : k0 * (k0 - 1) / k1;
}
function cone(a, b, r0, r1, bone, k, sx) {
  const p = { f: sdRoundCone, ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, r0, r1, bone, k, sx: sx || 1 };
  p.il2 = 1 / Math.max(a.distanceToSquared(b), 1e-9);
  const r = Math.max(r0, r1);
  p.min = [Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.min(a.z, b.z) - r];
  p.max = [Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, Math.max(a.z, b.z) + r];
  return p;
}
function ellip(c, r, bone, k) {
  return { f: sdEllipsoid, ax: c.x, ay: c.y, az: c.z, rx: r[0], ry: r[1], rz: r[2], bone, k, min: [c.x - r[0], c.y - r[1], c.z - r[2]], max: [c.x + r[0], c.y + r[1], c.z + r[2]] };
}

// ---------------- meshing ----------------
function surfaceNets(prims, h) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.min[a]); hi[a] = Math.max(hi[a], p.max[a]); }
  for (let a = 0; a < 3; a++) { lo[a] -= h * 4.3; hi[a] += h * 4; }
  const n = [0, 1, 2].map(a => Math.ceil((hi[a] - lo[a]) / h) + 1);
  const [nx, ny, nz] = n, grid = new Float32Array(nx * ny * nz).fill(1);
  for (const p of prims) {
    const pad = p.k + h * 3;
    const i0 = [0, 1, 2].map(a => Math.max(0, Math.floor((p.min[a] - pad - lo[a]) / h)));
    const i1 = [0, 1, 2].map(a => Math.min(n[a] - 1, Math.ceil((p.max[a] + pad - lo[a]) / h)));
    for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) for (let x = i0[0]; x <= i1[0]; x++) {
      const id = x + nx * (y + ny * z), d = p.f(lo[0] + x * h, lo[1] + y * h, lo[2] + z * h, p), g = grid[id], k = p.k;
      const q = Math.max(k - Math.abs(g - d), 0) / k;
      grid[id] = Math.min(g, d) - q * q * k * .25;
    }
  }
  const cellV = new Int32Array(nx * ny * nz).fill(-1), pos = [], nor = [], idx = [];
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float64Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const id = x + nx * (y + ny * z);
    let mask = 0;
    for (let c = 0; c < 8; c++) { val[c] = grid[id + corner[c]]; if (val[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (const [a, b] of edges) {
      if ((val[a] < 0) === (val[b] < 0)) continue;
      const t = val[a] / (val[a] - val[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++;
    }
    sx /= m; sy /= m; sz /= m;
    cellV[id] = pos.length / 3;
    pos.push(lo[0] + (x + sx) * h, lo[1] + (y + sy) * h, lo[2] + (z + sz) * h);
    // gradient of the trilinear cell
    const L = (a, b, t) => a + (b - a) * t;
    const gx = L(L(val[1] - val[0], val[3] - val[2], sy), L(val[5] - val[4], val[7] - val[6], sy), sz);
    const gy = L(L(val[2] - val[0], val[3] - val[1], sx), L(val[6] - val[4], val[7] - val[5], sx), sz);
    const gz = L(L(val[4] - val[0], val[5] - val[1], sx), L(val[6] - val[2], val[7] - val[3], sx), sy);
    const l = Math.hypot(gx, gy, gz) || 1; nor.push(gx / l, gy / l, gz / l);
  }
  const stride = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const id = x + nx * (y + ny * z), a = grid[id] < 0;
    for (let ax = 0; ax < 3; ax++) {
      if (a === (grid[id + stride[ax]] < 0)) continue;
      const u = stride[(ax + 1) % 3], v = stride[(ax + 2) % 3];
      const q = [cellV[id - u - v], cellV[id - v], cellV[id], cellV[id - u]];
      if (!a) q.reverse();
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  // a light smoothing of the normals removes voxel facets
  const acc = nor.slice();
  for (let i = 0; i < idx.length; i += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b)
    for (let c = 0; c < 3; c++) acc[idx[i + a] * 3 + c] += nor[idx[i + b] * 3 + c] * .25;
  for (let i = 0; i < acc.length; i += 3) { const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]); acc[i] /= l; acc[i + 1] /= l; acc[i + 2] /= l; }
  return { pos, nor: acc, idx };
}

// ---------------- coat material ----------------
function coatMaterial(c) {
  const m = new THREE.MeshStandardMaterial({ roughness: .82, metalness: 0 });
  const u = {
    cFreq: { value: c.freq }, cGap: { value: c.gap }, cWarp: { value: c.warp }, cOff: { value: v3(c.offset) },
    cPatch: { value: new THREE.Color(c.patch).convertSRGBToLinear() }, cPatch2: { value: new THREE.Color(c.patch2).convertSRGBToLinear() }, cBase: { value: new THREE.Color(c.base).convertSRGBToLinear() }
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest; attribute vec4 paint; attribute float spots; varying vec3 vRest; varying vec4 vPaint; varying float vSpots;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest; vPaint = paint; vSpots = spots;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec3 vRest; varying vec4 vPaint; varying float vSpots;
      uniform float cFreq, cGap, cWarp; uniform vec3 cOff, cPatch, cPatch2, cBase;
      vec3 h33(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        float a=h33(i).x, b=h33(i+vec3(1,0,0)).x, c=h33(i+vec3(0,1,0)).x, d=h33(i+vec3(1,1,0)).x;
        float e=h33(i+vec3(0,0,1)).x, g=h33(i+vec3(1,0,1)).x, k=h33(i+vec3(0,1,1)).x, l=h33(i+vec3(1,1,1)).x;
        return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(k,l,f.x),f.y), f.z); }
      // x: distance to the border between two cells, y: per-cell random
      vec2 cells(vec3 p){
        vec3 ip=floor(p), fp=fract(p); vec3 mr=vec3(0), mc=vec3(0); float md=9.0;
        for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
          vec3 g=vec3(i,j,k); vec3 r=g+0.15+0.7*h33(ip+g)-fp; float d=dot(r,r); if(d<md){md=d;mr=r;mc=g;} }
        float bd=9.0;
        for(int k=-1;k<=1;k++) for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
          vec3 g=mc+vec3(i,j,k); vec3 r=g+0.15+0.7*h33(ip+g)-fp; vec3 df=r-mr;
          if(dot(df,df)>1e-4) bd=min(bd, dot(0.5*(mr+r), normalize(df))); }
        return vec2(bd, h33(ip+mc+7.0).x);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 q = vRest*cFreq*vec3(1.0,0.92,0.95) + cOff;
        vec3 w = vec3(n3(q*1.7), n3(q*1.7+19.0), n3(q*1.7+41.0)) - 0.5;
        vec3 w2 = vec3(n3(q*5.0), n3(q*5.0+7.0), n3(q*5.0+13.0)) - 0.5;
        vec2 ce = cells(q + w*cWarp + w2*cWarp*0.45);
        // spots shrink and fade on lower legs and belly
        float gap = cGap + (1.0-vSpots)*0.22;
        float aa = fwidth(ce.x) + 0.012;
        float pm = smoothstep(gap-aa, gap+aa, ce.x) * smoothstep(0.05,0.45,vSpots);
        float fine = n3(vRest*90.0*vec3(1.0,0.35,1.0));
        vec3 pc = mix(cPatch, cPatch2, ce.y) * (0.82 + 0.3*n3(q*3.0));
        pc = mix(pc*1.18, pc*0.86, smoothstep(gap, gap+0.3, ce.x));
        vec3 bc = cBase * (0.9 + 0.16*n3(vRest*9.0));
        vec3 col = mix(bc, pc, pm);
        col = mix(col, vPaint.rgb, vPaint.a);
        diffuseColor.rgb = col * (0.86 + 0.28*fine);
      }`);
  };
  m.customProgramCacheKey = () => 'coat';
  return m;
}

// ---------------- giraffe ----------------
class Giraffe {
  constructor(def) {
    this.def = def;
    this.group = new THREE.Group();
    this.bones = []; this.bind = []; this.byName = {};
    const D = def, bone = (name, p) => { const b = new THREE.Bone(); b.position.copy(p); this.group.add(b); this.byName[name] = this.bones.length; this.bones.push(b); this.bind.push(p.clone()); return this.bones.length - 1; };
    const torso = bone('torso', new V3(0, (D.front.S[1] + D.hind.S[1]) / 2, 0));
    // neck
    const nb = v3(D.neck.base), nt = v3(D.neck.top), NN = D.neck.n;
    this.neck = [];
    for (let i = 0; i < NN; i++) this.neck.push(bone('n' + i, nb.clone().lerp(nt, i / NN)));
    this.neckLen = nb.distanceTo(nt) / NN;
    const head = this.head = bone('head', nt);
    const nose = this.nose = v3(D.head.nose);
    const hdir = nose.clone().sub(nt).normalize(), hup = new V3(0, hdir.z, -hdir.y);
    const hat = (along, up, side) => nt.clone().addScaledVector(hdir, along).addScaledVector(hup, up).add(new V3(side || 0, 0, 0));
    const hl = nose.distanceTo(nt), sk = D.head.skull;
    this.mouth = hat(hl * .97, -D.head.muzzle * .75);
    this.ears = [1, -1].map(s => bone('ear' + s, hat(-sk * .15, sk * .55, s * sk * .75)));
    // tail
    const ta = v3(D.tail.a), tb = v3(D.tail.b);
    this.tail = []; for (let i = 0; i < 4; i++) this.tail.push(bone('t' + i, ta.clone().lerp(tb, i / 4)));
    this.tailLen = ta.distanceTo(tb) / 4;
    // legs: LF, RF, LH, RH  (+x is the animal's left)
    this.legs = [];
    for (const [fr, s] of [[true, 1], [true, -1], [false, 1], [false, -1]]) {
      const L = fr ? D.front : D.hind, k = (fr ? 'f' : 'h') + s;
      const S = mir(L.S, s), E = mir(L.E, s), K = mir(L.K, s), F = mir(L.F, s), H = mir(L.H, s);
      this.legs.push({ front: fr, side: s, S, E, K, F, H, l1: S.distanceTo(E), l2: E.distanceTo(K), l3: K.distanceTo(F),
        u: bone('u' + k, S), m: bone('m' + k, E), c: bone('c' + k, K), f: bone('f' + k, F) });
    }

    // ----- body primitives -----
    const P = this.prims = [];
    const big = D === ADULT ? 1 : .5;
    for (const t of D.torso) P.push(t[0] === 'e' ? ellip(v3(t[1]), t[2], torso, .13 * big) : cone(v3(t[1]), v3(t[2]), t[3], t[4], torso, .14 * big));
    for (let i = 0; i < NN; i++) {
      const a = nb.clone().lerp(nt, i / NN), b = nb.clone().lerp(nt, (i + 1) / NN);
      const rr = u => lerp(D.neck.r0, D.neck.r1, Math.pow(u, .7));
      P.push(cone(a, b, rr(i / NN), rr((i + 1) / NN), this.neck[i], .07 * big, 1.18));
    }
    // head: cranium, long muzzle, lower jaw, brow ridges
    P.push(ellip(hat(hl * .12, -sk * .05), [sk * .80, sk * .95, sk * 1.05], head, .06 * big));
    P.push(cone(hat(hl * .15, 0), hat(hl * .86, -D.head.muzzle * .1), sk * .76, D.head.muzzle * .86, head, .05 * big, 1.12));
    P.push(ellip(hat(hl * .9, -D.head.muzzle * .18), [D.head.muzzle, D.head.muzzle * .92, D.head.muzzle * 1.15], head, .04 * big));
    P.push(cone(hat(hl * .1, -sk * .55), hat(hl * .84, -D.head.muzzle * .85), D.head.jaw, D.head.jaw * .55, head, .04 * big));
    for (const s of [1, -1]) {
      P.push(ellip(hat(hl * .2, sk * .45, s * sk * .55), [sk * .3, sk * .28, sk * .42], head, .04 * big));
      const h0 = hat(hl * .02, sk * .6, s * sk * .36), h1 = h0.clone().addScaledVector(hup, D.horn.len * .93).addScaledVector(hdir, -D.horn.len * .38).add(new V3(s * D.horn.len * .16, 0, 0));
      P.push(cone(h0, h1, D.horn.r * 1.1, D.horn.r * .72, head, .022 * big));
      P.push(ellip(h1, [D.horn.r, D.horn.r * .9, D.horn.r], head, .012 * big));
      (this.hornTips || (this.hornTips = [])).push(h1);
    }
    if (D === ADULT) P.push(ellip(hat(hl * .34, sk * .52), [.045, .05, .08], head, .06));
    // legs
    const R = D.r;
    for (const g of this.legs) {
      const { S, E, K, F, H } = g, s = g.side;
      if (g.front) {
        P.push(cone(S.clone().add(new V3(-.03 * s * S.x * 3, (S.y - E.y) * .55, -.02)), S, R.fu[0] * .55, R.fu[0], torso, .12 * big));
        P.push(cone(S, E, R.fu[0], R.fu[1], g.u, .10 * big));
        P.push(cone(E, K, R.fm[0], R.fm[1], g.m, .045 * big));
        P.push(ellip(K, [R.knee * .92, R.knee * 1.25, R.knee], g.c, .045 * big));
        P.push(cone(K, F, R.fc[0], R.fc[1], g.c, .03 * big));
      } else {
        P.push(cone(S, E, R.hu[0], R.hu[1], g.u, .12 * big));
        P.push(cone(E, K, R.hm[0], R.hm[1], g.m, .06 * big));
        P.push(ellip(K.clone().add(new V3(0, 0, -R.hock * .15)), [R.hock * .75, R.hock * 1.25, R.hock], g.c, .045 * big));
        P.push(cone(K, F, R.hc[0], R.hc[1], g.c, .03 * big));
      }
      P.push(ellip(F, [R.fet, R.fet * .95, R.fet * 1.08], g.f, .03 * big));
      P.push(cone(F, H.clone().add(new V3(0, D.hoof.h * .8, 0)), R.past, R.past * 1.08, g.f, .025 * big));
    }

    // tail (part of the body mesh, so it wears the coat too)
    for (let i = 0; i < 4; i++) {
      const a = ta.clone().lerp(tb, i / 4), b = ta.clone().lerp(tb, (i + 1) / 4);
      P.push(cone(a, b, lerp(D.tail.r0, D.tail.r1, i / 4), lerp(D.tail.r0, D.tail.r1, (i + 1) / 4), this.tail[i], (i ? .015 : .09) * big));
    }

    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones, this.bind.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    this.coatMat = coatMaterial(D.coat);

    // ----- skin mesh -----
    const sn = surfaceNets(P, D.voxel);
    const count = sn.pos.length / 3, paint = new Float32Array(count * 4), spots = new Float32Array(count);
    const muzzleC = new THREE.Color(D === ADULT ? 0x4b3528 : 0x5e4434), pale = new THREE.Color(D.coat.base).lerp(new THREE.Color(0xffffff), .25),
      crest = new THREE.Color(0x6b3a1c), dark = new THREE.Color(0x2a1a10);
    const p = new V3(), lc = new THREE.Color();
    for (let i = 0; i < count; i++) {
      p.fromArray(sn.pos, i * 3);
      let col = pale, a = 0, sp = 1;
      const elbow = D.front.E[1], knee = D.front.K[1];
      sp *= .18 + .82 * smooth(knee * .5, knee * 1.25, p.y);
      sp *= smooth(knee * .12, knee * .55, p.y);
      if (p.y < knee * .8) { col = pale; a = .45 * smooth(knee * .8, knee * .35, p.y); }
      const tc = D.torso[1][1], tr = D.torso[1][2];
      const belly = smooth(tc[1] - tr[1] * .45, tc[1] - tr[1] * 1.05, p.y) * smooth(elbow * .8, elbow, p.y) * smooth(tr[0] * .9, tr[0] * .4, Math.abs(p.x));
      if (belly > a) { a = belly * .75; sp *= 1 - belly * .7; }
      if (p.z < D.tail.a[2] - D.tail.r0 * .4) sp *= .3 + .7 * smooth(D.tail.b[1], D.tail.a[1], p.y) ** 3;
      // face
      const rel = p.clone().sub(nt), along = rel.dot(hdir), upc = rel.dot(hup);
      if (along > -sk * 1.2 && p.distanceTo(nt) < hl * 1.3) {
        const t = smooth(-sk, sk * .5, along);
        sp *= 1 - .7 * smooth(hl * .25, hl * .65, along);
        const mz = smooth(hl * .62, hl * .86, along);
        if (mz * t > a) { col = muzzleC; a = mz; }
        const fh = smooth(sk * .4, sk, upc) * smooth(hl * .0, hl * .25, along) * smooth(hl * .65, hl * .4, along) * .55;
        if (fh > a) { col = crest; a = fh; }
      }
      // horn tips
      for (const h of this.hornTips) { const d = p.distanceTo(h); if (d < D.horn.r * 1.9) { col = dark; a = smooth(D.horn.r * 1.9, D.horn.r * 1.1, d); } }
      lc.copy(col).convertSRGBToLinear(); paint.set([lc.r, lc.g, lc.b, a], i * 4); spots[i] = sp;
    }
    this.addSkinned(sn.pos, sn.nor, sn.idx, this.coatMat, this.weights(sn.pos), { paint: [paint, 4], spots: [spots, 1], rest: [new Float32Array(sn.pos), 3] });

    this.buildDetails(hat, hdir, hup, hl);
  }

  weights(pos) {
    const n = pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), P = this.prims;
    const beta = this.def === ADULT ? .13 : .065, ds = new Float64Array(P.length), acc = new Float64Array(this.bones.length);
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      let min = 1e9;
      for (let j = 0; j < P.length; j++) { ds[j] = P[j].f(x, y, z, P[j]); if (ds[j] < min) min = ds[j]; }
      acc.fill(0);
      for (let j = 0; j < P.length; j++) { const w = 1 - (ds[j] - min) / beta; if (w > 0) acc[P[j].bone] = Math.max(acc[P[j].bone], w * w * w); }
      let tot = 0; const top = [];
      for (let k = 0; k < 4; k++) { let b = 0; for (let j = 1; j < acc.length; j++) if (acc[j] > acc[b]) b = j; top.push([b, acc[b]]); tot += acc[b]; acc[b] = 0; }
      for (let k = 0; k < 4; k++) { si[i * 4 + k] = top[k][0]; sw[i * 4 + k] = top[k][1] / tot; }
    }
    return { si, sw };
  }

  addSkinned(pos, nor, idx, mat, w, extra) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(w.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w.sw, 4));
    if (extra) for (const k in extra) g.setAttribute(k, new THREE.BufferAttribute(extra[k][0], extra[k][1]));
    if (idx) g.setIndex(idx);
    const m = new THREE.SkinnedMesh(g, mat);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  // geometry rigidly attached to one bone, given in bind-pose space
  rigid(geo, bone, mat) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; }
    return this.addSkinned(g.attributes.position.array, g.attributes.normal.array, null, mat, { si, sw });
  }

  buildDetails(hat, hdir, hup, hl) {
    const D = this.def, sk = D.head.skull, R = rng(D.seed);
    const std = (c, r, o) => new THREE.MeshStandardMaterial(Object.assign({ color: new THREE.Color(c).convertSRGBToLinear(), roughness: r }, o));
    const hoofM = std(0x2b2119, .55), eyeM = std(0x0d0805, .08), lidM = std(D === ADULT ? 0x7a5533 : 0x94663c, .9),
      darkM = std(0x1c120b, .9), earIn = std(0xa87c66, .9, { side: THREE.DoubleSide }),
      earOut = std(new THREE.Color(D.coat.patch2).lerp(new THREE.Color(D.coat.base), .35), .95, { side: THREE.DoubleSide }),
      hairM = std(0x4a2a15, .9, { side: THREE.DoubleSide }), tuftM = std(0x17100b, .8, { side: THREE.DoubleSide });
    // hooves: cloven, sloping front wall; bottom exactly at ground level
    for (const g of this.legs) {
      const r = D.hoof.r, h = D.hoof.h;
      for (const s of [1, -1]) {
        const geo = new THREE.CylinderGeometry(r * .72, r, h, 14, 1, false, s > 0 ? 0 : Math.PI, Math.PI);
        geo.translate(0, h / 2, 0);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * .95 + s * r * .045, y, p.getZ(i) * 1.12 - y / h * r * .2); }
        geo.translate(g.H.x, g.H.y, g.H.z);
        const ni = geo.toNonIndexed(); ni.computeVertexNormals();
        this.rigid(ni, g.f, hoofM);
        // inner face of each claw
        const q = new THREE.PlaneGeometry(r * 2, h); q.rotateY(Math.PI / 2); q.translate(g.H.x + s * r * .045, g.H.y + h / 2, g.H.z);
        const qp = q.attributes.position;
        for (let i = 0; i < qp.count; i++) { const top = qp.getY(i) > h / 2; const zz = qp.getZ(i) - g.H.z; qp.setZ(i, g.H.z + zz * (top ? .78 : 1.1) - (top ? r * .2 : 0)); }
        this.rigid(q, g.f, darkM);
      }
    }
    // eyes, lids, lashes, nostrils, mouth line
    for (const s of [1, -1]) {
      const ep = hat(hl * .24, sk * .28, s * sk * .80);
      const e = new THREE.SphereGeometry(D.eye, 16, 12); e.translate(ep.x, ep.y, ep.z); this.rigid(e, this.head, eyeM);
      for (const [a0, a1, tilt] of [[0, .36, -.25], [.72, .28, .2]]) {
        const l = new THREE.SphereGeometry(D.eye * 1.14, 16, 8, 0, 6.3, Math.PI * a0, Math.PI * a1);
        l.rotateX(tilt); l.translate(ep.x, ep.y, ep.z); this.rigid(l, this.head, lidM);
      }
      for (let k = 0; k < 7; k++) {
        const u = k / 6 - .5, c = new THREE.ConeGeometry(D.eye * .07, D.eye * 1.2, 3);
        c.translate(0, D.eye * .6, 0); c.rotateZ(-s * 1.25); c.translate(ep.x + s * D.eye * .75, ep.y + D.eye * .72 - u * u * D.eye, ep.z + u * D.eye * 1.6);
        this.rigid(c, this.head, darkM);
      }
      const n = new THREE.SphereGeometry(D.head.muzzle * .2, 8, 6); n.scale(.7, 1, 1.5);
      const np = hat(hl * .99, D.head.muzzle * .2, s * D.head.muzzle * .66); n.translate(np.x, np.y, np.z); this.rigid(n, this.head, darkM);
      const t = tube(hat(hl * 1.02, -D.head.muzzle * .55, s * D.head.muzzle * .42), hat(hl * .62, -D.head.muzzle * .8, s * D.head.muzzle * .93), D.head.muzzle * .05, D.head.muzzle * .045, 6);
      t.g.applyMatrix4(t.m); this.rigid(t.g, this.head, darkM);
    }
    // horn tufts
    for (const h of this.hornTips) for (let k = 0; k < (D === ADULT ? 14 : 45); k++) {
      const c = new THREE.ConeGeometry(D.horn.r * .2, D.horn.r * (D === ADULT ? 1.1 : 2.2), 3);
      c.translate(0, D.horn.r, 0); c.rotateX((R() - .5) * 1.7); c.rotateZ((R() - .5) * 1.7); c.translate(h.x, h.y, h.z);
      this.rigid(c, this.head, darkM);
    }
    // ears: leaf-shaped cups
    [1, -1].forEach((s, i) => {
      const base = this.bind[this.ears[i]];
      const make = (scale, off) => {
        const g = new THREE.PlaneGeometry(1, 1, 8, 10), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const u = p.getX(k) * 2, t = p.getY(k) + .5;
          const w = D.ear.w * Math.sin(Math.PI * Math.pow(t * .88 + .1, .75)) * (1 - .35 * t * t) * scale;
          p.setXYZ(k, t * D.ear.len * (off ? .9 : 1), u * w, -(1 - u * u) * w * .55 + off);
        }
        g.computeVertexNormals();
        if (s < 0) g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
        g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-.15, s * .25, s * .45, 'YZX')));
        g.translate(base.x, base.y, base.z); return g;
      };
      this.rigid(make(1, 0), this.ears[i], earOut);
      this.rigid(make(.66, .006), this.ears[i], earIn);
    });
    // mane: short upright hair along the back of the neck
    const nb = v3(D.neck.base), nt = v3(D.neck.top), dir = nt.clone().sub(nb).normalize(), back = new V3(0, dir.z, -dir.y);
    const mp = [], mn = [], ray = (o) => { // march from outside toward the neck axis to find the skin
      let t = .6 * (D === ADULT ? 1 : .5);
      for (let i = 0; i < 80; i++) {
        const q = o.clone().addScaledVector(back, t); let d = 1e9;
        for (const pr of this.prims) d = Math.min(d, pr.f(q.x, q.y, q.z, pr));
        if (d < .004) break; t -= Math.max(d * .7, .003);
      }
      return o.clone().addScaledVector(back, t - .012);
    };
    const NB = D === ADULT ? 1100 : 800;
    for (let i = 0; i < NB; i++) {
      const u = i / NB * 1.0 - .02, o = nb.clone().lerp(nt, u); o.x += (R() - .5) * D.mane * .4;
      const a = ray(o), h = D.mane * (.6 + R() * .5) * (u < .1 ? .6 : 1), w = D.mane * .09;
      const tip = a.clone().addScaledVector(back, h).addScaledVector(dir, h * (R() * .5 - .05)); tip.x += (R() - .5) * D.mane * .35;
      const a0 = a.clone().addScaledVector(dir, -w), a1 = a.clone().addScaledVector(dir, w);
      mp.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, tip.x, tip.y, tip.z);
      for (let k = 0; k < 3; k++) mn.push((R() - .5) * .3 + .8 * (i % 2 ? 1 : -1), back.y * .6, back.z * .6);
    }
    this.addSkinned(mp, mn, null, hairM, this.weights(mp));
    // tuft of long black hair at the end of the tail
    const tb = v3(D.tail.b);
    const tp = [], tn = [];
    for (let i = 0; i < 700; i++) {
      const u = R() * .25, o = tb.clone(); o.y += u * D.tail.tuft * .5;
      const a = R() * 6.28, r = R() * D.tail.r1 * 1.4; o.x += Math.cos(a) * r; o.z += Math.sin(a) * r;
      const len = D.tail.tuft * (.4 + R() * .6), e = o.clone().add(new V3(Math.cos(a) * len * .16 * R(), -len, Math.sin(a) * len * .16 * R()));
      const w = D.tail.r1 * .16;
      tp.push(o.x - w, o.y, o.z, o.x + w, o.y, o.z, e.x, e.y, e.z);
      for (let k = 0; k < 3; k++) tn.push(Math.cos(a), .2, Math.sin(a));
    }
    const n = tp.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.tail[3]; sw[i * 4] = 1; }
    this.addSkinned(tp, tn, null, tuftM, { si, sw });
  }
}
