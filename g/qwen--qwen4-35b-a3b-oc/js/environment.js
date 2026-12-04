/* Savanna environment: acacia trees, grass tufts, rocks, distant hills.
   Objects near the path scroll backwards (-X) and wrap around, giving the
   illusion that the giraffe walks forward through the landscape. */
window.GEnv = (function () {
  'use strict';

  var WRAP = 46;   // objects wrap when x < -WRAP → x += 2*WRAP

  function rand(a, b) { return a + Math.random() * (b - a); }

  function buildAcacia(scale) {
    var g = new THREE.Group();
    var bark = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 1 });
    var leafColors = [0x556030, 0x5e6b33, 0x4a5528, 0x66713a];

    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 1.4, 7), bark);
    trunk.position.y = 0.7;
    trunk.rotation.z = rand(-0.08, 0.08);
    g.add(trunk);

    var branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 1.1, 6), bark);
    branch.position.set(rand(-0.15, 0.15), 1.7, rand(-0.1, 0.1));
    branch.rotation.z = rand(-0.5, 0.5);
    g.add(branch);

    // flat crown: clustered flattened ellipsoids
    for (var i = 0; i < 6; i++) {
      var mat = new THREE.MeshStandardMaterial({
        color: leafColors[i % leafColors.length], roughness: 1
      });
      var c = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat);
      c.scale.set(rand(0.9, 1.5), rand(0.2, 0.32), rand(0.7, 1.1));
      c.position.set(rand(-0.9, 0.9), rand(1.95, 2.45), rand(-0.7, 0.7));
      g.add(c);
    }
    g.scale.setScalar(scale);
    return g;
  }

  function buildTuft() {
    var g = new THREE.Group();
    var colors = [0x6b5f30, 0x5d5228, 0x7a6c38, 0x514826];
    var n = 3 + ((Math.random() * 3) | 0);
    for (var i = 0; i < n; i++) {
      var mat = new THREE.MeshStandardMaterial({
        color: colors[(Math.random() * colors.length) | 0], roughness: 1
      });
      var b = new THREE.Mesh(new THREE.ConeGeometry(rand(0.05, 0.09), rand(0.25, 0.5), 5), mat);
      b.position.set(rand(-0.12, 0.12), b.geometry.parameters.height / 2 - 0.03, rand(-0.12, 0.12));
      b.rotation.z = rand(-0.3, 0.3);
      b.rotation.x = rand(-0.3, 0.3);
      g.add(b);
    }
    return g;
  }

  function buildRock() {
    var mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(0.08, 0.18, rand(0.26, 0.36)), roughness: 1
    });
    var r = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(0.14, 0.34), 0), mat);
    r.scale.y = rand(0.5, 0.75);
    r.rotation.y = rand(0, Math.PI);
    r.position.y = 0.05;
    return r;
  }

  function build(scene) {
    var movers = [];

    function place(obj, x, z) {
      obj.position.x = x;
      obj.position.z = z;
      scene.add(obj);
      movers.push(obj);
    }

    // trees — kept away from the giraffe and the default camera lane
    for (var i = 0; i < 7; i++) {
      var x = rand(-WRAP, WRAP);
      var z = (Math.random() < 0.5 ? -1 : 1) * rand(5, 22);
      if (Math.abs(x) < 4) x += x < 0 ? -6 : 6;
      place(buildAcacia(rand(1.1, 1.7)), x, z);
    }
    // grass tufts & rocks
    for (var j = 0; j < 26; j++) {
      var tx = rand(-WRAP, WRAP), tz = rand(-24, 16);
      if (Math.abs(tx) < 2.5 && Math.abs(tz) < 2.5) tz += 4;
      place(buildTuft(), tx, tz);
    }
    for (var k = 0; k < 9; k++) {
      place(buildRock(), rand(-WRAP, WRAP), rand(-20, 14));
    }

    // distant hills — static ring around the scene, softened by fog
    var hillMat = new THREE.MeshStandardMaterial({ color: 0x7a6f56, roughness: 1 });
    for (var h = 0; h < 6; h++) {
      var a = (h / 6) * Math.PI * 2 + rand(-0.3, 0.3);
      var hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), hillMat);
      hill.scale.set(rand(18, 30), rand(3.5, 6), rand(8, 14));
      hill.position.set(Math.cos(a) * rand(75, 95), -0.5, Math.sin(a) * rand(75, 95));
      scene.add(hill);
    }

    function scroll(dx) {
      for (var i = 0; i < movers.length; i++) {
        var o = movers[i];
        o.position.x -= dx;
        if (o.position.x < -WRAP) o.position.x += WRAP * 2;
      }
    }

    return { scroll: scroll };
  }

  return { build: build };
})();