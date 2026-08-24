import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rank,priority,compareAsks,shortlist,applyChecks,needsReview} from './ranking.mjs'

const now=Date.UTC(2026,11,30)
const offer={name:'2019 Infiniti Q50 3.0t Luxe',source:'TrueCar',price:15997,miles:83760,
  body:'Sedan',clean:true,hp:300,accidents:0,track:{last:new Date(now).toISOString()}}
test('the eight weights and choices match the buyer comparisons',()=>{
  assert.deepEqual(rank(offer).parts.map(p=>p[2]),[32,15,14,12,10,8,6,3])
  const newer={...offer,name:offer.name.replace('2019','2021'),price:19275,miles:72502}
  assert.ok(priority(newer)>priority(offer))
  const tlx={...offer,name:'2018 Acura TLX',checks:{service:true}}
  const top={...tlx,name:tlx.name+' Advance',miles:115000,hp:310}
  assert.ok(priority(top)>priority({...tlx,name:tlx.name+' Technology',miles:85000,hp:250}))
  assert.ok(priority(top)>priority({...tlx,miles:55000,hp:200}))
  assert.ok(priority(top)>priority({...top,checks:{}})+4)
  assert.ok(rank({...offer,price:4000}).score<=100)
})

test('lexus premium affects affordability only, never eligibility or dollar savings',()=>{
  const car={...offer,market:{median:18000,count:4},name:'2019 Lexus GS 350',price:17000}
  const result=rank(car)
  assert.equal(result.adjustment,2000)
  assert.equal(result.savings,1000)
  assert.equal(result.value,rank({...car,name:'Acura TLX'}).value)
  assert.equal(result.parts[5][1],rank({...offer,price:15000}).parts[5][1])
  assert.equal(shortlist({...car,price:20000}),false)
})
test('one documented minor repair costs exactly four points and keeps the car eligible',()=>{
  const accident={...offer,accidents:1}
  assert.ok(needsReview(accident))
  assert.equal(shortlist(accident),false)
  const minor=applyChecks(accident,{minor:true})
  assert.ok(shortlist(minor))
  assert.equal(priority(minor)*10,priority(offer)*10-40)
  for(const changed of [{accidents:2},{serious:true},{clean:false},{titleStatus:'rebuilt'},{titleWarnings:['Flood']},{group:'avoid'}])
    assert.equal(shortlist({...minor,...changed}),false)
  assert.equal(shortlist({...offer,owner:true}),false)
})
test('use a median of distinct comparable VINs, excluding stale, mismatched and duplicate offers',()=>{
  const car=(i,price,patch={})=>({...offer,vin:String(i).padStart(17,'0'),url:'offer'+i,price,...patch})
  const target=car(1,12500)
  const peers=[car(2,14500),car(3,15000),car(4,15500)]
  const others=[car(1,3500),car(2,18900),car(5,6000,{owner:true}),car(6,9999,{miles:149000}),
    car(7,8500,{accidents:1}),car(8,9999,{name:'2019 Infiniti Q50 2.0t Luxe'}),
    car(9,8000,{track:{last:new Date(now-91*86400000).toISOString()}})]
  const [priced]=compareAsks([target,...peers,...others],now)
  assert.deepEqual(priced.market,{median:15000,count:3})
  assert.deepEqual(priced.comparables.map(r=>r.url),peers.map(r=>r.url))
  assert.equal(rank(priced).savings,2500)
  const [thin]=compareAsks([target,...peers.slice(0,2)],now)
  assert.equal(rank(thin).benchmark,null)
  assert.equal(rank(thin).confidence,'Low')
  assert.notEqual(rank(thin).verdict,'Exceptional deal')
})
