const paths={
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16.5 7.5l-3 6-6 3 3-6Z',
  bookmark:'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v2',
  pin:'M19.5 10C19.5 16 12 22 12 22S4.5 16 4.5 10a7.5 7.5 0 1 1 15 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  plus:'M5 12h14M12 5v14',close:'M5 5l14 14M5 19 19 5',external:'M6 18 18 6M7 6h11v11',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'m6 9 6 6 6-6',arrow:'M3 12h18m-7-7 7 7-7 7',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  sort:'M7 20V4M3 8l4-4 4 4m6-4v16l-4-4m4 4 4-4',
  sliders:'M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  refresh:'M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6m6 4a9 9 0 0 1-16 5l-2-3m6 0H3v6',
  spark:'M10 3c1.3 6.6 2.4 7.7 9 9-6.6 1.3-7.7 2.4-9 9-1.3-6.6-2.4-7.7-9-9 6.6-1.3 7.7-2.4 9-9ZM19 2v6m-3-3h6',
  drop:'M2 6l8 8 4-4 8 8m-7 0h7v-7',
  gauge:'M3 19a10 10 0 1 1 18 0H3Zm9-4 5-6M6 12l1 1M12 7v1',
  shield:'M12 2c3 2 6 3 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5c2 0 5-1 8-3ZM8.5 12l2.5 2.5 5-5',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.5',
  car:'M3 13l2-2 2-6h10l2 6 2 2v6H3ZM5 11h14M6 15h2m8 0h2M5 19v2m14-2v2',
  zoom:'M4 10V4h6m4 0h6v6m0 4v6h-6M10 20H4v-6',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',edit:'M4 20l1-5L16 4l4 4L9 19l-5 1ZM14 6l4 4',check:'m5 12 5 5L20 7',
  alert:'M12 2 1 21h22L12 2ZM12 9v5m0 3v.1'
}
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'}
const views={
 best:['Best matches','spark','At least 60 points, or 68 for a car at $20,000 or more, with a clean title, strong trim or performance and no unresolved history flags. One documented minor accident costs four points.'],
 check:['Needs a check','shield','One confirmation away from Best matches. Check the title or the repair receipts, then record it on the car.'],
 all:['All listings','car','All current offers except owner ads awaiting title review. Flagged listings are labeled.'],
 fresh:['New this week','clock','Listed in the past seven days. Sites without a listing date count from the first time the tracker saw the car.'],
 drops:['Price drops','drop','The latest price cut on each ad in the last seven days.'],
 saved:['Saved cars','bookmark','Kept with your account. Save two cars to compare them side by side.'],
 owners:['Private owners','user','Check the VIN and title before moving an owner ad to Saved.'],
 picks:['Marketplace','','Reviewed Facebook listings. Check the original ad for availability.'],
 inbox:['Unreviewed','','Indexed ads and your manual additions. Verify the title and cash price.'],
 dealer:['Dealers','','TrueCar and local dealer inventory. Check each title and history report.'],
 direct:['Direct dealers','','Offers from dealership websites. Some have a dealer-provided CARFAX link.'],
 review:['History review','','Accidents, damage and concerns flagged by a reviewer. Inspect the records before considering these cars.'],
 pending:['Unconfirmed titles','','Dealer cars without a title report. Request the VIN and check the title.'],
 other:['Other sites','','Reviewed Craigslist listings. Confirm availability with the seller.'],
 avoid:['Flagged','','History, mileage, modifications or availability need a closer look.'],
 past:['Archived','','Sold or missing listings, and cars you removed. A missing listing may return.']
}
const extraViews=Object.keys(views).slice(7)
const tabs={best:'Best',check:'Check',all:'All',fresh:'New',drops:'Drops'}
const compact=matchMedia('(max-width:700px)')
const ago=value=>{
  const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(value))/60000))
  return minutes<1?'just now':minutes<60?minutes+'m ago':minutes<1440?Math.floor(minutes/60)+'h ago':Math.floor(minutes/1440)+'d ago'
}
const safePhoto=url=>typeof url==='string'&&/^(https:\/\/|\/photos\/|data:image\/(jpeg|png|webp);base64,)/.test(url)
const photoTag=(url,name)=>safePhoto(url)?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(url)+'" alt="'+esc(name)+'">':''
const fallback=()=>'<span class="noPhoto">'+icon('car')+'Photo unavailable</span>'
const fmtCity=row=>esc(row.city?.replace(/\b[a-z]/g,c=>c.toUpperCase()))+' · '+Math.round(row.distance)+' mi away'
const proofs={report:'CARFAX or AutoCheck',nmvtis:'NMVTIS report',paper:'Paper title'}
const titleText=r=>r.checks?.clean&&!titleRisk(r)?'Title checked'+(proofs[r.checks.proof]?' · '+proofs[r.checks.proof]:''):r.titleWarnings?.length?r.titleWarnings.join(' · '):r.verified?'Title checked by you':
 r.owner?(r.claimedClean?'Seller claims clean · Verify title':'Verify title'):r.clean?(r.titleSource?'Clean title on '+r.titleSource:'Clean title reported'):r.titleStatus||'Title unconfirmed'
