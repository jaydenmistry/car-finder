const drawer=$('vehicle'), zoom=$('zoom')
let detailRows=[],detailIndex=0,detailVersion=0,detail=null,images=[],imageIndex=0,openerURL='',transient=false,returning=false
function gallery(){
 const focused=document.activeElement
 const root=zoom.open?zoom:$('gallery')
 const focus=root.contains(focused)?(focused.dataset.photo?'[data-photo="'+focused.dataset.photo+'"]':'#'+focused.id):null
 const total=images.length
 const photo=total?photoTag(images[imageIndex],detail.name):''
 const controls=total>1?'<button data-photo="-1" aria-label="Previous photo">'+icon('left')+'</button><button data-photo="1" aria-label="Next photo">'+icon('right')+'</button>':''
 const counter=total?'<span class="photoCount">'+(imageIndex+1)+' / '+total+'</span>':''
 $('gallery').innerHTML='<figure>'+fallback()+photo+controls+counter+
   (total?'<button id="expand" aria-label="Enlarge photo">'+icon('zoom')+'</button>':'')+'</figure>'
 if(zoom.open)zoom.innerHTML='<figure>'+fallback()+photo+controls+counter+'<button id="shrink" aria-label="Close full screen">'+icon('close')+'</button></figure>'
 if(focus&&focus!=='#')root.querySelector(focus)?.focus({preventScroll:true})
}
function movePhoto(step){
 if(!images.length)return
 imageIndex=(imageIndex+step+images.length)%images.length
 gallery()
}
for(const root of [$('gallery'),zoom]){
 root.onclick=e=>{
   const button=e.target.closest('button')
   if(button?.dataset.photo){movePhoto(Number(button.dataset.photo));return}
   if(zoom.open){zoom.close();return}
   if(images.length){zoom.showModal();gallery();$('shrink').focus()}
 }
 let start
 root.addEventListener('touchstart',e=>{start=e.touches[0]},{passive:true})
 root.addEventListener('touchend',e=>{
   if(!start)return
   const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
   if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy))movePhoto(dx<0?1:-1)
   start=null
 })
}
function historyText(r){
 const t=r.track
 if(!t?.prices?.length)return r.manual?'<p>Added manually. Price tracking is unavailable.</p>':'<p>This snapshot has no tracked price changes.</p>'
 const changes=t.prices.length-1
 const net=r.price-t.prices[0].price
 return '<p>'+(changes?(net===0?'Back at the first recorded price.':money(Math.abs(net))+(net<0?' lower':' higher')+' than the first recorded ask.'):'No change since the first scan.')+'</p>'+
  '<ol class="timeline">'+t.prices.map((v,i)=>{
    const delta=i?v.price-t.prices[i-1].price:0
    return '<li><span>'+stamp(v.at)+' ET</span><span class="'+(delta<0?'good':'warn')+'">'+(delta?(delta>0?'+':'−')+money(Math.abs(delta)):'')+'</span><strong>'+money(v.price)+'</strong></li>'
  }).reverse().join('')+'</ol><p class="sub">First tracked '+stamp(t.first)+' ET · Last seen '+stamp(t.last)+' ET</p>'
}
function field(label,value,cls=''){
 return '<div><dt>'+label+'</dt><dd class="'+cls+'">'+esc(value??'Not listed')+'</dd></div>'
}
const vinField=({vin},open)=>vin?'<div><dt>VIN</dt><dd><button class="copyVin" data-copy="'+esc(vin)+'" aria-label="Copy VIN '+esc(vin)+'" title="Copy VIN"><span>'+esc(vin)+'</span>'+icon('copy')+'</button></dd></div>':
 open?'<div><dt>VIN</dt><dd><button class="copyVin" data-vin><span>Add VIN</span>'+icon('plus')+'</button></dd></div>':field('VIN')
// A mileage someone typed or pasted can be wrong. One from a dealer's site follows that site.
const canSetMiles=r=>live&&active(r)&&(r.fromAlert||r.manual)
const milesField=(r,open)=>!open?field('Mileage',num(r.miles)+' mi'):
 '<div><dt>Mileage</dt><dd><button class="editMiles" data-miles title="Correct the mileage" aria-label="'+num(r.miles)+' miles. Correct it"><span>'+num(r.miles)+' mi</span>'+icon('edit')+'</button></dd></div>'
