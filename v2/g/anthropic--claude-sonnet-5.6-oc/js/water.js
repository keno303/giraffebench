'use strict';
(function () {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const { mod, LOOP, WATER_Y } = G;
  const MAX_EVENTS = 64, GRAVITY = 9.8, RING_LIFE = 3.6;

  // Walks through one loop and records everything that touches the water
  function record(anim) {
    const rings = [], drops = [], rnd = G.rng(777);
    const STEP = 1 / 60;
    const wet = (x, z) => G.poolRadius(x, z) < 1.05 && G.height(x, z) < WATER_Y - 0.005;
    const ring = (p, t, amp) => rings.push({ x: p.x, z: p.z, t: mod(t, LOOP), amp });
    const floor = (x, z) => Math.max(WATER_Y, G.height(x, z));

    function drop(p, v, t, size) {
      let x = p.x, y = p.y, z = p.z, vy = v.y, age = 0;
      while (y > floor(x, z) && age < 2) {
        age += STEP / 2;
        vy -= GRAVITY * STEP / 2;
        x += v.x * STEP / 2; z += v.z * STEP / 2; y += vy * STEP / 2;
      }
      drops.push({ p: p.clone(), v: v.clone(), t: mod(t, LOOP), life: age, size });
      if (wet(x, z)) ring(V(x, 0, z), t + age, size * 16);
    }

    const prev = {};
    let lastMouthRing = -1, wasInMouth = false;
    for (let i = -1; i < LOOP / STEP; i++) {
      const t = i * STEP;
      const pose = anim.poseAt(t);
      for (const name of ['mother', 'calf']) {
        const j = pose[name].joints, scale = name === 'mother' ? 1 : 0.55;
        for (const leg of G.LEGS) {
          const sole = j[leg][4], id = name + leg;
          // the hoof wall is wet as soon as its bottom is below the surface
          const under = sole.y < WATER_Y && wet(sole.x, sole.z);
          const before = prev[id];
          if (before && i >= 0) {
            const speed = sole.distanceTo(before.p) / STEP;
            if (under !== before.under) {
              ring(sole, t, (under ? 0.9 : 0.6) * scale);
              ring(sole, t + 0.14, 0.45 * scale);
              const n = under ? 22 : 9;
              for (let k = 0; k < n * scale; k++) {
                const a = rnd() * 6.283, out = 0.2 + rnd() * 0.6;
                const at = V(sole.x + Math.cos(a) * 0.09 * scale, WATER_Y + 0.02, sole.z + Math.sin(a) * 0.09 * scale);
                drop(at, V(Math.cos(a) * out, 0.5 + rnd() * (under ? 1.2 : 0.6), Math.sin(a) * out), t, 0.0035 + rnd() * 0.005);
              }
            } else if (under && speed > 0.15 && i % 9 === 0) ring(sole, t, 0.3 * scale);
          }
          prev[id] = { under, p: sole.clone() };
        }
      }
      const mouth = pose.mother.joints.mouth;
      const inMouth = mouth.y < WATER_Y + 0.025 && wet(mouth.x, mouth.z);
      if (i >= 0) {
        if (inMouth && (!wasInMouth || t - lastMouthRing > 0.36)) {
          ring(mouth, t, wasInMouth ? 0.42 : 0.8);
          lastMouthRing = t;
        }
        if (wasInMouth && !inMouth) { ring(mouth, t, 0.9); ring(mouth, t + 0.16, 0.5); }
      }
      wasInMouth = inMouth;
    }

    // water running off the muzzle once the head comes up
    let t = 10.2;
    let gap = 0.014;
    while (t < 14.0) {
      const a = anim.poseAt(t).mother.joints.mouth, b = anim.poseAt(t + 0.02).mother.joints.mouth;
      if (a.y > WATER_Y + 0.08) {
        const v = b.clone().sub(a).multiplyScalar(0.5 / 0.02);
        v.x += (rnd() - 0.5) * 0.18; v.z += (rnd() - 0.5) * 0.18; v.y = Math.min(v.y, 0.3) - rnd() * 0.3;
        const p = a.clone().add(V((rnd() - 0.5) * 0.08, -0.035 - rnd() * 0.02, (rnd() - 0.5) * 0.08));
        drop(p, v, t, 0.009 + rnd() * 0.008);
      }
      t += gap * (0.5 + rnd());
      gap *= 1.028;
    }
    return { rings, drops };
  }

  G.buildWater = function (scene, anim, renderer) {
    const events = record(anim);

    // ---- surface mesh with water depth per vertex
    const geo = new THREE.PlaneGeometry(8.4, 7.8, 220, 204);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const depth = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      depth[i] = G.poolRadius(x, z) < 1.15 ? WATER_Y - G.height(x, z) : -0.2;
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));

    const target = new THREE.WebGLRenderTarget(1024, 1024, { samples: 4, type: THREE.HalfFloatType });
    const textureMatrix = new THREE.Matrix4();
    const ev = Array.from({ length: MAX_EVENTS }, () => new THREE.Vector4());
    const uniforms = {
      uReflection: { value: target.texture }, uMatrix: { value: textureMatrix }, uSun: { value: G.SUN },
      uT: { value: 0 }, uEvents: { value: ev }, uCount: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true,
      vertexShader: `
attribute float aDepth; uniform mat4 uMatrix;
varying vec3 vW; varying float vDepth; varying vec4 vUvR;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vDepth = aDepth; vUvR = uMatrix * w;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `
uniform sampler2D uReflection; uniform vec3 uSun; uniform float uT; uniform vec4 uEvents[${MAX_EVENTS}]; uniform int uCount;
varying vec3 vW; varying float vDepth; varying vec4 vUvR;
${G.GLSL_NOISE}
void main(){
  if (vDepth <= 0.0) discard;
  vec2 grad = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < ${MAX_EVENTS}; i++) {
    if (i >= uCount) break;
    vec4 e = uEvents[i];
    vec2 d = vW.xz - e.xy; float r = length(d), age = e.z;
    float q = r - 0.04 - age * 0.55;
    if (q > 0.05 || q < -0.5) continue;
    float env = smoothstep(0.05, -0.03, q) * exp(q * 7.0) * exp(-age * 0.9) / (1.0 + r * 1.6) * smoothstep(0.0, 0.08, age + 0.03);
    float s = sin(q * 46.0);
    grad += (d / max(r, 0.001)) * cos(q * 46.0) * env * e.w * 0.42;
    crest += s * env * e.w;
  }
  // light breeze, periodic over the loop
  float w = 6.28318530718 / ${G.LOOP.toFixed(1)};
  vec2 P = vW.xz;
  grad += 0.010 * vec2(cos(P.x * 5.3 + P.y * 2.1 + uT * w * 17.0), cos(P.y * 6.1 - P.x * 1.7 - uT * w * 19.0));
  grad += 0.008 * vec2(cos(P.x * 11.0 - P.y * 7.0 + uT * w * 31.0), cos(P.y * 13.0 + P.x * 8.0 + uT * w * 27.0));
  vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 view = normalize(cameraPosition - vW);
  vec4 uv = vUvR; uv.xy += n.xz * 0.20 * uv.w;
  vec3 refl = texture2DProj(uReflection, uv).rgb;
  float fres = 0.16 + 0.84 * pow(1.0 - max(dot(view, n), 0.0), 3.5);
  float deep = smoothstep(0.0, 0.3, vDepth);
  vec3 body = mix(vec3(0.19, 0.125, 0.055), vec3(0.028, 0.052, 0.040), deep);
  body *= 0.85 + 0.3 * vnoise(vec3(P * 2.2, 0.0));
  vec3 col = mix(body, refl * 0.92, clamp(fres + 0.12, 0.0, 1.0));
  col += vec3(0.35, 0.34, 0.28) * clamp(crest * 0.55, -0.25, 0.6);
  vec3 h = normalize(uSun + view);
  col += vec3(1.0, 0.85, 0.6) * pow(max(dot(n, h), 0.0), 380.0) * 5.0;
  float alpha = mix(0.35, 0.96, smoothstep(0.0, 0.16, vDepth));
  alpha = max(alpha, clamp(fres * 1.4 + abs(crest) * 0.7, 0.0, 0.95)) * smoothstep(0.0, 0.012, vDepth);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    const surface = new THREE.Mesh(geo, material);
    surface.position.y = WATER_Y;
    scene.add(surface);

    // ---- droplets
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xcfe4f2, emissive: 0x55707f, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.72,
    });
    const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), dropMat, 500);
    dropMesh.frustumCulled = false;
    scene.add(dropMesh);
    const o = new THREE.Object3D(), up = V(0, 1, 0), vel = V(0, 0, 0);

    function update(t) {
      uniforms.uT.value = t;
      const active = [];
      for (const r of events.rings) {
        const age = mod(t - r.t, LOOP);
        if (age < RING_LIFE) active.push([r, age, r.amp * Math.exp(-age * 0.9)]);
      }
      if (active.length > MAX_EVENTS) active.sort((a, b) => b[2] - a[2]).length = MAX_EVENTS;
      active.forEach(([r, age], i) => ev[i].set(r.x, r.z, age, r.amp));
      uniforms.uCount.value = active.length;

      let n = 0;
      for (const d of events.drops) {
        const age = mod(t - d.t, LOOP);
        if (age > d.life || n >= 500) continue;
        o.position.set(d.p.x + d.v.x * age, d.p.y + d.v.y * age - 0.5 * GRAVITY * age * age, d.p.z + d.v.z * age);
        vel.set(d.v.x, d.v.y - GRAVITY * age, d.v.z);
        const speed = vel.length();
        o.quaternion.setFromUnitVectors(up, vel.normalize());
        o.scale.set(d.size, d.size * (1 + speed * 0.55), d.size);
        o.updateMatrix();
        dropMesh.setMatrixAt(n++, o.matrix);
      }
      dropMesh.count = n;
      dropMesh.instanceMatrix.needsUpdate = true;
    }

    // ---- planar reflection: render the scene from a camera mirrored in the water plane
    const mirror = new THREE.PerspectiveCamera();
    const normal = V(0, 1, 0), origin = V(0, WATER_Y, 0);
    const look = V(0, 0, 0), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();

    function renderReflection(camera) {
      if (camera.position.y <= WATER_Y) return;
      mirror.position.copy(camera.position);
      mirror.position.y = 2 * WATER_Y - camera.position.y;
      camera.getWorldDirection(look).add(camera.position);
      look.y = 2 * WATER_Y - look.y;
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.up.y *= -1;
      mirror.lookAt(look);
      mirror.far = camera.far;
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
      // oblique near plane so nothing below the surface is mirrored
      plane.setFromNormalAndCoplanarPoint(normal, origin).applyMatrix4(mirror.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const m = mirror.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1 - 0.003; m[14] = clip.w;

      surface.visible = false;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, mirror);
      renderer.setRenderTarget(null);
      surface.visible = true;
    }

    return { update, renderReflection, events };
  };
})();
