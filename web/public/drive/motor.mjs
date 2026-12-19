// A four-stroke cycle spans two crank revolutions. These are sound design
// parameters, not measured exhaust geometries. Frequencies are in Hz.
export const setups={
 // cylinders, exhaust resonance, intake, top end, pressure, rasp, overrun
 g20:    [4,180, 825,2680,.91,.47,0],
 m4:     [6,205,1160,4950,1.12,.96,1],
 univ:   [4,213,1010,3830,1,.72,.32],
 tank:   [4,139, 595,1920,1.07,.62,0],
 jetour: [4,169, 755,2280,.84,.39,0],
 haval:  [4,154, 675,2110,.97,.56,0],
 corolla:[4,245, 945,2490,.72,.28,0]
}
const clamp=x=>Math.min(1,Math.max(0,x))
const tau=Math.PI*2
// A sharp positive pressure front and its weaker reflected rarefaction.
// The second oscillator carries only differences between cylinders. Excluding
// shared harmonics prevents beating in long runs or after switching cars.
export function spectrum(cyl,rough,uneven=false){
 const n=uneven?cyl:1, real=new Float32Array(n*32+1),imag=new Float32Array(real.length)
 for(let k=1;k<real.length;k++){
  if(uneven&&k%cyl===0)continue
  const order=k/n
  const roll=1/Math.pow(1+order*order/(3+rough*7),.61)
  const phase=order*(.61-.26*rough),echo=order*(1.84+rough*.54)
  for(let j=0;j<n;j++){
   const odd=j%2?1:-1
   const pressure=1+(uneven?odd*.16+.058*Math.sin(3.7*j):0)
   const a=phase+tau*order*(j+(uneven?.018*Math.sin(j*2.31):0))
   real[k]+=roll*pressure*(Math.cos(a)-.54*Math.cos(a+echo))
   imag[k]+=roll*pressure*(Math.sin(a)-.54*Math.sin(a+echo))
  }
 }
 return [real,imag]
}

