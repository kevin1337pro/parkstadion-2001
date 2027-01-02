import {roofCover,farReach} from './roof.js';
import {Vector3,Matrix4,Frustum,DynamicDrawUsage} from 'three';

function dirty(attr,lo,hi) {
  const size=attr.itemSize;
  let start=lo*size,end=hi*size;
  // A prior update may not have reached the GPU yet (e.g. a culled batch).
  for(const r of attr.updateRanges){
    start=Math.min(start,r.start);end=Math.max(end,r.start+r.count);
  }
  attr.clearUpdateRanges();
  attr.addUpdateRange(start,end-start);
  attr.needsUpdate=true;
}

// Keep each visible list dense by moving the last member into a vacated slot.
// Only changed slots are copied. Removing the last instance merely lowers count.
function stream(meshes,n,full) {
  const ids=new Uint32Array(n),slot=new Uint32Array(n),channels=[];
  for(let i=0;i<n;i++)slot[i]=ids[i]=i;
  for(const mesh of meshes){
    mesh.computeBoundingSphere();
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
      if(!attr)continue;
      attr.setUsage(DynamicDrawUsage);
      channels.push({attr,original:attr.array.slice()});
    }
  }
  // A camera jump can move a seat through several slots before dropping it.
  // Only copy the final occupants of slots still inside the visible prefix.
  const bits=new Uint32Array((n+31)>>5);
  function flush({attr,original},lo,end){
    const size=attr.itemSize,dst=attr.array;
    let split=end-lo>=96&&!attr.updateRanges.length;
    let first=lo,last=lo;
    for(let word=lo>>5;word<=(end-1)>>5;word++){
      let rest=bits[word];
      while(rest){
        const i=(word<<5)+31-Math.clz32(rest&-rest);
        if(i>=end)break;
        for(let j=0,p=i*size,q=ids[i]*size;j<size;j++)dst[p+j]=original[q+j];
        // Merge neighbouring writes and cap the number of GPU uploads.
        if(i-last>63&&split){
          if(attr.updateRanges.length>=5)split=false;
          else{attr.addUpdateRange(first*size,(last-first+1)*size);first=i}
        }
        last=i;rest&=rest-1;
      }
    }
    if(!split){dirty(attr,lo,end);return}
    attr.addUpdateRange(first*size,(last-first+1)*size);attr.needsUpdate=true;
  }
  let count=full?n:0,lo=n,hi=0,previous=-1;
  function write(at,id){
    bits[at>>5]|=1<<(at&31);
    ids[at]=id;slot[id]=at;
    if(at<lo)lo=at;
    if(at>=hi)hi=at+1;
  }
  return {
    original:channels[0].original,
    add(id){write(count++,id)},
    remove(id){
      const at=slot[id];
      if(at!==--count)write(at,ids[count]);
    },
    finish(){
      if(previous===count&&hi===0)return;
      previous=count;
      for(const m of meshes){m.count=count;m.visible=count>0}
      if(lo<count&&hi>lo){
        const end=Math.min(hi,count);
        for(const channel of channels)flush(channel,lo,end);
      }
      bits.fill(0);lo=n;hi=0;
    }
  };
}

