import {inBudget} from './cars.mjs'
export const searchMiles=60
// Great-circle distance in miles. The fallback is a public city center.
export function milesFrom(lat, lon, [latitude,longitude]=[34.00286,-84.1441]) {
  const rad = n => n * Math.PI/180
  const a = Math.sin(rad(lat-latitude)/2)**2 +
    Math.cos(rad(latitude))*Math.cos(rad(lat))*Math.sin(rad(lon-longitude)/2)**2
  return 2*3958.76*Math.asin(Math.sqrt(Math.min(1,a)))
}

export const japanese = /\b(?:lexus|infiniti|nissan|acura|toyota|honda|mazda\d*|subaru|scion|mitsubishi|suzuki|isuzu|datsun)\b/i
export const redFlag = /\b(?:rebuilt|salvage|reconstructed|flood|parts only|tmu|non[- ]?running|down payment only|down only|per month|mechanic.?s? special|no title|mileage unknown|project car|blown|won.t start|needs (?:an? )?(?:motor|engine|transmission))\b|\/mo\b|\b\d+\s*down\b/i
export function facebookLink(input) {
  try {
    const url=new URL(input)
    const id=url.pathname.match(/^\/marketplace\/item\/(\d+)\/?$/)
    if(id && /^(?:www\.|m\.)?facebook\.com$/i.test(url.hostname) && url.protocol==='https:')
      return 'https://www.facebook.com/marketplace/item/'+id[1]
  } catch {}
  return null
}

// Keep stable listing URLs. A results page, redirect or tracking link is not an ad.
export function listingLink(input){
  const facebook=facebookLink(input)
  if(facebook)return {url:facebook,source:'Facebook'}
  let url
  try{url=new URL(input)}catch{return null}
  if(url.protocol!=='https:'||url.username||url.password||url.port)return null
  const host=url.hostname.replace(/^www\./,'')
  const path=url.pathname
  let id
  if(host==='autotrader.com'){
    id=path.match(/^\/cars-for-sale\/vehicle\/(\d+)\/?$/)?.[1]
    if(path==='/cars-for-sale/vehicledetails.xhtml')id=url.searchParams.get('listingId')
    if(/^\d+$/.test(id))return {source:'Autotrader',url:'https://www.autotrader.com/cars-for-sale/vehicle/'+id}
  }
  if(host==='cars.com' && (id=path.match(/^\/vehicledetail\/([a-f0-9-]{36})\/?$/i)))
    return {source:'Cars.com',url:'https://www.cars.com/vehicledetail/'+id[1]+'/'}
  if(host==='cargurus.com' && (id=path.match(/^\/Cars\/listing\/(\d+)\/?$/)))
    return {source:'CarGurus',url:'https://www.cargurus.com/Cars/listing/'+id[1]}
  if(host==='ebay.com' && (id=path.match(/^\/itm\/(?:[^/]+\/)?(\d+)\/?$/)))
    return {source:'eBay Motors',url:'https://www.ebay.com/itm/'+id[1]}
  if(host==='offerup.com'&&/^\/item\/detail\/(?:\d+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.test(path))
    return {source:'OfferUp',url:'https://offerup.com'+path.replace(/\/$/,'')}
  if(host==='carmax.com'&&/^\/car\/\d+\/?$/.test(path))
    return {source:'CarMax',url:'https://www.carmax.com'+path.replace(/\/$/,'')}
  if(host==='carvana.com'&&/^\/vehicle\/\d+\/?$/.test(path))
    return {source:'Carvana',url:'https://www.carvana.com'+path.replace(/\/$/,'')}
  if(host==='carfax.com'&&/^\/vehicle\/[A-HJ-NPR-Z0-9]{17}\/?$/i.test(path))
    return {source:'CARFAX',url:'https://www.carfax.com/vehicle/'+path.split('/')[2].toUpperCase()}
  if(host==='clublexus.com'&&/^\/forums\/lexus-vehicles-classifieds\/\d+-[\w-]+\.html$/i.test(path))
    return {source:'ClubLexus',url:'https://www.clublexus.com'+path}
  if(host==='myg37.com'&&/^\/forums\/g-s-fs\/\d+-[\w-]+\.html$/i.test(path))
    return {source:'MyG37',url:'https://www.myg37.com'+path}
  if(host==='privateauto.com' && /^\/listing\/[a-z0-9-]+\/?$/i.test(path))
    return {source:'PrivateAuto',url:'https://privateauto.com'+path.replace(/\/$/,'')}
  if(/^(?:[a-z]+\.)?craigslist\.org$/.test(host) && (/^\/view\/d\/[a-z0-9-]+\/[a-z0-9]+\/?$/i.test(path) || /^\/(?:[a-z]+\/)?ct[oad]\/d\/[a-z0-9-]+\/\d+\.html$/i.test(path)))
    return {source:'Craigslist',url:url.origin+path}
  return null
}

// A VIN as people type or paste it. The letters I, O and Q are never used, so they stand for 1 and 0.
export function typedVin(text){
  const upper=String(text??'').toUpperCase()
  return upper.match(/\b[A-HJ-NPR-Z0-9]{17}\b/)?.[0]||
    upper.replace(/^\W*VIN\b/,'').replace(/[^A-Z0-9]/g,'').replace(/[OQ]/g,'0').replaceAll('I','1')
}
// The ninth character is worked out from the other sixteen, so nearly every typo shows.
const vinWeights=[8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2]
const vinValue=c=>/\d/.test(c)?+c:'ABCDEFGH'.indexOf(c)+1||'JKLMN.P.R'.indexOf(c)+1||'.STUVWXYZ'.indexOf(c)+1
export function realVin(vin){
  if(!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin||''))return false
  const rest=[...vin].reduce((sum,c,i)=>sum+vinValue(c)*vinWeights[i],0)%11
  return vin[8]===(rest===10?'X':String(rest))
}

