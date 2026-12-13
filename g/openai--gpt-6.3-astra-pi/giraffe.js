'use strict';
const T = THREE,
  V = (...a) => new T.Vector3(...a),
  PI = Math.PI,
  TAU = PI * 2;
const { sin, cos, sqrt, abs, min, max, pow, exp } = Math;
function clamp(x, a = 0, b = 1) {
  return max(a, min(b, x));
}
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function randomSeed(n) {
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function mesh(parent, geo, mat) {
  const m = new T.Mesh(geo, mat);
  parent.add(m);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
function solid(color, roughness = 0.88) {
  return new T.MeshStandardMaterial({ color, roughness });
}
function ell(p, mat, x, y, z, a, b, c) {
  let m = mesh(p, new T.SphereGeometry(1, 28, 18), mat);
  m.position.set(x, y, z);
  m.scale.set(a, b, c);
  return m;
}
function line(p, mat, pts, r, segments = 15) {
  return mesh(
    p,
    new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((q) => V(...q))), segments, r, 7, false),
    mat
  );
}
// Cubic interpolation through cross sections with non-uniform spacing.
function sample(rows, t) {
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1][0] < t) i++;
  const a = rows[max(0, i - 1)],
    b = rows[i],
    c = rows[i + 1],
    d = rows[min(rows.length - 1, i + 2)],
    h = c[0] - b[0],
    u = clamp((t - b[0]) / h),
    v = 1 - u;
  return b.map(
    (x, j) =>
      x * v * v * (1 + 2 * u) +
      c[j] * u * u * (1 + 2 * v) +
      u * v * h * ((v * (c[j] - a[j])) / (c[0] - a[0]) - (u * (d[j] - x)) / (d[0] - b[0]))
  );
}
function geometry(pos, ids) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(ids);
  g.computeVertexNormals();
  return g;
}
// Cross sections [along, height, depth, vertical radius, lateral radius].
function loft(p, mat, rows, axis = 'x', slices = 48, n = 32, shape = null) {
  let pos = [],
    ids = [];
  for (let i = 0; i <= slices; i++) {
    const t = rows[0][0] + ((rows.at(-1)[0] - rows[0][0]) * i) / slices,
      [, h, z, a, b] = sample(rows, t);
    for (let j = 0; j < n; j++) {
      let u = (TAU * j) / n,
        x = t,
        y = h + a * cos(u),
        w = z + b * sin(u);
      let q = axis === 'x' ? [x, y, w] : axis === 'y' ? [y, x, w] : [w, y, x];
      pos.push(...(shape ? shape(q, u) : q));
      if (i) {
        let k = i * n + j,
          l = i * n + ((j + 1) % n);
        if (axis === 'x') ids.push(k - n, l - n, k, l - n, l, k);
        else ids.push(k - n, k, l - n, l - n, k, l);
      }
    }
  }
  return mesh(p, geometry(pos, ids), mat);
}
function hairs(p, mat) {
  let pos = [],
    ids = [];
  return {
    strand(a, b, c, w, dir = [0, 0, 1]) {
      let k = pos.length / 3;
      for (const [pt, r] of [
        [a, w],
        [b, w * 0.67],
      ])
        for (const s of [-1, 1]) pos.push(...pt.map((v, i) => v + s * dir[i] * r));
      pos.push(...c);
      ids.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
    },
    finish() {
      mat.side = T.DoubleSide;
      return mesh(p, geometry(pos, ids), mat);
    },
  };
}
// 3D cellular pigment in bind space: the coat stays continuous across bending joints.
function coat(face = false) {
  const m = solid(0xffffff, 0.94);
  m.vertexColors = !face;
  m.customProgramCacheKey = () => (face ? 'face' + face : 'hide');
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      `${face ? '' : 'attribute vec3 bindPos;'} varying vec3 hide;\n` +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n hide=${face === 'jaw' ? 'position+vec3(.07,-.085,0.)' : face ? 'position' : 'bindPos'};`
      );
    s.fragmentShader =
      `varying vec3 hide;
 vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
 float fleck(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0.,1.);
 return mix(mix(mix(h33(i).x,h33(i+e.yxx).x,f.x),mix(h33(i+e.xyx).x,h33(i+e.yyx).x,f.x),f.y),mix(mix(h33(i+e.xxy).x,h33(i+e.yxy).x,f.x),mix(h33(i+e.xyy).x,h33(i+1.).x,f.x),f.y),f.z);}
 vec3 pigment(vec3 p){
 float grit=fleck(p*112.0),n=fleck(p*18.),fine=fleck(p*48.);
 float fibers=fleck(p*vec3(310.,62.,247.)+vec3(-47.*p.y,0.,0.));
 ${
   face
     ? 'vec3 q=p*10.5+15.;'
     : `float y=p.y;float leg=1.-smoothstep(1.2,2.18,y);
 vec3 q=vec3(p.x*(3.25+1.7*leg),3.35*y-1.65*min(y,1.85)*min(y,1.85)/3.7+1.65*min(y,1.85),p.z*3.65)+17.;
 q+=smoothstep(2.9,4.85,y)*vec3(.65*(p.x-1.25),.4*(y-3.4),.9*p.z);`
 }
 q+=.23*vec3(fleck(p*6.),fleck(p*6.+21.),fleck(p*7.-19.))+.056*vec3(n,fine,grit)+.018*(fibers-.5);
 vec3 f=fract(q),id=floor(q);float d1=9.,d2=9.,seed=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
 vec3 o=vec3(float(i),float(j),float(k)),r=h33(id+o);vec3 v=o+.12+.76*r-f;float d=dot(v,v);
 if(d<d1){d2=d1;d1=d;seed=r.x;}else d2=min(d,d2);}
 float edge=sqrt(d2)-sqrt(d1);float width=.043+.036*n+.042*seed+.033*(fine-.5)+.042*(grit-.5)+.083*smoothstep(.5,.83,sqrt(d1));
 vec3 light=vec3(1.,.858,.626);vec3 dark=mix(vec3(.392,.168,.074),vec3(.726,.383,.155),seed*.68+n*.32);
 ${
   face
     ? `float fade=smoothstep(-.08,.33,p.x);
 light=mix(vec3(.91,.694,.424),vec3(.753,.507,.286),fade);
 width+=.065+fade*.32;
 float spots=.74*(1.-fade)*smoothstep(-.145,-.018,p.y);
 vec3 col=mix(light,dark,spots*smoothstep(width-.06,width+.06,edge));
 float mask=length((p.xy-vec2(.155,.062))*vec2(7.,9.));col=mix(mix(vec3(.34,.179,.087),vec3(1.,.867,.623),smoothstep(.35,.78,mask)),col,smoothstep(.65,1.31,mask));
 col=mix(col,vec3(.94,.805,.598),1.-smoothstep(-.156,-.063,p.y));
 col=mix(col,vec3(.376,.264,.21)+.114*n,smoothstep(.421,.638,p.x+.047*n));
 col*=1.-.23*smoothstep(.55,.665,p.x)*(1.-smoothstep(-.093,-.035,p.y));`
     : `float under=(1.-smoothstep(1.75,2.1,y))*(1.-smoothstep(.27,.59,abs(p.x)));
 float inside=(1.-smoothstep(.08,.23,abs(p.z)))*(1.-smoothstep(1.55,2.05,y));
 float throat=smoothstep(.885,1.085,p.x-.251*(y-2.4))*smoothstep(2.2,2.9,y);
 float pale=max(under,max(inside,.56*throat));
 width+=leg*.122+pale*.21;
 float aa=.024+clamp(fwidth(edge)*.47,.0,.064);
 float blot=smoothstep(width-aa,width+aa,edge)*smoothstep(.74,1.44,y+.14*n)*(1.-pale*.89);
 vec3 col=mix(light,dark,blot);
 col=mix(col,vec3(1.,.912,.739),.6*max(pale,1.-smoothstep(.54,1.37,y)));
 col*=1.-.16*exp(-pow(abs(y-.98)*10.,2.))-.22*(1.-smoothstep(.12,.38,y));
 col*=1.-.101*inside-.093*under-.13*smoothstep(4.43,4.85,y);
 col*=1.-.11*exp(-abs(y-1.79)*6.)*(1.-smoothstep(.1,.32,abs(p.z)));`
 }
 float texel=length(fwidth(p));
 col*=.888+.1*n+.095*(fine-.5)+.127*grit+.22*(fibers-.5)*(1.-smoothstep(.004,.014,texel));
 return pow(col,vec3(2.2));}
 ` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n diffuseColor.rgb*=pigment(hide);`
        )
        .replace(
          '#include <opaque_fragment>',
          `float sheen=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.3);
 outgoingLight+=sheen*vec3(.22,.144,.071)*(.28+.72*smoothstep(-.2,.35,(inverseTransformDirection(normal,viewMatrix)).y));
 #include <opaque_fragment>`
        );
  };
  return m;
}
const trunk = [
  [-1.155, 2.34, 2.35, 0.006],
  [-1.105, 2.12, 2.52, 0.188],
  [-0.94, 1.96, 2.65, 0.29],
  [-0.73, 1.88, 2.684, 0.345],
  [-0.5, 1.828, 2.693, 0.34],
  [-0.23, 1.753, 2.728, 0.361],
  [0.1, 1.714, 2.81, 0.382],
  [0.38, 1.724, 2.941, 0.365],
  [0.61, 1.733, 2.998, 0.326],
  [0.81, 1.783, 2.844, 0.286],
  [0.998, 1.977, 2.57, 0.196],
  [1.06, 2.2, 2.22, 0.01],
];
const neck = [
  [2, 0.6, 0.89, 0.144],
  [2.26, 0.468, 1.034, 0.236],
  [2.6, 0.377, 1.116, 0.288],
  [2.865, 0.386, 1.168, 0.273],
  [3.13, 0.59, 1.198, 0.235],
  [3.45, 0.755, 1.293, 0.196],
  [3.93, 0.972, 1.465, 0.165],
  [4.34, 1.134, 1.586, 0.147],
  [4.62, 1.21, 1.612, 0.138],
  [4.81, 1.286, 1.626, 0.143],
  [4.94, 1.392, 1.558, 0.083],
  [4.98, 1.45, 1.47, 0.01],
];
const front = [
  [0.071, 0.8, 0.02, 0.019, 0.226],
  [0.15, 0.765, 0.061, 0.05, 0.226],
  [0.21, 0.73, 0.056, 0.048, 0.226],
  [0.27, 0.71, 0.071, 0.058, 0.226],
  [0.36, 0.728, 0.052, 0.044, 0.226],
  [0.73, 0.747, 0.052, 0.043, 0.226],
  [0.9, 0.748, 0.066, 0.056, 0.226],
  [1.01, 0.747, 0.089, 0.071, 0.226],
  [1.11, 0.725, 0.078, 0.065, 0.226],
  [1.28, 0.694, 0.077, 0.065, 0.226],
  [1.55, 0.639, 0.104, 0.088, 0.226],
  [1.744, 0.57, 0.152, 0.102, 0.23],
  [1.91, 0.634, 0.195, 0.126, 0.231],
  [2.15, 0.708, 0.207, 0.139, 0.22],
  [2.4, 0.66, 0.206, 0.118, 0.207],
  [2.71, 0.55, 0.148, 0.088, 0.165],
  [2.896, 0.462, 0.01, 0.01, 0.124],
];
const rear = [
  [0.071, -0.765, 0.024, 0.024, 0.223],
  [0.15, -0.79, 0.061, 0.05, 0.223],
  [0.225, -0.839, 0.057, 0.05, 0.223],
  [0.28, -0.856, 0.072, 0.062, 0.223],
  [0.39, -0.87, 0.052, 0.044, 0.223],
  [0.78, -0.926, 0.054, 0.046, 0.223],
  [0.951, -0.949, 0.073, 0.064, 0.223],
  [1.035, -0.94, 0.102, 0.074, 0.223],
  [1.154, -0.873, 0.105, 0.077, 0.223],
  [1.36, -0.75, 0.137, 0.094, 0.222],
  [1.58, -0.655, 0.184, 0.128, 0.217],
  [1.726, -0.656, 0.228, 0.15, 0.219],
  [1.898, -0.737, 0.267, 0.166, 0.215],
  [2.142, -0.796, 0.297, 0.175, 0.202],
  [2.37, -0.815, 0.242, 0.15, 0.19],
  [2.546, -0.771, 0.163, 0.098, 0.157],
  [2.64, -0.74, 0.01, 0.01, 0.09],
];
function union(a, b, k) {
  return min(a, b) - (0.25 / k) * pow(max(0, k - abs(a - b)), 2);
}
function oval(x, y, a, b) {
  let u = x / a,
    v = y / b,
    d = sqrt(u * u + v * v);
  return (d - 1) * min(a, b);
}
// Surface nets on a signed field unify the neck, rib cage, shoulder blades and thighs.
function skinGeometry() {
  const step = 0.019,
    origin = [-1.3, -0.04, -0.4845],
    nx = 164,
    ny = 269,
    nz = 52,
    plane = nx * ny,
    N = plane * nz;
  let field = new Float32Array(N),
    ids = new Int32Array(N),
    pos = [],
    faces = [],
    xs = [],
    ys = [];
  for (let i = 0; i < nx; i++) xs.push(sample(trunk, origin[0] + i * step));
  for (let j = 0; j < ny; j++) ys.push([front, rear, neck].map((r) => sample(r, origin[1] + step * j)));
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) {
      let y = origin[1] + j * step,
        z = abs(origin[2] + step * k),
        [f, h, n] = ys[j];
      for (let i = 0; i < nx; i++) {
        let x = origin[0] + i * step,
          b = xs[i],
          d = 1;
        if (y > 1.52 && y < 3.2 && x >= -1.16 && x <= 1.06)
          d = oval(y - (b[1] + b[2]) / 2, z, (b[2] - b[1]) / 2, b[3]);
        if (y >= 2 && y < 4.98)
          d = union(d, oval(x - (n[1] + n[2]) / 2, z, (n[2] - n[1]) / 2, n[3]), 0.125);
        if (y > 0.071 && y < 2.896) {
          let l = x > 0 ? f : h;
          if (x > 0 || y < 2.64) d = union(d, oval(x - l[1], z - l[4], l[2], l[3]), 0.072);
        }
        field[k * plane + j * nx + i] = d;
      }
    }
  const delta = [1, nx, plane],
    offset = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let idx = k * plane + j * nx + i,
          mask = 0;
        for (let a = 0; a < 8; a++) if (field[idx + offset[a]] < 0) mask |= 1 << a;
        if (!mask || mask === 255) continue;
        let c = [0, 0, 0],
          count = 0;
        for (let a = 0; a < 8; a++)
          for (let b = 0; b < 3; b++)
            if (!(a & (1 << b))) {
              let v = idx + offset[a],
                s = field[v],
                t = field[v + delta[b]];
              if (s < 0 === t < 0) continue;
              c[0] += a & 1;
              c[1] += (a >> 1) & 1;
              c[2] += a >> 2;
              c[b] += s / (s - t);
              count++;
            }
        let m = (ids[idx] = pos.length / 3);
        pos.push(
          origin[0] + step * (i + c[0] / count),
          origin[1] + step * (j + c[1] / count),
          origin[2] + step * (k + c[2] / count)
        );
        for (let b = 0; b < 3; b++)
          if (field[idx] < 0 !== field[idx + delta[b]] < 0) {
            let u = delta[(b + 1) % 3],
              v = delta[(b + 2) % 3],
              a = ids[idx - u],
              h = ids[idx - v],
              r = ids[idx - v - u];
            if (field[idx] < 0) faces.push(m, a, r, m, r, h);
            else faces.push(m, h, r, m, r, a);
          }
      }
  // Relax surface-net sampling artifacts, particularly on the slender cannon bones.
  let p = new Float32Array(pos),
    sum = new Float32Array(p.length),
    num = new Uint8Array(p.length / 3);
  for (let j = 0; j < 4; j++) {
    sum.fill(0);
    num.fill(0);
    for (let i = 0; i < faces.length; i++) {
      let a = faces[i],
        b = faces[i % 3 === 2 ? i - 2 : i + 1];
      num[a]++;
      for (let d = 0; d < 3; d++) sum[a * 3 + d] += p[b * 3 + d];
    }
    for (let i = 0; i < p.length; i++) p[i] += 0.48 * (sum[i] / num[(i / 3) | 0] - p[i]);
  }
  // Long tendons and major muscle groups break up the continuous surface.
  const bell = (x) => exp(-x * x);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2],
      side = z < 0 ? -1 : 1;
    if (y > 2.53) {
      const axis = x - 0.417 * (y - 3.37) - 0.979;
      const cord = 0.009 * bell((axis + 0.102) * 18) - 0.009 * bell((axis - 0.106) * 29);
      p[i + 2] +=
        side * cord * smooth(0.059, 0.155, abs(z)) * smooth(2.57, 3.2, y) * smooth(4.72, 4.28, y);
    }
    if (y > 1.49 && y < 2.92) {
      const scapula = 0.022 * bell((x - 0.63 + 0.27 * (y - 2.45)) * 10) * bell((y - 2.39) * 3.16);
      const ribs = 0.0036 * sin(x * 31 + (2.38 - y) ** 2 * 7) * bell(x * 3.38) * bell((y - 2.31) * 4.06);
      const thigh = 0.019 * bell((x + 0.698 + 0.41 * (y - 2.1)) * 11) * bell((y - 2.12) * 3.75);
      p[i + 2] += side * smooth(0.26, 0.34, abs(z)) * (scapula + ribs + thigh);
    }
  }
  const g = geometry(p, faces);
  g.setAttribute('bindPos', g.attributes.position.clone());
  // Bake soft occlusion into the hide before discarding the density grid.
  // Trace cosine-weighted rays from the surface to nearby voxels only.
  const rays = [],
    normals = g.attributes.normal.array,
    ao = new Float32Array(p.length);
  for (let i = 0; i < 42; i++) {
    let y = (i + 0.5) / 21 - 1,
      r = sqrt(1 - y * y);
    rays.push([cos(2.39996 * i) * r, y, sin(2.39996 * i) * r]);
  }
  for (let i = 0; i < p.length; i += 3) {
    let shadow = 0;
    const x = (p[i] - origin[0]) / step,
      y = (p[i + 1] - origin[1]) / step,
      z = (p[i + 2] - origin[2]) / step;
    for (let j = 0; j < rays.length; j++) {
      const [u, v, w] = rays[j],
        strength = u * normals[i] + v * normals[i + 1] + w * normals[i + 2];
      if (strength < 0.12) continue;
      for (let t = 3; t < 38; t = t * 1.28 + 1) {
        const a = Math.round(x + t * u),
          b = Math.round(y + t * v),
          c = Math.round(z + t * w);
        if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) break;
        if (field[a + nx * b + plane * c] < -0.005) {
          shadow += strength * (1 - t / 43);
          break;
        }
      }
    }
    ao[i] = ao[i + 1] = ao[i + 2] = 1 - min(0.54, shadow * 0.089);
  }
  g.setAttribute('color', new T.BufferAttribute(ao, 3));
  return g;
}

