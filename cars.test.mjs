import {test} from 'node:test'
import assert from 'node:assert/strict'
import {factoryPower,liters,reliability} from './cars.mjs'
import {factorySpecs,fillSpecs,updateSpecs} from './specs.mjs'

test('horsepower follows the engine in the car instead of a decoder mix-up',()=>{
  assert.equal(liters({name:'2017 Lexus IS 350'}),0)
  assert.equal(liters({name:'2019 Lexus IS 300 RWD',engine:'2L Inline-4 Gas Turbocharged'}),2)
  assert.equal(factoryPower({name:'2019 Lexus IS 300 AWD',engine:'3.5L V-6 Gas'}),260)
  assert.equal(factoryPower({name:'2020 Honda Accord Sport 2.0T'}),252)
  assert.equal(factoryPower({name:'2020 Honda Accord Hybrid EX',engine:'2.0L'}),212)
  // NHTSA lists the V6 output for this four-cylinder Camry.
  const spec=factorySpecs({EngineHP:'268',DisplacementL:'2.5',EngineCylinders:'4',BodyClass:'Sedan/Saloon',DriveType:'4x2',TransmissionStyle:'Automatic'})
  const camry=fillSpecs({name:'2014 Toyota Camry XLE',body:'Unknown'},spec)
  assert.deepEqual([camry.hp,camry.hpSource,camry.engine,camry.body,camry.gearbox,camry.drive],[178,'model','2.5L 4-cylinder','Sedan','Automatic',undefined])
  assert.equal(fillSpecs({name:'2014 Toyota Camry XLE',hp:181},spec).hp,181)
  assert.equal(fillSpecs({name:'2018 Toyota Corolla'},{hp:132}).hpSource,'vin')
})
test('each VIN is decoded once and a failed batch keeps earlier answers',async()=>{
  const vins=['JTH12345678900001','JTH12345678900002']
  let calls=0
  const request=async(url,{body})=>{
    calls++
    const asked=body.get('data').split(';')
    return Response.json({Results:[...asked,'JTH12345678900009'].map(VIN=>({VIN,EngineHP:'300'}))})
  }
  const first=await updateSpecs({},[{vin:vins[0]},{vin:vins[0]},{vin:'short'},{}],request)
  assert.deepEqual(Object.keys(first),[vins[0]])
  const second=await updateSpecs(first,vins.map(vin=>({vin})),request)
  assert.deepEqual([calls,Object.keys(second)],[2,vins])
  assert.deepEqual(await updateSpecs(second,[{vin:vins[1]},{vin:'JTH12345678900003'}],async()=>new Response('',{status:500})),{[vins[1]]:second[vins[1]]})
})
test('reliability separates known defects by year and engine and rewards complete records',()=>{
  const at=(name,patch={})=>reliability({name,...patch})
  assert.ok(at('2016 Lexus ES 350').points>at('2016 Honda Accord EX-L').points)
  assert.ok(at('2016 Honda Accord EX-L').points>at('2019 Honda Accord Sport 1.5T').points)
  assert.match(at('2019 Honda Accord Sport 1.5T').known[0].text,/Head gaskets/)
  assert.equal(at('2019 Honda Accord Sport 2.0T').known.length,0)
  assert.match(at('2017 Infiniti Q50 3.0t Luxe').known[0].source,/MC-11014069/)
  for(const name of ['2020 Infiniti Q50 3.0t Luxe','2015 Infiniti Q50 3.7 Premium','2017 Lexus IS 350','2017 Mazda6 Touring'])
    assert.equal(at(name).known.length,0,name)
  assert.equal(at('2016 Nissan Altima 2.5 SV').label,'Known weak points')
  assert.equal(at('2016 Nissan Sentra S',{gearbox:'Manual'}).known.length,0)
  assert.equal(at('2016 Subaru WRX Limited').known.length,0)
  assert.equal(at('2016 Subaru WRX Limited',{gearbox:'CVT'}).known.length,1)
  assert.equal(at('2018 Mazda Mazda6 Signature').known.length,1)
  assert.equal(at('2018 Mazda Mazda6 Sport').known.length,0)
  const documented=at('2017 Infiniti Q50 3.0t Luxe',{checks:{service:true}})
  assert.equal(documented.points,at('2017 Infiniti Q50 3.0t Luxe').points+3)
  for(const name of ['2016 Nissan Altima 2.5 SV','2016 Lexus ES 300h Hybrid','2012 Toyota Camry Hybrid LE','2019 Subaru Legacy 2.5i'])
    for(const {text,ask,source} of at(name).known)assert.ok(text&&ask&&source.startsWith('https://'),name)
})
