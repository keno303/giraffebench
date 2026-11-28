(() => {
  const container = document.getElementById('app');

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd2ff);
  scene.fog = new THREE.Fog(0xb4d8ee, 35, 120);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.set(10, 6, 16);

  const hemi = new THREE.HemisphereLight(0xd8ebff, 0xd5965e, 0.5);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff5d8, 1.2);
  key.position.set(16, 28, 14);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -28;
  key.shadow.camera.right = 28;
  key.shadow.camera.top = 28;
  key.shadow.camera.bottom = -28;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 100;
  scene.add(key);

  function makeGroundTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#a88c57');
    grad.addColorStop(1, '#917645');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = Math.random() * 2.8 + 0.8;
      const g = 95 + Math.random() * 65;
      ctx.fillStyle = `rgba(${65 + Math.random() * 20}, ${g}, ${45 + Math.random() * 20}, ${0.24 + Math.random() * 0.3})`;
      ctx.fillRect(x, y, s, s * (1.2 + Math.random()));
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(20, 20);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  function makeFurTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#d8b067';
    ctx.fillRect(0, 0, c.width, c.height);

    for (let i = 0; i < 420; i++) {
      const x = Math.random() * c.width;
      const y = Math.random() * c.height;
      const r = 16 + Math.random() * 46;
      const sx = r * (0.7 + Math.random() * 0.9);
      const sy = r * (0.6 + Math.random() * 1.1);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.random() * Math.PI);
      ctx.fillStyle = `rgba(${118 + Math.random() * 20}, ${78 + Math.random() * 12}, ${40 + Math.random() * 8}, ${0.72 + Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, sx, sy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < 5000; i++) {
      const x = Math.random() * c.width;
      const y = Math.random() * c.height;
      const v = 190 + Math.random() * 40;
      ctx.fillStyle = `rgba(${v}, ${v - 12}, ${v - 38}, 0.08)`;
      ctx.fillRect(x, y, 1, 1);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.2, 1.2);
    tex.anisotropy = 8;
    return tex;
  }

  function createAcacia(x, z, s = 1) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.34, 3.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x6c4e2c, roughness: 1 })
    );
    trunk.position.y = 1.75;
    trunk.castShadow = true;
    g.add(trunk);

    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x5f8f42, roughness: 0.9 });
    const canopy = new THREE.Group();
    canopy.position.y = 4.1;

    for (let i = 0; i < 6; i++) {
      const part = new THREE.Mesh(new THREE.SphereGeometry(1.1 + Math.random() * 0.5, 14, 10), canopyMat);
      part.scale.y = 0.55;
      part.position.set((Math.random() - 0.5) * 2.8, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 2.8);
      part.castShadow = true;
      canopy.add(part);
    }

    g.add(canopy);
    scene.add(g);
  }

  const trees = [
    [-18, -14, 1.2], [-30, -2, 1.1], [-24, 18, 0.9], [20, -26, 1.3],
    [28, 10, 1.0], [12, 24, 0.8], [-8, 30, 1.1], [34, -8, 0.95]
  ];
  trees.forEach(([x, z, s]) => createAcacia(x, z, s));

  function createLeg(mat, darkMat) {
    const hip = new THREE.Group();

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 1.8, 10), mat);
    upper.position.y = -0.9;
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -1.75;
    hip.add(knee);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 1.75, 10), mat);
    lower.position.y = -0.88;
    lower.castShadow = true;
    knee.add(lower);

    const ankle = new THREE.Group();
    ankle.position.y = -1.72;
    knee.add(ankle);

    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.23, 0.34), darkMat);
    hoof.position.y = -0.12;
    hoof.castShadow = true;
    ankle.add(hoof);

    return { hip, knee, ankle };
  }

  function createGiraffe() {
    const furTex = makeFurTexture();
    const furMat = new THREE.MeshStandardMaterial({
      map: furTex,
      roughness: 0.95,
      metalness: 0
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b2716, roughness: 1 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0x5b4125, roughness: 0.95 });

    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = 4.5;
    root.add(body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.9, 2.9, 8, 18), furMat);
    torso.rotation.z = Math.PI / 2;
    torso.scale.set(1.05, 0.95, 1.0);
    torso.castShadow = true;
    body.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.78, 18, 14), furMat);
    chest.position.set(1.65, 0.1, 0);
    chest.scale.set(1, 0.95, 0.9);
    chest.castShadow = true;
    body.add(chest);

    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.7, 18, 14), furMat);
    rump.position.set(-1.55, 0.05, 0);
    rump.scale.set(1, 0.9, 0.95);
    rump.castShadow = true;
    body.add(rump);

    const neckPivot = new THREE.Group();
    neckPivot.position.set(1.85, 0.75, 0);
    body.add(neckPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 3.8, 14), furMat);
    neck.position.y = 1.9;
    neck.rotation.z = -0.14;
    neck.castShadow = true;
    neckPivot.add(neck);

    const headPivot = new THREE.Group();
    headPivot.position.set(0.05, 3.58, 0);
    neckPivot.add(headPivot);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.65, 1.15), furMat);
    head.position.set(0.0, 0.0, 0.35);
    head.castShadow = true;
    headPivot.add(head);

    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.72), new THREE.MeshStandardMaterial({ color: 0xb98d57, roughness: 1 }));
    muzzle.position.set(0, -0.14, 0.95);
    muzzle.castShadow = true;
    headPivot.add(muzzle);

    const earL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.08), furMat);
    const earR = earL.clone();
    earL.position.set(-0.21, 0.32, 0.32);
    earR.position.set(0.21, 0.32, 0.32);
    headPivot.add(earL, earR);

    const hornGeo = new THREE.CylinderGeometry(0.05, 0.035, 0.32, 8);
    const hornL = new THREE.Mesh(hornGeo, hornMat);
    const hornR = new THREE.Mesh(hornGeo, hornMat);
    hornL.position.set(-0.12, 0.42, 0.15);
    hornR.position.set(0.12, 0.42, 0.15);
    headPivot.add(hornL, hornR);

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 });
    const eyeGeo = new THREE.SphereGeometry(0.03, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.18, 0.09, 0.86);
    eyeR.position.set(0.18, 0.09, 0.86);
    headPivot.add(eyeL, eyeR);

    const tailBase = new THREE.Group();
    tailBase.position.set(-2.02, 0.55, 0);
    body.add(tailBase);

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 1.45, 7), furMat);
    tail.position.y = -0.72;
    tail.castShadow = true;
    tailBase.add(tail);

    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), darkMat);
    tailTip.position.y = -1.45;
    tailTip.castShadow = true;
    tailBase.add(tailTip);

    const legs = {
      fl: createLeg(furMat, darkMat),
      fr: createLeg(furMat, darkMat),
      bl: createLeg(furMat, darkMat),
      br: createLeg(furMat, darkMat)
    };

    legs.fl.hip.position.set(1.25, -0.28, 0.5);
    legs.fr.hip.position.set(1.25, -0.28, -0.5);
    legs.bl.hip.position.set(-1.25, -0.28, 0.5);
    legs.br.hip.position.set(-1.25, -0.28, -0.5);

    body.add(legs.fl.hip, legs.fr.hip, legs.bl.hip, legs.br.hip);

    root.position.y = 0.02;
    scene.add(root);

    return { root, body, neckPivot, headPivot, tailBase, legs };
  }

  const giraffe = createGiraffe();
  const clock = new THREE.Clock();

  function animate() {
    const t = clock.getElapsedTime();

    const walkSpeed = 5.3;
    const lift = (phase) => Math.max(0, Math.sin(t * walkSpeed + phase));

    function driveLeg(leg, phase, front = true) {
      const swing = Math.sin(t * walkSpeed + phase);
      leg.hip.rotation.x = swing * (front ? 0.43 : 0.4);
      leg.knee.rotation.x = 0.12 + lift(phase + 0.75) * 0.62;
      leg.ankle.rotation.x = -0.2 + lift(phase + 1.1) * 0.28;
    }

    driveLeg(giraffe.legs.fl, 0, true);
    driveLeg(giraffe.legs.br, 0, false);
    driveLeg(giraffe.legs.fr, Math.PI, true);
    driveLeg(giraffe.legs.bl, Math.PI, false);

    giraffe.body.position.y = 4.5 + Math.abs(Math.sin(t * walkSpeed * 2)) * 0.08;
    giraffe.body.rotation.z = Math.sin(t * walkSpeed) * 0.03;
    giraffe.neckPivot.rotation.z = Math.sin(t * walkSpeed * 0.5) * 0.08;
    giraffe.neckPivot.rotation.x = 0.06 + Math.sin(t * walkSpeed + 0.3) * 0.03;
    giraffe.headPivot.rotation.x = -0.05 + Math.sin(t * walkSpeed + 0.8) * 0.05;
    giraffe.tailBase.rotation.z = Math.sin(t * 4.8) * 0.35;
    giraffe.tailBase.rotation.x = -0.12;

    const loopR = 14;
    const a = t * 0.23;
    const nx = Math.cos(a) * loopR;
    const nz = Math.sin(a) * loopR;
    const tx = Math.cos(a + 0.01) * loopR;
    const tz = Math.sin(a + 0.01) * loopR;

    giraffe.root.position.set(nx, 0, nz);
    giraffe.root.lookAt(tx, 0, tz);

    camera.position.x = nx + Math.cos(a + 0.8) * 12;
    camera.position.z = nz + Math.sin(a + 0.8) * 12;
    camera.position.y = 6.5 + Math.sin(t * 0.3) * 0.4;
    camera.lookAt(nx, 4.1, nz);

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  animate();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
