import { ownerBatch } from './marketcheck.mjs'
import { announce,briefing,discordWebhook,hostedRows,post } from './notify.mjs'
import { createPush } from './push.mjs'
import { installTags,manifest } from './app.mjs'
import { parseAlerts,webhookAllowed,withMiles } from './alerts.mjs'
import { vehicleKey,titleRisk } from './ranking.mjs'
import { realVin } from './rules.mjs'
import { files } from './paths.mjs'
import { workerEnv } from './worker-env.mjs'
import { listingDetails } from './listing.mjs'
import { createAuth, readBody, readJSON } from './auth.mjs'
import { savedLists } from './saves.mjs'
import { openAccounts, appOrigin } from './accounts.mjs'
import { digest, githubOAuth, nonce } from './github.mjs'
import PostalMime from 'postal-mime'
import { createServer } from 'node:http'
import { gzip } from 'node:zlib'
import { readFile, readdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build, snapshot } from './build.mjs'
import { readOr } from './track.mjs'
import { lookupVin,lookupVins,validVin } from './specs.mjs'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.env.CAR_FINDER_PORT||8426)
const host=process.env.CAR_FINDER_HOST||'127.0.0.1'
const origin=appOrigin(process.env.CAR_FINDER_ORIGIN,port)
const publicHost=new URL(origin).host
const github=githubOAuth(origin,process.env.GITHUB_CLIENT_ID?.trim(),process.env.GITHUB_CLIENT_SECRET?.trim())
const apiKey=process.env.MARKETCHECK_API_KEY?.trim()
const refreshEnv=workerEnv(process.env,['CAR_FINDER_CENTER','CAR_FINDER_DATA_DIR'])
const alertToken=process.env.CAR_FINDER_ALERT_TOKEN?.trim()
const monthlyLimit=Number(process.env.MARKETCHECK_MONTHLY_LIMIT||500)
if(!Number.isSafeInteger(monthlyLimit)||monthlyLimit<0)throw Error('Invalid MARKETCHECK_MONTHLY_LIMIT')
const month=()=>new Date().toISOString().slice(0,7)
const usage=()=>({used:accounts.usage(month()),limit:monthlyLimit})
let nextLookup=0,nextVin=0
const hour=3600000
let lastAttempt=0, busy=false, failed=false, misses=0
const discord=discordWebhook(process.env.DISCORD_WEBHOOK_URL)
let discordState=discord?'waiting for the first scan':'off'
await build()
const accounts=openAccounts(process.env.CAR_FINDER_OWNER_ID?.trim())
accounts.rereadAlerts()
const auth=createAuth(origin,accounts,github)
const push=createPush(origin,accounts)
if(!accounts.owner)console.warn('Set CAR_FINDER_OWNER_ID to enable sign-in.')
const assets=new Map()
for(const [route,file,type] of [
  ['/webauthn.js','node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js','text/javascript'],
  ['/home.css','public/home.css','text/css'],
  ['/home.js','public/home.js','text/javascript'],
  ['/account.js','public/account.js','text/javascript'],
  ['/auth.js','public/auth.js','text/javascript'],
  ['/app.js','public/app.js','text/javascript'],
  ['/sw.js','public/sw.js','text/javascript'],
  ['/lexus.webp','public/lexus.webp','image/webp'],
  ['/mark.svg','public/mark.svg','image/svg+xml'],
  ['/regular.woff2','public/inter-tight-latin-wght-normal.woff2','font/woff2'],
  ['/italic.woff2','public/inter-tight-latin-wght-italic.woff2','font/woff2']
])assets.set(route,{data:await readFile(file),type})
for(const file of await readdir('public/app'))assets.set('/'+file,{data:await readFile('public/app/'+file),type:file.endsWith('png')?'image/png':'image/jpeg'})
assets.set('/app.webmanifest',{data:Buffer.from(JSON.stringify(manifest)),type:'application/manifest+json'})
// A proxy or browser can hold a script for hours. A new address per release keeps scripts and pages in step.
// It covers the server code too, so the home page shows which version a host is running.
const code=(await readdir('.')).filter(name=>name.endsWith('.mjs')&&!name.includes('test')).sort()
const release='?v='+digest(Buffer.concat([...await Promise.all([...code,'home.html','template.html','public/listings.js','public/evidence.js','public/details.js','public/dashboard.css'].map(name=>readFile(name))),
  ...[...assets.values()].map(asset=>asset.data)])).slice(0,12)
