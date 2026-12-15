/* Sky dome, shared sky colour GLSL, water surface with analytic ripples. No DOM access. */
(function () {
  'use strict';
  const G = window.G;

  G.SUN_DIR = new THREE.Vector3(-0.56, 0.52, 0.64).normalize();
  const SKY = {
    zenith: new THREE.Color(0.16, 0.36, 0.74),
    horizon: new THREE.Color(0.86, 0.80, 0.68),
    sun: new THREE.Color(1.0, 0.86, 0.62)
  };
  G.SKY = SKY;
  G.FOG_DENSITY = 0.0036;

  const SKY_GLSL = `
    uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor; uniform vec3 uSunDir;
    vec3 skyColor(vec3 d) {
      float y = max(d.y, 0.0);
      vec3 c = mix(uHorizon, uZenith, pow(y, 0.46));
      float s = max(dot(d, uSunDir), 0.0);
      c += uSunColor * (0.16 * pow(s, 5.0) + 0.45 * pow(s, 40.0));
      return c;
    }`;
  G.SKY_GLSL = SKY_GLSL;
  G.skyUniforms = function () {
    return { uZenith: { value: SKY.zenith }, uHorizon: { value: SKY.horizon }, uSunColor: { value: SKY.sun }, uSunDir: { value: G.SUN_DIR } };
  };

  G.buildSky = function () {
    const geo = new THREE.SphereGeometry(1500, 48, 24);
    const mat = new THREE.ShaderMaterial({
      uniforms: G.skyUniforms(),
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        ${SKY_GLSL}
        varying vec3 vDir;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyColor(d);
          float s = max(dot(d, uSunDir), 0.0);
          c += uSunColor * pow(s, 2600.0) * 40.0;
          // high thin clouds
          if (d.y > 0.0) {
            vec2 p = d.xz / (d.y + 0.12) * 1.15;
            float n = fbm(p * vec2(1.0, 2.2) + vec2(3.1, 0.7));
            float cl = smoothstep(0.52, 0.82, n) * smoothstep(0.02, 0.22, d.y) * 0.6;
            vec3 cc = mix(vec3(1.0, 0.96, 0.9), uSunColor * 1.5, pow(s, 3.0) * 0.5);
            c = mix(c, cc, cl);
          }
          // below the horizon: fade to the haze colour
          c = mix(c, uHorizon * 0.96, smoothstep(0.0, -0.06, d.y));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return mesh;
  };

  // ------------------------------------------------------------------ water
  const NR = 40; // max simultaneous ripple sources
  G.buildWater = function (ripples) {
    const P = G.POND;
    const hw = 9.0, hh = 8.0, N = 256;
    const data = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = P.cx - hw + (i + 0.5) / N * 2 * hw, z = P.cz - hh + (j + 0.5) / N * 2 * hh;
        const dep = Math.max(0, Math.min(1, -G.terrainHeight(x, z) / 0.8));
        const k = (j * N + i) * 4;
        data[k] = data[k + 1] = data[k + 2] = Math.round(dep * 255); data[k + 3] = 255;
      }
    }
    const depthTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    depthTex.magFilter = THREE.LinearFilter; depthTex.minFilter = THREE.LinearFilter;
    depthTex.needsUpdate = true;

    const list = [];
    for (let i = 0; i < NR; i++) list.push(new THREE.Vector4(0, 0, 0, 0));
    const uniforms = Object.assign(G.skyUniforms(), {
      uTime: { value: 0 },
      uRipples: { value: list },
      uDepthMap: { value: depthTex },
      uDepthRect: { value: new THREE.Vector4(P.cx - hw, P.cz - hh, 1 / (2 * hw), 1 / (2 * hh)) },
      uFogColor: { value: SKY.horizon }, uFogDensity: { value: G.FOG_DENSITY },
      uNoise: { value: null },
      tReflect: { value: null }, uTexMatrix: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }
    });
    const rt = new THREE.WebGLRenderTarget(1024, 576, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    uniforms.tReflect.value = rt.texture;
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform mat4 uTexMatrix;
        varying vec3 vW; varying float vViewZ; varying vec4 vRefl;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vRefl = uTexMatrix * w;
          vec4 mv = viewMatrix * w;
          vViewZ = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        #define NR ${NR}
        ${SKY_GLSL}
        uniform float uTime; uniform vec4 uRipples[NR]; uniform sampler2D uDepthMap; uniform vec4 uDepthRect;
        uniform vec3 uFogColor; uniform float uFogDensity; uniform sampler2D uNoise;
        uniform sampler2D tReflect; uniform float uReflOn;
        varying vec3 vW; varying float vViewZ; varying vec4 vRefl;
        // height field of all active ripple sources and its gradient
        float rippleField(vec2 p, out vec2 grad) {
          float h = 0.0; grad = vec2(0.0);
          for (int i = 0; i < NR; i++) {
            vec4 rp = uRipples[i];
            if (rp.w <= 0.0) continue;
            float age = mod(uTime - rp.z + 20.0, 20.0);
            if (age > 6.5) continue;
            vec2 dv = p - rp.xy;
            float r = length(dv) + 1e-4;
            float s = r - 0.62 * age;
            float k = 16.0;
            float sig = 0.26 + 0.07 * age;
            float env = exp(-s * s / (2.0 * sig * sig));
            float dec = rp.w * exp(-age * 0.5) / (1.0 + 0.9 * r) * smoothstep(0.0, 0.2, age);
            float ph = k * s;
            h += dec * env * cos(ph);
            grad += dec * env * (-s / (sig * sig) * cos(ph) - k * sin(ph)) * dv / r;
          }
          return h;
        }
        void main() {
          vec2 p = vW.xz;
          float depth = texture2D(uDepthMap, (p - uDepthRect.xy) * uDepthRect.zw).r * 0.8;
          vec2 g; float h = rippleField(p, g);
          // gentle wind wavelets, periodic over the 20 s loop
          float t = uTime;
          vec2 q = p + 0.35 * (texture2D(uNoise, p * 0.11 + vec2(t * 0.05, 0.0)).rg - 0.5);
          g.x += 0.020 * cos(q.x * 3.7 + q.y * 1.3 + t * 1.88496) * 3.7 * 0.27 + 0.012 * cos(q.x * 1.9 - q.y * 5.3 + t * 2.51327) * 1.9 * 0.27
               + 0.007 * cos(q.x * 7.9 + q.y * 6.1 + t * 3.76991) * 7.9 * 0.13;
          g.y += 0.020 * cos(q.x * 3.7 + q.y * 1.3 + t * 1.88496) * 1.3 * 0.27 - 0.012 * cos(q.x * 1.9 - q.y * 5.3 + t * 2.51327) * 5.3 * 0.27
               + 0.007 * cos(q.x * 7.9 + q.y * 6.1 + t * 3.76991) * 6.1 * 0.13;
          float shore = smoothstep(0.0, 0.12, depth);
          g *= 0.35 + 0.65 * shore;
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          float ndv = max(dot(n, V), 0.0);
          float fres = 0.035 + 0.965 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, n); R.y = abs(R.y);
          vec3 sky = skyColor(R);
          // planar reflection of the scene (sky, trees, giraffes), displaced by the wave normals
          vec2 ruv = vRefl.xy / vRefl.w + vec2(n.x * 0.6 + n.z * 0.25, n.z * 0.9 + n.x * 0.2) * 0.11;
          vec3 refl = texture2D(tReflect, clamp(ruv, 0.003, 0.997)).rgb;
          float inside = step(0.003, ruv.x) * step(ruv.x, 0.997) * step(0.003, ruv.y) * step(ruv.y, 0.997) * uReflOn;
          sky = mix(sky, refl, inside);
          float sd = max(dot(R, uSunDir), 0.0);
          float spec = pow(sd, 1100.0) * 28.0 + pow(sd, 70.0) * 0.5;
          vec3 shallow = vec3(0.20, 0.17, 0.10), deep = vec3(0.045, 0.075, 0.06);
          vec3 body = mix(shallow, deep, smoothstep(0.0, 0.45, depth));
          body += vec3(0.16, 0.15, 0.12) * clamp(h * 26.0, -0.5, 1.0);
          vec3 col = mix(body, sky, fres) + uSunColor * spec;
          float edge = smoothstep(0.0, 0.02, depth);
          float alpha = edge * mix(0.7, 0.97, smoothstep(0.0, 0.3, depth));
          alpha = max(alpha, edge * fres);
          float f = 1.0 - exp(-uFogDensity * uFogDensity * vViewZ * vViewZ);
          col = mix(col, uFogColor, f);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const geo = new THREE.PlaneGeometry(2 * hw, 2 * hh, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(P.cx, G.WATER_Y, P.cz);
    mesh.renderOrder = 5;
    mesh.name = 'water';
    // mirrored-camera render of the scene into the reflection target (call once per frame before the main render)
    const vcam = new THREE.PerspectiveCamera(), camPos = new THREE.Vector3(), look = new THREE.Vector3(), tgt = new THREE.Vector3();
    const rot = new THREE.Matrix4();
    mesh.userData.renderReflection = function (renderer, scene, camera) {
      camPos.setFromMatrixPosition(camera.matrixWorld);
      if (camPos.y <= G.WATER_Y + 0.02) { uniforms.uReflOn.value = 0; return; }
      rot.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
      vcam.position.set(camPos.x, 2 * G.WATER_Y - camPos.y, camPos.z);
      tgt.set(look.x, 2 * G.WATER_Y - look.y, look.z);
      vcam.up.set(0, 1, 0).applyMatrix4(rot); vcam.up.y *= -1;
      vcam.lookAt(tgt);
      vcam.near = camera.near; vcam.far = camera.far;
      vcam.projectionMatrix.copy(camera.projectionMatrix);
      vcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      vcam.updateMatrixWorld();
      uniforms.uTexMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
      mesh.visible = false;
      const hidden = mesh.userData.hide || [];
      for (const o of hidden) o.visible = false;
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, vcam);
      renderer.setRenderTarget(prev);
      for (const o of hidden) o.visible = true;
      mesh.visible = true;
      uniforms.uReflOn.value = 1;
    };
    mesh.userData.resize = function (w, h) { rt.setSize(Math.max(64, Math.round(w / 2)), Math.max(64, Math.round(h / 2))); };
    mesh.userData.setRipples = function (rs) {
      for (let i = 0; i < NR; i++) {
        const r = rs[i];
        if (r) list[i].set(r.x, r.z, r.t0, r.amp); else list[i].set(0, 0, 0, 0);
      }
    };
    mesh.userData.setRipples(ripples || []);
    return mesh;
  };
})();
