// Environment: uneven ground with a waterhole, sky, sun, water with ripples, vegetation.
// Everything is generated in code from a single analytic height function that the
// animation also uses for foot placement.
(function () {
  'use strict';
  const G = window.G;
  const { clamp, lerp, smooth, noise2, noise3, rng } = G;

  // ------------------------------------------------------------------ terrain
  G.terrainHeight = function (x, z) {
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const R = 6.0 + 0.45 * Math.sin(3 * a + 0.7) + 0.25 * Math.sin(5 * a + 2.1) + 0.12 * Math.sin(9 * a + 4.0);
    const d = r - R; // signed distance to the shoreline (approx.)
    let h = d >= 0 ? 0.26 * (1 - Math.exp(-d / 1.3)) : -0.9 * (1 - Math.exp(d / 3.0));
    const k = smooth(0.2, 7.0, d);
    h += k * (0.2 * Math.sin(x * 0.17 + 1.3) * Math.cos(z * 0.13 - 0.4) + 0.1 * Math.sin(x * 0.41 + z * 0.33 + 2.1) + 0.045 * Math.sin(x * 0.9 - z * 0.7 + 0.5) + 0.12 * Math.sin(x * 0.55 + 0.7) * Math.sin(z * 0.48 + 2.3));
    const k2 = smooth(-0.3, 0.8, d);
    h += k2 * (0.17 * (noise2(x * 0.36 + 11.3, z * 0.36 + 5.7) - 0.5) + 0.035 * (noise2(x * 0.8 + 3.1, z * 0.8 - 8.2) - 0.5));
    const far = smooth(70, 260, r);
    if (far > 0) h += far * (52 * noise2(x * 0.0055 + 3.3, z * 0.0055 + 9.1) * noise2(x * 0.013 + 1.7, z * 0.013 + 4.2) + 5 * noise2(x * 0.02, z * 0.02));
    return h;
  };
  G.terrainNormal = function (x, z, out) {
    const e = 0.06;
    const hx = G.terrainHeight(x + e, z) - G.terrainHeight(x - e, z);
    const hz = G.terrainHeight(x, z + e) - G.terrainHeight(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  };

  G.SUN_DIR = new THREE.Vector3(-0.48, 0.6, 0.64).normalize();
  G.SUN_COL = new THREE.Color().setRGB(1.0, 0.9, 0.74);
  G.HORIZON = new THREE.Color().setRGB(0.8, 0.76, 0.66);

  const NOISE_GLSL = /* glsl */ `
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  `;
  const SKY_GLSL = /* glsl */ `
    uniform vec3 uSunDir; uniform vec3 uSunCol;
    vec3 skyBase(vec3 d) {
      float y = max(d.y, 0.0);
      vec3 zen = vec3(0.13, 0.31, 0.66);
      vec3 mid = vec3(0.36, 0.55, 0.84);
      vec3 hor = vec3(0.80, 0.76, 0.66);
      vec3 c = mix(hor, mid, smoothstep(0.0, 0.24, y));
      c = mix(c, zen, smoothstep(0.16, 0.9, y));
      float sd = max(dot(d, uSunDir), 0.0);
      c += uSunCol * (0.16 * pow(sd, 6.0) + 0.45 * pow(sd, 90.0));
      return c;
    }
  `;

  // ------------------------------------------------------------------ helpers
  function mergeGeoms(list) {
    let nv = 0, ni = 0;
    for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const g of list) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, vo * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.color) col.set(g.attributes.color.array, vo * 3);
      if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + vo; }
      else { for (let i = 0; i < n; i++) idx[io++] = vo + i; }
      vo += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }
  function paint(geom, fn) {
    const p = geom.attributes.position, n = p.count;
    const c = new Float32Array(n * 3), v = new THREE.Vector3(), o = new THREE.Color();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i); fn(v, o, i); c[i * 3] = o.r; c[i * 3 + 1] = o.g; c[i * 3 + 2] = o.b; }
    geom.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geom;
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  function limbBetween(p0, p1, r0, r1, seg) {
    const len = p0.distanceTo(p1);
    const g = new THREE.CylinderGeometry(r1, r0, len, seg || 6, 1, true);
    g.translate(0, len / 2, 0);
    _a.subVectors(p1, p0).normalize();
    _q.setFromUnitVectors(_up, _a);
    g.applyQuaternion(_q);
    g.translate(p0.x, p0.y, p0.z);
    return g;
  }

  // ------------------------------------------------------------------ ground
  function buildGround() {
    const radii = [0];
    let r = 0;
    while (r < 1400) {
      r += r < 16 ? 0.15 : r < 40 ? 0.4 : r < 130 ? 2.2 : Math.max(4, r * 0.09);
      radii.push(r);
    }
    const ns = 256, nr = radii.length;
    const pos = new Float32Array(nr * ns * 3), nor = new Float32Array(nr * ns * 3);
    const n = new THREE.Vector3();
    let k = 0;
    for (let i = 0; i < nr; i++) {
      for (let j = 0; j < ns; j++) {
        const a = (j / ns) * Math.PI * 2;
        const x = Math.cos(a) * radii[i], z = Math.sin(a) * radii[i];
        pos[k] = x; pos[k + 1] = G.terrainHeight(x, z); pos[k + 2] = z;
        G.terrainNormal(x, z, n);
        nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
        k += 3;
      }
    }
    const idx = new Uint32Array((nr - 1) * ns * 6);
    let q = 0;
    for (let i = 0; i < nr - 1; i++) {
      for (let j = 0; j < ns; j++) {
        const a = i * ns + j, b = i * ns + ((j + 1) % ns), c = (i + 1) * ns + j, d = (i + 1) * ns + ((j + 1) % ns);
        idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\n' + NOISE_GLSL)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          {
            vec3 wp = vWPos; float h = wp.y;
            float n1 = fbm(wp.xz * 0.33 + 4.0);
            float n2 = fbm(wp.xz * 2.1 + 17.0);
            float n3 = vn(wp.xz * 17.0);
            float n4 = vn(wp.xz * 61.0);
            vec3 soil = mix(vec3(0.20, 0.118, 0.062), vec3(0.34, 0.215, 0.115), n2);
            vec3 dry = mix(vec3(0.27, 0.205, 0.085), vec3(0.43, 0.35, 0.15), n1);
            float bare = 1.0 - smoothstep(6.0, 17.0, length(wp.xz));      // trampled earth around the water
            float gm = smoothstep(0.38 - bare * 0.5, 0.62 - bare * 0.45, n1 + 0.25 * n2) * smoothstep(0.04, 0.3, h);
            vec3 col = mix(soil, dry, gm * 0.85);
            col *= 0.82 + 0.26 * n3 + 0.12 * n4;
            float wet = 1.0 - smoothstep(-0.03, 0.1, h + (n2 - 0.5) * 0.05);
            col = mix(col, col * vec3(0.40, 0.38, 0.34), wet);
            float uw = 1.0 - smoothstep(-0.45, -0.02, h);
            col = mix(col, vec3(0.13, 0.115, 0.07), uw * 0.85);
            diffuseColor.rgb = col;
            gWet = wet;
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, gWet * 0.8);')
        .replace('void main() {', 'float gWet = 0.0;\nvoid main() {');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  // ------------------------------------------------------------------ sky
  function buildSky() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uSunDir: { value: G.SUN_DIR }, uSunCol: { value: new THREE.Vector3(G.SUN_COL.r, G.SUN_COL.g, G.SUN_COL.b) } },
      vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${NOISE_GLSL}
        ${SKY_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyBase(d);
          if (d.y > 0.0) {
            vec2 uv = d.xz / (d.y + 0.14) * 0.8;
            float n = fbm(uv * 1.25 + vec2(3.0, 1.0));
            float n2 = fbm(uv * 3.3 + 11.0);
            float cl = smoothstep(0.5, 0.74, n + 0.22 * n2) * smoothstep(0.015, 0.2, d.y);
            float lit = clamp(0.55 + 0.6 * (fbm(uv * 2.0 + uSunDir.xz * 0.5) - 0.4), 0.0, 1.0);
            vec3 cc = mix(vec3(0.62, 0.63, 0.67), vec3(1.0, 0.96, 0.9), lit);
            c = mix(c, cc, cl * 0.88);
          }
          float sd = dot(d, uSunDir);
          c += uSunCol * smoothstep(0.99935, 0.9998, sd) * 14.0;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), mat);
    mesh.renderOrder = -10;
    mesh.frustumCulled = false;
    return mesh;
  }

  // ------------------------------------------------------------------ water
  const MAX_RIP = 32;
  function buildWater() {
    const radii = [0];
    let r = 0;
    while (r < 9.5) { r += r < 7.5 ? 0.18 : 0.5; radii.push(r); }
    const ns = 144, nr = radii.length;
    const pos = new Float32Array(nr * ns * 3), dep = new Float32Array(nr * ns);
    let k = 0, kd = 0;
    for (let i = 0; i < nr; i++) {
      for (let j = 0; j < ns; j++) {
        const a = (j / ns) * Math.PI * 2;
        const x = Math.cos(a) * radii[i], z = Math.sin(a) * radii[i];
        pos[k++] = x; pos[k++] = 0; pos[k++] = z;
        dep[kd++] = -G.terrainHeight(x, z);
      }
    }
    const idx = new Uint32Array((nr - 1) * ns * 6);
    let q = 0;
    for (let i = 0; i < nr - 1; i++) {
      for (let j = 0; j < ns; j++) {
        const a = i * ns + j, b = i * ns + ((j + 1) % ns), c = (i + 1) * ns + j, d = (i + 1) * ns + ((j + 1) % ns);
        idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const rip = [];
    for (let i = 0; i < MAX_RIP; i++) rip.push(new THREE.Vector4(0, 0, -100, 0));
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uRip: { value: rip },
        uRipCount: { value: 0 },
        uSunDir: { value: G.SUN_DIR.clone() },
        uSunCol: { value: new THREE.Vector3(G.SUN_COL.r, G.SUN_COL.g, G.SUN_COL.b) },
      },
    ]);
    uniforms.uRip.value = rip;
    const mat = new THREE.ShaderMaterial({
      uniforms, fog: true, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aDepth; varying float vDepth; varying vec3 vW;
        #include <fog_pars_vertex>
        void main() {
          vDepth = aDepth; vW = position;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #define MAX_RIP ${MAX_RIP}
        uniform float uTime; uniform vec4 uRip[MAX_RIP]; uniform int uRipCount;
        varying float vDepth; varying vec3 vW;
        #include <common>
        #include <fog_pars_fragment>
        ${NOISE_GLSL}
        ${SKY_GLSL}
        void main() {
          if (vDepth < -0.03) discard;
          vec2 p = vW.xz;
          float t = uTime;
          // gentle wind wavelets
          vec2 g = vec2(0.0);
          // all time terms complete whole cycles in the 20 s loop (w = 2*pi*k/20)
          float w1 = t * 0.9425, w2 = t * 1.2566, w3 = t * 1.5708, w4 = t * 0.31416;
          g += 0.011 * vec2(cos(p.x * 2.3 + p.y * 1.1 + w1), cos(p.y * 2.9 - p.x * 0.7 + w2));
          g += 0.008 * vec2(cos(p.x * 5.1 - p.y * 3.3 - w3), cos(p.y * 4.7 + p.x * 2.9 + w2));
          vec2 drift = 0.35 * vec2(sin(w4), cos(w4));
          float nn = vn(p * 3.0 + drift);
          vec2 ng = vec2(vn(p * 3.0 + vec2(0.35, 0.0) + drift), vn(p * 3.0 + vec2(0.0, 0.35) + drift)) - nn;
          g += ng * 0.045;
          float crest = 0.0;
          for (int i = 0; i < MAX_RIP; i++) {
            if (i >= uRipCount) break;
            vec4 rp = uRip[i];
            float age = mod(uTime - rp.z + 20.0, 20.0);
            if (age > 5.5) continue;
            vec2 dv = p - rp.xy;
            float r = length(dv) + 1e-4;
            float front = 0.58 * age + 0.03;
            float w = 0.13 + 0.085 * age;
            float x = r - front;
            float env = exp(-x * x / (w * w));
            float fade = smoothstep(0.0, 0.06, age) * (1.0 - smoothstep(3.4, 5.5, age)) / (1.0 + 1.5 * age);
            float k = 6.2832 / 0.21;
            float amp = rp.w * fade * env;
            float ph = k * x;
            float cph = cos(ph), sph = sin(ph);
            float dh = amp * (-k * sph - 2.0 * x / (w * w) * cph);
            g += dh * dv / r * 0.11;
            crest += amp * cph;
          }
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 v = normalize(cameraPosition - vW);
          float ndv = max(dot(n, v), 0.0);
          float fres = 0.025 + 0.975 * pow(1.0 - ndv, 5.0);
          vec3 rd = reflect(-v, n);
          rd.y = abs(rd.y);
          vec3 refl = skyBase(rd);
          vec3 hv = normalize(v + uSunDir);
          float spec = pow(max(dot(n, hv), 0.0), 900.0) * 5.0 + pow(max(dot(n, hv), 0.0), 60.0) * 0.06;
          float df = smoothstep(0.0, 0.55, vDepth);
          vec3 body = mix(vec3(0.21, 0.165, 0.095), vec3(0.075, 0.095, 0.07), df) * (0.55 + 0.75 * uSunDir.y);
          float alpha = mix(0.30, 0.97, smoothstep(0.0, 0.34, vDepth));
          alpha = max(alpha, fres);
          vec3 col = mix(body, refl, fres) + uSunCol * spec;
          col += vec3(0.95, 0.9, 0.8) * max(crest, 0.0) * 0.22;
          alpha = clamp(alpha + abs(crest) * 0.25, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    return { mesh, uniforms };
  }

  // ------------------------------------------------------------------ vegetation
  function buildAcacia(rand, H) {
    const parts = [];
    const bark = new THREE.Color().setRGB(0.16, 0.115, 0.08);
    const barkFn = (v, o) => o.copy(bark).multiplyScalar(0.8 + 0.4 * noise3(v.x * 6, v.y * 3, v.z * 6));
    const base = new THREE.Vector3(0, -0.4, 0);
    const top = new THREE.Vector3((rand() - 0.5) * 0.9, H * 0.44, (rand() - 0.5) * 0.9);
    const mid = new THREE.Vector3(top.x * 0.3 + (rand() - 0.5) * 0.5, H * 0.2, top.z * 0.3 + (rand() - 0.5) * 0.5);
    parts.push(paint(limbBetween(base, mid, 0.2 * H / 7 + 0.12, 0.16 * H / 7 + 0.09, 7), barkFn));
    parts.push(paint(limbBetween(mid, top, 0.16 * H / 7 + 0.09, 0.12 * H / 7 + 0.07, 7), barkFn));
    const n = 4 + Math.floor(rand() * 3);
    const blobs = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.9;
      const spread = H * (0.26 + rand() * 0.15);
      const end = new THREE.Vector3(top.x + Math.cos(a) * spread, H * (0.84 + rand() * 0.1), top.z + Math.sin(a) * spread);
      const el = new THREE.Vector3(top.x + Math.cos(a) * spread * 0.42, H * (0.62 + rand() * 0.08), top.z + Math.sin(a) * spread * 0.42);
      parts.push(paint(limbBetween(top, el, 0.1 * H / 7 + 0.05, 0.065 * H / 7 + 0.03, 5), barkFn));
      parts.push(paint(limbBetween(el, end, 0.065 * H / 7 + 0.03, 0.02, 5), barkFn));
      blobs.push(end);
      // a twig fork
      const a2 = a + (rand() - 0.5) * 1.4;
      const e2 = new THREE.Vector3(el.x + Math.cos(a2) * spread * 0.55, H * (0.8 + rand() * 0.08), el.z + Math.sin(a2) * spread * 0.55);
      parts.push(paint(limbBetween(el, e2, 0.05, 0.015, 4), barkFn));
      blobs.push(e2);
    }
    blobs.push(new THREE.Vector3(top.x, H * 0.93, top.z));
    const g1 = new THREE.Color().setRGB(0.105, 0.15, 0.04), g2 = new THREE.Color().setRGB(0.27, 0.33, 0.09);
    for (const c of blobs) {
      const R = H * (0.17 + rand() * 0.09), hh = H * (0.035 + rand() * 0.02);
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        _a.fromBufferAttribute(p, i);
        const d = 1 + 0.42 * (noise3(_a.x * 2.2 + c.x, _a.y * 2.2, _a.z * 2.2 + c.z) - 0.5);
        _a.multiplyScalar(d);
        if (_a.y < 0) _a.y *= 0.55;
        p.setXYZ(i, _a.x * R + c.x, _a.y * hh + c.y, _a.z * R + c.z);
      }
      g.computeVertexNormals();
      paint(g, (v, o) => {
        const t = clamp(0.5 + 0.5 * (v.y - c.y) / hh, 0, 1);
        o.copy(g1).lerp(g2, clamp(t * 0.75 + 0.5 * noise3(v.x * 1.7, v.y * 3, v.z * 1.7), 0, 1));
      });
      parts.push(g);
    }
    return mergeGeoms(parts);
  }

  function buildRock(rand, sx, sy, sz) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const ox = rand() * 50, oy = rand() * 50;
    for (let i = 0; i < p.count; i++) {
      _a.fromBufferAttribute(p, i);
      const d = 0.72 + 0.5 * noise3(_a.x * 1.6 + ox, _a.y * 1.6 + oy, _a.z * 1.6) + 0.12 * noise3(_a.x * 5 + oy, _a.y * 5, _a.z * 5 + ox);
      _a.multiplyScalar(d);
      if (_a.y < -0.25) _a.y = -0.25 + (_a.y + 0.25) * 0.25;
      p.setXYZ(i, _a.x * sx, _a.y * sy, _a.z * sz);
    }
    g.computeVertexNormals();
    return g;
  }

  function buildTuft(rand) {
    const pos = [], col = [], nor = [], idx = [];
    const blades = 16;
    const c0 = new THREE.Color().setRGB(0.3, 0.24, 0.1), c1 = new THREE.Color().setRGB(0.8, 0.7, 0.38);
    for (let b = 0; b < blades; b++) {
      const a = rand() * Math.PI * 2, lean = 0.05 + rand() * 0.3, h = 0.5 + rand() * 0.5, w = 0.007 + rand() * 0.008;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, r0 = rand() * 0.07;
      const bx = dx * r0, bz = dz * r0;
      const lv = [[0, 0, 1], [0.55, 0.25, 0.75], [1, 1, 0]]; // height, lean and width fractions
      const o = pos.length / 3;
      for (const q of lv) {
        const cx = bx + dx * lean * q[1], cz = bz + dz * lean * q[1], cy = h * q[0];
        const cr = lerp(c0.r, c1.r, q[0]), cg = lerp(c0.g, c1.g, q[0]), cb = lerp(c0.b, c1.b, q[0]);
        if (q[2] > 0) {
          pos.push(cx - px * w * q[2], cy, cz - pz * w * q[2], cx + px * w * q[2], cy, cz + pz * w * q[2]);
          nor.push(0, 1, 0, 0, 1, 0); col.push(cr, cg, cb, cr, cg, cb);
        } else { pos.push(cx, cy, cz); nor.push(0, 1, 0); col.push(cr, cg, cb); }
      }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  }

  // ------------------------------------------------------------------ assemble
  G.buildEnvironment = function (scene) {
    const env = {};
    const ground = buildGround();
    scene.add(ground);
    const sky = buildSky();
    scene.add(sky);

    scene.fog = new THREE.FogExp2(G.HORIZON.getHex(), 0.0042);
    scene.fog.color.copy(G.HORIZON);

    const hemi = new THREE.HemisphereLight(new THREE.Color().setRGB(0.55, 0.7, 1.0), new THREE.Color().setRGB(0.5, 0.4, 0.26), 1.15);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(G.SUN_COL, 3.3);
    sun.position.copy(G.SUN_DIR).multiplyScalar(70).add(new THREE.Vector3(-6.5, 0, -1.2));
    sun.target.position.set(-6.5, 0, -1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 10; sc.far = 140;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    scene.add(sun, sun.target);
    env.sun = sun;

    const water = buildWater();
    scene.add(water.mesh);

    // ripples: {x, z, t0, amp}
    const ripples = [];
    env.addRipple = function (x, z, t0, amp) { ripples.push({ x, z, t0: G.mod(t0, G.LOOP), amp }); };
    env.ripples = ripples;

    // ---- trees
    const rand = rng(20240607);
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const treeSpots = [
      [-24, -15, 7.5], [-31, 9, 8.2], [-13, -27, 6.8], [11, -30, 7.6], [27, -13, 8.4], [31, 15, 7.2], [9, 31, 7.8],
      [-21, 27, 7.0], [-47, -31, 8.6], [50, -42, 9], [-62, 22, 8.2], [70, 30, 8.8], [-5, -58, 8], [-80, -40, 9], [38, 62, 8.4],
    ];
    const treeGeos = [];
    for (let i = 0; i < 4; i++) treeGeos.push(buildAcacia(rand, 7 + rand() * 2));
    const treeGroup = new THREE.Group();
    treeSpots.forEach((s, i) => {
      const m = new THREE.Mesh(treeGeos[i % treeGeos.length], treeMat);
      m.position.set(s[0], G.terrainHeight(s[0], s[1]), s[1]);
      m.rotation.y = rand() * Math.PI * 2;
      m.scale.setScalar(s[2] / 8);
      m.castShadow = true; m.receiveShadow = true;
      treeGroup.add(m);
    });
    // distant scatter (instanced)
    const farGeo = treeGeos[0];
    const farCount = 170;
    const far = new THREE.InstancedMesh(farGeo, treeMat, farCount);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), sc3 = new THREE.Vector3(), ps = new THREE.Vector3(), eul = new THREE.Euler();
    let placed = 0;
    for (let tries = 0; tries < 4000 && placed < farCount; tries++) {
      const a = rand() * Math.PI * 2, rr = 45 + Math.pow(rand(), 0.7) * 260;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (noise2(x * 0.012 + 5, z * 0.012 + 2) < 0.42) continue;
      ps.set(x, G.terrainHeight(x, z) - 0.2, z);
      eul.set(0, rand() * 6.28, 0); qt.setFromEuler(eul);
      const s = 0.75 + rand() * 0.6; sc3.set(s, s * (0.85 + rand() * 0.3), s);
      m4.compose(ps, qt, sc3);
      far.setMatrixAt(placed++, m4);
    }
    far.count = placed;
    far.instanceMatrix.needsUpdate = true;
    far.frustumCulled = false;
    treeGroup.add(far);
    scene.add(treeGroup);

    // ---- rocks
    const rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.33, 0.29, 0.24), roughness: 0.95, metalness: 0 });
    const rockGeos = [];
    for (let i = 0; i < 5; i++) rockGeos.push(buildRock(rand, 1, 0.55 + rand() * 0.3, 0.75 + rand() * 0.4));
    function addRock(x, z, s, sink, ry) {
      const m = new THREE.Mesh(rockGeos[Math.floor(rand() * rockGeos.length)], rockMat);
      m.position.set(x, G.terrainHeight(x, z) - (sink || 0) * s, z);
      m.rotation.y = ry === undefined ? rand() * 6.28 : ry;
      m.scale.set(s, s * (0.7 + rand() * 0.5), s);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      return m;
    }
    env.addRock = addRock;
    const rockSpots = [[-15.5, 4.2, 0.5], [-17.2, -6.8, 0.8], [-3.5, 9.6, 0.42], [3.8, -9.4, 0.7], [9.2, 5.5, 0.55], [-11.2, 8.4, 0.3], [-9.8, -9.2, 0.36], [13.5, -3.2, 0.9], [-19.5, -1.5, 0.33]];
    for (const s of rockSpots) if (!G.pathClear || G.pathClear(s[0], s[1]) > s[2] + 1.0) addRock(s[0], s[1], s[2], 0.12);

    // ---- grass
    const tuft = buildTuft(rand);
    const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const grassU = { uTime: { value: 0 } };
    grassMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = grassU.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ip = instanceMatrix[3].xyz;
            float sway = sin(uTime * 1.5708 + ip.x * 0.9 + ip.z * 0.6) * 0.5 + sin(uTime * 2.8274 + ip.x * 0.4 - ip.z * 1.3) * 0.25;
            transformed.x += sway * 0.09 * transformed.y * transformed.y;
            transformed.z += sway * 0.05 * transformed.y * transformed.y;
          #endif`);
    };
    const maxTufts = 10000;
    const grass = new THREE.InstancedMesh(tuft, grassMat, maxTufts);
    const col = new THREE.Color();
    let gi = 0;
    for (let tries = 0; tries < 60000 && gi < maxTufts; tries++) {
      const a = rand() * Math.PI * 2, rr = 5.6 + Math.pow(rand(), 0.75) * 62;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const h = G.terrainHeight(x, z);
      if (h < 0.07) continue;
      const cl = noise2(x * 0.22 + 31, z * 0.22 + 7) + 0.35 * noise2(x * 0.9, z * 0.9);
      const near = smooth(8.5, 17, rr); // sparse around the waterhole
      const clear = G.pathClear ? smooth(0.5, 2.2, G.pathClear(x, z)) : 1;
      const dens = (0.16 + 0.84 * near) * clear * smooth(0.62, 0.95, cl + near * 0.25);
      if (rand() > dens) continue;
      const tall = lerp(0.1, 0.42, near) * (0.6 + 0.8 * rand()) * (0.55 + 0.45 * clear);
      ps.set(x, h - 0.01, z);
      eul.set(0, rand() * 6.28, 0); qt.setFromEuler(eul);
      const sw = 0.9 + rand() * 1.1; sc3.set(sw * (0.7 + tall), tall, sw * (0.7 + tall));
      m4.compose(ps, qt, sc3);
      grass.setMatrixAt(gi, m4);
      const v = 0.75 + rand() * 0.5;
      col.setRGB(v * (0.95 + rand() * 0.15), v, v * (0.8 + rand() * 0.25));
      grass.setColorAt(gi, col);
      gi++;
    }
    grass.count = gi;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.receiveShadow = true;
    grass.frustumCulled = false;
    scene.add(grass);

    env.update = function (t, camera) {
      sky.position.copy(camera.position);
      grassU.uTime.value = t;
      water.uniforms.uTime.value = t;
      let n = 0;
      const arr = water.uniforms.uRip.value;
      for (let i = 0; i < ripples.length && n < MAX_RIP; i++) {
        const rp = ripples[i];
        const age = G.mod(t - rp.t0, G.LOOP);
        if (age < 5.5) arr[n++].set(rp.x, rp.z, rp.t0, rp.amp);
      }
      water.uniforms.uRipCount.value = n;
    };
    env.water = water;
    return env;
  };
})();
