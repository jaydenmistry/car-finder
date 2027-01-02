import {timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cityDistance} from './location.mjs'
import {listingLink,japanese,realVin,redFlag,searchMiles} from './rules.mjs'
import {fillSpecs} from './specs.mjs'
import {inBudget} from './cars.mjs'

const towns=Object.keys(JSON.parse(readFileSync(new URL('./cities.json',import.meta.url))))
  .filter(t=>/^[a-z .'-]+$/i.test(t)).sort((a,b)=>b.length-a.length)
const cityPattern=new RegExp('\\b('+towns.map(t=>t.replaceAll('.','\\.')).join('|')+'),?\\s+GA\\b','i')
const number=v=>v?Number(String(v).replaceAll(',','')):undefined
const numeric=v=>Number.isInteger(v)?v:undefined

export function webhookAllowed(secret,header){
  if(!secret||secret.length<32||!header)return false
  const want=Buffer.from('Bearer '+secret),got=Buffer.from(header)
  return got.length===want.length&&timingSafeEqual(got,want)
}

// Only canonical, supported links survive. Never follow an email redirect or save email bodies.
function lead(fields,now){
  const link=listingLink(fields?.url)
  if(!link)return
  const owner=link.source==='PrivateAuto'||link.source==='Craigslist'&&link.url.includes('/cto/')||fields.owner===true
  const result={...link,owner,seen:now.slice(0,10)}
  const name=typeof fields.name==='string'?fields.name.trim():''
  if(redFlag.test(name))return
  const price=numeric(fields.price),miles=numeric(fields.miles)
  if(price!==undefined&&!inBudget({price})||miles!==undefined&&(miles<1000||miles>150000))return
  if(price)result.price=price
  if(miles)result.miles=miles
  const city=typeof fields.city==='string'?fields.city.trim().toLowerCase().replace(/,? ga$/,''):''
  if(towns.includes(city)){
    const distance=cityDistance(city)
    if(distance===null||distance>searchMiles)return
    result.city=city;result.distance=Math.round(distance*10)/10
  }
  if(japanese.test(name.split(' ')[1])&&/^(?:19|20)\d\d [\w .+-]{3,72}$/.test(name))result.name=name
  if(!result.city||!result.name||!price||!miles)return result
  const vin=link.source==='CARFAX'?link.url.split('/').at(-1):typeof fields.vin==='string'&&/^[A-HJ-NPR-Z0-9]{17}$/.test(fields.vin)?fields.vin:undefined
  return {...result,complete:true,fromAlert:true,vin,group:owner?'owners':'inbox',clean:false,
    body:/\bsedan\b/i.test(name)?'Sedan':'Unknown',note:'Imported from a saved search. Verify the ad, seller and title.'}
}

// Imported ads get the same new-arrival and price-drop marks as scanned ones.
export function dated(listing,now=Date.now()){
  const recent=when=>now-Date.parse(when)<7*86400000,{first,prices=[]}=listing.track||{}
  const [before,last]=prices.slice(-2)
  const drop=last&&last.price<before.price&&recent(last.at)?before.price-last.price:undefined
  return listing.complete?fillSpecs({...listing,fresh:!!first&&recent(first),drop}):listing
}

function fragments(message){
  const text=message.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ')
  // Keep links with the text in their own card. Ambiguous multi-ad blocks become links only.
  const chunks=text.split(/<\/(?:tr|li|article)>|\n\s*\n/ig)
  const fields=[]
  for(const block of chunks){
    const links=[...new Set((block.match(/https:\/\/[^\s<>"']+/gi)||[]).map(s=>listingLink(s.replace(/[.,;)]+$/,''))?.url).filter(Boolean))]
    if(links.length!==1){fields.push(...links.map(url=>({url})));continue}
    const plain=block.replace(/<[^>]*>|https?:\/\/\S+/gi,' ').replace(/\s+/g,' ')
    if(redFlag.test(plain))continue
    const match=plain.match(/\b(?:19|20)\d{2}\s+(?:Lexus|Infiniti|Toyota|Acura|Honda|Mazda\d*|Subaru|Mitsubishi|Nissan|Scion|Suzuki)\b(?: [\w.+-]+){1,5}/i)
    const city=plain.match(cityPattern)?.[1]
    const name=match?.[0].split(/ (?:price|mileage|miles|in|for|at|\d{4,})\b/i)[0].trim()
    fields.push({url:links[0],name,city,price:number(plain.match(/\$\s*([\d,]+)/)?.[1]),
      miles:number(plain.match(/\b([\d,]+)\s*(?:mi|miles)\b/i)?.[1]),
      vin:plain.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g)?.find(realVin),owner:/\b(?:private seller|for sale by owner)\b/i.test(plain)})
  }
  return fields
}
export function parseAlerts(body,now=new Date().toISOString()){
  const entries=Array.isArray(body.listings)?body.listings.slice(0,50):[]
  for(const mail of [body.text,body.html])if(typeof mail==='string')entries.push(...fragments(mail))
  const unique=new Map()
  for(const input of entries){
    const item=lead(input,now)
    if(item&&(!unique.has(item.url)||item.complete))unique.set(item.url,item)
    if(unique.size>=50)break
  }
  return [...unique.values()]
}
