import * as T from 'three';

// Metric field coordinates, with the long axis along Z. No extra image files:
// the base colour remains the original embedded 4096 px orthophoto-style map.
function generator(seed) {
  return () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}

function grainMap(size,filter) {
  // Each channel holds a different surface, centred on 0.5. The mipmap
  // pyramid automatically attenuates features smaller than the view footprint.
  const rnd=generator(19732001), data=new Uint8ClampedArray(size*size*4), mask=size-1;
  for(let i=0;i<data.length;i+=4){
    data[i]=126+(rnd()-.5)*68;
    data[i+1]=129+(rnd()-.5)*56;
    data[i+2]=128+(rnd()-.5)*125;
    data[i+3]=130+(rnd()-.5)*84;
  }
  for(let i=0;i<size*size*.133;++i){
    const x=rnd()*size,y=rnd()*size,t=rnd()*6.283,
      dx=.62*Math.cos(t),dy=.94*Math.sin(t),n=3+Math.floor(rnd()*10);
    for(let k=0;k<n;++k){
      const u=(x+k*dx+.027*k*k)&mask,v=(y+k*dy)&mask;
      const j=4*(u+size*v);
      data[j]=data[j]*.35+33+114*k/n;  // lower blade to light tip
      data[4*(((u+1)&mask)+size*v)]-=18;
    }
  }
  for(let i=0;i<size*size*.11;++i){
    const x=rnd()*size|0,y=rnd()*size|0,k=1+(rnd()*2.2|0),s=58+rnd()*143;
    for(let v=-k;v<=k;v++)for(let u=-k;u<=k;u++){
      if(u*u+v*v>k*k)continue;
      const j=4*(((x+u)&mask)+size*((y+v)&mask));
      data[j+2]=s-23*v+10*u;
      data[j+3]*=.79+.35*rnd();
    }
  }
  const tex=new T.DataTexture(new Uint8Array(data.buffer),size,size,T.RGBAFormat);
  tex.name='Sportflächen · Halme, Pigmente und Granulat';
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=filter;tex.needsUpdate=true;
  return tex;
}

// Match both the UV transform and metre limits to the actual imported mesh.
function layout(mesh) {
  const pos=mesh.geometry.attributes.position,tex=mesh.geometry.attributes.uv;
  const a=new T.Vector3(),lo=[1e6,1e6],hi=[-1e6,-1e6],u0=[],u1=[];
  for(let i=0;i<pos.count;i++){
    a.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    for(let j=0;j<2;j++){
      const p=j?a.z:a.x,uv=j?tex.getY(i):tex.getX(i);
      if(p<lo[j]){lo[j]=p;u0[j]=uv;}
      if(p>hi[j]){hi[j]=p;u1[j]=uv;}
    }
  }
  const x=(u1[0]-u0[0])/(hi[0]-lo[0]),z=(u1[1]-u0[1])/(hi[1]-lo[1]);
  return {bounds:new T.Vector2(hi[0],hi[1]),transform:new T.Vector4(x,z,u0[0]-x*lo[0],u0[1]-z*lo[1])};
}

function lineMask(mesh,mobile) {
  // Project the real chalk geometry onto the roots of the grass. This also
  // follows the arcs, radius marks, the three dots and the corner quadrants.
  const w=mobile?1024:2048,h=2*w,can=document.createElement('canvas');
  can.width=w;can.height=h;
  const ctx=can.getContext('2d'),g=mesh.geometry,p=g.attributes.position,q=new T.Vector3();
  ctx.fillStyle='black';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle=ctx.fillStyle='white';ctx.lineWidth=.85;ctx.lineJoin='round';
  for(let i=0;i<(g.index?.count||p.count);i+=3){
    ctx.beginPath();
    for(let k=0;k<3;k++){
      q.fromBufferAttribute(p,g.index?g.index.getX(i+k):i+k).applyMatrix4(mesh.matrixWorld);
      const x=w*(q.x/70+.5),y=h*(q.z/113+.5);
      if(k)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    }
    ctx.closePath();ctx.fill();ctx.stroke();
  }
  const d=ctx.getImageData(0,0,w,h).data,r=new Uint8Array(w*h);
  for(let i=0;i<r.length;i++)r[i]=d[4*i];
  can.width=can.height=1;
  const out=new T.DataTexture(r,w,h,T.RedFormat);
  out.minFilter=out.magFilter=T.LinearFilter;out.needsUpdate=true;
  return out;
}

