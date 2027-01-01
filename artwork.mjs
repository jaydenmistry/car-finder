// Draws the app icon and launch pictures from the logo and the home page photo. Run `npm run artwork` after changing either one.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { launch } from './browser.mjs'
import { launchPicture, screens } from './app.mjs'

const out='public/app/'
const inline=async(file,type)=>'data:'+type+';base64,'+(await readFile(file)).toString('base64')
const photo=await inline('public/lexus.webp','image/webp'),mark=await readFile('public/mark.svg','utf8'),css=await readFile('public/launch.css','utf8')

// The front of the car, 402 by 556. First in the dark, then with its headlights on. It is added to the page color, so the night has no edges.
// The lit picture also fades at the sides, because it moves across the screen when the app opens.
const crop='position:absolute;inset:0;background:url('+photo+') -354px 0/1100px auto no-repeat;'
const spot=(shape,x,y,fade)=>'<i style="'+crop+'-webkit-mask-image:radial-gradient(ellipse '+shape+' at '+x+'px '+y+'px,'+fade+')"></i>'
const beam='#000,#000a 36%,#0003 67%,#0000',wet='#000c,#0005 50%,#0000'
const glow=(shape,x,y,colors)=>'radial-gradient(ellipse '+shape+' at '+x+'px '+y+'px,'+colors+')'
const car=lit=>'<div style="position:absolute;inset:0;mix-blend-mode:screen;-webkit-mask-image:linear-gradient(#0000,#000 34%)'+(lit?',linear-gradient(90deg,#0000,#000 20%,#000 82%,#0000);-webkit-mask-composite:source-in;mask-composite:intersect':'')+'">'+
  '<i style="'+crop+'filter:brightness('+(lit?.34:.13)+') saturate(.6) contrast(1.1)"></i>'+
  (lit?spot('74px 44px',101,283,beam)+spot('118px 56px',298,277,beam)+spot('46px 92px',88,462,wet)+spot('58px 108px',282,484,wet)+
    '<i style="position:absolute;inset:0;mix-blend-mode:screen;background:'+[glow('46px 22px',97,283,'#eaf6ffb0,#cfe6ff33 50%,#0000'),glow('66px 26px',312,276,'#eaf6ffb0,#cfe6ff33 50%,#0000'),
      glow('200px 110px',97,283,'#bfe0ff24,#0000 72%'),glow('230px 120px',305,278,'#bfe0ff2b,#0000 72%')].join()+'"></i>':'')+'</div>'

const browser=await launch()
await mkdir(out,{recursive:true})
async function draw(width,height,scale,html,file,options){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:scale})
  await page.setContent('<!doctype html><html class="app" style="--screen:'+height+'px"><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#070b0f}'+css+'</style>'+html)
  await page.waitForLoadState('networkidle')
  const data=await page.screenshot({animations:'disabled',...options})
  await page.close()
  if(file)await writeFile(out+file,data)
  return data
}
try{
  const jpeg=quality=>({type:'jpeg',quality})
  const dark=await draw(402,556,3,car(false),'car-dark.jpg',jpeg(80))
  await draw(402,556,3,car(true),'car-lit.jpg',jpeg(80))
  const frame=(await readFile('public/launch.html','utf8')).replace('class="dark"','class="dark" style="background-image:url(data:image/jpeg;base64,'+dark.toString('base64')+')"')
  for(const screen of screens)await draw(...screen,frame,launchPicture(screen),jpeg(82))
  // iPhones round the corners themselves. Android crops a maskable icon to a circle, so its logo is smaller.
  const icon=size=>'<div style="position:fixed;inset:0;display:grid;place-items:center;background:radial-gradient(circle at 50% 38%,#173a35,#0c1a20 46%,#070b0f 82%)"><div style="width:'+size+'%;display:grid">'+mark+'</div></div>'
  for(const [file,pixels,size] of [['icon-180.png',180,66],['icon-192.png',192,66],['icon-512.png',512,66],['icon-maskable.png',512,52]])await draw(pixels,pixels,1,icon(size),file)
}finally{await browser.close()}
