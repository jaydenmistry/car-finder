// What an iPhone needs to install Car Finder from the Share menu. Width, height and scale of every iPhone since 2019.
export const screens=[[375,667,2],[375,812,3],[390,844,3],[393,852,3],[402,874,3],[414,896,2],[414,896,3],[420,912,3],
  [428,926,3],[430,932,3],[440,956,3],[466,678,3],[626,890,3]]
export const launchPicture=([width,height,scale])=>'launch-'+width*scale+'x'+height*scale+'.jpg'

export const manifest={
  id:'/dashboard',name:'Car Finder',short_name:'Car Finder',description:'Japanese cars near you, ranked by price, condition and reliability.',
  start_url:'/dashboard',scope:'/',display:'standalone',background_color:'#070b0f',theme_color:'#070b0f',
  icons:[['icon-192.png',192,'any'],['icon-512.png',512,'any'],['icon-maskable.png',512,'maskable']]
    .map(([file,size,purpose])=>({src:'/'+file,sizes:size+'x'+size,type:'image/png',purpose}))
}

// The black status bar is deliberate. Drawing under the clock leaves a dead strip at the bottom of the screen on iOS 26 and 27,
// and an iPhone reads this setting only once, when the icon is added.
export const installTags='<link rel="manifest" href="/app.webmanifest">'+
  '<link rel="apple-touch-icon" href="/icon-180.png">'+
  '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">'+
  '<meta name="apple-mobile-web-app-title" content="Car Finder"><meta name="apple-mobile-web-app-status-bar-style" content="black">'+
  screens.map(screen=>'<link rel="apple-touch-startup-image" href="/'+launchPicture(screen)+'" media="(device-width:'+screen[0]+'px) and (device-height:'+
    screen[1]+'px) and (-webkit-device-pixel-ratio:'+screen[2]+') and (orientation:portrait)">').join('')