const stamped=html=>html.replace(/(src|href)="(\/[\w.]+\.(?:js|css))"/g,(_,name,path)=>name+'="'+path+release+'"')
const home=stamped(await readFile('home.html','utf8'))
const accountScripts=stamped('<script src="/webauthn.js"></script><script src="/auth.js"></script><script defer src="/account.js"></script><script defer src="/app.js"></script>')
// Both pages can be installed. The styles and the check for the installed app are inline, so the launch screen is the first thing drawn.
const appStyle='<style>'+await readFile('public/launch.css','utf8')+await readFile('public/app.css','utf8')+'</style>',appCheck=await readFile('public/launch.js','utf8')
const launchScreen=await readFile('public/launch.html','utf8')
const installable=(html,scriptNonce)=>html.replace('<!--APP-->',()=>installTags+appStyle+'<script nonce="'+scriptNonce+'">'+appCheck+'</script>')
  // The headlights come on while the rest of the page is still loading.
  .replace('<!--LAUNCH-->',()=>launchScreen+'<script nonce="'+scriptNonce+'">const headlights=installed&&!document.documentElement.classList.contains("opened")?lights():null</script>')
const photos=new Map(JSON.parse(await readFile('review.json','utf8')).filter(r=>r.file).map(r=>['/'+r.file,r.file]))
const initial=await readOr(files.tracking,{})
lastAttempt=Date.parse(initial.updated)||0

// One message at a time, so a scan and an email import cannot announce the same car twice.
let messages=Promise.resolve()
const listed=async()=>hostedRows((await snapshot()).rows,accounts.shared())
// Cars someone just pasted in are not news to anyone's phone. Their price drops still are.
function hush(rows){
  messages=messages.then(async()=>{
    const all=await listed(),pasted=new Set(rows.map(r=>r.url))
    for(const [store,id] of [...(discord?[[accounts,accounts.owner.id]]:[]),...accounts.listeners().map(({id})=>[accounts.heard(id),id])]){
      const {events,remember}=briefing(all,store,accounts.saves(id).saved)
      remember(events.filter(e=>pasted.has(e.row.url)))
    }
  }).catch(error=>console.error('Could not note the pasted cars.',error.message))
}
// The lookup someone just saw is kept for the moment they save it.
const decoded=new Map()
const vinFacts=({name,vin,...facts}={})=>({...facts,car:name})
// VINs from a pasted list, and any saved while the decoder was down, get their engine and model here.
let describing=false
async function describe(){
  if(describing)return
  describing=true
  try{
    for(let vins;(vins=accounts.undecoded().slice(0,50)).length;)
      for(const [vin,car] of await lookupVins(vins))accounts.describeVin(vin,vinFacts(car))
  }catch(error){console.warn('VIN decoder',error.message)}
  describing=false
}
function tell(warning){
  if(!accounts.owner)return
  if(discord)messages=messages.then(async()=>{
    if(warning)return post(discord,{content:warning})
    const {rows,updated}=await snapshot()
    if(!updated)return
    const saved=accounts.saves(accounts.owner.id).saved||[]
    const sent=await announce({webhook:discord,origin,store:accounts,saved,rows:hostedRows(rows,accounts.shared())})
    discordState='on'
    if(sent)console.log('Discord alerts sent',sent)
  }).catch(error=>{discordState='failing';console.error('Discord alert failed.',error.message)})
  messages=messages.then(async()=>{
    if(!accounts.listeners().length)return
    if(warning)return push.send(accounts.owner.id,[{title:'Scans are failing',body:warning,navigate:origin+'/dashboard',tag:'scans'}],[0])
    const sent=await push.announce(await listed())
    if(sent)console.log('Phone alerts sent',sent)
  }).catch(error=>console.error('Phone alert failed.',error.message))
}

