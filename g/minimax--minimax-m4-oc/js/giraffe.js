// Assembles the giraffe: skinned body mesh, head details, mane, and per-frame pose update.
(function () {
  'use strict';
  const V3 = THREE.Vector3, Q = THREE.Quaternion;
  const srgb = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 31.7) * 43758.5453; return s - Math.floor(s); };

  function earGeometry() {
    const Len = 0.215, segU = 14, segV = 8;
    const pos = [], col = [], idx = [];
    const tan = srgb(0.66, 0.52, 0.38), dark = srgb(0.20, 0.13, 0.09);
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      const w = 0.060 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.55)), 0.85) * (1 - 0.3 * u) + 0.008 * (1 - u);
      for (let j = 0; j <= segV; j++) {
        const v = j / segV * 2 - 1;
        const cup = 0.030 * v * v * (w / 0.06) - 0.04 * u * u;
        pos.push(v * w, u * Len, cup);
        const c = mix3(tan, dark, Math.min(1, sstep(0.5, 1.0, Math.abs(v)) * 0.85 + sstep(0.72, 1.0, u) * 0.6));
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j, b = a + 1, c = a + segV + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function ossiconeGeometry() {
    const pts = [[0.042, -0.02], [0.037, 0.01], [0.032, 0.05], [0.030, 0.09], [0.034, 0.12], [0.040, 0.145], [0.036, 0.165], [0.021, 0.178], [0.0, 0.182]]
      .map((p) => new THREE.Vector2(p[0], p[1]));
    const g = new THREE.LatheGeometry(pts, 12);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    const tan = srgb(0.64, 0.50, 0.36), dark = srgb(0.13, 0.09, 0.065);
    for (let i = 0; i < pos.count; i++) {
      const c = mix3(tan, dark, sstep(0.08, 0.14, pos.getY(i)));
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  function build(opts) {
    opts = opts || {};
    const R = window.GiraffeRig, J = R.JOINTS;
    const solver = R.createSolver();
    const data = window.GiraffeSDF.build(opts.cell || 0.02);
    const root = new THREE.Group();
    root.name = 'giraffe';

    // ---- skeleton ----
    const bones = R.BONES.map((name, i) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.copy(solver.rest[i]);
      root.add(b);
      return b;
    });
    const inverses = solver.rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    const skeleton = new THREE.Skeleton(bones, inverses);
    const identity = new THREE.Matrix4();

    // ---- body ----
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(data.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(data.skinWeight, 4));
    geo.setAttribute('aRegion', new THREE.Float32BufferAttribute(data.region, 2));
    geo.setIndex(new THREE.BufferAttribute(data.index, 1));
    const body = new THREE.SkinnedMesh(geo, window.GiraffeMaterial.makeCoatMaterial());
    body.bind(skeleton, identity);
    body.frustumCulled = false;
    body.castShadow = true; body.receiveShadow = true;
    root.add(body);

    // ---- mane (skinned ridge along the dorsal neck line) ----
    {
      const pos = [], col = [], si = [], sw = [], idx = [];
      const seg = [J.neck0, J.neck1, J.neck2, J.neck3, J.neck4, J.neck5, J.head];
      const dN = new V3(0, J.neck5[1] - J.neck0[1], J.neck5[2] - J.neck0[2]).normalize();
      const dors = new V3(0, dN.z, -dN.y); // perpendicular, pointing up/back
      const a = new V3(), p = new V3();
      const base = srgb(0.34, 0.17, 0.08), tip = srgb(0.07, 0.045, 0.03);
      let n = 0;
      for (let t = -0.9; t <= 6.02; t += 0.15) {
        const i0 = Math.max(0, Math.min(5, Math.floor(t)));
        const f = t - i0;
        a.set(0, seg[i0][1] + (seg[i0 + 1][1] - seg[i0][1]) * f, seg[i0][2] + (seg[i0 + 1][2] - seg[i0][2]) * f);
        if (t < 0) a.addScaledVector(dN, t * 0.43);
        let lo = 0.05, hi = 0.8;
        for (let it = 0; it < 22; it++) {
          const mid = (lo + hi) / 2;
          p.copy(a).addScaledVector(dors, mid);
          if (data.sdf(p.x, p.y, p.z) < 0) lo = mid; else hi = mid;
        }
        const r = lo;
        const h = (0.085 - 0.035 * (t + 0.9) / 6.9) * (0.72 + 0.5 * hash(n));
        const wdt = 0.024 * (1 - 0.35 * (t + 0.9) / 6.9);
        const bx = p.x, by = a.y + dors.y * (r - 0.02), bz = a.z + dors.z * (r - 0.02);
        const ty = a.y + dors.y * (r + h), tz = a.z + dors.z * (r + h);
        pos.push(wdt, by, bz, 0, ty, tz, -wdt, by, bz);
        col.push(base[0], base[1], base[2], tip[0], tip[1], tip[2], base[0], base[1], base[2]);
        // skin: neck bone i0 blended into the next one near the joint
        const tt = Math.max(0, Math.min(5, t - 0.5)), bi = Math.floor(tt), bf = sstep(0, 1, tt - bi);
        const b0 = solver.idx['neck' + bi], b1 = solver.idx['neck' + Math.min(5, bi + 1)];
        for (let k = 0; k < 3; k++) { si.push(b0, b1, 0, 0); sw.push(1 - bf, bf, 0, 0); }
        if (n > 0) {
          const o = (n - 1) * 3;
          idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5);
        }
        n++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mane = new THREE.SkinnedMesh(g, window.GiraffeMaterial.makeVertexColorMaterial({ roughness: 0.95, doubleSide: true }));
      mane.bind(skeleton, identity);
      mane.frustumCulled = false; mane.castShadow = true;
      root.add(mane);
    }

    // ---- head details (rigid, children of the head bone) ----
    const headBone = bones[solver.idx.head];
    const hr = solver.rest[solver.idx.head];
    const H = R.HEAD, hp = R.headPoint;
    const rel = (x, y, z) => new V3(x - hr.x, y - hr.y, z - hr.z);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0d0806, roughness: 0.1, metalness: 0.0 });
    const earMat = window.GiraffeMaterial.makeVertexColorMaterial({ roughness: 0.85, doubleSide: true, backColor: 0x8a6a4c });
    const ossMat = window.GiraffeMaterial.makeVertexColorMaterial({ roughness: 0.8 });
    const earGeo = earGeometry(), ossGeo = ossiconeGeometry();
    const m4 = new THREE.Matrix4();
    const ears = [];
    for (const s of [1, -1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 20, 14), eyeMat);
      eye.position.copy(rel(H.eye[0] * s, H.eye[1], H.eye[2]));
      eye.scale.set(0.75, 1, 1.1);
      headBone.add(eye);
      // ear
      const d = new V3(0.90 * s, 0.16, -0.40).normalize();
      const nrm = new V3(0.25 * s, -0.12, 0.96);
      nrm.addScaledVector(d, -nrm.dot(d)).normalize();
      const w = new V3().crossVectors(d, nrm);
      const e = hp(0.03, 0.02, 0.125 * s);
      m4.makeBasis(w, d, nrm);
      const pivot = new THREE.Group();
      pivot.position.copy(rel(e[0], e[1], e[2]));
      pivot.quaternion.setFromRotationMatrix(m4);
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.castShadow = true;
      pivot.add(ear);
      headBone.add(pivot);
      ears.push({ pivot, base: pivot.quaternion.clone(), t0: -10 - 3 * s, period: 4 + 2 * s });
      // ossicone
      const od = new V3(0.13 * s, 0.97, -0.21).normalize();
      const oq = new Q().setFromUnitVectors(new V3(0, 1, 0), od);
      const oss = new THREE.Mesh(ossGeo, ossMat);
      { const e = hp(0.05, 0.125, 0.058 * s); oss.position.copy(rel(e[0], e[1], e[2])); }
      oss.quaternion.copy(oq);
      oss.castShadow = true;
      headBone.add(oss);
    }

    // ---- animation ----
    const pos = bones.map(() => new V3()), quat = bones.map(() => new Q());
    const Zax = new V3(0, 0, 1), Yax = new V3(0, 1, 0);
    const qe = new Q();
    function update(phase, time) {
      // occasional ear flicks
      for (const e of ears) {
        const dt = time - e.t0;
        if (dt > e.period) { e.t0 = time; e.period = 3.5 + 4 * hash(time * 1.31 + e.base.x); }
        const k = dt >= 0 && dt < 0.45 ? Math.sin(Math.PI * dt / 0.45) : 0;
        e.pivot.quaternion.copy(e.base).multiply(qe.setFromAxisAngle(Zax, 0.42 * k)).multiply(qe.setFromAxisAngle(Yax, 0.3 * k));
      }
      solver.solve(phase, time, pos, quat);
      for (let i = 0; i < bones.length; i++) {
        bones[i].position.copy(pos[i]);
        bones[i].quaternion.copy(quat[i]);
      }
    }
    update(0, 0);
    return { root, update, bones, solver, stats: { verts: data.position.length / 3, tris: data.index.length / 3 } };
  }

  window.Giraffe = { build };
})();
