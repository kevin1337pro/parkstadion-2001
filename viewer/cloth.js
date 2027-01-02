const {sin,cos,PI}=Math;

// Each worker-owned frame contains both attributes of every flag and
// staff, followed by the banner positions. Only the back frame travels.
export function bindFrame(frame,parts,banner){
  let at=0;
  for(const part of parts){
    const n=part.size;
    part.dst=frame.subarray(at,at+n);
    part.out=frame.subarray(at+n,at+2*n);
    at+=2*n;
  }
  if(banner)banner.dst=frame.subarray(at);
}

export function moveStaff(b,flags){
  const {base:src,dst:out,norm:n,out:norm,which}=b;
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
}

export function moveFence(b,t){
  const {ids,base:src,dst:out,slack}=b;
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
}

export function movePanel(f,t) {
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
