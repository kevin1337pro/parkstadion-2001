import {westBox} from './west.js';
import {Box3,Frustum,Matrix4,Vector3} from 'three';

// The exported trees and railings often wrap right around the stadium in
// one primitive. Split its *index interval*, never its vertices or faces.
// Neighbouring runs use one draw call. Short gaps are cheaper to draw.
function runs(mesh) {
  const geo=mesh.geometry,indices=geo.index?.array;
  if(!indices||indices.length<24000||geo.groups.length||Array.isArray(mesh.material))return;
  const pos=geo.attributes.position,p=new Vector3(),chunks=[],step=3*384;
  for(let start=0;start<indices.length;start+=step){
    const end=Math.min(start+step,indices.length),box=new Box3();
    for(let i=start;i<end;i++)box.expandByPoint(p.fromBufferAttribute(pos,indices[i]));
    box.applyMatrix4(mesh.matrixWorld).expandByScalar(.05);
    chunks.push({start,end,box,west:westBox(box)});
  }
  const whole=geo.groups,groups=[],pool=[],array=[mesh.material];
  let original;
  return {
    select(frustum,masked){
      let last=null;
      groups.length=0;
      for(const part of chunks){
        if((masked&&part.west)||!frustum.intersectsBox(part.box))continue;
        if(!last||part.start-last.start-last.count>step*3){
          last=pool[groups.length]??={materialIndex:0,start:0,count:0};
          last.start=part.start;groups.push(last);
        }
        last.count=part.end-last.start;
      }
      return groups.length===0;
    },
    apply(){
      original=mesh.material;
      array[0]=original;mesh.material=array;geo.groups=groups;
    },
    restore(){mesh.material=original;geo.groups=whole}
  };
}

// A narrow wall can have a very large bounding sphere. Test its tighter
// world box once per camera change. Keep fitted geometry out of this pass
// if it can deform, and leave the full scene intact for all other cameras.
export function staticView(model,fans){
  const clip=new Matrix4(),prior=new Matrix4(),frustum=new Frustum();
  const items=[],hidden=[],active=[],ranges=[];
  for(const node of model.children){
    if(node===fans||/^Spieltag/.test(node.userData.name||node.name))continue;
    node.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.children.length)return;
      const geo=mesh.geometry;
      if(!geo.boundingBox)geo.computeBoundingBox();
      const box=geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(.05);
      const pieces=/^(Umfeld|Betonoval|Stadionwall)/.test(node.userData.name||node.name)?runs(mesh):null;
      const west=!/^Eckfahnen/.test(mesh.userData.name||mesh.name)&&westBox(box);
      items.push({mesh,box,pieces,west});
      mesh.matrixAutoUpdate=false;
    });
  }
  let priorMask=false;
  return (cam,draw,masked=false)=>{
    cam.updateMatrixWorld();
    clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    if(priorMask!==masked||!prior.equals(clip)){
      priorMask=masked;
      prior.copy(clip);
      frustum.setFromProjectionMatrix(clip);
      hidden.length=ranges.length=0;
      for(const {mesh,box,pieces,west} of items){
        if((masked&&west)||!frustum.intersectsBox(box)||pieces?.select(frustum,masked))hidden.push(mesh);
        else if(pieces)ranges.push(pieces);
      }
    }
    // Restore immediately so that ray picking, light changes, shadow maps
    // and the six courtyard reflection views always see the original model.
    for(const mesh of hidden)if(mesh.visible){mesh.visible=false;active.push(mesh)}
    for(const parts of ranges)parts.apply();
    try{draw()}
    finally{
      for(const parts of ranges)parts.restore();
      for(const mesh of active)mesh.visible=true;
      active.length=0;
    }
  };
}
