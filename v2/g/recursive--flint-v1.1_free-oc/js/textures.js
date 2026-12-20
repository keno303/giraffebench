// ---------- procedural coat textures (canvas, generated in code) ----------
var COAT_BASES = ['#e7d4a4', '#dcc7a0', '#e9d8ae', '#d9c79e'];
var COAT_DARKS = ['#4d4234', '#554a3c', '#63553f', '#3f372c'];
var COAT_LIGHTS = ['#f4e8c8', '#efe2bd', '#f7eed2'];

function makeCoatTexture(seed) {
  var c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  var ctx = c.getContext('2d');
  var rnd = mulberry32(seed);
  ctx.fillStyle = COAT_BASES[(rnd() * COAT_BASES.length) | 0];
  ctx.fillRect(0, 0, 512, 512);
  // dark patches (giraffe-like irregular coat blotches)
  for (var i = 0; i < 34; i++) {
    var x = rnd() * 512, y = rnd() * 512;
    var w = 14 + rnd() * 52, h = 12 + rnd() * 46;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = COAT_DARKS[(rnd() * COAT_DARKS.length) | 0];
    ctx.globalAlpha = 0.30 + rnd() * 0.45;
    ctx.fill();
  }
  // lighter spots
  for (var j = 0; j < 14; j++) {
    var x2 = rnd() * 512, y2 = rnd() * 512;
    ctx.beginPath();
    ctx.ellipse(x2, y2, 6 + rnd() * 16, 5 + rnd() * 14, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = COAT_LIGHTS[(rnd() * COAT_LIGHTS.length) | 0];
    ctx.globalAlpha = 0.5 + rnd() * 0.4;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  var tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  setTextureColorSpace(tex);
  return tex;
}

function makeSimpleMaterial(color, roughness, metalness) {
  return new THREE.MeshStandardMaterial({
    color: color,
    roughness: roughness === undefined ? 0.9 : roughness,
    metalness: metalness === undefined ? 0.0 : metalness
  });
}
