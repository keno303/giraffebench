import os

base = os.path.dirname(os.path.abspath(__file__))
tmp = "/private/var/folders/46/swg4ryd57qqgc68y4qf7hw_40000gp/T/opencode"
three = open(os.path.join(tmp, "three.min.js"), encoding="utf-8").read()
orbit = open(os.path.join(tmp, "OrbitControls.js"), encoding="utf-8").read()
scene = open(os.path.join(base, "scene_src.js"), encoding="utf-8").read()

html = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title> </title>
<style>
html,body { margin:0; padding:0; width:100%; height:100%; overflow:hidden; background:#000; }
canvas { display:block; width:100vw; height:100vh; }
</style>
</head>
<body>
<script>
""" + three + """
</script>
<script>
""" + orbit + """
</script>
<script>
""" + scene + """
</script>
</body>
</html>
"""
out = os.path.join(base, "index.html")
open(out, "w", encoding="utf-8").write(html)
print("wrote", out, len(html), "bytes")
