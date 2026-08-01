import { files } from './paths.mjs'
import { launch } from './browser.mjs'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
const browser=await launch()
try {
  const p=await browser.newPage({viewport:{width:1350,height:990}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(5000)
  await p.route('https://**/*',r=>r.abort())
  await p.goto(process.env.TEST_URL||pathToFileURL(files.index).href)
  if(process.env.TEST_URL)await p.waitForFunction(()=>document.getElementById('health').textContent.includes('Hourly'))
  await p.click('[data-tab="picks"]')
  assert.deepEqual(errors,[])
  assert.equal(await p.locator('article').count(),5)
  const sold=p.locator('article').filter({hasText:'2014 Lexus IS 350 F Sport'})
  assert.equal(await sold.count(),0)
  await p.click('[data-tab="past"]')
  assert.match(await sold.innerText(),/Sold/i)
  assert.equal(await sold.locator('[data-draft]').count(),0)
  await p.click('[data-tab="picks"]')
  if(process.env.CAPTURE) await p.screenshot({path:'.cache/desktop.png'})
  await p.locator('article').filter({hasText:'2017 Lexus IS 200t F Sport'}).locator('.pin').click()
  await p.reload()
  await p.click('[data-tab="saved"]')
  assert.equal(await p.locator('article').count(),1)
  await p.click('[data-draft]')
  assert.match(await p.inputValue('#draft'),/IS 200t.*VIN/)
  await p.click('#close')
  await p.click('[data-tab="dealer"]')
  if(await p.locator('.pin').count()){
    await p.locator('.pin').first().click()
    await p.click('[data-tab="saved"]')
    assert.equal(await p.locator('#compare tbody tr').count(),2)
  }
  await p.click('[data-tab="drops"]')
  assert.ok(await p.locator('article,#blank').count()>0)
  await p.click('[data-tab="picks"]')
  await p.selectOption('#price','10000')
  assert.equal(await p.locator('article').count(),1)
  await p.selectOption('#price','19999')
  await p.selectOption('#sort','price')
  assert.match(await p.locator('article h2').first().innerText(),/WRX/)
  await p.click('#search')
  assert.ok((await p.locator('#searchLinks a').count())>=5)
  await p.click('#close')
  await p.setViewportSize({width:390,height:880})
  if(process.env.CAPTURE) await p.screenshot({path:'.cache/mobile.png'})
  for(const tab of ['picks','inbox','pending','other','avoid','saved','dealer','fresh','past','best','drops']){
    await p.click('[data-tab="'+tab+'"]')
    assert.ok(await p.locator('article,#blank').count()>0)
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tab)
  }
  await p.click('[data-tab="picks"]')
  await p.click('#add')
  for(const [name,v] of Object.entries({url:'https://www.facebook.com/marketplace/item/1111111111111/',car:'2014 Honda Accord EX-L',cash:8800,odo:81000,town:'Duluth',dist:8})){
    await p.fill('#manual [name="'+name+'"]',String(v))
  }
  await p.click('#manual button')
  await p.click('#filters')
  await p.fill('#term','2014 Honda Accord EX-L')
  assert.equal(await p.locator('article').count(),1)
  await p.click('article summary')
  await p.click('[data-delete]')
  assert.equal(await p.locator('article').count(),0)
  assert.deepEqual(errors,[])
  console.log('Desktop & mobile smoke checks passed')
}finally{await browser.close()}
