import * as T from 'three'

// Keep the original attributes for suspension, paint, door cuts and deformations.
// Only indices change. A missing optional file never blocks the start.
export function roadLod(car,id){
 const controller=new AbortController(),pairs=[]
 let enabled=false
 function use(next){
  if(next===enabled)return
  enabled=next
  for(const {mesh,full,road} of pairs)mesh.geometry=enabled?road:full
 }
 async function load(){
  const name=id==='tank'?'tank300':id
  const file=await fetch('./assets/'+name+'-road.bin?v=1',{signal:controller.signal,priority:'low',cache:'force-cache'})
  if(!file.ok||!file.body)return
  const data=await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  if(controller.signal.aborted)return
  const length=new DataView(data).getUint32(0,true)
  const records=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,length)))
  const geometries=new Map(),parts=new Map()
  let offset=(7+length)&~3
  for(const [key,count,original,n,size] of records){
   const idx=new (size===2?Uint16Array:Uint32Array)(data,offset,n)
   offset=(offset+n*size+3)&~3
   parts.set(key,{count,original,idx})
  }
  if(offset!==data.byteLength)return
  car.traverse(mesh=>{
   const part=parts.get(mesh.name),full=mesh.geometry
   if(!mesh.isMesh||!part||part.count!==full.attributes.position.count||part.original!==full.index?.count)return
   let road=geometries.get(full)
   if(!road){
    road=new T.BufferGeometry()
    road.attributes={...full.attributes}
    road.setIndex(new T.BufferAttribute(part.idx,1))
    if(!full.boundingSphere)full.computeBoundingSphere()
    road.boundingSphere=full.boundingSphere
    geometries.set(full,road)
   }
   pairs.push({mesh,full,road})
   if(enabled)mesh.geometry=road
  })
 }
 load().catch(()=>{}) // Offline app bundles may only have the original model.
 return {use,retire(refs){
  controller.abort()
  use(false)
  for(const {road} of pairs)refs.add(road)
 }}
}
