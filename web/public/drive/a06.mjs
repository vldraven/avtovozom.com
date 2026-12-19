import * as T from 'three'
import {mergeGeometries} from './lib/utils/BufferGeometryUtils.js'
import {parts} from './a06-parts.mjs?v=30'

// Dimensions are in metres. Axle line runs across X. Negative Z is forward.
export function makeA06(){
 const car=new T.Group(),ghost=new T.Group(),shell=new T.Group()
 car.add(shell)
 const {abs,sin,cos,PI,max,min,sqrt,exp}=Math
 const V=(...a)=>new T.Vector3(...a)
 const mat=(color,metalness=.12,roughness=.35,props={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...props})
 const paint=new T.MeshPhysicalMaterial({color:0xdde3e7,metalness:.76,roughness:.25,clearcoat:.81,clearcoatRoughness:.119,envMapIntensity:1.19,side:T.DoubleSide})
 const trim=mat(0x101620,.34,.23),rubber=mat(0x101114,0,.78),rim=mat(0xd6dce2,.87,.21)
 const glass=mat(0x203144,.36,.082,{transparent:true,opacity:.79,depthWrite:false,side:T.FrontSide,envMapIntensity:1.05})
 const black=mat(0x080e14,.25,.1),tail=mat(0xb10c1b,.1,.17,{emissive:0xff0810,emissiveIntensity:1.32})
 const led=mat(0xf7fdff,0,.18,{emissive:0xdef5ff,emissiveIntensity:2.3})
 const hubs=[-1.478,1.444],sides=[-1,1],lerp=(a,b,u)=>a+(b-a)*u
 function add(m,g,x=0,y=0,z=0,parent=shell){
  const o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o
 }
 function oval(m,x,y,z,w,h,l,parent){const o=add(m,new T.SphereGeometry(1,24,12),x,y,z,parent);o.scale.set(w,h,l);return o}
 function box(m,x,y,z,w,h,l,parent){return add(m,new T.BoxGeometry(w,h,l),x,y,z,parent)}
 function line(m,r,p,n=18,parent){
  return add(m,new T.TubeGeometry(new T.CatmullRomCurve3(p.map(a=>V(...a))),n,r,6),0,0,0,parent)
 }
 function sheet(m,n,k,point){
  const ps=[],idx=[]
  for(let j=0;j<=k;j++)for(let i=0;i<=n;i++){
   ps.push(...point(i/n,j/k))
   const a=j*(n+1)+i,b=a+n+1
   if(j<k&&i<n)idx.push(a,b,a+1,b,b+1,a+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(ps,3));geo.setIndex(idx);geo.computeVertexNormals()
  add(m,geo)
 }
 // Longitudinal sections traced against the side profile. Z, crown, glass base,
 // half-width at the roof, shoulder. All surfaces share their boundary curves.
 const F=-1.952,R=1.934
 const table=[
  [F,.888,.823,.68,.786],[-1.77,.932,.879,.7,.819],[-1.52,.965,.931,.735,.851],
  [-1.22,.993,.966,.768,.864],[-1.09,1.012,.983,.758,.875],
  [-.87,1.137,.996,.739,.88],[-.55,1.30,1.003,.692,.889],
  [-.29,1.40,1.012,.656,.899],[-.05,1.459,1.018,.627,.906],
  [.29,1.493,1.028,.612,.918],[.578,1.484,1.038,.62,.928],
  [.915,1.444,1.052,.638,.939],[1.224,1.369,1.065,.669,.949],
  [1.54,1.255,1.079,.705,.958],[1.77,1.177,1.091,.723,.964],[R,1.127,1.094,.733,.973]]
 const sat=x=>max(0,min(x,1)),smooth=u=>sat(u)**2*(3-2*sat(u))
 const bump=(d,s)=>exp(-(d*d)/(s*s))
 function profile(z,k){
  let i=1
  while(i<table.length-1&&table[i][0]<z)i++
  const a=table[max(0,i-2)],b=table[i-1],c=table[i],d=table[min(table.length-1,i+1)]
  const h=c[0]-b[0],u=(z-b[0])/h
  return lerp(b[k],c[k],smooth(u))+u*(1-u)*h*((1-u)*(c[k]-a[k])/(c[0]-a[0])-u*(d[k]-b[k])/(d[0]-b[0]))
 }
 const crown=z=>profile(z,1),belt=z=>profile(z,2),width=z=>profile(z,3),shoulder=z=>profile(z,4)
 const seam=mat(0x27313a,.35,.4),silver=mat(0x9aafc6,.85,.15),lens=mat(0x242f41,.5,.105)
 const darkRed=mat(0x710219,.29,.18),diffuser=mat(0x181b22,.28,.29)
 const points=(n,fun)=>Array.from({length:n+1},(_,i)=>fun(i/n))
 const piping=(m,r,n,fn)=>line(m,r,points(n,fn),n*2)
 const base=.175
 function half(z,y){
  const wheelZ=min(abs(z-hubs[0]),abs(z-hubs[1])),f=bump(wheelZ,.51)
  const h=sat((y-base)/(shoulder(z)-base)),arch=sqrt(wheelZ**2+(y-.36)**2)
  const flank=.904+.041*f+.009*sin(h*PI)-.039*(1-smooth(h/.27))
  const waist=.021*bump(h-.868,.207)-.012*smooth((h-.906)/.094)
  const scoop=.5*(1+Math.tanh((y-.462-.066*z)/.038))
  const door=smooth((z+1.042)/.39)*smooth((1.01-z)/.456)
  return flank+waist+door*(-.032*scoop*bump(y-.49-.065*z,.19)+.014*bump(y-.323-.033*z,.062))+
   .004*bump(arch-.417,.044)*f
 }
 function side(s,z,y,d=0){return [s*(half(z,y)+d),y,z]}
 function roof(z,u){
  const t=abs(u)
  const edge=lerp(.03,.055,smooth((z+1.15)/.6)*smooth((1.94-z)/.57))
  const fold=smooth((-1.08-z)/.45)*(.017*bump(t-.798,.128)-.009*bump(t-.61,.146))
  return [width(z)*u,crown(z)-edge*t*t-.012*t**8+fold,z]
 }
 function windowPoint(s,z,t,d=0){
  const [x,y]=roof(z,1)
  const a=lerp(.862,.824,smooth((z-.842)/1.07))+.004*bump(z+1,.53)
  return [s*(lerp(a,x,t)+sin(t*PI)*.021+d),lerp(belt(z),y,t),z]
 }
 function ledge(s,z,u){
  const [x0,y0]=side(1,z,shoulder(z)),[x1,y1]=windowPoint(1,z,0)
  return [s*lerp(x0,x1,u*u*(1.8-.8*u)),lerp(y0,y1,1-(1-u)**1.6),z]
 }
 const wellR=.389
 function well(z){
  const d=min(...hubs.map(h=>abs(z-h)))
  if(d>=.399)return base
  return d>wellR?lerp(.358,base,(d-wellR)/.01):.358+sqrt(max(0,wellR*wellR-d*d))
 }
 for(const s of sides){
  // Sample the cut-outs angularly to keep the wheel lips circular at the ends.
  const slices=[F]
  function span(to,steps){
   const from=slices.at(-1)
   for(let i=1;i<=steps;i++)slices.push(lerp(from,to,i/steps))
  }
  for(const hub of hubs){
   span(hub-.399,hub<0?8:69)
   for(let i=0;i<=54;i++)slices.push(hub-wellR*cos(i*PI/54))
   span(hub+.399,1)
   sheet(rubber,54,3,(u,v)=>{
    const z=hub-wellR*cos(PI*u),y=.358+wellR*sin(PI*u)
    return [s*lerp(half(z,y),.63,v),y,z]
   })
   for(const dir of sides)sheet(rubber,1,1,(u,v)=>{
    const y=lerp(.175,.359,u),z=hub+dir*(.399-.01*u)
    return [s*lerp(half(z,y),.63,v),y,z]
   })
   add(rubber,new T.CylinderGeometry(.39,.39,.04,48),s*.65,.38,hub).rotation.z=PI/2
   sheet(paint,64,4,(u,v)=>{
    const r=wellR+.029*v,z=hub-r*cos(PI*u),y=.358+r*sin(PI*u)
    return side(s,z,y,.001+.005*sin(PI*v))
   })
  }
  span(R,9)
  sheet(paint,slices.length-1,25,(u,v)=>{
   const z=slices[Math.round(u*(slices.length-1))]
   return side(s,z,lerp(well(z),shoulder(z),v))
  })
  sheet(paint,110,9,(u,v)=>ledge(s,lerp(F,R,u),v))
  for(const [from,to,m] of [[F,-1.015,paint],[-1.015,.076,glass],[.076,.189,black],[.189,1.475,glass],[1.475,R,paint]]){
   sheet(m,34,10,(u,v)=>windowPoint(s,lerp(from,to,u),s<0?1-v:v))
  }
  // Painted pillars, black belt trim and quarter lights.
  sheet(paint,60,5,(u,v)=>{
   const z=lerp(-1.037,1.526,u),t=1-v*min(.99,(.029+.02*smooth((z-.91)/.59))/max(.01,roof(z,1)[1]-belt(z)))
   return windowPoint(s,z,t,.0034+.005*sin(v*PI))
  })
  piping(black,.009,55,u=>{
   const z=lerp(-1.026,1.47,u)
   return windowPoint(s,z,1-min(1,(.034+.02*smooth((z-.91)/.59))/max(.02,roof(z,1)[1]-belt(z))),.003)
  })
  const sill=z=>.011+.212*smooth((z-.986)/.535)
  sheet(paint,24,4,(u,v)=>{
   const z=lerp(.98,1.48,u)
   return windowPoint(s,z,sill(z)*v,.002)
  })
  piping(trim,.008,58,u=>{const z=lerp(-1.005,1.466,u);return windowPoint(s,z,sill(z),.005)})
  piping(black,.012,14,v=>windowPoint(s,1.46+.01*sin(PI*v),lerp(.2,.606,v),.004))
  piping(trim,.008,12,v=>windowPoint(s,1.082-.075*v,lerp(.03,.805,v),.002))
  piping(seam,.003,12,v=>windowPoint(s,lerp(1.132,1.742,v),.008,.003))
  piping(trim,.007,48,u=>roof(lerp(.902,1.777,u),s*.959))
  // Charging flap on the rear quarter.
  if(s<0)piping(seam,.0027,40,u=>{
   const sq=x=>Math.sign(x)*sqrt(abs(x))
   return side(s,1.52+.143*sq(cos(u*2*PI)),.86+.073*sq(sin(u*2*PI)),.002)
  })
  for(const a of [-1.027,.074,1.139]){
   const path=y=>a>1?a+.049*bump(y-.81,.18)-.196*smooth((.806-y)/.296):a-.006*sin((y-.16)*PI)
   const top=shoulder(a)
   piping(seam,.0029,28,v=>{
    const y=lerp(a>1?.519:.218,top,v)
    return side(s,path(y),y,.002)
   })
   piping(seam,.0029,15,v=>ledge(s,lerp(path(top),a,v),v))
  }
  // Sills, front wing sensors and flush handles.
  sheet(black,50,5,(u,v)=>{
   const z=lerp(-1.072,1.035,u)
   return side(s,z,lerp(base,.205+.048*sin(u*PI),v),.009)
  })
  piping(silver,.006,24,u=>side(s,lerp(-1.064,1.034,u),.19,.015))
  for(const z of [-.163,1.015,-1.253]){
   const y=shoulder(z)-(z< -1?.055:.053),x=half(z,y)
   const port=z< -1,d=port?.065:.099,h=port?.016:.025
   sheet(black,16,6,(u,v)=>side(s,z+(2*u-1)*(d+.013*Math.sin(PI*v)),y+(2*v-1)*h,.0037))
   sheet(port?lens:paint,14,4,(u,v)=>side(s,z+(2*u-1)*(d-.003+.006*Math.sin(PI*v)),y+h*(v*1.15-.23),.0063))
   if(port)piping(silver,.003,10,u=>side(s,z+(2*u-1)*d,y+h,.007))
  }
  line(black,.022,[[s*.87,.982,-.879],[s*.974,.997,-.87],[s*1.023,1.038,-.865]])
  oval(black,s*1.019,1.055,-.856,.126,.059,.094)
  oval(paint,s*1.019,1.079,-.869,.129,.047,.088)
  oval(silver,s*1.019,1.058,-.791,.109,.048,.023)
 }
 for(const [a,b,m] of [[F,-1.121,paint],[-1.121,-.303,glass],[-.303,.869,black],[.869,1.778,glass],[1.778,R,paint]]){
  sheet(m,34,26,(u,v)=>roof(lerp(a,b,u),1-2*v))
 }
 // Parcel shelf and rear glass trim.
 box(trim,0,1.051,1.579,1.436,.035,.397)
 piping(trim,.007,38,u=>roof(1.775,1.923*u-.962))
 oval(black,0,1.124,1.794,.061,.024,.038)
 // Hood folds and aerodynamic lidar housing.
 for(const s of sides)piping(seam,.0033,19,u=>roof(lerp(F,-1.121,u),s*lerp(.90,.973,u)))
 oval(trim,0,1.383,-.3,.163,.049,.134)
 oval(black,0,1.411,-.299,.146,.051,.121)
 oval(lens,0,1.418,-.385,.111,.03,.043)
 box(trim,0,.219,0,1.59,.066,4.09)
 // Continuous rounded fascias. Equipment and lamp lenses use the same
 // coordinates as the painted skin, including the corners of both bumpers.
 const join=d=>d<0?F:R
 const height=(d,u)=>lerp(d<0?.747:1.072,shoulder(join(d)),sin(abs(u)*PI/2)**4)

 function fascia(d,u,y,out=0){
  const a=join(d),r=sin(u*PI/2),v=abs(r),q=max(0,1-v**3.05)**.5
  const hood=d<0
  const X=lerp(half(a,.56),half(a,y),smooth((v-.89)/.11))
  const relief=hood?
   -.04*bump(y-.45,.085)-.018*bump(y-.303,.092)-.035*smooth((y-.654)/.103)+.008*bump(y-.59,.046):
   -.016*bump(y-.472,.119)-.013*bump(y-.925,.044)+.026*bump(y-1.066,.036)-.078*bump(y-.497,.134)*(1-smooth((v-.31-max(.55-y,0)*.47)/.18))-.048*bump(y-.622,.043)-.01*bump(y-.354,.02)
  const z=abs(a)+(2.435-abs(a)+relief)*q
  return [X*r+out*r,y,d*(z+out*q)]
 }
 function joinPoint(s,a,t){
  if(t<=.71)return roof(a,s*t/.71)
  if(t<=.89)return windowPoint(s,a,1-(t-.71)/.18)
  return ledge(s,a,1-(t-.89)/.11)
 }
 // Match cap points by their transverse position instead of a linear
 // triangle index. The door, bonnet and bumper now share an unbroken fold.
 const caps=new Map()
 function cap(d,s,u,v){
  const key=d+','+s+','+u
  if(!caps.has(key)){
   const a=join(d),q=fascia(d,s*u,height(d,u))
   let lo=0,hi=1
   for(let j=0;j<20;j++){
    const mid=(lo+hi)*.5
    if(abs(joinPoint(1,a,mid)[0])<abs(q[0]))lo=mid;else hi=mid
   }
   caps.set(key,[q,joinPoint(s,a,u===1?1:u===0?0:(lo+hi)/2)])
  }
  const [q,p]=caps.get(key),k=d<0?.106:.039
  const bend=1-(1-v)**1.46
  return [lerp(q[0],p[0],v),lerp(q[1],p[1],bend)-k*(1-u**4)*v*(1-v),lerp(q[2],p[2],v**1.68)]
 }
 for(const d of sides){
  const a=join(d)
  sheet(paint,112,34,(u,h)=>{
   const t=2*u-1
   return fascia(d,t,lerp(base,height(d,t),h))
  })
  for(const s of sides){
   sheet(paint,124,23,(u,v)=>cap(d,s,u,v))
  }
 }
 function band(m,d,u0,u1,h0,h1,depth=.009,n=48){
  sheet(m,n,4,(u,v)=>{
   const t=lerp(u0,u1,u)
   const y=lerp(typeof h0==='function'?h0(t):h0,typeof h1==='function'?h1(t):h1,v)
   return fascia(d,t,y,depth)
  })
 }
 // Single continuous signature lamp plus stacked outer headlamps.
 const ledY=u=>.637+.081*u*u
 const lamp=(off)=>u=>ledY(u)+off
 band(black,-1,-.735,.735,lamp(-.016),lamp(.066),.005,88)
 band(lens,-1,-.721,.721,lamp(-.005),lamp(.057),.009,88)
 band(led,-1,-.697,.697,lamp(-.007),lamp(.009),.014,88)
 band(silver,-1,-.525,.525,lamp(.044),lamp(.049),.013)
 for(const s of sides){
  for(const x of [.167,.503]){
   const p=fascia(-1,s*x,.474,.003)
   const ring=add(seam,new T.TorusGeometry(.012,.0018,6,24),...p)
   ring.rotation.y=-s*x*.86
  }
  for(let i=0;i<6;i++){
   const t=s*(.089+i*.062)
   band(trim,-1,t,t+s*.005,.204,.326,.022,2)
  }
 }
 for(const s of sides){
  // Short tapered separate upper beams follow the two-storey light graphics.
  sheet(black,22,3,(u,v)=>{
   const t=lerp(.439,.711,u)+v*.048
   return fascia(-1,s*t,ledY(t)+.071+v*.039,.009)
  })
  for(let i=0;i<3;i++){
   const u=.493+i*.065
   band(i===2?led:silver,-1,s*u,s*(u+.056),lamp(.079),lamp(.098),.017,8)
   band(i===2?led:silver,-1,s*(u-.049),s*(u+.008),lamp(.021),lamp(.044),.017,8)
  }
  const limit=2/PI*Math.asin(roof(F,.9)[0]/half(F,.56))
  piping(seam,.0028,24,v=>cap(-1,s,lerp(.456,limit,v),v))
 }
 band(black,-1,-.674,.674,u=>.326+.055*u*u,u=>.361+.042*u*u,.008)
 sheet(black,55,6,(u,v)=>fascia(-1,(u*2-1)*lerp(.51,.394,v),lerp(.197,.363,v),.013))
 for(let i=0;i<4;i++){
  const y=.215+.035*i
  band(diffuser,-1,-.464+i*.023,.464-i*.023,y,y+.009,.019)
 }
 band(black,-1,-1,1,.175,u=>.233-.047*u**4,.014,96)
 band(silver,-1,-.894,.894,.194,.199,.019,70)
 // Boot spoiler, inset tail bar, inset channel, brake light cells and diffuser.
 const tailY=u=>.892+.006*cos(PI*u)
 const taillamp=h=>u=>tailY(u)+h
 band(black,1,-.91,.91,taillamp(-.031),u=>tailY(u)+.074-.098*smooth((abs(u)-.72)/.207),.008,96)
 band(darkRed,1,-.828,.828,taillamp(-.021),taillamp(.063),.013,80)
 band(lens,1,-.718,.718,taillamp(-.011),taillamp(.044),.016,80)
 band(tail,1,-.777,.777,taillamp(.048),taillamp(.058),.022,80)
 band(tail,1,-.72,.72,taillamp(-.018),taillamp(-.007),.022,80)
 band(black,1,-.051,.051,.883,.952,.026)
 for(const s of sides){
  band(tail,1,s*.436,s*.685,taillamp(.004),taillamp(.038),.022)
  band(lens,1,s*.472,s*.634,taillamp(.016),taillamp(.027),.026)
  for(let i=0;i<22;i++){
   const u=.06+i*.0166
   band(tail,1,s*u,s*(u+.005),taillamp(-.004),taillamp(.006),.022,2)
  }
  piping(seam,.0035,26,u=>fascia(1,s*(.451-.082*smooth((u-.53)/.47)),lerp(1.023,.62,u),.006))
  piping(seam,.003,30,u=>fascia(1,s*u*.372,.62-.008*sin(u*PI),.005))
  sheet(darkRed,6,18,(u,v)=>fascia(1,s*(.675-.085*v+.029*u*sin(v*2.65)),.397+.251*v,.011))
 }
 band(black,1,-1,1,.174,u=>.343-.112*abs(u)**3,.009,94)
 band(silver,1,-.846,.846,u=>.351-.112*abs(u)**3,u=>.361-.112*abs(u)**3,.017,88)
 band(black,1,-.275,.275,.585,.61,.015,35)
 for(let i=-3;i<=3;i++)box(diffuser,i*.168,.219,2.412,.012,.084,.094)
 for(const s of sides){
  band(diffuser,1,s*.024,s*.603,.198,.304,.021)
  band(silver,1,s*.206,s*.526,.289,.296,.028)
  for(let i=0;i<2;i++)band(black,1,s*.068,s*.543,.212+i*.044,.234+i*.044,.03)
 }
 for(const d of sides){
  const m=d<0?led:tail,y=d<0?.666:.918
  const z=fascia(d,0,y,.026)[2]
  for(const s of sides)box(m,s*.046,y,z,.009,.053,.009).rotation.z=.092
  add(m,new T.TorusGeometry(.023,.0059,9,44),0,y,z)
 }
 const moving=parts({car,mat,box,oval,add,line,trim,black,paint,rim,rubber,hubs,sides})

 // Bake the static panels by material. Keep the movable hubs and wheel separate.
 function batch(parent){
  const groups=new Map()
  for(const o of [...parent.children]){
   if(!o.isMesh||o.material.map)continue
   o.updateMatrix()
   const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
   g.deleteAttribute('uv');g.applyMatrix4(o.matrix)
   if(!groups.has(o.material))groups.set(o.material,[])
   groups.get(o.material).push(g)
   parent.remove(o)
  }
  for(const [m,list] of groups)add(m,mergeGeometries(list),0,0,0,parent)
 }
 for(const p of [shell,...moving.batches])batch(p)
 const cyan=new T.MeshBasicMaterial({color:0x62eaff,transparent:true,opacity:.22,depthWrite:false,side:T.DoubleSide})
 const panels=[]
 for(const o of shell.children){
  const attr=o.geometry.attributes.position
  panels.push({attr,base:attr.array.slice()})
  if([glass,black,paint,rubber].includes(o.material))ghost.add(new T.Mesh(o.geometry.clone(),cyan))
 }
 for(const s of sides)for(const z of hubs)oval(cyan,s*.824,.353,z,.135,.35,.35,ghost)
 function dent(side=0,force=0){
  for(const {attr,base} of panels){
   if(!side)attr.array.set(base)
   else for(let i=0;i<base.length;i+=3){
    const x=base[i],y=base[i+1],z=base[i+2]
    const k=min(1,max(0,side*x+.32))*min(1,max(0,(-z-.5)*.62))*min(1,force/17)
    attr.array[i]-=side*k*(.18+.036*cos(33*y))
    attr.array[i+1]+=k*(.07*cos(13*z)+.116*y)
    attr.array[i+2]+=k*(.38+.075*sin(28*x))
   }
   attr.needsUpdate=true
  }
 }
 return {car,ghost,dent,paint,lod(mode){
   glass.visible=mode===0
   moving.interior.visible=mode!==1;moving.chairs.visible=mode===0
  },
  update(v,steer,brake,dt,lift,spin){
   moving.update(v,steer,dt,spin)
   tail.emissiveIntensity=brake?4.2:1.25
  }}
}
