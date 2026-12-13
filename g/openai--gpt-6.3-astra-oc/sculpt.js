// Smooth implicit modelling tools. Units are metres, +Y is up, +X is forward.
'use strict';
const T = THREE, V = (x,y,z) => new T.Vector3(x,y,z), TAU = 2*Math.PI;
const clamp = (v,lo=0,hi=1) => Math.max(lo,Math.min(v,hi));
const mix = (a,b,t) => a+(b-a)*t;
function smooth(a,b,x) { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); }
function generator(seed) {
  return () => { seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; };
}
function geometry(vertices, indices, colors) {
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  if(indices) geo.setIndex(indices);
  if(colors) geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
function attach(group,geo,mat,shadow=true) {
  const mesh=new T.Mesh(geo,mat);
  mesh.castShadow=shadow; mesh.receiveShadow=shadow;
  group.add(mesh);
  return mesh;
}
function oval(group,mat,x,y,z,a,b,c,angle=0) {
  const mesh=attach(group,new T.SphereGeometry(1,28,18),mat);
  mesh.position.set(x,y,z); mesh.scale.set(a,b,c); mesh.rotation.z=angle;
  return mesh;
}

// Rasterise only the bounding box of each primitive, blending its field into
// the previous one. This allows muscular volumes to share one continuous skin.
function sculpt([x0,y0,z0],[x1,y1,z1],h) {
  const nx=Math.ceil((x1-x0)/h), ny=Math.ceil((y1-y0)/h), nz=Math.ceil((z1-z0)/h);
  const layer=nx*ny, size=layer*nz, d=new Float32Array(size).fill(1);
  function stamp(x,y,z,rx,ry,rz,k,field,cut=false) {
    const margins=k+3*h;
    const xL=Math.max(0,Math.floor((x-rx-x0-margins)/h)), xR=Math.min(nx,Math.ceil((x+rx-x0+margins)/h));
    const yL=Math.max(0,Math.floor((y-ry-y0-margins)/h)), yR=Math.min(ny,Math.ceil((y+ry-y0+margins)/h));
    const zL=Math.max(0,Math.floor((z-rz-z0-margins)/h)), zR=Math.min(nz,Math.ceil((z+rz-z0+margins)/h));
    const sign=cut?-1:1;
    for(let l=zL;l<zR;l++) for(let j=yL;j<yR;j++) {
      let i=xL+nx*j+layer*l;
      for(let a=xL;a<xR;a++,i++) {
        const v=field(x0+a*h-x,y0+j*h-y,z0+l*h-z), old=d[i]*sign;
        const overlap=Math.max(0,k-Math.abs(v-old));
        d[i]=sign*(Math.min(v,old)-overlap*overlap/(4*k));
      }
    }
  }
  function mass(x,y,z,a,b,c,angle,k,cut=false) {
    const C=Math.cos(angle),S=Math.sin(angle), m=Math.min(a,b,c);
    stamp(x,y,z,Math.hypot(a*C,b*S),Math.hypot(a*S,b*C),c,k,(u,v,w)=>{
      const p=(u*C+v*S)/a, q=(v*C-u*S)/b, r=w/c;
      const f=p*p+q*q+r*r;
      return (Math.sqrt(f)-1)*Math.sqrt((.001+f)/(.001/(m*m)+p*p/(a*a)+q*q/(b*b)+r*r/(c*c)));
    },cut);
  }
  // A chain of tapered capsules. Fifth coordinate is the transverse radius.
  function stroke(points,k) {
    for(let i=1;i<points.length;i++) {
      const [x,y,z,r,w=r]=points[i-1], [X,Y,Z,R,W=R]=points[i];
      const u=X-x,v=Y-y,b=Z-z, len=u*u+v*v+b*b, rad=Math.max(r,R,w,W);
      stamp(x,y,z,Math.abs(u)+rad,Math.abs(v)+rad,Math.abs(b)+rad,k,(p,q,s)=>{
        const t=clamp((p*u+q*v+s*b)/len), a=mix(r,R,t), width=mix(w,W,t);
        p-=u*t; q-=v*t; s=(s-b*t)*a/width;
        return (Math.sqrt(p*p+q*q+s*s)-a)*Math.min(1,width/a);
      });
    }
  }
  // A horizontal loft for the long taper of the neck. Cache one elliptical
  // section per voxel row so its continuous profile is cheap to sample.
  function loft(profile,lo,hi,k) {
    const sections=[];
    for(let i=0;i<ny;i++) {
      const y=y0+i*h;
      const {x:left,y:right,z:width}=profile(clamp(y,lo,hi));
      sections.push({x:(left+right)*.5,r:(right-left)*.5,width,cap:Math.max(lo-y,y-hi)});
    }
    stamp(1.22,y0,0,1.3,hi-y0,.45,k,(x,y,z)=>{
      const s=sections[Math.round(y/h)], a=(x+1.22-s.x)/s.r, b=z/s.width;
      const distance=(Math.sqrt(a*a+b*b)-1)*s.width;
      return Math.max(distance,s.cap);
    });
  }
  function finish() {
    // Surface nets: each crossing cell contributes one vertex at the mean of
    // the edge intersections. Adjacent cells form quads around crossing edges.
    const corners=[0,1,nx,nx+1,layer,layer+1,layer+nx,layer+nx+1];
    const steps=[1,nx,layer], ids=new Int32Array(size), p=[], tri=[];
    const edges=[];
    for(let i=0;i<8;i++) for(let j=0;j<3;j++) if(!(i&(1<<j))) edges.push([i,i|(1<<j),j]);
    for(let z=0;z<nz-1;z++) for(let y=0;y<ny-1;y++) for(let x=0,i=nx*y+layer*z;x<nx-1;x++,i++) {
      const inside=d[i]<0;
      let n=1; while(n<8 && (d[i+corners[n]]<0)===inside)n++;
      if(n===8) continue;
      let sx=0,sy=0,sz=0,count=0;
      for(const [a,b,axis] of edges) {
        const da=d[i+corners[a]], db=d[i+corners[b]];
        if((da<0)===(db<0)) continue;
        const t=da/(da-db);
        sx+=axis===0?t:a&1; sy+=axis===1?t:(a>>1)&1; sz+=axis===2?t:a>>2; count++;
      }
      const id=ids[i]=p.length/3;
      p.push(x0+h*(x+sx/count),y0+h*(y+sy/count),z0+h*(z+sz/count));
      for(let j=0;j<3;j++) if((d[i+steps[j]]<0)!==inside) {
        const u=steps[(j+1)%3],v=steps[(j+2)%3], a=ids[i-u],b=ids[i-u-v],c=ids[i-v];
        if(inside)tri.push(id,a,b,id,b,c); else tri.push(id,c,b,id,b,a);
      }
    }
    // Lightly relax the net to remove grid-aligned shading artifacts.
    const sum=new Float32Array(p.length), weights=new Uint8Array(p.length/3);
    for(let pass=0;pass<3;pass++) {
      sum.fill(0); weights.fill(0);
      for(let j=0;j<tri.length;j++) {
        const a=tri[j], b=tri[j%3===2?j-2:j+1]; weights[a]++;
        for(let k=0;k<3;k++) sum[3*a+k]+=p[3*b+k];
      }
      for(let j=0;j<p.length;j++) p[j]=mix(p[j],sum[j]/weights[Math.floor(j/3)],.55);
    }
    const geo=geometry(p,tri), normals=geo.attributes.normal.array, ao=[];
    for(let i=0;i<p.length;i+=3) {
      let shade=0;
      for(const step of [3,7,12]) {
        const x=Math.round((p[i]-x0)/h+step*normals[i]);
        const y=Math.round((p[i+1]-y0)/h+step*normals[i+1]);
        const z=Math.round((p[i+2]-z0)/h+step*normals[i+2]);
        if(x>=0&&x<nx&&y>=0&&y<ny&&z>=0&&z<nz)shade+=clamp(1-d[x+nx*y+layer*z]/(h*step)-.08);
      }
      const f=1-.21*shade;
      ao.push(f,f,f);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(ao,3));
    return geo;
  }
  return {mass,stroke,loft,finish};
}

// Small tapered locks, whiskers and sculpted lines, batched in one draw.
function strands() {
  const p=[], colors=[], tri=[];
  function add(nodes, tint, sides=5) {
    let start=p.length/3, axis=V(0,0,1);
    const pts=nodes.map(n=>V(...n)), col=new T.Color(tint);
    for(let j=0;j<pts.length;j++) {
      const dir=pts[Math.min(j+1,pts.length-1)].clone().sub(pts[Math.max(j-1,0)]).normalize();
      if(Math.abs(axis.dot(dir))>.99) axis=V(0,1,0);
      const u=axis.clone().cross(dir).normalize(); axis=dir.clone().cross(u).normalize();
      for(let i=0;i<sides;i++) {
        const a=TAU*i/sides, r=nodes[j][3], f=nodes[j][4]??1;
        const v=pts[j].clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(axis,r*Math.sin(a));
        p.push(v.x,v.y,v.z); colors.push(col.r*f,col.g*f,col.b*f);
        const b=start+j*sides+i,c=start+j*sides+(i+1)%sides;
        if(j)tri.push(b-sides,c-sides,c,b-sides,c,b);
      }
    }
  }
  return {add, finish:()=>geometry(p,tri,colors)};
}
