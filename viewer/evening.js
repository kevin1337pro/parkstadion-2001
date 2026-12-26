import * as T from 'three';
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

// Two cloud decks, projected onto shallow spherical shells. The shader works in
// display colors so dusk can share the daytime sky's postprocessing pipeline.
function eveningSky(day){
  const material=day.clone();
  const head=day.fragmentShader.split('void main()')[0];
  const size=256,pixels=new Uint8Array(size*size*4);
  let seed=41421;
  for(let i=0;i<pixels.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    pixels[i]=seed>>>24;
  }
  const noise=new T.DataTexture(pixels,size,size);
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.generateMipmaps=true;
  noise.needsUpdate=true;
  material.uniforms.cloudNoise={value:noise};
  material.fragmentShader=head+`
    uniform sampler2D cloudNoise;
    vec4 billows(vec2 p){
      vec4 f=vec4(0.);
      float a=.493;
      for(int i=0;i<7;++i){
        f+=texture2D(cloudNoise,(p+.5)/256.)*a;
        p=mat2(1.59,1.31,-1.31,1.59)*p+vec2(12.88,27.23);
        a*=.513;
      }
      return f;
    }
    void main(){
      vec3 d=normalize(ray);
      vec3 low=mix(vec3(.041,.079,.139),vec3(.143,.211,.309),smoothstep(-1.,-.12,d.y));
      if(d.y<-.12){gl_FragColor=vec4(low,1.);return;}
      float h=max(d.y,0.);
      vec2 az=d.xz/max(length(d.xz),.001);
      vec2 west=vec2(-.864,-.504);
      float v=.5+.5*dot(az,west);
      float sunset=pow(v,5.);
      float gold=pow(v,22.);
      float city=(pow(.5+.5*dot(az,vec2(.242,.970)),21.)+.51*pow(.5+.5*dot(az,vec2(.874,-.486)),27.));
      vec3 horizon=mix(vec3(.478,.585,.774),vec3(.985,.525,.434),sunset);
      horizon+=gold*vec3(.036,.246,.109)+city*vec3(.255,.117,.037);
      vec3 twilight=mix(vec3(.119,.292,.562),vec3(.388,.371,.617),sunset);
      vec3 zenith=vec3(.023,.055,.168);
      vec3 blue=mix(twilight,zenith,1.-exp(-h*2.35));
      vec3 col=mix(blue,horizon,exp(-h*(7.8-2.65*sunset)));
      col+=vec3(.128,.051,.056)*sunset*exp(-49.*(h-.157)*(h-.157));
      // A fine veil catches the last red light above the lower stratocumulus.
      vec2 high=d.xz/(h+sqrt(h*h+.014))*2.35;
      vec2 wind=mat2(.81,-.585,.585,.81)*high;
      vec4 f=billows(wind*vec2(.72,2.28)+vec2(6.21,21.41));
      vec4 cirrus=billows(wind*vec2(1.63,6.6)+vec2(f.y*2.7,f.z*2.4));
      float silk=smoothstep(.42,.75,mix(f.x,cirrus.x,.48))*smoothstep(.0,.108,h);
      col+=silk*(vec3(.078,.097,.113)+vec3(.303,.121,.053)*sunset*exp(-1.88*h));
      // Moisture and edge breakup are independent. The shifted density sample
      // estimates how much western light reaches the underside of each bank.
      vec2 p=d.xz/(h+sqrt(h*h+.0064))*2.58;
      p=mat2(.79,.49,-.41,1.03)*p+vec2(9.31,-8.51);
      vec4 weather=billows(p*.59);
      vec2 warped=p*1.72+1.6*vec2(weather.x,weather.w);
      vec4 base=billows(warped);
      vec4 details=billows(warped*3.4+base.zw*2.9);
      float mix1=base.x*.63+weather.y*.37;
      float density=mix1+.203*(details.y-.52)+.129*(details.w-.47);
      float a=smoothstep(.443,.602,density);
      float depth=smoothstep(.452,.724,density);
      vec4 upstream=billows(warped+vec2(-.142,-.146));
      float edge=clamp(.65+(base.x-upstream.x)*3.1+(details.y-details.w)*.58,0.,1.);
      float flame=(.17+.83*sunset)*exp(-h*2.6);
      float rim=edge*(1.-smoothstep(.452,.588,density));
      vec3 dark=mix(vec3(.045,.093,.204),vec3(.207,.177,.289),flame);
      vec3 shade=mix(vec3(.157,.243,.393),vec3(.578,.376,.429),flame);
      vec3 clouds=mix(shade,dark,clamp(depth*.84+.35*upstream.x,0.,1.));
      clouds+=rim*(vec3(.072,.086,.117)+flame*vec3(.69,.209,.081));
      clouds+=flame*edge*edge*vec3(.215,.082,.044)*(1.-.86*depth);
      clouds=mix(clouds,horizon,.73*exp(-h*13.));
      col=mix(col,clouds,a*.94*smoothstep(.012,.103,h));
      // Soft city glow at the horizon, not a row of invented buildings.
      float ridge=.011+.028*noise2(13.2*az)+.011*noise2(62.*az);
      vec3 haze=mix(vec3(.216,.255,.363),horizon,.72);
      col=mix(haze,col,smoothstep(-.031,ridge+.034,d.y));
      col+=vec3(.185,.090,.037)*city*exp(-15.*h);
      col=mix(low,col,smoothstep(-.105,.013,d.y));
      // Distant irregular treelines, mist and soft pinpricks of city light.
      if(d.y<.058){
        float band=noise2(az*8.);
        float farHill=-.016+.015*band+.008*noise2(az*36.)+.003*noise2(az*211.);
        float nearHill=-.041+.011*noise2(az*17.)+.008*noise2(az*66.)+.007*noise2(az*247.);
        float farOpacity=1.-smoothstep(farHill-.009,farHill+.009,d.y);
        float nearOpacity=1.-smoothstep(nearHill-.004,nearHill+.004,d.y);
        vec3 hills=mix(vec3(.166,.195,.303),vec3(.343,.212,.242),sunset);
        col=mix(col,hills,farOpacity*.34);
        col=mix(col,low*.855,nearOpacity*.41);
        float u=atan(az.y,az.x)*182.;
        float glints=smoothstep(.805,.982,rand2(vec2(floor(u),7.)));
        float strip=nearHill*.65+farHill*.35+.011*(rand2(vec2(floor(u),2.))-.5);
        float dist=length(vec2(fract(u)-.5,198.*(d.y-strip)));
        col+=vec3(.201,.112,.049)*glints*exp(-dist*dist*11.);
        col=mix(low,col,smoothstep(-.115,-.047,d.y));
      }
      col+=(rand2(gl_FragCoord.xy)-.5)/255.;
      gl_FragColor=vec4(col,1.);
    }
  `;
  return material;
}

