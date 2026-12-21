import {flow,traffic} from './traffic.mjs?v=30'
import {lateral,impactYaw} from './lateral.mjs?v=30'
import {suspension,rebound} from './suspension.mjs?v=30'
export const L=3600, shoulderEdge=9.25;  // road coordinates, metres
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const {sin,cos,abs,min,max,sign,exp,atan2}=Math;
// Meshes, tyres, traffic and minimap sample the same metre stations.
const coast=[[-250,0],[18,0],[205,.72],[498,-.48],[660,-.62],[886,.085],[1315,.085],[1470,.67],[1660,-.28],[1880,-.72],[2000,.36],[2120,.45],[2320,-.44],[2430,-.48],[2640,.73],[2760,.22],[2900,-.58],[3090,.37],[3230,.51],[3440,-.1],[3800,-.1]]
const town=[[-250,0],[55,0],[214,-.38],[325,-.38],[490,.31],[637,.31],[832,.085],[1330,.085],[1504,-.51],[1710,-.51],[1910,.19],[2070,.23],[2250,-.38],[2475,-.38],[2650,.29],[2840,.29],[3100,-.32],[3200,-.32],[3390,.14],[3899,.14]]
const taiga=[[-250,0],[23,0],[139,-.69],[326,.66],[460,.93],[655,-.72],[750,-.79],[898,.32],[1009,.64],[1212,-.89],[1370,.37],[1470,.65],[1624,-.62],[1770,-.9],[1972,.74],[2090,.83],[2210,-.24],[2360,-.77],[2470,-.68],[2660,.83],[2770,.61],[2965,-.97],[3084,-.78],[3250,.58],[3405,-.15],[3899,-.15]]
const routes={coast,town,taiga},cache=new Map()
let route
export let currentRoad
function buildRoad(name){
 const stations=routes[name]
 function heading(s){
 let i=1;while(i<stations.length-1&&s>stations[i][0])i++;
 const [ss,a]=stations[i-1],[se,b]=stations[i];
 return a+(b-a)*(.5-.5*cos(Math.PI*clamp((s-ss)/(se-ss),0,1)))
}
const route=[];let x=0,z=0;
for(let i=-240;i<3900;i++){
 const a=heading(i),raw=name==='town'?31+2.75*cos(i*.009+.8)+1.9*sin(i*.017)+3.7*cos(i*.0051):29+6.8*cos(i*.009+1.0)+2.1*cos(i*.017)+9*cos(i*.0049)+4.5*sin(i*.0122)
 const u=clamp(min((i-690)/196,(1495-i)/180),0,1)
 const mountain=39+15*(1-cos(i*.0037))+7*sin(i*.014)+2.1*sin(i*.037)+.52*sin(i*.076)
 const span=name==='taiga'?mountain:raw+u*u*(3-2*u)*(28+(i-900)*.024-raw)
 const flat=clamp((i-(L-(name==='taiga'?330:125)))/(name==='taiga'?275:83),0,1),y=span+(27-span)*flat*flat*(3-2*flat)
 route.push({x,z,a,y}); x+=sin(heading(i+.5));z-=cos(heading(i+.5))
}

 return route
}
export function selectRoad(name){
 if(!Object.hasOwn(routes,name))throw Error('Unknown course '+name)
 if(!cache.has(name))cache.set(name,buildRoad(name))
 currentRoad=name
 route=cache.get(name)
}
selectRoad('coast')
export function at(s,l=0,h=0){
 s=clamp(s,-239,3898);const j=Math.floor(s),t=s-j,p=route[j+240],q=route[j+241],a=p.a+(q.a-p.a)*t,b=q.a-p.a;
 return {x:p.x+(q.x-p.x)*t+cos(a)*l,y:p.y+(q.y-p.y)*t+h-l*b*4,z:p.z+(q.z-p.z)*t+sin(a)*l,a,k:b,grade:q.y-p.y,bank:-b*4}
}
import {urbanAt,pavement,span,roadLimit,contact,shoulder,signOffset} from './verge.mjs?v=30'
export {shoulder}
// Arcade chassis, metres and seconds. Input, wheel rack and vehicle heading
// are independent, so changing direction never teleports the back axle.
export const tuning={
 corolla:{tipIn:7.9,lift:8.9,torque:8.44,falloff:.116,drag:.00103,cruise:40,braking:19.6,steer:8.35,return:11.95,grip:10.3,sideSpeed:7.61,limit:.372,bend:.075,centre:.025,roll:.61},
 q3:{tipIn:8.2,lift:8,torque:9.18,falloff:.114,drag:.00114,cruise:40,braking:19.87,steer:7.91,return:10.8,grip:9.2,sideSpeed:7.34,limit:.36,bend:.06,centre:.026,roll:.76},
 jetour:{tipIn:7.9,lift:7.7,torque:9.37,falloff:.115,drag:.00114,cruise:40,braking:19.45,steer:6.75,return:9.91,grip:7.91,sideSpeed:6.77,limit:.316,bend:.06,centre:.026,roll:.81},
 haval:{tipIn:6.3,lift:7.7,torque:9.09,falloff:.115,drag:.00114,cruise:40,braking:18.91,steer:6.75,return:9.91,grip:7.91,sideSpeed:6.77,limit:.316,bend:.06,centre:.026,roll:.81},
 univ:{tipIn:7.6,lift:9,torque:9.55,falloff:.108,drag:.0011,cruise:40,braking:19.6,steer:8.35,return:11.95,grip:10.3,sideSpeed:7.61,limit:.372,bend:.075,centre:.025,roll:.61},
 su7:{tipIn:10.6,lift:10,torque:12.49,falloff:.091,drag:.00086,cruise:42,braking:21,steer:8.2,return:12.6,grip:10.75,sideSpeed:7.55,limit:.368,bend:.07,centre:.023,roll:.49},
 g20:{tipIn:8.2,lift:8,torque:9.32,falloff:.096,drag:.00102,cruise:41,braking:20,steer:9.12,return:12.65,grip:10.1,sideSpeed:7.91,limit:.398,agility:1.105,bend:.066,centre:.023,roll:.67},
 tank:{tipIn:4.95,lift:7,torque:8.34,falloff:.085,drag:.00112,cruise:39,braking:18,steer:5.93,return:8.7,grip:7,sideSpeed:6.15,limit:.299,bend:.065,centre:.029,roll:.94},
 m4:{tipIn:13,lift:9,torque:12.95,falloff:.108,drag:.00087,cruise:42,braking:22,steer:10.1,return:14,grip:10.85,sideSpeed:8.63,limit:.433,agility:1.07,bend:.071,centre:.021,roll:.69},
 a06:{tipIn:5.45,lift:8,torque:10.44,falloff:.103,drag:.00092,cruise:42,braking:20,steer:6.7,return:10,grip:7.9,sideSpeed:6.45,limit:.322,bend:.064,centre:.025,roll:.58}
}
export function init(car='m4',mode='time',gravel=false,options={}){
 const city=mode==='city'
 if(city){mode='load';gravel=false}
 const highway=city&&options.traffic==='highway',oncoming=highway||city&&options.traffic==='oncoming'
 return {car,mode,gravel,city,highway,oncoming,manualLoad:!!options.manualLoad,blockedRamp:false,light:options.light||'day',autumn:!!options.autumn,traffic:city?traffic(oncoming):null,convoyMoving:false,passes:0,closePasses:0,chain:0,bestChain:0,passTime:-9,lastPass:'',fallen:new Map(),
 circleRate:0,donut:0,turns:0,reverse:false,reverseBlocked:false,brakeHold:0,waitForGas:false,rollback:0,gear:1,rpm:830,shift:0,grade:0,heave:0,wheelLift:[0,0,0,0],floor:0,air:0,vertical:0,bank:0,pitch:0,crossed:0,bypassed:0,lastHump:-1,impactDust:0,
 handPressure:0,rearLock:0,serviceSlip:0,breakaway:0,spinout:0,skid:0,lateralAccel:0,landing:0,thump:0,debounce:0,
 rebound:0,spinVel:0,twist:0,hop:0,hopVel:0,coast:0,travel:0,yawRate:0,roadTurn:0,wheel:0,trail:0,sideLoad:0,slip:0,slipRate:0,throttle:0,
 s:0,l:0,v:0,t:0,steer:0,yaw:0,roll:0,slide:0,damage:0,drift:0,combo:0,peak:0,linger:0,
 impact:0,shake:0,stop:'',top:0,brake:0,contacts:0,ghost:[0,0],hits:[],penalty:0,
 curb:0,scrape:0,bounce:0,kick:0,bump:0,railSide:0,align:0,spin:0,load:0}
}
const smooth=u=>clamp(u,0,1)**2*(3-2*clamp(u,0,1))
// Last eight metres are physical wheel rails, followed by the lower deck.
export const deckHeight=s=>.935*clamp((s-(L-10))/7,0,1)
const gears={
 corolla:[13.3,22,31.8,42,53,66.4,79.7],
 q3:[14.7,22.6,32.6,42.3,53,64,77.4],
 jetour:[14.1,22.6,30.7,40.2,50.4,61,74.5],
 m4:[15.9,25.5,36.4,47.6,59.6,73.8,87,103],
 haval:[13.4,21.1,29.7,38.2,49.3,60.4,73.1],
 univ:[14,24.5,36,46.2,57,67,78],
 g20:[14.3,22.5,31.3,40.6,51,62.3,76.5,94],
 tank:[12.4,19.3,27.4,36.1,46.8,58.7,72.9,88]
}
function drivetrain(g,dt){
 const table=gears[g.car],load=g.throttle
 g.grade=at(g.s).grade
 if(!table){g.rpm=g.v*(g.car==='su7'?227:196);return}
 g.shift=max(0,g.shift-dt)
 const ratio=.63+.36*load
 // Hysteresis and a shift interlock keep cruise from hunting for a gear.
 if(!g.shift){
  if(g.gear<table.length&&g.v>table[g.gear-1]*ratio){g.gear++;g.shift=.31}
  else if(g.gear>1&&g.v<table[g.gear-2]*(ratio-.18)){g.gear--;g.shift=.34}
 }
 const redline=g.car==='m4'?7230:g.car==='tank'?5660:6530
 const launch=(1-smooth(g.v/10))*load
 const rev=max(810+launch*1340,g.v/table[g.gear-1]*redline)+g.spin*1790+g.slide*472+load*121
 const limiter=g.v>=(g.car==='m4'?71.9:g.car==='tank'?48.9:g.car==='corolla'?50.9:g.car==='q3'?57.9:g.car==='jetour'?53.9:g.car==='haval'?54.9:64.9)&&g.throttle>.92
 // Speed cutoff is not a neutral rev to redline. Keep pitch tied to the
 // selected ratio, with short ignition cuts at the governor.
 const revTarget=min(redline+38,rev)*(limiter?1-.029*smooth(.2+.8*sin(g.t*27)):1)
 g.rpm+=(revTarget-g.rpm)*(1-exp(-dt*(g.shift?18:11)))
}
// Neutral blips before the lights, then the same tach and synth see the
// engine engage first gear. EVs have no combustion engine to blip.
export function staged(g,pressed,dt){
 g.throttle=Number(!!pressed)
 if(!gears[g.car]){g.rpm=0;return}
 const target=850+g.throttle*(g.car==='m4'?4080:g.car==='tank'?2510:3250)
 g.rpm+=(target-g.rpm)*(1-exp(-dt*(pressed?8:5)))
}
export function rollingStart(car,speed){
 const g=init(car),table=gears[car]
 g.top=g.v=speed
 if(table)while(g.gear<table.length&&speed>table[g.gear-1]*.63)g.gear++
 drivetrain(g,1)
 return g
}
export function coastFinish(g,dt){
 // Let the transmission run down under engine braking. Release all tyre
 // slip when the finish camera takes over, including a held handbrake.
 g.brake=true;g.throttle=g.spin=g.curb=g.scrape=g.spinout=0
 g.slide=g.skid=g.rearLock=g.serviceSlip=g.handPressure=0
 drivetrain(g,dt)
}
// A free steering rack commands a turn rate in world space. The tyres
// limit how quickly the velocity vector can rotate, even with full lock.
function steerFreely(g,p,dt,verge,fast,wall){
 const v=g.v,lock=abs(g.steer)
 const rack=g.steer*(.66+.34*lock)
 const base=g.car==='corolla'?2.7:g.car==='q3'?2.56:g.car==='tank'?2.75:g.car==='haval'?2.79:g.car==='su7'?2.99:2.86
 const contact=clamp(1-g.air-g.hop*6,0,1)
 const surface=(g.gravel?.74:1)*(1-(g.car==='tank'||g.car==='q3'||g.car==='jetour'||g.car==='haval'?.27:g.car==='su7'?.17:.44)*verge)
 const load=1-.21*abs(g.load)**2
 const lateralLimit=(8.4+.42*p.grip)*surface*load*(p.agility||1)*(1+.49*fast)
 const gripRate=lateralLimit/max(v,1)
 const wheelRate=v*Math.tan(p.limit)/base*(g.mode==='load'&&g.s>L-12?.1:1)
 const skid=smooth((abs(g.slip)-.61)/.96)
 const steering=rack*min(wheelRate,gripRate*1.13)*(1-.55*g.slide)*(1-skid)
 const sliding=g.lateralAccel/max(8,v)*g.slide*.66
 const demand=clamp(steering+sliding,-gripRate,gripRate)
 // Backing up reverses chassis rotation for the same front wheel angle.
 const backing=(g.mode==='load'&&g.s>L-12?.1:1)*-v*Math.tan(rack*p.limit)/base*(1-.19*verge)
 const target=g.reverse?backing:wall&&demand*wall>0?0:demand
 const response=(p.grip+2)*(1-.21*fast)*(1-.28*g.slide)
 // Preserve turn momentum when switching off in the middle of a bend.
 const previous=g.yawRate+g.roadTurn
 g.roadTurn=0
 g.yawRate=previous+(target*contact-previous)*(1-exp(-dt*response))
 const angle=g.travel+g.yawRate*dt
 g.travel=atan2(sin(angle),cos(angle))
}

