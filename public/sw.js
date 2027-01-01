'use strict'
// Only the installed app registers this. It keeps the last dashboard for places with weak signal and shows alerts.
// The first visit loads before this runs, so fetch what the next one needs to open without a signal.
// That happens while installing, because a worker that is still starting up would hold back the open page.
self.addEventListener('install',event=>{
  self.skipWaiting()
  event.waitUntil(Promise.all([fetch('/dashboard').then(response=>response.ok&&!response.redirected&&keep(response)).catch(()=>{}),
    ...['/regular.woff2','/italic.woff2','/lexus.webp','/mark.svg','/car-dark.jpg','/car-lit.jpg'].map(url=>file(new Request(url)).catch(()=>{}))]))
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

async function file(request){
  const cache=await caches.open('files'),saved=await cache.match(request),{pathname,search}=new URL(request.url)
  // An address with a version never changes. Anything else is refreshed after use.
  if(saved&&search)return saved
  const fresh=fetch(request).then(async response=>{
    if(response.ok){
      const copy=response.clone()
      for(const old of await cache.keys())if(new URL(old.url).pathname===pathname)await cache.delete(old)
      await cache.put(request,copy)
    }
    return response
  })
  if(!saved)return fresh
  fresh.catch(()=>{})
  return saved
}

// A dashboard is kept together with the exact scripts it was made for.
async function keep(response){
  const html=await response.text()
  await Promise.all([...html.matchAll(/src="(\/[\w.]+\?v=[\w-]+)"/g)].map(([,url])=>file(new Request(url))))
  const headers={}
  for(const name of ['Content-Type','Content-Security-Policy'])headers[name]=response.headers.get(name)
  await (await caches.open('pages')).put('/dashboard',new Response(html,{headers}))
}
const offline=()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Car Finder</title>'+
  '<style>body{margin:0;min-height:100dvh;display:grid;place-content:center;gap:12px;text-align:center;background:#070b0f;color:#f7fafb;font:17px/1.5 -apple-system,sans-serif;padding:30px}p{margin:0;color:#a6b1bd}a{justify-self:center;margin-top:14px;padding:13px 26px;border-radius:14px;background:#92f9d3;color:#05231e;font-weight:600;text-decoration:none}</style>'+
  '<h1>You’re offline</h1><p>Car Finder needs a connection the first time.<br>After that, your last list opens without one.</p><a href="/dashboard">Try again</a>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}})

async function page(event,path){
  const fresh=fetch(event.request)
  event.waitUntil(fresh.then(async response=>{
    if(path!=='/dashboard')return
    if(response.ok)return keep(response.clone())
    // The server sent the app to the login screen, so the saved list goes too.
    if(response.type==='opaqueredirect')await (await caches.open('pages')).delete('/dashboard')
  }).catch(()=>{}))
  const saved=await (await caches.open('pages')).match('/dashboard')
  if(!saved)return fresh.catch(offline)
  // On a slow connection the last list opens first, and the page then updates itself.
  return Promise.race([fresh.catch(()=>saved),new Promise(done=>setTimeout(done,3500,saved))])
}
self.addEventListener('fetch',event=>{
  const {request}=event,{origin,pathname,search}=new URL(request.url)
  if(request.method!=='GET'||origin!==self.location.origin)return
  if(request.mode==='navigate'){
    if(['/','/dashboard'].includes(pathname))event.respondWith(page(event,pathname))
  }else if(search.startsWith('?v=')||/^\/[\w.-]+\.(?:woff2|webp|svg|jpg)$/.test(pathname))event.respondWith(file(request))
})

self.addEventListener('push',event=>{
  const {title,body,tag,navigate,app_badge}=event.data.json().notification
  event.waitUntil(Promise.all([self.registration.showNotification(title,{body,tag,icon:'/icon-192.png',data:navigate}),self.navigator.setAppBadge?.(Number(app_badge))]))
})
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  const url=event.notification.data
  event.waitUntil(self.clients.matchAll({type:'window'}).then(async([open])=>{
    if(!open)return self.clients.openWindow(url)
    await open.focus()
    open.postMessage({open:new URL(url).hash})
  }))
})
