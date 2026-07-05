import { readFileSync } from 'node:fs'
import { milesFrom } from './rules.mjs'

const cities=JSON.parse(readFileSync(new URL('cities.json',import.meta.url)))
const aliases={gainsville:'gainesville',liburn:'lilburn',lawreneville:'lawrenceville'}
export const searches=['honda/accord:touring','lexus/is','lexus/gs','lexus/es','toyota/avalon','acura/tlx','toyota/camry:xse','mazda/mazda6','honda/accord:sport']
export function searchURL(key){
  const [model,trim]=key.split(':')
  return 'https://www.truecar.com/used-cars-for-sale/listings/'+model+'/price-below-20000/location-alpharetta-ga/?searchRadius=30'+(trim?'&trim='+trim:'')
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
    const city=d.dealerCity?.toLowerCase().trim(), loc=cities[aliases[city]||city]
    if(!loc || !/^[A-HJ-NPR-Z0-9]{17}$/.test(v.vin||''))continue
    const miles=v.mileage,price=Math.round(r.pricing?.listPrice),distance=milesFrom(...loc),mpg=v.mpg?.combined
    if(!(price>=3000 && price<20000 && miles>=1000 && miles<=150000 && distance<=30) || (mpg && mpg<=15))continue
    const date=d.listedAt?.slice(0,10)
    if(!date || !Number.isFinite(Date.parse(date)))continue
    const photo=Object.values(r).find(x=>x?.__typename==='ListingImageConnection')?.edges?.[0]?.node?.url
    const dealer=cards[r.dealership?.__ref]?.name||d.dealerCity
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
      photo:photo?.startsWith('https://listings-prod.tcimg.net/')?photo:null,
      rating,headline:ratingText?'TrueCar · '+ratingText+' price':'Dealer listing',
      note,links:{'Search page':searchURL(key)},ask:'Could you share the full history report, maintenance records and an itemized price including all dealer fees?'})
  }
  return items
}

export async function updateDealers(old={},limit=2){
  const next=structuredClone(old)
  const keys=searches.slice().sort((a,b)=>(old[a]?.attempt||'').localeCompare(old[b]?.attempt||''))
  for(const key of keys.slice(0,limit)){
    const attempt=new Date().toISOString()
    let stop=false
    try{
      const res=await fetch(searchURL(key),{signal:AbortSignal.timeout(20000)})
      stop=[403,429].includes(res.status)
      if(!res.ok)throw Error('HTTP '+res.status)
      const items=parseDealerPage(await res.text(),key)
      next[key]={attempt,checked:attempt,items}
      console.log(key,items.length,'matching dealer ads')
    }catch(e){
      console.warn(key,e.message)
      next[key]={...old[key],attempt,error:e.message}
    }
    if(stop)break
    if(limit>1)await new Promise(r=>setTimeout(r,1500))
  }
  return next
}
