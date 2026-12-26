import {MathUtils,Vector3} from 'three';
import {stops} from './stops.js';
const {clamp,degToRad,radToDeg}=MathUtils;
const v=([x,y,z])=>new Vector3(x,z,-y);
const limit=degToRad(87);
const keyStep={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[1,0],ArrowRight:[-1,0]};

export function fixedView(canvas,camera,move,draw){
  const fingers=new Map();
  let active=false,spot=0,pitch=0,yaw=0;
  function orient(){
    pitch=clamp(pitch,-limit,limit);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    draw();
  }
  function fit(){
    camera.aspect=innerWidth/innerHeight;
    const anchorFov=stops[spot].fov||60;
    camera.fov=clamp(2*radToDeg(Math.atan(Math.tan(degToRad(anchorFov*.5))*1.78/camera.aspect)),42,86);
    zoom(1);
  }
  function aim(direction){
    pitch=Math.asin(clamp(direction.y,-1,1));
    yaw=Math.atan2(-direction.x,-direction.z);
    orient();
  }
  function go(index){
    spot=index;
    fingers.clear();
    active=true;
    const s=stops[index];
    camera.position.copy(v(s.eye));
    camera.fov=clamp(2*radToDeg(Math.atan(Math.tan(degToRad((s.fov||60)*.5))*1.78/camera.aspect)),42,86);
    camera.zoom=1;
    fit();
    aim(v(s.aim).sub(camera.position).normalize());
  }
  function zoom(k){
    const lower=Math.max(.56,Math.tan(degToRad(camera.fov/2))/Math.tan(degToRad(53)));
    camera.zoom=clamp(camera.zoom*k,lower,8);
    camera.updateProjectionMatrix();draw();
  }
  function key(k){
    if(!Object.hasOwn(keyStep,k))return false;
    const [dx,dy]=keyStep[k];
    yaw+=dx*.107/camera.zoom;
    pitch+=dy*.107/camera.zoom;
    move();orient();
    return true;
  }
  function lookAt(e){
    const p=new Vector3(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2,0);
    aim(p.unproject(camera).sub(camera.position).normalize());
    zoom(camera.zoom<3?1.7:1/camera.zoom);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button!==0||fingers.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  });
  const lift=e=>fingers.delete(e.pointerId);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,lift);
  canvas.addEventListener('pointermove',e=>{
    if(!active||!fingers.has(e.pointerId))return;
    const a=fingers.get(e.pointerId),x=e.clientX,y=e.clientY;
    if(x===a.x&&y===a.y)return;
    move();
    if(fingers.size>1){
      const b=[...fingers.values()].find(p=>p!==a);
      const old=Math.hypot(a.x-b.x,a.y-b.y),next=Math.hypot(x-b.x,y-b.y);
      if(old>8&&next>8)zoom(next/old);
    }else{
      const k=2*Math.tan(degToRad(camera.fov/2))/(camera.zoom*innerHeight);
      yaw+=(x-a.x)*k;
      pitch+=(y-a.y)*k;
      orient();
    }
    a.x=x;a.y=y;
  });
  canvas.addEventListener('wheel',e=>{
    if(!active)return;
    e.preventDefault();
    const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?200:1);
    move();zoom(Math.exp(clamp(-dy*(e.ctrlKey?.009:.0016),-.54,.54)));
  },{passive:false});
  function raise(crowded){
    const {eye,empty}=stops[spot],level=eye[2];
    camera.position.y=empty!=null?(crowded?level:empty):level+(crowded&&level>3?.35:0);
    draw();
  }
  return {go,zoom,fit,key,lookAt,raise,leave(){active=false;fingers.clear()},
    get active(){return active},get spot(){return spot},get yaw(){return yaw}};
}