// Analytic pixel coverage of the original 12 cm chalk and 56 mm lane lines.
// Integrating both edges independently avoids broken sub-pixel lines, even in
// a distant 720p pan. The camera footprint also works for 4K and stills.
const lineCoverage=`
 float paintFootprint(float v){return max(.0001,length(vec2(dFdx(v),dFdy(v))));}
 float paintStrip(float dist,float w,float px){
   float r=px*.827;
   float t=(w+min(w*1.6,max(0.,px-2.*w)*.061))/r;
   float d=dist/r;
   return smoothstep(-1.,1.,t-d)-smoothstep(-1.,1.,-t-d);
 }
 float paintEnd(float v,float px){
   return 1.-smoothstep(-.55*px,.55*px,v);
 }
 float pitchPaint(vec2 p,float w){
   vec2 f=abs(p),px=vec2(paintFootprint(p.x),paintFootprint(p.y));
   float r=length(f),a=length(f-vec2(0.,41.5)),b=length(f-vec2(33.94,52.44));
   float c=paintStrip(r-9.09,w,paintFootprint(r));
   c=max(c,paintEnd(min(r,a)-.138,max(px.x,px.y)));
   c=max(c,paintStrip(a-9.09,w,paintFootprint(a))*paintEnd(f.y-36.,px.y));
   c=max(c,paintStrip(b-.94,w,paintFootprint(b))*paintEnd(f.x-33.94,px.x)*paintEnd(f.y-52.44,px.y));
   c=max(c,paintStrip(f.x-23.85,w,px.x)*paintEnd(abs(f.y-52.785)-.145,px.y));
   c=max(c,paintStrip(f.y-42.35,w,px.y)*paintEnd(abs(f.x-34.285)-.145,px.x));
   c=max(c,paintStrip(p.y,w,px.y)*paintEnd(f.x-33.94,px.x));
   c=max(c,paintStrip(f.x-33.94,w,px.x)*paintEnd(f.y-52.5,px.y));
   c=max(c,paintStrip(f.y-52.44,w,px.y)*paintEnd(f.x-34.,px.x));
   for(int n=0;n<2;++n){
     float x=20.1-float(n)*11.,z=36.06+float(n)*11.;
     c=max(c,paintStrip(f.x-x,w,px.x)*paintEnd(z-f.y,px.y)*paintEnd(f.y-52.44,px.y));
     c=max(c,paintStrip(f.y-z,w,px.y)*paintEnd(f.x-x-.06,px.x));
   }
   return c;
 }
`;

