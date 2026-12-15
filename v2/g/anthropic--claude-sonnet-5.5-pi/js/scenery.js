// Grass, reeds, rocks, acacia trees
(function () {
  const G = window.G;
  const V = THREE.Vector3;
  const { clamp, sstep, fbm, vnoise } = G;

  // distance-to-trail field (both animal paths)
  let trail = null;
  G.trailDist = function (x, z) {
    if (!trail) {
      const x0 = -16, z0 = -12, cs = 0.4, nx = 80, nz = 60;
      const d = new Float32Array(nx * nz).fill(99);
      for (const P of [G.story.mp, G.story.cp]) {
        for (let k = 0; k < P.N; k += 3) {
          const ix = Math.round((P.x[k] - x0) / cs), iz = Math.round((P.z[k] - z0) / cs);
          for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) {
            const i = ix + a, j = iz + b; if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
            const dd = Math.hypot(x0 + i * cs - P.x[k], z0 + j * cs - P.z[k]);
            if (dd < d[j * nx + i]) d[j * nx + i] = dd;
          }
        }
      }
      trail = { d, x0, z0, cs, nx, nz };
    }
    const i = Math.round((x - trail.x0) / trail.cs), j = Math.round((z - trail.z0) / trail.cs);
    if (i < 0 || j < 0 || i >= trail.nx || j >= trail.nz) return 99;
    return trail.d[j * trail.nx + i];
  };

  function bladeGeometry(segs, width, taper) {
    const pos = [], col = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const y = i / segs, w = width * (1 - y * taper) * 0.5, bend = y * y * 0.18;
      pos.push(-w, y, bend, w, y, bend);
      const c = 0.45 + 0.55 * y;
      col.push(c * 0.8, c * 0.85, c * 0.7, c * 0.8, c * 0.85, c * 0.7);
    }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function windMaterial(amp) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const U = { uTime: { value: 0 } };
    mat.userData.U = U;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          float ph = dot(ip, vec2(0.45, 0.31));
          float W = 6.2831853/20.0;
          float sw = sin(uTime*W*5.0 + ph) * 0.6 + sin(uTime*W*11.0 + ph*1.7) * 0.25;
          transformed.x += sw * ${amp.toFixed(3)} * position.y * position.y;
          transformed.z += cos(uTime*W*7.0 + ph*1.3) * ${(amp * 0.5).toFixed(3)} * position.y * position.y;`)
        ;
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
    };
    mat.customProgramCacheKey = () => 'wind' + amp;
    return mat;
  }

  function squashedRock(rnd, seed) {
    const g = new THREE.IcosahedronGeometry(1, 3);
    const p = g.attributes.position, v = new V();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = G.fbm(v.x * 1.3 + seed, v.y * 1.3 + v.z * 0.7, 3, 5) - 0.5;
      const r = 1 + n * 0.9;
      p.setXYZ(i, v.x * r, Math.max(v.y * r * 0.62, -0.25), v.z * r * 0.85);
    }
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    const g2 = THREE.BufferGeometryUtils.mergeVertices(g, 1e-4);
    g2.computeVertexNormals();
    return g2;
  }

  function acacia(rnd) {
    const grp = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.12, 0.085, 0.06), roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, flatShading: false });
    const H = 4.6 + rnd() * 1.6;
    // trunk with two forks
    function limb(p0, p1, r0, r1) {
      const len = p0.distanceTo(p1);
      const g = new THREE.CylinderGeometry(r1, r0, len, 7, 3); g.translate(0, len / 2, 0);
      const m = new THREE.Mesh(g, trunkMat);
      m.position.copy(p0); m.quaternion.setFromUnitVectors(new V(0, 1, 0), new V().subVectors(p1, p0).normalize());
      m.castShadow = true; grp.add(m);
    }
    const base = new V(0, -0.2, 0), fork = new V((rnd() - 0.5) * 0.8, H * 0.55, (rnd() - 0.5) * 0.8);
    limb(base, fork, 0.28, 0.17);
    const tops = [];
    const nb = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < nb; i++) {
      const a = i / nb * Math.PI * 2 + rnd();
      const top = new V(fork.x + Math.cos(a) * (1.8 + rnd()), H + rnd() * 0.8, fork.z + Math.sin(a) * (1.8 + rnd()));
      limb(fork, top, 0.15, 0.06); tops.push(top);
      for (let j = 0; j < 2; j++) {
        const t2 = new V(top.x + (rnd() - 0.5) * 3, top.y + 0.2 + rnd() * 0.5, top.z + (rnd() - 0.5) * 3);
        limb(top, t2, 0.06, 0.03); tops.push(t2);
      }
    }
    // flat umbrella canopy: many squashed lumps
    const geos = [];
    for (const top of tops) {
      const cnt = 4;
      for (let k = 0; k < cnt; k++) {
        let g = new THREE.IcosahedronGeometry(1, 3);
        g.deleteAttribute('uv'); g.deleteAttribute('normal');
        g = THREE.BufferGeometryUtils.mergeVertices(g, 1e-4);
        const p = g.attributes.position, v = new V();
        const sx = 1.6 + rnd() * 1.3, sy = 0.42 + rnd() * 0.22, sz = sx * (0.8 + rnd() * 0.4);
        const ox = top.x + (rnd() - 0.5) * 2.6, oy = top.y + 0.2 + rnd() * 0.4, oz = top.z + (rnd() - 0.5) * 2.6;
        const col = [];
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i);
          const n = G.fbm(v.x * 2.5 + ox, v.y * 2.5 + v.z * 2.5 + oz, 3, 9) - 0.5;
          const r = 1 + n * 0.7;
          const x = ox + v.x * sx * r, y = oy + v.y * sy * r, z = oz + v.z * sz * r;
          p.setXYZ(i, x, y, z);
          const lt = clamp(0.5 + v.y * 0.5 + n * 0.8, 0, 1);
          col.push(0.05 + 0.10 * lt, 0.11 + 0.17 * lt, 0.025 + 0.04 * lt);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        geos.push(g);
      }
    }
    const merged = THREE.BufferGeometryUtils.mergeGeometries(geos);
    const canopy = new THREE.Mesh(merged, leafMat);
    canopy.castShadow = true; canopy.receiveShadow = true;
    grp.add(canopy);
    return grp;
  }

  G.buildScenery = function (scene) {
    const rnd = G.rng(2024);
    // ---- grass ----
    const gm = windMaterial(0.10), grassGeo = bladeGeometry(4, 0.055, 0.8);
    const NG = 38000;
    const grass = new THREE.InstancedMesh(grassGeo, gm, NG);
    grass.frustumCulled = false; grass.receiveShadow = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new V(), sc = new V(), col = new THREE.Color();
    let n = 0, tries = 0;
    while (n < NG && tries < NG * 6) {
      tries++;
      const r = Math.sqrt(rnd()) * 30, a = rnd() * Math.PI * 2;
      const x = -1 + Math.cos(a) * r * 1.15, z = -1 + Math.sin(a) * r * 0.9;
      const dens = 1 - sstep(8, 30, r) * 0.6;
      if (rnd() > dens) continue;
      const h = G.terrainH(x, z);
      if (h < G.waterY + 0.14) continue;
      const q2 = G.pondQ(x, z);
      const td = G.trailDist(x, z);
      let ht = (0.30 + rnd() * 0.45) * (0.6 + 0.9 * sstep(2, 28, r));
      ht *= 0.35 + 0.65 * sstep(0.5, 2.3, td);
      ht *= 0.45 + 0.55 * sstep(1.0, 1.8, q2);
      if (td < 0.5 && rnd() < 0.7) continue;
      pos.set(x, h - 0.02, z);
      q.setFromAxisAngle(new V(0, 1, 0), rnd() * Math.PI * 2);
      const tilt = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), (rnd() - 0.5) * 0.4);
      q.multiply(tilt);
      sc.set(1, ht, 1);
      m4.compose(pos, q, sc);
      grass.setMatrixAt(n, m4);
      const dry = fbm(x * 0.12, z * 0.12, 2, 5);
      col.setRGB(0.75 + dry * 0.5 + rnd() * 0.15, 0.62 + dry * 0.3 + rnd() * 0.12, 0.30 + rnd() * 0.12);
      grass.setColorAt(n, col);
      n++;
    }
    grass.count = n;
    scene.add(grass);
    G.sceneryMats = [gm];

    // ---- reeds / cattails on the far banks ----
    const rm = windMaterial(0.06), reedGeo = bladeGeometry(5, 0.07, 0.9);
    const NRD = 700;
    const reeds = new THREE.InstancedMesh(reedGeo, rm, NRD);
    reeds.frustumCulled = false; reeds.castShadow = false;
    let nr = 0; tries = 0;
    const clumps = [];
    for (let i = 0; i < 16; i++) { const a = rnd() * Math.PI * 2; const rr = 0.9 + rnd() * 0.25; clumps.push([G.pond.cx + Math.cos(a) * G.pond.rx * rr, G.pond.cz + Math.sin(a) * G.pond.rz * rr]); }
    while (nr < NRD && tries < 20000) {
      tries++;
      const c = clumps[Math.floor(rnd() * clumps.length)];
      const x = c[0] + (rnd() - 0.5) * 2.4, z = c[1] + (rnd() - 0.5) * 2.4;
      const h = G.terrainH(x, z);
      if (h < G.waterY - 0.28 || h > G.waterY + 0.35) continue;
      if (G.trailDist(x, z) < 1.8) continue;
      pos.set(x, h - 0.03, z);
      q.setFromAxisAngle(new V(0, 1, 0), rnd() * 6.28);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), (rnd() - 0.5) * 0.3));
      sc.set(1, 0.9 + rnd() * 1.1, 1);
      m4.compose(pos, q, sc); reeds.setMatrixAt(nr, m4);
      col.setRGB(0.55 + rnd() * 0.3, 0.62 + rnd() * 0.25, 0.28 + rnd() * 0.1); reeds.setColorAt(nr, col);
      nr++;
    }
    reeds.count = nr; scene.add(reeds);
    G.sceneryMats.push(rm);

    // ---- rocks ----
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: false });
    const rockGeos = [squashedRock(rnd, 1), squashedRock(rnd, 7), squashedRock(rnd, 13)];
    const rockN = [14, 10, 8];
    for (let v = 0; v < 3; v++) {
      const im = new THREE.InstancedMesh(rockGeos[v], rockMat, rockN[v]);
      let k = 0, tr = 0;
      while (k < rockN[v] && tr < 4000) {
        tr++;
        const a = rnd() * Math.PI * 2, rr = 1.0 + rnd() * 1.0;
        let x = G.pond.cx + Math.cos(a) * G.pond.rx * rr, z = G.pond.cz + Math.sin(a) * G.pond.rz * rr;
        if (rnd() < 0.35) { x = -1 + (rnd() - 0.5) * 36; z = -1 + (rnd() - 0.5) * 24; }
        if (G.trailDist(x, z) < 2.6) continue;
        const h = G.terrainH(x, z); if (h < G.waterY + 0.05) continue;
        const s = 0.18 + Math.pow(rnd(), 2.5) * 0.9;
        pos.set(x, h + s * 0.12, z);
        q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.3));
        sc.set(s * (1 + rnd() * 0.6), s * (0.8 + rnd() * 0.5), s * (1 + rnd() * 0.4));
        m4.compose(pos, q, sc); im.setMatrixAt(k, m4);
        const g = 0.30 + rnd() * 0.2; col.setRGB(g * 1.05, g * 0.92, g * 0.76); im.setColorAt(k, col);
        k++;
      }
      im.count = k; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      scene.add(im);
    }

    // ---- acacia trees ----
    const spots = [[-15, -10, 1.0], [13, -13, 1.15], [-25, 5, 0.9], [21, 7, 0.8], [3, -26, 1.3], [-9, -24, 1.0], [30, -4, 1.1], [-35, -14, 1.2]];
    spots.forEach(([x, z, s], i) => {
      const t = acacia(G.rng(100 + i));
      t.position.set(x, G.terrainH(x, z), z); t.scale.setScalar(s); t.rotation.y = rnd() * 6;
      scene.add(t);
    });
  };
})();
