/* animation.js — gait cycle, FABRIK leg IK, and all secondary motion.
   The animal walks a large circle so the ground never runs out and the camera
   always has something to look at.

   Body height and pitch are not keyframed: they are derived from how far each
   leg can actually reach for its planted foot, which is what produces the
   characteristic rocking bounce of a pacing giraffe.                           */
(function (G) {
  'use strict';

  var V3 = THREE.Vector3;
  var Q = THREE.Quaternion;
  var E = THREE.Euler;
  var AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);

  var GAITS = {
    /* giraffes pace: the two legs of one side swing together, then the other */
    pace: { D: 0.63, lift: 0.21, ph: { LH: 0.00, LF: 0.05, RH: 0.50, RF: 0.55 } },
    walk: { D: 0.67, lift: 0.19, ph: { LH: 0.00, LF: 0.25, RH: 0.50, RF: 0.75 } },
    trot: { D: 0.46, lift: 0.30, ph: { LH: 0.00, LF: 0.50, RH: 0.50, RF: 0.00 } }
  };

  var WHEELBASE = 1.83;          /* front root x - hind root x */
  var REACH_MARGIN = 0.022;      /* absorbs roll / pitch coupling */

  var _v = new V3(), _q = new Q(), _q2 = new Q();
  var _m = new THREE.Matrix4();
  var _e = new E();
  var _a = new V3(), _b = new V3(), _d = new V3();

  function Animator(rig) {
    this.rig = rig;
    this.t = 0;
    this.theta = Math.PI * 0.30;
    this.speed = 1.10;
    this.gaitName = 'pace';
    this.radius = 35;
    this.paused = false;

    this.pathPos = new V3();
    this.qYaw = new Q();
    this.footWorld = {};
    rig.legs.forEach(function (l) { this.footWorld[l.def.id] = new V3(); }, this);

    this.blink = 0; this.blinkTimer = 2.5;
    this.earTimer = [3, 5];
    this.earTwitch = [0, 0];
    this.bodyRoll = 0;
    this.T = 1.5; this.w = Math.PI * 2 / 1.5;
  }

  Animator.prototype.setGait = function (name) { if (GAITS[name]) this.gaitName = name; };

  /* stride length per full cycle, and the cycle time it implies */
  Animator.prototype.strideLen = function () {
    return G.clamp(this.speed * 1.5, 0.55, 1.95);
  };
  Animator.prototype.cycleTime = function () {
    return this.strideLen() / Math.max(0.15, this.speed);
  };

  /* --------------------------------------------------------------- path --- */
  Animator.prototype.updatePath = function (dt) {
    var R = this.radius;
    this.theta += (this.speed / R) * dt;
    var th = this.theta;
    this.pathPos.set(R * Math.cos(th), 0, R * Math.sin(th));
    this.yaw = Math.atan2(-Math.cos(th), -Math.sin(th));
    this.qYaw.setFromEuler(_e.set(0, this.yaw, 0));
  };

  /* ---------------------------------------------------------- footfalls --- */
  /* stores the fore/aft offset r and the lift height fy on the leg           */
  Animator.prototype.stride = function (leg) {
    var g = GAITS[this.gaitName];
    var T = this.T, D = g.D;
    var a = D * this.S * 0.5;
    var p = ((this.t / T + g.ph[leg.def.id]) % 1 + 1) % 1;
    if (p < D) {
      leg.r = a - 2 * a * (p / D);
      leg.fy = 0;
    } else {
      var u = (p - D) / (1 - D);
      leg.r = -a + 2 * a * G.easeInOut(u);
      leg.fy = g.lift * Math.pow(Math.sin(Math.PI * u), 0.85)
             + 0.03 * Math.sin(Math.PI * u) * G.clamp(this.speed, 0, 2);
    }
    /* how high the body may sit while this foot is where it is */
    var vert = Math.sqrt(Math.max(1e-4, leg.total * leg.total - leg.r * leg.r))
             - (leg.def.rest[0][1] - leg.fy);
    leg.vert = vert;
    return vert;
  };

  Animator.prototype.footTarget = function (leg, out) {
    out.set(leg.def.rest[0][0] + leg.r, leg.fy, leg.def.z);
    out.applyQuaternion(this.qYaw).add(this.pathPos);
    return out;
  };

  /* ---------------------------------------------------------- body pose --- */
  Animator.prototype.updateBody = function () {
    var ph = this.t * this.w;
    var run = G.clamp((this.speed - 1.0) / 1.1, 0, 1);

    /* desired (cosmetic) motion — the reach clamp below may override it */
    var bob = (0.026 + 0.016 * run) * Math.sin(ph * 2 + 0.6);
    var roll = (0.050 + 0.020 * run) * Math.sin(ph);
    var yawSway = 0.016 * Math.sin(ph + 0.9);

    /* physical limits from the legs */
    var vF = Infinity, vH = Infinity, i, leg;
    for (i = 0; i < this.rig.legs.length; i++) {
      leg = this.rig.legs[i];
      if (leg.def.front) { if (leg.vert < vF) vF = leg.vert; }
      else if (leg.vert < vH) vH = leg.vert;
    }
    var pitch = Math.atan((vH - vF) / -WHEELBASE);
    var limF = vF - 0.78 * pitch;
    var limH = vH + 1.05 * pitch;
    bob = Math.min(bob, limF, limH) - REACH_MARGIN;

    var rollAmp = Math.abs(roll);
    bob -= rollAmp * 0.26;   /* rolling lifts one side, so give a little room */

    var root = this.rig.root;
    root.position.copy(this.pathPos);
    root.position.y = bob;
    _q.copy(this.qYaw);
    _q2.setFromEuler(_e.set(pitch, yawSway, roll, 'XYZ'));
    root.quaternion.copy(_q).multiply(_q2);
    root.updateMatrixWorld(true);

    this.bodyRoll = roll;
    this.bodyBob = bob;
    this.bodyPitch = pitch;
  };

  /* ----------------------------------------------------------------- IK --- */
  Animator.prototype.solveLeg = function (leg) {
    var rest = leg.def.rest, lens = leg.lens;
    var px = leg.px, py = leg.py, i;
    if (!leg.seeded) {
      for (i = 0; i < 4; i++) { px[i] = rest[i][0]; py[i] = rest[i][1]; }
      leg.seeded = true;
    }
    var foot = this.footLocal;
    var front = leg.def.front;

    G.fabrik(px, py, lens, foot.x, foot.y, 8);

    /* keep the primary joint bending the way anatomy says it should:
       elbow posterior on the forelimb, stifle anterior on the hindlimb      */
    var ok = front ? (px[1] < px[0] + 0.03) : (px[1] > px[0] - 0.03);
    if (!ok) {
      for (i = 0; i < 4; i++) { px[i] = rest[i][0]; py[i] = rest[i][1]; }
      G.fabrik(px, py, lens, foot.x, foot.y, 12);
    }
  };

  function align(mesh, a, b, restLen) {
    mesh.position.copy(a);
    _d.subVectors(b, a);
    var len = _d.length() || 1e-6;
    _d.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(AY, _d);
    mesh.scale.set(1, len / restLen, 1);
  }

  Animator.prototype.placeLeg = function (leg) {
    var m = leg.meshes, z = leg.def.z;
    var px = leg.px, py = leg.py;

    align(m.upper.mesh, _a.set(px[0], py[0], z), _b.set(px[1], py[1], z), leg.L[0]);
    m.joints.elbow.position.set(px[1], py[1], z);

    align(m.mid.mesh, _a.set(px[1], py[1], z), _b.set(px[2], py[2], z), leg.L[1]);
    m.joints.mid.position.set(px[2], py[2], z);

    var p2 = _a.set(px[2], py[2], z);
    var p3 = _b.set(px[3], py[3], z);
    var fet = _v.lerpVectors(p2, p3, G.FETLOCK_T);
    align(m.cannon.mesh, p2, fet, leg.Lc);
    m.joints.fetlock.position.copy(fet);
    align(m.hoof, fet, p3, leg.Lh);
  };

  /* --------------------------------------------------------------- neck --- */
  Animator.prototype.updateNeck = function () {
    var rig = this.rig, pts = rig.neckPts, rest = rig.neckRest;
    var base = rest[0];
    var ph = this.t * this.w;
    var lean = G.clamp((this.speed - 0.9) * 0.10, -0.05, 0.12);
    var i;

    for (i = 0; i < 4; i++) {
      var k = i / 3;
      var aP = (0.030 * Math.sin(ph - i * 0.62) + 0.022 * Math.sin(ph * 0.41 + 1.1)
                + lean) * k;
      var aR = (-0.85 * this.bodyRoll + 0.020 * Math.sin(ph * 0.53 + 2.1)) * k;
      var p = rest[i];
      var dx = p.x - base.x, dy = p.y - base.y, dz = p.z - base.z;
      var c = Math.cos(aP), s = Math.sin(aP);
      var x1 = dx * c - dy * s, y1 = dx * s + dy * c, z1 = dz;
      var c2 = Math.cos(aR), s2 = Math.sin(aR);
      pts[i].set(base.x + x1, base.y + (y1 * c2 - z1 * s2), base.z + (y1 * s2 + z1 * c2));
    }

    var spine = this._neckSpine || (this._neckSpine = []);
    while (spine.length < 46) spine.push(new V3());
    var curve = this._neckCurve || (this._neckCurve = new THREE.CatmullRomCurve3(pts));
    curve.points = pts;
    for (i = 0; i < 46; i++) curve.getPoint(i / 45, spine[i]);

    var f = rig.neck.update(spine);
    rig.mane.update(spine, f);

    /* head hangs off the tip */
    var n = spine.length;
    var head = rig.head;
    head.position.copy(spine[n - 1]);
    _m.makeBasis(f.T[n - 1], f.U[n - 1], f.R[n - 1]);
    _q.setFromRotationMatrix(_m);

    var nod = 0.035 * Math.sin(this.t * this.w + 2.4) + 0.020 * Math.sin(this.t * 1.37);
    _q2.setFromAxisAngle(AZ, -(rig.headPitch + nod));
    _q.multiply(_q2);
    var look = 0.13 * Math.sin(this.t * 0.44) + 0.06 * Math.sin(this.t * 1.13 + 2.0);
    _q2.setFromAxisAngle(AY, look);
    _q.multiply(_q2);
    head.quaternion.copy(_q);
  };

  /* --------------------------------------------------------------- tail --- */
  Animator.prototype.updateTail = function () {
    var rig = this.rig, pts = rig.tailPts, rest = rig.tailRest;
    var base = rest[0];
    var ph = this.t * this.w;
    var i;

    for (i = 0; i < 4; i++) {
      var k = i / 3;
      var aX = (0.16 * Math.sin(ph + 1.6) + 0.10 * Math.sin(ph * 0.37)
                - 0.38 * this.bodyRoll) * k;
      var aZ = (0.055 * Math.sin(ph * 2 + 0.4) + 0.03 * Math.sin(ph * 0.71)) * k;
      var p = rest[i];
      var dx = p.x - base.x, dy = p.y - base.y, dz = p.z - base.z;
      var c = Math.cos(aZ), s = Math.sin(aZ);
      var x1 = dx * c - dy * s, y1 = dx * s + dy * c, z1 = dz;
      var c2 = Math.cos(aX), s2 = Math.sin(aX);
      pts[i].set(base.x + x1, base.y + (y1 * c2 - z1 * s2), base.z + (y1 * s2 + z1 * c2));
    }

    var spine = this._tailSpine || (this._tailSpine = []);
    while (spine.length < 20) spine.push(new V3());
    var curve = this._tailCurve || (this._tailCurve = new THREE.CatmullRomCurve3(pts));
    curve.points = pts;
    for (i = 0; i < 20; i++) curve.getPoint(i / 19, spine[i]);
    var f = rig.tail.update(spine);

    var tSpine = this._tuftSpine || (this._tuftSpine = []);
    while (tSpine.length < 14) tSpine.push(new V3());
    var tip = spine[19], T = f.T[19];
    for (i = 0; i < 14; i++) {
      var u = i / 13;
      tSpine[i].copy(tip).addScaledVector(T, u * 0.30);
      tSpine[i].y -= 0.05 * u * u;
    }
    rig.tuft.update(tSpine);
  };

  /* ------------------------------------------------------------- details -- */
  Animator.prototype.updateDetails = function (dt) {
    var ud = this.rig.head.userData, i;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) { this.blinkTimer = 2.4 + Math.random() * 4.5; this.blink = 1; }
    if (this.blink > 0) {
      this.blink -= dt * 7.5;
      if (this.blink < 0) this.blink = 0;
    }
    var lidAngle = 1.45 * Math.sin(Math.PI * G.clamp(1 - this.blink, 0, 1));
    for (i = 0; i < ud.lids.length; i++)
      ud.lids[i].rotation.x = (i === 0 ? -1 : 1) * lidAngle;

    for (i = 0; i < 2; i++) {
      this.earTimer[i] -= dt;
      if (this.earTimer[i] <= 0) {
        this.earTimer[i] = 2.5 + Math.random() * 6;
        this.earTwitch[i] = 1;
      }
      if (this.earTwitch[i] > 0) {
        this.earTwitch[i] -= dt * 3.2;
        if (this.earTwitch[i] < 0) this.earTwitch[i] = 0;
      }
      var tw = this.earTwitch[i], ear = ud.ears[i];
      ear.rotation.z = (i === 0 ? -1 : 1) * 0.42 * tw * Math.sin(tw * 22);
      ear.rotation.x = 0.30 * tw * Math.sin(tw * 17 + 1);
    }
  };

  /* --------------------------------------------------------------- step --- */
  Animator.prototype.update = function (dt) {
    if (!this.paused) this.t += dt;
    this.T = this.cycleTime();
    this.S = this.strideLen();
    this.w = Math.PI * 2 / this.T;

    this.updatePath(this.paused ? 0 : dt);

    var rig = this.rig, i, leg;
    for (i = 0; i < rig.legs.length; i++) this.stride(rig.legs[i]);
    this.updateBody();

    for (i = 0; i < rig.legs.length; i++) {
      leg = rig.legs[i];
      var fw = this.footWorld[leg.def.id];
      this.footTarget(leg, fw);
      this.footLocal = leg._fl || (leg._fl = new V3());
      this.footLocal.copy(fw);
      rig.root.worldToLocal(this.footLocal);
      this.solveLeg(leg);
      this.placeLeg(leg);
    }

    this.updateNeck();
    this.updateTail();
    this.updateDetails(dt);
  };

  G.Animator = Animator;
  G.GAITS = GAITS;

})(window.G = window.G || {});
