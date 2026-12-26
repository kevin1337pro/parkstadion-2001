import * as T from 'three';
const axis='varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}';
// Sky colours are authored in display sRGB. Undo the toe of the neutral
// response curve before compositing sky and linear, scene-referred radiance.
function linearSky(mat,exposure) {
  if(!mat.uniforms.stadiumExposure){
    mat.uniforms.stadiumExposure={value:1};
    mat.fragmentShader='vec4 skyPix;uniform float stadiumExposure;\n'+mat.fragmentShader
      .replaceAll('gl_FragColor','skyPix').replace(/void main\s*\(\s*\)/,'void baseSky()')+`
    void main(){
       baseSky();
       vec3 c=sRGBTransferEOTF(vec4(skyPix.rgb,1.)).rgb;
       float b=max(0.,min(min(c.r,c.g),c.b));
       float toe=b<.04?sqrt(b*.16)-b:.04;
       gl_FragColor=vec4((c+toe)/stadiumExposure,1.);
    }`;
    mat.needsUpdate=true;
  }
  mat.uniforms.stadiumExposure.value=exposure;
}
export function cameraEffects(renderer){
  renderer._parkHDR=!!(renderer.extensions.has('EXT_color_buffer_float')&&renderer.extensions.has('OES_texture_float_linear')&&!matchMedia('(pointer:coarse)').matches);
  if(!renderer._parkHDR)return (scene,cam)=>renderer.render(scene,cam);
  // Half-float colour with a resolved depth attachment for contact shadows.
  const source=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:Math.min(4,renderer.capabilities.maxSamples),
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  const fog=[4,8,16,32].map(()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false}));
  const size=new T.Vector2(),screen=new T.Scene(),lens=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;screen.add(quad);
  function stage(uniforms,fragmentShader){
    return new T.ShaderMaterial({depthWrite:false,depthTest:false,toneMapped:false,vertexShader:axis,fragmentShader:'varying vec2 p;\n'+fragmentShader,uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,value])=>[k,{value}]))});
  }
  const scatter=stage({sourceMap:null,stepSize:new T.Vector2(),threshold:0},`
    uniform sampler2D sourceMap;
    uniform vec2 stepSize;
    uniform float threshold;
    vec3 contribution(vec2 offset){
      vec3 c=texture2D(sourceMap,p+stepSize*offset).rgb;
      if(threshold>0.){
        float power=max(c.r,max(c.g,c.b));
        c*=smoothstep(threshold*.65,threshold*2.,power)*min(1.,5.5/max(.01,power));
      }
      return c;
    }
    void main(){
      vec3 glow=contribution(vec2(0.))*.20;
      glow+=.125*(contribution(vec2(-1,0))+contribution(vec2(1,0))+contribution(vec2(0,-1))+contribution(vec2(0,1)));
      glow+=.075*(contribution(vec2(-1,-1))+contribution(vec2(1,-1))+contribution(vec2(1,1))+contribution(vec2(-1,1)));
      gl_FragColor=vec4(glow,1.);
    }`);
  const final=stage({photons:source.texture,distanceMap:source.depthTexture,
    haze0:fog[0].texture,haze1:fog[1].texture,haze2:fog[2].texture,haze3:fog[3].texture,
    inverseSize:new T.Vector2(),focus:0,night:0,expVal:1,view:new T.Vector3()},`
    uniform sampler2D photons,distanceMap,haze0,haze1,haze2,haze3;
    uniform float expVal,night,focus;
    uniform vec2 inverseSize;
    uniform vec3 view;
    float metres(vec2 pt){
      float z=texture2D(distanceMap,pt).r;
      return view.x/(1.-z*(1.-view.x/view.y));
    }
    // Paired samples reject planar slopes. Bound the depth differences in
    // world units to prevent silhouettes from casting shadows into the sky.
    float valley(vec2 off,float depth,float width){
      vec2 z=depth-vec2(metres(p+off),metres(p-off));
      vec2 w=smoothstep(width*.08,width*.88,z)*(1.-smoothstep(width*1.3,width*7.,z));
      return (w.x+w.y)*smoothstep(.0,width*.78,z.x+z.y);
    }
    vec3 response(vec3 c){
      c=max(vec3(.0),c*expVal);
      float x=min(c.r,min(c.g,c.b));
      c-=x<.08?x-6.25*x*x:.04;
      float peak=max(c.r,max(c.g,c.b));
      if(peak>.76){
        float n=1.-.0576/(peak-.52);
        c=mix(c*n/peak,vec3(n),1.-1./(1.+.15*(peak-n)));
      }
      return c;
    }
    void main(){
      vec4 raw=texture2D(photons,p);
      vec3 c=raw.rgb;
      float z=metres(p);
      if(z<550.){
        float r=clamp(.24/(view.z*z),2.,18.);
        float w=clamp(r*view.z*z,.002,1.);
        vec2 dr=inverseSize*r;
        float ao=valley(dr*vec2(.31,.09),z,.34*w)+valley(dr*vec2(-.09,.31),z,.34*w)
                +valley(dr*vec2(.59,.79),z,w)+valley(dr*vec2(-.79,.59),z,w);
        c*=1.-min(.33,.072*ao);
      }
      vec3 detail=texture2D(photons,p+vec2(inverseSize.x,0.)).rgb+texture2D(photons,p-vec2(inverseSize.x,0.)).rgb
                 +texture2D(photons,p+vec2(0.,inverseSize.y)).rgb+texture2D(photons,p-vec2(0.,inverseSize.y)).rgb;
      c+=.16*clamp(raw.rgb-detail*.25,-.29*c,.38*c);
      if(focus>.01){
        float falloff=abs(1./focus-1./max(.17,z));
        float blur=min(5.,falloff*5.2)/(2160.*inverseSize.y);
        if(blur>.5){
          vec3 bokeh=vec3(0.);
          vec2 offset=vec2(0.,1.);
          for(int i=1;i<=16;i++){
            offset=mat2(-.73737,.67549,-.67549,-.73737)*offset;
            vec2 point=p+offset*blur*sqrt(float(i)/16.)*inverseSize;
            bokeh+=texture2D(photons,point).rgb;
          }
          c=mix(c,bokeh*.0625,smoothstep(.5,1.8,blur)*.92);
        }
      }
      vec3 glow=texture2D(haze0,p).rgb*.26+texture2D(haze1,p).rgb*.29+
                texture2D(haze2,p).rgb*.25+texture2D(haze3,p).rgb*.20;
      c+=glow*mix(.048,.175,night);
      vec2 d=(p-.5)*vec2(1.13,.91);
      float crop=dot(d,d);
      c*=1.-(.22+.13*night)*crop;
      c=response(c);
      c=linearToOutputTexel(vec4(c,1.)).rgb;
      float y=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(y),c,1.025);
      c+=night*(vec3(.003,.008,.018)*(1.-smoothstep(.08,.51,y))+vec3(.009,.002,-.006)*smoothstep(.54,.91,y));
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      gl_FragColor=vec4(c+grain*(.006+.004*night),raw.a);
    }`);
  function pass(material,dest){
    quad.material=material;renderer.setRenderTarget(dest);renderer.render(screen,lens);
  }
  return (scene,cam,night,dome)=>{
    if(!cam.isPerspectiveCamera){renderer.render(scene,cam);return}
    renderer.getDrawingBufferSize(size);
    const {x:w,y:h}=size;
    linearSky(dome.material,renderer.toneMappingExposure);
    source.setSize(w,h);
    renderer.setRenderTarget(source);
    renderer.render(scene,cam);
    let tex=source.texture;
    for(let i=0;i<4;i++){
      const target=fog[i],divisor=4<<i;
      target.setSize(Math.max(1,w/divisor|0),Math.max(1,h/divisor|0));
      scatter.uniforms.sourceMap.value=tex;
      scatter.uniforms.stepSize.value.set(.36/target.width,.36/target.height);
      scatter.uniforms.threshold.value=i===0?(night?.96:1.55):0;
      pass(scatter,target);
      tex=target.texture;
    }
    const u=final.uniforms;
    u.focus.value=cam.userData.focus||0;u.night.value=night?1:0;u.expVal.value=renderer.toneMappingExposure;
    u.inverseSize.value.set(1/w,1/h);
    u.view.value.set(cam.near,cam.far,2/(cam.projectionMatrix.elements[5]*h));
    pass(final,null);
  };
}
