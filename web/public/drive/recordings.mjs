// A single RMS-balanced, cross-faded loop. No second layer beating against it.
export function driftEnvelope(){
 let level=0,since=-1,last=-1,latched=false
 return function(g,t,run){
  if(!run){level=0;latched=false;since=-1;last=t;return 0}
  const dt=Math.min(.12,Math.max(0,t-last))
  last=t
  const angle=Math.abs(g.slip)
  const active=g.air<.22&&g.impact<.05&&!g.gravel&&
   (g.donut>(latched?.21:.5)||g.v>8&&angle>(latched?.083:.16))
  if(active){latched=true;since=t}
  else if(t-since>.19)latched=false
  const target=active?Math.min(1,Math.max(g.donut,.59+angle*.78)):latched?level:0
  level+=(target-level)*(1-Math.exp(-dt*(target>level?12:5.6)))
  return level
 }
}
export function recordings(ac,out){
 const samples={}
 let source,gain
 for(const key of ['rubber-slide','crumple','pressure']){
  fetch('./assets/'+key+'.wav?v=3').then(r=>r.arrayBuffer()).then(a=>ac.decodeAudioData(a)).then(buf=>{
   if(key!=='rubber-slide'){samples[key]=buf;return}
   source=ac.createBufferSource();gain=ac.createGain()
   gain.gain.value=0;source.buffer=buf;source.loop=true
   source.connect(gain);gain.connect(out);source.start()
  }).catch(()=>{})
 }
 function tyres(slip,speed){
  if(!source)return false
  const now=ac.currentTime
  source.playbackRate.setTargetAtTime(.795+.179*speed,now,.21)
  gain.gain.setTargetAtTime(.38*slip,now,.038)
  return true
 }
 function play(key,volume,rate,pan,offset=0,span=1){
  if(!samples[key])return
  const node=ac.createBufferSource(),amp=ac.createGain()
  node.buffer=samples[key];node.playbackRate.value=rate;node.connect(amp);const now=ac.currentTime,end=now+Math.min(span,samples[key].duration-offset)/rate
  amp.gain.setValueAtTime(0,now)
  amp.gain.linearRampToValueAtTime(volume,now+.004)
  amp.gain.setValueAtTime(volume,now+(end-now)*.53)
  amp.gain.exponentialRampToValueAtTime(.0001,end)
  if(ac.createStereoPanner){
   const stereo=ac.createStereoPanner();stereo.pan.value=pan; amp.connect(stereo);stereo.connect(out)
  }else amp.connect(out)
  node.start(now,offset);node.stop(end)
 }
 return {tyres,play}
}
