/* Core math, terrain height field and procedural geometry helpers. */
(function () {
  'use strict';

  const G = {};
  window.G = G;

  G.LOOP = 20.0;
  G.WATER_Y = 0.22;
  G.TWO_PI = Math.PI * 2;

  G.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.smoothstep = function (a, b, x) {
    const t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.smootherstep = function (a, b, x) {
    const t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  G.mod = function (x, n) { return ((x % n) + n) % n; };
  // A smooth 0-1-0 bump between a and b.
  G.bump = function (a, b, x) {
    if (x <= a || x >= b) return 0;
    const t = (x - a) / (b - a);
    return Math.sin(Math.PI * t) * Math.sin(Math.PI * t) * 3 - 2 * Math.sin(Math.PI * t) * Math.sin(Math.PI * t) * Math.sin(Math.PI * t) * 2;
  };
  G.pulse = function (a, b, x) {
    if (x <= a || x >= b) return 0;
    const t = (x - a) / (b - a);
    return Math.sin(Math.PI * t);
  };

  // Deterministic PRNG.
  G.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Terrain height field shared by the terrain mesh, plants, foot IK and camera limits.
  // A shallow waterhole bowl is cut into gently rolling savanna ground.
  G.groundHeight = function (x, z) {
    const r = Math.sqrt(x * x + z * z);
    const base = 0.46
      + 0.16 * Math.sin(0.27 * x + 0.8) * Math.cos(0.21 * z - 0.4)
      + 0.075 * Math.sin(0.58 * x - 0.3) * Math.sin(0.49 * z + 0.9)
      + 0.05 * Math.sin(0.11 * x + 0.13 * z + 1.7);
    const bowl = G.smoothstep(0.7, 3.4, r);
    const h = -0.40 + (base + 0.40) * bowl;
    // Gentle distant rise makes the horizon feel enclosed.
    const far = G.smoothstep(24, 70, r);
    return h + far * far * 3.2;
  };

  // Simple vector helper.
  G.v3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };

  // Build a lofted tube along the local +Y axis. Each section:
  // { y, rx, rz, x?, z? }. The tube may taper, bend and change thickness.
  G.loftGeometry = function (sections, radial, opts) {
    opts = opts || {};
    radial = radial || 16;
    const vRepeat = opts.vRepeat === undefined ? 1 : opts.vRepeat;
    const capStart = opts.capStart !== false;
    const capEnd = opts.capEnd !== false;
    const n = sections.length;
    const positions = [];
    const uvs = [];
    const indices = [];

    // cumulative distance for v coordinate
    const dist = [0];
    for (let i = 1; i < n; i++) {
      const a = sections[i - 1], b = sections[i];
      const dx = (b.x || 0) - (a.x || 0), dy = b.y - a.y, dz = (b.z || 0) - (a.z || 0);
      dist.push(dist[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    const total = dist[n - 1] || 1;

    for (let i = 0; i < n; i++) {
      const s = sections[i];
      const cx = s.x || 0, cz = s.z || 0;
      for (let j = 0; j <= radial; j++) {
        const th = (j / radial) * G.TWO_PI;
        positions.push(cx + Math.cos(th) * s.rx, s.y, cz + Math.sin(th) * s.rz);
        uvs.push(j / radial, (dist[i] / total) * vRepeat);
      }
    }

    const row = radial + 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
        // Outward facing winding for a tube along +Y.
        indices.push(a, c, b, b, c, d);
      }
    }

    if (capStart) {
      const s = sections[0];
      const ci = positions.length / 3;
      positions.push(s.x || 0, s.y, s.z || 0);
      uvs.push(0.5, 0);
      for (let j = 0; j < radial; j++) indices.push(ci, j, j + 1);
    }
    if (capEnd) {
      const s = sections[n - 1];
      const ci = positions.length / 3;
      const base = (n - 1) * row;
      positions.push(s.x || 0, s.y, s.z || 0);
      uvs.push(0.5, vRepeat);
      for (let j = 0; j < radial; j++) indices.push(ci, base + j + 1, base + j);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };

  // Create a mesh with lofted geometry.
  G.loftMesh = function (sections, radial, material, opts) {
    return new THREE.Mesh(G.loftGeometry(sections, radial, opts), material);
  };

  // Build a matrix/quaternion that maps local -Y onto start->end and local +Z onto
  // the requested 'up' reference (projected perpendicular to the segment).
  G.orientSegment = function (object, start, end, backDir) {
    const yAxis = new THREE.Vector3().subVectors(start, end);
    if (yAxis.lengthSq() < 1e-10) yAxis.set(0, 1, 0);
    yAxis.normalize();
    let zAxis = backDir.clone().sub(yAxis.clone().multiplyScalar(backDir.dot(yAxis)));
    if (zAxis.lengthSq() < 1e-8) {
      zAxis = new THREE.Vector3(0, 0, 1).sub(yAxis.clone().multiplyScalar(yAxis.z));
      if (zAxis.lengthSq() < 1e-8) zAxis.set(1, 0, 0);
    }
    zAxis.normalize();
    const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    object.quaternion.setFromRotationMatrix(m);
    object.position.copy(start);
  };

  // 2-bone IK in 3D. Returns the joint position.
  G.twoBoneIK = function (start, target, l1, l2, bendDir) {
    const d = new THREE.Vector3().subVectors(target, start);
    let len = d.length();
    const maxLen = (l1 + l2) * 0.999;
    const minLen = Math.abs(l1 - l2) + 0.001;
    if (len > maxLen) { d.multiplyScalar(maxLen / len); len = maxLen; }
    if (len < minLen) { d.setLength(minLen); len = minLen; }
    const dir = d.clone().normalize();
    const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    let perp = bendDir.clone().sub(dir.clone().multiplyScalar(bendDir.dot(dir)));
    if (perp.lengthSq() < 1e-8) {
      perp = new THREE.Vector3(0, 1, 0).sub(dir.clone().multiplyScalar(dir.y));
      if (perp.lengthSq() < 1e-8) perp.set(1, 0, 0);
    }
    perp.normalize();
    return start.clone().add(dir.multiplyScalar(a)).add(perp.multiplyScalar(h));
  };

  // Find the fractional curve parameter nearest to a target x/z point.
  G.findClosestU = function (curve, tx, tz, samples) {
    samples = samples || 1200;
    let bestD = 1e9, bestU = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < samples; i++) {
      const u = i / samples;
      curve.getPointAt(u, p);
      const d = (p.x - tx) * (p.x - tx) + (p.z - tz) * (p.z - tz);
      if (d < bestD) { bestD = d; bestU = u; }
    }
    return bestU;
  };

  // A 2D closed offset curve around a centre, used for the camera / checks.
  G.dist2D = function (ax, az, bx, bz) { return Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz)); };
})();
