// The nine closed sheet-metal panels of the 2001 West stand. This pass
// only applies to the "Ferne" instances from tribuene.glb. Bounding the
// quadratic animation over u=[0,1], sway, vertical jump and every instance
// scale gives a cylinder of radius .788 and y=[-.037,2.341]. The padded
// cylinder below must *entirely* fit behind a single real panel.
const R=.88,H=1.30,MID=1.15;
// Support of the same animated cylinder along a normalised frustum
// plane, relative to the common coarse test (0.9 m above the seat).
export function farReach({x,y,z}){
  return (MID-.9)*y+R*Math.sqrt(x*x+z*z)+H*Math.abs(y)+.001;
}
function panelsOf(mesh){
  const g=mesh.geometry,p=g.attributes.position,index=g.index?.array;
  if(!index||index.length!==54||p.count!==36||g.groups.length)return;
  mesh.updateWorldMatrix(true,false);
  const m=mesh.matrixWorld.elements,panels=[];
  function point(i){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    return {x:x*m[0]+y*m[4]+z*m[8]+m[12],y:x*m[1]+y*m[5]+z*m[9]+m[13],z:x*m[2]+y*m[6]+z*m[10]+m[14]};
  }
  for(let i=0;i<54;i+=6){
    if(index[i]!==index[i+3]||index[i+2]!==index[i+4])return;
    const points=[point(index[i]),point(index[i+1]),point(index[i+2]),point(index[i+5])];
    if(!points.every(p=>p.y>27&&p.y<32&&p.x<-50&&p.x>-101&&Math.abs(p.z)<107))return;
    panels.push({points,planes:new Float64Array(16)});
  }
  return panels;
}

// Projecting either triangle from the eye gives a cone. If the projection
// is convex and the two triangles share their diagonal, their union fills
// all four edge planes. Skip edge-on/folded panels, never fill a gap.
function project(panel,eye,parallel){
  const p=panel.points,d=panel.planes;
  for(let j=0;j<4;j++){
    const a=p[j],b=p[(j+1)&3],c=p[(j+2)&3],e=p[(j+3)&3];
    // With an orthographic lens all silhouette rays are parallel.
    const ax=parallel?parallel[2]:a.x-eye.x;
    const ay=parallel?parallel[6]:a.y-eye.y;
    const az=parallel?parallel[10]:a.z-eye.z;
    const bx=b.x-a.x,by=b.y-a.y,bz=b.z-a.z;
    const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
    const side=x*(c.x-a.x)+y*(c.y-a.y)+z*(c.z-a.z);
    const scale=Math.sign(side)/Math.sqrt(x*x+y*y+z*z);
    if(!(side*scale>.03&&(x*(e.x-a.x)+y*(e.y-a.y)+z*(e.z-a.z))*scale>.03))return false;
    const k=j*4;
    d[k]=x*scale;d[k+1]=y*scale;d[k+2]=z*scale;
    // The slack accounts for the complete animated cylinder, including
    // partial-pixel MSAA coverage. Distances are world-space metres.
    d[k+3]=(MID*y-a.x*x-a.y*y-a.z*z)*scale
           -R*Math.sqrt(d[k]*d[k]+d[k+2]*d[k+2])-H*Math.abs(d[k+1])-.01;
  }
  return true;
}

export function roofCover(model){
  let mesh;
  model?.traverse(o=>{if(o.isMesh&&o.material?.name==='Dachblech')mesh=o});
  const panels=mesh&&panelsOf(mesh);
  if(!panels)return null;
  const transform=mesh.matrixWorld.clone(),valid=[],fringe=[];
  let left,right,front,back;
  return {
    begin(camera){
      const parallel=camera.isOrthographicCamera?camera.matrixWorldInverse.elements:null;
      if(camera.parent||camera.position.y<50||(parallel?parallel[6]<.2:!camera.isPerspectiveCamera))return false;
      for(let node=mesh;node;node=node.parent)if(!node.visible)return false;
      const mat=mesh.material;
      if(!mat.visible||mat.transparent||mat.alphaTest||mat.clippingPlanes?.length||mat.side!==2||
         !mat.depthWrite||!mat.colorWrite||mesh.geometry.drawRange.start!==0||mesh.geometry.drawRange.count<54||
         !mesh.layers.test(camera.layers)||!mesh.matrixWorld.equals(transform))return false;
      const eye=camera.position,v=camera.matrixWorldInverse.elements;
      left=front=Infinity;right=back=-Infinity;valid.length=0;
      for(const panel of panels){
        let clipped=false;
        for(const p of panel.points){
          // A near-clipped panel cannot reliably obscure a whole silhouette.
          if(v[2]*p.x+v[6]*p.y+v[10]*p.z+v[14]>=-camera.near-.1){clipped=true;break}
          const s=p.y/(parallel?parallel[6]:eye.y-p.y);
          const x=p.x+s*(parallel?-parallel[2]:p.x-eye.x);
          const z=p.z+s*(parallel?-parallel[10]:p.z-eye.z);
          left=Math.min(left,p.x,x);right=Math.max(right,p.x,x);
          front=Math.min(front,p.z,z);back=Math.max(back,p.z,z);
        }
        if(!clipped&&project(panel,eye,parallel))valid.push(panel.planes);
      }
      return valid.length>0;
    },
    // Must be called immediately before testing seats in this cell.
    // 0 = occluded, -1 = mixed, 2 = no occlusion.
    cell(c){
      fringe.length=0;
      const {x,y,z,rx,ry,rz}=c;
      if(x+rx<left||x-rx>right||z+rz<front||z-rz>back||y-ry<0||y+ry>24)return 2;
      panel:for(let i=0;i<valid.length;i++){
        const d=valid[i];
        let all=true;
        for(let k=0;k<16;k+=4){
          const a=d[k],b=d[k+1],e=d[k+2];
          const distance=a*x+b*y+e*z+d[k+3];
          const span=Math.abs(a)*rx+Math.abs(b)*ry+Math.abs(e)*rz;
          if(distance < -span)continue panel;
          if(distance < span)all=false;
        }
        if(all)return 0;
        fringe.push(d);
      }
      return fringe.length?-1:2;
    },
    hidden(x,y,z){
      for(let i=0;i<fringe.length;i++){
        const d=fringe[i];
        if(d[0]*x+d[1]*y+d[2]*z+d[3]>=0&&d[4]*x+d[5]*y+d[6]*z+d[7]>=0&&
           d[8]*x+d[9]*y+d[10]*z+d[11]>=0&&d[12]*x+d[13]*y+d[14]*z+d[15]>=0)return true;
      }
      return false;
    }
  };
}
