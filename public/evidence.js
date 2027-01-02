function rankPanel(row){
 const score=rank(row)
 const amount=score.savings
 const compare=score.benchmark?
   '<strong>'+money(score.benchmark)+'</strong> · '+esc(score.source)+'<br>'+
   (Math.abs(amount)/score.benchmark<fairGap?'About the same as similar cars':money(Math.abs(amount))+(amount>0?' below':' above')+' the estimate')+
   (row.rating?' · '+esc(row.source)+' rates the price '+esc(row.rating.toLowerCase()):''):
   row.rating?esc(row.rating.toLowerCase())+' price per '+esc(row.source):'No reliable estimate'
 const count=score.count,dealers=row.market?.dealers
 return '<section class="rankPanel"><h3>Personal match <span>'+score.score+' / 100</span></h3>'+
   '<div class="scoreLine"><strong>'+score.verdict+'</strong><span>'+score.confidence+' confidence</span></div>'+
   '<p>'+compare+'</p><p class="sub">'+count+' comparable '+(dealers?'dealer ':'')+'car'+(count===1?'':'s')+' in the last 90 days. '+
   (count>=3?'Middle of their asking prices after adjusting each one to this car’s year and mileage. '+(dealers?'Private sellers usually ask a little less than dealers.':'Sale prices are unknown.'):'At least three are needed for a local estimate.')+'</p>'+
   (score.cheap?'<p class="caution">'+icon('alert')+'<span>Priced '+Math.round(amount/score.benchmark*100)+'% under similar cars. Find out why before you drive over. Ask about the title, accidents, a required down payment and extra fees.</span></p>':'')+
   (count?'<details><summary>Compare asking prices</summary><ul class="points">'+row.comparables.map(c=>
     '<li><span>'+anchor(c.url,c.name+' ↗')+'<br>'+num(c.miles)+' mi · '+(c.inactive?'Archived':'Seen')+' '+date(c.last.slice(0,10))+(c.clean?'':' · Title unconfirmed')+'<br>Adjusted to '+money(c.adjusted)+'</span><b>'+money(c.price)+'</b></li>').join('')+
     '</ul><p class="sub">The nearest nine cars within four model years and 50,000 miles, with a similar trim and engine. Each VIN counts once. Confirm options and fees.</p></details>':'')+
   '<details><summary>How this score works</summary><ul class="points">'+score.parts.map(([label,n,max])=>
    '<li>'+esc(label)+'<b class="'+(n<0?'warn':'good')+'">'+n+(max?' / '+max:'')+'</b></li>').join('')+'</ul>'+
   (score.adjustment?'<p class="sub">The $2,000 Lexus preference only affects affordability. Prices and savings use the actual ask.</p>':'')+
   (!row.hp?'<p class="sub">Horsepower unavailable at scan time. Performance uses engine and model clues when available.</p>':'')+
   '<p class="sub">Confidence is '+score.confidence.toLowerCase()+'. It rises with nearby comparisons, an accident report and verified service records.</p>'+
   '<p class="sub">The score reflects the last scan and shared checks. Opening a listing may reveal more recent information. Confirm fees, condition and equipment with the seller.</p></details></section>'
}
function reliabilityPanel(row){
 const {points,label,known}=rank(row).reliability
 const recalls=row.vin&&!row.manual?anchor('https://www.nhtsa.gov/recalls?vin='+row.vin,'Check open recalls ↗','button'):''
 return '<section class="reliability"><h3>Reliability <span'+(points<10?' class="low"':'')+'>'+points+' / 20</span></h3><p><strong>'+label+'</strong>'+
   (known.length?'':'. No confirmed defect listed for this model and engine.')+'</p>'+
   known.map(d=>'<div class="issue"><p>'+esc(d.text)+'</p><p>'+esc(d.ask)+' '+anchor(d.source,'Source ↗')+'</p></div>').join('')+
   (recalls?'<div class="reportLinks">'+recalls+'</div>':'')+
   '<p class="sub">Brands start in the order of Consumer Reports’ used-car survey. Points come off for defects confirmed by a recall, bulletin, warranty extension or settlement. Complete service records add three back. An inspection still matters more than the badge.</p></section>'
}
function historyTools(row){
 const links=reportLinks(row).map(([label,url])=>anchor(url,label+' ↗','button')).join('')
 const check=row.checks
 const actions=live&&!transient&&!row.manual&&active(row)
 return '<div class="reportLinks">'+links+'</div>'+
   (!row.vin?'<p class="sub">Ask for the VIN before requesting a report.</p>':'')+
   (check?.updated?'<p class="sub">Shared check · '+stamp(check.updated)+' ET'+
     (check.service?' · Full service records':'')+(check.minor?' · Minor repair documented':'')+(check.clean?' · Clean title checked'+(proofs[check.proof]?' with '+proofs[check.proof]:''):'')+'</p>':'')+
   '<button data-report>Read report text</button>'+(actions?'<button data-checks>Review records</button>':'')+
   (!transient&&row.vin&&canSetVin(row)?'<button data-vin>Change VIN</button>':'')
}
function readReport(row){
 modal('Read report text','<p>Paste the text of a vehicle history report you have access to. This tool matches the VIN and highlights common phrases. Check the original report for context.</p>'+
  '<textarea id="reportText" maxlength="150000" aria-label="Report text" placeholder="Paste report text here"></textarea>'+
  '<p class="sub">Processed in this browser. No report text is saved or sent to the server. The summary never changes a score automatically.</p>'+
  '<button class="primary" id="summarize">Summarize</button><div role="status" id="findings"></div>')
 $('summarize').onclick=()=>{
   $('findings').innerHTML=summarizeReport($('reportText').value,row.vin).map(note=>'<p>'+esc(note)+'</p>').join('')
 }
}

