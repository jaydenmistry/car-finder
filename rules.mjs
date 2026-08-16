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
  if(host==='privateauto.com' && /^\/listing\/[a-z0-9-]+\/?$/i.test(path))
    return {source:'PrivateAuto',url:'https://privateauto.com'+path.replace(/\/$/,'')}
  if(/^(?:[a-z]+\.)?craigslist\.org$/.test(host) && (/^\/view\/d\/[a-z0-9-]+\/[a-z0-9]+\/?$/i.test(path) || /^\/(?:[a-z]+\/)?ct[oad]\/d\/[a-z0-9-]+\/\d+\.html$/i.test(path)))
    return {source:'Craigslist',url:url.origin+path}
  return null
}

// Prefer structured specs. Never decode a model number as engine displacement.
export function listingSpecs(row){
  const value=x=>typeof x==='string'&&!/^(unknown|n\/a)$/i.test(x.trim())?x.trim():''
  const name=row.name||''
  const trim=value(row.trim)||name.match(/\b(?:F[ -]?Sport|Grand Touring(?: Reserve)?|Touring|Limited|Premium(?: Plus)?|Signature|EX-?L|Type [SR]|Advance|XSE|XLE|Luxe|STI|A-Spec|Technology)(?: Package)?\b/i)?.[0]
  const engine=value(row.engine)||value(row.modelEngine)||name.match(/\b(?:[1-9]\.\d\s?(?:L|T)(?:\s+(?:turbo\s+)?(?:V-?[68]|I-?4))?|V-?[68]|I-?4)\b/i)?.[0]
  return {trim,engine}
}

export function reasons(row) {
  // Preference points express what to look at first, not an appraisal.
  const year=Number(row.name.match(/\b(?:19|20)\d{2}\b/)?.[0])||2000
  const strong=row.hp ? row.hp>=230 :
    /\b(?:WRX|STI|350|V-?6|Q50|G37|2\.0T|Turbo|Type R|Mazdaspeed\d?|Si|3\.7|3\.0t|3\.5|Avalon)\b/i.test(row.name+' '+(row.engine||''))
  const trim=/\b(?:F[ -]?Sport|Limited|Premium|Touring|Signature|EX-?L|Type S|Advance|XSE|XLE|Luxe|STI|Type R|A-Spec|Technology)\b/i.test(row.name)
  const target=/\bAccord\b/i.test(row.name) && /\bTouring\b/i.test(row.name) && /2\.0T/i.test(row.name)
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
  const reference=row.localRef||row.guide
  const value=reference ? clamp((reference-row.price)/reference*75,-16,row.localRef||row.manual?16:8) :
    ({EXCELLENT:9,GREAT:5,FAIR:0,HIGH:-12}[row.rating]||0)
  const factors={
    Sedan:row.body==='Sedan'?12:0,'Power':strong?12:0,'300+ hp':row.hp>=300?6:0,'Modified':row.modified?-13:0,'Higher trim':trim?13:0,
    Lexus:/\blexus\b/i.test(row.name)?11:0,'Accord Touring 2.0T':target?12:0,
    'Model year':clamp((year-2010)*1.8,0,20),'Lower mileage':clamp((150000-row.miles)/4000,0,25),
    'Price comparison':value,'Budget':clamp((15000-row.price)/800,-7,6),
    'Clean title reported':row.clean?8:0,'History concerns':row.damage||row.accidents>0?-9:0,
    'Price cut':row.drop?clamp(row.drop/250,0,5):0,
    'Odometer check':year<2015 && row.miles<15000?-25:0
  }
  return Object.entries(factors).map(([factor,n])=>[factor,Math.round(n)]).filter(([,n])=>n)
}

export function priority(row){
  return reasons(row).reduce((sum,[,n])=>sum+n,0)
}

export function screen(item,now=Date.now(),center){
  const link=listingLink(item.url)
  if(!link || item.auction || (item.status && item.status!=='active') ||
     /branded|salvage|rebuilt|lemon|flood|junk|parts|reconstruct/i.test(item.titleStatus||'')) return null
  const {url,source}=link
  const owner=source==='PrivateAuto'
  const seen=Date.parse(item.seen)
  const age=(now-seen)/86400000
  if(!url || !japanese.test(item.name) || redFlag.test(item.name) ||
     !Number.isFinite(age) || age>30 || age< -1 ||
     !(item.price>=3000 && item.price<20000 && item.miles>=1000 && item.miles<=150000) ||
     !Number.isFinite(item.lat) || !Number.isFinite(item.lon) ||
     !item.city || !/[, ]GA$/i.test(item.city)) return null
  const distance=milesFrom(item.lat,item.lon,center)
  if(distance>searchMiles) return null
  const name=item.name.replaceAll('\\/','/').replace(/\s+/g,' ').trim()
  const body=/coupe|convertible|roadster|miata|hatch|wagon|SUV|truck|pickup|\b[SG]X\b|Element|utility|4runner|tundra/i.test(name)
      ? 'Other' : /sedan|\b(?:IS|GS) ?(?:2\d\dt?|3\d\d)?\b|Q50|TLX|WRX|Avalon/i.test(name) ? 'Sedan' : 'Unknown'
  return {url,name,seen:item.seen.slice(0,10),distance:Math.round(distance*10)/10,
    source,owner,group:owner?'owners':'inbox',
    vin:/^[A-HJ-NPR-Z0-9]{17}$/.test(item.vin||'')?item.vin:undefined,
    city:item.city.replace(/,? GA$/i,''),miles:item.miles,price:item.price,
    photo:item.photo,links:{Index:'https://carsearch.pro/?listing='+encodeURIComponent(item.id)},
    body,clean:false,headline:'Index match',note:(item.titleStatus==='clean'?'Index suggests a clean title. ':'')+'Confirm seller type, cash price, odometer, title, damage and service records in the original ad.'}
}

export function sortMatches(rows) {
  return [...rows].sort((a,b)=>priority(b)-priority(a) || a.miles-b.miles || a.price-b.price)
}

export function shortlist(row,{beforeFirstScan=false}={}){
  if(!row.track && !(beforeFirstScan && row.snapshot && row.group==='picks'))return false
  if(!row.clean || row.sold || row.inactive || row.group==='avoid' ||
    row.body!=='Sedan' || row.damage || row.accidents>0 || row.rating==='HIGH' ||
    row.modified || (row.mpg && parseInt(row.mpg)<=15))return false
  return priority(row)>=60 && reasons(row).some(([k])=>k==='Power'||k==='Higher trim')
}
