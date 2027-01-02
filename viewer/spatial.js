import {Box3,BufferAttribute,Vector3} from 'three';
import {westBox} from './west.js';

// Preserve the order of every pair with potentially overlapping bounds.
// The chain of previous fragments through a spatial bin forms a dependency.
// Propagating the minimum angular key backwards makes the final stable sort
// monotone on every such chain. Every pass uses the same immutable index.
export function spatialRuns(mesh,far){
  const geo=mesh.geometry,source=geo.index,p=geo.attributes.position,m=mesh.material;
  if(!source||source.count<12000||geo.groups.length||Array.isArray(m)||m.transparent||!m.depthWrite||
     p.isInterleavedBufferAttribute||p.itemSize!==3||p.normalized||
     geo.drawRange.start||geo.drawRange.count<source.count)return;
  const ix=source.array,v=p.array,world=mesh.matrixWorld;
  const span=far?28:17,bin=far?12:8;
  const fragments=[],heads=new Map(),point=new Vector3(),tmp=new Box3();
  let end=ix.length;
  while(end>0){
    let start=end;
    tmp.makeEmpty();
    const {min,max}=tmp;
    while(start>0){
      const k=Math.max(0,start-6);
      let x0=min.x,x1=max.x,z0=min.z,z1=max.z,y0=min.y,y1=max.y;
      for(let j=k;j<start;j++){
        const a=ix[j]*3,x=v[a],y=v[a+1],z=v[a+2];
        if(x<x0)x0=x;if(x>x1)x1=x;if(z<z0)z0=z;if(z>z1)z1=z;if(y<y0)y0=y;if(y>y1)y1=y;
      }
      if(start<end&&(x1-x0>span||z1-z0>span))break;
      min.set(x0,y0,z0);max.set(x1,y1,z1);start=k;
    }
    tmp.applyMatrix4(world);
    tmp.getCenter(point);
    let key=Math.atan2(point.z,point.x);
    const pad=far?2:1;
    const x0=Math.floor((min.x-pad)/bin),x1=Math.floor((max.x+pad)/bin);
    const z0=Math.floor((min.z-pad)/bin),z1=Math.floor((max.z+pad)/bin);
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++){
      const next=heads.get(i+65536*j);
      if(next!==undefined&&next<key)key=next;
    }
    for(let i=x0;i<=x1;i++)for(let j=z0;j<=z1;j++)heads.set(i+65536*j,key);
    fragments.push({start,end,key,box:tmp.clone()});
    end=start;
  }
  fragments.sort((a,b)=>a.key-b.key||a.start-b.start);
  const out=new ix.constructor(ix.length),index=new BufferAttribute(out,1),chunks=[];
  let at=0,chunk;
  for(const f of fragments){
    if(!chunk||at-chunk.start>=3*384){
      chunk={start:at,box:new Box3()};chunks.push(chunk);
    }
    chunk.box.union(f.box);
    out.set(ix.subarray(f.start,f.end),at);
    at+=f.end-f.start;chunk.end=at;
  }
  for(const part of chunks)part.west=westBox(part.box.expandByScalar(.05));
  return indexRuns(mesh,chunks,index,3*768);
}

// Keep the draw list and GPU index alive between frames. Restore the source
// before reflections, shadow passes, picking or any alternative camera.
export function indexRuns(mesh,chunks,index,gap){
  const geo=mesh.geometry,source=geo.index;
  const original=geo.groups,groups=[],pool=[],array=[mesh.material];
  let mat;
  return {
    select(frustum,masked){
      let last=null;
      groups.length=0;
      for(const part of chunks){
        if((masked&&part.west)||!frustum.intersectsBox(part.box))continue;
        if(!last||part.start-last.start-last.count>gap){
          last=pool[groups.length]??={materialIndex:0,start:0,count:0};
          last.start=part.start;groups.push(last);
        }
        last.count=part.end-last.start;
      }
      return groups.length===0;
    },
    apply(){mat=mesh.material;array[0]=mat;mesh.material=array;geo.groups=groups;geo.index=index},
    restore(){mesh.material=mat;geo.groups=original;geo.index=source}
  };
}
