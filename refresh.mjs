// Use the public Advanced Search in a fresh Chromium context. No Facebook
// session, background polling, account access or messages.
import { launch } from './browser.mjs'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { screen, sortMatches } from './rules.mjs'
import { build } from './build.mjs'

const makes=['Lexus','Subaru','Honda','Acura','Mazda','Toyota','Nissan','Mitsubishi','Infiniti','Scion']
const previous=JSON.parse(await readFile('feed.json','utf8').catch(()=> '{"items":[]}'))
const prior=new Map(previous.items.map(x=>[x.url,x]))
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
      const match=screen(result)
      if(!match) continue
      const old=prior.get(match.url)
      if(old) match.previous=match.price!==old.price ? old.price : old.previous
      items.set(match.url,match)
    }
    await page.waitForTimeout(850)
  }
} finally {
  await browser.close()
}
if (!items.size || !searched.includes('Lexus') || !searched.includes('Subaru'))
  throw Error('Search was empty or core filters were unavailable. Keeping the last snapshot.')
const feed={checked:new Date().toISOString(),scanned,searched,missing,items:sortMatches([...items.values()])}
await writeFile('feed.json.tmp',JSON.stringify(feed,null,2)+'\n')
await rename('feed.json.tmp','feed.json')
console.log(feed.items.length,'local matches. Brands absent from the index:',missing.join(', '))
await build()
