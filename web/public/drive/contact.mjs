// Body sections in metres, from rear bumper to front bumper. Mirrors and
// decorative trim do not contribute to the solid collision envelope.
const {sin,cos,abs,min,max,sign}=Math
function footprint(w,nose,tail,boxy=false){
 const r=boxy?.19:.39
 return [[-.5*w,nose],[.5*w,nose],[.86*w,nose-r*.33],[w,nose-r-.08],[w,-tail+r+.06],[.89*w,-tail+r*.28],[.55*w,-tail],[-.55*w,-tail],[-.89*w,-tail+r*.28],[-w,-tail+r+.06],[-w,nose-r-.08],[-.86*w,nose-r*.33]]
}
export const hulls={
 corolla:footprint(.875,2.285,2.292),q3:footprint(.895,2.155,2.165),
 g20:footprint(.886,2.312,2.309),m4:footprint(.922,2.35,2.29),
 haval:footprint(.928,2.326,2.26,true),tank:footprint(.934,2.28,2.17,true),
 su7:footprint(.947,2.443,2.45),univ:footprint(.891,2.235,2.397),
 jetour:footprint(.929,2.28,2.3),a06:footprint(.922,2.38,2.38)
}
const shapes=new Map()
function transform(points,x,z,angle){
 const s=sin(angle),c=cos(angle)
 return points.map(([u,v])=>[x+u*c+v*s,z+v*c-u*s])
}
// Separating axes of both oriented hulls. x points across the road and
// z points down the road in the player's local road frame.
export function proximity(g,o,at){
 const a=at(g.s,g.l),b=at(o.s,o.l)
 const dx=b.x-a.x,dz=b.z-a.z,c=cos(a.a),s=sin(a.a)
 const x=dx*c+dz*s,z=dx*s-dz*c
 const theta=g.yaw+g.twist,beta=b.a-a.a+o.skew+(o.departure||0)
 const A=transform(hulls[g.car],0,0,theta)
 if(!shapes.has(o.size)){
  const [w,,length]=o.size
  shapes.set(o.size,footprint(w*.465,length*.488,length*.488,o.type===2||o.type===3))
 }
 const B=transform(o.hull||shapes.get(o.size),x,z,beta)
 let gap=-Infinity,nx=0,nz=0,edge=0
 for(const poly of [A,B])for(let i=0;i<poly.length;i++){
  const u=poly[i],v=poly[(i+1)%poly.length]
  const tx=u[0]-v[0],tz=u[1]-v[1]
  const k=(tz*x-tx*z>=0?1:-1)/Math.hypot(tx,tz)
  const px=tz*k,pz=-tx*k
  let hi=-Infinity,lo=Infinity
  for(const p of A)hi=max(hi,px*p[0]+pz*p[1])
  for(const p of B)lo=min(lo,px*p[0]+pz*p[1])
  if(lo-hi>gap){gap=lo-hi;nx=px;nz=pz;edge=hi}
 }
 if(gap>0)return {gap}
 // Intersect the two projected contact patches rather than using the
 // centre of either car. This distinguishes a door scrape from a fender hit.
 let lA=Infinity,rA=-Infinity,lB=Infinity,rB=-Infinity
 for(const [u,v] of A)if(nx*u+nz*v>edge-.055){const t=nz*u-nx*v;lA=min(lA,t);rA=max(rA,t)}
 for(const [u,v] of B)if(nx*u+nz*v<edge+gap+.055){const t=nz*u-nx*v;lB=min(lB,t);rB=max(rB,t)}
 const t=(max(lA,lB)+min(rA,rB))*.5
 const px=nx*edge+nz*t,pz=nz*edge-nx*t
 const localX=px*cos(theta)-pz*sin(theta),localZ=pz*cos(theta)+px*sin(theta)
 const lateral=nx*cos(theta)-nz*sin(theta),front=nz*cos(theta)+nx*sin(theta)
 const zone=abs(front)>.78?(front>0?'nose':'tail'):abs(localZ)>1.08?'quarter':'door'
 return {gap,nx,nz,x,z,px,pz,localX,localZ,lateral,front,zone,beta}
}

export function collide(g,o,hit,impact){
 const {nx,nz,x,z,px,pz,localX,localZ,lateral,front,zone,beta}=hit
 const depth=.001-hit.gap
 const side=sign(localX)||sign(nx)||1
 const speed=g.reverse?-g.v:g.v
 const omega=g.circleRate||g.yawRate+g.roadTurn+g.slipRate
 const velocity=(o.against?-o.v:o.v)+(o.recoil||0)
 const spin=o.spin||0
 const vx=speed*sin(g.travel)+g.rebound+omega*pz-o.push-spin*(pz-z)
 const vz=speed*cos(g.travel)-omega*px-velocity+spin*(px-x)
 const closing=nx*vx+nz*vz
 const slide=vx*nz-vz*nx,tangential=abs(slide)
 // Minimal separation. The civilian car yields if it runs into us.
 const portion=z<0&&nz<-.6?.12:.74
 g.l-=nx*depth*portion;o.l+=nx*depth*(1-portion)
 g.s=max(0,g.s-nz*depth*portion);o.s+=nz*depth*(1-portion)
 const mass=o.type===2?1.52:o.size[1]>1.7?1.12:1
 const delta=max(0,closing)*mass/(1+mass)*(o.inContact?1:1.22)
 // Friction along the panels cannot exceed the available normal impulse.
 // Share this impulse, including its moment about each vehicle's centre.
 const friction=Math.sign(slide)*min(delta*.24,tangential*mass/(1+mass))
 const jx=delta*nx+friction*nz,jz=delta*nz-friction*nx
 const longitudinal=jx*sin(g.travel)+jz*cos(g.travel)
 const previous=g.v
 if(!g.reverse)g.v=max(0,g.v-longitudinal)
 else if(closing>.1){g.reverseBlocked=true;g.v=0}
 const next=(o.against?-1:1)*(velocity+jz/mass)
 o.v=max(0,next);o.recoil=(o.against?-1:1)*min(0,next)
 if(o.inContact||o.cool>0)return
 o.inContact=true;o.done=true
 if(closing<=.12&&tangential<2)return
 g.chain=0;g.passTime=-9
 o.cool=.74;o.brake=.76
 const u=px-x,v=pz-z
 const power=min(1,delta/13.6)
 o.shock=.23+1.42*power
 o.hazards=.72+power*5.7
 o.spin=max(-2.65,min(2.65,(v*jx-u*jz)*.235/mass))
 o.tilt=(o.against?-1:1)*nz*power*.077
 const injury={x:u*cos(beta)-v*sin(beta),z:-v*cos(beta)-u*sin(beta),
  dx:(nx*cos(beta)-nz*sin(beta))*power,dz:-(nz*cos(beta)+nx*sin(beta))*power,power}
 if(!o.dent||o.dent.power<=power)o.dent=injury
 const scrape=closing<3.15&&tangential>closing*1.5
 const force=closing*(.56+.12*mass)+min(scrape?1.4:2,tangential*.057)
 const point={s:g.s+pz,l:g.l+px,rear:localZ<0,localX,localZ,lateral,front,zone,scrape,tangential,normal:max(0,closing)}
 const after=g.v
 g.v=previous
 impact(g,side,force,'car',point)
 if(g.stop)g.coast=nz>.36?min(g.coast,o.v*.48):g.coast*.64
 else{
  g.v=after
  g.rebound-=max(-5.8,min(5.8,jx*.75))
  g.spinVel-=Math.max(-2.3,min(2.3,(pz*jx-px*jz)*.14))
 }
 o.push+=max(-8.8,min(8.8,jx/mass))
}
