// Local-space deformation from a rest pose. Bound cumulative deformation
// and protect the wheel arch and centre of the registration plate.
export function crease(attr,rest,side,force,h={},origin){
 const p=attr.array
 if(!side)p.set(rest)
 else{
  const x0=h.localX??side*.82,z0=-(h.localZ??1.92)
  const nx=h.lateral??side*.35,nz=-(h.front??.85)
  const depth=Math.min(.245,.011*force)*(h.scrape?.42:1)
  const limit=(v,m)=>Math.max(-m,Math.min(m,v))
  for(let i=0;i<p.length;i+=3){
   const x=rest[i]+(origin?.x||0),y=rest[i+1],z=rest[i+2]+(origin?.z||0)
   const d2=(x-x0)**2+1.35*(y-.63)**2+.84*(z-z0)**2
   if(d2>1.72)continue
   const arch=Math.hypot(Math.abs(z)-1.42,y-.39)
   const protect=Math.max(.075,Math.min(1,(arch-.4)*3.7))
   const plate=Math.abs(z)>1.85?Math.max(.12,Math.min(1,(Math.abs(x)-.19)*3.4)):1
   const k=depth*protect*plate*(1-d2/1.72)**2
   const fold=.86+.14*Math.cos(21*y+11*x-5*z)
   p[i]=rest[i]+limit(p[i]-rest[i]-nx*k*fold,.18*protect)
   p[i+1]=rest[i+1]+limit(p[i+1]-rest[i+1]+(.21+.15*Math.sin(x*15+z*21))*k,.074*protect)
   p[i+2]=rest[i+2]+limit(p[i+2]-rest[i+2]-nz*k*fold,.25*protect)
  }
 }
 attr.needsUpdate=true
}
