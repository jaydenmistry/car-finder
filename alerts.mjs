import {timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {cityDistance} from './location.mjs'
import {bodyType,listingLink,japanese,realVin,redFlag,searchMiles} from './rules.mjs'
import {fillSpecs} from './specs.mjs'
import {inBudget} from './cars.mjs'
import {carTitle,titleMiles,wrongAd} from './titles.mjs'

const towns=Object.keys(JSON.parse(readFileSync(new URL('./cities.json',import.meta.url))))
  .filter(t=>/^[a-z .'-]+$/i.test(t)).sort((a,b)=>b.length-a.length)
const anyTown='\\b('+towns.map(t=>t.replaceAll('.','\\.')).join('|')+')'
const cityPattern=new RegExp(anyTown+',?\\s+GA\\b','i'),townPattern=new RegExp(anyTown+'\\b','i')
const number=v=>v?Number(String(v).replaceAll(',','')):undefined
const numeric=v=>Number.isInteger(v)?v:undefined

export function webhookAllowed(secret,header){
  if(!secret||secret.length<32||!header)return false
  const want=Buffer.from('Bearer '+secret),got=Buffer.from(header)
  return got.length===want.length&&timingSafeEqual(got,want)
}

// A Craigslist link starts with the town of the ad, as in /view/d/peachtree-corners-2015-lexus-is-350/.
function fromLink(url){
  const words=url.match(/\/d\/([\w-]+)\//)?.[1].replaceAll('-',' ').toLowerCase()||''
  const town=towns.find(name=>words.startsWith(name.replaceAll('-',' ')+' '))
  return {town,title:town?words.slice(town.length+1):words}
}
const knownTown=city=>{const name=typeof city==='string'?city.trim().toLowerCase().replace(/,? ga$/,''):'';return towns.includes(name)?name:undefined}

// Only canonical, supported links survive. Never follow an email redirect or save email bodies.
function lead(fields,now=new Date().toISOString()){
  const link=listingLink(fields?.url)
  if(!link)return
  if(link.source==='Craigslist'){
    // Owners type these titles themselves, and the alert names the place in brackets or not at all.
    const slug=fromLink(link.url),titles=[fields.title,fields.name,slug.title].filter(title=>typeof title==='string')
    if(titles.some(title=>redFlag.test(title)||wrongAd.test(title)))return
    fields={...fields,name:titles.map(title=>carTitle(title)).find(Boolean),miles:fields.miles??titleMiles(titles.join(' ')),
      city:knownTown(fields.city)||slug.town||String(fields.where||'').match(townPattern)?.[1]}
  }
  // A Craigslist ad counts as private until its link, its search or its text says dealer. That way it waits for a title check.
  const dealer=link.source==='Craigslist'&&(link.url.includes('/ctd/')||fields.seller==='dealer')
  const owner=link.source==='PrivateAuto'||link.source==='Craigslist'&&!dealer||fields.owner===true
  const result={...link,owner,seen:now.slice(0,10)}
  if(dealer)result.seller='dealer'
  const name=typeof fields.name==='string'?fields.name.trim():''
  if(redFlag.test(name))return
  const price=numeric(fields.price),miles=numeric(fields.miles)
  if(price!==undefined&&!inBudget({price})||miles!==undefined&&(miles<1000||miles>150000))return
  if(price)result.price=price
  if(miles)result.miles=miles
  const city=knownTown(fields.city)
  if(city){
    const distance=cityDistance(city)
    if(distance===null||distance>searchMiles)return
    result.city=city;result.distance=Math.round(distance*10)/10
  }
  if(japanese.test(name.split(' ')[1])&&/^(?:19|20)\d\d [\w .+-]{3,72}$/.test(name))result.name=name
  if(!result.city||!result.name||!price||!miles)return result
  const vin=link.source==='CARFAX'?link.url.split('/').at(-1):typeof fields.vin==='string'&&/^[A-HJ-NPR-Z0-9]{17}$/.test(fields.vin)?fields.vin:undefined
  return {...result,complete:true,fromAlert:true,vin,group:owner?'owners':'inbox',clean:false,
    body:bodyType(name),note:'Imported from a saved search. Verify the ad, seller and title.'}
}

// Imported ads get the same new-arrival and price-drop marks as scanned ones.
export function dated(listing,now=Date.now()){
  const recent=when=>now-Date.parse(when)<7*86400000,{first,prices=[]}=listing.track||{}
  const [before,last]=prices.slice(-2)
  const drop=last&&last.price<before.price&&recent(last.at)?before.price-last.price:undefined
  return listing.complete?fillSpecs({...listing,fresh:!!first&&recent(first),drop}):listing
}

const sound=miles=>Number.isInteger(miles)&&miles>=1000&&miles<=150000
// The mileage someone read off the ad completes a car that arrived without one, and a typo in it can be corrected.
export function withMiles(listing,miles){
  if(listing.complete)return sound(miles)?{...listing,miles}:undefined
  const row=sound(miles)&&lead({...listing,miles})
  return row?.complete?{...row,seen:listing.seen}:undefined
}

function fragments(message,flagged){
  const text=message.replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ')
  // Keep links with the text in their own card. Ambiguous multi-ad blocks become links only.
  const chunks=text.split(/<\/(?:tr|li|article)>|<hr\b[^>]*>|^\s*[=-]{10,}\s*$|\n\s*\n/gim)
  // Craigslist names the seller type once, in the link to the whole search.
  const fields=[],dealers=/[?&]purveyor=dealer\b/.test(text)
  for(const block of chunks){
    const links=[...new Set((block.match(/https:\/\/[^\s<>"']+/gi)||[]).map(s=>listingLink(s.replace(/[.,;)]+$/,''))?.url).filter(Boolean))]
    if(links.length!==1){fields.push(...links.map(url=>({url})));continue}
    const plain=block.replace(/<[^>]*>|https?:\/\/\S+/gi,' ').replace(/\s+/g,' ')
    if(redFlag.test(plain)){flagged.add(links[0]);continue}
    const craigslist=listingLink(links[0]).source==='Craigslist'
    const match=plain.match(/\b(?:19|20)\d{2}\s+(?:Lexus|Infiniti|Toyota|Acura|Honda|Mazda\d*|Subaru|Mitsubishi|Nissan|Scion|Suzuki)\b(?: [\w.+-]+){1,5}/i)
    const city=plain.match(cityPattern)?.[1]
    const name=match?.[0].split(/ (?:price|mileage|miles|in|for|at|\d{4,})\b/i)[0].trim()
    fields.push({url:links[0],name,title:craigslist?plain.split('$')[0]:undefined,city,where:plain.match(/\$\s*[\d,]+\s*\(([^)]*)\)/)?.[1],
      price:number((plain.match(/[-–]\s*\$\s*([\d,]+)\s*(?:\([^)]*\))?\s*$/)||plain.match(/\$\s*([\d,]+)/))?.[1]),
      miles:number(plain.match(/\b([\d,]+)\s*(?:mi|miles)\b/i)?.[1]),
      vin:plain.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g)?.find(realVin),owner:/\b(?:private seller|for sale by owner)\b/i.test(plain),seller:craigslist&&(dealers||/^\s*dealer\b/im.test(block))?'dealer':undefined})
  }
  return fields
}
export function parseAlerts(body,now=new Date().toISOString()){
  const entries=Array.isArray(body.listings)?body.listings.slice(0,50):[],flagged=new Set()
  for(const mail of [body.text,body.html])if(typeof mail==='string')entries.push(...fragments(mail,flagged))
  // An email says everything twice, as text and as a page. Each version can know something the other does not.
  const ads=new Map()
  for(const entry of entries){
    const url=listingLink(entry?.url)?.url
    if(!url||flagged.has(url))continue
    const before=ads.get(url)||{}
    ads.set(url,{...entry,...Object.fromEntries(Object.entries(before).filter(([,value])=>value!==undefined&&value!==false))})
  }
  return read([...ads.values()],now).slice(0,50)
}
// Owners often post the same car again under a new link. Name, price and town tell.
export const postedAs=row=>row.source==='Craigslist'&&row.name&&row.price?[row.name,row.price,row.city].join():''
// Two finished cars that look alike are only the same one if their mileage agrees.
export const sameCarAgain=(row,before)=>!!before&&!(row.complete&&before.complete&&row.miles!==before.miles)
function read(entries,now){
  const posted=new Set()
  return entries.map(entry=>lead(entry,now)).filter(row=>{
    if(!row)return false
    const car=postedAs(row)
    return !car||!posted.has(car)&&posted.add(car)
  })
}
// Ads still waiting for details are worth another look after an update, which may understand more of them.
export function reread(listings){
  const again=new Map(read(listings).map(row=>[row.url,row]))
  return new Map(listings.map(old=>[old.url,again.has(old.url)?{...again.get(old.url),seen:old.seen,track:old.track}:null]))
}
