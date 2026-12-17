'use strict';
/* =====================================================================
   world.js - procedural terrain, waterhole, sky and scenery.
   Everything is generated in code (no external assets).
   ===================================================================== */

const POND = { x: 0, z: 0, R: 2.05, depth: 1.05 };

/* irregular pond shoreline */
function pondEdge(theta) {
  return 1 + 0.105 * Math.sin(3 * theta + 1.30)
           + 0.062 * Math.sin(5 * theta + 0.42)
           + 0.032 * Math.sin(7 * theta + 2.15);
}
function pondRadiusAt(theta) { return POND.R * pondEdge(theta); }

/* height field: rolling ground with a bowl shaped waterhole */
function terrainHeight(x, z) {
  let h = 0.46 * fbm(x * 0.055, z * 0.055, 4)
        + 0.19 * fbm(x * 0.135 + 31.7, z * 0.135 - 12.3, 3)
        + 0.065 * fbm(x * 0.33 - 7.1, z * 0.33 + 4.9, 2);
  h += 0.010 * (x * 0.5 - z * 0.35);
  /* distant rolling hills so the horizon is not a straight line */
  const dc = Math.sqrt(x * x + z * z);
  const hillW = smoothstep(26, 95, dc);
  if (hillW > 0.001) {
    h += hillW * (5.2 * fbm(x * 0.0072 + 3.3, z * 0.0072 - 8.8, 3)
                + 1.9 * fbm(x * 0.021 - 5.1, z * 0.021 + 2.6, 2) + 1.2);
  }
  const dx = x - POND.x, dz = z - POND.z;
  const r = Math.sqrt(dx * dx + dz * dz);
  const th = Math.atan2(dz, dx);
  const Re = pondRadiusAt(th);
  const t = smoothstep(Re + 2.6, Re + 0.15, r);
  const rc = Math.min(r, Re);
  const bowlH = -POND.depth * (1 - (rc / Re) * (rc / Re));
  const lip = 0.30 * Math.exp(-Math.pow(Math.max(0, r - Re) / 1.4, 2));
  const outside = h * (1 - 0.70 * t) + lip;
  return lerp(outside, bowlH, t);
}
function terrainNormal(x, z, out) {
  const e = 0.5;
  const hL = terrainHeight(x - e, z), hR = terrainHeight(x + e, z);
  const hD = terrainHeight(x, z - e), hU = terrainHeight(x, z + e);
  out = out || new THREE.Vector3();
  out.set(hL - hR, 2 * e, hD - hU).normalize();
  return out;
}
function isWater(x, z) {
  const dx = x - POND.x, dz = z - POND.z;
  const r = Math.sqrt(dx * dx + dz * dz);
  return r < pondRadiusAt(Math.atan2(dz, dx));
}

/* ---------------------------- terrain mesh --------------------------- */
function buildTerrain(scene, shared) {
  const SIZE = 320, SEG = 256;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(0.072, 0.160, 0.042);
  const grassDry = new THREE.Color(0.170, 0.155, 0.052);
  const sand = new THREE.Color(0.320, 0.255, 0.150);
  const mud = new THREE.Color(0.090, 0.068, 0.042);
  const rock = new THREE.Color(0.140, 0.132, 0.118);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const dx = x - POND.x, dz = z - POND.z;
    const r = Math.sqrt(dx * dx + dz * dz);
    const Re = pondRadiusAt(Math.atan2(dz, dx));
    const shore = smoothstep(Re + 3.0, Re - 0.4, r);
    const n1 = fbm(x * 0.09 + 5.0, z * 0.09 - 2.0, 3) * 0.5 + 0.5;
    const n2 = fbm(x * 0.42 - 11.0, z * 0.42 + 7.0, 2) * 0.5 + 0.5;
    tmp.copy(grass).lerp(grassDry, clamp01(n1 * 1.15 - 0.12) * 0.60);
    /* dry sandy bank close to the water */
    tmp.lerp(sand, smoothstep(Re + 3.4, Re + 0.25, r) * 0.72);
    tmp.lerp(mud, shore * 0.90);
    // rock on steep slopes
    const e = 0.6;
    const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
    const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
    const slope = Math.sqrt(hx * hx + hz * hz) / (2 * e);
    tmp.lerp(rock, smoothstep(0.30, 0.62, slope) * 0.85);
    tmp.multiplyScalar(0.80 + 0.40 * n2);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: shared.ground, roughness: 0.97, metalness: 0.0
  });
  if (mat.map) { mat.map.repeat.set(SIZE / 5.0, SIZE / 5.0); }  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);
  return mesh;
}

