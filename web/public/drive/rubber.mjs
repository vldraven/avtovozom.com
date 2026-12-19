import {pavement} from './verge.mjs?v=30'
import {roadFrame} from './traffic.mjs?v=30'
import * as T from 'three'
import {at,shoulder,deckHeight,clamp} from './drive.mjs?v=30'
import {gravelY} from './suspension.mjs?v=30'

export function pose(o,x){
 if(x.fall){
  const f=x.fall,t=f.wet||f.t,p=at(x.s,x.l)
  o.position.set(p.x,f.y,p.z)
  o.rotation.set(.18*Math.sin(3.5*t)-.29*t,-p.a-x.yaw-x.twist,-f.side*(.43*t+.13*Math.sin(6*t)),'YXZ')
  return
 }
  const front=x.mode==='load'?deckHeight(x.s+1.41):0,rear=x.mode==='load'?deckHeight(x.s-1.41):0
  const p=at(x.s,x.l,.009+(front+rear)*.5+(x.bump||0)+(x.heave||0)+(x.hop||0))
  const slope=roadFrame(x.s,x.l)
  const pitch=Math.atan2(front-rear,2.82)+(x.pitch||0)+(x.load||0)*.017
  const bank=(x.roll||0)*.041+(x.bank||0)+Math.atan2(pavement(x,x.s,x.l+.8)-pavement(x,x.s,x.l-.8),1.6)+(x.hop||0)*.24
  o.position.copy(p);o.rotation.set(slope.pitch,-p.a,slope.roll,'YXZ')
  o.rotateY(-x.yaw-(x.twist||0));o.rotateX(pitch);o.rotateZ(bank)
 }
// Positions in the vehicle's own frame. The wheelbase need not be centred
// around the model origin. Positive z points towards the boot.
export const axles={corolla:[.766,-1.383,1.317,.32735],q3:[.781,-1.299,1.259,.349],jetour:[.831,-1.36,1.388,.357],haval:[.807,-1.452,1.337,.371],tank:[.791,-1.467,1.28,.373],g20:[.751,-1.552,1.264,.328],
 univ:[.79,-1.36,1.37,.34],su7:[.82,-1.49,1.418,.367],m4:[.81,-1.533,1.321,.372]}
export function ground(g,s,l){
 const y=g.mode==='load'?deckHeight(s):0
 if(Math.abs(l)>6.26)return y+pavement(g,s,l)
 return y+(g.gravel?gravelY(s,l):0)
}
function patch(g,x,z){
 const theta=g.yaw+g.twist,a=Math.cos(theta),b=Math.sin(theta)
 const s=g.s-z*a-x*b,l=g.l+x*a-z*b
 return at(s,l,ground(g,s,l))
}
// The same axle and footprint must drive the marks, brake smoke and
// dust. An unloaded wheel can hang over a crest while its mate touches.
export function contactAt(g,side,front=false){
 const [track,nose,tail]=axles[g.car]||axles.g20
 return patch(g,side*track-(g.car==='su7'?.04:0),front?nose:tail)
}
export function touching(g,side,front=false){
 const i=(side<0?0:2)+(front?0:1)
 return g.air<=.14&&g.hop<=.09&&g.wheelLift[i]>-.1499
}
export function slipAt(g,front){
 if(g.stop==='finish')return 0
 if(g.stop||g.spinout)return 1
 const powered=g.car==='univ'||g.car==='corolla'?front:!front||['tank','haval','su7'].includes(g.car)
 const skid=Math.max(front?0:g.donut||0,g.slide*(front?.43:1),g.serviceSlip,front?0:g.rearLock*.73,powered?g.spin:0)
 return skid
}
// Correct the suspension against the ground after applying body pitch,
// roll and the real loading ramp. Do not pin an airborne wheel to the dirt.
export function seatWheels(g,car){
 if(!axles[g.car])return
 const [track,front,rear,r]=axles[g.car]
 const m=car.matrix.makeRotationFromQuaternion(car.quaternion).elements
 let correction=0
 for(let i=0;i<4;i++){
  const z=i%2?rear:front,x=(i<2?-track:track)-(g.car==='su7'?.04:0)
  const contact=patch(g,x,z)
  let floor=contact.y
  if(g.gravel||g.align||Math.abs(g.l)>5.32){
   // The tyre has a footprint, not a point at its centre.
   for(const d of [-1,1]){
    floor=Math.max(floor,patch(g,x+d*.087,z).y-.006,patch(g,x,z+d*.09).y-.011)
   }
  }
  const y=car.position.y+m[1]*x+m[9]*z+m[5]*r
  g.wheelLift[i]=Math.max(-.15,(r+floor+.005-y)/m[5])
  correction=Math.max(correction,g.wheelLift[i]-.116)
 }
 if(correction>0){
  car.position.y+=correction*m[5]
  for(let i=0;i<4;i++)g.wheelLift[i]=Math.max(-.15,g.wheelLift[i]-correction)
 }
 car.matrixWorldNeedsUpdate=true
}

