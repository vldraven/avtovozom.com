import * as T from 'three'
import {mergeGeometries} from './lib/utils/BufferGeometryUtils.js'
import {rearView} from './rear-view.mjs?v=30'
import {at,L,clamp} from './drive.mjs?v=30'

// The SU7 export batches the rim and its hub together with the front seats.
// Select the rotating assembly in the steering column's own coordinate frame.
export function rigWheel(cabin,steering){
 const seat=cabin.children.find(o=>o.name==='cabin seat')
 const geo=seat.geometry,idx=geo.index.array,pos=geo.attributes.position
 const fixed=[],pivot=steering.position
 const rotating=new Uint8Array(pos.count)
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i)-pivot.x,y=pos.getY(i)-pivot.y,z=pos.getZ(i)-pivot.z
  const depth=.34*y+.94*z,vertical=.94*y-.34*z
  rotating[i]=x*x+vertical*vertical<.203**2&&depth>-.055&&depth<.046
 }
 // Remove whole connected pieces, including the back of the spokes.
 // Clipping single triangles here leaves spikes when the rim is turned.
 let repeat=true
 while(repeat){
  repeat=false
  for(let t=0;t<idx.length;t+=3){
   const a=idx[t],b=idx[t+1],c=idx[t+2]
   const n=rotating[a]+rotating[b]+rotating[c]
   if(n>0&&n<3){rotating[a]=rotating[b]=rotating[c]=1;repeat=true}
  }
 }
 for(let t=0;t<idx.length;t+=3)if(!rotating[idx[t]])fixed.push(idx[t],idx[t+1],idx[t+2])
 geo.setIndex(fixed)
 wheelTrim(steering)
}

// Model the driver-facing parts in column coordinates, including a D-cut rim,
// inset controls and a leather seam. Merge each finish into one draw call.
function wheelTrim(steering){
 const root=new T.Group()
 root.rotation.x=-Math.atan2(.34,.94);steering.add(root)
 const bins=new Map()
 function add(mat,geo,x=0,y=0,z=0){
  if(!bins.has(mat))bins.set(mat,[])
  bins.get(mat).push((geo.index?geo.toNonIndexed():geo).translate(x,y,z))
 }
 const hide=new T.MeshStandardMaterial({color:0x242830,roughness:.63})
 const gloss=new T.MeshStandardMaterial({color:0x0c1018,roughness:.29,metalness:.25})
 const alloy=new T.MeshStandardMaterial({color:0xb8c8d6,roughness:.29,metalness:.76})
 const seam=new T.MeshStandardMaterial({color:0x7b7772,roughness:.88})
 add(hide,new T.CylinderGeometry(.059,.066,.101,40).rotateX(Math.PI/2),0,-.012,-.076)
 const tau=Math.PI*2
 function ring(t){
  const x=.175*Math.cos(t),s=Math.sin(t)
  return new T.Vector3(x,.167*s-.007+.019*Math.max(0,(-s-.78)/.22)**1.6,.001-.005*s)
 }
 const path=new T.CatmullRomCurve3(Array.from({length:96},(_,i)=>ring(i*tau/96)),true)
 add(hide,new T.TubeGeometry(path,160,.0198,24,true))
 for(let i=0;i<156;i++){
  const t=tau*(i+.5)/156,p=ring(t)
  add(seam,new T.BoxGeometry(.0037,.00116,.0009).rotateZ(t+1.13),p.x*.947,p.y*.947,p.z+.01795)
 }
 function trim(mat,pts,depth,z,bevel){
  const s=new T.Shape(pts.map(([x,y])=>new T.Vector2(x,y)))
  const geo=new T.ExtrudeGeometry(s,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:4})
  add(mat,geo,0,0,z)
 }
 for(const side of [-1,1]){
  const shape=[[.035,.032],[.153,.013],[.177,.002],[.17,-.028],[.061,-.035]]
  const pts=shape.map(([x,y])=>[x*side,y])
  trim(hide,pts,.03,-.023,.007)
  trim(alloy,pts.map(([x,y])=>[x*.93,y*.85]),.004,.009,.002)
  trim(gloss,pts.map(([x,y])=>[x*.907,y*.78]),.004,.0135,.002)
  // satin thumb rollers, detents and two illuminated function keys
  const roller=new T.CylinderGeometry(.008,.008,.021,24).rotateZ(Math.PI/2)
  add(alloy,roller,.113*side,-.005,.019)
  for(let i=-4;i<=4;i++)add(gloss,new T.TorusGeometry(.008,.00038,4,16).rotateY(Math.PI/2),.113*side+i*.0021,-.005,.019)
  for(const y of [-.016,.006]){
   const x=.084*side
   add(hide,new T.CylinderGeometry(.009,.009,.003,24).rotateX(Math.PI/2),x,y,.02)
   add(alloy,new T.BoxGeometry(.008,.0015,.001),x,y,.022)
   if(y>0)add(alloy,new T.BoxGeometry(.0015,.008,.001),x,y,.022)
  }
 }
 const fork=[[-.042,-.034],[.042,-.034],[.023,-.15],[-.023,-.15]]
 trim(hide,fork,.02,-.015,.005)
 trim(alloy,fork.map(([x,y])=>[x*.88,y*.957]),.004,.009,.002)
 trim(gloss,fork.map(([x,y])=>[x*.63,y*.878]),.002,.014,.001)
 for(const [mat,r,z,d] of [[gloss,.076,-.014,.049],[alloy,.073,.009,.005],[hide,.0715,.017,.018]]){
  add(mat,new T.CylinderGeometry(r,r,d,80).rotateX(Math.PI/2),0,-.016,z)
 }
 add(hide,new T.SphereGeometry(1,72,24).scale(.0715,.0715,.011),0,-.016,.024)
 const stamp=display(512,512),c=stamp.c
 c.fillStyle='#1c2024';c.fillRect(0,0,512,512)
 const ink=c.createLinearGradient(0,212,0,280)
 ink.addColorStop(0,'#f8fcff');ink.addColorStop(.6,'#e0edf5');ink.addColorStop(1,'#8897a7')
 stamp.label('xiaomi',256,272,86,ink,'center',800)
 stamp.label('A I R B A G',256,414,18,'#80858c','center')
 const emblem=new T.Mesh(new T.CircleGeometry(.059,64),new T.MeshBasicMaterial({map:stamp.texture,toneMapped:false}))
 emblem.position.set(0,-.016,.0355);root.add(emblem)
 for(const [mat,list] of bins)root.add(new T.Mesh(mergeGeometries(list),mat))
}

