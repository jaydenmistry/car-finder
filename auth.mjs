import { generateRegistrationOptions, generateAuthenticationOptions,
  verifyRegistrationResponse, verifyAuthenticationResponse } from '@simplewebauthn/server'
import { digest, nonce, findGithubUser } from './github.mjs'
import { appSeconds, sessionSeconds } from './accounts.mjs'
import { digits, matchStep, newSecret, qr, setupLink } from './codes.mjs'

export async function readBody(req,limit=65536){
  const chunks=[]
  let size=0
  for await(const chunk of req){
    size+=chunk.length
    if(size>limit)throw Error('Too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
export async function readJSON(req){
  const body=JSON.parse((await readBody(req)).toString())
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Invalid body')
  return body
}

export function createAuth(origin,accounts,github){
  const rpID=new URL(origin).hostname
  // Display names never grant access or identify saved passkeys.
  const ownerName=process.env.CAR_FINDER_OWNER_NAME?.trim()||'jay_'
  const profile=user=>({id:user.id,owner:!!user.owner,username:user.owner?ownerName:'@'+user.login})
  // Code login starts with a name, which only picks the account. The code proves who is asking.
  const same=(a,b)=>!!a&&a.toLowerCase()===b.toLowerCase()
  function named(name){
    const people=accounts.withCodes()
    return people.find(user=>same(profile(user).username,name))||people.find(user=>same(user.login,name.replace(/^@/,'')))
  }
  const secure=origin.startsWith('https:')
  const prefix=secure?'__Host-cf-':'cf-'
  const flows=new Map()
  const githubEnabled=!!(accounts.owner&&github.enabled)
  function get(req,name){
    const start=prefix+name+'='
    const token=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(start))?.slice(start.length)
    return /^[a-zA-Z0-9_-]{43}$/.test(token||'')?token:undefined
  }
  function cookie(res,name,value,seconds){
    res.appendHeader('Set-Cookie',prefix+name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(secure?'; Secure':''))
  }
  function begin(res,kind,details){
    const token=nonce()
    const ttl=['github','code'].includes(kind)?600:180
    for(const [id,flow] of flows)if(flow.until<=Date.now())flows.delete(id)
    if(flows.size>=1024)flows.delete(flows.keys().next().value)
    flows.set(token,{...details,kind,until:Date.now()+ttl*1000})
    cookie(res,kind,token,ttl)
  }
  function pending(req,kind){
    const flow=flows.get(get(req,kind))
    if(flow?.kind===kind&&flow.until>Date.now())return flow
  }
  function finish(req,res,kind){
    const flow=pending(req,kind)
    flows.delete(get(req,kind))
    cookie(res,kind,'',0)
    return flow
  }
  const current=req=>accounts.session(get(req,'session'),origin)
  const recent=user=>user && Date.now()-user.created<15*60000
  // Opening the installed app starts its 30 days over, at most once a day.
  function renew(req,res,user){
    if(!user.app||user.expires-Date.now()>(appSeconds-86400)*1000)return
    const token=get(req,'session')
    accounts.renew(token)
    cookie(res,'session',token,appSeconds)
  }
  async function handle(req,res,send){
    const url=new URL(req.url,origin)
    const path=url.pathname
    const token=get(req,'session')
    const user=current(req)
    const fail=(code,error)=>send(code,{error})
    const redirect=to=>{res.setHeader('Location',to);send(303,{})}
    const signIn=(id,how)=>cookie(res,'session',accounts.issue(id,origin,{...how,previous:token}),how.app?appSeconds:sessionSeconds)
    if(req.method==='GET'&&path==='/auth/github/callback'){
      const flow=finish(req,res,'github')
      const code=url.searchParams.get('code')
      if(!githubEnabled||!flow||flow.state!==url.searchParams.get('state')||!code)
        return redirect('/?login=cancelled')
      try{
        const {id,login}=await github.identify(code,flow.verifier)
        const member=accounts.githubAccount(id,login)
        if(!member)return redirect('/?login=denied')
        signIn(member.id,{app:flow.app})
        return redirect('/dashboard')
      }catch{return redirect('/?login=failed')}
    }
    if(req.method!=='POST')return fail(405,'Use POST')
    if(req.headers.origin!==origin||req.headers['x-car-finder']!=='auth')return fail(403,'Untrusted request')
    let body
    try{body=await readJSON(req)}catch{return fail(400,'Invalid request')}
    const app=body.app===true
    if(path==='/auth/github'){
      if(!githubEnabled)return fail(503,'GitHub login is not configured yet.')
      const {url,state,verifier}=github.start()
      begin(res,'github',{state,verifier,app})
      return send(200,{url})
    }
    if(path==='/auth/logout'){
      if(token)accounts.logout(token)
      cookie(res,'session','',0)
      return send(200,{ok:true})
    }
    if(!accounts.owner)return fail(503,'The owner needs to finish setting up Car Finder.')
    const verify=flow=>({expectedChallenge:flow.challenge,expectedOrigin:origin,expectedRPID:rpID,
      requireUserVerification:true,response:body.response})
    const invalid=()=>fail(403,'Could not verify this passkey. Try again or use GitHub.')
    if(path==='/auth/login/options'){
      const options=await generateAuthenticationOptions({rpID,userVerification:'required',timeout:120000})
      begin(res,'login',{challenge:options.challenge})
      return send(200,options)
    }
    if(path==='/auth/login/verify'){
      const flow=finish(req,res,'login')
      if(!flow||typeof body.response?.id!=='string')return invalid()
      const key=accounts.credential(body.response.id)
      if(!key||body.response.response?.userHandle!==key.account)return invalid()
      let result
      try{result=await verifyAuthenticationResponse({...verify(flow),credential:key})}catch{return invalid()}
      if(!result.verified||!accounts.useKey(key,result.authenticationInfo.newCounter))return invalid()
      signIn(key.account,{credential:key.id,app})
      return send(200,{ok:true})
    }
    if(path==='/auth/code'){
      const name=typeof body.name==='string'?body.name.trim():'',code=digits(body.code)
      if(!name||!code)return fail(400,'Enter your account name and the 6-digit code.')
      const member=named(name)
      const {ok,wait}=member?accounts.useCode(member.id,code):{}
      if(wait){
        const minutes=Math.ceil(wait/60000)
        return fail(429,'Too many wrong codes. Try again in '+(minutes>90?Math.ceil(minutes/60)+' hours':minutes+(minutes===1?' minute':' minutes'))+' or log in another way.')
      }
      if(!ok)return fail(403,'That name and code didn’t match. Each code works once, so wait for a new one and try again.')
      signIn(member.id,{byCode:true,app})
      return send(200,{ok:true})
    }
    const stale=()=>fail(403,'Log out and sign in again to manage access, passkeys or codes.')
    const expired=()=>fail(403,'This setup link has expired or was already used. Generate a new one in the server terminal.')
    if(path==='/auth/register/options'){
      const setupHash=typeof body.setup==='string'?digest(body.setup):null
      let member=user
      if(setupHash){
        if(!accounts.setupAccount(setupHash,origin))return expired()
        member=accounts.owner
      }else if(!recent(user))return stale()
      const keys=accounts.keys(member.id)
      if(!setupHash&&keys.length>=12)return fail(400,'Remove an old passkey before adding another.')
      const {username}=profile(member)
      const options=await generateRegistrationOptions({
        rpID,rpName:'Car Finder',userID:Buffer.from(member.id,'base64url'),
        userName:username,userDisplayName:username,timeout:120000,
        authenticatorSelection:{residentKey:'required',userVerification:'required'},
        excludeCredentials:setupHash?[]:keys.map(({id})=>({id}))
      })
      begin(res,'register',{id:member.id,challenge:options.challenge,setupHash,session:setupHash?null:token})
      return send(200,options)
    }
    if(path==='/auth/register/verify'){
      const flow=finish(req,res,'register')
      if(!flow)return invalid()
      if(!flow.setupHash&&(!recent(user)||flow.session!==token||flow.id!==user.id))return stale()
      const name=typeof body.name==='string'?body.name.trim().slice(0,60):''
      let key
      try{
        const result=await verifyRegistrationResponse(verify(flow))
        if(!result.verified)return invalid()
        key=result.registrationInfo.credential
      }catch{return invalid()}
      if(accounts.credential(key.id))return fail(409,'That passkey is already registered.')
      if(!accounts.register(flow.id,key,name||'Passkey',token,origin,flow.setupHash))return expired()
      if(flow.setupHash)signIn(flow.id,{credential:key.id,app})
      return send(200,{ok:true})
    }
    if(!user)return fail(401,'Sign in required')
    if(path==='/auth/account')return send(200,{
      ...profile(user),githubEnabled,recent:recent(user),app:!!user.app,
      keys:accounts.keys(user.id).map(key=>({...key,current:key.id===user.credential})),
      code:accounts.code(user.id)||null,
      members:user.owner?accounts.members():undefined
    })
    if(!recent(user))return stale()
    if(path==='/auth/forget'){
      if(typeof body.id!=='string'||body.id===user.credential)return fail(400,'Sign in a different way to remove this passkey.')
      if(!githubEnabled&&accounts.keys(user.id).length<=1)return fail(400,'Keep one passkey available for login.')
      if(!accounts.forget(user.id,body.id))return fail(404,'Passkey not found.')
      return send(200,{ok:true})
    }
    if(path==='/auth/code/options'){
      if(accounts.code(user.id))return fail(409,'Code login is already on.')
      const secret=newSecret(),link=setupLink(secret,profile(user).username)
      begin(res,'code',{id:user.id,secret,session:token})
      return send(200,{secret,link,qr:qr(link)})
    }
    if(path==='/auth/code/verify'){
      const flow=pending(req,'code'),code=digits(body.code)
      if(!flow||flow.session!==token||flow.id!==user.id)return fail(403,'This setup expired. Close this window and start again.')
      // A typo keeps the same key, so there is no need to scan again.
      const step=code&&matchStep(flow.secret,code)
      if(!step)return fail(400,'That code didn’t match. Enter the newest code from your app.')
      finish(req,res,'code')
      if(!accounts.addCode(user.id,flow.secret,step))return fail(409,'Code login is already on.')
      return send(200,{ok:true})
    }
    if(path==='/auth/code/remove'){
      if(!githubEnabled&&!accounts.keys(user.id).length)return fail(400,'Add a passkey first, so you can still log in.')
      if(!accounts.dropCode(user.id,token))return fail(404,'Code login is already off.')
      return send(200,{ok:true})
    }
    if(!user.owner)return fail(403,'Only the owner can manage access.')
    if(path==='/auth/invite'){
      if(!githubEnabled)return fail(503,'Configure GitHub login before adding people.')
      let member
      try{member=await findGithubUser(String(body.login||''))}
      catch{return fail(502,'GitHub could not look up that username. Try again later.')}
      if(!member)return fail(404,'No GitHub user found with that username.')
      if(current(req)?.id!==user.id)return stale()
      if(!accounts.invite(member.github,member.login))return fail(409,'That person already has access.')
      return send(200,{ok:true})
    }
    if(path==='/auth/remove'){
      if(typeof body.id!=='string'||!accounts.remove(body.id))return fail(404,'Member not found.')
      return send(200,{ok:true})
    }
    fail(404,'Unknown action')
  }
  return {current,handle,renew,githubEnabled,profile}
}
