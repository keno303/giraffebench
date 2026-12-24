/* Procedural landscape: sky, lights, terrain, water, savanna vegetation and rocks. */
(function () {
  'use strict';
  var G = window.G;
  var TAU = G.TAU;

  var SUN_DIR = new THREE.Vector3(-0.52, 0.43, 0.735).normalize();

  /* ---------------------------------------------------------------- sky */
  function createSky(scene) {
    var geo = new THREE.SphereGeometry(180, 40, 24);
    var mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: SUN_DIR.clone() },
        uTime: { value: 0 }
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main() {',
        '  vDir = normalize(position);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSunDir;',
        'uniform float uTime;',
        'varying vec3 vDir;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  vec2 u = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), u.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y);',
        '}',
        'float fbm(vec2 p){',
        '  float v = 0.0, a = 0.5;',
        '  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(13.1, 7.7); a *= 0.5; }',
        '  return v;',
        '}',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float h = clamp(d.y, 0.0, 1.0);',
        '  vec3 zenith = vec3(0.12, 0.29, 0.64);',
        '  vec3 mid = vec3(0.48, 0.65, 0.88);',
        '  vec3 horizon = vec3(1.0, 0.67, 0.39);',
        '  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.115, h));',
        '  col = mix(col, zenith, smoothstep(0.08, 0.62, h));',
        '  // warm anti-solar blush',
        '  float anti = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(0.6, 0.0, 0.8)))), 2.0);',
        '  col = mix(col, vec3(0.92, 0.62, 0.52), anti * (1.0 - smoothstep(0.0, 0.35, h)) * 0.35);',
        '  // high, thin cloud streaks',
        '  float cloud = 0.0;',
        '  if (d.y > 0.02) {',
        '    vec2 cp = d.xz / (d.y + 0.22) * 1.45 + vec2(uTime * 0.004, 0.0);',
        '    float c = fbm(cp + vec2(2.3, 5.1));',
        '    float mask = smoothstep(0.035, 0.16, d.y) * (1.0 - smoothstep(0.45, 0.85, d.y));',
        '    cloud = smoothstep(0.54, 0.76, c) * mask;',
        '  }',
        '  col = mix(col, vec3(1.0, 0.82, 0.68), cloud * 0.55);',
        '  // sun disc and glow',
        '  float sd = max(dot(d, uSunDir), 0.0);',
        '  float glow = pow(sd, 14.0) * 0.42 + pow(sd, 90.0) * 0.85;',
        '  float disc = smoothstep(0.9993, 0.9998, sd);',
        '  col += vec3(1.0, 0.72, 0.38) * glow;',
        '  col = mix(col, vec3(1.0, 0.94, 0.80), disc);',
        '  // ground haze below horizon',
        '  col = mix(col, vec3(0.72, 0.58, 0.42), smoothstep(0.0, -0.08, d.y));',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }

  /* -------------------------------------------------------------- lights */
  function createLights(scene) {
    var hemi = new THREE.HemisphereLight(0xbdd6ff, 0x7c5d3c, 1.05);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xffd3a2, 3.15);
    sun.position.copy(SUN_DIR).multiplyScalar(24);
    sun.target.position.set(0, 0.8, 1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 52;
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.025;
    scene.add(sun);
    scene.add(sun.target);

    var fill = new THREE.DirectionalLight(0xa9c4ff, 0.38);
    fill.position.set(7, 6, 10);
    scene.add(fill);
    return { hemi: hemi, sun: sun, fill: fill };
  }

  /* -------------------------------------------------------------- ground */
  function makeGroundTexture() {
    var size = 512;
    var c = document.createElement('canvas'); c.width = size; c.height = size;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    var rng = G.mulberry32(4242);
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var n = 0.5 * G.valueNoise(x * 0.055, y * 0.055)
          + 0.3 * G.valueNoise(x * 0.19 + 9, y * 0.19 + 3)
          + 0.2 * rng();
        var v = Math.floor(190 + 62 * n);
        var i = (y * size + x) * 4;
        img.data[i] = v; img.data[i + 1] = Math.floor(v * 0.985); img.data[i + 2] = Math.floor(v * 0.95); img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 24);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  function createGround(scene) {
    var size = 72, seg = 260;
    var geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cMud = new THREE.Color(0x3b2c1e);
    var cWet = new THREE.Color(0x6b5335);
    var cSand = new THREE.Color(0xb69660);
    var cOlive = new THREE.Color(0x69703a);
    var cGold = new THREE.Color(0x95834a);
    var cDry = new THREE.Color(0xaa8e5c);
    var tmp = new THREE.Color();
    var tmp2 = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      var h = G.terrainHeight(x, z);
      pos.setY(i, h);
      var r = Math.sqrt(x * x + z * z);
      var n1 = G.valueNoise(x * 0.33 + 11.3, z * 0.33 + 4.7);
      var n2 = G.valueNoise(x * 1.1 + 3.1, z * 1.1 + 8.8);
      tmp.copy(cOlive).lerp(cGold, n1);
      tmp.lerp(cDry, G.smoothstep(12, 27, r) * 0.55);
      // sandy/muddy ring around the water
      var sand = G.smoothstep(0.42, 0.20, h);
      tmp2.copy(tmp).lerp(cSand, sand);
      var wet = G.smoothstep(0.15, 0.055, h);
      tmp2.lerp(cWet, wet * 0.85);
      var mud = G.smoothstep(0.05, 0.0, h);
      tmp2.lerp(cMud, mud);
      var shade = 0.86 + 0.28 * n2;
      colors[i * 3] = tmp2.r * shade;
      colors[i * 3 + 1] = tmp2.g * shade;
      colors[i * 3 + 2] = tmp2.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: makeGroundTexture(),
      roughness: 1.0,
      metalness: 0.0
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);

    // dark muddy bed just under the water so there is never a hole in the world
    var bed = new THREE.Mesh(
      new THREE.CircleGeometry(3.4, 64),
      new THREE.MeshStandardMaterial({ color: 0x261c13, roughness: 1 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = -0.55;
    scene.add(bed);
    return mesh;
  }

  /* --------------------------------------------------------------- water */
  function createWater(scene) {
    var MAX_RIPPLES = 14;
    var ripples = [];
    for (var i = 0; i < MAX_RIPPLES; i++) ripples.push(new THREE.Vector4(0, 0, 0, 0));
    var uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIR.clone() },
      uRipples: { value: ripples },
      uWaterY: { value: G.WATER_LEVEL }
    };
    var mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: uniforms,
      vertexShader: [
        'varying vec3 vWorld;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 uSunDir;',
        'uniform vec4 uRipples[14];',
        'varying vec3 vWorld;',
        'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float noise(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  vec2 u = f*f*(3.0-2.0*f);',
        '  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), u.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y);',
        '}',
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  float r = length(p);',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.2);',
        '  // slow ambient surface shimmer',
        '  float n = noise(p * 5.0 + vec2(uTime * 0.22, -uTime * 0.16)) - 0.5;',
        '  float n2 = noise(p * 13.0 - vec2(uTime * 0.35, uTime * 0.11)) - 0.5;',
        '  vec3 deep = mix(vec3(0.012, 0.044, 0.050), vec3(0.032, 0.078, 0.072), smoothstep(0.0, 2.9, r));',
        '  // perturbed mirror normal for reflections and sun glitter',
        '  vec3 N = normalize(vec3(n * 0.34 + n2 * 0.13, 1.0, n2 * 0.34));',
        '  vec3 R = reflect(-V, N);',
        '  float ry = clamp(R.y, 0.0, 1.0);',
        '  vec3 refl = mix(vec3(1.00, 0.55, 0.25), vec3(0.45, 0.68, 0.96), smoothstep(0.0, 0.16, ry));',
        '  refl = mix(refl, vec3(0.08, 0.32, 0.78), smoothstep(0.16, 0.72, ry));',
        '  float fres2 = 0.08 + 0.72 * pow(1.0 - clamp(V.y, 0.0, 1.0), 2.8);',
        '  vec3 col = mix(deep, refl, clamp(fres2, 0.0, 0.80));',
        '  float spec = pow(max(dot(R, uSunDir), 0.0), 320.0);',
        '  col += vec3(1.0, 0.80, 0.52) * spec * 2.6;',
        '  // expanding concentric ripples from uniform array',
        '  float rip = 0.0;',
        '  float glint = 0.0;',
        '  for (int i = 0; i < 14; i++) {',
        '    vec4 rp = uRipples[i];',
        '    if (rp.w > 0.001) {',
        '      float d = distance(p, rp.xy);',
        '      float age = rp.z;',
        '      float front = age * 0.52;',
        '      float band = exp(-pow((d - front) * 4.6, 2.0));',
        '      float band2 = exp(-pow((d - front * 0.70) * 6.0, 2.0));',
        '      float wave = sin((d - front) * 38.0 - age * 2.0) * band + 0.55 * sin((d - front * 0.70) * 44.0 - age * 1.6) * band2;',
        '      float fade = exp(-age * 0.95) * smoothstep(0.0, 0.10, age);',
        '      rip += rp.w * wave * fade;',
        '      glint += rp.w * (band + 0.4 * band2) * fade * pow(max(dot(normalize(vec3((p.x - rp.x), 3.0, (p.y - rp.y))), normalize(uSunDir + V)), 0.0), 4.0);',
        '    }',
        '  }',
        '  col += vec3(0.82, 0.94, 0.98) * rip * 0.50;',
        '  col += vec3(1.0, 0.86, 0.66) * glint * 1.25;',
        '  // tiny warm glints drifting on the surface',
        '  float sparkle = pow(noise(p * 34.0 + vec2(uTime * 0.55, -uTime * 0.33)), 16.0);',
        '  col += vec3(1.0, 0.86, 0.66) * sparkle * 0.45;',
        '  // muddy, darker edges',
        '  col = mix(vec3(0.11, 0.09, 0.060), col, smoothstep(2.45, 3.08, r));',
        '  float alpha = mix(0.90, 0.76, smoothstep(2.4, 3.1, r));',
        '  gl_FragColor = vec4(col, alpha);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });

    var mesh = new THREE.Mesh(new THREE.CircleGeometry(3.25, 128), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = G.WATER_LEVEL;
    mesh.renderOrder = 2;
    scene.add(mesh);

    // A little "sky card" reflection is provided by the fresnel/sky colors above.
    return { mesh: mesh, uniforms: uniforms, maxRipples: MAX_RIPPLES };
  }

  /* -------------------------------------------------------------- grass */
  function makeGrassGeometry() {
    var positions = [];
    var normals = [];
    var blades = 4;
    for (var b = 0; b < blades; b++) {
      var a = (b / blades) * Math.PI + (b % 2) * 0.5;
      var dx = Math.cos(a) * 0.035, dz = Math.sin(a) * 0.035;
      var bendX = Math.cos(a + 1.2) * 0.10, bendZ = Math.sin(a + 1.2) * 0.10;
      var ox = Math.cos(a) * 0.025, oz = Math.sin(a) * 0.025;
      // triangle: base-left, base-right, tip
      positions.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox + bendX, 1.0, oz + bendZ);
      for (var k = 0; k < 3; k++) normals.push(0, 1, 0);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  }

  function createGrass(scene, windUniform) {
    var COUNT = 6400;
    var geo = makeGrassGeometry();
    var mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uTime = windUniform;
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  float ph = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.41;',
        '  float sway = sin(uTime * 1.55 + ph) * 0.09 + sin(uTime * 2.7 + ph * 1.7) * 0.035;',
        '  transformed.x += sway * transformed.y;',
        '  transformed.z += sway * 0.45 * transformed.y;',
        '#endif'
      ].join('\n'));
    };
    mat.customProgramCacheKey = function () { return 'savanna-grass'; };

    var mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    var rng = G.mulberry32(90210);
    var dummy = new THREE.Object3D();
    var color = new THREE.Color();
    var cA = new THREE.Color(0x8a853f), cB = new THREE.Color(0xb39a57), cC = new THREE.Color(0x6f7c3d), cD = new THREE.Color(0xc0a565);
    var placed = 0, guard = 0;
    while (placed < COUNT && guard < COUNT * 12) {
      guard++;
      var x = (rng() * 2 - 1) * 29;
      var z = (rng() * 2 - 1) * 29;
      var r = Math.sqrt(x * x + z * z);
      var h = G.terrainHeight(x, z);
      if (h < 0.30 || r < 3.55) continue;
      // thinner on the beaten path ellipse
      var onPath = Math.abs(z - 5.24) < 1.60 && Math.abs(x) < 3.7;
      if (onPath && rng() < 0.86) continue;
      // clump density with noise
      var dens = G.valueNoise(x * 0.22 + 5.2, z * 0.22 + 9.1);
      if (rng() > 0.25 + dens * 0.9) continue;
      var s = 0.22 + rng() * 0.38 + G.smoothstep(5, 16, r) * 0.12;
      dummy.position.set(x, h - 0.01, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(0.65 + rng() * 0.65, s, 0.65 + rng() * 0.65);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      var n = rng();
      if (n < 0.4) color.copy(cA).lerp(cB, rng());
      else if (n < 0.75) color.copy(cC).lerp(cA, rng());
      else color.copy(cB).lerp(cD, rng());
      color.multiplyScalar(0.82 + rng() * 0.35);
      mesh.setColorAt(placed, color);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    return mesh;
  }

  /* -------------------------------------------------------------- reeds */
  function createReeds(scene) {
    var COUNT = 96;
    var stalkGeo = new THREE.CylinderGeometry(0.010, 0.017, 1, 5);
    stalkGeo.translate(0, 0.5, 0);
    var headGeo = new THREE.CylinderGeometry(0.030, 0.036, 0.24, 6);
    var stalkMat = new THREE.MeshStandardMaterial({ color: 0x66712f, roughness: 0.95 });
    var headMat = new THREE.MeshStandardMaterial({ color: 0x5a3d22, roughness: 1.0 });
    var stalks = new THREE.InstancedMesh(stalkGeo, stalkMat, COUNT);
    var heads = new THREE.InstancedMesh(headGeo, headMat, COUNT);
    stalks.castShadow = true; heads.castShadow = true;
    var rng = G.mulberry32(771);
    var dummy = new THREE.Object3D();
    var placed = 0, guard = 0;
    while (placed < COUNT && guard < 6000) {
      guard++;
      // mostly around the far and left shore, leaving the near drinking edge readable
      var band = rng();
      var ang;
      if (band < 0.42) ang = 2.05 + rng() * 1.15;       // left / back-left
      else if (band < 0.82) ang = 3.35 + rng() * 1.45;  // back / right-back
      else ang = -0.15 + rng() * 0.35;                   // thin patch far right
      var rad = 3.02 + rng() * 0.42;
      var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      var h = G.terrainHeight(x, z);
      if (h < 0.01 || h > 0.34) continue;
      var height = 0.72 + rng() * 0.78;
      dummy.position.set(x, h - 0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.16, rng() * TAU, (rng() - 0.5) * 0.16);
      dummy.scale.set(0.8 + rng() * 0.5, height, 0.8 + rng() * 0.5);
      dummy.updateMatrix();
      stalks.setMatrixAt(placed, dummy.matrix);
      dummy.scale.set(1, 0.8 + rng() * 0.5, 1);
      dummy.position.y = h + height - 0.02 - 0.10;
      dummy.updateMatrix();
      heads.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    stalks.count = placed; heads.count = placed;
    scene.add(stalks); scene.add(heads);
    return { stalks: stalks, heads: heads };
  }

  /* -------------------------------------------------------------- rocks */
  function createRocks(scene) {
    var rng = G.mulberry32(3107);
    var geo = new THREE.DodecahedronGeometry(1, 0);
    var mat = new THREE.MeshStandardMaterial({ color: 0x7d6e5c, roughness: 0.98, flatShading: true });
    var spots = [
      [-4.15, 3.75, 0.15], [-3.6, 2.2, 0.26], [-2.2, 2.35, 0.34], [1.4, 2.35, 0.22],
      [2.8, 2.65, 0.30], [4.6, 7.4, 0.26], [-5.6, 7.8, 0.20], [4.6, 1.2, 0.4],
      [-6.6, 1.4, 0.5], [7.2, 9.2, 0.35], [-8.2, 6.4, 0.42], [1.2, 9.6, 0.18],
      [-2.8, -3.9, 0.4], [3.6, -3.3, 0.32], [-5.7, -2.9, 0.55], [8.0, -2.2, 0.45]
    ];
    for (var i = 0; i < spots.length; i++) {
      var s = spots[i];
      var x = s[0], z = s[1], sc = s[2];
      var y = G.terrainHeight(x, z);
      var rock = new THREE.Mesh(geo, mat);
      rock.position.set(x, y + sc * 0.28, z);
      rock.scale.set(sc * (0.9 + rng() * 0.6), sc * (0.55 + rng() * 0.35), sc * (0.8 + rng() * 0.5));
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rock.castShadow = true; rock.receiveShadow = true;
      scene.add(rock);
    }
  }

  /* ------------------------------------------------------------ acacias */
  function addBranch(group, from, to, r0, r1, mat) {
    var dir = new THREE.Vector3().subVectors(to, from);
    var len = dir.length();
    var geo = new THREE.CylinderGeometry(r1, r0, len, 7);
    var m = new THREE.Mesh(geo, mat);
    m.position.copy(from).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    m.castShadow = true;
    group.add(m);
  }

  function makeAcacia(scene, x, z, s, seed) {
    var rng = G.mulberry32(seed);
    var g = new THREE.Group();
    var y = G.terrainHeight(x, z) - 0.10;
    g.position.set(x, y, z);
    var bark = new THREE.MeshStandardMaterial({ color: 0x4b3726, roughness: 1 });
    var trunkH = 2.15 * s;
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * s, 0.21 * s, trunkH, 8), bark);
    trunk.position.set(0, trunkH / 2, 0);
    trunk.rotation.z = (rng() - 0.5) * 0.16;
    trunk.castShadow = true;
    g.add(trunk);
    var fork = new THREE.Vector3(0, trunkH * 0.80, 0);
    var ends = [];
    for (var b = 0; b < 5; b++) {
      var a = b * TAU / 5 + rng() * 0.6;
      var len = (0.95 + rng() * 0.55) * s;
      var end = new THREE.Vector3(Math.cos(a) * len, trunkH + (0.45 + rng() * 0.30) * s, Math.sin(a) * len);
      addBranch(g, fork.clone(), end, 0.075 * s, 0.030 * s, bark);
      ends.push(end);
    }
    var leafCols = [0x4c5f2d, 0x5a6d34, 0x425529, 0x64753a, 0x50642f];
    var mats = leafCols.map(function (c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 1 }); });
    // a wide, flat umbrella crown
    for (var k = 0; k < 12; k++) {
      var e = ends[k % ends.length];
      var leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mats[Math.floor(rng() * mats.length)]);
      var spread = 0.35 + rng() * 0.65;
      leaf.position.set(
        e.x * spread + (rng() - 0.5) * 0.5 * s,
        trunkH + (0.36 + rng() * 0.42) * s,
        e.z * spread + (rng() - 0.5) * 0.5 * s
      );
      leaf.scale.set((0.95 + rng() * 0.55) * s, (0.28 + rng() * 0.16) * s, (0.82 + rng() * 0.48) * s);
      leaf.rotation.y = rng() * TAU;
      leaf.castShadow = true;
      g.add(leaf);
    }
    scene.add(g);
    return g;
  }

  function createAcacias(scene) {
    var trees = [
      [-10.5, -10.5, 1.75, 11], [9.5, -13.0, 1.50, 12], [-17.0, -5.0, 1.60, 13],
      [15.0, -6.0, 1.40, 14], [-5.5, -20.0, 2.10, 15], [5.0, -23.0, 1.70, 16],
      [21.0, -1.0, 1.25, 17], [-21.0, 2.5, 1.35, 18], [-14.5, -17.0, 1.55, 19]
    ];
    for (var i = 0; i < trees.length; i++) makeAcacia(scene, trees[i][0], trees[i][1], trees[i][2], trees[i][3]);
  }

  function createHills(scene) {
    var rng = G.mulberry32(5511);
    var cols = [0x8f7f70, 0x978677, 0x847c78, 0x9b8572];
    for (var i = 0; i < 9; i++) {
      var a = -Math.PI * 1.05 + (i / 8) * Math.PI * 1.10 + (rng() - 0.5) * 0.06;
      var rad = 50 + rng() * 8;
      var x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      var mat = new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 1 });
      var hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mat);
      hill.position.set(x, -1.8, z);
      hill.scale.set(12 + rng() * 9, 2.6 + rng() * 2.2, 8 + rng() * 5);
      scene.add(hill);
    }
  }

  window.World = {
    SUN_DIR: SUN_DIR,
    createSky: createSky,
    createLights: createLights,
    createGround: createGround,
    createWater: createWater,
    createGrass: createGrass,
    createReeds: createReeds,
    createRocks: createRocks,
    createAcacias: createAcacias,
    createHills: createHills
  };
})();
