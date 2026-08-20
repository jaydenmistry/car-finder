import { searchMiles } from './rules.mjs'
import { cityDistance } from './location.mjs'

export const searches=['honda/accord:touring','lexus/is','lexus/gs','lexus/es','toyota/avalon','acura/tlx','toyota/camry:xse','mazda/mazda6','honda/accord:sport','lexus/is:is-350','honda/accord:ex-l','infiniti/q50','toyota/camry:xle','acura/ilx','lexus/ls','lexus/rc',
  'acura/tl','acura/rlx','infiniti/g','toyota/camry','honda/accord','infiniti/m','infiniti/q70',
  'subaru/legacy','mazda/mazda3','lexus/ct','lexus/hs','honda/civic:si','acura/tsx','acura/integra','nissan/maxima']
export function searchURL(key,page=1){
  const [model,trim]=key.split(':')
  return 'https://www.truecar.com/used-cars-for-sale/listings/'+model+'/price-below-20000/location-alpharetta-ga/?searchRadius=75'+(trim?'&trim='+trim:'')+(page>1?'&page='+page:'')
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
    if(!(price>=3000 && price<20000 && miles>=1000 && miles<=150000 && distance<=searchMiles) || (mpg && mpg<=15))continue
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
    items.push({source:'TrueCar',group:'dealer',name,price,miles,mpg,engine:d.engine,clean:true,accidents,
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

// Read advertised next pages in order. Commit the batch only after all pages succeed.
export async function dealerBatch(key,request=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))){
  const offers=new Map()
  for(let page=1;page<=3;page++){
    if(page>1)await pause(900)
    const res=await request(searchURL(key,page),{signal:AbortSignal.timeout(13000)})
    if(!res.ok)throw Object.assign(Error('HTTP '+res.status),{status:res.status})
    const html=await res.text()
    const size=offers.size
    for(const row of parseDealerPage(html,key))offers.set(row.url,row)
    if((page>1&&size===offers.size)||!html.includes('page='+(page+1)))break
  }
  return [...offers.values()]
}

export async function updateDealers(old={},limit=6){
  const next=structuredClone(old)
  const keys=searches.slice().sort((a,b)=>(old[a]?.attempt||'').localeCompare(old[b]?.attempt||''))
  for(const key of keys.slice(0,limit)){
    const attempt=new Date().toISOString()
    let stop=false
    try{
      const items=await dealerBatch(key)
      next[key]={attempt,checked:attempt,items}
      console.log(key,items.length,'matching dealer ads')
    }catch(e){
      stop=[403,429].includes(e.status)
      console.warn(key,e.message)
      next[key]={...old[key],attempt,error:e.message}
    }
    if(stop)break
    if(limit>1)await new Promise(r=>setTimeout(r,950))
  }
  return next
}