// The original GLB contains one contiguous run of vertices per reflector.
// Read the axes from the actual housings and optical centres, including the
// changes of inclination between rows. This also handles mirrored masts.
function centers(mesh,n){
  const attr=mesh?.geometry?.attributes?.position;
  if(!attr||!n||attr.count%n!==0)return [];
  const step=attr.count/n,points=[],p=vec();
  for(let i=0;i<n;++i){
    const c=vec();
    for(let j=0;j<step;++j)c.add(p.fromBufferAttribute(attr,i*step+j));
    points.push(c.multiplyScalar(1/step).applyMatrix4(mesh.matrixWorld));
  }
  return points;
}

// Camera-facing soft highlights in one draw call. Depth testing hides the
// lamps behind the stand, the housing and any other opaque foreground.
function glowBatch(quads,hdr){
  const geometry=new T.BufferGeometry(),indices=[];
  const pos=[],corners=[],axes=[],factors=[],tint=[];
  for(const [center,axis,width,height,power,kind,color] of quads){
    const first=pos.length/3;
    for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      pos.push(center.x,center.y,center.z);
      axes.push(axis.x,axis.y,axis.z);
      corners.push(s,t,width,height);
      factors.push(power,kind);
      tint.push(...color);
    }
    indices.push(first,first+1,first+2,first,first+2,first+3);
  }
  for(const [key,data,len] of [['position',pos,3],['axis',axes,3],['quad',corners,4],['params',factors,2],['hue',tint,3]]){
    geometry.setAttribute(key,new T.Float32BufferAttribute(data,len));
  }
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false,
    uniforms:{exposure:{value:hdr?.385:1}},
    vertexShader:`
      attribute vec3 axis;
      attribute vec3 hue;
      attribute vec4 quad;
      attribute vec2 params;
      varying vec2 uv0;
      varying vec3 power;
      varying float kind;
      void main(){
        vec4 mv=viewMatrix*vec4(position,1.);
        vec3 toEye=normalize(cameraPosition-position);
        if(projectionMatrix[3][3]>0.5)toEye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        float c=dot(toEye,axis);
        kind=params.y;
        float gain=kind<1.5?smoothstep(.035,.87,c)*(.34+.66*max(c,0.)):1.;
        if(kind>.5&&kind<1.5)gain=.19+.81*gain;
        gain*=smoothstep(.14,1.4,-mv.z);
        mv.xy+=quad.xy*quad.zw;
        mv.z+=min(-mv.z*.12,kind<.5?.15:kind<1.5?1.95:.48);
        power=hue*params.x*gain;
        uv0=quad.xy;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 uv0;
      varying vec3 power;
      varying float kind;
      uniform float exposure;
      float spikes(vec2 v){
        vec2 q=mat2(.976,-.218,.218,.976)*v;
        float dist=min(abs(q.x),abs(q.y));
        float width=.0038+fwidth(dist)*.63;
        float major=exp(-dist/width);
        float secondary=exp(-.708*abs(abs(q.x)-abs(q.y))/width);
        return (major+.54*secondary)*exp(-2.95*length(q));
      }
      void main(){
        float r=dot(uv0,uv0);
        float glow=kind<.5?.59*exp(-82.*r)+.304*exp(-18.*r)+.106*exp(-4.2*r):
                   kind<1.5?.70*exp(-7.3*r)+.30*exp(-3.1*r):
                   .62*exp(-43.*r)+.38*exp(-6.*r);
        float star=spikes(uv0);
        if(kind<.5)glow+=.055*star;
        else if(kind<1.5)glow+=.515*star;
        else glow+=.078*star;
        gl_FragColor=vec4(exposure*power*glow*(1.-smoothstep(.56,1.,r)),1.);
      }`
  });
  const result=new T.Mesh(geometry,material);
  result.frustumCulled=false;result.renderOrder=1110;
  return result;
}

