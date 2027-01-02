import {factoryPower,liters} from './cars.mjs'

// NHTSA decodes VINs for free, 50 at a time. Each VIN is sent once and the answer is kept.
const endpoint='https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVINValuesBatch/'
export const validVin=vin=>/^[A-HJ-NPR-Z0-9]{17}$/.test(vin||'')
const positive=value=>Number(value)>0?Number(value):undefined
export function factorySpecs(v){
  const drive=v.DriveType||'',gear=v.TransmissionStyle||''
  return {
    hp:Math.round(positive(v.EngineHP)||0)||undefined,
    liters:positive(v.DisplacementL)&&Math.round(v.DisplacementL*10)/10,
    cylinders:positive(v.EngineCylinders),turbo:v.Turbo==='Yes'||undefined,
    hybrid:/HEV/.test(v.ElectrificationLevel||'')||undefined,
    body:!v.BodyClass?undefined:/sedan/i.test(v.BodyClass)?'Sedan':'Other',
    drive:/^(?:AWD|4WD)/.test(drive)?'AWD':/^FWD/.test(drive)?'FWD':/^RWD/.test(drive)?'RWD':undefined,
    gearbox:/^Electronic/.test(gear)?'e-CVT':/CVT/.test(gear)?'CVT':/^Manual/.test(gear)?'Manual':/Dual/.test(gear)?'Dual-clutch':/^Automatic/.test(gear)?'Automatic':undefined
  }
}
export async function decodeVins(vins,request=fetch){
  const response=await request(endpoint,{method:'POST',signal:AbortSignal.timeout(30000),
    body:new URLSearchParams({format:'json',data:vins.join(';')})})
  if(!response.ok)throw Error('HTTP '+response.status)
  const {Results}=await response.json()
  if(!Array.isArray(Results))throw Error('Decoder format changed')
  return Object.fromEntries(Results.filter(v=>vins.includes(v.VIN)).map(v=>[v.VIN,factorySpecs(v)]))
}
// "ACURA", "TLX" and "TLX TECH A" become "2021 Acura TLX Technology A-Spec".
const proper=word=>word.length>3?word[0].toUpperCase()+word.slice(1).toLowerCase():word
export function carName({ModelYear='',Make='',Model='',Trim=''}){
  const trim=(Trim.toLowerCase().startsWith(Model.toLowerCase()+' ')?Trim.slice(Model.length+1):Trim).replace(/\bTECH A\b/i,'Technology A-Spec').replace(/\bTECH\b/i,'Technology')
  return [ModelYear,proper(Make),Model===Model.toUpperCase()?proper(Model):Model,trim].filter(Boolean).join(' ')
}
// What VINs say about cars people add by hand, one at a time or from a pasted list.
export async function lookupVins(vins,request=fetch){
  const response=await request(endpoint,{method:'POST',signal:AbortSignal.timeout(15000),body:new URLSearchParams({format:'json',data:vins.join(';')})})
  if(!response.ok)throw Error('HTTP '+response.status)
  const {Results}=await response.json()
  return new Map(vins.map(vin=>{
    const v=Results?.find(v=>v.VIN===vin)
    return [vin,v?.Make&&v.Model&&v.ModelYear?fillSpecs({name:carName(v),vin,body:'Unknown'},factorySpecs(v)):undefined]
  }))
}
export const lookupVin=async(vin,request)=>(await lookupVins([vin],request)).get(vin)
// A failed batch waits for the next check. Specs of cars that left the tracker are dropped.
export async function updateSpecs(old,rows,request=fetch,limit=600){
  const vins=[...new Set(rows.map(r=>r.vin).filter(validVin))]
  const next=Object.fromEntries(vins.filter(vin=>old[vin]).map(vin=>[vin,old[vin]]))
  const missing=vins.filter(vin=>!next[vin]).slice(0,limit)
  for(let i=0;i<missing.length;i+=50){
    try{Object.assign(next,await decodeVins(missing.slice(i,i+50),request))}
    catch(error){console.warn('VIN decoder',error.message);break}
  }
  return next
}

// The ad comes first. Factory data fills the gaps, and horsepower follows the engine actually fitted.
export function fillSpecs(row,spec={}){
  const engine={...row,liters:liters(row)||spec.liters,turbo:spec.turbo,hybrid:spec.hybrid,gearbox:spec.gearbox}
  const factory=row.hp?undefined:factoryPower(engine)
  const filled={liters:engine.liters,turbo:spec.turbo,hybrid:spec.hybrid,gearbox:row.gearbox||spec.gearbox,drive:row.drive||spec.drive,
    body:!row.body||row.body==='Unknown'?spec.body||row.body:row.body,
    engine:row.engine||(!row.modelEngine&&spec.liters?spec.liters.toFixed(1)+'L'+(spec.cylinders?' '+spec.cylinders+'-cylinder':'')+(spec.turbo?' turbo':''):undefined),
    hp:row.hp||factory||spec.hp,hpSource:row.hp?undefined:factory?'model':spec.hp?'vin':undefined}
  return Object.assign(row,Object.fromEntries(Object.entries(filled).filter(([,value])=>value!==undefined)))
}
