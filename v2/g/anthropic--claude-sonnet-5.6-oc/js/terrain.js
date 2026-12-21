'use strict';
(function () {
  const { clamp, lerp, smooth, fbm2, noise2 } = G;

  // Signed distance-like radius of the waterhole: < 1 is inside the shore line
  G.poolRadius = function (x, z) {
    const r = Math.hypot(x / 1.08, z);
    const a = Math.atan2(z, x);
    const wobble = 1 + 0.07 * Math.sin(a * 3 + 1.2) + 0.05 * Math.sin(a * 5 - 0.4) + 0.025 * Math.sin(a * 11);
    return r / (3.0 * wobble);
  };

  function rawHeight(x, z) {
    const p = G.poolRadius(x, z);
    const d = Math.hypot(x, z);
    const uneven = 0.30 * fbm2(x * 0.32, z * 0.32, 3) + 0.035 * noise2(x * 1.5, z * 1.5);
    let h;
    if (p < 1) {
      h = -0.42 * (1 - p * p) + 0.018 * noise2(x * 2.1, z * 2.1) * (1 - p);
    } else {
      const out = smooth(1, 1.9, p);
      h = 0.09 * (p - 1) * (1 - out) + out * (0.09 + uneven) + (p - 1) * 0.02 * (1 - out);
      h += smooth(1.05, 1.5, p) * (1 - out) * uneven * 0.6;
    }
    // only the waterhole itself lies below the water level
    const dry = 0.025 * smooth(1, 1.12, p);
    if (p > 1 && h < dry + 0.05) h = dry + 0.05 * Math.exp((h - dry - 0.05) / 0.05);
    h += smooth(16, 70, d) * (2.4 * fbm2(x * 0.035, z * 0.035, 3) + 0.9);
    return h;
  }

  function axis(center) {
    const half = [0];
    let x = 0, step = 0.14;
    while (x < 260) {
      if (x > 17) step *= 1.09;
      x += step;
      half.push(x);
    }
    return half.slice(1).reverse().map(v => center - v).concat(half.map(v => center + v));
  }

  const xs = axis(3), zs = axis(-1);
  const nx = xs.length, nz = zs.length;
  const H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) H[j * nx + i] = rawHeight(xs[i], zs[j]);

  function find(a, v) {
    let lo = 0, hi = a.length - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (a[m] <= v) lo = m; else hi = m - 1;
    }
    return lo;
  }

  // Exactly the triangulated surface that is rendered, so hooves sit on it
  G.height = function (x, z) {
    const i = find(xs, x), j = find(zs, z);
    const u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1);
    const v = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
    const a = H[j * nx + i], b = H[j * nx + i + 1], c = H[(j + 1) * nx + i], d = H[(j + 1) * nx + i + 1];
    return u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
  };

  G.normal = function (x, z, out) {
    const e = 0.12;
    return out.set(G.height(x - e, z) - G.height(x + e, z), 2 * e, G.height(x, z - e) - G.height(x, z + e)).normalize();
  };

  G.buildTerrain = function (scene) {
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
    const c = new THREE.Color();
    const soil = new THREE.Color(0x9c6f45), sand = new THREE.Color(0xb8935f), dry = new THREE.Color(0xae9355),
      olive = new THREE.Color(0x77763c), mud = new THREE.Color(0x5a4330), wet = new THREE.Color(0x35291d);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i, x = xs[i], z = zs[j];
        pos[k * 3] = x; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z;
        const p = G.poolRadius(x, z);
        c.copy(soil).lerp(sand, smooth(-0.25, 0.3, fbm2(x * 0.6, z * 0.6, 3)));
        c.lerp(dry, smooth(-0.1, 0.25, fbm2(x * 0.23 + 40, z * 0.23, 4)) * 0.85);
        c.lerp(olive, smooth(0.08, 0.35, fbm2(x * 0.11 - 20, z * 0.11, 3)) * 0.8);
        const ragged = p + 0.12 * fbm2(x * 1.3, z * 1.3, 3);
        c.lerp(mud, 1 - smooth(1.12, 1.45, ragged));
        c.lerp(wet, 1 - smooth(0.98, 1.14, ragged));
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
        idx.push(a, cc, b, b, cc, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();

    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;\n' + G.GLSL_NOISE + `
float cracks(vec2 p){
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); vec2 o = hash33(vec3(i + g, 3.0)).xy; float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
float groundBump(vec2 p){ return 0.020 * fbm3(vec3(p * 7.0, 0.0)) + 0.008 * vnoise(vec3(p * 31.0, 1.0)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float n = fbm3(vec3(vW.xz * 4.0, 0.0)), fine = vnoise(vec3(vW.xz * 38.0, 2.0));
  diffuseColor.rgb *= 0.72 + 0.5 * n + 0.16 * fine;
  float peb = smoothstep(0.78, 0.86, vnoise(vec3(vW.xz * 17.0, 5.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.02, peb);
  float r = length(vec2(vW.x / 1.08, vW.z)) / 3.0;
  float mudBand = smoothstep(1.08, 1.2, r) * (1.0 - smoothstep(1.4, 1.75, r + 0.35 * (vnoise(vec3(vW.xz * 1.7, 4.0)) - 0.5)));
  float cr = cracks(vW.xz * 4.2 + 0.35 * vec2(n, fine));
  diffuseColor.rgb *= 1.0 - mudBand * 0.55 * (1.0 - smoothstep(0.02, 0.09, cr));
}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{
  float r = length(vec2(vW.x / 1.08, vW.z)) / 3.0;
  roughnessFactor = mix(0.35, roughnessFactor, smoothstep(0.98, 1.12, r));
}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float h = groundBump(vW.xz), hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2));
}`);
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
})();
