'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const esbuild=require('esbuild'),zlib=require('node:zlib');
const viewer=__dirname, root=path.dirname(viewer);
const dir=path.join(root,'staging');
const read=f=>fs.readFileSync(path.join(viewer,f),'utf8');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const maxPart=16*1024*1024;
const now=new Date().toISOString();
const input=process.argv[2]?path.resolve(process.argv[2]):path.join(root,'basis.glb');
const fans=process.argv[3]?path.resolve(process.argv[3]):path.join(viewer,'tribuene.glb');
const keep=new Set();
function put(name,data){
  if(path.basename(name)!==name||data.length>maxPart)throw Error('Unerwartete Webdatei '+name);
  keep.add(name);
  if(name!=='index.html'&&fs.existsSync(path.join(dir,name))&&digest(fs.readFileSync(path.join(dir,name)))===digest(data))return;
  const temp=path.join(root,'.public-'+process.pid+'-'+name);
  fs.writeFileSync(temp,data,{flag:'wx'});
  fs.renameSync(temp,path.join(dir,name));
}
function asset(id,suffix,bytes){
 const name=id+'-'+digest(bytes).slice(0,20)+'.'+suffix;
 put(name,bytes);
 return name;
}
function pack(file,name){
 const b=fs.readFileSync(file);
 if(b.length<28||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||
    b.readUInt32LE(8)!==b.length||b.toString('ascii',16,20)!=='JSON')throw Error('Ungültige GLB-Datei '+file);
 const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
 if(!gltf.meshes?.length) throw Error('Modell ohne Geometrie '+file);
 for(const item of [...gltf.buffers||[],...gltf.images||[]]){
   if(item.uri&&!item.uri.startsWith('data:'))throw Error('Nicht eingebettete Modellressource in '+file);
 }
 const gzip=zlib.gzipSync(b,{level:6});
 const parts=[];
 for(let pos=0;pos<gzip.length;pos+=maxPart){
   const data=gzip.subarray(pos,pos+maxPart);
   const id=String(parts.length+1).padStart(2,'0');
   const file=asset(name+'-'+id,'bin',data);
   parts.push({file,pos,size:data.length});
 }
 console.log(name, b.length,'→',gzip.length,'Bytes ·',parts.length,'Teile');
 return {expected:b.length,bytes:gzip.length,parts};
}
function replace(source,pattern,newValue){
 const out=source.replace(pattern,()=>newValue);
 if(source===out)throw Error('Vorlage hat sich geändert. Einfügepunkt fehlt: '+pattern);
 return out;
}

// Compiled into the Web bundle. The existing viewer still handles decompression,
// memory budgets, GLB parsing, camera selection, simulation and rendering.
async function download(models){
 const bar=document.getElementById('progress'),status=document.getElementById('message');
 const amount=document.getElementById('transfer');
 const failed=new Set(),pending=new Set();
 const arrays=models.map(m=>({data:new Uint8Array(m.bytes),offset:0,expected:m.expected}));
 const list=models.flatMap((m,i)=>m.parts.map(part=>({...part,target:arrays[i],high:0})));
 const total=models.reduce((sum,m)=>sum+m.bytes,0);
 let next=0,loaded=0,stamp=0,stopped=false;
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const mb=n=>(n/1e6).toFixed(1).replace('.',',');
 function report(force){
   const now=performance.now();
   if(stopped||(!force&&now-stamp<75))return;
   stamp=now;
   bar.value=.8*loaded/total;
   amount.textContent=mb(loaded)+' / '+mb(total)+' MB';
   const label=failed.size?'Neuer Ladeversuch …':'Modell wird geladen …';
   if(status.textContent!==label)status.textContent=label;
 }
 async function part(p,retry){
   const ctl=new AbortController();pending.add(ctl);
   let timer;
   function reset(){clearTimeout(timer);timer=setTimeout(()=>ctl.abort(),30000)}
   let at=0;
   function add(packet){
     if(!packet||at+packet.byteLength>p.size)throw Error('size');
     p.target.data.set(packet,p.pos+at);
     at+=packet.byteLength;
     if(at>p.high){loaded+=at-p.high;p.high=at;report(false)}
   }
   reset();
   try{
     const response=await fetch('./'+p.file,{signal:ctl.signal,cache:retry?'reload':'default',credentials:'same-origin'});
     if(!response.ok||response.status!==200)throw Error('HTTP '+response.status);
     if(response.body?.getReader){
       const reader=response.body.getReader();
       while(true){
         const result=await reader.read();
         if(result.done)break;
         reset();add(result.value);
       }
     }else add(new Uint8Array(await response.arrayBuffer()));
     if(at!==p.size)throw Error('size');
     if(globalThis.crypto?.subtle){
       const hash=await crypto.subtle.digest('SHA-256',p.target.data.subarray(p.pos,p.pos+p.size));
       const tag=Array.from(new Uint8Array(hash,0,10),b=>b.toString(16).padStart(2,'0')).join('');
       if(!p.file.endsWith('-'+tag+'.bin'))throw Error('version');
     }
     p.target.offset+=at;
   }finally{
     clearTimeout(timer);pending.delete(ctl);ctl.abort();
   }
 }
 async function worker(){
   while(!stopped&&next<list.length){
     const p=list[next++];
     for(let attempt=0;attempt<3&&!stopped;attempt++){
       try{
         await part(p,attempt);
         failed.delete(p);report(true);break;
       }catch(e){
         if(stopped)return;
         if(attempt===2){
           stopped=true;
           for(const c of pending)c.abort();
           const why=!navigator.onLine?'Die Internetverbindung ist unterbrochen.':
             e.message==='version'||e.message==='size'?'Die Modelldateien sind unvollständig oder gehören zu unterschiedlichen Versionen.':
             e.message==='HTTP 404'?'Ein Modellteil ist noch nicht verfügbar. Die Seite wird möglicherweise gerade aktualisiert.':
             'Die Verbindung zum Modell wurde unterbrochen.';
           throw Object.assign(new Error(why+' Bitte lade die Seite erneut.'),{isTransfer:true,part:p.file});
         }
         failed.add(p);report(true);
         await delay(attempt?1300:380);
       }
     }
   }
 }
 report(true);
 await Promise.all(Array.from({length:Math.min(3,list.length)},()=>worker()));
 amount.hidden=true;bar.value=.8;
 return arrays;
}

