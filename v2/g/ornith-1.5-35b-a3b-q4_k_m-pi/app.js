/* =========================================================================
   Giraffes at a waterhole — Three.js, all geometry / textures / animation in code.
   Open index.html directly in a browser (no server, no build step).
   ========================================================================= */
(function () {
  'use strict';

  // ------------------- seeded RNG -------------------
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // ------------------- noise (deterministic terrain) -------------------
  function hashN(x, y) {
    var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function valueNoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf);
    var v = yf * yf * (3 - 2 * yf);
    var a = hashN(xi, yi), b = hashN(xi + 1, yi);
    var c = hashN(xi, yi + 1), d = hashN(xi + 1, yi + 1);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  }

  // ------------------- world heightfield -------------------
  var WATER_LEVEL = -1.55;

  function groundHeight(x, z) {
    var y = 0.0;
    y += 1.4 * Math.sin(x * 0.11) * Math.cos(z * 0.13);
    y += 0.7 * Math.sin(z * 0.21 + 1.3);
    y += 0.55 * Math.cos(x * 0.085 - z * 0.06);
    y += 0.35 * (hashN(x * 0.4, z * 0.4) - 0.5);
    // basin that holds the waterhole at the origin
    var r = Math.sqrt(x * x + z * z);
    y += -2.4 * Math.exp(-(r * r) / (2 * 7.0 * 7.0));
    return y;
  }

  // =====================================================================
  //  COAT PATTERN (canvas generated)
  // =====================================================================
  function makeCoatTexture(seed, spotColor, borderColor, bgColor) {
    var W = 512, H = 512;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    // background (cream / pale undercoat)
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);

    var rng = makeRng(seed);
    var count = 46;
    function spot(cx, cy, r, fill, border, borderR) {
      ctx.save();
      ctx.beginPath();
      var n = 6 + Math.floor(rng() * 3);
      for (var i = 0; i <= n; i++) {
        var a = (i / n) * Math.PI * 2;
        var rr = r * (0.62 + 0.38 * hashN(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7));
        var px = cx + Math.cos(a) * rr;
        var py = cy + Math.sin(a) * rr * 0.92;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (border) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.beginPath();
        for (var j = 0; j <= n; j++) {
          var aa = (j / n) * Math.PI * 2;
          var brr = borderR * (0.62 + 0.38 * hashN(cx + Math.cos(aa) * 7, cy + Math.sin(aa) * 7));
          var qx = Math.cos(aa) * brr, qy = Math.sin(aa) * brr * 0.92;
          if (j === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
        }
        ctx.closePath();
        ctx.fillStyle = border;
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }

    for (var s = 0; s < count; s++) {
      var cx = 30 + rng() * (W - 60);
      var cy = 30 + rng() * (H - 60);
      var r = 26 + rng() * 40;
      spot(cx, cy, r, spotColor, borderColor, r * 1.28);
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  // =====================================================================
  //  2-BONE IK (sagittal plane). Returns down-measured angles.
  //  F = forward offset of foot, D = downward offset of foot.
  // =====================================================================
  function ik2d(F, D, L1, L2) {
    var d = Math.hypot(F, D);
    var maxd = L1 + L2 - 1e-3;
    var mind = Math.abs(L1 - L2) + 1e-3;
    if (d > maxd) d = maxd;
    if (d < mind) d = mind;
    var footAng = Math.atan2(D, F);
    var cosHip = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
    cosHip = Math.max(-1, Math.min(1, cosHip));
    var angleHip = Math.acos(cosHip);
    // choose sign so the knee bends "backward" (typical quadruped look)
    var hipAngleDir = footAng - angleHip;
    var kneeF = L1 * Math.cos(hipAngleDir);
    var kneeD = L1 * Math.sin(hipAngleDir);
    var loF = F - kneeF, loD = D - kneeD;
    var kneeAngleDir = Math.atan2(loF, loD);
    return { hipAngle: hipAngleDir, kneeAngle: kneeAngleDir };
  }

  // =====================================================================
  //  GIRAFFE  (built entirely from primitives)
  // =====================================================================
  function buildGiraffe(p) {
    // p: {bodyLen, bodyW, bodyH, neckLen, neckSegs, L1, L2, hipHeight,
    //      headLen, headH, colors, seed}
    var grp = new THREE.Group();
    var cols = p.colors;

    var coatTex = makeCoatTexture(p.seed, cols.spot, cols.border, cols.bg);

    function mat(color, map, rough, metal) {
      var m = new THREE.MeshStandardMaterial({
        color: color,
        map: map || null,
        roughness: rough == null ? 0.9 : rough,
        metalness: metal == null ? 0.0 : metal,
        flatShading: false
      });
      return m;
    }

    var coatMat = mat(0xffffff, coatTex, 0.95);
    var darkMat = mat(cols.dark, null, 0.85);
    var hoofMat = mat(cols.hoof, null, 0.7, 0.05);
    var eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1208, roughness: 0.2, metalness: 0.1 });
    var eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.4 });

    // ---- torso ----
    // torso centre sits at group origin; hip joints sit at the top of the torso
    var hipY = p.bodyH * 0.5;
    var neckBaseY = p.bodyH * 0.5 + 0.06;

    var torso = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 20), coatMat);
    torso.scale.set(p.bodyW * 0.5, p.bodyH * 0.5, p.bodyLen * 0.5);
    torso.position.y = 0;
    grp.userData.isGiraffe = true;
    grp.add(torso);
    // rump + chest bulges for volume
    var rump = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), coatMat);
    rump.scale.set(p.bodyW * 0.48, p.bodyH * 0.5, p.bodyLen * 0.32);
    rump.position.set(0, -0.06, -p.bodyLen * 0.3);
    grp.add(rump);
    var chest = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), coatMat);
    chest.scale.set(p.bodyW * 0.46, p.bodyH * 0.55, p.bodyLen * 0.3);
    chest.position.set(0, -0.06, p.bodyLen * 0.34);
    grp.add(chest);

    // ---- neck ----
    var neckRoot = new THREE.Group();
    neckRoot.position.set(0, neckBaseY, p.bodyLen * 0.28);
    grp.add(neckRoot);

    var segLen = p.neckLen / p.neckSegs;
    var neckSegs = [];
    var curveBase = 0.10; // natural forward curve
    for (var i = 0; i < p.neckSegs; i++) {
      var seg = new THREE.Mesh(new THREE.CylinderGeometry(
        p.bodyW * 0.16 * (1 - i / (p.neckSegs + 2)),
        p.bodyW * 0.2 * (1 - i / (p.neckSegs + 2)),
        segLen, 12), coatMat);
      seg.position.y = segLen / 2;
      seg.rotation.x = -(curveBase * (i + 1) / p.neckSegs);
      if (i === 0) neckRoot.add(seg); else prev.add(seg);
      neckSegs.push(seg);
      var prev = seg;
    }
    var neckTip = new THREE.Group();
    neckTip.position.y = p.neckLen;
    neckRoot.add(neckTip);

    // mane
    var mane = new THREE.Group();
    for (var m = 0; m < p.neckSegs + 1; m++) {
      var strand = new THREE.Mesh(new THREE.ConeGeometry(p.bodyW * 0.05, p.neckLen / p.neckSegs * 1.4, 5), darkMat);
      strand.position.set(0, p.neckLen / p.neckSegs * (m + 0.5), -p.bodyW * 0.08);
      strand.rotation.x = -(curveBase * (m + 1) / p.neckSegs);
      mane.add(strand);
    }
    neckRoot.add(mane);

    // ---- head ----
    var head = new THREE.Group();
    var skull = new THREE.Mesh(new THREE.BoxGeometry(p.bodyW * 0.34, p.headH, p.headLen), coatMat);
    skull.position.z = p.headLen * 0.05;
    head.add(skull);
    var snout = new THREE.Mesh(new THREE.BoxGeometry(p.bodyW * 0.26, p.headH * 0.6, p.headLen * 0.55), coatMat);
    snout.position.set(0, -p.headH * 0.2, p.headLen * 0.55);
    head.add(snout);
    var noseTip = new THREE.Mesh(new THREE.BoxGeometry(p.bodyW * 0.16, p.headH * 0.3, p.headLen * 0.12), darkMat);
    noseTip.position.set(0, -p.headH * 0.22, p.headLen * 0.82);
    head.add(noseTip);

    // jaw (movable, for drinking)
    var jaw = new THREE.Group();
    var jawMesh = new THREE.Mesh(new THREE.BoxGeometry(p.bodyW * 0.24, p.headH * 0.35, p.headLen * 0.5), coatMat);
    jawMesh.position.set(0, -p.headH * 0.42, p.headLen * 0.35);
    jaw.add(jawMesh);
    jaw.position.set(0, -p.headH * 0.38, p.headLen * 0.1);
    head.add(jaw);

    // ears
    function ear(sx) {
      var e = new THREE.Group();
      var earM = new THREE.Mesh(new THREE.ConeGeometry(p.bodyW * 0.09, p.headH * 0.5, 6), coatMat);
      earM.position.y = p.headH * 0.35;
      e.add(earM);
      var inner = new THREE.Mesh(new THREE.ConeGeometry(p.bodyW * 0.05, p.headH * 0.32, 6), darkMat);
      inner.position.y = p.headH * 0.35;
      e.add(inner);
      e.position.set(sx * p.bodyW * 0.16, p.headH * 0.25, p.headLen * 0.05);
      e.rotation.z = sx * 0.3;
      return e;
    }
    head.add(ear(1)); head.add(ear(-1));

    // ossicones
    function horn(sx) {
      var h = new THREE.Group();
      var core = new THREE.Mesh(new THREE.CylinderGeometry(p.bodyW * 0.03, p.bodyW * 0.05, p.headH * 0.5, 8), coatMat);
      core.position.y = p.headH * 0.4;
      h.add(core);
      var tip = new THREE.Mesh(new THREE.SphereGeometry(p.bodyW * 0.05, 8, 6), darkMat);
      tip.position.y = p.headH * 0.66;
      h.add(tip);
      h.position.set(sx * p.bodyW * 0.12, p.headH * 0.2, p.headLen * 0.02);
      h.rotation.z = sx * -0.25;
      return h;
    }
    head.add(horn(1)); head.add(horn(-1));

    // eyes
    function eye(sx) {
      var g = new THREE.Group();
      var w = new THREE.Mesh(new THREE.SphereGeometry(p.bodyW * 0.075, 10, 8), eyeWhiteMat);
      g.add(w);
      var ir = new THREE.Mesh(new THREE.SphereGeometry(p.bodyW * 0.05, 10, 8), eyeMat);
      ir.position.z = p.bodyW * 0.06;
      g.add(ir);
      g.position.set(sx * p.bodyW * 0.2, p.headH * 0.12, p.headLen * 0.22);
      return g;
    }
    head.add(eye(1)); head.add(eye(-1));

    neckTip.add(head);

    // ---- legs (articulated, 2-bone IK) ----
    var legs = [];
    function addLeg(longOffset, latOffset) {
      var pivot = new THREE.Group();
      pivot.position.set(longOffset, hipY, latOffset);
      grp.add(pivot);

      var upper = new THREE.Mesh(new THREE.CylinderGeometry(
        p.bodyW * 0.11, p.bodyW * 0.09, p.L1, 10), coatMat);
      upper.position.y = p.L1 / 2;
      pivot.add(upper);

      var knee = new THREE.Group();
      knee.position.y = -p.L1;
      pivot.add(knee);
      knee.add(new THREE.Mesh(new THREE.SphereGeometry(p.bodyW * 0.09, 10, 8), coatMat));

      var lower = new THREE.Mesh(new THREE.CylinderGeometry(
        p.bodyW * 0.075, p.bodyW * 0.055, p.L2, 10), coatMat);
      lower.position.y = -p.L2 / 2;
      knee.add(lower);

      var hoof = new THREE.Mesh(new THREE.CylinderGeometry(
        p.bodyW * 0.06, p.bodyW * 0.075, p.L2 * 0.18, 10), hoofMat);
      hoof.position.y = -p.L2 - p.L2 * 0.09;
      knee.add(hoof);
      knee.add(new THREE.Mesh(new THREE.SphereGeometry(p.bodyW * 0.05, 8, 6), hoofMat));

      legs.push({
        pivot: pivot, knee: knee, L1: p.L1, L2: p.L2,
        long: longOffset, lat: latOffset,
        acc: 0, stepX: 0, swinging: false,
        swingFrom: 0, swingTo: 0, swingStartPhase: 0, lane: latOffset
      });
    }
    var lf = p.bodyLen * 0.32, lb = -p.bodyLen * 0.34;
    var lat = p.bodyW * 0.4;
    addLeg(lf, lat);   addLeg(lf, -lat);
    addLeg(lb, lat);   addLeg(lb, -lat);

    // ---- tail ----
    var tail = new THREE.Group();
    tail.position.set(0, hipY + 0.05, -p.bodyLen * 0.42);
    var tailBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, p.bodyW * 0.4, 6), coatMat);
    tailBase.position.y = -p.bodyW * 0.2;
    tail.add(tailBase);
    var tailTuft = new THREE.Mesh(new THREE.ConeGeometry(p.bodyW * 0.06, p.bodyW * 0.25, 6), darkMat);
    tailTuft.position.y = -p.bodyW * 0.42;
    tail.add(tailTuft);
    grp.add(tail);

    return {
      group: grp, neckRoot: neckRoot, head: head, jaw: jaw, tail: tail,
      legs: legs, params: p, upperMat: coatMat
    };
  }

  // =====================================================================
  //  SCENE SETUP
  // =====================================================================
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbcd4dc, 0.012);

  var camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(-14, 9, 22);

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 2.2, 0);
  controls.minDistance = 5;
  controls.maxDistance = 70;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.update();

  // ---- sky ----
  (function () {
    var cv = document.createElement('canvas'); cv.width = 16; cv.height = 256;
    var g = cv.getContext('2d');
    var gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0.0, '#3f7cc9');
    gr.addColorStop(0.55, '#8fbce6');
    gr.addColorStop(0.8, '#d9e8f2');
    gr.addColorStop(1.0, '#f2ecdd');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    var tex = new THREE.CanvasTexture(cv);
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(200, 32, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false })
    );
    scene.add(sky);
  })();

  // ---- sun ----
  var sun = new THREE.Mesh(
    new THREE.SphereGeometry(6, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff4d8, fog: false })
  );
  sun.position.set(40, 55, -30);
  scene.add(sun);
  var sunGlow = new THREE.Mesh(
    new THREE.SphereGeometry(12, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false, transparent: true, opacity: 0.35 })
  );
  sunGlow.position.copy(sun.position);
  scene.add(sunGlow);

  // ---- lights ----
  var hemi = new THREE.HemisphereLight(0xcfe4f5, 0x6b5a3a, 0.75);
  scene.add(hemi);
  var sunLight = new THREE.DirectionalLight(0xfff1d6, 1.25);
  sunLight.position.set(40, 55, -30);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 160;
  sunLight.shadow.camera.left = -45;
  sunLight.shadow.camera.right = 45;
  sunLight.shadow.camera.top = 45;
  sunLight.shadow.camera.bottom = -45;
  sunLight.shadow.bias = -0.0004;
  scene.add(sunLight);
  var fill = new THREE.DirectionalLight(0x9db8d6, 0.35);
  fill.position.set(-30, 20, 30);
  scene.add(fill);

  // =====================================================================
  //  TERRAIN
  // =====================================================================
  (function () {
    var SEG = 160, SIZE = 160;
    var geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = [];
    var cSand = new THREE.Color(0xcfba8c);
    var cDirt = new THREE.Color(0x8f7a52);
    var cGrass = new THREE.Color(0x7f9451);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var y = groundHeight(x, z);
      pos.setY(i, y);
      // colour by height / slope-ish (mix sand/dirt/grass)
      var n = valueNoise(x * 0.2, z * 0.2);
      var c = cDirt.clone().lerp(cSand, n);
      c.lerp(cGrass, Math.max(0, Math.min(1, (y + 1.2) * 0.35)));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: false });
    var ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    scene.add(ground);

    // scattered rocks & bushes
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x766c5c, roughness: 1, flatShading: true });
    for (var r = 0; r < 22; r++) {
      var rng = makeRng(100 + r);
      var ang = rng() * Math.PI * 2;
      var rad = 10 + rng() * 55;
      var rx = Math.cos(ang) * rad, rz = Math.sin(ang) * rad;
      var s = 0.4 + rng() * 1.6;
      var rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
      rock.position.set(rx, groundHeight(rx, rz) + s * 0.3, rz);
      rock.rotation.set(rng() * 3, rng() * 6, rng() * 3);
      rock.scale.set(1, 0.6 + rng() * 0.6, 1);
      rock.castShadow = true; rock.receiveShadow = true;
      scene.add(rock);
    }
    var bushMat = new THREE.MeshStandardMaterial({ color: 0x5f7338, roughness: 1, flatShading: true });
    for (var b = 0; b < 16; b++) {
      var rng2 = makeRng(500 + b);
      var a2 = rng2() * Math.PI * 2, rd = 12 + rng2() * 50;
      var bx = Math.cos(a2) * rd, bz = Math.sin(a2) * rd;
      var bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 + rng2() * 1.1, 0), bushMat);
      bush.position.set(bx, groundHeight(bx, bz) + 0.2, bz);
      bush.scale.set(1, 0.7 + rng2() * 0.5, 1);
      bush.castShadow = true;
      scene.add(bush);
    }
  })();

  // =====================================================================
  //  WATER (shader with ripples)
  // =====================================================================
  var ripples = [];
  function addRipple(x, z, freq, amp, life) {
    ripples.push({ x: x, z: z, freq: freq, amp: amp, birth: currentTime, life: life });
    if (ripples.length > 8) ripples.shift();
  }

  var waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRipples: { value: [] },
      uBirth: { value: [] },
      uColorDeep: { value: new THREE.Color(0x1c4a5c) },
      uColorShallow: { value: new THREE.Color(0x4a94a8) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.7, -0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1c9) }
    },
    vertexShader: [
      "uniform float uTime;",
      "uniform vec4 uRipples[8];",
      "uniform float uBirth[8];",
      "varying vec3 vWorldPos;",
      "varying vec3 vNormal;",
      "varying vec3 vViewDir;",
      "float disp(vec2 p){",
      "  float d=0.0;",
      "  for(int i=0;i<8;i++){",
      "    vec4 rp=uRipples[i];",
      "    if(rp.w>0.0){",
      "      float age=uTime-uBirth[i];",
      "      float fade=exp(-3.0*age)*smoothstep(0.0,0.15,age);",
      "        d+=rp.z*sin(rp.w*distance(p, vec2(rp.x, rp.y)) - 7.0*uTime)*fade;",
      "  }",
      "  return d;",
      "}",
      "void main(){",
      "  vec2 p=position.xz;",
      "  float d=disp(p);",
      "  float e=0.02;",
      "  float dx=disp(p+vec2(e,0.0))-d;",
      "  float dz=disp(p+vec2(0.0,e))-d;",
      "  vec3 n=normalize(vec3(-dx, e, -dz));",
      "  vec4 worldPos=modelMatrix*vec4(position.x, position.y+d, position.z, 1.0);",
      "  vWorldPos=worldPos.xyz;",
      "  vViewDir=normalize((viewMatrix*worldPos).xyz);",
      "  vNormal=normalize((viewMatrix*vec4(n,0.0)).xyz);",
      "  gl_Position=projectionMatrix*modelViewMatrix*worldPos;",
      "}"
    ].join('\n'),
    fragmentShader: [
      "varying vec3 vWorldPos;",
      "varying vec3 vNormal;",
      "uniform vec3 uColorDeep;",
      "uniform vec3 uColorShallow;",
      "uniform vec3 uSunDir;",
      "uniform vec3 uSunColor;",
      "void main(){",
      "  float fres=pow(1.0-max(dot(vNormal,vViewDir),0.0),3.0);",
      "  float ndl=max(dot(vNormal,uSunDir),0.0);",
      "  vec3 col=mix(uColorDeep,uColorShallow, 0.5+0.5*vWorldPos.y);",
      "  col=mix(col, uColorDeep*0.6, 0.35*(1.0-fres));",
      "  col += uSunColor * ndl * 0.35;",
      "  float spec=pow(max(dot(reflect(-uSunDir,vNormal),vViewDir),0.0),32.0);",
      "  col += uSunColor * spec * 0.6;",
      "  gl_FragColor=vec4(col, 0.92);",
      "}"
    ].join('\n'),
    transparent: true
  });

  (function () {
    var R = 9, SEG = 96;
    var geo = new THREE.PlaneGeometry(R * 2, R * 2, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    // plane stays flat at local y=0; mesh is placed at water level
    var water = new THREE.Mesh(geo, waterMat);
    water.position.y = WATER_LEVEL;
    scene.add(water);

    // pond bed (darker disc)
    var bed = new THREE.Mesh(
      new THREE.CircleGeometry(R + 1, 48),
      new THREE.MeshStandardMaterial({ color: 0x3a4a3f, roughness: 1 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = WATER_LEVEL - 1.4;
    scene.add(bed);

    // shoreline ring
    var shore = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.4, R + 1.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xb8a274, roughness: 1 })
    );
    shore.rotation.x = -Math.PI / 2;
    shore.position.y = WATER_LEVEL + 0.05;
    scene.add(shore);
  })();

  // =====================================================================
  //  DROPLETS (mouth drips)
  // =====================================================================
  var droplets = [];
  var dropGeo = new THREE.SphereGeometry(0.1, 8, 6);
  var dropMat = new THREE.MeshStandardMaterial({ color: 0xbfe0ea, roughness: 0.2, transmission: 0.4, transparent: true });
  function spawnDrop(pos, vel) {
    var m = new THREE.Mesh(dropGeo, dropMat.clone());
    m.position.copy(pos);
    scene.add(m);
    droplets.push({ mesh: m, vel: vel.clone(), life: 0 });
  }
  function updateDroplets(dt) {
    for (var i = droplets.length - 1; i >= 0; i--) {
      var d = droplets[i];
      d.vel.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.life += dt;
      if (d.mesh.position.y <= WATER_LEVEL + 0.02) {
        scene.remove(d.mesh);
        d.mesh.material.dispose();
        addRipple(d.mesh.position.x, d.mesh.position.z, 5.0, 0.25, 1.6);
        droplets.splice(i, 1);
      }
    }
  }

  // =====================================================================
  //  CREATE ANIMALS
  // =====================================================================
  var mother = buildGiraffe({
    bodyLen: 2.5, bodyW: 1.15, bodyH: 1.15,
    neckLen: 2.35, neckSegs: 8,
    L1: 1.05, L2: 1.68, hipHeight: 2.55,
    headLen: 0.72, headH: 0.42,
    colors: {
      spot: 0x7a4a22, border: 0xf3e6c8, bg: 0xe8d2a0,
      dark: 0x4a2f16, hoof: 0x2a2218, seed: 4242
    }
  });
  scene.add(mother.group);

  var calf = buildGiraffe({
    bodyLen: 1.5, bodyW: 0.78, bodyH: 0.86,
    neckLen: 1.15, neckSegs: 6,
    L1: 0.46, L2: 1.08, hipHeight: 1.35,
    headLen: 0.5, headH: 0.34,
    colors: {
      spot: 0x9c6a34, border: 0xf6ecd0, bg: 0xeddaac,
      dark: 0x5b3a1c, hoof: 0x33281a, seed: 9090
    }
  });
  calf.params.L1 = 0.46; calf.params.L2 = 1.08;
  scene.add(calf.group);

  // ---- initialize feet planted beneath the body, trot phase offset ----
  var calfStartX = MOTHER_START_X - 3.6;
  var trotPhase = [0, 0.5, 0.5, 0]; // diagonal-pair gait
  mother.legs.forEach(function (leg, i) {
    leg.stepX = MOTHER_START_X + leg.long;
    leg.acc = trotPhase[i] * STRIDE;
  });
  calf.legs.forEach(function (leg, i) {
    leg.stepX = calfStartX + leg.long;
    leg.acc = trotPhase[i] * STRIDE;
  });
  mother.group.position.set(MOTHER_START_X, groundHeight(MOTHER_START_X, 0) + mother.params.hipHeight - mother.params.bodyH * 0.5, 0);
  calf.group.position.set(calfStartX, groundHeight(calfStartX, 2.6) + calf.params.hipHeight - calf.params.bodyH * 0.5, 2.6);

  // =====================================================================
  //  WALK-STEP + IK update for one giraffe
  // =====================================================================
  var STRIDE = 1.15;   // forward distance per step
  var SWING_FRAC = 0.32;

  function updateLegs(ctrl, torsoX, torsoXPrev, torsoY, yaw) {
    var legs = ctrl.legs;
    for (var k = 0; k < legs.length; k++) {
      var leg = legs[k];
      var signedD = torsoX - torsoXPrev;
      leg.acc += signedD;
      var stepped = false;
      if (leg.acc >= STRIDE) { leg.acc -= STRIDE; leg.swingFrom = leg.stepX; leg.stepX += STRIDE; leg.swinging = true; leg.swingStartPhase = leg.phase; stepped = true; }
      else if (leg.acc <= -STRIDE) { leg.acc += STRIDE; leg.swingFrom = leg.stepX; leg.stepX -= STRIDE; leg.swinging = true; leg.swingStartPhase = leg.phase; stepped = true; }
      leg.phase += Math.abs(signedD) / STRIDE;
      if (leg.phase >= 1) leg.phase -= 1;

      // foot world position
      var footX, footLift = 0, inSwing = false;
      if (leg.swinging) {
        var f = (leg.phase - leg.swingStartPhase) / SWING_FRAC;
        if (f >= 1) {
          leg.swinging = false; footX = leg.stepX;
        } else {
          var g = f - Math.sin(2 * Math.PI * f) / (2 * Math.PI); // cycloidal advance (zero vel at ends)
          footX = leg.swingFrom + (leg.stepX - leg.swingFrom) * g;
          footLift = 0.16 * (1 - Math.cos(Math.PI * f)) / 2;
          inSwing = true;
        }
      } else {
        footX = leg.stepX;
      }
      if (!stepped && !inSwing) { /* keep footX = leg.stepX */ }

      // hip world location
      var cY = Math.cos(yaw), sY = Math.sin(yaw);
      var hx = torsoX + leg.long * cY - leg.lat * sY;
      var hz = leg.lat * cY + leg.long * sY;
      var hy = torsoY;
      var gy = groundHeight(footX, hz);
      var worldY = Math.max(hy - (ctrl.params.L1 + ctrl.params.L2) + 0.05, gy);
      var F = footX - hx;
      var D = hy - worldY;
      var ik = ik2d(F, D, ctrl.params.L1, ctrl.params.L2);
      leg.pivot.rotation.z = ik.hipAngle;
      leg.knee.rotation.z = ik.kneeAngle - ik.hipAngle;
    }
  }

  // =====================================================================
  //  TIMELINE / ANIMATION
  // =====================================================================
  var currentTime = 0;
  var T_CYCLE = 20;
  var MOTHER_START_X = -32;
  var WATER_X = -5.0;

  function easeInOut(a) { return a < 0.5 ? 2 * a * a : 1 - Math.pow(-2 * a + 2, 2) / 2; }

  // returns x and velocity for a pointwise linear path with easing between keyframes
  function pathAlong(keyX, times, t) {
    // find segment
    for (var i = 0; i < times.length - 1; i++) {
      if (t >= times[i] && t <= times[i + 1]) {
        var loc = (t - times[i]) / (times[i + 1] - times[i]);
        var e = easeInOut(loc);
        var v = (keyX[i + 1] - keyX[i]) / (times[i + 1] - times[i]);
        // derivative of eased
        var de = loc < 0.5 ? 4 * loc : 2 - 4 * loc;
        return { x: keyX[i] + (keyX[i + 1] - keyX[i]) * e, vx: v };
      }
    }
    return { x: keyX[keyX.length - 1], vx: 0 };
  }

  // mother x keyframes (idle at start, walk out, drink, turnaround, walk back, idle)
  var mTimes = [0, 0.6, 4.6, 5.6, 6.6, 7.4, 8.9, 14.6, 20.0];
  var mX = [MOTHER_START_X, MOTHER_START_X, WATER_X, WATER_X, WATER_X, WATER_X, WATER_X, MOTHER_START_X, MOTHER_START_X];

  var lastTorsoX = { mother: MOTHER_START_X, calf: MOTHER_START_X };
  var motherYaw = 0;
  var calfYaw = 0;

  function animate() {
    requestAnimationFrame(animate);
    var dt = 0.032;
    currentTime += dt;
    if (currentTime > T_CYCLE) currentTime -= T_CYCLE;

    // ---- mother path ----
    var mp = pathAlong(mX, mTimes, currentTime);
    var torsoXPrev = lastTorsoX.mother;
    var motherX = mp.x;
    lastTorsoX.mother = motherX;
    var motherV = mp.vx;

    // yaw: face travel direction
    var targetYaw = motherV >= -1e-3 ? 0 : Math.PI;
    motherYaw = (Math.abs(motherV) < 0.05 && Math.abs(motherX - WATER_X) < 0.6)
      ? motherYaw : motherYaw + (targetYaw - motherYaw) * Math.min(1, dt * 3);

    var motherGround = groundHeight(motherX, 0);
    var bodyY = motherGround + mother.params.hipHeight - mother.params.bodyH * 0.5;
    mother.group.position.set(motherX, bodyY, 0);
    mother.group.rotation.y = motherYaw;

    // ---- calf follows mother, delayed in time (always trails, loops seamlessly) ----
    var tCalf = currentTime - 1.5;
    if (tCalf < 0) tCalf += T_CYCLE;
    var calfPath = pathAlong(mX, mTimes, tCalf);
    var calfX = calfPath.x;
    var calfV = calfPath.vx;
    var calfGround = groundHeight(calfX, 2.6);
    calf.group.position.set(calfX, calfGround, 2.6);

    // calf faces its own travel direction
    var calfTargetYaw = calfV < -1e-3 ? Math.PI : 0;
    calfYaw += (calfTargetYaw - calfYaw) * Math.min(1, dt * 2.5);
    calf.group.rotation.y = calfYaw;

    // ---- neck / drink animation ----
    var drinkPitch = 0;
    var baseNeck = -0.20;
    var drinking = (currentTime >= 5.0 && currentTime <= 6.8);
    if (currentTime >= 4.6 && currentTime <= 5.6) {
      drinkPitch = -1.45 * easeInOut((currentTime - 4.6) / 1.0);
    } else if (currentTime > 5.6 && currentTime <= 6.6) {
      drinkPitch = -1.45;
    } else if (currentTime > 6.6 && currentTime <= 7.4) {
      drinkPitch = -1.45 * (1 - easeInOut((currentTime - 6.6) / 0.8));
    }
    mother.neckRoot.rotation.x = baseNeck + drinkPitch;
    motherJawOpen = drinking ? 0.55 : 0;
    mother.jaw.rotation.x = motherJawOpen;

    // ---- trigger ripples / drips at water ----
    var motherHeadWorld = new THREE.Vector3();
    mother.head.getWorldPosition(motherHeadWorld);
    if (drinking && !motherWasDrinking) {
      // mouth dips into water
      addRipple(WATER_X + 0.6, -0.4, 6.5, 0.55, 2.4);
      addRipple(WATER_X + 0.3, 0.3, 5.5, 0.42, 2.2);
    }
    if (motherWasDrinking && !drinking) {
      // head lifted -> water drips from mouth
      for (var dd = 0; dd < 7; dd++) {
        var dp = motherHeadWorld.clone();
        dp.y = WATER_LEVEL - 0.1;
        dp.x += (Math.random() - 0.5) * 0.3;
        spawnDrop(dp, new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.7, (Math.random() - 0.5) * 0.4));
      }
      addRipple(WATER_X, 0, 5.0, 0.35, 1.8);
    }
    motherWasDrinking = drinking;

    // ---- update legs ----
    updateLegs(mother, motherX, torsoXPrev, bodyY, motherYaw);
    updateLegs(calf, calfX, lastTorsoX.calf, calfGround, calfYaw);
    lastTorsoX.calf = calfX;

    // ---- calf stumble ----
    applyStumble(calf, currentTime);

    // ---- tail / idle ----
    mother.tail.rotation.x = Math.sin(currentTime * 3) * 0.15;
    calf.tail.rotation.x = Math.sin(currentTime * 3.6 + 1) * 0.18;

    updateDroplets(dt);

    // ---- update water uniforms ----
    var ru = waterMat.uniforms.uRipples.value;
    var bu = waterMat.uniforms.uBirth.value;
    ru.length = 0; bu.length = 0;
    for (var ri = 0; ri < ripples.length; ri++) {
      // vec4 = (x, z, amp, freq)
      ru.push(new THREE.Vector4(ripples[ri].x, ripples[ri].z, ripples[ri].amp, ripples[ri].freq));
      bu.push(ripples[ri].birth);
    }
    waterMat.uniforms.uTime.value = currentTime;

    controls.update();
    renderer.render(scene, camera);
  }

  var motherJawOpen = 0;
  var motherWasDrinking = false;

  // stumble state
  var stumble = { active: false, t: 0, recovered: false };
  function applyStumble(ctrl, t) {
    // stumble around 2.6s..3.8s (during outbound, calf following)
    var sStart = 2.5, sEnd = 4.1;
    if (t >= sStart && t <= sEnd) {
      if (!stumble.active) { stumble.active = true; stumble.recovered = false; }
      stumble.t = (t - sStart) / (sEnd - sStart);
      // lurch forward: extra forward kick + torso wobble
      var wobble = Math.sin(t * 22) * (1 - stumble.t) * 0.28;
      var lurch = Math.sin((t - sStart) * Math.PI) * 0.9;
      ctrl.group.rotation.z = wobble;
      ctrl.group.rotation.x = -lurch * (1 - stumble.t) * 1.2;
      // flailing legs: perturb stepping
      for (var i = 0; i < ctrl.legs.length; i++) {
        ctrl.legs[i].pivot.rotation.z += Math.sin(t * 25 + i) * (1 - stumble.t) * 0.25;
      }
      // a couple of little stumbling steps forward
      ctrl.group.position.x += Math.sin(t * 9) * 0.02;
      if (stumble.t > 0.55 && !stumble.recovered) {
        stumble.recovered = true;
        // recover balance: a big correcting step
        for (var j = 0; j < ctrl.legs.length; j++) {
          ctrl.legs[j].swinging = true;
          ctrl.legs[j].swingFrom = ctrl.legs[j].stepX;
          ctrl.legs[j].stepX += 0.8;
          ctrl.legs[j].swingStartPhase = ctrl.legs[j].phase;
        }
      }
    } else {
      if (stumble.active) {
        // smooth settle
        ctrl.group.rotation.z += (0 - ctrl.group.rotation.z) * Math.min(1, 0.25);
        ctrl.group.rotation.x += (0 - ctrl.group.rotation.x) * Math.min(1, 0.25);
        if (Math.abs(ctrl.group.rotation.z) < 0.01 && Math.abs(ctrl.group.rotation.x) < 0.01) {
          ctrl.group.rotation.z = 0; ctrl.group.rotation.x = 0; stumble.active = false;
        }
      }
    }
  }

  animate();

  // =====================================================================
  //  RESIZE
  // =====================================================================
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

})();
