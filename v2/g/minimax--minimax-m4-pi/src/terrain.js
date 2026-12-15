/* Terrain: analytic height field with a waterhole basin, ground mesh, ground colours. No DOM access. */
(function () {
  'use strict';
  const G = window.G;
  const { smooth, lerp, clamp, fbm, noise } = G;

  // --- waterhole -------------------------------------------------------------
  // Local frame at the mother's drinking spot: PN points into the pond, PT along the shore.
  const PN = { x: 0.9902681, z: 0.1391731 };
  const PT = { x: 0.1391731, z: -0.9902681 };
  const POND = {
    cx: -3.0 + PN.x * 7.0, cz: PN.z * 7.0, // centre
    a: 5.2, b: 3.5,   // semi axes along PN / PT
    depth: 0.72,
    bank: 0.11        // small drop right at the waterline
  };
  G.POND = POND; G.PN = PN; G.PT = PT;
  G.WATER_Y = 0;

  // normalised pond distance: 1 = waterline
  G.pondD = function (x, z) {
    const dx = x - POND.cx, dz = z - POND.cz;
    const u = (dx * PN.x + dz * PN.z) / POND.a;
    const v = (dx * PT.x + dz * PT.z) / POND.b;
    const th = Math.atan2(v, u);
    const wob = 1 + 0.05 * Math.sin(2 * th + 0.7) + 0.035 * Math.sin(3 * th + 2.1) + 0.02 * Math.sin(5 * th + 4.0);
    return Math.sqrt(u * u + v * v) / wob;
  };

  const SCENE_C = { x: -1.5, z: -1.0 };

  G.terrainHeight = function (x, z) {
    const d = G.pondD(x, z);
    let h;
    if (d < 1) {
      const q = 1 - d * d;
      h = -POND.bank * smooth(1.0, 0.945, d) - POND.depth * Math.pow(q, 1.5);
    } else {
      h = 0.10 * (d - 1) + 0.25 * smooth(1.0, 2.6, d);
      const k = smooth(1.06, 2.0, d);
      h += k * (0.17 * fbm(x / 8.5, z / 8.5, 3, 11) + 0.05 * noise(x / 3.1, z / 3.1, 37) + 0.025 * fbm(x / 1.6, z / 1.6, 2, 23));
    }
    const rx = x - SCENE_C.x, rz = z - SCENE_C.z;
    const far = smooth(26, 150, Math.sqrt(rx * rx + rz * rz));
    if (far > 0) h += far * (3.2 * fbm(x / 95, z / 95, 3, 5) + 0.9);
    return h;
  };

  const _n = { x: 0, y: 1, z: 0 };
  G.terrainNormal = function (x, z, out) {
    out = out || _n;
    const e = 0.06;
    const hx = G.terrainHeight(x + e, z) - G.terrainHeight(x - e, z);
    const hz = G.terrainHeight(x, z + e) - G.terrainHeight(x, z - e);
    const nx = -hx, ny = 2 * e, nz = -hz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.x = nx / l; out.y = ny / l; out.z = nz / l;
    return out;
  };

  // --- path wear mask (bare, trampled earth along the animals' routes) ---------
  const WEAR = { n: 0, cell: 0.25, half: 22, ox: 0, oz: 0, data: null };
  G.setWearPaths = function (paths) {
    const n = Math.round(WEAR.half * 2 / WEAR.cell);
    WEAR.n = n; WEAR.ox = SCENE_C.x - WEAR.half; WEAR.oz = SCENE_C.z - WEAR.half;
    const data = new Float32Array(n * n);
    for (const p of paths) {
      const pts = p.pts, w = p.width;
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0], pz = pts[i][1];
        const gx = (px - WEAR.ox) / WEAR.cell, gz = (pz - WEAR.oz) / WEAR.cell;
        const r = Math.ceil(w / WEAR.cell) + 1;
        for (let j = Math.floor(gz - r); j <= Math.ceil(gz + r); j++) {
          if (j < 0 || j >= n) continue;
          for (let k = Math.floor(gx - r); k <= Math.ceil(gx + r); k++) {
            if (k < 0 || k >= n) continue;
            const dx = (k + 0.5) * WEAR.cell + WEAR.ox - px, dz = (j + 0.5) * WEAR.cell + WEAR.oz - pz;
            const dd = Math.sqrt(dx * dx + dz * dz);
            const v = 1 - smooth(w * 0.35, w, dd);
            const idx = j * n + k;
            if (v > data[idx]) data[idx] = v;
          }
        }
      }
    }
    WEAR.data = data;
  };
  G.pathWear = function (x, z) {
    if (!WEAR.data) return 0;
    const gx = (x - WEAR.ox) / WEAR.cell - 0.5, gz = (z - WEAR.oz) / WEAR.cell - 0.5;
    const n = WEAR.n;
    if (gx < 0 || gz < 0 || gx >= n - 1 || gz >= n - 1) return 0;
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const d = WEAR.data, a = d[j * n + i], b = d[j * n + i + 1], c = d[(j + 1) * n + i], e = d[(j + 1) * n + i + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + e) * fx * fz;
  };

  // --- ground colouring ---------------------------------------------------------
  const C = (hex) => new THREE.Color(hex); // sRGB hex -> linear working space
  const COL = {
    earthDark: C(0x7d6444), earthLight: C(0xb39a6a), grassDry: C(0xc2ab68), grassGreen: C(0x7c8a3e),
    mud: C(0x4f3f2d), mudDeep: C(0x3a3324), bare: C(0x9c8160)
  };
  // returns linear rgb in out[0..2] and wetness in out[3]
  G.groundColor = function (x, z, out) {
    const d = G.pondD(x, z);
    const n1 = fbm(x / 5.5, z / 5.5, 3, 71);
    const n2 = fbm(x / 1.4, z / 1.4, 2, 73);
    let r = lerp(COL.earthDark.r, COL.earthLight.r, 0.5 + 0.5 * n1);
    let g = lerp(COL.earthDark.g, COL.earthLight.g, 0.5 + 0.5 * n1);
    let b = lerp(COL.earthDark.b, COL.earthLight.b, 0.5 + 0.5 * n1);
    const dry = smooth(-0.25, 0.45, n2) * 0.6;
    r = lerp(r, COL.grassDry.r, dry); g = lerp(g, COL.grassDry.g, dry); b = lerp(b, COL.grassDry.b, dry);
    const green = smooth(2.9, 1.2, d) * smooth(-0.45, 0.2, n1 + 0.35 * n2) * 0.8;
    r = lerp(r, COL.grassGreen.r, green); g = lerp(g, COL.grassGreen.g, green); b = lerp(b, COL.grassGreen.b, green);
    const wear = G.pathWear(x, z) * smooth(1.05, 1.3, d);
    r = lerp(r, COL.bare.r, wear * 0.55); g = lerp(g, COL.bare.g, wear * 0.55); b = lerp(b, COL.bare.b, wear * 0.55);
    const mud = smooth(1.2, 1.02, d);
    r = lerp(r, COL.mud.r, mud); g = lerp(g, COL.mud.g, mud); b = lerp(b, COL.mud.b, mud);
    let wet = mud * 0.85;
    if (d < 1) {
      const deep = smooth(1.0, 0.55, d);
      r = lerp(COL.mud.r, COL.mudDeep.r, deep); g = lerp(COL.mud.g, COL.mudDeep.g, deep); b = lerp(COL.mud.b, COL.mudDeep.b, deep);
      wet = 1;
    }
    out[0] = r; out[1] = g; out[2] = b; out[3] = wet;
    return out;
  };

  // --- ground mesh ----------------------------------------------------------------
  function axisCoords() {
    const a = [];
    for (let i = -100; i <= 100; i++) a.push(i * 0.16);
    let x = 16, step = 0.16;
    for (let i = 0; i < 80; i++) { step *= 1.07; x += step; a.push(x); a.unshift(-x); }
    return a;
  }

  G.buildGround = function () {
    const ax = axisCoords(), n = ax.length;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 4);
    const tmp = [0, 0, 0, 0];
    let k = 0, c = 0;
    for (let j = 0; j < n; j++) {
      const z = ax[j] + SCENE_C.z;
      for (let i = 0; i < n; i++) {
        const x = ax[i] + SCENE_C.x;
        pos[k++] = x; pos[k++] = G.terrainHeight(x, z); pos[k++] = z;
        G.groundColor(x, z, tmp);
        col[c++] = tmp[0]; col[c++] = tmp[1]; col[c++] = tmp[2]; col[c++] = tmp[3];
      }
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let q = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
        idx[q++] = a; idx[q++] = d; idx[q++] = b;
        idx[q++] = b; idx[q++] = d; idx[q++] = e;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const noiseTex = new THREE.DataTexture(G.makeNoiseData(256, 9001), 256, 256, THREE.RGBAFormat);
    noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
    noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
    noiseTex.generateMipmaps = true; noiseTex.needsUpdate = true;
    G.noiseTex = noiseTex;

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uNoise = { value: noiseTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform sampler2D uNoise;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec2 uvw = vWPos.xz;
            float nA = texture2D(uNoise, uvw * 0.27).r;
            float nB = texture2D(uNoise, uvw * 1.9).r;
            float nC = texture2D(uNoise, uvw * 0.037).r;
            float det = (nA - 0.5) * 0.36 + (nB - 0.5) * 0.26 + (nC - 0.5) * 0.28;
            diffuseColor.rgb *= clamp(1.0 + det, 0.55, 1.4);
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.34, vColor.a * 0.9);`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'ground';
    return mesh;
  };
})();
