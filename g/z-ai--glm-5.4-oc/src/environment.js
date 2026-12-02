// environment.js — sky dome, sun & hemisphere lights, savanna ground, hills, acacias, grass, rocks, clouds.
window.G = window.G || {};
(function (G) {
  'use strict';
  var rad = Math.PI / 180;

  G.Environment = function (scene, renderer, opts) {
    opts = opts || {};
    var pathR = opts.pathR || 30, rnd = G.mulberry32(opts.seed || 11);
    this.scene = scene; this.renderer = renderer; this.sunU = 0.72;
    // ---- sky dome
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(0, 1, 0) }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color(0.55, 0.50, 0.38) }, sunCol: { value: new THREE.Color() }, haze: { value: 0.5 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: [
        'uniform vec3 sunDir, zenith, horizon, ground, sunCol; uniform float haze; varying vec3 vDir;',
        'void main(){ vec3 d = normalize(vDir); float h = d.y;',
        ' vec3 sky = mix(horizon, zenith, pow(max(h, 0.0), 0.38));',
        ' float c = max(dot(d, sunDir), 0.0);',
        ' vec3 col = sky + sunCol * (0.35 * pow(c, 24.0) + 0.9 * pow(c, 400.0) + 1.2 * pow(c, 3000.0)) + horizon * haze * pow(1.0 - max(h, 0.0), 6.0) * 0.4;',
        ' if (h < 0.0) col = mix(horizon * 0.95, ground, smoothstep(0.0, -0.08, h));',
        ' gl_FragColor = vec4(col, 1.0);',
        '#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'].join('\n')
    });
    var sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
    sky.frustumCulled = false; scene.add(sky);
    this.sky = sky; this.skyMat = skyMat;
    scene.fog = new THREE.Fog(0xd9d1b8, 60, 420);
    // ---- lights
    var sun = new THREE.DirectionalLight(0xffffff, 3.0);
    sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
    var sc = sun.shadow.camera; sc.near = 5; sc.far = 90; sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14;
    sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2;
    scene.add(sun); scene.add(sun.target);
    var hemi = new THREE.HemisphereLight(0xbfd4ea, 0xb59a5c, 0.9); scene.add(hemi);
    this.sun = sun; this.hemi = hemi;
    // ---- ground
    var gnd = G.makeGroundCanvases(1024, 3);
    var gMap = G.tex(gnd.color, { srgb: true, repeat: [150, 150] }), gBump = G.tex(gnd.bump, { repeat: [150, 150] });
    var gGeo = new THREE.PlaneGeometry(600, 600, 72, 72); var gCol = new Float32Array(gGeo.attributes.position.count * 3); var nLarge = G.makeNoiseGrid(rnd, 20, 600), nLarge2 = G.makeNoiseGrid(rnd, 7, 600);
    for (var gi = 0; gi < gGeo.attributes.position.count; gi++) { var gx2 = gGeo.attributes.position.getX(gi) + 300, gy2 = gGeo.attributes.position.getY(gi) + 300, v2 = 0.78 + 0.34 * nLarge(gx2, gy2) + 0.1 * (nLarge2(gx2, gy2) - 0.5); gCol[gi * 3] = v2; gCol[gi * 3 + 1] = v2 * (0.96 + 0.08 * nLarge2(gy2, gx2)); gCol[gi * 3 + 2] = v2 * 0.92; }
    gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
    var ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ map: gMap, bumpMap: gBump, bumpScale: 0.02, roughness: 1, metalness: 0, vertexColors: true }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    // ---- distant hills ring
    var ring = new THREE.RingGeometry(230, 460, 64, 6), pos = ring.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), r = Math.sqrt(x * x + y * y), a = Math.atan2(y, x);
      var ridge = Math.sin(Math.PI * G.clamp((r - 230) / 110, 0, 1)) * (r < 340 ? 1 : Math.max(0, 1 - (r - 340) / 120));
      var h = ridge * (10 + 26 * G.hash2(Math.floor(a * 23) + 5, 3) + 14 * Math.sin(a * 7 + 1.3) * Math.sin(a * 3.1));
      pos.setZ(i, h);
    }
    ring.computeVertexNormals();
    var hills = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ color: 0x8d9a7a, roughness: 1 }));
    hills.rotation.x = -Math.PI / 2; hills.position.y = -0.5; hills.receiveShadow = false; scene.add(hills);
    // ---- acacias
    var bark = G.tex(G.makeBarkCanvas(256, 5), { srgb: true, repeat: [2, 1] }), leaf = G.tex(G.makeLeafCanvas(256, 9), { srgb: true, repeat: [3, 3] });
    var trunkMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }), leafMat = new THREE.MeshStandardMaterial({ map: leaf, roughness: 0.9 });
    this.trees = [];
    var pathC = new THREE.Vector3(0, 0, -pathR);
    for (var t = 0; t < 9; t++) {
      var ang = rnd() * Math.PI * 2, dist = 12 + rnd() * 75, px = Math.cos(ang) * dist, pz = -pathR + Math.sin(ang) * dist;
      var dPath = Math.abs(Math.hypot(px, pz + pathR) - pathR);
      if (dPath < 12) { dist += 14; px = Math.cos(ang) * dist; pz = -pathR + Math.sin(ang) * dist; }
      scene.add(this.makeAcacia(trunkMat, leafMat, px, pz, 0.8 + rnd() * 0.6, rnd));
    }
    // ---- grass tufts (instanced crossed quads)
    var gCv = G.makeGrassCanvas(128, 17);
    var gTex = G.tex(gCv, { srgb: true, clamp: true });
    var quad = new THREE.BufferGeometry(), qv = [], qi = [];
    for (var k = 0; k < 2; k++) {
      var a = k * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a), b = qv.length / 3;
      qv.push(-0.45 * cs, 0, -0.45 * sn, 0.45 * cs, 0, 0.45 * sn, 0.45 * cs, 0.6, 0.45 * sn, -0.45 * cs, 0.6, -0.45 * sn);
      qi.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    quad.setAttribute('position', new THREE.Float32BufferAttribute(qv, 3)); quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    quad.setIndex(qi); quad.computeVertexNormals();
    var grassMat = new THREE.MeshStandardMaterial({ map: gTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
    var N = 2600, grass = new THREE.InstancedMesh(quad, grassMat, N), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), col = new THREE.Color();
    for (var g = 0; g < N; g++) {
      var r2 = Math.sqrt(rnd()) * 85, an2 = rnd() * Math.PI * 2;
      var gx = Math.cos(an2) * r2, gz = -pathR + Math.sin(an2) * r2;
      var sc2 = 0.7 + rnd() * 0.9;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2); s.set(sc2, sc2 * (0.8 + rnd() * 0.5), sc2);
      m4.compose(new THREE.Vector3(gx, 0, gz), q, s); grass.setMatrixAt(g, m4);
      grass.setColorAt(g, col.setHSL(0.12 + rnd() * 0.06, 0.35 + rnd() * 0.3, 0.45 + rnd() * 0.2));
    }
    grass.receiveShadow = true; scene.add(grass); this.grass = grass;
    // ---- rocks
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7f6e, roughness: 0.95, flatShading: true });
    for (var r3 = 0; r3 < 7; r3++) {
      var rg = new THREE.DodecahedronGeometry(0.5 + rnd() * 0.8, 0), rp = rg.attributes.position;
      for (var v = 0; v < rp.count; v++) { var f = 0.8 + 0.4 * G.hash2(v, r3); rp.setXYZ(v, rp.getX(v) * f, rp.getY(v) * f * 0.6, rp.getZ(v) * f); }
      rg.computeVertexNormals();
      var rock = new THREE.Mesh(rg, rockMat); var ra = rnd() * Math.PI * 2, rr = 10 + rnd() * 60;
      rock.position.set(Math.cos(ra) * rr, 0.1, -pathR + Math.sin(ra) * rr); rock.rotation.set(rnd(), rnd() * 3, rnd()); rock.castShadow = true; rock.receiveShadow = true; scene.add(rock);
    }
    // ---- clouds
    var cloudTex = G.tex(G.makeCloudCanvas(256, 21), { srgb: true, clamp: true });
    this.clouds = [];
    for (var c = 0; c < 12; c++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
      var ca = rnd() * Math.PI * 2, cr = 180 + rnd() * 250, csz = 90 + rnd() * 120;
      sp.position.set(Math.cos(ca) * cr, 90 + rnd() * 60, Math.sin(ca) * cr); sp.scale.set(csz, csz * 0.45, 1);
      sp.userData.v = 0.4 + rnd() * 0.5; scene.add(sp); this.clouds.push(sp);
    }
    this.setSun(this.sunU);
  };

  G.Environment.prototype.makeAcacia = function (trunkMat, leafMat, x, z, sc, rnd) {
    var g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(sc);
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 4.4, 9), trunkMat); trunk.position.y = 2.2; trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk);
    var canopy = new THREE.Group(); canopy.position.y = 0;
    for (var b = 0; b < 3; b++) {
      var br = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 2.6, 6), trunkMat);
      br.position.set(Math.cos(b * 2.1) * 0.9, 5.0, Math.sin(b * 2.1) * 0.9); br.rotation.set(Math.sin(b * 2.1) * 0.6, 0, -Math.cos(b * 2.1) * 0.6); br.castShadow = true; canopy.add(br);
    }
    var blobs = [[0, 6.6, 0, 3.6, 1.0], [2.2, 6.3, 1.2, 2.4, 0.8], [-2.0, 6.5, -1.0, 2.5, 0.85], [0.6, 6.9, -2.2, 2.2, 0.75], [-1.2, 7.0, 1.8, 2.0, 0.7]];
    blobs.forEach(function (bb) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leafMat);
      m.position.set(bb[0], bb[1], bb[2]); m.scale.set(bb[3], bb[3] * bb[4] * 0.32, bb[3] * 0.9); m.castShadow = true; m.receiveShadow = true; canopy.add(m);
    });
    g.add(canopy); this.trees.push(g); return g;
  };

  G.Environment.prototype.setSun = function (u) {
    this.sunU = u = G.clamp(u, 0, 1);
    var el = (10 + 58 * Math.sin(Math.PI * u)) * rad, az = G.lerp(70, 215, u) * rad;
    var dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    var low = G.clamp(1 - el / (45 * rad), 0, 1); // 1 near sunrise/sunset
    var sunCol = new THREE.Color().lerpColors(new THREE.Color(1.0, 0.96, 0.90), new THREE.Color(1.0, 0.62, 0.32), low * low);
    this.sun.color.copy(sunCol); this.sun.intensity = G.lerp(3.1, 1.9, low);
    this.hemi.intensity = G.lerp(0.95, 0.6, low);
    this.hemi.color.set(0xbfd4ea).lerp(new THREE.Color(0xe8c9a0), low * 0.6);
    var zen = new THREE.Color(0.15, 0.36, 0.86).lerp(new THREE.Color(0.30, 0.40, 0.70), low), hor = new THREE.Color(0.66, 0.77, 0.92).lerp(new THREE.Color(1.0, 0.70, 0.42), low * 0.85);
    this.skyMat.uniforms.sunDir.value.copy(dir); this.skyMat.uniforms.zenith.value.copy(zen); this.skyMat.uniforms.horizon.value.copy(hor);
    this.skyMat.uniforms.sunCol.value.copy(sunCol).multiplyScalar(G.lerp(1.0, 0.6, low));
    this.scene.fog.color.copy(hor).multiplyScalar(0.92);
    this.sunDir = dir;
  };
  // follow the subject so the shadow frustum stays tight; texel-snapped to avoid shimmer
  G.Environment.prototype.update = function (targetPos, dt) {
    var d = this.sunDir, texel = 28 / 4096;
    var lx = Math.round(targetPos.x / texel) * texel, lz = Math.round(targetPos.z / texel) * texel;
    this.sun.target.position.set(lx, 0, lz);
    this.sun.position.set(lx + d.x * 45, d.y * 45, lz + d.z * 45);
    this.sun.target.updateMatrixWorld();
    this.clouds.forEach(function (c) { c.position.x += c.userData.v * dt; });
  };
})(window.G);
