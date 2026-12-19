// Only public prices for the eight cars in Drive. Never forward request headers,
// credentials, arbitrary upstream URLs or seller details.
const models = {
  g20:[1238,'bmw','3-series'], m4:[354,'bmw','m4'], tank:[973,'tank','300'],
  univ:[1104,'changan','uni-v'], jetour:[1014,'jetour','dashing'],
  corolla:[327,'toyota','corolla'], su7:[1268,'xiaomi','su7'], haval:[969,'haval','big-dog']
}
const positive = n => Number.isFinite(n) && n>0 ? Math.round(n) : 0
function offer(key,items){
  const [id,brand,model]=models[key]
  const choices=[]
  for(const c of items){
    if(c.model_id!==id || c.brand_slug!==brand || c.model_slug!==model || !Number.isSafeInteger(c.id) || c.id<=0)continue
    if(key==='g20' && (!/G20/i.test(c.generation||'') || !/\b3\d\d(?:i|d|e)\b/i.test(c.title)))continue
    if(key==='haval' && !/二代|big dog (ii|2)\b|второ[ге]|2[- ]?е поколение/i.test(c.title))continue
    if(key==='m4' && !/competition/i.test(c.title))continue
    const special=positive(c.special_offer_rub)
    const total=positive(c.price_breakdown?.total_rub)||positive(c.estimated_total_rub)
    const price=special||total||positive(c.rub_china)
    if(!price)continue
    const kind=special?'offer':total?'estimate':'china'
    choices.push({key,price,kind,title:String(c.title||c.model).slice(0,120),path:'/catalog/'+brand+'/'+model+'/'+c.id})
  }
  const rank={offer:0,estimate:1,china:2}
  return choices.sort((a,b)=>rank[a.kind]-rank[b.kind]||a.price-b.price)[0]||null
}
const memo=new Map()

// No authentication, cookies or customer data are required to read a public quote.
export default async function drivePrice(req,res) {
 const key=req.query.key
 res.setHeader('Access-Control-Allow-Origin','*')
 if(req.method!=='GET'||typeof key!=='string'||!Object.hasOwn(models,key))return res.status(404).end()
 const last=memo.get(key)
 if(last&&Date.now()-last.time<180000)return res.status(200).json(last)
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),4300)
 try{
  const response=await fetch('https://api.avtovozom.com/cars?model_id='+models[key][0]+'&limit=24',{signal:ctrl.signal,headers:{Accept:'application/json'}})
  if(!response.ok)throw Error()
  const data=await response.json()
  if(!Array.isArray(data.items))throw Error()
  const record={time:Date.now(),car:offer(key,data.items)}
  memo.set(key,record)
  return res.status(200).json(record)
 }catch{
  if(last&&Date.now()-last.time<86400000)return res.status(200).json({...last,archived:true})
  return res.status(503).json({car:null})
 }finally{clearTimeout(timer)}
}
