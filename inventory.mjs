import {launch} from './browser.mjs'
import {japanese,redFlag,searchMiles} from './rules.mjs'
import {cityDistance} from './location.mjs'

const cruiser='https://atlantacarcruiser.com/inventory/search'
const choice='https://www.1stchoiceautosga.com/newandusedcars?clearall=1'
const nissan='https://www.mynissanmarietta.com/used-cars-under-20000-for-sale'
const number=text=>Number(String(text??'').replace(/[$,\s]/g,''))
const validVin=vin=>/^[A-HJ-NPR-Z0-9]{17}$/.test(vin||'')
function inventoryAd(site,ad){
  const distance=cityDistance(ad.city)
  if(!validVin(ad.vin)||!japanese.test(ad.name)||redFlag.test(ad.name)||
    !(distance!==null&&distance<=searchMiles&&ad.price>=3000&&ad.price<20000&&ad.miles>=1000&&ad.miles<=150000))return
  const u=new URL(ad.url,site)
  if(u.origin!==new URL(site).origin||u.username||u.password||!/^\/(inventory|vdp)\//.test(u.pathname))return
  const carfax=/^https:\/\/www\.carfax\.com\/vehiclehistory\/[\w\/-]+/.test(ad.carfax||'')?ad.carfax:undefined
  const body=ad.body||(/\b(?:ES|IS|GS|TLX|RLX|Camry|Avalon|Q50|Maxima|Sentra|Altima|Versa)\b/i.test(ad.name)?'Sedan':'Unknown')
  return {...ad,body,url:u.href,carfax,group:'pending',clean:false,direct:true,
    source:ad.dealer,distance:Math.round(distance*10)/10,price:Math.round(ad.price),
    note:'Direct dealer inventory. Confirm title, history and the total cash price with the dealer.',
    links:{'Dealer inventory':site},headline:'Check title'}
}

export function parseLocalInventory(html){
  const json=html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
  const inventory=JSON.parse(json).props.pageProps.inventory
  if(!Array.isArray(inventory.results))throw Error('Inventory layout changed')
  const rows=[]
  for(const r of inventory.results){
    if(r.status!=='active'||r.condition!=='Pre-owned'||r.dealer?.state!=='GA'||!r.url?.toUpperCase().includes(r.vin))continue
    const photos=[r.featuredphoto,...(r.photos||[])].filter(x=>typeof x==='string'&&x.startsWith('https://static.overfuel.com/')).slice(0,20)
    const ad=inventoryAd(nissan,{name:r.title,vin:r.vin,city:r.dealer.city,dealer:r.dealer.name,stock:r.stocknumber,
      url:r.url,price:number(r.price),miles:number(r.mileage),seen:r.inventorydate?.slice(0,10),
      photo:photos[0],photos,trim:r.trim,engine:r.enginesize,body:r.body,drive:r.drivetrainstandard,
      exterior:r.exteriorcolor,interior:r.interiorcolor,fuel:r.fuel,cityMpg:r.mpgcity,highwayMpg:r.mpghwy,
      hp:Number.isInteger(r.maxhorsepower)?r.maxhorsepower:undefined})
    if(ad)rows.push(ad)
  }
  return {rows,total:inventory.meta?.total,returned:inventory.results.length}
}

export function parseChoice(html){
  const cards=html.split(/<div class="i09r_vehicle\s/).slice(1)
  if(!cards.length)throw Error('Inventory layout changed')
  return cards.flatMap(c=>{
    const ref=c.match(/<a aria-label="([^"]+)" href="(\/vdp\/[^"]+)"/)
    if(!ref)return []
    const field=key=>c.match(new RegExp('class="i09r_opt'+key+'">[^]*?</label>([^<]*)<'))?.[1]?.replace('&nbsp;',' ').trim()
    const ad=inventoryAd(choice,{name:ref[1].replaceAll('&amp;','&'),url:ref[2],vin:field('Vin'),miles:number(field('Mileage')),
      price:number(c.match(/data-sales-price="([^"]+)"/)?.[1]),stock:field('Stock'),city:'Smyrna',dealer:'1st Choice Autos',
      engine:field('Engine'),exterior:field('Color'),photo:c.match(/data-src="(https:\/\/imagescdn\.dealercarsearch\.com\/[^"]+)"/)?.[1],
      carfax:c.match(/href="(https:\/\/www\.carfax\.com\/vehiclehistory\/[^"]+)"/)?.[1]})
    return ad?[ad]:[]
  })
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
async function readNissan(){
  const items=[]
  for(let page=1;page<=3;page++){
    const {rows,total,returned}=parseLocalInventory(await get(nissan+(page>1?'/page/'+page:'')))
    items.push(...rows)
    if(!returned||returned<25||25*page>=total)break
    await new Promise(resolve=>setTimeout(resolve,800))
  }
  return items
}
export const localFeeds={
  'Atlanta Car Cruiser':readCruiser,
  'Nissan of Marietta':readNissan,
  '1st Choice Autos':async()=>parseChoice(await get(choice))
}
export async function updateLocal(dealers,full=false){
  const keys=Object.keys(localFeeds).sort((a,b)=>(dealers[a]?.attempt||'').localeCompare(dealers[b]?.attempt||''))
  for(const key of full?keys:keys.slice(0,1)){
    const attempt=new Date().toISOString()
    try{
      const rows=await localFeeds[key]()
      const items=[...new Map(rows.map(r=>[r.url,r])).values()]
      dealers[key]={attempt,checked:attempt,items}
      console.log(key,items.length,'direct listings')
    }catch{
      dealers[key]={...dealers[key],attempt,error:'Inventory unavailable'}
      console.warn(key,'could not read inventory')
    }
  }
}
