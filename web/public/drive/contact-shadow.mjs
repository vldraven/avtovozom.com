import * as T from 'three'
import {at,clamp,L} from './drive.mjs?v=30'
import {axles,ground} from './rubber.mjs?v=30'

// One draw call per active car. Bake the body footprint and the four tyre
// lobes once, then drape the grid over the surface independently of the body.
const shadows=new WeakMap()
export function addShadow(car,id){
 const [track,front,rear]=axles[id]||axles.g20
 const geo=new T.PlaneGeometry(3.2,6.4,16,32),pos=geo.attributes.position
 const color=new T.BufferAttribute(new Float32Array(pos.count*4),4)
 color.setUsage(T.DynamicDrawUsage);pos.setUsage(T.DynamicDrawUsage)
 geo.setAttribute('color',color)
 const patch=new T.Mesh(geo,new T.MeshBasicMaterial({
  vertexColors:true,transparent:true,depthWrite:false,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
 }))
 const values=new Float32Array(pos.count*5)
 const shift=id==='su7'?.04:0
 const axle=id==='tank'||id==='haval'?1.065:1
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=-pos.getY(i),k=i*5
  const d=Math.abs(x+shift)
  values[k]=x;values[k+1]=z
  values[k+2]=.68*Math.exp(-((d/(1.04*axle))**4+(z/2.24)**4))
  const frontHalf=z<0
  const dx=(d-track)/.218,dz=(z-(frontHalf?front:rear))/.294
  values[k+3]=.95*Math.exp(-dx*dx-dz*dz)
  values[k+4]=(x<0?0:2)+(frontHalf?0:1)
  color.setXYZW(i,.001,.002,.004,0)
 }
 patch.name='Contact occlusion';patch.matrixAutoUpdate=false;patch.frustumCulled=false
 car.add(patch)
 shadows.set(car,{patch,values,pos,color,origin:new T.Matrix4()})
 return patch
}

export function projectShadow(car,g){
 const item=shadows.get(car)
 if(!item)return
 const {patch,values,pos,color,origin}=item
 patch.visible=!g.fall
 if(g.fall)return
 const mid=at(g.s,g.l)
 // Garage orientation is reversed. Use the visible chassis yaw for both
 // directions, retaining a level shadow even when the body rolls or jumps.
 const angle=-car.rotation.y-mid.a,c=Math.cos(angle),sn=Math.sin(angle)
 car.updateMatrix()
 patch.matrix.copy(car.matrix).invert().multiply(origin.makeTranslation(mid.x,mid.y,mid.z))
 patch.matrixWorldNeedsUpdate=true
 const lift=Math.max(0,g.heave-g.floor)+g.hop
 const body=1/(1+lift*6),fade=clamp(1-7*lift,0,1)
 const ramp=g.mode==='load'&&g.s>L-14
 for(let i=0;i<pos.count;i++){
  const k=i*5,x=values[k],z=values[k+1]
  const s=g.s-z*c-x*sn,l=g.l+x*c-z*sn
  const p=at(s,l,ground(g,s,l))
  const centreDrop=ramp&&s>L-3?.055*clamp((.4-Math.abs(l))*7,0,1):0
  pos.setXYZ(i,p.x-mid.x,p.y-mid.y+.012-centreDrop,p.z-mid.z)
  const weight=clamp((.15+g.wheelLift[values[k+4]])*12,0,1)
  const tyre=values[k+3]*weight*fade
  let opacity=1-(1-values[k+2]*body)*(1-tyre)
  if(ramp&&s>L-10){
   // The ramp has open air between the rails, and a solid deck at the top.
   const d=Math.abs(l)
   opacity*=clamp((1.28-d)*7,0,1)
   if(s<L-3)opacity*=clamp((d-.37)*8,0,1)
  }
  color.setW(i,opacity)
 }
 pos.needsUpdate=color.needsUpdate=true
}
