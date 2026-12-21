import {landmarks} from './landmarks.mjs?v=31'
import {optics,utilityLights} from './optics.mjs?v=30'
import {streetKit} from './street.mjs?v=37'
import {streets,urbanAt} from './verge.mjs?v=30'
import {paints} from './paints.mjs?v=30'
import * as T from 'three'
import {currentRoad,selectRoad,at,clamp,L} from './drive.mjs?v=30'
import {dimensions,roadFrame,bodies,sockets,mountedPoint} from './traffic.mjs?v=30'

function bitmap(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h
 paint(c.getContext('2d'))
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
 return t
}
function facade(){
 const rooms=bitmap(512,1024,()=>{})
 const lights=rooms.image.getContext('2d')
 const map=bitmap(512,1024,c=>{
  let seed=123
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
  const sky=c.createLinearGradient(0,0,0,1024)
  sky.addColorStop(0,'#bad3df');sky.addColorStop(.46,'#668a9e');sky.addColorStop(1,'#273849')
  c.fillStyle=sky;c.fillRect(0,0,512,1024)
  for(let y=0;y<1024;y+=64)for(let x=0;x<512;x+=32){
   c.fillStyle='rgba(4,22,40,'+rnd()*.32+')';c.fillRect(x,y,32,64)
   if(rnd()<.18){c.fillStyle='rgba(242,230,207,.37)';c.fillRect(x,y,32,8+rnd()*32)}
   const lit=rnd()<.12
   if(lit){
    const bounce=lights.createLinearGradient(x,y,x,y+46)
    bounce.addColorStop(0,'#d7d9dc');bounce.addColorStop(.41,'#8a8081');bounce.addColorStop(1,'#41332c')
    lights.fillStyle=bounce;lights.fillRect(x+3,y+4,29,43)
    lights.fillStyle='#fdf5e2';lights.fillRect(x+6,y+9,21,2)
    lights.fillStyle='#211d1b';lights.fillRect(x+5,y+33,25,14);lights.fillRect(x+9,y+23,8,10)
    c.fillStyle='#ecd9b141';c.fillRect(x+3,y+4,29,43)
   }
   c.fillStyle='#172a4252';c.fillRect(x+3,y,29,7)
   c.fillStyle='#cee5f871';c.fillRect(x+3,y+46,29,1)
   c.fillStyle='#142a39';c.fillRect(x,y,2,64);c.fillRect(x,y+49,32,15)
   c.fillStyle='#c4d4d4';c.fillRect(x+2,y,1,64);c.fillRect(x,y+47,32,2)
   if(y%256===0){c.fillStyle='#566679';c.fillRect(x,y,32,5)}
  }
 })
 for(const tex of [map,rooms])tex.wrapS=tex.wrapT=T.RepeatWrapping
 const mat=new T.MeshStandardMaterial({map,emissiveMap:rooms,emissive:0xffdfb3,roughness:.29,metalness:.43,envMapIntensity:.81})
 mat.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`
   #include <uv_vertex>
   float sx=length(instanceMatrix[0].xyz),sy=length(instanceMatrix[1].xyz),sz=length(instanceMatrix[2].xyz);
   float paneColumns=max(1.,round((abs(normal.x)>.5?sz:sx)/1.63));
   float buildingIndex=floor(instanceMatrix[3].z*.13+instanceMatrix[3].x);
   vMapUv=(vec2(uv.x,uv.y-1.)*vec2(paneColumns,max(1.,round(sy/3.46)))+
     mod(vec2(buildingIndex,buildingIndex*7.),16.))/16.;
   vEmissiveMapUv=vMapUv;
  `)
 }
 return mat
}
// Exterior meshes are reduced from the vehicles in the garage. All trim,
// glass, lights and spinning wheels share a single draw per car.
const night={value:0}
function finish(colour,axle,id){
 const m=new T.MeshStandardMaterial({vertexColors:true,metalness:.36,roughness:.31,side:T.DoubleSide})
 const state=m.uniformsRef={paint:{value:new T.Color(colour)},ticks:{value:0},dent:{value:new T.Vector4()},damage:{value:0}}
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,state)
  s.uniforms.dusk=night
  s.uniforms.axle={value:new T.Vector3(...axle)}
  s.vertexShader='attribute float part;varying float trim;varying float scar;uniform vec4 dent;uniform float damage;uniform vec3 axle;uniform float ticks;\n'+s.vertexShader.replace('#include <beginnormal_vertex>',`
   #include <beginnormal_vertex>
   vec2 hub=vec2(axle.z,part<16.?axle.x:axle.y);
   float a=part>=8.?-ticks/axle.z:0.;
   mat2 roll=mat2(cos(a),sin(a),-sin(a),cos(a));
   objectNormal.yz=roll*objectNormal.yz;
  `).replace('#include <begin_vertex>',`
   #include <begin_vertex>
   transformed.yz=hub+roll*(position.yz-hub);
   trim=mod(part,8.);
   vec2 delta=position.xz-dent.xy;
   float pressure=1.-smoothstep(.08,1.48,length(delta));
   scar=pressure*damage*(part<8.?1.:.14);
   if(scar>.001){
    float fold=sin(31.*position.y+13.*position.x+7.*position.z);
    transformed.xz+=dent.zw*pressure*(.38+.055*fold)*smoothstep(.09,.3,position.y);
    transformed.y+=scar*(.072+.041*fold)*smoothstep(.16,.5,position.y);
   }
  `)
  s.fragmentShader='varying float trim;varying float scar;uniform vec3 paint;uniform float dusk;\n'+s.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   if(trim<.5)diffuseColor.rgb=paint;
   diffuseColor.rgb*=1.-scar*.83;
   if(trim>4.5&&trim<6.5)totalEmissiveRadiance=diffuseColor.rgb*(.35+1.5*dusk);
  `).replace('#include <roughnessmap_fragment>',`
   #include <roughnessmap_fragment>
   if(trim>1.5&&trim<2.5)roughnessFactor=.87;
   if(trim>6.5||trim<.5)roughnessFactor=.214;
  `)
 }
 m.tailSignal=optics(m,id,true)
 return m
}
const pools={start:['boulevard-start.bin?v=1',600027],mobile:['boulevard-mobile.bin?v=1',3937366],full:['boulevard.bin?v=5',12662905]}
async function downloadPool(tier,progress){
 const [name,estimate]=pools[tier],controller=new AbortController()
 let timer,loaded=0
 // A stalled response must not leave Start disabled. A slow connection
 // which is still delivering bytes can take longer than this.
 function watch(){
  clearTimeout(timer)
  timer=setTimeout(()=>controller.abort(),12000)
 }
 watch()
 try{
  const r=await fetch('./assets/'+name,{cache:'force-cache',signal:controller.signal,priority:tier==='start'?'high':'low'})
  if(!r.ok)throw Error('traffic '+r.status)
  const total=Number(r.headers.get('content-length'))||estimate
  const meter=new TransformStream({transform(chunk,writer){
   watch();loaded+=chunk.byteLength
   progress(Math.min(95,Math.floor(95*loaded/total)))
   writer.enqueue(chunk)
  }})
  return await new Response(r.body.pipeThrough(meter).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 }finally{clearTimeout(timer)}
}
async function readPool(tier,progress=()=>{}){
 const b=await downloadPool(tier,progress),v=new DataView(b)
 progress(96)
 const palette=[0xffffff,0x151a20,0x191b20,0x59616c,0xbfc7cc,0xde241c,0xd4f2ff,0x122134].map(value=>new T.Color(value).toArray().map(channel=>Math.round(channel*255)))
 let j=0
 const rows=[]
 for(const [id,front,rear,radius] of [[0,-1.552,1.264,.328],[6,-1.36,1.388,.357],[1,-1.452,1.337,.371],[4,-1.36,1.37,.34],[5,-1.49,1.418,.367],[7,-1.466,1.28,.371]]){
  if(j&&tier!=='start')await new Promise(resolve=>setTimeout(resolve,0))
  const n=v.getUint32(j,true),nidx=v.getUint32(j+4,true)*3,nfar=v.getUint32(j+8,true)*3;j+=12
  const geometry=new T.BufferGeometry(),pos=new Float32Array(n*3),norm=new Int8Array(n*3),col=new Uint8Array(n*3),tags=new Uint8Array(n)
  for(let i=0;i<n;i++,j+=10){
   tags[i]=v.getUint8(j+9)
   const rgb=palette[tags[i]%8]
   col[3*i]=rgb[0];col[3*i+1]=rgb[1];col[3*i+2]=rgb[2]
   for(let k=0;k<3;k++){pos[i*3+k]=v.getInt16(j+2*k,true)*.0001;norm[i*3+k]=v.getInt8(j+6+k)}
  }
  geometry.setAttribute('position',new T.BufferAttribute(pos,3))
  geometry.setAttribute('normal',new T.BufferAttribute(norm,3,true))
  geometry.setAttribute('color',new T.BufferAttribute(col,3,true))
  geometry.setAttribute('part',new T.BufferAttribute(tags,1))
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(b.slice(j,j+nidx*4)),1));j+=nidx*4
  geometry.computeBoundingSphere()
  if(nfar){
   const far=new T.BufferGeometry()
   for(const [attr,buffer] of Object.entries(geometry.attributes))far.setAttribute(attr,buffer)
   far.setIndex(new T.BufferAttribute(new Uint32Array(b.slice(j,j+nfar*4)),1));j+=nfar*4
   far.boundingSphere=geometry.boundingSphere
   geometry.far=far
  }
  const body=new T.Mesh(geometry)
  body.userData.axle=[front,rear,radius];body.castShadow=body.receiveShadow=true;rows[id]=body
 }
 await Promise.all([2,3].map(async id=>{
  const [w,h,d]=dimensions[id],start=j
  const count=v.getUint32(j,true),num=v.getUint32(j+4,true),len=v.getUint32(j+8,true);j+=12
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(new Int16Array(b.slice(j,j+count*6)),3,true));j+=count*6
  geo.setAttribute('uv',new T.BufferAttribute(new Uint16Array(b.slice(j,j+count*4)),2,true));j+=count*4
  geo.setIndex(new T.BufferAttribute(new Uint16Array(b.slice(j,j+num*2)),1));j+=num*2
  geo.setAttribute('normal',new T.BufferAttribute(new Int8Array(b.slice(j,j+count*3)),3,true));j+=count*3
  const url=URL.createObjectURL(new Blob([b.slice(j,j+len)],{type:'image/jpeg'}));j=start+((j-start+len+3)&~3)
  let map
  try{map=await new T.TextureLoader().loadAsync(url)}finally{URL.revokeObjectURL(url)}
  map.flipY=false;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const body=new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.43,metalness:.23,envMapIntensity:.69}))
  body.scale.set(w/2,h/2,d/2);body.position.y=h/2;body.castShadow=body.receiveShadow=true
  rows[id]=body
 }))
 return rows
}

// Street-level signs and windows are painted once per shop type. Keep
// lighting in a separate map, so the masonry stays dark after sunset.
function avenueFacade(i,redraw){
 const tex=bitmap(1024,1024,()=>{})
 const glow=bitmap(1024,1024,()=>{})
 const mat=new T.MeshLambertMaterial({map:tex,emissive:0xffd19d,emissiveMap:glow,emissiveIntensity:.25})
 for(const map of [tex,glow])map.wrapS=map.wrapT=T.RepeatWrapping
 mat.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`
   #include <uv_vertex>
   float span=abs(normal.x)>.5?length(instanceMatrix[2].xyz):length(instanceMatrix[0].xyz);
   float shift=mod(floor(instanceMatrix[3].z*.17+instanceMatrix[3].x),8.);
   vMapUv=vec2(uv.x*max(1.,round(span/19.))+shift*.125,(uv.y-1.)*length(instanceMatrix[1].xyz)/24.);
   vEmissiveMapUv=vMapUv;
  `)
 }
 function paint(photo){
  let seed=8243+i
  const r=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)
  const c=tex.image.getContext('2d'),e=glow.image.getContext('2d')
  e.clearRect(0,0,1024,1024)
  c.fillStyle=i?'#a59989':'#956c50';c.fillRect(0,0,1024,1024)
  if(photo)for(let x=0;x<1024;x+=256)for(let y=0;y<1024;y+=256)c.drawImage(photo,x,y,256,256)
  for(let y=0;y<1024;y+=128){
   c.fillStyle='#09060640';c.fillRect(0,y,1024,10)
   c.fillStyle='#d2cdc5';c.fillRect(0,y,1024,3)
   for(let x=0;x<1024;x+=128){
    const w=i?88:78,X=x+(128-w)*.5,Y=y+15
    c.fillStyle='#2d2827';c.fillRect(X-4,Y-3,w+8,97)
    c.fillStyle='#0d0e128c';c.fillRect(X-6,Y-4,w+12,12)
    const g=c.createLinearGradient(0,Y,0,Y+91)
    g.addColorStop(0,r()<.25?'#486277':'#96a9ab');g.addColorStop(.58,r()<.5?'#3d515f':'#2b3d4b');g.addColorStop(1,'#162430')
    c.fillStyle=g;c.fillRect(X,Y,w,91)
    if(r()<.46){
     c.fillStyle='#ddcfba6e';const h=r()*58
     c.fillRect(X,Y,w,h)
     for(let a=0;a<h;a+=4)c.fillRect(X,Y+a,w,1)
    }
    if(r()<.39){
     const room=e.createLinearGradient(X,Y,X,Y+89)
     room.addColorStop(0,'#605045')
     room.addColorStop(.26,r()<.68?'#fff4da':'#b7d7ff')
     room.addColorStop(1,'#886f60')
     e.fillStyle=room;e.fillRect(X,Y,w,90)
     e.fillStyle='#473937';e.fillRect(X,Y+65,w,25)
     e.fillStyle='#211e1e';e.fillRect(X+r()*w*.58,Y+42,12+r()*20,48)
     e.fillStyle='#fffae1';e.fillRect(X+11,Y+17,w-22,2)
    }
    for(const ctx of [c,e]){
     ctx.fillStyle='#0c142569';ctx.fillRect(X,Y,w,9);ctx.fillRect(X,Y,6,90)
     if(i){
      ctx.fillStyle='#dcd1b851';ctx.fillRect(X+6,Y+9,11,78);ctx.fillRect(X+w-14,Y+9,10,78)
      ctx.fillStyle='#63595347';ctx.fillRect(X+10,Y+9,2,78);ctx.fillRect(X+w-9,Y+9,2,78)
     }
     ctx.fillStyle='#17212b';ctx.fillRect(X+w/2-2,Y,4,91);ctx.fillRect(X,Y+23,w,3)
    }
    c.fillStyle='#fffcdd9f';c.fillRect(X,Y,2,89)
    c.fillStyle='#312722a9';c.fillRect(X-10,Y+95,w+20,7)
    c.fillStyle='#bbb5aa';c.fillRect(X-9,Y+93,w+18,4)
   }
  }
  tex.needsUpdate=glow.needsUpdate=true
 }
 paint()
 mat.refine=()=>new T.ImageLoader().load('./assets/'+(i?'brick_wall_09':'red_bricks_02')+'.jpg',photo=>{paint(photo);redraw()})
 return mat
}
export function district(scene,redraw,asphalt,compact=()=>false){
 const city=new T.Group();scene.add(city);city.visible=false
 const box=new T.BoxGeometry(),plane=new T.PlaneGeometry(),glass=facade()
 const steel=new T.MeshStandardMaterial({color:0x536171,metalness:.51,roughness:.54})
 const stone=new T.MeshLambertMaterial({color:0xffffff})
 const lit=new T.MeshBasicMaterial({color:0xfff1d5})
 const white=new T.MeshLambertMaterial({color:0xe0dfd2})
 const tiles=new T.MeshLambertMaterial({color:0x90949a,side:T.DoubleSide,vertexColors:true})
 const sections=new Map(),tmp=new T.Object3D()
 const palettes=[0xb6d3e6,0xc2cdd1,0x8699ae,0xa8acb2,0xd0cec0,0x99b4b9]
 const frames=[0xe5e3db,0x626972,0x8799a3,0xbda584,0x54636b]
 const street=streetKit(bitmap,box,stone,steel,lit)
 const branch=new T.CylinderGeometry(.54,1,1,4,1,true),twig=new T.PlaneGeometry(1,1)
 const leftWhite=white.clone()
 const bricks=[],dividers=new T.MeshBasicMaterial({color:0xffce70})
 const poolLight=new T.MeshBasicMaterial({map:bitmap(128,128,c=>{
  const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#ffda99ab');g.addColorStop(.45,'#ffb64e47');g.addColorStop(1,'#ffb64e00')
  c.fillStyle=g;c.fillRect(0,0,128,128)
 }),blending:T.AdditiveBlending,transparent:true,depthWrite:false})
 const sign=new T.MeshBasicMaterial({map:bitmap(256,256,c=>{
  for(const [r,col] of [[126,'#faede1'],[122,'#db301d'],[101,'#fffdf7']]){
   c.beginPath();c.arc(128,128,r,0,2*Math.PI);c.fillStyle=col;c.fill()
  }
  c.fillStyle='#14212b';c.font='bold 125px sans-serif';c.textAlign='center';c.fillText('60',128,171)
 }),alphaTest:.65,side:T.DoubleSide})
 let refined=false
 function cladding(){
  if(bricks.length)return
  bricks.push(avenueFacade(0,redraw),avenueFacade(1,redraw))
 }
 function refine(){
  if(refined)return
  refined=true
  cladding()
  for(const mat of bricks)mat.refine()
  const paving=new T.TextureLoader().load('./assets/concrete_pavement.jpg',()=>redraw())
  paving.wrapS=paving.wrapT=T.RepeatWrapping;paving.anisotropy=4;paving.colorSpace=T.SRGBColorSpace
  tiles.map=paving;tiles.color.setHex(0xafb8bd);tiles.needsUpdate=true
 }
 const tarmac=new T.MeshLambertMaterial({map:asphalt,color:0x989ca5,vertexColors:true,side:T.DoubleSide})
 const cityKit=landmarks(bitmap,box,plane,steel,stone,lit,glass,redraw)
 const {panels}=cityKit
 function build(start){
  cladding()
  let seed=start+1181
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
  const group=new T.Group(),parts=new Map()
  const paved=start>=3200||currentRoad==='town'&&streets(start)
  city.add(group);sections.set(start,group)
  let building=null
  function piece(mat,s,l,y,w,h,d,tint=0xffffff,road=false,geom=box,yaw=0,pitch=0,roll=0){
   const p=building?{...building.p}:at(s,l,y)
   if(building){
    // Align balconies, window bays and railings with the vertical wall.
    const u=l-building.l,v=s-building.s
    p.x+=u*Math.cos(p.a)+v*Math.sin(p.a);p.y+=y
    p.z+=u*Math.sin(p.a)-v*Math.cos(p.a)
   }
   tmp.position.copy(p);tmp.rotation.set((road?Math.atan(p.grade):0)+pitch,-p.a+yaw,(road?p.bank:0)+roll,'YXZ')
   tmp.scale.set(w,h,d);tmp.updateMatrix()
   if(!parts.has(mat))parts.set(mat,{geom,items:[]})
   parts.get(mat).items.push([tmp.matrix.clone(),new T.Color(tint),s])
  }
  for(const side of [-1,1]){
   const pos=[],faces=[],uv=[],paverTone=[]
   for(let i=0;i<=100;i++){
    const s=start+2*i
    const y=s>898&&s<1302?-.1:side>0&&s>=3358&&s<=3510?0:.119
    const reach=s>898&&s<1302?9.28:38
    // Ground the arcade in a soft shadow. The curb and the two walking
    // paths keep the same profile and surface heights as the contact solver.
    const border=Math.min(reach-.2,8.4)
    for(const [l,h,tone] of [[6.26,-.013,.46],[6.31,y,.92],[border,y,1],[Math.min(reach-.1,11.9),y,.56],[reach,y,.35]]){
     const p=at(s,l*side,h);pos.push(p.x,p.y,p.z);uv.push(l/4,s/4)
     const shade=tone*(.94+.06*Math.sin(s*.78+side))
     paverTone.push(shade*.98,shade,shade*1.025)
    }
    if(i)for(let k=i*5;k<i*5+4;k++)faces.push(k-5,k-4,k,k-4,k+1,k)
    if(i===100)continue
    const bridge=s>892&&s<1306,turnoff=side>0&&s>=3358&&s<=3510
    if(i%5===0)piece(side<0?leftWhite:white,s,side*1.81,.018,.13,.01,4,0xffffff,true)
    piece(white,s,side*5.57,.018,.137,.01,2.03,0xffffff,true)
    if(side<0)for(const dx of [-.11,.11])piece(dividers,s,-1.81+dx,.022,.097,.011,2.04,0xffffff,true)
    if(bridge||!paved)continue
    if(turnoff){
     // The diversion has three lanes. Leave a short taper before the
     // terminal and carry the traffic under cover before recycling it.
     const u=clamp((s-3360)/124,0,1)
     const x=20*u*u,yaw=u<1?-Math.atan(40*u/124):0
     if(s>=3400)for(const lane of [-5.44,-1.81,1.81,5.44]){
      if(x+lane<6.49||Math.abs(lane)<5&&i%5>=2)continue
      piece(white,s,x+lane,.052,.14,.012,2.12,0xf0f2ee,true,box,yaw)
     }
     if(s>=3434&&s<3484&&i%3===0){
      const verge=x+5.99
      piece(stone,s,verge,.38,.49,.71,6.32,0x888f96,true,box,yaw)
      piece(lit,s-.16,verge-.26,.61,.08,.093,.4,0xffad48,true,box,yaw)
     }
     if(s>=3460&&s<=3480){
      const end=x-5.69
      if(end>6.8)piece(white,s,(6.52+end)/2,.056,end-6.52,.011,.23,0xd5d6cb,true,box,-.23)
     }
     if(s%24===0){
      piece(steel,s,29,4.7,.18,9.4,.18)
      piece(steel,s,27.5,9.38,3.14,.12,.18)
      piece(lit,s,26.2,9.28,1.05,.14,.46)
      piece(poolLight,s,25,.064,9,16,1,0xffffff,true,plane,0,-Math.PI/2)
     }
     if(s===3484){
      // Recessed portal. The ends follow the road grade, as do the
      // guide lights, so the same structure works on both approaches.
      piece(stone,3493,20,7.13,16.9,1.24,25,0x334355,true)
      piece(stone,3492,20,7.93,17.65,.4,24,0xbac2c5,true)
      piece(stone,3480.68,20,6.52,16.9,.39,.5,0xe6e3d8,true)
      piece(lit,3480.39,20,6.44,16.9,.064,.081,0xa4deff,true)
      piece(stone,3506,20,3.85,16.78,9.15,1,0x020406,true)
      for(const side of [-1,1]){
       const wall=20+7.88*side
       piece(stone,3493,wall,3.16,1.14,7.54,25,0x303a46,true)
       piece(stone,3480.4,wall,3.2,1.29,6.84,.62,0xabb8c1,true)
       piece(stone,3493,wall-side*.67,.45,.49,1.17,26,0x989e9f,true)
       for(let k=0;k<6;k++)piece(stone,3480,wall,.25+k*.4,1.29,.4,.3,k%2?0x1d2934:0xe0a43f,true)
       for(let z=3482;z<=3504;z+=3){
        piece(lit,z,wall-side*.66,1.38,.078,.093,.88,0xffad62,true)
        piece(lit,z,20+side*4.3,6.45,.27,.16,1.75,0xffebc6,true)
       }
      }
      for(let k=0;k<11;k++){
       const z=3482+k*2
       piece(steel,z,11.43,3.36,.15,6.62,.19,0xbbccde,true)
       piece(stone,z,11.32,1.13,.15,.21,2.01,0xd5b474,true)
       piece(stone,z,11.32,4.79,.15,.09,2.01,0xb7c6ca,true)
      }
      for(const lane of [-3.62,0,3.62]){
       piece(stone,3480.2,20+lane,5.61,1.84,1.16,.37,0x05111b,true)
       for(const d of [-1,1])piece(lit,3479.977,20+lane+d*.21,5.57,.58,.14,.09,0x55ff8e,true,box,0,0,d*.73)
       piece(lit,3479.977,20+lane,5.68,.14,.61,.09,0x55ff8e,true)
      }
      piece(panels[4],3479.66,20,7.34,6.12,1.53,1,0xffffff,true,plane)
     }
     continue
    }
    piece(stone,s,side*6.39,.116,.24,.18,2.04,0xc5c2b9,true)
    if(i%13===0){
     piece(steel,s,side*6.71,.134,.42,.036,.8,0x484649,true)
     for(let m=-3;m<=3;m++)piece(stone,s+.093*m,side*6.71,.154,.36,.019,.046,0x232831,true)
    }
    if(side===1&&s%216===34){
     piece(steel,s,7.08,1.56,.08,3,.08)
     piece(sign,s-.065,7.08,2.78,.93,.93,1,0xffffff,false,plane)
    }
    if(side===1&&(s===48||s===344)||side===-1&&s===144){
     cityKit.shadow(piece,s,8.5*side,4.1,8.4)
     building={s,l:0,p:at(s)}
     cityKit.stop(piece,s,side)
     building=null
    }
    if(i%8===4&&s<3500&&rand()>.12){
     const dx=side*(8.5+rand()*.84),h=4.7+rand()*4.3
     cityKit.shadow(piece,s,dx,4.32,4.95)
     piece(stone,s,dx,.23,1.83,.32,1.95,0x888580,true)
     piece(stone,s,dx,.398,1.65,.034,1.79,0x433123,true)
     street.tree(parts,s,dx,h,rand)
    }
    if(i%24===9){
     cityKit.shadow(piece,s,side*8.34,1.76,3.61)
     for(let b=-2;b<=2;b++)piece(stone,s,side*(8.34+b*.113),.585,.101,.061,2.45,b%2?0x955234:0xac6c48,true)
     for(let b=0;b<4;b++)piece(stone,s,side*(8.63+b*.013),.69+b*.116,.068,.095,2.45,b%2?0xaa6742:0x9c5d39,true)
     for(const z of [-.91,.91]){
      piece(steel,s+z,side*8.34,.34,.44,.44,.068,0x343a43,true)
      piece(steel,s+z,side*8.695,.78,.04,.62,.064,0x343a43,true)
      piece(steel,s+z,side*8.35,.775,.46,.042,.051,0x444954,true)
      piece(steel,s+z,side*8.14,.676,.039,.202,.051,0x444954,true)
     }
    }
    if(i%16===0){
     piece(poolLight,s,side*4.11,.036,5.85,14,1,0xffffff,true,plane,0,-Math.PI/2)
     piece(steel,s,side*7.72,4,.125,8,.125)
     piece(steel,s,side*6.43,7.97,2.72,.093,.106)
     piece(lit,s,side*5.38,7.89,1.06,.066,.33)
     piece(steel,s,side*7.72,.53,.28,1.1,.28)
    }
    if(i%12===0&&s> -150&&s<3560){
     const quarter=Math.abs(Math.floor(s/75)+(side<0?2:0))%5
     const brick=quarter!==1&&quarter!==4
     const clockTower=side===1&&s===96
     const floors=rand()
     const h=clockTower?16:brick?16+Math.floor(floors*4)*3.45:23+Math.floor(floors*13)*3.5
     const l=side*(22+rand()*4)
     const tint=frames[Math.floor(rand()*frames.length)]
     const bay=side<0&&(s>535&&s<1500||s>2645&&s<2990)
     if(!bay){
      const depth=16+rand()*5
      building={s,l,p:at(s,l)}
      piece(brick?bricks[quarter%2]:glass,s,l,h*.5-3,19,h+6,depth,brick?0xffffff:palettes[Math.floor(rand()*palettes.length)])
      if(brick){
       // Deep jambs on the side wall catch light on the approach. Match
       // the 3 m course spacing in the masonry, starting below the parapet.
       const front=s-depth*.5
       for(const x of [-7.12,-2.37,2.37,7.12]){
        piece(stone,front-.11,l+x,h*.5-.1,.27,h+.72,.29,tint)
        piece(stone,front-.29,l+x,h-.51,.44,.35,.19,tint)
       }
       for(let drop=3;drop<h-4;drop+=6){
        piece(stone,front-.16,l,h-drop,19.52,.19,.41,tint)
        piece(stone,s,l-side*9.67,h-drop,.42,.19,depth+.36,tint)
        piece(steel,s,l-side*9.69,h-drop-.14,.34,.075,depth+.26,0x4c5257)
       }
       for(let floor=6;floor<h-4;floor+=6){
        for(let dz of [-.31,.31]){
         const z=s+dz*depth,x=l-side*9.8
         piece(stone,z,x,h-floor,1.55,.17,3.72,tint)
         piece(steel,z,x-side*.75,h-floor+.91,.091,.08,3.72)
         for(const end of [-1,1])piece(steel,z+end*1.81,x,h-floor+.91,1.55,.08,.085)
         if((s+floor+(dz>0?6:0))%18===0){
          piece(stone,z,x-side*.46,h-floor+.34,.39,.39,1.71,0x99563e)
          piece(stone,z,x-side*.46,h-floor+.59,.42,.18,1.77,0x44582d)
         }
         for(let b=-1.7;b<=1.71;b+=.43)piece(steel,z+b,x-side*.75,h-floor+.48,.059,.87,.059)
        }
       }
      }
      piece(stone,s,l,h,19.6,.92,depth+.4,tint)
      piece(steel,s,l,h+.51,19.82,.15,depth+.64,0x99a5a9)
      if(!brick){
       // Return the curtain wall round the corner, with projecting metal
       // reveals. Vary the spacing by district, not by frame.
       const spacing=quarter===1?3.16:4.74
       for(let u=-9.48;u<9.49;u+=spacing){
        piece(stone,s-depth*.5-.17,l+u,h*.5-1,.21,h+2,.45,tint)
       }
       for(let y=h-7;y>4;y-=7)piece(steel,s-depth*.5-.22,l,y,19.36,.18,.56,0xaec2ca)
      }
      piece(steel,s,l,h+1,10,2,8)
      // Roof service enclosures, cooling fins and setback spandrels.
      for(const k of [-1,1]){
       piece(stone,s+3.1*k,l-side*5.5,h+1.12,3,1.47,3.36,0x87919b)
       for(let j=0;j<4;j++)piece(steel,s+3.1*k,l-side*7.04,h+.67+.28*j,.13,.14,3.12,0x303b47)
      }
      if(!brick)for(let j=6.9;j<h;j+=6.9){
       piece(steel,s,l-side*9.64,j,.38,.17,depth+.1,0x91a8af)
       if(j<20)piece(stone,s,l-side*9.7,j+.21,.47,.19,depth+.2,tint)
      }
      for(const dz of (brick?[-.48,.48]:[-.48,-.24,.24,.48]))piece(stone,s+dz*depth,l-side*9.45,h*.5-1,.95,h+3,.64,tint)
      piece(stone,s,l-side*9.7,4.4,2.7,.48,depth+.6,tint)
      if(clockTower)cityKit.tower(piece,s,l,side,h,depth)
      const style=(quarter+Math.floor(rand()*4))%5
      if(style===0||style===3)cityKit.coffee(piece,s-depth*.32,l,side)
      building=null
      street.shop(parts,s,l,side,depth,style,rand)
     }
     if(i%24===0&&!bay){
      const tall=53+rand()*85
      const x=side*(52+rand()*22)
      building={s,l:x,p:at(s,x)}
      piece(glass,s,x,tall/2-8,30,tall+16,27,0x9baebe)
      if(tall>86){
       for(let j=0;j<3;j++){
        const y=tall+8*j
        piece(stone,s,x,y,30.55-5*j,.83,27.55-5*j,0x344759)
        piece(lit,s,x,y+.52,30.24-5*j,.21,27.24-5*j,0xb5e1ef)
        piece(glass,s,x,y+4,25-5*j,8,22-5*j,0x7896aa)
       }
       piece(steel,s,x,tall+30,.35,17,.35)
       piece(lit,s,x,tall+38.6,.5,.5,.5,0xff3322)
      }
      building=null
     }
    }
    if(side>0&&[60,530,3280].includes(s)||side<0&&s===3430){
     building={s,l:0,p:at(s)}
     cityKit.gantry(piece,s,s<100?0:s<600?1:s<3400?2:3)
     building=null
    }
   }
   if(side===1&&(start===3200||start===3400)){
    // Use continuous surface coordinates across the two streamed chunks.
    const points=[],coords=[],indices=[],tint=[]
    for(let s=Math.max(3358,start);s<=Math.min(3510,start+200);s+=2){
     const darkness=1-.93*clamp((s-3479)/14,0,1)
     for(const l of [6.31,30.4]){
      const p=at(s,l,.029)
      points.push(p.x,p.y,p.z);coords.push(l/6.5,s/6.5)
      tint.push(darkness,darkness,darkness)
     }
     const i=points.length/3-2
     if(i)indices.push(i-2,i-1,i,i-1,i+1,i)
    }
    const road=new T.BufferGeometry()
    road.setAttribute('position',new T.Float32BufferAttribute(points,3))
    road.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
    road.setAttribute('color',new T.Float32BufferAttribute(tint,3))
    road.setIndex(indices);road.computeVertexNormals()
    const slip=new T.Mesh(road,tarmac);slip.receiveShadow=true;group.add(slip)
   }
   if(!paved)continue
   const geo=new T.BufferGeometry()
   geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
   geo.setAttribute('color',new T.Float32BufferAttribute(paverTone,3))
   geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(faces);geo.computeVertexNormals()
   const walk=new T.Mesh(geo,tiles);walk.receiveShadow=true;group.add(walk)
  }
  if(start===3400){
   piece(steel,3551,10.5,3.5,4.7,.2,10)
   for(const z of [3547,3551,3555])piece(steel,z,12,1.8,.1,3.6,.1)
   piece(stone,3551,12,1.8,.12,3.2,8.7,0x224061)
   piece(lit,3551,8.45,3.41,.16,.067,9.8)
  }
  if(start>=3400){
   // The last stretch belongs to the port. Leave the bus bay and the
   // lower deck approach free, including the space the finish camera needs.
   const colours=[0x784235,0x315773,0x487372,0x995643,0x7c8790,0x2e4658]
   for(const side of [-1,1]){
    for(let s=Math.max(3574,start+7);s<start+200;s+=13.1){
     const x=side*(14+rand()*5)
     const count=1+Math.floor(rand()*3)
     for(let level=0;level<count;level++){
      const tint=colours[Math.floor(rand()*colours.length)],y=1.47+2.61*level
      piece(stone,s,x,y,2.51,2.56,12.66,tint)
      for(let q=-6;q<=6;q+=.48)piece(stone,s+q,x-side*1.26,y,.092,2.39,.13,tint)
      for(const d of [-1,1]){
       piece(steel,s+d*6.25,x-side*1.25,y,.16,2.58,.14)
       for(const rail of [-.81,-.21,.21,.81])piece(steel,s+6.35*d,x+rail,y,.052,2.47,.062)
      }
     }
    }
    for(const s of [3598,3648,3726]){
     if(s<start||s>=start+200)continue
     const x=side*26,orange=0xb95c27
     for(const q of [-4,4]){
      for(const d of [-1,1]){
       piece(stone,s+q,x+d*5,10,1.18,21,1.18,orange)
       piece(steel,s+q,x+d*5,1,1.4,2.5,2.4)
      }
      piece(stone,s+q,x+side*10,21,48,1.42,1.43,orange)
      piece(stone,s+q,x,25,1.22,8,1.25,orange)
      for(const dx of [-12,9,31]){
       const a=at(s+q,x,28.7),b=at(s+q,x+side*dx,21.6)
       const vector=new T.Vector3().subVectors(b,a)
       tmp.position.copy(a).lerp(b,.5)
       tmp.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),vector.clone().normalize())
       tmp.scale.set(.15,vector.length(),.15);tmp.updateMatrix()
       parts.get(steel).items.push([tmp.matrix.clone(),new T.Color(0xc0ced6),s+q])
      }
     }
     piece(stone,s,x,20,9,1,12,orange)
     piece(steel,s,x-side*9,18.46,3.15,3.1,4.1)
     piece(lit,s,x-side*9,19,3.3,.34,4.12)
    }
   }
  }
  for(const [mat,{geom,items}] of parts){
   // Group small fittings by street frontage. A single balcony used to
   // submit every railing in the entire 200 m block to every shadow pass.
   if(geom===box&&(mat===steel||mat===stone)&&items.length>200){
    const fittings=new Map(),structure=[]
    for(const item of items){
     const e=item[0].elements
     const x=e[0]**2+e[1]**2+e[2]**2,y=e[4]**2+e[5]**2+e[6]**2,z=e[8]**2+e[9]**2+e[10]**2
     if(Math.max(x,y,z)>=36||x*y+x*z+y*z>=.48){structure.push(item);continue}
     const mid=Math.floor(item[2]/50)*50+25
     if(!fittings.has(mid))fittings.set(mid,[])
     fittings.get(mid).push(item)
    }
    for(const [mid,list] of fittings){
     const detail=new T.InstancedMesh(geom,mat,list.length)
     list.forEach(([matrix,tint],i)=>{detail.setMatrixAt(i,matrix);detail.setColorAt(i,tint)})
     detail.userData.frontage=mid;detail.receiveShadow=true
     group.add(detail)
    }
    if(!structure.length)continue
    items.length=0
    for(const item of structure)items.push(item)
   }
   const mesh=new T.InstancedMesh(geom,mat,items.length)
   if(mat===street.leaf||mat===street.bark){
    mesh.userData.full=geom
    mesh.userData.far=mat===street.leaf?twig:branch
   }
   // Draw thin railings and fittings only up close. Keep each material in
   // one instanced draw, with a prefix containing the larger pieces.
   if(geom===box&&(mat===steel||mat===stone)){
    let count=0
    for(let i=0;i<items.length;i++){
     const e=items[i][0].elements
     const x=e[0]**2+e[1]**2+e[2]**2,y=e[4]**2+e[5]**2+e[6]**2,z=e[8]**2+e[9]**2+e[10]**2
     if(Math.max(x,y,z)<4&&x*y+x*z+y*z<.16)continue
     const item=items[i];items[i]=items[count];items[count++]=item
    }
    mesh.userData.large=count
   }
   items.forEach(([matrix,tint],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint)})
   if(mesh.userData.large!==undefined)mesh.computeBoundingSphere()
   mesh.castShadow=mat===steel||mat===stone||mat===glass||mat===street.leaf||mat===street.bark||bricks.includes(mat)
   mesh.receiveShadow=mat!==lit
   mesh.userData.closeOnly=street.detail.has(mat)
   if(!mesh.userData.closeOnly)mesh.layers.enable(1)
   group.add(mesh)
  }
 }

 const shade=new T.MeshBasicMaterial({map:bitmap(128,256,c=>{
  c.scale(1,2);const grad=c.createRadialGradient(64,64,0,64,64,64)
  grad.addColorStop(0,'#020611ef');grad.addColorStop(.64,'#020611c9');grad.addColorStop(1,'#02061100')
  c.fillStyle=grad;c.fillRect(0,0,128,128)
 }),transparent:true,depthWrite:false})
 const red=new T.SpriteMaterial({map:bitmap(64,64,c=>{
  const grad=c.createRadialGradient(32,32,0,32,32,31)
  grad.addColorStop(0,'#ffc4a6');grad.addColorStop(.18,'#ff200be8');grad.addColorStop(.44,'#fd0c0075');grad.addColorStop(1,'#ff240000')
  c.fillStyle=grad;c.fillRect(0,0,64,64)
 }),depthWrite:false,transparent:true,blending:T.AdditiveBlending,toneMapped:false})
 const plateMap=bitmap(256,64,c=>{
  c.fillStyle='#0c1924';c.fillRect(0,0,256,64)
  c.font='800 38px Manrope,sans-serif';c.textAlign='center';c.fillStyle='#ecf7ff';c.fillText('avtovozom',128,45)
 })
 const plate=new T.MeshBasicMaterial({map:plateMap})
 const plates=[[.739,2.266,.485,-2.354],[.788,2.31,.539,-2.396],[.54,4.681],[.758,2.358],[.504,2.467,.465,-2.291],[.516,2.478,.491,-2.518],[.91,2.217,.514,-2.312],[.575,2.211,.63,-2.393]]
 const finishes=new Map(),nearRange=matchMedia('(pointer:coarse)').matches?24:43
 const fleet=dimensions.map(()=>[]),used=new Uint8Array(dimensions.length)
 let job,models,layout,listener,percent=0,detailJob,starter
 function upgrade(){
  if(!starter||detailJob)return
  detailJob=readPool(compact()?'mobile':'full').then(rows=>{
   // Swap meshes between frames, preserving traffic, motion and damage.
   const old=models
   models=rows;starter=false
   rows.forEach((body,type)=>{
    for(const car of fleet[type])car.userData.rig.body.geometry=body.geometry
    if(body.material.map){
     for(const [key,mat] of finishes)if(Math.floor(key/100)===type)mat.map=body.material.map
    }
    old[type].geometry.dispose()
    old[type].material.map?.dispose()
    old[type].material.dispose()
   })
   redraw()
  }).catch(()=>{detailJob=null}) // Keep all eight cars if the network drops.
 }
 function preload(){
  if(!job)job=readPool('start',report).then(rows=>{
   models=rows;starter=true;percent=100
  }).catch(err=>{job=null;percent=0;throw err})
  return job
 }
 function report(value){
  if(value===percent)return
  percent=value;listener?.(value)
 }
 function prepare(progress){
  if(progress){listener=progress;listener(percent)}
  return preload().catch(err=>{
   if(err.name==='AbortError')throw err
   // Older hosts can have the normal pack but no entry pack yet.
   if(!job)job=readPool(compact()?'mobile':'full',report).then(rows=>{
    models=rows;percent=100
   }).catch(err=>{job=null;percent=0;throw err})
   return job
  }).then(()=>{upgrade();refine();redraw()}).finally(()=>{listener=null})
 }
 function vehicle(o,distance=0){
  const type=o.type,index=used[type]++,parked=o.parked
  let car=fleet[type][index]
  if(!car){
   car=new T.Group()
   const [w,h,d]=dimensions[type],body=models[type].clone()
   const shadow=new T.Mesh(plane,shade);shadow.scale.set(w*1.45,d*1.31,1)
   shadow.rotation.x=-Math.PI/2;shadow.position.y=.014
   const lamps=new T.Group(),socket=sockets[type]
   for(const side of [-1,1]){
    const lamp=new T.Sprite(red.clone())
    lamp.position.set(side*socket[0],socket[1],socket[side>0?2:3])
    lamps.add(lamp)
   }
   const beams=new T.Group(),signals=new T.Group()
   for(let side of [-1,1]){
    const lamp=new T.Sprite(red.clone())
    lamp.material.map=poolLight.map;lamp.material.color.setRGB(2.1,2.75,3.72)
    lamp.position.set(side*socket[4],socket[5],socket[side>0?6:7]);lamp.scale.set(1.39,.8,1)
    beams.add(lamp)
   }
   for(const target of [...lamps.children,...beams.children]){
    const signal=new T.Sprite(red.clone())
    signal.material.color.setRGB(4,1.14,.063)
    signal.position.copy(target.position)
    signal.position.x*=1.056;signal.position.y+=.073
    signal.scale.set(.56,.3,1);signals.add(signal)
   }
   const chassis=new T.Group()
   chassis.add(body,lamps,beams,signals)
   car.add(chassis,shadow);city.add(car);fleet[type].push(car)
   car.userData.rig={chassis,body,lamps,beams,signals,mounts:[...lamps.children,...beams.children,...signals.children],plates:[]}
   if(plates[type])for(const end of [0,2]){
    const tag=new T.Mesh(plane,plate),spec=plates[type]
    if(end>=spec.length)continue
    tag.position.set(0,spec[end],spec[end+1]);tag.rotation.y=end?Math.PI:0
    if(!end&&type===6)tag.rotation.x=-.096
    tag.scale.set(.464,.119,1)
    if(type===2||type===3)tag.scale.set(.50,.126,1)
    if(type===7&&!end){tag.position.x=-.48;tag.rotation.y=-.12;tag.scale.x=.436}
    chassis.add(tag)
    car.userData.rig.plates.push(tag)
    car.userData.rig.mounts.push(tag)
   }
   for(const item of car.userData.rig.mounts)item.userData.rest=item.position.clone()
  }
  const rig=car.userData.rig
  const geom=models[type].geometry
  rig.body.geometry=distance>nearRange&&geom.far?geom.far:geom
  rig.body.castShadow=distance<31
  for(const tag of rig.plates)tag.visible=distance<41
  const dent=bodies[type]?o.dent:null
  if(rig.dent!==dent){
   rig.dent=dent
   for(const item of rig.mounts)mountedPoint(item.position,item.userData.rest,dent)
  }
  const p=roadFrame(o.s,o.l,type===2?2.78:1.4)
  p.y+=parked?.143:.009
  const key=type*100+index
  if(!finishes.has(key)){
   const axle=models[type].userData.axle
   finishes.set(key,axle?finish(0xffffff,axle,bodies[type]):utilityLights(models[type].material,type))
  }
  rig.body.material=finishes.get(key)
  const finishMat=rig.body.material
  finishMat.tailSignal?.(o.brake>0)
  const palette=paints[bodies[type]]
  if(palette){
   const colour=palette[(o.tint||0)%palette.length][1]
   finishMat.uniformsRef.paint.value.set(colour)
   if(!o.against&&o.s>3480)finishMat.uniformsRef.paint.value.multiplyScalar(1-.95*clamp((o.s-3480)/11,0,1))
  }
  if(finishMat.uniformsRef){
   const u=finishMat.uniformsRef,d=o.dent
   u.ticks.value=o.odo||0;u.damage.value=d?.power||0
   if(d)u.dent.value.set(d.x,d.z,d.dx,d.dz)
   else u.dent.value.set(0,0,0,0)
  }
  car.visible=true;car.position.copy(p)
  car.rotation.set(p.pitch,-p.a,p.roll,'YXZ')
  car.rotateY(-o.skew-(o.departure||0))
  rig.chassis.rotation.x=o.tilt||0
  rig.signals.visible=o.hazards>0&&o.hazards%.68<.35
  rig.lamps.visible=o.brake>0||night.value>.5
  for(const lamp of rig.lamps.children){
   lamp.scale.set(o.brake>0?.72:.44,o.brake>0?.38:.21,1)
   lamp.material.opacity=(o.brake>0?.23:.08)*(1+night.value*.84)
   lamp.visible=!(o.dent?.z>0&&o.dent.x*lamp.position.x>0)
  }
  rig.beams.visible=!!o.against||night.value>.3
 }
 const bus={type:2,s:3551,l:7.78,parked:true,skew:0}
 // Warm only a representative block. Compile the main view, the wet road
 // and the showroom cube separately, without drawing to the visible canvas.
 let warmJob,warmed=false
 async function compile(renderer,camera,probe){
  const previous=currentRoad
  if(!layout){
   try{selectRoad('town');build(0);layout='town'}
   finally{selectRoad(previous)}
  }
  const block=sections.get(0)
  if(!block)return
  for(const pass of ['view','road','cube']){
   const target=renderer.getRenderTarget(),shadows=renderer.shadowMap.enabled
   let done
   try{
    if(pass!=='view')renderer.setRenderTarget(probe)
    if(pass==='cube')renderer.shadowMap.enabled=false
    done=renderer.compileAsync(block,camera,scene)
   }finally{
    renderer.shadowMap.enabled=shadows
    renderer.setRenderTarget(target)
   }
   await done
  }
 }
 function warm(renderer,camera,probe){
  if(!warmJob){
   const timeout=new Promise(resolve=>setTimeout(resolve,1800))
   warmJob=Promise.race([compile(renderer,camera,probe),timeout])
    .catch(()=>{}).finally(()=>{warmed=true;redraw()})
  }
  return warmJob
 }
 return {prepare,preload,warm,get warmed(){return warmed},get ready(){return !!models},update(g,showTraffic=false){
  city.visible=!!g.city
  if(!city.visible)return
  if(layout!==currentRoad){
   for(const group of sections.values()){
    group.removeFromParent()
    for(const obj of group.children){
     if(obj.isInstancedMesh)obj.dispose()
     else if(obj.material===tiles||obj.material===tarmac)obj.geometry.dispose()
    }
   }
   sections.clear();layout=currentRoad
  }
  // On a cold garage switch, build the driver's block first. Yield between
  // the remaining blocks so swipes and the start button stay responsive.
  const garage=g.t===0&&!showTraffic
  const current=Math.floor(g.s/200)*200
  let built=false
  if(garage&&!sections.has(current)){build(current);built=true}
  for(let k=Math.max(-200,Math.floor((g.s-105)/200)*200);k<g.s+465&&k<L+200;k+=200){
   if(sections.has(k))continue
   if(garage&&built){redraw();break}
   build(k);built=true
  }
  const dark=g.light==='night',warm=g.light==='sunset'
  const mobile=compact()
  for(const [k,group] of sections){
   group.visible=k<g.s+465&&k>g.s-305
   const far=mobile&&(k-g.s>85||k-g.s< -285)
   const near=k-g.s<135
   if(group.visible)for(const obj of group.children){
    if(obj.userData.frontage!==undefined){
     obj.visible=urbanAt(g,k)&&(!mobile||Math.abs(obj.userData.frontage-g.s)<112)
     obj.castShadow=!mobile&&Math.abs(obj.userData.frontage-g.s)<55
     continue
    }
    if((obj.userData.closeOnly&&!near)||(obj.material===poolLight&&!dark&&!warm)){obj.visible=false;continue}
    if(obj.userData.large!==undefined)obj.count=far?obj.userData.large:obj.instanceMatrix.count
    if(obj.userData.far)obj.geometry=far?obj.userData.far:obj.userData.full
    obj.visible=obj.material===dividers?g.oncoming:obj.material===leftWhite?!g.oncoming:urbanAt(g,k)||obj.material===white
   }
  }
  for(const brick of bricks)brick.emissiveIntensity=dark?1.23:warm?.54:.13
  street.colour(dark,warm,g.autumn)
  glass.emissiveIntensity=dark?1.53:warm?.75:.11
  poolLight.opacity=dark?.82:warm?.28:0
  if(!models)return
  night.value=g.light==='night'?1:g.light==='sunset'?.43:0
  used.fill(0)
  // Warm the traffic shaders during the countdown, before acceleration begins.
  if(g.t>0||showTraffic)for(const o of g.traffic)if(o.s>=0&&o.s>g.s-44&&o.s<g.s+235&&o.s<=3495)vehicle(o,Math.abs(g.s-o.s))
  if(g.s>3280)vehicle(bus)
  fleet.forEach((line,i)=>{for(let j=used[i];j<line.length;j++)line[j].visible=false})
 }}
}