// Slice a truncated, elliptical light volume perpendicular to the viewing ray.
// Each slice is a true depth-tested cross-section. Railings, roof and fans can
// obscure any portion of the shaft, even with no offscreen depth attachment.
function lightColumn(origin,target,mobile,hdr){
  const axis=target.clone().sub(origin).normalize();
  const east=vec().crossVectors(vec(0,1,0),axis).normalize();
  const up=vec().crossVectors(axis,east);
  const corners=[],edges=[];
  const maxZ=138, n=mobile?18:32;
  for(const z of [0,maxZ]){
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]])corners.push(vec(x*(4.4+.36*z),y*(7.9+.257*z),z));
  }
  for(let i=0;i<4;i++)edges.push([i,(i+1)%4],[i+4,4+(i+1)%4],[i,i+4]);
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(3*n*6),3).setUsage(T.DynamicDrawUsage);
  const weight=new T.BufferAttribute(new Float32Array(n*6),1).setUsage(T.DynamicDrawUsage);
  const idx=new T.BufferAttribute(new Uint16Array(n*12),1).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);geo.setAttribute('stepSize',weight);geo.setIndex(idx);
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,toneMapped:false,
    side:T.DoubleSide,forceSinglePass:true,
    uniforms:{intensity:{value:hdr?.0069:.02},phase:{value:0},viewGain:{value:1}},
    vertexShader:`
      attribute float stepSize;
      uniform float phase;
      flat out vec2 phaseWave;
      varying vec3 local;
      varying float stepWidth;
      varying float height;
      void main(){
        local=position;stepWidth=stepSize;
        phaseWave=vec2(sin(phase),cos(phase));
        vec4 world=modelMatrix*vec4(position,1.);
        height=world.y;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec3 local;
      varying float height,stepWidth;
      flat in vec2 phaseWave;
      uniform float intensity,viewGain;
      void main(){
        float z=local.z;
        vec2 uv=local.xy/(vec2(4.4,7.9)+vec2(.36,.257)*z);
        float r2=dot(uv,uv);
        // Outside the smoothstep support the original additive result is
        // black. Keep its alpha and the ordinary early depth test intact.
        if(r2>=1.||height<=1.||z<=0.||z>=137.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
        float beam=exp(-2.05*r2)*(1.-smoothstep(.51,1.,r2));
        // Slight variations from overlapping banks of reflectors.
        float streaks=.955+.031*cos(uv.x*27.+uv.y*1.7)+.014*cos(uv.y*44.+uv.x*2.7);
        float density=1.+.045*sin(.081*z+local.y*.59+.55*phaseWave.x)+.021*sin(local.x*.74+.043*z+phaseWave.y);
        float scatter=beam*streaks*density*stepWidth*intensity*viewGain;
        scatter*=smoothstep(.0,3.8,z)*(1.-smoothstep(80.,137.,z))*smoothstep(1.,16.,height);
        scatter/=pow(1.+.041*z,1.52);
        gl_FragColor=vec4(vec3(.823,.905,1.)*scatter,1.);
      }`
  });
  const mesh=new T.Mesh(geo,material);
  mesh.name='Flutlicht · Streulicht';
  mesh.matrixAutoUpdate=false;
  mesh.matrix.makeBasis(east,up,axis).setPosition(origin);
  mesh.frustumCulled=false;
  mesh.renderOrder=1040;
  const previous=vec(4,4,4),look=vec(),normal=vec(),a=vec(),b=vec(),mid=vec(),delta=vec();
  const projected=new Float32Array(8),cut=[],poly=Array.from({length:12},()=>vec());
  function update(camera,seconds){
    material.uniforms.phase.value=(seconds||0)*Math.PI*.25;
    const distance=camera.position.distanceTo(origin);
    mesh.visible=distance<2200;
    if(!mesh.visible)return;
    if(camera.isOrthographicCamera)camera.getWorldDirection(look);
    else look.copy(origin).addScaledVector(axis,47).sub(camera.position).normalize();
    normal.set(look.dot(east),look.dot(up),look.dot(axis));
    material.uniforms.viewGain.value=(1.-.42*Math.pow(Math.abs(normal.z),4))*(1.-T.MathUtils.smoothstep(distance,500,2200));
    if(normal.distanceToSquared(previous)<.000003)return;
    previous.copy(normal);
    if(Math.abs(normal.z)>.94)a.set(0,1,0);
    else a.set(0,0,1);
    a.cross(normal).normalize();b.crossVectors(normal,a);
    for(let i=0;i<8;i++)projected[i]=normal.dot(corners[i]);
    const lo=Math.min(...projected),hi=Math.max(...projected);
    let num=0,written=0;
    for(let j=0;j<n;j++){
      const bend=.66*normal.z;
      const f=j/n,g=(j+1)/n;
      const min=lo+(hi-lo)*f*(1.-bend*(1.-f));
      const max=lo+(hi-lo)*g*(1.-bend*(1.-g));
      const d=(min+max)*.5;
      cut.length=0;mid.set(0,0,0);
      for(const [u,v] of edges){
        if((projected[u]<=d)===(projected[v]<=d))continue;
        const t=(d-projected[u])/(projected[v]-projected[u]);
        const p=poly[cut.length].lerpVectors(corners[u],corners[v],t);
        cut.push(p);mid.add(p);
      }
      if(cut.length<3||cut.length>6)continue;
      mid.divideScalar(cut.length);
      for(const p of cut){delta.copy(p).sub(mid);p.azimuth=Math.atan2(delta.dot(b),delta.dot(a))}
      cut.sort((l,r)=>l.azimuth-r.azimuth);
      const base=num;
      for(const p of cut){
        pos.setXYZ(num,p.x,p.y,p.z);weight.setX(num,max-min);num++;
      }
      for(let k=2;k<cut.length;k++){
        idx.array[written++]=base;idx.array[written++]=base+k-1;idx.array[written++]=base+k;
      }
    }
    geo.setDrawRange(0,written);
    pos.needsUpdate=weight.needsUpdate=idx.needsUpdate=true;
  }
  return {mesh,update};
}

