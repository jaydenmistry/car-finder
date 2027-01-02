import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rank,priority,compareAsks,shortlist,openCheck,applyChecks,needsReview,sameCar,withVins} from './ranking.mjs'

const now=Date.UTC(2026,11,30)
const offer={name:'2019 Infiniti Q50 3.0t Luxe',source:'TrueCar',price:15997,miles:83760,
  body:'Sedan',clean:true,hp:300,accidents:0,track:{last:new Date(now).toISOString()}}
const points=(row,label)=>rank(row).parts.find(([key])=>key===label)[1]
test('the nine weights and choices match the buyer comparisons',()=>{
  const weights=rank(offer).parts.map(p=>p[2])
  assert.deepEqual(weights,[25,20,13,12,10,8,5,4,3])
  assert.equal(weights.reduce((a,b)=>a+b),100)
  const newer={...offer,name:offer.name.replace('2019','2021'),price:19275,miles:72502}
  assert.ok(priority(newer)>priority(offer))
  const local=(car,median,count)=>({...car,rating:'EXCELLENT',market:{median,count}})
  assert.ok(priority(local(newer,18360,5))>priority(local(offer,16794,7)))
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
  assert.equal(points(car,'Affordability'),points({...offer,price:15000},'Affordability'))
  assert.equal(shortlist({...car,price:22000}),false)
})
test('the limit is before dealer fees, and a car at $20,000 or more has to score higher',()=>{
  const tlx={...offer,name:'2021 Acura TLX A-Spec',hp:272,miles:125653,rating:'FAIR'}
  assert.ok(priority(tlx)>=60&&priority({...tlx,price:21500})<68)
  assert.equal(shortlist({...tlx,price:19900}),true)
  assert.equal(shortlist({...tlx,price:21500}),false)
  const fresher={...tlx,miles:60000}
  assert.equal(shortlist({...fresher,price:21500}),true)
  // A site that puts the fees in its price can show the same car a little higher.
  assert.equal(shortlist({...fresher,price:22988}),false)
  assert.equal(shortlist({...fresher,price:22988,allIn:true}),true)
  assert.equal(shortlist({...fresher,price:24000,allIn:true}),false)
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
  // A gap inside the usual error of the estimate earns nothing. A site rating tempers a thin comparison.
  const at=(price,patch={})=>rank({...target,price,market:{median:15000,count:3},...patch}).value
  assert.equal(at(14100),12.5)
  assert.ok(at(12500)>12.5&&at(17500)<12.5)
  assert.ok(at(12500,{rating:'HIGH'})<at(12500)&&at(17500,{rating:'EXCELLENT'})>at(17500))
  const [thin]=compareAsks([target,...peers.slice(0,2)],now)
  assert.equal(rank(thin).benchmark,null)
  assert.equal(rank(thin).confidence,'Low')
  assert.notEqual(rank(thin).verdict,'Exceptional deal')
})
test('comparisons include dealer cars awaiting a title check and separate engines, bodies and power',()=>{
  const last=new Date(now).toISOString()
  const car=(i,name,price,patch={})=>({name,price,miles:80000,source:'Example Motors',dealer:'Example Motors',group:'pending',clean:false,
    vin:String(i).padStart(17,'0'),url:'car'+i,body:'Sedan',track:{last},...patch})
  const target=car(1,'2016 Mazda Mazda6 Touring',12000,{engine:'2.5L I4',clean:true,source:'TrueCar'})
  const rows=[target,car(2,'2016 MAZDA6 Touring',13000),car(3,'2017 Mazda6 i Touring',14000,{body:'Unknown'}),car(4,'2015 Mazda Mazda6 Sport',11000),
    car(5,'2018 Mazda Mazda6 Signature',9000),car(6,'2016 Mazda Mazda3 Touring',8000),car(7,'2016 Mazda6 Touring',7000,{body:'Other'}),
    car(8,'2016 Mazda6 Touring',6500,{damage:true}),car(9,'2016 Mazda6 Touring',6400,{group:'avoid'})]
  const [priced]=compareAsks(rows,now)
  assert.deepEqual(priced.comparables.map(r=>[r.url,r.clean]),[['car4',false],['car2',false],['car3',false]])
  // Newer and older cars are restated at the target's year before taking the median.
  assert.deepEqual(priced.comparables.map(r=>[r.price,r.adjusted]),[[11000,11506],[13000,13000],[14000,13384]])
  assert.equal(priced.market.median,13000)
  const [worn]=compareAsks([{...target,miles:120000},...rows.slice(1)],now)
  assert.ok(worn.market.median<11500)
  const [owner]=compareAsks([{...target,vin:undefined,url:'owner',owner:true,source:'Facebook',dealer:undefined,group:'inbox'},...rows],now)
  assert.deepEqual([owner.market.dealers,owner.market.count,rank(owner).source],[true,4,'Dealer median'])
  assert.equal(rank({...target,price:9000,market:{median:13000,count:3}}).cheap,true)
  assert.equal(rank(priced).cheap,false)
})
test('a car one confirmation away waits in its own list until someone checks it',()=>{
  const pending={...offer,vin:'JTH12345678900001',clean:false,group:'pending'}
  assert.equal(shortlist(pending),false)
  assert.equal(openCheck(pending),'title')
  assert.equal(shortlist(applyChecks(pending,{clean:true})),true)
  assert.equal(openCheck(applyChecks(pending,{clean:true})),null)
  for(const change of [{titleStatus:'salvage'},{accidents:2},{accidents:1},{group:'avoid'},{price:20000},{sold:true},{damage:true},{checks:{flagged:true}}])
    assert.equal(openCheck({...pending,...change}),null,JSON.stringify(change))
  assert.equal(openCheck({...offer,accidents:1}),'repair')
  assert.equal(openCheck({...offer,accidents:1,serious:true}),null)
  assert.equal(openCheck(applyChecks({...offer,accidents:1},{minor:true})),null)
  // Too slow, or a model with a serious defect and no records.
  assert.equal(openCheck({...pending,name:'2021 Nissan Sentra SR',hp:149}),null)
  assert.equal(shortlist({...offer,name:'2016 Nissan Maxima Platinum'}),false)
  assert.equal(shortlist({...offer,name:'2016 Nissan Maxima Platinum',checks:{service:true}}),true)
})
test('an added VIN fills in the car and shares what other sites know about it',()=>{
  const vin='1N4AA6AP4HC400000',seen=new Date().toISOString(),track={first:seen,last:seen,prices:[]}
  const ad={url:'ad',name:'2017 Nissan Maxima SL',source:'Facebook',price:11900,miles:88000,body:'Unknown',group:'inbox',clean:false,note:'Ask.',hp:300,hpSource:'model',track}
  const dealer={...ad,url:'dealer',source:'TrueCar',vin,price:12400,group:'dealer',clean:true,accidents:0,note:'',dealer:'Example Motors'}
  const facts={vin,car:'2017 Nissan Maxima SL',engine:'3.5L 6-cylinder',liters:3.5,gearbox:'CVT',body:'Sedan',hp:305,hpSource:'vin'}
  const [alone,untouched]=withVins([ad,{...ad,url:'other'}],{ad:facts})
  assert.deepEqual([alone.vin,alone.vinAdded,alone.engine,alone.gearbox,alone.body,alone.hp,alone.hpSource,alone.vinCar],[vin,true,'3.5L 6-cylinder','CVT','Sedan',305,'vin',undefined])
  assert.deepEqual(untouched,{...ad,url:'other'})
  // What the ad says itself comes first, and so does a VIN from the site.
  const [stated]=withVins([{...ad,engine:'V6',hp:290,hpSource:undefined}],{ad:facts})
  assert.deepEqual([stated.engine,stated.hp,stated.hpSource],['V6',290,undefined])
  assert.deepEqual(withVins([dealer],{dealer:{...facts,vin:'other'}}),[dealer])
  // The same car at a dealer confirms the title, and each offer links to the other.
  const [found,twin]=withVins([ad,dealer],{ad:facts})
  assert.deepEqual([found.clean,found.titleSource,found.accidents,found.group,found.links['Same VIN · TrueCar $12,400']],[true,'TrueCar',0,'dealer','dealer'])
  assert.deepEqual([twin.links['Same VIN · Facebook $11,900'],twin.note,twin.price],['ad','',12400])
  assert.equal(ad.links,undefined)
  // A warning on one site counts here too, without repeating it on the site that gave it.
  const [warned,source]=withVins([ad,{...dealer,accidents:2}],{ad:facts})
  assert.deepEqual([warned.group,warned.damage,source.group,source.note],['avoid',true,'dealer',''])
  assert.match(warned.note,/^Same VIN on TrueCar: 2 reported accident/)
  // Pasted and hand-added cars that came with a VIN are treated the same way.
  for(const own of [{fromAlert:true},{manual:true}])assert.equal(withVins([{...ad,...own,vin},dealer])[0].titleSource,'TrueCar')
  // A VIN that belongs to another model brings nothing but a warning.
  const [lie]=withVins([ad,{...dealer,name:'2016 Nissan Altima S'}],{ad:{...facts,car:'2016 Nissan Altima S'}})
  assert.deepEqual([lie.vin,lie.vinCar,lie.clean,lie.engine,lie.links],[vin,'2016 Nissan Altima S',false,undefined,undefined])
  // Ads often get the year wrong by one. That is worth a note, and the rest still counts.
  const [year]=withVins([{...ad,name:'2016 Nissan Maxima SL'},dealer],{ad:facts})
  assert.deepEqual([year.vinCar,year.clean,year.engine],['2017 Nissan Maxima SL',true,'3.5L 6-cylinder'])
  for(const [a,b] of [['2013 Subaru WRX Limited','2013 Subaru Impreza WRX'],['2016 Mazda 6 Grand Touring','2016 Mazda Mazda6 Grand Touring'],['2012 Mazda MAZDASPEED3 Touring','2012 Mazda Mazda3 Touring'],['2016 Lexus IS 200t F Sport','2016 Lexus IS 200t']])assert.ok(sameCar(a,b),a)
  assert.ok(sameCar('Nissan Maxima SL','2017 Nissan Maxima SL'),'An ad without a year')
  for(const b of ['2016 Nissan Maxima SL','2017 Nissan Altima SL','2017 Toyota Avalon'])assert.ok(!sameCar('2017 Nissan Maxima SL',b),b)
})
test('trims and turbo engines are judged by what each maker means',()=>{
  const trim=name=>points({...offer,name},'Trim & equipment')
  assert.ok(trim('2017 Honda Accord Touring')>trim('2017 Mazda6 Touring'))
  assert.ok(trim('2017 Mazda6 Grand Touring')>trim('2017 Mazda6 Touring'))
  assert.ok(trim('2017 Nissan Maxima SL')>trim('2017 Nissan Maxima SV'))
  assert.equal(trim('2017 Infiniti Q50 3.0t LUXE'),trim('2017 Infiniti Q50 3.0t Luxe'))
  const quick=(name,engine)=>points({...offer,name,engine,hp:undefined},'Performance')
  assert.ok(quick('2019 Mazda Mazda6 Signature','2.5L Inline-4 Gas Turbocharged')>quick('2019 Mazda Mazda6 Sport','2.5L Inline-4 Gas'))
  assert.equal(quick('2012 Infiniti G G37x Sedan AWD'),13)
  assert.ok(quick('2016 Unlisted Example','2.0L Turbocharged')>quick('2016 Unlisted Example','2.0L'))
})
