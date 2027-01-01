import { readFile, writeFile, rename } from 'node:fs/promises'
import { fillSpecs } from './specs.mjs'
import { titleRisk } from './ranking.mjs'
export const load=async name=>JSON.parse(await readFile(name,'utf8'))
export async function save(name,obj){
  const tmp=name+'.'+process.pid+'.tmp'
  await writeFile(tmp,JSON.stringify(obj,null,2)+'\n')
  await rename(tmp,name)
}
const day=86400000

// Key each ad by canonical source URL, even when a second source has the same VIN.
// This keeps different fees at two websites from generating a bogus price cut.
export function advance(old,feed,dealers,now=new Date().toISOString()){
  const state=structuredClone(old||{records:{},started:now})
  const entries=new Map()
  // Each source starts with its own baseline. Cars found by its first check, or by a wider
  // search later on, were already for sale and are not new arrivals.
  const sources={...state.sources}
  const groups=[['Facebook',feed],...Object.entries(dealers)].map(([key,group])=>[group.scope?key+' '+group.scope:key,group])
  for(const [key,{items,checked}] of groups){
    for(const row of items||[])if(!entries.has(row.url)||entries.get(row.url).checked<checked)
      entries.set(row.url,{row,checked,baseline:!sources[key]})
  }
  for(const [key,{checked}] of groups)if(checked)sources[key]??=checked
  for(const [url,{row,checked,baseline}] of entries){
    let r=state.records[url]
    if(!r)r=state.records[url]={first:checked,baseline,prices:[]}
    if(!r.last || checked>=r.last){
      if(r.prices.at(-1)?.price!==row.price)r.prices.push({at:checked,price:row.price})
      r.row=row
      r.last=checked
    }
    delete r.missing
  }
  for(const [url,r] of Object.entries(state.records)){
    if(!entries.has(url))r.missing??=now
    if(Date.parse(now)-Date.parse(r.missing)>180*day)delete state.records[url]
  }
  return {...state,sources,updated:now}
}

