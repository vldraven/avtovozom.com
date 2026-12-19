import {hump} from './suspension.mjs?v=30'
import {at,clamp,L} from './drive.mjs?v=30'

// A moving, heading-up chart of the same spline the wheels follow.
export function navigatorChart(canvas){
 canvas.width=canvas.height=324
 const ctx=canvas.getContext('2d')
 const wake=ctx.createLinearGradient(0,324,0,192)
 wake.addColorStop(0,'#198bdb');wake.addColorStop(1,'#80f6ff')
 const arc=ctx.createConicGradient?.(-Math.PI/2,162,162)??ctx.createLinearGradient(0,0,324,324)
 arc.addColorStop(0,'#149cec');arc.addColorStop(.6,'#37d3ff');arc.addColorStop(1,'#a1ffff')
 const {cos,sin,PI}=Math
 let last=-999,side=0,angle=0,rev=false,prior
 function shape(path,fill){
  ctx.beginPath()
  for(const [x,y] of path)ctx.lineTo(x,y)
  ctx.closePath();ctx.fillStyle=fill;ctx.fill()
 }
 return g=>{
  if(g===prior&&!g.city&&Math.abs(g.yaw+(g.twist||0)-angle)<.015&&rev===g.reverse&&g.s>0&&(g.s<L||last>=L)&&Math.abs(g.s-last)<.55&&Math.abs(g.l-side)<.1)return
  last=g.s;side=g.l;angle=g.yaw+(g.twist||0);rev=g.reverse;prior=g
  const p=at(g.s,g.l),a=p.a
  // Zoom in gently on an excursion so the car doesn't hide the route.
  const out=clamp((Math.abs(g.l)-5.7)/8,0,1)
  const scale=g.city?2.44:clamp(1.34-g.v*.006,.87,1.34)+1.72*out*out*(3-2*out)
  const xy=(s,l)=>{
   const q=at(s,l),x=q.x-p.x,z=q.z-p.z
   return [162+(x*cos(a)+z*sin(a))*scale,200+(z*cos(a)-x*sin(a))*scale]
  }
  const coast=[],road=[],future=[],past=[],left=[],right=[],divider=[],exit=[]
  // In traffic mode the chart shows ~130 m. Sample only the nearby road.
  const from=g.city?-84:-192,to=g.city?120:320
  for(let i=from;i<=to;i+=4){
   const s=g.s+i
   const shore=-39-5*sin(s*.055)-4*cos(s*.021)-2*cos(s*.145)
   const bay=Math.max(0,Math.min(1,(s-858)/88,(1341-s)/93))
   coast.push(xy(s,shore+bay*375))
   if(s<=L){
    const pt=xy(s,0)
    road.push(pt)
    if(g.city){
     left.push(xy(s,-5.58));right.push(xy(s,5.58))
     if(g.oncoming)divider.push(xy(s,-1.81))
     if(s>=3360&&s<3496)exit.push(xy(s,20*clamp((s-3360)/124,0,1)**2))
    }
    if(i>=0)future.push(pt)
    if(i<=0&&s>=0)past.push(pt)
   }
  }
  ctx.clearRect(0,0,324,324);ctx.save()
  ctx.beginPath();ctx.arc(162,162,155,0,PI*2);ctx.clip()
  ctx.fillStyle='rgba(9,26,33,.78)';ctx.fillRect(0,0,324,324)
  if(!g.gravel)shape([[-300,700],...coast,[-300,-400]],'rgba(17,99,125,.7)')
  ctx.lineJoin=ctx.lineCap='round'
  function line(path,width,color){
   ctx.beginPath();for(const [x,y] of path)ctx.lineTo(x,y)
   ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
  }
  if(!g.gravel)line(coast,2,'#afdeeb85')
  for(let j=1;j<6;j++){
   const ridge=[]
   for(let i=from+2;i<to;i+=7){
    const s=g.s+i
    if(!g.gravel&&s>890&&s<1310)continue
    ridge.push(xy(s,23+j*28+11*cos(s*.054+j*.36)+5*sin(s*.13)))
   }
   line(ridge,1.25,'#bfdfda30')
   if(g.gravel)line(ridge.map(([x,y])=>[324-x,y]),1.25,'#97d58b65')
  }
  if(exit.length>1){
   line(exit,26,'#06131a')
   line(exit,21,'#415968')
  }
  line(road,23,'#00091499')
  line(road,15,'#50616b')
  line(future,8,'#ecf7ff')
  if(past.length>1)line(past,11,wake)
  if(g.gravel){
   for(let j=Math.max(0,Math.floor((g.s-68)/72));j<=(g.s+224)/72;j++){
    const b=hump(j)
    if(!b)continue
    const [x,y]=xy(b.s,b.l)
    shape([[x-9,y+6],[x,y-8],[x+9,y+6]],'#ffb65b')
   }
  }
  if(g.city){
   line(left,1.5,'#b7d3d8a3');line(right,1.5,'#b7d3d8a3')
   if(g.oncoming)line(divider,2,'#f8c968')
   for(const o of g.traffic){
    if(o.s<0||o.s-g.s>90||o.s-g.s< -48||o.s>3495)continue
    const [x,y]=xy(o.s,o.l)
    const r=(o.size?.[2]||4.6)*scale*.49
    ctx.save();ctx.translate(x,y);ctx.rotate(at(o.s).a-a+o.skew+(o.departure||0))
    ctx.fillStyle='#021725';ctx.fillRect(-4,-r-1.25,8,2*r+2.5)
    ctx.fillStyle=o.against?'#ff6655':'#ffcf77';ctx.fillRect(-2.65,-r,5.3,2*r)
    if(o.brake>0||o.hazards>0){
     ctx.fillStyle=o.hazards%.68>.33?'#ffe46a':'#fe3235'
     ctx.fillRect(-3.5,r-2.4,7,3)
    }
    ctx.restore()
   }
  }
  if(L-g.s<239){
   const [x,y]=xy(L,0)
   ctx.fillStyle='white';ctx.fillRect(x-19,y-10,38,20)
   for(let i=0;i<8;i++)if((i+Math.floor(i/4))%2===0){ctx.fillStyle='#0a1c26';ctx.fillRect(x-19+9.5*(i%4),y-10+Math.floor(i/4)*10,9.5,10)}
  }
  ctx.translate(162,200);ctx.rotate(angle);if(g.city)ctx.scale(.55,.55)
  ctx.shadowColor='#00131d';ctx.shadowBlur=7
  shape([[0,-35],[26,25],[0,14],[-26,25]],'#041923')
  shape([[0,-26],[19,18],[0,9],[-19,18]],'#effdff')
  ctx.restore()
  ctx.beginPath();ctx.arc(162,162,155,0,PI*2);ctx.strokeStyle='#d8f6ff80';ctx.lineWidth=2;ctx.stroke()
  const done=clamp(g.s/L,0,1),theta=-PI/2+2*PI*done
  if(done>0){
   ctx.save();ctx.beginPath();ctx.arc(162,162,155,-PI/2,theta)
   ctx.shadowColor='#1676bb';ctx.shadowBlur=6;ctx.lineCap='round';ctx.lineWidth=9
   ctx.strokeStyle=arc;ctx.stroke()
   ctx.beginPath();ctx.arc(162+155*cos(theta),162+155*sin(theta),5.2,0,2*PI)
   ctx.fillStyle='#c3fcff';ctx.fill();ctx.restore()
  }
  const x=162-sin(a)*139,y=162-cos(a)*139
  ctx.fillStyle='#0b2430';ctx.beginPath();ctx.arc(x,y,19,0,PI*2);ctx.fill()
  ctx.fillStyle='#def6ff';ctx.font='800 21px Manrope,sans-serif';ctx.textAlign='center';ctx.fillText('С',x,y+7)
 }
}

export function speedScale(svg){
 const box=document.createElementNS(svg.namespaceURI,'g')
 svg.prepend(box)
 for(let i=0;i<=48;i++){
  const angle=4.819*(i/48-.5),major=i%6===0
  const pos=r=>[100+r*Math.sin(angle),102-r*Math.cos(angle)]
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d','M'+pos(91).join(' ')+' L'+pos(major?80:86).join(' '))
  path.setAttribute('stroke',i>=42?'#ff624c':major?'#fff':'#dbf2fc99')
  path.setAttribute('stroke-width',major?'1.8':'1')
  box.append(path)
  if(major){
   const text=document.createElementNS(svg.namespaceURI,'text'),[x,y]=pos(71)
   text.setAttribute('x',x);text.setAttribute('y',y+4)
   text.setAttribute('text-anchor','middle');text.setAttribute('font-size','10')
   text.setAttribute('font-weight','700');text.setAttribute('fill',i>=42?'#ff8b77':'#fff')
   text.textContent=i/6;box.append(text)
  }
 }
}
