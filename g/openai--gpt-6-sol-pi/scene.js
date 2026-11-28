/* A self-contained, procedural savanna study. Requires the adjacent Three.js classic build. */
(() => {
  'use strict';
  const host = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd7c8a8, .011);
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, .1, 250);
  const target = new THREE.Vector3(.15, 2.55, 0);
  let azimuth = .95, elevation = .17, distance = innerWidth < 700 ? 15.8 : 13.6;
  function positionCamera() {
    camera.position.set(target.x + distance * Math.sin(azimuth) * Math.cos(elevation), target.y + distance * Math.sin(elevation), target.z + distance * Math.cos(azimuth) * Math.cos(elevation));
    camera.lookAt(target);
  }
  positionCamera();
  const hemi = new THREE.HemisphereLight(0xd8e8e5, 0x9f835e, 1.55); scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffdfaa, 2.45);
  sunLight.position.set(-5, 10, 7); sunLight.target.position.set(0, 2, 0);
  sunLight.castShadow = true; sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left:-9, right:9, top:10, bottom:-9, near:.5, far:35 });
  sunLight.shadow.bias = -.0004; sunLight.shadow.normalBias = .025;
  scene.add(sunLight, sunLight.target);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ float h=normalize(vP).y; vec3 bottom=vec3(.90,.78,.61); vec3 horizon=vec3(.88,.85,.73); vec3 top=vec3(.40,.60,.66); vec3 c=mix(bottom,horizon,smoothstep(-.16,.08,h)); c=mix(c,top,smoothstep(.02,.84,h)); gl_FragColor=vec4(c,1.); }'
  })); sky.frustumCulled = false; scene.add(sky);

  let randomSeed = 23;
  const rnd = () => ((randomSeed = (Math.imul(1664525, randomSeed) + 1013904223) | 0) >>> 0) / 4294967296;
  const mat = (color, roughness = .91) => new THREE.MeshStandardMaterial({ color, roughness });
  const coat = mat(0xe7bc78), pale = mat(0xf3d49b), tawny = mat(0xba7844), dark = mat(0x47352a);
  const hoofMat = mat(0x383831, .95), innerEar = mat(0x9c614b), black = mat(0x211e19, .27);
  const sphereGeo = new THREE.SphereGeometry(1, 24, 16);
  function ellipsoid(parent, material, pos, scale, rotation = 0) {
    const o = new THREE.Mesh(sphereGeo, material);
    o.position.set(...pos); o.scale.set(...scale); o.rotation.z = rotation;
    o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  }
  function lineTube(parent, points, radius, material, segments = 20) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 7, false), material);
    mesh.castShadow = true; parent.add(mesh); return mesh;
  }

  // Organic, non-repeating Voronoi patches are painted directly into local canvas textures.
  // Cream-colored gutters remain between the individually irregular chestnut cells.
  function patchTexture(width, height, cols, rows, seed) {
    const saved = randomSeed; randomSeed = seed;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e6bc7c'; ctx.fillRect(0, 0, width, height);
    const dx = width / cols, dy = height / rows, points = [];
    for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++)
      points.push({ x:(x + .5 + (rnd()-.5)*.88)*dx, y:(y + .5 + (rnd()-.5)*.88)*dy, shade:rnd() });
    function clip(poly, a, b, c) {
      const out = [];
      for (let k = 0; k < poly.length; k++) {
        const p=poly[k], q=poly[(k+1)%poly.length], fp=a*p[0]+b*p[1]-c, fq=a*q[0]+b*q[1]-c;
        if (fp <= 0) out.push(p);
        if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
          const t=fp/(fp-fq); out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);
        }
      }
      return out;
    }
    for (const p of points) {
      if (p.x < -dx || p.x > width+dx || p.y < -dy || p.y > height+dy) continue;
      let poly = [[p.x-dx*1.8,p.y-dy*1.8],[p.x+dx*1.8,p.y-dy*1.8],[p.x+dx*1.8,p.y+dy*1.8],[p.x-dx*1.8,p.y+dy*1.8]];
      for (const q of points) {
        if (q===p || Math.abs(q.x-p.x)>dx*2.3 || Math.abs(q.y-p.y)>dy*2.3) continue;
        const a=q.x-p.x,b=q.y-p.y;
        poly=clip(poly,a,b,(q.x*q.x+q.y*q.y-p.x*p.x-p.y*p.y)/2);
        if (!poly.length) break;
      }
      if (poly.length<3) continue;
      const cx=poly.reduce((s,v)=>s+v[0],0)/poly.length, cy=poly.reduce((s,v)=>s+v[1],0)/poly.length;
      const inset=.88+rnd()*.05;
      const colors=['#91522e','#9c5933','#8e4e2d','#a56235','#804c2e','#965635','#a15e36'];
      ctx.fillStyle=colors[Math.floor(p.shade*colors.length)]; ctx.beginPath();
      for (let i=0; i<poly.length; i++) {
        const a=poly[i],b=poly[(i+1)%poly.length];
        const ax=cx+(a[0]-cx)*inset, ay=cy+(a[1]-cy)*inset;
        if (!i) ctx.moveTo(ax,ay); else ctx.lineTo(ax,ay);
        const mx=cx+((a[0]+b[0])/2-cx)*inset, my=cy+((a[1]+b[1])/2-cy)*inset;
        ctx.lineTo(mx+(rnd()-.5)*dx*.085,my+(rnd()-.5)*dy*.085);
      }
      ctx.closePath(); ctx.fill();
    }
    for(let i=0;i<width*height/320;i++) {
      ctx.fillStyle=rnd()>.5?'rgba(97,57,34,.095)':'rgba(255,242,191,.12)';
      ctx.fillRect(rnd()*width,rnd()*height,1+rnd()*2,1+rnd()*2);
    }
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(),8);
    randomSeed=saved; return tex;
  }
  const bodyMat = new THREE.MeshStandardMaterial({ map:patchTexture(1024,512,17,10,382), roughness:.97 });
  const neckMat = new THREE.MeshStandardMaterial({ map:patchTexture(512,1024,10,19,929), roughness:.96, side:THREE.DoubleSide });
  const legMat = new THREE.MeshStandardMaterial({ map:patchTexture(512,512,12,10,774), roughness:.98 });

  const giraffe = new THREE.Group(); scene.add(giraffe);
  const animal = new THREE.Group(); giraffe.add(animal);
  ellipsoid(animal,bodyMat,[-.14,2.70,0],[1.58,.67,.56],-.025);
  ellipsoid(animal,bodyMat,[-1.09,2.64,0],[.55,.64,.51],-.16); // rounded rump
  ellipsoid(animal,bodyMat,[.92,2.71,0],[.51,.67,.51],.10); // withers
  ellipsoid(animal,pale,[.14,2.21,0],[.89,.20,.36]); // soft underbelly
  ellipsoid(animal,bodyMat,[.95,3.03,0],[.34,.35,.31],-.22); // shoulder into neck

  // A curved, tapered, elliptical tube gives the long neck its continuous silhouette.
  const neckPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.91,2.79,0),new THREE.Vector3(1.10,3.35,0),
    new THREE.Vector3(1.28,4.10,0),new THREE.Vector3(1.48,4.87,0),
    new THREE.Vector3(1.71,5.30,0)
  ]);
  const vertices=[], uvs=[], indices=[], rings=36, sides=20;
  for(let i=0;i<=rings;i++) {
    const t=i/rings,p=neckPath.getPoint(t),tangent=neckPath.getTangent(t),r=.37-.16*t+.035*Math.sin(t*Math.PI);
    for(let j=0;j<=sides;j++) {
      const a=j/sides*Math.PI*2, across=new THREE.Vector3(tangent.y,-tangent.x,0);
      vertices.push(p.x+across.x*Math.cos(a)*r,p.y+across.y*Math.cos(a)*r,p.z+Math.sin(a)*r*.84);
      uvs.push(j/sides,t);
      if(i<rings && j<sides){const n=i*(sides+1)+j; indices.push(n,n+sides+1,n+1,n+1,n+sides+1,n+sides+2);}
    }
  }
  const ng=new THREE.BufferGeometry(); ng.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3)); ng.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2)); ng.setIndex(indices); ng.computeVertexNormals();
  const neck=new THREE.Mesh(ng,neckMat); neck.castShadow=true; neck.receiveShadow=true; animal.add(neck);
  // Short upright mane follows the back of the neck, not a rigid straight line.
  for(let i=2;i<44;i++) {
    const t=i/47,p=neckPath.getPoint(t),tg=neckPath.getTangent(t),r=.37-.16*t+.035*Math.sin(t*Math.PI);
    const m=new THREE.Mesh(new THREE.ConeGeometry(.042+(1-t)*.021,.17+(1-t)*.08,5),mat(i%3===0?0x694730:0x785239));
    m.position.set(p.x-tg.y*r-.058,p.y+tg.x*r+.055,0); m.rotation.z=-.27; m.castShadow=true; animal.add(m);
  }

  const head = new THREE.Group(); head.position.set(1.73,5.25,0); animal.add(head);
  ellipsoid(head,coat,[.17,.015,0],[.43,.225,.215],-.16);
  ellipsoid(head,mat(0xd9b077),[.50,-.105,0],[.43,.16,.185],-.15);
  ellipsoid(head,mat(0x775343),[.81,-.16,0],[.115,.070,.17],-.16);
  // Defined lower lip, inset nostrils and a small glossy eye under the brow.
  ellipsoid(head,mat(0xb38961),[.53,-.245,0],[.32,.047,.16],-.15);
  for(const side of [-1,1]) {
    ellipsoid(head,dark,[.72,-.074,side*.162],[.040,.023,.014],-.3);
    ellipsoid(head,mat(0x80533a),[.17,.085,side*.211],[.105,.070,.024]);
    ellipsoid(head,black,[.19,.085,side*.233],[.050,.052,.016]);
    ellipsoid(head,mat(0xfff3d1,.18),[.205,.103,side*.249],[.013,.015,.007]);
    ellipsoid(head,coat,[.17,.176,side*.205],[.155,.035,.045],-.10);
    // Narrow leaf-shaped ears, projecting outward from the poll.
    const ear=ellipsoid(head,coat,[-.18,.23,side*.34],[.155,.055,.255],side*.1);
    ear.rotation.y=side*.30;
    ellipsoid(head,innerEar,[-.16,.255,side*.39],[.11,.018,.18],side*.1);
    const horn=new THREE.Mesh(new THREE.CylinderGeometry(.039,.068,.27,9),coat);
    horn.position.set(-.12,.41,side*.15); horn.rotation.z=side===1?-.12:.12; horn.castShadow=true; head.add(horn);
    ellipsoid(head,dark,[-.14,.56,side*.17],[.069,.054,.063]);
  }
  ellipsoid(head,coat,[-.25,.32,0],[.16,.12,.18]); // poll

  // Four independently jointed limbs: upper leg, knee, cannon bone and cloven hoof.
  const legs=[];
  for (const front of [false,true]) for (const side of [-1,1]) {
    const hipX=front?1.00:-1.14, hipY=front?2.48:2.48, z=side*.39;
    const hip=new THREE.Group(); hip.position.set(hipX,hipY,z); animal.add(hip);
    ellipsoid(hip,bodyMat,[0,-.12,0],[front?.25:.29,.38,.25],front?-.12:.1);
    const upperLen=front?1.16:1.12, lowerLen=front?1.10:1.14;
    const upper=new THREE.Mesh(new THREE.CylinderGeometry(front?.17:.18,.128,upperLen,12),legMat);
    upper.position.y=-upperLen/2; upper.castShadow=true; upper.receiveShadow=true; hip.add(upper);
    ellipsoid(hip,coat,[0,-upperLen,0],[.15,.155,.15]);
    const knee=new THREE.Group(); knee.position.y=-upperLen; hip.add(knee);
    const lower=new THREE.Mesh(new THREE.CylinderGeometry(.128,.094,lowerLen,12),front?coat:legMat);
    lower.position.y=-lowerLen/2; lower.castShadow=true; knee.add(lower);
    ellipsoid(knee,pale,[0,-lowerLen+.07,0],[.107,.16,.12]);
    const foot=new THREE.Group(); foot.position.y=-lowerLen; knee.add(foot);
    ellipsoid(foot,coat,[.04,.015,0],[.125,.13,.125]);
    const hoof=new THREE.Mesh(new THREE.CylinderGeometry(.10,.16,.21,8),hoofMat);
    hoof.position.set(.095,-.115,0); hoof.scale.z=1.15; hoof.castShadow=true; foot.add(hoof);
    // The pair of slightly parted toes reads from both the side and front.
    for(const s of [-1,1]) ellipsoid(foot,hoofMat,[.17,-.197,s*.072],[.14,.055,.065]);
    legs.push({hip,knee,foot,front,side});
  }
  const tail=new THREE.Group(); tail.position.set(-1.59,2.87,0); animal.add(tail);
  lineTube(tail,[[0,0,0],[-.24,-.28,0],[-.39,-.73,.015],[-.51,-1.02,.02]],.047,coat,15);
  ellipsoid(tail,dark,[-.52,-1.12,.02],[.085,.30,.085],-.25);
  const tuftTip=new THREE.Mesh(new THREE.ConeGeometry(.092,.35,7),dark); tuftTip.position.set(-.58,-1.35,.02); tuftTip.rotation.z=-.14; tail.add(tuftTip);

  // Ground and a distant, layered savanna. All scenery is procedural and local.
  const sandCanvas=document.createElement('canvas');sandCanvas.width=sandCanvas.height=256;
  const sandCtx=sandCanvas.getContext('2d');sandCtx.fillStyle='#bea878';sandCtx.fillRect(0,0,256,256);
  for(let i=0;i<4600;i++) {sandCtx.fillStyle=rnd()>.5?'rgba(92,85,55,.055)':'rgba(255,237,176,.1)';sandCtx.fillRect(rnd()*256,rnd()*256,1+rnd()*3,1+rnd()*3);}
  const sandTex=new THREE.CanvasTexture(sandCanvas);sandTex.colorSpace=THREE.SRGBColorSpace;
  sandTex.wrapS=sandTex.wrapT=THREE.RepeatWrapping;sandTex.repeat.set(33,33);
  const groundMat=new THREE.MeshStandardMaterial({map:sandTex,roughness:1});
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(300,300),groundMat);
  ground.rotation.x=-Math.PI/2; ground.position.y=-.02; ground.receiveShadow=true; scene.add(ground);
  const grassMats=[mat(0x8d9261),mat(0xaaa16b),mat(0x798866),mat(0xc1a870),mat(0x9e9c65)];
  const grassGeo=new THREE.ConeGeometry(.055,.26,3); grassGeo.translate(0,.13,0);
  const patches=grassMats.map(m=>{const mesh=new THREE.InstancedMesh(grassGeo,m,650); mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage); scene.add(mesh); return {mesh,n:0};});
  const dummy=new THREE.Object3D();
  for(let i=0;i<2800;i++) {
    let x=(rnd()-.5)*90,z=(rnd()-.5)*90;
    if(Math.abs(x)<2.8 && Math.abs(z)<2.5 && rnd()<.72) continue;
    const g=patches[Math.floor(rnd()*patches.length)]; if(g.n>=650) continue;
    dummy.position.set(x,0,z); dummy.rotation.set((rnd()-.5)*.15,rnd()*6.28,(rnd()-.5)*.55);
    const s=.45+rnd()*1.4; dummy.scale.set(s,.45+rnd()*1.4,s); dummy.updateMatrix(); g.mesh.setMatrixAt(g.n++,dummy.matrix);
  }
  for(const p of patches) {p.mesh.count=p.n; p.mesh.instanceMatrix.needsUpdate=true;}
  function acacia(x,z,scale) {
    const tree=new THREE.Group(); tree.position.set(x,0,z); tree.scale.setScalar(scale); scene.add(tree);
    const bark=mat(0x5d5942),leaf=mat(0x637655);
    lineTube(tree,[[0,0,0],[.05,1.3,0],[-.07,2.4,0],[.13,3.3,0]],.105,bark,12);
    for(let i=0;i<7;i++) {
      const a=i*6.283/7, r=1.6+rnd()*.7, end=[Math.cos(a)*r,3.5+(rnd()-.5)*.25,Math.sin(a)*r*.65];
      lineTube(tree,[[.07,2.65,0],[end[0]*.55,3.12,end[2]*.55],end],.046,bark,10);
      ellipsoid(tree,leaf,end,[.86+rnd()*.38,.17+rnd()*.10,.6+rnd()*.26]);
    }
    ellipsoid(tree,leaf,[0,3.65,0],[1.28,.22,.85]);
  }
  acacia(-15,-23,1.45); acacia(20,-29,1.55); acacia(-29,-41,1.9); acacia(33,-52,2.1);
  // Low atmospheric ridges beyond the trees.
  const ridgeMats=[mat(0xb7ac8c),mat(0xa9aa91)];
  for(let layer=0;layer<2;layer++) for(let i=0;i<13;i++) {
    const ridge=new THREE.Mesh(new THREE.SphereGeometry(1,13,6),ridgeMats[layer]);
    ridge.position.set((i-6)*11+(rnd()-.5)*4,-.65,-48-layer*21);
    ridge.scale.set(7+rnd()*5,1.1+rnd()*1.8,4); scene.add(ridge);
  }
  // Warm backlit sun with a soft canvas halo.
  const glowCanvas=document.createElement('canvas'); glowCanvas.width=128; glowCanvas.height=128;
  const gc=glowCanvas.getContext('2d'),gradient=gc.createRadialGradient(64,64,5,64,64,64);
  gradient.addColorStop(0,'rgba(255,240,190,.8)'); gradient.addColorStop(.24,'rgba(255,226,165,.35)'); gradient.addColorStop(1,'rgba(255,226,165,0)');
  gc.fillStyle=gradient; gc.fillRect(0,0,128,128);
  const sun=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(glowCanvas),transparent:true,depthWrite:false,fog:false}));
  sun.position.set(-29,19,-70); sun.scale.set(19,19,1); scene.add(sun);

  let walking=true, elapsed=0, previous=performance.now();
  const toggle=document.getElementById('toggle');
  toggle.addEventListener('click',()=>{walking=!walking; toggle.innerHTML=walking?'Ⅱ &nbsp; Pause walk':'▶ &nbsp; Resume walk'; toggle.setAttribute('aria-pressed',String(!walking));});
  document.getElementById('reset').addEventListener('click',()=>{azimuth=.95;elevation=.17;distance=innerWidth<700?15.8:13.6;positionCamera();});
  let dragging=false,lastX=0,lastY=0;
  host.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;host.setPointerCapture(e.pointerId);});
  host.addEventListener('pointermove',e=>{if(!dragging)return; azimuth-=(e.clientX-lastX)*.006; elevation=Math.max(-.07,Math.min(.7,elevation+(e.clientY-lastY)*.004)); lastX=e.clientX;lastY=e.clientY;positionCamera();});
  host.addEventListener('pointerup',()=>dragging=false); host.addEventListener('pointercancel',()=>dragging=false);
  host.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(8,Math.min(25,distance+e.deltaY*.012));positionCamera();},{passive:false});
  window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  function animate(now) {
    requestAnimationFrame(animate);
    const dt=Math.min((now-previous)/1000,.06); previous=now;
    if(walking) elapsed+=dt;
    const phase=elapsed*2.8;
    // A lateral-sequence four-beat gait, with each planted leg followed by its swing.
    for(const l of legs) {
      const offset = l.front ? (l.side===1 ? Math.PI*.5 : Math.PI*1.5) : (l.side===1 ? 0 : Math.PI);
      const p=phase+offset, swing=Math.sin(p), lift=Math.max(0,Math.cos(p));
      l.hip.rotation.z=swing*(l.front?.24:.27)+(l.front?-.035:.06);
      l.knee.rotation.z=(l.front?-.08:.08)+lift*(l.front?-.35:.45);
      l.foot.rotation.z=-l.hip.rotation.z-l.knee.rotation.z*.8;
    }
    animal.position.y=.025+Math.sin(phase*2)*.031;
    animal.rotation.z=Math.sin(phase)*.008;
    head.rotation.z=Math.sin(phase+1.3)*.025;
    tail.rotation.x=Math.sin(phase*.63)*.25;
    tail.rotation.z=Math.sin(phase*.72)*.12;
    renderer.render(scene,camera);
  }
  requestAnimationFrame(animate);
  requestAnimationFrame(()=>{setTimeout(()=>document.getElementById('loading').classList.add('hidden'),250);});
})();
