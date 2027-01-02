import {staticView} from './visibility.js';
import {overview} from './overview.js';
import {westCover} from './west.js';
let drawVisible,drawOverview,west;
import {courtyard} from './court.js';
let reflection;
import {localAir,fibres} from './atmosphere.js';
let air;
import {cameraEffects} from './optics.js';
import {fieldDetail} from './fielddetail.js';
import {soundscape} from './ambience.js';
let optics,fieldFx,audioAt;
import {cheer} from './cheer.js';
import {wavingFlags} from './waving.js';
import {stadiumLights} from './evening.js';
import {entrance as downloadEntrance,nextFrame} from './stream.js';
import * as T from 'three';
import {fixedView} from './tour.js';
import {textureBudget} from './textures.js';
import {spectators} from './crowd.js';
import {stops} from './stops.js';
import {makeSky} from './sky.js';
import {panorama,footprint,updateShadows} from './site.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

const $=id=>document.getElementById(id);
const V=(...v)=>new T.Vector3(...v);
const views=[
 {name:'Gesamtansicht'},
 {name:'Haupttribüne',eye:[41,8,56],center:[-78,12,-2],fov:48},
 {name:'Nordkurve',eye:[-10,3,-55],center:[6,10,-110],hfov:83},
 {name:'Südkurve',eye:[21,6,-34],center:[-3,10,107],fov:48},
 {name:'Gegengerade',eye:[-42,9,-19],center:[81,8,2],fov:46},
 {name:'Westfassade',eye:[-206,46,68],center:[-100,18,4],fov:49},
 {name:'Draufsicht',plan:true},
 {name:'Stehplatz Nord',eye:[2.147,12.65,-118.761],center:[-29,4,-4],hfov:93},
 {name:'Juli 2001',eye:[-36.45,13.69,112.74],center:[-36.6,6.21,-53],hfov:56.2,extra:true}
];
const toDeg=T.MathUtils.radToDeg,toRad=T.MathUtils.degToRad;
const mobile=matchMedia('(pointer:coarse)').matches;
const fullTextures=new URL(location.href).searchParams.get('texturen')==='4k';
const textureLimit=fullTextures?0:textureBudget();
let complete=false,requested=null;
const western=[9,13,14,15,16,17,18];
function scheduleView(title,action){
  requested=action;
  $('streamLabel').textContent=title;
  $('stream').title='Wechsel zu „'+title+'“ abbrechen';
  $('stream').dataset.waiting='true';
  $('tourTip').hidden=true;
  refreshDock();
}
function cancelView(){
  requested=null;
  $('streamLabel').textContent='Stadion lädt';
  $('stream').title='Der Innenraum wird im Hintergrund geladen.';
  delete $('stream').dataset.waiting;
}
function hasCrowd(){return !complete||fans?.visible}

