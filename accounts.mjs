import { DatabaseSync } from 'node:sqlite'
import { chmodSync } from 'node:fs'
import { digest, nonce } from './github.mjs'
import { files } from './paths.mjs'

export const sessionSeconds=7*24*60*60
export const setupMinutes=15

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
    CREATE TABLE IF NOT EXISTS setup(
      account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      hash TEXT NOT NULL, expires INTEGER NOT NULL, origin TEXT NOT NULL
    );
  `)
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
  const session=(token,origin)=>token && owner && one(`SELECT a.*,s.created,s.credential FROM sessions s
    JOIN accounts a ON a.id=s.account WHERE hash=? AND expires>? AND origin=?`,digest(token),Date.now(),origin)
  const setupAccount=(hash,origin)=>owner && one(
    'SELECT account FROM setup WHERE hash=? AND expires>? AND origin=?',hash,Date.now(),origin)?.account
  return {
    owner,session,keys,setupAccount,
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
    issue(id,origin,credential=null,previous){
      const token=nonce(), now=Date.now()
      run('DELETE FROM sessions WHERE expires<=? OR hash=?',now,digest(previous||''))
      run('INSERT INTO sessions VALUES(?,?,?,?,?,?)',digest(token),id,now,now+sessionSeconds*1000,origin,credential)
      return token
    },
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
    forget:(id,key)=>run('DELETE FROM credentials WHERE account=? AND id=?',id,key).changes
  }
}
