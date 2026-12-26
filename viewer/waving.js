import {DynamicDrawUsage,Frustum,Sphere,Matrix4,Vector3} from 'three';

// The four animated meshes in basis.glb use local origins. Rest coordinates
// stay untouched, so pausing, scrubbing and changing camera have no drift.
const {sin,cos,abs,round,PI}=Math;
const TAU=2*PI;
const label=o=>o.userData.name||o.name||'';

function buffers(mesh) {
  const g=mesh.geometry, p=g.attributes.position, n=g.attributes.normal;
  const e=mesh.matrixWorld.elements;
  p.setUsage(DynamicDrawUsage);
  if(n)n.setUsage(DynamicDrawUsage);
  if(!g.boundingSphere)g.computeBoundingSphere();
  g.boundingSphere.radius+=3.1;
  if(g.boundingBox)g.boundingBox.expandByScalar(3.1);
  return {mesh,p,n,dst:p.array,base:p.array.slice(),out:n?.array,
    norm:n?.array.slice(),uv:g.attributes.uv?.array,x:e[12],y:e[13],z:e[14]};
}

// Recover each panel's grid from its own UV island. Vertices of reversed
// motifs run in the opposite direction in the texture, never in the cloth.
function sheet(b,number,nx,ny,banner=false) {
  const n=(nx+1)*(ny+1), first=number*n, uv=b.uv;
  let v0=1;
  for(let i=first;i<first+n;++i)v0=Math.min(v0,uv[2*i+1]);
  const ids=new Uint32Array(n);
  const xscale=4096*nx/(banner?2038:1014),yscale=4096*ny/(banner?486:694);
  for(let i=first;i<first+n;++i){
    const u=round(abs(uv[2*i]-uv[2*first])*xscale);
    const v=ny-round((uv[2*i+1]-v0)*yscale);
    ids[u*(ny+1)+v]=3*i;
  }
  return ids;
}

function prepare(b,number,nx,ny,id,grips) {
  const ids=sheet(b,number,nx,ny),src=b.base,m=ny+1;
  const lo=ids[0],hi=ids[ny],tip=ids[nx*m];
  let x=0,y=0,z=0;
  // 7-sided collars, flat normals on two end caps and seven sides.
  for(let i=id*126;i<(id+1)*126;i+=3){
    x+=grips.base[i];y+=grips.base[i+1];z+=grips.base[i+2];
  }
  x=x/42+grips.x;y=y/42+grips.y;z=z/42+grips.z;
  const sx=(src[lo]+b.x-x)/(src[lo+1]+b.y-y);
  const sz=(src[lo+2]+b.z-z)/(src[lo+1]+b.y-y);
  // Pivot at the first rod joint just above the two stationary hands.
  x+=sx*.3995;y+=.3995;z+=sz*.3995;
  const px=x-b.x,py=y-b.y,pz=z-b.z;
  const dx=src[tip]-src[lo],dz=src[tip+2]-src[lo+2],len=Math.hypot(dx,dz);
  // Store stitch-to-stitch increments instead of displacements. Rotating
  // these before integration keeps every horizontal thread inextensible.
  const steps=new Float32Array(ids.length*3);
  for(let i=0;i<ids.length;++i){
    const p=ids[i],q=ids[i-m];
    steps[3*i]=src[p]-(i<m?px:src[q]);
    steps[3*i+1]=src[p+1]-(i<m?py:src[q+1]);
    steps[3*i+2]=src[p+2]-(i<m?pz:src[q+2]);
  }
  // Thread length and the original seam's heading in its mean tangent frame.
  // Leave the first column as positional offsets relative to the grip.
  const ex=dx/len,ez=dz/len;
  for(let i=3*m;i<steps.length;i+=3){
    const a=steps[i],e=steps[i+1],k=steps[i+2];
    steps[i]=Math.hypot(a,e,k);
    steps[i+1]=Math.atan2(e,Math.hypot(a,k));
    steps[i+2]=Math.atan2(ex*k-ez*a,ex*a+ez*k);
  }
  // Every thread starts at the pivot, then travels at most its
  // unstretched length. Its sphere covers every angle of the staff.
  const sphere=new Sphere(new Vector3(x,y,z),0);
  for(let v=0;v<m;v++){
    let length=Math.hypot(steps[3*v],steps[3*v+1],steps[3*v+2]);
    for(let i=v+m;i<ids.length;i+=m)length+=steps[3*i];
    sphere.radius=Math.max(sphere.radius,length+.1);
  }
  // Factor the time-independent terms out of the cloth simulation.
  // sin(time + phase) uses one sin/cos pair per column and cached angles
  // at each stitch. Keep double precision until the final vertex write.
  const phase=id*2.399963+([32,38,42].includes(id)?2.4:0);
  const waves=new Float64Array(11*ids.length);
  for(let u=1;u<=nx;u++)for(let row=0;row<m;row++){
    const q=(u-.5)/nx,v=row/(m-1),h=v-.5,k=11*(u*m+row);
    const ripple=.83*h+.27*cos(3.9*v+phase-2.7*q);
    const crease=-1.13*h+.31*sin(phase+2.6*v);
    waves[k]=cos(ripple);waves[k+1]=sin(ripple);
    waves[k+2]=cos(crease);waves[k+3]=sin(crease);
    waves[k+4]=cos(4.9*h);waves[k+5]=sin(4.9*h);
    waves[k+6]=cos(crease+3.7*h);waves[k+7]=sin(crease+3.7*h);
    waves[k+8]=cos(4.3*v+phase);waves[k+9]=sin(4.3*v+phase);
    waves[k+10]=.092*sin(7.7*v+phase+3.1*q)*sin(3.14159265*q);
  }
  return {b,id,nx,m,ids,steps,x,y,z,px,py,pz,sx,sz,ex,ez,height:src[hi+1]-py,
    phase,small:nx===31,sphere,waves,time:-Infinity,
    dir:(b.uv[2*tip/3]>b.uv[2*lo/3])?1:-1};
}

