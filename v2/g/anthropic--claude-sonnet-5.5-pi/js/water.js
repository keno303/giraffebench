// Waterhole: planar reflection + analytic ripples (periodic in the 20 s loop)
(function () {
  const G = window.G;
  const NR = 48;
  G.MAXRIP = NR;

  G.buildWater = function (scene, renderer) {
    const size = 15, seg = 150, p = G.pond;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    const pos = geo.attributes.position, dep = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = p.cx + pos.getX(i), wz = p.cz - pos.getY(i);
      dep[i] = G.waterY - G.terrainH(wx, wz);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));

    const rip = [];
    for (let i = 0; i < NR; i++) rip.push(new THREE.Vector4(0, 0, 99, 0));
    const shader = {
      name: 'WaterholeWater',
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        uTime: { value: 0 }, uRip: { value: rip }, uSun: { value: G.sunDir },
        uCenter: { value: new THREE.Vector2(p.cx, p.cz) }
      },
      vertexShader: `
        uniform mat4 textureMatrix; uniform vec2 uCenter;
        attribute float aDepth;
        varying vec4 vUv; varying vec3 vWorld; varying float vDepth;
        void main(){
          vUv = textureMatrix * vec4(position, 1.0);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz; vDepth = aDepth;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform vec3 color; uniform sampler2D tDiffuse; uniform float uTime; uniform vec3 uSun;
        uniform vec4 uRip[${NR}];
        varying vec4 vUv; varying vec3 vWorld; varying float vDepth;
        const float TAU = 6.2831853;
        // gradient of the water height field
        vec2 waveGrad(vec2 p){
          vec2 g = vec2(0.0);
          // ambient wind ripples, all temporal frequencies are multiples of 2pi/20 s
          for (int i = 0; i < 4; i++) {
            float fi = float(i);
            vec2 dir = vec2(cos(1.3*fi + 0.4), sin(1.3*fi + 0.4));
            float k = 5.0 + 3.1*fi;
            float w = TAU/20.0 * (3.0 + 2.0*fi);
            float ph = dot(p, dir)*k - uTime*w + fi*1.7;
            g += dir * (0.0016 * cos(ph) * k);
          }
          for (int i = 0; i < ${NR}; i++) {
            vec4 r = uRip[i];
            float age = r.z;
            if (age < 0.0 || age > 4.5) continue;
            vec2 d = p - r.xy;
            float dist = length(d) + 1e-4;
            float R = 0.55 * pow(age, 0.85) + 0.02;
            float w = 0.10 + 0.10 * age;
            float x = dist - R;
            float env = exp(-(x*x)/(w*w));
            float k = TAU / (0.075 + 0.02*age + 0.03*r.w*20.0);
            float fade = r.w * exp(-age*0.75) / (1.0 + 1.5*dist) * smoothstep(0.0, 0.05, age);
            float dh = fade * env * ( -2.0*x/(w*w) * cos(k*x) - k * sin(k*x) );
            g += d / dist * dh;
          }
          return g;
        }
        void main(){
          float depth = max(vDepth, 0.0);
          vec2 g = waveGrad(vWorld.xz);
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vWorld);
          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float k = 1.0 - exp(-depth * 2.6);
          vec3 shallow = vec3(0.30,0.25,0.14), deep = vec3(0.045,0.085,0.075);
          vec3 body = mix(shallow, deep, k);
          vec3 sunTint = vec3(1.0,0.82,0.6);
          body += vec3(0.04,0.045,0.03) * max(dot(N, uSun), 0.0);
          vec2 uv = vUv.xy / vUv.w + N.xz * 0.08;
          vec3 refl = texture2D(tDiffuse, uv).rgb;
          float fres = 0.06 + 0.94 * pow(1.0 - ndv, 4.0);
          fres = clamp(fres * 1.5, 0.0, 0.95);
          vec3 c = mix(body, refl * 0.95, fres);
          vec3 R = reflect(-uSun, N);
          float sp = pow(max(dot(R, V), 0.0), 400.0);
          c += vec3(1.0, 0.8, 0.55) * sp * 6.0;
          float a = mix(0.35, 0.96, k) * smoothstep(0.0, 0.05, depth);
          a = clamp(a + fres * 0.6, 0.0, 1.0) * smoothstep(0.0, 0.02, depth);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    };
    const w = Math.min(2048, Math.floor(window.innerWidth * Math.min(window.devicePixelRatio, 2) * 0.6));
    const h = Math.min(2048, Math.floor(window.innerHeight * Math.min(window.devicePixelRatio, 2) * 0.6));
    const refl = new THREE.Reflector(geo, { textureWidth: w, textureHeight: h, clipBias: 0.002, shader, multisample: 4 });
    refl.rotation.x = -Math.PI / 2;
    refl.position.set(p.cx, G.waterY, p.cz);
    refl.material.transparent = true;
    refl.material.depthWrite = false;
    refl.renderOrder = 5;
    scene.add(refl);
    G.water = refl;
    G.setWater = function (time, ripples) {
      const u = refl.material.uniforms;
      u.uTime.value = time;
      for (let i = 0; i < NR; i++) {
        const v = u.uRip.value[i];
        if (i < ripples.length) v.set(ripples[i].x, ripples[i].z, ripples[i].age, ripples[i].amp);
        else v.set(0, 0, -1, 0);
      }
    };
    return refl;
  };
})();