export function powertrain(ac,out,noise){
 const waveCache=new Map()
 function shape(filter,frequency,Q){
  const node=ac.createBiquadFilter()
  node.type=filter;node.frequency.value=frequency;node.Q.value=Q
  return node
 }
 const exhaust=shape('lowpass',1300,-2),pipe=shape('bandpass',170,.9)
 const throat=shape('bandpass',920,1.2),wind=shape('bandpass',760,1.05)
 const intake=ac.createGain(),rumble=ac.createGain(),rasp=ac.createGain(),pressure=ac.createGain()
 const main=ac.createOscillator(),cycle=ac.createOscillator()
 const flow=ac.createBufferSource(),chuff=ac.createGain(),turbulence=ac.createGain()
 for(const node of [intake,rumble,rasp,pressure,chuff,turbulence])node.gain.value=0
 // The same pressure pulse opens the intake noise envelope. No repeated
 // acceleration recordings, per-cylinder timers or render-thread callbacks.
 main.connect(pressure);cycle.connect(rumble)
 pressure.connect(exhaust);rumble.connect(exhaust)
 pressure.connect(pipe);pipe.connect(rasp);rasp.connect(exhaust)
 pressure.connect(throat);throat.connect(intake);intake.connect(exhaust)
 flow.buffer=noise;flow.loop=true;flow.connect(wind);wind.connect(chuff)
 main.connect(turbulence);turbulence.connect(chuff.gain);chuff.connect(exhaust)
 // Shared low-level cycle jitter changes pitch by a few cents without
 // sweeping volume or letting the two crank orders drift apart.
 const jitter=shape('lowpass',90,-6),variation=ac.createGain()
 variation.gain.value=0
 flow.connect(jitter);jitter.connect(variation)
 variation.connect(main.detune);variation.connect(cycle.detune)
 const dc=shape('highpass',26,-3),soft=ac.createWaveShaper()
 const curve=new Float32Array(2049)
 for(let i=0;i<curve.length;i++)curve[i]=.8*Math.tanh(1.53*(i/1024-1))
 soft.curve=curve
 exhaust.connect(soft);soft.connect(dc);dc.connect(out)
 const when=ac.currentTime
 main.start(when);cycle.start(when);flow.start(when)
 let last='',previousState='',cooldown=-1,high=0,charged=false
 function tune(car,s){
  if(!s){main.type='sine';cycle.type='sine';return}
  if(!waveCache.has(car)){
   waveCache.set(car,[false,true].map(odd=>ac.createPeriodicWave(...spectrum(s[0],s[5],odd))))
  }
  const [firing,overtones]=waveCache.get(car)
  main.setPeriodicWave(firing);cycle.setPeriodicWave(overtones)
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
  const t=ac.currentTime,rpm=g.rpm,ev=g.car==='su7'||g.car==='a06'
  const s=ev?null:setups[g.car]||setups.g20
  const running=state==='run'||state==='count'||state==='rollout'
  const switched=last!==g.car
  if(switched){tune(g.car,s);last=g.car}
  if(switched||state!=='run'||g.reverse){high=0;charged=false;cooldown=-1}
  const reset=switched||state==='count'&&previousState!=='count'
  previousState=state
  function set(param,value,time=.045){
   if(reset&&(param===main.frequency||param===cycle.frequency))param.setValueAtTime(value,t)
   else param.setTargetAtTime(value,t,time)
  }
  const load=clamp(effort),rev=clamp((rpm-810)/6290)
  const cabin=inside?.79:1
  if(ev){
   set(variation.gain,0)
   const speed=clamp(g.v/65),level=running?clamp(g.v/5)*cabin:0
   const regen=clamp(1-load*4)*speed
   // Rotor and inverter tones track wheel speed, also under regeneration.
   set(main.frequency,68+635*speed,.048);set(cycle.frequency,193+1530*speed,.048)
   set(pressure.gain,level*(.012+.036*load+.021*speed))
   set(rumble.gain,level*(.003+.011*load+.016*regen))
   set(intake.gain,0);set(rasp.gain,0);set(turbulence.gain,0)
   set(wind.frequency,490+950*speed);set(chuff.gain,level*(.058+.072*speed))
   set(exhaust.frequency,inside?1590:2600)
   return
  }
  const [cyl,base,inlet,cut,loud,rough,pops]=s
  set(variation.gain,running?(60+55*rough+65*(1-rev)):0)
  const cycleHz=Math.max(5,rpm/120)
  set(main.frequency,cycleHz*cyl,.032);set(cycle.frequency,cycleHz,.032)
  const overrun=clamp(1-load*4)*rev
  const push=(.44+.47*load+.14*rev+.065*overrun)*(1-.18*change)
  const level=running?loud*push*cabin:0
  set(pressure.gain,level*.48,.035)
  set(rumble.gain,level*(.12+.065*rough+.094*overrun),.055)
  set(pipe.frequency,base*(1+.14*rev+.1*load),.085)
  set(rasp.gain,running?.42+.31*rough+.1*load:0)
  set(throat.frequency,inlet*(.81+.32*rev+.13*load),.095)
  set(intake.gain,running?.08+rough*(.12+load*.66+rev*.41):0)
  set(wind.frequency,inlet*(.45+.76*rev+.18*load))
  const air=level*(.115+.18*load+.155*rev+.054*overrun)
  set(chuff.gain,air);set(turbulence.gain,air*1.38)
  set(exhaust.frequency,(inside?.56:1)*(510+cut*(.12+.42*load+.47*rev)),.064)

  if(pops&&state==='run'&&!g.reverse){
   if(g.throttle>.69&&rpm>3740){charged=true;high=Math.max(high,rpm)}
   if(upshift&&charged&&t>cooldown){
    pop(t+.015,cabin*.76*pops);cooldown=t+.32;charged=false;high=0
   }else if(charged&&g.throttle<.32){
    if(t>cooldown&&rpm>2450&&g.v>8){
     const strength=cabin*pops*(.54+.43*clamp((high-3700)/2700))
     pop(t+.012,strength)
     if(pops>.5){pop(t+.086+.057*Math.random(),.54*strength);if(high>5200)pop(t+.218,.27*strength)}
     cooldown=t+.54
    }
    charged=false;high=0
   }
  }
 }
 return {draw}
}
