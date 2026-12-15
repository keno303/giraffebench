// Sky dome, sun, fog colours, distant hills
(function () {
  const G = window.G;
  G.sunDir = new THREE.Vector3(-0.80, 0.46, 0.30).normalize();
  G.fogColor = new THREE.Color().setRGB(0.80, 0.70, 0.56);   // linear

  G.buildSky = function (scene) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: G.sunDir }, uFog: { value: G.fogColor }, uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uSun; uniform vec3 uFog; uniform float uTime;
        varying vec3 vDir;
        float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.7); a*=.5;} return s; }
        void main(){
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 zen = vec3(0.10,0.24,0.58);
          vec3 mid = vec3(0.30,0.46,0.74);
          vec3 hor = uFog * 1.12;
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, y));
          col = mix(col, zen, smoothstep(0.18, 0.75, y));
          float sd = max(dot(d, uSun), 0.0);
          vec3 sunCol = vec3(1.0,0.72,0.42);
          col += sunCol * (pow(sd, 6.0)*0.22 + pow(sd, 60.0)*0.5);
          if (y > 0.0) {
            vec2 p = d.xz / (y + 0.16) * 0.9 + 0.012*vec2(cos(uTime*0.314159), sin(uTime*0.314159));
            float n = fbm(p*1.3 + vec2(3.0, 1.0));
            float c = smoothstep(0.50, 0.78, n);
            float fade = smoothstep(0.0, 0.18, y);
            float lit = 0.75 + 0.25*smoothstep(0.4, 0.8, fbm(p*1.3 + uSun.xz*0.25 + vec2(3.0,1.0)));
            vec3 cc = mix(vec3(0.86,0.80,0.74)*0.78, vec3(1.08,0.96,0.82), lit);
            cc = mix(cc, vec3(1.0,0.78,0.52)*1.2, pow(sd, 3.0)*0.5);
            col = mix(col, cc, c * fade * 0.85);
          }
          col += sunCol * 18.0 * pow(sd, 3000.0) * step(0.0, y);
          if (y < 0.0) col = mix(hor, uFog*0.9, smoothstep(0.0, 0.3, -y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    sky.scale.setScalar(1500);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);
    G.sky = sky;

    // distant hills: hazy silhouettes
    const hills = new THREE.Group();
    for (let k = 0; k < 2; k++) {
      const N = 180, R = k ? 600 : 780;
      const pos = [], col = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2;
        const hh = (G.fbm(Math.cos(a) * 2.3 + k * 9, Math.sin(a) * 2.3, 4, 5 + k) - 0.25) * (k ? 70 : 120);
        pos.push(Math.cos(a) * R, -10, Math.sin(a) * R, Math.cos(a) * R, Math.max(hh, 4), Math.sin(a) * R);
        const f = k ? 0.55 : 0.75;
        const c = new THREE.Color().setRGB(0.42 + 0.38 * f, 0.38 + 0.34 * f, 0.34 + 0.30 * f);
        col.push(c.r * 0.8, c.g * 0.8, c.b * 0.85, c.r, c.g, c.b);
      }
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
      hills.add(m);
    }
    scene.add(hills);
  };
})();
