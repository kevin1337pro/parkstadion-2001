import * as T from 'three';
const V=(...v)=>new T.Vector3(...v);
const east=V(.962,0,.273),south=V(-.273,0,.962);
const location=(u,v,h)=>east.clone().multiplyScalar((u-279)*1.5).addScaledVector(south,(v-219.6)*1.5).setY(h);
const midpoint=location(240,360,3), lightVector=V(170,184,205);
const bounds=[];
for(const u of [0,480])for(const v of [0,720])for(const h of [-5,22])bounds.push(location(u,v,h));
for(const side of [-1,1])bounds.push(V(-58,87,98*side),V(77,87,84*side));
for(const v of [440,655])for(const u of [165,370])bounds.push(location(u,v,68));
export function panorama(camera,ctl,usable){
  const [fh,fw]=usable,aspect=camera.aspect;
  const portrait=aspect<1;
  const tilt=portrait?1.57:T.MathUtils.clamp(1.48-.31*aspect,.67,1.12);
  const dir=east.clone().multiplyScalar(portrait?.082:1).addScaledVector(south,portrait?1:.168).setY(tilt).normalize();
  const axis=V().crossVectors(V(0,1,0),dir).normalize();
  const up=V().crossVectors(dir,axis);
  const k=Math.tan(T.MathUtils.degToRad(camera.fov)*.5);
  const focus=midpoint.clone();
  let d=0;
  // Fit the projected corners, balancing near and far edges around the image center.
  for(let i=0;i<6;i++){
    const pts=bounds.map(world=>{
      const q=world.clone().sub(focus);
      return [q.dot(axis),q.dot(up),q.dot(dir)];
    });
    d=Math.max(...pts.map(([x,y,z])=>z+Math.max(Math.abs(x)/(fw*aspect),Math.abs(y)/fh)/k));
    if(i===5)break;
    const px=pts.map(([x,y,z])=>x*d/(d-z));
    const py=pts.map(([x,y,z])=>y*d/(d-z));
    focus.addScaledVector(axis,(Math.min(...px)+Math.max(...px))/2);
    focus.addScaledVector(up,(Math.min(...py)+Math.max(...py))/2);
    focus.addScaledVector(dir,(midpoint.y-focus.y)/dir.y);
  }
  ctl.target.copy(focus);
  camera.position.copy(focus).addScaledVector(dir,d*1.022);
}
export function footprint(){
  const c=document.createElement('canvas');
  c.width=396;c.height=576;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#182a3e';ctx.shadowColor='rgba(25,41,57,.48)';ctx.shadowBlur=15;
  ctx.fillRect(18,18,360,540);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  const pad=new T.Mesh(new T.PlaneGeometry(792,1152),new T.MeshBasicMaterial({map:texture,transparent:true,opacity:.65,toneMapped:false,depthWrite:false}));
  pad.rotation.set(-Math.PI/2,-Math.atan2(.273,.962),0,'YXZ');
  pad.position.set(midpoint.x-4,-5.24,midpoint.z-4);
  return pad;
}
export function updateShadows(sun,far,mobile){
  const sh=sun.shadow;
  if(far){
    sun.target.position.copy(midpoint);
    sun.position.copy(midpoint).addScaledVector(lightVector,3.8);
    Object.assign(sh.camera,{left:-699,right:699,top:619,bottom:-619,near:250,far:2130});
    sh.normalBias=mobile?.51:.26;sh.bias=mobile?-.00042:-.000225;sh.radius=1.12;
  }else{
    sun.target.position.set(0,0,0);sun.position.copy(lightVector);
    Object.assign(sh.camera,{left:-188,right:188,bottom:-182,top:209,near:55,far:590});
    sh.normalBias=mobile?.135:.076;sh.bias=mobile?-.0004:-.00022;sh.radius=1.35;
  }
  sh.camera.updateProjectionMatrix();
}
