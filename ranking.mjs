import {modelYear,reliability,factoryPower,liters,isHybrid,inBudget} from './cars.mjs'

// Pure functions shared by the collector, the authenticated UI and portable builds.
const clamp=(n,max)=>Math.max(0,Math.min(max,n))
const tenth=n=>Math.round(n*10)/10
const lexus=r=>/\blexus\b/i.test(r.name)
export const vehicleKey=r=>/^[A-HJ-NPR-Z0-9]{17}$/.test(r.vin||'')?'vin:'+r.vin:'ad:'+r.url
export const titleRisk=r=>!!r.titleWarnings?.length||/salvage|rebuilt|flood|lemon|branded|reconstruct|junk|no title/i.test(r.titleStatus||'')
export const minorRepair=r=>r.accidents===1&&r.checks?.minor===true&&!r.serious&&!titleRisk(r)
export const needsReview=r=>!!r.checks?.flagged||!!(r.damage||r.accidents>0)&&!minorRepair(r)

// The same badge sits at different levels. Touring is a middle trim at Mazda and the top one at Honda.
// Luxury makes start higher, since their base cars carry equipment other makes reserve for upper trims.
const trims={
  lexus:[[12,/Ultra Luxury|F[ -]?Sport|\bLuxury|Crafted/i],[9,/Premium|Sport/i],[7,/./i]],
  infiniti:[[12,/Red Sport|Sensory|Signature|Limited/i],[11,/Sport/i],[9,/Premium|Luxe|Essential|Technology|Touring/i],[8,/Journey/i],[5,/Pure/i],[7,/./i]],
  acura:[[12,/Advance|A-?Spec|Type[- ][RS]/i],[9,/Tech|Premium|Special Edition/i],[7,/./i]],
  honda:[[12,/Touring|Type R/i],[9,/EX-?L|\bSi\b/i],[8,/Sport/i],[6,/\bEX\b|\bSE\b|Special Edition/i],[3,/\bLX\b/i]],
  toyota:[[12,/XSE|Limited|Touring|\bTRD\b/i],[9,/XLE/i],[6,/\bSE\b/i],[3,/\bC?LE\b|\bL\b/i]],
  mazda:[[12,/Grand Touring|Signature|Reserve|Carbon/i],[9,/Premium|Preferred|Club/i],[7,/Touring|Select/i],[4,/Sport|\bSV\b/i]],
  nissan:[[12,/Platinum|Nismo/i],[10,/\bSL\b|\bSR\b|Touring/i],[6,/\bSV\b/i],[3,/\bS\b/i]],
  subaru:[[12,/Limited|Touring|\bSTI\b|\bGT\b/i],[8,/Premium|Sport/i],[3,/Base/i]]
}
const otherTrims=[[12,/Limited|Touring|Platinum|Type S/i],[9,/Premium|EX-?L|Technology|Luxury|Sport/i],[6,/\bS[EV]\b|\bEX\b/i],[3,/Base|\bL[XE]\b/i]]
function trimPoints(r){
  const text=r.name+' '+(r.trim||''),brand=text.match(/\b(lexus|infiniti|acura|honda|toyota|mazda|nissan|subaru)/i)?.[1].toLowerCase()
  return (trims[brand]||otherTrims).find(([,badge])=>badge.test(text))?.[0]??5
}

function power(r){
  // Prefer actual specs over model-name hints. Unknown horsepower stays unknown.
  if(r.zeroToSixty>0)return clamp(15-(r.zeroToSixty-5.5)*3,15)
  const rated=r.hp||factoryPower(r)
  if(rated>0){
    const hp=r.weightLb>0?rated*3600/r.weightLb:rated
    return clamp(3+(hp-180)*.09+(rated>=300?1.5:0),15)
  }
  const text=r.name+' '+(r.engine||r.modelEngine||'')
  if(/\b(?:STI|Type R|Type S|Q50 3\.0t|[GM]37x?|GS ?350|IS ?350|RLX)\b/i.test(text))return 13
  if(/\b(?:WRX|V-?6|350|2\.0T|Mazdaspeed\d?|Si|3\.7|3\.0t|3\.5|Avalon)\b|\bturbo/i.test(text))return 10
  return 5
}

