(function (G) {
  const POND = G.POND = { cx: 0.0, cz: -0.7, ax: 5.8, az: 3.7, level: 0.0 };
  const WATER_Y = POND.level;

  function pondR(x, z) {
    const dx = (x - POND.cx) / POND.ax, dz = (z - POND.cz) / POND.az;
    let r = Math.sqrt(dx * dx + dz * dz);
    const a = Math.atan2(dz, dx);
    r *= 1 + 0.09 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 5 + 0.4) + 0.06 * (G.fbm2(x * 0.35 + 3, z * 0.35, 2, 5) - 0.5);
    return r;
  }
  G.pondR = pondR;

  G.heightAt = function (x, z) {
    const r = pondR(x, z);
    const s = G.clamp((1 - r) / 0.95, 0, 1);
    const basin = -0.8 * (s * s * (3 - 2 * s));
    const bank = 0.16 * G.sstep(1.0, 1.8, r) + 0.45 * G.sstep(1.7, 4.2, r) + 1.7 * G.sstep(3.6, 9.5, r);
    const rolling = (G.fbm2(x * 0.028 + 7.1, z * 0.028 + 3.3, 4, 1) - 0.5) * 3.2 * G.sstep(1.8, 5.5, r);
    const bumps = (G.fbm2(x * 0.5, z * 0.5, 3, 2) - 0.5) * 0.30 * (0.55 + 0.45 * G.sstep(0.9, 1.7, r));
    const fine = (G.fbm2(x * 2.1, z * 2.1, 2, 3) - 0.5) * 0.06;
    // hoof-trampled ridges around the shore
    const ridge = 0.05 * Math.sin(x * 1.7 + z * 1.1) * Math.sin(z * 1.3 - x * 0.7) * G.sstep(0.9, 1.4, r) * (1 - G.sstep(1.6, 2.6, r));
    return basin + bank + rolling + bumps + fine + ridge;
  };

  const _n = new THREE.Vector3();
  G.normalAt = function (x, z, out) {
    const e = 0.12;
    const hx = G.heightAt(x + e, z) - G.heightAt(x - e, z);
    const hz = G.heightAt(x, z + e) - G.heightAt(x, z - e);
    return (out || _n).set(-hx, 2 * e, -hz).normalize();
  };

  function detailTexture() {
    const N = 512, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
    const rnd = G.rng(99);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0, a = 0.5, f = 8, tot = 0;
      for (let o = 0; o < 5; o++) { v += a * G.tnoise2(x / N * f, y / N * f, f, f, o * 5 + 3); tot += a; a *= 0.55; f *= 2; }
      v /= tot;
      let g = 0.78 + v * 0.3;
      const sp = G.tnoise2(x / N * 120, y / N * 120, 120, 120, 77);
      if (sp > 0.9) g *= 0.9;
      const k = (y * N + x) * 4;
      const c = Math.min(255, g * 255);
      img.data[k] = c; img.data[k + 1] = c; img.data[k + 2] = c * 0.98; img.data[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }

  G.buildTerrain = function () {
    const N = 420, R = 170, A = 0.2;
    const n1 = N + 1;
    const pos = new Float32Array(n1 * n1 * 3), col = new Float32Array(n1 * n1 * 3), uv = new Float32Array(n1 * n1 * 2);
    const map = (u) => R * (A * u + (1 - A) * u * u * u);
    const cDry = [0.66, 0.52, 0.33], cStraw = [0.72, 0.62, 0.38], cRed = [0.62, 0.40, 0.24], cMud = [0.33, 0.24, 0.16], cWet = [0.20, 0.15, 0.11], cGreen = [0.50, 0.50, 0.26];
    const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = map(i / N * 2 - 1), z = map(j / N * 2 - 1);
      const h = G.heightAt(x, z);
      const k = j * n1 + i;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = x * 0.35; uv[k * 2 + 1] = z * 0.35;
      const r = pondR(x, z);
      const n1v = G.fbm2(x * 0.09, z * 0.09, 3, 11), n2v = G.fbm2(x * 0.7 + 5, z * 0.7, 3, 12);
      let c = mix3(cDry, cStraw, G.sstep(0.35, 0.7, n1v));
      c = mix3(c, cRed, G.sstep(0.55, 0.85, G.fbm2(x * 0.05 + 9, z * 0.05, 3, 13)) * 0.7);
      c = mix3(c, cGreen, G.sstep(0.6, 0.9, n2v) * 0.35 * G.sstep(1.3, 2.4, r));
      const wet = 1 - G.sstep(0.02, 0.2, h + (n2v - 0.5) * 0.12);
      const nearPond = 1 - G.sstep(1.05, 1.9, r);
      c = mix3(c, cMud, Math.max(wet, nearPond * 0.75));
      c = mix3(c, cWet, G.sstep(0.06, -0.08, h) * 1.0);
      const sh = 0.9 + 0.2 * n2v;
      col[k * 3] = c[0] * sh; col[k * 3 + 1] = c[1] * sh; col[k * 3 + 2] = c[2] * sh;
      // linearise
      for (let q = 0; q < 3; q++) col[k * 3 + q] = Math.pow(col[k * 3 + q], 2.2);
    }
    const idx = new Uint32Array(N * N * 6);
    let p = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const tex = detailTexture();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.96, metalness: 0 });
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    return m;
  };
})(window.G);
