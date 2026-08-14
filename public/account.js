'use strict'
{
  const channel=window.BroadcastChannel?new BroadcastChannel('carfinder-signin'):null
  if(channel)channel.onmessage=()=>poll()
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  // Ask supported authenticators to refresh existing labels after sign-in.
  if(profile.owner&&window.PublicKeyCredential?.signalCurrentUserDetails){
    PublicKeyCredential.signalCurrentUserDetails({
      rpId:location.hostname,userId:profile.id,name:profile.username,displayName:profile.username
    }).catch(()=>{})
  }
  $('account').hidden=false
  $('account').onclick=()=>showAccount()
  const day=timestamp=>new Date(timestamp).toLocaleDateString()
  function report(message,error=true){
    if(!$('accountMessage'))return
    $('accountMessage').className=error?'danger':''
    $('accountMessage').textContent=message
  }
  async function showAccount(notice=''){
    modal('Account','<div class="account-panel"><p id="accountMessage" role="status">Loading…</p></div>')
    const root=$('accountMessage').parentNode
    let info
    try{info=await authRequest('account')}catch(e){report(e.message);return}
    if(!root.isConnected)return
    const name=esc(info.username)
    const title=info.owner?'Owner':'Member'
    const inactive=info.recent?'':' disabled'
    const keyList=info.keys.map((key,i)=>
      '<div class="item"><div><strong>'+esc(key.name)+'</strong><div class="sub">Added '+day(key.created)+
      (key.lastUsed?' · Last used '+day(key.lastUsed):'')+'</div></div>'+
      (key.current?'<span class="guide">In use</span>':'<button class="danger" data-forget="'+i+'"'+inactive+'>Remove</button>')+'</div>').join('')
    const members=info.members?.map((m,i)=>
      '<div class="item"><div><strong>@'+esc(m.login)+'</strong><div class="sub">GitHub ID '+m.github+'</div></div>'+
      '<button class="danger" data-revoke="'+i+'"'+inactive+'>Remove</button></div>').join('')
    root.innerHTML='<div class="row"><div><strong>'+name+'</strong><div class="sub">'+title+' · 7-day session</div></div><button id="logout">Log out</button></div>'+
      '<p id="accountMessage" role="status"></p>'+
      (!info.recent?'<p class="warn">For security, log out and sign in again to make changes.</p>':'')+
      '<section><h3>Your passkeys</h3><p class="sub">Use a passkey to sign in on your device. Removing it ends its sessions.</p>'+keyList+
      '<form id="createKey"><label>Passkey name<input required maxlength="60" id="keyName" placeholder="Personal phone"'+inactive+'></label><button class="primary"'+inactive+'>Add passkey</button></form></section>'+
      (info.owner?'<section><h3>Manage access</h3><p class="sub">Members share the tracker and search quota. Saves and title checks stay separate on each browser.</p>'+
      (members||'<p class="sub">Only you have access.</p>')+
      (info.githubEnabled?'<form id="addMember"><label>GitHub username<input id="handle" required maxlength="40" placeholder="@username" autocomplete="off" autocapitalize="none"'+inactive+'></label><button class="primary"'+inactive+'>Grant access</button></form>':
      '<p class="warn">Set up GitHub login on the server to add members.</p>')+'</section>':'')
    report(notice,false)
    async function run(button,action,success){
      button.disabled=true
      report('Working…',false)
      try{
        await action()
        if(root.isConnected&&$('modal').open)await showAccount(success)
      }catch(e){button.disabled=false;report(e.message)}
    }
    $('logout').onclick=async()=>{
      try{
        await authRequest('logout')
        channel?.postMessage('logout')
        location.replace('/')
      }catch(e){report(e.message)}
    }
    $('createKey').onsubmit=e=>{
      e.preventDefault()
      run(e.submitter,()=>usePasskey('register',$('keyName').value),'Passkey added.')
    }
    if($('addMember'))$('addMember').onsubmit=e=>{
      e.preventDefault()
      const login=$('handle').value.trim().replace(/^@/,'')
      if(!confirm('Give @'+login+' access to listings, refreshes and MarketCheck searches?'))return
      run(e.submitter,()=>authRequest('invite',{login}),'Access granted. They can log in with GitHub now.')
    }
    for(const button of root.querySelectorAll('[data-revoke]'))button.onclick=()=>{
      const member=info.members[button.dataset.revoke]
      if(confirm('Remove @'+member.login+' and revoke all their passkeys and sessions?'))
        run(button,()=>authRequest('remove',{id:member.id}),'Access revoked.')
    }
    for(const button of root.querySelectorAll('[data-forget]'))button.onclick=()=>{
      const key=info.keys[button.dataset.forget]
      if(confirm('Remove “'+key.name+'” and end all its sessions?'))
        run(button,()=>authRequest('forget',{id:key.id}),'Passkey removed.')
    }
  }
}
