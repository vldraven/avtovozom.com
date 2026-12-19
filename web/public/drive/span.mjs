import * as T from 'three'
import {at} from './drive.mjs?v=30'

// Two harp fans span the channel. All foundations and stays are outside the shoulder.
export function crossing(scene){
 const bridge=new T.Group(),box=new T.BoxGeometry(),rod=new T.CylinderGeometry(1,1,1,8)
 const concrete=new T.MeshLambertMaterial({color:0xbfc3c5})
 const aggregate=new T.TextureLoader().load('./assets/concrete_pavement.jpg')
 aggregate.colorSpace=T.SRGBColorSpace;aggregate.wrapS=aggregate.wrapT=T.RepeatWrapping
 aggregate.anisotropy=4
 function weathered(base){
  base.map=aggregate
  base.onBeforeCompile=s=>{
   s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`
    #include <uv_vertex>
    float width=length(instanceMatrix[0].xyz);
    float height=length(instanceMatrix[1].xyz);
    float depth=length(instanceMatrix[2].xyz);
    vMapUv=uv*(abs(normal.y)>.9?vec2(width,depth):vec2(abs(normal.x)>.9?depth:width,height))*.29;
   `)
   s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
    float grain=texture2D(map,vMapUv).r;
    diffuseColor.rgb*=vec3(.69+.45*grain);
   `)
  }
  return base
 }
 weathered(concrete)
 const deck=weathered(new T.MeshLambertMaterial({color:0x5d6165}))
 const painted=new T.MeshLambertMaterial({color:0x344453})
 const alloy=new T.MeshStandardMaterial({color:0x9da4a5,metalness:.56,roughness:.45})
 const stays=new T.MeshLambertMaterial({color:0xccdae1})
 const amber=new T.MeshBasicMaterial({color:0xff9f47})
 const lamp=new T.MeshBasicMaterial({color:0xfff6da})
 const glow=new T.MeshBasicMaterial({color:0x65daff})
 let panel=null
 const rail=[],batches=new Map(),tmp=new T.Object3D(),up=new T.Vector3(0,1,0)
 function put(geo,m,a,b,w,l){
  const axis=new T.Vector3().subVectors(b,a),len=axis.length()
  axis.normalize()
  if(m===deck||Math.abs(axis.z)>.94){
   const right=new T.Vector3(-axis.z,0,axis.x).normalize()
   tmp.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right,axis,new T.Vector3().crossVectors(right,axis)))
  }else tmp.quaternion.setFromUnitVectors(up,axis)
  tmp.scale.set(w,len,l);tmp.position.copy(a).lerp(b,.5);tmp.updateMatrix()
  const key=m.id+'/'+geo.id
  if(!batches.has(key))batches.set(key,{geo,m,transforms:[]})
  const batch=batches.get(key)
  if(panel)rail.push({...panel,batch,index:batch.transforms.length})
  batch.transforms.push(tmp.matrix.clone())
 }
 const bar=(m,a,b,w,l=w)=>put(box,m,a,b,w,l)
 const wire=(m,a,b,r)=>put(rod,m,a,b,r,r)
 for(const s of [1000,1200]){
  for(const d of [-1,1]){
   const P=(x,y,v=0)=>at(s+v,d*x,y)
   bar(concrete,P(12,-54),P(10.85,-2),3.62,4.4)
   bar(concrete,P(10.85,-2),P(2.03,53),2.38,3.62)
   bar(concrete,P(2.03,53),P(2.03,64),2.38,3.62)
   bar(painted,P(10.84,-1,-1.82),P(2.07,52.97,-1.82),.59,.09)
   bar(glow,P(10.83,-1,-1.88),P(2.09,52.94,-1.88),.082,.04)
   // Formwork courses and recessed lower aprons on each raking leg.
   for(let y=2;y<52;y+=4.2){
    const x=10.85-(y+2)*.16
    bar(painted,P(x,y-.026),P(x-.008,y+.026),2.41,3.645)
   }
   bar(concrete,P(10.91,-1.4),P(10.35,2.1),2.87,4.04)
   bar(painted,P(10.36,2.11),P(10.33,2.25),2.92,4.08)
   bar(amber,P(2.03,64),P(2.03,64.5),.45,.45)
   for(let i=1;i<=11;i++)for(const sign of [-1,1]){
    const y=22+i*3.6,x=Math.max(2.03,10.85-(y+2)*.16)
    const from=P(x,y,1.63*sign),to=P(9.85,.39,sign*(i*8.1+3))
    const boot=new T.Vector3().copy(to).lerp(from,2.4/new T.Vector3().subVectors(to,from).length())
    wire(stays,from,to,.079)
    wire(alloy,boot,to,.153)
    for(const t of [.11,.76]){
     wire(painted,boot.clone().lerp(to,t),boot.clone().lerp(to,t+.065),.188)
    }
    bar(painted,P(9.85,-.26,sign*(i*8.1+3)),to,.68,1.16)
   }
  }
  for(const [x,y,h] of [[12,-2,2.8],[7.21,21,1.32],[3.4,46,.97],[2,61,1.67]]){
   bar(concrete,at(s,-x,y),at(s,x,y),h,3.11)
  }
 }
 for(let s=900;s<1300;s+=5){
  bar(deck,at(s,0,-.91),at(s+5,0,-.91),20.6,1.73)
  for(const d of [-1,1]){
   const p=(l,y,u=0)=>at(s+u,d*l,y)
   // External box girder, stiffeners and a diagonal web below the deck.
   bar(painted,p(10.28,-1.63),p(10.28,-1.63,5),.31,.27)
   bar(alloy,p(10.28,-1.62),p(10.28,-.13),.19,.19)
   bar(painted,p(10.26,-1.56),p(10.26,-.18,5),.17,.17)
   bar(concrete,p(9.1,.008),p(9.1,.008,5),2.42,.131)
   bar(painted,p(8.17,.077),p(8.17,.077,5),.14,.062)
   bar(alloy,p(8.31,.077),p(8.31,.077,5),.28,.089)
   panel={side:d,s}
   for(const z of [0,2.5]){
    bar(painted,p(9.32,.095,z),p(9.32,.732,z),.14,.11)
    bar(alloy,p(9.32,.12,z),p(9.32,.145,z),.29,.35)
    bar(painted,p(9.19,.46,z),p(9.41,.46,z),.32,.23)
    bar(alloy,p(9.18,.5,z),p(9.18,.53,z),.025,.062)
   }
   for(const y of [.352,.525])bar(alloy,p(9.16,y),p(9.16,y,5),.106,.124)
   bar(painted,p(9.2,.44),p(9.2,.44,5),.085,.086)
   if(s%10===0){
    bar(painted,p(9.23,.64),p(9.23,.89),.18,.1)
    bar(amber,p(9.23,.695,-.054),p(9.23,.85,-.054),.113,.014)
   }
   for(let j=1;j<5;j++)bar(alloy,p(9.37,.32,j),p(9.37,1.22,j),.031,.036)
   bar(painted,p(9.39,.02),p(9.39,.29),.39,.37)
   bar(painted,p(9.4,.33),p(9.4,.33,5),.12,.106)
   bar(painted,p(9.36,.49),p(9.36,.49,5),.07,.081)
   bar(alloy,p(9.37,.22),p(9.37,1.28),.085,.085)
   for(const [h,w] of [[.14,.29],[.66,.19],[1.28,.06]])bar(alloy,p(9.37,h),p(9.37,h,5),.18,w)
   bar(painted,p(9.29,.87),p(9.29,1.15),.13,.15)
   bar(s%10===0?amber:lamp,p(9.24,.94),p(9.24,1.1),.09,.155)
   panel=null
   if(s%25===0){
    bar(painted,p(9.22,.02),p(9.22,.96),.32,.33)
    bar(alloy,p(9.22,6.54),p(8.22,7.78),.067,.08)
    bar(painted,p(7.43,7.79),p(6.12,7.83),.17,.31)
    bar(painted,p(9.22,.15),p(9.22,7.4),.119,.119)
    bar(painted,p(9.22,7.4),p(8.87,7.77),.12,.12)
    bar(painted,p(8.87,7.77),p(6.15,7.84),.115,.21)
    bar(lamp,p(7.21,7.71),p(6.16,7.74),.042,.165)
   }
  }
 }
 for(const batch of batches.values()){
  const {geo,m,transforms}=batch
  const mesh=batch.mesh=new T.InstancedMesh(geo,m,transforms.length)
  transforms.forEach((a,i)=>mesh.setMatrixAt(i,a))
  if(m!==deck)mesh.layers.enable(1)
  bridge.add(mesh)
 }
 // Restore the original matrices before the next drive.
 let broken
 const hidden=new T.Matrix4().makeScale(0,0,0)
 bridge.userData.updateRail=fall=>{
  if(fall===broken)return
  for(const {side,s,batch,index} of rail){
   const match=f=>f&&side===f.side&&Math.abs(s+2.5-f.s-Math.sign(f.along)*2)<5.6
   if(!match(fall)&&!match(broken))continue
   batch.mesh.setMatrixAt(index,match(fall)?hidden:batch.transforms[index])
   batch.mesh.instanceMatrix.needsUpdate=true
  }
  broken=fall
 }
 scene.add(bridge)
 return bridge
}
