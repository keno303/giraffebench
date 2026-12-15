(function () {
  const G = (window.GiraffeScene = window.GiraffeScene || {});

  const ADULT_SPEC = {
    isCalf: false,
    coatSeed: 104729,
    // Body dimensions (meters)
    standBodyY: 1.84,         // Natural standing leg bend reserve -> 0.000mm hoof sliding & grounding everywhere!
    torsoLen: 1.38,           // Distance from hip Z to shoulder Z
    hipZ: -0.68,
    shoulderZ: 0.70,
    hipX: 0.22,
    shoulderX: 0.24,
    hipY: -0.08,              // Relative to bodyRoot
    shoulderY: 0.02,          // Relative to bodyRoot (withers rise higher above)
    chestDepth: 0.68,
    chestWidth: 0.35,
    withersBoost: 0.44,       // Smooth high withers sloping cleanly down to lower croup
    rumpHeight: 0.12,
    bellyDrop: -0.28,
    // Neck (5 articulated bones)
    neckBaseY: 0.24,
    neckBaseZ: 0.68,
    neckLength: 1.88,
    neckBaseRx: 0.22,
    neckBaseRz: 0.29,
    neckTopRx: 0.095,
    neckTopRz: 0.125,
    neckRestPitch: 0.50,      // Radians forward from vertical (~61 deg upward)
    // Head
    headLen: 0.58,
    headWidth: 0.115,
    headHeight: 0.145,
    muzzleWidth: 0.056,
    muzzleHeight: 0.062,
    eyeRadius: 0.036,
    earLen: 0.22,
    earWidth: 0.072,
    ossiconeLen: 0.175,
    ossiconeRad: 0.024,
    // Foreleg segment lengths (sum ~ 2.02m, comfortable reach at shoulder ~1.98m)
    foreL0: 0.44,             // Shoulder -> Elbow
    foreL1: 0.72,             // Elbow -> Carpus (knee)
    foreL2: 0.68,             // Carpus -> Fetlock
    foreL3: 0.21,             // Fetlock -> Hoof sole
    // Hindleg segment lengths
    hindL0: 0.46,             // Hip -> Stifle
    hindL1: 0.70,             // Stifle -> Hock
    hindL2: 0.66,             // Hock -> Fetlock
    hindL3: 0.21,             // Fetlock -> Hoof sole
    legRadiusScale: 1.0,
    hoofSize: 0.088,
    tailLen: 0.86,
    maneHeight: 0.095,
  };

  // True giraffe calf proportions:
  // Gangly long legs, short compact torso, proportionally much shorter/thicker neck,
  // larger head, blunter muzzle, big eyes, large perky ears, soft tufted ossicones.
  const CALF_SPEC = {
    isCalf: true,
    coatSeed: 882377,
    standBodyY: 1.13,
    torsoLen: 0.68,
    hipZ: -0.34,
    shoulderZ: 0.34,
    hipX: 0.14,
    shoulderX: 0.15,
    hipY: -0.05,
    shoulderY: 0.01,
    chestDepth: 0.37,
    chestWidth: 0.21,
    withersBoost: 0.21,
    rumpHeight: 0.08,
    bellyDrop: -0.15,
    // Proportionally shorter, slightly sturdier neck
    neckBaseY: 0.14,
    neckBaseZ: 0.33,
    neckLength: 0.74,
    neckBaseRx: 0.125,
    neckBaseRz: 0.16,
    neckTopRx: 0.074,
    neckTopRz: 0.092,
    neckRestPitch: 0.42,
    // Proportionally larger head, blunter muzzle, big eyes & ears
    headLen: 0.35,
    headWidth: 0.088,
    headHeight: 0.112,
    muzzleWidth: 0.048,
    muzzleHeight: 0.054,
    eyeRadius: 0.029,
    earLen: 0.18,
    earWidth: 0.064,
    ossiconeLen: 0.092,
    ossiconeRad: 0.019,
    // Gangly long legs relative to short torso!
    foreL0: 0.28,
    foreL1: 0.45,
    foreL2: 0.44,
    foreL3: 0.14,
    hindL0: 0.29,
    hindL1: 0.44,
    hindL2: 0.43,
    hindL3: 0.14,
    legRadiusScale: 0.66,
    hoofSize: 0.058,
    tailLen: 0.46,
    maneHeight: 0.058,
  };

  // Helper: build a smooth lofted geometry from station descriptors
  // Each station: { center:[x,y,z], rx, ry, rz, axis:'z'|'y', uScale, vCoord, colorTint, skin:[i0,w0,i1,w1], profileFn }
  function buildLoftedGeometry(THREE, rings, radialSegs, closedCaps) {
    const numRings = rings.length;
    const vertsPerRing = radialSegs + 1;
    const positions = [];
    const uvs = [];
    const colors = [];
    const skinIndices = [];
    const skinWeights = [];
    const indices = [];

    for (let r = 0; r < numRings; r++) {
      const st = rings[r];
      const cx = st.cx;
      const cy = st.cy;
      const cz = st.cz;
      const axis = st.axis || 'y'; // 'z' for horizontal torso, 'y' for vertical neck/leg
      const v = st.v;
      const uRepeat = st.uRepeat || 1.0;

      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const theta = u * Math.PI * 2;
        const ct = Math.cos(theta);
        const stheta = Math.sin(theta);

        let lx = 0, ly = 0, lz = 0;
        let dorsalFactor = 0; // +1 dorsal, -1 ventral

        if (axis === 'z') {
          // Cross section in X-Y plane (theta=0 -> +X, theta=PI/2 -> +Y dorsal, theta=3PI/2 -> -Y ventral)
          let rx = st.rx;
          let ry = st.ry;
          // Subtle anatomical shaping: slightly narrower dorsal spine ridge, rounder belly
          if (stheta > 0 && st.dorsalPinch) {
            rx *= 1.0 - st.dorsalPinch * stheta * stheta;
          }
          if (stheta < 0 && st.ventralPinch) {
            rx *= 1.0 - st.ventralPinch * stheta * stheta;
          }
          lx = ct * rx;
          ly = stheta * ry;
          lz = 0;
          dorsalFactor = stheta;
        } else {
          // Cross section in X-Z plane (for vertical neck/legs; theta=0 -> +X, theta=PI/2 -> +Z front, theta=3PI/2 -> -Z back)
          let rx = st.rx;
          let rz = st.rz;
          if (stheta < 0 && st.backPinch) {
            rx *= 1.0 - st.backPinch * stheta * stheta;
          }
          lx = ct * rx;
          ly = 0;
          lz = stheta * rz;
          dorsalFactor = -stheta; // For neck, -Z is dorsal mane side, +Z is ventral throat
        }

        // Optional local tilt/orientation for transition rings (e.g., neck base)
        if (st.pitchX) {
          const cp = Math.cos(st.pitchX);
          const sp = Math.sin(st.pitchX);
          const ny = ly * cp - lz * sp;
          const nz = ly * sp + lz * cp;
          ly = ny;
          lz = nz;
        }

        positions.push(cx + lx, cy + ly, cz + lz);
        uvs.push(u * uRepeat, v);

        // Subtle vertex color shading: warmer/creamier ventral underside, richer dorsal
        const baseShade = st.shade !== undefined ? st.shade : 1.0;
        const pale = st.paleMix !== undefined ? st.paleMix : 0.0;
        const bellyBright = dorsalFactor < 0 ? -dorsalFactor * (st.bellyLight || 0.08) : 0;
        const cr = Math.min(1.0, baseShade * (1 - pale) + 1.02 * pale + bellyBright * 0.45);
        const cg = Math.min(1.0, baseShade * (1 - pale) + 0.96 * pale + bellyBright * 0.42);
        const cb = Math.min(1.0, baseShade * (1 - pale) + 0.84 * pale + bellyBright * 0.35);
        colors.push(cr, cg, cb);

        if (st.skin) {
          skinIndices.push(st.skin[0], st.skin[2], 0, 0);
          skinWeights.push(st.skin[1], st.skin[3], 0, 0);
        }
      }
    }

    for (let r = 0; r < numRings - 1; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = r * vertsPerRing + s;
        const b = a + 1;
        const c = (r + 1) * vertsPerRing + s;
        const d = c + 1;
        if (rings[r].flipWinding) {
          indices.push(a, b, c);
          indices.push(b, d, c);
        } else {
          indices.push(a, c, b);
          indices.push(b, c, d);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (skinIndices.length > 0) {
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    }
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Build seamless Torso mesh (attached to bodyRoot)
  function buildTorsoMesh(THREE, spec, coatMat) {
    const M = G.MathUtils;
    const rings = [];
    const L = spec.torsoLen;
    const backZ = spec.hipZ - L * 0.25;
    const frontZ = spec.shoulderZ + L * 0.26;
    const numStations = 20;

    for (let i = 0; i <= numStations; i++) {
      const t = i / numStations; // 0 = rump tip, 1 = chest/brisket front
      const z = M.lerp(backZ, frontZ, t);

      // Smooth rounded rump and full chest endcaps
      const capBack = M.smootherstep(0.0, 0.16, t);
      const capFront = M.smootherstep(1.0, 0.84, t);
      const env = Math.pow(capBack * capFront, 0.44);

      // Iconic giraffe sloping dorsal back: smooth straight-to-gently-convex slope
      // rising steadily from compact lower croup (t=0.14) up to broad high withers (t=0.80) — ZERO saddle dip!
      const slopeRise = M.lerp(0.08, 0.12 + spec.withersBoost, M.smootherstep(0.08, 0.82, t));
      const withersRound = Math.exp(-Math.pow((t - 0.78) / 0.24, 2)) * (spec.withersBoost * 0.24);
      const croupSoft = Math.exp(-Math.pow((t - 0.16) / 0.18, 2)) * spec.rumpHeight;
      const dorsalY = slopeRise + withersRound + croupSoft;

      // Ventral profile: tucked flank near hind legs (t~0.25) -> deep full ribcage & chest brisket (t~0.75)
      const chestDrop = Math.exp(-Math.pow((t - 0.72) / 0.30, 2)) * spec.bellyDrop;
      const bellyCurve = Math.sin(t * Math.PI) * (spec.bellyDrop * 0.52);
      const ventralY = M.lerp(-0.06, -0.15, t) + chestDrop + bellyCurve;

      const cy = 0.5 * (dorsalY + ventralY);
      const ry = Math.max(0.015, 0.5 * (dorsalY - ventralY) * env);

      // Lateral width: muscular rounded haunches (t~0.20) -> trim flank (t~0.44) -> full ribcage/shoulders (t~0.72)
      const haunchW = Math.exp(-Math.pow((t - 0.20) / 0.18, 2)) * 0.94;
      const ribW = Math.exp(-Math.pow((t - 0.68) / 0.30, 2)) * 1.06;
      const rx = Math.max(0.015, spec.chestWidth * (0.62 + 0.38 * Math.max(haunchW, ribW)) * env);

      rings.push({
        cx: 0,
        cy: cy,
        cz: z,
        rx: rx,
        ry: ry,
        axis: 'z',
        dorsalPinch: 0.24,
        ventralPinch: 0.18,
        uRepeat: 1.4,
        v: t * 1.25,
        bellyLight: 0.14,
        flipWinding: true,
      });
    }

    const geo = buildLoftedGeometry(THREE, rings, 20, true);
    const mesh = new THREE.Mesh(geo, coatMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Build seamless 6-bone SkinnedMesh Neck + dorsal Mane tufts attached to bones
  function buildSkinnedNeck(THREE, spec, coatMat, maneMat) {
    const M = G.MathUtils;
    const segCount = 5;
    const segLen = spec.neckLength / segCount;

    // Bone chain: neckBones[0] at base (inside chest/withers), neckBones[5] at atlas/head junction
    const neckBones = [];
    for (let i = 0; i <= segCount; i++) {
      const b = new THREE.Bone();
      b.position.set(0, i === 0 ? 0 : segLen, 0);
      if (i > 0) neckBones[i - 1].add(b);
      neckBones.push(b);
    }

    // Build lofted neck mesh from y = -0.22*segLen (tucked smoothly inside chest/withers!) to y = neckLength + 0.04
    const rings = [];
    const totalRings = 24;
    const yStart = -spec.neckBaseRz * 0.65;
    const yEnd = spec.neckLength + 0.03;

    for (let r = 0; r <= totalRings; r++) {
      const t = r / totalRings;
      const y = M.lerp(yStart, yEnd, t);
      const normY = M.clamp(y / spec.neckLength, 0, 1);

      // Smooth exponential-ish taper from thick muscular base into slender upper neck
      const baseFlare = Math.exp(-Math.pow(Math.max(0, t) / 0.18, 2)) * 0.34;
      const taper = Math.pow(1 - normY, 0.78);
      const rx = M.lerp(spec.neckTopRx, spec.neckBaseRx, taper) * (1 + baseFlare * 0.8);
      const rz = M.lerp(spec.neckTopRz, spec.neckBaseRz, taper) * (1 + baseFlare);

      // Smooth bone skinning weights along y
      const fBone = M.clamp(y / segLen, 0, segCount - 0.001);
      const b0 = Math.floor(fBone);
      const b1 = Math.min(segCount, b0 + 1);
      const w1 = M.smootherstep(0.0, 1.0, fBone - b0);
      const w0 = 1 - w1;

      rings.push({
        cx: 0,
        cy: y,
        cz: 0,
        rx: rx,
        rz: rz,
        axis: 'y',
        backPinch: 0.32, // Crisp dorsal ridge where mane grows
        uRepeat: 0.9,
        v: normY * 1.45,
        bellyLight: 0.09,
        skin: [b0, w0, b1, w1],
        flipWinding: false,
      });
    }

    const geo = buildLoftedGeometry(THREE, rings, 18, false);
    const skinnedMesh = new THREE.SkinnedMesh(geo, coatMat);
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;

    const skeleton = new THREE.Skeleton(neckBones);
    skinnedMesh.add(neckBones[0]);
    skinnedMesh.bind(skeleton);

    // Build stiff dark dorsal mane bristles along neckBones[0..4] (-Z is dorsal ridge of vertical neck)
    const tuftsPerSeg = 3;
    const tuftGeo = new THREE.ConeGeometry(spec.maneHeight * 0.24, spec.maneHeight, 5);
    tuftGeo.rotateX(-Math.PI / 2); // Point toward -Z (dorsal back of neck)

    for (let i = 0; i < segCount; i++) {
      for (let k = 0; k < tuftsPerSeg; k++) {
        const localFrac = (k + 0.5) / tuftsPerSeg;
        const globalFrac = (i + localFrac) / segCount;
        const rzAt = M.lerp(spec.neckBaseRz, spec.neckTopRz, Math.pow(globalFrac, 0.78));
        const tuft = new THREE.Mesh(tuftGeo, maneMat);
        tuft.position.set(0, localFrac * segLen, -rzAt * 0.88 - spec.maneHeight * 0.22);
        const hScale = 0.72 + 0.38 * Math.sin(globalFrac * Math.PI);
        tuft.scale.set(0.85, 1.55, hScale);
        tuft.castShadow = true;
        neckBones[i].add(tuft);
      }
    }

    return { skinnedMesh, neckBones };
  }

  // Build sculpted anatomical Head + Jaw + Eyes + Ears + Ossicones + MouthTip locator
  function buildHeadGroup(THREE, spec, coatMat, darkMat, paleMat, eyeMat, maneMat) {
    const M = G.MathUtils;
    const headGroup = new THREE.Group();

    // Lofted skull & muzzle along +Z (0 = back of skull behind ears, headLen = nose tip)
    const rings = [];
    const L = spec.headLen;
    const n = 16;

    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const z = M.lerp(-L * 0.22, L * 0.78, t);

      const capBack = M.smootherstep(0.0, 0.14, t);
      const capFront = M.smootherstep(1.0, 0.88, t);
      const env = Math.pow(capBack * capFront, 0.45);

      // Skull dome (t ~ 0.22), subtle forehead boss (t ~ 0.38), slender nasal bridge -> soft muzzle (t ~ 0.88)
      const cranium = Math.exp(-Math.pow((t - 0.22) / 0.20, 2));
      const cheek = Math.exp(-Math.pow((t - 0.34) / 0.18, 2));
      const muzzleSwell = Math.exp(-Math.pow((t - 0.86) / 0.14, 2)) * (spec.isCalf ? 0.26 : 0.18);

      const rx = Math.max(
        0.01,
        (M.lerp(spec.headWidth, spec.muzzleWidth, M.smootherstep(0.22, 0.85, t)) *
          (0.82 + 0.26 * cheek + muzzleSwell)) *
          env
      );
      const ry = Math.max(
        0.01,
        (M.lerp(spec.headHeight, spec.muzzleHeight, M.smootherstep(0.24, 0.82, t)) *
          (0.84 + 0.22 * cranium + muzzleSwell * 0.7)) *
          env
      );

      // Gentle downward nasal slope so head looks graceful and delicate
      const cy = M.lerp(0.03, -0.055, M.smootherstep(0.25, 0.92, t)) + cranium * 0.025;

      // Darken tip of muzzle slightly (giraffes have velvety dark grey-brown lips)
      const muzzleDark = M.smootherstep(0.76, 0.96, t) * 0.36;

      rings.push({
        cx: 0,
        cy: cy,
        cz: z,
        rx: rx,
        ry: ry,
        axis: 'z',
        dorsalPinch: 0.22,
        ventralPinch: 0.16,
        uRepeat: 0.75,
        v: t * 0.55,
        shade: 1.0 - muzzleDark,
        paleMix: M.smootherstep(0.55, 0.82, t) * 0.22 * (1 - muzzleDark),
        flipWinding: true,
      });
    }

    const skullGeo = buildLoftedGeometry(THREE, rings, 16, true);
    const skullMesh = new THREE.Mesh(skullGeo, coatMat);
    skullMesh.castShadow = true;
    skullMesh.receiveShadow = true;
    headGroup.add(skullMesh);

    // Velvety dark upper lip / nose pad
    const lipGeo = new THREE.SphereGeometry(spec.muzzleWidth * 0.92, 12, 10);
    lipGeo.scale(1.02, 0.78, 1.12);
    const lipMesh = new THREE.Mesh(lipGeo, darkMat);
    lipMesh.position.set(0, -0.056, L * 0.73);
    lipMesh.castShadow = true;
    headGroup.add(lipMesh);

    // Articulated lower jaw / chin (for subtle drinking/swallowing motion)
    const jawBone = new THREE.Group();
    jawBone.position.set(0, -spec.headHeight * 0.45, L * 0.18);
    const jawGeo = new THREE.SphereGeometry(spec.muzzleWidth * 0.76, 10, 8);
    jawGeo.scale(0.88, 0.56, 2.35);
    const jawMesh = new THREE.Mesh(jawGeo, paleMat);
    jawMesh.position.set(0, -0.018, L * 0.36);
    jawBone.add(jawMesh);
    headGroup.add(jawBone);

    // Nostrils (slit ovals on sides of dark muzzle)
    const nosGeo = new THREE.SphereGeometry(spec.muzzleWidth * 0.22, 8, 6);
    nosGeo.scale(0.5, 0.45, 1.4);
    for (const side of [-1, 1]) {
      const nos = new THREE.Mesh(nosGeo, eyeMat);
      nos.position.set(side * spec.muzzleWidth * 0.68, -0.042, L * 0.69);
      nos.rotation.y = side * 0.35;
      headGroup.add(nos);
    }

    // Large expressive eyes on sides of cranium with subtle brow & lid rims
    const eyeGeo = new THREE.SphereGeometry(spec.eyeRadius, 14, 12);
    const browGeo = new THREE.SphereGeometry(spec.eyeRadius * 1.18, 12, 8);
    browGeo.scale(0.85, 0.65, 1.25);

    for (const side of [-1, 1]) {
      const ex = side * spec.headWidth * 0.86;
      const ey = spec.headHeight * 0.26;
      const ez = L * 0.16;

      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(ex, ey, ez);
      headGroup.add(eye);

      const brow = new THREE.Mesh(browGeo, coatMat);
      brow.position.set(ex * 0.92, ey + spec.eyeRadius * 0.55, ez);
      headGroup.add(brow);
    }

    // Ossicones (two furry horn-like projections with dark tufted tips)
    const ossGeo = new THREE.CylinderGeometry(
      spec.ossiconeRad * 0.62,
      spec.ossiconeRad * 1.15,
      spec.ossiconeLen,
      10
    );
    const tuftGeo = new THREE.SphereGeometry(spec.ossiconeRad * 1.08, 10, 8);
    tuftGeo.scale(1.0, 1.25, 1.0);

    for (const side of [-1, 1]) {
      const ossPivot = new THREE.Group();
      ossPivot.position.set(side * spec.headWidth * 0.48, spec.headHeight * 0.86, L * 0.03);
      // Calf ossicones angle slightly more backward and outward
      ossPivot.rotation.z = -side * (spec.isCalf ? 0.18 : 0.11);
      ossPivot.rotation.x = spec.isCalf ? -0.32 : -0.14;

      const shaft = new THREE.Mesh(ossGeo, coatMat);
      shaft.position.y = spec.ossiconeLen * 0.5;
      shaft.castShadow = true;
      ossPivot.add(shaft);

      const tip = new THREE.Mesh(tuftGeo, maneMat);
      tip.position.y = spec.ossiconeLen + spec.ossiconeRad * 0.3;
      tip.castShadow = true;
      ossPivot.add(tip);

      headGroup.add(ossPivot);
    }

    // Subtle median forehead bump (stronger on adult)
    if (!spec.isCalf) {
      const bossGeo = new THREE.SphereGeometry(0.034, 10, 8);
      bossGeo.scale(0.85, 0.72, 1.35);
      const boss = new THREE.Mesh(bossGeo, coatMat);
      boss.position.set(0, spec.headHeight * 0.62, L * 0.28);
      headGroup.add(boss);
    }

    // Leaf-shaped sculpted Ears (pivoting independently!)
    const ears = [];
    for (const side of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * spec.headWidth * 0.82, spec.headHeight * 0.54, -L * 0.07);
      // Natural alert outward/slightly backward resting pose
      earPivot.rotation.set(-0.22, -side * 0.42, -side * 0.55);

      const outerGeo = new THREE.SphereGeometry(1, 12, 10);
      outerGeo.scale(spec.earWidth * 0.5, spec.earLen * 0.5, spec.earWidth * 0.22);
      const outer = new THREE.Mesh(outerGeo, coatMat);
      outer.position.y = spec.earLen * 0.46;
      outer.castShadow = true;
      earPivot.add(outer);

      const innerGeo = new THREE.SphereGeometry(1, 10, 8);
      innerGeo.scale(spec.earWidth * 0.34, spec.earLen * 0.38, spec.earWidth * 0.12);
      const inner = new THREE.Mesh(innerGeo, paleMat);
      inner.position.set(0, spec.earLen * 0.44, spec.earWidth * 0.14);
      earPivot.add(inner);

      headGroup.add(earPivot);
      ears.push(earPivot);
    }

    // Mouth tip locator (exact world position where lips touch water & water drips from)
    const mouthTip = new THREE.Object3D();
    mouthTip.position.set(0, -0.075, L * 0.78);
    headGroup.add(mouthTip);

    return {
      headGroup,
      jawBone,
      leftEar: ears[1],
      rightEar: ears[0],
      mouthTip,
    };
  }

  // Build seamless 4-bone SkinnedMesh Leg + sculpted Cloven Hoof
  function buildSkinnedLeg(THREE, spec, isFront, side, coatMat, hoofMat) {
    const M = G.MathUtils;
    const L0 = isFront ? spec.foreL0 : spec.hindL0;
    const L1 = isFront ? spec.foreL1 : spec.hindL1;
    const L2 = isFront ? spec.foreL2 : spec.hindL2;
    const L3 = isFront ? spec.foreL3 : spec.hindL3;
    const totalL = L0 + L1 + L2 + L3;

    // 5 bones in rest pose straight down along -Y:
    // b0 (shoulder/hip) -> b1 (elbow/stifle) -> b2 (carpus/hock) -> b3 (fetlock) -> b4 (hoof sole)
    const b0 = new THREE.Bone();
    const b1 = new THREE.Bone();
    b1.position.set(0, -L0, 0);
    const b2 = new THREE.Bone();
    b2.position.set(0, -L1, 0);
    const b3 = new THREE.Bone();
    b3.position.set(0, -L2, 0);
    const b4 = new THREE.Bone();
    b4.position.set(0, -L3, 0);

    b0.add(b1);
    b1.add(b2);
    b2.add(b3);
    b3.add(b4);
    const bones = [b0, b1, b2, b3, b4];

    // Radius profile along leg: smoothly domed top tucked cleanly INSIDE torso (zero flat rim!)
    // tapering organically through muscular upper limb -> crisp knee/hock -> slender pale cannon bone -> hoof!
    const s = spec.legRadiusScale;
    const kneeKnob = spec.isCalf ? 1.22 : 1.12;
    const upperExtra = isFront ? 1.02 : 1.10;
    const yStops = [
      { y: 0.14 * s, rx: 0.025 * s, rz: 0.035 * s, b0: 0, w0: 1, b1: 0, w1: 0 },
      { y: 0.08 * s, rx: 0.115 * s * upperExtra, rz: 0.165 * s * upperExtra, b0: 0, w0: 1, b1: 0, w1: 0 },
      { y: 0.0, rx: 0.148 * s * upperExtra, rz: 0.205 * s * upperExtra, b0: 0, w0: 1, b1: 0, w1: 0 },
      { y: -L0 * 0.55, rx: 0.120 * s * upperExtra, rz: 0.168 * s * upperExtra, b0: 0, w0: 0.85, b1: 1, w1: 0.15 },
      { y: -L0, rx: 0.094 * s, rz: 0.122 * s, b0: 0, w0: 0.42, b1: 1, w1: 0.58 },
      { y: -L0 - L1 * 0.45, rx: 0.072 * s, rz: 0.088 * s, b0: 1, w0: 0.92, b1: 2, w1: 0.08 },
      { y: -L0 - L1 * 0.88, rx: 0.064 * s, rz: 0.075 * s, b0: 1, w0: 0.72, b1: 2, w1: 0.28 },
      // Knee (carpus) / Hock joint bulge
      { y: -L0 - L1, rx: 0.068 * s * kneeKnob, rz: 0.082 * s * kneeKnob, b0: 1, w0: 0.48, b1: 2, w1: 0.52 },
      { y: -L0 - L1 - L2 * 0.15, rx: 0.050 * s, rz: 0.058 * s, b0: 2, w0: 0.88, b1: 1, w1: 0.12 },
      // Slender cannon bone (pale cream-tan stocking!)
      { y: -L0 - L1 - L2 * 0.55, rx: 0.044 * s, rz: 0.050 * s, b0: 2, w0: 1.0, b1: 3, w1: 0.0 },
      { y: -L0 - L1 - L2 * 0.90, rx: 0.047 * s, rz: 0.055 * s, b0: 2, w0: 0.75, b1: 3, w1: 0.25 },
      // Fetlock joint
      { y: -L0 - L1 - L2, rx: 0.054 * s * kneeKnob, rz: 0.064 * s * kneeKnob, b0: 2, w0: 0.45, b1: 3, w1: 0.55 },
      // Pastern tapering into hoof coronet
      { y: -L0 - L1 - L2 - L3 * 0.58, rx: 0.045 * s, rz: 0.053 * s, b0: 3, w0: 0.92, b1: 4, w1: 0.08 },
      { y: -L0 - L1 - L2 - L3 * 0.86, rx: 0.054 * s, rz: 0.066 * s, b0: 3, w0: 0.85, b1: 4, w1: 0.15 },
    ];

    // Map v strictly from 0 (shoulder/hip) to 1 (hoof) so legMap's pale lower-leg stocking aligns with knee/hock!
    const rings = yStops.map((st) => {
      const vNorm = M.clamp((0.08 * s - st.y) / (totalL + 0.08 * s), 0, 0.995);
      return {
        cx: 0,
        cy: st.y,
        cz: 0,
        rx: st.rx,
        rz: st.rz,
        axis: 'y',
        uRepeat: 0.65,
        v: vNorm,
        paleMix: 0.0,
        skin: [st.b0, st.w0, st.b1, st.w1],
        flipWinding: true,
      };
    });

    const geo = buildLoftedGeometry(THREE, rings, 14, false);
    const skinnedMesh = new THREE.SkinnedMesh(geo, coatMat);
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;

    const skeleton = new THREE.Skeleton(bones);
    skinnedMesh.add(b0);
    skinnedMesh.bind(skeleton);

    // Sculpted Cloven Hoof attached to b4 (hoof sole sits EXACTLY at local y = 0 of b4!)
    const hoofGroup = new THREE.Group();
    const hs = spec.hoofSize;
    const hoofH = L3 * 0.46;

    // Two distinct cloven toes (medial & lateral keratin wedges)
    const toeGeo = new THREE.CylinderGeometry(hs * 0.38, hs * 0.54, hoofH, 8);
    toeGeo.scale(0.85, 1.0, 1.45);
    for (const ts of [-1, 1]) {
      const toe = new THREE.Mesh(toeGeo, hoofMat);
      // Bottom of cylinder is at -hoofH/2 -> shifting up by +hoofH/2 puts sole dead-on y = 0!
      toe.position.set(ts * hs * 0.34, hoofH * 0.5, hs * 0.22);
      toe.rotation.y = ts * 0.08;
      toe.castShadow = true;
      toe.receiveShadow = true;
      hoofGroup.add(toe);
    }
    // Slight heel bulb behind toes
    const heelGeo = new THREE.SphereGeometry(hs * 0.58, 10, 8);
    heelGeo.scale(1.05, 0.65, 0.85);
    const heel = new THREE.Mesh(heelGeo, hoofMat);
    heel.position.set(0, hoofH * 0.42, -hs * 0.25);
    heel.castShadow = true;
    hoofGroup.add(heel);

    // b4 is placed at exact world hoofTarget, oriented flat to terrain normal!
    b4.add(hoofGroup);

    return {
      skinnedMesh,
      bones,
      hoofGroup,
      isFront,
      side,
      L0,
      L1,
      L2,
      L3,
      totalL,
    };
  }

  // Build articulated Tail with dark fluffy tufted switch at tip
  function buildTail(THREE, spec, coatMat, maneMat) {
    const segs = 4;
    const segLen = (spec.tailLen * 0.78) / segs;
    const tailBones = [];
    for (let i = 0; i <= segs; i++) {
      const b = new THREE.Bone();
      b.position.set(0, i === 0 ? 0 : -segLen, 0);
      if (i > 0) tailBones[i - 1].add(b);
      tailBones.push(b);
    }

    const rings = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const y = -t * spec.tailLen * 0.78;
      const r = (spec.isCalf ? 0.026 : 0.036) * (1 - 0.52 * t);
      const fb = Math.min(segs - 0.001, t * segs);
      const b0 = Math.floor(fb);
      const b1 = Math.min(segs, b0 + 1);
      const w1 = fb - b0;
      rings.push({
        cx: 0,
        cy: y,
        cz: 0,
        rx: r,
        rz: r,
        axis: 'y',
        uRepeat: 0.35,
        v: t * 0.4,
        skin: [b0, 1 - w1, b1, w1],
        flipWinding: true,
      });
    }

    const geo = buildLoftedGeometry(THREE, rings, 8, false);
    const skinnedMesh = new THREE.SkinnedMesh(geo, coatMat);
    skinnedMesh.castShadow = true;
    const skeleton = new THREE.Skeleton(tailBones);
    skinnedMesh.add(tailBones[0]);
    skinnedMesh.bind(skeleton);

    // Dark horsehair switch tuft at end of tail
    const tuftH = spec.tailLen * 0.28;
    const tuftGeo = new THREE.ConeGeometry(spec.isCalf ? 0.036 : 0.052, tuftH, 8);
    tuftGeo.rotateX(Math.PI); // Point downward
    const tuft = new THREE.Mesh(tuftGeo, maneMat);
    tuft.position.set(0, -tuftH * 0.42, 0);
    tuft.castShadow = true;
    tailBones[segs].add(tuft);

    return { skinnedMesh, tailBones };
  }

  // Reusable scratch vectors for zero-GC per-frame IK
  function createScratch(THREE) {
    return {
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      p2: new THREE.Vector3(),
      p3: new THREE.Vector3(),
      p4: new THREE.Vector3(),
      v0: new THREE.Vector3(),
      v1: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      pole: new THREE.Vector3(),
      axisX: new THREE.Vector3(),
      axisY: new THREE.Vector3(),
      axisZ: new THREE.Vector3(),
      mat4: new THREE.Matrix4(),
      invParentQ: new THREE.Quaternion(),
      worldQ: new THREE.Quaternion(),
      fwd: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      pasternDir: new THREE.Vector3(),
      hoofUp: new THREE.Vector3(),
    };
  }

  // Orient a bone whose rest segment goes along -Y so its -Y axis points along `dir`
  // and its +Z axis aligns as closely as possible with `refFwd`
  function setBoneWorldDir(bone, parentWorldQ, dir, refFwd, S) {
    S.axisY.copy(dir).normalize().negate(); // +Y points opposite to segment direction (-Y along segment)
    S.axisX.crossVectors(S.axisY, refFwd);
    if (S.axisX.lengthSq() < 1e-6) {
      S.axisX.set(1, 0, 0);
    } else {
      S.axisX.normalize();
    }
    S.axisZ.crossVectors(S.axisX, S.axisY).normalize();
    S.mat4.makeBasis(S.axisX, S.axisY, S.axisZ);
    S.worldQ.setFromRotationMatrix(S.mat4);
    S.invParentQ.copy(parentWorldQ).invert();
    bone.quaternion.copy(S.invParentQ).multiply(S.worldQ);
    // Return this bone's new world quaternion via S.worldQ
    return S.worldQ.clone();
  }

  function createGiraffe(THREE, isCalf) {
    const spec = isCalf ? CALF_SPEC : ADULT_SPEC;
    const { map, legMap, bumpMap } = G.Textures.createGiraffeCoatTextures(THREE, {
      seed: spec.coatSeed,
      isCalf: spec.isCalf,
      size: 512,
    });

    const coatMat = new THREE.MeshStandardMaterial({
      map: map,
      bumpMap: bumpMap,
      bumpScale: 0.015,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
    });

    const legCoatMat = new THREE.MeshStandardMaterial({
      map: legMap,
      bumpMap: bumpMap,
      bumpScale: 0.012,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
    });

    const maneMat = new THREE.MeshStandardMaterial({
      color: spec.isCalf ? 0x462916 : 0x2f1a0d,
      roughness: 0.94,
      metalness: 0.0,
    });

    const darkMat = new THREE.MeshStandardMaterial({
      color: spec.isCalf ? 0x4b3b30 : 0x3b2f27,
      roughness: 0.72,
      metalness: 0.0,
    });

    const paleMat = new THREE.MeshStandardMaterial({
      color: spec.isCalf ? 0xe7d4b3 : 0xdec8a2,
      roughness: 0.86,
      metalness: 0.0,
    });

    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x0b0806,
      roughness: 0.14,
      metalness: 0.05,
    });

    const hoofMat = new THREE.MeshStandardMaterial({
      color: 0x26201b,
      roughness: 0.56,
      metalness: 0.04,
    });

    // Top-level world group (position/yaw set by choreography, bodyGroup handles pitch/roll/bob)
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    // 1. Torso
    const torsoMesh = buildTorsoMesh(THREE, spec, coatMat);
    bodyGroup.add(torsoMesh);

    // 2. Seamless Skinned Neck + Mane
    const neckMount = new THREE.Group();
    neckMount.position.set(0, spec.neckBaseY, spec.neckBaseZ);
    bodyGroup.add(neckMount);

    const { skinnedMesh: neckMesh, neckBones } = buildSkinnedNeck(THREE, spec, coatMat, maneMat);
    neckMount.add(neckMesh);

    // 3. Sculpted Head attached to top neck bone
    const headParts = buildHeadGroup(THREE, spec, coatMat, darkMat, paleMat, eyeMat, maneMat);
    neckBones[neckBones.length - 1].add(headParts.headGroup);

    // 4. Tail attached at back of rump
    const tailMount = new THREE.Group();
    tailMount.position.set(0, spec.hipY + spec.rumpHeight * 0.55, spec.hipZ - spec.torsoLen * 0.22);
    bodyGroup.add(tailMount);
    const tailParts = buildTail(THREE, spec, coatMat, maneMat);
    tailMount.add(tailParts.skinnedMesh);

    // 5. Four Articulated Skinned Legs (LF, RF, LH, RH)
    // Mounted on root (world-aligned or body-mounted via shoulder/hip locators!)
    // Mounting leg SkinnedMeshes directly on `bodyGroup` at exact shoulder/hip offsets keeps
    // upper shoulder/haunch seamlessly locked to the torso!
    const legDefs = [
      { key: 'LF', isFront: true, side: 1, x: spec.shoulderX, y: spec.shoulderY, z: spec.shoulderZ },
      { key: 'RF', isFront: true, side: -1, x: -spec.shoulderX, y: spec.shoulderY, z: spec.shoulderZ },
      { key: 'LH', isFront: false, side: 1, x: spec.hipX, y: spec.hipY, z: spec.hipZ },
      { key: 'RH', isFront: false, side: -1, x: -spec.hipX, y: spec.hipY, z: spec.hipZ },
    ];

    const legs = {};
    for (const def of legDefs) {
      const mount = new THREE.Group();
      mount.position.set(def.x, def.y, def.z);
      bodyGroup.add(mount);
      const leg = buildSkinnedLeg(THREE, spec, def.isFront, def.side, legCoatMat, hoofMat);
      mount.add(leg.skinnedMesh);
      leg.mount = mount;
      leg.key = def.key;
      leg.localAnchor = new THREE.Vector3(def.x, def.y, def.z);
      legs[def.key] = leg;
    }

    const scratch = createScratch(THREE);

    // Solve exact 3-segment ungulate IK for one leg so hoof sole lands EXACTLY on targetWorldPos!
    // options: { hoofPitch, groundNormal, kneeBuckleExtra, splayPoleBias }
    function solveLegIK(legKey, targetWorldPos, options) {
      const leg = legs[legKey];
      const S = scratch;
      const opt = options || {};

      // Make sure bodyGroup world matrix is current
      leg.mount.updateWorldMatrix(true, false);
      leg.mount.getWorldPosition(S.p0); // World shoulder/hip pivot

      const parentQ = new THREE.Quaternion();
      leg.mount.getWorldQuaternion(parentQ);

      // Giraffe forward, right, up in world space
      S.fwd.set(0, 0, 1).applyQuaternion(parentQ).normalize();
      S.right.set(1, 0, 0).applyQuaternion(parentQ).normalize(); // +X = Left
      S.up.set(0, 1, 0).applyQuaternion(parentQ).normalize();

      // Target hoof sole position
      S.p4.copy(targetWorldPos);

      // Compute Fetlock (p3) above HoofSole (p4) along pastern direction
      // Real ungulate pastern angles slightly backward-upward (~16 deg from vertical)
      const hoofPitch = opt.hoofPitch || 0;
      const gNorm = opt.groundNormal;
      if (gNorm) {
        S.hoofUp.set(gNorm.x, gNorm.y, gNorm.z).normalize();
      } else {
        S.hoofUp.set(0, 1, 0);
      }

      // Pastern direction goes from p4 up to p3 (slightly toward -fwd so hoof projects slightly forward!)
      const pasternTilt = -0.26 + hoofPitch * 0.45;
      S.pasternDir
        .copy(S.hoofUp)
        .addScaledVector(S.fwd, pasternTilt)
        .normalize();
      S.p3.copy(S.p4).addScaledVector(S.pasternDir, leg.L3);

      // Compute Elbow (foreleg) or Stifle (hindleg) position p1 at exact distance L0 from p0
      // Foreleg: elbow hangs slightly backward (-0.34*fwd) and downward (-0.94*up), shifting slightly toward target
      // Hindleg: stifle projects slightly forward (+0.38*fwd) and downward (-0.92*up)
      S.v0.subVectors(S.p3, S.p0); // Vector from shoulder/hip to fetlock
      const totalDist = S.v0.length();
      const maxReach12 = leg.L1 + leg.L2 - 0.015;

      // Natural anatomical bias of upper segment (shoulder->elbow slightly back; hip->stifle gently forward)
      const biasFwd = leg.isFront ? -0.18 : 0.22;
      const biasOut = (opt.splayPoleBias || 0) * leg.side * 0.42;

      // Blend from anatomical hang toward direct reach when leg is stretched far
      const stretchRatio = G.MathUtils.clamp((totalDist - (leg.L0 + maxReach12) * 0.68) / ((leg.L0 + maxReach12) * 0.32), 0, 1);
      S.v1.copy(S.v0).normalize();
      S.v2
        .set(0, -1, 0)
        .addScaledVector(S.fwd, biasFwd)
        .addScaledVector(S.right, biasOut)
        .normalize();
      // Blend toward direct line to target so standing/crouching legs stay sleek and natural
      S.v2.lerp(S.v1, 0.46 + stretchRatio * 0.48).normalize();
      if (opt.kneeBuckleExtra) {
        // Pull elbow slightly higher/back during deep knee buckle so knee bends dramatically forward!
        S.v2.addScaledVector(S.fwd, -0.45 * opt.kneeBuckleExtra).normalize();
      }
      S.p1.copy(S.p0).addScaledVector(S.v2, leg.L0);

      // Guarantee dist(p1, p3) <= maxReach12 so 2-bone IK ALWAYS reaches p3 with zero error!
      S.v0.subVectors(S.p3, S.p1);
      let d13 = S.v0.length();
      if (d13 > maxReach12) {
        // Pull p1 closer along the line p0 -> p3 while keeping |p1 - p0| == L0
        const d03 = S.p3.distanceTo(S.p0);
        const maxTotal = leg.L0 + maxReach12;
        if (d03 >= maxTotal) {
          // Fully extended straight line (rare emergency clamp)
          S.v1.subVectors(S.p3, S.p0).normalize();
          S.p1.copy(S.p0).addScaledVector(S.v1, leg.L0);
          S.p3.copy(S.p1).addScaledVector(S.v1, maxReach12);
          S.p4.copy(S.p3).addScaledVector(S.pasternDir, -leg.L3);
          d13 = maxReach12;
        } else {
          // Law of cosines to find exact angle of p1 from p0->p3 so |p3 - p1| = maxReach12
          const cosA = G.MathUtils.clamp(
            (leg.L0 * leg.L0 + d03 * d03 - maxReach12 * maxReach12) / (2 * leg.L0 * d03),
            -1,
            1
          );
          const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
          S.v1.subVectors(S.p3, S.p0).normalize();
          // Perpendicular in anatomical direction
          S.v2.subVectors(S.p1, S.p0).addScaledVector(S.v1, -S.v2.dot(S.v1));
          if (S.v2.lengthSq() < 1e-6) S.v2.copy(S.fwd).multiplyScalar(leg.isFront ? -1 : 1);
          S.v2.normalize();
          S.p1
            .copy(S.p0)
            .addScaledVector(S.v1, leg.L0 * cosA)
            .addScaledVector(S.v2, leg.L0 * sinA);
          d13 = maxReach12;
        }
      }

      // Exact analytical 2-bone IK from p1 (Elbow/Stifle) to p3 (Fetlock) via p2 (Carpus/Hock)
      S.v0.subVectors(S.p3, S.p1);
      d13 = Math.max(0.05, S.v0.length());
      const minReach12 = Math.abs(leg.L1 - leg.L2) + 0.02;
      const dClamped = G.MathUtils.clamp(d13, minReach12, maxReach12);

      const cosAngle1 = G.MathUtils.clamp(
        (leg.L1 * leg.L1 + dClamped * dClamped - leg.L2 * leg.L2) / (2 * leg.L1 * dClamped),
        -1,
        1
      );
      const sinAngle1 = Math.sqrt(Math.max(0, 1 - cosAngle1 * cosAngle1));

      // Pole vector:
      // Foreleg carpus ("knee") bends FORWARD (+fwd), plus slight outward flare when splaying!
      // Hindleg hock bends BACKWARD (-fwd)!
      S.pole.copy(S.fwd).multiplyScalar(leg.isFront ? 1.0 : -1.0);
      if (leg.isFront && opt.splayPoleBias) {
        S.pole.addScaledVector(S.right, leg.side * opt.splayPoleBias * 0.45);
      }
      // Orthonormalize pole against v0 (axis from p1 to p3)
      S.v1.copy(S.v0).normalize();
      S.pole.addScaledVector(S.v1, -S.pole.dot(S.v1));
      if (S.pole.lengthSq() < 1e-6) {
        S.pole.copy(S.right).multiplyScalar(leg.side);
      } else {
        S.pole.normalize();
      }

      S.p2
        .copy(S.p1)
        .addScaledVector(S.v1, leg.L1 * cosAngle1)
        .addScaledVector(S.pole, leg.L1 * sinAngle1);

      // Apply exact bone rotations along p0 -> p1 -> p2 -> p3 -> p4
      const q0 = setBoneWorldDir(leg.bones[0], parentQ, S.v2.subVectors(S.p1, S.p0), S.fwd, S);
      const q1 = setBoneWorldDir(leg.bones[1], q0, S.v2.subVectors(S.p2, S.p1), S.fwd, S);
      const q2 = setBoneWorldDir(leg.bones[2], q1, S.v2.subVectors(S.p3, S.p2), S.fwd, S);
      const q3 = setBoneWorldDir(leg.bones[3], q2, S.v2.subVectors(S.p4, S.p3), S.fwd, S);

      // Orient hoof (b4) flat on terrain normal when planted, or pitched during swing!
      S.axisY.copy(S.hoofUp).normalize();
      // Apply swing pitch around local X (right)
      if (Math.abs(hoofPitch) > 1e-4) {
        S.axisY.addScaledVector(S.fwd, -Math.sin(hoofPitch)).normalize();
      }
      S.axisX.crossVectors(S.axisY, S.fwd);
      if (S.axisX.lengthSq() < 1e-6) S.axisX.copy(S.right);
      else S.axisX.normalize();
      S.axisZ.crossVectors(S.axisX, S.axisY).normalize();
      S.mat4.makeBasis(S.axisX, S.axisY, S.axisZ);
      S.worldQ.setFromRotationMatrix(S.mat4);
      S.invParentQ.copy(q3).invert();
      leg.bones[4].quaternion.copy(S.invParentQ).multiply(S.worldQ);

      return {
        kneePos: S.p2.clone(),
        hoofPos: S.p4.clone(),
      };
    }

    // Set smooth articulated neck & head pose
    // basePitch: angle forward from vertical (+X rotation pitches neck forward/down!)
    // curve: additional downward bend distributed along upper vertebrae
    // yaw: left/right neck turn
    // headPitch: pitch of head relative to neck tip (+X pitches nose down)
    // headYaw: left/right head look
    function setNeckAndHeadPose(params) {
      const basePitch = params.basePitch !== undefined ? params.basePitch : spec.neckRestPitch;
      const curve = params.curve || 0;
      const neckYaw = params.yaw || 0;
      const neckRoll = params.roll || 0;
      const headPitch = params.headPitch !== undefined ? params.headPitch : 0.72;
      const headYaw = params.headYaw || 0;
      const headRoll = params.headRoll || 0;
      const jawOpen = params.jawOpen || 0;
      const earSpread = params.earSpread || 0;
      const earSwivel = params.earSwivel || 0;

      // Distribute bend organically across 5 neck bones (base bends most, upper arch smoothly)
      const weights = [0.22, 0.24, 0.22, 0.18, 0.14];
      neckBones[0].rotation.set(basePitch + curve * weights[0], neckYaw * 0.25, neckRoll * 0.3);
      for (let i = 1; i < 5; i++) {
        neckBones[i].rotation.set(
          curve * weights[i],
          neckYaw * 0.18,
          neckRoll * 0.15
        );
      }

      headParts.headGroup.rotation.set(headPitch, headYaw, headRoll);
      headParts.jawBone.rotation.x = jawOpen;

      // Expressive ears
      headParts.leftEar.rotation.set(-0.22 + earSwivel * 0.25, -0.42 - earSwivel * 0.3, -0.55 - earSpread * 0.45);
      headParts.rightEar.rotation.set(-0.22 - earSwivel * 0.18, 0.42 + earSwivel * 0.3, 0.55 + earSpread * 0.45);
    }

    function setTailPose(swishPhase, liftAmount) {
      const baseLift = 0.18 + (liftAmount || 0) * 0.75;
      tailParts.tailBones[0].rotation.set(
        -baseLift,
        0,
        Math.sin(swishPhase) * 0.18
      );
      for (let i = 1; i < 4; i++) {
        tailParts.tailBones[i].rotation.set(
          -0.06 + (liftAmount || 0) * 0.12,
          0,
          Math.sin(swishPhase - i * 0.7) * (0.14 + i * 0.04)
        );
      }
    }

    function getMouthWorldPosition(outVec) {
      root.updateMatrixWorld(true);
      return headParts.mouthTip.getWorldPosition(outVec || new THREE.Vector3());
    }

    return {
      spec,
      root,
      bodyGroup,
      legs,
      neckBones,
      headParts,
      tailParts,
      solveLegIK,
      setNeckAndHeadPose,
      setTailPose,
      getMouthWorldPosition,
    };
  }

  G.Giraffe = {
    ADULT_SPEC,
    CALF_SPEC,
    createGiraffe,
  };
})();
