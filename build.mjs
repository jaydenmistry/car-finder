import { readFile, writeFile, rename } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const load=name=>readFile(name,'utf8')

export async function build(){
  const reviewed=JSON.parse(await load('review.json'))
  const feed=JSON.parse(await load('feed.json'))
  const indexed=new Map(feed.items.map(r=>[r.url,r]))
  const covered=new Set()
  for(const row of reviewed){
    if(row.file){
      const data=await readFile(row.file)
      row.photo='data:image/'+(row.file.endsWith('webp')?'webp':'jpeg')+';base64,'+data.toString('base64')
    }
    if(indexed.has(row.url)) row.lastAsk=indexed.get(row.url).price
    covered.add(row.url)
    if(row.links['Other FB link']) covered.add(row.links['Other FB link'])
  }
  const payload=JSON.stringify({...feed,items:feed.items.filter(x=>!covered.has(x.url)),reviewed}).replaceAll('<','\\u003c')
  const logic=(await load('rules.mjs')).replace(/^export /gm,'')
  const html=(await load('template.html')).replace('/*RULES*/',()=>logic).replace('/*DATA*/',()=>payload)
  await writeFile('index.html.tmp',html)
  await rename('index.html.tmp','index.html')
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) await build()
