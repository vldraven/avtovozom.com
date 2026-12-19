import * as T from 'three'
import {rearView} from './rear-view.mjs?v=30'

// The GLB packs the wheel, badges and dashboard together by material.
// Split only the complete parts inside the volume of the rotating column.
export function m4Cockpit(car,cabin){
 const rotor=new T.Group()
 const axis=new T.Vector3(0,.37,1).normalize()
 rotor.position.set(-.3756,.911,-.352)
 car.add(rotor);cabin.push(rotor)
 const screen=document.createElement('canvas')
 screen.width=960;screen.height=392
 const c=screen.getContext('2d',{alpha:false})
 const tex=new T.CanvasTexture(screen);tex.colorSpace=T.SRGBColorSpace
 const view=rearView(car,matchMedia('(pointer:coarse)').matches)
 const glass=new T.MeshBasicMaterial({map:view.texture,fog:false,side:T.DoubleSide})
 const mirrors=[]
 function addMirror(n,geo){
  const p=geo.attributes.position,idx=geo.index.array
  const glassVerts=[],v=new T.Vector3()
  const center=n===24
  for(let t=0;t<idx.length;t+=3){
   const tri=[]
   for(let j=t;j<t+3;j++){
    v.fromBufferAttribute(p,idx[j])
    const {x,y,z}=v
    if(center){
     if(Math.abs(x)>.128||Math.abs(y-1.222)>.037||Math.abs(z+.356)>.0019)break
    }else if(Math.abs(Math.abs(x)-.949)>.098||Math.abs(y-1.037)>.071||
             Math.abs(z+.476-.336*(Math.abs(x)-.947)+.035*(y-1.03))>.005)break
    tri.push(x,y,z+.001)
   }
   if(tri.length===9)glassVerts.push(...tri)
  }
  if(!glassVerts.length)return
  const g=new T.BufferGeometry(),uv=[]
  for(let j=0;j<glassVerts.length;j+=3){
   const x=glassVerts[j],y=glassVerts[j+1]
   if(center)uv.push(.5-2.9*x,.5+9.8*(y-1.222))
   else uv.push((x<0?.774:.226)-2.44*(x-Math.sign(x)*.949),.5+6.5*(y-1.037))
  }
  g.setAttribute('position',new T.Float32BufferAttribute(glassVerts,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const m=new T.Mesh(g,glass)
  mirrors.push(m);m.visible=false;car.add(m)
 }
 const live={
  draw(g,renderer,scene,clock,inside,slow){
   for(const m of mirrors)m.visible=inside
   view.draw(renderer,scene,clock,inside,slow)
  },
  dispose:view.dispose
 }
 function split(n,geo,mat){
  if(n===11||n===24)addMirror(n,geo)
  // The source grouped the dash speaker with the painted bonnet.
  if(![6,10,11,14,15,19].includes(n))return
  const p=geo.attributes.position,idx=geo.index.array
  const fixed=[],part=[]
  const moving=new Uint8Array(p.count)
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   moving[i]=n===6?Math.abs(x)<.161&&y>.98&&y<1.013&&z>-.827&&z<-.651:n===15?x<-.213&&z<-.587&&y>.844:
    x>-.574&&x<-.176&&y>.72&&y<1.104&&z<-.24&&z+.37*(y-.911)>-.425
  }
  for(let i=0;i<idx.length;i+=3){
   const a=idx[i],b=idx[i+1],d=idx[i+2]
   const out=moving[a]+moving[b]+moving[d]>=2?part:fixed
   out.push(a,b,d)
  }
  if(!part.length)return
  geo.setIndex(fixed)
  const g=new T.BufferGeometry()
  g.attributes={...geo.attributes};g.setIndex(part)
  if(n===6){
   const grille=new T.Mesh(g,new T.MeshStandardMaterial({color:0x20232a,roughness:.81,side:T.DoubleSide}))
   car.add(grille);cabin.push(grille)
  }else if(n===15){
   const uv=new T.BufferAttribute(new Float32Array(p.count*2),2)
   for(const i of part)uv.setXY(i,(p.getX(i)+.55)/.35,(p.getY(i)-.854)/.145)
   g.setAttribute('uv',uv)
   const face=new T.Mesh(g,new T.MeshBasicMaterial({map:tex,toneMapped:false,side:T.DoubleSide}))
   car.add(face);cabin.push(face)
  }else{
   const wheel=new T.Mesh(g,mat)
   wheel.position.copy(rotor.position).negate()
   rotor.add(wheel)
  }
 }
 let last=''
 function dials(g){
  if(!rotor.visible)return
  const speed=Math.round(g.v*3.6),rpm=Math.round(g.rpm/100)
  const gear=g.reverse?'R':'D'+g.gear
  const key=speed+'/'+rpm+'/'+gear
  if(key===last)return
  last=key
  c.fillStyle='#080c11';c.fillRect(0,0,960,392)
  c.textAlign='center';c.lineCap='round'
  function label(x,y,text,size,color='#fff'){
   c.fillStyle=color;c.font='800 '+size+'px Manrope, sans-serif';c.fillText(text,x,y)
  }
  function dial(x,v,tint){
   const arc=(r,frac,color,w)=>{
    c.strokeStyle=color;c.lineWidth=w;c.beginPath()
    c.arc(x,217,r,.78*Math.PI,(.78+frac*1.44)*Math.PI);c.stroke()
   }
   arc(134,1,'#45515a',7);arc(134,v,tint,12)
   c.save();c.translate(x,217);c.rotate(.78*Math.PI)
   for(let i=0;i<=32;i++){
    c.fillStyle=i%4===0?'#e1eafa':'#798289'
    c.fillRect(106,i%4===0?-3:-2,i%4===0?16:8,5)
    c.rotate(1.44*Math.PI/32)
   }
   c.restore()
  }
  dial(225,speed/300,'#54bdff');dial(735,rpm/80,'#ff5037')
  label(225,235,gear,70)
  label(735,235,(rpm*.1).toFixed(1),62)
  label(735,278,'×1000',28,'#c1cbd5')
  label(480,213,speed,124)
  label(480,264,'КМ/Ч',32,'#bbcce3')
  tex.needsUpdate=true
 }
 return {split,dials,live,turn(steer){rotor.quaternion.setFromAxisAngle(axis,-steer*1.31)},rotor}
}
