(function (G) {
  const V3 = THREE.Vector3;

  // ---------------------------------------------------------------- ripple height-field (damped wave equation)
  class Ripples {
    constructor(N, size, cx, cz) {
      this.N = N; this.size = size; this.cx = cx; this.cz = cz;
      this.h = new Float32Array(N * N);
      this.p = new Float32Array(N * N);
      this.tex = new THREE.DataTexture(this.h, N, N, THREE.RedFormat, THREE.FloatType);
      this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
      this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
      this.tex.needsUpdate = true;
      this.acc = 0;
      this.coef = 0.020;       // (c*dt/dx)^2
      this.damp = 0.9915;
    }
    reset() { this.h.fill(0); this.p.fill(0); this.acc = 0; this.tex.needsUpdate = true; }
    impulse(x, z, amp, radius) {
      const N = this.N, cell = this.size / N;
      const gx = (x - this.cx) / this.size * N + N / 2, gz = (z - this.cz) / this.size * N + N / 2;
      const r = Math.max(1.2, radius / cell);
      const R = Math.ceil(r * 2.2);
      const ix = Math.floor(gx), iz = Math.floor(gz);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const X = ix + i, Z = iz + j;
        if (X < 2 || Z < 2 || X >= N - 2 || Z >= N - 2) continue;
        const d2 = ((X + 0.5 - gx) ** 2 + (Z + 0.5 - gz) ** 2) / (r * r);
        if (d2 > 5) continue;
        const f = Math.exp(-d2) * amp;
        this.h[Z * N + X] -= f;
        this.p[Z * N + X] -= f;
      }
    }
    stepOnce() {
      const N = this.N, h = this.h, p = this.p, c = this.coef, d = this.damp;
      // p becomes next, then swap by copying (keep h as texture backing array)
      for (let j = 1; j < N - 1; j++) {
        const row = j * N;
        // edge absorption
        const ed = Math.min(j, N - 1 - j);
        for (let i = 1; i < N - 1; i++) {
          const k = row + i;
          const lap = h[k - 1] + h[k + 1] + h[k - N] + h[k + N] - 4 * h[k];
          let nv = (2 * h[k] - p[k] + c * lap) * d;
          const e = Math.min(ed, i, N - 1 - i);
          if (e < 8) nv *= 0.90 + 0.01 * e + 0.0;
          p[k] = nv;
        }
      }
      // swap contents: h <- p, p <- old h
      for (let k = 0; k < h.length; k++) { const t = h[k]; h[k] = p[k]; p[k] = t; }
    }
    advance(dt) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= 1 / 60 && n < 4) { this.stepOnce(); this.acc -= 1 / 60; n++; }
      if (n === 0) return;
      if (this.acc > 1 / 30) this.acc = 0;
      this.tex.needsUpdate = true;
    }
  }
  G.Ripples = Ripples;

  // ---------------------------------------------------------------- water surface
  G.buildWater = function (renderer) {
    const SIZE = 20, level = G.POND.level;
    const ripples = new Ripples(160, SIZE, G.POND.cx, G.POND.cz);

    const DN = 256;
    const dd = new Float32Array(DN * DN);
    for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) {
      const x = G.POND.cx + ((i + 0.5) / DN - 0.5) * SIZE, z = G.POND.cz + ((j + 0.5) / DN - 0.5) * SIZE;
      dd[j * DN + i] = level - G.heightAt(x, z);
    }
    const depthTex = new THREE.DataTexture(dd, DN, DN, THREE.RedFormat, THREE.FloatType);
    depthTex.minFilter = depthTex.magFilter = THREE.NearestFilter;
    depthTex.needsUpdate = true;

    const target = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    const uniforms = {
      uTime: { value: 0 }, uSun: { value: G.SUN_DIR },
      uRip: { value: ripples.tex }, uRipN: { value: ripples.N },
      uDepthTex: { value: depthTex }, uDepthN: { value: DN },
      uSize: { value: SIZE }, uCenter: { value: new THREE.Vector2(G.POND.cx, G.POND.cz) },
      uRefl: { value: target.texture }, uTexMat: { value: new THREE.Matrix4() },
      uFogColor: { value: G.FOG_COLOR }, uFogDensity: { value: G.FOG_DENSITY },
      uHasRefl: { value: 1 }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        varying vec3 vWorld;
        void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime, uRipN, uDepthN, uSize, uFogDensity, uHasRefl;
        uniform vec3 uSun, uFogColor; uniform vec2 uCenter;
        uniform sampler2D uRip, uDepthTex, uRefl; uniform mat4 uTexMat;
        varying vec3 vWorld;
        ${G.SKY_GLSL}
        float bil(sampler2D t, float n, vec2 uv){
          vec2 p = uv*n - 0.5; vec2 i = floor(p); vec2 f = fract(p);
          float a = texture2D(t, (i+vec2(0.5,0.5))/n).r, b = texture2D(t, (i+vec2(1.5,0.5))/n).r;
          float c = texture2D(t, (i+vec2(0.5,1.5))/n).r, d = texture2D(t, (i+vec2(1.5,1.5))/n).r;
          return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
        }
        void main(){
          vec2 uv = (vWorld.xz - uCenter)/uSize + 0.5;
          if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) discard;
          float depth = bil(uDepthTex, uDepthN, uv);
          if (depth < -0.02) discard;
          float e = 1.0 / uRipN;
          float hx = bil(uRip, uRipN, uv + vec2(e,0.)) - bil(uRip, uRipN, uv - vec2(e,0.));
          float hz = bil(uRip, uRipN, uv + vec2(0.,e)) - bil(uRip, uRipN, uv - vec2(0.,e));
          float k = 9.0;
          vec3 N = vec3(-hx*k, 1.0, -hz*k);
          // fine wind chop
          vec2 q = vWorld.xz;
          float t = uTime;
          vec2 g = vec2(sin(q.x*3.1 + t*0.9 + sin(q.y*2.3+t*0.6)) + sin(q.x*7.3 - q.y*5.1 + t*1.7)*0.5,
                        sin(q.y*3.7 - t*0.8 + sin(q.x*1.9-t*0.5)) + sin(q.y*8.1 + q.x*4.3 - t*1.5)*0.5);
          N.xz += g * 0.012;
          N = normalize(N);
          vec3 V = normalize(cameraPosition - vWorld);
          float ndv = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, N);
          vec3 sky = skyColor(vec3(R.x, abs(R.y), R.z), normalize(uSun), t);
          vec3 refl = sky;
          if (uHasRefl > 0.5) {
            vec4 tc = uTexMat * vec4(vWorld, 1.0);
            vec2 ruv = tc.xy / tc.w + N.xz * 0.05;
            vec3 rc = texture2D(uRefl, ruv).rgb;
            refl = rc;
          }
          float dpt = max(depth, 0.0);
          vec3 shallow = srgb2lin(vec3(0.42, 0.37, 0.25));
          vec3 deepc   = srgb2lin(vec3(0.16, 0.22, 0.20));
          vec3 body = mix(shallow, deepc, smoothstep(0.0, 0.75, dpt));
          body *= 0.75 + 0.35 * max(dot(N, normalize(uSun)), 0.0);
          float opa = mix(0.35, 0.93, smoothstep(0.0, 0.55, dpt));
          opa *= smoothstep(-0.02, 0.035, depth);
          vec3 col = mix(body, refl, fres * 0.9 + 0.04);
          float alpha = clamp(mix(opa, 1.0, fres) , 0.0, 1.0) * smoothstep(-0.02, 0.03, depth);
          // thin foam / wet line at the shore
          float foam = (1.0 - smoothstep(0.0, 0.07, abs(depth - 0.02))) * 0.12;
          col += foam * srgb2lin(vec3(0.8,0.78,0.7));
          float dist = length(cameraPosition - vWorld);
          float ff = 1.0 - exp(-uFogDensity*uFogDensity*dist*dist);
          col = mix(col, uFogColor, ff);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, 1, 1), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(G.POND.cx, level, G.POND.cz);
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;

    // planar reflection
    const vcam = new THREE.PerspectiveCamera();
    const clip = new THREE.Plane(new V3(0, 1, 0), -level + 0.02);
    const texMat = uniforms.uTexMat.value;
    const tmpA = new V3(), tmpB = new V3(), tmpUp = new V3();
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const water = {
      mesh, ripples, uniforms, target,
      setSize(w, h) { target.setSize(Math.max(64, Math.floor(w * 0.5)), Math.max(64, Math.floor(h * 0.5))); },
      renderReflection(scene, camera) {
        if (camera.position.y <= level + 0.05) { uniforms.uHasRefl.value = 0; return; }
        uniforms.uHasRefl.value = 1;
        camera.updateMatrixWorld();
        vcam.position.set(camera.position.x, 2 * level - camera.position.y, camera.position.z);
        tmpA.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
        tmpA.y = 2 * level - tmpA.y;
        tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion); tmpUp.y = -tmpUp.y;
        vcam.up.copy(tmpUp);
        vcam.lookAt(tmpA);
        vcam.fov = camera.fov; vcam.aspect = camera.aspect; vcam.near = camera.near; vcam.far = camera.far;
        vcam.updateProjectionMatrix();
        vcam.updateMatrixWorld();
        texMat.copy(bias).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
        mesh.visible = false;
        const prevClip = renderer.clippingPlanes;
        renderer.clippingPlanes = [clip];
        const auto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        const rt = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, vcam);
        renderer.setRenderTarget(rt);
        renderer.shadowMap.autoUpdate = auto;
        renderer.clippingPlanes = prevClip;
        mesh.visible = true;
      }
    };
    return water;
  };
})(window.G);
