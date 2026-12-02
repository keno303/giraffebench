/* Procedural walking giraffe — Three.js r146, no modules, file:// friendly.
 * Model faces +Z, Y is up. Units are roughly meters.
 */
(function (global) {
  'use strict';

  // Deterministic RNG so the coat pattern is stable between loads.
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeSkinCanvas() {
    const rand = mulberry32(0x67a4f1);
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext('2d');

    // Warm tawny base (the reticulation lines between patches).
    ctx.fillStyle = '#d8a460';
    ctx.fillRect(0, 0, S, S);

    // Soft large-scale mottling in the base fur.
    for (let i = 0; i < 55; i++) {
      const x = rand() * S, y = rand() * S;
      const r = 80 + rand() * 220;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rand() > 0.45;
      g.addColorStop(0, dark ? 'rgba(133,78,34,0.07)' : 'rgba(255,224,168,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Irregular chestnut patches on a jittered grid.
    const cols = 9, rows = 9;
    const cw = S / cols, ch = S / rows;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const cx = (gx + 0.5 + (rand() - 0.5) * 0.42) * cw;
        const cy = (gy + 0.5 + (rand() - 0.5) * 0.42) * ch;
        const n = 8 + Math.floor(rand() * 5);
        const baseR = Math.min(cw, ch) * (0.35 + rand() * 0.12);
        const rot = rand() * Math.PI * 2;
        const pts = [];
        for (let k = 0; k < n; k++) {
          const a = rot + (k / n) * Math.PI * 2;
          const rr = baseR * (0.72 + rand() * 0.42);
          pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
        }
        const shade = 0.82 + rand() * 0.36;
        const r = Math.min(255, Math.round(116 * shade));
        const g = Math.min(255, Math.round(62 * shade));
        const b = Math.min(255, Math.round(30 * shade));
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.closePath();
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(63,32,12,0.35)';
        ctx.stroke();

        // A slightly lighter, smaller inner patch gives the coat some depth.
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        for (let k = 0; k < pts.length; k++) {
          const px = cx + (pts[k][0] - cx) * 0.62;
          const py = cy + (pts[k][1] - cy) * 0.62;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = rand() > 0.5 ? '#f0bd78' : '#3c1f0d';
        ctx.fill();
        ctx.restore();
      }
    }

    // Fine fur-like grain.
    const img = ctx.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * 11;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  const skinCanvas = makeSkinCanvas();

  function skinMaterial(repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(skinCanvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = 8;
    tex.encoding = THREE.sRGBEncoding;
    return new THREE.MeshStandardMaterial({
      map: tex,
      bumpMap: tex,
      bumpScale: 0.014,
      roughness: 0.88,
      metalness: 0.0
    });
  }

  // Tube along a curve with a key-framed radius (used for the neck).
  function taperedTube(points, radiusKeys, tubularSegments, radialSegments, material) {
    const curve = new THREE.CatmullRomCurve3(points);
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const positions = [], uvs = [], indices = [];

    function radiusAt(t) {
      for (let i = 0; i < radiusKeys.length - 1; i++) {
        const a = radiusKeys[i], b = radiusKeys[i + 1];
        if (t >= a[0] && t <= b[0]) {
          const u = (t - a[0]) / (b[0] - a[0]);
          const s = u * u * (3 - 2 * u);
          return a[1] + (b[1] - a[1]) * s;
        }
      }
      return radiusKeys[radiusKeys.length - 1][1];
    }

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      const p = curve.getPointAt(t);
      const r = radiusAt(t);
      const N = frames.normals[i], B = frames.binormals[i];
      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const sin = Math.sin(v), cos = -Math.cos(v);
        const nx = cos * N.x + sin * B.x;
        const ny = cos * N.y + sin * B.y;
        const nz = cos * N.z + sin * B.z;
        positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
        uvs.push(j / radialSegments, t);
      }
    }
    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * (radialSegments + 1) + j;
        const b = (i + 1) * (radialSegments + 1) + j;
        const c = (i + 1) * (radialSegments + 1) + j + 1;
        const d = i * (radialSegments + 1) + j + 1;
        indices.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.userData.curve = curve;
    mesh.userData.radiusAt = radiusAt;
    return mesh;
  }

  // Single continuous torso: elliptical cross-sections lofted along the spine.
  // This avoids the seams and "stacked balls" look of overlapping ellipsoids.
  function makeTorso(material) {
    const sections = [
      { z: -1.08, w: 0.03, b: 2.47, t: 2.66 },
      { z: -0.98, w: 0.34, b: 2.16, t: 2.88 },
      { z: -0.72, w: 0.53, b: 2.00, t: 3.04 },
      { z: -0.35, w: 0.55, b: 1.96, t: 3.12 },
      { z:  0.10, w: 0.50, b: 1.98, t: 3.15 },
      { z:  0.50, w: 0.55, b: 1.90, t: 3.26 },
      { z:  0.82, w: 0.47, b: 2.04, t: 3.22 },
      { z:  1.02, w: 0.20, b: 2.32, t: 3.02 },
      { z:  1.08, w: 0.03, b: 2.50, t: 2.85 }
    ];
    const rings = 72, radial = 28;
    const zMin = sections[0].z, zMax = sections[sections.length - 1].z;

    function section(z) {
      for (let i = 0; i < sections.length - 1; i++) {
        const a = sections[i], b = sections[i + 1];
        if (z >= a.z && z <= b.z) {
          let u = (z - a.z) / (b.z - a.z);
          u = u * u * (3 - 2 * u);
          return {
            w: a.w + (b.w - a.w) * u,
            b: a.b + (b.b - a.b) * u,
            t: a.t + (b.t - a.t) * u
          };
        }
      }
      return sections[sections.length - 1];
    }

    const positions = [], uvs = [], indices = [];
    for (let i = 0; i <= rings; i++) {
      const z = zMin + (zMax - zMin) * (i / rings);
      const s = section(z);
      const mid = (s.t + s.b) * 0.5;
      const half = (s.t - s.b) * 0.5;
      for (let j = 0; j <= radial; j++) {
        const v = (j / radial) * Math.PI * 2;
        positions.push(s.w * Math.cos(v), mid + half * Math.sin(v), z);
        uvs.push(j / radial, (z - zMin) / (zMax - zMin));
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = (i + 1) * (radial + 1) + j;
        const c = (i + 1) * (radial + 1) + j + 1;
        const d = i * (radial + 1) + j + 1;
        indices.push(a, d, b, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, material);
  }

  function createGiraffe() {
    const root = new THREE.Group();       // placement on the walking path
    const model = new THREE.Group();      // bob / sway
    root.add(model);
    const bodyVisual = new THREE.Group(); // torso + neck + head (bobs relative to legs)
    model.add(bodyVisual);

    const bodyMat = skinMaterial(1, 1);
    const neckMat = skinMaterial(1.1, 1.5);
    const legMat = skinMaterial(1.3, 2.1);
    const headMat = skinMaterial(1.4, 1.4);
    const tailMat = skinMaterial(2.2, 3.2);

    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2a2521, roughness: 0.78 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0x332216, roughness: 0.95 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.22 });
    const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x1c120b, roughness: 0.9 });
    const hornTipMat = new THREE.MeshStandardMaterial({ color: 0x241710, roughness: 0.9 });

    function ellipsoid(parent, mat, pos, scale, segW, segH) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, segW || 32, segH || 24), mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.scale.set(scale[0], scale[1], scale[2]);
      parent.add(m);
      return m;
    }

    // ---------------------------------------------------------------- torso
    bodyVisual.add(makeTorso(bodyMat));

    // ---------------------------------------------------------------- neck
    const neckPoints = [
      new THREE.Vector3(0, 2.82, 0.58),
      new THREE.Vector3(0, 3.45, 0.74),
      new THREE.Vector3(0, 4.10, 1.02),
      new THREE.Vector3(0, 4.62, 1.30)
    ];
    const neck = taperedTube(
      neckPoints,
      [[0, 0.30], [0.45, 0.235], [1, 0.135]],
      40, 16, neckMat
    );
    neck.scale.x = 0.82; // necks are deeper than they are wide
    bodyVisual.add(neck);

    // Short dark mane along the back of the neck.
    const maneCurve = neck.userData.curve;
    for (let i = 0; i < 30; i++) {
      const t = 0.02 + (i / 29) * 0.96;
      const p = maneCurve.getPointAt(t);
      const r = neck.userData.radiusAt(t);
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 4), maneMat);
      tuft.position.set(p.x, p.y + 0.012, p.z - r * 1.04 - 0.018);
      tuft.rotation.x = -0.72;
      tuft.rotation.y = Math.PI / 4;
      tuft.scale.z = 0.5;
      bodyVisual.add(tuft);
    }

    // ---------------------------------------------------------------- head
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 4.62, 1.30);
    bodyVisual.add(headPivot);

    ellipsoid(headPivot, headMat, [0, 0.02, 0.02], [0.165, 0.19, 0.26]);       // skull
    ellipsoid(headPivot, headMat, [0, -0.055, 0.27], [0.145, 0.115, 0.22]);    // muzzle
    ellipsoid(headPivot, headMat, [0, -0.135, 0.245], [0.125, 0.05, 0.19]);    // lower jaw

    // Nostrils and mouth.
    ellipsoid(headPivot, nostrilMat, [-0.064, -0.018, 0.468], [0.024, 0.014, 0.011], 16, 12);
    ellipsoid(headPivot, nostrilMat, [0.064, -0.018, 0.468], [0.024, 0.014, 0.011], 16, 12);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.007, 0.008), nostrilMat);
    mouth.position.set(0, -0.115, 0.418);
    mouth.rotation.x = -0.18;
    headPivot.add(mouth);

    // Eyes with a wet highlight.
    [-1, 1].forEach(function (s) {
      ellipsoid(headPivot, headMat, [s * 0.128, 0.072, 0.12], [0.052, 0.055, 0.05], 20, 16);
      ellipsoid(headPivot, eyeMat, [s * 0.157, 0.078, 0.146], [0.033, 0.034, 0.026], 20, 16);
      ellipsoid(headPivot, new THREE.MeshBasicMaterial({ color: 0xffffff }),
        [s * 0.168, 0.091, 0.163], [0.009, 0.009, 0.007], 10, 8);
      // A few upper lashes.
      for (let k = 0; k < 3; k++) {
        const lash = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0015, 0.045, 5), maneMat);
        lash.position.set(s * (0.15 + k * 0.012), 0.115, 0.13 + k * 0.014);
        lash.rotation.z = s * -0.55;
        lash.rotation.x = -0.35;
        headPivot.add(lash);
      }
    });

    // Ears (pivots so they can flick).
    const ears = [];
    [-1, 1].forEach(function (s) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.14, 0.13, -0.045);
      headPivot.add(pivot);
      const ear = ellipsoid(pivot, headMat, [s * 0.10, 0.01, 0], [0.145, 0.042, 0.088], 20, 14);
      ear.rotation.z = s * 0.30;
      ear.rotation.y = s * -0.25;
      const inner = ellipsoid(pivot, maneMat, [s * 0.105, 0.014, 0.008], [0.10, 0.022, 0.055], 16, 10);
      inner.rotation.copy(ear.rotation);
      ears.push({ pivot: pivot, side: s });
    });

    // Ossicones.
    [-1, 1].forEach(function (s) {
      const horn = new THREE.Group();
      horn.position.set(s * 0.075, 0.17, -0.045);
      horn.rotation.z = s * -0.17;
      headPivot.add(horn);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.033, 0.17, 10), headMat);
      shaft.position.y = 0.085;
      horn.add(shaft);
      ellipsoid(horn, hornTipMat, [0, 0.185, 0], [0.038, 0.044, 0.038], 14, 10);
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.06, 7), hornTipMat);
      tuft.position.y = 0.225;
      horn.add(tuft);
    });

    // ---------------------------------------------------------------- tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 2.82, -0.95);
    bodyVisual.add(tailPivot);
    ellipsoid(tailPivot, bodyMat, [0, -0.02, 0.03], [0.12, 0.14, 0.16], 18, 12);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.043, 0.95, 8), tailMat);
    tail.position.y = -0.45;
    tailPivot.add(tail);
    const tailTuft = new THREE.Group();
    tailTuft.position.y = -0.93;
    tailPivot.add(tailTuft);
    for (let i = 0; i < 3; i++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.23, 7), maneMat);
      tuft.rotation.x = Math.PI;
      tuft.position.set((i - 1) * 0.028, -0.07, (i % 2) * 0.025);
      tailTuft.add(tuft);
    }
    tailPivot.rotation.x = 0.30;

    // ---------------------------------------------------------------- legs
    const legs = [];
    const LEG = {
      // Front legs are long and fairly straight; hind legs keep a flexed hock.
      front: { upper: 1.15, lower: 1.15, mountY: 2.41, reach: 2.25, bend: -1 },
      hind:  { upper: 1.14, lower: 1.16, mountY: 2.36, reach: 2.20, bend: 1 }
    };

    function makeLeg(x, z, kind, phaseOffset, label) {
      const cfg = LEG[kind];
      const mount = new THREE.Group();
      mount.position.set(x, cfg.mountY, z);
      model.add(mount);
      const upperPivot = new THREE.Group();
      mount.add(upperPivot);

      const upperR = kind === 'front' ? 0.085 : 0.115;
      const upper = new THREE.Mesh(
        new THREE.CylinderGeometry(upperR * 0.74, upperR, cfg.upper, 10), legMat);
      upper.position.y = -cfg.upper / 2;
      upperPivot.add(upper);

      const knee = new THREE.Group();
      knee.position.y = -cfg.upper;
      upperPivot.add(knee);
      ellipsoid(knee, legMat, [0, 0, 0], [upperR * 0.82, upperR * 0.82, upperR * 0.82], 14, 10);

      const lowerR = kind === 'front' ? 0.052 : 0.058;
      const lower = new THREE.Mesh(
        new THREE.CylinderGeometry(lowerR * 0.78, lowerR, cfg.lower, 9), legMat);
      lower.position.y = -cfg.lower / 2;
      knee.add(lower);

      const ankle = new THREE.Group();
      ankle.position.y = -cfg.lower;
      knee.add(ankle);
      ellipsoid(ankle, legMat, [0, 0, 0], [lowerR * 0.95, lowerR * 0.95, lowerR * 0.95], 12, 9);

      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.14, 9), hoofMat);
      hoof.position.y = -0.065;
      ankle.add(hoof);
      // Slightly cloven toe line.
      const cleft = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.05), maneMat);
      cleft.position.set(0, -0.075, 0.045);
      ankle.add(cleft);

      const leg = {
        mount: mount, upperPivot: upperPivot, knee: knee, ankle: ankle,
        cfg: cfg, kind: kind, phaseOffset: phaseOffset, label: label,
        side: x < 0 ? -1 : 1
      };
      legs.push(leg);
      return leg;
    }

    // Walk footfall order: left hind -> left fore -> right hind -> right fore.
    makeLeg(-0.36, -0.66, 'hind', 0.00, 'LH');
    makeLeg(-0.38,  0.60, 'front', 0.75, 'LF');
    makeLeg( 0.36, -0.66, 'hind', 0.50, 'RH');
    makeLeg( 0.38,  0.60, 'front', 0.25, 'RF');

    // Soft contact shadows are real shadows; this just marks the hooves.
    root.traverse(function (o) {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });

    const STANCE = 0.62;
    // Distance the body travels per gait cycle. During stance the foot must
    // move backwards by exactly this much or it will skate over the ground.
    const CYCLE_DISTANCE = 1.35;
    const STEP = CYCLE_DISTANCE * STANCE;

    function solveLeg(leg, p) {
      const cfg = leg.cfg;
      const L1 = cfg.upper, L2 = cfg.lower;
      let z, lift = 0;
      if (p < STANCE) {
        const u = p / STANCE;
        z = STEP * 0.5 - STEP * u;
      } else {
        const u = (p - STANCE) / (1 - STANCE);
        const s = u * u * (3 - 2 * u);
        z = -STEP * 0.5 + STEP * s;
        lift = 0.17 * Math.sin(Math.PI * u);
      }
      const y = -cfg.reach + lift;

      let d = Math.sqrt(z * z + y * y);
      const maxD = L1 + L2 - 0.004;
      const minD = Math.abs(L1 - L2) + 0.004;
      d = Math.max(minD, Math.min(maxD, d));

      const phi = Math.atan2(z, -y);
      const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
      const alpha = Math.acos(Math.max(-1, Math.min(1, cosA)));
      const cosK = (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2);
      const kneeDev = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosK)));

      // Front legs fold the cannon backwards, hind legs form a hock.
      const q1 = phi + cfg.bend * alpha;
      const q2 = -cfg.bend * kneeDev;
      leg.upperPivot.rotation.x = -q1;
      leg.knee.rotation.x = -q2;
      // Keep the hoof roughly level through the stride.
      leg.ankle.rotation.x = (q1 + q2) * 0.82;
    }

    function update(gait, time, motionScale) {
      for (let i = 0; i < legs.length; i++) {
        const leg = legs[i];
        const p = (gait + leg.phaseOffset) % 1;
        solveLeg(leg, p);
      }
      const w = gait * Math.PI * 2;
      bodyVisual.position.y = 0.026 * Math.sin(w * 2 + 0.55) * motionScale;
      bodyVisual.rotation.z = 0.018 * Math.sin(w) * motionScale;
      bodyVisual.rotation.x = 0.012 * Math.sin(w * 2 + 1.1) * motionScale;

      headPivot.rotation.x = -0.045 + 0.026 * Math.sin(w * 2 + 0.9) * motionScale;
      headPivot.rotation.z = 0.014 * Math.sin(w + 0.4) * motionScale;

      tailPivot.rotation.z = 0.13 * Math.sin(time * 1.55);
      tailPivot.rotation.x = 0.30 + 0.055 * Math.sin(time * 1.05);

      // Occasional asynchronous ear flicks.
      for (let i = 0; i < ears.length; i++) {
        const e = ears[i];
        const flick = Math.pow(Math.max(0, Math.sin(time * 0.73 + i * 2.7)), 18);
        e.pivot.rotation.y = e.side * flick * 0.65;
        e.pivot.rotation.x = -flick * 0.3;
      }
    }

    update(0, 0, 1);

    return {
      root: root,
      model: model,
      bodyVisual: bodyVisual,
      headPivot: headPivot,
      legs: legs,
      stride: CYCLE_DISTANCE,
      update: update
    };
  }

  global.createGiraffe = createGiraffe;
})(window);