// The near mesh has a quadratic displacement p + u*(a + (1-u)*b).
// Include its interior extrema, not just the three sampled key poses.
// Extra travel follows the motion bounds in people.js for every possible
// seat, including the independent hand, scarf, head and expression tracks.
function envelope(mesh,matrix){
  if(!mesh||!mesh.matrixWorld.equals(identity))return null;
  const {position:p,_local:l,_arm:a,_bend:b}=mesh.geometry.attributes;
  if(!p||!l||!a||!b)return null;
  // Bound torso, head, each arm and scarf separately on the same plane.
  const groups=Array.from({length:5},()=>({min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}));
  const length=(x,y,z)=>Math.sqrt(x*x+y*y+z*z);
  for(let i=0;i<p.count;i++){
    let pad=0;
    const part=l.getW(i)%32;
    const type=part>=10?1:part===4||part===6?2:part===5||part===7?3:part===9?4:0;
    const {min,max}=groups[type];
    if(part>9.5){
      const x=Math.abs(l.getX(i)),y=Math.abs(l.getY(i)),z=Math.abs(l.getZ(i));
      const lid=part===15?((y<=.014?y*1.065:0)+.0011):0;
      const mouth=part===12?Math.abs(l.getY(i)+.0675)*.49:0;
      const stretch=length(.17*x+.0015,.065*y+.0036+lid+mouth,.065*z+.0012);
      // The combined angular travel of both head rotations is <= .412 rad.
      pad=stretch+.413*(length(x,y,z)+stretch);
    }
    for(let j=0;j<3;j++){
      const origin=p.getComponent(i,j),end=a.getComponent(i,j),bend=b.getComponent(i,j);
      const t=bend?(end+bend)/(2*bend):0;
      const mid=t>0&&t<1?t*(end+(1-t)*bend):0;
      min[j]=Math.min(min[j],origin+Math.min(0,end,mid)-pad);
      max[j]=Math.max(max[j],origin+Math.max(0,end,mid)+pad);
    }
  }
  // Body sway .041, lean [-.016,.034], jump .064, breathing .0063,
  // scarf travel .0195/.014. Include a small tolerance for GPU arithmetic.
  return {matrix,groups:groups.filter(g=>isFinite(g.min[0])).map(({min,max})=>({
    x0:min[0]-.047,x1:max[0]+.047,y0:min[1]-.032,y1:max[1]+.096,
    z0:min[2]-.036,z1:max[2]+.054
  }))};
}
const identity=new Matrix4();
// Transform each plane into the original seat's local space. The support
// point is the furthest reachable corner towards the visible half-space.
function outside(box,index,v,distance){
  const m=box.matrix,k=index*16;
  const x=m[k]*v.x+m[k+1]*v.y+m[k+2]*v.z;
  const y=m[k+4]*v.x+m[k+5]*v.y+m[k+6]*v.z;
  const z=m[k+8]*v.x+m[k+9]*v.y+m[k+10]*v.z;
  for(let j=0;j<box.groups.length;j++){
    const b=box.groups[j];
    if(distance+x*(x<0?b.x0:b.x1)+y*(y<0?b.y0:b.y1)+z*(z<0?b.z0:b.z1)>=-.001)return false;
  }
  return true;
}

const detailRadius=17;
const MARGIN=1.8,SWITCH=detailRadius*detailRadius,PERSON=1.15*1.15;

// Classify a whole spatial cell first. Only cells straddling a boundary
// need the exact per-seat tests. Interior cells keep their existing slots.
function classify(cell,planes,eye){
  const dx=cell.x-eye.x,dy=cell.y-eye.y,dz=cell.z-eye.z;
  let fringe=0;
  if(planes){
    for(let j=0;j<6;j++){
      const p=planes[j],v=p.normal;
      const dist=v.x*cell.x+v.y*(cell.y+.9)+v.z*cell.z+p.constant+MARGIN;
      const span=Math.abs(v.x)*cell.rx+Math.abs(v.y)*cell.ry+Math.abs(v.z)*cell.rz+1e-6;
      if(dist < -span)return 0;
      if(dist<span+MARGIN)fringe|=1<<j;
    }
  }
  // Most cells cross at most one plane. All other planes were already
  // proved to contain the centres of every seat in this cell.
  cell.fringe=fringe;
  if(fringe)return -1;
  const ax=Math.abs(dx),ay=Math.abs(dy),az=Math.abs(dz);
  const x=Math.max(0,ax-cell.rx),y=Math.max(0,ay-cell.ry),z=Math.max(0,az-cell.rz);
  if(x*x+z*z+y*y>SWITCH+1e-6)return 2;
  if(x*x+z*z<PERSON+1e-6&&y<3.000001)return -1;
  const u=ax+cell.rx,v=ay+cell.ry,w=az+cell.rz;
  return u*u+v*v+w*w<SWITCH-1e-6?1:-1;
}

// The diameter of the near field always fits inside three adjacent cells.
// Each seat contributes to all nine possible 3 x 3 windows containing it.
// Hash collisions can only overestimate the storage needed for a pose.
const capacities=new WeakMap();
export const poseCapacity=mesh=>capacities.get(mesh)??mesh.instanceMatrix.count;
function boundPoses(mesh,bins){
  if(!mesh.matrixWorld.equals(identity))return;
  bins.fill(0);
  const a=mesh.instanceMatrix.array,step=detailRadius+.1;
  let high=0;
  for(let i=12;i<a.length;i+=16){
    const x=Math.floor(a[i]/step),z=Math.floor(a[i+2]/step);
    for(let j=0;j<3;j++)for(let k=0;k<3;k++){
      const count=++bins[((x+j)&31)+32*((z+k)&31)];
      if(count>high)high=count;
    }
  }
  capacities.set(mesh,high);
}

