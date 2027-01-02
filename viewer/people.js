import {faceRuns} from './faceRuns.js';
import {poseCapacity} from './crowd.js';
import * as T from 'three';
const {sin,cos,abs,min,max,floor,pow}=Math;
const fract=x=>x-floor(x);
const ease=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
const curve=(x,a,b)=>ease((x-a)/(b-a));
const TAU=Math.PI*2;
function id(hash){
 hash=Math.imul(hash^(hash>>>16),0x7feb352d);hash=Math.imul(hash^(hash>>>15),0x846ca68b);
 return ((hash^(hash>>>16))>>>0)/4294967296;
}
// Three sets of track values are calculated once for each visible person.
// All random draws depend on the permanent physical seat, never draw order.
const stride=16;
function tracks(mesh,poses,base){
 const g=mesh.geometry;
 const bind=(name,offset)=>{
   const a=new T.InterleavedBufferAttribute(poses,4,base+offset);
   g.setAttribute(name,a);return a;
 };
 const move=bind('motionKeys',0),face=bind('expressionKeys',4),body=bind('postureKeys',8);
 const style=bind('personKeys',12);
 const mode=Math.floor(g.attributes._local.getW(0)/32);
 const seated=Number(mesh.name.slice(-3))<48;
 const offset=mesh.instanceMatrix.array;
 // The source poses, delays, identity and colour are constant until a
 // different seat enters a draw slot. Keep their unrounded JS values.
 let version=-1,lastTime=NaN;
 const profiles=[];
 return t=>{
   if(!mesh.visible||!mesh.count)return;
   const changed=mesh.instanceMatrix.version!==version;
   if(!changed&&lastTime===t)return;
   version=mesh.instanceMatrix.version;lastTime=t;
   const shared=.32*sin(t*.71);
   for(let j=0;j<mesh.count;j++){
     if(changed){
       const k=j*16,p=profiles[j];
       const x=offset[k+12],y=offset[k+13],z=offset[k+14];
       // A new matrix version may represent just one seat at the edge.
       if(!p||p.x!==x||p.y!==y||p.z!==z){
         const key=(Math.round(x*577)^Math.imul(Math.round(y*222),3301)^Math.imul(Math.round(z*673),4099))|0;
         const a=id(key+701),b=id(key+55),c=id(key+13),d=id(key+91),e=id(key+2);
         const airy=curve(-z,83,104)*curve(abs(x),45,19);
         const phase=(a*.69+b*.31)*TAU;
         const delay=.44*sin(.26*x+.14*z)+.27*cos(z*.16-x*.38)+.32*(b-.5);
         profiles[j]={x,y,z,a,b,c,d,e,airy,phase,delay};
         style.setXYZW(j,a,b,c,d);
       }
     }
     const {x,z,a,b,c,d,e,airy,phase,delay}=profiles[j];
     // Draw breath, raise arms, hold, cheer in clusters, then release.
     // Each patch has a different delay and the two arms have distinct paths.
     const q=fract((t-delay-8.28)/24)*24;
     const loud=curve(q,0,.62)*curve(q,8.6,4.0);
     const personal=curve(sin(t*(.95+.56*b)+phase)+.35*sin(t*2.7+6*d),-.23,.75);
     const energy=min(1,.11+.65*personal+(.34+.49*airy)*loud);
     const group=TAU*(t*.985-.022*x-.014*z)+shared;
     const rate=TAU*t*(.67+c*.58)+phase;
     const rhythm=rate+.42*sin(t*1.6+a*8.);
     const pulse=sin(rhythm)*(1-.66*airy*loud)+sin(group+phase*.47)*.66*airy*loud;
     const rest=1-energy;
     let action=.38,independent=0;
     if(mode===4){
       action=.105+.58*rest+.14*sin(t*(1.93+.37*a)+phase)+.126*pulse*energy;
     }else if(mode===1){
       // A rapid closing stroke with a brief hand contact, slower follow-through.
       const freq=TAU*t*(1.45+.89*a)+phase+.43*sin(t*2.05+c*6.);
       const clap=curve(.5+.5*cos(freq),.10,.99);
       const burst=curve(energy,.13,.61);
       action=(1-burst)*(.43+.12*sin(t*2+b*4))+burst*(.018+clap*(.63+.32*d));
     }else if(mode>=2){
       action=.10+.52*rest+(.18+.21*energy)*pulse+.09*cos(t*(3.25+d)+phase);
       independent=(mode===3?.18:.07)*sin(phase-rhythm*.82)*(.26+.74*energy);
     }else action=.57+.18*sin(t*2.2+phase)+.18*rest;
     const raise=min(.995,max(.012,action));
     const bounce=seated?0:pow(max(0.,-.19+.99*cos(group+.89*phase+sin(t*2.8+b))),2.1)*(.034+energy*.068)*airy*energy;
     const sway=sin((1.62+.69*c)*t+phase)*(.010+.019*energy)+airy*.012*cos(group*.5+phase*.52);
     const lean=.016*cos(t*(1.1+b)+a*8)+.018*rest;
     const breath=sin(t*(1.6+.32*c)+phase)*.0063;
     const turn=sin(.94*t+d*5)*(.062+.048*b)+.37*(a-.5)*curve(sin(t*(1.26+c*.28)+phase),.5,.96);
     const nod=.052*cos(phase+t*2.4)+.065*energy*sin(.83*rhythm+.38);
     const blinkRate=2.2+2.9*d;
     const blink=curve(abs(fract((t+.21*sin(.72*t+a*6.0))/blinkRate+e)-.5)*blinkRate,.097,.012);
     const syllable=.5+.5*sin(t*(10.7+5.25*b)+phase+1.24*sin(t*3.13+c));
     const mouth=min(1,.14+.72*energy*(.31+.8*syllable)+loud*.19);
     move.setXYZW(j,raise,independent,sway,lean);
     face.setXYZW(j,turn,nod,blink,mouth);
     body.setXYZW(j,bounce,breath,sin(t*(2.5+b)+phase),sin(t*4.4+c*7.));
   }
   return base+stride*mesh.count;
 };
}
const vdefs=`
  attribute vec4 _local;
  attribute vec4 motionKeys,expressionKeys,postureKeys,personKeys;
  attribute vec3 _arm,_bend;
  varying vec3 fabricPoint;
  varying vec3 surfaceKind;
  mat2 rotate2(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
const morph=`
  float part=mod(_local.w,32.);
  bool head=part>9.5;
  float poseKind=floor(_local.w/32.);
  vec3 physical=_local.xyz;
  vec4 seed=personKeys;
  vec4 traits=seed-.5;
  float h=position.y;
  bool arm=part>3.5&&part<7.5;
  bool hand=part>5.5&&part<7.5;
  float u=motionKeys.x;
  if(arm){
    float shoulder=smoothstep(.04,.32,abs(position.y-1.397)+abs(position.z-.02)*.75);
    if(hand)shoulder=1.;
    u=clamp(u+(mod(part,2.)<.5?-1.:1.)*motionKeys.y*shoulder,.0,1.);
  }
  vec3 posed=position+u*(_arm+(1.-u)*_bend);
  float balance=smoothstep(.25,1.44,h);
  posed.x+=balance*motionKeys.z;
  posed.y+=smoothstep(.07,.91,h)*(postureKeys.x+balance*postureKeys.y);
  posed.z+=balance*motionKeys.w;
  vec3 shade=vColor.rgb;
  bool skin=part==11.||part==16.||part==8.||hand||(arm&&shade.r>shade.b*1.24&&shade.r>.075);
  if(head){
    // Local dimensions deform the entire face, including hair, rims and ears.
    float chin=1.-smoothstep(-.104,-.022,physical.y);
    float brow=smoothstep(.005,.097,physical.y);
    vec3 q=physical;
    q.x*=1.+.18*traits.x+chin*.16*traits.w;
    q.y*=1.+.13*traits.y;
    q.z*=1.+.13*traits.z;
    q.x+=.003*traits.z*chin;
    if(part==15.){
      // Lids and iris follow the same blink. Leave the spectacle frame in place.
      float lid=1.-smoothstep(.005,.014,abs(physical.y));
      lid*=1.-smoothstep(.044,.051,abs(physical.x));
      q.y-=q.y*.94*expressionKeys.z*lid;
      q.y+=.0018*(expressionKeys.w-.4)*(1.-lid);
    }
    if(part==12.){
      q.y-=(physical.y+.0675)*(.55-expressionKeys.w)*.89;
      q.z+=.0012*(1.-expressionKeys.w);
    }
    q.y-=chin*.006*(expressionKeys.w-.41);
    mat2 nod=rotate2(expressionKeys.y),turn=rotate2(-expressionKeys.x);
    q.yz=nod*q.yz;
    q.xz=turn*q.xz;
    posed+=q-physical;
    objectNormal.yz=nod*objectNormal.yz;
    objectNormal.xz=turn*objectNormal.xz;
    if(part==13.){
       vec3 darker=shade*vec3(.39,.36,.33);
       vec3 chestnut=max(shade*vec3(1.34,1.21,.97),vec3(.083,.039,.018));
       shade=mix(darker,chestnut,seed.z);
       if(seed.w>.83)shade=mix(shade,vec3(.312,.291,.246),.67*smoothstep(.83,1.,seed.w));
    }
  }
  if(part==9. && poseKind==4.){
    float hanging=1.-smoothstep(.07,.37,abs(position.x));
    posed.y+=hanging*(.013*postureKeys.z+.013*traits.w);
    posed.z+=hanging*.014*postureKeys.w;
  }
  if(skin||part==12.||part==15.){
    shade*=vec3(1.+.36*traits.y,1.+.44*traits.y+.090*traits.w,1.+.55*traits.y+.147*traits.z);
    if(skin)shade*=vec3(1.035,.989,.96);
  }
  bool cloth=part==1.||part==14.||part==9.||(arm&&!skin);
  if(cloth){
    if(shade.b>shade.r*1.38 && shade.b>.049){
       float navy=smoothstep(.80,.98,seed.x);
       shade*=vec3(.71+seed.z*.65,.68+seed.x*.65,.67+seed.w*.71);
       shade=mix(shade,vec3(.012,.024,.059),navy*.89);
       if(part!=9.&&part!=14.&&seed.y>.90)shade=mix(shade,vec3(.43,.48,.54),.9*smoothstep(.9,.995,seed.y));
    }else if(shade.b>.36&&shade.r>.35){
       shade*=mix(vec3(.81,.85,.85),vec3(1.05,1.,.945),seed.w);
    }else{
       shade*=vec3(.8+.55*seed.x,.88+.32*seed.w,.77+.48*seed.z);
    }
  }
  vColor.rgb=shade*(.886+.20*seed.x);
  fabricPoint=head?physical:position;
  surfaceKind=vec3(part,skin?1.:0.,seed.w);
