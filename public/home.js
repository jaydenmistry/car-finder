'use strict'
const el=id=>document.getElementById(id)
const dialog=el('login')
const github=document.documentElement.dataset.github==='true'
const setup=location.pathname==='/setup'?location.hash.slice(1):''
const login=new URLSearchParams(location.search).get('login')
const notices={
  denied:'This GitHub account hasn’t been invited. Ask the owner to add your username.',
  failed:'GitHub couldn’t confirm your identity. Try again or use a passkey.',
  cancelled:'GitHub login was cancelled or expired. Try again.',
  required:'Please log in to open your dashboard.'
}
// An alert opened while signed out still leads to its car after signing in.
if(location.hash.startsWith('#car='))sessionStorage.setItem('carfinder-link',location.hash)
if(location.hash||location.search||location.pathname==='/setup')history.replaceState(null,'','/')
function openLogin(message=''){
  el('title').textContent='Log in to Car Finder'
  el('choices').hidden=false
  el('setup').hidden=true
  el('github').hidden=!github
  el('error').textContent=message
  el('hint').textContent=github?'Access is by invitation. Use GitHub the first time, then add a passkey in Account.':'Use a passkey registered for this site. First time here? The owner can create a private setup link from the server terminal.'
  dialog.showModal()
  el('passkey').focus()
}
for(const btn of document.querySelectorAll('.login'))btn.onclick=()=>openLogin()
document.querySelector('.close').onclick=()=>dialog.close()
dialog.onclick=e=>{
  const {left,right,top,bottom}=dialog.getBoundingClientRect()
  if(e.target===dialog&&(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom))dialog.close()
}
async function run(action){
  const controls=dialog.querySelectorAll('button:not(.close)')
  for(const b of controls)b.disabled=true
  el('error').textContent=''
  try{
    if(action==='github'){
      const {url}=await authRequest('github')
      location.assign(url)
    }else{
      await usePasskey(action,el('name').value,action==='register'?setup:undefined)
      location.replace('/dashboard')
    }
  }catch(error){el('error').textContent=error.message}
  finally{for(const b of controls)b.disabled=false}
}
el('passkey').onclick=()=>run('login')
el('github').onclick=()=>run('github')
el('setup').onsubmit=e=>{e.preventDefault();run('register')}
if(setup){
  el('choices').hidden=true
  el('setup').hidden=false
  el('title').textContent='Set up your passkey'
  el('hint').textContent='Create your owner passkey on this device. This link works once.'
  dialog.showModal()
  el('name').focus()
}else if(login)openLogin(Object.hasOwn(notices,login)?notices[login]:'')