// Shared checks travel together. Send the full set with one change applied.
async function saveChecks(row,patch){
 const checks=row.checks||{}
 const body={url:row.url,key:vehicleKey(row),version:checks.updated||0,proof:checks.proof}
 for(const key of ['service','clean','minor','flagged'])body[key]=!!checks[key]
 const response=await privateFetch('/checks',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'checks'},body:JSON.stringify({...body,...patch})})
 if(response.ok){shared=await response.json();changed();coverage();draw();return ''}
 if(response.status===409){await poll();return 'Someone else updated this car. Close it and open it again before saving.'}
 return response.status===400?'This car has a title brand or history warning on another site, so it can’t be confirmed here.':'Could not save the check. Refresh and try again.'
}
let hideToast
function toast(message,undo){
 clearTimeout(hideToast)
 $('toast').innerHTML='<span>'+esc(message)+'</span>'+(undo?'<button>Undo</button>':'')
 $('toast').hidden=false
 if(undo)$('toast').querySelector('button').onclick=async()=>{$('toast').hidden=true;await undo()}
 hideToast=setTimeout(()=>{$('toast').hidden=true},9000)
}
// One tap copies a VIN, in the car's details and while checking its title.
async function copyText(text){
 try{await navigator.clipboard.writeText(text);return true}catch{}
 // Some in-app browsers block the clipboard but still allow copying a selection.
 const box=document.createElement('textarea')
 box.value=text
 ;(document.querySelector('dialog:modal')||document.body).append(box)
 box.select()
 const done=document.execCommand('copy')
 box.remove()
 return done
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-copy]')
 if(!button||button.classList.contains('copied')||!await copyText(button.dataset.copy))return
 const before=button.innerHTML
 button.classList.add('copied')
 button.innerHTML='<span role="status">Copied</span>'+icon('check')
 setTimeout(()=>{button.classList.remove('copied');button.innerHTML=before},1600)
})
function findCar(row){return all().find(r=>r.url===row.url)||row}

