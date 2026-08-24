// Pure functions shared by the collector, the authenticated UI and portable builds.
const clamp=(n,max)=>Math.max(0,Math.min(max,n))
const tenth=n=>Math.round(n*10)/10
const modelYear=r=>Number(r.name.match(/\b(?:19|20)\d{2}\b/)?.[0])||0
const lexus=r=>/\blexus\b/i.test(r.name)
export const vehicleKey=r=>/^[A-HJ-NPR-Z0-9]{17}$/.test(r.vin||'')?'vin:'+r.vin:'ad:'+r.url
export const titleRisk=r=>!!r.titleWarnings?.length||/salvage|rebuilt|flood|lemon|branded|reconstruct|junk|no title/i.test(r.titleStatus||'')
export const minorRepair=r=>r.accidents===1&&r.checks?.minor===true&&!r.serious&&!titleRisk(r)
export const needsReview=r=>!!r.checks?.flagged||!!(r.damage||r.accidents>0)&&!minorRepair(r)

function trimPoints(r){
  const text=r.name+' '+(r.trim||'')
  if(/\b(?:Ultra Luxury|F[ -]?Sport|Limited|Signature|Grand Touring Reserve|Type [RS]|Advance|XSE|STI|A-Spec|Platinum|Red Sport|Touring)\b/i.test(text))return 12
  if(/\b(?:Premium|EX-?L|XLE|Luxe|Technology|Luxury|Sport|Si|TRD|SR)\b/i.test(text))return 9
  if(/\b(?:SE|EX|SV|Special Edition)\b/i.test(text))return 6
  if(/\b(?:Base|LX|LE)\b/i.test(text))return 3
  return 5
}

function performance(r){
  // Prefer actual specs over model-name hints. Unknown horsepower stays unknown.
  if(r.zeroToSixty>0)return clamp(15-(r.zeroToSixty-5.5)*3,15)
  if(r.hp>0){
    const hp=r.weightLb>0?r.hp*3600/r.weightLb:r.hp
    return clamp(3+(hp-180)*.09+(r.hp>=300?1.5:0),15)
  }
  const text=r.name+' '+(r.engine||r.modelEngine||'')
  if(/\b(?:STI|Type R|Type S|Q50 3\.0t|G37|M37|GS ?350|IS ?350|RLX)\b/i.test(text))return 13
  if(/\b(?:WRX|V-?6|350|2\.0T|Turbo|Mazdaspeed\d?|Si|3\.7|3\.0t|3\.5|Avalon)\b/i.test(text))return 10
  return 5
}

function family(r){
  const m=r.name.match(/\b(lexus|infiniti|nissan|acura|toyota|honda|mazda|subaru|scion|mitsubishi|suzuki|isuzu|datsun)\s*([\w-]+)/i)
  if(!m)return ''
  const model=m[2].toLowerCase().replace(/^(is|es|gs|ls|rc|rx|nx)\d{3}[th]?$/,'$1')
  return m[1].toLowerCase()+' '+model
}
function powertrain(r){
  const s=r.name+' '+(r.engine||r.modelEngine||'')
  const size=s.match(/\b(\d\.\d)\s?(?:L|T)?\b/i)?.[1]
  const badge=s.match(/\b(?:IS|GS|ES|LS|RC|RX)\s?(\d{3}[ht]?)\b/i)?.[1]
  const cylinders=s.match(/\b([IVH])-?([468])\b/i)
  return [badge?.toLowerCase(),size,cylinders&&cylinders[1].toLowerCase()+cylinders[2],
    /hybrid/i.test(s)?'hybrid':/turbo|\d\.\dt\b/i.test(s)?'turbo':'',r.drive?.toUpperCase(),r.generation]
}
function profileForPrice(r){
  const seller=r.owner?'owner':r.dealer||r.group==='dealer'||r.source==='TrueCar'?'dealer':'unknown'
  const history=minorRepair(r)?'repaired':r.accidents===0?'clear':'unknown'
  const model=family(r)
  return {row:r,key:model&&[model,seller,history,r.body].join('|'),year:modelYear(r),
    trim:trimPoints(r),engine:powertrain(r),id:vehicleKey(r)}
}

