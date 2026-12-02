// controls.js — orbit camera that follows the giraffe, with presets, auto-tour, touch and double-click focus.
window.G = window.G || {};
(function (G) {
  'use strict';
  var rad = Math.PI / 180;
  G.CameraRig = function (camera, dom) {
    this.camera = camera; this.dom = dom;
    this.yaw = 35 * rad; this.pitch = 12 * rad; this.dist = 9.5;
    this.tYaw = this.yaw; this.tPitch = this.pitch; this.tDist = this.dist;
    this.target = new THREE.Vector3(0, 2.6, 0); this.tTarget = new THREE.Vector3(0, 2.6, 0);
    this.localTarget = new THREE.Vector3(0, 2.6, 0);
    this.follow = true; this.heading = 0; this.autoTour = true; this.idle = 0; this.minDist = 1.5; this.maxDist = 80;
    this.flight = null; this.pointers = new Map(); this.lastPinch = 0;
    var self = this;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', function (e) { dom.setPointerCapture(e.pointerId); self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); self.idle = 0; self.flight = null; });
    dom.addEventListener('pointermove', function (e) {
      if (!self.pointers.has(e.pointerId)) return;
      var p = self.pointers.get(e.pointerId), dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; self.idle = 0;
      if (self.pointers.size === 2) { var pts = Array.from(self.pointers.values()); var d2 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y); if (self.lastPinch) self.tDist = G.clamp(self.tDist * self.lastPinch / d2, self.minDist, self.maxDist); self.lastPinch = d2; return; }
      if (e.buttons === 2 || e.shiftKey) { self.pan(dx, dy); return; }
      self.tYaw -= dx * 0.0055; self.tPitch = G.clamp(self.tPitch + dy * 0.0045, -0.3, 1.45);
    });
    var up = function (e) { self.pointers.delete(e.pointerId); self.lastPinch = 0; };
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
    dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    dom.addEventListener('wheel', function (e) { e.preventDefault(); self.tDist = G.clamp(self.tDist * Math.exp(e.deltaY * 0.0012), self.minDist, self.maxDist); self.idle = 0; self.flight = null; }, { passive: false });
    dom.addEventListener('dblclick', function (e) { if (self.onFocus) self.onFocus(e.clientX, e.clientY); });
  };
  G.CameraRig.prototype.pan = function (dx, dy) {
    var k = this.dist * 0.0015; this.localTarget.x -= dx * k * Math.cos(this.yaw); this.localTarget.z += dx * k * Math.sin(this.yaw); this.localTarget.y += dy * k;
  };
  G.CameraRig.prototype.preset = function (name) {
    var P = { portrait: [35, 12, 9.5, 0, 2.6], side: [0, 8, 10.5, 0, 2.6], face: [20, 4, 3.2, 1.9, 4.5], low: [-25, -6, 7.5, 0.3, 2.3], wide: [-40, 16, 26, 0, 2.4], front: [90, 8, 11, 0, 2.6], rear: [180, 10, 11, 0, 2.6], top: [30, 55, 18, 0, 2.5] }[name];
    if (!P) return;
    this.flight = { t: 0, dur: 1.3, from: [this.tYaw, this.tPitch, this.tDist, this.localTarget.x, this.localTarget.y], to: [P[0] * rad, P[1] * rad, P[2], P[3], P[4]] };
    this.tTarget.set(0, 0, 0);
  };
  // subjectPos: giraffe world position; heading: yaw; headPos: world head position for the 'face' preset
  G.CameraRig.prototype.update = function (dt, subjectPos, heading) {
    this.idle += dt;
    if (this.autoTour && this.idle > 7 && !this.flight) this.tYaw += dt * 0.07;
    if (this.flight) {
      var f = this.flight; f.t += dt; var k = G.easeInOut(G.clamp(f.t / f.dur, 0, 1));
      for (var i = 0; i < 3; i++) { var v = G.lerp(f.from[i], f.to[i], k); if (i === 0) this.tYaw = v; else if (i === 1) this.tPitch = v; else this.tDist = v; }
      this.localTarget.set(G.lerp(f.from[3], f.to[3], k), G.lerp(f.from[4], f.to[4], k), 0);
      if (f.t >= f.dur) this.flight = null;
    }
    var d = G.damp(8, dt);
    this.yaw = G.lerp(this.yaw, this.tYaw, d); this.pitch = G.lerp(this.pitch, this.tPitch, d); this.dist = G.lerp(this.dist, this.tDist, d);
    this.heading = heading;
    var lt = this.localTarget, ch = Math.cos(heading), sh = Math.sin(heading);
    // local target -> world (rotated by heading) + subject position
    var wx = subjectPos.x + lt.x * ch + lt.z * sh, wz = subjectPos.z - lt.x * sh + lt.z * ch;
    this.tTarget.set(wx, lt.y, wz);
    this.target.lerp(this.tTarget, this.follow ? G.damp(5, dt) : 1);
    var cp = Math.cos(this.pitch), off = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.dist * (this.aspectScale || 1));
    var ch2 = Math.cos(this.heading), sh2 = Math.sin(this.heading);
    var ox = off.x * ch2 + off.z * sh2, oz = -off.x * sh2 + off.z * ch2;
    this.camera.position.set(this.target.x + ox, Math.max(0.3, this.target.y + off.y), this.target.z + oz);
    this.camera.lookAt(this.target);
  };
})(window.G);
