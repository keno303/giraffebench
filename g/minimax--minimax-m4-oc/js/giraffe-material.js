// Coat material: procedural reticulated giraffe pattern evaluated in the rest pose (no UV seams).
(function () {
  'use strict';

  const NOISE_GLSL = /* glsl */`
    vec3 hash33(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.xxy + p.yxx) * p.zyx);
    }
    float hash13(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.zyx + 31.32);
      return fract((p.x + p.y) * p.z);
    }
    float vnoise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    // x: distance to nearest cell border, y: distance to cell centre, z: per-cell random
    vec3 voronoi(vec3 x) {
      vec3 n = floor(x), f = fract(x);
      vec3 mg = vec3(0.0), mr = vec3(0.0);
      float md = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = vec3(float(i), float(j), float(k));
        vec3 r = g + hash33(n + g) - f;
        float d = dot(r, r);
        if (d < md) { md = d; mr = r; mg = g; }
      }
      float mb = 8.0;
      for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec3 g = mg + vec3(float(i), float(j), float(k));
        vec3 r = g + hash33(n + g) - f;
        vec3 dr = r - mr;
        if (dot(dr, dr) > 0.0001) mb = min(mb, dot(0.5 * (mr + r), normalize(dr)));
      }
      return vec3(mb, sqrt(md), hash13(n + mg + 7.31));
    }
    vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
  `;

  const COAT_GLSL = /* glsl */`
    uniform vec3 uEye; uniform vec3 uNostril; uniform vec3 uHeadO;
    vec3 coatColor(vec3 p, vec3 n, vec2 region, out float rough) {
      float leg = smoothstep(2.05, 1.2, p.y);
      float headF = smoothstep(2.12, 2.5, p.z) * smoothstep(4.2, 4.5, p.y);
      float neckF = smoothstep(0.9, 1.9, p.z) * smoothstep(2.9, 3.5, p.y) * (1.0 - headF);
      float freq = 3.5 * (1.0 + 0.32 * neckF + 1.25 * headF + 0.95 * leg);
      vec3 q = p * vec3(1.0, 0.95, 1.0) * freq;
      q += sin(q.yzx * 2.1 + sin(q.zxy * 1.3) * 1.7) * 0.20 + (vnoise(q * 2.3 + 3.1) - 0.5) * 0.40;
      vec3 v = voronoi(q);
      float border = v.x;
      float spot = smoothstep(0.040, 0.072, border);

      vec3 patchA = srgb(vec3(0.41, 0.19, 0.065));
      vec3 patchB = srgb(vec3(0.66, 0.37, 0.135));
      vec3 patchC = srgb(vec3(0.30, 0.13, 0.045));
      vec3 pc = mix(patchA, patchB, smoothstep(0.15, 0.85, v.z));
      pc = mix(pc, patchC, 0.55 * smoothstep(0.12, 0.42, border) * (0.5 + 0.5 * v.z));
      vec3 line = srgb(vec3(0.93, 0.855, 0.70));
      vec3 col = mix(line, pc, spot);

      // lower legs fade to cream
      float fade = smoothstep(1.05, 0.42, p.y);
      vec3 cream = srgb(vec3(0.90, 0.84, 0.72));
      col = mix(col, mix(cream, pc * 1.25, 0.35 * spot), fade);
      // belly / underside lighter
      float under = smoothstep(0.25, 0.95, -n.y) * smoothstep(1.7, 2.0, p.y) * (1.0 - headF);
      col = mix(col, mix(cream, col, 0.45), under * 0.8);
      // face: small spots fade into a plain tan muzzle, dark nose
      float muzzle = smoothstep(2.42, 2.62, p.z) * headF;
      vec3 tan = srgb(vec3(0.70, 0.58, 0.45));
      col = mix(col, tan, muzzle * 0.9);
      float nose = smoothstep(2.70, 2.77, p.z) * headF;
      col = mix(col, srgb(vec3(0.36, 0.29, 0.25)), nose * 0.8);
      // eye rims
      vec3 e = vec3(abs(p.x) - uEye.x, p.y - uEye.y, p.z - uEye.z);
      float eye = 1.0 - smoothstep(0.030, 0.062, length(e * vec3(1.0, 1.0, 1.25)));
      col = mix(col, srgb(vec3(0.10, 0.075, 0.06)), eye * 0.9);
      // nostrils
      vec3 nn = vec3(abs(p.x) - uNostril.x, p.y - uNostril.y, p.z - uNostril.z);
      float nost = 1.0 - smoothstep(0.6, 1.1, length(nn / vec3(0.015, 0.011, 0.028)));
      col = mix(col, srgb(vec3(0.05, 0.04, 0.035)), nost);
      // mouth line
      float mUp = (p.y - uHeadO.y) * 0.866 + (p.z - uHeadO.z) * 0.5;
      float mS = (p.z - uHeadO.z) * 0.866 - (p.y - uHeadO.y) * 0.5;
      float mouth = (1.0 - smoothstep(0.004, 0.011, abs(mUp + 0.062))) * smoothstep(0.40, 0.47, mS) * headF;
      col = mix(col, srgb(vec3(0.10, 0.08, 0.07)), mouth * 0.8);
      // hooves + tail tuft
      col = mix(col, srgb(vec3(0.17, 0.14, 0.12)), region.x);
      col = mix(col, srgb(vec3(0.045, 0.038, 0.035)), region.y);
      // fine fur variation
      col *= 0.91 + 0.18 * vnoise(p * vec3(190.0, 70.0, 190.0));
      rough = mix(0.80, 0.50, region.x);
      rough = mix(rough, 0.62, region.y);
      return col;
    }
  `;

  function makeCoatMaterial() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.0 });
    const H = window.GiraffeRig.HEAD;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uEye = { value: new THREE.Vector3().fromArray(H.eye) };
      shader.uniforms.uNostril = { value: new THREE.Vector3().fromArray(H.nostril) };
      shader.uniforms.uHeadO = { value: new THREE.Vector3().fromArray(H.o) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRegion;\nvarying vec3 vRest;\nvarying vec3 vRestN;\nvarying vec2 vRegion;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vRegion = aRegion;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying vec3 vRestN;\nvarying vec2 vRegion;\n' + NOISE_GLSL + COAT_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat coatRough;\ndiffuseColor.rgb = coatColor(vRest, normalize(vRestN), vRegion, coatRough);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = coatRough;');
    };
    mat.customProgramCacheKey = () => 'giraffe-coat';
    return mat;
  }

  // simple vertex-coloured material (mane, ossicones, ears); optional two-sided tint
  function makeVertexColorMaterial(opts) {
    opts = opts || {};
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: opts.roughness === undefined ? 0.85 : opts.roughness,
      metalness: 0, side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    if (opts.backColor) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uBack = { value: new THREE.Color(opts.backColor) };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 uBack;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = uBack * (0.35 + 0.65 * vColor.r);');
      };
      mat.customProgramCacheKey = () => 'giraffe-vc-back';
    }
    return mat;
  }

  window.GiraffeMaterial = { makeCoatMaterial, makeVertexColorMaterial, NOISE_GLSL };
})();
