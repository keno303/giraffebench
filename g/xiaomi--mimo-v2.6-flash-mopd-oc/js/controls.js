/* controls.js — orbit / follow / cinema camera, written by hand so the page
   needs no extra example files and runs straight from file://                */
(function (G) {
  'use strict';

  function CameraRig(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.mode = 'follow';

    this.theta = 2.10;        /* azimuth, relative to the animal in follow mode */
    this.phi = 1.40;          /* polar angle from +Y */
    this.radius = 10.6;
    this.target = new THREE.Vector3(0, 2.0, 0);
    this.smoothTarget = new THREE.Vector3(0, 2.0, 0);
    this.smoothTheta = this.theta;
    this.smoothPhi = this.phi;
    this.smoothRadius = this.radius;
    this.pan = new THREE.Vector3();
    this.yaw = 0;
    this.t = 0;
    this._bind();
  }

  CameraRig.prototype._bind = function () {
    var self = this, dom = this.dom;
    var dragging = false, lx = 0, ly = 0, button = 0;
    var pinch = 0;

    dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    dom.addEventListener('pointerdown', function (e) {
      dragging = true; lx = e.clientX; ly = e.clientY; button = e.button;
      dom.classList.add('dragging');
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      if (button === 2 || button === 1 || e.shiftKey) {
        var k = self.radius * 0.0016;
        var right = new THREE.Vector3(Math.cos(self.smoothTheta), 0, -Math.sin(self.smoothTheta));
        var fwd = new THREE.Vector3(-Math.sin(self.smoothTheta), 0, -Math.cos(self.smoothTheta));
        self.pan.addScaledVector(right, -dx * k).addScaledVector(fwd, dy * k);
        self.pan.y = G.clamp(self.pan.y, -3, 6);
      } else {
        self.theta -= dx * 0.0055;
        self.phi = G.clamp(self.phi - dy * 0.005, 0.18, 1.54);
        if (self.mode === 'cinema') self.mode = 'orbit';
      }
    });
    var up = function (e) {
      dragging = false; dom.classList.remove('dragging');
      try { dom.releasePointerCapture(e.pointerId); } catch (err) {}
    };
    dom.addEventListener('pointerup', up);
    dom.addEventListener('pointercancel', up);
    dom.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.radius = G.clamp(self.radius * Math.exp(e.deltaY * 0.0011), 3.2, 70);
    }, { passive: false });

    dom.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        pinch = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
                            e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    dom.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch) {
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
                            e.touches[0].clientY - e.touches[1].clientY);
        self.radius = G.clamp(self.radius * (pinch / d), 3.2, 70);
        pinch = d;
        e.preventDefault();
      }
    }, { passive: false });
  };

  CameraRig.prototype.reset = function () {
    this.theta = 2.10; this.phi = 1.40; this.radius = 10.6;
    this.pan.set(0, 0, 0);
  };

  CameraRig.prototype.setMode = function (m) { this.mode = m; };

  CameraRig.prototype.update = function (dt, focus, yaw) {
    this.t += dt;
    this.yaw = yaw;
    var th = this.theta, ph = this.phi, rad = this.radius;

    if (this.mode === 'cinema') {
      th = this.theta + this.t * 0.10;
      ph = 1.16 + 0.26 * Math.sin(this.t * 0.11);
      rad = 10.5 + 4.5 * Math.sin(this.t * 0.075 + 1.0);
    } else if (this.mode === 'follow') {
      /* theta is relative to the animal's heading; heading angle is -yaw */
      th = this.theta - yaw;
    }

    this.target.copy(focus).add(this.pan);
    this.smoothTarget.lerp(this.target, 1 - Math.exp(-6 * dt));
    this.smoothTheta += (th - this.smoothTheta) * (1 - Math.exp(-7 * dt));
    this.smoothPhi += (ph - this.smoothPhi) * (1 - Math.exp(-6 * dt));
    this.smoothRadius += (rad - this.smoothRadius) * (1 - Math.exp(-5 * dt));

    var sp = this.smoothPhi, st = this.smoothTheta, r = this.smoothRadius;
    var cx = this.smoothTarget.x + r * Math.sin(sp) * Math.cos(st);
    var cy = this.smoothTarget.y + r * Math.cos(sp);
    var cz = this.smoothTarget.z + r * Math.sin(sp) * Math.sin(st);
    this.camera.position.set(cx, Math.max(0.35, cy), cz);
    this.camera.lookAt(this.smoothTarget);
  };

  G.CameraRig = CameraRig;

})(window.G = window.G || {});
