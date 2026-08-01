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
  const url=facebookLink(item.url)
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
    source:'Facebook',group:'inbox',city:item.city.replace(/,? GA$/i,''),miles:item.miles,price:item.price,
    photo:item.photo,links:{Index:'https://carsearch.pro/?listing='+encodeURIComponent(item.id)},
    body,clean:false,headline:'Index match',note:'Check the original ad for full cash price, exact odometer, body, title and damage. Service records and fuel economy are unconfirmed.'}
}

export function sortMatches(rows) {
  return [...rows].sort((a,b)=>priority(b)-priority(a) || a.miles-b.miles || a.price-b.price)
}

export function shortlist(row){
  if(!row.track || !row.clean || row.sold || row.inactive || row.group==='avoid' ||
    row.body!=='Sedan' || row.damage || row.accidents>0 || row.rating==='HIGH' ||
    row.modified || (row.mpg && parseInt(row.mpg)<=15))return false
  return priority(row)>=60 && reasons(row).some(([k])=>k==='Power'||k==='Higher trim')
}
