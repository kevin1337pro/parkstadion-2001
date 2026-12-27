'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const esbuild=require('esbuild');
const {pack,recover}=require('./pack.cjs');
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
function replace(source,pattern,newValue){
 const out=source.replace(pattern,()=>newValue);
 if(source===out)throw Error('Vorlage hat sich geändert. Einfügepunkt fehlt: '+pattern);
 return out;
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
function mobilePacks(info,gltf,bytes){
 const folder=path.join(root,'mobil');
 if(!fs.existsSync(folder))return [];
 const entries=[];
 const at=28+bytes.readUInt32LE(12);
 for(const p of info.parts.filter(x=>x.images)){
   const arrays=[],mime=[],lengths=[];
   for(const id of p.ids){
     const n=gltf.images.findIndex(i=>i.bufferView===id);
     if(n<0)throw Error('Unbekannte Textur');
     const v=gltf.bufferViews[id],src=gltf.images[n];
     const ext=['webp','png','jpg'].find(k=>fs.existsSync(path.join(folder,n+'.'+k)));
     const b=ext?fs.readFileSync(path.join(folder,n+'.'+ext)):
       bytes.subarray(at+v.byteOffset,at+v.byteOffset+v.byteLength);
     mime.push(!ext?src.mimeType:ext==='jpg'?'image/jpeg':'image/'+ext);
     arrays.push(b);lengths.push(b.length);
   }
   const block=Buffer.concat(arrays),file=asset('mobil-'+(entries.length+1),'bin',block);
   entries.push({file,size:block.length,raw:block.length,stage:p.stage,ids:p.ids,mime,lengths,mobile:true});
 }
 return entries;
}
async function build(){
 if(fs.existsSync(dir)&&(!fs.lstatSync(dir).isDirectory()||fs.lstatSync(dir).isSymbolicLink()))throw Error('Ungültiger staging-Ordner');
 fs.mkdirSync(dir,{recursive:true});
 // Only this builder's content-addressed assets can expire on a subsequent build.
 const old=fs.readdirSync(dir);
 const generated=/^(?:(?:stadion|raenge|mobil)-[a-z0-9-]+-[0-9a-f]{20}\.bin|parkstadion-[0-9a-f]{20}\.js|portal-[0-9a-f]{20}\.(?:jpg|png)|atmosphaere-[0-9a-f]{20}\.mp3)$/;
 const unknown=old.filter(f=>!generated.test(f)&&!['index.html','THREE-LICENSE.txt','packs.json'].includes(f));
 if(unknown.length)throw Error('Unerwartete Dateien in staging: '+unknown.join(', '));
 const jpg=path.join(root,'portal-cover.jpg');
 const chosen=fs.existsSync(jpg)?'portal-cover.jpg':'pre.png';
 const cover=asset('portal',chosen.split('.').pop(),fs.readFileSync(path.join(root,chosen)));
 console.log('Vorschau',chosen);
 const mp3=asset('atmosphaere','mp3',fs.readFileSync(path.join(root,'ambience.mp3')));
 const data=fs.readFileSync(input),people=fs.readFileSync(fans);
 const doc=b=>JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
 const west=doc(data);
 // Stage 0 is the portal, stage 1 completes its surroundings and light probes.
 // Everything visible from the west walk is resident before the first draw.
 const stages=west.meshes.map(({name})=>
   /^(Westfassade|Flutlicht) |Pförtnerhaus|Schrankenbäume|Steckpfosten/.test(name)?0:
   /^(Umfeld|Stadionwall|Berger Feld|Dach|Haupttribüne) /.test(name)?1:2);
 const outer=pack(data,'stadion',stages,asset);
 const crowd=pack(people,'raenge',doc(people).meshes.map(()=>2),asset);
 outer.stages=stages;
 for(const [info,original] of [[outer,data],[crowd,people]]){
   const roundTrip=recover(JSON.parse(JSON.stringify(info)),name=>fs.readFileSync(path.join(dir,name)));
   if(!original.equals(roundTrip))throw Error('Fehler bei der verlustfreien Rekonstruktion');
   console.log('Identisches GLB',original.length,digest(original));
 }
 outer.mobile=mobilePacks(outer,west,data);
 const models=[outer,crowd];
 put('packs.json',Buffer.from(JSON.stringify(models)));
 for(const small of [false,true]){
   const all=[...outer.parts.filter(p=>!small||!p.images),...small?outer.mobile:[],...crowd.parts];
   console.log('Bytes nach Ladestufe',small?'Handy':'Original',[0,1,2].map(n=>all.filter(p=>p.stage===n).reduce((a,p)=>a+p.size,0)));
 }
 const app=read('app.js');
 const ambience=replace(read('ambience.js'),/const bytes=Uint8Array\.from\(atob\(document\.getElementById\('soundData'\)\.textContent\),s=>s\.charCodeAt\(0\)\);/,
   `const response=await fetch('./${mp3}');if(!response.ok)throw Error('Stadionton nicht verfügbar');const bytes=new Uint8Array(await response.arrayBuffer());`);
 const worker=asset('parkstadion','js',(await esbuild.build({
    entryPoints:[path.join(viewer,'cloth-worker.js')],bundle:true,write:false,
    target:['safari15.4','chrome96','firefox101'],format:'iife',minify:true
 })).outputFiles[0].contents);
 const js=(await esbuild.build({
    define:{MODEL_PACKS:JSON.stringify(models),CLOTH_WORKER_URL:JSON.stringify('./'+worker)},
    stdin:{contents:app,resolveDir:viewer,sourcefile:'app.js'},bundle:true,write:false,
    target:['safari15.4','chrome96','firefox101'],format:'iife',minify:true,legalComments:'inline',charset:'utf8',
    plugins:[{name:'public-sound',setup(b){b.onLoad({filter:/[/\\]ambience\.js$/},()=>({contents:ambience,resolveDir:viewer,loader:'js'}))}}]
 })).outputFiles[0].contents;
 if(!Buffer.from(js).includes(mp3))throw Error('Stadionton wurde nicht umgestellt.');
 const script=asset('parkstadion','js',js);
 let html=read('page.html');
 html=replace(html,/<script id="soundData"[^>]*>SOUND_DATA<\/script>/,'');
 html=replace(html,'</head>',ui(cover)+'<link rel="preload" href="./'+outer.parts[0].file+'" as="fetch" crossorigin="anonymous">\n</head>' );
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
