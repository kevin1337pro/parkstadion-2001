import {movePanel} from './cloth.js';

let flags,lengths;
self.onmessage=({data})=>{
  if(data.panels){
    flags=data.panels;
    lengths=data.sizes;
    for(const f of flags)f.b={};
    return;
  }
  const {time}=data,t=(time%8)*(2*Math.PI)/8;
  const arrays=data.arrays||[
    new Float32Array(lengths[0]),new Float32Array(lengths[0]),
    new Float32Array(lengths[1]),new Float32Array(lengths[1]),
    new Float64Array(4*flags.length)
  ];
  for(const f of flags){
    const base=f.small?2:0;
    f.b.dst=arrays[base];f.b.out=arrays[base+1];
    movePanel(f,t);
    const k=4*f.id;
    arrays[4][k]=f.swing;arrays[4][k+1]=f.flex;
    arrays[4][k+2]=f.sway;arrays[4][k+3]=f.tilt;
  }
  self.postMessage({time,arrays},arrays.map(a=>a.buffer));
};