function notes(r){
 const warnings=[...(r.warnings||[])]
 if(r.vinCar)warnings.push('This VIN belongs to a '+r.vinCar+', which doesn’t match the ad. Ask the seller why.')
 if(r.sold)warnings.push('Reported sold. This listing is archived.')
 else if(r.inactive&&!r.removed)warnings.push('Missing from recent scans. Check availability.')
 if(r.checks?.flagged)warnings.push('A reviewer placed this car on hold.')
 if(minorRepair(r)&&!r.checks?.flagged)warnings.push('One minor accident · Repair receipts checked · −4 points')
 else if(r.damage)warnings.push('Damage reported. Ask for repair documentation.')
 if(r.accidents>0&&!minorRepair(r))warnings.push(num(r.accidents)+(r.accidents===1?' reported accident':' reported accidents'))
 if(r.modified)warnings.push('Modifications reported. Ask what changed and who did the work.')
 if(r.owner&&!r.verified)warnings.push('Confirm that the seller owns the car and the VIN matches a clean title.')
 else if(!r.clean)warnings.push('Request a copy of the title and confirm the VIN.')
 if(r.miles>=100000&&!r.checks?.service)warnings.push('Over 100k miles. Request service invoices.')
 if(!transient&&rank(r).cheap)warnings.push('Priced far below similar cars. Find out why before you drive over.')
 return (warnings.length?'<div class="cautions">'+warnings.map(w=>'<p>'+icon('alert')+esc(w)+'</p>').join('')+'</div>':'')+
   (r.group==='avoid'&&r.headline?'<p class="warn">'+esc(r.headline)+'</p>':'')+
   (r.note?'<p>'+esc(r.note)+'</p>':'')
}
function renderSpecs(loading=false,miss=false){
 const r=detail,original=detailRows[detailIndex]
 const specs=[
  ['Transmission',r.transmission||r.gearbox],['Drivetrain',r.drive],['Body',r.body],['Fuel',r.fuel],
  ['Combined MPG',r.mpg],['City / highway MPG',r.cityMpg&&r.highwayMpg?r.cityMpg+' / '+r.highwayMpg:null],
  ['Exterior',r.exterior],['Interior',r.interior],['Owners',r.ownerCount],
  ['Accident reports',r.accidents],['Seller',r.owner?'Private owner':r.dealer],['Stock number',r.stock]
 ].filter(([,value])=>value!=null&&value!==''&&value!=='Unknown')
 const {trim,engine}=listingSpecs(r)
 const usable=!transient&&active(r)&&r.group!=='avoid'&&!r.titleWarnings?.length
 const details=Object.entries(r.links||{}).map(([label,href])=>anchor(href,label+' ↗')).join('')
 const extra=r.features?.length?'<div class="features">'+r.features.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div>':''
 const hint=r.localRef?'Local comparison':r.manual?'Your reference':'KBB private-party guide'
 const benchmark=r.localRef||r.guide
 const risks=isRisk(r),todo=usable&&nextCheck(original)
 const source=r.source||'MarketCheck'
 const sub=loading?'Loading more photos and specs…':miss?'Showing saved details. Check the original ad for updates.':
  r.photoCount>images.length?'See all '+r.photoCount+' photos on '+source+'.':''
 $('specs').innerHTML='<div class="overview"><span class="label">'+esc(source)+'</span><span class="dot"></span>'+fmtCity(r)+'</div>'+
   '<h2 id="vehicleTitle">'+esc(r.name)+'</h2><div class="ask"><strong>'+money(r.price)+'</strong>'+badge(r)+'</div>'+(feeNote(r)?'<p class="sub feeNote">'+feeNote(r)+'</p>':'')+
   '<dl class="keyFacts">'+field('Trim',trim)+field('Engine',engine)+
   field('Horsepower',r.hp?num(r.hp)+' hp'+(r.hpSource?' · Factory rating':''):null)+milesField(r,!transient&&canSetMiles(original))+
   field('Title',titleText(r),risks?'danger':r.clean||r.verified?'good':'warn')+vinField(r,!transient&&canSetVin(original))+'</dl>'+
   (todo?'<div class="nextStep"><p>One check away from Best matches.</p><button class="primary" '+(todo==='title'?'data-verify>Verify title':'data-checks>Check repair receipts')+'</button></div>':'')+
   (live&&!transient&&!r.manual&&(active(r)||r.removed)?'<p class="sub removeLine">'+(r.removed?'You removed this car.':'Ad taken down?')+' <button data-remove>'+(r.removed?'Bring it back':'Remove car')+'</button></p>':'')+
   '<p class="loadNote" role="status">'+esc(sub)+'</p>'+
   (transient?'':reliabilityPanel(original)+rankPanel(original))+
   (r.modelEngine?'<p class="sub">Factory specs for this model. Confirm the equipment and any modifications with the seller.</p>':'')+
   '<section><h3>History &amp; condition</h3>'+notes(r)+
   (r.reportDate?'<p class="sub">Report dated '+date(r.reportDate)+'</p>':'')+
   (r.seen?'<p class="sub">Listed or first indexed '+date(r.seen)+'</p>':'')+
   historyTools(r)+
   (usable&&!todo&&(!r.clean||r.checks?.clean||confirmed.includes(r.url))&&!r.titleSource?'<button data-verify>'+(r.clean?'Undo title check':'Verify title')+'</button>':'')+
   (usable&&!r.direct&&(!r.owner&&r.group!=='dealer'||owners.includes(r.url))?'<button data-owner>'+(owners.includes(r.url)?'Undo owner':'Mark as owner listing')+'</button>':'')+
   '</section>'+
   (specs.length||extra?'<section><h3>Specs &amp; equipment</h3><dl>'+specs.map(pair=>field(...pair)).join('')+'</dl>'+extra+'</section>':'')+
   (r.description?'<section><h3>Seller description</h3><p class="description">'+esc(r.description)+'</p></section>':'')+
   (transient?'':'<section><h3>Price history</h3>'+historyText(r)+
     (benchmark?'<p>'+hint+' · '+money(benchmark)+'</p>':'')+
     (r.guide&&!r.localRef&&!r.manual?'<p class="sub">National estimate for typical mileage in good condition. Verify current local values.</p>':'')+
     (r.previous?'<p>Prior index price · '+money(r.previous)+'</p>':'')+
     (r.reviewPrice&&r.reviewPrice!==r.price?'<p>Price at review · '+money(r.reviewPrice)+'</p>':'')+'</section>')+
   (details?'<section class="references"><h3>Sources &amp; other offers</h3>'+details+'</section>':'')+
   (r.manual?'<button class="danger" data-delete>Remove my ad</button>':'')
 $('detailActions').innerHTML=(transient?'':pinButton(r,detailIndex))+
   (usable?'<button data-draft>Seller questions</button>':'')+
   anchor(r.url,(r.direct?'Open dealer':'Open '+source)+' ↗','primary button')
}
const linkTo=row=>'#car='+encodeURIComponent(vehicleKey(row))
function showCar(index){
 const version=++detailVersion
 const row=detailRows[index]
 detailIndex=index
 detail={...row}
 images=[...new Set([row.photo,...(row.photos||[])].filter(safePhoto))]
 imageIndex=0
 $('position').textContent=(index+1)+' of '+detailRows.length
 $('prevCar').disabled=index===0
 $('nextCar').disabled=index===detailRows.length-1
 const request=live&&!transient&&active(row)&&!row.manual&&(row.source==='TrueCar'||row.links?.Index)
 gallery()
 renderSpecs(!!request)
 $('detailScroll').scrollTop=0
 if(!transient&&drawer.open)history.replaceState({car:true},'',linkTo(row))
 if(request)loadExtra(row,version)
}
async function loadExtra(row,version){
 try{
   const response=await privateFetch('/listing',{method:'POST',headers:{'X-Car-Finder':'listing','Content-Type':'application/json'},body:JSON.stringify({url:row.url})})
   if(!response.ok)throw Error()
   const more=await response.json()
   if(version!==detailVersion||!drawer.open)return
   // Supplemental specs must not change tracked prices, fit scores or title confirmations.
   detail={...detail,...more,sold:row.sold||more.sold}
   detail.features=[...new Set([...(row.features||[]),...(more.features||[])])]
   if(row.accidents>0)detail.accidents=Math.max(row.accidents,more.accidents||0)
   if(more.titleStatus&&/salvage|branded|lemon|flood|rebuilt|reconstruct|junk|no title/i.test(more.titleStatus))detail.titleWarnings=[more.titleStatus]
   const extras=(more.photos||[]).filter(safePhoto)
   // A reviewed ad already embeds a local copy of its cover.
   if(row.file&&row.links?.Index&&extras[0]===row.coverURL)extras.shift()
   images=[...new Set([...images,...extras])]
   gallery();renderSpecs()
 }catch{
   if(version===detailVersion&&drawer.open)renderSpecs(false,true)
 }
}
// Show the open car again after its VIN changed, at the same place on the page.
function refreshCar(focus='.copyVin'){
 if(!drawer.open||transient)return
 const place=$('detailScroll').scrollTop
 detailRows=detailRows.map(findCar)
 showCar(detailIndex)
 $('detailScroll').scrollTop=place
 $('specs').querySelector(focus)?.focus({preventScroll:true})
}
function openListing(rows,index,temporary=false){
 detailRows=[...rows];transient=temporary
 openerURL=detailRows[index].url
 showCar(Number(index))
 drawer.showModal()
 $('detailScroll').scrollTop=0
 // The back button closes the car instead of leaving the page.
 if(!transient&&!returning&&!history.state?.car)history.pushState({car:true},'',linkTo(detailRows[index]))
}
// Alerts and shared links end in #car= and open that car on top of the list.
function openLinked(){
 let key=''
 try{if(location.hash.startsWith('#car='))key=decodeURIComponent(location.hash.slice(5))}catch{}
 if(!key)return
 // A link from before the VIN was known still names the ad.
 const offers=sortMatches(all().filter(r=>vehicleKey(r)===key||'ad:'+r.url===key)),row=offers.find(active)||offers[0]
 history.replaceState(null,'',location.pathname+location.search)
 if(!row)return toast('That car is no longer tracked.')
 if(drawer.open)closeListing()
 openListing([row],0)
}
window.addEventListener('popstate',()=>{
 const late=returning,linked=location.hash.startsWith('#car=')&&!history.state?.car
 returning=false
 // Going back finishes a moment after a car closes. One opened in the meantime gets its own step.
 if(late&&!linked){
   if(drawer.open&&!transient)history.pushState({car:true},'',linkTo(detailRows[detailIndex]))
   return
 }
 // A tapped alert only changes the address of an app that is already open.
 if(drawer.open&&!transient&&!history.state?.car&&!linked)closeListing()
 else openLinked()
})
function closeListing(){
 if(!transient&&history.state?.car&&!returning){returning=true;history.back()}
 if(zoom.open)zoom.close()
 drawer.close()
 detailVersion++
 if(!transient){
   const i=shown.findIndex(r=>r.url===openerURL)
   $('grid').querySelector('[data-open="'+i+'"]')?.focus({preventScroll:true})
 }
 detail=null;detailRows=[];images=[];openerURL=''
 for(const id of ['specs','gallery','detailActions'])$(id).replaceChildren()
}
$('back').onclick=$('closeCar').onclick=closeListing
drawer.oncancel=e=>{e.preventDefault();closeListing()}
drawer.onkeydown=e=>{
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   const index=detailIndex+(e.key==='ArrowLeft'?-1:1)
   if(detailRows[index])showCar(index)
 }
}
zoom.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key))movePhoto(e.key==='ArrowLeft'?-1:1)}
zoom.onclose=()=>{
 zoom.replaceChildren()
 if(drawer.open)$('expand')?.focus({preventScroll:true})
}
$('prevCar').onclick=()=>showCar(detailIndex-1)
$('nextCar').onclick=()=>showCar(detailIndex+1)
function draftMessage(r){
 const msg='Hi! Is the '+r.name+' still available for '+money(r.price)+' cash? Could you send the VIN and confirm the title is clean and in your name or dealership’s name? Any damage, warning lights, repairs needed or extra fees? '+(r.ask||'Do you have service records?')+' Would you be open to an independent pre-purchase inspection?'
 modal('Ask the seller','<p>Review the draft before sending it yourself.</p><textarea id="draft" aria-label="Draft message">'+esc(msg)+'</textarea><div class="actions"><button id="copy">Copy message</button>'+anchor(r.url,'Open ad ↗','button primary')+'</div>')
 $('copy').onclick=async()=>{
   $('draft').select()
   try{await navigator.clipboard.writeText($('draft').value);$('copy').textContent='Copied'}
   catch{$('copy').textContent=document.execCommand('copy')?'Copied':'Select and copy'}
 }
}
drawer.onclick=e=>{
 if(e.target===drawer&&e.clientX<drawer.getBoundingClientRect().left){closeListing();return}
 const b=e.target.closest('button')
 if(!b||!detail)return
 if(b.hasAttribute('data-report'))return readReport(detail)
 if(transient)return
 if(b.hasAttribute('data-checks'))return editRecords(detailRows[detailIndex],detail)
 if(b.hasAttribute('data-miles'))return editMiles(detailRows[detailIndex],()=>{$('modal').close();refreshCar('.editMiles')})
 if(b.hasAttribute('data-remove'))return removeCar(detailRows[detailIndex],b)
 if(b.hasAttribute('data-vin'))return editVin(detailRows[detailIndex],()=>{$('modal').close();refreshCar()})
 const r=detail,u=r.url
 if(b.hasAttribute('data-draft'))return draftMessage(r)
 if(b.hasAttribute('data-pin')){
   toggleSaved(r)
   if(r.verified&&!confirmed.includes(u)){closeListing();return}
   b.outerHTML=pinButton(r,detailIndex)
   $('detailActions').querySelector('.pin').focus()
 }else if(b.hasAttribute('data-delete')){
   closeListing()
   custom=custom.filter(x=>x.url!==u);saved=saved.filter(x=>x!==u)
   confirmed=confirmed.filter(x=>x!==u);owners=owners.filter(x=>x!==u)
   persist();sourceOptions();draw()
 }else if(b.hasAttribute('data-owner')){
   const undo=owners.includes(u)
   owners=undo?owners.filter(x=>x!==u):[...owners,u]
   confirmed=confirmed.filter(x=>x!==u)
   closeListing();persist();reset();choose(undo?'all':'owners')
 }else if(b.hasAttribute('data-verify')){
   const car=detailRows[detailIndex]
   if(!car.clean)return verifyTitle(car)
   closeListing();undoTitle(car)
 }
}
