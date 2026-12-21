'use strict';
(function () {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  G.SUN = V(0.50, 0.55, 0.62).normalize();
  const HORIZON = new THREE.Color(0xe3cfa8);

  function buildSky(scene) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: G.SUN }, horizon: { value: HORIZON }, zenith: { value: new THREE.Color(0x4f86c4) } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
varying vec3 vD; uniform vec3 sun, horizon, zenith;
${G.GLSL_NOISE}
void main(){
  vec3 d = normalize(vD);
  float h = max(d.y, 0.0);
  vec3 c = mix(horizon, zenith, pow(smoothstep(0.0, 0.65, h), 0.7));
  float s = max(dot(d, sun), 0.0);
  c += vec3(1.0, 0.82, 0.52) * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.22);
  if (d.y > 0.0) {
    vec3 p = vec3(d.xz / (d.y + 0.16) * 1.6, 0.0);
    float n = fbm3(p) + 0.5 * fbm3(p * 3.1);
    float cl = smoothstep(0.68, 1.02, n) * smoothstep(0.02, 0.2, d.y);
    c = mix(c, vec3(1.0, 0.95, 0.86), cl * 0.8);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), m);
    scene.add(sky);
  }

  function buildLights(scene) {
    scene.add(new THREE.HemisphereLight(0xbcd6f5, 0x9a7a50, 1.15));
    const sun = new THREE.DirectionalLight(0xffe2b4, 3.1);
    const target = V(4, 1, -1);
    sun.position.copy(G.SUN).multiplyScalar(30).add(target);
    sun.target.position.copy(target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const c = sun.shadow.camera;
    c.left = -13; c.right = 13; c.top = 13; c.bottom = -13; c.near = 5; c.far = 65;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.018;
    sun.shadow.radius = 2.5;
    scene.add(sun, sun.target);
    // soft fill so the flanks stay readable when orbiting to the shaded side
    const fill = new THREE.DirectionalLight(0xc8d8f0, 0.7);
    fill.position.set(-0.5, 0.35, -0.75);
    scene.add(fill);
  }

  function rockGeometry(seed, detail) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.attributes.position;
    const v = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + 0.35 * G.fbm2(v.x * 1.7 + seed, v.y * 1.7 + v.z * 1.3, 3) + 0.14 * G.noise2(v.z * 4 + seed, v.x * 4 - v.y * 3);
      v.multiplyScalar(n);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }

  function buildRocks(scene, anim, rnd, clear) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8b7a66, roughness: 0.92 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP;\n' + G.GLSL_NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= 0.55 + 0.65 * fbm3(vP * 7.0) + 0.3 * vnoise(vP * 45.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.1, 0.045), 1.0 - smoothstep(0.0, 0.16, vP.y - 0.1 * vnoise(vP * 9.0)));`);
    };
    const geos = [rockGeometry(1, 12), rockGeometry(9, 12), rockGeometry(23, 12)];
    const pebble = rockGeometry(5, 1);
    function rock(x, z, s, sink) {
      const m = new THREE.Mesh(s < 0.1 ? pebble : geos[Math.floor(rnd() * 3)], mat);
      m.scale.set(s * (0.9 + rnd() * 0.6), s * (0.5 + rnd() * 0.3), s * (0.8 + rnd() * 0.5));
      m.position.set(x, G.height(x, z) + s * sink, z);
      m.rotation.y = rnd() * 6.28;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }
    for (const [x, z, s] of [[-3.6, -1.4, 0.55], [-3.1, -2.2, 0.3], [-3.9, -0.6, 0.22], [-1.6, -3.4, 0.4], [1.1, 3.6, 0.2],
      [-2.7, 2.6, 0.45], [-3.4, 2.2, 0.2], [12, 3, 0.6], [1.5, -6.5, 0.7], [-8, 4, 0.8]]) rock(x, z, s, 0.2);
    for (let i = 0; i < 380; i++) {
      const a = rnd() * 6.28, r = 3 + Math.pow(rnd(), 1.5) * 13;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (clear(x, z, 0.3)) rock(x, z, 0.015 + 0.05 * rnd() * rnd(), 0.15);
    }
    // the stone the calf trips on, with a protruding root beside it
    const tr = anim.calf.rock;
    const m = new THREE.Mesh(geos[1], mat);
    m.scale.set(0.11, 0.085, 0.09);
    m.position.set(tr.x, tr.y + 0.025, tr.z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    const pts = [[-0.45, -0.04, 0.12], [-0.2, 0.035, 0.03], [0.05, 0.055, -0.02], [0.3, 0.02, -0.1], [0.5, -0.05, -0.12]]
      .map(p => V(tr.x + p[2], G.height(tr.x + p[2], tr.z + p[0]) + p[1] * 0.8, tr.z + p[0]));
    const root = new THREE.Mesh(G.tube(pts, [0.02, 0.03, 0.028, 0.022, 0.012], 8),
      new THREE.MeshStandardMaterial({ color: 0x5b4029, roughness: 0.95 }));
    root.castShadow = root.receiveShadow = true;
    scene.add(root);
  }

  const windTime = { value: 0 };
  function sway(material, amount) {
    material.onBeforeCompile = sh => {
      sh.uniforms.uT = windTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 o = instanceMatrix[3].xyz;
  float w = 6.28318530718 / ${G.LOOP.toFixed(1)};
  float s = sin(uT * w * 7.0 + o.x * 0.7 + o.z * 0.5) + 0.5 * sin(uT * w * 13.0 + o.z * 1.9);
  float k = transformed.y * transformed.y * ${amount.toFixed(3)};
  transformed.x += s * k; transformed.z += s * k * 0.5;
}`);
    };
    material.customProgramCacheKey = () => 'sway' + amount;
    return material;
  }

  function bladeClump(rnd, blades, h, spread, width) {
    const pos = [], col = [], nor = [], idx = [];
    for (let b = 0; b < blades; b++) {
      const a = rnd() * 6.28, r = rnd() * spread;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      const lean = 0.15 + rnd() * 0.55, len = h * (0.5 + rnd() * 0.6), w = width * (0.6 + rnd() * 0.7);
      const base = pos.length / 3;
      const px = -Math.sin(a), pz = Math.cos(a);
      for (let i = 0; i <= 3; i++) {
        const u = i / 3;
        const out = lean * len * u * u, y = len * u * (1 - 0.3 * lean * u), ww = w * (1 - u * 0.92);
        for (const s of [-1, 1]) {
          pos.push(bx + Math.cos(a) * out + px * ww * s, y, bz + Math.sin(a) * out + pz * ww * s);
          nor.push(Math.cos(a) * 0.3, 0.95, Math.sin(a) * 0.3);
          const k = 0.5 + 0.6 * u;
          col.push(k, k, k);
        }
      }
      for (let i = 0; i < 3; i++) {
        const q = base + i * 2;
        idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }

  function scatter(scene, geo, mat, count, place) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const o = new THREE.Object3D();
    let n = 0;
    for (let i = 0; i < count * 4 && n < count; i++) {
      const color = place(o);
      if (!color) continue;
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      mesh.setColorAt(n, color);
      n++;
    }
    mesh.count = n;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  function buildGrass(scene, rnd, clear) {
    const mat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.1);
    const c = new THREE.Color();
    const cols = [0xd8b86a, 0xc9a455, 0xa99a4c, 0x8c8a40, 0xe0c687].map(h => new THREE.Color(h));
    const tuft = (rMin, rMax, sMin, sMax, margin) => o => {
      const a = rnd() * 6.28, r = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (G.poolRadius(x, z) < 1.28) return null;
      const patch = G.fbm2(x * 0.45 + 8, z * 0.45, 3);
      if (patch < -0.02 && rnd() < 0.9) return null;
      const near = !clear(x, z, margin);
      if (near && rnd() < 0.82) return null;
      o.position.set(x, G.height(x, z) - 0.015, z);
      o.rotation.set(0, rnd() * 6.28, 0);
      o.scale.setScalar((sMin + rnd() * (sMax - sMin)) * (near ? 0.4 : 1) * (1 + patch * 0.6));
      return c.copy(cols[Math.floor(rnd() * cols.length)]).multiplyScalar(0.85 + rnd() * 0.3);
    };
    scatter(scene, bladeClump(rnd, 22, 0.34, 0.11, 0.0065), mat, 3200, tuft(3, 17, 0.45, 1.2, 0.55));
    scatter(scene, bladeClump(rnd, 14, 0.42, 0.16, 0.011), mat, 5200, tuft(15, 60, 0.7, 1.5, 0.6));
    scatter(scene, bladeClump(rnd, 8, 0.1, 0.09, 0.005), mat, 2600, tuft(3, 14, 0.5, 1.1, 0.2));
    // reeds on the far bank
    const reed = sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.035);
    scatter(scene, bladeClump(rnd, 16, 0.9, 0.12, 0.012), reed, 120, o => {
      const a = Math.PI * (0.78 + rnd() * 0.85);
      const r = 2.85 + rnd() * 0.65;
      const x = Math.cos(a) * r * 1.08, z = Math.sin(a) * r;
      if (G.noise2(a * 6, 1) < -0.15) return null;
      o.position.set(x, G.height(x, z) - 0.03, z);
      o.rotation.set(0, rnd() * 6.28, 0);
      o.scale.setScalar(0.45 + rnd() * 0.7);
      return c.set(rnd() < 0.5 ? 0x7d8a3a : 0x9a9448);
    });
  }

  function buildTrees(scene, rnd) {
    const bark = new THREE.MeshStandardMaterial({ color: 0x5c4634, roughness: 0.95 });
    const leafMat = sway(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, emissive: 0x151d08 }), 0.02);
    // one clump of small leaves, shared by all canopies
    const pos = [], nor = [], idx = [];
    for (let i = 0; i < 130; i++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd());
      const c = V(Math.cos(a) * r, (rnd() - 0.4) * 0.3 * (1.2 - r), Math.sin(a) * r);
      const u = V(rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5).normalize().multiplyScalar(0.11);
      const w = V(-u.z, 0.02, u.x).multiplyScalar(0.55);
      const b = pos.length / 3;
      for (const p of [c.clone().add(u), c.clone().add(w), c.clone().sub(u), c.clone().sub(w)]) {
        pos.push(p.x, p.y, p.z); nor.push(c.x * 0.3, 1, c.z * 0.3);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const leaves = new THREE.BufferGeometry();
    leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    leaves.setIndex(idx);

    const clumps = [];
    function acacia(x, z, h) {
      const base = V(x, G.height(x, z) - 0.1, z);
      const fork = base.clone().add(V((rnd() - 0.5) * h * 0.15, h * 0.45, (rnd() - 0.5) * h * 0.15));
      const add = (pts, r0, r1) => {
        const curve = new THREE.CatmullRomCurve3(pts);
        const p = curve.getPoints(10);
        const m = new THREE.Mesh(G.tube(p, p.map((_, i) => G.lerp(r0, r1, i / 10)), 9), bark);
        m.castShadow = true;
        scene.add(m);
      };
      add([base, base.clone().lerp(fork, 0.5).add(V(h * 0.03, 0, 0)), fork], h * 0.045, h * 0.03);
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.28 + rnd(), r = h * (0.3 + rnd() * 0.3);
        const end = V(x + Math.cos(a) * r, base.y + h * (0.86 + rnd() * 0.14), z + Math.sin(a) * r);
        const mid = fork.clone().lerp(end, 0.45).add(V(0, h * 0.09, 0));
        add([fork, mid, end], h * 0.022, h * 0.006);
        clumps.push([end, h * (0.22 + rnd() * 0.1)]);
        clumps.push([end.clone().add(V((rnd() - 0.5) * h * 0.2, -h * 0.02, (rnd() - 0.5) * h * 0.2)), h * 0.2]);
        clumps.push([end.clone().add(V((rnd() - 0.5) * h * 0.3, h * 0.04, (rnd() - 0.5) * h * 0.3)), h * (0.16 + rnd() * 0.1)]);
      }
    }
    acacia(-12, -20, 7.5);
    acacia(17, -23, 6.8);
    acacia(-25, -3, 6);
    acacia(3, -30, 7);
    acacia(29, -7, 6.5);
    acacia(-19, 21, 6.5);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.28, r = 38 + rnd() * 70;
      acacia(Math.cos(a) * r, Math.sin(a) * r, 4 + rnd() * 3.5);
    }
    const mesh = new THREE.InstancedMesh(leaves, leafMat, clumps.length);
    const o = new THREE.Object3D(), c = new THREE.Color();
    clumps.forEach(([p, s], i) => {
      o.position.copy(p);
      o.rotation.set(0, rnd() * 6.28, 0);
      o.scale.set(s, s * 0.85, s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(0x54682a).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.07));
    });
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);

    const bushMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, emissive: 0x141806 });
    let bush = null, left = 0;
    scatter(scene, leaves, bushMat, 520, o => {
      // several overlapping leaf clumps make one bush
      if (left-- <= 0) { const a = rnd() * 6.28, r = 13 + rnd() * rnd() * 80; bush = [Math.cos(a) * r, Math.sin(a) * r]; left = 3; }
      const x = bush[0] + rnd() - 0.5, z = bush[1] + rnd() - 0.5, s = 0.3 + rnd() * 0.45;
      o.position.set(x, G.height(x, z) + s * 0.12, z);
      o.rotation.set((rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.3);
      o.scale.set(s, s * 2.2, s);
      return c.set(rnd() < 0.5 ? 0x626b30 : 0x7a7438);
    });
  }

  function buildMountains(scene) {
    for (const [r, h, color, seed] of [[300, 26, 0x9d9a9c, 3], [220, 13, 0xab9b7c, 11]]) {
      const n = 240, pos = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const a = i / n * Math.PI * 2;
        const y = h * Math.max(0.12, 0.5 + G.fbm2(Math.cos(a) * 3 + seed, Math.sin(a) * 3, 4) * 1.5);
        pos.push(Math.cos(a) * r, -4, Math.sin(a) * r, Math.cos(a) * r, y, Math.sin(a) * r);
        if (i < n) { const q = i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const c = new THREE.Color(color).lerp(HORIZON, 0.3);
      scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false })));
    }
  }

  G.buildScenery = function (scene, anim) {
    scene.fog = new THREE.Fog(HORIZON.clone(), 35, 240);
    const rnd = G.rng(12345);
    // keep vegetation and stones out of the animals' way
    const walk = [];
    const p = V(0, 0, 0);
    for (const a of [anim.mother, anim.calf])
      for (let s = 0; s < a.path.length; s += 0.3) walk.push(a.path.at(s, p).clone());
    const clear = (x, z, margin) => walk.every(q => (q.x - x) ** 2 + (q.z - z) ** 2 > margin * margin);
    buildSky(scene);
    buildLights(scene);
    buildMountains(scene);
    buildRocks(scene, anim, rnd, clear);
    buildGrass(scene, rnd, clear);
    buildTrees(scene, rnd);
    return { update(t) { windTime.value = t; } };
  };
})();
