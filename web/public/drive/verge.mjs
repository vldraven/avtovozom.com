// One layout for the terrain, visible objects and tyre/contact solver.
// A section can be streamed in any order, at either graphics quality.
const {sin,cos,abs,min,max}=Math
const ease=x=>{x=min(1,max(0,x));return x*x*(3-2*x)}
// The first blocks are followed by a forest expressway. The ramps
// and terminal occupy their own paved service area.
export const streets=s=>s<600||s>=3200
export const urbanAt=(g,s=g.s)=>g.city&&(s>=3200||!g.highway&&streets(s))
export const pavement=(g,s,l)=>urbanAt(g,s)?ease((abs(l)-6.14)/.31)*.144:shoulder(s,l,g.gravel)
export const span=s=>s>=900&&s<=1300
const opening=s=>ease(max(900-s,s-1300)/95)*ease((3540-s)/100)
// A winding cut through the rocks, independent of the coastal bridge.
// All terrain, sign placement, wheel and obstacle queries share this edge.
function passWidth(s){
 const gorge=ease((s-800)/136)*ease((1390-s)/128)
 return 9.2+ease((3540-s)/100)*(14.5-gorge*(10.6+1.36*sin(s*.043)+.73*cos(s*.079)))
}
export const edge=(s,dirt=false)=>dirt?passWidth(s):9.2+14.5*opening(s)
export function roadLimit(g){
 if(urbanAt(g))return 7.91
 const bank=edge(g.s,g.gravel)
 if(!g.city)return bank
 // Bring the shoulder in over a full approach, including in reverse.
 const approach=g.highway?3200-g.s:min(g.s-600,3200-g.s)
 return 7.91+(bank-7.91)*ease(approach/95)
}
export function shoulder(s,l,dirt=false){
 const d=abs(l)-6.26
 if(d<=0||!dirt&&span(s))return 0
 const side=dirt?ease((3540-s)/100):opening(s)
 const grass=ease(d/2.4)*(.095+.041*sin(s*.76+l)+.027*cos(s*1.14-l*.42))
 const folds=ease(d/6)*(.13*sin(s*.21+l*.38)+.083*sin(.33*s-l*.61)+.05*cos(.62*l))
 const berm=ease((abs(l)-edge(s,dirt)+3)/5.6)
 return side*(grass+folds+1.62*berm)
}

// Roadside chevrons share the exact post positions with the contact solver.
export function signOffset(s,k,city,dirt=false){
 if(s%16||abs(k)<=.0052||!dirt&&span(s))return 0
 return (k>0?-1:1)*(city?6.08:9.45)
}
const sections=new Map(),rockSpine=[-.69,0,.69],trunk=[0]
export function features(start,dirt=false){
 const id=dirt?start+1:start
 if(sections.has(id))return sections.get(id)
 const items=[]
 let seed=(start+3257)*173|0
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 for(const side of [-1,1]){
  for(let s=start;s<start+200;s++){
   if(s>30&&s<3490&&(s+(side<0?13:0))%56===28&&edge(s,dirt)>15)
    items.push({kind:'rock',s,l:side*10.04,side,r:1.39})
  }
  // Vary the setback and group trees, leaving clearings around bends.
  for(let i=0;i<22;i++){
   const s=start+(i+.08+.82*random())*200/22
   if(edge(s,dirt)<21||s<12||s>3440||side<0&&s<181||side>0&&abs(s-48)<11)continue
   if(random()<(side>0?.12:.42))continue
   tree(s,side*(13.8+7.9*random()))
  }
  const normalSeed=seed
  for(let i=0;i<14;i++){
   const s=start+4+14*i+2.8*sin(start+i*5.6+side)
   if(s<240||s>3410||edge(s,dirt)<19||sin(.009*s+side)<-.46)continue
   const l=side*(11.67+1.47*sin(s*.92+side))
   if(items.some(o=>o.side===side&&abs(o.s-s)<3&&abs(o.l-l)<3.5))continue
   tree(s,l)
  }
  seed=normalSeed
  if(start===0&&side===1)tree(48,14)
  function tree(s,l){
   const h=7+random()*9,w=h*(.78+.16*random()),t=Math.floor(random()*4)
   items.push({kind:'tree',s,l,side,r:max(.145,w*(t%2?.011:.017)),h,w,t,a:random()*Math.PI*2})
  }
 }
 sections.set(id,items)
 return items
}

// Query only the current chunk and its neighbour near a seam. Use the
// world's frame to keep the contact accurate even on the inside of a bend.
export function contact(g,at){
 if(abs(g.l)<5.9)return
 const p=at(g.s,g.l),yaw=g.yaw+g.twist
 const a=p.a+yaw,c=cos(a),b=sin(a)
 let best
 for(let key=Math.floor((g.s-7)/200)*200;key<=g.s+7;key+=200){
  for(const item of features(key,g.gravel)){
   if(abs(item.s-g.s)>7||abs(item.l-g.l)>4.3)continue
   // The 4.16 m rock has a short spine and rounded ends.
   const offsets=item.kind==='rock'?rockSpine:trunk
   for(const offset of offsets){
    const o=at(item.s+offset,item.l),x=o.x-p.x,z=o.z-p.z
    const u=x*c+z*b,f=x*b-z*c
    // Closest point on the body to the trunk or rounded boulder.
    const dx=u-min(.95,max(-.95,u)),df=f-min(2.26,max(-2.16,f))
    const d=Math.hypot(dx,df)
    if(d>=item.r)continue
    let depth=item.r-d,right=0,forward=0
    if(d){right=dx/d;forward=df/d}
    else{
     // A thin trunk can cross a corner within a single tick.
     // Expel it through the nearest face, including in a spin.
     const sideGap=.95-abs(u),endGap=min(2.26-f,2.16+f)
     if(sideGap<endGap)right=Math.sign(u)||1
     else forward=f>.05?1:-1
     depth+=min(sideGap,endGap)
    }
    if(best&&depth<best.depth)continue
    best={kind:item.kind,depth,localX:max(-.95,min(.95,u)),localZ:max(-2.16,min(2.26,f)),
     lateral:cos(yaw)*right+sin(yaw)*forward,
     along:cos(yaw)*forward-sin(yaw)*right,
     side:Math.sign(u)||item.side}
   }
  }
 }
 return best
}
