#!/usr/bin/env python3
"""Assemble the self-contained index.html from the js/ sources (dev convenience).
The delivered index.html embeds everything so it runs from file:// even alone."""
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
parts = [root / 'js' / n for n in ('01-core.js', '02-giraffe.js', '03-sim.js')]
js = '\n\n'.join(p.read_text(encoding='utf-8') for p in parts)
assert '</script' not in js.lower(), 'inline script must not contain a closing script tag'

html = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title></title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #b9c6cf; }
  canvas { display: block; position: fixed; left: 0; top: 0; width: 100%; height: 100%; }
</style>
</head>
<body>
<script src="vendor/three.min.js"></script>
<script>
  /* fallback: same Three.js build from a CDN if the local file is missing */
  if (typeof THREE === 'undefined') {
    document.write('<script src="https:\\/\\/cdn.jsdelivr.net\\/npm\\/three@0.147.0\\/build\\/three.min.js"><\\/script>');
  }
</script>
<script>
/* ==== scene code (generated from js/01-core.js, js/02-giraffe.js, js/03-sim.js) ==== */
__SCENE_JS__
</script>
</body>
</html>
""".replace('__SCENE_JS__', js)

out = root / 'index.html'
out.write_text(html, encoding='utf-8')
print('wrote', out, len(html), 'bytes')