function movePanel(f,t) {
  const {id,m,nx,steps,ids,px,py,pz,ex,ez,small,phase,b}=f;
  const out=b.dst;
  // The travelling gust and the supporters' chant have different speeds.
  // Neighbours share the main pulse but miss an occasional stroke.
  const gust=.61+.23*sin(2*t-.157*f.x-.077*f.z)+.16*sin(3*t+phase);
  const section=Math.floor((f.x+42)/9);
  const beat=4*t-.109*f.x-.043*f.z+.32*sin(phase)+.35*sin(t+section*.76);
  const local=(small?6:3+id%3)*t+phase+.22*sin(t+phase);
  const grip=(small?.346:.315)*(.64+.36*gust);
  const swing=f.swing=grip*(.80*sin(beat)+.49*sin(local));
  const sway=f.sway=.118*cos(beat+.6*phase)+.071*sin(2*t+phase-.8)+(id===38?.255:0);
  // A pole is stiff at the hand and elastically trails the hand at the tip.
  const flex=f.flex=-(small?.038:.065)*(.74*cos(beat)+.49*cos(local));
  const tilt=f.tilt=(small?.027:.043)*sin(beat+.6*phase);
  const tail=.26*sin(beat-1.11)+.157*cos(3*t+phase);
  const wave=(small?11:8+id%3)*t+phase+.42*sin(2*t+phase);
  const gravity=(small?.177:.132)*(.72+.83*(1-gust));
  for(let v=0;v<m;++v){
    const i=ids[v],x=steps[3*v],y=steps[3*v+1],z=steps[3*v+2];
    const a=swing+flex*y/f.height,b=sway+tilt*y/f.height;
    const r=cos(a)*y-sin(a)*x;
    out[i]=px+cos(a)*x+sin(a)*y;
    out[i+1]=py+cos(b)*r-sin(b)*z;
    out[i+2]=pz+cos(b)*z+sin(b)*r;
  }
  // Integrate unit tangents from the fixed hoist to the free edge.
  // Diagonal wrinkles shift down the cloth, followed by short ripples at
  // the hem. Wind stretches out the folds and partly lifts the lower edge.
  for(let u=1;u<=nx;u++){
    const q=(u-.5)/nx;
    const drag=tail*(.45+.55*q)-.19*ex*cos(beat-1.92*q);
    const heading=wave-8.28*q-.68*sin(phase)*q;
    const amp=(.55+.33*gust)*(.72+.28*q);
    const w=f.waves,crease=2*wave-18.9*q,edge=3*wave-31.4*q,lift=2*wave-16.2*q;
    const sr=sin(heading),cr=cos(heading),sr2=sin(heading+.69),cr2=cos(heading+.69);
    const sc=sin(crease),cc=cos(crease),se=sin(edge),ce=cos(edge),sl=sin(lift),cl=cos(lift);
    for(let i=u*m,stop=i+m;i<stop;++i){
      const p=3*i,k=11*i;
      const yaw=.37*steps[p+2]+drag+amp*(.76*(sr*w[k]+cr*w[k+1])+(.17+.18*q)*(sc*w[k+2]+cc*w[k+3]))
           +(.059+.055*q)*(se*w[k+4]+ce*w[k+5])+w[k+10];
      const pitch=.40*steps[p+1]-gravity*q+.128*q*(sr2*w[k]+cr2*w[k+1])
           +.065*q*(sc*w[k+6]+cc*w[k+7])-.155*ex*swing*(1-q)
           +.078*q*q*(sl*w[k+8]+cl*w[k+9]);
      const horizontal=steps[p]*cos(pitch),dx=horizontal*cos(yaw),dz=horizontal*sin(yaw);
      const j=ids[i],last=ids[i-m];
      out[j]=out[last]+ex*dx-ez*dz;
      out[j+1]=out[last+1]+steps[p]*sin(pitch);
      out[j+2]=out[last+2]+ez*dx+ex*dz;
    }
  }
  // Tangents from adjacent stitches give smooth, changing fold highlights.
  const n=b.out;
  for(let u=0;u<=nx;++u)for(let v=0;v<m;++v){
    const i=u*m+v,p=ids[i],l=ids[u?i-m:i],r=ids[u<nx?i+m:i];
    const a=ids[v?i-1:i],e=ids[v+1<m?i+1:i];
    const x=out[r]-out[l],y=out[r+1]-out[l+1],z=out[r+2]-out[l+2];
    const X=out[e]-out[a],Y=out[e+1]-out[a+1],Z=out[e+2]-out[a+2];
    const A=y*Z-z*Y,B=z*X-x*Z,C=x*Y-y*X;
    const k=f.dir/Math.sqrt(A*A+B*B+C*C+1e-20);
    n[p]=A*k;n[p+1]=B*k;n[p+2]=C*k;
  }
}

