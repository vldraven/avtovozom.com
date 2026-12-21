import * as T from 'three'
import {at} from './drive.mjs?v=30'

// Build the shop from the same reference plane as the building. All windows,
// beams and furniture are shared batches, even on a curved street.
export function streetKit(bitmap,box,stone,steel,lit){
 const glass=new T.MeshStandardMaterial({color:0x92aec1,roughness:.119,metalness:.43,
   transparent:true,opacity:.31,depthWrite:false,envMapIntensity:1.8})
 // Fresnel highlights hold the windows together as the car passes the shops.
 glass.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float facing=abs(dot(normalize(vViewPosition),normal));
   diffuseColor.a=clamp(diffuseColor.a+.41*pow(1.-facing,2.),0.,.73);
   outgoingLight+=vec3(.045,.06,.075)*pow(1.-facing,3.);
   #include <opaque_fragment>
  `)
 }
 const interior=new T.MeshLambertMaterial({color:0xffffff,emissive:0x4e3524,emissiveIntensity:.29})
 // Bake the rear of a display into one small repeating texture. Real
 // shelves, pendants and tables stay in front of it for sideways parallax.
 const wall=new T.MeshLambertMaterial({color:0xffffff,emissive:0xffc891})
 wall.map=wall.emissiveMap=bitmap(512,512,c=>{
  const wood=c.createLinearGradient(0,0,0,512)
  wood.addColorStop(0,'#201b18');wood.addColorStop(.4,'#866040');wood.addColorStop(1,'#362720')
  c.fillStyle=wood;c.fillRect(0,0,512,512)
  for(let x=0;x<512;x+=8){
   c.fillStyle=x%24?'#130d0a72':'#241d164c';c.fillRect(x,0,3,512)
  }
  for(let x=64;x<512;x+=128){
   const g=c.createRadialGradient(x,94,2,x,137,143)
   g.addColorStop(0,'#ffd493ca');g.addColorStop(.44,'#fdb56256');g.addColorStop(1,'#db984100')
   c.fillStyle=g;c.fillRect(x-143,0,286,300)
   c.fillStyle='#30291f';c.fillRect(x-43,137,86,113)
   c.fillStyle='#e3cab1';c.fillRect(x-40,140,80,107)
   c.fillStyle='#9b6132';c.beginPath();c.arc(x,183,22,0,Math.PI*2);c.fill()
   c.fillStyle='#425448';c.beginPath();c.moveTo(x-34,220);c.lineTo(x-8,182);c.lineTo(x+34,228);c.lineTo(x+34,238);c.lineTo(x-34,238);c.fill()
  }
  c.fillStyle='#1b1616';c.fillRect(0,346,512,166)
 })
 wall.map.wrapS=T.RepeatWrapping;wall.map.repeat.x=2
 const books=new T.MeshLambertMaterial({emissive:0xffd4a4})
 books.map=books.emissiveMap=bitmap(512,256,c=>{
  let seed=725
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  c.fillStyle='#211b19';c.fillRect(0,0,512,256)
  const palette=['#945336','#ac935f','#7a3931','#285153','#b6a386','#394550','#e3d1b8']
  for(let x=0;x<512;){
   const w=9+Math.floor(rnd()*26),y=18+Math.floor(rnd()*87)
   c.fillStyle=palette[Math.floor(rnd()*palette.length)];c.fillRect(x,y,w-2,256-y)
   c.fillStyle='#fbefd94f';c.fillRect(x,y,2,256-y)
   c.fillStyle='#2718186b';c.fillRect(x+w-6,y,4,256-y)
   c.fillStyle='#efd5a8';c.fillRect(x+2,y+12,w-6,3);c.fillRect(x+2,236,w-6,2)
   if(rnd()>.32)c.fillRect(x+w*.37,y+31,3,35+rnd()*62)
   x+=w
  }
 })
 const awning=new T.MeshStandardMaterial({roughness:.88})
 const oak=new T.MeshLambertMaterial({color:0x714838})
 const trunk=new T.CylinderGeometry(.54,1,1,7)
 const globe=new T.SphereGeometry(.5,8,6),lighting=lit.clone(),bulbs=lit.clone()
 const windowMat=new T.MeshLambertMaterial({map:bitmap(512,512,c=>{
  let seed=91
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  // A cutout of a leaf-bearing twig. Each branch carries many of these
  // in different planes, instead of three copies of a whole tree.
  for(let i=0;i<27;i++){
   const x=90+rand()*336,y=96+rand()*300
   c.strokeStyle='#42352a';c.lineWidth=3
   c.beginPath();c.moveTo(256,431);c.lineTo(x,y);c.stroke()
   for(let k=0;k<162;k++){
    const angle=rand()*6.283,r=71*Math.sqrt(rand())
    const u=x+Math.cos(angle)*r,v=y+Math.sin(angle)*r
    const tone=21+14*rand()+13*(1-v/512)+8*Math.sin(i*.83)
    c.fillStyle='hsl('+(79+rand()*25)+' 37% '+tone+'%)'
    c.beginPath();c.ellipse(u,v,3+9*rand(),3+3*rand(),angle,0,Math.PI*2);c.fill()
   }
  }
 }),alphaTest:.52,alphaToCoverage:true,side:T.DoubleSide})
 const leafGeo=new T.PlaneGeometry(1,1,2,2)
 const a=leafGeo.attributes.position
 for(let i=0;i<a.count;i++)a.setZ(i,(.3-a.getX(i)**2)*.4+.26*a.getY(i)**2)
 leafGeo.computeVertexNormals()
 const up=new T.Vector3(0,1,0),tmp=new T.Object3D()
 function unit(parts,mat,geom,tint){
  tmp.updateMatrix()
  if(!parts.has(mat))parts.set(mat,{geom,items:[]})
  parts.get(mat).items.push([tmp.matrix.clone(),new T.Color(tint)])
 }
 function tree(parts,s,l,h,rand){
  const p=at(s,l,.29),origin=new T.Vector3(p.x,p.y,p.z)
  const branch=(base,top,width)=>{
   const axis=top.clone().sub(base)
   tmp.position.copy(base).lerp(top,.5);tmp.scale.set(width,axis.length(),width)
   tmp.quaternion.setFromUnitVectors(up,axis.normalize())
   unit(parts,oak,trunk,0xbfbaa6)
  }
  const lean=rand()*.52-.26
  const crown=origin.clone().add(new T.Vector3(lean,h*.63,0))
  const trunkTop=origin.clone().lerp(crown,.73)
  branch(origin,trunkTop,h*.023)
  branch(trunkTop,crown,h*.013)
  const r=(.18+.17*rand())*h
  const tint=[0xbed18c,0x8ead7d,0xd7d590,0xa9c290,0xf1dd90][Math.floor(rand()*5)]
  const clusters=9+Math.floor(6*rand())
  for(let j=0;j<clusters;j++){
   const angle=j*2.4+rand()*.4,u=j/clusters
   const radius=(.6+.33*rand())*r*Math.sqrt(1-u*u)
   const limb=crown.clone().add(new T.Vector3(Math.cos(angle)*radius,(u-.37)*h*.46,Math.sin(angle)*radius))
   const pivot=origin.clone().lerp(trunkTop,.67+u*.33)
   const bend=limb.clone().lerp(pivot,.48);bend.y-=.34
   branch(pivot,bend,h*.0095)
   branch(bend,limb,h*.006)
   for(let k=0;k<4;k++){
    const scale=h*(.228+rand()*.147)
    tmp.position.copy(limb);tmp.position.y+=rand()*.41
    tmp.rotation.set(.46-rand()*1.5,angle+k*1.52,rand()*1.2-.6)
    tmp.scale.set(scale,scale*(.92+.18*rand()),scale)
    unit(parts,windowMat,leafGeo,new T.Color(tint).multiplyScalar(.63+.62*u+.32*rand()))
   }
  }
 }
 function shop(parts,s,l,side,depth,style,rand){
  const p=at(s,l),cs=Math.cos(p.a),sn=Math.sin(p.a)
  const half=depth*.5,finish=[0x232f37,0x1b3535,0x392a26,0x182331,0x71543c][style]
  const accent=[0xb26341,0x24746b,0x894133,0xb5b9b9,0xd0ae70][style]
  const put=(mat,x,y,z,w,h,d,tint=0xffffff,angle=0,geom=box)=>{
   const dx=-side*(9.52+x)
   tmp.position.set(p.x+dx*cs-z*sn,p.y+y,p.z+dx*sn+z*cs)
   tmp.rotation.set(0,-p.a,side*angle,'YXZ')
   tmp.scale.set(w,h,d);unit(parts,mat,geom,tint)
  }
  // Continuous soffit, ribbed kick rail and individual recessed window surrounds.
  put(steel,2.26,3.89,0,.36,.12,depth+.12,0x282f34)
  put(lighting,2.29,3.798,0,.067,.025,depth-.28,0xffd8a1)
  for(const z of [-1,1]){
   put(steel,2.21,2.04,z*(half-.19),.32,3.58,.38,0x232e34)
   for(let k=0;k<4;k++)put(stone,2.39,2.04,z*(half-.05-.086*k),.052,3.57,.047,accent)
   put(lighting,2.407,2.4,z*(half-.175),.043,1.13,.037,0xffe2af)
  }
  put(stone,1.12,-.38,0,2.26,1.24,depth,0x555555)
  put(wall,.055,2.25,0,.13,4,depth,style%2?0xd2dfeb:0xffebce)
  put(stone,1.07,4.05,0,2.4,.25,depth,finish)
  put(lit,1.07,3.84,0,.09,.035,depth-.24)
  // A recessed entrance with a stone step, lintel, door rails and kick plates.
  put(stone,2.35,.173,0,.77,.11,depth*.25+.17,0x867e71)
  for(const sign of [-1,1]){
   put(steel,2.12,1.51,sign*depth*.125,.18,2.76,.143,0x30363c)
   put(steel,2.05,.46,sign*depth*.0625,.072,.175,depth*.119,0x424346)
   put(interior,1.04,.33,sign*depth*.0625,1.7,.025,depth*.119,0x1c2224)
  }
  put(stone,1.13,.28,0,2.35,.12,depth,0x92897e)
  for(const d of [-1,1])put(stone,1.17,1.97,d*(half-.13),2.33,4.39,.26,finish)
  const bay=depth/8
  for(let i=-4;i<=4;i++){
   const z=bay*i
   put(steel,2.03,2.03,z,.114,3.95,.087,0x5d6466)
   if(i===4)continue
   const mid=z+bay/2
   put(glass,2,2.12,mid,.032,3.64,bay-.04)
   if(i===0||i===-1){
    put(steel,2.18,1.54,i?-.21:.21,.084,.813,.054)
    for(const y of [1.2,1.87])put(steel,2.11,y,i?-.21:.21,.161,.035,.039)
    put(steel,2.1,2.68,mid,.119,.085,bay)
    continue
   }
   const lamp=2.81+rand()*.48
   put(steel,.97,(lamp+3.97)/2,mid,.019,3.97-lamp,.019)
   // Batches are keyed by material. Keep globe lights separate from box trims.
   put(bulbs,.97,lamp,mid,.24,.22,.24,0xffcf93,0,globe)
   put(interior,.97,lamp+.10,mid,.32,.12,.32,finish)
   if(style===0||style===3){
    // Cafe booths with tabletops and upholstered backs.
    put(interior,.32,.68,mid,.36,.56,bay-.08,accent)
    put(steel,1.25,.71,mid,.14,.79,.15)
    put(interior,1.25,1.13,mid,.89,.071,bay*.64,0xc59462)
    put(interior,1.18,1.23,mid,.12,.14,.12,0xe5daca)
    for(const d of [-1,1]){
     put(stone,1.36,.57,mid+d*bay*.366,.46,.61,.45,finish)
     put(stone,1.36,1.08,mid+d*bay*.45,.49,.6,.078,accent)
    }
   }else if(style===1||style===4){
    for(let tier=0;tier<3;tier++){
     const y=.8+tier*.67
     put(interior,.71,y,mid,1.13,.067,bay-.15,0xc6a77b)
     put(lighting,1.28,y+.008,mid,.021,.018,bay-.2,0xffdea4)
     const width=(bay-.29)*.5
     for(const d of [-1,1]){
      const h=.43+.11*rand()
      put(books,.93,y+h*.5+.035,mid+d*(width+.041)*.5,.32,h,width,style===1?0xfff1d7:0xe0ecff)
     }
    }
   }else{
    put(interior,.79,.67,mid,.97,.61,bay*.63,0xeadbbd)
    for(let k=-1;k<=1;k++)put(interior,.79,1.07,mid+k*.32,.27,.28,.22,0xb37d53)
    for(let j=0;j<12;j++)put(interior,.19,2.13,mid+(j-5.5)*bay/12,.07,2.89,.084,0xb87748)
   }
  }
  for(const y of [.39,3.21,3.91])put(steel,2.03,y,0,.144,.085,depth,0x535c61)
  if(style===0||style===2||style===4){
   for(let n=-17;n<=17;n++)put(awning,2.61,3.5,n*depth/35,1.47,.102,depth/35+.003,
    style===0&&n%2===0?0xe8ddbd:accent,.244)
   put(awning,3.29,3.23,0,.082,.21,depth,accent)
   for(const i of [-3,-1,1,3])put(steel,2.53,3.11,i*bay,1.14,.045,.056,0x363636,-.36)
  }else{
   put(steel,2.61,3.34,0,1.28,.138,depth)
   for(let i=-3;i<=3;i++)put(lighting,2.97,3.26,i*bay,.14,.023,.18,0xffdeaa)
  }
 }
 function colour(dark,warm,autumn){
  windowMat.color.setRGB(...(autumn?[2.75,.76,.23]:[.84,.99,.89]))
  interior.emissiveIntensity=dark?1.21:warm?.73:.25
  wall.emissiveIntensity=dark?.98:warm?.48:.18
  books.emissiveIntensity=dark?1.12:warm?.54:.25
  bulbs.color.setScalar(dark?2.1:warm?1.48:1.02)
  glass.opacity=dark?.17:warm?.25:.31
 }
 return {tree,shop,colour,leaf:windowMat,bark:oak,detail:new Set([bulbs,lighting,interior,books])}
}
