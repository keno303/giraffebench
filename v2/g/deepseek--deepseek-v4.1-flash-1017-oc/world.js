/* ============================================================
   world.js — sky, terrain, waterhole, vegetation
   ============================================================ */
'use strict';

const World = (function () {

  const WATER_Y = -0.30;
  const WATER_R = 3.25;
  const SHORE_R = 4.72;

  // radius of the animal walking loop (shared with main.js)
  const PATH_R = th => 4.95 + 0.50 * Math.sin(2 * th + 0.6) + 0.28 * Math.sin(3 * th - 1.1);

  const C = {
    wetMud: new THREE.Color(0x3f3323),
    mud: new THREE.Color(0x5d4a33),
    sand: new THREE.Color(0x9d8a63),
    dryGrass: new THREE.Color(0x8b8a52),
    greenGrass: new THREE.Color(0x5f7439),
    darkGrass: new THREE.Color(0x47552b),
    trail: new THREE.Color(0x8a7550)
  };

  // ---------- terrain height field ----------
  function basin(d) {
    if (d >= SHORE_R) return 0;
    if (d >= WATER_R) {
      const t = (d - WATER_R) / (SHORE_R - WATER_R);
      return WATER_Y * (1 - U.smoothstep(0, 1, t));
    }
    const t = d / WATER_R;
    return WATER_Y - 0.66 * (1 - U.smoothstep(0, 1, t));
  }

  function heightAt(x, z) {
    const d = Math.sqrt(x * x + z * z);
    const base = 0.30 * U.fbm(x * 0.055 + 11.3, z * 0.055 - 4.7, 4) +
                 0.10 * U.fbm(x * 0.24 - 3.1, z * 0.24 + 8.9, 3) +
                 0.035 * U.fbm(x * 0.9, z * 0.9, 2);
    const fade = U.smoothstep(3.3, 5.6, d);
    return basin(d) + base * fade;
  }

  // ---------- procedural textures ----------
  function makeGroundTexture() {
    const s = 256;
    const cv = document.createElement('canvas');
    cv.width = cv.height = s;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(s, s);
    const rnd = U.mulberry32(99);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const n = U.fbm(x * 0.08, y * 0.08, 4) * 0.5 + 0.5;
        const sp = rnd();
        const v = 150 + n * 70 + (sp - 0.5) * 46;
        const i = (y * s + x) * 4;
        img.data[i] = v;
        img.data[i + 1] = v * 0.98;
        img.data[i + 2] = v * 0.9;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(70, 70);
    tex.anisotropy = 8;
    return tex;
  }

  // ---------- sky ----------
  function buildSky(sunDir) {
    const geo = new THREE.SphereGeometry(400, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x4b7ab6) },
        midColor: { value: new THREE.Color(0x9dbdd8) },
        horizonColor: { value: new THREE.Color(0xe4dcc2) },
        sunColor: { value: new THREE.Color(0xfff0cf) },
        sunDir: { value: sunDir.clone().normalize() }
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = position;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 topColor, midColor, horizonColor, sunColor, sunDir;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), u.x),
                     mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), u.x), u.y);
        }
        float fbm2(vec2 p){
          float v = 0.0, a = 0.5;
          for (int i=0;i<5;i++){ v += a*vnoise(p); p *= 2.03; a *= 0.5; }
          return v;
        }
        void main(){
          vec3 d = normalize(vDir);
          float up = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.13, up));
          col = mix(col, topColor, smoothstep(0.07, 0.62, up));
          float sd = max(dot(d, sunDir), 0.0);
          col += sunColor * (pow(sd, 900.0) * 1.6 + pow(sd, 22.0) * 0.16 + pow(sd, 4.0) * 0.05);
          // clouds
          if (d.y > 0.005){
            vec2 cp = d.xz / (d.y + 0.18) * 1.25;
            float c1 = fbm2(cp * 0.9 + vec2(2.3, 7.1));
            float c2 = fbm2(cp * 2.1 - vec2(4.7, 1.9));
            float cl = smoothstep(0.52, 0.78, c1 * 0.75 + c2 * 0.35);
            cl *= smoothstep(0.01, 0.16, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y) * 0.5);
            vec3 cloudCol = mix(vec3(0.98,0.96,0.92), vec3(0.78,0.78,0.82), 0.35);
            cloudCol += sunColor * pow(sd, 3.0) * 0.18;
            col = mix(col, cloudCol, cl * 0.62);
          }
          // warm haze band right at the horizon
          col = mix(col, vec3(0.90,0.84,0.72), smoothstep(0.09, -0.04, d.y) * 0.55);
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    return new THREE.Mesh(geo, mat);
  }

  // ---------- terrain ----------
  function buildTerrain() {
    const SIZE = 150, SEG = 300;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const d = Math.sqrt(x * x + z * z);
      const n1 = U.fbm(x * 0.11 + 5.0, z * 0.11 - 2.0, 3) * 0.5 + 0.5;
      const n2 = U.fbm(x * 0.62 - 7.0, z * 0.62 + 3.0, 3) * 0.5 + 0.5;
      const wet = 1 - U.smoothstep(2.9, 3.75, d);
      const sand = U.smoothstep(3.15, 3.8, d) * (1 - U.smoothstep(4.15, 5.3, d));
      const grassMix = U.clamp(n1 * 1.25 + n2 * 0.45 - 0.25, 0, 1);

      col.copy(C.greenGrass).lerp(C.dryGrass, grassMix);
      col.lerp(C.darkGrass, U.clamp(n2 * 0.9 - 0.35, 0, 1) * 0.7);
      col.lerp(C.sand, sand * 0.85);
      col.lerp(C.mud, U.smoothstep(3.5, 4.1, d) * (1 - U.smoothstep(4.4, 5.6, d)) * 0.55);
      col.lerp(C.wetMud, wet);

      // worn trail where the animals walk
      const th = Math.atan2(z, x);
      const pr = PATH_R(th);
      const trail = 1 - U.smoothstep(0.30, 0.95, Math.abs(d - pr));
      col.lerp(C.trail, trail * 0.45 * (1 - wet));

      // subtle large-scale value variation
      const v = 0.90 + 0.16 * (U.fbm(x * 0.03 + 2, z * 0.03 + 9, 2) * 0.5 + 0.5);
      colors[i * 3] = col.r * v;
      colors[i * 3 + 1] = col.g * v;
      colors[i * 3 + 2] = col.b * v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: makeGroundTexture(),
      roughness: 0.97,
      metalness: 0.0
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // ---------- water ----------
  const MAX_RIPPLES = 10;
  function buildWater() {
    const geo = new THREE.CircleGeometry(WATER_R + 0.35, 96, 0, Math.PI * 2);
    geo.rotateX(-Math.PI / 2);
    const rip = [];
    for (let i = 0; i < MAX_RIPPLES; i++) rip.push(new THREE.Vector4(0, 0, -100, 0));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uRipples: { value: rip },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3) },
        uDeep: { value: new THREE.Color(0x334436) },
        uShallow: { value: new THREE.Color(0x6f7a58) },
        uSky: { value: new THREE.Color(0xc9d8d8) },
        uFogColor: { value: new THREE.Color(0xd9d3bb) },
        uFogDensity: { value: 0.011 }
      },
      vertexShader: `
        varying vec3 vWorld;
        void main(){
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        precision highp float;
        varying vec3 vWorld;
        uniform float uTime;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        uniform vec3 uSunDir, uDeep, uShallow, uSky, uFogColor;
        uniform float uFogDensity;

        float baseWave(vec2 p, float t){
          return 0.0075*sin(p.x*2.9 + t*1.5708)
               + 0.0060*sin(p.y*3.4 - t*1.2566)
               + 0.0045*sin((p.x+p.y)*4.7 + t*2.1991)
               + 0.0030*sin((p.x*1.7-p.y)*6.1 - t*2.5133);
        }
        float rippleWave(vec2 p, float t){
          float h = 0.0;
          for (int i = 0; i < ${MAX_RIPPLES}; i++){
            vec4 r = uRipples[i];
            if (r.w <= 0.0) continue;
            float age = t - r.z;
            if (age < 0.0 || age > 3.0) continue;
            vec2 dv = p - r.xy;
            float dist = length(dv);
            float front = age * 1.15;
            float q = (dist - front) * 2.4;
            float env = exp(-q*q) * exp(-age*1.15);
            h += 0.019 * r.w * env * sin((dist - front) * 26.0);
            // secondary slower ring
            h += 0.006 * r.w * exp(-dist*1.1) * exp(-age*1.6) * sin(dist*17.0 - age*7.0);
          }
          return h;
        }
        float heightAt(vec2 p, float t){
          return baseWave(p, t) + rippleWave(p, t);
        }
        void main(){
          vec2 p = vWorld.xz;
          float t = uTime;
          float e = 0.035;
          float hx = heightAt(p + vec2(e,0.0), t) - heightAt(p - vec2(e,0.0), t);
          float hz = heightAt(p + vec2(0.0,e), t) - heightAt(p - vec2(0.0,e), t);
          vec3 N = normalize(vec3(-hx/(2.0*e), 1.0, -hz/(2.0*e)));

          vec3 V = normalize(cameraPosition - vWorld);
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);

          // depth-ish shading from the basin shape
          float d = length(p);
          float shoreT = smoothstep(3.35, 1.6, d);
          vec3 water = mix(uShallow, uDeep, shoreT);

          vec3 R = reflect(-V, N);
          vec3 skyCol = mix(uSky, vec3(0.75,0.80,0.80), clamp(R.y,0.0,1.0));

          vec3 col = mix(water, skyCol, clamp(fres*0.92 + 0.22, 0.0, 0.95));

          // sun specular
          vec3 L = normalize(uSunDir);
          float spec = pow(max(dot(R, L), 0.0), 220.0);
          col += vec3(1.0,0.95,0.82) * spec * 1.5;
          float glint = pow(max(dot(R, L), 0.0), 24.0) * 0.10;
          col += vec3(1.0,0.94,0.78) * glint;

          // ripple crest highlight
          float rip = abs(rippleWave(p, t));
          col += vec3(0.55,0.60,0.55) * rip * 6.5;

          // shallow, muddy rim near the shore
          float rim = smoothstep(2.86, 3.22, d);
          col = mix(col, vec3(0.46,0.42,0.30), rim * 0.55);
          col += vec3(0.10,0.10,0.08) * rim * (0.5 + 0.5*sin(d*38.0 - t*1.4));

          // fog
          float dist = length(cameraPosition - vWorld);
          float fog = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
          col = mix(col, uFogColor, clamp(fog,0.0,1.0));

          float alpha = mix(0.72, 0.96, shoreT);
          alpha = clamp(alpha + fres*0.25, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_Y;
    mesh.renderOrder = 2;
    return mesh;
  }

  // ---------- vegetation ----------
  function grassTuftGeometry() {
    const pos = [], colr = [], nor = [];
    const rnd = U.mulberry32(7);
    const blades = 5;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + rnd() * 0.9;
      const lean = 0.25 + rnd() * 0.45;
      const hgt = 0.28 + rnd() * 0.42;
      const w = 0.022 + rnd() * 0.018;
      const dx = Math.cos(a), dz = Math.sin(a);
      const px = Math.cos(a + 1.57) * w, pz = Math.sin(a + 1.57) * w;
      const tipx = dx * lean * hgt, tipz = dz * lean * hgt;
      pos.push(-px, 0, -pz, px, 0, pz, tipx, hgt, tipz);
      const g = 0.35 + rnd() * 0.3;
      colr.push(0.28, g * 0.95, 0.16, 0.28, g * 0.95, 0.16, 0.52, g * 1.35, 0.24);
      for (let k = 0; k < 3; k++) nor.push(dx * 0.3, 1, dz * 0.3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }

  function buildGrass() {
    const geo = grassTuftGeometry();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0
    });
    const COUNT = 2600;
    const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    const rnd = U.mulberry32(1234);
    let i = 0, guard = 0;
    while (i < COUNT && guard < COUNT * 12) {
      guard++;
      const r = 4.1 + Math.pow(rnd(), 0.65) * 22;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const d = Math.sqrt(x * x + z * z);
      // keep the immediate water edge and a walking band sparse
      if (d < 4.05) continue;
      const dens = 0.35 + 0.65 * U.smoothstep(4.1, 6.5, d);
      if (rnd() > dens) continue;
      const h = heightAt(x, z);
      p.set(x, h - 0.01, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
      const s = 0.65 + rnd() * 0.85;
      sc.set(s, s * (0.75 + rnd() * 0.7), s);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
      const tint = 0.75 + rnd() * 0.45;
      mesh.setColorAt(i, new THREE.Color(tint, tint * (0.92 + rnd() * 0.16), tint * 0.8));
      i++;
    }
    mesh.count = i;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildReeds() {
    const group = new THREE.Group();
    const rnd = U.mulberry32(555);
    const geo = new THREE.CylinderGeometry(0.008, 0.016, 1, 4, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7d8a45, roughness: 0.95, side: THREE.DoubleSide });
    const COUNT = 120;
    const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    let i = 0, guard = 0;
    while (i < COUNT && guard < 4000) {
      guard++;
      const a = rnd() * Math.PI * 2;
      const d = 3.28 + rnd() * 0.75;
      const cx = Math.cos(a) * d + (rnd() - 0.5) * 0.4;
      const cz = Math.sin(a) * d + (rnd() - 0.5) * 0.4;
      const h = 0.7 + rnd() * 1.0;
      p.set(cx, heightAt(cx, cz) - 0.04, cz);
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 3.14, (rnd() - 0.5) * 0.3));
      sc.set(1, h, 1);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
      const t = 0.75 + rnd() * 0.5;
      mesh.setColorAt(i, new THREE.Color(t * 0.9, t, t * 0.55));
      i++;
    }
    mesh.count = i;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }

  function buildRocks() {
    const group = new THREE.Group();
    const rnd = U.mulberry32(4242);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7d776a, roughness: 0.92, flatShading: true });
    const variants = [];
    for (let v = 0; v < 3; v++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const f = 0.7 + U.hash2(k * 3 + v * 17, v * 7 + 1) * 0.62;
        p.setXYZ(k, p.getX(k) * f, p.getY(k) * f * 0.7, p.getZ(k) * f);
      }
      g.computeVertexNormals();
      variants.push(g);
    }
    const meshes = variants.map(g => {
      const im = new THREE.InstancedMesh(g, mat, 12);
      im.castShadow = true; im.receiveShadow = true;
      im.count = 0;
      group.add(im);
      return im;
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 4.9 + Math.pow(rnd(), 0.7) * 26;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const s = 0.12 + Math.pow(rnd(), 2.4) * 0.85;
      const im = meshes[i % 3];
      p.set(x, heightAt(x, z) + s * 0.1, z);
      q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
      sc.set(s, s * 0.8, s);
      m.compose(p, q, sc);
      im.setMatrixAt(im.count++, m);
    }
    return group;
  }

  function buildTree(x, z, s, rnd) {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3d2e, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c5c30, roughness: 1.0, flatShading: true });
    const trunkH = 3.2 * s;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.30 * s, trunkH, 7), trunkMat);
    trunk.position.y = trunkH * 0.5;
    trunk.rotation.z = (rnd() - 0.5) * 0.14;
    g.add(trunk);
    for (let b = 0; b < 3; b++) {
      const bh = trunkH * (0.55 + rnd() * 0.3);
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.1 * s, 1.6 * s, 5), trunkMat);
      br.position.set((rnd() - 0.5) * 0.9 * s, bh, (rnd() - 0.5) * 0.9 * s);
      br.rotation.set((rnd() - 0.5) * 1.1, rnd() * 3, (rnd() - 0.5) * 1.1);
      g.add(br);
    }
    for (let c = 0; c < 3; c++) {
      const rad = (1.5 + rnd() * 1.3) * s;
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(rad, 8, 5), leafMat);
      canopy.position.set((rnd() - 0.5) * 3.4 * s, trunkH + (rnd() - 0.2) * 0.9 * s, (rnd() - 0.5) * 3.4 * s);
      canopy.scale.set(1, 0.42 + rnd() * 0.2, 1);
      canopy.castShadow = true;
      g.add(canopy);
    }
    g.position.set(x, heightAt(x, z) - 0.1, z);
    return g;
  }

  function buildTrees() {
    const group = new THREE.Group();
    const rnd = U.mulberry32(818);
    const spots = [
      [-21, -26, 1.25], [26, -19, 1.05], [33, 9, 1.35], [-30, 12, 1.1],
      [6, -34, 0.95], [-15, 28, 1.15], [19, 26, 0.9]
    ];
    for (const [x, z, s] of spots) group.add(buildTree(x, z, s, rnd));
    return group;
  }

  // distant hills
  function buildHills() {
    const group = new THREE.Group();
    const rnd = U.mulberry32(3131);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d9174, roughness: 1.0, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
      const d = 80 + rnd() * 55;
      const s = 16 + rnd() * 22;
      const geo = new THREE.SphereGeometry(s, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * d, -s * 0.62, Math.sin(a) * d);
      m.scale.set(1.4 + rnd(), 0.55 + rnd() * 0.35, 1.2 + rnd());
      group.add(m);
    }
    return group;
  }

  function build(sunDir) {
    const group = new THREE.Group();
    const sky = buildSky(sunDir);
    const terrain = buildTerrain();
    const water = buildWater();
    group.add(sky, terrain, water, buildGrass(), buildReeds(), buildRocks(), buildTrees(), buildHills());
    return { group, sky, terrain, water };
  }

  return { build, heightAt, WATER_Y, WATER_R, MAX_RIPPLES, PATH_R };
})();
