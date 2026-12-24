/* Procedural giraffes: coat textures, articulated skeleton, IK legs, walking feet. */
(function () {
  'use strict';
  var G = window.G;
  var TAU = G.TAU;
  var DOWN = new THREE.Vector3(0, -1, 0);
  var UP = new THREE.Vector3(0, 1, 0);
  var X_AXIS = new THREE.Vector3(1, 0, 0);
  var SPHERE = new THREE.SphereGeometry(1, 24, 16);
  var SMALL_SPHERE = new THREE.SphereGeometry(1, 14, 10);

  function V(x, y, z) { return new THREE.Vector3(x, y, z); }

  /* ----------------------------------------------------------- coat texture
     A seamless, warped Voronoi mosaic: each cell is a giraffe patch, the gaps
     between cells are the pale connective hair.  Adult and calf get entirely
     separate palettes, patch counts, gap widths and edge softness. */
  function hexRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function makeCoatTexture(kind) {
    var adult = kind === 'adult';
    var S = adult ? 768 : 640;
    var canvas = document.createElement('canvas');
    canvas.width = S; canvas.height = S;
    var ctx = canvas.getContext('2d');
    var img = ctx.createImageData(S, S);
    var rng = G.mulberry32(adult ? 13791 : 40217);

    var patchHex = adult
      ? ['#773813', '#884217', '#692f10', '#934b1b', '#7f3c15', '#8e4518']
      : ['#a15826', '#b36a33', '#97501f', '#ba773f', '#a9612b'];
    var cream = hexRgb(adult ? '#e3c48f' : '#f1ddb9');
    var patches = patchHex.map(hexRgb);
    var cells = [];
    var n = adult ? 25 : 37;
    for (var i = 0; i < n; i++) {
      cells.push({
        x: rng(), y: rng(),
        c: patches[Math.floor(rng() * patches.length)],
        shade: 0.90 + rng() * 0.18
      });
    }
    var gap0 = adult ? 0.020 : 0.014;
    var gap1 = adult ? 0.047 : 0.041;
    var warp = adult ? 0.040 : 0.033;
    var data = img.data;
    var idx = 0;
    for (var y = 0; y < S; y++) {
      var v = y / S;
      for (var x = 0; x < S; x++) {
        var u = x / S;
        // periodic domain warp makes the Voronoi cells look like organic hide patches
        var wu = u + warp * Math.sin(v * TAU * 3.0 + 0.7) + 0.55 * warp * Math.sin((u + v) * TAU * 2.0 + 1.9);
        var wv = v + warp * Math.sin(u * TAU * 2.0 + 1.3) + 0.5 * warp * Math.sin((u - v) * TAU * 3.0 + 0.4);
        var d1 = 1e9, d2 = 1e9, best = 0;
        for (var k = 0; k < n; k++) {
          var c = cells[k];
          var dx = Math.abs(wu - c.x); if (dx > 0.5) dx = 1 - dx;
          var dy = Math.abs(wv - c.y); if (dy > 0.5) dy = 1 - dy;
          var dd = dx * dx * 1.0 + dy * dy * 1.22;
          if (dd < d1) { d2 = d1; d1 = dd; best = k; }
          else if (dd < d2) { d2 = dd; }
        }
        var gap = Math.sqrt(d2) - Math.sqrt(d1);
        var edge = G.smoothstep(gap0, gap1, gap);
        var pc = cells[best];
        // subtle darker rim inside each patch and a little blotchy variation
        var rim = 1.0 - 0.16 * (1.0 - G.smoothstep(gap1, gap1 + 0.035, gap));
        var blotch = 0.045 * Math.sin(u * 53.0 + pc.x * 9.0) * Math.cos(v * 47.0 + pc.y * 11.0);
        var t = edge;
        var rr = G.lerp(cream[0], pc.c[0] * pc.shade * rim, t) * (1 + blotch * t);
        var gg = G.lerp(cream[1], pc.c[1] * pc.shade * rim, t) * (1 + blotch * t);
        var bb = G.lerp(cream[2], pc.c[2] * pc.shade * rim, t) * (1 + blotch * t);
        var grain = (rng() - 0.5) * 9.0;
        data[idx++] = G.clamp(rr + grain, 0, 255);
        data[idx++] = G.clamp(gg + grain, 0, 255);
        data[idx++] = G.clamp(bb + grain, 0, 255);
        data[idx++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  function makeLegTexture(kind) {
    var adult = kind === 'adult';
    var W = 256, H = 512;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    if (adult) {
      grad.addColorStop(0.0, '#e7c894');
      grad.addColorStop(0.55, '#e2c18c');
      grad.addColorStop(0.86, '#cfae7c');
      grad.addColorStop(1.0, '#a67e55');
    } else {
      grad.addColorStop(0.0, '#f2dcb6');
      grad.addColorStop(0.6, '#eed5ac');
      grad.addColorStop(0.88, '#dcbd92');
      grad.addColorStop(1.0, '#b08a61');
    }
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    var rng = G.mulberry32(adult ? 8821 : 9931);
    var cols = adult ? ['#7a3b16', '#8a451a', '#6c3212'] : ['#a55c29', '#b36b36', '#995122'];
    var count = adult ? 34 : 42;
    for (var i = 0; i < count; i++) {
      // image top = top of the leg.  Spots are denser and larger near the knee and
      // fade away into the pale lower leg.
      var fy = Math.pow(rng(), 1.25) * 0.80;       // 0 (top) .. 0.80
      var y = fy * H;
      var x = rng() * W;
      var size = (adult ? 22 : 17) * (1.15 - fy) * (0.65 + rng() * 0.65);
      var alpha = (1.0 - G.smoothstep(0.52, 0.82, fy)) * (0.72 + rng() * 0.2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * TAU);
      var g2 = ctx.createRadialGradient(0, 0, size * 0.15, 0, 0, size);
      var col = cols[Math.floor(rng() * cols.length)];
      g2.addColorStop(0, col);
      g2.addColorStop(0.72, col);
      g2.addColorStop(1, 'rgba(140,82,40,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.ellipse(0, 0, size * (0.75 + rng() * 0.4), size * (0.6 + rng() * 0.25), 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  function cloneTex(tex, rx, ry, ox, oy) {
    var t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.offset.set(ox || 0, oy || 0);
    t.needsUpdate = true;
    return t;
  }

  function std(opts) {
    var m = new THREE.MeshStandardMaterial(opts);
    m.roughness = opts.roughness === undefined ? 0.86 : opts.roughness;
    m.metalness = opts.metalness === undefined ? 0.0 : opts.metalness;
    return m;
  }

  /* --------------------------------------------------------- proportions */
  var ADULT = {
    kind: 'adult', name: 'mother',
    bodyY: 2.60,
    bodyR: [0.36, 0.49, 0.88],
    bodyCenter: [0, 0.10, -0.02],
    hipX: 0.22, shoulderZ: 0.52, hipZ: -0.56, jointY: 0.02,
    L1: 1.31, L2: 1.34, hoofH: 0.115,
    upperR: [0.145, 0.090], lowerR: [0.080, 0.054],
    stride: 0.56, lift: 0.17, swingDur: 0.24,
    stepThreshold: 0.12,
    neckL: 1.72, neckBase: [0, 0.20, 0.58], neckR0: 0.215, neckR1: 0.105,
    maneR: 0.030,
    standAngles: [62, 68, 50],
    drinkAngles: [-50, -60, -42],
    headPitchStand: 0.55, headPitchDrink: 0.26,
    headScale: 1.0, earScale: 1.0, ossiconeScale: 1.0,
    bodyDrop: 1.00, bodyPitch: 0.20,
    frontSpreadX: 0.38, frontSpreadZ: -0.08,
    tailSeg: 0.30, tailR: 0.030, tuft: 0.11,
    gaitOffsets: [0.30, 0.80, 0.05, 0.55],
    bobAmp: 0.020
  };

  var CALF = {
    kind: 'calf', name: 'calf',
    bodyY: 1.42,
    bodyR: [0.235, 0.315, 0.54],
    bodyCenter: [0, 0.06, -0.02],
    hipX: 0.14, shoulderZ: 0.34, hipZ: -0.36, jointY: 0.015,
    L1: 0.715, L2: 0.725, hoofH: 0.075,
    upperR: [0.095, 0.058], lowerR: [0.052, 0.036],
    stride: 0.30, lift: 0.12, swingDur: 0.19,
    stepThreshold: 0.08,
    neckL: 0.88, neckBase: [0, 0.12, 0.36], neckR0: 0.128, neckR1: 0.070,
    maneR: 0.022,
    standAngles: [48, 62, 40],
    drinkAngles: [-50, -62, -44],
    headPitchStand: 0.34, headPitchDrink: 0.26,
    headScale: 0.63, earScale: 1.28, ossiconeScale: 0.36,
    bodyDrop: 0.55, bodyPitch: 0.15,
    frontSpreadX: 0.18, frontSpreadZ: -0.04,
    tailSeg: 0.18, tailR: 0.020, tuft: 0.075,
    gaitOffsets: [0.28, 0.78, 0.03, 0.53],
    bobAmp: 0.014
  };

  /* ================================================================ Giraffe */
  function Giraffe(scene, cfg) {
    this.cfg = cfg;
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = cfg.name;
    scene.add(this.root);

    this.time = 0;
    this._lastStanceStep = -10;
    this.phase = 0;

    this._buildMaterials();
    this._buildBody();
    this._buildNeck();
    this._buildHead();
    this._buildTail();
    this._buildLegs();
    this._buildDebugPoints();
  }

  Giraffe.prototype._buildMaterials = function () {
    var cfg = this.cfg;
    var coat = makeCoatTexture(cfg.kind);
    var legTex = makeLegTexture(cfg.kind);
    this.texCoat = coat;
    this.matBody = std({ map: cloneTex(coat, 2.0, 1.0, 0.13, 0.21), roughness: 0.88 });
    this.matNeck = std({ map: cloneTex(coat, 0.9, 2.0, 0.37, 0.05), roughness: 0.88 });
    this.matMane = std({ map: cloneTex(coat, 0.9, 2.0, 0.37, 0.05), roughness: 0.88 });
    this.matHead = std({ map: cloneTex(coat, 1.0, 0.7, 0.22, 0.61), roughness: 0.88 });
    this.matUpper = std({ map: cloneTex(coat, 1.0, 0.9, 0.57, 0.33), roughness: 0.88 });
    this.matLower = std({ map: cloneTex(legTex, 1.0, 1.0), roughness: 0.9 });
    this.matMuzzle = std({ color: 0xd0ad7f, roughness: 0.9 });
    this.matChest = std({ color: cfg.kind === 'adult' ? 0xe2c79c : 0xefd9b4, roughness: 0.92 });
    this.matDark = std({ color: 0x33231a, roughness: 0.82 });
    this.matHorn = std({ color: 0x4a3222, roughness: 0.9 });
    this.matHoof = std({ color: 0x2b2019, roughness: 0.55 });
    this.matEar = std({ color: 0xd9b88d, roughness: 0.92 });
    this.matEarInner = std({ color: 0xb88778, roughness: 0.95 });
    this.matEye = std({ color: 0x0c0806, roughness: 0.12 });
    this.matGlint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.matMouth = std({ color: 0x4a2621, roughness: 0.8 });
    this.matManeHair = std({ color: 0x3d2717, roughness: 1.0 });
  };

  Giraffe.prototype._buildBody = function () {
    var cfg = this.cfg;
    this.body = new THREE.Group();
    this.root.add(this.body);

    // main barrel, custom tapered ellipsoid
    var geo = new THREE.SphereGeometry(1, 44, 30);
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var widen = 0.85 + 0.15 * G.smoothstep(-0.85, 0.45, z);
      p.setXYZ(i, x * cfg.bodyR[0] * widen, y * cfg.bodyR[1] + 0.055 * z, z * cfg.bodyR[2]);
    }
    geo.computeVertexNormals();
    var torso = new THREE.Mesh(geo, this.matBody);
    torso.position.set(cfg.bodyCenter[0], cfg.bodyCenter[1], cfg.bodyCenter[2]);
    torso.castShadow = true; torso.receiveShadow = false;
    this.body.add(torso);

    // withers and rump give the back a giraffe's sloping profile
    var withers = new THREE.Mesh(SPHERE, this.matBody);
    withers.scale.set(cfg.bodyR[0] * 0.78, cfg.bodyR[1] * 0.74, cfg.bodyR[2] * 0.38);
    withers.position.set(0, cfg.bodyCenter[1] + cfg.bodyR[1] * 0.24, cfg.shoulderZ - 0.08);
    withers.castShadow = true;
    this.body.add(withers);

    var rump = new THREE.Mesh(SPHERE, this.matBody);
    rump.scale.set(cfg.bodyR[0] * 0.84, cfg.bodyR[1] * 0.82, cfg.bodyR[2] * 0.42);
    rump.position.set(0, cfg.bodyCenter[1] + 0.01, cfg.hipZ - 0.06);
    rump.castShadow = true;
    this.body.add(rump);

  };

  Giraffe.prototype._buildNeck = function () {
    var cfg = this.cfg;
    var segs = 16, radial = 12;
    var vcount = (segs + 1) * (radial + 1);
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(vcount * 3);
    var nor = new Float32Array(vcount * 3);
    var uv = new Float32Array(vcount * 2);
    var indices = [];
    for (var j = 0; j <= segs; j++) {
      for (var i = 0; i <= radial; i++) {
        var vi = j * (radial + 1) + i;
        uv[vi * 2] = j / segs;
        uv[vi * 2 + 1] = i / radial;
      }
    }
    for (var j2 = 0; j2 < segs; j2++) {
      for (var i2 = 0; i2 < radial; i2++) {
        var a = j2 * (radial + 1) + i2;
        var b = a + radial + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(indices);
    this.neckGeo = geo;
    this.neckSegs = segs; this.neckRadial = radial;
    this.neck = new THREE.Mesh(geo, this.matNeck);
    this.neck.castShadow = true;
    this.neck.frustumCulled = false;
    this.body.add(this.neck);

    // dark mane ridge running along the dorsal side of the neck
    var mgeo = new THREE.BufferGeometry();
    var mpos = new Float32Array(vcount * 3);
    var mnor = new Float32Array(vcount * 3);
    mgeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
    mgeo.setAttribute('normal', new THREE.BufferAttribute(mnor, 3));
    mgeo.setIndex(indices.slice());
    this.maneGeo = mgeo;
    this.mane = new THREE.Mesh(mgeo, this.matManeHair);
    this.mane.castShadow = true;
    this.mane.frustumCulled = false;
    this.body.add(this.mane);

    this.neckPts = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  };

  Giraffe.prototype._buildHead = function () {
    var cfg = this.cfg;
    var hs = cfg.headScale;
    var head = new THREE.Group();
    head.scale.setScalar(hs);
    this.head = head;
    this.body.add(head);

    function add(mesh, sx, sy, sz, x, y, z, mat) {
      mesh.geometry = mesh.geometry;
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      return mesh;
    }

    // cranium, forehead and long face
    var cranium = new THREE.Mesh(SPHERE, this.matHead);
    cranium.scale.set(0.136, 0.150, 0.205); cranium.position.set(0, 0.020, 0.02);
    cranium.castShadow = true; head.add(cranium);

    var face = new THREE.Mesh(SPHERE, this.matHead);
    face.scale.set(0.102, 0.110, 0.205); face.position.set(0, -0.020, 0.205);
    face.castShadow = true; head.add(face);

    var cheek = new THREE.Mesh(SPHERE, this.matHead);
    cheek.scale.set(0.112, 0.125, 0.125); cheek.position.set(0, -0.022, 0.075);
    cheek.castShadow = true; head.add(cheek);

    var browL = new THREE.Mesh(SPHERE, this.matHead);
    browL.scale.set(0.050, 0.032, 0.070); browL.position.set(-0.092, 0.086, 0.070);
    browL.castShadow = true; head.add(browL);
    var browR = browL.clone(); browR.position.x = 0.092; head.add(browR);

    // soft, pale muzzle
    var muzzle = new THREE.Mesh(SPHERE, this.matMuzzle);
    muzzle.scale.set(0.088, 0.088, 0.108); muzzle.position.set(0, -0.046, 0.385);
    muzzle.castShadow = true; head.add(muzzle);

    // nostrils
    for (var s = -1; s <= 1; s += 2) {
      var nostril = new THREE.Mesh(SMALL_SPHERE, this.matDark);
      nostril.scale.set(0.018, 0.013, 0.022); nostril.position.set(s * 0.050, -0.042, 0.462);
      head.add(nostril);
    }

    // mouth cavity (visible when the jaw opens)
    var mouth = new THREE.Mesh(SMALL_SPHERE, this.matMouth);
    mouth.scale.set(0.065, 0.018, 0.110); mouth.position.set(0, -0.072, 0.375);
    head.add(mouth);

    // eyes
    this.eyes = [];
    for (var s2 = -1; s2 <= 1; s2 += 2) {
      var eye = new THREE.Mesh(SMALL_SPHERE, this.matEye);
      eye.scale.set(0.028, 0.030, 0.030); eye.position.set(s2 * 0.116, 0.042, 0.100);
      head.add(eye);
      var glint = new THREE.Mesh(SMALL_SPHERE, this.matGlint);
      glint.scale.set(0.007, 0.007, 0.007); glint.position.set(s2 * 0.133, 0.052, 0.114);
      head.add(glint);
      this.eyes.push(eye);
    }

    // ears on little pivots so they can flick independently
    this.ears = [];
    for (var s3 = -1; s3 <= 1; s3 += 2) {
      var ear = new THREE.Group();
      ear.position.set(s3 * 0.102, 0.112, -0.035);
      ear.rotation.z = -s3 * 0.92;
      ear.rotation.x = -0.15;
      var es = cfg.earScale;
      var outer = new THREE.Mesh(SPHERE, this.matEar);
      outer.scale.set(0.050 * es, 0.128 * es, 0.030 * es); outer.position.set(0, 0.105 * es, 0);
      outer.castShadow = true; ear.add(outer);
      var inner = new THREE.Mesh(SPHERE, this.matEarInner);
      inner.scale.set(0.030 * es, 0.087 * es, 0.014 * es); inner.position.set(0, 0.108 * es, 0.022 * es);
      ear.add(inner);
      head.add(ear);
      this.ears.push(ear);
    }

    // ossicones: blunt horn knobs; the calf's are short and tufted
    this.ossicones = [];
    var os = cfg.ossiconeScale;
    for (var s4 = -1; s4 <= 1; s4 += 2) {
      var og = new THREE.Group();
      og.position.set(s4 * 0.064, 0.148, -0.022);
      og.rotation.z = -s4 * 0.16;
      og.rotation.x = -0.12;
      var stalkH = 0.165 * os;
      var stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.019 * os, 0.030 * os, stalkH, 8), this.matHorn);
      stalk.position.y = stalkH * 0.5; stalk.castShadow = true; og.add(stalk);
      var knob = new THREE.Mesh(SMALL_SPHERE, this.matHorn);
      knob.scale.setScalar(0.036 * os + 0.006); knob.position.y = stalkH + 0.010; knob.castShadow = true; og.add(knob);
      if (cfg.kind === 'calf') {
        var tuft = new THREE.Mesh(SMALL_SPHERE, this.matManeHair);
        tuft.scale.set(0.030, 0.022, 0.030); tuft.position.y = stalkH + 0.020; og.add(tuft);
      }
      head.add(og);
      this.ossicones.push(og);
    }
    // small median forehead bump, characteristic of giraffes
    var bump = new THREE.Mesh(SMALL_SPHERE, this.matHead);
    bump.scale.set(0.036, 0.030, 0.042); bump.position.set(0, 0.128, 0.085);
    head.add(bump);

    // articulated lower jaw
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.072, 0.05);
    var jawMesh = new THREE.Mesh(SPHERE, this.matMuzzle);
    jawMesh.scale.set(0.076, 0.044, 0.195); jawMesh.position.set(0, -0.018, 0.205);
    jawMesh.castShadow = true;
    this.jaw.add(jawMesh);
    head.add(this.jaw);

    this.headPitch = 0;
  };

  Giraffe.prototype._buildTail = function () {
    var cfg = this.cfg;
    this.tail = [];
    var parent = this.body;
    for (var i = 0; i < 3; i++) {
      var g = new THREE.Group();
      if (i === 0) {
        g.position.set(0, cfg.bodyCenter[1] + 0.10, cfg.hipZ - cfg.bodyR[2] * 0.38 - 0.02);
        g.rotation.x = 0.62;
      } else {
        g.position.set(0, -cfg.tailSeg * 0.93, 0);
        g.rotation.x = 0.10;
      }
      var r0 = cfg.tailR * (1.0 - i * 0.16), r1 = cfg.tailR * (0.84 - i * 0.16);
      var seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, cfg.tailSeg, 7), this.matManeHair);
      seg.position.y = -cfg.tailSeg * 0.5;
      seg.castShadow = true;
      g.add(seg);
      parent.add(g);
      parent = g;
      this.tail.push(g);
    }
    var tuft = new THREE.Mesh(SMALL_SPHERE, this.matManeHair);
    tuft.scale.set(cfg.tuft * 0.62, cfg.tuft * 1.25, cfg.tuft * 0.62);
    tuft.position.set(0, -cfg.tailSeg * 0.92, 0);
    tuft.castShadow = true;
    parent.add(tuft);
  };

  Giraffe.prototype._buildLegs = function () {
    var cfg = this.cfg;
    this.legs = [];
    // index order: front-left, front-right, hind-left, hind-right
    var specs = [
      { front: true, side: -1 }, { front: true, side: 1 },
      { front: false, side: -1 }, { front: false, side: 1 }
    ];
    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];
      var upper = new THREE.Group();
      var lower = new THREE.Group();
      this.root.add(upper);
      this.root.add(lower);

      // CylinderGeometry(radiusTop, radiusBottom, ...).  Local +Y is the hip end,
      // so the thicker end (upperR[0]) is the top and the knee end is thinner.
      var upMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.upperR[0], cfg.upperR[1], cfg.L1, 14, 4),
        this.matUpper
      );
      upMesh.position.y = -cfg.L1 * 0.5;
      upMesh.castShadow = true;
      upper.add(upMesh);

      var shoulder = new THREE.Mesh(SPHERE, this.matUpper);
      shoulder.scale.set(cfg.upperR[0] * 1.35, cfg.upperR[0] * 1.75, cfg.upperR[0] * 1.45);
      shoulder.position.y = -cfg.L1 * 0.06;
      shoulder.castShadow = true;
      upper.add(shoulder);

      var knee = new THREE.Mesh(SMALL_SPHERE, this.matUpper);
      knee.scale.set(cfg.upperR[1] * 1.16, cfg.upperR[1] * 1.3, cfg.upperR[1] * 1.2);
      knee.position.y = -cfg.L1;
      knee.castShadow = true;
      upper.add(knee);

      var lowMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.lowerR[0], cfg.lowerR[1], cfg.L2, 12, 3),
        this.matLower
      );
      lowMesh.position.y = -cfg.L2 * 0.5;
      lowMesh.castShadow = true;
      lower.add(lowMesh);

      var fetlock = new THREE.Mesh(SMALL_SPHERE, this.matLower);
      fetlock.scale.set(cfg.lowerR[1] * 1.35, cfg.lowerR[1] * 1.35, cfg.lowerR[1] * 1.45);
      fetlock.position.y = -cfg.L2;
      fetlock.castShadow = true;
      lower.add(fetlock);

      var hoof = new THREE.Mesh(
        new THREE.CylinderGeometry(cfg.lowerR[1] * 1.25, cfg.lowerR[1] * 1.62, cfg.hoofH, 12, 1),
        this.matHoof
      );
      hoof.position.set(0, -cfg.L2 - cfg.hoofH * 0.5, 0.008);
      hoof.castShadow = true;
      lower.add(hoof);

      var restX = sp.side * (cfg.hipX + (sp.front ? 0.015 : 0.035));
      var restZ = sp.front ? cfg.shoulderZ + 0.02 : cfg.hipZ - 0.03;
      this.legs.push({
        index: i, front: sp.front, side: sp.side,
        restX: restX, restZ: restZ,
        hipX: sp.side * cfg.hipX,
        hipZ: sp.front ? cfg.shoulderZ : cfg.hipZ,
        upper: upper, lower: lower,
        planted: new THREE.Vector2(0, 0),
        from: new THREE.Vector2(0, 0), to: new THREE.Vector2(0, 0),
        swinging: false, swingT: 0, swingDur: cfg.swingDur,
        nextStepDist: cfg.gaitOffsets[i] * cfg.stride,
        targetLocal: V(0, cfg.hoofH, 0),
        liftNow: 0,
        plantedGround: 0,
        reachError: 0
      });
    }
  };

  Giraffe.prototype._buildDebugPoints = function () {
    this.debug = {};
  };

  /* ---------------------------------------------- placement / initial feet */
  Giraffe.prototype.resetFeet = function (x, z, yaw) {
    var cfg = this.cfg;
    var cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (var i = 0; i < this.legs.length; i++) {
      var leg = this.legs[i];
      var lx = leg.restX, lz = leg.restZ;
      // include initial drink spread if any
      leg.planted.set(x + lx * cos + lz * sin, z - lx * sin + lz * cos);
      leg.from.copy(leg.planted); leg.to.copy(leg.planted);
      leg.swinging = false; leg.swingT = 0;
      leg.nextStepDist = cfg.gaitOffsets[i] * cfg.stride;
    }
  };

  Giraffe.prototype._localToWorldXZ = function (lx, lz, out) {
    var yaw = this.root.rotation.y, cos = Math.cos(yaw), sin = Math.sin(yaw);
    out.x = this.root.position.x + lx * cos + lz * sin;
    out.y = this.root.position.z - lx * sin + lz * cos;
    return out;
  };

  /* ------------------------------------------------------------ neck update */
  Giraffe.prototype._updateNeck = function (anglesDeg) {
    var cfg = this.cfg;
    var seg = cfg.neckL / 3;
    var p0 = this.neckPts[0].set(cfg.neckBase[0], cfg.neckBase[1], cfg.neckBase[2]);
    var p1 = this.neckPts[1], p2 = this.neckPts[2], p3 = this.neckPts[3];
    var a0 = THREE.MathUtils.degToRad(anglesDeg[0]);
    var a1 = THREE.MathUtils.degToRad(anglesDeg[1]);
    var a2 = THREE.MathUtils.degToRad(anglesDeg[2]);
    p1.set(p0.x, p0.y + Math.sin(a0) * seg, p0.z + Math.cos(a0) * seg);
    p2.set(p1.x, p1.y + Math.sin(a1) * seg, p1.z + Math.cos(a1) * seg);
    p3.set(p2.x, p2.y + Math.sin(a2) * seg, p2.z + Math.cos(a2) * seg);

    var segs = this.neckSegs, radial = this.neckRadial;
    var pos = this.neckGeo.attributes.position.array;
    var nor = this.neckGeo.attributes.normal.array;
    var mpos = this.maneGeo.attributes.position.array;
    var mnor = this.maneGeo.attributes.normal.array;
    var c = new THREE.Vector3(), tan = new THREE.Vector3(), B = new THREE.Vector3();
    var r0 = cfg.neckR0, r1 = cfg.neckR1;
    for (var j = 0; j <= segs; j++) {
      var t = j / segs, it = 1 - t;
      // cubic Bezier and derivative
      var b0 = it * it * it, b1 = 3 * it * it * t, b2 = 3 * it * t * t, b3 = t * t * t;
      c.set(
        b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
        b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
        b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
      );
      tan.set(
        3 * it * it * (p1.x - p0.x) + 6 * it * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
        3 * it * it * (p1.y - p0.y) + 6 * it * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
        3 * it * it * (p1.z - p0.z) + 6 * it * t * (p2.z - p1.z) + 3 * t * t * (p3.z - p2.z)
      ).normalize();
      B.crossVectors(tan, X_AXIS).normalize();
      var radius = G.lerp(r0, r1, Math.pow(t, 0.72));
      radius *= 1.0 + 0.07 * Math.sin(Math.PI * t);
      for (var i = 0; i <= radial; i++) {
        var ang = (i / radial) * TAU;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        var nx = ca, ny = B.y * sa, nz = B.z * sa;
        var vi = (j * (radial + 1) + i) * 3;
        pos[vi] = c.x + nx * radius;
        pos[vi + 1] = c.y + ny * radius;
        pos[vi + 2] = c.z + nz * radius;
        nor[vi] = nx; nor[vi + 1] = ny; nor[vi + 2] = nz;

        var mr = cfg.maneR * (1.0 - 0.35 * t);
        var mx = c.x + nx * mr + B.x * (radius * 0.94);
        var my = c.y + ny * mr + B.y * (radius * 0.94);
        var mz = c.z + nz * mr + B.z * (radius * 0.94);
        mpos[vi] = mx; mpos[vi + 1] = my; mpos[vi + 2] = mz;
        mnor[vi] = nx; mnor[vi + 1] = ny; mnor[vi + 2] = nz;
      }
    }
    this.neckGeo.attributes.position.needsUpdate = true;
    this.neckGeo.attributes.normal.needsUpdate = true;
    this.maneGeo.attributes.position.needsUpdate = true;
    this.maneGeo.attributes.normal.needsUpdate = true;
    this.neckGeo.computeBoundingSphere();
    this.maneGeo.computeBoundingSphere();
    return THREE.MathUtils.degToRad(anglesDeg[2]);
  };

  /* ------------------------------------------------------------- foot update */
  Giraffe.prototype._updateFoot = function (leg, state, time, dt, desiredLocal, swingCountRef) {
    var cfg = this.cfg;
    var dw = this._localToWorldXZ(desiredLocal.x, desiredLocal.z, { x: 0, y: 0 });
    var gap = Math.hypot(dw.x - leg.planted.x, dw.y - leg.planted.y);

    if (leg.swinging) {
      leg.swingT += dt / leg.swingDur;
      if (leg.swingT >= 1) {
        leg.swingT = 1;
        leg.swinging = false;
        leg.planted.copy(leg.to);
        swingCountRef.n--;
      }
    } else {
      var start = false;
      if (state.moving && state.dist >= leg.nextStepDist) {
        start = true;
      } else if (gap > (state.moving ? cfg.stride * 1.0 : cfg.stepThreshold) && swingCountRef.n < 3 && (time - this._lastStanceStep) > 0.075) {
        // catches feet left behind by a turn, spread or stumble
        start = true;
        this._lastStanceStep = time;
      }
      if (start) {
        leg.swinging = true;
        leg.swingT = 0;
        leg.from.copy(leg.planted);
        leg.to.copy(dw);
        if (state.moving) {
          var lead = cfg.swingDur * 0.50;
          leg.to.x += state.velX * lead;
          leg.to.y += state.velZ * lead;
          // advance to the next gait beat; keep a little phase lead if very late
          leg.nextStepDist += cfg.stride;
          if (leg.nextStepDist < state.dist + cfg.stride * 0.35) {
            leg.nextStepDist = state.dist + cfg.stride * 0.75;
          }
        } else {
          leg.nextStepDist = state.dist + cfg.stride;
        }
        swingCountRef.n++;
      }
    }

    var wx, wz, lift = 0;
    if (leg.swinging) {
      var u = leg.swingT;
      var e = G.easeInOut(u);
      wx = G.lerp(leg.from.x, leg.to.x, e);
      wz = G.lerp(leg.from.y, leg.to.y, e);
      lift = Math.sin(Math.PI * u) * cfg.lift;
    } else {
      wx = leg.planted.x; wz = leg.planted.y;
    }
    leg.liftNow = lift;
    var ground = G.terrainHeight(wx, wz);
    leg.plantedGround = ground;

    // convert world foot position back into animal-local coordinates
    var dx = wx - this.root.position.x, dz = wz - this.root.position.z;
    var yaw = this.root.rotation.y, cos = Math.cos(yaw), sin = Math.sin(yaw);
    var lx = dx * cos - dz * sin;
    var lz = dx * sin + dz * cos;
    leg.targetLocal.set(lx, ground + cfg.hoofH + lift - this.root.position.y, lz);
  };

  /* ------------------------------------------------------------------- IK */
  Giraffe.prototype._placeLeg = function (leg) {
    var cfg = this.cfg;
    var hip = V(leg.hipX, cfg.jointY, leg.hipZ).applyMatrix4(this.body.matrix);
    var target = leg.targetLocal;
    var dx = target.x - hip.x, dy = target.y - hip.y, dz = target.z - hip.z;
    var D = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var maxD = cfg.L1 + cfg.L2 - 0.006;
    var minD = Math.abs(cfg.L1 - cfg.L2) + 0.06;
    var d = G.clamp(D, minD, maxD);
    leg.reachError = D - d;
    var ux = dx / D, uy = dy / D, uz = dz / D;

    var a = (cfg.L1 * cfg.L1 - cfg.L2 * cfg.L2 + d * d) / (2 * d);
    var h = Math.sqrt(Math.max(0, cfg.L1 * cfg.L1 - a * a));
    // pole: knees of the forelegs fold forward, hocks of the hind legs fold back
    var px = leg.side * 0.10, py = 0, pz = leg.front ? 1.0 : -1.0;
    var dot = px * ux + py * uy + pz * uz;
    px -= ux * dot; py -= uy * dot; pz -= uz * dot;
    var pl = Math.sqrt(px * px + py * py + pz * pz) || 1;
    px /= pl; py /= pl; pz /= pl;

    var kx = hip.x + ux * a + px * h;
    var ky = hip.y + uy * a + py * h;
    var kz = hip.z + uz * a + pz * h;
    var ex = hip.x + ux * d, ey = hip.y + uy * d, ez = hip.z + uz * d;

    var upperDir = V(kx - hip.x, ky - hip.y, kz - hip.z).normalize();
    var lowerDir = V(ex - kx, ey - ky, ez - kz).normalize();
    leg.upper.position.set(hip.x, hip.y, hip.z);
    leg.upper.quaternion.setFromUnitVectors(DOWN, upperDir);
    leg.lower.position.set(kx, ky, kz);
    leg.lower.quaternion.setFromUnitVectors(DOWN, lowerDir);
    leg.kneeWorld = V(kx, ky, kz);
    leg.hoofLocalTarget = target.clone();
  };

  /* ---------------------------------------------------------------- update */
  Giraffe.prototype.update = function (drive, time, dt) {
    var cfg = this.cfg;
    this.time = time;
    var yaw = drive.yaw;
    var x = drive.x, z = drive.z;
    this.root.position.x = x;
    this.root.position.z = z;
    this.root.rotation.y = yaw;
    // root y follows the average ground under the four planted hooves
    var gy = 0;
    for (var g = 0; g < 4; g++) gy += G.terrainHeight(this.legs[g].planted.x, this.legs[g].planted.y);
    gy *= 0.25;
    this.root.position.y = gy;

    // gait / body motion
    var phase = drive.dist / cfg.stride * TAU;
    this.phase = phase;
    var moveAmt = G.clamp(drive.speed / 0.7, 0, 1);
    var bob = cfg.bobAmp * Math.sin(phase * 2.0 + 0.6) * moveAmt;
    var roll = 0.016 * Math.sin(phase + 0.4) * moveAmt;
    var bodyY = cfg.bodyY + bob;
    var pitch = 0;
    var bodyYaw = 0;

    // drinking posture
    bodyY -= cfg.bodyDrop * drive.drinkDrop;
    pitch += cfg.bodyPitch * drive.drinkDrop;

    // stumble posture (calf)
    var st = drive.stumble || 0;
    var stT = drive.stumbleTime || 0;
    if (st > 0.0001) {
      roll += st * 0.44 + st * 0.06 * Math.sin(stT * 12.0);
      pitch += st * 0.22;
      bodyY -= st * 0.15;
      bodyYaw = st * 0.14 * Math.sin(stT * 13.0);
    }

    this.body.position.set(0, bodyY, 0);
    this.body.rotation.set(pitch, bodyYaw, roll);
    this.body.updateMatrix();

    // feet
    var desired = { x: 0, z: 0 };
    var swingCount = { n: 0 };
    for (var l = 0; l < 4; l++) if (this.legs[l].swinging) swingCount.n++;
    for (var i = 0; i < this.legs.length; i++) {
      var leg = this.legs[i];
      desired.x = leg.restX;
      desired.z = leg.restZ;
      if (leg.front) {
        desired.x += leg.side * cfg.frontSpreadX * (drive.drinkSpread || 0);
        desired.z += cfg.frontSpreadZ * (drive.drinkSpread || 0);
      }
      if (drive.footAdjust) {
        var adj = drive.footAdjust(leg, time);
        if (adj) { desired.x += adj.x || 0; desired.z += adj.z || 0; }
      }
      this._updateFoot(leg, drive, time, dt, desired, swingCount);
      this._placeLeg(leg);
    }

    // neck
    var drinking = drive.drinkNeck || 0;
    var ang = [0, 0, 0];
    for (var k = 0; k < 3; k++) ang[k] = G.lerp(cfg.standAngles[k], cfg.drinkAngles[k], drinking);
    if (st > 0.0001) {
      // calf's neck jerks and counter-balances during the stumble
      ang[0] += st * 18.0 * Math.sin(stT * 10.0 + 0.3) - st * 14.0;
      ang[1] += st * 26.0 * Math.sin(stT * 9.0 + 1.4);
      ang[2] += st * 22.0 * Math.sin(stT * 11.0 + 0.7);
    }
    // small head bob while drinking
    if (drinking > 0.7) {
      ang[2] += 2.0 * Math.sin(time * 9.0);
    }
    var tipAngle = this._updateNeck(ang);
    var hp = G.lerp(cfg.headPitchStand, cfg.headPitchDrink, drinking);
    if (st > 0.0001) hp += st * (0.34 + 0.18 * Math.sin(stT * 12.0 + 0.5));
    this.head.position.copy(this.neckPts[3]);
    this.head.rotation.set(-tipAngle + hp, 0.04 * Math.sin(time * 0.5) + st * 0.14 * Math.sin(stT * 10.0), st * 0.12 * Math.sin(stT * 8.0));
    this.headPitch = hp;

    // jaw, ears, tail
    this.jaw.rotation.x = (drive.jaw || 0) * 0.32;
    for (var e = 0; e < 2; e++) {
      var sgn = e === 0 ? -1 : 1;
      var flick = Math.max(0, Math.sin(time * 1.9 + e * 2.4));
      flick = Math.pow(flick, 10.0) * 0.35;
      this.ears[e].rotation.z = -sgn * 0.92 - sgn * flick - sgn * st * 0.25;
    }
    for (var tt = 0; tt < this.tail.length; tt++) {
      this.tail[tt].rotation.z = Math.sin(time * 2.1 + tt * 0.6) * (0.16 + 0.05 * tt)
        + (tt === 0 ? st * 0.3 * Math.sin(stT * 14.0) : 0);
    }
  };

  Giraffe.prototype.getMuzzleWorld = function (target) {
    var p = target || new THREE.Vector3();
    p.set(0, -0.052, 0.445);
    return this.head.localToWorld(p);
  };

  Giraffe.prototype.getState = function () {
    var feet = [];
    for (var i = 0; i < 4; i++) {
      var leg = this.legs[i];
      feet.push({
        x: leg.planted.x, z: leg.planted.y,
        ground: leg.plantedGround,
        lift: leg.liftNow,
        swinging: leg.swinging,
        reachError: leg.reachError
      });
    }
    return {
      name: this.cfg.name,
      x: this.root.position.x, y: this.root.position.y, z: this.root.position.z,
      yaw: this.root.rotation.y,
      feet: feet,
      neckTip: this.neckPts[3].clone(),
      headPitch: this.headPitch
    };
  };

  window.Giraffe = Giraffe;
  window.GiraffeConfigs = { adult: ADULT, calf: CALF };
})();
