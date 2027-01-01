import { center, cityDistance } from './location.mjs'
import { inBudget, maxPrice, minPrice } from './cars.mjs'
import { facebookLink, japanese, milesFrom, redFlag, searchMiles } from './rules.mjs'

// Query a coarse area, then apply the configured radius locally.
export function searchArea([lat,lon]){
  return {latitude:lat.toFixed(1),longitude:lon.toFixed(1),radius:String(searchMiles+6)}
}
const makes='Lexus,Honda,Acura,Infiniti,Toyota,Mazda,Subaru,Nissan,Mitsubishi,Scion'
function adLink(value,key){
  try{
    const u=new URL(value)
    if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.includes(key)||
       u.hostname.endsWith('marketcheck.com')||!u.hostname.includes('.')||
       /[?&](?:api_key|token)=/i.test(u.search))return null
    return facebookLink(value)||u.href
  }catch{return null}
}

export function parseOwners(payload,key){
  if(!Array.isArray(payload?.listings))throw Error('Invalid listing response')
  const rows=new Map()
  for(const ad of payload.listings){
    const b=ad?.build, d=ad?.dealer||ad?.car_location
    if(!b||!d||!d.city||d.state!=='GA'||(ad.seller_type&&ad.seller_type!=='fsbo'))continue
    const name=[b.year,b.make,b.model,b.trim].filter(Boolean).join(' ')
    const miles=Number(ad.miles),price=Number(ad.price)
    if(!japanese.test(String(b.make))||redFlag.test(name+' '+(ad.heading||''))||
       !(miles>=1000&&miles<=150000&&inBudget({price})))continue
    const lat=Number(d.latitude??d.lat),lon=Number(d.longitude??d.lng)
    const distance=lat&&lon?milesFrom(lat,lon,center):cityDistance(d.city)
    if(distance===null||!Number.isFinite(distance)||distance>searchMiles)continue
    const url=adLink(ad.vdp_url||ad.listing_url,key)
    if(!url)continue
    const item={name,price,miles,url,city:d.city,distance:Math.round(distance*10)/10}
    // Keep only display fields from this response. Never follow a media URL with an API key.
    const fields={trim:b.trim,engine:b.engine,transmission:b.transmission,drive:b.drivetrain,
      fuel:b.fuel_type,body:b.body_type,exterior:ad.exterior_color,interior:ad.interior_color}
    for(const [label,value] of Object.entries(fields)){
      if(typeof value==='string'&&value.trim()&&value.length<100)item[label]=value.trim()
    }
    if(/^[A-HJ-NPR-Z0-9]{17}$/.test(ad.vin))item.vin=ad.vin
    if(Number.isInteger(b.horsepower)&&b.horsepower>0)item.hp=b.horsepower
    if(Array.isArray(ad.media?.photo_links)){
      item.photos=[...new Set(ad.media.photo_links.filter(x=>typeof x==='string'&&x.length<3000&&adLink(x,key)))].slice(0,20)
    }
    if(!JSON.stringify(item).includes(key))rows.set(url,item)
  }
  return [...rows.values()]
}

// MarketCheck results live only for this request. Never log the API URL.
async function ownerPage(key,start,request){
  const url=new URL('https://api.marketcheck.com/v2/search/car/fsbo/active')
  url.search=new URLSearchParams({api_key:key,make:makes,price_range:minPrice+'-'+(maxPrice-1),
    miles_range:'1000-150000',rows:'50',start:String(start),...searchArea(center)})
  const response=await request(url,{signal:AbortSignal.timeout(18000),redirect:'error',headers:{Accept:'application/json'}})
  if(!response.ok)throw Error('Source unavailable')
  const payload=await response.json()
  return {rows:parseOwners(payload,key),total:Number(payload.num_found),size:payload.listings.length}
}

export async function ownerBatch(key,reserve,request=fetch){
  const unique=new Map()
  let pages=0,notice=''
  for(let start=0;start<150;start+=50){
    if(!reserve()){notice='Monthly app limit reached.';break}
    let page
    try{page=await ownerPage(key,start,request)}
    catch(error){
      if(!pages)throw error
      notice='A later page was unavailable. Showing the results received.'
      break
    }
    pages++
    for(const ad of page.rows){
      const id=ad.vin||ad.url
      if(!unique.has(id)||unique.get(id).price>ad.price)unique.set(id,ad)
    }
    if(page.size<50||!(start+50<page.total))break
  }
  return {rows:[...unique.values()],pages,notice}
}

export async function ownerSearch(key,request=fetch){
  return (await ownerPage(key,0,request)).rows
}
