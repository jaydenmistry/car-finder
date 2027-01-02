// The installed iPhone app in a phone-sized browser: launch, login, touch gestures, alerts and a lost connection.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { launch } from '../browser.mjs'
import { launchPicture } from '../app.mjs'
import { phone } from './phone.mjs'
import { site } from './site.mjs'

const token='fixture'.repeat(6),app=await site({CAR_FINDER_CENTER:'',CAR_FINDER_ALERT_TOKEN:token}),browser=await launch()
const device=phone('mine').input
// A 6.3-inch iPhone: 874 points tall, with the page starting below a 62-point status bar.
const context=await browser.newContext({viewport:{width:402,height:812},screen:{width:402,height:874},deviceScaleFactor:3,isMobile:true,hasTouch:true})
await context.addInitScript(device=>{
  Object.defineProperty(navigator,'standalone',{value:true})
  // Headless Chromium has no delivery service or permission prompt, so these stand in for the iPhone's own.
  let subscribed=localStorage.subscribed
  const made=()=>({endpoint:device.endpoint,toJSON:()=>device,unsubscribe:async()=>{subscribed='';localStorage.subscribed=''}})
  PushManager.prototype.getSubscription=async()=>subscribed?made():null
  PushManager.prototype.subscribe=async()=>{subscribed=localStorage.subscribed='yes';return made()}
  Object.defineProperty(Notification,'permission',{get:()=>localStorage.allowed||'default'})
  Notification.requestPermission=async()=>localStorage.allowed='granted'
},device)
const page=await context.newPage(),errors=[]
page.setDefaultTimeout(9000)
page.on('pageerror',error=>errors.push(error.message))
page.on('dialog',dialog=>dialog.accept())
await page.route('https://github.com/login/oauth/authorize**',route=>{
  const query=new URL(route.request().url()).searchParams,callback=new URL(query.get('redirect_uri'))
  callback.searchParams.set('state',query.get('state'))
  callback.searchParams.set('code','owner.'+query.get('code_challenge'))
  return route.fulfill({status:302,headers:{Location:callback.href}})
})
const gone=()=>page.waitForFunction(()=>!document.getElementById('launch'))
const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)
// A finger that reports its position every 8 ms. Its times are set by hand, as a phone does, so a busy computer cannot slow it down.
const swipe=(target,from,to,time,{rest=0}={})=>page.evaluate(async([target,from,to,time,rest])=>{
  const element=document.querySelector(target),start=performance.now()
  const fire=(type,y,after)=>{
    const touch={clientX:200,clientY:y},event=new Event(type,{bubbles:true,cancelable:true})
    Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[touch]},changedTouches:{value:[touch]},timeStamp:{value:start+after}})
    element.dispatchEvent(event)
  }
  fire('touchstart',from,0)
  for(let now=8;now<time;now+=8){
    fire('touchmove',from+(to-from)*now/time,now)
    await new Promise(done=>setTimeout(done,4))
  }
  fire('touchmove',to,time)
  fire('touchend',to,time+rest+4)
},[target,from,to,time,rest])
const carOpen=()=>page.evaluate(()=>document.getElementById('vehicle').open)
const still=()=>page.waitForFunction(()=>!document.querySelector('.ghost,.shade')&&!document.getElementById('vehicle').style.transform)
const openCar=async()=>{
  await page.locator('article').first().tap()
  await page.waitForFunction(()=>{const car=document.getElementById('vehicle');return car.open&&car.getBoundingClientRect().top<10})
}
try{
  // The first frame has to match the picture iOS shows while the app starts. Hold the headlights and the login back to see it.
  const held=/\/(?:home\.js|car-lit\.jpg)/
  await page.route(held,route=>route.abort())
  await page.goto(app.origin+'/dashboard')
  await page.evaluate(()=>Object.assign(new Image(),{src:'/car-dark.jpg'}).decode())
  const frame=await page.screenshot(),picture=await readFile('public/app/'+launchPicture([402,874,3]))
  const difference=await page.evaluate(async files=>{
    const [frame,picture]=await Promise.all(files.map(async src=>{
      const image=Object.assign(new Image(),{src}),canvas=new OffscreenCanvas(1206,2436).getContext('2d')
      await image.decode()
      canvas.drawImage(image,0,2436-image.naturalHeight)
      return canvas.getImageData(0,0,1206,2436).data
    }))
    let sum=0,worst=0
    for(let i=0;i<frame.length;i+=4){const gap=Math.abs(frame[i+1]-picture[i+1]);sum+=gap;if(gap>60)worst++}
    return {mean:sum/(frame.length/4),worst:worst/(frame.length/4)}
  },['data:image/png;base64,'+frame.toString('base64'),'data:image/jpeg;base64,'+picture.toString('base64')])
  assert.ok(difference.mean<1.5&&difference.worst<.001,'The launch picture and the first frame differ: '+JSON.stringify(difference))
  await page.unroute(held)

  // Signed out, the app shows its login over the launch screen and never the public page.
  await page.goto(app.origin+'/dashboard')
  await page.waitForSelector('#login[open]')
  assert.equal(await page.isVisible('main'),false)
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#passkey'))
  await page.tap('#github')
  await page.waitForURL(app.origin+'/dashboard')
  await gone()
  const session=(await context.cookies()).find(cookie=>cookie.name.endsWith('session'))
  assert.ok(session.expires-Date.now()/1000>29*86400)

  for(const width of [402,375,320]){
    await page.setViewportSize({width,height:width===320?568:812})
    assert.ok(await fits(),'The page is wider than a '+width+' point screen')
    const bar=await page.locator('#mainNav').boundingBox(),find=await page.locator('#find').boundingBox()
    assert.ok(bar.x>=0&&bar.x+bar.width<find.x&&find.x+find.width<=width)
  }
  await page.setViewportSize({width:402,height:812})

  // The tab row stays at the top, and a new section starts there.
  await page.locator('#stats [data-tab="all"]').tap()
  await page.evaluate(()=>scrollTo(0,1200))
  await page.waitForFunction(()=>document.querySelector('.views').getBoundingClientRect().top===0)
  await page.locator('#mainNav [data-nav="saved"]').tap()
  await page.waitForFunction(()=>scrollY===0&&document.getElementById('viewTitle').textContent.startsWith('Saved'))
  await page.locator('#mainNav [data-nav="discover"]').tap()
  await page.locator('#find').tap()
  assert.equal(await page.evaluate(()=>document.activeElement.id),'term')
  await page.evaluate(()=>document.activeElement.blur())

  // A short pull springs back. A flick, or a pull past the middle, closes the car.
  await openCar()
  await swipe('.drawerBar',40,230,220,{rest:160})
  await still()
  assert.equal(await carOpen(),true)
  await swipe('.drawerBar',40,190,70)
  assert.equal(await carOpen(),false)
  // The list can be scrolled while the closed car is still sliding away, and the next car slides in again.
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden')
  await still()
  assert.equal(await page.evaluate(()=>location.hash),'')
  assert.equal(await page.evaluate(()=>document.getElementById('vehicle').style.animation),'')
  await openCar()
  await page.evaluate(()=>{document.getElementById('detailScroll').scrollTop=300})
  await swipe('#specs',300,600,90)
  assert.equal(await carOpen(),true,'Scrolling back up must not close the car')
  await page.evaluate(()=>{document.getElementById('detailScroll').scrollTop=0})
  await swipe('#specs',200,690,300,{rest:160})
  assert.equal(await carOpen(),false)
  await still()
  await openCar()
  await page.goBack()
  assert.equal(await carOpen(),false)
  await still()
  // Closing a car and opening the next one right away keeps the new one, and going back still closes it.
  await openCar()
  await page.evaluate(()=>{closeListing();openListing(shown,1)})
  await page.waitForFunction(()=>history.state?.car&&location.hash===linkTo(shown[1]))
  assert.equal(await carOpen(),true)
  await page.goBack()
  assert.equal(await carOpen(),false)
  await still()
  // A tapped alert opens its car even when another one is open.
  await openCar()
  const other=await page.evaluate(()=>{const key='ad:https://www.facebook.com/marketplace/item/1751628179863050';location.hash='#car='+encodeURIComponent(key);return key})
  await page.waitForFunction(()=>/2017 Lexus GS 350/.test(document.getElementById('vehicleTitle')?.textContent))
  assert.ok(other&&await carOpen())
  await page.tap('#closeCar')
  await still()

  // Alerts: the invitation turns them on, the account panel turns them off.
  await page.locator('#nudge .primary').tap()
  await page.waitForFunction(()=>/Alerts are on/.test(document.getElementById('toast').textContent))
  assert.equal(await page.locator('#nudge').count(),0)
  await page.tap('#account')
  await page.waitForFunction(()=>/^On\./.test(document.querySelector('#alerts .sub')?.textContent))
  assert.match(await page.innerText('.account-panel'),/Logged in for 30 days after each use/)
  await page.locator('#alerts button').tap()
  await page.waitForFunction(()=>document.querySelector('#alerts button')?.textContent==='Turn on')
  await page.tap('#close')
  await still()

  // A list from a chat goes in with one tap, even without empty lines between the cars.
  await page.locator('#mainNav [data-nav="owners"]').tap()
  await page.tap('#pasteAlert')
  const ad=(line,n)=>line+' https://www.facebook.com/marketplace/item/17516281798630'+n
  const sent=[]
  page.on('request',request=>{if(request.url().endsWith('/paste'))sent.push(request.postData())})
  await page.fill('#alertText',['Hi Sam, unsubscribe at https://example.org/private-link\n',ad('2017 Lexus IS 350 F Sport $14,500 78,200 miles Duluth, GA',10),'Private seller; clean title.',ad('2015 Toyota Avalon XLE Premium $13,750 98,000 miles Marietta, GA',11),'Dealer.\n',ad('2014 Lexus ES 350',12)].join('\n'))
  await page.waitForFunction(()=>/2 cars are ready to add\. 1 more is/.test(document.getElementById('adLinks').textContent))
  await page.tap('#adLinks .primary')
  await page.waitForFunction(()=>/2 cars added\. Private sellers are under Owners/.test(document.getElementById('toast').textContent))
  assert.match(await page.innerText('#grid'),/2015 Toyota Avalon XLE Premium/)
  assert.ok(sent.length&&!sent.join().includes('private-link'),'Only parts with a listing link leave the phone')
  await still()

  // A CARFAX link fills in the car from its VIN. Pasting it again finds the car that is already there.
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:app.origin})
  const vin='19UUB5F5XMA016123',carfax='https://www.carfax.com/vehicle/'+vin,form=name=>'#manual [name="'+name+'"]'
  await page.tap('#add')
  await page.fill(form('url'),carfax)
  await page.waitForFunction(()=>/Filled in from the VIN: 2\.0L 4-cylinder turbo, 272 hp/.test(document.getElementById('vinNote').textContent))
  assert.equal(await page.inputValue(form('car')),'2021 Acura TLX Technology A-Spec')
  for(const [name,value] of [['cash','21000'],['odo','125653'],['town','Cumming'],['dist','14']])await page.fill(form(name),value)
  await page.tap('#manual .primary')
  await still()
  await page.tap('#add')
  await page.fill(form('url'),carfax)
  await page.locator('#vinNote button').tap()
  await page.waitForSelector('#vehicle[open]')
  assert.match(await page.innerText('#specs'),/272 hp/)
  await page.locator('.copyVin').tap()
  await page.waitForFunction(()=>document.querySelector('.copyVin').textContent==='Copied')
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),vin)
  await page.waitForFunction(vin=>document.querySelector('.copyVin').textContent===vin,vin)
  await page.tap('#closeCar')
  await still()

  // Text copied with formatting goes in at the cursor and leaves the rest of the box alone. Links behind words are still found.
  const maxima=ad('2017 Nissan Maxima SL $11,900 88,000 miles Duluth, GA',13),its='1N4AA6AP4HC400000'
  const copy=(text,html)=>page.evaluate(parts=>navigator.clipboard.write([new ClipboardItem(Object.fromEntries(parts.map(([type,text])=>[type,new Blob([text],{type})])))]),[['text/plain',text],['text/html',html]])
  await page.locator('#mainNav [data-nav="owners"]').tap()
  await page.tap('#pasteAlert')
  await page.fill('#alertText',maxima+'\n')
  await page.keyboard.press('Control+End')
  await copy(its,'<b>'+its+'</b>')
  await page.keyboard.press('Control+V')
  assert.equal(await page.inputValue('#alertText'),maxima+'\n'+its)
  await copy('\n\nOne more','<a href="https://www.facebook.com/marketplace/item/1751628179863014?ref=mail">One more</a>')
  await page.keyboard.press('Control+V')
  await page.waitForFunction(()=>/1 car is ready to add\. 1 more is/.test(document.getElementById('adLinks').textContent))
  await page.tap('#clearText')
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('alertText').value,document.getElementById('adLinks').textContent,document.getElementById('clearText').hidden]),['','',true])
  await page.tap('#close')
  await still()

  // The seller's VIN can be added later. Typos and another car's VIN show before anything is saved.
  await page.tap('#pasteAlert')
  await page.fill('#alertText',maxima)
  await page.tap('#adLinks .primary')
  await still()
  await page.locator('article',{hasText:'2017 Nissan Maxima'}).locator('.open').tap()
  const typed=async(text,answer,button)=>{
    await page.fill('#vinForm input',text)
    await page.waitForFunction(answer=>document.getElementById('vinStatus').textContent.includes(answer),answer)
    const save=page.locator('#vinForm .primary')
    assert.deepEqual([await save.innerText(),await save.isEnabled()],button?[button,true]:['Save VIN',false],text)
  }
  await page.locator('#specs [data-vin]').tap()
  await typed(its.slice(0,9),'9 of 17 characters')
  await typed(its.slice(0,16)+'1','isn’t a valid VIN')
  await typed('1N4AL3AP5GC400000','belongs to a 2016 Nissan Altima S','Save anyway')
  await page.waitForTimeout(1000)
  await typed('vin '+its.toLowerCase(),'This is a 2017 Nissan Maxima SL, 3.5L 6-cylinder','Save VIN')
  await page.tap('#vinForm .primary')
  await page.waitForFunction(vin=>document.querySelector('#specs .copyVin')?.dataset.copy===vin,its)
  assert.match(await page.innerText('#specs'),/3\.5L 6-cylinder[\s\S]*See it on CARFAX/)
  assert.ok(await page.evaluate(vin=>location.hash.endsWith(vin),its))
  await page.locator('#specs section [data-vin]').tap()
  await page.tap('#dropVin')
  await page.waitForFunction(()=>document.querySelector('#specs .copyVin')?.textContent==='Add VIN')
  await page.tap('#closeCar')
  await still()

  // Cars from an alert email need one number each. "88", "88k" and "88,000" are the same mileage.
  await fetch(app.origin+'/hooks/alerts',{method:'POST',headers:{'content-type':'message/rfc822',authorization:'Bearer '+token},body:await readFile('tests/craigslist-alert.eml')})
  // One more is a car the app already follows, so it does not ask for that mileage again.
  await fetch(app.origin+'/hooks/alerts',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({text:'2012 Infiniti G37 AWD\n'+await page.evaluate(()=>data.rows.find(r=>/2012 Infiniti G37 AWD/.test(r.name)).url)+'\n- $7,000'})})
  await page.locator('#mainNav [data-nav="owners"]').tap()
  await page.evaluate(()=>poll())
  assert.equal(await page.evaluate(()=>shared.alerts.filter(r=>/G37/.test(r.name)).length),1)
  assert.equal(await page.innerText('#incoming'),'Email alerts (3)')
  await page.tap('#incoming')
  const waiting=name=>page.locator('.owner-result',{hasText:name})
  const enter=async(name,miles)=>{await waiting(name).locator('input').fill(miles);await waiting(name).locator('.primary').tap()}
  await enter('2016 Lexus IS 350 F Sport','188k')
  await page.waitForFunction(()=>/Your limit is 1,000 to 150,000 miles/.test(document.getElementById('content').textContent))
  await enter('2016 Lexus IS 350 F Sport','88')
  await page.waitForFunction(()=>/Added · 88,000 mi/.test(document.getElementById('content').textContent))
  // A wrong number can be changed on the spot, and two cars with the same odd mileage raise a question.
  await waiting('2016 Lexus IS 350 F Sport').getByRole('button',{name:'Change'}).tap()
  assert.equal(await waiting('2016 Lexus IS 350 F Sport').locator('input').inputValue(),'88000')
  assert.equal(await waiting('2016 Lexus IS 350 F Sport').getByRole('button',{name:/Skip/}).count(),0)
  await enter('2016 Lexus IS 350 F Sport','88,123')
  await page.waitForFunction(()=>/Added · 88,123 mi/.test(document.getElementById('content').textContent))
  await enter('2014 Honda Accord EX-L V6','88,123')
  await page.waitForFunction(()=>/The 2016 Lexus IS 350 F Sport has the same mileage\. Check both\./.test(document.getElementById('content').textContent))
  await waiting('2014 Honda Accord EX-L V6').getByRole('button',{name:'View'}).tap()
  await page.waitForSelector('#vehicle[open]')
  // The mileage in the details opens the same correction, and a car whose ad is gone leaves the lists until it is brought back.
  await page.tap('.editMiles')
  await page.fill('#milesForm input','151000')
  await page.tap('#milesForm .primary')
  assert.match(await page.innerText('#milesStatus'),/remove it instead/)
  await page.fill('#milesForm input','121,500')
  await page.tap('#milesForm .primary')
  await page.waitForFunction(()=>document.querySelector('.editMiles')?.textContent==='121,500 mi')
  await page.tap('[data-remove]')
  await page.waitForFunction(()=>/Removed\. It’s under More, in Archived\./.test(document.getElementById('toast').textContent))
  await still()
  const accord=()=>page.evaluate(()=>{const car=all().find(r=>/2014 Honda Accord EX-L V6/.test(r.name));return [group(car,'owners'),group(car,'past'),car.miles]})
  assert.deepEqual(await accord(),[false,true,121500])
  await page.evaluate(()=>choose('past'))
  await page.locator('article',{hasText:'2014 Honda Accord EX-L V6'}).locator('.open').tap()
  assert.match(await page.innerText('#specs'),/You removed this car\.[\s\S]*Bring it back/)
  await page.tap('[data-remove]')
  await page.waitForFunction(()=>/Back on your lists/.test(document.getElementById('toast').textContent))
  await still()
  assert.deepEqual(await accord(),[true,false,121500])
  await page.tap('#toast button')
  await page.waitForFunction(()=>all().find(r=>/2014 Honda Accord EX-L V6/.test(r.name)).removed)
  await page.locator('#mainNav [data-nav="owners"]').tap()
  await page.tap('#incoming')
  await waiting('Cumming').getByRole('button',{name:/Skip/}).tap()
  await waiting('Cumming').waitFor({state:'detached'})
  await page.tap('#close')
  await still()
  assert.equal(await page.innerText('#incoming'),'Email alerts')

  // Without a connection the last list still opens. Logging out removes it.
  await page.waitForFunction(async()=>(await (await caches.open('pages')).keys()).length===1)
  await page.locator('#mainNav [data-nav="discover"]').tap()
  const cars=await page.locator('article').count()
  await context.setOffline(true)
  await page.evaluate(()=>sessionStorage.clear())
  await page.goto(app.origin+'/dashboard')
  await gone()
  assert.equal(await page.locator('article').count(),cars)
  await page.waitForFunction(()=>/ffline/.test(document.getElementById('health').textContent))
  await context.setOffline(false)
  await page.tap('#account')
  await page.waitForSelector('#logout')
  await page.tap('#logout')
  await page.waitForSelector('#login[open]')
  assert.equal(await page.evaluate(async()=>(await (await caches.open('pages')).keys()).length),0)
  assert.deepEqual(errors,[])
  console.log('iPhone app launch, login, gestures, alerts and offline checks passed')
}finally{
  await browser.close()
  await app.close()
}
