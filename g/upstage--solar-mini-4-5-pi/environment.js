// Environment: sun, sky, desert sand ground with procedural texture.
import * as THREE from 'three';

export function makeSandTexture() {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const rnd = (() => { let s = 1337; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();

  ctx.fillStyle = '#cdb182';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 26000; i++) {
    const x = rnd() * w, y = rnd() * h;
    const r = 0.4 + rnd() * 1.9;
    const g = 0.62 + rnd() * 0.26;
    const b = 0.45 + rnd() * 0.22;
    ctx.fillStyle = `rgba(${Math.round(205 * g)}, ${Math.round(177 * g)}, ${Math.round(130 * g)}, ${0.05 + rnd() * 0.10})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft dunes: horizontal undulating bands
  for (let i = 0; i < 60; i++) {
    const y = rnd() * h;
    const amp = 6 + rnd() * 30;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 8) {
      ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * amp + Math.sin(x * 0.011 + i * 0.4) * amp * 0.5);
    }
    ctx.strokeStyle = `rgba(232, 212, 168, ${0.05 + rnd() * 0.09})`;
    ctx.lineWidth = 1 + rnd() * 2;
    ctx.stroke();
  }

  // Ripple lines
  for (let i = 0; i < 400; i++) {
    const y = rnd() * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 12) {
      ctx.lineTo(x, y + Math.sin(x * 0.02 + y * 0.1) * 1.6);
    }
    ctx.strokeStyle = `rgba(246, 234, 200, ${0.02 + rnd() * 0.06})`;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeCloudTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rnd = (() => { let s = 4242; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; })();
  for (let i = 0; i < 140; i++) {
    const x = rnd() * size, y = size * (0.55 + rnd() * 0.45);
    const r = 6 + rnd() * 42;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.05 + rnd() * 0.10})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildEnvironment(scene) {
  const canvasTex = makeSandTexture();

  const sun = new THREE.DirectionalLight(0xfff0d6, 3.1);
  sun.position.set(28, 46, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 110;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight(0xbdd3f0, 0x9a7c4e, 1.15);
  scene.add(hemi);

  const fill = new THREE.DirectionalLight(0x9fb8e6, 0.45);
  fill.position.set(-30, 24, -20);
  scene.add(fill);

  const sky = new THREE.Color(0xaec9e8);
  scene.background = sky;
  scene.fog = new THREE.Fog(0xaec9e8, 60, 165);

  // Ground
  const groundGeo = new THREE.CircleGeometry(220, 96);
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ map: canvasTex, roughness: 0.96, metalness: 0.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(220, 260, 96),
    new THREE.MeshStandardMaterial({ color: 0x9a7f58, roughness: 1.0 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.001;
  ring.receiveShadow = true;
  scene.add(ring);

  // Distant dunes
  const duneMat = new THREE.MeshStandardMaterial({ color: 0xc4a77a, roughness: 1, flatShading: true });
  const duneGeo = new THREE.ConeGeometry(1, 1, 5);
  const rnd = (() => { let s = 777; return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; })();
  for (let i = 0; i < 70; i++) {
    const angle = rnd() * Math.PI * 2;
    const radius = 70 + rnd() * 110;
    const r = 12 + rnd() * 30;
    const h = 3 + rnd() * 11;
    const dune = new THREE.Mesh(duneGeo, duneMat);
    dune.position.set(Math.cos(angle) * radius, h * 0.35, Math.sin(angle) * radius);
    dune.scale.set(r, h, r);
    dune.rotation.y = rnd() * Math.PI;
    scene.add(dune);
  }

  // A few palm-like silhouette rocks
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8f7350, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const angle = rnd() * Math.PI * 2;
    const radius = 16 + rnd() * 90;
    const g = new THREE.IcosahedronGeometry(0.8 + rnd() * 2.2, 1);
    const rock = new THREE.Mesh(g, rockMat);
    rock.position.set(Math.cos(angle) * radius, 0.2 + rnd() * 1.2, Math.sin(angle) * radius);
    rock.scale.y = 0.7 + rnd() * 0.8;
    rock.rotation.set(rnd() * 0.4, rnd() * 3, rnd() * 0.4);
    rock.castShadow = true;
    scene.add(rock);
  }

  return { sun, hemi, fill, sky, cloudTex: makeCloudTexture() };
}