/* gait.js – locomotion: a circular path, a four-beat lateral walk with planted
   feet (no skating), two-bone IK per leg, and the secondary motion that makes
   the animal look alive. */
(function (global) {
  'use strict';
  var GIR = global.GIR = global.GIR || {};
  var U = GIR.util;
  var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };

  /* ---------------- path: a big circle so the animal stays in frame -------- */
  GIR.makePath = function (radius, a0) {
    var R = radius || 16, A0 = a0 || 0;
    return {
      radius: R,
      posAt: function (s) {
        var a = A0 + s / R;
        return V3(R * Math.cos(a), 0, R * Math.sin(a));
      },
      yawAt: function (s) {
        var a = A0 + s / R;
        return -a - Math.PI / 2;
      },
      tangentAt: function (s) {
        var a = A0 + s / R;
        return V3(-Math.sin(a), 0, Math.cos(a));
      }
    };
  };

  var DOWN = V3(0, -1, 0);
  var _q = new THREE.Quaternion();
  var _q2 = new THREE.Quaternion();
  var _v = new THREE.Vector3();
  var _v2 = new THREE.Vector3();
  var _v3 = new THREE.Vector3();

  function alignTo(from, dir, out) {
    // quaternion rotating the vector `from` onto `dir`
    out = out || new THREE.Quaternion();
    var f = _v.copy(from).normalize();
    var d = _v2.copy(dir).normalize();
    var dot = f.dot(d);
    if (dot > 0.99999) return out.identity();
    if (dot < -0.99999) {
      // 180°: pick any perpendicular axis
      var ax = _v3.set(1, 0, 0);
      if (Math.abs(f.x) > 0.9) ax.set(0, 1, 0);
      ax.cross(f).normalize();
      return out.setFromAxisAngle(ax, Math.PI);
    }
    var axis = new THREE.Vector3().crossVectors(f, d);
    return out.setFromAxisAngle(axis.normalize(), Math.acos(U.clamp(dot, -1, 1)));
  }

  /* ------------------------------------------------------------------ */
  GIR.Gait = function (model, path, opts) {
    opts = opts || {};
    this.m = model;
    this.path = path;
    this.stride = opts.stride || 1.5;        // metres per full cycle
    this.duty = opts.duty === undefined ? 0.63 : opts.duty;
    this.lift = opts.lift === undefined ? 0.30 : opts.lift;
    this.time = 0;
    this.phase = 0;
    this.footWorld = [];
    for (var i = 0; i < model.legs.length; i++) this.footWorld.push(new THREE.Vector3());
    this._tmp = new THREE.Vector3();
  };

  GIR.Gait.prototype.dutyFor = function (speed) {
    return U.clamp(this.duty - (speed - 1.3) * 0.10, 0.45, 0.72);
  };

  /* world position where leg `leg` should touch down for cycle k */
  GIR.Gait.prototype._touch = function (leg, s) {
    var off = leg.rest;
    var p = this.path.posAt(s);
    var yaw = this.path.yawAt(s);
    var c = Math.cos(yaw), sn = Math.sin(yaw);
    // rotate the rest offset by the body yaw
    return V3(
      p.x + off.x * c + off.z * sn,
      0,
      p.z - off.x * sn + off.z * c
    );
  };

  GIR.Gait.prototype.update = function (dt, s, speed) {
    this.time += dt;
    var t = this.time;
    var m = this.m;
    var S = this.stride;
    var duty = this.dutyFor(speed);
    var pBody = s / S;                       // unbounded, sin() keeps it smooth
    var ph = pBody - Math.floor(pBody);      // 0..1 within the current stride

    /* ---- root placement on the path ---- */
    var pos = this.path.posAt(s);
    m.root.position.copy(pos);
    m.root.rotation.y = this.path.yawAt(s);

    /* ---- body bob / sway ---- */
    var bob = 0.030 * Math.sin(4 * Math.PI * pBody + 0.6) +
              0.013 * Math.sin(2 * Math.PI * pBody);
    m.body.position.y = bob;
    m.body.rotation.z = 0.020 * Math.sin(4 * Math.PI * pBody + 1.7);   // pitch
    m.body.rotation.x = 0.024 * Math.sin(2 * Math.PI * pBody + 0.5);   // roll
    m.body.rotation.y = 0.016 * Math.sin(2 * Math.PI * pBody);         // yaw sway

    m.root.updateMatrixWorld(true);

    /* ---- feet ---- */
    var i, leg;
    for (i = 0; i < m.legs.length; i++) {
      leg = m.legs[i];
      var k = Math.floor(s / S + leg.phase);
      var sTd = (k - leg.phase) * S;
      var p = (s - sTd) / S;
      if (p < 0) p = 0; else if (p > 1) p = 1;

      var w0 = this._touch(leg, sTd);
      var w1 = this._touch(leg, sTd + S);
      var fw = this.footWorld[i];

      if (p < duty) {
        fw.copy(w0);                          // planted: absolutely fixed in world
      } else {
        var u = (p - duty) / (1 - duty);
        var e = u * u * (3 - 2 * u);
        fw.copy(w0).lerp(w1, e);
        fw.y += this.lift * Math.pow(Math.sin(Math.PI * u), 0.85);
      }

      /* IK in body space */
      var hip = leg.hip;
      var H = hip.position;
      var T = this._tmp.copy(fw);
      m.body.worldToLocal(T);

      var d = _v.copy(T).sub(H);
      var dist = d.length();
      var maxR = leg.L1 + leg.L2 - 0.03;
      var minR = Math.abs(leg.L1 - leg.L2) + 0.12;
      if (dist > maxR) dist = maxR;
      if (dist < minR) dist = minR;
      if (d.lengthSq() < 1e-8) d.set(0, -1, 0);
      var dir = d.clone().normalize();
      var dd = dir.clone().multiplyScalar(dist);

      // pole: knee/hock bends backwards, slightly outward
      var pole = leg.pole.clone().normalize();
      var axis = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
      if (axis.lengthSq() < 1e-8) axis.set(-1, 0, 0);
      axis.normalize();

      var a = (leg.L1 * leg.L1 - leg.L2 * leg.L2 + dist * dist) / (2 * dist);
      var h = Math.sqrt(Math.max(0, leg.L1 * leg.L1 - a * a));
      var kneePos = H.clone().add(dd.clone().multiplyScalar(a)).add(axis.multiplyScalar(h));

      var d1 = kneePos.clone().sub(H);
      var d2 = T.clone().sub(kneePos);
      if (d1.lengthSq() < 1e-8) d1.set(0, -1, 0);
      if (d2.lengthSq() < 1e-8) d2.set(0, -1, 0);
      d1.normalize(); d2.normalize();

      alignTo(DOWN, d1, _q);
      hip.quaternion.copy(_q);
      _q2.copy(_q).invert();
      alignTo(DOWN, d2, _q);
      leg.knee.quaternion.copy(_q2.multiply(_q));   // q1^-1 * q2world

      // hoof roll: toe-up on push-off, toe-down before landing
      var pitch = 0;
      if (p >= duty) {
        var uu = (p - duty) / (1 - duty);
        pitch = 0.26 * Math.sin(2 * Math.PI * uu);
      }
      leg.foot.rotation.z = U.damp(leg.foot.rotation.z, pitch, 22, dt);
    }

    /* ---- neck ---- */
    var nb = m.neckBase;
    nb.rotation.z = -0.52 + 0.035 * Math.sin(2 * Math.PI * pBody + 0.9) +
      0.03 * Math.sin(0.37 * t + 0.4);
    nb.rotation.y = 0.055 * Math.sin(0.31 * t) + 0.028 * Math.sin(0.17 * t + 1.2);
    nb.rotation.x = 0.030 * Math.sin(0.23 * t + 0.4);

    for (i = 0; i < m.neckSegs.length; i++) {
      var seg = m.neckSegs[i];
      seg.rotation.z = seg.userData.restZ +
        0.020 * Math.sin(2 * Math.PI * pBody - i * 0.7) +
        0.012 * Math.sin(0.45 * t - i * 0.55);
      seg.rotation.y = 0.014 * Math.sin(0.36 * t - i * 0.5);
      seg.rotation.x = 0.010 * Math.sin(0.29 * t + i * 0.4);
    }

    /* ---- head: counter-bob so the gaze stays level ---- */
    var hd = m.head;
    hd.rotation.z = 0.20
      - 0.030 * Math.sin(4 * Math.PI * pBody + 0.6)
      + 0.045 * Math.sin(0.27 * t + 0.8)
      + 0.020 * Math.sin(0.61 * t);
    hd.rotation.y = 0.11 * Math.sin(0.19 * t + 0.5) + 0.05 * Math.sin(0.43 * t + 2.1);
    hd.rotation.x = 0.035 * Math.sin(0.31 * t + 1.1);

    /* ---- ears: idle sway plus the odd flick ---- */
    for (i = 0; i < m.ears.length; i++) {
      var sgn = i === 0 ? 1 : -1;
      var flick = Math.pow(Math.max(0, Math.sin(t * 0.83 + i * 2.4)), 14) * 0.5;
      m.ears[i].rotation.x = 0.55 * sgn + 0.06 * Math.sin(1.3 * t + i) - flick * 0.5;
      m.ears[i].rotation.y = -0.55 * sgn + 0.05 * Math.sin(1.1 * t + i * 1.7);
      m.ears[i].rotation.z = 0.25 + 0.05 * Math.sin(0.9 * t + i * 0.8);
    }

    /* ---- blink ---- */
    var cycle = 3.6, bt = (t % cycle);
    var blink = 1;
    if (bt < 0.14) blink = 1 + 1.5 * Math.sin(Math.PI * (bt / 0.14));
    for (i = 0; i < m.eyes.length; i++) {
      var e = m.eyes[i];
      e.lid.scale.y = 0.040 * blink;
      e.lid.position.y = 0.052 - (blink - 1) * 0.012;
    }

    /* ---- tail ---- */
    m.tailBase.rotation.z = 2.35 + 0.06 * Math.sin(1.1 * t);
    m.tailBase.rotation.y = 0.10 * Math.sin(1.4 * t + 0.6) + 0.05 * Math.sin(2 * Math.PI * pBody);
    for (i = 0; i < m.tailSegs.length; i++) {
      var ts = m.tailSegs[i];
      ts.rotation.y = 0.13 * Math.sin(1.6 * t - i * 0.65) + 0.05 * Math.sin(2 * Math.PI * pBody - i * 0.4);
      ts.rotation.z = ts.userData.restZ + 0.05 * Math.sin(1.15 * t - i * 0.5);
    }

    this.phase = ph;
    return { phase: ph, bob: bob };
  };

})(typeof window !== 'undefined' ? window : globalThis);