// "Mazda Mazda6", "Mazda6", "G G37x" and "G37" are the same models under different site names.
function family(r){
  const m=r.name.match(/\b(lexus|infiniti|nissan|acura|toyota|honda|mazda|subaru|scion|mitsubishi|suzuki|isuzu|datsun)\s*([\w-]+)/i)
  if(!m)return ''
  const badge=m[1].toLowerCase()==='infiniti'&&r.name.match(/\b([GM]\d\d)/i)?.[1]
  const mazda=m[1].toLowerCase()==='mazda'&&r.name.match(/\bmazda(speed)? ?([2356])\b/i)
  const model=mazda?(mazda[1]||'')+mazda[2]:(badge||m[2]).toLowerCase().replace(/^(is|es|gs|ls|rc|rx|nx)\d{3}[th]?$/,'$1')
  return m[1].toLowerCase()+' '+model.toLowerCase()
}
function powertrain(r){
  const text=r.name+' '+(r.engine||r.modelEngine||''),size=liters(r)
  const badge=text.match(/\b(?:IS|GS|ES|LS|RC|RX)\s?(\d{3}[ht]?)\b/i)?.[1].toLowerCase()
  const cylinders=r.cylinders||Number(text.match(/\b(?:[IVHL]|Inline|Flat)-?([468])\b/i)?.[1])
  return [badge,size,cylinders,isHybrid(r)?'hybrid':size&&'gas',
    /AWD|4WD|4X4/i.test(r.drive||'')?'AWD':/FWD|RWD/i.exec(r.drive||'')?.[0].toUpperCase(),r.generation]
}
function profileForPrice(r){
  const listed=/^(?:TrueCar|Autotrader|Cars\.com|CarGurus|CarMax|Carvana)$/.test(r.source)
  const seller=r.owner?'owner':r.dealer||r.group==='dealer'||listed?'dealer':'unknown'
  const model=family(r)
  const key=who=>model&&[model,who,minorRepair(r)?'repaired':'sound'].join('|')
  return {row:r,key:key(seller),dealers:seller!=='dealer'&&key('dealer'),year:modelYear(r),hp:r.hp||factoryPower(r),
    body:r.body==='Unknown'?'':r.body,trim:trimPoints(r),engine:powertrain(r),id:vehicleKey(r)}
}
const clash=(a,b)=>a&&b&&a!==b
const similar=(p,q)=>Math.abs(q.year-p.year)<=4&&Math.abs(p.row.miles-q.row.miles)<=50000&&Math.abs(q.trim-p.trim)<=3&&
  !clash(p.body,q.body)&&!p.engine.some((v,i)=>clash(v,q.engine[i]))&&!(p.hp&&q.hp&&Math.abs(p.hp-q.hp)>p.hp*.12)
const gap=(p,q)=>Math.abs(p.year-q.year)/2+Math.abs(p.row.miles-q.row.miles)/25000

// How asking prices move with age and mileage inside each model, from the local ads themselves.
function priceTrend(pools){
  let yy=0,ym=0,mm=0,yp=0,mp=0,count=0
  for(const pool of pools){
    if(pool.length<3)continue
    const mean=value=>pool.reduce((sum,p)=>sum+value(p),0)/pool.length
    const price=p=>Math.log(p.row.price),miles=p=>p.row.miles/10000
    const averages=[mean(p=>p.year),mean(miles),mean(price)]
    for(const p of pool){
      const y=p.year-averages[0],m=miles(p)-averages[1],dollars=price(p)-averages[2]
      yy+=y*y;ym+=y*m;mm+=m*m;yp+=y*dollars;mp+=m*dollars;count++
    }
  }
  const divisor=yy*mm-ym*ym
  // Too few ads to measure. These are the rates seen across several hundred local cars.
  if(count<40||divisor<=0)return {year:.045,miles:-.044}
  return {year:clamp((yp*mm-ym*mp)/divisor-.01,.09)+.01,miles:-clamp((ym*yp-yy*mp)/divisor-.01,.07)-.01}
}