let renderer,scene,camera,ctrl,width,height,queued=false,active=0,model,clean=true,ready=false;
const sky=new T.HemisphereLight(0xc3dfff,0xe2d6c6,1.72);
const sun=new T.DirectionalLight(0xffedcd,3.46);
const fill=new T.DirectionalLight(0xc8dfff,.38);
let dome,foot,siteFoot,siteOn=false,wideShadows=false;
let night=false,lights,flags,pulse;
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let loopTime=0,lastMoment=0,wake,loopFrames=0,liveScale=1,period=0;
function runAnimation(){
 return playing&&fans?.visible&&!document.hidden&&!$('tips').open;
}
function motionState(){
 if(camera)audioAt?.(camera,hasCrowd());
 const b=$('motion');
 b.hidden=complete&&!fans?.visible;
 b.disabled=!complete;
 b.querySelector('use').setAttribute('href',playing?'#hold':'#play');
 b.title=playing?'Animation pausieren (P)':'Animation abspielen (P)';
 b.setAttribute('aria-label',b.title);
 b.setAttribute('aria-pressed',String(playing));
 lastMoment=0;period=0;loopFrames=0;
 if(!runAnimation())clearTimeout(wake);
 if(mobile&&moving&&runAnimation()){clearTimeout(restoreTimer);moving=false}
 if(!moving&&originalRatio)sizeCanvas();
 requestDraw();
}
function ratioForDisplay(){
  if(!runAnimation())return originalRatio;
  const pixels=mobile?2300000:4850000;
  return Math.min(originalRatio,liveScale*(mobile?1.26:1.55),liveScale*Math.sqrt(pixels/(width*height)));
}
function evening(v){
 night=v;lights.set(v);
 document.body.classList.toggle('evening',v);
 $('evening').setAttribute('aria-pressed',String(v));
 $('evening').title=v?'Zurück zum Tageslicht (L)':'Abend mit Flutlicht (L)';
 $('weather').disabled=v;
 if(!v)weather($('weather').getAttribute('aria-pressed')==='true');
 requestDraw();
}
function weather(grey){
  $('weather').setAttribute('aria-pressed',String(grey));
  $('weather').querySelector('span').textContent=grey?'Bedeckt':'Sonnig';
  $('weather').querySelector('use').setAttribute('href',grey?'#cloud':'#sun');
  $('weather').title=grey?'Zu Sonnenlicht wechseln':'Zu bedecktem Himmel wechseln';
  dome.material.uniforms.cloudCover.value=grey?1:0;
  sky.color.set(grey?0xd4e5f4:0xc3dfff);
  sky.intensity=grey?2.54:1.72;
  sun.color.set(grey?0xfff8ef:0xffedcd);
  sun.intensity=grey?1.12:3.46;
  sun.shadow.intensity=grey?.81:.97;
  fill.intensity=grey?.25:.38;
  renderer.toneMappingExposure=grey?1.09:1.04;
  requestDraw();
}
function lighting(){
  scene.add(sky);
  sun.position.set(170,184,205);
  dome=makeSky(sun);scene.add(dome);
  scene.fog=new T.FogExp2(0xa6c0d0,.00079);
  fill.position.set(-130,50,-110);
  sun.castShadow=true;
  const n=Math.min(renderer.capabilities.maxTextureSize,mobile?2048:4096);
  sun.shadow.mapSize.set(n,n);
  Object.assign(sun.shadow.camera,{left:-188,right:188,bottom:-182,top:209,near:55,far:590});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=mobile?.135:.076;
  sun.shadow.bias=mobile?-.0004:-.00022;
  sun.shadow.radius=1.35;
  sun.shadow.intensity=.97;
  scene.add(sun,fill,sun.target);
  // Soft contact below the physical model. Never project distant objects onto the sky.
  const pad=document.createElement('canvas');
  pad.width=pad.height=256;
  const g=pad.getContext('2d'),rad=g.createRadialGradient(128,128,0,128,128,128);
  rad.addColorStop(0,'rgba(22,44,65,.4)');
  rad.addColorStop(.71,'rgba(22,44,65,.295)');
  rad.addColorStop(.82,'rgba(22,44,65,.165)');
  rad.addColorStop(.93,'rgba(22,44,65,.034)');
  rad.addColorStop(1,'rgba(22,44,65,0)');
  g.fillStyle=rad;g.fillRect(0,0,256,256);
  const surface=new T.CanvasTexture(pad);surface.colorSpace=T.SRGBColorSpace;
  foot=new T.Mesh(new T.PlaneGeometry(422,455),new T.MeshBasicMaterial({map:surface,transparent:true,depthWrite:false,toneMapped:false}));
  foot.rotation.x=-Math.PI*.5;foot.position.set(-5,-4.01,-3.3);
  siteFoot=footprint();siteFoot.visible=false;scene.add(foot,siteFoot);
}
function init(){
  renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  optics=cameraEffects(renderer);
  renderer.setClearColor(0,0);
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.NeutralToneMapping;
  renderer.toneMappingExposure=1.04;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.needsUpdate=true;
  renderer.domElement.setAttribute('aria-label','Drehbares 3D-Modell des Parkstadions');
  $('stage').append(renderer.domElement);
  scene=new T.Scene();
  lighting();
  fit();
}
let originalRatio=1,moving=false,restoreTimer=0,previousFrame=0,slowFrames=0;
const viewport=new T.Vector2();
function sizeCanvas(){
  const ratio=ratioForDisplay();
  renderer.getSize(viewport);
  if(viewport.x!==width||viewport.y!==height||renderer.getPixelRatio()!==ratio)
    renderer.setDrawingBufferSize(width,height,ratio);
}
function sharp(){
  clearTimeout(restoreTimer);
  if(!moving)return;
  moving=false;
  sizeCanvas();
  requestDraw();
}
function move(){
  // While the stadium is animated, touch gestures and idle frames share
  // one full animation buffer. Never reallocate it on finger down/up.
  if(mobile&&runAnimation())return;
  if(!moving){
    moving=true;previousFrame=0;slowFrames=0;
    const scaled=Math.min(originalRatio*.73,Math.sqrt((mobile?840000:1600000)/(width*height)));
    renderer.setDrawingBufferSize(width,height,scaled);
  }
  clearTimeout(restoreTimer);
  restoreTimer=setTimeout(sharp,210);
}
let tour,tourCam,orbitCam,tipTimer,refreshDock,refitOrbit=false;
function showSpot(index){
  if(!ready)return;
  if(!complete&&!western.includes(index)){
    scheduleView(stops[index].name,()=>showSpot(index));return;
  }
  if(!complete)cancelView();
  if(!tour.active){
    orbitCam=camera;ctrl.enabled=false;
    camera=tourCam;
    $('tourTip').hidden=false;
    clearTimeout(tipTimer);
    tipTimer=setTimeout(()=>$('tourTip').hidden=true,3200);
  }
  sharp();
  tour.go(index);
  tour.raise(fans?.visible);
  refreshDock();
}
function leaveTour(restore=true){
  if(!tour?.active)return;
  if(!complete&&restore){
    if(requested){cancelView();refreshDock();return}
    scheduleView('Gesamtansicht',()=>leaveTour());return;
  }
  tour.leave();ctrl.enabled=true;camera=orbitCam;
  $('tourTip').hidden=true;
  clearTimeout(tipTimer);
  sharp();
  if(restore){
    refreshDock();
    if(refitOrbit)fit();else requestDraw();
  }
}
function toggleTour(){
  if(tour.active)leaveTour();
  else{
    const first=stops.findIndex(s=>s.orbit===active);
    showSpot(first<0?tour.spot:first);
  }
}
function fit(){
  width=innerWidth;height=innerHeight;
  const ratio=Math.min(Math.max(devicePixelRatio||1,mobile?1.2:1.75),mobile?1.7:2,Math.sqrt((mobile?2500000:renderer._parkHDR?8294400:4800000)/(width*height)));
  moving=false;clearTimeout(restoreTimer);
  originalRatio=ratio;
  sizeCanvas();
  if(tour?.active){refitOrbit=true;tour.fit();return}
  refitOrbit=false;
  if(!camera)return;
  if(clean || views[active].plan && ctrl.getPolarAngle()<.0001 && camera.zoom===1) {go(active,true);return}
  if(camera.isPerspectiveCamera) camera.aspect=width/height;
  else { camera.right=camera.top*width/height; camera.left=-camera.right }
  camera.updateProjectionMatrix();requestDraw();
}
function frameExtent(){
  const short=height<500;
  const top=short?58:(width<680?71:82);
  const base=short?56:(width<680?90:Math.min(height*.132,100));
  const occupied=Math.max(.56,1-(top+base)/height);
  return [occupied,Math.max(.67,1-(width<680?24:100)/width)];
}
function frame(){
  const dir=(width/height>1.17?V(1,.49,.268):V(1,.88,.57)).normalize();
  const right=V().crossVectors(V(0,1,0),dir).normalize();
  const up=V().crossVectors(dir,right);
  const [fh,fw]=frameExtent(), tan=Math.tan(toRad(camera.fov)/2);
  const p=[];
  for(let i=0;i<60;i++){
    const t=i*Math.PI/30;
    p.push(V(114*Math.sin(t),8,127*Math.cos(t)));
    p.push(V(119*Math.sin(t),1,132*Math.cos(t)));
  }
  for(const z of [-1,1]){
    p.push(V(-58,86,98*z),V(77,86,84*z),V(-88,34,103*z),V(-110,33,49*z));
  }
  let y=19,d=0;
  for(let i=0;i<3;i++){
    let hi=-1e9,lo=1e9;
    d=0;
    for(const point of p){
      const q=point.clone().sub(V(0,y,0));
      d=Math.max(d,q.dot(dir)+Math.max(Math.abs(q.dot(right))/(fw*width/height),Math.abs(q.dot(up))/fh)/tan);
    }
    for(const point of p){
      const q=point.clone().sub(V(0,y,0));
      const v=q.dot(up)*d/(d-q.dot(dir));
      hi=Math.max(hi,v);lo=Math.min(lo,v);
    }
    if(i<2)y+=(hi+lo)/2/up.y;
  }
  ctrl.target.set(0,y,0);
  camera.position.copy(ctrl.target).addScaledVector(dir,d*1.012);
}
function go(idx,fromResize=false){
  if(!ready)return;
  if(!complete&&!fromResize){scheduleView(views[idx].name,()=>go(idx));return}
  leaveTour(false);sharp();
  active=idx;clean=true;refitOrbit=false;
  const v=views[idx],aspect=width/height;
  if(v.area&&!siteOn&&!fromResize)$('toggleLand').click();
  ctrl?.dispose();
  const [fh,fw]=frameExtent();
  if(v.plan) {
    const half=Math.max(142/fh,134/(fw*aspect));
    camera=new T.OrthographicCamera(-half*aspect,half*aspect,half,-half,.1,12000);
  }else{
    let fov=v.fov??37;
    if(v.extra)fov=aspect<1?68:toDeg(Math.atan(Math.tan(toRad(v.hfov/2))/aspect))*2;
    else if(v.hfov)fov=T.MathUtils.clamp(toDeg(Math.atan(Math.tan(toRad(v.hfov/2))/aspect))*2,39,96);
    else if(v.eye&&aspect<1.4)fov=Math.min(96,toDeg(Math.atan(1.4/aspect*Math.tan(toRad(fov/2))))*2);
    camera=new T.PerspectiveCamera(fov,aspect,.12,12000);
  }
  ctrl=new OrbitControls(camera,renderer.domElement);
  ctrl.enableDamping=true;ctrl.dampingFactor=.115;ctrl.rotateSpeed=.55;
  ctrl.minDistance=1.4;ctrl.maxDistance=7400;ctrl.maxTargetRadius=1250;ctrl.minZoom=.115;ctrl.maxZoom=100;
  ctrl.maxPolarAngle=toRad(105);
  ctrl.screenSpacePanning=true;
  ctrl.zoomToCursor=true;
  if(idx===0)frame();
  else if(v.area){
    // Leave room under the southern edge for the stacked zoom controls on phones.
    const inset=width<=680 && height>500?80:0;
    if(inset)camera.setViewOffset(width,height,0,inset,width,height);
    panorama(camera,ctrl,[inset?1-302/height:fh,fw]);
  }
  else if(v.plan){
    camera.position.set(0,1460,.0015);
    ctrl.target.set(0,0,0);
  }else{
    ctrl.target.set(...v.center);camera.position.set(...v.eye);
  }
  ctrl.update();
  ctrl.addEventListener('change',()=>{if(!tour.active){move();requestDraw()}});
  ctrl.addEventListener('start',()=>{clean=false;requestDraw()});
  refreshDock();
  requestDraw();
}
function requestDraw(){
  if(!queued&&ready){queued=true;requestAnimationFrame(render)}
}
function render(now){
  queued=false;
  if(!tour.active)ctrl.update();
  if(moving){
    if(previousFrame&&now-previousFrame>38)slowFrames++;
    if(slowFrames===3){
      const reduced=Math.min(originalRatio*.53,Math.sqrt((mobile?500000:960000)/(width*height)));
      renderer.setDrawingBufferSize(width,height,reduced);slowFrames++;
    }
    previousFrame=now;
  }
  if(!tour.active&&camera.position.y<.3){camera.position.y=.3;camera.lookAt(ctrl.target)}
  if(camera.isPerspectiveCamera){const n=tour.active?.065:Math.max(T.MathUtils.clamp(ctrl.getDistance()*.005,.16,2.1),(camera.position.y-105)*.22); if(camera.near!==n){camera.near=n;camera.updateProjectionMatrix();}}
  // Hysteresis keeps the static shadow map stable while the user orbits around the bowl.
  const extent=camera.isOrthographicCamera?camera.top*2/camera.zoom:ctrl.getDistance();
  const distant=siteOn&&!tour.active&&(extent>(wideShadows?550:660)||Math.hypot(ctrl.target.x,ctrl.target.z)>(wideShadows?125:178));
  if(distant!==wideShadows){
    wideShadows=distant;updateShadows(sun,distant,mobile);
    // Only the sun's shadow camera moves. The four towers keep their maps.
    if(sun.castShadow)renderer.shadowMap.needsUpdate=true;
  }
  dome.position.copy(camera.position);
  dome.visible=camera.isPerspectiveCamera;
  scene.fog.density=camera.isOrthographicCamera?0:.00091/(1.+Math.pow(camera.position.y*.009,1.9));
  const running=runAnimation();
  const behindWall=!renderer.shadowMap.needsUpdate&&west?.(camera);
  if(fans?.visible){
    if(running&&lastMoment){
      const dt=Math.max(.001,(now-lastMoment)*.001);
      loopTime=loopTime+Math.min(dt,.142);
      if(!mobile&&!moving&&dt<1.6){
        period+=dt;loopFrames++;
        if(loopFrames===14){
          const avg=period/loopFrames;
          if(avg>.072&&liveScale>.68){
             liveScale=Math.max(.60,liveScale*.806);
             sizeCanvas();
          }
          loopFrames=0;period=0;
        }
      }
    }
    lastMoment=running?now:0;

    if(!behindWall)audience.update(camera,renderer.shadowMap.needsUpdate,mobile);
  }
  drawView(camera,loopTime,behindWall);
  audioAt(camera,hasCrowd());
  const heading='rotate('+toDeg(tour.active?tour.yaw:ctrl.getAzimuthalAngle())+' 21 21)';
  const needle=$('needle');
  if(needle.getAttribute('transform')!==heading)needle.setAttribute('transform',heading);
  const bar=camera.isOrthographicCamera&&ctrl.getPolarAngle()<.001;
  if($('bar').hidden===bar)$('bar').hidden=!bar;
  if(bar){
    const ppm=height*camera.zoom/(2*camera.top);
    const m=[1000,500,250,200,100,50,25,20,10,5,2,1,.5,.2,.1].find(m=>m*ppm<Math.min(126,width*.2))||.1;
    const label=m.toLocaleString('de-DE')+' m';
    if($('dist').textContent!==label)$('dist').textContent=label;
    $('ticks').style.width=m*ppm+'px';
  }
  clearTimeout(wake);
  if(running&&!queued){
     if(mobile)requestDraw();
     else wake=setTimeout(requestDraw,Math.max(0,27-(performance.now()-now)));
  }
  if(!$('loading').hidden){$('progress').value=1;$('loading').hidden=true}
}
function magnify(k){
  if(tour.active){tour.zoom(k);return}
  clean=false;
  if(camera.isOrthographicCamera){
    camera.zoom=T.MathUtils.clamp(camera.zoom*k,ctrl.minZoom,ctrl.maxZoom);
    camera.updateProjectionMatrix();
  } else {
    camera.position.sub(ctrl.target).multiplyScalar(1/k).add(ctrl.target);
  }
  ctrl.update();requestDraw();
}
const ray=new T.Raycaster();
function focus(e){
  if(tour.active){tour.lookAt(e);return}
  const pt=new T.Vector2((e.clientX/width)*2-1,1-(e.clientY/height)*2);
  ray.setFromCamera(pt,camera);
  const meshes=[];
  model.traverseVisible(o=>{if(o.isMesh&&!o.isInstancedMesh)meshes.push(o)});
  const hit=ray.intersectObjects(meshes,false)[0];
  if(!hit)return;
  const offset=camera.position.clone().sub(ctrl.target);
  if(camera.isPerspectiveCamera) offset.setLength(Math.max(2,Math.min(hit.distance,offset.length())*.52));
  ctrl.target.copy(hit.point);
  camera.position.copy(ctrl.target).add(offset);
  magnify(camera.isOrthographicCamera?2:1);
}
function layer(name,pattern,update){
  const el=$(name),group=[];
  model.traverse(o=>{if(pattern.test(o.userData.name||o.name))group.push(o)});
  if(group.length===0)return;
  el.hidden=false;
  if(update)update(true);
  el.onclick=()=>{
    const visible=el.getAttribute('aria-pressed')!=='true';
    el.setAttribute('aria-pressed',String(visible));
    group.forEach(o=>o.visible=visible);
    if(update)update(visible);
    renderer.shadowMap.needsUpdate=true;requestDraw();
  }
}
function drawView(cam,t,behindWall=false){
  const interactive=drawOverview&&cam===camera&&!renderer.shadowMap.needsUpdate;
  const wide=interactive&&!tour.active&&
    cam.position.lengthSq()>260*260&&cam.position.y>48;
  if(fans?.visible&&!behindWall){
    flags(t,cam,renderer.shadowMap.needsUpdate,interactive&&runAnimation());
    pulse(t,night);
  }
  air?.(cam,t,night,playing||window.recordMatch);
  lights.update(cam,t);
  fieldFx?.update(cam,t,night);
  reflection(cam,night,$('weather').getAttribute('aria-pressed')==='true',siteOn);
  if(interactive){
    // Hide only during the camera pass. Keep the clock, atmosphere, audio,
    // layer controls, reflection probe and all shadow casters independent.
    const hide=behindWall&&fans?.visible;
    if(hide){
      fans.visible=false;
      for(const banner of banners)banner.visible=false;
    }
    try{drawOverview(cam,night,()=>optics(scene,cam,night,dome),wide?null:drawVisible,behindWall)}
    finally{
      if(hide){
        fans.visible=true;
        for(const banner of banners)banner.visible=true;
      }
    }
  }else if(drawVisible&&!renderer.shadowMap.needsUpdate)drawVisible(cam,()=>optics(scene,cam,night,dome));
  else optics(scene,cam,night,dome);
}
let noticeTimer;
function notify(msg){
  clearTimeout(noticeTimer);
  $('tourTip').hidden=true;$('notice').textContent=msg;$('notice').hidden=false;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,3200);
}
function shoot(){
  if(!ready||$('photo').disabled)return;
  if(renderer.capabilities.maxTextureSize<3840){notify('Dieses Gerät unterstützt keine 4K-Aufnahme.');return}
  const sensor=camera.clone(),size=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio();
  $('photo').disabled=true;
  const title=(tour.active?stops[tour.spot]:views[active]).name;
  const label='Parkstadion-2001-'+title.replaceAll(' ','-')+(night?'-Abend':'-Tag')+'-4K.png';
  try{
    if(sensor.isPerspectiveCamera){sensor.clearViewOffset();sensor.aspect=16/9}
    else{sensor.right=sensor.top*16/9;sensor.left=-sensor.right}
    sensor.updateProjectionMatrix();sensor.updateMatrixWorld(true);
    renderer.setDrawingBufferSize(3840,2160,1);
    if(fans?.visible)audience.update(sensor,renderer.shadowMap.needsUpdate);
    drawView(sensor,loopTime);
    renderer.domElement.toBlob(blob=>{
      $('photo').disabled=false;
      if(!blob){notify('Die Aufnahme konnte nicht gespeichert werden.');return}
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=label;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),90000);
      notify('4K-Foto · 3.840 × 2.160 Pixel');
    },'image/png');
  }catch(e){$('photo').disabled=false;notify('Die Aufnahme konnte nicht gespeichert werden.')}
  finally{
    renderer.setDrawingBufferSize(size.x,size.y,ratio);requestDraw();
  }
}
function controls(){
  $('photo').onclick=shoot;
  audioAt=soundscape($('audio'),notify);
  $('audio').addEventListener('soundchange',requestDraw);

  layer('toggleRoof',/^Dach[ _]*\|/i);const named=/^Berger[ _]+Feld[ _]*\|/i;
  let hasSite=false;
  model.traverse(o=>{if(named.test(o.userData.name||o.name))hasSite=true});
  layer('toggleLand',/^(Umfeld|Berger[ _]+Feld)[ _]*\|/i,on=>{
    siteOn=on&&hasSite;foot.visible=!siteOn;siteFoot.visible=siteOn;
    if(!on&&views[active].area&&ready){if(tour?.active){active=0;clean=true;refitOrbit=true}else go(0)}
  });
  const sequence=views.map((v,i)=>i);
  if(hasSite){
    views.push({name:'Berger Feld',area:true,fov:32});
    sequence.splice(1,0,views.length-1);
  }
  $('siteHelp').hidden=!hasSite;
  $('fans').hidden=false;
  $('fans').disabled=!complete;
  $('motion').disabled=!complete;
  $('stream').onclick=()=>{if(requested)cancelView()};
  const quality=$('quality');
  if(textureBudget()||fullTextures){
    const link=new URL(location.href);
    if(fullTextures)link.searchParams.delete('texturen');
    else link.searchParams.set('texturen','4k');
    quality.querySelector('a').href=link.href;
    quality.querySelector('a').textContent=fullTextures?'Automatische Texturgröße verwenden':'Originaltexturen bis 4K öffnen';
    quality.hidden=false;
  }
  $('evening').onclick=()=>evening(!night);
  $('motion').onclick=()=>{playing=!playing;motionState()};
  $('tips').addEventListener('close',motionState);
  document.addEventListener('visibilitychange',motionState);
  $('weather').onclick=()=>weather($('weather').getAttribute('aria-pressed')!=='true');
  $('bannerHelp').hidden=$('toggleBanner').hidden;
  $('divider').hidden=$('toggleLand').hidden&&$('toggleRoof').hidden;
  for(const i of sequence){
    const b=document.createElement('button');b.textContent=views[i].name;
    b.dataset.view=i;
    b.title=views[i].area?'Gesamtes Berger Feld anzeigen (B)':views[i].name+' ('+(i+1)+')';
    if(views[i].area){
      b.className='areaView';
      b.innerHTML='<svg class="icon" aria-hidden="true"><use href="#site"/></svg>Berger Feld';
    }
    b.onclick=()=>go(i);
    if(!views[i].extra)$('parts').append(b);
  }
  tourCam=new T.PerspectiveCamera(60,width/height,.075,12000);
  tour=fixedView(renderer.domElement,tourCam,move,requestDraw);
  $('tour').onclick=toggleTour;
  const closeups=[12,10,11];
  $('blockView').onclick=()=>{
    if(!fans?.visible&&fans)$('fans').click();
    const cursor=tour.active?closeups.indexOf(tour.spot):-1;
    showSpot(closeups[(cursor+1)%closeups.length]);
  };
  const entrance=western;
  $('portalView').onclick=()=>{
    const cursor=tour.active?entrance.indexOf(tour.spot):-1;
    showSpot(entrance[(cursor+1)%entrance.length]);
  };

  stops.forEach((s,i)=>{
    const b=document.createElement('button');
    b.dataset.stop=i;b.textContent=s.name;
    b.title='Rundblick · '+s.name;
    b.onclick=()=>showSpot(i);
    $('parts').append(b);
  });
  const tourSequence=[0,1,2,3,4,5,6,7,8,...entrance,10,11,12];
  const menus=[sequence.map(i=>new Option(views[i].name,String(i))),
    tourSequence.map(i=>new Option(stops[i].name,String(i)))];
  const buttons=[new Map(),new Map()];
  for(const el of $('parts').children){
    const fixed='stop' in el.dataset;
    buttons[+fixed].set(+(fixed?el.dataset.stop:el.dataset.view),el);
    el.setAttribute('aria-pressed','false');
  }
  let fixedDock,pressed;
  refreshDock=()=>{
    const fixed=tour.active;
    if(fixedDock!==fixed){
      fixedDock=fixed;
      $('views').replaceChildren(...menus[+fixed]);
      for(const el of buttons[0].values())el.hidden=fixed;
      for(const el of buttons[1].values())el.hidden=!fixed;
      document.body.classList.toggle('tourOn',fixed);
      $('tour').setAttribute('aria-pressed',String(fixed));
      $('tour').title=fixed?'Rundblick verlassen (Esc)':'Rundblick auf Augenhöhe starten (R)';
      $('tour').querySelector('use').setAttribute('href',fixed?'#close':'#eye');
      $('dock').setAttribute('aria-label',fixed?'Standorte für den Rundblick':'Perspektiven');
      $('choose').querySelector('span').textContent=fixed?'Standort':'Perspektive';
      for(const [id,prefix] of [['prev','Vorherige'],['nextView','Nächste']]){
        $(id).title=fixed?prefix+'r Standort':prefix+' Ansicht';
        $(id).setAttribute('aria-label',$(id).title);
      }
    }
    const idx=fixed?tour.spot:active;
    const inBlock=fixed&&closeups.includes(idx);
    $('blockView').setAttribute('aria-pressed',String(inBlock));
    const west=fixed?entrance.indexOf(idx):-1;
    $('portalView').setAttribute('aria-pressed',String(west>=0));
    $('portalView').title=west<0?'Westportal ansehen (W)':'Weiter zu „'+stops[entrance[(west+1)%entrance.length]].name+'“ (W)';
    $('portalStep').textContent=west<0?'':(west+1)+'/'+entrance.length;
    $('blockView').title=inBlock?'Nächster Blick im Stehblock (N)':'Nahansicht der Nordkurve (N)';
    $('views').value=String(idx);
    $('compare').setAttribute('aria-pressed',String(!fixed&&!!views[active].extra));
    const button=buttons[+fixed].get(idx);
    if(pressed!==button){
      pressed?.setAttribute('aria-pressed','false');
      button?.setAttribute('aria-pressed','true');
      pressed=button;
    }
  };
  $('views').onchange=e=>{(tour.active?showSpot:go)(+e.target.value);e.target.blur()};
  const step=i=>{
    const current=tour.active?tourSequence:sequence;
    const item=tour.active?tour.spot:active;
    (tour.active?showSpot:go)(current[(current.indexOf(item)+i+current.length)%current.length]);
  };
  $('prev').onclick=()=>step(-1);$('nextView').onclick=()=>step(1);
  $('north').onclick=()=>go(views.findIndex(v=>v.plan));
  $('resetView').onclick=()=>go(0);
  $('closer').onclick=()=>magnify(1.28);
  $('further').onclick=()=>magnify(1/1.28);
  $('compare').onclick=()=>{$('tips').close();go(views.findIndex(v=>v.extra))};
  $('guide').onclick=()=>$('tips').showModal();
  $('tips').onclick=e=>{if(e.target===$('tips'))$('tips').close()};
  if(document.fullscreenEnabled){
    const fs=$('full');fs.hidden=false;
    fs.onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})};
    document.addEventListener('fullscreenchange',()=>{
      fs.querySelector('use').setAttribute('href',document.fullscreenElement?'#shrink':'#expand');
      fs.title=document.fullscreenElement?'Vollbild beenden':'Vollbild';
      fs.setAttribute('aria-label',fs.title);
    });
  }
  renderer.domElement.addEventListener('dblclick',focus);
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.tagName==='SELECT'||$('tips').open)return;
    if(e.key.toLowerCase()==='n'&&!e.repeat){$('blockView').click();return}
    if(e.key.toLowerCase()==='w'&&!e.repeat){$('portalView').click();return}
    if(e.key.toLowerCase()==='k'&&!e.repeat){shoot();return}
    if(e.key.toLowerCase()==='t'&&fans?.visible&&!e.repeat){$('audio').click();return}
    if(e.key.toLowerCase()==='l'&&!e.repeat){$('evening').click();return}
    if(e.key.toLowerCase()==='p'&&fans?.visible&&!e.repeat){$('motion').click();return}
    if(e.key.toLowerCase()==='f'&&fans&&!e.repeat){$('fans').click();return}
    if(e.key.toLowerCase()==='r'&&!e.repeat){toggleTour();return}
    if(tour.active&&e.key==='Escape'){leaveTour();return}
    if(tour.active&&tour.key(e.key)){e.preventDefault();return}
    if(/^[0-9]$/.test(e.key))go(Math.max(+e.key-1,0));
    if(hasSite&&e.key.toLowerCase()==='b')go(views.findIndex(v=>v.area));
    if(e.key==='+'||e.key==='=')magnify(1.2);
    if(e.key==='-')magnify(1/1.2);
  });
  window.addEventListener('resize',fit);
  renderer.domElement.addEventListener('webglcontextrestored',()=>{
    renderer.shadowMap.needsUpdate=true;requestDraw();
  });
}

