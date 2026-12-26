'use strict';
const zlib=require('node:zlib');
const crypto=require('node:crypto');
const {unpack,header,transform,REPEAT,LOCAL}=require('./codec.cjs');
const MiB=1024*1024,MAX=12*MiB,GOAL=5*MiB;
function check(ok){if(!ok)throw new Error('Ungültige GLB-Paketstruktur')}
function gaps({doc,bin,length}){
  let at=bin;
  const spans=[];
  for(const v of [...doc.bufferViews].sort((a,b)=>(a.byteOffset||0)-(b.byteOffset||0))){
    const start=bin+(v.byteOffset||0),end=start+v.byteLength;
    check(!v.buffer&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&at<=start&&start<=end&&end<=length);
    if(start>at)spans.push([at,start]);
    at=end;
  }
  if(at<length)spans.push([at,length]);
  return spans;
}
function analyse(g,name,stageByMesh){
  const rows=g.bufferViews.map((v,id)=>({id,stage:2,view:v,mode:0,aliases:[]}));
  const usage=new Map(),locals=new Map();
  const level=i=>name==='raenge'?2:stageByMesh[i];
  const mark=(id,stage)=>{
    if(id===undefined)return;
    const r=rows[id];
    check(r&&[0,1,2].includes(stage));r.stage=Math.min(stage,r.stage);
  };
  function acc(index,stage,key){
    if(index===undefined)return;
    const a=g.accessors[index];check(a);
    mark(a.bufferView,stage);
    mark(a.sparse?.indices?.bufferView,stage);mark(a.sparse?.values?.bufferView,stage);
    if(a.bufferView!==undefined)usage.set(index,key);
    return a.bufferView;
  }
  for(const im of g.images||[])if(im.bufferView!==undefined)rows[im.bufferView].image=true;
  function tex(index,s){
    const t=g.textures[index];check(t);
    for(const src of [t.source,t.extensions?.KHR_texture_basisu?.source,t.extensions?.EXT_texture_webp?.source,t.extensions?.EXT_texture_avif?.source]){
      if(src!==undefined)mark(g.images[src].bufferView,s);
    }
  }
  function material(obj,stage){
    for(const [key,value] of Object.entries(obj||{}))if(value&&typeof value==='object'){
      if(/Texture$/i.test(key)&&Number.isInteger(value.index))tex(value.index,stage);
      else material(value,stage);
    }
  }
  for(const [i,m] of g.meshes.entries()){
    const s=level(i);check([0,1,2].includes(s));
    for(const p of m.primitives){
      for(const [key,id] of Object.entries(p.attributes))acc(id,s,key);
      for(const target of p.targets||[])for(const [key,id] of Object.entries(target))acc(id,s,key);
      acc(p.indices,s,'indices');
      if(p.material!==undefined)material(g.materials[p.material],s);
      mark(p.extensions?.KHR_draco_mesh_compression?.bufferView,s);
      if(p.attributes._LOCAL!==undefined&&p.attributes.POSITION!==undefined){
        const a=g.accessors[p.attributes.POSITION],b=g.accessors[p.attributes._LOCAL];
        if(a.count===b.count&&a.type==='VEC3'&&b.type==='VEC4')locals.set(b.bufferView,a.bufferView);
      }
    }
  }
  for(const n of g.nodes||[])if(n.mesh!==undefined){
    const s=level(n.mesh);
    for(const [key,id] of Object.entries(n.extensions?.EXT_mesh_gpu_instancing?.attributes||{}))acc(id,s,key);
    if(n.skin!==undefined)acc(g.skins[n.skin].inverseBindMatrices,s,'skin');
  }
  const occurrences=new Map();
  for(const a of g.accessors)occurrences.set(a.bufferView,(occurrences.get(a.bufferView)||0)+1);
  for(const [index,key] of usage){
    const a=g.accessors[index],r=rows[a.bufferView],b=r.view;
    if(r.image||a.sparse||a.byteOffset||b.byteStride||occurrences.get(r.id)!==1)continue;
    const cols=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type];
    if(a.componentType===5123&&cols===1&&a.count*2===b.byteLength)r.mode=9;
    if(!cols||![5125,5126].includes(a.componentType)||a.count*cols*4!==b.byteLength)continue;
    if(key==='COLOR_0'||(key==='NORMAL'&&name!=='raenge'))continue;
    if(key==='NORMAL'||key==='ROTATION'||key==='SCALE')r.mode=9+cols;
    else if(['POSITION','_ARM','indices'].includes(key))r.mode=4+cols;
    else r.mode=cols;
  }
  return {rows,locals};
}
function pack(bytes,name,stageByMesh,asset){
  const b=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
  const layout=header(b),{bin,doc,length}=layout;check(length===b.length);
  const padding=gaps(layout),info={expected:length,bytes:0,parts:[]};
  const source=r=>b.subarray(bin+(r.view.byteOffset||0),bin+(r.view.byteOffset||0)+r.view.byteLength);
  const {rows,locals}=analyse(doc,name,stageByMesh);
  const same=new Map();
  for(const r of rows){
    if(r.image)continue;
    const hash=crypto.createHash('sha256').update(source(r)).digest('hex');
    const old=same.get(hash);
    if(old&&source(old).equals(source(r))){
      old.aliases.push(r.id);old.stage=Math.min(old.stage,r.stage);r.skip=true;
    }else same.set(hash,r);
  }
  for(const [lid,pid] of locals){
    const r=rows[lid],p=rows[pid];
    if(!r||!p||r.skip||p.skip||r.stage!==p.stage||!r.mode||!p.mode||p.local||r===p)continue;
    if(r.view.byteLength*3!==p.view.byteLength*4)continue;
    r.skip=true;p.local=r;
  }
  const save=(data,raw,stage,ids,extra={})=>{
    check(data.length<=MAX);
    const file=asset(name+'-'+String(info.parts.length+1).padStart(2,'0'),'bin',data);
    info.parts.push({file,size:data.length,raw,stage,ids,...extra});
    info.bytes+=data.length;
  };
  const head=Buffer.concat([b.subarray(0,bin),...padding.map(([a,z])=>b.subarray(a,z))]);
  save(zlib.gzipSync(head,{level:6}),head.length,name==='raenge'?2:0,[],{header:true});
  function record(r,mode,prev){
    const ids=[r.id,...r.aliases];
    const data=mode?transform(source(r),mode,false,prev):source(r);
    const raw=Buffer.concat([Buffer.from([mode]),data,Buffer.alloc(r.aliases.length,REPEAT)]);
    return {raw,ids};
  }
  function compress(batch,stage,images){
    const raw=Buffer.concat(batch.map(x=>x.raw));
    const data=zlib.gzipSync(raw,{level:6});
    if(data.length>MAX&&batch.length>1){
      const cut=Math.ceil(batch.length/2);
      compress(batch.slice(0,cut),stage,images);compress(batch.slice(cut),stage,images);return;
    }
    save(data,raw.length,stage,batch.flatMap(x=>x.ids),images?{images:true}:{});
  }
  for(const stage of [0,1,2])for(const images of [false,true]){
    const items=[];
    for(const r of rows){
      if(r.skip||r.stage!==stage||!!r.image!==images)continue;
      if(images){items.push({raw:source(r),ids:[r.id],cost:r.view.byteLength});continue}
      const item=record(r,r.mode);
      if(r.local){
        const other=record(r.local,LOCAL,source(r));
        item.raw=Buffer.concat([item.raw,other.raw]);item.ids.push(...other.ids);
      }
      // A quick estimate avoids unbounded decoded segments and tiny tails.
      item.cost=zlib.deflateRawSync(item.raw,{level:1}).length;
      items.push(item);
    }
    if(!items.length)continue;
    const bins=[];
    items.sort((a,b)=>b.cost-a.cost);
    const total=items.reduce((x,v)=>x+v.cost,0);
    const target=Math.max(1,Math.round(total/GOAL));
    for(let i=0;i<target;i++)bins.push({cost:0,raw:0,items:[]});
    for(const item of items){
      let bin;
      for(const x of bins){
        if(x.raw+item.raw.length>32*MiB||x.cost+item.cost>7*MiB||images&&x.items.length===3)continue;
        if(!bin||x.cost<bin.cost)bin=x;
      }
      if(!bin){bin={cost:0,raw:0,items:[]};bins.push(bin)}
      bin.items.push(item);bin.cost+=item.cost;bin.raw+=item.raw.length;
    }
    for(const bucket of bins)if(bucket.items.length)compress(bucket.items,stage,images);
  }
  return info;
}
function recover(info,read){
  let bytes,doc,bin,seen;
  for(const [index,part] of info.parts.entries()){
    const packet=read(part.file);check(packet.length===part.size);
    const raw=zlib.gunzipSync(packet,{maxOutputLength:part.raw});check(part.raw===raw.length);
    if(index===0){
      check(part.header);
      const layout=header(raw);doc=layout.doc;bin=layout.bin;
      check(info.expected===layout.length);
      bytes=Buffer.alloc(layout.length);raw.copy(bytes,0,0,bin);
      let p=bin;
      for(const [start,end] of gaps(layout)){raw.copy(bytes,start,p,p+end-start);p+=end-start}
      check(p===raw.length);seen=new Set();continue;
    }
    check(!part.header);
    unpack(part,raw,doc,(id,buf)=>{
      check(!seen.has(id));seen.add(id);
      Buffer.from(buf).copy(bytes,bin+(doc.bufferViews[id].byteOffset||0));
    });
  }
  check(seen?.size===doc.bufferViews.length);
  return bytes;
}
module.exports={pack,recover};
