(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  const MAX_RIPPLES = 24;
  const MAX_DROPS = 110;

  function createWaterSystem(THREE, sunDir) {
    const T = G.Terrain;

    const width = 16.5;
    const height = 13.5;
    const geo = new THREE.PlaneGeometry(width, height, 128, 108);
    geo.rotateX(-Math.PI / 2);
    geo.translate(T.WATER_CENTER_X, T.WATER_LEVEL, T.WATER_CENTER_Z);

    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      depths[i] = T.WATER_LEVEL - T.getTerrainHeight(x, z);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

    const rippleUniforms = [];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      rippleUniforms.push(new THREE.Vector4(0, 0, -100, 0));
    }

    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uRipples: { value: rippleUniforms },
      uSkyZenith: { value: new THREE.Color(0x3f6e9e) },
      uSkyHorizon: { value: new THREE.Color(0xf4c47e) },
      uSunColor: { value: new THREE.Color(0xfff1cc) },
      uShallowColor: { value: new THREE.Color(0x5d472d) },
      uDeepColor: { value: new THREE.Color(0x233229) },
    };

    const vertexShader = `
      attribute float aDepth;
      uniform float uTime;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      varying vec3 vWorldPos;
      varying float vDepth;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float h = 0.0;

        // Subtle organic ambient breeze movement
        h += 0.002 * sin(wp.x * 1.9 + wp.z * 1.2 + uTime * 1.1) * cos(wp.z * 2.3 - wp.x * 0.9 - uTime * 0.9);

        // Dynamic expanding circular ripples
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < 4.8 && rp.w > 0.001) {
            float d = length(wp.xz - rp.xy);
            float speed = 1.25;
            float front = age * speed;
            float distFromFront = d - front;
            float env = exp(-distFromFront * distFromFront * 3.4) * exp(-age * 0.72) * exp(-d * 0.28);
            h += sin(distFromFront * 18.0) * env * rp.w * 0.036;
          }
        }

        float edgeMask = smoothstep(-0.01, 0.12, aDepth);
        wp.y += h * edgeMask;

        vWorldPos = wp.xyz;
        vDepth = aDepth;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `;

    const fragmentShader = `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;

      varying vec3 vWorldPos;
      varying float vDepth;

      // Smooth 2D hash & value noise for organic non-striped micro-ripples
      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float waterMicro(vec2 p, float t) {
        float n = 0.0;
        n += 0.55 * vnoise(p * 1.65 + vec2(t * 0.35, -t * 0.22));
        n += 0.30 * vnoise(p * 3.40 + vec2(-t * 0.45, t * 0.38));
        n += 0.15 * vnoise(p * 7.20 + vec2(t * 0.60, t * 0.50));
        return n;
      }

      void main() {
        if (vDepth < -0.012) discard;

        // Organic noise-based subtle breeze micro-normal (ZERO parallel stripes!)
        float eps = 0.04;
        float m0 = waterMicro(vWorldPos.xz, uTime);
        float mx = waterMicro(vWorldPos.xz + vec2(eps, 0.0), uTime);
        float mz = waterMicro(vWorldPos.xz + vec2(0.0, eps), uTime);
        float dhdx = (mx - m0) / eps * 0.032;
        float dhdz = (mz - m0) / eps * 0.032;

        // Crisp concentric circular ripples from mouth, hooves & water drips
        float rippleCrest = 0.0;
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          float age = uTime - rp.z;
          if (age > 0.0 && age < 4.8 && rp.w > 0.001) {
            vec2 delta = vWorldPos.xz - rp.xy;
            float d = length(delta) + 0.0001;
            float speed = 1.25;
            float front = age * speed;
            float diff = d - front;
            float ringEnv = exp(-diff * diff * 3.6) * exp(-age * 0.68) * exp(-d * 0.25);
            float k = 20.0;
            float deriv = (cos(diff * k) * k - sin(diff * k) * diff * 7.2) * ringEnv * rp.w * 0.042;
            vec2 dir = delta / d;
            dhdx += dir.x * deriv;
            dhdz += dir.y * deriv;
            rippleCrest += max(0.0, sin(diff * k)) * ringEnv * rp.w;
          }
        }

        float shoreDamp = smoothstep(0.0, 0.10, vDepth);
        vec3 N = normalize(vec3(-dhdx * shoreDamp, 1.0, -dhdz * shoreDamp));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        float ndotv = max(dot(N, V), 0.0);
        float fresnel = 0.05 + 0.95 * pow(1.0 - ndotv, 3.8);

        float skyGrad = clamp(pow(max(R.y, 0.0), 0.55), 0.0, 1.0);
        vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, skyGrad);
        float reflSun = max(dot(R, uSunDir), 0.0);
        skyRefl += uSunColor * pow(reflSun, 22.0) * 0.50;

        float depthFactor = smoothstep(0.02, 0.62, vDepth);
        vec3 waterBody = mix(uShallowColor, uDeepColor, depthFactor);

        vec3 H = normalize(uSunDir + V);
        float specTight = pow(max(dot(N, H), 0.0), 190.0) * 1.65;
        float specBroad = pow(max(dot(N, H), 0.0), 26.0) * 0.24;

        vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.84 + 0.14, 0.0, 0.92));
        col += uSunColor * (specTight + specBroad);

        // Luminous glint on expanding ripple rings so touch points read unmistakably!
        col += vec3(0.98, 0.93, 0.82) * clamp(rippleCrest * 0.28, 0.0, 0.34);

        float alpha = smoothstep(-0.004, 0.095, vDepth) * (0.74 + 0.24 * depthFactor + 0.14 * fresnel);
        alpha = clamp(alpha, 0.0, 0.96);

        gl_FragColor = vec4(col, alpha);
      }
    `;

    const waterMat = new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: vertexShader,
      fragmentShader: fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const waterMesh = new THREE.Mesh(geo, waterMat);
    waterMesh.renderOrder = 2;

    let nextRipple = 0;
    let currentTime = 0;

    function addRipple(x, z, strength) {
      if (T.getWaterDepth(x, z) < -0.08) return;
      rippleUniforms[nextRipple].set(x, z, currentTime, strength || 1.0);
      nextRipple = (nextRipple + 1) % MAX_RIPPLES;
    }

    // Glossy sunlit falling water droplets & splash beads
    const dropGeo = new THREE.SphereGeometry(0.019, 8, 6);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: 0x3b4e5a,
      emissiveIntensity: 0.28,
      roughness: 0.05,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
    });
    const dropMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
    dropMesh.frustumCulled = false;
    dropMesh.renderOrder = 3;

    const drops = [];
    for (let i = 0; i < MAX_DROPS; i++) {
      drops.push({
        active: false,
        isSplash: false,
        x: 0, y: -10, z: 0,
        vx: 0, vy: 0, vz: 0,
        size: 1,
        age: 0,
      });
    }

    const dummy = new THREE.Object3D();
    for (let i = 0; i < MAX_DROPS; i++) {
      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.updateMatrix();
      dropMesh.setMatrixAt(i, dummy.matrix);
    }
    dropMesh.instanceMatrix.needsUpdate = true;

    let dropCursor = 0;

    function spawnDrop(x, y, z, vx, vy, vz, size, isSplash) {
      const d = drops[dropCursor];
      dropCursor = (dropCursor + 1) % MAX_DROPS;
      d.active = true;
      d.isSplash = !!isSplash;
      d.x = x;
      d.y = y;
      d.z = z;
      d.vx = vx || 0;
      d.vy = vy || 0;
      d.vz = vz || 0;
      d.size = size || 1.0;
      d.age = 0;
    }

    function update(simTime, dt) {
      currentTime = simTime;
      uniforms.uTime.value = simTime;

      const step = Math.min(dt, 0.05);
      for (let i = 0; i < MAX_DROPS; i++) {
        const d = drops[i];
        if (!d.active) {
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.0001, 0.0001, 0.0001);
          dummy.updateMatrix();
          dropMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }

        d.age += step;
        d.vy -= 9.81 * step;
        d.x += d.vx * step;
        d.y += d.vy * step;
        d.z += d.vz * step;

        const groundY = T.getTerrainHeight(d.x, d.z);
        const overWater = groundY < T.WATER_LEVEL;
        const hitY = overWater ? T.WATER_LEVEL : groundY;

        if (d.y <= hitY || d.age > 2.2) {
          if (overWater && !d.isSplash && d.y <= T.WATER_LEVEL + 0.03) {
            addRipple(d.x, d.z, 0.85 * d.size);
            for (let k = 0; k < 2; k++) {
              const ang = (i * 2.1 + k * 3.14) % 6.28;
              spawnDrop(
                d.x,
                T.WATER_LEVEL + 0.02,
                d.z,
                Math.cos(ang) * 0.34,
                0.78 + k * 0.28,
                Math.sin(ang) * 0.34,
                0.55,
                true
              );
            }
          }
          d.active = false;
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.0001, 0.0001, 0.0001);
        } else {
          const stretch = 1.1 + Math.min(2.8, Math.abs(d.vy) * 0.42);
          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(d.size * 0.72, d.size * stretch, d.size * 0.72);
        }
        dummy.updateMatrix();
        dropMesh.setMatrixAt(i, dummy.matrix);
      }
      dropMesh.instanceMatrix.needsUpdate = true;
    }

    const group = new THREE.Group();
    group.add(waterMesh);
    group.add(dropMesh);

    return {
      group,
      waterMesh,
      dropMesh,
      addRipple,
      spawnDrop,
      update,
    };
  }

  G.Water = {
    createWaterSystem,
  };
})();
