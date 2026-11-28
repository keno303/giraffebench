/* Fieldnotes — a self-contained, procedurally modeled walking giraffe.
   Three.js is vendored locally so this also works from a file:// URL. */
(() => {
  'use strict';

  const container = document.getElementById('scene');
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xece7d7, 0.018);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 180);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const mat = (color, roughness = 0.88, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const coatBase = mat('#dfb77a');
  const honey = mat('#d4a363');
  const light = mat('#e4c995');
  const lightMuzzle = mat('#d9b188');
  const dark = mat('#493126');
  const hoofMat = mat('#4b4032', 0.95);
  const maneMat = mat('#765036');
  const insideEar = mat('#ae775b');
  const eyeMat = mat('#241e1b', 0.21);

  // Seeded randomness keeps coat markings and scenery unchanged between reloads.
  let seed = 20261127;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

  function coatTexture(cols, rows, background, darkColor, sizeX = 1024, sizeY = 512) {
    const canvas = document.createElement('canvas');
    canvas.width = sizeX; canvas.height = sizeY;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, sizeX, sizeY);
    const cellW = sizeX / cols, cellH = sizeY / rows;
    const centers = [];
    for (let row = -2; row <= rows+1; row++) {
      const line=[];
      for (let col = -2; col <= cols+1; col++) {
        line.push([(col+.5+(random()-.5)*.38+(row%2)*.24)*cellW,
                   (row+.5+(random()-.5)*.40)*cellH]);
      }
      centers.push(line);
    }
    for (let row = 1; row < rows+3; row++) {
      for (let col = 1; col < cols+3; col++) {
        const [cx,cy]=centers[row][col];
        let polygon=[[-cellW*2,-cellH*2],[cellW*2,-cellH*2],[cellW*2,cellH*2],[-cellW*2,cellH*2]]
          .map(([x,y])=>[x+cx,y+cy]);
        // Clip a cell against its neighbors' perpendicular bisectors. The
        // shrunken cells leave a network of cream-colored hide between patches.
        for(let rr=row-2;rr<=row+2;rr++)for(let cc=col-2;cc<=col+2;cc++) {
          if(rr<0||cc<0||rr>=centers.length||cc>=centers[rr].length)continue;
          if(rr===row&&cc===col)continue;
          const [nx,ny]=centers[rr][cc], vx=nx-cx,vy=ny-cy;
          const mx=(nx+cx)/2,my=(ny+cy)/2;
          const clipped=[];
          for(let i=0;i<polygon.length;i++) {
            const a=polygon[i],b=polygon[(i+1)%polygon.length];
            const da=(a[0]-mx)*vx+(a[1]-my)*vy;
            const db=(b[0]-mx)*vx+(b[1]-my)*vy;
            if(da<=0)clipped.push(a);
            if((da<0&&db>0)||(da>0&&db<0)) {
              const t=da/(da-db);
              clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
            }
          }
          polygon=clipped;
          if(!polygon.length)break;
        }
        if(polygon.length<3)continue;
        const shrink=.87+random()*.045;
        ctx.beginPath();
        polygon.forEach(([x,y],i)=>{
          const px=cx+(x-cx)*shrink,py=cy+(y-cy)*shrink;
          if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
        });
        ctx.closePath();
        const glow = ctx.createRadialGradient(cx-cellW*.14, cy-cellH*.19, 1, cx, cy, Math.max(cellW,cellH)*.85);
        glow.addColorStop(0, random() > 0.5 ? '#ad682d' : '#b57131');
        glow.addColorStop(0.62, darkColor);
        glow.addColorStop(1, '#9a602f');
        ctx.fillStyle = glow;
        ctx.fill();
        ctx.strokeStyle = 'rgba(249,218,163,.22)';
        ctx.lineWidth = Math.max(1.5, cellW * .017);
        ctx.stroke();
      }
    }
    // Tiny variations in the pale network keep the hide from looking flat.
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = random() > .5 ? 'rgba(255,239,195,.10)' : 'rgba(95,56,27,.035)';
      ctx.beginPath();
      ctx.arc(random()*sizeX, random()*sizeY, random()*1.5+.3, 0, Math.PI*2);
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    return texture;
  }

  const bodyCoat = mat('#ffffff', .95, { map: coatTexture(13, 8, '#e8c188', '#985425') });
  const neckCoat = mat('#ffffff', .96, { map: coatTexture(9, 15, '#e6bd7e', '#945023', 768, 1024) });
  const legCoat = mat('#ffffff', .96, { map: coatTexture(9, 10, '#e7bd81', '#9a5a2b', 512, 512) });

  const sphereGeo = new THREE.SphereGeometry(1, 32, 20);
  function ellipsoid(parent, material, position, scale, rotationZ = 0) {
    const m = new THREE.Mesh(sphereGeo, material);
    m.position.set(...position);
    m.scale.set(...scale);
    m.rotation.z = rotationZ;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function cylinder(parent, top, bottom, length, material, position, sides = 16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, length, sides, 1), material);
    m.position.set(...position);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function curveTube(parent, pts, radius, material, segments = 24) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  // Ring-built organic shapes allow the neck and ears to taper without the
  // stacked-cylinder silhouette common in simple procedural animals.
  function organicTube(parent, rings, material, radial = 18) {
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const previous = rings[Math.max(0,i-1)], next = rings[Math.min(rings.length-1,i+1)];
      const dx = next[0]-previous[0], dy = next[1]-previous[1];
      const length = Math.hypot(dx,dy) || 1;
      const nx = dy/length, ny = -dx/length;
      for (let j = 0; j <= radial; j++) {
        const a = j/radial * Math.PI*2;
        positions.push(r[0] + nx*Math.cos(a)*r[3], r[1] + ny*Math.cos(a)*r[3], r[2] + Math.sin(a)*r[4]);
        uvs.push(j/radial, i/(rings.length-1));
        if (i && j) {
          const v = i*(radial+1)+j;
          indices.push(v, v-1, v-radial-2, v, v-radial-2, v-radial-1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function torsoMesh(parent) {
    // x, centre-y, vertical radius, depth radius: one continuous hide.
    const rings = [
      [-1.84,2.34,.045,.055],[-1.77,2.33,.32,.30],
      [-1.61,2.34,.49,.46],[-1.37,2.34,.57,.52],
      [-1.02,2.34,.57,.55],[-.60,2.36,.54,.55],
      [-.18,2.36,.56,.54],[.16,2.37,.59,.52],
      [.43,2.35,.62,.49],[.64,2.29,.55,.42],
      [.75,2.15,.44,.34],[.77,1.96,.26,.26],
      [.72,1.88,.065,.09]
    ];
    const radial=28, positions=[],uvs=[],indices=[];
    rings.forEach(([x,y,ry,rz],i)=>{
      for(let j=0;j<=radial;j++) {
        const a=j/radial*Math.PI*2;
        positions.push(x,y+Math.sin(a)*ry,Math.cos(a)*rz);
        uvs.push(j/radial,i/(rings.length-1));
        if(i&&j) {
          const v=i*(radial+1)+j;
          indices.push(v,v-radial-1,v-radial-2,v,v-radial-2,v-1);
        }
      }
    });
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geo.setIndex(indices);geo.computeVertexNormals();
    const body=new THREE.Mesh(geo,bodyCoat);
    body.castShadow=body.receiveShadow=true;
    parent.add(body);
  }

  const giraffe = new THREE.Group();
  scene.add(giraffe);
  const torso = new THREE.Group();
  giraffe.add(torso);
  torsoMesh(torso);
  ellipsoid(torso, light, [-.32,1.88,0], [.88,.12,.36], -.05);

  const neck = new THREE.Group();
  torso.add(neck);
  // Smooth S-curve leaning forwards from the chest; values are [x,y,z,depth,width].
  const neckRings = [
    [.47,2.38,0,.36,.38],[.55,2.55,0,.34,.34],[.64,2.78,0,.30,.29],
    [.69,3.03,0,.25,.25],[.73,3.32,0,.225,.215],[.78,3.62,0,.21,.19],
    [.85,3.92,0,.195,.175],[.93,4.22,0,.18,.16],[1.02,4.50,0,.165,.15],
    [1.10,4.74,0,.165,.155],[1.15,4.90,0,.18,.17]
  ];
  organicTube(neck, neckRings, neckCoat, 24);

  // A short dark mane follows the back of the neck, with many individual tips.
  curveTube(neck, [[.18,2.71,0],[.44,3.24,0],[.57,3.87,0],[.72,4.46,0],[.86,4.82,0]], .048, maneMat, 35);
  for (let i = 0; i < 28; i++) {
    const t = i/27;
    const y = 2.75 + t*2.03;
    const x = .21 + .63*t + .045*Math.sin(t*4);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(.048 + .013*random(), .15 + .08*random(), 5), maneMat);
    spike.position.set(x-.057,y,0);
    spike.rotation.z = -.55;
    spike.castShadow = true;
    neck.add(spike);
  }

  const head = new THREE.Group();
  head.position.set(1.15,4.88,0);
  neck.add(head);
  ellipsoid(head, coatBase, [.14,.08,0], [.41,.223,.212], -.11);
  ellipsoid(head, coatBase, [.12,.19,0], [.29,.145,.195], -.10);
  ellipsoid(head, lightMuzzle, [.52,-.013,0], [.355,.166,.189], .065);
  ellipsoid(head, light, [.59,-.091,0], [.225,.093,.166], .055);
  // Lips and nostrils are present on both sides, for a credible orbit view.
  for (const s of [-1,1]) {
    ellipsoid(head, light, [.10,.14,s*.188], [.155,.083,.023], -.1);
    ellipsoid(head, dark, [.220,.14,s*.201], [.050,.052,.025]);
    ellipsoid(head, eyeMat, [.230,.145,s*.224], [.036,.037,.019]);
    ellipsoid(head, mat('#fff2d8',.18), [.237,.16,s*.243], [.010,.011,.006]);
    curveTube(head, [[.14,.214,s*.205],[.21,.225,s*.225],[.27,.204,s*.208]], .009, honey, 9);
    ellipsoid(head, dark, [.712,.015,s*.13], [.031,.023,.017], -.25);
    curveTube(head, [[.49,-.128,s*.181],[.60,-.143,s*.182],[.71,-.111,s*.16]], .006, honey, 12);
    // Long leaf-shaped ears, pale outside, dusty pink within.
    organicTube(head, [[-.10,.22,s*.16,.08,.08],[-.23,.30,s*.30,.115,.095],[-.33,.40,s*.49,.082,.065],[-.37,.43,s*.57,.006,.009]], coatBase, 10);
    ellipsoid(head, insideEar, [-.28,.366,s*.395], [.14,.027,.072], -.58);
    // Paired ossicones (the skin-covered horn structures).
    const horn = cylinder(head,.063,.078,.32,coatBase,[.008,.435,s*.125],10);
    horn.rotation.z = .18;
    ellipsoid(head, dark, [-.023,.601,s*.13], [.063,.068,.061]);
  }
  ellipsoid(head, maneMat, [-.16,.32,0], [.09,.12,.115],-.35);

  const tail = new THREE.Group();
  tail.position.set(-1.83,2.42,0);
  torso.add(tail);
  curveTube(tail, [[0,0,0],[-.20,-.27,0],[-.32,-.60,0],[-.29,-.91,0]], .046, honey);
  ellipsoid(tail, dark, [-.28,-.99,0], [.085,.26,.086], -.11);
  for(let i=0;i<9;i++) {
    const a=i*2.4;
    curveTube(tail,[[-.28,-.93,0],[-.28+Math.sin(a)*.045,-1.12,Math.cos(a)*.04],[-.27+Math.sin(a)*.065,-1.23-random()*.09,Math.cos(a)*.055]],.008,dark,8);
  }

  const legs = [];
  function buildLeg(x, z, hind, phase) {
    const hip = new THREE.Group();
    hip.position.set(x,2.01,z);
    giraffe.add(hip); // driven separately from the bobbing torso
    ellipsoid(hip, bodyCoat, [0,-.18,0], [hind?.245:.215,.42,.205], hind?-.16:.08);
    const thigh = cylinder(hip,hind?.18:.16,.115,.79,legCoat,[hind?.045:0,-.48,0]);
    thigh.rotation.z = hind?-.13:.02;
    ellipsoid(hip, legCoat, [hind?.09:0,-.82,0], [.121,.14,.115]);
    const knee = new THREE.Group();
    knee.position.set(hind?.09:0,-.86,0);
    hip.add(knee);
    cylinder(knee,.114,.085,.88,coatBase,[0,-.43,0]);
    ellipsoid(knee, coatBase, [0,-.67,0], [.091,.21,.088]);
    ellipsoid(knee, coatBase, [0,-.82,0], [.098,.115,.102]);
    const foot = new THREE.Group();
    foot.position.set(.075,-.92,0);
    knee.add(foot);
    ellipsoid(foot, hoofMat, [.04,-.039,0], [.195,.113,.151], .10);
    // Even-toed hoof, lightly divided at the leading edge.
    for(const side of [-1,1]) {
      ellipsoid(foot, hoofMat, [.143,-.064,side*.073], [.101,.071,.071], .10);
    }
    curveTube(foot, [[.227,-.065,0],[.224,-.080,.025],[.22,-.09,.045]],.007,mat('#79654a'),5);
    legs.push({hip,knee,foot,phase,hind,baseX:x});
  }
  // Diagonal pairs advance together: a four-beat walk, not a bounding run.
  buildLeg(.54,-.37,false,0);
  buildLeg(.54,.37,false,Math.PI);
  buildLeg(-1.35,-.35,true,Math.PI*.51);
  buildLeg(-1.35,.35,true,Math.PI*1.51);

  // Subtle depth in the surrounding habitat; the giraffe remains the focus.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220,220),mat('#d7c8a8',1));
  ground.rotation.x = -Math.PI/2;
  ground.position.y = -.065;
  ground.receiveShadow = true;
  scene.add(ground);
  const clearing = new THREE.Mesh(new THREE.CircleGeometry(5.3,64),mat('#decda9',1));
  clearing.rotation.x = -Math.PI/2;
  clearing.position.set(-.15,-.056,0);
  clearing.receiveShadow = true;
  scene.add(clearing);

  function grassTuft(x,z,scale,color) {
    const material = mat(color,1,{side:THREE.DoubleSide});
    const group = new THREE.Group();
    group.position.set(x,-.04,z);
    for(let j=0;j<4;j++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(.025*scale,(.19+random()*.20)*scale,3),material);
      blade.position.set((random()-.5)*.11*scale,.11*scale,(random()-.5)*.12*scale);
      blade.rotation.z=(random()-.5)*.72;
      blade.rotation.x=(random()-.5)*.72;
      group.add(blade);
    }
    scene.add(group);
  }
  for(let i=0;i<115;i++) {
    const x=(random()-.5)*19, z=(random()-.5)*15;
    if(Math.abs(x)<2.4 && Math.abs(z)<1.6)continue;
    grassTuft(x,z,.55+random()*.95,random()>.48?'#acaa78':'#b8ac78');
  }
  for(let i=0;i<26;i++) {
    const x=(random()-.5)*17,z=(random()-.5)*12;
    if(Math.abs(x)<2 && Math.abs(z)<1.5)continue;
    ellipsoid(scene,mat(random()>.5?'#c5b58e':'#cfc09c'),[x,-.045,z],[.06+random()*.14,.028+random()*.04,.06+random()*.12]);
  }
  scene.add(new THREE.HemisphereLight(0xfff2d5,0x888b70,2.15));
  const sun=new THREE.DirectionalLight(0xffe3b6,3.1);
  sun.position.set(-3,10,6);
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.camera.left=-9;sun.shadow.camera.right=9;
  sun.shadow.camera.top=10;sun.shadow.camera.bottom=-9;
  sun.shadow.camera.near=.1;sun.shadow.camera.far=35;
  sun.shadow.bias=-.00015;
  sun.shadow.normalBias=.02;
  sun.shadow.radius=3;
  scene.add(sun);
  const fill=new THREE.DirectionalLight(0xf5e9d3,1.15);
  fill.position.set(4,5,-6);scene.add(fill);

  const aim=new THREE.Vector3(-.88,2.59,0);
  let azimuth=.74, elevation=.17, distance=12.5;
  let desiredAzimuth=azimuth, desiredElevation=elevation, desiredDistance=distance;
  function resize() {
    const w=container.clientWidth,h=container.clientHeight;
    camera.aspect=w/h;
    camera.fov=w<700?44:37;
    camera.updateProjectionMatrix();
    renderer.setSize(w,h);
    if(w<700) {
      aim.set(.05,2.68,0);
      if(!interacted)desiredDistance=15.8;
    } else {
      aim.set(-.88,2.59,0);
      if(!interacted)desiredDistance=12.5;
    }
  }
  let interacted=false;
  window.addEventListener('resize',resize);
  resize();

  let dragging=false, px=0,py=0;
  container.addEventListener('pointerdown',e=>{dragging=true;px=e.clientX;py=e.clientY;container.setPointerCapture(e.pointerId);});
  container.addEventListener('pointermove',e=>{
    if(!dragging)return;
    interacted=true;
    desiredAzimuth-=(e.clientX-px)*.006;
    desiredElevation=THREE.MathUtils.clamp(desiredElevation+(e.clientY-py)*.004,-.1,.55);
    px=e.clientX;py=e.clientY;
  });
  container.addEventListener('pointerup',()=>dragging=false);
  container.addEventListener('pointercancel',()=>dragging=false);
  container.addEventListener('wheel',e=>{e.preventDefault();interacted=true;desiredDistance=THREE.MathUtils.clamp(desiredDistance+e.deltaY*.012,8,23);},{passive:false});

  const pace=document.getElementById('pace');
  const paceValue=document.getElementById('pace-value');
  const playButton=document.getElementById('play-button');
  const playIcon=document.getElementById('play-icon');
  let playing=true, speed=1, time=0;
  function updatePace(){speed=Number(pace.value);paceValue.textContent=speed.toFixed(1)+'×';pace.style.setProperty('--fill',((speed-.3)/1.7*100)+'%');}
  pace.addEventListener('input',updatePace);updatePace();
  playButton.addEventListener('click',()=>{
    playing=!playing;
    playButton.setAttribute('aria-label',playing?'Pause walking animation':'Resume walking animation');
    playButton.setAttribute('aria-pressed',String(playing));
    playIcon.className=playing?'pause-icon':'play-icon';
  });
  document.getElementById('reset-view').addEventListener('click',()=>{
    desiredAzimuth=.74;desiredElevation=.17;
    desiredDistance=container.clientWidth<700?15.8:12.5;
    interacted=false;
  });

  const clock=new THREE.Clock();
  function animate(){
    requestAnimationFrame(animate);
    const dt=Math.min(clock.getDelta(),.05);
    if(playing)time+=dt*speed;
    const cycle=time*3.1;
    // Each planted hoof stays close to ground while the lifted leg travels
    // forwards. Rear knees fold more deeply than front knees.
    for(const leg of legs){
      const p=cycle+leg.phase;
      const swing=Math.sin(p);
      const lift=Math.max(0,Math.cos(p));
      leg.hip.rotation.z=swing*(leg.hind?.22:.24)+(leg.hind?-.025:0);
      leg.knee.rotation.z=(leg.hind?-.10:.045)+lift*(leg.hind?.42:-.32);
      leg.foot.rotation.z=-leg.hip.rotation.z*.65-leg.knee.rotation.z*.68;
      leg.hip.position.y=2.01+Math.abs(Math.sin(cycle*2))*.027;
    }
    torso.position.y=Math.abs(Math.sin(cycle*2))*.036;
    torso.rotation.z=Math.sin(cycle)*.012;
    torso.rotation.x=Math.sin(cycle+.7)*.008;
    neck.rotation.z=Math.sin(cycle+.75)*.013;
    head.rotation.z=-neck.rotation.z*.7+Math.sin(cycle-.3)*.018;
    tail.rotation.x=Math.sin(cycle*.65)*.23;
    tail.rotation.z=Math.sin(cycle*.9)*.13;
    azimuth+= (desiredAzimuth-azimuth)*Math.min(1,dt*5);
    elevation+= (desiredElevation-elevation)*Math.min(1,dt*5);
    distance+= (desiredDistance-distance)*Math.min(1,dt*5);
    camera.position.set(aim.x+Math.sin(azimuth)*distance*Math.cos(elevation),aim.y+Math.sin(elevation)*distance,aim.z+Math.cos(azimuth)*distance*Math.cos(elevation));
    camera.lookAt(aim);
    renderer.render(scene,camera);
  }
  animate();
})();
