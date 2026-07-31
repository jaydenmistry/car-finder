import { center } from './location.mjs'
import { files, prepareData } from './paths.mjs'
// Use the public Advanced Search in a fresh Chromium context. No Facebook
// credentials or messages. The dashboard runs this command once per check.
import { launch } from './browser.mjs'
import { open, unlink, stat } from 'node:fs/promises'
import { updateDealers } from './dealers.mjs'
import { advance, readOr, save } from './track.mjs'
import { screen, sortMatches } from './rules.mjs'
import { build } from './build.mjs'

const makes=['Lexus','Subaru','Honda','Acura','Mazda','Toyota','Nissan','Mitsubishi','Infiniti','Scion']
async function marketplace(){
  const items=new Map(), searched=[], missing=[]
  let scanned=0
  const browser=await launch()
  try {
    const page=await browser.newPage()
    await page.route('**/*',r=>['image','font','media'].includes(r.request().resourceType())?r.abort():r.continue())
    await page.goto('https://carsearch.pro/',{waitUntil:'domcontentloaded',timeout:45000})
    await page.waitForFunction(()=>window.vehicleModelsCache?.length>0 && typeof openSearchModal==='function',null,{timeout:30000})
    await page.evaluate(()=>openSearchModal())
    const choices=await page.locator('#searchBrand option').evaluateAll(os=>os.map(o=>o.value))
    for(const make of makes) {
      if(!choices.includes(make)){missing.push(make); continue}
      const results=await page.evaluate(async make=>{
        const set=(field,value)=>{
          const control=document.getElementById('search'+field)
          control.value=value
          if (control.value!==String(value)) throw Error('Changed search field: '+field)
        }
        set('Brand',make)
        set('Source','facebook')
        set('MinPrice',3000)
        set('MaxPrice',19999)
        set('Terms',', GA')
        set('Sort','newest')
        await performSearch()
        // Use the results already shown by this public page. Retain only car details.
        return originalSearchResults.filter(x=>x.source==='facebook' && x.status==='active')
          .map(x=>({name:x.title,price:x.price,miles:x.mileage,city:x.location,
            lat:x.latitude,lon:x.longitude,id:x.id,url:x.listing_url,
            photo:x.image,seen:x.first_seen}))
      },make)
      console.log(make,results.length,'Georgia index hits')
      scanned+=results.length
      searched.push(make)
      for(const result of results) {
        const match=screen(result,Date.now(),center)
        if(!match) continue
        items.set(match.url,match)
      }
      await page.waitForTimeout(850)
    }
  } finally {
    await browser.close()
  }
  if (!items.size || !searched.includes('Lexus') || !searched.includes('Subaru'))
    throw Error('Search was empty or core filters were unavailable. Keeping the last snapshot.')
  return {checked:new Date().toISOString(),scanned,searched,missing,items:sortMatches([...items.values()])}
}

async function refresh(){
  let feed=await readOr(files.feed,{items:[],checked:null,scanned:0,searched:[],missing:[]})
  let dealers=await readOr(files.dealers,{})
  const old=await readOr(files.tracking,null)
  let error=null
  try{
    feed=await marketplace()
    await save(files.feed,feed)
    console.log(feed.items.length,'local index matches')
  }catch(e){
    error='Marketplace refresh failed. Showing the previous results.'
    console.error(error,e.message)
  }
  dealers=await updateDealers(dealers,Object.keys(dealers).length?2:9)
  await save(files.dealers,dealers)
  const state=advance(old,feed,dealers)
  state.error=error
  await save(files.tracking,state)
  await build()
  if(error) process.exitCode=1
}

await prepareData()
const lock=files.lock
if(await stat(lock).then(s=>Date.now()-s.mtimeMs>15*60000,()=>false))await unlink(lock)
const lease=await open(lock,'wx')
try{await refresh()}finally{await lease.close();await unlink(lock)}
