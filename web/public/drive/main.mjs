import {urbanAt} from './verge.mjs?v=30'
import {paints,paintByName} from './paints.mjs?v=30'
import {flow} from './traffic.mjs?v=30'
import {district} from './urban.mjs?v=42'
import {frameBudget,pixelRatio,motionSampler} from './frame-budget.mjs?v=2'
import {deviceFeedback} from './feedback.mjs?v=32'
import {projectShadow} from './contact-shadow.mjs?v=30'
import {pilot} from './pilot.mjs?v=34'
import {pose,seatWheels} from './rubber.mjs?v=30'
import {navigatorChart,speedScale} from './cluster.mjs?v=30'
import {rollingReflections} from './clearcoat.mjs?v=30'
import {makeDoor} from './door.mjs?v=34'
import {fleet,available} from './fleet.mjs?v=38'
import {rebound} from './suspension.mjs?v=30'
import {terminal} from './terminal.mjs?v=30'
import {names,setupRequest} from './delivery.mjs?v=34'
import {bindControls} from './controls.mjs?v=30'
import * as T from 'three'
import {rampFit,setLoading,selectRoad,at,L,init,simulate,shoulder,staged,rollingStart,coastFinish,clamp,time,readGhost,ghostPose,replayLink} from './drive.mjs?v=30'
import {world} from './world.mjs?v=41'
import {effects,engine} from './effects.mjs?v=41'
const $=id=>document.getElementById(id), body=document.body
$('reload').onclick=()=>location.reload()
const vec=p=>new T.Vector3(p.x,p.y,p.z)
const {sin,cos,min,max,abs}=Math
async function play(){
 const mobile=matchMedia('(pointer:coarse)').matches,canvas=$('view')
 body.dataset.boot='1'
 $('loadText').textContent='Открываем гараж'
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
 renderer.shadowMap.enabled=true
 renderer.shadowMap.autoUpdate=false
 renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(52,innerWidth/innerHeight,.038,3150)
 const crash=effects(scene),audio=engine(),rider=pilot()
 const coat=rollingReflections(scene,renderer,mobile)
 const cars=fleet(scene,mobile)
 const race=readGhost(location.hash),pref=new URLSearchParams(location.search).get('car')
 const restore=(key,alt)=>{try{return localStorage.getItem(key)||alt}catch{return alt}}
 const save=(key,value)=>{try{localStorage.setItem(key,value)}catch{}}
 let auto=restore('drive-auto',mobile||innerWidth<=760||innerHeight<=540?'on':'off')==='on'
 const params=new URLSearchParams(location.search)
 let steeringAssist=(params.get('assist')||restore('drive-steering-v2','off'))!=='off'
 const toggles=[...document.querySelectorAll('.auto:not(.steeringHelp):not(.loadingHelp):not(#raceFeedback)')]
 const haptics=$('raceFeedback'),app=window.avDriveApp,bridge=window.webkit?.messageHandlers?.avDrive
 function respond(event){if(app?.feedback)bridge?.postMessage(event)}
 if(app&&bridge){
  haptics.hidden=false
  haptics.setAttribute('aria-pressed',String(app.feedback))
  haptics.onclick=()=>{
   app.feedback=!app.feedback
   haptics.setAttribute('aria-pressed',String(app.feedback))
   bridge.postMessage(app.feedback?'feedbackOn':'feedbackOff')
  }
  document.addEventListener('click',e=>{
   if(e.target.closest('button:not(:disabled):not(#raceFeedback):not([data-car]):not([data-key]):not(.stepCar)'))respond('select')
  })
 }
 const loadingButtons=document.querySelectorAll('.loadingHelp')
 let manualLoad=(params.get('dock')||restore('drive-dock','manual'))==='manual'
 function storeChoice(key,value){
  save('drive-'+key,value)
  if(params.has(key)){
   const url=new URL(location.href);url.searchParams.set(key,value)
   history.replaceState(history.state,'',url);params.set(key,value)
  }
 }
 loadingButtons.forEach(b=>b.onclick=()=>{
  manualLoad=!manualLoad
  storeChoice('dock',manualLoad?'manual':'auto')
  setLoading(g,manualLoad)
  assists()
 })
 const steeringButtons=document.querySelectorAll('.steeringHelp')
 function assists(){
  for(const b of loadingButtons)b.setAttribute('aria-pressed',String(manualLoad))
  for(const b of toggles)b.setAttribute('aria-pressed',String(auto))
  for(const b of steeringButtons)b.setAttribute('aria-pressed',String(steeringAssist))
  $('steeringHint').textContent=steeringAssist
   ?'Машина помогает держаться на дороге. Автогаз замедляет её перед поворотами.'
   :'Вы сами выбираете траекторию. Отпустите руль, и машина поедет прямо. Тормозите до поворота даже с автогазом.'
 }
 steeringButtons.forEach(b=>b.onclick=()=>{
  steeringAssist=!steeringAssist
  save('drive-steering-v2',steeringAssist?'on':'off')
  if(manualLap&&steeringAssist&&state==='pause'&&!free){
   manualLap=false
   readRecord()
  }
  if(params.has('assist')){
   const url=new URL(location.href);url.searchParams.delete('assist')
   history.replaceState(history.state,'',url)
   params.delete('assist')
  }
  assists()
 })
 toggles.forEach(b=>b.onclick=()=>{auto=!auto;save('drive-auto',auto?'on':'off');assists()})
 assists()
 let first=restore('drive-received','')!=='yes',free=false,model,car,id
 const requested=available(pref)?pref:race?'m4':restore('drive-car','g20')
 let initial=available(requested)?requested:'g20'
 const progress=(f)=>{const percent=Math.floor(f*100);$('loadBar').value=percent;$('loadText').textContent=(percent>=100?'Готовим ': 'Загружаем ')+names[initial]+(percent<100?' · '+percent+'%':'')}
 const heavy=initial!=='univ'
 $('loadText').textContent='Загружаем '+names[initial]
 const light=$('light')
 const offer=setTimeout(()=>{light.hidden=!heavy},3200)
 const selected=cars.get(initial,progress).catch(()=>null)
 const fallback=new Promise(resolve=>{light.onclick=()=>{cars.cancel();resolve(null)}})
 let dirty=true,captureDue=false
 let highQuality=restore('drive-quality','auto')==='high'
 const compact=()=>mobile&&!highQuality
 const course=world(scene,!mobile,()=>{dirty=true;captureDue=true},compact())
 let vehicle=await Promise.race([selected,fallback])
 clearTimeout(offer);light.hidden=true
 let bootWarning=''
 if(!vehicle){
  if(!heavy)throw Error('Loading '+initial)
  bootWarning='Выберите '+names[initial]+', чтобы загрузить ещё раз'
  initial='univ';$('loadText').textContent='Открываем '+names[initial]
  vehicle=await cars.get(initial)
 }
 const {update,rain,asphalt}=await course,truck=terminal(scene)
 performance.mark('garage-ready')
 const urban=district(scene,()=>{dirty=true},asphalt,compact)
 let mode=race||params.get('mode')==='time'?'time':params.get('mode')==='city'?'city':'load',dirt=params.get('road')==='gravel',tip=0,orbit=0,elevation=0,orbitBack=false,lastHome=0
 const loading=()=>mode!=='time'&&!free
 const offRoad=()=>id==='q3'||id==='tank'||id==='haval'||id==='jetour'
 const rough=()=>mode!=='city'&&offRoad()&&dirt&&loading()
 const settings={}
 function picker(id,key,def){
  const buttons=[...$(id).children]
  const value=params.get(key)||restore('drive-'+key,def)
  settings[key]=buttons.some(b=>b.dataset.choice===value)?value:def
  const sync=()=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.choice===settings[key])))
  buttons.forEach(b=>b.onclick=()=>{
   settings[key]=b.dataset.choice
   storeChoice(key,settings[key]);sync();weather()
   g=fresh();mission();probeReady=false;captureDue=true;dirty=true
  })
  sync()
 }
 picker('flowModes','traffic','city');picker('lights','light','auto');picker('seasons','season','auto')
 let skyTime,autumn
 function weather(){
  const roll=Math.random()
  skyTime=settings.light==='auto'?(roll<.43?'day':roll<.77?'sunset':'night'):settings.light
  autumn=settings.season==='auto'?Math.random()<.42:settings.season==='autumn'
 }
 weather()
 const fresh=()=>{
  const game=init(id,mode==='city'?'city':loading()?'load':'time',rough(),{traffic:settings.traffic,light:skyTime,autumn,manualLoad})
  selectRoad(game.gravel?'taiga':game.city&&!game.highway?'town':'coast')
  const depot=at(L)
  truck.position.copy(depot);truck.rotation.y=-depot.a
  return game
 }
 const views=['Сзади','С капота','Из салона']
 const hasCabin=()=>id==='m4'||id==='tank'||id==='haval'||id==='su7'
 function viewLabel(){
  $('viewName').textContent=views[cam]
  $('viewTip').querySelector('b:last-child').hidden=!hasCabin()
  $('nextView').textContent='Нажмите для смены камеры'
  ;[...$('viewTip').querySelectorAll('b')].forEach((b,i)=>b.classList.toggle('on',i===cam))
 }
 function mission(){
  const load=loading()
  body.dataset.mode=mode
  const city=mode==='city'
  $('flowModes').hidden=!city
  $('surfaces').hidden=city||!offRoad()||!load
  for(const b of document.querySelectorAll('.modes button'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode))
  for(const b of document.querySelectorAll('#surfaces button'))b.setAttribute('aria-pressed',String(rough()===(b.dataset.road==='gravel')))
  $('headline').textContent=city?'Шашки':load?rough()?'Через тайгу':'К автовозу':'Вдоль залива'
  $('mission').textContent=city?(g.highway?'3,6 км · Встречный поток вдоль залива':g.oncoming?'3,6 км · Слева встречная полоса':'3,6 км · Сквозь поток к автовозу'):load?rough()?'3,6 км · Лесной тракт, ущелье и спуск к автовозу':first?'Ваша машина в Китае. За рулём вы. До погрузки 3,6 км.':'3,6 км · Довезите машину до погрузки':race?'Вызов друга · Побейте '+time(race.target):'3,6 км · Заезд на время'
  if(city){
   const game=g,description=$('mission').textContent
   if(!urban.warmed)$('mission').textContent='Готовим трассу…'
   urban.warm(renderer,camera,probe).then(()=>{
    if(g===game&&$('mission').textContent==='Готовим трассу…')$('mission').textContent=description
   })
   urban.prepare().catch(()=>{if(g===game)$('mission').textContent='Поток не загрузился. Нажмите старт для повтора.'})
  }
 }
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 canvas.ondblclick=()=>{if(state!=='home')return;altitude=0;magnification=1;yaw=lift=look=nod=0;zoom=lens=1;angle=garageAngle();dirty=true}
 let swatches=[],currentPaint
 const paintName=()=>currentPaint[0]
 function palette(){
  const root=$('paints'),choices=paints[id]
  swatches=choices.map(([name,tint,finish,code],i)=>{
   const b=document.createElement('button')
   b.type='button';b.setAttribute('aria-label',name)
   b.style.setProperty('--paint',tint);b.dataset.finish=finish
   b.title=name+(code?' · '+code:'')
   b.onclick=()=>{paint(i);save('drive-paint-'+id,name)}
   return b
  })
  root.replaceChildren(...swatches)
  root.style.setProperty('--count',choices.length)
  // A shared garage preview can name a factory paint without overwriting a saved choice.
  const preview=id===pref&&choices.find(([name])=>name===params.get('paint'))
  paint(choices.indexOf(preview||paintByName(id,restore('drive-paint-'+id,''))))
  if(preview)params.delete('paint')
 }
 const refreshOffer=setupRequest(()=>({id,color:paintName()}))
 let reverseView=0
 let g,state='home',clock=0,prev=performance.now(),acc=0,cd=0,angle=2.28,drag=null,notice=0,cam=0,sound=restore('drive-sound','on')==='on',best=0
 const {sample,input,clearKeys}=bindControls($('hands'),()=>state==='run'||state==='count')
 let manualLap=false
 const recordKey=()=>(manualLap?'primorye-manual-':'primorye-v4-')+id
 function readRecord(){
  best=Number(restore(recordKey(),0))||0
  $('record').textContent=g.city?'Шашки  /  До автовоза':loading()?'До автовоза':race?'Друг  '+time(race.target):best?'Рекорд  '+time(best):'Заезд на время'
 }
 let frameNo=0,hudTime=0
 const motion=motionSampler()
 let impactTime=-1,impactX=0,impactZ=0
 const budget=frameBudget(mobile)
 function qualityLabel(){
  $('quality').setAttribute('aria-pressed',String(highQuality))
  $('qualityMode').textContent=highQuality?'Высокое':'Авто'
 }
 qualityLabel()
 $('quality').onclick=()=>{
  highQuality=!highQuality
  save('drive-quality',highQuality?'high':'auto')
  budget.reset(true)
  qualityLabel();resize()
 }
 let drawWidth=0,drawHeight=0
 function resize(){
  if(!innerWidth||!innerHeight)return
  const race=state!=='home'&&state!=='boarding'
  const scale=pixelRatio(mobile,highQuality,race,innerWidth,innerHeight,devicePixelRatio,budget.scale)
  if(drawWidth===innerWidth&&drawHeight===innerHeight&&renderer.getPixelRatio()===scale)return
  budget.reset()
  drawWidth=innerWidth;drawHeight=innerHeight;dirty=true
  camera.aspect=drawWidth/drawHeight;camera.updateProjectionMatrix()
  // Mobile web views may fire both resize and orientationchange. Commit
  // scale and dimensions together so the old aspect never gets reallocated.
  renderer.setDrawingBufferSize(drawWidth,drawHeight,scale)
 }
 resize();window.addEventListener('resize',resize)
 window.addEventListener('orientationchange',()=>setTimeout(()=>{resize();centreChoice()},350))
 const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
 let doorKit=null,inspect=0,opening=0,seat=0,doorSide=-1,rollout=0,finishV=0
 const handle=new T.Vector3()
 // Capture the actual shoulder, light and trees once for showroom reflections.
 // Never render six extra camera views in the driving loop.
 const probe=new T.WebGLCubeRenderTarget(mobile?128:256,{
  type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
  generateMipmaps:true,minFilter:T.LinearMipMapLinearFilter
 })
 const surround=new T.CubeCamera(.25,3100,probe)
 const daylight=scene.environment
 let probeReady=false,settled=0
 function reflect(){
  if(state==='home'&&captureDue&&!inspect&&!drag&&clock>settled){
   captureDue=false;settled=clock+1.5
   const shadow=renderer.shadowMap.enabled
   scene.environment=daylight;car.visible=false;renderer.shadowMap.enabled=false
   surround.position.copy(car.position);surround.position.y+=1.12
   try{surround.update(renderer,scene);probeReady=true}
   finally{renderer.shadowMap.enabled=shadow;car.visible=true}
  }
  const garage=state==='home'&&probeReady
  scene.environment=garage?probe.texture:daylight
  scene.environmentRotation.y=garage?0:2.205
  scene.environmentIntensity=garage?(g.light==='night'?2.25:1.42):g.light==='night'?.26:g.light==='sunset'?.78:1.1
  renderer.toneMappingExposure=state==='home'&&g.light==='night'?1.36:1.02
 }
 const touches=new Map()
 let yaw=0,lift=0,look=0,nod=0,zoom=1,lens=1,altitude=0,magnification=1
 function resetInspect(){yaw=lift=look=nod=0;zoom=lens=1;touches.clear()}
 function zoomBy(factor){
  if(!inspect)magnification=clamp(magnification*factor,.73,2.55)
  else if(inspect===2)lens=clamp(lens*factor,.88,2.45)
  else zoom=clamp(zoom*factor,.43,1.57)
  dirty=true
 }
 canvas.addEventListener('wheel',e=>{
  if(state!=='home'||inspect<0)return
  e.preventDefault();zoomBy(Math.exp(-clamp(e.deltaY,-170,170)*.0019))
 },{passive:false})
 function span(){const [a,b]=touches.values();return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
 function garageAngle(){return id==='m4'?-2.28:-2.41}
 function exitDoor(){
  resetInspect();inspect=0;opening=seat=0;dirty=true;doorKit?.dispose();doorKit=null
  body.classList.remove('inspecting');$('inspect').hidden=true
 }
 function enterDoor(){
  if(!hasCabin()||state!=='home'||inspect||$('go').disabled)return
  resetInspect();doorSide=sin(angle)<0?-1:1
  doorKit=model.openDoor?.(doorSide)??makeDoor(car,id,doorSide)
  inspect=1;dirty=true;drag=null;$('door').hidden=true;$('inspect').hidden=false
  body.classList.add('inspecting');$('inside').textContent='Сесть в салон'
 }
 $('door').onclick=enterDoor
 $('outside').onclick=()=>{inspect=-1;dirty=true;$('inside').textContent='Сесть в салон'}
 $('inside').onclick=()=>{dirty=true;touches.clear();inspect=inspect===2?1:2;$('inside').textContent=inspect===2?'Посмотреть снаружи':'Сесть в салон'}
 function showroom(dt,tall,high,target){
  const k=reduce.matches?1:Math.min(dt,.08)
  if(inspect){
   seat=clamp(seat+k*(inspect===2?1.75:-2.35),0,1)
   opening=clamp(opening+k*(inspect>0?1.5:seat?0:-1.95),0,1)
   if(inspect===-1&&!opening){exitDoor();return}
   const u=smooth(opening),v=smooth(seat)
   doorKit.show(smooth((opening-.13)/.87)*(1-smooth((seat-.32)/.39)))
   const a=yaw+doorSide*(Math.PI/2-(id==='a06'?.05:.245))
   const r=(tall?3.73:id==='m4'?2.54:2.99)*Math.cos(lift)
   const eye=car.localToWorld(new T.Vector3(r*sin(a),Math.max(.27,1.29+high+2.93*sin(lift)),r*cos(a)-.16))
   const focus=clamp((zoom-.72)/.5,0,1)
   const panel=car.localToWorld(new T.Vector3(doorSide*.54*focus,.85+high,id==='a06'?-.24:-.17))
   const driver=car.localToWorld(id==='su7'?new T.Vector3(-.398,1.175,.111):new T.Vector3(-.36,1.12+high,.124))
   const road=car.localToWorld(new T.Vector3(-.34+4*sin(look)*cos(nod),.94+high+4*sin(nod),.155-4*cos(look)*cos(nod)))
   camera.position.lerp(eye,u).lerp(driver,v)
   target.lerp(panel,u).lerp(road,v*v)
   camera.fov+=(clamp((tall?76:54)/zoom,24,92)-camera.fov)*u
   camera.fov+=(78/lens-camera.fov)*v
   if(opening<1||seat>0&&seat<1||inspect===2&&seat<1)dirty=true
  }
 }
 function positionHandle(){
  const side=Math.sign(sin(angle))
  $('door').hidden=!hasCabin()||!!inspect||abs(sin(angle))<.26||!!drag||touches.size>0||altitude>1.1
  if($('door').hidden)return
  const y=id==='tank'?1.108:id==='haval'?1.012:.88,z=id==='a06'?-.16:offRoad()?.05:id==='g20'||id==='su7'?.07:.284
  handle.set(side*.952,y,z);car.localToWorld(handle);handle.project(camera)
  const x=innerWidth*(1+handle.x)/2,h=innerHeight*(1-handle.y)/2
  if(x<12||x>innerWidth-12||h<96||h>innerHeight-60){$('door').hidden=true;return}
  $('door').style.setProperty('--rise',clamp(innerHeight*.14,57,154)+'px')
  $('door').style.left=x+'px';$('door').style.top=h+'px'
  $('door').style.setProperty('--label-x',clamp(x,73,innerWidth-73)-x+'px')
 }
 const feedback=deviceFeedback()
 let pausedIntro=null
 function set(s){dirty=true;
  pausedIntro=s==='pause'&&(state==='count'||state==='boarding')?{state,cd}:null
  if(inspect)exitDoor()
  $('victory').hidden=s!=='rollout'
  const enteringFromIntro=state==='boarding'&&s==='count'
  body.dataset.state=state=s;cd=0;acc=0
  motion.reset()
  budget.reset(s==='home'||s==='count'||s==='end')
  resize()
  if(s!=='run')$('dockGuide').hidden=true
  if(s==='pause'){
   for(const b of loadingButtons)b.hidden=!loading()
   assists()
   $('pauseCar').textContent=names[id]
   $('pauseMode').textContent=g.city?'Шашки  /  Обгонов '+g.passes:loading()?(rough()?'Погрузка  /  Гравий':'Погрузка'):free?'Свободный заезд':'На время  /  '+time(g.t+g.penalty)
   $('pauseZone').textContent=$('zone').textContent
   $('pauseKm').textContent='Осталось '+Math.ceil(L-g.s).toLocaleString('ru-RU')+' м'
   $('pauseProgress').style.width=100*clamp(g.s/L,0,1)+'%'
  }
  if(s==='pause'||s==='end'||s==='home')audio.silence()
  if(s!=='run'&&!enteringFromIntro)clearKeys()
  $('count').textContent=''
  if(s==='home'||s==='count'){
   body.classList.remove('podium','reverse');reverseView=0;rollout=finishV=0
   if(s==='home'||state==='count'&&g?.stop){weather();captureDue=true}
   $('dockGuide').hidden=true
   free=false;g=fresh();model.dent();crash.clear();cam=0;notice=0;$('notice').textContent=''
   touches.clear();orbit=elevation=tip=0;orbitBack=false;drag=null
   $('viewTip').hidden=$('slideHud').hidden=true;body.classList.remove('loaded')
   if(s==='home'){
    altitude=0;magnification=1;angle=garageAngle()
    body.classList.toggle('first',first);centreChoice()
    mission()
   }
  }
  if(s==='count'){
   tip=2.8;viewLabel()
   free=false
   manualLap=!steeringAssist
   readRecord()
   $('count').textContent='3';respond('count');if(sound)audio.beep(false)
  }
 }
 function paint(i){
  currentPaint=paints[id][i];dirty=true;model.paint.color.set(currentPaint[1])
  const black=currentPaint[2]==='black',pearl=currentPaint[2]==='pearl',solid=currentPaint[2]==='solid'
  Object.assign(model.paint,{metalness:solid?.21:pearl?.34:black?.46:.55,roughness:black?.145:solid?.228:.189,clearcoat:1,clearcoatRoughness:black?.044:pearl?.103:.071,envMapIntensity:black?1.51:pearl?1.19:1.28})
  $('finishLabel').textContent=swatches[i].title
  swatches.forEach((x,j)=>x.setAttribute('aria-pressed',String(i===j)))
 }
 const options=[...document.querySelectorAll('[data-car]')]
 const strip=options[0].parentElement
 function neighbour(btn){
  const edge=document.createElement('button')
  edge.type='button';edge.className='neighbour';edge.tabIndex=-1
  edge.textContent=btn.textContent;edge.setAttribute('aria-label',btn.getAttribute('aria-label'))
  edge.onclick=()=>select(btn.dataset.car)
  return edge
 }
 strip.prepend(...options.slice(-2).map(neighbour))
 strip.append(...options.slice(0,2).map(neighbour))
 let targetCar='',settleTimer,scrolling=false,touching=false,highlight=''
 function centreChoice(){
  const btn=options.find(b=>b.dataset.car===(targetCar||id))
  if(btn)strip.scrollLeft=btn.offsetLeft-(strip.clientWidth-btn.offsetWidth)*.5
 }
 function closestOption(){
  const middle=strip.scrollLeft+strip.clientWidth/2
  const distance=b=>abs(b.offsetLeft+b.offsetWidth/2-middle)
  return options.reduce((a,b)=>distance(a)<distance(b)?a:b)
 }
 function settle(){
  if(touching||!scrolling)return
  scrolling=false
  select(closestOption().dataset.car)
 }
 function delayChoice(){
  clearTimeout(settleTimer)
  settleTimer=setTimeout(settle,145)
 }
 strip.addEventListener('touchstart',()=>{touching=true;clearTimeout(settleTimer)},{passive:true})
 for(const name of ['touchend','touchcancel'])strip.addEventListener(name,()=>{
  touching=false
  if(scrolling)delayChoice()
 },{passive:true})
 strip.addEventListener('scroll',()=>{
  if(state!=='home'||!strip.clientWidth||getComputedStyle(strip).scrollSnapType==='none')return
  const next=closestOption().dataset.car
  if(!scrolling&&!touching&&next===(targetCar||id))return
  scrolling=true
  if(targetCar&&next!==targetCar){
   version++;cars.cancel();switchNotice('')
  }
  if(next!==highlight){highlight=next;respond('select')}
  delayChoice()
 },{passive:true})
 for(const [node,step] of [['prevCar',-1],['nextCar',1]]){
  $(node).onclick=()=>{
   const i=options.findIndex(b=>b.dataset.car===(targetCar||id))
   select(options[(options.length+i+step)%options.length].dataset.car)
  }
 }
 window.addEventListener('resize',()=>{touching=scrolling=false;clearTimeout(settleTimer);centreChoice()})
 function choose(next,ready){
  if(inspect)exitDoor()
  const preset=!car||Math.abs(angle-garageAngle())<.001
  if(car){model.ghost.visible=false;scene.remove(car)}
  id=next;if(preset)angle=garageAngle()
  model=ready;car=model.car
  coat.apply(model.paint)
  Object.assign(model.paint,{clearcoat:1,clearcoatRoughness:.064,envMapIntensity:1.27,roughness:id==='tank'?.219:.182})
  model.trim=[]
  car.traverse(o=>{if(o.isMesh&&o.material.isMeshStandardMaterial&&!o.material.transparent){
   o.castShadow=true;o.receiveShadow=true
   if(o.material!==model.paint)model.trim.push(o)
  }})
  model.trimShadows=true
  scene.add(car);crash.bind(car);rider.mount(car,id);model.dent();palette()
  $('handling').textContent=id==='q3'?'Audi  /  Q3':id==='corolla'?'Toyota  /  Corolla':id==='jetour'?'Jetour  /  Dashing':id==='haval'?'Haval  /  Big Dog II':id==='univ'?'Changan  /  UNI-V':id==='g20'?'BMW 3 Series  /  G20':id==='su7'?'Электро  /  Быстрый старт':id==='m4'?'Спорт  /  Дрифт':id==='tank'?'Внедорожник  /  4×4':'Комфорт  /  Плавный ход'
  $('go').dataset.mode=id
  refreshOffer()
  g=fresh();mission()
  options.forEach(b=>b.setAttribute('aria-pressed',String(id===b.dataset.car)))
  centreChoice()
 }
 const pending=$('pending')
 let version=0,messageTimer
 function switchNotice(text,loading=false){
  clearTimeout(messageTimer)
  pending.classList.toggle('modelLoad',!!targetCar&&loading)
  if(!loading){
   targetCar=''
   for(const b of options)b.removeAttribute('aria-busy')
   if(!scrolling)centreChoice()
  }
  pending.hidden=!text
  pending.firstElementChild.textContent=text
  pending.lastElementChild.textContent=loading?'Отмена':'Закрыть'
  $('go').disabled=loading;dirty=true
  if(text&&!loading)messageTimer=setTimeout(()=>switchNotice(''),5500)
 }
 function cancelSelection(){
  clearTimeout(settleTimer);touching=scrolling=false
  version++;cars.cancel();switchNotice('')
 }
 pending.lastElementChild.onclick=cancelSelection
 // The quote and its outgoing message must refer to the visible car.
 // A slow model or traffic request must never take over an open dialog.
 for(const trigger of [$('offer'),$('info')])trigger.addEventListener('click',()=>{
  if(state==='home'&&(targetCar||scrolling||touching||$('go').disabled))cancelSelection()
 },true)
 async function select(next){
  if(state!=='home'||$('quote').open||$('help').open)return
  clearTimeout(settleTimer);scrolling=false
  if(next===targetCar){centreChoice();return}
  const request=++version
  if(next===id){cars.cancel();switchNotice('');return}
  if(highlight!==next)respond('select')
  targetCar=highlight=next
  const option=options.find(b=>b.dataset.car===next)
  for(const b of options)b.removeAttribute('aria-busy')
  option.setAttribute('aria-busy','true')
  option.style.setProperty('--progress','0%')
  centreChoice()
  const label=names[next]
  switchNotice(label,true)
  try{
   const selected=await cars.get(next,p=>{
    if(request!==version)return
    const value=Math.floor(p*100)+'%'
    option.style.setProperty('--progress',value)
    pending.firstElementChild.textContent=p>=1?'Готовим '+label:label+' · '+value
   })
   if(request!==version||!selected||state!=='home')return
   choose(next,selected);save('drive-car',id);switchNotice('')
  }catch(err){if(request===version)switchNotice('Не удалось загрузить '+names[next]+'. Выберите ещё раз.')}
 }
 choose(initial,vehicle);vehicle=null
 if(bootWarning)switchNotice(bootWarning)
 for(const b of document.querySelectorAll('.modes button'))b.onclick=()=>{
  if(mode===b.dataset.mode)return
  if(mode==='city'&&!targetCar&&!pending.hidden){version++;switchNotice('')}
  mode=b.dataset.mode;g=fresh();mission();probeReady=false;captureDue=true;dirty=true
 }
 for(const b of document.querySelectorAll('#surfaces button'))b.onclick=()=>{dirt=b.dataset.road==='gravel';g=fresh();mission();probeReady=false;captureDue=true;dirty=true}
 options.forEach(b=>b.onclick=()=>select(b.dataset.car))
 canvas.onpointerdown=e=>{
  if(state==='home'&&!inspect){
   if(touches.size>=2)return
   touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
   if(touches.size===2){drag=null;canvas.setPointerCapture(e.pointerId);dirty=true;return}
  }
  if(inspect){
   if(inspect>0&&touches.size<2){
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
    canvas.setPointerCapture(e.pointerId)
   }
   return
  }
  if(state!=='home'&&!(state==='run'&&cam===0&&g.align<.35))return
  drag={x:e.clientX,y:e.clientY,a:state==='home'?angle:orbit,b:elevation,id:e.pointerId}
  orbitBack=false;canvas.setPointerCapture(e.pointerId)
 }
 canvas.onpointermove=e=>{
  const p=touches.get(e.pointerId)
  if(p&&!inspect){
   const before=touches.size===2?span():0
   const dx=e.clientX-p.x,dy=e.clientY-p.y
   p.x=e.clientX;p.y=e.clientY
   if(before)zoomBy(span()/before)
   else{
    angle+=dx*.008/magnification
    altitude=clamp(altitude+dy*2.35/Math.min(innerHeight,640)/magnification,-.28,1.545)
   }
   dirty=true;return
  }
  if(p){
   const before=touches.size>1?span():0
   const dx=e.clientX-p.x,dy=e.clientY-p.y
   p.x=e.clientX;p.y=e.clientY
   if(before)zoomBy(span()/before)
   else if(inspect===2){
    look=clamp(look-dx*.006/lens,-2.88,2.88)
    nod=clamp(nod+dy*.005/lens,-1.07,.92)
   }else{
    yaw+=dx*.008/zoom;lift=clamp(lift+dy*.005/zoom,-.29,1.53)
   }
   dirty=true;return
  }
  if(!drag||e.pointerId!==drag.id)return
  dirty=true
  if(state!=='home'){orbit=drag.a+(e.clientX-drag.x)*.009;elevation=clamp(drag.b+(e.clientY-drag.y)*.009,-.45,2.9)}
 }
 canvas.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId||state!=='home'||inspect)return
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7&&abs(sin(angle))>=.26){
   const x=innerWidth*(1+handle.x)/2,y=innerHeight*(1-handle.y)/2
   if(altitude<1.1&&abs(e.clientX-x)<min(innerWidth*.114,106)&&abs(e.clientY-y)<min(innerHeight*.1,87))enterDoor()
  }
 }
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{touches.delete(e.pointerId);dirty=true;if(drag?.id===e.pointerId){drag=null;orbitBack=true}dirty=true}
 function seated(){
  first=false;save('drive-received','yes')
  set('count');cam=hasCabin()?2:0;viewLabel();$('blink').style.opacity='0'
 }
 function start(){
  if(scrolling){settle();if(scrolling)return}
  if($('go').disabled)return
  switchNotice('')
  if(sound)audio.init()
  if(mode==='city'&&(!urban.ready||!urban.warmed)){
   const request=++version
   switchNotice('Загружаем машины для потока',true)
   Promise.all([urban.warm(renderer,camera,probe),urban.prepare(p=>{
    if(version!==request||mode!=='city')return
    pending.firstElementChild.textContent=p>95?'Готовим поток…':'Загружаем поток · '+p+'%'
   })]).then(()=>{
    if(request!==version)return
    switchNotice('')
    if(mode==='city'&&state==='home'&&!document.hidden){mission();start()}
   }).catch(()=>{if(request===version)switchNotice('Проверьте соединение и нажмите старт ещё раз.')})
   return
  }
  if(state==='home'&&inspect){
   if(!reduce.matches)$('view').animate([{opacity:.12},{opacity:1}],{duration:490,easing:'ease-out'})
   seated();return
  }
  if(state==='home'&&first){
   if(reduce.matches||!hasCabin())seated()
   else set('boarding')
  }else set('count')
 }
 $('skip').onclick=seated
 $('continue').onclick=()=>{
  // A new lap on the same course, retaining speed and camera, without the clock.
  const rolling=Math.min(30,finishV||g.v);rollout=finishV=0;body.classList.remove('podium')
  selectRoad('coast');g=Object.assign(rollingStart(id,rolling),{light:skyTime,autumn});model.dent();crash.clear();free=true
  feedback.start(g,clock)
  $('record').textContent='Без таймера';$('notice').textContent='';notice=0;set('run')
 }
 function pause(){
  if(['run','count','boarding'].includes(state)){set('pause');return}
  if(state!=='pause'||document.hidden)return
  if(sound)audio.init()
  prev=performance.now()
  if(!pausedIntro){set('run');return}
  // Resume the same camera, weather, car and countdown, without calling fresh().
  cd=pausedIntro.cd
  body.dataset.state=state=pausedIntro.state
  pausedIntro=null
  if(state==='count')$('count').textContent=String(3-Math.floor(cd))
  dirty=true;resize()
 }
 $('go').onclick=start;$('pause').onclick=$('resume').onclick=pause
 $('info').onclick=()=>{
  $('replayIntro').hidden=state!=='home'
  $('help').showModal()
 }
 $('replayIntro').onclick=()=>{$('help').close();first=true;set('home')}
 $('mute').onclick=()=>{
  sound=!sound;save('drive-sound',sound?'on':'off');if(sound)audio.init();else audio.silence();speaker()
 }
 function speaker(){
  $('mute').classList.toggle('active',sound);$('mute').setAttribute('aria-label',sound?'Выключить звук':'Включить звук')
 }
 speaker()
 $('cam').onclick=$('viewTip').onclick=()=>{
  if(g.align>.52)return
  cam=(cam+1)%(hasCabin()?3:2);tip=2.6;orbit=elevation=0;viewLabel()
 }
 document.querySelectorAll('.retry').forEach(b=>b.onclick=start)
 document.querySelectorAll('.back').forEach(b=>b.onclick=()=>set('home'))
 $('change').onclick=()=>{set('home');options[(options.findIndex(b=>b.dataset.car===id)+1)%options.length].click()}
 $('share').onclick=async()=>{
  const url=replayLink(g,id,manualLap)
  try{
   if(navigator.share)await navigator.share({text:'Моё время в Автовозом Drive '+time(g.t+g.penalty)+'. Сможешь быстрее?',url})
   else{await navigator.clipboard.writeText(url);$('share').textContent='Ссылка скопирована'}
  }catch(err){if(err.name!=='AbortError'){$('link').hidden=false;$('link').value=url;$('link').select()}}
 }
 const codes={KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',Space:'drift',KeyE:'drift'}
 window.addEventListener('keydown',e=>{
  if($('help').open||$('quote').open||e.target.nodeName==='INPUT')return
  const k=codes[e.code]
  if(k&&(state==='run'||state==='count')){
   e.preventDefault();input(e.code,k,true)
  }
  if(e.repeat)return
  if(state==='home'&&k==='gas'&&!$('go').disabled){start();input(e.code,k,true)}
  if(state==='boarding'&&(e.code==='Escape'||k==='gas')){
   seated()
   if(k==='gas')input(e.code,k,true)
   return
  }
  if(e.code==='Escape'){if(inspect)$('outside').click();else pause()}
  if(e.code==='KeyR'&&['pause','run','end'].includes(state))start()
  if(e.code==='KeyC'&&['count','run'].includes(state))$('cam').click()
  if(e.code==='KeyM')$('mute').click()
 })
 window.addEventListener('keyup',e=>{if(codes[e.code])input(e.code,codes[e.code],false)})
 function interrupt(){
  audio.silence()
  clearKeys();touches.clear();drag=null;orbitBack=true
  if(state==='home'){
   if(!targetCar&&$('go').disabled)cancelSelection()
   else if(touching||scrolling){
    touching=scrolling=false;clearTimeout(settleTimer);centreChoice();dirty=true
   }
  }
  if(state==='run'||state==='count'||state==='boarding')pause()
 }
 window.addEventListener('blur',interrupt)
 window.addEventListener('pagehide',interrupt)
 window.addEventListener('orientationchange',()=>{
  clearKeys();touches.clear();drag=null;orbitBack=true
 })
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)interrupt()
  else{prev=performance.now();dirty=true}
 })

 function showResult(){
  const won=g.stop==='finish',total=g.t+g.penalty,score=won&&!loading()&&!free&&(!best||total<best)
  if(score){best=total;try{localStorage.setItem(recordKey(),String(best))}catch{}}
  $('resultTag').textContent=won?(race?(total<race.target?'Вы обошли друга':'Время друга '+time(race.target)):score?'Личный рекорд':'Финиш'):'Заезд окончен'
  $('result').textContent=won?time(total):g.fall?'Вылет с моста':g.stop==='fire'?'Сильный удар':'Машина разбита'
  $('stats').textContent=(won?'Штраф '+g.penalty.toFixed(1).replace('.',',')+' с':Math.round(g.s)+' м из 3 600')+'  ·  '+Math.round(g.top*3.6)+' км/ч  ·  В заносе '+Math.round(g.drift)+' м'
  if(free&&won){
   $('resultTag').textContent='Приморье';$('result').textContent='Круг пройден'
   $('stats').textContent='3,6 км  ·  '+Math.round(g.top*3.6)+' км/ч'
  }
  refreshOffer()
  const loaded=loading()&&won
  body.classList.toggle('loaded',loaded)
  body.classList.toggle('podium',won&&!loaded)
  if(loaded){
   $('resultTag').textContent=names[id]+'  /  3,6 км'
   $('result').textContent='Машина на борту'
   $('stats').textContent=rough()?'Пройдено кочек '+g.crossed+'  ·  В объезд '+g.bypassed:'Кузов '+Math.round(100-g.damage)+'%  ·  В заносе '+Math.round(g.drift)+' м'
  }
  if(g.city)$('stats').textContent=(won?'Кузов '+Math.round(100-g.damage)+'%':Math.round(g.s)+' м')+'  ·  Обгонов '+g.passes+(g.bestChain>1?'  ·  Серия ×'+g.bestChain:'')+(g.closePasses?'  ·  Впритирку '+g.closePasses:'')
  $('continue').hidden=!won||loaded
  $('link').hidden=true;$('share').hidden=!won||free||loaded;$('share').textContent='Бросить вызов другу ↗'
  set('end')
 }
 const drawChart=navigatorChart($('track'))
 const distance=new Intl.NumberFormat('ru-RU')
 let chartAge=0
 function label(id,value){
  const el=$(id),text=String(value)
  if(el.textContent!==text)el.textContent=text
 }
 speedScale($('ring').parentElement)
 const ring=$('ring').getTotalLength()
 function hud(dt,gear){
  $('tachNeedle').setAttribute('transform','rotate('+(-138+276*clamp(id==='su7'?g.v/65:g.rpm/8000,0,1))+' 100 102)')
  body.classList.toggle('reverse',g.reverse)
  label('gear',g.reverse?'R':id==='a06'||id==='su7'?'D':gear)
  $('rpm').style.strokeDasharray=ring;$('rpm').style.strokeDashoffset=ring*(1-(id==='a06'||id==='su7'?clamp(g.v/65,0,1):clamp(g.rpm/8000,0,1)))
  label('speed',Math.round(g.v*3.6))
  label('timer',loading()?distance.format(Math.ceil(L-g.s))+' м':free?'Свободный заезд':time(g.t+g.penalty))
  $('life').style.width=(100-g.damage)+'%';$('life').style.background=g.damage>68?'#ff6a48':'#76f5cc'
  label('condition',(g.damage>=70?'Мотор повреждён · Кузов':'Кузов')+' '+Math.round(100-g.damage)+'%')
  $('meter').style.width=(100*g.s/L)+'%'
  const line=$('km')
  if(!loading()){
   const prefix=steeringAssist?(auto?'Автогаз  ·  ':''):'Без помощи  ·  '
   line.textContent=prefix+'До финиша  '+distance.format(Math.max(0,Math.round(L-g.s)))+' м'
  }else if(g.s>L-155)line.textContent=g.s>L-30?'Заезд на платформу':'Плавно тормозим'
  else if(g.city)line.textContent=g.t-g.passTime<1.6?g.lastPass+'  ×'+g.chain+'    ·    Всего '+g.passes:'Обгонов '+g.passes+'   ·   Впритирку '+g.closePasses
  else if(!steeringAssist)line.textContent=auto?'Без помощи в поворотах  ·  Автогаз':g.v<1?'Без помощи  ·  Удерживайте газ':'Без помощи в поворотах'
  else line.textContent=(rough()?'Гравий  ·  ':'')+(auto?'Автогаз включён':g.v<1?'Удерживайте газ':names[id])
  if(abs(g.l)>6.65&&(g.gravel||g.s<900||g.s>1300)&&!g.align)line.textContent=urbanAt(g)?'Тротуар':g.l<0?'Трава   ·   К дороге →':'← К дороге   ·   Трава'
  if(g.fall)line.textContent=g.fall.wet?'В воде':'Вылет с моста'
  if(!g.stop&&!g.align){
   if(g.v<1&&!g.reverse&&!g.brake&&!g.waitForGas&&g.s<L-190)line.textContent=mobile?'Зажмите ручник для пятака':'Пятак с места  ·  Удерживайте пробел'
   if(g.donut>.08)line.textContent='Пятаки   ·   '+Math.floor(g.turns)+'   /   '+Math.floor((g.turns%1)*360)+'°'
   else if(g.reverse)line.textContent=g.brake&&g.v<.1?'Вперёд  ·  Нажмите газ':'Задний ход'
   else if(g.brakeHold>0)line.textContent='Удерживайте тормоз для R'
   else if(g.waitForGas)line.textContent=mobile?'Сдать назад  ·  Зажмите тормоз':'Сдать назад  ·  Удерживайте S или ↓'
  }
  const dock=$('dockGuide')
  dock.hidden=!(g.manualLoad&&loading()&&!g.stop&&g.s>L-40&&state==='run')
  if(!dock.hidden){
   const {margin,front,rear,offset,straight,fits}=rampFit(g)
   const ok=fits&&!g.blockedRamp
   dock.classList.toggle('matched',ok)
   for(const [key,value] of [['front',front],['rear',rear],['margin',margin]]){
    dock.style.setProperty('--'+key,clamp(value*64,-89,89).toFixed(1)+'px')
   }
   const hint=g.blockedRamp?(mobile?'Назад · Зажмите тормоз':'Назад · Удерживайте S или ↓'):
    g.reverse?(g.v<.1?'Вперёд · Нажмите газ':'Задний ход'):
    !straight?'Выровняйте машину':
    ok?(g.s>L-12?'По рельсам · Держите газ':'По центру · Нажмите газ'):
    (offset<0?'Правее  →  ':'←  Левее  ')+Math.round(Math.abs(offset)*100)+' см'
   if(dock.lastElementChild.textContent!==hint)dock.lastElementChild.textContent=hint
   if(!g.reverse&&!g.blockedRamp)line.textContent='Ручная погрузка'
  }
  $('zone').textContent=g.gravel?(g.s<840?'Лесной тракт':g.s<1330?'Ущелье':g.s<2500?'Сопки':g.s<3400?'Спуск':'Погрузка'):g.city&&(!g.highway||g.s>=3200)?(g.s<600?'Центр':g.s<900?'Объездная':g.s<1300?'Мост':g.s<3200?'Побережье':'Терминал'):g.s<900?'Побережье':g.s<1320?'Мост':g.s<2730?'Перевал':'Бухта'
  notice-=dt
  if(notice<=0)label('notice','')
  $('slideHud').hidden=!(g.linger>0&&g.combo>=1&&state==='run'&&notice<=0)
  if(!$('slideHud').hidden){
   raceType($('metres'),Math.floor(g.combo))
   const angle=(g.linger<.8?g.peak:abs(g.slip))*180/Math.PI
   raceType($('degrees'),Math.round(angle)+'°')
   $('slipBar').style.transform='scaleX('+min(1,angle/31)+')'
   $('slideHud').style.opacity=min(1,g.linger*3.6)
  }
  if(state==='run'&&g.spinout&&notice<=0){$('notice').dataset.detail='Занос';raceType($('notice'),'Разворот',true);notice=.16;$('slideHud').hidden=true}
  if(state==='run')tip-=dt
  $('viewTip').hidden=state==='crash'||state==='count'||!dock.hidden||tip<=0||g.linger>0||g.donut>.05||g.align>.1||notice>0
  chartAge+=dt
  if(!compact()||state!=='run'||chartAge>=(budget.level?1/15:1/24)){
   drawChart(g);chartAge=0
  }
 }
 function raceType(el,value,word=false){
  const text=String(value)
  if(el.textContent===text&&el.firstElementChild)return
  const glyphs=(word?[text]:[...text]).map(c=>{
   const piece=document.createElement('i')
   if(word)piece.className='strikeWord'
   piece.dataset.ink=c.toUpperCase();piece.textContent=c
   return piece
  })
  el.replaceChildren(...glyphs)
 }
 let firstFrame=true
 function frame(now){
  if(document.hidden){requestAnimationFrame(frame);return}
  if(state==='home'&&g.city&&!urban.warmed){requestAnimationFrame(frame);return}
  if(state==='home'&&!dirty&&(reduce.matches||now-lastHome<38)){requestAnimationFrame(frame);return}
  lastHome=now
  const dt=clamp((now-prev)*.001,0,.27);prev=now
  if(state==='run'&&cd>(mobile?.32:1)&&!highQuality&&!document.hidden){
   const scale=budget.scale
   budget.tick(dt)
   if(scale!==budget.scale)resize()
  }
  const strain=budget.level
  if((state==='home'&&scrolling)||(!dirty&&(state==='pause'||state==='end'))){requestAnimationFrame(frame);return}
  // Water keeps moving in the garage, but the car's shadow is static until a door or a model changes.
  renderer.shadowMap.needsUpdate=state!=='home'||dirty||!!inspect
  dirty=false;cd+=dt;clock+=dt
  if(state==='boarding'&&cd>=2.25)seated()
  if(state==='count'){
   if(cd>=3){set('run');feedback.start(g,clock);if(sound)audio.beep(true)}
   else if($('count').textContent!==String(3-Math.floor(cd))){
    respond('count')
    if(sound)audio.beep(false)
   }
   if(state==='count')$('count').textContent=3-Math.floor(cd)
   if(state==='count')staged(g,sample(now).gas,dt)

  }
  if(state==='run'){
   acc+=dt
   const until=performance.now()
   while(acc>=1/120){
    acc-=1/120
    if(acc<1/120)motion.save(g)
    simulate(g,sample(until-acc*1000),1/120,auto,steeringAssist)
   }
   feedback.step(g,clock,id==='su7'||id==='a06')
   for(const h of g.hits){
    if(h.kind!=='sign')model.dent(h.side,h.force,h)
    crash.hit(g,h);if(sound)audio.collision(h)
    const kick=Math.min(.23,h.force*.011)*(h.scrape?.34:1)
    impactTime=clock;impactX=(h.lateral??h.side)*kick;impactZ=(h.front??0)*kick
    $('notice').classList.toggle('hard',h.harsh)
    const contact=h.kind==='car'?({nose:'Спереди',tail:'Сзади',quarter:'Крыло',door:'В бок'})[h.zone]:({tree:'Дерево',rail:'Отбойник',curb:'Бордюр',rock:'Камень',sign:'На обочине'})[h.kind]
    const penalty=loading()||free||h.kind==='sign'?'':h.harsh?'  +1,5 с':'  +0,5 с'
    $('notice').dataset.detail=[contact,g.stop?'Авария':g.damage>=70?'Мотор повреждён':h.kind!=='sign'?'Кузов '+Math.round(100-g.damage)+'%':''].filter(Boolean).join('  ·  ')+penalty
    notice=h.harsh?1.38:.96
    raceType($('notice'),h.kind==='sign'?'Сбит знак':h.scrape||h.force<2.55?'Касание':'Удар',true)
   }
   if(g.thump){if(sound&&g.impact<=0)audio.bottom(g.thump,!!g.landing);g.thump=g.landing=0}
   g.hits.length=0
   if(g.stop){if(g.stop==='finish'){if(loading()){cam=0;set('dock')}else{
     cam=0;finishV=g.v;rollout=0;set('rollout')
     $('victory').querySelector('strong').textContent=free?'Круг пройден':time(g.t+g.penalty)
     if(sound)audio.beep(true)
    }}else{cam=0;set('crash')}}
  }
  if(state==='crash'){
   const age=g.crashAge||0
   g.crashAge=age+dt
   if(g.stop==='fire'&&age<1.16&&g.crashAge>=1.16&&sound)audio.explosion()
   const n=Math.ceil(dt*120)
   for(let i=0;i<n;i++){rebound(g,dt/n);if(g.city)flow(g,dt/n)}
   if(g.fall?.wet&&!g.fall.sounded){g.fall.sounded=true;if(sound)audio.splash()}
   if(cd>4.46)showResult()
  }
  if(state==='dock'&&g.city)flow(g,dt)
  if(state==='rollout'){
   rollout+=dt
   const b=clamp(rollout/3.85,0,1)
   g.s=L+finishV*3.85*(b-b*b*.5)
   g.v=finishV*(1-b);g.l*=Math.exp(-dt*2);g.steer*=Math.exp(-dt*5)
   g.yaw*=Math.exp(-dt*3);g.travel*=Math.exp(-dt*4);g.slip*=Math.exp(-dt*3)
   g.twist*=Math.exp(-dt*4);g.roll*=Math.exp(-dt*3)
   g.load=-(1-b)*.75;coastFinish(g,dt)
   if(b>=1)showResult()
  }
  if(state==='dock'&&cd>(reduce.matches?1.4:4.75))showResult()
  drawFrame(state==='run'?motion.sample(g,acc*120):g,dt,strain,now)
  requestAnimationFrame(frame)
 }
 function drawFrame(g,dt,strain,now){
  const gear=g.reverse?'R':g.gear
  reverseView+=((g.reverse?1:0)-reverseView)*(1-Math.exp(-dt*5.6))
  truck.visible=loading()&&g.s>L-490
  pose(car,g);update(g.s,clock,loading(),rough(),car,g);urban.update(g,state==='count'||state==='run')
  if(!g.fall&&state!=='home'&&state!=='boarding')seatWheels(g,car)
  model.update(g.reverse?-g.v:g.v+g.spin*15,g.wheel,g.brake,dt,g.wheelLift,g.spin,g.rearLock,g.reverse)
  const ghost=model.ghost
  ghost.visible=false
  if(race&&!loading()&&!free&&state==='run'){
   const pos=ghostPose(race.points,g.t)
   ghost.visible=pos.s>g.s+2&&pos.s<g.s+190&&pos.s<L
   if(ghost.visible)pose(ghost,{...pos,bump:shoulder(pos.s,pos.l)})
  }
  const tall=camera.aspect<.86
  let target
  const high=id==='q3'?.137:id==='tank'?.30:id==='jetour'?.165:id==='haval'?.184:id==='su7'?-.025:0
  if(state==='home'||state==='boarding'){
   const boarding=state==='boarding'
   const u=boarding?clamp(cd/1.91,0,1):0,ease=u*u*(3-2*u)
   const entry=-1.39
   const door=entry+Math.round((angle-entry)/(Math.PI*2))*Math.PI*2
   // The presentation car faces the shore. Match the slope when reversing it.
   const stageYaw=Math.PI
   if(stageYaw&&!(boarding&&cd>1.84)){
    car.rotation.y+=stageYaw
    car.rotation.x*=-1
    car.rotation.z*=-1
   }
   const localAngle=angle+(door-angle)*ease,a=localAngle+stageYaw,r=(tall?7.92:innerHeight<540?7.32:innerHeight<710?6.87:6.26)*(1-ease)+1.12*ease
   if(boarding){
    $('blink').style.opacity=String(clamp((cd-1.45)/.36,0,1))
    if(cd>1.84)cam=2
   }
   const factor=clamp(.85/camera.aspect,1,2)
   camera.fov=tall?51*factor**.60:clamp(61/Math.sqrt(camera.aspect),28,52)
   const tilt=altitude*(1-ease),distance=r*cos(tilt)
   const eyeY=Math.max(.21,1.44+high+.14*cos(localAngle)+r*sin(tilt))
   camera.fov=clamp(camera.fov/(1+(magnification-1)*(1-ease)),19,89)
   camera.position.copy(car.position).add(new T.Vector3(distance*sin(a),eyeY,distance*cos(a)))
   target=car.position.clone().add(new T.Vector3(0,high*.72+(tall?.73+ease*.37:innerHeight<540?.81:innerHeight<710?.844:.97),0))
   // Correct the perspective shift at three-quarter angles.
   const shiftX=-.305*sin(2*a)*(1-ease)*cos(tilt)
   const centre=new T.Vector3(cos(a)*shiftX,0,-sin(a)*shiftX)
   camera.position.add(centre);target.add(centre)
   // Leave room for the introduction on a short landscape screen.
   if(first&&!tall&&innerHeight<560){
    const shift=.65*(1-ease)
    const offset=new T.Vector3(-cos(a)*shift,0,sin(a)*shift)
    camera.position.add(offset);target.add(offset)
   }
   if(!boarding)showroom(dt,tall,high,target)
   if(boarding&&cam===2){
    camera.fov=78;camera.position.copy(car.localToWorld(id==='su7'?new T.Vector3(-.398,1.175,.111):new T.Vector3(-.36,1.12+high,.124)))
    target=car.localToWorld(id==='su7'?new T.Vector3(-.398,.18,-12):new T.Vector3(-.36,.28+high,-12))
    $('blink').style.opacity=String(clamp((2.25-cd)/.4,0,1))
   }
  }else{
   if(g.align>.51||g.manualLoad&&loading()&&g.s>L-35)cam=0
   camera.fov=cam===2?(tall?76:70):cam===1?69:tall?70:51+g.v*.081
   if(cam===2){
    camera.position.copy(car.localToWorld(id==='su7'?new T.Vector3(-.398,1.175,.111):new T.Vector3(-.36,1.12+high,.124)))
    target=car.localToWorld(id==='su7'?new T.Vector3(-.398,.18,-12):new T.Vector3(-.36,.28+high,-12))
   }else if(cam===1){
    camera.position.copy(car.localToWorld(new T.Vector3(0,1.22+high,-1.41)))
    target=car.localToWorld(new T.Vector3(0,.77,-18))
   }else{
    // Lift the chase camera in R to show the ground behind both rear wheels.
    const radius=(tall?7.49:6.18)+g.v*.006+reverseView*1.92
    const look=7-5.9*reverseView-5.1*g.donut
    const a=g.trail
    const eye=at(g.s-radius,g.l-sin(a)*radius,2.16+high+1.72*g.donut+g.v*.0025+g.heave*.59+g.bump*.81+reverseView*2.84)
    target=vec(at(g.s+look,g.l+sin(a)*look*.357,(tall?.66:1.38)+high+g.heave*.48+g.bump*.71))
    camera.position.copy(eye)
    if((!steeringAssist||reverseView>.001)&&!g.align){
     const course=at(g.s,g.l),angle=course.a+a
     const follow=steeringAssist?reverseView:1
     camera.position.x+=(course.x-radius*sin(angle)-camera.position.x)*follow
     camera.position.z+=(course.z+radius*cos(angle)-camera.position.z)*follow
     target.x+=(course.x+look*sin(angle)-target.x)*follow
     target.z+=(course.z-look*cos(angle)-target.z)*follow
    }
   }
   if(orbitBack){orbit*=Math.exp(-dt*4.8);elevation*=Math.exp(-dt*4.8)}
   if(cam===0&&(abs(orbit)+abs(elevation)>.001||drag)){
    const a=orbit-at(g.s).a,r=tall?7.5:5.9
    const k=clamp(abs(orbit)*1.3+abs(elevation),0,1)
    camera.position.lerp(car.position.clone().add(new T.Vector3(r*sin(a),2.04+high+elevation,r*cos(a))),k)
    target.lerp(car.position.clone().add(new T.Vector3(0,.83+high,0)),k)
   }
   if(loading()&&g.s>L-42&&(!g.stop||g.stop==='finish')){
    const u=clamp((g.s-L+42)/33,0,1),w=u*u*(3-2*u)
    const guide=g.manualLoad?1-smooth((g.s-L+11.6)/8.6):0
    const slide=clamp((g.s-L+10)/11+(state==='dock'?cd*.22:state==='end'?.42:0),0,1.32)
    camera.position.lerp(vec(at(g.s-(tall?7.7:5.8)-guide*1.28+slide*1.4,(-(tall?4.77:4.1)-slide*1.48)*(1-guide)+g.l*.43*guide,3.15+slide*.61+guide*1.02)),w)
    target.lerp(vec(at(g.s+(tall?.15:1.41),0,1.53+high+.32*slide-.64*guide)),w)
    camera.fov+=( (tall?69:56)-camera.fov)*w
    // Once the car is on the lower deck, follow the trailer to its tractor.
    if(!reduce.matches&&(state==='dock'||state==='end')){
     const sweep=state==='end'?1:smooth((cd-.28)/4.16)
     const across=sin(sweep*Math.PI)
     camera.position.lerp(vec(at(L+(tall?23:19.2),tall?-5.4:-6.45,2.8)),sweep)
     camera.position.x-=across*2.23*cos(at(L).a)
     camera.position.z-=across*2.23*sin(at(L).a)
     camera.position.y+=across*1.04
     target.lerp(vec(at(L+(tall?11.76:9.3),0,1.91)),sweep)
     camera.fov+=across*(tall?6:3)-sweep*(tall?6:9)
    }
   }
   if(state==='crash'&&g.fall){
    const f=g.fall,rise=smooth(f.t/.65),s=smooth(f.t/.38)
    const eye=vec(at(g.s-7.1,g.l+f.side*(rise*9.2-2.3)))
    eye.y=Math.max(4.6,f.y+3.7+rise*.64)
    camera.position.lerp(eye,s)
    const focus=car.position.clone()
    focus.y=Math.max(.43,focus.y+.66)
    target.lerp(focus,smooth(f.t/.21))
    camera.fov+=((tall?71:52)-camera.fov)*s
   }else if(state==='crash'){
    const s=smooth(cd/1.31),side=g.l>=0?1:-1
    const a=.82+.61*smooth(cd/4.46)
    const eye=vec(at(g.s-6.3*cos(a),g.l-side*(tall?8.8:6.76)*sin(a),3.03+2.12*s))
    camera.position.lerp(eye,s)
    target.lerp(car.position.clone().add(new T.Vector3(0,1.0+high,0)),s)
    camera.fov+=((tall?73:53)-camera.fov)*s
   }
   if(rollout){
    const b=smooth(rollout/3.85),a=-2.47*b,r=(tall?7.98:8.39)+.65*sin(b*Math.PI)
    const eye=at(g.s-r*cos(a),clamp(g.l+r*sin(a),tall?-8.18:-5.58,5.58),2.59+high-.93*b+(tall?1.13:0)*sin(b*Math.PI))
    camera.position.lerp(vec(eye),smooth(rollout/.71))
    target.lerp(car.position.clone().add(new T.Vector3(0,.84+high-(tall?.54:0)*b,0)),smooth(rollout/1.05))
    camera.fov+=( (tall?73:48)-camera.fov)*b
   }
   if(!reduce.matches){
    const age=clock-impactTime
    if(age>=0&&age<.62){
     const spring=sin(age*38)*Math.exp(-age*8)*(cam===0?1:.34)
     const a=at(g.s).a+g.yaw
     camera.position.x+=spring*(impactX*cos(a)+impactZ*sin(a))
     camera.position.z+=spring*(impactX*sin(a)-impactZ*cos(a))
    }
    camera.position.y+=sin(clock*51)*g.shake*.29
   }
   hudTime+=dt
   if(!mobile||hudTime>=1/32||state!=='run'){hud(hudTime,gear);hudTime=0}
  }
  projectShadow(car,g)
  const chase=cam===0&&!drag&&abs(orbit)<.01&&g.s<L-42
  const roadView=compact()&&(state==='count'||state==='run'||state==='pause')
  model.road?.use(roadView&&chase)
  model.lod(inspect&&seat>.72?2:cam,state==='run'&&(id==='tank'&&chase||budget.scale<.81&&cam!==0))
  // The moving shell casts the sun shadow. Contact shadows under tyres and
  // chassis remain in place without drawing the interior in the shadow pass.
  const castTrim=!roadView
  if(model.trimShadows!==castTrim){
   model.trimShadows=castTrim
   for(const mesh of model.trim)mesh.castShadow=castTrim
  }
  if(doorKit)doorKit.show(smooth((opening-.13)/.87)*(1-smooth((seat-.32)/.39)))
  const driving=state!=='home'&&!inspect
  rider.move(g,cam===0&&driving||state==='home'&&seat<.32,cam===2&&driving||seat>=.32)
  if(id==='su7'&&cam===2&&!inspect)camera.fov=tall?77:71
  model.dials?.(g);camera.lookAt(target);camera.updateProjectionMatrix();crash.draw(g,dt,car,state)
  audio.draw(g,sound&&!document.hidden&&['run','count','crash','dock','rollout'].includes(state),g.throttle>.5,gear,state,cam===2)
  reflect()
  const shareFrame=mobile&&state==='run'&&!highQuality
  const odd=++frameNo%2
  // Mirror, clearcoat and wet road read the same scene transforms.
  if(shareFrame){scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false}
  model.live?.draw(g,renderer,scene,clock,cam===2||seat>.72,state==='run'&&strain>=1,loading())
  if(!shareFrame||odd&&cam!==2)coat.render(car,g,clock,state!=='home'&&state!=='boarding',state==='run'&&strain>=1)
  if(!shareFrame||!odd||cam===2)rain(renderer,camera,g,car,clock,state==='home',state==='run'&&strain>=1)
  renderer.render(scene,camera)
  scene.matrixWorldAutoUpdate=true
  if(firstFrame){firstFrame=false;performance.mark('garage-first-frame')}
  if(state==='home')positionHandle()
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();interrupt();body.dataset.state='load';$('loadText').textContent='Графика приостановлена. Перезапустите игру.';$('reload').hidden=false})
 canvas.addEventListener('webglcontextrestored',()=>location.reload(),{once:true})
 set('home');frame(performance.now())
 // Wait for the garage to paint. No city textures or large traffic pack
 // until the driver actually selects this mode.
 const warmCity=()=>{
  if(state!=='home'||document.hidden||mode==='city'||scrolling||targetCar||inspect||drag)return
  urban.warm(renderer,camera,probe)
  const net=navigator.connection
  if(!net?.saveData&&!/2g/.test(net?.effectiveType))urban.preload().catch(()=>{})
 }
 setTimeout(()=>window.requestIdleCallback?requestIdleCallback(warmCity,{timeout:900}):warmCity(),350)
}
play().catch(err=>{console.error(err);body.dataset.state='load';$('loadText').textContent=/WebGL/i.test(err.message)?'Не удалось запустить 3D. Проверьте доступ к WebGL 2 и обновите страницу.':'Часть игры не загрузилась. Проверьте соединение.';$('reload').hidden=false})
