/* Scene, world, animation timeline, water ripples, droplets, camera orbit. */
'use strict';

(function () {
  var LOOP = 20.0;
  var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xdbd5c3, 0.0105);
  var camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 400);

  /* --------------------------------------------------------- sky dome */
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(240, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: [
        'varying vec3 vDir; uniform vec3 uSun;',
        'void main(){',
        ' float h=clamp(vDir.y*1.35+0.10,0.0,1.0);',
        ' vec3 horizon=vec3(0.87,0.84,0.75);',
        ' vec3 zenith=vec3(0.36,0.60,0.82);',
        ' vec3 col=mix(horizon,zenith,pow(h,0.75));',
        ' float sd=max(dot(normalize(vDir),uSun),0.0);',
        ' col+=vec3(1.0,0.82,0.55)*pow(sd,90.0)*0.85;',
        ' col+=vec3(1.0,0.90,0.72)*pow(sd,7.0)*0.16;',
        ' col=mix(col,vec3(0.93,0.91,0.84),pow(1.0-h,5.0)*0.55);',
        ' gl_FragColor=vec4(col,1.0);',
        '}'
      ].join('\n')
    })
  );
  scene.add(sky);

  /* ----------------------------------------------------------- lights */
  scene.add(new THREE.HemisphereLight(0xc4ddf2, 0x8a6c43, 1.05));
  var sun = new THREE.DirectionalLight(0xffe8c2, 2.35);
  sun.position.set(16, 26, -13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -24; sun.shadow.camera.right = 24;
  sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);
  sun.target.position.set(4, 0, 0);
  var fill = new THREE.DirectionalLight(0xa8c8ea, 0.42);
  fill.position.set(-14, 10, 16); scene.add(fill);

  /* ----------------------------------------------------------- terrain */
  var GS = 168, GEXT = 46;
  var gg = new THREE.PlaneGeometry(GEXT * 2, GEXT * 2, GS, GS);
  gg.rotateX(-Math.PI / 2);
  var gp = gg.attributes.position, gc = [];
  var cMud = new THREE.Color(0x6d5a40), cDry = new THREE.Color(0xc0ab79), cGrass = new THREE.Color(0xa8a066);
  var tmpC = new THREE.Color();
  for (var i = 0; i < gp.count; i++) {
    var x = gp.getX(i), z = gp.getZ(i);
    var h = U.terrainHeight(x, z);
    gp.setY(i, h);
    var d = U.basinD(x, z);
    var shore = U.smooth((h - 0.02) / 0.42);
    tmpC.copy(cMud).lerp(cDry, shore);
    var gv = U.noise2(x * 0.13 + 5, z * 0.13 + 9);
    tmpC.lerp(cGrass, 0.20 * gv * U.smooth((d - 0.8) / 0.5));
    var gr = 0.90 + 0.16 * U.noise2(x * 0.9, z * 0.9);
    gc.push(tmpC.r * gr, tmpC.g * gr, tmpC.b * gr);
  }
  gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  gg.computeVertexNormals();
  var groundMat = new THREE.MeshStandardMaterial({
    map: U.groundTexture(), vertexColors: true, roughness: 0.98
  });
  var ground = new THREE.Mesh(gg, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  /* ------------------------------------------------------------ water */
  var RN = 12;
  var rippleUniform = [];
  for (i = 0; i < RN; i++) rippleUniform.push(new THREE.Vector4(0, 0, -100, 0));
  var wg = new THREE.BufferGeometry();
  var wp = [], wuv = [], wi = [];
  var NX = 66, NZ = 48, WX = U.BASIN_X * 0.86, WZ = U.BASIN_Z * 0.86;
  var vid = 0;
  for (var iz = 0; iz < NZ; iz++) for (var ix = 0; ix < NX; ix++) {
    var ax = -WX + (ix / NX) * 2 * WX, bx = -WX + ((ix + 1) / NX) * 2 * WX;
    var az = -WZ + (iz / NZ) * 2 * WZ, bz = -WZ + ((iz + 1) / NZ) * 2 * WZ;
    var cx = (ax + bx) * 0.5, cz = (az + bz) * 0.5;
    if (U.basinD(cx, cz) > 0.855) continue;
    var corners = [[ax, az], [bx, az], [bx, bz], [ax, bz]];
    for (var q = 0; q < 4; q++) { wp.push(corners[q][0], 0, corners[q][1]); wuv.push(corners[q][0], corners[q][1]); }
    wi.push(vid, vid + 2, vid + 1, vid, vid + 3, vid + 2);
    vid += 4;
  }
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
  wg.setIndex(wi);
  var waterUniforms = {
    uTime: { value: 0 },
    uRipples: { value: rippleUniform },
    uSun: { value: new THREE.Vector3(16, 26, -13).normalize() },
    uCam: { value: new THREE.Vector3() }
  };
  var waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms, transparent: true, depthWrite: false,
    vertexShader: [
      'uniform float uTime; uniform vec4 uRipples[' + RN + '];',
      'varying vec3 vPos; varying vec3 vNrm;',
      'float waveH(vec2 p){',
      ' float t=uTime;',
      ' float y=0.013*sin(p.x*1.7+t*1.15)+0.011*sin(p.y*2.3-t*1.45)+0.008*sin((p.x+p.y)*3.1+t*0.8);',
      ' for(int i=0;i<' + RN + ';i++){',
      '   vec4 r=uRipples[i]; float age=t-r.z;',
      '   if(r.w>0.001 && age>0.0 && age<3.4){',
      '     float d=length(p-r.xy); float front=age*1.75;',
      '     float band=exp(-pow((d-front)/0.48,2.0));',
      '     y+=r.w*band*exp(-age*1.05)*sin((d-front)*15.0)*0.052;',
      '   }',
      ' }',
      ' return y;',
      '}',
      'void main(){',
      ' vec3 p=position; p.y+=waveH(p.xz);',
      ' float e=0.055;',
      ' float hx=waveH(p.xz+vec2(e,0.0))-waveH(p.xz-vec2(e,0.0));',
      ' float hz=waveH(p.xz+vec2(0.0,e))-waveH(p.xz-vec2(0.0,e));',
      ' vNrm=normalize(vec3(-hx/(2.0*e),1.0,-hz/(2.0*e)));',
      ' vPos=p;',
      ' gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);',
      '}'
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime; uniform vec4 uRipples[' + RN + '];',
      'uniform vec3 uSun; uniform vec3 uCam;',
      'varying vec3 vPos; varying vec3 vNrm;',
      'void main(){',
      ' vec3 N=normalize(vNrm); vec3 V=normalize(uCam-vPos); vec3 L=normalize(uSun);',
      ' float d=length(vec2(vPos.x/7.0,vPos.z/5.0));',
      ' vec3 deep=vec3(0.075,0.22,0.25); vec3 shallow=vec3(0.30,0.46,0.42);',
      ' vec3 col=mix(deep,shallow,smoothstep(0.15,0.80,d));',
      ' float fres=pow(1.0-max(dot(N,V),0.0),3.0);',
      ' col=mix(col,vec3(0.56,0.71,0.80),fres*0.72);',
      ' vec3 H=normalize(L+V);',
      ' float spec=pow(max(dot(N,H),0.0),110.0);',
      ' col+=vec3(1.0,0.93,0.78)*spec*0.95;',
      ' col+=vec3(0.9,0.95,1.0)*pow(max(dot(N,H),0.0),18.0)*0.055;',
      ' float rings=0.0;',
      ' for(int i=0;i<' + RN + ';i++){',
      '   vec4 r=uRipples[i]; float age=uTime-r.z;',
      '   if(r.w>0.001 && age>0.0 && age<3.4){',
      '     float dd=length(vPos.xz-r.xy); float front=age*1.75;',
      '     rings+=r.w*exp(-pow((dd-front)/0.20,2.0))*exp(-age*1.15);',
      '   }',
      ' }',
      ' col+=vec3(0.42,0.55,0.55)*clamp(rings,0.0,1.4)*0.32;',
      ' float foam=smoothstep(0.735,0.80,d)*(0.35+0.35*sin(vPos.x*4.0+vPos.z*3.0+uTime*0.8));',
      ' col=mix(col,vec3(0.78,0.80,0.72),foam*0.28);',
      ' float alpha=0.80+0.16*fres;',
      ' gl_FragColor=vec4(col,alpha);',
      '}'
    ].join('\n')
  });
  var water = new THREE.Mesh(wg, waterMat);
  water.position.y = U.WATER_Y;
  water.renderOrder = 2;
  scene.add(water);

  var ripples = [];
  function addRipple(x, z, amp, waveTime) {
    ripples.push({ x: x, z: z, amp: amp, t0: waveTime });
    if (ripples.length > RN) ripples.shift();
    for (var k = 0; k < RN; k++) {
      var r = ripples[ripples.length - 1 - k];
      if (r) rippleUniform[k].set(r.x, r.z, r.t0, r.amp);
      else rippleUniform[k].set(0, 0, -100, 0);
    }
  }

  /* -------------------------------------------------------- droplets */
  var dropMat = new THREE.MeshStandardMaterial({
    color: 0xd8f0f2, roughness: 0.10, metalness: 0.06,
    transparent: true, opacity: 0.94, emissive: 0x244048, emissiveIntensity: 0.3
  });
  var dropGeo = new THREE.SphereGeometry(1, 8, 6);
  var drops = [];
  for (i = 0; i < 22; i++) {
    var dm = new THREE.Mesh(dropGeo, dropMat);
    dm.visible = false; dm.castShadow = false;
    scene.add(dm);
    drops.push({ mesh: dm, alive: false, v: new THREE.Vector3() });
  }
  function spawnDrop(p, rnd) {
    for (var j = 0; j < drops.length; j++) {
      var D = drops[j];
      if (!D.alive) {
        D.alive = true; D.mesh.visible = true;
        D.mesh.position.copy(p);
        D.mesh.position.x += (rnd() - 0.5) * 0.07;
        D.mesh.position.z += (rnd() - 0.5) * 0.07;
        D.v.set((rnd() - 0.5) * 0.34 - 0.10, -0.15 - rnd() * 0.35, (rnd() - 0.5) * 0.30);
        return D;
      }
    }
    return null;
  }
  function updateDrops(dt, waveTime) {
    for (var j = 0; j < drops.length; j++) {
      var D = drops[j];
      if (!D.alive) continue;
      D.v.y -= 7.2 * dt;
      D.mesh.position.addScaledVector(D.v, dt);
      D.mesh.scale.set(0.058, 0.058 + Math.min(0.085, Math.abs(D.v.y) * 0.016), 0.058);
      if (D.mesh.position.y <= U.WATER_Y + 0.02) {
        var p = D.mesh.position;
        if (U.basinD(p.x, p.z) < 0.80) addRipple(p.x, p.z, 0.85 + Math.random() * 0.3, waveTime);
        D.alive = false; D.mesh.visible = false;
      }
    }
  }

  /* ------------------------------------------------------- vegetation */
  var rnd = U.rng(20251217);
  function placeScatter() {
    /* grass tufts as one instanced mesh */
    var blade = new THREE.BufferGeometry();
    var bp = [], bi = [], bcount = 0;
    var addBlade = function (ox, oz, ang, h, w) {
      var ca = Math.cos(ang), sa = Math.sin(ang);
      var a = [ox - w * sa * 0.5, 0, oz + w * ca * 0.5];
      var b = [ox + w * sa * 0.5, 0, oz - w * ca * 0.5];
      var c = [ox + ca * h * 0.18, h, oz + sa * h * 0.18];
      bp.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      bi.push(bcount, bcount + 1, bcount + 2); bcount += 3;
    };
    for (var b = 0; b < 3; b++) addBlade(0, 0, b * 2.094, 0.30 + rnd() * 0.12, 0.09);
    blade.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    blade.setIndex(bi); blade.computeVertexNormals();
    var gm = new THREE.MeshStandardMaterial({ color: 0x9e9a5c, side: THREE.DoubleSide, roughness: 1 });
    var COUNT = 1250;
    var inst = new THREE.InstancedMesh(blade, gm, COUNT);
    inst.castShadow = false; inst.receiveShadow = true;
    var mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    var col = new THREE.Color(), used = 0, guard = 0;
    while (used < COUNT && guard++ < COUNT * 12) {
      var gx = (rnd() - 0.5) * 70, gz = (rnd() - 0.5) * 62;
      var gh = U.terrainHeight(gx, gz);
      var gd = U.basinD(gx, gz);
      if (gh < 0.14 || gd < 0.79) continue;
      var s = 0.55 + rnd() * 0.9 * (gd < 1.05 ? 0.7 : 1);
      pos.set(gx, gh - 0.015, gz);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.283);
      sc.set(s, s * (0.7 + rnd() * 0.8), s);
      mtx.compose(pos, q, sc); inst.setMatrixAt(used, mtx);
      col.setHSL(0.13 + rnd() * 0.06, 0.24 + rnd() * 0.16, 0.34 + rnd() * 0.18);
      inst.setColorAt(used, col);
      used++;
    }
    inst.count = used;
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);

    /* grass-free rocks */
    var rockMat = new THREE.MeshStandardMaterial({ color: 0x786f5e, roughness: 0.96, flatShading: true });
    var rockGeo = new THREE.IcosahedronGeometry(1, 0);
    for (var r = 0; r < 34; r++) {
      var rx = (rnd() - 0.5) * 58, rz = (rnd() - 0.5) * 52;
      var rh = U.terrainHeight(rx, rz);
      if (rh < 0.20 || U.basinD(rx, rz) < 0.82) continue;
      var rm = new THREE.Mesh(rockGeo, rockMat);
      var rs = 0.13 + rnd() * 0.42;
      rm.scale.set(rs * (1 + rnd()), rs * (0.45 + rnd() * 0.4), rs * (0.8 + rnd()));
      rm.position.set(rx, rh - rs * 0.18, rz);
      rm.rotation.set(rnd(), rnd() * 6.283, rnd() * 0.4);
      rm.castShadow = true; rm.receiveShadow = true;
      scene.add(rm);
    }

    /* reeds around the muddy shore */
    var reedMat = new THREE.MeshStandardMaterial({ color: 0x66734a, roughness: 0.95, side: THREE.DoubleSide });
    var reedGeo = U.coneTuft(0.5, 0.022, reedMat, 5);
    var reeds = new THREE.InstancedMesh(reedGeo.geometry, reedMat, 420);
    var nUsed = 0;
    for (var rr = 0; rr < 420; rr++) {
      var ang = rnd() * 6.283, dd = 0.765 + rnd() * 0.10;
      var px = Math.cos(ang) * U.BASIN_X * dd, pz = Math.sin(ang) * U.BASIN_Z * dd;
      var ph = U.terrainHeight(px, pz);
      if (ph < 0.02 || ph > 0.42) continue;
      pos.set(px, ph - 0.02, pz);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.283);
      var ss = 0.55 + rnd() * 0.85;
      sc.set(ss, ss * (0.8 + rnd() * 0.9), ss);
      mtx.compose(pos, q, sc);
      reeds.setMatrixAt(nUsed, mtx);
      col.setHSL(0.20 + rnd() * 0.06, 0.25, 0.25 + rnd() * 0.13);
      reeds.setColorAt(nUsed, col);
      nUsed++;
    }
    reeds.count = nUsed;
    reeds.instanceMatrix.needsUpdate = true;
    scene.add(reeds);

    /* flat-topped acacia trees in the distance */
    var barkMat = new THREE.MeshStandardMaterial({ color: 0x6b5038, roughness: 1 });
    var leafMat = new THREE.MeshStandardMaterial({ color: 0x5c7142, roughness: 0.95, flatShading: true });
    var trees = [[-18, -14, 1.0], [20, -16, 0.85], [-21, 9, 0.75], [22, 12, 0.95], [-9, -22, 0.7], [8, 21, 0.8]];
    for (var ti = 0; ti < trees.length; ti++) {
      var T = trees[ti], tx = T[0], tz = T[1], ts = T[2];
      var th = U.terrainHeight(tx, tz);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.10 * ts, 0.24 * ts, 2.5 * ts, 7), barkMat);
      trunk.position.set(tx, th + 1.25 * ts, tz);
      trunk.rotation.z = (rnd() - 0.5) * 0.18;
      trunk.castShadow = true; scene.add(trunk);
      for (var br = 0; br < 4; br++) {
        var ba = rnd() * 6.283;
        var branch = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * ts, 0.085 * ts, 1.5 * ts, 5), barkMat);
        branch.position.set(tx + Math.cos(ba) * 0.48 * ts, th + 2.35 * ts, tz + Math.sin(ba) * 0.48 * ts);
        branch.rotation.z = Math.cos(ba) * 1.05; branch.rotation.x = Math.sin(ba) * 1.05;
        branch.castShadow = true; scene.add(branch);
      }
      for (var cp = 0; cp < 5; cp++) {
        var canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), leafMat);
        canopy.scale.set((1.1 + rnd() * 0.9) * ts, (0.24 + rnd() * 0.12) * ts, (0.9 + rnd() * 0.7) * ts);
        canopy.position.set(tx + (rnd() - 0.5) * 2.4 * ts, th + (2.6 + rnd() * 0.35) * ts, tz + (rnd() - 0.5) * 2.0 * ts);
        canopy.castShadow = true; scene.add(canopy);
      }
    }
  }
  placeScatter();

  /* ----------------------------------------------------------- animals */
  var mother = G.build(G.ADULT);
  var calf = G.build(G.CALF);
  scene.add(mother.root); scene.add(calf.root);


  /* ------------------------------------------------------------- path */
  var WP = [[12.6, -3.2], [10.3, -1.7], [6.15, 0.55], [7.4, 3.0], [10.4, 4.6], [13.6, 2.7], [14.4, -0.8]];
  var SPS = 26;
  var spline = U.closedSpline(WP, SPS);
  var cum = [0], totalLen = 0;
  for (i = 1; i <= spline.length; i++) {
    var a = spline[i - 1], bpt = spline[i % spline.length];
    totalLen += a.distanceTo(bpt);
    cum.push(totalLen);
  }
  var uW = cum[2 * SPS];    /* arc length at the drinking waypoint */
  var L = totalLen;

  function splineAt(u) {
    u = ((u % L) + L) % L;
    var lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) { var mid = (lo + hi) >> 1; if (cum[mid] <= u) lo = mid; else hi = mid; }
    var seg = cum[hi] - cum[lo];
    var f = seg > 0 ? (u - cum[lo]) / seg : 0;
    var p0 = spline[lo % spline.length], p1 = spline[hi % spline.length];
    return new THREE.Vector2(U.lerp(p0.x, p1.x, f), U.lerp(p0.y, p1.y, f));
  }

  /* near-constant walking speed with smooth acceleration / deceleration */
  function pace(x) {
    var a = 0.17;
    x = U.clamp(x, 0, 1);
    var I;
    if (x < a) { var s = x / a; I = a * (s * s * s - 0.5 * Math.pow(s, 4)); }
    else if (x <= 1 - a) I = x - a * 0.5;
    else { var s2 = (1 - x) / a; I = (1 - a) - a * (Math.pow(s2, 3) - 0.5 * Math.pow(s2, 4)); }
    return I / (1 - a);
  }

  function pathU(t) {
    if (t < 4.6) return uW * pace(t / 4.6);
    if (t < 9.3) return uW;
    return uW + (L - uW) * pace((t - 9.3) / (LOOP - 9.3));
  }

  function motherPos(t) {
    t = ((t % LOOP) + LOOP) % LOOP;
    var p = splineAt(pathU(t));
    return new THREE.Vector3(p.x, U.terrainHeight(p.x, p.y), p.y);
  }

  var drinkYaw = -Math.atan2(0.50 - 0.55, 4.65 - 6.15); /* facing the water */
  function angleLerp(a, b, t) {
    var d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    return a + d * t;
  }
  function motherYaw(t) {
    var p0 = motherPos(t), p1 = motherPos(t + 0.30), p2 = motherPos(t + 0.85);
    var dx = p2.x - p0.x, dz = p2.z - p0.z;
    if (Math.hypot(dx, dz) < 0.10) { dx = p1.x - p0.x; dz = p1.z - p0.z; }
    var tangent = Math.hypot(dx, dz) > 0.0001 ? -Math.atan2(dz, dx) : drinkYaw;
    var hold = U.key([[0, 0], [4.15, 0], [4.95, 1], [8.95, 1], [10.35, 0], [20, 0]], t);
    return angleLerp(tangent, drinkYaw, hold);
  }

  /* The calf follows a fixed distance behind along the same closed path, with
     a small lateral offset.  A spatial (arc-length) lag keeps its speed equal
     to the mother's even on tight turns, so it never has to sprint to keep up
     and the two bodies always stay separated. */
  var LAG = 2.90, LATERAL = 0.88;
  function calfFrame(u) {
    var p = splineAt(u);
    var a = splineAt(u - 0.55), b = splineAt(u + 0.55);
    var dx = b.x - a.x, dz = b.y - a.y;
    var len = Math.hypot(dx, dz) || 1;
    var tx = dx / len, tz = dz / len;
    return { p: p, tx: tx, tz: tz };
  }
  function calfU(t) { return pathU(t) - LAG; }
  function calfPos(t) {
    var u = calfU(t);
    var F = calfFrame(u);
    var fx = F.tx, fz = F.tz;
    var x = F.p.x - fz * LATERAL, z = F.p.y + fx * LATERAL;
    /* the stumble: a lurch forward and sideways, then a wobbling recovery */
    var amp = stumbleAmp(t);
    x += fx * (0.38 * amp) - fz * (0.09 * amp * Math.sin(t * 7.0));
    z += fz * (0.38 * amp) + fx * (0.09 * amp * Math.sin(t * 7.0));
    return new THREE.Vector3(x, U.terrainHeight(x, z), z);
  }
  function calfYaw(t) {
    var F = calfFrame(calfU(t));
    return -Math.atan2(F.tz, F.tx) + 0.14 * wobble(t) * Math.sin(t * 7.5);
  }
  function stumbleAmp(t) {
    return U.key([[0, 0], [10.10, 0], [10.42, 0.65], [10.85, 1.0], [11.25, 0.45], [11.65, 0.18], [12.05, 0], [20, 0]], t);
  }
  function wobble(t) { return stumbleAmp(t); }

  /* Choose strides that divide the closed circuit an integer number of times,
     so the gait phase is identical at t=0 and t=20 (a seamless loop). */
  G.ADULT.stride = L / Math.max(1, Math.round(L / 1.92));
  var calfLen = 0, prevCalf = null;
  for (var ci = 0; ci <= 400; ci++) {
    var cc = calfPos(ci / 400 * LOOP);
    if (prevCalf) calfLen += cc.distanceTo(prevCalf);
    prevCalf = cc;
  }
  G.CALF.stride = calfLen / Math.max(1, Math.round(calfLen / 1.10));

  /* ---------------------------------------------------- state helpers */
  function drinkBlend(t) {
    return U.key([[0, 0], [4.65, 0], [5.65, 1], [7.95, 1], [8.92, 0], [20, 0]], t);
  }
  function headLift(t) { /* 1 while the muzzle is rising and shedding water */
    return U.key([[0, 0], [7.95, 0], [8.18, 1], [9.15, 1], [9.55, 0], [20, 0]], t);
  }

  var lastMuzzleRipple = -1, lastDrip = -1, frame = 0;

  function buildState(rig, t, pos, yaw, speed, isCalf, dt) {
    var P = rig.P;
    var st = {
      pos: pos, yaw: yaw, speed: speed, t: t,
      bodyDrop: 0, bodyPitch: 0, bodyRoll: 0, bob: 0, nod: 0,
      drinkBlend: 0, neckTarget: null, sway: 0, stumble: 0
    };
    var wob = wobble(t);
    if (!isCalf) {
      var db = drinkBlend(t);
      st.drinkBlend = db;
      st.bodyDrop = -0.80 * db;
      st.bodyPitch = -0.27 * db;
      var fwdX = Math.cos(yaw), fwdZ = -Math.sin(yaw);
      var tx = 3.60, tz = 0.50;
      st.neckTarget = {
        s: (tx - pos.x) * fwdX + (tz - pos.z) * fwdZ,
        y: U.WATER_Y + 0.035 - pos.y
      };
      st.sway = 0.020 * Math.sin(t * 0.9) + 0.012 * Math.sin(t * 2.1);
    } else {
      st.bodyRoll = 0.035 * Math.sin(t * 2.6) + 0.24 * wob * Math.sin(t * 9.0);
      st.bodyPitch = -0.22 * wob + 0.10 * wob * Math.sin(t * 9.0);
      st.bodyDrop = -0.28 * wob;
      st.sway = 0.035 * Math.sin(t * 1.7) + 0.24 * wob * Math.sin(t * 10.0);
      st.stumble = wob;
      /* nose dives at the trip, then is pulled back up as balance returns */
      st.nodOffset = U.key([[0, 0], [10.15, 0], [10.45, -0.62], [10.80, -0.34], [11.25, 0.12], [11.75, 0], [20, 0]], t);
      st.yaw = yaw + 0.16 * wob * Math.sin(t * 8.0);
      st.speed = speed * (1 - 0.75 * wob);
    }
    /* subtle body bob driven by gait phase (only while actually walking) */
    st.bob = 0.035 * Math.sin(rig.phase * Math.PI * 4) * U.clamp(speed / 1.3, 0, 1);
    return st;
  }

  /* one clumsy, airborne trip-step for the calf */
  function stumbleStep(rig, t, pos, yaw) {
    var L = rig.legs[0]; /* left front */
    if (t > 10.28 && t < 11.05) {
      if (!L.override) {
        var R = new THREE.Matrix4().makeRotationY(yaw);
        var fwd = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        var from = L.foot.clone();
        var to = L.neutral.clone().applyMatrix4(R).add(pos).addScaledVector(fwd, 0.60);
        to.z += 0.18; to.y = U.terrainHeight(to.x, to.z) + 0.012;
        L.override = { from: from, to: to, lift: 0.34, w: 0 };
      }
      L.override.w = (t - 10.28) / 0.77;
    } else if (L.override) {
      L.plant.copy(L.override.to);
      L.foot.copy(L.override.to);
      L.inStance = true;
      L.override = null;
    }
  }

  /* --------------------------------------------------------- controls */
  var orbit = { theta: 0.86, phi: 1.24, radius: 19.0, tTheta: 0.86, tPhi: 1.24, tRadius: 19.0 };
  var target = new THREE.Vector3(6.3, 1.85, 0.2);
  var dragging = false, lastX = 0, lastY = 0, interacted = false;
  var cv = renderer.domElement;
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', function (e) {
    dragging = true; interacted = true; lastX = e.clientX; lastY = e.clientY;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    orbit.tTheta -= (e.clientX - lastX) * 0.0052;
    orbit.tPhi = U.clamp(orbit.tPhi - (e.clientY - lastY) * 0.0045, 0.18, 1.47);
    lastX = e.clientX; lastY = e.clientY;
  });
  cv.addEventListener('pointerup', function () { dragging = false; });
  cv.addEventListener('pointercancel', function () { dragging = false; });
  cv.addEventListener('wheel', function (e) {
    e.preventDefault(); interacted = true;
    orbit.tRadius = U.clamp(orbit.tRadius * (1 + e.deltaY * 0.0011), 9, 70);
  }, { passive: false });
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ------------------------------------------------------------ loop */
  var fixedT = null;
  var m = /[?&]t=([\d.]+)/.exec(location.search);
  if (m) fixedT = parseFloat(m[1]);
  var dbg = /[?&]dbg=1/.test(location.search);
  var forcePhase = null;
  var pm = /[?&]phase=([\d.]+)/.exec(location.search);
  if (pm) forcePhase = parseFloat(pm[1]);
  var dropRnd = U.rng(8181);
  var clock = new THREE.Clock();
  var elapsed = 0, loopCount = 0, prevT = 0;

  function step(t, dt, waveTime) {
    waterUniforms.uTime.value = waveTime;

    /* state of both animals */
    var mp = motherPos(t), cp = calfPos(t);
    var my = motherYaw(t), cy = calfYaw(t);
    var mspeed = motherPos(t + 0.035).distanceTo(motherPos(t - 0.035)) / 0.07;
    var cspeed = calfPos(t + 0.035).distanceTo(calfPos(t - 0.035)) / 0.07;
    if (frame === 0) { G.initGait(mother, mp, my); G.initGait(calf, cp, cy); }
    if (loopCount > 0 && frame > 0 && fixedT === null) {
      /* seamless gait phase across the loop boundary */
      mother.phase -= Math.round(mother.phase);
      calf.phase -= Math.round(calf.phase);
      loopCount = 0;
    }
    if (forcePhase !== null) { mother.phase = forcePhase; calf.phase = forcePhase; }
    stumbleStep(calf, t, cp, cy);
    var mst = buildState(mother, t, mp, my, mspeed, false, dt);
    var cst = buildState(calf, t, cp, cy, cspeed, true, dt);
    var muzzle = G.update(mother, mst, dt);
    G.update(calf, cst, dt);

    /* ripples where the muzzle touches the water */
    var db = drinkBlend(t);
    if (db > 0.93 && t >= 5.6 && t <= 7.95 && muzzle.y < 0.34 && t - lastMuzzleRipple > 0.20) {
      lastMuzzleRipple = t;
      addRipple(muzzle.x + (dropRnd() - 0.5) * 0.16, muzzle.z + (dropRnd() - 0.5) * 0.16,
        0.50 + dropRnd() * 0.30, waveTime);
    }
    /* soft rings where the front hooves break the water surface on arrival */
    if (t > 4.72 && t < 4.80 && frame > 2) {
      for (var fl = 0; fl < 2; fl++) {
        var fp = mother.legs[fl * 2].plant;
        if (U.basinD(fp.x, fp.z) < 0.80) addRipple(fp.x, fp.z, 0.55, waveTime);
      }
    }
    /* droplets falling from the mother's mouth as she lifts her head */
    var hl = headLift(t);
    if (hl > 0.5 && t - lastDrip > 0.105) {
      lastDrip = t;
      spawnDrop(muzzle, dropRnd);
      if (dropRnd() < 0.45) spawnDrop(muzzle, dropRnd);
    }
    updateDrops(dt, waveTime);

    if (dbg) {
      document.title = JSON.stringify({ t: +t.toFixed(2), frame: frame,
        muzzle: [+muzzle.x.toFixed(2), +muzzle.y.toFixed(2), +muzzle.z.toFixed(2)],
        db: +db.toFixed(2), ms: +mspeed.toFixed(2), cs: +cspeed.toFixed(2),
        mp: [+mp.x.toFixed(2), +mp.z.toFixed(2)], cp: [+cp.x.toFixed(2), +cp.z.toFixed(2)],
        phase: +mother.phase.toFixed(2), cphase: +calf.phase.toFixed(2),
        drops: drops.filter(function (d) { return d.alive; }).length, rip: ripples.length });
    }
    frame++;
  }

  var prerolled = false;
  function animate() {
    var dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    var t = fixedT !== null ? fixedT : (elapsed % LOOP);
    if (t < prevT - 1) loopCount++;
    prevT = t;
    var waveTime = fixedT !== null ? fixedT : elapsed;

    /* deterministic warm-up so a frozen debug frame shows the full state */
    if (fixedT !== null && !prerolled) {
      prerolled = true;
      var sd = 1 / 45;
      for (var s = 0; s < fixedT; s += sd) step(s, sd, s);
    }

    if (!interacted && fixedT === null) orbit.tTheta += dt * 0.012;
    orbit.theta += (orbit.tTheta - orbit.theta) * Math.min(1, dt * 7);
    orbit.phi += (orbit.tPhi - orbit.phi) * Math.min(1, dt * 7);
    orbit.radius += (orbit.tRadius - orbit.radius) * Math.min(1, dt * 7);
    camera.position.set(
      target.x + orbit.radius * Math.sin(orbit.phi) * Math.cos(orbit.theta),
      target.y + orbit.radius * Math.cos(orbit.phi),
      target.z + orbit.radius * Math.sin(orbit.phi) * Math.sin(orbit.theta)
    );
    camera.lookAt(target);
    waterUniforms.uCam.value.copy(camera.position);

    step(t, dt, waveTime);
    renderer.render(scene, camera);
  }
  if (dbg) window.__dbg = { mother: mother, calf: calf, ripples: ripples, drops: drops, camera: camera, orbit: orbit };
  renderer.setAnimationLoop(animate);
})();
