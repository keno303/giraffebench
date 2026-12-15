// Realistic savanna waterhole shader with dynamic circular ripples & mouth-drip droplet physics
(function (global) {
  'use strict';

  const MAX_RIPPLES = 24;
  const MAX_DROPS = 110;

  function createWaterSystem(scene, sunDir) {
    const T = global.SavannaTerrain;
    const width = 12.6;
    const height = 9.4;
    const segsX = 144;
    const segsZ = 112;

    const geo = new THREE.PlaneGeometry(width, height, segsX, segsZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + T.POND_CENTER_X;
      const wz = pos.getZ(i) + T.POND_CENTER_Z;
      const bedY = T.getTerrainHeight(wx, wz);
      depths[i] = T.WATER_LEVEL - bedY;
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

    const ripplePos = [];
    const rippleParams = [];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      ripplePos.push(new THREE.Vector4(0, 0, -100, 0));
      rippleParams.push(new THREE.Vector4(1.3, 18.0, 1.4, 2.5));
    }

    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uSkyZenith: { value: new THREE.Color(0x3a6fa5) },
      uSkyHorizon: { value: new THREE.Color(0xf0c78d) },
      uShallowColor: { value: new THREE.Color(0x6d5838) },
      uDeepColor: { value: new THREE.Color(0x28352a) },
      uFogColor: { value: new THREE.Color(0xe6c391) },
      uFogDensity: { value: 0.0085 },
      uRipplePos: { value: ripplePos },
      uRippleParams: { value: rippleParams },
    };

    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: uniforms,
      vertexShader: `
        #define MAX_RIPPLES ${MAX_RIPPLES}
        attribute float aDepth;
        uniform float uTime;
        uniform vec4 uRipplePos[MAX_RIPPLES];
        uniform vec4 uRippleParams[MAX_RIPPLES];

        varying vec3 vWorldPos;
        varying float vDepth;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float h = 0.0;

          if (aDepth > -0.05) {
            // Subtle ambient breeze wavelets
            h += 0.004 * sin(wp.x * 2.8 + uTime * 1.6) * cos(wp.z * 2.3 - uTime * 1.2);
            h += 0.0025 * sin(wp.x * 5.2 - wp.z * 4.1 + uTime * 2.1);

            // Dynamic ripples
            for (int i = 0; i < MAX_RIPPLES; i++) {
              vec4 rp = uRipplePos[i];
              float strength = rp.w;
              if (strength <= 0.0001) continue;
              float age = uTime - rp.z;
              if (age < 0.0 || age > 4.5) continue;

              vec4 prm = uRippleParams[i];
              float speed = prm.x;
              float freq = prm.y;
              float decay = prm.z;
              float spread = prm.w;

              float dist = length(wp.xz - rp.xy);
              float front = speed * age;
              float delta = dist - front;
              float env = exp(-decay * age) * exp(-delta * delta * spread) / (1.0 + dist * 0.9);
              float mask = smoothstep(0.0, 0.08, age);
              h += strength * 0.022 * mask * env * sin(delta * freq);
            }
          }

          wp.y += h * smoothstep(-0.02, 0.14, aDepth);
          vWorldPos = wp.xyz;
          vDepth = aDepth;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        #define MAX_RIPPLES ${MAX_RIPPLES}
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec4 uRipplePos[MAX_RIPPLES];
        uniform vec4 uRippleParams[MAX_RIPPLES];

        varying vec3 vWorldPos;
        varying float vDepth;

        void main() {
          if (vDepth <= 0.002) discard;

          vec2 xz = vWorldPos.xz;
          float dhdx = 0.0;
          float dhdz = 0.0;
          float rippleEnergy = 0.0;

          // Ambient wind micro-ripples analytical gradient
          float w1 = xz.x * 3.1 + uTime * 1.55;
          float w2 = xz.y * 2.7 - uTime * 1.25;
          dhdx += 0.015 * cos(w1) * cos(w2);
          dhdz += -0.013 * sin(w1) * sin(w2);

          float w3 = xz.x * 6.8 - xz.y * 5.4 + uTime * 2.4;
          dhdx += 0.010 * cos(w3);
          dhdz += -0.008 * cos(w3);

          float w4 = xz.x * 11.5 + xz.y * 9.2 - uTime * 2.9;
          dhdx += 0.005 * cos(w4);
          dhdz += 0.004 * cos(w4);

          // Dynamic expanding circular ripples analytical gradient
          for (int i = 0; i < MAX_RIPPLES; i++) {
            vec4 rp = uRipplePos[i];
            float strength = rp.w;
            if (strength <= 0.0001) continue;
            float age = uTime - rp.z;
            if (age < 0.0 || age > 4.5) continue;

            vec4 prm = uRippleParams[i];
            float speed = prm.x;
            float freq = prm.y;
            float decay = prm.z;
            float spread = prm.w;

            vec2 dvec = xz - rp.xy;
            float dist = length(dvec);
            if (dist < 0.001) continue;
            vec2 rdir = dvec / dist;

            float front = speed * age;
            float delta = dist - front;
            float env = exp(-decay * age) * exp(-delta * delta * spread) / (1.0 + dist * 0.75);
            float mask = smoothstep(0.0, 0.06, age);

            // Derivative of env * sin(delta * freq) with respect to r
            float s = sin(delta * freq);
            float c = cos(delta * freq);
            float dHdr = strength * 0.16 * mask * env * (freq * c - 2.0 * delta * spread * s);

            dhdx += dHdr * rdir.x;
            dhdz += dHdr * rdir.y;
            rippleEnergy += strength * mask * env * abs(s);
          }

          float shoreDamp = smoothstep(0.0, 0.12, vDepth);
          vec3 N = normalize(vec3(-dhdx * shoreDamp, 1.0, -dhdz * shoreDamp));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Fresnel reflection
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);
          fresnel = clamp(fresnel * 1.15, 0.06, 0.92);

          // Reflected sky color
          vec3 R = reflect(-V, N);
          float rY = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(rY, 0.55));
          // Add warm sun reflection glow in reflected direction
          float rSun = max(dot(R, L), 0.0);
          skyRefl += vec3(1.0, 0.88, 0.62) * pow(rSun, 14.0) * 0.45;

          // Depth-based murky savanna water body color
          float depthT = smoothstep(0.02, 0.62, vDepth);
          vec3 waterBody = mix(uShallowColor, uDeepColor, depthT);

          // Subtle caustic/murk variation
          float murk = 0.92 + 0.08 * sin(xz.x * 2.1 + xz.y * 1.8);
          waterBody *= murk;

          vec3 col = mix(waterBody, skyRefl, fresnel * 0.85);

          // Crisp golden-hour specular highlight on wave & ripple slopes
          vec3 H = normalize(L + V);
          float specBroad = pow(max(dot(N, H), 0.0), 48.0);
          float specSharp = pow(max(dot(N, H), 0.0), 320.0);
          col += vec3(1.0, 0.90, 0.68) * specBroad * 0.35;
          col += vec3(1.0, 0.97, 0.86) * specSharp * 1.85;

          // Highlight ripple crests gently so ripples read crisply from every angle
          col += vec3(0.96, 0.88, 0.72) * min(0.28, rippleEnergy * 0.45);

          // Soft muddy shore edge alpha feathering
          float alpha = smoothstep(0.002, 0.13, vDepth);
          alpha = mix(alpha * 0.78, 0.97, depthT);
          alpha = max(alpha, min(0.95, fresnel * 0.85));

          // Exponential distance fog matching scene fog
          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const waterMesh = new THREE.Mesh(geo, waterMat);
    waterMesh.position.set(T.POND_CENTER_X, T.WATER_LEVEL, T.POND_CENTER_Z);
    waterMesh.renderOrder = 2;
    scene.add(waterMesh);

    let rippleCursor = 0;

    function addRipple(x, z, strength, speed, freq, decay, spread) {
      const idx = rippleCursor % MAX_RIPPLES;
      rippleCursor++;
      ripplePos[idx].set(x, z, uniforms.uTime.value, strength !== undefined ? strength : 0.9);
      rippleParams[idx].set(
        speed !== undefined ? speed : 1.15,
        freq !== undefined ? freq : 19.0,
        decay !== undefined ? decay : 1.25,
        spread !== undefined ? spread : 2.8
      );
    }

    // --- Water Droplets & Micro-Splashes (dripping from mother's mouth) ---
    const dropGeo = new THREE.SphereGeometry(1.0, 10, 8);
    // Slight teardrop taper
    const dPos = dropGeo.attributes.position;
    for (let i = 0; i < dPos.count; i++) {
      const x = dPos.getX(i);
      const y = dPos.getY(i);
      const z = dPos.getZ(i);
      const taper = y > 0 ? 1.0 - y * 0.48 : 1.0 + y * 0.08;
      dPos.setXYZ(i, x * taper, y * 1.45, z * taper);
    }
    dropGeo.computeVertexNormals();

    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff0f8,
      emissive: 0x5c5540,
      emissiveIntensity: 0.38,
      roughness: 0.02,
      metalness: 0.06,
      transparent: true,
      opacity: 0.76,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    });

    const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
    dropMesh.frustumCulled = false;
    dropMesh.renderOrder = 3;
    scene.add(dropMesh);

    const drops = [];
    for (let i = 0; i < MAX_DROPS; i++) {
      drops.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 0.018,
        isSplash: false,
        age: 0,
      });
    }
    let dropCursor = 0;

    function emitDroplet(x, y, z, vx, vy, vz, radius, isSplash) {
      const d = drops[dropCursor % MAX_DROPS];
      dropCursor++;
      d.active = true;
      d.x = x;
      d.y = y;
      d.z = z;
      d.vx = vx;
      d.vy = vy;
      d.vz = vz;
      d.radius = radius || 0.02;
      d.isSplash = !!isSplash;
      d.age = 0;
    }

    const dummy = new THREE.Object3D();
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const upAxis = new THREE.Vector3(0, 1, 0);
    const velDir = new THREE.Vector3();

    for (let i = 0; i < MAX_DROPS; i++) {
      dropMesh.setMatrixAt(i, zeroMat);
    }
    dropMesh.instanceMatrix.needsUpdate = true;

    function update(elapsedTime, dt) {
      uniforms.uTime.value = elapsedTime;
      const safeDt = Math.min(0.05, Math.max(0.0001, dt));

      for (let i = 0; i < MAX_DROPS; i++) {
        const d = drops[i];
        if (!d.active) {
          dropMesh.setMatrixAt(i, zeroMat);
          continue;
        }

        d.age += safeDt;
        d.vy -= 9.81 * safeDt;
        // Subtle air drag
        d.vx *= 1.0 - 0.35 * safeDt;
        d.vz *= 1.0 - 0.35 * safeDt;

        d.x += d.vx * safeDt;
        d.y += d.vy * safeDt;
        d.z += d.vz * safeDt;

        const groundY = Math.max(T.WATER_LEVEL, T.getTerrainHeight(d.x, d.z));

        if (d.y <= groundY) {
          d.active = false;
          dropMesh.setMatrixAt(i, zeroMat);

          // If it hit the waterhole surface (not dry bank) and is a primary mouth drop, spawn ripple + micro-splash!
          if (!d.isSplash && T.getTerrainHeight(d.x, d.z) < T.WATER_LEVEL - 0.02) {
            const impactStr = Math.min(1.0, 0.42 + d.radius * 18.0);
            addRipple(d.x, d.z, impactStr, 1.05, 25.0, 1.75, 4.2);

            // 3 tiny sparkling splash droplets bouncing up
            for (let s = 0; s < 3; s++) {
              const ang = (s / 3) * Math.PI * 2 + d.age * 11.3;
              const spd = 0.32 + (s % 2) * 0.18;
              emitDroplet(
                d.x,
                T.WATER_LEVEL + 0.015,
                d.z,
                Math.cos(ang) * spd,
                0.65 + (s % 2) * 0.25,
                Math.sin(ang) * spd,
                d.radius * 0.46,
                true
              );
            }
          }
          continue;
        }

        if (d.age > 2.5) {
          d.active = false;
          dropMesh.setMatrixAt(i, zeroMat);
          continue;
        }

        const speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy + d.vz * d.vz);
        const stretch = Math.min(2.6, 1.0 + speed * 0.26);
        const thin = 1.0 / Math.sqrt(stretch);

        dummy.position.set(d.x, d.y, d.z);
        if (speed > 0.05) {
          velDir.set(-d.vx / speed, -d.vy / speed, -d.vz / speed);
          dummy.quaternion.setFromUnitVectors(upAxis, velDir);
        } else {
          dummy.quaternion.identity();
        }
        dummy.scale.set(d.radius * thin, d.radius * stretch, d.radius * thin);
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);
      }

      dropMesh.instanceMatrix.needsUpdate = true;
    }

    return {
      waterMesh,
      addRipple,
      emitDroplet,
      update,
    };
  }

  global.SavannaWater = {
    createWaterSystem,
  };
})(window);
