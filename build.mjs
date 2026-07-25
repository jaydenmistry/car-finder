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
  for(const row of reviewed){
    if(!row.file)continue
    const data=await readFile(row.file)
    row.photo='data:image/'+(row.file.endsWith('webp')?'webp':'jpeg')+';base64,'+data.toString('base64')
  }
  const pages=Object.entries(dealers).map(([key,p])=>({key,checked:p.checked,error:p.error}))
  return {checked:feed.checked,scanned:feed.scanned,searched:feed.searched,missing:feed.missing,
    pages,updated:state.updated,started:state.started,error:state.error,
    rows:view(state,reviewed)}
}

export async function build(){
  await prepareData()
  const payload=JSON.stringify(await snapshot()).replaceAll('<','\\u003c')
  const logic=(await text('rules.mjs')).replace(/^export /gm,'')
  const html=(await text('template.html')).replace('/*RULES*/',()=>logic).replace('/*DATA*/',()=>payload)
  const tmp=files.index+'.'+process.pid+'.tmp'
  await writeFile(tmp,html)
  await rename(tmp,files.index)
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await build()
