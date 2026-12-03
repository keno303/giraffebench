/* util.js — small helpers shared by every module (classic script, no build step) */
(function (G) {
  'use strict';

  /* three r149 ships with colour management off; turn it on so hex/HSL colours
     are converted sRGB -> linear and the sRGB output encode is not applied
     twice (without this the whole scene washes out). */
  if (THREE.ColorManagement) THREE.ColorManagement.enabled = true;

  G.clamp = function (x, a, b) { return x < a ? a : (x > b ? b : x); };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.smoothstep = function (a, b, x) {
    var t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.easeInOut = function (t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  };
  /* ease that leaves the foot on the ground a little longer at each end of the swing */
  G.swingEase = function (t) {
    var e = G.easeInOut(t);
    return e * e * (3 - 2 * e) * 0.0 + e; // keep it simple & monotone
  };

  /* deterministic PRNG so the animal looks identical on every load */
  G.mulberry32 = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  G.hex = function (h) { return new THREE.Color(h); };

  /* map a value from one range to another, unclamped */
  G.map = function (x, a, b, c, d) { return c + (d - c) * ((x - a) / (b - a)); };

  /* frame rate independent damping */
  G.damp = function (a, b, lambda, dt) {
    return G.lerp(a, b, 1 - Math.exp(-lambda * dt));
  };

  G.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

})(window.G = window.G || {});
