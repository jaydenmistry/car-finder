import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { site } from './tests/site.mjs'
import { appOrigin } from './accounts.mjs'
import { codeAt, stepAt } from './codes.mjs'
import { launchPicture, screens } from './app.mjs'
import { phone } from './tests/phone.mjs'
import { workerEnv } from './worker-env.mjs'
import worker from './examples/cloudflare-email-worker.js'

const host='cars.example.com'
const origin='https://'+host
const coordinates=['33.9876543','-84.1234567']
async function fixture(t,settings={}){
  const app=await site({CAR_FINDER_ORIGIN:origin,CAR_FINDER_CENTER:coordinates.join(','),...settings})
  t.after(app.close)
  function call(path,headers={},body){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:app.port,path,headers:{host,...headers},method:body?'POST':'GET'},res=>{
        let content=''
        res.setEncoding('utf8')
        res.on('data',chunk=>content+=chunk)
        res.on('end',()=>resolve({code:res.statusCode,body:content,headers:res.headers,
          cookie:res.headers['set-cookie']?.map(value=>value.split(';')[0]).join('; ')}))
      })
      req.on('error',reject)
      req.end(typeof body==='string'?body:body&&JSON.stringify(body))
    })
  }
  const auth=(action,cookie='',body={})=>call('/auth/'+action,{cookie,origin,'x-car-finder':'auth'},body)
  async function github(role,app){
    const start=await auth('github','',{app})
    const url=new URL(JSON.parse(start.body).url)
    const query=url.searchParams
    assert.equal(url.origin,'https://github.com')
    assert.equal(query.get('redirect_uri'),origin+'/auth/github/callback')
    assert.equal(query.get('scope'),'')
    assert.equal(query.get('code_challenge_method'),'S256')
    assert.ok(!url.href.includes('fixture-secret'))
    const callback='/auth/github/callback?state='+query.get('state')+'&code='+role+'.'+query.get('code_challenge')
    const res=await call(callback,{cookie:start.cookie})
    return {...res,callback,stateCookie:start.cookie}
  }
  return {app,call,auth,github}
}

test('browser and refresh processes inherit only the app settings they need',()=>{
  const source={PATH:'bin',CAR_FINDER_LEGACY:'unused',GITHUB_CLIENT_SECRET:'unused',
    MARKETCHECK_API_KEY:'unused',DISCORD_WEBHOOK_URL:'unused',CAR_FINDER_CENTER:'test',CAR_FINDER_DATA_DIR:'data'}
  assert.deepEqual(workerEnv(source),{PATH:'bin'})
  assert.deepEqual(workerEnv(source,['CAR_FINDER_CENTER','CAR_FINDER_DATA_DIR']),
    {PATH:'bin',CAR_FINDER_CENTER:'test',CAR_FINDER_DATA_DIR:'data'})
})

test('public homepage excludes listings, secrets and private routes even with legacy credentials',async t=>{
  const {app,call,auth}=await fixture(t,{CAR_FINDER_OWNER_ID:''})
  const authorization='Basic '+Buffer.from('retired:unused').toString('base64')
  assert.equal((await call('/healthz')).code,200)
  const denied=await call('/data',{authorization})
  assert.equal(denied.code,401)
  assert.equal(denied.headers['www-authenticate'],undefined)
  assert.equal((await call('/status',{host:'other.example.com'})).code,403)
  assert.equal((await call('/status',{host:'localhost:'+app.port})).code,403)
  const home=await call('/')
  assert.match(home.body,/Log in/)
  assert.doesNotMatch(home.body,/fixture-secret|tracking.json|let data=|carfinder-v1/)
  assert.equal((await auth('github')).code,503)
  assert.equal((await auth('login/options')).code,503)
  for(const path of ['/dashboard','/index.html']){
    assert.equal((await call(path,{authorization})).headers.location,'/?login=required')
  }
  for(const path of ['/data','/status','/saves','/photos/1751628179863050.jpg','/auth.sqlite','/tracking.json','/template.html']){
    assert.equal((await call(path,{authorization})).code,401)
  }
  for(const path of ['/refresh','/owners']){
    assert.equal((await call(path,{authorization,origin,'x-car-finder':'refresh'},{})).code,401)
  }
  assert.throws(()=>appOrigin('http://example.org'))
  assert.throws(()=>appOrigin('https://example.org/path'))
})

test('GitHub state is browser-bound and single use, and unknown identities are denied',async t=>{
  const {call,auth,github}=await fixture(t)
  assert.equal((await call('/auth/github',{origin:'https://other.example.com','x-car-finder':'auth'},{})).code,403)
  const unknown=await github('unknown')
  assert.equal(unknown.headers.location,'/?login=denied')
  assert.ok(!unknown.cookie.includes('session='))
  const code=await auth('github')
  const params=new URL(JSON.parse(code.body).url).searchParams
  const callback='/auth/github/callback?state='+params.get('state')+'&code=owner.'+params.get('code_challenge')
  assert.equal((await call(callback)).headers.location,'/?login=cancelled')
  assert.equal((await call(callback+'&extra=1',{cookie:code.cookie})).headers.location,'/dashboard')
  assert.equal((await call(callback,{cookie:code.cookie})).headers.location,'/?login=cancelled')
  const another=await auth('github')
  assert.equal((await call(callback,{cookie:another.cookie})).headers.location,'/?login=cancelled')
})