`;
const fdefs=`varying vec3 fabricPoint;
 varying vec3 surfaceKind;
 uniform float stadiumDusk;
 float hash3(vec3 p){
   p=fract(p*vec3(.1031,.103,.0973));
   p+=dot(p,p.yzx+33.33);
   return fract((p.x+p.y)*p.z);
 }
 float textureGrain(vec3 uv){
   vec3 cell=floor(uv),f=fract(uv);
   f=f*f*(3.-2.*f);
   return mix(mix(mix(hash3(cell),hash3(cell+vec3(1,0,0)),f.x),mix(hash3(cell+vec3(0,1,0)),hash3(cell+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash3(cell+vec3(0,0,1)),hash3(cell+vec3(1,0,1)),f.x),mix(hash3(cell+vec3(0,1,1)),hash3(cell+vec3(1)),f.x),f.y),f.z);
 }
`;
const surface=`
  float materialId=floor(surfaceKind.x+.5);
  float dermis=surfaceKind.y;
  vec3 q=fabricPoint;
  vec3 pixel=fwidth(q);
  float raster=length(pixel);
  float pore=0.,variation=0.;
  if(materialId==13.||dermis>.5||materialId<10.||materialId==14.){
    if(raster<.004)pore=(textureGrain(q*565.)-.5)*(1.-smoothstep(.0012,.004,raster));
    variation=textureGrain(q*97.)-.5;
  }
  if(materialId==13.){
    float strand=sin((q.x+.46*q.z+.15*sin(q.y*13.)*.13)*2376.)*(1.-smoothstep(.00051,.0017,raster));
    diffuseColor.rgb*=1.+.22*variation+.115*strand+.24*pore;
  }else if(dermis>.5){
    diffuseColor.rgb*=1.+pore*.185+variation*.098;
    if(materialId==11.){
      float signX=abs(q.x);
      float side=1.-smoothstep(-.074,-.039,q.z);
      float orbit=exp(-6.e3*(q.y*q.y+.21*(signX-.031)*(signX-.031)));
      float shadow=max(0.,1.-abs(q.y-.046)*32.)*.09;
      float corner=exp(-1.3e4*pow(abs(signX-.027-.16*(-q.y-.068)),2.0))*(1.-smoothstep(.004,.023,abs(q.y+.064)));
      diffuseColor.rgb*=1.-side*(.21*orbit+shadow+.085*corner);
    }
    if(materialId==11.){
      float cheek=length((vec2(abs(q.x),q.y)-vec2(.042,-.030))*vec2(34.,38.));
      float tint=(1.-smoothstep(.15,1.10,cheek))*(1.-smoothstep(-.09,-.050,q.z));
      diffuseColor.rgb*=1.+vec3(.096,-.056,-.051)*tint;
      float stubble=(1.-smoothstep(-.087,-.034,q.y))*smoothstep(.45,.89,surfaceKind.z);
      diffuseColor.rgb*=1.-stubble*(.072+.136*pore);
    }
  }else if(materialId<10.||materialId==14.){
    vec3 yarn=sin(q*vec3(1071.,1120.,967.))*(1.-smoothstep(vec3(.8),vec3(3.2),pixel*1000.));
    diffuseColor.rgb*=1.+dot(yarn,vec3(.028,.039,.037))+pore*.23+variation*.053;
  }
`;
const finish=`
    vec3 eyeDir=normalize(vViewPosition);
    float edge=pow(1.-clamp(abs(dot(normal,eyeDir)),0.,1.),2.75);
    vec3 key=normalize(mat3(viewMatrix)*vec3(.45,.59,.78));
    float lamp=max(0.,dot(key,normal));
    float gloss=pow(max(0.,dot(normal,normalize(eyeDir+key))),25.);
    float hair=materialId==13.?1.:0.;
    vec3 tex=diffuseColor.rgb;
    outgoingLight+=tex*vec3(.055,.078,.115)*edge;
    outgoingLight+=tex*vec3(.29,.25,.222)*lamp*lamp*stadiumDusk;
    outgoingLight+=vec3(.052,.073,.105)*edge*(.31+lamp*.97);
    outgoingLight+=dermis*(vec3(.036,.017,.011)*lamp*lamp+vec3(.051,.042,.034)*gloss);
    outgoingLight+=hair*vec3(.060,.069,.089)*gloss;
    if(materialId==15.)outgoingLight+=vec3(.043,.047,.051)*gloss;
    if(materialId<10.)outgoingLight*=.73+.27*smoothstep(.32,1.39,q.y);
    #include <opaque_fragment>
`;
export function nearPeople(root,flood){
 const updates=[],starts=[];
 let rows=0;
 root.traverse(o=>{
   if(!o.isInstancedMesh||!o.geometry.attributes._local)return;
   faceRuns(o);
   starts.push(rows*stride);
   rows+=poseCapacity(o);
 });
 // All batches share the same GPU buffer. During a draw the first batch
 // uploads the new pose table once. The rest read their own fixed regions.
 const poses=new T.InstancedInterleavedBuffer(new Float32Array(rows*stride),stride);
 poses.setUsage(T.DynamicDrawUsage);
 let mat;
 root.traverse(o=>{
   if(!o.isInstancedMesh||!o.geometry.attributes._local)return;
   if(!mat){
     mat=o.material.clone();mat.roughness=.77;
     mat.customProgramCacheKey=()=> 'menschen-nordblock';
     mat.onBeforeCompile=shader=>{
       shader.uniforms.stadiumDusk=flood;
       shader.vertexShader=vdefs+shader.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+morph).replace('#include <begin_vertex>','vec3 transformed=posed;');
       shader.fragmentShader=fdefs+shader.fragmentShader
          .replace('#include <color_fragment>','#include <color_fragment>\n'+surface)
          .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(.092,.122,.157)*stadiumDusk*diffuseColor.rgb;')
          .replace('#include <opaque_fragment>',finish);
     };
   }
   o.material=mat;updates.push(tracks(o,poses,starts[updates.length]));
 });
 return t=>{
   let lo=poses.array.length,hi=0;
   for(let i=0;i<updates.length;i++){
     const end=updates[i](t);
     if(end){lo=min(lo,starts[i]);hi=max(hi,end)}
   }
   if(hi<=lo)return;
   for(const r of poses.updateRanges){
     lo=min(lo,r.start);hi=max(hi,r.start+r.count);
   }
   poses.clearUpdateRanges();poses.addUpdateRange(lo,hi-lo);poses.needsUpdate=true;
 };
}
