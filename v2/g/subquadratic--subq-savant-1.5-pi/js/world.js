/* Sky, light, terrain, waterhole and vegetation. Everything is generated in code. */
(function () {
  'use strict';
  const G = window.G;

  const SUN_DIR = new THREE.Vector3(-0.38, 0.55, 0.52).normalize();
  G.SUN_DIR = SUN_DIR;

  function skyMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: SUN_DIR.clone() },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main(){',
        '  vDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vDir;',
        'uniform vec3 uSunDir;',
        'uniform float uTime;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p){',
        '  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);',
        '}',
        'float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(13.1,7.7); a*=0.5; } return v; }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = clamp(d.y, 0.0, 1.0);',
        '  vec3 horizon = vec3(0.98, 0.74, 0.49);',
        '  vec3 mid = vec3(0.72, 0.74, 0.70);',
        '  vec3 zenith = vec3(0.19, 0.39, 0.66);',
        '  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));',
        '  col = mix(col, zenith, smoothstep(0.12, 0.78, h));',
        '  float sd = max(dot(d, normalize(uSunDir)), 0.0);',
        '  col += vec3(1.0, 0.72, 0.36) * pow(sd, 9.0) * 0.42;',
        '  col += vec3(1.0, 0.86, 0.62) * pow(sd, 180.0) * 0.9;',
        '  col += vec3(1.0, 0.96, 0.85) * smoothstep(0.9993, 0.9998, sd) * 2.0;',
        '  // soft high clouds lit by the low sun',
        '  vec2 cp = d.xz / max(0.12, d.y + 0.18);',
        '  float cl = fbm(cp * 1.6 + vec2(uTime * 0.008, 3.1));',
        '  cl = smoothstep(0.54, 0.78, cl) * smoothstep(0.02, 0.3, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y));',
        '  vec3 cloudCol = mix(vec3(0.96, 0.72, 0.57), vec3(1.0, 0.9, 0.8), smoothstep(0.1, 0.5, d.y));',
        '  col = mix(col, cloudCol, cl * 0.55);',
        '  // warm haze below the horizon',
        '  col = mix(vec3(0.82, 0.63, 0.43), col, smoothstep(-0.06, 0.04, d.y));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
  }

  function makeWaterMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uRipples: { value: [
          new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0),
          new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0),
          new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0),
          new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)
        ] },
        uSunDir: { value: SUN_DIR.clone() }
      },
      vertexShader: [
        'uniform float uTime;',
        'uniform vec4 uRipples[8];',
        'varying vec3 vWorld;',
        'float baseWave(vec2 p){ return 0.004*sin(p.x*2.3 + uTime*1.5) + 0.003*sin(p.y*3.1 - uTime*2.0) + 0.0022*sin((p.x+p.y)*5.3 + uTime*2.3) + 0.0015*sin((p.x-p.y)*7.1 - uTime*1.7); }',
        'float rippleH(vec2 p){',
        '  float h = 0.0;',
        '  for(int i=0;i<8;i++){',
        '    vec4 r = uRipples[i];',
        '    if(r.w > 0.001){',
        '      float d = distance(p, r.xy);',
        '      float rad = r.z * 0.62;',
        '      float env = exp(-pow((d - rad) * 5.0, 2.0)) * exp(-r.z * 1.25) * r.w;',
        '      h += sin((d - rad) * 22.0) * env * 0.017;',
        '    }',
        '  }',
        '  return h;',
        '}',
        'void main(){',
        '  vec3 p = position;',
        '  float h = baseWave(p.xz) + rippleH(p.xz);',
        '  p.y += h;',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec4 uRipples[8];',
        'uniform vec3 uSunDir;',
        'varying vec3 vWorld;',
        'float baseWave(vec2 p){ return 0.004*sin(p.x*2.3 + uTime*1.5) + 0.003*sin(p.y*3.1 - uTime*2.0) + 0.0022*sin((p.x+p.y)*5.3 + uTime*2.3) + 0.0015*sin((p.x-p.y)*7.1 - uTime*1.7); }',
        'float rippleH(vec2 p){',
        '  float h = 0.0;',
        '  for(int i=0;i<8;i++){',
        '    vec4 r = uRipples[i];',
        '    if(r.w > 0.001){',
        '      float d = distance(p, r.xy);',
        '      float rad = r.z * 0.62;',
        '      float env = exp(-pow((d - rad) * 5.0, 2.0)) * exp(-r.z * 1.25) * r.w;',
        '      h += sin((d - rad) * 22.0) * env * 0.017;',
        '    }',
        '  }',
        '  return h;',
        '}',
        'float heightAt(vec2 p){ return baseWave(p) + rippleH(p); }',
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  float e = 0.035;',
        '  float hx = (heightAt(p + vec2(e, 0.0)) - heightAt(p - vec2(e, 0.0))) / (2.0 * e);',
        '  float hz = (heightAt(p + vec2(0.0, e)) - heightAt(p - vec2(0.0, e))) / (2.0 * e);',
        '  vec3 N = normalize(vec3(-hx * 3.2, 1.0, -hz * 3.2));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
        '  vec3 deep = vec3(0.070, 0.100, 0.082);',
        '  vec3 shallow = vec3(0.220, 0.235, 0.160);',
        '  float depthMix = smoothstep(2.8, 0.4, length(p));',
        '  vec3 base = mix(deep, shallow, depthMix * 0.75);',
        '  vec3 R = reflect(-V, N);',
        '  vec3 skyCol = mix(vec3(0.95, 0.73, 0.49), vec3(0.40, 0.55, 0.72), smoothstep(0.0, 0.65, R.y));',
        '  vec3 col = mix(base, skyCol, clamp(0.16 + fres * 0.55, 0.0, 0.74));',
        '  float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 150.0);',
        '  col += vec3(1.0, 0.82, 0.55) * spec * 1.55;',
        '  // bright crests around active ripples',
        '  float rip = rippleH(p);',
        '  col += vec3(0.70, 0.82, 0.84) * clamp(rip * 4.5, 0.0, 0.30);',
        '  float alpha = mix(0.90, 0.96, depthMix);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });
  }

  function terrainColor(x, z, r, h, out) {
    const n1 = 0.5 + 0.5 * Math.sin(0.43 * x + 0.6 * Math.sin(0.31 * z) + 1.3);
    const n2 = 0.5 + 0.5 * Math.sin(0.77 * z - 0.35 * x + 0.4);
    const n3 = 0.5 + 0.5 * Math.sin(1.9 * x + 0.7 * z + 2.2);
    // dry grass / olive patches / red earth
    let r0 = G.lerp(0.43, 0.33, n1), g0 = G.lerp(0.40, 0.37, n1), b0 = G.lerp(0.22, 0.17, n1);
    const earth = G.smoothstep(0.55, 0.95, n2) * 0.55;
    r0 = G.lerp(r0, 0.52, earth); g0 = G.lerp(g0, 0.36, earth); b0 = G.lerp(b0, 0.22, earth);
    // dry sandy bank around the water
    const sand = 1.0 - G.smoothstep(2.35, 3.95, r);
    r0 = G.lerp(r0, 0.56, sand * 0.86); g0 = G.lerp(g0, 0.45, sand * 0.86); b0 = G.lerp(b0, 0.31, sand * 0.86);
    // wet dark mud at and below the waterline
    const wet = 1.0 - G.smoothstep(G.WATER_Y + 0.02, G.WATER_Y + 0.16, h);
    r0 = G.lerp(r0, 0.24, wet * 0.88); g0 = G.lerp(g0, 0.19, wet * 0.88); b0 = G.lerp(b0, 0.14, wet * 0.88);
    // far ground warms and desaturates into the haze
    const far = G.smoothstep(22, 60, r);
    r0 = G.lerp(r0, 0.50, far * 0.7); g0 = G.lerp(g0, 0.40, far * 0.7); b0 = G.lerp(b0, 0.26, far * 0.7);
    const grain = 0.93 + 0.07 * n3;
    out[0] = r0 * grain; out[1] = g0 * grain; out[2] = b0 * grain;
  }

  function createTerrain(scene) {
    const size = 96, seg = 210;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = G.groundHeight(x, z);
      pos.setY(i, h);
      const r = Math.sqrt(x * x + z * z);
      terrainColor(x, z, r, h, c);
      colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const detail = G.makeGroundDetailTexture();
    detail.repeat.set(26, 26);
    const mat = new THREE.MeshStandardMaterial({
      map: detail, vertexColors: true, roughness: 0.98, metalness: 0.0
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    scene.add(mesh);
    return mesh;
  }

  // Build a flat-topped acacia tree.
  function createAcacia(scene, x, z, scale, seed) {
    const rng = G.mulberry32(seed);
    const g = new THREE.Group();
    const y0 = G.groundHeight(x, z);
    g.position.set(x, y0 - 0.05, z);
    g.scale.setScalar(scale);
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ map: G.makeFoliageTexture(seed), color: 0xb9c08a, roughness: 0.92 });
    const leafMat2 = new THREE.MeshStandardMaterial({ map: G.makeFoliageTexture(seed + 3), color: 0x9fab72, roughness: 0.95 });

    // trunk
    const trunkMesh = G.loftMesh([
      { y: 0.0, rx: 0.30, rz: 0.30 }, { y: 0.5, rx: 0.23, rz: 0.24 },
      { y: 1.7, rx: 0.17, rz: 0.18, x: 0.08 }, { y: 2.9, rx: 0.15, rz: 0.15, x: 0.18 },
      { y: 3.7, rx: 0.20, rz: 0.18, x: 0.24 }
    ], 10, barkMat, { vRepeat: 2 });
    trunkMesh.castShadow = true; trunkMesh.receiveShadow = true;
    g.add(trunkMesh);

    // main spreading branches
    const branchDefs = [
      [-1.8, 4.6, 0.6, 0.13], [1.7, 4.75, -0.4, 0.13], [-0.5, 5.0, -1.6, 0.12],
      [0.8, 5.15, 1.5, 0.12], [2.4, 4.45, 0.9, 0.10], [-2.4, 4.35, -0.7, 0.10]
    ];
    const top = new THREE.Vector3(0.24, 3.65, 0);
    branchDefs.forEach(function (b) {
      const end = new THREE.Vector3(b[0], b[1], b[2]);
      const mid = top.clone().lerp(end, 0.58).add(new THREE.Vector3((rng() - 0.5) * 0.5, 0.25, (rng() - 0.5) * 0.5));
      const bm = G.loftMesh([
        { y: 0, rx: b[3], rz: b[3] }, { y: -mid.distanceTo(top) * 0.55, rx: b[3] * 0.8, rz: b[3] * 0.8 }, { y: -mid.distanceTo(top), rx: b[3] * 0.55, rz: b[3] * 0.55 }
      ], 8, barkMat, {});
      G.orientSegment(bm, top, mid, new THREE.Vector3(0, 0, 1));
      bm.castShadow = true; g.add(bm);
      const bm2 = G.loftMesh([
        { y: 0, rx: b[3] * 0.75, rz: b[3] * 0.75 }, { y: -mid.distanceTo(end), rx: b[3] * 0.3, rz: b[3] * 0.3 }
      ], 8, barkMat, {});
      G.orientSegment(bm2, mid, end, new THREE.Vector3(0, 0, 1));
      bm2.castShadow = true; g.add(bm2);
    });

    // umbrella canopy: many overlapping, softly lumpy flattened crowns
    const blobDefs = [];
    for (let i = 0; i < 30; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 3.35;
      blobDefs.push({
        x: Math.cos(ang) * rad, z: Math.sin(ang) * rad,
        y: 4.95 + (rng() - 0.5) * 0.50 - rad * rad * 0.045,
        sx: 0.72 + rng() * 0.80, sy: 0.26 + rng() * 0.24, sz: 0.70 + rng() * 0.78
      });
    }
    blobDefs.forEach(function (b, i) {
      const geo = new THREE.SphereGeometry(1, 9, 6);
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const n = 0.82 + 0.28 * Math.sin(p.getX(k) * 6.1 + i) * Math.cos(p.getZ(k) * 5.3 + i * 2.1);
        p.setXYZ(k, p.getX(k) * n, p.getY(k) * n, p.getZ(k) * n);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, i % 3 === 0 ? leafMat2 : leafMat);
      m.position.set(b.x, b.y, b.z);
      m.scale.set(b.sx, b.sy, b.sz);
      m.rotation.y = rng() * Math.PI;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    });
    scene.add(g);
    return g;
  }

  // Grass tuft geometry: 3 crossed tapered blades.
  function grassTuftGeometry() {
    const positions = [], colors = [], indices = [];
    const blades = [
      { a: 0.0, w: 0.022, h: 1.0, bend: 0.14 }, { a: 1.1, w: 0.018, h: 0.78, bend: -0.12 },
      { a: 2.2, w: 0.020, h: 0.9, bend: 0.09 }, { a: 3.0, w: 0.016, h: 0.66, bend: -0.07 }
    ];
    let vi = 0;
    blades.forEach(function (b) {
      const ca = Math.cos(b.a), sa = Math.sin(b.a);
      // each blade is a quad strip with 3 height segments, tapering to a point
      const segs = 3;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const w0 = b.w * (1 - t0 * 0.86), w1 = b.w * (1 - t1 * 0.86);
        const y0 = b.h * t0, y1 = b.h * t1;
        const bend0 = b.bend * t0 * t0, bend1 = b.bend * t1 * t1;
        const p0x = ca * bend0, p0z = sa * bend0, p1x = ca * bend1, p1z = sa * bend1;
        positions.push(
          -sa * w0 + p0x, y0, ca * w0 + p0z,
          sa * w0 + p0x, y0, -ca * w0 + p0z,
          -sa * w1 + p1x, y1, ca * w1 + p1z,
          sa * w1 + p1x, y1, -ca * w1 + p1z
        );
        const shade0 = 0.62 + 0.3 * t0, shade1 = 0.62 + 0.3 * t1;
        for (let q = 0; q < 4; q++) {
          const sh = q < 2 ? shade0 : shade1;
          colors.push(sh, sh, sh);
        }
        indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
        vi += 4;
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function scatterGrass(scene) {
    const rng = G.mulberry32(90210);
    const geo = grassTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0.0
    });
    const count = 5200;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palettes = [
      [0.66, 0.60, 0.30], [0.52, 0.55, 0.27], [0.74, 0.63, 0.31], [0.43, 0.50, 0.23], [0.61, 0.52, 0.27], [0.56, 0.50, 0.25]
    ];
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 15) {
      tries++;
      const ang = rng() * Math.PI * 2;
      const rad = 3.20 + Math.pow(rng(), 1.50) * 36;
      const x = Math.cos(ang) * rad + (rng() - 0.5) * 2.0;
      const z = Math.sin(ang) * rad + (rng() - 0.5) * 2.0;
      const rr = Math.hypot(x, z);
      if (rr < 3.12) continue;
      // fewer tufts in the trampled ring near the water
      if (rr < 4.6 && rng() < 0.55) continue;
      const y = G.groundHeight(x, z);
      const s = 0.22 + rng() * 0.50 + G.smoothstep(8, 26, rr) * 0.30;
      dummy.position.set(x, y - 0.015, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(s * (0.8 + rng() * 0.5), s, s * (0.8 + rng() * 0.5));
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      const p = palettes[Math.floor(rng() * palettes.length)];
      const v = 0.82 + rng() * 0.32;
      col.setRGB(p[0] * v, p[1] * v, p[2] * v);
      mesh.setColorAt(placed, col);
      placed++;
    }
    mesh.count = placed;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  function scatterRocks(scene) {
    const rng = G.mulberry32(1337);
    const rockMat = new THREE.MeshStandardMaterial({
      map: G.makeRockTexture(21, '#938675', 0.13), color: 0xe2d6c3, roughness: 0.95, metalness: 0.0
    });
    const rockMatDark = new THREE.MeshStandardMaterial({
      map: G.makeRockTexture(22, '#74685a', 0.15), color: 0xcdbfa9, roughness: 0.92, metalness: 0.0
    });
    const group = new THREE.Group();
    const defs = [];
    // small pebbles right at the waterline (inside the animals' walking ring)
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, r = 2.45 + rng() * 0.42;
      defs.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: 0.055 + rng() * 0.075, dark: rng() > 0.5, tiny: true });
    }
    // medium and large rocks well outside the walking ring
    for (let i = 0; i < 48; i++) {
      const a = rng() * Math.PI * 2, r = 7.2 + Math.pow(rng(), 1.35) * 30;
      defs.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: 0.20 + rng() * 0.70, dark: rng() > 0.5 });
    }
    // a few medium boulders in the far midground
    [[-9.5, 4.2, 0.55], [8.6, 6.8, 0.5], [9.2, -8.2, 0.62], [-8.2, -7.6, 0.5]].forEach(function (b) {
      defs.push({ x: b[0], z: b[1], s: b[2], dark: rng() > 0.5 });
    });
    defs.forEach(function (d, i) {
      const geo = new THREE.SphereGeometry(1, d.tiny ? 7 : 12, d.tiny ? 5 : 8);
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const nz = 0.84 + 0.24 * Math.sin(p.getX(k) * 5.3 + i * 1.7) * Math.cos(p.getY(k) * 4.1 + i) + 0.10 * Math.sin(p.getZ(k) * 7.0 + i * 0.3);
        p.setXYZ(k, p.getX(k) * nz, p.getY(k) * nz, p.getZ(k) * nz);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, d.dark ? rockMatDark : rockMat);
      const y = G.groundHeight(d.x, d.z);
      m.position.set(d.x, y + d.s * 0.16, d.z);
      m.scale.set(d.s * (1.0 + rng() * 0.5), d.s * (0.50 + rng() * 0.30), d.s * (0.9 + rng() * 0.4));
      m.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      m.castShadow = !d.tiny && d.s > 0.22; m.receiveShadow = true;
      group.add(m);
    });
    scene.add(group);
    return group;
  }

  function scatterBushes(scene) {
    const rng = G.mulberry32(555);
    const mat = new THREE.MeshStandardMaterial({ map: G.makeFoliageTexture(99), color: 0x9da56c, roughness: 0.95 });
    const mat2 = new THREE.MeshStandardMaterial({ map: G.makeFoliageTexture(101), color: 0x8e925d, roughness: 0.95 });
    const group = new THREE.Group();
    for (let i = 0; i < 30; i++) {
      const a = rng() * Math.PI * 2, r = 10.0 + Math.pow(rng(), 1.3) * 23;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r < 21 && Math.abs(Math.atan2(Math.sin(a - 0.55), Math.cos(a - 0.55))) < 0.55) continue;
      const baseY = G.groundHeight(x, z);
      const g = new THREE.Group();
      const s = 0.36 + rng() * 0.62;
      for (let k = 0; k < 6; k++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), rng() > 0.5 ? mat : mat2);
        m.position.set((rng() - 0.5) * s * 1.9, s * (0.30 + rng() * 0.45), (rng() - 0.5) * s * 1.9);
        m.scale.set(s * (0.55 + rng() * 0.45), s * (0.40 + rng() * 0.32), s * (0.55 + rng() * 0.45));
        m.castShadow = true; m.receiveShadow = true;
        g.add(m);
      }
      g.position.set(x, baseY, z);
      group.add(g);
    }
    scene.add(group);
    return group;
  }

  function scatterReeds(scene) {
    const rng = G.mulberry32(808);
    const mat = new THREE.MeshStandardMaterial({ color: 0x6e7a3a, roughness: 0.95 });
    const mat2 = new THREE.MeshStandardMaterial({ color: 0x857542, roughness: 0.95 });
    const group = new THREE.Group();
    const sectors = [0.35, 0.95, 2.55, 3.55, 4.7, 5.55];
    sectors.forEach(function (a0, si) {
      const n = 14 + Math.floor(rng() * 8);
      for (let i = 0; i < n; i++) {
        const a = a0 + (rng() - 0.5) * 0.32;
        const r = 2.38 + rng() * 0.55;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const y = G.groundHeight(x, z);
        const h = 0.55 + rng() * 0.8;
        const reed = new THREE.Mesh(new THREE.ConeGeometry(0.018 + rng() * 0.012, h, 5), si % 2 ? mat : mat2);
        reed.position.set(x, y + h * 0.42, z);
        reed.rotation.z = (rng() - 0.5) * 0.3;
        reed.rotation.x = (rng() - 0.5) * 0.3;
        reed.castShadow = true;
        group.add(reed);
        if (rng() > 0.55) {
          const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.15, 3, 6), mat2);
          head.position.set(x + reed.rotation.z * 0.25, y + h * 0.82, z);
          head.rotation.z = reed.rotation.z * 1.8;
          group.add(head);
        }
      }
    });
    scene.add(group);
    return group;
  }

  function createDistantHills(scene) {
    const rng = G.mulberry32(2024);
    const group = new THREE.Group();
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0xbfa686, roughness: 1.0 }),
      new THREE.MeshStandardMaterial({ color: 0xb0997e, roughness: 1.0 }),
      new THREE.MeshStandardMaterial({ color: 0xc7ad8c, roughness: 1.0 })
    ];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const r = 64 + rng() * 22;
      const w = 16 + rng() * 18, h = 2.6 + rng() * 4.8;
      const geo = new THREE.SphereGeometry(1, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2);
      const m = new THREE.Mesh(geo, mats[i % mats.length]);
      m.position.set(Math.cos(a) * r, G.groundHeight(Math.cos(a) * r, Math.sin(a) * r) - 1.2, Math.sin(a) * r);
      m.scale.set(w, h, w * (0.50 + rng() * 0.35));
      m.rotation.y = a + Math.PI / 2;
      group.add(m);
    }
    scene.add(group);
    return group;
  }

  G.buildWorld = function (scene, renderer) {
    scene.fog = new THREE.FogExp2(0xdcb98d, 0.0082);

    const skyMat = skyMaterial();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 48, 24), skyMat);
    sky.frustumCulled = false;
    scene.add(sky);

    // Lights
    const hemi = new THREE.HemisphereLight(0xbcd8ff, 0xa57748, 0.72);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffdfb5, 3.75);
    sun.position.copy(SUN_DIR).multiplyScalar(34);
    sun.target.position.set(0, 0, 0);
    scene.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 85;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffc993, 0.30);
    fill.position.set(-14, 8, -6);
    scene.add(fill);

    const terrain = createTerrain(scene);
    const hills = createDistantHills(scene);

    // Waterhole
    const waterMat = makeWaterMaterial();
    const waterGeo = new THREE.PlaneGeometry(6.4, 6.4, 150, 150);
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = G.WATER_Y;
    water.renderOrder = 1;
    water.name = 'water';
    scene.add(water);

    // trees
    const trees = new THREE.Group(); trees.name = 'trees';
    scene.add(trees);
    [
      [-12.5, -9.5, 1.32, 3], [12.0, -10.0, 1.18, 7], [-18.5, 11.5, 1.05, 11],
      [17.0, 13.0, 0.92, 17], [19.0, -1.5, 0.8, 23], [-6.5, -15.5, 0.9, 29],
      [3.5, -23.0, 0.86, 31], [-21.0, -18.0, 1.0, 37]
    ].forEach(function (t) { trees.add(createAcacia(scene, t[0], t[1], t[2], t[3])); });
    // The helper already adds to scene; avoid double-add warnings by removing from scene.
    trees.children.slice().forEach(function (c) { scene.remove(c); trees.add(c); });
    scene.add(trees);

    scatterBushes(scene);
    scatterRocks(scene);
    scatterReeds(scene);
    scatterGrass(scene);

    const ringGeo = new THREE.RingGeometry(0.9, 1.0, 56, 1);
    const world = {
      sky: sky, skyMat: skyMat, sun: sun, fill: fill, hemi: hemi,
      terrain: terrain, water: water, waterMat: waterMat,
      rippleRingGeo: ringGeo,
      update: function (t) {
        const uTime = G.mod(t, G.LOOP);
        skyMat.uniforms.uTime.value = uTime;
        waterMat.uniforms.uTime.value = uTime;
      }
    };
    return world;
  };
})();
