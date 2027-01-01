import { strict as assert } from 'node:assert'
import { codeAt, stepAt } from '../codes.mjs'

export async function virtualAuthenticator(page){
  const client=await page.context().newCDPSession(page)
  await client.send('WebAuthn.enable')
  const options={protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,
    isUserVerified:true,automaticPresenceSimulation:true}
  const {authenticatorId}=await client.send('WebAuthn.addVirtualAuthenticator',{options})
  const added=[]
  client.on('WebAuthn.credentialAdded',({credential})=>added.push(credential.credentialId))
  return index=>client.send('WebAuthn.removeCredential',{authenticatorId,credentialId:added[index]})
}

export async function signIn(page,app){
  const home=app.origin+'/'
  const dashboard=app.origin+'/dashboard'
  const removeFromDevice=await virtualAuthenticator(page)
  await page.goto(home)
  for(const [width,height] of [[1440,900],[390,844],[320,680]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.click('main .login')
    assert.ok(await page.isVisible('#passkey'))
    assert.ok(await page.isVisible('#github'))
    assert.equal(await page.locator('input[type="password"]').count(),0)
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({width:1350,height:990})
  const link=app.setup()
  await page.goto(link)
  assert.equal(page.url(),home)
  await page.fill('#name','Owner device')
  await page.click('#setup button')
  await page.waitForURL(dashboard)
  const token=link.split('#')[1]
  const result=await page.evaluate(async setup=>{
    const r=await fetch('/auth/register/options',{method:'POST',headers:{'X-Car-Finder':'auth'},body:JSON.stringify({setup})})
    return r.status
  },token)
  assert.equal(result,403)
  const account=async(expected='jay_')=>{
    await page.click('#account')
    await page.waitForSelector('#logout')
    assert.equal(await page.locator('.account-panel .row strong').innerText(),expected)
  }
  const logout=async()=>{
    await page.click('#logout')
    await page.waitForURL(home)
  }
  await account()
  assert.match(await page.innerText('.account-panel'),/Owner device/)
  page.on('dialog',dialog=>dialog.accept())
  await page.click('#codeOn')
  const {square,color}=await page.locator('.qr').evaluate(svg=>{
    const {width,height}=svg.getBoundingClientRect()
    return {square:width===height&&width>=180,color:getComputedStyle(svg.firstChild).fill}
  })
  assert.ok(square&&color==='rgb(0, 0, 0)','Scanners need a square code with dark squares')
  const secret=(await page.innerText('#codeKey')).replace(/\s/g,'')
  await page.fill('#codeDigits',codeAt(secret,stepAt(Date.now())))
  await page.click('#codeForm button')
  await page.waitForSelector('#codeOff')
  await logout()
  for(const [width,height] of [[320,680],[390,844]]){
    await page.setViewportSize({width,height})
    await page.click('main .login')
    await page.click('#useCode')
    assert.ok(await page.locator('#login').evaluate(d=>d.scrollWidth<=d.clientWidth&&d.getBoundingClientRect().bottom<=innerHeight))
    await page.click('#back')
    assert.ok(await page.isVisible('#passkey'))
    await page.keyboard.press('Escape')
  }
  await page.click('main .login')
  await page.click('#useCode')
  await page.fill('#account','JAY_')
  await page.fill('#digits','000000')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.getElementById('error').textContent.includes('didn’t match'))
  await page.fill('#digits',codeAt(secret,stepAt(Date.now())+1))
  await page.keyboard.press('Enter')
  await page.waitForURL(dashboard)
  await page.setViewportSize({width:1350,height:990})
  await account()
  await page.fill('#handle','Guest')
  await page.click('#addMember button')
  await page.waitForSelector('[data-revoke]')
  await page.click('#close')
  await page.click('#more')
  await page.click('[data-tab="picks"]')
  await page.locator('[data-pin]').first().click()
  await account()
  await logout()

  // The virtual GitHub redirect is intercepted in Chromium. The Node fixture
  // independently checks the verifier against the challenge in this request.
  let role='member'
  await page.route('https://github.com/login/oauth/authorize**',route=>{
    const query=new URL(route.request().url()).searchParams
    const callback=new URL(query.get('redirect_uri'))
    callback.searchParams.set('state',query.get('state'))
    callback.searchParams.set('code',role+'.'+query.get('code_challenge'))
    return route.fulfill({status:302,headers:{Location:callback.href}})
  })
  const github=async()=>{
    await page.click('main .login')
    await page.click('#github')
    await page.waitForURL(dashboard)
  }
  await github()
  await page.click('[data-tab="saved"]')
  assert.equal(await page.locator('article').count(),0)
  await account('@Guest')
  assert.equal(await page.locator('#addMember').count(),0)
  await page.fill('#keyName','Guest device')
  await page.click('#createKey button')
  await page.waitForSelector('[data-forget]')
  // Chromium auto-selects a credential. Leave only the owner key for the next login.
  await removeFromDevice(1)
  await logout()

  role='owner'
  // An alert link opened while signed out survives the trip through GitHub.
  await page.goto(dashboard+'#car='+encodeURIComponent('ad:https://www.facebook.com/marketplace/item/1751628179863050'))
  await page.click('#github')
  await page.waitForSelector('#vehicle[open]')
  assert.match(await page.innerText('#vehicleTitle'),/2017 Lexus GS 350/)
  await page.click('#closeCar')
  await page.click('[data-tab="saved"]')
  assert.equal(await page.locator('article').count(),1)
  await page.click('[data-pin]')
  await account()
  await page.click('[data-revoke]')
  await page.waitForSelector('[data-revoke]',{state:'detached'})
  await logout()
  await app.restart()
  await page.reload()
  await page.click('main .login')
  await page.click('#passkey')
  await page.waitForURL(dashboard)
  await account()
  assert.ok(await page.isVisible('#codeOff'))
  // A recovery link replaces every other way in, including codes.
  await page.goto(app.setup('--recover'))
  await page.fill('#name','Replacement device')
  await page.click('#setup button')
  await page.waitForURL(dashboard)
  await account()
  assert.ok(await page.isVisible('#codeOn'))
  assert.doesNotMatch(await page.innerText('.account-panel'),/Owner device/)
  await page.click('#close')
  console.log('Owner setup, passkey, code and GitHub login, separate saves, revocation and recovery passed')
}