function staffs(b,flags) {
  // Blender split tubes by material on export. Match once against the
  // measured mast axes in world coordinates, including the small collars.
  const src=b.base,out=b.dst,n=b.norm,norm=b.out;
  const which=new Uint8Array(b.p.count);
  for(let i=0;i<src.length;i+=3){
    const x=src[i]+b.x,y=src[i+1]+b.y,z=src[i+2]+b.z;
    let err=Infinity;
    for(const f of flags){
      const h=y-f.y,dx=x-f.x-f.sx*h,dz=z-f.z-f.sz*h;
      const d=dx*dx+dz*dz;
      if(d<err){err=d;which[i/3]=h>.025?f.id+1:0}
    }
    const f=flags[which[i/3]-1];
    if(f)f.sphere.radius=Math.max(f.sphere.radius,.1+Math.hypot(x-f.x,y-f.y,z-f.z));
  }
  return ()=>{
    for(let i=0;i<src.length;i+=3){
      const key=which[i/3];
      if(!key||!flags[key-1].changed)continue;
      const f=flags[key-1],px=f.x-b.x,py=f.y-b.y,pz=f.z-b.z;
      const x=src[i]-px,y=src[i+1]-py,z=src[i+2]-pz;
      const a=f.swing+f.flex*y/f.height,tilt=f.sway+f.tilt*y/f.height;
      const ca=cos(a),sa=sin(a),cb=cos(tilt),sb=sin(tilt);
      const r=ca*y-sa*x;
      out[i]=px+ca*x+sa*y;out[i+1]=py+cb*r-sb*z;
      out[i+2]=pz+cb*z+sb*r;
      const d=ca*n[i+1]-sa*n[i];
      norm[i]=ca*n[i]+sa*n[i+1];norm[i+1]=cb*d-sb*n[i+2];
      norm[i+2]=cb*n[i+2]+sb*d;
    }
  };
}

