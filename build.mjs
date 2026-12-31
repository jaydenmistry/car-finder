import { cityDistance } from './location.mjs'
import { files, prepareData } from './paths.mjs'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { load, readOr, view } from './track.mjs'
const text=name=>readFile(name,'utf8')

export async function snapshot(){
  const reviewed=await load('review.json')
  const feed=await readOr(files.feed,{checked:null,scanned:0,searched:[],missing:[]})
  const dealers=await readOr(files.dealers,{})
  const state=await readOr(files.tracking,{records:{}})
  const specs=await readOr(files.specs,{})
  for(const row of reviewed){
    const distance=cityDistance(row.city)
    if(distance!==null)row.distance=Math.round(distance*10)/10
    if(!row.file)continue
    const data=await readFile(row.file)
    row.coverURL=row.photo
    row.photo='data:image/'+(row.file.endsWith('webp')?'webp':'jpeg')+';base64,'+data.toString('base64')
  }
  const pages=Object.entries(dealers).map(([key,p])=>({key,checked:p.checked,error:p.error,count:p.items?.length}))
  return {checked:feed.checked,scanned:feed.scanned,searched:feed.searched,missing:feed.missing,
    pages,updated:state.updated,started:state.started,error:state.error,
    rows:view(state,reviewed,specs)}
}

export async function build(){
  await prepareData()
  const payload=JSON.stringify(await snapshot()).replaceAll('<','\\u003c')
  const logic=(await Promise.all(['cars.mjs','ranking.mjs','rules.mjs','reports.mjs'].map(text))).join('\n')
    .replace(/^(?:import|export \{).*$/gm,'').replace(/^export /gm,'')
  // Keep the local snapshot portable, including its typefaces and artwork.
  const asset=async(file,type)=>'data:'+type+';base64,'+(await readFile('public/'+file)).toString('base64')
  const css=(await text('public/dashboard.css'))
    .replace('__NORMAL__',await asset('inter-tight-latin-wght-normal.woff2','font/woff2'))
    .replace('__ITALIC__',await asset('inter-tight-latin-wght-italic.woff2','font/woff2'))
    .replace('__HERO__',await asset('lexus.webp','image/webp'))
  const listingUI=await text('public/listings.js'),details=await text('public/evidence.js')+'\n'+await text('public/details.js')
  const html=(await text('template.html')).replaceAll('__LOGO__',await asset('mark.svg','image/svg+xml'))
    .replace('/*DASHBOARD_CSS*/',()=>css).replace('/*RULES*/',()=>logic)
    .replace('/*LISTINGS*/',()=>listingUI).replace('/*DETAILS*/',()=>details)
    .replace('/*DATA*/',()=>payload)
  const tmp=files.index+'.'+process.pid+'.tmp'
  await writeFile(tmp,html)
  await rename(tmp,files.index)
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await build()
