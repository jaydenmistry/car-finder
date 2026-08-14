import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { workerEnv } from './worker-env.mjs'
export function launch(){
  const env=workerEnv(process.env)
  const libs=resolve('.cache/libs/usr/lib/x86_64-linux-gnu')
  if(process.platform==='linux' && existsSync(libs))
    env.LD_LIBRARY_PATH=[libs,env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  return chromium.launch({env})
}
