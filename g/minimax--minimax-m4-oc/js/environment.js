// Savanna environment: sky dome, sun, ground, grass tufts, acacia trees, distant hills.
(function () {
  'use strict';
  const V3 = THREE.Vector3;
  const NOISE = window.GiraffeMaterial.NOISE_GLSL;
  const srgb = (r, g, b) => new THREE.Color().setRGB(Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2));
  const HALF = 55, TILE = HALF * 2;
  const wrap = (z) => ((z + HALF) % TILE + TILE) % TILE - HALF;
  const hash = (n) => { const s = Math.sin(n * 127.1 + 31.7) * 43758.5453; return s - Math.floor(s); };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const HORIZON = [0.78, 0.82, 0.84];

  function build(scene, camera) {
    const env = { scroll: 0, time: 0 };
    const sunDir = new V3(0.62, 0.66, 0.42).normalize();

    // ---------- lights ----------
    const sun = new THREE.DirectionalLight(0xfff0d6, 3.3);
    sun.position.copy(sunDir).multiplyScalar(30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 5; sc.far = 60;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun); scene.add(sun.target);
    scene.add(new THREE.HemisphereLight(0xbcd6ff, 0xb09a6a, 1.5));
    scene.fog = new THREE.Fog(new THREE.Color().setRGB(HORIZON[0], HORIZON[1], HORIZON[2]), 90, 950);

    // ---------- sky ----------
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uSun: { value: sunDir }, uTime: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform vec3 uSun; uniform float uTime;
        ${NOISE}
        float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(vec3(p, 1.7)); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 zen = vec3(0.10, 0.27, 0.66), hor = vec3(${HORIZON[0].toFixed(3)}, ${HORIZON[1].toFixed(3)}, ${HORIZON[2].toFixed(3)});
          vec3 c = mix(hor, zen, 1.0 - pow(1.0 - h, 3.2));
          float sd = max(dot(d, uSun), 0.0);
          c += vec3(1.0, 0.86, 0.62) * (pow(sd, 900.0) * 30.0 + pow(sd, 40.0) * 0.35 + pow(sd, 6.0) * 0.10);
          // thin high clouds
          if (d.y > 0.01) {
            vec2 uv = d.xz / (d.y + 0.12) * 1.4 + vec2(uTime * 0.004, 0.0);
            float cl = fbm(uv * vec2(1.0, 2.2));
            float cov = smoothstep(0.52, 0.80, cl) * smoothstep(0.01, 0.16, d.y);
            vec3 cc = mix(vec3(1.0, 0.97, 0.93), vec3(0.72, 0.76, 0.82), smoothstep(0.55, 0.9, cl) * 0.5);
            c = mix(c, cc, cov * 0.75);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat);
    sky.renderOrder = -10; sky.frustumCulled = false;
    scene.add(sky);

    // ---------- ground ----------
    const NTREES = 26;
    const treeU = { uTrees: { value: Array.from({ length: NTREES }, () => new THREE.Vector4(0, 0, 1, 0)) } };
    const groundU = { uScroll: { value: 0 } };
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0 });
    groundMat.onBeforeCompile = (sh) => {
      sh.uniforms.uScroll = groundU.uScroll;
      sh.uniforms.uTrees = treeU.uTrees;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uScroll;\nuniform vec4 uTrees[${NTREES}];\n` + NOISE)
        .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
          vec2 gp = vWPos.xz + vec2(0.0, uScroll);
          float dist = length(vWPos - cameraPosition);
          float n1 = vnoise(vec3(gp * 0.030, 1.3));
          float n2 = vnoise(vec3(gp * 0.17, 7.7));
          float n3 = vnoise(vec3(gp * 1.3, 3.1));
          float n4 = vnoise(vec3(gp * 7.0, 5.5));
          float n5 = vnoise(vec3(gp * 31.0, 9.5));
          vec3 dry = srgb(vec3(0.74, 0.63, 0.40)), green = srgb(vec3(0.52, 0.53, 0.28)), earth = srgb(vec3(0.60, 0.46, 0.31));
          vec3 c = mix(dry, green, smoothstep(0.42, 0.72, n1 * 0.65 + n2 * 0.35) * 0.75);
          c = mix(c, earth, smoothstep(0.58, 0.78, n2 * 0.55 + n3 * 0.45) * 0.55);
          float fine = smoothstep(70.0, 6.0, dist);
          c *= 0.80 + 0.30 * n3 + 0.16 * n4 * fine + 0.14 * n5 * fine * fine;
          float track = exp(-vWPos.x * vWPos.x / 1.6);
          c = mix(c, earth * (0.9 + 0.2 * n4), track * 0.45);
          // soft canopy shadows under the acacias (the shadow map only covers the area around the giraffe)
          float tsh = 0.0;
          for (int i = 0; i < ${NTREES}; i++) {
            vec4 t = uTrees[i];
            tsh = max(tsh, (1.0 - smoothstep(0.45, 1.0, length(vWPos.xz - t.xy) / t.z)) * t.w);
          }
          diffuseColor.rgb = c * (1.0 - 0.52 * tsh);`);
    };
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1100, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ---------- grass tufts ----------
    const N = 60000, BL = 5;
    {
      const pos = [], idx = [];
      const w = 0.021;
      for (let k = 0; k < BL; k++) {
        const o = k * 5, a = k / BL * Math.PI * 2 + 0.4, c = Math.cos(a), sn = Math.sin(a);
        const P = (x, y, z) => pos.push(c * 0.035 + c * x - sn * z, y, sn * 0.035 + sn * x + c * z);
        P(-w, 0, 0); P(w, 0, 0); P(-w * 0.8, 0.5, 0.06); P(w * 0.8, 0.5, 0.06); P(0, 1, 0.26);
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
      }
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0).map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      const off = new Float32Array(N * 3), info = new Float32Array(N * 2);
      let i = 0;
      while (i < N) {
        const x = (rnd() * 2 - 1) * HALF, z = (rnd() * 2 - 1) * HALF;
        // patchy density, thinner on the animal's track
        const dens = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.21 + 1.3) * Math.sin(z * 0.17 + 0.4) + 0.35 * Math.sin(x * 0.63 + z * 0.41), 1.0);
        const track = Math.abs(x) < 1.3 ? 0.35 : 1;
        if (rnd() > dens * track) continue;
        off[i * 3] = x; off[i * 3 + 1] = z; off[i * 3 + 2] = 0.15 + 0.30 * Math.pow(rnd(), 1.6);
        info[i * 2] = rnd() * Math.PI * 2; info[i * 2 + 1] = rnd();
        i++;
      }
      g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
      g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
      g.instanceCount = N;
      const grassU = { uScroll: groundU.uScroll, uTime: { value: 0 } };
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uScroll = grassU.uScroll; sh.uniforms.uTime = grassU.uTime;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            attribute vec3 aOffset; attribute vec2 aInfo; uniform float uScroll; uniform float uTime;
            varying float vH; varying float vTint;`)
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
            float gcs = cos(aInfo.x), gsn = sin(aInfo.x);
            objectNormal = normalize(vec3(0.0, 1.0, 0.0) + 0.25 * vec3(gsn, 0.0, gcs));`)
          .replace('#include <begin_vertex>', `
            vec3 transformed = position;
            float gz = mod(aOffset.y - uScroll + ${HALF.toFixed(1)}, ${TILE.toFixed(1)}) - ${HALF.toFixed(1)};
            float edge = smoothstep(${HALF.toFixed(1)}, ${(HALF * 0.72).toFixed(1)}, max(abs(gz), abs(aOffset.x)));
            float hgt = aOffset.z * (0.7 + 0.6 * fract(aInfo.y * 7.13)) * edge;
            float sway = sin(uTime * 1.6 + aOffset.x * 0.7 + aOffset.y * 0.5) * 0.07 + sin(uTime * 2.9 + aOffset.x * 1.9) * 0.025;
            float bx = transformed.x * (0.8 + hgt), bz = transformed.z * hgt;
            transformed = vec3(gcs * bx - gsn * bz, transformed.y * hgt, gsn * bx + gcs * bz);
            transformed.x += sway * position.y * position.y * (0.4 + hgt);
            transformed += vec3(aOffset.x, 0.0, gz);
            vH = position.y; vTint = aInfo.y;`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vH;\nvarying float vTint;\n' + NOISE)
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
          .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
            vec3 root = srgb(vec3(0.58, 0.47, 0.28)), tip = srgb(vec3(0.86, 0.76, 0.50));
            vec3 gc = mix(root, tip, pow(vH, 0.8));
            gc = mix(gc, gc * vec3(0.80, 0.95, 0.62), step(0.72, vTint) * 0.6);
            gc *= 0.86 + 0.28 * fract(vTint * 13.7);
            diffuseColor.rgb = gc;`);
      };
      const grass = new THREE.Mesh(g, mat);
      grass.frustumCulled = false; grass.receiveShadow = true;
      scene.add(grass);
      env.grassU = grassU;
    }

    // ---------- acacia trees ----------
    function tube(pts, radii, seg, colA, colB, out) {
      const n = pts.length;
      let prevN = new V3(1, 0, 0);
      for (let i = 0; i < n; i++) {
        const t = new V3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
        const nx = prevN.clone().addScaledVector(t, -prevN.dot(t)).normalize();
        prevN = nx;
        const ny = new V3().crossVectors(t, nx);
        const c = colA.clone().lerp(colB, i / (n - 1));
        for (let j = 0; j <= seg; j++) {
          const a = j / seg * Math.PI * 2;
          const d = nx.clone().multiplyScalar(Math.cos(a)).addScaledVector(ny, Math.sin(a));
          out.pos.push(pts[i].x + d.x * radii[i], pts[i].y + d.y * radii[i], pts[i].z + d.z * radii[i]);
          out.nor.push(d.x, d.y, d.z);
          out.col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
        const a = i * (seg + 1) + j, b2 = a + 1, c = a + seg + 1, d = c + 1;
        out.idx.push(a, b2, c, b2, d, c);
      }
    }
    function blob(c, rx, ry, rz, sd, out) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.attributes.position;
      const base = out.pos.length / 3;
      const dark = srgb(0.27, 0.33, 0.14), light = srgb(0.53, 0.58, 0.28);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const nn = 0.78 + 0.44 * hash(Math.round(x * 50) * 7.1 + Math.round(y * 50) * 13.3 + Math.round(z * 50) * 29.7 + sd);
        const flat = y < 0 ? 0.55 : 1.0;
        out.pos.push(c.x + x * rx * nn, c.y + y * ry * nn * flat, c.z + z * rz * nn);
        const nrm = new V3(x / rx, y / ry, z / rz).normalize();
        out.nor.push(nrm.x, nrm.y, nrm.z);
        const k = Math.min(1, Math.max(0, 0.45 + 0.5 * y + 0.25 * (nn - 1)));
        const col = dark.clone().lerp(light, k);
        out.col.push(col.r, col.g, col.b);
      }
      for (let i = 0; i < p.count; i++) out.idx.push(base + i);
    }
    function makeAcacia(sd) {
      seed = sd * 7919 + 13;
      const out = { pos: [], nor: [], col: [], idx: [] };
      const barkA = srgb(0.40, 0.33, 0.27), barkB = srgb(0.55, 0.47, 0.38);
      const H = 2.0 + rnd() * 1.2;
      const lean = new V3((rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9);
      const fork = new V3(lean.x, H, lean.z);
      tube([new V3(0, -0.2, 0), new V3(lean.x * 0.35, H * 0.5, lean.z * 0.35), fork], [0.30, 0.22, 0.19], 8, barkA, barkB, out);
      const nl = 3 + Math.floor(rnd() * 3);
      const top = H + 2.4 + rnd() * 1.2;
      for (let k = 0; k < nl; k++) {
        const a = k / nl * Math.PI * 2 + rnd() * 0.8;
        const sp = 2.2 + rnd() * 1.6;
        const end = new V3(fork.x + Math.cos(a) * sp, top - 0.5 - rnd() * 0.5, fork.z + Math.sin(a) * sp);
        const mid = new V3(fork.x + Math.cos(a) * sp * 0.35, H + (top - H) * 0.6, fork.z + Math.sin(a) * sp * 0.35);
        tube([fork, mid, end], [0.19, 0.13, 0.07], 6, barkA, barkB, out);
        blob(new V3(end.x, end.y + 0.25, end.z), 2.1 + rnd() * 0.9, 0.62 + rnd() * 0.25, 2.1 + rnd() * 0.9, sd * 31 + k, out);
      }
      blob(new V3(fork.x, top + 0.1, fork.z), 2.8, 0.85, 2.8, sd * 17, out);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
      g.setIndex(out.idx);
      return g;
    }
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0 });
    const trees = [];
    const TREE_TILE = 360;
    const treeSpecs = [];
    for (let i = 0; i < NTREES; i++) {
      const sideSign = i % 2 ? 1 : -1;
      treeSpecs.push({ x: sideSign > 0 ? 22 + rnd() * 70 : -(14 + rnd() * 70), z: (rnd() * 2 - 1) * TREE_TILE / 2, s: 0.8 + rnd() * 0.7, sd: i + 1 });
    }
    for (const sp of treeSpecs) {
      const m = new THREE.Mesh(makeAcacia(sp.sd), treeMat);
      m.scale.setScalar(sp.s);
      m.rotation.y = rnd() * 6.28;
      m.castShadow = false; m.receiveShadow = true;
      m.position.x = sp.x;
      m.userData.z0 = sp.z;
      scene.add(m);
      trees.push(m);
    }

    // ---------- distant hills ----------
    {
      const seg = 160, R0 = 700;
      const pos = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2;
        const hgt = 8 + 42 * Math.pow(0.5 + 0.5 * Math.sin(a * 3.0 + 1.0) * Math.sin(a * 1.0 + 0.3), 2.0) + 12 * hash(i * 1.37) + 6 * Math.sin(a * 17.0);
        pos.push(Math.cos(a) * R0, -2, Math.sin(a) * R0, Math.cos(a) * (R0 + 60), hgt, Math.sin(a) * (R0 + 60));
        if (i < seg) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: srgb(0.34, 0.41, 0.48), side: THREE.DoubleSide }));
      scene.add(hills);
    }

    env.update = (distance, time) => {
      groundU.uScroll.value = distance;
      env.grassU.uTime.value = time;
      skyMat.uniforms.uTime.value = time;
      const off = sunDir.clone().multiplyScalar(-6.0 / sunDir.y);
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i], s = t.scale.x;
        t.position.z = ((t.userData.z0 - distance + TREE_TILE / 2) % TREE_TILE + TREE_TILE) % TREE_TILE - TREE_TILE / 2;
        treeU.uTrees.value[i].set(t.position.x + off.x * s, t.position.z + off.z * s, 4.4 * s, 1);
      }
      sky.position.copy(camera.position);
    };
    env.sun = sun; env.sunDir = sunDir;
    return env;
  }

  window.GiraffeEnv = { build };
})();
