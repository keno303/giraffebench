// world.js — East African savanna: sky dome, sun + sky light, scrolling ground, grass tufts, acacias, distant hills.
(function (global) {
  'use strict';
  const V3 = THREE.Vector3;

  function rng(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const NOISE_GLSL = /* glsl */`
    float wHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float wNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
    }
    float wFbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * wNoise(p); p = p * 2.03 + 17.3; a *= 0.5; } return s; }
  `;

  const HORIZON = [0.74, 0.68, 0.56];   // linear RGB

  function createWorld(scene) {
    const sunDir = new V3(0.80, 0.62, 0.42).normalize();          // direction towards the sun
    const uniforms = { uScroll: { value: 0 }, uTime: { value: 0 } };
    const world = { sunDir, uniforms };

    // ------------------------------------------------------------ sky
    scene.fog = new THREE.Fog(new THREE.Color().setRGB(HORIZON[0], HORIZON[1], HORIZON[2]), 70, 950);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: sunDir }, uTime: uniforms.uTime },
      vertexShader: /* glsl */`varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uSun; uniform float uTime; varying vec3 vDir;
        ${NOISE_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 zen = vec3(0.045, 0.16, 0.52), mid = vec3(0.22, 0.43, 0.80), hor = vec3(${HORIZON.join(',')});
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.26, h));
          col = mix(col, zen, smoothstep(0.2, 0.95, h));
          float sd = max(dot(d, uSun), 0.0);
          col += vec3(1.0, 0.80, 0.52) * (pow(sd, 1200.0) * 8.0 + pow(sd, 60.0) * 0.4 + pow(sd, 6.0) * 0.14);
          if (h > 0.0) {
            vec2 uv = d.xz / (h + 0.14) * 0.5 + vec2(uTime * 0.003, 0.0);
            float c = wFbm(uv * 1.25);
            float cov = smoothstep(0.52, 0.80, c) * smoothstep(0.015, 0.20, h);
            vec3 ccol = mix(vec3(0.62, 0.65, 0.72), vec3(1.0, 0.97, 0.92), smoothstep(0.50, 0.85, c + 0.2 * sd));
            col = mix(col, ccol, cov * 0.8);
          }
          col = mix(col, hor * 0.9, smoothstep(0.0, -0.05, h));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);

    // ------------------------------------------------------------ distant hills (static, hazy)
    {
      const N = 420, R = 1500, pos = [], col = [], idx = [];
      const hAt = (a) => {
        const f = (x) => 0.5 * Math.sin(x * 1.0 + 1.3) + 0.27 * Math.sin(x * 2.3 + 4.1) + 0.14 * Math.sin(x * 5.1 + 0.7) + 0.08 * Math.sin(x * 11.0 + 2.0);
        let h = 22 + 46 * (0.5 + 0.5 * f(a * 2.2));
        const dA = Math.atan2(Math.sin(a - 2.2), Math.cos(a - 2.2));
        h += 330 * Math.exp(-Math.pow(dA / 0.20, 2)) * (0.85 + 0.15 * f(a * 9.0));      // the big massif
        const dB = Math.atan2(Math.sin(a + 1.3), Math.cos(a + 1.3));
        h += 120 * Math.exp(-Math.pow(dB / 0.45, 2)) * (0.8 + 0.2 * f(a * 6.0));
        return Math.min(h, 352 + 14 * f(a * 17.0));
      };
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, h = hAt(a), x = Math.cos(a) * R, z = Math.sin(a) * R;
        pos.push(x, -4, z, x, h, z);
        const t = Math.min(h / 330, 1);
        col.push(HORIZON[0], HORIZON[1], HORIZON[2], 0.50 - 0.16 * t, 0.56 - 0.13 * t, 0.66 - 0.08 * t);
        if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      scene.add(m);
    }

    // ------------------------------------------------------------ lights
    const sun = new THREE.DirectionalLight(0xfff0dc, 3.3);
    sun.position.copy(sunDir).multiplyScalar(40).add(new V3(0.5, 2, 0));
    sun.target.position.set(0.5, 2, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const sc = sun.shadow.camera;
    sc.left = -8; sc.right = 8; sc.top = 9; sc.bottom = -9; sc.near = 5; sc.far = 80;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 3;
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0xb48f5c, 1.25));
    const fill = new THREE.DirectionalLight(0xc4d6ff, 0.45);
    fill.position.set(-0.5, 0.35, -0.8).multiplyScalar(30);
    scene.add(fill);

    // ------------------------------------------------------------ ground
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0 });
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uScroll = uniforms.uScroll;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nuniform float uScroll;\n' + NOISE_GLSL)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          {
            vec2 gp = vWp.xz + vec2(uScroll, 0.0);
            float dist = length(vWp.xz - cameraPosition.xz);
            float n1 = wFbm(gp * 0.05), n2 = wFbm(gp * 0.42 + 31.0);
            float n3 = wNoise(gp * 4.5), n4 = wNoise(gp * 23.0), n5 = wNoise(gp * 0.9 + 5.0);
            vec3 dirt = vec3(0.185, 0.100, 0.045), grass = vec3(0.40, 0.275, 0.095), straw = vec3(0.60, 0.47, 0.21);
            vec3 c = mix(dirt, grass, smoothstep(0.34, 0.62, n1 * 0.55 + n2 * 0.45));
            c = mix(c, straw, smoothstep(0.42, 0.75, n2 * 0.6 + n5 * 0.4) * 0.65);
            float df = 1.0 - smoothstep(6.0, 70.0, dist);
            c *= mix(1.0, mix(0.80, 1.14, n3) * mix(0.90, 1.08, n4), df);
            diffuseColor.rgb = c;
          }`);
    };
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1700, 96), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ------------------------------------------------------------ grass tufts (two tiles that wrap as the world scrolls)
    const TILE = 48;
    {
      const r = rng(7), pos = [], nor = [], col = [], idx = [];
      const blades = 11;
      for (let b = 0; b < blades; b++) {
        const a = r() * Math.PI * 2, rad = r() * 0.06, bx = Math.cos(a) * rad, bz = Math.sin(a) * rad;
        const h = 0.09 + r() * 0.22, lean = 0.04 + r() * 0.13, la = a + (r() - 0.5) * 1.2, w = 0.006 + r() * 0.006;
        const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean, wx = -Math.sin(la) * w, wz = Math.cos(la) * w;
        const base = pos.length / 3;
        const P = (x, y, z, t) => { pos.push(x, y, z); nor.push(0, 1, 0); col.push(0.30 + 0.30 * t, 0.225 + 0.27 * t, 0.085 + 0.14 * t); };
        P(bx - wx, 0, bz - wz, 0); P(bx + wx, 0, bz + wz, 0);
        P(bx + lx * 0.35 - wx * 0.7, h * 0.55, bz + lz * 0.35 - wz * 0.7, 0.55); P(bx + lx * 0.35 + wx * 0.7, h * 0.55, bz + lz * 0.35 + wz * 0.7, 0.55);
        P(bx + lx, h, bz + lz, 1);
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uniforms.uTime;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec3 ip = instanceMatrix[3].xyz;
              float wv = sin(uTime * 1.9 + ip.x * 0.7 + ip.z * 0.9) * 0.6 + sin(uTime * 3.3 + ip.x * 1.9 + ip.z * 0.4) * 0.3;
              transformed.x += wv * 0.30 * position.y * position.y;
              transformed.z += wv * 0.10 * position.y * position.y;
            #endif`);
      };
      const N = 6500;
      const mesh = new THREE.InstancedMesh(g, mat, N * 2);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(), up = new V3(0, 1, 0);
      for (let i = 0; i < N * 2; i++) {
        const tile = i < N ? 0 : 1;
        p.set(r() * TILE + tile * TILE, 0, (Math.pow(r(), 1.35) * 2 - 1) * TILE * 0.5);
        // keep the giraffe's track clear so the hooves stay visible
        if (Math.abs(p.z) < 1.3) p.z = (r() < 0.5 ? -1 : 1) * (1.3 + r() * 3.0);
        const sc = 0.7 + r() * 0.9;
        q.setFromAxisAngle(up, r() * Math.PI * 2);
        m4.compose(p, q, s.set(sc, sc * (0.8 + r() * 0.5), sc));
        mesh.setMatrixAt(i, m4);
      }
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // scattered stones
      const stoneGeo = new THREE.IcosahedronGeometry(1, 1);
      const sp = stoneGeo.attributes.position, sn = stoneGeo.attributes.normal, scol = [];
      for (let i = 0; i < sp.count; i++) {
        const k = 0.75 + 0.5 * Math.abs(Math.sin(sp.getX(i) * 5.1 + sp.getY(i) * 3.3) * Math.cos(sp.getZ(i) * 4.7));
        scol.push(0.20 * k, 0.165 * k, 0.125 * k);
      }
      stoneGeo.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3));
      const stones = new THREE.InstancedMesh(stoneGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 260);
      for (let i = 0; i < 260; i++) {
        const tile = i < 130 ? 0 : 1;
        p.set(r() * TILE + tile * TILE, 0, (r() * 2 - 1) * TILE * 0.5);
        if (Math.abs(p.z) < 1.0) p.z = (r() < 0.5 ? -1 : 1) * (1.0 + r() * 3.0);
        const sc = 0.04 + Math.pow(r(), 2.5) * 0.22;
        q.setFromAxisAngle(up, r() * Math.PI * 2);
        m4.compose(p.set(p.x, sc * 0.25, p.z), q, s.set(sc * (0.8 + r() * 0.6), sc * (0.45 + r() * 0.3), sc * (0.8 + r() * 0.6)));
        stones.setMatrixAt(i, m4);
      }
      stones.receiveShadow = true;
      stones.frustumCulled = false;
      const grp = new THREE.Group();
      grp.add(mesh, stones);
      scene.add(grp);
      world._grass = grp;
    }

    // ------------------------------------------------------------ acacia trees (umbrella thorn) + soft ground shadows
    const TREE_TILE = 320;
    {
      const r = rng(11);
      const parts = [];
      const limb = (a, b, r0, r1, rad) => {
        const d = new V3().subVectors(b, a), len = d.length();
        const g = new THREE.CylinderGeometry(r1, r0, len, rad, 1, true);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize());
        m.compose(new V3().addVectors(a, b).multiplyScalar(0.5), q, new V3(1, 1, 1));
        parts.push({ geo: g, matrix: m, color: (v) => { const k = 0.8 + 0.4 * Math.abs(Math.sin(v.y * 5.0 + v.x * 9.0)); return [0.105 * k, 0.075 * k, 0.05 * k]; } });
      };
      const top = new V3(0.25, 2.7, 0.1);
      limb(new V3(0, -0.1, 0), new V3(0.12, 1.4, 0.05), 0.36, 0.27, 9);
      limb(new V3(0.12, 1.4, 0.05), top, 0.27, 0.22, 9);
      const lobes = [[0.2, 6.35, 0.1, 3.4, 0.8, 3.4]];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + r() * 0.5, d = 2.4 + r() * 1.7;
        const e = new V3(top.x + Math.cos(a) * d, 5.35 + r() * 0.75, top.z + Math.sin(a) * d);
        limb(top, e, 0.16, 0.045, 6);
        // twig fork
        const a2 = a + (r() - 0.5) * 1.2, e2 = new V3(e.x + Math.cos(a2) * 1.3, e.y + 0.45, e.z + Math.sin(a2) * 1.3);
        limb(e, e2, 0.06, 0.025, 5);
      }
      for (let k = 0; k < 22; k++) {
        const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 4.9;
        const rad = 1.15 + r() * 1.25;
        lobes.push([0.2 + Math.cos(a) * d, 6.05 + 0.5 * (1 - d / 4.9) + (r() - 0.5) * 0.5, 0.1 + Math.sin(a) * d, rad, 0.42 + r() * 0.3, rad * (0.8 + r() * 0.4)]);
      }
      const ico = new THREE.IcosahedronGeometry(1, 3);
      lobes.forEach((L, li) => {
        const m = new THREE.Matrix4().compose(new V3(L[0], L[1], L[2]), new THREE.Quaternion(), new V3(1, 1, 1));
        const seed = li * 3.7;
        parts.push({
          geo: ico, matrix: m,
          displace: (v, n) => {
            const nz = 1 + 0.30 * Math.sin(n.x * 3.1 + seed) * Math.sin(n.y * 2.7 + seed * 1.3) * Math.sin(n.z * 3.3 + seed * 0.7) + 0.16 * Math.sin(n.x * 7.3 + n.z * 6.1 + seed);
            const yy = n.y < 0 ? n.y * 0.42 : n.y;
            v.set(L[0] + n.x * L[3] * nz, L[1] + yy * L[4] * nz, L[2] + n.z * L[5] * nz);
          },
          color: (v, n) => {
            const k = 0.70 + 0.55 * (0.5 + 0.5 * Math.sin(v.x * 2.3 + v.z * 1.7 + v.y * 3.0)) + 0.45 * n.y;
            return [0.095 * k, 0.125 * k, 0.034 * k];
          },
        });
      });
      const pos = [], nor = [], col = [], idx = [];
      const v = new V3(), n = new V3();
      for (const part of parts) {
        const g = part.geo, P = g.attributes.position, Nn = g.attributes.normal, base = pos.length / 3;
        const nm = new THREE.Matrix3().getNormalMatrix(part.matrix);
        for (let i = 0; i < P.count; i++) {
          if (part.displace) {
            n.fromBufferAttribute(P, i).normalize();
            part.displace(v, n);
            n.set(n.x / 1, n.y * 2.2, n.z / 1).normalize();
          } else {
            v.fromBufferAttribute(P, i).applyMatrix4(part.matrix);
            n.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize();
          }
          pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
          const c = part.color(v, n);
          col.push(c[0], c[1], c[2]);
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
        else for (let i = 0; i < P.count; i++) idx.push(base + i);
      }
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      tg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      tg.setIndex(idx);
      const trees = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true }), 22);

      // blob shadow texture
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 6, 64, 64, 64);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
      const blobTex = new THREE.CanvasTexture(cv);
      const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
      const blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, color: 0x1a1208, fog: true }), 22);
      blobs.renderOrder = 1;

      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(), up = new V3(0, 1, 0);
      const sunXZ = new V3(sunDir.x, 0, sunDir.z).normalize(), tanEl = sunDir.y / Math.hypot(sunDir.x, sunDir.z);
      const yaw = Math.atan2(sunXZ.x, sunXZ.z);
      for (let i = 0; i < 22; i++) {
        const tile = i < 11 ? 0 : 1;
        const zSide = i % 2 === 0 ? 1 : -1;
        p.set(r() * TREE_TILE + tile * TREE_TILE, 0, zSide * (15 + Math.pow(r(), 1.5) * 110));
        const sc = 0.75 + r() * 0.65;
        q.setFromAxisAngle(up, r() * Math.PI * 2);
        m4.compose(p, q, s.set(sc, sc, sc));
        trees.setMatrixAt(i, m4);
        const off = 5.9 * sc / tanEl;
        const sp = new V3(p.x - sunXZ.x * off, 0.03, p.z - sunXZ.z * off);
        q.setFromAxisAngle(up, yaw);
        m4.compose(sp, q, s.set(10.5 * sc, 1, 13.5 * sc));
        blobs.setMatrixAt(i, m4);
      }
      trees.frustumCulled = false; blobs.frustumCulled = false;
      const grp = new THREE.Group();
      grp.add(trees, blobs);
      scene.add(grp);
      world._trees = grp;
    }

    world.update = function (dist, time) {
      uniforms.uScroll.value = dist;
      uniforms.uTime.value = time;
      world._grass.position.x = -TILE * 0.5 - (dist % TILE);
      world._trees.position.x = -TREE_TILE * 0.5 - (dist % TREE_TILE);
    };
    return world;
  }

  global.createWorld = createWorld;
})(window);
