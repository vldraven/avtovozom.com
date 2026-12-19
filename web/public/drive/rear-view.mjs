import * as T from 'three'

// A single rear view per car shared by all three mirrors. Never render the
// mirrors into themselves or consume the main camera's shadow update.
export function rearView(car,mobile){
 const rt=new T.WebGLRenderTarget(mobile?384:640,mobile?120:200)
 const rear=new T.PerspectiveCamera(36,3.2,.2,530)
 const look=new T.Vector3()
 let lastMirror=-1
 return {
  texture:rt.texture,
  draw(renderer,scene,clock,inside,slow){
   if(!inside||clock-lastMirror<(slow?.16:mobile?.097:.063))return
   lastMirror=clock
   rear.position.set(0,1.35,1.65).applyMatrix4(car.matrixWorld)
   rear.lookAt(look.set(0,.42,12).applyMatrix4(car.matrixWorld))
   const previous=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate,visible=car.visible
   try{
    car.visible=false
    renderer.shadowMap.needsUpdate=false
    renderer.setRenderTarget(rt);renderer.render(scene,rear)
   }finally{
    renderer.setRenderTarget(previous);renderer.shadowMap.needsUpdate=shadows
    car.visible=visible
   }
  },
  dispose(){rt.dispose()}
 }
}
