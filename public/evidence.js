function rankPanel(row){
 const score=rank(row)
 const amount=score.savings
 const compare=score.benchmark?
   '<strong>'+money(score.benchmark)+'</strong> · '+esc(score.source)+'<br>'+
   (amount?money(Math.abs(amount))+(amount>0?' below':' above')+' reference':'At reference'):
   row.rating?esc(row.rating.toLowerCase())+' price per '+esc(row.source):'No reliable estimate'
 const count=score.count
 return '<section class="rankPanel"><h3>Personal match <span>'+score.score+' / 100</span></h3>'+
   '<div class="scoreLine"><strong>'+score.verdict+'</strong><span>'+score.confidence+' confidence</span></div>'+
   '<p>'+compare+'</p><p class="sub">'+count+' comparable VIN'+(count===1?'':'s')+' in the last 90 days. '+
   (count>=3?'Median of recent asking prices for similar cars. Sale prices are unknown.':'At least three are needed for a local estimate.')+'</p>'+
   (count?'<details><summary>Compare asking prices</summary><ul class="points">'+row.comparables.map(c=>
     '<li><span>'+anchor(c.url,c.name+' ↗')+'<br>'+num(c.miles)+' mi · '+(c.inactive?'Archived':'Seen')+' '+date(c.last.slice(0,10))+'</span><b>'+money(c.price)+'</b></li>').join('')+
     '</ul><p class="sub">Within two model years and 25,000 miles. Each VIN counts once. Confirm options and fees.</p></details>':'')+
   '<details><summary>How this score works</summary><ul class="points">'+score.parts.map(([label,n,max])=>
    '<li>'+esc(label)+'<b class="'+(n<0?'warn':'good')+'">'+n+(max?' / '+max:'')+'</b></li>').join('')+'</ul>'+
   (score.adjustment?'<p class="sub">The $2,000 Lexus preference only affects affordability. Prices and savings use the actual ask.</p>':'')+
   (!row.hp?'<p class="sub">Horsepower unavailable at scan time. Performance uses engine and model clues when available.</p>':'')+
   '<p class="sub">The score reflects the last scan and shared checks. Opening a listing may reveal more recent information. Confirm fees, condition and equipment with the seller.</p></details></section>'
}
function historyTools(row){
 const links=reportLinks(row).map(([label,url])=>anchor(url,label+' ↗','button')).join('')
 const check=row.checks
 const actions=live&&!transient&&!row.manual&&active(row)
 return '<div class="reportLinks">'+links+'</div>'+
   (!row.vin?'<p class="sub">Ask for the VIN before requesting a report.</p>':'')+
   (check?.updated?'<p class="sub">Shared check · '+stamp(check.updated)+' ET'+
     (check.service?' · Full service records':'')+(check.minor?' · Minor repair documented':'')+(check.clean?' · Clean title checked':'')+'</p>':'')+
   '<button data-report>Read report text</button>'+(actions?'<button data-checks>Review records</button>':'')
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
   const form=e.target,button=form.querySelector('button'),status=$('reviewStatus')
   const payload={url:row.url,key:vehicleKey(row),version:checks.updated||0}
   for(const key of ['service','clean','minor','flagged']){
     const input=form.elements[key]
     payload[key]=input.checked&&!input.disabled
   }
   button.disabled=true
   try{
     const res=await privateFetch('/checks',{method:'POST',headers:{'Content-Type':'application/json','X-Car-Finder':'checks'},body:JSON.stringify(payload)})
     if(!res.ok){
       status.textContent=res.status===409?'Someone else updated this car. Close and reopen the listing before saving.':'Could not update the records. Refresh and try again.'
       await poll()
       return
     }
     shared=await res.json()
     coverage();draw()
     if(form.isConnected&&$('modal').open){
       $('modal').close()
       closeListing()
     }
   }catch{status.textContent='Unable to reach the tracker.'}
   finally{button.disabled=false}
 }
}
