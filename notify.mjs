import {applyChecks,compareAsks,fairGap,openCheck,rank,shortlist,sortMatches,titleRisk,vehicleKey,withRemoved,withVins} from './ranking.mjs'

// Alerts go to one Discord channel. The webhook link is a password, so it never appears in a log.
export function discordWebhook(value){
  const link=value?.trim()
  if(!link)return null
  if(/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(link))return link
  console.warn('DISCORD_WEBHOOK_URL is not a Discord webhook link. Alerts are off.')
  return null
}
const money=n=>'$'+n.toLocaleString('en-US')
const plain=text=>String(text??'').replace(/[*_`~|<>@#\[\]()\\]/g,' ').replace(/\s+/g,' ').trim()
const webLink=url=>url.replace(/[()\s]/g,c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0'))
const labels={best:'New best match',check:'Needs a check',drop:'Price drop',gone:'No longer listed'}
const colors={best:0x92f9d3,check:0xffca90,drop:0x7cc7ff,gone:0x83919d}

// The hosted list as the owner sees it, with added VINs, removals and shared checks applied.
export function hostedRows(rows,{checks,alerts,vins,removed}){
  const listed=new Map()
  for(const row of withVins(withRemoved([...rows,...alerts.filter(r=>r.complete)],removed),vins))
    if(!listed.has(row.url))listed.set(row.url,applyChecks(row,checks[vehicleKey(row)]))
  return compareAsks([...listed.values()])
}

// Cars a source already listed when tracking began are not news, however well they score.
const arrived=row=>row.fresh||row.track&&!row.track.baseline&&Date.now()-Date.parse(row.track.first)<3*86400000
// A message is worth sending when a car newly qualifies, gets cheaper, or disappears after being saved.
export function news(rows,seen,saved=[]){
  const cars=new Map(),cheapest=new Map(),events=[],ranked=sortMatches(rows)
  for(const row of ranked){
    const key=vehicleKey(row)
    // The first car in line is not always the cheapest listing of that VIN, so follow the lowest ask separately.
    if(!row.inactive&&!row.sold&&row.group!=='avoid'&&!(cheapest.get(key)?.price<=row.price))cheapest.set(key,row)
    if(row.inactive||row.sold||cars.has(key))continue
    const kind=shortlist(row)?'best':openCheck(row)?'check':saved.includes(row.url)?'saved':null
    if(kind)cars.set(key,{key,row,kind})
  }
  for(const car of cars.values()){
    const before=seen.get(car.key),{row,kind}=car,offer=cheapest.get(car.key)||row
    car.low=offer.price
    if(!before)events.push({...car,quiet:!arrived(row)||!(kind==='best'||kind==='check'&&rank(row).score>=65)})
    // Compare with the lowest ask so far. An offer that drops out for a day must not look like a new discount.
    else if(offer.price<=before.price-100)events.push({...car,row:offer,kind:'drop',was:before.price})
    // A site has now confirmed the title. If a reviewer did, they already know.
    else if(kind==='best'&&before.kind!=='best')events.push({...car,quiet:!!(row.checks?.clean||row.checks?.minor)})
  }
  const active=new Set(rows.filter(r=>!r.inactive&&!r.sold).map(vehicleKey))
  for(const row of ranked){
    const key=vehicleKey(row)
    if(!saved.includes(row.url)||active.has(key)||!seen.has(key)||seen.get(key).kind==='gone')continue
    active.add(key)
    events.push({key,row,kind:'gone'})
  }
  return events
}

const headline=({row,kind,was})=>'**'+labels[kind]+'** · '+plain(row.name)+' · '+(was?money(was)+' → ':'')+money(row.price)+
  (kind==='gone'?'':' · '+Math.round(row.miles/1000)+'k mi · score '+Math.round(rank(row).score))
export function carEmbed({row,kind,was},origin){
  const match=rank(row),link=origin+'/dashboard#car='+encodeURIComponent(vehicleKey(row)),known=match.reliability.known[0]
  const similar=match.count+(row.market?.dealers?' dealer cars':' similar cars')
  const price=row.market?.median?Math.abs(match.savings)/match.benchmark<fairGap?'Fair price next to '+similar:
    money(Math.abs(match.savings))+(match.savings>0?' under ':' over ')+similar:row.rating?'TrueCar rates the price '+row.rating.toLowerCase():'No price comparison yet'
  const title=titleRisk(row)?'Title warning':row.checks?.clean?'Title checked':row.clean?'Clean title'+(row.titleSource||row.source==='TrueCar'?' on TrueCar':' reported'):'**Title not confirmed**'
  const history=row.accidents===0?'no accidents reported':row.accidents>0?row.accidents+' accident'+(row.accidents>1?'s':'')+' reported':'accident history unknown'
  const lines=kind==='gone'?['This saved car is missing from the latest scans. It may have sold.']:[
    '**'+money(row.price)+'**'+(was?' ~~'+money(was)+'~~':'')+' · '+row.miles.toLocaleString('en-US')+' mi · '+plain(row.city)+', '+Math.round(row.distance)+' mi away',
    'Score '+match.score+' · Reliability '+match.reliability.points+'/20'+(row.hp?' · '+row.hp+' hp':'')+(row.drive?' '+plain(row.drive):''),
    price+(match.cheap?'. That is unusually low, so ask why.':''),title+', '+history,known?'Watch for: '+known.text:'']
  const links='[Open in Car Finder]('+webLink(link)+') · [Original ad]('+webLink(row.url)+')'
  const photo=[row.coverURL,row.photo].find(url=>typeof url==='string'&&url.startsWith('https://')&&url.length<2000)
  // Discord allows 6,000 characters across the embeds of one message.
  return {title:plain(row.name).slice(0,120),url:webLink(link),color:colors[kind],description:lines.filter(Boolean).join('\n').slice(0,550)+'\n'+links,
    footer:{text:plain(row.source).slice(0,80)},...(photo&&kind!=='gone'?{thumbnail:{url:photo}}:{})}
}

export async function post(webhook,message,request=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  for(let attempt=0;;attempt++){
    const response=await request(webhook,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'Car Finder',allowed_mentions:{parse:[]},...message})})
    if(response.ok)return
    if(response.status!==429||attempt)throw Error('Discord answered HTTP '+response.status)
    const {retry_after}=await response.json().catch(()=>({}))
    await pause(Math.min(Number(retry_after)||2,15)*1000)
  }
}

// What happened since the last message: everything to remember, and the part worth sending, most urgent first.
const order=['drop','best','check','gone']
export function briefing(rows,store,saved=[]){
  const seen=store.notices(),events=news(rows,seen,saved)
  return {seen,events,loud:events.filter(e=>!e.quiet).sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)),
    remember:list=>store.remember(list.map(({key,row,kind,low=row.price})=>({key,kind:kind==='drop'?seen.get(key).kind:kind,
      price:Math.min(low,seen.get(key)?.price??Infinity)})))}
}

// Announce, then remember. A failed message stays unremembered and goes out after the next scan.
export async function announce({webhook,origin,rows,store,saved=[],send=message=>post(webhook,message)}){
  const {seen,events,loud,remember}=briefing(rows,store,saved)
  if(!seen.has('connected')){
    const best=events.filter(e=>e.kind==='best')
    await send({content:'Car Finder is connected. It is watching '+best.length+' best matches and '+events.filter(e=>e.kind==='check').length+
      ' cars that need a check. New ones will show up here, along with price drops of $100 or more.'+(best.length?' The top three right now:':''),
      embeds:best.slice(0,3).map(event=>carEmbed(event,origin))})
    remember(events)
    store.remember([{key:'connected',kind:'connected',price:0}])
    return 1
  }
  remember(events.filter(e=>e.quiet))
  // Many at once usually means a source came back. Show the first ten and link to the rest.
  const shown=loud.slice(0,10),rest=loud.slice(10)
  for(let i=0;i<shown.length;i+=5){
    const group=shown.slice(i,i+5),last=i+5>=shown.length
    await send({content:(group.map(headline).join('\n')+(last&&rest.length?'\nand '+rest.length+' more in [Car Finder]('+origin+'/dashboard)':'')).slice(0,1900),
      embeds:group.map(event=>carEmbed(event,origin))})
    remember(last?[...group,...rest]:group)
  }
  return loud.length
}
