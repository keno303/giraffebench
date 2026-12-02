// skeleton.js — bone hierarchy, rest pose, analytic leg IK, walk cycle and idle behaviour.
window.G = window.G || {};
(function (G) {
  'use strict';
  var V3 = THREE.Vector3, Q = THREE.Quaternion, DOWN = new V3(0, -1, 0), UP = new V3(0, 1, 0);
  var rad = Math.PI / 180;

  function Rig() {
    var bones = this.bones = {};
    var self = this;
    function mk(name, parent, pos, quat) {
      var b = new THREE.Bone(); b.name = name;
      b.position.set(pos[0], pos[1], pos[2]);
      if (quat) b.quaternion.copy(quat);
      if (parent) parent.add(b); else self.rootBone = b;
      bones[name] = b; return b;
    }
    var root = mk('root', null, [0, 2.35, 0]);
    var chest = mk('chest', root, [0.9, 0.1, 0]);
    // neck: 4 bones, local +Y along the neck axis
    var neckDir = new V3(Math.cos(56 * rad), Math.sin(56 * rad), 0);
    var qNeck = new Q().setFromUnitVectors(UP, neckDir);
    var neckLen = 2.1, seg = neckLen / 4, parent = chest, prev = null;
    for (var i = 1; i <= 4; i++) {
      var pos = (i === 1) ? [0.02, 0.41, 0] : [0, seg, 0];
      prev = mk('neck' + i, parent, pos, i === 1 ? qNeck.clone() : null);
      parent = prev;
    }
    var headDir = new V3(Math.cos(-34 * rad), Math.sin(-34 * rad), 0);
    var qHead = new Q().setFromUnitVectors(neckDir, headDir);
    var head = mk('head', bones.neck4, [0, seg, 0], qHead.clone());
    mk('earL', head, [0.03, 0.06, 0.17]); mk('earR', head, [0.03, 0.06, -0.17]);
    var tail = [mk('tail1', root, [-1.02, 0.41, 0])];
    tail.push(mk('tail2', tail[0], [0, -0.3, 0])); tail.push(mk('tail3', tail[1], [0, -0.3, 0]));
    this.tail = tail;

    this.legs = [];
    [['frontL', chest, [-0.12, -0.05, 0.30], [1.14, 0.92, 0.35], 0.0],
     ['hindL', root, [-0.78, 0, 0.28], [1.05, 0.98, 0.35], 0.15],
     ['frontR', chest, [-0.12, -0.05, -0.30], [1.14, 0.92, 0.35], 0.5],
     ['hindR', root, [-0.78, 0, -0.28], [1.05, 0.98, 0.35], 0.65]].forEach(function (d) {
      var up = mk(d[0] + 'Up', d[1], d[2]), lo = mk(d[0] + 'Lo', up, [0, -d[3][0], 0]), ft = mk(d[0] + 'Ft', lo, [0, -d[3][1], 0]);
      self.legs.push({ up: up, lo: lo, ft: ft, parent: d[1], L: d[3], off: d[4], hipRest: new V3() });
    });
    this.root = root; this.chest = chest; this.head = head;
    // rest world (group-frame) positions
    this.rest = {};
    root.updateMatrixWorld(true);
    Object.keys(bones).forEach(function (n) { self.rest[n] = bones[n].getWorldPosition(new V3()); });
    this.restQ = {}; Object.keys(bones).forEach(function (n) { self.restQ[n] = bones[n].quaternion.clone(); });
    this.legs.forEach(function (leg) { leg.hipRest.copy(self.rest[leg.up.name]); });

    // animation state
    this.phase = 0; this.lookYaw = 0; this.lookTarget = 0; this.nextLook = 3; this.browse = 0; this.browseTarget = 0;
    this.earFlick = [0, 0]; this.nextEar = [2, 4]; this.tailT = 0;
    this._m = new THREE.Matrix4(); this._v = new V3(); this._v2 = new V3(); this._v3 = new V3(); this._q = new Q(); this._q2 = new Q();
  }
  Rig.prototype.restDir = function (name) { return this.restQ[name]; };

  // solve one leg so the ankle reaches targetW (world); footDirG: foot direction in group frame
  Rig.prototype.solveLeg = function (leg, targetW, footDirG) {
    var inv = this._m.copy(leg.parent.matrixWorld).invert();
    var tp = this._v.copy(targetW).applyMatrix4(inv);
    var hip = leg.up.position;
    var d = this._v2.subVectors(tp, hip);
    var L1 = leg.L[0], L2 = leg.L[1];
    var dist = G.clamp(d.length(), Math.abs(L1 - L2) + 0.08, L1 + L2 - 0.015);
    d.setLength(dist);
    var dir = this._v3.copy(d).normalize();
    // knee bend direction: forward (+X of parent) component perpendicular to dir
    var fwd = new V3(1, 0, 0);
    var perp = fwd.addScaledVector(dir, -fwd.dot(dir));
    if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
    perp.normalize();
    var cosA = G.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
    var a = Math.acos(cosA), sa = Math.sin(a), ca = Math.cos(a);
    var u1 = dir.clone().multiplyScalar(ca).addScaledVector(perp, sa); // hip->knee direction
    var knee = u1.clone().multiplyScalar(L1);
    var u2 = tp.sub(hip).sub(knee).normalize(); // knee->ankle direction
    var q1 = new Q().setFromUnitVectors(DOWN, u1);
    var q2 = q1.clone().invert().multiply(new Q().setFromUnitVectors(DOWN, u2));
    var footDirP = this._v.copy(footDirG).transformDirection(this.group.matrixWorld).transformDirection(inv);
    var q3 = q1.clone().multiply(q2).invert().multiply(new Q().setFromUnitVectors(DOWN, footDirP));
    leg.up.quaternion.copy(q1); leg.lo.quaternion.copy(q2); leg.ft.quaternion.copy(q3);
  };

  // t: sim time, dt: step, p: {speed, stand(0..1)}
  Rig.prototype.update = function (t, dt, p) {
    var r = this.root, c = this.chest, h = this.head, self = this;
    var v = p.speed, walking = v > 0.05;
    var T = walking ? 1.4 / Math.sqrt(v) : 1.4;
    if (walking) this.phase += dt / T;
    var ph = this.phase, w = p.stand; // 0 = walking, 1 = standing
    var stride = v * T, df = 0.64;
    var bob = (1 - w) * (0.03 * Math.sin(4 * Math.PI * ph));
    var sway = (1 - w) * (0.05 * Math.sin(2 * Math.PI * ph + 0.6));
    r.position.set(0.0, 2.35 + bob, sway);
    r.rotation.set((1 - w) * 2.5 * rad * Math.sin(2 * Math.PI * ph + 0.6), (1 - w) * 1.2 * rad * Math.sin(2 * Math.PI * ph), (1 - w) * 0.8 * rad * Math.sin(4 * Math.PI * ph));
    // breathing on the chest (tiny scale)
    var br = 1 + 0.006 * Math.sin(2 * Math.PI * t / 4.5);
    c.scale.set(1, br, br);
    // neck: look-around + browse + stabilise roll
    this.nextLook -= dt;
    if (this.nextLook < 0) { this.lookTarget = (Math.random() - 0.5) * 2 * (w > 0.5 ? 32 : 16) * rad; this.nextLook = 4 + Math.random() * 5;
      this.browseTarget = (Math.random() < 0.25 && w > 0.5) ? 22 * rad : 0; }
    this.lookYaw += (this.lookTarget - this.lookYaw) * G.damp(1.5, dt);
    this.browse += (this.browseTarget - this.browse) * G.damp(1.2, dt);
    var pitchWalk = (1 - w) * 2 * rad * Math.sin(2 * Math.PI * ph + 1.0);
    var yawPer = this.lookYaw / 4, pitchPer = -this.browse / 4 - pitchWalk / 4;
    var eu = this._eu || (this._eu = new THREE.Euler());
    for (var i = 1; i <= 4; i++) {
      var b = this.bones['neck' + i];
      var k = i / 4;
      b.quaternion.copy(this.restQ['neck' + i]);
      b.quaternion.multiply(this._q.setFromEuler(eu.set(-(r.rotation.x) * 0.35 * k, yawPer * (0.5 + k), pitchPer * (0.4 + k), 'YXZ')));
    }
    h.quaternion.copy(this.restQ.head);
    h.quaternion.multiply(this._q.setFromEuler(eu.set(0, yawPer * 0.6, -this.browse * 0.35 - pitchWalk * 0.3, 'YXZ')));
    // ears flick
    for (var e = 0; e < 2; e++) {
      this.nextEar[e] -= dt;
      if (this.nextEar[e] < 0) { this.earFlick[e] = 1; this.nextEar[e] = 2.5 + Math.random() * 6; }
      var f = this.earFlick[e]; if (f > 0) { f = Math.max(0, f - dt * 5); this.earFlick[e] = f; }
      var ear = this.bones[e === 0 ? 'earL' : 'earR'];
      ear.rotation.set(Math.sin(f * Math.PI) * 0.5, 0, Math.sin(f * Math.PI * 2) * 0.25);
    }
    // tail swish
    var tt = t;
    var sw = [0.14 * Math.sin(2 * Math.PI * tt / 3.4) + 0.05 * Math.sin(2 * Math.PI * tt / 1.1), 0.16 * Math.sin(2 * Math.PI * tt / 3.4 - 0.8), 0.2 * Math.sin(2 * Math.PI * tt / 3.4 - 1.6)];
    this.tail.forEach(function (b, i) { b.rotation.set(0.05, 0, sw[i] + 0.06); });
    this.group.updateMatrixWorld(true);
    // legs
    var footDir = this._fd || (this._fd = new V3()), tgt = this._tg || (this._tg = new V3());
    this.legs.forEach(function (leg) {
      var tau = (ph + leg.off) % 1, x = 0, y = 0, ang = 0;
      if (walking && (1 - w) > 0.5 && leg.lastTau > 0.85 && tau < 0.15 && self.onFootfall) self.onFootfall(leg, self._tg);
      leg.lastTau = tau;
      var half = 0.5 * stride * df;
      if (walking && tau < df) { x = half - (tau / df) * stride * df; }
      else if (walking) {
        var s = (tau - df) / (1 - df);
        x = -half + (1 - df) * T * v * (-s + 1.43 * (1 - Math.cos(Math.PI * s)));
        x = G.clamp(x, -half, half);
        y = 0.22 * Math.pow(Math.sin(Math.PI * s), 0.9);
        ang = G.lerp(0.7, -0.12, s);
      }
      var rest = leg.hipRest;
      var target = tgt.set(rest.x + x * (1 - w), 0.35 + y * (1 - w), rest.z);
      self.group.localToWorld(target);
      footDir.set(Math.sin(ang * (1 - w)), -Math.cos(ang * (1 - w)), 0);
      self.solveLeg(leg, target, footDir);
    });
  };
  Rig.prototype.setGroup = function (g) { this.group = g; };
  G.Rig = Rig;
})(window.G);
