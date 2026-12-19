import {powertrain} from './motor.mjs?v=34'
import {recordings,driftEnvelope} from './recordings.mjs?v=30'
import {tyreMarks,contactAt,touching,slipAt} from './rubber.mjs?v=30'
import {impactGlass,ignition} from './impact.mjs?v=30'
import * as T from 'three'
import {at,clamp} from './drive.mjs?v=30'
// Hot fragments leave short trails in the direction of their velocity.
// One streamed buffer covers both a glancing shower and an explosion.
function sparks(scene){
 const count=184,geo=new T.BufferGeometry()
 const pos=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
 const rgb=new T.BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',pos);geo.setAttribute('color',rgb)
 const mesh=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}))
 const flash=new T.PointLight(0xffb455,0,9)
 scene.add(mesh,flash);mesh.frustumCulled=false;mesh.visible=false
 const pool=Array.from({length:count},()=>({life:0})),rnd=Math.random
 let cursor=0
 function burst(p,h){
  const power=clamp(h.force*.06,.18,1)
  const spread=h.fire?count:Math.floor(22+97*power)
  flash.position.copy(p);flash.position.y+=.23;flash.intensity=h.fire?270:14+power*42
  for(let i=0;i<spread;i++){
   const q=pool[cursor++%count],angle=p.a+(rnd()-.5)*(h.fire?6.28:2.12)
   const lateral=(rnd()-.4)*8*h.side
   const longitudinal=(h.rear?-1:1)*(1+rnd()*Math.min(22,h.speed*.59))
   q.x=p.x;q.y=p.y;q.z=p.z
   q.floor=p.y-(h.kind==='curb'?.14:.54)
   q.vx=Math.sin(angle)*longitudinal+Math.cos(angle)*lateral
   q.vz=-Math.cos(angle)*longitudinal+Math.sin(angle)*lateral
   q.vy=(rnd()-.22)*(h.fire?16:4+4*power)
   q.life=q.max=.18+rnd()*(.26+power*.45);q.tail=.009+rnd()*.032
  }
 }
 function draw(dt){
  let j=0
  flash.intensity*=Math.exp(-dt*19)
  for(const q of pool){
   if(q.life<=0)continue
   const heat=q.life/q.max
   q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;q.vy-=16*dt
   if(q.y<q.floor){q.y=q.floor;q.vy=Math.abs(q.vy)*.45;q.vx*=.76;q.vz*=.76}
   pos.setXYZ(j,q.x,q.y,q.z);rgb.setXYZ(j++,4*heat,1.9*heat*heat,.55*heat**4)
   pos.setXYZ(j,q.x-q.tail*q.vx,q.y-q.tail*q.vy,q.z-q.tail*q.vz);rgb.setXYZ(j++,.69*heat,.076*heat,0)
   q.life-=dt
  }
  mesh.visible=j>0
  if(j){geo.setDrawRange(0,j);pos.needsUpdate=rgb.needsUpdate=true}
 }
 return {burst,draw,clear(){for(const q of pool)q.life=0;mesh.visible=false;flash.intensity=0}}
}
export function effects(scene){
 const shower=sparks(scene)
 const cv=document.createElement('canvas');cv.width=cv.height=128;const ctx=cv.getContext('2d')
 const grad=ctx.createRadialGradient(64,64,1,64,64,64)
 for(const [q,a] of [[0,1],[.26,.78],[.53,.4],[1,0]])grad.addColorStop(q,'rgba(255,255,255,'+a+')')
 ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
 const tex=new T.CanvasTexture(cv),pool=[],bits=[],tracks=tyreMarks(scene)
 let n=0,m=0,tick=0,exhaust=0,fumes=0
 const glass=impactGlass(),flame=ignition(scene),hood=new T.Vector3()
 const shard=new T.TetrahedronGeometry(.08)
 const light=new T.PointLight(0xff6808,0,16);scene.add(light)
 function build(obj){obj.visible=false;scene.add(obj);return obj}
 for(let i=0;i<106;i++){
  pool.push(build(new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false,transparent:true}))))
  if(i<37)bits.push(build(new T.Mesh(shard,new T.MeshBasicMaterial({color:i%3?0x303642:0xc1cbd0}))))
 }
 // Foam front and the slower secondary ripple spread across the surface.
 const rings=[0,1].map(()=>{const ring=build(new T.Mesh(new T.RingGeometry(.89,1,80),new T.MeshBasicMaterial({color:0xcaf6ff,transparent:true,depthWrite:false,side:T.DoubleSide})))
  ring.rotation.x=-Math.PI/2;return ring
 })
 const pipes={jetour:[-.67,.67],haval:[-.673,.673],m4:[-.44,.44],g20:[-.655,.655],univ:[-.56,.56],tank:[.69]}
 function cloud(p,flame=false,size=1,smoke=false){
  const f=pool[n++%pool.length],u=f.userData,r=Math.random
  f.visible=true;f.position.copy(p);f.material.color.set(flame?(r()>.46?0xff4301:0xffa005):smoke?0x282525:0xc0bfbb)
  f.material.blending=flame?T.AdditiveBlending:T.NormalBlending
  f.material.rotation=r()*6;u.size=size;u.t=0;u.gravity=0;u.tt=flame?.36+r()*.54:.86+r()*.97
  u.v=new T.Vector3((r()-.5)*size,(.45+r())*(flame?3:smoke?2.5:.73),(r()-.5)*size)
  u.alpha=flame?.44:smoke?.68:.36
 }
 function hit(g,h){
  if(h.kind!=='sign')glass.hit(g,h)
  const p=at(h.l==null?g.s+1:h.s,h.l??g.l+h.side,h.kind==='curb'?.16:.58)
  shower.burst(p,h)
  for(const f of bits.slice(0,h.harsh?bits.length:6)){
   f.visible=true;f.position.copy(p);f.scale.set(.6,.75,Math.random()*3+.7)
   f.userData.v=new T.Vector3(-h.side*Math.random()*4,Math.random()*5,-Math.random()*Math.min(h.speed*.33,11))
   f.userData.v.applyAxisAngle(new T.Vector3(0,1,0),-p.a)
   f.userData.life=.25+Math.random()*.7;f.userData.floor=p.y-.5
  }
  for(let i=0;i<(h.harsh?9:3);i++)cloud(p,false,h.harsh?1.55:.75)
 }
 function ignite(p){
   light.position.copy(p);light.intensity=140
   for(let i=0;i<16;i++){
    cloud(p,true,1.1+Math.random()*1.4)
    const u=pool[(n-1)%pool.length].userData
    u.v.set((Math.random()-.5)*10,1+Math.random()*6,(Math.random()-.5)*10);u.tt=.16+Math.random()*.36
   }
 }
 function draw(g,dt,car,state){
  if(state==='pause')return
  shower.draw(dt);tick+=dt;glass.pose(car)
  if(g.fall?.wet){
   for(let i=0;i<2;i++){
    const ring=rings[i],t=g.fall.t-g.fall.wet-i*.173
    if(!g.fall.spray)ring.position.set(car.position.x,.109,car.position.z)
    ring.visible=t>=0&&t<1.38
    ring.scale.setScalar(1.75+5.1*t)
    ring.material.opacity=.48*Math.max(0,1-t/1.38)**1.6
   }
  }
  if(g.fall?.wet&&!g.fall.spray){
   g.fall.spray=true
   for(let j=0;j<78;j++){
    const a=j*2.39996,r=.65+Math.random()*.87
    const p=car.position.clone();p.y=.15
    p.x+=r*Math.sin(a);p.z+=r*Math.cos(a)
    cloud(p,false,.32+(j%3?1.46:3.7)*Math.random())
    const f=pool[(n-1)%pool.length],u=f.userData
    f.material.color.set(0xe0f5ff)
    u.alpha=.61;u.tt=.87+Math.random()*.59;u.gravity=11
    u.v.set(Math.sin(a)*3.12,3+Math.random()*6.42,Math.cos(a)*3.12)
   }
  }
  if(!g.fall&&g.damage>=38&&!(g.stop==='fire'&&g.crashAge>=1.16)){
   fumes+=dt
   const thick=g.damage>=70
   if(fumes>(thick?.06:.149)){
    const p=new T.Vector3((Math.random()-.5)*.57,g.car==='tank'?1.39:1.06,-1.63).applyQuaternion(car.quaternion).add(car.position)
    cloud(p,false,thick?.94:.48,true)
    const vapour=pool[(n-1)%pool.length]
    vapour.material.color.set(thick?0x555457:0xb7b7bd)
    Object.assign(vapour.userData,{alpha:thick?.44:.24,tt:1.12})
    vapour.userData.v.y*=.58;fumes=0
   }
  }
  if(g.stop==='fire'&&g.crashAge>=1.16){
   hood.set(.07,g.car==='tank'?1.34:g.car==='haval'?1.17:.83,-1.84).applyQuaternion(car.quaternion).add(car.position)
   if(!g.ignited){ignite(hood);g.ignited=true}
   flame.show(hood,dt,car.quaternion);light.position.copy(hood);light.position.y+=.53
   light.intensity=5+Math.random()*6
   if(tick>.033){
    const p=hood.clone();p.x+=Math.random()*.63-.32;p.y+=.4
    cloud(p,true,.22+Math.random()*.24)
    p.y+=.36;cloud(p,false,1.25+Math.random()*.99,true)
    const column=pool[(n-1)%pool.length]
    column.userData.v.x*=.36;column.userData.v.z*=.4;column.userData.v.y+=1.23;column.userData.alpha=.58
    tick=0
   }
  }
  if((g.gravel||g.curb>.11)&&g.v>2&&tick>.05&&!g.stop&&g.air<=.14&&g.align<.1){
   for(const side of [-1,1]){
    if(!touching(g,side))continue
    const p=contactAt(g,side);p.y+=.09
    cloud(p,false,.48+g.v*.043+g.impactDust*1.3)
    const plume=pool[(n-1)%pool.length];plume.material.color.set(0xb79672);plume.userData.alpha=.16+g.impactDust*.3
   }
   tick=0
  }
  if(!g.fall&&(state==='run'||state==='crash'))tracks.draw(g,dt)
  if(pipes[g.car]&&!g.stop&&['run','count'].includes(state)){
   exhaust+=dt
   if(exhaust>.065+g.v*.002){
    exhaust=0
    const heavy=g.car==='tank',load=g.throttle
    const plume=clamp((1-g.v/36)*.19+load*.082+g.spin*.16+g.shift*.19,.032,.36)
    const loc={jetour:[.304,2.209],haval:[.306,2.255],tank:[.46,2.19],univ:[.276,2.39],g20:[.251,2.264],m4:[.239,2.34]}[g.car]
    for(const x of pipes[g.car]){
     const p=new T.Vector3(x,loc[0],loc[1]).applyQuaternion(car.quaternion).add(car.position)
     cloud(p,false,.35+load*.33+g.spin*.22)
     const f=pool[(n-1)%pool.length],u=f.userData
     u.v.set((Math.random()-.5)*.24,.26+Math.random()*.31,.65+load*1.9+Math.random()*.3).applyQuaternion(car.quaternion)
     u.alpha=plume;u.tt=.42+Math.random()*.43
     f.material.color.set(heavy?0xadb1b5:0xd4dcdf)
    }
   }
  }
  if(state==='run'&&!g.gravel&&!g.stop&&g.skid>.18&&tick>(g.donut?.027:.041)){
   for(const front of [false,true])for(const d of [-1,1]){
    const slip=slipAt(g,front)
    if(slip<.18||!touching(g,d,front))continue
    const p=contactAt(g,d,front);p.y+=.105
    cloud(p,false,.52+slip*1.32)
    const u=pool[(n-1)%pool.length].userData
    u.alpha=.09+.32*slip;u.tt=.53+Math.random()*.64
    if(g.donut&&!front){
     u.alpha+=.19*g.donut;u.size+=.84*g.donut;u.tt+=.83*g.donut
     u.v.x-=Math.cos(g.yaw)*g.circleRate*.79;u.v.z-=Math.sin(g.yaw)*g.circleRate*.79
     u.v.y+=.33
    }
   }
   tick=0
  }
  for(const f of pool)if(f.visible){
   const u=f.userData;u.t+=dt;const pct=u.t/u.tt
   u.v.y-=u.gravity*dt
   f.position.addScaledVector(u.v,dt)
   f.scale.setScalar((.38+pct*1.15)*u.size);f.material.opacity=u.alpha*(1-pct)
   if(pct>=1)f.visible=false
  }
  for(const f of bits)if(f.visible){
   const u=f.userData;u.v.y-=12*dt;f.position.addScaledVector(u.v,dt);f.rotation.x+=13*dt;u.life-=dt
   if(f.position.y<u.floor){f.position.y=u.floor;u.v.y=Math.abs(u.v.y)*.45;u.v.multiplyScalar(.75)}
   if(u.life<=0)f.visible=false
  }
 }
 return {draw,hit,bind:glass.bind,clear(){shower.clear();flame.hide();glass.clear();for(const f of [...pool,...bits,...rings])f.visible=false;light.intensity=0;exhaust=tick=0;tracks.clear()}}
}
// Additive firing harmonics, induction, tyre slip and contact noise.
// All sources share one limiter. The audio context starts inside a user gesture.
export function engine(){
 const squeal=driftEnvelope()
 let lastHit=-1
 let motorMix,clips,ac,master,output,active=false,noise,body,air,tyre,rub,stones,intake,spray,boost,blast,voices=[],lastGear=1,shift=-1,hitAt=0,lift=-1,prev=0,prevCar='',cue=0
 // Gate the whole mix, including one-shot impact and countdown sounds.
 function gate(on){
  if(!output||active===on)return
  active=on
  output.gain.setTargetAtTime(on?.83:0,ac.currentTime,on?.027:.009)
 }
 function silence(){gate(false)}
 function init(){
  if(ac){ac.resume();gate(true);return}
  const Audio=window.AudioContext||window.webkitAudioContext
  if(!Audio)return
  ac=new Audio()
  master=ac.createDynamicsCompressor();master.threshold.value=-16;master.ratio.value=3.3;master.attack.value=.003;master.release.value=.135
  output=ac.createGain();output.gain.value=.83;active=true
  master.connect(output);output.connect(ac.destination);clips=recordings(ac,master)
  noise=ac.createBuffer(1,ac.sampleRate*7,ac.sampleRate)
  const data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=2*Math.random()-1
  motorMix=powertrain(ac,master,noise)
  function stream(noisy,type,Q){
   const gain=ac.createGain(),node=noisy?ac.createBufferSource():ac.createOscillator()
   gain.gain.value=0;gain.connect(master)
   if(noisy){
    node.buffer=noise;node.loop=true
    const band=ac.createBiquadFilter();band.type=type;band.Q.value=Q
    node.connect(band);band.connect(gain);node.start(0,Math.random())
    return {level:gain.gain,freq:band.frequency}
   }
   node.type=type;node.connect(gain);node.start()
   return {level:gain.gain,freq:node.frequency,source:node}
  }
  voices=['triangle','sine','sine','sine','sine','sine','sine','triangle','sine'].map(type=>stream(false,type))
  // A cylinder pulse train has harmonics with a common phase. Use a
  // band-limited wave for combustion instead of beating pure notes.
  const real=new Float32Array(19),imag=new Float32Array(19)
  for(let i=1;i<19;i++){
   const phase=.17*i*i,scale=(1+.36*Math.cos(i*1.94))/i**.86
   real[i]=Math.cos(phase)*scale;imag[i]=Math.sin(phase)*scale
  }
  const bank=ac.createPeriodicWave(real,imag)
  voices[0].source.setPeriodicWave(bank)
  voices[1].source.setPeriodicWave(bank)
  intake=stream(true,'bandpass',2.3);spray=stream(true,'bandpass',.76)
  boost=stream(true,'bandpass',1.46);blast=stream(true,'bandpass',1.44)
  body=stream(true,'lowpass',1.6);air=stream(true,'bandpass',.73)
  tyre=stream(true,'bandpass',7);rub=stream(true,'bandpass',1.4);stones=stream(true,'bandpass',2.9)
 }
 function draw(g,on,gas,gear,state,inside){
  if(!ac)return
  gate(on)
  if(!on){squeal(g,ac.currentTime,false);clips.tyres(0,0);return}
  const t=ac.currentTime,ev=g.car==='a06'||g.car==='su7',heavy=g.car==='tank',pre=state==='count'
  const sport=g.car==='m4',v=g.v,speed=clamp(v/64,0,1),spin=g.spin
  const stopped=state==='crash'||state==='dock'
  const load=stopped||ev&&pre?0:g.throttle
  if(pre||prevCar!==g.car){lastGear=gear;shift=lift=-1;prevCar=g.car;prev=load}
  const upshift=gear>lastGear
  if(lastGear!==gear){lastGear=gear;shift=t}
  if(prev>.68&&load<.29&&v>9&&state==='run'&&t-lift>.53)lift=t
  if(load>.68||load<.29)prev=load
  const since=t-shift,change=Math.exp(-since*12),dump=Math.exp(-(t-lift)*5.7)
  const wave=Math.sin,rumble=wave(t*41)+wave(t*27)*.56+wave(t*17.38)*.35
  const road=wave(g.s*.077)*.47+wave(g.s*.262)*.28+wave(g.s*.017)*.25
  const gust=wave(1.43*t)+.41*wave(t*3.57)+.32*wave(t*.8)
  const effort=clamp(load*.94+g.grade*.79+Math.abs(g.sideLoad)*.087+.04*road+.018*gust,0,1.12)
  const rpm=g.rpm
  const f=ev?64+rpm*(g.car==='su7'?.026:.034):rpm*(sport?3:2)/60
  const pulse=1+.006*rumble+.008*wave(t*4.7)*effort
  const rev=clamp(rpm/7300,0,1)
  const motor=ev?clamp(v*.36,0,1):1
  const recorded=motorMix.draw(g,state,effort,change,upshift,inside)
  const synth=1-.94*recorded
  const level=synth*(stopped?0:ev?motor*(.002+.014*effort+.004*speed):(.042+.093*effort+.024*rev)*(1-.68*change)*(heavy?1.21:1)*(1+.077*rumble))
  function update(bus,freq,gain,tau=.052){
   bus.level.setTargetAtTime(on?Math.max(0,gain):0,t,tau)
   bus.freq.setTargetAtTime(Math.max(16,freq),t,.034)
  }
  const pitchBase=f*(ev?1:pulse)
  update(voices[0],pitchBase,level*(ev?.15:1.1))
  update(voices[1],pitchBase*(ev?2.004:.499),level*(ev?.07:.72))
  update(voices[2],f*(ev?3.016:2.008),level*(ev?.04:.08+.16*effort))
  update(voices[3],pitchBase*(ev?4.023:3.004),level*(ev?.032:.032+.079*effort))
  update(voices[6],f*(ev?.5:sport?.666:1.5),level*(ev?.39:.13+.06*effort))
  update(voices[7],f*(ev?1.018:.253),level*(ev?.1:.22))
  update(voices[8],f*(ev?6.005:4.039),level*(ev?.021:.081)*effort)
  update(body,ev?135+v:94+rpm*.046,stopped?0:ev?.029*speed:synth*(.094+.23*effort+.052*rev))
  update(intake,112+f*1.43+85*effort,stopped?0:ev?.031*effort*motor:synth*(.078+.28*effort)*(.62+.48*rev))
  update(boost,676+990*rev+290*dump,stopped||ev?0:.044*effort*rev+.14*dump+.085*change,.026)
  update(blast,115+78*rumble,ev||stopped?0:.20*change+.035*dump,.017)
  update(air,251+speed*520+gust*47,speed**1.44*(.098+.019*gust+.015*road))
  const wet=g.s>900&&g.s<1300?1.25:1
  update(spray,1050+302*road+speed*1110,g.gravel||g.fall?0:wet*speed*(.046+.019*road+.012*gust+.023*Math.abs(g.sideLoad)))

  const wobble=rumble
  const surface=clamp(v*.4,0,1)*clamp(1-g.air-g.hop*7,0,1)
  const slip=squeal(g,t,!pre&&!stopped&&state==='run')
  const live=clips.tyres(slip,speed)
  update(tyre,923+speed*249,live?0:.23*slip,.11)
  update(rub,850,surface*(g.scrape*.16+g.curb*.052*speed),.095)
  update(stones,484+180*wobble,surface*((g.gravel?.15*speed*(.87+.36*wobble):0)+g.impactDust*.22))

 }
 function beep(go){
  if(!ac)return
  const t=ac.currentTime,o=ac.createOscillator(),v=ac.createGain()
  o.frequency.value=go?921:480;o.connect(v);v.connect(master)
  v.gain.setValueAtTime(.066,t);v.gain.exponentialRampToValueAtTime(.0001,t+(go?.48:.23));o.start();o.stop(t+.5)
 }
 function collision(h){
  if(!ac||ac.currentTime-lastHit<.14)return
  const t=ac.currentTime
  lastHit=t
  const power=clamp(h.force/19,.04,1)
  const scrape=h.scrape||h.kind==='sign'
  const pan=h.side*(h.zone==='nose'?.12:.51)
  // Contact, then the panel buckling. Short scuffs omit the bass impact.
  clips.play('crumple',scrape?.11+.26*power:.24+.72*power,
   (scrape?1.26:1.08-.28*power)+.04*Math.random(),pan,scrape?.119:0,
   scrape?.29:.38+.83*power)
  if(scrape)return
  const burst=ac.createBufferSource(),amp=ac.createGain(),lp=ac.createBiquadFilter()
  burst.buffer=noise;lp.type='lowpass';lp.Q.value=.6
  lp.frequency.setValueAtTime(435,t);lp.frequency.exponentialRampToValueAtTime(92,t+.11)
  amp.gain.setValueAtTime(.01,t);amp.gain.linearRampToValueAtTime(.42+2.15*power,t+.007)
  amp.gain.exponentialRampToValueAtTime(.001,t+.18+.21*power)
  burst.connect(lp);lp.connect(amp);amp.connect(master)
  burst.start(t,.6);burst.stop(t+.42)
 }
 function splash(){
  if(!ac)return
  const t=ac.currentTime
  for(const [delay,peak,cutoff,tail] of [[0,2.3,360,.36],[.078,.77,4400,1.24],[.29,.36,1650,1.2]]){
   const src=ac.createBufferSource(),v=ac.createGain(),f=ac.createBiquadFilter()
   src.buffer=noise;f.type='lowpass';f.frequency.setValueAtTime(cutoff,t+delay)
   f.frequency.exponentialRampToValueAtTime(175,t+delay+tail)
   v.gain.setValueAtTime(0,t+delay);v.gain.linearRampToValueAtTime(peak,t+delay+.042)
   v.gain.exponentialRampToValueAtTime(.0001,t+delay+tail)
   src.connect(f);f.connect(v);v.connect(master);src.start(t+delay,4*delay,tail)
  }
 }
 function explosion(){
  if(!ac||ac.currentTime<cue)return
  cue=ac.currentTime+.92
  clips.play('pressure',.52,.97,0,0,2.05)
 }
 function bottom(intensity,landing){
  if(!ac||ac.currentTime<hitAt)return
  const t=ac.currentTime
  hitAt=t+.14
  // Rubber strike, progressive bump stop and a delayed metallic rebound.
  for(const [delay,hz,tail,gain] of [[0,landing?92:125,.27,.31],[.026,177,.116,.104],[.114,249,.15,.047]]){
   const osc=ac.createOscillator(),amp=ac.createGain(),a=t+delay
   osc.frequency.setValueAtTime(hz,a);osc.frequency.exponentialRampToValueAtTime(hz*.41,a+tail)
   amp.gain.setValueAtTime(.0001,a);amp.gain.exponentialRampToValueAtTime(gain*intensity,a+.005)
   amp.gain.exponentialRampToValueAtTime(.0001,a+tail)
   osc.connect(amp);amp.connect(master);osc.start(a);osc.stop(a+tail+.03)
  }
  for(const [delay,hz,vol] of [[0,348,.95],[.07,1340,.26],[.152,782,.13]]){
   const a=t+delay,b=ac.createBufferSource(),amp=ac.createGain(),lp=ac.createBiquadFilter()
   b.buffer=noise;lp.frequency.setValueAtTime(hz,a);amp.gain.setValueAtTime(vol*intensity,a)
   amp.gain.exponentialRampToValueAtTime(.0001,a+.16)
   b.connect(lp);lp.connect(amp);amp.connect(master);b.start(a,.42+delay);b.stop(a+.2)
  }
 }
 return {init,draw,collision,explosion,splash,beep,bottom,silence}
}