// The road is only a coordinate frame in manual mode. Subtract its actual
// rotation every step so releasing the wheel holds a world heading.
function advanceFreely(g,dt){
 const start=at(g.s)
 if(g.reverse&&g.s===0)g.v=0
 const velocity=g.reverse?-g.v:g.v
 const forward=velocity*dt*cos(g.travel)
 const ds=forward/max(.8,1-g.l*start.k)
 const next=clamp(g.s+ds,0,L)
 const turn=at(next).a-start.a
 g.l+=dt*(velocity*sin(g.travel-.5*turn)+g.rebound)
 if(g.reverse&&next===0)g.v=0
 g.travel-=turn
 g.yaw-=turn
 g.trail-=turn
 g.s=next
}

// A glancing hit mostly costs lateral speed. A head-on contact sheds
// forward momentum, then rolls back just enough to steer around the trunk.
function impact(g,side,normal,kind,point={}){
 const vehicle=kind==='car'
 if(vehicle?normal<.11:g.impact||g.v<=3.2||normal<=.56)return
 if(!vehicle){
  // Transform the tyre/rail or obstacle strike back to body space once.
  // Panels, sound, camera and particles then share the same contact.
  const a=g.yaw+g.twist,c=cos(a),b=sin(a)
  const nx=point.nx??side,nz=point.nz??0
  const lateral=c*nx-b*nz,front=b*nx+c*nz
  const localX=point.localX??.93*(sign(lateral)||side)
  const localZ=point.localZ??(kind==='curb'?1.42:abs(front)<.07?.32:2.02*sign(front))
  const tangential=abs(g.v*(sin(g.travel)*nz-cos(g.travel)*nx))
  Object.assign(point,{localX,localZ,lateral,front,tangential,normal,rear:localZ<0,
   l:g.l+c*localX+b*localZ,s:g.s+c*localZ-b*localX,
   zone:abs(front)>.76?(front>0?'nose':'tail'):abs(localZ)>1.08?'quarter':'door',
   scrape:kind==='rail'&&normal<3.2&&tangential>normal*1.5})
 }
 const force=vehicle?normal:normal+min(normal*.5,.043*g.v+min(abs(g.slip),.73)*g.v*.47)
 const harsh=force>6.2
 g.contacts++;g.damage=clamp(g.damage+max(vehicle?.09:.65,force*force*.158),0,100)
 const fatal=force>(vehicle?29:27)||g.damage>=100
 const ignite=fatal&&force>=(vehicle?29:25)&&!point.scrape&&kind!=='curb'
 g.shake=min(force*.014,.35);g.impact=.37
 g.hits.push({side,force,s:g.s,speed:g.v,fire:ignite,harsh,kind,...point})
 g.v*=max(.35,1-.012*force-.0011*force**2)
 g.kick+=min(.67,normal*.082)
 if(!vehicle)g.rebound=-side*min(11.3,normal*.62+force*.196)
 if(fatal){g.spinout=0;g.spinVel=-side*min(11,force*.45)}
 else if(!vehicle)impactYaw(g,side,force)
 g.hopVel=max(0,min(2.14,(force-6)*.14))
 g.coast=fatal?min(17,g.v):0
 g.penalty+=harsh?1.5:.5
 if(fatal){g.stop=ignite?'fire':'wreck';g.crashAge=0;g.damage=100;g.v=0}
}
function obstacle(g,vel,dir){
 const hit=contact(g,at)
 if(!hit)return
 const {lateral,along,depth,kind}=hit
 const nearHead=along>.63
 const side=nearHead?(dir?-dir:hit.side):sign(lateral)
 const approach=lateral*vel+along*(g.reverse?-g.v:g.v)*cos(g.travel)
 g.l-=lateral*(depth+.003)
 g.s-=along*(depth+.003)/max(.7,1-g.l*at(g.s).k)
 if(approach<=0)return
 impact(g,side,approach,kind,{nx:lateral,nz:along,localX:hit.localX,localZ:hit.localZ})
 if(g.reverse){
  // A rear impact stops reverse motion, with no forward launch or auto-turn.
  g.reverseBlocked=true
  g.coast=g.v=g.throttle=g.yawRate=0
  g.rebound*=.25
  return
 }
 const frontal=clamp(approach/max(1,g.v),0,1)
 if(g.stop){
  // Don't coast through the tree on the crash camera.
  g.coast*=max(0,1-max(0,along)*1.4)
  return
 }
 const across=vel-1.12*approach*lateral
 const forward=g.v*cos(g.travel)-approach*along
 if(forward<.4&&along>.42){
  g.waitForGas=true;g.throttle=0
  g.rollback=max(g.rollback,clamp(approach*.44,2.6,5.5))
  g.rebound=-side*clamp(approach*.34,1.35,4)
  g.travel=-side*(dir?.32:.17)
  g.v*=.06
 }else{
  g.travel=clamp(atan2(across,max(1,forward)),-1.36,1.36)
  g.v*=1-.4*frontal**2
 }
 g.yawRate=-side*.28;g.breakaway*=.62
}
// Speed is a magnitude for the engine, instruments and contact effects.
// Change direction only at rest. Releasing the pedal in R applies a gentle
// brake and holds the car until the driver explicitly requests forward drive.
// Test both wheel tracks against the same rail tolerance used by the guide.
// A front wheel can be centred while the rear axle is still off the ramp.
export function rampFit(g){
 const margin=g.car==='tank'||g.car==='su7'||g.car==='jetour'?.243:.287
 const skew=1.5*sin(g.yaw)
 const front=g.l+skew,rear=g.l-skew
 const offset=abs(front)>=abs(rear)?front:rear
 const straight=cos(g.yaw)>=.96
 return {margin,front,rear,offset,straight,fits:straight&&abs(offset)<=margin}
}
export function setLoading(g,manual){
 g.manualLoad=manual
 if(manual||g.mode!=='load')return
 g.blockedRamp=false
 // Keep R when toggling in the middle of the course. At the ramp come
 // to rest before automatic alignment takes over.
 if(g.s>L-78){
  if(g.reverse)g.v=g.throttle=g.yawRate=0
  g.waitForGas=g.reverse=g.reverseBlocked=false
  g.brakeHold=0
 }
}
const reverseDelay=.4
function transmission(g,key,dt,align){
 const reversing=key.brake&&!key.gas&&!align
 if(!g.reverse){
  g.brakeHold=reversing&&g.v===0&&g.s>0&&g.air<.1?g.brakeHold+dt:0
  if(g.brakeHold+1e-8>=reverseDelay){
   g.reverse=true
   g.gear=1;g.shift=g.spin=g.rollback=g.yawRate=g.roadTurn=0
   g.brakeHold=0;g.waitForGas=false
  }
 }else if(key.gas&&!key.brake&&g.v===0){
  g.reverse=false
  g.throttle=g.yawRate=g.roadTurn=0
 }
 if(!key.brake)g.reverseBlocked=false
 if(key.gas&&!key.brake)g.waitForGas=false
}
// A post folds; a concrete barrier stops the vehicle. Check the post in
// the rotating car's frame, including its rear corners while reversing.
function knockPost(g){
 const s=Math.round(g.s/16)*16,ds=s-g.s
 if(abs(ds)>2.7||g.fallen.has(s))return
 const l=signOffset(s,at(s).k,urbanAt(g,s),g.gravel)
 if(!l)return
 const a=g.yaw+g.twist,dl=l-g.l
 if(abs(dl*cos(a)-ds*sin(a))>1.03||abs(ds*cos(a)+dl*sin(a))>2.34)return
 const speed=max(g.v,abs(g.circleRate)*2.2)
 if(speed<.45)return
 const force=min(7,.62+.13*speed)
 g.fallen.set(s,{t:g.t,along:(g.reverse?-1:1)*min(14,1.8+speed*.28),up:min(6.2,1.4+speed*.1)})
 g.hits.push({side:sign(l),force,s,l,speed,fire:false,harsh:false,kind:'sign'})
 g.shake=max(g.shake,.009*force);g.v*=.967
}