function editMiles(row,done){
 modal('Correct the mileage','<p>'+esc(row.name)+' · '+money(row.price)+'</p>'+
  '<form id="milesForm"><label>Mileage<input name="miles" inputmode="decimal" autocomplete="off" maxlength="12" required value="'+row.miles+'"></label>'+
  '<p class="sub warn" id="milesStatus" role="status"></p><div class="actions"><button class="primary">Save mileage</button>'+anchor(row.url,'Open the ad ↗','button')+'</div></form>')
 const form=$('milesForm')
 form.onsubmit=async e=>{
   e.preventDefault()
   const miles=typedMiles(form.elements.miles.value),button=form.querySelector('button')
   if(!(miles>=1000&&miles<=150000)){$('milesStatus').textContent='Your limit is 1,000 to 150,000 miles. If this car has more, remove it instead.';return}
   button.disabled=true
   if(row.manual){
     custom=custom.map(ad=>ad.url===row.url?{...ad,miles}:ad)
     persist()
   }else{
     const response=await privateFetch('/alerts',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'alerts'},body:JSON.stringify({url:row.url,miles})}).catch(()=>null)
     if(!form.isConnected)return
     if(!response?.ok){button.disabled=false;$('milesStatus').textContent='Could not save that. Try again.';return}
     shared=await response.json()
     changed();coverage()
   }
   draw();done()
 }
}
// The ad is gone, or the car is ruled out. It leaves every list and waits under Archived in case that was a mistake.
async function setRemoved(row,removed){
 const response=await privateFetch('/removed',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'removed'},body:JSON.stringify({url:row.url,removed})}).catch(()=>null)
 if(!response?.ok)return false
 shared=await response.json()
 changed();coverage();draw();return true
}
async function removeCar(row,button){
 const removed=!row.removed
 button.disabled=true
 if(!await setRemoved(row,removed)){button.disabled=false;button.textContent='Could not save that. Try again';return}
 if(drawer.open)closeListing()
 toast(removed?'Removed. It’s under More, in Archived.':'Back on your lists.',async()=>{if(!await setRemoved(row,!removed))toast('Could not undo that. Try again from the car’s details.')})
}

// Most private ads have no VIN, so it can be added once the seller sends it. One the site lists itself stays as it is.
const canSetVin=r=>live&&active(r)&&(!r.vin||r.vinAdded||r.manual&&r.source!=='CARFAX')
async function saveVin(row,vin,car){
 if(row.manual){
   const {engine,drive,gearbox,hp,hpSource,liters}=car&&sameCar(row.name,car.name,1)?car:{}
   custom=custom.map(ad=>ad.url===row.url?{...ad,vin:vin||undefined,engine,drive,gearbox,hp,hpSource,liters}:ad)
   persist();draw();return ''
 }
 const response=await privateFetch('/vins',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'vin'},body:JSON.stringify({url:row.url,vin})})
 if(!response.ok)return 'Could not save the VIN. Refresh and try again.'
 shared=await response.json()
 changed();coverage();draw();return ''
}
function editVin(row,done){
 modal(row.vin?'Change the VIN':'Add the VIN','<p>'+esc(row.name)+' · '+money(row.price)+'</p>'+
  '<form id="vinForm"><label>VIN<input name="vin" required maxlength="80" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="17 letters and numbers" value="'+esc(row.vin||'')+'"></label>'+
  '<p class="sub" id="vinStatus" role="status"></p><div class="actions"><button class="primary" disabled>Save VIN</button>'+(row.vin?'<button type="button" class="danger" id="dropVin">Remove VIN</button>':'')+'</div></form>'+
  '<p class="sub">Ask the seller for it, or read it through the windshield on the driver’s side. It’s also on the driver’s door frame and the title. '+
  (row.manual?'It’s kept with your ad.':'Everyone who signs in sees it.')+(row.vin&&row.checks?' Changing or removing it also clears this car’s title check.':'')+'</p>')
 const form=$('vinForm'),input=form.elements.vin,save=form.querySelector('button'),status=$('vinStatus')
 const say=(text,tone='')=>{status.textContent=text;status.className='sub '+tone}
 let typed=row.vin||'',car
 // A typo shows before anything is saved, and so does a VIN that belongs to another car.
 const check=async()=>{
   const vin=typedVin(input.value)
   if(vin===typed)return
   typed=vin;car=undefined
   save.disabled=true;save.textContent='Save VIN'
   if(!vin||vin===row.vin)return say('')
   if(vin.length!==17)return say(vin.length<17?vin.length+' of 17 characters':'That’s '+vin.length+' characters. A VIN has 17.')
   if(!realVin(vin))return say('This isn’t a valid VIN. Compare it again, one character at a time.','warn')
   say('Looking it up…')
   const response=await privateFetch('/vin',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'vin'},body:JSON.stringify({vin}),signal:AbortSignal.timeout(9000)}).catch(()=>null)
   if(typed!==vin||!form.isConnected)return
   save.disabled=false
   if(!response?.ok)return say(response?.status===404?'The lookup doesn’t know this VIN. Make sure it’s right before you save it.':'The VIN lookup didn’t answer. You can still save it.')
   car=await response.json()
   if(sameCar(row.name,car.name))return say('This is a '+car.name+(car.engine?', '+car.engine:'')+'.','good')
   say('This VIN belongs to a '+car.name+', but the ad says '+row.name+'. Ask the seller before you go further.','warn')
   save.textContent='Save anyway'
 }
 const finish=async vin=>{
   for(const b of form.querySelectorAll('button'))b.disabled=true
   const problem=await saveVin(row,vin,car).catch(()=>'Unable to reach the tracker.')
   if(!form.isConnected)return
   if(!problem)return done(findCar(row))
   for(const b of form.querySelectorAll('button'))b.disabled=false
   say(problem,'warn')
 }
 input.oninput=()=>check().catch(()=>{})
 form.onsubmit=e=>{e.preventDefault();finish(typed)}
 if($('dropVin'))$('dropVin').onclick=()=>finish(null)
 // On a phone the keyboard would push at the window while it is still sliding in.
 if(matchMedia('(pointer:fine)').matches)input.focus()
}

