(function () {
  'use strict';
  if (!window.THREE) {
    document.getElementById('loading').style.display = 'none';
    document.getElementById('error').hidden = false;
    return;
  }

  var THREE = window.THREE;
  var host = document.getElementById('scene');
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdacba6);
  scene.fog = new THREE.FogExp2(0xdacba6, 0.018);

  var camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 200);
  camera.position.set(12, 6.8, 15);
  camera.lookAt(0, 3.4, 0);

  var renderer = new THREE.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xfff4d9, 0x766d4b, 2.0));
  var sun = new THREE.DirectionalLight(0xffe5b0, 3.4);
  sun.position.set(-8, 16, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.00035;
  scene.add(sun);

  function canvasTexture() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 512;
    var x = c.getContext('2d');
    x.fillStyle = '#dca94f'; x.fillRect(0, 0, 512, 512);
    var rng = mulberry32(7342);
    for (var i=0; i<72; i++) {
      var px=rng()*540-14, py=rng()*540-14, r=11+rng()*31, sides=5+Math.floor(rng()*3);
      x.beginPath();
      for (var j=0; j<sides; j++) {
        var a=(j/sides)*Math.PI*2, rr=r*(.72+rng()*.32);
        var xx=px+Math.cos(a)*rr, yy=py+Math.sin(a)*rr;
        j ? x.lineTo(xx,yy) : x.moveTo(xx,yy);
      }
      x.closePath(); x.fillStyle = rng()>.3 ? '#8d4c25' : '#74401f'; x.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(1.6,1.25);
    tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
    return tex;
  }
  function mulberry32(a){ return function(){ var t=a+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;}; }

  var coat = new THREE.MeshStandardMaterial({ map:canvasTexture(), color:0xf3c76a, roughness:.82 });
  var pale = new THREE.MeshStandardMaterial({ color:0xe9c77e, roughness:.88 });
  var dark = new THREE.MeshStandardMaterial({ color:0x55311f, roughness:.9 });
  var black = new THREE.MeshStandardMaterial({ color:0x171510, roughness:.7 });
  var hoofMat = new THREE.MeshStandardMaterial({ color:0x2d251d, roughness:.95 });
  var eyeMat = new THREE.MeshStandardMaterial({ color:0x090705, roughness:.25, metalness:.05 });

  function mesh(geo, mat, parent, pos, scale, rot) {
    var m=new THREE.Mesh(geo,mat); parent.add(m);
    if(pos)m.position.set(pos[0],pos[1],pos[2]); if(scale)m.scale.set(scale[0],scale[1],scale[2]);
    if(rot)m.rotation.set(rot[0],rot[1],rot[2]); m.castShadow=true; m.receiveShadow=true; return m;
  }
  function ellipsoid(parent, pos, scale, mat, detail) { return mesh(new THREE.SphereGeometry(1, detail||24, detail||18),mat,parent,pos,scale); }
  function taperedCylinder(parent, len, top, bottom, mat, pos) {
    var pivot=new THREE.Group(); parent.add(pivot); if(pos)pivot.position.set(pos[0],pos[1],pos[2]);
    var part=mesh(new THREE.CylinderGeometry(top,bottom,len,12,2),mat,pivot,[0,-len/2,0]); return { pivot:pivot, mesh:part, len:len };
  }

  var giraffe = new THREE.Group(); scene.add(giraffe); giraffe.position.set(0,0,0); giraffe.rotation.y=-.16;
  var bodyRig = new THREE.Group(); bodyRig.position.y=4.12; giraffe.add(bodyRig);
  ellipsoid(bodyRig,[0,0,0],[2.15,.95,.78],coat,32);
  ellipsoid(bodyRig,[-1.65,.05,0],[.7,.83,.69],coat,24);
  ellipsoid(bodyRig,[1.55,.15,0],[.68,.78,.65],coat,24);
  ellipsoid(bodyRig,[.25,-.52,0],[1.55,.33,.65],pale,24);

  // Long neck, built on a tilted articulated root.
  var neckRoot=new THREE.Group(); neckRoot.position.set(1.55,.4,0); neckRoot.rotation.z=-.13; bodyRig.add(neckRoot);
  var neck=mesh(new THREE.CylinderGeometry(.39,.62,4.25,20,6),coat,neckRoot,[0,2.0,0],[1,1,1],[0,0,-.08]);
  ellipsoid(neckRoot,[-.33,4.0,0],[.46,.56,.5],coat,24);
  var headRig=new THREE.Group(); headRig.position.set(-.38,4.22,0); headRig.rotation.z=-.12; neckRoot.add(headRig);
  ellipsoid(headRig,[.05,.05,0],[.87,.52,.52],coat,28);
  ellipsoid(headRig,[.72,-.08,0],[.72,.36,.4],pale,24);
  ellipsoid(headRig,[1.18,-.1,0],[.38,.3,.33],dark,20);
  // nostrils, eyes and lashes
  [[1.28,.02,.27],[1.28,.02,-.27]].forEach(function(p){ellipsoid(headRig,p,[.075,.035,.045],black,12);});
  [[.05,.19,.46],[.05,.19,-.46]].forEach(function(p){ellipsoid(headRig,p,[.095,.09,.055],eyeMat,16);});
  // ears
  mesh(new THREE.SphereGeometry(1,16,10),coat,headRig,[-.28,.42,.48],[.18,.13,.48],[.15,0,.34]);
  mesh(new THREE.SphereGeometry(1,16,10),coat,headRig,[-.28,.42,-.48],[.18,.13,.48],[-.15,0,-.34]);
  // ossicones
  [-.25,.3].forEach(function(x){
    var horn=mesh(new THREE.CylinderGeometry(.06,.085,.55,10),dark,headRig,[x,.72,0]);
    horn.rotation.z=x<0?.08:-.05;
    ellipsoid(headRig,[x,.99,0],[.13,.11,.13],dark,14);
  });
  // Mane along neck rear edge
  for(var mi=0;mi<12;mi++){
    var my=.4+mi*.31, mw=.23*(1-mi/18);
    mesh(new THREE.ConeGeometry(mw,.45,4),dark,neckRoot,[-.48-my*.075,my,-.03],[1,1,1],[0,0,-Math.PI/2]);
  }

  // Tail with tuft.
  var tailRoot=new THREE.Group(); tailRoot.position.set(-2.0,.2,0); bodyRig.add(tailRoot); tailRoot.rotation.z=.45;
  var tail=taperedCylinder(tailRoot,1.45,.055,.1,dark,[0,0,0]); tail.pivot.rotation.z=-.35;
  ellipsoid(tail.pivot,[0,-1.5,0],[.18,.42,.18],dark,16);

  var legs=[];
  function makeLeg(x,z,front,phase) {
    var root=new THREE.Group(); root.position.set(x,-.48,z); bodyRig.add(root);
    ellipsoid(root,[0,0,0],[.42,.48,.36],coat,18);
    var upper=taperedCylinder(root,1.72,.20,.3,coat,[0,-.22,0]);
    var knee=new THREE.Group(); knee.position.y=-1.91; upper.pivot.add(knee);
    ellipsoid(knee,[0,0,0],[.25,.22,.23],dark,16);
    var lower=taperedCylinder(knee,1.48,.115,.17,pale,[0,-.05,0]);
    var ankle=new THREE.Group(); ankle.position.y=-1.55; knee.add(ankle);
    var hoof=ellipsoid(ankle,[.08,-.18,0],[.35,.19,.28],hoofMat,18); hoof.rotation.z=-.08;
    legs.push({root:root,knee:knee,ankle:ankle,phase:phase,front:front});
  }
  makeLeg(1.45,.46,true,0); makeLeg(1.45,-.46,true,Math.PI);
  makeLeg(-1.45,.46,false,Math.PI); makeLeg(-1.45,-.46,false,0);

  // Ground.
  var groundMat=new THREE.MeshStandardMaterial({color:0xc8b77f,roughness:1});
  var ground=mesh(new THREE.PlaneGeometry(180,180),groundMat,scene,[0,-.04,0],null,[-Math.PI/2,0,0]);
  ground.receiveShadow=true; ground.castShadow=false;
  var rng=mulberry32(443);
  var pebbleGeo=new THREE.DodecahedronGeometry(1,0), pebbleMat=new THREE.MeshStandardMaterial({color:0x947d50,roughness:1});
  for(var pi=0;pi<95;pi++){
    var a=rng()*Math.PI*2,r=5+rng()*47;
    var p=mesh(pebbleGeo,pebbleMat,scene,[Math.cos(a)*r,.02,Math.sin(a)*r],[.025+rng()*.09,.02+rng()*.06,.025+rng()*.1]); p.rotation.y=rng()*6;
  }
  // Grass clumps.
  var grassMat=new THREE.MeshStandardMaterial({color:0x817a41,roughness:1,side:THREE.DoubleSide});
  var bladeGeo=new THREE.ConeGeometry(.035,.55,3);
  for(var gi=0;gi<80;gi++){
    var ga=rng()*Math.PI*2,gr=6+rng()*34,g=new THREE.Group(); g.position.set(Math.cos(ga)*gr,0,Math.sin(ga)*gr); scene.add(g);
    for(var bj=0;bj<3;bj++){ var b=mesh(bladeGeo,grassMat,g,[(bj-1)*.08,.25,0]); b.rotation.z=(bj-1)*.18; }
  }
  function tree(x,z,s) {
    var t=new THREE.Group();t.position.set(x,0,z);t.scale.setScalar(s);scene.add(t);
    mesh(new THREE.CylinderGeometry(.18,.35,3.7,8),new THREE.MeshStandardMaterial({color:0x6d5232,roughness:1}),t,[0,1.85,0]);
    var crownMat=new THREE.MeshStandardMaterial({color:0x65713b,roughness:1});
    ellipsoid(t,[0,4,0],[2.3,.48,1.35],crownMat,16);ellipsoid(t,[-1.1,3.8,.1],[1.25,.42,.9],crownMat,14);ellipsoid(t,[1.1,3.78,-.1],[1.2,.38,.85],crownMat,14);
  }
  tree(-14,-11,1.15);tree(15,-18,.75);tree(-24,-27,1.4);

  // Soft contact shadow to ground the animal.
  var shadowCanvas=document.createElement('canvas');shadowCanvas.width=256;shadowCanvas.height=128;
  var sx=shadowCanvas.getContext('2d'),grad=sx.createRadialGradient(128,64,5,128,64,110);grad.addColorStop(0,'rgba(40,32,18,.38)');grad.addColorStop(1,'rgba(40,32,18,0)');sx.fillStyle=grad;sx.fillRect(0,0,256,128);
  var contact=mesh(new THREE.PlaneGeometry(6.8,3.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}),scene,[0,.012,0],null,[-Math.PI/2,0,0]);contact.castShadow=false;

  // Lightweight orbit controls, safe on file:// and touch devices.
  var orbit={yaw:.57,pitch:.17,dist:18,drag:false,x:0,y:0,target:new THREE.Vector3(0,4.05,0)};
  function updateCamera(){
    var cp=Math.cos(orbit.pitch); camera.position.set(orbit.target.x+Math.sin(orbit.yaw)*cp*orbit.dist,orbit.target.y+Math.sin(orbit.pitch)*orbit.dist,orbit.target.z+Math.cos(orbit.yaw)*cp*orbit.dist);camera.lookAt(orbit.target);
  }
  updateCamera();
  renderer.domElement.addEventListener('pointerdown',function(e){orbit.drag=true;orbit.x=e.clientX;orbit.y=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);});
  renderer.domElement.addEventListener('pointermove',function(e){if(!orbit.drag)return;orbit.yaw-=(e.clientX-orbit.x)*.006;orbit.pitch=Math.max(-.08,Math.min(.48,orbit.pitch+(e.clientY-orbit.y)*.004));orbit.x=e.clientX;orbit.y=e.clientY;updateCamera();});
  renderer.domElement.addEventListener('pointerup',function(){orbit.drag=false;});
  renderer.domElement.addEventListener('wheel',function(e){orbit.dist=Math.max(10,Math.min(27,orbit.dist+e.deltaY*.012));updateCamera();},{passive:true});

  var paused=false,speed=1,walkTime=0,last=performance.now();
  function setPaused(v){paused=v;document.body.classList.toggle('paused',v);document.getElementById('state').textContent=v?'RESTING':'WALKING';document.getElementById('pause').setAttribute('aria-label',v?'Resume animation':'Pause animation');}
  document.getElementById('pause').onclick=function(){setPaused(!paused);};
  document.getElementById('speed').oninput=function(e){speed=+e.target.value;};
  addEventListener('keydown',function(e){if(e.code==='Space'){e.preventDefault();setPaused(!paused);}});
  addEventListener('resize',function(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});

  function animate(now){
    requestAnimationFrame(animate); var dt=Math.min((now-last)/1000,.05);last=now;if(!paused)walkTime+=dt*speed;
    var cycle=walkTime*3.15;
    legs.forEach(function(l){
      var wave=Math.sin(cycle+l.phase), lift=Math.max(0,Math.sin(cycle+l.phase));
      l.root.rotation.z=wave*.32;
      l.knee.rotation.z=Math.max(0,-wave)*.36 + lift*.11;
      l.ankle.rotation.z=-l.root.rotation.z*.36-l.knee.rotation.z*.4;
    });
    bodyRig.position.y=4.12+Math.sin(cycle*2)*.045;
    bodyRig.rotation.z=Math.sin(cycle)*.012;
    neckRoot.rotation.z=-.13+Math.sin(cycle+1.2)*.018;
    headRig.rotation.z=-.12+Math.sin(cycle+2)*.025;
    tailRoot.rotation.x=Math.sin(cycle*.72)*.22;tailRoot.rotation.z=.45+Math.sin(cycle*.75)*.12;
    giraffe.position.x=Math.sin(walkTime*.12)*.25;
    renderer.render(scene,camera);
  }
  requestAnimationFrame(animate);
  setTimeout(function(){document.getElementById('loading').classList.add('done');},550);
}());
