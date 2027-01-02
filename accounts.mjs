import { DatabaseSync } from 'node:sqlite'
import { chmodSync } from 'node:fs'
import { digest, nonce } from './github.mjs'
import { files } from './paths.mjs'
import { dated, postedAs, reread, sameCarAgain } from './alerts.mjs'
import { matchStep } from './codes.mjs'

export const sessionSeconds=7*24*60*60
// The installed app stays signed in for 30 days after it was last opened.
export const appSeconds=30*24*60*60
export const setupMinutes=15
// Every fifth wrong code in a row pauses code login. The pause doubles each time, up to a day.
const pause=misses=>misses%5?0:Math.min(15*2**(misses/5-1),1440)*60000

export function appOrigin(input,port){
  const url=new URL(input||'http://localhost:'+port)
  if((url.protocol!=='https:'&&!(url.protocol==='http:'&&url.hostname==='localhost'))||
      url.username||url.password||url.pathname!=='/'||url.search||url.hash)
    throw Error('CAR_FINDER_ORIGIN must be an HTTPS origin or http://localhost with an optional port')
  return url.origin
}

export function openAccounts(ownerID){
  const db=new DatabaseSync(files.auth)
  chmodSync(files.auth,0o600)
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS accounts(
      id TEXT PRIMARY KEY, github INTEGER UNIQUE NOT NULL, login TEXT, owner INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON accounts(owner) WHERE owner=1;
    CREATE TABLE IF NOT EXISTS credentials(
      id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      publicKey BLOB NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL,
      lastUsed INTEGER, name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions(
      hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, expires INTEGER NOT NULL, origin TEXT NOT NULL,
      credential TEXT REFERENCES credentials(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS codes(
      account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      secret TEXT NOT NULL, created INTEGER NOT NULL, lastUsed INTEGER, step INTEGER NOT NULL,
      misses INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS code_sessions(
      hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS app_sessions(
      hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS push_key(
      id INTEGER PRIMARY KEY CHECK(id=1), jwk TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS devices(
      endpoint TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL, unseen INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS heard(
      account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, key TEXT NOT NULL,
      kind TEXT NOT NULL, price INTEGER NOT NULL, PRIMARY KEY(account,key)
    );
    CREATE TABLE IF NOT EXISTS reviews(
      vehicle TEXT PRIMARY KEY, facts TEXT NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS alerts(
      url TEXT PRIMARY KEY, listing TEXT NOT NULL, received INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vins(
      url TEXT PRIMARY KEY, vin TEXT NOT NULL, facts TEXT, added INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS removed(
      url TEXT PRIMARY KEY, at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notices(
      key TEXT PRIMARY KEY, kind TEXT NOT NULL, price INTEGER NOT NULL, sent INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saves(
      account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, lists TEXT NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS api_usage(
      month TEXT PRIMARY KEY, calls INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS setup(
      account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      hash TEXT NOT NULL, expires INTEGER NOT NULL, origin TEXT NOT NULL
    );
  `)
  let version=nonce()
  const run=(sql,...args)=>db.prepare(sql).run(...args)
  const one=(sql,...args)=>db.prepare(sql).get(...args)
  const all=(sql,...args)=>db.prepare(sql).all(...args)
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE')
    try{
      const value=fn()
      db.exec('COMMIT')
      return value
    }catch(error){db.exec('ROLLBACK');throw error}
  }

  if(ownerID){
    if(!Number.isSafeInteger(Number(ownerID))||!/^[1-9]\d*$/.test(ownerID))
      throw Error('Set CAR_FINDER_OWNER_ID to a numeric GitHub user ID')
    run('INSERT OR IGNORE INTO accounts(id,github,owner) VALUES(?,?,1)',nonce(),Number(ownerID))
    if(one('SELECT github FROM accounts WHERE owner=1')?.github!==Number(ownerID))
      throw Error('Owner ID differs from the existing volume. Restore CAR_FINDER_OWNER_ID.')
  }
  const owner=ownerID && one('SELECT * FROM accounts WHERE owner=1')
  const account=id=>one('SELECT * FROM accounts WHERE id=?',id)
  const keys=id=>all('SELECT id,name,created,lastUsed FROM credentials WHERE account=? ORDER BY created',id)
  const session=(token,origin)=>token && owner && one(`SELECT a.*,s.created,s.credential,s.expires,
    EXISTS(SELECT 1 FROM app_sessions WHERE hash=s.hash) AS app FROM sessions s
    JOIN accounts a ON a.id=s.account WHERE s.hash=? AND expires>? AND origin=?`,digest(token),Date.now(),origin)
  const setupAccount=(hash,origin)=>owner && one(
    'SELECT account FROM setup WHERE hash=? AND expires>? AND origin=?',hash,Date.now(),origin)?.account
  const alert=url=>{const row=one('SELECT listing FROM alerts WHERE url=?',url);return row&&JSON.parse(row.listing)}
  // VINs from people are kept apart from the ads, so the next list or scan without one cannot lose them.
  // What someone checked on the ad moves to its VIN. A hold on either one stays.
  function keepVin(url,vin,facts=null){
    run('INSERT OR REPLACE INTO vins VALUES(?,?,?,?)',url,vin,facts&&JSON.stringify(facts),Date.now())
    const [ad,car]=['ad:'+url,'vin:'+vin].map(key=>one('SELECT * FROM reviews WHERE vehicle=?',key))
    if(!ad)return
    let kept=ad.facts
    if(car){
      const a=JSON.parse(ad.facts),b=JSON.parse(car.facts),either=key=>!!(a[key]||b[key])
      const flagged=either('flagged'),clean=!flagged&&either('clean')
      kept=JSON.stringify({service:either('service'),minor:either('minor'),clean,flagged,proof:clean?(b.clean?b:a).proof:undefined})
    }
    run('INSERT OR REPLACE INTO reviews VALUES(?,?,?)','vin:'+vin,kept,Math.max(Date.now(),(car?.updated||0)+1))
    run('DELETE FROM reviews WHERE vehicle=?','ad:'+url)
  }
  transaction(()=>{
    for(const r of all("SELECT url,json_extract(listing,'$.vin') AS vin FROM alerts"))
      if(r.vin&&!one('SELECT 1 FROM vins WHERE url=?',r.url))keepVin(r.url,r.vin)
  })
  return {
    owner,session,keys,setupAccount,
    // Updates from the single server are visible to all active sessions on their next poll.
    sharedVersion:()=>version+Math.floor(Date.now()/3600000),
    shared(){
      if(run('DELETE FROM alerts WHERE received<?',Date.now()-30*86400000).changes)version=nonce()
      return {
        checks:Object.fromEntries(all('SELECT * FROM reviews').map(r=>[r.vehicle,{...JSON.parse(r.facts),updated:r.updated}])),
        alerts:all('SELECT listing FROM alerts ORDER BY received DESC').map(r=>JSON.parse(r.listing)).filter(r=>!r.skipped).map(r=>dated(r)),
        vins:Object.fromEntries(all('SELECT * FROM vins').map(r=>[r.url,{...JSON.parse(r.facts||'{}'),vin:r.vin}])),
        removed:Object.fromEntries(all('SELECT * FROM removed').map(r=>[r.url,r.at]))
      }
    },
    // A car comes off everyone's lists when its ad is gone, and can come back.
    setRemoved(url,removed){
      version=nonce()
      if(removed)run('INSERT OR REPLACE INTO removed VALUES(?,?)',url,Date.now())
      else run('DELETE FROM removed WHERE url=?',url)
    },
    // Replacing or removing a VIN also drops what was checked with it, unless another ad carries the same one.
    setVin(url,vin,facts,elsewhere){
      version=nonce()
      transaction(()=>{
        const old=one('SELECT vin FROM vins WHERE url=?',url)?.vin
        if(old&&old!==vin){
          if(!elsewhere)run('DELETE FROM reviews WHERE vehicle=?','vin:'+old)
          run('DELETE FROM vins WHERE url=?',url)
          run("UPDATE alerts SET listing=json_remove(listing,'$.vin') WHERE url=?",url)
        }
        if(vin)keepVin(url,vin,facts)
      })
    },
    // New VINs nobody has looked up yet. One the decoder does not know is left alone after that.
    undecoded:()=>all('SELECT DISTINCT vin FROM vins WHERE facts IS NULL AND added>?',Date.now()-2*86400000).map(r=>r.vin),
    describeVin(vin,facts){
      version=nonce()
      run('UPDATE vins SET facts=? WHERE vin=? AND facts IS NULL',JSON.stringify(facts),vin)
    },
    review(key,facts,expected){
      return transaction(()=>{
        const prior=one('SELECT updated FROM reviews WHERE vehicle=?',key)
        if((prior?.updated||0)!==expected)return false
        run('INSERT OR REPLACE INTO reviews VALUES (?,?,?)',key,JSON.stringify(facts),Math.max(Date.now(),expected+1))
        version=nonce()
        return true
      })
    },
    alert,
    setMiles(url,miles){
      version=nonce()
      run('UPDATE alerts SET listing=? WHERE url=?',JSON.stringify({...alert(url),miles}),url)
    },
    skipAlert(url){
      version=nonce()
      run("UPDATE alerts SET listing=json_set(listing,'$.skipped',json('true')) WHERE url=?",url)
    },
    rereadAlerts(){
      transaction(()=>{
        run('DELETE FROM removed WHERE at<?',Date.now()-400*86400000)
        // A removed ad says nothing about a newer post of the same car.
        const stored=all('SELECT listing FROM alerts WHERE url NOT IN (SELECT url FROM removed) ORDER BY received').map(r=>JSON.parse(r.listing)),waiting=r=>!r.complete&&!r.skipped
        const again=reread(stored.filter(waiting)),posted=new Map()
        // Of a car posted twice, keep the one someone skipped or finished, then the one that came first.
        const order=r=>r.skipped?0:r.complete?1:2
        for(const old of stored.sort((a,b)=>order(a)-order(b))){
          const row=waiting(old)?again.get(old.url):old,car=row&&postedAs(row)
          if(!row||car&&!(old.complete&&posted.get(car)?.skipped)&&sameCarAgain(row,posted.get(car)))run('DELETE FROM alerts WHERE url=?',old.url)
          else if(row!==old)run('UPDATE alerts SET listing=? WHERE url=?',JSON.stringify(row),old.url)
          if(car&&!posted.has(car))posted.set(car,row)
        }
      })
    },
    importAlerts(rows){
      version=nonce()
      transaction(()=>{
        const at=new Date().toISOString(),posted=new Map(all('SELECT listing FROM alerts WHERE url NOT IN (SELECT url FROM removed)').map(r=>JSON.parse(r.listing)).map(r=>[postedAs(r),r]))
        for(let r of rows){
          const old=alert(r.url),twin=!old&&postedAs(r)&&posted.get(postedAs(r))
          // The same car under a new link adds nothing, unless it finally names the mileage.
          if(twin&&sameCarAgain(r,twin)){
            if(twin.complete||twin.skipped||!r.complete)continue
            run('DELETE FROM alerts WHERE url=?',twin.url)
          }
          if(!r.complete&&old?.skipped)continue
          // A later alert that leaves out the mileage can still bring a new price.
          if(!r.complete&&old?.complete){
            if(!r.price)continue
            r={...old,price:r.price}
          }
          // A saved search repeats its ads, so later emails extend the price history.
          const prices=old?.track?.prices||(old?.price?[{at,price:old.price}]:[])
          if(r.price&&prices.at(-1)?.price!==r.price)prices.push({at,price:r.price})
          const track={first:old?.track?.first||at,last:at,prices}
          run('INSERT OR REPLACE INTO alerts VALUES (?,?,?)',r.url,JSON.stringify({...r,track}),Date.now())
          if(r.vin&&!one('SELECT 1 FROM vins WHERE url=?',r.url))keepVin(r.url,r.vin)
        }
        run('DELETE FROM alerts WHERE url IN (SELECT url FROM alerts ORDER BY received DESC LIMIT -1 OFFSET 500)')
      })
    },
    notices:()=>new Map(all('SELECT * FROM notices').map(r=>[r.key,r])),
    remember(list){
      transaction(()=>{for(const {key,kind,price} of list)run('INSERT OR REPLACE INTO notices VALUES (?,?,?,?)',key,kind,price,Date.now())})
    },
    // Saved cars, private marks and manual ads follow the account to every device.
    saves(id){
      const row=one('SELECT lists,updated FROM saves WHERE account=?',id)
      return {...(row?JSON.parse(row.lists):{}),updated:row?.updated||0}
    },
    storeSaves(id,lists,expected){
      return transaction(()=>{
        const updated=one('SELECT updated FROM saves WHERE account=?',id)?.updated||0
        if(updated!==expected)return 0
        const next=Math.max(Date.now(),expected+1)
        run('INSERT OR REPLACE INTO saves VALUES (?,?,?)',id,JSON.stringify(lists),next)
        return next
      })
    },
    usage(month){return one('SELECT calls FROM api_usage WHERE month=?',month)?.calls||0},
    reserve(month,limit){
      if(limit<1)return false
      return !!run('INSERT INTO api_usage VALUES (?,1) ON CONFLICT(month) DO UPDATE SET calls=calls+1 WHERE calls<?',month,limit).changes
    },
    close:()=>db.close(),
    invite(github,login){
      return run('INSERT OR IGNORE INTO accounts(id,github,login) VALUES(?,?,?)',nonce(),github,login).changes
    },
    remove:id=>run('DELETE FROM accounts WHERE id=? AND owner=0',id).changes,
    members:()=>all('SELECT id,login,github FROM accounts WHERE owner=0 ORDER BY login COLLATE NOCASE'),
    githubAccount(github,login){
      if(!owner)return
      return one('UPDATE accounts SET login=? WHERE github=? RETURNING *',login,github)
    },
    issue(id,origin,{credential=null,previous,byCode,app}={}){
      const token=nonce(), now=Date.now()
      run('DELETE FROM sessions WHERE expires<=? OR hash=?',now,digest(previous||''))
      run('INSERT INTO sessions VALUES(?,?,?,?,?,?)',digest(token),id,now,now+(app?appSeconds:sessionSeconds)*1000,origin,credential)
      if(byCode)run('INSERT INTO code_sessions VALUES(?)',digest(token))
      if(app)run('INSERT INTO app_sessions VALUES(?)',digest(token))
      return token
    },
    renew:token=>run('UPDATE sessions SET expires=? WHERE hash=?',Date.now()+appSeconds*1000,digest(token)),
    logout:token=>run('DELETE FROM sessions WHERE hash=?',digest(token)),
    makeLink(origin,recover=false){
      if(!owner)throw Error('Set CAR_FINDER_OWNER_ID first')
      if(keys(owner.id).length&&!recover)throw Error('An owner passkey exists. Add another from Account, or use --recover to replace lost keys.')
      const token=nonce()
      run('INSERT OR REPLACE INTO setup VALUES(?,?,?,?)',owner.id,digest(token),Date.now()+setupMinutes*60000,origin)
      return origin+'/setup#'+token
    },
    register(id,key,name,token,origin,setupHash){
      return transaction(()=>{
        if(setupHash){
          if(setupAccount(setupHash,origin)!==id)return false
          run('DELETE FROM sessions WHERE account=?',id)
          run('DELETE FROM credentials WHERE account=?',id)
          run('DELETE FROM codes WHERE account=?',id)
        }else if(session(token,origin)?.id!==id)return false
        run('DELETE FROM setup WHERE account=?',id)
        run('INSERT INTO credentials(id,account,publicKey,counter,created,name) VALUES(?,?,?,?,?,?)',
          key.id,id,key.publicKey,key.counter,Date.now(),name)
        return true
      })
    },
    credential:id=>one('SELECT * FROM credentials WHERE id=?',id),
    useKey(key,counter){
      const updated=run('UPDATE credentials SET counter=?,lastUsed=? WHERE id=? AND account=? AND counter=?',
        counter,Date.now(),key.id,key.account,key.counter)
      return updated.changes && account(key.account)
    },
    forget:(id,key)=>run('DELETE FROM credentials WHERE account=? AND id=?',id,key).changes,
    withCodes:()=>all('SELECT a.* FROM accounts a JOIN codes c ON c.account=a.id ORDER BY a.owner DESC'),
    code:id=>one('SELECT created,lastUsed,paused FROM codes WHERE account=?',id),
    addCode:(id,secret,step)=>run('INSERT OR IGNORE INTO codes(account,secret,created,step) VALUES(?,?,?,?)',id,secret,Date.now(),step).changes,
    useCode(id,code){
      const now=Date.now(),{secret,step,misses,paused}=one('SELECT * FROM codes WHERE account=?',id)
      if(paused>now)return {wait:paused-now}
      const used=matchStep(secret,code,step,now)
      if(used){
        run('UPDATE codes SET step=?,lastUsed=?,misses=0,paused=0 WHERE account=?',used,now,id)
        return {ok:true}
      }
      const wait=pause(misses+1)
      run('UPDATE codes SET misses=?,paused=? WHERE account=?',misses+1,wait&&now+wait,id)
      return {wait}
    },
    // Turning codes off ends the sessions they opened, apart from the one making the change.
    dropCode(id,token){
      return transaction(()=>{
        run('DELETE FROM sessions WHERE account=? AND hash<>? AND hash IN (SELECT hash FROM code_sessions)',id,digest(token))
        return run('DELETE FROM codes WHERE account=?',id).changes
      })
    },
    pushKey(create){
      const stored=one('SELECT jwk FROM push_key')
      if(stored)return JSON.parse(stored.jwk)
      const key=create()
      run('INSERT INTO push_key VALUES(1,?)',JSON.stringify(key))
      return key
    },
    listeners:()=>all('SELECT DISTINCT account AS id FROM devices'),
    devices:id=>all('SELECT * FROM devices WHERE account=? ORDER BY created',id),
    addDevice(id,{endpoint,p256dh,auth}){
      run('INSERT OR REPLACE INTO devices(endpoint,account,p256dh,auth,created) VALUES(?,?,?,?,?)',endpoint,id,p256dh,auth,Date.now())
      run('DELETE FROM devices WHERE account=? AND endpoint NOT IN (SELECT endpoint FROM devices WHERE account=? ORDER BY created DESC LIMIT 10)',id,id)
    },
    dropDevice:(endpoint,id)=>run('DELETE FROM devices WHERE endpoint=? AND account=coalesce(?,account)',endpoint,id??null).changes,
    unseen:(endpoint,count,id)=>run('UPDATE devices SET unseen=? WHERE endpoint=? AND account=coalesce(?,account)',count,endpoint,id??null).changes,
    // What each person's phones have already been told.
    heard:id=>({
      notices:()=>new Map(all('SELECT key,kind,price FROM heard WHERE account=?',id).map(r=>[r.key,r])),
      remember:list=>transaction(()=>{for(const {key,kind,price} of list)run('INSERT OR REPLACE INTO heard VALUES(?,?,?,?)',id,key,kind,price)})
    })
  }
}