// Low-speed powerslide around the loaded front axle. Wheel lock governs
// the yaw rate. Integrate the sweep, so reversing lock crosses zero first.
function burnout(g,dt,active,brake){
 const prior=g.circleRate
 if(!active){
  if(prior){
   // The front tyres roll out along the bonnet. Carry a small amount of
   // rotation into tyre slip instead of finishing an arc or stopping.
   g.travel=g.yaw
   g.yawRate=prior*(brake?.025:.09)
   g.slipRate=prior*(brake?.10:.32)
   g.circleRate=0
  }
  g.donut*=exp(-dt*(brake?10:6.8))
  if(g.donut<.001)g.donut=0
  return false
 }
 const drive=clamp((tuning[g.car].torque-8)/5,0,1)
 const rpm=(2.34+drive*.67)*(g.gravel?.89:1)
 const target=rpm*g.steer*(.66+.34*g.throttle)
 g.circleRate+=(target-prior)*(1-exp(-3.95*dt))
 const step=(prior+g.circleRate)*.5*dt,old=g.yaw,a=old+step
 const r=1.05
 g.l+=r*(sin(old)-sin(a))
 g.s=clamp(g.s+r*(cos(old)-cos(a)),0,L)
 g.yaw=atan2(sin(a),cos(a));g.travel=g.yaw
 g.turns+=abs(step)/(2*Math.PI)
 g.donut=clamp(abs(g.circleRate)/1.72,0,1)
 g.v=r*abs(g.circleRate);g.spin=max(g.spin,g.donut)
 g.roadTurn=g.yawRate=g.slip=g.slipRate=g.slide=g.breakaway=g.spinout=0
 g.wheel=g.steer;g.trail*=exp(-5*dt)
 g.roll+=(g.steer*g.donut*.56-g.roll)*(1-exp(-5*dt))
 return true
}
export function simulate(g,key,dt,auto=false,steeringAssist=true){
 if(g.stop)return
 const p=tuning[g.car],sport=g.car==='m4'
 const rackSpec=g.car==='a06'?p:tuning.g20
 const loading=g.mode==='load',remaining=L-g.s
 const docking=loading&&g.manualLoad&&remaining<42
 if(docking&&remaining<28)auto=false
 const align=g.align=loading&&!g.manualLoad?smooth((78-remaining)/55):0
 transmission(g,key,dt,align)
 const reverse=g.reverse
 const manual=docking||reverse||(!steeringAssist||g.donut>.01||cos(g.travel)<.1)&&align===0
 const slow=loading&&remaining<190
 const cap=slow?Math.sqrt(2*11.8*max(0,remaining-32)+5.7**2):90
 const final=slow?min(cap,Math.sqrt(.43+2.54*remaining),2.65+max(0,remaining-10)*.148):90
 const target=slow?max(cap-5.7,final):90
 const brake=reverse?(!key.brake||!!key.gas||g.reverseBlocked||g.s<=0):!!key.brake&&align<1
 const intent=Number(!!key.right)-Number(!!key.left)
 // A new accelerator press also releases a thumb-only doughnut. Ignore
 // the held drift button until it comes up, so the next step can't relock.
 if(!key.drift)g.releaseLock=false
 if(g.circleRate&&key.gas&&!g.gasDown&&!intent)g.releaseLock=true
 g.gasDown=!!key.gas
 const held=!!key.drift&&!g.releaseLock
 const hand=held&&!brake&&g.v>8&&align<.05
 // Hold the handbrake at rest to stage a one-thumb burnout. Do not
 // let cruise accelerate through the entry window between touches.
 const stage=held&&!reverse&&!brake&&!slow&&g.air<.1&&!g.spinout&&
  (g.v<2.6||g.circleRate!==0||g.v<9&&(!!intent||g.s<6||g.burnHold>0))
 g.burnHold=stage?(g.burnHold||0)+dt:0
 const lockDir=stage&&(g.burnHold>.29||g.circleRate!==0)?sign(g.circleRate)||1:0
 const dir=(intent||lockDir)*(1-align)
 const circle=stage&&!!dir
 const ease=(a,b,rate)=>a+(b-a)*(1-exp(-dt*rate))
 // Look ahead at the road, not the frame rate. Manual throttle overrides
 // the approach speed and the player always retains the steering controls.
 const pilot=!reverse&&!g.waitForGas&&steeringAssist&&auto&&!key.gas&&!g.gravel&&!slow
 let cornerSpeed=g.gravel?23:p.cruise
 if(pilot){
  for(const d of [0,32,68]){
   const curve=abs(at(g.s+d+18).a-at(g.s+d-18).a)/36
   cornerSpeed=min(cornerSpeed,Math.sqrt((g.car==='tank'?8.1:9.7)/max(.0001,curve)+2*3.6*max(0,d-11)))
  }
 }
 // With automatic throttle, hold a following distance. Manual gas
 // still overrides the cruise control and can cause a rear-end crash.
 let followBrake=0
 if(g.city&&auto&&!key.gas&&!reverse){
  for(const o of g.traffic){
   const distance=o.s-g.s-o.size[2]/2-2.2
   if(o.against||distance<0||distance>90||abs(o.l-g.l)>2.16)continue
   const safe=o.v+Math.min((distance-9)*.78,Math.sqrt(2*6*max(0,distance-9)))
   cornerSpeed=min(cornerSpeed,safe)
   followBrake=max(followBrake,clamp((g.v-safe)*1.36,0,9))
  }
 }
 const coast=followBrake|| (pilot?clamp((g.v-cornerSpeed-.36)*2.1,0,5.75):0)
 const cruise=auto?clamp((cornerSpeed-g.v)*.45,0,1):0
 const forwardRequest=brake||g.v>target||g.rollback>.85?0:key.gas?1:g.waitForGas?0:cruise
 if(g.circleRate&&!circle&&!key.gas&&!auto)g.throttle=0
 const request=circle?1:stage?0:reverse?Number(!brake):forwardRequest
 g.throttle=brake?0:ease(g.throttle,request,request>g.throttle?p.tipIn:p.lift)
 // A hard launch briefly exceeds the tyre limit. Cruise feeds power in cleanly.
 const wheelspin=!reverse&&key.gas&&!brake&&align===0?smooth((g.throttle-.56)/.31)*smooth(1-g.v/(sport?15:10))*(sport?1:g.car==='tank'?.19:.47):0
 g.spin=ease(g.spin,wheelspin,wheelspin>g.spin?20:10)
 const fast=smooth((g.v-23)/44)
 const counter=abs(g.slip)>.065&&dir*g.slip<0
 const crossing=dir*g.steer<0
 const rack=dir?(rackSpec.steer*(1-.22*fast)*(counter?1.04:1)):rackSpec.return*(1-.1*fast)
 // Don't let a quick left/right reversal snap straight through the rack.
 const next=ease(g.steer,dir,rack)
 const slew=(rackSpec.agility||1)*(crossing?(counter?6.5:5.5):dir?6.35:6.9)*(1-.26*fast)*dt
 g.steer+=clamp(next-g.steer,-slew,slew)
 g.t+=dt
 lateral(g,dt,hand,brake,align)
 const pull=(p.torque-p.falloff*g.v)*(1-.32*smooth((g.damage-49)/46))
 const drag=.84+p.drag*g.v*g.v
 const scrub=abs(g.steer)*g.v*(.018+.088*fast*abs(g.steer))+g.slide*(sport?2.35:4.2)+g.handPressure*4.1+smooth((abs(g.slip)-.57)/1.29)*10.3+g.scrape*5.2
 const assist=slow&&!reverse?clamp((target-g.v)*5,-18,align*4.5):0
 g.brake=brake||hand||assist<-.8||coast>2.8
 const verge=!g.gravel&&span(g.s)?0:urbanAt(g)?.54*smooth((abs(g.l)-5.65)/1.22):smooth((abs(g.l)-5.48)/2.6)
 const soft=g.car==='tank'||g.car==='q3'||g.car==='jetour'||g.car==='haval'
 const terrain=verge*(1.16+g.v*.165+.009*g.v*g.v)*(soft?.76:1)+(g.gravel?1.15+.0025*g.v*g.v+9.81*sin(g.pitch):0)
 const thrust=(g.throttle*pull*(1-.13*g.spin)*max(.06,cos(g.slip))-p.braking*Number(brake)*(1-.29*verge)-scrub)*(1-g.air)-drag-terrain
 // Limit parking speed to 20 km/h. Lift to hold, gas brakes to a
 // complete stop before first gear engages. The verge still costs traction.
 const reverseAccel=brake?-(key.gas?11:7.5):
  (g.throttle*(soft?4.8:5.65)*(1-.26*verge)-.37-.033*g.v*g.v)*(1-g.air)
 const forwardAccel=align>.98?assist:assist<0?min(thrust,assist):thrust-3.4*g.grade*smooth(g.v/18)-coast
 const accel=stage&&!circle?-14:reverse?reverseAccel:forwardAccel
 g.load=ease(g.load,clamp((reverse?-accel:accel)/14,-1,1),7)
 g.v=clamp(g.v+dt*accel,0,reverse?5.55:sport?72:g.car==='tank'?49:g.car==='corolla'?51:g.car==='q3'?58:g.car==='jetour'?54:g.car==='haval'?55:65)
 drivetrain(g,dt)
 g.top=max(g.v,g.top)
 const speed=clamp(g.v/(docking?2.3:7),0,1)
 const wall=g.railSide
 let curvature
 const pivot=burnout(g,dt,circle,brake)
 // At walking speed the rear axle rolls along the chassis axis. Integrate
 // the centre of the car at the midpoint heading, including when reversing.
 const parking=docking&&g.v<7.5&&abs(g.slip)<.1
 if(!pivot&&parking){
  const base=g.car==='tank'?2.75:g.car==='su7'?2.99:g.car==='corolla'?2.7:2.86
  const lock=g.steer*(.58+.42*abs(g.steer))
  const rack=lock*(.32+.08*smooth((remaining-11)/8))
  const curvature=Math.tan(rack)/base
  const beta=Math.atan(.5*base*curvature)
  g.yawRate=(reverse?-g.v:g.v)*curvature*cos(beta)
  g.roadTurn=0
  const delta=dt*g.yawRate
  g.travel=g.yaw+beta+delta*.5
  g.yaw+=delta
  g.wheel=lock
  g.trail=ease(g.trail,g.yaw,6)
  g.sideLoad=ease(g.sideLoad,g.yawRate*(reverse?-g.v:g.v)/17,7)
  g.roll=ease(g.roll,g.sideLoad*p.roll,9)
 }else if(!pivot){
 if(manual)steerFreely(g,rackSpec,dt,verge,fast,wall)
 else{
  curvature=(at(g.s+2.8+g.v*.14).a-at(g.s-2.8).a)/(5.6+g.v*.14)
  // Short taps give fine corrections. A held turn is limited by lateral grip.
  const lock=abs(g.steer)
  const rackInput=g.steer*(.51+.49*lock)
  const maxTurn=min(rackSpec.limit,rackSpec.sideSpeed/max(1,g.v)*(1+.09*fast))
  const traction=max(.18,1-.74*g.slide)
  const turn=rackInput*(docking&&remaining<12?.21:1)*maxTurn*speed*traction*(1-.41*verge)
  // Average path curvature over the wheelbase and a short lookahead.
  g.roadTurn=ease(g.roadTurn,curvature*g.v,10)
  const bend=g.roadTurn*(rackSpec.bend+.025*fast)*(1-g.slide*.62)
  const centre=clamp(g.l*rackSpec.centre,-.105,.105)*(1-lock)*speed*(1-.45*fast)
  const centring=docking?0:centre*(1-.63*verge)
  const outward=clamp(g.roadTurn*g.v/16,-1,1)*g.slide*.164
  const slideHold=1-.93*smooth((abs(g.slip)-.55)/1.31)
  const desired=clamp((turn*slideHold-bend-centring-outward)*(1-align)-align*clamp(g.l*.147,-.38,.38),-.49,.49)
  const grip=rackSpec.grip*(g.gravel?.86:1)*(1-.82*g.air)*(1-.21*fast)*(1-.24*g.slide)
  const aim=wall&&desired*wall>0?desired*.065:desired
  const limit=(rackSpec.agility||1)*16.8*(1+.49*fast)/max(12,g.v)
  const slideForce=g.lateralAccel/max(8,g.v)*g.slide*.57
  const omega=clamp((aim-g.travel)*grip+slideForce,-limit,limit)
  g.yawRate=ease(g.yawRate,omega,(counter?2.85:2.4)*grip+5)
  const bound=max(.52,abs(g.travel))
  g.travel=clamp(g.travel+g.yawRate*dt,-bound,bound)
 }
 // A real front axle leads the rear. Turn-in precedes the centre of mass.
 const base=g.car==='corolla'?2.7:g.car==='q3'?2.56:g.car==='tank'?2.75:g.car==='haval'?2.789:g.car==='su7'?3:2.87
 const steerAngle=Math.atan2(base*(g.yawRate+g.roadTurn),max(4,g.v))
 const yawLead=clamp(.68*steerAngle,-.095,.095)
 const diff=g.travel+g.slip+yawLead-g.yaw
 g.yaw+=atan2(sin(diff),cos(diff))*(1-exp(-23*dt))
 g.yaw=atan2(sin(g.yaw),cos(g.yaw))
 g.wheel=ease(g.wheel,reverse?g.steer:clamp(steerAngle/.34+g.steer*(.68-.32*smooth(g.v/35))-.32*sin(g.slip),-1,1),12)
 const path=g.travel*(manual?1:.68)+sin(g.slip)*.205-g.trail
 g.trail+=atan2(sin(path),cos(path))*(1-exp(-5.8*dt))
 g.sideLoad=ease(g.sideLoad,clamp((g.roadTurn+g.yawRate)*g.v/17,-1.21,1.21),6.65)
 g.roll=ease(g.roll,g.sideLoad*p.roll+sin(g.slip)*.19,8)
 }
 const sliding=abs(g.slip)>.095&&!g.spinout&&g.v>9&&g.air<.25
 if(sliding){
  if(!g.linger){g.combo=0;g.peak=0}
  g.combo+=dt*g.v;g.drift+=dt*g.v;g.peak=max(g.peak,abs(g.slip));g.linger=.8
 }else g.linger=max(0,g.linger-dt)
 rebound(g,dt)
 const vel=(reverse?-g.v:g.v)*sin(g.travel)+g.rebound
 // A straight handbrake pull locks the rear without forcing yaw.
 g.rearLock=smooth((g.handPressure-.19)/.73)*smooth((g.v-5)/9)
 g.serviceSlip=brake?smooth((g.v-12)/28)*.6:0
 g.skid=clamp(max(g.spin,g.slide,g.spinout,g.serviceSlip,.73*g.rearLock),0,1)
 g.debounce=max(0,g.debounce-dt)
 if(g.rollback>.001){
  g.s=max(0,g.s-g.rollback*dt)
  g.rollback*=exp(-dt*3.2)
 }
 const priorS=g.s,priorL=g.l,priorYaw=g.yaw-(parking&&!pivot?g.yawRate*dt:0)
 if(!pivot&&manual)advanceFreely(g,dt)
 else if(!pivot){
  g.l+=dt*vel
  g.s=clamp(g.s+dt*g.v*cos(g.travel)/max(.8,1-g.l*curvature),0,L)
 }
 if(g.gravel)suspension(g,dt)
 g.impact=max(0,g.impact-dt);g.shake*=exp(-dt*6)
 knockPost(g)
 flow(g,dt,impact)
 const heading=g.yaw+g.twist
 const width=.948*abs(cos(heading))+2.16*abs(sin(heading))
 const town=urbanAt(g),bridge=!g.gravel&&span(g.s),onSpan=bridge||town
 // A ridge under a tyre kicks that corner of the suspension. Mounting
 // the kerb never bounces the car straight back into traffic.
 const side=sign(g.l),bound=roadLimit(g)-width
 if(town&&abs(g.l)>=5.55&&abs(priorL)<5.55&&abs(vel)>.14){
  g.hopVel=max(g.hopVel,min(2.14,.42+abs(vel)*.129))
  g.kick+=.67;g.thump=clamp(.16+abs(vel)*.044,.15,.78)
  g.v*=.962
  g.shake=max(g.shake,.049*g.thump)
 }
 const gap=bound-abs(g.l)
 g.curb=onSpan?0:verge*.3
 g.scrape=ease(g.scrape,onSpan&&wall&&gap<.09?speed:0,13)
 if(!onSpan||gap>.11||wall*side<0)g.railSide=0
 if(onSpan&&wall&&g.scrape>.1&&dir*wall>.2){
  g.damage=min(100,g.damage+dt*g.scrape*g.v*.078)
  if(g.damage>=100){g.coast=g.v*.24;g.v=0;g.stop='wreck'}
 }
 if(gap<0){
  g.l=side*(bound-.005)
  if(reverse){
   if(onSpan&&!g.railSide)impact(g,side,max(0,side*vel),town?'curb':'rail')
   if(onSpan)g.railSide=side
   g.reverseBlocked=true
   g.coast=g.v=g.yawRate=0
  }else if(onSpan){
   // The deck-end barriers and the concrete pylon bases are rigid. A
   // glancing scrape at motorway speed must never launch a vehicle.
   const across=side*vel
   if(bridge&&!g.stop&&!g.railSide&&!g.impact&&g.v>41&&across>16.8
     &&g.s>946&&g.s<1227&&abs(g.s-1000)>7&&abs(g.s-1200)>7){
    const h=at(g.s,g.l).y
    g.fall={s:g.s,l:g.l,h,y:h,side,t:0,across:across*.58,along:g.v*cos(g.travel)*.52,up:min(6,3.2+across*.083)}
    impact(g,side,across,'rail',{fire:false})
    g.stop='wreck';g.coast=g.v=g.rebound=g.hop=g.hopVel=g.crashAge=0;g.air=1
    g.damage=100;g.spinVel=side*min(2.7,across*.092)
    return
   }
   if(!g.railSide)impact(g,side,max(0,across),town?'curb':'rail')
   g.yawRate=-side*.28;g.travel=-side*min(.118,abs(g.travel)*.32)
   g.railSide=side;g.breakaway*=.62
  }else if(side*vel>0){
   // Soil on the far bank absorbs outward motion with no body damage.
   g.v*=max(.25,cos(g.travel)*.87)
   g.travel=-side*min(.31,abs(g.travel)*.28)
   g.rebound=-side*min(4.5,abs(vel)*.24)
   g.yawRate=0
   if(abs(vel)>3&&!g.debounce){
    g.debounce=.65;g.thump=clamp(abs(vel)/14,.18,1)
    g.shake=max(g.shake,.12*g.thump);g.hopVel=1.18*g.thump
   }
  }
 }
 if(!onSpan&&!g.stop)obstacle(g,vel,dir)
 const curb=(pavement(g,g.s,g.l-.8)+pavement(g,g.s,g.l+.8))*.5
 g.kick+=dt*(185*(curb-g.bump)-20*g.kick)
 g.bump+=dt*g.kick
 if(docking){
  // Both wheel tracks must meet the steel rails. A missed approach
  // stops at their foot. The player can back off and take another line.
  const {margin,fits}=rampFit(g),miss=!fits
  if(g.s>L-12&&miss&&!reverse){
   g.s=max(L-12,priorS);g.l=priorL;g.yaw=priorYaw;g.travel=g.yaw
   g.blockedRamp=g.waitForGas=true;g.throttle=g.v=g.yawRate=0
   if(!manual)g.travel=0
  }else if(reverse||g.s<=L-12.1||!miss)g.blockedRamp=false
  if(reverse&&g.s>L-12)g.l=clamp(g.l,-margin,margin)
 }
 if(loading&&!g.manualLoad&&remaining<16){g.l*=exp(-dt*3);g.yaw*=exp(-dt*5)}
 if(g.s>=L&&!g.stop){g.stop='finish';if(loading)g.v=0}
 // Replace the old checkpoints only once the player backs past them.
 if(reverse&&g.s<(g.ghost.length/2-1)*15)g.ghost.length=2*(Math.floor(g.s/15)+1)
 if(g.s>=(g.ghost.length/2)*15)g.ghost.push(Math.round(g.t*10),Math.round(g.l*15))
}
export const time=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t)%60).padStart(2,'0')+'.'+Math.floor(t*10+1e-5)%10;
export function replayLink(g,car=g.car,manual=false){
 const wide=g.ghost.some((n,i)=>i%2&&abs(n)>127)
 let a=[];for(let i=0;i<g.ghost.length;i+=2){let t=g.ghost[i];a.push((t>>8)&255,t&255,Math.round(g.ghost[i+1]/(wide?3:1))+128)}
 return (location.protocol==='avdrive:'?'https://avtovozom.com/drive':location.origin+location.pathname)+'?car='+(Object.hasOwn(tuning,car)?car:'m4')+(manual?'&assist=off':'')+(wide?'#race2=':'#race=')+Math.round((g.t+g.penalty)*10)+'.'+btoa(String.fromCharCode(...a)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}
export function readGhost(hash){
 try{
  const wide=hash.startsWith('#race2=')
  const m=/^#race=(\d{3,5})\.([A-Za-z0-9_-]{40,1200})$/.exec(wide?hash.replace('#race2=','#race='):hash);
  if(!m)return null;
  const data=atob(m[2].replaceAll('-','+').replaceAll('_','/')),points=[];
  if(data.length!==723||+m[1]<480)return null;
  for(let i=0;i<data.length;i+=3){
   const t=(data.charCodeAt(i)*256+data.charCodeAt(i+1))*.1,l=(data.charCodeAt(i+2)-128)/(wide?5:15);
   if(abs(l)>(wide?24:8.5)||(i&&t<=points.at(-1).t))return null;
   points.push({s:i*5,t,l})
  }
  return {points,target:Number(m[1])/10}
 }catch{return null}
}
export function ghostPose(p,t){
 let i=1;
 while(i<p.length-1&&t>p[i].t)i++;
 let a=p[i-1],b=p[i],f=clamp((t-a.t)/(b.t-a.t),0,1);
 return {s:a.s+(b.s-a.s)*f,l:a.l+(b.l-a.l)*f,yaw:atan2(b.l-a.l,b.s-a.s)}
}
