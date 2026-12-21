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
// Independent contact, chassis and friction envelopes. The noise bed is
// shared with the engine so a collision never allocates PCM on the road.
export function strike(ac,out,noise,clips,h){
 const t=ac.currentTime,p=Math.min(1,Math.max(.035,h.force/20))
 const rub=Math.min(1,(h.tangential||0)/21)
 const kerb=h.kind==='curb',wood=h.kind==='tree',sign=h.kind==='sign'
 const glancing=h.scrape||sign
 const pan=Math.max(-.74,Math.min(.74,(h.localX??h.side*.8)*.71))
 const bus=ac.createStereoPanner?.()
 if(bus){bus.pan.value=pan;bus.connect(out)}
 const pitch=.94+Math.random()*.12
 function layer(delay,freq,q,gain,attack,decay){
  const src=ac.createBufferSource(),amp=ac.createGain(),band=ac.createBiquadFilter()
  const a=t+delay,b=a+attack,end=b+decay
  src.buffer=noise;band.type='bandpass';band.Q.value=q
  band.frequency.setValueAtTime(freq*pitch,a)
  band.frequency.exponentialRampToValueAtTime(freq*.66,end)
  amp.gain.setValueAtTime(0,a);amp.gain.linearRampToValueAtTime(gain,b)
  amp.gain.exponentialRampToValueAtTime(.0001,end)
  src.connect(band);band.connect(amp);amp.connect(bus||out)
  src.start(a,Math.random()*4);src.stop(end+.002)
 }
 const weight=Math.sqrt(p)
 // Dull wheel knock, dry trunk or short sheet-metal slap.
 layer(0,kerb?390:wood?740:sign?2500:1580,.82,(.18+.95*weight)*(glancing?.5:1),.001,.078+.087*p)
 if(!glancing){
  layer(.004,kerb?128:wood?158:103,1.12,1.15+4.5*weight,.006,.21+.33*p)
  layer(.018,kerb?230:wood?470:h.zone==='door'?345:265,1.7,.32+1.75*weight,.008,.25+.28*p)
 }
 if(!kerb){
  const texture=wood?.37:sign?.52:1
  clips.play('crumple',texture*(glancing?.13+.19*rub:.13+.74*weight),
   pitch*(glancing?1.32:1.09-.32*p),pan,glancing?.14+Math.random()*.19:0,
   glancing?.23+.19*rub:.31+.86*p)
 }
 if(h.scrape||rub>.27&&!wood&&!kerb){
  layer(.009,1100,1,.17+.37*rub,.032,.34+.74*rub)
  layer(.024,3150,2,.09+.16*rub,.021,.26+.59*rub)
 }
 if(p>.55&&!glancing&&!kerb&&!h.rear&&h.zone!=='door')
  layer(.046,5500,.9,.24*p,.003,.25+.21*p)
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
