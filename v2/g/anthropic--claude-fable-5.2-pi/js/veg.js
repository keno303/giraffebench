// Vegetation and scatter: dry grass tufts (instanced, wind), acacia trees, bushes, rocks.
(function () {
  'use strict';
  const G = window.G;
  const V3 = THREE.Vector3;
  const DEG = Math.PI / 180;

  // collect several geometries (with transforms + per-part colour) into one non-indexed geometry
  function Merger() { this.p = []; this.n = []; this.c = []; }
  Merger.prototype.add = function (geo, mat, colFn) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, v = new V3(), n = new V3(), nm = new THREE.Matrix3().getNormalMatrix(mat);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(mat); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z);
      const c = colFn(v, i); this.c.push(c[0], c[1], c[2]);
    }
  };
  Merger.prototype.build = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  };
  function blob(detail, seed, amp) { // lumpy sphere
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + amp * G.n2(v.x * 2.1 + seed, v.z * 2.1 + v.y * 1.7 - seed) + amp * 0.5 * G.n2(v.x * 5.3 - seed, v.y * 5.3 + v.z * 4.1);
      v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
  }
  function limb(a, b, r0, r1, M, col) { // tapered cylinder between two points
    const d = new V3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, false);
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1));
    M.add(g, m, col);
  }
  function acacia(seed, far) {
    const R = G.rng(seed), M = new Merger();
    const bark = () => { const k = 0.8 + R() * 0.3; return [0.16 * k, 0.12 * k, 0.09 * k]; };
    const H = 3.6 + R() * 1.4;
    const top = new V3((R() - 0.5) * 0.9, H, (R() - 0.5) * 0.9), mid = new V3(top.x * 0.3 + (R() - 0.5) * 0.3, H * 0.5, top.z * 0.3);
    limb(new V3(0, -0.4, 0), mid, 0.3, 0.21, M, bark); limb(mid, top, 0.21, 0.15, M, bark);
    const nb = far ? 4 : 6, crown = [];
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + R() * 0.7, rad = 1.7 + R() * 1.7;
      const e = new V3(top.x + Math.cos(a) * rad, H + 1.0 + R() * 0.9, top.z + Math.sin(a) * rad);
      const k = new V3().lerpVectors(top, e, 0.5); k.y += 0.25;
      limb(top, k, 0.12, 0.08, M, bark); limb(k, e, 0.08, 0.035, M, bark);
      crown.push(e);
      if (!far) { const e2 = new V3(e.x + Math.cos(a + 0.9) * 1.1, e.y + 0.2, e.z + Math.sin(a + 0.9) * 1.1); limb(k, e2, 0.06, 0.03, M, bark); crown.push(e2); }
    }
    crown.push(new V3(top.x, H + 1.5, top.z));
    crown.forEach((c, i) => {
      const s = 1.25 + R() * 0.9, hue = R();
      const m = new THREE.Matrix4().compose(new V3(c.x, c.y + 0.15, c.z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), R() * 6), new V3(s, 0.32 + R() * 0.16, s));
      M.add(blob(far ? 1 : 3, seed + i * 3.3, 0.36), m, (v) => {
        const t = G.clamp((v.y - c.y) / 0.5 + 0.5, 0, 1), k = 0.55 + 0.6 * t;
        return [(0.10 + 0.05 * hue) * k, (0.17 + 0.05 * hue) * k, 0.045 * k];
      });
    });
    return M.build();
  }

  G.buildVegetation = function (scene, env) {
    const rnd = G.rng(4242);
    const timeU = (G.vegTime = { value: 0 });
    const freeOfAction = (x, z) => { // keep the walking area open
      return !(x > -15 && x < 6.5 && z > -21 && z < -2.5);
    };

    // ---------------------------------------------------------------- grass
    {
      const blades = 9, pos = [], col = [], nor = [], hv = [];
      const R = G.rng(9);
      for (let b = 0; b < blades; b++) {
        const a = R() * Math.PI * 2, lean = 0.12 + R() * 0.3, h = 0.4 + R() * 0.65, w = 0.02 + R() * 0.014, ox = (R() - 0.5) * 0.14, oz = (R() - 0.5) * 0.14;
        const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
        const pt = (t, s) => { const out = lean * t * t * h; return [ox + dx * out + px * s * w * (1 - t * 0.9), t * h, oz + dz * out + pz * s * w * (1 - t * 0.9)]; };
        const rows = [0, 0.5, 1];
        for (let r = 0; r < rows.length - 1; r++) {
          const t0 = rows[r], t1 = rows[r + 1];
          const q = [pt(t0, -1), pt(t0, 1), pt(t1, 1), pt(t0, -1), pt(t1, 1), pt(t1, -1)], ts = [t0, t0, t1, t0, t1, t1];
          q.forEach((v, i) => { pos.push(v[0], v[1], v[2]); nor.push(dx * 0.25, 1, dz * 0.25); const k = 0.62 + 0.5 * ts[i]; col.push(k, k, k * (1.0 - 0.15 * ts[i])); hv.push(ts[i]); });
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aH', new THREE.Float32BufferAttribute(hv, 1));
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = timeU;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aH; uniform float uTime;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec3 ip = instanceMatrix[3].xyz;
            float wv = sin(uTime*1.6 + ip.x*0.35 + ip.z*0.27) + 0.5*sin(uTime*3.1 + ip.x*1.3 - ip.z*0.9);
            transformed.x += wv*0.06*aH*aH; transformed.z += wv*0.03*aH*aH;`);
        // blades are lit like the ground beneath them, from either side
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
      };
      const N = 26000, mesh = new THREE.InstancedMesh(g, m, N);
      const d = new THREE.Object3D(), c = new THREE.Color();
      let n = 0, tries = 0;
      while (n < N && tries++ < N * 30) {
        const r = 3 + Math.pow(rnd(), 0.6) * 72, a = rnd() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
        const sd = G.shoreDist(x, z);
        if (sd < 1.6) continue;
        const dens = G.sstep(-0.25, 0.35, G.n2(x / 6 + 31, z / 6 - 17) + 0.5 * G.n2(x / 1.9, z / 1.9)) * G.sstep(1.6, 8, sd);
        const trampled = freeOfAction(x, z) ? 1 : 0.3;
        if (rnd() > dens * trampled + 0.03) continue;
        const s = (0.45 + rnd() * 0.75) * (trampled < 1 ? 0.6 : 1) * (0.6 + 0.4 * G.sstep(2, 10, sd));
        d.position.set(x, G.heightAt(x, z) - 0.02, z); d.rotation.set(0, rnd() * 6.3, 0); d.scale.set(s * (0.8 + rnd() * 0.6), s, s * (0.8 + rnd() * 0.6));
        d.updateMatrix(); mesh.setMatrixAt(n, d.matrix);
        const t = rnd(), k = 0.75 + rnd() * 0.4;
        c.setRGB((0.62 + 0.2 * t) * k, (0.50 + 0.13 * t) * k, (0.22 + 0.06 * t) * k); mesh.setColorAt(n, c);
        n++;
      }
      mesh.count = n;
      mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.layers.set(1); // skipped in the water-reflection pass
      scene.add(mesh);
    }

    // ---------------------------------------------------------------- trees
    const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, vertexColors: true });
    treeMat.onBeforeCompile = (sh) => { // mottled foliage / bark
      sh.uniforms.tNoise = { value: G.noiseTex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D tNoise;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float tn = texture2D(tNoise, vWP.xz*0.45 + vWP.y*0.31).r*0.6 + texture2D(tNoise, vWP.xz*2.3 + vWP.y*1.7).g*0.4;
          diffuseColor.rgb *= 0.45 + 1.1*tn;`);
    };
    const nearTrees = [[-17, -16, 1.15], [9.5, -21, 0.95], [-22, 3, 1.05], [16, -9, 1.2], [-9, 15, 1.0], [20, 10, 0.9], [3, 25, 1.1], [-27, -30, 1.3]];
    nearTrees.forEach(([x, z, s], i) => {
      const t = new THREE.Mesh(acacia(100 + i * 17, false), treeMat);
      t.position.set(x, G.heightAt(x, z), z); t.scale.setScalar(s); t.rotation.y = i * 1.7;
      t.castShadow = true; t.receiveShadow = true; scene.add(t);
    });
    const farGeo = [acacia(501, true), acacia(613, true), acacia(727, true)];
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, r = 38 + rnd() * 150, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const t = new THREE.Mesh(farGeo[i % 3], treeMat);
      const s = 0.8 + rnd() * 0.7;
      t.position.set(x, G.heightAt(x, z), z); t.scale.setScalar(s); t.rotation.y = rnd() * 6;
      scene.add(t);
    }
    // ---------------------------------------------------------------- bushes
    {
      const M = new Merger();
      for (let i = 0; i < 70; i++) {
        const a = rnd() * Math.PI * 2, r = 9 + Math.pow(rnd(), 0.8) * 110, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!freeOfAction(x, z) || G.shoreDist(x, z) < 4) continue;
        const y = G.heightAt(x, z), s = 0.5 + rnd() * 0.9, hue = rnd();
        for (let k = 0; k < 3; k++) {
          const m = new THREE.Matrix4().compose(new V3(x + (rnd() - 0.5) * s * 1.4, y + s * 0.45, z + (rnd() - 0.5) * s * 1.4), new THREE.Quaternion(), new V3(s * (0.7 + rnd() * 0.5), s * (0.55 + rnd() * 0.3), s * (0.7 + rnd() * 0.5)));
          M.add(blob(1, i + k * 7.7, 0.3), m, (v) => { const t = G.clamp((v.y - y) / s, 0, 1), q = 0.5 + 0.7 * t; return [(0.14 + 0.08 * hue) * q, (0.19 + 0.04 * hue) * q, 0.06 * q]; });
        }
      }
      const b = new THREE.Mesh(M.build(), treeMat);
      b.castShadow = true; b.receiveShadow = true; scene.add(b);
    }
    // ---------------------------------------------------------------- rocks
    {
      const M = new Merger();
      for (let i = 0; i < 90; i++) {
        let x, z, s;
        if (i < 34) { // around / in the shallows
          const a = rnd() * Math.PI * 2, r = G.pondR(a) + (rnd() - 0.6) * 1.6; x = Math.cos(a) * r; z = Math.sin(a) * r; s = 0.06 + rnd() * rnd() * 0.3;
          if (Math.abs(Math.atan2(Math.sin(a + 104 * DEG), Math.cos(a + 104 * DEG))) < 62 * DEG) continue;
        } else {
          const a = rnd() * Math.PI * 2, r = 7 + rnd() * 45; x = Math.cos(a) * r; z = Math.sin(a) * r; s = 0.08 + rnd() * rnd() * 0.55;
          if (!freeOfAction(x, z)) continue;
        }
        const y = G.heightAt(x, z), g = 0.75 + rnd() * 0.35, warm = rnd() * 0.06;
        const m = new THREE.Matrix4().compose(new V3(x, y + s * 0.12, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 0.5, rnd() * 6, rnd() * 0.5)), new V3(s * (0.8 + rnd() * 0.7), s * (0.45 + rnd() * 0.35), s * (0.8 + rnd() * 0.6)));
        M.add(blob(1, i * 1.37, 0.26), m, (v) => { const w = v.y < 0.06 ? 0.55 : 1; return [(0.33 + warm) * g * w, 0.30 * g * w, (0.27 - warm) * g * w]; });
      }
      const mesh = new THREE.Mesh(M.build(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, vertexColors: true, flatShading: false }));
      mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
    }
  };
})();