// One recent ask per vehicle, including recent archived offers. No inferred sale prices.
// Never mix the same vehicle into its own benchmark, even across different sites.
export function compareAsks(rows,now=Date.now()){
  const profiles=rows.map(profileForPrice),pools=new Map()
  for(const p of profiles){
    const r=p.row,age=now-Date.parse(r.track?.last)
    if(!p.key||!p.year||!p.id.startsWith('vin:')||!r.clean||r.sold||r.modified||r.group==='avoid'||titleRisk(r)||needsReview(r)||
       !(age>=0&&age<=90*86400000)||!(r.price>=3000&&r.price<20000))continue
    if(!pools.has(p.key))pools.set(p.key,[])
    pools.get(p.key).push(p)
  }
  return profiles.map(p=>{
    const byVehicle=new Map()
    for(const q of needsReview(p.row)||titleRisk(p.row)||p.row.modified?[]:pools.get(p.key)||[]){
      if(q.id===p.id||Math.abs(q.year-p.year)>2||Math.abs(p.row.miles-q.row.miles)>25000||
         Math.abs(q.trim-p.trim)>3||q.engine.some((v,i)=>v&&p.engine[i]&&v!==p.engine[i]))continue
      const prior=byVehicle.get(q.id)
      if(!prior||prior.track.last<q.row.track.last||
        prior.track.last===q.row.track.last&&prior.price>q.row.price)byVehicle.set(q.id,q.row)
    }
    const comparables=[...byVehicle.values()].sort((a,b)=>a.price-b.price)
      .map(({url,price,miles,name,inactive,track})=>({url,price,miles,name,inactive,last:track.last}))
    const prices=comparables.map(r=>r.price)
    const count=prices.length,mid=Math.floor(count/2)
    const median=count>=3?Math.round((prices[mid]+prices[count-1-mid])/2):null
    return {...p.row,market:{count,median},comparables}
  })
}

// Saved cars stay personal. Evidence recorded by a signed-in reviewer is shared.
export function applyChecks(row,checks){
  if(!checks)return row
  const clean=checks.clean&&!titleRisk(row)&&row.group!=='avoid'
  return {...row,checks,clean:!!(row.clean||clean),verified:!!(row.verified||clean),
    group:clean&&row.group==='owners'?'verified':row.group}
}

export function rank(r){
  const count=r.market?.count||0
  const benchmark=r.market?.median||r.localRef||r.guide||null
  const source=r.market?.median?'Local median':r.localRef?'Local comparison':r.guide?(r.manual?'Your reference':'KBB guide'):r.rating?'Source rating':'Insufficient data'
  const savings=benchmark?benchmark-r.price:null
  const value=benchmark?clamp(16+clamp(Math.abs(savings)/benchmark*80,r.market?.median?16:8)*Math.sign(savings),32):
    ({EXCELLENT:24,GREAT:21,FAIR:16,HIGH:6}[r.rating]??16)
  const documented=minorRepair(r)
  const history=clamp((r.clean?4:0)+(r.accidents!=null?2:0)+(r.checks?.service?4:0),10)
  const miles=r.miles-(r.checks?.service?Math.max(0,r.miles-100000)*.4:0)
  const adjustment=lexus(r)?2000:0
  const parts=[
    ['Market value',value,32],['Performance',performance(r),15],
    ['Mileage',clamp((150000-miles)/6400,14),14],['Trim & equipment',trimPoints(r),12],
    ['History & records',history,10],['Affordability',clamp((20000-r.price+adjustment)/1250,8),8],
    ['Model year',clamp((modelYear(r)-2010)/2,6),6],['Body style',r.body==='Sedan'?3:0,3]
  ].map(([key,points,max])=>[key,tenth(points),max])
  if(r.checks?.flagged)parts.push(['Flagged by reviewer',-10])
  else if(documented)parts.push(['Documented minor accident',-4])
  else if(needsReview(r))parts.push(['Unresolved history',-10])
  if(r.modified)parts.push(['Modifications',-8])
  if(modelYear(r)&&modelYear(r)<2015&&r.miles<15000)parts.push(['Check odometer',-20])
  const score=tenth(clamp(parts.reduce((sum,[,n])=>sum+n,0),100))
  const risky=needsReview(r)||titleRisk(r)||!r.clean||r.group==='avoid'||r.inactive||r.sold
  const high=!risky&&count>=5&&r.market?.median&&r.accidents!=null&&r.hp>0&&r.checks?.service&&r.vin
  const confidence=high?'High':!risky&&(benchmark||r.rating)&&r.accidents!=null?'Medium':'Low'
  const verdict=r.inactive||r.sold?'Archived':risky?'Needs review':score>=90&&high&&savings>0?'Exceptional deal':
    score>=80&&confidence!=='Low'&&value>16?'Strong deal':score>=70?'Worth considering':score>=60?'Consider negotiating':'Low priority'
  return {parts,score,confidence,verdict,source,benchmark,savings,count,adjustment,value:tenth(value)}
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
    row.price>=20000||row.miles>150000||row.distance>60||row.rating==='HIGH'||row.modified||
    (row.mpg&&parseInt(row.mpg)<=15)||row.owner&&!row.verified)return false
  return priority(row)>=60&&(performance(row)>=9||trimPoints(row)>=9)
}
