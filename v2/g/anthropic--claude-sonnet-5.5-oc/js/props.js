(function (G) {
  const V3 = THREE.Vector3;

  // ---------------------------------------------------------------- rocks
  function smoothNormals(g) {
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, map = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
      let a = map.get(k); if (!a) { a = []; map.set(k, a); } a.push(i);
    }
    map.forEach(a => {
      let x = 0, y = 0, z = 0;
      a.forEach(i => { x += n.getX(i); y += n.getY(i); z += n.getZ(i); });
      const l = Math.hypot(x, y, z) || 1;
      a.forEach(i => n.setXYZ(i, x / l, y / l, z / l));
    });
  }

  function rockGeometry(seed, flat) {
    const g = new THREE.IcosahedronGeometry(1, 3);
    const p = g.attributes.position;
    const rnd = G.rng(seed);
    const o = [rnd() * 50, rnd() * 50, rnd() * 50];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = G.noise2(x * 1.6 + o[0], y * 1.6 + z * 1.2 + o[1], 3) * 0.55 + G.noise2(x * 3.7 + o[2], z * 3.7 + y * 2.3, 4) * 0.2;
      const s = 0.72 + n;
      p.setXYZ(i, x * s, Math.max(y * s * flat, -0.35 * flat), z * s);
    }
    smoothNormals(g);
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const v = 0.8 + 0.35 * G.noise2(p.getX(i) * 5 + o[0], p.getZ(i) * 5 + p.getY(i) * 3, 9);
      const top = 0.85 + 0.25 * G.sstep(-0.2, 0.8, p.getY(i));
      const k = v * top;
      c[i * 3] = Math.pow(0.42 * k, 2.2); c[i * 3 + 1] = Math.pow(0.36 * k, 2.2); c[i * 3 + 2] = Math.pow(0.30 * k, 2.2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  }

  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });

  G.addRock = function (parent, x, z, size, seed, flat, yaw) {
    const m = new THREE.Mesh(rockGeometry(seed || 1, flat || 0.7), rockMat);
    const h = G.heightAt(x, z);
    m.scale.set(size, size, size * 0.85);
    m.rotation.y = yaw || 0;
    m.position.set(x, h + size * 0.08, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  G.buildRocks = function (parent) {
    const rnd = G.rng(5);
    const list = [
      [-6.8, -3.0, 0.7], [-7.6, -2.1, 0.45], [6.9, -2.4, 0.9], [7.6, -1.6, 0.5], [3.6, -5.6, 0.8], [-2.8, -5.8, 0.55], [-5.2, 1.4, 0.35],
      [8.8, 3.6, 0.5], [-9.5, 3.0, 0.8], [1.5, -6.4, 0.4], [10.5, -4, 1.1], [-11, -5.5, 1.3], [5.8, 0.8, 0.28]
    ];
    list.forEach((r, i) => G.addRock(parent, r[0], r[1], r[2], 10 + i, 0.55 + rnd() * 0.3, rnd() * 6));
    // pebbles
    for (let i = 0; i < 60; i++) {
      const a = rnd() * 6.28, d = 0.95 + rnd() * 0.9;
      const x = G.POND.cx + Math.cos(a) * G.POND.ax * d, z = G.POND.cz + Math.sin(a) * G.POND.az * d;
      if (z > 2.3 && x > -5 && x < 6) continue;
      G.addRock(parent, x, z, 0.05 + rnd() * 0.12, 100 + i, 0.6, rnd() * 6);
    }
  };

  // ---------------------------------------------------------------- trees
  function leafTexture() {
    const N = 256, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, N, N);
    const rnd = G.rng(31);
    const greens = ['#5d6f2a', '#6e7f33', '#4f6224', '#7d8a3a', '#586a2c'];
    for (let t = 0; t < 7; t++) {
      const x0 = rnd() * N, y0 = N * (0.55 + rnd() * 0.45), ang = -Math.PI / 2 + (rnd() - 0.5) * 1.4, len = 90 + rnd() * 80;
      ctx.strokeStyle = '#4b3b22'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x0, y0);
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
      ctx.lineTo(x1, y1); ctx.stroke();
      for (let k = 0; k < 26; k++) {
        const f = k / 26, px = x0 + (x1 - x0) * f, py = y0 + (y1 - y0) * f;
        for (const side of [-1, 1]) {
          const la = ang + side * (1.1 + rnd() * 0.3), ll = 13 * (1 - f * 0.4) + rnd() * 3;
          ctx.strokeStyle = greens[(rnd() * greens.length) | 0]; ctx.lineWidth = 3.4;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(la) * ll, py + Math.sin(la) * ll); ctx.stroke();
        }
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }

  G.buildTrees = function (parent) {
    const leafTex = leafTexture();
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
    const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.45 });
    const barkMat = new THREE.MeshStandardMaterial({ color: G.lin(0.30, 0.24, 0.18), roughness: 0.95 });
    const trees = [
      [-9.5, -6.5, 1.0, 1], [8.5, -7.8, 1.15, 2], [-17, 6, 1.2, 3], [16, 3, 0.95, 4], [22, -14, 1.3, 5], [-24, -12, 1.2, 6], [3, -17, 1.1, 7], [-3, 22, 1.0, 8], [30, 12, 1.2, 9]
    ];
    const plane = new THREE.PlaneGeometry(1, 1);
    trees.forEach(tr => {
      const [x, z, sc, seed] = tr;
      const rnd = G.rng(seed * 77);
      const grp = new THREE.Group();
      grp.position.set(x, G.heightAt(x, z) - 0.1, z);
      grp.rotation.y = rnd() * 6.28;
      grp.scale.setScalar(sc);
      const H = 4.2 + rnd() * 1.2;
      // trunk
      const trunk = G.loft([
        { p: [0, -0.3, 0], rx: 0.34, ry: 0.34 }, { p: [0, 0.6, 0.05], rx: 0.26, ry: 0.27 }, { p: [0, 1.8, 0.2], rx: 0.2, ry: 0.21 }, { p: [0, H * 0.6, 0.45], rx: 0.17, ry: 0.17 }
      ], { radial: 10, perSeg: 5, capN: 1 });
      const tm = new THREE.Mesh(trunk.geometry, barkMat);
      tm.castShadow = true; grp.add(tm);
      const tops = [];
      const nb = 4 + (rnd() * 2 | 0);
      for (let b = 0; b < nb; b++) {
        const yaw = b / nb * 6.28 + rnd();
        const reach = 2.2 + rnd() * 1.6, up = 1.4 + rnd() * 1.0;
        const br = new THREE.Group();
        br.position.set(0, H * 0.6, 0.45);
        br.rotation.y = yaw;
        const limb = G.loft([
          { p: [0, 0, 0], rx: 0.15, ry: 0.15 }, { p: [0, up * 0.5, reach * 0.35], rx: 0.11, ry: 0.11 }, { p: [0, up, reach], rx: 0.06, ry: 0.06 }
        ], { radial: 8, perSeg: 6, capN: 1 });
        const lm = new THREE.Mesh(limb.geometry, barkMat);
        lm.castShadow = true; br.add(lm);
        grp.add(br);
        const e = new V3(0, H * 0.6 + up, 0.45 + 0).add(new V3(Math.sin(yaw) * reach, 0, Math.cos(yaw) * reach));
        tops.push(e);
      }
      // canopy cards
      const count = 520;
      const im = new THREE.InstancedMesh(plane, leafMat, count);
      im.customDepthMaterial = leafDepth;
      im.castShadow = true; im.receiveShadow = true;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new V3(), p = new V3();
      const col = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const t = tops[(rnd() * tops.length) | 0];
        const a = rnd() * 6.28, d = Math.pow(rnd(), 0.7) * 2.5;
        p.set(t.x + Math.cos(a) * d, t.y + (rnd() - 0.3) * 0.7 - d * 0.08 + (1 - d / 2.5) * 0.4, t.z + Math.sin(a) * d);
        e.set(-Math.PI / 2 + (rnd() - 0.5) * 0.8, rnd() * 6.28, (rnd() - 0.5) * 0.5);
        q.setFromEuler(e);
        const k = 1.0 + rnd() * 0.9;
        s.set(k, k, k);
        m4.compose(p, q, s);
        im.setMatrixAt(i, m4);
        const sh = 0.7 + rnd() * 0.5;
        col.setRGB(sh, sh, sh * 0.95);
        im.setColorAt(i, col);
      }
      grp.add(im);
      parent.add(grp);
    });
  };

  // ---------------------------------------------------------------- grass
  G.buildGrass = function (parent, maskFn, count) {
    // blade geometry: 4 rings, double sided via duplicated reversed faces, normals point up
    const segs = 4;
    const pos = [], nor = [], col = [], idx = [];
    for (const side of [0, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs, w = 0.026 * (1 - f * 0.92);
        for (const sx of [-1, 1]) {
          pos.push(sx * w, f, f * f * 0.25);
          nor.push(0, 1, 0);
          const c = 0.55 + 0.45 * f;
          col.push(c, c, c);
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
        if (side === 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const uTime = { value: 0 };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 iP = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float sw = sin(uTime*1.5 + iP.x*0.6 + iP.z*0.45)*0.6 + sin(uTime*2.9 + iP.z*1.7 + iP.x*0.3)*0.3;
        transformed.x += sw * 0.35 * position.y * position.y;
        transformed.z += sw * 0.15 * position.y * position.y;`);
    };
    const rnd = G.rng(2024);
    const mats = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new V3(), p = new V3();
    const colors = [];
    let placed = 0, tries = 0;
    const C = [[0.80, 0.68, 0.40], [0.72, 0.62, 0.34], [0.55, 0.55, 0.26], [0.84, 0.74, 0.48], [0.46, 0.50, 0.22], [0.66, 0.52, 0.30]];
    while (placed < count && tries < count * 8) {
      tries++;
      // clumps: sample a centre and add several blades
      const R = 55;
      const cx = (rnd() * 2 - 1) * R, cz = (rnd() * 2 - 1) * R;
      const dens = maskFn(cx, cz);
      if (rnd() > dens) continue;
      const nb = 6 + (rnd() * 7 | 0);
      const ci = (rnd() * C.length) | 0;
      for (let b = 0; b < nb && placed < count; b++) {
        const x = cx + (rnd() - 0.5) * 0.35, z = cz + (rnd() - 0.5) * 0.35;
        const h = G.heightAt(x, z);
        if (h < 0.01) continue;
        p.set(x, h - 0.02, z);
        e.set((rnd() - 0.5) * 0.35, rnd() * 6.28, (rnd() - 0.5) * 0.35);
        q.setFromEuler(e);
        const hh = (0.28 + rnd() * 0.5) * (0.7 + 0.6 * dens);
        s.set(1 + rnd() * 0.8, hh, 1);
        m4.compose(p, q, s);
        mats.push(m4.clone());
        const cc = C[ci], v = 0.85 + rnd() * 0.3;
        colors.push(Math.pow(cc[0] * v, 2.2), Math.pow(cc[1] * v, 2.2), Math.pow(cc[2] * v, 2.2));
        placed++;
      }
    }
    const im = new THREE.InstancedMesh(geo, mat, placed);
    const col3 = new THREE.Color();
    for (let i = 0; i < placed; i++) {
      im.setMatrixAt(i, mats[i]);
      col3.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
      im.setColorAt(i, col3);
    }
    im.receiveShadow = true;
    im.frustumCulled = false;
    parent.add(im);
    im.userData.uTime = uTime;
    return im;
  };
})(window.G);
