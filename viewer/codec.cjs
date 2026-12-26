'use strict';
// Each packet is independently reversible. A geometry record has a one-byte
// operation followed by exactly byteLength bytes (zero for a repeat). Images
// are concatenated verbatim in ids order. The first packet stores the exact
// GLB prefix, including JSON whitespace, then any gaps between bufferViews.
const REPEAT=255, LOCAL=14;
function check(ok){if(!ok)throw new Error('Ungültiges GLB-Datenpaket')}

function header(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u=p=>v.getUint32(p,true);
  check(bytes.length>=28&&u(0)===0x46546c67&&u(4)===2&&u(16)===0x4e4f534a);
  const end=20+u(12),bin=end+8;
  check(bin<=bytes.length&&u(end+4)===0x004e4942&&bin+u(end)===u(8));
  const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)));
  check(doc.buffers?.length===1&&doc.buffers[0].byteLength<=u(end)&&Array.isArray(doc.bufferViews));
  return {doc,bin,length:u(8)};
}
// 1..4 = byte planes of 32-bit component-wise differences,
// 5..8 = the same with a reversible signed-to-unsigned map,
// 9 = 16-bit index differences, 10..13 = byte planes only,
// 14 = 4-column residual with previous positions as an optional predictor.
// Never convert floats to numbers. All arithmetic uses their raw bit patterns.
function transform(src,mode,reverse,previous){
  const len=src.byteLength,out=new Uint8Array(len);
  if(!mode){out.set(src);return out}
  if(mode===9){
    const n=len/2;
    check(!(len&1));
    let last=0;
    for(let i=0;i<n;i++){
      if(reverse){
        const d=src[i]|src[i+n]<<8;
        last=(last+((d>>>1)^-(d&1)))&65535;
        out[2*i]=last;out[2*i+1]=last>>>8;
      }else{
        const x=src[2*i]|src[2*i+1]<<8,d=((x-last)<<16)>>16;
        const z=(d<<1)^(d>>31);
        out[i]=z;out[i+n]=z>>>8;last=x;
      }
    }
    return out;
  }
  check(mode>=1&&mode<=LOCAL);
  const cols=mode===LOCAL?4:mode>9?mode-9:1+(mode-1)%4;
  const stride=cols*4,n=len/stride,zig=mode>=5&&mode<=8,delta=mode<=8||mode===LOCAL;
  check(Number.isInteger(n));
  if(mode===LOCAL)check(previous?.length===12*n);
  for(let j=0;j<cols;j++){
    const start=j*4*n,ref=j===1?8:j===2?4:0;
    let last=0,p=j*4;
    for(let i=0;i<n;i++,p+=stride){
      let basis=0;
      if(mode===LOCAL&&j<3){
        const k=12*i+ref;
        basis=previous[k]|previous[k+1]<<8|previous[k+2]<<16|previous[k+3]<<24;
        if(j===1)basis^=0x80000000;
      }
      const q=start+i;
      if(reverse){
        let v=src[q]|src[q+n]<<8|src[q+2*n]<<16|src[q+3*n]<<24;
        if(zig)v=(v>>>1)^-(v&1);
        if(delta){v=(v+last)|0;last=v}
        v^=basis;
        out[p]=v;out[p+1]=v>>>8;out[p+2]=v>>>16;out[p+3]=v>>>24;
      }else{
        const x=(src[p]|src[p+1]<<8|src[p+2]<<16|src[p+3]<<24)^basis;
        let v=delta?(x-last)|0:x;
        last=x;
        if(zig)v=(v<<1)^(v>>31);
        out[q]=v;out[q+n]=v>>>8;out[q+2*n]=v>>>16;out[q+3*n]=v>>>24;
      }
    }
  }
  return out;
}
function unpack(part,rawBytes,doc,deliver){
  check(rawBytes instanceof Uint8Array&&rawBytes.length===part.raw&&Array.isArray(part.ids));
  if(part.header){
    check(!part.ids.length);
    return header(rawBytes).doc;
  }
  check(doc?.bufferViews&&typeof deliver==='function');
  // Delay one callback so that even a synchronously transferred ArrayBuffer
  // is never read again after deliver returns.
  let off=0,previous,prevId;
  for(const id of part.ids){
    const length=doc.bufferViews[id]?.byteLength;
    check(Number.isSafeInteger(length)&&length>=0);
    const mode=part.images?0:rawBytes[off++];
    let out;
    if(mode===REPEAT){
      check(previous?.length===length);
      out=previous.slice();
    }else{
      check(off+length<=rawBytes.length);
      out=transform(rawBytes.subarray(off,off+length),mode,true,previous);
      off+=length;
    }
    if(previous)deliver(prevId,previous.buffer);
    previous=out;prevId=id;
  }
  check(off===rawBytes.length);
  if(previous)deliver(prevId,previous.buffer);
}
module.exports={unpack,header,transform,REPEAT,LOCAL};