// Bake the measured lamp positions into two channels of one compact map. The
// lighting stays on the terrain, stairs and facade, with no floating discs and
// no extra point-light pass for every roadside lamp.
function forecourt(model,paths,edits,mobile){
  const res=mobile?.5:1,w=1024*res,h=1280*res;
  const pixels=new Uint8Array(2*w*h);
  const stamp=(p,r,power)=>{
    const x=(p.x+628)*res,z=(p.z+449)*res;
    r*=res;
    for(let b=Math.max(0,Math.floor(z-r));b<=Math.min(h-1,z+r);b++){
      for(let a=Math.max(0,Math.floor(x-r));a<=Math.min(w-1,x+r);a++){
        const d=((a-x)**2+(b-z)**2)/(r*r);
        if(d>1)continue;
        const i=2*(b*w+a);
        const intensity=power*255*(1.-d)*(1.-d)/(1.+d*4.6);
        if(intensity>pixels[i])pixels[i+1]=Math.round(8*p.y);
        pixels[i]=Math.min(255,pixels[i]+intensity);
      }
    }
  };
  for(const [p] of paths)stamp(p,p.y>12?17:20,.91);
  const entrance=[];
  for(let i=-3;i<=3;i++){
    const p=vec(-118.5,5.65,4.6*i);
    entrance.push([p,vec(),3.2,3.2,.58,2,[1.,.72,.44]]);
    stamp(p,10,.64);
  }
  for(const z of [-75,-65,-46,-26,26,46,65,75]){
    stamp(vec(-111+.0021*z*z,7.2,z),13,.51);
  }
  for(const [x,y,z,r,power] of [[-152.9,2.27,7.15,5.6,.57],[-153.3,1.77,-5.27,5,.31],[-154.08,1.86,5.2,3.9,.45],[-121.,4.22,0,8.5,.87]])stamp(vec(x,y,z),r,power);
  const map=new T.DataTexture(pixels,w,h,T.RGFormat);
  map.needsUpdate=true;map.generateMipmaps=true;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  const variants=new Map();
  model.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||!o.material?.isMeshStandardMaterial)return;
    const base=o.material;
    const group=(o.parent?.userData.name||o.parent?.name||'')+' '+(o.userData.name||o.name);
    const west=/Westfassade|Pressekabinen/.test(group);
    const outside=west||/Stadionwall|Umfeld|Berger[ _]Feld/.test(group);
    if(!outside||/Laubwerk|Mischbestand|Wald/.test(group+base.name))return;
    if(/^#(e1dcc5|d0d0c8|e9dfc1)/i.test(base.name))return;
    const strip=/Transluzenter Obergaden/.test(base.name);
    const panes=/^#(4e656a|35424a|405864|394d59|3b5560|344d5b|364959|2d434c|364c57|344c5a)|Dunkles Glas|Regieglas|Rauchglas|West.*Spiegelung/i.test(base.name);
    const type=strip?'clerestory':panes?'glass':'solid';
    const key=base.uuid+type;
    if(!variants.has(key)){
      const colored=base.clone();
      if(/West.*(Licht im Foyer|Leuchten im Vordach)|Einfahrt.*Leuchtstoffrohr/.test(base.name)){
        colored.emissive.set(0xffe6b4);colored.emissiveIntensity=3.63;
      }
      if(/Einfahrt.*Warnkappe/.test(base.name)){colored.emissive.set(0xff790e);colored.emissiveIntensity=1.64}
      if(strip){
        colored.emissive.set(0xffcb98);colored.emissiveIntensity=.58;
      }
      colored.customProgramCacheKey=()=>base.customProgramCacheKey()+'-forecourt-'+type;
      colored.onBeforeCompile=(shader,renderer)=>{
        base.onBeforeCompile(shader,renderer);
        shader.uniforms.streetmap={value:map};
        shader.vertexShader='varying vec3 streetCoord;\n'+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          streetCoord=(modelMatrix*vec4(transformed,1.)).xyz;
        `);
        shader.fragmentShader='varying vec3 streetCoord;\nuniform sampler2D streetmap;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          vec2 lightData=texture2D(streetmap,(streetCoord.xz+vec2(628.,449.))/vec2(1024.,1280.)).rg;
          float belowLight=1.-smoothstep(-2.,3.,streetCoord.y-lightData.y*31.875);
          totalEmissiveRadiance+=vec3(1.,.51,.196)*lightData.x*belowLight*(vec3(.039)+.86*diffuseColor.rgb);
        `+(type==='solid'?'':`
          vec2 room=floor(vec2(streetCoord.z*.211+streetCoord.x*.134,(streetCoord.y+.18)*.58));
          float r=fract(52.982*.01*fract(dot(room,vec2(.06711056,.00583715)))*100.);
          float ledge=fract((streetCoord.y+.18)*.58);
          vec3 warm=mix(vec3(1.,.47,.171),vec3(.9,.755,.554),r);
        `)+(type==='glass'?`
          float litRoom=smoothstep(.43,.58,r);
          vec3 reflected=vec3(.029,.053,.104)*(.91+.25*cos(streetCoord.z*.47+streetCoord.x*.82));
          totalEmissiveRadiance+=mix(reflected,warm*(.196+.18*ledge)*(.54+.76*r),litRoom);
        `:type==='clerestory'?`
          totalEmissiveRadiance*=.68+.21*r+.23*smoothstep(23.9,27.,streetCoord.y);
        `:''));
      };
      variants.set(key,colored);
    }
    const lit=variants.get(key);
    edits.push(enabled=>{o.material=enabled?lit:base});
  });
  return entrance;
}

