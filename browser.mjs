import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
export function launch(){
  const env={...process.env}
  delete env.MARKETCHECK_API_KEY
  delete env.GITHUB_CLIENT_SECRET
  delete env.GITHUB_CLIENT_ID
  delete env.CAR_FINDER_PASSWORD
  delete env.CAR_FINDER_CENTER
  const libs=resolve('.cache/libs/usr/lib/x86_64-linux-gnu')
  if(process.platform==='linux' && existsSync(libs))
    env.LD_LIBRARY_PATH=[libs,env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  return chromium.launch({env})
}