// One recent ask per vehicle, including recent archived offers. No inferred sale prices.
// Never mix the same vehicle into its own benchmark, even across different sites. A dealer car
// still waiting on a title check counts as an asking price. Cars with a known problem do not.
export function compareAsks(rows,now=Date.now()){
  const profiles=rows.map(profileForPrice),pools=new Map()
  for(const p of profiles){
    const r=p.row,age=now-Date.parse(r.track?.last)
    if(!p.key||!p.year||!p.id.startsWith('vin:')||r.sold||r.modified||r.group==='avoid'||titleRisk(r)||needsReview(r)||
       !(age>=0&&age<=90*86400000)||!inBudget(r))continue
    if(!pools.has(p.key))pools.set(p.key,new Map())
    const pool=pools.get(p.key),prior=pool.get(p.id)?.row
    if(!prior||prior.track.last<r.track.last||prior.track.last===r.track.last&&prior.price>r.price)pool.set(p.id,p)
  }
  const cars=new Map([...pools].map(([key,pool])=>[key,[...pool.values()]]))
  const trend=priceTrend(cars.values())
  return profiles.map(p=>{
    const problem=needsReview(p.row)||titleRisk(p.row)||p.row.modified
    const peersIn=key=>problem?[]:(cars.get(key)||[]).filter(q=>q.id!==p.id&&similar(p,q)).sort((a,b)=>gap(p,a)-gap(p,b)).slice(0,9)
    // Private ads rarely publish a VIN. Dealer asks run about 5% higher locally, so they still make a useful guide.
    const own=peersIn(p.key),dealers=p.dealers&&own.length<3?peersIn(p.dealers):[]
    const peers=dealers.length>=3?dealers:own
    // Restate each ask at this car's year and mileage, then take the middle of the nearest nine.
    const comparables=peers.map(q=>{
      const {url,price,miles,name,inactive,track,clean}=q.row
      const change=trend.year*(p.year-q.year)+trend.miles*(p.row.miles-miles)/10000
      return {url,price,adjusted:Math.round(price*Math.exp(change)),miles,name,inactive,clean:!!clean,last:track.last}
    }).sort((a,b)=>a.adjusted-b.adjusted)
    const prices=comparables.map(r=>r.adjusted)
    const count=prices.length,mid=Math.floor(count/2)
    const median=count>=3?Math.round((prices[mid]+prices[count-1-mid])/2):null
    return {...p.row,market:peers===dealers?{count,median,dealers:true}:{count,median},comparables}
  })
}

// One vehicle can have several independent asking prices. Offers with the same VIN share history signals and direct links.
const sameVin=r=>'Same VIN · '+r.source+' $'+r.price.toLocaleString('en-US')
export function shareFacts(offers,now=Date.now()){
  const age=when=>now-Date.parse(when),recent=when=>age(when)<7*86400000
  const direct=offers.find(r=>r.direct&&!r.inactive)
  const report=offers.find(r=>r.carfax&&!r.inactive)
  const evidence=offers.filter(r=>r.accidents>0||r.damage||r.group==='avoid'||r.sold)
    .map(r=>({...r,original:r}))
  for(const row of offers){
    const others=offers.filter(r=>r!==row)
    const risk=evidence.find(r=>r.original!==row&&
      !(r.accidents===1&&row.accidents===1&&!r.serious&&!r.sold&&r.group!=='avoid'))
    if(risk){
      // A single accident stays reviewable everywhere. Anything worse keeps every offer out.
      const single=risk.accidents===1&&!risk.damage&&!risk.serious&&!risk.sold&&risk.group!=='avoid'
      if(single&&!(row.accidents>1))row.accidents=1
      else{
        if(risk.damage||risk.accidents>0)row.damage=true
        row.group='avoid'
      }
      row.note='Same VIN on '+risk.source+': '+(risk.accidents>0?risk.accidents+' reported accident(s).':'History or availability warning.')+' '+row.note
    }
    if(direct&&row!==direct)row.dealerUrl=direct.url
    if(report)row.carfax=report.carfax
    row.links={...row.links}
    for(const r of others.filter(r=>!r.inactive)){
      row.links[sameVin(r)]=r.url
    }
  }
  // A brand belongs to the VIN, so a clean title reported on one site covers the same car elsewhere.
  const proof=offers.find(r=>r.clean&&!r.owner&&age(r.track?.last||r.seen)<60*86400000)
  if(proof&&!offers.some(r=>r.group==='avoid'||titleRisk(r))){
    for(const row of offers.filter(r=>!r.clean&&!r.owner)){
      Object.assign(row,{clean:true,titleSource:proof.source,headline:'Clean title on '+proof.source,
        accidents:row.accidents??proof.accidents,ownerCount:row.ownerCount??proof.ownerCount,trim:row.trim||proof.trim,
        // A good price stays a good price when another site asks the same or less for that car.
        rating:row.rating??(row.price<=proof.price?proof.rating:undefined),
        dealer:row.dealer||proof.dealer,group:['pending','inbox'].includes(row.group)?'dealer':row.group})
    }
  }
  // A car already seen elsewhere is not new just because another site picked it up.
  if(offers.some(r=>!recent(r.track?.first||r.seen)||r.seen&&!recent(r.seen)))for(const row of offers)row.fresh=false
}

