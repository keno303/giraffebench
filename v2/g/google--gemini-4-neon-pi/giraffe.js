// Anatomically plausible procedural SkinnedMesh Giraffe (distinct adult & calf proportions) + analytical 3-segment leg IK
(function (global) {
  'use strict';

  const _vA = new THREE.Vector3();
  const _vB = new THREE.Vector3();
  const _vC = new THREE.Vector3();
  const _vD = new THREE.Vector3();
  const _vE = new THREE.Vector3();
  const _vF = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  const _qParent = new THREE.Quaternion();
  const _qWorld = new THREE.Quaternion();
  const _qTmp = new THREE.Quaternion();

  /**
   * Builds anatomical configuration for either Adult Female or Calf (genuinely different proportions).
   */
  function getGiraffeProfile(isCalf) {
    if (!isCalf) {
      return {
        isCalf: false,
        // Pelvis/hips & shoulders in resting stance above ground (y=0)
        hipY: 2.00,
        withersY: 2.66,
        shoulderY: 2.20,
        pelvisZ: -0.56,
        shoulderZ: 0.58,
        hipX: 0.21,
        shoulderX: 0.23,
        bodyLenBack: 0.80,
        bodyLenFront: 0.90,
        chestRx: 0.34,
        chestRy: 0.50,
        bellyRx: 0.33,
        bellyRy: 0.38,
        rumpRx: 0.31,
        rumpRy: 0.33,
        // Neck (long, graceful, 6 bones)
        neckBaseY: 2.34,
        neckBaseZ: 0.62,
        neckLen: 1.88,
        neckRestAngle: 0.96, // radians from horizontal (~55 deg)
        neckBaseRx: 0.21,
        neckBaseRy: 0.29,
        neckTopRx: 0.095,
        neckTopRy: 0.125,
        // Head (refined narrow triangular skull)
        headLen: 0.64,
        headRx: 0.115,
        headRy: 0.132,
        muzzleRx: 0.052,
        muzzleRy: 0.056,
        eyeRadius: 0.036,
        earLen: 0.22,
        earWidth: 0.085,
        ossiconeLen: 0.17,
        ossiconeRad: 0.023,
        maneHeight: 0.085,
        // Front leg segments (Shoulder -> Elbow -> Carpus -> Fetlock -> Ground)
        frontL1: 0.44, // humerus
        frontL2: 0.78, // forearm/radius
        frontL3: 0.76, // cannon/metacarpus
        frontPastern: 0.21,
        frontRadii: [0.165, 0.115, 0.072, 0.054, 0.056, 0.044],
        // Hind leg segments (Hip -> Stifle -> Hock -> Fetlock -> Ground)
        hindL1: 0.48, // femur
        hindL2: 0.72, // tibia
        hindL3: 0.72, // cannon/metatarsus
        hindPastern: 0.20,
        hindRadii: [0.185, 0.125, 0.078, 0.054, 0.056, 0.044],
        hoofSize: 0.078,
        knobbyScale: 1.0,
        tailLen: 0.90,
        tailBaseR: 0.036,
        tasselLen: 0.34,
      };
    }

    // CALF: distinctly juvenile/neotenous anatomy (NOT a scaled-down adult!)
    // - Proportionally MUCH shorter neck relative to legs
    // - Extra-tall spindly stilt-like legs with knobbier knees & fetlocks
    // - Shorter, plumper, less-sloped torso
    // - Proportionally larger head, steeper forehead, shorter blunt muzzle, HUGE eyes, big perky ears
    // - Short fuzzy tufted ossicones
    return {
      isCalf: true,
      hipY: 1.18,
      withersY: 1.38,
      shoulderY: 1.24,
      pelvisZ: -0.31,
      shoulderZ: 0.31,
      hipX: 0.135,
      shoulderX: 0.145,
      bodyLenBack: 0.44,
      bodyLenFront: 0.48,
      chestRx: 0.205,
      chestRy: 0.275,
      bellyRx: 0.215,
      bellyRy: 0.255,
      rumpRx: 0.195,
      rumpRy: 0.22,
      // Much shorter neck proportionally!
      neckBaseY: 1.26,
      neckBaseZ: 0.33,
      neckLen: 0.72,
      neckRestAngle: 1.06, // slightly steeper curious calf posture (~61 deg)
      neckBaseRx: 0.125,
      neckBaseRy: 0.165,
      neckTopRx: 0.072,
      neckTopRy: 0.092,
      // Proportionally larger cute calf head & huge eyes
      headLen: 0.41,
      headRx: 0.096,
      headRy: 0.112,
      muzzleRx: 0.046,
      muzzleRy: 0.050,
      eyeRadius: 0.031,
      earLen: 0.185,
      earWidth: 0.074,
      ossiconeLen: 0.082,
      ossiconeRad: 0.019,
      maneHeight: 0.048,
      // Tall gangly calf legs
      frontL1: 0.24,
      frontL2: 0.44,
      frontL3: 0.44,
      frontPastern: 0.15,
      frontRadii: [0.098, 0.068, 0.050, 0.033, 0.040, 0.030],
      hindL1: 0.28,
      hindL2: 0.42,
      hindL3: 0.42,
      hindPastern: 0.145,
      hindRadii: [0.110, 0.074, 0.052, 0.033, 0.040, 0.030],
      hoofSize: 0.048,
      knobbyScale: 1.24,
      tailLen: 0.46,
      tailBaseR: 0.024,
      tasselLen: 0.18,
    };
  }

  /**
   * Helper class to accumulate lofted skinned geometry rings into one unified BufferGeometry.
   */
  function SkinnedGeometryBuilder() {
    this.positions = [];
    this.uvs = [];
    this.skinIndices = [];
    this.skinWeights = [];
    this.indices = [];
  }

  SkinnedGeometryBuilder.prototype.addLoft = function (rings, closeStart, closeEnd) {
    // Each ring: { pts: [{x,y,z, u, v}], boneA, boneB, weightB }
    const radSegs = rings[0].pts.length;
    const baseVertex = this.positions.length / 3;

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const wB = Math.max(0, Math.min(1, ring.weightB || 0));
      const wA = 1.0 - wB;
      const bA = ring.boneA;
      const bB = ring.boneB !== undefined ? ring.boneB : bA;

      for (let i = 0; i < radSegs; i++) {
        const pt = ring.pts[i];
        this.positions.push(pt.x, pt.y, pt.z);
        this.uvs.push(pt.u, pt.v);
        this.skinIndices.push(bA, bB, 0, 0);
        this.skinWeights.push(wA, wB, 0, 0);
      }
      // Duplicate seam vertex (i = radSegs) with u = 1.0 so UV wraps seamlessly without stripe
      const pt0 = ring.pts[0];
      this.positions.push(pt0.x, pt0.y, pt0.z);
      this.uvs.push(1.0, pt0.v);
      this.skinIndices.push(bA, bB, 0, 0);
      this.skinWeights.push(wA, wB, 0, 0);
    }

    const stride = radSegs + 1;
    for (let r = 0; r < rings.length - 1; r++) {
      const rowA = baseVertex + r * stride;
      const rowB = baseVertex + (r + 1) * stride;
      for (let i = 0; i < radSegs; i++) {
        const a = rowA + i;
        const b = rowA + i + 1;
        const c = rowB + i;
        const d = rowB + i + 1;
        // Outward-facing winding (check ring angle direction!)
        this.indices.push(a, c, b);
        this.indices.push(b, c, d);
      }
    }

    if (closeStart) {
      const r0 = rings[0];
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < radSegs; i++) {
        cx += r0.pts[i].x;
        cy += r0.pts[i].y;
        cz += r0.pts[i].z;
      }
      cx /= radSegs;
      cy /= radSegs;
      cz /= radSegs;
      const cIdx = this.positions.length / 3;
      this.positions.push(cx, cy, cz);
      this.uvs.push(0.5, r0.pts[0].v);
      const wB = r0.weightB || 0;
      this.skinIndices.push(r0.boneA, r0.boneB !== undefined ? r0.boneB : r0.boneA, 0, 0);
      this.skinWeights.push(1 - wB, wB, 0, 0);
      for (let i = 0; i < radSegs; i++) {
        this.indices.push(cIdx, baseVertex + i, baseVertex + i + 1);
      }
    }

    if (closeEnd) {
      const rLast = rings[rings.length - 1];
      const rowLast = baseVertex + (rings.length - 1) * stride;
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < radSegs; i++) {
        cx += rLast.pts[i].x;
        cy += rLast.pts[i].y;
        cz += rLast.pts[i].z;
      }
      cx /= radSegs;
      cy /= radSegs;
      cz /= radSegs;
      const cIdx = this.positions.length / 3;
      this.positions.push(cx, cy, cz);
      this.uvs.push(0.5, rLast.pts[0].v);
      const wB = rLast.weightB || 0;
      this.skinIndices.push(rLast.boneA, rLast.boneB !== undefined ? rLast.boneB : rLast.boneA, 0, 0);
      this.skinWeights.push(1 - wB, wB, 0, 0);
      for (let i = 0; i < radSegs; i++) {
        this.indices.push(cIdx, rowLast + i + 1, rowLast + i);
      }
    }
  };

  SkinnedGeometryBuilder.prototype.build = function () {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeights, 4));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    return geo;
  };

  /**
   * Builds a cross-section ring in a frame defined by center, right (+X), up (+Y), forward (+Z)
   * such that winding (a, c, b) faces OUTWARD as ring progresses along +forward!
   */
  function makeRing(center, right, up, radSegs, rx, ry, vCoord, shapeFn) {
    const pts = [];
    for (let i = 0; i < radSegs; i++) {
      const u = i / radSegs;
      const ang = u * Math.PI * 2;
      // Right-hand rule: cos(ang)*right + sin(ang)*up gives CCW when looking along -forward,
      // Wait: let's verify outward normal!
      // Ring goes from r to r+1 along +forward (c = a + forward).
      // Edge (c - a) = +forward.
      // Edge (b - a) = tangent as ang increases = -sin(ang)*right + cos(ang)*up.
      // Cross((c - a), (b - a)) = forward x (-sin*right + cos*up)
      // Since right x up = forward -> forward x right = up, forward x up = -right!
      // So Cross = -sin*up - cos*right = -(cos*right + sin*up) -> INWARD!
      // Therefore using ang = -u * 2*PI makes tangent = +sin*right - cos*up,
      // and Cross = +sin*up + cos*right = OUTWARD!
      const a = -ang;
      let lx = Math.cos(a) * rx;
      let ly = Math.sin(a) * ry;
      if (shapeFn) {
        const mod = shapeFn(a, lx, ly);
        lx = mod[0];
        ly = mod[1];
      }
      pts.push({
        x: center.x + right.x * lx + up.x * ly,
        y: center.y + right.y * lx + up.y * ly,
        z: center.z + right.z * lx + up.z * ly,
        u: u,
        v: vCoord,
      });
    }
    return pts;
  }

  /**
   * Creates a realistic sculpted cloven giraffe hoof mesh (sole at y=0, ankle at y=+h).
   */
  function createHoofMesh(size, mat) {
    const group = new THREE.Group();
    const h = size * 1.15;

    // Two distinct cloven toes side-by-side
    for (const side of [-1, 1]) {
      const toeGeo = new THREE.CylinderGeometry(size * 0.36, size * 0.46, h, 10, 2);
      const pos = toeGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        const y = pos.getY(i);
        let z = pos.getZ(i);
        // Flatten inner cleft face and elongate slightly forward
        if (side * x < 0) x *= 0.42;
        if (z > 0) z *= 1.38;
        // Slope front wall forward slightly toward sole
        const t = (h * 0.5 - y) / h; // 0 at top, 1 at sole
        z += t * size * 0.32;
        pos.setXYZ(i, x, y + h * 0.5, z);
      }
      toeGeo.computeVertexNormals();
      const toe = new THREE.Mesh(toeGeo, mat);
      toe.position.x = side * size * 0.25;
      toe.castShadow = true;
      toe.receiveShadow = true;
      group.add(toe);
    }

    // Subtle dark coronet band at top of hoof
    const bandGeo = new THREE.CylinderGeometry(size * 0.52, size * 0.56, h * 0.24, 12);
    const band = new THREE.Mesh(bandGeo, mat);
    band.position.set(0, h * 0.96, size * 0.06);
    group.add(band);

    return group;
  }

  /**
   * Creates a sculpted leaf-shaped giraffe ear (outer coat + soft pale inner conch).
   */
  function createEarMesh(len, width, outerMat, innerMat) {
    const group = new THREE.Group();
    const segsU = 10;
    const segsV = 10;
    const geo = new THREE.PlaneGeometry(width, len, segsU, segsV);
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, y / len)); // 0 base -> 1 tip
      // Leaf outline: narrow base, broad middle, pointed tip
      const leafW = Math.sin(Math.pow(t, 0.72) * Math.PI) * 1.15 + (1 - t) * 0.15;
      const nx = x * leafW;
      // Cup curvature (concave forward)
      const normX = nx / (width * 0.6 + 1e-4);
      const cupZ = -Math.cos(Math.min(1.4, Math.abs(normX)) * 1.05) * width * 0.38 * Math.sin(t * Math.PI);
      pos.setXYZ(i, nx, y, cupZ);
    }
    geo.computeVertexNormals();

    const outer = new THREE.Mesh(geo, outerMat);
    outer.castShadow = true;
    group.add(outer);

    const innerGeo = geo.clone();
    innerGeo.scale(0.82, 0.88, 0.85);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.set(0, len * 0.05, 0.004);
    group.add(inner);

    return group;
  }

  /**
   * Creates a giraffe ossicone (skin-covered horn topped with dark fuzzy hair tuft).
   */
  function createOssiconeMesh(len, rad, coatMat, tuftMat, isCalf) {
    const group = new THREE.Group();
    const shaftGeo = new THREE.CylinderGeometry(rad * 0.75, rad * 1.18, len, 10);
    shaftGeo.translate(0, len * 0.5, 0);
    const shaft = new THREE.Mesh(shaftGeo, coatMat);
    shaft.castShadow = true;
    group.add(shaft);

    // Dark fuzzy hair tuft cap
    const tuftGeo = new THREE.SphereGeometry(rad * (isCalf ? 1.55 : 1.25), 10, 8);
    tuftGeo.scale(1.0, isCalf ? 1.35 : 1.15, 1.0);
    const tuft = new THREE.Mesh(tuftGeo, tuftMat);
    tuft.position.y = len * 0.98;
    tuft.castShadow = true;
    group.add(tuft);

    return group;
  }

  /**
   * Builds the full articulated SkinnedMesh Giraffe with analytical 3-segment IK solver.
   */
  function createGiraffe(options) {
    const isCalf = !!options.isCalf;
    const coatSeed = options.coatSeed || (isCalf ? 777 : 101);
    const P = getGiraffeProfile(isCalf);

    // Procedural unique coat PBR textures
    const coatTex = global.SceneTextures.createGiraffeCoatTextures({
      size: 1024,
      seed: coatSeed,
      isCalf: isCalf,
    });
    const coatMat = new THREE.MeshStandardMaterial({
      map: coatTex.map,
      bumpMap: coatTex.bumpMap,
      bumpScale: isCalf ? 0.018 : 0.014,
      roughness: 0.84,
      metalness: 0.02,
    });
    const coatRigidMat = new THREE.MeshStandardMaterial({
      map: coatTex.map,
      bumpMap: coatTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const earInnerMat = new THREE.MeshStandardMaterial({
      color: isCalf ? 0xd9b99b : 0xc9a888,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const darkHairMat = new THREE.MeshStandardMaterial({
      color: isCalf ? 0x3b2514 : 0x26160b,
      roughness: 0.94,
      metalness: 0.02,
    });
    const maneSkinnedMat = new THREE.MeshStandardMaterial({
      color: isCalf ? 0x4b2f18 : 0x2f1b0d,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const hoofMat = new THREE.MeshStandardMaterial({
      color: 0x231d19,
      roughness: 0.52,
      metalness: 0.08,
    });
    const eyeTex = global.SceneTextures.createEyeTexture();
    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: eyeTex,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    // =========================================================================
    // 1. SKELETON & BONE HIERARCHY (in bind/rest pose, standing at origin y=0)
    // =========================================================================
    const bones = [];
    function addBone(name, parent, x, y, z) {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      const idx = bones.length;
      bones.push(b);
      return { bone: b, idx };
    }

    // Root sits at pelvis center in rest pose
    const rootPos = new THREE.Vector3(0, P.hipY, P.pelvisZ);
    const rootB = addBone('pelvis', null, rootPos.x, rootPos.y, rootPos.z);

    // Mid-spine & Chest (sloping upward from pelvis to shoulders/withers!)
    const midSpinePos = new THREE.Vector3(
      0,
      (P.hipY + P.shoulderY) * 0.5 + 0.06,
      (P.pelvisZ + P.shoulderZ) * 0.5
    );
    const chestPos = new THREE.Vector3(0, P.shoulderY, P.shoulderZ);

    const spineB = addBone(
      'spine',
      rootB.bone,
      midSpinePos.x - rootPos.x,
      midSpinePos.y - rootPos.y,
      midSpinePos.z - rootPos.z
    );
    const chestB = addBone(
      'chest',
      spineB.bone,
      chestPos.x - midSpinePos.x,
      chestPos.y - midSpinePos.y,
      chestPos.z - midSpinePos.z
    );

    // 6-bone articulated neck chain
    const NECK_SEGS = 6;
    const neckBones = [];
    const neckJointWorld = [];
    const neckSegLen = P.neckLen / NECK_SEGS;
    const neckDirY = Math.sin(P.neckRestAngle);
    const neckDirZ = Math.cos(P.neckRestAngle);

    let prevBone = chestB.bone;
    let prevPos = chestPos.clone();
    for (let i = 0; i < NECK_SEGS; i++) {
      const wp = new THREE.Vector3(
        0,
        P.neckBaseY + neckDirY * neckSegLen * i,
        P.neckBaseZ + neckDirZ * neckSegLen * i
      );
      const nb = addBone('neck' + i, prevBone, wp.x - prevPos.x, wp.y - prevPos.y, wp.z - prevPos.z);
      neckBones.push(nb);
      neckJointWorld.push(wp);
      prevBone = nb.bone;
      prevPos = wp;
    }

    // Head bone at top of neck
    const headBasePos = new THREE.Vector3(
      0,
      P.neckBaseY + neckDirY * P.neckLen,
      P.neckBaseZ + neckDirZ * P.neckLen
    );
    const headB = addBone(
      'head',
      prevBone,
      headBasePos.x - prevPos.x,
      headBasePos.y - prevPos.y,
      headBasePos.z - prevPos.z
    );

    // Jaw bone (child of head, articulates when mother drinks!)
    const jawB = addBone('jaw', headB.bone, 0, -P.headRy * 0.42, P.headLen * 0.14);

    // Ear bones (children of head)
    const earLB = addBone('earL', headB.bone, P.headRx * 0.78, P.headRy * 0.62, -P.headLen * 0.06);
    const earRB = addBone('earR', headB.bone, -P.headRx * 0.78, P.headRy * 0.62, -P.headLen * 0.06);

    // 4-bone Tail chain (child of pelvis)
    const TAIL_SEGS = 4;
    const tailBones = [];
    const tailWorld = [];
    const tailSegLen = P.tailLen / TAIL_SEGS;
    const tailStart = new THREE.Vector3(0, P.hipY - 0.02, -P.bodyLenBack + 0.06);
    prevBone = rootB.bone;
    prevPos = rootPos.clone();
    for (let i = 0; i < TAIL_SEGS; i++) {
      const tp = new THREE.Vector3(0, tailStart.y - i * tailSegLen, tailStart.z - (i === 0 ? 0 : 0.04));
      const tb = addBone('tail' + i, prevBone, tp.x - prevPos.x, tp.y - prevPos.y, tp.z - prevPos.z);
      tailBones.push(tb);
      tailWorld.push(tp);
      prevBone = tb.bone;
      prevPos = tp;
    }

    // 4 Leg skeletal chains (each straight down along -Y in bind pose so IK basis is crystal-clean!)
    function buildLegBones(name, parentEntry, parentWorld, socketWorld, L1, L2, L3, Lp) {
      const bUpper = addBone(
        name + '_upper',
        parentEntry.bone,
        socketWorld.x - parentWorld.x,
        socketWorld.y - parentWorld.y,
        socketWorld.z - parentWorld.z
      );
      const bLower = addBone(name + '_lower', bUpper.bone, 0, -L1, 0);
      const bCannon = addBone(name + '_cannon', bLower.bone, 0, -L2, 0);
      const bFetlock = addBone(name + '_fetlock', bCannon.bone, 0, -L3, 0);
      const bHoof = addBone(name + '_hoof', bFetlock.bone, 0, -Lp, 0);
      return {
        name,
        socketWorld: socketWorld.clone(),
        socketLocalToParent: new THREE.Vector3(
          socketWorld.x - parentWorld.x,
          socketWorld.y - parentWorld.y,
          socketWorld.z - parentWorld.z
        ),
        L1,
        L2,
        L3,
        Lp,
        bUpper,
        bLower,
        bCannon,
        bFetlock,
        bHoof,
      };
    }

    const legFL = buildLegBones(
      'FL',
      chestB,
      chestPos,
      new THREE.Vector3(P.shoulderX, P.shoulderY, P.shoulderZ),
      P.frontL1,
      P.frontL2,
      P.frontL3,
      P.frontPastern
    );
    const legFR = buildLegBones(
      'FR',
      chestB,
      chestPos,
      new THREE.Vector3(-P.shoulderX, P.shoulderY, P.shoulderZ),
      P.frontL1,
      P.frontL2,
      P.frontL3,
      P.frontPastern
    );
    const legBL = buildLegBones(
      'BL',
      rootB,
      rootPos,
      new THREE.Vector3(P.hipX, P.hipY - 0.04, P.pelvisZ),
      P.hindL1,
      P.hindL2,
      P.hindL3,
      P.hindPastern
    );
    const legBR = buildLegBones(
      'BR',
      rootB,
      rootPos,
      new THREE.Vector3(-P.hipX, P.hipY - 0.04, P.pelvisZ),
      P.hindL1,
      P.hindL2,
      P.hindL3,
      P.hindPastern
    );

    const legs = { FL: legFL, FR: legFR, BL: legBL, BR: legBR };

    // =========================================================================
    // 2. CONTINUOUS ORGANIC SKINNED MESH GEOMETRY
    // =========================================================================
    const builder = new SkinnedGeometryBuilder();
    const RAD_BODY = 26;

    // 2A. TORSO (smooth high-res organic loft from rump -> hip -> flank -> deep chest/withers -> brisket front)
    const rawTorsoStations = [
      // [zFrac (-1=back .. +1=front), yCenter, rx, ry, vUV, boneA, boneB, wB, withersBump, bellyLift]
      [-1.00, P.hipY - 0.10, P.rumpRx * 0.22, P.rumpRy * 0.26, 0.27, rootB.idx, rootB.idx, 0.0, 0.0, 0.0],
      [-0.94, P.hipY - 0.04, P.rumpRx * 0.58, P.rumpRy * 0.62, 0.29, rootB.idx, rootB.idx, 0.0, 0.0, 0.0],
      [-0.84, P.hipY + 0.00, P.rumpRx * 0.88, P.rumpRy * 0.86, 0.31, rootB.idx, rootB.idx, 0.0, 0.0, 0.0],
      [-0.68, P.hipY + 0.03, P.rumpRx * 1.02, P.rumpRy * 0.98, 0.33, rootB.idx, spineB.idx, 0.12, 0.0, 0.02],
      [-0.48, P.hipY + 0.05, P.bellyRx * 1.00, P.bellyRy * 0.95, 0.35, rootB.idx, spineB.idx, 0.35, 0.01, 0.05],
      [-0.25, P.hipY + 0.08, P.bellyRx * 0.99, P.bellyRy * 0.98, 0.38, rootB.idx, spineB.idx, 0.68, 0.03, 0.05],
      [ 0.00, (P.hipY + P.shoulderY) * 0.5 + 0.02, P.bellyRx * 1.03, P.bellyRy * 1.04, 0.40, spineB.idx, spineB.idx, 0.0, 0.06, 0.03],
      [ 0.22, P.shoulderY - 0.10, P.chestRx * 1.02, P.chestRy * 0.92, 0.43, spineB.idx, chestB.idx, 0.42, 0.11, 0.00],
      [ 0.45, P.shoulderY - 0.06, P.chestRx * 1.02, P.chestRy * 0.98, 0.45, spineB.idx, chestB.idx, 0.78, 0.16, -0.02],
      [ 0.65, P.shoulderY - 0.05, P.chestRx * 0.98, P.chestRy * 1.00, 0.47, chestB.idx, chestB.idx, 0.0, 0.15, -0.04],
      [ 0.80, P.shoulderY - 0.10, P.chestRx * 0.82, P.chestRy * 0.84, 0.49, chestB.idx, chestB.idx, 0.0, 0.06, -0.03],
      [ 0.92, P.shoulderY - 0.16, P.chestRx * 0.56, P.chestRy * 0.58, 0.51, chestB.idx, chestB.idx, 0.0, 0.01, -0.01],
      [ 1.00, P.shoulderY - 0.21, P.chestRx * 0.22, P.chestRy * 0.24, 0.52, chestB.idx, chestB.idx, 0.0, 0.0, 0.0],
    ];
    const torsoStations = rawTorsoStations;

    const vRight = new THREE.Vector3(1, 0, 0);
    const vUp = new THREE.Vector3(0, 1, 0);

    const torsoRings = [];
    for (let s = 0; s < torsoStations.length; s++) {
      const st = torsoStations[s];
      const z = st[0] < 0 ? st[0] * P.bodyLenBack : st[0] * P.bodyLenFront;
      const center = new THREE.Vector3(0, st[1], z);
      const withersBump = st[8] * (isCalf ? 0.42 : 1.0);
      const bellyLift = st[9];

      const pts = makeRing(center, vRight, vUp, RAD_BODY, st[2], st[3], st[4], (ang, lx, ly) => {
        // Prominent sloping dorsal spine / withers ridge at top (sin(ang) > 0)
        const sA = Math.sin(ang);
        let my = ly;
        let mx = lx;
        if (sA > 0) {
          const topSharp = Math.pow(sA, 3.0);
          my += withersBump * topSharp;
          // Narrower dorsal back ridge like real giraffe
          mx *= 1.0 - 0.24 * topSharp;
        } else {
          // Slightly fuller rounded brisket/belly underneath
          my += bellyLift * (-sA);
          mx *= 1.0 - 0.10 * Math.pow(-sA, 2.0);
        }
        return [mx, my];
      });
      torsoRings.push({ pts, boneA: st[5], boneB: st[6], weightB: st[7] });
    }
    builder.addLoft(torsoRings, true, true);

    // 2B. CONTINUOUS NECK + HEAD LOFT (emerges cleanly out of chest/withers up to muzzle tip!)
    const neckHeadRings = [];
    const neckAxis = new THREE.Vector3(0, neckDirY, neckDirZ).normalize();
    const neckUpPerp = new THREE.Vector3(0, neckDirZ, -neckDirY).normalize(); // dorsal-up perpendicular to neck axis

    // Collar root buried smoothly inside chest/withers (extra smooth blend for deep drinking bend!)
    const neckSteps = 22;
    for (let i = 0; i <= neckSteps; i++) {
      const t = i / neckSteps; // 0 = base inside chest, 1 = occiput/head junction
      const dist = (t - 0.13) * P.neckLen;
      const c = new THREE.Vector3(
        0,
        P.neckBaseY + neckAxis.y * dist,
        P.neckBaseZ + neckAxis.z * dist
      );
      // Smooth anatomical shoulder-to-neck taper & flare
      const baseFlare = Math.pow(Math.max(0, 1.0 - t * 3.0), 2.0);
      const rx = P.neckBaseRx * (1 - t) + P.neckTopRx * t + baseFlare * P.neckBaseRx * 0.52;
      const ry = P.neckBaseRy * (1 - t) + P.neckTopRy * t + baseFlare * P.neckBaseRy * 0.65;

      // Determine smooth bone weights across chest + neck0..neck5
      const segF = t * NECK_SEGS;
      let bA, bB, wB;
      if (i <= 2) {
        bA = chestB.idx;
        bB = neckBones[0].idx;
        wB = i === 0 ? 0.10 : i === 1 ? 0.42 : 0.78;
      } else {
        const sIdx = Math.min(NECK_SEGS - 1, Math.floor(segF));
        const frac = segF - sIdx;
        bA = neckBones[sIdx].idx;
        bB = sIdx + 1 < NECK_SEGS ? neckBones[sIdx + 1].idx : headB.idx;
        wB = Math.max(0, Math.min(1, (frac - 0.25) / 0.75));
      }

      const vUV = 0.50 + t * 0.31;
      const pts = makeRing(c, vRight, neckUpPerp, RAD_BODY, rx, ry, vUV, (ang, lx, ly) => {
        const sA = Math.sin(ang);
        // Slightly sharper dorsal ridge on back of neck, rounded trachea underside
        let mx = lx;
        let my = ly;
        if (sA > 0) {
          mx *= 1.0 - 0.22 * Math.pow(sA, 2.0);
          my *= 1.08;
        }
        return [mx, my];
      });
      neckHeadRings.push({ pts, boneA: bA, boneB: bB, weightB: wB });
    }

    // Head stations extending forward from headBasePos (bind pose head looks horizontally forward +Z, slightly angled -18 deg down)
    const headPitchRest = isCalf ? -0.26 : -0.34;
    const headFwd = new THREE.Vector3(0, Math.sin(headPitchRest), Math.cos(headPitchRest)).normalize();
    const headUp = new THREE.Vector3(0, Math.cos(headPitchRest), -Math.sin(headPitchRest)).normalize();

    // [frac along headLen, yOff, rxScale, ryScale, vUV, browBump, cheekPinch]
    const headStations = [
      [-0.14,  0.01, 0.82, 0.88, 0.82, 0.0, 0.0], // occiput back
      [ 0.02,  0.02, 1.05, 1.06, 0.84, isCalf ? 0.22 : 0.14, 0.0], // cranium / ear line
      [ 0.20,  0.02, 1.08, 1.04, 0.86, isCalf ? 0.28 : 0.18, 0.05], // forehead / eyes
      [ 0.42, -0.01, 0.76, 0.78, 0.89, 0.06, 0.16], // upper nasal bridge
      [ 0.68, -0.025, 0.60, 0.62, 0.92, 0.02, 0.18], // mid snout
      [ 0.88, -0.03, 0.56, 0.56, 0.95, 0.03, 0.05], // flared nostrils
      [ 1.00, -0.035, 0.42, 0.40, 0.98, 0.0, 0.0], // prehensile upper lip / muzzle tip
    ];

    for (let h = 0; h < headStations.length; h++) {
      const hs = headStations[h];
      const dist = hs[0] * P.headLen;
      const c = headBasePos
        .clone()
        .addScaledVector(headFwd, dist)
        .addScaledVector(headUp, hs[1] * P.headLen);
      const rx = P.headRx * hs[2];
      const ry = P.headRy * hs[3];
      const browBump = hs[5] * P.headRy;
      const cheekPinch = hs[6];

      const pts = makeRing(c, vRight, headUp, RAD_BODY, rx, ry, hs[4], (ang, lx, ly) => {
        const sA = Math.sin(ang);
        let mx = lx;
        let my = ly;
        if (sA > 0) {
          my += browBump * Math.pow(sA, 2.0);
        }
        // Sculpt hollow cheeks slightly along mid-snout
        if (Math.abs(sA) < 0.45) {
          mx *= 1.0 - cheekPinch * (1.0 - Math.abs(sA) / 0.45);
        }
        return [mx, my];
      });
      neckHeadRings.push({
        pts,
        boneA: h === 0 ? neckBones[NECK_SEGS - 1].idx : headB.idx,
        boneB: headB.idx,
        weightB: h === 0 ? 0.55 : 0.0,
      });
    }
    builder.addLoft(neckHeadRings, true, true);

    // 2C. SKINNED DORSAL NECK MANE (continuous bristly fin along back of neck)
    const maneBuilder = new SkinnedGeometryBuilder();
    const maneRings = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const dist = t * P.neckLen * 0.98;
      const baseRx = P.neckBaseRx * (1 - t) + P.neckTopRx * t;
      const baseRy = P.neckBaseRy * (1 - t) + P.neckTopRy * t;
      const ridgeOffset = baseRy * 0.96;
      const c = new THREE.Vector3(
        0,
        P.neckBaseY + neckAxis.y * dist + neckUpPerp.y * (ridgeOffset + P.maneHeight * 0.42),
        P.neckBaseZ + neckAxis.z * dist + neckUpPerp.z * (ridgeOffset + P.maneHeight * 0.42)
      );
      const segF = t * NECK_SEGS;
      const sIdx = Math.min(NECK_SEGS - 1, Math.floor(segF));
      const frac = segF - sIdx;
      const bA = neckBones[sIdx].idx;
      const bB = sIdx + 1 < NECK_SEGS ? neckBones[sIdx + 1].idx : headB.idx;
      const wB = Math.max(0, Math.min(1, (frac - 0.2) / 0.8));

      const mh = P.maneHeight * (0.65 + 0.45 * Math.sin(t * Math.PI)) * (0.85 + 0.25 * Math.sin(i * 4.7));
      const mw = isCalf ? 0.020 : 0.024;
      const pts = makeRing(c, vRight, neckUpPerp, 6, mw, mh * 0.55, t, null);
      maneRings.push({ pts, boneA: bA, boneB: bB, weightB: wB });
    }
    maneBuilder.addLoft(maneRings, true, true);
    const maneGeo = maneBuilder.build();

    // 2D. FOUR CONTINUOUS ARTICULATED LEGS (skinned tubes with anatomical muscle & joint contours)
    function addSkinnedLeg(leg, parentIdx, radii, isFront) {
      const RAD_LEG = 18;
      const sx = leg.socketWorld.x;
      const sy = leg.socketWorld.y;
      const sz = leg.socketWorld.z;
      const L1 = leg.L1;
      const L2 = leg.L2;
      const L3 = leg.L3;
      const Lp = leg.Lp;
      const kS = P.knobbyScale;

      // Cross-sections progressing downward (-Y): forward = -Y!
      // For makeRing outward normal along progress direction = -Y:
      // right x up must equal progress (-Y) => right = +X, up = +Z! (Check: X × Z = -Y! YES!)
      const legRight = new THREE.Vector3(1, 0, 0);
      const legUp = new THREE.Vector3(0, 0, 1);

      const sideSign = sx >= 0 ? 1 : -1;
      const stations = [
        // [yDown, rx, ry, vUV, boneA, boneB, wB, knobZ, xInset]
        // Smooth rounded muscular shoulder/thigh dome tucked cleanly INSIDE the torso (zero boxy ledge!)
        [-0.06, radii[0] * 0.42, radii[0] * 0.52, 0.44, parentIdx, leg.bUpper.idx, 0.15, 0.0, -sideSign * radii[0] * 0.55],
        [-0.01, radii[0] * 0.78, radii[0] * 0.94, 0.42, parentIdx, leg.bUpper.idx, 0.42, 0.0, -sideSign * radii[0] * 0.28],
        [ L1 * 0.14, radii[0] * 0.96, radii[0] * 1.12, 0.39, parentIdx, leg.bUpper.idx, 0.78, 0.0, -sideSign * radii[0] * 0.08],
        [ L1 * 0.48, radii[0] * 0.84, radii[0] * 0.96, 0.35, leg.bUpper.idx, leg.bUpper.idx, 0.0, 0.0, 0.0],
        [ L1 * 0.88, radii[1] * 1.02, radii[1] * 1.10, 0.31, leg.bUpper.idx, leg.bLower.idx, 0.30, 0.0, 0.0],
        [ L1,        radii[1] * 0.98, radii[1] * 1.08, 0.29, leg.bUpper.idx, leg.bLower.idx, 0.55, 0.0, 0.0],
        [ L1 + L2 * 0.14, radii[1] * 0.86, radii[1] * 0.93, 0.27, leg.bLower.idx, leg.bLower.idx, 0.0, 0.0, 0.0],
        [ L1 + L2 * 0.55, radii[2] * 1.00, radii[2] * 1.10, 0.23, leg.bLower.idx, leg.bLower.idx, 0.0, 0.0, 0.0],
        [ L1 + L2 * 0.90, radii[2] * 0.94 * kS, radii[2] * 1.08 * kS, 0.19, leg.bLower.idx, leg.bCannon.idx, 0.30, isFront ? 0.008 : -0.020, 0.0],
        // Carpus (front knee) or Hock (hind ankle) prominent anatomical joint
        [ L1 + L2,        radii[2] * 1.00 * kS, radii[2] * 1.16 * kS, 0.17, leg.bLower.idx, leg.bCannon.idx, 0.55, isFront ? 0.012 : -0.028, 0.0],
        [ L1 + L2 + L3 * 0.12, radii[3] * 1.06, radii[3] * 1.12, 0.15, leg.bCannon.idx, leg.bCannon.idx, 0.0, 0.0, 0.0],
        // Slender cannon bone
        [ L1 + L2 + L3 * 0.52, radii[3] * 0.90, radii[3] * 0.98, 0.11, leg.bCannon.idx, leg.bCannon.idx, 0.0, 0.0, 0.0],
        [ L1 + L2 + L3 * 0.90, radii[4] * 0.96 * kS, radii[4] * 1.06 * kS, 0.07, leg.bCannon.idx, leg.bFetlock.idx, 0.35, -0.01, 0.0],
        // Fetlock knob
        [ L1 + L2 + L3,        radii[4] * 1.06 * kS, radii[4] * 1.16 * kS, 0.05, leg.bCannon.idx, leg.bFetlock.idx, 0.65, -0.014, 0.0],
        // Pastern down to hoof coronet
        [ L1 + L2 + L3 + Lp * 0.52, radii[5] * 0.92, radii[5] * 0.98, 0.03, leg.bFetlock.idx, leg.bFetlock.idx, 0.0, 0.0, 0.0],
        [ L1 + L2 + L3 + Lp * 0.84, radii[5] * 1.00, radii[5] * 1.04, 0.01, leg.bFetlock.idx, leg.bHoof.idx, 0.45, 0.0, 0.0],
      ];

      const legRings = [];
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        const c = new THREE.Vector3(sx + st[8], sy - st[0], sz + st[7]);
        const pts = makeRing(c, legRight, legUp, RAD_LEG, st[1], st[2], st[3], null);
        legRings.push({ pts, boneA: st[4], boneB: st[5], weightB: st[6] });
      }
      builder.addLoft(legRings, true, true);
    }

    addSkinnedLeg(legFL, chestB.idx, P.frontRadii, true);
    addSkinnedLeg(legFR, chestB.idx, P.frontRadii, true);
    addSkinnedLeg(legBL, rootB.idx, P.hindRadii, false);
    addSkinnedLeg(legBR, rootB.idx, P.hindRadii, false);

    // 2E. ARTICULATED SKINNED TAIL
    const tailRings = [];
    const tailRight = new THREE.Vector3(1, 0, 0);
    const tailUp = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const y = tailStart.y - t * P.tailLen;
      const z = tailStart.z - Math.min(0.05, t * 0.09);
      const r = P.tailBaseR * (1.0 - 0.52 * t);
      const segF = t * TAIL_SEGS;
      const sIdx = Math.min(TAIL_SEGS - 1, Math.floor(segF));
      const frac = segF - sIdx;
      const bA = tailBones[sIdx].idx;
      const bB = sIdx + 1 < TAIL_SEGS ? tailBones[sIdx + 1].idx : bA;
      const wB = sIdx + 1 < TAIL_SEGS ? Math.max(0, Math.min(1, (frac - 0.25) / 0.75)) : 0;
      const pts = makeRing(new THREE.Vector3(0, y, z), tailRight, tailUp, 8, r, r, 0.25 - t * 0.12, null);
      tailRings.push({ pts, boneA: bA, boneB: bB, weightB: wB });
    }
    builder.addLoft(tailRings, true, true);

    // Build SkinnedMeshes & bind to shared Skeleton
    // CRITICAL: compute exact world bind matrices for all bones BEFORE binding!
    const bodyGeo = builder.build();
    const group = new THREE.Group();
    group.add(rootB.bone);
    group.updateMatrixWorld(true);

    const skeleton = new THREE.Skeleton(bones);

    const bodyMesh = new THREE.SkinnedMesh(bodyGeo, coatMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.frustumCulled = false;
    bodyMesh.bind(skeleton);
    group.add(bodyMesh);

    const maneMesh = new THREE.SkinnedMesh(maneGeo, maneSkinnedMat);
    maneMesh.castShadow = true;
    maneMesh.frustumCulled = false;
    maneMesh.bind(skeleton);
    group.add(maneMesh);

    // =========================================================================
    // 3. HIGH-DETAIL RIGID BONE-ATTACHED FEATURES
    // =========================================================================

    // Cloven hooves attached to each hoof bone (sole sits exactly at y = 0 in hoof bone space!)
    for (const key of ['FL', 'FR', 'BL', 'BR']) {
      const leg = legs[key];
      const hoof = createHoofMesh(P.hoofSize, hoofMat);
      leg.bHoof.bone.add(hoof);
      leg.hoofMesh = hoof;
    }

    // Articulated lower jaw & chin attached to jaw bone
    const jawLen = P.headLen * 0.78;
    const jawGeo = new THREE.CylinderGeometry(P.muzzleRx * 0.68, P.headRx * 0.62, jawLen, 10);
    jawGeo.rotateX(Math.PI / 2);
    jawGeo.scale(1.0, 0.56, 1.0);
    jawGeo.translate(0, 0, jawLen * 0.48);
    const jawMesh = new THREE.Mesh(jawGeo, coatRigidMat);
    jawMesh.rotation.x = -headPitchRest;
    jawMesh.castShadow = true;
    jawB.bone.add(jawMesh);

    // Expressive glossy eyes with subtle brow/eyelid rim
    const eyeGeo = new THREE.SphereGeometry(P.eyeRadius, 14, 12);
    for (const side of [-1, 1]) {
      const eyeHolder = new THREE.Group();
      const eyePos = new THREE.Vector3(0, 0, 0)
        .addScaledVector(headFwd, P.headLen * 0.22)
        .addScaledVector(headUp, P.headRy * 0.36);
      eyePos.x = side * P.headRx * 0.90;
      eyeHolder.position.copy(eyePos);

      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      // Orient eye texture outward-forward (+X/-X and slightly +Z)
      eye.rotation.y = side * (Math.PI * 0.44);
      eyeHolder.add(eye);

      // Subtle dark upper eyelash / brow arc
      const lidGeo = new THREE.TorusGeometry(P.eyeRadius * 0.98, P.eyeRadius * 0.16, 6, 12, Math.PI * 0.95);
      const lid = new THREE.Mesh(lidGeo, darkHairMat);
      lid.rotation.y = side * Math.PI * 0.46;
      lid.rotation.z = 0.12;
      lid.position.y = P.eyeRadius * 0.14;
      eyeHolder.add(lid);

      headB.bone.add(eyeHolder);
    }

    // Subtle dark nostrils on snout tip
    const nostrilGeo = new THREE.SphereGeometry(P.muzzleRx * 0.24, 8, 6);
    nostrilGeo.scale(0.65, 0.55, 1.35);
    for (const side of [-1, 1]) {
      const nPos = new THREE.Vector3(0, 0, 0)
        .addScaledVector(headFwd, P.headLen * 0.90)
        .addScaledVector(headUp, -P.headLen * 0.015);
      nPos.x = side * P.muzzleRx * 0.72;
      const nostril = new THREE.Mesh(nostrilGeo, darkHairMat);
      nostril.position.copy(nPos);
      headB.bone.add(nostril);
    }

    // Two skin-covered ossicones topped with dark fuzzy hair tufts
    for (const side of [-1, 1]) {
      const oss = createOssiconeMesh(P.ossiconeLen, P.ossiconeRad, coatRigidMat, darkHairMat, isCalf);
      const oPos = new THREE.Vector3(0, 0, 0)
        .addScaledVector(headFwd, P.headLen * 0.05)
        .addScaledVector(headUp, P.headRy * 0.84);
      oPos.x = side * P.headRx * (isCalf ? 0.54 : 0.44);
      oss.position.copy(oPos);
      // Angle slightly backward and gently outward (wider & cuter on calf)
      oss.rotation.x = -0.32;
      oss.rotation.z = -side * (isCalf ? 0.24 : 0.13);
      headB.bone.add(oss);
    }

    // Subtle median forehead bump on adult
    if (!isCalf) {
      const bumpGeo = new THREE.SphereGeometry(0.032, 10, 8);
      bumpGeo.scale(0.85, 0.65, 1.25);
      const bump = new THREE.Mesh(bumpGeo, coatRigidMat);
      bump.position
        .set(0, 0, 0)
        .addScaledVector(headFwd, P.headLen * 0.24)
        .addScaledVector(headUp, P.headRy * 0.96);
      headB.bone.add(bump);
    }

    // Leaf-shaped articulated ears
    const earLMesh = createEarMesh(P.earLen, P.earWidth, coatRigidMat, earInnerMat);
    earLMesh.rotation.set(0.18, 0.25, -1.08);
    earLB.bone.add(earLMesh);

    const earRMesh = createEarMesh(P.earLen, P.earWidth, coatRigidMat, earInnerMat);
    earRMesh.rotation.set(0.18, -0.25, 1.08);
    earRB.bone.add(earRMesh);

    // Thick dark hair tail tassel (layered organic teardrop brush) attached to last tail bone
    const tasselGroup = new THREE.Group();
    const tasselGeo = new THREE.SphereGeometry(P.tailBaseR * 1.65, 10, 8);
    const tPos = tasselGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const y = tPos.getY(i);
      const z = tPos.getZ(i);
      // Taper top narrow into tail stem, full feathery brush below
      const w = y > 0 ? 1.0 - y * 0.55 : 1.0 + y * 0.25;
      tPos.setXYZ(i, x * w, y * (P.tasselLen * 0.55), z * w);
    }
    tasselGeo.computeVertexNormals();
    const tassel = new THREE.Mesh(tasselGeo, darkHairMat);
    tassel.position.y = -P.tasselLen * 0.42;
    tassel.castShadow = true;
    tasselGroup.add(tassel);
    tailBones[TAIL_SEGS - 1].bone.add(tasselGroup);

    // Mouth/muzzle local tip anchor on head bone (for exact water ripple & drip origin!)
    const mouthLocal = new THREE.Vector3(0, 0, 0)
      .addScaledVector(headFwd, P.headLen * 0.98)
      .addScaledVector(headUp, -P.headLen * 0.06);

    // =========================================================================
    // 4. EXACT WORLD-SPACE BONE ORIENTATION & 3-SEGMENT ANALYTICAL LEG IK
    // =========================================================================

    /**
     * Orients a bone whose rest direction is -Y so its -Y axis points along `dirWorld`
     * and its +Z axis aligns as closely as possible with `fwdHint`.
     */
    function orientBoneMinusY(bone, parentBone, dirWorld, fwdHint) {
      // Y_axis = -dirWorld
      const yAxis = _vD.copy(dirWorld).normalize().negate();
      // X_axis = normalize(yAxis × fwdHint)  (since Y × Z = X)
      const xAxis = _vE.crossVectors(yAxis, fwdHint);
      if (xAxis.lengthSq() < 1e-6) {
        xAxis.set(1, 0, 0);
      } else {
        xAxis.normalize();
      }
      // Z_axis = X × Y
      const zAxis = _vF.crossVectors(xAxis, yAxis).normalize();

      _mat4.makeBasis(xAxis, yAxis, zAxis);
      _qWorld.setFromRotationMatrix(_mat4);
      parentBone.getWorldQuaternion(_qParent);
      bone.quaternion.copy(_qParent).invert().multiply(_qWorld);
      bone.updateMatrixWorld(false);
    }

    /**
     * Analytical 2-bone IK in world space: finds joint `mid` between `A` and `B`
     * with lengths `l1` (A->mid) and `l2` (mid->B), bending toward `poleDir`.
     */
    function solveTwoBone(A, B, l1, l2, poleDir, outMid) {
      const ab = _vA.subVectors(B, A);
      let dist = ab.length();
      const maxD = (l1 + l2) * 0.996;
      const minD = Math.abs(l1 - l2) + 0.04;
      dist = Math.max(minD, Math.min(maxD, dist));
      const dir = ab.normalize();

      // Law of cosines for angle at A
      const cosA = Math.max(-1, Math.min(1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
      const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

      // Orthogonal pole axis in plane of (dir, poleDir)
      const perp = _vB.copy(poleDir).addScaledVector(dir, -poleDir.dot(dir));
      if (perp.lengthSq() < 1e-6) {
        perp.set(0, 0, 1).addScaledVector(dir, -dir.z);
      }
      perp.normalize();

      outMid
        .copy(A)
        .addScaledVector(dir, l1 * cosA)
        .addScaledVector(perp, l1 * sinA);
      return outMid;
    }

    const _pSocket = new THREE.Vector3();
    const _pFetlock = new THREE.Vector3();
    const _pMid1 = new THREE.Vector3();
    const _pMid2 = new THREE.Vector3();
    const _dir1 = new THREE.Vector3();
    const _dir2 = new THREE.Vector3();
    const _dir3 = new THREE.Vector3();
    const _dirP = new THREE.Vector3();
    const _pole = new THREE.Vector3();
    const _hoofFwd = new THREE.Vector3();
    const _hoofRight = new THREE.Vector3();
    const _pHoofClamped = new THREE.Vector3();

    /**
     * Solves exact 3-segment ungulate IK for one leg and plants hoof at `hoofTargetWorld`.
     * @param leg - leg record (FL, FR, BL, BR)
     * @param hoofTargetWorld - exact world position of hoof sole
     * @param groundNormal - world surface normal at hoof
     * @param bodyForward - animal horizontal forward unit vector
     * @param bodyRight - animal horizontal right/left unit vector
     * @param hoofPitch - extra toe-off / swing pitch angle (radians)
     * @param extraBuckle - [0..1] extra knee buckle for calf stumble (pushes carpus further forward/down)
     */
    function solveLegIK(leg, hoofTargetWorld, groundNormal, bodyForward, bodyRight, hoofPitch, extraBuckle) {
      const isFront = leg.name === 'FL' || leg.name === 'FR';
      const parentBone = leg.bUpper.bone.parent;

      // Exact world position of shoulder/hip socket
      parentBone.updateMatrixWorld(true);
      _pSocket.copy(leg.socketLocalToParent).applyMatrix4(parentBone.matrixWorld);

      // Exact orthonormal hoof ground frame so |P_fetlock - hoofTargetWorld| === leg.Lp ALWAYS!
      _hoofRight.crossVectors(groundNormal, bodyForward).normalize();
      _hoofFwd.crossVectors(_hoofRight, groundNormal).normalize();

      // Compute Fetlock world target slightly above and behind hoof sole (anatomical sloping pastern!)
      const pasternTilt = isFront ? 0.24 : 0.28; // radians behind vertical
      const pFwd = -Math.sin(pasternTilt + (hoofPitch || 0) * 0.45);
      const pUp = Math.cos(pasternTilt + (hoofPitch || 0) * 0.45);
      _pFetlock
        .copy(hoofTargetWorld)
        .addScaledVector(_hoofFwd, pFwd * leg.Lp)
        .addScaledVector(groundNormal, pUp * leg.Lp);

      // Distance from socket to fetlock
      const totalReach = leg.L1 + leg.L2 + leg.L3;
      const toFet = _vC.subVectors(_pFetlock, _pSocket);
      let d = toFet.length();
      const maxReach = totalReach * 0.992;
      if (d > maxReach) {
        toFet.multiplyScalar(maxReach / d);
        _pFetlock.copy(_pSocket).add(toFet);
        d = maxReach;
      }
      const uDown = toFet.clone().normalize();

      // Forward direction orthogonal to uDown (defines sagittal leg plane, naturally tilting during drinking splay!)
      const uFwd = _pole.copy(bodyForward).addScaledVector(uDown, -bodyForward.dot(uDown));
      if (uFwd.lengthSq() < 1e-5) uFwd.set(0, 0, 1);
      uFwd.normalize();

      const flex = Math.max(0, Math.min(1, 1.0 - (d - totalReach * 0.54) / (totalReach * 0.45)));

      if (isFront) {
        // FRONT LEG:
        // Tall stately straight pillar when standing; bends cleanly forward at carpus during swing or stumble!
        const buckle = extraBuckle || 0;
        let thetaHum = -0.02 - 0.26 * Math.pow(flex, 1.35) - buckle * 0.36;
        const maxLower = (leg.L2 + leg.L3) * 0.994;

        // Place Elbow
        _pMid1
          .copy(_pSocket)
          .addScaledVector(uDown, leg.L1 * Math.cos(thetaHum))
          .addScaledVector(uFwd, leg.L1 * Math.sin(thetaHum));

        // Clamp thetaHum toward 0 if Elbow->Fetlock exceeds maxLower
        if (_pMid1.distanceTo(_pFetlock) > maxLower) {
          const cosMax = Math.max(
            -1,
            Math.min(1, (leg.L1 * leg.L1 + d * d - maxLower * maxLower) / (2 * leg.L1 * d))
          );
          const maxAng = Math.acos(cosMax) * 0.96;
          thetaHum = Math.max(-maxAng, Math.min(maxAng, thetaHum));
          _pMid1
            .copy(_pSocket)
            .addScaledVector(uDown, leg.L1 * Math.cos(thetaHum))
            .addScaledVector(uFwd, leg.L1 * Math.sin(thetaHum));
        }

        // Exact 2-bone IK: Elbow -> Carpus (pole = +uFwd, forward!) -> Fetlock
        solveTwoBone(_pMid1, _pFetlock, leg.L2, leg.L3, uFwd, _pMid2);
      } else {
        // HIND LEG:
        // Stately upright ungulate Z-curve (subtle forward stifle + clean backward hock, never over-crouched!)
        let thetaFem = 0.08 + 0.38 * Math.pow(flex, 1.25);
        const maxLower = (leg.L2 + leg.L3) * 0.994;

        _pMid1
          .copy(_pSocket)
          .addScaledVector(uDown, leg.L1 * Math.cos(thetaFem))
          .addScaledVector(uFwd, leg.L1 * Math.sin(thetaFem));

        if (_pMid1.distanceTo(_pFetlock) > maxLower) {
          const cosMax = Math.max(
            -1,
            Math.min(1, (leg.L1 * leg.L1 + d * d - maxLower * maxLower) / (2 * leg.L1 * d))
          );
          const maxAng = Math.acos(cosMax) * 0.96;
          thetaFem = Math.max(0.02, Math.min(maxAng, thetaFem));
          _pMid1
            .copy(_pSocket)
            .addScaledVector(uDown, leg.L1 * Math.cos(thetaFem))
            .addScaledVector(uFwd, leg.L1 * Math.sin(thetaFem));
        }

        // Exact 2-bone IK: Stifle -> Hock (pole = -uFwd, BACKWARD!) -> Fetlock
        const backPole = _vE.copy(uFwd).negate();
        solveTwoBone(_pMid1, _pFetlock, leg.L2, leg.L3, backPole, _pMid2);
      }

      // Orient each bone in exact chain order
      _dir1.subVectors(_pMid1, _pSocket);
      _dir2.subVectors(_pMid2, _pMid1);
      _dir3.subVectors(_pFetlock, _pMid2);
      _pHoofClamped.copy(hoofTargetWorld);
      _dirP.subVectors(_pHoofClamped, _pFetlock);

      orientBoneMinusY(leg.bUpper.bone, parentBone, _dir1, bodyForward);
      orientBoneMinusY(leg.bLower.bone, leg.bUpper.bone, _dir2, bodyForward);
      orientBoneMinusY(leg.bCannon.bone, leg.bLower.bone, _dir3, bodyForward);
      orientBoneMinusY(leg.bFetlock.bone, leg.bCannon.bone, _dirP, bodyForward);

      // Orient Hoof flat on terrain normal (+ optional toe-off pitch during swing)
      _hoofRight.crossVectors(groundNormal, bodyForward).normalize();
      _hoofFwd.crossVectors(_hoofRight, groundNormal).normalize();
      _mat4.makeBasis(_hoofRight, groundNormal, _hoofFwd);
      _qWorld.setFromRotationMatrix(_mat4);
      if (hoofPitch) {
        _qTmp.setFromAxisAngle(_hoofRight, hoofPitch);
        _qWorld.premultiply(_qTmp);
      }
      leg.bFetlock.bone.getWorldQuaternion(_qParent);
      leg.bHoof.bone.quaternion.copy(_qParent).invert().multiply(_qWorld);
      leg.bHoof.bone.updateMatrixWorld(false);
    }

    /**
     * Poses the entire giraffe cleanly for a frame:
     * - rootPosWorld, yaw, pitch, roll, spineFlex, spineYaw
     * - neckPitch (delta from rest, negative pitches down toward water!), neckYaw, neckArc
     * - headPitch, headYaw, headRoll, jawOpen
     * - earTwitchL, earTwitchR, tailSwayX, tailSwayZ
     * - footTargets: { FL, FR, BL, BR } each { pos, normal, pitch, buckle }
     */
    const _fwd = new THREE.Vector3();
    const _right = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const _mouthWorld = new THREE.Vector3();

    function applyPose(pose) {
      // 1. Pelvis / Root transform
      rootB.bone.position.copy(pose.pelvisPos);
      rootB.bone.rotation.order = 'YXZ';
      rootB.bone.rotation.set(pose.pitch || 0, pose.yaw || 0, pose.roll || 0);

      // 2. Spine & Chest articulation
      spineB.bone.rotation.set(pose.spinePitch || 0, (pose.spineYaw || 0) * 0.55, pose.spineRoll || 0);
      chestB.bone.rotation.set((pose.chestPitch || 0), (pose.spineYaw || 0) * 0.45, 0);

      // 3. Multi-segment articulated neck (smoothly distributed across 6 cervical bones!)
      // Positive neckPitchDown lowers the neck toward the water (+X rotation around local +X left axis pitches +Z/+Y forward-down!)
      const totalNeckDown = pose.neckPitchDown || 0;
      const totalNeckYaw = pose.neckYaw || 0;
      const neckCurve = pose.neckCurve || 0; // positive = graceful arch, negative = slight crane
      for (let i = 0; i < NECK_SEGS; i++) {
        const t = i / (NECK_SEGS - 1);
        // Weight lower neck slightly more when lowering to drink (just like real giraffe cervical C6-C7 hinge!)
        const wDown = i === 0 ? 0.30 : i === 1 ? 0.22 : 0.48 / (NECK_SEGS - 2);
        const curveTerm = (t - 0.45) * neckCurve;
        neckBones[i].bone.rotation.order = 'YXZ';
        neckBones[i].bone.rotation.set(
          totalNeckDown * wDown + curveTerm,
          totalNeckYaw / NECK_SEGS,
          (pose.neckRoll || 0) / NECK_SEGS
        );
      }

      // 4. Head & Jaw & Ears
      headB.bone.rotation.order = 'YXZ';
      headB.bone.rotation.set(pose.headPitch || 0, pose.headYaw || 0, pose.headRoll || 0);
      jawB.bone.rotation.set(pose.jawOpen || 0, 0, 0);
      earLB.bone.rotation.set(pose.earPitchL || 0, pose.earYawL || 0, pose.earRollL || 0);
      earRB.bone.rotation.set(pose.earPitchR || 0, pose.earYawR || 0, pose.earRollR || 0);

      // 5. Tail swish (hangs naturally under gravity by counteracting pelvis pitch!)
      for (let i = 0; i < TAIL_SEGS; i++) {
        const w = 0.28 + i * 0.14;
        const gravComp = i === 0 ? -(pose.pitch || 0) * 0.85 : 0;
        tailBones[i].bone.rotation.set(
          gravComp + (pose.tailPitch || 0) * w,
          0,
          (pose.tailSway || 0) * w
        );
      }

      // Update upper body world matrices before solving exact world-space Leg IK
      group.updateMatrixWorld(true);

      // Horizontal body frame from yaw
      const yaw = pose.yaw || 0;
      _fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      _right.set(Math.cos(yaw), 0, -Math.sin(yaw));

      // 6. Solve exact 3-segment IK for all 4 legs
      if (pose.feet) {
        for (const key of ['FL', 'FR', 'BL', 'BR']) {
          const ft = pose.feet[key];
          if (ft) {
            solveLegIK(legs[key], ft.pos, ft.normal, _fwd, _right, ft.pitch || 0, ft.buckle || 0);
          }
        }
      }

      group.updateMatrixWorld(true);
    }

    /**
     * Returns the exact world position of the giraffe's mouth/muzzle tip.
     */
    function getMouthWorldPosition(out) {
      const target = out || _mouthWorld;
      return target.copy(mouthLocal).applyMatrix4(headB.bone.matrixWorld);
    }

    /**
     * Returns exact world positions of key body landmarks for collision/verification checks.
     */
    function getWorldLandmarks() {
      const pPelvis = new THREE.Vector3().setFromMatrixPosition(rootB.bone.matrixWorld);
      const pChest = new THREE.Vector3().setFromMatrixPosition(chestB.bone.matrixWorld);
      const pHead = new THREE.Vector3().setFromMatrixPosition(headB.bone.matrixWorld);
      const pMouth = getMouthWorldPosition(new THREE.Vector3());
      const hooves = {};
      for (const k of ['FL', 'FR', 'BL', 'BR']) {
        hooves[k] = new THREE.Vector3().setFromMatrixPosition(legs[k].bHoof.bone.matrixWorld);
      }
      return { pelvis: pPelvis, chest: pChest, head: pHead, mouth: pMouth, hooves };
    }

    return {
      group,
      profile: P,
      bones,
      legs,
      applyPose,
      getMouthWorldPosition,
      getWorldLandmarks,
    };
  }

  global.GiraffeFactory = {
    getGiraffeProfile,
    createGiraffe,
  };
})(window);
