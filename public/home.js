'use strict'
const el=id=>document.getElementById(id)
const dialog=el('login')
const {dataset}=document.documentElement
const github=dataset.github==='true',codes=dataset.codes==='true'
const setup=location.pathname==='/setup'?location.hash.slice(1):''
const login=new URLSearchParams(location.search).get('login')
const notices={
  denied:'This GitHub account hasn’t been invited. Ask the owner to add your username.',
  failed:'GitHub couldn’t confirm your identity. Try again or use a passkey.',
  cancelled:'GitHub login was cancelled or expired. Try again.',
  required:'Please log in to open your dashboard.'
}
const notice=Object.hasOwn(notices,login)?notices[login]:''
// An alert opened while signed out still leads to its car after signing in.
if(location.hash.startsWith('#car='))sessionStorage.setItem('carfinder-link',location.hash)
if(location.hash||location.search||location.pathname==='/setup')history.replaceState(null,'','/')
function show(view,title,hint){
  for(const id of ['choices','code','setup'])el(id).hidden=id!==view
  el('title').textContent=title
  el('hint').textContent=hint
  el('error').textContent=''
}
function choose(){
  el('github').hidden=!github
  el('useCode').hidden=!codes
  show('choices','Log in to Car Finder',github?'Access is by invitation. Use GitHub the first time, then add a passkey in Account.':'Use a passkey registered for this site. First time here? The owner can create a private setup link from the server terminal.')
}
function openLogin(message=''){
  choose()
  el('error').textContent=message
  dialog.showModal()
  el('passkey').focus()
}
for(const btn of document.querySelectorAll('.login'))btn.onclick=()=>openLogin()
document.querySelector('.close').onclick=()=>dialog.close()
dialog.onclick=e=>{
  const {left,right,top,bottom}=dialog.getBoundingClientRect()
  if(!installed&&e.target===dialog&&(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom))dialog.close()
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
      if(action==='code')await authRequest('code',{name:el('account').value,code:el('digits').value})
      else await usePasskey(action,el('name').value,action==='register'?setup:undefined)
      location.replace('/dashboard')
    }
  }catch(error){
    el('error').textContent=error.message
    if(action==='code'){el('digits').value='';el('digits').focus()}
  }
  finally{for(const b of controls)b.disabled=false}
}
el('passkey').onclick=()=>run('login')
el('github').onclick=()=>run('github')
el('setup').onsubmit=e=>{e.preventDefault();run('register')}
el('code').onsubmit=e=>{e.preventDefault();run('code')}
el('useCode').onclick=()=>{
  show('code','Log in with a code','Your account name is next to the code in your authenticator app.')
  el('account').focus()
}
el('back').onclick=()=>{choose();el('passkey').focus()}
// The app has no public page. It opens on the launch screen, turns the headlights on and brings up the login.
async function openApp(){
  const {classList}=document.documentElement
  dialog.oncancel=e=>e.preventDefault()
  await headlights
  classList.add('opened','signing')
  try{sessionStorage.setItem('opened','1')}catch{}
  openLogin(login==='required'?'':notice)
  // GitHub opens in its own window on an iPhone. Coming back from it may already have finished the login.
  document.addEventListener('visibilitychange',async()=>{
    if(document.visibilityState==='visible'&&(await fetch('/status',{cache:'no-store'}).catch(()=>({}))).ok)location.replace('/dashboard')
  })
}
if(setup){
  show('setup','Set up your passkey','Create your owner passkey on this device. This link works once.')
  dialog.showModal()
  el('name').focus()
}else if(installed)openApp()
else if(login)openLogin(notice)

