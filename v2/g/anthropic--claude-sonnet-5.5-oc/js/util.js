window.G = window.G || {};
(function (G) {
  G.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.sstep = (a, b, x) => {
    const t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
  G.TAU = Math.PI * 2;

  G.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hash2(ix, iy, s) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  G.hash2 = hash2;

  G.noise2 = function (x, y, s) {
    s = s || 0;
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };

  // periodic value noise for tileable textures
  G.tnoise2 = function (x, y, px, py, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (v, p) => ((v % p) + p) % p;
    const a = hash2(m(ix, px), m(iy, py), s), b = hash2(m(ix + 1, px), m(iy, py), s);
    const c = hash2(m(ix, px), m(iy + 1, py), s), d = hash2(m(ix + 1, px), m(iy + 1, py), s);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };

  G.fbm2 = function (x, y, oct, s) {
    let v = 0, a = 0.5, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) {
      v += a * G.noise2(x * f, y * f, (s || 0) + i * 17);
      tot += a; a *= 0.5; f *= 2.03;
    }
    return v / tot;
  };

  // sRGB triplet (0..1) -> linear THREE.Color (renderer is configured for sRGB output, legacy colour mode)
  G.lin = function (r, g, b) {
    return new THREE.Color(Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2));
  };

  // Generic loft: sweeps an elliptical cross-section along a path in the YZ plane (x is lateral).
  // keys: [{p:[x,y,z], rx, ry}], returns {geometry, rings:[{p,T,X,Y,rx,ry}]}
  function cr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }
  G.sampleKeys = function (keys, perSeg) {
    const out = [];
    const n = keys.length;
    const get = (i) => keys[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n - 1; i++) {
      const k0 = get(i - 1), k1 = get(i), k2 = get(i + 1), k3 = get(i + 2);
      for (let j = 0; j < perSeg; j++) {
        const t = j / perSeg;
        out.push({
          p: [cr(k0.p[0], k1.p[0], k2.p[0], k3.p[0], t), cr(k0.p[1], k1.p[1], k2.p[1], k3.p[1], t), cr(k0.p[2], k1.p[2], k2.p[2], k3.p[2], t)],
          rx: Math.max(0.002, cr(k0.rx, k1.rx, k2.rx, k3.rx, t)),
          ry: Math.max(0.002, cr(k0.ry, k1.ry, k2.ry, k3.ry, t)),
          seg: i, t: t
        });
      }
    }
    const l = keys[n - 1];
    out.push({ p: l.p.slice(), rx: l.rx, ry: l.ry, seg: n - 2, t: 1 });
    return out;
  };

  G.loft = function (keys, opt) {
    opt = opt || {};
    const radial = opt.radial || 16;
    const perSeg = opt.perSeg || 4;
    const capN = opt.capN === undefined ? 4 : opt.capN;
    let rings = G.sampleKeys(keys, perSeg);
    const V = THREE.Vector3;
    // frames
    const lat = opt.lateral ? new V(opt.lateral[0], opt.lateral[1], opt.lateral[2]) : new V(1, 0, 0);
    rings.forEach((r, i) => {
      const a = rings[Math.max(0, i - 1)].p, b = rings[Math.min(rings.length - 1, i + 1)].p;
      r.T = new V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      r.X = lat.clone().addScaledVector(r.T, -lat.dot(r.T)).normalize();
      r.Y = new V().crossVectors(r.T, r.X).normalize();
      r.cap = false;
    });
    const mkCap = (ring, dir) => {
      const arr = [];
      const rad = (ring.rx + ring.ry) * 0.5 * (opt.capScale || 1);
      for (let k = 1; k <= capN; k++) {
        const a = (k / (capN + 0.0001)) * Math.PI / 2;
        const sc = Math.cos(a), off = Math.sin(a) * rad;
        const p = new V(ring.p[0], ring.p[1], ring.p[2]).addScaledVector(ring.T, dir * off);
        arr.push({ p: [p.x, p.y, p.z], rx: Math.max(0.0015, ring.rx * sc), ry: Math.max(0.0015, ring.ry * sc), T: ring.T, X: ring.X, Y: ring.Y, seg: ring.seg, t: ring.t, cap: true });
      }
      return arr;
    };
    if (!opt.noCapStart) rings = mkCap(rings[0], -1).reverse().concat(rings);
    if (!opt.noCapEnd) rings = rings.concat(mkCap(rings[rings.length - 1], 1));
    const nR = rings.length;
    const pos = new Float32Array(nR * (radial + 1) * 3);
    const uv = new Float32Array(nR * (radial + 1) * 2);
    let acc = 0;
    for (let i = 0; i < nR; i++) {
      const r = rings[i];
      if (i > 0) { const q = rings[i - 1].p; acc += Math.hypot(r.p[0] - q[0], r.p[1] - q[1], r.p[2] - q[2]); }
      r.s = acc;
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * Math.PI * 2;
        const c = Math.cos(th) * r.rx, s = Math.sin(th) * r.ry;
        const k = (i * (radial + 1) + j) * 3;
        pos[k] = r.p[0] + r.X.x * c + r.Y.x * s;
        pos[k + 1] = r.p[1] + r.X.y * c + r.Y.y * s;
        pos[k + 2] = r.p[2] + r.X.z * c + r.Y.z * s;
        uv[(i * (radial + 1) + j) * 2] = j / radial;
        uv[(i * (radial + 1) + j) * 2 + 1] = acc;
      }
    }
    const idx = [];
    for (let i = 0; i < nR - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // fix seam normals
    const nrm = geo.attributes.normal.array;
    for (let i = 0; i < nR; i++) {
      const a = (i * (radial + 1)) * 3, b = (i * (radial + 1) + radial) * 3;
      for (let k = 0; k < 3; k++) { const m = (nrm[a + k] + nrm[b + k]) * 0.5; nrm[a + k] = m; nrm[b + k] = m; }
    }
    return { geometry: geo, rings: rings, radial: radial };
  };

  // geometry helpers
  G.ellipsoid = function (rx, ry, rz, wseg, hseg) {
    const g = new THREE.SphereGeometry(1, wseg || 16, hseg || 12);
    g.scale(rx, ry, rz);
    return g;
  };

  G.mergeGeos = function (geos) {
    let nv = 0, ni = 0;
    geos.forEach(g => { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    geos.forEach(g => {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2);
      if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo; io += g.index.count; }
      else { for (let i = 0; i < c; i++) idx[io + i] = vo + i; io += c; }
      vo += c;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  };
})(window.G);
