/* Giraffe rigs: procedural meshes, coat textures, articulated neck/legs/tail, leg IK. */
(function (global) {
  'use strict';
  var THREE = global.THREE, PI = Math.PI;
  var UP = new THREE.Vector3(0, 1, 0);

  var ADULT = {
    torso: [0.85, 0.42, 0.4], chest: [0.5, 0.44, 0.4], chestAt: [0.45, 0.02, 0],
    neckR: [0.2, 0.13], headR: 0.17, legUp: [0.19, 0.13], legLo: [0.12, 0.08],
    knee: 0.13, hoofR: 0.07, hoofH: 0.14, eyeR: 0.028, tailL: 0.9, rumpX: -0.8,
    seed: 11, spotR: [20, 34], spotN: 150, adult: true,
    base: '#c9a06a', spot: '#5a3a20', line: '#efe0bc'
  };
  var CALF = {
    torso: [0.56, 0.32, 0.3], chest: [0.3, 0.3, 0.28], chestAt: [0.35, 0.0, 0],
    neckR: [0.11, 0.08], headR: 0.13, legUp: [0.09, 0.065], legLo: [0.065, 0.05],
    knee: 0.07, hoofR: 0.045, hoofH: 0.1, eyeR: 0.034, tailL: 0.45, rumpX: -0.55,
    seed: 27, spotR: [9, 17], spotN: 260, adult: false,
    base: '#e2c89c', spot: '#9a6a40', line: '#f4e6c8'
  };

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // Coat: a reticulated pattern of irregular patches (adult) or finer, paler spots (calf).
  function coatTexture(v) {
    var cv = document.createElement('canvas'), W = 512;
    cv.width = W; cv.height = W;
    var ctx = cv.getContext('2d'), rnd = rng(v.seed);
    ctx.fillStyle = v.base; ctx.fillRect(0, 0, W, W);
    for (var n = 0; n < 1400; n++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,240,210,0.08)' : 'rgba(60,35,15,0.08)';
      ctx.fillRect(rnd() * W, rnd() * W, 2, 2);
    }
    for (var s = 0; s < v.spotN; s++) {
      var x = rnd() * W, y = rnd() * W;
      var r = v.spotR[0] + rnd() * (v.spotR[1] - v.spotR[0]);
      var pts = [], k = 9;
      for (var i = 0; i < k; i++) {
        var a = i / k * 2 * PI, rr = r * (0.7 + 0.55 * rnd());
        pts.push([Math.cos(a) * rr, Math.sin(a) * rr * (0.75 + 0.4 * rnd())]);
      }
      for (var dx = -W; dx <= W; dx += W) for (var dy = -W; dy <= W; dy += W) {
        ctx.beginPath();
        var m0 = [(pts[k - 1][0] + pts[0][0]) / 2, (pts[k - 1][1] + pts[0][1]) / 2];
        ctx.moveTo(x + dx + m0[0], y + dy + m0[1]);
        for (i = 0; i < k; i++) {
          var p = pts[i], q = pts[(i + 1) % k];
          ctx.quadraticCurveTo(x + dx + p[0], y + dy + p[1], x + dx + (p[0] + q[0]) / 2, y + dy + (p[1] + q[1]) / 2);
        }
        ctx.closePath();
        ctx.fillStyle = v.spot; ctx.globalAlpha = v.adult ? 0.9 : 0.75; ctx.fill();
        if (v.adult) { ctx.globalAlpha = 0.85; ctx.strokeStyle = v.line; ctx.lineWidth = 5; ctx.stroke(); }
        ctx.globalAlpha = 1;
      }
    }
    var tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function ell(rx, ry, rz, mat, p, parent) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
    m.scale.set(rx, ry, rz);
    if (p) m.position.set(p[0], p[1], p[2]);
    parent.add(m);
    return m;
  }

  // Cylinder whose bottom (-Y) has radius r0 and top (+Y) has radius r1; oriented later.
  function bone(r0, r1, mat, parent) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 12, 1), mat);
    parent.add(m);
    return m;
  }

  // Segment along +X starting at the group origin.
  function tube(len, r0, r1, mat, parent) {
    var g = new THREE.CylinderGeometry(r1, r0, len, 10, 1);
    g.rotateZ(-PI / 2); g.translate(len / 2, 0, 0);
    var m = new THREE.Mesh(g, mat);
    parent.add(m);
    return m;
  }

  var _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function orient(m, p0, p1) {
    _a.copy(p1).sub(p0);
    var len = _a.length();
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, _a.normalize());
    m.scale.set(1, Math.max(len, 1e-4), 1);
  }

  function buildHead(g, Lh, v, coat, dark) {
    var R = v.headR;
    ell(Lh * 0.3, R * 0.95, R * 0.9, coat, [Lh * 0.25, R * 0.25, 0], g);
    ell(Lh * 0.42, R * 0.62, R * 0.58, coat, [Lh * 0.58, -R * 0.2, 0], g);
    for (var s = -1; s <= 1; s += 2) {
      ell(v.eyeR, v.eyeR, v.eyeR, dark, [Lh * 0.36, R * 0.42, s * R * 0.86], g);
      ell(Lh * 0.14, R * 0.22, R * 0.45, coat, [Lh * 0.05, R * 0.5, s * R * 0.95], g);
      var p0 = [Lh * 0.12, R * 0.9, s * R * 0.3], p1 = [Lh * 0.1, R * 1.9, s * R * 0.3];
      var o = bone(R * 0.12, R * 0.09, dark, g);
      orient(o, new THREE.Vector3().fromArray(p0), new THREE.Vector3().fromArray(p1));
      ell(R * 0.13, R * 0.13, R * 0.13, dark, p1, g);
    }
  }

  function buildAnimal(scene, v, sp) {
    var root = new THREE.Group();
    scene.add(root);
    var tex = coatTexture(v);
    var coat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x2e2419, roughness: 0.7 });
    var rig = { root: root, vis: v, sp: sp, neck: [], legs: [], tail: [], hipsLocal: [] };

    ell(v.torso[0], v.torso[1], v.torso[2], coat, [0, 0, 0], root);
    ell(v.chest[0], v.chest[1], v.chest[2], coat, v.chestAt, root);

    var N = sp.N, Ls = sp.Ls, g = new THREE.Group();
    g.position.set(sp.base[0], sp.base[1], 0);
    root.add(g);
    rig.neck.push(g);
    for (var j = 0; j < N; j++) {
      var r0 = v.neckR[0] + (v.neckR[1] - v.neckR[0]) * j / N;
      var r1 = v.neckR[0] + (v.neckR[1] - v.neckR[0]) * (j + 1) / N;
      tube(Ls, r0 * 1.05, r1 * 1.05, coat, g);
      var nx = new THREE.Group();
      nx.position.set(Ls, 0, 0);
      g.add(nx);
      rig.neck.push(nx);
      g = nx;
    }
    buildHead(g, sp.Lh, v, coat, dark);

    var seg = v.tailL / 3, t = new THREE.Group();
    t.position.set(v.rumpX, 0.12, 0);
    root.add(t);
    rig.tail.push(t);
    tube(seg, 0.035, 0.025, dark, t);
    for (j = 1; j < 3; j++) {
      var tn = new THREE.Group();
      tn.position.set(seg, 0, 0);
      t.add(tn);
      rig.tail.push(tn);
      tube(seg, 0.03, 0.022, dark, tn);
      t = tn;
    }
    ell(0.06, 0.13, 0.06, dark, [seg, 0, 0], t);

    rig.hipsLocal = sp.hips.map(function (h) { return new THREE.Vector3(h[0], h[1], h[2]); });
    var ur = v.legUp, lr = v.legLo;
    for (var i = 0; i < 4; i++) {
      var hp = sp.hips[i];
      var leg = {
        hip: rig.hipsLocal[i], pole: new THREE.Vector3(i < 2 ? 1 : -1, 0, 0),
        upper: bone(ur[0], ur[1], coat, root), lower: bone(lr[0], lr[1], coat, root),
        knee: ell(v.knee, v.knee, v.knee, coat, null, root),
        ankle: ell(lr[1] * 1.1, lr[1] * 1.1, lr[1] * 1.1, dark, null, root),
        hoof: new THREE.Mesh(new THREE.CylinderGeometry(v.hoofR * 0.9, v.hoofR, v.hoofH, 12), dark)
      };
      root.add(leg.hoof);
      ell(ur[0] * 1.1, ur[0] * 1.1, ur[0] * 1.1, coat, hp, root);
      rig.legs.push(leg);
    }
    root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return rig;
  }

  var _root = new THREE.Vector3(), _k = new THREE.Vector3(), _ank = new THREE.Vector3();
  var _t = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();

  // Two-bone IK in root-local space. Foot is the ankle target; pole sets the bend side.
  function solveLeg(leg, target, a, b) {
    _d.copy(target).sub(leg.hip);
    var dist = _d.length();
    dist = Math.min(Math.max(dist, Math.abs(a - b) + 0.01), (a + b) * 0.999);
    _d.normalize();
    var along = (a * a - b * b + dist * dist) / (2 * dist);
    var h = Math.sqrt(Math.max(0, a * a - along * along));
    _p.copy(leg.pole).addScaledVector(_d, -leg.pole.dot(_d)).normalize();
    _k.copy(leg.hip).addScaledVector(_d, along).addScaledVector(_p, h);
    _ank.copy(leg.hip).addScaledVector(_d, dist);
  }

  // buf: interpolated baked frame (see sim.js STRIDE layout). tau: seconds in cycle for the tail.
  function applyPose(rig, buf, tau) {
    var root = rig.root, v = rig.vis, sp = rig.sp;
    var c = buf[3], s = buf[4], n = Math.hypot(c, s) || 1;
    c /= n; s /= n;
    root.position.set(buf[0], buf[1], buf[2]);
    root.rotation.set(buf[6], Math.atan2(-s, c), buf[5], 'YZX');
    root.updateMatrixWorld(true);

    var N = sp.N;
    for (var j = 0; j <= N; j++) {
      var prev = j > 0 ? buf[19 + j - 1] : 0;
      rig.neck[j].rotation.z = buf[19 + j] - prev;
    }

    var a = sp.upper, b = sp.lower;
    for (var i = 0; i < 4; i++) {
      var leg = rig.legs[i];
      _t.set(buf[7 + 3 * i], buf[8 + 3 * i] + v.hoofH, buf[9 + 3 * i]);
      root.worldToLocal(_t);
      solveLeg(leg, _t, a, b);
      orient(leg.upper, leg.hip, _k);
      orient(leg.lower, _k, _ank);
      leg.knee.position.copy(_k);
      leg.ankle.position.copy(_ank);
      leg.hoof.position.set(_ank.x, _ank.y - v.hoofH / 2, _ank.z);
    }

    var sway = 0.12 * Math.sin(2 * PI * 3 * tau / 20);
    rig.tail[0].rotation.z = -2.9 + sway;
    rig.tail[1].rotation.z = 0.2;
    rig.tail[2].rotation.z = 0.25;
  }

  global.GiraffeRig = {
    ADULT: ADULT, CALF: CALF, buildAnimal: buildAnimal, applyPose: applyPose
  };
})(typeof window !== 'undefined' ? window : this);
