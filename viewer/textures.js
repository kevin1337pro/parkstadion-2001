// Budget the decoded pixels per map. Keep fine-pointer desktop displays at source size.
export function textureBudget(){
  const coarse=matchMedia('(pointer:coarse)').matches;
  const touch=coarse||navigator.maxTouchPoints>0;
  const mobileUA=navigator.userAgentData?.mobile||/Android|iPhone|iPad|iPod/.test(navigator.userAgent);
  const appleTablet=navigator.maxTouchPoints>1&&navigator.platform==='MacIntel';
  const short=Math.min(screen.width,screen.height);
  if(!mobileUA&&!appleTablet&&!(touch&&(short<=1024||navigator.deviceMemory<=4)))return 0;
  return short<700||navigator.deviceMemory<=4?1024:1536;
}

// Inspect headers without decoding the full source into a canvas first.
function dimensions(data){
  const n=data.byteLength;
  if(n<24)return;
  if(data.getUint32(0)===0x89504e47)return [data.getUint32(16),data.getUint32(20)];
  if(data.getUint16(0)===0xffd8){
    for(let i=2;i+9<n;){
      if(data.getUint8(i++)!==255)break;
      while(i+9<n&&data.getUint8(i)===255)i++;
      const tag=data.getUint8(i++);
      if(tag===0xda||tag===0xd9)break;
      if(tag>=0xc0&&tag<=0xcf&&![0xc4,0xc8,0xcc].includes(tag))return [data.getUint16(i+5),data.getUint16(i+3)];
      const size=data.getUint16(i);
      if(size<2)break;
      i+=size;
    }
  }
  if(n>=30&&data.getUint32(8)===0x57454250){
    const type=data.getUint32(12);
    if(type===0x56503858)return [1+(data.getUint32(24,true)&0xffffff),1+(data.getUint32(26,true)>>>8)];
    if(type===0x5650384c)return [1+(data.getUint16(21,true)&0x3fff),1+((data.getUint32(21,true)>>>14)&0x3fff)];
    if(type===0x56503820)return [data.getUint16(26,true)&0x3fff,data.getUint16(28,true)&0x3fff];
  }
}
function target(w,h,limit){
  // Preserve more horizontal detail for narrow banners and scoreboards.
  const scale=Math.min(1,limit/Math.sqrt(w*h),2*limit/Math.max(w,h));
  return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];
}
async function fromElement(url){
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  return img;
}
async function decode(url,limit){
  // All URLs are local GLB blobs, created and released by GLTFLoader.
  let bitmap;
  if(typeof createImageBitmap==='function'){
    try{
      const data=await (await fetch(url)).blob();
      const size=dimensions(new DataView(await data.slice(0,131072).arrayBuffer()));
      const opts={colorSpaceConversion:'none',premultiplyAlpha:'none'};
      if(size){
        const [w,h]=target(...size,limit);
        if(w<size[0]||h<size[1])Object.assign(opts,{resizeWidth:w,resizeHeight:h,resizeQuality:'medium'});
      }
      bitmap=await createImageBitmap(data,opts);
    }catch{ /* Older WebKit implementations may reject bitmap options. */ }
  }
  if(!bitmap)bitmap=await fromElement(url);
  const [w,h]=target(bitmap.width,bitmap.height,limit);
  if(w===bitmap.width&&h===bitmap.height)return bitmap;
  // Some browsers ignore resizeWidth and resizeHeight on an ImageBitmap.
  const out=document.createElement('canvas');
  out.width=w;out.height=h;
  const ctx=out.getContext('2d',{alpha:true});
  if(!ctx)throw Error('Zu wenig Speicher für die Texturen.');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,0,w,h);
  bitmap.close?.();
  if(bitmap instanceof HTMLImageElement)bitmap.removeAttribute('src');
  return out;
}
export function localTextures(loader,limit){
  if(!limit)return loader;
  return loader.register(parser=>{
    let tail=Promise.resolve();
    const stock=parser.textureLoader;
    parser.textureLoader={
      isImageBitmapLoader:true,
      load(url,success,progress,error){
        // Keep only one large decode active, including on the fallback path.
        tail=tail.then(()=>decode(url,limit)).then(success,err=>{
          console.warn('Textur wird mit dem Standarddecoder geladen.',String(err));
          return new Promise(resolve=>stock.load(url,data=>{success(data.image||data);resolve()},progress,e=>{error(e);resolve()}));
        });
      }
    };
    return {name:'LocalTextureBudget'};
  });
}
