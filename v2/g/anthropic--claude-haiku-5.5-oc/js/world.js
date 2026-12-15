/* Environment: uneven savanna ground, waterhole with touch ripples, lights, scenery, orbit camera. */
(function (global) {
  'use strict';
  var THREE = global.THREE, PI = Math.PI;
  var MAXR = 64;

  var RIPPLE_GLSL = [
    'uniform vec4 uRip[' + MAXR + '];',
    'uniform int uRipN;',
    'uniform float uTime;',
    'float rippleH(vec2 p) {',
    '  float h = 0.0;',
    '  for (int i = 0; i < ' + MAXR + '; i++) {',
    '    if (i >= uRipN) break;',
    '    vec4 r = uRip[i];',
    '    float age = mod(uTime - r.z + 20.0, 20.0);',
    '    if (age > 3.5) continue;',
    '    float d = length(p - r.xy);',
    '    float w = d - 0.9 * age;',
    '    float env = exp(-w * w * 18.0) * exp(-1.1 * age) / (0.3 + d * 1.2);',
    '    h += r.w * env * cos(w * 22.0);',
    '  }',
    '  return h;',
    '}'
  ].join('\n');

  var RIPPLE_NORMAL = [
    'float e = 0.02;',
    'float hx = rippleH(position.xz + vec2(e, 0.0)) - rippleH(position.xz - vec2(e, 0.0));',
    'float hz = rippleH(position.xz + vec2(0.0, e)) - rippleH(position.xz - vec2(0.0, e));',
    'vec3 objectNormal = normalize(vec3(-hx / (2.0 * e), 1.0, -hz / (2.0 * e)));'
  ].join('\n');

  function ripplesToUniform(list) {
    var arr = [];
    for (var i = 0; i < MAXR; i++) {
      var r = list[i];
      arr.push(r ? new THREE.Vector4(r.x, r.z, r.tau, r.amp) : new THREE.Vector4());
    }
    return arr;
  }

  function createWorld(scene, ripples) {
    var H = global.GiraffeSim.groundH;
    scene.background = new THREE.Color(0xc9d6dc);
    scene.fog = new THREE.Fog(0xd8d0b4, 26, 70);

    // Ground: rolling savanna with muddy pond bank.
    var gg = new THREE.PlaneGeometry(70, 70, 260, 260);
    gg.rotateX(-PI / 2);
    var pos = gg.attributes.position, col = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      pos.setY(i, H(x, z));
      var n = 0.5 + 0.5 * Math.sin(x * 1.3 + z * 0.7) * Math.cos(z * 1.1 - x * 0.4);
      var wet = 1 - smooth(2.6, 3.8, r);
      var cr = 0.66 - 0.1 * n - 0.22 * wet, cg = 0.56 - 0.08 * n - 0.2 * wet, cb = 0.33 - 0.05 * n - 0.15 * wet;
      col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    gg.computeVertexNormals();
    var ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    ground.receiveShadow = true;
    scene.add(ground);

    // Water: flat surface at y = 0 whose vertices move with the ripple events.
    var wg = new THREE.PlaneGeometry(6.6, 6.6, 220, 220);
    wg.rotateX(-PI / 2);
    var waterTime = { value: 0 };
    var wm = new THREE.MeshStandardMaterial({
      color: 0x2f5d66, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.86
    });
    var rip = ripplesToUniform(ripples);
    wm.onBeforeCompile = function (shader) {
      shader.uniforms.uRip = { value: rip };
      shader.uniforms.uRipN = { value: Math.min(ripples.length, MAXR) };
      shader.uniforms.uTime = waterTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + RIPPLE_GLSL)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);\ntransformed.y += rippleH(position.xz);')
        .replace('#include <beginnormal_vertex>', RIPPLE_NORMAL);
    };
    var water = new THREE.Mesh(wg, wm);
    water.receiveShadow = true;
    scene.add(water);

    // Lights: warm low sun, soft sky fill.
    scene.add(new THREE.HemisphereLight(0xe6eef2, 0x7a6a44, 1.0));
    var sun = new THREE.DirectionalLight(0xffe2b8, 2.2);
    sun.position.set(6, 11, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera;
    sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    scene.add(sun.target);

    addScenery(scene, H);
    return { waterTime: waterTime };
  }

  function smooth(a, b, x) {
    var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  function addScenery(scene, H) {
    var rnd = (function (s) {
      return function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    })(4242);
    var trunkM = new THREE.MeshStandardMaterial({ color: 0x5b4632, roughness: 1 });
    var leafM = new THREE.MeshStandardMaterial({ color: 0x6f7a3a, roughness: 0.9 });
    var bushM = new THREE.MeshStandardMaterial({ color: 0x7d7d45, roughness: 0.95 });
    var rockM = new THREE.MeshStandardMaterial({ color: 0x8a8175, roughness: 0.95, flatShading: true });

    function ellipsoid(rx, ry, rz, mat, x, y, z, parent) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
      m.scale.set(rx, ry, rz); m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    }

    var spots = [[-13, -9], [11, -10], [15, 7], [-11, 12], [4, 15], [-17, 2], [18, -2]];
    spots.forEach(function (p) {
      var g = new THREE.Group();
      var x = p[0], z = p[1], h = H(x, z);
      g.position.set(x, h, z);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 3.2, 8), trunkM);
      trunk.position.y = 1.6; trunk.castShadow = true;
      g.add(trunk);
      ellipsoid(2.2, 0.55, 1.7, leafM, 0, 3.4, 0, g);
      ellipsoid(1.3, 0.45, 1.1, leafM, 1.3, 3.0, 0.4, g);
      ellipsoid(1.2, 0.4, 1.0, leafM, -1.1, 3.1, -0.5, g);
      scene.add(g);
    });

    for (var i = 0; i < 26; i++) {
      var a = rnd() * 2 * PI, d = 4.2 + rnd() * 16;
      var x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(z) < 2.2 && x < -2.5) continue;
      ellipsoid(0.5 + rnd() * 0.5, 0.35 + rnd() * 0.3, 0.5 + rnd() * 0.5, bushM, x, H(x, z) + 0.2, z, scene);
    }

    for (var k = 0; k < 9; k++) {
      var ra = rnd() * 2 * PI, rd = 4.0 + rnd() * 10;
      var rx = Math.cos(ra) * rd, rz = Math.sin(ra) * rd;
      if (Math.abs(rz) < 2.2 && rx < -2.5) continue;
      var rs = 0.15 + rnd() * 0.25;
      var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), rockM);
      rock.scale.set(1, 0.6, 1);
      rock.position.set(rx, H(rx, rz) + rs * 0.2, rz);
      rock.rotation.set(rnd() * 3, rnd() * 3, 0);
      rock.castShadow = true; rock.receiveShadow = true;
      scene.add(rock);
    }
  }

  // Orbit camera driven by mouse drag and wheel. Only touches the camera.
  function createOrbit(camera, dom) {
    var st = { theta: 0.55, phi: 1.2, r: 15, target: new THREE.Vector3(-1.6, 1.5, 0.2) };
    var drag = null;
    dom.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY };
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', function (e) {
      if (!drag) return;
      st.theta -= (e.clientX - drag.x) * 0.006;
      st.phi = Math.min(1.5, Math.max(0.12, st.phi - (e.clientY - drag.y) * 0.005));
      drag = { x: e.clientX, y: e.clientY };
    });
    dom.addEventListener('pointerup', function () { drag = null; });
    dom.addEventListener('pointercancel', function () { drag = null; });
    dom.addEventListener('wheel', function (e) {
      e.preventDefault();
      st.r = Math.min(30, Math.max(4, st.r * Math.exp(e.deltaY * 0.001)));
    }, { passive: false });
    dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    return {
      update: function () {
        var sp = Math.sin(st.phi);
        camera.position.set(
          st.target.x + st.r * sp * Math.sin(st.theta),
          st.target.y + st.r * Math.cos(st.phi),
          st.target.z + st.r * sp * Math.cos(st.theta));
        camera.lookAt(st.target);
      }
    };
  }

  global.GiraffeWorld = { createWorld: createWorld, createOrbit: createOrbit };
})(typeof window !== 'undefined' ? window : this);
