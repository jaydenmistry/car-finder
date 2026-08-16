import { launch } from './browser.mjs'
import { files } from './paths.mjs'
import { readOr,load } from './track.mjs'
import { listingLink } from './rules.mjs'

const text=value=>typeof value==='string'&&value.trim()&&!/^unknown$/i.test(value.trim())?value.trim().slice(0,120):undefined
const integer=value=>Number.isInteger(value)&&value>=0?value:undefined
const description=value=>typeof value==='string'?value.replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,'')
  .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi,'[email removed]')
  .replace(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g,'[phone removed]').trim().slice(0,4000):undefined
function photos(urls){
  return [...new Set(urls.filter(url=>{
    if(typeof url!=='string'||url.length>3000)return false
    try{
      const u=new URL(url)
      return u.protocol==='https:'&&!u.username&&!u.password&&!u.port
    }catch{return false}
  }))].slice(0,60)
}

export function dealerDetails(html,vin){
  const tag=html.match(/<script[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if(!tag)return
  const cards=JSON.parse(tag[1]).props?.pageProps?.__APOLLO_STATE__||{}
  const listing=Object.values(cards).find(c=>c?.__typename==='Listing'&&c.vehicle?.vin===vin)
  if(!listing)return
  const v=listing.vehicle,d=listing.vehicleDetails||{},overview=d.overview||{},history=d.vehicleHistory||{}
  const style=cards[v.style?.__ref]||v.style
  const specs=[...(d.specGroups||[]),...(d.featureGroups||[])].flatMap(g=>g.facets||[])
  const hp=Number(specs.find(x=>x.name==='Horsepower'&&x.units==='hp')?.value)
  const gallery=Object.values(listing).find(x=>x?.__typename==='ImageConnection')
  const features=['Technology','Comfort','Safety','Appearance'].flatMap(key=>
    (d['highlights'+key]||[]).map(text).filter(Boolean).slice(0,5))
  const warnings=[]
  if(history.isRentalCar)warnings.push('Rental use reported')
  if(history.isFleetCar)warnings.push('Fleet use reported')
  const title=history.titleInfo||{}
  const titleWarnings=[]
  if(title.isLemon)titleWarnings.push('Lemon history')
  if(title.isSalvage)titleWarnings.push('Salvage history')
  if(title.isTheftRecovered)titleWarnings.push('Theft recovery')
  return {
    photoCount:integer(gallery?.totalCount),
    photos:photos((gallery?.edges||[]).map(e=>e.node?.url).filter(u=>u?.startsWith('https://listings-prod.tcimg.net/'))),
    trim:text(style?.trimLevel||cards[style?.trim?.__ref]?.name),hp:hp>0?integer(hp):undefined,
    engine:text(v.engine),transmission:text(v.transmission),fuel:text(v.fuelType),
    drive:text(overview.driveTypeAcronym),exterior:text(v.exteriorColor?.name),interior:text(v.interiorColor?.name),
    cityMpg:integer(v.mpg?.city),highwayMpg:integer(v.mpg?.highway),mpg:integer(v.mpg?.combined),
    ownerCount:integer(history.ownerCount),accidents:integer(history.accidentCount),warnings,titleWarnings,
    reportDate:text(history.reportPullDate),features:[...new Set(features)],description:description(v.sellerNotes)
  }
}

export function indexDetails(raw,id,url){
  const ad=[raw].flat().find(r=>r?.id===id&&listingLink(r.listing_url)?.url===url)
  if(!ad)return
  return {
    photos:photos([ad.primary_image_url,...(Array.isArray(ad.image_urls)?ad.image_urls:[])]),
    description:description(ad.description),engine:text(ad.engine||ad.factory_engine),
    transmission:text(ad.transmission||ad.factory_transmission),drive:text(ad.drivetrain),
    exterior:text(ad.exterior_color||ad.factory_exterior_color),interior:text(ad.interior_color||ad.factory_interior_color),
    titleStatus:text(ad.title_status),sold:ad.listing_status==='sold'||!!ad.sold_at
  }
}

async function readIndex(id,url){
  const browser=await launch()
  try{
    const page=await browser.newPage()
    await page.route('**/*',route=>['image','font','media'].includes(route.request().resourceType())?route.abort():route.continue())
    const [response]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==='/rest/v1/listings'&&r.ok(),{timeout:12000}),
      page.goto('https://carsearch.pro/?listing='+id,{waitUntil:'domcontentloaded',timeout:12000})
    ])
    return indexDetails(await response.json(),id,url)
  }finally{await browser.close()}
}

// Look up only a known ad. Build outbound URLs from a validated VIN or index ID.
export async function lookup(row){
  if(!row||row.inactive||row.sold)return
  if(row.source==='TrueCar'&&/^[A-HJ-NPR-Z0-9]{17}$/.test(row.vin)){
    const response=await fetch('https://www.truecar.com/used-cars-for-sale/listing/'+row.vin+'/',{
      redirect:'error',signal:AbortSignal.timeout(10000)})
    if(response.ok)return dealerDetails(await response.text(),row.vin)
    return
  }
  const id=row.links?.Index?.match(/^https:\/\/carsearch\.pro\/\?listing=([a-f\d-]{36})$/i)?.[1]
  if(id)return readIndex(id,row.url)
}

const cache=new Map()
let running=0
export async function listingDetails(url){
  if(typeof url!=='string'||url.length>2000)return
  const cached=cache.get(url)
  if(cached?.until>Date.now())return cached.result
  if(running>=2)return
  running++
  try{
    const reviewed=(await load('review.json')).find(r=>r.url===url)
    const record=(await readOr(files.tracking,{})).records?.[url]
    if(record?.missing)return
    const row=reviewed||record?.row
    if(!row||row.url!==url)return
    const result=await lookup(row)
    if(result){
      if(cache.size>=60)cache.delete(cache.keys().next().value)
      cache.set(url,{result,until:Date.now()+15*60000})
    }
    return result
  }finally{running--}
}