// Prefer structured specs. Never decode a model number as engine displacement.
export function listingSpecs(row){
  const value=x=>typeof x==='string'&&!/^(unknown|n\/a)$/i.test(x.trim())?x.trim():''
  const name=row.name||''
  const trim=value(row.trim)||name.match(/\b(?:F[ -]?Sport|Grand Touring(?: Reserve)?|Touring|Limited|Premium(?: Plus)?|Signature|EX-?L|Type [SR]|Advance|XSE|XLE|Luxe|STI|A-Spec|Technology)(?: Package)?\b/i)?.[0]
  const engine=value(row.engine)||value(row.modelEngine)||name.match(/\b(?:[1-9]\.\d\s?(?:L|T)(?:\s+(?:turbo\s+)?(?:V-?[68]|I-?4))?|V-?[68]|I-?4)\b/i)?.[0]
  return {trim,engine}
}

export {applyChecks,compareAsks,rank,reasons,priority,sortMatches,shortlist,openCheck,vehicleKey,minorRepair,needsReview,titleRisk,fairGap} from './ranking.mjs'

export const bodyType=name=>/coupe|convertible|roadster|miata|hatch|wagon|SUV|truck|pickup|\b[SG]X\b|Element|utility|4runner|tundra/i.test(name)?'Other':
  /sedan|\b(?:IS|GS) ?(?:2\d\dt?|3\d\d)?\b|Q50|TLX|WRX|Avalon/i.test(name)?'Sedan':'Unknown'

export function screen(item,now=Date.now(),center){
  const link=listingLink(item.url)
  if(!link || item.auction || (item.status && item.status!=='active') ||
     /branded|salvage|rebuilt|lemon|flood|junk|parts|reconstruct/i.test(item.titleStatus||'')) return null
  const {url,source}=link
  const owner=source==='PrivateAuto'||item.owner===true||source==='Craigslist'&&url.includes('/cto/')
  const seen=Date.parse(item.seen)
  const age=(now-seen)/86400000
  if(!url || !japanese.test(item.name) || redFlag.test(item.name) ||
     /\b(?:GSX-?R?\d*|Hayabusa|CBR\d*|Gold Wing|motorcycle|motorbike|ATV|Dirt Bike)\b/i.test(item.name) ||
     !Number.isFinite(age) || age>30 || age< -1 ||
     !(inBudget({price:item.price}) && item.miles>=1000 && item.miles<=150000) ||
     !Number.isFinite(item.lat) || !Number.isFinite(item.lon) ||
     !item.city || !/[, ]GA$/i.test(item.city)) return null
  const distance=milesFrom(item.lat,item.lon,center)
  if(distance>searchMiles) return null
  const name=item.name.replaceAll('\\/','/').replace(/\s+/g,' ').trim()
  return {url,name,seen:item.seen.slice(0,10),distance:Math.round(distance*10)/10,
    source,owner,group:owner?'owners':'inbox',
    vin:/^[A-HJ-NPR-Z0-9]{17}$/.test(item.vin||'')?item.vin:undefined,
    city:item.city.replace(/,? GA$/i,''),miles:item.miles,price:item.price,
    ...Object.fromEntries(['engine','transmission','exterior','interior'].filter(key=>typeof item[key]==='string'&&item[key].length<100).map(key=>[key,item[key]])),
    claimedClean:item.titleStatus==='clean',photo:item.photo,links:{Index:'https://carsearch.pro/?listing='+encodeURIComponent(item.id)},
    body:bodyType(name),clean:false,headline:'Index match',note:(item.titleStatus==='clean'?'Index suggests a clean title. ':'')+'Confirm seller type, cash price, odometer, title, damage and service records in the original ad.'}
}
