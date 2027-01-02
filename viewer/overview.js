import {Box3,Sphere,BufferAttribute,BufferGeometry,Mesh,Group,DataTexture,FloatType,RGBAFormat,Vector3,Matrix4} from 'three';

// Mobile cameras see hundreds of tiny, static surfaces at once. Keep
// their original local coordinates and PBR values. A per-vertex index
// selects the original translation and material instead of a new draw call.
function surface(base,atlas){
  const mat=base.clone(),key=base.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'-stadium-batch';
  mat.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.uniforms.stadiumTable=atlas;
    const table='uniform highp sampler2D stadiumTable;\n';
    shader.vertexShader=table+'attribute float surfaceId; flat out int panelId;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        panelId=int(surfaceId);
        vec3 transformed=position+texelFetch(stadiumTable,ivec2(panelId,2),0).xyz;
      `)
      .replace('#include <project_vertex>',`
        // Use the same camera-relative translation as the individual mesh.
        // Adding a large world offset before projection loses precision.
        mat4 localView=modelViewMatrix;
        localView[3]=texelFetch(stadiumTable,ivec2(panelId,3),0);
        vec4 mvPosition=localView*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
      `);
    shader.fragmentShader=table+'flat in int panelId;\n'+shader.fragmentShader
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',`
        vec4 basePanel=texelFetch(stadiumTable,ivec2(panelId,0),0);
        vec4 lightPanel=texelFetch(stadiumTable,ivec2(panelId,1),0);
        vec4 diffuseColor=vec4(basePanel.rgb,opacity);
      `)
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance=lightPanel.rgb;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=basePanel.a;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=lightPanel.a;');
  };
  return mat;
}

function join(parts,atlas){
  let vertices=0,indices=0;
  const source=parts[0].mesh.material;
  for(const {mesh:{geometry:g}} of parts){
    vertices+=g.attributes.position.count;
    indices+=g.index.count;
  }
  const pos=new Float32Array(3*vertices),normal=new Float32Array(3*vertices);
  const uv=source.map?new Float32Array(2*vertices):null;
  const id=new Uint16Array(vertices);
  const faces=vertices>65534?new Uint32Array(indices):new Uint16Array(indices);
  const bounds=new Box3(),box=new Box3();
  let at=0,start=0;
  for(const part of parts){
    const {mesh,slot}=part;
    part.start=start;
    const g=mesh.geometry,a=g.attributes,end=at+a.position.count;
    // Three uses the centre for sorting even with frustumCulled=false.
    // Reuse the source bounds instead of scanning the vertices on first use.
    if(!g.boundingBox)g.computeBoundingBox();
    bounds.union(box.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld));
    pos.set(a.position.array,3*at);normal.set(a.normal.array,3*at);
    if(uv)uv.set(a.uv.array,2*at);
    id.fill(slot,at,end);
    const ix=g.index.array;
    for(let i=0;i<ix.length;i++)faces[start++]=ix[i]+at;
    part.end=start;at=end;
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(pos,3));
  geometry.setAttribute('normal',new BufferAttribute(normal,3));
  geometry.setAttribute('surfaceId',new BufferAttribute(id,1));
  if(uv)geometry.setAttribute('uv',new BufferAttribute(uv,2));
  geometry.setIndex(new BufferAttribute(faces,1));
  geometry.boundingBox=bounds;
  geometry.boundingSphere=bounds.getBoundingSphere(new Sphere());
  const batch=new Mesh(geometry,[surface(source,atlas)]);
  batch.matrixAutoUpdate=false;batch.frustumCulled=false;
  batch.receiveShadow=true;
  return batch;
}

const plainGeometry=a=>a&&!a.isInterleavedBufferAttribute&&a.array instanceof Float32Array;

function build(model,fans){
  const byType=new Map();
  for(const node of model.children){
    const name=node.userData.name||node.name;
    // Scoreboard screens and their backplates rely on the same depth
    // ordering as their individual source materials at grazing angles.
    if(node===fans||/^(Spieltag|Abschiedsgruß|Spielfeld|Anzeigen)/.test(name))continue;
    const ranged=/^(Umfeld|Betonoval|Stadionwall)/.test(name);
    const layer=/^Dach/.test(name)?'roof':/^(Umfeld|Berger[ _]Feld)/.test(name)?'site':'bowl';
    node.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.children.length||!mesh.visible)return;
      const g=mesh.geometry,a=g.attributes,m=mesh.material;
      if(!m.isMeshStandardMaterial||m.isMeshPhysicalMaterial||m.transparent||m.alphaTest||!m.depthWrite||
         !mesh.receiveShadow||m.vertexColors||m.normalMap||m.aoMap||m.metalnessMap||m.roughnessMap||
         m.emissiveMap||m.lightMap||m.bumpMap||m.displacementMap||m.alphaMap||m.opacity!==1)return;
      if(!g.index||g.groups.length||!plainGeometry(a.position)||!plainGeometry(a.normal)||
         (m.map&&(!plainGeometry(a.uv)||m.map.channel!==0))||a.position.count>4600||
         (ranged&&g.index.count>=24000))return;
      const matrix=mesh.matrixWorld;
      if(!new Matrix4().copyPosition(matrix).equals(matrix))return;
      const key=[layer,m.side,m.map?.id??0,m.customProgramCacheKey()].join('/');
      let group=byType.get(key);
      if(!group){group=[];byType.set(key,group)}
      group.push({node,mesh,visible:true});
    });
  }
  const sets=[...byType.values()].filter(g=>g.length>1);
  const parts=sets.flat(),n=parts.length,data=new Float32Array(4*4*n);
  // Cycle three small tables so a camera move never overwrites the
  // translations a previous frame is still reading on the GPU.
  const tables=Array.from({length:3},()=>new DataTexture(data,n,4,RGBAFormat,FloatType));
  const atlas={value:tables[0]};
  let cursor=0;
  const root=new Group(),layers=[];
  root.visible=false;
  const point=new Vector3();
  for(let i=0;i<n;i++){
    const p=parts[i],m=p.mesh.material;
    p.slot=i;
    m.color.toArray(data,4*i);data[4*i+3]=m.roughness;
    point.set(m.emissive.r,m.emissive.g,m.emissive.b).multiplyScalar(m.emissiveIntensity).toArray(data,4*(n+i));
    data[4*(n+i)+3]=m.metalness;
    point.setFromMatrixPosition(p.mesh.matrixWorld).toArray(data,4*(2*n+i));
    data[4*(3*n+i)+3]=1;
  }
  for(const group of sets){
    const mesh=join(group,atlas);
    root.add(mesh);
    layers.push({mesh,parts:group,pool:[]});
  }
  const previous=new Matrix4();
  return {root,parts,layers,update(cam){
    if(previous.equals(cam.matrixWorldInverse))return;
    previous.copy(cam.matrixWorldInverse);
    for(let i=0;i<n;i++){
      point.setFromMatrixPosition(parts[i].mesh.matrixWorld).applyMatrix4(previous).toArray(data,4*(3*n+i));
    }
    atlas.value=tables[cursor];cursor=(cursor+1)%tables.length;
    atlas.value.needsUpdate=true;
  },dispose(){
    for(const table of tables)table.dispose();
    for(const mesh of root.children){mesh.geometry.dispose();mesh.material[0].dispose()}
  }};
}

// Use the original world-box tests, then submit contiguous index ranges.
// Nearby offscreen ranges may be drawn together. A disabled model layer
// is always a hard break, even if it is only a single triangle.
function select(layer,wide){
  const {mesh,pool,parts}=layer,ranges=mesh.geometry.groups;
  let run=null;
  ranges.length=0;
  for(const p of parts){
    if(!p.node.visible){run=null;continue}
    if(!p.mesh.visible)continue;
    if(!run||(!wide&&p.start-run.start-run.count>3456)){
      run=pool[ranges.length]??={materialIndex:0,start:0,count:0};
      run.start=p.start;ranges.push(run);
    }
    run.count=p.end-run.start;
  }
  mesh.visible=!!ranges.length;
}

export function overview(scene,model,fans){
  let groups,previousNight;
  function prepare(night){
    if(!groups||previousNight!==night){
      if(groups){scene.remove(groups.root);groups.dispose()}
      groups=build(model,fans);previousNight=night;
      scene.add(groups.root);
    }
  }
  return (cam,night,draw,visible,masked)=>{
    // Prepare before culling so the first camera never limits later ones.
    prepare(night);
    cam.updateMatrixWorld();
    groups.update(cam);
    const {parts,layers,root}=groups;
    function render(){
      for(const layer of layers)select(layer,!visible);
      for(const part of parts){part.visible=part.mesh.visible;part.mesh.visible=false}
      root.visible=true;
      try{draw()}
      finally{
        root.visible=false;
        for(const part of parts)part.mesh.visible=part.visible;
      }
    }
    if(visible)visible(cam,render,masked);
    else render();
  };
}
