import {nearPeople} from './people.js';
// Two displacement fields per vertex describe a quadratic path through three
// anatomically constructed key poses. The per-fan timing uses the original
// position in the stadium, so LOD and culling cannot reset the cycle.
const shader=`
vec3 seat=instanceMatrix[3].xyz;
float seed=fract(dot(seat.xz,vec2(.78133,.3413))+seat.y*.4617);
float freq=fract(dot(seat.xz,vec2(.1274,1.473)));
float norte=smoothstep(83.,105.,-seat.z)*(1.-smoothstep(27.,48.,abs(seat.x)));
float beat=stadiumBeat*.7853981634;
float ripple=beat*7.0 + seat.x*.139 + seat.z*.078;
float localPhase=seed*6.283185307+cos(beat*2.+seat.z*.194)*.42;
float solo=localPhase+beat*floor(3.+freq*7.);
float coordinated=ripple+localPhase*.52;
float wave=mix(sin(solo),sin(coordinated),.54*norte);
float progress=clamp(.435+.426*wave+.115*sin(beat*2.0+seat.z*.328),0.,1.);
float vital=.965+.035*sin(seat.x*3.114+seat.z);
float h=max(0.,position.y);
fanPoint=position;
vec3 transformed=position+progress*(_arm+(1.0-progress)*_bend);
float weight=smoothstep(.35,1.34,h);
transformed.x+=weight*(.013+.033*norte)*sin(beat*3.+seat.x*.36+localPhase*.67);
transformed.y+=weight*(norte*.043+.009)*sin(beat*10.+localPhase+ripple);
transformed.y+=norte*.047*pow(max(0.,sin(beat*7.+localPhase*.29+seat.z*.13)),3.);
transformed.z+=weight*.015*cos(beat*4.+localPhase+seat.x*.24);
#ifdef USE_COLOR
  vColor.rgb*=vital*(.78+.38*seed);
  vColor.rb*=vec2(.962+.094*freq,1.07-.14*freq);
#endif
`;
export function cheer(root){
 const clock={value:0},flood={value:0},animated=new Set();
 const near=nearPeople(root,flood);
 root.traverse(o=>{
   if(o.geometry?.attributes._local)return;
   if(!o.isInstancedMesh||!o.geometry.attributes._arm||!o.geometry.attributes._bend)return;
   const mat=o.material;
   if(animated.has(mat))return;
   animated.add(mat);
   mat.onBeforeCompile=program=>{
      program.uniforms.stadiumBeat=clock;program.uniforms.stadiumDusk=flood;
      program.fragmentShader='varying vec3 fanPoint;uniform float stadiumDusk;\n'+program.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(.105,.122,.16)*stadiumDusk*diffuseColor.rgb;');
      program.fragmentShader=program.fragmentShader.replace('#include <opaque_fragment>',`
        float distanceFromEye=length(vViewPosition);
        if(distanceFromEye<22.){
          vec3 a=diffuseColor.rgb;
          float skin=smoothstep(.03,.14,a.r-a.b)*(1.-smoothstep(.54,.91,a.g));
          float edge=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.7);
          vec3 key=normalize((viewMatrix*vec4(.42,.56,.66,0.)).xyz);
          float lamp=max(0.,dot(key,normal));
          vec3 coord=fanPoint*vec3(650.,510.,460.);
          vec3 weave=sin(coord)*(1.-smoothstep(vec3(.7),vec3(3.),fwidth(coord)));
          float cloth=dot(weave,vec3(.033,.039,.026));
          float aa=1.-smoothstep(9.,22.,distanceFromEye);
          float spec=pow(max(0.,dot(normal,normalize(normalize(vViewPosition)+key))),17.);
          vec3 detail=a*(vec3(.042,.069,.11)*edge + vec3(.23,.18,.14)*lamp*lamp*stadiumDusk);
          detail+=vec3(.028,.036,.055)*edge*(.4+lamp*1.4);
          detail+=skin*(vec3(.056,.026,.015)*lamp*lamp+vec3(.090,.076,.064)*spec);
          outgoingLight+=(detail+outgoingLight*cloth*(1.-skin))*aa;
        }
        outgoingLight*=.73+.27*smoothstep(.34,1.36,fanPoint.y);
        #include <opaque_fragment>`);
      program.vertexShader='varying vec3 fanPoint;uniform float stadiumBeat;\nattribute vec3 _arm;\nattribute vec3 _bend;\n'+program.vertexShader.replace('#include <begin_vertex>',shader);
   };
   mat.customProgramCacheKey=()=> 'parkstadion-kurve-2001';
   mat.needsUpdate=true;
 });
 return (t,night)=>{near(t);clock.value=t%8;flood.value=night?1:0};
}
