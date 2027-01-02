import {test} from 'node:test'
import assert from 'node:assert/strict'
import {announce,carEmbed,discordWebhook,hostedRows,news,post} from './notify.mjs'
import {shortlist} from './ranking.mjs'

const now=new Date().toISOString(),old=new Date(Date.now()-40*86400000).toISOString()
const origin='https://cars.example.com'
const car=(n,patch={})=>({name:'2017 Lexus IS 350 F Sport',source:'TrueCar',url:'https://example.org/'+n,vin:'JTH'+String(n).padStart(14,'0'),
  price:14995,miles:82000,body:'Sedan',clean:true,accidents:0,hp:311,rating:'GREAT',city:'Duluth',distance:8,fresh:true,
  track:{first:now,last:now,baseline:false},...patch})
function memory(){
  const seen=new Map()
  return {seen,notices:()=>new Map(seen),remember:list=>{for(const item of list)seen.set(item.key,item)}}
}
const kinds=events=>events.filter(e=>!e.quiet).map(e=>[e.kind,e.row.url.split('/').at(-1)])

test('only a Discord webhook link is accepted and its value never reaches the log',t=>{
  const lines=[]
  t.mock.method(console,'warn',line=>lines.push(line))
  assert.equal(discordWebhook(' '),null)
  assert.equal(discordWebhook('https://discord.com/api/webhooks/1/abc-DEF_9'),'https://discord.com/api/webhooks/1/abc-DEF_9')
  for(const link of ['https://discord.com.evil.org/api/webhooks/1/secret','http://discord.com/api/webhooks/1/secret','secret'])assert.equal(discordWebhook(link),null)
  assert.equal(lines.length,3)
  assert.ok(!lines.join().includes('secret'))
})

test('news covers fresh matches, real price drops, confirmed titles and lost saves',()=>{
  const seen=new Map([['vin:'+car(1).vin,{price:14995,kind:'best'}],['vin:'+car(2).vin,{price:14995,kind:'check'}],
    ['vin:'+car(3).vin,{price:14995,kind:'check'}],['vin:'+car(4).vin,{price:14995,kind:'saved'}]])
  const rows=[car(1,{price:14850}),car(2),car(3,{checks:{clean:true}}),car(4,{inactive:true}),car(5),
    car(6,{fresh:false,track:{first:old,last:now,baseline:false}}),car(7,{fresh:false,track:{first:now,last:now,baseline:true}}),car(8,{price:19999,miles:149000,hp:180,name:'2017 Lexus IS 250'})]
  assert.deepEqual(kinds(news(rows,seen,[car(4).url])).sort(),[['best','2'],['best','5'],['drop','1'],['gone','4']])
  // The cheapest listing of a car counts even when another one ranks first.
  const pair=price=>[car(1),car(1,{url:'https://example.org/other',price,rating:'HIGH'})]
  assert.deepEqual(kinds(news(pair(14500),seen)),[['drop','other']])
  assert.equal(news(pair(14500),new Map())[0].low,14500)
  // A cheaper offer that vanishes and returns is not a second discount, and small changes stay quiet.
  assert.deepEqual(kinds(news([car(1,{price:15400})],seen)),[])
  assert.deepEqual(kinds(news([car(1,{price:14920})],seen)),[])
})

test('a removed car counts as archived without touching the others',()=>{
  const rows=[car(1),car(2)],[gone,kept]=hostedRows(rows,{checks:{},alerts:[],removed:{[rows[0].url]:5}})
  assert.deepEqual([gone.inactive,gone.removed,kept.inactive,kept.removed],[true,true,undefined,undefined])
  assert.deepEqual([shortlist(gone),shortlist(kept)],[false,true])
  assert.equal(rows[0].inactive,undefined)
})
test('the first message introduces the tracker, later ones group cars and failures are retried',async()=>{
  const store=memory(),sent=[]
  const run=(rows,send=async message=>{sent.push(message)})=>announce({webhook:'',origin,rows,store,send})
  await run([car(1),car(2),car(3,{clean:false,group:'pending'})])
  assert.match(sent[0].content,/2 best matches and 1 cars that need a check/)
  assert.equal(sent[0].embeds.length,2)
  assert.equal(await run([car(1),car(2)]),0)
  await assert.rejects(run([car(1),car(4)],async()=>{throw Error('offline')}))
  assert.equal(await run([car(1),car(4)]),1)
  assert.match(sent[1].content,/New best match.*\$14,995.*82k mi/)
  await run(Array.from({length:14},(_,i)=>car(20+i)))
  assert.deepEqual(sent.slice(2).map(m=>m.embeds.length),[5,5])
  assert.match(sent.at(-1).content,/and 4 more/)
  assert.equal(await run(Array.from({length:14},(_,i)=>car(20+i))),0)
  assert.equal(await run([car(1,{price:14000})]),1)
  assert.equal(await run([car(1,{price:14000})]),0)
})

test('messages escape ad text, explain the car and stay inside the Discord limits',()=>{
  const row=car(1,{name:'2017 Infiniti Q50 3.0t [Luxe](https://evil.example) @everyone **now**',price:12000,market:{median:18000,count:6},url:'https://example.org/a(1)'})
  const embed=carEmbed({row,kind:'drop',was:13000},origin)
  assert.doesNotMatch(embed.title,/[@*[\]()]/)
  assert.match(embed.description,/\$12,000.*~~\$13,000~~/)
  assert.match(embed.description,/\$6,000 under 6 similar cars. That is unusually low/)
  assert.match(embed.description,/Watch for: Turbo bearings/)
  assert.match(embed.description,/https:\/\/example\.org\/a%281%29/)
  assert.ok(JSON.stringify(embed).length<1200)
})

test('a rate limit waits once and other failures surface without the link',async()=>{
  const waits=[],answers=[Response.json({retry_after:1.5},{status:429}),new Response(null,{status:204})]
  await post('https://discord.com/api/webhooks/1/secret',{content:'x'},async(url,{body})=>{
    assert.deepEqual(JSON.parse(body).allowed_mentions,{parse:[]})
    return answers.shift()
  },async ms=>waits.push(ms))
  assert.deepEqual(waits,[1500])
  await assert.rejects(post('https://discord.com/api/webhooks/1/secret',{},async()=>new Response(null,{status:404})),error=>!error.message.includes('secret')&&/404/.test(error.message))
})