test('seven-day sessions protect dashboard, private searches and refreshes through restarts',async t=>{
  const {app,call,github,auth}=await fixture(t)
  const login=await github('owner')
  const cookie=login.cookie
  const header=login.headers['set-cookie'].find(x=>x.startsWith('__Host-cf-session='))
  assert.match(header,/Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure/)
  assert.equal((await call('/',{cookie})).headers.location,'/dashboard')
  const page=await call('/dashboard',{cookie})
  assert.equal(page.code,200)
  assert.ok(page.body.includes(app.updated))
  assert.match(page.headers['content-security-policy'],/script-src 'self' 'nonce-/)
  assert.equal(page.headers['cache-control'],'no-store')
  const data=await call('/data',{cookie})
  assert.equal(data.code,200)
  for(const part of [...coordinates,'fixture-secret','mock-owner']){
    assert.ok(!page.body.includes(part))
    assert.ok(!data.body.includes(part))
  }
  const post=(path,headers)=>call(path,{cookie,'x-car-finder':'refresh',...headers},{})
  assert.equal((await post('/owners',{origin,'x-car-finder':''})).code,403)
  assert.equal((await post('/owners',{origin})).code,503)
  for(const headers of [{origin:'http://'+host},{origin,'x-car-finder':''},{origin:'https://other.example.com'}]){
    assert.equal((await post('/refresh',headers)).code,403)
  }
  assert.equal((await post('/refresh',{origin})).body,'{"started":false}')
  await app.restart()
  const status=await call('/status',{cookie})
  assert.equal(JSON.parse(status.body).updated,app.updated)
  assert.equal((await auth('logout',cookie)).code,200)
  assert.equal((await call('/status',{cookie})).code,401)
  const next=await github('owner')
  const db=new DatabaseSync(join(app.dir,'auth.sqlite'))
  db.exec('UPDATE sessions SET expires=0')
  db.close()
  assert.equal((await call('/data',{cookie:next.cookie})).code,401)
})

test('owner aliases change both passkey labels without changing the account',async t=>{
  const alias='Example </script> name'
  const {auth,call,github}=await fixture(t,{CAR_FINDER_OWNER_NAME:alias})
  const {cookie}=await github('owner')
  const account=JSON.parse((await auth('account',cookie)).body)
  const options=JSON.parse((await auth('register/options',cookie)).body)
  assert.equal(account.username,alias)
  assert.equal(options.user.name,alias)
  assert.equal(options.user.displayName,alias)
  assert.equal(options.user.id,account.id)
  assert.ok(!(await call('/dashboard',{cookie})).body.includes(alias))
  assert.ok(!(await call('/')).body.includes(alias))
})

test('only the owner manages members, removal immediately revokes their sessions',async t=>{
  const {auth,github,call}=await fixture(t)
  const {cookie}=await github('owner')
  assert.equal((await auth('invite',cookie,{login:'@Guest'})).code,200)
  const account=JSON.parse((await auth('account',cookie)).body)
  const member=await github('member')
  assert.equal(member.headers.location,'/dashboard')
  assert.ok(!JSON.parse((await auth('account',member.cookie)).body).members)
  const details={id:account.members[0].id}
  for(const route of ['invite','remove']){
    assert.equal((await auth(route,member.cookie,details)).code,403)
  }
  assert.equal((await auth('remove',cookie,details)).code,200)
  assert.equal((await call('/data',{cookie:member.cookie})).code,401)
  assert.equal((await github('member')).headers.location,'/?login=denied')
})

// The next code is already accepted, so a test can log in twice without waiting 30 seconds.
const codeNow=(secret,ahead=0)=>codeAt(secret,stepAt(Date.now())+ahead)
async function addCode(auth,cookie){
  const start=await auth('code/options',cookie)
  const {secret}=JSON.parse(start.body)
  assert.equal((await auth('code/verify',cookie+'; '+start.cookie,{code:codeNow(secret)})).code,200)
  return secret
}
function database(app,sql){
  // The server may be writing at this moment.
  const db=new DatabaseSync(join(app.dir,'auth.sqlite'),{timeout:5000})
  try{return sql.startsWith('SELECT')?db.prepare(sql).get():db.exec(sql)}finally{db.close()}
}

test('code login needs a confirmed setup, accepts each code once and opens a full session',async t=>{
  const {app,call,auth,github}=await fixture(t)
  const login=(name,code)=>auth('code','',{name,code})
  const offered=async()=>/data-codes="true"/.test((await call('/')).body)
  assert.equal((await auth('code/options')).code,401)
  const {cookie}=await github('owner')
  const start=await auth('code/options',cookie)
  const {secret,link,qr}=JSON.parse(start.body)
  assert.ok(link.startsWith('otpauth://totp/Car%20Finder:jay_?secret='+secret)&&qr.size&&qr.path)
  // Nothing works until the app's first code comes back. A typo keeps the same key.
  assert.equal((await login('jay_',codeNow(secret))).code,403)
  assert.equal(await offered(),false)
  const both=cookie+'; '+start.cookie
  assert.equal((await auth('code/verify',both,{code:'12 345'})).code,400)
  assert.equal((await auth('code/verify',(await github('owner')).cookie+'; '+start.cookie,{code:codeNow(secret)})).code,403)
  assert.equal((await auth('code/verify',both,{code:codeNow(secret)})).code,200)
  assert.equal((await auth('code/verify',both,{code:codeNow(secret,1)})).code,403)
  assert.equal((await auth('code/options',cookie)).code,409)
  assert.equal(await offered(),true)
  const account=await auth('account',cookie)
  assert.deepEqual({...JSON.parse(account.body).code,created:0},{created:0,lastUsed:null,paused:0})
  assert.ok(!account.body.includes(secret))
  const next=codeNow(secret,1)
  const session=await login(' JAY_ ',next.slice(0,3)+' '+next.slice(3))
  assert.equal(session.code,200)
  assert.match(session.headers['set-cookie'].find(x=>x.startsWith('__Host-cf-session=')),/HttpOnly; SameSite=Lax; Max-Age=604800; Secure/)
  assert.equal((await login('jay_',next)).code,403)
  // A code opens the same kind of session as a passkey.
  assert.equal((await auth('register/options',session.cookie)).code,200)
  await app.restart()
  assert.equal((await call('/data',{cookie:session.cookie})).code,200)
  database(app,'UPDATE codes SET step=0')
  assert.equal((await login('exampleowner',codeNow(secret))).code,200)
  for(const body of [{},{name:'jay_'},{name:'jay_',code:'1234567'},{name:{},code:'123456'}])assert.equal((await auth('code','',body)).code,400)
  assert.equal((await call('/auth/code',{origin:'https://other.example.com','x-car-finder':'auth'},{name:'jay_',code:codeNow(secret,1)})).code,403)
})

test('wrong codes pause code login for longer each time and leave other logins alone',async t=>{
  const {app,auth,github}=await fixture(t)
  const {cookie}=await github('owner')
  const secret=await addCode(auth,cookie)
  const wrong=()=>String((Number(codeNow(secret))+500000)%1e6).padStart(6,'0')
  const login=(code,name='jay_')=>auth('code','',{name,code})
  const miss=async times=>{for(let i=0;i<times;i++)assert.equal((await login(wrong())).code,403)}
  await miss(4)
  // Unknown names and half-typed codes do not count against anyone.
  assert.equal((await login(codeNow(secret,1),'someone')).code,403)
  assert.equal((await login('12')).code,400)
  const fifth=await login(wrong())
  assert.equal(fifth.code,429)
  assert.match(fifth.body,/15 minutes/)
  assert.equal((await login(codeNow(secret,1))).code,429)
  await app.restart()
  assert.equal((await login(codeNow(secret,1))).code,429)
  assert.ok(JSON.parse((await auth('account',(await github('owner')).cookie)).body).code.paused>Date.now()+14*60000)
  for(const length of ['30 minutes','60 minutes','2 hours']){
    database(app,'UPDATE codes SET paused=0')
    await miss(4)
    assert.match((await login(wrong())).body,new RegExp(length))
  }
  database(app,'UPDATE codes SET paused=0,misses=99')
  assert.match((await login(wrong())).body,/24 hours/)
  database(app,'UPDATE codes SET paused=0')
  assert.equal((await login(codeNow(secret,1))).code,200)
  assert.equal(database(app,'SELECT misses FROM codes').misses,0)
})

test('members use their own codes, and turning codes off ends the sessions they opened',async t=>{
  const {app,call,auth,github}=await fixture(t)
  const {cookie}=await github('owner')
  await auth('invite',cookie,{login:'Guest'})
  const member=await github('member')
  const secret=await addCode(auth,member.cookie)
  const login=(name,ahead)=>auth('code','',{name,code:codeNow(secret,ahead)})
  assert.equal((await login('jay_',1)).code,403)
  const session=await login('@guest',1)
  const owns=async cookie=>JSON.parse((await auth('account',cookie)).body)
  assert.equal((await owns(session.cookie)).username,'@Guest')
  assert.equal((await owns(cookie)).code,null)
  database(app,'UPDATE codes SET step=0')
  const other=await login('Guest')
  assert.equal(other.code,200)
  // The session that turns codes off stays. Others opened by a code end, and GitHub sessions are untouched.
  assert.equal((await auth('code/remove',other.cookie)).code,200)
  assert.equal((await auth('code/remove',other.cookie)).code,404)
  for(const [kept,code] of [[other.cookie,200],[session.cookie,401],[member.cookie,200]])
    assert.equal((await call('/data',{cookie:kept})).code,code)
  assert.equal((await login('guest',1)).code,403)
  await addCode(auth,member.cookie)
  database(app,'UPDATE sessions SET created=0')
  for(const action of ['options','verify','remove'])assert.equal((await auth('code/'+action,member.cookie)).code,403)
  const [{id}]=JSON.parse((await auth('account',(await github('owner')).cookie)).body).members
  assert.equal((await auth('remove',(await github('owner')).cookie,{id})).code,200)
  assert.equal(database(app,'SELECT count(*) AS left FROM codes').left,0)
})

test('setup links expire, replace old links and cannot sign in by themselves',async t=>{
  const {app,auth,call}=await fixture(t)
  const old=app.setup().split('#')[1],setup=app.setup().split('#')[1]
  assert.equal((await auth('register/options')).code,403)
  assert.equal((await auth('register/options','',{setup:old})).code,403)
  const start=await auth('register/options','',{setup})
  const options=JSON.parse(start.body)
  assert.equal(options.rp.id,host)
  assert.equal(options.user.name,'jay_')
  assert.equal(options.user.displayName,'jay_')
  assert.equal(options.authenticatorSelection.userVerification,'required')
  assert.equal((await call('/data',{cookie:start.cookie})).code,401)
  assert.equal((await auth('register/verify',start.cookie,{})).code,403)
  assert.ok(!(await readFile(join(app.dir,'auth.sqlite'))).includes(setup))
  const db=new DatabaseSync(join(app.dir,'auth.sqlite'))
  db.exec('UPDATE setup SET expires=0')
  db.close()
  assert.equal((await auth('register/options','',{setup})).code,403)
})

test('owner searches use a coarse location, discard private fields and keep listings transient',async()=>{
  const {ownerSearch,searchArea}=await import('./marketcheck.mjs')
  assert.deepEqual(searchArea([34.01423,-84.00123]),{latitude:'34.0',longitude:'-84.0',radius:'66'})
  const key='fake-local-api-key'
  const listing={seller_type:'fsbo',price:13600,miles:104012,build:{make:'Lexus',year:2016,model:'GS 350'},
    dealer:{city:'Duluth',state:'GA',phone:'do not return'},vdp_url:'https://www.example.com/vehicle/23'}
  const result=await ownerSearch(key,async (url,options)=>{
    assert.equal(url.pathname,'/v2/search/car/fsbo/active')
    assert.equal(url.searchParams.get('api_key'),key)
    assert.equal(options.redirect,'error')
    return {ok:true,json:async()=>({listings:[listing,...[{price:22100},{miles:152000},{seller_type:'dealer'},
      {vdp_url:'javascript:alert(1)'},{vdp_url:'https://example.org/'+key},{dealer:{city:'Macon',state:'GA'}}]
      .map((change,i)=>({...listing,vdp_url:'https://www.example.org/ad/'+i,...change}))]})}
  })
  assert.equal(result.length,1)
  assert.equal(result[0].name,'2016 Lexus GS 350')
  assert.ok(!JSON.stringify(result).includes(key))
  assert.ok(!JSON.stringify(result).includes('phone'))
  await assert.rejects(ownerSearch(key,async()=>({ok:false})),/unavailable/)
})

test('listing details require an authenticated dashboard request for an existing offer',async t=>{
  const {call,github}=await fixture(t)
  const body={url:'https://example.org/not-in-inventory'}
  const headers={origin,'x-car-finder':'listing'}
  assert.equal((await call('/listing',headers,body)).code,401)
  const {cookie}=await github('owner')
  assert.equal((await call('/listing',{cookie,origin},body)).code,403)
  assert.equal((await call('/listing',{...headers,cookie,origin:'https://other.example.org'},body)).code,403)
  assert.equal((await call('/listing',{...headers,cookie},body)).code,404)
  assert.equal((await call('/listing',{...headers,cookie},[])).code,400)
})

test('forwarded alerts are private and shared reviews are versioned across accounts and restarts',async t=>{
  const token='fixture'.repeat(6)
  const {app,call,auth,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token})
  const url='https://atlanta.craigslist.org/atl/cto/d/example/1234567890.html'
  const vin='JTJ12345678900001'
  const ad={url:url+'?tracking=secret',name:'2017 Lexus IS 300',vin,price:11000,miles:94000,city:'Atlanta',phone:'never retain'}
  const data={listings:[ad],text:'Private forwarded note'}
  const hooks='/hooks/alerts',headers={authorization:'Bearer '+token}
  assert.equal((await call(hooks,{},data)).code,403)
  assert.equal((await call(hooks,{authorization:headers.authorization+'a'},data)).code,403)
  assert.equal((await call('/shared')).code,401)
  const imported=await call(hooks,headers,data)
  assert.deepEqual(JSON.parse(imported.body),{received:1,complete:1})
  await call(hooks,headers,{text:url})
  const cookie=(await github('owner')).cookie
  const shared=async()=>JSON.parse((await call('/shared',{cookie})).body)
  const before=await shared()
  assert.equal(before.alerts.length,1)
  assert.ok(before.alerts[0].complete&&before.alerts[0].owner)
  // Imported ads count as new and keep a price history when a later email repeats them.
  assert.equal(before.alerts[0].fresh,true)
  await call(hooks,headers,{listings:[{...ad,price:10400}]})
  const [repeat]=(await shared()).alerts
  assert.deepEqual([repeat.price,repeat.drop,repeat.track.prices.length],[10400,600,2])
  assert.doesNotMatch(JSON.stringify(before),/Private forwarded|secret|never retain/)
  assert.equal((await auth('invite',cookie,{login:'Guest'})).code,200)
  const member=await github('member')
  const postHeaders={cookie:member.cookie,origin,'x-car-finder':'checks'}
  const key='vin:'+vin
  const post={key,url,service:true,clean:true,minor:false,flagged:false,version:0}
  assert.equal((await call('/checks',{...postHeaders,cookie:''},post)).code,401)
  assert.equal((await call('/checks',{...postHeaders,origin:'https://other.example.org'},post)).code,403)
  assert.equal((await call('/checks',postHeaders,{...post,key:'ad:'+url})).code,404)
  assert.equal((await call('/checks',postHeaders,{...post,minor:true})).code,400)
  assert.equal((await call('/checks',postHeaders,{...post,proof:'a friend said so'})).code,400)
  assert.equal((await call('/checks',postHeaders,{...post,proof:'nmvtis'})).code,200)
  const current=await shared()
  assert.equal(current.checks[key].proof,'nmvtis')
  assert.notEqual(before.version,current.version)
  assert.ok(current.checks[key].clean&&current.checks[key].service)
  assert.equal((await call('/checks',{...postHeaders,cookie},post)).code,409)
  assert.equal((await call('/checks',{...postHeaders,cookie},{...post,flagged:true,version:current.checks[key].updated})).code,200)
  await app.restart()
  assert.ok((await shared()).checks[key].flagged)
  const db=new DatabaseSync(join(app.dir,'auth.sqlite'))
  db.exec('UPDATE alerts SET received=0')
  db.close()
  assert.equal((await shared()).alerts.length,0)
})