// A car someone removed counts as archived everywhere, whatever its source still says.
export const withRemoved=(rows,removed={})=>rows.map(r=>removed[r.url]?{...r,inactive:true,removed:true}:r)

// Subaru sold the WRX as an Impreza through 2014, and a Mazdaspeed3 has the VIN of a Mazda3.
const modelName=name=>family({name}).replace('impreza','wrx').replace('speed','')
export function sameCar(ad,car,years=0){
  const [listed,built]=[ad,car].map(name=>modelYear({name}))
  return (!listed||Math.abs(listed-built)<=years)&&modelName(ad)===modelName(car)
}
// A VIN someone adds to an ad works like one its site lists. It fills in the engine and brings along what other sites say about that car.
export function withVins(rows,vins={}){
  const given=rows.map(r=>{
    const known=vins[r.url]
    // A VIN from the site itself always wins.
    if(!known||r.vin&&!r.fromAlert)return r
    const {vin,car,hp,hpSource,...facts}=known,row={...r,vin,vinAdded:r.source!=='CARFAX'}
    if(car&&!sameCar(r.name,car))row.vinCar=car
    // Ads often get the year wrong by one. With a bigger gap or another model, take nothing else from the VIN.
    if(car&&!sameCar(r.name,car,1))return row
    if(hp&&(!row.hp||row.hpSource))Object.assign(row,{hp,hpSource})
    for(const [key,value] of Object.entries(facts))
      if([undefined,null,'','Unknown'].includes(row[key])&&!(key==='engine'&&row.modelEngine))row[key]=value
    return row
  })
  const believable=r=>!r.vinCar||sameCar(r.name,r.vinCar,1)
  const added=r=>r.vin&&(r.vinAdded||r.fromAlert||r.manual)&&believable(r),linked=new Map()
  for(const row of given.filter(added)){
    const others=given.filter(r=>r.vin===row.vin&&r.url!==row.url&&believable(r))
    if(!others.length)continue
    const offers=[row,...others].map(r=>({...r}))
    shareFacts(offers)
    linked.set(row,offers[0])
    // The other offers already share what they know. They only gain a link to this one.
    if(!row.inactive)for(const other of others.filter(r=>!added(r))){
      const before=linked.get(other)||other
      linked.set(other,{...before,links:{...before.links,[sameVin(row)]:row.url}})
    }
  }
  return given.map(r=>linked.get(r)||r)
}

// Saved cars stay personal. Evidence recorded by a signed-in reviewer is shared.
export function applyChecks(row,checks){
  if(!checks)return row
  const clean=checks.clean&&!titleRisk(row)&&row.group!=='avoid'
  return {...row,checks,clean:!!(row.clean||clean),verified:!!(row.verified||clean),
    group:clean&&row.group==='owners'?'verified':row.group}
}

