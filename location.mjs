import { readFileSync } from 'node:fs'
import { milesFrom } from './rules.mjs'

// Only server modules import this file. Public builds use a city center.
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'))
let local={}
try { local=read('location.local.json') }
catch(error){ if(error.code!=='ENOENT')throw error }
const cities={...read('cities.json'),...local.cities}
const aliases={gainsville:'gainesville',liburn:'lilburn',lawreneville:'lawrenceville',
  athens:'athens-clarke county unified government (balance)'}
// Dealers in a town missing from the table would otherwise disappear without a trace.
export const unknownTowns=new Set()

export function parseCenter(value){
  const pair=typeof value==='string'?value.split(',').map(x=>x.trim()?Number(x):NaN):value
  if(!Array.isArray(pair) || pair.length!==2 || !pair.every(Number.isFinite) ||
     Math.abs(pair[0])>90 || Math.abs(pair[1])>180)
    throw Error('Search center must contain a valid latitude and longitude')
  return pair
}
export const center=parseCenter(process.env.CAR_FINDER_CENTER || local.center || cities.duluth)

export function cityDistance(name){
  const key=name?.toLowerCase().trim()
  const point=cities[aliases[key]||key]
  if(!Array.isArray(point)){
    if(key)unknownTowns.add(key)
    return null
  }
  return milesFrom(...point,center)
}
