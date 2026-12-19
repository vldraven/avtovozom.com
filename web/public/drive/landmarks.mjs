import * as T from 'three'

// Direction signs share a single aspect ratio, including the tunnel entrance.
export function landmarks(bitmap,box,plane,steel,stone,lit,glass,redraw){
 const labels=[
  ['Центр','CITY CENTRE'],['Морской порт','SEAPORT'],['Терминал','TERMINAL'],
  ['Погрузка','CAR CARRIER'],['Транзит','THROUGH TRAFFIC']
 ]
 function face(i){
  const [title,subtitle]=labels[i]
  const draw=c=>{
   c.save();c.scale(1.5,1.5)
   const bg=c.createLinearGradient(0,0,0,256)
   bg.addColorStop(0,'#2267ac');bg.addColorStop(.54,'#114780');bg.addColorStop(1,'#0a376b')
   c.fillStyle=bg;c.fillRect(0,0,1024,256)
   for(let j=0;j<3;j++){
    const x=210+j*308
    const spot=c.createRadialGradient(x,0,1,x,0,164)
    spot.addColorStop(0,'#b2eeff4a');spot.addColorStop(1,'#beeaff00')
    c.fillStyle=spot;c.fillRect(x-164,0,328,168)
   }
   c.strokeStyle='#f7fbff';c.lineWidth=6;c.beginPath();c.roundRect(9,9,1006,238,15);c.stroke()
   c.fillStyle='#fff';c.textAlign='center';c.font='800 112px Manrope, sans-serif'
   const w=c.measureText(title).width
   if(w>615)c.font='800 '+Math.floor(112*615/w)+'px Manrope, sans-serif'
   c.fillText(title,512,w>615?139:145)
   c.font='700 43px Manrope, sans-serif';c.fillStyle='#d9f0ff';c.fillText(subtitle,512,211)
   c.fillStyle='#fff'
   for(const x of [138,886]){
    c.beginPath();c.moveTo(x,50);c.lineTo(x+55,131);c.lineTo(x+15,114)
    c.lineTo(x+15,202);c.lineTo(x-15,202);c.lineTo(x-15,114);c.lineTo(x-55,131);c.closePath();c.fill()
   }
   c.restore()
  }
  const map=bitmap(1536,384,draw)
  document.fonts?.ready.then(()=>{draw(map.image.getContext('2d'));map.needsUpdate=true;redraw()})
  return new T.MeshBasicMaterial({map,toneMapped:false})
 }
 const panels=labels.map((_,i)=>face(i))
 const shade=new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:bitmap(128,128,c=>{
  const edge=c.createRadialGradient(64,64,5,64,64,64)
  edge.addColorStop(0,'#0e1923bb');edge.addColorStop(.47,'#13181e63');edge.addColorStop(1,'#14182100')
  c.fillStyle=edge;c.fillRect(0,0,128,128)
 })})
 function shadow(put,s,l,w,d){
  put(shade,s,l,.144,w,d,1,0xffffff,true,plane,0,-Math.PI/2)
 }
 // Blade signs are legible when driving along a storefront, not only head-on.
 const cafe=new T.MeshBasicMaterial({toneMapped:false,side:T.DoubleSide,alphaTest:.4,map:bitmap(256,256,c=>{
  for(const [r,color] of [[128,'#292925'],[119,'#cb9a68'],[115,'#203333'],[108,'#fbce93'],[106,'#133234']]){
   c.beginPath();c.arc(128,128,r,0,2*Math.PI);c.fillStyle=color;c.fill()
  }
  c.strokeStyle=c.fillStyle='#ffe0b0';c.lineWidth=8;c.lineCap='round'
  c.beginPath();c.arc(171,130,20,0,Math.PI*2);c.stroke()
  c.beginPath();c.roundRect(73,106,98,60,[2,2,32,32]);c.fill()
  c.beginPath();c.moveTo(69,179);c.lineTo(181,179);c.stroke()
  for(const x of [105,130,155]){
   c.beginPath();c.moveTo(x,88);c.bezierCurveTo(x-11,76,x+12,70,x,58);c.stroke()
  }
 })})
 function coffee(put,s,l,side){
  const x=l-side*13.51
  put(steel,s,x+side*1.02,4.64,3.52,.09,.12)
  for(const d of [-1,1])put(steel,s,x+d*.33,4.48,.05,.36,.06)
  put(cafe,s,x,3.83,1.29,1.29,1,0xffffff,false,plane)
 }
 const clock=new T.MeshBasicMaterial({alphaTest:.45,map:bitmap(384,384,c=>{
  c.translate(192,192)
  for(const [r,col] of [[191,'#28323b'],[178,'#c69755'],[171,'#172631'],[156,'#ffe8ae']]){
   c.fillStyle=col;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
  }
  c.fillStyle='#142534'
  for(let j=0;j<60;j++){
   const w=j%5===0?10:3
   c.fillRect(-w/2,-148,w,w*3.3);c.rotate(Math.PI/30)
  }
  c.rotate(-1.07);c.fillRect(-8,-90,16,112);c.rotate(2.13);c.fillRect(-6,-133,12,148)
 })})
 const stopGlass=new T.MeshStandardMaterial({color:0x648698,transparent:true,opacity:.42,roughness:.18,metalness:.38,depthWrite:false})
 const board=new T.MeshBasicMaterial({map:bitmap(256,448,c=>{
  c.fillStyle='#e3e6df';c.fillRect(0,0,256,448)
  c.fillStyle='#075295';c.fillRect(0,0,256,122)
  c.fillStyle='#f1ffff';c.beginPath();c.roundRect(61,12,134,88,15);c.fill()
  c.fillStyle='#054477';c.fillRect(72,28,112,43);c.fillRect(74,81,13,11);c.fillRect(169,81,13,11)
  for(let j=0;j<3;j++){
   c.strokeStyle=['#1873a4','#d15a33','#108574'][j];c.lineWidth=7
   c.beginPath();c.moveTo(23+j*42,144);c.lineTo(23+j*42,251);c.lineTo(119+j*42,347);c.lineTo(119+j*42,422);c.stroke()
   for(let k=0;k<6;k++){
    c.fillStyle='#16364e';c.fillRect(136,157+k*13,76-k*5,5)
    c.fillStyle='#fff';c.beginPath();c.arc(23+42*j+Math.min(96,Math.max(0,45*k-89)),162+k*45,6,0,2*Math.PI);c.fill();c.stroke()
   }
  }
 })})
 // All parts are instanced with the other street furniture in the current section.
 function gantry(put,s,i){
  const mid=1.8
  for(const x of [-7.1,7.1]){
   put(stone,s,x,.52,.64,1.08,.69,0x7c858b)
   for(const z of [-.27,.27])put(steel,s+z,x,4.45,.18,7.35,.16)
   for(let y=1.2;y<8.1;y+=.84)put(steel,s,x,y,.22,.085,.78)
  }
  for(const y of [6.48,7.86])for(const z of [-.27,.27])put(steel,s+z,0,y,14.55,.145,.16)
  for(let k=0;k<14;k++){
   const x=k-6.5
   put(steel,s,x,7.17,.09,1.71,.1,0xbfc6ca,false,box,0,0,k%2?.61:-.61)
   put(steel,s,x,7.85,.11,.08,.69)
  }
  put(stone,s-.415,mid,7.17,7.58,1.99,.235,0x233443)
  put(steel,s-.537,mid,7.17,7.52,1.94,.063,0xb4baba)
  put(panels[i],s-.59,mid,7.17,7.44,1.86,1,0xffffff,false,plane)
  for(const x of [mid-2.5,mid,mid+2.5]){
   put(steel,s-.66,x,8.49,.074,.076,1.25)
   put(steel,s-.21,x,8.24,.09,.58,.106)
   put(steel,s-1.2,x,8.39,.81,.16,.31)
   put(lit,s-1.19,x,8.29,.73,.044,.26,0xd8f5ff)
  }
 }
 function stop(put,s,side){
  const x=8.47*side
  put(stone,s,x,3.21,2.19,.185,6.26,0x253642)
  put(lit,s,x-.82*side,3.104,.058,.04,5.93,0xfff1d5)
  for(const dz of [-2.92,0,2.92])put(steel,s+dz,x+side*.81,1.63,.13,3.04,.12)
  put(stopGlass,s,x+side*.81,1.69,.045,2.64,5.77)
  put(stopGlass,s-2.87,x,1.69,1.67,2.64,.052)
  put(steel,s-2.95,x,1.78,1.14,1.92,.12)
  put(board,s-3.03,x,1.78,1.03,1.8,1,0xffffff,false,plane)
  for(const dz of [-1.7,1.7])put(steel,s+dz,x,.37,.44,.58,.074)
  for(let k=-2;k<=2;k++)put(stone,s,x+k*.121,.68,.11,.09,4.5,0xb36942)
 }
 function tower(put,s,l,side,h,depth){
  // A limestone clock tower above the corner arcade, with a patinated copper roof.
  const x=l-side*6.54,z=s-depth*.28
  const cream=0xdcccb1
  put(stone,z,x,h*.5+2.3,6.83,h+6,6.9,cream)
  for(const dx of [-2.96,2.96])for(const dz of [-3.22,3.22])
   put(stone,z+dz,x+dx,h*.5+2.9,.5,h+6.6,.63,0xb79976)
  for(const y of [5.1,h-2.04,h+.12,h+5.22,h+5.9])put(stone,z,x,y,7.42,.38,7.42,0xffe7c6)
  for(let y=7.3;y<h-2;y+=3.65)for(const d of [-1,0,1]){
   put(glass,z-3.48,x+d*1.64,y,1.13,2.64,.13,0x92a7b4)
   put(glass,z+d*1.64,x-side*3.48,y,.13,2.64,1.13,0x92a7b4)
  }
  put(clock,z-3.59,x,h+2.68,4.06,4.06,1,0xffffff,false,plane)
  put(clock,z,x-side*3.59,h+2.68,4.06,4.06,1,0xffffff,false,plane,-side*Math.PI/2)
  for(let k=0;k<10;k++)put(stone,z,x,h+6.32+k*.36,7.33-k*.55,.41,7.33-k*.55,0x3d706b)
  put(steel,z,x,h+11.41,.14,4,.14)
  put(lit,z,x,h+13.47,.2,.23,.2,0xff6435)
 }
 return {panels,gantry,stop,tower,shadow,coffee}
}
