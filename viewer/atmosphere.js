import * as T from 'three';
function gauze(scene,hdr){
  const layers=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  // Local wisps over the concrete terraces, not a fog plane across the pitch.
  const loc=[],shape=[];
  for(let i=0;i<32;i++){
    const a=2.39996*i,b=(Math.sin(i*1.1)+1.)*.5;
    const x=Math.sin(a)*58, z=-(105+16*b)*Math.cos(.57*Math.sin(a));
    loc.push(x,11+9*b+4*Math.sin(i),z);
    shape.push(a,20+11*b,8+4*Math.cos(a));
  }
  layers.instanceCount=32;
  layers.setAttribute('local',new T.InstancedBufferAttribute(new Float32Array(loc),3));
  layers.setAttribute('phase',new T.InstancedBufferAttribute(new Float32Array(shape),3));
  const mat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},amp:{value:hdr?.019:.028}},
    vertexShader:`
      attribute vec3 local,phase;
      varying vec3 v;
      varying float strength;
      uniform float time;
      void main(){
        float t=time*.236+phase.x;
        vec3 pos=local+vec3(3.55*sin(t),1.01*sin(t*1.63),1.5*cos(t));
        vec4 mv=modelViewMatrix*vec4(pos,1.);
        mv.xy+=position.xy*phase.yz;
        v=vec3(uv,phase.x);
        strength=smoothstep(8.,30.,-mv.z);
        // All four corners have the same view depth. Cull the whole quad
        // before rasterization when its additive contribution is zero.
        gl_Position=strength==0.?vec4(2.,2.,2.,1.):projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 v;
      varying float strength;
      uniform float time,amp;
      float rnd(vec2 x){vec3 a=fract(x.xyx*vec3(.143,.121,.133));a+=dot(a,a.yxz+23.32);return fract((a.x+a.z)*a.y);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(rnd(i),rnd(i+vec2(1.,0.)),f.x),mix(rnd(i+vec2(0.,1.)),rnd(i+1.),f.x),f.y);
      }
      void main(){
        float falloff=1.-smoothstep(.028,.25,dot(v.xy-.5,v.xy-.5));
        if(falloff==0.){gl_FragColor=vec4(.64,.74,1.,0.);return;}
        vec2 p=v.xy*vec2(4.,2.)+v.z+time*vec2(-.087,-.038);
        float n=noise(p)*.62+noise(2.6*p)*.28+noise(p*6.1)*.1;
        gl_FragColor=vec4(vec3(.64,.74,1.),amp*falloff*strength*smoothstep(.07,.88,n));
      }`
  });
  const drift=new T.Mesh(layers,mat);drift.frustumCulled=false;drift.renderOrder=12;scene.add(drift);
  return drift;
}
function glints(scene,fans,hdr){
  // Choose occupied spots from the packed stands once, before the first LOD pass.
  const locations=[],pt=new T.Vector3();
  fans.traverse(o=>{
    if(!o.isInstancedMesh||locations.length>=24)return;
    const i=Math.floor(o.count*.384);
    pt.fromArray(o.instanceMatrix.array,16*i+12).applyMatrix4(o.matrixWorld);
    const x=pt.x,z=pt.z,r=Math.hypot(x,z);
    locations.push(x-.44*x/r,pt.y+1.49,z-.44*z/r);
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(locations,3));
  const m=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},pixels:{value:800},amp:{value:hdr?2.45:.95}},
    vertexShader:`uniform float time,pixels;
      varying float power;
      void main(){
        vec4 pos=modelViewMatrix*vec4(position,1.);
        float st=1.42+float(gl_VertexID)*2.734+sin(float(gl_VertexID)*2.6)*.65;
        float pulse=abs(mod(time-st+33.,66.)-33.);
        power=(1.-smoothstep(.008,.127,pulse))*smoothstep(18.,58.,-pos.z);
        gl_Position=projectionMatrix*pos;
        gl_PointSize=power>.003?min(90.,pixels*2.7/max(22.,-pos.z)):1.;
      }`,
    fragmentShader:`uniform float amp;varying float power;
      void main(){
        vec2 q=gl_PointCoord-.5;
        float r=length(q);
        float w=exp(-19.*r)+.07*exp(-5.*r)+.39*exp(-87.*min(abs(q.x),abs(q.y))-8.*r);
        gl_FragColor=vec4(vec3(.75,.875,1.)*amp,power*w*(1.-smoothstep(.29,.50,r)));
      }`});
  const flash=new T.Points(g,m);flash.frustumCulled=false;flash.renderOrder=13;scene.add(flash);
  return flash;
}
export function localAir(scene,renderer,fans){
 const drift=gauze(scene,renderer._parkHDR),flash=glints(scene,fans,renderer._parkHDR);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 return (cam,t,dusk,animate)=>{
   drift.visible=fans.visible&&dusk&&cam.isPerspectiveCamera;
   flash.visible=drift.visible&&!reduced.matches&&animate;
   drift.material.uniforms.time.value=t;
   flash.material.uniforms.time.value=t;
   flash.material.uniforms.pixels.value=renderer.domElement.height;
 };
}
export function fibres(root) {
 const mapped=new Set();
 root.traverse(o=>{
   if(!o.isMesh||!/Schwenkfahnen|Handfahnen|Fahnentücher/.test(o.userData.name||o.name))return;
   const mat=o.material;
   if(!mat.map||mapped.has(mat))return;
   mapped.add(mat);
   mat.roughness=.68;
   const old=mat.onBeforeCompile,key=mat.customProgramCacheKey();
   mat.customProgramCacheKey=()=>key+'-weichgewebe';
   mat.onBeforeCompile=function(shader,renderer){
      old.call(this,shader,renderer);
      shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 f=vMapUv*4096.;
        vec2 fade=1.-smoothstep(vec2(.6),vec2(2.9),fwidth(f));
        float w=dot(sin(f*vec2(2.01,2.1)),fade);
        float rib=sin(f.y*.38+sin(f.x*.01))*(1.-smoothstep(1.7,6.,fwidth(f.y)));
        diffuseColor.rgb*=1.+w*.046+rib*.045;
      `).replace('#include <opaque_fragment>',`
        vec3 clothEyeDir=normalize(vViewPosition);
        vec3 fromPitch=normalize(mat3(viewMatrix)*vec3(.39,.58,.73));
        float incident=dot(normal,fromPitch);
        float shine=pow(1.-min(1.,abs(dot(normal,clothEyeDir))),2.);
        float transmitted=pow(max(0.,-incident),1.6);
        float silver=pow(max(0.,dot(normal,normalize(fromPitch+clothEyeDir))),12.);
        outgoingLight+=diffuseColor.rgb*(.18*transmitted+.066*silver);
        outgoingLight+=vec3(.014,.019,.027)*silver;
        outgoingLight+=diffuseColor.rgb*(.105+shine*.31)+vec3(.013,.023,.05)*shine;
        #include <opaque_fragment>`);
   };
   mat.needsUpdate=true;
 });
}
