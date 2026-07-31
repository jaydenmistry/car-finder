import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('serve a private dashboard behind HTTPS using only mounted state', {timeout:15000}, async t=>{
  const dir=await mkdtemp(join(tmpdir(),'car-finder-test-'))
  const updated=new Date().toISOString()
  await writeFile(join(dir,'tracking.json'),JSON.stringify({updated,records:{}}))
  const probe=createServer()
  probe.listen(0,'127.0.0.1')
  await once(probe,'listening')
  const port=probe.address().port
  await new Promise(resolve=>probe.close(resolve))
  const host='cars.example.com'
  const origin='https://'+host
  const password='local-test-password'
  const coordinates=['33.9876543','-84.1234567']
  const authorization='Basic '+Buffer.from('carfinder:'+password).toString('base64')
  const app=spawn(process.execPath,['server.mjs'],{
    env:{...process.env,CAR_FINDER_DATA_DIR:dir,CAR_FINDER_HOST:'127.0.0.1',
      CAR_FINDER_PORT:String(port),CAR_FINDER_ORIGIN:origin,CAR_FINDER_PASSWORD:password,
      CAR_FINDER_CENTER:coordinates.join(',')},
    stdio:['ignore','pipe','inherit']
  })
  t.after(async()=>{
    if(app.exitCode===null && !app.signalCode){
      app.kill('SIGTERM')
      await once(app,'exit')
    }
    await rm(dir,{recursive:true,force:true})
  })
  await once(app.stdout,'data')
  function call(path,headers={},method='GET'){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port,path,headers:{host,...headers},method},res=>{
        let body=''
        res.setEncoding('utf8')
        res.on('data',chunk=>body+=chunk)
        res.on('end',()=>resolve({code:res.statusCode,body}))
      })
      req.on('error',reject)
      req.end()
    })
  }
  assert.equal((await call('/healthz')).code,200)
  for(const path of ['/','/data','/status','/index.html']){
    assert.equal((await call(path)).code,401)
  }
  assert.equal((await call('/status',{authorization:'Basic invalid'})).code,401)
  assert.equal((await call('/status',{authorization,host:'other.example.com'})).code,403)
  const status=await call('/status',{authorization})
  assert.equal(JSON.parse(status.body).updated,updated)
  const index=await readFile(join(dir,'index.html'),'utf8')
  assert.ok(index.includes(updated))
  const data=await call('/data',{authorization})
  assert.equal(data.code,200)
  for(const part of coordinates){
    assert.ok(!index.includes(part))
    assert.ok(!data.body.includes(part))
  }
  assert.equal((await call('/',{authorization})).body,index)
  const refresh=headers=>call('/refresh',{authorization,'x-car-finder':'refresh',...headers},'POST')
  assert.equal((await refresh({origin:'http://'+host})).code,403)
  assert.equal((await refresh({origin,'x-car-finder':''})).code,403)
  assert.equal((await refresh({origin:'https://other.example.com'})).code,403)
  assert.equal((await refresh({origin})).body,'{"started":false}')
})
