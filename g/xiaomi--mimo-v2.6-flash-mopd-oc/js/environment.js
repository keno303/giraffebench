/* environment.js — sky, sun, savanna floor, acacias, rocks, grass tufts */
(function (G) {
  'use strict';

  var V3 = THREE.Vector3;

  /* --------------------------------------------------------------- sky ---- */
  function buildSky() {
    var geo = new THREE.SphereGeometry(900, 56, 28);
    var mat = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;

    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    var cTop = new THREE.Color(), cHor = new THREE.Color(), cGnd = new THREE.Color();
    var cSun = new THREE.Color(), out = new THREE.Color();
    var dir = new V3();

    mesh.updateSky = function (sunDir, phase) {
      /* phase: 0 = dawn, 0.5 = noon, 1 = dusk */
      var low = 1 - Math.min(1, Math.abs(phase - 0.5) * 2);   /* 1 at noon */
      cTop.setHSL(0.600 - 0.015 * low, 0.60 + 0.14 * low, 0.22 + 0.22 * low,
                  THREE.SRGBColorSpace);
      cHor.setHSL(0.045 + 0.060 * low, 0.68 - 0.24 * low, 0.44 + 0.18 * low,
                  THREE.SRGBColorSpace);
      cGnd.setHSL(0.09, 0.26, 0.20 + 0.10 * low, THREE.SRGBColorSpace);
      cSun.setHSL(0.075, 0.85, 0.55 + 0.25 * low, THREE.SRGBColorSpace);

      for (var i = 0; i < pos.count; i++) {
        dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
        var h = dir.y;
        var t = G.smoothstep(-0.06, 0.16, h);
        out.copy(cHor).lerp(cTop, t);
        if (h < 0) out.lerp(cGnd, G.smoothstep(0, -0.25, h));
        var sd = Math.max(0, dir.dot(sunDir));
        var glow = Math.pow(sd, 8) * 0.16 + Math.pow(sd, 90) * 0.45 + Math.pow(sd, 2500) * 5.0;
        out.r += cSun.r * glow; out.g += cSun.g * glow; out.b += cSun.b * glow;
        colors[i * 3] = out.r; colors[i * 3 + 1] = out.g; colors[i * 3 + 2] = out.b;
      }
      geo.attributes.color.needsUpdate = true;
    };
    return mesh;
  }

  /* -------------------------------------------------------------- ground -- */
  function buildGround() {
    var tex = G.textures.makeGround(512);
    tex.repeat.set(150, 150);
    var bump = tex.clone();
    bump.needsUpdate = true;
    bump.repeat.set(150, 150);
    bump.encoding = THREE.LinearEncoding;

    var mat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: bump, bumpScale: 0.35, roughness: 0.97, metalness: 0
    });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 1, 1), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  }

  /* --------------------------------------------------------------- trees -- */
  function acacia(rng) {
    var g = new THREE.Group();
    var bark = new THREE.MeshStandardMaterial({ color: 0x5b4a36, roughness: 0.95 });
    var leaf = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.24 + rng() * 0.05, 0.36, 0.20 + rng() * 0.07, THREE.SRGBColorSpace),
      roughness: 1.0, flatShading: true
    });

    var h = 3.2 + rng() * 2.6;
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.26, h, 7, 3), bark);
    trunk.position.y = h / 2;
    trunk.rotation.z = (rng() - 0.5) * 0.16;
    trunk.castShadow = true;
    g.add(trunk);

    var nBr = 3 + ((rng() * 3) | 0);
    for (var i = 0; i < nBr; i++) {
      var a = (i / nBr) * Math.PI * 2 + rng();
      var len = 1.3 + rng() * 1.5;
      var br = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.10, len, 6), bark);
      br.position.set(Math.cos(a) * len * 0.34, h * (0.82 + rng() * 0.16), Math.sin(a) * len * 0.34);
      br.rotation.z = Math.cos(a) * 1.05;
      br.rotation.x = -Math.sin(a) * 1.05;
      br.castShadow = true;
      g.add(br);
    }

    /* flat, spreading crown */
    var nC = 3 + ((rng() * 3) | 0);
    for (var c = 0; c < nC; c++) {
      var a2 = (c / nC) * Math.PI * 2 + rng() * 1.4;
      var rad = 1.5 + rng() * 1.6;
      var canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), leaf);
      canopy.scale.set(rad, rad * (0.24 + rng() * 0.10), rad);
      canopy.position.set(Math.cos(a2) * (0.6 + rng() * 1.5),
                          h + 0.25 + rng() * 0.7,
                          Math.sin(a2) * (0.6 + rng() * 1.5));
      canopy.castShadow = true;
      g.add(canopy);
    }
    return g;
  }

  function rock(rng) {
    var geo = new THREE.IcosahedronGeometry(1, 1);
    var p = geo.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var f = 0.72 + rng() * 0.55;
      p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f);
    }
    geo.computeVertexNormals();
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.09, 0.10, 0.34 + rng() * 0.12, THREE.SRGBColorSpace),
      roughness: 0.95, flatShading: true
    }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }

  function grassField(scene, rng) {
    /* two crossed quads, one instanced draw call */
    var w = 0.55, h = 0.42;
    var pos = new Float32Array([
      -w, 0, 0,  w, 0, 0,  w, h, 0,  -w, h, 0,
      0, 0, -w,  0, 0, w,  0, h, w,  0, h, -w
    ]);
    var uv = new Float32Array([
      0, 0, 1, 0, 1, 1, 0, 1,
      0, 0, 1, 0, 1, 1, 0, 1
    ]);
    var nor = new Float32Array([
      0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
      1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0
    ]);
    var idx = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);

    var tex = G.textures.makeGrassBlade(128);
    var mat = new THREE.MeshStandardMaterial({
      map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1,
      color: 0xcfd6a8
    });
    var count = 1400;
    var inst = new THREE.InstancedMesh(geo, mat, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3();
    var e = new THREE.Euler();
    var placed = 0, guard = 0;
    while (placed < count && guard++ < count * 30) {
      var a = rng() * Math.PI * 2;
      var r = 6 + Math.pow(rng(), 0.6) * 130;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(r - 35) < 1.5) continue;          /* worn trail */
      p.set(x, 0, z);
      e.set(0, rng() * Math.PI, 0);
      q.setFromEuler(e);
      var sc = 0.7 + rng() * 0.9;
      s.set(sc, sc * (0.8 + rng() * 0.7), sc);
      m4.compose(p, q, s);
      inst.setMatrixAt(placed++, m4);
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  }

  /* --------------------------------------------------------------- build -- */
  function build(scene) {
    var rng = G.mulberry32(20261203);
    var group = new THREE.Group();

    var sky = buildSky();
    scene.add(sky);
    scene.add(buildGround());

    /* lights */
    var sun = new THREE.DirectionalLight(0xfff1d6, 1.60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    var S = 16;
    sun.shadow.camera.left = -S; sun.shadow.camera.right = S;
    sun.shadow.camera.top = S; sun.shadow.camera.bottom = -S;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.022;
    scene.add(sun);
    scene.add(sun.target);

    var hemi = new THREE.HemisphereLight(0xa9c9ea, 0x8a7a4e, 0.52);
    scene.add(hemi);
    var amb = new THREE.AmbientLight(0xffffff, 0.13);
    scene.add(amb);
    /* soft counter-light so the shaded flank never goes flat black */
    var fill = new THREE.DirectionalLight(0xbcd6f2, 0.55);
    scene.add(fill);
    scene.add(fill.target);

    /* vegetation */
    var i, a, r, x, z;
    for (i = 0; i < 34; i++) {
      a = rng() * Math.PI * 2;
      r = 9 + Math.pow(rng(), 0.7) * 135;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
      if (Math.abs(r - 35) < 3.5) { r += 7; x = Math.cos(a) * r; z = Math.sin(a) * r; }
      var t = acacia(rng);
      t.position.set(x, 0, z);
      t.rotation.y = rng() * Math.PI * 2;
      var sc = 0.75 + rng() * 0.7;
      t.scale.setScalar(sc);
      group.add(t);
    }
    for (i = 0; i < 22; i++) {
      a = rng() * Math.PI * 2;
      r = 7 + Math.pow(rng(), 0.7) * 120;
      var rk = rock(rng);
      rk.position.set(Math.cos(a) * r, 0.05 + rng() * 0.1, Math.sin(a) * r);
      rk.scale.setScalar(0.25 + rng() * 0.75);
      rk.rotation.y = rng() * Math.PI;
      group.add(rk);
    }
    group.add(grassField(scene, rng));
    scene.add(group);

    /* atmosphere */
    scene.fog = new THREE.Fog(0xc9c3a4, 70, 430);

    var sunDir = new V3(0.4, 0.8, 0.35).normalize();
    var api = {
      sun: sun, hemi: hemi, amb: amb, fill: fill, sky: sky, group: group,
      sunDir: sunDir,
      setTime: function (phase) {
        /* phase 0..1 across the day; 0.5 = solar noon */
        var el = Math.sin(Math.PI * G.clamp(phase, 0.03, 0.97)) * 1.05;   /* elevation factor */
        var az = G.lerp(-1.15, 1.15, phase);
        var e = Math.max(0.06, el);
        sunDir.set(Math.sin(az) * 0.75, e, Math.cos(az) * 0.55).normalize();
        var warm = 1 - G.smoothstep(0.10, 0.55, e);
        sun.color.setHSL(0.09 + 0.02 * (1 - warm), 0.55 * warm + 0.12, 0.55 + 0.12 * (1 - warm), THREE.SRGBColorSpace);
        sun.intensity = 0.75 + 1.05 * G.smoothstep(0.06, 0.5, e);
        hemi.intensity = 0.26 + 0.34 * G.smoothstep(0.06, 0.5, e);
        fill.intensity = 0.30 + 0.30 * G.smoothstep(0.06, 0.5, e);
        var low = 1 - Math.min(1, Math.abs(phase - 0.5) * 2);
        var fogC = new THREE.Color().setHSL(0.055 + 0.055 * low, 0.55 - 0.20 * low,
                                            0.46 + 0.16 * low, THREE.SRGBColorSpace);
        scene.fog.color.copy(fogC);
        sky.updateSky(sunDir, phase);
        api.phase = phase;
      },
      update: function (target) {
        sun.position.copy(target).addScaledVector(sunDir, 55);
        sun.target.position.copy(target);
        sun.target.updateMatrixWorld();
        fill.position.copy(target).addScaledVector(sunDir, -50);
        fill.target.position.copy(target);
        fill.target.updateMatrixWorld();
      }
    };
    api.setTime(0.62);
    return api;
  }

  G.environment = { build: build };

})(window.G = window.G || {});
