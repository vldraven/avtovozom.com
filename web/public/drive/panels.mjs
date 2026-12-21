// Local-space deformation from a rest pose. Bound cumulative deformation
// and protect the wheel arch and centre of the registration plate.
export function crease(attr,rest,side,force,h={},origin){
 const p=attr.array
 if(!side)p.set(rest)
 else{
  const x0=h.localX??side*.82,z0=-(h.localZ??1.92)
  const nx=h.lateral??side*.35,nz=-(h.front??.85)
  const kerb=h.kind==='curb'
  const depth=Math.min(.245,.0135*force)*(h.scrape?.42:kerb?.33:1)
  const span=h.scrape?1.25:.54+Math.min(.52,force*.033)
  const height=kerb?.17:h.scrape?.29:.43+Math.min(.23,force*.016)
  const limit=(v,m)=>Math.max(-m,Math.min(m,v))
  for(let i=0;i<p.length;i+=3){
   const x=rest[i]+(origin?.x||0),y=rest[i+1],z=rest[i+2]+(origin?.z||0)
   const along=(x-x0)*nz-(z-z0)*nx
   const across=(x-x0)*nx+(z-z0)*nz
   const d2=(along/span)**2+(across/(kerb?.49:.84))**2+((y-(kerb?.23:.62))/height)**2
   if(d2>=1)continue
   const arch=Math.hypot(Math.abs(z)-1.42,y-.39)
   const protect=Math.max(.075,Math.min(1,(arch-.4)*3.7))
   const plate=Math.abs(z)>1.85?Math.max(.12,Math.min(1,(Math.abs(x)-.19)*3.4)):1
   const k=depth*protect*plate*(1-d2)**2
   const fold=1+.17*Math.cos(27*y+10*along)+.08*Math.cos(37*along-8*y)
   p[i]=rest[i]+limit(p[i]-rest[i]-nx*k*fold,.18*protect)
   p[i+1]=rest[i+1]+limit(p[i+1]-rest[i+1]+(.2+.22*Math.sin(along*14+y*23))*k,.074*protect)
   p[i+2]=rest[i+2]+limit(p[i+2]-rest[i+2]-nz*k*fold,.25*protect)
  }
 }
 attr.needsUpdate=true
}
