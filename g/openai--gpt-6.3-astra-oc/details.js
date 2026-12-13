'use strict';
// Detail along the track: real curved blades, seed heads, small stones,
// and a little dust that separates from each hoof as it leaves the soil.
function trackDetails(scene) {
  const random=generator(75013), width=22;
  const stalks=[],colours=[],offsets=[],faces=[];
  function blade(x,z,h,w,slope,seed,tint) {
    const start=stalks.length/3, rot=random()*TAU;
    const r=Math.cos(rot)*w,s=Math.sin(rot)*w;
    const nodes=seed?[0,.36,.71,.77,.91,1]:[0,.51,.82,1];
    for(let i=0;i<nodes.length;i++) {
      const t=nodes[i],f=seed?[1,.8,.61,2.17,1.44,0][i]:1-t;
      const bend=slope*h*t*(t+.28), bright=(.38+.81*t)*(seed&&i>2?1.3:1);
      for(const sign of [-1,1]) {
        stalks.push(bend+sign*r*f,h*t,sign*s*f);
        colours.push(bright*tint.r,bright*tint.g,bright*tint.b);
        offsets.push(x,z);
      }
      const b=start+2*i;
      if(i)faces.push(b-2,b-1,b,b-1,b,b+1);
    }
  }
  for(let i=0;i<(software?190:720);i++) {
    const x=(random()-.5)*width,z=(random()>.5?-1:1)*(.78+random()**1.6*4.7);
    const height=(.15+random()**2*.51)*smooth(.5,2.18,Math.abs(z));
    const dir=random()*.46-.29;
    const base=new T.Color([0xdbad50,0xb49946,0xddb658,0xf9cd77,0xa39b53,0xc29848][i%6]);
    for(let j=0;j<17;j++) {
      const seed=random()>.68,spread=(random()-.5)*1.41;
      const h=height*(.49+random()*.68)*(seed?1.11:.86)*(1-.53*Math.abs(spread));
      blade(x+spread*.107,z+.12*random(),h,(seed?.0035:.006)*(.61+random()),dir+spread,
        seed,base.clone().multiplyScalar(.66+.72*random()));
    }
  }
  const straw=geometry(stalks,faces,colours);
  straw.setAttribute('root',new T.Float32BufferAttribute(offsets,2));
  const scroll={value:0},clock={value:0};
  const grass=attach(scene,straw,new T.ShaderMaterial({
    uniforms:{scroll,clock},side:T.DoubleSide,vertexColors:true,
    vertexShader:`uniform float scroll; uniform float clock; attribute vec2 root; varying vec3 c;
      void main(){
        vec3 p=position;
        float x=mod(root.x-scroll+11.,22.)-11.;
        p.y*=1.-smoothstep(8.9,10.9,abs(x));
        p.x+=x+.17*p.y*p.y*sin(clock*2.1+root.x*.92+root.y*.47);
        p.z+=root.y;
        c=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 c;
      void main(){ gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }),false);grass.frustumCulled=false;

  const stones=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshLambertMaterial(),660);
  const pebble=new T.Object3D(), pebbles=[];
  for(let i=0;i<stones.count;i++) {
    const size=.008+random()**3*.033;
    const z=(.28+random()*1.47)*(i%2?-1:1);
    pebbles.push({x:(random()-.5)*width,z,size:size*smooth(.22,.83,Math.abs(z)),yaw:random()*TAU});
    stones.setColorAt(i,new T.Color([0xae7b50,0x815a40,0xc1905c,0x724229][i%4]));
  }
  stones.receiveShadow=stones.castShadow=true;stones.frustumCulled=false;scene.add(stones);

  const particles=[],specks=12;
  for(const leg of animal.legs)for(let i=0;i<specks;i++)particles.push({leg,delay:random()*.12,dx:random()-.5,dz:random()-.5,v:random()});
  const motes=new T.BufferGeometry();
  const xyz=new T.BufferAttribute(new Float32Array(particles.length*3),3);
  const age=new T.BufferAttribute(new Float32Array(particles.length),1);
  motes.setAttribute('position',xyz);motes.setAttribute('life',age);
  const size={value:1};
  const trail=new T.Points(motes,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{size},
    vertexShader:`uniform float size;attribute float life;varying float a;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        a=life;
        gl_PointSize=clamp(size*(.056+life*.37)/max(.1,-p.z),1.,230.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying float a;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float fog=pow(max(0.,1.-dot(d,d)*4.),2.)*smoothstep(0.,.22,a)*(1.-a);
        gl_FragColor=vec4(.983,.773,.473,fog*.107);
      }`
  }));
  trail.frustumCulled=false;trail.renderOrder=2;scene.add(trail);
  return time=>{
    clock.value=time;scroll.value=time*stride/period;
    pebbles.forEach(({x,z,size,yaw},i)=>{
      x-=scroll.value;x-=width*Math.round(x/width);
      pebble.position.set(x,0,z);pebble.rotation.y=yaw;pebble.scale.set(size,size*.61,size*.89);
      pebble.updateMatrix();stones.setMatrixAt(i,pebble.matrix);
    });
    stones.instanceMatrix.needsUpdate=true;
    size.value=renderer.domElement.height/.5546;
    particles.forEach(({leg,delay,dx,dz,v},i)=>{
      const phase=(time/period+.108+(leg.s>0?0:.5)+(leg.fore?.855:1)+.36)%1;
      const seconds=phase*period;
      const life=clamp((seconds-delay)/.78);
      const x=leg.rest[4].x-stride*(.32+phase);
      xyz.setXYZ(i,x+dx*(.22+.19*life),.012+v*.21*life**.73,leg.z+dz*(.13+life*.25));
      age.setX(i,life);
    });
    xyz.needsUpdate=age.needsUpdate=true;
  };
}

function birds(scene) {
  const rand=generator(97),flock=[];
  const mat=new T.MeshBasicMaterial({color:0x635844,side:T.DoubleSide,transparent:true,opacity:.76});
  for(let i=0;i<6;i++) {
    const mesh=attach(scene,geometry(new Float32Array(8*3),[0,1,2,1,2,3,2,3,4,3,4,5,4,5,6,5,6,7]),mat,false);
    mesh.frustumCulled=false;
    flock.push({mesh,dx:i*2.22+rand()*2.5,y:14+rand()*3,z:-79+rand()*11,delay:rand()*13});
  }
  return t=>flock.forEach(({mesh,dx,y,z,delay})=>{
    const x=((t*.97+54)%216)-108+dx;
    mesh.position.set(x,y+.58*Math.sin(t*.54+delay),z);
    const flap=.31+.41*Math.sin(t*6.92+delay)*smooth(-.12,.9,Math.cos(t*1.41+delay));
    const roll=.12*Math.sin(t*1.24+delay);
    const p=mesh.geometry.attributes.position;
    for(let j=0;j<4;j++) {
      const u=[-1,-.38,.38,1][j];
      const a=flap*Math.abs(u)+u*roll+(j===0||j===3?-.093:.03);
      p.setXYZ(2*j,u*.53,a,.11*Math.abs(u));
      p.setXYZ(2*j+1,u*.53,a-(1-Math.abs(u))*.16,-.13);
    }
    p.needsUpdate=true;
  });
}
