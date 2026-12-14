'use strict';
// Environment: terrain mesh, sky, water with planar reflection and ripples, grass, trees, rocks.
var World = (function () {
  const W = {};
  const T = Terrain;
  const col = (hex) => new THREE.Color(hex);
  W.sunDir = new THREE.Vector3(-0.62, 0.62, -0.48).normalize();
  W.sunColor = new THREE.Color(1.0, 0.9, 0.76);
  W.horizon = new THREE.Color(0.60, 0.70, 0.84);
  W.NR = 40;

  // ---------- generated textures ----------
  function canvasTex(size, fn, srgb) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    fn(img.data, size);
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  }
  function heightToNormal(hf, size, strength) {
    return (d) => {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const xm = (x + size - 1) % size, xp = (x + 1) % size, ym = (y + size - 1) % size, yp = (y + 1) % size;
        const dx = (hf[y * size + xp] - hf[y * size + xm]) * strength, dy = (hf[yp * size + x] - hf[ym * size + x]) * strength;
        const l = Math.hypot(dx, dy, 1), o = (y * size + x) * 4;
        d[o] = (-dx / l * 0.5 + 0.5) * 255; d[o + 1] = (-dy / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
      }
    };
  }
  function groundTextures() {
    const S = 512, hf = new Float32Array(S * S);
    const r = U.rng(99);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * 8, v = y / S * 8;
      let h = 0.6 * U.fbm2(u, v, 5, 3, 8) + 0.25 * U.vnoise2(u * 8, v * 8, 41, 64) + 0.15 * (r() - 0.5);
      // scattered pebbles / clods
      const pb = U.vnoise2(u * 5, v * 5, 61, 40);
      if (pb > 0.55) h += (pb - 0.55) * 1.6;
      hf[y * S + x] = h;
    }
    const alb = canvasTex(S, (d) => {
      for (let i = 0; i < S * S; i++) {
        const v = U.clamp(0.82 + hf[i] * 0.3, 0, 1) * 255;
        d[i * 4] = v; d[i * 4 + 1] = v * 0.985; d[i * 4 + 2] = v * 0.96; d[i * 4 + 3] = 255;
      }
    }, false);
    const nrm = canvasTex(S, heightToNormal(hf, S, 2.2), false);
    return { alb, nrm };
  }
  function waterNormalTex() {
    const S = 256, hf = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) hf[y * S + x] = U.fbm2(x / S * 6, y / S * 6, 4, 7, 6);
    return canvasTex(S, heightToNormal(hf, S, 5.0), false);
  }

  // ---------- terrain ----------
  W.buildTerrain = function (scene) {
    const n = T.n, xs = T.xs, H = T.H;
    const pos = new Float32Array(n * n * 3), colr = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), wet = new Float32Array(n * n);
    const earth = col(0x9a7a52), straw = col(0xb39a62), red = col(0x99643f), mud = col(0x6b5a45), dmud = col(0x3c3327), c = new THREE.Color();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = xs[i], z = xs[j], h = H[k];
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      uv[k * 2] = x / 2.7; uv[k * 2 + 1] = z / 2.7;
      const d = T.pondD(x, z);
      const n1 = U.fbm2(x / 14 + 2.2, z / 14 + 8.1, 3, 5), n2 = U.vnoise2(x / 3.3 + 1.1, z / 3.3, 8), n3 = U.vnoise2(x / 1.1, z / 1.1, 15);
      c.copy(earth).lerp(straw, U.sstep(-0.35, 0.45, n1)).lerp(red, U.clamp(0.25 + n2 * 0.35, 0, 1) * 0.6);
      c.multiplyScalar(1 + n3 * 0.07);
      c.lerp(mud, U.sstep(1.55, 1.04, d + n2 * 0.06));
      c.lerp(dmud, U.sstep(0.02, -0.35, h));
      colr[k * 3] = c.r; colr[k * 3 + 1] = c.g; colr[k * 3 + 2] = c.b;
      wet[k] = U.sstep(0.11 + n3 * 0.03, 0.0, h);
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let q = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c2 = a + n, d2 = c2 + 1;
      idx[q++] = a; idx[q++] = c2; idx[q++] = b; idx[q++] = b; idx[q++] = c2; idx[q++] = d2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('wet', new THREE.BufferAttribute(wet, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const tx = groundTextures();
    W.groundTex = tx;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: tx.alb, normalMap: tx.nrm, roughness: 0.96, metalness: 0 });
    m.normalScale.set(0.9, 0.9);
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float wet;\nvarying float vWet;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = wet;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWet;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.5, vWet);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, vWet);');
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  // ---------- sky ----------
  const skyFrag = `
    uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uHorizon; uniform float uClock;
    varying vec3 vDir;
    float h21(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
    float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,3.7); a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 zen = vec3(0.10, 0.27, 0.66);
      vec3 c = mix(uHorizon, zen, pow(clamp(h,0.,1.), 0.5));
      float sd = max(dot(d, uSun), 0.);
      c += uSunCol * (pow(sd, 6.)*0.12 + pow(sd, 60.)*0.35);
      c += uSunCol * smoothstep(0.99955, 0.9998, sd) * 30.0;
      // clouds
      vec2 uv = d.xz / (h + 0.12) * 1.1 + vec2(uClock*0.004, 0.);
      float cl = fbm(uv*1.3 + 3.0);
      float cov = smoothstep(0.52, 0.78, cl) * smoothstep(0.015, 0.2, h);
      vec3 cc = mix(vec3(0.82,0.84,0.88), vec3(1.0,0.97,0.92), smoothstep(0.55,0.9,cl)) * (0.85 + 0.5*pow(sd, 3.));
      c = mix(c, cc, cov*0.85);
      vec3 gnd = vec3(0.36, 0.31, 0.22);
      c = mix(c, mix(uHorizon, gnd, smoothstep(0., -0.25, h)), smoothstep(0.0, -0.02, h));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  W.buildSky = function (scene) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: W.sunDir }, uSunCol: { value: W.sunColor }, uHorizon: { value: W.horizon }, uClock: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m);
    mesh.frustumCulled = false; mesh.renderOrder = -10;
    scene.add(mesh);
    W.sky = mesh;
    return mesh;
  };

  // ---------- water ----------
  W.buildWater = function (scene, renderer) {
    const S = 9, N = 96;
    const g = new THREE.PlaneGeometry(2 * S, 2 * S, N, N);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, dep = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) dep[i] = -T.heightAt(p.getX(i), p.getZ(i));
    g.setAttribute('depth', new THREE.BufferAttribute(dep, 1));
    const rip = [];
    for (let i = 0; i < W.NR; i++) rip.push(new THREE.Vector4(0, 0, -100, 0));
    const hdr = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(512, 512, { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType });
    const uniforms = {
      uTime: { value: 0 }, uClock: { value: 0 }, uRip: { value: rip }, tRefl: { value: rt.texture }, uTexMat: { value: new THREE.Matrix4() },
      tNorm: { value: waterNormalTex() }, uSun: { value: W.sunDir }, uSunCol: { value: W.sunColor }, uHorizon: { value: W.horizon }
    };
    const m = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute float depth; varying vec3 vW; varying float vDepth;
        void main(){ vDepth = depth; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `
        #define NR ${W.NR}
        uniform float uTime, uClock; uniform vec4 uRip[NR]; uniform sampler2D tRefl, tNorm; uniform mat4 uTexMat;
        uniform vec3 uSun, uSunCol, uHorizon;
        varying vec3 vW; varying float vDepth;
        void main(){
          if (vDepth < 0.0) discard;
          vec2 p = vW.xz;
          vec3 n1 = texture2D(tNorm, p*0.19 + uClock*vec2(0.011,0.007)).xyz*2.-1.;
          vec3 n2 = texture2D(tNorm, p*0.43 - uClock*vec2(0.015,-0.012)).xyz*2.-1.;
          vec2 g = (n1.xy + n2.xy) * 0.022;
          for (int i=0;i<NR;i++){
            vec4 r = uRip[i]; float a = uTime - r.z;
            if (a <= 0.0 || a > 8.0 || r.w <= 0.0) continue;
            vec2 dv = p - r.xy; float d = length(dv) + 1e-4; float rf = 0.48*a + 0.04;
            float tail = 0.35 + 0.42*a;
            float env = r.w * exp(-a*0.5) * smoothstep(rf+0.1, rf-0.03, d) * smoothstep(rf-tail-0.25, rf-tail*0.35, d) / (1.0 + 1.8*d);
            g += dv/d * env * cos((d-rf)*27.0);
          }
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          float dist = length(cameraPosition - vW);
          float fr = 0.02 + 0.98*pow(1.0 - max(dot(N,V),0.0), 5.0);
          vec4 rc = uTexMat * vec4(vW.x, 0.0, vW.z, 1.0);
          vec2 uv = rc.xy/rc.w + N.xz * (0.5/(1.0+0.12*dist));
          vec3 refl = texture2D(tRefl, clamp(uv, 0.001, 0.999)).rgb;
          vec3 turb = mix(vec3(0.21,0.18,0.115), vec3(0.085,0.09,0.06), smoothstep(0.0,0.55,vDepth));
          float lit = 0.35 + 0.65*max(uSun.y,0.0);
          turb *= lit*1.6;
          float tb = 1.0 - exp(-vDepth*7.0);
          vec3 H = normalize(V + uSun);
          float sp = pow(max(dot(N,H),0.0), 700.0) * 60.0;
          float alpha = 1.0 - (1.0-fr)*(1.0-tb);
          vec3 c = (refl*fr + turb*(1.0-fr)*tb) / max(alpha, 1e-3) + uSunCol*sp;
          alpha *= smoothstep(0.0, 0.012, vDepth);
          gl_FragColor = vec4(c, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = T.WATER_Y;
    mesh.renderOrder = 5;
    scene.add(mesh);
    const vcam = new THREE.PerspectiveCamera();
    const rot = new THREE.Matrix4(), cp = new THREE.Vector3(), la = new THREE.Vector3(), up = new THREE.Vector3();
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.015)], noClip = [];
    let ripI = 0;
    W.water = {
      mesh, uniforms,
      setSize(w, h) { rt.setSize(Math.max(64, Math.floor(w * 0.6)), Math.max(64, Math.floor(h * 0.6))); },
      addRipple(x, z, t, amp) { rip[ripI].set(x, z, t, amp); ripI = (ripI + 1) % W.NR; },
      clearRipples() { for (const r of rip) r.set(0, 0, -100, 0); },
      renderReflection(scene, camera, hide) {
        cp.setFromMatrixPosition(camera.matrixWorld);
        if (cp.y < 0.05) return;
        rot.extractRotation(camera.matrixWorld);
        la.set(0, 0, -1).applyMatrix4(rot).add(cp);
        up.set(0, 1, 0).applyMatrix4(rot);
        vcam.position.set(cp.x, -cp.y, cp.z);
        vcam.up.set(up.x, -up.y, up.z);
        vcam.lookAt(la.x, -la.y, la.z);
        vcam.near = camera.near; vcam.far = camera.far;
        vcam.updateMatrixWorld();
        vcam.projectionMatrix.copy(camera.projectionMatrix);
        vcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
        uniforms.uTexMat.value.copy(bias).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
        mesh.visible = false;
        for (const o of hide) o.visible = false;
        renderer.clippingPlanes = clip;
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, vcam);
        renderer.setRenderTarget(null);
        renderer.clippingPlanes = noClip;
        mesh.visible = true;
        for (const o of hide) o.visible = true;
      }
    };
    return W.water;
  };

  // ---------- geometry accumulator ----------
  class Acc {
    constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.i = []; }
    addGeo(g, m, color, colorFn) {
      const base = this.p.length / 3, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
      const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), c = new THREE.Color();
      for (let k = 0; k < pa.count; k++) {
        v.fromBufferAttribute(pa, k).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
        const py = v.y;
        v.fromBufferAttribute(na, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
        c.copy(color); if (colorFn) colorFn(c, v, py);
        this.c.push(c.r, c.g, c.b);
        if (ua) this.uv.push(ua.getX(k), ua.getY(k)); else this.uv.push(0, 0);
      }
      if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(base + g.index.getX(k));
      else for (let k = 0; k < pa.count; k++) this.i.push(base + k);
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setIndex(this.i);
      return g;
    }
  }
  W.Acc = Acc;

  // ---------- grass ----------
  W.buildGrass = function (scene, clear) {
    const r = U.rng(4242);
    const P = [], C = [], I = [], Nn = [];
    const BL = 7;
    for (let b = 0; b < BL; b++) {
      const a = r() * Math.PI * 2, ox = (r() - 0.5) * 0.12, oz = (r() - 0.5) * 0.12, lean = 0.15 + r() * 0.45, hgt = 0.6 + r() * 0.4, w = 0.02 + r() * 0.012;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, base = P.length / 3;
      for (let k = 0; k < 3; k++) {
        const t = k / 2, cx = ox + dx * lean * t * t, cz = oz + dz * lean * t * t, y = hgt * t * (1 - 0.15 * t), ww = w * (1 - t * 0.6);
        const sh = 0.5 + 0.5 * t;
        if (k < 2) {
          P.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww); C.push(sh, sh, sh, sh, sh, sh); Nn.push(0, 1, 0, 0, 1, 0);
        } else { P.push(cx, y, cz); C.push(sh, sh, sh); Nn.push(0, 1, 0); }
      }
      I.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const uni = { uClock: { value: 0 } };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uClock = uni.uClock;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uClock;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
          float ph = uClock*1.6 + ip.x*0.31 + ip.z*0.23;
          float sw = (sin(ph) + 0.5*sin(ph*2.3+1.7)) * 0.07 * transformed.y * transformed.y;
          transformed.x += sw; transformed.z += sw*0.5;
          #endif`);
    };
    const mats = [], cols = [];
    const dry = [col(0xc9b06a), col(0xb89a58), col(0xd8c684), col(0xa58d55)], green = col(0x7c8a3f), c = new THREE.Color();
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), pv = new THREE.Vector3();
    const tries = 260000;
    for (let k = 0; k < tries; k++) {
      const rad = 4 + 86 * Math.pow(r(), 0.8), a = r() * Math.PI * 2, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const d = T.pondD(x, z);
      if (d < 1.07) continue;
      const h = T.heightAt(x, z);
      const patch = U.fbm2(x / 6 + 4, z / 6 + 9, 3, 77);
      let dens = U.sstep(-0.35, 0.3, patch) * (0.25 + 0.75 * U.sstep(1.5, 3.2, d)) * (1 - 0.8 * U.sstep(30, 90, rad));
      let shore = U.sstep(1.07, 1.12, d) * U.sstep(1.42, 1.2, d) * U.sstep(-0.1, 0.35, U.vnoise2(a * 2.2, 3.3, 5));
      let ok = 1;
      for (const cz of clear) { const dd = Math.hypot(x - cz.x, z - cz.z); if (dd < cz.r) { ok = U.sstep(cz.r * 0.55, cz.r, dd) * 0.35; shore = 0; break; } }
      dens = Math.max(dens * ok, shore * 0.9);
      if (r() > dens) continue;
      const tall = shore > 0.3 ? 1.5 : 1;
      const sc = (0.28 + 0.5 * r() * r() + 0.25 * U.sstep(0, 0.5, patch)) * tall;
      e.set((r() - 0.5) * 0.2, r() * 6.283, (r() - 0.5) * 0.2);
      q.setFromEuler(e); pv.set(x, h - 0.02, z); s.set(sc * (0.8 + r() * 0.8), sc, sc * (0.8 + r() * 0.8));
      M.compose(pv, q, s); mats.push(M.clone());
      c.copy(dry[(r() * 4) | 0]).lerp(green, Math.max(shore * 0.8, 0.5 * U.sstep(2.4, 1.2, d) * r()));
      c.multiplyScalar(0.8 + 0.35 * r());
      cols.push(c.clone());
    }
    const im = new THREE.InstancedMesh(g, m, mats.length);
    for (let k = 0; k < mats.length; k++) { im.setMatrixAt(k, mats[k]); im.setColorAt(k, cols[k]); }
    im.receiveShadow = true; im.frustumCulled = false;
    scene.add(im);
    W.grass = { mesh: im, uni };
    return im;
  };

  // ---------- trees ----------
  function leafTexture() {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), r = U.rng(31);
    ctx.clearRect(0, 0, S, S);
    for (let k = 0; k < 2600; k++) {
      const x = r() * S, y = r() * S, a = r() * 6.283, l = 5 + r() * 7, w = 1.6 + r() * 1.6;
      const g = 62 + r() * 58, rr = g * (0.74 + r() * 0.22), b = g * (0.34 + r() * 0.18);
      ctx.fillStyle = `rgb(${rr | 0},${g | 0},${b | 0})`;
      for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
        ctx.beginPath(); ctx.ellipse(x + ox, y + oy, l, w, a, 0, 6.283); ctx.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function acacia(seed, Ht, wood, leaves) {
    const r = U.rng(seed), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const bark = col(0x5c4f41), white = new THREE.Color(1, 1, 1);
    const pads = [];
    for (let k = 0; k < 4; k++) {
      const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.22 * U.vnoise3(v.x * 1.7 + k * 9, v.y * 1.7, v.z * 1.7, 300 + k)); p.setXYZ(i, v.x, v.y, v.z); }
      pads.push(g);
    }
    // one continuous tapered tube per limb
    function tubeLimb(pts, rads) {
      const n = 7, base = wood.p.length / 3, tint = 0.8 + r() * 0.3;
      const t = new THREE.Vector3(), nrm = new THREE.Vector3(1, 0, 0), bin = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i < pts.length; i++) {
        t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
        nrm.addScaledVector(t, -nrm.dot(t)); if (nrm.lengthSq() < 1e-6) nrm.set(0, 0, 1).addScaledVector(t, -t.z); nrm.normalize();
        bin.crossVectors(t, nrm);
        for (let j = 0; j < n; j++) {
          const a = j / n * 6.2832, cx = Math.cos(a), sx = Math.sin(a);
          v.set(0, 0, 0).addScaledVector(nrm, cx).addScaledVector(bin, sx);
          wood.n.push(v.x, v.y, v.z);
          const rr = rads[i] * (1 + 0.12 * Math.sin(j * 2.1 + i * 1.3));
          wood.p.push(pts[i].x + v.x * rr, pts[i].y + v.y * rr, pts[i].z + v.z * rr);
          const sh = tint * (0.85 + 0.3 * U.ihash(i, j, 7));
          wood.c.push(bark.r * sh, bark.g * sh, bark.b * sh); wood.uv.push(0, 0);
        }
      }
      for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) {
        const a = base + i * n + j, b = base + i * n + (j + 1) % n, c = a + n, d = b + n;
        wood.i.push(a, b, c, b, d, c);
      }
    }
    function leafPad(p, rad) {
      const sx = rad * (0.8 + r() * 0.5), sz = rad * (0.8 + r() * 0.5), sy = rad * (0.22 + r() * 0.12);
      M.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3)), new THREE.Vector3(sx, sy, sz));
      const tint = 0.75 + r() * 0.4;
      leaves.addGeo(pads[(r() * 4) | 0], M, white, (c, nrm) => c.multiplyScalar(tint * (0.55 + 0.45 * U.sstep(-0.6, 0.6, nrm.y))));
    }
    function limb(p, dir, len, rad, depth) {
      let a = p.clone(), d = dir.clone();
      const steps = 4, pts = [a.clone().addScaledVector(d, -rad * 1.5)], rads = [rad * (depth === 0 ? 1.5 : 1.05)];
      for (let k = 0; k < steps; k++) {
        d.x += (r() - 0.5) * 0.3; d.z += (r() - 0.5) * 0.3; d.y += depth > 0 ? 0.04 : 0; d.normalize();
        a = a.clone().addScaledVector(d, len / steps);
        pts.push(a); rads.push(rad * (1 - 0.36 * (k + 1) / steps));
      }
      tubeLimb(pts, rads);
      if (depth >= 3 || a.y > Ht * 0.97) {
        leafPad(a.clone().add(new THREE.Vector3(0, 0.15, 0)), Ht * (0.19 + r() * 0.07));
        leafPad(a.clone().add(new THREE.Vector3((r() - 0.5) * Ht * 0.25, 0.25 + r() * 0.3, (r() - 0.5) * Ht * 0.25)), Ht * (0.1 + r() * 0.06));
        return;
      }
      const nb = depth === 0 ? 3 + ((r() * 2) | 0) : 2 + ((r() * 1.6) | 0), a0 = r() * 6.283;
      for (let k = 0; k < nb; k++) {
        const ang = a0 + k * 6.283 / nb + (r() - 0.5) * 0.7, spread = depth === 0 ? 0.75 + r() * 0.3 : 0.9 + r() * 0.5;
        const nd = new THREE.Vector3(Math.cos(ang) * spread, 0.75 - depth * 0.17 + r() * 0.2, Math.sin(ang) * spread).normalize();
        nd.lerp(d, 0.25).normalize();
        limb(a, nd, len * (0.72 + r() * 0.15), rad * 0.6, depth + 1);
      }
      if (depth >= 2) leafPad(a.clone().add(new THREE.Vector3(0, 0.3, 0)), Ht * 0.18);
    }
    limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3).normalize(), Ht * 0.47, Ht * 0.035, 0);
  }
  W.buildTrees = function (scene) {
    const leafTex = leafTexture();
    const woodM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const leafM = new THREE.MeshStandardMaterial({ vertexColors: true, map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
    const depthM = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.5 });
    const spots = [[25, 11, 7.5, 1], [17, -15, 6.5, 2], [33, -7, 8, 3], [-9, -24, 7, 4], [27, 22, 6.5, 5], [-30, 18, 7.5, 6], [6, 30, 7, 7], [-26, -12, 6.5, 8]];
    const r = U.rng(606);
    for (let k = 0; k < 46; k++) {
      const rad = 48 + r() * 260, a = r() * 6.283;
      spots.push([Math.cos(a) * rad, Math.sin(a) * rad, 5.5 + r() * 4, 20 + k]);
    }
    const group = new THREE.Group();
    const protoW = [], protoL = [];
    for (let k = 0; k < 6; k++) {
      const w = new Acc(), l = new Acc();
      acacia(1000 + k * 7, 7, w, l);
      const lg = l.build(), ua = lg.attributes.uv;
      for (let i = 0; i < ua.count; i++) ua.setXY(i, ua.getX(i) * 5, ua.getY(i) * 3);
      protoW.push(w.build()); protoL.push(lg);
    }
    spots.forEach((s, k) => {
      const pi = k < 8 ? k % 6 : (r() * 6) | 0, sc = s[2] / 7;
      const y = T.heightAt(s[0], s[1]);
      const wm = new THREE.Mesh(protoW[pi], woodM), lm = new THREE.Mesh(protoL[pi], leafM);
      for (const m of [wm, lm]) {
        m.position.set(s[0], y, s[1]); m.rotation.y = s[3] * 1.7; m.scale.set(sc * (0.9 + r() * 0.3), sc, sc * (0.9 + r() * 0.3));
        const near = Math.hypot(s[0], s[1]) < 60;
        m.castShadow = near; m.receiveShadow = near;
        group.add(m);
      }
      lm.customDepthMaterial = depthM;
    });
    // low shrubs
    const shrub = new Acc(), white = new THREE.Color(1, 1, 1), ico = new THREE.IcosahedronGeometry(1, 2), M = new THREE.Matrix4();
    const places = [[13, 9, 1.2], [-3, -12, 1.4], [-13, -6, 1.1], [10, -13, 1.0], [-12, 13, 1.3], [24, -1, 1.5], [1, 15, 1.0]];
    for (let k = 0; k < 40; k++) { const rad = 30 + r() * 120, a = r() * 6.283; places.push([Math.cos(a) * rad, Math.sin(a) * rad, 0.9 + r() * 1.2]); }
    for (const p of places) {
      const y = T.heightAt(p[0], p[1]);
      for (let k = 0; k < 5; k++) {
        const s = p[2] * (0.4 + r() * 0.45), tint = 0.5 + r() * 0.3;
        M.compose(new THREE.Vector3(p[0] + (r() - 0.5) * p[2] * 1.3, y + s * 0.45, p[1] + (r() - 0.5) * p[2] * 1.3),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(r(), r() * 6, r())), new THREE.Vector3(s, s * 0.7, s));
        shrub.addGeo(ico, M, white, (c, nrm) => c.multiplyScalar(tint * (0.55 + 0.45 * U.sstep(-0.6, 0.6, nrm.y))));
      }
    }
    const sg = shrub.build(), sua = sg.attributes.uv;
    for (let i = 0; i < sua.count; i++) sua.setXY(i, sua.getX(i) * 4, sua.getY(i) * 3);
    const sm = new THREE.Mesh(sg, leafM);
    sm.castShadow = true; sm.receiveShadow = true; sm.customDepthMaterial = depthM;
    group.add(sm);
    scene.add(group);
    return group;
  };

  // ---------- rocks ----------
  W.buildRocks = function (scene, clear) {
    const acc = new Acc(), r = U.rng(909), M = new THREE.Matrix4();
    const base = col(0x8a7f70);
    const spots = [[-4.6, 4.9, 0.55], [-5.3, 4.2, 0.3], [-3.9, 5.6, 0.25], [-2.2, -6.4, 0.5], [-3.0, -6.0, 0.28], [3.6, 6.1, 0.3], [-6.6, -1.5, 0.4], [-7.0, -0.8, 0.22], [1.5, -6.9, 0.2]];
    for (let k = 0; k < 60; k++) {
      const rad = 7.5 + r() * 40, a = r() * 6.283, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      let ok = true;
      for (const c of clear) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.6) ok = false;
      if (ok) spots.push([x, z, 0.1 + r() * r() * 0.5]);
    }
    for (const s of spots) {
      const g = new THREE.SphereGeometry(1, 18, 12), p = g.attributes.position, v = new THREE.Vector3(), sd = (r() * 1000) | 0;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = 1 + 0.28 * U.vnoise3(v.x * 1.3 + 5, v.y * 1.3, v.z * 1.3, sd) + 0.08 * U.vnoise3(v.x * 4, v.y * 4, v.z * 4, sd + 9);
        v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      const y = T.heightAt(s[0], s[1]), sc = s[2];
      M.compose(new THREE.Vector3(s[0], y + sc * 0.18, s[1]), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.45 + r() * 0.25, (r() - 0.5) * 0.3, r() * 6)),
        new THREE.Vector3(sc * (0.9 + r() * 0.6), sc * (0.9 + r() * 0.5), sc * (0.55 + r() * 0.25)));
      const tint = 0.75 + r() * 0.4;
      acc.addGeo(g, M, base, (c, nrm) => c.multiplyScalar(tint * (0.7 + 0.3 * U.sstep(-0.5, 0.8, nrm.y))));
    }
    const rg = acc.build(), rua = rg.attributes.uv;
    for (let i = 0; i < rua.count; i++) rua.setXY(i, rua.getX(i) * 3, rua.getY(i) * 2);
    const rm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, map: W.groundTex.alb, normalMap: W.groundTex.nrm });
    rm.normalScale.set(1.6, 1.6);
    const m = new THREE.Mesh(rg, rm);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  return W;
})();
