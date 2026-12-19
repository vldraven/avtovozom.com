import * as T from 'three'
import {doors} from './m4-door.mjs'

function coupeDoor(car,side){
 const pivot=new T.Group(),parts=[]
 pivot.position.set(side*.844,0,-.82)
 for(const mesh of car.children.slice()){
  const range=doors[mesh.name]
  if(!range)continue
  const source=mesh.geometry,index=source.index.array
  if(index.length!==range[0])continue
  const runs=range[side<0?1:2],fixed=[],moving=[]
  let j=0
  for(let i=0;i<index.length;i+=3){
   while(j<runs.length&&i>=3*runs[j])j++
   const list=j%2?moving:fixed
   list.push(index[i],index[i+1],index[i+2])
  }
  if(!moving.length)continue
  function split(id,parent){
   const geo=new T.BufferGeometry()
   geo.attributes={...source.attributes};geo.setIndex(id)
   const m=new T.Mesh(geo,mesh.material)
   m.castShadow=mesh.castShadow;m.receiveShadow=true
   if(parent===pivot)m.position.copy(pivot.position).negate()
   parent.add(m)
   return m
  }
  const body=split(fixed,car);body.visible=false
  parts.push([mesh,body,split(moving,pivot)])
 }
 car.add(pivot)
 function show(t){
  pivot.visible=t>0
  pivot.rotation.y=side*t*1.12
  for(const [mesh,fixed] of parts){
   if(t>0)mesh.visible=false
   else if(fixed.visible)mesh.visible=true
   fixed.visible=t>0
  }
 }
 return {show,dispose(){
  car.remove(pivot)
  for(const [mesh,fixed,moving] of parts){
   mesh.visible=true;car.remove(fixed)
   fixed.geometry.dispose();moving.geometry.dispose()
  }
 }}
}

