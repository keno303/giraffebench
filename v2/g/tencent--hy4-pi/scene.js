/* Giraffes at a waterhole - everything procedural, no external assets.
   Requires three.min.js (r128) loaded as a classic script. */
(function (global) {
  'use strict';
  var THREE = global.THREE || (typeof require !== 'undefined' ? require('./three.min.js') : null);
  if (!THREE) return;

  var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var smooth = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var mix3 = function (a, b, t) { return V3(lerp(a.x,b.x,t), lerp(a.y,b.y,t), lerp(a.z,b.z,t)); };
  function rng(seed) { var s = seed >>> 0; return function () { s += 0x6D2B79F5; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function fract(x) { return x - Math.floor(x); }
  function n2(x, z) { return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453); }
  function vnoise(x, z) {
    var ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    var a = n2(ix, iz), b = n2(ix + 1, iz), c = n2(ix, iz + 1), d = n2(ix + 1, iz + 1);
    return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
  }

  /* ------------------------------------------------------------------ terrain */
  var WATER_Y = -0.35;
  function bowl(r) { return 1 - smooth(1.5, 9.0, r); }
  function terrainHeight(x, z) {
    var r = Math.sqrt(x * x + (z * 1.12) * (z * 1.12));
    var und = 0.34 * Math.sin(x * 0.31 + 0.8) * Math.cos(z * 0.27 - 0.4)
            + 0.20 * Math.sin(x * 0.62 + z * 0.43)
            + 0.10 * Math.cos(x * 1.15 - z * 0.9);
    var land = und * (0.40 + 0.60 * smooth(4, 11, r));
    return 0.35 + land - 2.0 * bowl(r);
  }
  function groundNormal(x, z) {
    var e = 0.15;
    var dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
    var dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
    return V3(-dx / (2 * e), 1, -dz / (2 * e)).normalize();
  }

  /* ------------------------------------------------------------------ splines */
  // Catmull-Rom through Vector3 points with explicit endpoint tangents.
  function Spline(points, tStart, tEnd) {
    this.p = points;
    this.p0 = points[0].clone().sub(tStart.clone().normalize().multiplyScalar(points[0].distanceTo(points[1])));
    this.pn = points[points.length - 1].clone().add(tEnd.clone().normalize().multiplyScalar(points[points.length - 2].distanceTo(points[points.length - 1])));
    this.n = points.length - 1;
  }
  Spline.prototype.at = function (u) {
    u = clamp(u, 0, 1) * this.n;
    var i = Math.min(Math.floor(u), this.n - 1), t = u - i, p = this.p;
    var a = i === 0 ? this.p0 : p[i - 1], b = p[i], c = p[i + 1];
    var d = i + 1 >= this.n ? this.pn : p[i + 2];
    var t2 = t * t, t3 = t2 * t;
    return V3(
      0.5 * (2*b.x + (-a.x+c.x)*t + (2*a.x-5*b.x+4*c.x-d.x)*t2 + (-a.x+3*b.x-3*c.x+d.x)*t3),
      0.5 * (2*b.y + (-a.y+c.y)*t + (2*a.y-5*b.y+4*c.y-d.y)*t2 + (-a.y+3*b.y-3*c.y+d.y)*t3),
      0.5 * (2*b.z + (-a.z+c.z)*t + (2*a.z-5*b.z+4*c.z-d.z)*t2 + (-a.z+3*b.z-3*c.z+d.z)*t3)
    );
  };
  Spline.prototype.tangent = function (u) {
    var a = this.at(u - 0.0015), b = this.at(u + 0.0015);
    return b.sub(a).normalize();
  };
  Spline.prototype.length = function (steps) {
    steps = steps || 240; var L = 0, prev = this.at(0);
    for (var i = 1; i <= steps; i++) { var q = this.at(i / steps); L += q.distanceTo(prev); prev = q; }
    return L;
  };

  var APPROACH = new Spline([
    V3(-17.0, 0, -1.5), V3(-13.6, 0, -1.25), V3(-10.2, 0, -0.9), V3(-7.8, 0, -0.6)
  ], V3(1, 0, 0.05), V3(1, 0, 0.05));
  var DEPART = new Spline([
    V3(-7.8, 0, -0.6), V3(-6.95, 0, 0.05), V3(-7.4, 0, 1.9), V3(-10.5, 0, 3.6),
    V3(-14.5, 0, 4.8), V3(-20.0, 0, 4.4), V3(-23.0, 0, 1.0), V3(-22.5, 0, -1.9),
    V3(-20.3, 0, -1.7), V3(-17.0, 0, -1.5)
  ], V3(1, 0, 0.1), V3(1, 0, 0.05));

  var LOOP_T = 19.5;
  var T_APPROACH = 4.3, T_DRINK = 8.8;
  function motherState(t) {
    if (t < T_APPROACH) {
      var u = smooth(0, T_APPROACH, t) * 0.12 + (t / T_APPROACH) * 0.88; // near constant speed
      var p = APPROACH.at(u), tg = APPROACH.tangent(u);
      return { p: p, f: tg, speed: 1 };
    }
    if (t < T_DRINK) {
      return { p: APPROACH.at(1).clone(), f: APPROACH.tangent(1), speed: 0, drinking: true };
    }
    var u2 = smooth(T_DRINK, T_DRINK + 0.7, t) * 0.06 + ((t - T_DRINK) / (LOOP_T - T_DRINK)) * 0.94;
    var p2 = DEPART.at(u2), tg2 = DEPART.tangent(u2);
    return { p: p2, f: tg2, speed: 1 };
  }
  function headingYaw(f) { return Math.atan2(-f.z, f.x); }

  /* ------------------------------------------------------------------ coat shader */
  var COAT_VERT = 'varying vec3 vPP;\nuniform mat4 uPatMat;\n';
  var COAT_FUNCS = [
    'uniform float uPScale; uniform vec3 uBase; uniform vec3 uPatch; uniform float uSeed;',
    'uniform float uCover; uniform float uLegY; varying vec3 vPP;',
    'float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7)))*43758.5453); }',
    'vec3 h33(vec3 p){ return vec3(h31(p), h31(p+vec3(19.3,7.1,3.7)), h31(p+vec3(5.7,31.3,17.9))); }',
    'float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
    ' float a=h31(i), b=h31(i+vec3(1,0,0)), c=h31(i+vec3(0,1,0)), d=h31(i+vec3(1,1,0));',
    ' float e=h31(i+vec3(0,0,1)), g=h31(i+vec3(1,0,1)), j=h31(i+vec3(0,1,1)), k=h31(i+vec3(1,1,1));',
    ' return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(j,k,f.x),f.y), f.z); }',
    'float worley(vec3 p, out float cr){ vec3 ip=floor(p), fp=fract(p); float d=9.0; cr=0.0;',
    ' for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){',
    '  vec3 g=vec3(float(i),float(j),float(k)); vec3 h=h33(ip+g+vec3(uSeed));',
    '  vec3 c=g+0.5+0.62*(h-0.5); float dd=length(c-fp);',
    '  if(dd<d){ d=dd; cr=h.z; } } return d; }'
  ].join('\n');
  var COAT_MAIN = [
    ' float leg = smoothstep(uLegY, uLegY+0.85, vPP.y);',
    ' float sc = uPScale * mix(1.75, 1.0, leg);',
    ' vec3 q = vPP*sc;',
    ' vec3 w = vec3(vn(q*0.55+11.0), vn(q*0.55+29.0), vn(q*0.55+47.0))-0.5;',
    ' q += w*0.22;',
    ' float cr; float d = worley(q, cr);',
    ' float ragged = (vn(q*3.1+7.0)-0.5)*0.038;',
    ' float radius = mix(0.39, 0.52, cr);',
    ' float m = 1.0 - smoothstep(radius-0.030, radius+0.026, d + ragged);',
    ' m *= step(1.0-uCover, cr);',
    ' float halo = (1.0-smoothstep(radius+0.035, radius+0.15, d)) * (1.0-m) * 0.35;',
    ' float grain = vn(vPP*46.0) * 0.10 + 0.95;',
    ' vec3 col = mix(uBase*(1.0+halo*0.22), uPatch*(0.82+0.36*vn(vPP*7.0)), m);',
    ' col *= grain;',
    ' col = mix(mix(uBase, col, 0.42+mix(0.10,0.58,leg)), col, leg);',
    ' diffuseColor.rgb = col;'
  ].join('\n');

  function coatMaterial(cfg) {
    var m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0.0 });
    m.onBeforeCompile = function (shader) {
      shader.uniforms.uPatMat = { value: cfg.patMat };
      shader.uniforms.uPScale = { value: cfg.pat.scale };
      shader.uniforms.uBase = { value: new THREE.Color().setRGB(cfg.pat.base[0], cfg.pat.base[1], cfg.pat.base[2]) };
      shader.uniforms.uPatch = { value: new THREE.Color().setRGB(cfg.pat.patch[0], cfg.pat.patch[1], cfg.pat.patch[2]) };
      shader.uniforms.uSeed = { value: cfg.pat.seed };
      shader.uniforms.uCover = { value: cfg.pat.cover };
      shader.uniforms.uLegY = { value: cfg.pat.legY };
      shader.vertexShader = COAT_VERT + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vPP = (uPatMat * modelMatrix * vec4(transformed,1.0)).xyz;'
      );
      shader.fragmentShader = COAT_FUNCS + '\n'
        + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + COAT_MAIN);
    };
    m.customProgramCacheKey = function () { return 'coat-v4'; };
    return m;
  }

  /* ------------------------------------------------------------------ mesh helpers */
  function segMesh(rTop, rBot, len, mat, radial) {
    var g = new THREE.CylinderGeometry(rTop, rBot, len, radial || 12, 1);
    g.translate(0, -len / 2, 0);
    var m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    return m;
  }
  function ball(rx, ry, rz, mat, sx, sy, sz) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
    m.scale.set(rx, ry, rz);
    if (sx !== undefined) m.position.set(sx, sy, sz);
    m.castShadow = true;
    return m;
  }
  function torsoGeometry(L, ry, rz, hump) {
    var NU = 30, NV = 22, pos = [], idx = [], uv = [];
    for (var i = 0; i <= NU; i++) {
      var u = i / NU, x = (u - 0.5) * L;
      var sh = Math.pow(Math.max(Math.sin(Math.PI * u), 0.0001), 0.42);
      var hp = 1 + hump * Math.exp(-Math.pow((u - 0.70) / 0.17, 2));
      var ryI = ry * sh * hp, rzI = rz * sh * (1 + 0.05 * Math.exp(-Math.pow((u - 0.72) / 0.2, 2)));
      var cy = ry * (0.10 * Math.exp(-Math.pow((u - 0.70) / 0.22, 2)) - 0.03);
      for (var j = 0; j <= NV; j++) {
        var a = j / NV * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        var y = cy + ryI * ca * (ca < 0 ? 0.90 : 1.0);
        var z = rzI * sa * (1 - 0.06 * Math.exp(-Math.pow((u - 0.15) / 0.15, 2)));
        pos.push(x, y, z); uv.push(u, j / NV);
      }
    }
    for (var i2 = 0; i2 < NU; i2++) for (var j2 = 0; j2 < NV; j2++) {
      var a0 = i2 * (NV + 1) + j2, b0 = a0 + NV + 1;
      idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function maneGeometry(rad, len, count, seed) {
    var r = rng(seed), pos = [], idx = [], k = 0;
    for (var i = 0; i < count; i++) {
      var y = len * (i + 0.5) / count;
      var h = rad * (0.32 + 0.26 * r()), w = rad * (0.18 + 0.11 * r());
      var x = -rad * 0.94;
      var p = [x, y - w, -w * 0.6, x, y + w, -w * 0.6, x, y + w, w * 0.6,
               x, y - w, -w * 0.6, x, y + w, w * 0.6, x, y - w, w * 0.6,
               x - h, y, 0.0];
      for (var q = 0; q < p.length; q++) pos.push(p[q]);
      idx.push(k, k+1, k+6, k+1, k+2, k+6, k+2, k+3, k+6, k+3, k+4, k+6, k+4, k+5, k+6, k+5, k, k+6);
      k += 7;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /* ------------------------------------------------- two genuinely different anatomies */
  // All numbers are absolute metres. The calf is NOT a scaled adult: its neck is
  // relatively shorter, head/eyes relatively larger, torso rounder, legs relatively
  // longer and thinner, ossicones shorter, and it has its own spot pattern.
  var ADULT = {
    bodyLen: 2.55, bodyRY: 0.86, bodyRZ: 0.63, hump: 0.16,
    centerY: 2.72, legAttachY: -0.44, frontX: 0.86, hindX: 0.88, legZ: 0.46,
    upper: 1.26, lower: 1.16, radUpper: 0.23, radLower: 0.145, hoofH: 0.19, hoofW: 0.15,
    neckSegs: 7, neckLen: 0.31, neckR0: 0.33, neckR1: 0.205,
    headLen: 0.62, headR: 0.245, muzzleLen: 0.34, muzzleR: 0.20,
    earLen: 0.25, ossiLen: 0.22, eyeR: 0.075,
    tailLen: 0.95, stride: 2.05, stance: 0.64,
    pat: { seed: 13.7, scale: 3.0, base: [0.46, 0.35, 0.21], patch: [0.115, 0.046, 0.019],
           cover: 0.88, legY: -1.35 }
  };
  var CALF = {
    bodyLen: 1.18, bodyRY: 0.50, bodyRZ: 0.40, hump: 0.07,
    centerY: 1.38, legAttachY: -0.21, frontX: 0.38, hindX: 0.40, legZ: 0.29,
    upper: 0.63, lower: 0.61, radUpper: 0.125, radLower: 0.087, hoofH: 0.115, hoofW: 0.095,
    neckSegs: 5, neckLen: 0.175, neckR0: 0.215, neckR1: 0.175,
    headLen: 0.44, headR: 0.195, muzzleLen: 0.22, muzzleR: 0.155,
    earLen: 0.17, ossiLen: 0.10, eyeR: 0.068,
    tailLen: 0.46, stride: 1.25, stance: 0.62,
    pat: { seed: 47.3, scale: 5.0, base: [0.55, 0.44, 0.29], patch: [0.20, 0.093, 0.043],
           cover: 0.84, legY: -0.62 }
  };

  function buildGiraffe(cfg, isCalf) {
    cfg.patMat = new THREE.Matrix4();
    var coat = coatMaterial(cfg);
    var light = new THREE.MeshStandardMaterial({ color: isCalf ? 0x9c8161 : 0x8d7356, roughness: 0.95 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.85 });
    var dark2 = new THREE.MeshStandardMaterial({ color: 0x241a15, roughness: 0.7 });
    var eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b110c, roughness: 0.18, metalness: 0.05 });
    var hornMat = new THREE.MeshStandardMaterial({ color: 0x8d7355, roughness: 0.9 });

    var root = new THREE.Object3D();
    var body = new THREE.Object3D(); root.add(body);
    var torso = new THREE.Mesh(torsoGeometry(cfg.bodyLen, cfg.bodyRY, cfg.bodyRZ, cfg.hump), coat);
    torso.castShadow = true; body.add(torso);
    // chest / shoulder musculature and rump smoothing
    var chest = ball(cfg.bodyRY * 0.68, cfg.bodyRY * 0.80, cfg.bodyRZ * 0.88, coat,
                     cfg.frontX * 0.72, -0.04, 0);
    body.add(chest);
    var rump = ball(cfg.bodyRY * 0.70, cfg.bodyRY * 0.76, cfg.bodyRZ * 0.88, coat,
                    -cfg.hindX * 0.72 - 0.02, -0.02, 0);
    body.add(rump);

    /* ---- articulated neck (vertebral chain) ---- */
    var neck = new THREE.Object3D();
    neck.position.set(cfg.frontX * 0.96, cfg.bodyRY * 0.62, 0);
    body.add(neck);
    var pivots = [], rest = [];
    var n0 = -0.52;
    for (var i = 0; i < cfg.neckSegs; i++) {
      var pv = new THREE.Object3D();
      if (i === 0) { pv.position.set(0, 0, 0); pv.rotation.z = n0; }
      else { pv.position.set(0, cfg.neckLen, 0); pv.rotation.z = 0.035; }
      if (i === 0) neck.add(pv); else pivots[i - 1].add(pv);
      pivots.push(pv); rest.push(pv.rotation.z);
      var f = i / (cfg.neckSegs - 1);
      var r0 = lerp(cfg.neckR0, cfg.neckR1, f);
      var r1 = lerp(cfg.neckR0, cfg.neckR1, (i + 1) / (cfg.neckSegs - 1));
      pv.add(segUp(r1, r0, cfg.neckLen, coat, 14));
      // segUp builds an upward (+Y) tapered cylinder from the pivot
      var sphereJoint = ball(r0 * 1.01, r0 * 0.85, r0 * 1.01, coat);
      pv.add(sphereJoint);
      var mane = new THREE.Mesh(maneGeometry(r0, cfg.neckLen, Math.max(4, Math.round(cfg.neckLen * 32)), 91 + i * 7), dark);
      mane.castShadow = true; pv.add(mane);
    }
    var tip = new THREE.Object3D(); tip.position.set(0, cfg.neckLen, 0);
    pivots[cfg.neckSegs - 1].add(tip);
    var head = new THREE.Object3D(); tip.add(head);
    var skull = ball(cfg.headLen * 0.62, cfg.headR, cfg.headR * 0.92, coat, cfg.headLen * 0.16, 0, 0);
    head.add(skull);
    var muzzle = ball(cfg.muzzleLen, cfg.muzzleR, cfg.muzzleR * 0.92, light,
                      cfg.headLen * 0.42 + cfg.muzzleLen * 0.52, -cfg.headR * 0.18, 0);
    head.add(muzzle);
    var jaw = ball(cfg.muzzleLen * 0.86, cfg.muzzleR * 0.42, cfg.muzzleR * 0.82, light,
                   cfg.headLen * 0.42 + cfg.muzzleLen * 0.52, -cfg.headR * 0.62, 0);
    head.add(jaw);
    var mouthTip = new THREE.Object3D();
    mouthTip.position.set(cfg.headLen * 0.42 + cfg.muzzleLen * 1.12, -cfg.headR * 0.35, 0);
    head.add(mouthTip);
    // nostrils
    for (var s = -1; s <= 1; s += 2) {
      var nos = ball(cfg.muzzleR * 0.20, cfg.muzzleR * 0.13, cfg.muzzleR * 0.16, dark2,
                     cfg.headLen * 0.42 + cfg.muzzleLen * 1.02, cfg.headR * 0.02, s * cfg.muzzleR * 0.55);
      head.add(nos);
      // eyes on the sides of the skull
      var eye = ball(cfg.eyeR * 0.92, cfg.eyeR, cfg.eyeR * 0.55, eyeMat,
                     cfg.headLen * 0.24, cfg.headR * 0.24, s * cfg.headR * 0.90);
      head.add(eye);
      var rim = ball(cfg.eyeR * 1.28, cfg.eyeR * 1.22, cfg.eyeR * 0.35, dark,
                     cfg.headLen * 0.24, cfg.headR * 0.24, s * cfg.headR * 0.84);
      head.add(rim);
      var eye2 = ball(cfg.eyeR * 0.92, cfg.eyeR, cfg.eyeR * 0.55, eyeMat,
                      cfg.headLen * 0.24, cfg.headR * 0.24, s * cfg.headR * 0.94);
      head.add(eye2);
      for (var l = 0; l < 4; l++) {
        var lash = new THREE.Mesh(new THREE.ConeGeometry(cfg.eyeR * 0.10, cfg.eyeR * 0.9, 4), dark2);
        lash.position.set(cfg.headLen * 0.24 + (l - 1.5) * cfg.eyeR * 0.42,
                          cfg.headR * 0.24 + cfg.eyeR * 0.75, s * cfg.headR * 0.94);
        lash.rotation.z = -0.5 + l * 0.16; head.add(lash);
      }
      // ears: flattened leaf shapes, slightly back and out
      var ear = ball(cfg.earLen * 0.62, cfg.earLen * 0.32, cfg.earLen * 0.10, coat,
                     -cfg.headLen * 0.02, cfg.headR * 0.62, s * (cfg.headR * 0.95 + cfg.earLen * 0.42));
      ear.rotation.z = 0.35 * s; ear.rotation.x = -0.38 * s;
      head.add(ear);
      var earIn = ball(cfg.earLen * 0.40, cfg.earLen * 0.19, cfg.earLen * 0.045,
                       new THREE.MeshStandardMaterial({ color: 0x6d4d38, roughness: 0.95 }),
                       -cfg.headLen * 0.02, cfg.headR * 0.62, s * (cfg.headR * 0.95 + cfg.earLen * 0.46));
      earIn.rotation.z = 0.35 * s; earIn.rotation.x = -0.38 * s;
      head.add(earIn);
      // ossicones with dark rounded caps
      var ox = cfg.headLen * 0.14, oz = s * cfg.headR * 0.46;
      var oss = segUpHorn(cfg.ossiLen * 0.13, cfg.ossiLen * 0.15, cfg.ossiLen, hornMat);
      oss.position.set(ox, cfg.headR * 0.88, oz); oss.rotation.z = -0.12 * s;
      head.add(oss);
      var cap = ball(cfg.ossiLen * 0.20, cfg.ossiLen * 0.19, cfg.ossiLen * 0.20, dark2,
                     ox + 0.03 * s, cfg.headR * 0.88 + cfg.ossiLen, oz);
      head.add(cap);
      if (isCalf) { // newborn ossicones carry a tuft of black hair
        var tuft = ball(cfg.ossiLen * 0.16, cfg.ossiLen * 0.42, cfg.ossiLen * 0.16, dark2,
                        ox + 0.03 * s, cfg.headR * 0.88 + cfg.ossiLen * 1.32, oz);
        head.add(tuft);
      }
    }

    /* ---- articulated legs with 2-bone IK ---- */
    var legs = [];
    var offsets = [0, 0.5, 0.04, 0.54]; // pacing gait: left pair, then right pair
    var idx = 0;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (fb) {
      var front = fb[0] > 0, side = fb[1];
      var lr = new THREE.Object3D();
      lr.position.set(front ? cfg.frontX : -cfg.hindX, cfg.legAttachY, side * cfg.legZ);
      body.add(lr);
      var upper = new THREE.Object3D(); lr.add(upper);
      upper.add(segMesh(cfg.radUpper, cfg.radUpper * 0.80, cfg.upper, coat, 12));
      var shoulder = ball(cfg.radUpper * 1.32, cfg.radUpper * 1.32, cfg.radUpper * 1.32, coat);
      lr.add(shoulder);
      var knee = new THREE.Object3D(); knee.position.set(0, -cfg.upper, 0); upper.add(knee);
      knee.add(ball(cfg.radLower * 1.30, cfg.radLower * 1.22, cfg.radLower * 1.30, coat));
      knee.add(segMesh(cfg.radLower, cfg.radLower * 0.70, cfg.lower, coat, 12));
      var ankle = new THREE.Object3D(); ankle.position.set(0, -cfg.lower, 0); knee.add(ankle);
      ankle.add(ball(cfg.radLower * 0.92, cfg.radLower * 0.86, cfg.radLower * 0.92, dark));
      for (var ti = -1; ti <= 1; ti += 2) {
        var toe = ball(cfg.hoofW * 0.62, cfg.hoofH * 0.56, cfg.hoofW * 0.46, dark2,
                       cfg.hoofW * 0.30, -cfg.hoofH * 0.48, ti * cfg.hoofW * 0.56);
        ankle.add(toe);
      }
      legs.push({
        root: lr, upper: upper, knee: knee, ankle: ankle, front: front, side: side,
        L1: cfg.upper, L2: cfg.lower, off: offsets[idx++],
        plant: V3(0, 0, 0), from: V3(0, 0, 0), to: V3(0, 0, 0), prevP: 0,
        script: null, initialized: false
      });
    });

    /* ---- articulated tail ---- */
    var tail = new THREE.Object3D();
    tail.position.set(-cfg.bodyLen * 0.49, cfg.bodyRY * 0.30, 0);
    body.add(tail);
    var tailPiv = [], tl = cfg.tailLen / 3;
    for (var q = 0; q < 3; q++) {
      var tp = new THREE.Object3D();
      if (q === 0) { tp.rotation.z = -1.15; tail.add(tp); }
      else { tp.position.set(0, -tl, 0); tp.rotation.z = 0.18; tailPiv[q - 1].add(tp); }
      tailPiv.push(tp);
      tp.add(segMesh(cfg.radLower * (0.55 - q * 0.12), cfg.radLower * (0.48 - q * 0.12), tl, coat, 8));
    }
    var tuft = ball(cfg.radLower * 0.55, cfg.tailLen * 0.30, cfg.radLower * 0.55, dark2,
                    0, -tl - cfg.tailLen * 0.24, 0);
    tailPiv[2].add(tuft);

    return {
      cfg: cfg, root: root, body: body, neck: neck, pivots: pivots, rest: rest,
      head: head, muzzle: mouthTip, jaw: jaw, legs: legs, tailPiv: tailPiv,
      patMat: cfg.patMat, coat: coat, gait: 0, prevPos: null
    };
  }
  // upward tapered cylinder (used for neck ossicones etc.)
  function segUp(rTop, rBot, len, mat, radial) {
    var g = new THREE.CylinderGeometry(rTop, rBot, len, radial || 14, 1);
    g.translate(0, len / 2, 0);
    var m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
  }
  function segUpHorn(rTop, rBot, len, mat) {
    var g = new THREE.CylinderGeometry(rTop, rBot, len, 8, 1);
    g.translate(0, len / 2, 0);
    var m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
  }

  /* -------------------------------------------------------------- neck / leg posing */
  function applyNeck(g, bend, sway, headTilt, jawOpen) {
    var p = g.pivots, n = p.length;
    // equal shares of the total bend over the vertebral chain
    for (var i2 = 0; i2 < n; i2++) p[i2].rotation.z = g.rest[i2] - bend / n;
    for (var i3 = 0; i3 < n; i3++) p[i3].rotation.x = sway * (0.06 + i3 * 0.012);
    g.head.rotation.z = headTilt;
    g.head.rotation.x = sway * 0.25;
    g.jaw.position.y = -g.cfg.headR * 0.62 - jawOpen * g.cfg.muzzleR * 0.35;
  }

  function solveIK(g, leg, targetWorld) {
    var lr = leg.root;
    var local = lr.worldToLocal(targetWorld.clone());
    var d = local.length();
    var maxD = leg.L1 + leg.L2 - 0.004, minD = Math.abs(leg.L1 - leg.L2) + 0.01;
    d = clamp(d, minD, maxD);
    var dir = local.clone().normalize();
    var eff = dir.clone().multiplyScalar(d);
    var along = (leg.L1 * leg.L1 - leg.L2 * leg.L2 + d * d) / (2 * d);
    var h = Math.sqrt(Math.max(leg.L1 * leg.L1 - along * along, 0.0001));
    // bend direction: knees bend backwards for forelegs, forwards for hindlegs (in body frame)
    var bend = V3(leg.front ? -1 : 1, 0, leg.side * (0.16 + (g.splay || 0) * 1.55 * (leg.front ? 1 : 0.25))).normalize();
    bend.addScaledVector(dir, -bend.dot(dir)); bend.normalize();
    var knee = dir.clone().multiplyScalar(along).addScaledVector(bend, h);
    var q1 = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), knee.clone().normalize());
    leg.upper.quaternion.copy(q1);
    var inv = q1.clone().invert();
    var localTarget = eff.clone().sub(knee).applyQuaternion(inv);
    var q2 = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), localTarget.normalize());
    leg.knee.quaternion.copy(q2);
    // keep hoof flat with respect to the ground
    var worldQ = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), g.root.rotation.y);
    var lrQ = new THREE.Quaternion(); lr.getWorldQuaternion(lrQ);
    var desired = lrQ.clone().invert().multiply(worldQ);
    leg.ankle.quaternion.copy(q1.clone().multiply(q2).invert().multiply(desired));
  }

  function legNeutral(g, leg, extraForward) {
    var c = g.cfg;
    var p = V3(leg.front ? c.frontX : -c.hindX, 0, leg.side * c.legZ);
    p.x += extraForward || 0;
    p.applyAxisAngle(V3(0, 1, 0), g.root.rotation.y);
    p.add(V3(g.root.position.x, 0, g.root.position.z));
    p.y = terrainHeight(p.x, p.z) + c.hoofH * 1.02;
    return p;
  }

  function updateGait(g, dt, opts) {
    var c = g.cfg;
    var pos = V3(g.root.position.x, 0, g.root.position.z);
    var moved = g.prevPos ? pos.distanceTo(g.prevPos) : 0;
    g.prevPos = pos.clone();
    g.gait += moved / c.stride;
    var f = V3(Math.cos(g.root.rotation.y), 0, -Math.sin(g.root.rotation.y));
    var right = V3(Math.sin(g.root.rotation.y), 0, Math.cos(g.root.rotation.y));
    for (var i = 0; i < g.legs.length; i++) {
      var leg = g.legs[i];
      if (!leg.initialized) {
        leg.plant.copy(legNeutral(g, leg, 0)); leg.from.copy(leg.plant); leg.to.copy(leg.plant);
        leg.initialized = true;
      }
      var p = fract(g.gait + leg.off);
      var stance = c.stance;
      if (!leg.script) {
        if (p < stance) {
          if (leg.prevP >= stance) { leg.plant.copy(leg.to); }
        } else {
          if (leg.prevP < stance) {
            leg.from.copy(leg.plant);
            var lead = c.stride * (0.62 + (opts.lead || 0));
            leg.to.copy(pos).addScaledVector(f, lead);
            leg.to.addScaledVector(right, leg.side * c.legZ);
            leg.to.y = terrainHeight(leg.to.x, leg.to.z) + c.hoofH * 1.02;
            if (opts.landing) opts.landing(leg, leg.to);
          }
        }
      }
      leg.prevP = p;
    }
    // create foot targets
    var targets = [];
    for (var j = 0; j < g.legs.length; j++) {
      var lg = g.legs[j], pp = fract(g.gait + lg.off), t;
      if (lg.script) {
        var sc = lg.script;
        var st = clamp((opts.time - sc.t0) / (sc.t1 - sc.t0), 0, 1);
        t = mix3(sc.from, sc.to, st);
        t.y += Math.sin(Math.PI * st) * sc.lift;
        if (st >= 1) { lg.plant.copy(sc.to); lg.script = null; }
      } else if (opts.freeze || pp < c.stance) {
        t = lg.plant.clone();
      } else {
        var s = (pp - c.stance) / (1 - c.stance);
        t = mix3(lg.from, lg.to, s);
        t.y += Math.sin(Math.PI * s) * (opts.lift || c.stride * 0.11);
      }
      targets.push(t);
    }
    return targets;
  }

  /* ------------------------------------------------------------------ environment */
  function makeGrainTexture() {
    var S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var ctx = cv.getContext('2d'), r = rng(7717);
    var img = ctx.createImageData(S, S);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var i = (y * S + x) * 4;
      var n = (r() - 0.5) * 26 + (vnoise(x * 0.09, y * 0.09) - 0.5) * 22;
      img.data[i] = clamp(224 + n, 0, 255); img.data[i+1] = clamp(214 + n, 0, 255);
      img.data[i+2] = clamp(190 + n, 0, 255); img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (var q = 0; q < 1400; q++) {
      var px = r() * S, py = r() * S, rad = 0.4 + r() * 1.6;
      ctx.fillStyle = r() < 0.5 ? 'rgba(90,72,48,0.35)' : 'rgba(255,246,220,0.4)';
      ctx.beginPath(); ctx.arc(px, py, rad, 0, 6.283); ctx.fill();
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(28, 28);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    return tex;
  }
  function makeShoreMask() {
    var S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var ctx = cv.getContext('2d'), img = ctx.createImageData(S, S);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var wx = (x / (S - 1) - 0.5) * 44, wz = (y / (S - 1) - 0.5) * 44;
      var h = terrainHeight(wx, wz);
      var a = smooth(-0.14, 0.16, WATER_Y - h);
      var i = (y * S + x) * 4;
      img.data[i] = img.data[i+1] = img.data[i+2] = Math.round(a * 255); img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(cv); t.minFilter = THREE.LinearFilter; return t;
  }
  function buildTerrain(scene) {
    var N = 190, g = new THREE.PlaneGeometry(120, 120, N, N);
    g.rotateX(-Math.PI / 2);
    var pos = g.attributes.position, colors = [], col = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i), h = terrainHeight(x, z);
      pos.setY(i, h);
      var r = Math.sqrt(x*x + z*z);
      var dry = vnoise(x * 0.13 + 30, z * 0.13 + 12), grass = vnoise(x * 0.075 - 5, z * 0.075 + 40);
      var c = new THREE.Color().setRGB(0.50, 0.405, 0.275);
      c.lerp(new THREE.Color().setRGB(0.33, 0.345, 0.19), smooth(0.48, 0.82, grass) * 0.62);
      c.lerp(new THREE.Color().setRGB(0.64, 0.53, 0.36), smooth(0.52, 0.86, dry) * 0.55);
      var wet = 1 - smooth(WATER_Y + 0.02, WATER_Y + 1.05, h);
      c.lerp(new THREE.Color().setRGB(0.205, 0.17, 0.135), wet * 0.90);
      c.multiplyScalar(0.93 + vnoise(x * 1.3, z * 1.3) * 0.14);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: makeGrainTexture(), roughness: 1.0 });
    var mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; scene.add(mesh);
    return mesh;
  }

  var RIPPLE_N = 10;
  function buildWater(scene, mask) {
    var g = new THREE.PlaneGeometry(44, 44, 150, 150); g.rotateX(-Math.PI / 2);
    var rip = []; for (var i = 0; i < RIPPLE_N; i++) rip.push(new THREE.Vector4(0, 0, -99, 0));
    var uni = {
      uTime: { value: 0 }, uCam: { value: V3(0, 0, 0) }, uMask: { value: mask },
      uRipples: { value: rip }, uSun: { value: V3(0.48, 0.72, -0.35).normalize() }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: true, side: THREE.DoubleSide,
      vertexShader: [
        'uniform float uTime; uniform vec4 uRipples[' + RIPPLE_N + '];',
        'varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vWave;',
        'float waveAt(vec2 p){',
        ' float w = 0.010*sin(p.x*1.7+uTime*0.9)*cos(p.y*1.5-uTime*0.7) + 0.006*sin(p.x*3.1-p.y*2.2+uTime*1.6);',
        ' for(int i=0;i<' + RIPPLE_N + ';i++){ vec4 r=uRipples[i]; float age=uTime-r.z;',
        '  if(r.w>0.001 && age>0.0 && age<4.0){ float d=distance(p,r.xy); float fr=age*2.0;',
        '   float env=exp(-abs(d-fr)*1.9)*exp(-age*0.85);',
        '   w += sin((d-fr)*8.0)*env*r.w*0.075; } }',
        ' return w; }',
        'void main(){ vec3 p=position; float w=waveAt(p.xz);',
        ' float e=0.09; float wx=waveAt(p.xz+vec2(e,0.0)), wz=waveAt(p.xz+vec2(0.0,e));',
        ' vN=normalize(vec3(-(wx-w)/e, 1.0, -(wz-w)/e));',
        ' p.y += w; vWave=w; vUv=uv; vec4 wp=modelMatrix*vec4(p,1.0); vW=wp.xyz;',
        ' gl_Position=projectionMatrix*viewMatrix*wp; }'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform vec3 uCam; uniform sampler2D uMask; uniform vec3 uSun;',
        'uniform vec4 uRipples[' + RIPPLE_N + '];',
        'varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying float vWave;',
        'void main(){ float mask=texture2D(uMask,vUv).r; if(mask<0.012) discard;',
        ' vec3 V=normalize(uCam-vW); vec3 N=normalize(vN);',
        ' float fres=pow(1.0-clamp(dot(V,N),0.0,1.0),2.4);',
        ' vec3 deep=vec3(0.085,0.175,0.185); vec3 shallow=vec3(0.28,0.30,0.235);',
        ' vec3 sky=vec3(0.50,0.67,0.80);',
        ' vec3 col=mix(mix(shallow,deep,smoothstep(0.48,0.96,mask)),sky,0.18+0.60*fres);',
        ' float spec=pow(max(dot(reflect(-uSun,N),V),0.0),90.0);',
        ' float gloss=pow(max(dot(reflect(-uSun,N),V),0.0),14.0);',
        ' col += vec3(1.0,0.93,0.78)*spec*0.85 + vec3(0.48,0.60,0.62)*gloss*0.14;',
        ' col += vec3(0.09,0.12,0.11)*max(vWave*9.0,-0.3);',
        ' col += vec3(0.028,0.034,0.032)*sin(vW.x*3.1+uTime*0.8)*sin(vW.z*2.7-uTime*0.6);',
        ' float shimmer=0.5+0.5*sin(vW.x*9.0+vW.z*6.0+uTime*2.2);',
        ' col += vec3(0.055,0.07,0.06)*shimmer*max(vWave*7.0,0.0);',
        ' float shore=(1.0-smoothstep(0.55,0.98,mask))*smoothstep(0.02,0.35,mask);',
        ' col=mix(col, vec3(0.62,0.59,0.47), shore*0.60);',
        ' col += vec3(0.10,0.10,0.07)*shore*(0.5+0.5*sin(uTime*1.7+vW.x*4.0));',
        ' col += vec3(0.16,0.19,0.17)*max(shore-0.55,0.0)*(0.5+0.5*sin(vW.x*13.0+vW.z*9.0-uTime*2.0));',
        ' float ring=0.0;',
        ' for(int i=0;i<' + RIPPLE_N + ';i++){ vec4 r=uRipples[i]; float age=uTime-r.z;',
        '  if(r.w>0.001 && age>0.0 && age<4.0){ float d=distance(vW.xz,r.xy);',
        '   float fr=age*2.0; float env=exp(-abs(d-fr)*2.6)*exp(-age*0.75); ring += env*r.w; } }',
        ' col += vec3(0.32,0.38,0.37)*ring*0.95;',
        ' float a=mask*0.94; gl_FragColor=vec4(col,a); }'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(g, mat);
    mesh.position.y = WATER_Y;
    mesh.renderOrder = 2;
    scene.add(mesh);
    return { mesh: mesh, uni: uni, ripples: rip, next: 0 };
  }
  function addRipple(water, x, z, time, strength) {
    var i = water.next % RIPPLE_N; water.next++;
    water.ripples[i].set(x, z, time, strength);
  }

  function buildSky(scene) {
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uSun: { value: V3(0.48, 0.72, -0.35).normalize() } },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vD; uniform vec3 uSun;',
        'void main(){ float h=clamp(vD.y,0.0,1.0);',
        ' vec3 horizon=vec3(0.86,0.80,0.66); vec3 mid=vec3(0.52,0.70,0.85); vec3 top=vec3(0.22,0.45,0.74);',
        ' vec3 c=mix(horizon,mid,smoothstep(-0.01,0.14,h)); c=mix(c,top,smoothstep(0.10,0.72,h));',
        ' float s=max(dot(normalize(vD),uSun),0.0); c+=vec3(1.0,0.88,0.64)*pow(s,180.0)*0.8;',
        ' c+=vec3(1.0,0.82,0.58)*pow(s,8.0)*0.10;',
        ' gl_FragColor=vec4(c,1.0); }'
      ].join('\n')
    });
    var m = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), mat);
    scene.add(m);
  }

  function buildProps(scene) {
    var r = rng(20240);
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x453d33, roughness: 1, flatShading: true });
    var pathPts = [];
    for (var i = 0; i <= 80; i++) { pathPts.push(APPROACH.at(i / 80)); pathPts.push(DEPART.at(i / 80)); }
    function nearPath(x, z) {
      for (var i = 0; i < pathPts.length; i++) if (Math.abs(pathPts[i].x - x) < 2.7 && Math.abs(pathPts[i].z - z) < 2.7) return true;
      return false;
    }
    for (var k = 0; k < 46; k++) {
      var a = r() * 6.283, rr = 8.5 + r() * 26;
      var x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (nearPath(x, z)) continue;
      var s = 0.16 + r() * 0.62;
      var g = new THREE.IcosahedronGeometry(s, 1);
      var pos = g.attributes.position;
      for (var v = 0; v < pos.count; v++) {
        var f = 0.82 + r() * 0.36;
        pos.setXYZ(v, pos.getX(v) * f, pos.getY(v) * f * 0.62, pos.getZ(v) * f);
      }
      g.computeVertexNormals();
      var m = new THREE.Mesh(g, rockMat);
      m.position.set(x, terrainHeight(x, z) + s * 0.16, z);
      m.rotation.set(r(), r() * 6.28, r() * 0.4);
      m.castShadow = true; m.receiveShadow = true; scene.add(m);
    }
    // grass tufts
    var blade = new THREE.ConeGeometry(0.035, 0.42, 3);
    blade.translate(0, 0.21, 0);
    var tuftGeo = new THREE.BufferGeometry();
    // merge three blades into one geometry manually
    var bp = [], bi = [], off = 0;
    for (var b = 0; b < 3; b++) {
      var cg = blade.clone(); cg.rotateZ((b - 1) * 0.32); cg.rotateY(b * 2.1); cg.translate((b-1)*0.045, 0, 0);
      var pp = cg.attributes.position.array, ii = cg.index.array;
      for (var q = 0; q < pp.length; q++) bp.push(pp[q]);
      for (var q2 = 0; q2 < ii.length; q2++) bi.push(ii[q2] + off);
      off += pp.length / 3;
    }
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    tuftGeo.setIndex(bi); tuftGeo.computeVertexNormals();
    var grassMat = new THREE.MeshStandardMaterial({ color: 0x8b8c50, roughness: 1, side: THREE.DoubleSide });
    var inst = new THREE.InstancedMesh(tuftGeo, grassMat, 620);
    var dummy = new THREE.Object3D(); var cnt = 0;
    for (var t = 0; t < 3000 && cnt < 620; t++) {
      var gx = (r() - 0.5) * 76, gz = (r() - 0.5) * 76;
      var gh = terrainHeight(gx, gz);
      if (gh < WATER_Y + 0.32 || gh > 1.5) continue;
      var rad = Math.sqrt(gx*gx+gz*gz);
      if (rad < 6.0) continue;
      if (r() > 0.28 + 0.5 * smooth(8, 24, rad)) continue;
      var sc = 0.5 + r() * 1.3;
      dummy.position.set(gx, gh - 0.02, gz);
      dummy.rotation.set(0, r() * 6.28, (r() - 0.5) * 0.2);
      dummy.scale.set(sc, sc * (0.7 + r() * 0.9), sc);
      dummy.updateMatrix(); inst.setMatrixAt(cnt++, dummy.matrix);
    }
    inst.count = cnt; inst.castShadow = false; inst.receiveShadow = true; scene.add(inst);
    // reeds around the shoreline
    var reedMat = new THREE.MeshStandardMaterial({ color: 0x5c7142, roughness: 1 });
    var reedGeo = new THREE.CylinderGeometry(0.012, 0.022, 1, 4); reedGeo.translate(0, 0.5, 0);
    var reeds = new THREE.InstancedMesh(reedGeo, reedMat, 260);
    var rc = 0;
    for (var q3 = 0; q3 < 900 && rc < 260; q3++) {
      var aa = r() * 6.283, rad2 = 6.0 + r() * 2.4;
      var rx = Math.cos(aa) * rad2, rz = Math.sin(aa) * rad2;
      var rh = terrainHeight(rx, rz);
      if (rh < WATER_Y - 0.10 || rh > WATER_Y + 0.75) continue;
      if (nearPath(rx, rz)) continue;
      var hs = 0.55 + r() * 1.15;
      dummy.position.set(rx, Math.min(rh, WATER_Y) - 0.05, rz);
      dummy.rotation.set((r()-0.5)*0.25, r()*6.28, (r()-0.5)*0.28);
      dummy.scale.set(1, hs, 1); dummy.updateMatrix();
      reeds.setMatrixAt(rc++, dummy.matrix);
    }
    reeds.count = rc; reeds.castShadow = true; scene.add(reeds);
    // acacia-like trees in the distance
    var bark = new THREE.MeshStandardMaterial({ color: 0x6b5540, roughness: 1 });
    var leaf = new THREE.MeshStandardMaterial({ color: 0x2d3f22, roughness: 1, flatShading: true });
    var leaf2 = new THREE.MeshStandardMaterial({ color: 0x3b502c, roughness: 1, flatShading: true });
    var trees = [[-27, 11, 1.0], [10, -25, 1.25], [-9, -28, 0.85], [22, 14, 0.95]];
    trees.forEach(function (tt, ti) {
      var tx = tt[0], tz = tt[1], s = tt[2];
      var grp = new THREE.Group(); grp.position.set(tx, terrainHeight(tx, tz), tz);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16*s, 0.34*s, 3.4*s, 8), bark);
      trunk.position.y = 1.7*s; trunk.castShadow = true; grp.add(trunk);
      for (var b2 = 0; b2 < 3; b2++) {
        var br = new THREE.Mesh(new THREE.CylinderGeometry(0.07*s, 0.13*s, 1.7*s, 6), bark);
        br.position.set((b2-1)*0.5*s, 3.0*s, (b2%2?0.3:-0.3)*s);
        br.rotation.z = (b2-1)*0.85; br.castShadow = true; grp.add(br);
      }
      for (var c2 = 0; c2 < 12; c2++) {
        var a2 = r()*6.283, rr2 = r()*2.5*s;
        var cl = ball((0.75+r()*0.55)*s, (0.24+r()*0.16)*s, (0.65+r()*0.5)*s, c2%3?leaf:leaf2,
                      Math.cos(a2)*rr2, 3.55*s + (r()-0.5)*0.35*s, Math.sin(a2)*rr2);
        grp.add(cl);
      }
      scene.add(grp);
    });
  }

  /* ------------------------------------------------------------------ drips */
  function buildDrips(scene) {
    var mat = new THREE.MeshStandardMaterial({ color: 0xd8f0f2, roughness: 0.08, metalness: 0.08,
                                             emissive: 0x5c858a, emissiveIntensity: 0.35, transparent: true, opacity: 0.92 });
    var geo = new THREE.SphereGeometry(1, 8, 6);
    var arr = [];
    for (var i = 0; i < 18; i++) {
      var m = new THREE.Mesh(geo, mat); m.visible = false; m.castShadow = false; scene.add(m);
      arr.push({ mesh: m, active: false, v: V3(0,0,0), p: V3(0,0,0) });
    }
    return arr;
  }
  function spawnDrip(drips, p, vel) {
    for (var i = 0; i < drips.length; i++) {
      var d = drips[i];
      if (!d.active) { d.active = true; d.p.copy(p); d.v.copy(vel); d.mesh.visible = true;
        d.mesh.position.copy(p); d.mesh.scale.set(0.070, 0.105, 0.070); return; }
    }
  }
  function updateDrips(drips, dt, water, time) {
    for (var i = 0; i < drips.length; i++) {
      var d = drips[i]; if (!d.active) continue;
      d.v.y -= 9.8 * dt; d.p.addScaledVector(d.v, dt);
      d.mesh.position.copy(d.p);
      var stretch = clamp(1 + Math.abs(d.v.y) * 0.06, 1, 2.1);
      d.mesh.scale.set(0.068 / Math.sqrt(stretch), 0.100 * stretch, 0.068 / Math.sqrt(stretch));
      if (d.p.y <= WATER_Y + 0.01 && Math.hypot(d.p.x, d.p.z) < 9.5) {
        addRipple(water, d.p.x, d.p.z, time, 0.30);
        d.active = false; d.mesh.visible = false;
      } else if (d.p.y < terrainHeight(d.p.x, d.p.z)) {
        d.active = false; d.mesh.visible = false;
      }
    }
  }

  /* ------------------------------------------------------------------ orbit camera */
  function orbit(camera, dom, target) {
    var th = 0.72, ph = 1.33, dist = 24, vth = 0, vph = 0, vd = 0;
    var down = false, lx = 0, ly = 0;
    dom.addEventListener('pointerdown', function (e) { down = true; lx = e.clientX; ly = e.clientY; dom.setPointerCapture(e.pointerId); });
    dom.addEventListener('pointerup', function () { down = false; });
    dom.addEventListener('pointercancel', function () { down = false; });
    dom.addEventListener('pointermove', function (e) {
      if (!down) return;
      vth -= (e.clientX - lx) * 0.004; vph -= (e.clientY - ly) * 0.004;
      lx = e.clientX; ly = e.clientY;
    });
    dom.addEventListener('wheel', function (e) { vd += e.deltaY * 0.018; e.preventDefault(); }, { passive: false });
    return function () {
      th += vth; ph = clamp(ph + vph, 0.22, 1.48); dist = clamp(dist + vd, 8, 80);
      vth *= 0.82; vph *= 0.82; vd *= 0.82;
      camera.position.set(
        target.x + dist * Math.sin(ph) * Math.sin(th),
        target.y + dist * Math.cos(ph),
        target.z + dist * Math.sin(ph) * Math.cos(th)
      );
      camera.lookAt(target);
    };
  }

  /* ------------------------------------------------------------------ main */
  function init() {
    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    document.body.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xc4c6b7, 0.0042);
    var camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 500);
    var target = V3(-8.5, 1.9, 0.0);
    var updateCam = orbit(camera, renderer.domElement, target);

    buildSky(scene);
    buildTerrain(scene);
    var water = buildWater(scene, makeShoreMask());
    buildProps(scene);
    var drips = buildDrips(scene);

    scene.add(new THREE.HemisphereLight(0xbcd8ef, 0xa8885f, 0.55));
    var sun = new THREE.DirectionalLight(0xfff1d6, 1.18);
    sun.position.set(22, 34, -16); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 100;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025;
    scene.add(sun); scene.add(sun.target); sun.target.position.set(-10, 0, 0);
    var fill = new THREE.DirectionalLight(0xb9d2e8, 0.20); fill.position.set(-20, 12, 18); scene.add(fill);

    var mother = buildGiraffe(ADULT, false);
    var calf = buildGiraffe(CALF, true);
    scene.add(mother.root); scene.add(calf.root);

    var clock = new THREE.Clock();
    var dbgT = parseFloat(new URLSearchParams(window.location.search).get('t'));
    var dbgFreeze = new URLSearchParams(window.location.search).get('freeze') === '1';
    var elapsed = 0, loopT = (isFinite(dbgT) ? dbgT : 0), lastRipple = -1, lastDrip = -1;
    var mBend = 0;

    function wrapTime(t) { return ((t % LOOP_T) + LOOP_T) % LOOP_T; }
    function calfTarget(t) {
      var s = motherState(wrapTime(t - 0.85));
      var yaw = headingYaw(s.f);
      var f = s.f, right = V3(Math.sin(yaw), 0, Math.cos(yaw));
      var p = s.p.clone().addScaledVector(f, -2.55).addScaledVector(right, 2.35);
      return { p: p, f: f };
    }

    function poseAnimal(g, st, opts) {
      var c = g.cfg;
      var h = terrainHeight(st.p.x, st.p.z);
      var n = groundNormal(st.p.x, st.p.z);
      g.root.position.set(st.p.x, h + c.centerY + (opts.dy || 0), st.p.z);
      g.root.rotation.y = headingYaw(st.f);
      // subtle slope-following and gait bob
      var slopeX = clamp(Math.atan2(-n.x, n.y), -0.12, 0.12);
      var slopeZ = clamp(Math.atan2(n.z, n.y), -0.12, 0.12);
      g.body.rotation.z = (opts.pitch || 0) + slopeX * 0.5;
      g.body.rotation.x = (opts.roll || 0) + slopeZ * 0.5;
      g.body.position.y = opts.bob || 0;
      g.body.position.x = opts.dx || 0;
      applyNeck(g, opts.bend || 0, opts.sway || 0, opts.headTilt === undefined ? 0.19 : opts.headTilt, opts.jaw || 0);
      for (var i = 0; i < g.tailPiv.length; i++) {
        g.tailPiv[i].rotation.z = (i === 0 ? -1.15 : 0.18) + Math.sin(elapsed * 2.6 + i * 0.9 + (opts.tailPhase||0)) * (0.10 + i * 0.06) * (opts.tailAmp || 1);
        g.tailPiv[i].rotation.x = Math.sin(elapsed * 1.7 + i) * 0.07;
      }
      g.root.updateMatrixWorld(true);
      g.patMat.copy(g.root.matrixWorld).invert();
      opts.time = elapsed;
      var targets = updateGait(g, opts.dt || 0.016, opts);
      g.root.updateMatrixWorld(true);
      for (var j = 0; j < g.legs.length; j++) solveIK(g, g.legs[j], targets[j]);
    }

    function solveDrink(g, amount) {
      // bisection on neck bend so the muzzle lands exactly at the water surface
      var lo = 0, hi = 3.3;
      for (var k = 0; k < 14; k++) {
        var b = (lo + hi) * 0.5;
        applyNeck(g, b, 0, 0.19 + b * 0.62, 0);
        g.root.updateMatrixWorld(true);
        var p = new THREE.Vector3(); g.muzzle.getWorldPosition(p);
        if (p.y > WATER_Y + 0.02) lo = b; else hi = b;
      }
      var bb = clamp((lo + hi) * 0.5, 0, 3.3);
      return { bend: bb, headTilt: 0.19 + bb * 0.62 };
    }

    function animate() {
      requestAnimationFrame(animate);
      var dt = Math.min(clock.getDelta(), 0.05);
      elapsed += dt; if (!dbgFreeze) loopT = wrapTime(loopT + dt);
      var t = loopT;

      var ms = motherState(t);
      var drinkAmt = smooth(4.35, 5.55, t) * (1 - smooth(7.35, 8.30, t));
      var lift = smooth(7.35, 8.40, t);
      var bodyLow = drinkAmt * 1.45;
      var pitch = -drinkAmt * 0.45;
      var walkBob = Math.sin(elapsed * 3.4) * 0.025 * (ms.speed ? 1 : 0.15);
      var mOpts = {
        dt: dt, dy: -bodyLow, bob: walkBob, pitch: pitch, roll: Math.sin(elapsed * 1.7) * 0.012,
        sway: Math.sin(elapsed * 0.9) * 0.06, tailAmp: 1, freeze: !ms.speed,
        landing: function (lg, to) {
          if (terrainHeight(to.x, to.z) < WATER_Y + 0.10) addRipple(water, to.x, to.z, elapsed, 0.30);
        }
      };
      // splayed forelegs while drinking: replant the front feet once, wide and forward
      if (drinkAmt > 0.01 && !mother.drinkSplay) {
        mother.drinkSplay = true;
        mother.legs.forEach(function (lg) {
          if (lg.front) {
            lg.script = { from: lg.plant.clone(), to: legNeutral(mother, lg, 0.34).add(
              V3(Math.sin(mother.root.rotation.y), 0, Math.cos(mother.root.rotation.y)).multiplyScalar(lg.side * 0.56)),
              t0: elapsed, t1: elapsed + 0.85, lift: 0.15 };
            lg.script.to.y = terrainHeight(lg.script.to.x, lg.script.to.z) + mother.cfg.hoofH * 1.02;
          }
        });
      }
      if (drinkAmt < 0.01) mother.drinkSplay = false;

      // first set body/root so drink IK can measure the muzzle
      var hM = terrainHeight(ms.p.x, ms.p.z);
      mother.root.position.set(ms.p.x, hM + ADULT.centerY - bodyLow, ms.p.z);
      mother.root.rotation.y = headingYaw(ms.f);
      mother.body.rotation.z = pitch; mother.body.rotation.x = mOpts.roll;
      mother.body.position.y = walkBob;
      var solved = drinkAmt > 0 ? solveDrink(mother, drinkAmt) : { bend: 0, headTilt: 0.19 };
      var targetBend = solved.bend * drinkAmt;
      mBend += (targetBend - mBend) * Math.min(1, dt * 7);
      if (dbgFreeze) mBend = targetBend;
      mOpts.bend = mBend;
      mOpts.headTilt = 0.19 + mBend * 0.62;
      mOpts.jaw = drinkAmt * (0.10 + 0.08 * Math.sin(elapsed * 3.0));
      mother.splay = drinkAmt;
      poseAnimal(mother, ms, mOpts);

      // ---- calf follows with a delayed follow point
      var ct = calfTarget(t);
      var ctPrev = calfTarget(wrapTime(t - 0.016));
      var cf = ct.p.clone().sub(ctPrev.p); if (cf.length() > 0.0001) cf.normalize(); else cf.copy(ct.f);
      var cSt = { p: ct.p, f: cf };
      var stumble = smooth(10.35, 10.72, t) * (1 - smooth(11.35, 12.05, t));
      var bump = smooth(10.55, 10.85, t) * (1 - smooth(11.10, 11.75, t));
      var cOpts = {
        dt: dt, dy: -bump * 0.20, pitch: -stumble * 0.34, roll: stumble * 0.20,
        bob: Math.sin(elapsed * 5.0) * 0.022 + bump * 0.05,
        bend: -stumble * 0.35, headTilt: 0.19 - stumble * 0.30,
        sway: Math.sin(elapsed * 2.2) * 0.09 + stumble * 0.4, tailAmp: 1 + stumble * 2,
        lift: CALF.stride * (0.11 + stumble * 0.35), tailPhase: 2,
        freeze: ct.p.distanceTo(ctPrev.p) < 0.002,
        landing: function (lg, to) {
          if (terrainHeight(to.x, to.z) < WATER_Y + 0.10) addRipple(water, to.x, to.z, elapsed, 0.22);
        }
      };
      if (stumble > 0.01 && !calf.tripped) {
        calf.tripped = true;
        var fl = calf.legs[0];
        fl.script = { from: fl.plant.clone(), to: legNeutral(calf, fl, 0.75),
                      t0: elapsed, t1: elapsed + 0.55, lift: 0.30 };
        fl.script.to.y = terrainHeight(fl.script.to.x, fl.script.to.z) + CALF.hoofH * 1.02;
      }
      if (stumble < 0.01) calf.tripped = false;
      poseAnimal(calf, cSt, cOpts);

      // ---- ripples at the muzzle + drips while lifting the head
      var mp = new THREE.Vector3(); mother.muzzle.getWorldPosition(mp);
      var touching = t > 5.35 && t < 7.45 && mp.y < WATER_Y + 0.16;
      if (touching && elapsed - lastRipple > 0.22) {
        addRipple(water, mp.x, mp.z, elapsed, 0.55); lastRipple = elapsed;
      }
      if (lift > 0.32 && lift < 0.99 && elapsed - lastDrip > 0.09) {
        for (var di = 0; di < 2; di++) {
          var v = V3((Math.random() - 0.5) * 0.32, -0.05, (Math.random() - 0.5) * 0.32);
          spawnDrip(drips, mp.clone().add(V3((Math.random()-0.5)*0.08, -0.05 - di*0.06, (Math.random()-0.5)*0.08)), v);
        }
        lastDrip = elapsed;
      }
      updateDrips(drips, dt, water, elapsed);

      water.uni.uTime.value = elapsed;
      water.uni.uCam.value.copy(camera.position);
      updateCam();
      renderer.render(scene, camera);
    }

    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
    animate();
  }

  var API = { THREE: THREE, ADULT: ADULT, CALF: CALF, buildGiraffe: buildGiraffe,
              applyNeck: applyNeck, motherState: motherState, terrainHeight: terrainHeight,
              APPROACH: APPROACH, DEPART: DEPART, headingYaw: headingYaw, WATER_Y: WATER_Y };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof document !== 'undefined' && global.THREE) init();
})(typeof window !== 'undefined' ? window : globalThis);
