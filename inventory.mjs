import {launch} from './browser.mjs'
import {japanese,redFlag,searchMiles} from './rules.mjs'
import {cityDistance} from './location.mjs'

const cruiser='https://atlantacarcruiser.com/inventory/search'
const choice='https://www.1stchoiceautosga.com/newandusedcars?clearall=1'
const nissan='https://www.mynissanmarietta.com/used-cars-under-20000-for-sale'
const best='https://www.atlantabestusedcars.com/cars'
const vc='https://www.vccarsg.com/inventory'
const georgia='https://www.georgiacarcompany.com/newandusedcars'
const luxury='https://www.gwinnettluxurymotors.com/cars-for-sale'
const number=text=>Number(String(text??'').replace(/[$,\s]/g,''))
const validVin=vin=>/^[A-HJ-NPR-Z0-9]{17}$/.test(vin||'')
function inventoryAd(site,ad){
  const distance=cityDistance(ad.city)
  if(!validVin(ad.vin)||!japanese.test(ad.name)||redFlag.test(ad.name)||
    !(distance!==null&&distance<=searchMiles&&ad.price>=3000&&ad.price<20000&&ad.miles>=1000&&ad.miles<=150000))return
  if(!URL.canParse(ad.url,site))return
  const u=new URL(ad.url,site)
  if(u.origin!==new URL(site).origin||u.username||u.password||!/^\/(inventory|vdp)\//i.test(u.pathname))return
  const carfax=/^https:\/\/www\.carfax\.com\/vehiclehistory\/[\w\/-]+/.test(ad.carfax||'')?ad.carfax:undefined
  const body=ad.body||(/\b(?:ES|IS|GS|TLX|RLX|Camry|Avalon|Q50|Maxima|Sentra|Altima|Versa)\b/i.test(ad.name)?'Sedan':'Unknown')
  return {...ad,body,url:u.href,carfax,group:'pending',clean:false,direct:true,
    source:ad.dealer,distance:Math.round(distance*10)/10,price:Math.round(ad.price),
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
  const rows=[]
  for(const r of inventory.results){
    if(r.status!=='active'||r.condition!=='Pre-owned'||r.dealer?.state!=='GA'||!r.url?.toUpperCase().includes(r.vin))continue
    const photos=[r.featuredphoto,...(r.photos||[])].filter(x=>typeof x==='string'&&x.startsWith('https://static.overfuel.com/')).slice(0,20)
    const ad=inventoryAd(site,{name:r.title,vin:r.vin,city:r.dealer.city,dealer:r.dealer.name,stock:r.stocknumber,
      url:r.url,price:number(r.price),miles:number(r.mileage),seen:r.inventorydate?.slice(0,10),
      photo:photos[0],photos,trim:r.trim,engine:r.enginesize,body:r.body,drive:r.drivetrainstandard,
      exterior:r.exteriorcolor,interior:r.interiorcolor,fuel:r.fuel,cityMpg:r.mpgcity,highwayMpg:r.mpghwy,
      hp:Number.isInteger(r.maxhorsepower)?r.maxhorsepower:undefined})
    if(ad)rows.push(ad)
  }
  return {rows,total:inventory.meta?.total,returned:inventory.results.length}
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

export function parseLuxury(html){
  const links=new Map()
  for(const card of html.split(/<li class="vehicle-card /).slice(1)){
    const path=card.match(/href="(\/Inventory\/Details\/[\da-f-]+)"/i)?.[1]
    if(path)links.set(path,reportHref(card))
  }
  const rows=[]
  for(const script of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)){
    if(!script[1].includes('vehicleIdentificationNumber'))continue
    const v=JSON.parse(script[1])
    if(!URL.canParse(v.url)||!links.has(new URL(v.url).pathname)||v.offers?.availability!=='InStock'||v.offers.priceCurrency!=='USD')continue
    const engine=v.vehicleEngine
    const ad=inventoryAd(luxury,{name:[v.name,v.vehicleConfiguration].filter(Boolean).join(' '),url:v.url,
      body:v.bodyType,vin:v.vehicleIdentificationNumber,city:'Buford',dealer:'Gwinnett Luxury Motors',
      price:number(v.offers.price),miles:v.mileageFromOdometer?.unitCode==='SMI'?v.mileageFromOdometer.value:null,
      hp:engine?.enginePower?.unitText==='HP'?engine.enginePower.value:undefined,
      engine:engine?.engineDisplacement?.unitCode==='LTR'?engine.engineDisplacement.value+'L':undefined,
      transmission:v.vehicleTransmission,exterior:v.color,photo:/^https:\/\/cdn\d+\.carsforsale\.com\//.test(v.image)?v.image:undefined,
      carfax:links.get(new URL(v.url).pathname)})
    if(ad)rows.push(ad)
  }
  if(!links.size||!html.includes('vehicleIdentificationNumber'))throw Error('Inventory layout changed')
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
async function readInventory(site,maxPages){
  const items=[]
  for(let page=1;page<=maxPages;page++){
    const {rows,total,returned}=parseLocalInventory(await get(site+(page>1?'/page/'+page:'')),site)
    items.push(...rows)
    if(!returned||returned<25||25*page>=total)break
    await new Promise(resolve=>setTimeout(resolve,800))
  }
  return items
}
// Read only dealer-hosted pages. Fetch a few report links per rotation, reusing the
// links already observed for unchanged VINs. CARFAX itself is opened by the buyer.
async function readBest(previous=[]){
  const rows=await readInventory(best,12)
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
    await new Promise(resolve=>setTimeout(resolve,850))
    row.reportChecked=Date.now()
    try{row.carfax=detailReport(await get(row.url),row.vin)}
    catch{break}
  }
  return rows
}
export const localFeeds={
  'Atlanta Car Cruiser':readCruiser,
  'Nissan of Marietta':()=>readInventory(nissan,3),
  '1st Choice Autos':async()=>parseCards(await get(choice)),
  'VC Cars Gwinnett':async()=>parseCards(await get(vc),vc),
  'Georgia Car Company':async()=>parseCards(await get(georgia),georgia),
  'Gwinnett Luxury Motors':async()=>parseLuxury(await get(luxury)),
  'Atlanta Best Used Cars':readBest
}
export async function updateLocal(dealers,full=false){
  const keys=Object.keys(localFeeds).sort((a,b)=>(dealers[a]?.attempt||'').localeCompare(dealers[b]?.attempt||''))
  for(const key of keys.filter((key,i)=>full||i<2||!dealers[key]?.attempt)){
    const attempt=new Date().toISOString()
    try{
      const rows=await localFeeds[key](dealers[key]?.items)
      const items=[...new Map(rows.map(r=>[r.url,r])).values()]
      dealers[key]={attempt,checked:attempt,items}
      console.log(key,items.length,'direct listings')
    }catch{
      dealers[key]={...dealers[key],attempt,error:'Inventory unavailable'}
      console.warn(key,'could not read inventory')
    }
  }
}