test('saves follow the account, reject stale writes and keep members apart',async t=>{
  const {call,auth,github}=await fixture(t)
  const cookie=(await github('owner')).cookie
  const headers={cookie,origin,'x-car-finder':'saves'}
  const url='https://example.org/ad'
  const lists={saved:[url,url],owners:[],confirmed:[],updated:0,custom:[{url,name:'2016 Lexus ES 350',price:12000,miles:90000,manual:true,vin:'<b>',script:'never keep'}]}
  assert.equal((await call('/saves',{...headers,origin:'https://other.example.org'},lists)).code,403)
  assert.equal((await call('/saves',headers,{...lists,saved:['javascript:alert(1)']})).code,400)
  const {updated}=JSON.parse((await call('/saves',headers,lists)).body)
  const stored=JSON.parse((await call('/saves',{cookie})).body)
  assert.deepEqual([stored.saved,stored.custom[0].name,stored.updated],[[url],'2016 Lexus ES 350',updated])
  assert.doesNotMatch(JSON.stringify(stored),/never keep|<b>/)
  assert.equal(JSON.parse((await call('/status',{cookie})).body).saves,updated)
  const stale=await call('/saves',headers,lists)
  assert.equal(stale.code,409)
  assert.deepEqual(JSON.parse(stale.body).saved,[url])
  await auth('invite',cookie,{login:'Guest'})
  const member=await github('member')
  assert.deepEqual(JSON.parse((await call('/saves',{cookie:member.cookie})).body),{updated:0})
})

