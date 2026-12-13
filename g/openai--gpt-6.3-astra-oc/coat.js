'use strict';
// All coat coordinates are evaluated in the bind pose. A warped volume of
// irregular cells wraps around the chest, neck and limbs without UV seams.
const coatGLSL=`
varying vec3 rest;
vec3 hash33(vec3 p) {
  p=fract(p*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
float furNoise(vec3 p) {
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  vec3 d=vec3(1,0,0);
  return mix(mix(mix(hash33(i).x,hash33(i+d.xyy).x,f.x),mix(hash33(i+d.yxy).x,hash33(i+d.xxy).x,f.x),f.y),
             mix(mix(hash33(i+d.yyx).x,hash33(i+d.xyx).x,f.x),mix(hash33(i+d.yxx).x,hash33(i+1.).x,f.x),f.y),f.z)-.5;
}
vec2 rosettes(vec3 p) {
  vec3 base=floor(p), f=fract(p);
  float a=10.,b=10.,c=10.,id=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++) {
    vec3 cell=vec3(float(i),float(j),float(k));
    vec3 h=hash33(base+cell);
    vec3 v=cell+.12+.76*h-f;
    float d=dot(v,v);
    if(d<a){c=b;b=a;a=d;id=h.x;}
    else if(d<b){c=b;b=d;}else c=min(c,d);
  }
  // Rounding at vertices where three or more patches meet.
  float edge=sqrt(b)-sqrt(a)-.065*pow(max(0.,1.-(c-b)*5.),2.);
  return vec2(edge,id);
}
vec3 coat(vec3 p){
  float x=p.x,y=p.y,z=abs(p.z);
  float furAngle=.47+.66*smoothstep(2.99,4.11,y)-.65*smoothstep(4.38,5.01,y);
  vec3 flow=vec3(mat2(cos(furAngle),-sin(furAngle),sin(furAngle),cos(furAngle))*p.xy,p.z);
  float fine=furNoise(flow*vec3(164.,530.,510.));
  float grain=furNoise(p*145.);
  float mottle=furNoise(p*17.);
  vec3 warp=vec3(furNoise(p*8.),furNoise(p*9.+34.),furNoise(p*8.5-17.));
  vec3 q;
  #ifdef FACE
    q=p*vec3(13.,14.,11.)+vec3(22.,31.,9.);
  #else
    float leg=1.-smoothstep(1.,2.38,y);
    float neck=smoothstep(3.42,5.05,y);
    q=vec3(x*3.75+(x-sign(x)*.85)*leg*3.8*smoothstep(.3,.67,abs(x))+(x-2.)*neck*1.9,
           y*3.7-2.9*pow(max(0.,2.15-y),2.)+1.12*pow(max(0.,y-3.5),2.),
           p.z*(2.95+leg*3.4+neck*2.1));
    q+=vec3(.17*y,.07*x,0.)+vec3(62.,29.,43.);
  #endif
  vec2 cell=rosettes(q+warp*.21+vec3(mottle,grain,mottle)*.047);
  float edge=cell.x+.024*grain+.039*fine+.038*furNoise(p*42.);
  float aa=clamp(fwidth(edge)*.5,.021,.075);
  vec3 ivory=vec3(.93,.69,.36);
  vec3 chestnut=mix(vec3(.205,.043,.009),vec3(.46,.143,.025),cell.y);
  vec3 pigment;
  #ifdef FACE
    float bridge=smoothstep(.06,.35,x);
    float cheek=(1.-smoothstep(.03,.28,x))*(1.-smoothstep(.09,.18,y));
    float orbit=length((p.xy-vec2(.064,.026))*vec2(6.7,8.8));
    float faceSpots=smoothstep(.16-aa,.16+aa,edge)*smoothstep(.55,1.25,orbit);
    pigment=mix(vec3(.68,.354,.114),ivory,.5+cheek*.4);
    pigment=mix(pigment,chestnut,faceSpots*(.18+cheek*.76));
    pigment=mix(pigment,vec3(.47,.19,.047),bridge*smoothstep(-.14,.04,y)*.8);
    pigment=mix(pigment,vec3(.77,.54,.31),smoothstep(.27,.49,x));
    float nose=smoothstep(.43,.61,x+grain*.02+mottle*.045+(y+.18)*.35);
    pigment=mix(pigment,vec3(.165,.081,.046),nose);
    float lip=abs(y+.18+.19*(x-.39)+.37*(x-.39)*(x-.39));
    pigment*=1.-.57*smoothstep(.36,.5,x)*(1.-smoothstep(0.,.024,lip));
    pigment*=1.-.21*smoothstep(.48,.58,x)*(1.-smoothstep(.03,.089,z));
    pigment=mix(pigment,vec3(.097,.039,.022),smoothstep(.10,.27,y)*.98);
    pigment=mix(pigment,vec3(.034,.012,.005),smoothstep(.245,.30,y));
    pigment=mix(vec3(.042,.012,.004),pigment,smoothstep(.28,.62,orbit));
    pigment*=1.+grain*.14+mottle*.13;
  #else
    float underside=(1.-smoothstep(2.005,2.248,y+warp.y*.061))*(1.-smoothstep(.355,.642,abs(x)));
    float pale=max(underside,1.-smoothstep(.91,1.71,y+mottle*.17));
    ivory=mix(ivory,vec3(.98,.82,.57),pale);
    float spots=smoothstep(.075+.051*leg-aa,.075+.051*leg+aa,edge);
    chestnut*=.94+.16*mottle+.15*grain+.18*(1.-smoothstep(.08,.28,edge));
    pigment=mix(ivory,chestnut,spots*(1.-pale*.995));
    pigment=mix(pigment,vec3(.31,.165,.083),1.-smoothstep(.11,.32,y+grain*.03));
    pigment*=mix(.72,1.,smoothstep(.05,.24,z)+smoothstep(2.,2.5,y)*(1.-smoothstep(.05,.24,z)));
  #endif
  return pigment*(1.+.22*fine+.08*grain+.06*mottle);
}
`;

function hideMaterial(face=false) {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.93});
  mat.customProgramCacheKey=()=>face?'face':'coat';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 rest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrest=position;');
    shader.fragmentShader=(face?'#define FACE\n':'')+coatGLSL+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=coat(rest);')
      .replace('#include <opaque_fragment>',`
        float fuzz=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.6);
        outgoingLight+=fuzz*(.045+diffuseColor.rgb*.33)*vec3(1.,.77,.46);
        #include <opaque_fragment>`);
  };
  return mat;
}
