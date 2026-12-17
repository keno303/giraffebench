/* ============================================================
   Giraffe & calf at the waterhole - part 3 of 3
   path, gait + IK (no hoof sliding), timeline (walk - drink -
   walk away, calf follows and stumbles), ripples, drips,
   orbit camera, main loop.
   ============================================================ */
(function () {
  'use strict';
  var G3 = window.G3;
  var lerp = G3.lerp, clamp = G3.clamp, sq = G3.sq, easeInOut = G3.easeInOut;

  var LOOP = 20;                 /* whole sequence loops every 20 s */
  G3.LOOP = LOOP;

  /* ============================================================
     renderer / scene / lights
     ============================================================ */
  var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  G3.scene = scene;
  scene.fog = new THREE.FogExp2(0xd3c6a8, 0.0072);

  var camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 700);

  var sunDir = new THREE.Vector3(26, 30, 14);
  var sun = new THREE.DirectionalLight(0xffedd2, 1.55);
  sun.position.copy(sunDir);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 130;
  sun.shadow.camera.left = -24;
  sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xa8c8ee, 0xcbb086, 0.62));
  scene.add(new THREE.AmbientLight(0xbcc8d6, 0.16));

  scene.add(G3.buildSky(sunDir));
  scene.add(G3.buildTerrain());
  var water = G3.buildWater();
  scene.add(water);
  var dust = G3.buildDust();
  scene.add(dust);

  /* ============================================================
     walking path - closed loop so the 20 s sequence is seamless
     ============================================================ */
  var pathPts = [
    new THREE.Vector3(-12.90, 0, -6.90),   /* loop seam: walking toward the pond */
    new THREE.Vector3(-10.70, 0, -5.75),
    new THREE.Vector3(-8.40, 0, -4.55),
    new THREE.Vector3(-6.30, 0, -3.35),
    new THREE.Vector3(-4.75, 0, -2.50),   /* <- drinking spot */
    new THREE.Vector3(-3.30, 0, -4.40),
    new THREE.Vector3(-4.60, 0, -7.10),
    new THREE.Vector3(-8.00, 0, -8.60),
    new THREE.Vector3(-11.60, 0, -8.85),
    new THREE.Vector3(-14.30, 0, -8.05)
  ];
  var path = new THREE.CatmullRomCurve3(pathPts, true, 'catmullrom', 0.5);
  path.arcLengthDivisions = 900;
  var PATH_LEN = path.getLength();
  G3.PATH_LEN = PATH_LEN;

  /* ============================================================
     timeline - the drinking spot is located on the path first,
     then every phase time and speed follows from it, so the whole
     sequence fills exactly 20 s and loops seamlessly (position and
     velocity match across the loop point).
     ============================================================ */
  var DRINK_S = 0;
  (function () {
    var best = -1e9, bestU = 0.5;
    var p = new THREE.Vector3(), tg = new THREE.Vector3();
    for (var i = 0; i <= 480; i++) {
      var u = i / 480;
      path.getPointAt(u, p);
      path.getTangentAt(u, tg);
      var r = Math.sqrt(p.x * p.x + p.z * p.z);
      if (r < 3.6 || r > 9.5) continue;
      var dx = -p.x / r, dz = -p.z / r;                 /* towards the pond */
      var reachToWater = -1;
      for (var d = 0.4; d <= 3.2; d += 0.1) {
        if (G3.isWater(p.x + dx * d, p.z + dz * d)) { reachToWater = d; break; }
      }
      if (reachToWater < 0) continue;
      var score = Math.exp(-G3.sq((r - 4.75) / 1.25)) * Math.exp(-G3.sq((reachToWater - 0.85) / 0.9));
      score *= Math.exp(-G3.sq((G3.terrainHeight(p.x, p.z) - 0.25) / 0.5));   /* prefer low bank */
      score *= 1 + 0.15 * (tg.x * dx + tg.z * dz);
      if (score > best) { best = score; bestU = u; }
    }
    DRINK_S = bestU * PATH_LEN;
  })();

  var RAMP_B = 0.55, RAMP_D = 0.60, DRINK_TIME = 5.0;
  var CRUISE = PATH_LEN / (20 - DRINK_TIME - RAMP_B / 2 - RAMP_D / 2);
  var T1 = DRINK_S / CRUISE + RAMP_B / 2;      /* she comes to a stop here */
  var T2 = T1 + DRINK_TIME;                    /* she walks on again */
  var TA = T1 - RAMP_B;                        /* she starts decelerating */
  G3.timeline = { T1: T1, T2: T2, CRUISE: CRUISE, DRINK_S: DRINK_S, PATH_LEN: PATH_LEN };

  function motherDistance(t) {
    if (t <= TA) return CRUISE * t;
    if (t <= T1) {
      var d = t - TA;
      return CRUISE * TA + CRUISE * d - CRUISE * d * d / (2 * RAMP_B);
    }
    if (t <= T2) return DRINK_S;
    var d2 = t - T2;
    if (d2 <= RAMP_D) return DRINK_S + CRUISE * d2 * d2 / (2 * RAMP_D);
    return DRINK_S + CRUISE * RAMP_D / 2 + CRUISE * (d2 - RAMP_D);
  }
  function motherVelocity(t) {
    if (t <= TA) return CRUISE;
    if (t <= T1) return CRUISE * (1 - (t - TA) / RAMP_B);
    if (t <= T2) return 0;
    if (t <= T2 + RAMP_D) return CRUISE * (t - T2) / RAMP_D;
    return CRUISE;
  }

  function drinkFactor(t) {
    if (t < T1 - 0.15) return 0;
    if (t < T1 + 1.45) return easeInOut((t - T1 + 0.15) / 1.6);
    if (t < T2 - 0.25) return 1;
    if (t < T2 + 1.55) return 1 - easeInOut((t - T2 + 0.25) / 1.8);
    return 0;
  }
  function stumbleFactor(t) {
    var t0 = T2 + 2.45, t1 = T2 + 4.35;
    if (t < t0 || t > t1) return 0;
    return G3.smoothstep(t0, t0 + 0.4, t) * (1 - G3.smoothstep(t0 + 0.9, t1, t));
  }
  function recoverFactor(t) {
    var t0 = T2 + 3.5, t1 = T2 + 4.9;
    if (t < t0 || t > t1) return 0;
    return G3.smoothstep(t0, t0 + 0.3, t) * (1 - G3.smoothstep(t0 + 0.5, t1, t));
  }

  /* ============================================================
     walker
     ============================================================ */
  var V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
  var V4 = new THREE.Vector3(), V5 = new THREE.Vector3();

  function Walker(rig, opts) {
    this.rig = rig;
    this.P = rig.P;
    this.path = opts.path;
    this.L = opts.length;
    this.lane = opts.lane || 0;
    this.gap = opts.gap || 0;
    this.leader = opts.leader || null;
    this.s = opts.s0 || 0;
    this.sFn = opts.sFn || null;
    this.vFn = opts.vFn || null;
    this.sOffset = 0;
    this.speedFactor = opts.speedFactor || 1;
    this.speed = 0;
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.bodyY = 0;
    this.pitch = 0;
    this.roll = 0;
    this.drink = 0;
    this.stumble = 0;
    this.earTimer = 1.5 + Math.random() * 3;
    this.earT = 0;
    this.lastRipple = -10;
    this.lastDrop = -10;
    this.stepCount = 0;
    this.drinkReach = 1.55;
    this.drinkDip = 0;

    /* foot state machines */
    this.feet = [];
    for (var i = 0; i < 4; i++) {
      this.feet.push({
        plant: new THREE.Vector3(),
        swingStart: new THREE.Vector3(),
        target: new THREE.Vector3(),
        u: 1,
        inSwing: true,
        sAtPlant: -100,
        plantedOnce: false
      });
    }
  }

  Walker.prototype.pathPoint = function (dist, out) {
    var u = ((dist % this.L) + this.L) % this.L / this.L;
    return this.path.getPointAt(u, out);
  };

  Walker.prototype.update = function (dt, t, anim) {
    var P = this.P, rig = this.rig;
    /* gt: monotonic time for the continuous wiggles (seamless at the loop point) */
    var gt = anim.gt !== undefined ? anim.gt : t;

    /* ---------- speed & path distance ---------- */
    var v;
    if (this.sFn) {
      this.s = this.sFn(t) + this.sOffset;
      v = this.vFn(t) * this.speedFactor * (1 - 0.55 * anim.stumble);
    } else {
      v = CRUISE * this.speedFactor * anim.speedShape * (1 - 0.55 * anim.stumble);
    }
    if (this.leader) {
      var maxS = this.leader.s - this.gap;
      if (this.s + v * dt > maxS) v = Math.max(0, (maxS - this.s) / dt);
    }
    this.speed = v;
    if (!this.sFn) this.s += v * dt;
    this.drink = anim.drink;
    this.stumble = anim.stumble;

    /* ---------- body transform ---------- */
    this.pathPoint(this.s, V);                    /* body centre on path */
    this.path.getTangentAt(((this.s % this.L) + this.L) % this.L / this.L, V2);
    var rightX = V2.z, rightZ = -V2.x;
    V.x += rightX * this.lane;
    V.z += rightZ * this.lane;
    this.pos.copy(V);
    this.yaw = Math.atan2(V2.x, V2.z);

    /* terrain under the four body corners -> height, pitch, roll */
    var fwdX = V2.x, fwdZ = V2.z;
    var fx = this.pos.x + fwdX * 0.85, fz = this.pos.z + fwdZ * 0.85;
    var bx = this.pos.x - fwdX * 0.85, bz = this.pos.z - fwdZ * 0.85;
    var hF = G3.terrainHeight(fx, fz), hB = G3.terrainHeight(bx, bz);
    var lx = this.pos.x - rightX * 0.5, lz = this.pos.z - rightZ * 0.5;
    var rx = this.pos.x + rightX * 0.5, rz = this.pos.z + rightZ * 0.5;
    var hL = G3.terrainHeight(lx, lz), hR = G3.terrainHeight(rx, rz);
    var hMid = G3.terrainHeight(this.pos.x, this.pos.z);
    var ground = (hF + hB + hL + hR + hMid * 2) / 6;

    var speedN = clamp(v / (CRUISE * 0.9), 0, 1);
    var bob = Math.sin(this.s / P.strideLen * G3.TAU * 2) * P.bobAmp * speedN;

    /* direction towards the pond - the head turns there while drinking */
    var pl = Math.sqrt(this.pos.x * this.pos.x + this.pos.z * this.pos.z) || 1;
    var ddx = fwdX * 0.32 - (this.pos.x / pl) * 0.88;
    var ddz = fwdZ * 0.32 - (this.pos.z / pl) * 0.88;
    var ddn = Math.sqrt(ddx * ddx + ddz * ddz) || 1;
    this.drinkDirX = ddx / ddn;
    this.drinkDirZ = ddz / ddn;

    /* ---------- drinking: find the water edge & crouch deep enough ---------- */
    var dip = 0;
    if (anim.drink > 0) {
      var dd = 0, found = false;
      for (dd = 0.55; dd <= 3.0; dd += 0.07) {
        if (G3.isWater(this.pos.x + this.drinkDirX * dd, this.pos.z + this.drinkDirZ * dd)) { found = true; break; }
      }
      this.drinkReach = found ? Math.max(0.70, dd + 0.12) : 1.55;
      /* crouch (bend knees / splay) as much as needed to reach the surface */
      var headReach2 = P.headLen * 0.98, maxR = P.neckLen * 0.995;
      var hxd = 0.52, hyd = -0.86;
      var hl2 = Math.sqrt(hxd * hxd + hyd * hyd);
      hxd /= hl2; hyd /= hl2;
      var bX = this.pos.x + this.drinkDirX * (this.drinkReach - hxd * headReach2);
      var bZ = this.pos.z + this.drinkDirZ * (this.drinkReach - hxd * headReach2);
      var bY = G3.WATER_LEVEL + 0.015 - hyd * headReach2;
      var rX = this.pos.x + fwdX * P.bodyL * 0.39;
      var rZ = this.pos.z + fwdZ * P.bodyL * 0.39;
      var rY = ground + P.shoulderH + P.bodyD * 0.665 - 0.34 * anim.drink * P.bodyL * 0.39;
      var hdist = Math.sqrt((bX - rX) * (bX - rX) + (bZ - rZ) * (bZ - rZ));
      var vert = Math.sqrt(Math.max(0.05, maxR * maxR - hdist * hdist));
      dip = clamp(rY - bY - vert, 0, 1.25) * anim.drink;
    }
    this.drinkDip = dip;

    this.bodyY = ground + P.shoulderH + P.bodyD * 0.145 + bob;
    this.bodyY -= dip;
    this.bodyY -= 0.30 * anim.stumble;
    this.bodyY += 0.11 * anim.recover;

    this.pitch = -Math.atan2(hF - hB, 1.7);
    this.pitch += 0.34 * this.drink;
    this.pitch += 0.24 * anim.stumble;
    this.pitch += Math.sin(this.s / P.strideLen * G3.TAU) * 0.012 * speedN;
    this.roll = Math.atan2(hR - hL, 1.0);
    this.roll += 0.06 * anim.stumble;

    var g = rig.group;
    g.position.set(this.pos.x, this.bodyY, this.pos.z);
    g.rotation.order = 'YXZ';
    g.rotation.set(this.pitch, this.yaw, this.roll);
    g.updateMatrixWorld(true);

    /* ---------- legs ---------- */
    var stride = P.strideLen * (P.kind === 'calf' ? (1 + 0.25 * speedN) : (0.72 + 0.42 * speedN));
    this.curStride = stride;
    for (var i = 0; i < 4; i++) this.updateLeg(i, dt, stride, fwdX, fwdZ, rightX, rightZ, anim);

    /* ---------- neck & head ---------- */
    this.updateNeck(t, anim, fwdX, fwdZ);

    /* ---------- tail ---------- */
    var wag = Math.sin(gt * 1.7 + (P.kind === 'calf' ? 1.2 : 0)) * 0.12;
    var wag2 = Math.sin(this.s / P.strideLen * G3.TAU) * 0.16 * speedN;
    rig.tailRoot.rotation.x = -0.55 - 0.22 * speedN + 0.25 * this.drink + wag * 0.5;
    rig.tailRoot.rotation.y = wag * 0.8 + wag2;
    for (var s2 = 0; s2 < rig.tailSegs.length; s2++) {
      var f = (s2 + 1) / rig.tailSegs.length;
      rig.tailSegs[s2].rotation.x = 0.16 + 0.10 * Math.sin(gt * 2.6 - s2 * 0.75) * (0.4 + f) + 0.10 * anim.stumble;
      rig.tailSegs[s2].rotation.y = 0.12 * Math.sin(gt * 2.1 - s2 * 0.9 + 1.3);
    }

    /* ---------- ears ---------- */
    this.earTimer -= dt;
    if (this.earTimer <= 0) {
      this.earTimer = 2.2 + Math.random() * 4.5;
      this.earT = 1;
    }
    this.earT = Math.max(0, this.earT - dt * 2.6);
    var flick = Math.sin(this.earT * 14) * this.earT;
    for (var e = 0; e < rig.ears.length; e++) {
      var side = e === 0 ? -1 : 1;
      rig.ears[e].rotation.y = side * (0.16 + 0.42 * flick + 0.30 * anim.stumble);
      rig.ears[e].rotation.x = -0.10 * flick - 0.22 * anim.stumble + 0.10 * Math.sin(gt * 0.9 + e);
    }

    /* ---------- jaw ---------- */
    rig.jaw.rotation.x = (0.035 + 0.055 * (0.5 + 0.5 * Math.sin(gt * 2.7))) * this.drink;
  };

  /* ---- one leg: gait state machine + 2 bone IK ---- */
  Walker.prototype.updateLeg = function (i, dt, stride, fwdX, fwdZ, rightX, rightZ, anim) {
    var P = this.P, rig = this.rig, leg = rig.legs[i], foot = this.feet[i];
    var duty = P.duty;

    /* hip in world space */
    var hipW = V3.copy(leg.hipLocal);
    rig.group.localToWorld(hipW);

    /* desired resting spot of this hoof */
    var lead = stride * (leg.front ? 0.16 : 0.13);
    var spread = P.bodyW * (leg.front ? 0.115 : 0.085);
    if (this.drink > 0 && leg.front) {
      lead += 0.34 * this.drink;
      spread += 0.46 * this.drink;
    }
    if (this.drink > 0 && !leg.front) spread += 0.12 * this.drink;

    var tx = hipW.x + fwdX * lead + rightX * spread * leg.side;
    var tz = hipW.z + fwdZ * lead + rightZ * spread * leg.side;

    /* stumble: front legs tangle (left one crosses over) */
    if (anim.stumble > 0 && leg.front) {
      tx += rightX * (leg.side < 0 ? 0.55 : -0.16) * anim.stumble;
      tz += rightZ * (leg.side < 0 ? 0.55 : -0.16) * anim.stumble;
      tx += fwdX * 0.16 * anim.stumble;
      tz += fwdZ * 0.16 * anim.stumble;
    }
    foot.target.set(tx, G3.terrainHeight(tx, tz), tz);

    /* stance / swing */
    var swingDur = clamp(stride * (1 - duty) / Math.max(this.speed, 0.42), 0.26, 0.85);
    if (foot.inSwing) {
      foot.u += dt / swingDur;
      if (foot.u >= 1) {
        foot.u = 1;
        foot.inSwing = false;
        foot.plant.copy(foot.target);
        foot.sAtPlant = this.s;
        foot.plantedOnce = true;
        /* hoof splashes if it lands in shallow water */
        if (G3.isWater(foot.plant.x, foot.plant.z)) {
          G3.ripples.add(foot.plant.x, foot.plant.z, 0.24);
        }
      }
    } else {
      var travelled = this.s - foot.sAtPlant;
      var wantStep = travelled > stride * duty;
      /* adjust the stance while standing still (e.g. splaying to drink) */
      if (!wantStep && this.speed < 0.12 && foot.plantedOnce) {
        V4.set(tx - foot.plant.x, 0, tz - foot.plant.z);
        if (V4.lengthSq() > 0.0289) wantStep = true;
      }
      if (wantStep && foot.plantedOnce) {
        foot.inSwing = true;
        foot.u = 0;
        foot.swingStart.copy(foot.plant);
        this.stepCount++;
      }
    }

    /* current hoof position */
    var px, py, pz;
    if (foot.inSwing) {
      var u = easeInOut(foot.u);
      px = lerp(foot.swingStart.x, foot.target.x, u);
      pz = lerp(foot.swingStart.z, foot.target.z, u);
      py = lerp(foot.swingStart.y, foot.target.y, u);
      py += Math.sin(Math.PI * foot.u) * P.swingH * (1 + 0.5 * anim.stumble);
    } else {
      px = foot.plant.x; py = foot.plant.y; pz = foot.plant.z;
    }
    if (!foot.plantedOnce) { px = foot.target.x; py = foot.target.y; pz = foot.target.z; }

    /* ---------- 2 bone IK: hip -> knee -> ankle ---------- */
    var ax = px, ay = py + P.legLower + P.hoofH, az = pz;   /* ankle */
    var dx = ax - hipW.x, dy = ay - hipW.y, dz = az - hipW.z;
    var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var l1 = P.legUpper, l2 = P.legMid;
    var maxD = (l1 + l2) * 0.9985;
    if (d > maxD) {
      var k = maxD / (d || 1e-6);
      ax = hipW.x + dx * k; ay = hipW.y + dy * k; az = hipW.z + dz * k;
      dx = ax - hipW.x; dy = ay - hipW.y; dz = az - hipW.z;
      d = maxD;
    }
    if (d < 1e-4) { d = 1e-4; dy = 1e-4; }
    var cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    var angA = Math.acos(cosA);
    var ux = dx / d, uy = dy / d, uz = dz / d;
    /* bend direction: front knees bend backwards, hind knees forwards */
    var sgn = leg.front ? -1 : 1;
    var bx = fwdX * sgn, by = 0, bz = fwdZ * sgn;
    var dotb = bx * ux + by * uy + bz * uz;
    bx -= ux * dotb; by -= uy * dotb; bz -= uz * dotb;
    var bl = Math.sqrt(bx * bx + by * by + bz * bz);
    if (bl < 1e-5) { bx = rightX; by = 0; bz = rightZ; bl = 1; }
    bx /= bl; by /= bl; bz /= bl;

    var along = l1 * Math.cos(angA), out = l1 * Math.sin(angA);
    var kx = hipW.x + ux * along + bx * out;
    var ky = hipW.y + uy * along + by * out;
    var kz = hipW.z + uz * along + bz * out;

    /* place bones */
    leg.upper.position.copy(hipW);
    G3.orientBone(leg.upper, V5.set(kx - hipW.x, ky - hipW.y, kz - hipW.z), V4.set(fwdX, 0, fwdZ));

    leg.mid.position.set(kx, ky, kz);
    G3.orientBone(leg.mid, V5.set(ax - kx, ay - ky, az - kz), V4.set(fwdX, 0, fwdZ));

    leg.kneeBall.position.set(kx, ky, kz);

    var fx2 = px, fy2 = py + P.hoofH, fz2 = pz;             /* fetlock */
    leg.lower.position.set(ax, ay, az);
    G3.orientBone(leg.lower, V5.set(fx2 - ax, fy2 - ay, fz2 - az), V4.set(fwdX, 0, fwdZ));
    leg.ankleBall.position.set(ax, ay, az);

    leg.hoof.position.set(px, py, pz);
    G3.orientBone(leg.hoof, V5.set(0, 1, 0), V4.set(-fwdX, 0, -fwdZ));   /* toes forward */
  };

  /* ---- neck curve, head, muzzle, ripples & drips ---- */
  Walker.prototype.updateNeck = function (t, anim, fwdX, fwdZ) {
    var P = this.P, rig = this.rig;
    var d = this.drink;

    /* neck root in world space */
    var root = V3.set(0, P.bodyD * 0.52, P.bodyL * 0.39);
    rig.group.localToWorld(root);

    /* --- alert head base: up & slightly forward --- */
    var nU = P.neckUp, nF = P.neckFwd;
    var nl = Math.sqrt(nU * nU + nF * nF) || 1;
    var alertLen = P.neckLen * 0.97;
    var ax = root.x + fwdX * (nF / nl) * alertLen;
    var ay = root.y + (nU / nl) * alertLen;
    var az = root.z + fwdZ * (nF / nl) * alertLen;

    /* gentle sway while walking */
    var sway = Math.sin(this.s / this.curStride * G3.TAU) * 0.035 * clamp(this.speed / CRUISE, 0, 1);
    ax += -fwdZ * sway * P.neckLen;
    az += fwdX * sway * P.neckLen;

    /* --- drinking head base: muzzle down to the water --- */
    var headReach = P.headLen * 0.98;
    var mx = this.pos.x + this.drinkDirX * this.drinkReach;
    var mz = this.pos.z + this.drinkDirZ * this.drinkReach;
    var my = G3.WATER_LEVEL + 0.015 + 0.018 * Math.sin(t * 2.2);
    var hdx = this.drinkDirX * 0.52, hdy = -0.86, hdz = this.drinkDirZ * 0.52;
    var hl = Math.sqrt(hdx * hdx + hdy * hdy + hdz * hdz);
    hdx /= hl; hdy /= hl; hdz /= hl;
    var dx = mx - hdx * headReach, dy = my - hdy * headReach, dz = mz - hdz * headReach;

    /* keep the head base within reach of the neck */
    var vx = dx - root.x, vy = dy - root.y, vz = dz - root.z;
    var dist = Math.sqrt(vx * vx + vy * vy + vz * vz);
    var maxR = P.neckLen * 0.995;
    if (dist > maxR) {
      var kk = maxR / dist;
      dx = root.x + vx * kk; dy = root.y + vy * kk; dz = root.z + vz * kk;
    }

    /* blended head base + head direction */
    var hx = lerp(ax, dx, d), hy = lerp(ay, dy, d), hz = lerp(az, dz, d);
    var dirX = lerp(fwdX * 0.93, hdx, d), dirY = lerp(-0.30, hdy, d), dirZ = lerp(fwdZ * 0.93, hdz, d);
    var dl = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ);
    dirX /= dl; dirY /= dl; dirZ /= dl;

    /* quadratic bezier neck: control point decides the curvature */
    var cmx = lerp(root.x, hx, 0.5), cmy = lerp(root.y, hy, 0.5), cmz = lerp(root.z, hz, 0.5);
    /* alert: slight S (bulge back/up), drinking: bulge forward towards the pond */
    var bulgeX = lerp(fwdX, this.drinkDirX, d), bulgeZ = lerp(fwdZ, this.drinkDirZ, d);
    cmx += bulgeX * lerp(-0.10, 0.55, d) * P.neckLen;
    cmz += bulgeZ * lerp(-0.10, 0.55, d) * P.neckLen;
    cmy += lerp(0.12, 0.10, d) * P.neckLen;

    var NS = rig.neckSegs.length;
    var prevX = root.x, prevY = root.y, prevZ = root.z;
    for (var i = 0; i < NS; i++) {
      var t0 = i / NS, t1 = (i + 1) / NS;
      var p0x = bez(root.x, cmx, hx, t0), p0y = bez(root.y, cmy, hy, t0), p0z = bez(root.z, cmz, hz, t0);
      var p1x = bez(root.x, cmx, hx, t1), p1y = bez(root.y, cmy, hy, t1), p1z = bez(root.z, cmz, hz, t1);
      var seg = rig.neckSegs[i];
      seg.position.set(p0x, p0y, p0z);
      V5.set(p1x - p0x, p1y - p0y, p1z - p0z);
      /* stretch each segment to reach the next curve point -> no gaps */
      seg.scale.y = Math.max(0.6, V5.length() / seg.userData.len);
      G3.orientBone(seg, V5, V4.set(fwdX, 0, fwdZ));
      prevX = p1x; prevY = p1y; prevZ = p1z;
    }

    /* head */
    rig.head.position.set(hx, hy, hz);
    var Zx = dirX, Zy = dirY, Zz = dirZ;
    /* X = up x Z  (up = 0,1,0) */
    var Xx = Zz, Xy = 0, Xz = -Zx;
    var xl = Math.sqrt(Xx * Xx + Xy * Xy + Xz * Xz) || 1;
    Xx /= xl; Xy /= xl; Xz /= xl;
    var Yx = Zy * Xz - Zz * Xy, Yy = Zz * Xx - Zx * Xz, Yz = Zx * Xy - Zy * Xx;
    var m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(Xx, Xy, Xz), new THREE.Vector3(Yx, Yy, Yz), new THREE.Vector3(Zx, Zy, Zz)
    );
    rig.head.quaternion.setFromRotationMatrix(m);

    /* muzzle world position (analytic - from the head basis, no stale matrix) */
    var ms = P.headLen / 0.78;
    var mzl = 0.76 * ms, mdn = -0.115 * ms;
    this.muzzle = this.muzzle || new THREE.Vector3();
    this.muzzle.set(
      hx + Yx * mdn + Zx * mzl,
      hy + Yy * mdn + Zy * mzl,
      hz + Yz * mdn + Zz * mzl
    );

    /* ripples while the muzzle touches the water */
    if (G3.isWater(this.muzzle.x, this.muzzle.z) && this.muzzle.y < 0.09) {
      if (t - this.lastRipple > 0.30) {
        this.lastRipple = t;
        G3.ripples.add(this.muzzle.x, this.muzzle.z, 0.18 + Math.random() * 0.12);
      }
    }
    /* drips while she lifts her head after drinking */
    if (anim.dripping && t - this.lastDrop > 0.14) {
      this.lastDrop = t;
      G3.drops.spawn(
        this.muzzle,
        new THREE.Vector3((Math.random() - 0.5) * 0.16, -0.25 - Math.random() * 0.3, (Math.random() - 0.5) * 0.16),
        0.030
      );
    }
  };

  function bez(a, b, c, t) {
    var it = 1 - t;
    return it * it * a + 2 * it * t * b + t * t * c;
  }

  /* ============================================================
     animals
     ============================================================ */
  var motherRig = G3.buildGiraffe(G3.giraffeParams('adult'));
  scene.add(motherRig.group);
  var calfRig = G3.buildGiraffe(G3.giraffeParams('calf'));
  scene.add(calfRig.group);

  var mother = new Walker(motherRig, {
    path: path, length: PATH_LEN, lane: 0, gap: 0, s0: 0, speedFactor: 1,
    sFn: motherDistance, vFn: motherVelocity
  });
  var calf = new Walker(calfRig, {
    path: path, length: PATH_LEN, lane: 1.32, gap: 2.85, s0: -2.85,
    speedFactor: 1.17, leader: mother
  });

  /* ============================================================
     orbit camera (mouse)
     ============================================================ */
  var cam = {
    theta: parseFloat(G3.url.theta || '2.52'),
    phi: parseFloat(G3.url.phi || '1.30'),
    radius: parseFloat(G3.url.radius || '15'),
    target: new THREE.Vector3(
      parseFloat(G3.url.tx || '-3.6'),
      parseFloat(G3.url.ty || '1.9'),
      parseFloat(G3.url.tz || '-3.2')
    )
  };
  var dragging = false, lastX = 0, lastY = 0;
  var el = renderer.domElement;
  el.style.touchAction = 'none';

  function pointerDown(e) {
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    if (el.setPointerCapture && e.pointerId !== undefined) {
      try { el.setPointerCapture(e.pointerId); } catch (err) { }
    }
  }
  function pointerMove(e) {
    if (!dragging) return;
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    cam.theta -= dx * 0.0052;
    cam.phi = clamp(cam.phi - dy * 0.0052, 0.16, 1.53);
  }
  function pointerUp() { dragging = false; }
  el.addEventListener('pointerdown', pointerDown);
  window.addEventListener('pointermove', pointerMove);
  window.addEventListener('pointerup', pointerUp);
  window.addEventListener('pointercancel', pointerUp);
  el.addEventListener('wheel', function (e) {
    e.preventDefault();
    cam.radius = clamp(cam.radius * Math.exp(e.deltaY * 0.0011), 6.5, 60);
  }, { passive: false });

  function updateCamera() {
    var sp = Math.sin(cam.phi), cp = Math.cos(cam.phi);
    camera.position.set(
      cam.target.x + cam.radius * sp * Math.sin(cam.theta),
      cam.target.y + cam.radius * cp,
      cam.target.z + cam.radius * sp * Math.cos(cam.theta)
    );
    /* never go under the ground */
    var minY = G3.terrainHeight(camera.position.x, camera.position.z) + 0.45;
    if (camera.position.y < minY) camera.position.y = minY;
    camera.lookAt(cam.target);
  }

  /* ============================================================
     main loop
     ============================================================ */
  var clock = new THREE.Clock();
  var hold = G3.url.hold !== undefined ? parseFloat(G3.url.hold) : null;
  var startAt = parseFloat(G3.url.t || '0');
  G3.time = startAt;

  var lastRippleAmbient = 0;

  /* one simulation step (dt may be 0 while frozen) */
  function stepSim(dt) {
    var t = G3.time % LOOP;
    G3.loopT = t;
    mother.sOffset = Math.floor(G3.time / LOOP) * PATH_LEN;

    /* --- timeline --- */
    var drink = drinkFactor(t);
    var stumble = stumbleFactor(t);
    var recover = recoverFactor(t);
    var shape = motherVelocity(t) / CRUISE;
    var animMother = {
      speedShape: shape,
      drink: drink,
      stumble: 0,
      recover: 0,
      gt: G3.time,
      dripping: t > T2 - 0.25 && t < T2 + 1.9
    };
    var animCalf = {
      speedShape: shape,
      drink: 0,
      stumble: stumble,
      recover: recover,
      gt: G3.time,
      dripping: false
    };

    mother.update(dt, t, animMother);
    calf.update(dt, t, animCalf);

    /* ambient ripplelets */
    if (dt > 0 && G3.time - lastRippleAmbient > 1.35) {
      lastRippleAmbient = G3.time;
      var a = Math.random() * G3.TAU, r = 0.6 + Math.random() * 3.2;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (G3.isWater(x, z)) G3.ripples.add(x, z, 0.06 + Math.random() * 0.07);
    }

    G3.ripples.update();
    if (dt > 0) G3.drops.update(dt);
    dust.rotation.y += dt * 0.012;
  }

  var primed = false;
  function animate() {
    /* in "still" mode only a single frame is rendered (fast headless tests) */
    if (G3.url.still === undefined) requestAnimationFrame(animate);
    if (hold !== null) {
      /* frozen mode: fast-forward the state to the requested time once */
      if (!primed) {
        primed = true;
        G3.time = 0;
        var st = 1 / 60;
        if (hold <= 0) {
          stepSim(0);
        } else {
          while (G3.time < hold - 1e-6) {
            G3.time = Math.min(hold, G3.time + st);
            stepSim(st);
          }
        }
      }
    } else {
      /* normal playback: everything runs off the same accumulated sim clock */
      var dt = Math.min(clock.getDelta(), 0.05);
      G3.time += dt;
      stepSim(dt);
    }

    updateCamera();
    renderer.render(scene, camera);
    G3.frames = (G3.frames || 0) + 1;

    if (G3.url.debug !== undefined) {
      try {
        var mr = mother.rig, cr = calf.rig;
        var t = G3.loopT;
        var rootDbg = new THREE.Vector3(0, mr.P.bodyD * 0.62, mr.P.bodyL * 0.39);
        mr.group.localToWorld(rootDbg);
        G3.dbg = {
          t: +t.toFixed(2),
          T1: +T1.toFixed(2),
          T2: +T2.toFixed(2),
          cruise: +CRUISE.toFixed(3),
          pathLen: +PATH_LEN.toFixed(2),
          mPos: [+mother.pos.x.toFixed(2), +mother.pos.z.toFixed(2)],
          mYaw: +mother.yaw.toFixed(2),
          mY: +mother.bodyY.toFixed(2),
          dip: +(mother.drinkDip || 0).toFixed(2),
          reach: +mother.drinkReach.toFixed(2),
          root: [+rootDbg.x.toFixed(2), +rootDbg.y.toFixed(2), +rootDbg.z.toFixed(2)],
          head: [+mr.head.position.x.toFixed(2), +mr.head.position.y.toFixed(2), +mr.head.position.z.toFixed(2)],
          segScale: +mr.neckSegs[0].scale.y.toFixed(2),
          segLen: +(mr.neckSegs[0].userData.len || -1).toFixed(2),
          muzzle: mother.muzzle ? [+mother.muzzle.x.toFixed(2), +mother.muzzle.y.toFixed(2), +mother.muzzle.z.toFixed(2)] : null,
          muzzleWater: mother.muzzle ? G3.isWater(mother.muzzle.x, mother.muzzle.z) : null,
          cPos: [+calf.pos.x.toFixed(2), +calf.pos.z.toFixed(2)],
          cS: +calf.s.toFixed(2),
          hooves: mother.feet.map(function (f) {
            return [+f.plant.x.toFixed(3), +f.plant.y.toFixed(3), +f.plant.z.toFixed(3)];
          }),
          steps: mother.stepCount
        };
        document.title = JSON.stringify(G3.dbg);
      } catch (err) {
        G3.dbg = { err: String(err && err.message || err) };
        document.title = 'DBGERR ' + G3.dbg.err;
      }
    }
  }

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  animate();
})();