export function spectators(root,model){
  const roof=roofCover(model);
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
  const point=new Vector3(),clip=new Matrix4(),prev=new Matrix4(),frustum=new Frustum();
  const buckets=new Map(),layers=[],bins=new Uint32Array(32*32);
  let count=0;
  for(const [id,pair] of groups){
    const base=pair.near[0]||pair.far[0],n=base.count;
    if([...pair.near,...pair.far].some(o=>o.count!==n))throw new Error('Unterschiedliche Anzahl bei Zuschauergruppe '+id);
    count+=n;
    if(pair.near.length===1&&pair.far.length)boundPoses(base,bins);
    const initial=pair.far.length?2:1;
    const near=pair.near.length?stream(pair.near,n,initial===1):null;
    const far=pair.far.length?stream(pair.far,n,initial===2):null;
    layers.push({near,far,box:pair.near.length===1?envelope(pair.near[0],near.original):null});
    for(let i=0;i<n;i++){
      point.fromArray(base.instanceMatrix.array,16*i+12).applyMatrix4(base.matrixWorld);
      const x=Math.fround(point.x),y=Math.fround(point.y),z=Math.fround(point.z);
      const key=Math.floor(x/8)+','+Math.floor(y/6)+','+Math.floor(z/8);
      let bucket=buckets.get(key);
      if(!bucket){bucket=[];buckets.set(key,bucket)}
      bucket.push(x,y,z,layers.length-1,i,initial);
    }
  }
  // Store physically adjacent seats next to each other even though the
  // imported batches are arranged by clothing and pose across the stadium.
  const positions=new Float32Array(count*3),cells=[],layer=new Uint32Array(count),
        index=new Uint32Array(count),state=new Uint8Array(count);
  let at=0;
  for(const bucket of buckets.values()){
    const start=at;
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let j=0;j<bucket.length;j+=6,at++){
      const x=bucket[j],y=bucket[j+1],z=bucket[j+2];
      x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
      x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);
      positions[3*at]=x;positions[3*at+1]=y;positions[3*at+2]=z;
      layer[at]=bucket[j+3];index[at]=bucket[j+4];state[at]=bucket[j+5];
    }
    cells.push({start,end:at,prior:-1,fringe:0,x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2,
      rx:(x1-x0)/2,ry:(y1-y0)/2,rz:(z1-z0)/2});
  }
  buckets.clear();
  const reach=new Float64Array(6);
  let refresh=null,covered=false;
  return {count,update(camera,refreshShadow,overview=false){
    camera.updateMatrixWorld();
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const test=!!(overview&&!refreshShadow&&roof?.begin(camera));
    if(prev.equals(clip)&&refresh===refreshShadow&&covered===test)return;
    covered=test;
    prev.copy(clip);refresh=refreshShadow;
    const eye=camera.position;
    // Keep every original caster for shadow rebuilds, including behind us.
    const planes=!refreshShadow?frustum.setFromProjectionMatrix(clip).planes:null;
    if(planes)for(let j=0;j<6;j++)reach[j]=count===62004?farReach(planes[j].normal):MARGIN;
    const pos=positions;
    for(let h=0;h<cells.length;h++){
      const cell=cells[h];
      const base=classify(cell,planes,eye);
      let kind=base;
      if(test&&kind!==0){const occluded=roof.cell(cell);if(occluded!==2)kind=occluded}
      if(kind!==-1&&cell.prior===kind)continue;
      cell.prior=kind;
      for(let i=cell.start;i<cell.end;i++){
        let next=kind===-1?base:kind;
        if(next===-1){
          const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2];
          const dx=x-eye.x,dy=y-eye.y,dz=z-eye.z,r=dx*dx+dz*dz;
          next=r<PERSON&&Math.abs(dy)<3?0:r+dy*dy<SWITCH?1:2;
          if(next&&planes)for(let bits=cell.fringe;bits;bits&=bits-1){
            const j=31-Math.clz32(bits&-bits);
            const p=planes[j],v=p.normal;
            const d=v.x*x+v.y*(y+.9)+v.z*z+p.constant;
            if(d < -(next===2?reach[j]:MARGIN)){next=0;break}
            if(next===1&&d<0){
              const box=layers[layer[i]].box;
              if(box&&outside(box,index[i],v,d-v.y*.9)){next=0;break}
            }
          }
        }
        if(test&&kind===-1&&next===2&&roof.hidden(pos[3*i],pos[3*i+1],pos[3*i+2]))next=0;
        const old=state[i];
        if(next===old)continue;
        const batch=layers[layer[i]];
        if(next===1&&!batch.near)next=2;
        if(next===2&&!batch.far)next=1;
        if(next===old)continue;
        const seat=index[i];
        if(old===1)batch.near.remove(seat);
        else if(old===2)batch.far.remove(seat);
        if(next===1)batch.near.add(seat);
        else if(next===2)batch.far.add(seat);
        state[i]=next;
      }
    }
    for(const batch of layers){batch.near?.finish();batch.far?.finish()}
  }};
}
