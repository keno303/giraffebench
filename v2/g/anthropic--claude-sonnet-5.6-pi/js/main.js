'use strict';
(() => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(0xcfd2c6).convertSRGBToLinear(), 30, 130);
  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, .1, 900);

  // actors first: the pool is placed where the mother's mouth actually reaches
  POOL.x = 500;
  const mum = new Giraffe(ADULT), kid = new Giraffe(CALF);
  const mother = makeMother(mum), calf = makeCalf(kid);
  {
    const m = mother.pose(7.8).mouth, p = mother.pose(7.8), f = new V3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), sd = new V3(f.z, 0, -f.x);
    const c = m.clone().addScaledVector(f, .75).addScaledVector(sd, -1.2);
    POOL.x = c.x; POOL.z = c.z; POOL.ang = Math.atan2(f.z, f.x); POOL.rx = 3.0; POOL.rz = 2.35;
  }
  mother.bake(); calf.bake();           // needs the final ground, pool included
  scene.add(mum.group, kid.group);

  const sun = new THREE.DirectionalLight(new THREE.Color(1, .86, .66), 2.45);
  sun.position.copy(SUN_DIR).multiplyScalar(30).add(new V3(0, 0, 2)); sun.target.position.set(0, 0, 2);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 5, far: 60 });
  sun.shadow.bias = -.0002; sun.shadow.normalBias = .025;
  scene.add(sun, sun.target, new THREE.HemisphereLight(new THREE.Color(.5, .66, 1.0), new THREE.Color(.42, .28, .14), .9));

  buildSky(scene);
  buildTerrain(scene);
  const water = buildWater(scene);
  const rock = calf.rock;
  const lanes = []; for (let s = 0; s < PATH.L; s += .35) lanes.push(PATH.off(s, .45));
  buildVegetation(scene, (x, z) => {        // distance to the walking lanes
    let d = 99;
    for (const p of lanes) d = Math.min(d, Math.hypot(x - p.x, z - p.z));
    return Math.max(0, d - .7);
  });
  {
    const m = new THREE.Mesh(G.rockGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(0x6d6258).convertSRGBToLinear(), roughness: .9, flatShading: true }));
    m.position.set(rock.x, groundH(rock.x, rock.z) + .02, rock.z); m.scale.set(rock.r, rock.r * .9, rock.r); m.castShadow = m.receiveShadow = true; scene.add(m);
  }

  // ---------- water drops and ripple events ----------
  const events = [], drops = [];
  const R = rng(5);
  const ripple = (t, x, z, a) => events.push({ t: wrapT(t), x, z, a });
  function addDrop(t, p0, v, size) {
    let tau = 0; const p = new V3();
    for (; tau < 2.5; tau += 1 / 120) {
      p.copy(p0).addScaledVector(v, tau); p.y -= 4.9 * tau * tau;
      if (p.y <= Math.max(0, groundH(p.x, p.z))) break;
    }
    drops.push({ t: wrapT(t), life: tau, p0: p0.clone(), v, size });
    if (groundH(p.x, p.z) < -.005) ripple(t + tau, p.x, p.z, size * 40);
  }
  // drinking: the muzzle stirs the surface
  let first = true;
  for (let t = 5.5; t < 10.5; t += .025) {
    const m = mother.pose(t).mouth;
    if (m.y < .02) {
      if (first) { ripple(t, m.x, m.z, 2.2); first = false; }
      if (!events.length || t - events[events.length - 1].t > .36) ripple(t, m.x, m.z, 1.1);
      events.lastContact = { t, m };
    }
  }
  if (events.lastContact) ripple(events.lastContact.t + .03, events.lastContact.m.x, events.lastContact.m.z, 1.8);
  // water running off the lips as she raises her head
  const leave = events.lastContact ? events.lastContact.t : 8.7;
  for (let t = leave + .02, i = 0; t < leave + 3.4; i++) {
    const k = (t - leave) / 3.4;
    const a = mother.pose(t).mouth, b = mother.pose(t + .03).mouth;
    const vel = b.clone().sub(a).multiplyScalar(1 / .03 * .6);
    const n = k < .3 ? 3 : 1;
    for (let j = 0; j < n; j++) addDrop(t + j * .012, a.clone().add(new V3((R() - .5) * .09, -.02 - R() * .03, (R() - .5) * .09)),
      vel.clone().add(new V3((R() - .5) * .25, -R() * .3, (R() - .5) * .25)), .014 + R() * .012);
    t += .035 + k * k * .3 + R() * .03;
  }
  // hooves entering and leaving the water
  for (const actor of [mother, calf]) actor.steps.forEach(list => list.forEach((e, n) => {
    const prev = list[(n - 1 + list.length) % list.length].to;
    for (const [p, t, a] of [[e.to, e.t1, 1.6], [prev, e.t0 + .06, 1.0]]) {
      if (groundH(p.x, p.z) > -.008) continue;
      ripple(t, p.x, p.z, a * actor.k);
      for (let j = 0; j < 14 * actor.k; j++) {
        const an = R() * 6.28, sp = .3 + R() * .8;
        addDrop(t, new V3(p.x + Math.cos(an) * .09, .01, p.z + Math.sin(an) * .09), new V3(Math.cos(an) * sp * .6, .6 + R() * 1.1, Math.sin(an) * sp * .6), .01 + R() * .01);
      }
    }
  }));

  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(0xbfd8e6).convertSRGBToLinear(), roughness: .05, metalness: .3, emissive: 0x22333d, transparent: true, opacity: .85 }), 420);
  dropMesh.frustumCulled = false; scene.add(dropMesh);
  // dust kicked up where dry hooves land
  const dustPuffs = [];
  for (const actor of [mother, calf]) actor.steps.forEach(list => list.forEach(e => {
    if (groundH(e.to.x, e.to.z) > .05) dustPuffs.push({ t: wrapT(e.t1), p: e.to, k: actor.k * (e.trip ? 2.5 : 1) });
  }));
  if (calf.rock) dustPuffs.push({ t: calf.tripTime, p: calf.rock, k: 1.4 });
  const dustTex = makeCanvas(64, () => [255, 255, 255]);
  {
    const c = dustTex.image, g = c.getContext('2d'); g.clearRect(0, 0, 64, 64);
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); dustTex.needsUpdate = true;
  }
  const dust = Array.from({ length: 40 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color: new THREE.Color(0xc7a87c).convertSRGBToLinear(), transparent: true, depthWrite: false }));
    s.visible = false; s.renderOrder = 3; scene.add(s); return s;
  });


  const dummy = new THREE.Object3D();
  function effects(t) {
    let n = 0;
    for (const d of drops) {
      const tau = wrapT(t - d.t);
      if (tau > d.life || n >= 420) continue;
      dummy.position.copy(d.p0).addScaledVector(d.v, tau); dummy.position.y -= 4.9 * tau * tau;
      const vy = d.v.y - 9.8 * tau;
      dummy.scale.set(d.size, d.size * (1 + Math.min(2, Math.abs(vy) * .35)), d.size); dummy.updateMatrix();
      dropMesh.setMatrixAt(n++, dummy.matrix);
    }
    dropMesh.count = n; dropMesh.instanceMatrix.needsUpdate = true;
    const live = [];
    for (const e of events) { const age = wrapT(t - e.t); if (age < 3.2) live.push([e.a * Math.exp(-age * 1.2), e, age]); }
    live.sort((a, b) => b[0] - a[0]);
    water.mat.uniforms.rip.value.forEach((v, i) => { const l = live[i]; if (l) v.set(l[1].x, l[1].z, l[2], l[1].a); else v.set(0, 0, 99, 0); });
    water.mat.uniforms.time.value = t;
    let k = 0;
    for (const d of dustPuffs) {
      const age = wrapT(t - d.t);
      if (age > 1.1 || k >= dust.length) continue;
      const s = dust[k++]; s.visible = true;
      s.position.set(d.p.x, groundH(d.p.x, d.p.z) + .08 + age * .12 * d.k, d.p.z);
      s.scale.set(1, .6, 1).multiplyScalar((.2 + age * .55) * d.k);
      s.material.opacity = .3 * (1 - age / 1.1) * Math.min(1, age * 10);
    }
    for (; k < dust.length; k++) dust[k].visible = false;
  }

  // ---------- orbit camera ----------
  const target = new V3(0, 1.7, 1.5);
  const view = { az: -3.0, el: .2, dist: 13.5 };
  const goal = { ...view };
  const el = renderer.domElement, pts = new Map();
  let pinch = 0;
  el.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY, e.button]); el.setPointerCapture(e.pointerId); });
  const up = e => { pts.delete(e.pointerId); pinch = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) goal.dist = clamp(goal.dist * pinch / d, 3, 40); pinch = d; return;
    }
    if (p[2] === 2 || e.shiftKey) {          // pan
      const s = goal.dist * .0012;
      target.x = clamp(target.x - Math.cos(goal.az) * dx * s, -10, 10);
      target.z = clamp(target.z + Math.sin(goal.az) * dx * s, -8, 12);
      target.y = clamp(target.y + dy * s, .2, 5);
    } else {
      goal.az -= dx * .006; goal.el = clamp(goal.el + dy * .004, -.05, 1.45);
    }
  });
  el.addEventListener('wheel', e => { e.preventDefault(); goal.dist = clamp(goal.dist * Math.exp(e.deltaY * .001), 3, 40); }, { passive: false });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  const rcam = new THREE.PerspectiveCamera();
  const clip = [new THREE.Plane(new V3(0, 1, 0), .02)];
  function placeCamera() {
    for (const k of ['az', 'el', 'dist']) view[k] += (goal[k] - view[k]) * .18;
    // narrow windows need a wider view
    camera.fov = clamp(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(18)) * Math.max(1, 1.5 / camera.aspect)) * 180 / Math.PI, 36, 75);
    camera.updateProjectionMatrix();
    const c = Math.cos(view.el);
    camera.position.set(target.x + Math.sin(view.az) * c * view.dist, target.y + Math.sin(view.el) * view.dist, target.z + Math.cos(view.az) * c * view.dist);
    camera.position.y = Math.max(camera.position.y, groundH(camera.position.x, camera.position.z) + .35, .3);
    camera.lookAt(target);
  }

  function frame(t) {
    mother.pose(t); calf.pose(t);
    effects(wrapT(t));
    placeCamera();
    camera.updateMatrixWorld();
    // planar reflection for the pool
    rcam.fov = camera.fov; rcam.aspect = camera.aspect; rcam.near = camera.near; rcam.far = camera.far; rcam.updateProjectionMatrix();
    rcam.position.copy(camera.position); rcam.position.y *= -1;
    rcam.up.set(0, 1, 0); rcam.lookAt(target.x, -target.y, target.z); rcam.updateMatrixWorld();
    water.mat.uniforms.texMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
    water.mesh.visible = false;
    renderer.clippingPlanes = clip;
    renderer.setRenderTarget(water.rt); renderer.render(scene, rcam);
    renderer.setRenderTarget(null); renderer.clippingPlanes = [];
    water.mesh.visible = true;
    renderer.render(scene, camera);
  }

  // test hooks: index.html#t=7.5 freezes the loop at that moment
  const m = location.hash.match(/t=([\d.]+)/), frozen = m ? parseFloat(m[1]) : null;
  window.__scene = { mother, calf, events, drops, frame, view, goal, target, PATH };
  let t0 = null;
  renderer.setAnimationLoop(now => {
    if (t0 === null) t0 = now;
    frame(window.__time != null ? window.__time : frozen != null ? frozen : wrapT((now - t0) / 1000));
  });
})();