const vinNotes={
  'JN1EV7AP8LM200538':['A previous vehicle history check showed minor damage. Ask for repair documentation.','https://www.capitalone.com/cars/vehicle-details/2020/INFINITI/Q50/3.0T%2BLuxe/JN1EV7AP8LM200538',true,false,'Vehicle listing'],
  'JM1GJ1W52G1443713':['CARFAX listed 14 service records and no reported accident or damage. The last listed service was at 110,580 miles.','https://www.carfax.com/Used-Mazda-Mazda6-Suwanee-GA_w446_c24840',false],
  '19UUB3F51FA007401':['AutoCheck reported a clean title, no damage or accidents and 10 service records on Dec 23. Verify the package. CarMax lists Advance while AutoCheck lists Technology.','https://www.carmax.com/car/28446596',false,false,'CarMax'],
  'JTHBK1GG5F2209998':['The dealer discloses damage on April 23, 2025, with unknown severity. Request photos and repair invoices before considering it.','https://www.carmaautogroup.com/inventory/lexus/es/21415/',true,false,'Dealer disclosure'],
  '4T1BK1EB2EU109851':['History conflict. CARFAX reported a minor accident and 16 service records. Its Dec 28 ask was $16,377 with fees.','https://www.carfax.com/Used-Toyota-Avalon-Lawrenceville-GA_w629_c17277',true,true],
  '4T1BZ1FB9KU006657':['Minor damage reported by CARFAX, 7 service records. CARFAX showed $18,598 with fees on Dec 28. Ask for the repair records and a written quote.','https://www.carfax.com/Used-Toyota-Avalon-Marietta-GA_w629_c24810',true],
  'JTHBE1BL0D5027701':['CARFAX reported minor damage, 24 service records and a Premium package.','https://www.carfax.com/Used-Lexus-GS-Lawrenceville-GA_w415_c17277',true],
  '19UUB2F51JA001584':['CARFAX listed 21 service records and no reported accident or damage on Dec 28.','https://www.carfax.com/Used-Acura-TLX-Chattanooga-TN_w5_c10234',false],
  'JTHCE1BL1D5014489':['Odometer conflict. Service recorded at 115,022 miles, higher than the advertised 112,298.','https://www.carfax.com/Used-Lexus-GS-Atlanta-GA_w415_c16158',true,true],
  'JTHBE1BL2E5041956':['CARFAX reported minor damage and 19 service records. Ask for repair receipts.','https://www.carfax.com/Used-Lexus-GS-Atlanta-GA_w415_c16158',true]
}
export function view(state,reviewed,specs={}){
  const age=when=>Date.parse(state.updated)-Date.parse(when)
  const recent=when=>age(when)<7*day
  const rows=new Map(reviewed.map(r=>[r.url,{...r,snapshot:true}]))
  const alias=new Map(reviewed.filter(x=>x.links?.['Other FB link']).map(x=>[x.links['Other FB link'],x.url]))
  for(const [url,r] of Object.entries(state.records)){
    if(alias.has(url) && state.records[alias.get(url)])continue
    const id=alias.get(url)||url
    const review=rows.get(id)
    const row=review? {...review,price:r.row.price,distance:r.row.distance??review.distance,reviewPrice:review.price,snapshot:false} : {...r.row}
    if(!review && (row.source==='TrueCar'||vinNotes[row.vin])){
      row.note=row.note.replace(/ · Unknown/g,'')
      if(row.city==='Lawreneville')row.city='Lawrenceville'
      const info=vinNotes[row.vin]
      if(info){
        const [note,href,damage,flag,source='CARFAX']=info
        row.links={...row.links,[source]:href}
        if(row.vin==='19UUB3F51FA007401'){
          row.links.AutoCheck='https://www.carmax.com/car/28446596/vehicle-history'
          row.hp=290
          row.ask='Can you confirm Technology or Advance with the factory build sheet, send timing belt and other service invoices, and quote the total with all fees?'
        }
        row.damage=damage
        if(damage)row.ask='Could you share the full history report, photos and invoices for the reported damage, service records and an itemized price including dealer fees?'
        if(flag)row.group='avoid'
        row.note=note+' '+row.note.replace('No accidents reported here','No accidents listed on TrueCar')
      }
    }
    const prev=r.prices.at(-2), last=r.prices.at(-1)
    row.track={first:r.first,last:r.last,missing:r.missing,prices:r.prices,baseline:r.baseline}
    if(!row.sold && prev && last.price<prev.price && recent(last.at))row.drop=prev.price-last.price
    // Use the listing date when a site publishes one. Otherwise rely on the first time the tracker saw it.
    row.fresh=!row.sold && recent(r.first) && (row.seen?recent(row.seen):!r.baseline)
    // A blocked source can miss a day. After two its cars count as gone.
    if(row.sold || r.missing || age(r.last)>2*day)row.inactive=true
    rows.set(id,row)
  }
  for(const row of rows.values()){
    fillSpecs(row,specs[row.vin])
    // Nothing confirms a reviewed ad that no scan has ever found. Let it go after a month.
    if(!row.track && state.updated && age(row.seen)>30*day)row.inactive=true
  }
  // One vehicle can have several independent asking prices. Share history signals and direct links.
  const vehicles=new Map()
  for(const row of rows.values()){
    if(!row.vin)continue
    if(!vehicles.has(row.vin))vehicles.set(row.vin,[])
    vehicles.get(row.vin).push(row)
  }
  for(const offers of vehicles.values()){
    if(offers.length<2)continue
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
        row.links['Same VIN · '+r.source+' $'+r.price.toLocaleString('en-US')]=r.url
      }
    }
    // A brand belongs to the VIN, so a clean title reported on one site covers the same car elsewhere.
    const proof=offers.find(r=>r.clean&&!r.owner&&age(r.track?.last||r.seen)<60*day)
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
  return [...rows.values()]
}

export async function readOr(name,fallback){
  try{return await load(name)}catch(e){if(e.code==='ENOENT')return fallback;throw e}
}
