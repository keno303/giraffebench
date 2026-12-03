/* world.js – the savannah: sky dome, ground, dirt track, acacias, rocks,
   instanced grass, fog and a sun that follows the animal for tight shadows. */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util;

  GIR.buildWorld = function (scene) {
    var T = GIR.textures;
    var rnd = U.rng(1234);
    var world = {};

    /* ---------------- sky dome ---------------- */
    var skyGeo = new THREE.SphereGeometry(400, 32, 20);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x3f7fc4) },
        mid: { value: new THREE.Color(0x9dc6e6) },
        bot: { value: new THREE.Color(0xe8e2cf) }
      },
      vertexShader:
        'varying vec3 vP;\n' +
        'void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;\n' +
        'void main(){ float h = normalize(vP).y;\n' +
        '  vec3 c = h > 0.16 ? mix(mid, top, smoothstep(0.16, 0.75, h)) : mix(bot, mid, smoothstep(-0.05, 0.16, h));\n' +
        '  gl_FragColor = vec4(c, 1.0); }'
    });
    var sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    scene.add(sky);
    world.sky = sky;

    scene.fog = new THREE.Fog(0xd6e3ec, 70, 300);

    /* ---------------- ground ---------------- */
    var grassTex = T.grass({ seed: 21, repeat: [46, 46] });
    var ground = new THREE.Mesh(
      new THREE.CircleGeometry(160, 96),
      new THREE.MeshStandardMaterial({
        map: grassTex, color: grassTex ? 0xffffff : 0x7e8c46, roughness: 1, metalness: 0
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    world.ground = ground;

    /* ---------------- trodden track on the walking circle ---------------- */
    var dirtTex = T.dirt({ seed: 33, repeat: [64, 2] });
    var track = new THREE.Mesh(
      new THREE.RingGeometry(14.6, 17.4, 128, 1),
      new THREE.MeshStandardMaterial({
        map: dirtTex, color: dirtTex ? 0xd8c8ab : 0x9a805a, roughness: 1,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
      })
    );
    track.rotation.x = -Math.PI / 2;
    track.position.y = 0.012;
    track.receiveShadow = true;
    scene.add(track);

    /* ---------------- acacia trees ---------------- */
    var barkMat = new THREE.MeshStandardMaterial({ color: 0x6b5540, roughness: 1 });
    var leafMat = new THREE.MeshStandardMaterial({ color: 0x6f8a3f, roughness: 1 });
    var leafMat2 = new THREE.MeshStandardMaterial({ color: 0x86a04d, roughness: 1 });

    function acacia(x, z, scale, seed) {
      var r = U.rng(seed);
      var g = new THREE.Object3D();
      g.position.set(x, 0, z);
      g.scale.setScalar(scale);
      g.rotation.y = r() * Math.PI * 2;

      var h = 3.4 + r() * 1.6;
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.30, h, 8), barkMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (r() - 0.5) * 0.16;
      trunk.castShadow = true; trunk.receiveShadow = true;
      g.add(trunk);

      for (var b = 0; b < 4; b++) {
        var a = (b / 4) * Math.PI * 2 + r();
        var len = 1.3 + r() * 1.1;
        var br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, len, 6), barkMat);
        br.position.set(Math.cos(a) * len * 0.32, h - 0.1 + len * 0.3, Math.sin(a) * len * 0.32);
        br.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75);
        br.castShadow = true;
        g.add(br);
      }
      // flat umbrella canopy
      var caps = 3;
      for (var c = 0; c < caps; c++) {
        var rad = 2.0 + r() * 1.4;
        var can = new THREE.Mesh(new THREE.SphereGeometry(rad, 14, 8),
          c % 2 ? leafMat : leafMat2);
        can.position.set((r() - 0.5) * 1.6, h + 0.5 + r() * 0.5, (r() - 0.5) * 1.6);
        can.scale.set(1, 0.26 + r() * 0.08, 1);
        can.castShadow = true; can.receiveShadow = true;
        g.add(can);
      }
      scene.add(g);
      return g;
    }

    var trees = [];
    // a few inside the ring, most outside it
    for (var i = 0; i < 5; i++) {
      var a = rnd() * Math.PI * 2, rr = 3 + rnd() * 9;
      trees.push(acacia(Math.cos(a) * rr, Math.sin(a) * rr, 0.85 + rnd() * 0.5, 100 + i));
    }
    for (var j = 0; j < 16; j++) {
      var a2 = rnd() * Math.PI * 2, rr2 = 22 + rnd() * 70;
      trees.push(acacia(Math.cos(a2) * rr2, Math.sin(a2) * rr2, 0.8 + rnd() * 0.8, 200 + j));
    }
    world.trees = trees;

    /* ---------------- rocks ---------------- */
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95 });
    for (var k = 0; k < 14; k++) {
      var ar = rnd() * Math.PI * 2, rr3 = 6 + rnd() * 60;
      var sc = 0.25 + rnd() * 0.8;
      var rock = new THREE.Mesh(new THREE.IcosahedronGeometry(sc, 0), rockMat);
      rock.position.set(Math.cos(ar) * rr3, sc * 0.45, Math.sin(ar) * rr3);
      rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      rock.scale.set(1, 0.7 + rnd() * 0.4, 1);
      rock.castShadow = true; rock.receiveShadow = true;
      scene.add(rock);
    }

    /* ---------------- instanced grass tufts ---------------- */
    var bladeGeo = new THREE.ConeGeometry(0.055, 0.42, 4, 1);
    bladeGeo.translate(0, 0.21, 0);
    var bladeMat = new THREE.MeshStandardMaterial({ color: 0x8b9a4d, roughness: 1 });
    var COUNT = 900;
    var inst = new THREE.InstancedMesh(bladeGeo, bladeMat, COUNT);
    inst.castShadow = true;
    inst.receiveShadow = true;
    var dummy = new THREE.Object3D();
    var col = new THREE.Color();
    var placed = 0, guard = 0;
    while (placed < COUNT && guard < COUNT * 30) {
      guard++;
      var ang = rnd() * Math.PI * 2;
      var rad = Math.sqrt(rnd()) * 90;
      if (rad > 14.0 && rad < 18.0) continue;      // keep the track clear
      var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      dummy.position.set(x, 0, z);
      dummy.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
      var sc2 = 0.6 + rnd() * 1.5;
      dummy.scale.set(sc2 * (0.7 + rnd() * 0.6), sc2, sc2 * (0.7 + rnd() * 0.6));
      dummy.updateMatrix();
      inst.setMatrixAt(placed, dummy.matrix);
      col.setHSL(0.19 + rnd() * 0.06, 0.34 + rnd() * 0.2, 0.34 + rnd() * 0.16);
      inst.setColorAt(placed, col);
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    scene.add(inst);
    world.grass = inst;

    /* ---------------- distant hills ---------------- */
    var hillMat = new THREE.MeshStandardMaterial({ color: 0x7f9470, roughness: 1 });
    for (var h2 = 0; h2 < 9; h2++) {
      var ah = (h2 / 9) * Math.PI * 2 + rnd() * 0.4;
      var rh = 150 + rnd() * 60;
      var hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), hillMat);
      hill.position.set(Math.cos(ah) * rh, -6, Math.sin(ah) * rh);
      hill.scale.set(34 + rnd() * 30, 12 + rnd() * 10, 34 + rnd() * 30);
      scene.add(hill);
    }

    /* ---------------- lights ---------------- */
    var hemi = new THREE.HemisphereLight(0xcfe4ff, 0x9a8a5e, 0.75);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xfff3de, 2.4);
    sun.position.set(26, 34, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    var d = 16;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);
    scene.add(sun.target);

    var fill = new THREE.DirectionalLight(0xbcd6ff, 0.35);
    fill.position.set(-20, 14, -18);
    scene.add(fill);

    world.sun = sun;
    world.hemi = hemi;

    /* keep the shadow frustum centred on the animal */
    world.followSun = function (target) {
      sun.position.set(target.x + 26, 34, target.z + 16);
      sun.target.position.copy(target);
      sun.target.updateMatrixWorld();
    };

    return world;
  };

})(typeof window !== 'undefined' ? window : globalThis);