function verifyTitle(row){
 const personal=!live||row.manual
 const links=[hasReport(row)?anchor(row.carfax,'Open CARFAX report ↗','button'):row.vin?anchor(carfaxPage(row.vin),'See it on CARFAX ↗','button'):'',
   anchor('https://vehiclehistory.bja.ojp.gov/nmvtis_vehiclehistory','Approved title reports ↗','button'),
   anchor('https://www.nicb.org/vincheck','Free theft and salvage check ↗','button')].join('')
 modal('Verify the title','<p>'+esc(row.name)+' · '+money(row.price)+'</p>'+
  (row.vin?'<div class="vinRow"><code>'+esc(row.vin)+'</code><button data-copy="'+esc(row.vin)+'"><span>Copy VIN</span>'+icon('copy')+'</button></div>':'<p class="caution">'+icon('alert')+'<span>No VIN in this ad. Ask the seller for it first.</span></p>'+(canSetVin(row)?'<button id="giveVin">'+icon('plus')+'Add VIN</button>':''))+
  '<ol class="steps"><li><strong>Run the VIN.</strong> Look for salvage, rebuilt, flood, lemon or theft brands from any state.<div class="reportLinks">'+links+'</div></li>'+
  '<li><strong>Match the car.</strong> The VIN on the dash, the door jamb and the title must be the same.</li>'+
  '<li>'+(row.owner?'<strong>Match the seller.</strong> The name on the title should match their ID, with no lien still open.':'<strong>See the title.</strong> Ask the dealer for a photo of both sides, or a written statement that it is clean.')+'</li></ol>'+
  '<form id="titleCheck"><fieldset><legend>What did you check?</legend>'+Object.entries(proofs).map(([key,label],i)=>
    '<label><input type="radio" name="proof" value="'+key+'"'+(i?'':' checked')+'>'+label+'</label>').join('')+'</fieldset>'+
  '<p id="reviewStatus" role="status"></p><div class="actions"><button class="primary" id="verified">Title is clean</button>'+
  (personal?'':'<button type="button" class="danger" id="badTitle">Found a problem</button>')+'</div></form>'+
  '<p class="sub">'+(personal?'This records your check on this browser.':'Everyone who signs in sees this check. You can undo it from the car’s details.')+' A seller’s word alone is not enough.</p>')
 if($('giveVin'))$('giveVin').onclick=()=>editVin(row,car=>{refreshCar();verifyTitle(car)})
 const finish=async(patch,done)=>{
   for(const b of $('titleCheck').querySelectorAll('button'))b.disabled=true
   let problem=''
   try{problem=await saveChecks(row,patch)}catch{problem='Unable to reach the tracker.'}
   if(problem){
     if(!$('reviewStatus'))return
     $('reviewStatus').textContent=problem
     for(const b of $('titleCheck').querySelectorAll('button'))b.disabled=false
     return
   }
   $('modal').close()
   if(drawer.open)closeListing()
   done()
 }
 $('titleCheck').onsubmit=e=>{
   e.preventDefault()
   const known=saved.includes(row.url)
   const keep=()=>{saved=[...new Set([...saved,row.url])]}
   const undo=()=>{if(!known)saved=saved.filter(url=>url!==row.url);return undoTitle(row)}
   const result=()=>shortlist(findCar(row))?'Title confirmed. The car is saved and in Best matches.':'Title confirmed. The car is in Saved.'
   if(personal){
     confirmed=[...new Set([...confirmed,row.url])]
     keep();persist();$('modal').close()
     if(drawer.open)closeListing()
     draw();toast(result(),undo);return
   }
   finish({clean:true,proof:e.target.elements.proof.value},()=>{keep();persist();draw();toast(result(),undo)})
 }
 if($('badTitle'))$('badTitle').onclick=()=>finish({clean:false,proof:undefined,flagged:true},()=>toast('Placed on hold. It stays out of Best matches.',()=>saveChecks(findCar(row),{flagged:false})))
}
async function undoTitle(row){
 const car=findCar(row)
 confirmed=confirmed.filter(url=>url!==row.url)
 persist()
 const problem=car.checks?.clean?await saveChecks(car,{clean:false,proof:undefined}):''
 draw();toast(problem||'Title check removed.')
}

