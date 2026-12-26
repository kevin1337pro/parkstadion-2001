import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {gunzipSync} from './node_modules/three/examples/jsm/libs/fflate.module.js';
import {unpack} from './codec.cjs';
import {localTextures} from './textures.js';

const wait=ms=>new Promise(r=>setTimeout(r,ms));
const id=s=>document.getElementById(s);
const mb=n=>(n/1e6).toFixed(1).replace('.',',');
const isInFront=object=>object.mesh!==undefined&&sceneInfo.stages[object.mesh]<2;
const [sceneInfo,crowdInfo]=MODEL_PACKS;
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));

// Mobile HTTP caches can discard multi-megabyte responses immediately. Retain
// verified packs only, scoped to this project, never HTML or executable code.
const entry=file=>new URL(file,document.baseURI).href;
const storage=(async()=>{
 try{
   if(!globalThis.caches||!globalThis.crypto?.subtle)return null;
   const path=new URL('.',document.baseURI).pathname;
   const cache=await caches.open('parkstadion-assets-v1:'+path);
   const live=new Set([...sceneInfo.parts,...crowdInfo.parts,...sceneInfo.mobile].map(p=>entry(p.file)));
   cache.keys().then(keys=>Promise.all(keys.filter(r=>!live.has(r.url)).map(r=>cache.delete(r)))).catch(()=>{});
   return cache;
 }catch{return null}
})();

function progress(parts,bg,whole=false){
 const total=parts.reduce((sum,p)=>sum+p.size,0),high=new Map();
 let bytes=0,last=-100;
 const failed=new Set();
 const update=(p,count=0,fail=null)=>{
   if(fail===true)failed.add(p);
   if(fail===false)failed.delete(p);
   const delta=count-(high.get(p)||0);
   if(delta>0){high.set(p,count);bytes+=delta}
   const now=performance.now();
   if(now-last<65&&bytes<total&&fail===null)return;
   last=now;
   const percentage=Math.floor(100*bytes/total);
   const caption=failed.size?'Neuer Ladeversuch …':bytes===total?'3D-Ansicht wird aufgebaut …':whole?'Stadion wird geladen …':'Westportal und Umgebung';
   if(bg){
     const bar=id('stream');
     bar.hidden=false;
     id('streamRate').textContent=failed.size?'Neuer Versuch':bytes===total?'Aufbau …':percentage+' %';
     bar.style.setProperty('--level',percentage+'%');
   }else{
     id('progress').value=.91*bytes/total;
     id('message').textContent=caption;
     id('transfer').textContent=mb(bytes)+' / '+mb(total)+' MB';
   }
 };
 update(null);
 return update;
}
async function verified(part,report,retry){
 const ctl=new AbortController();
 let timer;
 const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>ctl.abort(),30000)};
 reset();
 try{
   // These resources are content-addressed. A matching local response is
   // safe to reuse even after the host's short default cache lifetime.
   const url=entry(part.file),cache=await storage;
   const hit=!retry&&cache?await cache.match(url).catch(()=>null):null;
   const response=hit||await fetch(url,{signal:ctl.signal,cache:retry?'reload':'force-cache',credentials:'same-origin'});
   if(response.status!==200)throw Error('HTTP '+response.status);
   let data;
   if(response.body?.getReader){
     data=new Uint8Array(part.size);
     const reader=response.body.getReader();
     let at=0;
     for(;;){
       const {done,value}=await reader.read();
       if(done)break;
       reset();
       if(at+value.byteLength>data.length)throw Error('size');
       data.set(value,at);at+=value.length;report(part,at);
     }
     if(at!==part.size)throw Error('size');
   }else{
     data=new Uint8Array(await response.arrayBuffer());
     if(data.length!==part.size)throw Error('size');
   }
   if(globalThis.crypto?.subtle){
     const hash=await crypto.subtle.digest('SHA-256',data);
     const tag=Array.from(new Uint8Array(hash,0,10),b=>b.toString(16).padStart(2,'0')).join('');
     if(!part.file.endsWith('-'+tag+'.bin'))throw Error('version');
     if(!hit&&cache&&!/no-store/i.test(response.headers.get('Cache-Control')||'')){
       cache.put(url,new Response(data,{headers:{'Content-Type':'application/octet-stream'}})).catch(()=>{});
     }
   }
   return data;
 }finally{clearTimeout(timer);ctl.abort()}
}
async function fetchBlock(p,report){
 for(let attempt=0;;attempt++){
   try{
     const bytes=await verified(p,report,attempt);
     let raw;
     if(p.mobile)raw=bytes;
     else if('DecompressionStream' in window){
       // Use the native streaming inflater. Only one small pack is live per
       // worker, including when a browser has to fall back to JS inflation.
       const body=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
       raw=new Uint8Array(await new Response(body).arrayBuffer());
     }else raw=gunzipSync(bytes);
     if(raw.length!==p.raw)throw Error('size');
     report(p,p.size,false);
     return raw;
   }catch(e){
     if(attempt===2){
       const reason=!navigator.onLine?'Die Internetverbindung ist unterbrochen.':
         e.message==='HTTP 404'?'Ein Modellteil ist noch nicht verfügbar.':
         e.message==='size'||e.message==='version'?'Ein Modellteil ist unvollständig.':'Der Download wurde unterbrochen.';
       throw Object.assign(Error(reason+' Bitte lade die Seite erneut.'),{isTransfer:true,part:p.file});
     }
     report(p,0,true);await wait(attempt?1350:360);
   }
 }
}

