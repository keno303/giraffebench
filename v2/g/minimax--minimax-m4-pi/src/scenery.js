/* Scenery: instanced grass, rocks (incl. the stone the calf trips on), acacia trees and shrubs.
   All geometry is generated here. No DOM access. */
(function () {
  'use strict';
  const G = window.G;
  const { smooth, lerp, clamp, noise, fbm } = G;
  const H = G.terrainHeight;

  // distance from a point to the animals' routes (so scenery never blocks them)
  function routeDist(motion, x, z) {
    let best = 1e9;
    for (const path of [motion.mPath, motion.cPath]) {
      for (let i = 0; i < path.n; i += 6) {
        const dx = path.x[i] - x, dz = path.z[i] - z, d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  }

  // ------------------------------------------------------------------ grass
  function buildGrass(motion) {
    const rng = G.rng(2024);
    const blades = 4, segs = 2;
    const pos = [], nor = [], col = [], idx = [];
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * G.TAU + rng() * 0.9, lean = 0.15 + rng() * 0.4, h = 0.6 + rng() * 0.4, w = 0.024 + rng() * 0.012;
      const dx = Math.cos(ang), dz = Math.sin(ang), px = -dz, pz = dx, r0 = rng() * 0.07;
      const base = pos.length / 3;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs, out = r0 + lean * t * t * h * 0.6, y = h * t * (1 - 0.18 * t * lean), ww = w * (1 - t * 0.9);
        const cx = dx * out, cz = dz * out;
        pos.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww);
        nor.push(dx * 0.25, 1, dz * 0.25, dx * 0.25, 1, dz * 0.25);
        const c = 0.6 + 0.42 * t;
        col.push(c, c, c, c, c, c);
      }
      for (let s = 0; s < segs; s++) { const a = base + s * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const uniforms = { uTime: { value: 0 } };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ip = instanceMatrix[3].xyz;
            float wph = ip.x * 0.35 + ip.z * 0.27;
            float sway = sin(uTime * 1.88496 + wph) * 0.6 + sin(uTime * 3.14159 + wph * 1.7) * 0.4;
            transformed.x += sway * 0.11 * position.y * position.y;
            transformed.z += sway * 0.07 * position.y * position.y;
          #endif`);
    };
    const COUNT = 60000;
    const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color(), dry = new THREE.Color(0xd2ba74), dry2 = new THREE.Color(0xb49c60), green = new THREE.Color(0x8a9c48), green2 = new THREE.Color(0x6f8a3a), gc = [0, 0, 0, 0];
    let n = 0, tries = 0;
    const cx = -1.5, cz = -1.0;
    while (n < COUNT && tries < COUNT * 12) {
      tries++;
      const r = 36 * Math.sqrt(rng()), a = rng() * G.TAU;
      const x = cx + r * Math.cos(a), z = cz + r * Math.sin(a);
      const d = G.pondD(x, z);
      if (d < 1.12) continue;
      const wear = G.pathWear(x, z);
      const clump = fbm(x / 2.6, z / 2.6, 2, 301);
      const far = smooth(11, 15, r);
      let dens = (0.45 + 0.55 * smooth(-0.5, 0.2, clump)) * (1 - 0.9 * wear) * lerp(1, 0.24, far);
      dens *= 0.6 + 0.4 * smooth(1.1, 1.5, d);
      if (rng() > dens) continue;
      const lush = smooth(2.6, 1.2, d) * smooth(-0.5, 0.1, clump);
      const hgt = lerp(0.11, 0.27, smooth(-0.3, 0.5, clump)) * (1 - 0.6 * wear) * (1 + 0.3 * lush) * (0.75 + 0.5 * rng()) * lerp(1, 1.7, far);
      p.set(x, H(x, z) - 0.01, z);
      q.setFromAxisAngle(up, rng() * G.TAU);
      s.set(hgt * (0.9 + 0.6 * rng()), hgt, hgt * (0.9 + 0.6 * rng()));
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      c.copy(dry).lerp(dry2, rng());
      if (lush > 0) c.lerp(rng() < 0.5 ? green : green2, clamp(lush * (0.6 + 0.6 * rng()), 0, 1));
      G.groundColor(x, z, gc);                       // sit in the ground colour so the sward reads as one surface
      c.r = c.r * 0.62 + gc[0] * 0.55; c.g = c.g * 0.62 + gc[1] * 0.55; c.b = c.b * 0.62 + gc[2] * 0.55;
      c.multiplyScalar(0.9 + 0.25 * rng());
      mesh.setColorAt(n, c);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    mesh.name = 'grass';
    mesh.userData.uniforms = uniforms;
    return mesh;
  }

  // ------------------------------------------------------------------ rocks
  function rockGeometry(seed) {
    let geo = new THREE.IcosahedronGeometry(1, 3);
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    geo = THREE.mergeVertices(geo, 1e-4);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n1 = noise(x * 1.3 + seed, y * 1.3 + z * 0.9, seed), n2 = noise(x * 3.1 + z * 1.7, y * 3.1 - seed, seed + 5), n3 = noise(z * 6.5, x * 6.5 + y * 4.0, seed + 9);
      const k = 1 + 0.26 * n1 + 0.12 * n2 + 0.04 * n3;
      x *= k; y *= k * 0.62; z *= k;
      p.setXYZ(i, x, y, z);
      const t = 0.5 + 0.5 * n2, sh = 0.75 + 0.25 * smooth(-0.5, 0.6, y);
      col[i * 3] = lerp(0.27, 0.39, t) * sh; col[i * 3 + 1] = lerp(0.23, 0.33, t) * sh; col[i * 3 + 2] = lerp(0.18, 0.26, t) * sh;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }
  function buildRocks(motion) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const rng = G.rng(77);
    const geos = [rockGeometry(1), rockGeometry(2), rockGeometry(3)];
    function place(x, z, r, sink, gi) {
      const mesh = new THREE.Mesh(geos[gi % geos.length], mat);
      mesh.position.set(x, H(x, z) + r * (0.62 - sink), z);
      mesh.scale.set(r * (0.9 + 0.3 * rng()), r * (0.8 + 0.3 * rng()), r * (0.9 + 0.3 * rng()));
      mesh.rotation.set((rng() - 0.5) * 0.3, rng() * G.TAU, (rng() - 0.5) * 0.3);
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    let placed = 0, tries = 0;
    while (placed < 18 && tries < 400) {
      tries++;
      const r = 3 + 20 * rng(), a = rng() * G.TAU, x = -1.5 + r * Math.cos(a), z = -1 + r * Math.sin(a);
      if (G.pondD(x, z) < 1.12) continue;
      const size = 0.22 + 0.75 * Math.pow(rng(), 2.2);
      if (routeDist(motion, x, z) < 1.9 + size) continue;
      place(x, z, size, 0.12 + 0.2 * rng(), placed);
      placed++;
    }
    // a few stones at the water's edge
    for (let i = 0; i < 5; i++) {
      const a = 0.6 + i * 1.15 + rng() * 0.3;
      let x, z;
      for (let d = 3.5; d < 7; d += 0.05) { x = G.POND.cx + d * Math.cos(a); z = G.POND.cz + d * 0.72 * Math.sin(a); if (G.pondD(x, z) < 1.05) break; }
      if (routeDist(motion, x, z) > 1.9) place(x, z, 0.18 + 0.2 * rng(), 0.2, i);
    }
    if (G.stumbleRock) {   // the stone the calf trips on: fixed shape, no random scaling
      const mesh = new THREE.Mesh(geos[1], mat);
      const r = G.stumbleRock.r;
      mesh.position.set(G.stumbleRock.x, H(G.stumbleRock.x, G.stumbleRock.z) + r * 0.38, G.stumbleRock.z);
      mesh.scale.set(r * 1.1, r, r * 1.0);
      mesh.rotation.y = 0.7;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  // ------------------------------------------------------------------ acacia trees and shrubs
  function limb(parts, a, b, r0, r1) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, true);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
    parts.push(g);
  }
  function padGeometry(seed, tint) {
    let geo = new THREE.IcosahedronGeometry(1, 3);
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    geo = THREE.mergeVertices(geo, 1e-4);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = noise(x * 2.2 + seed, z * 2.2 - seed + y * 1.5, seed) * 0.28 + noise(x * 5.5 + y * 3.1, z * 5.5 + seed, seed + 3) * 0.16 + noise(x * 11 + z * 7, y * 11, seed + 7) * 0.08;
      const k = 1 + n;
      x *= k; z *= k; y *= (1 + n * 0.6) * (y < 0 ? 0.55 : 1);
      p.setXYZ(i, x, y, z);
      const sh = (0.55 + 0.45 * smooth(-0.4, 0.5, y)) * (0.8 + 0.5 * (n + 0.3));
      col[i * 3] = tint[0] * sh; col[i * 3 + 1] = tint[1] * sh; col[i * 3 + 2] = tint[2] * sh;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }
  function buildTrees() {
    const group = new THREE.Group();
    const bark = new THREE.MeshStandardMaterial({ color: 0x77614c, roughness: 0.95 });
    const leaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const pads = [padGeometry(11, [0.25, 0.33, 0.11]), padGeometry(23, [0.30, 0.35, 0.12]), padGeometry(37, [0.22, 0.31, 0.12]), padGeometry(51, [0.33, 0.36, 0.14])];
    const rng = G.rng(909);
    const V = THREE.Vector3;
    function acacia(x, z, hgt, spread) {
      const limbs = [], tips = [];
      const y0 = H(x, z) - 0.15;
      const lean = new V((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5);
      const fork = new V(x + lean.x * hgt * 0.3, y0 + hgt * 0.5, z + lean.z * hgt * 0.3);
      const p0 = new V(x, y0, z), p1 = new V(x + lean.x * hgt * 0.12, y0 + hgt * 0.26, z + lean.z * hgt * 0.12);
      limb(limbs, p0, p1, hgt * 0.05, hgt * 0.042);
      limb(limbs, p1, fork, hgt * 0.042, hgt * 0.036);
      const nb = 5 + Math.floor(rng() * 2);
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * G.TAU + rng() * 0.5, r = spread * (0.55 + 0.45 * rng());
        const mid = new V(fork.x + Math.cos(a) * r * 0.5, fork.y + hgt * (0.2 + 0.08 * rng()), fork.z + Math.sin(a) * r * 0.5);
        const end = new V(fork.x + Math.cos(a) * r, y0 + hgt * (0.93 + 0.1 * rng()), fork.z + Math.sin(a) * r);
        limb(limbs, fork, mid, hgt * 0.03, hgt * 0.02);
        limb(limbs, mid, end, hgt * 0.02, hgt * 0.008);
        tips.push(end);
        const a2 = a + (rng() - 0.5) * 1.2, r2 = r * (0.5 + 0.3 * rng());
        const end2 = new V(mid.x + Math.cos(a2) * r2 * 0.6, y0 + hgt * (0.9 + 0.12 * rng()), mid.z + Math.sin(a2) * r2 * 0.6);
        limb(limbs, mid, end2, hgt * 0.016, hgt * 0.006);
        tips.push(end2);
      }
      tips.push(new V(fork.x, y0 + hgt * 1.02, fork.z));
      const lg = THREE.mergeGeometries(limbs);
      const trunk = new THREE.Mesh(lg, bark);
      trunk.castShadow = true; trunk.receiveShadow = true;
      group.add(trunk);
      for (const t of tips) {
        const pad = new THREE.Mesh(pads[Math.floor(rng() * pads.length)], leaf);
        const sx = spread * (0.42 + 0.3 * rng());
        pad.scale.set(sx, hgt * (0.07 + 0.04 * rng()), sx * (0.8 + 0.4 * rng()));
        pad.position.set(t.x, t.y, t.z);
        pad.rotation.y = rng() * G.TAU;
        pad.castShadow = true; pad.receiveShadow = true;
        group.add(pad);
      }
    }
    const spots = [[-13.5, -19, 6.8, 4.8], [-1.5, -31, 8.0, 5.6], [9.5, -21, 6.0, 4.0], [18.5, -13.5, 7.4, 5.2], [-22, -6.5, 6.6, 4.6], [22.5, 6.5, 6.4, 4.4], [-18.5, 8.5, 5.6, 3.8], [12, -44, 8.4, 6.0], [-31, -27, 7.6, 5.4], [30, -29, 7.0, 5.0], [-6, -52, 8.6, 6.2]];
    for (const s of spots) acacia(s[0], s[1], s[2], s[3]);
    // shrubs
    const srng = G.rng(31337);
    let made = 0, tries = 0;
    while (made < 16 && tries < 300) {
      tries++;
      const r = 5 + 22 * srng(), a = srng() * G.TAU, x = -1.5 + r * Math.cos(a), z = -1 + r * Math.sin(a);
      if (G.pondD(x, z) < 1.35) continue;
      if (G.pathWear(x, z) > 0.02) continue;
      const n = 3 + Math.floor(srng() * 3);
      for (let i = 0; i < n; i++) {
        const pad = new THREE.Mesh(pads[Math.floor(srng() * pads.length)], leaf);
        const sx = 0.35 + 0.45 * srng();
        const px = x + (srng() - 0.5) * 1.1, pz = z + (srng() - 0.5) * 1.1;
        pad.scale.set(sx, sx * (0.55 + 0.3 * srng()), sx);
        pad.position.set(px, H(px, pz) + sx * 0.3, pz);
        pad.rotation.y = srng() * G.TAU;
        pad.castShadow = true; pad.receiveShadow = true;
        group.add(pad);
      }
      made++;
    }
    return group;
  }

  G.buildScenery = function (motion) {
    const group = new THREE.Group();
    const grass = buildGrass(motion);
    group.add(grass);
    group.add(buildRocks(motion));
    group.add(buildTrees());
    group.userData.grass = grass;
    group.userData.update = function (t) { grass.userData.uniforms.uTime.value = t; };
    return group;
  };
})();