test('the hosted page is compressed, links its photos and names the release of each script',async t=>{
  const {app,call,github}=await fixture(t)
  const {cookie}=await github('owner')
  const page=await call('/dashboard',{cookie})
  const scripts=html=>[...html.matchAll(/(?:src|href)="(\/[\w.]+\.(?:js|css)[^"]*)"/g)].map(m=>m[1])
  const addresses=[...scripts((await call('/')).body),...scripts(page.body)]
  assert.equal(addresses.length,8)
  for(const address of addresses){
    assert.match(address,/\?v=[\w-]{12}$/)
    assert.match((await call(address)).headers['cache-control'],/immutable/)
  }
  assert.match((await call('/home.js?v=older')).headers['cache-control'],/must-revalidate/)
  assert.ok(!page.body.includes('data:image/jpeg;base64'))
  const photo=page.body.match(/"photo":"(\/photos\/[\w.]+)"/)[1]
  assert.match((await call(photo,{cookie})).headers['content-type'],/^image\/(?:jpeg|webp)$/)
  assert.equal((await call('/photos/../auth.sqlite',{cookie})).code,404)
  const response=await fetch('http://127.0.0.1:'+app.port+'/healthz')
  assert.equal(response.headers.get('content-encoding'),null)
  assert.equal((await call('/data',{cookie,'accept-encoding':'gzip'})).headers['content-encoding'],'gzip')
})

