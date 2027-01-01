import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, view } from './track.mjs'
import { dealerDetails,indexDetails } from './listing.mjs'
import { priority,shortlist,listingSpecs } from './rules.mjs'
import { parseDealerPage } from './dealers.mjs'

const sample={url:'https://www.facebook.com/marketplace/item/123',source:'Facebook', name:'2016 Lexus IS 350 F Sport', miles:110000,price:14000,body:'Sedan',clean:true,group:'picks'}
const day=n=>new Date(Date.UTC(2026,11,n)).toISOString()
const step=(state,n,items)=>advance(state,{checked:day(n),items},{},day(n))
test('baseline, repeated asks, drops, expiration and relisting',()=>{
 let state=step(null,1,[sample])
 assert.equal(view(state,[])[0].fresh,false)
 state=step(state,2,[sample])
 assert.equal(view(state,[])[0].track.prices.length,1)
 const cut={...sample,price:12499}
 state=step(state,3,[cut,{...sample,url:'other'}])
 const [seen,added]=view(state,[sample])
 assert.equal(seen.price,12499)
 assert.equal(seen.reviewPrice,14000)
 assert.equal(seen.drop,1501)
 assert.equal(added.fresh,true)
 state=step(state,4,[])
 assert.equal(view(state,[])[0].inactive,true)
 state=step(state,5,[cut])
 assert.equal(view(state,[])[0].fresh,false)
 assert.equal(view(state,[])[0].track.prices.length,2)
 state=step(state,11,[cut])
 assert.equal(view(state,[])[0].drop,undefined)
 state=step(state,12,[sample])
 assert.equal(view(state,[])[0].drop,undefined)
 assert.equal(view(state,[])[0].track.prices.length,3)
})
test('price references never mix sources or duplicate aliases',()=>{
 const linked={...sample,links:{'Other FB link':'alias'}}
 const state=step(null,1,[sample,{...sample,url:'alias',price:11250}])
 assert.equal(view(state,[linked]).length,1)
 assert.equal(view(state,[linked])[0].price,14000)
})
test('a pricier accord must offer enough mileage savings to beat a lexus',()=>{
 const accord={...sample,name:'2020 Honda Accord Touring 2.0T',price:18000}
 assert.ok(priority(sample)>priority(accord))
 assert.ok(priority({...accord,miles:60000})>priority({...sample,miles:140000}))
 assert.ok(priority({...sample,miles:60000})>priority({...accord,miles:140000}))
 assert.ok(priority(sample)>priority({...sample,name:'2016 Sedan 350 F Sport'}))
 assert.ok(shortlist({...sample,track:{}}))
 for(const fields of [{inactive:true},{accidents:1},{damage:true},{clean:false},{rating:'HIGH'},{modified:true},{mpg:15},{track:null}])
   assert.equal(shortlist({...sample,track:{},...fields}),false)
})
test('dealer filter checks reported title, price, distance, mileage and mpg',()=>{
 const vehicle={make:{slug:'lexus',name:'Lexus'},model:{slug:'is',name:'IS'},style:{name:'IS 350 RWD'},condition:'USED',year:2016,vin:'JTHBE1BL0D5027701',mileage:95000,mpg:{combined:23},details:{dealerCity:'Duluth',dealerState:'GA',listedAt:day(2)}}
 function parse(v={},clean=true,price=13999){
   const c={__typename:'ConsumerSummaryListing',vehicle:{...vehicle,...v},conditionHistory:{isCleanTitle:clean},pricing:{listPrice:price}}
   const data={props:{pageProps:{__APOLLO_STATE__:{test:c}}}}
   return parseDealerPage('<script id="__NEXT_DATA__">'+JSON.stringify(data)+'</script>','lexus/is')
 }
 assert.equal(parse().length,1)
 const [detailed]=parse({transmission:'Automatic',exteriorColor:'Silver',interiorColor:'Black',
   keyFeatures:['Moonroof','Bluetooth','Unknown'],mpg:{city:19,highway:28,combined:22},
   details:{...vehicle.details,driveTypeAcronym:'RWD',exteriorColorName:'Liquid Platinum'}})
 assert.equal(detailed.drive,'RWD')
 assert.equal(detailed.transmission,'Automatic')
 assert.equal(detailed.exterior,'Liquid Platinum')
 assert.equal(detailed.interior,'Black')
 assert.deepEqual(detailed.features,['Moonroof','Bluetooth'])
 assert.equal(detailed.cityMpg,19)
 assert.equal(detailed.highwayMpg,28)
 assert.equal(parse({},false).length,0)
 assert.equal(parse({mileage:151000}).length,0)
 assert.equal(parse({mpg:{combined:14}}).length,0)
 assert.equal(parse({details:{dealerCity:'Augusta',dealerState:'GA'}}).length,0)
 assert.equal(parse({},true,23999).length,1)
 assert.equal(parse({},true,24000).length,0)
 assert.throws(()=>parseDealerPage('no data','lexus/is'))
})
test('seller damage disclosures override a zero accident count',()=>{
  const es={...sample,source:'TrueCar',name:'2015 Lexus ES 350',vin:'JTHBK1GG5F2209998',note:'No accidents reported here',accidents:0,group:'dealer'}
  const [row]=view(step(null,1,[es]),[])
  assert.equal(row.damage,true)
  assert.equal(row.clean,true)
  assert.match(row.links['Dealer disclosure'],/carmaautogroup/)
  assert.match(row.ask,/invoices for the reported damage/)
  assert.equal(shortlist(row),false)
})

