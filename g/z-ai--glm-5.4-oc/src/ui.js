// ui.js — binds the DOM controls to the app and keeps the HUD readable.
window.G = window.G || {};
(function (G) {
  'use strict';
  G.UI = function (app) {
    var $ = function (id) { return document.getElementById(id); };
    var sunTimes = ['07:00', '09:00', '11:00', '12:30', '14:00', '16:00', '18:00'];
    function fmt(v) { return v.toFixed(2) + ' m/s'; }
    $('speed').addEventListener('input', function () { app.setSpeed(parseFloat(this.value)); $('speedo').textContent = fmt(app.speed); });
    $('sun').addEventListener('input', function () { app.setSun(parseFloat(this.value)); $('suno').textContent = sunTime(parseFloat(this.value)); });
    function sunTime(u) { var h = 7 + u * 11.5, hh = Math.floor(h), mm = Math.round((h - hh) * 60); return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm; }
    $('views').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; app.setCam(b.dataset.cam); mark(b.dataset.cam); });
    function mark(name) { Array.from($('views').children).forEach(function (b) { b.classList.toggle('on', b.dataset.cam === name); }); }
    $('follow').addEventListener('change', function () { app.controls.follow = this.checked; });
    $('tour').addEventListener('change', function () { app.controls.autoTour = this.checked; });
    $('grid').addEventListener('change', function () { app.grid.visible = this.checked; });
    $('ruler').addEventListener('change', function () { app.ruler.visible = this.checked; });
    $('pause').addEventListener('change', function () { app.paused = this.checked; });
    $('hide').addEventListener('click', function () { document.body.classList.toggle('hidden-ui'); this.textContent = document.body.classList.contains('hidden-ui') ? 'Show UI' : 'Hide UI'; });
    window.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON')) return;
      var k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); app.paused = !app.paused; $('pause').checked = app.paused; }
      else if (k === 'h') $('hide').click();
      else if (k === 'g') { $('grid').checked = !$('grid').checked; app.grid.visible = $('grid').checked; }
      else if (k === 'r') { $('ruler').checked = !$('ruler').checked; app.ruler.visible = $('ruler').checked; }
      else if ('12345'.includes(k)) { var n = ['portrait', 'side', 'face', 'low', 'wide'][+k - 1]; app.setCam(n); mark(n); }
    });
    this.setSpeed = function (v) { $('speed').value = v; $('speedo').textContent = fmt(v); };
    this.setSun = function (u) { $('sun').value = u; $('suno').textContent = sunTime(u); };
    this.mark = mark;
    var fpsi = $('fps'), ci = $('calls'), ti = $('tris'), qi = $('quality');
    this.hud = function (fps, calls, tris, quality) { fpsi.textContent = fps.toFixed(0); ci.textContent = calls; ti.textContent = tris.toLocaleString('en-US'); qi.textContent = quality; };
  };
})(window.G);
