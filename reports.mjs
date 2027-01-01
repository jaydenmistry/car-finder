// Report links are taken only from dealer cards carrying the same VIN. CARFAX also has a page for
// every car it lists, at an address made of the VIN. Anything else is a labeled search.
const dealerSites={
  'olympic auto sales':'olympicautoga.com','cobb luxury cars':'cobbluxurycars.com',
  'atlanta best used cars':'atlantabestusedcars.com','autonation usa kennesaw':'autonationusa.com',
  'gwinnett luxury motors':'gwinnettluxurymotors.com','vc cars gwinnett':'vccarsg.com',
  'cherokee auto sales':'cherokeeauto.com','georgia car company':'georgiacarcompany.com',
  'nesh auto sales':'neshautosales.com','exotic motors atlanta':'exoticmotorsatlanta.com',
  'multi autos':'multiautosga.com','georgia import auto':'georgiaimportauto.com',
  'atlanta car cruiser':'atlantacarcruiser.com','carma automotive group (ga)':'carmaautogroup.com',
  '1st choice autos':'1stchoiceautosga.com','nissan of marietta':'mynissanmarietta.com'
}
export const carfaxPage=vin=>'https://www.carfax.com/vehicle/'+vin
export const hasReport=r=>/^[A-HJ-NPR-Z0-9]{17}$/.test(r.vin||'')&&/^https:\/\/www\.carfax\.com\/vehiclehistory\/[\w/-]+/.test(r.carfax||'')
export function reportLinks(r){
  const links=[]
  const vin=/^[A-HJ-NPR-Z0-9]{17}$/.test(r.vin||'')?r.vin:''
  const search=terms=>'https://www.google.com/search?q='+encodeURIComponent(terms)
  if(hasReport(r))
    links.push(['Open CARFAX report',r.carfax])
  else if(vin&&r.source!=='CARFAX')links.push(['See it on CARFAX',carfaxPage(vin)])
  if(r.direct||r.dealerUrl)links.push(['Dealer listing',r.direct?r.url:r.dealerUrl])
  else if(r.dealer?.startsWith('CarMax ')&&r.links?.CarMax)links.push(['Dealer listing',r.links.CarMax])
  else if(r.dealer||vin&&!r.owner){
    const site=dealerSites[r.dealer?.toLowerCase()]
    const subject=vin?'"'+vin+'"':r.name+' '+(r.stock||'')
    const where=site?'site:'+site:(r.dealer||'dealer inventory')+' '+(r.city||'')
    links.push([site?'Search dealer website':'Search for dealer listing',search(where+' '+subject)])
  }
  return links
}

// Browser only. Return a small set of labels and counts, never raw text or contact details.
export function summarizeReport(input,vin){
  const text=input.slice(0,150000).replace(/\s+/g,' ')
  const ids=new Set(text.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g)||[])
  if(vin&&ids.size&&(!ids.has(vin)||ids.size>1))return ['VIN mismatch. Check that this report is for the same vehicle.']
  const result=[vin&&ids.has(vin)?'VIN matches the listing':'VIN could not be matched. Verify it manually.']
  const services=text.match(/\b(\d{1,3}) service (?:history )?records?\b/i)?.[1]
  const owners=text.match(/\b(\d{1,2}) (?:previous )?owners?\b/i)?.[1]||
    (/\b(?:CARFAX )?(?:one|1)[- ]owner\b/i.test(text)?'1':null)
  const miles=text.match(/([0-9,]{2,7}) (?:mi(?:les)? )?last reported odometer reading|last reported odometer reading[: ]+([0-9,]{2,7})/i)
  if(services)result.push('Service records listed · '+services)
  if(owners)result.push('Reported owners · '+owners)
  if(miles)result.push('Last reported odometer · '+(miles[1]||miles[2])+' mi')
  const mentions=text.replace(/\bno accidents?(?: or damage)? reported(?: to carfax)?|no damage reported/ig,'')
  if(/\b(?:accident reported|damage reported|minor damage|moderate damage|severe damage|airbag deployed|structural damage reported)\b/i.test(mentions))
    result.push('Possible accident or damage. Read the incident entries and request receipts.')
  if(/\b(?:rental vehicle|rental use|fleet vehicle|fleet use|commercial vehicle)\b/i.test(text))result.push('Check the rental, fleet or commercial use entries.')
  if(/\b(?:salvage title issued|rebuilt title issued|flood damage reported|odometer rollback reported|total loss reported)\b/i.test(text))result.push('Potential title or mileage issue. Check the original report.')
  if(result.length===1)result.push('No supported history fields found. Read the original report.')
  return result
}