function panel(parent,map,x,y,z,w,h,dx,dy,r=.01,mirror=false){
 const shape=new T.Shape()
 shape.moveTo(r,0)
 shape.lineTo(w-r,0);shape.quadraticCurveTo(w,0,w,r)
 shape.lineTo(w,h-r);shape.quadraticCurveTo(w,h,w-r,h)
 shape.lineTo(r,h);shape.quadraticCurveTo(0,h,0,h-r)
 shape.lineTo(0,r);shape.quadraticCurveTo(0,0,r,0)
 const geo=new T.ShapeGeometry(shape,5)
 const {position:p,uv}=geo.attributes
 for(let i=0;i<p.count;i++){
  const u=p.getX(i)/w,v=p.getY(i)/h,px=p.getX(i)-w/2,py=p.getY(i)-h/2
  p.setXYZ(i,px,py,dx*px+dy*py)
  uv.setXY(i,mirror?.85-.70*u:u,mirror?.19+.60*v:v)
 }
 const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map,toneMapped:mirror,fog:false}))
 mesh.position.set(x,y,z);parent.add(mesh)
 return mesh
}

function display(w,h){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
 const c=canvas.getContext('2d',{alpha:false})
 const texture=new T.CanvasTexture(canvas)
 texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter
 function label(text,x,y,size,color='#f5fdff',align='left',weight=700){
  c.font=weight+' '+size+'px Manrope, sans-serif'
  c.fillStyle=color;c.textAlign=align;c.fillText(text,x,y)
 }
 function box(x,y,bw,bh,r,color){
  c.beginPath();c.roundRect(x,y,bw,bh,r);c.fillStyle=color;c.fill()
 }
 return {c,texture,label,box}
}

function instruments({c,texture,label,box},g){
 const speed=Math.round(3.6*g.v)
 c.fillStyle='#04121c';c.fillRect(0,0,1024,232)
 const power=clamp(g.throttle,0,1)
 box(24,200,976,8,4,'#214352')
 box(24,200,976*power,8,4,'#58dcff')
 label(speed,512,151,160,'#ffffff','center',800)
 label('КМ/Ч',512,190,28,'#99bbd3','center')
 box(259,69,69,78,16,'#104058')
 label(g.reverse?'R':'D',293,127,54,'#88edff','center')
 label('КУЗОВ',712,80,24,'#94b5c6','center')
 label(Math.round(clamp(100-g.damage,0,100))+'%',712,142,49,'#abf7dd','center')
 texture.needsUpdate=true
}