test('both pages can be installed, and every iPhone gets a launch picture of its exact size',async t=>{
  const {call,github}=await fixture(t)
  const {cookie}=await github('owner')
  for(const page of [await call('/'),await call('/dashboard',{cookie})]){
    const policy=page.headers['content-security-policy'],nonce=policy.match(/'nonce-([\w-]+)'/)[1]
    assert.match(policy,/manifest-src 'self'; worker-src 'self'/)
    assert.match(page.body,/<link rel="manifest" href="\/app\.webmanifest"><link rel="apple-touch-icon" href="\/icon-180\.png">/)
    assert.match(page.body,/status-bar-style" content="black"/)
    assert.equal(page.body.match(/<div id="launch"/g).length,1)
    for(const [tag] of page.body.matchAll(/<script(?! (?:defer )?src=)[^>]*>/g))assert.equal(tag,'<script nonce="'+nonce+'">')
    assert.equal(page.body.match(/apple-touch-startup-image/g).length,screens.length)
  }
  const manifest=JSON.parse((await call('/app.webmanifest')).body)
  assert.deepEqual([manifest.start_url,manifest.scope,manifest.display],['/dashboard','/','standalone'])
  for(const {src} of manifest.icons)assert.equal((await call(src)).headers['content-type'],'image/png')
  for(const screen of screens){
    const picture=await readFile(join('public/app',launchPicture(screen)))
    const size=picture.indexOf(Buffer.from([0xff,0xc0]))+5
    assert.deepEqual([picture.readUInt16BE(size+2),picture.readUInt16BE(size)],[screen[0]*screen[2],screen[1]*screen[2]])
    assert.equal((await call('/'+launchPicture(screen))).headers['content-type'],'image/jpeg')
  }
  const worker=await call('/sw.js')
  assert.match(worker.headers['content-type'],/javascript/)
  assert.equal(worker.headers['cache-control'],'private, no-cache')
})

test('the installed app stays signed in for 30 days after each use, a browser for seven',async t=>{
  const {app,call,auth,github}=await fixture(t)
  const day=86400000,lasts=res=>Number(res.headers['set-cookie']?.find(x=>x.startsWith('__Host-cf-session='))?.match(/Max-Age=(\d+)/)[1])/86400
  const phone=await github('owner',true),browser=await github('owner')
  assert.deepEqual([lasts(phone),lasts(browser)],[30,7])
  assert.equal(JSON.parse((await auth('account',phone.cookie)).body).app,true)
  assert.equal((await call('/status',{cookie:phone.cookie})).headers['set-cookie'],undefined)
  // Two days later the phone starts over and the browser keeps counting down.
  database(app,'UPDATE sessions SET expires=expires-'+2*day)
  const opened=await call('/dashboard',{cookie:phone.cookie})
  assert.equal(lasts(opened),30)
  assert.ok(phone.cookie.endsWith(opened.cookie))
  assert.equal((await call('/status',{cookie:phone.cookie})).headers['set-cookie'],undefined)
  assert.equal((await call('/status',{cookie:browser.cookie})).headers['set-cookie'],undefined)
  database(app,'UPDATE sessions SET expires=expires-'+5*day)
  assert.equal((await call('/data',{cookie:browser.cookie})).code,401)
  assert.equal((await call('/data',{cookie:phone.cookie})).code,200)
  database(app,'UPDATE sessions SET expires=expires-'+30*day)
  assert.equal((await call('/data',{cookie:phone.cookie})).code,401)
})

test('a phone signs up for alerts, hears about new ads and forgets everything when it leaves',async t=>{
  const token='fixture'.repeat(6),{app,call,auth,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token})
  const mine=phone('mine'),{cookie}=await github('owner',true)
  const push=(action,body,headers={})=>call('/push/'+action,{cookie,origin,'x-car-finder':'push',...headers},body)
  const inbox=async count=>{
    for(let i=0;i<50;i++){
      const lines=(await readFile(join(app.dir,'push.log'),'utf8').catch(()=>'')).split('\n').filter(line=>line.includes('/mine"')).map(JSON.parse)
      if(lines.length>=count)return lines.map(line=>mine.open(Buffer.from(line.body,'base64url')).notification)
      await new Promise(resolve=>setTimeout(resolve,100))
    }
    throw Error('No alert arrived')
  }
  assert.match(JSON.parse((await call('/status',{cookie})).body).pushKey,/^B[\w-]{86}$/)
  assert.equal((await push('add',mine.input,{cookie:''})).code,401)
  assert.equal((await push('add',mine.input,{origin:'https://other.example.com'})).code,403)
  assert.equal((await push('add',{...mine.input,endpoint:'https://127.0.0.1/a'})).code,400)
  assert.match((await push('add',phone('broken').input)).body,/didn’t go through.*HTTP 403/)
  await push('remove',phone('broken').input)
  await app.restart()
  assert.equal((await push('add',mine.input)).code,200)
  const ad={url:'https://atlanta.craigslist.org/atl/cto/d/example/1234567890.html',name:'2017 Lexus IS 350 F Sport',price:11000,miles:64000,city:'Atlanta'}
  await call('/hooks/alerts',{authorization:'Bearer '+token},{listings:[ad]})
  const [hello,alert]=await inbox(2)
  assert.deepEqual([hello.title,hello.app_badge],['Alerts are on','0'])
  assert.deepEqual([alert.title,alert.app_badge],[ad.name,'1'])
  assert.match(alert.body,/^Needs a check · \$11,000 · 64k mi/)
  assert.equal(alert.navigate,origin+'/dashboard#car='+encodeURIComponent('ad:'+ad.url))
  assert.equal(database(app,'SELECT unseen FROM devices').unseen,1)
  assert.equal((await push('seen',mine.input)).body,'{"on":true}')
  assert.equal(database(app,'SELECT unseen FROM devices').unseen,0)
  assert.equal((await push('remove',mine.input)).body,'{"on":false}')
  assert.equal((await push('seen',mine.input)).body,'{"on":false}')
  // Removing a member removes their phones too.
  await auth('invite',cookie,{login:'Guest'})
  const member=await github('member',true)
  assert.equal((await push('add',mine.input,{cookie:member.cookie})).code,200)
  const [{id}]=JSON.parse((await auth('account',cookie)).body).members
  await auth('remove',cookie,{id})
  assert.equal(database(app,'SELECT count(*) AS left FROM devices').left,0)
  assert.equal(database(app,'SELECT count(*) AS left FROM heard WHERE account NOT IN (SELECT id FROM accounts)').left,0)
})

test('a VIN fills in a car for signed-in people only, and its specs are saved with the ad',async t=>{
  const {call,github}=await fixture(t),vin='19UUB5F5XMA016123'
  const {cookie}=await github('owner'),headers={cookie,origin,'x-car-finder':'vin'}
  assert.equal((await call('/vin',{...headers,cookie:''},{vin})).code,401)
  assert.equal((await call('/vin',{...headers,origin:'https://other.example.com'},{vin})).code,403)
  assert.equal((await call('/vin',headers,{vin:'../../etc'})).code,400)
  const car=JSON.parse((await call('/vin',headers,{vin})).body)
  assert.deepEqual([car.name,car.hp,car.engine],['2021 Acura TLX Technology A-Spec',272,'2.0L 4-cylinder turbo'])
  // Asking again is answered from memory. Another VIN has to wait a second.
  assert.equal((await call('/vin',headers,{vin})).code,200)
  assert.equal((await call('/vin',headers,{vin:'1N4AA6AP4HC400000'})).code,429)
  const ad={url:'https://www.carfax.com/vehicle/'+vin,name:car.name,vin,price:21000,miles:125653,engine:car.engine,hp:car.hp,hpSource:car.hpSource,liters:car.liters,drive:{},extra:'no'}
  assert.equal((await call('/saves',{...headers,'x-car-finder':'saves'},{saved:[],owners:[],confirmed:[],custom:[ad],updated:0})).code,200)
  const [kept]=JSON.parse((await call('/saves',{cookie})).body).custom
  assert.deepEqual([kept.hp,kept.engine,kept.liters,kept.drive,kept.extra],[272,'2.0L 4-cylinder turbo',2,undefined,undefined])
})

