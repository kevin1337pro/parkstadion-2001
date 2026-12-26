import {Vector3,Matrix4,Frustum,DynamicDrawUsage} from 'three';

// Preserve the original transforms once. The two visible streams reuse the
// GPU buffers, including any optional per-instance color attributes.
function stream(mesh) {
  mesh.computeBoundingSphere();
  const attrs=[mesh.instanceMatrix,mesh.instanceColor].filter(Boolean).map(attr=>{
    attr.setUsage(DynamicDrawUsage);
    const original=attr.array.slice();
    return {attr,original};
  });
  let before=null;
  return (selected,n)=>{
    const unchanged=before&&before.length===n&&before.every((value,i)=>value===selected[i]);
    if(unchanged)return;
    before=selected.slice(0,n);
    mesh.count=n;mesh.visible=n>0;
    if(!n)return;
    for(const {attr,original} of attrs){
      const size=attr.itemSize;
      for(let i=0;i<n;++i){
        const src=selected[i]*size,at=i*size;
        for(let j=0;j<size;++j)attr.array[at+j]=original[src+j];
      }
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,n*size);
      attr.needsUpdate=true;
    }
  };
}
export function spectators(root){
  root.updateMatrixWorld(true);
  const groups=new Map();
  root.traverse(node=>{
    if(!node.isInstancedMesh)return;
    let match;
    for(let o=node;o&&!match;o=o.parent)match=/^(Detail|Ferne)[_ ]?(\d+)/i.exec(o.userData.name||o.name);
    const key=match?match[2]:node.uuid;
    const type=match&&match[1].toLowerCase()==='detail'?'near':'far';
    if(!groups.has(key))groups.set(key,{near:[],far:[]});
    groups.get(key)[type].push(node);
  });
  const updates=[];
  const point=new Vector3(),clip=new Matrix4(),frustum=new Frustum();
  let count=0;
  for(const [id,pair] of groups){
    const base=pair.near[0]||pair.far[0],n=base.count;
    if([...pair.near,...pair.far].some(o=>o.count!==n))throw new Error('Unterschiedliche Anzahl bei Zuschauergruppe '+id);
    count+=n;
    const near=pair.near.map(stream),far=pair.far.map(stream);
    const loc=new Float32Array(3*n),p=new Vector3();
    const detail=new Uint32Array(n),distance=new Uint32Array(n);
    for(let i=0;i<n;++i){
      p.fromArray(base.instanceMatrix.array,16*i+12).applyMatrix4(base.matrixWorld).toArray(loc,3*i);
    }
    updates.push((eye,cutoff,cull)=>{
      let a=0,b=0;
      for(let i=0;i<n;++i){
        // Preserve the full set of shadow casters on shadow-map refreshes.
        if(cull){
          point.fromArray(loc,3*i);point.y+=.9;
          let visible=true;
          for(let j=0;j<6;j++){
            if(frustum.planes[j].distanceToPoint(point)<-1.8){visible=false;break}
          }
          if(!visible)continue;
        }
        const dx=loc[3*i]-eye.x,dy=loc[3*i+1]-eye.y,dz=loc[3*i+2]-eye.z;
        const horizontal=dx*dx+dz*dz;
        if(horizontal<1.15*1.15&&Math.abs(dy)<3)continue;
        if(!far.length||(near.length&&horizontal+dy*dy<cutoff))detail[a++]=i;
        else distance[b++]=i;
      }
      for(const sink of near)sink(detail,a);
      for(const sink of far)sink(distance,b);
    });
  }
  let last=new Vector3(1e8,1e8,1e8),wasClipped=null;
  const prev=new Matrix4();let refresh;
  return {count,update(camera,refreshShadow){
    camera.updateMatrixWorld();
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(prev.equals(clip)&&refresh===refreshShadow)return;
    prev.copy(clip);refresh=refreshShadow;
    const eye=camera.position;
    const cull=eye.y<170&&!refreshShadow;
    if(!cull&&wasClipped===false&&(eye.y>170&&last.y>170||last.distanceToSquared(eye)<.000001))return;
    if(cull){
      camera.updateMatrixWorld();
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(clip);
    }
    wasClipped=cull;
    last.copy(eye);
    for(const fn of updates)fn(eye,17*17,cull);
  }};
}