function editRecords(row,current){
 const checks=row.checks||{}
 const entry=(key,label,disabled=false)=>'<label><input type="checkbox" name="'+key+'"'+
   (checks[key]?' checked':'')+(disabled?' disabled':'')+'>'+label+'</label>'
 const blocked=titleRisk(row)||titleRisk(current)||row.group==='avoid'
 modal('Review records','<p>'+esc(row.name)+'</p><p>These changes affect everyone’s rankings for this '+(row.vin?'VIN':'listing')+'. Only check records you have inspected.</p>'+
  '<form id="records">'+entry('service','Full service history documented')+
  entry('clean','VIN and clean title verified',blocked)+
  entry('minor','One minor accident, repair receipts checked (−4)',blocked||row.accidents!==1||current.accidents!==1||row.serious||current.serious)+
  entry('flagged','Hold for review due to a history concern')+
  '<p class="sub">The minor repair option requires exactly one reported accident. A hold keeps the car out of Best matches.</p>'+
  '<p id="reviewStatus" role="status"></p><button class="primary">Save shared checks</button></form>')
 $('records').onsubmit=async e=>{
   e.preventDefault()
   const form=e.target,button=form.querySelector('button'),status=$('reviewStatus'),patch={}
   for(const key of ['service','clean','minor','flagged']){
     const input=form.elements[key]
     patch[key]=input.checked&&!input.disabled
   }
   button.disabled=true
   try{
     const problem=await saveChecks(row,patch)
     status.textContent=problem
     if(!problem&&form.isConnected&&$('modal').open){
       $('modal').close()
       if(drawer.open)closeListing()
     }
   }catch{status.textContent='Unable to reach the tracker.'}
   finally{button.disabled=false}
 }
}