test('a VIN can be added to an ad, corrected and removed, and what was checked follows it',async t=>{
  const {app,call,auth,github}=await fixture(t)
  const {cookie}=await github('owner'),headers={cookie,origin,'x-car-finder':'vin'}
  const url='https://www.facebook.com/marketplace/item/1707841607560760',vin='JTHBE1BL3EA000002',wrong='1N4AL3AP5GC400000'
  const shared=async()=>JSON.parse((await call('/shared',{cookie})).body)
  const check=(key,fields)=>call('/checks',{...headers,'x-car-finder':'checks'},{key,url,service:false,clean:false,minor:false,flagged:false,version:0,...fields})
  assert.equal((await call('/vins',{...headers,cookie:''},{url,vin})).code,401)
  assert.equal((await call('/vins',{...headers,origin:'https://other.example.com'},{url,vin})).code,403)
  for(const bad of [vin.slice(1),'JTHBE1BL3EA000003','<b>',undefined,7])assert.equal((await call('/vins',headers,{url,vin:bad})).code,400,String(bad))
  const listsItsVin=JSON.parse(await readFile('review.json','utf8')).find(r=>r.vin&&r.group!=='avoid').url
  for(const other of ['https://www.facebook.com/marketplace/item/1',listsItsVin])assert.equal((await call('/vins',headers,{url:other,vin})).code,404,other)
  assert.equal((await call('/vins',headers,{url,vin:null})).code,404)
  // A title checked before the VIN was known stays checked.
  assert.equal((await check('ad:'+url,{clean:true,proof:'paper'})).code,200)
  const saved=JSON.parse((await call('/vins',headers,{url,vin})).body)
  assert.equal(saved.vins[url].vin,vin)
  assert.deepEqual([saved.checks['vin:'+vin].clean,saved.checks['vin:'+vin].proof,saved.checks['ad:'+url]],[true,'paper',undefined])
  assert.equal((await check('ad:'+url,{clean:true})).code,404)
  // The engine follows from the decoder, without a second request from the page.
  for(let i=0;i<40&&!(await shared()).vins[url].car;i++)await new Promise(resolve=>setTimeout(resolve,50))
  await app.restart()
  const kept=(await shared()).vins[url]
  assert.deepEqual([kept.vin,kept.car,kept.engine,kept.hp,kept.drive],[vin,'2014 Lexus GS 350','3.5L 6-cylinder',306,'RWD'])
  // A corrected VIN starts without the old one's checks, and so does an ad whose VIN is removed.
  const corrected=JSON.parse((await call('/vins',headers,{url,vin:wrong})).body)
  assert.deepEqual([corrected.vins[url].vin,Object.keys(corrected.checks)],[wrong,[]])
  assert.equal((await check('vin:'+wrong,{flagged:true})).code,200)
  const removed=JSON.parse((await call('/vins',headers,{url,vin:null})).body)
  assert.deepEqual([removed.vins,removed.checks],[{},{}])
  // Members add VINs too, and a hold on either the ad or its VIN survives when they meet.
  await auth('invite',cookie,{login:'Guest'})
  const member=await github('member')
  const second='https://www.facebook.com/marketplace/item/2275004936427900'
  assert.equal((await call('/vins',{...headers,cookie:member.cookie},{url:second,vin})).code,200)
  const mine=JSON.parse((await check('vin:'+vin,{url:second,flagged:true})).body).checks['vin:'+vin]
  assert.equal((await check('ad:'+url,{clean:true,service:true,proof:'report'})).code,200)
  const met=JSON.parse((await call('/vins',headers,{url,vin})).body).checks['vin:'+vin]
  assert.deepEqual([met.flagged,met.clean,met.service,met.proof],[true,false,true,undefined])
  assert.ok(met.updated>mine.updated)
  // Two ads carry this VIN now, so taking it off one leaves its checks with the other.
  assert.ok(JSON.parse((await call('/vins',headers,{url,vin:null})).body).checks['vin:'+vin].flagged)
})

test('a VIN from a pasted list is decoded, outlives the next list and is picked up from older data',async t=>{
  const {app,call,github}=await fixture(t),{cookie}=await github('owner'),headers={cookie,origin,'x-car-finder':'paste'}
  const url='https://www.facebook.com/marketplace/item/1751628179863020',vin='1N4AA6AP4HC400000'
  const line='2017 Nissan Maxima SL $11,900 88,000 miles Duluth, GA '+url
  const shared=async()=>JSON.parse((await call('/shared',{cookie})).body)
  const known=async()=>{for(let i=0;i<40&&!(await shared()).vins[url]?.car;i++)await new Promise(resolve=>setTimeout(resolve,50));return (await shared()).vins[url]}
  await call('/paste',headers,{text:line+'\n1N4AA6AP5HC400000',add:true})
  assert.deepEqual((await shared()).vins,{},'A VIN with a typo is left out')
  await call('/paste',headers,{text:line+'\n'+vin.toLowerCase(),add:true})
  assert.deepEqual([(await known()).vin,(await known()).car,(await known()).gearbox],[vin,'2017 Nissan Maxima SL','CVT'])
  await call('/paste',headers,{text:line.replace('$11,900','$11,500'),add:true})
  assert.deepEqual([(await shared()).vins[url].vin,(await shared()).alerts[0].price],[vin,11500])
  // Before this, a pasted VIN was kept inside the ad.
  database(app,'DELETE FROM vins')
  database(app,"UPDATE alerts SET listing=json_set(listing,'$.vin','"+vin+"')")
  await app.restart()
  assert.equal((await shared()).vins[url].vin,vin)
  const cleared=JSON.parse((await call('/vins',{...headers,'x-car-finder':'vin'},{url,vin:null})).body)
  assert.deepEqual([cleared.vins,cleared.alerts[0].vin],[{},undefined])
})

test('the sample Worker delivers every email first and only hands over allowed senders',async t=>{
  const token='fixture'.repeat(6),{app,call}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token}),mail=await readFile('tests/craigslist-alert.eml','utf8')
  const {log}=console,realFetch=globalThis.fetch,env={FORWARD_TO:'inbox@example.com',ALLOWED_SENDERS:'me@example.com, @alerts.craigslist.org',CAR_FINDER_ORIGIN:origin,CAR_FINDER_ALERT_TOKEN:token}
  const deliver=async(from,settings)=>{
    const steps=[],notes=[]
    console.log=(...text)=>notes.push(text.join(' '))
    globalThis.fetch=async(url,{method,headers,body})=>{
      assert.deepEqual([String(url),method],[origin+'/hooks/alerts','POST'])
      steps.push('import')
      const answer=await call('/hooks/alerts',{'content-type':headers['Content-Type'],authorization:headers.Authorization},Buffer.from(body).toString())
      return new Response(answer.body,{status:answer.code})
    }
    try{await worker.email({from,to:'cars@example.org',raw:new Response(mail).body,rawSize:mail.length,forward:async to=>steps.push('inbox '+to),setReject:reason=>steps.push('rejected')},{...env,...settings})}
    finally{Object.assign(console,{log});globalThis.fetch=realFetch}
    return [steps,notes.join('; ')]
  }
  const sender='ss-123+cars=example.org@alerts.craigslist.org'
  assert.deepEqual(await deliver(sender),[['inbox inbox@example.com','import'],'Car Finder: import answered 200 {"received":4,"complete":1}'])
  for(const stranger of ['someone@example.net','x@alerts.craigslist.org.example.net','alerts.craigslist.org'])assert.deepEqual((await deliver(stranger))[0],['inbox inbox@example.com'],stranger)
  assert.match((await deliver(sender,{CAR_FINDER_ALERT_TOKEN:'wrong'}))[1],/import answered 403/)
  assert.match((await deliver(sender,{CAR_FINDER_ORIGIN:undefined}))[1],/import failed/)
  // Without a place to deliver to, alerts still import and everything else goes back to its sender.
  const lost=await deliver(sender,{FORWARD_TO:' '})
  assert.deepEqual(lost[0],['import'])
  assert.match(lost[1],/FORWARD_TO has to be your own inbox/)
  assert.deepEqual((await deliver('someone@example.net',{FORWARD_TO:'cars@example.org'}))[0],['rejected'])
  assert.equal(database(app,'SELECT count(*) AS ads FROM alerts').ads,4)
})

