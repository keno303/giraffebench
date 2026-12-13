'use strict';
const $=id=>document.getElementById(id);
const canvas=$('world');
const context=canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'});
const gpu=context?.getExtension('WEBGL_debug_renderer_info');
const software=!!gpu&&/SwiftShader|llvmpipe|software|softpipe/i.test(context.getParameter(gpu.UNMASKED_RENDERER_WEBGL));
const renderer=new T.WebGLRenderer({canvas,context,antialias:true});
renderer.shadowMap.enabled=true; renderer.shadowMap.type=software?T.PCFShadowMap:T.PCFSoftShadowMap;
const scene=new T.Scene(), camera=new T.PerspectiveCamera(31,1,.035,420);
const sun=new T.DirectionalLight(0xffebc9,3.45);
sun.position.set(5.5,6.36,2.28);sun.target.position.set(0,2.1,0);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-5,right:5,bottom:-5,top:5,near:.5,far:21});
sun.shadow.mapSize.setScalar(software?1024:2048);sun.shadow.normalBias=.009;sun.shadow.bias=-.00017;
scene.add(sun,sun.target,new T.HemisphereLight(0xf3f7ff,0xffd1ae,1.08));
const rim=new T.DirectionalLight(0xffde98,2.25); rim.position.set(-4,3,-4);scene.add(rim);
const animal=makeGiraffe(scene), landscape=savanna(scene), track=trackDetails(scene), flock=birds(scene);
let aspect, distance,dirty=true;
T.DefaultLoadingManager.onLoad=()=>dirty=true;
function resize(){
  dirty=true;
  aspect=innerWidth/innerHeight;camera.aspect=aspect;
  distance=Math.max(7.23,5.36/aspect,innerHeight<530?8.12:0)/.5546;
  camera.updateProjectionMatrix();
  const pixels=software?900000:3600000;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8,Math.sqrt(pixels/(innerWidth*innerHeight))));
  renderer.setSize(innerWidth,innerHeight,false);
}
resize();addEventListener('resize',resize);
const home={yaw:.281,pitch:-.078,zoom:1,height:2.435,center:.574};
const target={...home}, view={...home};
let t=0,paused=false,speed=1,previous=performance.now(),sound=null,audible=false;
function draw(time) {
  animal.update(time);
  const radius=distance/view.zoom, r=radius*Math.cos(view.pitch);
  const elevation=view.pitch+.058*smooth(.85,.46,aspect);
  camera.position.set(view.center+r*Math.sin(view.yaw),Math.max(.18,view.height+radius*Math.sin(elevation)),r*Math.cos(view.yaw));
  camera.lookAt(view.center,view.height,0);
  landscape(time,camera);
  track(time);flock(time);
  renderer.render(scene,camera);
}
function frame(now){
  const dt=clamp((now-previous)*.001,0,software?.165:.09);previous=now;
  const oldTime=t;
  if(!paused)t+=dt*speed;
  if(audible&&!paused)sound.update(t,oldTime);
  for(const key in home){
    if(Math.abs(view[key]-target[key])>.00001)dirty=true;
    view[key]=mix(view[key],target[key],1-Math.exp(-dt*14));
  }
  if(!paused||dirty){draw(t);dirty=false;}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function setButton(id,active,text) {
  $(id).classList.toggle('active',active);$(id).title=text;$(id).setAttribute('aria-label',text);
}
function resetView() {
  // Take the shortest route back, even after several complete rotations.
  view.yaw=home.yaw+Math.atan2(Math.sin(view.yaw-home.yaw),Math.cos(view.yaw-home.yaw));
  Object.assign(target,home);
}
$('reset').onclick=resetView;
$('play').onclick=()=>{
  paused=!paused;setButton('play',paused,paused?'Play (Space)':'Pause (Space)');
  sound?.toggle(audible&&!paused);
};
$('rate').oninput=event=>{
  speed=Number(event.target.value);$('speed').value=speed+'×';
  event.target.style.setProperty('--fill',`${(speed-.25)/1.75*100}%`);
};
$('sound').onclick=()=>{
  sound??=soundscape();audible=!audible;
  setButton('sound',audible,audible?'Mute sound':'Enable sound');
  sound.toggle(audible&&!paused);
};
if(!document.fullscreenEnabled)$('full').style.display='none';
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.addEventListener('fullscreenchange',()=>{
  const full=!!document.fullscreenElement;setButton('full',full,full?'Exit full screen':'Full screen');
});
document.addEventListener('visibilitychange',()=>{
  previous=performance.now();sound?.toggle(!document.hidden&&audible&&!paused);
});
function orbit(dx,dy){
  target.yaw-=dx;
  const low=Math.asin(clamp((.27-target.height)*target.zoom/distance,-.98,.8));
  target.pitch=clamp(target.pitch+dy,Math.max(-.58,low),1.19);
}
function zoom(factor,x,y) {
  const z=clamp(target.zoom*factor,.74,6.2);
  const visible=.5546*distance/innerHeight;
  const amount=visible*(1/target.zoom-1/z);
  target.height=clamp(target.height+(innerHeight*.5-y)*amount,0,5.34);
  target.center=clamp(target.center+(x-innerWidth*.5)*amount*Math.cos(target.yaw),-1.6,2.73);
  target.zoom=z;
  if(z<=1) {target.height=home.height;target.center=home.center;}
}
canvas.addEventListener('wheel',e=>{
  e.preventDefault();zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1)*.0014,-.33,.33)),e.clientX,e.clientY);
},{passive:false});
canvas.ondblclick=e=>{
  if(target.zoom>1.25){resetView();return;}
  // Focus a double-click on the actual point on the animal, including from
  // end-on views where the shoulders and face have different depths.
  const ray=new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight),camera);
  animal.root.traverse(part=>{if(part.isSkinnedMesh)part.computeBoundingSphere();});
  const hit=ray.intersectObject(animal.root)[0];
  if(!hit){zoom(2.9,e.clientX,e.clientY);return;}
  target.center=hit.point.x;target.height=hit.point.y;
  target.zoom=hit.point.y>4.65?4.25:2.55;
};
canvas.oncontextmenu=e=>e.preventDefault();
const pointers=new Map();
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);
};
canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId); if(!prev)return;
  pointers.set(e.pointerId,e);
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  if(pointers.size===2) {
    const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
    const dist=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
    zoom(dist(e)/Math.max(1,dist(prev)),(other.clientX+e.clientX)/2,(other.clientY+e.clientY)/2);
  } else if(e.buttons===2||e.shiftKey) {
    const k=distance*.5546/target.zoom/innerHeight;
    target.height=clamp(target.height+dy*k,.05,5.4);
    target.center=clamp(target.center-dx*k*Math.cos(view.yaw),-1.7,2.78);
  } else orbit(dx*.006,dy*.004);
};
canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.code==='Space') {e.preventDefault();if(!e.repeat)$('play').click();}
  if(e.code==='KeyR')resetView();
  if(e.code==='KeyH')document.body.classList.toggle('immersive');
  if(e.target===$('rate'))return;
  if(e.code==='ArrowLeft')orbit(.13,0);
  if(e.code==='ArrowRight')orbit(-.13,0);
  if(e.code==='ArrowUp')orbit(0,.08);
  if(e.code==='ArrowDown')orbit(0,-.08);
  if(e.key==='+'||e.key==='=')zoom(1.16,innerWidth/2,innerHeight/2);
  if(e.key==='-')zoom(.86,innerWidth/2,innerHeight/2);
});
