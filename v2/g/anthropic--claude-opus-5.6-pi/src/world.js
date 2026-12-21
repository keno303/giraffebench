// Procedural environment: sky, light, terrain, pond, vegetation.
G.sunDir = new THREE.Vector3(0.62, 0.50, -0.42).normalize();

G.glslNoise = /* glsl */ `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return .5*vnoise(p)+.27*vnoise(p*2.03+7.1)+.15*vnoise(p*4.1+3.3)+.08*vnoise(p*8.3+1.7); }
// tangent-free bump: h is a height in metres
vec3 bumpN(vec3 n, vec3 vp, float h){
  vec3 dx=dFdx(vp), dy=dFdy(vp); vec3 r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }
`;

G.buildWorld = (scene, renderer) => {
  const T = G.T, V3 = THREE.Vector3, up = { uTime: { value: 0 } };
  const rnd = G.rng(11);
  const trail = (x, z) => Math.min(G.mother.path.dist(x, z), G.calf.path.dist(x, z));

  // ---- sky
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: G.sunDir } },
    vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 d; uniform vec3 sun; ${G.glslNoise}
    void main(){ vec3 r=normalize(d); float y=max(r.y,0.), s=max(dot(r,sun),0.);
      vec3 c=mix(vec3(.80,.70,.53),vec3(.36,.53,.74),smoothstep(0.,.30,y));
      c=mix(c,vec3(.11,.25,.52),smoothstep(.2,1.,y));
      vec2 q=r.xz/(r.y+.14); float n=fbm(vec3(q*vec2(.9,1.5),2.)), m=fbm(vec3(q*vec2(2.6,4.3),8.));
      float cl=smoothstep(.49,.78,n*.72+m*.34)*smoothstep(.02,.2,r.y);
      c=mix(c,mix(vec3(.78,.74,.72),vec3(1.12,1.03,.9),smoothstep(.3,.7,m)+.4*s),cl*.8);
      c+=vec3(1.,.72,.38)*(pow(s,7.)*.22+pow(s,90.)*.6)+vec3(18.,15.,10.)*smoothstep(.9994,.9998,s);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), skyMat);
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
  envScene.add(sky);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(300, 24).rotateX(-Math.PI / 2).translate(0, -8, 0), new THREE.MeshBasicMaterial({ color: 0x7d6a48 }));
  envScene.add(floor);
  scene.environment = pm.fromScene(envScene, 0.02, 0.1, 1000).texture;
  scene.environmentIntensity = 0.62;
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0xcdbb98, 0.0088);

  const sun = new THREE.DirectionalLight(0xffdfb0, 3.6);
  sun.position.copy(G.sunDir).multiplyScalar(30).add(new V3(-1.5, 0, 0));
  sun.target.position.set(-1.5, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -11, near: 5, far: 60 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // ---- ground, a grid that is dense near the animals and coarse far away
  {
    const n = 380, g = new THREE.BufferGeometry(), pos = new Float32Array((n + 1) ** 2 * 3), nor = new Float32Array(pos.length), aux = new Float32Array((n + 1) ** 2 * 2), idx = [];
    const warp = (i) => { const u = (i / n) * 2 - 1; return Math.sinh(u * 4.6) / Math.sinh(4.6) * 180 + u * 9; };
    const v = new V3();
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) {
      const x = warp(i) - 1.5, z = warp(j);
      pos[k * 3] = x; pos[k * 3 + 1] = G.height(x, z); pos[k * 3 + 2] = z;
      G.normal(x, z, v, 0.06 + Math.hypot(x, z) * 0.01); v.toArray(nor, k * 3);
      aux[k * 2] = trail(x, z); aux[k * 2 + 1] = G.pondDist(x, z);
      if (i < n && j < n) { const a = k, b = k + 1, c = k + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
    g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.8 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux; varying vec2 vAux; varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux=aux; vW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAux; varying vec3 vW; float gH, gWet;' + G.glslNoise)
        .replace('#include <color_fragment>', `
          float dist=length(cameraPosition-vW), nearF=smoothstep(45.,8.,dist);
          float a=fbm(vW*.55), b=fbm(vW*2.7+4.), c=fbm(vW*11.+9.), f=vnoise(vW*55.)*nearF+.5*(1.-nearF);
          vec3 soil=mix(vec3(.30,.19,.105),vec3(.47,.33,.19),b*.8+.35*f);
          vec3 grass=mix(vec3(.30,.25,.085),vec3(.44,.36,.16),c); grass=mix(grass,vec3(.17,.21,.06),smoothstep(.45,.7,a)*.6);
          float worn=1.-smoothstep(.25,1.5,vAux.x+(b-.5)*1.4);
          float gr=smoothstep(.36,.56,a*.55+c*.45+.10)*(1.-.85*worn)*smoothstep(.7,2.6,vAux.y+b);
          gr=mix(gr,.85,smoothstep(20.,60.,length(vW.xz)));
          vec3 col=mix(soil,grass,gr);
          vec2 pc=vW.xz*9.; vec3 pid=h33(vec3(floor(pc),3.)); float pr=length(fract(pc)-.3-.4*pid.xy);
          float peb=(1.-smoothstep(.06,.17*pid.z+.04,pr))*step(.62,pid.z)*nearF;
          col=mix(col,vec3(.42,.35,.27)*(.6+.7*pid.x),peb*.85);
          gWet=1.-smoothstep(.02,.95,vAux.y+(b-.5)*.9);
          col*=mix(vec3(1.),vec3(.36,.33,.31),gWet);
          col*=.72+.5*c;
          gH=(c*.035+b*.03+f*.006+peb*.02)*nearF*(1.-.6*gWet);
          diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(1.,.42,gWet*gWet);')
        .replace('#include <normal_fragment_maps>', 'normal=bumpN(normal,-vViewPosition,gH);');
    };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
  }

  // ---- pond with planar reflection and analytic ripple rings
  const MAXR = 40, ripples = Array.from({ length: MAXR }, () => new THREE.Vector4(0, 0, -1, 0));
  let water;
  {
    const g = new THREE.PlaneGeometry(17, 17, 110, 110), p = g.attributes.position, dep = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) dep[i] = -G.height(p.getX(i) + G.pond.x, -p.getY(i) + G.pond.z);
    g.setAttribute('dep', new THREE.BufferAttribute(dep, 1));
    // discard quads far from water so the sheet never shows elsewhere
    g.setIndex(Array.from(g.index.array).filter((_, k, a) => { const q = k - (k % 3); return Math.max(dep[a[q]], dep[a[q + 1]], dep[a[q + 2]]) > -0.04; }));
    water = new THREE.Reflector(g, {
      textureWidth: 1024, textureHeight: 1024, clipBias: 0.001, multisample: 4,
      shader: {
        name: 'Pond',
        uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, sun: { value: new V3() }, rip: { value: null } },
        vertexShader: `uniform mat4 textureMatrix; attribute float dep; varying float vD; varying vec4 vUv; varying vec3 vW;
          void main(){ vD=dep; vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `uniform vec3 color,sun; uniform sampler2D tDiffuse; uniform float uTime; uniform vec4 rip[${MAXR}];
          varying float vD; varying vec4 vUv; varying vec3 vW; ${G.glslNoise}
          void main(){
            if(vD<-.03) discard;
            vec2 p=vW.xz, g=vec2(0.); float w0=6.2831853/${T.toFixed(1)};
            // light breeze: every frequency is a multiple of 1/T so the loop is seamless
            for(int i=0;i<7;i++){ float f=float(i), an=.6+f*2.4, k=3.2+f*2.9; vec2 d=vec2(cos(an),sin(an));
              g+=d*cos(dot(p,d)*k+w0*floor(9.+f*5.)*uTime+f*1.7)*.0085; }
            g*=.45+1.1*vnoise(vec3(p*.6,1.));
            float ring=0.;
            for(int i=0;i<${MAXR};i++){ vec4 r=rip[i]; if(r.z<0.) continue;
              vec2 q=p-r.xy; float R=length(q)+1e-4, c=.52, x=R-c*r.z, wd=.10+.10*r.z;
              float e=r.w*exp(-r.z*1.05)*exp(-x*x/(wd*wd))/(1.+R*.7)*smoothstep(0.,.05,R);
              float s=e*sin(x*(46.-7.*min(r.z,3.))); g+=q/R*s; ring+=abs(s); }
            vec3 N=normalize(vec3(-g.x,1.,-g.y)), V=normalize(cameraPosition-vW);
            float F=.025+.975*pow(1.-max(dot(N,V),0.),4.2);
            vec2 uv=vUv.xy/vUv.w + N.xz*vec2(.35,.5)/(1.+.12*length(cameraPosition-vW));
            vec3 refl=texture2D(tDiffuse,uv).rgb;
            float d=max(vD,0.);
            vec3 body=mix(vec3(.17,.125,.065),vec3(.045,.06,.04),1.-exp(-d*3.2));
            body*=.8+.35*max(dot(N,sun),0.)+1.5*(g.x*sun.x+g.y*sun.z)*-.6;
            float sp=pow(max(dot(reflect(-sun,N),V),0.),420.);
            vec3 col=mix(body,refl,F)+vec3(1.,.82,.55)*sp*5.;
            float al=clamp(max(F*1.15,1.-exp(-d*8.))+sp+ring*.6,0.,1.)*smoothstep(-.03,.012,vD);
            gl_FragColor=vec4(col,al);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      },
    });
    water.material.transparent = true;
    water.material.uniforms.rip.value = ripples;
    water.material.uniforms.sun.value.copy(G.sunDir);
    water.rotation.x = -Math.PI / 2; water.position.set(G.pond.x, 0, G.pond.z);
    scene.add(water);
  }

  // ---- grass: instanced tufts with looping wind
  const windify = (m, amp) => {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
      s.uniforms.uTime = up.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 ip=vec2(instanceMatrix[3].x,instanceMatrix[3].z); float w0=6.2831853/${T.toFixed(1)}*uTime;
          float wv=sin(w0*9.+ip.x*.55+ip.y*.4)+.5*sin(w0*21.+ip.x*1.7-ip.y*1.1)+.25*sin(w0*47.+ip.y*4.+position.x*9.);
          transformed.x+=${amp}*wv*position.y*position.y; transformed.z+=${amp}*.6*wv*position.y*position.y;`);
    };
  };
  const tuft = (blades, h, w, spread, lean, seed, cA, cB) => {
    const r = G.rng(seed), pos = [], col = [], nor = [], a = new THREE.Color(cA), b = new THREE.Color(cB), c = new THREE.Color();
    for (let i = 0; i < blades; i++) {
      const an = r() * 6.283, d = Math.sqrt(r()) * spread, hh = h * (0.5 + 0.5 * r()), la = r() * 6.283, l = lean * (0.3 + r()) * hh;
      const x = Math.cos(an) * d, z = Math.sin(an) * d, wx = Math.cos(la + 1.57) * w, wz = Math.sin(la + 1.57) * w, lx = Math.cos(la) * l, lz = Math.sin(la) * l;
      const P = [[x - wx, 0, z - wz], [x + wx, 0, z + wz], [x - wx * 0.7 + lx * 0.32, hh * 0.55, z - wz * 0.7 + lz * 0.32], [x + wx * 0.7 + lx * 0.32, hh * 0.55, z + wz * 0.7 + lz * 0.32], [x + lx, hh * (1 - 0.25 * lean), z + lz]];
      const sh = 0.75 + 0.5 * r();
      for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) {
        pos.push(...P[k]); nor.push(lx * 0.3, 1, lz * 0.3);
        c.lerpColors(a, b, Math.min(1, P[k][1] / h * 1.3)); col.push(c.r * sh, c.g * sh, c.b * sh);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const scatter = (geo, mat, max, place, shadow) => {
    const im = new THREE.InstancedMesh(geo, mat, max), o = new THREE.Object3D(), c = new THREE.Color(); let n = 0;
    for (let tries = 0; n < max && tries < max * 12; tries++) {
      const p = place(); if (!p) continue;
      o.position.set(p.x, p.y ?? G.height(p.x, p.z) - 0.01, p.z); o.rotation.set(p.rx || 0, rnd() * 6.283, p.rz || 0);
      const s = p.s; o.scale.set(s * (p.sx || 1), s * (p.sy || 1), s); o.updateMatrix(); im.setMatrixAt(n, o.matrix);
      const v = p.v ?? 0.75 + rnd() * 0.45; im.setColorAt(n, c.setRGB(v * (p.r || 1), v, v * (p.b || 1))); n++;
    }
    im.count = n; im.castShadow = !!shadow; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im;
  };
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.7 }); windify(gm, '.16');
  const cheap = (im) => { im.layers.set(1); return im; }; // layer 1 is skipped by the reflection camera
  cheap(scatter(tuft(13, 0.42, 0.0055, 0.13, 0.75, 3, 0x6b5a26, 0xc9ac66), gm, 11000, () => {
    const r = 1.5 + 30 * Math.pow(rnd(), 0.75), a = rnd() * 6.283, x = -1.5 + Math.cos(a) * r, z = Math.sin(a) * r, pd = G.pondDist(x, z);
    if (pd < 0.55 || trail(x, z) < 0.55 + rnd() * 0.8) return null;
    if (G.noise2(x * 0.45, z * 0.45) + G.noise2(x * 1.5 + 40, z * 1.5) * 0.5 < -0.25 + rnd() * 0.5) return null;
    return { x, z, s: 0.55 + rnd() * 0.8, r: 0.9 + rnd() * 0.25, b: 0.8 + rnd() * 0.3 };
  }));
  cheap(scatter(tuft(12, 0.6, 0.02, 0.4, 0.7, 9, 0x67582a, 0xc2a765), gm, 9000, () => {
    const r = 24 + 85 * rnd() ** 1.2, a = rnd() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r;
    return G.noise2(x * 0.12, z * 0.12) < -0.35 ? null : { x, z, s: 0.8 + rnd() * 0.9 };
  }));
  // short green growth by the water, and reeds on the far banks
  scatter(tuft(12, 0.2, 0.005, 0.1, 0.6, 5, 0x3f4a1c, 0x8c9644), gm, 1500, () => {
    const a = rnd() * 6.283, r = 4 + rnd() * 4.5, x = G.pond.x + Math.cos(a) * r, z = G.pond.z + Math.sin(a) * r, pd = G.pondDist(x, z);
    return pd < 0.05 || pd > 1.6 || trail(x, z) < 0.7 ? null : { x, z, s: 0.6 + rnd() * 0.8 };
  });
  scatter(tuft(9, 1.35, 0.009, 0.11, 0.3, 6, 0x4a5320, 0x9c9a52), gm, 330, () => {
    const a = rnd() * 6.283, r = 4 + rnd() * 3, x = G.pond.x + Math.cos(a) * r, z = G.pond.z + Math.sin(a) * r, pd = G.pondDist(x, z);
    if (pd < -0.6 || pd > 0.35 || G.noise2(a * 2.2, 3) < -0.1) return null;
    return Math.cos(a - 0.35) < 0.75 ? null : { x, z, s: 0.65 + rnd() * 0.5 };
  }, true);

  // ---- stones
  const stoneGeo = (seed) => {
    const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, v = new V3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 1 + 0.24 * G.noise2(v.x * 1.7 + seed + v.y, v.z * 1.7 - v.y * 1.3) + 0.06 * G.noise2(v.x * 6 + v.y * 5, v.z * 6 + seed);
      v.multiplyScalar(n); p.setXYZ(i, v.x, v.y * 0.62, v.z);
    }
    g.computeVertexNormals(); return g;
  };
  const sm = new THREE.MeshStandardMaterial({ color: 0x8b7a66, roughness: 0.95 });
  sm.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;' + G.glslNoise)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat sn=fbm(vO*4.), s2=fbm(vO*17.); diffuseColor.rgb*=.5+.75*sn+.35*s2;')
      .replace('#include <normal_fragment_maps>', 'normal=bumpN(normal,-vViewPosition,(sn*.03+s2*.01)*.5);');
  };
  for (const k of [1, 2]) scatter(stoneGeo(k * 7), sm, 60, () => {
    const a = rnd() * 6.283, r = 3 + rnd() * 17, x = Math.cos(a) * r, z = Math.sin(a) * r - 2, s = 0.05 + 0.32 * rnd() ** 4;
    return trail(x, z) < 1.3 + s || G.pondDist(x, z) < -0.5 ? null : { x, z, s, sx: 1 + rnd() * 0.5, v: 0.75 + rnd() * 0.4 };
  }, true);
  { // the stone the calf stubs its hoof on: right in front of the interrupted step
    const st = G.calf.plan.feet[0].find((s) => s.trip), m = new THREE.Mesh(stoneGeo(3), sm), d = 0.09;
    const x = st.pos.x + Math.sin(st.pos.yaw) * d, z = st.pos.z + Math.cos(st.pos.yaw) * d;
    m.scale.set(0.085, 0.085, 0.075); m.position.set(x, G.height(x, z) + 0.012, z); m.rotation.y = 0.5;
    m.castShadow = m.receiveShadow = true; scene.add(m); G.tripStone = { x, z, r: 0.09 };
  }

  // ---- umbrella acacias
  const bark = new THREE.MeshStandardMaterial({ color: 0x5d4a38, roughness: 1 });
  const leafM = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  leafM.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
  const acacia = (seed) => {
    const r = G.rng(seed), wood = [], leaves = { p: [], n: [], c: [] }, H = 5.2 + r() * 1.6;
    const limb = (a, b, ra, rb, depth) => {
      const mid = a.clone().lerp(b, 0.5).add(new V3((r() - 0.5) * 0.3, (r() - 0.2) * 0.25, (r() - 0.5) * 0.3).multiplyScalar(a.distanceTo(b) * 0.5));
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b), g = new THREE.TubeGeometry(curve, 6, 1, 7), q = g.attributes.position, c = new V3(), v = new V3();
      for (let i = 0; i < q.count; i++) { const u = Math.floor(i / 8) / 6; curve.getPointAt(u, c); v.fromBufferAttribute(q, i).sub(c).multiplyScalar(G.lerp(ra, rb, u)).add(c); q.setXYZ(i, v.x, v.y, v.z); }
      wood.push(g);
      if (depth === 0) return clump(b);
      const n = depth > 2 ? 4 : 3, a0 = r() * 6.283;
      for (let i = 0; i < n; i++) {
        const an = a0 + (i / n) * 6.283 + (r() - 0.5) * 0.7, out = (depth === 3 ? 1.7 : depth === 2 ? 1.25 : 0.7) * (0.7 + r() * 0.6);
        const e = b.clone().add(new V3(Math.cos(an) * out, 0, Math.sin(an) * out)), top = H - 0.045 * (e.x * e.x + e.z * e.z);
        e.y = G.lerp(b.y, top, depth === 1 ? 1 : 0.55); limb(b, e, rb, rb * 0.55, depth - 1);
      }
    };
    const clump = (c) => {
      const br = 0.75 + r() * 0.5;
      for (let i = 0; i < 230; i++) {
        const an = r() * 6.283, d = Math.sqrt(r()) * 0.85, x = c.x + Math.cos(an) * d, z = c.z + Math.sin(an) * d, y = c.y + (r() - 0.35) * 0.42 * (1.1 - d);
        const s = 0.03 + r() * 0.045, u = new V3(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).normalize().multiplyScalar(s * 1.7), w = new V3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).cross(u).normalize().multiplyScalar(s * 0.75);
        const sh = br * (0.6 + 0.7 * r()) * (0.75 + (y - c.y) * 1.1), nx = (x - c.x) * 0.6 + c.x * 0.1, nz = (z - c.z) * 0.6 + c.z * 0.1;
        for (const k of [[-1, 0], [0, -1], [0, 1], [0, 1], [0, -1], [1, 0]]) {
          leaves.p.push(x + u.x * k[0] + w.x * k[1], y + u.y * k[0] + w.y * k[1], z + u.z * k[0] + w.z * k[1]); leaves.n.push(nx, 1, nz); leaves.c.push(0.17 * sh, 0.2 * sh, 0.065 * sh);
        }
      }
    };
    limb(new V3(0, -0.4, 0), new V3((r() - 0.5) * 0.7, 2.1 + r() * 0.7, (r() - 0.5) * 0.7), 0.27, 0.17, 3);
    const wp = [], wn = [];
    for (const g of wood) { const q = g.toNonIndexed(); wp.push(...q.attributes.position.array); q.computeVertexNormals(); wn.push(...g.toNonIndexed().attributes.normal.array); }
    const wg = new THREE.BufferGeometry(), lg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
    lg.setAttribute('position', new THREE.Float32BufferAttribute(leaves.p, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(leaves.n, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(leaves.c, 3));
    return [wg, lg];
  };
  const spots = [[-15, 9, 1], [-21, -4, 1.15], [9, 19, 0.95], [-6, 27, 1.2], [24, 8, 1.1], [-34, 18, 1.2], [19, -21, 1], [-13, -27, 1.1], [38, -9, 1.2], [3, 46, 1.3], [-46, -20, 1.2], [-26, 44, 1.1], [30, 38, 1.2], [52, 22, 1.3], [-62, 12, 1.4], [8, -48, 1.2], [-38, -52, 1.3], [44, -44, 1.2], [70, -8, 1.4], [-18, 72, 1.5], [36, 70, 1.4]];
  for (let k = 0; k < 3; k++) {
    const [wg, lg] = acacia(40 + k * 5), list = spots.filter((_, i) => i % 3 === k), o = new THREE.Object3D();
    const a = new THREE.InstancedMesh(wg, bark, list.length), b = new THREE.InstancedMesh(lg, leafM, list.length);
    list.forEach(([x, z, s], i) => { o.position.set(x, G.height(x, z), z); o.rotation.y = i * 2 + k; o.scale.setScalar(s); o.updateMatrix(); a.setMatrixAt(i, o.matrix); b.setMatrixAt(i, o.matrix); });
    a.frustumCulled = b.frustumCulled = false; scene.add(a, b);
  }
  // low bushes on the plain
  {
    const r = G.rng(77), p = [], n = [], c = [];
    for (let i = 0; i < 900; i++) {
      const v = new V3(r() - 0.5, r() * 0.7, r() - 0.5).normalize().multiplyScalar(0.55 + 0.45 * r()), s = 0.06 + 0.07 * r(), u = new V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(s), w = new V3(r() - 0.5, r() - 0.5, r() - 0.5).cross(u).normalize().multiplyScalar(s * 0.6), sh = (0.5 + 0.6 * r()) * (0.45 + 0.8 * v.y);
      for (const k of [[-1, 0], [0, -1], [0, 1], [0, 1], [0, -1], [1, 0]]) { p.push(v.x + u.x * k[0] + w.x * k[1], v.y + u.y * k[0] + w.y * k[1], v.z + u.z * k[0] + w.z * k[1]); n.push(v.x, v.y + 0.5, v.z); c.push(0.26 * sh, 0.25 * sh, 0.1 * sh); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    scatter(g, leafM, 110, () => { const a = rnd() * 6.283, d = 13 + 80 * rnd(), x = Math.cos(a) * d, z = Math.sin(a) * d - 1; return G.pondDist(x, z) < 3 ? null : { x, z, s: 0.5 + rnd() * 1.1 }; });
  }

  return {
    sun, water, ripples,
    update(t) { up.uTime.value = t; water.material.uniforms.uTime.value = t; },
  };
};
