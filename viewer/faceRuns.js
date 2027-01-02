// Fixed topology from tribuene.glb. Only the first full shirt and head
// rings use these regular grids. Keep collars, lettering, eyes, hair,
// end caps, and every other layer in their original draw order.
const scratch=new Uint32Array(36*16*6);
const arranged=new WeakSet();

function stripes(a,start,width,height){
  const count=width*height*6;
  let to=0;
  // Six columns of quads keep two neighbouring rows within 16 vertices.
  for(let col=0;col<width;col+=6)for(let y=0;y<height;y++){
    const from=start+(y*width+col)*6;
    for(let i=0;i<36;i++)scratch[to++]=a[from+i];
  }
  for(let i=0;i<count;i++)a[start+i]=scratch[i];
}

export function faceRuns(mesh){
  const g=mesh.geometry,l=g?.attributes._local,a=g?.index?.array;
  if(!mesh.isInstancedMesh||!l||!a||arranged.has(g.index)||g.groups.length||
     !/^Detail\d{3}$/.test(mesh.name))return;
  // Identify the first face quad after the shirt and optional scarf.
  let start=0;
  while(start<a.length&&l.getW(a[start])%32!==11)start+=3;
  if(start<18*15*6||start+36*16*6>a.length)return;
  for(const base of [0,start]){
    const end=base+(base?36*16:18*15)*6,part=base?11:1;
    for(let i=base;i<end;i+=6){
      if(a[i]!==a[i+3]||a[i+2]!==a[i+4]||
         l.getW(a[i])%32!==part||l.getW(a[i+1])%32!==part||
         l.getW(a[i+2])%32!==part||l.getW(a[i+5])%32!==part)return;
    }
  }
  stripes(a,0,18,15);
  stripes(a,start,36,16);
  arranged.add(g.index);
  g.index.needsUpdate=true;
}