export function stadiumLights({scene,renderer,model,sun,sky,fill,dome,mobile}){
  let on=false,saved;
  const hdr=!!(renderer._parkHDR||renderer.userData?.hdr),columns=[];
  const day=dome.material,twilight=eveningSky(day);
  const system=new T.Group(),halos=[],edits=[],masts=[],paths=[];
  system.visible=false;system.name='Flutlicht · Abendbetrieb';
  scene.add(system);
  model.updateMatrixWorld(true);
  const original=new Set();
  function tune(m,color,value){
    if(!m?.emissive||original.has(m))return;
    original.add(m);
    const before=m.emissive.clone(),old=m.emissiveIntensity;
    edits.push(enabled=>{
      m.emissive.copy(enabled&&color?new T.Color(color):before);
      m.emissiveIntensity=enabled?value:old;
    });
  }
  const graded=new Set();
  function filter(m,r,g,b){
    if(graded.has(m)||!m.color)return;
    graded.add(m);
    const base=m.color.clone();
    const lit=base.clone().multiply(new T.Color(r,g,b));
    edits.push(enabled=>m.color.copy(enabled?lit:base));
  }
  function adjust(o){
    for(const m of [o.material].flat()){
      if(/^Rasen.*Mähstreifen/i.test(m.name))filter(m,.607,.919,.875);
      if(/^Tartan.*Granulat/i.test(m.name))filter(m,.866,.823,.835);
      if(/^Dachblech/i.test(m.name))filter(m,.64,.65,.685);
      if(/Flutlicht.*Leuchtenkörper/i.test(m.name))tune(m,0xacc7de,.068);
      if(/Flutlicht.*(zinkgrau|Mastlack)/i.test(m.name))tune(m,0x92afd3,.018);
      if(/Flutlicht.*Reflektoren/i.test(m.name))tune(m,0xfffbec,2.85);
      if(/Flutlicht.*Mittenspiegel/i.test(m.name))tune(m,0xfffffb,6.8);
      if(/Flutlicht.*Fassung/i.test(m.name))tune(m,0xffe6bb,.11);
      if(/Anzeigematrix|Videomatrix/i.test(m.name))tune(m,null,1.52);
      if(/Transluzenter Obergaden/i.test(m.name))tune(m,0xffc887,.71);
      if(/Laubwerk.*Zweigspitzen/i.test(m.name))tune(m,null,.18);
    }
  }
  model.traverse(o=>{
    const name=o.userData.name||o.name;
    if(/^Flutlicht[ _]*\|/.test(name)&&!o.isMesh)masts.push(o);
    if(!o.isMesh)return;
    adjust(o);
    const group=o.parent?.userData.name||o.parent?.name||'';
    const key=o.material.name;
    let size=0;
    if(/Außenbeleuchtung/.test(group)&&/^#e1dcc5/.test(key))size=48;
    if(/Außenleuchten/.test(group)&&/^#d0d0c8/.test(key))size=24;
    if(/Zuwegungen/.test(group)&&/^#e9dfc1/.test(key))size=24;
    if(size){
      const lamps=centers(o,o.geometry.attributes.position.count/size);
      if(!lamps.length)return;
      const base=o.material,lit=base.clone();
      lit.emissive.set(0xffbf73);lit.emissiveIntensity=1.38;
      edits.push(enabled=>{o.material=enabled?lit:base});
      for(const p of lamps)paths.push([p,vec(),5.5,5.5,.87,2,[1.,.693,.35]]);
    }
  });
  for(const mast of masts){
    let lamps,bodies;
    mast.traverse(o=>{
      if(!o.isMesh)return;
      if(/Mittenspiegel/.test(o.material.name))lamps=o;
      if(/Leuchtenkörper/.test(o.material.name))bodies=o;
    });
    const count=mast.userData.Leuchten||66;
    const points=centers(lamps,count),backs=centers(bodies,count);
    if(!points.length)continue;
    const center=vec(),axis=vec();
    points.forEach((p,i)=>{
      const n=(backs[i]?p.clone().sub(backs[i]):p.clone().negate()).normalize();
      center.add(p);axis.add(n);
      const hue=i%7<3?[1,.965,.868]:[.897,.948,1];
      halos.push([p.clone().addScaledVector(n,.235),n,2.45,2.45,.82+.074*Math.sin(i*29.57),0,hue]);
    });
    center.divideScalar(points.length);axis.normalize();
    halos.push([center.clone().addScaledVector(axis,.45),axis,25,29,.28,1,[.895,.945,1]]);
    const east=center.x>0,north=center.z<0;
    const light=new T.SpotLight(east?0xfff9ef:0xe8f2ff,29700,316,T.MathUtils.degToRad(50),.57,2);
    light.position.copy(center);
    light.target.position.set(east?3:-3,.8,north?-10:10);
    if(east&&!north){
      light.castShadow=true;
      const res=Math.min(mobile?1024:2048,renderer.capabilities.maxTextureSize);
      light.shadow.mapSize.set(res,res);
      light.shadow.camera.near=8;
      light.shadow.camera.far=316;
      light.shadow.bias=-.00013;
      light.shadow.normalBias=.076;
      light.shadow.radius=1.42;
      light.shadow.intensity=.93;
    }
    const volume=lightColumn(center,light.target.position,mobile,hdr);
    columns.push(volume);
    system.add(light,light.target,volume.mesh);
  }
  const entrance=forecourt(model,paths,edits,mobile);
  halos.push(...entrance);
  if(halos.length)system.add(glowBatch(halos,hdr));
  const ways=paths.length?glowBatch(paths,hdr):null;
  if(ways)system.add(ways);
  const land=model.children.find(obj=>/^Umfeld[ _]*\|/.test(obj.userData.name||obj.name));
  return {
    include(nodes){
      const start=edits.length;
      for(const node of nodes)node.traverse(o=>{if(o.isMesh)adjust(o)});
      if(on)for(const apply of edits.slice(start))apply(true);
    },
    set(enabled){
      enabled=!!enabled;
      if(enabled===on)return;
      on=enabled;system.visible=on;
      dome.material=on?twilight:day;
      if(on){
        saved={canvas:renderer.domElement.style.backgroundColor,color:renderer.getClearColor(new T.Color()),alpha:renderer.getClearAlpha(),fog:scene.fog.color.clone(),
          cast:sun.castShadow,sun:sun.color.clone(),sunPower:sun.intensity,sky:sky.color.clone(),skyPower:sky.intensity,
          ground:sky.groundColor.clone(),fill:fill.color.clone(),fillPower:fill.intensity,exposure:renderer.toneMappingExposure};
        renderer.setClearColor(0x122135,1);
        renderer.domElement.style.backgroundColor='#122135';
        renderer.toneMappingExposure=1.17;
        sun.castShadow=false;sun.color.set(0x93baff);sun.intensity=.21;
        sky.color.set(0x92b7ff);sky.groundColor.set(0xaaa0a0);sky.intensity=.87;
        fill.color.set(0xffb392);fill.intensity=.245;
        scene.fog.color.set(0x667dac);
      }else{
        renderer.setClearColor(saved.color,saved.alpha);
        renderer.domElement.style.backgroundColor=saved.canvas;
        renderer.toneMappingExposure=saved.exposure;
        sun.castShadow=saved.cast;sun.color.copy(saved.sun);sun.intensity=saved.sunPower;
        sky.color.copy(saved.sky);sky.groundColor.copy(saved.ground);sky.intensity=saved.skyPower;
        fill.color.copy(saved.fill);fill.intensity=saved.fillPower;
        scene.fog.color.copy(saved.fog);
      }
      for(const edit of edits)edit(on);
      renderer.shadowMap.needsUpdate=true;
    },
    update(camera,seconds){
      if(!on)return;
      for(const column of columns)column.update(camera,seconds);
      if(ways)ways.visible=land?.visible!==false;
      scene.fog.density=camera.isOrthographicCamera?0:.00114/(1.+Math.pow(Math.max(0,camera.position.y)*.009,1.84));
    }
  };
}
