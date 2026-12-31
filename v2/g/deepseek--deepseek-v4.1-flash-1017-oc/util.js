/* ============================================================
   util.js — math helpers, deterministic noise, geometry helpers
   ============================================================ */
'use strict';

const U = (function () {

  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const smootherstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;
  const TAU = Math.PI * 2;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---- deterministic 2D value noise ----
  function hash2(ix, iy) {
    let h = ix * 374761393 + iy * 668265263;
    h = (h ^ (h >>> 13)) * 1274126177;
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967295;
  }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy) * 2 - 1;
  }
  function fbm(x, y, oct, lac, gain) {
    oct = oct || 4; lac = lac || 2.0; gain = gain || 0.5;
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise2(x * freq, y * freq);
      norm += amp;
      amp *= gain; freq *= lac;
    }
    return sum / norm;
  }

  // ---- geometry: lofted tube through elliptical sections ----
  // sections: [{p:[x,y,z], rx, ry}]  (rx along "right", ry along binormal)
  // right0: initial right vector (default +X)
  function loft(sections, radialSeg, right0) {
    const n = sections.length;
    radialSeg = radialSeg || 20;
    const pos = [], nor = [], uv = [], idx = [];
    const right = right0 ? right0.clone().normalize() : new THREE.Vector3(1, 0, 0);
    const P = sections.map(s => new THREE.Vector3(s.p[0], s.p[1], s.p[2]));

    // tangents
    const tan = [];
    for (let i = 0; i < n; i++) {
      let t;
      if (i === 0) t = P[1].clone().sub(P[0]);
      else if (i === n - 1) t = P[n - 1].clone().sub(P[n - 2]);
      else t = P[i + 1].clone().sub(P[i - 1]);
      if (t.lengthSq() < 1e-9) t.set(0, 1, 0);
      tan.push(t.normalize());
    }
    // parallel-transport right vector along the curve
    const rights = [];
    let r = right.clone();
    for (let i = 0; i < n; i++) {
      // project previous right onto plane perpendicular to tangent
      const t = tan[i];
      const proj = r.clone().sub(t.clone().multiplyScalar(r.dot(t)));
      if (proj.lengthSq() < 1e-6) {
        proj.set(1, 0, 0).sub(t.clone().multiplyScalar(t.x));
        if (proj.lengthSq() < 1e-6) proj.set(0, 0, 1).sub(t.clone().multiplyScalar(t.z));
      }
      proj.normalize();
      r = proj;
      rights.push(proj);
    }

    const rings = [];
    for (let i = 0; i < n; i++) {
      const s = sections[i];
      const t = tan[i];
      const rr = rights[i];
      const bb = new THREE.Vector3().crossVectors(t, rr).normalize();
      const ring = [];
      for (let j = 0; j <= radialSeg; j++) {
        const a = (j / radialSeg) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const vx = P[i].x + rr.x * ca * s.rx + bb.x * sa * s.ry;
        const vy = P[i].y + rr.y * ca * s.rx + bb.y * sa * s.ry;
        const vz = P[i].z + rr.z * ca * s.rx + bb.z * sa * s.ry;
        pos.push(vx, vy, vz);
        uv.push(j / radialSeg, i / (n - 1));
        ring.push(new THREE.Vector3(vx, vy, vz));
      }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radialSeg; j++) {
        const a = i * (radialSeg + 1) + j;
        const b = a + radialSeg + 1;
        idx.push(a, a + 1, b);
        idx.push(a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Convenience: build a limb loft from a start point along a direction, with
  // a profile of radii. Points are generated in local space (origin at start).
  function limbSections(len, r0, r1, bulge, steps) {
    steps = steps || 5;
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = lerp(r0, r1, t) * (1 + (bulge || 0) * Math.sin(Math.PI * t));
      out.push({ p: [0, -len * t, 0], rx: r, ry: r * 0.92 });
    }
    return out;
  }

  function mergeMaybe() {}

  return {
    clamp, lerp, smoothstep, smootherstep, easeInOut, easeOut, easeIn, TAU,
    mulberry32, noise2, fbm, hash2, loft, limbSections
  };
})();
