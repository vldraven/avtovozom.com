import {roadLod} from './road-lod.mjs?v=1'
// Load only the selected car. A single request owns the progress indicator.
function sedan(file,length,ev){
 return async (signal,update)=>{
  const [mod,bytes]=await Promise.all([import('./sedan.mjs?v=30'),binary(file,length,signal,update)])
  const data=ev?bytes:await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  return mod.sedan(data,ev,file==='univ.bin',file==='haval.bin',file==='jetour.bin',file.slice(0,-4))
 }
}
const factories = {
 corolla:sedan('corolla.bin',2911964,false),
 jetour:sedan('jetour.bin',3692830,false),
 g20:sedan('g20.bin',7044895,false),
 haval:sedan('haval.bin',4117929,false),
 su7:sedan('su7.bin',5604721,true),
 univ:sedan('univ.bin',2582093,false),
 m4: async (signal,update) =>{
  const [mod,bytes]=await Promise.all([import('./car.mjs?v=30'),binary('m4.glb',5790016,signal,update)])
  return mod.makeCar(bytes)
 },
 tank: async (signal,update) =>{
  const [mod,bytes]=await Promise.all([import('./tank.mjs?v=30'),binary('tank300.bin',5903132,signal,update)])
  return mod.makeTank(bytes)
 }
}
async function binary(file,length,signal,update){
 let last=-1
 const report=amount=>{
  const percent=Math.floor(amount*100)
  if(percent!==last){last=percent;update(amount)}
 }
 const response=await fetch('./assets/'+file+'?v=18',{signal,priority:'high',cache:'force-cache'})
 if(!response.ok)throw Error(file+' '+response.status)
 if(!response.body)return response.arrayBuffer()
 const dest=new Uint8Array(length),reader=response.body.getReader()
 let offset=0
 while(true){
  const {value,done}=await reader.read()
  if(done)break
  dest.set(value,offset);offset+=value.byteLength;report(offset/length)
 }
 if(offset!==length)throw Error('Incomplete '+file)
 return dest.buffer
}
export const available=id=>Object.hasOwn(factories,id)
// Keep the active car and the last car on mobile. Clear WebGL buffers for
// other models, including shared wheel and ghost buffers, just once.
function retire(vehicle){
 vehicle.live?.dispose()
 vehicle.ghost.removeFromParent()
 const refs=new Set()
 vehicle.road?.retire(refs)
 for(const root of [vehicle.car,vehicle.ghost])root.traverse(o=>{
  if(!o.isMesh)return
  refs.add(o.geometry)
  for(const mat of [o.material].flat()){
   refs.add(mat)
   for(const tex of Object.values(mat))if(tex?.isTexture&&!tex.isRenderTargetTexture)refs.add(tex)
  }
 })
 for(const ref of refs)ref.dispose()
}
export function fleet(scene,mobile){
 const cached=new Map()
 let selection
 function cancel(){selection?.abort();selection=null}
 async function get(id,update=()=>{}){
  cancel()
  if(!available(id))throw Error('unknown model')
  if(cached.has(id)){
   const current=cached.get(id)
   cached.delete(id);cached.set(id,current)
   return current
  }
  const token=selection=new AbortController()
  const timeout=setTimeout(()=>token.abort(),35000)
  try{
   const vehicle=await factories[id](token.signal,update)
   if(selection!==token){retire(vehicle);return}
   if(token.signal.aborted){retire(vehicle);throw Error('Timeout')}
   if(mobile&&id!=='m4')vehicle.road=roadLod(vehicle.car,id)
   vehicle.ghost.visible=false;scene.add(vehicle.ghost)
   cached.set(id,vehicle)
   if(mobile&&cached.size>2){
    for(const [key,v] of cached){
     if(v===vehicle||v.car.parent)continue
     cached.delete(key);retire(v);break
    }
   }
   return vehicle
  }catch(err){
   if(selection===token)throw err
  }finally{clearTimeout(timeout);if(selection===token)selection=null}
 }
 return {get,cancel}
}
