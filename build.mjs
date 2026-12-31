import { cityDistance } from './location.mjs'
import { files, prepareData } from './paths.mjs'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { load, readOr, view } from './track.mjs'
const text=name=>readFile(name,'utf8')

// The portable page carries its photos. The hosted one links to them, which keeps it light on a phone.
export async function snapshot({portable=false}={}){
  const reviewed=await load('review.json')
  const feed=await readOr(files.feed,{checked:null,scanned:0,searched:[],missing:[]})
  const dealers=await readOr(files.dealers,{})
  const state=await readOr(files.tracking,{records:{}})
  const specs=await readOr(files.specs,{})
  for(const row of reviewed){
    const distance=cityDistance(row.city)
    if(distance!==null)row.distance=Math.round(distance*10)/10
    if(!row.file)continue
    row.coverURL=row.photo
    row.photo='/'+row.file
    if(!portable)continue
    const data=await readFile(row.file)
    row.photo='data:image/'+(row.file.endsWith('webp')?'webp':'jpeg')+';base64,'+data.toString('base64')
  }
  const pages=Object.entries(dealers).map(([key,p])=>({key,checked:p.checked,error:p.error,count:p.items?.length}))
  return {checked:feed.checked,scanned:feed.scanned,searched:feed.searched,missing:feed.missing,
    pages,updated:state.updated,started:state.started,error:state.error,
    rows:view(state,reviewed,specs)}
}

async function page(data,asset){
  const payload=JSON.stringify(data).replaceAll('<','\\u003c')
  const logic=(await Promise.all(['cars.mjs','ranking.mjs','rules.mjs','reports.mjs'].map(text))).join('\n')
    .replace(/^(?:import|export \{).*$/gm,'').replace(/^export /gm,'')
  const css=(await text('public/dashboard.css'))
    .replace('__NORMAL__',await asset('/regular.woff2','inter-tight-latin-wght-normal.woff2','font/woff2'))
    .replace('__ITALIC__',await asset('/italic.woff2','inter-tight-latin-wght-italic.woff2','font/woff2'))
    .replace('__HERO__',await asset('/lexus.webp','lexus.webp','image/webp'))
  const listingUI=await text('public/listings.js'),details=await text('public/evidence.js')+'\n'+await text('public/details.js')
  return (await text('template.html')).replaceAll('__LOGO__',await asset('/mark.svg','mark.svg','image/svg+xml'))
    .replace('/*DASHBOARD_CSS*/',()=>css).replace('/*RULES*/',()=>logic)
    .replace('/*LISTINGS*/',()=>listingUI).replace('/*DETAILS*/',()=>details)
    .replace('/*DATA*/',()=>payload)
}
export async function build(){
  await prepareData()
  // Keep the local snapshot portable, including its typefaces and artwork.
  const embed=async(url,file,type)=>'data:'+type+';base64,'+(await readFile('public/'+file)).toString('base64')
  for(const [file,html] of [
    [files.index,await page(await snapshot({portable:true}),embed)],
    [files.dashboard,await page(await snapshot(),url=>url)]
  ]){
    const tmp=file+'.'+process.pid+'.tmp'
    await writeFile(tmp,html)
    await rename(tmp,file)
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await build()
