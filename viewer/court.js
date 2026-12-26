import * as T from 'three';
// Near-field occlusion from the actual foundations, tyres and vehicle footprints.
// An 8-bit atlas avoids extra draw calls and remains readable in the night pass.
function shadows(mobile){
  const n=mobile?768:1536,sz=n/48,data=new Uint8Array(n*n);
  function patch(x,z,w,h,blur,f){
    x=(x+162)*sz;z=(z+24)*sz;w*=sz;h*=sz;blur*=sz;
    for(let i=Math.max(0,Math.floor(x-w-blur));i<Math.min(n,x+w+blur);i++){
      for(let j=Math.max(0,Math.floor(z-h-blur));j<Math.min(n,z+h+blur);j++){
        let d=Math.hypot(Math.max(0,Math.abs(i-x)-w),Math.max(0,Math.abs(j-z)-h))/blur;
        if(d>1)continue;
        d=1-d;const k=i+n*j;
        data[k]=Math.round(255-(255-data[k])*(1-f*d*d*(3-2*d)));
      }
    }
  }
  for(const [sign,slot,length] of [[1,1,4.399],[1,3,4.343],[1,4,4.415],[1,7,3.992],[1,8,4.369],[1,9,4.132],[-1,3,4.054],[-1,7,4.302],[-1,8,4.252]]){
    const x=-118.7-slot*3,z=12.7*sign;
    patch(x,z,.51,length*.39,1.08,.54);
    patch(x,z,.552,length*.42,.4,.65);
    for(let a of [-1,1])for(let b of [-1,1]){
      patch(x+a*.745,z+1.28*b,.092,.155,.235,.89);
    }
  }
  for(const s of [-1,1]){
    for(let i=0;i<7;i++)patch(-134.4+3.1*i,s*8.15,.048,.048,.28,.66);
    patch(-153.45,s*5.2,.368,.293,.48,.72);
    patch(-157.12,s*6.273,.04,.04,.24,.63);
  }
  patch(-152.6,8.32,1.937,1.33,.68,.77);
  patch(-116.83,0,1.89,17,1.45,.62);
  for(const s of [-1,1])patch(-136.9,s*15.46,16.33,.025,.32,.5);
  const a=new T.DataTexture(data,n,n,T.RedFormat);
  a.needsUpdate=true;a.magFilter=T.LinearFilter;a.minFilter=T.LinearMipmapLinearFilter;a.generateMipmaps=true;
  return a;
}
export function courtyard({model,scene,renderer,dome,mobile,currentFans}){
 const dark={value:0},probe={value:null},ao={value:shadows(mobile)};
 let last='',cube,reflection;
 const seen=new Set(),skip=[];
 model.traverse(o=>{
   if(!o.isMesh||o.isInstancedMesh)return;
   const m=o.material;
   if(!m?.isMeshStandardMaterial)return;
   const s=m.name,glass=/Getönte Scheiben|Portalglas|Schalterglas/.test(s);
   if(glass){m.depthWrite=false;o.castShadow=false;m.forceSinglePass=true}
   if(seen.has(m))return;
   seen.add(m);
   const lacquer=/Autolack/.test(s);
   const polished=/Zierchrom|Leichtmetall|Reflektoren|Streuscheiben|Griffrohre|Verzinktes Rohr|Eloxal|Schlusslicht|Blinker/.test(s);
   const glasswall=/Spiegelung · Drahtglas/.test(s);
   const street=/Vorplatz · Asphalt/.test(s);
   const vehicle=/^Parkplatz ·/.test(s);
   const lobby=/^West ·/.test(s);
   const booth=/^Einfahrt ·/.test(s);
   if(!street&&!vehicle&&!lobby&&!booth)return;
   const refl=glass||lacquer||polished||glasswall;
   const key=glass?'transparent':lacquer?'body':glasswall?'high':polished?'trim':'regular';
   const pre=m.onBeforeCompile,original=m.customProgramCacheKey();
   m.customProgramCacheKey=()=>original+'-portal-'+key+'-'+(street?'asphalt':vehicle?'car':lobby?'foyer':'gate');
   m.onBeforeCompile=(shader,renderer)=>{
     pre.call(m,shader,renderer);
     shader.uniforms.courtNight=dark;
     if(refl)shader.uniforms.courtReflection=probe;
     if(street)shader.uniforms.courtShading=ao;
     shader.vertexShader='varying vec3 courtPt;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        courtPt=(modelMatrix*vec4(transformed,1.)).xyz;
     `);
     shader.fragmentShader='varying vec3 courtPt; uniform float courtNight;\n'+(refl?'uniform highp samplerCube courtReflection;\n':'')+(street?'uniform sampler2D courtShading;\n':'')+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 cp=courtPt;
      `+(street?`
        float occ=texture2D(courtShading,(cp.xz+vec2(162.,24.))/48.).r;
        vec2 booth=cp.xz-vec2(-152.6,7.);
        float castwarm=exp(-dot(booth*vec2(.45,.58),booth*vec2(.45,.58)));
        vec2 pool=cp.xz-vec2(-118.8,0.);
        float doorway=exp(-dot(pool*vec2(.40,.174),pool*vec2(.40,.174)));
        outgoingLight+=courtNight*(castwarm*.44+doorway*1.1)*vec3(1.,.71,.413)*diffuseColor.rgb;
        outgoingLight*=vec3(1.)-vec3(.99,.97,.94)*occ;
      `:vehicle?`
        float rise=smoothstep(.112,.76,cp.y);
        float lamp=exp(-pow((cp.x+137.)*.183*(cp.x+137.)*.183,1.0));
        outgoingLight*=mix(.24,1.,rise);
        outgoingLight+=courtNight*mix(.066,.57,lamp)*rise*vec3(1.,.694,.388)*diffuseColor.rgb;
      `:lobby?`
        float foyer=smoothstep(-121.1,-118.,cp.x)*(1.-smoothstep(3.6,4.6,abs(cp.z)))*(1.-smoothstep(3.98,4.45,cp.y));
        float plinth=smoothstep(.145,.888,cp.y);
        outgoingLight*=mix(.51,1.,plinth);
        outgoingLight+=foyer*mix(.086,.74,courtNight)*vec3(1.,.775,.518)*diffuseColor.rgb;
      `:`
        float kiosk=1.-smoothstep(1.7,3.89,length(cp.xz-vec2(-152.6,8.32)));
        outgoingLight+=courtNight*mix(.059,.572,kiosk)*vec3(1.,.758,.52)*diffuseColor.rgb;
        outgoingLight*=mix(.412,1.,smoothstep(.115,.498,cp.y));
      `)+(refl?`
        vec3 N=normalize(inverseTransformDirection(normal,viewMatrix));
        vec3 V=normalize(cameraPosition-cp);
        float rim=pow(1.-clamp(abs(dot(V,N)),0.,1.),4.);
        vec3 R=reflect(-V,N);
        // Locate the ray against a volume enclosing the actual forecourt.
        vec3 p=clamp(cp,vec3(-158.,.33,-16.),vec3(-119.,22.,16.));
        vec3 side=mix(vec3(-161.,.13,-20.),vec3(-117.8,36.,20.),step(vec3(0.),R));
        vec3 t=(side-p)/(R+vec3(.00001));
        vec3 D=p+R*min(t.x,min(t.y,t.z))-vec3(-134.,2.05,0.);
        D=normalize(mix(normalize(D),R,.40+.54*smoothstep(3.,16.,cp.y)));
        vec3 reflectedCourt=textureCube(courtReflection,D,`+(polished?'1.45':glass?'0.18':glasswall?'1.6':'1.14')+`).rgb;
        reflectedCourt*=mix(.955,1.135,courtNight);
      `+(glass?`
        outgoingLight=outgoingLight*.63+reflectedCourt*(.59+.81*rim);
        diffuseColor.a=min(.93,diffuseColor.a+.47*rim);
      `:lacquer?`
        outgoingLight+=reflectedCourt*(vec3(.072+.54*rim)+diffuseColor.rgb*.102);
      `:glasswall?`
        outgoingLight+=reflectedCourt*(.129+.17*rim)*mix(1.,.46,courtNight);
      `:`
        outgoingLight+=reflectedCourt*(vec3(.081+.27*rim)+.353*diffuseColor.rgb);
      `):'')+'\n#include <opaque_fragment>\n');
   };
 });
 return (cam,night,grey,site)=>{
   dark.value=night?1:0;
   if(!cam.isPerspectiveCamera||cam.position.x>-85||cam.position.x<-189||Math.abs(cam.position.z)>54||cam.position.y>40)return;
   const state=[night,grey,site,!!currentFans()].join('/');
   if(last===state)return;
   if(!cube){
     reflection=new T.WebGLCubeRenderTarget(mobile?128:384,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
     cube=new T.CubeCamera(.23,12000,reflection);cube.position.set(-134,2.05,0);
   }
   const fans=currentFans();
   const old=dome.position.clone(),vis=dome.visible,occupied=fans?.visible;
   const dirty=renderer.shadowMap.needsUpdate;
   try{
     if(fans)fans.visible=false;
     dome.position.copy(cube.position);dome.visible=true;
     probe.value=null;
     renderer.shadowMap.needsUpdate=false;
     cube.update(renderer,scene);
     probe.value=reflection.texture;last=state;
   }finally{
     if(fans)fans.visible=occupied;
     renderer.shadowMap.needsUpdate=dirty;
     dome.position.copy(old);dome.visible=vis;
   }
 };
}
