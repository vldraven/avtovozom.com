// One event per transition. No animation-frame traffic across the native bridge.
export function raceFeedback(send){
 let gear=1,sliding=false,finished=false,last=-Infinity,lastContact=-Infinity,braking=false
 function pulse(event,clock,delay=.12){
  if(!send||clock-last<delay)return
  last=clock
  try{send(event)}catch{/* Feedback is optional. */}
 }
 return {
  start(g,t){gear=g.gear;sliding=finished=braking=false;last=lastContact=-Infinity;pulse('launch',t)},
  step(g,t,electric){
   if(!send||finished)return
   const hit=g.hits.reduce((prior,h)=>!prior||h.force>prior.force?h:prior,null)
   const drift=Math.abs(g.slip)
   const enter=!sliding&&g.linger>.68&&drift>.19&&g.v>5
   if(enter)sliding=true
   if(g.linger<.25||drift<.08)sliding=false
   if(g.stop==='finish'){finished=true;pulse('finish',t,0)}
   else if(hit){
    if(t-lastContact>=.13){
     pulse(hit.harsh?'crash':hit.scrape||hit.kind==='sign'?'bump':'contact',t,0)
     lastContact=t
    }
   }
   else if(g.thump>.2)pulse(g.landing?'landing':'bump',t,.25)
   else if(enter)pulse('slide',t,.35)
   else if(!electric&&g.gear>gear&&g.v>5&&!g.reverse)pulse('shift',t,.32)
   else if(g.brake&&!braking&&g.v>10)pulse('brake',t,.22)
   braking=!!g.brake
   gear=g.gear
  }
 }
}

export function deviceFeedback(){
 const bridge=window.webkit?.messageHandlers?.avDrive
 if(bridge)return raceFeedback(event=>{if(window.avDriveApp?.feedback!==false)bridge.postMessage(event)})
 if(navigator.vibrate&&new URLSearchParams(location.search).get('app')==='android'&&
    !matchMedia('(prefers-reduced-motion: reduce)').matches){
  const ms={launch:24,shift:8,slide:15,bump:12,landing:27,contact:30,crash:52,finish:[20,55,30]}
  return raceFeedback(event=>navigator.vibrate(ms[event]))
 }
 return raceFeedback(null)
}
