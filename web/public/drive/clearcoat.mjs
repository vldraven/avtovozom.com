import * as T from 'three'

// Capture one sky or horizon face per tick. The map only contains the
// landscape, vegetation, signs and the span. The car cannot reflect itself.
export function rollingReflections(scene,renderer,mobile){
 const target=new T.WebGLCubeRenderTarget(mobile?72:128,{minFilter:T.LinearFilter,generateMipmaps:false})
 const rig=new T.CubeCamera(.32,3100,target)
 rig.layers.set(1)
 rig.coordinateSystem=renderer.coordinateSystem
 rig.updateCoordinateSystem()
 const uniforms={coastProbe:{value:target.texture},coastStrength:{value:0},canopy:{value:1}}
 const cycle=[0,1,4,5,2,0,1,4,5]
 let phase=0,last=-1,stamp=-1,samples=0
 const prepared=new WeakSet()
 function apply(m){
  if(prepared.has(m))return
  prepared.add(m)
  m.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,uniforms)
   shader.fragmentShader='uniform samplerCube coastProbe;uniform float coastStrength,canopy;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    if(coastStrength>0.){
     vec3 eyeDir=normalize(vViewPosition);
     vec3 worldRay=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
     vec3 landscape=textureCube(coastProbe,worldRay).rgb;
     float horizon=smoothstep(-.082,.06,worldRay.y);
     float grazing=pow(1.-clamp(dot(normal,eyeDir),0.,1.),3.);
     vec3 hue=vec3(.071)+diffuseColor.rgb*.38+vec3(.4*grazing);
     vec3 coast=mix(vec3(.039,.044,.049),landscape,horizon);
     vec3 lacquer=outgoingLight*(.82+.052*horizon)*canopy+coast*hue*.52;
     outgoingLight=mix(outgoingLight,lacquer,coastStrength*(1.-smoothstep(.21,.6,roughness)));
    }
    #include <opaque_fragment>
   `)
  }
 }
 function render(car,g,now,driving,slow){
  if(!driving){samples=phase=0;uniforms.coastStrength.value=0;last=-1;return}
  const s=g.s
  const shade=s>899&&s<1301?.024*Math.cos(s*.2513):.016*Math.sin(s*.204)+.012*Math.cos(s*.477+.9)
  uniforms.canopy.value=.986+shade
  if(now-last<(slow?.083:mobile?.039:.015)||samples>=5&&Math.abs(s-stamp)<.18&&now-last<.35)return
  last=now;stamp=s
  const face=cycle[phase++%cycle.length]
  rig.position.copy(car.position);rig.position.y+=1.15
  rig.updateMatrixWorld()
  const previous=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate
  renderer.shadowMap.needsUpdate=false
  renderer.setRenderTarget(target,face)
  try{renderer.render(scene,rig.children[face])}
  finally{renderer.setRenderTarget(previous);renderer.shadowMap.needsUpdate=shadow}
  samples++
  uniforms.coastStrength.value=T.MathUtils.smoothstep(samples,4,9)
 }
 return {apply,render}
}