// Repair receipts are a shared check, so an offline page has nowhere to record them.
const nextCheck=r=>{const check=openCheck(r);return check==='repair'&&!live?null:check}
const isRisk=r=>r.checks?.flagged||r.damage||r.accidents>0||r.group==='avoid'||r.titleWarnings?.length
const active=r=>!r.inactive&&!r.sold
function priceHint(r){
 if(r.sold)return ['Sold','muted']
 if(r.inactive)return ['Archived','muted']
 if(r.group==='avoid')return ['Flagged','warn']
 if(r.drop)return ['↓ '+money(r.drop)+' this week','good']
 const ref=r.market?.median||r.localRef||r.guide
 if(ref){
   const diff=ref-r.price
   if(Math.abs(diff)/ref<fairGap)return ['Fair price','muted']
   return [money(Math.abs(diff))+(diff>0?' under ':' over ')+(r.market?.median?r.market.dealers?'dealer asks':'similar cars':r.localRef?'local ask':r.manual?'reference':'KBB'),diff<0?'warn':'good']
 }
 if(r.rating&&['GREAT','EXCELLENT','HIGH','FAIR'].includes(r.rating))return [r.rating[0]+r.rating.slice(1).toLowerCase()+' price',r.rating==='HIGH'?'warn':r.rating==='FAIR'?'muted':'good']
 return r.fresh?['New this week','good']:['','']
}
// Dealer fees can add $1,000 or more, so say whether the price already has them.
const feeNote=r=>r.fees===0?'No extra dealer fees':r.fees>0?'Includes '+money(r.fees)+' in dealer fees':r.allIn?'May include dealer fees. Ask for a breakdown.':''
function badge(r){
 const [label,tone]=priceHint(r)
 return label?'<span class="badge '+tone+'">'+esc(label)+'</span>':''
}
function pinButton(r,i){
 if(r.group==='owners')return ''
 const savedHere=saved.includes(r.url)
 return '<button class="pin" data-pin="'+i+'" aria-pressed="'+savedHere+'" aria-label="'+(savedHere?'Unsave ':'Save ')+esc(r.name)+'" title="'+(savedHere?'Remove from saved':'Save car')+'">'+icon('bookmark')+'</button>'
}
function card(r,i){
 const caution=isRisk(r)
 const match=rank(r)
 const condition=r.sold?'Sold':r.inactive?'Archived':r.checks?.flagged?'Review hold':minorRepair(r)?'Minor accident · −4 pts':caution?(r.damage||r.accidents>0?'Damage or accident reported':'Flagged listing'):titleText(r)
 const todo=nextCheck(r),dependable=match.reliability
 return '<article data-card="'+i+'"><figure>'+fallback()+photoTag(r.photo,r.name)+
  '<span class="source">'+esc(r.source)+'</span></figure>'+pinButton(r,i)+
  '<div class="pad"><div class="identity"><h2><button class="open" data-open="'+i+'" aria-haspopup="dialog">'+esc(r.name)+'</button></h2>'+
  '<div class="meta"><span>'+icon('gauge')+num(r.miles)+' mi</span><span>'+icon('pin')+fmtCity(r)+'</span></div></div>'+
  '<div class="ask"><strong>'+money(r.price)+'</strong>'+(r.price>=maxPrice?'<small class="sub">with fees</small>':'')+badge(r)+'</div>'+
  '<div class="matchRow"><b>'+match.score+' <small>/ 100</small></b><span>'+match.verdict+'</span><span class="'+(dependable.points<10?'warn':dependable.points>=17?'good':'')+'" title="'+esc(dependable.label)+'">Reliability '+dependable.points+'/20</span></div>'+
  '<div class="foot">'+(todo?'<button class="todo" data-todo="'+i+'">'+icon('shield')+(todo==='title'?'Verify title':'Check repair receipts')+'</button>':
    '<span class="condition '+(caution||r.owner&&!r.verified?'warn':'')+'">'+icon(caution?'alert':r.clean?'shield':'info')+esc(condition)+'</span>')+
  '<span class="go">Details '+icon('arrow')+'</span></div></div></article>'
}
function comparison(){
 const ref=shown[0]
 const diff=(n,format)=>!n?'—':(n>0?'+':'−')+format(Math.abs(n))
 return '<table><caption>Compared with the first car in this list</caption><thead><tr><th>Car</th><th>Score</th><th>Ask</th><th>Difference</th><th>Mileage</th><th>Difference</th><th>Power</th><th>Reliability</th><th>Title</th><th>Last seen</th></tr></thead><tbody>'+
 shown.map((r,i)=>{
   const match=rank(r)
   return '<tr><td><button data-open="'+i+'">'+esc(r.name)+'</button></td><td>'+match.score+'</td><td>'+money(r.price)+'</td><td class="diff">'+diff(r.price-ref.price,money)+'</td><td>'+num(r.miles)+'</td><td class="diff">'+diff(r.miles-ref.miles,num)+'</td><td>'+(r.hp?num(r.hp)+' hp':'—')+'</td><td>'+match.reliability.points+' / 20</td><td>'+esc(r.sold?'Sold':r.group==='avoid'?'Flagged':titleText(r))+'</td><td>'+stamp(r.track?.last)+'</td></tr>'
 }).join('')+'</tbody></table>'
}
function reset(){
 for(const s of document.querySelectorAll('.toolbar select'))s.selectedIndex=0
 $('term').value=''
}
function group(row,id,beforeFirstScan){
 if(id==='saved')return row.group!=='owners'&&!row.removed&&saved.includes(row.url)
 if(id==='past')return !active(row)
 if(!active(row))return false
 if(id==='check')return !!nextCheck(row)
 if(row.group==='owners')return id==='owners'
 if(id==='best')return shortlist(row,{beforeFirstScan})
 if(id==='all')return true
 if(id==='direct')return row.direct
 if(id==='dealer')return row.direct||row.group==='dealer'
 if(id==='review')return needsReview(row)||titleRisk(row)
 if(id==='pending')return !row.clean&&row.group==='pending'
 if(id==='fresh'||id==='drops')return row.group!=='avoid'&&(id==='fresh'?row.fresh:row.drop)
 return row.group===id
}
// Every word has to appear, in any order. "es350" finds "ES 350" and "v6" finds "V-6".
function found(row,words){
 const text=[row.name,row.trim,row.engine,row.city,row.vin,row.dealer,row.source].join(' ').toLowerCase()
 const joined=text.replace(/[\s-]+/g,'')
 return words.every(word=>text.includes(word)||joined.includes(word.replaceAll('-','')))
}
// Draw the first cards right away and the rest as the page scrolls.
const batch=48
let limit=batch
function drawMore(){
 if(limit>=shown.length)return
 const start=limit
 limit+=batch
 $('grid').insertAdjacentHTML('beforeend',shown.slice(start,limit).map((r,i)=>card(r,start+i)).join(''))
 $('showMore').hidden=limit>=shown.length
}
function filterChanged(){limit=batch;draw()}
function draw(){
 $('ownersPanel').hidden=tab!=='owners'
 ownerHint()
 const allRows=all()
 const term=$('term').value.toLowerCase().trim()
 const words=term.split(/\s+/).filter(Boolean)
 const rows=allRows.filter(r=>
  (!$('site').value||$('site').value===r.source)&&
  (!$('history').value||($('history').value==='carfax'?hasReport(r):
    r.clean&&($('history').value==='clean'||r.accidents===0&&!r.damage&&!needsReview(r))))&&
  r.price<=+$('price').value&&r.distance<=+$('range').value&&r.miles<=+$('miles').value&&
  (!$('style').value||($('style').value==='Sedan')===(r.body==='Sedan'))&&
  found(r,words))
 const beforeFirstScan=!data.updated&&!data.rows.some(r=>r.track)
 const filter=id=>{
   const matches=rows.filter(x=>group(x,id,beforeFirstScan))
   if(id!=='best'&&id!=='check')return matches
   const best=new Map()
   for(const x of sortMatches(matches))if(!best.has(vehicleKey(x)))best.set(vehicleKey(x),x)
   return [...best.values()]
 }
 const count=id=>filter(id).length
 const section=['owners','saved'].includes(tab)?tab:'discover'
 for(const b of $('mainNav').querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.nav===section)
 $('viewTitle').innerHTML=section==='saved'?'Saved <em>cars.</em>':section==='owners'?'Private <em>owners.</em>':'Market <em>watch.</em>'
 $('radius').textContent=$('range').value+' mi radius'
 $('summary').textContent=num(allRows.filter(active).length)+' active listings'
 $('savedCount').textContent=allRows.filter(r=>group(r,'saved')).length||''
 const attr=id=>'data-tab="'+id+'" aria-pressed="'+(id===tab)+'"'
 const more=extraViews.includes(tab)
 const focused=document.activeElement?.dataset?.tab
 const scroll=$('stats').scrollLeft
 $('stats').innerHTML=Object.keys(tabs).map(id=>{
   const [title,symbol]=views[id]
   return '<button '+attr(id)+' aria-label="'+title+'">'+icon(symbol)+(compact.matches?tabs[id]:title)+'<b>'+count(id)+'</b></button>'
 }).join('')+
   '<button id="more" aria-expanded="false" aria-controls="queues" aria-pressed="'+more+'">'+(more&&!compact.matches?views[tab][0]:'More')+icon('down')+'</button>'
 $('queues').innerHTML=extraViews.map(id=>'<button '+attr(id)+'>'+views[id][0]+'<b>'+count(id)+'</b></button>').join('')
 $('stats').scrollLeft=scroll
 if(focused)$('stats').querySelector('[data-tab="'+focused+'"]')?.focus({preventScroll:true})
 shown=filter(tab)
 const sort=$('sort').value
 if(sort==='seen')shown.sort((a,b)=>(b.seen||b.track?.first||'').localeCompare(a.seen||a.track?.first||''))
 else if(sort==='value')shown.sort((a,b)=>rank(b).value-rank(a).value||priority(b)-priority(a))
 else if(sort==='guide')shown.sort((a,b)=>(b.guide?b.guide-b.price:-1e6)-(a.guide?a.guide-a.price:-1e6))
 else if(sort==='cuts'||(tab==='drops'&&sort==='default'))shown.sort((a,b)=>(b.drop||0)-(a.drop||0))
 else if(sort!=='default')shown.sort((a,b)=>a[sort]-b[sort])
 else if(tab==='fresh')shown.sort((a,b)=>(b.seen||b.track?.first||'').localeCompare(a.seen||a.track?.first||''))
 else shown=sortMatches(shown)
 const n=[...document.querySelectorAll('.toolbar select')].filter(s=>s.id!=='sort'&&s.selectedIndex>0).length
 $('filterCount').textContent=n||''
 $('clear').hidden=!(n||term)
 const prefix=more&&compact.matches?views[tab][0]+' · ':beforeFirstScan&&tab==='best'?'Reviewed · ':''
 $('results').textContent=prefix+shown.length+(shown.length===1?' result':' results')
 $('context').textContent=storage?'':'Saves last for this session only.'
 $('gridMode').setAttribute('aria-pressed',layout==='grid')
 $('listMode').setAttribute('aria-pressed',layout==='list')
 $('compare').innerHTML=tab==='saved'&&shown.length>=2?comparison():''
 $('grid').className=layout
 const empty={check:'Nothing waiting on a check',saved:'No cars saved yet',drops:'No price drops this week',fresh:'No new listings this week',best:'No current matches',past:'No archived cars'}
 $('showMore').hidden=shown.length<=limit
 $('grid').innerHTML=shown.slice(0,limit).map(card).join('')||'<div id="blank">'+icon('car')+'<h2>'+esc(term||n?'No results':empty[tab]||'No listings here')+'</h2><p>'+
  (term||n?'Try a different search or clear the filters.':tab==='saved'?'Select the bookmark on a car to save it for comparison.':'Browse all listings or check back after the next scan.')+
  '</p>'+(term||n?'<button data-reset>Clear filters</button> ':'')+'<button data-browse>Browse all listings</button></div>'
}
function choose(id){
 tab=id
 $('queues').hidden=true
 filterChanged()
 const chosen=extraViews.includes(id)?$('more'):$('stats').querySelector('[aria-pressed=true]')
 if(chosen)$('stats').scrollLeft=Math.max(0,chosen.offsetLeft-15)
}
function toggleSaved(r){
 const has=saved.includes(r.url)
 saved=has?saved.filter(url=>url!==r.url):[...saved,r.url]
 if(has)confirmed=confirmed.filter(url=>url!==r.url)
 persist();draw()
}
function initDashboard(){
 for(const i of document.querySelectorAll('[data-icon]'))i.outerHTML=icon(i.dataset.icon)
 if(profile)$('account').textContent=profile.username.replace(/^@/,'')[0]?.toUpperCase()||'A'
 document.addEventListener('error',e=>{
   if(!e.target.matches?.('figure img'))return
   e.target.remove()
 },true)
 const closeMenu=()=>{$('queues').hidden=true;$('more')?.setAttribute('aria-expanded','false')}
 document.addEventListener('click',e=>{
   const b=e.target.closest('button')
   if(b?.id==='more'){
     $('queues').hidden=!$('queues').hidden
     b.setAttribute('aria-expanded',String(!$('queues').hidden));return
   }
   closeMenu()
   if(b?.dataset.tab)choose(b.dataset.tab)
   if(b?.dataset.nav==='discover'||e.target.closest('.brand')){
     e.preventDefault();reset();choose('best')
   }
   if(b?.hasAttribute('data-reset')){reset();filterChanged()}
   if(b?.hasAttribute('data-browse')){reset();choose('all')}
 })
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('queues').hidden){closeMenu();$('more').focus()}})
 let typing
 $('toolbar').oninput=e=>{
   clearTimeout(typing)
   if(e.target.id==='term')typing=setTimeout(filterChanged,120)
   else filterChanged()
 }
 $('showMore').onclick=drawMore
 if(window.IntersectionObserver)new IntersectionObserver(([edge])=>{if(edge.isIntersecting)drawMore()},{rootMargin:'900px'}).observe($('showMore'))
 $('filters').onclick=()=>{
   $('extra').hidden=!$('extra').hidden
   $('filters').setAttribute('aria-expanded',String(!$('extra').hidden))
 }
 for(const mode of ['grid','list'])$(mode+'Mode').onclick=()=>{layout=mode;store();draw()}
 $('grid').onclick=$('compare').onclick=e=>{
   const b=e.target.closest('button')
   if(b?.hasAttribute('data-pin')){
     const r=shown[b.dataset.pin]
     toggleSaved(r)
     const index=shown.findIndex(x=>x.url===r.url)
     $('grid').querySelector('[data-pin="'+index+'"]')?.focus({preventScroll:true})
     return
   }
   if(b?.hasAttribute('data-todo')){
     const r=shown[b.dataset.todo]
     return openCheck(r)==='title'?verifyTitle(r):editRecords(r,r)
   }
   const index=b?.dataset.open??e.target.closest('article')?.dataset.card
   if(index!==undefined)openListing(shown,index)
 }
 $('about').onclick=()=>modal(views[tab][0],'<p>'+esc(views[tab][2])+'</p><p>Distances are approximate. Confirm the VIN, records and final price with the seller.</p>')
 $('health').onclick=()=>modal('Source activity','<p>Last scan · '+stamp(data.updated)+' ET</p>'+(live?'<p>Discord alerts · '+esc(discord)+'</p>':'')+'<p>'+esc($('health').title)+'</p><p>'+esc($('coverage').textContent)+'</p><div class="sources">'+data.pages.map(p=>'<p>'+esc(p.key)+' · '+esc(stamp(p.checked))+' ET · '+(p.error?'Check failed':(p.count??0)+' hits')+'</p>').join('')+'</div>')
 $('modal').onclick=e=>{
   if(e.target!==$('modal'))return
   const rect=e.target.getBoundingClientRect()
   if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)e.target.close()
 }
 function arrange(){
   document.querySelector(compact.matches?'.resultsHead':'.views').append($('syncStatus'))
   $('term').placeholder=compact.matches?'Make, model or city':'Search make, model or city'
   draw()
 }
 compact.addEventListener('change',arrange)
 arrange()
}
