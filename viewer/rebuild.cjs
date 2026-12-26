'use strict';
// Recover both GLBs from the published lossless packs. Do not fetch anything
// at build time or retain a second binary copy in the repository.
const fs=require('node:fs'),path=require('node:path');
const {recover}=require('./pack.cjs');
const root=path.dirname(__dirname),docs=path.join(root,'docs'),staging=path.join(root,'staging');
const read=f=>fs.readFileSync(path.join(docs,f));
const files=fs.readdirSync(docs).sort();
function copyOne(prefix,target){
 const source=files.find(f=>f.startsWith(prefix+'-'));
 fs.copyFileSync(path.join(docs,source),target);
}
const [outer,people]=JSON.parse(read('packs.json'));
const bytes=recover(outer,read);
fs.writeFileSync(path.join(root,'basis.glb'),bytes);
fs.writeFileSync(path.join(__dirname,'tribuene.glb'),recover(people,read));
if(outer.mobile?.length){
 const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
 const folder=path.join(root,'mobil');
 fs.mkdirSync(folder,{recursive:true});
 for(const p of outer.mobile){
   let at=0;
   const data=read(p.file);
   for(const [i,id] of p.ids.entries()){
     const n=doc.images.findIndex(im=>im.bufferView===id);
     const ext={'image/webp':'webp','image/jpeg':'jpg','image/png':'png'}[p.mime[i]];
     fs.writeFileSync(path.join(folder,n+'.'+ext),data.subarray(at,at+p.lengths[i]));
     at+=p.lengths[i];
   }
   if(at!==data.length)throw Error('Unvollständige Mobiltexturen');
 }
}
copyOne('portal',path.join(root,'portal-cover.jpg'));
copyOne('atmosphaere',path.join(root,'ambience.mp3'));
require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'public.cjs')],{cwd:root,stdio:'inherit'});
const publish=fs.readdirSync(staging);
for(const f of publish)fs.copyFileSync(path.join(staging,f),path.join(docs,f));
for(const f of files)if(/^(?:stadion|raenge|mobil|parkstadion|portal|atmosphaere)-[a-z0-9-]+\.(?:bin|js|mp3|jpg)$/.test(f)&&!publish.includes(f))fs.unlinkSync(path.join(docs,f));