test('cars from an alert wait for their mileage, can be skipped and keep up with later emails',async t=>{
  const token='fixture'.repeat(6),{app,call,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token}),mail=await readFile('tests/craigslist-alert.eml','utf8')
  const arrive=(text=mail)=>call('/hooks/alerts',{authorization:'Bearer '+token,'content-type':'message/rfc822'},text)
  assert.equal((await call('/hooks/alerts',{'content-type':'message/rfc822'},mail)).code,403)
  assert.equal((await arrive('x'.repeat(1000001)).catch(()=>({code:400}))).code,400)
  assert.deepEqual(JSON.parse((await arrive()).body),{received:4,complete:1})
  const {cookie}=await github('owner'),headers={cookie,origin,'x-car-finder':'alerts'}
  const ads=async()=>Object.fromEntries(JSON.parse((await call('/shared',{cookie})).body).alerts.map(r=>[r.name?.split(' ')[1]||'unnamed',r]))
  const first=await ads()
  assert.deepEqual([first.Acura.complete,first.Lexus.complete,first.Honda.complete],[true,undefined,undefined])
  assert.doesNotMatch(JSON.stringify(first),/private-token|unsubscribe|BEAUTIFUL/)
  const url=first.Lexus.url,finish=(body,extra)=>call('/alerts',{...headers,...extra},body)
  assert.equal((await finish({url,miles:88000},{cookie:''})).code,401)
  assert.equal((await finish({url,miles:88000},{origin:'https://other.example.com'})).code,403)
  for(const miles of [180000,12,'88000',undefined])assert.equal((await finish({url,miles})).code,400,String(miles))
  for(const other of ['https://www.craigslist.org/view/d/none/abc',undefined])assert.equal((await finish({url:other,miles:88000})).code,404)
  assert.equal((await finish({url,miles:88000})).code,200)
  assert.equal((await finish({url:first.Honda.url,skip:true})).code,200)
  // An ad stored by an older version is read again when the app starts.
  const stored='https://www.craigslist.org/view/d/marietta-2015-ct200h-lexus/Zz7rT2vKpLmX9sWd4ZbN1c'
  database(app,"INSERT INTO alerts VALUES('"+stored+"','"+JSON.stringify({url:stored,source:'Craigslist',price:13500,owner:false,seen:'2027-01-01'})+"',"+Date.now()+')')
  // The next email lists the same cars again. The finished one only takes its new price, and the skipped one stays away.
  await arrive(mail.replaceAll('$16,500','$15,900'))
  await app.restart()
  const later=await ads(),shared=JSON.parse((await call('/shared',{cookie})).body).alerts,again=shared.find(r=>r.url===stored)
  later.Lexus=shared.find(r=>r.url===url)
  assert.deepEqual([again.name,again.city,again.owner,again.complete],['2015 Lexus CT 200h','marietta',true,undefined])
  assert.deepEqual([later.Lexus.complete,later.Lexus.miles,later.Lexus.price,later.Lexus.drop,later.Lexus.group],[true,88000,15900,600,'owners'])
  assert.deepEqual([later.Honda,later.unnamed.complete],[undefined,undefined])
})

test('a wrong mileage can be corrected, and a car whose ad is gone comes off every list until it is brought back',async t=>{
  const token='fixture'.repeat(6),{app,call,github,auth}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token,DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/123/fixture-token'})
  const {cookie}=await github('owner'),headers=kind=>({cookie,origin,'x-car-finder':kind}),shared=async()=>JSON.parse((await call('/shared',{cookie})).body)
  await call('/hooks/alerts',{authorization:'Bearer '+token},{text:'2017 Lexus IS 350 F Sport $14,500 78,200 miles Duluth, GA https://www.facebook.com/marketplace/item/175162817986301'})
  const pasted='https://www.facebook.com/marketplace/item/175162817986301',scanned='https://www.facebook.com/marketplace/item/1751628179863050',before=(await shared()).alerts[0]
  // Only the number changes. The dates, the price history and everything else about the car stay.
  for(const miles of [150001,999,'98200',null])assert.equal((await call('/alerts',headers('alerts'),{url:pasted,miles})).code,400,String(miles))
  assert.equal((await call('/alerts',headers('alerts'),{url:pasted,skip:true})).code,404)
  const fixed=JSON.parse((await call('/alerts',headers('alerts'),{url:pasted,miles:98200})).body).alerts[0]
  assert.deepEqual(fixed,{...before,miles:98200})
  assert.equal((await call('/alerts',headers('alerts'),{url:scanned,miles:98200})).code,404,'A scanned car follows its site')
  const remove=(url,removed,extra)=>call('/removed',{...headers('removed'),...extra},{url,removed})
  assert.equal((await remove(pasted,true,{cookie:''})).code,401)
  assert.equal((await remove(pasted,true,{origin:'https://other.example.com'})).code,403)
  for(const [url,removed] of [[pasted,'yes'],[7,true],[pasted,undefined]])assert.equal((await remove(url,removed)).code,400)
  assert.equal((await remove('https://www.facebook.com/marketplace/item/1',true)).code,404)
  // Both a pasted car and one the scan found can go, for every member and across restarts.
  await call('/saves',headers('saves'),{saved:[pasted,scanned],owners:[],confirmed:[],custom:[],updated:0})
  for(const url of [pasted,scanned])assert.equal((await remove(url,true)).code,200)
  await app.restart()
  assert.deepEqual(Object.keys((await shared()).removed).sort(),[pasted,scanned].sort())
  const check={url:scanned,key:'ad:'+scanned,service:false,clean:true,minor:false,flagged:false,version:0}
  assert.equal((await call('/checks',headers('checks'),check)).code,404)
  await auth('invite',cookie,{login:'Guest'})
  const member=await github('member')
  assert.equal((await remove(scanned,false,{cookie:member.cookie})).code,200)
  assert.deepEqual(Object.keys((await shared()).removed),[pasted])
  assert.equal((await call('/checks',headers('checks'),check)).code,200)
  // Nobody gets an alert that a car they removed themselves is no longer listed.
  await new Promise(resolve=>setTimeout(resolve,400))
  assert.doesNotMatch(await readFile(join(app.dir,'discord.log'),'utf8'),/No longer listed/)
})

