export const names={corolla:'Toyota Corolla',q3:'Audi Q3',jetour:'Jetour Dashing',haval:'Haval Big Dog II',univ:'Changan UNI-V',g20:'BMW 3 Series G20',su7:'Xiaomi SU7',a06:'Changan Qiyuan A06',m4:'BMW M4 Competition',tank:'TANK 300'}
export function inquiry(id,color,destination){
 const city=destination.trim().replace(/\s+/g,' ')
 const car=names[id]
 if(!car||!city)return ''
 return 'Здравствуйте! Я из игры «Автовозом Drive». Хочу привезти '+car+' из Китая. Мой город '+city+'. Цвет кузова «'+color+'». Сколько выйдет под ключ с доставкой и сколько ждать?'
}
export function contactLink(message){
 return 'https://t.me/clientsavtovozom?text='+encodeURIComponent(message)
}
export function setupRequest(selection){
 const el=id=>document.getElementById(id)
 const city=el('city'),panel=el('quote')
 function refresh(){
  const {id,color}=selection()
  const text=inquiry(id,color,city.value)
  city.setCustomValidity(text?'':'Укажите город доставки')
  el('draft').textContent=text
  el('draft').hidden=!text
  return text
 }
 const badge=el('offer'),card=el('listing'),summary=el('orderModel')
 const amounts={offer:'Спеццена до Москвы',estimate:'Расчёт до Москвы',china:'В Китае'}
 const memory=new Map()
 let version=0,controller
 function display(data){
  const {id,color}=selection()
  const c=data?.car
  const valid=c?.key===id && Object.hasOwn(amounts,c.kind) && Number.isSafeInteger(c.price) && c.price>0 &&
   /^\/catalog\/[a-z0-9-]+\/[a-z0-9-]+\/[1-9][0-9]*$/.test(c.path) && Date.now()-data.time<86400000
  card.hidden=!valid
  const rub=valid?c.price.toLocaleString('ru-RU')+' ₽':''
  const label=valid?amounts[c.kind]+' · '+rub:''
  const date=data?.archived?' · '+new Date(data.time).toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'}):''
  if(valid){
   card.href='https://avtovozom.com'+c.path+'?utm_source=drive&utm_medium=game'
   card.firstElementChild.textContent=label+date+' ↗'
   card.lastElementChild.textContent=c.title+(c.kind==='china'?' · Без доставки и пошлин':'')
  }else card.removeAttribute('href')
  badge.textContent=valid?(c.kind==='china'?'В Китае ':c.kind==='offer'?'Спеццена ':'До Москвы ')+rub+date+' ↗':'Узнать цену ↗'
  summary.textContent=valid?label+date:names[id]+' · '+color
 }
 function show(){
  const {id,color}=selection()
  el('choice').textContent=names[id]+' · '+color
  update();refresh();panel.showModal()
  if(!card.hidden)card.focus()
  else city.focus()
 }
 badge.onclick=el('ask').onclick=show
 city.addEventListener('input',refresh)
 el('request').onsubmit=e=>{
  e.preventDefault()
  const text=refresh()
  if(!text){city.reportValidity();return}
  window.open(contactLink(text),'_blank','noopener,noreferrer')
 }
 // A price is never required to drive. Swiping past a car cancels its request.
 async function update(){
  const {id}=selection(),stamp=++version
  controller?.abort()
  const cached=memory.get(id)
  if(cached&&Date.now()-cached.time<180000){display(cached);return}
  display(null)
  const pending=controller=new AbortController(),timer=setTimeout(()=>pending.abort(),6000)
  try{
   const response=await fetch('https://avtovozom.com/api/drive/'+id,
    {credentials:'omit',referrerPolicy:'no-referrer',signal:pending.signal,priority:'low'})
   if(!response.ok)return
   const data=await response.json()
   if(stamp!==version||id!==selection().id)return
   memory.set(id,data);display(data)
  }catch{/* Offline play and the quote form remain available. */}
  finally{clearTimeout(timer)}
 }
 return update
}
