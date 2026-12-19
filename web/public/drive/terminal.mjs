import {tractor} from './tractor.mjs?v=30'
import * as T from 'three'
import {mergeGeometries} from './lib/utils/BufferGeometryUtils.js'
import {at,L,deckHeight} from './drive.mjs?v=30'
export function terminal(scene){
 const truck=new T.Group(),origin=at(L)
 truck.position.copy(origin);truck.rotation.y=-origin.a;scene.add(truck)
 const red=0xfe3217,steel=0x8494a0,paint=0x097bb8,white=0xeff5fa,black=0x101821,yellow=0xffc130
 const batches=new Map()
 function place(c,g,x,y,s,tilt=0,axis=0){
  g.rotateZ(axis);g.rotateX(tilt);g.translate(x,y,-s)
  if(!batches.has(c))batches.set(c,[])
  batches.get(c).push(g)
 }
 const block=(c,x,y,s,w,h,d,tilt)=>place(c,new T.BoxGeometry(w,h,d),x,y,s,tilt)
 function sign(txt,x,y,s,w,h,cab=false){
  const cv=document.createElement('canvas');cv.width=1024;cv.height=Math.round(1024*h/w)
  const pen=cv.getContext('2d');pen.fillStyle=cab?'#07679a':'#062439';pen.fillRect(0,0,1024,cv.height)
  pen.textAlign='center';pen.fillStyle='white';pen.font='800 '+(cab?124:89)+'px Manrope,sans-serif';pen.fillText(txt,512,cv.height*.65,950)
  pen.fillStyle='#6fe2ff';pen.fillRect(0,cv.height-14,1024,8)
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const panel=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}))
  panel.position.set(x,y,-s);truck.add(panel)
 }
 // A rigid two-deck carrier. Wheel tracks are pitched to the same profile
 // that supports the player's axles during the last ten metres.
 block(black,0,.575,3.45,1.44,.29,12.1)
 block(steel,0,.79,3.26,2.57,.18,12.48)
 const pad=document.createElement('canvas');pad.width=128;pad.height=512
 const brush=pad.getContext('2d')
 const opacity=brush.createRadialGradient(0,0,0,0,0,1)
 opacity.addColorStop(0,'#030910eb');opacity.addColorStop(.58,'#01030996');opacity.addColorStop(1,'#01030900')
 brush.translate(64,256);brush.scale(64,256);brush.fillStyle=opacity;brush.fillRect(-1,-1,2,2)
 const ao=new T.Mesh(new T.PlaneGeometry(4.65,21),new T.MeshBasicMaterial({map:new T.CanvasTexture(pad),transparent:true,depthWrite:false}))
 ao.position.set(0,.035,-5);ao.rotation.x=-Math.PI/2;truck.add(ao)
 for(const side of [-1,1]){
  const sx=side*.809,tilt=Math.atan(.935/7)
  block(steel,sx,.416,-6.5,.834,.101,7.066,tilt)
  block(black,sx,.88,3.11,.835,.109,12.22)
  for(let i=0;i<31;i++){
   const a=-9.97+.23*i
   block(i%7?0x425160:yellow,sx,deckHeight(L+a)+.008,a,.707,.017,.08,tilt)
  }
  for(const x of [sx-.4,sx+.4])block(yellow,x,.491,-6.5,.047,.077,7.055,tilt)
  block(paint,1.275*side,.873,3.26,.106,.27,12.48)
  for(let i=0;i<21;i++)block(i%2?white:red,side*1.331,.893,-2.69+i*.579,.02,.066,.51)
  for(const a of [-2.73,2.84,8.85]){
   block(paint,side*1.299,1.99,a,.115,2.34,.136)
   block(white,side*1.298,1.97,a-.081,.065,2.19,.03)
   block(paint,side*1.302,1.99,a+(a<0?-.34:.42),.086,2.30,.086,a<0?-.298:.36)
   for(const y of [1.07,2.91])block(red,side*1.3,y,a-.098,.111,.143,.055)
  }
  for(let j=0;j<3;j++)block(j===2?yellow:red,side*(.62+j*.207),.703,-3.068,.165,.11,.036)
  block(steel,side*.788,3.13,3.21,.895,.113,12.6)
  block(paint,side*1.26,3.161,3.21,.137,.24,12.6)
  block(steel,side*1.26,3.542,3.21,.052,.05,12.6)
  for(let i=0;i<8;i++)block(steel,side*1.26,3.4,-2.8+i*1.74,.04,.37,.05)
 }
 block(paint,0,3.10,-2.98,2.68,.27,.148)
 block(yellow,0,3.235,-3.04,2.69,.054,.067)
 for(let i=0;i<11;i++)block(black,-1.279+i*.244,3.24,-3.083,.126,.063,.028)
 sign('ПОГРУЗКА',0,3.64,-3.155,3.85,.732)
 for(let i=0;i<7;i++){
  const a=-12-3.9*i
  for(const side of [-1,1]){
   const x=side*(1.86+i*.515)
   block(black,x,.046,a,.495,.082,.495)
   place(0xff5b19,new T.CylinderGeometry(.047,.185,.604,14),x,.38,a)
   place(white,new T.CylinderGeometry(.082,.112,.125,14),x,.48,a)
   block(yellow,x-side*.38,.026,a,.114,.009,2.99)
  }
 }
 for(const [c,list] of batches){
  const mat=new T.MeshStandardMaterial({color:c,metalness:c===steel?.54:.1,roughness:c===black?.73:.39})
  if(c===red||c===yellow){mat.emissive.set(c);mat.emissiveIntensity=c===red?1.6:.37}
  const body=new T.Mesh(mergeGeometries(list),mat)
  body.castShadow=body.receiveShadow=true;truck.add(body)
 }
 truck.add(tractor())
 truck.visible=false
 return truck
}