test('a dollar off one ad counts while a larger cross-site gap does not',()=>{
  const vin='00000000000000001'
  const one={...sample,vin,price:9000}
  const two={...sample,vin,url:'other-site',price:8000}
  const lexus={...sample,url:'same-ad',price:5834}
  const first=step(null,1,[one,lexus])
  const next=step(first,2,[one,two,{...lexus,price:5833}])
  assert.deepEqual(view(next,[]).filter(r=>r.drop).map(r=>[r.url,r.drop]),[['same-ad',1]])
})

test('a confirmed sale stays archived even when the mirror resurfaces',()=>{
  const review={...sample,group:'sold',sold:true,inactive:true,links:{'Other FB link':'mirror'}}
  const first=step(null,1,[])
  const seen=step(first,2,[{...sample,url:'mirror'}])
  const [row]=view(step(seen,3,[{...sample,url:'mirror',price:10000}]),[review])
  assert.equal(row.inactive,true)
  assert.equal(row.fresh,false)
  assert.equal(row.drop,undefined)
  assert.equal(shortlist(row),false)
})

test('matching VINs share warnings but keep separate amounts',()=>{
 const vin='JM1GJ1W52G1443712'
 const flagged={...sample,source:'TrueCar',note:'Known accidents',vin,accidents:2}
 const second={...sample,source:'Cars.com',note:'Another site',url:'second',vin,price:12000}
 const [a,b]=view(step(null,1,[flagged,second]),[])
 assert.equal(a.price,14000)
 assert.equal(b.price,12000)
 assert.equal(b.drop,undefined)
 assert.equal(b.group,'avoid')
 assert.equal(shortlist(b),false)
 assert.match(b.note,/2 reported/)
 const [,original]=view(step(null,1,[second,flagged]),[])
 assert.equal(original.note,'Known accidents')
})

test('best matches can use reviewed examples only before the first scan',()=>{
 const row={...sample,snapshot:true}
 const initial={beforeFirstScan:true}
 assert.equal(shortlist(row),false)
 assert.equal(shortlist(row,initial),true)
 for(const fields of [{snapshot:false},{group:'owners'},{sold:true},{damage:true},{clean:false},{modified:true}]){
   assert.equal(shortlist({...row,...fields},initial),false)
 }
})

test('specs prefer structured fields and distinguish trim and displacement from model numbers',()=>{
 const name='2017 Lexus IS 200t F Sport'
 assert.deepEqual(listingSpecs({name}),{trim:'F Sport',engine:undefined})
 assert.deepEqual(listingSpecs({name,trim:'F Sport package',engine:'2L turbo'}),{trim:'F Sport package',engine:'2L turbo'})
 assert.deepEqual(listingSpecs({name:'Infiniti Q50 3.0t LUXE',engine:'Unknown'}),{trim:'LUXE',engine:'3.0t'})
 assert.deepEqual(listingSpecs({name:'2017 Lexus GS 350',modelEngine:'3.5L V6'}),{trim:undefined,engine:'3.5L V6'})
})

test('vehicle detail pages must match the requested VIN and keep title warnings',()=>{
 const vin='00000000000000001'
 const photo='https://listings-prod.tcimg.net/example.jpg'
 const listing={__typename:'Listing',vehicle:{vin,style:{__ref:'style'},engine:'V6',sellerNotes:'<b>Dealer</b><br>example@example.org'},
   vehicleDetails:{specGroups:[{facets:[{name:'Horsepower',units:'hp',value:'300'}]}],
     highlightsComfort:['Moonroof'],vehicleHistory:{accidentCount:0,isFleetCar:true,titleInfo:{isSalvage:true}}},
   gallery:{__typename:'ImageConnection',totalCount:5,edges:[photo,photo,'https://example.org/other'].map(url=>({node:{url}}))}}
 const data={props:{pageProps:{__APOLLO_STATE__:{listing,style:{trimLevel:'Luxe'}}}}}
 const html='<script id="__NEXT_DATA__">'+JSON.stringify(data)+'</script>'
 assert.equal(dealerDetails(html,'other'),undefined)
 assert.equal(dealerDetails('unavailable',vin),undefined)
 const details=dealerDetails(html,vin)
 assert.equal(details.hp,300)
 assert.equal(details.trim,'Luxe')
 assert.equal(details.accidents,0)
 assert.deepEqual(details.titleWarnings,['Salvage history'])
 assert.deepEqual(details.warnings,['Fleet use reported'])
 assert.deepEqual(details.photos,[photo])
 assert.equal(details.photoCount,5)
 assert.deepEqual(details.features,['Moonroof'])
 assert.equal(details.description,'Dealer\n[email removed]')
})

