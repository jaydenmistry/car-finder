import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export async function site(options={}){
  const dir=await mkdtemp(join(tmpdir(),'car-finder-test-'))
  const updated=new Date().toISOString()
  // The reviewed examples appear as if the latest scan had just seen them.
  const reviewed=JSON.parse(await readFile('review.json','utf8'))
  const records=Object.fromEntries(reviewed.map(row=>[row.url,{first:updated,last:updated,baseline:true,prices:[{at:updated,price:row.price}],row}]))
  await writeFile(join(dir,'tracking.json'),JSON.stringify({updated,records}))
  const probe=createServer()
  probe.listen(0,'127.0.0.1')
  await once(probe,'listening')
  const port=probe.address().port
  await new Promise(resolve=>probe.close(resolve))
  const env={...process.env,CAR_FINDER_DATA_DIR:dir,CAR_FINDER_HOST:'127.0.0.1',
    CAR_FINDER_PORT:String(port),CAR_FINDER_ORIGIN:'http://localhost:'+port,
    CAR_FINDER_OWNER_ID:'101',CAR_FINDER_OWNER_NAME:'',GITHUB_CLIENT_ID:'fixture-id',GITHUB_CLIENT_SECRET:'fixture-secret',
    MARKETCHECK_API_KEY:'',MARKETCHECK_MONTHLY_LIMIT:'500',CAR_FINDER_ALERT_TOKEN:'',CAR_FINDER_CENTER:'',DISCORD_WEBHOOK_URL:'',...options}
  let app
  async function start(){
    app=spawn(process.execPath,['--import','./tests/github-fixture.mjs','server.mjs'],{env,stdio:['ignore','pipe','inherit']})
    await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Server exited')})])
  }
  async function stop(){
    if(app.exitCode===null&&!app.signalCode){
      app.kill('SIGTERM')
      await once(app,'exit')
    }
  }
  await start()
  return {
    dir,updated,port,origin:env.CAR_FINDER_ORIGIN,
    setup:(...args)=>execFileSync(process.execPath,['setup.mjs',...args],{env,encoding:'utf8'}).trim().split('\n').at(-1),
    restart:async()=>{await stop();await start()},
    close:async()=>{await stop();await rm(dir,{recursive:true,force:true})}
  }
}
