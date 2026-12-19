import * as T from 'three'
import {mergeGeometries} from './lib/utils/BufferGeometryUtils.js'

// Driver coordinates are relative to the steering column. A single rig
// stays with the chosen vehicle. The body is hidden only for the view from the seat.
const columns={corolla:[-.37,.93,-.35],q3:[-.38,.965,-.385],jetour:[-.39,1.04,-.48],haval:[-.38,1.059,-.526],g20:[-.37,.928,-.385],tank:[-.369,1.167,-.465],m4:[-.3756,.911,-.352],
 univ:[-.368,.898,-.379],su7:[-.3984,.918,-.385]}
const V=T.Vector3,Y=new V(0,1,0)
export function pilot(){
 const root=new T.Group(),paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.53,emissive:0x101216})
 // Weave follows the sleeve and glove UVs through rotation. Mipmaps remove
 // the fine grain at chase camera distances and in the rear view.
 const grain=new Uint8Array(128*128*4)
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  const i=4*(128*y+x)
  const g=201+((y+x)%4<2?24:0)+Math.floor(27*(.5+.5*Math.sin(x*126.764+y*32.73)))
  grain.set([g,g,g,255],i)
 }
 paint.map=new T.DataTexture(grain,128,128)
 paint.map.magFilter=T.LinearFilter;paint.map.minFilter=T.LinearMipmapLinearFilter
 paint.map.generateMipmaps=true;paint.map.needsUpdate=true
 root.userData.driver=true
 const pieces=[]
 const suit=0x262931,piping=0x62c7d9,rubber=0x13161a
 function shape(g,c){
  const a=g.attributes.position,clr=new T.Color(c)
  const b=new T.BufferAttribute(new Float32Array(a.count*3),3)
  for(let i=0;i<a.count;i++)b.setXYZ(i,clr.r,clr.g,clr.b)
  g.setAttribute('color',b);pieces.push(g);return g
 }
 function oval(x,y,z,w,h,d,c){
  return shape(new T.SphereGeometry(1,16,12).scale(w,h,d).translate(x,y,z),c)
 }
 function bone(a,b,r1,r2,c){
  const seg=b.clone().sub(a),pt=a.clone().lerp(b,.5)
  const geo=new T.CylinderGeometry(r2,r1,seg.length(),12)
  geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y,seg.normalize()))
  return shape(geo.translate(pt.x,pt.y,pt.z),c)
 }
 function group(parent=root){
  const mesh=new T.Mesh(mergeGeometries(pieces),paint)
  for(const g of pieces)g.dispose()
  pieces.length=0;mesh.receiveShadow=true;parent.add(mesh)
  return mesh
 }
 oval(0,-.107,.529,.213,.306,.144,suit)
 oval(0,.089,.522,.247,.095,.127,suit)
 oval(0,.168,.515,.092,.091,.086,rubber)
 for(const d of [-1,1]){
  oval(.192*d,.076,.514,.078,.093,.096,suit)
  bone(new V(.15*d,.148,.448),new V(.054*d,-.302,.373),.026,.022,0x334055)
  bone(new V(.13*d,-.342,.485),new V(.126*d,-.325,.079),.109,.084,suit)
  bone(new V(.126*d,-.325,.079),new V(.109*d,-.584,-.209),.08,.056,rubber)
 }
 const torso=group()
 // Helmet shell, chin, dark visor with a separate reflective finish.
 oval(0,.025,0,.135,.147,.153,0xced6de)
 oval(0,-.062,-.045,.127,.069,.136,0xb9c6cf)
 oval(0,.067,-.009,.134,.021,.156,rubber)
 oval(0,.08,-.009,.129,.012,.15,piping)
 for(const d of [-1,1]){
  oval(.129*d,.016,.002,.011,.027,.028,rubber)
  oval(.138*d,.016,.002,.005,.011,.012,piping)
 }
 const head=group();head.position.set(0,.272,.48)
 const visor=new T.Mesh(new T.SphereGeometry(1,32,10,.11+Math.PI,Math.PI-.22,1.14,.87),
  new T.MeshStandardMaterial({color:0x132b39,roughness:.135,metalness:.62}))
 visor.scale.set(.139,.14,.165);visor.position.set(0,.011,-.01);head.add(visor)
 // The seated SIDEWAYS mesh is packed without its static arms. The same
 // moving sleeves and hands are used inside and outside the car.
 let driver
 Promise.all([fetch('./assets/driver.bin').then(r=>r.arrayBuffer()),new T.TextureLoader().loadAsync('./assets/driver.jpg')])
 .then(([data,map])=>{
  const count=new DataView(data).getUint32(0,true)
  const interleaved=new T.InterleavedBuffer(new Float32Array(data,4,count*8),8)
  const geo=new T.BufferGeometry()
  for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6]])
   geo.setAttribute(name,new T.InterleavedBufferAttribute(interleaved,size,offset))
  geo.setIndex(new T.BufferAttribute(new Uint16Array(data,4+32*count),1))
  map.colorSpace=T.SRGBColorSpace
  driver=new T.Mesh(geo,new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0x737373,roughness:.61,side:T.DoubleSide}))
  driver.visible=false;driver.position.z=.049;root.add(driver)
 }).catch(()=>{}) // The procedural body still works if a texture fails.
 const arms=[]
 for(const d of [-1,1]){
  const from=new V(d*.202,.070,.516),elbow=new V(d*.224,-.109,.247),hand=new V()
  bone(new V(),Y,.074,.06,suit);oval(0,1,0,.061,.19,.06,suit)
  const upper=group()
  bone(new V(),Y,.061,.041,suit)
  bone(new V(0,.70,0),new V(0,.985,0),.047,.042,0x202329)
  bone(new V(0,.732,0),new V(0,.743,0),.0475,.047,piping)
  bone(new V(0,.822,0),new V(0,.919,0),.047,.045,0x353a42)
  for(const y of [.812,.916])bone(new V(0,y,0),new V(0,y+.009,0),.047,.047,0x15171a)
  oval(0,.95,0,.041,.122,.036,0x23262b)
  const lower=group()

  // Wheel local space. The palm rests against the leather. Four flexed fingers
  // wrap around the outside of the rim, with the thumb on its inner edge.
  const pad=0x484c51,leather=0x2e3238,welt=0x76787a
  oval(.013*d,0,.030,.039,.054,.025,leather)
  oval(.020*d,-.014,.050,.024,.037,.009,pad)
  oval(.022*d,-.022,.051,.027,.026,.009,pad)
  for(let k=-2;k<=2;k++){
   const x=(.014+k*.007)*d
   bone(new V(x,-.029,.059),new V(x+.004*d,-.004,.058),.0013,.0015,leather)
  }
  for(let n=0;n<4;n++){
   const y=.034-n*.0215,x=(.036-.003*Math.abs(1-n))*d
   const knuckle=new V(x,y,.033),joint=new V(x*1.18,y+.002,.004)
   const tip=new V(.009*d,y+.001,-.028)
   bone(knuckle,joint,.013,.0118,leather)
   oval(x,y,.032,.014,.012,.015,pad)
   oval(x,y,.044,.010,.008,.004,rubber)
   oval(x*1.18,y,.003,.0118,.0118,.014,leather)
   bone(joint,tip,.0118,.010,rubber)
   oval(tip.x,tip.y,tip.z,.011,.010,.010,leather)
   bone(new V(.006*d,y-.009,.052),new V(.033*d,y-.009,.041),.0008,.0007,welt)
  }
  oval(-.014*d,.011,.030,.018,.032,.017,leather)
  const thumb=new V(-.032*d,.023,.017),nail=new V(-.025*d,.056,.004)
  bone(new V(-.012*d,-.012,.034),thumb,.019,.016,leather)
  oval(thumb.x,thumb.y,thumb.z,.016,.017,.016,leather)
  bone(thumb,nail,.016,.013,pad)
  oval(nail.x,nail.y,nail.z,.013,.014,.014,pad)
  for(const x of [0,.008]){
   bone(new V((.01+x)*d,-.031,.060),new V((.022+x)*d,-.018,.059),.0018,.0018,x?piping:welt)
  }
  const glove=group()
  arms.push({from,elbow,hand,upper,lower,glove,d})
 }
 const v=new V(),z=new V(0,0,1),axis=new T.Quaternion()
 let radius=.174
 function pose(o,a,b){
  v.subVectors(b,a);o.position.copy(a);o.scale.y=v.length()
  o.quaternion.setFromUnitVectors(Y,v.normalize())
 }
 return {
  mount(car,id){
   root.visible=false;root.position.set(...columns[id]);car.add(root)
   const rake=({haval:.504,tank:.365,m4:Math.atan(.37),su7:Math.atan2(.34,.94)})[id]||.35
   axis.setFromAxisAngle(new V(1,0,0),-rake)
   radius=({haval:.18,tank:.184,m4:.174,su7:.175})[id]||.17
  },
  move(g,show,inside=false){
   root.visible=show||inside
   if(!root.visible)return
   head.visible=torso.visible=!inside&&!driver
   if(driver)driver.visible=!inside
   head.rotation.set(-g.load*.052+g.pitch*.2,-g.steer*.29+g.slip*.27,g.sideLoad*.055)
   head.position.x=.015*g.sideLoad
   for(const {from,elbow,hand,upper,lower,glove,d} of arms){
    const grip=.285*d,turn=-g.wheel*1.31
    // The SU7 has a flattened, offset rim. Rotate the grip rigidly with its hub.
    glove.position.set(d*radius*Math.cos(grip),g.car==='su7'?.167*Math.sin(.285)-.007:radius*Math.sin(.285),0)
    glove.position.applyAxisAngle(z,turn).applyQuaternion(axis)
    glove.quaternion.setFromAxisAngle(z,turn+grip).premultiply(axis)
    hand.set(.023*d,-.042,.052).applyQuaternion(glove.quaternion).add(glove.position)
    elbow.y=-.165+.46*hand.y;elbow.x=.271*d+.31*(hand.x-.17*d)
    elbow.z=.232+.39*hand.z
    upper.visible=true
    pose(upper,from,elbow);pose(lower,elbow,hand)
   }
  }
 }
}