// Local estimates miss by about 7% when tested on cars with a known ask. A smaller gap is a fair price.
export const fairGap=.07
// Points per component. They add up to 100.
const weights={value:25,reliability:20,power:13,mileage:12,trim:10,history:8,price:5,year:4,sedan:3}
export function rank(r){
  const count=r.market?.count||0
  const benchmark=r.market?.median||r.localRef||r.guide||null
  const source=r.market?.median?r.market.dealers?'Dealer median':'Local median':r.localRef?'Local comparison':r.guide?(r.manual?'Your reference':'KBB guide'):r.rating?'Source rating':'Insufficient data'
  const savings=benchmark?benchmark-r.price:null
  const rated={EXCELLENT:.75,GREAT:.65,FAIR:.5,HIGH:.2}[r.rating]
  // Half the points mean a fair or unknown price. More nearby cars make the local estimate count for more.
  const edge=benchmark?clamp((Math.abs(savings)/benchmark-fairGap)/.18,1)*Math.sign(savings):0
  const local=benchmark?.5+edge*(r.market?.median?.5:.25):rated??.5
  const trust=rated===undefined?1:r.market?.median?count/(count+3):.5
  const value=local*trust+(rated??.5)*(1-trust)
  const documented=minorRepair(r),dependable=reliability(r)
  const history=((r.clean?4:0)+(r.accidents!=null?2:0)+(r.checks?.service?4:0))/10
  const miles=r.miles-(r.checks?.service?Math.max(0,r.miles-100000)*.4:0)
  const adjustment=lexus(r)?2000:0
  const parts=[
    ['Market value',value,weights.value],['Reliability',dependable.points/20,weights.reliability],['Performance',power(r)/15,weights.power],
    ['Mileage',(150000-miles)/90000,weights.mileage],['Trim & equipment',trimPoints(r)/12,weights.trim],
    ['History & records',history,weights.history],['Affordability',(20000-r.price+adjustment)/10000,weights.price],
    ['Model year',(modelYear(r)-2010)/12,weights.year],['Body style',r.body==='Sedan'?1:0,weights.sedan]
  ].map(([key,share,max])=>[key,tenth(clamp(share,1)*max),max])
  if(r.checks?.flagged)parts.push(['Flagged by reviewer',-10])
  else if(documented)parts.push(['Documented minor accident',-4])
  else if(needsReview(r))parts.push(['Unresolved history',-10])
  if(r.modified)parts.push(['Modifications',-8])
  if(modelYear(r)&&modelYear(r)<2015&&r.miles<15000)parts.push(['Check odometer',-20])
  const score=tenth(clamp(parts.reduce((sum,[,n])=>sum+n,0),100))
  const risky=needsReview(r)||titleRisk(r)||!r.clean||r.group==='avoid'||r.inactive||r.sold
  const high=!risky&&count>=5&&r.market?.median&&r.accidents!=null&&r.hp>0&&r.checks?.service&&r.vin
  const confidence=high?'High':!risky&&(benchmark||r.rating)&&r.accidents!=null?'Medium':'Low'
  const verdict=r.inactive||r.sold?'Archived':risky?'Needs review':score>=85&&high&&value>=.6?'Exceptional deal':
    score>=72&&confidence!=='Low'&&value>=.6?'Strong deal':score>=66?'Worth considering':score>=60?'Consider negotiating':'Low priority'
  return {parts,score,confidence,verdict,source,benchmark,savings,count,adjustment,reliability:dependable,value:parts[0][1],
    // Far below similar cars usually has a reason. Ask before driving over.
    cheap:!!r.market?.median&&savings>benchmark*.25}
}

export const priority=row=>rank(row).score
export const reasons=row=>rank(row).parts
export function sortMatches(rows){
  return rows.map(row=>({row,score:priority(row)}))
    .sort((a,b)=>b.score-a.score||a.row.miles-b.row.miles||a.row.price-b.row.price)
    .map(entry=>entry.row)
}
export function shortlist(row,{beforeFirstScan=false}={}){
  if(!row.track&&!row.verified&&!row.checks?.clean&&!(beforeFirstScan&&row.snapshot&&row.group==='picks'))return false
  if(!row.clean||row.sold||row.inactive||row.group==='avoid'||titleRisk(row)||needsReview(row)||
    !inBudget(row)||row.miles>150000||row.distance>60||row.rating==='HIGH'||row.modified||
    (row.mpg&&parseInt(row.mpg)<=15)||row.owner&&!row.verified)return false
  // Lower prices are preferred, so a car at $20,000 or more has to score higher to join the list.
  // Under about 170 hp is too slow at any price. A serious known defect needs complete service records first.
  return priority(row)>=(row.price>=20000?68:60)&&power(row)>=2&&(power(row)>=9||trimPoints(row)>=9)&&reliability(row).points>=7
}
// One confirmation away from Best matches: a clean title, or receipts for a single minor accident.
export function openCheck(row){
  if(row.group==='avoid'||row.damage||titleRisk(row)||row.checks?.flagged)return null
  if(!row.clean)return shortlist({...row,clean:true,verified:true})?'title':null
  return row.accidents===1&&!row.serious&&!minorRepair(row)&&shortlist({...row,checks:{...row.checks,minor:true}})?'repair':null
}
