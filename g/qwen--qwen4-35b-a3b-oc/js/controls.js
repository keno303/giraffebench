/* Minimal orbit controls (drag = orbit, wheel/pinch = zoom, damped).
   Written in-house so the page has zero module/CDN dependencies. */
window.GControls = (function () {
  'use strict';

  function Controls(camera, dom, target) {
    var self = this;
    this.target = target;
    this.minRadius = 4; this.maxRadius = 26;
    this.minPhi = 0.18; this.maxPhi = 1.45;

    // current spherical state
    var off = camera.position.clone().sub(target);
    this.radius = off.length();
    this.theta = Math.atan2(off.z, off.x);
    this.phi = Math.acos(THREE.MathUtils.clamp(off.y / this.radius, -1, 1));
    // targets (damped toward)
    this.tRadius = this.radius;
    this.tTheta = this.theta;
    this.tPhi = this.phi;
    this.userInteracted = false;

    var dragging = false, px = 0, py = 0;
    var pinchDist = 0;

    function markUser() { self.userInteracted = true; }

    dom.addEventListener('pointerdown', function (e) {
      dragging = true; px = e.clientX; py = e.clientY;
      dom.setPointerCapture(e.pointerId);
      markUser();
    });
    dom.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - px, dy = e.clientY - py;
      px = e.clientX; py = e.clientY;
      self.tTheta -= dx * 0.0055;
      self.tPhi = THREE.MathUtils.clamp(self.tPhi - dy * 0.0045,
        self.minPhi, self.maxPhi);
    });
    dom.addEventListener('pointerup', function (e) {
      dragging = false;
      try { dom.releasePointerCapture(e.pointerId); } catch (err) {}
    });
    dom.addEventListener('wheel', function (e) {
      e.preventDefault();
      markUser();
      self.tRadius = THREE.MathUtils.clamp(
        self.tRadius * (1 + Math.sign(e.deltaY) * 0.09),
        self.minRadius, self.maxRadius);
    }, { passive: false });

    // basic touch pinch (two pointers)
    dom.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    dom.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinchDist > 0) {
        markUser();
        var d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY);
        self.tRadius = THREE.MathUtils.clamp(self.tRadius * (pinchDist / d),
          self.minRadius, self.maxRadius);
        pinchDist = d;
      }
    }, { passive: true });
  }

  Controls.prototype.update = function (dt, autoRotate) {
    if (autoRotate && !this.userInteracted) this.tTheta += dt * 0.06;
    var k = Math.min(1, dt * 7);
    this.radius += (this.tRadius - this.radius) * k;
    this.theta += (this.tTheta - this.theta) * k;
    this.phi += (this.tPhi - this.phi) * k;
    var sp = Math.sin(this.phi);
    this.camera_pos = this.camera_pos || new THREE.Vector3();
    this.camera_pos.set(
      this.target.x + this.radius * sp * Math.cos(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sp * Math.sin(this.theta)
    );
    return this.camera_pos;
  };

  return Controls;
})();