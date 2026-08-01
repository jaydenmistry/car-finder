import { ownerSearch } from './marketcheck.mjs'
import { files } from './paths.mjs'
import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build, snapshot } from './build.mjs'
import { readOr } from './track.mjs'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.env.CAR_FINDER_PORT||8426)
const host=process.env.CAR_FINDER_HOST||'127.0.0.1'
const allowed=new Map()
function allowOrigin(input){
  const url=new URL(input)
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
     url.pathname!=='/'||url.search||url.hash)
    throw Error('CAR_FINDER_ORIGIN must be an HTTP or HTTPS origin without a path')
  allowed.set(url.host,url.origin)
}
allowOrigin('http://127.0.0.1:'+port)
allowOrigin('http://localhost:'+port)
if(process.env.CAR_FINDER_ORIGIN)allowOrigin(process.env.CAR_FINDER_ORIGIN)
function dashboardAuth(password){
  if(!password)return ()=>true
  const token=Buffer.from('Basic '+Buffer.from('carfinder:'+password).toString('base64'))
  return header=>{
    const value=Buffer.from(header||'')
    return value.length===token.length && timingSafeEqual(value,token)
  }
}
const authorized=dashboardAuth(process.env.CAR_FINDER_PASSWORD)
// The refresh worker and browser do not need the dashboard password.
delete process.env.CAR_FINDER_PASSWORD
const apiKey=process.env.MARKETCHECK_API_KEY?.trim()
delete process.env.MARKETCHECK_API_KEY
let nextLookup=0
const hour=3600000
let lastAttempt=0, busy=false, failed=false
await build()
const initial=await readOr(files.tracking,{})
lastAttempt=Date.parse(initial.updated)||0

function check(){
  if(busy || (Date.now()-lastAttempt<60000))return false
  busy=true
  lastAttempt=Date.now()
  const child=spawn(process.execPath,['refresh.mjs'],{stdio:'inherit',timeout:300000})
  child.on('error',err=>console.error('Check failed',err.message))
  child.on('close',code=>{busy=false;failed=code!==0;console.log('Check completed',new Date().toISOString(),code)})
  return true
}
const server=createServer(async (req,res)=>{
  const send=(code,body,type='application/json')=>{
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'})
    res.end(type==='application/json'?JSON.stringify(body):body)
  }
  if(req.method==='GET' && req.url==='/healthz')return send(200,{ok:true})
  const origin=allowed.get(req.headers.host?.toLowerCase())
  if(!origin)return send(403,{})
  if(!authorized(req.headers.authorization)){
    res.setHeader('WWW-Authenticate','Basic realm="Car Finder", charset="UTF-8"')
    return send(401,{error:'Sign in required'})
  }
  try{
    if(['/refresh','/owners'].includes(req.url) && req.method==='POST'){
      if(req.headers.origin!==origin || req.headers['x-car-finder']!=='refresh')return send(403,{})
      if(req.url==='/owners'){
        if(!apiKey)return send(503,{error:'Set MARKETCHECK_API_KEY on the server to enable private searches.'})
        if(Date.now()<nextLookup)return send(429,{error:'Please wait a minute before another private search.'})
        nextLookup=Date.now()+60000
        try{return send(200,{rows:await ownerSearch(apiKey)})}
        catch{return send(502,{error:'MarketCheck could not return listings. Check your plan, key and quota.'})}
      }
      return send(200,{started:check()})
    }
    if(req.method!=='GET')return send(405,{})
    if(req.url==='/'||req.url==='/index.html')return send(200,await readFile(files.index),'text/html')
    if(req.url==='/data')return send(200,await snapshot())
    if(req.url==='/status'){
      const state=await readOr(files.tracking,{})
      return send(200,{busy,failed,ownerSearch:!!apiKey,updated:state.updated,next:lastAttempt+hour,ready:lastAttempt+60000})
    }
    send(404,{})
  }catch(e){console.error(e.message);send(503,{error:'Unable to read dashboard data'})}
})
server.listen(port,host,()=>{
  console.log('Car Finder listening on http://'+host+':'+port)
  function schedule(){if(Date.now()-lastAttempt>=hour)check()}
  schedule()
  const timer=setInterval(schedule,15000)
  // Let an in-flight refresh finish writing the volume and release its lock.
  function stop(){
    clearInterval(timer)
    server.close()
  }
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
})
