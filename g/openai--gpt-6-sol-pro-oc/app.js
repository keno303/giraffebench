/* The Long Walk — a procedural, entirely local Three.js savanna. */
(() => {
  'use strict';
  const THREE = window.THREE;
  const mount = document.getElementById('scene');
  if (!THREE || !window.WebGLRenderingContext) {
    document.getElementById('loading').textContent = 'This experience needs a WebGL-capable browser.';
    return;
  }

  let seed = 87261;
  const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const between = (a, b) => a + (b - a) * random();
  const mat = (color, roughness = 1, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xd6bc99, 0.012);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .93;
  mount.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);
  const orbit = { angle: .47, elevation: .18, radius: 13.6, targetX: -.85, targetY: 2.55 };
  let userRotated = false;
  function updateCamera() {
    const flat = Math.cos(orbit.elevation) * orbit.radius;
    camera.position.set(orbit.targetX + Math.sin(orbit.angle) * flat, orbit.targetY + Math.sin(orbit.elevation) * orbit.radius, Math.cos(orbit.angle) * flat);
    camera.lookAt(orbit.targetX, orbit.targetY, 0);
  }
  function resize() {
    const w = mount.clientWidth, h = mount.clientHeight;
    camera.aspect = w / h;
    if (!userRotated) {
      orbit.targetX = w < 700 ? .25 : -.85;
      orbit.targetY = w < 700 ? 3.55 : 2.55;
      orbit.radius = w < 700 ? 17.2 : (w < 1000 ? 15.2 : 13.6);
    }
    camera.updateProjectionMatrix();
    updateCamera();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  // Soft atmospheric sky, independent of the camera and of network resources.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vPos; void main(){ vPos=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vPos; void main(){ float h=normalize(vPos).y; vec3 horizon=vec3(.87,.73,.55); vec3 middle=vec3(.78,.78,.73); vec3 high=vec3(.49,.68,.73); vec3 c=mix(horizon,middle,smoothstep(-.04,.28,h)); c=mix(c,high,smoothstep(.24,.9,h)); gl_FragColor=vec4(c,1.); }'
  }));
  scene.add(sky);
  const hemisphere = new THREE.HemisphereLight(0xe8f2ee, 0x98734b, 1.05); scene.add(hemisphere);
  const sunlight = new THREE.DirectionalLight(0xffdfaa, 2.0);
  sunlight.position.set(-7, 17, 11);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.left = -15; sunlight.shadow.camera.right = 15;
  sunlight.shadow.camera.top = 16; sunlight.shadow.camera.bottom = -15;
  sunlight.shadow.camera.near = .5; sunlight.shadow.camera.far = 65;
  sunlight.shadow.bias = -.00015;
  sunlight.shadow.normalBias = .025;
  scene.add(sunlight);
  const rim = new THREE.DirectionalLight(0xffd4a2, .65); rim.position.set(6, 10, -10); scene.add(rim);

  function sunTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64,64,3,64,64,64);
    gr.addColorStop(0,'rgba(255,244,205,.9)'); gr.addColorStop(.13,'rgba(255,229,171,.82)');
    gr.addColorStop(.28,'rgba(255,207,147,.27)'); gr.addColorStop(1,'rgba(255,209,153,0)');
    g.fillStyle = gr; g.fillRect(0,0,128,128);
    return new THREE.CanvasTexture(c);
  }
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), transparent: true, depthWrite:false, fog:false, color:0xffe4be }));
  sun.position.set(-38, 23, -75); sun.scale.set(35,35,1); scene.add(sun);

  function groundTexture() {
    const c=document.createElement('canvas'); c.width=c.height=512;
    const g=c.getContext('2d'); g.fillStyle='#a39469'; g.fillRect(0,0,512,512);
    for(let i=0;i<14000;i++) {
      const x=random()*512, y=random()*512, r=between(.3,2.2);
      g.fillStyle=random()<.51?'rgba(92,82,52,.07)':'rgba(247,225,172,.11)';
      g.fillRect(x,y,r,r);
    }
    const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(28,28); t.encoding=THREE.sRGBEncoding; return t;
  }
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(300,300),mat(0xffffff,1,{map:groundTexture()}));
  ground.rotation.x=-Math.PI/2; ground.position.y=-.035; ground.receiveShadow=true; scene.add(ground);

  // Pale, barely visible sweeps of sand make a natural walking track.
  const trackMat=new THREE.MeshBasicMaterial({color:0xd9c298,transparent:true,opacity:.28,depthWrite:false});
  for(let i=0;i<4;i++) {
    const path=new THREE.Mesh(new THREE.CircleGeometry(1,48),trackMat);
    path.rotation.x=-Math.PI/2; path.scale.set(between(4,7),between(.65,1.3),1);
    path.position.set((i-1.5)*5,.003,between(-1.7,1.1)); scene.add(path);
  }

  // Distant foothills, drawn as two uneven layers rather than a flat horizon line.
  function hillLayer(distance, color, height, phase) {
    const verts=[];
    for(let i=0;i<65;i++) {
      const x=-110+i*3.5;
      const y=height+Math.sin(i*.23+phase)*.75+Math.sin(i*.53+phase)*.34+Math.sin(i*.079)*1.1;
      verts.push(x,-2,-distance,x,y,-distance);
    }
    const arr=[];
    for(let i=0;i<64;i++) {
      const k=i*6, j=(i+1)*6;
      arr.push(verts[k],verts[k+1],verts[k+2],verts[j],verts[j+1],verts[j+2],verts[k+3],verts[k+4],verts[k+5]);
      arr.push(verts[k+3],verts[k+4],verts[k+5],verts[j],verts[j+1],verts[j+2],verts[j+3],verts[j+4],verts[j+5]);
    }
    const geo=new THREE.BufferGeometry(); geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3)); geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,fog:true})));
  }
  hillLayer(95,0xbab29a,3.7,1); hillLayer(65,0xb3ae8b,2.0,3);

  const treeTrunk=mat(0x594b35),
    treeLeaf=new THREE.MeshLambertMaterial({color:0x505a38}),
    treeLeafLit=new THREE.MeshLambertMaterial({color:0x687147});
  function cylinderBetween(parent,a,b,r0,r1,material,segments=9) {
    const d=new THREE.Vector3().subVectors(b,a);
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r0,d.length(),segments),material);
    mesh.position.copy(a).add(b).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());
    mesh.castShadow=true; mesh.receiveShadow=true; parent.add(mesh); return mesh;
  }
  function sphere(parent,x,y,z,sx,sy,sz,material,segments=24) {
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,segments,Math.max(12,Math.floor(segments*.7))),material);
    mesh.position.set(x,y,z); mesh.scale.set(sx,sy,sz); mesh.castShadow=true; mesh.receiveShadow=true; parent.add(mesh); return mesh;
  }
  function acacia(x,z,scale) {
    const tree=new THREE.Group(); tree.position.set(x,0,z); tree.scale.setScalar(scale);
    cylinderBetween(tree,V(0,0,0),V(.1,3.15,0),.18,.105,treeTrunk);
    for(let i=0;i<5;i++) {
      const a=i*Math.PI*2/5+.4, end=V(Math.cos(a)*between(1.45,2.1),between(3.1,3.7),Math.sin(a)*between(1,1.5));
      cylinderBetween(tree,V(.06,2.25,0),end,.085,.025,treeTrunk,6);
    }
    sphere(tree,.05,3.57,0,2.25,.33,1.38,treeLeaf,16);
    for(let i=0;i<9;i++) {
      const a=i*2.399;
      sphere(tree,Math.cos(a)*between(.3,1.75),3.47+between(-.12,.18),Math.sin(a)*between(.15,1.0),between(.58,1.1),between(.22,.4),between(.45,.8),i%3?treeLeaf:treeLeafLit,12);
    }
    scene.add(tree);
  }
  acacia(-14,-19,1.4); acacia(15,-25,1.55); acacia(-30,-36,1.7); acacia(34,-48,2.1); acacia(-7,-40,.95);

  // All the grass is one geometry: thousands of slim, wind-leaning blades and no draw-call explosion.
  const grassPositions=[], grassColors=[];
  const grassPalette=[new THREE.Color(0x777952),new THREE.Color(0x91865b),new THREE.Color(0xa99a68),new THREE.Color(0x6f7652)];
  for(let i=0;i<2150;i++) {
    const x=between(-43,43), z=between(-34,18);
    if(Math.abs(x)<3.2 && Math.abs(z)<2.0 && random()<.76) continue;
    const h=between(.09,.42)*(z>7?1.3:1), spread=between(.03,.09), lean=between(-.13,.13);
    const base=grassPalette[Math.floor(random()*grassPalette.length)];
    for(let j=0;j<3;j++) {
      const ang=j*2.094+random()*.7, dx=Math.cos(ang)*spread, dz=Math.sin(ang)*spread;
      grassPositions.push(x-dx,-.006,z-dz,x+dx,-.006,z+dz,x+lean+dx*.5,h,z+lean*.3+dz*.5);
      for(let k=0;k<3;k++) grassColors.push(base.r,base.g,base.b);
    }
  }
  const grassGeo=new THREE.BufferGeometry();
  grassGeo.setAttribute('position',new THREE.Float32BufferAttribute(grassPositions,3));
  grassGeo.setAttribute('color',new THREE.Float32BufferAttribute(grassColors,3));
  grassGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(grassGeo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide})));

  // Paint each coat by hand in UV space: irregular polygons, pale channels,
  // subtly shaded interiors, scattered freckles. No downloaded image textures.
  function coatTexture(columns,rows,base='#e2bb7b') {
    const c=document.createElement('canvas'); c.width=1024; c.height=1024;
    const g=c.getContext('2d'); g.fillStyle=base; g.fillRect(0,0,1024,1024);
    const cw=1024/columns,ch=1024/rows;
    for(let row=-1;row<=rows;row++) for(let col=-1;col<=columns;col++) {
      const cx=(col+(row%2)*.49+.5)*cw+between(-cw*.09,cw*.09);
      const cy=(row+.5)*ch+between(-ch*.09,ch*.09);
      const sx=cw*between(.43,.51),sy=ch*between(.42,.51);
      const points=[], n=9;
      for(let k=0;k<n;k++) {
        const a=k*Math.PI*2/n, uneven=between(.83,1.13);
        points.push([cx+Math.cos(a)*sx*uneven,cy+Math.sin(a)*sy*uneven]);
      }
      const color=['#99602e','#a66730','#aa6d34','#b4773b','#925b2d','#a96b31'][Math.floor(random()*6)];
      g.beginPath(); g.moveTo(...points[0]);
      for(let k=1;k<n;k++)g.lineTo(...points[k]); g.closePath();
      g.fillStyle=color; g.fill();
      g.lineWidth=Math.max(2,cw*.045);g.strokeStyle='rgba(103,55,29,.15)';g.stroke();
      g.save();g.clip();
      const glow=g.createRadialGradient(cx-sx*.4,cy-sy*.35,1,cx,cy,Math.max(sx,sy)*1.6);
      glow.addColorStop(0,'rgba(255,216,140,.2)');glow.addColorStop(1,'rgba(63,36,21,.12)');
      g.fillStyle=glow;g.fillRect(cx-sx,cy-sy,sx*2,sy*2);g.restore();
    }
    for(let i=0;i<1000;i++) {
      g.fillStyle=random()<.5?'rgba(83,47,26,.10)':'rgba(255,237,183,.14)';
      const x=random()*1024,y=random()*1024;g.fillRect(x,y,between(.5,2),between(.5,2));
    }
    const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding;
    t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy()); return t;
  }
  const bodyCoat=mat(0xffffff,.98,{map:coatTexture(19,10,'#d9b174')});
  const neckCoat=mat(0xffffff,.98,{map:coatTexture(8,19,'#d9b174')});
  const limbCoat=mat(0xffffff,1,{map:coatTexture(7,12,'#dbb177')});
  const golden=mat(0xc79758), pale=mat(0xd0ad79), muzzleMat=mat(0xbc966d),
    dark=mat(0x3c3127), hoofMat=mat(0x423c33,.89), maneMat=mat(0x65452c),
    innerEar=mat(0x9e6653), eyeRim=mat(0x67472d), eyeWhite=mat(0x8d6b48,.4),
    iris=mat(0x241a15,.16), glint=new THREE.MeshBasicMaterial({color:0xffffff});

  const giraffe=new THREE.Group(); scene.add(giraffe);
  const body=new THREE.Group(); giraffe.add(body);
  // Broad ribcage, lifted shoulders and curved hindquarters are deliberately
  // overlapping volumes, which keeps the silhouette organic as it moves.
  sphere(body,-.12,2.68,0,1.43,.68,.51,bodyCoat,40);
  sphere(body,-1.06,2.58,0,.63,.67,.49,bodyCoat,32);
  sphere(body,.75,2.73,0,.63,.69,.51,bodyCoat,32);
  sphere(body,.28,2.37,0,.82,.38,.42,bodyCoat,32);
  sphere(body,1.03,2.45,0,.36,.47,.4,bodyCoat,28);

  // A bent loft (rather than a straight cylinder) gives the neck its distinctive S curve.
  function loft(parent, rings, material, sides=20) {
    const positions=[],uv=[],indices=[];
    rings.forEach((r,i)=>{
      const p=V(r[0],r[1],r[2]), prev=rings[Math.max(0,i-1)],next=rings[Math.min(rings.length-1,i+1)];
      const tangent=V(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
      const across=V(tangent.y,-tangent.x,0).normalize();
      for(let j=0;j<=sides;j++) {
        const a=j/sides*Math.PI*2;
        const point=p.clone().addScaledVector(across,Math.cos(a)*r[3]).add(V(0,0,Math.sin(a)*r[4]));
        positions.push(point.x,point.y,point.z);uv.push(j/sides,i/(rings.length-1));
      }
    });
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++) {
      const a=i*(sides+1)+j,b=a+sides+1; indices.push(a,b,a+1,b,b+1,a+1);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  const neckRings=[
    [.74,2.66,0,.43,.37],[.87,2.96,0,.36,.32],[.96,3.3,0,.295,.27],
    [1.015,3.65,0,.25,.235],[1.07,4.00,0,.225,.21],[1.13,4.35,0,.215,.2],
    [1.21,4.67,0,.225,.205],[1.32,4.94,0,.265,.23]
  ];
  loft(body,neckRings,neckCoat,30);
  // Fine dark mane running down the back of the neck.
  const maneGeo=new THREE.ConeGeometry(.055,.25,5);
  for(let i=0;i<32;i++) {
    const t=i/31,y=2.91+t*1.9,x=.66+t*.39;
    const hair=new THREE.Mesh(maneGeo,maneMat);
    hair.position.set(x,y,between(-.028,.028));hair.rotation.z=-Math.PI/2-.18;
    hair.scale.set(between(.7,1.25),between(.65,1.28),between(.7,1.2));
    hair.castShadow=true;body.add(hair);
  }

  // Small expressive head: cheekbones, tapering bridge, soft muzzle, ears, eyes.
  const head=new THREE.Group(); head.position.set(1.32,4.92,0); body.add(head);
  sphere(head,.13,.08,0,.40,.315,.255,bodyCoat,32);
  sphere(head,.37,-.12,0,.43,.20,.205,golden,28);
  sphere(head,.62,-.18,0,.33,.205,.245,muzzleMat,32);
  sphere(head,.69,-.32,0,.28,.065,.2,mat(0xb88e6c),24);
  for(const side of [-1,1]) {
    const ear=new THREE.Group();ear.position.set(-.10,.34,side*.17);head.add(ear);
    const outer=sphere(ear,-.17,.13,side*.19,.255,.095,.14,bodyCoat,22);
    outer.rotation.y=side*.34;outer.rotation.z=-.25;
    const inner=sphere(ear,-.17,.145,side*.254,.19,.046,.085,innerEar,20);
    inner.rotation.y=side*.34;inner.rotation.z=-.25;
    cylinderBetween(head,V(-.12,.26,side*.13),V(-.15,.62,side*.17),.067,.044,bodyCoat,10);
    sphere(head,-.15,.65,side*.17,.085,.072,.075,dark,16);
    sphere(head,.20,.095,side*.229,.133,.095,.047,eyeRim,24);
    sphere(head,.225,.095,side*.266,.087,.063,.039,eyeWhite,24);
    sphere(head,.247,.091,side*.299,.054,.053,.025,iris,20);
    sphere(head,.261,.114,side*.321,.018,.017,.01,glint,12);
    const nostril=sphere(head,.765,-.12,side*.228,.085,.047,.024,dark,20);
    nostril.rotation.z=.35;
  }
  // Mobile tail: thin cord, taper and dark tuft.
  const tail=new THREE.Group();tail.position.set(-1.43,2.77,0);body.add(tail);
  loft(tail,[[0,0,0,.068,.064],[-.19,-.26,0,.052,.047],[-.30,-.61,0,.037,.036],[-.37,-.86,0,.032,.03]],golden,10);
  const tuft=sphere(tail,-.40,-.91,0,.105,.28,.095,maneMat,16);tuft.rotation.z=-.27;
  for(let i=0;i<5;i++) cylinderBetween(tail,V(-.38,-1.03,between(-.06,.06)),V(-.44+between(-.07,.05),-1.24,between(-.05,.05)),.021,.002,maneMat,5);

  function hoof(parent) {
    // Two individually shaped toes make the cloven hoof readable up close.
    for(const side of [-1,1]) {
      const shape=new THREE.BufferGeometry();
      const z=side*.085;
      const pts=[[-.13,-1.025,z-.076],[.16,-1.025,z-.076],[.16,-1.025,z+.076],[-.13,-1.025,z+.076],
                 [-.21,-1.32,z-.083],[.29,-1.32,z-.083],[.29,-1.32,z+.083],[-.21,-1.32,z+.083]];
      const faces=[0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0];
      shape.setAttribute('position',new THREE.Float32BufferAttribute(faces.flatMap(i=>pts[i]),3));shape.computeVertexNormals();
      const mesh=new THREE.Mesh(shape,hoofMat);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);
    }
  }
  const legs=[];
  function leg(x,z,isFront,near) {
    const hip=new THREE.Group(); hip.position.set(x,2.44,z); body.add(hip);
    sphere(hip,0,-.12,0,isFront?.23:.30,.38,.22,bodyCoat,24);
    cylinderBetween(hip,V(0,-.12,0),V(isFront?.015:-.055,-1.06,0),isFront?.205:.24,.135,limbCoat,18);
    sphere(hip,isFront?.015:-.055,-1.06,0,.15,.16,.15,golden,18);
    const knee=new THREE.Group();knee.position.set(isFront?.015:-.055,-1.06,0);hip.add(knee);
    cylinderBetween(knee,V(0,0,0),V(.015,-.91,0),.125,.094,golden,16);
    sphere(knee,.015,-.91,0,.115,.12,.113,golden,16);
    cylinderBetween(knee,V(.015,-.91,0),V(.025,-1.035,0),.107,.107,pale,14);
    hoof(knee);
    legs.push({hip,knee,isFront,near});
  }
  // Far legs first, then near legs, for a pleasing layered silhouette.
  leg(-1.02,-.35,false,false); leg(.82,-.34,true,false);
  leg(-1.02,.35,false,true); leg(.82,.35,true,true);

  // Warm, diffuse contact shadows strengthen the illusion of weight at each step.
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=128;
  const sh=shadowCanvas.getContext('2d'), gradient=sh.createRadialGradient(64,64,3,64,64,64);
  gradient.addColorStop(0,'rgba(59,46,29,.35)'); gradient.addColorStop(.45,'rgba(59,46,29,.15)');gradient.addColorStop(1,'rgba(59,46,29,0)');
  sh.fillStyle=gradient;sh.fillRect(0,0,128,128);
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(4.7,2.5),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,opacity:.65}));
  contact.rotation.x=-Math.PI/2;contact.position.y=.015;scene.add(contact);

  const toggle=document.getElementById('toggle'),toggleIcon=document.getElementById('toggleIcon');
  const speed=document.getElementById('speed'),speedValue=document.getElementById('speedValue');
  let playing=true,pace=1,walkTime=0;
  toggle.addEventListener('click',()=>{
    playing=!playing; toggleIcon.textContent=playing?'Ⅱ':'▶';
    toggle.setAttribute('aria-label',playing?'Pause walking':'Resume walking');
    toggle.title=playing?'Pause walking':'Resume walking';
  });
  speed.addEventListener('input',()=>{pace=Number(speed.value);speedValue.value=pace.toFixed(1)+'×';});
  document.getElementById('reset').addEventListener('click',()=>{userRotated=false;orbit.angle=.47;orbit.elevation=.18;resize();});

  let dragging=false,lastX=0,lastY=0;
  renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);});
  renderer.domElement.addEventListener('pointermove',e=>{
    if(!dragging)return;
    userRotated=true;orbit.angle-=(e.clientX-lastX)*.006;orbit.elevation=Math.max(-.12,Math.min(.9,orbit.elevation+(e.clientY-lastY)*.004));
    lastX=e.clientX;lastY=e.clientY;updateCamera();
  });
  renderer.domElement.addEventListener('pointerup',()=>dragging=false);
  renderer.domElement.addEventListener('pointercancel',()=>dragging=false);
  renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();userRotated=true;orbit.radius=Math.max(8,Math.min(24,orbit.radius+e.deltaY*.012));updateCamera();},{passive:false});

  resize();
  document.getElementById('loading').classList.add('hidden');
  const clock=new THREE.Clock();
  function animate(){
    requestAnimationFrame(animate);
    const delta=Math.min(clock.getDelta(),.05);
    if(playing) walkTime+=delta*pace;
    const t=walkTime*2.35;
    // A four-beat lateral-sequence walk: hind, fore, opposite hind, opposite fore.
    // Each knee flexes only during its swing phase; the body settles on the stance legs.
    const phases=[Math.PI,Math.PI*.48,0,Math.PI*1.48];
    legs.forEach((l,i)=>{
      const p=t+phases[i],s=Math.sin(p),lift=Math.max(0,Math.cos(p));
      l.hip.rotation.z=(l.isFront?-.035:.075)+s*(l.isFront?.29:.33);
      l.knee.rotation.z=(l.isFront?-.035:.035)+(l.isFront?-1:1)*lift*.34;
    });
    body.position.y=Math.sin(t*2+.3)*.038;
    body.rotation.z=Math.sin(t*2-.5)*.007;
    body.rotation.x=Math.sin(t+.5)*.012;
    head.rotation.z=Math.sin(t-.6)*.018;
    tail.rotation.x=Math.sin(t*.58)*.17;
    tail.rotation.z=Math.sin(t*.7)*.10;
    giraffe.position.x=Math.sin(t*.19)*.12;
    contact.position.x=giraffe.position.x;
    renderer.render(scene,camera);
  }
  animate();
})();
