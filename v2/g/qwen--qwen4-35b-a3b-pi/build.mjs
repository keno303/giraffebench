// assembles the single-file index.html from three.min.js + main.js
import { readFileSync, writeFileSync } from 'fs';
const three = readFileSync(new URL('./three.min.js', import.meta.url), 'utf8');
const main = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
for (const [n, s] of [['three', three], ['main', main]]) {
  if (s.includes('</script')) throw new Error(n + ' contains </script');
}
const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Giraffe</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #000; }
  canvas { display: block; width: 100%; height: 100%; }
</style>
</head>
<body>
<script>
${three}
</script>
<script>
${main}
</script>
</body>
</html>
`;
writeFileSync(new URL('./index.html', import.meta.url), html);
console.log('index.html built:', html.length, 'bytes');