let fans,audience;
const banners=[];
function prepare(node){
  node.traverse(o=>{
    if(o.isLight)o.visible=false;
    if(!o.isMesh)return;
    o.castShadow=true;o.receiveShadow=true;
    for(const m of [o.material].flat()){
      if(m.map)m.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      if(m.alphaTest>0 && /Laubwerk|Zweigspitzen/i.test(m.name)){
        m.side=T.DoubleSide;m.shadowSide=T.DoubleSide;m.alphaToCoverage=true;
      }
    }
  });
}
function seatAudience(root){
  fans=root;
  prepare(fans);
  model.traverse(o=>{if(/^Spieltag/i.test(o.userData.name||o.name))banners.push(o)});
  audience=spectators(fans,mobile?model:null);
  const count=audience.count;
  if(mobile&&count===62004)west=westCover(model);
  $('fans').hidden=false;$('fans').disabled=false;
  $('fansHelp').hidden=false;
  $('peopleCount').textContent=count.toLocaleString('de-DE');
  $('fans').title=count.toLocaleString('de-DE')+' Fans ein- oder ausblenden (F)';
  $('fans').onclick=()=>{
    fans.visible=!fans.visible;
    for(const o of banners)o.visible=fans.visible;
    const cloth=$('toggleBanner');
    if(!cloth.hidden && (cloth.getAttribute('aria-pressed')==='true')===fans.visible)cloth.click();
    if(tour.active)tour.raise(fans.visible);
    $('fans').setAttribute('aria-pressed',String(fans.visible));motionState();
    renderer.shadowMap.needsUpdate=true;requestDraw();
  };
  model.add(fans);
  layer('toggleBanner',/^Abschiedsgruß/i);
  $('bannerHelp').hidden=$('toggleBanner').hidden;
  if(!$('toggleBanner').hidden)$('toggleBanner').click();
}
// Warm only the shader families that the entrance often cannot see.
// Work in small idle slices. This never changes the active camera, draws
// hidden geometry or waits on a compiler before accepting user input.
function prepareViews(){
  const todo=new Map(),mode=night;
  scene.traverse(mesh=>{
    const a=mesh.geometry?.attributes;
    if(!a)return;
    const material=mesh.material;
    if(mesh.isInstancedMesh)todo.set(a._arm?(a._local?'near':'far'):'goal',mesh);
    else if(a.root)todo.set('grass',mesh);
    else if(/Genähter Fahnenstoff|Anzeigematrix|Schalterglas/.test(material?.name))
      todo.set(material.name,mesh);
    if(a.surfaceId){
      const m=mesh.material[0];
      if(!renderer.properties.get(m).currentProgram)
        todo.set(m.customProgramCacheKey()+'/'+m.side+'/'+!!m.map,mesh);
    }
  });
  const pending=[...todo.values()].filter(mesh=>{
    const m=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    return !renderer.properties.get(m).currentProgram;
  });
  function schedule(){
    if(!pending.length)return;
    if(window.requestIdleCallback)requestIdleCallback(warm,{timeout:160});
    else setTimeout(warm,32);
  }
  function warm(){
    if(night!==mode||document.hidden||renderer.getContext().isContextLost())return;
    if(!renderer.shadowMap.needsUpdate){
      const mesh=pending.shift();
      const m=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
      if(!renderer.properties.get(m).currentProgram){
        if(m.map)renderer.initTexture(m.map);
        renderer.compileAsync(mesh,camera,scene).catch(()=>{});
      }
    }
    schedule();
  }
  schedule();
}
async function load(){
  const link=location.hash.toLowerCase(),startInside=['#nordkurve','#stehplatz-nord','#stadion'].includes(link);
  init();
  const data=await downloadEntrance(textureLimit,startInside);
  model=data.model;prepare(model);
  scene.add(model);model.updateMatrixWorld(true);
  reflection=courtyard({model,renderer,scene,dome,mobile,currentFans:()=>fans});
  lights=stadiumLights({scene,renderer,model,sun,sky,fill,dome,mobile});
  controls();
  evening(!['#tag','#autos','#foyer','#schranke','#eingang'].includes(link));
  motionState();
  if(!startInside){
    $('progress').value=.97;
    ready=true;go(0,true);
    showSpot(({'#autos':13,'#eingang':15,'#foyer':17,'#schranke':18})[link]??9);
    document.body.dataset.ready='west';
    await nextFrame();
    await nextFrame();
  }
  const [inside,root]=await data.fill();
  for(const node of inside){prepare(node);model.add(node)}
  lights.include(inside);
  seatAudience(root);
  model.updateMatrixWorld(true);
  fieldFx=fieldDetail({scene,renderer,model,mobile});
  flags=wavingFlags(model);fibres(model);
  pulse=cheer(fans);air=localAir(scene,renderer,fans);
  if(mobile){
    // All GLB transforms are fixed. Flags animate their vertex buffers,
    // fans their instance data. Lights and the camera remain independent.
    model.traverse(o=>{o.matrixAutoUpdate=false});
    scene.matrixAutoUpdate=false;
    drawVisible=staticView(model,fans,west);
    drawOverview=overview(scene,model,fans);
  }
  complete=true;ready=true;renderer.shadowMap.needsUpdate=true;
  motionState();
  $('stream').hidden=true;
  if(startInside){
    fit();
    go(0);
    if(link==='#nordkurve')showSpot(12);
    if(link==='#stehplatz-nord')showSpot(0);
  }else if(requested){
    const action=requested;cancelView();action();
  }
  requestDraw();
  await nextFrame();
  document.body.dataset.ready='full';
  window.dispatchEvent(new Event('parkstadion:ready'));
  if(mobile)requestAnimationFrame(prepareViews);
}
load().catch(e=>{
  console.error(e);
  if($('loading').hidden){
    const retry=$('stream');
    retry.hidden=false;retry.dataset.waiting='true';
    $('streamLabel').textContent='Laden unterbrochen';
    $('streamRate').textContent='Neu laden';
    retry.title='Download erneut starten';
    retry.onclick=()=>location.reload();
    return;
  }
  window.parkFailure(e.isTransfer?e.message:/webgl|context/i.test(e.message)?
    'Für die 3D-Ansicht wird WebGL 2 benötigt. Bitte verwende einen aktuellen Browser mit aktivierter Hardwarebeschleunigung.':
    'Das Modell konnte nicht geöffnet werden. Schließe bei Bedarf andere Tabs und versuche es erneut.');
});