function check(){
  if(busy || (Date.now()-lastAttempt<60000))return false
  busy=true
  lastAttempt=Date.now()
  const child=spawn(process.execPath,['refresh.mjs'],{env:refreshEnv,stdio:'inherit',timeout:600000})
  child.on('error',err=>console.error('Check failed',err.message))
  child.on('close',code=>{
    busy=false;failed=code!==0
    misses=failed?misses+1:0
    console.log('Check completed',new Date().toISOString(),code)
    describe()
    tell()
    if(misses===3)tell('Car Finder could not finish its last three scans. The dashboard is showing older results. Check the container logs.')
  })
  return true
}
const server=createServer(async (req,res)=>{
  const scriptNonce=nonce()
  const send=(code,body,type='application/json')=>{
    res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'self' 'nonce-${scriptNonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`)
    const text=type==='application/json'?JSON.stringify(body):body
    const zip=text.length>2000&&/\bgzip\b/.test(req.headers['accept-encoding']||'')
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',...(zip?{'Content-Encoding':'gzip'}:{}),
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'})
    if(zip)gzip(text,(error,data)=>error?res.destroy(error):res.end(data))
    else res.end(text)
  }
  if(req.method==='GET' && req.url==='/healthz')return send(200,{ok:true})
  const hostHeader=req.headers.host?.toLowerCase()
  if(hostHeader!==publicHost){
    if(origin==='http://localhost:'+port&&hostHeader==='127.0.0.1:'+port&&req.method==='GET'&&req.url==='/'){
      res.setHeader('Location',origin+'/')
      return send(303,{})
    }
    return send(403,{})
  }
  try{
    const path=req.url.split('?')[0]
    if(req.method==='GET'&&assets.has(path)){
      const {data,type}=assets.get(path)
      // Phones must always ask for the newest worker, and no proxy may hold on to an old one.
      const cache=path==='/sw.js'?'private, no-cache':req.url===path+release?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate'
      res.writeHead(200,{'Content-Type':type,'Cache-Control':cache,'X-Content-Type-Options':'nosniff'})
      return res.end(data)
    }
    if(path==='/hooks/alerts'&&req.method==='POST'){
      if(!webhookAllowed(alertToken,req.headers.authorization))return send(403,{})
      let message
      // Either the email itself, as the sample Worker sends it, or fields another service already picked out.
      try{message=req.headers['content-type']?.startsWith('message/rfc822')?await PostalMime.parse(await readBody(req,1000000)):await readJSON(req)}
      catch{return send(400,{})}
      const rows=parseAlerts(message),complete=rows.filter(r=>r.complete).length
      console.log('Alert email read',rows.length,'ads',complete,'complete')
      if(rows.length){accounts.importAlerts(rows);describe();tell()}
      return send(200,{received:rows.length,complete})
    }
    if(path.startsWith('/auth/'))return await auth.handle(req,res,send)
    const user=auth.current(req)
    const redirect=to=>{res.setHeader('Location',to);send(303,{})}
    if(req.method==='GET'&&['/','/setup'].includes(path)){
      if(user&&path==='/')return redirect('/dashboard')
      return send(200,installable(home.replace('data-github=""','data-github="'+auth.githubEnabled+'"')
        .replace('data-codes=""','data-codes="'+(accounts.withCodes().length>0)+'"'),scriptNonce),'text/html')
    }
    const dashboard=['/dashboard','/index.html'].includes(path)
    if(!user){
      if(dashboard&&req.method==='GET')return redirect('/?login=required')
      return send(401,{error:'Sign in required'})
    }
    auth.renew(req,res,user)
    if(req.method==='GET'&&path==='/shared')return send(200,{...accounts.shared(),version:accounts.sharedVersion()})
    if(path==='/checks'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='checks')return send(403,{})
      let update
      try{update=await readJSON(req)}catch{return send(400,{})}
      const {url,service,minor,clean,flagged,version,proof}=update
      if(typeof url!=='string'||![service,minor,clean,flagged].every(v=>typeof v==='boolean')||!Number.isSafeInteger(version)||
        proof!==undefined&&!['report','nmvtis','paper'].includes(proof))return send(400,{})
      const row=(await listed()).find(r=>r.url===url)
      if(!row||row.inactive||row.sold||vehicleKey(row)!==update.key)return send(404,{})
      if(minor&&(row.accidents!==1||row.serious)||((clean||minor)&&(row.group==='avoid'||titleRisk(row))))return send(400,{})
      if(!accounts.review(update.key,{service,minor,clean,flagged,proof:clean?proof:undefined},version))return send(409,{})
      return send(200,{...accounts.shared(),version:accounts.sharedVersion()})
    }
    if(path==='/saves'){
      if(req.method==='GET')return send(200,accounts.saves(user.id))
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-car-finder']!=='saves')return send(403,{})
      let lists
      try{lists=savedLists(await readJSON(req))}catch{return send(400,{})}
      const updated=accounts.storeSaves(user.id,lists.data,lists.expected)
      return updated?send(200,{updated}):send(409,accounts.saves(user.id))
    }
    if(path==='/vin'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='vin')return send(403,{})
      let vin
      try{({vin}=await readJSON(req))}catch{return send(400,{})}
      if(!validVin(vin))return send(400,{})
      if(decoded.has(vin))return send(200,decoded.get(vin))
      if(Date.now()<nextVin)return send(429,{})
      nextVin=Date.now()+1000
      let car
      try{car=await lookupVin(vin)}catch{return send(502,{})}
      if(!car)return send(404,{})
      if(decoded.size>200)decoded.clear()
      decoded.set(vin,car)
      return send(200,car)
    }
    if(path==='/vins'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='vin')return send(403,{})
      let body
      try{body=await readJSON(req)}catch{return send(400,{})}
      const {url,vin}=body
      if(typeof url!=='string'||vin!==null&&!realVin(vin))return send(400,{})
      const rows=await listed(),row=rows.find(r=>r.url===url)
      // A VIN that came from the site itself stays as it is.
      if(!row||row.inactive||row.sold||(row.vin||!vin)&&!row.vinAdded)return send(404,{})
      const car=decoded.get(vin)
      accounts.setVin(url,vin,car&&vinFacts(car),rows.some(r=>r.url!==url&&r.vin===row.vin))
      if(!car)describe()
      hush([row])
      return send(200,{...accounts.shared(),version:accounts.sharedVersion()})
    }
    if(path==='/alerts'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='alerts')return send(403,{})
      let body
      try{body=await readJSON(req)}catch{return send(400,{})}
      const listing=accounts.alert(String(body.url))
      if(!listing||listing.skipped||body.skip===true&&listing.complete)return send(404,{})
      if(body.skip===true)accounts.skipAlert(listing.url)
      else{
        const row=withMiles(listing,body.miles)
        if(!row)return send(400,{})
        if(listing.complete)accounts.setMiles(row.url,row.miles)
        else accounts.importAlerts([row])
        hush([row])
      }
      return send(200,{...accounts.shared(),version:accounts.sharedVersion()})
    }
    if(path==='/removed'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='removed')return send(403,{})
      let body
      try{body=await readJSON(req)}catch{return send(400,{})}
      const {url,removed}=body
      if(typeof url!=='string'||typeof removed!=='boolean')return send(400,{})
      const row=(await listed()).find(r=>r.url===url)
      if(!row)return send(404,{})
      accounts.setRemoved(url,removed)
      hush([row])
      return send(200,{...accounts.shared(),version:accounts.sharedVersion()})
    }
    if(path==='/paste'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='paste')return send(403,{})
      let body
      try{body=await readJSON(req)}catch{return send(400,{})}
      const rows=parseAlerts({text:String(body.text||'')})
      if(body.add!==true)return send(200,{rows})
      const ready=rows.filter(r=>r.complete)
      accounts.importAlerts(ready)
      describe()
      hush(ready)
      return send(200,{added:ready.length,...accounts.shared(),version:accounts.sharedVersion()})
    }
    if(path.startsWith('/push/')&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='push')return send(403,{})
      let body
      try{body=await readJSON(req)}catch{return send(400,{})}
      const endpoint=String(body.endpoint)
      if(path==='/push/add'){
        try{return await push.add(user.id,body,await listed(),body.quiet===true)?send(200,{on:true}):send(400,{error:'This browser’s alerts are not supported.'})}
        catch(error){
          console.error('Phone alert failed.',error.message)
          return send(502,{error:'Alerts are set up, but the first one didn’t go through. Turn them off and on again. ('+(error.message.match(/HTTP \d+/)?.[0]||'No answer')+')'})
        }
      }
      if(path==='/push/remove'){accounts.dropDevice(endpoint,user.id);return send(200,{on:false})}
      // Opening the app clears the count on its icon.
      if(path==='/push/seen')return send(200,{on:!!accounts.unseen(endpoint,0,user.id)})
      return send(404,{})
    }
    if(req.method==='GET'&&photos.has(path)){
      const data=await readFile(photos.get(path))
      res.writeHead(200,{'Content-Type':'image/'+(path.endsWith('webp')?'webp':'jpeg'),'Cache-Control':'private, max-age=86400','X-Content-Type-Options':'nosniff'})
      return res.end(data)
    }
    if(path==='/listing'&&req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['x-car-finder']!=='listing')return send(403,{})
      let request
      try{request=await readJSON(req)}catch{return send(400,{})}
      try{
        const details=await listingDetails(request.url)
        return details?send(200,details):send(404,{})
      }catch{return send(502,{})}
    }
    if(['/refresh','/owners'].includes(req.url) && req.method==='POST'){
      if(req.headers.origin!==origin || req.headers['x-car-finder']!=='refresh')return send(403,{})
      if(req.url==='/owners'){
        if(!apiKey)return send(503,{error:'Set MARKETCHECK_API_KEY on the server to enable private searches.'})
        if(Date.now()<nextLookup)return send(429,{error:'Please wait a minute before another private search.'})
        nextLookup=Date.now()+60000
        try{
          const result=await ownerBatch(apiKey,()=>accounts.reserve(month(),monthlyLimit))
          return send(result.pages?200:429,{...result,usage:usage(),error:result.pages?undefined:result.notice})
        }catch{return send(502,{usage:usage(),error:'MarketCheck could not return listings. Check your plan, key and quota.'})}
      }
      return send(200,{started:check()})
    }
    if(req.method!=='GET')return send(405,{})
    if(dashboard){
      const profile=JSON.stringify(auth.profile(user)).replaceAll('<','\\u003c')
      const html=installable(await readFile(files.dashboard,'utf8'),scriptNonce)
        .replace('<script>',()=>accountScripts+'<script nonce="'+scriptNonce+'">')
        .replace('/*ACCOUNT*/null',()=>profile)
      return send(200,html,'text/html')
    }
    if(req.url==='/data')return send(200,await snapshot())
    if(req.url==='/status'){
      const state=await readOr(files.tracking,{})
      return send(200,{busy,failed,ownerSearch:!!apiKey,usage:usage(),shared:accounts.sharedVersion(),saves:accounts.saves(user.id).updated,discord:discordState,pushKey:push.key(),alertsEnabled:alertToken?.length>=32,account:user.id,updated:state.updated,next:lastAttempt+hour,ready:lastAttempt+60000})
    }
    send(404,{})
  }catch{console.error('Request failed');send(503,{error:'Unable to complete this request.'})}
})
server.listen(port,host,()=>{
  console.log('Car Finder listening on '+origin)
  function schedule(){if(Date.now()-lastAttempt>=hour)check()}
  schedule()
  describe()
  if(!busy)tell()
  const timer=setInterval(schedule,15000)
  // Let an in-flight refresh finish writing the volume and release its lock.
  function stop(){
    clearInterval(timer)
    // A message already on its way is remembered first, or it would go out again after the restart.
    server.close(()=>messages.then(()=>accounts.close()))
    // Idle preconnected browser sockets can otherwise hold a redeploy open.
    setTimeout(()=>server.closeAllConnections(),5000).unref()
  }
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
})
