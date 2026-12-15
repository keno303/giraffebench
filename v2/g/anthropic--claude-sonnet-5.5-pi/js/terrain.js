// Terrain height field + meshes + ground texture
(function () {
  const G = window.G;
  const { clamp, sstep, fbm, vnoise } = G;

  G.waterY = -0.30;
  G.pond = { cx: 3.4, cz: -2.4, rx: 3.7, rz: 3.2 };
  G.mounds = [];            // {x,z,r,h}  local hummocks (filled by choreography)

  // normalised distance from pond centre with a wobbly shoreline
  G.pondQ = function (x, z) {
    const p = G.pond;
    const dx = (x - p.cx) / p.rx, dz = (z - p.cz) / p.rz;
    const ang = Math.atan2(dz, dx);
    const wob = 1 + 0.10 * Math.sin(ang * 3 + 1.3) + 0.06 * Math.sin(ang * 5 + 0.4) + 0.05 * (vnoise(x * 0.5, z * 0.5, 4) - 0.5);
    return Math.sqrt(dx * dx + dz * dz) / wob;
  };

  G.terrainH = function (x, z) {
    const r = Math.sqrt(x * x + z * z);
    // far rolling land, flat-ish at the middle
    const far = sstep(14, 60, r);
    let h = (fbm(x * 0.022 + 3.1, z * 0.022 - 7.7, 3, 11) - 0.5) * 3.2 * far;
    h += (fbm(x * 0.07 + 9.1, z * 0.07 + 2.2, 2, 21) - 0.5) * 0.9 * sstep(5, 30, r);
    // uneven ground in the playing field
    const near = 1 - sstep(18, 32, r);
    h += (fbm(x * 0.16 + 5.5, z * 0.16 + 1.1, 3, 31) - 0.5) * 0.62 * near;      // undulation ~6 m
    h += (vnoise(x * 0.55 + 1.7, z * 0.55 + 8.4, 41) - 0.5) * 0.14 * near;      // lumps ~2 m
    h += (vnoise(x * 1.9 + 4.4, z * 1.9 - 3.3, 51) - 0.5) * 0.035 * near;       // clods
    // waterhole basin
    const q = G.pondQ(x, z);
    const t = sstep(0.2, 1.55, q);
    h += -0.86 * (1 - t) * (1 - 0.08 * Math.sin(q * 9));
    // raised lip around the pond (trampled mud bank)
    h += 0.10 * Math.exp(-Math.pow((q - 1.62) / 0.22, 2));
    // local hummocks
    for (let i = 0; i < G.mounds.length; i++) {
      const m = G.mounds[i];
      const d2 = ((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z)) / (m.r * m.r);
      if (d2 < 9) h += m.h * Math.exp(-d2);
    }
    return h;
  };
  G.terrainN = function (x, z, out) {
    const e = 0.12;
    const hx = G.terrainH(x + e, z) - G.terrainH(x - e, z);
    const hz = G.terrainH(x, z + e) - G.terrainH(x, z - e);
    const l = Math.hypot(hx / (2 * e), 1, hz / (2 * e));
    out.set(-hx / (2 * e) / l, 1 / l, -hz / (2 * e) / l);
    return out;
  };

  function groundTexture() {
    const S = 512, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 0, a = 0.5, f = 8, n = 0;
      for (let o = 0; o < 5; o++) { v += a * G.tnoise(x / S * f, y / S * f, f, 100 + o * 7); n += a; a *= 0.55; f *= 2; }
      v /= n;
      const speck = G.hash2(x, y, 77);
      let l = 0.66 + (v - 0.5) * 0.55 + (speck - 0.5) * 0.14;
      // dry blades streaks
      const st = G.tnoise(x / S * 90, y / S * 14, 90, 5);
      l += (st - 0.5) * 0.05;
      l = clamp(l, 0, 1);
      const i = (y * S + x) * 4;
      img.data[i] = 255 * clamp(l * 1.02, 0, 1);
      img.data[i + 1] = 255 * clamp(l * 0.98, 0, 1);
      img.data[i + 2] = 255 * clamp(l * 0.9, 0, 1);
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  function gridMesh(half, cell, hole, mat, uvs) {
    const n = Math.round(2 * half / cell);
    const nv = n + 1;
    const pos = new Float32Array(nv * nv * 3), col = new Float32Array(nv * nv * 3), uv = new Float32Array(nv * nv * 2);
    const tmp = new THREE.Color();
    for (let j = 0; j < nv; j++) for (let i = 0; i < nv; i++) {
      const x = -half + i * cell, z = -half + j * cell, k = j * nv + i;
      const h = G.terrainH(x, z);
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = x / uvs; uv[k * 2 + 1] = z / uvs;
      // colour: dry savanna, wetter/darker near the pond, dust on the animal trail
      const q = G.pondQ(x, z);
      const mudness = 1 - sstep(1.0, 1.75, q);
      const wet = 1 - sstep(-0.42, -0.18, h);
      const big = fbm(x * 0.05, z * 0.05, 3, 71);
      const small = vnoise(x * 0.8, z * 0.8, 81);
      let r = 0.60 + 0.20 * big - 0.05 * small, gg = 0.50 + 0.17 * big - 0.05 * small, b = 0.28 + 0.10 * big;
      const green = sstep(0.55, 0.9, fbm(x * 0.09 + 20, z * 0.09, 3, 91)) * (1 - sstep(2, 12, Math.hypot(x, z)) * 0.4);
      r = r * (1 - green * 0.28); gg = gg * (1 + green * 0.02); b = b * (1 - green * 0.2);
      const mr = 0.38, mg = 0.29, mb = 0.19;
      const m = clamp(mudness * 0.9 + wet * 0.5, 0, 1);
      r = r + (mr - r) * m; gg = gg + (mg - gg) * m; b = b + (mb - b) * m;
      col[k * 3] = r; col[k * 3 + 1] = gg; col[k * 3 + 2] = b;
    }
    const idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (hole) {
        const cx = -half + (i + 0.5) * cell, cz = -half + (j + 0.5) * cell;
        if (Math.abs(cx) < hole && Math.abs(cz) < hole) continue;
      }
      const a = j * nv + i, b = a + 1, c = a + nv, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  }

  G.buildTerrain = function (scene) {
    const tex = groundTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.0, vertexColors: true, roughness: 0.96, metalness: 0 });
    const inner = gridMesh(36, 0.25, 0, mat, 3.2);
    const outer = gridMesh(520, 4, 36, mat, 3.2);
    const g = new THREE.Group();
    g.add(inner); g.add(outer);
    // underlay hides hairline cracks between LODs
    const under = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshBasicMaterial({ color: 0x6b5a38 }));
    under.rotation.x = -Math.PI / 2; under.position.y = -3.5;
    g.add(under);
    scene.add(g);
    return g;
  };
})();
