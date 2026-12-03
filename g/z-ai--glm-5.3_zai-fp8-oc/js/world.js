/* world.js — savanna: sky dome, ground, worn walking ring, acacia trees,
   rocks, grass tufts, distant hills, drifting clouds, hoof-dust pool. */
'use strict';

const World = (() => {

  function build(scene) {
    const rnd = Tex.mulberry(20261202);
    const W = { tufts: [], clouds: [] };

    /* sky dome */
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 24, 16),
      new THREE.MeshBasicMaterial({ map: Tex.sky(), side: THREE.BackSide, fog: false }));
    scene.add(sky);

    /* ground */
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(420, 48),
      new THREE.MeshStandardMaterial({ map: Tex.ground(), roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    /* worn dirt where the giraffe circles (radius ~28 m) */
    const ring = new THREE.Mesh(
      new THREE.CircleGeometry(34, 48),
      new THREE.MeshStandardMaterial({ map: Tex.dirtRing(), transparent: true,
        depthWrite: false, roughness: 0.95 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.renderOrder = 1;
    scene.add(ring);

    /* acacia trees — flat-top umbrella canopy, leaning trunk */
    const leaf = [0x5c6b3c, 0x6b7a45, 0x4e5d33, 0x707c4a].map(c =>
      new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
    const bark = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 });
    const canopyGeo = new THREE.SphereGeometry(1, 10, 8);

    function acacia(s) {
      const g = new THREE.Group();
      const h = (4.2 + rnd() * 2.2) * s;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16 * s, 0.30 * s, h, 7), bark);
      trunk.position.y = h / 2;
      trunk.rotation.z = (rnd() - 0.5) * 0.14;
      trunk.castShadow = true;
      g.add(trunk);
      const nb = 3 + (rnd() * 3 | 0);
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < nb; i++) {          // limbs
        const bl = (1.6 + rnd() * 1.6) * s;
        const a = rnd() * Math.PI * 2;
        const dir = new THREE.Vector3(Math.cos(a) * 0.85,
          0.6 + rnd() * 0.5, Math.sin(a) * 0.85).normalize();
        const br = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05 * s, 0.11 * s, bl, 5), bark);
        br.position.copy(dir).multiplyScalar(bl * 0.5);
        br.position.y += h;
        br.quaternion.setFromUnitVectors(up, dir);
        br.castShadow = true;
        g.add(br);
        const blob = new THREE.Mesh(canopyGeo, leaf[(rnd() * leaf.length) | 0]);
        const r = (0.9 + rnd() * 1.1) * s;
        blob.scale.set(r * 1.35, r * 0.42, r * 1.35);
        blob.position.copy(dir).multiplyScalar(bl);
        blob.position.y += h + (rnd() - .3) * 0.5 * s;
        blob.castShadow = true;
        g.add(blob);
      }
      const crown = new THREE.Mesh(canopyGeo, leaf[(rnd() * leaf.length) | 0]);
      crown.scale.set(2.1 * s, 0.5 * s, 2.1 * s);
      crown.position.y = h + 0.4 * s;
      crown.castShadow = true;
      g.add(crown);
      return g;
    }
    const treePts = [];
    for (let i = 0; i < 9; i++) {
      let x, z, ok = false;
      for (let tries = 0; tries < 40 && !ok; tries++) {
        const d = 14 + rnd() * 46, a = rnd() * Math.PI * 2;
        x = Math.cos(a) * d; z = Math.sin(a) * d;
        const dd = Math.hypot(x, z);
        ok = (dd < 23 || dd > 33.5) &&      // keep the walking path clear
             treePts.every(p => Math.hypot(x - p[0], z - p[1]) > 7);
      }
      if (!ok) continue;
      treePts.push([x, z]);
      const tr = acacia(0.8 + rnd() * 0.5);
      tr.position.set(x, 0, z);
      tr.rotation.y = rnd() * Math.PI * 2;
      scene.add(tr);
    }

    /* rocks */
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x8d8471, roughness: 1, flatShading: true });
    for (let i = 0; i < 12; i++) {
      const d = 10 + rnd() * 52, a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(Math.hypot(x, z) - 28) < 5) continue;
      const r = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.25 + rnd() * 0.7, 0), rockMat);
      r.position.set(x, 0.12, z);
      r.scale.set(1 + rnd() * 0.8, 0.55 + rnd() * 0.4, 1 + rnd() * 0.8);
      r.rotation.y = rnd() * 7;
      r.castShadow = r.receiveShadow = true;
      scene.add(r);
    }

    /* grass tufts (two crossed alpha planes each) */
    const tuftMat = new THREE.MeshLambertMaterial({
      map: Tex.tuft(), alphaTest: 0.4, side: THREE.DoubleSide });
    const tuftGeo = new THREE.PlaneGeometry(0.9, 0.62);
    for (let i = 0; i < 190; i++) {
      const d = 6 + rnd() * 70, a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(Math.hypot(x, z) - 28) < 2.6) continue;  // less grass on path
      const g = new THREE.Group();
      for (let k = 0; k < 2; k++) {
        const p = new THREE.Mesh(tuftGeo, tuftMat);
        p.rotation.y = k * Math.PI / 2;
        p.position.y = 0.29;
        g.add(p);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rnd() * Math.PI;
      g.userData.seed = rnd() * 10;
      scene.add(g);
      W.tufts.push(g);
    }

    /* distant hills on the horizon */
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x9aa87c, roughness: 1 });
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2, d = 260 + rnd() * 90;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), hillMat);
      hill.scale.set(60 + rnd() * 70, 16 + rnd() * 14, 60 + rnd() * 70);
      hill.position.set(Math.cos(a) * d, -6, Math.sin(a) * d);
      scene.add(hill);
    }

    /* clouds */
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.92 });
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const n = 4 + (rnd() * 4 | 0);
      for (let k = 0; k < n; k++) {
        const p = new THREE.Mesh(puffGeo, cloudMat);
        const r = 4 + rnd() * 5;
        p.scale.set(r, r * 0.45, r * 0.8);
        p.position.set((rnd() - 0.5) * 14, (rnd() - 0.5) * 2.5, (rnd() - 0.5) * 7);
        g.add(p);
      }
      const c = { g, ang: rnd() * Math.PI * 2, r: 90 + rnd() * 170,
                  h: 55 + rnd() * 35, spd: 0.004 + rnd() * 0.006 };
      g.position.set(Math.cos(c.ang) * c.r, c.h, Math.sin(c.ang) * c.r);
      scene.add(g);
      W.clouds.push(c);
    }

    /* hoof-dust sprite pool */
    const dustMat = new THREE.SpriteMaterial({
      map: Tex.dust(), transparent: true, depthWrite: false, opacity: 0 });
    W.dust = [];
    for (let i = 0; i < 18; i++) {
      const sp = new THREE.Sprite(dustMat.clone());
      sp.visible = false;
      scene.add(sp);
      W.dust.push({ sp, life: 1, max: 1 });
    }

    W.update = function (dt, t) {
      for (const c of W.clouds) {
        c.ang += c.spd * dt;
        c.g.position.set(Math.cos(c.ang) * c.r, c.h, Math.sin(c.ang) * c.r);
      }
      for (const g of W.tufts) {
        g.rotation.z = Math.sin(t * 1.6 + g.userData.seed) * 0.055;
      }
      for (const d of W.dust) {
        if (d.life >= d.max) continue;
        d.life += dt;
        const u = d.life / d.max;
        if (u >= 1) { d.sp.visible = false; continue; }
        const sc = 0.5 + u * 1.9;
        d.sp.scale.set(sc, sc * 0.8, 1);
        d.sp.material.opacity = 0.38 * (1 - u) * (1 - u);
        d.sp.position.y += dt * 0.35;
        d.sp.position.x += dt * 0.25;
      }
    };

    W.puff = function (pos, strength) {
      for (const d of W.dust) {
        if (d.life < d.max) continue;
        d.life = 0;
        d.max = 0.5 + 0.4 * strength;
        d.sp.visible = true;
        d.sp.position.set(pos.x + (Math.random() - .5) * 0.25,
                          0.12 + Math.random() * 0.1,
                          pos.z + (Math.random() - .5) * 0.25);
        const sc = 0.4;
        d.sp.scale.set(sc, sc * 0.8, 1);
        break;
      }
    };

    return W;
  }

  return { build };
})();
