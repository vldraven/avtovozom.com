// Use sustained frame times. A single long shader compile, a resize or resuming
// a hidden tab shouldn't trigger reallocations. Locked 30 Hz is a valid target.
export function frameBudget(mobile){
 const scales=mobile?[1,.92,.81,.71,.62]:[1,1,.93,.86,.79]
 let elapsed=0,samples=0,level=0,headroom=0,misses=0
 function reset(clear=false){
  elapsed=samples=headroom=misses=0
  if(clear)level=0
 }
 function tick(dt){
  if(!(dt>0)||!Number.isFinite(dt))return
  elapsed+=Math.min(.27,dt);samples++
  if(dt>.039)misses++
  if(elapsed<(mobile?.65:1.65)||samples<3)return
  const fps=samples/elapsed
  const slow=mobile?misses>=2&&(fps<28||misses>samples*.2):fps<28
  if(slow){
   level=Math.min(4,level+(mobile&&fps<20?2:1))
   headroom=0
  }else if(fps>49){
   headroom+=elapsed
   if(!mobile||headroom>=4){level=Math.max(0,level-1);headroom=0}
  }else headroom=0
  elapsed=samples=misses=0
 }
 return {tick,reset,get level(){return level},get scale(){return scales[level]}}
}
export function pixelRatio(mobile,high,race,width,height,dpr,scale){
 const limit=mobile?(high?3200000:race?1140000:1770000):(high?6400000:3920000)
 const max=Math.min(dpr,mobile?3:2,Math.sqrt(limit/(width*height)))
 return Math.min(max,Math.max(mobile?1:.72,scale*max))
}
