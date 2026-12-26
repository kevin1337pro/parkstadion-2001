import {Vector3} from 'three';
export function soundscape(button,toast){
 let context,loop,filter,master,pan,source,enabled=false,loading=false;
 const right=new Vector3();
 const icon=button.querySelector('use');
 function status(){
   button.setAttribute('aria-pressed',String(enabled));
   button.title=enabled?'Stadionton ausschalten (T)':'Stadionton einschalten (T)';
   button.setAttribute('aria-label',button.title);
   button.disabled=loading;
   icon.setAttribute('href',enabled?'#playingSound':'#mutedSound');
 }
 button.onclick=async()=>{
   try{
     if(!context){
       context=new (window.AudioContext||window.webkitAudioContext)();
       master=context.createGain();master.gain.value=0;
       filter=context.createBiquadFilter();filter.type='lowpass';filter.Q.value=-.8;
       pan=context.createStereoPanner();
       filter.connect(pan).connect(master).connect(context.destination);
     }
     if(!enabled)await context.resume();
     if(!loop){
        loading=true;status();
        const bytes=Uint8Array.from(atob(document.getElementById('soundData').textContent),s=>s.charCodeAt(0));
        loop=await context.decodeAudioData(bytes.buffer);
     }
     if(!enabled){
       source=context.createBufferSource();
       source.buffer=loop;source.loop=true;source.loopEnd=Math.min(24,loop.duration);
       source.connect(filter);source.start(0,0);
     }else{
       master.gain.setTargetAtTime(0,context.currentTime,.045);
       source.stop(context.currentTime+.22);
     }
     enabled=!enabled;
   }catch(e){enabled=false;toast('Der Stadionton lässt sich in diesem Browser nicht abspielen.')}
   finally{loading=false;status();button.dispatchEvent(new Event('soundchange'))}
 };
 status();
 return (cam,visible)=>{
   button.hidden=!visible;
   if(!context||!enabled)return;
   if(!visible||document.hidden){
     if(context.state==='running')context.suspend().catch(()=>{});
     return;
   }
   if(context.state==='suspended')context.resume().catch(()=>{});
   const t=context.currentTime,p=cam.position;
   const near=Math.min(1,Math.hypot(p.x,p.y-11,p.z+112)/200);
   const distance=Math.hypot(p.x,p.y*1.65,p.z);
   const spread=1/(1+Math.pow(Math.max(0,distance-128)/159,1.52));
   const stereo=right.set(1,0,0).applyQuaternion(cam.quaternion);
   const direction=-(p.x*stereo.x+(p.z+112)*stereo.z)/(Math.hypot(p.x,p.z+112)+12);
   pan.pan.setTargetAtTime(.32*direction,t,.095);
   filter.frequency.setTargetAtTime(1200+spread*(13800-8500*near),t,.18);
   master.gain.setTargetAtTime((.82-.21*near)*(.14+.86*spread),t,.19);
 };
}
