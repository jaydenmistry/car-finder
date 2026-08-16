import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, view } from './track.mjs'
import { priority,shortlist } from './rules.mjs'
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
test('mileage can reverse a preference for a newer accord',()=>{
 const accord={...sample,name:'2020 Honda Accord Touring 2.0T',price:18000}
 assert.ok(priority(accord)>priority(sample))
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
 assert.equal(parse({},true,20000).length,0)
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
