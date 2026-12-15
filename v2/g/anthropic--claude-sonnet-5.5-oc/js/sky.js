(function (G) {
  G.SUN_DIR = new THREE.Vector3(-0.62, 0.46, 0.44).normalize();
  G.FOG_COLOR = G.lin(0.86, 0.78, 0.66);
  G.FOG_DENSITY = 0.0105;

  // shared GLSL (sRGB palette converted to linear)
  G.SKY_GLSL = `
  vec3 srgb2lin(vec3 c){ return pow(c, vec3(2.2)); }
  float skyHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float skyNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x), mix(skyHash(i+vec2(0,1)),skyHash(i+vec2(1,1)),f.x), f.y); }
  float skyFbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*skyNoise(p); p=p*2.03+vec2(11.3,7.1); a*=.5; } return v; }
  vec3 skyBase(vec3 d, vec3 sunDir){
    float h = clamp(d.y, 0., 1.);
    vec3 horizon = srgb2lin(vec3(0.93,0.86,0.74));
    vec3 mid     = srgb2lin(vec3(0.62,0.74,0.90));
    vec3 zenith  = srgb2lin(vec3(0.20,0.40,0.78));
    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
    col = mix(col, zenith, smoothstep(0.15, 0.85, h));
    float sd = max(dot(d, sunDir), 0.);
    col += srgb2lin(vec3(1.0,0.80,0.55)) * (pow(sd, 6.) * 0.35 + pow(sd, 40.) * 0.5);
    col += vec3(1.0,0.92,0.78) * pow(sd, 1400.) * 40.;
    return col;
  }
  vec3 skyColor(vec3 d, vec3 sunDir, float time){
    vec3 col = skyBase(d, sunDir);
    if (d.y > 0.0) {
      vec2 cp = d.xz / (d.y + 0.18) * 0.9 + vec2(time*0.004, 0.);
      float c = skyFbm(cp * 1.3);
      float cov = smoothstep(0.52, 0.80, c) * smoothstep(0.0, 0.18, d.y);
      float sd = max(dot(d, sunDir), 0.);
      vec3 cc = mix(srgb2lin(vec3(0.82,0.82,0.84)), srgb2lin(vec3(1.0,0.96,0.90)), 0.5 + 0.5*sd);
      col = mix(col, cc, cov * 0.8);
    } else {
      col = skyBase(vec3(d.x, 0.0, d.z), sunDir);
    }
    return col;
  }`;

  G.makeSkyMaterial = function () {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: G.SUN_DIR }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uSun; uniform float uTime; varying vec3 vDir;
        ${G.SKY_GLSL}
        void main(){ vec3 c = skyColor(normalize(vDir), normalize(uSun), uTime);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    });
  };

  G.makeSky = function () {
    const m = new THREE.Mesh(new THREE.SphereGeometry(800, 40, 20), G.makeSkyMaterial());
    m.frustumCulled = false;
    m.renderOrder = -10;
    return m;
  };

  G.makeEnvironment = function (renderer) {
    const s = new THREE.Scene();
    s.add(G.makeSky());
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(s, 0.03, 1, 3000);
    pm.dispose();
    return rt.texture;
  };
})(window.G);
