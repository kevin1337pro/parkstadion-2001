import * as T from 'three';
export function makeSky(light){
 const shader=new T.ShaderMaterial({
  uniforms:{source:{value:light.position.clone().normalize()},cloudCover:{value:0}},
  side:T.BackSide,depthWrite:false,depthTest:true,toneMapped:false,
  vertexShader:`
    varying vec3 ray;
    void main() {
      ray=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }
  `,
  fragmentShader:`
    uniform vec3 source;
    uniform float cloudCover;
    varying vec3 ray;
    float rand2(vec2 p){
      vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
      v+=dot(v,v.yzx+33.33);
      return fract((v.x+v.y)*v.z);
    }
    float noise2(vec2 p){
      vec2 i=floor(p),u=fract(p);
      u=u*u*(3.-2.*u);
      return mix(mix(rand2(i),rand2(i+vec2(1.,0.)),u.x),
        mix(rand2(i+vec2(0.,1.)),rand2(i+1.),u.x),u.y);
    }
    float fbm(vec2 p){
      float s=0., a=.5;
      for(int i=0;i<6;i++) {
        s+=a*noise2(p); p=mat2(1.65,-1.25,1.25,1.65)*p+vec2(18.9,7.63); a*=.52;
      }
      return s;
    }
    void main(){
      vec3 d=normalize(ray);
      float y=d.y;
      float c=cloudCover;
      vec3 low=mix(vec3(.79,.85,.89),vec3(.94,.95,.94),smoothstep(-1.,-.12,y));
      if(y<-.03){gl_FragColor=vec4(low,1.);return;}
      float h=max(y,0.);
      float cosSun=dot(source,d), haze=pow(1.-h,3.8);
      vec3 zenith=mix(vec3(.215,.47,.72),vec3(.48,.605,.72),c);
      vec3 horizon=mix(vec3(.929,.945,.955),vec3(.893,.916,.925),c);
      vec3 color=mix(zenith,horizon,haze*.78+pow(1.-h,1.8)*.22);
      vec2 p=d.xz/(h+.024)*.82;
      vec2 w=p+vec2(7.21,17.33);
      float f=fbm(w*.73+vec2(.26*noise2(p*.82),.12));
      vec2 wisps=vec2(w.x*.52+w.y*.35,w.y*1.35-w.x*.40);
      float thin=fbm(wisps*1.46+f*vec2(.94,2.1));
      float m=smoothstep(.495-.17*c,.782-.15*c,.64*f+.36*thin);
      vec3 clouds=mix(vec3(.975,.979,.985),vec3(.64,.706,.793),smoothstep(.59,.86,f+.09*c));
      float veil=smoothstep(.43,.7,thin)*.29+.011;
      float alpha=min(1.,m*(.79+.18*c)+veil*(1.-m))*smoothstep(0.,.157,h);
      color=mix(color,clouds,alpha);
      vec3 halo=vec3(1.,.817,.57)*(.105*pow(max(0.,cosSun),5.)+.26*pow(max(0.,cosSun),45.));
      float sun=smoothstep(.99989,.99997,cosSun);
      color+=halo*(1.-.88*c)*(1.-alpha*.65);
      color=mix(color,vec3(1.,.998,.963),sun*(1.-c));
      color=mix(low,color,smoothstep(-.03,.024,y));
      color+=(rand2(gl_FragCoord.xy)-.5)/255.;
      gl_FragColor=vec4(color,1.);
    }
  `
 });
 const mesh=new T.Mesh(new T.SphereGeometry(10450,44,28),shader);
 mesh.frustumCulled=false;mesh.renderOrder=999;
 return mesh;
}
