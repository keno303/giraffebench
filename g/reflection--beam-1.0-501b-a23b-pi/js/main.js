(function(){
  'use strict';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 25, 70);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth/window.innerHeight, 0.1, 200);
  camera.position.set(7, 4.5, 9);

  const renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  // lights
  const hemi = new THREE.HemisphereLight(0xfff2cc, 0x3a5a2a, 0.7);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 1.1);
  dir.position.set(6, 12, 6);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.near = 0.5;
  dir.shadow.camera.far = 50;
  dir.shadow.camera.left = -12; dir.shadow.camera.right = 12;
  dir.shadow.camera.top = 12; dir.shadow.camera.bottom = -12;
  scene.add(dir);

  // ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({color:0x6f8f55, roughness:0.95})
  );
  ground.rotation.x = -Math.PI/2;
  ground.receiveShadow = true;
  scene.add(ground);

  // spot texture
  function makeSpotTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d6aa72';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 6 + Math.random() * 30;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.55 + Math.random() * 0.7), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(62, 34, 16, 0.82)';
      ctx.fill();
    }
    // a few bigger patches
    for (let i = 0; i < 12; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 30 + Math.random() * 40;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + Math.random() * 0.5), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(50, 28, 12, 0.75)';
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return tex;
  }
  const spotTex = makeSpotTexture();

  const bodyMat = new THREE.MeshStandardMaterial({map: spotTex, roughness: 0.85, metalness: 0});
  const darkMat = new THREE.MeshStandardMaterial({color: 0x3a2416, roughness: 0.9});
  const hoofMat = new THREE.MeshStandardMaterial({color: 0x1a1a1a, roughness: 0.6});
  const eyeMat = new THREE.MeshStandardMaterial({color: 0x111111, roughness: 0.3});
  const maneMat = new THREE.MeshStandardMaterial({color: 0x4a2e18, roughness: 0.95});

  // dimensions
  const bodyLen = 1.7, bodyH = 0.62, bodyW = 0.58;
  const upperLen = 0.88, lowerLen = 0.86, hoofLen = 0.13;
  const legRadius = 0.062;
  const neckSegCount = 7;
  const neckSegLen = 0.30;
  const neckRadius = 0.115;

  const legTotal = upperLen + lowerLen + hoofLen;
  const bodyY = legTotal + bodyH / 2; // center y

  const giraffe = new THREE.Group();
  scene.add(giraffe);

  // body
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), bodyMat);
  body.position.y = bodyY;
  body.castShadow = true;
  body.receiveShadow = true;
  giraffe.add(body);

  // neck
  const neckBaseY = bodyY + bodyH / 2 - 0.05;
  const neckBaseZ = bodyLen / 2 - 0.12;
  const neck = new THREE.Group();
  neck.position.set(0, neckBaseY, neckBaseZ);
  neck.rotation.x = 0.16;
  giraffe.add(neck);

  const neckSegments = [];
  let parent = neck;
  for (let i = 0; i < neckSegCount; i++) {
    const segGroup = new THREE.Group();
    if (i > 0) segGroup.position.y = neckSegLen;
    segGroup.rotation.x = 0.07;
    const rBot = neckRadius * (1 - i * 0.008);
    const rTop = rBot - 0.012;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(rTop, 0.04), Math.max(rBot, 0.05), neckSegLen, 14),
      bodyMat
    );
    mesh.position.y = neckSegLen / 2;
    mesh.castShadow = true;
    segGroup.add(mesh);
    // mane strip on back
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.03, neckSegLen * 0.92, 0.10), maneMat);
    mane.position.set(0, neckSegLen / 2, -(rBot + 0.02));
    segGroup.add(mane);
    parent.add(segGroup);
    parent = segGroup;
    neckSegments.push(segGroup);
  }

  // head
  const lastSeg = neckSegments[neckSegments.length - 1];
  const headGroup = new THREE.Group();
  headGroup.position.y = neckSegLen;
  headGroup.rotation.x = -0.12;
  lastSeg.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.34), bodyMat);
  head.position.set(0, 0, 0.08);
  head.castShadow = true;
  headGroup.add(head);

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.22), bodyMat);
  muzzle.position.set(0, -0.06, 0.34);
  muzzle.castShadow = true;
  headGroup.add(muzzle);

  // nostrils
  const nostrilGeo = new THREE.SphereGeometry(0.018, 6, 6);
  const nostrilL = new THREE.Mesh(nostrilGeo, darkMat);
  nostrilL.position.set(0.05, -0.04, 0.44);
  headGroup.add(nostrilL);
  const nostrilR = nostrilL.clone();
  nostrilR.position.x = -0.05;
  headGroup.add(nostrilR);

  // eyes
  const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.13, 0.04, 0.16);
  headGroup.add(eyeL);
  const eyeR = eyeL.clone();
  eyeR.position.x = -0.13;
  headGroup.add(eyeR);

  // ears
  function ear(x) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.10, 0.06), bodyMat);
    e.position.set(x, 0.12, -0.02);
    e.rotation.z = x > 0 ? -0.3 : 0.3;
    headGroup.add(e);
  }
  ear(0.14); ear(-0.14);

  // ossicones
  function ossicone(x) {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.20, 8), darkMat);
    c.position.y = 0.10;
    g.add(c);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), darkMat);
    knob.position.y = 0.21;
    g.add(knob);
    g.position.set(x, 0.13, -0.06);
    headGroup.add(g);
  }
  ossicone(0.07); ossicone(-0.07);

  // tail
  const tail = new THREE.Group();
  tail.position.set(0, bodyY - 0.05, -bodyLen / 2);
  tail.rotation.x = -0.6;
  giraffe.add(tail);
  const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.018, 0.75, 6), bodyMat);
  tailMesh.position.y = -0.375;
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), darkMat);
  tuft.position.y = -0.78;
  tail.add(tuft);

  // legs
  const legs = [];
  function makeLeg(x, z, phase) {
    const legGroup = new THREE.Group();
    legGroup.position.set(x, bodyY - bodyH / 2, z);
    giraffe.add(legGroup);

    const upperGroup = new THREE.Group();
    legGroup.add(upperGroup);
    const upperMesh = new THREE.Mesh(new THREE.CylinderGeometry(legRadius, legRadius * 0.9, upperLen, 8), bodyMat);
    upperMesh.position.y = -upperLen / 2;
    upperMesh.castShadow = true;
    upperGroup.add(upperMesh);

    const kneeGroup = new THREE.Group();
    kneeGroup.position.y = -upperLen;
    upperGroup.add(kneeGroup);
    const lowerMesh = new THREE.Mesh(new THREE.CylinderGeometry(legRadius * 0.9, legRadius * 0.75, lowerLen, 8), bodyMat);
    lowerMesh.position.y = -lowerLen / 2;
    lowerMesh.castShadow = true;
    kneeGroup.add(lowerMesh);

    const hoofGroup = new THREE.Group();
    hoofGroup.position.y = -lowerLen;
    kneeGroup.add(hoofGroup);
    const hoofMesh = new THREE.Mesh(new THREE.CylinderGeometry(legRadius * 0.85, legRadius * 1.15, hoofLen, 8), hoofMat);
    hoofMesh.position.y = -hoofLen / 2;
    hoofMesh.castShadow = true;
    hoofGroup.add(hoofMesh);

    legs.push({upperGroup, kneeGroup, phase});
    return legGroup;
  }

  const hipX = bodyW / 2 + 0.02;
  const frontZ = bodyLen / 2 - 0.22;
  const backZ = -bodyLen / 2 + 0.22;
  makeLeg( hipX, frontZ, 0);          // front right
  makeLeg(-hipX, frontZ, Math.PI);    // front left
  makeLeg( hipX, backZ, 0);           // back right
  makeLeg(-hipX, backZ, Math.PI);    // back left

  // controls
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, bodyY * 0.6, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 4;
  controls.maxDistance = 30;

  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    const speed = 2.2;

    legs.forEach(leg => {
      const phase = leg.phase + t * speed;
      const s = Math.sin(phase);
      leg.upperGroup.rotation.x = -0.42 * s;
      leg.kneeGroup.rotation.x = 0.32 + 0.62 * Math.max(0, s);
    });

    // body bob
    body.position.y = bodyY + 0.025 * Math.sin(t * speed * 2);
    // slight pitch
    body.rotation.x = 0.02 * Math.sin(t * speed * 2 + 0.5);

    // neck sway
    neck.rotation.z = 0.04 * Math.sin(t * 1.6);
    neck.rotation.x = 0.16 + 0.03 * Math.sin(t * 1.9);

    // head
    headGroup.rotation.x = -0.12 + 0.06 * Math.sin(t * 1.7);
    headGroup.rotation.z = 0.05 * Math.sin(t * 1.4);

    // tail
    tail.rotation.z = 0.25 * Math.sin(t * 2.4);
    tail.rotation.x = -0.6 + 0.08 * Math.sin(t * 1.8);

    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