test('a car its owner posts again under a new link is listed once',async t=>{
  const token='fixture'.repeat(6),{app,call,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token}),{cookie}=await github('owner')
  const link=id=>'https://www.craigslist.org/view/d/marietta-2012-infiniti-g25/'+id+'rT2vKpLmX9sWd4ZbN1c'
  const arrive=(...ads)=>call('/hooks/alerts',{authorization:'Bearer '+token},{text:ads.map(([id,title,price=7100])=>title+'\n'+link(id)+'\n- $'+price).join('\n\n')})
  const ads=async()=>JSON.parse((await call('/shared',{cookie})).body).alerts.map(r=>[r.url.match(/g25\/(\w)/)[1],r.miles]).sort()
  const act=(id,body)=>call('/alerts',{cookie,origin,'x-car-finder':'alerts'},{url:link(id),...body})
  await arrive(['a','2012 Infiniti G25'])
  await arrive(['b','2012 INFINITI G25 backup camera'])
  assert.deepEqual(await ads(),[['a',undefined]])
  // A repost that names the mileage takes over. After that the finished one stays.
  await arrive(['c','2012 Infiniti G25 98k'])
  await arrive(['d','2012 Infiniti G25'],['e','2012 Infiniti G25',6900])
  assert.deepEqual(await ads(),[['c',98000],['e',undefined]])
  // The same title, price and town with another mileage is another car.
  await arrive(['k','2012 Infiniti G25 64k'])
  assert.deepEqual(await ads(),[['c',98000],['e',undefined],['k',64000]])
  // Skipping a car covers its next post too.
  await act('e',{skip:true})
  await arrive(['f','2012 Infiniti G25',6900])
  assert.deepEqual(await ads(),[['c',98000],['k',64000]])
  // Once an ad is gone, a new post of the same car is news again.
  await call('/removed',{cookie,origin,'x-car-finder':'removed'},{url:link('c'),removed:true})
  await call('/removed',{cookie,origin,'x-car-finder':'removed'},{url:link('k'),removed:true})
  await arrive(['p','2012 Infiniti G25'])
  assert.deepEqual(await ads(),[['c',98000],['k',64000],['p',undefined]])
  // Doubles stored by an earlier version go when the app starts. Nothing anyone finished is lost.
  const row=(id,fields)=>"('"+link(id)+"','"+JSON.stringify({url:link(id),source:'Craigslist',name:'2012 Infiniti G25',price:7100,city:'marietta',owner:true,seen:'2027-01-01',...fields})+"',"+(id==='g'?1:2)+'e12)'
  database(app,'DELETE FROM alerts;INSERT INTO alerts VALUES'+row('g')+','+row('h',{complete:true,miles:91000})+','+row('l',{complete:true,miles:91000})+','+row('m',{complete:true,miles:45000})+','+row('n',{price:3000,skipped:true})+','+row('o',{price:3000,complete:true,miles:77000})+','+row('i',{price:5000}).replace('2e12','3e12')+','+row('j',{price:5000}).replace('2e12','4e12'))
  await app.restart()
  assert.deepEqual(await ads(),[['h',91000],['i',undefined],['m',45000],['o',77000]])
})

test('a pasted list goes in at once, and only its later price drops are news',async t=>{
  const token='fixture'.repeat(6)
  const {app,call,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token,DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/123/fixture-token'})
  const heard=async()=>(await readFile(join(app.dir,'discord.log'),'utf8').catch(()=>'')).split('\n').filter(Boolean).map(line=>JSON.parse(line).content)
  const until=async count=>{for(let i=0;i<60&&(await heard()).length<count;i++)await new Promise(resolve=>setTimeout(resolve,100));return heard()}
  await until(1)
  const link=n=>'https://www.facebook.com/marketplace/item/17516281798630'+n
  const text=['2017 Lexus IS 350 F Sport $14,500 78,200 miles Duluth, GA '+link(10)+'\nPrivate seller; ad says clean title.','2015 Toyota Avalon XLE Premium $13,750 98,000 miles Marietta, GA '+link(11)+'\nDealer. Under your $15,000 goal.',
    '2016 Honda Accord Touring $24,000 60,000 miles Marietta, GA '+link(12),'2014 Lexus ES 350 '+link(13)].join('\n\n')
  const {cookie}=await github('owner'),headers={cookie,origin,'x-car-finder':'paste'}
  assert.equal((await call('/paste',{...headers,cookie:''},{text})).code,401)
  assert.equal((await call('/paste',{...headers,origin:'https://other.example.com'},{text})).code,403)
  const {rows}=JSON.parse((await call('/paste',headers,{text})).body)
  assert.deepEqual(rows.map(r=>[r.name,r.price,!!r.complete,r.owner]),[['2017 Lexus IS 350 F Sport',14500,true,true],['2015 Toyota Avalon XLE Premium',13750,true,false],['2014 Lexus ES 350',undefined,false,false]])
  assert.equal(JSON.parse((await call('/shared',{cookie})).body).alerts.length,0)
  const added=JSON.parse((await call('/paste',headers,{text,add:true})).body)
  assert.deepEqual([added.added,added.alerts.length,added.alerts.every(r=>r.fresh)],[2,2,true])
  await new Promise(resolve=>setTimeout(resolve,500))
  await call('/hooks/alerts',{authorization:'Bearer '+token},{text:text.replace('$14,500','$13,500')})
  const messages=await until(2)
  assert.equal(messages.length,2)
  assert.match(messages[1],/Price drop.*2017 Lexus IS 350 F Sport.*\$14,500 → \$13,500/)
  assert.doesNotMatch(messages[1],/Avalon/)
})

test('discord hears about the connection once and about new owner ads right away',async t=>{
  const token='fixture'.repeat(6)
  const {app,call,github}=await fixture(t,{CAR_FINDER_ALERT_TOKEN:token,DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/123/fixture-token'})
  const messages=async count=>{
    for(let i=0;i<60;i++){
      const lines=(await readFile(join(app.dir,'discord.log'),'utf8').catch(()=>'')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
      if(lines.length>=count)return lines
      await new Promise(resolve=>setTimeout(resolve,100))
    }
    throw Error('No Discord message arrived')
  }
  const [intro]=await messages(1)
  assert.match(intro.content,/connected.*best matches/)
  assert.deepEqual(intro.allowed_mentions,{parse:[]})
  assert.ok(intro.embeds.length&&intro.embeds.every(e=>e.url.startsWith(origin+'/dashboard#car=')))
  const ad={url:'https://atlanta.craigslist.org/atl/cto/d/example/1234567890.html',name:'2017 Lexus IS 350 F Sport @everyone',price:11000,miles:64000,city:'Atlanta'}
  await call('/hooks/alerts',{authorization:'Bearer '+token},{listings:[{...ad,name:ad.name.replace(' @everyone','')}]})
  const [,lead]=await messages(2)
  assert.match(lead.content,/Needs a check.*2017 Lexus IS 350 F Sport.*\$11,000/)
  assert.match(lead.embeds[0].description,/Title not confirmed/)
  // Restarting while a message is on its way neither loses it nor sends it twice.
  const other={...ad,url:ad.url.replace('7890','7891'),name:'2016 Lexus GS 350 F Sport'}
  await call('/hooks/alerts',{authorization:'Bearer '+token},{listings:[other]})
  await app.restart()
  await messages(3)
  const {cookie}=await github('owner')
  assert.equal(JSON.parse((await call('/status',{cookie})).body).discord!=='off',true)
  await new Promise(resolve=>setTimeout(resolve,600))
  assert.equal((await messages(3)).length,3)
})