/* ---------------------------- water ---------------------------- */
const MAX_RIPPLES = 12;
function buildWater(scene, shared, skyTex) {
  const SEG = 128, RINGS = 3;
  const pos = [], uv = [], depth = [], idx = [];
  // centre
  pos.push(POND.x, 0, POND.z); uv.push(0.5, 0.5); depth.push(-terrainHeight(POND.x, POND.z));
  for (let ri = 1; ri <= RINGS; ri++) {
    const f = ri / RINGS;
    for (let i = 0; i < SEG; i++) {
      const th = i / SEG * TAU;
      const Re = pondRadiusAt(th);
      const x = POND.x + Math.cos(th) * Re * f;
      const z = POND.z + Math.sin(th) * Re * f;
      pos.push(x, 0, z);
      uv.push(0.5 + 0.5 * Math.cos(th) * f, 0.5 + 0.5 * Math.sin(th) * f);
      const d = -terrainHeight(x, z);
      depth.push(Math.max(0.0, d));
    }
  }
  for (let i = 0; i < SEG; i++) {
    const a = 0, b = 1 + i, c = 1 + ((i + 1) % SEG);
    idx.push(a, c, b);
  }
  for (let ri = 1; ri < RINGS; ri++) {
    const base0 = 1 + (ri - 1) * SEG, base1 = 1 + ri * SEG;
    for (let i = 0; i < SEG; i++) {
      const i2 = (i + 1) % SEG;
      idx.push(base0 + i, base1 + i2, base1 + i);
      idx.push(base0 + i, base0 + i2, base1 + i2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(idx);
  g.computeVertexNormals();

  const ripplePos = [];
  for (let i = 0; i < MAX_RIPPLES; i++) ripplePos.push(new THREE.Vector3(0, 0, -999));
  const rippleDat = [];
  for (let i = 0; i < MAX_RIPPLES; i++) rippleDat.push(new THREE.Vector4(0, 0, 0, 0));

  const uniforms = {
    uTime: { value: 0 },
    uSky: { value: skyTex },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
    uRipPos: { value: ripplePos },
    uRipDat: { value: rippleDat },
    uDetail: { value: shared.water },
    uShallow: { value: new THREE.Vector3(0.125, 0.180, 0.160) },
    uDeep: { value: new THREE.Vector3(0.020, 0.055, 0.065) },
    uFogColor: { value: new THREE.Color(0.72, 0.80, 0.85) },
    uFogNear: { value: 55.0 },
    uFogFar: { value: 165.0 }
  };
  const vert = `
    attribute float aDepth;
    varying vec3 vWorld;
    varying float vDepth;
    varying float vRad;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vDepth = aDepth;
      vec2 dxz = wp.xz - vec2(${POND.x.toFixed(4)}, ${POND.z.toFixed(4)});
      float rr = length(dxz);
      float ang = atan(dxz.y, dxz.x);
      float Re = ${POND.R.toFixed(4)} * (1.0 + 0.105*sin(3.0*ang+1.30) + 0.062*sin(5.0*ang+0.42) + 0.032*sin(7.0*ang+2.15));
      vRad = clamp(rr / max(0.001, Re), 0.0, 1.5);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;
  const frag = `
    precision highp float;
    #define NR ${MAX_RIPPLES}
    uniform float uTime;
    uniform sampler2D uSky;
    uniform sampler2D uDetail;
    uniform vec3 uSunDir;
    uniform vec3 uRipPos[NR];
    uniform vec4 uRipDat[NR];
    uniform vec3 uShallow;
    uniform vec3 uDeep;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    varying vec3 vWorld;
    varying float vDepth;
    varying float vRad;

    // returns wave height and horizontal gradient
    float waves(vec2 p, out vec2 grad){
      float h = 0.0;
      grad = vec2(0.0);
      // ambient wind driven ripples
      for (int i = 0; i < 5; i++){
        float fi = float(i);
        vec2 dir = normalize(vec2(cos(fi*1.9+0.4), sin(fi*1.9+0.4)));
        float k = 2.0 + fi*1.55;
        float sp = 1.0 + fi*0.38;
        float a = 0.0090 / (1.0 + fi*0.62);
        float ph = dot(dir, p) * k - uTime * sp * k;
        h += a * sin(ph);
        grad += dir * (a * k * cos(ph));
      }
      // fine detail ripples
      vec2 q = p * 5.5;
      float d1 = texture2D(uDetail, q * 0.06 + vec2(uTime*0.013, uTime*0.009)).r - 0.5;
      float d2 = texture2D(uDetail, q * 0.11 - vec2(uTime*0.017, uTime*0.005)).r - 0.5;
      h += d1 * 0.012 + d2 * 0.008;
      grad += vec2(d1, d2) * 0.020;
      // impact ripples
      for (int i = 0; i < NR; i++){
        vec3 rp = uRipPos[i];
        if (rp.z < -900.0) continue;
        vec4 rd = uRipDat[i];
        float age = uTime - rd.x;
        if (age < 0.0 || age > 6.0) continue;
        vec2 dv = p - rp.xy;
        float d = length(dv);
        float speed = 1.35;
        float front = age * speed;
        float amp = rd.y * exp(-age * 0.90) * exp(-d * 0.55);
        float w = 0.30 + age * 0.30;
        float x = (d - front) / w;
        float env = exp(-x * x);
        float ph = (d - front) * 7.5;
        h += amp * env * sin(ph) * 0.085;
        float dp = amp * (env * 7.5 * cos(ph) - 2.0 * x / w * env * sin(ph)) ;
        grad += dv / max(d, 0.02) * (dp * 0.085 + amp * env * sin(ph) * 0.55 * 0.085);
      }
      return h;
    }
    void main(){
      vec2 grad;
      vec2 p = vWorld.xz;
      float h = waves(p, grad);
      vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
      vec3 V = normalize(cameraPosition - vWorld);
      float fres = mix(0.050, 1.0, pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2));
      vec3 R = reflect(-V, N);
      vec2 ruv = vec2(atan(R.z, R.x) / 6.28318530718 + 0.5, 0.5 + asin(clamp(R.y, -1.0, 1.0)) / 3.14159265359);
      vec3 sky = texture2D(uSky, ruv).rgb;
      float dfac = clamp(vDepth / 0.80, 0.0, 1.0);
      vec3 base = mix(uShallow, uDeep, dfac);
      vec3 col = mix(base, sky, fres);
      // sun specular (sharp glint + broad sheen)
      vec3 H = normalize(uSunDir + V);
      float ndh = max(dot(N, H), 0.0);
      col += vec3(1.0, 0.97, 0.88) * (pow(ndh, 900.0) * 5.0 + pow(ndh, 60.0) * 0.30);
      // foam from the impact ripples
      float foam = 0.0;
      for (int i = 0; i < NR; i++){
        vec3 rp = uRipPos[i];
        if (rp.z < -900.0) continue;
        vec4 rd = uRipDat[i];
        float age = uTime - rd.x;
        if (age < 0.0 || age > 3.0) continue;
        float d = length(p - rp.xy);
        float front = age * 1.35;
        foam += rd.y * exp(-age*1.6) * exp(-abs(d - front) * 5.5) * 0.70;
      }
      col += vec3(0.85, 0.90, 0.92) * clamp(foam, 0.0, 0.5);
      float alpha = mix(0.80, 0.97, dfac) * smoothstep(1.0, 0.90, vRad);
      alpha = clamp(alpha + clamp(foam,0.0,0.4), 0.0, 0.97);
      float fogF = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
      col = mix(col, uFogColor, fogF);
      gl_FragColor = vec4(col, alpha);
    }
  `;
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.renderOrder = 2;
  scene.add(mesh);
  return { mesh, uniforms };
}

/* ---------------------------- sky ---------------------------- */
function buildSky(scene, renderer, shared) {
  const sunDir = new THREE.Vector3(0.42, 0.52, 0.34).normalize();
  const tex = shared.sky;
  const geo = new THREE.SphereGeometry(400, 48, 32);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(geo, mat);
  dome.frustumCulled = false;
  scene.add(dome);
  /* environment map generated from a tiny scene (sky + ground bounce) */
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), mat.clone());
  envScene.add(envSky);
  const envGround = new THREE.Mesh(
    new THREE.SphereGeometry(59, 24, 16, 0, TAU, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.10, 0.13, 0.055), side: THREE.BackSide })
  );
  envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.0, 0.5, 200);
  pmrem.dispose();
  return { dome, envMap: rt.texture, sunDir };
}

/* ---------------------------- scenery ---------------------------- */
function buildScenery(scene, shared) {
  const group = new THREE.Group();
  /* --- rocks --- */
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.95, metalness: 0.0, vertexColors: true });
  const rockGeoList = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const seed = i * 13.7;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const n = fbm(x * 1.7 + seed, z * 1.7 - seed, 3) * 0.5 + fbm(y * 2.3 - seed, x * 2.1 + seed, 2) * 0.35;
      const s = 1 + n * 0.42;
      p.setXYZ(k, x * s, y * s * 0.72, z * s);
      const sh = 0.72 + 0.42 * (y * 0.5 + 0.5) + 0.12 * (fbm(x * 6 + seed, z * 6, 2) * 0.5 + 0.5);
      const c = new THREE.Color(0.34 * sh, 0.31 * sh, 0.28 * sh);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    rockGeoList.push(g);
  }
  const rockSpots = [];
  for (let i = 0; i < 14; i++) {
    const th = (i / 14) * TAU + hash2(i, 3.1) * 1.2;
    const rr = 5.0 + hash2(i, 7.7) * 16.0;
    const x = POND.x + Math.cos(th) * rr;
    const z = POND.z + Math.sin(th) * rr;
    const s = 0.20 + hash2(i, 11.3) * 0.55;
    const m = new THREE.Mesh(rockGeoList[i], rockMat);
    m.position.set(x, terrainHeight(x, z) - s * 0.18, z);
    m.rotation.set(hash2(i, 1) * 0.4 - 0.2, hash2(i, 2) * TAU, hash2(i, 5) * 0.4 - 0.2);
    m.scale.set(s * (0.8 + hash2(i, 9) * 0.6), s * (0.7 + hash2(i, 4) * 0.5), s * (0.8 + hash2(i, 6) * 0.6));
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    rockSpots.push([x, z]);
  }
  /* --- grass tufts --- */
  const bladePos = [], bladeCol = [], bladeIdx = [];
  const NB = 7;
  for (let b = 0; b < NB; b++) {
    const a = b / NB * TAU + 0.3 * b;
    const lean = 0.35 + 0.3 * hash2(b, 2.2);
    const hgt = 0.30 + 0.26 * hash2(b, 4.4);
    const wdt = 0.026;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * wdt, pz = dx * wdt;
    const base = bladePos.length / 3;
    const tipx = dx * lean * hgt, tipz = dz * lean * hgt;
    bladePos.push(-px, 0, -pz, px, 0, pz, tipx + px * 0.25, hgt, tipz + pz * 0.25, tipx - px * 0.25, hgt, tipz - pz * 0.25);
    for (let k = 0; k < 4; k++) {
      const up = k >= 2 ? 1 : 0;
      const c = 0.55 + 0.45 * up;
      bladeCol.push(0.10 * c, 0.20 * c, 0.055 * c);
    }
    bladeIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const tuftGeo = new THREE.BufferGeometry();
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(bladePos, 3));
  tuftGeo.setAttribute('color', new THREE.Float32BufferAttribute(bladeCol, 3));
  tuftGeo.setIndex(bladeIdx);
  tuftGeo.computeVertexNormals();
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1.0, metalness: 0, side: THREE.DoubleSide });
  const NGRASS = 2400;
  const grass = new THREE.InstancedMesh(tuftGeo, tuftMat, NGRASS);
  grass.castShadow = false; grass.receiveShadow = true;
  const mtx = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const sv = new THREE.Vector3();
  const pv = new THREE.Vector3();
  let placed = 0, guard = 0;
  while (placed < NGRASS && guard < NGRASS * 12) {
    guard++;
    const x = (hash2(guard, 1.7) - 0.5) * 90;
    const z = (hash2(guard, 5.3) - 0.5) * 90;
    const r = Math.hypot(x - POND.x, z - POND.z);
    if (r < pondRadiusAt(Math.atan2(z - POND.z, x - POND.x)) + 0.6) continue;
    if (r > 42) continue;
    const h = terrainHeight(x, z);
    const s = 0.42 + hash2(guard, 9.1) * 0.52;
    pv.set(x, h - 0.01, z);
    qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(guard, 3.3) * TAU);
    sv.set(s, s * (0.8 + hash2(guard, 8.8) * 0.6), s);
    mtx.compose(pv, qq, sv);
    grass.setMatrixAt(placed++, mtx);
  }
  grass.count = placed;
  grass.instanceMatrix.needsUpdate = true;
  group.add(grass);
  /* --- distant acacia trees --- */
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x3c3123, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x333f1b, roughness: 0.95, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const th = (i / 6) * TAU + hash2(i, 21.3) * 0.8;
    const rr = 30 + hash2(i, 31.7) * 28;
    const x = POND.x + Math.cos(th) * rr;
    const z = POND.z + Math.sin(th) * rr;
    const base = terrainHeight(x, z);
    const tr = new THREE.Group();
    tr.position.set(x, base - 0.2, z);
    tr.rotation.y = hash2(i, 41.1) * TAU;
    const H = 3.2 + hash2(i, 51.5) * 2.0;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.20, H, 7), barkMat);
    trunk.position.y = H / 2; trunk.castShadow = true;
    const tilt = new THREE.Group(); tilt.rotation.z = (hash2(i, 61.9) - 0.5) * 0.16;
    tilt.add(trunk); tr.add(tilt);
    const nb = 5;
    for (let b = 0; b <= nb; b++) {
      const a = b / nb * TAU + 0.4;
      const bl = 1.7 + hash2(i * 7 + b, 3.7) * 1.5;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.075, bl, 5), barkMat);
      const g2 = new THREE.Group();
      g2.position.y = H - 0.35;
      g2.rotation.y = a;
      const arm = new THREE.Group();
      arm.rotation.z = -0.95;
      br.position.y = bl / 2;
      arm.add(br);
      const pad = new THREE.Mesh(new THREE.SphereGeometry(1.5 + hash2(i * 3 + b, 9.3) * 0.7, 12, 8), leafMat);
      pad.scale.set(1.0, 0.19, 1.0);
      /* irregular edge so the canopy does not read as a smooth disc */
      const pp = pad.geometry.attributes.position;
      for (let k = 0; k < pp.count; k++) {
        const px = pp.getX(k), py = pp.getY(k), pz = pp.getZ(k);
        const rr = 1 + 0.26 * (fbm(px * 1.3 + b * 7.1, pz * 1.3 - i * 3.3, 3));
        pp.setXYZ(k, px * rr, py * rr, pz * rr);
      }
      pad.geometry.computeVertexNormals();
      pad.position.set(0, bl + 0.15, 0);
      pad.castShadow = true;
      arm.add(pad);
      g2.add(arm);
      tilt.add(g2);
    }
    const crown = new THREE.Mesh(new THREE.SphereGeometry(2.2, 14, 9), leafMat);
    crown.scale.set(1.0, 0.17, 1.0);
    const cp = crown.geometry.attributes.position;
    for (let k = 0; k < cp.count; k++) {
      const px = cp.getX(k), py = cp.getY(k), pz = cp.getZ(k);
      const rr = 1 + 0.22 * (fbm(px * 0.9 + i * 5.5, pz * 0.9 + i * 2.2, 3));
      cp.setXYZ(k, px * rr, py * rr, pz * rr);
    }
    crown.geometry.computeVertexNormals();
    crown.position.y = H + 0.3;
    crown.castShadow = true;
    tilt.add(crown);
    group.add(tr);
  }
  scene.add(group);
  return group;
}