function navigation({c,texture,label,box},g,load){
 const p=at(g.s,g.l),co=Math.cos(p.a),si=Math.sin(p.a)
 function line(points,color,width){
  c.beginPath()
  for(const [x,y] of points)c.lineTo(x,y)
  c.strokeStyle=color;c.lineWidth=width;c.stroke()
 }
 function poly(points,fill){
  c.beginPath()
  for(const [x,y] of points)c.lineTo(x,y)
  c.closePath();c.fillStyle=fill;c.fill()
 }
 const xy=(s,l)=>{
  const q=at(s,l),x=q.x-p.x,z=q.z-p.z
  return [599+1.58*(co*x+si*z),387+1.18*(co*z-si*x)]
 }
 c.fillStyle='#122939';c.fillRect(0,0,1024,640)
 const coast=[],road=[],past=[]
 for(let d=-410;d<=740;d+=10){
  const s=g.s+d,bay=clamp(Math.min((s-858)/88,(1341-s)/93),0,1)
  coast.push(xy(s,-68-14*Math.sin(s*.057)-15*Math.cos(s*.021)+bay*385))
  ;(d>0?road:past).push(xy(s,0))
 }
 poly([[-200,900],...coast,[-200,-700]],'#0a455e')
 line(coast,'#217290',3)
 for(let i=0;i<10;i++)line(coast.map(([x,y],k)=>[x+234+i*52+14*Math.cos(.29*k+i*.3),y]),'#204052',2)
 c.lineCap='round';c.lineJoin='round'
 road.unshift(past[past.length-1])
 line(past.concat(road),'#021521',35)
 line(past,'#4c93ae',17);line(road,'#00afff',22);line(road,'#84f3ff',8)
 poly([[599,331],[641,427],[599,412],[557,427]],'#01213c')
 poly([[599,344],[632,417],[599,404],[566,417]],'#fbffff')
 box(26,25,365,186,28,'#071721ef')
 label(load?'До автовоза':'До финиша',53,82,37,'#a8d2df')
 label(Math.max(0,Math.round(L-g.s)).toLocaleString('ru-RU')+' м',51,167,72)
 box(794,25,202,72,36,'#071721eb');label('SU7',895,77,44,'#8feaff','center',800)
 box(24,510,976,106,30,'#03111bf5')
 label('Путь',126,578,40,'#ebfbff')
 label(Math.round(100*clamp(g.s/L,0,1))+' %',302,578,40)
 label('Тяга',543,576,34,'#aacadd')
 for(let i=0;i<18;i++)box(661+i*16,546,11,32,4,i<18*g.throttle?'#54ebff':'#28465b')
 texture.needsUpdate=true
}

// One rear-facing view, with a different horizontal crop for each mirror.
export function cockpit(car,cabin,doors,mobile){
 const dash=display(1024,232),map=display(1024,640)
 panel(cabin,dash.texture,-.398,.947,-.618,.405,.086,0,-.21,.008)
 panel(cabin,map.texture,-.001,.936,-.531,.373,.232,.064,-.136,.009)
 const view=rearView(car,mobile)
 const center=panel(cabin,view.texture,-.001,1.265,-.333,.266,.057,0,-.053,.023,true)
 const mirrors=doors.map((door,i)=>{
  const m=door.children.find(o=>o.name.endsWith(' chrome'))
  const face=m.geometry.clone(),{position,uv}=face.attributes
  face.computeBoundingBox()
  const {min,max}=face.boundingBox
  for(let k=0;k<position.count;k++){
   const u=(position.getX(k)-min.x)/(max.x-min.x)
   const v=(position.getY(k)-min.y)/(max.y-min.y)
   uv.setXY(k,(i===0?1:.44)-u*.44,.12+.76*v)
  }
  const mirror=new T.Mesh(face,new T.MeshBasicMaterial({map:view.texture,side:T.DoubleSide,fog:false}))
  door.add(mirror);mirror.visible=false
  return {mirror,m}
 })
 let lastMap=-1,lastSpeed=-1,lastDash=-1
 return {
  draw(g,renderer,scene,clock,inside,slow,load){
   for(const {mirror,m} of mirrors){mirror.visible=inside;m.visible=!inside}
   center.visible=inside
   if(!cabin.visible)return
   const speed=Math.round(g.v*3.6)
   if(speed!==lastSpeed||clock-lastDash>.115){
    instruments(dash,g);lastSpeed=speed;lastDash=clock
   }
   if(clock-lastMap>(slow?.19:.10)){navigation(map,g,load);lastMap=clock}
   view.draw(renderer,scene,clock,inside,slow)
  },
  dispose:view.dispose
 }
}
