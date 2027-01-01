import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPublicKey, verify } from 'node:crypto'
import { alertText, createPush, encrypt, newKey, pass, publicKey, subscription } from './push.mjs'
import { phone } from './tests/phone.mjs'

const decode=text=>Buffer.from(text,'base64url')
const origin='https://cars.example.com',now=new Date().toISOString()
const car=(n,patch={})=>({name:'2017 Lexus IS 350 F Sport',source:'TrueCar',url:'https://example.org/'+n,vin:'JTH'+String(n).padStart(14,'0'),
  price:14995,miles:82000,body:'Sedan',clean:true,accidents:0,hp:311,rating:'GREAT',city:'Duluth',distance:8,fresh:true,
  track:{first:now,last:now,baseline:false},...patch})

test('messages are encrypted exactly as in the published RFC 8291 example',()=>{
  const body=encrypt('When I grow up, I want to be a watermelon',{
    p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'},
    decode('DGv6ra1nlYgDCS1FRnbzlw'),decode('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'))
  assert.equal(body.toString('base64url'),'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

test('each message carries a signed pass for its delivery service and no personal contact',()=>{
  const key=newKey(),[,token,shown]=pass(key,'https://web.push.apple.com/abc',origin).match(/^vapid t=(\S+), k=(\S+)$/)
  const [head,claims,signature]=token.split('.')
  assert.equal(shown,publicKey(key))
  assert.ok(verify('sha256',Buffer.from(head+'.'+claims),{key:createPublicKey({key:{kty:'EC',crv:'P-256',x:key.x,y:key.y},format:'jwk'}),dsaEncoding:'ieee-p1363'},decode(signature)))
  const {aud,exp,sub}=JSON.parse(decode(claims))
  assert.deepEqual([aud,sub],['https://web.push.apple.com',origin])
  assert.ok(exp>Date.now()/1000&&exp<Date.now()/1000+86400)
})

test('only known delivery services with real keys are accepted',()=>{
  const good=phone('a').input
  assert.equal(subscription(good).endpoint,good.endpoint)
  for(const endpoint of ['http://web.push.apple.com/a','https://web.push.apple.com.evil.example/a','https://web.push.apple.com:8443/a','https://user@web.push.apple.com/a',
    'https://127.0.0.1/a','https://web.push.apple.com/'+'a'.repeat(1000),'not a link',null])assert.equal(subscription({...good,endpoint}),undefined)
  assert.equal(subscription({...good,keys:{...good.keys,auth:'short'}}),undefined)
  assert.equal(subscription({...good,keys:{...good.keys,p256dh:good.keys.auth}}),undefined)
  for(const input of [null,{},{endpoint:good.endpoint}])assert.equal(subscription(input),undefined)
})

test('phones hear about news once, get a summary when a lot happens and are dropped when they leave',async()=>{
  const devices=new Map(),seen=new Map(),inbox=[]
  let answer=()=>201,key
  const accounts={
    pushKey:create=>key||=create(),saves:()=>({saved:[car(2).url]}),listeners:()=>devices.size?[{id:'me'}]:[],
    devices:()=>[...devices.values()],addDevice:(id,device)=>devices.set(device.endpoint,{...device,unseen:0}),
    dropDevice:endpoint=>devices.delete(endpoint),unseen:(endpoint,count)=>{devices.get(endpoint).unseen=count},
    heard:()=>({notices:()=>new Map(seen),remember:list=>{for(const item of list)seen.set(item.key,item)}})
  }
  const mine=phone('mine'),tablet=phone('tablet')
  const push=createPush(origin,accounts,async(url,{body,headers})=>{
    const status=answer(url)
    if(status===201)inbox.push({...[mine,tablet].find(p=>p.input.endpoint===url).open(body).notification,url,headers})
    return new Response(null,{status})
  })
  assert.equal(await push.add('me',{endpoint:'https://example.org/x',keys:mine.input.keys},[]),false)
  // Signing up says hello and treats today's list as already known.
  await push.add('me',mine.input,[car(1),car(2)])
  assert.deepEqual([inbox[0].title,inbox[0].app_badge],['Alerts are on','0'])
  assert.equal(inbox[0].headers.TTL,'86400')
  assert.equal(await push.announce([car(1),car(2)]),0)
  assert.equal(await push.announce([car(1,{price:14000}),car(2,{inactive:true}),car(3)]),3)
  assert.deepEqual(inbox.slice(1).map(m=>[m.body.split(' · ')[0],m.app_badge]),[['$14,995 → $14,000','1'],['New best match','2'],['No longer listed. This saved car may have sold.','3']])
  assert.equal(inbox[1].navigate,origin+'/dashboard#car=vin%3A'+car(1).vin)
  assert.equal(await push.announce([car(1,{price:14000}),car(3)]),0)
  await push.add('me',tablet.input,[car(1,{price:14000}),car(3)],true)
  assert.equal(inbox.length,4)
  // Both offline: nothing is marked as heard, so the next scan sends it again.
  answer=()=>503
  await assert.rejects(push.announce([car(4)]),/503/)
  answer=url=>url.endsWith('tablet')?410:201
  assert.equal(await push.announce([car(4)]),1)
  assert.deepEqual([...devices.keys()],[mine.input.endpoint])
  await push.announce(Array.from({length:6},(_,i)=>car(10+i)))
  assert.deepEqual([inbox.at(-1).title,inbox.at(-1).app_badge],['6 car updates','10'])
  assert.match(inbox.at(-1).body,/^6 best matches\. 2017 Lexus IS 350 F Sport$/)
})

test('an alert fits a lock screen and opens its car',()=>{
  const {title,body}=alertText({row:car(1),kind:'check'},origin)
  assert.equal(title,'2017 Lexus IS 350 F Sport')
  assert.match(body,/^Needs a check · \$14,995 · 82k mi · 8 mi away · Score \d+$/)
})