// A tiny bootstrap remains in the document so an unavailable app script can
// present the same retry action as a missing or incomplete binary part.
function bootstrap(){
 const by=id=>document.getElementById(id);
 const overlay=by('loading');
 const observer=new MutationObserver(()=>{
   if(overlay.hidden){document.body.classList.remove('preparing');observer.disconnect()}
 });
 observer.observe(overlay,{attributes:true,attributeFilter:['hidden']});
 window.parkFailure=message=>{
   if(overlay.hidden)return;
   by('progress').hidden=true;by('transfer').hidden=true;
   by('message').textContent=message||'Die 3D-Anwendung konnte nicht gestartet werden. Bitte lade die Seite erneut.';
   by('retryLoad').hidden=false;
   by('retryLoad').onclick=()=>location.reload();
 };
 window.addEventListener('error',event=>{
   if(!overlay.hidden&&(event.error||event.target?.id==='parkBundle'))window.parkFailure();
 },true);
}
function ui(cover){
 return `<meta name="parkstadion-build" content="${now}">
<link rel="preload" href="./${cover}" as="image" fetchpriority="high">
<link rel="icon" href="data:,">
<style>
body.preparing>header,body.preparing>footer{visibility:hidden}
#loading{z-index:100;color:#fff;isolation:isolate;place-items:end start;overflow:auto;
padding:max(18px,env(safe-area-inset-top)) max(6vw,env(safe-area-inset-right)) max(8vh,env(safe-area-inset-bottom)) max(6vw,env(safe-area-inset-left));
background:linear-gradient(180deg,rgba(0,15,37,.04) 36%,rgba(1,17,40,.44) 64%,#031329f5 100%),linear-gradient(41deg,#021633aa,transparent 58%),url('./${cover}') center 52%/cover no-repeat,#0e2442}
#loading>div{max-width:100%;width:min(418px,88vw);text-shadow:0 1px 9px #02152b87}
#loading .brand{gap:16px;margin-bottom:clamp(20px,4.2vh,38px)}
#loading .brand h1{color:white;font-size:clamp(32px,3.8vw,52px);line-height:1.04;letter-spacing:-.043em;font-weight:690;margin-bottom:6px}
#loading .brand .era{font-size:clamp(10px,1vw,12px);color:#e4efff;letter-spacing:.21em}
#loading .emblem{display:block;color:white;width:clamp(44px,5vw,63px);height:auto;aspect-ratio:44/56}
#loading progress{border-radius:8px;appearance:none;-webkit-appearance:none;background:#d8eaff48;color:#7dc1ff;height:5px}
#loading progress::-webkit-progress-bar{background:transparent}
#loading progress::-webkit-progress-value{background:#7dc1ff}
#loading progress::-moz-progress-bar{background:#7dc1ff}
#loading .loadMeta{display:flex;align-items:baseline;gap:8px;justify-content:space-between;margin-top:12px}
#loading #message,#transfer{font-size:14px;color:#f2f7ff;line-height:1.45;margin:0;font-weight:490}
#transfer{font-variant-numeric:tabular-nums;white-space:nowrap}
#retryLoad{margin-top:16px;color:#0b2852;background:white;font-size:14px;height:44px;padding:0 20px}
#retryLoad:hover{background:#e5f2ff}
@media(max-width:500px){
 #loading{background-position:center,center,53% 54%;padding-bottom:max(7vh,env(safe-area-inset-bottom))}
 #loading .brand{gap:11px}#loading #message,#transfer{font-size:13px}
}
@media(max-width:345px){#loading .loadMeta{flex-wrap:wrap;gap:3px}#loading .brand .era{letter-spacing:.13em}}
@media(max-height:490px){#loading{padding:18px 5vw 6vh}#loading .emblem{width:37px}#loading .brand h1{font-size:29px}#loading .brand .era{font-size:9px}#loading .brand{gap:10px;margin-bottom:12px}#loading .loadMeta{margin-top:8px}}
</style>`;
}
async function build(){
 if(fs.existsSync(dir)&&(!fs.lstatSync(dir).isDirectory()||fs.lstatSync(dir).isSymbolicLink()))throw Error('Ungültiger staging-Ordner');
 fs.mkdirSync(dir,{recursive:true});
 // Only this builder's content-addressed assets can expire on a subsequent build.
 const old=fs.readdirSync(dir);
 const generated=/^(?:(?:stadion|raenge)-\d{2,}-[0-9a-f]{20}\.bin|parkstadion-[0-9a-f]{20}\.js|portal-[0-9a-f]{20}\.(?:jpg|png)|atmosphaere-[0-9a-f]{20}\.mp3)$/;
 const unknown=old.filter(f=>!generated.test(f)&&!['index.html','THREE-LICENSE.txt'].includes(f));
 if(unknown.length)throw Error('Unerwartete Dateien in staging: '+unknown.join(', '));
 const jpg=path.join(root,'portal-cover.jpg');
 const chosen=fs.existsSync(jpg)?'portal-cover.jpg':'pre.png';
 const cover=asset('portal',chosen.split('.').pop(),fs.readFileSync(path.join(root,chosen)));
 console.log('Vorschau',chosen);
 const mp3=asset('atmosphaere','mp3',fs.readFileSync(path.join(root,'ambience.mp3')));
 const models=[pack(input,'stadion'),pack(fans,'raenge')];
 let app=read('app.js');
 app=replace(app,/const binary=window\.stadiumGLB,crowd=window\.fansGLB;\s*delete window\.stadiumGLB;delete window\.fansGLB;delete window\.unpack;\s*init\(\);/,
  'init();\n  const [binary,crowd]=await ('+download.toString()+')('+JSON.stringify(models)+');');
 app=replace(app,/load\(\)\.catch\(e=>\{[\s\S]*?\n\}\);/, `load().catch(e=>{
  console.error(e);
  window.parkFailure(e.isTransfer?e.message:/webgl|context/i.test(e.message)?
    'Für die 3D-Ansicht wird WebGL 2 benötigt. Bitte verwende einen aktuellen Browser mit aktivierter Hardwarebeschleunigung.':
    'Das Modell konnte nicht geöffnet werden. Schließe bei Bedarf andere Tabs und versuche es erneut.');
 });`);
 const ambience=replace(read('ambience.js'),/const bytes=Uint8Array\.from\(atob\(document\.getElementById\('soundData'\)\.textContent\),s=>s\.charCodeAt\(0\)\);/,
   `const response=await fetch('./${mp3}');if(!response.ok)throw Error('Stadionton nicht verfügbar');const bytes=new Uint8Array(await response.arrayBuffer());`);
 const js=(await esbuild.build({
    stdin:{contents:app,resolveDir:viewer,sourcefile:'app.js'},bundle:true,write:false,
    target:['safari15.4','chrome96','firefox101'],format:'iife',minify:true,legalComments:'inline',charset:'utf8',
    plugins:[{name:'public-sound',setup(b){b.onLoad({filter:/[/\\]ambience\.js$/},()=>({contents:ambience,resolveDir:viewer,loader:'js'}))}}]
 })).outputFiles[0].contents;
 if(!Buffer.from(js).includes(mp3))throw Error('Stadionton wurde nicht umgestellt.');
 const script=asset('parkstadion','js',js);
 let html=read('page.html');
 html=replace(html,/<script id="soundData"[^>]*>SOUND_DATA<\/script>/,'');
 html=replace(html,'</head>',ui(cover)+'\n</head>');
 html=replace(html,'<body>','<body class="preparing">');
 html=replace(html,'<div id="loading" role="status">','<div id="loading">');
 html=replace(html,/<progress id="progress"[\s\S]*?<\/noscript>/,`<progress id="progress" max="1" value="0" aria-label="Ladefortschritt"></progress><div class="loadMeta"><p id="message" role="status">3D-Ansicht wird gestartet …</p><span id="transfer" aria-hidden="true"></span></div><button hidden id="retryLoad">Erneut laden</button><noscript>Bitte aktiviere JavaScript in einem Browser mit WebGL 2, um das Modell zu öffnen.</noscript>`);
 html=replace(html,'<!-- INJECT -->','<script>('+bootstrap.toString()+')()</script>\n<script id="parkBundle" defer src="./'+script+'"></script>');
 if(/SOUND_DATA|base64,|window\.unpack|<!-- INJECT -->/.test(html))throw Error('Inline-Ressourcen in Webausgabe');
 put('THREE-LICENSE.txt',Buffer.from(read('node_modules/three/LICENSE')));
 put('index.html',Buffer.from(html));
 for(const name of old)if(generated.test(name)&&!keep.has(name))fs.unlinkSync(path.join(dir,name));
 const total=[...keep].reduce((n,f)=>n+fs.statSync(path.join(dir,f)).size,0);
 console.log('Fertig',now,'→',dir,keep.size,'Dateien,',(total/1e6).toFixed(1),'MB');
}
build().catch(e=>{console.error(e);process.exitCode=1});
