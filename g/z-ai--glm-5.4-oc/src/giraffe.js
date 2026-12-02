// giraffe.js — procedural skinned giraffe: lofted body/neck/head/legs, skin weights, materials, eyes.
window.G = window.G || {};
(function (G) {
  'use strict';
  var V3 = THREE.Vector3, rad = Math.PI / 180;

  function Builder() { this.g = {}; }
  Builder.prototype.grp = function (m) { return this.g[m] || (this.g[m] = { p: [], n: [], uv: [], si: [], sw: [], mk: [], ix: [] }); };
  // secs: {c:[x,y,z], u:[..], v:[..], a, bT, bB, exp, w:fn(theta)->[[bi,w],..], mask:fn(theta)->0..1, uv: {su, sv}}
  Builder.prototype.tube = function (m, secs, radial, caps) {
    var G0 = this.grp(m), base = G0.p.length / 3, u = new V3(), v = new V3(), c = new V3(), e;
    var cum = 0, prev = new V3();
    var period = 0;
    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      c.set(s.c[0], s.c[1], s.c[2]); u.set(s.u[0], s.u[1], s.u[2]); v.set(s.v[0], s.v[1], s.v[2]);
      if (i > 0) cum += c.distanceTo(prev); prev.copy(c);
      if (i === 0) period = Math.max(1, Math.round(2 * Math.PI * Math.max(s.a, s.bT) * s.uv.sv));
      for (var j = 0; j <= radial; j++) {
        var th = j / radial * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th), ex = s.exp || 2;
        var fx = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / ex), fy = Math.sign(st) * Math.pow(Math.abs(st), 2 / ex);
        var b = st < 0 ? s.bB : s.bT;
        var px = c.x + s.a * fx * u.x + b * fy * v.x, py = c.y + s.a * fx * u.y + b * fy * v.y, pz = c.z + s.a * fx * u.z + b * fy * v.z;
        var nx = (ct / s.a) * u.x + (st / b) * v.x, ny = (ct / s.a) * u.y + (st / b) * v.y, nz = (ct / s.a) * u.z + (st / b) * v.z;
        var nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        G0.p.push(px, py, pz); G0.n.push(nx * nl, ny * nl, nz * nl);
        G0.uv.push(cum * s.uv.su, j / radial * period);
        var w = s.w(th), acc = 0;
        for (var k = 0; k < 4; k++) { if (k < w.length) { G0.si.push(w[k][0]); var ww = G.clamp(w[k][1], 0, 1); acc += ww; G0.sw.push(ww); } else { G0.si.push(0); G0.sw.push(0); } }
        G0.mk.push(s.mask ? s.mask(th) : 1);
      }
      if (i > 0) for (var j2 = 0; j2 < radial; j2++) {
        var a0 = base + (i - 1) * (radial + 1) + j2, a1 = a0 + radial + 1;
        G0.ix.push(a0, a0 + 1, a1, a0 + 1, a1 + 1, a1);
      }
      if (i === 0 && caps && caps[0]) this.cap(G0, base, radial, true);
      if (i === secs.length - 1 && caps && caps[1]) this.cap(G0, base + i * (radial + 1), radial, false);
    }
    this.lastEnd = base + (secs.length - 1) * (radial + 1);
  };
  Builder.prototype.cap = function (G0, ringStart, radial, flip) {
    var ci = G0.p.length / 3, cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0;
    for (var j = 0; j < radial; j++) { cx += G0.p[(ringStart + j) * 3]; cy += G0.p[(ringStart + j) * 3 + 1]; cz += G0.p[(ringStart + j) * 3 + 2]; nx += G0.n[(ringStart + j) * 3]; ny += G0.n[(ringStart + j) * 3 + 1]; nz += G0.n[(ringStart + j) * 3 + 2]; }
    cx /= radial; cy /= radial; cz /= radial;
    var nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    G0.p.push(cx, cy, cz); G0.n.push(nx * nl, ny * nl, nz * nl); G0.uv.push(0, 0);
    G0.si.push(G0.si[ringStart * 4], 0, 0, 0); G0.sw.push(1, 0, 0, 0); G0.mk.push(G0.mk[ringStart]);
    for (var j = 0; j < radial; j++) { var a = ringStart + j, b = ringStart + j + 1; if (flip) G0.ix.push(ci, b, a); else G0.ix.push(ci, a, b); }
  };
  Builder.prototype.sphere = function (m, c, r, w, mask) {
    var G0 = this.grp(m), base = G0.p.length / 3, N = 8;
    for (var i = 0; i <= N; i++) for (var j = 0; j <= N * 2; j++) {
      var ph = i / N * Math.PI, th = j / (N * 2) * Math.PI * 2, sp = Math.sin(ph);
      var nx = sp * Math.cos(th), ny = Math.cos(ph), nz = sp * Math.sin(th);
      G0.p.push(c[0] + r * nx, c[1] + r * ny, c[2] + r * nz); G0.n.push(nx, ny, nz); G0.uv.push(th / (2 * Math.PI) * 0.1, ph / Math.PI * 0.1);
      G0.si.push(w[0], 0, 0, 0); G0.sw.push(w[1], 0, 0, 0); G0.mk.push(mask == null ? 1 : mask);
    }
    for (var i2 = 0; i2 < N; i2++) for (var j2 = 0; j2 < N * 2; j2++) { var a = base + i2 * (N * 2 + 1) + j2, b = a + N * 2 + 1; G0.ix.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  Builder.prototype.build = function () {
    var pos = [], nor = [], uv = [], si = [], sw = [], mk = [], ix = [], geo = new THREE.BufferGeometry();
    var mats = Object.keys(this.g).map(Number).sort(function (a, b) { return a - b; }), offset = 0;
    mats.forEach(function (m) {
      var G0 = this.g[m], start = offset; offset += G0.ix.length;
      Array.prototype.push.apply(pos, G0.p); Array.prototype.push.apply(nor, G0.n); Array.prototype.push.apply(uv, G0.uv);
      Array.prototype.push.apply(si, G0.si); Array.prototype.push.apply(sw, G0.sw); Array.prototype.push.apply(mk, G0.mk);
      var vbase = this._vcount || 0; this._vcount = vbase + G0.p.length / 3;
      for (var i = 0; i < G0.ix.length; i++) ix.push(G0.ix[i] + vbase);
      geo.addGroup(start, G0.ix.length, m);
    }, this);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.setAttribute('patchMask', new THREE.Float32BufferAttribute(mk, 1));
    geo.setIndex(ix);
    return geo;
  };

  function skinMaterial(map, fur) {
    var m = new THREE.MeshStandardMaterial({ map: map, bumpMap: fur, bumpScale: 0.004, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float patchMask; varying float vPatchMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatchMask = patchMask;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPatchMask;')
        .replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor *= mix(vec3(0.93, 0.88, 0.78), sampledDiffuseColor.rgb, vPatchMask);');
    };
    return m;
  }

  // sections helper: interpolate a table of rows with a Catmull-Rom spline on parameter s in [0,1]
  function spline(rows, n, fn) {
    var out = [], m = rows.length - 1;
    function cm(p0, p1, p2, p3, t) { var t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
    for (var i = 0; i <= n; i++) {
      var s = i / n, f = s * m, k = Math.min(Math.floor(f), m - 1), t = f - k;
      var vals = rows[0].map(function (_, c) { return cm(rows[Math.max(k - 1, 0)][c], rows[k][c], rows[k + 1][c], rows[Math.min(k + 2, m)][c], t); });
      out.push(fn(vals, s));
    }
    return out;
  }

  G.buildGiraffe = function (rig, tex) {
    var bones = rig.bones, names = Object.keys(bones), idx = {};
    names.forEach(function (n, i) { idx[n] = i; });
    var B = new Builder(), Z = [0, 0, 1], Y = [0, 1, 0], X = [1, 0, 0];
    function W(a, wa, b, wb) { return function () { return b == null ? [[a, wa]] : [[a, wa], [b, wb]]; }; }
    function Wf(fn) { return function (th) { return fn(th); }; }
    var UB = { su: 1 / 2.0, sv: 1 / 2.0 }, UF = { su: 1 / 1.0, sv: 1 / 1.0 }, UH = { su: 4, sv: 4 };
    // ---- torso
    var torso = [[-1.08, 2.62, 2.40, 0.08], [-1.0, 2.74, 2.25, 0.22], [-0.85, 2.80, 2.10, 0.34], [-0.6, 2.84, 2.00, 0.42], [-0.3, 2.88, 1.95, 0.45], [0.0, 2.92, 1.92, 0.46], [0.3, 2.97, 1.90, 0.46], [0.6, 3.03, 1.90, 0.45], [0.85, 3.08, 1.95, 0.42], [1.05, 3.05, 2.05, 0.36], [1.2, 2.95, 2.25, 0.26], [1.3, 2.85, 2.5, 0.10]];
    B.tube(0, spline(torso, 28, function (v) { return { c: [v[0], (v[1] + v[2]) / 2, 0], u: Z, v: Y, a: v[3], bT: (v[1] - v[2]) / 2, bB: (v[1] - v[2]) / 2, exp: 2.2,
      w: Wf(function () { var wc = G.smoothstep(-0.35, 0.45, v[0]); return [[idx.chest, wc], [idx.root, 1 - wc]]; }),
      mask: function (th) { return G.smoothstep(-0.75, -0.3, Math.sin(th)); }, uv: UB }; }), 36, [true, false]);
    // ---- neck
    var nd = [Math.cos(56 * rad), Math.sin(56 * rad), 0], nv = [-Math.sin(56 * rad), Math.cos(56 * rad), 0];
    var neckRows = [[0.40, 0.47], [0.34, 0.39], [0.28, 0.31], [0.235, 0.26], [0.19, 0.21], [0.18, 0.20]];
    var neckS = [-0.06, 0.1, 0.3, 0.5, 0.7, 0.88, 1.0];
    var neckSecs = [];
    for (var i = 0; i <= 24; i++) {
      let s = -0.06 + 1.06 * i / 24, f = s * 5, k = G.clamp(Math.floor(f), 0, 4), t = f - k;
      var a = G.lerp(neckRows[k][0], neckRows[k + 1][0], t), b = G.lerp(neckRows[k][1], neckRows[k + 1][1], t);
      var cx = 0.92 + s * 2.1 * nd[0], cy = 2.86 + s * 2.1 * nd[1];
      neckSecs.push({ c: [cx, cy, 0], u: Z, v: nv, a: a, bT: b, bB: b, exp: 2.1, uv: UB,
        w: Wf(function () { var q = G.clamp(s, 0, 1) * 4 - 0.5; var i0 = Math.floor(q), fr = q - i0; var bi = Math.max(i0, 0), bj = Math.min(i0 + 1, 3);
          var wB = [0, 0, 0, 0]; if (bi >= 0 && bj < 4 && bj !== bi) { wB[bi] += 1 - fr; wB[bj] += fr; } else if (bi >= 0) wB[bi] += 1;
          var out = []; wB.forEach(function (wv, n) { if (wv > 0) out.push([idx['neck' + (n + 1)], wv]); });
          var wc = 1 - G.smoothstep(0.0, 0.18, s); if (wc > 0) out = out.map(function (e) { return [e[0], e[1] * (1 - wc)]; }).concat([[idx.chest, wc]]);
          return out; }),
        mask: function (th) { return G.lerp(0.4, 1, G.smoothstep(-0.7, -0.1, Math.sin(th))); } });
    }
    B.tube(0, neckSecs, 28, null);
    // ---- head
    var hd = [Math.cos(-34 * rad), Math.sin(-34 * rad), 0], hv = [-Math.sin(-34 * rad), Math.cos(-34 * rad), 0];
    var headRows = [[-0.12, 0.16, 0.15, 0.16], [0.0, 0.17, 0.16, 0.17], [0.12, 0.20, 0.19, 0.17], [0.3, 0.185, 0.17, 0.15], [0.45, 0.165, 0.14, 0.14], [0.65, 0.135, 0.115, 0.115], [0.85, 0.105, 0.09, 0.095], [1.0, 0.07, 0.065, 0.075], [1.06, 0.02, 0.02, 0.02]];
    B.tube(1, spline(headRows, 20, function (v) { return { c: [2.09 + v[0] * 0.62 * hd[0], 4.60 + v[0] * 0.62 * hd[1], 0], u: Z, v: hv, a: v[1], bT: v[2], bB: v[3], exp: 2.5, uv: UF, w: W(idx.head, 1) }; }), 28, [false, true]);
    // ---- legs
    rig.legs.forEach(function (leg) {
      var front = leg.up.name.indexOf('front') === 0, zs = front ? 0.30 : 0.28, sgn = leg.up.name.indexOf('L') > 0 ? 1 : -1;
      var hp = rig.rest[leg.up.name], kn = rig.rest[leg.lo.name], an = rig.rest[leg.ft.name];
      var rows = front ? [[2.42, 0.17, 0.21], [2.2, 0.165, 0.2], [1.8, 0.135, 0.16], [1.4, 0.11, 0.125], [kn.y, 0.10, 0.11], [1.0, 0.085, 0.09], [0.65, 0.075, 0.085], [an.y, 0.07, 0.08], [0.14, 0.08, 0.09], [0.1, 0.085, 0.095]]
        : [[2.35, 0.24, 0.28], [2.15, 0.235, 0.27], [1.85, 0.19, 0.23], [1.5, 0.15, 0.18], [kn.y, 0.13, 0.15], [1.0, 0.105, 0.12], [0.65, 0.085, 0.095], [an.y, 0.075, 0.085], [0.14, 0.08, 0.09], [0.1, 0.085, 0.095]];
      var torsoBone = front ? idx.chest : idx.root;
      B.tube(1, spline(rows, 22, function (v) {
        var y = v[0];
        // weights: torso near the top, upper between hip and knee, lower below the knee, foot near the ankle
        var w = Wf(function () {
          var wT = G.smoothstep(1.45, 1.95, y);
          var upW = G.smoothstep(kn.y - 0.2, kn.y + 0.2, y), ftW = 1 - G.smoothstep(an.y - 0.05, an.y + 0.22, y);
          var out2 = [];
          if (wT > 0.001) out2.push([torsoBone, wT]);
          if (upW * (1 - wT) > 0.001) out2.push([idx[leg.up.name], upW * (1 - wT)]);
          if ((1 - upW) * (1 - ftW) * (1 - wT) > 0.001) out2.push([idx[leg.lo.name], (1 - upW) * (1 - ftW) * (1 - wT)]);
          if ((1 - upW) * ftW * (1 - wT) > 0.001) out2.push([idx[leg.ft.name], (1 - upW) * ftW * (1 - wT)]);
          return out2;
        });
        var msk = function (th) { var inner = Math.sin(th) * sgn; return inner > 0 ? G.lerp(0.35, 1, G.smoothstep(1.4, 2.0, y)) : 1; };
        return { c: [hp.x, y, zs * sgn], u: Z, v: X, a: v[1], bT: v[2], bB: v[2], exp: 2.0, uv: UF, w: w, mask: msk };
      }), 20, [false, false]);
      // hoof
      
      B.tube(2, [{ c: [hp.x, 0.1, zs * sgn], u: Z, v: X, a: 0.08, bT: 0.088, bB: 0.088, uv: UH, w: W(idx[leg.ft.name], 1) }, { c: [hp.x + 0.008, 0.03, zs * sgn], u: Z, v: X, a: 0.078, bT: 0.086, bB: 0.086, uv: UH, w: W(idx[leg.ft.name], 1) }, { c: [hp.x + 0.008, 0.0, zs * sgn], u: Z, v: X, a: 0.07, bT: 0.078, bB: 0.078, uv: UH, w: W(idx[leg.ft.name], 1) }], 20, [false, true]);
    });
    // ---- mane: a short crest on the withers, then along the neck top (sits on the actual neck radius)
    function neckB(s) { var k = G.clamp(Math.floor(s * 5), 0, 4), t = s * 5 - k; return G.lerp(neckRows[k][1], neckRows[k + 1][1], t); }
    var maneSecs = [];
    for (var wi = 0; wi <= 6; wi++) { var wt = wi / 6;
      maneSecs.push({ c: [G.lerp(0.25, 0.62, wt), G.lerp(2.93, 3.12, wt) + 0.01, 0], u: Z, v: Y, a: 0.045, bT: 0.055, bB: 0.03, exp: 1.5, uv: UF, w: W(idx.chest, 1) }); }
    for (var mi = 0; mi <= 16; mi++) {
      let s = -0.02 + 0.97 * mi / 16;
      var cx = 0.92 + s * 2.1 * nd[0], cy = 2.86 + s * 2.1 * nd[1], bb = neckB(s) + 0.012;
      maneSecs.push({ c: [cx + bb * nv[0], cy + bb * nv[1], 0], u: Z, v: nv, a: 0.04, bT: 0.045, bB: 0.03, exp: 1.5, uv: UF,
        w: Wf(function () { var q = G.clamp(s, 0, 1) * 4 - 0.5; var i0 = Math.floor(q), fr = q - i0; var bi = Math.max(i0, 0), bj = Math.min(i0 + 1, 3);
          return [[idx["neck" + (bi + 1)], 1 - fr], [idx["neck" + (bj + 1)], fr]]; }) });
    }
    B.tube(3, maneSecs, 10, [true, false]);
    // ---- ossicones (skin base + dark tuft)
    [-1, 1].forEach(function (sg) {
      var bx = 2.283, by = 4.70;
      B.tube(1, [{ c: [bx, by - 0.02, 0.065 * sg], u: Z, v: X, a: 0.03, bT: 0.03, bB: 0.03, uv: UH, w: W(idx.head, 1) }, { c: [bx - 0.03, by + 0.1, 0.07 * sg], u: Z, v: X, a: 0.022, bT: 0.022, bB: 0.022, uv: UH, w: W(idx.head, 1) }], 10, [true, false]);
      B.sphere(3, [bx - 0.04, by + 0.14, 0.07 * sg], 0.03, [idx.head, 1]);
    });
    B.sphere(3, [2.62, 4.245, 0], 0.052, [idx.head, 1]); // dark muzzle tip
    // ---- ears (flattened loft)
    [-1, 1].forEach(function (sg) {
      var earBone = sg > 0 ? 'earL' : 'earR';
      var base = rig.rest[earBone], dir = new V3(-0.28, 0.42, 0.86 * sg).normalize(), eU = new V3(0, 0, 1).cross(dir).normalize(), eV = dir.clone().cross(eU).normalize();
      var es = [];
      [[0, 0.03, 0.016], [0.3, 0.08, 0.014], [0.6, 0.085, 0.011], [0.85, 0.05, 0.006], [1, 0.006, 0.003]].forEach(function (r) {
        var c = base.clone().addScaledVector(dir, r[0] * 0.23);
        es.push({ c: [c.x, c.y, c.z], u: [eU.x, eU.y, eU.z], v: [eV.x, eV.y, eV.z], a: r[1], bT: r[2], bB: r[2], exp: 1.8, uv: UH, w: W(idx[earBone], 1) });
      });
      B.tube(1, es, 12, [true, true]);
    });
    // ---- tail
    var tSecs = [];
    for (var ti = 0; ti <= 12; ti++) {
      var tt = ti / 12, ty = 2.76 - tt * 0.9, tx = -1.02 - 0.07 * tt;
      let seg = Math.min(Math.floor(tt * 3), 2), fr = tt * 3 - seg;
      tSecs.push({ c: [tx, ty, 0], u: Z, v: X, a: 0.035 - 0.012 * tt, bT: 0.035 - 0.012 * tt, bB: 0.035 - 0.012 * tt, exp: 2, uv: UH,
        w: Wf(function () { var out = []; var a = 'tail' + (seg + 1), b = 'tail' + (Math.min(seg + 1, 2) + 1); if (seg < 2) { out.push([idx[a], 1 - fr * 0.5], [idx[b], fr * 0.5]); } else out.push([idx.tail3, 1]); return out; }) });
    }
    B.tube(1, tSecs, 10, [false, false]);
    var tuft = [];
    [[1.9, 0.03], [1.8, 0.07], [1.68, 0.08], [1.56, 0.05], [1.5, 0.0]].forEach(function (r) { tuft.push({ c: [-1.09, r[0], 0], u: Z, v: X, a: r[1], bT: r[1], bB: r[1], exp: 1.5, uv: UH, w: W(idx.tail3, 1) }); });
    B.tube(3, tuft, 12, [true, true]);
    var geo = B.build();
    var mats = [skinMaterial(tex.body, tex.fur), skinMaterial(tex.fine, tex.fur), new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.55, metalness: 0, bumpMap: tex.fur, bumpScale: 0.01 }), new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 1, metalness: 0 })];
    var mesh = new THREE.SkinnedMesh(geo, mats);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    var skeleton = new THREE.Skeleton(names.map(function (n) { return bones[n]; }));
    mesh.add(rig.root);
    rig.setGroup(mesh); mesh.bind(skeleton);
    // eyes & eyelids (rigid, attached to head bone)
    var eyes = [];
    var headBone = rig.bones.head, inv = new THREE.Matrix4().copy(headBone.matrixWorld).invert();
    [-1, 1].forEach(function (sg) {
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 18, 12), new THREE.MeshStandardMaterial({ color: 0x17100b, roughness: 0.25, metalness: 0.05 }));
      eye.position.set(2.27, 4.51, 0.165 * sg).applyMatrix4(inv); eye.castShadow = false;
      headBone.add(eye); eyes.push(eye);
      var lid = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a1a0f, roughness: 0.9 }));
      lid.position.copy(eye.position); lid.rotation.set(Math.PI * 0.5, 0, 0); lid.scale.set(1, 0.45, 1);
      headBone.add(lid); lids.push(lid);
    });
    return { mesh: mesh, eyes: eyes, lids: lids, triangles: ixCount(geo) };
  };
  var lids = [];
  function ixCount(geo) { return geo.index.count / 3; }
})(window.G);
