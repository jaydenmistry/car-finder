'use strict'
// The installed app asks to stay signed in for longer than a browser tab.
async function authRequest(action,body={}){
  const res=await fetch('/auth/'+action,{
    method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'auth'},
    body:JSON.stringify({...body,app:installed}),cache:'no-store'
  })
  const result=await res.json()
  if(res.status===401)location.replace('/?login=required')
  if(!res.ok)throw Error(result.error||'Unable to complete this request.')
  return result
}
async function usePasskey(action,name,setup){
  if(!window.SimpleWebAuthnBrowser?.browserSupportsWebAuthn())
    throw Error('Passkeys need a supported browser and HTTPS. Try another device or use GitHub.')
  const optionsJSON=await authRequest(action+'/options',{setup})
  let response
  try{
    response=action==='login'?await SimpleWebAuthnBrowser.startAuthentication({optionsJSON})
      :await SimpleWebAuthnBrowser.startRegistration({optionsJSON})
  }catch(error){
    if(error.name==='InvalidStateError')throw Error('This device already has a passkey for Car Finder.')
    throw Error('Passkey request cancelled or unavailable. Try again or use another device.')
  }
  await authRequest(action+'/verify',{response,name})
}
