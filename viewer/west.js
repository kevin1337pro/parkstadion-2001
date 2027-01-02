// Fixed West entrance, including the foyer. The wall behind the lobby is a
// continuous opaque curtain of 11 horizontal bands, y=.2..22. Each fan's
// padded animation envelope is beyond it from every eye in the box below.
// Check the actual triangles once. A missing panel or open seam disables it.
const labels='#8e928e #4e656a #c6c1ae #35424a #95968e #405864 #a8a594 #394d59 #c0beae #3b5560 #c2c2b9'.split(' ');
function solid(wall){
  const grid=new Array(12*73);
  for(let i=0;i<11;i++){
    const mesh=wall[i],geo=mesh.geometry,p=geo.attributes.position,ix=geo.index?.array;
    if(ix?.length!==432||geo.groups.length)return false;
    const m=mesh.matrixWorld.elements;
    if(m[0]!==1||m[5]!==1||m[10]!==1||m[1]||m[2]||m[4]||m[6]||m[8]||m[9])return false;
    for(let j=0;j<432;j++){
      const v=ix[j],x=p.getX(v)+m[12],y=p.getY(v)+m[13],z=p.getZ(v)+m[14];
      const l=i+[0,0,1,0,1,1][j%6],k=Math.floor(j/6)+[1,0,0,1,0,1][j%6];
      const key=l*73+k,prev=grid[key];
      if(prev){
        if(x!==prev.x||y!==prev.y||z!==prev.z)return false;
      }else{
        const d=Math.abs(36-k),b=a=>Math.max(0,d-a);
        const wx=-109.002+.268*(b(4)+b(12)+b(20)+b(28));
        const first=grid[l*73],below=grid[key-73],left=k&&grid[key-1];
        if(Math.abs(x-wx)>.001||Math.abs(z-(36-k)*110.63/36)>.001||
           (!l&&y>.21)||(l===11&&y<21.99)||(below&&(x!==below.x||z!==below.z||y<=below.y))||
           (first&&y!==first.y)||(left&&y!==left.y))return false;
        grid[key]={x,y,z};
      }
    }
  }
  return true;
}

export function westCover(model){
  const group=model?.children.find(n=>(n.userData.name||n.name)==='Westfassade | Funktionsgebäude');
  if(!group)return null;
  group.updateWorldMatrix(true,true);
  const wall=labels.map(label=>group.children.find(o=>o.isMesh&&o.material.name===label));
  if(wall.includes(undefined)||!solid(wall))return null;
  const transforms=wall.map(o=>o.matrixWorld.clone());
  return (camera,inside=false)=>{
    if(!camera.isPerspectiveCamera||camera.parent)return false;
    const {x,y,z}=camera.position;
    if(inside ? x<=-88 : (x < -158||x > -117.9||y < 1.2||y > 1.9||Math.abs(z)>9))return false;
    // The entire near plane must stay clear of the wall, even at wide zoom.
    const p=camera.projectionMatrix.elements;
    if(!(camera.near*Math.hypot(1,(1+Math.abs(p[8]))/p[0],(1+Math.abs(p[9]))/p[5])<8))return false;
    for(let n=group;n;n=n.parent)if(!n.visible)return false;
    for(let i=0;i<wall.length;i++){
      const o=wall[i],m=o.material,r=o.geometry.drawRange;
      if(!o.visible||!o.layers.test(camera.layers)||!o.matrixWorld.equals(transforms[i])||
         !m.visible||m.transparent||m.alphaTest||m.clippingPlanes?.length||m.side!==2||
         !m.depthWrite||!m.colorWrite||r.start!==0||r.count<432)return false;
    }
    return true;
  };
}

// Compute once for each padded, world-space box of static geometry. At
// fraction t of every ray from the West eye box, y is within [.4,21.7]
// and |z| <= 65. Check that x already passed the continuous opaque wall
// at *all* these z, keeping .2 m beyond its piecewise-linear profile.
export function westBox({min,max}){
  const z=Math.max(Math.abs(min.z),Math.abs(max.z));
  const t=Math.min(.98,.8/Math.max(.8,1.2-min.y),
                   19.8/Math.max(19.8,max.y-1.9),56/Math.max(56,z-9));
  const d=(9+t*(z-9))*36/110.63;
  const wall=-108.8+.268*(Math.max(0,d-4)+Math.max(0,d-12)+Math.max(0,d-20));
  return -158+t*(min.x+158)>wall;
}

// westCover(cam,true) must confirm that the original opaque curtain is
// unchanged and that the near plane cannot reach x=-96 from this side.
// For |z|<=80, its measured x(z) lies strictly in (-109.1,-96).
// Bound the entire segment inside this slab for every ray to this box.
export function behindWest({min,max},eye){
  if(max.x>=-109.1||eye.x<=-88)return false;
  const a=(eye.x+96)/(eye.x-min.x),b=(eye.x+109.1)/(eye.x-max.x);
  const low=min.y-eye.y,high=max.y-eye.y;
  if(eye.y+Math.min(a*low,b*low)<.25||eye.y+Math.max(a*high,b*high)>21.94)return false;
  const z=Math.abs(eye.z),dz=Math.max(Math.abs(min.z),Math.abs(max.z))-z;
  return z+Math.max(a*dz,b*dz)<80;
}
