import {launch} from './browser.mjs'
import {japanese,redFlag,searchMiles} from './rules.mjs'
import {cityDistance} from './location.mjs'
import {inBudget,maxPrice,minPrice} from './cars.mjs'

const cruiser='https://atlantacarcruiser.com/inventory/search'
const choice='https://www.1stchoiceautosga.com/newandusedcars?clearall=1'
const nissan='https://www.mynissanmarietta.com/used-cars-under-'+maxPrice+'-for-sale'
const best='https://www.atlantabestusedcars.com/cars'
const vc='https://www.vccarsg.com/inventory'
const georgia='https://www.georgiacarcompany.com/newandusedcars'
const luxury='https://www.gwinnettluxurymotors.com/cars-for-sale'
// Franchise dealers on one shared website system. Every Nalley site lists the cars of the whole group.
export const franchises={
  'Jackson Acura':'https://www.jacksonacura.com','Acura Carland':'https://www.acuracarland.com',
  'Hennessy Lexus of Gwinnett':'https://www.lexusgwinnett.com','Nalley':'https://www.nalleyacura.com'
}
const number=text=>Number(String(text??'').replace(/[$,\s]/g,''))
const validVin=vin=>/^[A-HJ-NPR-Z0-9]{17}$/.test(vin||'')
function inventoryAd(site,ad){
  const distance=cityDistance(ad.city)
  if(!validVin(ad.vin)||!japanese.test(ad.name)||redFlag.test(ad.name)||
    !(distance!==null&&distance<=searchMiles&&inBudget(ad)&&ad.miles>=1000&&ad.miles<=150000))return
  if(!URL.canParse(ad.url,site))return
  const u=new URL(ad.url,site)
  if(u.origin!==new URL(site).origin||u.username||u.password||!/^\/(inventory|vdp|used|certified)\//i.test(u.pathname))return
  const carfax=/^https:\/\/www\.carfax\.com\/vehiclehistory\/[\w\/-]+/.test(ad.carfax||'')?ad.carfax:undefined
  const body=ad.body||(/\b(?:ES|IS|GS|TLX|RLX|Camry|Avalon|Q50|Maxima|Sentra|Altima|Versa)\b/i.test(ad.name)?'Sedan':'Unknown')
  return {...ad,body,url:u.href,carfax,group:'pending',clean:false,direct:true,
    source:ad.source||ad.dealer,distance:Math.round(distance*10)/10,price:Math.round(ad.price),
    note:'Direct dealer inventory. Confirm title, history and the total cash price with the dealer.',
    links:{'Dealer inventory':site},headline:'Check title'}
}

function pageData(html){
  const json=html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  return JSON.parse(json).props.pageProps
}

export function parseLocalInventory(html,site=nissan){
  const inventory=pageData(html).inventory
  if(!Array.isArray(inventory.results))throw Error('Inventory layout changed')
  const rows=[],refreshing=[]
  for(const r of inventory.results){
    if(r.status==='remove'||!(number(r.price)>0))refreshing.push(r.vin)
    if(r.status!=='active'||r.condition!=='Pre-owned'||r.dealer?.state!=='GA'||!r.url?.toUpperCase().includes(r.vin))continue
    const photos=[r.featuredphoto,...(r.photos||[])].filter(x=>typeof x==='string'&&x.startsWith('https://static.overfuel.com/')).slice(0,20)
    const ad=inventoryAd(site,{name:r.title,vin:r.vin,city:r.dealer.city,dealer:r.dealer.name,stock:r.stocknumber,
      url:r.url,price:number(r.price),miles:number(r.mileage),seen:r.inventorydate?.slice(0,10),
      photo:photos[0],photos,trim:r.trim,engine:r.enginesize,body:r.body,drive:r.drivetrainstandard,
      exterior:r.exteriorcolor,interior:r.interiorcolor,fuel:r.fuel,cityMpg:r.mpgcity,highwayMpg:r.mpghwy,
      hp:Number.isInteger(r.maxhorsepower)?r.maxhorsepower:undefined})
    if(ad)rows.push(ad)
  }
  return {rows,refreshing,total:inventory.meta?.total,returned:inventory.results.length}
}

// Match links within a single dealer card, even when adjacent vehicles have no report.
const reportHref=card=>card.match(/href=["'](https:\/\/www\.carfax\.com\/vehiclehistory\/[^"']+)["']/)?.[1]?.replaceAll('&amp;','&')
export function parseCards(html,site=choice){
  const [city,dealer]=site===vc?['Duluth','VC Cars Gwinnett']:
    site===georgia?['Lilburn','Georgia Car Company']:['Smyrna','1st Choice Autos']
  const cards=html.split(/<div class="(?:i09r_vehicle|i08r-invMainCell|invMainCell)\s/).slice(1)
  if(!cards.length)throw Error('Inventory layout changed')
  return cards.flatMap(c=>{
    const ref=c.match(/<a aria-label="([^"]+)" href="(\/vdp\/[^"]+)"/)
    if(!ref)return []
    const field=key=>c.match(new RegExp('class="i\\d+r_opt'+key+'">[^]*?</label>([^<]*)<'))?.[1]?.replace('&nbsp;',' ').trim()
    // Widget metadata can omit mandatory dealer fees. Use the visible asking price.
    const price=c.match(/<span class=['"]price-2['"]>\s*(\$[\d,]+(?:\.\d+)?)</)?.[1]
    const ad=inventoryAd(site,{name:ref[1].replaceAll('&amp;','&'),url:ref[2],vin:field('Vin'),miles:number(field('Mileage')),
      price:number(price),stock:field('Stock'),city,dealer,
      engine:field('Engine'),exterior:field('Color'),photo:c.match(/data-src=["'](https:\/\/imagescdn\.dealercarsearch\.com\/[^"']+)["']/)?.[1],
      carfax:reportHref(c)})
    return ad?[ad]:[]
  })
}

// Search results show the price with fees, but the VIN appears only on each car's own page.
export function luxuryCards(html){
  const cards=html.replace(/<!--[\s\S]*?-->/g,'').split(/<li class="vehicle-card /).slice(1)
  if(!cards.length)throw Error('Inventory layout changed')
  return cards.flatMap(card=>{
    const path=card.match(/href="(\/Inventory\/Details\/[\da-f-]+)"/i)?.[1]
    const name=card.match(/<h2 class="inventory-title">([\s\S]*?)<\/h2>/)?.[1].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
    if(!path||!name)return []
    return [{name,url:new URL(path,luxury).href,carfax:reportHref(card),
      price:number(card.match(/dollar-symbol[^>]*>\$<\/span>\s*([\d,]+)/)?.[1]),
      miles:number(card.match(/Mileage<\/div>\s*<div class="value">([\d,]+)/)?.[1])}]
  })
}
export function parseLuxury(html,card){
  for(const script of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)){
    if(!script[1].includes('vehicleIdentificationNumber'))continue
    const v=JSON.parse(script[1])
    if(v.url!==card.url||v.offers?.availability!=='InStock'||v.offers.priceCurrency!=='USD')continue
    const engine=v.vehicleEngine
    return inventoryAd(luxury,{name:[v.name,v.vehicleConfiguration].filter(Boolean).join(' '),url:v.url,
      body:v.bodyType,vin:v.vehicleIdentificationNumber,city:'Buford',dealer:'Gwinnett Luxury Motors',
      price:number(v.offers.price),miles:v.mileageFromOdometer?.unitCode==='SMI'?v.mileageFromOdometer.value:null,
      hp:engine?.enginePower?.unitText==='HP'?engine.enginePower.value:undefined,
      engine:engine?.engineDisplacement?.unitCode==='LTR'?engine.engineDisplacement.value+'L':undefined,
      transmission:v.vehicleTransmission,exterior:v.color,photo:/^https:\/\/cdn\d+\.carsforsale\.com\//.test(v.image)?v.image:undefined,
      carfax:card.carfax})
  }
}

// The object that starts at a position in the page's script.
function embedded(html,start){
  for(let i=start,depth=0,quoted=false;i<html.length;i++){
    const c=html[i]
    if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false}
    else if(c==='"')quoted=true
    else if(c==='{')depth++
    else if(c==='}'&&!--depth)return JSON.parse(html.slice(start,i+1))
  }
  throw Error('Inventory layout changed')
}
// Each car comes with its store, the price with and without the dealer's fees, and the dealer's own CARFAX link.
export function parseFranchise(html,name){
  const site=franchises[name],at=html.search(/DDC\.WS\.state\['ws-inv-data'\]\['[\w-]+'\]\s*=\s*\{/)
  const data=at<0?null:embedded(html,html.indexOf('{',at)).WIS
  if(!Array.isArray(data?.inventory)||!data.accounts||!Number.isInteger(data.pageInfo?.totalCount))throw Error('Inventory layout changed')
  const rows=data.inventory.flatMap(car=>{
    const store=data.accounts[car.accountId],[shown,raw]=[car.attributes,car.trackingAttributes].map(list=>Object.fromEntries((list||[]).map(x=>[x.name,x.value])))
    if(car.type!=='used'||store?.address?.state!=='GA')return []
    // Each dealer names the lines of its price differently, but the last one is the total and the fees say so.
    const lines=car.pricing?.dprice||[],price=number(lines.find(p=>p.isFinalPrice)?.value)
    const fees=lines.filter(p=>!p.isFinalPrice&&/\b(?:fees?|charge)\b/i.test(String(p.label).replace(/<[^>]*>/g,' '))).reduce((sum,p)=>sum+(number(p.value)||0),0)
    if(!inBudget({price:price-fees}))return []
    const title=[car.year,car.make,car.model,car.trim].filter(Boolean).join(' ').replace(/\b(?:LEXUS|INFINITI|ACURA)\b/g,w=>w[0]+w.slice(1).toLowerCase()).replace(/\b(\S+) \1\b/g,'$1')
    const [month,day,year]=String(car.inventoryDate).split('/'),badges=(car.callout||[]).filter(x=>/^https:\/\/www\.carfax\.com\/vehiclehistory\//.test(x.href||''))
    const ad=inventoryAd(site,{name:title,vin:car.vin,url:car.link,source:name,dealer:store.name,city:store.address.city,price,allIn:true,fees:fees||undefined,
      miles:number(raw.odometer),stock:car.stockNumber,seen:year?year+'-'+month+'-'+day:undefined,trim:car.trim,engine:shown.engine?.replace(/ (\d)$/,' $1-cylinder'),body:/sedan/i.test(car.bodyStyle||'')?'Sedan':'Other',
      transmission:shown.transmission,drive:/all|four|4/i.test(raw.driveLine||'')?'AWD':/front/i.test(raw.driveLine||'')?'FWD':/rear/i.test(raw.driveLine||'')?'RWD':undefined,
      exterior:shown.exteriorColor,interior:shown.interiorColor,cityMpg:number(raw.cityFuelEconomy)||undefined,highwayMpg:number(raw.highwayFuelEconomy)||undefined,
      photo:car.images?.[0]?.uri,photos:(car.images||[]).map(x=>x.uri).filter(uri=>/^https:\/\//.test(uri||'')).slice(0,20),
      carfax:badges[0]?.href,ownerCount:badges.some(x=>/1own/.test(x.imageSrc||''))?1:undefined})
    return ad?[{...ad,...(car.certified?{certified:true,note:'Certified by the dealer. '+ad.note}:{})}]:[]
  })
  return {rows,total:data.pageInfo.totalCount,returned:data.inventory.length}
}
export async function readFranchise(name,request=get,pause=wait){
  const query=new URLSearchParams({internetPrice:minPrice+'-'+(maxPrice-1),odometer:'1000-150000'}),rows=[]
  for(const make of ['Acura','Honda','INFINITI','Lexus','Mazda','Mitsubishi','Nissan','Subaru','Toyota'])query.append('make',make)
  let read=0,total=0
  for(let page=0;page<15;page++){
    if(page)await pause(2000)
    const batch=parseFranchise(await request(franchises[name]+'/used-inventory/index.htm?'+query+(read?'&start='+read:'')),name)
    rows.push(...batch.rows)
    read+=batch.returned
    total=batch.total
    if(!batch.returned||read>=total)break
  }
  if(read<total*.9)throw Error('Only '+read+' of '+total+' cars loaded')
  return rows
}

export function detailReport(html,vin){
  const car=pageData(html).vehicle?.results
  if(validVin(vin)&&car?.vin===vin&&/^https:\/\/www\.carfax\.com\/vehiclehistory\/[\w/-]+/.test(car.carfaxurl))return car.carfaxurl
}

export function cruiserAd(c){
  if(!c.url)return
  return inventoryAd(cruiser,{...c,city:'Lawrenceville',dealer:'Atlanta Car Cruiser',
    miles:number(c.miles),price:number(c.price)})
}

async function readCruiser(){
  const browser=await launch()
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(12000)
    // Only read the dealer's own inventory cards. Never request a report or tracking pixel.
    await page.route('**/*',r=>{
      const req=r.request(),host=new URL(req.url()).hostname
      return ['image','font','media'].includes(req.resourceType())||/(^|\.)carfax\.com$/i.test(host)?r.abort():r.continue()
    })
    await page.goto(cruiser,{waitUntil:'domcontentloaded'})
    const cards=page.locator('.narrow-inv-card-two')
    const items=[]
    for(let i=0;i<10;i++){
      await cards.first().waitFor()
      const batch=await cards.evaluateAll(els=>els.map(el=>{
        const field=key=>el.querySelector(key)?.textContent.split(':').at(-1).trim()
        return {vin:el.querySelector('[data-vin]')?.dataset.vin||el.querySelector('[data-carstory-vin]')?.dataset.carstoryVin,
          name:field('.title'),miles:field('.mileage'),price:field('.internet-price'),stock:field('.stock'),
          transmission:field('.transmission'),exterior:field('.extColor'),interior:field('.intColor'),
          photo:el.querySelector('.inv-pic')?.style.backgroundImage.match(/https:\/\/[^"')]+/)?.[0],
          url:el.querySelector('a[href*="/view/"]')?.href,carfax:el.querySelector('.carfax a')?.href}
      }))
      if(!batch.length)throw Error('Empty page')
      items.push(...batch.map(cruiserAd).filter(Boolean))
      const next=page.locator('.pagination .page.right:not(.faded)').first()
      if(!await next.isVisible())break
      await page.waitForTimeout(800)
      await next.click()
      await page.waitForFunction(url=>document.querySelector('.narrow-inv-card-two a[href*="/view/"]')?.href&&
        document.querySelector('.narrow-inv-card-two a[href*="/view/"]').href!==url,batch[0].url)
    }
    return items
  }finally{await browser.close()}
}
async function get(url){
  const res=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'})
  if(!res.ok)throw Error('HTTP '+res.status)
  return res.text()
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
// These sites print "Page: 2 of 7 (638 vehicles)" beside the results.
export async function readCards(site,request=get,pause=wait){
  const rows=[]
  for(let page=1,last=1;page<=last;page++){
    if(page>1)await pause(800)
    const url=new URL(site)
    url.searchParams.set('pagesize','96')
    if(page>1)url.searchParams.set('page',page)
    const html=await request(url.href)
    const [,current,pages]=html.match(/Page:\s*(\d+) of (\d+)/)||[]
    if(Number(current)!==page)throw Error('Page '+page+' did not load')
    last=Math.min(Number(pages),12)
    rows.push(...parseCards(html,site))
  }
  return rows
}
export async function readInventory(site,previous=[],request=get,pause=wait,maxPages=20){
  const items=[],refreshing=new Set()
  let read=0,total=0
  for(let page=1;page<=maxPages;page++){
    const load=async()=>parseLocalInventory(await request(site+(page>1?'/page/'+page:'')),site)
    let batch=await load()
    // A short page in the middle is a partial answer. Ask once more before moving on.
    if(batch.returned<25&&read+batch.returned<batch.total){
      await pause(2500)
      batch=await load()
    }
    items.push(...batch.rows)
    for(const vin of batch.refreshing)refreshing.add(vin)
    read+=batch.returned
    total=batch.total
    if(!batch.returned||read>=total)break
    await pause(800)
  }
  if(read<Math.min(total,maxPages*25)*.9)throw Error('Only '+read+' of '+total+' cars loaded')
  // While this platform refreshes its feed, it marks cars "remove" or blanks the price for a while.
  // A car from the last check stays through one refresh. Still marked the next time, it is gone.
  const listed=new Set(items.map(r=>r.vin))
  for(const old of previous)if(refreshing.has(old.vin)&&!listed.has(old.vin)&&!old.refreshing)items.push({...old,refreshing:true})
  return items
}
// Read only dealer-hosted pages. Fetch a few report links per rotation, reusing the
// links already observed for unchanged VINs. CARFAX itself is opened by the buyer.
async function readBest(previous=[]){
  const rows=await readInventory(best,previous)
  const known=new Map(previous.map(r=>[r.vin,r]))
  for(const row of rows){
    const old=known.get(row.vin)
    if(old?.url!==row.url)continue
    row.carfax=old.carfax
    row.reportChecked=old.reportChecked
  }
  const pending=rows.filter(r=>!r.carfax||Date.now()-r.reportChecked>7*86400000)
    .sort((a,b)=>(a.reportChecked||0)-(b.reportChecked||0))
  for(const row of pending.slice(0,10)){
    await wait(850)
    row.reportChecked=Date.now()
    try{row.carfax=detailReport(await get(row.url),row.vin)}
    catch{break}
  }
  return rows
}
// The next pages arrive over a live connection, so a browser has to turn them.
async function luxuryPages(){
  const browser=await launch()
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(12000)
    await page.route('**/*',r=>{
      const req=r.request(),host=new URL(req.url()).hostname
      return ['image','font','media'].includes(req.resourceType())||/(^|\.)(carfax|google|googletagmanager)\.com$/i.test(host)?r.abort():r.continue()
    })
    await page.goto(luxury,{waitUntil:'domcontentloaded'})
    const summary=await page.locator('[data-role="pager"]').first().innerText()
    const total=number(summary.match(/of\s+([\d,]+)\s+Results/)?.[1])
    const cards=new Map()
    const first=()=>page.locator('.vehicle-card a[href*="/Inventory/Details/"]').first().getAttribute('href')
    for(let i=0;i<12;i++){
      for(const card of luxuryCards(await page.content()))cards.set(card.url,card)
      const next=page.locator('[data-role="pager"] li:not(.disabled) > a[aria-label="Go to the next page"]').first()
      if(!await next.count())break
      const before=await first()
      await page.waitForTimeout(800)
      await next.click()
      await page.waitForFunction(old=>{
        const link=document.querySelector('.vehicle-card a[href*="/Inventory/Details/"]')
        return link&&link.getAttribute('href')!==old
      },before)
    }
    if(cards.size<total*.9)throw Error('Only '+cards.size+' of '+total+' cars loaded')
    return [...cards.values()]
  }finally{await browser.close()}
}
const affordable=r=>japanese.test(r.name)&&!redFlag.test(r.name)&&inBudget(r)&&r.miles>=1000&&r.miles<=150000
// A car's page is read once. Later checks refresh its price and mileage from the search results.
export async function readLuxury(previous=[],pages=luxuryPages,request=get,pause=wait){
  const known=new Map(previous.map(r=>[r.url,r])),rows=[]
  for(const card of (await pages()).filter(affordable)){
    const old=known.get(card.url)
    if(old){
      rows.push({...old,price:card.price,miles:card.miles,carfax:card.carfax||old.carfax})
      continue
    }
    await pause(700)
    const row=parseLuxury(await request(card.url),card)
    if(row)rows.push(row)
  }
  return rows
}
export const localFeeds={
  'Atlanta Car Cruiser':readCruiser,
  'Nissan of Marietta':previous=>readInventory(nissan,previous),
  '1st Choice Autos':()=>readCards(choice),
  'VC Cars Gwinnett':()=>readCards(vc),
  'Georgia Car Company':()=>readCards(georgia),
  'Gwinnett Luxury Motors':readLuxury,
  'Atlanta Best Used Cars':readBest,
  ...Object.fromEntries(Object.keys(franchises).map(name=>[name,()=>readFranchise(name)]))
}
// Losing half the cars at once is more likely a bad answer than a sale. Believe it the second time.
export const collapsed=(old,items)=>old?.items?.length>=10&&items.length<old.items.length/2&&!old.short
export async function updateLocal(dealers,full=false){
  const keys=Object.keys(localFeeds).sort((a,b)=>(dealers[a]?.attempt||'').localeCompare(dealers[b]?.attempt||''))
  for(const key of keys.filter((key,i)=>full||i<3||!dealers[key]?.attempt)){
    const attempt=new Date().toISOString()
    try{
      const rows=await localFeeds[key](dealers[key]?.items)
      const items=[...new Map(rows.map(r=>[r.url,r])).values()]
      if(collapsed(dealers[key],items)){
        dealers[key]={...dealers[key],attempt,short:true,error:'Partial inventory'}
        console.warn(key,'returned only',items.length,'listings. Keeping the previous check.')
        continue
      }
      dealers[key]={attempt,checked:attempt,scope:'all pages to $'+maxPrice,items}
      console.log(key,items.length,'direct listings')
    }catch(error){
      dealers[key]={...dealers[key],attempt,error:'Inventory unavailable'}
      console.warn(key,'could not read inventory.',error.message.split('\n')[0].slice(0,120))
    }
  }
}