function headDetails(head) {
  const rand = randomSeed(712),
    brown = solid(0x744125),
    tip = solid(0x371e14),
    black = solid(0x190f0d),
    rim = solid(0x533326),
    hide = coat(true),
    ears = [],
    eyes = [];
  loft(
    head,
    hide,
    [
      [-0.191, 0.014, 0, 0.006, 0.006],
      [-0.155, 0.012, 0, 0.118, 0.106],
      [-0.057, 0.007, 0, 0.19, 0.164],
      [0.051, -0.006, 0, 0.219, 0.173],
      [0.147, -0.008, 0, 0.207, 0.171],
      [0.223, -0.014, 0, 0.177, 0.147],
      [0.304, -0.019, 0, 0.147, 0.123],
      [0.387, -0.024, 0, 0.122, 0.103],
      [0.421, -0.015, 0, 0.106, 0.1],
      [0.514, -0.024, 0, 0.098, 0.116],
      [0.583, -0.04, 0, 0.09, 0.114],
      [0.641, -0.061, 0, 0.066, 0.088],
      [0.676, -0.078, 0, 0.031, 0.049],
      [0.683, -0.086, 0, 0.001, 0.002],
    ],
    'x',
    84,
    52,
    ([x, y, z]) => [
      x,
      y + 0.038 * exp(-pow((x - 0.15) * 17, 2) - pow(z * 17, 2)) * smooth(0.11, 0.185, y),
      z,
    ]
  );
  const jaw = group(head, 0.07, -0.085);
  loft(jaw, coat('jaw'), [
    [0.195, 0.004, 0, 0.005, 0.007],
    [0.267, -0.033, 0, 0.038, 0.074],
    [0.313, -0.042, 0, 0.041, 0.083],
    [0.407, -0.049, 0, 0.04, 0.089],
    [0.489, -0.06, 0, 0.044, 0.09],
    [0.531, -0.058, 0, 0.043, 0.088],
    [0.565, -0.051, 0, 0.024, 0.06],
    [0.581, -0.049, 0, 0.002, 0.002],
  ]);
  ell(head, rim, 0.55, -0.113, 0, 0.111, 0.022, 0.09);

  const whiskers = hairs(head, solid(0x906f4d)),
    tuft = hairs(head, tip);
  for (const s of [-1, 1]) {
    let horn = group(head, -0.033, 0.113, s * 0.092);
    horn.rotation.z = 0.08;
    horn.rotation.x = s * 0.18;
    const hornMat = solid(0xffffff);
    hornMat.vertexColors = true;
    const shaft = loft(
      horn,
      hornMat,
      [
        [0, 0, 0, 0.079, 0.067],
        [0.06, 0, 0, 0.056, 0.045],
        [0.182, -0.009, 0, 0.033, 0.031],
        [0.249, -0.015, 0, 0.036, 0.035],
        [0.28, -0.014, 0, 0.045, 0.041],
        [0.3, -0.015, 0, 0.012, 0.012],
      ],
      'y',
      30
    );
    const tint = [];
    for (let i = 0; i < shaft.geometry.attributes.position.count; i++) {
      let h = shaft.geometry.attributes.position.getY(i);
      tint.push(
        ...new T.Color(0xdeaa6c)
          .lerp(new T.Color(0x773a1a), smooth(0.052, 0.189, h + 0.022 * sin(i * 3.5)))
          .lerp(new T.Color(0x391e13), smooth(0.203, 0.289, h))
          .toArray()
      );
    }
    shaft.geometry.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
    ell(horn, tip, -0.015, 0.28, 0, 0.046, 0.036, 0.043);
    let hornHair = hairs(horn, tip);
    for (let i = 0; i < 150; i++) {
      let x = rand() * 0.072 - 0.036,
        z = rand() * 0.06 - 0.03;
      hornHair.strand(
        [x - 0.013, 0.264, z],
        [x - 0.013, 0.302, z],
        [x * 1.25 - 0.019, 0.306 + 0.028 * rand(), z * 1.25],
        0.003,
        [cos(i), 0, sin(i)]
      );
    }
    hornHair.finish();
    // Pinna with a folded outer rim, recessed velvet interior and pale guard hairs.
    let ear = group(head, -0.079, 0.094, s * 0.133);
    ears.push(ear);
    ear.rotation.y = -s * 0.66;
    ear.rotation.x = -s * 0.46;
    let pos = [],
      idx = [],
      colors = [];
    for (let i = 0; i <= 36; i++)
      for (let j = 0; j < 32; j++) {
        let t = i / 36,
          u = (TAU * j) / 32,
          w = pow(max(0, sin(PI * t)), 0.73),
          c = cos(u),
          v = sin(u);
        pos.push(0.035 * w * v + 0.078 * w * c * c - 0.024 * t, 0.107 * w * c, s * 0.325 * t);
        let color = new T.Color(v > 0 ? 0x6f3722 : 0xac6738)
          .lerp(new T.Color(0xffde9b), smooth(0.057, 0.94, abs(c)) * smooth(0.02, 0.26, t))
          .lerp(new T.Color(0x3b2015), smooth(0.7, 0.975, t));
        colors.push(...color.toArray());
        if (i) {
          let a = i * 32 + j,
            b = i * 32 + ((j + 1) % 32);
          idx.push(a - 32, b - 32, a, b - 32, b, a);
        }
      }
    let geo = geometry(pos, idx);
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    mesh(ear, geo, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }));
    let fluff = hairs(ear, solid(0xf4d197));
    for (let i = 0; i < 250; i++) {
      let t = 0.08 + rand() * 0.78,
        c = (rand() > 0.5 ? 1 : -1) * (0.65 + 0.35 * rand()),
        w = pow(sin(t * PI), 0.73),
        a = 0.03 * w + 0.059 * w * c * c - 0.024 * t,
        b = 0.105 * w * c,
        z = s * 0.325 * t;
      fluff.strand(
        [a, b, z],
        [a + 0.009, b * 0.88, z + s * 0.011],
        [a + 0.014, b * 0.69, z + s * 0.026],
        0.002,
        [0, 0, 1]
      );
    }
    fluff.finish();
    const eye = group(head, 0.16, 0.064, s * 0.148);
    eyes.push(eye);
    eye.rotation.y = s * 0.29;
    eye.scale.set(0.93, 0.85, 0.84);
    ell(eye, brown, 0, 0, 0, 0.065, 0.057, 0.025);
    ell(eye, black, 0.007, -0.004, s * 0.011, 0.053, 0.043, 0.03);
    const iris = solid(0x56311e, 0.2),
      cornea = solid(0x0d0907, 0.11);
    for (const mat of [iris, cornea])
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `vec3 ref=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
 outgoingLight+=vec3(.09,.122,.156)*smoothstep(.19,.79,ref.y);
 #include <opaque_fragment>`
        );
      };
    ell(eye, iris, 0.012, -0.004, s * 0.018, 0.041, 0.036, 0.027);
    ell(eye, cornea, 0.014, -0.005, s * 0.024, 0.032, 0.023, 0.023);
    ell(eye, new T.MeshBasicMaterial({ color: 0xfff4d9 }), 0.022, 0.009, s * 0.044, 0.006, 0.005, 0.004);
    line(
      eye,
      black,
      [
        [-0.046, 0, 0.019 * s],
        [-0.022, 0.026, s * 0.035],
        [0.014, 0.03, 0.036 * s],
        [0.043, 0.018, 0.031 * s],
        [0.06, -0.005, 0.013 * s],
      ],
      0.005
    );
    line(
      eye,
      brown,
      [
        [-0.058, 0.014, 0.001 * s],
        [-0.027, 0.046, 0.012 * s],
        [0.018, 0.046, 0.011 * s],
        [0.055, 0.019, 0.001 * s],
      ],
      0.011
    );
    const lashes = hairs(eye, black);
    for (let i = 0; i < 37; i++) {
      let t = i / 37,
        x = -0.042 + 0.097 * t,
        y = 0.005 + 0.025 * sin(t * PI),
        z = s * (0.019 + 0.019 * sin(t * PI));
      lashes.strand(
        [x, y, z],
        [x - 0.006, y + 0.005, z + 0.017 * s],
        [x - 0.012 + 0.008 * rand(), y + 0.009 + 0.012 * rand(), z + s * (0.022 + 0.012 * rand())],
        0.0015,
        [1, 0, 0]
      );
    }
    lashes.finish();
    let nose = group(head, 0.574, -0.019, s * 0.104);
    nose.rotation.y = 0.37 * s;
    nose.rotation.x = -0.28 * s;
    nose.rotation.z = -0.37;
    ell(nose, rim, 0, 0, 0, 0.059, 0.035, 0.012);
    ell(nose, black, 0.003, 0, s * 0.007, 0.046, 0.019, 0.009);
    line(
      nose,
      solid(0x8c6850),
      [
        [-0.048, -0.004, s * 0.006],
        [-0.018, 0.022, s * 0.009],
        [0.024, 0.024, s * 0.01],
        [0.05, 0.009, s * 0.002],
      ],
      0.006
    );
    line(
      head,
      rim,
      [
        [0.38, -0.09, s * 0.082],
        [0.437, -0.103, s * 0.084],
        [0.515, -0.11, s * 0.093],
        [0.59, -0.119, s * 0.088],
        [0.637, -0.123, s * 0.061],
        [0.658, -0.116, s * 0.012],
      ],
      0.005
    );
    for (let i = 0; i < 64; i++) {
      let x = 0.49 + rand() * 0.14,
        y = -0.06 - rand() * 0.049,
        z = s * (0.11 - 0.35 * max(0, x - 0.544));
      whiskers.strand(
        [x, y, z],
        [x + 0.01, y - 0.005, z + 0.011 * s],
        [x + 0.021, y - rand() * 0.034, z + 0.027 * s],
        0.0006,
        [1, 0, 0]
      );
    }
  }
  for (let i = 0; i < 300; i++) {
    let x = -0.124 + rand() * 0.17,
      z = rand() * 0.105 - 0.052;
    tuft.strand([x, 0.135, z], [x, 0.184, z], [x - 0.034, 0.195 + 0.048 * rand(), z * 1.1], 0.003);
  }
  tuft.finish();
  whiskers.finish();
  return (t) => {
    for (let i = 0; i < 2; i++) {
      let s = i * 2 - 1;
      ears[i].rotation.y =
        -s * (0.78 + 0.11 * sin(t * 2 + i) + 0.43 * pow(max(0, sin(t * 1.73 + i * 5)), 20));
      ears[i].rotation.x = -s * (0.49 + 0.12 * sin(t * 2.3 + i));
      eyes[i].scale.y = 0.85 - 0.79 * pow(max(0, cos(t * 1.6 + sin(t * 0.6) + 2)), 243);
    }
    jaw.rotation.z = -0.005 - 0.013 * pow(max(0, sin(t * 1.2)), 4);
  };
}
function mane(parent) {
  let rand = randomSeed(22),
    colors = [0x331c11, 0x60331c, 0x99592c, 0x3d2013];
  let brushes = colors.map((c) => hairs(parent, solid(c)));
  for (let i = 0; i < 5200; i++) {
    let y = 2.93 + rand() * 1.96,
      z = (rand() - 0.5) * 0.093,
      x = sample(neck, y)[1],
      l = (0.079 + 0.034 * rand()) * smooth(2.93, 3.2, y) * (1 - abs(z) * 6);
    brushes[i % 4].strand(
      [x + 0.035, y, z],
      [x - l * 0.6, y + 0.036, z * 0.74],
      [x - l, y + 0.036 + rand() * 0.043, z * 0.45],
      0.0035,
      [0, 1, rand() - 0.5]
    );
  }
  const base = [];
  for (let i = 0; i <= 36; i++) {
    let y = 2.935 + i * 0.054,
      a = smooth(0, 5, i) * smooth(36, 33, i);
    base.push([y, sample(neck, y)[1] - 0.021 * a, 0, 0.038 * a + 0.001, 0.031 * a + 0.001]);
  }
  return [...brushes.map((h) => h.finish()), loft(parent, solid(0x532a13), base, 'y', 54, 12)];
}
function tail(parent) {
  let root = group(parent, -1.055, 2.473),
    links = [];
  let k = root;
  const dark = solid(0x382013),
    shaft = solid(0xffffff),
    rand = randomSeed(213);
  shaft.vertexColors = true;
  for (let i = 0; i < 10; i++) {
    k = group(k, 0, i ? -0.114 : 0);
    links.push(k);
    const r = 0.039 - i * 0.002,
      geo = new T.CylinderGeometry(r, r - 0.002, 0.129, 16, 7, true),
      colors = [];
    for (let j = 0; j < geo.attributes.position.count; j++) {
      const length = i + 0.5 - geo.attributes.position.getY(j) / 0.114;
      const c = new T.Color(0xd39e5f)
        .lerp(new T.Color(0x834419), 0.41 + 0.4 * sin(length * 4.1 + sin(j * 0.37)))
        .lerp(new T.Color(0x392010), smooth(5.74, 8.26, length));
      colors.push(...c.toArray());
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    let m = mesh(k, geo, shaft);
    m.position.y = -0.056;
  }
  loft(
    k,
    dark,
    [
      [-0.474, -0.052, 0, 0.002, 0.003],
      [-0.29, -0.055, 0, 0.058, 0.06],
      [-0.15, -0.019, 0, 0.056, 0.056],
      [0.036, 0, 0, 0.022, 0.022],
    ],
    'y'
  );
  for (let c of [0x2e1a11, 0x482615, 0x65371e]) {
    let h = hairs(k, solid(c));
    for (let i = 0; i < 240; i++) {
      let x = rand() * 0.094 - 0.047,
        z = rand() * 0.09 - 0.045;
      h.strand(
        [x * 0.35, 0.01, z * 0.35],
        [x * 1.65 - 0.044, -0.264, z * 1.6],
        [x - 0.055, -0.35 - rand() * 0.19, z],
        0.004,
        [sin(i), 0, cos(i)]
      );
    }
    h.finish();
  }
  return (t) => {
    links.forEach((g, i) => {
      g.rotation.z =
        (i === 0 ? -0.95 : i < 4 ? 0.249 : 0.018) +
        0.077 * sin(3 * t - 0.65 * i) -
        0.09 * pow(max(0, sin(1.32 * t - 0.32 * i)), 8);
      g.rotation.x = 0.112 * sin(2.1 * t - 0.39 * i) + 0.17 * pow(max(0, sin(1.32 * t - 0.32 * i)), 6);
    });
  };
}
