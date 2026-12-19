// Stationary firing orders plus a spectral bed from CC0 engine recordings.
// idle, cruise, open throttle, pitch, exhaust gain, intake colour, overrun strength
export const setups={
 g20:['four-low','four-mid','exhaust',1.01,.81,2400,0],
 m4:['six-idle','growl','six-pull',1,1.09,4180,1],
 univ:['four-low','four-mid','exhaust',1,.94,3410,.32],
 tank:['four-low','four-mid','exhaust',.91,1.02,1570,0],
 jetour:['four-low','four-mid','exhaust',.966,.76,2100,0],
 haval:['four-low','four-mid','exhaust',.945,.93,1800,0],
 corolla:['four-low','four-mid','exhaust',1.073,.69,1910,0]
}
export function powertrain(ac,out,noise){
 const banks=new Map(),filter=ac.createBiquadFilter()
 filter.type='lowpass';filter.Q.value=.48;filter.connect(out)
 let last='',cooldown=-1,high=0,charged=false
 const clamp=x=>Math.min(1,Math.max(0,x))
 const fade=x=>{const a=clamp(x);return a*a*(3-2*a)}
 function start(name){
  if(banks.has(name))return
  const gain=ac.createGain(),src=ac.createBufferSource()
  gain.gain.value=0
  const slot={gain:gain.gain,rate:src.playbackRate,ready:false}
  banks.set(name,slot)
  fetch('./assets/'+name+'.wav?v=2',{cache:'force-cache'}).then(r=>{
   if(!r.ok)throw Error('Audio unavailable')
   return r.arrayBuffer()
  }).then(bytes=>ac.decodeAudioData(bytes)).then(buffer=>{
   src.buffer=buffer;src.loop=true
   src.connect(gain);gain.connect(filter);slot.src=src;slot.ready=true
  }).catch(()=>banks.delete(name))
 }
 // Short pressure transient, then a softer reflection from the exhaust.
 function pop(t,power){
  for(const [delay,cut,peak,tail] of [[0,3400,.34,.036],[.006,460,1.63,.136],[.052,880,.18,.081]]){
   const at=t+delay,burst=ac.createBufferSource(),v=ac.createGain(),lp=ac.createBiquadFilter()
   lp.type='lowpass';lp.Q.value=.77
   lp.frequency.setValueAtTime(cut,at);lp.frequency.exponentialRampToValueAtTime(cut*.22,at+tail)
   v.gain.setValueAtTime(0,at);v.gain.linearRampToValueAtTime(power*peak,at+.002)
   v.gain.exponentialRampToValueAtTime(.0001,at+tail)
   burst.buffer=noise;burst.connect(lp);lp.connect(v);v.connect(out)
   burst.start(at,Math.random()*5,tail)
  }
 }
 function draw(g,state,effort,change,upshift,inside){
  const t=ac.currentTime,s=setups[g.car],rpm=g.rpm
  if(last!==g.car||state==='count'&&high>0){
   last=g.car;high=0;charged=false;cooldown=-1
   if(g.car==='su7')start('electric')
   if(s)for(const name of s.slice(0,3))start(name)
  }
  // All three layers must start together. An asynchronous offset produces
  // cancellations in the crossovers even at a constant engine speed.
  const keys=s?s.slice(0,3):['electric']
  const active=keys.map(key=>banks.get(key))
  if(active.every(v=>v?.ready)&&active.some(v=>!v.started)){
   const at=t+.006
   const base=[1200,3240,6000]
   for(let i=0;i<active.length;i++){
    const v=active[i]
    if(!v.started){
     v.rate.value=s?rpm/base[i]*s[3]:1
     v.src.start(at);v.started=true
    }
   }
  }
  const running=state==='run'||state==='count'
  const amounts={}
  let ready=0
  if(g.car==='su7'&&running){
   const bus=banks.get('electric')
   if(bus?.started){
    const speed=clamp(g.v/65)
    filter.frequency.setTargetAtTime((inside?1360:2240)+1200*speed,t,.08)
    bus.rate.setTargetAtTime(.56+speed*.85,t,.074)
    bus.gain.setTargetAtTime(fade(g.v/9)*(.06+.23*speed+.19*effort),t,.065)
    amounts.electric=true
   }
  }
  if(s&&running){
   const [low,mid,top,pitch,loud,cut,pops]=s
   const a=fade((rpm-1050)/1550),b=fade((rpm-3010)/2400)
   const load=clamp(effort)
   const master=loud*(.39+.47*load+.155*b)*(1-.34*change)*(inside?.86:1)
   filter.frequency.setTargetAtTime((cut*(.67+.56*load)+880*b)*(inside?.61:1),t,.082)
   function mix(name,weight,rate){
    const bus=banks.get(name)
    if(!bus?.started)return
    ready+=weight
    if(amounts[name]?.weight>=weight)return
    amounts[name]={weight,rate}
   }
   mix(low,1-a,rpm/1200)
   mix(mid,a*(1-b),rpm/3240)
   mix(top,b,rpm/6000)

   if(pops&&state==='run'&&!g.reverse){
    if(g.throttle>.69&&rpm>3740){charged=true;high=rpm}
    if(upshift&&charged&&t>cooldown){
     pop(t+.015,.76*pops);cooldown=t+.32;charged=false
    }else if(charged&&g.throttle<.32){
     if(t>cooldown&&rpm>2450&&g.v>8){
      const strength=pops*(.54+.43*clamp((high-3700)/2700))
      pop(t+.012,strength)
      if(pops>.5){pop(t+.086+.057*Math.random(),.54*strength);if(high>5200)pop(t+.218,.27*strength)}
      cooldown=t+.54
     }
     charged=false
    }
   }else charged=false
   for(const [name,{weight,rate}] of Object.entries(amounts)){
    const bank=banks.get(name)
    bank.rate.setTargetAtTime(rate*pitch,t,.055)
    bank.gain.setTargetAtTime(weight*master,t,.075)
   }
  }
  for(const [key,slot] of banks)if(!amounts[key])slot.gain.setTargetAtTime(0,t,.039)
  return clamp(ready)
 }
 return {draw}
}