// Paired ribbons laid in world space. Even after the body rotates they stay
// on the road. One recyclable geometry, one draw call for the entire trail.
export function tyreMarks(scene){
 const N=820,geo=new T.BufferGeometry(),p=new Float32Array(N*18),uv=new Float32Array(N*12)
 const coords=new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage)
 const tex=new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage)
 geo.setAttribute('position',coords);geo.setAttribute('uv',tex)
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
  vertexShader:`varying vec2 trail; void main(){trail=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 trail; void main(){
   float u=trail.x;
   float groove=smoothstep(.1,.22,abs(fract(u*5.)-.5));
   float edge=smoothstep(0.,.09,min(u,1.-u));
   gl_FragColor=vec4(.035,.042,.049,edge*trail.y*(.60+.40*groove));
  }`})
 const road=new T.Mesh(geo,mat);road.frustumCulled=false;road.renderOrder=1
 scene.add(road);geo.setDrawRange(0,0)
 let previous=null,next=0,count=0
 const strength=[0,0]
 function clear(){previous=null;next=count=0;strength.fill(0);geo.setDrawRange(0,0)}
 function strip(a,b,alpha){
  const slot=next;next=(next+1)%N
  count=Math.min(count+1,N)
  let j=slot*6
  for(const i of [0,1,2,1,3,2]){
   const q=(i<2?a:b)[i%2]
   coords.setXYZ(j,q.x,q.y+.018,q.z)
   tex.setXY(j++,i%2,alpha)
  }
 }
 function draw(g,dt){
  if(g.air>.14||g.hop>.09||g.align>.05||g.v<.25||g.stop==='finish'){
   strength.fill(0);previous=null;return
  }
  for(let axle=0;axle<2;axle++){
   const skid=Math.max(slipAt(g,axle===1),g.gravel?.27:g.curb*.88)
   strength[axle]+=(skid-strength[axle])*(1-Math.exp(-dt*25))
  }
  if(Math.max(...strength)<.07){previous=null;return}
  if(previous&&Math.abs(g.s-previous.s)<.185&&Math.abs(g.l-previous.l)<.09)return
  const [track,front,rear]=axles[g.car]||axles.g20
  const wheels=[]
  const width=g.car==='tank'?.125:.115
  for(const z of [rear,front])for(const d of [-1,1]){
   const mid=track*d-(g.car==='su7'?.04:0)
   wheels.push(touching(g,d,z===front)?[patch(g,mid-width,z),patch(g,mid+width,z)]:null)
  }
  if(previous&&Math.abs(g.s-previous.s)<8){
   for(let i=0;i<4;i++){
    const weight=strength[i>>1]
    if(weight>.07&&previous.wheels[i]&&wheels[i])
     strip(previous.wheels[i],wheels[i],clamp(weight*.88,.075,.81))
   }
   geo.setDrawRange(0,count*6);coords.needsUpdate=tex.needsUpdate=true
  }
  previous={wheels,s:g.s,l:g.l}
 }
 return {draw,clear}
}
