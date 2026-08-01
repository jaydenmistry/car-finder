import { center, cityDistance } from './location.mjs'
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
       !(miles>=1000&&miles<=150000&&price>=3000&&price<20000))continue
    const lat=Number(d.latitude??d.lat),lon=Number(d.longitude??d.lng)
    const distance=lat&&lon?milesFrom(lat,lon,center):cityDistance(d.city)
    if(distance===null||!Number.isFinite(distance)||distance>searchMiles)continue
    const url=adLink(ad.vdp_url||ad.listing_url,key)
    if(!url)continue
    const item={name,price,miles,url,city:d.city,distance:Math.round(distance*10)/10}
    if(!JSON.stringify(item).includes(key))rows.set(url,item)
  }
  return [...rows.values()]
}

// MarketCheck results live only for this request. Never log the API URL.
export async function ownerSearch(key,request=fetch){
  const url=new URL('https://api.marketcheck.com/v2/search/car/fsbo/active')
  url.search=new URLSearchParams({api_key:key,make:makes,price_range:'3000-19999',
    miles_range:'1000-150000',rows:'50',...searchArea(center)})
  const response=await request(url,{signal:AbortSignal.timeout(18000),redirect:'error',headers:{Accept:'application/json'}})
  if(!response.ok)throw Error('Source unavailable')
  return parseOwners(await response.json(),key)
}
