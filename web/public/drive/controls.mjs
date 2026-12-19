// Each finger, mouse button or key owns its command until released or cancelled.
export function bindings(onChange = () => {}) {
  const held = new Map()
  const keys = {gas:false,brake:false,left:false,right:false,drift:false}
  function sync(){
    for(const key of Object.keys(keys)){
      const active = [...held.values()].includes(key)
      if(keys[key] === active) continue
      keys[key] = active
      onChange(key,active)
    }
  }
  function set(id,key,active=true){
    if(active && Object.hasOwn(keys,key)) held.set(id,key)
    else held.delete(id)
    sync()
  }
  function reset(){held.clear();sync()}
  return {keys,set,reset}
}

// Sample commands on physics time. A tap can begin and end between two WebGL
// frames. Holding only the latest DOM state would discard that tap altogether.
export function timeline(){
 const pending=[]
 const state={left:false,right:false,gas:false,brake:false,drift:false}
 function push(key,value,at=performance.now()){pending.push({key,value,at})}
 function sample(time){
  while(pending.length&&pending[0].at<=time){
   const entry=pending.shift()
   state[entry.key]=entry.value
  }
  return state
 }
 function clear(){pending.length=0;for(const k of Object.keys(state))state[k]=false}
 return {push,sample,clear}
}

export function bindControls(root,enabled){
  const events=timeline()
  const buttons = [...root.querySelectorAll('button[data-key]')]
  const pads = new Map(buttons.map(btn=>[btn.dataset.key,btn]))
  const {keys,set,reset} = bindings((key,down)=>{
    events.push(key,down)
    const b=pads.get(key)
    b.classList.toggle('down',down)
    b.setAttribute('aria-pressed',String(down))
  })
  const contacts = new Map()
  const group = {left:1,right:1,gas:2,brake:2,drift:2}
  const block = e=>{if(e.cancelable)e.preventDefault()}
  function begin(id,target){
    if(!enabled())return
    const key=target.closest('button[data-key]')?.dataset.key
    if(!pads.has(key))return
    const candidates=buttons.filter(b=>group[b.dataset.key]===group[key])
    const rects=candidates.map(b=>[b.dataset.key,b.getBoundingClientRect()])
    contacts.set(id,{key,rects})
    set(id,key)
  }
  function move(id,x,y){
    const contact=contacts.get(id)
    if(!contact||!enabled())return
    // Crossing the small gap between two adjacent pads keeps the current one pressed.
    const contains=(r,px)=>x>=r.left-px&&x<=r.right+px&&y>=r.top-px&&y<=r.bottom+px
    const hit=contact.rects.find(([,r])=>contains(r,0))
    // A thumb tends to drift on long straights. Keep the accelerator down
    // until lift/cancel or an intentional slide onto the brake.
    const previous=contact.rects.find(([k])=>k===contact.key)
    const sticky=contact.key==='gas' && contains(previous[1],76)
    const next=hit?.[0] || (previous&&(sticky||contains(previous[1],32))?contact.key:null)
    if(next===contact.key)return
    contact.key=next
    set(id,next,!!next)
  }
  function end(id){if(contacts.delete(id))set(id,null,false)}
  function clearKeys(){contacts.clear();reset();events.clear()}

  // Touch events stay on their original targets in WebKit, even when a thumb
  // slides off the button. Consume only touches beginning inside the driving pads.
  const nativeTouch='ontouchstart' in window
  for(const name of ['touchstart','touchmove','touchend','touchcancel']){
    root.addEventListener(name,e=>{
      block(e)
      if(!nativeTouch)return
      for(const t of e.changedTouches){
        const id='t'+t.identifier
        if(name==='touchstart')begin(id,t.target)
        else if(name==='touchmove')move(id,t.clientX,t.clientY)
        else end(id)
      }
      if(name==='touchcancel'||name==='touchend'){
        const live=new Set(Array.from(e.touches,t=>'t'+t.identifier))
        for(const id of contacts.keys())if(id.startsWith('t')&&!live.has(id))end(id)
      }
    },{passive:false})
  }
  root.addEventListener('pointerdown',e=>{
    if(e.button!==0||!enabled())return
    if(e.pointerType==='touch'&&nativeTouch)return
    block(e)
    begin('p'+e.pointerId,e.target)
    // Window up/cancel listeners also cover browsers without pointer capture.
    try{root.setPointerCapture(e.pointerId)}catch{}
  })
  window.addEventListener('pointermove',e=>move('p'+e.pointerId,e.clientX,e.clientY))
  for(const name of ['pointerup','pointercancel','lostpointercapture']){
    window.addEventListener(name,e=>end('p'+e.pointerId),true)
  }
  for(const name of ['contextmenu','selectstart','dragstart','gesturestart','gesturechange']){
    document.addEventListener(name,e=>{if(enabled())block(e)},{capture:true,passive:false})
  }
  return {keys,input:set,clearKeys,sample:events.sample}
}
