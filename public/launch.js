// Inlined at the top of both pages. Tells the installed app apart from a browser tab before anything is drawn.
const installed=navigator.standalone===true||matchMedia('(display-mode:standalone) and (pointer:coarse)').matches
if(installed){
  const {classList,style}=document.documentElement
  classList.add('app')
  // The launch picture fills the screen, but the page starts below the status bar.
  style.setProperty('--screen',screen.height+'px')
  style.setProperty('--below',Math.min(80,Math.max(0,screen.height-innerHeight))+'px')
  try{if(sessionStorage.getItem('opened'))classList.add('opened')}catch{}
}
// A slow picture or a paused animation must never keep anyone waiting on the launch screen.
const within=(time,work)=>Promise.race([work,new Promise(done=>setTimeout(done,time))])
// The headlights flicker once and stay on.
async function lights(){
  const lit=document.querySelector('#launch .lit'),image=new Image()
  image.src='/car-lit.jpg'
  await within(900,image.decode().catch(()=>{}))
  const calm=matchMedia('(prefers-reduced-motion:reduce)').matches
  await within(1200,lit.animate(calm?[{opacity:0},{opacity:1}]:[{opacity:0},{opacity:.9,offset:.2},{opacity:.15,offset:.4},{opacity:1}],{duration:calm?150:340,fill:'forwards'}).finished)
}
