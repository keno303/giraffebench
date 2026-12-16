/* World: terrain, waterhole, sky, lighting, savanna vegetation. All procedural. */
(function () {
  'use strict';
  const G = window.G;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.clamp = clamp; G.sstep = sstep;
  G.mix = (a, b, t) => a + (b - a) * t;
  G.mod = (a, n) => ((a % n) + n) % n;

  // ---------------- hydrography & terrain ----------------
  G.WATER_LEVEL = -0.14;
  G.POND = { cx: 0.3, cz: 0.1, rx: 3.75, rz: 3.0 };

  G.pondR = function (x, z) {
    const P = G.POND;
    const dx = (x - P.cx) / P.rx, dz = (z - P.cz) / P.rz;
    const a = Math.atan2(dz, dx);
    const wob = 1 + 0.050 * Math.sin(a * 3 + 0.7) + 0.030 * Math.sin(a * 5 - 1.1) + 0.018 * Math.sin(a * 2 + 2.0);
    return Math.sqrt(dx * dx + dz * dz) / wob;
  };

  G.baseHeight = function (x, z) {
    let h = 0.33;
    h += (G.fbm(x * 0.045 + 11.3, z * 0.045 - 4.1, 4, 101) - 0.5) * 1.05;
    h += (G.fbm(x * 0.105 - 2.0, z * 0.105 + 7.0, 3, 202) - 0.5) * 0.34;
    h += (G.fbm(x * 0.33 + 5.3, z * 0.33 + 1.9, 2, 303) - 0.5) * 0.085;
    const rr = Math.sqrt(x * x + z * z);
    if (rr > 42) {
      h += sstep(42, 92, rr) * (1.8 + 4.5 * G.fbm(x * 0.02 + 2, z * 0.02 + 9, 3, 606));
    }
    return h;
  };

  G.groundHeight = function (x, z) {
    const b = G.baseHeight(x, z);
    const r = G.pondR(x, z);
    let h;
    if (r >= 1.15) {
      h = b;
    } else {
      // shore shelf + drop-off; basin floor sits at -1.02 so water is clearly deeper in the middle
      const t = sstep(0.56, 1.14, r);
      const d = 1 - t;
      const bed = -1.04 + (G.fbm(x * 0.6 + 3, z * 0.6 + 1, 2, 404) - 0.5) * 0.10;
      h = b * (1 - d) + bed * d;
    }
    // low muddy bank swell just outside the water, and a gently sunken waterhole bowl
    const bank = Math.exp(-Math.pow((r - 1.03) / 0.16, 2));
    h -= bank * 0.035;
    h -= 0.11 * (1 - sstep(1.02, 1.95, r));
    return h;
  };

  G.terrainNormal = function (x, z, out) {
    const e = 0.16;
    const hL = G.groundHeight(x - e, z), hR = G.groundHeight(x + e, z);
    const hD = G.groundHeight(x, z - e), hU = G.groundHeight(x, z + e);
    out = out || new THREE.Vector3();
    out.set(hL - hR, 2 * e, hD - hU).normalize();
    return out;
  };

  // ---------------- sky ----------------
  G.SUN_DIR = new THREE.Vector3(-0.80, 0.34, 0.42).normalize();
  G.FOG_COLOR = new THREE.Color(0xdec29d);

  function buildSky() {
    const geo = new THREE.SphereGeometry(360, 48, 28);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSunDir: { value: G.SUN_DIR.clone() },
        uZenith: { value: new THREE.Color(0x2a70c0) },
        uHorizon: { value: new THREE.Color(0xf6bf88) },
        uHaze: { value: new THREE.Color(0xdec29d) },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vDir = wp.xyz;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'varying vec3 vDir;',
        'uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uHaze; uniform float uTime;',
        'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), u.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), u.x), u.y); }',
        'float fbm(vec2 p){ float v=0.0, a=0.5; mat2 m=mat2(1.6,1.2,-1.2,1.6);',
        '  for(int i=0;i<5;i++){ v += a*vnoise(p); p = m*p; a *= 0.5; } return v; }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float y = d.y;',
        // the visible sky band near the horizon already turns clearly blue; zenith deepens above it
        '  float up = pow(clamp((y + 0.008) / 0.19, 0.0, 1.0), 0.64);',
        '  vec3 col = mix(uHorizon, uZenith, up);',
        // warm golden-hour wash hugging the horizon, stronger toward the sun
        '  float sd = max(dot(d, uSunDir), 0.0);',
        '  float band = exp(-max(y, 0.0) * 42.0);',
        '  col = mix(col, vec3(1.0, 0.61, 0.35), band * 0.52 * (0.25 + 0.75 * pow(sd, 1.8)));',
        '  col = mix(col, uHaze, smoothstep(0.006, -0.05, y));',
        // sun glow & disc
        '  col += vec3(1.0, 0.58, 0.25) * pow(sd, 6.0) * 0.40;',
        '  col += vec3(1.0, 0.76, 0.48) * pow(sd, 46.0) * 0.62;',
        '  float disc = smoothstep(0.99955, 0.99985, sd);',
        '  col = mix(col, vec3(6.0, 4.3, 2.5), disc);',
        // cumulus clouds — low band of billowing forms with warm sunlit tops and cool grey bases
        '  if (y > 0.002) {',
        '    vec2 cp = d.xz / (abs(y) + 0.22);',
        '    float big = fbm(cp * 0.50 + vec2(uTime * 0.004, 3.1));',
        '    float det = fbm(cp * 1.75 + vec2(5.7 - uTime * 0.006, 1.4));',
        '    float shape = big * 0.78 + det * 0.26;',
        '    float m = smoothstep(0.515, 0.635, shape);',
        '    m *= smoothstep(0.002, 0.022, y) * (1.0 - smoothstep(0.55, 0.95, y) * 0.5);',
        '    vec3 lit = mix(vec3(0.98, 0.88, 0.84), vec3(1.55, 1.16, 0.84), pow(sd, 1.3));',
        '    lit *= 0.80 + 0.42 * det;',
        '    vec3 baseShade = vec3(0.50, 0.53, 0.65);',
        '    vec3 cloudCol = mix(baseShade, lit, smoothstep(0.45, 0.69, shape) * 0.85 + 0.10);',
        '    col = mix(col, cloudCol, m * 0.90);',
        // thin high cirrus streaks
        '    vec2 sp = vec2(d.x * 2.2 + d.z * 0.6, d.z * 2.2 - d.x * 0.6) / (y + 0.30);',
        '    float cir = smoothstep(0.50, 0.80, fbm(sp * vec2(0.7, 2.4) + vec2(9.0, uTime * 0.003)));',
        '    col += vec3(1.0, 0.86, 0.76) * cir * 0.20 * smoothstep(0.05, 0.30, y);',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return mesh;
  }

  // ---------------- terrain mesh ----------------
  function buildTerrain(gtex) {
    const N = 280, EXT = 92, POW = 1.62;
    const verts = (N + 1) * (N + 1);
    const pos = new Float32Array(verts * 3);
    const col = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const idx = new Uint32Array(N * N * 6);
    const cGrassA = new THREE.Color(0xa69c54), cGrassB = new THREE.Color(0x7a8a42);
    const cStraw = new THREE.Color(0xc9b06b), cEarth = new THREE.Color(0x9d7c5a), cEarthD = new THREE.Color(0x775c43);
    const cMud = new THREE.Color(0x5a4835), cBed = new THREE.Color(0x2b2822), cWet = new THREE.Color(0x40372c);
    const cTrail = new THREE.Color(0x8c6d4e);
    const trails = [
      [[-12.5, 0.8], [-9.6, 1.5], [-7.3, 2.2], [-6.0, 1.35], [-4.8, 0.65], [-4.1, 0.15]],
      [[-11.2, 2.9], [-8.6, 3.55], [-6.0, 3.78], [-3.7, 3.72], [-2.2, 3.08]]
    ];
    function trailDist(x, z) {
      let best = 1e9;
      for (const tr of trails) for (let i = 0; i < tr.length - 1; i++) {
        const ax = tr[i][0], az = tr[i][1], bx = tr[i + 1][0], bz = tr[i + 1][1];
        const dx = bx - ax, dz = bz - az;
        const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        const dd = Math.hypot(x - (ax + dx * k), z - (az + dz * k));
        if (dd < best) best = dd;
      }
      return best;
    }
    let p = 0, q = 0, t = 0;
    function mapAxis(u) { return Math.sign(u) * Math.pow(Math.abs(u), POW) * EXT; }
    for (let j = 0; j <= N; j++) {
      const v = (j / N) * 2 - 1;
      const z = mapAxis(v);
      for (let i = 0; i <= N; i++, p += 3, q += 2) {
        const u = (i / N) * 2 - 1;
        const x = mapAxis(u);
        const h = G.groundHeight(x, z);
        pos[p] = x; pos[p + 1] = h; pos[p + 2] = z;
        uv[q] = x / 8.5 + 0.31; uv[q + 1] = z / 8.5 + 0.17;
        const r = G.pondR(x, z);
        let c;
        // savanna mosaic: straw grass, olive patches, bare red-brown earth
        const gn = G.fbm(x * 0.065 + 3.7, z * 0.065 - 8.1, 4, 401);
        const gn2 = G.fbm(x * 0.21 - 5.0, z * 0.21 + 2.2, 3, 402);
        const en = G.fbm(x * 0.05 + 12.0, z * 0.05 - 3.0, 3, 403);
        c = cGrassA.clone().lerp(cGrassB, sstep(0.34, 0.66, gn));
        c.lerp(cStraw, clamp((gn2 - 0.42) * 1.8, 0, 0.72));
        const earth = sstep(0.61, 0.77, en) * 0.58;
        c.lerp(cEarth, earth);
        // weathered game trails winding down to the water
        const tr = trailDist(x, z);
        const trail = sstep(0.85, 0.22, tr) * (0.42 + 0.18 * gn2);
        c.lerp(cTrail, trail * 0.78);
        // dusty, trodden soil around the waterhole rim (and the game trails leading to it)
        const rim = sstep(1.42, 1.08, r);
        c.lerp(cEarthD, rim * 0.42);
        // wet mud band and dark basin
        const mud = sstep(1.10, 0.93, r);
        c.lerp(cMud, mud * 0.92);
        const under = sstep(0.95, 0.80, r);
        c.lerp(cWet, under * 0.8);
        const deep = sstep(0.84, 0.38, r);
        c.lerp(cBed, deep * 0.90);
        // dappled soil brightness
        const bright = 0.91 + 0.22 * G.fbm(x * 0.33 + 1.1, z * 0.33 + 8.4, 2, 405);
        c.multiplyScalar(bright);
        col[p] = c.r; col[p + 1] = c.g; col[p + 2] = c.b;
      }
    }
    let k = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c2 = a + N + 1, d = c2 + 1;
      idx[k++] = a; idx[k++] = c2; idx[k++] = b;
      idx[k++] = b; idx[k++] = c2; idx[k++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      map: gtex.map, bumpMap: gtex.bump, bumpScale: 0.22,
      vertexColors: true, roughness: 0.97, metalness: 0.0, color: 0xffffff
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }

  // ---------------- water ----------------
  const MAX_RIPPLES = 32;
  function buildWater() {
    const geo = new THREE.PlaneGeometry(15, 12, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const ripples = [];
    for (let i = 0; i < MAX_RIPPLES; i++) ripples.push(new THREE.Vector4(0, 0, -99, 0));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uRipples: { value: ripples },
        uRippleCount: { value: 0 },
        uSunDir: { value: G.SUN_DIR.clone() },
        uDeep: { value: new THREE.Color(0x143b3b) },
        uShallow: { value: new THREE.Color(0x455236) },
        uHorizon: { value: new THREE.Color(0xf2bd88) },
        uZenith: { value: new THREE.Color(0x3f77b5) },
        uFogColor: { value: G.FOG_COLOR.clone() },
        uFogDensity: { value: 0.0062 },
        uCenter: { value: new THREE.Vector2(G.POND.cx, G.POND.cz) },
        uRadii: { value: new THREE.Vector2(G.POND.rx, G.POND.rz) }
      },
      vertexShader: [
        'varying vec3 vWorld;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'varying vec3 vWorld;',
        'uniform float uTime; uniform vec4 uRipples[' + MAX_RIPPLES + ']; uniform int uRippleCount;',
        'uniform vec3 uSunDir; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uFogColor;',
        'uniform float uFogDensity; uniform vec2 uCenter; uniform vec2 uRadii;',
        'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), u.x), mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), u.x), u.y); }',
        // tiny analytic swell so the surface is alive even between events
        'float swell(vec2 q){',
        '  float h = 0.021 * sin(q.x * 1.9 + q.y * 0.8 + uTime * 1.15);',
        '  h += 0.015 * sin(q.y * 2.6 - q.x * 0.7 - uTime * 0.90);',
        '  h += 0.009 * sin((q.x * 0.8 + q.y * 1.3) * 4.1 + uTime * 1.9);',
        '  h += 0.006 * sin(q.x * 6.3 - q.y * 5.1 + uTime * 2.5);',
        '  h += 0.0035 * sin(q.x * 12.5 + q.y * 9.0 - uTime * 3.1);',
        '  return h;',
        '}',
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  float e = 0.04;',
        '  vec2 grad = vec2(swell(p + vec2(e, 0.0)) - swell(p - vec2(e, 0.0)), swell(p + vec2(0.0, e)) - swell(p - vec2(0.0, e))) / (2.0 * e);',
        '  float crest = 0.0;',
        '  float ringGlow = 0.0;',
        '  for (int i = 0; i < ' + MAX_RIPPLES + '; i++) {',
        '    if (i >= uRippleCount) break;',
        '    vec4 rp = uRipples[i];',
        '    float age = rp.z;',
        '    if (age < 0.0 || age > 4.9) continue;',
        '    vec2 d = p - rp.xy;',
        '    float dist = length(d) + 0.0001;',
        '    float front = 0.09 + age * 0.52;',
        '    float w = 0.085 + age * 0.075;',
        '    float x = (dist - front) / w;',
        '    float env = exp(-x * x) * exp(-age * 0.95) * rp.w;',
        // fade in during the first 60 ms so a new ring is born cleanly
        '    env *= smoothstep(0.0, 0.06, age);',
        '    float ph = (dist - front) * 15.0;',
        '    float wave = cos(ph);',
        '    float dwave = -sin(ph) * 15.0;',
        '    vec2 dir = d / dist;',
        '    grad += dir * env * (-2.0 * x / w * wave + dwave) * 0.050;',
        '    crest += env * wave;',
        '    ringGlow += env * (0.55 + 0.45 * cos(ph + 1.2));',
        '    // pale trailing rings after the leading crest have passed',
        '    float inner = age * 0.52 - dist;',
        '    if (inner > 0.0) {',
        '      float g = exp(-inner * 2.8) * exp(-age * 1.1) * rp.w;',
        '      crest += sin(dist * 24.0 - age * 8.0) * g * 0.30;',
        '      grad += dir * cos(dist * 24.0 - age * 8.0) * g * 7.5 * 0.050;',
        '    }',
        '  }',
        '  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  float ndv = max(dot(n, V), 0.001);',
        '  float fres = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.2);',
        '  vec3 R = reflect(-V, n);',
        // reflected sky: warm and luminous near the reflected horizon, turning blue higher up
        '  float ry = clamp(R.y, 0.0, 1.0);',
        '  vec3 sky = mix(uHorizon, uZenith, pow(clamp(ry * 1.55, 0.0, 1.0), 0.65));',
        '  sky = mix(sky, vec3(0.86, 0.58, 0.34), exp(-ry * 9.0) * 0.30);',
        '  sky *= 0.62;',
        // soft broken cloud reflections
        '  float cl = vnoise(vec2(R.x * 5.0, R.z * 9.0) + vec2(uTime * 0.015, 0.0));',
        '  sky += vec3(0.10, 0.09, 0.08) * smoothstep(0.52, 0.80, cl) * smoothstep(0.03, 0.25, ry);',
        '  float sd = max(dot(R, uSunDir), 0.0);',
        '  vec3 sun = vec3(1.0, 0.74, 0.46) * (pow(sd, 420.0) * 14.0 + pow(sd, 30.0) * 0.90);',
        // water body colour: denser/darker toward the middle, muddy-green near shore
        '  vec2 q = (p - uCenter) / uRadii;',
        '  float rr = length(q);',
        '  vec3 body = mix(uShallow, uDeep, smoothstep(0.08, 0.82, rr));',
        '  body *= 0.78 + 0.24 * vnoise(p * 2.6 + vec2(uTime * 0.10, 0.0));',
        '  body = mix(body, body + vec3(0.050, 0.052, 0.034), clamp(crest * 0.6 + 0.45, 0.0, 1.0));',
        // slight darkening in the troughs and a thin luminous line on the leading crest of every ripple
        '  float refl = clamp(0.085 + 0.20 * fres + 0.10 * clamp(length(grad), 0.0, 1.2), 0.06, 0.52);',
        '  vec3 col = mix(body, sky, refl);',
        '  col *= 1.0 + crest * 0.085;',
        '  col += sun + vec3(1.0, 0.88, 0.70) * crest * 0.10 + vec3(0.95, 0.90, 0.78) * ringGlow * 0.065;',
        '  float distCam = length(cameraPosition - vWorld);',
        '  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * distCam * distCam);',
        '  col = mix(col, uFogColor, fogF);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(G.POND.cx, G.WATER_LEVEL, G.POND.cz);
    mesh.renderOrder = 2;
    mesh.name = 'water';
    mesh.userData.ripples = ripples;
    mesh.userData.maxRipples = MAX_RIPPLES;
    return mesh;
  }

  // ---------------- helpers for trees / plants ----------------
  const _up = new THREE.Vector3(0, 1, 0);
  function cylinderBetween(a, b, rA, rB, mat, radial, off) {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    const geo = new THREE.CylinderGeometry(rB, rA, len, radial || 6, 1, false);
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(_up, d.clone().normalize());
    if (off) m.position.add(off);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function addBranch(group, pts, r0, r1, mat, radial) {
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const ra = r0 + (r1 - r0) * Math.pow(t0, 0.85);
      const rb = r0 + (r1 - r0) * Math.pow(t1, 0.85);
      group.add(cylinderBetween(pts[i], pts[i + 1], ra, rb, mat, radial || 6));
    }
  }
  function sampleCurve(p0, p1, p2, p3, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = 1 - t;
      out.push(new THREE.Vector3(
        s * s * s * p0.x + 3 * s * s * t * p1.x + 3 * s * t * t * p2.x + t * t * t * p3.x,
        s * s * s * p0.y + 3 * s * s * t * p1.y + 3 * s * t * t * p2.y + t * t * t * p3.y,
        s * s * s * p0.z + 3 * s * s * t * p1.z + 3 * s * t * t * p2.z + t * t * t * p3.z
      ));
    }
    return out;
  }

  let _leafGeo = null;
  function leafGeometry() {
    if (_leafGeo) return _leafGeo;
    // a slightly folded diamond leaf card, about 0.8 x 0.36 units
    const v = [
      0, -0.19, 0.0, -0.40, -0.02, 0.07, 0, 0.19, 0.0,
      0, -0.19, 0.0, 0, 0.19, 0.0, 0.40, -0.02, 0.07
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    g.computeVertexNormals();
    _leafGeo = g;
    return g;
  }

  function leafInstanceBuilder(material, total) {
    const mesh = new THREE.InstancedMesh(leafGeometry(), material, total);
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.frustumCulled = false;
    return mesh;
  }

  // ---------------- acacia trees ----------------
  const LEAF_PALETTE = [0x36431e, 0x485626, 0x5b6a2e, 0x6d7a38, 0x7f8844, 0x8f8d4b, 0x424f24];
  function addCanopyCluster(spec, center, rx, ry, rz, count) {
    for (let i = 0; i < count; i++) {
      // squashed ellipsoid shell with a little interior fill
      const u = spec.rng() * 2 - 1, th = spec.rng() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const rad = Math.pow(spec.rng(), 0.35);
      const px = center.x + s * Math.cos(th) * rx * rad;
      const py = center.y + u * ry * rad + (spec.rng() - 0.5) * 0.18;
      const pz = center.z + s * Math.sin(th) * rz * rad;
      const yaw = spec.rng() * Math.PI * 2;
      const tiltX = (spec.rng() - 0.5) * 0.9 + (u > 0 ? 0.1 : -0.1);
      const tiltZ = (spec.rng() - 0.5) * 0.7;
      spec.leaves.push({ p: new THREE.Vector3(px, py, pz), yaw: yaw, tiltX: tiltX, tiltZ: tiltZ, s: 0.42 + spec.rng() * 0.36, c: LEAF_PALETTE[Math.floor(spec.rng() * LEAF_PALETTE.length)] });
    }
  }

  function makeAcacia(world, opts) {
    const rng = G.rng(opts.seed || 1);
    const g = new THREE.Group();
    const sc = opts.scale || 1;
    const mat = opts.barkMat;
    const topH = (3.9 + rng() * 0.85) * sc;
    const r0 = (0.205 + rng() * 0.055) * sc;
    const leanX = (rng() - 0.5) * 1.1 * sc, leanZ = (rng() - 0.5) * 0.9 * sc;
    const bendX = (rng() - 0.5) * 0.45 * sc, bendZ = (rng() - 0.5) * 0.45 * sc;
    const fork = new THREE.Vector3(leanX, topH, leanZ);
    // trunk (two gently bending stages)
    const trunkLow = sampleCurve(
      new THREE.Vector3(0, -0.4, 0),
      new THREE.Vector3(bendX * 0.4 + leanX * 0.10, topH * 0.32, bendZ * 0.4 + leanZ * 0.10),
      new THREE.Vector3(leanX * 0.62 - bendX * 0.3, topH * 0.68, leanZ * 0.62 - bendZ * 0.3),
      fork, 5
    );
    addBranch(g, trunkLow, r0 * 1.20, r0 * 0.78, mat, 8);
    // root flare
    const flare = cylinderBetween(new THREE.Vector3(0, -0.45, 0), new THREE.Vector3(leanX * 0.08 + bendX * 0.1, 0.40 * sc, leanZ * 0.08 + bendZ * 0.1), r0 * 1.55, r0 * 1.10, mat, 9);
    g.add(flare);

    const clusters = [];
    const primaries = 4 + Math.floor(rng() * 2);
    const baseAng = rng() * Math.PI * 2;
    const topY = fork.y + (0.95 + rng() * 0.40) * sc;
    for (let i = 0; i < primaries; i++) {
      const ang = baseAng + (i / primaries) * Math.PI * 2 + (rng() - 0.5) * 0.40;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const len = (2.55 + rng() * 0.95) * sc;
      const rise = (0.85 + rng() * 0.48) * sc;
      const p0 = fork.clone();
      const p1 = fork.clone().add(new THREE.Vector3(dx * len * 0.30, rise * 0.55, dz * len * 0.30));
      const p2 = fork.clone().add(new THREE.Vector3(dx * len * 0.72, rise * 0.95, dz * len * 0.72));
      const p3 = fork.clone().add(new THREE.Vector3(dx * len, rise * 1.04 + (rng() - 0.5) * 0.34 * sc, dz * len));
      const pts = sampleCurve(p0, p1, p2, p3, 5);
      addBranch(g, pts, r0 * 0.62, r0 * 0.19, mat, 6);
      // secondary branches fork out from the outer half of each primary limb
      const nSec = 3;
      for (let j = 0; j < nSec; j++) {
        const side = (j % 2 === 0) ? 1 : -1;
        const ang2 = ang + side * (0.34 + rng() * 0.60);
        const startT = 0.44 + j * 0.17;
        const sIdx = Math.min(pts.length - 1, Math.round(startT * (pts.length - 1)));
        const start = pts[sIdx].clone();
        const len2 = (1.15 + rng() * 0.75) * sc;
        const rise2 = (0.18 + rng() * 0.36) * sc;
        const end = start.clone().add(new THREE.Vector3(Math.cos(ang2) * len2, rise2, Math.sin(ang2) * len2));
        const q1 = start.clone().add(new THREE.Vector3(Math.cos(ang2) * len2 * 0.35, rise2 * 0.7 + 0.12 * sc, Math.sin(ang2) * len2 * 0.35));
        const q2 = start.clone().add(new THREE.Vector3(Math.cos(ang2) * len2 * 0.75, rise2 * 0.95 + 0.10 * sc, Math.sin(ang2) * len2 * 0.75));
        const pts2 = sampleCurve(start, q1, q2, end, 4);
        addBranch(g, pts2, r0 * 0.24, r0 * 0.055, mat, 5);
        clusters.push({ c: end.clone().add(new THREE.Vector3(0, 0.10 * sc, 0)), rx: (1.30 + rng() * 0.55) * sc, ry: (0.36 + rng() * 0.15) * sc, rz: (1.20 + rng() * 0.50) * sc, core: j === 0 });
      }
      // an extra crown cluster around the primary tip, plus a lower tuft to give the canopy depth
      clusters.push({ c: new THREE.Vector3(p3.x, Math.min(p3.y, topY) + 0.04 * sc, p3.z), rx: (1.45 + rng() * 0.50) * sc, ry: (0.41 + rng() * 0.16) * sc, rz: (1.35 + rng() * 0.50) * sc, core: true });
      clusters.push({ c: new THREE.Vector3(p2.x, p2.y - 0.12 * sc, p2.z), rx: (1.15 + rng() * 0.35) * sc, ry: (0.28 + rng() * 0.10) * sc, rz: (1.05 + rng() * 0.35) * sc, core: false });
      clusters.push({ c: new THREE.Vector3(p3.x * 0.6 + p2.x * 0.4, p3.y - 0.26 * sc, p3.z * 0.6 + p2.z * 0.4), rx: (1.0 + rng() * 0.4) * sc, ry: (0.26 + rng() * 0.1) * sc, rz: (0.95 + rng() * 0.4) * sc, core: false });
    }
    // central crown to fill the umbrella top
    clusters.push({ c: new THREE.Vector3(fork.x * 0.8, topY - 0.06 * sc, fork.z * 0.8), rx: 2.15 * sc, ry: 0.36 * sc, rz: 2.0 * sc, core: true });
    clusters.push({ c: new THREE.Vector3(fork.x * 0.85, topY - 0.20 * sc, fork.z * 0.85), rx: 1.8 * sc, ry: 0.30 * sc, rz: 1.7 * sc, core: false });

    // leaves
    const count = opts.leafCount || 70;
    const spec = { rng: rng, leaves: [] };
    for (const cl of clusters) addCanopyCluster(spec, cl.c, cl.rx, cl.ry, cl.rz, Math.round(count * (opts.detail === undefined ? 1 : opts.detail)));
    const leafMat = opts.leafMat;
    const leaves = leafInstanceBuilder(leafMat, spec.leaves.length);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), scv = new THREE.Vector3(), col = new THREE.Color();
    for (let i = 0; i < spec.leaves.length; i++) {
      const l = spec.leaves[i];
      eu.set(l.tiltX, l.yaw, l.tiltZ, 'YXZ');
      qt.setFromEuler(eu);
      scv.set(l.s, l.s * (0.85 + rng() * 0.4), l.s);
      m4.compose(l.p, qt, scv);
      leaves.setMatrixAt(i, m4);
      col.setHex(l.c); col.multiplyScalar(0.82 + rng() * 0.42);
      leaves.setColorAt(i, col);
    }
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    g.add(leaves);

    // solid heart of each cluster gives the canopy body and soft self-shadowing
    const coreMat = opts.coreMat;
    const coreGeo = new THREE.IcosahedronGeometry(1, 1);
    const corePos = coreGeo.attributes.position;
    for (let i = 0; i < corePos.count; i++) {
      const vx = corePos.getX(i), vy = corePos.getY(i), vz = corePos.getZ(i);
      const jitter = 0.86 + 0.26 * G.hash2(i * 7 + 1, i * 3 + 2, opts.seed || 3);
      corePos.setXYZ(i, vx * jitter, vy * jitter, vz * jitter);
    }
    coreGeo.computeVertexNormals();
    for (const cl of clusters) {
      if (!cl.core) continue;
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.copy(cl.c); core.position.y -= cl.ry * 0.12;
      core.scale.set(cl.rx * 0.58, cl.ry * 0.72, cl.rz * 0.58);
      core.rotation.y = rng() * 6.28;
      core.castShadow = true; core.receiveShadow = true;
      g.add(core);
    }
    g.position.set(opts.x, G.groundHeight(opts.x, opts.z), opts.z);
    g.rotation.y = opts.rot || 0;
    world.add(g);
    return g;
  }

  // ---------------- grass tufts ----------------
  function makeTuftGeometry(blades, hgt) {
    const pos = [], col = [];
    const rng = G.rng(4242);
    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + rng() * 0.7;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const lean = 0.22 + rng() * 0.45;
      const H = hgt * (0.65 + rng() * 0.55);
      const w = 0.009 + rng() * 0.008;
      const px = dx * (0.04 + rng() * 0.10), pz = dz * (0.04 + rng() * 0.10);
      const midX = px + dx * lean * H * 0.35, midZ = pz + dz * lean * H * 0.35, midY = H * 0.58;
      const tipX = px + dx * lean * H, tipZ = pz + dz * lean * H, tipY = H * 0.90 + (rng() - 0.5) * 0.06;
      const sx = -dz * w, sz = dx * w;
      // three quads that curl over: base -> mid -> tip
      const P = [
        [px - sx, 0, pz - sz], [px + sx, 0, pz + sz], [midX + sx * 0.72, midY, midZ + sz * 0.72], [midX - sx * 0.72, midY, midZ - sz * 0.72],
        [tipX, tipY, tipZ]
      ];
      const C0 = [0.25, 0.26, 0.12], C1 = [0.46, 0.43, 0.19], C2 = [0.80, 0.68, 0.36];
      function tri(a, b2, c2, ca, cb, cc) {
        pos.push(...a, ...b2, ...c2); col.push(...ca, ...cb, ...cc);
      }
      tri(P[0], P[1], P[2], C0, C0, C1); tri(P[0], P[2], P[3], C0, C1, C1);
      tri(P[3], P[2], P[4], C1, C1, C2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    g.computeVertexNormals();
    return g;
  }

  function addGrass(scene, count) {
    const geo = makeTuftGeometry(8, 0.31);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1.0, metalness: 0, color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = false; mesh.receiveShadow = true;
    const rng = G.rng(88121);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let placed = 0, guard = 0;
    const tints = [0xffffff, 0xe8d79f, 0xd9c283, 0xc9d19a, 0xf0e2b0, 0xbfc592, 0xe6c890];
    while (placed < count && guard++ < count * 12) {
      // dense in the open savanna, sparse over the trampled waterhole clearing and the animals' arena
      const rad = 2.2 + Math.pow(rng(), 1.35) * 44;
      const th = rng() * Math.PI * 2;
      const x = -2.0 + Math.cos(th) * rad, z = 0.5 + Math.sin(th) * rad * 0.85;
      const r = G.pondR(x, z);
      if (r < 1.28) continue;
      // trampled/bare patches (matching terrain colour noise roughly)
      const en = G.fbm(x * 0.05 + 12.0, z * 0.05 - 3.0, 3, 403);
      const bare = sstep(0.54, 0.70, en);
      if (rng() < bare * 0.82) continue;
      // clearing around the waterhole and the giraffes' loops: only occasional short tufts
      const inArena = x > -13.4 && x < -1.4 && z > -3.4 && z < 5.7;
      const inForeground = z > 6.0 && z < 13.8 && x > -5.5 && x < 8.5;
      const keepChance = inArena ? 0.38 : (inForeground ? 0.68 : 0.94);
      if (rng() > keepChance) continue;
      const y = G.groundHeight(x, z);
      p.set(x, y - 0.012, z);
      eu.set((rng() - 0.5) * 0.12, rng() * 6.283, (rng() - 0.5) * 0.12);
      q.setFromEuler(eu);
      let sc = 0.55 + Math.pow(rng(), 1.2) * 0.85;
      if (inArena || inForeground) sc *= 0.48;
      s.set(sc * (0.8 + rng() * 0.5), sc * (0.7 + rng() * 0.65), sc * (0.8 + rng() * 0.5));
      m4.compose(p, q, s);
      mesh.setMatrixAt(placed, m4);
      c.setHex(tints[Math.floor(rng() * tints.length)]);
      c.multiplyScalar(0.78 + rng() * 0.4);
      mesh.setColorAt(placed, c);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  function addReeds(scene, count) {
    const geo = makeTuftGeometry(9, 0.78);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95, color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.receiveShadow = true;
    const rng = G.rng(55331);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < count && guard++ < count * 20) {
      const th = rng() * Math.PI * 2;
      // keep the western/southern drinking bank open so the animals stay readable
      const deg = (th * 180 / Math.PI + 360) % 360;
      // th=0 -> +x east, th=PI -> -x west (around center); keep the whole south-western and western
      // water surface open to the camera so the drinking ripples are never hidden by reeds
      if (deg > 72 && deg < 238) continue;
      if (deg > 40 && deg <= 72 && rng() < 0.35) continue;
      const P = G.POND, wob = 1.0;
      const r = 1.0 + rng() * 0.15;
      const x = P.cx + Math.cos(th) * P.rx * r * wob;
      const z = P.cz + Math.sin(th) * P.rz * r * wob;
      if (G.pondR(x, z) < 0.985) continue;
      const y = Math.max(G.groundHeight(x, z), G.WATER_LEVEL - 0.10);
      p.set(x, y - 0.02, z);
      eu.set((rng() - 0.5) * 0.25, rng() * 6.283, (rng() - 0.5) * 0.25);
      q.setFromEuler(eu);
      const sc = 0.60 + rng() * 0.65;
      s.set(sc * (0.8 + rng() * 0.5), sc * (0.95 + rng() * 0.6), sc * (0.8 + rng() * 0.5));
      m4.compose(p, q, s);
      mesh.setMatrixAt(placed, m4);
      // sedge greens and straw
      c.setHex([0xa8a45f, 0xc0b06c, 0x7e8a4a, 0xd0bd7a, 0x91974f][Math.floor(rng() * 5)]);
      c.multiplyScalar(0.82 + rng() * 0.36);
      mesh.setColorAt(placed, c);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // ---------------- bushes, rocks, logs, termite mounds, far hills ----------------
  function addBushes(scene, leafMat, positions) {
    const geo = leafGeometry();
    const rng = G.rng(7341);
    const PER = 82;
    const total = positions.length * PER;
    const leaves = new THREE.InstancedMesh(geo, leafMat, total);
    leaves.castShadow = true; leaves.frustumCulled = false;
    const coreGeo = new THREE.IcosahedronGeometry(1, 2);
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x39451f, roughness: 0.96 });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let k = 0;
    for (const b of positions) {
      const gy = G.groundHeight(b[0], b[1]);
      const rr = b[2] || 0.8;
      for (let i = 0; i < PER; i++) {
        const u = rng() * 2 - 1, th = rng() * 6.283, sq = Math.sqrt(1 - u * u), rad = Math.pow(rng(), 0.38);
        p.set(b[0] + sq * Math.cos(th) * rr * 1.08 * rad, gy + 0.22 + rr * 0.35 + u * rr * 0.58 * rad, b[1] + sq * Math.sin(th) * rr * 1.08 * rad);
        eu.set((rng() - 0.5) * 0.9, rng() * 6.283, (rng() - 0.5) * 0.7, 'YXZ');
        q.setFromEuler(eu);
        const sc = 0.40 + rng() * 0.40;
        s.set(sc, sc, sc);
        m4.compose(p, q, s);
        leaves.setMatrixAt(k, m4);
        c.setHex(LEAF_PALETTE[1 + Math.floor(rng() * 6)]); c.multiplyScalar(0.8 + rng() * 0.35);
        leaves.setColorAt(k, c); k++;
      }
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(b[0], gy + 0.20 + rr * 0.26, b[1]);
      core.scale.set(rr * 0.62, rr * 0.50, rr * 0.62);
      core.rotation.y = rng() * 6.28; core.rotation.z = rng() * 0.3; core.castShadow = true; core.receiveShadow = true;
      scene.add(core);
    }
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    scene.add(leaves);
  }

  function addRocks(scene, gtex) {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const j = 0.86 + 0.22 * G.hash2(Math.round(x * 41 + 50), Math.round((y * 2.1 + z * 3.3) * 37 + 50), 77);
      pa.setXYZ(i, x * j, y * j * 0.80, z * j);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xa39584, roughness: 0.94, metalness: 0.0 });
    const rng = G.rng(3355);
    const items = [];
    // shoreline stones, leaving the western drinking shelf mostly clear
    for (let a = 0; a < 360; a += 11) {
      const deg = a + (rng() - 0.5) * 7;
      if (deg > 86 && deg < 238) continue;
      if (rng() < 0.30) continue;
      const th = deg * Math.PI / 180;
      const r = 1.06 + rng() * 0.18;
      const x = G.POND.cx + Math.cos(th) * G.POND.rx * r, z = G.POND.cz + Math.sin(th) * G.POND.rz * r;
      const sc = 0.10 + Math.pow(rng(), 2.2) * 0.50;
      items.push([x, z, sc, 0.7 + rng() * 0.6]);
    }
    // scattered rocks in the savanna, kept out of the action loops
    let guard = 0;
    while (items.length < 86 && guard++ < 600) {
      const x = -2 + (rng() - 0.5) * 62, z = 1 + (rng() - 0.5) * 52;
      if (x > -14.2 && x < -2.5 && z > -3.5 && z < 5.8) continue;
      if (G.pondR(x, z) < 1.3) continue;
      const sc = 0.14 + Math.pow(rng(), 2.0) * 0.85;
      items.push([x, z, sc, 0.6 + rng() * 0.8]);
    }
    // two hero boulders on the east bank
    items.push([4.9, -3.2, 0.52, 0.8], [-5.9, -4.6, 0.66, 1.05], [-6.6, -4.9, 0.34, 0.95], [8.6, 1.8, 0.42, 0.8]);
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const gy = G.groundHeight(it[0], it[1]);
      p.set(it[0], gy + it[2] * 0.22, it[1]);
      eu.set(rng() * 3, rng() * 6.28, rng() * 3);
      q.setFromEuler(eu);
      s.set(it[2] * (0.8 + rng() * 0.5), it[2] * it[3] * 0.72, it[2] * (0.75 + rng() * 0.5));
      m4.compose(p, q, s);
      mesh.setMatrixAt(i, m4);
      c.setHex([0xa39786, 0x8f8476, 0xb0a08c, 0x887c6e, 0x9d8972][Math.floor(rng() * 5)]);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  function addFarHills(scene) {
    // rolling, hazy hills built as wide, low half-domes with soft noise so the horizon never looks pyramidal
    const matA = new THREE.MeshStandardMaterial({ color: 0x7f8778, roughness: 1.0, metalness: 0 });
    const matB = new THREE.MeshStandardMaterial({ color: 0x938a77, roughness: 1.0, metalness: 0 });
    const defs = [
      [-55, -150, 82, 15, 0.3, 0], [48, -158, 74, 12, 1.2, 1], [128, -100, 76, 16, 2.2, 0], [160, 16, 68, 12, 0.8, 1],
      [100, 124, 86, 15, 2.9, 0], [-12, 164, 72, 10, 0.1, 1], [-134, 102, 78, 16, 1.6, 0], [-162, -32, 84, 17, 2.4, 1],
      [-98, -112, 60, 10, 0.7, 1], [86, -132, 58, 9, 3.2, 0]
    ];
    for (const d of defs) {
      const g = new THREE.SphereGeometry(1, 30, 11, 0, Math.PI * 2, 0, Math.PI / 2);
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const ang = Math.atan2(z, x);
        const k = 1 + 0.10 * Math.sin(ang * 3 + d[4]) + 0.06 * Math.sin(ang * 6 + d[4] * 2.3) + 0.10 * Math.sin(y * 4.2 + d[4]);
        pa.setXYZ(i, x * k, Math.max(0, y + 0.035 * Math.sin(x * 7 + d[4]) + 0.02 * Math.sin(z * 9)), z * k);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, d[5] ? matB : matA);
      m.position.set(d[0], -2.8, d[1]);
      m.scale.set(d[2], d[3], d[2] * 0.62);
      m.rotation.y = d[4];
      scene.add(m);
    }
  }

  function addTermiteMounds(scene) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d6a4a, roughness: 1.0 });
    const defs = [[13.5, -7.5, 1.5, 2.1, 0.5], [-18.0, -3.0, 1.1, 1.6, 0.2], [22, 9, 1.3, 2.4, 0.7]];
    for (const d of defs) {
      const g = new THREE.ConeGeometry(d[2] * 0.6, d[3], 9, 3, false);
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        const k = 1 + 0.2 * Math.sin(y * 2.2 + Math.atan2(z, x) * 3 + d[4]);
        pa.setXYZ(i, x * k, y, z * k);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.position.set(d[0], G.groundHeight(d[0], d[1]) + d[3] * 0.5 - 0.15, d[1]);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    }
  }

  function addFallenLog(scene, barkMat) {
    const g = new THREE.Group();
    const pts = [
      new THREE.Vector3(4.4, 0.24, 3.9), new THREE.Vector3(5.3, 0.27, 3.6), new THREE.Vector3(6.2, 0.22, 3.75), new THREE.Vector3(7.1, 0.25, 3.4)
    ];
    addBranch(g, pts, 0.20, 0.14, barkMat, 9);
    const pts2 = [new THREE.Vector3(5.5, 0.30, 3.6), new THREE.Vector3(6.0, 0.62, 3.15), new THREE.Vector3(6.35, 0.78, 2.85)];
    addBranch(g, pts2, 0.09, 0.03, barkMat, 6);
    const pts3 = [new THREE.Vector3(5.1, 0.27, 3.65), new THREE.Vector3(5.3, 0.55, 4.1), new THREE.Vector3(5.35, 0.66, 4.45)];
    addBranch(g, pts3, 0.075, 0.025, barkMat, 6);
    scene.add(g);
  }

  // ---------------- main world builder ----------------
  G.buildWorld = function (scene, renderer) {
    scene.fog = new THREE.FogExp2(G.FOG_COLOR.getHex(), 0.0062);
    const sky = buildSky();
    scene.add(sky);

    // lights
    const hemi = new THREE.HemisphereLight(0xaacbf0, 0x7d6246, 1.02);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffcb93, 4.45);
    sun.position.copy(G.SUN_DIR).multiplyScalar(34).add(new THREE.Vector3(-2, 0, 0.5));
    sun.target.position.set(-2, 0.5, 0.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -18; sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18; sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 2; sun.shadow.camera.far = 75;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.035;
    scene.add(sun); scene.add(sun.target);
    const fill = new THREE.DirectionalLight(0xb2cdf0, 0.55);
    fill.position.set(9, 8, 14);
    scene.add(fill);
    const warmBounce = new THREE.DirectionalLight(0xffb070, 0.20);
    warmBounce.position.set(-10, 3, -12);
    scene.add(warmBounce);

    // textures & ground
    const gtex = G.makeGroundTextures();
    const terrain = buildTerrain(gtex);
    scene.add(terrain);
    const water = buildWater();
    scene.add(water);

    // foliage / bark materials
    const bark = G.makeBarkTextures();
    bark.map.repeat.set(1.5, 2.5); bark.bump.repeat.set(1.5, 2.5);
    const barkMat = new THREE.MeshStandardMaterial({ map: bark.map, bumpMap: bark.bump, bumpScale: 0.5, color: 0xd8d0c2, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0x3e4a24, roughness: 0.96, flatShading: true });

    const trees = [
      { x: -14.2, z: -9.6, scale: 1.06, seed: 11, leafCount: 95, rot: 0.4 },
      { x: 11.4, z: -10.4, scale: 0.98, seed: 23, leafCount: 92, rot: 1.7 },
      { x: -21.5, z: 4.8, scale: 1.12, seed: 37, leafCount: 74, rot: 2.2 },
      { x: 18.6, z: 4.4, scale: 1.00, seed: 41, leafCount: 76, rot: 0.9 },
      { x: -7.0, z: -22.5, scale: 1.15, seed: 53, leafCount: 52, rot: 3.0 },
      { x: 27.0, z: -16.0, scale: 1.20, seed: 67, leafCount: 48, rot: 1.1 },
      { x: -30.0, z: -15.0, scale: 1.15, seed: 71, leafCount: 38, rot: 2.8 },
      { x: 5.0, z: -34.0, scale: 1.28, seed: 83, leafCount: 36, rot: 0.2 },
      { x: 32.0, z: 17.0, scale: 1.15, seed: 97, leafCount: 36, rot: 1.9 },
      { x: -25.0, z: 22.0, scale: 1.05, seed: 101, leafCount: 34, rot: 0.6 }
    ];
    for (const t of trees) makeAcacia(scene, Object.assign({ barkMat: barkMat, leafMat: leafMat, coreMat: coreMat, detail: t.detail === undefined ? 1 : t.detail }, t));

    // shrubs around the shoreline and in the mid-ground
    addBushes(scene, leafMat, [
      [5.9, -1.6, 0.85], [6.4, -0.6, 0.6], [2.4, -4.9, 0.8], [-2.2, -5.0, 0.7], [-8.6, -6.1, 0.95], [-10.9, -4.8, 0.6],
      [8.6, 5.6, 0.75], [10.4, -4.2, 0.9], [-14.6, 7.6, 0.8], [4.0, 8.2, 0.65], [-5.0, 7.8, 0.7], [14.6, 0.8, 0.95],
      [1.2, 10.4, 0.85], [-11.8, -11.2, 0.8]
    ]);

    addGrass(scene, 8600);
    addReeds(scene, 130);
    addRocks(scene, gtex);
    addFallenLog(scene, barkMat);
    addFarHills(scene);

    return {
      sky: sky, sun: sun, hemi: hemi, fill: fill, water: water, terrain: terrain, barkMat: barkMat, leafMat: leafMat, coreMat: coreMat,
      setTime: function (t, camPos) {
        sky.material.uniforms.uTime.value = t;
        water.material.uniforms.uTime.value = t;
      }
    };
  };
})();
