import {roadLimit} from './verge.mjs?v=30'
// Shared height field for the mesh and all four contact patches. Distances in m.
const {min,max,abs,sin,cos,PI}=Math
const sat=x=>max(0,min(x,1)),bell=x=>abs(x)>=1?0:.5+.5*cos(PI*x)
const lanes=[0,-2.55,2.3,-.86,3.6,-3.4,1.25,-2.6]
export function hump(i){
 const s=35+72*i
 if(i<0||s>3410)return null
 return {s,l:lanes[i%8],h:[.84,.59,1.02,.72,.47,.93,.65,.8][i%8],w:2.3+.29*(i%3),len:6.4+(i%4)*.64}
}
export function gravelY(s,l){
 if(s<6||s>3460)return 0
 const b=hump(Math.round((s-35)/72)),edge=sat((5.85-abs(l))*1.4)
 const ruts=.048+.022*sin(.43*s+.47*l)+.014*cos(1.43*s-1.17*l)+.01*sin(3*l+1.86*s)
 let y=ruts*sat(min(s-6,3460-s)/11)
 if(b){
  const u=(s-b.s)/b.len,v=(l-b.l)/b.w
  y+=b.h*bell(u)*bell(v)+.39*b.h*bell((u-1.6)*1.16)*bell(v+.33)
 }
 return y*edge
}
export function suspension(g,dt){
 const a=cos(g.yaw+g.twist),b=sin(g.yaw+g.twist),w=g.wheelLift
 let ground=0
 for(let i=0;i<4;i++){
  const q3=g.car==='q3',jetour=g.car==='jetour',haval=g.car==='haval',x=(i<2?-1:1)*(q3?.781:jetour?.831:haval?.807:.791),z=q3?(i%2?-1.259:1.299):jetour?(i%2?-1.388:1.36):haval?(i%2?-1.337:1.452):i%2?-1.28:1.467
  ground+=(w[i]=gravelY(g.s+z*a-x*b,g.l+x*a+z*b))*.25
 }
 const pitch=Math.atan((w[0]+w[2]-w[1]-w[3])/5.48)
 const bank=Math.atan((w[2]+w[3]-w[0]-w[1])/3.24)
 const lip=gravelY(g.s,g.l)
 const floor=max(ground,lip-.17)
 const gap=floor-g.heave,vy=g.vertical
 const compression=(floor-g.floor)/dt-vy
 if(g.air>.065&&gap>-.18&&compression>1.65&&g.debounce<=0){
  g.landing=1;g.thump=min(1,compression*.16);g.debounce=.29
  g.shake=max(g.shake,.13*g.thump)
 }
 // The tyres can push against the ground but cannot pull the chassis down.
 g.vertical+=dt*max(-9.81,gap*205-21*vy)
 g.heave+=g.vertical*dt
 g.impactDust*=Math.exp(-dt*3.5)
 if(g.heave<floor-.102){
  g.heave=floor-.102
  if(g.vertical< -1.45){
   if(!g.debounce){g.landing=1;g.thump=min(1,-g.vertical*.21);g.debounce=.29}
   g.impactDust=min(1,-g.vertical*.21);g.shake=max(g.shake,.1*g.impactDust)
   g.v*=1-.079*g.impactDust
   if(g.vertical< -4.1)g.damage=min(98,g.damage+(-g.vertical-4.1)*2)
  }
  g.vertical=max(g.vertical,(floor-g.floor)/dt*.65,0)
 }
 g.floor=floor
 g.air=sat((g.heave-ground-.135)*6)
 const f=1-Math.exp(-dt*(1-g.air*.85)*15)
 g.pitch+=(pitch-g.pitch)*f
 g.bank+=(bank-g.bank)*f
 if(g.air)g.pitch-=g.air*.32*dt
 for(let i=0;i<4;i++){
  const dy=g.heave+(i%2?-1:1)*1.37*g.pitch+(i<2?-1:1)*.81*g.bank
  w[i]=max(-.143,min(.127,w[i]-dy))
 }
 const h=hump(Math.round((g.s-35)/72))
 if(h&&abs(g.s-h.s)<.36&&h.s!==g.lastHump){
  g.lastHump=h.s
  if(abs(g.l-h.l)>h.w*.76)g.bypassed++
  else g.crossed++
 }
}
// Rail reaction acts at the bumper. The rebound decays after separation;
// terminal impacts continue in world space until the body comes to rest.
export function rebound(g,dt){
 const f=g.fall
 if(f){
  f.t+=dt
  if(!f.wet){
   // Integrate from launch coordinates, independent of the rendering FPS.
   g.l=f.l+f.side*f.across*f.t
   g.s=f.s+f.along*f.t
   f.y=f.h+f.up*f.t-4.905*f.t*f.t
   g.twist+=g.spinVel*dt
   g.v=Math.hypot(f.across,f.along,f.up-9.81*f.t)
   if(f.y<=.28){f.wet=f.t;g.shake=.16}
  }else{
   const t=f.t-f.wet
   g.v*=Math.exp(-13*dt)
   f.y=-.24-2.7*t
   const distance=.066*(1-Math.exp(-15*t))
   g.s=f.s+f.along*(f.wet+distance)
   g.l=f.l+f.side*f.across*(f.wet+distance)
  }
  g.shake*=Math.exp(-dt*5)
  return
 }
 g.rebound*=Math.exp(-dt*4.5)
 if(g.stop){
  g.spinVel*=Math.exp(-2.25*dt)
  g.twist+=g.spinVel*dt
 }
 g.hopVel-=9.81*dt;g.hop+=g.hopVel*dt
 if(g.hop<0){g.hop=0;g.hopVel=g.hopVel<-.72?-g.hopVel*.23:0}
 if(!g.stop)return
 const limit=max(abs(g.l),roadLimit(g)-.94)
 g.l=min(limit,max(-limit,g.l+g.rebound*dt))
 g.s=min(3599,g.s+dt*g.coast);g.coast=max(0,g.coast-17*dt)
 g.v=g.coast;g.shake*=Math.exp(-dt*5)
}