function patchSurface(mat,kind,grain) {
  const previous=mat.onBeforeCompile,prior=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>prior+'-pitch-'+kind;
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.pitchGrain={value:grain};
    shader.vertexShader='varying vec3 pitchLocation;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n pitchLocation=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 pitchLocation;\nuniform sampler2D pitchGrain;\n'+shader.fragmentShader;
    shader.fragmentShader=lineCoverage+shader.fragmentShader;
    const gravel=kind==='track'||kind==='enamel';
    const common=`
      vec2 pL=pitchLocation.xz;
      vec4 chip=texture2D(pitchGrain,pL*${gravel?'.834':'.463'});
      vec4 tuft=texture2D(pitchGrain,mat2(.29,-.19,.19,.29)*pL);
      float micro=${gravel?'chip.b':'chip.r'}-.5;
      float under=tuft.${gravel?'b':'r'}-.5;
    `;
    const treatments={
      turf:`
        float goalWear=exp(-dot(vec2(pL.x*.31,(abs(pL.y)-51.95)*.72),vec2(pL.x*.31,(abs(pL.y)-51.95)*.72)));
        float spotWear=exp(-dot(vec2(pL.x,abs(pL.y)-41.5),vec2(pL.x,abs(pL.y)-41.5))*2.2);
        float boot=min(1.,.51*goalWear+.24*spotWear);
        vec3 earth=vec3(.217,.151,.062);
        diffuseColor.rgb=mix(diffuseColor.rgb,earth,boot*clamp(.65+under+micro,0.,1.));
        diffuseColor.rgb*=max(vec3(.33),vec3(.947,.992,.962)+micro*1.41+under*.84+(chip.g-.5)*.81);
        float coverage=pitchPaint(pL,.06+micro*.009+under*.007);
        float lime=clamp(.881+micro*.69+under*.44+(chip.a-.48)*.96,.21,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.967,.96,.874),coverage*lime);
      `,
      track:`
        float arc=length(vec2(pL.x,max(abs(pL.y)-42.195,0.0)));
        float lanes=smoothstep(36.48,36.64,arc)*(1.-smoothstep(46.14,46.32,arc));
        float stripe=sin((arc-36.5)*2.575076);
        float worn=lanes*stripe*stripe;
        float age=.5+.3*sin(pL.x*.8+pL.y*.97)+.2*cos(pL.x*.54-pL.y*.32);
        diffuseColor.rgb*=mix(vec3(.865,.896,.898),vec3(1.11,1.099,1.046),.75*worn+.31*age);
        diffuseColor.rgb*=max(vec3(.44),vec3(1.)+micro*vec3(.96,1.09,1.11)+under*.53+(chip.g-.5)*.42);
        float spacing=clamp(floor((arc-36.5)/1.22+.5),1.,8.);
        float cover=paintStrip(arc-36.5-1.22*spacing,.028+micro*.006,paintFootprint(arc));
        float pigment=clamp(.963+micro*.39+under*.31+(chip.a-.495)*.51,.5,1.05);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.823,.741,.621),pigment*cover);
      `,
      enamel:`
        if(pitchLocation.y<-.018)discard;
        diffuseColor.rgb*=clamp(.957+micro*.41+under*.32+(chip.a-.495)*.55,.55,1.12);
      `
    };
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n'+common+treatments[kind]);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+micro*.24+under*.19,.53,1.);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(normal+mat3(viewMatrix)*vec3(micro,0.,under+chip.g-.5)*'+(gravel?'.28':'.42')+');');
  };
  mat.needsUpdate=true;
}

