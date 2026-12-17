/* ============================================================
   Giraffe & calf at the waterhole - part 1 of 3
   core utils, terrain, sky, water (ripples), drips, textures
   Everything is generated in code. No external assets.
   ============================================================ */
(function () {
  'use strict';
  var G3 = (window.G3 = window.G3 || {});
  var TAU = Math.PI * 2;
  G3.TAU = TAU;

  /* ---------------- small math ---------------- */
  G3.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  G3.lerp = function (a, b, t) { return a + (b - a) * t; };
  G3.smoothstep = function (a, b, x) {
    var t = G3.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G3.easeInOut = function (t) { t = G3.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  G3.easeOut = function (t) { t = G3.clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); };
  G3.sq = function (x) { return x * x; };

  /* deterministic pseudo random generator */
  G3.mulberry32 = function (a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ---------------- url parameters (invisible, no ui) ---------------- */
  var Q = {};
  (function () {
    var s = window.location.search.replace(/^\?/, '');
    if (!s) return;
    s.split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (p[0]) Q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
    });
  })();
  G3.url = Q;

  /* ---------------- terrain ---------------- */
  var WATER_LEVEL = 0.0;
  G3.WATER_LEVEL = WATER_LEVEL;

  G3.terrainHeight = function (x, z) {
    var r = Math.sqrt(x * x + z * z);
    var ang = Math.atan2(z, x);
    /* irregular outline of pond & bank */
    var rr = r * (1 + 0.13 * Math.sin(3 * ang + 1.1) + 0.085 * Math.sin(5 * ang - 0.7) + 0.05 * Math.sin(7 * ang + 2.3));
    var hills =
      0.45 +
      0.22 * Math.sin(x * 0.11 + 0.6) * Math.cos(z * 0.09 - 0.3) +
      0.15 * Math.sin(x * 0.23 - 1.2) * Math.sin(z * 0.19 + 0.8) +
      0.09 * Math.cos(x * 0.41 + 2.2) * Math.cos(z * 0.37 - 1.1);
    var d = G3.smoothstep(1.1, 5.3, rr);       /* 0 inside the pit, 1 outside */
    var h = hills * (0.28 + 0.72 * d) - 1.18 * (1 - d);
    h += 0.26 * Math.exp(-G3.sq((rr - 4.95) / 1.45));   /* bank ridge */
    h += 0.42 * G3.smoothstep(7, 30, r);                /* gentle rise away */
    return h;
  };
  G3.isWater = function (x, z) {
    return G3.terrainHeight(x, z) < WATER_LEVEL - 0.005;
  };

  /* ---------------- canvas texture helpers ---------------- */
  function makeCanvas(size) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = size;
    return cv;
  }
  G3.makeCanvas = makeCanvas;

  function hexToRgb(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }
  G3.hexToRgb = hexToRgb;

  function rgbCss(c) {
    return 'rgb(' + Math.round(G3.clamp(c[0], 0, 1) * 255) + ',' +
      Math.round(G3.clamp(c[1], 0, 1) * 255) + ',' +
      Math.round(G3.clamp(c[2], 0, 1) * 255) + ')';
  }
  G3.rgbCss = rgbCss;

  function rgbaCss(c, a) {
    return 'rgba(' + Math.round(G3.clamp(c[0], 0, 1) * 255) + ',' +
      Math.round(G3.clamp(c[1], 0, 1) * 255) + ',' +
      Math.round(G3.clamp(c[2], 0, 1) * 255) + ',' + a + ')';
  }

  /* ---------------- coat pattern (reticulated giraffe) ----------------
     irregular patches separated by light channels, drawn 9x so the
     texture tiles seamlessly. One unique texture per animal.        */
  G3.makeCoatTexture = function (opt) {
    var size = opt.size || 1024;
    var cv = makeCanvas(size);
    var ctx = cv.getContext('2d');
    var rnd = G3.mulberry32(opt.seed);
    var line = hexToRgb(opt.line);
    var patch = hexToRgb(opt.patch);
    var patch2 = hexToRgb(opt.patch2 !== undefined ? opt.patch2 : opt.patch);

    /* channel / background colour */
    ctx.fillStyle = rgbCss(line);
    ctx.fillRect(0, 0, size, size);

    /* faint large scale mottling in the background */
    for (var m = 0; m < 60; m++) {
      var mx = rnd() * size, my = rnd() * size, mr = size * (0.05 + rnd() * 0.12);
      var g = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      var tint = [line[0] * (0.82 + rnd() * 0.3), line[1] * (0.82 + rnd() * 0.3), line[2] * (0.82 + rnd() * 0.3)];
      g.addColorStop(0, rgbaCss(tint, 0.35));
      g.addColorStop(1, rgbaCss(tint, 0));
      ctx.fillStyle = g;
      ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    function drawPatch(cx, cy, rad, color, alpha) {
      var n = 8 + Math.floor(rnd() * 7);
      var pts = [];
      for (var k = 0; k < n; k++) {
        var a = (k / n) * TAU + rnd() * 0.42;
        var rr = rad * (0.58 + rnd() * 0.62);
        pts.push([cx + Math.cos(a) * rr * (1.05 + rnd() * 0.25), cy + Math.sin(a) * rr * (0.82 + rnd() * 0.3)]);
      }
      for (var dx = -1; dx <= 1; dx++) {
        for (var dy = -1; dy <= 1; dy++) {
          var ox = dx * size, oy = dy * size;
          ctx.beginPath();
          ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
          for (var i = 1; i < pts.length; i++) {
            var p0 = pts[i - 1], p1 = pts[i];
            ctx.quadraticCurveTo(p0[0] + ox, p0[1] + oy, (p0[0] + p1[0]) / 2 + ox, (p0[1] + p1[1]) / 2 + oy);
          }
          ctx.closePath();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.fill();
          /* darker rim -> depth */
          ctx.globalAlpha = alpha * 0.45;
          ctx.strokeStyle = rgbCss([patch[0] * 0.62, patch[1] * 0.58, patch[2] * 0.55]);
          ctx.lineWidth = Math.max(1.5, rad * 0.075);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    }

    /* main patches */
    var count = opt.patchCount || 90;
    for (var i = 0; i < count; i++) {
      var cx = rnd() * size, cy = rnd() * size;
      var rad = size * (0.032 + rnd() * 0.052);
      var t = rnd();
      var col = [
        G3.lerp(patch[0], patch2[0], t) * (0.82 + rnd() * 0.34),
        G3.lerp(patch[1], patch2[1], t) * (0.82 + rnd() * 0.34),
        G3.lerp(patch[2], patch2[2], t) * (0.82 + rnd() * 0.34)
      ];
      drawPatch(cx, cy, rad, rgbCss(col), 1);
    }
    /* small satellite speckles */
    for (var s2 = 0; s2 < count * 2.2; s2++) {
      var sx = rnd() * size, sy = rnd() * size, sr = size * (0.006 + rnd() * 0.016);
      var tc = rnd() < 0.5 ? patch : patch2;
      drawPatch(sx, sy, sr, rgbCss([tc[0] * 0.9, tc[1] * 0.88, tc[2] * 0.88]), 0.55);
    }

    /* fine noise */
    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var p = 0; p < d.length; p += 4) {
      var nz = (rnd() - 0.5) * 16;
      d[p] = G3.clamp(d[p] + nz, 0, 255);
      d[p + 1] = G3.clamp(d[p + 1] + nz, 0, 255);
      d[p + 2] = G3.clamp(d[p + 2] + nz, 0, 255);
    }
    ctx.putImageData(img, 0, 0);

    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  };

  /* plain mottled texture (legs, hooves, mane, ground detail) - tiles seamlessly */
  G3.makeMottleTexture = function (opt) {
    var size = opt.size || 256;
    var cv = makeCanvas(size);
    var ctx = cv.getContext('2d');
    var rnd = G3.mulberry32(opt.seed);
    var base = hexToRgb(opt.base);
    ctx.fillStyle = rgbCss(base);
    ctx.fillRect(0, 0, size, size);
    for (var i = 0; i < (opt.blobs || 160); i++) {
      var x = rnd() * size, y = rnd() * size, r = size * (0.012 + rnd() * 0.055);
      var v = 0.90 + rnd() * 0.22;
      var col = [base[0] * v, base[1] * v, base[2] * v];
      for (var ox = -1; ox <= 1; ox++) {
        for (var oy = -1; oy <= 1; oy++) {
          var cx = x + ox * size, cy = y + oy * size;
          if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
          var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          g.addColorStop(0, rgbaCss(col, 0.62));
          g.addColorStop(1, rgbaCss(col, 0));
          ctx.fillStyle = g;
          ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
      }
    }
    var img = ctx.getImageData(0, 0, size, size);
    var d = img.data;
    for (var p = 0; p < d.length; p += 4) {
      var nz = (rnd() - 0.5) * (opt.noise !== undefined ? opt.noise : 18);
      d[p] = G3.clamp(d[p] + nz, 0, 255);
      d[p + 1] = G3.clamp(d[p + 1] + nz, 0, 255);
      d[p + 2] = G3.clamp(d[p + 2] + nz, 0, 255);
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  };

  /* ---------------- terrain mesh ---------------- */
  G3.buildTerrain = function () {
    var segs = 170, size = 130;
    var geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cSand = [0.66, 0.56, 0.38];
    var cGrass = [0.36, 0.40, 0.20];
    var cDry = [0.60, 0.52, 0.31];
    var cMud = [0.33, 0.26, 0.17];
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = G3.terrainHeight(x, z);
      pos.setY(i, h);
      /* colour by height / moisture with noise */
      var n = 0.5 + 0.5 * Math.sin(x * 0.31 + 1.1) * Math.cos(z * 0.27 - 0.4);
      var n2 = 0.5 + 0.5 * Math.sin(x * 0.11 - 2.0) * Math.sin(z * 0.13 + 1.3);
      var grass = G3.smoothstep(0.25, 1.5, h) * (0.35 + 0.65 * n);
      var c = [
        G3.lerp(cSand[0], cGrass[0], grass),
        G3.lerp(cSand[1], cGrass[1], grass),
        G3.lerp(cSand[2], cGrass[2], grass)
      ];
      c = [G3.lerp(c[0], cDry[0], n2 * 0.5), G3.lerp(c[1], cDry[1], n2 * 0.5), G3.lerp(c[2], cDry[2], n2 * 0.5)];
      /* wet mud near / under the waterline */
      var wet = 1 - G3.smoothstep(0.02, 0.42, h);
      c = [G3.lerp(c[0], cMud[0], wet), G3.lerp(c[1], cMud[1], wet), G3.lerp(c[2], cMud[2], wet)];
      colors[i * 3] = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    var detail = G3.makeMottleTexture({ seed: 7781, base: 0xc0ad82, blobs: 120, noise: 7 });
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    detail.repeat.set(34, 34);
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detail,
      roughness: 0.97,
      metalness: 0.0
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  };

  /* ---------------- sky ---------------- */
  G3.buildSky = function (sunDir) {
    var geo = new THREE.SphereGeometry(260, 32, 20);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x4d86c4) },
        uHorizon: { value: new THREE.Color(0xcfd9dd) },
        uWarm: { value: new THREE.Color(0xe8c9a0) },
        uSun: { value: sunDir.clone().normalize() }
      },
      vertexShader:
        'varying vec3 vDir;\n' +
        'void main(){\n' +
        '  vDir = position;\n' +
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);\n' +
        '}',
      fragmentShader:
        'varying vec3 vDir;\n' +
        'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uWarm; uniform vec3 uSun;\n' +
        'void main(){\n' +
        '  vec3 d = normalize(vDir);\n' +
        '  float h = clamp(d.y, -1.0, 1.0);\n' +
        '  vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.46, h));\n' +
        '  col = mix(uWarm, col, smoothstep(-0.10, 0.13, h));\n' +
        '  float sd = max(dot(d, normalize(uSun)), 0.0);\n' +
        '  col += vec3(1.0,0.86,0.62) * (pow(sd, 260.0) * 2.2 + pow(sd, 9.0) * 0.18);\n' +
        '  gl_FragColor = vec4(col, 1.0);\n' +
        '  #include <tonemapping_fragment>\n' +
        '  #include <encodings_fragment>\n' +
        '}'
    });
    var m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    return m;
  };

  /* ---------------- ripples ---------------- */
  var MAX_RIPPLES = 20;
  var rippleData = [];
  var rippleVecs = [];
  for (var ri = 0; ri < MAX_RIPPLES; ri++) rippleVecs.push(new THREE.Vector4(0, 0, -1000, 0));

  G3.ripples = {
    add: function (x, z, amp) {
      rippleData.push({ x: x, z: z, t0: G3.time, amp: amp });
      if (rippleData.length > MAX_RIPPLES) rippleData.shift();
    },
    uniforms: {
      uTime: { value: 0 },
      uRipples: { value: rippleVecs },
      uRippleCount: { value: 0 }
    },
    update: function () {
      var u = G3.ripples.uniforms;
      u.uTime.value = G3.time;
      var n = 0;
      for (var i = 0; i < rippleData.length; i++) {
        var r = rippleData[i];
        if (G3.time - r.t0 > 6.0) continue;
        rippleVecs[n].set(r.x, r.z, r.t0, r.amp);
        n++;
      }
      u.uRippleCount.value = n;
    }
  };

  /* ---------------- water ---------------- */
  var WAVE_GLSL = [
    'uniform float uTime;',
    'uniform vec4 uRipples[' + MAX_RIPPLES + '];',
    'uniform int uRippleCount;',
    'float waveH(vec2 p){',
    '  float h = 0.0;',
    '  h += 0.011 * sin(p.x * 1.7 + uTime * 0.85);',
    '  h += 0.009 * sin(p.y * 2.1 - uTime * 1.05 + 1.7);',
    '  h += 0.006 * sin((p.x + p.y) * 3.3 + uTime * 1.5);',
    '  for(int i = 0; i < ' + MAX_RIPPLES + '; i++){',
    '    if(i >= uRippleCount) break;',
    '    vec4 r = uRipples[i];',
    '    float age = uTime - r.z;',
    '    if(age < 0.0 || age > 6.0) continue;',
    '    float d = distance(p, r.xy);',
    '    float front = d - age * 1.25;',
    '    float env = exp(-age * 1.05) * exp(-d * 0.30) * exp(-front * front * 1.5) * smoothstep(0.0, 0.10, age);',
    '    h += r.w * sin(front * 7.5) * env;',
    '  }',
    '  return clamp(h, -0.22, 0.22);',
    '}'
  ].join('\n');

  G3.buildWater = function () {
    var geo = new THREE.PlaneGeometry(15, 15, 110, 110);
    geo.rotateX(-Math.PI / 2);
    var mat = new THREE.MeshStandardMaterial({
      color: 0x071c22,
      roughness: 0.16,
      metalness: 0.18,
      transparent: true,
      opacity: 0.97,
      side: THREE.DoubleSide
    });
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = G3.ripples.uniforms.uTime;
      shader.uniforms.uRipples = G3.ripples.uniforms.uRipples;
      shader.uniforms.uRippleCount = G3.ripples.uniforms.uRippleCount;
      shader.vertexShader = WAVE_GLSL + '\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        [
          'vec3 objectNormal = vec3( normal );',
          '{',
          '  float e = 0.14;',
          '  float h0 = waveH(position.xz);',
          '  float hx = waveH(position.xz + vec2(e, 0.0));',
          '  float hz = waveH(position.xz + vec2(0.0, e));',
          '  objectNormal = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));',
          '}'
        ].join('\n')
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        [
          'vec3 transformed = vec3( position );',
          'transformed.y += waveH(position.xz);'
        ].join('\n')
      );
      mat.userData.shader = shader;
    };
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WATER_LEVEL;
    mesh.receiveShadow = true;
    return mesh;
  };

  /* ---------------- drips falling from the mouth ---------------- */
  var dropGeo = new THREE.SphereGeometry(1, 10, 8);
  var dropMat = new THREE.MeshStandardMaterial({
    color: 0x9fd8de,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.85
  });
  var drops = [];

  G3.drops = {
    spawn: function (pos, vel, scale, isSplash) {
      if (drops.length > 26) return;
      var m = new THREE.Mesh(dropGeo, dropMat);
      m.position.copy(pos);
      m.scale.setScalar(scale || 0.035);
      m.scale.y *= 1.6;
      G3.scene.add(m);
      drops.push({ mesh: m, vel: vel.clone(), life: 0, splash: !!isSplash });
    },
    update: function (dt) {
      for (var i = drops.length - 1; i >= 0; i--) {
        var d = drops[i];
        d.life += dt;
        d.vel.y -= 9.81 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        /* stretch along the fall direction */
        d.mesh.scale.y = (0.035 * 1.6) * (1 + Math.min(1.2, Math.abs(d.vel.y) * 0.16));
        var p = d.mesh.position;
        var ground = G3.isWater(p.x, p.z) ? WATER_LEVEL : G3.terrainHeight(p.x, p.z);
        if (p.y <= ground + 0.012) {
          if (G3.isWater(p.x, p.z) && !d.splash) {
            G3.ripples.add(p.x, p.z, 0.30 + Math.random() * 0.16);
            /* tiny secondary splash (no further ripples) */
            for (var k = 0; k < 2; k++) {
              G3.drops.spawn(
                new THREE.Vector3(p.x, ground + 0.02, p.z),
                new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.55 + Math.random() * 0.4, (Math.random() - 0.5) * 0.5),
                0.018,
                true
              );
            }
          }
          G3.scene.remove(d.mesh);
          drops.splice(i, 1);
        } else if (d.life > 4) {
          G3.scene.remove(d.mesh);
          drops.splice(i, 1);
        }
      }
    }
  };

  /* ---------------- floating dust motes (atmosphere) ---------------- */
  G3.buildDust = function () {
    var n = 160;
    var geo = new THREE.BufferGeometry();
    var pts = new Float32Array(n * 3);
    var rnd = G3.mulberry32(4242);
    for (var i = 0; i < n; i++) {
      var r = 4 + rnd() * 22, a = rnd() * TAU;
      pts[i * 3] = Math.cos(a) * r;
      pts[i * 3 + 1] = 0.4 + rnd() * 5.5;
      pts[i * 3 + 2] = Math.sin(a) * r;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    var mat = new THREE.PointsMaterial({
      color: 0xf3e6c8,
      size: 0.075,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      sizeAttenuation: true
    });
    var p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    return p;
  };
})();
