'use strict';
// Recover both inputs from the published binary assets without a second copy in Git.
const fs=require('node:fs'),path=require('node:path');
const root=path.dirname(__dirname),docs=path.join(root,'docs'),staging=path.join(root,'staging');
const files=fs.readdirSync(docs).sort();
function unpack(name,target){
 const parts=files.filter(f=>f.startsWith(name+'-')&&f.endsWith('.bin')).map(f=>fs.readFileSync(path.join(docs,f)));
 fs.writeFileSync(target, require('node:zlib').gunzipSync(Buffer.concat(parts)));
}
function copyOne(prefix,target){
 const source=files.find(f=>f.startsWith(prefix+'-'));
 fs.copyFileSync(path.join(docs,source),target);
}
unpack('stadion',path.join(root,'basis.glb'));
unpack('raenge',path.join(__dirname,'tribuene.glb'));
copyOne('portal',path.join(root,'portal-cover.jpg'));
copyOne('atmosphaere',path.join(root,'ambience.mp3'));
require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'public.cjs')],{cwd:root,stdio:'inherit'});
const publish=fs.readdirSync(staging);
for(const f of publish)fs.copyFileSync(path.join(staging,f),path.join(docs,f));
for(const f of files)if(/^(?:stadion|raenge|parkstadion|portal|atmosphaere)-[\da-f-]+\.(?:bin|js|mp3|jpg)$/.test(f)&&!publish.includes(f))fs.unlinkSync(path.join(docs,f));
