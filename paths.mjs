import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('.',import.meta.url))
const dir=resolve(root,process.env.CAR_FINDER_DATA_DIR || '.')
export const prepareData=()=>mkdir(dir,{recursive:true})
export const files={
  auth:resolve(dir,'auth.sqlite'),
  feed:resolve(dir,'feed.json'),
  dealers:resolve(dir,'dealers.json'),
  tracking:resolve(dir,'tracking.json'),
  specs:resolve(dir,'specs.json'),
  index:resolve(dir,'index.html'),
  dashboard:resolve(dir,'dashboard.html'),
  lock:resolve(dir,'.refresh.lock')
}
