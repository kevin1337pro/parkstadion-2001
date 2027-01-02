import {bindFrame,movePanel,moveStaff,moveFence} from './cloth.js';

let flags,parts,banner,length;
self.onmessage=({data})=>{
  if(data.panels){
    flags=data.panels;
    parts=data.parts;
    banner=data.banner;
    length=parts.reduce((n,b)=>n+2*b.size,banner?banner.base.length:0);
    for(const f of flags){
      f.b=parts[f.small?1:0];
      f.changed=true;
    }
    return;
  }
  const {time}=data,t=(time%8)*(2*Math.PI)/8;
  const frame=data.frame||new Float32Array(length);
  bindFrame(frame,parts,banner);
  for(const f of flags)movePanel(f,t);
  for(let i=2;i<parts.length;i++){
    const rod=parts[i];
    // The fixed ends of the staffs never move. Seed both buffers once.
    if(!data.frame){
      rod.dst.set(rod.base);
      rod.out.set(rod.norm);
    }
    moveStaff(rod,flags);
  }
  if(banner)moveFence(banner,t);
  self.postMessage({time,frame},[frame.buffer]);
};
