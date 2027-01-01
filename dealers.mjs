import { searchMiles } from './rules.mjs'
import { cityDistance } from './location.mjs'
import { feeRoom, inBudget, maxPrice } from './cars.mjs'

export const searches=['lexus/is','lexus/gs','lexus/es','honda/accord','acura/tlx','toyota/camry','toyota/avalon','mazda/mazda6','infiniti/q50','subaru/wrx','acura/ilx','lexus/ls','lexus/rc',
  'acura/tl','acura/rlx','infiniti/g','infiniti/m','infiniti/q70','subaru/legacy','mazda/mazda3',
  'lexus/ct','lexus/hs','honda/civic:si','acura/tsx','acura/integra','nissan/maxima']
// Newest first, so cars listed while the pages load do not hide older ones.
export function searchURL(key,page=1){
  const [model,trim]=key.split(':')
  return 'https://www.truecar.com/used-cars-for-sale/listings/'+model+'/price-below-'+(maxPrice+feeRoom)+'/location-alpharetta-ga/?searchRadius=75&mileageHigh=150000&sort[]=created_date_desc'+(trim?'&trim='+trim:'')+(page>1?'&page='+page:'')
}

// Parse the public listing cards already included in the search page.
export function parseDealerPage(text,key){
  const tag=text.match(/<script[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  const cards=tag && JSON.parse(tag[1]).props.pageProps.__APOLLO_STATE__
  if(!cards) throw Error('Dealer page layout changed')
  const results=Object.values(cards).filter(c=>c?.__typename==='ConsumerSummaryListing')
  if(!results.length)throw Error('No dealer cards returned')
  const items=[]
  for(const r of results){
    const v=r.vehicle, d=v?.details, h=r.conditionHistory
    if(!v || d?.dealerState!=='GA' || v.condition!=='USED' || h?.isCleanTitle!==true)continue
    if(v.make?.slug+'/'+v.model?.slug!==key.split(':')[0])continue
    const distance=cityDistance(d.dealerCity)
    if(distance===null || !/^[A-HJ-NPR-Z0-9]{17}$/.test(v.vin||''))continue
    const miles=v.mileage,price=Math.round(r.pricing?.listPrice),mpg=v.mpg?.combined
    if(!(inBudget({price,allIn:true}) && miles>=1000 && miles<=150000 && distance<=searchMiles) || (mpg && mpg<=15))continue
    const date=d.listedAt?.slice(0,10)
    if(!date || !Number.isFinite(Date.parse(date)))continue
    const gallery=Object.values(r).find(x=>x?.__typename==='ListingImageConnection')
    const photos=[...new Set((gallery?.edges||[]).map(edge=>edge.node?.url)
      .filter(url=>typeof url==='string'&&url.startsWith('https://listings-prod.tcimg.net/')))].slice(0,20)
    const dealer=cards[r.dealership?.__ref]?.name
    const title=v.style?.name||v.style?.trimName||''
    const model=v.model.name
    const label=title.toLowerCase().startsWith(model.toLowerCase()+' ')?title:model+' '+title
    const name=v.year+' '+v.make.name+' '+label
    const rating=r.marketAnalysis?.priceQuality
    const accidents=h.accidentCount??null
    const ratingText={GREAT:'Great',HIGH:'High',EXCELLENT:'Excellent',FAIR:'Fair'}[rating]
    const note=[dealer,accidents===null?'Accident history unknown':accidents===0?'No accidents reported here':accidents+' accident reports',h.ownerCount?h.ownerCount+' owner'+(h.ownerCount>1?'s':''):'',d.engine, ...v.keyFeatures?.slice(0,3)||[]].filter(x=>x && x!=='Unknown').join(' · ')
    // Most sellers here promise no fees on top. The others may already have them in the price.
    items.push({source:'TrueCar',group:'dealer',name,price,allIn:true,fees:r.noExtraDealerFees===true?0:undefined,miles,mpg,engine:d.engine,clean:true,accidents,
      body:v.bodyStyle==='SEDAN'?'Sedan':'Other',vin:v.vin,seen:date,
      url:'https://www.truecar.com/used-cars-for-sale/listing/'+v.vin+'/',
      city:d.dealerCity,distance:Math.round(distance*10)/10,
      photo:photos[0]||null,photos:photos.length>1?photos:undefined,
      dealer,ownerCount:h.ownerCount,stock:d.stockNumber,trim:v.style?.trimName,
      transmission:d.transmission||v.transmission,drive:d.driveTypeAcronym,fuel:d.fuelType||v.fuelType,
      exterior:d.exteriorColorName||v.exteriorColor,interior:d.interiorColorName||v.interiorColor,
      features:v.keyFeatures?.filter(x=>typeof x==='string'&&x!=='Unknown').slice(0,24),
      cityMpg:v.mpg?.city,highwayMpg:v.mpg?.highway,
      rating,headline:ratingText?'TrueCar · '+ratingText+' price':'Dealer listing',
      note,links:{'Search page':searchURL(key)},ask:'Could you share the full history report, maintenance records and an itemized price including all dealer fees?'})
  }
  return items
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
// A new limit starts a new baseline, so cars that were already for sale do not count as arrivals.
const scope='all pages to $'+maxPrice
// Read advertised next pages in order. Commit the batch only after all pages succeed.
export async function dealerBatch(key,request=fetch,pause=wait,from,allowed=()=>true){
  const offers=new Map((from?.items||[]).map(r=>[r.url,r]))
  let idle=0,page=from?.page||1
  try{
    for(;page<=15;page++){
      if(!allowed())throw Object.assign(Error('Paused'),{paused:true})
      const res=await request(searchURL(key,page),{signal:AbortSignal.timeout(13000)})
      if(!res.ok)throw Object.assign(Error('HTTP '+res.status),{status:res.status})
      const html=await res.text()
      const size=offers.size
      for(const row of parseDealerPage(html,key))offers.set(row.url,row)
      // Some pages hold only distant cars. Several in a row mean the results are repeating.
      idle=size===offers.size?idle+1:0
      if(idle>2||!html.includes('page='+(page+1)))break
      await pause(3000)
    }
  }catch(error){
    if(offers.size)error.progress={page,items:[...offers.values()]}
    throw error
  }
  return [...offers.values()]
}

// The site turns requests away after about ten in a row, so each run stops short of that.
// An unfinished search keeps its pages and continues from there on the next run.
export async function updateDealers(old={},{pages=8,until=Infinity,load=fetch,pause=wait}={}){
  const next=structuredClone(old)
  // A retired trim search keeps its cars listed until its whole model has been read in full.
  const retired=Object.keys(next).filter(key=>key.includes('/')&&!searches.includes(key))
  const covered=key=>next[key.split(':')[0]]
  for(const key of retired)if(covered(key)&&!covered(key).scope)covered(key).attempt=''
  const due=key=>next[key]?.progress?'':next[key]?.attempt||''
  const keys=searches.slice().sort((a,b)=>due(a).localeCompare(due(b)))
  let used=0
  const request=(...args)=>{used++;return load(...args)}
  const allowed=()=>used<pages&&Date.now()<until
  for(const key of keys){
    if(!allowed())break
    if(used)await pause(3000)
    const attempt=new Date().toISOString()
    const prior=next[key]?.progress
    const from=prior?.scope===scope&&Date.parse(attempt)-Date.parse(prior.started)<12*3600000?prior:undefined
    try{
      const items=await dealerBatch(key,request,pause,from,allowed)
      next[key]={attempt,checked:attempt,scope,items}
      console.log(key,items.length,'matching dealer ads')
    }catch(e){
      const progress=e.progress&&{...e.progress,scope,started:from?.started||attempt}
      console.warn(key,e.message,progress?'on page '+progress.page:'')
      next[key]={...next[key],attempt,error:e.paused?undefined:e.message,progress}
      if([403,429].includes(e.status))break
    }
  }
  for(const key of retired)if(!covered(key)||covered(key).scope)delete next[key]
  return next
}
