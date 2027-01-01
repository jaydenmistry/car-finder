import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import { briefing } from './notify.mjs'
import { rank, vehicleKey } from './ranking.mjs'

// Alerts for the installed app. Apple, Google and Mozilla deliver them, and only the phone can read them (RFC 8291).
const services=/^(?:web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com)$/
const decode=text=>Buffer.from(text,'base64url')
const derive=(secret,salt,info,length)=>Buffer.from(hkdfSync('sha256',secret,salt,info,length))

// A browser hands over an address and two keys. Nothing is ever sent to an address outside the known services.
export function subscription(input){
  const {endpoint,keys}=input||{}
  if(typeof endpoint!=='string'||endpoint.length>1000||typeof keys?.p256dh!=='string'||typeof keys.auth!=='string')return
  const url=URL.canParse(endpoint)&&new URL(endpoint)
  if(!url||url.protocol!=='https:'||url.port||url.username||!services.test(url.hostname))return
  const key=decode(keys.p256dh)
  if(key.length!==65||key[0]!==4||decode(keys.auth).length!==16)return
  return {endpoint:url.href,p256dh:keys.p256dh,auth:keys.auth}
}

export function newKey(){
  const {x,y,d}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'})
  return {x,y,d}
}
export const publicKey=({x,y})=>Buffer.concat([Buffer.from([4]),decode(x),decode(y)]).toString('base64url')

export function encrypt(text,{p256dh,auth},salt=randomBytes(16),secret){
  const sender=createECDH('prime256v1')
  if(secret)sender.setPrivateKey(secret)
  else sender.generateKeys()
  const from=sender.getPublicKey(),to=decode(p256dh)
  const shared=derive(sender.computeSecret(to),decode(auth),Buffer.concat([Buffer.from('WebPush: info\0'),to,from]),32)
  const cipher=createCipheriv('aes-128-gcm',derive(shared,salt,'Content-Encoding: aes128gcm\0',16),derive(shared,salt,'Content-Encoding: nonce\0',12))
  const size=Buffer.alloc(5)
  size.writeUInt32BE(4096)
  size[4]=from.length
  return Buffer.concat([salt,size,from,cipher.update(text),cipher.update(Buffer.from([2])),cipher.final(),cipher.getAuthTag()])
}

// Proves to the delivery service that the message comes from this server (RFC 8292).
export function pass(key,endpoint,contact,now=Date.now()){
  const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const body=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+12*3600,sub:contact})
  const signature=sign('sha256',Buffer.from(body),{key:createPrivateKey({key:{kty:'EC',crv:'P-256',...key},format:'jwk'}),dsaEncoding:'ieee-p1363'})
  return 'vapid t='+body+'.'+signature.toString('base64url')+', k='+publicKey(key)
}

const money=n=>'$'+n.toLocaleString('en-US')
const labels={best:'New best match',check:'Needs a check',gone:'No longer listed'}
export function alertText({row,kind,was},origin){
  return {title:row.name,navigate:origin+'/dashboard#car='+encodeURIComponent(vehicleKey(row)),tag:vehicleKey(row),
    body:kind==='gone'?'No longer listed. This saved car may have sold.':
      (kind==='drop'?money(was)+' → '+money(row.price):labels[kind]+' · '+money(row.price))+' · '+Math.round(row.miles/1000)+'k mi · '+
      Math.round(row.distance)+' mi away · Score '+Math.round(rank(row).score)}
}
function roundup(events,origin){
  const names=[...new Set(events.map(e=>e.row.name))],count=kind=>events.filter(e=>e.kind===kind).length
  const parts=[['best','best match','best matches'],['check','to check','to check'],['drop','price drop','price drops'],['gone','gone','gone']]
    .map(([kind,one,many])=>count(kind)&&count(kind)+' '+(count(kind)===1?one:many)).filter(Boolean)
  return {title:events.length+' car updates',body:parts.join(', ')+'. '+names.slice(0,2).join(', ')+(names.length>2?' and more':''),navigate:origin+'/dashboard',tag:'roundup'}
}

export function createPush(origin,accounts,request=fetch){
  let key
  const own=()=>key||=accounts.pushKey(newKey)
  async function deliver(device,message,unseen){
    // Newer iPhones show this format on their own. Older ones pass it to the service worker.
    const text=JSON.stringify({web_push:8030,notification:{lang:'en-US',dir:'ltr',silent:false,...message,app_badge:String(unseen)}})
    const response=await request(device.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:encrypt(text,device),
      headers:{'Content-Type':'application/octet-stream','Content-Encoding':'aes128gcm',TTL:'86400',Urgency:'high',Authorization:pass(own(),device.endpoint,origin)}})
    if([404,410].includes(response.status)){accounts.dropDevice(device.endpoint);return false}
    if(!response.ok)throw Error('The push service answered HTTP '+response.status)
    return true
  }
  // Counts as sent when one device took it. If every attempt failed, the next scan tries again.
  async function send(account,messages,counts=messages.map(()=>1)){
    const results=await Promise.allSettled(accounts.devices(account).map(async device=>{
      let unseen=device.unseen
      for(const [i,message] of messages.entries())if(!await deliver(device,message,unseen+=counts[i]))return false
      accounts.unseen(device.endpoint,unseen)
      return true
    }))
    const failed=results.find(r=>r.status==='rejected')
    if(failed&&!results.some(r=>r.value))throw failed.reason
    return results.filter(r=>r.value).length
  }
  return {
    key:()=>publicKey(own()),
    send,
    async add(account,input,rows,quiet){
      const device=subscription(input)
      if(!device)return false
      accounts.addDevice(account,device)
      // Cars already on the list are not news to a phone that just signed up.
      const {events,remember}=briefing(rows,accounts.heard(account),accounts.saves(account).saved)
      remember(events)
      if(!quiet)await send(account,[{title:'Alerts are on',body:'You’ll hear about new matches, price drops and saved cars that disappear.',navigate:origin+'/dashboard',tag:'welcome'}],[0])
      return true
    },
    async announce(rows){
      let sent=0
      for(const {id} of accounts.listeners()){
        const {events,loud,remember}=briefing(rows,accounts.heard(id),accounts.saves(id).saved)
        remember(events.filter(e=>e.quiet))
        if(!loud.length)continue
        // Many at once usually means a source came back. One summary is easier to read than ten alerts.
        if(loud.length>3)await send(id,[roundup(loud,origin)],[loud.length])
        else await send(id,loud.map(event=>alertText(event,origin)))
        remember(loud)
        sent+=loud.length
      }
      return sent
    }
  }
}