function tuftLayer(scene,deck,layout,mask,mobile,level,clock) {
  const [radius,density,blades]=level===0?[1.57,1960,3]:level===1?[3.86,518,2]:[8.54,107,1];
  const r=radius*(mobile?.68:1),w=r*2,n=Math.floor(w*Math.sqrt(density*(mobile?.65:1)));
  const g=new T.InstancedBufferGeometry(),rnd=generator(197322+level);
  const coords=[],normals=[],uv=[],triangles=[];
  // Three to one bent, tapering leaves per tuft, each with a lit upper facet.
  for(let j=0;j<blades;j++){
    const a=2.39996*j,first=coords.length/3,lean=[.23,.56,.451][j];
    const scale=[1,.923,.852][j];
    for(const [k,h] of [[-1,0],[1,0],[-.65,.58],[.65,.58],[0,1]]){
      const tip=h*h*lean+.10*h,width=k*(.059+.024*level),offset=.085*j;
      const x=(tip+offset)*Math.cos(a)-width*Math.sin(a),z=(tip+offset)*Math.sin(a)+width*Math.cos(a);
      coords.push(x,h*scale,z);normals.push(0,1,0);uv.push(0,0);
    }
    for(const ix of [0,1,2,2,1,3,2,3,4])triangles.push(first+ix);
  }
  for(const [key,data,len] of [['position',coords,3],['normal',normals,3],['uv',uv,2]]){
    g.setAttribute(key,new T.Float32BufferAttribute(data,len));
  }
  g.setIndex(triangles);
  const roots=new Float32Array(4*n*n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=4*(j*n+i);
    roots[k]=(i+rnd())*w/n;roots[k+1]=(j+rnd())*w/n;
    roots[k+2]=rnd()*6.283185;roots[k+3]=rnd();
  }
  g.setAttribute('root',new T.InstancedBufferAttribute(roots,4));g.instanceCount=n*n;
  const m=new T.MeshStandardMaterial({map:deck.material.map,roughness:.962,side:T.DoubleSide});
  m.name='Naturrasen · Halme '+(level+1);
  m.customProgramCacheKey=()=> 'field-tufts-2026';
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{
      patchRadius:{value:r},pitchUV:{value:layout.transform},pitchSize:{value:layout.bounds},
      limeMask:{value:mask},fieldClock:clock,
    });
    shader.vertexShader=`
      attribute vec4 root;
      uniform float patchRadius,fieldClock;
      uniform vec4 pitchUV;
      uniform vec2 pitchSize;
      uniform sampler2D limeMask;
      varying vec4 plant;
      varying vec2 turfCoord;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      vec2 base=root.xy+2.*patchRadius*floor((cameraPosition.xz-root.xy)/(2.*patchRadius)+.5);
      vec2 d=abs(base);
      float rangeToEye=distance(vec3(base.x,0.,base.y),cameraPosition);
      float growth=1.-smoothstep(patchRadius*.54,patchRadius,rangeToEye);
      vec2 corner=vec2(d.x,max(d.y-42.195,0.));
      if(any(greaterThan(d,pitchSize))||dot(corner,corner)>1324.23)growth=0.;
      float phase=root.z;
      float cs=cos(phase),sn=sin(phase);
      vec2 along=mat2(cs,sn,-sn,cs)*position.xz;
      float h=position.y;
      float gust=.053*sin(1.12*fieldClock+dot(base,vec2(4.12,2.14))+phase*.18);
      along+=vec2(.107+gust,.049)*h*h;
      float lengthM=.019+.011*root.w+.0037*sn;
      vec3 transformed=vec3(base.x,0.,base.y)+vec3(along.x,h,along.y)*lengthM*growth;
      turfCoord=base*pitchUV.xy+pitchUV.zw;
      float mask=texture2D(limeMask,base/vec2(70.,113.)+.5).r;
      float tint=.50+.54*h+.10*root.w+.18*cs;
      plant=vec4(vec3(tint)*vec3(.90+root.w*.21,1.,.87+.081*sn),smoothstep(.2,.8,mask));
    `);
    shader.fragmentShader='varying vec4 plant;varying vec2 turfCoord;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
       vec3 grassCol=diffuseColor.rgb*textureLod(map,turfCoord,0.).rgb;
       diffuseColor.rgb=mix(grassCol,vec3(.81,.8,.717),plant.a)*plant.rgb;
      `)
      .replace('#include <normal_fragment_begin>',`
       #include <normal_fragment_begin>
       normal=normalize(mat3(viewMatrix)*vec3(plant.g*.13-.13,1.,(plant.b-.8)*.21));
      `);
  };
  const ob=new T.Mesh(g,m);ob.name=m.name;ob.frustumCulled=false;ob.receiveShadow=true;
  scene.add(ob);
  return {ob,r};
}

function netHardware(scene) {
  const hardware=new T.Group();hardware.name='Tore · Bodenrahmen, Befestigung und Leinen';
  const fittings=[],sleeves=[],hooks=[];
  const Y=new T.Vector3(0,1,0),P=(x,y,z)=>new T.Vector3(x,y,z),q=new T.Quaternion(),m=new T.Matrix4();
  function rod(arr,r,a,b){
    const t=b.clone().sub(a);
    q.setFromUnitVectors(Y,t.clone().normalize());
    arr.push(m.compose(a.clone().lerp(b,.5),q,P(r,t.length(),r)).clone());
  }
  for(const s of [-1,1]){
    for(const k of [-1,1]){
      const x=k*3.72,z=s*52.44;
      for(const [y,h,r] of [[.016,.031,.083],[.064,.026,.067],[2.43,.012,.062]]){
        rod(fittings,r,P(x,y,z),P(x,y+h,z));
      }
      for(let j=1;j<=17;j++){
        const h=.04+j*(2.45/18);
        rod(hooks,.011,P(x,h,z+s*.038),P(x,h,z+s*.109));
      }
      for(const yy of [.026,2.38]){
        rod(sleeves,.031,P(4.06*k,yy,55.14*s),P(4.06*k,yy+.084,55.14*s));
      }
      for(let j=0;j<=4;j++){
        const w=s*(52.86+j*.396);
        rod(fittings,.033,P(k*(3.72+.012*j),.04,w),P(k*(3.72+.012*j),.04,w+.025*s));
      }
    }
    for(let i=0;i<57;i++){
      const x=7.44*(i/56-.5);
      rod(hooks,.0098,P(x,2.48,52.485*s),P(x,2.48,52.536*s));
      if(i%4===0){
        const p=7.58*(i/56-.5);
        rod(fittings,.032,P(p-.018,.04,54.62*s),P(p+.018,.04,54.62*s));
      }
    }
    for(let i=-3;i<=3;i++){
      rod(sleeves,.009,P(i,.04,54.62*s),P(i,.053,54.736*s));
      rod(sleeves,.011,P(i,.003,54.753*s),P(i,.06,54.753*s));
    }
  }
  for(const [list,col,metal] of [[hooks,0xf4efe4,.03],[fittings,0xdedfdc,.37],[sleeves,0x899096,.48]]){
    const ins=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,10),new T.MeshStandardMaterial({color:col,metalness:metal,roughness:.48}),list.length);
    list.forEach((value,i)=>ins.setMatrixAt(i,value));
    ins.receiveShadow=true;hardware.add(ins);
  }
  scene.add(hardware);
  return hardware;
}

export function fieldDetail({scene,renderer,model,mobile}) {
  model.updateMatrixWorld(true);
  let deck,chalk,line,track;
  const flags=[];
  model.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    const label=o.material.name||'';
    if(/^Rasen.*Mähstreifen/.test(label))deck=o;
    if(/^Kreideweiß.*Fußball/.test(label))chalk=o;
    if(/^Tartan.*Granulat/.test(label))track=o;
    if(/^Linien.*Kunststoffbahn/.test(label))line=o;
    if(/^Eckfahnen/.test(label))flags.push(o);
    if(/^Torgehäuse/.test(label))o.material.roughness=.377;
    if(/^Tornetz/.test(label))o.material.roughness=.81;
  });
  if(!deck?.material.map||!chalk)return {update(){}};
  const clock={value:0},filtered=Math.min(mobile?4:8,renderer.capabilities.getMaxAnisotropy());
  const grain=grainMap(mobile?512:1024,filtered),coordinates=layout(deck);
  const mask=lineMask(chalk,mobile);
  // Thin lines and centre spots are painted onto the actual grass surface,
  // retaining the original GLB mesh as the paint mask on the upright blades.
  chalk.visible=false;
  if(line&&track)line.castShadow=false;
  for(const [ob,tag] of [[deck,'turf'],[track,'track'],[track&&line,'enamel']]){
    if(!ob)continue;
    if(ob.material.map)ob.material.map.anisotropy=filtered;
    if(tag==='track')ob.material.roughness=.843;
    patchSurface(ob.material,tag,grain);
  }
  const grass=[0,1,2].map(level=>tuftLayer(scene,deck,coordinates,mask,mobile,level,clock));
  const fittings=netHardware(scene);
  for(const flag of flags){
    const mat=flag.material;
    mat.customProgramCacheKey=()=> 'corner-fluttering';
    mat.onBeforeCompile=shader=>{
      shader.uniforms.fieldClock=clock;
      shader.vertexShader='uniform float fieldClock;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        vec3 rootPos=(modelMatrix*vec4(position,1.)).xyz;
        float freeEnd=clamp((rootPos.x-sign(rootPos.x)*33.94)/.44,0.,1.)*smoothstep(1.09,1.135,rootPos.y);
        float phase=fieldClock*2.08+rootPos.z*.334+rootPos.x*.824;
        transformed.z+=freeEnd*(.074*sin(phase-freeEnd*3.3)+.025*sin(phase*1.52-9.*freeEnd+rootPos.y*4.));
        transformed.y+=freeEnd*.019*sin(phase-3.7*freeEnd);
      `);
    };
    mat.needsUpdate=true;
  }
  return {update(camera,seconds,night){
    const p=camera.position;
    clock.value=Number.isFinite(seconds)?seconds:0;
    const nearest=Math.hypot(Math.max(0,Math.abs(p.x)-coordinates.bounds.x),p.y,Math.max(0,Math.abs(p.z)-coordinates.bounds.y));
    for(const {ob,r} of grass){
      ob.visible=!camera.isOrthographicCamera&&nearest<r;
      ob.material.color.copy(deck.material.color);
    }
    fittings.visible=!camera.isOrthographicCamera&&Math.hypot(p.x,p.y,Math.abs(p.z)-53)<52;
  }};
}
