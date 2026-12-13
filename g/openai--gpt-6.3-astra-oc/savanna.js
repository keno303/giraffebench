'use strict';
// The distant panorama stays on the horizon; the plain, trees and grasses
// travel by the same distance as a planted hoof, giving true parallax.
function savanna(scene) {
  const rand=generator(654891), loader=new T.TextureLoader();
  const panorama=loader.load(horizonMap);
  panorama.wrapS=T.RepeatWrapping;
  const sky=attach(scene,new T.SphereGeometry(310,64,32),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, uniforms:{atlas:{value:panorama}},
    vertexShader:`varying vec3 ray;
      void main(){ ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`,
    fragmentShader:`uniform sampler2D atlas; varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 coord=vec2(.5+atan(d.x,-d.z)/6.2831853,(asin(d.y)+.046)/.935728);
        vec3 c=texture2D(atlas,coord,-8.).rgb;
        gl_FragColor=vec4(mix(c,vec3(.16,.45,.69),smoothstep(.91,1.04,coord.y)),1.);
      }`
  }),false);
  sky.renderOrder=-10;sky.frustumCulled=false;
  const earth=loader.load(earthMap);earth.wrapS=earth.wrapT=T.RepeatWrapping;
  earth.anisotropy=software?2:8;earth.colorSpace=T.SRGBColorSpace;
  const walk={value:0}, contacts={value:animal.legs.map(()=>V())};
  const soil=new T.MeshLambertMaterial({color:0xffffff});
  soil.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{walk,contacts,earth:{value:earth}});
    shader.vertexShader='varying vec3 place;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      place=(modelMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=`uniform sampler2D earth;uniform float walk;uniform vec3 contacts[4]; varying vec3 place;\n`+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=place.xz+vec2(walk,0.);
        vec3 dirt=texture2D(earth,p*.247).rgb;
        vec3 coarse=texture2D(earth,p*.079).rgb;
        float margin=abs(p.y)+.22*sin(.89*p.x)+1.9*(coarse.g-.25)+.84*(dirt.r-.36);
        float grass=smoothstep(.51,1.84,margin);
        vec3 ground=mix(dirt,coarse,.23)*vec3(1.12,1.09,1.08);
        ground=mix(ground,vec3(.406,.247,.066)*(.33+coarse.r+dirt.g),grass);
        float ao=1.-.28*exp(-dot(place.xz*vec2(.65,1.54),place.xz*vec2(.65,1.54)));
        for(int i=0;i<4;i++){
          vec3 delta=place-contacts[i]+vec3(-.018,.136,0.);
          ao*=1.-.61*exp(-dot(delta*vec3(4.7,5.,8.),delta*vec3(4.7,5.,8.)));
        }
        diffuseColor.rgb*=ground*ao;`)
      .replace('#include <opaque_fragment>',`
        float dist=length(place.xz);
        outgoingLight=mix(outgoingLight,vec3(.60,.378,.131),smoothstep(4.,46.,dist)*.83);
        outgoingLight=mix(outgoingLight,vec3(.716,.41,.15),smoothstep(48.,145.,dist));
        #include <opaque_fragment>`);
  };
  const ground=attach(scene,new T.PlaneGeometry(460,460),soil,false);
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;

  // Camera-facing plant clumps. Instances beyond the view cone are discarded
  // on the CPU, then sorted for the transparent fringes of the finer leaves.
  function field() {
    const list=[], visible=[],canopies=[],trunks=loader.load(acaciaMap), blades=loader.load(bladesMap);
    function plant(x,z,w,h,id,f,span) {
      list.push({x,z,w,h,id,f,span,seed:rand()*80,flip:rand()>.5,tree:true});
    }
    function grove() {
      for(const side of [-1,1]) {
        for(let i=0;i<64;i++) {
          const h=2+rand()*4.3;
          plant((rand()-.5)*300,side*(55+rand()*84),h*(1.34+rand()*.96),h,i%4,.8+rand()*.23,300);
        }
        for(let i=0;i<154;i++) {
          const h=.46+1.9*rand();
          plant((rand()-.5)*195,side*(23+rand()*66),h*(1.56+rand()*1.15),h,4+i%2,.8+rand()*.31,195);
        }
        for(let i=0;i<8;i++) {
          const h=3.3+rand()*2.4;
          plant(i*28-108+rand()*7,side*(36+rand()*19),h*(1.63+rand()*.46),h,i%4,1,224);
        }
      }
      plant(-15.65,-16.8,10.32,5.27,1,1,224);
      plant(5.7,-31,6.36,3.75,2,1,224);
      plant(51,-18.4,8.81,4.98,0,.95,224);
      plant(-61,-22,10.06,5.09,3,1,224);
      for(const side of [-1,1])for(let i=0;i<92;i++) {
        const h=i%9===0?rand()*2.4+2.4:rand()*1.28+.44;
        plant((rand()-.5)*245,(3+rand()*18)*side,h*(1.65+rand()),h,h>2?i%4:4+i%2,.87+rand()*.17,245);
      }
    }
    grove();
    const nTrees=list.length;
    function meadow() {
      for(const side of [-1,1]) {
        for(let i=0;i<1450;i++) {
          const x=(rand()-.5)*30,z=side*(.82+rand()*6.2+.28*Math.sin(x*1.28)+.17*Math.cos(3*x));
          const h=(.14+.47*rand()**1.7)*smooth(.58,2.18,Math.abs(z))*(1+.24*Math.sin(2*x+z));
          if(h>.04)plant(x,z,h*(1.21+rand()*.78),h,Math.floor(rand()*8),.74+rand()*.43,30);
        }
        for(let i=0;i<420;i++) {
          const h=.04+.134*rand()**2;
          plant((rand()-.5)*26,side*(.38+rand()*1.42),h*1.35,h,rand()>.5?0:7,.8+rand()*.27,26);
        }
        for(let i=0;i<2850;i++) {
          const z=6.15+rand()**2*51,span=56+z*2.6,h=.36+rand()*.49;
          plant((rand()-.5)*span,z*side,h*(2.9+z*.087),h,rand()>.5?4:5,.67+rand()*.53,span);
        }
        for(let i=0;i<820;i++) {
          const z=side*(.86+rand()*6.2), h=.19+rand()*.44;
          plant((rand()-.5)*154,z,h*3.9,h,rand()>.5?4:5,.7+rand()*.42,154);
        }
      }
    }
    meadow();
    if(software)list.splice(nTrees,list.length-nTrees,...list.slice(nTrees).filter((_,i)=>i%2===0));
    for(let i=nTrees;i<list.length;i++)list[i].tree=false;
    const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
    const position=new T.InstancedBufferAttribute(new Float32Array(4*list.length),4).setUsage(T.DynamicDrawUsage);
    const info=new T.InstancedBufferAttribute(new Float32Array(4*list.length),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('stem',position); geo.setAttribute('traits',info);
    const clock={value:0};
    const mat=new T.ShaderMaterial({
      uniforms:{trunks:{value:trunks},blades:{value:blades},clock},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      vertexShader:`attribute vec4 stem;attribute vec4 traits;uniform float clock;
        varying vec2 tex; varying vec3 shade; varying float height; varying float tree;
        void main(){
          float index=traits.x;
          vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
          vec3 p=vec3(stem.x,-.012,stem.y);
          float dist=length(p.xz);
          float bend=0.;
          tree=step(traits.w,0.);
          vec2 cells=mix(vec2(4.,2.),vec2(2.,3.),tree);
          float haze=1.-exp(-mix(.033,.015,tree)*max(0.,dist-3.));
          if(tree<.5){
            bend=.074*uv.y*uv.y*stem.w*(sin(traits.w+1.7*clock)+.6*sin(4.*clock+stem.y));
          }
          p+=right*(position.x*stem.z+bend);p.y+=uv.y*stem.w;
          vec2 offset=vec2(mod(index,cells.x),cells.y-1.-floor(index/cells.x));
          height=uv.y;
          tex=(offset+mix(.012+.976*uv,uv,tree))/cells;
          shade=vec3(traits.y,haze,traits.z);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`uniform sampler2D trunks;uniform sampler2D blades;varying vec2 tex;varying vec3 shade;
        varying float height; varying float tree;
        void main(){
          vec4 sampleColor=tree>.5?texture2D(trunks,tex):texture2D(blades,tex,-.44);
          if(sampleColor.a<.014)discard;
          vec3 c=sampleColor.rgb*shade.x;
          if(tree>.5){
            sampleColor.a*=smoothstep(0.,.023,height)*smoothstep(0.,.017,1.-height);
            c=mix(c,vec3(.93,.771,.563),shade.y);
          }else{
            sampleColor.a*=smoothstep(0.,.14,height)*smoothstep(0.,.085,1.-height);
            c=vec3(c.r*.99,c.g*.95,c.b*.86+c.g*.13);
            c=mix(c,vec3(.901,.735,.468),shade.y);
          }
          gl_FragColor=vec4(c,sampleColor.a*shade.z);
        }`
    });
    const mesh=attach(scene,geo,mat,false);mesh.frustumCulled=false;mesh.renderOrder=1;
    // Soft, offset canopy shadows extend from each tree onto the field.
    const shadows=new T.InstancedMesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 q;varying float opacity;
        void main(){
          q=position.xy;opacity=instanceMatrix[2][2];
          gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`varying vec2 q;varying float opacity;
        void main(){
          float a=smoothstep(.0,.89,1.-dot(q,q));
          gl_FragColor=vec4(.236,.135,.041,a*opacity);
        }`
    }),nTrees);
    shadows.frustumCulled=false;scene.add(shadows);
    const shadowMatrix=new T.Matrix4();
    return (time,camera)=>{
      clock.value=time;
      const cx=camera.position.x,cz=camera.position.z, cos=Math.cos(view.yaw),sin=Math.sin(view.yaw);
      const slope=.278*camera.aspect;
      visible.length=canopies.length=0;
      for(const p of list) {
        const x=p.x-walk.value, px=x-p.span*Math.round(x/p.span);
        const dx=px-cx,dz=p.z-cz;
        const depth=-sin*dx-cos*dz;
        if(depth<.08||Math.abs(dx*cos-dz*sin)>slope*(depth+Math.abs(camera.position.y))+p.w)continue;
        const margin=p.span/2-Math.abs(px);
        let alpha=smooth(0,p.tree?11:2,margin)*smooth(.45,p.tree?10:2,depth);
        if(p.tree)alpha*=smooth(13,26,depth)*smooth(14,22,Math.hypot(px,p.z));
        else {
          alpha*=smooth(.35,1.95,Math.abs(p.z));
          if(p.span===154)alpha*=smooth(9,14,Math.abs(px));
        }
        if(alpha<=.002)continue;
        p.alpha=alpha;p.px=px;p.depth=depth;p.sunlight=1;
        if(p.tree&&depth<65){
          p.shadowX=px-p.w*.38;p.shadowZ=p.z-p.w*.125;
          p.shadow=alpha*smooth(65,27,depth);
          // Local z is always zero on this plane. Store opacity in the unused z scale.
          shadowMatrix.set(p.w*.84,0,0,p.shadowX,0,0,1,.02,0,-p.w*.46,.57*p.shadow,p.shadowZ,0,0,0,1);
          shadows.setMatrixAt(canopies.length,shadowMatrix);canopies.push(p);
        }
        if(!p.tree&&(Math.abs(px)>8||Math.abs(p.z)>9)) {
          for(const tree of canopies){
            const a=(px-tree.shadowX)/(.84*tree.w),b=(p.z-tree.shadowZ)/(.46*tree.w);
            p.sunlight=Math.min(p.sunlight,1-.39*tree.shadow*smooth(1,.16,a*a+b*b));
          }
        }
        visible.push(p);
      }
      shadows.instanceMatrix.needsUpdate=true;shadows.count=canopies.length;
      visible.sort((a,b)=>b.depth-a.depth);
      for(let i=0;i<visible.length;i++) {
        const p=visible[i];
        position.setXYZW(i,p.px,p.z,p.flip?-p.w:p.w,p.h);
        info.setXYZW(i,p.id,p.f*p.sunlight,p.alpha,p.tree?-1:p.seed);
      }
      position.needsUpdate=info.needsUpdate=true;geo.instanceCount=visible.length;
    };
  }
  const foliage=field();
  return (time,camera)=>{
    walk.value=time*stride/period;
    animal.legs.forEach((leg,i)=>contacts.value[i].copy(leg.foot.position));
    foliage(time,camera);
  };
}
