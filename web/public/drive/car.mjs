import {optics} from './optics.mjs?v=30'
import {crease} from './panels.mjs?v=30'
import {m4Cockpit} from './m4-cockpit.mjs?v=30'
import {addShadow} from './contact-shadow.mjs?v=30'
import * as T from 'three'
import {GLTFLoader} from './lib/loaders/GLTFLoader.js'
import {MeshoptDecoder} from './lib/meshopt_decoder.module.js'
import {clamp} from './drive.mjs?v=30'
export async function makeCar(bytes){
 const model=(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes,'./assets/')).scene
 model.updateMatrixWorld(true)
 const b=new T.Box3().setFromObject(model,true),c=b.getCenter(new T.Vector3()),scale=4.8/(b.max.z-b.min.z)
 const outer=[],cabin=[]
 const car=new T.Group(),wheels=[], panels=[],ghost=new T.Group()
 const cockpit=m4Cockpit(car,cabin)
 const paint=new T.MeshPhysicalMaterial({side:T.DoubleSide,color:0x83bdea,metalness:.69,roughness:.235,clearcoat:1,clearcoatRoughness:.135,envMapIntensity:1.12})
 const ghostMat=new T.MeshBasicMaterial({color:0x4ad6ff,transparent:true,opacity:.26,depthWrite:false,side:T.FrontSide})
 let lights
 c.y=b.min.y
 model.traverse(obj=>{
  if(!obj.isMesh)return
  const n=+obj.name.split('_')[1]
  if(n===21)return
  const data=obj.geometry,geo=new T.BufferGeometry(),count=data.attributes.position.count
  let mat=obj.material
  if([6,7,23,28].includes(n))mat=paint
  if(n===25)mat=new T.MeshPhysicalMaterial({color:0x66788a,transparent:true,opacity:.605,metalness:.36,roughness:.08,depthWrite:false,side:T.FrontSide})
  if(n===13){lights=mat=mat.clone();mat.depthWrite=false}
  if(n===17){mat.emissive.set(0xff0b02);mat.emissiveIntensity=.82}
  if(n===27){mat.emissive.set(0xfffaff);mat.emissiveIntensity=.95}
  if(n===32){mat.color.set(0xe84415)}
  const norm=new T.Matrix3().getNormalMatrix(obj.matrixWorld),v=new T.Vector3()
  for(const key of ['position','normal']){
   if(!data.attributes[key])continue
   const p=new Float32Array(count*3)
   for(let i=0;i<count;i++){
    v.fromBufferAttribute(data.attributes[key],i)
    if(key==='position')v.applyMatrix4(obj.matrixWorld).sub(c).multiplyScalar(scale)
    else v.applyNormalMatrix(norm)
    p[3*i]=-v.x;p[3*i+1]=v.y;p[3*i+2]=-v.z
   }
   geo.setAttribute(key,new T.BufferAttribute(p,3))
  }
  for(const a of ['uv','uv1'])if(data.attributes[a]){
   const u=data.attributes[a],values=new Float32Array(2*count)
   for(let i=0;i<count;i++){values[i*2]=u.getX(i);values[i*2+1]=u.getY(i)}
   geo.setAttribute(a,new T.BufferAttribute(values,2))
  }
  geo.index=data.index.clone()
  cockpit.split(n,geo,mat)
  if([23,25,33,34,28,6].includes(n))ghost.add(new T.Mesh(geo,ghostMat))
  if(n===33||n===34){
   const p=geo.attributes.position, idx=geo.index,indices=[[],[],[],[]]
   for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i)
    indices[(p.getX(a)>0?2:0)+(p.getZ(a)>0?1:0)].push(a,idx.getX(i+1),idx.getX(i+2))
   }
   indices.forEach((list,i)=>{
    const w=new T.Group(),pivot=new T.Group(),shape=new T.BufferGeometry()
    shape.attributes={...geo.attributes};shape.setIndex(list)
    const o=new T.Mesh(shape,mat)
    w.position.set(i>1?.81:-.81,.372,i%2?1.321:-1.533)
    o.position.copy(w.position).negate();w.add(pivot);pivot.add(o);car.add(w)
    wheels.push({w,pivot,front:i%2===0});outer.push(w)
   })
  }else{
   const mesh=new T.Mesh(geo,mat)
   mesh.name=obj.name;car.add(mesh)
   if([8,9,10,15,16,18,19,29].includes(n))cabin.push(mesh)
   if([32,27,20,30,22,14,26,5,25].includes(n))outer.push(mesh)
   if(![10,12,15,16,18,19,32].includes(n)){
    const attr=geo.attributes.position
    panels.push({attr,base:attr.array.slice()})
   }
  }
 })
 // Seat the rear plate on the recessed panel, not on the bumper.
 const panel=car.children.filter(m=>m.material===paint)
 const depth=y=>new T.Raycaster(new T.Vector3(0,y,3),new T.Vector3(0,0,-1)).intersectObjects(panel,false)[0]?.point.z
 const lo=depth(.76),hi=depth(.874)
 if(lo&&hi){
  const bracket=new T.Group()
  bracket.position.set(0,.817,(lo+hi)/2+.006)
  bracket.rotation.x=Math.atan2(hi-lo,.114)
  const mount=new T.Mesh(new T.BoxGeometry(.507,.123,.014),new T.MeshStandardMaterial({color:0x131b24,roughness:.41}))
  bracket.add(mount)
  const cv=document.createElement('canvas');cv.width=1024;cv.height=232
  const ctx=cv.getContext('2d')
  ctx.fillStyle='#07131e';ctx.fillRect(0,0,1024,232)
  ctx.fillStyle='#f7fbff';ctx.font='800 147px Manrope,sans-serif';ctx.textAlign='center';ctx.fillText('avtovozom',512,166)
  for(const x of [35,989]){
   ctx.beginPath();ctx.arc(x,116,8,0,2*Math.PI);ctx.fillStyle='#788795';ctx.fill()
  }
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  const plate=new T.Mesh(new T.PlaneGeometry(.496,.112),new T.MeshBasicMaterial({map,toneMapped:false}))
  plate.position.z=.0076;bracket.add(plate);car.add(bracket)
 }
 addShadow(car,'m4')
 function dent(side=0,force=0,hit){
  for(const {attr,base} of panels)crease(attr,base,side,force,hit)
 }
 // Keep the precise silhouette in the showroom. Use a spatially coalesced
 // index on slower devices, retaining the original deformable attributes.
 const lods=[]
 car.traverse(m=>{
  if(!m.isMesh||m.parent===cockpit.rotor||cabin.includes(m)||!m.geometry.index||m.geometry.index.count<3800)return
  const geom=m.geometry,idx=geom.index.array,p=geom.attributes.position
  const step=m.name==='Object_23'||m.name==='Object_28'?.022:.035
  const cells=new Map(),tri=[],seen=new Set()
  function lookup(a){
   const key=(Math.round(p.getX(a)/step)+100)*1000000+Math.round(p.getY(a)/step)*1000+Math.round(p.getZ(a)/step)
   if(!cells.has(key))cells.set(key,a)
   return cells.get(key)
  }
  for(let j=0;j<idx.length;j+=3){
   const a=lookup(idx[j]),b=lookup(idx[j+1]),c=lookup(idx[j+2])
   if(a===b||b===c||a===c)continue
   const id=a*4294967296+b*65536+c
   if(!seen.has(id)){tri.push(a,b,c);seen.add(id)}
  }
  const lite=new T.BufferGeometry();lite.attributes={...geom.attributes};lite.setIndex(tri)
  lods.push({m,geom,lite})
 })
 const tails=optics(lights,'m4')
 return {car,paint,dent,ghost,dials:cockpit.dials,live:cockpit.live,lod(mode,low){
  for(const {m,geom,lite} of lods)m.geometry=low?lite:geom
  for(const m of outer)m.visible=mode===0
  for(const m of cabin)m.visible=mode===2||(!low&&mode===0)
 },update(v,steer,brake,dt,lift,spin=0,lock=0,reverse=false){
  cockpit.turn(steer)
  wheels.forEach(({w,pivot,front},i)=>{w.position.y=.372+(lift?.[i%4]||0);pivot.rotation.x-=(front?v-15*spin:v*(1-lock))*dt/.372;if(front)w.rotation.y=-steer*.3})
  tails(brake,reverse)
 }}
}
