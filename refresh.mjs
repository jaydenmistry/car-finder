import { updateLocal } from './inventory.mjs'
import { maxPrice, minPrice } from './cars.mjs'
import { center, unknownTowns } from './location.mjs'
import { files, prepareData } from './paths.mjs'
// Use the public Advanced Search in a fresh Chromium context. No Facebook
// credentials or messages. The dashboard runs this command once per check.
import { launch } from './browser.mjs'
import { open, unlink, stat } from 'node:fs/promises'
import { updateDealers } from './dealers.mjs'
import { advance, readOr, save } from './track.mjs'
import { screen, sortMatches } from './rules.mjs'
import { updateSpecs } from './specs.mjs'
import { build } from './build.mjs'

const makes=['Lexus','Subaru','Honda','Acura','Mazda','Toyota','Nissan','Mitsubishi','Infiniti','Scion']
const channels=[
  ['PrivateAuto','pa'],['Cars.com','carscom'],['Autotrader','autotrader'],
  ['CarGurus','cargurus,cgu'],['eBay Motors','ebay']
]

async function search(page,source,make='',min=minPrice,max=maxPrice-1){
  const rows=await page.evaluate(async ({make,source,min,max})=>{
    const set=(field,value)=>{
      const control=document.getElementById('search'+field)
      control.value=value
      if(control.value!==String(value))throw Error('Changed search field: '+field)
    }
    set('Brand',make)
    set('Source',source)
    set('MinPrice',min)
    set('MaxPrice',max)
    set('Terms',', GA')
    set('Sort','newest')
    // page.evaluate itself has no Playwright action timeout.
    let timer
    try{
      await Promise.race([performSearch(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('Index search timed out')),60000)
      })])
    }finally{clearTimeout(timer)}
    return originalSearchResults.filter(x=>source.split(',').includes(x.source) && x.status==='active')
      .map(x=>({name:x.title,price:x.price,miles:x.mileage,city:x.location,
        lat:x.latitude,lon:x.longitude,id:x.id,url:x.listing_url,vin:x.vin,
        photo:x.image,seen:x.first_seen,auction:x.is_auction,titleStatus:x.title_status,
        engine:x.engine,transmission:x.transmission,exterior:x.exterior_color,interior:x.interior_color,
        owner:/\b(?:private (?:seller|party)|for sale by owner|selling my (?:own|personal))\b/i.test(x.description||'')}))
  },{source,make,min,max})
  await page.waitForTimeout(900)
  return rows
}
function matches(rows){
  const items=new Map()
  for(const result of rows){
    const row=screen(result,Date.now(),center)
    if(row)items.set(row.url,row)
  }
  return sortMatches([...items.values()])
}
async function marketplace(dealers){
  const searched=[],missing=[],rows=[]
  const browser=await launch()
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(35000)
    await page.route('**/*',r=>['image','font','media'].includes(r.request().resourceType())?r.abort():r.continue())
    await page.goto('https://carsearch.pro/',{waitUntil:'domcontentloaded',timeout:45000})
    await page.waitForFunction(()=>window.vehicleModelsCache?.length>0 && typeof openSearchModal==='function')
    await page.evaluate(()=>openSearchModal())
    const choices=await page.locator('#searchBrand option').evaluateAll(os=>os.map(o=>o.value))
    for(const make of makes){
      if(!choices.includes(make)){missing.push(make);continue}
      const hits=await search(page,'facebook',make)
      rows.push(...hits)
      searched.push(make)
    }
    // Include unclassified makes and offers crowded out by the broad statewide query.
    for(const [min,max] of [[minPrice,9999],[10000,14999],[15000,19999],[20000,maxPrice-1]]){
      const more=await search(page,'facebook','',min,max)
      rows.push(...more)
    }
    const items=matches(rows)
    if(!items.length || !searched.includes('Lexus') || !searched.includes('Subaru'))
      throw Error('Marketplace results incomplete')
    const feed={scope:'to $'+maxPrice,checked:new Date().toISOString(),scanned:new Set(rows.map(r=>r.url)).size,searched,missing,items}
    const byAge=channels.slice().sort(([a],[b])=>(dealers[a]?.attempt||'').localeCompare(dealers[b]?.attempt||''))
    const limit=!process.argv.includes('--all') && channels.some(([name])=>dealers[name])?2:channels.length
    for(const [name,source] of byAge.slice(0,limit)){
      const attempt=new Date().toISOString()
      try{
        const hits=await search(page,source)
        if(!hits.length && (source!=='pa'||dealers[name]?.items?.length))throw Error('Empty index response')
        const listings=matches(hits).filter(x=>x.source===name)
        dealers[name]={scope:feed.scope,attempt,checked:new Date().toISOString(),items:listings}
        console.log(name,listings.length,'local index matches')
      }catch(error){
        console.warn(name,error.message.slice(0,150))
        dealers[name]={...dealers[name],attempt,error:'Index unavailable'}
      }
    }
    return feed
  }finally{await browser.close()}
}

async function refresh(){
  const started=Date.now()
  let feed=await readOr(files.feed,{items:[],checked:null,scanned:0,searched:[],missing:[]})
  let dealers=await readOr(files.dealers,{})
  const old=await readOr(files.tracking,null)
  let error=null
  try{
    feed=await marketplace(dealers)
    await save(files.feed,feed)
    console.log(feed.items.length,'local index matches')
  }catch(e){
    error='Marketplace refresh failed. Showing the previous results.'
    console.error(error,e.message)
  }
  const full=!old||process.argv.includes('--all')
  await updateLocal(dealers,full)
  dealers=await updateDealers(dealers,{until:started+8*60000})
  await save(files.dealers,dealers)
  if(unknownTowns.size)console.log('Towns missing from cities.json:',[...unknownTowns].join(', '))
  const state=advance(old,feed,dealers)
  state.error=error
  await save(files.tracking,state)
  const specs=await updateSpecs(await readOr(files.specs,{}),Object.values(state.records).map(r=>r.row))
  await save(files.specs,specs)
  await build()
  if(error) process.exitCode=1
}

await prepareData()
const lock=files.lock
if(await stat(lock).then(s=>Date.now()-s.mtimeMs>15*60000,()=>false))await unlink(lock)
const lease=await open(lock,'wx')
try{await refresh()}finally{await lease.close();await unlink(lock)}