function fence(b) {
  const ids=Array.from({length:8},(_,k)=>sheet(b,k,72,12,true));
  const src=b.base,out=b.dst;
  const slack=Float32Array.from({length:73},(_,u)=>sin(4*PI*(u/72-.018)/.962)**2);
  return t=>{
    for(let k=0;k<8;++k){
      const panel=ids[k];
      for(let u=0;u<=72;++u){
        const q=u/72,wind=.55*sin(6*t-9*q+k)+.34*sin(9*t-14*q+k*.39)+.1;
        const offset=wind*slack[u];
        for(let v=0;v<=12;++v){
          const p=panel[u*13+v],a=offset*(.74+.26*cos(PI*v/12))
            +.24*slack[u]*(1-v/12)*sin(9*t-19*q+v*.17+k*.8);
          out[p]=src[p]+.043*a*b.norm[p];out[p+1]=src[p+1]+.016*a;
          out[p+2]=src[p+2]+.043*a*b.norm[p+2];
        }
      }
    }
  };
}

export function wavingFlags(model) {
  model.updateMatrixWorld(true);
  let large,small,banners;
  const rods=[];
  model.traverse(o=>{
    if(!o.isMesh)return;
    const name=label(o);
    if(/Schwenkfahnen/.test(name))large=o;
    else if(/Handfahnen/.test(name))small=o;
    else if(/Fahnentücher/.test(name))banners=o;
    else if(/Fahnenstangen/.test(name+' '+label(o.parent)))rods.push(o);
  });
  const grips=rods.find(o=>o.geometry.attributes.position.count===1806);
  if(!grips||large?.geometry.attributes.position.count!==24111||
     small?.geometry.attributes.position.count!==13824)return ()=>{};
  const L=buffers(large),S=buffers(small),P=rods.map(buffers);
  const G=P[rods.indexOf(grips)],flags=[];
  for(let i=0;i<43;++i)flags.push(i<19?prepare(L,i,46,26,i,G):prepare(S,i-19,31,17,i,G));
  const move=P.filter(p=>p!==G).map(p=>staffs(p,flags));
  const animated=[L,S,...P.filter(p=>p!==G)];
  const B=banners?.geometry.attributes.position.count===7592?buffers(banners):null;
  const flutter=B?fence(B):null;
  const clip=new Matrix4(),frustum=new Frustum();
  let bannerTime=-Infinity;
  return (seconds,camera,shadows)=>{
    if(!large.visible||!model.visible||!Number.isFinite(seconds))return;
    if(!shadows){
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const t=(seconds%8)*TAU/8;
    let changed=false;
    for(const f of flags){
      f.changed=f.time!==seconds&&(shadows||frustum.intersectsSphere(f.sphere));
      if(!f.changed)continue;
      movePanel(f,t);f.time=seconds;changed=true;
    }
    if(changed){
      for(const rod of move)rod();
      for(const p of animated){p.p.needsUpdate=true;p.n.needsUpdate=true}
    }
    if(flutter&&bannerTime!==seconds&&(shadows||frustum.intersectsObject(banners))){
      flutter(t);B.p.needsUpdate=true;bannerTime=seconds;
    }
  };
}
