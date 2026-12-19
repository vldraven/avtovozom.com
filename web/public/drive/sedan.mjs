import {optics} from './optics.mjs?v=30'
import {crease} from './panels.mjs?v=30'
import * as T from 'three'
import {addShadow} from './contact-shadow.mjs?v=30'

// Cars are licensed under CC BY 4.0. See in-game credits for each model.
export async function sedan(data,ev,uni=false,haval=false,jetour=false,modelId){
 const corolla=modelId==='corolla',q3=modelId==='q3'
 const mapped=ev||haval||corolla
 const car=new T.Group(),ghost=new T.Group(),panels=[],wheels=[],images=[]
 const groups={shell:car}
 function group(id,x=0,y=0,z=0){
  const g=groups[id]=new T.Group()
  car.add(g);g.position.set(x,y,z);return g
 }
 const cabin=group('cabin')
 const steering=haval?group('steering',-.38,1.05927,-.52592):ev?group('steering',-.3984,.918,-.385):null
 const column=haval?new T.Vector3(0,.48233,.87599).normalize():ev?new T.Vector3(0,.34,.94).normalize():null
 const doors=[-1,1].map(d=>group(d<0?'left':'right',d*(haval?.915:.863),0,haval?-.825:-.91))
 for(const side of [-1,1])for(const front of [true,false]){
  const id=(front?'f':'b')+(side<0?'l':'r')
  const x=corolla?.766*side:q3?.781*side:jetour?.831*side:haval?.807*side:uni?side*(front?.791:.78):ev?(side<0?-.86:.78):side*.751,y=corolla?.32735:q3?.349:jetour?.357:haval?.371:uni?.34:ev?.367:.328
  const hub=group(id,x,y,corolla?(front?-1.383:1.317):q3?(front?-1.299:1.259):jetour?(front?-1.36:1.388):haval?(front?-1.452:1.337):uni?(front?-1.36:1.37):ev?(front?-1.49:1.418):(front?-1.552:1.264))
  wheels.push({hub,front,base:y})
 }
 const metal=(color,metalness=.25,roughness=.31,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...extra})
 const light=(color,k)=>metal(color,.13,.24,{emissive:color,emissiveIntensity:k})
 const paint=new T.MeshPhysicalMaterial({metalness:.55,roughness:.239,clearcoat:.94,clearcoatRoughness:.105,side:T.DoubleSide})
 const glass=metal(0x253848,.28,.12,{transparent:true,opacity:.635,depthWrite:false,side:T.FrontSide})
 if(!mapped){glass.opacity=jetour?.968:uni?.91:.864;glass.roughness=.081;glass.metalness=.48}
 if(!mapped)Object.assign(glass,{depthWrite:true,side:T.DoubleSide,forceSinglePass:false,roughness:.165,metalness:.28,envMapIntensity:1.05})
 const mat={caliper:metal(0xad1719,.41,.32),carpaint:paint,windowglass:glass,clearglass:metal(0xc7f0ff,.25,.105,{transparent:true,opacity:.17,depthWrite:false,side:T.FrontSide}),
  chrome:metal(0xc5ced9,.82,.2),black:metal(0x191d23,.17,.4),gloss:metal(0x11141a,.47,.19),
  blue:metal(0x1265c8),white:metal(0xfbfcff),badge:metal(0xe4e9ef,.8,.22),
  redglass:light(0xbc0313,.79),lights:light(0xb3d3db,mapped||uni?.62:1.51),radar:metal(0x192029,.49,.16),
  mattemetal:metal(0x343941,.61,.37),darkglass:metal(0x121b26,.42,.13),mirror:metal(0xcad6de,.94,.07),
  interior:metal(0x28292b,.08,.5),rim_second:metal(0x222831,.79,.24),material:metal(0xc2cbd5,.88,.22),
  tire:metal(ev?0xffffff:0x141517,ev?.19:.035,.58),brakedisk:metal(0x757981,.64,.42)}
 for(const key of ['seat','cabin','dash','door','bodymap'])mat[key]=metal(0xffffff,.05,.48)
 if(corolla)Object.assign(mat,{
  trim:metal(0xffffff,.31,.39),grille:metal(0xd9dfe3,.29,.356),
  lens:metal(0xffffff,.27,.15,{transparent:true,depthWrite:false,side:T.FrontSide}),
  reflector:light(0xe02216,.4),platebase:metal(0xffffff,.19,.25),
  tire:metal(0xe4e5e6,.24,.38)
 })
 if(q3){glass.opacity=.988;mat.material.roughness=.26}
 const cyan=new T.MeshBasicMaterial({color:0x62eaff,transparent:true,opacity:.23,depthWrite:false})
 const n=new DataView(data).getUint32(0,true)
 const records=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,n)))
 let offset=4+n
 for(const [key,count,length,size] of records){
  if(key[0]==='@'){
   const m=mat[key.slice(1)],blob=new Blob([new Uint8Array(data,offset,count)],{type:length})
   offset+=count
   const url=URL.createObjectURL(blob)
   images.push(new T.TextureLoader().loadAsync(url).then(t=>{
    t.flipY=false;t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=2;m.map=t
   }).finally(()=>URL.revokeObjectURL(url)))
   continue
  }
  const [part,name]=key.split(' '),stride=mapped?8:6
  const raw=new Int16Array(data,offset,count*stride);offset+=count*stride*2
  const idx=new (size===2?Uint16Array:Uint32Array)(data,offset,length)
  offset=(offset+length*size+3)&~3
  const pos=new Float32Array(count*3),norm=new Int16Array(count*3),uv=mapped?new Float32Array(count*2):null
  const root=groups[part],origin=root.position.toArray()
  for(let i=0;i<count;i++){
   for(let k=0;k<3;k++){
    pos[i*3+k]=raw[i*stride+k]*.0001-origin[k]
    norm[i*3+k]=raw[i*stride+3+k]
   }
   if(uv){uv[2*i]=raw[8*i+6]/8192;uv[2*i+1]=raw[8*i+7]/8192}
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.BufferAttribute(norm,3,true))
  if(uv)geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  geo.setIndex(new T.BufferAttribute(idx,1))
  const mesh=new T.Mesh(geo,mat[name]);mesh.name=key;root.add(mesh)
  if(!mapped&&!uni&&!jetour&&!q3&&(part==='fl'||part==='bl')){
   const mirror=mesh.clone();mirror.scale.x=-1;groups[part[0]+'r'].add(mirror)
  }
  if((root===car||doors.includes(root))&&name!=='windowglass')panels.push([geo.attributes.position,pos.slice(),root===car?null:root.position])
  if(['carpaint','windowglass','black','tire'].includes(name)){
   const proxy=new T.Mesh(geo,cyan);proxy.position.copy(root.position);ghost.add(proxy)
   if(!mapped&&!uni&&!jetour&&!q3&&name==='tire'){const other=proxy.clone();other.position.x*=-1;other.scale.x=-1;ghost.add(other)}
  }
 }
 await Promise.all(images)
 if(corolla){
  mat.tire.map=mat.trim.map
  mat.reflector.map=mat.reflector.emissiveMap=mat.lens.map
 }
 let live
 if(ev){
  const {rigWheel,cockpit}=await import('./su7-live.mjs?v=30')
  rigWheel(cabin,steering)
  live=cockpit(car,cabin,doors,matchMedia('(pointer:coarse)').matches)
 }
 const tails=optics(corolla?mat.reflector:mat.redglass,modelId)
 const cv=document.createElement('canvas');cv.width=640;cv.height=160
 const ctx=cv.getContext('2d')
 ctx.fillStyle='#061626';ctx.fillRect(0,0,640,160)
 ctx.fillStyle='#fff';ctx.font='800 96px Manrope,sans-serif';ctx.textAlign='center';ctx.fillText('avtovozom',320,111)
 const texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
 const plate=new T.MeshBasicMaterial({map:texture,toneMapped:false})
 for(const d of [-1,1]){
  const obj=new T.Mesh(new T.PlaneGeometry(.464,.119),plate)
  if(corolla){
   obj.position.set(0,d===1?.777:.382,d===1?2.252:-2.326)
   if(d===1)obj.rotation.x=-.219
  }
  else if(q3)obj.position.set(0,d===1?.854:.489,d===1?1.924:-2.12)
  else if(jetour){obj.position.set(0,d===1?.91:.514,d===1?2.217:-2.312);if(d===1)obj.rotation.x=-.096}
  else if(haval)obj.position.set(0,d===1?.788:.539,d===1?2.31:-2.396)
  else obj.position.set(0,uni?(d===1?.504:.465):ev?(d===1?.516:.491):(d===1?.739:.485),d*(uni?(d===1?2.467:2.291):ev?(d===1?2.478:2.518):(d===1?2.266:2.354)))
  obj.rotation.y=d<0?Math.PI:0;car.add(obj)
 }
 addShadow(car,modelId||(jetour?'jetour':haval?'haval':ev?'su7':uni?'univ':'g20'))
 return {car,ghost,paint,live,
  openDoor:ev||haval?side=>{
   const door=doors[side<0?0:1]
   return {show(value){door.rotation.y=side*1.19*value},dispose(){door.rotation.y=0}}
  }:null,
  dent(side,force,hit){
   for(const [attr,rest,origin] of panels)crease(attr,rest,side,force,hit,origin)
  },
  lod(view,low){
   glass.visible=view===0;cabin.visible=view===2||(!low&&view===0)
   if(steering)steering.visible=cabin.visible
  },
  update(v,steer,brake,dt,lift,spin=0,lock=0,reverse=false){
   if(steering)steering.quaternion.setFromAxisAngle(column,-steer*1.31)
   tails(brake,reverse)
   wheels.forEach(({hub,front,base},i)=>{
    hub.position.y=base+(lift?.[i]||0)
    hub.rotation.order='YXZ';hub.rotation.y=front?-steer*.33:0;hub.rotation.x-=(v+(!front?18*spin:0))*(front?1:1-lock)*dt/base
   })
  }}
}
