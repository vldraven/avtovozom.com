import {optics} from './optics.mjs?v=30'
import {crease} from './panels.mjs?v=30'
import * as T from 'three'
import {addShadow} from './contact-shadow.mjs?v=30'

// "tank 300" by MattDoesBlender, CC BY 4.0. See the in-game credits and README.
// Mesh data is baked in metres with separate front doors, cabin and axles.
export async function makeTank(data){
 const n=new DataView(data).getUint32(0,true)
 const records=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,n)))
 let offset=4+n
 const car=new T.Group(),ghost=new T.Group(),panels=[],wheels=[]
 const groups={static:car}
 function group(name,x=0,y=0,z=0){
  const g=groups[name]=new T.Group()
  car.add(g);g.position.set(x,y,z);return g
 }
 const cab=group('inside'),details=group('details')
 const steering=group('steer',-.369,1.167,-.465)
 const tilt=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-.365)
 const untilt=tilt.clone().invert()
 const rotation=new T.Quaternion(),zAxis=new T.Vector3(0,0,1)
 const doors=[group('lf',-.872,0,-.875),group('rf',.872,0,-.875)]
 for(const d of [-1,1])for(const front of [true,false]){
  const hub=group((front?'f':'b')+(d<0?'l':'r'),.791*d,front?.372:.374,front?-1.467:1.28)
  wheels.push({hub,front,base:hub.position.y})
 }
 const material=(color,metalness=.25,roughness=.3,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...extra})
 const lit=(color,k)=>material(color,.19,.26,{emissive:color,emissiveIntensity:k})
 const paint=new T.MeshPhysicalMaterial({color:0xf4f5f6,metalness:.56,roughness:.246,clearcoat:1,clearcoatRoughness:.14,side:T.DoubleSide})
 const glass=material(0x1c3241,.31,.11,{transparent:true,opacity:.60,depthWrite:false,side:T.FrontSide})
 const mat={paint,glass,black:material(0x24272b,.16,.41),gloss:material(0x0c1016,.43,.19),
  chrome:material(0xd4e1eb,.88,.16),silver:material(0xa8b2ba,.82,.24),
  under:material(0x111318,.04,.73),mesh:material(0x21252b,.44,.325),
  cabin:material(0x29292e,.11,.47),seat:material(0x81523b,.065,.47),
  tire:material(0x17181b,.04,.765),rim:material(0x343942,.72,.22),brake:material(0x606265,.48,.41),
  red:lit(0xb0040d,1.26),amber:lit(0xf6b86a,.38),beam:lit(0xe9faff,.74),
  redlens:material(0x8f0017,.36,.17,{transparent:true,opacity:.71,depthWrite:false,side:T.FrontSide}),
  lens:material(0xbbe4ff,.36,.075,{transparent:true,opacity:.21,depthWrite:false,side:T.FrontSide})}
 // Cabin leather grain, with scale defined in metres, never in screen pixels.
 const grain=new Uint8Array(256*256)
 let seed=271717
 for(let j=0;j<grain.length;j++){
  seed=Math.imul(seed,1664525)+1013904223|0
  grain[j]=80+(seed>>>25)
 }
 const hide=new T.DataTexture(grain,256,256,T.RedFormat)
 hide.wrapS=hide.wrapT=T.RepeatWrapping;hide.generateMipmaps=true;hide.magFilter=T.LinearFilter;hide.minFilter=T.LinearMipMapLinearFilter;hide.needsUpdate=true
 for(const m of [mat.seat,mat.cabin]){
  m.vertexColors=true;m.bumpMap=hide;m.bumpScale=.0018;m.color.setScalar(1)
 }
 const cyan=new T.MeshBasicMaterial({color:0x62eaff,transparent:true,opacity:.24,depthWrite:false})
 for(const [key,count,length,size] of records){
  const [part,m]=key.split(' '),source=new Int16Array(data,offset,count*6)
  offset+=count*12
  const index=new (size===2?Uint16Array:Uint32Array)(data,offset,length)
  offset+=length*size;offset=(offset+3)&~3
  const p=new Float32Array(count*3),h=new Int16Array(count*3),parent=groups[part]
  const origin=parent.position.toArray()
  for(let i=0;i<count;i++)for(let k=0;k<3;k++){
   p[i*3+k]=source[i*6+k]/10000-origin[k];h[i*3+k]=source[i*6+k+3]
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(p,3))
  geo.setAttribute('normal',new T.BufferAttribute(h,3,true))
  if(m==='seat'||m==='cabin'){
   const rgb=new Uint8Array(count*3),uv=new Float32Array(count*2),c=new T.Color()
   for(let i=0;i<count;i++){
    const x=rawX(i,0),y=rawX(i,1),z=rawX(i,2),a=Math.abs(x)
    const door=part==='lf'||part==='rf'||a>.69&&z>-.24
    const consoleTrim=a<.145&&y>.88&&y<1.025&&z>-.53&&z<-.09
    const insert=door&&y>.886&&y<1.082||a>.245&&y>1.06&&y<1.146&&z<-.56
    const shade=m==='seat'?a<.18?0x72452e:0xaa6740:part==='steer'?0x181b20:consoleTrim?0x42454c:insert?0x854a2c:y>1.58?0x393a3e:0x1b1c21
    c.setHex(shade).multiplyScalar(.63+.33*Math.min(1,Math.max(0,(y-.58)*2))+.1*h[3*i+1]/32767)
    rgb[i*3]=255*c.r;rgb[i*3+1]=255*c.g;rgb[i*3+2]=255*c.b
    uv[i*2]=(x+.76*z)*3.4;uv[i*2+1]=(y-.52*z)*3.4
   }
   function rawX(i,k){return source[i*6+k]/10000}
   geo.setAttribute('color',new T.BufferAttribute(rgb,3,true))
   geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  }
  geo.setIndex(new T.BufferAttribute(index.slice(),1))
  const mesh=new T.Mesh(geo,mat[m]);mesh.name=key;parent.add(mesh)
  if(parent===car||parent===details)panels.push([geo.attributes.position,p.slice()])
  if(['paint','glass','tire','black'].includes(m)){
   const copy=new T.Mesh(geo,cyan);copy.position.copy(parent.position);ghost.add(copy)
  }
 }
 const face=(x,y,z,w,h,back,draw,parent=car)=>{
  const ctx=document.createElement('canvas').getContext('2d')
  ctx.canvas.width=768;ctx.canvas.height=Math.round(768*h/w)
  const texture=new T.CanvasTexture(ctx.canvas)
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture,toneMapped:false}))
  plane.position.set(x,y,z);if(!back)plane.rotation.y=Math.PI
  parent.add(plane);draw(ctx,768,ctx.canvas.height)
  return {ctx,texture,plane}
 }
 function plate(ctx,w,h){
  ctx.fillStyle='#101720';ctx.fillRect(0,0,w,h)
  ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#f6f9fc'
  ctx.font='800 106px Manrope, sans-serif';ctx.fillText('avtovozom',w/2,h*.485)
 }
 face(0,.63,-2.393,.442,.136,false,plate)
 face(-.48,.575,2.211,.436,.133,true,plate).plane.rotation.y=-.12
 const badge=face(0,.88,-2.263,.123,.146,false,(ctx,w,h)=>{
  ctx.fillStyle='#101418';ctx.fillRect(0,0,w,h)
  const fill=ctx.createLinearGradient(0,0,w,h)
  for(const [q,t] of [[0,'#a7bdce'],[.38,'#fff'],[.58,'#a2b3bd'],[1,'#fff']])fill.addColorStop(q,t)
  ctx.fillStyle=fill
  ctx.fillRect(59,68,650,102);ctx.fillRect(328,68,112,749)
  ctx.fillRect(64,226,101,584);ctx.fillRect(603,226,101,584)
 })
 badge.plane.rotation.order='YXZ';badge.plane.rotation.x=-.10
 face(.043,1.085,2.388,.454,.103,true,(ctx,w,h)=>{
  ctx.fillStyle='#15191e';ctx.fillRect(0,0,w,h)
  ctx.fillStyle='#d5e1ea';ctx.font='800 119px Manrope,sans-serif'
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('T A N K',w/2,h/2)
 })
 // The authored diffuser follows the grille. A second ring floats at oblique angles.
 const tails=optics(mat.red,'tank');mat.redlens.opacity=.28
 // Real circular dash vents, rotary adjusters and silver perimeter rings.
 const smoked=material(0x0a1015,.21,.48),satin=material(0xd3d5d9,.74,.22)
 const detail=new T.Group();cab.add(detail)
 function fit(g,m,x,y,z,parent=detail){
  const item=new T.Mesh(g,m);item.position.set(x,y,z);parent.add(item);return item
 }
 for(const x of [-.658,-.115,0,.115,.658]){
  const outer=Math.abs(x)>.5,y=outer?1.214:1.106,z=outer?-.573:-.542,r=outer?.049:.047
  fit(new T.CircleGeometry(r,32),smoked,x,y,z)
  fit(new T.TorusGeometry(r,.0047,7,32),satin,x,y,z+.001)
  fit(new T.TorusGeometry(r*.86,.0015,6,32),mat.silver,x,y,z+.002)
  for(let j=0;j<9;j++){
   const angle=Math.PI*2*j/9
   fit(new T.BoxGeometry(.004,.029,.007),mat.rim,x+.024*Math.sin(angle),y+.024*Math.cos(angle),z+.003).rotation.z=-angle+.33
  }
  fit(new T.CircleGeometry(.012,24),satin,x,y,z+.005)
  fit(new T.CircleGeometry(.009,24),smoked,x,y,z+.006)
 }
 const bar=new T.BoxGeometry(.462,.005,.008)
 fit(bar,satin,.434,1.146,-.569)
 fit(new T.BoxGeometry(.46,.003,.006),lit(0xffad70,.7),.434,1.138,-.568)
 for(const sign of [-1,1]){
  const row=face(.094*sign,.001,.039,.052,.047,true,(ctx,w,h)=>{
   ctx.fillStyle='#0d1117';ctx.fillRect(0,0,w,h)
   ctx.fillStyle='#ddd';ctx.font='600 178px Manrope,sans-serif';ctx.textAlign='center'
   ctx.fillText(sign<0?'−   +':'‹   ›',w/2,h*.38)
   ctx.fillText(sign<0?'SET':'OK',w/2,h*.83)
  },steering)
  row.plane.rotation.y=sign*.18
 }
 const cluster=face(-.158,1.229,-.558,.623,.124,true,()=>{},cab)
 let last=''
 function dials(g){
  const kph=Math.round(g.v*3.6),tag=kph+'-'+Math.floor(g.s/20)+'-'+g.gravel
  if(tag===last||!cab.visible)return
  last=tag
  const {ctx,texture}=cluster,w=768,h=ctx.canvas.height
  ctx.fillStyle='#090e13';ctx.fillRect(0,0,w,h)
  for(let i=0;i<=36;i++){
   const ang=Math.PI*(.78+i/36*1.41),x=Math.cos(ang),y=Math.sin(ang)
   ctx.strokeStyle=i<30?'#97bbcc':'#ea752d';ctx.lineWidth=i%6?1:3
   ctx.beginPath();ctx.moveTo(154+58*x,h*.52+58*y);ctx.lineTo(154+52*x,h*.52+52*y);ctx.stroke()
  }
  ctx.font='600 14px Manrope,sans-serif';ctx.fillStyle='#90d8ff';ctx.fillText('D',242,32)
  ctx.fillStyle='#273642';ctx.fillRect(302,8,2,h-16)
  ctx.strokeStyle='#3b5760';ctx.lineWidth=3
  for(let i=0;i<6;i++){ctx.beginPath();ctx.moveTo(625,11+i*26);ctx.lineTo(763,66+i*26);ctx.stroke()}
  ctx.beginPath();ctx.moveTo(678,123);ctx.bezierCurveTo(735,96,634,47,719,26);ctx.strokeStyle='#7de6ff';ctx.lineWidth=5;ctx.stroke()
  ctx.textBaseline='middle';ctx.textAlign='center'
  ctx.beginPath();ctx.arc(154,h*.52,65,Math.PI*.78,Math.PI*(.78+1.41*Math.min(1,kph/180)))
  ctx.strokeStyle='#59dbff';ctx.lineWidth=7;ctx.stroke()
  ctx.fillStyle='#fff';ctx.font='800 54px Manrope,sans-serif';ctx.fillText(kph,154,h*.46)
  ctx.font='600 19px Manrope,sans-serif';ctx.fillText('КМ/Ч',154,h*.72)
  ctx.fillStyle='#85efff';ctx.font='700 23px Manrope,sans-serif';ctx.fillText(g.gravel?'ГРАВИЙ':'АСФАЛЬТ',524,40)
  ctx.fillStyle='#fff';ctx.font='800 42px Manrope,sans-serif';ctx.fillText(Math.max(0,Math.ceil(3600-g.s))+' М',524,86)
  ctx.fillStyle='#26687e';ctx.fillRect(324,122,401,6);ctx.fillStyle='#50d8ff';ctx.fillRect(324,122,401*Math.min(1,g.s/3600),6)
  texture.needsUpdate=true
 }
 addShadow(car,'tank')
 return {car,ghost,paint,dials,openDoor(side){
  const leaf=doors[side<0?0:1]
  return {show(value){leaf.rotation.y=side*value*(side<0?1.208:1.113)},dispose(){leaf.rotation.y=0}}
 },dent(side,force,hit){
  for(const [attr,rest] of panels)crease(attr,rest,side,force,hit)
 },lod(view,low){
  glass.visible=view===0;steering.visible=cab.visible=view===2||(!low&&view===0);details.visible=view===0&&!low
 },update(v,steer,brake,dt,lift,spin=0,lock=0,reverse=false){
  detail.visible=cab.visible
  tails(brake,reverse)
  steering.quaternion.copy(tilt).multiply(rotation.setFromAxisAngle(zAxis,-steer*1.31)).multiply(untilt)
  wheels.forEach(({hub,front,base},i)=>{
   hub.position.y=base+(lift?.[i]||0)
   hub.rotation.order='YXZ';hub.rotation.y=front?-steer*.33:0;hub.rotation.x-=v*(front?1:1-lock)*dt/.373
  })
 }}
}
