/* geometry.js — parametric lofted tubes.
   A Loft is a grid of n spine samples x m ring vertices.  Vertices store their
   cross-section offset (ex, ey) once; every frame we re-evaluate them against a
   (possibly animated) spine, which is how the neck, mane and tail bend.        */
(function (G) {
  'use strict';

  var V3 = THREE.Vector3;

  /* Parallel-transport a reference "up" along a polyline of points.
     Returns { T: tangents, U: dorsal normals, R: lateral (T x U) }.           */
  function computeFrames(pts, refUp, out) {
    var n = pts.length, i;
    out = out || {};
    var T = out.T || (out.T = []), U = out.U || (out.U = []), R = out.R || (out.R = []);
    for (i = 0; i < n; i++) {
      if (!T[i]) T[i] = new V3();
      var t = T[i];
      if (i === 0) t.subVectors(pts[1], pts[0]);
      else if (i === n - 1) t.subVectors(pts[n - 1], pts[n - 2]);
      else t.subVectors(pts[i + 1], pts[i - 1]);
      if (t.lengthSq() < 1e-12) t.set(1, 0, 0);
      t.normalize();
    }
    var u = U[0] || (U[0] = new V3());
    u.copy(refUp).addScaledVector(T[0], -refUp.dot(T[0]));
    if (u.lengthSq() < 1e-10) {
      u.set(0, 0, 1).addScaledVector(T[0], -T[0].z);
      if (u.lengthSq() < 1e-10) u.set(1, 0, 0).addScaledVector(T[0], -T[0].x);
    }
    u.normalize();
    var q = computeFrames._q || (computeFrames._q = new THREE.Quaternion());
    for (i = 1; i < n; i++) {
      if (!U[i]) U[i] = new V3();
      q.setFromUnitVectors(T[i - 1], T[i]);
      U[i].copy(U[i - 1]).applyQuaternion(q);
      U[i].addScaledVector(T[i], -U[i].dot(T[i]));
      if (U[i].lengthSq() < 1e-10) U[i].copy(refUp);
      U[i].normalize();
    }
    for (i = 0; i < n; i++) {
      if (!R[i]) R[i] = new V3();
      R[i].crossVectors(T[i], U[i]).normalize();
    }
    out.length = n;
    return out;
  }

  /* ------------------------------------------------------------------ Loft -- */
  function Loft(opts) {
    this.n = opts.n;
    this.m = opts.m;
    this.uvU = opts.uvU != null ? opts.uvU : 1;
    this.uvV = opts.uvV != null ? opts.uvV : 1;
    this.capStart = !!opts.capStart;
    this.capEnd = !!opts.capEnd;
    this.refUp = opts.refUp ? opts.refUp.clone() : new V3(0, 1, 0);
    this.material = opts.material;

    var n = this.n, m = this.m, i, j;
    var count = n * m + (this.capStart ? 1 : 0) + (this.capEnd ? 1 : 0);
    this.ex = new Float32Array(n * m);
    this.ey = new Float32Array(n * m);

    for (i = 0; i < n; i++) {
      for (j = 0; j < m; j++) {
        var r = opts.radiusFn(i, j, m);
        this.ex[i * m + j] = r[0];
        this.ey[i * m + j] = r[1];
      }
    }

    var pos = new Float32Array(count * 3);
    var nor = new Float32Array(count * 3);
    var uv = new Float32Array(count * 2);
    for (i = 0; i < n; i++) {
      for (j = 0; j < m; j++) {
        var k = i * m + j;
        uv[k * 2] = (j / m) * this.uvU;
        uv[k * 2 + 1] = (i / (n - 1)) * this.uvV;
      }
    }
    var ci = n * m;
    if (this.capStart) { uv[ci * 2] = 0; uv[ci * 2 + 1] = 0; ci++; }
    if (this.capEnd) { uv[ci * 2] = 0; uv[ci * 2 + 1] = this.uvV; }

    var idx = [];
    for (i = 0; i < n - 1; i++) {
      for (j = 0; j < m; j++) {
        var j1 = (j + 1) % m;
        var a = i * m + j, b = (i + 1) * m + j, c = (i + 1) * m + j1, d = i * m + j1;
        idx.push(a, b, c, a, c, d);
      }
    }
    if (this.capStart) {
      var s = n * m;
      for (j = 0; j < m; j++) idx.push(s, j, (j + 1) % m);
    }
    if (this.capEnd) {
      var e = n * m + (this.capStart ? 1 : 0);
      var base = (n - 1) * m;
      for (j = 0; j < m; j++) idx.push(e, base + ((j + 1) % m), base + j);
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.geometry = geo;
    this.frames = { T: [], U: [], R: [] };
    this.mesh = new THREE.Mesh(geo, opts.material);
    this.mesh.castShadow = opts.castShadow !== false;
    this.mesh.receiveShadow = opts.receiveShadow !== false;
    this._spine = null;
  }

  /* spine: array of n Vector3.  frames optional (reused when several lofts
     share the same spine, e.g. neck + mane).                                  */
  Loft.prototype.update = function (spine, frames) {
    this._spine = spine;
    var f = frames || computeFrames(spine, this.refUp, this.frames);
    if (!frames) f = this.frames;
    var n = this.n, m = this.m, i, j, k = 0;
    var pos = this.geometry.attributes.position.array;
    var nor = this.geometry.attributes.normal.array;
    var T = f.T, U = f.U, R = f.R;

    for (i = 0; i < n; i++) {
      var c = spine[i], r = R[i], u = U[i];
      for (j = 0; j < m; j++, k++) {
        var ex = this.ex[k], ey = this.ey[k];
        pos[k * 3] = c.x + r.x * ex + u.x * ey;
        pos[k * 3 + 1] = c.y + r.y * ex + u.y * ey;
        pos[k * 3 + 2] = c.z + r.z * ex + u.z * ey;
      }
    }
    /* analytic normals from the grid */
    for (i = 0; i < n; i++) {
      var i0 = i > 0 ? i - 1 : 0, i1 = i < n - 1 ? i + 1 : n - 1;
      for (j = 0; j < m; j++) {
        var j0 = (j - 1 + m) % m, j1 = (j + 1) % m;
        var a = (i1 * m + j) * 3, b = (i0 * m + j) * 3;
        var c2 = (i * m + j1) * 3, d2 = (i * m + j0) * 3;
        var dix = pos[a] - pos[b], diy = pos[a + 1] - pos[b + 1], diz = pos[a + 2] - pos[b + 2];
        var djx = pos[c2] - pos[d2], djy = pos[c2 + 1] - pos[d2 + 1], djz = pos[c2 + 2] - pos[d2 + 2];
        var nx = diy * djz - diz * djy;
        var ny = diz * djx - dix * djz;
        var nz = dix * djy - diy * djx;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        k = (i * m + j) * 3;
        nor[k] = nx / len; nor[k + 1] = ny / len; nor[k + 2] = nz / len;
      }
    }
    var ci = n * m;
    if (this.capStart) {
      var t0 = T[0];
      nor[ci * 3] = -t0.x; nor[ci * 3 + 1] = -t0.y; nor[ci * 3 + 2] = -t0.z;
      pos[ci * 3] = spine[0].x; pos[ci * 3 + 1] = spine[0].y; pos[ci * 3 + 2] = spine[0].z;
      ci++;
    }
    if (this.capEnd) {
      var t1 = T[n - 1];
      nor[ci * 3] = t1.x; nor[ci * 3 + 1] = t1.y; nor[ci * 3 + 2] = t1.z;
      pos[ci * 3] = spine[n - 1].x; pos[ci * 3 + 1] = spine[n - 1].y; pos[ci * 3 + 2] = spine[n - 1].z;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.needsUpdate = true;
    if (this._static) this.geometry.computeBoundingSphere();
    return f;
  };

  /* build once from a rest spine, then never touch it again */
  Loft.prototype.freeze = function (spine) {
    this.update(spine);
    this._static = true;
    this.geometry.computeBoundingSphere();
    return this;
  };

  /* ------------------------------------------------------- 2-bone/3-bone IK -- */
  /* FABRIK in the sagittal plane.  px/py are Float64Array(n), lens Float64Array(n-1) */
  function fabrik(px, py, lens, tx, ty, iters) {
    var n = px.length, i, k;
    var total = 0;
    for (i = 0; i < n - 1; i++) total += lens[i];
    var dx = tx - px[0], dy = ty - py[0];
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > total) {
      /* unreachable: stretch the chain proportionally so the tip still lands
         on the foot — with the body-height clamp this stays under ~2 %        */
      var ux = dx / (d || 1), uy = dy / (d || 1), k = d / (total || 1);
      for (i = 0; i < n - 1; i++) {
        px[i + 1] = px[i] + ux * lens[i] * k;
        py[i + 1] = py[i] + uy * lens[i] * k;
      }
      return;
    }
    var sx = px[0], sy = py[0];
    for (k = 0; k < iters; k++) {
      px[n - 1] = tx; py[n - 1] = ty;
      for (i = n - 2; i >= 0; i--) {
        dx = px[i] - px[i + 1]; dy = py[i] - py[i + 1];
        var dd = Math.sqrt(dx * dx + dy * dy) || 1e-9;
        px[i] = px[i + 1] + (dx / dd) * lens[i];
        py[i] = py[i + 1] + (dy / dd) * lens[i];
      }
      px[0] = sx; py[0] = sy;
      for (i = 1; i < n; i++) {
        dx = px[i] - px[i - 1]; dy = py[i] - py[i - 1];
        var d2 = Math.sqrt(dx * dx + dy * dy) || 1e-9;
        px[i] = px[i - 1] + (dx / d2) * lens[i - 1];
        py[i] = py[i - 1] + (dy / d2) * lens[i - 1];
      }
    }
  }

  G.computeFrames = computeFrames;
  G.Loft = Loft;
  G.fabrik = fabrik;

})(window.G = window.G || {});