// Split the front door on its shut lines. Body and hinged mesh share normals,
// UVs and materials. Race meshes, damage buffers and the LOD index stay intact.
export function makeDoor(car,id,side){
 if(id==='m4')return coupeDoor(car,side)
 const front=id==='g20'?-.89:-1.027
 const rear=id==='g20'?.176:.073
 const base=.236,top=1.405
 const belt=.994
 const hinge=new T.Group(),inside=new T.Group(),staticPart=new T.Group(),original=[]
 hinge.position.set(side*(.892),0,front)
 inside.position.copy(hinge.position).negate();hinge.add(inside)
 const planes=[
  p=>p[2]-front,p=>rear-p[2],p=>p[1]-base,p=>top-p[1],
  p=>p[0]*side-.697+Math.max(0,p[1]-belt)*.34,
  p=>p[2]-front-Math.max(0,p[1]-belt)*(1.54)
 ]
 const root=new T.Matrix4();car.updateMatrixWorld(true);root.copy(car.matrixWorld).invert()
 
 car.traverseVisible(obj=>{
  if(obj.parent?.userData.driver)return
  if(!obj.isMesh||obj.material.isShadowMaterial||obj.material.isMeshBasicMaterial&&obj.material.transparent)return
  const geo=obj.geometry,p=geo.attributes.position,idx=geo.index
  if(!p||!geo.attributes.normal)return
  const M=root.clone().multiply(obj.matrixWorld),B=new T.Box3()
  geo.computeBoundingBox();B.copy(geo.boundingBox).applyMatrix4(M)
  if(B.max.z<front||B.min.z>rear||B.max.y<base||B.min.y>top||Math.max(side*B.max.x,side*B.min.x)<.6)return
  const N=new T.Matrix3().getNormalMatrix(M),attr=Object.entries(geo.attributes)
  const move=[],stay=[],tri=[],v=new T.Vector3()
  function read(i){
   const a=[]
   for(const [key,A] of attr){
    if(key==='position'||key==='normal'){
     v.fromBufferAttribute(A,i);if(key==='position')v.applyMatrix4(M);else v.applyNormalMatrix(N)
     a.push(v.x,v.y,v.z)
    }else for(let k=0;k<A.itemSize;k++)a.push(A.getComponent(i,k))
   }
   return a
  }
  function add(poly,list){
   for(let j=2;j<poly.length;j++)list.push(...poly[0],...poly[j-1],...poly[j])
  }
  for(let i=0;i<(idx?.count||p.count);i+=3){
   tri.length=0
   for(let j=0;j<3;j++)tri.push(read(idx?idx.getX(i+j):i+j))
   let poly=tri
   for(const plane of planes){
    if(poly.every(q=>plane(q)>=0))continue
    if(poly.every(q=>plane(q)<=0)){add(poly,stay);poly=[];break}
    const a=[],b=[]
    for(let j=0;j<poly.length;j++){
     const x=poly[j],y=poly[(j+1)%poly.length],u=plane(x),v=plane(y)
     if(u>=0)a.push(x)
     if(u<=0)b.push(x)
     if(u*v<0){
      const t=u/(u-v),pt=x.map((q,k)=>q+t*(y[k]-q))
      a.push(pt);b.push(pt)
     }
    }
    add(b,stay);poly=a
   }
   add(poly,move)
  }
  if(!move.length)return
  original.push(obj)
  function part(list,parent){
   if(!list.length)return
   const G=new T.BufferGeometry(),stride=attr.reduce((s,[,a])=>s+a.itemSize,0)
   const buf=new T.InterleavedBuffer(new Float32Array(list),stride)
   let offset=0
   for(const [key,a] of attr){
    G.setAttribute(key,new T.InterleavedBufferAttribute(buf,a.itemSize,offset))
    offset+=a.itemSize
   }
   const m=new T.Mesh(G,obj.material);m.castShadow=obj.castShadow;m.receiveShadow=obj.receiveShadow;parent.add(m)
  }
  part(stay,staticPart);part(move,inside)
 })
 const trim=new T.MeshStandardMaterial({color:0x10141a,roughness:.53})
 const panel=new T.MeshStandardMaterial({color:0xd6d5c8,roughness:.41})
 const silver=new T.MeshStandardMaterial({color:0xb4c3c9,metalness:.72,roughness:.24})
 const box=(p,m,x,y,z,w,h,d)=>{
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);p.add(o);o.position.set(side*x,y,z);return o
 }
 const span=rear-front,c=(front+rear)*.5
 box(inside,trim,.798,(belt+base)/2,c,.12,belt-base,span-.016)
 box(inside,panel,.73,belt-.208,c,.032,.228,span*.9)
 box(inside,trim,.692,belt-.29,c,.113,.059,span*.68)
 box(inside,silver,.635,belt-.262,c,.008,.007,span*.64)
 for(let i=0;i<4;i++)box(inside,trim,.71,belt-.122-.028*i,c,.018,.008,span*.76)
 box(inside,trim,.707,base+.081,c,.077,.094,span*.78)
 box(inside,silver,.628,belt-.273,c-.089,.012,.019,.047)
 box(inside,silver,.628,belt-.273,c-.011,.012,.019,.047)
 box(inside,silver,.692,belt-.166,c-.189,.021,.024,.181)
 box(staticPart,trim,.76,base,c,.28,.062,span)
 for(const z of [front,rear])box(staticPart,trim,.791,(base+belt)/2,z,.124,belt-base,.042)
 car.add(hinge,staticPart)
 function show(value){
  hinge.visible=staticPart.visible=value>0
  for(const o of original)o.visible=value<=0
  hinge.rotation.y=side*value*1.19
 }
 return {show,dispose(){
  show(0)
  car.remove(hinge,staticPart)
  for(const group of [hinge,staticPart])group.traverse(o=>o.geometry?.dispose())
  for(const m of [trim,panel,silver])m.dispose()
 }}
}