// Let GLTFLoader build each mesh and decode its images as soon as the
// corresponding views arrive. The shared parser retains materials and maps
// across both stages. No full-size, concatenated GLB is needed in the browser.
function source(info,limit){
 const small=limit===1024&&info.mobile?.length>0;
 const files=small?info.parts.filter(p=>!p.images).concat(info.mobile):info.parts;
 const header=files[0],parts=files.slice(1);
 const pending=new Map(),values=new Map();
 let doc,parsed,inside;
 function deliver(index,value){
   if(pending.has(index)){
     pending.get(index).resolve(value);pending.delete(index);
   }else values.set(index,value);
 }
 function loadBufferView(index){
   if(values.has(index)){
     const value=values.get(index);values.delete(index);
     return Promise.resolve(value);
   }
   if(!pending.has(index)){
     const d={};
     d.promise=new Promise((resolve,reject)=>Object.assign(d,{resolve,reject}));
     pending.set(index,d);
   }
   return pending.get(index).promise;
 }
 function consume(part,raw){
   if(!part.mobile){unpack(part,raw,doc,deliver);return}
   let start=0;
   part.ids.forEach((v,i)=>{
     const n=part.lengths[i];
     deliver(v,raw.buffer.slice(raw.byteOffset+start,raw.byteOffset+start+n));start+=n;
   });
   if(start!==raw.length)throw Error('Invalid texture pack');
 }
 const begin=async(report,partial)=>{
   doc=unpack(header,await fetchBlock(header,report),undefined,deliver);
   if(small){
     for(const p of info.mobile)p.ids.forEach((v,i)=>{
       const image=doc.images.find(img=>img.bufferView===v);
       image.mimeType=p.mime[i];doc.bufferViews[v].byteLength=p.lengths[i];
     });
   }
   const roots=doc.scenes[doc.scene||0];
   if(partial){
     inside=roots.nodes.filter(i=>!isInFront(doc.nodes[i]));
     roots.nodes=roots.nodes.filter(i=>isInFront(doc.nodes[i]));
   }
   const loader=localTextures(new GLTFLoader(),limit);
   loader.register(()=>({name:'ParkstadionViews',loadBufferView}));
   parsed=loader.parseAsync(doc,'');
   parsed.catch(()=>{});
 };
 function cancel(e){for(const p of pending.values())p.reject(e);pending.clear();values.clear()}
 async function finish(){
   const data=await parsed;
   return data.scene;
 }
 async function remaining(){
   const data=await parsed;
   const objects=await Promise.all(inside.map(i=>data.parser.getDependency('node',i)));
   return objects;
 }
 return {parts,header,begin,consume,finish,remaining,cancel};
}

async function group(jobs,parallel){
 let i=0,stop=false;
 async function worker(){
   while(i<jobs.length&&!stop){
     try{await jobs[i++]()}catch(e){stop=true;throw e}
   }
 }
 return Promise.all(Array.from({length:Math.min(parallel,jobs.length)},worker));
}
function jobsFor(source,parts,report){
 return parts.map(part=>async()=>{
   const raw=await fetchBlock(part,report);
   source.consume(part,raw);
 });
}
export async function entrance(limit,whole=false){
 const outer=source(sceneInfo,limit),crowd=source(crowdInfo,0);
 const priority=outer.parts.filter(x=>x.stage<2).sort((a,b)=>a.stage-b.stage||b.size-a.size);
 const rest=outer.parts.filter(x=>x.stage===2);
 const secondary=[crowd.header,...rest,...crowd.parts];
 const report=progress([outer.header,...priority,...(whole?secondary:[])],false,whole);
 try{
   await outer.begin(report,true);
   const [model]=await Promise.all([outer.finish(),group(jobsFor(outer,priority,report),4)]);
   return {model,fill:()=>fill(whole?report:progress(secondary,true))};
 }catch(e){outer.cancel(e);throw e}

 async function fill(report){
   let running;
   try{
     const crowdTask=crowd.begin(report,false);
     const objects=outer.remaining();
     running=Promise.all([objects,crowdTask.then(()=>crowd.finish())]);
     running.catch(()=>{});
     const jobs=jobsFor(outer,rest,report);
     jobs.unshift(()=>crowdTask);
     for(const job of jobsFor(crowd,crowd.parts,report))jobs.push(async()=>{await crowdTask;await job()});
     await group(jobs,whole?4:3);
     return await running;
   }catch(e){outer.cancel(e);crowd.cancel(e);throw e}
 }
}
export {nextFrame};
