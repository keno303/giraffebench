// Environment: terrain heightfield, sky, lights, water with ripples + planar reflection.
(function () {
  'use strict';
  const G = window.G;
  const { sstep, lerp, clamp } = G;

  // ------------------------------------------------------------------ terrain function
  G.pondR = (th) => 5.0 + 0.7 * Math.sin(2 * th + 0.8) + 0.45 * Math.sin(3 * th - 1.1) + 0.22 * Math.sin(5 * th + 2.0);
  G.shoreDist = (x, z) => Math.hypot(x, z) - G.pondR(Math.atan2(z, x));

  function groundFn(x, z) {
    const r = Math.hypot(x, z), th = Math.atan2(z, x);
    const d = r - G.pondR(th);
    if (d <= 0) {
      const q = -0.15 * d + 0.05 * d * d;
      return -1.4 * Math.tanh(q / 1.4) + 0.02 * G.n2(x / 0.9, z / 0.9) * sstep(0, -1.5, d);
    }
    let land = 0.95 + 0.42 * G.n2(x / 13 + 5.2, z / 13 - 2.7) + 0.27 * G.n2(x / 4.6 + 11.1, z / 4.6 + 3.3) +
      0.075 * G.n2(x / 1.35 - 4, z / 1.35 + 8);
    const far = sstep(45, 190, r);
    land += far * (3 + 16 * Math.pow(0.5 + 0.5 * G.n2(x / 95 + 1.3, z / 95 - 7.7), 1.5));
    const beach = 0.5 * Math.tanh(0.3 * d);
    let h = lerp(beach, land, sstep(1.0, 7.0, d));
    h += 0.03 * G.n2(x / 0.8 + 2.2, z / 0.8 - 5.1) * sstep(0.2, 1.3, d);
    // eroded bank on the west side
    let a = th - Math.PI; a = Math.atan2(Math.sin(a), Math.cos(a));
    h += 0.45 * sstep(0.7, 1.5, d) * Math.exp(-(a * a) / 0.35) * (1 - sstep(4, 9, d));
    return h;
  }

  // ------------------------------------------------------------------ grid (non-uniform, fine in the middle)
  const N = 320;
  const xs = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1;
    xs[i] = 26 * u + 300 * Math.pow(u, 7);
  }
  const hs = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) hs[j * (N + 1) + i] = groundFn(xs[i], xs[j]);

  function cell(x) {
    let lo = 0, hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] <= x) lo = m; else hi = m;
    }
    return lo;
  }
  // exact height of the rendered triangle mesh
  G.heightAt = function (x, z) {
    x = clamp(x, xs[0], xs[N] - 1e-6); z = clamp(z, xs[0], xs[N] - 1e-6);
    const i = cell(x), j = cell(z);
    const fx = (x - xs[i]) / (xs[i + 1] - xs[i]), fz = (z - xs[j]) / (xs[j + 1] - xs[j]);
    const W = N + 1;
    const h00 = hs[j * W + i], h10 = hs[j * W + i + 1], h01 = hs[(j + 1) * W + i], h11 = hs[(j + 1) * W + i + 1];
    if (fx + fz <= 1) return h00 + fx * (h10 - h00) + fz * (h01 - h00);
    return h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
  };
  G.normalAt = function (x, z, out) {
    const e = 0.12;
    const dx = G.heightAt(x + e, z) - G.heightAt(x - e, z), dz = G.heightAt(x, z + e) - G.heightAt(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  };

  G.buildEnvironment = function (scene, renderer) {
    const env = {};
    const noiseTex = (G.noiseTex = G.makeNoiseTexture(512));

    // ---------------------------------------------------------------- sun / sky
    const sunDir = (G.sunDir = new THREE.Vector3(0.74, 0.50, 0.42).normalize());
    const fogColor = new THREE.Color(0.72, 0.70, 0.62);
    scene.fog = new THREE.Fog(fogColor, 70, 520);
    scene.background = fogColor;

    const sun = new THREE.DirectionalLight(0xffe9c8, 3.4);
    sun.position.copy(sunDir).multiplyScalar(60).add(new THREE.Vector3(-2, 0, -6));
    sun.target.position.set(-2, 0, -6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const sc = sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 10; sc.far = 130;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    const hemi = new THREE.HemisphereLight(0xbcd2f5, 0x9a7a52, 1.15);
    scene.add(hemi);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: sunDir }, tNoise: { value: noiseTex }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }`,
      fragmentShader: `
        uniform vec3 uSun; uniform sampler2D tNoise; uniform float uTime; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 zen = vec3(0.13,0.30,0.66), mid = vec3(0.36,0.55,0.84), hor = vec3(0.80,0.78,0.69);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
          col = mix(col, zen, smoothstep(0.15, 0.9, h));
          float sd = max(dot(d, uSun), 0.0);
          col += vec3(1.0,0.72,0.42)*pow(sd, 6.0)*0.28*(1.0-0.6*h);
          col += vec3(1.0,0.86,0.62)*pow(sd, 90.0)*0.9;
          col += vec3(1.0,0.95,0.85)*smoothstep(0.99955, 0.99985, sd)*40.0;
          // clouds
          vec2 uv = d.xz/(d.y+0.12);
          float c = texture2D(tNoise, uv*0.035 + vec2(uTime*0.0007, 0.0)).r*0.62 + texture2D(tNoise, uv*0.09 - vec2(0.0, uTime*0.0011)).g*0.38;
          float cl = smoothstep(0.52, 0.80, c) * smoothstep(0.02, 0.2, d.y);
          vec3 cc = mix(vec3(0.95,0.90,0.84), vec3(1.0,0.97,0.92), smoothstep(0.6,0.9,c)) * (0.85 + 0.5*pow(sd,3.0));
          col = mix(col, cc, cl*0.8);
          col = mix(col, vec3(0.72,0.70,0.62), smoothstep(0.0, -0.03, d.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    env.skyMat = skyMat;

    // ---------------------------------------------------------------- terrain mesh
    const W = N + 1;
    const pos = new Float32Array(W * W * 3), uv = new Float32Array(W * W * 2);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      pos[k * 3] = xs[i]; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = xs[j];
      uv[k * 2] = xs[i] * 0.4; uv[k * 2 + 1] = xs[j] * 0.4;
    }
    const idx = new Uint32Array(N * N * 6);
    let q = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1; // a=00, b=10, c=01, d=11
      idx[q++] = a; idx[q++] = c; idx[q++] = b;
      idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const tgeo = new THREE.BufferGeometry();
    tgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tgeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    tgeo.setIndex(new THREE.BufferAttribute(idx, 1));
    tgeo.computeVertexNormals();
    const tmat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
    tmat.onBeforeCompile = (sh) => {
      sh.uniforms.tNoise = { value: noiseTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D tNoise;')
        .replace('#include <map_fragment>', `
          float gn1 = texture2D(tNoise, vWP.xz*0.021).r;
          float gn2 = texture2D(tNoise, vWP.xz*0.13).g;
          float gn3 = texture2D(tNoise, vWP.xz*0.9).b;
          float gn4 = texture2D(tNoise, vWP.xz*3.7).a;
          float hgt = vWP.y;
          vec3 dry = mix(vec3(0.52,0.39,0.24), vec3(0.40,0.27,0.16), smoothstep(0.3,0.75,gn1));
          dry = mix(dry, vec3(0.60,0.50,0.33), smoothstep(0.5,0.85,gn2)*0.6);
          vec3 grassy = mix(vec3(0.42,0.38,0.19), vec3(0.50,0.44,0.22), gn3);
          float gmask = smoothstep(0.42,0.62, gn1*0.55 + gn2*0.45) * smoothstep(0.55, 1.1, hgt);
          vec3 gcol = mix(dry, grassy, gmask*0.75);
          gcol *= 0.66 + 0.40*gn3 + 0.30*gn4;
          float gn5 = texture2D(tNoise, vWP.xz*7.3).g;
          gcol = mix(gcol, gcol*0.55, smoothstep(0.70, 0.80, gn5)*0.7);
          gcol = mix(gcol, gcol*1.35, smoothstep(0.24, 0.16, gn5)*0.6);
          float wet = 1.0 - smoothstep(0.02, 0.16 + 0.16*gn2, hgt);
          float damp = 1.0 - smoothstep(0.1, 0.55 + 0.3*gn2, hgt);
          vec3 mud = vec3(0.150,0.108,0.070)*(0.75+0.5*gn3);
          gcol = mix(gcol, gcol*vec3(0.62,0.58,0.54), damp*0.8);
          gcol = mix(gcol, mud, wet*0.9);
          gcol = mix(gcol, vec3(0.085,0.075,0.045), smoothstep(0.0,-0.6,hgt)*0.8);
          diffuseColor.rgb = gcol;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float nf = 1.0 - smoothstep(12.0, 55.0, length(vViewPosition));
            vec2 gb = (texture2D(tNoise, vWP.xz*1.9).rg - 0.5)*0.55 + (texture2D(tNoise, vWP.xz*6.1).ba - 0.5)*0.5;
            normal = normalize(normal + (viewMatrix*vec4(gb.x, 0.0, gb.y, 0.0)).xyz * nf * (1.0 - 0.6*wet)); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.38, wet*0.85);');
    };
    const terrain = new THREE.Mesh(tgeo, tmat);
    terrain.receiveShadow = true;
    scene.add(terrain);
    env.terrain = terrain;

    // ---------------------------------------------------------------- water
    const WS = 18, DR = 256, MAXD = 1.5;
    const dd = new Uint8Array(DR * DR * 4);
    for (let j = 0; j < DR; j++) for (let i = 0; i < DR; i++) {
      const x = ((i + 0.5) / DR - 0.5) * WS, z = ((j + 0.5) / DR - 0.5) * WS;
      const dep = clamp(-G.heightAt(x, z) / MAXD, 0, 1);
      dd[(j * DR + i) * 4] = Math.round(dep * 255);
      dd[(j * DR + i) * 4 + 3] = 255;
    }
    const depthTex = new THREE.DataTexture(dd, DR, DR, THREE.RGBAFormat);
    depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
    depthTex.needsUpdate = true;

    const NR = (G.MAX_RIPPLES = 40);
    const ripples = [];
    for (let i = 0; i < NR; i++) ripples.push(new THREE.Vector4(0, 0, -1000, 0));
    const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
    const texMat = new THREE.Matrix4();
    const wmat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uSun: { value: sunDir }, tNoise: { value: noiseTex }, tDepth: { value: depthTex },
        tRefl: { value: reflRT.texture }, uTexMat: { value: texMat }, uRip: { value: ripples },
        uFogColor: { value: fogColor }, uReflOn: { value: 1 },
      },
      vertexShader: `
        uniform mat4 uTexMat; varying vec3 vW; varying vec4 vRC;
        void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; vRC = uTexMat*wp; gl_Position = projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: `
        #define NR ${NR}
        uniform float uTime; uniform vec3 uSun; uniform sampler2D tNoise; uniform sampler2D tDepth; uniform sampler2D tRefl;
        uniform vec4 uRip[NR]; uniform vec3 uFogColor; uniform float uReflOn;
        varying vec3 vW; varying vec4 vRC;
        void main(){
          vec2 p = vW.xz;
          float depth = texture2D(tDepth, p/${WS.toFixed(1)} + 0.5).r * ${MAXD.toFixed(2)};
          if (depth <= 0.0005) discard;
          // ambient wind wavelets
          vec2 g = vec2(0.0);
          vec2 a1 = texture2D(tNoise, p*0.16 + vec2(uTime*0.012, uTime*0.007)).rg - 0.5;
          vec2 a2 = texture2D(tNoise, p*0.47 - vec2(uTime*0.021, -uTime*0.016)).ba - 0.5;
          g += a1*0.028 + a2*0.02;
          g += vec2(0.8,0.6)*0.006*cos(dot(p, vec2(0.8,0.6))*5.2 + uTime*1.3);
          // touch ripples
          for (int i=0;i<NR;i++){
            vec4 r = uRip[i];
            float age = uTime - r.z;
            if (age <= 0.0 || age > 7.0) continue;
            vec2 dv = p - r.xy; float d = length(dv);
            float k = r.w > 0.5 ? 26.0 : 48.0;          // wave number: big vs. drip
            float spd = r.w > 0.5 ? 0.62 : 0.42;
            float x = age*spd - d;                         // distance behind the front
            if (x < -0.2) continue;
            float env = smoothstep(-0.16, 0.04, x) * exp(-x*(r.w > 0.5 ? 1.5 : 3.5)) * exp(-age*0.5) / (0.3 + d*1.1) * smoothstep(0.0, 0.14, d);
            float amp = r.w > 0.5 ? (r.w-0.5) : r.w;
            g += (dv/max(d,0.001)) * cos(x*k) * env * amp * 0.5;
          }
          g *= smoothstep(0.0, 0.05, depth);
          g *= min(1.0, 0.55/max(length(g), 0.0001));
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          float cosv = max(dot(n, V), 0.0);
          float fres = 0.03 + 0.97*pow(1.0 - cosv, 5.0);
          vec4 rc = vRC; rc.xy += n.xz * rc.w * 0.32;
          vec3 refl = texture2DProj(tRefl, rc).rgb;
          vec3 skyc = mix(vec3(0.80,0.78,0.69), vec3(0.30,0.48,0.80), clamp(reflect(-V,n).y*1.6,0.0,1.0));
          refl = mix(skyc, refl, uReflOn);
          vec3 R = reflect(-V, n);
          float spec = pow(max(dot(R, uSun), 0.0), 900.0)*30.0 + pow(max(dot(R, uSun), 0.0), 60.0)*0.25;
          float opt = 1.0 - exp(-depth*5.0);
          vec3 body = mix(vec3(0.20,0.165,0.095), vec3(0.070,0.080,0.050), 1.0 - exp(-depth*2.2));
          vec3 col = mix(body, refl, fres) + vec3(1.0,0.9,0.75)*spec;
          float alpha = mix(opt*0.93, 1.0, fres) * smoothstep(0.0, 0.012, depth);
          float fogF = smoothstep(70.0, 520.0, length(cameraPosition - vW));
          col = mix(col, uFogColor, fogF);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(WS, WS).rotateX(-Math.PI / 2), wmat);
    water.renderOrder = 5;
    scene.add(water);
    env.water = water; env.waterMat = wmat; env.ripples = ripples;

    // planar reflection pass
    const vcam = new THREE.PerspectiveCamera();
    const rotM = new THREE.Matrix4(), camPos = new THREE.Vector3(), look = new THREE.Vector3();
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.0);
    const sizeV = new THREE.Vector2();
    env.renderReflection = function (camera) {
      renderer.getDrawingBufferSize(sizeV);
      const rw = Math.max(64, Math.floor(sizeV.x * 0.5)), rh = Math.max(64, Math.floor(sizeV.y * 0.5));
      if (reflRT.width !== rw || reflRT.height !== rh) reflRT.setSize(rw, rh);
      camera.updateMatrixWorld();
      camPos.setFromMatrixPosition(camera.matrixWorld);
      rotM.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rotM).add(camPos);
      vcam.position.set(camPos.x, -camPos.y, camPos.z);
      vcam.up.set(0, 1, 0).applyMatrix4(rotM); vcam.up.y *= -1;
      vcam.lookAt(look.x, -look.y, look.z);
      vcam.near = camera.near; vcam.far = camera.far;
      vcam.updateMatrixWorld();
      vcam.projectionMatrix.copy(camera.projectionMatrix);
      vcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      texMat.multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
      water.visible = false;
      const old = renderer.clippingPlanes;
      renderer.clippingPlanes = [clipPlane];
      renderer.setRenderTarget(reflRT);
      renderer.clear();
      renderer.render(scene, vcam);
      renderer.setRenderTarget(null);
      renderer.clippingPlanes = old;
      water.visible = true;
    };
    return env;
  };
})();
