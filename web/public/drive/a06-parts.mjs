import {addShadow} from './contact-shadow.mjs?v=30'
import * as T from 'three'

export function parts({car,mat,box,oval,add,line,trim,black,rim,rubber,hubs,sides}){
 const {PI,sin,cos}=Math,axles=[],batches=[]
 const interior=new T.Group(),steering=new T.Group(),chairs=new T.Group()
 car.add(chairs);batches.push(chairs)
 car.add(interior);interior.add(steering)
 batches.push(interior,steering)
 const brake=mat(0xf35710,.36,.31),metal=mat(0x626570,.81,.42),ivory=mat(0xdfdcd0,.04,.61)
 const circle=(m,parent,r,thick,x,y,z)=>{
  const t=add(m,new T.CylinderGeometry(r,r,thick,48),x,y,z,parent);t.rotation.z=PI/2;return t
 }
 for(const s of sides)for(const z of hubs){
  const yaw=new T.Group(),wheel=new T.Group()
  car.add(yaw);yaw.add(wheel);batches.push(wheel)
  yaw.position.set(s*.808,.351,z)
  axles.push({yaw,wheel,front:z<0})
  circle(rubber,wheel,.351,.215,0,0,0)
  for(let d=-2;d<3;d++)add(trim,new T.TorusGeometry(.351,.0024,5,64),d*.039,0,0,wheel).rotation.y=PI/2
  for(const sign of sides){
   for(const [r,t,off,m] of [[.316,.036,.092,rubber],[.268,.009,.116,rim],[.285,.005,.114,rubber]]){
    add(m,new T.TorusGeometry(r,t,8,48),sign*off,0,0,wheel).rotation.y=PI/2
   }
  }
  circle(black,wheel,.269,.016,s*.11,0,0)
  circle(metal,wheel,.215,.008,s*.119,0,0)
  box(brake,s*.123,0,.149,.027,.223,.088,yaw)
  circle(trim,wheel,.087,.031,s*.136,0,0)
  for(let j=0;j<5;j++){
   const a=j*PI*2/5
   const p=(r,d,x)=>[s*x,r*cos(a+d),r*sin(a+d)]
   for(const b of [-1,1]){
    const q=[p(.045,.064*b,.142),p(.131,.126*b,.149),p(.207,.321*b,.145),p(.267,.325*b,.131)]
    for(let i=0;i<3;i++){
     const a=new T.Vector3(...q[i]),c=new T.Vector3(...q[i+1]),centre=a.clone().lerp(c,.5)
     const o=box(trim,centre.x,centre.y,centre.z,.029,i===2?.038:.043,a.distanceTo(c)+.008,wheel)
     o.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),c.clone().sub(a).normalize())
     const edge=box(rim,centre.x+s*.015,centre.y,centre.z,.004,.016,a.distanceTo(c)+.004,wheel)
     edge.quaternion.copy(o.quaternion)
    }
   }
   circle(rim,wheel,.009,.018,...p(.052,0,.155))
  }
  circle(rim,wheel,.035,.012,s*.154,0,0)
  circle(black,wheel,.029,.014,s*.156,0,0)
 }
 // Centre console, two-tone dash and steering wheel.
 box(trim,0,.323,-.025,1.65,.184,2.92,interior)
 box(black,0,.422,-.319,1.58,.035,1.068,interior)
 box(trim,0,.781,-.903,1.702,.21,.591,interior)
 box(ivory,0,.754,-.613,1.646,.149,.065,interior)
 box(black,0,.835,-.598,1.67,.017,.052,interior)
 box(trim,0,.657,-.005,.235,.141,1.2,interior)
 for(const s of sides){
  box(trim,s*.817,.678,.07,.07,.417,1.974,interior)
  box(ivory,s*.785,.733,.07,.055,.152,1.968,interior)
 }
 // Sewn bolsters with a recessed cushion and integrated head restraint.
 const stitch=mat(0x9c9080,.13,.66),leather=mat(0xcfc9bc,.06,.59)
 const curve=t=>Math.sign(t)*Math.abs(t)**.49
 function pad(parent,m,x,y,z,w,h,d,rake=0){
  const v=[],ix=[],segs=28,rows=18
  for(let j=0;j<=rows;j++){
   const u=(j/rows-.5)*PI,l=curve(sin(u)),b=curve(cos(u))
   for(let i=0;i<segs;i++){
    const a=i*2*PI/segs,k=j*segs+i,q=j*segs+(i+1)%segs
    v.push(x+w*b*curve(cos(a)),y+h*l,z+d*b*curve(sin(a))+rake*l)
    if(j)ix.push(k-segs,k,q-segs,q-segs,k,q)
   }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geom.setIndex(ix);geom.computeVertexNormals();add(m,geom,0,0,0,parent)
 }
 for(const s of sides)for(const z of [.095,1.102]){
  const x=s*.389
  pad(chairs,trim,x,.413,z-.193,.269,.066,.225)
  pad(chairs,leather,x,.531,z-.206,.26,.077,.257,-.023)
  pad(chairs,trim,x,.832,z+.091,.257,.312,.069,.097)
  pad(chairs,ivory,x,.854,z+.015,.237,.295,.064,.104)
  for(const d of sides){
   pad(chairs,ivory,x+d*.217,.56,z-.215,.049,.078,.239,-.01)
   pad(chairs,leather,x+d*.203,.814,z-.019,.063,.238,.085,.083)
   line(stitch,.0027,[[x+d*.155,.644,z-.139],[x+d*.151,.844,z-.065],[x+d*.155,1.071,z+.023]],12,chairs)
   box(rim,x+d*.074,1.14,z+.122,.014,.12,.014,chairs)
  }
  pad(chairs,leather,x,1.216,z+.125,.155,.105,.078,.022)
  pad(chairs,ivory,x,1.217,z+.088,.147,.094,.063,.024)
  for(let k=0;k<4;k++)line(stitch,.002,[[-.134+x,.612,z-.39+.064*k],[x,.609,z-.39+.064*k],[.134+x,.612,z-.39+.064*k]],8,chairs)
 }
 pad(interior,leather,0,.658,.181,.131,.078,.263)
 pad(interior,black,0,.737,-.273,.112,.011,.183)
 line(rim,.004,[[-.696,.808,-.581],[0,.818,-.572],[.696,.808,-.581]],15,interior)
 steering.position.set(-.34,.878,-.427)
 add(trim,new T.TorusGeometry(.176,.019,9,36),0,0,0,steering)
 add(ivory,new T.TorusGeometry(.162,.009,7,36),0,0,.009,steering)
 oval(ivory,0,0,0,.094,.056,.043,steering)
 for(const s of sides){
  box(ivory,s*.107,0,0,.115,.037,.028,steering)
  line(rim,.011,[[s*.066,-.022,.016],[s*.055,-.114,.003],[s*.074,-.146,.006]],7,steering)
  box(black,.019*s,0,.045,.004,.028,.003,steering)
 }
 add(black,new T.TorusGeometry(.012,.002,5,20),0,0,.045,steering)
 function texture(w,h,paint){
  const cv=document.createElement('canvas');cv.width=w;cv.height=h
  paint(cv.getContext('2d'))
  const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t
 }
 const panelTex=texture(512,298,c=>{
  const sky=c.createLinearGradient(0,0,0,298);sky.addColorStop(0,'#85c6f0');sky.addColorStop(.6,'#476880');sky.addColorStop(1,'#122436')
  c.fillStyle=sky;c.fillRect(0,0,512,298)
  c.fillStyle='#164164';c.beginPath();c.moveTo(0,180)
  for(let i=0;i<=512;i++)c.lineTo(i,156+17*sin(i*.017)+5*cos(i*.06))
  c.lineTo(512,240);c.lineTo(0,240);c.fill()
  c.fillStyle='#effaff';c.font='bold 26px Manrope,sans-serif';c.fillText('ПРИМОРЬЕ',31,49)
  c.font='19px Manrope,sans-serif';c.fillText('Вдоль залива',31,76)
  c.fillText('22°',34,273);c.fillText('A06',428,273)
  c.strokeStyle='#7ce8ff';c.lineWidth=6;c.beginPath();c.moveTo(236,240);c.bezierCurveTo(107,166,423,156,392,69);c.stroke()
  c.fillStyle='#fff';c.beginPath();c.arc(392,69,9,0,PI*2);c.fill()
 })
 box(black,0,.858,-.54,.368,.22,.026,interior)
 add(new T.MeshBasicMaterial({map:panelTex}),new T.PlaneGeometry(.351,.202),0,.859,-.525,interior)
 const plate=texture(1024,252,c=>{c.scale(2,2)
  c.fillStyle='#0d1a2b';c.fillRect(0,0,512,126);c.fillStyle='white';c.font='900 79px Manrope,sans-serif';c.textAlign='center';c.fillText('avtovozom',256,90)
 })
 for(const s of sides){
  const y=s===1?.487:.431
  box(trim,0,y,s*(s>0?2.352:2.43),.498,.132,.038,interior)
  add(new T.MeshBasicMaterial({map:plate}),new T.PlaneGeometry(.49,.12),0,y,s*(s>0?2.373:2.453),interior).rotation.y=s<0?PI:0
 }
 addShadow(car)
 return {interior,chairs,batches,update(v,steer,dt,spin=0){
  steering.rotation.z=-steer*1.11
  for(const {yaw,wheel,front} of axles){wheel.rotation.x-=(v-(front?spin*15:0))*dt/.351;if(front)yaw.rotation.y=-steer*.305}
 }}
}
