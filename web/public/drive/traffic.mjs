import {at} from './drive.mjs?v=30'
import {proximity,collide,hulls} from './contact.mjs?v=30'
// Longitudinal distances and lateral offsets use the same road frame as the player.
const {abs,max,min,exp}=Math
const clamp=(x,a,b)=>min(b,max(a,x))
export const dimensions=[[1.81,1.44,4.72],[1.9,1.73,4.68],[2.52,3.16,9.35],[1.97,1.99,4.72],[1.84,1.43,4.76],[1.97,1.43,5],[1.91,1.66,4.6],[1.93,1.86,4.77]]
export const bodies=['g20','haval',null,null,'univ','su7','jetour','tank']
// Metres, measured on the full meshes in boulevard.bin. Each row holds
// x, y, z at +x and -x for the brake and headlight flares respectively.
// Keep the expensive triangle intersections out of the render loop.
export const sockets=[
 [.694,.831,2.1,2.1,.612,.621,-2.126,-2.129],
 [.709,1.12,2.132,2.132,.729,.902,-2.13,-2.13],
 [1.052,1.14,4.689,4.689,.895,1.213,-4.48,-4.482],
 [.67,1.137,2.182,2.177,.699,.764,-2.079,-2.092],
 [.632,.925,2.334,2.336,.698,.754,-1.962,-1.96],
 [.645,.886,2.271,2.271,.753,.694,-2.203,-2.203],
 [.728,1.096,2.127,2.129,.641,.915,-2.189,-2.191],
 [.703,1.024,2.103,2.103,.704,.666,-2.168,-2.168]
]
// Same pressure field as the vertex shader. Sample it at the mount
// instead of sinking the entire plate on a minor corner impact.
export function mountedPoint(out,rest,d){
 const {x,y,z}=rest
 out.copy(rest)
 if(!d)return
 const u=clamp((Math.hypot(x-d.x,z-d.z)-.08)/1.4,0,1)
 if(u>=1)return
 const pressure=1-u*u*(3-2*u),fold=Math.sin(31*y+13*x+7*z)
 const offset=pressure*(.38+.055*fold)
 out.x+=d.dx*offset
 out.y+=pressure*d.power*(.072+.041*fold)
 out.z+=d.dz*offset
}
// First orient the chassis on the banked road, then turn about its
// local up axis. World yaw alone reverses the slope for oncoming cars.
export function roadFrame(s,l,half=1.4){
 const a=at(s-half,l),b=at(s+half,l),p=at(s,l)
 const grade=(b.y-a.y)/Math.max(.1,Math.hypot(b.x-a.x,b.z-a.z))
 p.pitch=Math.atan(grade)
 p.roll=Math.atan(p.bank*Math.cos(p.pitch))
 p.y=(a.y+b.y)*.5
 return p
}
const lane=3.62
export function traffic(opposing=false){
 const cars=[]
 let seed=77643
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
 const models=[0,3,1,6,4,5,0,1,4,6,7,3,2]
 for(let i=0;i<45;i++){
  const open=[-1,0,1,0,1,-1,0,-1,1][i%9]
  for(const k of [-1,0,1]){
   const against=opposing&&k===-1
   if(opposing?(against?i%4===3:k!==i%2):(k===open||k!==0&&i%3===1&&rand()<.64))continue
   const type=models[Math.floor(rand()*models.length)]
   const model=type===2&&k!==1?4:type
   const s=against?105+i*76:i*76+32+(k===0?0:3+rand()*7)
   // Adjacent lanes flow at slightly different speeds. Limit the spread so
   // two rows cannot form an impassable three-wide wall mid-course.
   const target=against?22:17.3-k*.085+rand()*.14
   cars.push({type:model,s,l:k*lane,lane:k,target,v:target,skew:0,brake:0,clearance:99,done:false,
    against,departure:against?Math.PI:0,hull:hulls[bodies[model]],size:dimensions[model],push:0,cool:0,tint:Math.floor(rand()*({0:7,5:9}[model]||5))})
  }
 }
 return cars
}
// Keep impact momentum out of the lane controller. Suspension pitch
// settles first, then the tyres scrub off sideways speed and yaw.
function recover(o,dt){
 if(!o.shock&&!o.hazards&&!o.spin&&!o.recoil&&!o.push&&!o.skew&&!o.tilt)return
 o.hazards=Math.max(0,(o.hazards||0)-dt)
 o.tilt=(o.tilt||0)*exp(-dt*6.4)
 o.spin=(o.spin||0)*exp(-dt*2.05)
 o.skew+=o.spin*dt
 o.recoil=(o.recoil||0)*exp(-dt*2.4)
 o.s+=o.recoil*dt
 o.shock=max(0,(o.shock||0)-dt)
 if(o.shock>0){
  o.v=max(0,o.v-dt*(o.against?9.5:3.35))
  o.brake=.58
  o.l=clamp(o.l+o.push*dt,-5.38,5.38)
  o.push*=exp(-dt*1.68)
 }else{
  o.push*=exp(-dt*3.7);o.skew*=exp(-dt*1.96)
 }
}
function respawn(o){
 o.done=o.inContact=false;o.clearance=99
 o.dent=null;o.v=o.target;o.l=o.lane*lane
 o.skew=o.push=o.brake=o.cool=o.shock=o.tilt=o.spin=o.recoil=o.hazards=0
}
// Solve from the front of each stream. The array is ordered by station,
// so the oncoming lane must be visited in the opposite order.
function followSpeed(o,g,lead,sign,dt){
 o.brake=max(0,o.brake-dt);o.cool=max(0,o.cool-dt)
 if(o.shock)return
 let target=o.target,room=Infinity
 if(lead){
  const ahead=sign*(lead.s-o.s)
  const clearance=(lead.size[2]+o.size[2])*.5+.72
  room=ahead-clearance
  const speed=max(0,lead.v+sign*(lead.recoil||0))
  const stopSpeed=Math.sqrt(speed*speed+14*max(0,room-1))
  target=min(target,stopSpeed,max(0,speed+(ahead-max(12,clearance+2))*.95))
 }
 const ds=sign*(g.s-o.s)
 // A wreck remains an obstacle during the crash camera. During a live
 // head-on encounter both cars are still handled by the hull solver.
 if(ds>0&&ds<64&&!g.fall&&(!o.against||g.stop)&&abs(g.l-o.l)<2.3){
  const speed=g.stop||g.reverse?0:g.v
  const gap=ds-o.size[2]*.5-2.65
  target=min(target,Math.sqrt(speed*speed+14*max(0,gap-1)),max(0,speed+.77*(ds-12)))
  if(g.stop)room=min(room,gap)
 }
 if(o.v>target+.25||target<.28)o.brake=.22
 o.v+=clamp(target-o.v,-8*dt,o.against?2.2*dt:2.9*dt)
 // Last resort if a nearby car stopped in less than one braking distance.
 if(room<o.v*dt&&dt>0){o.v=max(0,room/dt);o.brake=.22}
}
export function flow(g,dt,impact){
 const list=g.traffic
 if(!list)return
 if(!g.convoyMoving&&g.s<3.8)return
 g.convoyMoving=true
 let lastStation=-Infinity,unordered=false
 for(const o of list){
  if(o.against&&o.s< -12){
   if(g.s>3110)continue
   o.s+=3420;respawn(o)
  }else if(!o.against&&o.s>3510){
   o.s-=3610;respawn(o);o.departure=0
  }
  recover(o,dt)
  if(o.s<lastStation)unordered=true
  lastStation=o.s
 }
 if(unordered)list.sort((a,b)=>a.s-b.s)
 const leads=[null,null,null]
 for(const sign of [1,-1]){
 for(let i=sign===1?list.length-1:0;i>=0&&i<list.length;i-=sign){
  const o=list[i],j=o.lane+1
  if(!!o.against!==(sign===-1))continue
  if(o.against&&o.s< -12)continue
  if(!o.against&&o.s<0){
   if(g.s>55)o.s+=o.v*dt
   continue
  }
  const lead=leads[j]
  followSpeed(o,g,lead&&lead.against===o.against?lead:null,sign,dt)
  leads[j]=o
  o.odo=(o.odo||0)+o.v*dt
  o.s+=sign*o.v*dt
  if(o.against){
   if(!o.shock)o.l+=dt*(o.push+clamp((-lane-o.l)*1.6,-3,3))
  }else{
  const exit=clamp((o.s-3360)/124,0,1)
  const laneTarget=o.lane*lane+20*exit**2
  const lateralSpeed=40*exit*o.v/124
  if(!o.shock)o.l+=dt*(o.push+clamp((laneTarget-o.l)*1.6,-3,3)+lateralSpeed)
  o.departure=Math.atan(lateralSpeed/Math.max(1,o.v))
  }
  if(o.s>3495||g.stop)continue
  const ds=o.s-g.s,dl=o.l-g.l
  if(abs(ds)>11){o.inContact=false;continue}
  const hit=proximity(g,o,at)
  if(abs(ds)<(o.size[2]*.5+1.96))o.clearance=min(o.clearance,hit.gap)
  if(!o.done&&!o.against&&ds< -(o.size[2]*.5+2.6)&&o.clearance<6.5){
   o.done=true;g.passes++
   const near=o.clearance<.78
   if(near)g.closePasses++
   g.chain=g.t-g.passTime<4?g.chain+1:1
   g.passTime=g.t;g.bestChain=max(g.bestChain,g.chain)
   g.lastPass=near?'Впритирку':'Обгон'
  }
  if(hit.gap>.16)o.inContact=false
  if(hit.gap<=0)collide(g,o,hit,impact)
 }
 }
}