test('index details match both offer identifiers and exclude unrelated fields',()=>{
 const photo='https://example.org/front.jpg'
 const ad={id:'abc',listing_url:sample.url+'?ref=abc',listing_status:'sold',primary_image_url:photo,
   image_urls:[photo,'http://example.org/back.jpg','javascript:alert(1)'],factory_engine:'V6',
   description:'Ask 555-123-4567',price:100,title_status:'branded'}
 assert.equal(indexDetails([ad],'wrong',sample.url),undefined)
 assert.equal(indexDetails(ad,'abc',sample.url+'4'),undefined)
 const details=indexDetails([{id:'abc'},ad],'abc',sample.url)
 assert.deepEqual(details.photos,[photo])
 assert.equal(details.engine,'V6')
 assert.equal(details.description,'Ask [phone removed]')
 assert.equal(details.titleStatus,'branded')
 assert.equal(details.sold,true)
 assert.equal(details.price,undefined)
})

test('a clean title follows the VIN to cheaper offers unless another source disagrees',()=>{
 const vin='JM1GJ1W52G1443712'
 const report={...sample,vin,source:'TrueCar',group:'dealer',accidents:0,ownerCount:1,dealer:'Example Motors',trim:'F Sport',rating:'GREAT',note:''}
 const direct={...sample,vin,url:'direct',source:'Example Motors',group:'pending',clean:false,direct:true,price:13500,note:''}
 const owner={...sample,vin,url:'owner',source:'Craigslist',owner:true,group:'owners',clean:false,note:''}
 const [,offer,seller]=view(step(null,1,[report,direct,owner]),[])
 assert.deepEqual([offer.clean,offer.titleSource,offer.group,offer.accidents,offer.price],[true,'TrueCar','dealer',0,13500])
 assert.equal(shortlist(offer),true)
 // The cheaper of two offers for one car comes first.
 assert.equal(offer.rating,'GREAT')
 assert.ok(priority(offer)>priority({...offer,price:report.price}))
 assert.equal(seller.clean,false)
 const [,disputed]=view(step(null,1,[report,{...direct,titleStatus:'rebuilt'}]),[])
 assert.equal(disputed.clean,false)
 const [,single]=view(step(null,1,[{...report,accidents:1},direct]),[])
 assert.deepEqual([single.accidents,single.group,single.damage],[1,'dealer',undefined])
 assert.equal(shortlist(single),false)
})

test('new arrivals use the listing date and never count a wider search as news',()=>{
 const check=(state,n,dealers)=>advance(state,{checked:day(n),items:[]},dealers,day(n))
 const at=(n,urls,extra={})=>({checked:day(n),items:urls.map(url=>({...sample,url})),...extra})
 const fresh=state=>view(state,[]).filter(r=>r.fresh).map(r=>r.url)
 let state=check(null,1,{One:at(1,['a'])})
 state=check(state,2,{One:at(2,['a','b']),Two:at(2,['c'])})
 assert.deepEqual(fresh(state),['b'])
 state=check(state,3,{One:at(3,['a','b','old stock'],{scope:'all pages'}),Two:at(3,['c','d'])})
 assert.deepEqual(fresh(state),['b','d'])
 // Raising the price limit widens the Facebook search the same way.
 const wide=(state,n,urls,scope)=>advance(state,{checked:day(n),items:at(n,urls).items,scope},{},day(n))
 const raised=wide(wide(null,1,['cheap']),2,['cheap','already for sale'],'to $22000')
 assert.deepEqual(fresh(raised),[])
 assert.deepEqual(fresh(wide(raised,3,['cheap','already for sale','arrived'],'to $22000')),['arrived'])
 const listed=(url,seen,vin)=>({...sample,url,seen,vin})
 const dated=check(null,20,{One:{checked:day(20),items:[listed('recent','2026-12-18'),listed('stale','2026-11-30')]}})
 assert.deepEqual(fresh(dated),['recent'])
 const vin='00000000000000001'
 const moved=check(dated,21,{One:{checked:day(21),items:[listed('long listed','2026-11-20',vin)]},Two:{checked:day(21),items:[listed('second site','2026-12-20',vin)]}})
 assert.deepEqual(fresh(moved).filter(url=>url==='second site'),[])
})

test('a reviewed ad that no scan ever found is archived after a month',()=>{
 const review=seen=>({...sample,url:seen,seen})
 const rows=view({records:{},updated:day(31)},[review('2026-11-20'),review('2026-12-20')])
 assert.deepEqual(rows.map(r=>!!r.inactive),[true,false])
 assert.equal(view({records:{}},[review('2026-01-01')])[0].inactive,undefined)
})
