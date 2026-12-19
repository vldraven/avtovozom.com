import * as T from 'three'
import {at} from './drive.mjs?v=30'

// Reflect the layers above the road only, about the local banked tangent plane.
// The matrix travels with the captured frame so a slower GPU can reuse the map.
export function afterRain(road,scene,fast){
 const mirror=new T.PerspectiveCamera()
 mirror.layers.set(1)
 const size=fast?640:320
 const rt=new T.WebGLRenderTarget(size,Math.floor(size*.55),{depthBuffer:true})
 const pos=new T.Vector3(),normal=new T.Vector3(),dir=new T.Vector3(),eye=new T.Vector3()
 const proj=new T.Matrix4(),car=new T.Vector3(),rear=new T.Vector3()
 const uniforms={wetScene:{value:rt.texture},wetClip:{value:proj},wetCar:{value:car},wetRear:{value:rear},wetHeat:{value:0},wetBrake:{value:0},wetReverse:{value:0},wetBridge:{value:0}}
 let last=-1
 // Project clouds, mountains, branches and bridge onto broken patches of standing water.
 road.onBeforeCompile=program=>{
  Object.assign(program.uniforms,uniforms)
  program.vertexShader='varying vec3 wetP;\n'+program.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wetP=position;')
  program.fragmentShader=`
   varying vec3 wetP;
   uniform sampler2D wetScene;
   uniform mat4 wetClip;
   uniform vec3 wetCar,wetRear;
   uniform float wetHeat,wetBrake,wetBridge,wetReverse;
   float grainAt(vec2 p){
    vec3 k=fract(vec3(p.xyx)*vec3(.1031,.0973,.1099));
    k+=dot(k,k.yzx+31.32);return fract((k.x+k.y)*k.z);
   }
   float puddle(vec2 p){
    vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
    return mix(mix(grainAt(a),grainAt(a+vec2(1,0)),b.x),mix(grainAt(a+vec2(0,1)),grainAt(a+1.),b.x),b.y);
   }
  `+program.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 p=vMapUv*vec2(4.8,2.5);
   float sand=texture2D(map,vMapUv*3.7).r;
   float chips=texture2D(map,vMapUv*1.4+.19).g;
   float water=puddle(p)*.62+puddle(p*3.31)*.25+puddle(p*11.18)*.13+chips*.4;
   float pools=smoothstep(.56,.735,water+wetBridge*.048);
   float film=smoothstep(.19,.87,water);
   vec4 pr=wetClip*vec4(wetP,1.);
   vec2 uv=.5+.5*pr.xy/max(pr.w,.001);
   float valid=smoothstep(0.,.055,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
   float len=distance(wetP,cameraPosition);
   float wave=(1.-.83*pools)*.034;
   uv+=vec2(chips-.13,sand-.11)*wave;
   vec3 waterLight=texture2D(wetScene,uv).rgb*.58;
   waterLight+=.21*(texture2D(wetScene,uv+vec2(.001,wave)).rgb+texture2D(wetScene,uv-vec2(.001,wave)).rgb);
   float facing=clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.);
   vec2 r=wetP.xz-wetCar.xz;
   vec2 local=vec2(dot(r,vec2(wetRear.z,-wetRear.x)),dot(r,wetRear.xz));
   float ao=smoothstep(.75,1.65,length(local*vec2(.81,.37)));
   float dapple=puddle(wetP.xz*.18+.23*puddle(wetP.xz*1.73));
   float trees=1.-smoothstep(.33,.75,dapple+wetBridge);
   outgoingLight*=vec3(.79,.81,.86)*(1.-.35*film)*(1.-.32*trees);
   float spec=(.024+.119*film+.46*pools)*(.21+.76*pow(facing,2.));
   outgoingLight=mix(outgoingLight,waterLight,ao*valid*spec*(1.-smoothstep(43.,143.,len)));
   float bands=exp(-8.*abs(abs(local.x)-.69))*smoothstep(1.95,2.58,local.y)*exp(-.54*max(0.,local.y-2.58));
   outgoingLight+=vec3(1.,.016,.003)*bands*wetBrake*(.04+.24*film);
   if(wetReverse>0. && local.y>2.){
    float spread=.14+.145*(local.y-2.);
    float dx=abs(local.x)-.56;
    float rays=exp(-dx*dx/(spread*spread))*smoothstep(2.,2.75,local.y)*exp(-.75*max(0.,local.y-2.75));
    outgoingLight+=vec3(.74,.86,1.)*wetReverse*rays*(.06+.38*film);
   }
   outgoingLight+=vec3(1.,.17,.015)*wetHeat*exp(-.76*length(local+vec2(0.,2.)))*(.24+film);
   #include <opaque_fragment>
  `)
 }
 return function reflectRoad(renderer,camera,g,model,now,garage,slow){
  uniforms.wetBridge.value=T.MathUtils.smoothstep(g.s,780,911)*(1-T.MathUtils.smoothstep(g.s,1300,1460))
  car.copy(model.position);rear.set(0,0,1).applyQuaternion(model.quaternion)
  const grounded=!g.fall&&g.air<.2&&g.s<3590
  uniforms.wetReverse.value=grounded&&g.reverse&&!g.stop?(g.light==='night'?1:g.light==='sunset'?.65:.28):0
  uniforms.wetBrake.value=grounded?(g.brake||g.stop==='fire'?1:.15):0
  uniforms.wetHeat.value=g.stop==='fire'?1.8+Math.sin(now*33)*.38:0
  if(g.gravel||(!garage&&now-last<(slow?.11:fast?.025:.055)))return
  if(garage&&now-last<.035)return
  last=now
  const p=at(g.s,g.l)
  pos.copy(p)
  const x=Math.cos(p.a),z=Math.sin(p.a)
  normal.set(-p.bank*x-p.grade*z,1,-p.bank*z+p.grade*x).normalize()
  eye.subVectors(camera.position,pos).reflect(normal).add(pos)
  mirror.position.copy(eye)
  camera.getWorldDirection(dir).reflect(normal)
  mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal)
  mirror.lookAt(eye.add(dir))
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  mirror.updateMatrixWorld()
  proj.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
  const prev=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate
  renderer.shadowMap.needsUpdate=false
  renderer.setRenderTarget(rt)
  try{renderer.render(scene,mirror)}
  finally{renderer.setRenderTarget(prev);renderer.shadowMap.needsUpdate=shadows}
 }
}
