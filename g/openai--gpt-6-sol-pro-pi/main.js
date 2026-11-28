/* The Long Stride — self-contained procedural Three.js field study. */
(() => {
  'use strict';
  const container = document.getElementById('scene');
  if (!window.THREE) { container.textContent = 'Unable to load the 3D renderer.'; return; }
  const T = THREE, scene = new T.Scene();
  scene.fog = new T.FogExp2(0xe9dcc3, 0.012);
  const renderer = new T.WebGLRenderer({antialias:true, alpha:true, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  container.appendChild(renderer.domElement);
  const camera = new T.OrthographicCamera(-6,6,4,-4,.1,150);
  const target = new T.Vector3(-.65,2.84,0);
  let angle = .20, elevation = .13, zoom = 1;
  function positionCamera(){
    const distance = 18;
    camera.position.set(target.x + Math.sin(angle)*distance*Math.cos(elevation),target.y + 2.7 + Math.sin(elevation)*distance*.5,target.z + Math.cos(angle)*distance*Math.cos(elevation));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }
  function resize(){
    const w=container.clientWidth,h=container.clientHeight,aspect=w/h;
    const v= aspect<.85 ? 13.5 : aspect<1.25 ? 8.8 : 8.15;
    target.set(aspect<.85?.25:-.65,aspect<.85?4.0:2.84,0);
    camera.left=-v*aspect/2/zoom;camera.right=v*aspect/2/zoom;
    camera.top=v/2/zoom;camera.bottom=-v/2/zoom;
    camera.updateProjectionMatrix();renderer.setSize(w,h);positionCamera();
  }
  window.addEventListener('resize',resize); resize();
  scene.add(new T.HemisphereLight(0xe7f1ec,0x94724c,.75));
  const sun=new T.DirectionalLight(0xffe5ad,1.3); sun.position.set(-4,11,8);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-11;sun.shadow.camera.right=11;
  sun.shadow.camera.top=11;sun.shadow.camera.bottom=-11;sun.shadow.camera.near=.5;sun.shadow.camera.far=38;
  sun.shadow.bias=-.00015; sun.shadow.normalBias=.025;sun.shadow.radius=3;scene.add(sun);
  const fill=new T.DirectionalLight(0xb9d5d0,.25);fill.position.set(5,5,-7);scene.add(fill);
  const mat=(color,roughness=1,other={})=>new T.MeshStandardMaterial({color,roughness,...other});
  const sand=mat(0xd6bb89);const dark=mat(0x503525);const hoofMat=mat(0x423226,.97);
  const gold=mat(0xc58c53);const pale=mat(0xe3b77c);const cream=mat(0xd9a66a);
  const jointMat=mat(0xc89455);const innerEar=mat(0xa87450);
  const ballGeo=new T.SphereGeometry(1,24,16);
  function ellipsoid(parent,material,pos,size,segGeo=ballGeo){const m=new T.Mesh(segGeo,material);m.position.set(...pos);m.scale.set(...size);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  function cylinderBetween(parent,a,b,rTop,rBottom,material,radial=12){
    const len=new T.Vector3(...a).distanceTo(new T.Vector3(...b));
    const mesh=new T.Mesh(new T.CylinderGeometry(rTop,rBottom,len,radial,1),material);
    mesh.position.copy(new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5));
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...b).sub(new T.Vector3(...a)).normalize());
    mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  // Reproducible organic coat patterns, painted into local canvas textures (no external images).
  let seed=94217;function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  function coat(cols,rows,style='body'){
    const c=document.createElement('canvas');c.width=1024;c.height=1024;const g=c.getContext('2d');
    const base=style==='leg'?'#ddb478':'#eac385';g.fillStyle=base;g.fillRect(0,0,1024,1024);
    // Fine variation under the markings gives the skin a soft, imperfect finish.
    for(let i=0;i<9000;i++){const x=random()*1024,y=random()*1024,r=random()*2+.4;g.fillStyle=random()>.5?'rgba(255,241,198,.055)':'rgba(96,57,23,.045)';g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}
    const cw=1024/cols,ch=1024/rows;
    for(let row=-1;row<=rows;row++)for(let col=-1;col<=cols;col++){
      const x=(col+.5+(random()-.5)*.26)*cw,y=(row+.5+(random()-.5)*.28)*ch;
      const rx=cw*(.40+random()*.075),ry=ch*(.39+random()*.075);
      const count=8+Math.floor(random()*4),pts=[];
      for(let k=0;k<count;k++){const a=(k/count)*Math.PI*2, f=.84+random()*.29;pts.push([x+Math.cos(a)*rx*f,y+Math.sin(a)*ry*f]);}
      g.beginPath();g.moveTo(pts[0][0],pts[0][1]);
      for(let k=1;k<count;k++)g.lineTo(pts[k][0],pts[k][1]);
      g.closePath();g.fillStyle=['#925025','#a25a2a','#a8602d','#965025','#ae6832'][Math.floor(random()*5)];g.fill();
      g.strokeStyle='rgba(111,63,31,.22)';g.lineWidth=2;g.stroke();
      // Sun-facing centers of patches catch a little of the light.
      g.save();g.clip();g.fillStyle='rgba(255,186,91,.07)';g.beginPath();g.ellipse(x-rx*.17,y-ry*.13,rx*.72,ry*.67,-.3,0,Math.PI*2);g.fill();g.restore();
    }
    const grad=g.createLinearGradient(0,0,0,1024);
    if(style==='leg'){grad.addColorStop(0,'rgba(239,204,145,.35)');grad.addColorStop(.63,'rgba(240,202,138,0)');grad.addColorStop(1,'rgba(239,207,155,.78)');g.fillStyle=grad;g.fillRect(0,0,1024,1024);}
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.encoding=T.sRGBEncoding;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tex;
  }
  const bodyMat=mat(0xffffff,.92,{map:coat(12,8)});
  const neckMat=mat(0xffffff,.91,{map:coat(8,14)});
  const legMat=mat(0xffffff,.96,{map:coat(8,11,'leg')});
  // Landscape. Broad tonal hills soften the horizon behind the subject.
  const fade=document.createElement('canvas');fade.width=4;fade.height=256;
  const fg=fade.getContext('2d'),gradient=fg.createLinearGradient(0,0,0,256);
  gradient.addColorStop(0,'black');gradient.addColorStop(.25,'white');gradient.addColorStop(1,'white');fg.fillStyle=gradient;fg.fillRect(0,0,4,256);
  const alpha=new T.CanvasTexture(fade);
  const groundMat=mat(0xc7aa7c,1,{alphaMap:alpha,transparent:true,depthWrite:false});
  const ground=new T.Mesh(new T.PlaneGeometry(200,52),groundMat);ground.rotation.x=-Math.PI/2;ground.position.set(0,-.055,10);ground.receiveShadow=true;scene.add(ground);
  function hill(z,color,phase,height){const shape=new T.Shape();shape.moveTo(-90,-2);shape.lineTo(-90,0);for(let x=-90;x<=90;x+=2){shape.lineTo(x,height*(.55+.35*Math.sin(x*.075+phase)+.2*Math.sin(x*.18-phase)));}shape.lineTo(90,-2);shape.closePath();const geo=new T.ShapeGeometry(shape,32),m=new T.Mesh(geo,new T.MeshBasicMaterial({color,transparent:true,opacity:.45,depthWrite:false,side:T.DoubleSide}));m.position.set(0,-.16,z);scene.add(m);}
  hill(-37,0x98aa9b,.3,2.5);hill(-27,0xb3ae93,2,1.7);hill(-19,0xc5b390,4,.85);
  function tree(x,z,s=1){
    const group=new T.Group();group.position.set(x,0,z);group.scale.setScalar(s);scene.add(group);
    const bark=mat(0x76694b),leaf=mat(0x718061,.98),leaf2=mat(0x89916a);
    cylinderBetween(group,[0,0,0],[.09,2.1,0],.065,.125,bark,7);
    for(const side of [-1,1]){
      cylinderBetween(group,[.06,1.43,0],[side*.84,2.3,0],.04,.08,bark,6);
      cylinderBetween(group,[side*.72,2.17,0],[side*1.2,2.35,0],.028,.045,bark,5);
    }
    ellipsoid(group,leaf,[0,2.5,0],[1.5,.25,.72]);
    ellipsoid(group,leaf2,[-.82,2.4,.1],[.85,.18,.6]);
    ellipsoid(group,leaf,[1,2.43,-.06],[.79,.19,.5]);
    ellipsoid(group,leaf2,[.05,2.68,0],[.82,.15,.5]);
  }
  tree(-14,-19,.72);tree(12,-25,.95);tree(-25,-32,1.05);tree(26,-38,1.05);
  const grassVertices=[];
  function tuft(x,z,s=1){
    for(let i=0;i<7;i++){const a=random()*6.28,r=(.07+random()*.13)*s,h=(.18+random()*.28)*s;
      grassVertices.push(x+Math.cos(a)*.04,0,z+Math.sin(a)*.04,x+Math.cos(a)*r,h,z+Math.sin(a)*r);}
  }
  for(let i=0;i<125;i++){const x=(random()-.5)*55,z=(random()-.5)*36-3;if(Math.abs(x)<2.5&&Math.abs(z)<1.7)continue;tuft(x,z,.55+random()*1.15);}
  const grassGeo=new T.BufferGeometry();grassGeo.setAttribute('position',new T.Float32BufferAttribute(grassVertices,3));
  scene.add(new T.LineSegments(grassGeo,new T.LineBasicMaterial({color:0xa59871,transparent:true,opacity:.61})));
  const rockMat=mat(0xbba580);for(let i=0;i<23;i++){const x=(random()-.5)*38,z=(random()-.5)*22-2;if((Math.abs(x)<2&&Math.abs(z)<2)||z< -4)continue;const r=.055+random()*.11;ellipsoid(scene,rockMat,[x,.005,z],[r,r*.42,r*.7]).rotation.y=random()*6;}
  // Main animal. All anatomy is grouped so the walking motion stays coherent.
  const animal=new T.Group();scene.add(animal);
  const torso=ellipsoid(animal,bodyMat,[-.11,2.52,0],[1.34,.63,.48]);torso.rotation.z=-.035;
  ellipsoid(animal,bodyMat,[-1.03,2.5,0],[.49,.54,.42]); // rounded haunches
  ellipsoid(animal,bodyMat,[.72,2.65,0],[.57,.68,.43]); // shoulders
  ellipsoid(animal,gold,[-.07,2.09,0],[.9,.15,.39]); // shaded underside
  // Vertical loft: gently S-curved, tapered neck with uninterrupted coat texture.
  function neckPoint(t){return {x:.72+.73*t-.13*Math.sin(t*Math.PI),y:2.75+2.72*t,rx:.40-.21*t+.025*Math.sin(t*5),rz:.33-.17*t};}
  const verts=[],uv=[],idx=[],rings=44,sides=32;
  for(let j=0;j<=rings;j++){const t=j/rings,p=neckPoint(t);for(let i=0;i<=sides;i++){const a=i/sides*Math.PI*2;verts.push(p.x+Math.cos(a)*p.rx,p.y,p.rz*Math.sin(a));uv.push(i/sides,t);}}
  for(let j=0;j<rings;j++)for(let i=0;i<sides;i++){const a=j*(sides+1)+i,b=a+sides+1;idx.push(a,b,a+1,b,b+1,a+1);}
  const neckGeo=new T.BufferGeometry();neckGeo.setAttribute('position',new T.Float32BufferAttribute(verts,3));neckGeo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));neckGeo.setIndex(idx);neckGeo.computeVertexNormals();
  const neck=new T.Mesh(neckGeo,neckMat);neck.castShadow=true;neck.receiveShadow=true;animal.add(neck);
  // Short dark mane traces the back of the neck, with individual coarse points.
  for(let i=0;i<34;i++){const t=.18+i*.0234,p=neckPoint(t),xx=p.x-p.rx*.96,yy=p.y;
    const m=new T.Mesh(new T.ConeGeometry(.055+random()*.016,.17+random()*.065,5),dark);
    m.position.set(xx-.025,yy,.005);m.rotation.z=.52;m.castShadow=true;animal.add(m);
  }
  // Head, cheek and long, soft muzzle.
  const head=new T.Group();head.position.set(1.43,5.43,0);animal.add(head);
  ellipsoid(head,cream,[.11,.08,0],[.37,.275,.23]);
  ellipsoid(head,pale,[.45,-.085,0],[.38,.19,.215]);
  ellipsoid(head,gold,[.31,-.21,0],[.32,.057,.19]);
  ellipsoid(head,pale,[.68,-.14,0],[.17,.12,.195]);
  // Muzzle dimples, nostrils, mouth and eyes on both sides.
  for(const side of [-1,1]){
    const nostril=ellipsoid(head,dark,[.697,-.025,side*.168],[.073,.039,.017]);nostril.rotation.z=.25;
    ellipsoid(head,mat(0x493629,.7),[.235,.19,side*.207],[.09,.093,.03]);
    ellipsoid(head,mat(0x130e0b,.23),[.255,.19,side*.232],[.056,.061,.02]);
    ellipsoid(head,mat(0xfff6df,.2),[.272,.215,side*.251],[.015,.016,.009]);
    const brow=ellipsoid(head,gold,[.245,.272,side*.194],[.115,.025,.034]);brow.rotation.z=-.18;
    // Pointed ears with smaller rose-brown inner surfaces.
    const ear=ellipsoid(head,cream,[-.21,.35,side*.393],[.18,.055,.25]);ear.rotation.x=side*.32;ear.rotation.y=side*.25;
    const inside=ellipsoid(head,innerEar,[-.19,.365,side*.42],[.119,.025,.16]);inside.rotation.x=side*.32;
    cylinderBetween(head,[-.115,.27,side*.14],[-.14,.69,side*.15],.036,.054,cream,9);
    ellipsoid(head,dark,[-.14,.72,side*.15],[.083,.082,.07]);
  }
  // A thin mouth line is tucked just under the muzzle.
  cylinderBetween(head,[.48,-.211,.16],[.72,-.193,.13],.008,.008,dark,6);
  cylinderBetween(head,[.48,-.211,-.16],[.72,-.193,-.13],.008,.008,dark,6);
  for(let i=0;i<5;i++){const m=new T.Mesh(new T.ConeGeometry(.038,.15,4),dark);m.position.set(-.07+i*.065,.36+(i%2)*.02,0);m.rotation.z=-.26;head.add(m);}
  // Long tail with a swinging tuft.
  const tail=new T.Group();tail.position.set(-1.37,2.61,0);animal.add(tail);
  cylinderBetween(tail,[0,0,0],[-.42,-.37,0],.024,.075,cream,8);
  cylinderBetween(tail,[-.42,-.37,0],[-.59,-.78,0],.019,.028,cream,7);
  const tuftMesh=ellipsoid(tail,dark,[-.63,-.84,0],[.095,.22,.075]);tuftMesh.rotation.z=-.37;
  for(let i=0;i<9;i++){const a=random()*6.28,m=new T.Mesh(new T.ConeGeometry(.025,.25,4),dark);m.position.set(-.65+Math.cos(a)*.035,-.95,Math.sin(a)*.035);m.rotation.z=Math.cos(a)*.24;tail.add(m);}
  // Limbs are posed with a small two-bone inverse-kinematics solve on every frame.
  const legs=[];
  for(const hind of [true,false])for(const side of [-1,1]){
    const group=new T.Group();animal.add(group);
    const upper=new T.Mesh(new T.CylinderGeometry(hind?.205:.155,hind?.135:.112,1,16),legMat);
    const lower=new T.Mesh(new T.CylinderGeometry(.11,.071,1,14),legMat);
    upper.castShadow=lower.castShadow=true;upper.receiveShadow=lower.receiveShadow=true;group.add(upper,lower);
    const hip=ellipsoid(group,legMat,[0,0,0],hind?[.25,.37,.22]:[.21,.30,.19]);
    const knee=ellipsoid(group,jointMat,[0,0,0],[.135,.145,.134]);
    const ankle=ellipsoid(group,cream,[0,0,0],[.085,.13,.086]);
    const hoof=new T.Group();group.add(hoof);
    const hBase=ellipsoid(hoof,hoofMat,[.035,.072,0],[.19,.13,.15]);
    for(const s of [-1,1])ellipsoid(hoof,hoofMat,[.105,.025,s*.075],[.145,.092,.076]);
    const fetlock=ellipsoid(hoof,cream,[-.015,.19,0],[.096,.12,.095]);
    legs.push({hind,side,group,upper,lower,hip,knee,ankle,hoof,hipX:hind?-1.03:.86,z:side*.325,phase:(hind?(side===1?0:Math.PI):(side===1?0:Math.PI))});
  }
  function pointBone(mesh,a,b){const va=new T.Vector3(...a),vb=new T.Vector3(...b);mesh.position.copy(va).add(vb).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),va.sub(vb).normalize());mesh.scale.y=new T.Vector3(...a).distanceTo(new T.Vector3(...b));}
  let elapsed=0,playing=true,speed=1,last=performance.now();
  function animate(now){requestAnimationFrame(animate);const dt=Math.min((now-last)/1000,.05);last=now;if(playing)elapsed+=dt*speed;
    const cycle=elapsed*2.75,bob=Math.sin(cycle*2-.5)*.036;
    animal.position.y=bob;animal.rotation.z=Math.sin(cycle*2+.3)*.007;
    head.rotation.z=Math.sin(cycle*2-.7)*.023;
    tail.rotation.x=Math.sin(cycle*1.4)*.16;tail.rotation.z=Math.sin(cycle*1.6)*.1;
    for(const l of legs){
      const p=cycle+l.phase,front=!l.hind,hx=l.hipX,z=l.z;
      const hipY=l.hind?2.28:2.24;
      // Feet spend half the cycle planted, then lift gently into the next step.
      const fx=hx+Math.sin(p)*.31+(l.hind?-.12:.02);
      const lift=Math.max(0,Math.cos(p))*.19;
      const footY=lift;
      const ay=footY+.29;
      const dx=fx-hx,dy=ay-hipY;
      const len=Math.hypot(dx,dy),L1=l.hind?1.06:1.02,L2=l.hind?1.13:1.09;
      const d=Math.min(len,L1+L2-.015);
      const along=(L1*L1-L2*L2+d*d)/(2*d),perp=Math.sqrt(Math.max(.002,L1*L1-along*along));
      const ux=dx/len,uy=dy/len;
      const bend=l.hind?-1:1;
      const kx=hx+ux*along+(-uy)*perp*bend;
      const ky=hipY+uy*along+ux*perp*bend;
      const a=[hx,hipY,z],k=[kx,ky,z],b=[fx,ay,z];
      pointBone(l.upper,a,k);pointBone(l.lower,k,b);
      l.hip.position.set(hx,hipY,z);l.knee.position.set(kx,ky,z);l.ankle.position.set(...b);
      l.hoof.position.set(fx,footY,z);l.hoof.rotation.z=Math.max(0,Math.cos(p))*.09;
    }
    renderer.render(scene,camera);
  }
  requestAnimationFrame(animate);
  // Interaction: orbit, pinch / wheel zoom, pause and gait speed.
  const play=document.getElementById('play'),icon=document.getElementById('playIcon'),label=document.getElementById('stateLabel');
  play.addEventListener('click',()=>{playing=!playing;play.setAttribute('aria-label',playing?'Pause animation':'Play animation');icon.className=playing?'pause-icon':'triangle-icon';icon.innerHTML=playing?'<b></b><b></b>':'';label.textContent=playing?'IN MOTION':'PAUSED';});
  const speedInput=document.getElementById('speed');speedInput.addEventListener('input',()=>{speed=Number(speedInput.value);document.getElementById('speedValue').textContent=speed.toFixed(1)+'×';});
  let dragging=false,px=0,py=0;
  container.addEventListener('pointerdown',e=>{dragging=true;px=e.clientX;py=e.clientY;container.setPointerCapture(e.pointerId);});
  container.addEventListener('pointermove',e=>{if(!dragging)return;angle+=((e.clientX-px)/container.clientWidth)*3.2;elevation=Math.max(-.4,Math.min(.65,elevation+(e.clientY-py)/container.clientHeight*1.2));px=e.clientX;py=e.clientY;positionCamera();});
  container.addEventListener('pointerup',()=>dragging=false);container.addEventListener('pointercancel',()=>dragging=false);
  container.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.72,Math.min(1.65,zoom*(e.deltaY>0?.92:1.08)));resize();},{passive:false});
})();
