'use strict'
// What the iPhone app adds to the dashboard once it is opened from the Home Screen.
const phoneApp=(()=>{
  const root=document.documentElement,calm=matchMedia('(prefers-reduced-motion:reduce)'),small=matchMedia('(max-width:700px)')
  const glide='cubic-bezier(.32,.72,0,1)',pause=time=>new Promise(done=>setTimeout(done,time))
  const iphone=/iPhone|iPod/.test(navigator.userAgent)
  if(!installed)return {
    section:()=>iphone?'<section><h3>iPhone app</h3><p class="sub">Open this site in Safari, tap Share and choose <strong>Add to Home Screen</strong>. The app opens full screen, can send alerts and keeps you logged in for 30 days after each use.</p></section>':'',
    wire(){},async leave(){}
  }

  // Once the headlights are on and the list is drawn, the car and the logo travel to their places on the dashboard.
  async function opening(){
    const screen=$('launch')
    if(root.classList.contains('opened'))return screen.remove()
    try{sessionStorage.setItem('opened','1')}catch{}
    await headlights
    const car=screen.querySelector('.car'),mark=screen.querySelector('.mark'),hero=document.querySelector('.hero .scene')
    const time={duration:calm.matches?180:520,easing:glide,fill:'forwards'}
    const moves=[screen.querySelector('.night').animate([{opacity:1},{opacity:0}],{...time,easing:'ease-in-out'})]
    if(calm.matches||drawer.open||scrollY>40)moves.push(car.animate([{opacity:1},{opacity:0}],time),mark.animate([{opacity:1},{opacity:0}],time))
    else{
      // Both pictures come from the same 1774 by 887 photo. Line up that photo in its old and new place.
      const from=car.getBoundingClientRect(),to=hero.getBoundingClientRect(),unit=from.width/402
      const drawn=Math.max(to.width/1774,to.height/887),[x,y]=getComputedStyle(hero).backgroundPosition.split(' ').map(part=>parseFloat(part)/100)
      const scale=drawn*1774/(1100*unit)
      const left=to.left+(to.width-1774*drawn)*x-from.left+354*unit*scale,top=to.top+(to.height-887*drawn)*y-from.top
      moves.push(car.animate([{opacity:1},{opacity:1,offset:.3},{transform:'translate('+left+'px,'+top+'px) scale('+scale+')',opacity:0}],time))
      const logo=mark.getBoundingClientRect(),home=document.querySelector('.brand img').getBoundingClientRect()
      moves.push(mark.animate([{transform:'translateX(-50%)'},{transform:'translate(calc(-50% + '+(home.left+home.width/2-logo.left-logo.width/2)+'px),'+
        (home.top+home.height/2-logo.top-logo.height/2)+'px) scale('+home.width/logo.width+')'}],time))
    }
    await within(1500,Promise.all(moves.map(move=>move.finished)))
    root.classList.add('opened')
    screen.remove()
  }

  // A closed panel leaves a picture of itself that slides away, so the list behind it can be used at once.
  function slideAway(panel,{from=0,speed=0}={}){
    if(calm.matches||!small.matches)return
    const ghost=panel.cloneNode(true),shade=document.createElement('div'),height=panel.offsetHeight
    const scrolled=[panel,...panel.querySelectorAll('*')].map(part=>part.scrollTop)
    shade.className='shade'
    ghost.classList.add('ghost')
    document.body.append(shade,ghost)
    ;[ghost,...ghost.querySelectorAll('*')].forEach((part,i)=>{if(scrolled[i])part.scrollTop=scrolled[i]})
    const time={duration:Math.max(150,Math.min(360,(height-from)/Math.max(speed,1.6))),fill:'forwards'}
    shade.animate([{opacity:1-from/height},{opacity:0}],time)
    ghost.animate([{transform:'translateY('+from+'px)'},{transform:'translateY(100%)'}],{...time,easing:speed>.4?'cubic-bezier(.25,.6,.5,1)':glide})
      .finished.finally(()=>{ghost.remove();shade.remove()})
  }

  // Pull a panel down to close it. It follows the finger, can be caught while it moves and keeps the speed it was let go with.
  function pullable(panel,scroller,grip,dismiss){
    let state='',held=false,startX=0,startY=0,base=0,offset=0,frame=0,trail=[],letGo={}
    const close=panel.close.bind(panel)
    panel.close=()=>{
      if(panel.open)slideAway(panel,letGo)
      letGo={}
      place(0)
      // Pulling switches off the entrance. Bring it back for the next time this opens.
      panel.style.animation=''
      close()
    }
    function place(y){
      cancelAnimationFrame(frame)
      offset=y
      panel.style.transform=y?'translateY('+y+'px)':''
      panel.style.setProperty('--pull',y/(panel.offsetHeight||1))
    }
    function settle(speed){
      const from=offset,stiff=2*Math.PI/320,begin=performance.now()
      const step=now=>{
        const t=now-begin,y=(from+(speed+stiff*from)*t)*Math.exp(-stiff*t)
        if(t>80&&y<.5)return place(0)
        place(Math.max(0,y))
        frame=requestAnimationFrame(step)
      }
      frame=requestAnimationFrame(step)
    }
    const shift=()=>Math.max(0,new DOMMatrix(getComputedStyle(panel).transform).m42)
    panel.addEventListener('touchstart',e=>{
      if(e.touches.length>1||!small.matches){state='';return}
      const touch=e.touches[0],moving=shift()
      // Catch a panel that is still on its way. Its last few points do not count, so scrolling works as soon as it has opened.
      base=moving>24?moving:0
      if(base){panel.style.animation='none';place(base)}
      held=base>0||!!e.target.closest(grip)
      state='waiting';startX=touch.clientX;startY=touch.clientY
      trail=[[e.timeStamp,startY]]
    },{passive:true})
    panel.addEventListener('touchmove',e=>{
      if(!state)return
      const {clientX,clientY}=e.touches[0]
      if(state==='waiting'){
        const x=Math.abs(clientX-startX),y=clientY-startY
        if(x<8&&Math.abs(y)<8)return
        // Only a pull down from the top of the content moves the panel. Everything else scrolls as usual.
        if(x>Math.abs(y)||y<0&&!base||!held&&scroller.scrollTop>0){state='';if(base)settle(0);return}
        state='pulling';startY=clientY
        base||=shift()
        panel.style.animation='none'
      }
      e.preventDefault()
      place(Math.max(0,base+clientY-startY))
      trail=[...trail.filter(([at],i)=>e.timeStamp-at<90||i===trail.length-1),[e.timeStamp,clientY]]
    },{passive:false})
    const release=e=>{
      const pulling=state==='pulling'
      state=''
      if(!pulling){if(offset)settle(0);return}
      // A finger that rests before it lifts has no speed left.
      const [from,first]=trail[0],[to,last]=trail.at(-1),speed=to>from&&e.timeStamp-to<110?(last-first)/(to-from):0
      // Where the panel would coast to decides, not where the finger let go.
      if(offset+speed*220>panel.offsetHeight*.42){
        letGo={from:offset,speed}
        dismiss()
      }else settle(speed)
    }
    panel.addEventListener('touchend',release)
    panel.addEventListener('touchcancel',release)
  }

  function navigation(){
    const behavior=()=>calm.matches?'auto':'smooth'
    // Pressing the current tab returns to the top. A new tab always starts there.
    $('mainNav').addEventListener('click',e=>{
      const button=e.target.closest('button')
      if(button)scrollTo({top:0,behavior:button.getAttribute('aria-pressed')==='true'?behavior():'auto'})
    },true)
    for(const id of ['stats','queues'])$(id).addEventListener('click',e=>{
      const top=document.querySelector('main').offsetTop
      if(e.target.closest('[data-tab]')&&scrollY>top)scrollTo({top})
    })
    $('find').onclick=()=>{
      $('term').focus({preventScroll:true})
      scrollTo({top:$('toolbar').getBoundingClientRect().top+scrollY-$('stats').offsetHeight,behavior:behavior()})
    }
    // iPhones let the page be pulled below its top edge. That reveals the arrow and asks for the latest list.
    const pull=document.createElement('div')
    pull.id='pull'
    pull.innerHTML=icon('refresh')
    document.body.prepend(pull)
    addEventListener('touchend',async()=>{
      if(scrollY>-70||pull.className)return
      pull.className='busy'
      await Promise.all([poll(),pause(700)])
      pull.className=''
      if(navigator.onLine)toast('Up to date. '+$('health').textContent+'.')
    },{passive:true})
  }

  const worker='serviceWorker' in navigator?navigator.serviceWorker:null
  const registered=worker?worker.register('/sw.js').then(()=>worker.ready).catch(()=>null):Promise.resolve(null)
  const capable=()=>worker&&'PushManager' in window&&'Notification' in window
  async function ask(action,body){
    const response=await privateFetch('/push/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'push'},body:JSON.stringify(body)})
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'Could not change alerts. Try again.')
    return result
  }
  const current=async()=>capable()?(await registered)?.pushManager.getSubscription():null
  async function subscribe(){
    // Asking has to come first, while the tap still counts.
    if(await Notification.requestPermission()!=='granted')throw Error('Alerts are blocked. Allow them in Settings → Notifications → Car Finder.')
    const ready=await registered
    if(!ready||!pushKey)throw Error('Alerts aren’t ready yet. Close the app, open it again and retry.')
    await (await ready.pushManager.getSubscription())?.unsubscribe()
    const key=Uint8Array.from(atob(pushKey.replace(/-/g,'+').replace(/_/g,'/')),letter=>letter.charCodeAt(0))
    await ask('add',(await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})).toJSON())
  }
  async function unsubscribe(){
    const device=await current()
    if(!device)return
    await ask('remove',{endpoint:device.endpoint})
    await device.unsubscribe()
  }
  // Opening the app clears the count on its icon and makes sure the server still knows this phone.
  async function seen(){
    navigator.clearAppBadge?.().catch(()=>{})
    const device=await current()
    if(device&&!(await ask('seen',{endpoint:device.endpoint})).on)await ask('add',{...device.toJSON(),quiet:true})
  }
  function invite(){
    if(!capable()||Notification.permission!=='default'||localStorage.getItem('carfinder-alerts'))return
    const card=document.createElement('div')
    card.id='nudge'
    card.innerHTML='<p><strong>Get alerts on this iPhone?</strong>New matches, price drops and saved cars that disappear.</p><div><button class="primary">Turn on</button><button>Not now</button></div>'
    const [on,later]=card.querySelectorAll('button')
    const done=()=>{localStorage.setItem('carfinder-alerts','asked');card.remove()}
    on.onclick=async()=>{
      on.disabled=true
      try{await subscribe();toast('Alerts are on.')}catch(error){toast(error.message)}
      done()
    }
    later.onclick=()=>{done();toast('You can turn alerts on later under Account.')}
    document.querySelector('.views').after(card)
  }

  opening().catch(()=>{root.classList.add('opened');$('launch')?.remove()})
  pullable($('vehicle'),$('detailScroll'),'.drawerBar',()=>closeListing())
  pullable($('modal'),$('modal'),'#modal>.row',()=>$('modal').close())
  navigation()
  invite()
  seen().catch(()=>{})
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible')return
    poll()
    seen().catch(()=>{})
  })
  addEventListener('online',()=>poll())
  if(worker)worker.onmessage=({data})=>{
    if(!data.open)return
    history.replaceState(null,'',data.open)
    openLinked()
  }

  return {
    section:()=>'<section id="alerts"><h3>Alerts on this iPhone</h3><div></div></section>',
    async wire(run){
      const box=$('alerts').lastElementChild,device=await current().catch(()=>null)
      if(!box.isConnected)return
      const blocked=capable()&&Notification.permission==='denied'
      box.innerHTML='<p class="sub">'+(!capable()?'Alerts need iOS 16.4 or later.':blocked?'Alerts are blocked. Allow them in Settings → Notifications → Car Finder.':
        device?'On. You’ll hear about new matches, price drops and saved cars that disappear.':'Hear about new matches, price drops and saved cars that disappear. Tapping an alert opens that car.')+'</p>'+
        (!capable()||blocked?'':'<button'+(device?'':' class="primary"')+'>'+(device?'Turn off':'Turn on')+'</button>')
      const button=box.querySelector('button')
      if(button)button.onclick=()=>run(button,device?unsubscribe:subscribe,device?'Alerts are off.':'Alerts are on.')
    },
    // Logging out leaves nothing behind on the phone.
    async leave(){
      await unsubscribe().catch(()=>{})
      await caches.delete('pages').catch(()=>{})
    }
  }
})()
