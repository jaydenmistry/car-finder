import { createHash, randomBytes } from 'node:crypto'

export const nonce=()=>randomBytes(32).toString('base64url')
export const digest=value=>createHash('sha256').update(value).digest('base64url')

export function githubOAuth(origin,clientID,secret,request=fetch){
  const redirect_uri=origin+'/auth/github/callback'
  const client_id=clientID
  return {
    enabled:!!(clientID&&secret),
    start(){
      const state=nonce(), verifier=nonce()
      const query=new URLSearchParams({client_id,redirect_uri,state,scope:'',
        code_challenge:digest(verifier),code_challenge_method:'S256',allow_signup:'false'})
      return {state,verifier,url:'https://github.com/login/oauth/authorize?'+query}
    },
    async identify(code,verifier){
      const headers={Accept:'application/json','User-Agent':'Car-Finder'}
      const exchange=await request('https://github.com/login/oauth/access_token',{
        headers,method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        body:new URLSearchParams({client_id,client_secret:secret,redirect_uri,code,code_verifier:verifier})
      })
      if(!exchange.ok)throw Error('Authorization failed')
      const {access_token}=await exchange.json()
      if(!access_token)throw Error('Authorization failed')
      const user=await request('https://api.github.com/user',{
        headers:{...headers,Authorization:'Bearer '+access_token},redirect:'error',signal:AbortSignal.timeout(10000)
      })
      if(!user.ok)throw Error('Identity check failed')
      const {id,login}=await user.json()
      if(!Number.isSafeInteger(id)||id<=0||typeof login!=='string'||!login)throw Error('Invalid identity')
      return {id,login}
    }
  }
}

// Resolve once, at invitation time. A renamed or reused handle cannot transfer access.
export async function findGithubUser(input,request=fetch){
  const login=input.trim().replace(/^@/,'')
  if(!/^[a-z\d][a-z\d-]{0,38}$/i.test(login))return
  const res=await request('https://api.github.com/users/'+login,{
    headers:{Accept:'application/json','User-Agent':'Car-Finder'},redirect:'error',signal:AbortSignal.timeout(10000)
  })
  if(res.status===404)return
  if(!res.ok)throw Error('GitHub unavailable')
  const user=await res.json()
  if(user.type==='User'&&user.login.toLowerCase()===login.toLowerCase()&&Number.isSafeInteger(user.id)&&user.id>0)
    return {github:user.id,login:user.login}
}
